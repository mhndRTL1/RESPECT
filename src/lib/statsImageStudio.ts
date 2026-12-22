import {
  DailyReportTopStreamer,
  KickStreamItem,
  Language,
  StatsHistorySeriesPoint,
  StreamerHistorySeriesPoint,
  StreamerStatsHistoryResponse,
} from '../types';

export type StudioExportMode = 'stream' | 'viewership' | 'streamer' | 'platform';
export type StudioCardTheme = 'obsidian' | 'midnight' | 'light';
export type StudioRangeKey = 'today' | '7d' | 'month' | 'year' | 'custom';

export const STUDIO_WIDTH = 2400;
export const STUDIO_HEIGHT = 1350;

export interface StudioPalette {
  bg0: string;
  bg1: string;
  bg2: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  emerald: string;
  amber: string;
  gridLine: string;
}

function getPalette(theme: StudioCardTheme): StudioPalette {
  if (theme === 'light') {
    return {
      bg0: '#F6F3FF',
      bg1: '#EDE5FF',
      bg2: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceAlt: '#F3EEFF',
      border: 'rgba(122, 0, 255, 0.16)',
      borderStrong: 'rgba(122, 0, 255, 0.35)',
      textPrimary: '#170A2E',
      textSecondary: '#4B2E7A',
      textMuted: '#6E5A94',
      accent: '#7A00FF',
      accentSoft: 'rgba(122, 0, 255, 0.12)',
      emerald: '#059669',
      amber: '#D97706',
      gridLine: 'rgba(122, 0, 255, 0.12)',
    };
  }
  if (theme === 'midnight') {
    return {
      bg0: '#060608',
      bg1: '#100C1C',
      bg2: '#08080B',
      surface: 'rgba(18, 17, 26, 0.94)',
      surfaceAlt: 'rgba(28, 25, 40, 0.92)',
      border: 'rgba(255, 255, 255, 0.1)',
      borderStrong: 'rgba(168, 85, 247, 0.45)',
      textPrimary: '#FFFFFF',
      textSecondary: '#D8CCEE',
      textMuted: '#8F84AA',
      accent: '#9D4EDD',
      accentSoft: 'rgba(157, 78, 221, 0.2)',
      emerald: '#2EE6A6',
      amber: '#F59E0B',
      gridLine: 'rgba(255, 255, 255, 0.08)',
    };
  }
  return {
    bg0: '#0A090F',
    bg1: '#1B0738',
    bg2: '#0D0C14',
    surface: 'rgba(23, 20, 36, 0.92)',
    surfaceAlt: 'rgba(34, 26, 56, 0.86)',
    border: 'rgba(201, 168, 255, 0.22)',
    borderStrong: 'rgba(140, 0, 255, 0.52)',
    textPrimary: '#FFFFFF',
    textSecondary: '#DECFFC',
    textMuted: '#9B8DBA',
    accent: '#8C00FF',
    accentSoft: 'rgba(140, 0, 255, 0.22)',
    emerald: '#2EE6A6',
    amber: '#FBBF24',
    gridLine: 'rgba(201, 168, 255, 0.12)',
  };
}

export function formatTimeframeBadge(
  range: StudioRangeKey,
  from: string,
  to: string,
  lang: Language
): string {
  const isAr = lang === 'ar';
  if (range === 'today') return isAr ? `اليوم · ${to}` : `Today · ${to}`;
  if (range === '7d') return isAr ? `آخر 7 أيام (${from} ← ${to})` : `Last 7 Days (${from} → ${to})`;
  if (range === 'month') return isAr ? `آخر 30 يوماً (${from} ← ${to})` : `Last 30 Days (${from} → ${to})`;
  if (range === 'year') return isAr ? `الأرشيف السنوي (${from} ← ${to})` : `1-Year Archive (${from} → ${to})`;
  return isAr ? `فترة مخصصة (${from} ← ${to})` : `Custom (${from} → ${to})`;
}

export function formatExactTimestamp(iso: string | undefined, lang: Language): string {
  if (!iso) return '—';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA' : 'en-US', {
      timeZone: 'Asia/Riyadh',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ts));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

function upgradeKickThumbToMaxRes(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^https:\/\/web\.kick\.com\/api\/v1\/channels\/(\d+)\/thumbnail\.jpeg/i);
  if (match) {
    return `https://web.kick.com/api/v1/channels/${match[1]}/thumbnail.jpeg?height=1080`;
  }
  return trimmed;
}

function isOfflineBannerPath(rawUrl: string): boolean {
  return /\/offline_banner\//i.test(rawUrl);
}

function buildStreamImageCandidates(
  channel: KickStreamItem | undefined,
  preferBanner = false
): string[] {
  if (!channel) return [];
  const rawList: Array<string | null | undefined> = [];
  const liveApiThumb =
    channel.isLive && channel.kickChannelId && channel.kickChannelId > 0
      ? `https://web.kick.com/api/v1/channels/${Math.trunc(channel.kickChannelId)}/thumbnail.jpeg?height=1080`
      : '';
  const thumb = channel.thumbnailUrl ? upgradeKickThumbToMaxRes(channel.thumbnailUrl) : '';
  const banner = channel.bannerUrl ? upgradeKickThumbToMaxRes(channel.bannerUrl) : '';
  const prevThumb = channel.previousBroadcasts?.[0]?.thumbnailUrl
    ? upgradeKickThumbToMaxRes(channel.previousBroadcasts[0].thumbnailUrl)
    : '';

  if (preferBanner) {
    if (banner && !isOfflineBannerPath(banner)) rawList.push(banner);
    if (liveApiThumb) rawList.push(liveApiThumb);
    if (thumb && !isOfflineBannerPath(thumb)) rawList.push(thumb);
    if (prevThumb) rawList.push(prevThumb);
    if (banner) rawList.push(banner);
    if (thumb) rawList.push(thumb);
  } else {
    if (liveApiThumb) rawList.push(liveApiThumb);
    if (thumb && !isOfflineBannerPath(thumb)) rawList.push(thumb);
    if (banner && !isOfflineBannerPath(banner)) rawList.push(banner);
    if (prevThumb) rawList.push(prevThumb);
    if (thumb) rawList.push(thumb);
    if (banner) rawList.push(banner);
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

async function decodeImageSrc(src: string, timeoutMs: number, useCrossOrigin: boolean): Promise<HTMLImageElement | null> {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (useCrossOrigin) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

async function fetchBlobImage(targetSrc: string, timeoutMs: number): Promise<HTMLImageElement | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let objectUrl: string | null = null;
  try {
    const resp = await fetch(targetSrc, {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.startsWith('image/')) return null;
    const blob = await resp.blob();
    if (!blob || blob.size < 200) return null;
    objectUrl = URL.createObjectURL(blob);
    const img = await decodeImageSrc(objectUrl, timeoutMs, false);
    if (!img) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
      return null;
    }
    // Keep objectUrl bound briefly for immediate canvas draw; browser garbage-collects on modal unmount
    window.setTimeout(() => {
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // ignore
        }
      }
    }, 30_000);
    return img;
  } catch {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function loadProxiedImage(
  rawUrl?: string | null,
  timeoutMs = 10_000
): Promise<HTMLImageElement | null> {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let targetSrc = trimmed;
  if (trimmed.startsWith('https://')) {
    targetSrc = `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  } else if (!trimmed.startsWith('/') && !trimmed.startsWith('data:image/')) {
    return null;
  }

  if (targetSrc.startsWith('data:image/')) {
    return decodeImageSrc(targetSrc, timeoutMs, false);
  }

  const viaBlob = await fetchBlobImage(targetSrc, timeoutMs);
  if (viaBlob) return viaBlob;

  // One quick fallback attempt via direct Image element (handles rare SW/blob quirks)
  return decodeImageSrc(targetSrc, Math.max(5000, timeoutMs - 2000), true);
}

async function loadBestProxiedImage(
  candidates: string[],
  timeoutMs = 10_000
): Promise<HTMLImageElement | null> {
  for (const url of candidates) {
    const img = await loadProxiedImage(url, timeoutMs);
    if (img && img.naturalWidth > 0) return img;
  }
  return null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const drawX = x + (w - drawW) / 2;
  const drawY = y + (h - drawH) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();
}

function drawCircularAvatar(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  initials: string,
  cx: number,
  cy: number,
  radius: number,
  ringColor: string,
  pal: StudioPalette
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
  ctx.fillStyle = ringColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  if (img) {
    const scale = Math.max((radius * 2) / img.naturalWidth, (radius * 2) / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    grad.addColorStop(0, '#7A00FF');
    grad.addColorStop(1, '#3B0764');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = pal.textPrimary === '#170A2E' ? '#FFFFFF' : '#FFFFFF';
    ctx.font = `900 ${Math.round(radius * 0.72)}px Cairo, Kanit, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials.slice(0, 2).toUpperCase(), cx, cy + 2);
  }
  ctx.restore();
}

let cachedModernLogoImg: HTMLImageElement | null = null;
let modernLogoLoadPromise: Promise<HTMLImageElement | null> | null = null;

function ensureModernLogoLoaded(): Promise<HTMLImageElement | null> {
  if (cachedModernLogoImg) return Promise.resolve(cachedModernLogoImg);
  if (typeof Image === 'undefined') return Promise.resolve(null);
  if (modernLogoLoadPromise) return modernLogoLoadPromise;

  modernLogoLoadPromise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedModernLogoImg = img;
      resolve(img);
    };
    img.onerror = () => {
      modernLogoLoadPromise = null;
      resolve(null);
    };
    img.src = '/respect-hex-logo.png';
  });
  return modernLogoLoadPromise;
}

function drawRespectHexEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number
): void {
  const drawW = size * 2.15;
  const drawH = size * 2.15;

  ctx.save();
  if (cachedModernLogoImg && cachedModernLogoImg.naturalWidth > 0) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.shadowColor = 'rgba(138, 43, 255, 0.35)';
    ctx.shadowBlur = Math.max(8, size * 0.25);
    ctx.drawImage(cachedModernLogoImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    ctx.restore();
    return;
  }

  // Fallback geometric hexagon shield without any old text letter
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push([cx + size * Math.cos(angle), cy + size * Math.sin(angle)]);
  }
  ctx.beginPath();
  pts.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();

  const hexGrad = ctx.createLinearGradient(cx - size, cy - size, cx + size, cy + size);
  hexGrad.addColorStop(0, '#A855F7');
  hexGrad.addColorStop(0.5, '#7A00FF');
  hexGrad.addColorStop(1, '#4C1D95');
  ctx.fillStyle = hexGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(3, size * 0.08);
  ctx.strokeStyle = 'rgba(233, 213, 255, 0.72)';
  ctx.stroke();
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
  align: 'left' | 'right'
): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return y;
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  lines.push(current);
  const clipped = lines.slice(0, maxLines);
  if (lines.length > maxLines || words.join(' ').length > clipped.join(' ').length + 4) {
    const last = clipped[clipped.length - 1];
    clipped[clipped.length - 1] = last.length > 3 ? `${last.slice(0, -1)}…` : last;
  }

  ctx.textAlign = align;
  clipped.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
  return y + clipped.length * lineHeight;
}

function drawCanvasBackdrop(
  ctx: CanvasRenderingContext2D,
  pal: StudioPalette,
  theme: StudioCardTheme
): void {
  const bg = ctx.createLinearGradient(0, 0, STUDIO_WIDTH, STUDIO_HEIGHT);
  bg.addColorStop(0, pal.bg0);
  bg.addColorStop(0.55, pal.bg1);
  bg.addColorStop(1, pal.bg2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, STUDIO_WIDTH, STUDIO_HEIGHT);

  const glow1 = ctx.createRadialGradient(480, 220, 60, 480, 220, 960);
  glow1.addColorStop(0, theme === 'light' ? 'rgba(122, 0, 255, 0.12)' : 'rgba(140, 0, 255, 0.28)');
  glow1.addColorStop(1, 'rgba(140, 0, 255, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, STUDIO_WIDTH, STUDIO_HEIGHT);

  const glow2 = ctx.createRadialGradient(1960, 1120, 40, 1960, 1120, 820);
  glow2.addColorStop(0, theme === 'light' ? 'rgba(5, 150, 105, 0.08)' : 'rgba(46, 230, 166, 0.13)');
  glow2.addColorStop(1, 'rgba(46, 230, 166, 0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, STUDIO_WIDTH, STUDIO_HEIGHT);

  // Subtle architectural grid dots for broadcast polish
  ctx.fillStyle = theme === 'light' ? 'rgba(122, 0, 255, 0.045)' : 'rgba(201, 168, 255, 0.05)';
  for (let gx = 90; gx < STUDIO_WIDTH; gx += 120) {
    for (let gy = 90; gy < STUDIO_HEIGHT; gy += 120) {
      ctx.fillRect(gx, gy, 3, 3);
    }
  }

  // Outer card frame
  drawRoundedRect(ctx, 48, 48, STUDIO_WIDTH - 96, STUDIO_HEIGHT - 96, 44);
  ctx.strokeStyle = pal.borderStrong;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Top gradient hairline
  const topBar = ctx.createLinearGradient(96, 0, STUDIO_WIDTH - 96, 0);
  topBar.addColorStop(0, '#7A00FF');
  topBar.addColorStop(0.5, '#C9A8FF');
  topBar.addColorStop(1, '#2EE6A6');
  ctx.fillStyle = topBar;
  drawRoundedRect(ctx, 96, 84, STUDIO_WIDTH - 192, 8, 4);
  ctx.fill();
}

function drawStudioHeader(
  ctx: CanvasRenderingContext2D,
  title: string,
  subtitle: string,
  badgeText: string,
  lang: Language,
  pal: StudioPalette
): void {
  const isAr = lang === 'ar';

  // Brand corner always crisp on left or right cleanly
  const brandX = isAr ? 132 : STUDIO_WIDTH - 460;
  drawRespectHexEmblem(ctx, isAr ? 156 : STUDIO_WIDTH - 156, 174, 48);

  ctx.direction = 'ltr';
  ctx.textBaseline = 'middle';
  ctx.textAlign = isAr ? 'left' : 'right';
  const wordX = isAr ? 226 : STUDIO_WIDTH - 226;
  ctx.fillStyle = pal.textPrimary;
  ctx.font = '900 34px Orbitron, Kanit, sans-serif';
  ctx.fillText('RESPECT ZONE', wordX, 158);
  ctx.fillStyle = pal.textMuted;
  ctx.font = '700 18px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('OFFICIAL ANALYTICS STUDIO · HD', wordX, 194);

  // Main title + badge on opposite anchor
  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.textBaseline = 'alphabetic';
  const anchorX = isAr ? STUDIO_WIDTH - 108 : 108;

  ctx.fillStyle = pal.textPrimary;
  ctx.font = '900 54px Cairo, Kanit, system-ui, sans-serif';
  ctx.fillText(title, anchorX, 172);

  ctx.fillStyle = pal.textSecondary;
  ctx.font = '700 24px Cairo, system-ui, sans-serif';
  ctx.fillText(subtitle, anchorX, 214);

  // Clean unboxed pill-free metadata tag under brand bar
  void brandX;
  ctx.fillStyle = pal.emerald;
  ctx.font = '800 22px Cairo, ui-monospace, sans-serif';
  ctx.fillText(badgeText, anchorX, 250);
}

function drawStudioFooter(
  ctx: CanvasRenderingContext2D,
  leftNote: string,
  rightNote: string,
  pal: StudioPalette
): void {
  const y = STUDIO_HEIGHT - 84;
  ctx.save();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, y - 34);
  ctx.lineTo(STUDIO_WIDTH - 96, y - 34);
  ctx.stroke();

  ctx.direction = 'ltr';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.textMuted;
  ctx.font = '700 20px Cairo, ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(leftNote, 108, y);
  ctx.textAlign = 'right';
  ctx.fillText(rightNote, STUDIO_WIDTH - 108, y);
  ctx.restore();
}

function drawEmbeddedChart(
  ctx: CanvasRenderingContext2D,
  points: Array<{ label: string; peak: number; avg?: number }>,
  rect: { x: number; y: number; w: number; h: number },
  pal: StudioPalette,
  lang: Language
): void {
  const isAr = lang === 'ar';
  drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 30);
  ctx.fillStyle = pal.surface;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (points.length === 0) {
    ctx.fillStyle = pal.textMuted;
    ctx.font = '700 28px Cairo, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isAr ? 'تُجمع البيانات الزمنية تلقائياً لهذه الفترة' : 'Time-series buckets accumulating',
      rect.x + rect.w / 2,
      rect.y + rect.h / 2
    );
    return;
  }

  const padL = 110;
  const padR = 54;
  const padT = 56;
  const padB = 64;
  const plotX = rect.x + padL;
  const plotY = rect.y + padT;
  const plotW = rect.w - padL - padR;
  const plotH = rect.h - padT - padB;

  const maxVal = Math.max(10, ...points.map((p) => p.peak));
  const yMax = Math.ceil(maxVal * 1.15);

  // Horizontal grid lines + Y axis labels
  ctx.direction = 'ltr';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const gy = plotY + (plotH / 4) * i;
    const val = Math.round(yMax * (1 - i / 4));
    ctx.save();
    ctx.strokeStyle = pal.gridLine;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = pal.textMuted;
    ctx.font = '700 20px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      val >= 1000 ? `${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}K` : String(val),
      plotX - 18,
      gy
    );
  }

  const coords = points.map((pt, idx) => {
    const px =
      points.length === 1
        ? plotX + plotW / 2
        : plotX + (idx / Math.max(1, points.length - 1)) * plotW;
    const py = plotY + plotH - (pt.peak / Math.max(1, yMax)) * plotH;
    const ay =
      typeof pt.avg === 'number'
        ? plotY + plotH - (pt.avg / Math.max(1, yMax)) * plotH
        : py;
    return { ...pt, px, py, ay };
  });

  // Area fill under peak curve
  if (coords.length > 1) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(coords[0].px, coords[0].py);
    for (let i = 0; i < coords.length - 1; i++) {
      const cx = (coords[i].px + coords[i + 1].px) / 2;
      ctx.bezierCurveTo(cx, coords[i].py, cx, coords[i + 1].py, coords[i + 1].px, coords[i + 1].py);
    }
    ctx.lineTo(coords[coords.length - 1].px, plotY + plotH);
    ctx.lineTo(coords[0].px, plotY + plotH);
    ctx.closePath();

    const areaGrad = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
    areaGrad.addColorStop(0, 'rgba(140, 0, 255, 0.45)');
    areaGrad.addColorStop(1, 'rgba(140, 0, 255, 0.02)');
    ctx.fillStyle = areaGrad;
    ctx.fill();

    // Average line (dashed emerald)
    ctx.beginPath();
    ctx.moveTo(coords[0].px, coords[0].ay);
    for (let i = 0; i < coords.length - 1; i++) {
      const cx = (coords[i].px + coords[i + 1].px) / 2;
      ctx.bezierCurveTo(cx, coords[i].ay, cx, coords[i + 1].ay, coords[i + 1].px, coords[i + 1].ay);
    }
    ctx.strokeStyle = pal.emerald;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([10, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Peak curve (crisp purple)
    ctx.beginPath();
    ctx.moveTo(coords[0].px, coords[0].py);
    for (let i = 0; i < coords.length - 1; i++) {
      const cx = (coords[i].px + coords[i + 1].px) / 2;
      ctx.bezierCurveTo(cx, coords[i].py, cx, coords[i + 1].py, coords[i + 1].px, coords[i + 1].py);
    }
    ctx.strokeStyle = '#C9A8FF';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  } else if (coords.length === 1) {
    // Draw clean single-bucket bar when only 1 bucket exists
    const barW = 90;
    const barH = Math.max(24, plotY + plotH - coords[0].py);
    const g = ctx.createLinearGradient(0, coords[0].py, 0, plotY + plotH);
    g.addColorStop(0, '#A855F7');
    g.addColorStop(1, '#6C2BD9');
    ctx.fillStyle = g;
    drawRoundedRect(ctx, coords[0].px - barW / 2, coords[0].py, barW, barH, 16);
    ctx.fill();
  }

  // Peak highlight dot
  let peakPt = coords[0];
  for (const pt of coords) {
    if (pt.peak >= peakPt.peak) peakPt = pt;
  }

  // Draw small dots + X axis labels
  const step = Math.max(1, Math.ceil(coords.length / 8));
  coords.forEach((pt, idx) => {
    const isPeak = pt === peakPt;
    ctx.beginPath();
    ctx.arc(pt.px, pt.py, isPeak ? 12 : coords.length > 24 ? 5 : 7, 0, Math.PI * 2);
    ctx.fillStyle = isPeak ? pal.amber : '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = isPeak ? 4 : 2.5;
    ctx.strokeStyle = pal.accent;
    ctx.stroke();

    if (idx % step === 0 || idx === coords.length - 1) {
      ctx.fillStyle = pal.textMuted;
      ctx.font = '700 20px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(pt.label, pt.px, plotY + plotH + 16);
    }
  });

  // Legend top right inside chart box
  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const lx = rect.x + rect.w - 380;
  const ly = rect.y + 28;
  ctx.fillStyle = '#C9A8FF';
  ctx.fillRect(lx, ly - 3, 28, 6);
  ctx.fillStyle = pal.textSecondary;
  ctx.font = '700 20px Cairo, sans-serif';
  ctx.fillText(isAr ? 'الذروة' : 'Peak', lx + 40, ly);

  ctx.fillStyle = pal.emerald;
  ctx.fillRect(lx + 150, ly - 3, 28, 6);
  ctx.fillStyle = pal.textSecondary;
  ctx.fillText(isAr ? 'المتوسط' : 'Avg', lx + 190, ly);
}

export interface StreamBroadcastCardInput {
  channel: KickStreamItem;
  totalPlatformViewers: number;
  lang: Language;
  theme: StudioCardTheme;
}

export async function renderStreamBroadcastCard(input: StreamBroadcastCardInput): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await ensureModernLogoLoaded();
  const { channel, totalPlatformViewers, lang, theme } = input;
  const pal = getPalette(theme);
  const isAr = lang === 'ar';

  const canvas = document.createElement('canvas');
  canvas.width = STUDIO_WIDTH;
  canvas.height = STUDIO_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  drawCanvasBackdrop(ctx, pal, theme);

  const [thumbImg, avatarImg] = await Promise.all([
    loadBestProxiedImage(buildStreamImageCandidates(channel, false), 9000),
    loadProxiedImage(channel.avatarUrl, 7000),
  ]);

  // Subtle ambient thumbnail backdrop
  if (thumbImg) {
    ctx.save();
    drawRoundedRect(ctx, 48, 48, STUDIO_WIDTH - 96, STUDIO_HEIGHT - 96, 44);
    ctx.clip();
    ctx.globalAlpha = theme === 'light' ? 0.08 : 0.16;
    drawCoverImage(ctx, thumbImg, 48, 48, STUDIO_WIDTH - 96, STUDIO_HEIGHT - 96, 44);
    ctx.restore();
  }

  drawStudioHeader(
    ctx,
    isAr ? 'بطاقة البث المباشر · RESPECT ZONE' : 'LIVE STREAM SNAPSHOT · RESPECT ZONE',
    isAr
      ? `${channel.displayName} ${channel.characterName ? `(${channel.characterName})` : ''} · ${channel.categoryAr || channel.category}`
      : `${channel.displayName} ${channel.characterName ? `(${channel.characterName})` : ''} · ${channel.category}`,
    channel.isLive
      ? isAr
        ? '● مباشر الآن على Kick.com'
        : '● LIVE NOW ON KICK.COM'
      : isAr
        ? '○ القناة غير متصلة حالياً'
        : '○ CURRENTLY OFFLINE',
    lang,
    pal
  );

  // Main horizontal split: Stream Preview Frame (1140x642 16:9) + Stream Identity & Stats
  const thumbX = isAr ? 108 : STUDIO_WIDTH - 1248;
  const thumbY = 294;
  const thumbW = 1140;
  const thumbH = 642;

  drawRoundedRect(ctx, thumbX, thumbY, thumbW, thumbH, 32);
  ctx.fillStyle = pal.surfaceAlt;
  ctx.fill();
  if (thumbImg) {
    drawCoverImage(ctx, thumbImg, thumbX, thumbY, thumbW, thumbH, 32);
  } else {
    // Graceful branded fallback backdrop so the preview frame is never an empty void
    ctx.save();
    drawRoundedRect(ctx, thumbX, thumbY, thumbW, thumbH, 32);
    ctx.clip();
    const fallbackGrad = ctx.createLinearGradient(thumbX, thumbY, thumbX + thumbW, thumbY + thumbH);
    fallbackGrad.addColorStop(0, theme === 'light' ? '#ECE5FA' : '#1E1136');
    fallbackGrad.addColorStop(0.55, theme === 'light' ? '#DDD1F5' : '#130E21');
    fallbackGrad.addColorStop(1, theme === 'light' ? '#D4C6EE' : '#0B0912');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(thumbX, thumbY, thumbW, thumbH);
    const glow = ctx.createRadialGradient(
      thumbX + thumbW / 2,
      thumbY + thumbH / 2 - 20,
      20,
      thumbX + thumbW / 2,
      thumbY + thumbH / 2 - 20,
      360
    );
    glow.addColorStop(0, 'rgba(140, 0, 255, 0.34)');
    glow.addColorStop(1, 'rgba(140, 0, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(thumbX, thumbY, thumbW, thumbH);
    drawRespectHexEmblem(ctx, thumbX + thumbW / 2, thumbY + thumbH / 2 - 36, 78);
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.fillStyle = pal.textSecondary;
    ctx.font = '700 28px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      channel.isLive
        ? isAr
          ? 'صورة البث قيد التحديث من المصدر'
          : 'Live preview refreshing from source'
        : isAr
          ? 'القناة غير متصلة حالياً'
          : 'Channel is currently offline',
      thumbX + thumbW / 2,
      thumbY + thumbH / 2 + 78
    );
    ctx.restore();
  }
  ctx.strokeStyle = pal.borderStrong;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Gradient vignette on bottom of thumbnail
  ctx.save();
  drawRoundedRect(ctx, thumbX, thumbY, thumbW, thumbH, 32);
  ctx.clip();
  const vig = ctx.createLinearGradient(0, thumbY + thumbH - 180, 0, thumbY + thumbH);
  vig.addColorStop(0, 'rgba(10, 9, 15, 0)');
  vig.addColorStop(1, 'rgba(10, 9, 15, 0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(thumbX, thumbY + thumbH - 180, thumbW, 180);

  // Live badge inside thumbnail
  drawRoundedRect(ctx, thumbX + 28, thumbY + 28, 220, 56, 16);
  ctx.fillStyle = channel.isLive ? 'rgba(16, 185, 129, 0.92)' : 'rgba(63, 63, 70, 0.88)';
  ctx.fill();
  ctx.direction = 'ltr';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 24px Cairo, Kanit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(channel.isLive ? (isAr ? '● مباشر الآن' : '● LIVE') : isAr ? 'أوفلاين' : 'OFFLINE', thumbX + 138, thumbY + 56);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 34px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    `${channel.viewersCount.toLocaleString()} ${isAr ? 'مشاهد' : 'viewers'}`,
    thumbX + thumbW - 32,
    thumbY + thumbH - 42
  );
  ctx.restore();

  // Info Card Column
  const infoX = isAr ? 1300 : 108;
  const infoW = STUDIO_WIDTH - 1408;
  drawRoundedRect(ctx, infoX, 294, infoW, 642, 32);
  ctx.fillStyle = pal.surface;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  const avatarCx = isAr ? infoX + infoW - 120 : infoX + 120;
  drawCircularAvatar(
    ctx,
    avatarImg,
    channel.displayName,
    avatarCx,
    404,
    74,
    channel.isLive ? pal.emerald : pal.accent,
    pal
  );

  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.textBaseline = 'alphabetic';
  const nameX = isAr ? infoX + infoW - 224 : infoX + 224;

  ctx.fillStyle = pal.textPrimary;
  ctx.font = '900 46px Cairo, Kanit, sans-serif';
  ctx.fillText(channel.displayName.slice(0, 26), nameX, 398);

  ctx.fillStyle = pal.textSecondary;
  ctx.font = '700 26px Cairo, sans-serif';
  ctx.fillText(
    channel.characterName ? `${channel.characterName} · @${channel.username}` : `@${channel.username}`,
    nameX,
    444
  );

  // Title section
  ctx.fillStyle = pal.textMuted;
  ctx.font = '700 22px Cairo, sans-serif';
  ctx.fillText(isAr ? 'عنوان البث' : 'Broadcast Title', isAr ? infoX + infoW - 56 : infoX + 56, 540);

  ctx.fillStyle = pal.textPrimary;
  ctx.font = '800 34px Cairo, system-ui, sans-serif';
  drawWrappedText(
    ctx,
    channel.title || channel.displayName,
    isAr ? infoX + infoW - 56 : infoX + 56,
    596,
    infoW - 112,
    50,
    3,
    isAr ? 'right' : 'left'
  );

  // Category + Status footer inside Info card
  ctx.fillStyle = pal.accent;
  ctx.font = '800 26px Cairo, sans-serif';
  ctx.fillText(
    isAr ? `التصنيف: ${channel.categoryAr || channel.category}` : `Category: ${channel.category}`,
    isAr ? infoX + infoW - 56 : infoX + 56,
    830
  );
  ctx.fillStyle = pal.textMuted;
  ctx.font = '700 22px ui-monospace, monospace';
  ctx.fillText(
    `kick.com/${channel.slug}`,
    isAr ? infoX + infoW - 56 : infoX + 56,
    880
  );

  // Bottom 3 KPI Bar
  const sharePct =
    totalPlatformViewers > 0 && channel.isLive
      ? ((channel.viewersCount / totalPlatformViewers) * 100).toFixed(1)
      : '0.0';

  const bottomKpis = [
    {
      label: isAr ? 'المشاهدون المباشرون' : 'Current Viewers',
      value: channel.viewersCount.toLocaleString(),
      color: pal.emerald,
    },
    {
      label: isAr ? 'الحصة من مجتمع ريسبكت' : 'Respect Audience Share',
      value: `${sharePct}%`,
      color: '#C9A8FF',
    },
    {
      label: isAr ? 'المتابعون على Kick' : 'Kick Followers',
      value: (channel.followersCount || 0).toLocaleString(),
      color: pal.amber,
    },
  ];

  const kpiW = (STUDIO_WIDTH - 216 - 48) / 3;
  bottomKpis.forEach((k, idx) => {
    const kx = 108 + idx * (kpiW + 24);
    const ky = 972;
    drawRoundedRect(ctx, kx, ky, kpiW, 200, 28);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    const ax = isAr ? kx + kpiW - 42 : kx + 42;
    ctx.fillStyle = pal.textMuted;
    ctx.font = '700 24px Cairo, sans-serif';
    ctx.fillText(k.label, ax, ky + 62);

    ctx.direction = 'ltr';
    ctx.fillStyle = k.color;
    ctx.font = '900 62px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.value, ax, ky + 146);
  });

  drawStudioFooter(
    ctx,
    `RESPECT ZONE · ${formatExactTimestamp(new Date().toISOString(), lang)}`,
    '2400×1350 ULTRA-HD EXPORT',
    pal
  );

  return canvas;
}

export interface ViewershipPeakCardInput {
  liveViewersNow: number;
  liveChannelsNow: number;
  peakViewers: number;
  peakAt?: string;
  avgViewers: number;
  totalLiveHours: number;
  range: StudioRangeKey;
  from: string;
  to: string;
  series: StatsHistorySeriesPoint[];
  topChannels: Array<{
    slug: string;
    displayName: string;
    viewers: number;
    avatarUrl?: string;
  }>;
  lang: Language;
  theme: StudioCardTheme;
}

export async function renderViewershipPeakCard(input: ViewershipPeakCardInput): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await ensureModernLogoLoaded();
  const pal = getPalette(input.theme);
  const isAr = input.lang === 'ar';

  const canvas = document.createElement('canvas');
  canvas.width = STUDIO_WIDTH;
  canvas.height = STUDIO_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  drawCanvasBackdrop(ctx, pal, input.theme);
  drawStudioHeader(
    ctx,
    isAr ? 'مؤشر المشاهدات والذروة · RESPECT ZONE' : 'VIEWERSHIP & PEAK ANALYTICS · RESPECT ZONE',
    formatTimeframeBadge(input.range, input.from, input.to, input.lang),
    isAr
      ? `وقت الذروة المسجل: ${formatExactTimestamp(input.peakAt, input.lang)}`
      : `Recorded Peak Time: ${formatExactTimestamp(input.peakAt, input.lang)}`,
    input.lang,
    pal
  );

  const avatars = await Promise.all(
    input.topChannels.slice(0, 4).map((ch) => loadProxiedImage(ch.avatarUrl))
  );

  // 4 Hero KPI Cards
  const kpis = [
    {
      label: isAr ? 'الذروة المسجلة' : 'Recorded Peak',
      value: input.peakViewers.toLocaleString(),
      sub: formatExactTimestamp(input.peakAt, input.lang),
      color: '#C9A8FF',
    },
    {
      label: isAr ? 'المشاهدون الآن' : 'Live Viewers Now',
      value: input.liveViewersNow.toLocaleString(),
      sub: isAr ? `${input.liveChannelsNow} قناة تبث الآن` : `${input.liveChannelsNow} channels live`,
      color: pal.emerald,
    },
    {
      label: isAr ? 'المتوسط المرجّح' : 'Weighted Average',
      value: input.avgViewers.toLocaleString(),
      sub: isAr ? 'محسوب من إجمالي العينات' : 'Sample-weighted mean',
      color: pal.textPrimary,
    },
    {
      label: isAr ? 'إجمالي ساعات البث' : 'Total Broadcast Hours',
      value: `${input.totalLiveHours.toFixed(1)}h`,
      sub: isAr ? 'في الفترة المحددة' : 'Across selected range',
      color: pal.amber,
    },
  ];

  const kpiW = (STUDIO_WIDTH - 216 - 72) / 4;
  kpis.forEach((k, idx) => {
    const kx = 108 + idx * (kpiW + 24);
    const ky = 286;
    drawRoundedRect(ctx, kx, ky, kpiW, 232, 28);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    const ax = isAr ? kx + kpiW - 34 : kx + 34;

    ctx.fillStyle = pal.textMuted;
    ctx.font = '700 22px Cairo, sans-serif';
    ctx.fillText(k.label, ax, ky + 52);

    ctx.direction = 'ltr';
    ctx.fillStyle = k.color;
    ctx.font = '900 58px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.value, ax, ky + 134);

    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.fillStyle = pal.textSecondary;
    ctx.font = '600 19px Cairo, ui-monospace, sans-serif';
    ctx.fillText(k.sub, ax, ky + 190);
  });

  // Left: Embedded Trend Curve | Right: Top Contributors
  const chartRect = { x: 108, y: 554, w: 1320, h: 632 };
  drawEmbeddedChart(
    ctx,
    input.series.map((s) => ({ label: s.label, peak: s.peakViewers, avg: s.avgViewers })),
    chartRect,
    pal,
    input.lang
  );

  const listX = 1464;
  const listY = 554;
  const listW = STUDIO_WIDTH - listX - 108;
  const listH = 632;

  drawRoundedRect(ctx, listX, listY, listW, listH, 30);
  ctx.fillStyle = pal.surface;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.fillStyle = pal.textPrimary;
  ctx.font = '900 28px Cairo, sans-serif';
  ctx.fillText(
    isAr ? 'أبرز القنوات في المشاهدات' : 'Top Audience Contributors',
    isAr ? listX + listW - 36 : listX + 36,
    listY + 54
  );

  const topMax = Math.max(1, ...input.topChannels.slice(0, 4).map((c) => c.viewers));
  input.topChannels.slice(0, 4).forEach((ch, idx) => {
    const ry = listY + 96 + idx * 126;
    drawRoundedRect(ctx, listX + 28, ry, listW - 56, 108, 22);
    ctx.fillStyle = pal.surfaceAlt;
    ctx.fill();

    drawCircularAvatar(
      ctx,
      avatars[idx] || null,
      ch.displayName,
      listX + 86,
      ry + 54,
      32,
      idx === 0 ? pal.amber : pal.accent,
      pal
    );

    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.textPrimary;
    ctx.font = '800 25px Cairo, sans-serif';
    ctx.fillText(`${idx + 1}. ${ch.displayName.slice(0, 22)}`, listX + 138, ry + 42);

    ctx.textAlign = 'right';
    ctx.fillStyle = pal.emerald;
    ctx.font = '900 26px ui-monospace, monospace';
    ctx.fillText(ch.viewers.toLocaleString(), listX + listW - 52, ry + 42);

    const barX = listX + 138;
    const barW = listW - 190;
    drawRoundedRect(ctx, barX, ry + 68, barW, 14, 7);
    ctx.fillStyle = pal.gridLine;
    ctx.fill();

    const pctW = Math.max(24, (ch.viewers / topMax) * barW);
    const barG = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    barG.addColorStop(0, '#7A00FF');
    barG.addColorStop(1, '#2EE6A6');
    ctx.fillStyle = barG;
    drawRoundedRect(ctx, barX, ry + 68, pctW, 14, 7);
    ctx.fill();
  });

  drawStudioFooter(
    ctx,
    `RESPECT ZONE · ${isAr ? 'بيانات موثقة من الخادم' : 'VERIFIED SERVER TELEMETRY'}`,
    '2400×1350 ULTRA-HD EXPORT',
    pal
  );
  return canvas;
}

export interface StreamerHistoryCardInput {
  channel?: KickStreamItem;
  streamerStats: StreamerStatsHistoryResponse;
  lang: Language;
  theme: StudioCardTheme;
}

export async function renderStreamerHistoryCard(input: StreamerHistoryCardInput): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await ensureModernLogoLoaded();
  const { channel, streamerStats, lang, theme } = input;
  const pal = getPalette(theme);
  const isAr = lang === 'ar';

  const canvas = document.createElement('canvas');
  canvas.width = STUDIO_WIDTH;
  canvas.height = STUDIO_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  drawCanvasBackdrop(ctx, pal, theme);

  const [avatarImg, bannerImg] = await Promise.all([
    loadProxiedImage(channel?.avatarUrl, 7000),
    loadBestProxiedImage(buildStreamImageCandidates(channel, true), 9000),
  ]);

  if (bannerImg) {
    ctx.save();
    drawRoundedRect(ctx, 48, 48, STUDIO_WIDTH - 96, STUDIO_HEIGHT - 96, 44);
    ctx.clip();
    ctx.globalAlpha = theme === 'light' ? 0.06 : 0.12;
    drawCoverImage(ctx, bannerImg, 48, 48, STUDIO_WIDTH - 96, STUDIO_HEIGHT - 96, 44);
    ctx.restore();
  }

  // Profile Header Band
  const headerCardY = 128;
  drawRoundedRect(ctx, 108, headerCardY, STUDIO_WIDTH - 216, 206, 32);
  ctx.fillStyle = pal.surface;
  ctx.fill();
  ctx.strokeStyle = pal.borderStrong;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const avCx = isAr ? STUDIO_WIDTH - 216 : 216;
  drawCircularAvatar(
    ctx,
    avatarImg,
    streamerStats.displayName,
    avCx,
    headerCardY + 103,
    74,
    channel?.isLive ? pal.emerald : pal.accent,
    pal
  );

  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.textBaseline = 'alphabetic';
  const nameX = isAr ? STUDIO_WIDTH - 322 : 322;

  ctx.fillStyle = pal.textPrimary;
  ctx.font = '900 50px Cairo, Kanit, sans-serif';
  ctx.fillText(streamerStats.displayName, nameX, headerCardY + 86);

  ctx.fillStyle = pal.textSecondary;
  ctx.font = '700 25px Cairo, sans-serif';
  const roleLabel = channel?.characterName
    ? `${channel.characterName} · @${streamerStats.slug}`
    : `@${streamerStats.slug}`;
  ctx.fillText(roleLabel, nameX, headerCardY + 132);

  ctx.fillStyle = pal.emerald;
  ctx.font = '800 23px Cairo, sans-serif';
  ctx.fillText(
    formatTimeframeBadge(streamerStats.range, streamerStats.from, streamerStats.to, lang),
    nameX,
    headerCardY + 174
  );

  // Opposite badge corner: RESPECT ZONE emblem + live tag
  drawRespectHexEmblem(ctx, isAr ? 204 : STUDIO_WIDTH - 204, headerCardY + 103, 52);

  const s = streamerStats.summary;
  const kpis = [
    {
      label: isAr ? 'أعلى ذروة مسجلة' : 'Recorded Peak Viewers',
      value: s.peakViewers.toLocaleString(),
      sub: formatExactTimestamp(s.peakAt, lang),
      color: '#C9A8FF',
    },
    {
      label: isAr ? 'متوسط المشاهدات' : 'Weighted Average',
      value: s.avgViewers.toLocaleString(),
      sub: isAr ? `${s.samplesCount} عينة مسجلة` : `${s.samplesCount} samples logged`,
      color: pal.emerald,
    },
    {
      label: isAr ? 'ساعات البث' : 'Broadcast Hours',
      value: `${s.totalLiveHours.toFixed(1)}h`,
      sub:
        streamerStats.resolution === 'hourly'
          ? isAr
            ? `${s.activeBucketsCount} ساعة نشطة`
            : `${s.activeBucketsCount} active hours`
          : isAr
            ? `${s.activeBucketsCount} يوم نشط`
            : `${s.activeBucketsCount} active days`,
      color: pal.amber,
    },
    {
      label: isAr ? 'أفضل ترتيب / الجلسات' : 'Best Rank / Sessions',
      value: s.bestRank ? `#${s.bestRank}` : `${s.sessionsCount}`,
      sub: isAr
        ? `${s.sessionsCount} جلسة بث · حصة ${s.avgSharePct}%`
        : `${s.sessionsCount} sessions · ${s.avgSharePct}% avg share`,
      color: pal.textPrimary,
    },
  ];

  const kpiW = (STUDIO_WIDTH - 216 - 72) / 4;
  kpis.forEach((k, idx) => {
    const kx = 108 + idx * (kpiW + 24);
    const ky = 366;
    drawRoundedRect(ctx, kx, ky, kpiW, 212, 28);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    const ax = isAr ? kx + kpiW - 34 : kx + 34;

    ctx.fillStyle = pal.textMuted;
    ctx.font = '700 22px Cairo, sans-serif';
    ctx.fillText(k.label, ax, ky + 50);

    ctx.direction = 'ltr';
    ctx.fillStyle = k.color;
    ctx.font = '900 56px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.value, ax, ky + 128);

    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.fillStyle = pal.textSecondary;
    ctx.font = '600 18px Cairo, ui-monospace, sans-serif';
    ctx.fillText(k.sub, ax, ky + 178);
  });

  // Streamer Historical Curve Chart
  drawEmbeddedChart(
    ctx,
    streamerStats.series.map((pt: StreamerHistorySeriesPoint) => ({
      label: pt.label,
      peak: pt.peakViewers,
      avg: pt.avgViewers,
    })),
    { x: 108, y: 612, w: STUDIO_WIDTH - 216, h: 580 },
    pal,
    lang
  );

  // Peak title ribbon bottom-left/right
  const peakNote = s.peakTitle
    ? `${isAr ? 'عنوان الذروة:' : 'Peak Stream:'} ${s.peakTitle.slice(0, 64)}`
    : `RESPECT ZONE · @${streamerStats.slug}`;

  drawStudioFooter(ctx, peakNote, '2400×1350 ULTRA-HD EXPORT', pal);
  return canvas;
}

export interface PlatformArchiveCardInput {
  range: StudioRangeKey;
  from: string;
  to: string;
  peakViewers: number;
  peakAt?: string;
  avgViewers: number;
  totalLiveHours: number;
  activeChannelsPeak: number;
  series: StatsHistorySeriesPoint[];
  topStreamers: Array<DailyReportTopStreamer & { avatarUrl?: string }>;
  lang: Language;
  theme: StudioCardTheme;
}

export async function renderPlatformArchiveCard(input: PlatformArchiveCardInput): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  await ensureModernLogoLoaded();
  const pal = getPalette(input.theme);
  const isAr = input.lang === 'ar';

  const canvas = document.createElement('canvas');
  canvas.width = STUDIO_WIDTH;
  canvas.height = STUDIO_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  drawCanvasBackdrop(ctx, pal, input.theme);
  drawStudioHeader(
    ctx,
    isAr ? 'التقرير التاريخي لمنصة RESPECT ZONE' : 'RESPECT ZONE · HISTORICAL ARCHIVE REPORT',
    formatTimeframeBadge(input.range, input.from, input.to, input.lang),
    isAr
      ? `ذروة الفترة: ${input.peakViewers.toLocaleString()} (${formatExactTimestamp(input.peakAt, input.lang)})`
      : `Period Peak: ${input.peakViewers.toLocaleString()} (${formatExactTimestamp(input.peakAt, input.lang)})`,
    input.lang,
    pal
  );

  const avatars = await Promise.all(
    input.topStreamers.slice(0, 5).map((st) => loadProxiedImage(st.avatarUrl))
  );

  const kpis = [
    {
      label: isAr ? 'الذروة المسجلة' : 'Recorded Peak',
      value: input.peakViewers.toLocaleString(),
      color: '#C9A8FF',
    },
    {
      label: isAr ? 'متوسط المشاهدين' : 'Weighted Avg',
      value: input.avgViewers.toLocaleString(),
      color: pal.textPrimary,
    },
    {
      label: isAr ? 'ساعات البث' : 'Broadcast Hours',
      value: `${input.totalLiveHours.toFixed(1)}h`,
      color: pal.emerald,
    },
    {
      label: isAr ? 'أقصى قنوات متزامنة' : 'Peak Live Channels',
      value: String(input.activeChannelsPeak),
      color: pal.amber,
    },
  ];

  const kpiW = (STUDIO_WIDTH - 216 - 72) / 4;
  kpis.forEach((k, idx) => {
    const kx = 108 + idx * (kpiW + 24);
    const ky = 286;
    drawRoundedRect(ctx, kx, ky, kpiW, 184, 26);
    ctx.fillStyle = pal.surface;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    const ax = isAr ? kx + kpiW - 34 : kx + 34;

    ctx.fillStyle = pal.textMuted;
    ctx.font = '700 22px Cairo, sans-serif';
    ctx.fillText(k.label, ax, ky + 50);

    ctx.direction = 'ltr';
    ctx.fillStyle = k.color;
    ctx.font = '900 58px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(k.value, ax, ky + 132);
  });

  // Left: Trend Chart | Right: Top 5 Streamers
  drawEmbeddedChart(
    ctx,
    input.series.map((s) => ({ label: s.label, peak: s.peakViewers, avg: s.avgViewers })),
    { x: 108, y: 504, w: 1260, h: 682 },
    pal,
    input.lang
  );

  const listX = 1404;
  const listY = 504;
  const listW = STUDIO_WIDTH - listX - 108;
  const listH = 682;

  drawRoundedRect(ctx, listX, listY, listW, listH, 30);
  ctx.fillStyle = pal.surface;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.fillStyle = pal.textPrimary;
  ctx.font = '900 28px Cairo, sans-serif';
  ctx.fillText(
    isAr ? 'أبرز 5 ستريمرز في الفترة' : 'Top 5 Streamers in Range',
    isAr ? listX + listW - 36 : listX + 36,
    listY + 54
  );

  input.topStreamers.slice(0, 5).forEach((st, idx) => {
    const ry = listY + 94 + idx * 114;
    const rankColor = idx === 0 ? pal.amber : idx === 1 ? '#C9A8FF' : pal.emerald;
    drawRoundedRect(ctx, listX + 26, ry, listW - 52, 98, 20);
    ctx.fillStyle = pal.surfaceAlt;
    ctx.fill();

    drawCircularAvatar(
      ctx,
      avatars[idx] || null,
      st.displayName,
      listX + 80,
      ry + 49,
      30,
      rankColor,
      pal
    );

    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.textPrimary;
    ctx.font = '800 24px Cairo, sans-serif';
    ctx.fillText(`#${idx + 1}  ${st.displayName.slice(0, 20)}`, listX + 128, ry + 38);

    ctx.fillStyle = pal.textMuted;
    ctx.font = '700 18px ui-monospace, monospace';
    ctx.fillText(`${st.liveHours.toFixed(1)}h live`, listX + 128, ry + 70);

    ctx.textAlign = 'right';
    ctx.fillStyle = rankColor;
    ctx.font = '900 26px ui-monospace, monospace';
    ctx.fillText(`${st.peakViewers.toLocaleString()}`, listX + listW - 46, ry + 48);
  });

  drawStudioFooter(
    ctx,
    `RESPECT ZONE · ${input.from} -> ${input.to}`,
    '2400×1350 ULTRA-HD EXPORT',
    pal
  );
  return canvas;
}

export async function downloadStudioCanvasPng(
  canvas: HTMLCanvasElement,
  filename: string,
  shareTitle?: string
): Promise<void> {
  await new Promise<void>((resolve) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        resolve();
        return;
      }
      if (shareTitle && navigator.canShare) {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ title: shareTitle, files: [file] });
            resolve();
            return;
          } catch {
            // fallback download
          }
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

export async function copyStudioCanvasToClipboard(canvas: HTMLCanvasElement): Promise<boolean> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    return false;
  }
  return new Promise<boolean>((resolve) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        resolve(true);
      } catch {
        resolve(false);
      }
    }, 'image/png');
  });
}
