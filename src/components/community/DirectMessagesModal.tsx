import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2, MessageSquare, Search, Send, ShieldBan, X } from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import { DirectMessage, DirectMessageThread, UserPublic } from '../../types/community';

interface DirectMessagesModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTargetUid?: string | null;
}

export const DirectMessagesModal: React.FC<DirectMessagesModalProps> = ({
  isOpen,
  onClose,
  initialTargetUid,
}) => {
  const { firebaseUser, isVerified } = useAuth();
  const { fetchDmThreads, startOrOpenDmThread, fetchDmMessages, sendDmMessage } = useCommunity();

  const [threads, setThreads] = useState<DirectMessageThread[]>([]);
  const [members, setMembers] = useState<UserPublic[]>([]);
  const [activeThread, setActiveThread] = useState<DirectMessageThread | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !firebaseUser || !isVerified) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    Promise.all([
      fetchDmThreads(),
      getDocs(query(collection(db, 'usersPublic'), limit(40))).then((snap) =>
        snap.docs.map((d) => d.data() as UserPublic)
      ),
    ])
      .then(async ([tList, mList]) => {
        if (cancelled) return;
        setThreads(tList);
        setMembers(mList.filter((m) => m.uid !== firebaseUser.uid && !m.isBanned));

        if (initialTargetUid && initialTargetUid !== firebaseUser.uid) {
          const matched = mList.find((m) => m.uid === initialTargetUid);
          const targetDoc =
            matched ||
            (await getDoc(doc(db, 'usersPublic', initialTargetUid)).then((s) =>
              s.exists() ? (s.data() as UserPublic) : null
            ));
          if (targetDoc && !cancelled) {
            try {
              const thread = await startOrOpenDmThread(targetDoc);
              setActiveThread(thread);
              setThreads((prev) =>
                prev.some((p) => p.id === thread.id) ? prev : [thread, ...prev]
              );
            } catch (err) {
              setError(err instanceof Error ? err.message : 'تعذر بدء المحادثة.');
            }
          }
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'تعذر تحميل الرسائل.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, firebaseUser, isVerified, initialTargetUid, fetchDmThreads, startOrOpenDmThread]);

  useEffect(() => {
    if (!activeThread) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoadingMsgs(true);
    fetchDmMessages(activeThread.id)
      .then((list) => {
        if (!cancelled) setMessages(list);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'تعذر تحميل الرسائل.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeThread, fetchDmMessages]);

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return members.slice(0, 8);
    return members
      .filter(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          m.handle.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [members, searchTerm]);

  if (!isOpen) return null;

  const getOtherParticipant = (thread: DirectMessageThread) => {
    const otherUid =
      thread.participants.find((uid) => uid !== firebaseUser?.uid) || thread.participants[0] || '';
    return {
      uid: otherUid,
      name: thread.participantNames?.[otherUid] || 'عضو ريسبكت',
      avatar: thread.participantAvatars?.[otherUid] || '',
    };
  };

  const handleOpenMemberChat = async (member: UserPublic) => {
    setError('');
    try {
      const thread = await startOrOpenDmThread(member);
      setThreads((prev) => (prev.some((t) => t.id === thread.id) ? prev : [thread, ...prev]));
      setActiveThread(thread);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر فتح المحادثة.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !draft.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      const sent = await sendDmMessage(activeThread.id, draft);
      setMessages((prev) => [...prev, sent]);
      setThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id ? { ...t, lastMessageText: sent.text } : t
        )
      );
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الرسالة.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-3xl h-[86vh] max-h-[680px] rounded-3xl bg-[#100D19] border border-white/10 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 bg-black/30">
          <div className="flex items-center gap-2.5">
            {activeThread && (
              <button
                type="button"
                onClick={() => setActiveThread(null)}
                className="sm:hidden p-1.5 rounded-lg bg-white/5 text-zinc-300"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <MessageSquare className="w-4 h-4 text-[#C084FC]" />
            <h3 className="text-sm font-bold text-white">
              {activeThread ? getOtherParticipant(activeThread).name : 'الرسائل الخاصة'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="px-4 py-2 text-xs text-rose-300 bg-rose-500/10 border-b border-rose-500/20">
            {error}
          </div>
        )}

        <div className="flex-1 min-h-0 flex">
          {/* Sidebar: Threads + Member Search */}
          <aside
            className={`${
              activeThread ? 'hidden sm:flex' : 'flex'
            } w-full sm:w-72 flex-col border-l border-white/10 bg-black/20`}
          >
            <div className="p-3 border-b border-white/10">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="ابحث عن عضو لبدء محادثة..."
                  className="w-full rounded-xl bg-black/40 border border-white/10 pr-8 pl-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9730FF]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-3">
              {loading && (
                <div className="flex items-center justify-center py-6 text-zinc-400 text-xs gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#9730FF]" />
                  جاري التحميل...
                </div>
              )}

              {threads.length > 0 && (
                <div className="space-y-1">
                  <p className="px-2 text-[10px] font-bold text-zinc-500">المحادثات الحالية</p>
                  {threads.map((t) => {
                    const other = getOtherParticipant(t);
                    const isActive = activeThread?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveThread(t)}
                        className={`w-full text-right p-2.5 rounded-2xl flex items-center gap-2.5 transition ${
                          isActive
                            ? 'bg-[#9730FF]/20 border border-[#9730FF]/40'
                            : 'hover:bg-white/5 border border-transparent'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-full bg-[#1C142D] border border-white/10 flex items-center justify-center text-xs font-bold text-white overflow-hidden shrink-0">
                          {other.avatar ? (
                            <img src={other.avatar} alt="" className="w-full h-full object-cover" />
                          ) : (
                            other.name.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-white truncate">{other.name}</p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {t.lastMessageText || 'ابدأ المحادثة الآن'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="space-y-1">
                <p className="px-2 text-[10px] font-bold text-zinc-500">بدء محادثة جديدة</p>
                {filteredMembers.map((m) => (
                  <button
                    key={m.uid}
                    type="button"
                    disabled={m.allowDMs === false}
                    onClick={() => void handleOpenMemberChat(m)}
                    className="w-full text-right p-2 rounded-xl hover:bg-white/5 disabled:opacity-50 flex items-center justify-between gap-2 transition"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-white/5 flex items-center justify-center text-[11px] font-bold text-zinc-200 overflow-hidden shrink-0">
                        {m.avatarUrl ? (
                          <img src={m.avatarUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          m.displayName.charAt(0)
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-200 truncate">{m.displayName}</p>
                        <p className="text-[10px] text-zinc-500 truncate">@{m.handle}</p>
                      </div>
                    </div>
                    {m.allowDMs === false && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-zinc-500 shrink-0">
                        <ShieldBan className="w-3 h-3" /> مغلق
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Active Chat Area */}
          <section
            className={`${
              activeThread ? 'flex' : 'hidden sm:flex'
            } flex-1 flex-col min-w-0 bg-black/10`}
          >
            {!activeThread ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-zinc-500">
                <MessageSquare className="w-10 h-10 mb-3 text-[#9730FF]/50" />
                <p className="text-sm font-semibold text-zinc-300">اختر محادثة أو عضواً</p>
                <p className="text-xs text-zinc-500 mt-1">
                  يمكنك مراسلة أي عضو مفعل للرسائل الخاصة بشكل مباشر وآمن.
                </p>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                  {loadingMsgs ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-5 h-5 animate-spin text-[#9730FF]" />
                    </div>
                  ) : messages.length === 0 ? (
                    <p className="text-center text-xs text-zinc-500 py-8">
                      لا توجد رسائل بعد — أرسل أول رسالة!
                    </p>
                  ) : (
                    messages.map((m) => {
                      const mine = m.senderId === firebaseUser?.uid;
                      return (
                        <div
                          key={m.id}
                          className={`flex ${mine ? 'justify-start' : 'justify-end'}`}
                        >
                          <div
                            className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                              mine
                                ? 'bg-[#9730FF] text-white'
                                : 'bg-[#1A1628] border border-white/10 text-zinc-200'
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleSend}
                  className="p-3 border-t border-white/10 bg-black/30 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="اكتب رسالتك الخاصة..."
                    maxLength={1500}
                    className="flex-1 rounded-2xl bg-black/50 border border-white/10 px-4 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9730FF]"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    className="w-10 h-10 rounded-2xl bg-[#9730FF] hover:bg-[#8218F5] disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition"
                  >
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
