import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { searchKickChannels } from '../lib/kickApi';
import { sortRespectStreams } from '../data/respectRoster';
import {
  AppView,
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
  RadioIcon,
  RefreshIcon,
  RespectHexBadge,
  RespectLiveLockup,
  RespectRMark,
  RespectSkylineBackdrop,
  RespectStackedWordmark,
  SearchIcon,
  SparkIcon,
  StatsIcon,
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
  onOpenFeedback?: () => void;
  onNavigateView?: (view: AppView) => void;
}

type DirectoryTab = 'all' | 'live' | 'offline' | 'favorites';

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
  grayscaleOffline?: boolean;
  sizeClass?: string;
}> = ({ avatarUrl, displayName, isLive, grayscaleOffline = false, sizeClass = 'w-11 h-11' }) => {
  const [broken, setBroken] = useState(false);
  const valid = Boolean(avatarUrl && avatarUrl.startsWith('http') && !broken);
  const initials = (displayName || 'R').replace(/^@/, '').slice(0, 2).toUpperCase();

  return (
    <div
      className={`relative ${sizeClass} rounded-full p-[2px] shrink-0 ${
        isLive
          ? 'bg-gradient-to-tr from-[#2EE6A6] via-[#8C00FF] to-[#7A00FF]'
          : 'bg-black/10 dark:bg-white/15'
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
          className={`w-full h-full rounded-full object-cover bg-[#15141B] transition-all ${
            !isLive && grayscaleOffline ? 'grayscale-[60%] group-hover:grayscale-0' : ''
          }`}
        />
      ) : (
        <div className="w-full h-full rounded-full bg-gradient-to-br from-[#5B21B6] to-[#1D1B26] text-white font-display-rf text-xs font-extrabold flex items-center justify-center">
          {initials}
        </div>
      )}
      <span
        className={`absolute -bottom-0.5 -end-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#15141B] ${
          isLive ? 'bg-[#2EE6A6]' : 'bg-zinc-400/75 dark:bg-zinc-600'
        }`}
      />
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
  dataSaver?: boolean;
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
    dataSaver,
    onThumbError,
    onWatch,
    onOpenProfile,
    onAddToMulti,
    onToggleFavorite,
  }) => {
    const isAr = lang === 'ar';
    const previewImg = dataSaver
      ? ''
      : (stream.thumbnailUrl && !thumbFailed && stream.thumbnailUrl) ||
        stream.avatarUrl ||
        '';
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

    const cardClassName =
      'group cursor-pointer rounded-2xl rf-surface rf-card-cinematic overflow-hidden hover:border-[#8C00FF]/55 flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C00FF]';

    const cardInner = (
      <>
        {/* منطقة معاينة نظيفة مطابقة لبطاقات الهوية البصرية (ص 15 و 24) */}
        <div className={`relative ${aspectClass} bg-[#0B0B0F] overflow-hidden`}>
          {previewImg ? (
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
              className={`w-full h-full ${thumbFit} transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover:scale-105`}
            />
          ) : (
            <RespectSkylineBackdrop className="opacity-80" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0F]/92 via-black/15 to-black/30" />

          {watermarkUrl ? (
            <img
              src={watermarkUrl}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              style={{ width: `${watermarkSize}px`, height: `${watermarkSize}px` }}
              className={`absolute ${watermarkCornerClass} z-10 object-contain rounded-lg pointer-events-none drop-shadow-md opacity-90`}
            />
          ) : (
            <span className="absolute bottom-2.5 end-2.5 z-10 pointer-events-none opacity-75">
              <RespectRMark className="w-5 h-5 drop-shadow" />
            </span>
          )}

          {/* مؤشر البث الحي */}
          <div className="absolute top-2.5 start-2.5 sm:top-3 sm:start-3 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#DC2626] text-white shadow-md">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
            <span className="font-live-kanit text-[11px] text-white tracking-wider">LIVE</span>
            {isAr && liveLabel && liveLabel !== 'LIVE' && (
              <span className="text-[10px] font-bold text-white/95 hidden sm:inline">{liveLabel}</span>
            )}
          </div>

          {showViewerCounts && (
            <div className="absolute top-2.5 end-2.5 sm:top-3 sm:end-3 px-2.5 py-1 rounded-lg bg-[#0B0B0F]/85 border border-white/15 text-xs font-tabular font-extrabold text-white flex items-center gap-1.5 shadow">
              <EyeIcon className="w-3.5 h-3.5 text-[#2EE6A6]" />
              <span>{stream.viewersCount.toLocaleString()}</span>
              <span className="opacity-75 font-semibold hidden sm:inline">{viewersLabel}</span>
            </div>
          )}

          {/* أيقونة التشغيل عند التحويم */}
          <div className="hidden sm:flex absolute inset-0 items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
            <span className="w-12 h-12 rounded-full rf-btn-primary flex items-center justify-center shadow-2xl scale-90 group-hover:scale-100 transition-transform duration-200">
              <PlayIcon className="w-5 h-5" />
            </span>
          </div>
        </div>

        {/* تفاصيل القناة بنظام هرمي نظيف وأزرار إجراء غير متزاحمة */}
        <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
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
                  <h3 className="font-display-rf text-sm sm:text-[15px] font-extrabold leading-snug line-clamp-1 text-[#170A2E] dark:text-white group-hover:text-[#7A00FF] dark:group-hover:text-[#C9A8FF] transition-colors">
                    {stream.displayName}
                  </h3>
                  {stream.verified && (
                    <span
                      title={isAr ? 'حساب موثق' : 'Verified'}
                      className="w-3.5 h-3.5 rounded-full bg-[#2EE6A6]/20 text-[#2EE6A6] inline-flex items-center justify-center shrink-0"
                    >
                      <CheckIcon className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
                {isPinned && (
                  <span className="text-[11px] font-extrabold text-[#FFB020] shrink-0">★</span>
                )}
              </div>
              {stream.characterName && (
                <div className="text-xs font-bold text-[#6A00E0] dark:text-[#C9A8FF] truncate">
                  {stream.characterName}
                </div>
              )}
              <p className="text-xs text-[#3C2266] dark:text-[#A9A3C2] line-clamp-2 mt-0.5 leading-relaxed">
                {stream.title}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06]">
            <span className="text-[11px] font-semibold text-[#5A4B78] dark:text-[#A9A3C2] truncate">
              {stream.category}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {onAddToMulti && (
                <button
                  type="button"
                  aria-label={isAr ? 'أضف لغرفة البثوث' : 'Add to Stream Room'}
                  title={isAr ? 'غرفة البثوث' : 'Multi-View'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddToMulti(stream);
                  }}
                  className="min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] rounded-xl rf-surface-soft hover:border-[#8C00FF]/55 flex items-center justify-center transition-colors"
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
                className={`min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] rounded-xl border flex items-center justify-center transition-colors ${
                  isFav
                    ? 'rf-btn-primary border-transparent'
                    : 'rf-surface-soft hover:border-[#8C00FF]/55'
                }`}
              >
                {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProfile(stream);
                }}
                className="min-h-[40px] sm:min-h-[34px] px-2.5 py-1 rounded-xl rf-surface-soft hover:border-[#8C00FF]/55 text-[11px] font-bold flex items-center gap-1 transition-colors shrink-0"
              >
                <UserIcon className="w-3.5 h-3.5 opacity-80" />
                <span>{isAr ? 'الملف' : 'Profile'}</span>
              </button>
            </div>
          </div>
        </div>
      </>
    );

    if (index < 8) {
      return (
        <motion.article
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.22,
            delay: index * 0.025,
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
          className={cardClassName}
        >
          {cardInner}
        </motion.article>
      );
    }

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
        className={cardClassName}
      >
        {cardInner}
      </article>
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
  ({ stream, isFav, lang, opacityPct = 92, grayscale = true, onOpenProfile, onWatch, onToggleFavorite }) => {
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
        style={{ opacity: Math.min(100, Math.max(45, opacityPct)) / 100 }}
        className="group cursor-pointer rounded-2xl rf-surface rf-card-cinematic p-3 sm:p-4 hover:border-[#8C00FF]/55 hover:opacity-100 flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C00FF]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <ChannelAvatar
              avatarUrl={stream.avatarUrl || stream.thumbnailUrl}
              displayName={stream.displayName}
              isLive={false}
              grayscaleOffline={grayscale}
              sizeClass="w-10 h-10 sm:w-11 sm:h-11"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1 min-w-0">
                <h3 className="font-display-rf text-xs sm:text-[15px] font-extrabold leading-snug truncate text-[#170A2E] dark:text-white group-hover:text-[#7A00FF] dark:group-hover:text-[#C9A8FF] transition-colors">
                  {stream.displayName}
                </h3>
                {stream.verified && (
                  <span
                    title={isAr ? 'حساب موثق' : 'Verified'}
                    className="w-3.5 h-3.5 rounded-full bg-[#2EE6A6]/20 text-[#2EE6A6] inline-flex items-center justify-center shrink-0"
                  >
                    <CheckIcon className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>
              <div className="text-[11px] sm:text-xs font-bold text-[#5B0DF5] dark:text-[#C9A8FF] truncate">
                {stream.characterName || `@${stream.username}`}
              </div>
              <div className="text-[10px] sm:text-[11px] text-[#5A4B78] dark:text-[#A9A3C2] truncate hidden sm:block" dir="ltr">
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
            className={`min-w-[40px] min-h-[40px] sm:min-w-[36px] sm:min-h-[36px] rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
              isFav
                ? 'rf-btn-primary border-transparent'
                : 'rf-surface-soft hover:border-[#8C00FF]/55'
            }`}
          >
            {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06] text-[10px] sm:text-[11px]">
          <span className="text-[#5A4B78] dark:text-[#A9A3C2] truncate flex items-center gap-1">
            <ClockIcon className="w-3.5 h-3.5 shrink-0 opacity-80" />
            <span className="truncate">{relativeTime}</span>
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onWatch(stream);
            }}
            className="min-h-[36px] sm:min-h-[32px] px-2.5 sm:px-3 py-1 rounded-xl rf-surface-soft hover:border-[#8C00FF]/55 font-bold transition-colors shrink-0"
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
  onOpenFeedback,
  onNavigateView,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const directorySectionRef = useRef<HTMLElement | null>(null);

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

  const [dataSaver, setDataSaver] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rf_extreme_saver_v1') === '1';
    } catch {
      return false;
    }
  });
  const [homeOrder, setHomeOrder] = useState<string[]>(() => {
    const fallback = ['featured', 'favorites', 'live', 'community'];
    try {
      const raw = JSON.parse(localStorage.getItem('rf_home_order_v1') || '[]') as string[];
      if (Array.isArray(raw) && raw.length === 4) {
        const valid = raw.filter((k) => fallback.includes(k));
        if (valid.length === 4) return valid;
      }
    } catch {
      // ignore
    }
    return fallback;
  });

  useEffect(() => {
    const syncSaver = () => {
      try {
        setDataSaver(localStorage.getItem('rf_extreme_saver_v1') === '1');
      } catch {
        setDataSaver(false);
      }
    };
    const syncOrder = () => {
      const fallback = ['featured', 'favorites', 'live', 'community'];
      try {
        const raw = JSON.parse(localStorage.getItem('rf_home_order_v1') || '[]') as string[];
        if (Array.isArray(raw) && raw.length === 4) {
          const valid = raw.filter((k) => fallback.includes(k));
          if (valid.length === 4) setHomeOrder(valid);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('rf-extreme-saver-updated', syncSaver);
    window.addEventListener('rf-home-order-updated', syncOrder);
    return () => {
      window.removeEventListener('rf-extreme-saver-updated', syncSaver);
      window.removeEventListener('rf-home-order-updated', syncOrder);
    };
  }, []);

  const cardSpacingClass =
    siteConfig?.cardDensity === 'compact' ? 'gap-2.5 sm:gap-3' : 'gap-3 sm:gap-4';

  const gridColsClass =
    siteConfig?.streamsPerRow === 2
      ? `grid-cols-1 sm:grid-cols-2 ${cardSpacingClass}`
      : siteConfig?.streamsPerRow === 3
        ? `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${cardSpacingClass}`
        : siteConfig?.streamsPerRow === 5
          ? `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 ${cardSpacingClass}`
          : `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${cardSpacingClass}`;

  const offlineGridColsClass =
    siteConfig?.streamsPerRow === 2
      ? `grid-cols-2 ${cardSpacingClass}`
      : siteConfig?.streamsPerRow === 3
        ? `grid-cols-2 lg:grid-cols-3 ${cardSpacingClass}`
        : siteConfig?.streamsPerRow === 5
          ? `grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 ${cardSpacingClass}`
          : `grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${cardSpacingClass}`;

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
      : liveHeroThumb || customHeroBg || '';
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
    (isAr ? 'مشاهدة الآن' : 'Watch Now');

  const jumpToDirectoryTab = (tab: DirectoryTab) => {
    setDirectoryTab(tab);
    directorySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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

      {/* حلبة البث الرئيسية بأفق ريسبكت الليلي (ص 12، 15، 24) */}
      {siteConfig?.showHeroSpotlight !== false && (
        <section>
          <div className="rs-arena-stage overflow-hidden rf-enter">
            <div className="relative min-h-[190px] sm:min-h-[268px] flex flex-col justify-end p-4 sm:p-8 overflow-hidden">
              <RespectSkylineBackdrop className="absolute inset-0 w-full h-full" />

              {heroImageUrl && (
                <img
                  src={heroImageUrl}
                  alt={topLiveSpotlight?.displayName || 'RESPECT ZONE'}
                  referrerPolicy="no-referrer"
                  style={{
                    objectPosition: `${heroPosX}% ${heroPosY}%`,
                    opacity: heroOpacity * 0.55,
                    transform: heroScale !== 1 ? `scale(${heroScale})` : undefined,
                    filter: `${heroBlur > 0 ? `blur(${heroBlur}px) ` : ''}brightness(${Math.min(100, heroBrightness)}%) saturate(95%)`,
                  }}
                  className={`absolute inset-0 w-full h-full ${heroFit} ${
                    heroKenBurnsEnabled ? 'rf-ken-burns' : ''
                  }`}
                />
              )}

              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(105deg, rgba(11,11,15,0.92) 0%, rgba(22,8,54,0.72) 55%, rgba(122,0,255,0.22) 100%)',
                }}
              />

              {/* شعار السداسي و RESPECT ZONE البارز داخل المسرح (ص 15 و 24) */}
              <div className="hidden sm:flex absolute top-5 end-6 z-10 items-center gap-3 pointer-events-none opacity-95">
                <RespectStackedWordmark size="md" forceLightText showPlayChevron={rosterCounts.live > 0} />
                <RespectHexBadge sizePx={52} />
              </div>

              <div className="relative z-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 sm:gap-5">
                <div className="space-y-2 max-w-2xl text-white">
                  {topLiveSpotlight ? (
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#E0CCFF]">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#DC2626] text-white shadow">
                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
                        <span className="font-live-kanit tracking-wider">LIVE</span>
                      </span>
                      <span>{topLiveSpotlight.category}</span>
                      {siteConfig?.showViewerCounts !== false && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-tabular text-[#2EE6A6]">
                            {topLiveSpotlight.viewersCount.toLocaleString()} {t.viewers}
                          </span>
                        </>
                      )}
                    </div>
                  ) : (
                    <RespectLiveLockup
                      layout="horizontal"
                      isLive={rosterCounts.live > 0}
                      subtitleAr={
                        (isAr ? siteConfig?.heroBadgeAr : siteConfig?.heroBadgeEn) ||
                        (isAr ? 'بثوث ريسبكت · على مدار الساعة' : 'RESPECT ZONE · 24/7')
                      }
                    />
                  )}

                  <h1
                    className="font-display-rf text-2xl sm:text-4xl font-extrabold leading-tight tracking-tight text-white drop-shadow"
                    style={{ textWrap: 'balance' }}
                  >
                    {topLiveSpotlight
                      ? topLiveSpotlight.displayName
                      : (isAr ? siteConfig?.heroTitleAr : siteConfig?.heroTitleEn) ||
                        (isAr ? 'بثوث ريسبكت على مدار الساعة' : 'RESPECT ZONE ARENA')}
                  </h1>

                  <p className="text-xs sm:text-sm text-[#DED4F4]/90 line-clamp-1 sm:line-clamp-2 max-w-xl leading-relaxed">
                    {topLiveSpotlight
                      ? topLiveSpotlight.title
                      : (isAr ? siteConfig?.taglineAr : siteConfig?.taglineEn) ||
                        (isAr
                          ? 'جميع نجوم وصناع محتوى ريسبكت في حلبة بث واحدة فائقة السلاسة.'
                          : 'All RESPECT ZONE creators in one neon broadcast arena.')}
                  </p>
                </div>

                {/* أزرار الحلبة المنظمة */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
                  {topLiveSpotlight ? (
                    <button
                      type="button"
                      onClick={() => onWatch(topLiveSpotlight)}
                      className="col-span-2 sm:col-span-1 min-h-[46px] px-6 sm:px-7 py-2.5 rounded-xl rf-btn-primary rs-pulse-glow text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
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
                        className="col-span-2 sm:col-span-1 min-h-[46px] px-6 sm:px-7 py-2.5 rounded-xl rf-btn-primary rs-pulse-glow text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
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
                      className="min-h-[44px] sm:min-h-[46px] px-3.5 sm:px-4 py-2 rounded-xl rs-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <UserIcon className="w-4 h-4" />
                      <span>{isAr ? 'ملف القناة' : 'Profile'}</span>
                    </button>
                  )}

                  {topLiveSpotlight && siteConfig?.enableMultiView !== false && onLaunchMultiRoom && (
                    <button
                      type="button"
                      onClick={onLaunchMultiRoom}
                      className="min-h-[44px] sm:min-h-[46px] px-3.5 sm:px-4 py-2 rounded-xl rs-btn-secondary text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <MultiViewIcon className="w-4 h-4" />
                      <span>{isAr ? 'غرفة البثوث' : 'Multi-View'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onOpenChannelRequest}
                    className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[46px] px-3.5 sm:px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-white border border-white/15 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <PlusIcon className="w-4 h-4 text-[#C9A8FF]" />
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

                  {onOpenFeedback && (
                    <button
                      type="button"
                      onClick={onOpenFeedback}
                      className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[46px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#2EE6A6]/15 hover:bg-[#2EE6A6]/25 text-[#9BF8D4] border border-[#2EE6A6]/35 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{isAr ? 'اقتراح أو بلاغ' : 'Feedback'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* شريط الحالة المدمج أسفل مسرح البث الرئيسي */}
            <div className="border-t border-white/[0.08] bg-[#15141B]/95 px-4 sm:px-8 py-3 grid grid-cols-3 [&>*+*]:border-s [&>*+*]:border-white/[0.08] text-center sm:text-start">
              <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2.5 pe-2">
                <span className="font-display-en text-base sm:text-xl font-black font-tabular text-[#2EE6A6]">
                  {rosterCounts.live}
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-[#A9A3C2]">
                  {isAr ? 'بث مباشر الآن' : 'Live Channels'}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2.5 px-2 sm:px-5">
                <span className="font-display-en text-base sm:text-xl font-black font-tabular text-white">
                  {siteConfig?.showViewerCounts !== false
                    ? formatCompactCount(rosterCounts.totalViewers)
                    : '—'}
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-[#A9A3C2]">
                  {isAr ? 'إجمالي المشاهدين' : 'Total Viewers'}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2.5 ps-2 sm:ps-5">
                <span className="font-display-en text-base sm:text-xl font-black font-tabular text-[#C9A8FF]">
                  {rosterCounts.all}
                </span>
                <span className="text-[11px] sm:text-xs font-bold text-[#A9A3C2]">
                  {isAr ? 'صانع محتوى' : 'Creators'}
                </span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ترتيب الأقسام ديناميكياً حسب اختيار المستخدم في الإعدادات (#97) */}
      <div className="flex flex-col gap-5 sm:gap-6">

      {/* الأقسام الرئيسية السريعة (مطابقة لصفحتي 15 و 24 في الهوية البصرية) */}
      <section className="space-y-2.5" style={{ order: homeOrder.indexOf('featured') }}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display-rf text-sm sm:text-base font-extrabold text-[#170A2E] dark:text-white flex items-center gap-2">
            <span className="w-2 h-2 rounded-sm bg-[#8C00FF]" aria-hidden="true" />
            <span>{isAr ? 'الأقسام الرئيسية' : 'Quick Sections'}</span>
          </h2>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => jumpToDirectoryTab('live')}
            className="rf-surface rf-card-cinematic p-2.5 sm:p-3.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 sm:gap-2 text-center hover:border-[#8C00FF]/60 min-h-[76px]"
          >
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#7A00FF]/18 border border-[#8C00FF]/35 text-[#7A00FF] dark:text-[#C9A8FF] flex items-center justify-center">
              <RadioIcon className="w-5 h-5" />
            </span>
            <span className="text-[11px] sm:text-xs font-extrabold truncate max-w-full">
              {isAr ? 'البثوث' : 'Live'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => (onLaunchMultiRoom ? onLaunchMultiRoom() : onNavigateView?.('player'))}
            className="rf-surface rf-card-cinematic p-2.5 sm:p-3.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 sm:gap-2 text-center hover:border-[#8C00FF]/60 min-h-[76px]"
          >
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#7A00FF]/18 border border-[#8C00FF]/35 text-[#7A00FF] dark:text-[#C9A8FF] flex items-center justify-center">
              <MultiViewIcon className="w-5 h-5" />
            </span>
            <span className="text-[11px] sm:text-xs font-extrabold truncate max-w-full">
              {isAr ? 'غرفة البث' : 'Multi-View'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateView?.('stats')}
            className="rf-surface rf-card-cinematic p-2.5 sm:p-3.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 sm:gap-2 text-center hover:border-[#8C00FF]/60 min-h-[76px]"
          >
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#7A00FF]/18 border border-[#8C00FF]/35 text-[#7A00FF] dark:text-[#C9A8FF] flex items-center justify-center">
              <StatsIcon className="w-5 h-5" />
            </span>
            <span className="text-[11px] sm:text-xs font-extrabold truncate max-w-full">
              {isAr ? 'الإحصائيات' : 'Stats'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => (onNavigateView ? onNavigateView('favorites') : jumpToDirectoryTab('favorites'))}
            className="rf-surface rf-card-cinematic p-2.5 sm:p-3.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 sm:gap-2 text-center hover:border-[#8C00FF]/60 min-h-[76px]"
          >
            <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#7A00FF]/18 border border-[#8C00FF]/35 text-[#7A00FF] dark:text-[#C9A8FF] flex items-center justify-center">
              <HeartIcon className="w-5 h-5" />
            </span>
            <span className="text-[11px] sm:text-xs font-extrabold truncate max-w-full">
              {isAr ? 'المفضلة' : 'Favorites'}
            </span>
          </button>
        </div>
      </section>

      <CustomPlacedImageSlot placement="below_hero" siteConfig={siteConfig} />

      {/* تابع المشاهدة السريعة */}
      {recentHistoryUnique.length > 0 && onWatchSlug && !searchQuery.trim() && (
        <section className="space-y-2" style={{ order: homeOrder.indexOf('favorites') }}>
          <div className="flex items-center gap-2 text-xs font-bold text-purple-900/75 dark:text-[#C9A8FF]">
            <ClockIcon className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
            <span>{t.continueWatching}</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto rf-scroll-clean pb-1">
            {recentHistoryUnique.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onWatchSlug(h.channelSlug)}
                className="min-h-[42px] px-3.5 py-1.5 rounded-[12px] rf-surface hover:border-[#C9A8FF]/55 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <PlayIcon className="w-3.5 h-3.5 text-[#7A00FF] dark:text-[#C9A8FF]" />
                <span>{h.channelName}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <CustomPlacedImageSlot placement="above_grid" siteConfig={siteConfig} />

      {/* منصة الفلترة والبحث السلسة باللمس */}
      <section ref={directorySectionRef} className="space-y-3" style={{ order: homeOrder.indexOf('live') }}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <h2 className="font-display-rf text-lg sm:text-xl font-extrabold text-[#170A2E] dark:text-white leading-snug">
              {isAr ? 'دليل القنوات' : 'Channel Directory'}
            </h2>
            <span className="text-xs font-tabular font-bold text-[#5B0DF5] dark:text-[#D5C9EB]">
              {filteredRoster.length} {isAr ? 'قناة' : 'channels'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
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
              className="min-h-[44px] sm:min-h-[40px] px-3 rounded-xl rf-surface-soft hover:border-purple-400/60 font-bold flex items-center gap-1.5 disabled:opacity-60 transition-colors"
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
                  className={`relative min-h-[42px] sm:min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-[#3C2266] dark:text-[#D5C9EB] hover:bg-purple-500/12'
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
                  <span className="relative z-10 font-tabular opacity-90">({count})</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-1 items-center gap-2 min-w-0">
            {siteConfig?.enableSearch !== false && (
              <div className="flex-1 min-w-0 flex items-center rounded-[12px] rf-surface px-3.5 focus-within:border-[#8C00FF] transition-colors">
                <SearchIcon className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full min-h-[44px] px-2.5 py-1.5 bg-transparent text-xs sm:text-sm focus:outline-none placeholder:text-purple-900/45 dark:placeholder:text-[#A9A3C2]/60"
                />
                {searchingKick && (
                  <RefreshIcon className="w-4 h-4 text-[#8C00FF] animate-spin shrink-0 me-1" />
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
              className="min-h-[44px] px-3.5 rounded-[12px] rf-surface-soft text-xs font-bold hover:border-[#C9A8FF]/55 whitespace-nowrap shrink-0 transition-colors"
            >
              {sortBy === 'viewers' ? t.sortViewers : t.sortRecent}
            </button>

            {siteConfig?.enableAiMood !== false && (
              <button
                type="button"
                onClick={() => setShowAiDrawer((v) => !v)}
                className={`min-h-[44px] px-3.5 rounded-[12px] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  showAiDrawer ? 'rf-btn-primary' : 'rf-surface-soft hover:border-[#C9A8FF]/55'
                }`}
                title={t.aiMoodTitle}
              >
                <SparkIcon className="w-4 h-4 text-[#8C00FF] dark:text-[#C9A8FF]" />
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
                  className={`min-h-[36px] px-3.5 py-1 rounded-[10px] text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#7A00FF] text-white dark:bg-[#7A00FF]/35 dark:text-white border border-[#C9A8FF]/45'
                      : 'rf-surface-soft text-purple-900/75 dark:text-[#A9A3C2] hover:border-[#C9A8FF]/45'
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
        <section
          className="rounded-3xl rf-surface rf-glass p-4 sm:p-5 space-y-3 border border-purple-400/30"
          style={{ order: homeOrder.indexOf('live') }}
        >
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
        <section className="space-y-3.5" style={{ order: homeOrder.indexOf('live') }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rs-eq-bars" aria-hidden="true">
                <span className="rs-eq-bar" />
                <span className="rs-eq-bar" />
                <span className="rs-eq-bar" />
              </span>
              <h3 className="font-display-rf text-base sm:text-lg font-extrabold text-[#170A2E] dark:text-white leading-snug">
                {isAr ? 'المباشرون الآن' : 'Live Now'}
              </h3>
              <span className="text-xs font-tabular font-bold text-[#2EE6A6]">
                ({liveFiltered.length})
              </span>
            </div>
            {!streamFeedOk && hydrating && (
              <span className="text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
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
            <div className="rounded-2xl rf-surface-soft p-6 text-center text-xs sm:text-sm text-[#3C2266] dark:text-[#D5C9EB]">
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
                  dataSaver={dataSaver}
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
        <section className="space-y-3.5" style={{ order: homeOrder.indexOf('community') }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClockIcon className="w-4 h-4 text-[#7A00FF] dark:text-[#C9A8FF]" />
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
            <div className={`${offlineGridColsClass} grid`}>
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

      </div>

      <CustomPlacedImageSlot placement="below_grid" siteConfig={siteConfig} />
    </div>
  );
};

export const HomeBrowseView = React.memo(HomeBrowseViewInner);
