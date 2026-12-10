import React, { useMemo, useState } from 'react';
import {
  FavoriteStreamer,
  KickStreamItem,
  Language,
  StatsSnapshot,
  WatchHistoryEntry,
} from '../types';
import { TRANSLATIONS } from '../i18n/translations';
import {
  ClockIcon,
  HeartIcon,
  PlayIcon,
  SearchIcon,
  ShareIcon,
  SparkIcon,
  StatsIcon,
} from './icons/CustomIcons';

interface StatsViewProps {
  streams: KickStreamItem[];
  snapshots: StatsSnapshot[];
  favorites?: FavoriteStreamer[];
  history?: WatchHistoryEntry[];
  watchMinutes?: number;
  lang: Language;
  canCaptureSnapshot: boolean;
  onCaptureSnapshot: () => Promise<void>;
  onWatch: (channel: KickStreamItem) => void;
  onWatchSlug?: (slug: string) => void;
}

type SnapshotRange = 'recent' | 'day' | 'all';
type StatsTab = 'live' | 'personal';
type LeaderboardSort = 'viewers' | 'trending';

const CHART_PALETTE = ['#A855F7', '#38BDF8', '#F59E0B', '#10B981', '#EC4899'];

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

export const StatsView: React.FC<StatsViewProps> = ({
  streams,
  snapshots,
  favorites = [],
  history = [],
  watchMinutes = 0,
  lang,
  canCaptureSnapshot,
  onCaptureSnapshot,
  onWatch,
  onWatchSlug,
}) => {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  const [activeTab, setActiveTab] = useState<StatsTab>('live');
  const [snapshotRange, setSnapshotRange] = useState<SnapshotRange>('day');
  const [chartType, setChartType] = useState<'line' | 'bar'>('line');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [boardFilter, setBoardFilter] = useState<'all' | 'ar'>('all');
  const [boardSort, setBoardSort] = useState<LeaderboardSort>('viewers');
  const [boardSearch, setBoardSearch] = useState('');

  const liveStreams = useMemo(() => streams.filter((s) => s.isLive), [streams]);

  const totalViewers = useMemo(
    () => liveStreams.reduce((acc, s) => acc + s.viewersCount, 0),
    [liveStreams]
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
    const sorted = [...liveStreams].sort((a, b) => b.viewersCount - a.viewersCount).slice(0, 8);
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

  const filteredLeaderboard = useMemo(() => {
    let list = [...liveStreams];
    if (boardFilter === 'ar') {
      list = list.filter((s) => s.language.toLowerCase() === 'ar');
    }
    if (boardSearch.trim()) {
      const q = boardSearch.trim().toLowerCase();
      list = list.filter(
        (s) =>
          s.displayName.toLowerCase().includes(q) ||
          s.username.toLowerCase().includes(q) ||
          (s.characterName && s.characterName.toLowerCase().includes(q)) ||
          s.category.toLowerCase().includes(q)
      );
    }
    if (boardSort === 'trending') {
      list.sort((a, b) => {
        if (b.viewerDelta1h !== a.viewerDelta1h) return b.viewerDelta1h - a.viewerDelta1h;
        return b.viewersCount - a.viewersCount;
      });
    } else {
      list.sort((a, b) => b.viewersCount - a.viewersCount);
    }
    return list;
  }, [liveStreams, boardFilter, boardSearch, boardSort]);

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
  }, [streams, favorites, history, watchMinutes]);

  const hasHistoricalSeries = snapshots.length >= 2;

  const snapshotSeries = useMemo(() => {
    if (!hasHistoricalSeries) return [];
    const sliceCount = snapshotRange === 'recent' ? 6 : snapshotRange === 'day' ? 12 : 24;
    return snapshots.slice(-sliceCount).map((snap) => ({
      label: snap.hourKey.length >= 13 ? `${snap.hourKey.slice(11, 13)}:00` : snap.hourKey,
      dateLabel: snap.hourKey.slice(5, 10),
      value: snap.totalViewers,
      channels: snap.activeChannels,
      topSlug: snap.topChannelSlug || '—',
    }));
  }, [snapshots, snapshotRange, hasHistoricalSeries]);

  const seriesSummary = useMemo(() => {
    if (snapshotSeries.length === 0) {
      return { peak: 0, avg: 0, latest: 0 };
    }
    const vals = snapshotSeries.map((s) => s.value);
    const peak = Math.max(...vals);
    const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    const latest = vals[vals.length - 1] || 0;
    return { peak, avg, latest };
  }, [snapshotSeries]);

  // حساب إحداثيات المنحنى التاريخي مع مقياس Y واضح بدءاً من الصفر أو أقل قيمة مضبوطة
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
    const x = padLeft + (i / Math.max(1, snapshotSeries.length - 1)) * plotW;
    const y = padTop + plotH - (pt.value / Math.max(1, yCeiling)) * plotH;
    return { ...pt, x, y };
  });

  const smoothLinePath = buildSmoothBezierPath(coords);
  const smoothAreaPath =
    coords.length > 0
      ? `${smoothLinePath} L ${coords[coords.length - 1].x} ${padTop + plotH} L ${coords[0].x} ${padTop + plotH} Z`
      : '';

  // توزيع الفئات في مخطط الدونات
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
    grad.addColorStop(0, '#1B093B');
    grad.addColorStop(0.55, '#35166E');
    grad.addColorStop(1, '#1E0A42');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 680);

    ctx.strokeStyle = 'rgba(192, 132, 252, 0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, 1128, 608);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px Cairo, sans-serif';
    ctx.fillText('RESPECT FANS — Live Kick Analytics', 72, 98);

    ctx.fillStyle = '#E9D5FF';
    ctx.font = '600 20px Cairo, sans-serif';
    ctx.fillText(
      `Viewers: ${totalViewers.toLocaleString()}   |   Channels: ${liveStreams.length}   |   Top: ${topChannel?.displayName || '-'}`,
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

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(chartX, y + 30, barMaxW, 18);

      const barGrad = ctx.createLinearGradient(chartX, 0, chartX + barMaxW, 0);
      barGrad.addColorStop(0, '#7C3AED');
      barGrad.addColorStop(1, '#C084FC');
      ctx.fillStyle = barGrad;
      ctx.fillRect(chartX, y + 30, (ch.barPct / 100) * barMaxW, 18);

      ctx.fillStyle = '#FDE68A';
      ctx.font = 'bold 18px monospace';
      ctx.fillText(`${ch.viewersCount.toLocaleString()} (${ch.sharePct}%)`, chartX + barMaxW + 24, y + 45);
    });

    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'respect-fans-analytics.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ title: 'RESPECT FANS Analytics', files: [file] });
          return;
        } catch {
          // التنزيل المباشر
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'respect-fans-analytics.png';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };

  const handleExportCsv = () => {
    const header = 'Rank,Slug,DisplayName,Category,Language,Viewers,Delta1h';
    const rows = filteredLeaderboard.map((ch, idx) =>
      [
        idx + 1,
        ch.slug,
        `"${ch.displayName.replace(/"/g, '""')}"`,
        `"${ch.category.replace(/"/g, '""')}"`,
        ch.language,
        ch.viewersCount,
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

  return (
    <div className="space-y-6 rf-enter">
      {/* الترويسة والتحكم */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <StatsIcon className="w-7 h-7 text-[#7C3AED] dark:text-[#C084FC]" />
            <h1 className="font-display-rf text-2xl sm:text-3xl font-extrabold">{t.statsTitle}</h1>
          </div>
          <p className="text-xs sm:text-sm text-purple-900/70 dark:text-purple-200/75">
            {isAr
              ? 'قراءة حية ومباشرة لحركة المشاهدات والقنوات والفئات المتصدرة على Kick.com مع إحصائياتك الشخصية.'
              : 'Crystal-clear real-time breakdown of Kick.com viewers, channels, categories, and your personal watch insights.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-2xl rf-surface-soft">
            <button
              onClick={() => setActiveTab('live')}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'live'
                  ? 'rf-btn-primary'
                  : 'text-purple-900/75 dark:text-purple-100/80 hover:bg-purple-500/15'
              }`}
            >
              {isAr ? 'تحليلات البث الحي' : 'Live Kick Analytics'}
            </button>
            <button
              onClick={() => setActiveTab('personal')}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'personal'
                  ? 'rf-btn-primary'
                  : 'text-purple-900/75 dark:text-purple-100/80 hover:bg-purple-500/15'
              }`}
            >
              {isAr ? 'إحصائياتي الشخصية' : 'My Watch Insights'}
            </button>
          </div>

          {canCaptureSnapshot && activeTab === 'live' && (
            <button
              onClick={async () => {
                setCapturing(true);
                await onCaptureSnapshot();
                setCapturing(false);
              }}
              disabled={capturing || liveStreams.length === 0}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-purple-400/35 bg-purple-500/10 hover:bg-purple-500/20 text-xs font-bold disabled:opacity-50 transition-colors"
            >
              {capturing ? '...' : t.captureSnapshot}
            </button>
          )}

          {activeTab === 'live' && filteredLeaderboard.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] px-3.5 py-2 rounded-xl rf-surface-soft hover:border-purple-400/50 text-xs font-bold"
            >
              CSV
            </button>
          )}

          <button
            onClick={handleShareAsImage}
            className="min-h-[40px] px-4 py-2 rounded-xl rf-btn-primary text-xs font-bold flex items-center gap-2"
          >
            <ShareIcon className="w-4 h-4" />
            <span>{t.shareStatsImage}</span>
          </button>
        </div>
      </div>

      {activeTab === 'live' ? (
        <>
          {/* 4 مؤشرات أداء واضحة بمعلومة واحدة دقيقة لكل بطاقة */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-3xl rf-surface rf-glass p-5 space-y-2">
              <div className="text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                {t.totalViewersKpi}
              </div>
              <div className="font-tabular text-3xl font-extrabold text-[#6D28D9] dark:text-white">
                {totalViewers.toLocaleString()}
              </div>
              <div className="text-xs text-purple-900/65 dark:text-purple-200/70">
                {isAr
                  ? `متوسط ${avgViewers.toLocaleString()} مشاهد في كل قناة`
                  : `Average ${avgViewers.toLocaleString()} viewers per stream`}
              </div>
            </div>

            <div className="rounded-3xl rf-surface rf-glass p-5 space-y-2">
              <div className="text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                {t.activeStreamersKpi}
              </div>
              <div className="font-tabular text-3xl font-extrabold">{liveStreams.length}</div>
              <div className="text-xs text-purple-900/65 dark:text-purple-200/70">
                {isAr
                  ? `${arabicCount} بث عربي · ${Math.max(0, liveStreams.length - arabicCount)} بث عالمي`
                  : `${arabicCount} Arabic · ${Math.max(0, liveStreams.length - arabicCount)} Global`}
              </div>
            </div>

            <button
              type="button"
              onClick={() => topChannel && onWatch(topChannel)}
              disabled={!topChannel}
              className="text-start rounded-3xl rf-surface rf-glass p-5 space-y-2 hover:border-purple-400/60 transition-all disabled:cursor-default group"
            >
              <div className="text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                {t.topChannelKpi}
              </div>
              <div className="font-display-rf text-2xl font-extrabold truncate text-[#6D28D9] dark:text-[#E9D5FF] group-hover:underline">
                {topChannel?.displayName || '—'}
              </div>
              <div className="text-xs text-purple-900/65 dark:text-purple-200/70 font-tabular">
                {topChannel
                  ? `${topChannel.viewersCount.toLocaleString()} ${t.viewers} (${totalViewers > 0 ? Math.round((topChannel.viewersCount / totalViewers) * 100) : 0}%)`
                  : '—'}
              </div>
            </button>

            <div className="rounded-3xl rf-surface rf-glass p-5 space-y-2">
              <div className="text-xs font-bold text-purple-800/75 dark:text-purple-200/80">
                {isAr ? 'الفئة الأكثر جذباً الآن' : 'Hottest Category Now'}
              </div>
              <div className="font-display-rf text-2xl font-extrabold truncate text-amber-600 dark:text-amber-300">
                {topCategory?.label || '—'}
              </div>
              <div className="text-xs text-purple-900/65 dark:text-purple-200/70 font-tabular">
                {topCategory
                  ? isAr
                    ? `${topCategory.viewers.toLocaleString()} مشاهد (${topCategoryShare}% من الإجمالي)`
                    : `${topCategory.viewers.toLocaleString()} viewers (${topCategoryShare}% share)`
                  : '—'}
              </div>
            </div>
          </div>

          {/* الرسم البياني الأساسي + توزيع الفئات */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <section className="lg:col-span-8 rounded-3xl rf-surface rf-glass p-5 md:p-6 space-y-5">
              {hasHistoricalSeries ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display-rf text-lg sm:text-xl font-extrabold">
                        {isAr ? 'حركة المشاهدات عبر الساعات' : 'Viewer Trend Across Recorded Hours'}
                      </h2>
                      <p className="text-xs text-purple-900/65 dark:text-purple-200/70 mt-0.5">
                        {isAr
                          ? `يوضح إجمالي المشاهدين المسجل في ${snapshotSeries.length} لقطة زمنية حقيقية`
                          : `Exact total live viewers captured across ${snapshotSeries.length} real hourly snapshots`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
                        {(
                          [
                            ['recent', isAr ? 'آخر 6' : 'Last 6'],
                            ['day', isAr ? 'آخر 12' : 'Last 12'],
                            ['all', isAr ? 'الكل' : 'All'],
                          ] as [SnapshotRange, string][]
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            onClick={() => setSnapshotRange(key)}
                            className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                              snapshotRange === key ? 'rf-btn-primary' : 'hover:bg-purple-500/15'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1 p-1 rounded-xl rf-surface-soft">
                        <button
                          onClick={() => setChartType('line')}
                          className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-bold ${
                            chartType === 'line' ? 'rf-btn-primary' : ''
                          }`}
                        >
                          {isAr ? 'منحنى' : 'Curve'}
                        </button>
                        <button
                          onClick={() => setChartType('bar')}
                          className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-bold ${
                            chartType === 'bar' ? 'rf-btn-primary' : ''
                          }`}
                        >
                          {isAr ? 'أعمدة' : 'Bars'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* ملخص رقمي دائم الوضوح أعلى الرسم */}
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="rounded-2xl rf-surface-soft px-3.5 py-2.5">
                      <div className="text-purple-900/65 dark:text-purple-200/70">
                        {isAr ? 'أعلى ذروة مسجلة' : 'Recorded Peak'}
                      </div>
                      <div className="font-tabular text-base font-extrabold text-[#6D28D9] dark:text-[#E9D5FF] mt-0.5">
                        {seriesSummary.peak.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-2xl rf-surface-soft px-3.5 py-2.5">
                      <div className="text-purple-900/65 dark:text-purple-200/70">
                        {isAr ? 'المتوسط العام' : 'Period Average'}
                      </div>
                      <div className="font-tabular text-base font-extrabold mt-0.5">
                        {seriesSummary.avg.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-2xl rf-surface-soft px-3.5 py-2.5">
                      <div className="text-purple-900/65 dark:text-purple-200/70">
                        {isAr ? 'آخر قراءة' : 'Latest Snapshot'}
                      </div>
                      <div className="font-tabular text-base font-extrabold text-amber-600 dark:text-amber-300 mt-0.5">
                        {seriesSummary.latest.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* رسم SVG مع محاور رقمية واضحة على المحور الرأسي */}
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
                          <path d={smoothAreaPath} fill="url(#areaFillRoyal)" />
                          <path
                            d={smoothLinePath}
                            fill="none"
                            stroke="#C084FC"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                          />
                          {coords.map((pt, i) => (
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
                                r={hoverIdx === i ? 7.5 : 5}
                                fill={hoverIdx === i ? '#F59E0B' : '#FFFFFF'}
                                stroke="#7C3AED"
                                strokeWidth="2.5"
                              />
                              <text
                                x={pt.x}
                                y={svgH - 8}
                                textAnchor="middle"
                                className="fill-current opacity-75 text-[11px] font-tabular"
                              >
                                {pt.label}
                              </text>
                            </g>
                          ))}
                        </>
                      ) : (
                        coords.map((pt, i) => {
                          const barW = Math.min(46, plotW / Math.max(2, coords.length) - 16);
                          const barH = Math.max(8, padTop + plotH - pt.y);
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
                                rx={8}
                                fill={hoverIdx === i ? '#F59E0B' : '#9333EA'}
                                fillOpacity="0.92"
                              />
                              <text
                                x={pt.x}
                                y={svgH - 8}
                                textAnchor="middle"
                                className="fill-current opacity-75 text-[11px] font-tabular"
                              >
                                {pt.label}
                              </text>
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
                          {coords[hoverIdx].value.toLocaleString()} {t.viewers}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-300">
                          {isAr ? 'المتصدر:' : 'Top:'} {coords[hoverIdx].topSlug}
                        </span>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* مقارنة حية فورية لأعلى 8 قنوات عند عدم توفر لقطتين تاريخيتين بعد — واضحة 100% دون أي أرقام تخمينية */
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display-rf text-lg sm:text-xl font-extrabold">
                        {isAr ? 'مقارنة أعلى 8 قنوات مشاهدة الآن' : 'Top 8 Live Channels by Viewers'}
                      </h2>
                      <p className="text-xs text-purple-900/65 dark:text-purple-200/75 mt-0.5">
                        {isAr
                          ? 'أرقام حقيقية فورية توضح حجم جمهور كل قناة ونسبتها من إجمالي المشاهدات الحية.'
                          : 'Real-time comparison showing exact live audience and viewer share for the top 8 streams.'}
                      </p>
                    </div>
                  </div>

                  {topChannelsBarData.length === 0 ? (
                    <p className="text-xs text-purple-900/65 dark:text-purple-200/70 py-10 text-center">
                      {isAr ? 'جاري تحميل بيانات القنوات الحية...' : 'Loading live channel metrics...'}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {topChannelsBarData.map((ch) => (
                        <button
                          key={ch.slug}
                          type="button"
                          onClick={() => onWatch(ch)}
                          className="w-full text-start rounded-2xl rf-surface-soft p-3 hover:border-purple-400/50 transition-all group space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="font-tabular font-extrabold text-[#7C3AED] dark:text-[#C084FC] w-6 shrink-0">
                                0{ch.rank}
                              </span>
                              <span className="font-bold text-sm truncate group-hover:text-[#7C3AED] dark:group-hover:text-[#E9D5FF]">
                                {ch.displayName}
                              </span>
                              <span className="text-[11px] text-purple-900/60 dark:text-purple-200/65 truncate hidden sm:inline">
                                · {isAr ? ch.categoryAr : ch.category}
                              </span>
                            </div>
                            <div className="font-tabular font-bold shrink-0 flex items-center gap-2">
                              <span>{ch.viewersCount.toLocaleString()}</span>
                              <span className="text-[11px] text-amber-600 dark:text-amber-300">
                                ({ch.sharePct}%)
                              </span>
                            </div>
                          </div>
                          <div className="h-2.5 rounded-full bg-purple-950/15 dark:bg-purple-950/60 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#F59E0B] transition-all duration-300"
                              style={{ width: `${ch.barPct}%` }}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="rounded-2xl border border-purple-400/25 bg-purple-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="text-purple-900/80 dark:text-purple-100/85">
                      {isAr
                        ? `ملاحظة: لتفعيل منحنى التاريخ الزمني، يجب حفظ لقطتين على الأقل (المتوفر حالياً: ${snapshots.length}).`
                        : `Note: Save at least 2 hourly snapshots to unlock the historical timeline chart (currently ${snapshots.length}).`}
                    </span>
                    {canCaptureSnapshot && (
                      <button
                        type="button"
                        onClick={async () => {
                          setCapturing(true);
                          await onCaptureSnapshot();
                          setCapturing(false);
                        }}
                        disabled={capturing}
                        className="px-3 py-1.5 rounded-xl rf-btn-primary font-bold shrink-0"
                      >
                        {capturing ? '...' : t.captureSnapshot}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* توزيع اللغات الحية واضح ومباشر */}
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

            {/* توزيع الفئات الحية بنسب وأرقام ظاهرة بوضوح */}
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

          {/* القنوات الأعلى نشاطاً + الجدول التفصيلي القابل للبحث والفرز */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-5 rounded-3xl rf-surface rf-glass p-5 space-y-4">
              <div>
                <h2 className="font-display-rf text-lg font-extrabold">{t.trendingHour}</h2>
                <p className="text-xs text-purple-900/65 dark:text-purple-200/75">
                  {isAr
                    ? 'أبرز القنوات نشاطاً ونمواً في المشاهدات — اضغط لفتح البث مباشرة'
                    : 'Fastest-rising and most active streams right now — click to watch'}
                </p>
              </div>
              <div className="space-y-2.5">
                {trendingChannels.map((ch, idx) => (
                  <button
                    key={ch.slug}
                    type="button"
                    onClick={() => onWatch(ch)}
                    className="w-full flex items-center justify-between p-3 rounded-2xl rf-surface-soft hover:border-purple-400/50 transition-all text-start"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-tabular text-sm font-extrabold text-[#7C3AED] dark:text-[#C084FC]">
                        0{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{ch.displayName}</div>
                        <div className="text-xs text-purple-900/65 dark:text-purple-200/70 truncate">
                          {isAr ? ch.categoryAr : ch.category}
                        </div>
                      </div>
                    </div>
                    <span className="font-tabular text-xs font-bold text-emerald-600 dark:text-emerald-300 shrink-0">
                      {ch.viewerDelta1h > 0
                        ? `+${ch.viewerDelta1h.toLocaleString()} / 1h`
                        : `${ch.viewersCount.toLocaleString()} ${t.viewers}`}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="lg:col-span-7 rounded-3xl rf-surface rf-glass p-5 space-y-4 overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display-rf text-lg font-extrabold">{t.topChannelsTable}</h2>
                  <p className="text-xs text-purple-900/65 dark:text-purple-200/75">
                    {isAr
                      ? `عرض ${Math.min(15, filteredLeaderboard.length)} من أصل ${filteredLeaderboard.length} قناة`
                      : `Showing ${Math.min(15, filteredLeaderboard.length)} of ${filteredLeaderboard.length} channels`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-xl rf-surface-soft px-2.5">
                    <SearchIcon className="w-3.5 h-3.5 text-purple-500" />
                    <input
                      type="text"
                      value={boardSearch}
                      onChange={(e) => setBoardSearch(e.target.value)}
                      placeholder={isAr ? 'ابحث باسم القناة...' : 'Filter channels...'}
                      className="w-28 sm:w-36 py-1.5 px-2 bg-transparent text-xs focus:outline-none"
                    />
                  </div>
                  <button
                    onClick={() => setBoardFilter((f) => (f === 'all' ? 'ar' : 'all'))}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold transition-colors ${
                      boardFilter === 'ar'
                        ? 'rf-btn-primary'
                        : 'rf-surface-soft hover:bg-purple-500/15'
                    }`}
                  >
                    {boardFilter === 'ar' ? (isAr ? 'عربي فقط' : 'Arabic Only') : (isAr ? 'كل اللغات' : 'All')}
                  </button>
                  <button
                    onClick={() => setBoardSort((s) => (s === 'viewers' ? 'trending' : 'viewers'))}
                    className="min-h-[34px] px-3 rounded-xl rf-surface-soft text-xs font-bold hover:bg-purple-500/15 transition-colors"
                  >
                    {boardSort === 'viewers' ? t.sortViewers : (isAr ? 'الترند' : 'Trending')}
                  </button>
                </div>
              </div>

              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-purple-300/20 text-xs text-purple-900/65 dark:text-purple-200/75">
                    <th className="py-2.5 text-start">#</th>
                    <th className="py-2.5 text-start">{isAr ? 'القناة' : 'Channel'}</th>
                    <th className="py-2.5 text-start">{isAr ? 'الفئة' : 'Category'}</th>
                    <th className="py-2.5 text-end">{t.viewers}</th>
                    <th className="py-2.5 text-end">{isAr ? 'الحصة' : 'Share'}</th>
                    <th className="py-2.5 text-end" />
                  </tr>
                </thead>
                <tbody>
                  {filteredLeaderboard.slice(0, 15).map((ch, i) => {
                    const share =
                      totalViewers > 0 ? ((ch.viewersCount / totalViewers) * 100).toFixed(1) : '0.0';
                    return (
                      <tr
                        key={ch.slug}
                        className="border-b border-purple-300/10 hover:bg-purple-500/10 transition-colors"
                      >
                        <td className="py-3 font-tabular text-xs font-bold opacity-75">{i + 1}</td>
                        <td className="py-3 font-bold">
                          {ch.displayName}
                          <span className="ms-2 text-[10px] uppercase opacity-60">{ch.language}</span>
                        </td>
                        <td className="py-3 text-xs text-purple-900/70 dark:text-purple-200/75">
                          {isAr ? ch.categoryAr : ch.category}
                        </td>
                        <td className="py-3 text-end font-tabular font-bold">
                          {ch.viewersCount.toLocaleString()}
                        </td>
                        <td className="py-3 text-end font-tabular text-xs text-amber-600 dark:text-amber-300">
                          {share}%
                        </td>
                        <td className="py-3 text-end">
                          <button
                            onClick={() => onWatch(ch)}
                            className="p-2 rounded-xl bg-purple-500/15 hover:bg-[#7C3AED] hover:text-white transition-colors"
                            aria-label={t.watchNow}
                          >
                            <PlayIcon className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          </div>
        </>
      ) : (
        /* تبويب الإحصائيات الشخصية الحقيقية */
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
    </div>
  );
};
