import React, { useEffect, useMemo, useState } from 'react';
import {
  DailyReportData,
  DailyReportTopStreamer,
  DailyStatsSummary,
  FavoriteStreamer,
  KickStreamItem,
  Language,
  StatsHistoryResponse,
  StatsHistorySeriesPoint,
  StatsSnapshot,
  WatchHistoryEntry,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import { downloadDailyReportPng, renderDailyReportDataUrl } from '../lib/dailyReportCard';
import {
  CheckIcon,
  ClockIcon,
  CloseIcon,
  DownloadIcon,
  HeartIcon,
  PlayIcon,
  SearchIcon,
  ShareIcon,
  SparkIcon,
  StatsIcon,
  UserIcon,
} from './icons/CustomIcons';

interface StatsViewProps {
  streams: KickStreamItem[];
  snapshots: StatsSnapshot[];
  dailyStats?: DailyStatsSummary[];
  favorites?: FavoriteStreamer[];
  history?: WatchHistoryEntry[];
  watchMinutes?: number;
  lang: Language;
  canCaptureSnapshot: boolean;
  onCaptureSnapshot: () => Promise<void>;
  onWatch: (channel: KickStreamItem) => void;
  onWatchSlug?: (slug: string) => void;
  onOpenProfile?: (channel: KickStreamItem) => void;
}

type HistoryRange = 'today' | '7d' | 'month' | 'year' | 'custom';
type StatsTab = 'overview' | 'compare' | 'directory' | 'personal';
type DirectoryStatusFilter = 'all' | 'live' | 'offline' | 'ar';
type DirectorySortKey = 'viewers' | 'followers' | 'delta';

function getRiyadhDateStr(offsetDays = 0): string {
  const ts = Date.now() + offsetDays * 86_400_000;
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

const CHART_PALETTE = ['#7A00FF', '#8C00FF', '#C9A8FF', '#2EE6A6', '#4DA3FF'];

function formatCompactNum(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return n.toLocaleString();
}

function formatLangLabel(code: string, lang: Language): string {
  const c = code.toUpperCase();
  if (c === 'AR') return lang === 'ar' ? 'العربية (AR)' : 'Arabic (AR)';
  if (c === 'EN') return lang === 'ar' ? 'الإنجليزية (EN)' : 'English (EN)';
  if (c === 'ES') return lang === 'ar' ? 'الإسبانية (ES)' : 'Spanish (ES)';
  if (c === 'TR') return lang === 'ar' ? 'التركية (TR)' : 'Turkish (TR)';
  if (c === 'PT') return lang === 'ar' ? 'البرتغالية (PT)' : 'Portuguese (PT)';
  if (c === 'FR') return lang === 'ar' ? 'الفرنسية (FR)' : 'French (FR)';
  return c;
}

function buildSmoothBezierPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function formatShortSeen(iso: string | null | undefined, hint: string | undefined, lang: Language): string {
  if (iso) {
    const ts = new Date(iso).getTime();
    if (!Number.isNaN(ts)) {
      const diffHr = Math.floor((Date.now() - ts) / 3_600_000);
      if (diffHr < 1) return lang === 'ar' ? 'منذ أقل من ساعة' : '< 1h ago';
      if (diffHr < 24) return lang === 'ar' ? `منذ ${diffHr} س` : `${diffHr}h ago`;
      const days = Math.floor(diffHr / 24);
      if (days < 30) return lang === 'ar' ? `منذ ${days} ي` : `${days}d ago`;
      return new Date(ts).toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US', {
        month: 'short',
        day: 'numeric',
      });
    }
  }
  return hint || (lang === 'ar' ? 'غير متاح' : 'N/A');
}

export const StatsView: React.FC<StatsViewProps> = ({
  streams,
  snapshots,
  dailyStats = [],
  favorites = [],
  history = [],
  watchMinutes = 0,
  lang,
  canCaptureSnapshot,
  onCaptureSnapshot,
  onWatch,
  onWatchSlug,
  onOpenProfile,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  const [activeTab, setActiveTab] = useState<StatsTab>('overview');
  const [historyRange, setHistoryRange] = useState<HistoryRange>('7d');
  const [customFrom, setCustomFrom] = useState<string>(() => getRiyadhDateStr(-6));
  const [customTo, setCustomTo] = useState<string>(() => getRiyadhDateStr(0));
  const [historyData, setHistoryData] = useState<StatsHistoryResponse | null>(null);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [latestReport, setLatestReport] = useState<DailyReportData | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState<boolean>(false);
  const [downloadingReport, setDownloadingReport] = useState<boolean>(false);
  const [chartType, setChartType] = useState<'line' | 'bar'>('line');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ range: historyRange });
    if (historyRange === 'custom') {
      params.set('from', customFrom);
      params.set('to', customTo);
    }
    setLoadingHistory(true);
    setHoverIdx(null);
    fetch(`/api/stats/history?${params.toString()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StatsHistoryResponse | null) => {
        if (active && data?.ok) {
          setHistoryData(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [historyRange, customFrom, customTo]);

  useEffect(() => {
    let active = true;
    fetch('/api/stats/daily-report', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; report?: DailyReportData } | null) => {
        if (active && data?.ok && data.report) {
          setLatestReport(data.report);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // فلاتر وفرز الدليل الكامل
  const [dirStatusFilter, setDirStatusFilter] = useState<DirectoryStatusFilter>('all');
  const [dirSortKey, setDirSortKey] = useState<DirectorySortKey>('viewers');
  const [dirSearch, setDirSearch] = useState('');

  // استوديو المقارنة (حتى 3 صناع محتوى)
  const sortedByImpact = useMemo(
    () =>
      [...streams].sort((a, b) => {
        if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
        if (b.viewersCount !== a.viewersCount) return b.viewersCount - a.viewersCount;
        return (b.followersCount || 0) - (a.followersCount || 0);
      }),
    [streams]
  );

  const [compareSlugA, setCompareSlugA] = useState<string>('');
  const [compareSlugB, setCompareSlugB] = useState<string>('');
  const [compareSlugC, setCompareSlugC] = useState<string>('');

  const resolvedCompareSlugs = useMemo(() => {
    const fallbackA = sortedByImpact[0]?.slug || '';
    const fallbackB = sortedByImpact[1]?.slug || '';
    const slugA = streams.some((s) => s.slug === compareSlugA) ? compareSlugA : fallbackA;
    const slugB =
      streams.some((s) => s.slug === compareSlugB) && compareSlugB !== slugA
        ? compareSlugB
        : sortedByImpact.find((s) => s.slug !== slugA)?.slug || fallbackB;
    const slugC =
      compareSlugC && streams.some((s) => s.slug === compareSlugC) && compareSlugC !== slugA && compareSlugC !== slugB
        ? compareSlugC
        : '';
    return [slugA, slugB, slugC].filter(Boolean);
  }, [streams, sortedByImpact, compareSlugA, compareSlugB, compareSlugC]);

  const compareChannels = useMemo(
    () =>
      resolvedCompareSlugs
        .map((slug) => streams.find((s) => s.slug === slug))
        .filter((s): s is KickStreamItem => Boolean(s)),
    [resolvedCompareSlugs, streams]
  );

  const liveStreams = useMemo(() => streams.filter((s) => s.isLive), [streams]);

  const totalViewers = useMemo(
    () => liveStreams.reduce((acc, s) => acc + s.viewersCount, 0),
    [liveStreams]
  );

  const totalFollowersTracked = useMemo(
    () => streams.reduce((acc, s) => acc + (s.followersCount || 0), 0),
    [streams]
  );

  const avgViewers = useMemo(
    () => (liveStreams.length > 0 ? Math.round(totalViewers / liveStreams.length) : 0),
    [totalViewers, liveStreams.length]
  );

  const topChannel = useMemo(
    () => [...liveStreams].sort((a, b) => b.viewersCount - a.viewersCount)[0],
    [liveStreams]
  );

  const arabicCount = useMemo(
    () => liveStreams.filter((s) => s.language.toLowerCase() === 'ar').length,
    [liveStreams]
  );

  const topChannelsBarData = useMemo(() => {
    const sorted = [...liveStreams].sort((a, b) => b.viewersCount - a.viewersCount).slice(0, 10);
    const maxV = Math.max(1, sorted[0]?.viewersCount || 1);
    return sorted.map((ch, idx) => ({
      ...ch,
      rank: idx + 1,
      barPct: Math.max(6, Math.round((ch.viewersCount / maxV) * 100)),
      sharePct: totalViewers > 0 ? ((ch.viewersCount / totalViewers) * 100).toFixed(1) : '0.0',
    }));
  }, [liveStreams, totalViewers]);

  const trendingChannels = useMemo(
    () =>
      [...liveStreams]
        .sort((a, b) => {
          if (b.viewerDelta1h !== a.viewerDelta1h) return b.viewerDelta1h - a.viewerDelta1h;
          return b.viewersCount - a.viewersCount;
        })
        .slice(0, 6),
    [liveStreams]
  );

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { category: string; label: string; viewers: number; count: number }>();
    liveStreams.forEach((s) => {
      const existing = map.get(s.category) || {
        category: s.category,
        label: isAr ? s.categoryAr || s.category : s.category,
        viewers: 0,
        count: 0,
      };
      existing.viewers += s.viewersCount;
      existing.count += 1;
      map.set(s.category, existing);
    });
    return Array.from(map.values())
      .sort((a, b) => b.viewers - a.viewers)
      .slice(0, 5);
  }, [liveStreams, isAr]);

  const topCategory = categoryBreakdown[0];
  const topCategoryShare =
    topCategory && totalViewers > 0
      ? Math.round((topCategory.viewers / totalViewers) * 100)
      : 0;

  const languageBreakdown = useMemo(() => {
    const map = new Map<string, { lang: string; viewers: number; count: number }>();
    liveStreams.forEach((s) => {
      const code = (s.language || 'en').toUpperCase();
      const prev = map.get(code) || { lang: code, viewers: 0, count: 0 };
      prev.viewers += s.viewersCount;
      prev.count += 1;
      map.set(code, prev);
    });
    return Array.from(map.values())
      .sort((a, b) => b.viewers - a.viewers)
      .slice(0, 5);
  }, [liveStreams]);

  const filteredDirectory = useMemo(() => {
    let list = [...streams];
    if (dirStatusFilter === 'live') {
      list = list.filter((s) => s.isLive);
    } else if (dirStatusFilter === 'offline') {
      list = list.filter((s) => !s.isLive);
    } else if (dirStatusFilter === 'ar') {
      list = list.filter((s) => s.language.toLowerCase() === 'ar');
    }

    if (dirSearch.trim()) {
      const q = dirSearch.trim().toLowerCase();
      list = list.filter(
        (s) =>
          s.displayName.toLowerCase().includes(q) ||
          s.username.toLowerCase().includes(q) ||
          (s.characterName && s.characterName.toLowerCase().includes(q)) ||
          s.category.toLowerCase().includes(q)
      );
    }

    list.sort((a, b) => {
      if (dirSortKey === 'followers') {
        const diff = (b.followersCount || 0) - (a.followersCount || 0);
        if (diff !== 0) return diff;
      } else if (dirSortKey === 'delta') {
        if (b.viewerDelta1h !== a.viewerDelta1h) return b.viewerDelta1h - a.viewerDelta1h;
      }
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      if (b.viewersCount !== a.viewersCount) return b.viewersCount - a.viewersCount;
      return (b.followersCount || 0) - (a.followersCount || 0);
    });

    return list;
  }, [streams, dirStatusFilter, dirSearch, dirSortKey]);

  const personalStats = useMemo(() => {
    const liveSlugs = new Set(liveStreams.map((s) => s.slug));
    const liveFavs = favorites.filter((f) => liveSlugs.has(f.id));
    const channelCounts = new Map<
      string,
      { slug: string; name: string; category: string; visits: number; lastWatched: string }
    >();
    const catCounts = new Map<string, number>();

    history.forEach((h) => {
      const prev = channelCounts.get(h.channelSlug) || {
        slug: h.channelSlug,
        name: h.channelName,
        category: h.category || 'Just Chatting',
        visits: 0,
        lastWatched: h.watchedAt,
      };
      prev.visits += 1;
      if (new Date(h.watchedAt) > new Date(prev.lastWatched)) {
        prev.lastWatched = h.watchedAt;
      }
      channelCounts.set(h.channelSlug, prev);

      const cat = h.category || 'Just Chatting';
      catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
    });

    const uniqueCount = channelCounts.size;
    return {
      watchHours: (watchMinutes / 60).toFixed(1),
      watchMinutes,
      uniqueCount,
      liveFavCount: liveFavs.length,
      offlineFavCount: Math.max(0, favorites.length - liveFavs.length),
      topWatched: Array.from(channelCounts.values())
        .sort((a, b) => b.visits - a.visits)
        .slice(0, 6),
      topCategories: Array.from(catCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5),
    };
  }, [liveStreams, favorites, history, watchMinutes]);

  const resolvedWindow = useMemo(() => {
    const todayKey = getRiyadhDateStr(0);
    if (historyData?.from && historyData?.to) {
      return { from: historyData.from, to: historyData.to };
    }
    if (historyRange === 'today') return { from: todayKey, to: todayKey };
    if (historyRange === '7d') return { from: getRiyadhDateStr(-6), to: todayKey };
    if (historyRange === 'month') return { from: getRiyadhDateStr(-29), to: todayKey };
    if (historyRange === 'year') return { from: getRiyadhDateStr(-365), to: todayKey };
    const a = customFrom || todayKey;
    const b = customTo || todayKey;
    return a <= b ? { from: a, to: b } : { from: b, to: a };
  }, [historyData, historyRange, customFrom, customTo]);

  const mergedHistory = useMemo(() => {
    const { from, to } = resolvedWindow;
    const isHourlyWindow =
      historyRange === 'today' ||
      (historyRange === 'custom' &&
        Math.max(
          1,
          Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000) + 1
        ) <= 2);

    const serverSeries = historyData?.series || [];
    const matchingDailyDocs = dailyStats
      .filter((d) => d.dayKey >= from && d.dayKey <= to)
      .sort((a, b) => a.dayKey.localeCompare(b.dayKey));

    let series: StatsHistorySeriesPoint[] = [...serverSeries];

    if (!isHourlyWindow) {
      const byDay = new Map<string, StatsHistorySeriesPoint>();
      serverSeries.forEach((pt) => byDay.set(pt.key, pt));
      matchingDailyDocs.forEach((docItem) => {
        const existing = byDay.get(docItem.dayKey);
        const docHours = Number((docItem.totalLiveMinutes / 60).toFixed(1));
        if (!existing) {
          byDay.set(docItem.dayKey, {
            key: docItem.dayKey,
            label: docItem.dayKey.slice(5, 10),
            dateLabel: docItem.dayKey,
            avgViewers: docItem.avgViewers,
            peakViewers: docItem.peakViewers,
            activeChannels: docItem.activeChannelsMax,
            liveHours: docHours,
            topChannelSlug: docItem.top1Slug || '',
            topChannelName: docItem.top1Name || docItem.top1Slug || '—',
          });
        } else if (docItem.peakViewers > existing.peakViewers) {
          byDay.set(docItem.dayKey, {
            ...existing,
            peakViewers: Math.max(existing.peakViewers, docItem.peakViewers),
            avgViewers: Math.max(existing.avgViewers, docItem.avgViewers),
            activeChannels: Math.max(existing.activeChannels, docItem.activeChannelsMax),
            liveHours: Math.max(existing.liveHours, docHours),
          });
        }
      });
      series = Array.from(byDay.values()).sort((a, b) => a.key.localeCompare(b.key));
    } else if (series.length < 2 && snapshots.length >= 2) {
      // Fallback to Firestore hourly snapshots if container just started
      series = snapshots.slice(-24).map((snap) => ({
        key: snap.hourKey,
        label: snap.hourKey.length >= 13 ? `${snap.hourKey.slice(11, 13)}:00` : snap.hourKey,
        dateLabel: snap.hourKey.slice(0, 10),
        avgViewers: snap.totalViewers,
        peakViewers: snap.totalViewers,
        activeChannels: snap.activeChannels,
        liveHours: Number((snap.activeChannels * 0.5).toFixed(1)),
        topChannelSlug: snap.topChannelSlug || '',
        topChannelName: snap.topChannelSlug || '—',
      }));
    }

    const peakViewers = Math.max(
      historyData?.summary?.peakViewers || 0,
      ...series.map((s) => s.peakViewers),
      0
    );
    const avgViewers =
      series.length > 0
        ? Math.round(series.reduce((acc, s) => acc + s.avgViewers, 0) / series.length)
        : historyData?.summary?.avgViewers || 0;
    const totalLiveHours = Math.max(
      historyData?.summary?.totalLiveHours || 0,
      Number(series.reduce((acc, s) => acc + s.liveHours, 0).toFixed(1))
    );
    const activeChannelsPeak = Math.max(
      historyData?.summary?.activeChannelsPeak || 0,
      ...series.map((s) => s.activeChannels),
      0
    );
    const activeDaysCount = isHourlyWindow
      ? series.length > 0
        ? 1
        : historyData?.summary?.activeDaysCount || 0
      : Math.max(historyData?.summary?.activeDaysCount || 0, series.length);

    let topStreamers: DailyReportTopStreamer[] = historyData?.topStreamers || [];
    if (topStreamers.length === 0 && matchingDailyDocs.length > 0) {
      const acc = new Map<string, DailyReportTopStreamer>();
      for (const d of matchingDailyDocs) {
        const candidates = [
          { slug: d.top1Slug, name: d.top1Name, peak: d.top1Peak },
          d.top2Slug ? { slug: d.top2Slug, name: d.top2Name || d.top2Slug, peak: d.top2Peak || 0 } : null,
          d.top3Slug ? { slug: d.top3Slug, name: d.top3Name || d.top3Slug, peak: d.top3Peak || 0 } : null,
        ].filter((x): x is { slug: string; name: string; peak: number } => Boolean(x && x.slug));
        for (const c of candidates) {
          const prev = acc.get(c.slug);
          const estMin = Math.round(d.totalLiveMinutes / Math.max(1, d.activeChannelsMax || 2));
          if (!prev) {
            acc.set(c.slug, {
              slug: c.slug,
              displayName: c.name || c.slug,
              peakViewers: c.peak,
              liveMinutes: estMin,
              liveHours: Number((estMin / 60).toFixed(1)),
            });
          } else {
            prev.peakViewers = Math.max(prev.peakViewers, c.peak);
            prev.liveMinutes += estMin;
            prev.liveHours = Number((prev.liveMinutes / 60).toFixed(1));
          }
        }
      }
      topStreamers = Array.from(acc.values())
        .sort((a, b) => b.peakViewers - a.peakViewers)
        .slice(0, 10);
    }

    return {
      series,
      peakViewers,
      avgViewers,
      totalLiveHours,
      activeChannelsPeak,
      activeDaysCount,
      totalDaysTracked: Math.max(
        historyData?.availableRange?.totalDaysTracked || 0,
        dailyStats.length,
        series.length > 0 ? 1 : 0
      ),
      topStreamers,
    };
  }, [resolvedWindow, historyRange, historyData, dailyStats, snapshots]);

  const hasHistoricalSeries = mergedHistory.series.length >= 1;

  const snapshotSeries = useMemo(
    () =>
      mergedHistory.series.map((pt) => ({
        label: pt.label,
        dateLabel: pt.dateLabel,
        value: pt.peakViewers,
        avgValue: pt.avgViewers,
        channels: pt.activeChannels,
        liveHours: pt.liveHours,
        topSlug: pt.topChannelName || pt.topChannelSlug || '—',
      })),
    [mergedHistory.series]
  );

  const maxSeriesVal = Math.max(...snapshotSeries.map((p) => p.value), 10);
  const yCeiling = Math.ceil(maxSeriesVal * 1.15);
  const yTicks = [
    yCeiling,
    Math.round(yCeiling * 0.75),
    Math.round(yCeiling * 0.5),
    Math.round(yCeiling * 0.25),
    0,
  ];

  const svgW = 800;
  const svgH = 265;
  const padLeft = 64;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 34;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;

  const coords = snapshotSeries.map((pt, i) => {
    const x =
      snapshotSeries.length === 1
        ? padLeft + plotW / 2
        : padLeft + (i / Math.max(1, snapshotSeries.length - 1)) * plotW;
    const y = padTop + plotH - (pt.value / Math.max(1, yCeiling)) * plotH;
    return { ...pt, x, y };
  });

  const labelStep = Math.max(1, Math.ceil(coords.length / 8));
  const smoothLinePath = buildSmoothBezierPath(coords);
  const smoothAreaPath =
    coords.length > 1
      ? `${smoothLinePath} L ${coords[coords.length - 1].x} ${padTop + plotH} L ${coords[0].x} ${padTop + plotH} Z`
      : '';

  const reportCardDataUrl = useMemo(
    () => (latestReport ? renderDailyReportDataUrl(latestReport, lang) : ''),
    [latestReport, lang]
  );

  const categoryDonutTotal = Math.max(
    1,
    categoryBreakdown.reduce((acc, c) => acc + c.viewers, 0)
  );
  const donutRadius = 62;
  const donutCirc = 2 * Math.PI * donutRadius;
  let runningOffset = 0;
  const donutSegments = categoryBreakdown.map((cat, idx) => {
    const share = cat.viewers / categoryDonutTotal;
    const dashLen = share * donutCirc;
    const seg = {
      ...cat,
      pct: Math.round(share * 100),
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
      dashArray: `${dashLen} ${donutCirc - dashLen}`,
      dashOffset: -runningOffset,
    };
    runningOffset += dashLen;
    return seg;
  });

  const handleShareAsImage = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 680;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1200, 680);
    grad.addColorStop(0, '#0D0D0F');
    grad.addColorStop(0.55, '#1D043E');
    grad.addColorStop(1, '#0D0D0F');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 680);

    ctx.strokeStyle = 'rgba(201, 168, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, 1128, 608);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px Orbitron, Cairo, sans-serif';
    ctx.fillText('RESPECT LIVE — Kick Broadcast Analytics', 72, 98);

    ctx.fillStyle = '#C9A8FF';
    ctx.font = '600 20px Cairo, sans-serif';
    ctx.fillText(
      `Viewers: ${totalViewers.toLocaleString()}   |   Live: ${liveStreams.length}   |   Top: ${topChannel?.displayName || '-'}`,
      72,
      142
    );

    const chartX = 72;
    const chartY = 200;
    const barMaxW = 760;

    topChannelsBarData.slice(0, 6).forEach((ch, idx) => {
      const y = chartY + idx * 66;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 18px Cairo, sans-serif';
      ctx.fillText(`0${idx + 1}. ${ch.displayName}`, chartX, y + 20);

      ctx.fillStyle = 'rgba(201,168,255,0.12)';
      ctx.fillRect(chartX, y + 30, barMaxW, 18);

      const barGrad = ctx.createLinearGradient(chartX, 0, chartX + barMaxW, 0);
      barGrad.addColorStop(0, '#7A00FF');
      barGrad.addColorStop(1, '#8C00FF');
      ctx.fillStyle = barGrad;
      ctx.fillRect(chartX, y + 30, (ch.barPct / 100) * barMaxW, 18);

      ctx.fillStyle = '#2EE6A6';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`${ch.viewersCount.toLocaleString()} (${ch.sharePct}%)`, chartX + barMaxW + 24, y + 45);
    });

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'respect-live-analytics.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ title: 'RESPECT LIVE Analytics', files: [file] });
          return;
        } catch {
          // fallback download
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'respect-live-analytics.png';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };

  const handleExportCsv = () => {
    const header = 'Rank,Slug,DisplayName,Status,Category,Language,Viewers,Followers,Delta1h';
    const rows = filteredDirectory.map((ch, idx) =>
      [
        idx + 1,
        ch.slug,
        `"${ch.displayName.replace(/"/g, '""')}"`,
        ch.isLive ? 'LIVE' : 'OFFLINE',
        `"${ch.category.replace(/"/g, '""')}"`,
        ch.language,
        ch.viewersCount,
        ch.followersCount || 0,
        ch.viewerDelta1h,
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `respect-fans-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // أقصى القيم لأشرطة المقارنة النسبية
  const maxCompareViewers = Math.max(1, ...compareChannels.map((c) => c.viewersCount));
  const maxCompareFollowers = Math.max(1, ...compareChannels.map((c) => c.followersCount || 0));
  const maxCompareDelta = Math.max(1, ...compareChannels.map((c) => Math.max(0, c.viewerDelta1h)));

  return (
    <div className="space-y-6 rf-enter">
      {/* ترويسة مركز التحليلات */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <StatsIcon className="w-7 h-7 text-[#7A00FF] dark:text-[#C9A8FF]" />
            <h1 className="font-display-rf text-2xl sm:text-3xl font-extrabold text-[#170A2E] dark:text-white leading-snug">{t.statsTitle}</h1>
          </div>
          <p className="text-xs sm:text-sm text-[#4B2E7A] dark:text-[#D5C9EB]">
            {isAr
              ? 'إحصائيات حقيقية لحظية ومقارنات مباشرة بين صناع المحتوى من بيانات Kick.com المباشرة.'
              : 'Real-time audience analytics, head-to-head streamer comparisons, and full roster directory from Kick.com.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCaptureSnapshot && activeTab === 'overview' && (
            <button
              type="button"
              onClick={async () => {
                setCapturing(true);
                await onCaptureSnapshot();
                setCapturing(false);
              }}
              disabled={capturing || liveStreams.length === 0}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-purple-400/35 bg-purple-500/10 hover:bg-purple-500/20 text-xs font-bold disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {capturing ? '...' : t.captureSnapshot}
            </button>
          )}

          {filteredDirectory.length > 0 && (activeTab === 'overview' || activeTab === 'directory') && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] px-3.5 py-2 rounded-xl rf-surface-soft hover:border-purple-400/50 text-xs font-bold whitespace-nowrap shrink-0"
            >
              CSV
            </button>
          )}

          <button
            type="button"
            onClick={handleShareAsImage}
            className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <ShareIcon className="w-4 h-4" />
            <span>{t.shareStatsImage}</span>
          </button>
        </div>
      </div>

      {/* شريط التبويبات الـ 4 الاحترافي */}
      <div className="flex items-center gap-1 p-1 rounded-2xl rf-surface-soft overflow-x-auto rf-scroll-clean">
        {(
          [
            ['overview', isAr ? 'النظرة الحية' : 'Live Overview'],
            ['compare', isAr ? 'مقارنة الستريمرز' : 'Compare Streamers'],
            ['directory', isAr ? `الدليل الكامل (${streams.length})` : `Full Directory (${streams.length})`],
            ['personal', isAr ? 'إحصائياتي' : 'My Insights'],
          ] as [StatsTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`min-h-[42px] px-4 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
              activeTab === id
                ? 'rf-btn-primary'
                : 'text-[#2E1654] dark:text-[#EAE2FA] hover:bg-purple-500/15'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* التبويب 1: النظرة الحية */}
      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl sm:rounded-3xl rf-surface p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
              <div className="text-[11px] sm:text-xs font-bold text-[#4B2E7A] dark:text-[#D5C9EB]">
                {t.totalViewersKpi}
              </div>
              <div className="font-tabular text-2xl sm:text-3xl font-extrabold text-[#7A00FF] dark:text-white">
                {totalViewers.toLocaleString()}
              </div>
              <div className="text-[11px] sm:text-xs text-[#4B2E7A] dark:text-[#D5C9EB] font-tabular">
                {isAr
                  ? `متوسط ${avgViewers.toLocaleString()} مشاهد`
                  : `Avg ${avgViewers.toLocaleString()} / stream`}
              </div>
            </div>

            <div className="rounded-2xl sm:rounded-3xl rf-surface p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
              <div className="text-[11px] sm:text-xs font-bold text-[#4B2E7A] dark:text-[#D5C9EB]">
                {t.activeStreamersKpi}
              </div>
              <div className="font-tabular text-2xl sm:text-3xl font-extrabold text-[#170A2E] dark:text-white">
                {liveStreams.length}
                <span className="text-xs sm:text-sm font-bold text-[#4B2E7A] dark:text-[#D5C9EB] ms-1.5">/ {streams.length}</span>
              </div>
              <div className="text-[11px] sm:text-xs text-[#4B2E7A] dark:text-[#D5C9EB]">
                {isAr
                  ? `${arabicCount} عربي · ${Math.max(0, liveStreams.length - arabicCount)} عالمي`
                  : `${arabicCount} Arabic · ${Math.max(0, liveStreams.length - arabicCount)} Global`}
              </div>
            </div>

            <div className="rounded-2xl sm:rounded-3xl rf-surface p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-bold text-[#4B2E7A] dark:text-[#D5C9EB]">
                  {t.topChannelKpi}
                </span>
                {topChannel && onOpenProfile && (
                  <button
                    type="button"
                    onClick={() => onOpenProfile(topChannel)}
                    className="text-[11px] font-bold text-purple-600 dark:text-purple-300 hover:underline"
                  >
                    {isAr ? 'الملف' : 'Profile'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => topChannel && onWatch(topChannel)}
                disabled={!topChannel}
                className="block w-full text-start font-display-rf text-lg sm:text-2xl font-extrabold truncate text-[#6D28D9] dark:text-[#E9D5FF] hover:underline disabled:no-underline"
              >
                {topChannel?.displayName || '—'}
              </button>
              <div className="text-[11px] sm:text-xs text-purple-900/65 dark:text-purple-200/70 font-tabular truncate">
                {topChannel
                  ? `${topChannel.viewersCount.toLocaleString()} ${t.viewers} (${totalViewers > 0 ? Math.round((topChannel.viewersCount / totalViewers) * 100) : 0}%)`
                  : '—'}
              </div>
            </div>

            <div className="rounded-2xl sm:rounded-3xl rf-surface p-3.5 sm:p-5 space-y-1.5 sm:space-y-2">
              <div className="text-[11px] sm:text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                {isAr ? 'إجمالي المتابعين' : 'Combined Audience Reach'}
              </div>
              <div className="font-tabular text-2xl sm:text-3xl font-extrabold text-amber-600 dark:text-amber-300">
                {formatCompactNum(totalFollowersTracked)}
              </div>
              <div className="text-[11px] sm:text-xs text-purple-900/65 dark:text-purple-200/70 truncate">
                {topCategory
                  ? isAr
                    ? `الأبرز: ${topCategory.label} (${topCategoryShare}%)`
                    : `Top: ${topCategory.label} (${topCategoryShare}%)`
                  : isAr
                    ? 'متابعين في Kick'
                    : 'Tracked Kick followers'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <section className="lg:col-span-8 rounded-3xl rf-surface rf-glass p-4 sm:p-6 space-y-5">
              {/* شريط الفلاتر الزمنية الدائمة (اليوم / 7 أيام / الشهر / السنة / مخصص) */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display-rf text-lg sm:text-xl font-extrabold">
                    {isAr ? 'الأرشيف والإحصائيات الزمنية الدائمة' : 'Permanent Audience Analytics Archive'}
                  </h2>
                  <p className="text-xs text-purple-900/65 dark:text-purple-200/75 mt-0.5 font-tabular">
                    {isAr
                      ? `النطاق: ${resolvedWindow.from} → ${resolvedWindow.to} · ${mergedHistory.totalDaysTracked} يوم محفوظ`
                      : `Window: ${resolvedWindow.from} → ${resolvedWindow.to} · ${mergedHistory.totalDaysTracked} days archived`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
                    <button
                      type="button"
                      onClick={() => setChartType('line')}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold ${
                        chartType === 'line' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                      }`}
                    >
                      {isAr ? 'منحنى' : 'Curve'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartType('bar')}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold ${
                        chartType === 'bar' ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                      }`}
                    >
                      {isAr ? 'أعمدة' : 'Bars'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl rf-surface-soft">
                  {(
                    [
                      ['today', t.timeframeToday],
                      ['7d', t.timeframe7d],
                      ['month', isAr ? 'هذا الشهر' : 'This Month'],
                      ['year', t.timeframeYear],
                      ['custom', t.timeframeCustom],
                    ] as [HistoryRange, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setHistoryRange(key)}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                        historyRange === key ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {historyRange === 'custom' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl rf-surface-soft text-xs">
                    <label className="space-y-1 block">
                      <span className="font-bold opacity-80">{isAr ? 'من تاريخ' : 'From Date'}</span>
                      <input
                        type="date"
                        value={customFrom}
                        max={customTo || getRiyadhDateStr(0)}
                        onChange={(e) => setCustomFrom(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl rf-surface border border-purple-400/30 font-tabular focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1 block">
                      <span className="font-bold opacity-80">{isAr ? 'إلى تاريخ' : 'To Date'}</span>
                      <input
                        type="date"
                        value={customTo}
                        min={customFrom}
                        max={getRiyadhDateStr(0)}
                        onChange={(e) => setCustomTo(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-xl rf-surface border border-purple-400/30 font-tabular focus:outline-none"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-2xl rf-surface-soft px-3.5 py-3">
                  <div className="text-purple-900/65 dark:text-purple-200/75">
                    {isAr ? 'ذروة الفترة' : 'Recorded Peak'}
                  </div>
                  <div className="font-tabular text-lg font-extrabold text-[#6D28D9] dark:text-[#E9D5FF] mt-0.5">
                    {mergedHistory.peakViewers.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl rf-surface-soft px-3.5 py-3">
                  <div className="text-purple-900/65 dark:text-purple-200/75">
                    {isAr ? 'متوسط المشاهدين' : 'Period Average'}
                  </div>
                  <div className="font-tabular text-lg font-extrabold mt-0.5">
                    {mergedHistory.avgViewers.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl rf-surface-soft px-3.5 py-3">
                  <div className="text-purple-900/65 dark:text-purple-200/75">
                    {isAr ? 'ساعات البث' : 'Broadcast Hours'}
                  </div>
                  <div className="font-tabular text-lg font-extrabold text-emerald-600 dark:text-emerald-300 mt-0.5">
                    {mergedHistory.totalLiveHours.toFixed(1)}h
                  </div>
                </div>
                <div className="rounded-2xl rf-surface-soft px-3.5 py-3">
                  <div className="text-purple-900/65 dark:text-purple-200/75">
                    {isAr ? 'أقصى قنوات نشطة' : 'Peak Channels'}
                  </div>
                  <div className="font-tabular text-lg font-extrabold text-amber-600 dark:text-amber-300 mt-0.5">
                    {mergedHistory.activeChannelsPeak}
                  </div>
                </div>
              </div>

              {loadingHistory && snapshotSeries.length === 0 ? (
                <div className="py-12 text-center text-xs opacity-75">
                  {isAr ? 'جاري تحميل الأرشيف الزمني...' : 'Loading historical analytics...'}
                </div>
              ) : hasHistoricalSeries ? (
                <div className="relative w-full overflow-x-auto">
                  <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full min-w-[500px] h-64 overflow-visible">
                    <defs>
                      <linearGradient id="areaFillRoyal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#A855F7" stopOpacity="0.52" />
                        <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {yTicks.map((tickVal, idx) => {
                      const y = padTop + (plotH / 4) * idx;
                      return (
                        <g key={idx}>
                          <line
                            x1={padLeft}
                            x2={svgW - padRight}
                            y1={y}
                            y2={y}
                            stroke="currentColor"
                            strokeOpacity="0.14"
                            strokeDasharray="4 4"
                          />
                          <text
                            x={padLeft - 10}
                            y={y + 4}
                            textAnchor="end"
                            className="fill-current opacity-70 text-[11px] font-tabular"
                          >
                            {formatCompactNum(tickVal)}
                          </text>
                        </g>
                      );
                    })}

                    {chartType === 'line' ? (
                      <>
                        {smoothAreaPath && <path d={smoothAreaPath} fill="url(#areaFillRoyal)" />}
                        {coords.length > 1 && (
                          <path
                            d={smoothLinePath}
                            fill="none"
                            stroke="#C084FC"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                          />
                        )}
                        {coords.map((pt, i) => {
                          const showLabel = i % labelStep === 0 || i === coords.length - 1;
                          return (
                            <g
                              key={i}
                              onMouseEnter={() => setHoverIdx(i)}
                              onMouseLeave={() => setHoverIdx(null)}
                              onClick={() => setHoverIdx(hoverIdx === i ? null : i)}
                              className="cursor-pointer"
                            >
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={hoverIdx === i ? 7.5 : coords.length > 35 ? 3.5 : 5}
                                fill={hoverIdx === i ? '#F59E0B' : '#FFFFFF'}
                                stroke="#7C3AED"
                                strokeWidth="2.5"
                              />
                              {showLabel && (
                                <text
                                  x={pt.x}
                                  y={svgH - 8}
                                  textAnchor="middle"
                                  className="fill-current opacity-75 text-[11px] font-tabular"
                                >
                                  {pt.label}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </>
                    ) : (
                      coords.map((pt, i) => {
                        const barW = Math.max(4, Math.min(46, plotW / Math.max(2, coords.length) - 8));
                        const barH = Math.max(8, padTop + plotH - pt.y);
                        const showLabel = i % labelStep === 0 || i === coords.length - 1;
                        return (
                          <g
                            key={i}
                            onMouseEnter={() => setHoverIdx(i)}
                            onMouseLeave={() => setHoverIdx(null)}
                            onClick={() => setHoverIdx(hoverIdx === i ? null : i)}
                            className="cursor-pointer"
                          >
                            <rect
                              x={pt.x - barW / 2}
                              y={pt.y}
                              width={barW}
                              height={barH}
                              rx={Math.min(8, barW / 2)}
                              fill={hoverIdx === i ? '#F59E0B' : '#9333EA'}
                              fillOpacity="0.92"
                            />
                            {showLabel && (
                              <text
                                x={pt.x}
                                y={svgH - 8}
                                textAnchor="middle"
                                className="fill-current opacity-75 text-[11px] font-tabular"
                              >
                                {pt.label}
                              </text>
                            )}
                          </g>
                        );
                      })
                    )}
                  </svg>

                  {hoverIdx !== null && coords[hoverIdx] && (
                    <div className="mt-2 px-4 py-2.5 rounded-xl bg-[#2E1065] text-white text-xs inline-flex flex-wrap items-center gap-3 border border-purple-300/35 shadow-lg">
                      <span className="font-tabular font-bold">
                        {coords[hoverIdx].dateLabel} · {coords[hoverIdx].label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-tabular font-bold text-[#E9D5FF]">
                        {isAr ? 'الذروة:' : 'Peak:'} {coords[hoverIdx].value.toLocaleString()}
                      </span>
                      <span className="font-tabular text-emerald-300">
                        {isAr ? 'المتوسط:' : 'Avg:'} {coords[hoverIdx].avgValue.toLocaleString()}
                      </span>
                      <span className="font-tabular text-sky-300">
                        {coords[hoverIdx].liveHours.toFixed(1)}h
                      </span>
                      <span className="text-amber-300">
                        {isAr ? 'المتصدر:' : 'Top:'} {coords[hoverIdx].topSlug}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display-rf text-base font-extrabold">
                        {isAr ? 'توزيع المشاهدين على أعلى القنوات الحية الآن' : 'Top Live Channels Audience Distribution'}
                      </h3>
                      <p className="text-xs text-purple-900/65 dark:text-purple-200/75 mt-0.5">
                        {isAr
                          ? 'يبدأ تجميع السلسلة الزمنية تلقائياً على مدار الساعة ويُحفظ سنوياً في قاعدة البيانات.'
                          : 'Time-series buckets accumulate automatically 24/7 and persist year-round.'}
                      </p>
                    </div>
                  </div>

                  {topChannelsBarData.length === 0 ? (
                    <p className="text-xs text-purple-900/65 dark:text-purple-200/70 py-8 text-center">
                      {isAr ? 'لا توجد قنوات حية مرصودة حالياً.' : 'No active live channels right now.'}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {topChannelsBarData.slice(0, 6).map((ch) => (
                        <div
                          key={ch.slug}
                          className="rounded-2xl rf-surface-soft p-3 hover:border-purple-400/50 transition-all space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => onWatch(ch)}
                              className="flex items-center gap-2 min-w-0 text-start hover:underline"
                            >
                              <span className="font-tabular font-extrabold text-[#7C3AED] dark:text-[#C084FC] w-6 shrink-0">
                                0{ch.rank}
                              </span>
                              <span className="font-bold text-sm truncate">{ch.displayName}</span>
                              {ch.verified && <CheckIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                            </button>
                            <div className="font-tabular font-bold shrink-0 flex items-center gap-2">
                              <span>{ch.viewersCount.toLocaleString()}</span>
                              <span className="text-[11px] text-amber-600 dark:text-amber-300">
                                ({ch.sharePct}%)
                              </span>
                            </div>
                          </div>
                          <div className="h-2 rounded-full bg-purple-950/15 dark:bg-purple-950/60 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#F59E0B] transition-all duration-300"
                              style={{ width: `${ch.barPct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ترتيب أبرز الستريمرز خلال الفترة المحددة */}
              {mergedHistory.topStreamers.length > 0 && (
                <div className="pt-4 border-t border-purple-300/20 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold">
                      {isAr ? 'أبرز الستريمرز خلال هذه الفترة' : 'Top Streamers in Selected Period'}
                    </h3>
                    <span className="text-[11px] font-tabular opacity-70">
                      {mergedHistory.topStreamers.length} {isAr ? 'صانع محتوى' : 'creators'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {mergedHistory.topStreamers.slice(0, 8).map((st, idx) => {
                      const liveMatch = streams.find((s) => s.slug.toLowerCase() === st.slug.toLowerCase());
                      return (
                        <button
                          key={st.slug}
                          type="button"
                          onClick={() => {
                            if (liveMatch) onWatch(liveMatch);
                            else if (onWatchSlug) onWatchSlug(st.slug);
                          }}
                          className="min-h-[48px] p-2.5 rounded-2xl rf-surface-soft hover:border-purple-400/50 transition-all flex items-center justify-between gap-2 text-start"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-purple-500/20 text-[#7A00FF] dark:text-[#C9A8FF] font-tabular text-xs font-extrabold flex items-center justify-center shrink-0">
                              #{idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{st.displayName}</div>
                              <div className="text-[11px] opacity-70 font-tabular">
                                {st.liveHours.toFixed(1)}h {isAr ? 'بث' : 'live'}
                              </div>
                            </div>
                          </div>
                          <span className="font-tabular text-xs font-extrabold text-amber-500 shrink-0">
                            {st.peakViewers.toLocaleString()} {isAr ? 'ذروة' : 'peak'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* بطاقة التقرير اليومي المصوّر لآخر 24 ساعة */}
              {latestReport && (
                <div className="pt-4 border-t border-purple-300/20 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold">
                        {isAr ? 'بطاقة تقرير آخر 24 ساعة المصوّرة' : 'Latest 24-Hour Visual Report Card'}
                      </h3>
                      <p className="text-[11px] opacity-75 font-tabular">
                        {latestReport.date} · {isAr ? 'ذروة' : 'Peak'} {latestReport.peakViewers.toLocaleString()} ·{' '}
                        {latestReport.totalLiveHours.toFixed(1)}h
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setReportModalOpen(true)}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl rf-surface-soft hover:border-purple-400/50 text-xs font-bold flex items-center gap-1.5"
                      >
                        <PlayIcon className="w-3.5 h-3.5" />
                        <span>{t.previewCard}</span>
                      </button>
                      <button
                        type="button"
                        disabled={downloadingReport}
                        onClick={async () => {
                          setDownloadingReport(true);
                          await downloadDailyReportPng(latestReport, lang);
                          setDownloadingReport(false);
                        }}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                      >
                        <DownloadIcon className="w-3.5 h-3.5" />
                        <span>{downloadingReport ? '...' : t.downloadCard}</span>
                      </button>
                    </div>
                  </div>
                  {reportCardDataUrl && (
                    <button
                      type="button"
                      onClick={() => setReportModalOpen(true)}
                      className="block w-full rounded-2xl overflow-hidden border border-purple-400/25 hover:border-purple-400/60 transition-all"
                    >
                      <img
                        src={reportCardDataUrl}
                        alt={isAr ? 'تقرير RESPECT LIVE اليومي' : 'RESPECT LIVE 24h Report'}
                        className="w-full h-auto object-cover"
                      />
                    </button>
                  )}
                </div>
              )}

              {languageBreakdown.length > 0 && (
                <div className="pt-4 border-t border-purple-300/20 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{isAr ? 'توزيع المشاهدات حسب لغة البث' : 'Audience Share by Stream Language'}</span>
                    <span className="font-tabular text-purple-900/70 dark:text-purple-200/75">
                      {liveStreams.length} {isAr ? 'قناة حية' : 'live channels'}
                    </span>
                  </div>
                  <div className="h-3 rounded-full overflow-hidden flex bg-purple-950/15 dark:bg-purple-950/60">
                    {languageBreakdown.map((item, idx) => {
                      const pct = totalViewers > 0 ? Math.max(4, (item.viewers / totalViewers) * 100) : 25;
                      return (
                        <div
                          key={item.lang}
                          title={`${formatLangLabel(item.lang, lang)}: ${item.viewers.toLocaleString()}`}
                          style={{
                            width: `${pct}%`,
                            backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length],
                          }}
                          className="h-full transition-all"
                        />
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                    {languageBreakdown.map((item, idx) => {
                      const pct = totalViewers > 0 ? Math.round((item.viewers / totalViewers) * 100) : 0;
                      return (
                        <div
                          key={item.lang}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl rf-surface-soft"
                        >
                          <span className="inline-flex items-center gap-2 font-bold truncate">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                            />
                            <span className="truncate">{formatLangLabel(item.lang, lang)}</span>
                          </span>
                          <span className="font-tabular text-[11px] font-bold shrink-0">
                            {pct}% · {item.count} {isAr ? 'قناة' : 'ch'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* توزيع الفئات الحية */}
            <section className="lg:col-span-4 rounded-3xl rf-surface rf-glass p-5 md:p-6 space-y-4">
              <div>
                <h2 className="font-display-rf text-lg font-extrabold">
                  {isAr ? 'توزيع الفئات الحية' : 'Live Category Breakdown'}
                </h2>
                <p className="text-xs text-purple-900/65 dark:text-purple-200/75 mt-0.5">
                  {isAr
                    ? 'حصة كل فئة من إجمالي المشاهدين والقنوات'
                    : 'Exact share of live viewers and channels per category'}
                </p>
              </div>

              {categoryBreakdown.length === 0 ? (
                <p className="text-xs text-purple-900/65 dark:text-purple-200/70 py-6">
                  {isAr ? 'لا توجد بيانات فئات حالياً.' : 'No live category data yet.'}
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="flex justify-center py-1">
                    <svg viewBox="0 0 180 180" className="w-40 h-40">
                      <g transform="rotate(-90 90 90)">
                        {donutSegments.map((seg) => (
                          <circle
                            key={seg.category}
                            cx="90"
                            cy="90"
                            r={donutRadius}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth={hoveredCat === seg.category ? 22 : 18}
                            strokeDasharray={seg.dashArray}
                            strokeDashoffset={seg.dashOffset}
                            onMouseEnter={() => setHoveredCat(seg.category)}
                            onMouseLeave={() => setHoveredCat(null)}
                            className="cursor-pointer transition-all duration-200"
                          />
                        ))}
                      </g>
                      <text
                        x="90"
                        y="86"
                        textAnchor="middle"
                        className="fill-current font-tabular font-extrabold text-base"
                      >
                        {hoveredCat
                          ? `${donutSegments.find((s) => s.category === hoveredCat)?.pct ?? 0}%`
                          : formatCompactNum(totalViewers)}
                      </text>
                      <text
                        x="90"
                        y="104"
                        textAnchor="middle"
                        className="fill-current opacity-70 text-[10px]"
                      >
                        {hoveredCat
                          ? (donutSegments.find((s) => s.category === hoveredCat)?.label || hoveredCat).slice(0, 14)
                          : isAr
                            ? 'إجمالي المشاهدين'
                            : 'Total Viewers'}
                      </text>
                    </svg>
                  </div>

                  <div className="space-y-3">
                    {donutSegments.map((item) => (
                      <div
                        key={item.category}
                        onMouseEnter={() => setHoveredCat(item.category)}
                        onMouseLeave={() => setHoveredCat(null)}
                        className="space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="font-bold truncate">{item.label}</span>
                          </div>
                          <span className="font-tabular font-bold shrink-0">
                            {formatCompactNum(item.viewers)} · {item.pct}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-purple-950/15 dark:bg-purple-950/60 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(6, item.pct)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                        <div className="text-[11px] text-purple-900/60 dark:text-purple-200/65 font-tabular">
                          {item.count} {isAr ? 'قناة تبث في هذه الفئة' : 'active channels'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* القنوات الأعلى نشاطاً + معاينة المتصدرين */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-5 rounded-3xl rf-surface rf-glass p-5 space-y-4">
              <div>
                <h2 className="font-display-rf text-lg font-extrabold">{t.trendingHour}</h2>
                <p className="text-xs text-purple-900/65 dark:text-purple-200/75">
                  {isAr
                    ? 'أبرز القنوات نشاطاً ونمواً في المشاهدات — افتح البث أو ملف القناة مباشرة'
                    : 'Fastest-rising live streams right now — watch or inspect profile'}
                </p>
              </div>
              <div className="space-y-2.5">
                {trendingChannels.length === 0 ? (
                  <p className="text-xs opacity-70 py-6 text-center">
                    {isAr ? 'لا توجد قنوات حية حالياً.' : 'No live trending streams right now.'}
                  </p>
                ) : (
                  trendingChannels.map((ch, idx) => (
                    <div
                      key={ch.slug}
                      className="flex items-center justify-between gap-2 p-3 rounded-2xl rf-surface-soft hover:border-purple-400/50 transition-all"
                    >
                      <button
                        type="button"
                        onClick={() => onWatch(ch)}
                        className="flex items-center gap-3 min-w-0 text-start flex-1"
                      >
                        <span className="font-tabular text-sm font-extrabold text-[#7C3AED] dark:text-[#C084FC]">
                          0{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate flex items-center gap-1.5">
                            <span className="truncate">{ch.displayName}</span>
                            {ch.verified && <CheckIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          </div>
                          <div className="text-xs text-purple-900/65 dark:text-purple-200/70 truncate">
                            {isAr ? ch.categoryAr : ch.category} ·{' '}
                            <span className="font-tabular font-bold text-emerald-600 dark:text-emerald-300">
                              {ch.viewerDelta1h > 0
                                ? `+${ch.viewerDelta1h.toLocaleString()} / 1h`
                                : `${ch.viewersCount.toLocaleString()} ${t.viewers}`}
                            </span>
                          </div>
                        </div>
                      </button>

                      {onOpenProfile && (
                        <button
                          type="button"
                          onClick={() => onOpenProfile(ch)}
                          aria-label={isAr ? 'ملف القناة' : 'Profile'}
                          className="p-2 rounded-xl rf-surface-soft hover:border-purple-400/50 transition-colors shrink-0"
                        >
                          <UserIcon className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="lg:col-span-7 rounded-3xl rf-surface rf-glass p-5 space-y-4 overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display-rf text-lg font-extrabold">{t.topChannelsTable}</h2>
                  <p className="text-xs text-purple-900/65 dark:text-purple-200/75">
                    {isAr
                      ? `أعلى ${Math.min(8, topChannelsBarData.length)} قنوات بث مباشر الآن`
                      : `Top ${Math.min(8, topChannelsBarData.length)} live streams right now`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('directory')}
                  className="text-xs font-bold text-purple-700 dark:text-purple-300 hover:underline"
                >
                  {isAr ? 'عرض الجدول الكامل ↗' : 'View Full Directory ↗'}
                </button>
              </div>

              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-purple-300/20 text-xs text-purple-900/65 dark:text-purple-200/75">
                    <th className="py-2.5 text-start">#</th>
                    <th className="py-2.5 text-start">{isAr ? 'القناة' : 'Channel'}</th>
                    <th className="py-2.5 text-end">{t.viewers}</th>
                    <th className="py-2.5 text-end">{isAr ? 'الحصة' : 'Share'}</th>
                    <th className="py-2.5 text-end" />
                  </tr>
                </thead>
                <tbody>
                  {topChannelsBarData.slice(0, 8).map((ch) => (
                    <tr
                      key={ch.slug}
                      className="border-b border-purple-300/10 hover:bg-purple-500/10 transition-colors"
                    >
                      <td className="py-2.5 font-tabular text-xs font-bold opacity-75">{ch.rank}</td>
                      <td className="py-2.5 font-bold">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate max-w-[160px]">{ch.displayName}</span>
                          {ch.verified && <CheckIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </div>
                      </td>
                      <td className="py-2.5 text-end font-tabular font-bold">
                        {ch.viewersCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 text-end font-tabular text-xs text-amber-600 dark:text-amber-300">
                        {ch.sharePct}%
                      </td>
                      <td className="py-2.5 text-end">
                        <div className="inline-flex items-center gap-1">
                          {onOpenProfile && (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(ch)}
                              className="p-2 rounded-xl rf-surface-soft hover:border-purple-400/60 transition-colors"
                              aria-label={isAr ? 'ملف القناة' : 'Profile'}
                            >
                              <UserIcon className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onWatch(ch)}
                            className="p-2 rounded-xl bg-purple-500/15 hover:bg-[#7C3AED] hover:text-white transition-colors"
                            aria-label={t.watchNow}
                          >
                            <PlayIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </>
      )}

      {/* التبويب 2: استوديو مقارنة الستريمرز وجهاً لوجه */}
      {activeTab === 'compare' && (
        <div className="space-y-5">
          <section className="rounded-3xl rf-surface rf-glass p-5 space-y-4">
            <div>
              <h2 className="font-display-rf text-lg font-extrabold">
                {isAr ? 'مقارنة أداء الستريمرز مباشرة' : 'Head-to-Head Streamer Comparison'}
              </h2>
              <p className="text-xs text-purple-900/65 dark:text-purple-200/75 mt-0.5">
                {isAr
                  ? 'قارن بين 2 أو 3 قنوات من مجتمع ريسبكت في المشاهدات الحية والمتابعين والتفاعل من بيانات Kick الحقيقية.'
                  : 'Compare 2 or 3 Respect Community creators side-by-side on real live viewers, followers, audience share, and growth.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                {
                  label: isAr ? 'الستريمر الأول' : 'Streamer 1',
                  value: resolvedCompareSlugs[0] || '',
                  onChange: setCompareSlugA,
                  allowEmpty: false,
                },
                {
                  label: isAr ? 'الستريمر الثاني' : 'Streamer 2',
                  value: resolvedCompareSlugs[1] || '',
                  onChange: setCompareSlugB,
                  allowEmpty: false,
                },
                {
                  label: isAr ? 'ستريمر ثالث (اختياري)' : 'Streamer 3 (Optional)',
                  value: resolvedCompareSlugs[2] || '',
                  onChange: setCompareSlugC,
                  allowEmpty: true,
                },
              ].map((picker, idx) => (
                <div key={idx} className="space-y-1">
                  <label className="text-[11px] font-bold text-purple-800/75 dark:text-purple-200/80 block">
                    {picker.label}
                  </label>
                  <select
                    value={picker.value}
                    onChange={(e) => picker.onChange(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white/80 dark:bg-[#190B33] border border-purple-300/30 text-xs font-bold"
                  >
                    {picker.allowEmpty && (
                      <option value="">{isAr ? '— بدون ثالث —' : '— None —'}</option>
                    )}
                    {sortedByImpact.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.isLive ? '● ' : '○ '}
                        {s.displayName} {s.characterName ? `(${s.characterName})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>

          {compareChannels.length >= 2 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {compareChannels.map((ch, idx) => {
                const viewerPct = Math.round((ch.viewersCount / maxCompareViewers) * 100);
                const followerPct = Math.round(((ch.followersCount || 0) / maxCompareFollowers) * 100);
                const deltaPct = Math.round((Math.max(0, ch.viewerDelta1h) / maxCompareDelta) * 100);
                const shareLive = totalViewers > 0 ? ((ch.viewersCount / totalViewers) * 100).toFixed(1) : '0.0';
                const accentColor = CHART_PALETTE[idx % CHART_PALETTE.length];

                return (
                  <article
                    key={ch.slug}
                    className="rounded-3xl rf-surface rf-glass p-5 space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center gap-3 min-w-0">
                        {ch.avatarUrl ? (
                          <img
                            src={ch.avatarUrl}
                            alt={ch.displayName}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-full object-cover ring-2 ring-purple-400/35 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-purple-700/30 flex items-center justify-center font-bold text-sm shrink-0">
                            {ch.displayName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <h3 className="font-display-rf text-base font-extrabold truncate">
                              {ch.displayName}
                            </h3>
                            {ch.verified && (
                              <CheckIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs text-purple-800/75 dark:text-purple-200/75 truncate">
                            {ch.characterName || `@${ch.username}`} ·{' '}
                            <span className={ch.isLive ? 'text-emerald-500 font-bold' : 'opacity-70'}>
                              {ch.isLive ? t.liveBadge : t.offlineBadge}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3 text-xs">
                        <div className="space-y-1">
                          <div className="flex justify-between font-bold">
                            <span className="opacity-75">{isAr ? 'المشاهدون الآن' : 'Live Viewers'}</span>
                            <span className="font-tabular">
                              {ch.viewersCount.toLocaleString()} ({shareLive}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-purple-950/15 dark:bg-purple-950/60 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{ width: `${Math.max(4, viewerPct)}%`, backgroundColor: accentColor }}
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between font-bold">
                            <span className="opacity-75">{isAr ? 'المتابعون على Kick' : 'Kick Followers'}</span>
                            <span className="font-tabular">
                              {(ch.followersCount || 0).toLocaleString()}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-purple-950/15 dark:bg-purple-950/60 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{ width: `${Math.max(4, followerPct)}%`, backgroundColor: accentColor }}
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between font-bold">
                            <span className="opacity-75">{isAr ? 'الزخم (آخر ساعة)' : '1h Growth Velocity'}</span>
                            <span className="font-tabular text-emerald-500">
                              {ch.viewerDelta1h >= 0 ? `+${ch.viewerDelta1h}` : ch.viewerDelta1h}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-purple-950/15 dark:bg-purple-950/60 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{ width: `${Math.max(4, deltaPct)}%`, backgroundColor: '#10B981' }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-purple-200/40 dark:border-purple-300/10 text-[11px]">
                        <div>
                          <span className="opacity-65 block">{isAr ? 'التصنيف' : 'Category'}</span>
                          <span className="font-bold truncate block">
                            {isAr ? ch.categoryAr : ch.category}
                          </span>
                        </div>
                        <div>
                          <span className="opacity-65 block">{isAr ? 'آخر ظهور' : 'Last Seen'}</span>
                          <span className="font-bold truncate block">
                            {ch.isLive
                              ? isAr
                                ? 'يبث الآن'
                                : 'Live Now'
                              : formatShortSeen(ch.lastBroadcastAt, ch.lastSeenHint, lang)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => onWatch(ch)}
                        className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <PlayIcon className="w-3.5 h-3.5" />
                        <span>{t.watchNow}</span>
                      </button>
                      {onOpenProfile && (
                        <button
                          type="button"
                          onClick={() => onOpenProfile(ch)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl rf-surface-soft hover:border-purple-400/60 text-xs font-bold flex items-center gap-1.5"
                        >
                          <UserIcon className="w-3.5 h-3.5" />
                          <span>{isAr ? 'الملف' : 'Profile'}</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* التبويب 3: الدليل الإحصائي الكامل لجميع أعضاء ريسبكت */}
      {activeTab === 'directory' && (
        <section className="rounded-3xl rf-surface rf-glass p-5 space-y-4 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl rf-surface-soft text-xs font-bold">
              {(
                [
                  ['all', isAr ? 'الكل' : 'All'],
                  ['live', isAr ? 'مباشر' : 'Live'],
                  ['offline', isAr ? 'أوفلاين' : 'Offline'],
                  ['ar', isAr ? 'عربي' : 'AR'],
                ] as [DirectoryStatusFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDirStatusFilter(id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg transition-colors whitespace-nowrap ${
                    dirStatusFilter === id ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-xl rf-surface-soft px-3">
                <SearchIcon className="w-3.5 h-3.5 text-purple-500" />
                <input
                  type="text"
                  value={dirSearch}
                  onChange={(e) => setDirSearch(e.target.value)}
                  placeholder={isAr ? 'بحث بالاسم أو الشخصية...' : 'Search roster...'}
                  className="w-36 sm:w-48 py-2 px-2 bg-transparent text-xs focus:outline-none"
                />
              </div>

              <select
                value={dirSortKey}
                onChange={(e) => setDirSortKey(e.target.value as DirectorySortKey)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/80 dark:bg-[#190B33] border border-purple-300/30 text-xs font-bold"
              >
                <option value="viewers">{isAr ? 'الفرز: المشاهدون' : 'Sort: Viewers'}</option>
                <option value="followers">{isAr ? 'الفرز: المتابعون' : 'Sort: Followers'}</option>
                <option value="delta">{isAr ? 'الفرز: الترند' : 'Sort: Trending'}</option>
              </select>
            </div>
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-purple-300/20 text-xs text-purple-900/65 dark:text-purple-200/75">
                <th className="py-2.5 text-start">#</th>
                <th className="py-2.5 text-start">{isAr ? 'الستريمر' : 'Streamer'}</th>
                <th className="py-2.5 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                <th className="py-2.5 text-start hidden sm:table-cell">{isAr ? 'الفئة' : 'Category'}</th>
                <th className="py-2.5 text-end">{t.viewers}</th>
                <th className="py-2.5 text-end hidden md:table-cell">{isAr ? 'المتابعون' : 'Followers'}</th>
                <th className="py-2.5 text-end" />
              </tr>
            </thead>
            <tbody>
              {filteredDirectory.map((ch, i) => (
                <tr
                  key={ch.slug}
                  className="border-b border-purple-300/10 hover:bg-purple-500/10 transition-colors"
                >
                  <td className="py-3 font-tabular text-xs font-bold opacity-75">{i + 1}</td>
                  <td className="py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {ch.avatarUrl ? (
                        <img
                          src={ch.avatarUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-purple-700/30 flex items-center justify-center text-[10px] font-bold shrink-0">
                          {ch.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-xs sm:text-sm flex items-center gap-1 truncate">
                          <span className="truncate">{ch.displayName}</span>
                          {ch.verified && <CheckIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </div>
                        <div className="text-[11px] opacity-65 truncate">
                          {ch.characterName || `@${ch.username}`}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 text-xs">
                    {ch.isLive ? (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {t.liveBadge}
                      </span>
                    ) : (
                      <span className="opacity-65">{t.offlineBadge}</span>
                    )}
                  </td>
                  <td className="py-3 text-xs text-purple-900/70 dark:text-purple-200/75 hidden sm:table-cell">
                    {isAr ? ch.categoryAr : ch.category}
                  </td>
                  <td className="py-3 text-end font-tabular font-bold text-xs sm:text-sm">
                    {ch.isLive ? ch.viewersCount.toLocaleString() : '—'}
                  </td>
                  <td className="py-3 text-end font-tabular text-xs opacity-80 hidden md:table-cell">
                    {ch.followersCount ? ch.followersCount.toLocaleString() : '—'}
                  </td>
                  <td className="py-3 text-end">
                    <div className="inline-flex items-center gap-1.5">
                      {onOpenProfile && (
                        <button
                          type="button"
                          onClick={() => onOpenProfile(ch)}
                          aria-label={isAr ? 'ملف القناة' : 'Profile'}
                          className="p-2 rounded-xl rf-surface-soft hover:border-purple-400/60 transition-colors"
                        >
                          <UserIcon className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onWatch(ch)}
                        className="p-2 rounded-xl bg-purple-500/15 hover:bg-[#7C3AED] hover:text-white transition-colors"
                        aria-label={t.watchNow}
                      >
                        <PlayIcon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* التبويب 4: إحصائيات المشاهد الشخصية الحقيقية */}
      {activeTab === 'personal' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-3xl rf-surface rf-glass p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                <ClockIcon className="w-4 h-4 text-[#A855F7]" />
                <span>{t.statWatchHours}</span>
              </div>
              <div className="font-tabular text-3xl font-extrabold text-[#6D28D9] dark:text-white">
                {personalStats.watchHours}h
              </div>
              <div className="text-xs text-purple-900/65 dark:text-purple-200/70 font-tabular">
                {personalStats.watchMinutes} {isAr ? 'دقيقة مشاهدة فعلية' : 'minutes watched'}
              </div>
            </div>

            <div className="rounded-3xl rf-surface rf-glass p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                <PlayIcon className="w-4 h-4 text-sky-400" />
                <span>{t.statChannelsWatched}</span>
              </div>
              <div className="font-tabular text-3xl font-extrabold">{personalStats.uniqueCount}</div>
              <div className="text-xs text-purple-900/65 dark:text-purple-200/70 font-tabular">
                {history.length} {isAr ? 'جلسة مشاهدة مسجلة' : 'total sessions logged'}
              </div>
            </div>

            <div className="rounded-3xl rf-surface rf-glass p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-300">
                <SparkIcon className="w-4 h-4" />
                <span>{isAr ? 'مفضلون يبثون الآن' : 'Favorites Live Now'}</span>
              </div>
              <div className="font-tabular text-3xl font-extrabold text-emerald-600 dark:text-emerald-300">
                {personalStats.liveFavCount}
              </div>
              <div className="text-xs text-purple-900/65 dark:text-purple-200/70 font-tabular">
                {personalStats.offlineFavCount} {isAr ? 'أوفلاين حالياً' : 'currently offline'}
              </div>
            </div>

            <div className="rounded-3xl rf-surface rf-glass p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                <HeartIcon className="w-4 h-4 text-pink-400" filled />
                <span>{t.statStreamersAdded}</span>
              </div>
              <div className="font-tabular text-3xl font-extrabold">{favorites.length}</div>
              <div className="text-xs text-purple-900/65 dark:text-purple-200/70">
                {isAr ? 'ستريمرز في قائمتك' : 'saved in your roster'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 rounded-3xl rf-surface rf-glass p-6 space-y-4">
              <div>
                <h2 className="font-display-rf text-lg font-extrabold">
                  {isAr ? 'أكثر القنوات التي شاهدتها' : 'Your Most Watched Channels'}
                </h2>
                <p className="text-xs text-purple-900/65 dark:text-purple-200/75">
                  {isAr ? 'مرتبة حسب عدد مرات فتح البث' : 'Sorted by your viewing sessions'}
                </p>
              </div>
              {personalStats.topWatched.length === 0 ? (
                <p className="text-sm text-purple-900/65 dark:text-purple-200/70 py-8 text-center">
                  {isAr
                    ? 'لم تسجّل مشاهدات بعد — افتح أي بث لتظهر إحصائياتك الشخصية هنا.'
                    : 'No personal watch sessions recorded yet — open any stream to populate your stats.'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {personalStats.topWatched.map((item, idx) => (
                    <div
                      key={item.slug}
                      className="flex items-center justify-between p-3.5 rounded-2xl rf-surface-soft"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-tabular text-sm font-extrabold text-[#7C3AED] dark:text-[#C084FC]">
                          0{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">{item.name}</div>
                          <div className="text-xs text-purple-900/65 dark:text-purple-200/70 truncate">
                            {item.category} · {item.visits} {isAr ? 'مرات مشاهدة' : 'sessions'}
                          </div>
                        </div>
                      </div>
                      {onWatchSlug && (
                        <button
                          type="button"
                          onClick={() => onWatchSlug(item.slug)}
                          className="min-h-[34px] px-3.5 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 shrink-0"
                        >
                          <PlayIcon className="w-3.5 h-3.5" />
                          <span>{t.watchNow}</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-5 rounded-3xl rf-surface rf-glass p-6 space-y-5">
              <div>
                <h2 className="font-display-rf text-lg font-extrabold">
                  {isAr ? 'اهتماماتك حسب الفئة' : 'Your Genre Mix'}
                </h2>
                <p className="text-xs text-purple-900/65 dark:text-purple-200/75">
                  {isAr ? 'النسبة من إجمالي جلسات المشاهدة' : 'Share across your recorded sessions'}
                </p>
              </div>

              {personalStats.topCategories.length === 0 ? (
                <p className="text-xs text-purple-900/65 dark:text-purple-200/70 py-6">
                  {isAr
                    ? 'شاهد بعض القنوات لبناء خريطة اهتماماتك.'
                    : 'Watch a few streams to analyze your favorite categories.'}
                </p>
              ) : (
                <div className="space-y-3.5">
                  {personalStats.topCategories.map(([cat, count], idx) => {
                    const pct = Math.round((count / Math.max(1, history.length)) * 100);
                    return (
                      <div key={cat} className="space-y-1.5">
                        <div className="flex justify-between text-xs font-bold">
                          <span className="truncate">{cat}</span>
                          <span className="font-tabular">
                            {count} {isAr ? 'جلسة' : 'sessions'} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-purple-950/15 dark:bg-purple-950/60 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(8, pct)}%`,
                              backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length],
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
      {reportModalOpen && latestReport && (
        <div
          className="fixed inset-0 z-50 bg-black/80 rf-glass flex items-center justify-center p-4"
          onClick={() => setReportModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl rounded-3xl rf-surface border border-purple-400/35 p-4 sm:p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display-rf text-base sm:text-lg font-extrabold">
                  {isAr ? 'تقرير RESPECT LIVE اليومي · آخر 24 ساعة' : 'RESPECT LIVE · 24h Daily Report'}
                </h3>
                <p className="text-xs opacity-75 font-tabular">{latestReport.date}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingReport}
                  onClick={async () => {
                    setDownloadingReport(true);
                    await downloadDailyReportPng(latestReport, lang);
                    setDownloadingReport(false);
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                >
                  <DownloadIcon className="w-4 h-4" />
                  <span>{downloadingReport ? '...' : t.downloadCard}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  aria-label={t.close}
                  className="min-h-[40px] min-w-[40px] rounded-xl rf-surface-soft flex items-center justify-center hover:bg-purple-500/15"
                >
                  <CloseIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
            {reportCardDataUrl && (
              <img
                src={reportCardDataUrl}
                alt={isAr ? 'تقرير RESPECT LIVE اليومي' : 'RESPECT LIVE 24h Report'}
                className="w-full h-auto rounded-2xl border border-purple-400/25"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
