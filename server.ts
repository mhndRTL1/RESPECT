import express from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { RESPECT_ROSTER, RESPECT_ROSTER_MAP } from './src/data/respectRoster';
import type { KickStreamItem } from './src/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const PROXY_URL = 'https://kick-proxy.mhnd-respect.workers.dev';

export type KickSource =
  | 'cloudflare-worker'
  | 'kick-web'
  | 'unavailable';

const SLUG_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;

async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => next()));
  return results;
}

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

const cacheMap = new Map<string, { expiresAt: number; payload: unknown }>();
const CACHE_TTL_MS = 60_000;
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

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  cacheKey?: string,
  timeoutMs = 3200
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

async function fetchKickV2ThroughProxyOrDirect(
  targetUrl: string,
  cachePrefix: string
): Promise<{
  source: KickSource;
  status: number;
  data: Record<string, unknown> | null;
  isJson: boolean;
}> {
  const pathPart = new URL(targetUrl).pathname;
  const workerCandidates = [
    `${PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`,
    `${PROXY_URL}${pathPart}`,
  ];

  for (const workerUrl of workerCandidates) {
    const workerRes = await fetchJsonWithTimeout(
      workerUrl,
      { Accept: 'application/json' },
      `worker:${cachePrefix}:${workerUrl}`,
      1800
    );
    if (workerRes.status === 200 && workerRes.data && typeof workerRes.data === 'object' && !Array.isArray(workerRes.data)) {
      return {
        source: 'cloudflare-worker',
        status: 200,
        data: workerRes.data as Record<string, unknown>,
        isJson: true,
      };
    }
  }

  const directRes = await fetchJsonWithTimeout(
    targetUrl,
    KICK_WEB_HEADERS,
    `direct:${cachePrefix}:${targetUrl}`,
    2800
  );
  return {
    source: directRes.status === 200 ? 'kick-web' : 'unavailable',
    status: directRes.status,
    data:
      directRes.data && typeof directRes.data === 'object' && !Array.isArray(directRes.data)
        ? (directRes.data as Record<string, unknown>)
        : null,
    isJson: directRes.isJson,
  };
}

function mapKickWebChannel(raw: Record<string, unknown>, fallbackSlug = ''): KickStreamItem | null {
  const actualSlug =
    typeof raw.slug === 'string' && raw.slug ? raw.slug.toLowerCase() : fallbackSlug.toLowerCase();
  const slug = fallbackSlug ? fallbackSlug.toLowerCase() : actualSlug;
  if (!slug) return null;
  const rosterEntry = RESPECT_ROSTER_MAP.get(slug);

  const userObj = (raw.user && typeof raw.user === 'object' ? raw.user : {}) as Record<
    string,
    unknown
  >;
  const ls = (raw.livestream && typeof raw.livestream === 'object' ? raw.livestream : null) as Record<
    string,
    unknown
  > | null;
  const prevStreams = Array.isArray(raw.previous_livestreams)
    ? (raw.previous_livestreams as Array<Record<string, unknown>>)
    : [];
  const chatroom = (raw.chatroom && typeof raw.chatroom === 'object' ? raw.chatroom : null) as Record<
    string,
    unknown
  > | null;
  const cats = Array.isArray(ls?.categories)
    ? (ls.categories as Array<Record<string, unknown>>)
    : Array.isArray(raw.recent_categories)
      ? (raw.recent_categories as Array<Record<string, unknown>>)
      : [];
  const categoryName = typeof cats[0]?.name === 'string' ? cats[0].name : rosterEntry?.category || 'Respect RP';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<
    string,
    unknown
  > | null;
  const bannerObj = (raw.offline_banner_image && typeof raw.offline_banner_image === 'object'
    ? raw.offline_banner_image
    : null) as Record<string, unknown> | null;
  const avatarUrl = typeof userObj.profile_pic === 'string' ? userObj.profile_pic : '';
  const thumbUrl =
    (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
    (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
    (typeof bannerObj?.src === 'string' ? bannerObj.src : null) ||
    avatarUrl ||
    '';
  const viewers = typeof ls?.viewer_count === 'number' ? ls.viewer_count : 0;
  const playbackUrl =
    typeof raw.playback_url === 'string' && raw.playback_url.startsWith('https://')
      ? raw.playback_url
      : null;

  const isLive = Boolean(ls?.is_live) && Boolean(playbackUrl);
  const lastBroadcastAt =
    (typeof ls?.created_at === 'string' ? ls.created_at : null) ||
    (typeof prevStreams[0]?.created_at === 'string' ? prevStreams[0].created_at : null) ||
    null;

  return {
    slug,
    username: actualSlug || slug,
    displayName:
      rosterEntry?.displayName ||
      (typeof userObj.username === 'string' ? userObj.username : slug),
    characterName: rosterEntry?.characterName,
    title:
      typeof ls?.session_title === 'string' && ls.session_title.trim()
        ? ls.session_title
        : typeof prevStreams[0]?.session_title === 'string' && prevStreams[0].session_title.trim()
          ? prevStreams[0].session_title
          : rosterEntry?.characterName || slug,
    category: categoryName,
    categoryAr: categoryName,
    language: typeof ls?.language === 'string' ? ls.language.slice(0, 2).toLowerCase() : 'ar',
    isLive,
    viewersCount: isLive ? viewers : 0,
    viewerDelta1h: 0,
    followersCount: typeof raw.followers_count === 'number' ? raw.followers_count : 0,
    thumbnailUrl: thumbUrl,
    avatarUrl,
    playbackUrl: isLive ? playbackUrl : null,
    chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
    startedAt: typeof ls?.created_at === 'string' ? ls.created_at : '',
    lastBroadcastAt,
    lastSeenHint: rosterEntry?.lastSeenHint,
    isRespectMember: Boolean(rosterEntry),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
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
    return mapKickWebChannel(inner, fallbackSlug);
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

function filterAndSortStreams(
  streams: KickStreamItem[],
  langFilter?: string,
  categoryFilter?: string,
  sort?: string,
  liveOnly?: boolean
): KickStreamItem[] {
  let result = [...streams];
  if (liveOnly) {
    result = result.filter((s) => s.isLive && s.playbackUrl);
  }
  if (langFilter && langFilter !== 'all') {
    result = result.filter((s) => s.language.toLowerCase() === langFilter.toLowerCase());
  }
  if (categoryFilter && categoryFilter !== 'all') {
    result = result.filter(
      (s) => s.category.toLowerCase() === categoryFilter.toLowerCase() || s.categoryAr === categoryFilter
    );
  }
  result.sort((a, b) => {
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    if (sort === 'recent') {
      const ta = a.lastBroadcastAt ? new Date(a.lastBroadcastAt).getTime() : 0;
      const tb = b.lastBroadcastAt ? new Date(b.lastBroadcastAt).getTime() : 0;
      return tb - ta;
    }
    if (b.viewersCount !== a.viewersCount) return b.viewersCount - a.viewersCount;
    const ta = a.lastBroadcastAt ? new Date(a.lastBroadcastAt).getTime() : 0;
    const tb = b.lastBroadcastAt ? new Date(b.lastBroadcastAt).getTime() : 0;
    return tb - ta;
  });
  return result;
}

// جلب دفعة قنوات مجتمع ريسبكت عبر /api/v2/channels/{username}
async function fetchKickStreamsReal(options?: {
  langFilter?: string;
  categoryFilter?: string;
  sort?: string;
  slugs?: string[];
  batch?: number;
  size?: number;
  liveOnly?: boolean;
}): Promise<{
  ok: boolean;
  source: KickSource;
  errorCode?: string;
  message?: string;
  totalRosterCount: number;
  streams: KickStreamItem[];
}> {
  let resolvedSource: KickSource = 'unavailable';

  let targetSlugs: string[];
  if (options?.slugs && options.slugs.length > 0) {
    targetSlugs = options.slugs.slice(0, 40);
  } else {
    const batch = Math.max(0, options?.batch ?? 0);
    const size = Math.min(40, Math.max(1, options?.size ?? 32));
    const start = batch * size;
    targetSlugs = RESPECT_ROSTER.slice(start, start + size).map((r) => r.slug);
  }

  const settled = await runWithConcurrency(targetSlugs, 8, async (slug) => {
    const target = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`;
    let res = await fetchKickV2ThroughProxyOrDirect(target, `ch:${slug}`);
    if (res.status === 404 && slug.includes('-')) {
      const alt = slug.replace(/-/g, '_');
      res = await fetchKickV2ThroughProxyOrDirect(
        `https://kick.com/api/v2/channels/${encodeURIComponent(alt)}`,
        `ch:${alt}`
      );
    }
    if (res.status === 200 && res.data) {
      if (resolvedSource === 'unavailable' || res.source === 'cloudflare-worker') {
        resolvedSource = res.source;
      }
      return mapKickWebChannel(res.data, slug);
    }
    return null;
  });

  const hydrated = trackAndComputeViewerDelta1h(
    settled.filter((item): item is KickStreamItem => Boolean(item))
  );

  if (hydrated.length > 0) {
    return {
      ok: true,
      source: resolvedSource,
      totalRosterCount: RESPECT_ROSTER.length,
      streams: filterAndSortStreams(
        hydrated,
        options?.langFilter,
        options?.categoryFilter,
        options?.sort,
        options?.liveOnly
      ),
    };
  }

  return {
    ok: false,
    source: 'unavailable',
    errorCode: 'KICK_UPSTREAM_UNAVAILABLE',
    message: 'تعذر جلب القنوات المباشرة من Kick.com حالياً — يرجى التحديث بعد قليل.',
    totalRosterCount: RESPECT_ROSTER.length,
    streams: [],
  };
}

// جلب البث المباشر لقناة محددة حصراً عبر /api/v2/channels/{username} و /api/v2/channels/{username}/livestream
async function fetchKickChannelReal(slug: string): Promise<{
  ok: boolean;
  source: KickSource;
  status: number;
  errorCode?: string;
  error?: string;
  channel?: KickStreamItem;
}> {
  let resolvedSlug = slug.toLowerCase();
  let [chRes, lsRes] = await Promise.all([
    fetchKickV2ThroughProxyOrDirect(
      `https://kick.com/api/v2/channels/${encodeURIComponent(resolvedSlug)}`,
      `ch:${resolvedSlug}`
    ),
    fetchKickV2ThroughProxyOrDirect(
      `https://kick.com/api/v2/channels/${encodeURIComponent(resolvedSlug)}/livestream`,
      `ls:${resolvedSlug}`
    ),
  ]);

  if (chRes.status === 404 && !lsRes.data && resolvedSlug.includes('-')) {
    resolvedSlug = resolvedSlug.replace(/-/g, '_');
    [chRes, lsRes] = await Promise.all([
      fetchKickV2ThroughProxyOrDirect(
        `https://kick.com/api/v2/channels/${encodeURIComponent(resolvedSlug)}`,
        `ch:${resolvedSlug}`
      ),
      fetchKickV2ThroughProxyOrDirect(
        `https://kick.com/api/v2/channels/${encodeURIComponent(resolvedSlug)}/livestream`,
        `ls:${resolvedSlug}`
      ),
    ]);
  }

  if (chRes.status === 404 && chRes.isJson && !lsRes.data) {
    return {
      ok: false,
      source: chRes.source,
      status: 404,
      errorCode: 'NOT_FOUND',
      error: `القناة "${slug}" غير موجودة على Kick.com`,
    };
  }

  const chMapped = chRes.status === 200 && chRes.data ? mapKickWebChannel(chRes.data, slug) : null;
  const lsMapped = lsRes.status === 200 && lsRes.data ? mapKickLivestreamEndpoint(lsRes.data, slug) : null;

  if (lsMapped || chMapped) {
    const rosterEntry = RESPECT_ROSTER_MAP.get(slug.toLowerCase());
    const playbackUrl = lsMapped?.playbackUrl || chMapped?.playbackUrl || null;
    const isLive = Boolean(playbackUrl);
    const merged: KickStreamItem = {
      ...(chMapped || lsMapped!),
      ...(lsMapped
        ? {
            playbackUrl,
            isLive,
            viewersCount: isLive ? lsMapped.viewersCount || chMapped?.viewersCount || 0 : 0,
            thumbnailUrl: lsMapped.thumbnailUrl || chMapped?.thumbnailUrl || '',
            title:
              lsMapped.title && lsMapped.title !== slug
                ? lsMapped.title
                : chMapped?.title || slug,
            category:
              lsMapped.category !== 'Just Chatting'
                ? lsMapped.category
                : chMapped?.category || 'Respect RP',
            categoryAr:
              lsMapped.categoryAr !== 'Just Chatting'
                ? lsMapped.categoryAr
                : chMapped?.categoryAr || 'Respect RP',
          }
        : {
            playbackUrl,
            isLive,
          }),
      username: resolvedSlug,
      displayName: rosterEntry?.displayName || chMapped?.displayName || lsMapped?.displayName || slug,
      characterName: rosterEntry?.characterName || chMapped?.characterName,
      avatarUrl: chMapped?.avatarUrl || '',
      followersCount: chMapped?.followersCount || 0,
      lastBroadcastAt: chMapped?.lastBroadcastAt || (isLive ? lsMapped?.startedAt : null) || null,
      lastSeenHint: rosterEntry?.lastSeenHint,
      isRespectMember: Boolean(rosterEntry),
      chatroomId: chMapped?.chatroomId ?? null,
    };

    const source: KickSource =
      lsRes.source === 'cloudflare-worker' || chRes.source === 'cloudflare-worker'
        ? 'cloudflare-worker'
        : 'kick-web';

    return { ok: true, source, status: 200, channel: merged };
  }

  return {
    ok: false,
    source: 'unavailable',
    status: 502,
    errorCode: 'KICK_UPSTREAM_UNAVAILABLE',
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
    res.json({
      ok: true,
      service: 'RESPECT COMMUNITY',
      proxyUrl: PROXY_URL,
      rosterSize: RESPECT_ROSTER.length,
      aiConfigured: Boolean(getGeminiClient()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/kick/streams', async (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'all';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'viewers';
    const liveOnly = req.query.liveOnly === '1';
    const batch = typeof req.query.batch === 'string' ? Number(req.query.batch) || 0 : 0;
    const size = typeof req.query.size === 'string' ? Number(req.query.size) || 32 : 32;
    const slugsRaw = typeof req.query.slugs === 'string' ? req.query.slugs : '';
    const slugs = slugsRaw
      ? slugsRaw
          .split(',')
          .map((s) => sanitizeSlug(s))
          .filter((s): s is string => Boolean(s))
      : undefined;

    const data = await fetchKickStreamsReal({
      langFilter: lang,
      categoryFilter: category,
      sort,
      slugs,
      batch,
      size,
      liveOnly,
    });
    res.json(data);
  });

  app.get('/api/kick/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const q = rawQ.replace(/^@/, '').trim();
    if (!q || q.length > 60) {
      res.json({ ok: true, source: 'unavailable', results: [] });
      return;
    }

    const sanitized = sanitizeSlug(q);
    const lowerQ = q.toLowerCase();

    // مطابقة قائمة ريسبكت محلياً (الاسم أو الشخصية العربية أو اليوزر) + بحث Kick المباشر لليوزر
    const rosterMatches = RESPECT_ROSTER.filter(
      (r) =>
        r.slug.toLowerCase().includes(lowerQ) ||
        r.displayName.toLowerCase().includes(lowerQ) ||
        r.characterName.toLowerCase().includes(lowerQ)
    ).slice(0, 6);

    const [exactRes, rosterHydrated] = await Promise.all([
      sanitized ? fetchKickChannelReal(sanitized) : Promise.resolve(null),
      rosterMatches.length > 0
        ? fetchKickStreamsReal({ slugs: rosterMatches.map((r) => r.slug) })
        : Promise.resolve(null),
    ]);

    const merged = new Map<string, { item: KickStreamItem; score: number }>();
    let source: KickSource = 'unavailable';

    if (exactRes?.ok && exactRes.channel) {
      source = exactRes.source;
      const ch = exactRes.channel;
      merged.set(ch.slug.toLowerCase(), {
        item: ch,
        score: (ch.isLive ? 2_000_000_000 : 500_000_000) + ch.viewersCount,
      });
    }

    if (rosterHydrated?.streams) {
      if (source === 'unavailable' && rosterHydrated.source !== 'unavailable') {
        source = rosterHydrated.source;
      }
      for (const s of rosterHydrated.streams) {
        const key = s.slug.toLowerCase();
        if (!merged.has(key)) {
          merged.set(key, {
            item: s,
            score: (s.isLive ? 1_000_000_000 : 100_000_000) + s.viewersCount,
          });
        }
      }
    }

    const sortedResults = Array.from(merged.values())
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item)
      .slice(0, 12);

    res.json({
      ok: sortedResults.length > 0,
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

  // جلب إعادة البثوث (VODs) واللقطات المميزة (Clips) لقناة Kick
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
