import fs from 'node:fs';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { RESPECT_ROSTER, RESPECT_ROSTER_MAP } from '../../src/data/respectRoster.ts';
import type {
  KickPreviousBroadcastSummary,
  KickSocialLinks,
  KickStreamItem,
} from '../../src/types.ts';
import { onRosterSnapshotCollected } from './analyticsAndPush.ts';
import { adminGetFirestoreDoc, hasFirestoreAdminCredentials } from './firestoreAdminRest.ts';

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

const WARM_ROSTER_TTL_MS = 45_000;
let warmRosterStreams: KickStreamItem[] = [];
let warmRosterSource: KickSource = 'unavailable';
let warmRosterUpdatedAt = 0;
let warmRosterPromise: Promise<KickStreamItem[]> | null = null;
let warmRosterTimer: ReturnType<typeof setInterval> | null = null;

export { RESPECT_ROSTER, RESPECT_ROSTER_MAP };

export function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), picture-in-picture=(self)');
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

export function resolveHlsMediaContentType(rawContentType: string, pathname: string, isPlaylist: boolean): string {
  if (isPlaylist) return 'application/vnd.apple.mpegurl';
  const lowerPath = pathname.toLowerCase();
  const lowerMime = rawContentType.toLowerCase();
  if (lowerPath.endsWith('.mp4') || lowerPath.endsWith('.m4v')) {
    return lowerMime.startsWith('video/') ? rawContentType : 'video/mp4';
  }
  if (lowerPath.endsWith('.m4s') || lowerPath.endsWith('.m4a')) {
    return lowerMime.startsWith('video/') || lowerMime.startsWith('audio/') ? rawContentType : 'video/iso.segment';
  }
  if (lowerPath.endsWith('.ts')) {
    return 'video/mp2t';
  }
  if (lowerPath.endsWith('.vtt')) {
    return 'text/vtt; charset=utf-8';
  }
  return rawContentType;
}

const DIRECT_CORS_EDGE_SUFFIXES = [
  '.playlist.live-video.net',
  '.hls.live-video.net',
  'stream.kick.com',
  'clips.kick.com',
];

export function isDirectCorsEdgeHost(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  if (host.includes('.playback.live-video.net')) return false;
  return DIRECT_CORS_EDGE_SUFFIXES.some((suffix) =>
    suffix.startsWith('.') ? host.endsWith(suffix) : host === suffix || host.endsWith(`.${suffix}`)
  );
}

export function resolveSignedHlsUri(
  uri: string,
  base: URL,
  parentUrl: URL,
  proxyAll = false
): string | null {
  try {
    const resolved = new URL(uri, base);
    if (!uri.includes('?') && parentUrl.search && !resolved.search) {
      resolved.search = parentUrl.search;
    }
    if (!isAllowedHlsUrl(resolved.toString())) {
      return null;
    }
    if (!proxyAll && isDirectCorsEdgeHost(resolved)) {
      return resolved.toString();
    }
    const extra = proxyAll ? '&proxyAll=1' : '';
    return `/api/hls-proxy?url=${encodeURIComponent(resolved.toString())}${extra}`;
  } catch {
    return null;
  }
}

export function rewriteHlsPlaylist(text: string, finalUrl: URL, proxyAll = false): string {
  const base = new URL('.', finalUrl);
  return text
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#EXT-X-PREFETCH:')) {
        const rawPrefetch = trimmed.slice('#EXT-X-PREFETCH:'.length).trim();
        const safePrefetch = resolveSignedHlsUri(rawPrefetch, base, finalUrl, proxyAll);
        return safePrefetch ? `#EXT-X-PREFETCH:${safePrefetch}` : '';
      }
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
          const safeProxied = resolveSignedHlsUri(uri, base, finalUrl, proxyAll);
          return safeProxied ? `URI="${safeProxied}"` : 'URI=""';
        });
      }
      return resolveSignedHlsUri(trimmed, base, finalUrl, proxyAll) || '';
    })
    .filter((line) => line !== null)
    .join('\n');
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchAllowedHlsUpstream(
  initialUrl: URL,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 3
): Promise<{ res: Response; finalUrl: URL }> {
  let currentUrl = initialUrl;
  for (let hops = 0; hops <= maxRedirects; hops += 1) {
    let upstreamRes: Response | null = null;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (signal.aborted) {
        throw new Error('Aborted');
      }
      try {
        const res = await fetch(currentUrl.toString(), {
          headers,
          signal,
          redirect: 'manual',
        });
        if (
          (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) &&
          attempt === 0
        ) {
          res.body?.cancel().catch(() => {});
          await sleepWithAbort(250, signal);
          continue;
        }
        upstreamRes = res;
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (signal.aborted || attempt === 1) {
          throw err;
        }
        await sleepWithAbort(250, signal);
      }
    }
    if (!upstreamRes) {
      throw lastErr || new Error('Upstream fetch failed');
    }
    if (
      upstreamRes.status === 301 ||
      upstreamRes.status === 302 ||
      upstreamRes.status === 303 ||
      upstreamRes.status === 307 ||
      upstreamRes.status === 308
    ) {
      const loc = upstreamRes.headers.get('location');
      upstreamRes.body?.cancel().catch(() => {});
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
    const extraAdmins = (process.env.EXTRA_ADMIN_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const allowedAdmins = new Set([ADMIN_EMAIL, ...extraAdmins]);
    if (!allowedAdmins.has(email) || user?.emailVerified !== true) {
      return { ok: false, status: 403, error: 'Forbidden: verified admin required' };
    }
    return { ok: true, status: 200 };
  } catch {
    return { ok: false, status: 502, error: 'Failed to verify admin token' };
  } finally {
    clearTimeout(timer);
  }
}

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  role: 'user' | 'moderator' | 'admin';
  permissions: string[];
}

export async function verifyUserBearerToken(
  authHeader: string | undefined
): Promise<{ ok: boolean; status: number; user?: VerifiedFirebaseIdentity; error?: string }> {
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
  const timer = setTimeout(() => controller.abort(), 4000);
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
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }>;
    };
    const u = data.users?.[0];
    const uid = typeof u?.localId === 'string' ? u.localId.trim() : '';
    if (!uid) {
      return { ok: false, status: 401, error: 'User identity not found' };
    }
    const email = typeof u?.email === 'string' ? u.email.toLowerCase() : '';
    const emailVerified = u?.emailVerified === true;
    let displayName = typeof u?.displayName === 'string' ? u.displayName.trim().slice(0, 60) : '';

    const extraAdmins = (process.env.EXTRA_ADMIN_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const allowedAdmins = new Set([ADMIN_EMAIL.toLowerCase(), ...extraAdmins]);

    let role: 'user' | 'moderator' | 'admin' =
      allowedAdmins.has(email) && emailVerified ? 'admin' : 'user';
    let permissions: string[] = role === 'admin' ? ['admin', 'channels', 'feedback', 'moderation', 'community'] : [];

    if (hasFirestoreAdminCredentials()) {
      try {
        const userDocRes = await adminGetFirestoreDoc('users', uid);
        const userDoc = userDocRes.exists ? userDocRes.data : null;
        if (userDoc) {
          if (typeof userDoc.displayName === 'string' && userDoc.displayName.trim()) {
            displayName = userDoc.displayName.trim().slice(0, 60);
          }
          if (role !== 'admin') {
            if (userDoc.role === 'admin') role = 'admin';
            else if (userDoc.role === 'moderator') role = 'moderator';
          }
          if (Array.isArray(userDoc.permissions)) {
            permissions = Array.from(
              new Set([
                ...permissions,
                ...userDoc.permissions.filter((p: unknown): p is string => typeof p === 'string').slice(0, 24),
              ])
            );
          }
        }
      } catch {
        // non-fatal; keep token-verified identity
      }
    }

    return {
      ok: true,
      status: 200,
      user: {
        uid,
        email,
        emailVerified,
        displayName: displayName || email.split('@')[0] || 'عضو',
        role,
        permissions,
      },
    };
  } catch {
    return { ok: false, status: 502, error: 'Failed to verify user token' };
  } finally {
    clearTimeout(timer);
  }
}

export function clearSharedCache(): number {
  const count = cacheMap.size;
  cacheMap.clear();
  warmRosterUpdatedAt = 0;
  return count;
}

function setBoundedCache(key: string, payload: unknown, ttlMs = CACHE_TTL_MS) {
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
  cacheMap.set(key, { expiresAt: now + ttlMs, payload });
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
  timeoutMs = 3000,
  ttlMs = CACHE_TTL_MS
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
    if (cacheKey && ttlMs > 0) {
      setBoundedCache(cacheKey, parsed, ttlMs);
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
      1450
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
    2000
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
  cachePrefix: string,
  ttlMs = CACHE_TTL_MS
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
      ttlMs > 0 ? `worker:${cachePrefix}:${wUrl}` : undefined,
      1800,
      ttlMs
    );
    if (wRes.status === 200 && wRes.isJson && wRes.data !== null) {
      return wRes.data;
    }
  }
  const direct = await fetchJsonWithTimeout(
    targetUrl,
    KICK_WEB_HEADERS,
    ttlMs > 0 ? `direct:${cachePrefix}:${targetUrl}` : undefined,
    3000,
    ttlMs
  );
  return direct.status === 200 && direct.isJson ? direct.data : null;
}

export function isKickOfflineBannerUrl(url: string): boolean {
  return /\/offline_banner\//i.test(url);
}

export function upgradeKickLiveThumbnailUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^https:\/\/web\.kick\.com\/api\/v1\/channels\/(\d+)\/thumbnail\.jpeg/i);
  if (match) {
    return `https://web.kick.com/api/v1/channels/${match[1]}/thumbnail.jpeg?height=1080`;
  }
  return trimmed;
}

export function buildKickLiveThumbnailUrl(channelId: number | null | undefined): string {
  if (typeof channelId === 'number' && Number.isFinite(channelId) && channelId > 0) {
    return `https://web.kick.com/api/v1/channels/${Math.trunc(channelId)}/thumbnail.jpeg?height=1080`;
  }
  return '';
}

function pickBestSrcFromSrcset(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  let bestUrl = '';
  let bestScore = -1;
  for (const part of raw.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0] || '';
    if (!url.startsWith('https://')) continue;
    const desc = (tokens[1] || '').toLowerCase();
    let score = 0;
    if (desc.endsWith('w')) {
      score = parseFloat(desc) || 0;
    } else if (desc.endsWith('x')) {
      score = (parseFloat(desc) || 0) * 1000;
    }
    if (score >= bestScore) {
      bestScore = score;
      bestUrl = url;
    }
  }
  return bestUrl;
}

export function extractThumbnailUrl(rawThumb: unknown, fallback = ''): string {
  if (typeof rawThumb === 'string' && rawThumb.startsWith('https://')) {
    return upgradeKickLiveThumbnailUrl(rawThumb);
  }
  if (rawThumb && typeof rawThumb === 'object') {
    const obj = rawThumb as Record<string, unknown>;
    const bestResponsive =
      pickBestSrcFromSrcset(obj.responsive) || pickBestSrcFromSrcset(obj.srcset);
    if (bestResponsive) return upgradeKickLiveThumbnailUrl(bestResponsive);
    if (typeof obj.src === 'string' && obj.src.startsWith('https://')) {
      return upgradeKickLiveThumbnailUrl(obj.src);
    }
    if (typeof obj.url === 'string' && obj.url.startsWith('https://')) {
      return upgradeKickLiveThumbnailUrl(obj.url);
    }
  }
  return fallback;
}

export function normalizeSocialUrl(
  platform: keyof KickSocialLinks,
  rawValue: unknown
): string | undefined {
  if (typeof rawValue !== 'string') return undefined;
  const trimmed = rawValue.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanHandle = trimmed.replace(/^@/, '');
  switch (platform) {
    case 'twitter':
      return `https://x.com/${cleanHandle}`;
    case 'instagram':
      return `https://instagram.com/${cleanHandle}`;
    case 'youtube':
      return trimmed.includes('youtube.com') || trimmed.includes('youtu.be')
        ? `https://${trimmed}`
        : `https://youtube.com/@${cleanHandle}`;
    case 'tiktok':
      return `https://tiktok.com/@${cleanHandle}`;
    case 'facebook':
      return `https://facebook.com/${cleanHandle}`;
    case 'discord':
      return trimmed.includes('discord')
        ? `https://${trimmed}`
        : `https://discord.gg/${cleanHandle}`;
    default:
      return undefined;
  }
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
  const recentCatsRaw = Array.isArray(raw.recent_categories)
    ? (raw.recent_categories as Array<Record<string, unknown>>)
    : cats;
  const recentCategories = Array.from(
    new Set(
      recentCatsRaw
        .map((c) => (typeof c?.name === 'string' ? c.name.trim() : ''))
        .filter(Boolean)
    )
  ).slice(0, 6);

  const categoryName =
    typeof cats[0]?.name === 'string' ? cats[0].name : rosterEntry?.category || 'Respect RP';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<
    string,
    unknown
  > | null;
  const offlineBannerObj = (raw.offline_banner_image && typeof raw.offline_banner_image === 'object'
    ? raw.offline_banner_image
    : null) as Record<string, unknown> | null;
  const mainBannerObj = (raw.banner_image && typeof raw.banner_image === 'object'
    ? raw.banner_image
    : null) as Record<string, unknown> | null;
  const avatarUrl = typeof userObj.profile_pic === 'string' ? userObj.profile_pic : '';
  const mainBannerUrl =
    (typeof mainBannerObj?.url === 'string' ? mainBannerObj.url : undefined) ||
    (typeof mainBannerObj?.src === 'string' ? mainBannerObj.src : undefined) ||
    undefined;
  const offlineBannerUrl =
    (typeof offlineBannerObj?.src === 'string' ? offlineBannerObj.src : undefined) ||
    (typeof offlineBannerObj?.url === 'string' ? offlineBannerObj.url : undefined) ||
    undefined;
  const bannerUrl = mainBannerUrl || offlineBannerUrl || undefined;

  const rawViewerCount = Number(ls?.viewer_count);
  const viewers =
    Number.isFinite(rawViewerCount) && rawViewerCount >= 0 && rawViewerCount <= 2_500_000
      ? Math.round(rawViewerCount)
      : 0;
  const playbackUrl =
    typeof raw.playback_url === 'string' && raw.playback_url.startsWith('https://')
      ? raw.playback_url
      : null;

  const isLive = Boolean(ls?.is_live) && Boolean(playbackUrl);
  const kickChannelId = typeof raw.id === 'number' ? raw.id : Number(raw.id) || null;
  const liveApiThumbUrl = isLive ? buildKickLiveThumbnailUrl(kickChannelId) : '';
  const rawLsThumb = extractThumbnailUrl(thumbObj || ls?.thumbnail);
  const validLsThumb =
    rawLsThumb && !(isLive && isKickOfflineBannerUrl(rawLsThumb)) ? rawLsThumb : '';
  const thumbUrl = isLive
    ? validLsThumb || liveApiThumbUrl || mainBannerUrl || offlineBannerUrl || avatarUrl || ''
    : validLsThumb || mainBannerUrl || offlineBannerUrl || avatarUrl || '';
  const lastBroadcastAt =
    (typeof ls?.created_at === 'string' ? ls.created_at : null) ||
    (typeof prevStreams[0]?.created_at === 'string' ? prevStreams[0].created_at : null) ||
    null;

  const socialLinks: KickSocialLinks = {};
  const ig = normalizeSocialUrl('instagram', userObj.instagram);
  const tw = normalizeSocialUrl('twitter', userObj.twitter);
  const yt = normalizeSocialUrl('youtube', userObj.youtube);
  const dc = normalizeSocialUrl('discord', userObj.discord);
  const tt = normalizeSocialUrl('tiktok', userObj.tiktok);
  const fb = normalizeSocialUrl('facebook', userObj.facebook);
  if (ig) socialLinks.instagram = ig;
  if (tw) socialLinks.twitter = tw;
  if (yt) socialLinks.youtube = yt;
  if (dc) socialLinks.discord = dc;
  if (tt) socialLinks.tiktok = tt;
  if (fb) socialLinks.facebook = fb;

  const previousBroadcasts: KickPreviousBroadcastSummary[] = prevStreams.slice(0, 8).map((pv) => {
    const pCats = Array.isArray(pv.categories) ? (pv.categories as Array<Record<string, unknown>>) : [];
    const durationRaw = typeof pv.duration === 'number' ? pv.duration : 0;
    const durationSec = durationRaw > 10000 ? Math.round(durationRaw / 1000) : Math.round(durationRaw);
    return {
      id: String(pv.id || pv.slug || pv.created_at || ''),
      title: typeof pv.session_title === 'string' && pv.session_title.trim() ? pv.session_title : slug,
      views: typeof pv.views === 'number' ? pv.views : 0,
      durationSec,
      createdAt: typeof pv.created_at === 'string' ? pv.created_at : '',
      category: typeof pCats[0]?.name === 'string' ? pCats[0].name : undefined,
      thumbnailUrl: extractThumbnailUrl(pv.thumbnail) || undefined,
    };
  });

  const bio = typeof userObj.bio === 'string' && userObj.bio.trim() ? userObj.bio.trim() : undefined;
  const verified = Boolean(raw.verified);
  const subscriberBadgesCount = Array.isArray(raw.subscriber_badges) ? raw.subscriber_badges.length : 0;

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
    followersCount: Number(raw.followers_count) || 0,
    thumbnailUrl: thumbUrl,
    avatarUrl,
    bannerUrl,
    bio,
    verified,
    subscriberBadgesCount,
    recentCategories,
    socialLinks: Object.keys(socialLinks).length > 0 ? socialLinks : undefined,
    previousBroadcasts: previousBroadcasts.length > 0 ? previousBroadcasts : undefined,
    playbackUrl: isLive ? playbackUrl : null,
    kickChannelId: typeof raw.id === 'number' ? raw.id : Number(raw.id) || null,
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
  const rawInnerViewers = Number(inner.viewers ?? inner.viewer_count);
  const viewers =
    Number.isFinite(rawInnerViewers) && rawInnerViewers >= 0 && rawInnerViewers <= 2_500_000
      ? Math.round(rawInnerViewers)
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

async function hydrateSlugsList(targetSlugs: string[]): Promise<{
  resolvedSource: KickSource;
  items: KickStreamItem[];
}> {
  let resolvedSource: KickSource = 'unavailable';
  const settled = await runWithConcurrency(targetSlugs, 14, async (slug) => {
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

  return { resolvedSource, items: hydrated };
}

export async function refreshFullRosterSnapshot(force = false): Promise<KickStreamItem[]> {
  if (!force && warmRosterStreams.length > 0 && Date.now() - warmRosterUpdatedAt < WARM_ROSTER_TTL_MS) {
    return warmRosterStreams;
  }
  if (warmRosterPromise) {
    return warmRosterPromise;
  }

  warmRosterPromise = (async () => {
    try {
      const allSlugs = RESPECT_ROSTER.map((r) => r.slug);
      const { resolvedSource, items } = await hydrateSlugsList(allSlugs);
      if (items.length > 0) {
        const prevMap = new Map(warmRosterStreams.map((s) => [s.slug.toLowerCase(), s]));
        const nextMap = new Map<string, KickStreamItem>();
        for (const [k, v] of prevMap) {
          nextMap.set(k, v);
        }
        for (const item of items) {
          nextMap.set(item.slug.toLowerCase(), item);
        }
        warmRosterStreams = Array.from(nextMap.values());
        warmRosterSource = resolvedSource !== 'unavailable' ? resolvedSource : warmRosterSource;
        warmRosterUpdatedAt = Date.now();
        try {
          onRosterSnapshotCollected(warmRosterStreams);
        } catch {
          // Non-blocking analytics & push dispatch
        }
      }
      return warmRosterStreams;
    } finally {
      warmRosterPromise = null;
    }
  })();

  return warmRosterPromise;
}

export function startRosterBackgroundWarming(): void {
  if (warmRosterTimer) return;
  void refreshFullRosterSnapshot(false).catch(() => {});
  warmRosterTimer = setInterval(() => {
    void refreshFullRosterSnapshot(true).catch(() => {});
  }, WARM_ROSTER_TTL_MS);
  if (typeof warmRosterTimer.unref === 'function') {
    warmRosterTimer.unref();
  }
}

export async function fetchKickStreamsReal(options?: {
  langFilter?: string;
  categoryFilter?: string;
  sort?: string;
  slugs?: string[];
  batch?: number;
  size?: number;
  liveOnly?: boolean;
  all?: boolean;
}): Promise<{
  ok: boolean;
  source: KickSource;
  errorCode?: string;
  message?: string;
  totalRosterCount: number;
  snapshotWarm?: boolean;
  streams: KickStreamItem[];
}> {
  if (options?.all) {
    if (warmRosterStreams.length > 0) {
      if (Date.now() - warmRosterUpdatedAt > WARM_ROSTER_TTL_MS && !warmRosterPromise) {
        void refreshFullRosterSnapshot(true).catch(() => {});
      }
      return {
        ok: true,
        source: warmRosterSource === 'unavailable' ? 'cloudflare-worker' : warmRosterSource,
        totalRosterCount: RESPECT_ROSTER.length,
        snapshotWarm: true,
        streams: filterAndSortStreams(
          warmRosterStreams,
          options.langFilter,
          options.categoryFilter,
          options.sort,
          options.liveOnly
        ),
      };
    }

    const warmed = await refreshFullRosterSnapshot(false);
    if (warmed.length > 0) {
      return {
        ok: true,
        source: warmRosterSource === 'unavailable' ? 'cloudflare-worker' : warmRosterSource,
        totalRosterCount: RESPECT_ROSTER.length,
        snapshotWarm: true,
        streams: filterAndSortStreams(
          warmed,
          options.langFilter,
          options.categoryFilter,
          options.sort,
          options.liveOnly
        ),
      };
    }
  }

  let targetSlugs: string[];
  if (options?.slugs && options.slugs.length > 0) {
    targetSlugs = options.slugs.slice(0, 80);
  } else {
    const batch = Math.max(0, options?.batch ?? 0);
    const size = Math.min(60, Math.max(1, options?.size ?? 32));
    const start = batch * size;
    targetSlugs = RESPECT_ROSTER.slice(start, start + size).map((r) => r.slug);
  }

  const { resolvedSource, items: hydrated } = await hydrateSlugsList(targetSlugs);

  if (hydrated.length > 0) {
    return {
      ok: true,
      source: resolvedSource,
      totalRosterCount: RESPECT_ROSTER.length,
      snapshotWarm: false,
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
            thumbnailUrl: (() => {
              const liveApiThumb = isLive
                ? buildKickLiveThumbnailUrl(chMapped?.kickChannelId ?? lsMapped.kickChannelId)
                : '';
              const lsThumb = lsMapped.thumbnailUrl
                ? upgradeKickLiveThumbnailUrl(lsMapped.thumbnailUrl)
                : '';
              const chThumb = chMapped?.thumbnailUrl
                ? upgradeKickLiveThumbnailUrl(chMapped.thumbnailUrl)
                : '';
              if (isLive) {
                if (lsThumb && !isKickOfflineBannerUrl(lsThumb)) return lsThumb;
                if (chThumb && !isKickOfflineBannerUrl(chThumb)) return chThumb;
                return liveApiThumb || chMapped?.bannerUrl || chThumb || lsThumb || '';
              }
              return lsThumb || chThumb || '';
            })(),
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
      bannerUrl: chMapped?.bannerUrl,
      bio: chMapped?.bio,
      verified: chMapped?.verified,
      subscriberBadgesCount: chMapped?.subscriberBadgesCount,
      recentCategories: chMapped?.recentCategories,
      socialLinks: chMapped?.socialLinks,
      previousBroadcasts: chMapped?.previousBroadcasts,
      followersCount: chMapped?.followersCount || 0,
      lastBroadcastAt: chMapped?.lastBroadcastAt || (isLive ? lsMapped?.startedAt : null) || null,
      lastSeenHint: rosterEntry?.lastSeenHint,
      isRespectMember: Boolean(rosterEntry),
      kickChannelId: chMapped?.kickChannelId ?? null,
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

export interface KickReplayEntryServer {
  id: string;
  kind: 'vod' | 'clip';
  channelSlug: string;
  title: string;
  category: string;
  durationSec: number;
  views: number;
  thumbnailUrl: string;
  playbackUrl: string | null;
  externalUrl: string;
  createdAt: string;
  creatorName?: string;
  subOnly?: boolean;
}

export async function fetchKickReplaysReal(
  slug: string,
  sortParam: 'view' | 'date' = 'view'
): Promise<{
  ok: boolean;
  vods: KickReplayEntryServer[];
  clips: KickReplayEntryServer[];
}> {
  const channelRes = await fetchKickChannelReal(slug).catch(() => null);
  const channelId = channelRes?.channel?.kickChannelId ?? null;
  const apiSlug = channelRes?.channel?.username || slug;

  const [webVideosData, v2VideosData, v2ClipsData, webClipsData] = await Promise.all([
    channelId
      ? fetchJsonWithTimeout(
          `https://web.kick.com/api/v1/channels/${channelId}/videos`,
          KICK_WEB_HEADERS,
          `webvods:${channelId}`,
          3200,
          60_000
        ).then((r) => (r.status === 200 ? r.data : null))
      : Promise.resolve(null),
    fetchKickAnyThroughProxyOrDirect(
      `https://kick.com/api/v2/channels/${encodeURIComponent(apiSlug)}/videos`,
      `vods:${apiSlug}`,
      60_000
    ),
    fetchKickAnyThroughProxyOrDirect(
      `https://kick.com/api/v2/channels/${encodeURIComponent(apiSlug)}/clips?cursor=0&sort=${sortParam}&time=all`,
      `clips:${apiSlug}:${sortParam}`,
      60_000
    ),
    channelId
      ? fetchJsonWithTimeout(
          `https://web.kick.com/api/v1/channels/${channelId}/clips`,
          KICK_WEB_HEADERS,
          `webclips:${channelId}`,
          3200,
          60_000
        ).then((r) => (r.status === 200 ? r.data : null))
      : Promise.resolve(null),
  ]);

  const v2List = Array.isArray(v2VideosData) ? (v2VideosData as Array<Record<string, unknown>>) : [];
  const v2ByTitleOrDate = new Map<string, { uuid: string; source: string | null; subOnly: boolean }>();
  for (const v of v2List) {
    const videoObj = (v.video && typeof v.video === 'object' ? v.video : {}) as Record<string, unknown>;
    const uuid = typeof videoObj.uuid === 'string' ? videoObj.uuid : '';
    const src =
      typeof v.source === 'string' && v.source.startsWith('https://')
        ? v.source
        : typeof videoObj.s3 === 'string' && videoObj.s3.startsWith('https://')
          ? videoObj.s3
          : null;
    const subOnly =
      videoObj.status === 'subscriber_only' ||
      videoObj.status === 'sub_only' ||
      videoObj.is_private === true;
    const titleKey = typeof v.session_title === 'string' ? v.session_title.trim() : '';
    if (titleKey) {
      v2ByTitleOrDate.set(titleKey, { uuid, source: src, subOnly });
    }
  }

  const webVideosArr =
    webVideosData &&
    typeof webVideosData === 'object' &&
    Array.isArray((webVideosData as { data?: unknown }).data)
      ? ((webVideosData as { data: Array<Record<string, unknown>> }).data)
      : [];

  let vods: KickReplayEntryServer[] = [];

  if (webVideosArr.length > 0 && channelId) {
    const candidates = webVideosArr.filter((v) => !v.is_live).slice(0, 18);
    const publicNeedResolve = candidates
      .filter((v) => {
        const st = typeof v.status === 'string' ? v.status : 'public';
        const rec = typeof v.recording_url === 'string' ? v.recording_url : '';
        return st === 'public' && !rec.startsWith('https://');
      })
      .slice(0, 12);

    const recordingMap = new Map<string, string>();
    await runWithConcurrency(publicNeedResolve, 6, async (v) => {
      const vidId = String(v.id || '');
      if (!vidId) return;
      const detailRes = await fetchJsonWithTimeout(
        `https://web.kick.com/api/v1/channels/${channelId}/videos/${encodeURIComponent(vidId)}`,
        KICK_WEB_HEADERS,
        `vod_rec:${channelId}:${vidId}`,
        3200,
        10 * 60_000
      );
      if (detailRes.status === 200 && detailRes.data && typeof detailRes.data === 'object') {
        const inner = (detailRes.data as { data?: Record<string, unknown> }).data;
        const recUrl = typeof inner?.recording_url === 'string' ? inner.recording_url.trim() : '';
        if (recUrl.startsWith('https://')) {
          recordingMap.set(vidId, recUrl);
        }
      }
    });

    vods = candidates.map((v) => {
      const vidId = String(v.id || '');
      const title = typeof v.title === 'string' && v.title.trim() ? v.title.trim() : slug;
      const catObj = (v.category && typeof v.category === 'object' ? v.category : null) as Record<
        string,
        unknown
      > | null;
      const status = typeof v.status === 'string' ? v.status : 'public';
      const subOnly = status === 'sub_only' || status === 'subscriber_only';
      const v2Match = v2ByTitleOrDate.get(title);
      const rawRec =
        (typeof v.recording_url === 'string' && v.recording_url.startsWith('https://')
          ? v.recording_url
          : null) ||
        recordingMap.get(vidId) ||
        v2Match?.source ||
        null;
      const durationVal = typeof v.duration === 'number' ? v.duration : 0;
      const durationSec = durationVal > 86400 ? Math.round(durationVal / 1000) : Math.round(durationVal);
      const extUuid = v2Match?.uuid || vidId;

      return {
        id: vidId,
        kind: 'vod',
        channelSlug: slug,
        title,
        category: typeof catObj?.name === 'string' ? catObj.name : 'Live Replay',
        durationSec,
        views: typeof v.viewer_count === 'number' ? v.viewer_count : 0,
        thumbnailUrl: extractThumbnailUrl(v.thumbnail),
        playbackUrl: rawRec,
        externalUrl: extUuid ? `https://kick.com/${slug}/videos/${extUuid}` : `https://kick.com/${slug}/videos`,
        createdAt: typeof v.start_time === 'string' ? v.start_time : new Date().toISOString(),
        subOnly,
      };
    });
  } else {
    vods = v2List
      .filter((v) => !v.is_live)
      .slice(0, 18)
      .map((v) => {
        const videoObj = (v.video && typeof v.video === 'object' ? v.video : {}) as Record<string, unknown>;
        const uuid = typeof videoObj.uuid === 'string' ? videoObj.uuid : String(v.id || '');
        const cats = Array.isArray(v.categories) ? (v.categories as Array<Record<string, unknown>>) : [];
        const rawSource =
          typeof v.source === 'string' && v.source.startsWith('https://')
            ? v.source
            : typeof videoObj.s3 === 'string' && videoObj.s3.startsWith('https://')
              ? videoObj.s3
              : null;
        const durationMs = typeof v.duration === 'number' ? v.duration : 0;
        const durationSec = durationMs > 10000 ? Math.round(durationMs / 1000) : Math.round(durationMs);
        const subOnly =
          videoObj.status === 'subscriber_only' ||
          videoObj.status === 'sub_only' ||
          videoObj.is_private === true;

        return {
          id: uuid || String(v.id || ''),
          kind: 'vod',
          channelSlug: slug,
          title: typeof v.session_title === 'string' && v.session_title.trim() ? v.session_title : slug,
          category: typeof cats[0]?.name === 'string' ? cats[0].name : 'Live Replay',
          durationSec,
          views: typeof v.views === 'number' ? v.views : typeof videoObj.views === 'number' ? videoObj.views : 0,
          thumbnailUrl: extractThumbnailUrl(v.thumbnail),
          playbackUrl: rawSource,
          externalUrl: uuid ? `https://kick.com/${slug}/videos/${uuid}` : `https://kick.com/${slug}/videos`,
          createdAt: typeof v.created_at === 'string' ? v.created_at : new Date().toISOString(),
          subOnly,
        };
      });
  }

  if (sortParam === 'view') {
    vods.sort((a, b) => (b.views || 0) - (a.views || 0));
  } else {
    vods.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  const clipsObj = (v2ClipsData && typeof v2ClipsData === 'object' && !Array.isArray(v2ClipsData)
    ? v2ClipsData
    : {}) as {
    clips?: Array<Record<string, unknown>>;
  };
  const webClipsInner =
    webClipsData && typeof webClipsData === 'object'
      ? ((webClipsData as { data?: { clips?: Array<Record<string, unknown>> } }).data ?? {})
      : {};
  const rawClips =
    Array.isArray(clipsObj.clips) && clipsObj.clips.length > 0
      ? clipsObj.clips
      : Array.isArray(webClipsInner.clips)
        ? webClipsInner.clips
        : [];

  const clips: KickReplayEntryServer[] = rawClips.slice(0, 20).map((c) => {
    const catObj = (c.category && typeof c.category === 'object' ? c.category : null) as Record<string, unknown> | null;
    const creatorObj = (c.creator && typeof c.creator === 'object' ? c.creator : null) as Record<string, unknown> | null;
    const playbackUrl =
      (typeof c.video_url === 'string' && c.video_url.startsWith('https://') ? c.video_url : null) ||
      (typeof c.clip_url === 'string' && c.clip_url.startsWith('https://') ? c.clip_url : null) ||
      (typeof c.playback_url === 'string' && c.playback_url.startsWith('https://') ? c.playback_url : null);
    const id = typeof c.id === 'string' ? c.id : String(c.id || '');
    return {
      id,
      kind: 'clip',
      channelSlug: slug,
      title: typeof c.title === 'string' && c.title.trim() ? c.title : slug,
      category: typeof catObj?.name === 'string' ? catObj.name : 'Clip',
      durationSec: typeof c.duration === 'number' ? Math.round(c.duration) : 30,
      views:
        typeof c.view_count === 'number'
          ? c.view_count
          : typeof c.views_count === 'number'
            ? c.views_count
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

  return { ok: true, vods, clips };
}

export interface KickLiveDvrInfo {
  id: string;
  playbackUrl: string;
  startedAt: string;
  durationSec: number;
  title: string;
  thumbnailUrl: string;
  isLiveRecording: boolean;
  externalUrl: string;
}

export async function fetchKickLiveDvrReal(slug: string): Promise<{
  ok: boolean;
  available: boolean;
  dvr: KickLiveDvrInfo | null;
  reason?: string;
}> {
  const channelRes = await fetchKickChannelReal(slug).catch(() => null);
  const channel = channelRes?.channel;
  const channelId = channel?.kickChannelId ?? null;
  const apiSlug = channel?.username || slug;

  if (!channel || !channel.isLive) {
    return { ok: true, available: false, dvr: null, reason: 'offline' };
  }

  const startedMs = channel.startedAt ? new Date(channel.startedAt).getTime() : 0;
  const elapsedSec = startedMs > 0 ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000)) : 0;

  const [webVideosData, v2VideosData] = await Promise.all([
    channelId
      ? fetchJsonWithTimeout(
          `https://web.kick.com/api/v1/channels/${channelId}/videos`,
          KICK_WEB_HEADERS,
          `livedvr_web:${channelId}`,
          3200,
          15_000
        ).then((r) => (r.status === 200 ? r.data : null))
      : Promise.resolve(null),
    fetchKickAnyThroughProxyOrDirect(
      `https://kick.com/api/v2/channels/${encodeURIComponent(apiSlug)}/videos`,
      `livedvr_v2:${apiSlug}`,
      15_000
    ),
  ]);

  const webVideosArr =
    webVideosData &&
    typeof webVideosData === 'object' &&
    Array.isArray((webVideosData as { data?: unknown }).data)
      ? ((webVideosData as { data: Array<Record<string, unknown>> }).data)
      : [];

  const v2List = Array.isArray(v2VideosData) ? (v2VideosData as Array<Record<string, unknown>>) : [];

  const isSameSession = (isoStr: string | undefined): boolean => {
    if (!isoStr || startedMs <= 0) return false;
    const t = new Date(isoStr).getTime();
    if (!Number.isFinite(t)) return false;
    return Math.abs(t - startedMs) <= 20 * 60_000;
  };

  // 1) Prefer web.kick.com video entry marked is_live or matching startedAt
  if (webVideosArr.length > 0 && channelId) {
    const liveCandidate =
      webVideosArr.find((v) => v.is_live === true) ||
      webVideosArr.find((v) => typeof v.start_time === 'string' && isSameSession(v.start_time));

    if (liveCandidate) {
      const status = typeof liveCandidate.status === 'string' ? liveCandidate.status : 'public';
      if (status === 'sub_only' || status === 'subscriber_only') {
        return { ok: true, available: false, dvr: null, reason: 'sub_only' };
      }
      const vidId = String(liveCandidate.id || '');
      let recUrl =
        typeof liveCandidate.recording_url === 'string' &&
        liveCandidate.recording_url.startsWith('https://')
          ? liveCandidate.recording_url.trim()
          : '';

      if (!recUrl && vidId) {
        const detailRes = await fetchJsonWithTimeout(
          `https://web.kick.com/api/v1/channels/${channelId}/videos/${encodeURIComponent(vidId)}`,
          KICK_WEB_HEADERS,
          `livedvr_rec:${channelId}:${vidId}`,
          3500,
          15_000
        );
        if (detailRes.status === 200 && detailRes.data && typeof detailRes.data === 'object') {
          const inner = (detailRes.data as { data?: Record<string, unknown> }).data;
          const candidateUrl =
            typeof inner?.recording_url === 'string' ? inner.recording_url.trim() : '';
          if (candidateUrl.startsWith('https://')) {
            recUrl = candidateUrl;
          }
        }
      }

      if (recUrl) {
        const durVal = typeof liveCandidate.duration === 'number' ? liveCandidate.duration : 0;
        const durSec = durVal > 86400 ? Math.round(durVal / 1000) : Math.round(durVal);
        const startIso =
          typeof liveCandidate.start_time === 'string'
            ? liveCandidate.start_time
            : channel.startedAt || new Date().toISOString();
        return {
          ok: true,
          available: true,
          dvr: {
            id: vidId || `live_dvr_${apiSlug}`,
            playbackUrl: recUrl,
            startedAt: startIso,
            durationSec: Math.max(durSec, elapsedSec),
            title:
              typeof liveCandidate.title === 'string' && liveCandidate.title.trim()
                ? liveCandidate.title.trim()
                : channel.title || channel.displayName,
            thumbnailUrl: extractThumbnailUrl(liveCandidate.thumbnail) || channel.thumbnailUrl || '',
            isLiveRecording: true,
            externalUrl: vidId
              ? `https://kick.com/${apiSlug}/videos/${vidId}`
              : `https://kick.com/${apiSlug}`,
          },
        };
      }
    }
  }

  // 2) Fallback: v2 videos endpoint marked is_live or matching startedAt
  if (v2List.length > 0) {
    const liveV2 =
      v2List.find((v) => v.is_live === true) ||
      v2List.find((v) => typeof v.created_at === 'string' && isSameSession(v.created_at));

    if (liveV2) {
      const videoObj = (liveV2.video && typeof liveV2.video === 'object' ? liveV2.video : {}) as Record<
        string,
        unknown
      >;
      const subOnly =
        videoObj.status === 'subscriber_only' ||
        videoObj.status === 'sub_only' ||
        videoObj.is_private === true;
      if (subOnly) {
        return { ok: true, available: false, dvr: null, reason: 'sub_only' };
      }
      const src =
        typeof liveV2.source === 'string' && liveV2.source.startsWith('https://')
          ? liveV2.source.trim()
          : typeof videoObj.s3 === 'string' && videoObj.s3.startsWith('https://')
            ? videoObj.s3.trim()
            : '';
      if (src) {
        const uuid = typeof videoObj.uuid === 'string' ? videoObj.uuid : String(liveV2.id || '');
        const durMs = typeof liveV2.duration === 'number' ? liveV2.duration : 0;
        const durSec = durMs > 10000 ? Math.round(durMs / 1000) : Math.round(durMs);
        return {
          ok: true,
          available: true,
          dvr: {
            id: uuid || `live_dvr_${apiSlug}`,
            playbackUrl: src,
            startedAt:
              typeof liveV2.created_at === 'string'
                ? liveV2.created_at
                : channel.startedAt || new Date().toISOString(),
            durationSec: Math.max(durSec, elapsedSec),
            title:
              typeof liveV2.session_title === 'string' && liveV2.session_title.trim()
                ? liveV2.session_title.trim()
                : channel.title || channel.displayName,
            thumbnailUrl: extractThumbnailUrl(liveV2.thumbnail) || channel.thumbnailUrl || '',
            isLiveRecording: true,
            externalUrl: uuid
              ? `https://kick.com/${apiSlug}/videos/${uuid}`
              : `https://kick.com/${apiSlug}`,
          },
        };
      }
    }
  }

  return { ok: true, available: false, dvr: null, reason: 'not_recorded_yet' };
}

export interface KickLiveChatMessageServer {
  id: string;
  authorName: string;
  authorColor?: string;
  badgeLabel?: string;
  text: string;
  createdAt: string;
}

export async function fetchKickChannelChatReal(
  slug: string,
  channelIdHint?: number | null
): Promise<{
  ok: boolean;
  channelId: number | null;
  chatroomId: number | null;
  messages: KickLiveChatMessageServer[];
  pinnedMessage?: { authorName: string; text: string } | null;
}> {
  let channelId = typeof channelIdHint === 'number' && channelIdHint > 0 ? channelIdHint : null;
  let chatroomId: number | null = null;

  if (!channelId) {
    const chRes = await fetchKickChannelReal(slug).catch(() => null);
    channelId = chRes?.channel?.kickChannelId ?? null;
    chatroomId = chRes?.channel?.chatroomId ?? null;
  }

  if (!channelId) {
    return { ok: false, channelId: null, chatroomId, messages: [] };
  }

  let payload = await fetchJsonWithTimeout(
    `https://web.kick.com/api/v1/chat/${channelId}/history`,
    KICK_WEB_HEADERS,
    `chat_hist:${channelId}`,
    2500,
    2500
  ).then((r) => (r.status === 200 ? r.data : null));

  if (!payload) {
    payload = await fetchKickAnyThroughProxyOrDirect(
      `https://kick.com/api/v2/channels/${channelId}/messages`,
      `chat_v2:${channelId}`,
      2500
    );
  }

  const dataObj =
    payload && typeof payload === 'object' && (payload as { data?: unknown }).data
      ? ((payload as { data: Record<string, unknown> }).data)
      : {};
  const rawMsgs = Array.isArray(dataObj.messages)
    ? (dataObj.messages as Array<Record<string, unknown>>)
    : [];

  const messages: KickLiveChatMessageServer[] = rawMsgs
    .map((m) => {
      const sender = (m.sender && typeof m.sender === 'object' ? m.sender : {}) as Record<
        string,
        unknown
      >;
      const identity = (sender.identity && typeof sender.identity === 'object'
        ? sender.identity
        : {}) as Record<string, unknown>;
      const badges = Array.isArray(identity.badges)
        ? (identity.badges as Array<Record<string, unknown>>)
        : [];
      const topBadge = badges.find((b) => typeof b?.text === 'string' && b.text) || badges[0];
      const badgeLabel =
        typeof topBadge?.text === 'string' && topBadge.text.trim()
          ? topBadge.text.trim()
          : typeof topBadge?.type === 'string' && topBadge.type !== 'subscriber'
            ? topBadge.type
            : undefined;
      const content = typeof m.content === 'string' ? m.content.trim() : '';
      return {
        id: String(m.id || ''),
        authorName: typeof sender.username === 'string' && sender.username ? sender.username : 'KickUser',
        authorColor:
          typeof identity.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(identity.color)
            ? identity.color
            : undefined,
        badgeLabel,
        text: content.slice(0, 400),
        createdAt: typeof m.created_at === 'string' ? m.created_at : new Date().toISOString(),
      };
    })
    .filter((m) => Boolean(m.id && m.text))
    .reverse();

  let pinnedMessage: { authorName: string; text: string } | null = null;
  const pinnedRaw =
    dataObj.pinned_message && typeof dataObj.pinned_message === 'object'
      ? (dataObj.pinned_message as Record<string, unknown>)
      : null;
  if (pinnedRaw && pinnedRaw.message && typeof pinnedRaw.message === 'object') {
    const pm = pinnedRaw.message as Record<string, unknown>;
    const pSender = (pm.sender && typeof pm.sender === 'object' ? pm.sender : {}) as Record<
      string,
      unknown
    >;
    const pText = typeof pm.content === 'string' ? pm.content.trim() : '';
    if (pText) {
      pinnedMessage = {
        authorName: typeof pSender.username === 'string' ? pSender.username : 'Kick',
        text: pText.slice(0, 300),
      };
    }
  }

  return {
    ok: true,
    channelId,
    chatroomId,
    messages,
    pinnedMessage,
  };
}
