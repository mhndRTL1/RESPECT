import type { IncomingMessage, ServerResponse } from 'node:http';

const PROXY_URL = 'https://kick-proxy.mhnd-respect.workers.dev';
const SLUG_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;

const KICK_HEADERS: Record<string, string> = {
  Accept: 'application/json',
  'User-Agent': 'Kick/1.0',
};

const RESPECT_SLUGS = [
  'drb7h', 'ib6h', 'zaikrx', 'al_hashidi', 'nasser', 'mmmd', 'legendz', 'lhamza',
  '7ouda_11', 'iaymanahmed', 'votrex', 'erorr_66', 'xmrzwq', 'w1pey', 'sayko_911',
  'klash', 'zyad-awny', 'sodry', '7-moode', 'ogxhusni', 'moustache', 'x3bthx',
  'hbad', 'kwild', 'eso0_1', 'abosmrh', 'reckless_rap', 'dnoo_2', 'iizni',
  'ogabdullah', 'jaber1', 'imahal', 'waakd', 'reald8sh', '0klf', 'ic4c',
  'tadido', 'hook', 'almhlhl1', 'omar_enjoy', 'ijasem', 'xya7ya', 'evil28',
  'z90z', 'falcon212c', 'abu5lil', 'sam-722', 'n33na3', 'houssamskay', 'xnora1',
  'rp2or', 'jabarti_26', 'i0lina', 'teamplss', 'ogzstark', 'fd59', 'ibra49',
  't_hr', 'om0h', 'xkndr', 'm7vb', 'kai-azn', 'm07amd_k', 'i1maram',
  'aborashid', 'kaizo90', 'meowww_17', 'ifono', 'hadipunisher', 'i2reap', 'only1amjed',
  'isaad', 'qucs', 'f1aisal', 'abonamer305', 'drex-7a', 'nefoxd', 'nxpapillon',
  'eeid', 'aymnalsatam', '66blo', 'okb8', 'wld-makah', 'boqamar', 'abo8alyy',
  'id7o', 'abo_khrbaa', 'seagull', 'fhlwy', 'wolf', 'x3bod-7', 'aboremma',
  'mshary_1', 'ighalb', 'c3ip', 'hilrshild', 'rayan_a3', 'rayn', 'riottive',
  's5b', '3oud1', 'imonkey_d', 'rogr', '4mjd', 'm9_c', 'peerless',
  'iimad', 'alrnd', 'graficsaw', 'musab', 'taf86', 'iiazo3', 'badar-922',
  'ab03z0z', 'a7mad_bom', 'drb7h12090', 'fhx8', '1m7c', 'zeus1i', 'klqo7',
  'dmt_raghad', 'birthdays', 'saqr_eg', 'abumunirah',
];

const channelCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>();
const CHANNEL_CACHE_TTL_MS = 60_000;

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

async function fetchKickChannelBySlug(slug: string): Promise<{
  source: 'cloudflare-worker' | 'kick-web' | 'unavailable';
  status: number;
  data: Record<string, unknown> | null;
}> {
  const cached = channelCache.get(slug);
  if (cached && cached.expiresAt > Date.now()) {
    return { source: 'kick-web', status: 200, data: cached.payload };
  }

  const targetUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`;
  const workerCandidates = [
    `${PROXY_URL}/?url=${encodeURIComponent(targetUrl)}`,
    `${PROXY_URL}/api/v2/channels/${encodeURIComponent(slug)}`,
  ];

  for (const wUrl of workerCandidates) {
    const wRes = await fetchJson(wUrl, { Accept: 'application/json' }, 1500);
    if (wRes.status === 200 && wRes.data) {
      channelCache.set(slug, { expiresAt: Date.now() + CHANNEL_CACHE_TTL_MS, payload: wRes.data });
      return { source: 'cloudflare-worker', status: 200, data: wRes.data };
    }
  }

  let direct = await fetchJson(targetUrl, KICK_HEADERS, 2800);
  if (direct.status === 404 && slug.includes('-')) {
    const underscore = slug.replace(/-/g, '_');
    const altUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(underscore)}`;
    direct = await fetchJson(altUrl, KICK_HEADERS, 2600);
  }

  if (direct.status === 200 && direct.data) {
    channelCache.set(slug, { expiresAt: Date.now() + CHANNEL_CACHE_TTL_MS, payload: direct.data });
    return { source: 'kick-web', status: 200, data: direct.data };
  }

  return { source: 'unavailable', status: direct.status, data: null };
}

function mapChannelV2(data: Record<string, unknown>, requestedSlug: string) {
  const actualSlug = typeof data.slug === 'string' && data.slug ? data.slug.toLowerCase() : requestedSlug;
  const userObj = (data.user && typeof data.user === 'object' ? data.user : {}) as Record<string, unknown>;
  const ls = (data.livestream && typeof data.livestream === 'object' ? data.livestream : null) as Record<string, unknown> | null;
  const chatroom = (data.chatroom && typeof data.chatroom === 'object' ? data.chatroom : null) as Record<string, unknown> | null;
  const prevStreams = Array.isArray(data.previous_livestreams)
    ? (data.previous_livestreams as Array<Record<string, unknown>>)
    : [];
  const cats = Array.isArray(ls?.categories)
    ? (ls.categories as Array<Record<string, unknown>>)
    : Array.isArray(data.recent_categories)
      ? (data.recent_categories as Array<Record<string, unknown>>)
      : [];
  const catName = typeof cats[0]?.name === 'string' ? cats[0].name : 'Respect RP';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<string, unknown> | null;
  const bannerObj = (data.offline_banner_image && typeof data.offline_banner_image === 'object' ? data.offline_banner_image : null) as Record<string, unknown> | null;
  const avatarUrl = typeof userObj.profile_pic === 'string' ? userObj.profile_pic : '';
  const playbackUrl =
    typeof data.playback_url === 'string' && data.playback_url.startsWith('https://')
      ? data.playback_url
      : null;
  const isLive = Boolean(ls?.is_live) && Boolean(playbackUrl);
  const thumbUrl =
    (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
    (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
    (typeof bannerObj?.src === 'string' ? bannerObj.src : null) ||
    avatarUrl ||
    '';

  const lastBroadcastAt =
    (typeof ls?.created_at === 'string' ? ls.created_at : null) ||
    (typeof prevStreams[0]?.created_at === 'string' ? prevStreams[0].created_at : null) ||
    null;

  return {
    slug: requestedSlug,
    username: actualSlug,
    displayName: typeof userObj.username === 'string' ? userObj.username : requestedSlug,
    title:
      typeof ls?.session_title === 'string' && ls.session_title.trim()
        ? ls.session_title
        : typeof prevStreams[0]?.session_title === 'string' && prevStreams[0].session_title.trim()
          ? prevStreams[0].session_title
          : requestedSlug,
    category: catName,
    categoryAr: catName,
    language: typeof ls?.language === 'string' ? ls.language.slice(0, 2).toLowerCase() : 'ar',
    isLive,
    viewersCount: isLive && typeof ls?.viewer_count === 'number' ? ls.viewer_count : 0,
    viewerDelta1h: 0,
    followersCount: typeof data.followers_count === 'number' ? data.followers_count : 0,
    thumbnailUrl: thumbUrl,
    avatarUrl,
    playbackUrl: isLive ? playbackUrl : null,
    chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
    startedAt: typeof ls?.created_at === 'string' ? ls.created_at : '',
    lastBroadcastAt,
    isRespectMember: true,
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

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const langFilter = reqUrl.searchParams.get('lang') || 'all';
  const categoryFilter = reqUrl.searchParams.get('category') || 'all';
  const sort = reqUrl.searchParams.get('sort') || 'viewers';
  const liveOnly = reqUrl.searchParams.get('liveOnly') === '1';

  const slugsParam = reqUrl.searchParams.get('slugs');
  let targetSlugs: string[] = [];

  if (slugsParam) {
    const seen = new Set<string>();
    for (const part of slugsParam.split(',')) {
      const s = sanitizeSlug(part);
      if (s && !seen.has(s)) {
        seen.add(s);
        targetSlugs.push(s);
        if (targetSlugs.length >= 40) break;
      }
    }
  } else {
    const batch = Math.max(0, Number(reqUrl.searchParams.get('batch') || '0') || 0);
    const size = Math.min(40, Math.max(1, Number(reqUrl.searchParams.get('size') || '32') || 32));
    const start = batch * size;
    targetSlugs = RESPECT_SLUGS.slice(start, start + size);
  }

  let resolvedSource: 'cloudflare-worker' | 'kick-web' | 'unavailable' = 'unavailable';

  const settled = await runWithConcurrency(targetSlugs, 8, async (slug) => {
    const r = await fetchKickChannelBySlug(slug);
    if (r.status === 200 && r.data) {
      if (resolvedSource === 'unavailable' || r.source === 'cloudflare-worker') {
        resolvedSource = r.source;
      }
      return mapChannelV2(r.data, slug);
    }
    return null;
  });

  let streams = settled.filter((s): s is NonNullable<typeof s> => Boolean(s));
  if (liveOnly) {
    streams = streams.filter((s) => s.isLive && s.playbackUrl);
  }
  if (langFilter && langFilter !== 'all') {
    streams = streams.filter((s) => s.language.toLowerCase() === langFilter.toLowerCase());
  }
  if (categoryFilter && categoryFilter !== 'all') {
    streams = streams.filter((s) => s.category.toLowerCase() === categoryFilter.toLowerCase());
  }

  streams.sort((a, b) => {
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

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
  res.end(
    JSON.stringify({
      ok: streams.length > 0,
      source: resolvedSource,
      totalRosterCount: RESPECT_SLUGS.length,
      streams,
    })
  );
}
