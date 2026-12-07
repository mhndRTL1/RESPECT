import { KickReplayItem, KickStreamItem, Language } from '../types';

export type KickApiSource =
  | 'cloudflare-worker'
  | 'corsproxy'
  | 'allorigins'
  | 'kick-official'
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

  // إذا كان playback_url فارغاً فهذا يعني أن القناة غير متصلة الآن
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
    playbackUrl,
    chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
    startedAt: typeof ls?.created_at === 'string' ? ls.created_at : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

async function fetchJsonSafe(url: string): Promise<{
  status: number;
  data: Record<string, unknown> | null;
}> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      return { status: res.status, data: null };
    }
    const text = await res.text();
    if (!text.trim()) {
      return { status: 204, data: null };
    }
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 502, data: null };
    }
    return { status: res.status, data: parsed as Record<string, unknown> };
  } catch {
    return { status: 502, data: null };
  }
}

function mapLivestreamV2Data(raw: Record<string, unknown>, fallbackSlug: string): KickStreamItem {
  if ('livestream' in raw || 'user' in raw) {
    return mapChannelV2Data(raw, fallbackSlug);
  }

  const inner =
    raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
      ? (raw.data as Record<string, unknown>)
      : raw;

  if ('data' in raw && raw.data === null) {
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

  const playbackUrl =
    typeof inner.playback_url === 'string' && inner.playback_url.startsWith('https://')
      ? inner.playback_url
      : null;
  const isLive = Boolean(playbackUrl) && inner.is_live !== false;
  const cats = Array.isArray(inner.categories)
    ? (inner.categories as Array<Record<string, unknown>>)
    : [];
  const catObj =
    inner.category && typeof inner.category === 'object'
      ? (inner.category as Record<string, unknown>)
      : null;
  const categoryName =
    (typeof catObj?.name === 'string' && catObj.name) ||
    (typeof cats[0]?.name === 'string' && cats[0].name) ||
    'Just Chatting';
  const thumbObj =
    inner.thumbnail && typeof inner.thumbnail === 'object'
      ? (inner.thumbnail as Record<string, unknown>)
      : null;
  const thumbUrl =
    (typeof inner.thumbnail === 'string' ? inner.thumbnail : null) ||
    (typeof thumbObj?.src === 'string' ? thumbObj.src : null) ||
    (typeof thumbObj?.url === 'string' ? thumbObj.url : null) ||
    '';
  const viewers =
    typeof inner.viewers === 'number'
      ? inner.viewers
      : typeof inner.viewer_count === 'number'
        ? inner.viewer_count
        : 0;

  return {
    slug: fallbackSlug,
    username: fallbackSlug,
    displayName: fallbackSlug,
    title:
      typeof inner.session_title === 'string' && inner.session_title.trim()
        ? inner.session_title
        : fallbackSlug,
    category: categoryName,
    categoryAr: categoryName,
    language: typeof inner.language === 'string' ? inner.language.slice(0, 2).toLowerCase() : 'en',
    isLive,
    viewersCount: isLive ? viewers : 0,
    viewerDelta1h: 0,
    thumbnailUrl: thumbUrl,
    playbackUrl,
    chatroomId: null,
    startedAt: typeof inner.created_at === 'string' ? inner.created_at : new Date().toISOString(),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#6C2BD9',
  };
}

// جلب بيانات البث عبر المسار المخصص /api/v2/channels/{username}/livestream ثم البدائل السريعة
export async function fetchKickChannel(username: string): Promise<KickChannelResponse> {
  const clean = username.trim().replace(/^@/, '').toLowerCase();
  if (!SLUG_REGEX.test(clean)) {
    throw new Error('اسم المستخدم غير صالح');
  }

  let serverChannelFallback: KickChannelResponse | null = null;

  // 1. المسار الأساسي عبر الخادم (يستخدم KICK_PROXY_WORKER_URL مع /livestream)
  try {
    const serverRes = await fetch(`/api/kick/channel/${encodeURIComponent(clean)}`);
    if (serverRes.status === 404) {
      throw new Error(`القناة "${clean}" غير موجودة على Kick.com`);
    }
    if (serverRes.ok) {
      const payload = (await serverRes.json()) as KickChannelResponse;
      if (payload.channel) {
        if (payload.channel.playbackUrl || payload.source === 'cloudflare-worker' || !payload.channel.isLive) {
          return payload;
        }
        serverChannelFallback = payload;
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('غير موجودة')) {
      throw err;
    }
  }

  // 2. مسار احتياطي مباشر لرابط البث /livestream لاستخراج data.playback_url
  const targetLivestreamUrl = `https://kick.com/api/v2/channels/${encodeURIComponent(clean)}/livestream`;
  const fallbacks: { source: KickApiSource; url: string }[] = [
    { source: 'corsproxy', url: `https://corsproxy.io/?url=${encodeURIComponent(targetLivestreamUrl)}` },
    { source: 'allorigins', url: `https://api.allorigins.win/raw?url=${encodeURIComponent(targetLivestreamUrl)}` },
  ];

  for (const fb of fallbacks) {
    const res = await fetchJsonSafe(fb.url);
    if (res.status === 404) {
      throw new Error(`القناة "${clean}" غير موجودة على Kick.com`);
    }
    if (res.data && ('data' in res.data || 'playback_url' in res.data || 'slug' in res.data)) {
      const channel = mapLivestreamV2Data(res.data, clean);
      if (channel.playbackUrl || !serverChannelFallback) {
        return { ok: true, source: fb.source, channel };
      }
    }
  }

  if (serverChannelFallback) {
    return serverChannelFallback;
  }

  throw new Error('تعذر الاتصال ببروكسي Kick.com — تأكد من إعداد KICK_PROXY_WORKER_URL أو حاول مجدداً.');
}

// جلب قائمة القنوات الحية الحقيقية من الخادم الوسيط
export async function fetchKickData(params?: {
  lang?: string;
  category?: string;
  sort?: 'viewers' | 'recent';
}): Promise<KickStreamsResponse> {
  const query = new URLSearchParams();
  if (params?.lang) query.set('lang', params.lang);
  if (params?.category) query.set('category', params.category);
  if (params?.sort) query.set('sort', params.sort);

  const serverRes = await fetch(`/api/kick/streams?${query.toString()}`);
  if (!serverRes.ok) {
    throw new Error('تعذر جلب القنوات المباشرة من Kick.com حالياً');
  }
  return (await serverRes.json()) as KickStreamsResponse;
}

// بحث فوري حقيقي في Kick.com بالاسم أو اليوزر نيم
export async function searchKickChannels(
  q: string,
  signal?: AbortSignal
): Promise<KickSearchResponse> {
  const trimmed = q.trim().replace(/^@/, '');
  if (!trimmed) return { ok: true, source: 'unavailable', results: [] };

  try {
    const res = await fetch(`/api/kick/search?q=${encodeURIComponent(trimmed)}`, {
      signal,
    });
    if (!res.ok) {
      return { ok: false, source: 'unavailable', results: [] };
    }
    return (await res.json()) as KickSearchResponse;
  } catch {
    return { ok: false, source: 'unavailable', results: [] };
  }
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
  const payload = (await res.json()) as {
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
  const clean = username.trim().replace(/^@/, '').toLowerCase();
  if (!SLUG_REGEX.test(clean)) {
    return { ok: false, vods: [], clips: [] };
  }
  try {
    const res = await fetch(
      `/api/kick/channel/${encodeURIComponent(clean)}/replays?sort=${sort}`
    );
    if (!res.ok) return { ok: false, vods: [], clips: [] };
    const data = (await res.json()) as KickReplaysResponse;
    return {
      ok: Boolean(data.ok),
      vods: Array.isArray(data.vods) ? data.vods : [],
      clips: Array.isArray(data.clips) ? data.clips : [],
    };
  } catch {
    return { ok: false, vods: [], clips: [] };
  }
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
  const clean = username.trim().replace(/^@/, '').toLowerCase();
  const res = await fetch(`/api/kick/channel/${encodeURIComponent(clean)}/probe`);
  return (await res.json()) as KickProbeResult;
}

export async function clearServerCache(): Promise<{ ok: boolean; clearedEntries: number }> {
  const res = await fetch('/api/admin/clear-cache', { method: 'POST' });
  if (!res.ok) throw new Error('Failed to clear cache');
  return (await res.json()) as { ok: boolean; clearedEntries: number };
}
