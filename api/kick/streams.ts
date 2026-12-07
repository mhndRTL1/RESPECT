import type { IncomingMessage, ServerResponse } from 'node:http';

const PROXY_URL = 'https://kick-proxy.mhnd-respect.workers.dev';
const SLUG_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;

const KICK_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'Kick/1.0',
};

const CURATED_KICK_USERNAMES = [
  'drb7h',
  'shong',
  'sxrob',
  'abuzaid',
  's7s',
  'xqc',
  'adinross',
  'westcol',
  'trainwreckstv',
  'nickmercs',
  'maherco',
  'banderitax',
  'aboflah',
  'm7mdxd',
  'badr',
  'omar',
];

function sanitizeSlug(raw: string): string | null {
  const cleaned = raw.trim().replace(/^@/, '').toLowerCase();
  return SLUG_REGEX.test(cleaned) ? cleaned : null;
}

async function fetchJson(url: string, headers: Record<string, string>, timeoutMs = 3200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    const text = await res.text();
    const trimmed = text.trim();
    if (!res.ok || !trimmed) {
      return { status: res.status, data: null as Record<string, unknown> | null };
    }
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 502, data: null as Record<string, unknown> | null };
    }
    return { status: res.status, data: parsed as Record<string, unknown> };
  } catch {
    return { status: 502, data: null as Record<string, unknown> | null };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchKickV2(targetUrl: string): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const pathPart = new URL(targetUrl).pathname;
  const workerCandidates = [
    `${PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`,
    `${PROXY_URL}${pathPart}`,
  ];

  const directPromise = fetchJson(targetUrl, KICK_HEADERS, 3200);
  for (const wUrl of workerCandidates) {
    const wRes = await fetchJson(wUrl, { Accept: 'application/json' }, 2200);
    if (wRes.status === 200 && wRes.data) {
      return wRes;
    }
  }
  return directPromise;
}

function mapChannelV2(data: Record<string, unknown>, fallbackSlug: string) {
  const slug = typeof data.slug === 'string' && data.slug ? data.slug : fallbackSlug;
  const userObj = (data.user && typeof data.user === 'object' ? data.user : {}) as Record<string, unknown>;
  const ls = (data.livestream && typeof data.livestream === 'object' ? data.livestream : null) as Record<string, unknown> | null;
  const chatroom = (data.chatroom && typeof data.chatroom === 'object' ? data.chatroom : null) as Record<string, unknown> | null;
  const cats = Array.isArray(ls?.categories) ? (ls.categories as Array<Record<string, unknown>>) : [];
  const catName = typeof cats[0]?.name === 'string' ? cats[0].name : 'Just Chatting';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<string, unknown> | null;
  const bannerObj = (data.offline_banner_image && typeof data.offline_banner_image === 'object' ? data.offline_banner_image : null) as Record<string, unknown> | null;
  const playbackUrl =
    typeof data.playback_url === 'string' && data.playback_url.startsWith('https://')
      ? data.playback_url
      : null;
  const isLive = Boolean(ls?.is_live) && Boolean(playbackUrl);
  const thumbUrl =
    (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
    (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
    (typeof bannerObj?.src === 'string' ? bannerObj.src : null) ||
    (typeof userObj.profile_pic === 'string' ? userObj.profile_pic : null) ||
    '';

  return {
    slug,
    username: slug,
    displayName: typeof userObj.username === 'string' ? userObj.username : slug,
    title: typeof ls?.session_title === 'string' && ls.session_title.trim() ? ls.session_title : slug,
    category: catName,
    categoryAr: catName,
    language: typeof ls?.language === 'string' ? ls.language.slice(0, 2).toLowerCase() : 'en',
    isLive,
    viewersCount: isLive && typeof ls?.viewer_count === 'number' ? ls.viewer_count : 0,
    viewerDelta1h: 0,
    thumbnailUrl: thumbUrl,
    playbackUrl: isLive ? playbackUrl : null,
    chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
    startedAt: typeof ls?.created_at === 'string' ? ls.created_at : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const langFilter = reqUrl.searchParams.get('lang') || 'all';
  const categoryFilter = reqUrl.searchParams.get('category') || 'all';
  const sort = reqUrl.searchParams.get('sort') || 'viewers';

  const settled = await Promise.all(
    CURATED_KICK_USERNAMES.map(async (username) => {
      const slug = sanitizeSlug(username);
      if (!slug) return null;
      const r = await fetchKickV2(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`);
      if (r.status === 200 && r.data) {
        return mapChannelV2(r.data, slug);
      }
      return null;
    })
  );

  let streams = settled.filter((s): s is NonNullable<typeof s> => Boolean(s && s.isLive && s.playbackUrl));
  if (langFilter && langFilter !== 'all') {
    streams = streams.filter((s) => s.language.toLowerCase() === langFilter.toLowerCase());
  }
  if (categoryFilter && categoryFilter !== 'all') {
    streams = streams.filter((s) => s.category.toLowerCase() === categoryFilter.toLowerCase());
  }
  if (sort === 'recent') {
    streams.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  } else {
    streams.sort((a, b) => b.viewersCount - a.viewersCount);
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=30');
  res.end(
    JSON.stringify({
      ok: streams.length > 0,
      source: streams.length > 0 ? 'cloudflare-worker' : 'unavailable',
      streams,
    })
  );
}
