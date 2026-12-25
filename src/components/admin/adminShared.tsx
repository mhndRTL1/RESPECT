import React, { useEffect, useState } from 'react';
import { CustomImagePlacement, Language, SiteConfig, ThemeMode } from '../../types';

export type AdminTab =
  | 'overview'
  | 'brand'
  | 'media'
  | 'theme'
  | 'modules'
  | 'player'
  | 'scripts'
  | 'catalog'
  | 'users'
  | 'community'
  | 'notifications';

export interface BroadcastRecord {
  id: string;
  title: string;
  body: string;
  senderUid: string;
  createdAt: string;
}

export interface HealthReport {
  ok: boolean;
  service: string;
  proxyUrl?: string;
  rosterSize?: number;
  workerConfigured?: boolean;
  proxyChain?: string[];
  aiConfigured: boolean;
  timestamp: string;
}

export const COLOR_PRESETS: {
  id: string;
  nameAr: string;
  nameEn: string;
  primary: string;
  secondary: string;
}[] = [
  { id: 'royal', nameAr: 'ريسبكت الرسمي (نيون بنفسجي)', nameEn: 'Respect Official Violet', primary: '#7A00FF', secondary: '#8C00FF' },
  { id: 'amethyst', nameAr: 'جمشت نيون', nameEn: 'Neon Amethyst', primary: '#7C3AED', secondary: '#E879F9' },
  { id: 'crown', nameAr: 'ملكي ذهبي', nameEn: 'Imperial Gold', primary: '#6D28D9', secondary: '#F59E0B' },
  { id: 'cosmic', nameAr: 'بنفسجي سماوي', nameEn: 'Cosmic Iris', primary: '#5B21B6', secondary: '#38BDF8' },
  { id: 'magenta', nameAr: 'أرجواني متوهج', nameEn: 'Velvet Magenta', primary: '#86198F', secondary: '#EC4899' },
  { id: 'emerald', nameAr: 'زمردي حديث', nameEn: 'Emerald Mint', primary: '#059669', secondary: '#34D399' },
  { id: 'crimson', nameAr: 'ياقوتي حاد', nameEn: 'Ruby Crimson', primary: '#BE123C', secondary: '#FB7185' },
  { id: 'ocean', nameAr: 'أزرق سيبراني', nameEn: 'Cyber Sapphire', primary: '#0284C7', secondary: '#22D3EE' },
];

export const ANNOUNCEMENT_TEMPLATES = [
  {
    id: 'event',
    labelAr: 'بث بطولة خاصة',
    labelEn: 'Tournament Live',
    ar: 'بطولة RESPECT الكبرى مباشرة الآن — لا تفوّت التحدي وشاركنا التصويت الحي!',
    en: 'RESPECT Grand Tournament is LIVE now — join the action and vote in the live poll!',
    type: 'gold' as const,
  },
  {
    id: 'upgrade',
    labelAr: 'تحديث المنصة',
    labelEn: 'Platform Upgrade',
    ar: 'تم إطلاق مشغّل RESPECT الذكي الجديد بدعم الترجيع ورفع الصوت واللقطات الفورية.',
    en: 'New RESPECT Smart Player launched with DVR scrub, Audio Boost, and instant snapshots.',
    type: 'royal' as const,
  },
  {
    id: 'notice',
    labelAr: 'تنبيه هام',
    labelEn: 'Important Notice',
    ar: 'تنبيه: يرجى الالتزام بقوانين المحادثة العامة واحترام جميع الأعضاء.',
    en: 'Notice: Please follow community chat guidelines and respect all viewers.',
    type: 'warning' as const,
  },
];

export const CSS_SCRIPT_PRESETS: {
  id: string;
  labelAr: string;
  labelEn: string;
  css: string;
}[] = [
  {
    id: 'neon_edges',
    labelAr: 'حواف نيون مضيئة',
    labelEn: 'Neon Rim Cards',
    css: `.rf-card-cinematic:hover { box-shadow: 0 0 28px -4px var(--rf-secondary), inset 0 0 0 1px rgba(255,255,255,0.18); }`,
  },
  {
    id: 'ultra_sharp',
    labelAr: 'زوايا حادة احترافية',
    labelEn: 'Esports Sharp Edges',
    css: `.rf-surface, .rf-surface-soft, .rf-btn-primary { border-radius: 10px !important; }`,
  },
  {
    id: 'gold_vip',
    labelAr: 'هالة ذهبية VIP',
    labelEn: 'Gold VIP Glow',
    css: `.rf-logo-text { filter: drop-shadow(0 0 12px rgba(245, 158, 11, 0.45)); }`,
  },
  {
    id: 'minimal_cinema',
    labelAr: 'تعتيم سينمائي عميق',
    labelEn: 'Deep Cinema Contrast',
    css: `.dark .rf-surface { background: #1A191E !important; border-color: rgba(201, 168, 255, 0.22) !important; }`,
  },
];

export const IMAGE_PLACEMENT_OPTIONS: {
  id: CustomImagePlacement;
  labelAr: string;
  labelEn: string;
}[] = [
  { id: 'hidden', labelAr: 'مخفي (معطّل)', labelEn: 'Hidden (Disabled)' },
  { id: 'above_hero', labelAr: 'أعلى الصفحة الرئيسية (فوق الهيرو)', labelEn: 'Top of Home (Above Hero)' },
  { id: 'below_hero', labelAr: 'أسفل الهيرو مباشرة', labelEn: 'Below Hero Spotlight' },
  { id: 'above_grid', labelAr: 'أعلى دليل القنوات', labelEn: 'Above Channel Directory' },
  { id: 'below_grid', labelAr: 'أسفل دليل القنوات', labelEn: 'Below Channel Directory' },
  { id: 'sidebar_bottom', labelAr: 'أسفل الشريط الجانبي (سطح المكتب)', labelEn: 'Sidebar Bottom (Desktop)' },
  { id: 'above_player', labelAr: 'أعلى المشغّل مباشرة', labelEn: 'Above Video Player' },
  { id: 'below_player', labelAr: 'أسفل المشغّل مباشرة', labelEn: 'Below Video Player' },
  { id: 'floating_corner', labelAr: 'صورة/ملصق عائم على الشاشة', labelEn: 'Floating Screen Badge' },
];

export function sanitizeTagList(items: string[] | undefined, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeColor(val: unknown, fallback: string): string {
  const clean = typeof val === 'string' ? val.trim().slice(0, 20) : '';
  return clean.length >= 4 && clean.length <= 20 ? clean : fallback;
}

export function sanitizeMediaUrl(val: unknown, maxLen = 55000): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/assets/')) return trimmed;
  if (/^\/api\/media\/[a-zA-Z0-9_-]{3,80}$/.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function sanitizeExternalUrl(val: unknown, maxLen = 300): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, maxLen);
  if (!trimmed) return '';
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return '';
}

export function sanitizeCustomCss(val: unknown, maxLen = 4000): string {
  if (typeof val !== 'string') return '';
  let clean = val.slice(0, maxLen);
  clean = clean
    .replace(/<\s*\/?\s*style[^>]*>/gi, '')
    .replace(/<\s*\/?\s*script[^>]*>/gi, '')
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/expression\s*\(/gi, '/* blocked */(')
    .replace(/javascript\s*:/gi, '/* blocked */:')
    .replace(/vbscript\s*:/gi, '/* blocked */:')
    .replace(/behavior\s*:/gi, '/* blocked */:')
    .replace(/-moz-binding\s*:/gi, '/* blocked */:')
    .replace(/data\s*:\s*text\//gi, '/* blocked */');
  return clean;
}

export function sanitizeAnalyticsId(val: unknown, kind: 'ga' | 'gtm'): string {
  if (typeof val !== 'string') return '';
  const clean = val.trim().toUpperCase().slice(0, 24);
  if (!clean) return '';
  if (kind === 'ga') return /^G-[A-Z0-9]{6,16}$/.test(clean) ? clean : '';
  return /^GTM-[A-Z0-9]{4,14}$/.test(clean) ? clean : '';
}

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 960,
  maxChars = 48000
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file'));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
  canvas.width = Math.max(16, Math.round(img.width * ratio));
  canvas.height = Math.max(16, Math.round(img.height * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const mime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
  for (const quality of [0.82, 0.68, 0.54, 0.4]) {
    const out = canvas.toDataURL(mime, quality);
    if (out.length <= maxChars) {
      return sanitizeMediaUrl(out, maxChars) || out;
    }
  }
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = Math.max(16, Math.round(canvas.width * 0.6));
  smallCanvas.height = Math.max(16, Math.round(canvas.height * 0.6));
  const smallCtx = smallCanvas.getContext('2d');
  if (!smallCtx) throw new Error('Image too large');
  smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
  const fallback = smallCanvas.toDataURL('image/jpeg', 0.55);
  if (fallback.length <= maxChars) return fallback;
  throw new Error('Image still exceeds 48KB limit after compression — use an https:// URL instead.');
}

const VALID_PLACEMENTS: CustomImagePlacement[] = [
  'hidden',
  'above_hero',
  'below_hero',
  'above_grid',
  'below_grid',
  'sidebar_bottom',
  'above_player',
  'below_player',
  'floating_corner',
];

function normalizePlacement(val: unknown): CustomImagePlacement {
  return VALID_PLACEMENTS.includes(val as CustomImagePlacement)
    ? (val as CustomImagePlacement)
    : 'hidden';
}

const LEGACY_SITE_NAMES = new Set(['RESPECT LIVE', 'RESPECT FANS', 'RESPECT COMMUNITY']);

export function normalizeLegacyBrandText(value: string): string {
  return value
    .replace(/\bRESPECT[\s_-]?LIVE\b/gi, 'RESPECT ZONE')
    .replace(/\bRESPECT[\s_-]?FANS\b/gi, 'RESPECT ZONE')
    .replace(/\bRESPECT[\s_-]?COMMUNITY\b/gi, 'RESPECT ZONE')
    .replace(/respect-self\.vercel\.app/gi, 'respect-zone.vercel.app')
    .replace(/ريسبكت لايف/g, 'RESPECT ZONE');
}

export function normalizeSiteConfigForm(cfg: SiteConfig): SiteConfig {
  const defaultTheme: ThemeMode =
    cfg.defaultTheme === 'light' || cfg.defaultTheme === 'auto' ? cfg.defaultTheme : 'dark';
  const defaultLanguage: Language = cfg.defaultLanguage === 'en' ? 'en' : 'ar';
  const cardDensity: 'comfortable' | 'compact' =
    cfg.cardDensity === 'compact' ? 'compact' : 'comfortable';
  const defaultHomeSort: 'viewers' | 'recent' =
    cfg.defaultHomeSort === 'recent' ? 'recent' : 'viewers';
  const announcementType: 'royal' | 'warning' | 'gold' =
    cfg.announcementType === 'warning' || cfg.announcementType === 'gold'
      ? cfg.announcementType
      : 'royal';

  const fontBody: NonNullable<SiteConfig['fontBody']> =
    cfg.fontBody === 'Cairo' ||
    cfg.fontBody === 'IBM Plex Sans Arabic' ||
    cfg.fontBody === 'system'
      ? cfg.fontBody
      : 'Tajawal';

  const defaultView: NonNullable<SiteConfig['defaultView']> =
    cfg.defaultView === 'player' ||
    cfg.defaultView === 'stats' ||
    cfg.defaultView === 'favorites'
      ? cfg.defaultView
      : 'home';

  const cardThumbAspect: NonNullable<SiteConfig['cardThumbAspect']> =
    cfg.cardThumbAspect === '4/3' || cfg.cardThumbAspect === '21/9'
      ? cfg.cardThumbAspect
      : '16/9';

  const cardWatermarkCorner: NonNullable<SiteConfig['cardWatermarkCorner']> =
    cfg.cardWatermarkCorner === 'top-start' ||
    cfg.cardWatermarkCorner === 'top-end' ||
    cfg.cardWatermarkCorner === 'bottom-end'
      ? cfg.cardWatermarkCorner
      : 'bottom-start';

  const rawSiteName = String(cfg.siteName || '').trim().slice(0, 60);
  const siteName =
    !rawSiteName || LEGACY_SITE_NAMES.has(rawSiteName.toUpperCase())
      ? 'RESPECT ZONE'
      : normalizeLegacyBrandText(rawSiteName);

  return {
    siteName,
    taglineAr: normalizeLegacyBrandText(String(cfg.taglineAr || '')).slice(0, 140),
    taglineEn: normalizeLegacyBrandText(String(cfg.taglineEn || '')).slice(0, 140),
    heroBadgeAr: normalizeLegacyBrandText(String(cfg.heroBadgeAr || '')).slice(0, 80),
    heroBadgeEn: normalizeLegacyBrandText(String(cfg.heroBadgeEn || '')).slice(0, 80),
    heroTitleAr: String(cfg.heroTitleAr || '').slice(0, 140),
    heroTitleEn: String(cfg.heroTitleEn || '').slice(0, 140),
    heroChannelSlug: String(cfg.heroChannelSlug || '').slice(0, 64),
    footerTextAr: normalizeLegacyBrandText(String(cfg.footerTextAr || '')).slice(0, 180),
    footerTextEn: normalizeLegacyBrandText(String(cfg.footerTextEn || '')).slice(0, 180),
    accentColor: normalizeColor(cfg.accentColor, '#7A00FF'),
    secondaryColor: normalizeColor(cfg.secondaryColor, '#8C00FF'),
    defaultTheme,
    defaultLanguage,
    cardDensity,
    streamsPerRow: clampInt(cfg.streamsPerRow, 2, 5, 4),
    defaultHomeSort,
    enableGlass: cfg.enableGlass !== false,
    enableAnimations: cfg.enableAnimations !== false,
    announcementAr: String(cfg.announcementAr || '').slice(0, 240),
    announcementEn: String(cfg.announcementEn || '').slice(0, 240),
    announcementType,
    announcementLink: String(cfg.announcementLink || '').slice(0, 300),
    enableChat: cfg.enableChat !== false,
    enableKickWsChat: cfg.enableKickWsChat !== false,
    enableMultiView: cfg.enableMultiView !== false,
    maxMultiViewSlots: clampInt(cfg.maxMultiViewSlots, 2, 4, 4),
    enableStats: cfg.enableStats !== false,
    enableReplays: cfg.enableReplays !== false,
    enablePolls: cfg.enablePolls !== false,
    enableAiMood: cfg.enableAiMood !== false,
    enableSearch: cfg.enableSearch !== false,
    enableManualAdd: cfg.enableManualAdd !== false,
    enableNotifications: cfg.enableNotifications !== false,
    enableFavorites: cfg.enableFavorites !== false,
    enableAboutPage: cfg.enableAboutPage !== false,
    enableTranslation: cfg.enableTranslation !== false,
    enableCaptions: cfg.enableCaptions !== false,
    showHeroSpotlight: cfg.showHeroSpotlight !== false,
    showTrendingRow: cfg.showTrendingRow !== false,
    showCategoriesBar: cfg.showCategoriesBar !== false,
    showFeaturedRow: cfg.showFeaturedRow !== false,
    showContinueWatching: cfg.showContinueWatching !== false,
    showViewerCounts: cfg.showViewerCounts !== false,
    allowRegistration: cfg.allowRegistration !== false,
    guestCanWatch: cfg.guestCanWatch !== false,
    playerDefaultQuality: String(cfg.playerDefaultQuality || '').trim().slice(0, 20) || 'Auto',
    playerDefaultAspect: cfg.playerDefaultAspect === 'cover' ? 'cover' : 'contain',
    enableDvrSeek: cfg.enableDvrSeek !== false,
    enablePlaybackSpeed: cfg.enablePlaybackSpeed !== false,
    enableAudioBoost: cfg.enableAudioBoost !== false,
    enableFrameSnapshot: cfg.enableFrameSnapshot !== false,
    enableSleepTimer: cfg.enableSleepTimer !== false,
    enableMiniPlayer: cfg.enableMiniPlayer !== false,
    showStreamTelemetry: cfg.showStreamTelemetry !== false,
    autoReconnectLimit: clampInt(cfg.autoReconnectLimit, 0, 20, 8),
    chatSlowModeSec: clampInt(cfg.chatSlowModeSec, 0, 120, 0),
    chatMaxLength: clampInt(cfg.chatMaxLength, 40, 300, 260),
    linksAllowedInChat: cfg.linksAllowedInChat !== false,
    blockedWords: sanitizeTagList(cfg.blockedWords, 60, 40),
    hiddenCategories: sanitizeTagList(cfg.hiddenCategories, 40, 60),
    blockedChannels: sanitizeTagList(cfg.blockedChannels, 80, 64),
    maintenanceMode: Boolean(cfg.maintenanceMode),
    maintenanceMessageAr: String(cfg.maintenanceMessageAr || '').slice(0, 300),
    maintenanceMessageEn: String(cfg.maintenanceMessageEn || '').slice(0, 300),

    // استوديو الصور والوسائط (site_config/media)
    logoImageUrl: sanitizeMediaUrl(cfg.logoImageUrl),
    logoFit: cfg.logoFit === 'cover' ? 'cover' : 'contain',
    logoScale: clampInt(cfg.logoScale, 50, 200, 100),
    logoRadius: clampInt(cfg.logoRadius, 0, 50, 12),

    heroBgUrl: sanitizeMediaUrl(cfg.heroBgUrl),
    heroBgMode: cfg.heroBgMode === 'override' ? 'override' : 'fallback',
    heroBgFit: cfg.heroBgFit === 'contain' ? 'contain' : 'cover',
    heroBgPosX: clampInt(cfg.heroBgPosX, 0, 100, 50),
    heroBgPosY: clampInt(cfg.heroBgPosY, 0, 100, 50),
    heroBgScale: clampInt(cfg.heroBgScale, 100, 200, 100),
    heroBgOpacity: clampInt(cfg.heroBgOpacity, 10, 100, 55),
    heroBgBlur: clampInt(cfg.heroBgBlur, 0, 24, 0),
    heroBgBrightness: clampInt(cfg.heroBgBrightness, 40, 160, 100),
    heroKenBurns: cfg.heroKenBurns !== false,

    pageBgUrl: sanitizeMediaUrl(cfg.pageBgUrl),
    pageBgPosX: clampInt(cfg.pageBgPosX, 0, 100, 50),
    pageBgPosY: clampInt(cfg.pageBgPosY, 0, 100, 50),
    pageBgOpacity: clampInt(cfg.pageBgOpacity, 0, 80, 22),
    pageBgBlur: clampInt(cfg.pageBgBlur, 0, 32, 4),
    pageBgFixed: cfg.pageBgFixed !== false,

    playerStageBgUrl: sanitizeMediaUrl(cfg.playerStageBgUrl),
    playerStagePosX: clampInt(cfg.playerStagePosX, 0, 100, 50),
    playerStagePosY: clampInt(cfg.playerStagePosY, 0, 100, 50),
    playerStageOpacity: clampInt(cfg.playerStageOpacity, 10, 100, 35),

    cardThumbAspect,
    cardThumbFit: cfg.cardThumbFit === 'contain' ? 'contain' : 'cover',
    cardThumbPosX: clampInt(cfg.cardThumbPosX, 0, 100, 50),
    cardThumbPosY: clampInt(cfg.cardThumbPosY, 0, 100, 50),
    cardThumbBrightness: clampInt(cfg.cardThumbBrightness, 60, 140, 100),
    cardWatermarkUrl: sanitizeMediaUrl(cfg.cardWatermarkUrl),
    cardWatermarkCorner,
    cardWatermarkSize: clampInt(cfg.cardWatermarkSize, 16, 72, 28),

    customImg1Url: sanitizeMediaUrl(cfg.customImg1Url),
    customImg1Placement: normalizePlacement(cfg.customImg1Placement),
    customImg1Link: sanitizeExternalUrl(cfg.customImg1Link),
    customImg1Width: clampInt(cfg.customImg1Width, 10, 100, 100),
    customImg1Height: clampInt(cfg.customImg1Height, 48, 480, 130),
    customImg1Align: cfg.customImg1Align === 'start' || cfg.customImg1Align === 'end' ? cfg.customImg1Align : 'center',
    customImg1PosX: clampInt(cfg.customImg1PosX, 0, 100, 50),
    customImg1PosY: clampInt(cfg.customImg1PosY, 0, 100, 50),
    customImg1OffsetX: clampInt(cfg.customImg1OffsetX, -120, 120, 0),
    customImg1OffsetY: clampInt(cfg.customImg1OffsetY, -120, 120, 0),
    customImg1Radius: clampInt(cfg.customImg1Radius, 0, 48, 20),
    customImg1Opacity: clampInt(cfg.customImg1Opacity, 10, 100, 100),
    customImg1Fit: cfg.customImg1Fit === 'contain' ? 'contain' : 'cover',

    customImg2Url: sanitizeMediaUrl(cfg.customImg2Url),
    customImg2Placement: normalizePlacement(cfg.customImg2Placement),
    customImg2Link: sanitizeExternalUrl(cfg.customImg2Link),
    customImg2Width: clampInt(cfg.customImg2Width, 10, 100, 100),
    customImg2Height: clampInt(cfg.customImg2Height, 48, 480, 130),
    customImg2Align: cfg.customImg2Align === 'start' || cfg.customImg2Align === 'end' ? cfg.customImg2Align : 'center',
    customImg2PosX: clampInt(cfg.customImg2PosX, 0, 100, 50),
    customImg2PosY: clampInt(cfg.customImg2PosY, 0, 100, 50),
    customImg2OffsetX: clampInt(cfg.customImg2OffsetX, -120, 120, 0),
    customImg2OffsetY: clampInt(cfg.customImg2OffsetY, -120, 120, 0),
    customImg2Radius: clampInt(cfg.customImg2Radius, 0, 48, 20),
    customImg2Opacity: clampInt(cfg.customImg2Opacity, 10, 100, 100),
    customImg2Fit: cfg.customImg2Fit === 'contain' ? 'contain' : 'cover',

    // محرك السكربتات والتخصيص الآمن (site_config/scripts)
    scriptStreamPoller: cfg.scriptStreamPoller !== false,
    pollIntervalSec: clampInt(cfg.pollIntervalSec, 20, 300, 90),
    scriptHlsLowLatency: Boolean(cfg.scriptHlsLowLatency),
    hlsMaxBufferSec: clampInt(cfg.hlsMaxBufferSec, 15, 90, 45),
    scriptHotkeys: cfg.scriptHotkeys !== false,
    scriptSoundFx: cfg.scriptSoundFx !== false,
    scriptLiveDocTitle: cfg.scriptLiveDocTitle !== false,
    scriptRightClickGuard: Boolean(cfg.scriptRightClickGuard),
    scriptAutoSnapshot: cfg.scriptAutoSnapshot !== false,
    scriptKickStatusSync: cfg.scriptKickStatusSync !== false,
    scriptSmoothScroll: cfg.scriptSmoothScroll !== false,
    scriptReducedMotionForce: Boolean(cfg.scriptReducedMotionForce),
    gaMeasurementId: sanitizeAnalyticsId(cfg.gaMeasurementId, 'ga'),
    gtmContainerId: sanitizeAnalyticsId(cfg.gtmContainerId, 'gtm'),
    customCss: sanitizeCustomCss(cfg.customCss),
    fontBody,
    fontScalePct: clampInt(cfg.fontScalePct, 55, 125, 100),
    globalRadiusPx: clampInt(cfg.globalRadiusPx, 0, 32, 18),
    glassBlurPx: clampInt(cfg.glassBlurPx, 0, 36, 20),
    pageMaxWidthPx: clampInt(cfg.pageMaxWidthPx, 1080, 1680, 1280),

    // الشريط الإخباري، الروابط المخصصة، SEO وسلوك البدء (site_config/advanced)
    tickerEnabled: Boolean(cfg.tickerEnabled),
    tickerTextAr: String(cfg.tickerTextAr || '').slice(0, 300),
    tickerTextEn: String(cfg.tickerTextEn || '').slice(0, 300),
    tickerSpeedSec: clampInt(cfg.tickerSpeedSec, 10, 60, 24),
    defaultView,
    hideOfflineChannels: Boolean(cfg.hideOfflineChannels),
    offlineCardOpacity: clampInt(cfg.offlineCardOpacity, 30, 100, 88),
    offlineGrayscale: cfg.offlineGrayscale !== false,
    seoTitle: normalizeLegacyBrandText(String(cfg.seoTitle || '')).slice(0, 100),
    seoDescription: normalizeLegacyBrandText(String(cfg.seoDescription || '')).slice(0, 240),
    themeMetaColor: normalizeColor(cfg.themeMetaColor || cfg.accentColor, '#7A00FF'),
    customLink1Label: String(cfg.customLink1Label || '').slice(0, 40),
    customLink1Url: sanitizeExternalUrl(cfg.customLink1Url),
    customLink2Label: String(cfg.customLink2Label || '').slice(0, 40),
    customLink2Url: sanitizeExternalUrl(cfg.customLink2Url),
    customLink3Label: String(cfg.customLink3Label || '').slice(0, 40),
    customLink3Url: sanitizeExternalUrl(cfg.customLink3Url),
    siteWatermarkText: String(cfg.siteWatermarkText || '').slice(0, 60),
    heroCtaLabelAr: String(cfg.heroCtaLabelAr || '').slice(0, 40),
    heroCtaLabelEn: String(cfg.heroCtaLabelEn || '').slice(0, 40),
  };
}

export type SiteConfigSectionId =
  | 'global'
  | 'branding'
  | 'appearance'
  | 'modules'
  | 'player'
  | 'media_brand'
  | 'media_stage'
  | 'media_slot1'
  | 'media_slot2'
  | 'scripts'
  | 'advanced';

export const SITE_CONFIG_SECTIONS: readonly SiteConfigSectionId[] = [
  'global',
  'branding',
  'appearance',
  'modules',
  'player',
  'media_brand',
  'media_stage',
  'media_slot1',
  'media_slot2',
  'scripts',
  'advanced',
] as const;

export interface SiteConfigSectionPayloads {
  global: {
    siteName: string;
    announcementAr: string;
    announcementEn: string;
    accentColor: string;
    enableChat: boolean;
    enableMultiView: boolean;
    enableStats: boolean;
    enableReplays: boolean;
    enablePolls: boolean;
    maintenanceMode: boolean;
    maintenanceMessageAr: string;
    maintenanceMessageEn: string;
  };
  branding: {
    taglineAr: string;
    taglineEn: string;
    heroBadgeAr: string;
    heroBadgeEn: string;
    heroTitleAr: string;
    heroTitleEn: string;
    heroChannelSlug: string;
    footerTextAr: string;
    footerTextEn: string;
    announcementType: 'royal' | 'warning' | 'gold';
    announcementLink: string;
  };
  appearance: {
    secondaryColor: string;
    defaultTheme: ThemeMode;
    defaultLanguage: Language;
    cardDensity: 'comfortable' | 'compact';
    streamsPerRow: number;
    defaultHomeSort: 'viewers' | 'recent';
    enableGlass: boolean;
    enableAnimations: boolean;
  };
  modules: {
    enableKickWsChat: boolean;
    maxMultiViewSlots: number;
    enableAiMood: boolean;
    enableSearch: boolean;
    enableManualAdd: boolean;
    enableNotifications: boolean;
    enableFavorites: boolean;
    enableAboutPage: boolean;
    enableTranslation: boolean;
    showHeroSpotlight: boolean;
    showTrendingRow: boolean;
    showCategoriesBar: boolean;
    showFeaturedRow: boolean;
    showContinueWatching: boolean;
    showViewerCounts: boolean;
    allowRegistration: boolean;
    guestCanWatch: boolean;
  };
  player: {
    playerDefaultQuality: string;
    playerDefaultAspect: 'contain' | 'cover';
    enableDvrSeek: boolean;
    enablePlaybackSpeed: boolean;
    enableAudioBoost: boolean;
    enableFrameSnapshot: boolean;
    enableSleepTimer: boolean;
    enableMiniPlayer: boolean;
    enableCaptions: boolean;
    showStreamTelemetry: boolean;
    autoReconnectLimit: number;
    chatSlowModeSec: number;
    chatMaxLength: number;
    linksAllowedInChat: boolean;
    blockedWords: string[];
    hiddenCategories: string[];
    blockedChannels: string[];
  };
  media_brand: {
    logoImageUrl: string;
    logoFit: 'contain' | 'cover';
    logoScale: number;
    logoRadius: number;
    heroBgUrl: string;
    heroBgMode: 'fallback' | 'override';
    heroBgFit: 'cover' | 'contain';
    heroBgPosX: number;
    heroBgPosY: number;
    heroBgScale: number;
    heroBgOpacity: number;
    heroBgBlur: number;
    heroBgBrightness: number;
    heroKenBurns: boolean;
  };
  media_stage: {
    pageBgUrl: string;
    pageBgPosX: number;
    pageBgPosY: number;
    pageBgOpacity: number;
    pageBgBlur: number;
    pageBgFixed: boolean;
    playerStageBgUrl: string;
    playerStagePosX: number;
    playerStagePosY: number;
    playerStageOpacity: number;
    cardThumbAspect: '16/9' | '4/3' | '21/9';
    cardThumbFit: 'cover' | 'contain';
    cardThumbPosX: number;
    cardThumbPosY: number;
    cardThumbBrightness: number;
    cardWatermarkUrl: string;
    cardWatermarkCorner: 'top-start' | 'top-end' | 'bottom-start' | 'bottom-end';
    cardWatermarkSize: number;
  };
  media_slot1: {
    customImg1Url: string;
    customImg1Placement: CustomImagePlacement;
    customImg1Link: string;
    customImg1Width: number;
    customImg1Height: number;
    customImg1Align: 'start' | 'center' | 'end';
    customImg1PosX: number;
    customImg1PosY: number;
    customImg1OffsetX: number;
    customImg1OffsetY: number;
    customImg1Radius: number;
    customImg1Opacity: number;
    customImg1Fit: 'cover' | 'contain';
  };
  media_slot2: {
    customImg2Url: string;
    customImg2Placement: CustomImagePlacement;
    customImg2Link: string;
    customImg2Width: number;
    customImg2Height: number;
    customImg2Align: 'start' | 'center' | 'end';
    customImg2PosX: number;
    customImg2PosY: number;
    customImg2OffsetX: number;
    customImg2OffsetY: number;
    customImg2Radius: number;
    customImg2Opacity: number;
    customImg2Fit: 'cover' | 'contain';
  };
  scripts: {
    scriptStreamPoller: boolean;
    pollIntervalSec: number;
    scriptHlsLowLatency: boolean;
    hlsMaxBufferSec: number;
    scriptHotkeys: boolean;
    scriptSoundFx: boolean;
    scriptLiveDocTitle: boolean;
    scriptRightClickGuard: boolean;
    scriptAutoSnapshot: boolean;
    scriptKickStatusSync: boolean;
    scriptSmoothScroll: boolean;
    scriptReducedMotionForce: boolean;
    gaMeasurementId: string;
    gtmContainerId: string;
    customCss: string;
    fontBody: 'Tajawal' | 'Cairo' | 'IBM Plex Sans Arabic' | 'system';
    fontScalePct: number;
    globalRadiusPx: number;
    glassBlurPx: number;
    pageMaxWidthPx: number;
  };
  advanced: {
    tickerEnabled: boolean;
    tickerTextAr: string;
    tickerTextEn: string;
    tickerSpeedSec: number;
    defaultView: 'home' | 'player' | 'stats' | 'favorites';
    hideOfflineChannels: boolean;
    offlineCardOpacity: number;
    offlineGrayscale: boolean;
    seoTitle: string;
    seoDescription: string;
    themeMetaColor: string;
    customLink1Label: string;
    customLink1Url: string;
    customLink2Label: string;
    customLink2Url: string;
    customLink3Label: string;
    customLink3Url: string;
    siteWatermarkText: string;
    heroCtaLabelAr: string;
    heroCtaLabelEn: string;
  };
}

export function splitSiteConfigSections(cfg: SiteConfig): SiteConfigSectionPayloads {
  const clean = normalizeSiteConfigForm(cfg);
  return {
    global: {
      siteName: clean.siteName,
      announcementAr: clean.announcementAr,
      announcementEn: clean.announcementEn,
      accentColor: clean.accentColor,
      enableChat: clean.enableChat,
      enableMultiView: clean.enableMultiView,
      enableStats: clean.enableStats,
      enableReplays: clean.enableReplays !== false,
      enablePolls: clean.enablePolls !== false,
      maintenanceMode: Boolean(clean.maintenanceMode),
      maintenanceMessageAr: clean.maintenanceMessageAr || '',
      maintenanceMessageEn: clean.maintenanceMessageEn || '',
    },
    branding: {
      taglineAr: clean.taglineAr || '',
      taglineEn: clean.taglineEn || '',
      heroBadgeAr: clean.heroBadgeAr || '',
      heroBadgeEn: clean.heroBadgeEn || '',
      heroTitleAr: clean.heroTitleAr || '',
      heroTitleEn: clean.heroTitleEn || '',
      heroChannelSlug: clean.heroChannelSlug || '',
      footerTextAr: clean.footerTextAr || '',
      footerTextEn: clean.footerTextEn || '',
      announcementType: clean.announcementType || 'royal',
      announcementLink: clean.announcementLink || '',
    },
    appearance: {
      secondaryColor: clean.secondaryColor || '#8C00FF',
      defaultTheme: clean.defaultTheme || 'dark',
      defaultLanguage: clean.defaultLanguage || 'ar',
      cardDensity: clean.cardDensity || 'comfortable',
      streamsPerRow: clampInt(clean.streamsPerRow, 2, 5, 4),
      defaultHomeSort: clean.defaultHomeSort || 'viewers',
      enableGlass: clean.enableGlass !== false,
      enableAnimations: clean.enableAnimations !== false,
    },
    modules: {
      enableKickWsChat: clean.enableKickWsChat !== false,
      maxMultiViewSlots: clampInt(clean.maxMultiViewSlots, 2, 4, 4),
      enableAiMood: clean.enableAiMood !== false,
      enableSearch: clean.enableSearch !== false,
      enableManualAdd: clean.enableManualAdd !== false,
      enableNotifications: clean.enableNotifications !== false,
      enableFavorites: clean.enableFavorites !== false,
      enableAboutPage: clean.enableAboutPage !== false,
      enableTranslation: clean.enableTranslation !== false,
      showHeroSpotlight: clean.showHeroSpotlight !== false,
      showTrendingRow: clean.showTrendingRow !== false,
      showCategoriesBar: clean.showCategoriesBar !== false,
      showFeaturedRow: clean.showFeaturedRow !== false,
      showContinueWatching: clean.showContinueWatching !== false,
      showViewerCounts: clean.showViewerCounts !== false,
      allowRegistration: clean.allowRegistration !== false,
      guestCanWatch: clean.guestCanWatch !== false,
    },
    player: {
      playerDefaultQuality: clean.playerDefaultQuality || 'Auto',
      playerDefaultAspect: clean.playerDefaultAspect === 'cover' ? 'cover' : 'contain',
      enableDvrSeek: clean.enableDvrSeek !== false,
      enablePlaybackSpeed: clean.enablePlaybackSpeed !== false,
      enableAudioBoost: clean.enableAudioBoost !== false,
      enableFrameSnapshot: clean.enableFrameSnapshot !== false,
      enableSleepTimer: clean.enableSleepTimer !== false,
      enableMiniPlayer: clean.enableMiniPlayer !== false,
      enableCaptions: clean.enableCaptions !== false,
      showStreamTelemetry: clean.showStreamTelemetry !== false,
      autoReconnectLimit: clampInt(clean.autoReconnectLimit, 0, 20, 8),
      chatSlowModeSec: clampInt(clean.chatSlowModeSec, 0, 120, 0),
      chatMaxLength: clampInt(clean.chatMaxLength, 40, 300, 260),
      linksAllowedInChat: clean.linksAllowedInChat !== false,
      blockedWords: sanitizeTagList(clean.blockedWords, 60, 40),
      hiddenCategories: sanitizeTagList(clean.hiddenCategories, 40, 60),
      blockedChannels: sanitizeTagList(clean.blockedChannels, 80, 64),
    },
    media_brand: {
      logoImageUrl: clean.logoImageUrl || '',
      logoFit: clean.logoFit === 'cover' ? 'cover' : 'contain',
      logoScale: clean.logoScale ?? 100,
      logoRadius: clean.logoRadius ?? 12,
      heroBgUrl: clean.heroBgUrl || '',
      heroBgMode: clean.heroBgMode === 'override' ? 'override' : 'fallback',
      heroBgFit: clean.heroBgFit === 'contain' ? 'contain' : 'cover',
      heroBgPosX: clean.heroBgPosX ?? 50,
      heroBgPosY: clean.heroBgPosY ?? 50,
      heroBgScale: clean.heroBgScale ?? 100,
      heroBgOpacity: clean.heroBgOpacity ?? 55,
      heroBgBlur: clean.heroBgBlur ?? 0,
      heroBgBrightness: clean.heroBgBrightness ?? 100,
      heroKenBurns: clean.heroKenBurns !== false,
    },
    media_stage: {
      pageBgUrl: clean.pageBgUrl || '',
      pageBgPosX: clean.pageBgPosX ?? 50,
      pageBgPosY: clean.pageBgPosY ?? 50,
      pageBgOpacity: clean.pageBgOpacity ?? 22,
      pageBgBlur: clean.pageBgBlur ?? 4,
      pageBgFixed: clean.pageBgFixed !== false,
      playerStageBgUrl: clean.playerStageBgUrl || '',
      playerStagePosX: clean.playerStagePosX ?? 50,
      playerStagePosY: clean.playerStagePosY ?? 50,
      playerStageOpacity: clean.playerStageOpacity ?? 35,
      cardThumbAspect: clean.cardThumbAspect || '16/9',
      cardThumbFit: clean.cardThumbFit === 'contain' ? 'contain' : 'cover',
      cardThumbPosX: clean.cardThumbPosX ?? 50,
      cardThumbPosY: clean.cardThumbPosY ?? 50,
      cardThumbBrightness: clean.cardThumbBrightness ?? 100,
      cardWatermarkUrl: clean.cardWatermarkUrl || '',
      cardWatermarkCorner: clean.cardWatermarkCorner || 'bottom-start',
      cardWatermarkSize: clean.cardWatermarkSize ?? 28,
    },
    media_slot1: {
      customImg1Url: clean.customImg1Url || '',
      customImg1Placement: clean.customImg1Placement || 'hidden',
      customImg1Link: clean.customImg1Link || '',
      customImg1Width: clean.customImg1Width ?? 100,
      customImg1Height: clean.customImg1Height ?? 130,
      customImg1Align: clean.customImg1Align || 'center',
      customImg1PosX: clean.customImg1PosX ?? 50,
      customImg1PosY: clean.customImg1PosY ?? 50,
      customImg1OffsetX: clean.customImg1OffsetX ?? 0,
      customImg1OffsetY: clean.customImg1OffsetY ?? 0,
      customImg1Radius: clean.customImg1Radius ?? 20,
      customImg1Opacity: clean.customImg1Opacity ?? 100,
      customImg1Fit: clean.customImg1Fit === 'contain' ? 'contain' : 'cover',
    },
    media_slot2: {
      customImg2Url: clean.customImg2Url || '',
      customImg2Placement: clean.customImg2Placement || 'hidden',
      customImg2Link: clean.customImg2Link || '',
      customImg2Width: clean.customImg2Width ?? 100,
      customImg2Height: clean.customImg2Height ?? 130,
      customImg2Align: clean.customImg2Align || 'center',
      customImg2PosX: clean.customImg2PosX ?? 50,
      customImg2PosY: clean.customImg2PosY ?? 50,
      customImg2OffsetX: clean.customImg2OffsetX ?? 0,
      customImg2OffsetY: clean.customImg2OffsetY ?? 0,
      customImg2Radius: clean.customImg2Radius ?? 20,
      customImg2Opacity: clean.customImg2Opacity ?? 100,
      customImg2Fit: clean.customImg2Fit === 'contain' ? 'contain' : 'cover',
    },
    scripts: {
      scriptStreamPoller: clean.scriptStreamPoller !== false,
      pollIntervalSec: clean.pollIntervalSec ?? 90,
      scriptHlsLowLatency: Boolean(clean.scriptHlsLowLatency),
      hlsMaxBufferSec: clean.hlsMaxBufferSec ?? 45,
      scriptHotkeys: clean.scriptHotkeys !== false,
      scriptSoundFx: clean.scriptSoundFx !== false,
      scriptLiveDocTitle: clean.scriptLiveDocTitle !== false,
      scriptRightClickGuard: Boolean(clean.scriptRightClickGuard),
      scriptAutoSnapshot: clean.scriptAutoSnapshot !== false,
      scriptKickStatusSync: clean.scriptKickStatusSync !== false,
      scriptSmoothScroll: clean.scriptSmoothScroll !== false,
      scriptReducedMotionForce: Boolean(clean.scriptReducedMotionForce),
      gaMeasurementId: clean.gaMeasurementId || '',
      gtmContainerId: clean.gtmContainerId || '',
      customCss: clean.customCss || '',
      fontBody: clean.fontBody || 'Tajawal',
      fontScalePct: clean.fontScalePct ?? 100,
      globalRadiusPx: clean.globalRadiusPx ?? 18,
      glassBlurPx: clean.glassBlurPx ?? 20,
      pageMaxWidthPx: clean.pageMaxWidthPx ?? 1280,
    },
    advanced: {
      tickerEnabled: Boolean(clean.tickerEnabled),
      tickerTextAr: clean.tickerTextAr || '',
      tickerTextEn: clean.tickerTextEn || '',
      tickerSpeedSec: clean.tickerSpeedSec ?? 24,
      defaultView: clean.defaultView || 'home',
      hideOfflineChannels: Boolean(clean.hideOfflineChannels),
      offlineCardOpacity: clean.offlineCardOpacity ?? 88,
      offlineGrayscale: clean.offlineGrayscale !== false,
      seoTitle: clean.seoTitle || '',
      seoDescription: clean.seoDescription || '',
      themeMetaColor: clean.themeMetaColor || clean.accentColor || '#7A00FF',
      customLink1Label: clean.customLink1Label || '',
      customLink1Url: clean.customLink1Url || '',
      customLink2Label: clean.customLink2Label || '',
      customLink2Url: clean.customLink2Url || '',
      customLink3Label: clean.customLink3Label || '',
      customLink3Url: clean.customLink3Url || '',
      siteWatermarkText: clean.siteWatermarkText || '',
      heroCtaLabelAr: clean.heroCtaLabelAr || '',
      heroCtaLabelEn: clean.heroCtaLabelEn || '',
    },
  };
}

export function mergeSiteConfigSections(
  sections: Partial<Record<SiteConfigSectionId, Record<string, unknown>>>,
  defaults: SiteConfig
): SiteConfig {
  const combined: Record<string, unknown> = { ...defaults };
  for (const sectionId of SITE_CONFIG_SECTIONS) {
    const raw = sections[sectionId];
    if (raw && typeof raw === 'object') {
      for (const [key, value] of Object.entries(raw)) {
        if (key !== 'updatedAt' && value !== undefined) {
          combined[key] = value;
        }
      }
    }
  }
  return normalizeSiteConfigForm(combined as unknown as SiteConfig);
}

export const AdminToggleRow: React.FC<{
  isAr: boolean;
  value: boolean;
  onToggle: () => void;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}> = ({ isAr, value, onToggle, titleAr, titleEn, descAr, descEn }) => (
  <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl rf-surface-soft">
    <div className="min-w-0">
      <div className="text-xs sm:text-sm font-bold">{isAr ? titleAr : titleEn}</div>
      <div className="text-[11px] text-purple-700/75 dark:text-purple-200/75 leading-relaxed">
        {isAr ? descAr : descEn}
      </div>
    </div>
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={value}
      className={`min-w-[58px] min-h-[34px] px-3 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
        value
          ? 'rf-btn-primary'
          : 'bg-purple-950/10 dark:bg-white/10 text-purple-900/70 dark:text-purple-200/75'
      }`}
    >
      {value ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
    </button>
  </div>
);

/**
 * Lightweight inline two-click guard for destructive actions (zero window.confirm).
 */
export const ConfirmActionButton: React.FC<{
  onConfirm: () => void | Promise<void>;
  confirmLabel: string;
  ariaLabel: string;
  className?: string;
  confirmClassName?: string;
  children: React.ReactNode;
}> = ({
  onConfirm,
  confirmLabel,
  ariaLabel,
  className = 'p-1.5 rounded-xl hover:bg-rose-500/20 text-rose-500 shrink-0',
  confirmClassName = 'px-2.5 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold shrink-0 whitespace-nowrap',
  children,
}) => {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 3500);
    return () => window.clearTimeout(timer);
  }, [armed]);

  if (armed) {
    return (
      <button
        type="button"
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
        className={confirmClassName}
        aria-label={confirmLabel}
      >
        {confirmLabel}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setArmed(true)}
      className={className}
      aria-label={ariaLabel}
    >
      {children}
    </button>
  );
};
