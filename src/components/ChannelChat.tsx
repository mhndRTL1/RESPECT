import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { fetchKickChannelChat } from '../lib/kickApi';
import { ChannelPin, ChatMessage, KickStreamItem, Language, SiteConfig } from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  ArrowDownIcon,
  ChatIcon,
  LockIcon,
  RefreshIcon,
  SendIcon,
  TrashIcon,
} from './icons/CustomIcons';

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
const EMOTE_PATTERN = /\[emote:(\d+):([^\]]+)\]/g;

export function renderChatTextWithEmotes(rawText: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  EMOTE_PATTERN.lastIndex = 0;

  while ((match = EMOTE_PATTERN.exec(rawText)) !== null) {
    if (match.index > lastIdx) {
      parts.push(rawText.slice(lastIdx, match.index));
    }
    const emoteId = match[1];
    const emoteName = match[2];
    parts.push(
      <img
        key={`em_${emoteId}_${match.index}`}
        src={`https://files.kick.com/emotes/${emoteId}/fullsize`}
        alt={emoteName}
        title={emoteName}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="inline-block w-5 h-5 align-text-bottom mx-0.5 object-contain"
      />
    );
    lastIdx = EMOTE_PATTERN.lastIndex;
  }

  if (lastIdx === 0) return rawText;
  if (lastIdx < rawText.length) {
    parts.push(rawText.slice(lastIdx));
  }
  return parts;
}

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
  const isAr = lang === 'ar';
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [kickMessages, setKickMessages] = useState<ChatMessage[]>([]);
  const [kickPinned, setKickPinned] = useState<{ authorName: string; text: string } | null>(null);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'community' | 'kick-ws'>('all');
  const [kickConnected, setKickConnected] = useState(false);
  const [loadingKickChat, setLoadingKickChat] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [slowCooldown, setSlowCooldown] = useState(0);
  const [pinnedNotice, setPinnedNotice] = useState<ChannelPin | null>(null);
  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const lastMsgIdRef = useRef<string>('');
  const resolvedKickChannelIdRef = useRef<number | null>(channel.kickChannelId ?? null);

  const allowKickWs = siteConfig?.enableKickWsChat !== false;
  const maxChatLen = Math.max(40, Math.min(300, siteConfig?.chatMaxLength ?? 300));
  const slowModeSec = Math.max(0, Math.min(120, siteConfig?.chatSlowModeSec ?? 0));
  const linksAllowed = siteConfig?.linksAllowedInChat !== false;
  const blockedWords = siteConfig?.blockedWords || [];

  useEffect(() => {
    resolvedKickChannelIdRef.current = channel.kickChannelId ?? null;
  }, [channel.slug, channel.kickChannelId]);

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

  // مزامنة شات Kick المباشر (يعمل للجميع سواءً مسجلين أو زوار عبر واجهة Kick الرسمية الحديثة)
  const syncKickLiveChat = useCallback(
    async (isInitial = false) => {
      if (!chatEnabled || !allowKickWs) return;
      if (isInitial) setLoadingKickChat(true);
      try {
        const res = await fetchKickChannelChat(
          channel.username || channel.slug,
          resolvedKickChannelIdRef.current
        );
        if (res.channelId) {
          resolvedKickChannelIdRef.current = res.channelId;
        }
        if (!res.ok) {
          setKickConnected(false);
          return;
        }
        setKickConnected(true);
        if (res.pinnedMessage) {
          setKickPinned(res.pinnedMessage);
        } else {
          setKickPinned(null);
        }
        const incoming: ChatMessage[] = res.messages.map((m) => ({
          id: `kick_${m.id}`,
          channelSlug: channel.slug,
          authorUid: 'kick',
          authorName: m.authorName,
          authorColor: m.authorColor,
          badgeLabel: m.badgeLabel,
          text: m.text,
          isAdminBadge: false,
          createdAt: m.createdAt,
          source: 'kick-ws',
        }));

        setKickMessages((prev) => {
          const map = new Map<string, ChatMessage>();
          for (const oldMsg of prev) {
            map.set(oldMsg.id, oldMsg);
          }
          for (const nextMsg of incoming) {
            map.set(nextMsg.id, nextMsg);
          }
          return Array.from(map.values())
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
            .slice(-80);
        });
      } catch {
        setKickConnected(false);
      } finally {
        if (isInitial) setLoadingKickChat(false);
      }
    },
    [channel.slug, channel.username, chatEnabled, allowKickWs]
  );

  useEffect(() => {
    setKickMessages([]);
    setKickPinned(null);
    setKickConnected(false);
    lastMsgIdRef.current = '';
    setUnreadCount(0);
    setUserScrolledUp(false);
    isNearBottomRef.current = true;

    if (!chatEnabled || !allowKickWs) return;

    let cancelled = false;
    void syncKickLiveChat(true);

    const timer = window.setInterval(() => {
      if (cancelled || document.visibilityState === 'hidden') return;
      void syncKickLiveChat(false);
    }, 3500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [channel.slug, chatEnabled, allowKickWs, syncKickLiveChat]);

  const combined = useMemo(
    () =>
      [...kickMessages, ...messages]
        .filter((m) => sourceFilter === 'all' || m.source === sourceFilter)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [kickMessages, messages, sourceFilter]
  );

  // تمرير داخلي داخل حاوية الشات فقط (لا يسحب صفحة المتصفح أبداً أثناء مشاهدة البث)
  useEffect(() => {
    const newestId = combined.length > 0 ? combined[combined.length - 1].id : '';
    if (!newestId || newestId === lastMsgIdRef.current) return;

    const prevId = lastMsgIdRef.current;
    lastMsgIdRef.current = newestId;

    if (isNearBottomRef.current) {
      const el = listRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
      setUnreadCount(0);
    } else if (prevId) {
      const prevIdx = combined.findIndex((m) => m.id === prevId);
      const delta = prevIdx >= 0 ? combined.length - 1 - prevIdx : 1;
      if (delta > 0) {
        setUnreadCount((c) => Math.min(99, c + delta));
      }
    }
  }, [combined]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 80;
    isNearBottomRef.current = nearBottom;
    setUserScrolledUp(!nearBottom);
    if (nearBottom) {
      setUnreadCount(0);
    }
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

  // combined memo moved above scroll effect to track newest message id accurately

  return (
    <aside className="rf-surface rounded-3xl flex flex-col h-[430px] sm:h-[480px] lg:h-[610px] overflow-hidden relative">
      <div className="px-4 py-3 border-b border-purple-200/70 dark:border-purple-300/15 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ChatIcon className="w-5 h-5 text-[#7A00FF] dark:text-[#C9A8FF] shrink-0" />
            <h3 className="font-display-rf text-sm font-bold truncate">{t.chatTitle}</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {slowModeSec > 0 && (
              <span className="text-[10px] font-tabular font-bold text-amber-500">
                {slowModeSec}s
              </span>
            )}
            {allowKickWs && (
              <button
                type="button"
                onClick={() => syncKickLiveChat(true)}
                title={isAr ? 'تحديث شات Kick' : 'Refresh Kick Chat'}
                className="min-h-[34px] inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-xl rf-surface-soft hover:border-purple-400/50 transition-colors"
              >
                {kickConnected && (
                  <span className="rs-eq-bars shrink-0" aria-hidden="true">
                    <span className="rs-eq-bar" />
                    <span className="rs-eq-bar" />
                    <span className="rs-eq-bar" />
                  </span>
                )}
                <span className={kickConnected ? 'text-emerald-600 dark:text-emerald-300' : 'opacity-75'}>
                  {kickConnected ? 'Kick Live' : 'Kick'}
                </span>
                <RefreshIcon className={`w-3 h-3 opacity-70 ${loadingKickChat ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        {chatEnabled && (
          <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft text-[11px] font-semibold">
            {(
              [
                ['all', isAr ? 'الكل' : 'All'],
                ...(allowKickWs ? ([['kick-ws', `Kick (${kickMessages.length})`]] as const) : []),
                ['community', isAr ? `المجتمع (${messages.length})` : `Hub (${messages.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSourceFilter(key)}
                className={`flex-1 min-h-[34px] py-1 px-1.5 rounded-lg transition-colors whitespace-nowrap text-center ${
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

        {!pinnedNotice?.text && kickPinned && kickPinned.text && allowKickWs && (
          <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs space-y-0.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
              <span>{isAr ? 'مثبت في شات Kick' : 'Pinned in Kick Chat'}</span>
              <span className="truncate">{kickPinned.authorName}</span>
            </div>
            <p className="text-purple-950 dark:text-purple-50 font-medium leading-relaxed break-words line-clamp-2">
              {renderChatTextWithEmotes(kickPinned.text)}
            </p>
          </div>
        )}
      </div>

      {!chatEnabled ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-sm text-purple-700/75 dark:text-purple-200/75">
          {t.chatDisabled}
        </div>
      ) : !user && !allowKickWs ? (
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
            className="flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-2 text-sm relative"
          >
            {combined.length === 0 ? (
              <div className="text-xs text-center text-purple-700/70 dark:text-purple-200/70 py-10 space-y-2">
                {loadingKickChat ? (
                  <p>{isAr ? 'جاري جلب رسائل شات Kick...' : 'Loading Kick stream chat...'}</p>
                ) : (
                  <p>
                    {isAr
                      ? 'لا توجد رسائل حديثة بعد — سيظهر شات البث والمجتمع هنا تلقائياً.'
                      : 'No recent messages yet — Kick stream chat and community messages appear here.'}
                  </p>
                )}
              </div>
            ) : (
              combined.map((m) => (
                <div
                  key={m.id}
                  className="group px-3 py-2 rounded-2xl rf-surface-soft flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs mb-0.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (user) {
                            setText((prev) => `@${m.authorName} ${prev}`.slice(0, maxChatLen));
                          }
                        }}
                        style={m.authorColor ? { color: m.authorColor } : undefined}
                        className="font-bold text-[#7A00FF] dark:text-[#C9A8FF] hover:underline truncate max-w-[160px]"
                      >
                        {m.authorName}
                      </button>
                      {m.isAdminBadge && (
                        <span className="text-[10px] font-bold text-amber-500">
                          {isAr ? 'المسؤول' : 'Admin'}
                        </span>
                      )}
                      {m.badgeLabel && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-purple-500/15 text-purple-700 dark:text-purple-200">
                          {m.badgeLabel}
                        </span>
                      )}
                      {m.source === 'kick-ws' && (
                        <span className="text-[10px] font-bold text-emerald-500">Kick</span>
                      )}
                    </div>
                    <p className="text-purple-950 dark:text-purple-50/95 break-words leading-relaxed">
                      {renderChatTextWithEmotes(m.text)}
                    </p>
                  </div>

                  {isAdmin && m.source !== 'kick-ws' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMsg(m.id)}
                      className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-rose-500/20 text-rose-400 transition-opacity shrink-0"
                      aria-label="Delete message"
                    >
                      <TrashIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {userScrolledUp && (
            <button
              type="button"
              onClick={() => {
                const el = listRef.current;
                if (el) el.scrollTop = el.scrollHeight;
                isNearBottomRef.current = true;
                setUserScrolledUp(false);
                setUnreadCount(0);
              }}
              className="mx-auto mb-1.5 px-3.5 py-1.5 rounded-full rf-btn-primary text-[11px] font-bold flex items-center gap-1.5 shadow-lg cursor-pointer"
            >
              <ArrowDownIcon className="w-3.5 h-3.5" />
              <span>
                {unreadCount > 0
                  ? isAr
                    ? `أحدث الرسائل (${unreadCount})`
                    : `Latest Messages (${unreadCount})`
                  : isAr
                  ? 'أحدث الرسائل'
                  : 'Latest Messages'}
              </span>
            </button>
          )}

          {user ? (
            <div className="px-3 pt-2 border-t border-purple-200/70 dark:border-purple-300/15 space-y-2 pb-3">
              {chatNotice && (
                <p className="text-[11px] font-semibold text-rose-400 px-1">{chatNotice}</p>
              )}

              <div className="flex items-center gap-1.5 overflow-x-auto rf-scroll-clean">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setText((prev) => `${prev}${emoji}`.slice(0, maxChatLen))}
                    className="min-w-[38px] min-h-[34px] px-2 rounded-xl rf-surface-soft hover:bg-purple-600/25 text-xs transition-colors shrink-0"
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
                      ? `${isAr ? 'انتظر' : 'Wait'} ${slowCooldown}s...`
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
          ) : (
            <div className="px-3.5 py-3 border-t border-purple-200/70 dark:border-purple-300/15 flex items-center justify-between gap-2 text-xs">
              <span className="text-purple-800/80 dark:text-purple-200/80 truncate">
                {isAr ? 'سجّل الدخول للمشاركة في دردشة المجتمع' : 'Sign in to chat with the community'}
              </span>
              <button
                type="button"
                onClick={onRequireSignIn}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xl rf-btn-primary font-bold shrink-0"
              >
                {t.signIn}
              </button>
            </div>
          )}
        </>
      )}
    </aside>
  );
};
