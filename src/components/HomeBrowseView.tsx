import React, { useEffect, useMemo, useState } from 'react';
import { searchKickChannels } from '../lib/kickApi';
import { sortRespectStreams } from '../data/respectRoster';
import {
  FeaturedStreamer,
  KickStreamItem,
  Language,
  SiteConfig,
  WatchHistoryEntry,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { AiMoodAssistant } from './AiMoodAssistant';
import {
  BrandLogoMark,
  CheckIcon,
  ClockIcon,
  CloseIcon,
  EyeIcon,
  HeartIcon,
  MultiViewIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  SparkIcon,
} from './icons/CustomIcons';

interface HomeBrowseViewProps {
  streams: KickStreamItem[];
  streamFeedOk: boolean;
  streamFeedMessage?: string;
  featured: FeaturedStreamer[];
  favoriteSlugs: Set<string>;
  history?: WatchHistoryEntry[];
  siteConfig?: SiteConfig;
  loading: boolean;
  hydrating?: boolean;
  lastUpdatedAt?: Date | null;
  isAdmin?: boolean;
  lang: Language;
  announcement: string;
  onRefreshStreams: () => void;
  onWatch: (channel: KickStreamItem) => void;
  onWatchSlug?: (slug: string) => void;
  onOpenProfile: (channel: KickStreamItem) => void;
  onAddToMulti?: (channel: KickStreamItem) => void;
  onLaunchMultiRoom?: () => void;
  onOpenChannelRequest: () => void;
  onAdminAddStreamerToRoster?: (channel: KickStreamItem) => Promise<void>;
  onToggleFavorite: (channel: KickStreamItem) => void;
  onOpenManualAdd: () => void;
}

type DirectoryTab = 'all' | 'live' | 'offline' | 'favorites';

const HERO_STAGE_IMAGE = '/src/assets/images/hero_royal_stage_1796593178939.jpg';

function formatCompactCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatRelativeBroadcast(
  iso: string | null | undefined,
  hint: string | undefined,
  lang: Language
): string {
  if (iso) {
    const ts = new Date(iso).getTime();
    if (!Number.isNaN(ts)) {
      const diffMin = Math.max(1, Math.floor((Date.now() - ts) / 60_000));
      if (diffMin < 60) {
        return lang === 'ar' ? `منذ ${diffMin} دقيقة` : `${diffMin}m ago`;
      }
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) {
        return lang === 'ar' ? `منذ ${diffHr} ساعة` : `${diffHr}h ago`;
      }
      const diffDays = Math.floor(diffHr / 24);
      if (diffDays < 30) {
        return lang === 'ar' ? `منذ ${diffDays} يوم` : `${diffDays}d ago`;
      }
      const diffMonths = Math.floor(diffDays / 30);
      return lang === 'ar' ? `منذ ${diffMonths} شهر` : `${diffMonths}mo ago`;
    }
  }
  if (hint && hint.trim()) return hint;
  return lang === 'ar' ? 'آخر بث غير مرصود' : 'Last broadcast N/A';
}

const ChannelAvatar: React.FC<{
  avatarUrl?: string;
  displayName: string;
  isLive: boolean;
  sizeClass?: string;
}> = ({ avatarUrl, displayName, isLive, sizeClass = 'w-11 h-11' }) => {
  const [broken, setBroken] = useState(false);
  const valid = Boolean(avatarUrl && avatarUrl.startsWith('http') && !broken);
  const initials = (displayName || 'R').replace(/^@/, '').slice(0, 2).toUpperCase();

  return (
    <div
      className={`relative ${sizeClass} rounded-full p-[2px] shrink-0 ${
        isLive
          ? 'bg-gradient-to-tr from-emerald-400 via-[#A855F7] to-[#6C2BD9]'
          : 'bg-purple-400/35 dark:bg-purple-300/25'
      }`}
    >
      {valid && avatarUrl ? (
        <img
          src={avatarUrl}
          alt={displayName}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="w-full h-full rounded-full object-cover bg-[#15082B]"
        />
      ) : (
        <div className="w-full h-full rounded-full bg-gradient-to-br from-[#5B21B6] to-[#1D0B3B] text-white font-display-rf text-xs font-extrabold flex items-center justify-center">
          {initials}
        </div>
      )}
      <span
        className={`absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#16092D] ${
          isLive ? 'bg-emerald-400' : 'bg-purple-300/50 dark:bg-purple-200/40'
        }`}
      />
    </div>
  );
};

interface LiveChannelCardProps {
  stream: KickStreamItem;
  isFav: boolean;
  isPinned: boolean;
  showViewerCounts: boolean;
  lang: Language;
  liveLabel: string;
  viewersLabel: string;
  thumbFailed: boolean;
  onThumbError: (slug: string) => void;
  onWatch: (channel: KickStreamItem) => void;
  onOpenProfile: (channel: KickStreamItem) => void;
  onAddToMulti?: (channel: KickStreamItem) => void;
  onToggleFavorite: (channel: KickStreamItem) => void;
}

const LiveChannelCard = React.memo<LiveChannelCardProps>(
  ({
    stream,
    isFav,
    isPinned,
    showViewerCounts,
    lang,
    liveLabel,
    viewersLabel,
    thumbFailed,
    onThumbError,
    onWatch,
    onOpenProfile,
    onAddToMulti,
    onToggleFavorite,
  }) => {
    const isAr = lang === 'ar';
    const previewImg =
      (stream.thumbnailUrl && !thumbFailed && stream.thumbnailUrl) ||
      stream.avatarUrl ||
      HERO_STAGE_IMAGE;

    return (
      <article
        onClick={() => onWatch(stream)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onWatch(stream);
          }
        }}
        className="group cursor-pointer rounded-3xl rf-surface rf-glass overflow-hidden hover:-translate-y-1 hover:border-purple-400/65 transition-all duration-200 flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7]"
      >
        <div className="relative aspect-video bg-[#130829] overflow-hidden">
          <img
            src={previewImg}
            alt={stream.displayName}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => onThumbError(stream.slug)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D061B]/95 via-[#0D061B]/20 to-transparent" />

          <div className="absolute top-3 start-3 flex items-center gap-1.5 text-[11px] font-bold text-white px-2.5 py-1 rounded-xl bg-black/65 rf-glass border border-emerald-400/35">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{liveLabel}</span>
          </div>

          <div className="absolute top-2.5 end-2.5 flex items-center gap-1.5">
            {onAddToMulti && (
              <button
                type="button"
                aria-label={isAr ? 'أضف لغرفة البثوث' : 'Add to Stream Room'}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToMulti(stream);
                }}
                className="min-w-[34px] min-h-[34px] rounded-xl bg-black/65 rf-glass border border-white/15 text-white hover:bg-[#6C2BD9] flex items-center justify-center transition-colors"
              >
                <MultiViewIcon className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              aria-label={isAr ? 'أضف للمفضلة' : 'Toggle favorite'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(stream);
              }}
              className={`min-w-[34px] min-h-[34px] rounded-xl rf-glass border flex items-center justify-center transition-all ${
                isFav
                  ? 'rf-btn-primary border-purple-200/50'
                  : 'bg-black/65 border-white/15 text-white/90 hover:bg-[#6C2BD9] hover:text-white'
              }`}
            >
              {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
            </button>
          </div>

          {showViewerCounts && (
            <div className="absolute bottom-2.5 end-3 px-2.5 py-1 rounded-lg bg-black/70 border border-white/10 text-xs font-tabular font-extrabold text-white flex items-center gap-1">
              <EyeIcon className="w-3.5 h-3.5 text-emerald-400" />
              <span>{stream.viewersCount.toLocaleString()}</span>
              <span className="opacity-75 font-semibold hidden sm:inline">{viewersLabel}</span>
            </div>
          )}
        </div>

        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <ChannelAvatar
              avatarUrl={stream.avatarUrl || stream.thumbnailUrl}
              displayName={stream.displayName}
              isLive={true}
              sizeClass="w-11 h-11"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <h3 className="font-display-rf text-base font-extrabold truncate group-hover:text-[#6C2BD9] dark:group-hover:text-[#E9D5FF] transition-colors">
                  {stream.displayName}
                </h3>
                {isPinned && (
                  <span className="text-[10px] font-extrabold text-amber-500 shrink-0">★</span>
                )}
              </div>
              {stream.characterName && (
                <div className="text-xs font-bold text-purple-700 dark:text-purple-300 truncate">
                  {stream.characterName}
                </div>
              )}
              <p className="text-xs text-purple-900/75 dark:text-purple-100/80 line-clamp-1 mt-0.5">
                {stream.title}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-purple-200/45 dark:border-purple-300/10">
            <span className="text-[11px] font-bold text-purple-900/65 dark:text-purple-200/70 truncate">
              KICK · {stream.category}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProfile(stream);
                }}
                className="min-h-[32px] px-3 py-1 rounded-xl rf-surface-soft hover:border-purple-400/60 text-[11px] font-bold transition-colors"
              >
                {isAr ? 'ملف القناة' : 'Profile'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onWatch(stream);
                }}
                className="min-h-[32px] px-3 py-1 rounded-xl rf-btn-primary text-[11px] font-bold flex items-center gap-1"
              >
                <PlayIcon className="w-3.5 h-3.5" />
                <span>{isAr ? 'شاهد البث' : 'Watch'}</span>
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  }
);

interface OfflineDirectoryCardProps {
  stream: KickStreamItem;
  isFav: boolean;
  lang: Language;
  onOpenProfile: (channel: KickStreamItem) => void;
  onWatch: (channel: KickStreamItem) => void;
  onToggleFavorite: (channel: KickStreamItem) => void;
}

const OfflineDirectoryCard = React.memo<OfflineDirectoryCardProps>(
  ({ stream, isFav, lang, onOpenProfile, onWatch, onToggleFavorite }) => {
    const isAr = lang === 'ar';
    const relativeTime = formatRelativeBroadcast(
      stream.lastBroadcastAt,
      stream.lastSeenHint,
      lang
    );

    return (
      <article
        onClick={() => onOpenProfile(stream)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenProfile(stream);
          }
        }}
        className="group cursor-pointer rounded-2xl rf-surface rf-glass p-4 hover:-translate-y-0.5 hover:border-purple-400/55 transition-all duration-200 flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ChannelAvatar
              avatarUrl={stream.avatarUrl || stream.thumbnailUrl}
              displayName={stream.displayName}
              isLive={false}
              sizeClass="w-12 h-12"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="font-display-rf text-sm sm:text-base font-extrabold truncate group-hover:text-[#6C2BD9] dark:group-hover:text-[#E9D5FF] transition-colors">
                  {stream.displayName}
                </h3>
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400/90 shrink-0">
                  KICK
                </span>
              </div>
              <div className="text-xs font-bold text-purple-800/85 dark:text-purple-200/85 truncate">
                {stream.characterName || `@${stream.username}`}
              </div>
              <div className="text-[11px] opacity-60 truncate" dir="ltr">
                @{stream.username}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label={isAr ? 'أضف للمفضلة' : 'Toggle favorite'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(stream);
            }}
            className={`min-w-[32px] min-h-[32px] rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
              isFav
                ? 'rf-btn-primary border-purple-200/50'
                : 'rf-surface-soft hover:border-purple-400/60'
            }`}
          >
            {isFav ? <CheckIcon className="w-3.5 h-3.5" /> : <HeartIcon className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-purple-200/45 dark:border-purple-300/10 text-[11px]">
          <span className="text-purple-900/70 dark:text-purple-200/75 truncate flex items-center gap-1">
            <ClockIcon className="w-3.5 h-3.5 shrink-0 opacity-75" />
            <span className="truncate">{relativeTime}</span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onWatch(stream);
              }}
              className="px-2.5 py-1 rounded-lg rf-surface-soft hover:border-purple-400/60 font-bold transition-colors"
              title={isAr ? 'مشاهدة إعادة البث' : 'Watch Replays'}
            >
              {isAr ? 'VODs' : 'VODs'}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenProfile(stream);
              }}
              className="px-2.5 py-1 rounded-lg bg-purple-600/15 hover:bg-purple-600 hover:text-white text-purple-800 dark:text-purple-200 font-bold transition-colors"
            >
              {isAr ? 'ملف القناة' : 'Profile'}
            </button>
          </div>
        </div>
      </article>
    );
  }
);

const HomeBrowseViewInner: React.FC<HomeBrowseViewProps> = ({
  streams,
  streamFeedOk,
  featured,
  favoriteSlugs,
  history = [],
  siteConfig,
  loading,
  hydrating = false,
  lastUpdatedAt,
  isAdmin = false,
  lang,
  announcement,
  onRefreshStreams,
  onWatch,
  onWatchSlug,
  onOpenProfile,
  onAddToMulti,
  onLaunchMultiRoom,
  onOpenChannelRequest,
  onAdminAddStreamerToRoster,
  onToggleFavorite,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  const [directoryTab, setDirectoryTab] = useState<DirectoryTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [kickSearchHits, setKickSearchHits] = useState<KickStreamItem[]>([]);
  const [searchingKick, setSearchingKick] = useState(false);
  const [catFilter, setCatFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'viewers' | 'recent'>(
    siteConfig?.defaultHomeSort || 'viewers'
  );
  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [addingRosterSlug, setAddingRosterSlug] = useState<string | null>(null);

  useEffect(() => {
    if (siteConfig?.defaultHomeSort) {
      setSortBy(siteConfig.defaultHomeSort);
    }
  }, [siteConfig?.defaultHomeSort]);

  // البحث المباشر المرتبط بـ Kick.com (لإظهار نتائج Kick خارج القائمة إن رغب المستخدم بالمشاهدة أو أضافها المسؤول)
  useEffect(() => {
    const q = searchQuery.trim().replace(/^@/, '');
    if (q.length < 2 || siteConfig?.enableSearch === false) {
      setKickSearchHits([]);
      setSearchingKick(false);
      return;
    }
    const controller = new AbortController();
    setSearchingKick(true);
    const timer = setTimeout(async () => {
      const res = await searchKickChannels(q, controller.signal);
      if (!controller.signal.aborted) {
        setKickSearchHits(res.results);
        setSearchingKick(false);
      }
    }, 240);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchQuery, siteConfig?.enableSearch]);

  const hiddenCatsSet = useMemo(
    () => new Set((siteConfig?.hiddenCategories || []).map((c) => c.toLowerCase())),
    [siteConfig?.hiddenCategories]
  );

  const blockedSet = useMemo(
    () => new Set((siteConfig?.blockedChannels || []).map((c) => c.toLowerCase())),
    [siteConfig?.blockedChannels]
  );

  // القائمة الحصرية لستريمرز ريسبكت + القنوات المضافة من المسؤولين فقط
  const visibleRoster = useMemo(
    () =>
      streams.filter(
        (s) =>
          !blockedSet.has(s.slug.toLowerCase()) &&
          !hiddenCatsSet.has((s.category || '').toLowerCase())
      ),
    [streams, blockedSet, hiddenCatsSet]
  );

  const rosterSlugSet = useMemo(
    () => new Set(visibleRoster.map((s) => s.slug.toLowerCase())),
    [visibleRoster]
  );

  // نتائج Kick غير الموجودة في قائمة ريسبكت (لا تُدمج مع القائمة العامة تلقائياً)
  const externalKickHits = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return kickSearchHits.filter(
      (hit) =>
        !rosterSlugSet.has(hit.slug.toLowerCase()) &&
        !blockedSet.has(hit.slug.toLowerCase())
    );
  }, [searchQuery, kickSearchHits, rosterSlugSet, blockedSet]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    visibleRoster.forEach((s) => {
      const cat = s.category || 'Respect RP';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    });
    return ['all', ...Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(([name]) => name)];
  }, [visibleRoster]);

  const pinnedMap = useMemo(() => {
    const m = new Map<string, number>();
    featured.filter((f) => f.isPinned).forEach((f) => m.set(f.slug.toLowerCase(), f.priority));
    return m;
  }, [featured]);

  const rosterCounts = useMemo(() => {
    let live = 0;
    let offline = 0;
    let favs = 0;
    let totalViewers = 0;
    for (const s of visibleRoster) {
      if (s.isLive) {
        live += 1;
        totalViewers += s.viewersCount;
      } else {
        offline += 1;
      }
      if (favoriteSlugs.has(s.slug)) {
        favs += 1;
      }
    }
    return {
      all: visibleRoster.length,
      live,
      offline,
      favorites: favs,
      totalViewers,
    };
  }, [visibleRoster, favoriteSlugs]);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().replace(/^@/, '').toLowerCase();
    let list = visibleRoster.filter((s) => {
      if (directoryTab === 'live' && !s.isLive) return false;
      if (directoryTab === 'offline' && s.isLive) return false;
      if (directoryTab === 'favorites' && !favoriteSlugs.has(s.slug)) return false;
      if (catFilter !== 'all' && s.category !== catFilter) return false;
      if (q) {
        return (
          s.username.toLowerCase().includes(q) ||
          s.slug.toLowerCase().includes(q) ||
          s.displayName.toLowerCase().includes(q) ||
          (s.characterName && s.characterName.toLowerCase().includes(q)) ||
          s.title.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q)
        );
      }
      return true;
    });

    list = sortRespectStreams(list);
    if (sortBy === 'recent') {
      list.sort((a, b) => {
        if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
        const ta = new Date(a.lastBroadcastAt || a.startedAt || 0).getTime() || 0;
        const tb = new Date(b.lastBroadcastAt || b.startedAt || 0).getTime() || 0;
        if (tb !== ta) return tb - ta;
        return b.viewersCount - a.viewersCount;
      });
    } else if (pinnedMap.size > 0) {
      list.sort((a, b) => {
        if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
        if (a.isLive && b.isLive) {
          const pinA = pinnedMap.has(a.slug.toLowerCase()) ? 1 : 0;
          const pinB = pinnedMap.has(b.slug.toLowerCase()) ? 1 : 0;
          if (pinA !== pinB) return pinB - pinA;
          return b.viewersCount - a.viewersCount;
        }
        return 0;
      });
    }
    return list;
  }, [visibleRoster, directoryTab, favoriteSlugs, catFilter, searchQuery, sortBy, pinnedMap]);

  const liveFiltered = useMemo(() => filteredRoster.filter((s) => s.isLive), [filteredRoster]);
  const offlineFiltered = useMemo(() => filteredRoster.filter((s) => !s.isLive), [filteredRoster]);

  const recentHistoryUnique = useMemo(() => {
    if (siteConfig?.showContinueWatching === false || history.length === 0) return [];
    const seen = new Set<string>();
    const out: WatchHistoryEntry[] = [];
    for (const h of history) {
      if (!seen.has(h.channelSlug)) {
        seen.add(h.channelSlug);
        out.push(h);
        if (out.length >= 5) break;
      }
    }
    return out;
  }, [siteConfig?.showContinueWatching, history]);

  const handleThumbError = React.useCallback((slug: string) => {
    setFailedThumbs((prev) => (prev[slug] ? prev : { ...prev, [slug]: true }));
  }, []);

  const cardSpacingClass =
    siteConfig?.cardDensity === 'compact' ? 'gap-2.5' : 'gap-4';

  const gridColsClass =
    siteConfig?.streamsPerRow === 2
      ? `grid-cols-1 sm:grid-cols-2 ${cardSpacingClass}`
      : siteConfig?.streamsPerRow === 3
        ? `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${cardSpacingClass}`
        : siteConfig?.streamsPerRow === 5
          ? `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 ${cardSpacingClass}`
          : `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${cardSpacingClass}`;

  const heroChannelSpotlight = useMemo(() => {
    const slug = (siteConfig?.heroChannelSlug || '').trim().toLowerCase();
    if (!slug) return null;
    return visibleRoster.find((s) => s.slug.toLowerCase() === slug) || null;
  }, [siteConfig?.heroChannelSlug, visibleRoster]);

  const announcementToneClass =
    siteConfig?.announcementType === 'gold'
      ? 'border-amber-400/45 bg-amber-500/12 text-amber-950 dark:text-amber-100'
      : siteConfig?.announcementType === 'warning'
        ? 'border-rose-400/45 bg-rose-500/12 text-rose-950 dark:text-rose-100'
        : 'border-purple-400/35 bg-purple-600/15 text-purple-950 dark:text-purple-100';

  const formattedUpdatedTime = lastUpdatedAt
    ? lastUpdatedAt.toLocaleTimeString(isAr ? 'ar-SA' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div className="space-y-6 rf-enter">
      {/* إعلان الإدارة العام إن وُجد */}
      {announcement.trim() && (
        <div
          className={`rounded-2xl border rf-glass px-4 py-3 flex items-center justify-between gap-3 text-sm font-semibold ${announcementToneClass}`}
        >
          <span className="truncate">{announcement}</span>
          {siteConfig?.announcementLink && siteConfig.announcementLink.startsWith('https://') && (
            <a
              href={siteConfig.announcementLink}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1 rounded-xl rf-btn-primary text-xs font-bold whitespace-nowrap shrink-0"
            >
              {isAr ? 'التفاصيل' : 'Open'}
            </a>
          )}
        </div>
      )}

      {/* البانر الترحيبي لمجتمع ريسبكت */}
      {siteConfig?.showHeroSpotlight !== false && (
        <section className="relative rounded-3xl rf-surface rf-glass overflow-hidden p-5 sm:p-8 border border-purple-300/25">
          <div className="absolute -top-24 -end-20 w-72 h-72 rounded-full bg-purple-600/25 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -start-20 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-3">
                <BrandLogoMark className="w-11 h-11 shrink-0" />
                <div>
                  <div className="text-[11px] font-extrabold tracking-widest uppercase text-purple-700 dark:text-purple-300">
                    {(isAr ? siteConfig?.heroBadgeAr : siteConfig?.heroBadgeEn) ||
                      'RESPECT COMMUNITY · احداث ريسبكت'}
                  </div>
                  <h1 className="font-display-rf text-2xl sm:text-4xl font-extrabold tracking-tight">
                    {(isAr ? siteConfig?.heroTitleAr : siteConfig?.heroTitleEn) ||
                      (isAr ? 'بثــوث ريسبكــت' : 'RESPECT STREAMS')}
                  </h1>
                </div>
              </div>

              <p className="text-base sm:text-lg font-bold text-purple-950/90 dark:text-purple-100">
                {(isAr ? siteConfig?.taglineAr : siteConfig?.taglineEn) ||
                  (isAr ? 'جميع ستريمرز ريسبكت في مكان واحد.' : 'All Respect Community streamers in one unified hub.')}
              </p>
              <p className="text-xs sm:text-sm text-purple-900/75 dark:text-purple-200/80 leading-relaxed">
                {isAr
                  ? 'حياكم الله في موقعنا صبحكم الله بالخير او مساكم منورين 🙏🏻'
                  : 'Welcome to the official Respect Community live directory and smart stream room.'}
              </p>

              {/* الإحصائيات الفورية للمجتمع */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-1 max-w-lg">
                <div className="rounded-2xl rf-surface-soft px-3.5 py-2.5 border border-emerald-400/25">
                  <div className="font-display-rf text-lg sm:text-xl font-extrabold font-tabular text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{rosterCounts.live}</span>
                  </div>
                  <div className="text-[11px] font-bold opacity-75">
                    {isAr ? 'بثوث مباشرة' : 'Live Streams'}
                  </div>
                </div>

                {siteConfig?.showViewerCounts !== false && (
                  <div className="rounded-2xl rf-surface-soft px-3.5 py-2.5">
                    <div className="font-display-rf text-lg sm:text-xl font-extrabold font-tabular text-[#6C2BD9] dark:text-[#E9D5FF]">
                      {formatCompactCount(rosterCounts.totalViewers)}
                    </div>
                    <div className="text-[11px] font-bold opacity-75">
                      {isAr ? 'المشاهدون' : 'Viewers'}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl rf-surface-soft px-3.5 py-2.5">
                  <div className="font-display-rf text-lg sm:text-xl font-extrabold font-tabular">
                    {rosterCounts.all}
                  </div>
                  <div className="text-[11px] font-bold opacity-75">
                    {isAr ? 'صناع المحتوى' : 'Creators'}
                  </div>
                </div>
              </div>
            </div>

            {/* أزرار الإجراءات السريعة */}
            <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0 lg:w-64">
              {heroChannelSpotlight && (
                <button
                  type="button"
                  onClick={() => onWatch(heroChannelSpotlight)}
                  className="p-3.5 rounded-2xl border border-emerald-400/40 bg-emerald-500/12 hover:bg-emerald-500/20 text-start transition-all flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold text-emerald-500 uppercase">
                      {isAr ? 'البث المختار الآن' : 'Featured Live'}
                    </div>
                    <div className="font-display-rf text-sm font-extrabold truncate">
                      {heroChannelSpotlight.displayName}
                    </div>
                  </div>
                  <PlayIcon className="w-5 h-5 text-emerald-400 shrink-0" />
                </button>
              )}

              <button
                type="button"
                onClick={onOpenChannelRequest}
                className="p-4 rounded-2xl rf-surface-soft hover:border-purple-400/70 text-start transition-all flex items-center justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <div className="font-display-rf text-sm font-extrabold">
                    {isAdmin
                      ? isAr
                        ? 'إضافة ستريمر للقائمة'
                        : 'Add Roster Creator'
                      : isAr
                        ? 'طلب إضافة قناة'
                        : 'Request Channel'}
                  </div>
                  <div className="text-[11px] opacity-75 truncate">
                    {isAdmin
                      ? isAr
                        ? 'إضافة مباشرة كمسؤول'
                        : 'Direct Admin publish'
                      : isAr
                        ? 'قدّم طلبك للإدارة'
                        : 'Submit request to Admins'}
                  </div>
                </div>
                <PlusIcon className="w-5 h-5 text-[#6C2BD9] dark:text-[#C084FC] shrink-0 group-hover:scale-110 transition-transform" />
              </button>

              {siteConfig?.enableMultiView !== false && onLaunchMultiRoom && (
                <button
                  type="button"
                  onClick={onLaunchMultiRoom}
                  className="p-4 rounded-2xl rf-btn-primary text-start transition-all flex items-center justify-between gap-3 shadow-lg shadow-purple-700/30 group"
                >
                  <div className="min-w-0">
                    <div className="font-display-rf text-sm font-extrabold">
                      {isAr ? 'غرفة البثوث' : 'Stream Room'}
                    </div>
                    <div className="text-[11px] text-purple-100/85 truncate">
                      {isAr ? 'تابع حتى أربعة بثوث' : 'Watch up to 4 streams'}
                    </div>
                  </div>
                  <MultiViewIcon className="w-5 h-5 shrink-0 group-hover:scale-110 transition-transform" />
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* شريط التحكم في دليل القنوات */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display-rf text-lg sm:text-xl font-extrabold">
              {isAr ? 'دليل القنوات' : 'Channel Directory'}
            </h2>
            <span className="text-xs font-tabular font-bold text-purple-700/80 dark:text-purple-200/80">
              {filteredRoster.length} {isAr ? 'قناة' : 'channels'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-purple-900/70 dark:text-purple-200/75">
            {formattedUpdatedTime && (
              <span className="font-tabular hidden sm:inline">
                {isAr ? `آخر تحديث · ${formattedUpdatedTime}` : `Updated · ${formattedUpdatedTime}`}
              </span>
            )}
            {hydrating && (
              <span className="text-[11px] font-bold text-purple-600 dark:text-purple-300">
                {isAr ? 'جاري فحص القنوات...' : 'Syncing Kick...'}
              </span>
            )}
            <button
              type="button"
              onClick={onRefreshStreams}
              disabled={loading || hydrating}
              aria-label={t.refreshStream}
              className="min-h-[36px] px-3 rounded-xl rf-surface-soft hover:border-purple-400/60 font-bold flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshIcon className={`w-4 h-4 ${loading || hydrating ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t.refreshStream}</span>
            </button>
          </div>
        </div>

        {/* التبويبات + البحث + التصنيف + الفرز */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-2xl rf-surface-soft overflow-x-auto shrink-0">
            {(
              [
                ['all', isAr ? 'الكل' : 'All', rosterCounts.all],
                ['live', isAr ? 'مباشر' : 'Live', rosterCounts.live],
                ['offline', isAr ? 'غير متصل' : 'Offline', rosterCounts.offline],
                ['favorites', isAr ? 'المفضلة' : 'Favorites', rosterCounts.favorites],
              ] as const
            ).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDirectoryTab(id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-all ${
                  directoryTab === id
                    ? 'rf-btn-primary'
                    : 'text-purple-900/75 dark:text-purple-200/80 hover:bg-purple-500/15'
                }`}
              >
                <span>{label}</span>
                <span className="font-tabular opacity-80">({count})</span>
              </button>
            ))}
          </div>

          <div className="flex flex-1 flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
            {siteConfig?.enableSearch !== false && (
              <div className="flex-1 min-w-[200px] flex items-center rounded-2xl rf-surface rf-glass px-3.5 focus-within:border-purple-400/75 transition-colors">
                <SearchIcon className="w-4 h-4 text-[#6C2BD9] dark:text-[#C084FC] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full min-h-[42px] px-2.5 py-1.5 bg-transparent text-xs sm:text-sm focus:outline-none placeholder:text-purple-900/45 dark:placeholder:text-purple-200/50"
                />
                {searchingKick && (
                  <RefreshIcon className="w-4 h-4 text-purple-500 animate-spin shrink-0 me-1" />
                )}
                {searchQuery && (
                  <button
                    type="button"
                    aria-label={t.close}
                    onClick={() => {
                      setSearchQuery('');
                      setKickSearchHits([]);
                    }}
                    className="p-1 rounded-lg hover:bg-purple-500/15 shrink-0"
                  >
                    <CloseIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {siteConfig?.showCategoriesBar !== false && categories.length > 2 && (
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                aria-label={t.filterAllCats}
                className="min-h-[42px] px-3 py-2 rounded-2xl rf-surface-soft text-xs font-bold bg-white dark:bg-[#1C0B38] border border-purple-300/25"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'all' ? t.filterAllCats : cat}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setSortBy((s) => (s === 'viewers' ? 'recent' : 'viewers'))}
              className="min-h-[42px] px-3.5 rounded-2xl rf-surface-soft text-xs font-bold hover:border-purple-400/55 whitespace-nowrap shrink-0"
            >
              {sortBy === 'viewers' ? t.sortViewers : t.sortRecent}
            </button>

            {siteConfig?.enableAiMood !== false && (
              <button
                type="button"
                onClick={() => setShowAiDrawer((v) => !v)}
                className={`min-h-[42px] px-3.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  showAiDrawer ? 'rf-btn-primary' : 'rf-surface-soft hover:border-purple-400/55'
                }`}
                title={t.aiMoodTitle}
              >
                <SparkIcon className="w-4 h-4 text-[#A855F7] dark:text-[#E9D5FF]" />
                <span className="hidden md:inline">{isAr ? 'اقتراح ذكي' : 'AI Pick'}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {showAiDrawer && siteConfig?.enableAiMood !== false && (
        <div className="rf-enter">
          <AiMoodAssistant
            streams={visibleRoster.filter((s) => s.isLive)}
            lang={lang}
            onWatch={onWatch}
          />
        </div>
      )}

      {/* نتائج البحث الحية من Kick.com (تظهر فقط عند البحث بالاسم، والإضافة للقائمة العامة محصورة للمسؤولين فقط) */}
      {searchQuery.trim().length >= 2 && (externalKickHits.length > 0 || searchingKick) && (
        <section className="rounded-3xl rf-surface rf-glass p-4 sm:p-5 space-y-3 border border-purple-400/30">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-bold text-purple-800 dark:text-purple-200 flex items-center gap-2">
              <SearchIcon className="w-4 h-4 text-purple-500" />
              <span>
                {isAr
                  ? 'نتائج البحث من Kick.com (قنوات خارج قائمة ريسبكت)'
                  : 'Kick.com Lookup (External Channels)'}
              </span>
            </div>
            <span className="text-[11px] opacity-70">
              {isAdmin
                ? isAr
                  ? 'بصفتك مسؤولاً يمكنك إضافتها لقائمة ريسبكت العامة'
                  : 'Admin: Add directly to Respect Roster'
                : isAr
                  ? 'متاحة للمشاهدة أو الحفظ في مفضلتك الشخصية فقط'
                  : 'Watch or save to personal favorites only'}
            </span>
          </div>

          {searchingKick && externalKickHits.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 animate-pulse">
              <div className="h-16 rounded-2xl bg-purple-500/15" />
              <div className="h-16 rounded-2xl bg-purple-500/15 hidden sm:block" />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {externalKickHits.slice(0, 6).map((hit) => {
                const isAdding = addingRosterSlug === hit.slug;
                return (
                  <div
                    key={hit.slug}
                    className="p-3 rounded-2xl rf-surface-soft flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ChannelAvatar
                        avatarUrl={hit.avatarUrl || hit.thumbnailUrl}
                        displayName={hit.displayName}
                        isLive={hit.isLive}
                        sizeClass="w-10 h-10"
                      />
                      <div className="min-w-0">
                        <div className="font-bold truncate">{hit.displayName}</div>
                        <div className="text-[11px] opacity-70 truncate">
                          @{hit.username} ·{' '}
                          {hit.isLive ? `${hit.viewersCount.toLocaleString()} ${t.viewers}` : t.offlineBadge}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => (onWatchSlug ? onWatchSlug(hit.slug) : onWatch(hit))}
                        className="px-2.5 py-1.5 rounded-xl rf-btn-primary font-bold"
                      >
                        {isAr ? 'شاهد' : 'Watch'}
                      </button>
                      {isAdmin && onAdminAddStreamerToRoster && (
                        <button
                          type="button"
                          disabled={isAdding}
                          onClick={async () => {
                            setAddingRosterSlug(hit.slug);
                            await onAdminAddStreamerToRoster(hit);
                            setAddingRosterSlug(null);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 text-amber-700 dark:text-amber-300 font-bold"
                        >
                          {isAdding ? '...' : isAr ? 'أضف للقائمة' : '+ Roster'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* تابع المشاهدة السريعة */}
      {recentHistoryUnique.length > 0 && onWatchSlug && !searchQuery.trim() && (
        <section className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-purple-900/75 dark:text-purple-200/80">
            <ClockIcon className="w-4 h-4 text-[#6C2BD9] dark:text-[#C084FC]" />
            <span>{t.continueWatching}</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {recentHistoryUnique.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onWatchSlug(h.channelSlug)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-2xl rf-surface rf-glass hover:border-purple-400/60 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <PlayIcon className="w-3.5 h-3.5 text-[#6C2BD9] dark:text-[#C084FC]" />
                <span>{h.channelName}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* القسم الأول: المباشرون الآن (مرتب من الأعلى مشاهدة للأقل) */}
      {directoryTab !== 'offline' && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <h3 className="font-display-rf text-base sm:text-lg font-extrabold">
                {isAr ? 'المباشرون الآن' : 'Live Now'}
              </h3>
              <span className="text-xs font-tabular font-bold text-emerald-600 dark:text-emerald-300">
                ({liveFiltered.length})
              </span>
            </div>
            {!streamFeedOk && hydrating && (
              <span className="text-xs text-purple-700/75 dark:text-purple-200/75">
                {isAr ? 'جاري فحص قنوات ريسبكت على Kick...' : 'Checking Respect streamers on Kick...'}
              </span>
            )}
          </div>

          {loading && liveFiltered.length === 0 ? (
            <div className={`${gridColsClass} grid animate-pulse`}>
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="rounded-3xl rf-surface rf-glass overflow-hidden">
                  <div className="aspect-video bg-purple-500/15" />
                  <div className="p-4 space-y-2.5">
                    <div className="h-4 w-1/2 rounded-lg bg-purple-400/20" />
                    <div className="h-3 w-4/5 rounded-lg bg-purple-400/15" />
                  </div>
                </div>
              ))}
            </div>
          ) : liveFiltered.length === 0 ? (
            <div className="rounded-2xl rf-surface-soft p-6 text-center text-xs sm:text-sm text-purple-900/75 dark:text-purple-200/80">
              {directoryTab === 'favorites'
                ? isAr
                  ? 'لا يوجد ستريمرز من مفضلتك يبثون الآن.'
                  : 'None of your favorite streamers are live right now.'
                : hydrating
                  ? isAr
                    ? 'جاري التحقق من البثوث المباشرة على Kick.com...'
                    : 'Checking live streams on Kick.com...'
                  : isAr
                    ? 'لا يوجد بث مباشر حالياً ضمن التصفية الحالية.'
                    : 'No Respect streamers are currently live for this filter.'}
            </div>
          ) : (
            <div className={`${gridColsClass} grid`}>
              {liveFiltered.map((stream) => (
                <LiveChannelCard
                  key={stream.slug}
                  stream={stream}
                  isFav={favoriteSlugs.has(stream.slug)}
                  isPinned={pinnedMap.has(stream.slug.toLowerCase())}
                  showViewerCounts={siteConfig?.showViewerCounts !== false}
                  lang={lang}
                  liveLabel={t.liveBadge}
                  viewersLabel={t.viewers}
                  thumbFailed={Boolean(failedThumbs[stream.slug])}
                  onThumbError={handleThumbError}
                  onWatch={onWatch}
                  onOpenProfile={onOpenProfile}
                  onAddToMulti={onAddToMulti}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* القسم الثاني: غير متصل / آخر بث (جميع ستريمرز ريسبكت) */}
      {directoryTab !== 'live' && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-400/50" />
              <h3 className="font-display-rf text-base sm:text-lg font-extrabold">
                {isAr ? 'غير متصل · آخر بث' : 'Offline · Last Broadcast'}
              </h3>
              <span className="text-xs font-tabular font-bold opacity-75">
                ({offlineFiltered.length})
              </span>
            </div>
          </div>

          {offlineFiltered.length === 0 ? (
            <div className="rounded-2xl rf-surface-soft p-6 text-center text-xs sm:text-sm text-purple-900/75 dark:text-purple-200/80">
              {directoryTab === 'favorites'
                ? isAr
                  ? 'لا توجد قنوات في المفضلة تطابق بحثك.'
                  : 'No favorite channels match your search.'
                : isAr
                  ? 'لا توجد قنوات غير متصلة مطابقة لبحثك.'
                  : 'No offline channels match your search.'}
            </div>
          ) : (
            <div className={`${gridColsClass} grid`}>
              {offlineFiltered.map((stream) => (
                <OfflineDirectoryCard
                  key={stream.slug}
                  stream={stream}
                  isFav={favoriteSlugs.has(stream.slug)}
                  lang={lang}
                  onOpenProfile={onOpenProfile}
                  onWatch={onWatch}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export const HomeBrowseView = React.memo(HomeBrowseViewInner);
