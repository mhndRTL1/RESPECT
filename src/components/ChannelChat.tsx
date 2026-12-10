import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, logFirestoreError, OperationType } from '../lib/firebase';
import { ChannelPin, ChatMessage, KickStreamItem, Language, SiteConfig } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { ArrowDownIcon, ChatIcon, LockIcon, SendIcon, TrashIcon } from './icons/CustomIcons';

interface ChannelChatProps {
  channel: KickStreamItem;
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  chatEnabled: boolean;
  siteConfig?: SiteConfig;
  lang: Language;
  onRequireSignIn: () => void;
}

const QUICK_REACTIONS = ['🔥', '❤️', '👑', '👏', '😂'];

export const ChannelChat: React.FC<ChannelChatProps> = ({
  channel,
  user,
  authReady,
  isAdmin,
  chatEnabled,
  siteConfig,
  lang,
  onRequireSignIn,
}) => {
  const t = TRANSLATIONS[lang];
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [kickMessages, setKickMessages] = useState<ChatMessage[]>([]);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'community' | 'kick-ws'>('all');
  const [kickWsConnected, setKickWsConnected] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [slowCooldown, setSlowCooldown] = useState(0);
  const [pinnedNotice, setPinnedNotice] = useState<ChannelPin | null>(null);
  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const allowKickWs = siteConfig?.enableKickWsChat !== false;
  const maxChatLen = Math.max(40, Math.min(300, siteConfig?.chatMaxLength ?? 300));
  const slowModeSec = Math.max(0, Math.min(120, siteConfig?.chatSlowModeSec ?? 0));
  const linksAllowed = siteConfig?.linksAllowedInChat !== false;
  const blockedWords = siteConfig?.blockedWords || [];

  // عداد الوضع البطيء
  useEffect(() => {
    if (slowCooldown <= 0) return;
    const id = window.setInterval(() => {
      setSlowCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [slowCooldown]);

  useEffect(() => {
    setPinnedNotice(null);
    const unsubPin = onSnapshot(
      doc(db, 'channel_pins', channel.slug),
      (snap) => {
        if (!snap.exists()) {
          setPinnedNotice(null);
          return;
        }
        const d = snap.data();
        setPinnedNotice({
          channelSlug: String(d.channelSlug || channel.slug),
          text: String(d.text || ''),
          pinnedByName: String(d.pinnedByName || 'Admin'),
          pinnedByUid: String(d.pinnedByUid || ''),
          updatedAt:
            d.updatedAt && typeof d.updatedAt.toDate === 'function'
              ? d.updatedAt.toDate().toISOString()
              : new Date().toISOString(),
        });
      },
      () => {}
    );
    return unsubPin;
  }, [channel.slug]);

  useEffect(() => {
    if (!authReady || !user || !chatEnabled) {
      setMessages([]);
      return;
    }
    const path = `channels/${channel.slug}/messages`;
    const q = query(
      collection(db, path),
      where('channelSlug', '==', channel.slug),
      orderBy('createdAt', 'asc'),
      limit(75)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ChatMessage[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            channelSlug: String(data.channelSlug || channel.slug),
            authorUid: String(data.authorUid || ''),
            authorName: String(data.authorName || 'عضو'),
            text: String(data.text || ''),
            isAdminBadge: Boolean(data.isAdminBadge),
            createdAt:
              data.createdAt && typeof data.createdAt.toDate === 'function'
                ? data.createdAt.toDate().toISOString()
                : new Date().toISOString(),
            source: 'community',
          };
        });
        setMessages(list);
      },
      (err) => {
        logFirestoreError(err, OperationType.LIST, path);
        setChatNotice(
          lang === 'ar'
            ? 'تعذر مزامنة رسائل الدردشة مؤقتاً.'
            : 'Unable to sync community chat right now.'
        );
      }
    );
    return unsub;
  }, [authReady, user, chatEnabled, channel.slug, lang]);

  useEffect(() => {
    if (!user || !channel.chatroomId || !chatEnabled || !allowKickWs) {
      setKickMessages([]);
      setKickWsConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let closedByEffect = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByEffect) return;
      try {
        ws = new WebSocket(
          'wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=7.6.0&flash=false'
        );
        ws.onopen = () => {
          attempt = 0;
          setKickWsConnected(true);
          ws?.send(
            JSON.stringify({
              event: 'pusher:subscribe',
              data: { auth: '', channel: `chatrooms.${channel.chatroomId}.v2` },
            })
          );
        };
        ws.onclose = () => {
          setKickWsConnected(false);
          if (!closedByEffect && attempt < 5) {
            attempt += 1;
            const delayMs = Math.min(16000, 1000 * 2 ** (attempt - 1));
            reconnectTimer = window.setTimeout(connect, delayMs);
          }
        };
        ws.onerror = () => {
          setKickWsConnected(false);
        };
        ws.onmessage = (evt) => {
          try {
            const frame = JSON.parse(evt.data);
            if (frame.event === 'App\\Events\\ChatMessageEvent' && typeof frame.data === 'string') {
              const payload = JSON.parse(frame.data);
              const sender = payload?.sender?.username || 'KickUser';
              const content = payload?.content || '';
              if (content) {
                setKickMessages((prev) => [
                  ...prev.slice(-35),
                  {
                    id: `kick_${payload.id || Date.now()}`,
                    channelSlug: channel.slug,
                    authorUid: 'kick',
                    authorName: String(sender),
                    text: String(content).slice(0, 300),
                    isAdminBadge: false,
                    createdAt: new Date().toISOString(),
                    source: 'kick-ws',
                  },
                ]);
              }
            }
          } catch {
            // تجاهل
          }
        };
      } catch {
        setKickWsConnected(false);
      }
    };

    connect();
    return () => {
      closedByEffect = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      setKickWsConnected(false);
      ws?.close();
    };
  }, [user, channel.chatroomId, channel.slug, chatEnabled, allowKickWs]);

  useEffect(() => {
    if (!userScrolledUp) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, kickMessages.length, userScrolledUp]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setUserScrolledUp(distanceFromBottom > 90);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setChatNotice(null);
    if (!user || !text.trim() || sending) return;

    if (!isAdmin && slowCooldown > 0) {
      setChatNotice(
        lang === 'ar'
          ? `الوضع البطيء مفعل — انتظر ${slowCooldown} ثانية.`
          : `Slow mode active — wait ${slowCooldown}s.`
      );
      return;
    }

    const cleanText = text.trim().slice(0, maxChatLen);
    if (!isAdmin && !linksAllowed && /(https?:\/\/|www\.|\.[a-z]{2,}\/)/i.test(cleanText)) {
      setChatNotice(
        lang === 'ar' ? 'إرسال الروابط مقيد حالياً من الإدارة.' : 'Links are disabled by admins.'
      );
      return;
    }

    if (!isAdmin && blockedWords.length > 0) {
      const lower = cleanText.toLowerCase();
      const matched = blockedWords.find((w) => w && lower.includes(w.toLowerCase()));
      if (matched) {
        setChatNotice(
          lang === 'ar'
            ? 'تحتوي الرسالة على كلمة محظورة من قبل الإدارة.'
            : 'Your message contains a filtered word.'
        );
        return;
      }
    }

    const msgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const path = `channels/${channel.slug}/messages`;
    setSending(true);
    try {
      await setDoc(doc(db, path, msgId), {
        id: msgId,
        channelSlug: channel.slug,
        authorUid: user.uid,
        authorName: (user.displayName || user.email?.split('@')[0] || 'عضو').slice(0, 80),
        text: cleanText,
        isAdminBadge: isAdmin,
        createdAt: serverTimestamp(),
      });
      setText('');
      if (!isAdmin && slowModeSec > 0) {
        setSlowCooldown(slowModeSec);
      }
    } catch (err) {
      logFirestoreError(err, OperationType.CREATE, `${path}/${msgId}`);
      setChatNotice(
        lang === 'ar'
          ? 'تعذر إرسال الرسالة حالياً — تحقق من الاتصال أو الصلاحيات.'
          : 'Failed to send message — check connection or permissions.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    if (!isAdmin) return;
    const path = `channels/${channel.slug}/messages/${msgId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      logFirestoreError(err, OperationType.DELETE, path);
      setChatNotice(
        lang === 'ar' ? 'تعذر حذف الرسالة.' : 'Failed to delete message.'
      );
    }
  };

  const combined = useMemo(
    () =>
      [...kickMessages, ...messages]
        .filter((m) => sourceFilter === 'all' || m.source === sourceFilter)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [kickMessages, messages, sourceFilter]
  );

  return (
    <aside className="rf-surface rf-glass rounded-3xl flex flex-col h-[480px] lg:h-[610px] overflow-hidden relative">
      <div className="px-4 py-3 border-b border-purple-200/70 dark:border-purple-300/15 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ChatIcon className="w-5 h-5 text-[#6C2BD9] dark:text-[#C084FC] shrink-0" />
            <h3 className="font-display-rf text-sm font-bold truncate">{t.chatTitle}</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {slowModeSec > 0 && (
              <span className="text-[10px] font-tabular font-bold text-amber-500">
                {slowModeSec}s
              </span>
            )}
            {kickWsConnected && allowKickWs && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Kick Live
              </span>
            )}
          </div>
        </div>

        {user && chatEnabled && (
          <div className="flex items-center gap-1 p-0.5 rounded-xl rf-surface-soft text-[11px] font-semibold">
            {(
              [
                ['all', lang === 'ar' ? 'الكل' : 'All'],
                ['community', lang === 'ar' ? 'المجتمع' : 'Community'],
                ...(allowKickWs ? ([['kick-ws', 'Kick']] as const) : []),
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSourceFilter(key)}
                className={`flex-1 py-1 rounded-lg transition-colors ${
                  sourceFilter === key ? 'rf-btn-primary' : 'opacity-75 hover:opacity-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {pinnedNotice && pinnedNotice.text && (
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/12 px-3 py-2 text-xs space-y-0.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-amber-600 dark:text-amber-300">
              <span>{t.pinnedByFounder}</span>
              <span className="truncate">{pinnedNotice.pinnedByName}</span>
            </div>
            <p className="text-purple-950 dark:text-purple-50 font-medium leading-relaxed break-words">
              {pinnedNotice.text}
            </p>
          </div>
        )}
      </div>

      {!chatEnabled ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-sm text-purple-700/75 dark:text-purple-200/75">
          {t.chatDisabled}
        </div>
      ) : !user ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-purple-600/20 text-purple-700 dark:text-purple-300 flex items-center justify-center">
            <LockIcon className="w-6 h-6" />
          </div>
          <p className="text-sm text-purple-800/80 dark:text-purple-100/85 max-w-xs leading-relaxed">
            {t.chatSignInPrompt}
          </p>
          <button
            onClick={onRequireSignIn}
            className="min-h-[44px] px-5 py-2.5 rounded-2xl rf-btn-primary text-sm font-semibold"
          >
            {t.signIn}
          </button>
        </div>
      ) : (
        <>
          <div
            ref={listRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto p-3.5 space-y-2 text-sm relative"
          >
            {combined.length === 0 ? (
              <p className="text-xs text-center text-purple-700/70 dark:text-purple-200/70 py-10">
                {lang === 'ar' ? 'ابدأ المحادثة مع المشاهدين الآن.' : 'Start chatting with viewers.'}
              </p>
            ) : (
              combined.map((m) => (
                <div
                  key={m.id}
                  className="group px-3 py-2 rounded-2xl rf-surface-soft flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs mb-0.5">
                      <button
                        type="button"
                        onClick={() => setText((prev) => `@${m.authorName} ${prev}`.slice(0, maxChatLen))}
                        className="font-bold text-[#6C2BD9] dark:text-[#C4B5FD] hover:underline truncate"
                      >
                        {m.authorName}
                      </button>
                      {m.isAdminBadge && (
                        <span className="text-[10px] font-bold text-amber-500">
                          {lang === 'ar' ? 'المسؤول' : 'Admin'}
                        </span>
                      )}
                      {m.source === 'kick-ws' && (
                        <span className="text-[10px] text-emerald-500">Kick</span>
                      )}
                    </div>
                    <p className="text-purple-950 dark:text-purple-50/95 break-words leading-relaxed">
                      {m.text}
                    </p>
                  </div>

                  {isAdmin && m.source !== 'kick-ws' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMsg(m.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-rose-500/20 text-rose-400 transition-opacity shrink-0"
                      aria-label="Delete message"
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          {userScrolledUp && (
            <button
              type="button"
              onClick={() => {
                setUserScrolledUp(false);
                bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="mx-auto mb-1 px-3 py-1 rounded-full rf-btn-primary text-[11px] font-bold flex items-center gap-1 shadow-lg"
            >
              <ArrowDownIcon className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'أحدث الرسائل' : 'Latest Messages'}</span>
            </button>
          )}

          <div className="px-3 pt-2 border-t border-purple-200/70 dark:border-purple-300/15 space-y-2 pb-3">
            {chatNotice && (
              <p className="text-[11px] font-semibold text-rose-400 px-1">{chatNotice}</p>
            )}

            <div className="flex items-center gap-1.5">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setText((prev) => `${prev}${emoji}`.slice(0, maxChatLen))}
                  className="min-w-[32px] min-h-[28px] px-2 rounded-lg rf-surface-soft hover:bg-purple-600/25 text-xs transition-colors"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <form onSubmit={handleSend} className="flex items-center gap-2">
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={maxChatLen}
                placeholder={
                  !isAdmin && slowCooldown > 0
                    ? `${lang === 'ar' ? 'انتظر' : 'Wait'} ${slowCooldown}s...`
                    : t.chatPlaceholder
                }
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-purple-50/90 dark:bg-[#120826]/85 border border-purple-200/80 dark:border-purple-300/20 text-sm focus:outline-none focus:border-purple-400"
              />
              <button
                type="submit"
                disabled={sending || !text.trim() || (!isAdmin && slowCooldown > 0)}
                className="min-w-[44px] min-h-[42px] px-3.5 rounded-xl rf-btn-primary flex items-center justify-center disabled:opacity-50"
                aria-label={t.chatSend}
              >
                <SendIcon className="w-5 h-5" />
              </button>
            </form>
          </div>
        </>
      )}
    </aside>
  );
};
