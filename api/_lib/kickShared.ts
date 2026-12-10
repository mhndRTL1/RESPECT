import fs from 'node:fs';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { RESPECT_ROSTER, RESPECT_ROSTER_MAP } from '../../src/data/respectRoster';
import type { KickStreamItem } from '../../src/types';

export const PROXY_URL = 'https://kick-proxy.mhnd-respect.workers.dev';
export const ADMIN_EMAIL = 'respect.mhnd@gmail.com';
export const MAX_CACHE_ENTRIES = 500;
const CACHE_TTL_MS = 60_000;
const SLUG_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;

export const KICK_WEB_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'Kick/1.0',
};

export type KickSource = 'cloudflare-worker' | 'kick-web' | 'unavailable';

const cacheMap = new Map<string, { expiresAt: number; payload: unknown }>();
const viewerHistoryMap = new Map<string, Array<{ ts: number; viewers: number }>>();

export { RESPECT_ROSTER, RESPECT_ROSTER_MAP };

export function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

export function sanitizeSlug(raw: string): string | null {
  const cleaned = raw.trim().replace(/^@/, '').toLowerCase();
  return SLUG_REGEX.test(cleaned) ? cleaned : null;
}

export function isPrivateOrLocalHost(host: string): boolean {
  const stripped = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!stripped) return true;
  if (
    stripped === 'localhost' ||
    stripped === '127.0.0.1' ||
    stripped === '0.0.0.0' ||
    stripped === '::1' ||
    stripped === '::' ||
    stripped.endsWith('.local') ||
    stripped.endsWith('.internal')
  ) {
    return true;
  }
  if (
    stripped.startsWith('10.') ||
    stripped.startsWith('127.') ||
    stripped.startsWith('192.168.') ||
    stripped.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(stripped) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(stripped)
  ) {
    return true;
  }
  if (
    stripped.startsWith('fc') ||
    stripped.startsWith('fd') ||
    stripped.startsWith('fe80:') ||
    stripped.startsWith('::ffff:127.') ||
    stripped.startsWith('::ffff:10.') ||
    stripped.startsWith('::ffff:192.168.') ||
    stripped.startsWith('::ffff:169.254.')
  ) {
    return true;
  }
  return false;
}

const ALLOWED_HLS_SUFFIXES = [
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

export function isAllowedHlsUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLocalHost(host)) return null;
    if (!ALLOWED_HLS_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix))) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isDangerousUpstreamMime(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  return (
    lower.includes('text/html') ||
    lower.includes('application/xhtml') ||
    lower.includes('image/svg') ||
    lower.includes('text/javascript') ||
    lower.includes('application/javascript') ||
    lower.includes('application/ecmascript')
  );
}

export function resolveSignedHlsUri(uri: string, base: URL, parentUrl: URL): string | null {
  try {
    const resolved = new URL(uri, base);
    if (!uri.includes('?') && parentUrl.search && !resolved.search) {
      resolved.search = parentUrl.search;
    }
    if (!isAllowedHlsUrl(resolved.toString())) {
      return null;
    }
    return `/api/hls-proxy?url=${encodeURIComponent(resolved.toString())}`;
  } catch {
    return null;
  }
}

export async function fetchAllowedHlsUpstream(
  initialUrl: URL,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 2
): Promise<{ res: Response; finalUrl: URL }> {
  let currentUrl = initialUrl;
  for (let hops = 0; hops <= maxRedirects; hops += 1) {
    const upstreamRes = await fetch(currentUrl.toString(), {
      headers,
      signal,
      redirect: 'manual',
    });
    if (
      upstreamRes.status === 301 ||
      upstreamRes.status === 302 ||
      upstreamRes.status === 303 ||
      upstreamRes.status === 307 ||
      upstreamRes.status === 308
    ) {
      const loc = upstreamRes.headers.get('location');
      if (!loc || hops === maxRedirects) {
        throw new Error('Disallowed or excessive upstream redirects');
      }
      const nextResolved = isAllowedHlsUrl(new URL(loc, currentUrl).toString());
      if (!nextResolved) {
        throw new Error('Blocked redirect to disallowed host');
      }
      currentUrl = nextResolved;
      continue;
    }
    return { res: upstreamRes, finalUrl: currentUrl };
  }
  throw new Error('Redirect limit reached');
}

export function getFirebaseWebApiKey(): string | null {
  const envKey = process.env.FIREBASE_WEB_API_KEY?.trim() || process.env.VITE_FIREBASE_API_KEY?.trim();
  if (envKey) return envKey;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      if (typeof raw.apiKey === 'string' && raw.apiKey.trim()) return raw.apiKey.trim();
    }
  } catch {
    // ignore
  }
  return null;
}

export async function verifyAdminBearerToken(
  authHeader: string | undefined
): Promise<{ ok: boolean; status: number; error?: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token' };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return { ok: false, status: 401, error: 'Empty Bearer token' };
  }
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, error: 'Firebase Web API key unavailable on server' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    if (!lookupRes.ok) {
      return { ok: false, status: 401, error: 'Invalid or expired authentication token' };
    }
    const data = (await lookupRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    const email = typeof user?.email === 'string' ? user.email.toLowerCase() : '';
    if (email !== ADMIN_EMAIL || user?.emailVerified !== true) {
      return { ok: false, status: 403, error: 'Forbidden: verified founder admin required' };
    }
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: 'Failed to verify admin token' };
  } finally {
    clearTimeout(timer);
  }
}

export function clearSharedCache(): number {
  const count = cacheMap.size;
  cacheMap.clear();
  return count;
}

function setBoundedCache(key: string, payload: unknown) {
  const now = Date.now();
  if (cacheMap.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of cacheMap) {
      if (v.expiresAt <= now) cacheMap.delete(k);
    }
    while (cacheMap.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cacheMap.keys().next().value;
      if (oldestKey === undefined) break;
      cacheMap.delete(oldestKey);
    }
  }
  cacheMap.set(key, { expiresAt: now + CACHE_TTL_MS, payload });
}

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
    if (!viewerHistoryMap.has(item.slug) && viewerHistoryMap.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = viewerHistoryMap.keys().next().value;
      if (oldestKey !== undefined) viewerHistoryMap.delete(oldestKey);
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
  timeoutMs = 3000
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
      setBoundedCache(cacheKey, parsed);
    }
    return { status: res.status, data: parsed, isJson: true };
  } catch {
    return { status: 502, data: null, isJson: false };
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchKickV2ThroughProxyOrDirect(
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
    if (
      workerRes.status === 200 &&
      workerRes.data &&
      typeof workerRes.data === 'object' &&
      !Array.isArray(workerRes.data)
    ) {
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

export async function fetchKickAnyThroughProxyOrDirect(
  targetUrl: string,
  cachePrefix: string
): Promise<unknown | null> {
  const parsed = new URL(targetUrl);
  const workerCandidates = [
    `${PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`,
    `${PROXY_URL}${parsed.pathname}${parsed.search}`,
  ];
  for (const wUrl of workerCandidates) {
    const wRes = await fetchJsonWithTimeout(
      wUrl,
      { Accept: 'application/json' },
      `worker:${cachePrefix}:${wUrl}`,
      1800
    );
    if (wRes.status === 200 && wRes.isJson && wRes.data !== null) {
      return wRes.data;
    }
  }
  const direct = await fetchJsonWithTimeout(
    targetUrl,
    KICK_WEB_HEADERS,
    `direct:${cachePrefix}:${targetUrl}`,
    2800
  );
  return direct.status === 200 && direct.isJson ? direct.data : null;
}

export function extractThumbnailUrl(rawThumb: unknown, fallback = ''): string {
  if (typeof rawThumb === 'string' && rawThumb.startsWith('https://')) return rawThumb;
  if (rawThumb && typeof rawThumb === 'object') {
    const obj = rawThumb as Record<string, unknown>;
    if (typeof obj.src === 'string' && obj.src.startsWith('https://')) return obj.src;
    if (typeof obj.url === 'string' && obj.url.startsWith('https://')) return obj.url;
  }
  return fallback;
}

export function mapKickWebChannel(
  raw: Record<string, unknown>,
  fallbackSlug = ''
): KickStreamItem | null {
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
  const categoryName =
    typeof cats[0]?.name === 'string' ? cats[0].name : rosterEntry?.category || 'Respect RP';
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

function mapKickLivestreamEndpoint(raw: unknown, fallbackSlug: string): KickStreamItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const rosterEntry = RESPECT_ROSTER_MAP.get(fallbackSlug.toLowerCase());

  if ('data' in obj && obj.data === null) {
    return {
      slug: fallbackSlug,
      username: fallbackSlug,
      displayName: rosterEntry?.displayName || fallbackSlug,
      characterName: rosterEntry?.characterName,
      title: rosterEntry?.characterName || fallbackSlug,
      category: rosterEntry?.category || 'Just Chatting',
      categoryAr: rosterEntry?.category || 'Just Chatting',
      language: 'ar',
      isLive: false,
      viewersCount: 0,
      viewerDelta1h: 0,
      thumbnailUrl: '',
      playbackUrl: null,
      chatroomId: null,
      startedAt: '',
      lastSeenHint: rosterEntry?.lastSeenHint,
      isRespectMember: Boolean(rosterEntry),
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
    rosterEntry?.category ||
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
      rosterEntry?.displayName ||
      (typeof inner.channel_slug === 'string'
        ? inner.channel_slug
        : typeof inner.broadcaster_username === 'string'
          ? inner.broadcaster_username
          : fallbackSlug),
    characterName: rosterEntry?.characterName,
    title:
      typeof inner.session_title === 'string' && inner.session_title.trim()
        ? inner.session_title
        : rosterEntry?.characterName || fallbackSlug,
    category: catName,
    categoryAr: catName,
    language: typeof inner.language === 'string' ? inner.language.slice(0, 2).toLowerCase() : 'ar',
    isLive,
    viewersCount: isLive ? viewers : 0,
    viewerDelta1h: 0,
    thumbnailUrl: extractThumbnailUrl(inner.thumbnail),
    playbackUrl,
    chatroomId: null,
    startedAt: typeof inner.created_at === 'string' ? inner.created_at : new Date().toISOString(),
    lastSeenHint: rosterEntry?.lastSeenHint,
    isRespectMember: Boolean(rosterEntry),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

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

export async function fetchKickStreamsReal(options?: {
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

export async function fetchKickChannelReal(slug: string): Promise<{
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

export async function searchKickChannelsReal(rawQ: string): Promise<{
  ok: boolean;
  source: KickSource;
  results: KickStreamItem[];
}> {
  const q = rawQ.trim().replace(/^@/, '').trim();
  if (!q || q.length > 60) {
    return { ok: true, source: 'unavailable', results: [] };
  }

  const sanitized = sanitizeSlug(q);
  const lowerQ = q.toLowerCase();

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

  return {
    ok: sortedResults.length > 0,
    source,
    results: sortedResults,
  };
}
