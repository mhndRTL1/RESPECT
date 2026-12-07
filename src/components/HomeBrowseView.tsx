import React, { useEffect, useMemo, useState } from 'react';
import { searchKickChannels } from '../lib/kickApi';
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
  CheckIcon,
  ClockIcon,
  CloseIcon,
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
  lang: Language;
  announcement: string;
  onRefreshStreams: () => void;
  onWatch: (channel: KickStreamItem) => void;
  onWatchSlug?: (slug: string) => void;
  onAddToMulti?: (channel: KickStreamItem) => void;
  onToggleFavorite: (channel: KickStreamItem) => void;
  onOpenManualAdd: () => void;
}

const HERO_STAGE_IMAGE = '/src/assets/images/hero_royal_stage_1796593178939.jpg';

interface StreamerCardProps {
  stream: KickStreamItem;
  isFav: boolean;
  isPinned: boolean;
  showViewerCounts: boolean;
  compact: boolean;
  lang: Language;
  liveLabel: string;
  offlineLabel: string;
  viewersLabel: string;
  favAriaLabel: string;
  thumbFailed: boolean;
  onThumbError: (slug: string) => void;
  onWatch: (channel: KickStreamItem) => void;
  onAddToMulti?: (channel: KickStreamItem) => void;
  onToggleFavorite: (channel: KickStreamItem) => void;
}

const StreamerCard = React.memo<StreamerCardProps>(
  ({
    stream,
    isFav,
    isPinned,
    showViewerCounts,
    compact,
    lang,
    liveLabel,
    offlineLabel,
    viewersLabel,
    favAriaLabel,
    thumbFailed,
    onThumbError,
    onWatch,
    onAddToMulti,
    onToggleFavorite,
  }) => {
    const showImage = Boolean(stream.thumbnailUrl && !thumbFailed);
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
        className="group cursor-pointer rounded-3xl rf-surface rf-glass overflow-hidden hover:-translate-y-1 hover:border-purple-400/60 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A855F7]"
      >
        <div className="relative aspect-video bg-[#130829] overflow-hidden">
          <img
            src={showImage ? stream.thumbnailUrl : HERO_STAGE_IMAGE}
            alt={stream.displayName}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => onThumbError(stream.slug)}
            className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 ${
              showImage ? '' : 'opacity-80'
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D071A]/90 via-[#0D071A]/15 to-transparent" />

          <div className="absolute top-3 start-3 flex items-center gap-1.5 text-[11px] font-bold text-white px-2.5 py-1 rounded-xl bg-black/65 rf-glass border border-white/15">
            <span
              className={`w-2 h-2 rounded-full ${
                stream.isLive ? 'bg-emerald-400' : 'bg-purple-300/50'
              }`}
            />
            <span>{stream.isLive ? liveLabel : offlineLabel}</span>
          </div>

          <div className="absolute top-2.5 end-2.5 flex items-center gap-1.5">
            {onAddToMulti && (
              <button
                type="button"
                aria-label="Add to Multi-View"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToMulti(stream);
                }}
                className="opacity-0 group-hover:opacity-100 min-w-[34px] min-h-[34px] rounded-xl bg-black/65 rf-glass border border-white/15 text-white hover:bg-[#6C2BD9] flex items-center justify-center transition-all"
              >
                <MultiViewIcon className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              aria-label={favAriaLabel}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(stream);
              }}
              className={`min-w-[34px] min-h-[34px] rounded-xl rf-glass border flex items-center justify-center transition-all duration-200 ${
                isFav
                  ? 'rf-btn-primary border-purple-200/50'
                  : 'bg-black/65 border-white/15 text-white/90 hover:bg-[#6C2BD9] hover:text-white'
              }`}
            >
              {isFav ? <CheckIcon className="w-4 h-4" /> : <HeartIcon className="w-4 h-4" />}
            </button>
          </div>

          {showViewerCounts && (
            <div className="absolute bottom-2.5 end-3 text-xs font-tabular font-bold text-white drop-shadow">
              {stream.viewersCount.toLocaleString()} {viewersLabel}
            </div>
          )}
        </div>

        <div className={compact ? 'p-3 space-y-1' : 'p-4 space-y-1.5'}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display-rf text-base font-extrabold truncate group-hover:text-[#6C2BD9] dark:group-hover:text-[#E9D5FF] transition-colors">
              {stream.displayName}
            </h3>
            {isPinned && (
              <span className="text-[11px] font-bold text-amber-500 shrink-0">
                {lang === 'ar' ? 'مثبت' : 'Featured'}
              </span>
            )}
          </div>

          <p className="text-xs text-purple-900/75 dark:text-purple-100/80 line-clamp-1">
            {stream.title}
          </p>

          <div className="text-[11px] text-purple-900/60 dark:text-purple-200/70 flex items-center gap-1.5 truncate">
            <span className="truncate">{lang === 'ar' ? stream.categoryAr : stream.category}</span>
            <span aria-hidden="true">·</span>
            <span className="uppercase font-tabular">{stream.language}</span>
          </div>
        </div>
      </article>
    );
  }
);

const HomeBrowseViewInner: React.FC<HomeBrowseViewProps> = ({
  streams,
  streamFeedOk,
  streamFeedMessage,
  featured,
  favoriteSlugs,
  history = [],
  siteConfig,
  loading,
  lang,
  announcement,
  onRefreshStreams,
  onWatch,
  onWatchSlug,
  onAddToMulti,
  onToggleFavorite,
  onOpenManualAdd,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<KickStreamItem[]>([]);
  const [searchingKick, setSearchingKick] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [catFilter, setCatFilter] = useState('all');
  const [langFilter, setLangFilter] = useState<'all' | 'ar' | 'en'>('all');
  const [sortBy, setSortBy] = useState<'viewers' | 'recent'>(
    siteConfig?.defaultHomeSort || 'viewers'
  );
  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (siteConfig?.defaultHomeSort) {
      setSortBy(siteConfig.defaultHomeSort);
    }
  }, [siteConfig?.defaultHomeSort]);

  useEffect(() => {
    const q = searchQuery.trim().replace(/^@/, '');
    if (!q || siteConfig?.enableSearch === false) {
      setSuggestions([]);
      setSearchingKick(false);
      return;
    }
    const controller = new AbortController();
    setSearchingKick(true);
    const timer = setTimeout(async () => {
      const res = await searchKickChannels(q, controller.signal);
      if (!controller.signal.aborted) {
        setSuggestions(res.results);
        setSearchingKick(false);
      }
    }, 220);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchQuery, siteConfig?.enableSearch]);

  const hiddenCatsSet = useMemo(
    () => new Set((siteConfig?.hiddenCategories || []).map((c) => c.toLowerCase())),
    [siteConfig?.hiddenCategories]
  );

  const visibleStreams = useMemo(() => {
    const blockedSet = new Set((siteConfig?.blockedChannels || []).map((c) => c.toLowerCase()));
    return streams.filter(
      (s) =>
        !blockedSet.has(s.slug.toLowerCase()) &&
        !hiddenCatsSet.has(s.category.toLowerCase())
    );
  }, [streams, siteConfig?.blockedChannels, hiddenCatsSet]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    visibleStreams.forEach((s) => {
      counts.set(s.category, (counts.get(s.category) || 0) + 1);
    });
    const top = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
    return ['all', ...top];
  }, [visibleStreams]);

  const pinnedMap = useMemo(() => {
    const m = new Map<string, number>();
    featured.filter((f) => f.isPinned).forEach((f) => m.set(f.slug, f.priority));
    return m;
  }, [featured]);

  const liveMetrics = useMemo(() => {
    const totalViewers = visibleStreams.reduce((acc, s) => acc + s.viewersCount, 0);
    return { totalViewers };
  }, [visibleStreams]);

  const blockedChannelsSet = useMemo(
    () => new Set((siteConfig?.blockedChannels || []).map((c) => c.toLowerCase())),
    [siteConfig?.blockedChannels]
  );

  const filteredStreams = useMemo(() => {
    const q = searchQuery.trim().replace(/^@/, '').toLowerCase();
    let list = [...visibleStreams];
    if (q) {
      const localMatches = list.filter(
        (s) =>
          s.username.toLowerCase().includes(q) ||
          s.displayName.toLowerCase().includes(q) ||
          s.title.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q)
      );
      const mergedMap = new Map<string, KickStreamItem>();
      // نتائج البحث المباشر من Kick.com أولاً مع الحفاظ على بيانات القنوات المحجوبة
      for (const s of suggestions) {
        const key = s.slug.toLowerCase();
        if (!blockedChannelsSet.has(key) && !hiddenCatsSet.has(s.category.toLowerCase())) {
          mergedMap.set(key, s);
        }
      }
      for (const s of localMatches) {
        const key = s.slug.toLowerCase();
        if (!mergedMap.has(key)) {
          mergedMap.set(key, s);
        }
      }
      list = Array.from(mergedMap.values());
    }
    if (langFilter !== 'all' && !q) {
      list = list.filter((s) => s.language.toLowerCase() === langFilter);
    }
    if (catFilter !== 'all' && !q) {
      list = list.filter((s) => s.category === catFilter);
    }
    if (!q) {
      list.sort((a, b) => {
        const pinA = pinnedMap.has(a.slug) ? 1 : 0;
        const pinB = pinnedMap.has(b.slug) ? 1 : 0;
        if (pinA !== pinB) return pinB - pinA;
        if (sortBy === 'recent') {
          return new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime();
        }
        return b.viewersCount - a.viewersCount;
      });
    }
    return list;
  }, [
    visibleStreams,
    suggestions,
    blockedChannelsSet,
    hiddenCatsSet,
    searchQuery,
    langFilter,
    catFilter,
    sortBy,
    pinnedMap,
  ]);

  const showHeroSpotlight = siteConfig?.showHeroSpotlight !== false;
  const spotlightStream = useMemo(() => {
    if (!showHeroSpotlight || searchQuery.trim() || catFilter !== 'all' || filteredStreams.length === 0) {
      return null;
    }
    const overrideSlug = siteConfig?.heroChannelSlug?.trim().toLowerCase();
    if (overrideSlug) {
      const match = filteredStreams.find((s) => s.slug.toLowerCase() === overrideSlug);
      if (match) return match;
    }
    return filteredStreams[0];
  }, [showHeroSpotlight, filteredStreams, searchQuery, catFilter, siteConfig?.heroChannelSlug]);

  const gridStreams = useMemo(() => {
    if (!spotlightStream) return filteredStreams;
    return filteredStreams.filter((s) => s.slug !== spotlightStream.slug);
  }, [filteredStreams, spotlightStream]);

  // القنوات الصاعدة الآن
  const trendingStrip = useMemo(() => {
    if (siteConfig?.showTrendingRow === false || visibleStreams.length < 3) return [];
    return [...visibleStreams]
      .sort((a, b) => b.viewerDelta1h - a.viewerDelta1h || b.viewersCount - a.viewersCount)
      .slice(0, 6);
  }, [siteConfig?.showTrendingRow, visibleStreams]);

  // تابع المشاهدة من سجل المستخدم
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

  const gridColsClass =
    siteConfig?.streamsPerRow === 2
      ? 'grid-cols-1 sm:grid-cols-2 gap-5'
      : siteConfig?.streamsPerRow === 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
        : siteConfig?.streamsPerRow === 5
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5';

  const compactCards = siteConfig?.cardDensity === 'compact';
  const showViewerCounts = siteConfig?.showViewerCounts !== false;

  const announcementToneClass =
    siteConfig?.announcementType === 'gold'
      ? 'border-amber-400/45 bg-amber-500/12 text-amber-950 dark:text-amber-100'
      : siteConfig?.announcementType === 'warning'
        ? 'border-rose-400/45 bg-rose-500/12 text-rose-950 dark:text-rose-100'
        : 'border-purple-400/35 bg-purple-600/15 text-purple-950 dark:text-purple-100';

  const heroBadgeText = isAr ? siteConfig?.heroBadgeAr : siteConfig?.heroBadgeEn;
  const heroTitleText = isAr ? siteConfig?.heroTitleAr : siteConfig?.heroTitleEn;

  return (
    <div className="space-y-6 rf-enter">
      {/* إعلان الإدارة العام إن وُجد */}
      {announcement.trim() && (
        <div className={`rounded-2xl border rf-glass px-4 py-3 flex items-center justify-between gap-3 text-sm font-semibold ${announcementToneClass}`}>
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

      {/* شريط البحث والأدوات والتصفية */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {siteConfig?.enableSearch !== false && (
            <div className="relative flex-1 min-w-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = searchQuery.trim().replace(/^@/, '');
                  if (!clean) return;
                  setShowSuggestions(false);
                  if (suggestions[0]) {
                    if (onWatchSlug) onWatchSlug(suggestions[0].slug);
                    else onWatch(suggestions[0]);
                  } else if (/^[a-zA-Z0-9_-]{1,50}$/.test(clean) && onWatchSlug) {
                    onWatchSlug(clean);
                  }
                }}
                className="flex items-center rounded-2xl rf-surface rf-glass px-4 focus-within:border-purple-400/75 transition-colors"
              >
                <SearchIcon className="w-5 h-5 text-[#6C2BD9] dark:text-[#C084FC] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder={t.searchPlaceholder}
                  className="w-full min-h-[46px] px-3 py-2 bg-transparent text-sm focus:outline-none placeholder:text-purple-900/45 dark:placeholder:text-purple-200/50"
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
                      setSuggestions([]);
                    }}
                    className="p-1.5 rounded-xl hover:bg-purple-500/15 text-purple-900/60 dark:text-purple-200/70 shrink-0"
                  >
                    <CloseIcon className="w-4 h-4" />
                  </button>
                )}
              </form>

              {showSuggestions && searchQuery.trim().length > 0 && (
                <div className="absolute top-14 inset-x-0 z-30 rounded-2xl border border-purple-300/35 bg-white/96 dark:bg-[#150C2B]/96 rf-glass shadow-2xl p-2 space-y-1 max-h-80 overflow-y-auto">
                  <div className="px-3 py-1 flex items-center justify-between text-[11px] font-bold text-purple-700/75 dark:text-purple-200/75">
                    <span>{isAr ? 'نتائج البحث المباشر في Kick.com' : 'Live Kick.com Search Results'}</span>
                    {searchingKick && <span>{isAr ? 'جاري البحث...' : 'Searching...'}</span>}
                  </div>
                  {searchingKick && suggestions.length === 0 ? (
                    <div className="space-y-1.5 p-1.5 animate-pulse">
                      {Array.from({ length: 2 }).map((_, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl bg-purple-500/10">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-purple-400/25" />
                            <div className="space-y-1.5">
                              <div className="h-3.5 w-24 rounded bg-purple-400/25" />
                              <div className="h-2.5 w-32 rounded bg-purple-400/15" />
                            </div>
                          </div>
                          <div className="h-3 w-12 rounded bg-purple-400/20" />
                        </div>
                      ))}
                    </div>
                  ) : suggestions.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-purple-900/70 dark:text-purple-200/75">
                      {isAr
                        ? 'لم يتم العثور على قنوات مطابقة على Kick.com.'
                        : 'No matching channels found on Kick.com.'}
                    </div>
                  ) : (
                    suggestions.map((s) => (
                      <button
                        key={s.slug}
                        type="button"
                        onMouseDown={() => {
                          setShowSuggestions(false);
                          if (onWatchSlug) onWatchSlug(s.slug);
                          else onWatch(s);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-purple-500/20 text-start transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={s.thumbnailUrl || HERO_STAGE_IMAGE}
                            alt={s.displayName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-xl object-cover bg-[#130829] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">{s.displayName}</div>
                            <div className="text-xs text-purple-900/65 dark:text-purple-200/75 truncate">
                              @{s.username} · {s.category}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-xs font-bold">
                          {s.isLive ? (
                            <span className="text-emerald-600 dark:text-emerald-300 font-tabular">
                              {showViewerCounts && s.viewersCount > 0
                                ? `${s.viewersCount.toLocaleString()} ${t.viewers}`
                                : t.liveBadge}
                            </span>
                          ) : (
                            <span className="text-purple-900/50 dark:text-purple-200/55">
                              {t.offlineBadge}
                            </span>
                          )}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            {siteConfig?.enableAiMood !== false && (
              <button
                type="button"
                onClick={() => setShowAiDrawer((v) => !v)}
                className={`min-h-[46px] px-4 py-2 rounded-2xl text-xs font-bold flex items-center gap-2 transition-all duration-200 whitespace-nowrap ${
                  showAiDrawer ? 'rf-btn-primary' : 'rf-surface rf-glass hover:border-purple-400/60'
                }`}
              >
                <SparkIcon className="w-4 h-4 text-[#A855F7] dark:text-[#E9D5FF]" />
                <span>{t.aiMoodTitle}</span>
              </button>
            )}

            {siteConfig?.enableManualAdd !== false && (
              <button
                type="button"
                onClick={onOpenManualAdd}
                className="min-h-[46px] px-4 py-2 rounded-2xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <PlusIcon className="w-4 h-4" />
                <span>{t.addManually}</span>
              </button>
            )}
          </div>
        </div>

        {siteConfig?.showCategoriesBar !== false && (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
              <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft shrink-0">
                {(
                  [
                    ['all', isAr ? 'الكل' : 'All'],
                    ['ar', 'عربي'],
                    ['en', 'EN'],
                  ] as const
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLangFilter(code)}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                      langFilter === code
                        ? 'rf-btn-primary'
                        : 'text-purple-900/75 dark:text-purple-200/80 hover:bg-purple-500/15'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 whitespace-nowrap shrink-0 ${
                    catFilter === cat
                      ? 'rf-btn-primary'
                      : 'rf-surface-soft hover:border-purple-400/50'
                  }`}
                >
                  {cat === 'all' ? t.filterAllCats : cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {visibleStreams.length > 0 && showViewerCounts && (
                <span className="hidden xl:inline-flex items-center gap-1.5 text-xs font-tabular text-purple-900/70 dark:text-purple-200/75">
                  <span>
                    {visibleStreams.length} {isAr ? 'قناة' : 'live'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {liveMetrics.totalViewers.toLocaleString()} {t.viewers}
                  </span>
                </span>
              )}

              <button
                type="button"
                onClick={() => setSortBy((s) => (s === 'viewers' ? 'recent' : 'viewers'))}
                className="min-h-[36px] px-3 rounded-xl rf-surface-soft text-xs font-bold hover:border-purple-400/50 transition-colors whitespace-nowrap"
              >
                {sortBy === 'viewers' ? t.sortViewers : t.sortRecent}
              </button>

              <button
                type="button"
                onClick={onRefreshStreams}
                disabled={loading}
                aria-label={t.refreshStream}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl rf-surface-soft hover:border-purple-400/50 transition-colors shrink-0 disabled:opacity-50"
              >
                <RefreshIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        )}
      </section>

      {showAiDrawer && siteConfig?.enableAiMood !== false && (
        <div className="rf-enter">
          <AiMoodAssistant streams={visibleStreams} lang={lang} onWatch={onWatch} />
        </div>
      )}

      {/* البث المتصدر */}
      {!loading && spotlightStream && (
        <section
          onClick={() => onWatch(spotlightStream)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onWatch(spotlightStream);
            }
          }}
          className="group cursor-pointer relative rounded-3xl rf-surface rf-glass overflow-hidden hover:border-purple-400/70 transition-all duration-200"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 relative aspect-video lg:aspect-auto lg:min-h-[270px] bg-[#130829] overflow-hidden">
              <img
                src={
                  spotlightStream.thumbnailUrl && !failedThumbs[spotlightStream.slug]
                    ? spotlightStream.thumbnailUrl
                    : HERO_STAGE_IMAGE
                }
                alt={spotlightStream.displayName}
                referrerPolicy="no-referrer"
                decoding="async"
                onError={() => handleThumbError(spotlightStream.slug)}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D071A]/85 via-[#0D071A]/20 to-transparent" />
            </div>

            <div className="lg:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-2.5">
                {heroBadgeText && (
                  <div className="text-[11px] font-bold text-[#6C2BD9] dark:text-[#C4B5FD]">
                    {heroBadgeText}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-300">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    {t.liveBadge}
                  </span>
                  <span aria-hidden="true" className="opacity-40">·</span>
                  <span className="text-purple-900/75 dark:text-purple-200/85">
                    {isAr ? spotlightStream.categoryAr : spotlightStream.category}
                  </span>
                  {showViewerCounts && (
                    <>
                      <span aria-hidden="true" className="opacity-40">·</span>
                      <span className="font-tabular text-amber-600 dark:text-amber-300">
                        {spotlightStream.viewersCount.toLocaleString()} {t.viewers}
                      </span>
                    </>
                  )}
                </div>

                <h2 className="font-display-rf text-2xl sm:text-3xl font-extrabold truncate">
                  {heroTitleText || spotlightStream.displayName}
                </h2>
                <p className="text-sm text-purple-900/75 dark:text-purple-100/85 line-clamp-2 leading-relaxed">
                  {spotlightStream.title}
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="min-h-[44px] px-5 py-2.5 rounded-2xl rf-btn-primary text-xs font-bold inline-flex items-center gap-2">
                  <PlayIcon className="w-4 h-4" />
                  <span>{t.watchNow}</span>
                </span>
                {onAddToMulti && (
                  <button
                    type="button"
                    aria-label={t.addToMultiView}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToMulti(spotlightStream);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-2xl rf-surface-soft hover:border-purple-400/60 flex items-center justify-center transition-colors"
                  >
                    <MultiViewIcon className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={t.addStreamer}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(spotlightStream);
                  }}
                  className={`min-w-[44px] min-h-[44px] rounded-2xl border flex items-center justify-center transition-colors ${
                    favoriteSlugs.has(spotlightStream.slug)
                      ? 'rf-btn-primary border-purple-300/60'
                      : 'rf-surface-soft hover:border-purple-400/60'
                  }`}
                >
                  {favoriteSlugs.has(spotlightStream.slug) ? (
                    <CheckIcon className="w-4 h-4" />
                  ) : (
                    <HeartIcon className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* تابع المشاهدة (من سجل المستخدم الحقيقي) */}
      {recentHistoryUnique.length > 0 && onWatchSlug && (
        <section className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-purple-900/75 dark:text-purple-200/80">
            <ClockIcon className="w-4 h-4 text-[#6C2BD9] dark:text-[#C084FC]" />
            <span>{t.continueWatching}</span>
          </div>
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            {recentHistoryUnique.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => onWatchSlug(h.channelSlug)}
                className="min-h-[40px] px-3.5 py-2 rounded-2xl rf-surface rf-glass hover:border-purple-400/60 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <PlayIcon className="w-3.5 h-3.5 text-[#6C2BD9] dark:text-[#C084FC]" />
                <span>{h.channelName}</span>
                <span className="opacity-55 font-normal">· {h.category}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* القنوات الصاعدة هذا الساعة */}
      {!loading && trendingStrip.length > 0 && !searchQuery.trim() && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold text-purple-900/75 dark:text-purple-200/80">
            <span>{t.trendingHour}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {trendingStrip.map((ch) => (
              <button
                key={ch.slug}
                type="button"
                onClick={() => onWatch(ch)}
                className="rf-surface-soft hover:border-purple-400/55 rounded-2xl p-3 text-start space-y-1 transition-colors"
              >
                <div className="text-xs font-bold truncate">{ch.displayName}</div>
                <div className="text-[11px] font-tabular font-semibold text-emerald-600 dark:text-emerald-300">
                  {ch.viewerDelta1h > 0
                    ? `+${ch.viewerDelta1h.toLocaleString()} / 1h`
                    : `${ch.viewersCount.toLocaleString()} ${t.viewers}`}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* شبكة الستريمرز الرئيسية مع شاشة تحميل هيكلية أنيقة (Skeleton Loading) */}
      {loading ? (
        <div className="space-y-6" aria-busy="true" aria-label={isAr ? 'جاري تحميل القنوات' : 'Loading streams'}>
          <div className="rounded-3xl rf-surface rf-glass overflow-hidden grid grid-cols-1 lg:grid-cols-12 animate-pulse">
            <div className="lg:col-span-7 aspect-video lg:min-h-[270px] bg-purple-500/15 dark:bg-purple-400/10" />
            <div className="lg:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="h-3 w-24 rounded-full bg-purple-400/25" />
                <div className="h-7 w-3/4 rounded-xl bg-purple-400/20" />
                <div className="h-4 w-full rounded-lg bg-purple-400/15" />
                <div className="h-4 w-2/3 rounded-lg bg-purple-400/15" />
              </div>
              <div className="flex items-center gap-2.5">
                <div className="h-11 w-32 rounded-2xl bg-purple-500/25" />
                <div className="h-11 w-11 rounded-2xl bg-purple-400/15" />
                <div className="h-11 w-11 rounded-2xl bg-purple-400/15" />
              </div>
            </div>
          </div>

          <div className={gridColsClass + ' grid'}>
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="rounded-3xl rf-surface rf-glass overflow-hidden animate-pulse"
              >
                <div className="aspect-video bg-purple-500/15 dark:bg-purple-400/10 relative">
                  <div className="absolute top-3 start-3 h-6 w-16 rounded-xl bg-purple-400/20" />
                  <div className="absolute bottom-3 end-3 h-4 w-20 rounded-lg bg-purple-400/20" />
                </div>
                <div className="p-4 space-y-2.5">
                  <div className="h-4 w-2/3 rounded-lg bg-purple-400/20" />
                  <div className="h-3 w-full rounded-lg bg-purple-400/15" />
                  <div className="h-3 w-1/2 rounded-lg bg-purple-400/10" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : visibleStreams.length === 0 ? (
        <div className="rounded-3xl rf-surface rf-glass p-8 text-center space-y-4 max-w-xl mx-auto">
          <h2 className="font-display-rf text-lg font-extrabold">
            {streamFeedOk
              ? isAr
                ? 'لا توجد قنوات حية معروضة حالياً'
                : 'No live streams returned right now'
              : t.realApiUnavailableTitle}
          </h2>
          <p className="text-xs sm:text-sm text-purple-900/75 dark:text-purple-200/80 leading-relaxed">
            {streamFeedMessage || t.realApiUnavailableDesc}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              onClick={onRefreshStreams}
              className="min-h-[42px] px-4 py-2 rounded-2xl rf-surface-soft text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshIcon className="w-4 h-4" />
              <span>{t.refreshStream}</span>
            </button>
            {siteConfig?.enableManualAdd !== false && (
              <button
                onClick={onOpenManualAdd}
                className="min-h-[42px] px-5 py-2 rounded-2xl rf-btn-primary text-xs font-bold flex items-center gap-1.5"
              >
                <PlusIcon className="w-4 h-4" />
                <span>{t.addManually}</span>
              </button>
            )}
          </div>
        </div>
      ) : filteredStreams.length === 0 ? (
        <div className="rounded-3xl rf-surface rf-glass p-10 text-center space-y-3">
          <p className="text-sm text-purple-900/75 dark:text-purple-200/85">
            {searchingKick
              ? isAr
                ? 'جاري البحث عن الستريمر في Kick.com...'
                : 'Searching Kick.com...'
              : isAr
                ? 'لا توجد قنوات مطابقة على Kick.com لبحثك الحالي.'
                : 'No matching Kick.com channels found.'}
          </p>
          {siteConfig?.enableManualAdd !== false && (
            <button onClick={onOpenManualAdd} className="px-5 py-2.5 rounded-xl rf-btn-primary text-xs font-bold">
              {t.addManually}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {searchQuery.trim() && (
            <div className="flex items-center justify-between text-xs font-bold text-purple-900/75 dark:text-purple-200/80">
              <span>
                {isAr
                  ? `نتائج البحث من Kick.com لـ "${searchQuery.trim()}" (${gridStreams.length})`
                  : `Kick.com Search Results for "${searchQuery.trim()}" (${gridStreams.length})`}
              </span>
              {searchingKick && (
                <span className="text-purple-500">{isAr ? 'جاري التحديث...' : 'Searching...'}</span>
              )}
            </div>
          )}
          <div className={`${gridColsClass} grid`}>
            {gridStreams.map((stream) => (
              <StreamerCard
                key={stream.slug}
                stream={stream}
                isFav={favoriteSlugs.has(stream.slug)}
                isPinned={pinnedMap.has(stream.slug)}
                showViewerCounts={showViewerCounts}
                compact={compactCards}
                lang={lang}
                liveLabel={t.liveBadge}
                offlineLabel={t.offlineBadge}
                viewersLabel={t.viewers}
                favAriaLabel={t.addStreamer}
                thumbFailed={Boolean(failedThumbs[stream.slug])}
                onThumbError={handleThumbError}
                onWatch={(ch) => {
                  if (searchQuery.trim() && onWatchSlug) {
                    onWatchSlug(ch.slug);
                  } else {
                    onWatch(ch);
                  }
                }}
                onAddToMulti={onAddToMulti}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const HomeBrowseView = React.memo(HomeBrowseViewInner);
