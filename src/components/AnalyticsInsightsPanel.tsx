import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Download, Flame, HelpCircle, Trophy, Users } from 'lucide-react';
import { collection, getCountFromServer } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { KickStreamItem, Language } from '../types';

interface WeeklyComparisonReport {
  currentWeekLabel: string;
  previousWeekLabel: string;
  currentPeak: number;
  previousPeak: number;
  peakDeltaPct: number;
  currentAvg: number;
  previousAvg: number;
  avgDeltaPct: number;
  currentHours: number;
  previousHours: number;
  hoursDeltaPct: number;
  currentSamples: number;
  previousSamples: number;
}

interface PeakHeatmapCell {
  dayIndex: number;
  hour: number;
  avgViewers: number;
  peakViewers: number;
  samples: number;
}

interface StrongestMomentRecord {
  hourKey: string;
  dateLabel: string;
  jumpViewers: number;
  fromViewers: number;
  toViewers: number;
  topChannelSlug: string;
  topChannelName: string;
}

interface StreamerAllTimeRecord {
  slug: string;
  displayName: string;
  peakViewers: number;
  peakDate: string;
  totalLiveHours: number;
  avgViewers: number;
  retentionPct: number;
  consistencyDays: number;
  growthScore: number;
}

interface InsightsPayload {
  ok: boolean;
  generatedAt: string;
  allTimeRecord: {
    peakViewers: number;
    peakDate: string;
    topChannelSlug: string;
    topChannelName: string;
    totalTrackedDays: number;
    totalTrackedHours: number;
    totalSamples: number;
  };
  weeklyComparison: WeeklyComparisonReport;
  heatmap: PeakHeatmapCell[];
  strongestMoment: StrongestMomentRecord | null;
  avgRetentionPct: number;
  streamerRecords: StreamerAllTimeRecord[];
}

interface AnalyticsInsightsPanelProps {
  streams: KickStreamItem[];
  lang: Language;
  isAdmin?: boolean;
  onWatchSlug?: (slug: string) => void;
  onOpenCompare?: () => void;
}

const DAY_LABELS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function readPlayerUsage(): { liveMin: number; dvrMin: number; vodMin: number } {
  try {
    const raw = localStorage.getItem('rf_player_usage_v1');
    if (!raw) return { liveMin: 0, dvrMin: 0, vodMin: 0 };
    const parsed = JSON.parse(raw) as Partial<{ liveMin: number; dvrMin: number; vodMin: number }>;
    return {
      liveMin: Math.max(0, Number(parsed.liveMin || 0)),
      dvrMin: Math.max(0, Number(parsed.dvrMin || 0)),
      vodMin: Math.max(0, Number(parsed.vodMin || 0)),
    };
  } catch {
    return { liveMin: 0, dvrMin: 0, vodMin: 0 };
  }
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const AnalyticsInsightsPanel: React.FC<AnalyticsInsightsPanelProps> = ({
  streams,
  lang,
  isAdmin = false,
  onWatchSlug,
  onOpenCompare,
}) => {
  const isAr = lang === 'ar';
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'peakViewers' | 'totalLiveHours' | 'growthScore' | 'retentionPct'>('peakViewers');
  const [showRetentionTip, setShowRetentionTip] = useState(false);
  const [hoverCell, setHoverCell] = useState<PeakHeatmapCell | null>(null);
  const [memberCount, setMemberCount] = useState<number | null>(null);
  const [usage, setUsage] = useState(() => readPlayerUsage());

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch('/api/stats/records', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: InsightsPayload | null) => {
        if (active && json?.ok) setData(json);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Refresh local + server-synced usage stats on mount
  useEffect(() => {
    const local = readPlayerUsage();
    setUsage(local);
    const user = auth.currentUser;
    if (!user) return;
    let active = true;
    user
      .getIdToken()
      .then((token) =>
        fetch('/api/user/progress', { headers: { Authorization: `Bearer ${token}` } })
      )
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (json: {
          progress?: { usage?: { liveSec?: number; vodSec?: number; clipSec?: number } } | null;
        } | null) => {
          const u = json?.progress?.usage;
          if (!active || !u) return;
          const merged = {
            liveMin: Math.max(local.liveMin, Math.floor((u.liveSec || 0) / 60)),
            dvrMin: Math.max(local.dvrMin, Math.floor((u.clipSec || 0) / 60)),
            vodMin: Math.max(local.vodMin, Math.floor((u.vodSec || 0) / 60)),
          };
          setUsage(merged);
          try {
            localStorage.setItem('rf_player_usage_v1', JSON.stringify(merged));
          } catch {
            // ignore
          }
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Real Firestore community member count (#50)
  useEffect(() => {
    let active = true;
    getCountFromServer(collection(db, 'usersPublic'))
      .then((snap) => {
        if (active) setMemberCount(snap.data().count);
      })
      .catch(() => {
        // silently ignore if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const liveDistribution = useMemo(() => {
    const live = streams
      .filter((s) => s.isLive && s.viewersCount > 0)
      .sort((a, b) => b.viewersCount - a.viewersCount);
    const total = live.reduce((acc, s) => acc + s.viewersCount, 0);
    return { live: live.slice(0, 10), total };
  }, [streams]);

  const sortedRecords = useMemo(() => {
    if (!data?.streamerRecords) return [];
    return [...data.streamerRecords]
      .sort((a, b) => (b[sortBy] || 0) - (a[sortBy] || 0))
      .slice(0, 20);
  }, [data, sortBy]);

  const maxHeat = useMemo(() => {
    if (!data?.heatmap) return 1;
    return Math.max(1, ...data.heatmap.map((c) => c.avgViewers));
  }, [data]);

  const isNewAllTimeRecord =
    data && data.allTimeRecord.peakViewers > 0 && liveDistribution.total > data.allTimeRecord.peakViewers;

  const totalUsageMin = usage.liveMin + usage.dvrMin + usage.vodMin;

  const handleExportJson = () => {
    if (!data) return;
    downloadBlob(
      JSON.stringify(data, null, 2),
      `respect-analytics-records-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  const handleExportCsv = () => {
    if (!data) return;
    const header = 'slug,displayName,peakViewers,peakDate,avgViewers,totalLiveHours,retentionPct,consistencyDays,growthScore';
    const rows = data.streamerRecords.map((r) =>
      [
        r.slug,
        `"${(r.displayName || '').replace(/"/g, '""')}"`,
        r.peakViewers,
        r.peakDate,
        r.avgViewers,
        r.totalLiveHours,
        r.retentionPct,
        r.consistencyDays,
        r.growthScore,
      ].join(',')
    );
    downloadBlob([header, ...rows].join('\n'), `respect-records-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
  };

  if (loading && !data) {
    return (
      <div className="rf-surface rounded-3xl p-6 space-y-3 animate-pulse">
        <div className="h-5 w-48 rounded-lg bg-white/10" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="h-24 rounded-2xl bg-white/5" />
          <div className="h-24 rounded-2xl bg-white/5" />
          <div className="h-24 rounded-2xl bg-white/5" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  const wc = data.weeklyComparison;
  const dayLabels = isAr ? DAY_LABELS_AR : DAY_LABELS_EN;

  const renderDelta = (pct: number) => {
    const up = pct >= 0;
    return (
      <span
        className={`inline-flex items-center gap-0.5 text-[11px] font-bold font-tabular ${
          up ? 'text-emerald-400' : 'text-rose-400'
        }`}
      >
        {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
        {up ? `+${pct}%` : `${pct}%`}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* #48 New All-Time Viewer Record Alert */}
      {isNewAllTimeRecord && (
        <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-r from-amber-500/20 via-[#7A00FF]/25 to-emerald-500/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-white">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="text-xs sm:text-sm font-extrabold">
              {isAr
                ? `رقم قياسي تاريخي جديد الآن! (${liveDistribution.total.toLocaleString()} مشاهد متزامن)`
                : `New All-Time Viewer Record! (${liveDistribution.total.toLocaleString()} concurrent)`}
            </div>
          </div>
          <span className="text-[11px] font-tabular text-amber-200">
            {isAr
              ? `السابق: ${data.allTimeRecord.peakViewers.toLocaleString()} (${data.allTimeRecord.peakDate})`
              : `Previous: ${data.allTimeRecord.peakViewers.toLocaleString()} (${data.allTimeRecord.peakDate})`}
          </span>
        </div>
      )}

      {/* Header + #45 CSV/JSON Export + #44 Compare Link */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#C9A8FF]" />
          <h2 className="font-display-rf text-base sm:text-lg font-extrabold text-[#170A2E] dark:text-white">
            {isAr ? 'التحليلات المتقدمة والأرقام القياسية' : 'Advanced Insights & Records'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenCompare && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="min-h-[34px] px-3 rounded-xl rf-surface-soft text-[11px] font-bold hover:border-[#8C00FF]/50 cursor-pointer"
            >
              {isAr ? 'مقارنة ستريمرين' : 'Compare 2'}
            </button>
          )}
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="min-h-[34px] px-3 rounded-xl rf-surface-soft text-[11px] font-bold inline-flex items-center gap-1.5 hover:border-[#8C00FF]/50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#2EE6A6]" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="min-h-[34px] px-3 rounded-xl rf-surface-soft text-[11px] font-bold inline-flex items-center gap-1.5 hover:border-[#8C00FF]/50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#C9A8FF]" />
                <span>JSON</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* #41 Weekly Comparison + #46 Retention + #50 Community Growth */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rf-surface rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold text-purple-800/70 dark:text-[#A9A3C2]">
            {isAr ? 'ذروة الأسبوع vs السابق' : 'Weekly Peak vs Prev'}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-tabular text-xl font-extrabold">{wc.currentPeak.toLocaleString()}</span>
            {renderDelta(wc.peakDeltaPct)}
          </div>
          <div className="text-[10px] font-tabular opacity-65">
            {isAr ? `السابق: ${wc.previousPeak.toLocaleString()}` : `Prev: ${wc.previousPeak.toLocaleString()}`}
          </div>
        </div>

        <div className="rf-surface rounded-2xl p-4 space-y-1">
          <div className="text-[11px] font-semibold text-purple-800/70 dark:text-[#A9A3C2]">
            {isAr ? 'ساعات البث (آخر 7 أيام)' : 'Stream Hours (7d)'}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-tabular text-xl font-extrabold">{wc.currentHours}h</span>
            {renderDelta(wc.hoursDeltaPct)}
          </div>
          <div className="text-[10px] font-tabular opacity-65">
            {isAr ? `متوسط المشاهدين: ${wc.currentAvg.toLocaleString()}` : `Avg viewers: ${wc.currentAvg.toLocaleString()}`}
          </div>
        </div>

        <div className="rf-surface rounded-2xl p-4 space-y-1 relative">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-purple-800/70 dark:text-[#A9A3C2]">
            <span>{isAr ? 'نسبة الاحتفاظ بالمشاهدين' : 'Viewer Retention %'}</span>
            <button
              type="button"
              onClick={() => setShowRetentionTip((v) => !v)}
              aria-label="شرح نسبة الاحتفاظ"
              className="text-[#C9A8FF] hover:text-white cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-tabular text-xl font-extrabold text-[#2EE6A6]">{data.avgRetentionPct}%</span>
            <span className="text-[10px] opacity-70">{isAr ? 'أول 20 قناة' : 'Top 20 avg'}</span>
          </div>
          {showRetentionTip && (
            <p className="text-[10px] text-[#C9A8FF] bg-black/50 border border-[#9730FF]/35 rounded-lg p-1.5 leading-snug">
              {isAr
                ? 'نسبة بقاء متوسط المشاهدين مقارنة بأعلى ذروة وصلها البث.'
                : 'Ratio of average viewers retained relative to peak viewers.'}
            </p>
          )}
        </div>

        <div className="rf-surface rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-purple-800/70 dark:text-[#A9A3C2]">
            <Users className="w-3.5 h-3.5 text-[#C9A8FF]" />
            <span>{isAr ? 'نمو أعضاء المجتمع' : 'Community Members'}</span>
          </div>
          <div className="font-tabular text-xl font-extrabold">
            {memberCount !== null ? memberCount.toLocaleString() : '—'}
          </div>
          <div className="text-[10px] font-tabular opacity-65">
            {isAr
              ? `${data.allTimeRecord.totalTrackedDays} يوم موثق · ${data.allTimeRecord.totalTrackedHours} س`
              : `${data.allTimeRecord.totalTrackedDays}d tracked · ${data.allTimeRecord.totalTrackedHours}h`}
          </div>
        </div>
      </div>

      {/* #47 Strongest Moment + #49 Local Player Usage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {data.strongestMoment && (
          <div className="rf-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                <Flame className="w-3.5 h-3.5" />
                <span>{isAr ? 'أقوى لحظة هذا الأسبوع' : 'Strongest Moment This Week'}</span>
              </div>
              <div className="text-sm font-extrabold font-tabular">
                +{data.strongestMoment.jumpViewers.toLocaleString()}{' '}
                {isAr ? 'مشاهد في ساعة واحدة' : 'viewers jump in 1h'}
              </div>
              <div className="text-[11px] opacity-75 truncate font-tabular">
                {data.strongestMoment.topChannelName || 'Respect'} · {data.strongestMoment.dateLabel} (
                {data.strongestMoment.fromViewers.toLocaleString()} → {data.strongestMoment.toViewers.toLocaleString()})
              </div>
            </div>
            {data.strongestMoment.topChannelSlug && onWatchSlug && (
              <button
                type="button"
                onClick={() => onWatchSlug(data.strongestMoment!.topChannelSlug)}
                className="min-h-[36px] px-3.5 rounded-xl rf-btn-primary text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                {isAr ? 'فتح القناة' : 'Open Channel'}
              </button>
            )}
          </div>
        )}

        <div className="rf-surface rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span>{isAr ? 'استخدامك للمشغل (محلياً على جهازك)' : 'Your Player Usage (Local)'}</span>
            <span className="font-tabular opacity-75">{totalUsageMin} {isAr ? 'دقيقة' : 'min'}</span>
          </div>
          <div className="space-y-2">
            {[
              { label: isAr ? 'بث مباشر' : 'Live', val: usage.liveMin, color: 'bg-[#2EE6A6]' },
              { label: isAr ? 'ترجيع DVR' : 'DVR Rewind', val: usage.dvrMin, color: 'bg-[#8C00FF]' },
              { label: isAr ? 'مقاطع وإعادات' : 'VOD / Clips', val: usage.vodMin, color: 'bg-amber-400' },
            ].map((row) => {
              const pct = totalUsageMin > 0 ? Math.round((row.val / totalUsageMin) * 100) : 0;
              return (
                <div key={row.label} className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span>{row.label}</span>
                    <span className="font-tabular font-semibold">{row.val} {isAr ? 'د' : 'm'} ({pct}%)</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div style={{ width: `${pct}%` }} className={`h-full rounded-full ${row.color}`} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* #51 Live Viewer Distribution */}
      {liveDistribution.live.length > 0 && (
        <div className="rf-surface rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-extrabold">
            <span>{isAr ? 'توزيع المشاهدين المباشر الآن' : 'Live Viewer Distribution Now'}</span>
            <span className="font-tabular text-[#2EE6A6]">
              {liveDistribution.total.toLocaleString()} {isAr ? 'مشاهد' : 'viewers'}
            </span>
          </div>
          <div className="space-y-2">
            {liveDistribution.live.map((ch) => {
              const pct = Math.max(2, Math.round((ch.viewersCount / Math.max(1, liveDistribution.total)) * 100));
              return (
                <div key={ch.slug} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onWatchSlug?.(ch.slug)}
                      className="font-bold hover:text-[#C9A8FF] truncate cursor-pointer"
                    >
                      {ch.displayName}
                    </button>
                    <span className="font-tabular text-[11px] shrink-0">
                      {ch.viewersCount.toLocaleString()} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-[#7A00FF] to-[#2EE6A6]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* #42 Peak Hours & Days Heatmap (7 x 24) */}
      <div className="rf-surface rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-extrabold">
            {isAr ? 'خريطة ذروة الساعات والأيام (UTC)' : 'Peak Hours & Days Heatmap (UTC)'}
          </h3>
          <span className="text-[11px] font-tabular text-[#C9A8FF]">
            {hoverCell
              ? `${dayLabels[hoverCell.dayIndex]} ${String(hoverCell.hour).padStart(2, '0')}:00 · ${hoverCell.avgViewers.toLocaleString()} ${isAr ? 'متوسط' : 'avg'}`
              : isAr
                ? 'مرر أو المس مربعاً لعرض التفاصيل'
                : 'Hover a cell for details'}
          </span>
        </div>
        <div className="overflow-x-auto rf-scroll-clean">
          <div className="min-w-[540px] space-y-1">
            {dayLabels.map((dLabel, dIdx) => (
              <div key={dLabel} className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 items-center">
                <span className="text-[10px] font-semibold opacity-75 truncate">{dLabel}</span>
                {Array.from({ length: 24 }, (_, hr) => {
                  const cell = data.heatmap.find((c) => c.dayIndex === dIdx && c.hour === hr);
                  const ratio = cell ? cell.avgViewers / maxHeat : 0;
                  const bg =
                    ratio <= 0
                      ? 'bg-white/[0.04]'
                      : ratio < 0.25
                        ? 'bg-[#7A00FF]/25'
                        : ratio < 0.5
                          ? 'bg-[#7A00FF]/50'
                          : ratio < 0.75
                            ? 'bg-[#8C00FF]/75'
                            : 'bg-[#2EE6A6]/90';
                  return (
                    <button
                      key={hr}
                      type="button"
                      onMouseEnter={() => cell && setHoverCell(cell)}
                      onClick={() => cell && setHoverCell(cell)}
                      aria-label={`${dLabel} ${hr}:00`}
                      className={`h-4 rounded-sm ${bg} transition-transform hover:scale-125 cursor-pointer`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* #43 & #52 Streamer Ranking by Hours/Growth & All-Time Records Table */}
      {sortedRecords.length > 0 && (
        <div className="rf-surface rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold">
              {isAr ? 'سجل الأرقام القياسية للقنوات' : 'Per-Channel All-Time Records'}
            </h3>
            <div className="flex flex-wrap gap-1 p-1 rounded-xl rf-surface-soft text-[11px] font-bold">
              {(
                [
                  ['peakViewers', isAr ? 'الذروة' : 'Peak'],
                  ['totalLiveHours', isAr ? 'الساعات' : 'Hours'],
                  ['growthScore', isAr ? 'النمو %' : 'Growth %'],
                  ['retentionPct', isAr ? 'الاحتفاظ %' : 'Retention %'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSortBy(key)}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                    sortBy === key ? 'rf-btn-primary text-white' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rf-scroll-clean">
            <table className="w-full text-xs text-start min-w-[560px]">
              <thead className="text-[11px] opacity-70 border-b border-white/10">
                <tr>
                  <th className="py-2 text-start font-semibold">{isAr ? 'القناة' : 'Channel'}</th>
                  <th className="py-2 text-start font-semibold">{isAr ? 'أعلى ذروة' : 'All-Time Peak'}</th>
                  <th className="py-2 text-start font-semibold">{isAr ? 'التاريخ' : 'Peak Date'}</th>
                  <th className="py-2 text-start font-semibold">{isAr ? 'الساعات' : 'Hours'}</th>
                  <th className="py-2 text-start font-semibold">{isAr ? 'الاحتفاظ' : 'Retention'}</th>
                  <th className="py-2 text-start font-semibold">{isAr ? 'النمو' : 'Growth'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] font-tabular">
                {sortedRecords.map((r) => (
                  <tr key={r.slug} className="hover:bg-white/[0.03]">
                    <td className="py-2 font-sans font-bold">
                      <button
                        type="button"
                        onClick={() => onWatchSlug?.(r.slug)}
                        className="hover:text-[#C9A8FF] cursor-pointer"
                      >
                        {r.displayName}
                      </button>
                    </td>
                    <td className="py-2 font-bold text-[#C9A8FF]">{r.peakViewers.toLocaleString()}</td>
                    <td className="py-2 opacity-75">{r.peakDate}</td>
                    <td className="py-2">{r.totalLiveHours}h</td>
                    <td className="py-2 text-[#2EE6A6]">{r.retentionPct}%</td>
                    <td className={`py-2 font-bold ${r.growthScore >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {r.growthScore >= 0 ? `+${r.growthScore}%` : `${r.growthScore}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
