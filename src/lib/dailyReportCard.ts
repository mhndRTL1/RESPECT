import { DailyReportData, Language } from '../types';

export function parseDailyReportData(raw?: string): DailyReportData | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DailyReportData>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.date !== 'string') {
      return null;
    }
    return {
      id: typeof parsed.id === 'string' ? parsed.id : `daily_${parsed.date}`,
      date: parsed.date,
      generatedAt: typeof parsed.generatedAt === 'string' ? parsed.generatedAt : new Date().toISOString(),
      peakViewers: Number(parsed.peakViewers || 0),
      avgViewers: Number(parsed.avgViewers || 0),
      totalLiveHours: Number(parsed.totalLiveHours || 0),
      activeChannelsPeak: Number(parsed.activeChannelsPeak || 0),
      uniqueStreamersLive: Number(parsed.uniqueStreamersLive || 0),
      samplesCount: Number(parsed.samplesCount || 1),
      topStreamers: Array.isArray(parsed.topStreamers)
        ? parsed.topStreamers.slice(0, 3).map((s) => ({
            slug: String(s?.slug || ''),
            displayName: String(s?.displayName || s?.slug || 'Streamer'),
            peakViewers: Number(s?.peakViewers || 0),
            liveMinutes: Number(s?.liveMinutes || 0),
            liveHours: Number(s?.liveHours || 0),
          }))
        : [],
      manualNonce: typeof parsed.manualNonce === 'string' ? parsed.manualNonce : undefined,
    };
  } catch {
    return null;
  }
}

export function serializeDailyReportData(report: DailyReportData): string {
  const compact: DailyReportData = {
    id: report.id,
    date: report.date,
    generatedAt: report.generatedAt,
    peakViewers: Math.round(report.peakViewers),
    avgViewers: Math.round(report.avgViewers),
    totalLiveHours: Number(report.totalLiveHours.toFixed(1)),
    activeChannelsPeak: Math.round(report.activeChannelsPeak),
    uniqueStreamersLive: Math.round(report.uniqueStreamersLive),
    samplesCount: Math.max(1, Math.round(report.samplesCount)),
    topStreamers: report.topStreamers.slice(0, 3).map((s) => ({
      slug: s.slug.slice(0, 40),
      displayName: s.displayName.slice(0, 50),
      peakViewers: Math.round(s.peakViewers),
      liveMinutes: Math.round(s.liveMinutes),
      liveHours: Number(s.liveHours.toFixed(1)),
    })),
    ...(report.manualNonce ? { manualNonce: report.manualNonce } : {}),
  };
  let serialized = JSON.stringify(compact);
  if (serialized.length > 1380) {
    compact.topStreamers = compact.topStreamers.slice(0, 2);
    serialized = JSON.stringify(compact);
  }
  return serialized.slice(0, 1390);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

let cachedReportLogoImg: HTMLImageElement | null = null;
let reportLogoPromise: Promise<HTMLImageElement | null> | null = null;

export function ensureDailyReportLogoLoaded(): Promise<HTMLImageElement | null> {
  if (cachedReportLogoImg) return Promise.resolve(cachedReportLogoImg);
  if (typeof Image === 'undefined') return Promise.resolve(null);
  if (reportLogoPromise) return reportLogoPromise;

  reportLogoPromise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedReportLogoImg = img;
      resolve(img);
    };
    img.onerror = () => {
      reportLogoPromise = null;
      resolve(null);
    };
    img.src = '/respect-hex-logo.png';
  });
  return reportLogoPromise;
}

export function renderDailyReportCanvas(report: DailyReportData, lang: Language): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 675;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isAr = lang === 'ar';

  // Obsidian + Electric Royal Purple background
  const bg = ctx.createLinearGradient(0, 0, 1200, 675);
  bg.addColorStop(0, '#0D0D0F');
  bg.addColorStop(0.55, '#190833');
  bg.addColorStop(1, '#0D0D0F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 675);

  // Subtle top glow
  const glow = ctx.createRadialGradient(600, 120, 40, 600, 120, 520);
  glow.addColorStop(0, 'rgba(122, 0, 255, 0.28)');
  glow.addColorStop(1, 'rgba(122, 0, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 675);

  // Outer card frame
  drawRoundedRect(ctx, 28, 28, 1144, 619, 28);
  ctx.strokeStyle = 'rgba(201, 168, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Accent bar
  const bar = ctx.createLinearGradient(64, 0, 1136, 0);
  bar.addColorStop(0, '#7A00FF');
  bar.addColorStop(1, '#C9A8FF');
  ctx.fillStyle = bar;
  drawRoundedRect(ctx, 64, 60, 1072, 6, 3);
  ctx.fill();

  // Header with modern RESPECT ZONE emblem
  const logoSize = 68;
  const logoX = isAr ? 1136 - logoSize : 64;
  const logoY = 82;
  if (cachedReportLogoImg && cachedReportLogoImg.naturalWidth > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.shadowColor = 'rgba(138, 43, 255, 0.38)';
    ctx.shadowBlur = 16;
    ctx.drawImage(cachedReportLogoImg, logoX, logoY, logoSize, logoSize);
    ctx.restore();
  }

  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  const hasLogo = Boolean(cachedReportLogoImg && cachedReportLogoImg.naturalWidth > 0);
  const anchorX = isAr
    ? 1136 - (hasLogo ? logoSize + 18 : 0)
    : 64 + (hasLogo ? logoSize + 18 : 0);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 32px Cairo, Orbitron, system-ui, sans-serif';
  ctx.fillText(
    isAr ? 'تقرير RESPECT ZONE اليومي · آخر 24 ساعة' : 'RESPECT ZONE · 24H DAILY ANALYTICS',
    anchorX,
    114
  );

  ctx.fillStyle = '#C9A8FF';
  ctx.font = '600 18px Cairo, system-ui, sans-serif';
  ctx.fillText(
    isAr
      ? `التاريخ: ${report.date}   |   أعلى عدد قنوات مباشرة: ${report.activeChannelsPeak}`
      : `Report Date: ${report.date}   |   Peak Active Channels: ${report.activeChannelsPeak}`,
    anchorX,
    148
  );

  // 4 KPI Cards
  const kpis = [
    {
      label: isAr ? 'ذروة المشاهدات' : 'Peak Viewers',
      value: report.peakViewers.toLocaleString(),
      accent: '#C9A8FF',
    },
    {
      label: isAr ? 'متوسط المشاهدين' : 'Avg Viewers',
      value: report.avgViewers.toLocaleString(),
      accent: '#FFFFFF',
    },
    {
      label: isAr ? 'ساعات البث' : 'Broadcast Hours',
      value: `${report.totalLiveHours.toFixed(1)}h`,
      accent: '#2EE6A6',
    },
    {
      label: isAr ? 'صنّاع المحتوى' : 'Active Creators',
      value: String(report.uniqueStreamersLive),
      accent: '#F59E0B',
    },
  ];

  kpis.forEach((k, idx) => {
    const x = 64 + idx * 273;
    drawRoundedRect(ctx, x, 188, 253, 122, 20);
    ctx.fillStyle = '#171422';
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 168, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    const kpiAnchor = isAr ? x + 231 : x + 22;

    ctx.fillStyle = '#BCA7E8';
    ctx.font = '700 16px Cairo, system-ui, sans-serif';
    ctx.fillText(k.label, kpiAnchor, 228);

    ctx.direction = 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.fillStyle = k.accent;
    ctx.font = '900 34px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(k.value, kpiAnchor, 282);
  });

  // Top 3 Section
  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 22px Cairo, system-ui, sans-serif';
  ctx.fillText(
    isAr ? 'أبرز 3 ستريمرز خلال آخر 24 ساعة' : 'Top 3 Streamers · Last 24 Hours',
    anchorX,
    362
  );

  [0, 1, 2].forEach((idx) => {
    const item = report.topStreamers[idx];
    const y = 388 + idx * 78;
    const rankColor = idx === 0 ? '#F59E0B' : idx === 1 ? '#C9A8FF' : '#2EE6A6';

    drawRoundedRect(ctx, 64, y, 1072, 62, 16);
    ctx.fillStyle = '#171422';
    ctx.fill();
    ctx.strokeStyle = item ? `${rankColor}70` : 'rgba(122, 0, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (!item) {
      ctx.direction = isAr ? 'rtl' : 'ltr';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#A999D0';
      ctx.font = '600 18px Cairo, system-ui, sans-serif';
      ctx.fillText(
        isAr ? 'بانتظار تسجيل بثوث إضافية خلال الدورة القادمة' : 'Awaiting additional live stream data',
        600,
        y + 37
      );
      return;
    }

    // Rank badge (always left for clear visual rhythm)
    drawRoundedRect(ctx, 82, y + 13, 46, 36, 10);
    ctx.fillStyle = `${rankColor}30`;
    ctx.fill();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = rankColor;
    ctx.font = '800 18px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`#${idx + 1}`, 105, y + 37);

    // Streamer display name
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px Cairo, system-ui, sans-serif';
    ctx.fillText(item.displayName.slice(0, 32), 148, y + 38);

    // Peak viewers + live hours
    ctx.textAlign = 'right';
    ctx.fillStyle = '#C9A8FF';
    ctx.font = '700 18px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `${item.peakViewers.toLocaleString()} ${isAr ? 'ذروة' : 'peak'}`,
      960,
      y + 37
    );

    ctx.fillStyle = '#2EE6A6';
    ctx.font = '800 18px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${item.liveHours.toFixed(1)}h`, 1112, y + 37);
  });

  // Footer
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8C7BAE';
  ctx.font = '700 14px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('RESPECT ZONE · 24/7 COMMUNITY ANALYTICS', 600, 636);

  return canvas;
}

export function renderDailyReportDataUrl(report: DailyReportData, lang: Language): string {
  try {
    return renderDailyReportCanvas(report, lang).toDataURL('image/png');
  } catch {
    return `/api/stats/daily-card.svg?date=${encodeURIComponent(report.date)}&lang=${lang}`;
  }
}

export async function downloadDailyReportPng(report: DailyReportData, lang: Language): Promise<void> {
  await ensureDailyReportLogoLoaded();
  const canvas = renderDailyReportCanvas(report, lang);
  await new Promise<void>((resolve) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        resolve();
        return;
      }
      const filename = `respect-zone-24h-${report.date}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: lang === 'ar' ? `تقرير RESPECT ZONE (${report.date})` : `RESPECT ZONE 24h Report (${report.date})`,
            files: [file],
          });
          resolve();
          return;
        } catch {
          // User canceled share or unsupported — fallback to file download
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      resolve();
    }, 'image/png');
  });
}
