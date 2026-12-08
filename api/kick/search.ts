import type { IncomingMessage, ServerResponse } from 'node:http';

const PROXY_URL = 'https://kick-proxy.mhnd-respect.workers.dev';
const SLUG_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;

const KICK_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'Kick/1.0',
};

function sanitizeSlug(raw: string): string | null {
  const cleaned = raw.trim().replace(/^@/, '').toLowerCase();
  return SLUG_REGEX.test(cleaned) ? cleaned : null;
}

async function fetchJson(url: string, headers: Record<string, string>, timeoutMs = 2800) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    const text = await res.text();
    const trimmed = text.trim();
    if (!res.ok || !trimmed) return { status: res.status, data: null as Record<string, unknown> | null };
    const parsed = JSON.parse(trimmed) as unknown;
    return {
      status: res.status,
      data:
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null,
    };
  } catch {
    return { status: 502, data: null as Record<string, unknown> | null };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const rawQ = (reqUrl.searchParams.get('q') || '').trim().replace(/^@/, '');
  const slug = sanitizeSlug(rawQ);

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');

  if (!slug) {
    res.end(JSON.stringify({ ok: true, source: 'unavailable', results: [] }));
    return;
  }

  const targetUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`;
  let usedWorker = false;
  let data: Record<string, unknown> | null = null;

  for (const wUrl of [
    `${PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`,
    `${PROXY_URL}/api/v2/channels/${encodeURIComponent(slug)}`,
  ]) {
    const wRes = await fetchJson(wUrl, { Accept: 'application/json' }, 1500);
    if (wRes.status === 200 && wRes.data) {
      data = wRes.data;
      usedWorker = true;
      break;
    }
  }

  if (!data) {
    let directRes = await fetchJson(targetUrl, KICK_HEADERS, 2800);
    if (directRes.status === 404 && slug.includes('-')) {
      const alt = slug.replace(/-/g, '_');
      directRes = await fetchJson(`https://kick.com/api/v2/channels/${encodeURIComponent(alt)}`, KICK_HEADERS, 2600);
    }
    data = directRes.data;
  }

  if (!data) {
    res.end(JSON.stringify({ ok: true, source: 'unavailable', results: [] }));
    return;
  }

  const userObj = (data.user && typeof data.user === 'object' ? data.user : {}) as Record<string, unknown>;
  const ls = (data.livestream && typeof data.livestream === 'object' ? data.livestream : null) as Record<string, unknown> | null;
  const chatroom = (data.chatroom && typeof data.chatroom === 'object' ? data.chatroom : null) as Record<string, unknown> | null;
  const prevStreams = Array.isArray(data.previous_livestreams)
    ? (data.previous_livestreams as Array<Record<string, unknown>>)
    : [];
  const cats = Array.isArray(ls?.categories) ? (ls.categories as Array<Record<string, unknown>>) : [];
  const catName = typeof cats[0]?.name === 'string' ? cats[0].name : 'Just Chatting';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<string, unknown> | null;
  const bannerObj = (data.offline_banner_image && typeof data.offline_banner_image === 'object' ? data.offline_banner_image : null) as Record<string, unknown> | null;
  const avatarUrl = typeof userObj.profile_pic === 'string' ? userObj.profile_pic : '';
  const playbackUrl =
    Boolean(ls?.is_live) && typeof data.playback_url === 'string' && data.playback_url.startsWith('https://')
      ? data.playback_url
      : null;

  const actualSlug = typeof data.slug === 'string' && data.slug ? data.slug.toLowerCase() : slug;

  const item = {
    slug: actualSlug,
    username: actualSlug,
    displayName: typeof userObj.username === 'string' ? userObj.username : actualSlug,
    title: typeof ls?.session_title === 'string' && ls.session_title.trim() ? ls.session_title : `@${actualSlug}`,
    category: catName,
    categoryAr: catName,
    language: typeof ls?.language === 'string' ? ls.language.slice(0, 2).toLowerCase() : 'ar',
    isLive: Boolean(playbackUrl),
    viewersCount: Boolean(playbackUrl) && typeof ls?.viewer_count === 'number' ? ls.viewer_count : 0,
    viewerDelta1h: 0,
    followersCount: typeof data.followers_count === 'number' ? data.followers_count : 0,
    thumbnailUrl:
      (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
      (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
      (typeof bannerObj?.src === 'string' ? bannerObj.src : null) ||
      avatarUrl ||
      '',
    avatarUrl,
    playbackUrl,
    chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
    startedAt: typeof ls?.created_at === 'string' ? ls.created_at : '',
    lastBroadcastAt:
      (typeof ls?.created_at === 'string' ? ls.created_at : null) ||
      (typeof prevStreams[0]?.created_at === 'string' ? prevStreams[0].created_at : null) ||
      null,
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };

  res.end(
    JSON.stringify({
      ok: true,
      source: usedWorker ? 'cloudflare-worker' : 'kick-web',
      results: [item],
    })
  );
}
