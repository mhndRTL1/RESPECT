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

async function fetchKickV2(targetUrl: string) {
  const pathPart = new URL(targetUrl).pathname;
  const workerUrls = [
    `${PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`,
    `${PROXY_URL}${pathPart}`,
  ];
  for (const wUrl of workerUrls) {
    const wRes = await fetchJson(wUrl, { Accept: 'application/json' }, 1500);
    if (wRes.status === 200 && wRes.data) {
      return { source: 'cloudflare-worker' as const, status: 200, data: wRes.data };
    }
  }
  const direct = await fetchJson(targetUrl, KICK_HEADERS, 3000);
  return { source: 'kick-web' as const, status: direct.status, data: direct.data };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const segments = reqUrl.pathname.split('/').filter(Boolean);
  const rawUser = segments[segments.length - 1] || '';
  const slug = sanitizeSlug(decodeURIComponent(rawUser));

  res.setHeader('Content-Type', 'application/json');
  if (!slug) {
    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: 'اسم المستخدم غير صالح' }));
    return;
  }

  let resolvedSlug = slug;
  let [chRes, lsRes] = await Promise.all([
    fetchKickV2(`https://kick.com/api/v2/channels/${encodeURIComponent(resolvedSlug)}`),
    fetchKickV2(`https://kick.com/api/v2/channels/${encodeURIComponent(resolvedSlug)}/livestream`),
  ]);

  if (chRes.status === 404 && !lsRes.data && resolvedSlug.includes('-')) {
    resolvedSlug = resolvedSlug.replace(/-/g, '_');
    [chRes, lsRes] = await Promise.all([
      fetchKickV2(`https://kick.com/api/v2/channels/${encodeURIComponent(resolvedSlug)}`),
      fetchKickV2(`https://kick.com/api/v2/channels/${encodeURIComponent(resolvedSlug)}/livestream`),
    ]);
  }

  if (chRes.status === 404 && !lsRes.data) {
    res.statusCode = 404;
    res.end(
      JSON.stringify({
        ok: false,
        source: chRes.source,
        errorCode: 'NOT_FOUND',
        error: `القناة "${slug}" غير موجودة على Kick.com`,
      })
    );
    return;
  }

  const chData = chRes.data;
  const lsWrapper = lsRes.data;
  const lsData =
    lsWrapper && lsWrapper.data && typeof lsWrapper.data === 'object' && !Array.isArray(lsWrapper.data)
      ? (lsWrapper.data as Record<string, unknown>)
      : lsWrapper && 'playback_url' in lsWrapper
        ? lsWrapper
        : null;

  if (!chData && !lsWrapper) {
    res.statusCode = 502;
    res.end(
      JSON.stringify({
        ok: false,
        source: 'unavailable',
        errorCode: 'KICK_UPSTREAM_UNAVAILABLE',
        error: 'تعذر جلب بيانات القناة من Kick.com حالياً',
      })
    );
    return;
  }

  const userObj = (chData?.user && typeof chData.user === 'object' ? chData.user : {}) as Record<string, unknown>;
  const chLs = (chData?.livestream && typeof chData.livestream === 'object' ? chData.livestream : null) as Record<string, unknown> | null;
  const prevStreams = Array.isArray(chData?.previous_livestreams)
    ? (chData.previous_livestreams as Array<Record<string, unknown>>)
    : [];
  const chatroom = (chData?.chatroom && typeof chData.chatroom === 'object' ? chData.chatroom : null) as Record<string, unknown> | null;
  const playbackUrl =
    (typeof lsData?.playback_url === 'string' && lsData.playback_url.startsWith('https://')
      ? lsData.playback_url
      : null) ||
    (Boolean(chLs?.is_live) && typeof chData?.playback_url === 'string' && chData.playback_url.startsWith('https://')
      ? chData.playback_url
      : null);

  const isLive = Boolean(playbackUrl);
  const cats = Array.isArray(lsData?.categories)
    ? (lsData.categories as Array<Record<string, unknown>>)
    : Array.isArray(chLs?.categories)
      ? (chLs.categories as Array<Record<string, unknown>>)
      : Array.isArray(chData?.recent_categories)
        ? (chData.recent_categories as Array<Record<string, unknown>>)
        : [];
  const catObj = lsData?.category && typeof lsData.category === 'object' ? (lsData.category as Record<string, unknown>) : null;
  const catName =
    (typeof catObj?.name === 'string' && catObj.name) ||
    (typeof cats[0]?.name === 'string' && cats[0].name) ||
    'Just Chatting';

  const thumbObj = (lsData?.thumbnail && typeof lsData.thumbnail === 'object'
    ? lsData.thumbnail
    : chLs?.thumbnail && typeof chLs.thumbnail === 'object'
      ? chLs.thumbnail
      : null) as Record<string, unknown> | null;
  const bannerObj = (chData?.offline_banner_image && typeof chData.offline_banner_image === 'object'
    ? chData.offline_banner_image
    : null) as Record<string, unknown> | null;
  const avatarUrl = typeof userObj.profile_pic === 'string' ? userObj.profile_pic : '';
  const thumbUrl =
    (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
    (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
    (typeof bannerObj?.src === 'string' ? bannerObj.src : null) ||
    avatarUrl ||
    '';

  const viewersCount = isLive
    ? typeof lsData?.viewers === 'number'
      ? lsData.viewers
      : typeof lsData?.viewer_count === 'number'
        ? lsData.viewer_count
        : typeof chLs?.viewer_count === 'number'
          ? chLs.viewer_count
          : 0
    : 0;

  const lastBroadcastAt =
    (typeof lsData?.created_at === 'string' ? lsData.created_at : null) ||
    (typeof chLs?.created_at === 'string' ? chLs.created_at : null) ||
    (typeof prevStreams[0]?.created_at === 'string' ? prevStreams[0].created_at : null) ||
    null;

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      ok: true,
      source: lsRes.status === 200 ? lsRes.source : chRes.source,
      channel: {
        slug: typeof chData?.slug === 'string' && chData.slug ? chData.slug.toLowerCase() : resolvedSlug,
        username: resolvedSlug,
        displayName: typeof userObj.username === 'string' ? userObj.username : resolvedSlug,
        title:
          (typeof lsData?.session_title === 'string' && lsData.session_title.trim() ? lsData.session_title : null) ||
          (typeof chLs?.session_title === 'string' && chLs.session_title.trim() ? chLs.session_title : null) ||
          slug,
        category: catName,
        categoryAr: catName,
        language:
          typeof lsData?.language === 'string'
            ? lsData.language.slice(0, 2).toLowerCase()
            : typeof chLs?.language === 'string'
              ? chLs.language.slice(0, 2).toLowerCase()
              : 'ar',
        isLive,
        viewersCount,
        viewerDelta1h: 0,
        followersCount: typeof chData?.followers_count === 'number' ? chData.followers_count : 0,
        thumbnailUrl: thumbUrl,
        avatarUrl,
        playbackUrl,
        chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
        startedAt:
          (typeof lsData?.created_at === 'string' ? lsData.created_at : null) ||
          (typeof chLs?.created_at === 'string' ? chLs.created_at : null) ||
          '',
        lastBroadcastAt,
        qualities: ['1080p60', '720p60', '480p', '360p'],
        accentTheme: '#6C2BD9',
      },
    })
  );
}
