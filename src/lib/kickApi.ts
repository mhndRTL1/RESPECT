import { KickReplayItem, KickStreamItem, Language } from '../types';

export const PROXY_URL = 'https://kick-proxy.mhnd-respect.workers.dev';

export type KickApiSource =
  | 'cloudflare-worker'
  | 'kick-web'
  | 'unavailable';

export interface KickStreamsResponse {
  ok: boolean;
  source: KickApiSource;
  errorCode?: string;
  message?: string;
  streams: KickStreamItem[];
}

export interface KickSearchResponse {
  ok: boolean;
  source: KickApiSource;
  results: KickStreamItem[];
}

export interface KickChannelResponse {
  ok: boolean;
  source: KickApiSource;
  channel: KickStreamItem;
}

export interface AiMoodRecommendation {
  recommendedSlug: string;
  moodMatchTag: string;
  reason: string;
  runnerUpSlugs: string[];
}

const SLUG_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;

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

async function fetchJsonSafe(
  url: string,
  signal?: AbortSignal
): Promise<{
  status: number;
  data: Record<string, unknown> | null;
}> {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) {
      return { status: res.status, data: null };
    }
    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith('<')) {
      return { status: 502, data: null };
    }
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 502, data: null };
    }
    return { status: res.status, data: parsed as Record<string, unknown> };
  } catch {
    return { status: 502, data: null };
  }
}

async function fetchViaProxy(
  targetKickUrl: string,
  signal?: AbortSignal
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const pathPart = new URL(targetKickUrl).pathname;
  const candidates = [
    `${PROXY_URL}/?url=${encodeURIComponent(targetKickUrl)}`,
    `${PROXY_URL}${pathPart}`,
  ];

  for (const url of candidates) {
    const res = await fetchJsonSafe(url, signal);
    if (res.status === 200 && res.data) {
      return res;
    }
  }
  return { status: 502, data: null };
}

function mapChannelV2Data(data: Record<string, unknown>, fallbackSlug: string): KickStreamItem {
  const slug = typeof data.slug === 'string' && data.slug ? data.slug : fallbackSlug;
  const userObj = (data.user && typeof data.user === 'object' ? data.user : {}) as Record<
    string,
    unknown
  >;
  const ls = (data.livestream && typeof data.livestream === 'object' ? data.livestream : null) as Record<
    string,
    unknown
  > | null;
  const chatroom = (data.chatroom && typeof data.chatroom === 'object' ? data.chatroom : null) as Record<
    string,
    unknown
  > | null;
  const cats = Array.isArray(ls?.categories) ? (ls.categories as Array<Record<string, unknown>>) : [];
  const categoryName = typeof cats[0]?.name === 'string' ? cats[0].name : 'Just Chatting';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<
    string,
    unknown
  > | null;
  const bannerObj = (data.offline_banner_image && typeof data.offline_banner_image === 'object'
    ? data.offline_banner_image
    : null) as Record<string, unknown> | null;
  const thumbUrl =
    (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
    (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
    (typeof bannerObj?.src === 'string' ? bannerObj.src : null) ||
    (typeof userObj.profile_pic === 'string' ? userObj.profile_pic : null) ||
    '';

  const playbackUrl =
    typeof data.playback_url === 'string' && data.playback_url.startsWith('https://')
      ? data.playback_url
      : null;

  const isLive = Boolean(ls?.is_live) && Boolean(playbackUrl);

  return {
    slug,
    username: slug,
    displayName: typeof userObj.username === 'string' ? userObj.username : slug,
    title:
      typeof ls?.session_title === 'string' && ls.session_title.trim()
        ? ls.session_title
        : slug,
    category: categoryName,
    categoryAr: categoryName,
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

function extractPlaybackUrlFromLivestream(raw: Record<string, unknown>): {
  playbackUrl: string | null;
  title?: string;
  viewersCount?: number;
  category?: string;
  thumbnailUrl?: string;
  language?: string;
  startedAt?: string;
} {
  const inner =
    raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
      ? (raw.data as Record<string, unknown>)
      : raw;

  if ('data' in raw && raw.data === null) {
    return { playbackUrl: null };
  }

  const playbackUrl =
    typeof inner.playback_url === 'string' && inner.playback_url.startsWith('https://')
      ? inner.playback_url
      : null;

  const cats = Array.isArray(inner.categories)
    ? (inner.categories as Array<Record<string, unknown>>)
    : [];
  const catObj =
    inner.category && typeof inner.category === 'object'
      ? (inner.category as Record<string, unknown>)
      : null;
  const thumbObj =
    inner.thumbnail && typeof inner.thumbnail === 'object'
      ? (inner.thumbnail as Record<string, unknown>)
      : null;

  return {
    playbackUrl,
    title: typeof inner.session_title === 'string' && inner.session_title.trim() ? inner.session_title : undefined,
    viewersCount:
      typeof inner.viewers === 'number'
        ? inner.viewers
        : typeof inner.viewer_count === 'number'
          ? inner.viewer_count
          : undefined,
    category:
      (typeof catObj?.name === 'string' && catObj.name) ||
      (typeof cats[0]?.name === 'string' && cats[0].name) ||
      undefined,
    thumbnailUrl:
      (typeof inner.thumbnail === 'string' ? inner.thumbnail : undefined) ||
      (typeof thumbObj?.src === 'string' ? thumbObj.src : undefined) ||
      (typeof thumbObj?.url === 'string' ? thumbObj.url : undefined),
    language: typeof inner.language === 'string' ? inner.language.slice(0, 2).toLowerCase() : undefined,
    startedAt: typeof inner.created_at === 'string' ? inner.created_at : undefined,
  };
}

// جلب بيانات القناة عبر /api/v2/channels/{username} واستخراج data.playback_url عبر /livestream
export async function fetchKickChannel(username: string): Promise<KickChannelResponse> {
  const clean = sanitizeSlug(username);
  if (!clean) {
    throw new Error('اسم المستخدم غير صالح');
  }

  const channelTarget = `https://kick.com/api/v2/channels/${encodeURIComponent(clean)}`;
  const livestreamTarget = `https://kick.com/api/v2/channels/${encodeURIComponent(clean)}/livestream`;

  // 1. الجلب المباشر عبر البروكسي الموحد لبيانات القناة + رابط البث المباشر
  const [proxyCh, proxyLs] = await Promise.all([
    fetchViaProxy(channelTarget),
    fetchViaProxy(livestreamTarget),
  ]);

  if (proxyCh.data || proxyLs.data) {
    const baseChannel = proxyCh.data
      ? mapChannelV2Data(proxyCh.data, clean)
      : {
          slug: clean,
          username: clean,
          displayName: clean,
          title: clean,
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

    const lsInfo = proxyLs.data ? extractPlaybackUrlFromLivestream(proxyLs.data) : null;
    const playbackUrl = lsInfo?.playbackUrl || baseChannel.playbackUrl;

    if (playbackUrl || baseChannel.displayName !== clean || proxyLs.data) {
      return {
        ok: true,
        source: 'cloudflare-worker',
        channel: {
          ...baseChannel,
          title: lsInfo?.title || baseChannel.title,
          category: lsInfo?.category || baseChannel.category,
          categoryAr: lsInfo?.category || baseChannel.categoryAr,
          thumbnailUrl: lsInfo?.thumbnailUrl || baseChannel.thumbnailUrl,
          language: lsInfo?.language || baseChannel.language,
          startedAt: lsInfo?.startedAt || baseChannel.startedAt,
          viewersCount: lsInfo?.viewersCount ?? baseChannel.viewersCount,
          playbackUrl,
          isLive: Boolean(playbackUrl),
        },
      };
    }
  }

  // 2. المسار الخادمي لنفس النطاق (Vercel Serverless / Express)
  const serverRes = await fetchJsonSafe(`/api/kick/channel/${encodeURIComponent(clean)}`);
  if (serverRes.status === 404) {
    throw new Error(`القناة "${clean}" غير موجودة على Kick.com`);
  }
  if (serverRes.data && 'channel' in serverRes.data && serverRes.data.channel) {
    return serverRes.data as unknown as KickChannelResponse;
  }

  throw new Error('تعذر جلب بيانات القناة من Kick.com حالياً — يرجى المحاولة مرة أخرى.');
}

// جلب قائمة القنوات الحية حصراً عبر مسار https://kick.com/api/v2/channels/{username}
export async function fetchKickData(params?: {
  lang?: string;
  category?: string;
  sort?: 'viewers' | 'recent';
}): Promise<KickStreamsResponse> {
  const query = new URLSearchParams();
  if (params?.lang) query.set('lang', params.lang);
  if (params?.category) query.set('category', params.category);
  if (params?.sort) query.set('sort', params.sort);

  // 1. الجلب عبر خادم التطبيق / Vercel API (أو البروكسي الموحد عند الحاجة)
  const serverRes = await fetchJsonSafe(`/api/kick/streams?${query.toString()}`);
  if (
    serverRes.data &&
    Array.isArray(serverRes.data.streams) &&
    serverRes.data.streams.length > 0
  ) {
    return serverRes.data as unknown as KickStreamsResponse;
  }

  // 2. جلب مباشر متوازٍ عبر PROXY_URL لمسار /api/v2/channels/{username}
  const settled = await Promise.all(
    CURATED_KICK_USERNAMES.map(async (slug) => {
      const res = await fetchViaProxy(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`);
      return res.data ? mapChannelV2Data(res.data, slug) : null;
    })
  );

  let streams = settled.filter((s): s is KickStreamItem => Boolean(s && s.isLive && s.playbackUrl));
  if (params?.lang && params.lang !== 'all') {
    streams = streams.filter((s) => s.language.toLowerCase() === params.lang!.toLowerCase());
  }
  if (params?.category && params.category !== 'all') {
    streams = streams.filter((s) => s.category.toLowerCase() === params.category!.toLowerCase());
  }
  if (params?.sort === 'recent') {
    streams.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  } else {
    streams.sort((a, b) => b.viewersCount - a.viewersCount);
  }

  if (streams.length === 0) {
    throw new Error('تعذر جلب القنوات المباشرة من Kick.com حالياً');
  }

  return {
    ok: true,
    source: 'cloudflare-worker',
    streams,
  };
}

// البحث عن قناة حصراً عبر مسار https://kick.com/api/v2/channels/{username}
export async function searchKickChannels(
  q: string,
  signal?: AbortSignal
): Promise<KickSearchResponse> {
  const clean = sanitizeSlug(q);
  if (!clean) return { ok: true, source: 'unavailable', results: [] };

  const targetUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(clean)}`;
  const [proxyRes, serverRes] = await Promise.all([
    fetchViaProxy(targetUrl, signal),
    fetchJsonSafe(`/api/kick/search?q=${encodeURIComponent(clean)}`, signal),
  ]);

  const merged = new Map<string, KickStreamItem>();
  if (proxyRes.data) {
    const ch = mapChannelV2Data(proxyRes.data, clean);
    merged.set(ch.slug.toLowerCase(), ch);
  }

  if (serverRes.data && Array.isArray(serverRes.data.results)) {
    for (const item of serverRes.data.results as KickStreamItem[]) {
      const key = item.slug.toLowerCase();
      if (!merged.has(key)) {
        merged.set(key, item);
      }
    }
  }

  const results = Array.from(merged.values());
  return {
    ok: results.length > 0,
    source: proxyRes.data ? 'cloudflare-worker' : results.length > 0 ? 'kick-web' : 'unavailable',
    results,
  };
}

// طلب اقتراح ستريمر بالذكاء الاصطناعي حسب مزاج المستخدم عبر الخادم
export async function requestAiMoodSuggestion(params: {
  mood: string;
  lang: Language;
  streams: KickStreamItem[];
}): Promise<AiMoodRecommendation> {
  const res = await fetch('/api/ai/suggest-streamer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mood: params.mood,
      lang: params.lang,
      streams: params.streams.slice(0, 25).map((s) => ({
        slug: s.slug,
        displayName: s.displayName,
        title: s.title,
        category: s.category,
        viewersCount: s.viewersCount,
        language: s.language,
      })),
    }),
  });
  const text = await res.text();
  if (!text.trim() || text.trim().startsWith('<')) {
    throw new Error(
      params.lang === 'ar'
        ? 'خدمة اقتراح الذكاء الاصطناعي متوفرة في خادم التطبيق الكامل فقط.'
        : 'AI recommendation service requires the backend API server.'
    );
  }
  const payload = JSON.parse(text) as {
    ok?: boolean;
    error?: string;
    recommendation?: AiMoodRecommendation;
  };
  if (!res.ok || !payload.ok || !payload.recommendation) {
    throw new Error(
      payload.error ||
        (params.lang === 'ar'
          ? 'تعذر الحصول على اقتراح من الذكاء الاصطناعي حالياً.'
          : 'Unable to get an AI recommendation right now.')
    );
  }
  return payload.recommendation;
}

export interface KickReplaysResponse {
  ok: boolean;
  vods: KickReplayItem[];
  clips: KickReplayItem[];
}

export async function fetchKickReplays(
  username: string,
  sort: 'view' | 'date' = 'view'
): Promise<KickReplaysResponse> {
  const clean = sanitizeSlug(username);
  if (!clean) {
    return { ok: false, vods: [], clips: [] };
  }
  const res = await fetchJsonSafe(`/api/kick/channel/${encodeURIComponent(clean)}/replays?sort=${sort}`);
  if (!res.data) return { ok: false, vods: [], clips: [] };
  return {
    ok: Boolean(res.data.ok),
    vods: Array.isArray(res.data.vods) ? (res.data.vods as KickReplayItem[]) : [],
    clips: Array.isArray(res.data.clips) ? (res.data.clips as KickReplayItem[]) : [],
  };
}

export interface KickProbeResult {
  ok: boolean;
  slug: string;
  latencyMs: number;
  status: number;
  source: KickApiSource;
  isLive: boolean;
  hasPlaybackUrl: boolean;
  chatroomId: number | null;
  viewersCount: number;
  error: string | null;
}

export async function probeKickChannel(username: string): Promise<KickProbeResult> {
  const clean = sanitizeSlug(username);
  if (!clean) {
    return {
      ok: false,
      slug: username,
      latencyMs: 0,
      status: 400,
      source: 'unavailable',
      isLive: false,
      hasPlaybackUrl: false,
      chatroomId: null,
      viewersCount: 0,
      error: 'Invalid username',
    };
  }
  const started = Date.now();
  try {
    const { source, channel } = await fetchKickChannel(clean);
    return {
      ok: true,
      slug: channel.slug,
      latencyMs: Date.now() - started,
      status: 200,
      source,
      isLive: channel.isLive,
      hasPlaybackUrl: Boolean(channel.playbackUrl),
      chatroomId: channel.chatroomId,
      viewersCount: channel.viewersCount,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      slug: clean,
      latencyMs: Date.now() - started,
      status: 502,
      source: 'unavailable',
      isLive: false,
      hasPlaybackUrl: false,
      chatroomId: null,
      viewersCount: 0,
      error: err instanceof Error ? err.message : 'Probe failed',
    };
  }
}

export async function clearServerCache(): Promise<{ ok: boolean; clearedEntries: number }> {
  const res = await fetch('/api/admin/clear-cache', { method: 'POST' });
  if (!res.ok) throw new Error('Failed to clear cache');
  return (await res.json()) as { ok: boolean; clearedEntries: number };
}
