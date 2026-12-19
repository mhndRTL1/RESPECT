import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  BellOff,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  LayoutGrid,
  MessageSquare,
  Pin,
  PinOff,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCommunity } from '../../context/CommunityContext';
import { formatCompactCount, sortKickChannels } from '../../lib/communityKickCompat';
import {
  CATEGORY_LABELS,
  CommunityPost,
  PLATFORM_LABELS,
  PostCategory,
  SCHEMA_LIMITS,
  sanitizeSafeHttpUrl,
} from '../../types/community';
import { PostDetailModal } from './PostDetailModal';
import { RespectEmblem } from './RespectLogo';

const PosterGeneratorModal = lazy(() =>
  import('./PosterGeneratorModal').then((m) => ({ default: m.PosterGeneratorModal }))
);

interface FeedSectionProps {
  onOpenAuth: () => void;
  onSelectMember: (uid: string) => void;
  onWatchStream?: (slug: string) => void;
  deepLinkPostId?: string | null;
  onClearDeepLink?: () => void;
}

export const FeedSection: React.FC<FeedSectionProps> = ({
  onOpenAuth,
  onSelectMember,
  onWatchStream,
  deepLinkPostId,
  onClearDeepLink,
}) => {
  const {
    firebaseUser,
    isVerified,
    isAdmin,
    isModerator,
    isBanned,
    isMuted,
    hasPermission,
    userPrivate,
    updateNotificationPrefs,
  } = useAuth();
  const {
    settings,
    posts,
    postsLoading,
    kickChannels,
    kickBatchChecking,
    syncAllKickChannels,
    likedIds,
    bookmarkedIds,
    toggleLike,
    toggleBookmark,
    createPost,
    updatePost,
    deletePost,
  } = useCommunity();

  const canPinPosts = hasPermission('pinMessages');
  const canModeratePosts = hasPermission('deleteOrHideContent');

  const [categoryFilter, setCategoryFilter] = useState<'all' | PostCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [selectedPost, setSelectedPost] = useState<CommunityPost | null>(null);
  const activeSelectedPost = useMemo(
    () => (selectedPost ? posts.find((p) => p.id === selectedPost.id) || selectedPost : null),
    [selectedPost, posts]
  );
  const [posterPost, setPosterPost] = useState<CommunityPost | null>(null);
  const [actionError, setActionError] = useState('');
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);

  useEffect(() => {
    if (!deepLinkPostId || posts.length === 0) return;
    const match = posts.find((p) => p.id === deepLinkPostId);
    if (match) {
      setSelectedPost(match);
      onClearDeepLink?.();
    }
  }, [deepLinkPostId, posts, onClearDeepLink]);

  // KICK Full Roster & View Mode (#9)
  const [kickViewMode, setKickViewMode] = useState<'stories' | 'cards'>('stories');
  const [showAllKick, setShowAllKick] = useState(false);
  const [kickSearch, setKickSearch] = useState('');
  const [kickStatusFilter, setKickStatusFilter] = useState<'all' | 'live' | 'offline' | 'subscribed'>('all');
  const [kickBarSubscribedOnly, setKickBarSubscribedOnly] = useState(false);

  // Catch-Up Summary (#10) when absent >= 4 hours
  const [prevVisitMs] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('respect_last_visit_ms') || '0');
      return Number.isFinite(raw) ? raw : 0;
    } catch {
      return 0;
    }
  });
  const [catchUpDismissed, setCatchUpDismissed] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('respect_last_visit_ms', String(Date.now()));
    } catch {
      // Ignore storage error
    }
  }, []);

  const sortedKickChannels = useMemo(() => sortKickChannels(kickChannels), [kickChannels]);
  const subscribedSet = useMemo(
    () => new Set(userPrivate?.subscribedKickChannels || []),
    [userPrivate?.subscribedKickChannels]
  );
  const liveKickCount = useMemo(
    () => sortedKickChannels.filter((c) => c.isLive).length,
    [sortedKickChannels]
  );
  const offlineKickCount = sortedKickChannels.length - liveKickCount;
  const previewKickChannels = useMemo(() => {
    const base = kickBarSubscribedOnly
      ? sortedKickChannels.filter((ch) => subscribedSet.has(ch.slug))
      : sortedKickChannels;
    const minCards = Math.max(12, liveKickCount);
    return base.slice(0, minCards);
  }, [sortedKickChannels, liveKickCount, kickBarSubscribedOnly, subscribedSet]);

  const filteredModalKickChannels = useMemo(() => {
    const q = kickSearch.trim().toLowerCase();
    return sortedKickChannels.filter((ch) => {
      if (kickStatusFilter === 'live' && !ch.isLive) return false;
      if (kickStatusFilter === 'offline' && ch.isLive) return false;
      if (kickStatusFilter === 'subscribed' && !subscribedSet.has(ch.slug)) return false;
      if (!q) return true;
      return ch.displayName.toLowerCase().includes(q) || ch.slug.toLowerCase().includes(q);
    });
  }, [sortedKickChannels, kickSearch, kickStatusFilter, subscribedSet]);

  // Member Discussion Composer
  const [showComposer, setShowComposer] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('');
  const [creating, setCreating] = useState(false);
  const [composerError, setComposerError] = useState('');

  // Smart Gemini Digest
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestError, setDigestError] = useState('');
  const [digestData, setDigestData] = useState<{ headline: string; highlights: string[] } | null>(
    null
  );

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [posts, categoryFilter, searchQuery]);

  const handleToggleKickSub = async (slug: string) => {
    if (!isVerified) {
      onOpenAuth();
      return;
    }
    setActionError('');
    try {
      const current = userPrivate?.subscribedKickChannels || [];
      const next = current.includes(slug)
        ? current.filter((s) => s !== slug)
        : [...current, slug];
      await updateNotificationPrefs({ subscribedKickChannels: next });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تحديث اشتراك القناة.');
    }
  };

  const handleLikePost = async (postId: string) => {
    if (!isVerified) {
      onOpenAuth();
      return;
    }
    setActionError('');
    try {
      await toggleLike(postId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تسجيل الإعجاب.');
    }
  };

  const handleBookmarkPost = async (postId: string) => {
    if (!isVerified) {
      onOpenAuth();
      return;
    }
    setActionError('');
    try {
      await toggleBookmark(postId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر حفظ المنشور.');
    }
  };

  const handleSharePost = async (post: CommunityPost) => {
    const deepUrl = `${window.location.origin}/?view=feed&post=${encodeURIComponent(post.id)}`;
    const shareText = `${post.title}\n${deepUrl}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, text: post.content.slice(0, 120), url: deepUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareText);
        setCopiedPostId(post.id);
        setTimeout(() => setCopiedPostId(null), 1800);
      }
    } catch {
      // User cancelled share sheet
    }
  };

  const handleGenerateDigest = async () => {
    if (posts.length === 0) return;
    setDigestLoading(true);
    setDigestError('');
    try {
      const res = await fetch('/api/ai/smart-digest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          posts: posts.slice(0, 6).map((p) => ({
            title: p.title,
            category: CATEGORY_LABELS[p.category],
            content: p.content.slice(0, 260),
          })),
        }),
      });
      const data = (await res.json()) as {
        headline?: string;
        highlights?: string[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر توليد الملخص.');
      }
      setDigestData({
        headline: data.headline || 'ملخص مجتمع ريسبكت',
        highlights: data.highlights || [],
      });
    } catch (err) {
      setDigestError(err instanceof Error ? err.message : 'تعذر الاتصال بالمساعد الذكي.');
    } finally {
      setDigestLoading(false);
    }
  };

  const handleCreateDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposerError('');
    setCreating(true);
    try {
      await createPost({
        title: newTitle,
        content: newContent,
        category: 'discussion',
        tags: newTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setNewTitle('');
      setNewContent('');
      setNewTags('');
      setShowComposer(false);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'تعذر نشر النقاش.');
    } finally {
      setCreating(false);
    }
  };

  const formatDate = (post: CommunityPost) => {
    if (!post.createdAt?.toDate) return 'الآن';
    return new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium' }).format(
      post.createdAt.toDate()
    );
  };

  const filterTabs: Array<{ id: 'all' | PostCategory; label: string }> = [
    { id: 'all', label: 'الكل' },
    { id: 'news', label: 'أخبار' },
    { id: 'stream', label: 'بثوث' },
    { id: 'announcement', label: 'إعلانات' },
    { id: 'update', label: 'تحديثات' },
    { id: 'discussion', label: 'نقاشات' },
  ];

  return (
    <section className="space-y-4 sm:space-y-5">
      {/* TikTok-style Category Pill Strip + Quick Actions (cleanly separated on mobile) */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar w-full sm:w-auto sm:flex-1">
            {filterTabs.map((tab) => {
              const active = categoryFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`min-h-[38px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#9730FF] text-white'
                      : 'bg-[#19181F] border border-white/10 text-zinc-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowSearch((v) => !v)}
              aria-label="بحث في المنشورات"
              className={`min-h-[38px] min-w-[38px] px-3 sm:px-0 sm:w-[38px] rounded-full border flex items-center justify-center gap-1.5 text-xs transition-colors cursor-pointer ${
                showSearch || searchQuery
                  ? 'bg-[#9730FF]/20 border-[#9730FF]/50 text-[#9730FF]'
                  : 'bg-[#19181F] border-white/10 text-zinc-300 hover:text-white'
              }`}
            >
              <Search className="w-4 h-4" />
              <span className="sm:hidden">بحث</span>
            </button>

            {posts.length > 0 && (
              <button
                type="button"
                disabled={digestLoading}
                onClick={handleGenerateDigest}
                title="ملخص ريسبكت الذكي"
                className="min-h-[38px] px-3 rounded-full bg-[#19181F] hover:bg-white/5 border border-white/10 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className={`w-3.5 h-3.5 text-[#9730FF] ${digestLoading ? 'animate-spin' : ''}`} />
                <span>{digestLoading ? 'جاري التلخيص...' : 'ملخص ذكي'}</span>
              </button>
            )}

            {settings.allowMemberDiscussions && !isBanned && !isMuted && (
              <button
                type="button"
                onClick={() => {
                  if (!isVerified) {
                    onOpenAuth();
                    return;
                  }
                  setShowComposer((v) => !v);
                }}
                className="min-h-[38px] px-3.5 rounded-full bg-[#9730FF] hover:bg-[#8220E8] inline-flex items-center gap-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>نقاش</span>
              </button>
            )}
          </div>
        </div>

        {showSearch && (
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث في الأخبار والبثوث والنقاشات..."
              className="w-full min-h-[44px] rounded-xl bg-[#19181F] border border-white/10 focus:border-[#9730FF] focus:outline-none pr-10 pl-10 text-sm text-white placeholder:text-zinc-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {actionError && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
          {actionError}
        </div>
      )}

      {/* Catch-Up Summary Card (#10) when away >= 4 hours */}
      {!catchUpDismissed &&
        prevVisitMs > 0 &&
        Date.now() - prevVisitMs >= 4 * 3600 * 1000 &&
        (liveKickCount > 0 || posts.some((p) => (p.createdAt?.toMillis?.() ?? 0) > prevVisitMs)) && (
          <div className="rounded-2xl bg-[#121118] border border-[#9730FF]/35 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#F5F4F9]">
                <Clock className="w-4 h-4 text-[#9730FF]" />
                <span>فاتك أثناء غيابك — ملخص سريع</span>
              </div>
              <button
                type="button"
                onClick={() => setCatchUpDismissed(true)}
                className="text-xs text-zinc-400 hover:text-white cursor-pointer"
              >
                إغلاق
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              {liveKickCount > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-semibold">
                  {liveKickCount} بث مباشر على KICK الآن
                </span>
              )}
              {(() => {
                const missedPosts = posts.filter((p) => (p.createdAt?.toMillis?.() ?? 0) > prevVisitMs);
                if (missedPosts.length === 0) return null;
                return (
                  <span className="px-2.5 py-1 rounded-lg bg-[#9730FF]/15 border border-[#9730FF]/30 text-zinc-100">
                    {missedPosts.length} منشورات وإعلانات جديدة · أبرزها: {missedPosts[0].title}
                  </span>
                );
              })()}
            </div>
          </div>
        )}

      {/* Spotlight Arena Banner (#16) */}
      {(sortedKickChannels[0]?.isLive || posts[0]) && (
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#121118]">
          <img
            src="/icon.svg"
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-l from-[#08080B]/95 via-[#08080B]/85 to-[#08080B]/55 pointer-events-none" />
          <div className="relative z-10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#9730FF]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{sortedKickChannels[0]?.isLive ? 'تغطية البث الأعلى مشاهدة الآن' : 'أبرز حدث وإعلان في ريسبكت'}</span>
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                {sortedKickChannels[0]?.isLive
                  ? `${sortedKickChannels[0].displayName} — ${sortedKickChannels[0].streamTitle || 'بث مباشر الآن'}`
                  : posts[0]?.title}
              </h2>
            </div>

            {sortedKickChannels[0]?.isLive ? (
              <button
                type="button"
                onClick={() => onWatchStream?.(sortedKickChannels[0].slug)}
                className="min-h-[40px] px-4 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] active:scale-95 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>شاهد الآن داخل التطبيق</span>
              </button>
            ) : (
              posts[0] && (
                <button
                  type="button"
                  onClick={() => setSelectedPost(posts[0])}
                  className="min-h-[40px] px-4 rounded-xl bg-[#0D0C12]/90 hover:bg-white/10 border border-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <span>اقرأ التفاصيل</span>
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* KICK Monitored Channels Bar (Stories vs Detailed Cards + Live Glow Rings + In-App Player) */}
      {sortedKickChannels.length > 0 && (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-bold text-[#F5F4F9]">
              <Tv className="w-4 h-4 text-[#9730FF]" />
              <span>بثوث وقنوات KICK</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 font-mono-num">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {liveKickCount} مباشر
              </span>
              <span className="text-[11px] text-zinc-400 font-normal font-mono-num">
                · فحص كل {settings.kickPollingSeconds || 20}ث
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {/* View mode toggle (#9) */}
              <button
                type="button"
                onClick={() => setKickViewMode((m) => (m === 'stories' ? 'cards' : 'stories'))}
                title={kickViewMode === 'stories' ? 'عرض بطاقات مفصلة' : 'عرض قصص مصغر'}
                className="min-h-[34px] px-2.5 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-xs text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-[#9730FF]" />
                <span className="hidden sm:inline">{kickViewMode === 'stories' ? 'بطاقات' : 'قصص'}</span>
              </button>

              {subscribedSet.size > 0 && (
                <button
                  type="button"
                  onClick={() => setKickBarSubscribedOnly((v) => !v)}
                  className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    kickBarSubscribedOnly
                      ? 'bg-[#9730FF] border-[#9730FF] text-white'
                      : 'bg-[#08080B] border-white/10 text-zinc-300'
                  }`}
                >
                  المشترك بها ({subscribedSet.size})
                </button>
              )}
              <button
                type="button"
                disabled={kickBatchChecking}
                onClick={() => void syncAllKickChannels(true).catch(() => {})}
                title="تحديث حالة البثوث الآن"
                className="min-h-[34px] min-w-[34px] px-2.5 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-xs text-zinc-300 inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#9730FF] ${kickBatchChecking ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">تحديث</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAllKick(true)}
                className="min-h-[34px] px-3 rounded-xl bg-[#9730FF]/15 hover:bg-[#9730FF]/25 border border-[#9730FF]/40 text-xs font-semibold text-[#F5F4F9] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>عرض الكل</span>
                <span className="font-mono-num text-[#9730FF]">({sortedKickChannels.length})</span>
              </button>
            </div>
          </div>

          {kickViewMode === 'stories' ? (
            <div className="flex items-start gap-3 overflow-x-auto pb-1.5 no-scrollbar">
              {previewKickChannels.map((ch) => (
                <button
                  key={ch.slug}
                  type="button"
                  onClick={() => onWatchStream?.(ch.slug)}
                  className="flex flex-col items-center gap-1.5 w-[74px] shrink-0 group cursor-pointer"
                >
                  <div
                    className={`relative w-14 h-14 rounded-full p-0.5 transition-transform duration-150 group-hover:scale-105 ${
                      ch.isLive
                        ? 'bg-gradient-to-tr from-emerald-400 via-[#9730FF] to-emerald-400 respect-live-ring'
                        : 'bg-white/15'
                    }`}
                  >
                    <div className="w-full h-full rounded-full bg-[#08080B] p-0.5 overflow-hidden flex items-center justify-center">
                      {ch.avatarUrl ? (
                        <img
                          src={ch.avatarUrl}
                          alt={ch.displayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full rounded-full object-cover"
                        />
                      ) : (
                        <Radio className="w-5 h-5 text-[#9730FF]" />
                      )}
                    </div>
                    {ch.isLive && (
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-emerald-500 text-[#08080B] text-[9px] font-extrabold leading-none tracking-tight shadow">
                        LIVE
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-zinc-200 group-hover:text-white truncate w-full text-center">
                    {ch.displayName}
                  </span>
                  <span className="text-[10px] font-mono-num text-zinc-400 leading-none">
                    {ch.isLive ? ch.viewerCount.toLocaleString('en-US') : formatCompactCount(ch.followersCount)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-1 no-scrollbar md:grid md:grid-cols-2 lg:grid-cols-3 md:overflow-visible md:pb-0">
              {previewKickChannels.map((ch) => {
                const isSubscribed = Boolean(
                  userPrivate?.subscribedKickChannels?.includes(ch.slug)
                );
                const safeChUrl = sanitizeSafeHttpUrl(ch.channelUrl || `https://kick.com/${ch.slug}`);

                return (
                  <div
                    key={ch.slug}
                    className={`min-w-[260px] snap-start md:min-w-0 rounded-xl bg-[#08080B] border p-3 flex items-center justify-between gap-2.5 shrink-0 ${
                      ch.isLive ? 'border-emerald-500/50 shadow-[0_0_16px_rgba(16,185,129,0.08)]' : 'border-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onWatchStream?.(ch.slug)}
                      className="flex items-center gap-2.5 min-w-0 text-right flex-1 cursor-pointer group"
                    >
                      <div
                        className={`relative w-10 h-10 rounded-full p-0.5 shrink-0 ${
                          ch.isLive
                            ? 'bg-gradient-to-tr from-emerald-400 to-[#9730FF] respect-live-ring'
                            : 'bg-white/15'
                        }`}
                      >
                        <div className="w-full h-full rounded-full bg-[#19181F] overflow-hidden flex items-center justify-center">
                          {ch.avatarUrl ? (
                            <img
                              src={ch.avatarUrl}
                              alt={ch.displayName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Radio className="w-4 h-4 text-[#9730FF]" />
                          )}
                        </div>
                        {ch.isLive && (
                          <span className="absolute -bottom-0.5 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#08080B]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-[#F5F4F9] group-hover:text-[#9730FF] transition-colors truncate">
                            {ch.displayName}
                          </span>
                          <span
                            className={`text-[11px] font-semibold font-mono-num shrink-0 ${
                              ch.isLive ? 'text-emerald-400' : 'text-zinc-400'
                            }`}
                          >
                            {ch.isLive
                              ? `مباشر · ${ch.viewerCount.toLocaleString('en-US')}`
                              : `${formatCompactCount(ch.followersCount)} متابع`}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {ch.isLive && ch.streamTitle
                            ? ch.streamTitle
                            : `عرض الملف والبثوث · ${ch.slug}`}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onWatchStream?.(ch.slug)}
                        title={ch.isLive ? 'مشاهدة البث داخل التطبيق' : 'فتح ملف القناة والكلبات'}
                        className="min-h-[38px] min-w-[38px] rounded-xl bg-[#9730FF]/15 hover:bg-[#9730FF] border border-[#9730FF]/40 text-[#F5F4F9] flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleKickSub(ch.slug)}
                        title={isSubscribed ? 'إلغاء تنبيهات القناة' : 'تفعيل تنبيهات القناة'}
                        className={`min-h-[38px] min-w-[38px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                          isSubscribed
                            ? 'bg-[#9730FF]/15 border-[#9730FF]/45 text-[#9730FF]'
                            : 'bg-[#19181F] border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {isSubscribed ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                      </button>
                      {safeChUrl && (
                        <a
                          href={safeChUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`فتح ${ch.displayName} على KICK`}
                          className="hidden sm:flex min-h-[38px] min-w-[38px] rounded-xl bg-[#19181F] hover:bg-white/10 border border-white/10 text-[#50A6FF] items-center justify-center transition-colors"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Smart Digest Output */}
      {(digestData || digestError) && (
        <div className="rounded-2xl bg-[#19181F] border border-[#9730FF]/35 p-4 sm:p-5 space-y-3">
          {digestError ? (
            <p className="text-xs text-red-400">{digestError}</p>
          ) : (
            digestData && (
              <>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#F5F4F9]">
                    <Sparkles className="w-4 h-4 text-[#9730FF]" />
                    <span>{digestData.headline}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDigestData(null)}
                    className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                  >
                    إغلاق
                  </button>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {digestData.highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono-num text-xs text-[#9730FF] mt-0.5">
                        0{idx + 1}.
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </>
            )
          )}
        </div>
      )}

      {/* Member Discussion Composer */}
      {showComposer && (
        <form
          onSubmit={handleCreateDiscussion}
          className="rounded-2xl bg-[#19181F] border border-white/10 p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm sm:text-base font-bold text-[#F5F4F9]">نشر موضوع نقاش جديد</h3>
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              إلغاء
            </button>
          </div>
          {composerError && <p className="text-xs text-red-400">{composerError}</p>}
          <input
            type="text"
            required
            minLength={SCHEMA_LIMITS.POST_TITLE_MIN}
            maxLength={SCHEMA_LIMITS.POST_TITLE_MAX}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="عنوان النقاش..."
            className="w-full min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-4 text-sm text-white placeholder:text-zinc-600"
          />
          <textarea
            required
            minLength={SCHEMA_LIMITS.POST_CONTENT_MIN}
            maxLength={SCHEMA_LIMITS.POST_CONTENT_MAX}
            rows={3}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="اكتب تفاصيل مشاركتك مع مجتمع ريسبكت..."
            className="w-full rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none p-3.5 text-sm text-white placeholder:text-zinc-600"
          />
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
            <input
              type="text"
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
              placeholder="وسوم مفصولة بفاصلة (مثال: ريسبكت, اقتراحات)"
              className="flex-1 min-h-[44px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none px-4 text-xs text-white placeholder:text-zinc-600"
            />
            <button
              type="submit"
              disabled={creating}
              className="min-h-[44px] px-6 rounded-xl bg-[#9730FF] hover:bg-[#8220E8] disabled:opacity-50 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {creating ? 'جاري النشر...' : 'نشر الآن'}
            </button>
          </div>
        </form>
      )}

      {/* TikTok-Inspired Clean Feed Cards */}
      {postsLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((skeleton) => (
            <div
              key={skeleton}
              className="rounded-2xl bg-[#19181F] border border-white/10 p-5 h-44 animate-pulse"
            />
          ))}
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-2xl bg-[#19181F] border border-white/10 p-8 text-center space-y-2.5">
          <p className="text-base font-semibold text-[#F5F4F9]">لا توجد منشورات مطابقة حالياً</p>
          <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto">
            {isAdmin || isModerator
              ? 'يمكنك نشر أول خبر أو إعلان أو رابط بث مباشر من لوحة الإدارة.'
              : 'ترقب نشر أحدث أخبار Respect وروابط البثوث المباشرة من إدارة مجتمع ريسبكت.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredPosts.map((post) => {
            const isLiked = likedIds.has(post.id);
            const isSaved = bookmarkedIds.has(post.id);
            const safeUrl = sanitizeSafeHttpUrl(post.streamUrl);
            const isOfficial = post.authorRole === 'admin' || post.authorRole === 'moderator';

            return (
              <article
                key={post.id}
                className="rounded-2xl bg-[#19181F] border border-white/10 hover:border-[#9730FF]/45 transition-colors overflow-hidden flex flex-col justify-between"
              >
                <div className="p-4 sm:p-5 space-y-3 flex-1">
                  {/* Author Header Row */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectMember(post.authorId)}
                      className="flex items-center gap-2.5 text-right group cursor-pointer min-w-0"
                    >
                      <div className="w-9 h-9 rounded-full bg-[#08080B] border border-[#9730FF]/50 flex items-center justify-center shrink-0">
                        <RespectEmblem className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#F5F4F9] group-hover:text-[#9730FF] transition-colors">
                          <span className="truncate">{post.authorName}</span>
                          {isOfficial && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#9730FF] shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                          <span className="text-[#9730FF] font-medium">
                            {CATEGORY_LABELS[post.category]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{formatDate(post)}</span>
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {post.isPinned && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#9730FF] font-semibold ml-1">
                          <Pin className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">مثبّت</span>
                        </span>
                      )}
                      {canPinPosts && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await updatePost(post.id, { isPinned: !post.isPinned });
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'تعذر تغيير التثبيت.');
                            }
                          }}
                          title={post.isPinned ? 'إلغاء التثبيت' : 'تثبيت المنشور'}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-[#9730FF] hover:bg-white/5 cursor-pointer"
                        >
                          {post.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {canModeratePosts && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await updatePost(post.id, { status: 'archived' });
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'تعذر أرشفة المنشور.');
                            }
                          }}
                          title="أرشفة وإخفاء المنشور"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-amber-400 hover:bg-white/5 cursor-pointer"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {(canModeratePosts || firebaseUser?.uid === post.authorId) && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deletePost(post.id);
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'تعذر حذف المنشور.');
                            }
                          }}
                          title="حذف المنشور"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-white/5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Post Content */}
                  <button
                    type="button"
                    onClick={() => setSelectedPost(post)}
                    className="block text-right w-full cursor-pointer group space-y-1.5"
                  >
                    <h3 className="text-base sm:text-lg font-bold text-[#F5F4F9] group-hover:text-[#9730FF] transition-colors leading-snug">
                      {post.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-300 line-clamp-3 leading-relaxed">
                      {post.content}
                    </p>
                  </button>

                  {safeUrl && (() => {
                    let postKickSlug: string | null = null;
                    try {
                      const u = new URL(safeUrl);
                      if (u.hostname.includes('kick.com')) {
                        const firstSeg = u.pathname.split('/').filter(Boolean)[0];
                        if (firstSeg && /^[a-z0-9_-]{1,64}$/i.test(firstSeg)) {
                          postKickSlug = firstSeg.toLowerCase();
                        }
                      }
                    } catch {
                      // Ignore malformed url
                    }

                    if (postKickSlug && onWatchStream) {
                      return (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onWatchStream(postKickSlug!)}
                            className="flex-1 flex items-center justify-between gap-2 rounded-xl bg-[#9730FF]/15 hover:bg-[#9730FF]/25 border border-[#9730FF]/40 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2 truncate">
                              <Play className="w-3.5 h-3.5 text-[#9730FF] fill-current shrink-0" />
                              <span className="truncate">
                                تشغيل بث KICK داخل التطبيق ({postKickSlug})
                              </span>
                            </span>
                            <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          </button>
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="فتح الرابط الخارجي"
                            className="min-h-[38px] min-w-[38px] rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 text-[#50A6FF] flex items-center justify-center shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      );
                    }

                    return (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#08080B] hover:bg-white/5 border border-white/10 px-3.5 py-2.5 text-xs font-semibold text-[#50A6FF] transition-colors"
                      >
                        <span className="inline-flex items-center gap-2 truncate">
                          <Radio className="w-3.5 h-3.5 text-[#9730FF] shrink-0" />
                          <span className="truncate">
                            مشاهدة عبر {PLATFORM_LABELS[post.platform]}
                          </span>
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    );
                  })()}
                </div>

                {/* TikTok-style Bottom Interaction Bar */}
                <div className="px-4 sm:px-5 py-2.5 border-t border-white/10 flex items-center justify-between gap-2 bg-[#08080B]/50">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleLikePost(post.id)}
                      className={`min-h-[40px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs transition-all duration-150 active:scale-90 cursor-pointer ${
                        isLiked
                          ? 'text-[#9730FF] bg-[#9730FF]/15 font-semibold'
                          : 'text-zinc-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isLiked ? 'fill-current scale-110' : ''} transition-transform duration-150`} />
                      <span className="font-mono-num">{post.likesCount}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedPost(post)}
                      className="min-h-[40px] px-2.5 rounded-xl inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span className="font-mono-num">{post.commentsCount}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleBookmarkPost(post.id)}
                      aria-label="حفظ المنشور"
                      className={`min-h-[40px] min-w-[40px] rounded-xl inline-flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer ${
                        isSaved
                          ? 'text-[#9730FF] bg-[#9730FF]/15'
                          : 'text-zinc-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPosterPost(post)}
                      title="إنشاء ملصق للمشاركة"
                      aria-label="ملصق للمشاركة"
                      className="min-h-[40px] min-w-[40px] rounded-xl inline-flex items-center justify-center text-zinc-400 hover:text-[#C084FC] hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSharePost(post)}
                      aria-label="مشاركة"
                      className="min-h-[40px] min-w-[40px] rounded-xl inline-flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      {copiedPostId === post.id ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Share2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <PostDetailModal
        post={activeSelectedPost}
        onClose={() => setSelectedPost(null)}
        onOpenAuth={onOpenAuth}
        onSelectMember={onSelectMember}
        onWatchStream={onWatchStream}
      />

      {posterPost && (
        <Suspense fallback={null}>
          <PosterGeneratorModal
            isOpen={Boolean(posterPost)}
            onClose={() => setPosterPost(null)}
            title={posterPost.title}
            subtitle={posterPost.content.slice(0, 260)}
            categoryLabel={CATEGORY_LABELS[posterPost.category]}
            authorName={posterPost.authorName}
            shareUrl={`${window.location.origin}/?view=feed&post=${encodeURIComponent(posterPost.id)}`}
          />
        </Suspense>
      )}

      {/* Full Searchable 119-Channel KICK Roster Modal */}
      {showAllKick && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="قائمة قنوات KICK الكاملة"
        >
          <div className="w-full sm:max-w-4xl max-h-[90vh] bg-[#131218] border border-white/15 rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-white/10 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tv className="w-5 h-5 text-[#9730FF]" />
                  <div>
                    <h3 className="text-base font-bold text-[#F5F4F9]">
                      جميع ستريمرز KICK ({sortedKickChannels.length})
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      مرتبة تلقائياً: المتصلون حسب المشاهدات · غير المتصلين حسب المتابعين
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllKick(false)}
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-[#19181F] border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={kickSearch}
                    onChange={(e) => setKickSearch(e.target.value)}
                    placeholder="ابحث باسم الستريمر أو المعرف..."
                    className="w-full min-h-[40px] rounded-xl bg-[#08080B] border border-white/10 focus:border-[#9730FF] focus:outline-none pr-9 pl-3 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setKickStatusFilter('all')}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      kickStatusFilter === 'all'
                        ? 'bg-[#9730FF] text-white'
                        : 'bg-[#19181F] border border-white/10 text-zinc-300'
                    }`}
                  >
                    الكل ({sortedKickChannels.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setKickStatusFilter('live')}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      kickStatusFilter === 'live'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#19181F] border border-white/10 text-emerald-400'
                    }`}
                  >
                    مباشر ({liveKickCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setKickStatusFilter('offline')}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      kickStatusFilter === 'offline'
                        ? 'bg-zinc-700 text-white'
                        : 'bg-[#19181F] border border-white/10 text-zinc-400'
                    }`}
                  >
                    أوفلاين ({offlineKickCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setKickStatusFilter('subscribed')}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      kickStatusFilter === 'subscribed'
                        ? 'bg-[#9730FF] text-white'
                        : 'bg-[#19181F] border border-white/10 text-[#C084FC]'
                    }`}
                  >
                    المشترك بها ({subscribedSet.size})
                  </button>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {filteredModalKickChannels.length === 0 ? (
                <div className="col-span-full py-10 text-center text-xs text-zinc-400">
                  لا توجد قنوات مطابقة لبحثك حالياً.
                </div>
              ) : (
                filteredModalKickChannels.map((ch, idx) => {
                  const isSubscribed = Boolean(
                    userPrivate?.subscribedKickChannels?.includes(ch.slug)
                  );
                  const safeChUrl = sanitizeSafeHttpUrl(ch.channelUrl || `https://kick.com/${ch.slug}`);
                  return (
                    <div
                      key={ch.slug}
                      className={`rounded-xl bg-[#08080B] border p-3 flex items-center justify-between gap-2 ${
                        ch.isLive ? 'border-emerald-500/50' : 'border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setShowAllKick(false);
                          onWatchStream?.(ch.slug);
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-right cursor-pointer group"
                      >
                        <span className="font-mono-num text-[11px] text-zinc-500 w-5 text-center shrink-0">
                          {idx + 1}
                        </span>
                        <div
                          className={`relative w-9 h-9 rounded-full p-0.5 shrink-0 ${
                            ch.isLive
                              ? 'bg-gradient-to-tr from-emerald-400 to-[#9730FF]'
                              : 'bg-white/15'
                          }`}
                        >
                          <div className="w-full h-full rounded-full bg-[#19181F] overflow-hidden flex items-center justify-center">
                            {ch.avatarUrl ? (
                              <img
                                src={ch.avatarUrl}
                                alt={ch.displayName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Radio className="w-4 h-4 text-[#9730FF]" />
                            )}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#F5F4F9] group-hover:text-[#9730FF] transition-colors truncate">
                            {ch.displayName}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono-num mt-0.5">
                            {ch.isLive ? (
                              <span className="text-emerald-400 font-semibold">
                                مباشر · {ch.viewerCount.toLocaleString('en-US')}
                              </span>
                            ) : (
                              <span className="text-zinc-400 inline-flex items-center gap-1">
                                <Users className="w-3 h-3 text-zinc-500" />
                                {formatCompactCount(ch.followersCount)}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAllKick(false);
                            onWatchStream?.(ch.slug);
                          }}
                          title="تشغيل داخل التطبيق"
                          className="min-h-[34px] min-w-[34px] rounded-lg bg-[#9730FF]/15 hover:bg-[#9730FF] border border-[#9730FF]/40 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleKickSub(ch.slug)}
                          title={isSubscribed ? 'إلغاء تنبيهات القناة' : 'تفعيل تنبيهات القناة'}
                          className={`min-h-[34px] min-w-[34px] rounded-lg border flex items-center justify-center cursor-pointer ${
                            isSubscribed
                              ? 'bg-[#9730FF]/15 border-[#9730FF]/45 text-[#9730FF]'
                              : 'bg-[#19181F] border-white/10 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {isSubscribed ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
                        </button>
                        {safeChUrl && (
                          <a
                            href={safeChUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] min-w-[34px] rounded-lg bg-[#19181F] hover:bg-white/10 border border-white/10 text-[#50A6FF] flex items-center justify-center"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
