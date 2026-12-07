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

async function fetchJson(url: string, headers: Record<string, string>, timeoutMs = 3000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    const text = await res.text();
    const trimmed = text.trim();
    if (!res.ok || !trimmed) return null;
    const parsed = JSON.parse(trimmed) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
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
  const workerRes =
    (await fetchJson(`${PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`, { Accept: 'application/json' }, 2200)) ||
    (await fetchJson(`${PROXY_URL}/api/v2/channels/${encodeURIComponent(slug)}`, { Accept: 'application/json' }, 2200));

  const data = workerRes || (await fetchJson(targetUrl, KICK_HEADERS, 3000));
  if (!data) {
    res.end(JSON.stringify({ ok: true, source: 'unavailable', results: [] }));
    return;
  }

  const userObj = (data.user && typeof data.user === 'object' ? data.user : {}) as Record<string, unknown>;
  const ls = (data.livestream && typeof data.livestream === 'object' ? data.livestream : null) as Record<string, unknown> | null;
  const chatroom = (data.chatroom && typeof data.chatroom === 'object' ? data.chatroom : null) as Record<string, unknown> | null;
  const cats = Array.isArray(ls?.categories) ? (ls.categories as Array<Record<string, unknown>>) : [];
  const catName = typeof cats[0]?.name === 'string' ? cats[0].name : 'Just Chatting';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<string, unknown> | null;
  const bannerObj = (data.offline_banner_image && typeof data.offline_banner_image === 'object' ? data.offline_banner_image : null) as Record<string, unknown> | null;
  const playbackUrl =
    Boolean(ls?.is_live) && typeof data.playback_url === 'string' && data.playback_url.startsWith('https://')
      ? data.playback_url
      : null;

  const item = {
    slug: typeof data.slug === 'string' && data.slug ? data.slug : slug,
    username: slug,
    displayName: typeof userObj.username === 'string' ? userObj.username : slug,
    title: typeof ls?.session_title === 'string' && ls.session_title.trim() ? ls.session_title : `@${slug}`,
    category: catName,
    categoryAr: catName,
    language: typeof ls?.language === 'string' ? ls.language.slice(0, 2).toLowerCase() : 'en',
    isLive: Boolean(playbackUrl),
    viewersCount: Boolean(playbackUrl) && typeof ls?.viewer_count === 'number' ? ls.viewer_count : 0,
    viewerDelta1h: 0,
    thumbnailUrl:
      (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
      (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
      (typeof bannerObj?.src === 'string' ? bannerObj.src : null) ||
      (typeof userObj.profile_pic === 'string' ? userObj.profile_pic : null) ||
      '',
    playbackUrl,
    chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
    startedAt: typeof ls?.created_at === 'string' ? ls.created_at : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };

  res.end(
    JSON.stringify({
      ok: true,
      source: workerRes ? 'cloudflare-worker' : 'kick-web',
      results: [item],
    })
  );
}
