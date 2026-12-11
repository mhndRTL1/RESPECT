import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { searchKickChannels } from '../lib/kickApi';
import { sortRespectStreams } from '../data/respectRoster';
import heroRoyalStageImg from '../assets/images/hero_royal_stage_1796593178939.jpg';
import {
  FeaturedStreamer,
  KickStreamItem,
  Language,
  SiteConfig,
  WatchHistoryEntry,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { AiMoodAssistant } from './AiMoodAssistant';
import { CustomPlacedImageSlot } from './CustomPlacedImageSlot';
import { sanitizeMediaUrl } from './admin/adminShared';
import {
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
  UserIcon,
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

const HERO_STAGE_IMAGE = heroRoyalStageImg;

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
        return lang === 'ar' ? `منذ ${diffMin} د` : `${diffMin}m ago`;
      }
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) {
        return lang === 'ar' ? `منذ ${diffHr} س` : `${diffHr}h ago`;
      }
      const diffDays = Math.floor(diffHr / 24);
      if (diffDays < 30) {
        return lang === 'ar' ? `منذ ${diffDays} ي` : `${diffDays}d ago`;
      }
      const diffMonths = Math.floor(diffDays / 30);
      return lang === 'ar' ? `منذ ${diffMonths} ش` : `${diffMonths}mo ago`;
    }
  }
  if (hint && hint.trim()) return hint;
  return lang === 'ar' ? 'آخر بث غير مرصود' : 'Last stream N/A';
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
          : 'bg-purple-400/30 dark:bg-purple-300/20'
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
      {isLive && (
        <span className="absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#140A29] bg-emerald-400" />
      )}
    </div>
  );
};

interface LiveChannelCardProps {
  stream: KickStreamItem;
  index: number;
  isFav: boolean;
  isPinned: boolean;
  showViewerCounts: boolean;
  siteConfig?: SiteConfig;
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
    index,
    isFav,
    isPinned,
    showViewerCounts,
    siteConfig,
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
    const aspectClass =
      siteConfig?.cardThumbAspect === '4/3'
        ? 'aspect-[4/3]'
        : siteConfig?.cardThumbAspect === '21/9'
          ? 'aspect-[21/9]'
          : 'aspect-video';
    const thumbFit = siteConfig?.cardThumbFit === 'contain' ? 'object-contain' : 'object-cover';
    const thumbPosX = Math.min(100, Math.max(0, Number(siteConfig?.cardThumbPosX ?? 50)));
    const thumbPosY = Math.min(100, Math.max(0, Number(siteConfig?.cardThumbPosY ?? 50)));
    const thumbBrightness = Math.min(140, Math.max(60, Number(siteConfig?.cardThumbBrightness ?? 100)));
    const watermarkUrl = sanitizeMediaUrl(siteConfig?.cardWatermarkUrl);
    const watermarkSize = Math.min(72, Math.max(16, Number(siteConfig?.cardWatermarkSize ?? 28)));
    const watermarkCornerClass =
      siteConfig?.cardWatermarkCorner === 'top-start'
        ? 'top-2.5 start-2.5'
        : siteConfig?.cardWatermarkCorner === 'top-end'
          ? 'top-2.5 end-2.5'
          : siteConfig?.cardWatermarkCorner === 'bottom-end'
            ? 'bottom-2.5 end-2.5'
            : 'bottom-2.5 start-2.5';

    return (
      <motion.article
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.24,
          delay: Math.min(index * 0.03, 0.22),
          ease: [0.16, 1, 0.3, 1],
        }}
        onClick={() => onWatch(stream)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onWatch(stream);
          }
        }}
        className="group cursor-pointer rounded-3xl rf-surface rf-glass rf-card-cinematic overflow-hidden hover:border-purple-400/60 flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7]"
      >
        {/* منطقة المعاينة السينمائية المتحكم بإطارها */}
        <div className={`relative ${aspectClass} bg-[#120726] overflow-hidden`}>
          <img
            src={previewImg}
            alt={stream.displayName}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => onThumbError(stream.slug)}
            style={{
              objectPosition: `${thumbPosX}% ${thumbPosY}%`,
              filter: thumbBrightness !== 100 ? `brightness(${thumbBrightness}%)` : undefined,
            }}
            className={`w-full h-full ${thumbFit} transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0516]/90 via-[#0B0516]/15 to-transparent" />

          {watermarkUrl && (
            <img
              src={watermarkUrl}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              style={{ width: `${watermarkSize}px`, height: `${watermarkSize}px` }}
              className={`absolute ${watermarkCornerClass} z-10 object-contain rounded-lg pointer-events-none drop-shadow-md opacity-90`}
            />
          )}

          {/* مؤشر البث الحي الفعلي */}
          <div className="absolute top-3 start-3 flex items-center gap-1.5 text-[11px] font-bold text-white px-2.5 py-1 rounded-xl bg-black/65 rf-glass">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{liveLabel}</span>
          </div>

          {/* أزرار سريعة (ظاهرة بلطف على الجوال، وعند التحويم في الحاسوب) */}
          <div className="absolute top-2.5 end-2.5 flex items-center gap-1.5 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
            {onAddToMulti && (
              <button
                type="button"
                aria-label={isAr ? 'أضف لغرفة البثوث' : 'Add to Stream Room'}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToMulti(stream);
                }}
                className="min-w-[38px] min-h-[38px] rounded-xl bg-black/70 rf-glass border border-white/15 text-white hover:bg-[#6C2BD9] flex items-center justify-center transition-colors"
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
              className={`min-w-[38px] min-h-[38px] rounded-xl rf-glass border flex items-center justify-center transition-colors ${
                isFav
                  ? 'rf-btn-primary border-purple-200/50'
                  : 'bg-black/70 border-white/15 text-white hover:bg-[#6C2BD9]'
              }`}
            >
              {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
            </button>
          </div>

          {/* أيقونة التشغيل عند التحويم */}
          <div className="hidden sm:flex absolute inset-0 items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
            <span className="w-12 h-12 rounded-full rf-btn-primary flex items-center justify-center shadow-2xl scale-90 group-hover:scale-100 transition-transform duration-200">
              <PlayIcon className="w-5 h-5" />
            </span>
          </div>

          {showViewerCounts && (
            <div className="absolute bottom-2.5 end-3 px-2.5 py-1 rounded-xl bg-black/70 rf-glass text-xs font-tabular font-extrabold text-white flex items-center gap-1.5">
              <EyeIcon className="w-3.5 h-3.5 text-emerald-400" />
              <span>{stream.viewersCount.toLocaleString()}</span>
              <span className="opacity-75 font-semibold hidden sm:inline">{viewersLabel}</span>
            </div>
          )}
        </div>

        {/* تفاصيل القناة بنظام هرمي نظيف */}
        <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-2.5">
          <div className="flex items-start gap-3 min-w-0">
            <ChannelAvatar
              avatarUrl={stream.avatarUrl || stream.thumbnailUrl}
              displayName={stream.displayName}
              isLive={true}
              sizeClass="w-10 h-10 sm:w-11 sm:h-11"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="font-display-rf text-sm sm:text-base font-extrabold truncate group-hover:text-[#6C2BD9] dark:group-hover:text-[#E9D5FF] transition-colors">
                    {stream.displayName}
                  </h3>
                  {stream.verified && (
                    <span
                      title={isAr ? 'حساب موثق' : 'Verified'}
                      className="w-3.5 h-3.5 rounded-full bg-emerald-500/20 text-emerald-400 inline-flex items-center justify-center shrink-0"
                    >
                      <CheckIcon className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
                {isPinned && (
                  <span className="text-[11px] font-extrabold text-amber-400 shrink-0">★</span>
                )}
              </div>
              {stream.characterName && (
                <div className="text-xs font-bold text-purple-700 dark:text-purple-300 truncate">
                  {stream.characterName}
                </div>
              )}
              <p className="text-xs text-purple-900/70 dark:text-purple-100/75 line-clamp-1 mt-0.5">
                {stream.title}
              </p>
            </div>
          </div>

          {/* بيانات غير معلبة + زر ملف القناة */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-purple-200/40 dark:border-purple-300/10">
            <span className="text-[11px] font-semibold text-purple-900/65 dark:text-purple-200/70 truncate">
              {stream.category}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenProfile(stream);
              }}
              className="min-h-[34px] px-2.5 py-1 rounded-xl rf-surface-soft hover:border-purple-400/55 text-[11px] font-bold flex items-center gap-1 transition-colors shrink-0"
            >
              <UserIcon className="w-3.5 h-3.5 opacity-80" />
              <span>{isAr ? 'الملف' : 'Profile'}</span>
            </button>
          </div>
        </div>
      </motion.article>
    );
  }
);

interface OfflineDirectoryCardProps {
  stream: KickStreamItem;
  isFav: boolean;
  lang: Language;
  opacityPct?: number;
  grayscale?: boolean;
  onOpenProfile: (channel: KickStreamItem) => void;
  onWatch: (channel: KickStreamItem) => void;
  onToggleFavorite: (channel: KickStreamItem) => void;
}

const OfflineDirectoryCard = React.memo<OfflineDirectoryCardProps>(
  ({ stream, isFav, lang, opacityPct = 88, grayscale = true, onOpenProfile, onWatch, onToggleFavorite }) => {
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
        style={{ opacity: Math.min(100, Math.max(30, opacityPct)) / 100 }}
        className={`group cursor-pointer rounded-2xl rf-surface rf-glass rf-card-cinematic p-3.5 sm:p-4 hover:border-purple-400/55 hover:opacity-100 flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7] ${
          grayscale ? 'grayscale-[45%] hover:grayscale-0' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <ChannelAvatar
              avatarUrl={stream.avatarUrl || stream.thumbnailUrl}
              displayName={stream.displayName}
              isLive={false}
              sizeClass="w-11 h-11"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="font-display-rf text-sm sm:text-base font-extrabold truncate group-hover:text-[#6C2BD9] dark:group-hover:text-[#E9D5FF] transition-colors">
                  {stream.displayName}
                </h3>
                {stream.verified && (
                  <span
                    title={isAr ? 'حساب موثق' : 'Verified'}
                    className="w-3.5 h-3.5 rounded-full bg-emerald-500/20 text-emerald-400 inline-flex items-center justify-center shrink-0"
                  >
                    <CheckIcon className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <div className="text-xs font-bold text-purple-800/80 dark:text-purple-200/80 truncate">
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
            className={`min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
              isFav
                ? 'rf-btn-primary border-purple-200/50'
                : 'rf-surface-soft hover:border-purple-400/60'
            }`}
          >
            {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-purple-200/40 dark:border-purple-300/10 text-[11px]">
          <span className="text-purple-900/70 dark:text-purple-200/70 truncate flex items-center gap-1">
            <ClockIcon className="w-3.5 h-3.5 shrink-0 opacity-75" />
            <span className="truncate">{relativeTime}</span>
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onWatch(stream);
            }}
            className="min-h-[32px] px-2.5 py-1 rounded-xl rf-surface-soft hover:border-purple-400/60 font-bold transition-colors shrink-0"
          >
            {isAr ? 'الإعادات' : 'VODs'}
          </button>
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

  const topLiveSpotlight = useMemo(() => {
    const slug = (siteConfig?.heroChannelSlug || '').trim().toLowerCase();
    if (slug) {
      const explicit = visibleRoster.find((s) => s.slug.toLowerCase() === slug);
      if (explicit) return explicit;
    }
    return visibleRoster.find((s) => s.isLive) || null;
  }, [siteConfig?.heroChannelSlug, visibleRoster]);

  const recentHistoryUnique = useMemo(() => {
    if (siteConfig?.showContinueWatching === false || history.length === 0) return [];
    const seen = new Set<string>();
    const out: WatchHistoryEntry[] = [];
    for (const h of history) {
      if (!seen.has(h.channelSlug)) {
        seen.add(h.channelSlug);
        out.push(h);
        if (out.length >= 6) break;
      }
    }
    return out;
  }, [siteConfig?.showContinueWatching, history]);

  const handleThumbError = React.useCallback((slug: string) => {
    setFailedThumbs((prev) => (prev[slug] ? prev : { ...prev, [slug]: true }));
  }, []);

  const cardSpacingClass =
    siteConfig?.cardDensity === 'compact' ? 'gap-2.5 sm:gap-3' : 'gap-3.5 sm:gap-4';

  const gridColsClass =
    siteConfig?.streamsPerRow === 2
      ? `grid-cols-1 sm:grid-cols-2 ${cardSpacingClass}`
      : siteConfig?.streamsPerRow === 3
        ? `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${cardSpacingClass}`
        : siteConfig?.streamsPerRow === 5
          ? `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 ${cardSpacingClass}`
          : `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${cardSpacingClass}`;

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

  const customHeroBg = sanitizeMediaUrl(siteConfig?.heroBgUrl);
  const liveHeroThumb =
    topLiveSpotlight?.thumbnailUrl && !failedThumbs[topLiveSpotlight.slug]
      ? topLiveSpotlight.thumbnailUrl
      : '';
  const heroImageUrl =
    siteConfig?.heroBgMode === 'override' && customHeroBg
      ? customHeroBg
      : liveHeroThumb || customHeroBg || HERO_STAGE_IMAGE;
  const heroPosX = Math.min(100, Math.max(0, Number(siteConfig?.heroBgPosX ?? 50)));
  const heroPosY = Math.min(100, Math.max(0, Number(siteConfig?.heroBgPosY ?? 50)));
  const heroScale = Math.min(200, Math.max(100, Number(siteConfig?.heroBgScale ?? 100))) / 100;
  const heroOpacity = Math.min(100, Math.max(10, Number(siteConfig?.heroBgOpacity ?? 55))) / 100;
  const heroBlur = Math.min(24, Math.max(0, Number(siteConfig?.heroBgBlur ?? 0)));
  const heroBrightness = Math.min(160, Math.max(40, Number(siteConfig?.heroBgBrightness ?? 100)));
  const heroFit = siteConfig?.heroBgFit === 'contain' ? 'object-contain' : 'object-cover';
  const heroKenBurnsEnabled = siteConfig?.heroKenBurns !== false;
  const heroCtaText =
    (isAr ? siteConfig?.heroCtaLabelAr : siteConfig?.heroCtaLabelEn)?.trim() ||
    (isAr ? 'شاهد البث الآن' : 'Watch Live Now');

  return (
    <div className="space-y-5 sm:space-y-7 rf-enter">
      {/* إعلان الإدارة العام إن وُجد */}
      {announcement.trim() && (
        <div
          className={`rounded-2xl border rf-glass px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold ${announcementToneClass}`}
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

      <CustomPlacedImageSlot placement="above_hero" siteConfig={siteConfig} />

      {/* البانر السينمائي المباشر — نقطة التركيز الرئيسية بدون تشتيت */}
      {siteConfig?.showHeroSpotlight !== false && (
        <section className="rounded-3xl rf-surface overflow-hidden">
          <div className="relative min-h-[210px] sm:min-h-[280px] flex flex-col justify-end p-4 sm:p-8 overflow-hidden bg-[#07030F]">
            <img
              src={heroImageUrl}
              alt={topLiveSpotlight?.displayName || 'RESPECT COMMUNITY'}
              referrerPolicy="no-referrer"
              style={{
                objectPosition: `${heroPosX}% ${heroPosY}%`,
                opacity: heroOpacity,
                transform: heroScale !== 1 ? `scale(${heroScale})` : undefined,
                filter:
                  heroBlur > 0 || heroBrightness !== 100
                    ? `blur(${heroBlur}px) brightness(${heroBrightness}%)`
                    : undefined,
              }}
              className={`absolute inset-0 w-full h-full ${heroFit} ${
                heroKenBurnsEnabled ? 'rf-ken-burns' : ''
              }`}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#07030F] via-[#0B0418]/75 to-[#0B0418]/25" />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
              <div className="space-y-2 max-w-2xl text-white">
                {/* نص بيانات نظيف غير معلب */}
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-purple-200/90">
                  {topLiveSpotlight ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-emerald-300">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span>{isAr ? 'الأكثر مشاهدة الآن' : 'Top Live Spotlight'}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{topLiveSpotlight.category}</span>
                      {siteConfig?.showViewerCounts !== false && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular">
                            {topLiveSpotlight.viewersCount.toLocaleString()} {t.viewers}
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <span>
                      {(isAr ? siteConfig?.heroBadgeAr : siteConfig?.heroBadgeEn) ||
                        'RESPECT COMMUNITY'}
                    </span>
                  )}
                </div>

                <h1
                  className="font-display-rf text-2xl sm:text-4xl font-extrabold tracking-tight text-white"
                  style={{ textWrap: 'balance' }}
                >
                  {topLiveSpotlight
                    ? topLiveSpotlight.displayName
                    : (isAr ? siteConfig?.heroTitleAr : siteConfig?.heroTitleEn) ||
                      (isAr ? 'بثــوث ريسبكــت' : 'RESPECT STREAMS')}
                </h1>

                <p className="text-xs sm:text-sm text-purple-100/85 line-clamp-2 max-w-xl leading-relaxed">
                  {topLiveSpotlight
                    ? topLiveSpotlight.title
                    : (isAr ? siteConfig?.taglineAr : siteConfig?.taglineEn) ||
                      (isAr
                        ? 'جميع ستريمرز ريسبكت في مكان واحد — بث فائق السلاسة بدون تقطيع.'
                        : 'All Respect Community streamers in one unified live studio.')}
                </p>
              </div>

              {/* إجراء رئيسي واحد مهيمن + إجراءات هادئة */}
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {topLiveSpotlight ? (
                  <button
                    type="button"
                    onClick={() => onWatch(topLiveSpotlight)}
                    className="min-h-[44px] px-5 py-2.5 rounded-2xl rf-btn-primary text-xs sm:text-sm font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <PlayIcon className="w-4 h-4" />
                    <span>{heroCtaText}</span>
                  </button>
                ) : (
                  siteConfig?.enableMultiView !== false &&
                  onLaunchMultiRoom && (
                    <button
                      type="button"
                      onClick={onLaunchMultiRoom}
                      className="min-h-[44px] px-5 py-2.5 rounded-2xl rf-btn-primary text-xs sm:text-sm font-extrabold flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <MultiViewIcon className="w-4 h-4" />
                      <span>{isAr ? 'غرفة البثوث' : 'Stream Room'}</span>
                    </button>
                  )
                )}

                {topLiveSpotlight && (
                  <button
                    type="button"
                    onClick={() => onOpenProfile(topLiveSpotlight)}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/12 hover:bg-white/20 text-white rf-glass border border-white/15 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <UserIcon className="w-4 h-4" />
                    <span>{isAr ? 'ملف القناة' : 'Profile'}</span>
                  </button>
                )}

                {topLiveSpotlight && siteConfig?.enableMultiView !== false && onLaunchMultiRoom && (
                  <button
                    type="button"
                    onClick={onLaunchMultiRoom}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/12 hover:bg-white/20 text-white rf-glass border border-white/15 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <MultiViewIcon className="w-4 h-4" />
                    <span>{isAr ? 'غرفة البثوث' : 'Multi-View'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenChannelRequest}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/18 text-white/90 rf-glass border border-white/12 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <PlusIcon className="w-4 h-4" />
                  <span>
                    {isAdmin
                      ? isAr
                        ? 'إضافة ستريمر'
                        : 'Add Creator'
                      : isAr
                        ? 'طلب قناة'
                        : 'Request'}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* شريط الإثبات الفوري الموحد أسفل الهيرو (فواصل شعرية بدون صناديق متداخلة) */}
          <div className="grid grid-cols-3 divide-x divide-purple-200/50 dark:divide-purple-300/10 rtl:divide-x-reverse text-center py-2.5 sm:py-3 px-2 bg-white/60 dark:bg-[#130826]/85">
            <div className="px-2">
              <div className="font-display-rf text-base sm:text-lg font-extrabold font-tabular text-emerald-600 dark:text-emerald-300">
                {rosterCounts.live}
              </div>
              <div className="text-[11px] font-bold opacity-70">
                {isAr ? 'بثوث مباشرة' : 'Live'}
              </div>
            </div>
            <div className="px-2">
              <div className="font-display-rf text-base sm:text-lg font-extrabold font-tabular text-[#6C2BD9] dark:text-[#E9D5FF]">
                {siteConfig?.showViewerCounts !== false ? formatCompactCount(rosterCounts.totalViewers) : '—'}
              </div>
              <div className="text-[11px] font-bold opacity-70">
                {isAr ? 'المشاهدون' : 'Viewers'}
              </div>
            </div>
            <div className="px-2">
              <div className="font-display-rf text-base sm:text-lg font-extrabold font-tabular">
                {rosterCounts.all}
              </div>
              <div className="text-[11px] font-bold opacity-70">
                {isAr ? 'صناع المحتوى' : 'Creators'}
              </div>
            </div>
          </div>
        </section>
      )}

      <CustomPlacedImageSlot placement="below_hero" siteConfig={siteConfig} />

      {/* تابع المشاهدة السريعة */}
      {recentHistoryUnique.length > 0 && onWatchSlug && !searchQuery.trim() && (
        <section className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-purple-900/75 dark:text-purple-200/80">
            <ClockIcon className="w-4 h-4 text-[#6C2BD9] dark:text-[#C084FC]" />
            <span>{t.continueWatching}</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto rf-scroll-clean pb-1">
            {recentHistoryUnique.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onWatchSlug(h.channelSlug)}
                className="min-h-[40px] px-3.5 py-1.5 rounded-2xl rf-surface rf-glass hover:border-purple-400/60 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <PlayIcon className="w-3.5 h-3.5 text-[#6C2BD9] dark:text-[#C084FC]" />
                <span>{h.channelName}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <CustomPlacedImageSlot placement="above_grid" siteConfig={siteConfig} />

      {/* منصة الفلترة والبحث السلسة باللمس */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display-rf text-lg sm:text-xl font-extrabold">
              {isAr ? 'دليل القنوات' : 'Channel Directory'}
            </h2>
            <span className="text-xs font-tabular font-bold text-purple-700/75 dark:text-purple-200/75">
              {filteredRoster.length} {isAr ? 'قناة' : 'channels'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-purple-900/70 dark:text-purple-200/75">
            {formattedUpdatedTime && (
              <span className="font-tabular hidden sm:inline">
                {isAr ? `تحديث · ${formattedUpdatedTime}` : `Updated · ${formattedUpdatedTime}`}
              </span>
            )}
            <button
              type="button"
              onClick={onRefreshStreams}
              disabled={loading || hydrating}
              aria-label={t.refreshStream}
              className="min-h-[40px] px-3 rounded-xl rf-surface-soft hover:border-purple-400/60 font-bold flex items-center gap-1.5 disabled:opacity-60 transition-colors"
            >
              <RefreshIcon className={`w-4 h-4 ${loading || hydrating ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t.refreshStream}</span>
            </button>
          </div>
        </div>

        {/* تبويبات الفلترة المتحركة + البحث + الفرز */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-2xl rf-surface-soft overflow-x-auto rf-scroll-clean shrink-0">
            {(
              [
                ['all', isAr ? 'الكل' : 'All', rosterCounts.all],
                ['live', isAr ? 'مباشر' : 'Live', rosterCounts.live],
                ['offline', isAr ? 'غير متصل' : 'Offline', rosterCounts.offline],
                ['favorites', isAr ? 'المفضلة' : 'Favorites', rosterCounts.favorites],
              ] as const
            ).map(([id, label, count]) => {
              const active = directoryTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDirectoryTab(id)}
                  className={`relative min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-purple-900/75 dark:text-purple-200/80 hover:bg-purple-500/12'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="rfDirTabPill"
                      transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      className="absolute inset-0 rounded-xl rf-btn-primary"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                  <span className="relative z-10 font-tabular opacity-85">({count})</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-1 items-center gap-2 min-w-0">
            {siteConfig?.enableSearch !== false && (
              <div className="flex-1 min-w-0 flex items-center rounded-2xl rf-surface rf-glass px-3.5 focus-within:border-purple-400/75 transition-colors">
                <SearchIcon className="w-4 h-4 text-[#6C2BD9] dark:text-[#C084FC] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full min-h-[44px] px-2.5 py-1.5 bg-transparent text-xs sm:text-sm focus:outline-none placeholder:text-purple-900/45 dark:placeholder:text-purple-200/50"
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
                    className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-purple-500/15 flex items-center justify-center shrink-0"
                  >
                    <CloseIcon className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setSortBy((s) => (s === 'viewers' ? 'recent' : 'viewers'))}
              className="min-h-[44px] px-3.5 rounded-2xl rf-surface-soft text-xs font-bold hover:border-purple-400/55 whitespace-nowrap shrink-0 transition-colors"
            >
              {sortBy === 'viewers' ? t.sortViewers : t.sortRecent}
            </button>

            {siteConfig?.enableAiMood !== false && (
              <button
                type="button"
                onClick={() => setShowAiDrawer((v) => !v)}
                className={`min-h-[44px] px-3.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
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

        {/* شريط التصنيفات الأفقية التفاعلية (سلس للمس على الهاتف) */}
        {siteConfig?.showCategoriesBar !== false && categories.length > 2 && (
          <div className="flex items-center gap-1.5 overflow-x-auto rf-scroll-clean pb-0.5">
            {categories.map((cat) => {
              const active = catFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`min-h-[36px] px-3.5 py-1 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#6C2BD9] text-white dark:bg-[#A855F7]/30 dark:text-[#F3E8FF] border border-purple-400/45'
                      : 'rf-surface-soft text-purple-900/75 dark:text-purple-200/75 hover:border-purple-400/45'
                  }`}
                >
                  {cat === 'all' ? t.filterAllCats : cat}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <AnimatePresence>
        {showAiDrawer && siteConfig?.enableAiMood !== false && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <AiMoodAssistant
              streams={visibleRoster.filter((s) => s.isLive)}
              lang={lang}
              onWatch={onWatch}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* نتائج البحث الحية من Kick.com */}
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <div className="h-16 rounded-2xl bg-purple-500/15 rf-shimmer" />
              <div className="h-16 rounded-2xl bg-purple-500/15 rf-shimmer hidden sm:block" />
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
                        onClick={() => onOpenProfile(hit)}
                        aria-label={isAr ? 'ملف القناة' : 'Profile'}
                        className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 rounded-xl rf-surface-soft hover:border-purple-400/60 font-bold flex items-center justify-center"
                      >
                        <UserIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => (onWatchSlug ? onWatchSlug(hit.slug) : onWatch(hit))}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl rf-btn-primary font-bold"
                      >
                        {isAr ? 'شاهد' : 'Watch'}
                      </button>
                      {isAdmin && onAdminAddStreamerToRoster && (
                        <button
                          type="button"
                          disabled={isAdding}
                          onClick={async () => {
                            setAddingRosterSlug(hit.slug);
                            try {
                              await onAdminAddStreamerToRoster(hit);
                            } finally {
                              setAddingRosterSlug(null);
                            }
                          }}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 text-amber-700 dark:text-amber-300 font-bold"
                        >
                          {isAdding ? '...' : isAr ? '+ للقائمة' : '+ Roster'}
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

      {/* القسم الأول: المباشرون الآن */}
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
                {isAr ? 'جاري فحص قنوات ريسبكت...' : 'Syncing Respect channels...'}
              </span>
            )}
          </div>

          {loading && liveFiltered.length === 0 ? (
            <div className={`${gridColsClass} grid`}>
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="rounded-3xl rf-surface overflow-hidden">
                  <div className="aspect-video bg-purple-500/15 rf-shimmer" />
                  <div className="p-4 space-y-2.5">
                    <div className="h-4 w-1/2 rounded-lg bg-purple-400/20 rf-shimmer" />
                    <div className="h-3 w-4/5 rounded-lg bg-purple-400/15 rf-shimmer" />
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
              {liveFiltered.map((stream, index) => (
                <LiveChannelCard
                  key={stream.slug}
                  stream={stream}
                  index={index}
                  isFav={favoriteSlugs.has(stream.slug)}
                  isPinned={pinnedMap.has(stream.slug.toLowerCase())}
                  showViewerCounts={siteConfig?.showViewerCounts !== false}
                  siteConfig={siteConfig}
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

      {/* القسم الثاني: غير متصل / آخر بث */}
      {directoryTab !== 'live' && !siteConfig?.hideOfflineChannels && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-purple-400/50" />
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
                  opacityPct={siteConfig?.offlineCardOpacity ?? 88}
                  grayscale={siteConfig?.offlineGrayscale !== false}
                  onOpenProfile={onOpenProfile}
                  onWatch={onWatch}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <CustomPlacedImageSlot placement="below_grid" siteConfig={siteConfig} />
    </div>
  );
};

export const HomeBrowseView = React.memo(HomeBrowseViewInner);
