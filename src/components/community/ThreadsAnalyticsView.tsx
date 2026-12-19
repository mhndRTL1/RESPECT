import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  ExternalLink,
  Film,
  Heart,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import { uploadCommunityMedia } from '../../lib/communityMediaUpload';
import {
  CommunityClip,
  CommunityThread,
  sanitizeSafeMediaUrl,
  StreamPlatform,
  StreamScheduleItem,
  ThreadReply,
} from '../../types/community';

interface ThreadsAnalyticsViewProps {
  onOpenAuth: () => void;
}

type HubTab = 'threads' | 'analytics' | 'clips' | 'schedule';

export const ThreadsAnalyticsView: React.FC<ThreadsAnalyticsViewProps> = ({ onOpenAuth }) => {
  const { firebaseUser, isVerified, isAdmin, hasPermission, dataSaver } = useAuth();
  const {
    kickChannels,
    kickStats,
    fetchCommunityThreads,
    createCommunityThread,
    fetchThreadReplies,
    addThreadReply,
    deleteCommunityThread,
    fetchCommunityClips,
    createCommunityClip,
    likeCommunityClip,
    deleteCommunityClip,
    fetchStreamSchedules,
    createStreamSchedule,
    deleteStreamSchedule,
  } = useCommunity();

  const [tab, setTab] = useState<HubTab>('threads');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Threads state (#23)
  const [threads, setThreads] = useState<CommunityThread[]>([]);
  const [threadFilter, setThreadFilter] = useState<'all' | CommunityThread['category']>('all');
  const [showNewThread, setShowNewThread] = useState(false);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadBody, setNewThreadBody] = useState('');
  const [newThreadCat, setNewThreadCat] = useState<CommunityThread['category']>('Respect');
  const [expandedThreadId, setExpandedThreadId] = useState<string | null>(null);
  const [repliesMap, setRepliesMap] = useState<Record<string, ThreadReply[]>>({});
  const [replyDraft, setReplyDraft] = useState('');

  // Weekly AI Digest (#28)
  const [aiDigest, setAiDigest] = useState<{
    title: string;
    bulletInsights: string[];
    mvpShoutout: string;
  } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Clips state (#25)
  const [clips, setClips] = useState<CommunityClip[]>([]);
  const [showNewClip, setShowNewClip] = useState(false);
  const [clipTitle, setClipTitle] = useState('');
  const [clipStreamer, setClipStreamer] = useState('drb7h');
  const [clipUrl, setClipUrl] = useState('');
  const [clipUploading, setClipUploading] = useState(false);

  // Schedule state (#7)
  const [schedules, setSchedules] = useState<StreamScheduleItem[]>([]);
  const [schedSlug, setSchedSlug] = useState('drb7h');
  const [schedName, setSchedName] = useState('DRB7H');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedPlatform, setSchedPlatform] = useState<Exclude<StreamPlatform, 'none'>>('kick');
  const [schedTime, setSchedTime] = useState('');

  const canManageStreams = hasPermission('manageNewsAndStreams');
  const canDeleteContent = hasPermission('deleteOrHideContent');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    if (tab === 'threads') {
      fetchCommunityThreads()
        .then((res) => !cancelled && setThreads(res))
        .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'تعذر تحميل الثريدات.'))
        .finally(() => !cancelled && setLoading(false));
    } else if (tab === 'clips') {
      fetchCommunityClips()
        .then((res) => !cancelled && setClips(res))
        .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'تعذر تحميل اللقطات.'))
        .finally(() => !cancelled && setLoading(false));
    } else if (tab === 'schedule') {
      fetchStreamSchedules()
        .then((res) => !cancelled && setSchedules(res))
        .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'تعذر تحميل الجدول.'))
        .finally(() => !cancelled && setLoading(false));
    } else {
      setLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [tab, fetchCommunityThreads, fetchCommunityClips, fetchStreamSchedules]);

  const filteredThreads = useMemo(
    () =>
      threadFilter === 'all' ? threads : threads.filter((t) => t.category === threadFilter),
    [threads, threadFilter]
  );

  const sortedStats = useMemo(() => {
    return Object.values(kickStats)
      .sort((a, b) => b.peakViewers - a.peakViewers)
      .slice(0, 12);
  }, [kickStats]);

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }
    setError('');
    try {
      const created = await createCommunityThread(newThreadTitle, newThreadBody, newThreadCat);
      setThreads((prev) => [created, ...prev]);
      setNewThreadTitle('');
      setNewThreadBody('');
      setShowNewThread(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر نشر الثريد.');
    }
  };

  const handleToggleThread = async (threadId: string) => {
    if (expandedThreadId === threadId) {
      setExpandedThreadId(null);
      return;
    }
    setExpandedThreadId(threadId);
    if (!repliesMap[threadId]) {
      try {
        const list = await fetchThreadReplies(threadId);
        setRepliesMap((prev) => ({ ...prev, [threadId]: list }));
      } catch {
        // Ignore
      }
    }
  };

  const handleAddReply = async (threadId: string) => {
    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }
    if (!replyDraft.trim()) return;
    try {
      const rep = await addThreadReply(threadId, replyDraft);
      setRepliesMap((prev) => ({ ...prev, [threadId]: [...(prev[threadId] || []), rep] }));
      setThreads((prev) =>
        prev.map((t) => (t.id === threadId ? { ...t, repliesCount: t.repliesCount + 1 } : t))
      );
      setReplyDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال الرد.');
    }
  };

  const handleGenerateWeeklyAi = async () => {
    setAiLoading(true);
    setError('');
    try {
      const res = await fetch('/api/ai/weekly-digest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threads: threads.slice(0, 6).map((t) => ({ title: t.title, category: t.category })),
          streams: kickChannels
            .slice(0, 8)
            .map((c) => ({
              displayName: c.displayName,
              viewerCount: c.viewerCount,
              streamTitle: c.streamTitle,
            })),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        title?: string;
        bulletInsights?: string[];
        mvpShoutout?: string;
      };
      if (!res.ok) throw new Error(json.error || 'تعذر توليد الملخص.');
      setAiDigest({
        title: json.title || 'ملخص الأسبوع',
        bulletInsights: json.bulletInsights || [],
        mvpShoutout: json.mvpShoutout || '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر الاتصال بخدمة التلخيص.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleClipFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setClipUploading(true);
    setError('');
    try {
      const res = await uploadCommunityMedia(file, firebaseUser.uid, 'uploads');
      setClipUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر رفع المقطع.');
    } finally {
      setClipUploading(false);
    }
  };

  const handleCreateClip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isVerified) {
      onOpenAuth();
      return;
    }
    try {
      const created = await createCommunityClip(clipTitle, clipStreamer, clipUrl);
      setClips((prev) => [created, ...prev]);
      setClipTitle('');
      setClipUrl('');
      setShowNewClip(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر نشر المقطع.');
    }
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageStreams || !schedTime) return;
    try {
      const created = await createStreamSchedule(
        schedSlug,
        schedName,
        schedTitle,
        schedPlatform,
        schedTime
      );
      setSchedules((prev) => [...prev, created]);
      setSchedTitle('');
      setSchedTime('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة الموعد.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-[#110D1B]/95 border border-white/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-white">الثريدات وتحليلات البثوث والمقاطع</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              تحليلات الستريمرز، ثريدات Respect العميقة، مقاطع KICK، وجدول البثوث القادمة.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['threads', 'ثريدات Respect', MessageSquare],
                ['analytics', 'تحليلات البثوث', BarChart3],
                ['clips', 'مقاطع KICK', Film],
                ['schedule', 'جدول البثوث', CalendarClock],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                  tab === id
                    ? 'bg-[#9730FF] text-white shadow-lg shadow-[#9730FF]/25'
                    : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {tab === 'threads' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'Respect', 'تحليل بث', 'نقاش عميق'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setThreadFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    threadFilter === cat
                      ? 'bg-[#9730FF]/20 border-[#9730FF] text-white'
                      : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat === 'all' ? 'الكل' : cat}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowNewThread((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-[#9730FF] hover:bg-[#8218F5] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              ثريد جديد
            </button>
          </div>

          {showNewThread && (
            <form
              onSubmit={handleCreateThread}
              className="rounded-3xl bg-[#110D1B] border border-[#9730FF]/30 p-4 space-y-3"
            >
              <div className="flex flex-wrap gap-2">
                {(['Respect', 'تحليل بث', 'نقاش عميق'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewThreadCat(c)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold ${
                      newThreadCat === c ? 'bg-[#9730FF] text-white' : 'bg-white/5 text-zinc-300'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={newThreadTitle}
                onChange={(e) => setNewThreadTitle(e.target.value)}
                placeholder="عنوان الثريد أو التحليل..."
                required
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white focus:border-[#9730FF] focus:outline-none"
              />
              <textarea
                value={newThreadBody}
                onChange={(e) => setNewThreadBody(e.target.value)}
                placeholder="اكتب تحليلك أو تفاصيل النقاش..."
                rows={4}
                required
                className="w-full rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white focus:border-[#9730FF] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewThread(false)}
                  className="px-3 py-1.5 rounded-xl bg-white/5 text-xs text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#9730FF] text-xs font-bold text-white"
                >
                  نشر الثريد
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-[#9730FF]" />
            </div>
          ) : filteredThreads.length === 0 ? (
            <div className="rounded-3xl bg-[#110D1B] border border-white/10 p-8 text-center text-xs text-zinc-400">
              لا توجد ثريدات في هذا التصنيف بعد. كن أول من يبدأ تحليلاً!
            </div>
          ) : (
            filteredThreads.map((thr) => {
              const isOpen = expandedThreadId === thr.id;
              const reps = repliesMap[thr.id] || [];
              return (
                <article
                  key={thr.id}
                  className="rounded-3xl bg-[#110D1B] border border-white/10 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#9730FF]/20 text-[#C084FC] mb-1.5">
                        {thr.category}
                      </span>
                      <h3 className="text-sm font-bold text-white">{thr.title}</h3>
                      <p className="text-[11px] text-zinc-500 mt-0.5">بواسطة {thr.authorName}</p>
                    </div>
                    {(thr.authorId === firebaseUser?.uid || canDeleteContent || isAdmin) && (
                      <button
                        type="button"
                        onClick={async () => {
                          setError('');
                          try {
                            await deleteCommunityThread(thr.id);
                            setThreads((prev) => prev.filter((x) => x.id !== thr.id));
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'تعذر حذف الثريد.');
                          }
                        }}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed">{thr.body}</p>
                  <div className="flex items-center justify-between pt-2 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() => void handleToggleThread(thr.id)}
                      className="text-xs font-semibold text-[#C084FC] hover:underline inline-flex items-center gap-1"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {isOpen ? 'إخفاء الردود' : `عرض الردود (${thr.repliesCount})`}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="pt-2 space-y-2 border-t border-white/10">
                      {reps.map((r) => (
                        <div key={r.id} className="rounded-2xl bg-black/30 p-2.5 text-xs">
                          <span className="font-bold text-[#C084FC]">{r.authorName}: </span>
                          <span className="text-zinc-200">{r.body}</span>
                        </div>
                      ))}
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          placeholder="أضف تعليقك على الثريد..."
                          className="flex-1 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white focus:border-[#9730FF] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddReply(thr.id)}
                          className="px-3.5 rounded-xl bg-[#9730FF] text-white text-xs font-bold inline-flex items-center"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {tab === 'analytics' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-gradient-to-br from-[#23103E] to-[#110D1B] border border-[#9730FF]/35 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C084FC]" />
                <h3 className="text-sm font-bold text-white">ملخص الأسبوع بالذكاء الاصطناعي</h3>
              </div>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleGenerateWeeklyAi()}
                className="px-4 py-2 rounded-xl bg-[#9730FF] hover:bg-[#8218F5] disabled:opacity-50 text-xs font-bold text-white inline-flex items-center gap-1.5"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                توليد الملخص الآن
              </button>
            </div>
            {aiDigest && (
              <div className="rounded-2xl bg-black/40 border border-white/10 p-3.5 space-y-2">
                <p className="text-xs font-bold text-[#C084FC]">{aiDigest.title}</p>
                <ul className="space-y-1 text-xs text-zinc-200 list-disc list-inside">
                  {aiDigest.bulletInsights.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-emerald-300 pt-1">{aiDigest.mvpShoutout}</p>
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-[#110D1B] border border-white/10 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">أعلى ذروات المشاهدين المرصودة</h3>
            </div>
            {sortedStats.length === 0 ? (
              <p className="text-xs text-zinc-400 py-4">
                يتم تسجيل ذروات المشاهدين تلقائياً أثناء نشاط البثوث المباشرة كل 20 ثانية.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {sortedStats.map((st) => (
                  <div
                    key={st.slug}
                    className="rounded-2xl bg-black/35 border border-white/10 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{st.displayName}</span>
                      <span className="text-[11px] font-bold text-emerald-400">
                        ذروة: {st.peakViewers.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate">
                      {st.lastTitle || 'بث مباشر على KICK'}
                    </p>
                    <p className="text-[10px] text-zinc-500">مرات الرصد أونلاين: {st.liveChecks}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'clips' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowNewClip((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-[#9730FF] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              مشاركة لقطة جديدة
            </button>
          </div>

          {showNewClip && (
            <form
              onSubmit={handleCreateClip}
              className="rounded-3xl bg-[#110D1B] border border-[#9730FF]/30 p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={clipTitle}
                  onChange={(e) => setClipTitle(e.target.value)}
                  placeholder="عنوان اللقطة..."
                  required
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={clipStreamer}
                  onChange={(e) => setClipStreamer(e.target.value)}
                  placeholder="اسم قناة الستريمر (مثال: drb7h)"
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={clipUrl}
                  onChange={(e) => setClipUrl(e.target.value)}
                  placeholder="رابط اللقطة من KICK أو ارفع فيديو MP4/WebM"
                  required
                  className="flex-1 min-w-[200px] rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <label className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer">
                  {clipUploading ? 'جاري الرفع...' : 'رفع مقطع'}
                  <input type="file" accept="video/mp4,video/webm" hidden onChange={handleClipFile} />
                </label>
              </div>
              <button
                type="submit"
                disabled={clipUploading}
                className="px-4 py-2 rounded-xl bg-[#9730FF] text-xs font-bold text-white"
              >
                نشر اللقطة
              </button>
            </form>
          )}

          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-[#9730FF]" />
            </div>
          ) : clips.length === 0 ? (
            <div className="rounded-3xl bg-[#110D1B] border border-white/10 p-8 text-center text-xs text-zinc-400">
              لا توجد مقاطع منشورة بعد.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {clips.map((c) => {
                const safeClipUrl = sanitizeSafeMediaUrl(c.clipUrl);
                const isDirectVideo =
                  Boolean(safeClipUrl) &&
                  (safeClipUrl.startsWith('/api/media/') || /\.(mp4|webm)$/i.test(safeClipUrl));
                return (
                  <div
                    key={c.id}
                    className="rounded-3xl bg-[#110D1B] border border-white/10 p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold text-emerald-400">{c.streamerSlug}</span>
                        <h4 className="text-sm font-bold text-white">{c.title}</h4>
                        <p className="text-[11px] text-zinc-500">بواسطة {c.authorName}</p>
                      </div>
                      {(c.authorId === firebaseUser?.uid || canDeleteContent) && (
                        <button
                          type="button"
                          onClick={async () => {
                            setError('');
                            try {
                              await deleteCommunityClip(c.id);
                              setClips((prev) => prev.filter((x) => x.id !== c.id));
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'تعذر حذف المقطع.');
                            }
                          }}
                          className="p-1.5 rounded-lg bg-white/5 text-zinc-400 hover:text-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {isDirectVideo && !dataSaver ? (
                      <video
                        src={safeClipUrl}
                        controls
                        preload="metadata"
                        className="w-full rounded-2xl max-h-56 bg-black"
                      />
                    ) : safeClipUrl ? (
                      <a
                        href={safeClipUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full rounded-2xl bg-black/40 border border-white/10 p-3 text-xs text-[#C084FC] hover:underline inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {dataSaver ? 'اضغط لمشاهدة المقطع (توفير البيانات مفعّل)' : 'فتح اللقطة'}
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={async () => {
                        if (!firebaseUser || !isVerified) {
                          onOpenAuth();
                          return;
                        }
                        setError('');
                        try {
                          await likeCommunityClip(c.id);
                          setClips((prev) =>
                            prev.map((x) => (x.id === c.id ? { ...x, likesCount: x.likesCount + 1 } : x))
                          );
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'تعذر تسجيل الإعجاب.');
                        }
                      }}
                      className="px-3 py-1 rounded-xl bg-white/5 hover:bg-rose-500/20 text-xs text-zinc-200 inline-flex items-center gap-1.5"
                    >
                      <Heart className="w-3.5 h-3.5 text-rose-400" />
                      {c.likesCount}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'schedule' && (
        <div className="space-y-3">
          {canManageStreams && (
            <form
              onSubmit={handleAddSchedule}
              className="rounded-3xl bg-[#110D1B] border border-[#9730FF]/30 p-4 space-y-3"
            >
              <p className="text-xs font-bold text-white">إضافة موعد بث متوقع (للإدارة والمشرفين)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={schedSlug}
                  onChange={(e) => setSchedSlug(e.target.value)}
                  placeholder="معرّف القناة (slug)"
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  placeholder="اسم الستريمر"
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={schedTitle}
                  onChange={(e) => setSchedTitle(e.target.value)}
                  placeholder="عنوان أو موضوع البث القادم..."
                  required
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
                <input
                  type="datetime-local"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  required
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <select
                  value={schedPlatform}
                  onChange={(e) => setSchedPlatform(e.target.value as Exclude<StreamPlatform, 'none'>)}
                  className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-white"
                >
                  <option value="kick">KICK</option>
                  <option value="twitch">Twitch</option>
                  <option value="youtube">YouTube</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#9730FF] text-xs font-bold text-white"
                >
                  حفظ الموعد
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-[#9730FF]" />
            </div>
          ) : schedules.length === 0 ? (
            <div className="rounded-3xl bg-[#110D1B] border border-white/10 p-8 text-center text-xs text-zinc-400">
              لا توجد بثوث مجدولة حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {schedules.map((sc) => (
                <div
                  key={sc.id}
                  className="rounded-3xl bg-[#110D1B] border border-white/10 p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-emerald-400">{sc.streamerName}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-lg bg-white/5 text-zinc-300 uppercase">
                        {sc.platform}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-white mt-1">{sc.title}</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {sc.scheduledAt?.toDate ? sc.scheduledAt.toDate().toLocaleString('ar-SA') : 'قريباً'}
                    </p>
                  </div>
                  {canManageStreams && (
                    <button
                      type="button"
                      onClick={async () => {
                        setError('');
                        try {
                          await deleteStreamSchedule(sc.id);
                          setSchedules((prev) => prev.filter((x) => x.id !== sc.id));
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'تعذر حذف الموعد.');
                        }
                      }}
                      className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
