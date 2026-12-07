import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

export type KickSource =
  | 'cloudflare-worker'
  | 'corsproxy'
  | 'allorigins'
  | 'kick-official'
  | 'kick-web'
  | 'unavailable';

export interface KickStreamItem {
  slug: string;
  username: string;
  displayName: string;
  title: string;
  category: string;
  categoryAr: string;
  language: string;
  isLive: boolean;
  viewersCount: number;
  viewerDelta1h: number;
  thumbnailUrl: string;
  playbackUrl: string | null;
  chatroomId: number | null;
  startedAt: string;
  qualities: string[];
  accentTheme: string;
}

const SLUG_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;

function sanitizeSlug(raw: string): string | null {
  const cleaned = raw.trim().replace(/^@/, '').toLowerCase();
  return SLUG_REGEX.test(cleaned) ? cleaned : null;
}

function isPrivateOrLocalHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

// التحقق من صحة رابط Cloudflare Worker المخزن في متغير البيئة ومنع استهداف الشبكة المحلية
function getValidWorkerUrl(): string | null {
  const raw = process.env.KICK_PROXY_WORKER_URL?.trim();
  if (!raw) return null;
  try {
    const sample = raw
      .replace('{url}', encodeURIComponent('https://kick.com'))
      .replace('{username}', 'kick');
    const parsed = new URL(sample);
    if (parsed.protocol !== 'https:' || isPrivateOrLocalHost(parsed.hostname)) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

type WorkerPattern =
  | 'template'
  | 'explicit_param'
  | 'query_url_encoded'
  | 'query_url_raw'
  | 'path_forward'
  | 'path_full_url'
  | 'query_channel'
  | 'query_username'
  | 'path_slug';

let detectedWorkerPattern: WorkerPattern | null = null;

function buildWorkerUrlByPattern(
  workerConfig: string,
  targetKickUrl: string,
  pattern: WorkerPattern,
  slug?: string
): string | null {
  if (pattern === 'template') {
    if (!workerConfig.includes('{url}') && !workerConfig.includes('{username}')) return null;
    let out = workerConfig;
    if (out.includes('{url}')) out = out.replace('{url}', encodeURIComponent(targetKickUrl));
    if (out.includes('{username}') && slug) out = out.replace('{username}', encodeURIComponent(slug));
    return out;
  }

  const parsed = new URL(workerConfig);
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const baseNoTrailing = `${parsed.origin}${cleanPath}`;
  const sep = parsed.search ? '&' : '?';

  if (pattern === 'explicit_param') {
    for (const [k, v] of parsed.searchParams.entries()) {
      if (v === '') {
        const clone = new URL(workerConfig);
        if (k === 'channel' || k === 'username' || k === 'user' || k === 'slug') {
          if (!slug) return null;
          clone.searchParams.set(k, slug);
        } else {
          clone.searchParams.set(k, targetKickUrl);
        }
        return clone.toString();
      }
    }
    return null;
  }

  if (pattern === 'query_url_encoded') {
    const clone = new URL(workerConfig);
    clone.searchParams.set('url', targetKickUrl);
    return clone.toString();
  }

  if (pattern === 'query_url_raw') {
    return `${baseNoTrailing}${parsed.search}${sep}url=${targetKickUrl}`;
  }

  if (pattern === 'path_forward') {
    const target = new URL(targetKickUrl);
    return `${baseNoTrailing}${target.pathname}${target.search}`;
  }

  if (pattern === 'path_full_url') {
    return `${baseNoTrailing}/${targetKickUrl}`;
  }

  if (pattern === 'query_channel') {
    if (!slug) return null;
    const clone = new URL(workerConfig);
    clone.searchParams.set('channel', slug);
    return clone.toString();
  }

  if (pattern === 'query_username') {
    if (!slug) return null;
    const clone = new URL(workerConfig);
    clone.searchParams.set('username', slug);
    return clone.toString();
  }

  if (pattern === 'path_slug') {
    if (!slug) return null;
    return `${baseNoTrailing}/${encodeURIComponent(slug)}`;
  }

  return null;
}

function getWorkerCandidates(
  workerConfig: string,
  targetKickUrl: string,
  slug?: string
): Array<{ pattern: WorkerPattern; url: string }> {
  const orderedPatterns: WorkerPattern[] = [
    'template',
    'explicit_param',
    ...(detectedWorkerPattern ? [detectedWorkerPattern] : []),
    'query_url_encoded',
    'path_forward',
    'path_full_url',
  ];

  const seenPatterns = new Set<WorkerPattern>();
  const seenUrls = new Set<string>();
  const candidates: Array<{ pattern: WorkerPattern; url: string }> = [];

  for (const pattern of orderedPatterns) {
    if (seenPatterns.has(pattern)) continue;
    seenPatterns.add(pattern);
    const built = buildWorkerUrlByPattern(workerConfig, targetKickUrl, pattern, slug);
    if (built && !seenUrls.has(built)) {
      seenUrls.add(built);
      candidates.push({ pattern, url: built });
    }
  }
  return candidates;
}

// التحقق من النطاقات المسموح بها لبروكسي HLS لمنع ثغرات SSRF
function isAllowedHlsUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLocalHost(host)) return null;
    const allowedSuffixes = [
      '.live-video.net',
      '.kick.com',
      '.kick-video.com',
      '.akamaized.net',
      '.cloudfront.net',
      '.cloudflarestream.com',
      '.amazonaws.com',
      '.ivs.rocks',
      '.fastly.net',
      '.mux.dev',
      '.llnwd.net',
      '.edgecastcdn.net',
    ];
    if (!allowedSuffixes.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// الحفاظ على معلمات التوقيع الموقعة (Signed Tokens / CloudFront Policy) أثناء إعادة كتابة روابط M3U8
function resolveSignedHlsUri(uri: string, base: URL, parentUrl: URL): string {
  const resolved = new URL(uri, base);
  if (!uri.includes('?') && parentUrl.search && !resolved.search) {
    resolved.search = parentUrl.search;
  }
  return `/api/hls-proxy?url=${encodeURIComponent(resolved.toString())}`;
}

// ذاكرة تخزين مؤقت خفيفة لطلبات Kick API وتوكن OAuth2 وسجل صعود المشاهدين في آخر 60 دقيقة
const cacheMap = new Map<string, { expiresAt: number; payload: unknown }>();
const CACHE_TTL_MS = 30_000;
let cachedAppToken: { token: string; expiresAt: number } | null = null;
const viewerHistoryMap = new Map<string, Array<{ ts: number; viewers: number }>>();

function trackAndComputeViewerDelta1h(streams: KickStreamItem[]): KickStreamItem[] {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  return streams.map((item) => {
    const entries = viewerHistoryMap.get(item.slug) ?? [];
    const pruned = entries.filter((e) => now - e.ts <= windowMs);
    pruned.push({ ts: now, viewers: item.viewersCount });
    if (pruned.length > 120) {
      pruned.splice(0, pruned.length - 120);
    }
    viewerHistoryMap.set(item.slug, pruned);
    const baseline = pruned[0]?.viewers ?? item.viewersCount;
    return {
      ...item,
      viewerDelta1h: item.viewersCount - baseline,
    };
  });
}

async function getKickBearerToken(): Promise<string | null> {
  const staticToken = process.env.KICK_API_TOKEN?.trim();
  if (staticToken) return staticToken;

  if (cachedAppToken && cachedAppToken.expiresAt > Date.now() + 30_000) {
    return cachedAppToken.token;
  }

  const clientId = process.env.KICK_CLIENT_ID?.trim();
  const clientSecret = process.env.KICK_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    });
    const res = await fetch('https://id.kick.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    const ttlMs = Math.max(60, Number(data.expires_in || 3600)) * 1000;
    cachedAppToken = { token: data.access_token, expiresAt: Date.now() + ttlMs };
    return cachedAppToken.token;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  cacheKey?: string,
  timeoutMs = 3500
): Promise<{ status: number; data: unknown | null; isJson: boolean }> {
  if (cacheKey) {
    const cached = cacheMap.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { status: 200, data: cached.payload, isJson: true };
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    const text = await res.text();
    const trimmed = text.trim();
    let parsed: unknown | null = null;
    let isJson = false;
    if (trimmed) {
      try {
        parsed = JSON.parse(trimmed) as unknown;
        isJson = true;
      } catch {
        isJson = false;
      }
    }
    if (!res.ok) {
      return { status: res.status, data: parsed, isJson };
    }
    if (!trimmed || !isJson) {
      return { status: res.status === 200 ? 502 : res.status, data: null, isJson: false };
    }
    if (cacheKey) {
      cacheMap.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: parsed });
    }
    return { status: res.status, data: parsed, isJson: true };
  } catch {
    return { status: 502, data: null, isJson: false };
  } finally {
    clearTimeout(timeout);
  }
}

const KICK_WEB_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'Kick/1.0',
};

function mapOfficialLivestream(raw: Record<string, unknown>): KickStreamItem | null {
  const slug =
    typeof raw.slug === 'string'
      ? raw.slug
      : typeof raw.broadcaster_user_id === 'number'
        ? String(raw.broadcaster_user_id)
        : '';
  if (!slug) return null;

  const catObj = (raw.category && typeof raw.category === 'object' ? raw.category : null) as Record<
    string,
    unknown
  > | null;
  const viewers = typeof raw.viewer_count === 'number' ? raw.viewer_count : 0;
  const streamTitle =
    typeof raw.stream_title === 'string' && raw.stream_title.trim() ? raw.stream_title : slug;
  const playbackUrl =
    typeof raw.playback_url === 'string' && raw.playback_url.startsWith('https://')
      ? raw.playback_url
      : null;

  return {
    slug,
    username: slug,
    displayName:
      typeof raw.broadcaster_username === 'string'
        ? raw.broadcaster_username
        : typeof raw.slug === 'string'
          ? raw.slug
          : slug,
    title: streamTitle,
    category: typeof catObj?.name === 'string' ? catObj.name : 'Just Chatting',
    categoryAr: typeof catObj?.name === 'string' ? catObj.name : 'Just Chatting',
    language: typeof raw.language === 'string' ? raw.language.slice(0, 2).toLowerCase() : 'en',
    isLive: true,
    viewersCount: viewers,
    viewerDelta1h: 0,
    thumbnailUrl: typeof raw.thumbnail === 'string' ? raw.thumbnail : '',
    playbackUrl,
    chatroomId: null,
    startedAt: typeof raw.started_at === 'string' ? raw.started_at : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

function mapOfficialChannel(raw: Record<string, unknown>): KickStreamItem | null {
  const slug = typeof raw.slug === 'string' ? raw.slug : '';
  if (!slug) return null;
  const stream = (raw.stream && typeof raw.stream === 'object' ? raw.stream : null) as Record<
    string,
    unknown
  > | null;
  const cat = (raw.category && typeof raw.category === 'object' ? raw.category : null) as Record<
    string,
    unknown
  > | null;
  const playbackUrl =
    typeof raw.playback_url === 'string' && raw.playback_url.startsWith('https://')
      ? raw.playback_url
      : typeof stream?.url === 'string' && stream.url.includes('.m3u8')
        ? stream.url
        : null;
  const isLive = Boolean(stream?.is_live);
  const viewers = typeof stream?.viewer_count === 'number' ? stream.viewer_count : 0;

  return {
    slug,
    username: slug,
    displayName: typeof raw.broadcaster_username === 'string' ? raw.broadcaster_username : slug,
    title:
      typeof raw.stream_title === 'string' && raw.stream_title.trim() ? raw.stream_title : slug,
    category: typeof cat?.name === 'string' ? cat.name : 'Just Chatting',
    categoryAr: typeof cat?.name === 'string' ? cat.name : 'Just Chatting',
    language: typeof stream?.language === 'string' ? stream.language.slice(0, 2).toLowerCase() : 'en',
    isLive,
    viewersCount: viewers,
    viewerDelta1h: 0,
    thumbnailUrl:
      typeof stream?.thumbnail === 'string'
        ? stream.thumbnail
        : typeof raw.banner_picture === 'string'
          ? raw.banner_picture
          : '',
    playbackUrl,
    chatroomId: null,
    startedAt: typeof stream?.start_time === 'string' ? stream.start_time : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

function mapKickWebChannel(raw: Record<string, unknown>): KickStreamItem | null {
  const slug = typeof raw.slug === 'string' ? raw.slug : '';
  if (!slug) return null;
  const userObj = (raw.user && typeof raw.user === 'object' ? raw.user : {}) as Record<
    string,
    unknown
  >;
  const ls = (raw.livestream && typeof raw.livestream === 'object' ? raw.livestream : null) as Record<
    string,
    unknown
  > | null;
  const chatroom = (raw.chatroom && typeof raw.chatroom === 'object' ? raw.chatroom : null) as Record<
    string,
    unknown
  > | null;
  const cats = Array.isArray(ls?.categories) ? (ls.categories as Array<Record<string, unknown>>) : [];
  const categoryName = typeof cats[0]?.name === 'string' ? cats[0].name : 'Just Chatting';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<
    string,
    unknown
  > | null;
  const bannerObj = (raw.offline_banner_image && typeof raw.offline_banner_image === 'object'
    ? raw.offline_banner_image
    : null) as Record<string, unknown> | null;
  const thumbUrl =
    (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
    (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
    (typeof bannerObj?.src === 'string' ? bannerObj.src : null) ||
    (typeof userObj.profile_pic === 'string' ? userObj.profile_pic : null) ||
    '';
  const viewers = typeof ls?.viewer_count === 'number' ? ls.viewer_count : 0;
  const playbackUrl =
    typeof raw.playback_url === 'string' && raw.playback_url.startsWith('https://')
      ? raw.playback_url
      : null;

  // إذا كان playback_url فارغاً (null) فالقناة غير متصلة الآن بالبث الحي
  const isLive = Boolean(ls?.is_live) && Boolean(playbackUrl);

  return {
    slug,
    username: slug,
    displayName: typeof userObj.username === 'string' ? userObj.username : slug,
    title: typeof ls?.session_title === 'string' && ls.session_title.trim() ? ls.session_title : slug,
    category: categoryName,
    categoryAr: categoryName,
    language: typeof ls?.language === 'string' ? ls.language.slice(0, 2).toLowerCase() : 'en',
    isLive,
    viewersCount: isLive ? viewers : 0,
    viewerDelta1h: 0,
    thumbnailUrl: thumbUrl,
    playbackUrl,
    chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
    startedAt: typeof ls?.created_at === 'string' ? ls.created_at : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

function mapKickWebFeaturedItem(item: Record<string, unknown>): KickStreamItem | null {
  const channel = (item.channel && typeof item.channel === 'object' ? item.channel : item) as Record<
    string,
    unknown
  >;
  const thumb = (item.thumbnail && typeof item.thumbnail === 'object' ? item.thumbnail : null) as Record<
    string,
    unknown
  > | null;
  const cats = Array.isArray(item.categories) ? (item.categories as Array<Record<string, unknown>>) : [];
  const slug = typeof channel.slug === 'string' ? channel.slug : '';
  if (!slug) return null;
  const viewers = typeof item.viewer_count === 'number' ? item.viewer_count : 0;
  const userObj = (channel.user && typeof channel.user === 'object' ? channel.user : null) as Record<
    string,
    unknown
  > | null;

  return {
    slug,
    username: slug,
    displayName: typeof userObj?.username === 'string' ? userObj.username : slug,
    title: typeof item.session_title === 'string' && item.session_title.trim() ? item.session_title : slug,
    category: typeof cats[0]?.name === 'string' ? cats[0].name : 'Just Chatting',
    categoryAr: typeof cats[0]?.name === 'string' ? cats[0].name : 'Just Chatting',
    language: typeof item.language === 'string' ? item.language.slice(0, 2).toLowerCase() : 'en',
    isLive: true,
    viewersCount: viewers,
    viewerDelta1h: 0,
    thumbnailUrl:
      (typeof thumb?.src === 'string' ? thumb.src : null) ||
      (typeof thumb?.url === 'string' ? thumb.url : null) ||
      (typeof userObj?.profile_pic === 'string' ? userObj.profile_pic : '') ||
      '',
    playbackUrl:
      typeof channel.playback_url === 'string' && channel.playback_url.startsWith('https://')
        ? channel.playback_url
        : null,
    chatroomId: null,
    startedAt: typeof item.created_at === 'string' ? item.created_at : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

function filterAndSortStreams(
  streams: KickStreamItem[],
  langFilter?: string,
  categoryFilter?: string,
  sort?: string
): KickStreamItem[] {
  let result = [...streams];
  if (langFilter && langFilter !== 'all') {
    result = result.filter((s) => s.language.toLowerCase() === langFilter.toLowerCase());
  }
  if (categoryFilter && categoryFilter !== 'all') {
    result = result.filter(
      (s) => s.category.toLowerCase() === categoryFilter.toLowerCase() || s.categoryAr === categoryFilter
    );
  }
  if (sort === 'recent') {
    result.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  } else {
    result.sort((a, b) => b.viewersCount - a.viewersCount);
  }
  return result;
}

function extractThumbnailUrl(rawThumb: unknown, fallback = ''): string {
  if (typeof rawThumb === 'string' && rawThumb.startsWith('https://')) return rawThumb;
  if (rawThumb && typeof rawThumb === 'object') {
    const obj = rawThumb as Record<string, unknown>;
    if (typeof obj.src === 'string' && obj.src.startsWith('https://')) return obj.src;
    if (typeof obj.url === 'string' && obj.url.startsWith('https://')) return obj.url;
  }
  return fallback;
}

// تحويل استجابة /api/v2/channels/{username}/livestream (data.playback_url أو data: null)
function mapKickLivestreamEndpoint(raw: unknown, fallbackSlug: string): KickStreamItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if ('data' in obj && obj.data === null) {
    return {
      slug: fallbackSlug,
      username: fallbackSlug,
      displayName: fallbackSlug,
      title: fallbackSlug,
      category: 'Just Chatting',
      categoryAr: 'Just Chatting',
      language: 'en',
      isLive: false,
      viewersCount: 0,
      viewerDelta1h: 0,
      thumbnailUrl: '',
      playbackUrl: null,
      chatroomId: null,
      startedAt: new Date().toISOString(),
      qualities: ['1080p60', '720p60', '480p', '360p'],
      accentTheme: '#6C2BD9',
    };
  }

  const inner =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : obj;

  if ('livestream' in inner || 'user' in inner) {
    return mapKickWebChannel(inner);
  }

  const playbackUrl =
    typeof inner.playback_url === 'string' && inner.playback_url.startsWith('https://')
      ? inner.playback_url
      : null;

  if (
    !('playback_url' in inner) &&
    !('session_title' in inner) &&
    !('viewer_count' in inner) &&
    !('viewers' in inner)
  ) {
    return null;
  }

  const cats = Array.isArray(inner.categories)
    ? (inner.categories as Array<Record<string, unknown>>)
    : [];
  const catObj =
    inner.category && typeof inner.category === 'object'
      ? (inner.category as Record<string, unknown>)
      : null;
  const catName =
    (typeof catObj?.name === 'string' && catObj.name) ||
    (typeof cats[0]?.name === 'string' && cats[0].name) ||
    'Just Chatting';
  const isLive = Boolean(playbackUrl) && inner.is_live !== false;
  const viewers =
    typeof inner.viewers === 'number'
      ? inner.viewers
      : typeof inner.viewer_count === 'number'
        ? inner.viewer_count
        : 0;

  return {
    slug: fallbackSlug,
    username: fallbackSlug,
    displayName:
      typeof inner.channel_slug === 'string'
        ? inner.channel_slug
        : typeof inner.broadcaster_username === 'string'
          ? inner.broadcaster_username
          : fallbackSlug,
    title:
      typeof inner.session_title === 'string' && inner.session_title.trim()
        ? inner.session_title
        : fallbackSlug,
    category: catName,
    categoryAr: catName,
    language: typeof inner.language === 'string' ? inner.language.slice(0, 2).toLowerCase() : 'en',
    isLive,
    viewersCount: isLive ? viewers : 0,
    viewerDelta1h: 0,
    thumbnailUrl: extractThumbnailUrl(inner.thumbnail),
    playbackUrl,
    chatroomId: null,
    startedAt: typeof inner.created_at === 'string' ? inner.created_at : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

function unwrapWorkerChannelPayload(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if ('slug' in obj || 'playback_url' in obj || 'user' in obj || 'livestream' in obj) {
    return obj;
  }
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    const inner = obj.data as Record<string, unknown>;
    if (
      'slug' in inner ||
      'playback_url' in inner ||
      'user' in inner ||
      'livestream' in inner ||
      'session_title' in inner
    ) {
      return inner;
    }
  }
  return null;
}

// جلب القنوات الحية مع روابط playback_url الحقيقية بسرعة فائقة
async function fetchKickStreamsReal(
  langFilter?: string,
  categoryFilter?: string,
  sort?: string
): Promise<{
  ok: boolean;
  source: KickSource;
  errorCode?: string;
  message?: string;
  streams: KickStreamItem[];
}> {
  const workerUrl = getValidWorkerUrl();
  const featuredTargets =
    langFilter === 'ar'
      ? ['https://kick.com/stream/featured-livestreams/ar']
      : langFilter && langFilter !== 'all'
        ? ['https://kick.com/stream/featured-livestreams/en']
        : [
            'https://kick.com/stream/featured-livestreams/ar',
            'https://kick.com/stream/featured-livestreams/en',
          ];

  // 1. الجلب المباشر السريع من Kick Featured (يحتوي playback_url جاهزاً للتشغيل الفوري) بالتوازي مع الـ Worker
  const directPromise = (async () => {
    const results = await Promise.all(
      featuredTargets.map((ep) =>
        fetchJsonWithTimeout(ep, KICK_WEB_HEADERS, `kick-feat:${ep}`, 2200)
      )
    );
    const merged = new Map<string, KickStreamItem>();
    for (const res of results) {
      const payload = res.data as { data?: Array<Record<string, unknown>> } | null;
      if (res.status === 200 && payload && Array.isArray(payload.data)) {
        for (const raw of payload.data) {
          const item = mapKickWebFeaturedItem(raw);
          if (item && !merged.has(item.slug)) {
            merged.set(item.slug, item);
          }
        }
      }
    }
    if (merged.size > 0) {
      return {
        source: 'kick-web' as KickSource,
        streams: trackAndComputeViewerDelta1h(Array.from(merged.values())),
      };
    }
    throw new Error('direct_featured_miss');
  })();

  const workerPromise = workerUrl
    ? Promise.any(
        getWorkerCandidates(workerUrl, featuredTargets[0]).map(async (candidate) => {
          const workerRes = await fetchJsonWithTimeout(
            candidate.url,
            { Accept: 'application/json' },
            `worker:${candidate.pattern}:${featuredTargets[0]}`,
            1600
          );
          const payload = workerRes.data as { data?: Array<Record<string, unknown>> } | null;
          if (workerRes.status === 200 && payload && Array.isArray(payload.data)) {
            const mapped = trackAndComputeViewerDelta1h(
              payload.data.map(mapKickWebFeaturedItem).filter((x): x is KickStreamItem => x !== null)
            );
            if (mapped.length > 0) {
              detectedWorkerPattern = candidate.pattern;
              return { source: 'cloudflare-worker' as KickSource, streams: mapped };
            }
          }
          throw new Error('worker_streams_miss');
        })
      )
    : Promise.reject(new Error('no_worker'));

  try {
    const winner = await Promise.any([directPromise, workerPromise]);
    return {
      ok: true,
      source: winner.source,
      streams: filterAndSortStreams(winner.streams, langFilter, categoryFilter, sort),
    };
  } catch {
    // متابعة Official API ثم البروكسيات البديلة
  }

  const bearer = await getKickBearerToken();
  if (bearer) {
    const query = new URLSearchParams({
      limit: '25',
      sort: sort === 'recent' ? 'started_at' : 'viewer_count',
    });
    if (langFilter && langFilter !== 'all') query.set('language', langFilter);

    const officialRes = await fetchJsonWithTimeout(
      `https://api.kick.com/public/v1/livestreams?${query.toString()}`,
      {
        Accept: 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      `official:streams:${query.toString()}`,
      2200
    );

    const payload = officialRes.data as { data?: Array<Record<string, unknown>> } | null;
    if (officialRes.status === 200 && payload && Array.isArray(payload.data)) {
      const mapped = trackAndComputeViewerDelta1h(
        payload.data.map(mapOfficialLivestream).filter((x): x is KickStreamItem => x !== null)
      );
      return {
        ok: true,
        source: 'kick-official',
        streams: filterAndSortStreams(mapped, langFilter, categoryFilter, sort),
      };
    }
  }

  const featuredTarget = featuredTargets[0];
  const proxyCandidates: { source: KickSource; url: string }[] = [
    { source: 'corsproxy', url: `https://corsproxy.io/?url=${encodeURIComponent(featuredTarget)}` },
    { source: 'corsproxy', url: `https://corsproxy.io/?${featuredTarget}` },
    { source: 'allorigins', url: `https://api.allorigins.win/raw?url=${encodeURIComponent(featuredTarget)}` },
  ];

  let lastStatus = 502;
  try {
    const winner = await Promise.any(
      proxyCandidates.map(async (c) => {
        const res = await fetchJsonWithTimeout(
          c.url,
          { Accept: 'application/json' },
          `proxy:${c.source}`,
          1800
        );
        lastStatus = res.status;
        const payload = res.data as { data?: Array<Record<string, unknown>> } | null;
        if (res.status === 200 && payload && Array.isArray(payload.data)) {
          const mapped = trackAndComputeViewerDelta1h(
            payload.data.map(mapKickWebFeaturedItem).filter((x): x is KickStreamItem => x !== null)
          );
          if (mapped.length > 0) {
            return { source: c.source, streams: mapped };
          }
        }
        throw new Error('proxy_streams_miss');
      })
    );
    return {
      ok: true,
      source: winner.source,
      streams: filterAndSortStreams(winner.streams, langFilter, categoryFilter, sort),
    };
  } catch {
    return {
      ok: false,
      source: 'unavailable',
      errorCode: lastStatus === 403 ? 'KICK_PROXY_BLOCKED' : 'KICK_UPSTREAM_UNAVAILABLE',
      message: 'تعذر جلب البث المباشر من Kick.com حالياً — تحقق من KICK_PROXY_WORKER_URL أو جرّب إضافة القناة يدوياً.',
      streams: [],
    };
  }
}

// جلب البث المباشر لقناة محددة عبر /api/v2/channels/{username}/livestream واستخراج data.playback_url فوراً
async function fetchKickChannelReal(slug: string): Promise<{
  ok: boolean;
  source: KickSource;
  status: number;
  errorCode?: string;
  error?: string;
  channel?: KickStreamItem;
}> {
  const livestreamTarget = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/livestream`;
  const v1ChannelTarget = `https://kick.com/api/v1/channels/${encodeURIComponent(slug)}`;
  const channelTarget = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`;
  const workerUrl = getValidWorkerUrl();
  let confirmedNotFound = false;

  // 1. الجلب المباشر المتوازي لمسار /livestream و /v1/channels لاستخراج data.playback_url بأسرع وقت
  const [lsRes, v1Res] = await Promise.all([
    fetchJsonWithTimeout(livestreamTarget, KICK_WEB_HEADERS, `kick:ls:${slug}`, 2200),
    fetchJsonWithTimeout(v1ChannelTarget, KICK_WEB_HEADERS, `kick:v1:${slug}`, 2200),
  ]);

  if (v1Res.status === 404 && v1Res.isJson) {
    return {
      ok: false,
      source: 'kick-web',
      status: 404,
      errorCode: 'NOT_FOUND',
      error: `القناة "${slug}" غير موجودة على Kick.com`,
    };
  }

  const v1Unwrapped = v1Res.status === 200 ? unwrapWorkerChannelPayload(v1Res.data) : null;
  const v1Mapped = v1Unwrapped ? mapKickWebChannel(v1Unwrapped) : null;
  const lsMapped = lsRes.status === 200 && lsRes.data ? mapKickLivestreamEndpoint(lsRes.data, slug) : null;

  if (lsMapped || v1Mapped) {
    const merged: KickStreamItem = {
      ...(v1Mapped || lsMapped!),
      ...(lsMapped
        ? {
            playbackUrl: lsMapped.playbackUrl || v1Mapped?.playbackUrl || null,
            isLive: Boolean(lsMapped.playbackUrl || v1Mapped?.playbackUrl),
            viewersCount: lsMapped.viewersCount || v1Mapped?.viewersCount || 0,
            thumbnailUrl: lsMapped.thumbnailUrl || v1Mapped?.thumbnailUrl || '',
            title:
              lsMapped.title && lsMapped.title !== slug
                ? lsMapped.title
                : v1Mapped?.title || slug,
            category:
              lsMapped.category !== 'Just Chatting'
                ? lsMapped.category
                : v1Mapped?.category || 'Just Chatting',
            categoryAr:
              lsMapped.categoryAr !== 'Just Chatting'
                ? lsMapped.categoryAr
                : v1Mapped?.categoryAr || 'Just Chatting',
          }
        : {}),
      displayName: v1Mapped?.displayName || lsMapped?.displayName || slug,
      chatroomId: v1Mapped?.chatroomId ?? null,
    };
    return { ok: true, source: 'kick-web', status: 200, channel: merged };
  }

  // 2. استعلام Cloudflare Worker في حال توفره
  if (workerUrl) {
    const lsCandidates = getWorkerCandidates(workerUrl, livestreamTarget, slug);
    try {
      const winner = await Promise.any(
        lsCandidates.map(async (candidate) => {
          const workerRes = await fetchJsonWithTimeout(
            candidate.url,
            { Accept: 'application/json' },
            `worker:ls:${candidate.pattern}:${slug}`,
            1500
          );
          if (workerRes.status === 200 && workerRes.data) {
            const mapped = mapKickLivestreamEndpoint(workerRes.data, slug);
            if (mapped) {
              detectedWorkerPattern = candidate.pattern;
              return mapped;
            }
          }
          if (workerRes.status === 404 && workerRes.isJson && detectedWorkerPattern === candidate.pattern) {
            confirmedNotFound = true;
          }
          throw new Error('no_livestream_match');
        })
      );
      if (winner.playbackUrl) {
        return { ok: true, source: 'cloudflare-worker', status: 200, channel: winner };
      }
    } catch {
      // متابعة السباق الاحتياطي أدناه
    }
  }

  // 3. سباق متوازٍ بين مسار القناة في Worker والبروكسيات الاحتياطية و API الرسمي
  const workerChPromise = workerUrl
    ? Promise.any(
        getWorkerCandidates(workerUrl, channelTarget, slug).map(async (candidate) => {
          const workerRes = await fetchJsonWithTimeout(
            candidate.url,
            { Accept: 'application/json' },
            `worker:ch:${candidate.pattern}:${slug}`,
            1000
          );
          if (workerRes.status === 200) {
            const unwrapped = unwrapWorkerChannelPayload(workerRes.data);
            if (unwrapped) {
              const mapped = mapKickWebChannel(unwrapped);
              if (mapped) {
                detectedWorkerPattern = candidate.pattern;
                return mapped;
              }
            }
          }
          if (workerRes.status === 404 && workerRes.isJson && detectedWorkerPattern === candidate.pattern) {
            confirmedNotFound = true;
          }
          throw new Error('no_ch_match');
        })
      ).catch(() => null)
    : Promise.resolve(null);

  const proxyAttempts: { source: KickSource; url: string }[] = [
    { source: 'corsproxy', url: `https://corsproxy.io/?url=${encodeURIComponent(livestreamTarget)}` },
    { source: 'corsproxy', url: `https://corsproxy.io/?${livestreamTarget}` },
    { source: 'allorigins', url: `https://api.allorigins.win/raw?url=${encodeURIComponent(livestreamTarget)}` },
  ];

  const proxyPromise = Promise.any(
    proxyAttempts.map(async (attempt) => {
      const res = await fetchJsonWithTimeout(
        attempt.url,
        { Accept: 'application/json' },
        `${attempt.source}:ls:${slug}`,
        1000
      );
      if (res.status === 404 && res.isJson) {
        confirmedNotFound = true;
      }
      if (res.status === 200 && res.data) {
        const mapped = mapKickLivestreamEndpoint(res.data, slug);
        if (mapped && (mapped.playbackUrl || !mapped.isLive)) {
          return { source: attempt.source, channel: mapped };
        }
      }
      throw new Error('proxy_miss');
    })
  ).catch(() => null);

  const officialPromise = (async () => {
    const bearer = await getKickBearerToken();
    if (!bearer) return null;
    const officialRes = await fetchJsonWithTimeout(
      `https://api.kick.com/public/v1/channels?slug=${encodeURIComponent(slug)}`,
      {
        Accept: 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      `official:ch:${slug}`,
      1600
    );
    const payload = officialRes.data as { data?: Array<Record<string, unknown>> } | null;
    if (officialRes.status === 200 && payload && Array.isArray(payload.data)) {
      if (payload.data.length === 0) {
        return { notFound: true as const };
      }
      const mapped = mapOfficialChannel(payload.data[0]);
      if (mapped) return { notFound: false as const, channel: mapped };
    }
    return null;
  })();

  const [workerChWinner, proxyWinner, officialResult] = await Promise.all([
    workerChPromise,
    proxyPromise,
    officialPromise,
  ]);

  if (workerChWinner) {
    return { ok: true, source: 'cloudflare-worker', status: 200, channel: workerChWinner };
  }

  if (proxyWinner) {
    if (proxyWinner.channel.playbackUrl) {
      return { ok: true, source: proxyWinner.source, status: 200, channel: proxyWinner.channel };
    }
    if (officialResult && !officialResult.notFound && officialResult.channel) {
      return {
        ok: true,
        source: proxyWinner.source,
        status: 200,
        channel: {
          ...proxyWinner.channel,
          displayName: officialResult.channel.displayName || proxyWinner.channel.displayName,
          thumbnailUrl: proxyWinner.channel.thumbnailUrl || officialResult.channel.thumbnailUrl,
          category: officialResult.channel.category || proxyWinner.channel.category,
          categoryAr: officialResult.channel.categoryAr || proxyWinner.channel.categoryAr,
          title: officialResult.channel.title || proxyWinner.channel.title,
        },
      };
    }
    return { ok: true, source: proxyWinner.source, status: 200, channel: proxyWinner.channel };
  }

  if (officialResult) {
    if (officialResult.notFound) {
      return {
        ok: false,
        source: 'kick-official',
        status: 404,
        errorCode: 'NOT_FOUND',
        error: `القناة "${slug}" غير موجودة على Kick.com`,
      };
    }
    if (officialResult.channel) {
      return { ok: true, source: 'kick-official', status: 200, channel: officialResult.channel };
    }
  }

  if (confirmedNotFound) {
    return {
      ok: false,
      source: 'unavailable',
      status: 404,
      errorCode: 'NOT_FOUND',
      error: `القناة "${slug}" غير موجودة على Kick.com`,
    };
  }

  return {
    ok: false,
    source: 'unavailable',
    status: 502,
    errorCode: 'KICK_PROXY_BLOCKED',
    error: 'تعذر جلب بيانات القناة من Kick.com حالياً',
  };
}

// تهيئة عميل Gemini API الرسمي من جهة الخادم فقط
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const workerUrl = getValidWorkerUrl();
    res.json({
      ok: true,
      service: 'RESPECT FANS',
      workerConfigured: Boolean(workerUrl),
      proxyChain: [
        ...(workerUrl ? ['cloudflare-worker'] : []),
        'corsproxy.io',
        'api.allorigins.win',
      ],
      kickTokenConfigured: Boolean(
        process.env.KICK_API_TOKEN || (process.env.KICK_CLIENT_ID && process.env.KICK_CLIENT_SECRET)
      ),
      aiConfigured: Boolean(getGeminiClient()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/kick/streams', async (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'all';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'viewers';
    const data = await fetchKickStreamsReal(lang, category, sort);
    res.json(data);
  });

  function mapKickSearchChannel(raw: Record<string, unknown>): {
    item: KickStreamItem;
    followers: number;
    verified: boolean;
  } | null {
    if (raw.is_banned === true) return null;
    const slug = typeof raw.slug === 'string' ? raw.slug.trim().toLowerCase() : '';
    if (!slug) return null;

    const userObj = (raw.user && typeof raw.user === 'object' ? raw.user : {}) as Record<
      string,
      unknown
    >;
    const recentCats = Array.isArray(raw.recentCategories)
      ? (raw.recentCategories as Array<Record<string, unknown>>)
      : [];
    const categoryName =
      typeof recentCats[0]?.name === 'string' && recentCats[0].name
        ? recentCats[0].name
        : 'Kick';

    const profilePic =
      typeof userObj.profilePic === 'string' && userObj.profilePic.startsWith('https://')
        ? userObj.profilePic
        : typeof userObj.profile_pic === 'string' && userObj.profile_pic.startsWith('https://')
          ? userObj.profile_pic
          : '';

    const isLive = Boolean(raw.isLive);
    const playbackUrl =
      isLive && typeof raw.playback_url === 'string' && raw.playback_url.startsWith('https://')
        ? raw.playback_url
        : null;

    const followers =
      typeof raw.followersCount === 'number'
        ? raw.followersCount
        : typeof raw.followers_count === 'number'
          ? raw.followers_count
          : 0;

    const bio = typeof userObj.bio === 'string' ? userObj.bio.trim() : '';
    const displayName =
      typeof userObj.username === 'string' && userObj.username.trim()
        ? userObj.username.trim()
        : slug;

    return {
      followers,
      verified: Boolean(raw.verified),
      item: {
        slug,
        username: slug,
        displayName,
        title: bio || `@${slug}`,
        category: categoryName,
        categoryAr: categoryName,
        language: 'ar',
        isLive,
        viewersCount: 0,
        viewerDelta1h: 0,
        thumbnailUrl: profilePic,
        playbackUrl,
        chatroomId: null,
        startedAt: new Date().toISOString(),
        qualities: ['1080p60', '720p60', '480p', '360p'],
        accentTheme: '#6C2BD9',
      },
    };
  }

  app.get('/api/kick/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const q = rawQ.replace(/^@/, '').trim();
    if (!q || q.length > 60) {
      res.json({ ok: true, source: 'unavailable', results: [] });
      return;
    }

    const sanitized = sanitizeSlug(q);
    const kickSearchUrl = `https://kick.com/api/search?searched_word=${encodeURIComponent(q)}`;
    const workerUrl = getValidWorkerUrl();

    const searchDirectPromise = (async () => {
      const direct = await fetchJsonWithTimeout(
        kickSearchUrl,
        KICK_WEB_HEADERS,
        `kick:search:${q.toLowerCase()}`,
        2600
      );
      if (direct.status === 200 && direct.data && typeof direct.data === 'object') {
        return { source: 'kick-web' as KickSource, data: direct.data as Record<string, unknown> };
      }
      if (workerUrl) {
        try {
          const winner = await Promise.any(
            getWorkerCandidates(workerUrl, kickSearchUrl).map(async (candidate) => {
              const r = await fetchJsonWithTimeout(
                candidate.url,
                { Accept: 'application/json' },
                `worker:search:${candidate.pattern}:${q.toLowerCase()}`,
                2000
              );
              if (r.status === 200 && r.data && typeof r.data === 'object') {
                return { source: 'cloudflare-worker' as KickSource, data: r.data as Record<string, unknown> };
              }
              throw new Error('worker_search_miss');
            })
          );
          return winner;
        } catch {
          // متابعة إلى corsproxy / allorigins
        }
      }
      const proxyRes = await Promise.any([
        fetchJsonWithTimeout(
          `https://corsproxy.io/?url=${encodeURIComponent(kickSearchUrl)}`,
          { Accept: 'application/json' },
          `cors:search:${q.toLowerCase()}`,
          2000
        ).then((r) => {
          if (r.status === 200 && r.data && typeof r.data === 'object') {
            return { source: 'corsproxy' as KickSource, data: r.data as Record<string, unknown> };
          }
          throw new Error('cors_miss');
        }),
        fetchJsonWithTimeout(
          `https://api.allorigins.win/raw?url=${encodeURIComponent(kickSearchUrl)}`,
          { Accept: 'application/json' },
          `ao:search:${q.toLowerCase()}`,
          2000
        ).then((r) => {
          if (r.status === 200 && r.data && typeof r.data === 'object') {
            return { source: 'allorigins' as KickSource, data: r.data as Record<string, unknown> };
          }
          throw new Error('ao_miss');
        }),
      ]).catch(() => null);
      return proxyRes;
    })();

    const exactPromise = sanitized ? fetchKickChannelReal(sanitized) : Promise.resolve(null);
    const liveListPromise = fetchKickStreamsReal();

    const [kickSearchRes, exactRes, liveList] = await Promise.all([
      searchDirectPromise,
      exactPromise,
      liveListPromise,
    ]);

    const liveBySlug = new Map<string, KickStreamItem>();
    if (liveList.ok && liveList.streams.length > 0) {
      for (const s of liveList.streams) {
        liveBySlug.set(s.slug.toLowerCase(), s);
      }
    }

    const merged = new Map<
      string,
      { item: KickStreamItem; score: number }
    >();

    let source: KickSource = 'unavailable';

    if (exactRes?.ok && exactRes.channel) {
      source = exactRes.source;
      const ch = exactRes.channel;
      merged.set(ch.slug.toLowerCase(), {
        item: ch,
        score: (ch.isLive ? 2_000_000_000 : 500_000_000) + ch.viewersCount,
      });
    }

    if (kickSearchRes?.data) {
      if (source === 'unavailable') source = kickSearchRes.source;
      const rawChannels = Array.isArray(kickSearchRes.data.channels)
        ? (kickSearchRes.data.channels as Array<Record<string, unknown>>)
        : [];

      for (const rawCh of rawChannels) {
        const mapped = mapKickSearchChannel(rawCh);
        if (!mapped) continue;
        const key = mapped.item.slug.toLowerCase();
        const liveOverride = liveBySlug.get(key);
        const existing = merged.get(key);

        const combinedItem: KickStreamItem = existing
          ? {
              ...existing.item,
              thumbnailUrl: existing.item.thumbnailUrl || mapped.item.thumbnailUrl,
              playbackUrl: existing.item.playbackUrl || mapped.item.playbackUrl,
            }
          : liveOverride
            ? liveOverride
            : mapped.item;

        const exactBonus = sanitized && key === sanitized ? 1_000_000_000 : 0;
        const liveBonus = combinedItem.isLive ? 100_000_000 : 0;
        const verifiedBonus = mapped.verified ? 10_000_000 : 0;
        const score = exactBonus + liveBonus + verifiedBonus + combinedItem.viewersCount + Math.min(mapped.followers, 9_000_000);

        if (!existing || liveOverride) {
          merged.set(key, { item: combinedItem, score });
        }
      }
    }

    if (liveList.ok && liveList.streams.length > 0) {
      if (source === 'unavailable') source = liveList.source;
      const lower = q.toLowerCase();
      for (const s of liveList.streams) {
        const key = s.slug.toLowerCase();
        if (
          !merged.has(key) &&
          (s.username.toLowerCase().includes(lower) ||
            s.displayName.toLowerCase().includes(lower) ||
            s.category.toLowerCase().includes(lower))
        ) {
          merged.set(key, {
            item: s,
            score: 100_000_000 + s.viewersCount,
          });
        }
      }
    }

    const sortedResults = Array.from(merged.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item)
      .slice(0, 16);

    res.json({
      ok: sortedResults.length > 0 || Boolean(kickSearchRes?.data) || liveList.ok,
      source,
      results: sortedResults,
    });
  });

  app.get('/api/kick/channel/:username', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح' });
      return;
    }

    const result = await fetchKickChannelReal(slug);
    if (!result.ok || !result.channel) {
      res.status(result.status).json({
        ok: false,
        source: result.source,
        errorCode: result.errorCode,
        error: result.error,
      });
      return;
    }

    res.json({
      ok: true,
      source: result.source,
      channel: result.channel,
    });
  });

  app.post('/api/admin/clear-cache', (_req, res) => {
    const clearedEntries = cacheMap.size;
    cacheMap.clear();
    detectedWorkerPattern = null;
    res.json({ ok: true, clearedEntries, timestamp: new Date().toISOString() });
  });

  app.get('/api/kick/channel/:username/probe', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح' });
      return;
    }
    const started = Date.now();
    const result = await fetchKickChannelReal(slug);
    const latencyMs = Date.now() - started;
    res.json({
      ok: result.ok,
      slug,
      latencyMs,
      status: result.status,
      source: result.source,
      isLive: Boolean(result.channel?.isLive),
      hasPlaybackUrl: Boolean(result.channel?.playbackUrl),
      chatroomId: result.channel?.chatroomId ?? null,
      viewersCount: result.channel?.viewersCount ?? 0,
      error: result.error ?? null,
    });
  });

  // جلب إعادة البثوث (VODs) واللقطات المميزة (Clips) الحقيقية لقناة Kick
  app.get('/api/kick/channel/:username/replays', async (req, res) => {
    const slug = sanitizeSlug(req.params.username || '');
    if (!slug) {
      res.status(400).json({ ok: false, error: 'اسم المستخدم غير صالح', vods: [], clips: [] });
      return;
    }

    const sortParam = req.query.sort === 'date' ? 'date' : 'view';
    const videosUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/videos`;
    const clipsUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/clips?cursor=0&sort=${sortParam}&time=all`;

    const [videosRes, clipsRes] = await Promise.all([
      fetchJsonWithTimeout(videosUrl, KICK_WEB_HEADERS, `kick:vods:${slug}`, 2600),
      fetchJsonWithTimeout(clipsUrl, KICK_WEB_HEADERS, `kick:clips:${slug}:${sortParam}`, 2600),
    ]);

    const rawVideos = Array.isArray(videosRes.data) ? (videosRes.data as Array<Record<string, unknown>>) : [];
    const vods = rawVideos
      .filter((v) => !v.is_live)
      .slice(0, 18)
      .map((v) => {
        const videoObj = (v.video && typeof v.video === 'object' ? v.video : {}) as Record<string, unknown>;
        const uuid = typeof videoObj.uuid === 'string' ? videoObj.uuid : String(v.id || '');
        const cats = Array.isArray(v.categories) ? (v.categories as Array<Record<string, unknown>>) : [];
        const thumbUrl = extractThumbnailUrl(v.thumbnail);
        const rawSource =
          typeof v.source === 'string' && v.source.startsWith('https://')
            ? v.source
            : typeof videoObj.s3 === 'string' && videoObj.s3.startsWith('https://')
              ? videoObj.s3
              : null;
        const durationMs = typeof v.duration === 'number' ? v.duration : 0;
        const durationSec = durationMs > 10000 ? Math.round(durationMs / 1000) : Math.round(durationMs);

        return {
          id: uuid || String(v.id || Math.random()),
          kind: 'vod' as const,
          channelSlug: slug,
          title: typeof v.session_title === 'string' && v.session_title.trim() ? v.session_title : slug,
          category: typeof cats[0]?.name === 'string' ? cats[0].name : 'Live Replay',
          durationSec,
          views: typeof v.views === 'number' ? v.views : typeof videoObj.views === 'number' ? videoObj.views : 0,
          thumbnailUrl: thumbUrl,
          playbackUrl: rawSource,
          externalUrl: uuid ? `https://kick.com/${slug}/videos/${uuid}` : `https://kick.com/${slug}/videos`,
          createdAt: typeof v.created_at === 'string' ? v.created_at : new Date().toISOString(),
        };
      });

    const clipsPayload = (clipsRes.data && typeof clipsRes.data === 'object' ? clipsRes.data : {}) as {
      clips?: Array<Record<string, unknown>>;
    };
    const rawClips = Array.isArray(clipsPayload.clips) ? clipsPayload.clips : [];
    const clips = rawClips.slice(0, 20).map((c) => {
      const catObj = (c.category && typeof c.category === 'object' ? c.category : null) as Record<
        string,
        unknown
      > | null;
      const creatorObj = (c.creator && typeof c.creator === 'object' ? c.creator : null) as Record<
        string,
        unknown
      > | null;
      const playbackUrl =
        (typeof c.video_url === 'string' && c.video_url.startsWith('https://') ? c.video_url : null) ||
        (typeof c.clip_url === 'string' && c.clip_url.startsWith('https://') ? c.clip_url : null);
      const id = typeof c.id === 'string' ? c.id : String(c.id || Math.random());

      return {
        id,
        kind: 'clip' as const,
        channelSlug: slug,
        title: typeof c.title === 'string' && c.title.trim() ? c.title : slug,
        category: typeof catObj?.name === 'string' ? catObj.name : 'Clip',
        durationSec: typeof c.duration === 'number' ? Math.round(c.duration) : 30,
        views:
          typeof c.view_count === 'number'
            ? c.view_count
            : typeof c.views === 'number'
              ? c.views
              : 0,
        thumbnailUrl: typeof c.thumbnail_url === 'string' ? c.thumbnail_url : '',
        playbackUrl,
        externalUrl: `https://kick.com/${slug}/clips/${id}`,
        createdAt: typeof c.created_at === 'string' ? c.created_at : new Date().toISOString(),
        creatorName: typeof creatorObj?.username === 'string' ? creatorObj.username : undefined,
      };
    });

    res.json({
      ok: true,
      vods,
      clips,
    });
  });

  // مساعد AI المدمج لاقتراح ستريمر مباشر حسب مزاج المستخدم عبر Gemini
  app.post('/api/ai/suggest-streamer', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const mood = typeof body.mood === 'string' ? body.mood.trim().slice(0, 200) : '';
    const lang = body.lang === 'en' ? 'en' : 'ar';

    if (!mood) {
      res.status(400).json({
        ok: false,
        error: lang === 'ar' ? 'يرجى كتابة أو اختيار مزاجك أولاً.' : 'Please enter or pick a mood first.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        ok: false,
        error:
          lang === 'ar'
            ? 'خدمة الذكاء الاصطناعي غير مفعلة بعد — يرجى إضافة GEMINI_API_KEY في الأسرار.'
            : 'Gemini AI is not configured yet — add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    let candidates: Array<{
      slug: string;
      displayName: string;
      title: string;
      category: string;
      viewersCount: number;
      language: string;
    }> = [];

    if (Array.isArray(body.streams) && body.streams.length > 0) {
      candidates = body.streams
        .slice(0, 25)
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          slug: String(item.slug || '').slice(0, 50),
          displayName: String(item.displayName || item.slug || '').slice(0, 60),
          title: String(item.title || '').slice(0, 120),
          category: String(item.category || 'Just Chatting').slice(0, 50),
          viewersCount: Number(item.viewersCount || 0),
          language: String(item.language || 'en').slice(0, 8),
        }))
        .filter((item) => item.slug.length > 0);
    }

    if (candidates.length === 0) {
      const liveFeed = await fetchKickStreamsReal();
      candidates = liveFeed.streams.slice(0, 25).map((s) => ({
        slug: s.slug,
        displayName: s.displayName,
        title: s.title,
        category: s.category,
        viewersCount: s.viewersCount,
        language: s.language,
      }));
    }

    if (candidates.length === 0) {
      res.status(404).json({
        ok: false,
        error:
          lang === 'ar'
            ? 'لا توجد قنوات حية متاحة للاختيار منها حالياً.'
            : 'No live Kick channels available to match right now.',
      });
      return;
    }

    try {
      const requestParams = {
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({
          userMood: mood,
          responseLanguage: lang === 'ar' ? 'Arabic' : 'English',
          liveChannels: candidates,
        }),
        config: {
          systemInstruction:
            'You are RESPECT FANS concierge. Pick the best matching live Kick.com channel from the provided liveChannels array for the userMood. Never invent a slug outside liveChannels. Write reason and moodMatchTag in the requested responseLanguage concisely and naturally.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedSlug: {
                type: Type.STRING,
                description: 'Exact slug from liveChannels that best matches userMood.',
              },
              moodMatchTag: {
                type: Type.STRING,
                description: 'Short 2-4 word vibe label in responseLanguage.',
              },
              reason: {
                type: Type.STRING,
                description: 'One concise sentence explaining why this live stream fits the mood.',
              },
              runnerUpSlugs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 2 alternative slugs from liveChannels.',
              },
            },
            required: ['recommendedSlug', 'moodMatchTag', 'reason', 'runnerUpSlugs'],
          },
        },
      };

      let response;
      try {
        response = await ai.models.generateContent(requestParams);
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429')) {
          await new Promise((r) => setTimeout(r, 600));
          response = await ai.models.generateContent(requestParams);
        } else {
          throw firstErr;
        }
      }

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        recommendedSlug?: string;
        moodMatchTag?: string;
        reason?: string;
        runnerUpSlugs?: string[];
      };

      const validSlugs = new Set(candidates.map((c) => c.slug));
      const matchedSlug =
        parsed.recommendedSlug && validSlugs.has(parsed.recommendedSlug)
          ? parsed.recommendedSlug
          : candidates[0].slug;

      const runnerUps = Array.isArray(parsed.runnerUpSlugs)
        ? parsed.runnerUpSlugs.filter((s) => validSlugs.has(s) && s !== matchedSlug).slice(0, 2)
        : [];

      res.json({
        ok: true,
        recommendation: {
          recommendedSlug: matchedSlug,
          moodMatchTag: parsed.moodMatchTag || mood,
          reason:
            parsed.reason ||
            (lang === 'ar'
              ? 'بث مباشر متناغم مع مزاجك الآن.'
              : 'A live stream matching your current vibe.'),
          runnerUpSlugs: runnerUps,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini request failed';
      res.status(502).json({
        ok: false,
        error:
          lang === 'ar'
            ? `تعذر الحصول على اقتراح من الذكاء الاصطناعي: ${msg}`
            : `AI suggestion failed: ${msg}`,
      });
    }
  });

  // بروكسي HLS آمن يدعم الروابط الموقعة (Signed Tokens / URI attributes) ويتجاوز قيود CORS لبث live-video.net
  app.get('/api/hls-proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const parsed = isAllowedHlsUrl(rawUrl);
    if (!parsed) {
      res.status(400).json({ error: 'رابط البث غير مسموح به' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);
    try {
      const upstreamHeaders: Record<string, string> = {
        Origin: 'https://kick.com',
        Referer: 'https://kick.com/',
      };
      if (typeof req.headers.range === 'string' && req.headers.range.startsWith('bytes=')) {
        upstreamHeaders.Range = req.headers.range;
      }

      const upstreamRes = await fetch(parsed.toString(), {
        headers: upstreamHeaders,
        signal: controller.signal,
      });
      if (!upstreamRes.ok && upstreamRes.status !== 206) {
        res.status(upstreamRes.status).end();
        return;
      }

      const contentType = upstreamRes.headers.get('content-type') || 'application/octet-stream';
      res.status(upstreamRes.status);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

      const acceptRanges = upstreamRes.headers.get('accept-ranges');
      const contentRange = upstreamRes.headers.get('content-range');
      const contentLength = upstreamRes.headers.get('content-length');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLength && !contentType.includes('mpegurl') && !parsed.pathname.endsWith('.m3u8')) {
        res.setHeader('Content-Length', contentLength);
      }

      if (contentType.includes('mpegurl') || parsed.pathname.endsWith('.m3u8')) {
        const text = await upstreamRes.text();
        const base = new URL('.', parsed);
        const rewritten = text
          .split('\n')
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
                return `URI="${resolveSignedHlsUri(uri, base, parsed)}"`;
              });
            }
            return resolveSignedHlsUri(trimmed, base, parsed);
          })
          .join('\n');
        res.send(rewritten);
        return;
      }

      const arrayBuf = await upstreamRes.arrayBuffer();
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(502).json({ error: 'تعذر جلب تدفق البث' });
    } finally {
      clearTimeout(timeout);
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RESPECT FANS server listening on port ${PORT}`);
  });
}

startServer();
