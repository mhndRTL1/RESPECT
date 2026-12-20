import { exportAnalyticsBackup, type DailyStatBucket, type HourlyStatBucket } from './analyticsAndPush.ts';

export interface WeeklyComparisonReport {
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

export interface PeakHeatmapCell {
  dayIndex: number; // 0 = Sun .. 6 = Sat
  hour: number; // 0 .. 23
  avgViewers: number;
  peakViewers: number;
  samples: number;
}

export interface StrongestMomentRecord {
  hourKey: string;
  dateLabel: string;
  jumpViewers: number;
  fromViewers: number;
  toViewers: number;
  topChannelSlug: string;
  topChannelName: string;
}

export interface StreamerAllTimeRecord {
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

export interface AnalyticsInsightsResponse {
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

function pctChange(current: number, prev: number): number {
  if (prev <= 0) return current > 0 ? 100 : 0;
  return Math.round(((current - prev) / prev) * 1000) / 10;
}

export function buildAnalyticsInsights(): AnalyticsInsightsResponse {
  const backup = exportAnalyticsBackup() as {
    hourly?: HourlyStatBucket[];
    daily?: Record<string, DailyStatBucket>;
  };

  const dailyEntries = Object.values(backup.daily || {}).sort((a, b) =>
    a.dayKey.localeCompare(b.dayKey)
  );
  const hourlyEntries = (backup.hourly || []).slice().sort((a, b) =>
    a.hourKey.localeCompare(b.hourKey)
  );

  // All-time global record (#48)
  let globalPeak = 0;
  let globalPeakDate = '';
  let globalTopSlug = '';
  let globalTopName = '';
  let totalMinutes = 0;
  let totalSamples = 0;

  const streamerMap = new Map<
    string,
    {
      slug: string;
      displayName: string;
      peakViewers: number;
      peakDate: string;
      viewersSum: number;
      samples: number;
      liveMinutes: number;
      daysSet: Set<string>;
      earlySum: number;
      earlySamples: number;
      lateSum: number;
      lateSamples: number;
    }
  >();

  const midIdx = Math.floor(dailyEntries.length / 2);

  dailyEntries.forEach((day, idx) => {
    totalMinutes += Number(day.totalLiveMinutes || 0);
    totalSamples += Number(day.samplesCount || 0);
    if (day.peakViewers > globalPeak) {
      globalPeak = Math.round(day.peakViewers);
      globalPeakDate = day.dayKey;
      const topEntry = Object.values(day.streamers || {}).sort(
        (a, b) => (b.peakViewers || 0) - (a.peakViewers || 0)
      )[0];
      if (topEntry) {
        globalTopSlug = topEntry.slug;
        globalTopName = topEntry.displayName || topEntry.slug;
      }
    }

    for (const st of Object.values(day.streamers || {})) {
      const slug = (st.slug || '').toLowerCase();
      if (!slug) continue;
      let rec = streamerMap.get(slug);
      if (!rec) {
        rec = {
          slug,
          displayName: st.displayName || slug,
          peakViewers: 0,
          peakDate: day.dayKey,
          viewersSum: 0,
          samples: 0,
          liveMinutes: 0,
          daysSet: new Set(),
          earlySum: 0,
          earlySamples: 0,
          lateSum: 0,
          lateSamples: 0,
        };
        streamerMap.set(slug, rec);
      }
      if (st.displayName && rec.displayName === rec.slug) {
        rec.displayName = st.displayName;
      }
      if ((st.peakViewers || 0) > rec.peakViewers) {
        rec.peakViewers = Math.round(st.peakViewers || 0);
        rec.peakDate = day.dayKey;
      }
      rec.viewersSum += Number(st.viewersSum || 0);
      rec.samples += Number(st.samples || 0);
      rec.liveMinutes += Number(st.liveMinutes || 0);
      if ((st.liveMinutes || 0) > 0 || (st.samples || 0) > 0) {
        rec.daysSet.add(day.dayKey);
      }
      if (idx < midIdx) {
        rec.earlySum += Number(st.viewersSum || 0);
        rec.earlySamples += Number(st.samples || 0);
      } else {
        rec.lateSum += Number(st.viewersSum || 0);
        rec.lateSamples += Number(st.samples || 0);
      }
    }
  });

  // Weekly comparison (#41)
  const last7 = dailyEntries.slice(-7);
  const prev7 = dailyEntries.slice(-14, -7);

  const summarizeDays = (list: DailyStatBucket[]) => {
    let peak = 0;
    let avgWeighted = 0;
    let weight = 0;
    let minutes = 0;
    let samples = 0;
    for (const d of list) {
      if (d.peakViewers > peak) peak = Math.round(d.peakViewers);
      const w = Math.max(1, d.samplesCount || 1);
      avgWeighted += (d.avgViewers || 0) * w;
      weight += w;
      minutes += Number(d.totalLiveMinutes || 0);
      samples += Number(d.samplesCount || 0);
    }
    return {
      peak,
      avg: weight > 0 ? Math.round(avgWeighted / weight) : 0,
      hours: Math.round((minutes / 60) * 10) / 10,
      samples,
    };
  };

  const curW = summarizeDays(last7);
  const prvW = summarizeDays(prev7);

  // Peak Hours & Days Heatmap (#42)
  const heatAcc = new Map<string, { sum: number; peak: number; count: number }>();
  for (const h of hourlyEntries) {
    // hourKey format: YYYY-MM-DD-HH or YYYY-MM-DDTHH
    const m = String(h.hourKey || '').match(/^(\d{4})-(\d{2})-(\d{2})[-T ](\d{2})/);
    if (!m) continue;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4])));
    const dayIndex = d.getUTCDay();
    const hour = Number(m[4]);
    const key = `${dayIndex}|${hour}`;
    const prev = heatAcc.get(key) || { sum: 0, peak: 0, count: 0 };
    prev.sum += Number(h.avgViewers || h.peakViewers || 0);
    prev.peak = Math.max(prev.peak, Math.round(h.peakViewers || 0));
    prev.count += 1;
    heatAcc.set(key, prev);
  }
  const heatmap: PeakHeatmapCell[] = [];
  for (let d = 0; d < 7; d++) {
    for (let hr = 0; hr < 24; hr++) {
      const cell = heatAcc.get(`${d}|${hr}`);
      heatmap.push({
        dayIndex: d,
        hour: hr,
        avgViewers: cell ? Math.round(cell.sum / Math.max(1, cell.count)) : 0,
        peakViewers: cell ? cell.peak : 0,
        samples: cell ? cell.count : 0,
      });
    }
  }

  // Strongest Moment This Week (#47) — biggest viewer jump between consecutive hourly buckets
  const recentHourly = hourlyEntries.slice(-168);
  let strongestMoment: StrongestMomentRecord | null = null;
  for (let i = 1; i < recentHourly.length; i++) {
    const prev = recentHourly[i - 1];
    const curr = recentHourly[i];
    const fromV = Math.round(prev.avgViewers || prev.peakViewers || 0);
    const toV = Math.round(curr.peakViewers || curr.avgViewers || 0);
    const jump = toV - fromV;
    if (jump > 0 && (!strongestMoment || jump > strongestMoment.jumpViewers)) {
      strongestMoment = {
        hourKey: curr.hourKey,
        dateLabel: curr.hourKey.replace('T', ' '),
        jumpViewers: jump,
        fromViewers: fromV,
        toViewers: toV,
        topChannelSlug: curr.topChannelSlug || '',
        topChannelName: curr.topChannelName || curr.topChannelSlug || '',
      };
    }
  }

  // Streamer Records (#43 hours & growth, #46 retention %, #52 per-channel records)
  const streamerRecords: StreamerAllTimeRecord[] = Array.from(streamerMap.values())
    .map((rec) => {
      const avgViewers = rec.samples > 0 ? Math.round(rec.viewersSum / rec.samples) : 0;
      const retentionPct =
        rec.peakViewers > 0
          ? Math.min(100, Math.round((avgViewers / rec.peakViewers) * 100))
          : 0;
      const earlyAvg = rec.earlySamples > 0 ? rec.earlySum / rec.earlySamples : 0;
      const lateAvg = rec.lateSamples > 0 ? rec.lateSum / rec.lateSamples : earlyAvg;
      const growthScore = earlyAvg > 0 ? Math.round(((lateAvg - earlyAvg) / earlyAvg) * 100) : 0;
      return {
        slug: rec.slug,
        displayName: rec.displayName,
        peakViewers: rec.peakViewers,
        peakDate: rec.peakDate,
        totalLiveHours: Math.round((rec.liveMinutes / 60) * 10) / 10,
        avgViewers,
        retentionPct,
        consistencyDays: rec.daysSet.size,
        growthScore,
      };
    })
    .sort((a, b) => b.peakViewers - a.peakViewers)
    .slice(0, 120);

  const avgRetentionPct =
    streamerRecords.length > 0
      ? Math.round(
          streamerRecords.slice(0, 20).reduce((acc, r) => acc + r.retentionPct, 0) /
            Math.max(1, Math.min(20, streamerRecords.length))
        )
      : 0;

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    allTimeRecord: {
      peakViewers: globalPeak,
      peakDate: globalPeakDate,
      topChannelSlug: globalTopSlug,
      topChannelName: globalTopName,
      totalTrackedDays: dailyEntries.length,
      totalTrackedHours: Math.round((totalMinutes / 60) * 10) / 10,
      totalSamples,
    },
    weeklyComparison: {
      currentWeekLabel:
        last7.length > 0 ? `${last7[0].dayKey} → ${last7[last7.length - 1].dayKey}` : '—',
      previousWeekLabel:
        prev7.length > 0 ? `${prev7[0].dayKey} → ${prev7[prev7.length - 1].dayKey}` : '—',
      currentPeak: curW.peak,
      previousPeak: prvW.peak,
      peakDeltaPct: pctChange(curW.peak, prvW.peak),
      currentAvg: curW.avg,
      previousAvg: prvW.avg,
      avgDeltaPct: pctChange(curW.avg, prvW.avg),
      currentHours: curW.hours,
      previousHours: prvW.hours,
      hoursDeltaPct: pctChange(curW.hours, prvW.hours),
      currentSamples: curW.samples,
      previousSamples: prvW.samples,
    },
    heatmap,
    strongestMoment,
    avgRetentionPct,
    streamerRecords,
  };
}
