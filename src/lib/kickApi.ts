import {
  RESPECT_ROSTER,
  RESPECT_ROSTER_MAP,
  rosterEntryToStreamItem,
  sortRespectStreams,
} from '../data/respectRoster';
import { auth } from './firebase';
import {
  KickPreviousBroadcastSummary,
  KickReplayItem,
  KickSocialLinks,
  KickStreamItem,
  Language,
  RespectStreamerEntry,
} from '../types';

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
const HYDRATED_CACHE_KEY = 'rf_respect_hydrated_v2';

interface CachedChannelMeta {
  avatarUrl?: string;
  displayName?: string;
  followersCount?: number;
  lastBroadcastAt?: string | null;
  thumbnailUrl?: string;
  category?: string;
  isLive?: boolean;
  viewersCount?: number;
  playbackUrl?: string | null;
  title?: string;
  startedAt?: string;
  chatroomId?: number | null;
  kickChannelId?: number | null;
  verified?: boolean;
  updatedAt: number;
}

function readHydratedCache(): Record<string, CachedChannelMeta> {
  try {
    const raw = localStorage.getItem(HYDRATED_CACHE_KEY) || localStorage.getItem('rf_respect_hydrated_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, CachedChannelMeta>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // تجاهل
  }
  return {};
}

const HYDRATED_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const LIVE_SNAPSHOT_FRESH_MS = 4 * 60 * 1000;
const HYDRATED_CACHE_MAX_ENTRIES = 260;

function writeHydratedCache(items: KickStreamItem[]) {
  try {
    const prev = readHydratedCache();
    const now = Date.now();
    for (const [k, v] of Object.entries(prev)) {
      if (!v || typeof v.updatedAt !== 'number' || now - v.updatedAt > HYDRATED_CACHE_TTL_MS) {
        delete prev[k];
      }
    }
    for (const s of items) {
      const key = s.slug.toLowerCase();
      prev[key] = {
        avatarUrl: s.avatarUrl || prev[key]?.avatarUrl || '',
        displayName: s.displayName || prev[key]?.displayName,
        followersCount: s.followersCount ?? prev[key]?.followersCount ?? 0,
        lastBroadcastAt: s.lastBroadcastAt || prev[key]?.lastBroadcastAt || null,
        thumbnailUrl: s.thumbnailUrl || prev[key]?.thumbnailUrl || s.avatarUrl || '',
        category: s.category || prev[key]?.category || 'Respect RP',
        isLive: Boolean(s.isLive && s.playbackUrl),
        viewersCount: s.isLive ? s.viewersCount : 0,
        playbackUrl: s.isLive ? s.playbackUrl : null,
        title: s.title || prev[key]?.title,
        startedAt: s.isLive ? s.startedAt : '',
        chatroomId: s.chatroomId ?? prev[key]?.chatroomId ?? null,
        kickChannelId: s.kickChannelId ?? prev[key]?.kickChannelId ?? null,
        verified: s.verified ?? prev[key]?.verified,
        updatedAt: now,
      };
    }
    const entries = Object.entries(prev);
    if (entries.length > HYDRATED_CACHE_MAX_ENTRIES) {
      entries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
      const trimmed = Object.fromEntries(entries.slice(0, HYDRATED_CACHE_MAX_ENTRIES));
      localStorage.setItem(HYDRATED_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(HYDRATED_CACHE_KEY, JSON.stringify(prev));
  } catch {
    // تجاهل
  }
}

export function sanitizeSlug(raw: string): string | null {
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

function normalizeClientSocialUrl(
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

function mapChannelV2Data(data: Record<string, unknown>, fallbackSlug: string): KickStreamItem {
  const actualSlug =
    typeof data.slug === 'string' && data.slug ? data.slug.toLowerCase() : fallbackSlug.toLowerCase();
  const slug = fallbackSlug ? fallbackSlug.toLowerCase() : actualSlug;
  const rosterEntry = RESPECT_ROSTER_MAP.get(slug);

  const userObj = (data.user && typeof data.user === 'object' ? data.user : {}) as Record<
    string,
    unknown
  >;
  const ls = (data.livestream && typeof data.livestream === 'object' ? data.livestream : null) as Record<
    string,
    unknown
  > | null;
  const prevStreams = Array.isArray(data.previous_livestreams)
    ? (data.previous_livestreams as Array<Record<string, unknown>>)
    : [];
  const chatroom = (data.chatroom && typeof data.chatroom === 'object' ? data.chatroom : null) as Record<
    string,
    unknown
  > | null;
  const cats = Array.isArray(ls?.categories)
    ? (ls.categories as Array<Record<string, unknown>>)
    : Array.isArray(data.recent_categories)
      ? (data.recent_categories as Array<Record<string, unknown>>)
      : [];
  const recentCatsRaw = Array.isArray(data.recent_categories)
    ? (data.recent_categories as Array<Record<string, unknown>>)
    : cats;
  const recentCategories = Array.from(
    new Set(
      recentCatsRaw
        .map((c) => (typeof c?.name === 'string' ? c.name.trim() : ''))
        .filter(Boolean)
    )
  ).slice(0, 6);

  const categoryName = typeof cats[0]?.name === 'string' ? cats[0].name : rosterEntry?.category || 'Respect RP';
  const thumbObj = (ls?.thumbnail && typeof ls.thumbnail === 'object' ? ls.thumbnail : null) as Record<
    string,
    unknown
  > | null;
  const offlineBannerObj = (data.offline_banner_image && typeof data.offline_banner_image === 'object'
    ? data.offline_banner_image
    : null) as Record<string, unknown> | null;
  const mainBannerObj = (data.banner_image && typeof data.banner_image === 'object'
    ? data.banner_image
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

  const playbackUrl =
    typeof data.playback_url === 'string' && data.playback_url.startsWith('https://')
      ? data.playback_url
      : null;

  const isLive = Boolean(ls?.is_live) && Boolean(playbackUrl);
  const parsedChannelId = typeof data.id === 'number' ? data.id : Number(data.id) || null;
  const rawLsThumb =
    (typeof thumbObj?.url === 'string' ? thumbObj.url : '') ||
    (typeof thumbObj?.src === 'string' ? thumbObj.src : '');
  const upgradedLsThumb = rawLsThumb.replace(
    /^(https:\/\/web\.kick\.com\/api\/v1\/channels\/\d+\/thumbnail\.jpeg).*$/i,
    '$1?height=1080'
  );
  const liveApiThumbUrl =
    isLive && parsedChannelId && parsedChannelId > 0
      ? `https://web.kick.com/api/v1/channels/${Math.trunc(parsedChannelId)}/thumbnail.jpeg?height=1080`
      : '';
  const thumbUrl =
    (upgradedLsThumb && !(isLive && /\/offline_banner\//i.test(upgradedLsThumb))
      ? upgradedLsThumb
      : '') ||
    liveApiThumbUrl ||
    mainBannerUrl ||
    offlineBannerUrl ||
    avatarUrl ||
    '';
  const lastBroadcastAt =
    (typeof ls?.created_at === 'string' ? ls.created_at : null) ||
    (typeof prevStreams[0]?.created_at === 'string' ? prevStreams[0].created_at : null) ||
    null;

  const socialLinks: KickSocialLinks = {};
  const ig = normalizeClientSocialUrl('instagram', userObj.instagram);
  const tw = normalizeClientSocialUrl('twitter', userObj.twitter);
  const yt = normalizeClientSocialUrl('youtube', userObj.youtube);
  const dc = normalizeClientSocialUrl('discord', userObj.discord);
  const tt = normalizeClientSocialUrl('tiktok', userObj.tiktok);
  const fb = normalizeClientSocialUrl('facebook', userObj.facebook);
  if (ig) socialLinks.instagram = ig;
  if (tw) socialLinks.twitter = tw;
  if (yt) socialLinks.youtube = yt;
  if (dc) socialLinks.discord = dc;
  if (tt) socialLinks.tiktok = tt;
  if (fb) socialLinks.facebook = fb;

  const previousBroadcasts: KickPreviousBroadcastSummary[] = prevStreams.slice(0, 8).map((pv) => {
    const pCats = Array.isArray(pv.categories) ? (pv.categories as Array<Record<string, unknown>>) : [];
    const pvThumb = (pv.thumbnail && typeof pv.thumbnail === 'object' ? pv.thumbnail : null) as Record<
      string,
      unknown
    > | null;
    const durationRaw = typeof pv.duration === 'number' ? pv.duration : 0;
    const durationSec = durationRaw > 10000 ? Math.round(durationRaw / 1000) : Math.round(durationRaw);
    return {
      id: String(pv.id || pv.slug || pv.created_at || ''),
      title: typeof pv.session_title === 'string' && pv.session_title.trim() ? pv.session_title : slug,
      views: typeof pv.views === 'number' ? pv.views : 0,
      durationSec,
      createdAt: typeof pv.created_at === 'string' ? pv.created_at : '',
      category: typeof pCats[0]?.name === 'string' ? pCats[0].name : undefined,
      thumbnailUrl:
        (typeof pv.thumbnail === 'string' ? pv.thumbnail : undefined) ||
        (typeof pvThumb?.src === 'string' ? pvThumb.src : undefined) ||
        (typeof pvThumb?.url === 'string' ? pvThumb.url : undefined),
    };
  });

  const bio = typeof userObj.bio === 'string' && userObj.bio.trim() ? userObj.bio.trim() : undefined;
  const verified = Boolean(data.verified);
  const subscriberBadgesCount = Array.isArray(data.subscriber_badges) ? data.subscriber_badges.length : 0;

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
    viewersCount: isLive && typeof ls?.viewer_count === 'number' ? ls.viewer_count : 0,
    viewerDelta1h: 0,
    followersCount: Number(data.followers_count) || 0,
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
    kickChannelId: typeof data.id === 'number' ? data.id : Number(data.id) || null,
    chatroomId: typeof chatroom?.id === 'number' ? chatroom.id : null,
    startedAt: typeof ls?.created_at === 'string' ? ls.created_at : '',
    lastBroadcastAt,
    lastSeenHint: rosterEntry?.lastSeenHint,
    isRespectMember: Boolean(rosterEntry),
    qualities: ['1080p60', '720p60', '480p', '360p'],
    accentTheme: '#7A00FF',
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

// دمج قائمة مجتمع ريسبكت الافتراضية + القنوات المضافة من الإدارة (Firestore) مع كاش الشعارات الفوري
export function buildMergedRespectEntries(
  adminEntries: RespectStreamerEntry[],
  blockedSlugs: string[] = []
): RespectStreamerEntry[] {
  const blocked = new Set(blockedSlugs.map((s) => s.toLowerCase()));
  const map = new Map<string, RespectStreamerEntry>();

  for (const r of RESPECT_ROSTER) {
    const key = r.slug.toLowerCase();
    if (!blocked.has(key)) {
      map.set(key, r);
    }
  }

  for (const adm of adminEntries) {
    const key = adm.slug.toLowerCase();
    if (blocked.has(key)) continue;
    const base = map.get(key);
    map.set(key, {
      ...base,
      ...adm,
      slug: key,
      addedByAdmin: true,
    });
  }

  return Array.from(map.values());
}

export function buildInitialRespectDirectory(
  adminEntries: RespectStreamerEntry[],
  blockedSlugs: string[] = []
): KickStreamItem[] {
  const entries = buildMergedRespectEntries(adminEntries, blockedSlugs);
  const cached = readHydratedCache();
  const now = Date.now();
  const items = entries.map((entry) => {
    const c = cached[entry.slug.toLowerCase()];
    const item = rosterEntryToStreamItem(entry, c?.avatarUrl);
    const liveFresh = Boolean(c && now - c.updatedAt < LIVE_SNAPSHOT_FRESH_MS && c.isLive && c.playbackUrl);
    return {
      ...item,
      followersCount: c?.followersCount ?? item.followersCount ?? 0,
      lastBroadcastAt: c?.lastBroadcastAt ?? item.lastBroadcastAt ?? null,
      thumbnailUrl: (liveFresh ? c?.thumbnailUrl : (!c?.isLive ? c?.thumbnailUrl : undefined)) || c?.avatarUrl || item.thumbnailUrl,
      avatarUrl: c?.avatarUrl || item.avatarUrl,
      category: c?.category || item.category,
      categoryAr: c?.category || item.categoryAr,
      isLive: liveFresh,
      viewersCount: liveFresh ? (c?.viewersCount ?? 0) : 0,
      playbackUrl: liveFresh ? (c?.playbackUrl ?? null) : null,
      title: liveFresh && c?.title ? c.title : item.title,
      startedAt: liveFresh && c?.startedAt ? c.startedAt : item.startedAt,
      chatroomId: c?.chatroomId ?? item.chatroomId,
      kickChannelId: c?.kickChannelId ?? item.kickChannelId,
      verified: c?.verified ?? item.verified,
    };
  });
  return sortRespectStreams(items);
}

// تحديث جميع ستريمرز ريسبكت دفعة واحدة عبر كاش السيرفر الدافئ، مع fallback متوازي سريع لأي قنوات مضافة يدوياً
export async function fetchRespectDirectoryBatches(params: {
  entries: RespectStreamerEntry[];
  existingItems: KickStreamItem[];
  onBatchUpdate: (sortedItems: KickStreamItem[], ok: boolean, isComplete: boolean) => void;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; items: KickStreamItem[] }> {
  const cached = readHydratedCache();
  const entryMap = new Map<string, RespectStreamerEntry>(
    params.entries.map((e) => [e.slug.toLowerCase(), e])
  );
  const currentMap = new Map<string, KickStreamItem>();

  for (const item of params.existingItems) {
    const key = item.slug.toLowerCase();
    if (entryMap.has(key)) {
      currentMap.set(key, item);
    }
  }
  for (const entry of params.entries) {
    const key = entry.slug.toLowerCase();
    if (!currentMap.has(key)) {
      const c = cached[key];
      currentMap.set(key, rosterEntryToStreamItem(entry, c?.avatarUrl));
    }
  }

  const mergeFetched = (fetched: KickStreamItem[]) => {
    for (const s of fetched) {
      const key = s.slug.toLowerCase();
      const entry = entryMap.get(key);
      if (!entry) continue;
      const prev = currentMap.get(key);
      currentMap.set(key, {
        ...prev,
        ...s,
        slug: key,
        displayName: entry.displayName || s.displayName,
        characterName: entry.characterName || s.characterName,
        lastSeenHint: entry.lastSeenHint || prev?.lastSeenHint,
        avatarUrl: s.avatarUrl || entry.avatarUrl || prev?.avatarUrl || '',
        thumbnailUrl: s.thumbnailUrl || s.avatarUrl || entry.avatarUrl || prev?.thumbnailUrl || '',
        isRespectMember: true,
      });
    }
    writeHydratedCache(fetched);
  };

  let anySuccess = false;
  const remainingSet = new Set(params.entries.map((e) => e.slug.toLowerCase()));

  // 1) المسار الفوري: طلب واحد يجلب جميع قنوات ريسبكت من لقطة الخادم الدافئة
  const warmRes = await fetchJsonSafe('/api/kick/streams?all=1', params.signal);
  const warmStreams =
    warmRes.data && Array.isArray(warmRes.data.streams)
      ? (warmRes.data.streams as KickStreamItem[])
      : [];

  if (warmStreams.length > 0 && !params.signal?.aborted) {
    anySuccess = true;
    mergeFetched(warmStreams);
    for (const s of warmStreams) {
      remainingSet.delete(s.slug.toLowerCase());
    }
    const isAllResolved = remainingSet.size === 0;
    const sorted = sortRespectStreams(Array.from(currentMap.values()));
    params.onBatchUpdate(sorted, true, isAllResolved);
    if (isAllResolved) {
      return { ok: true, items: sorted };
    }
  }

  // 2) القنوات الإضافية (المضافة من الإدارة أو إذا لم يجهز السيرفر بالكامل) تُجلب على دفعات متوازية بدون تأخير مصطنع
  const remainingSlugs = Array.from(remainingSet);
  const BATCH_SIZE = 45;
  const chunks: string[][] = [];
  for (let i = 0; i < remainingSlugs.length; i += BATCH_SIZE) {
    chunks.push(remainingSlugs.slice(i, i + BATCH_SIZE));
  }

  for (let i = 0; i < chunks.length; i += 2) {
    if (params.signal?.aborted) break;
    const pair = chunks.slice(i, i + 2);
    const responses = await Promise.all(
      pair.map((chunk) =>
        fetchJsonSafe(`/api/kick/streams?slugs=${encodeURIComponent(chunk.join(','))}`, params.signal)
      )
    );

    let batchHadHits = false;
    for (const serverRes of responses) {
      const fetched =
        serverRes.data && Array.isArray(serverRes.data.streams)
          ? (serverRes.data.streams as KickStreamItem[])
          : [];
      if (fetched.length > 0) {
        anySuccess = true;
        batchHadHits = true;
        mergeFetched(fetched);
      }
    }

    const isLast = i + 2 >= chunks.length;
    if (batchHadHits || isLast) {
      const sorted = sortRespectStreams(Array.from(currentMap.values()));
      params.onBatchUpdate(sorted, anySuccess || sorted.some((s) => s.isLive), isLast);
    }
  }

  const finalList = sortRespectStreams(Array.from(currentMap.values()));
  return { ok: anySuccess, items: finalList };
}

// جلب بيانات القناة عبر /api/v2/channels/{username} واستخراج data.playback_url عبر /livestream
export async function fetchKickChannel(username: string): Promise<KickChannelResponse> {
  const clean = sanitizeSlug(username);
  if (!clean) {
    throw new Error('اسم المستخدم غير صالح');
  }

  const rosterEntry = RESPECT_ROSTER_MAP.get(clean);
  const channelTarget = `https://kick.com/api/v2/channels/${encodeURIComponent(clean)}`;
  const livestreamTarget = `https://kick.com/api/v2/channels/${encodeURIComponent(clean)}/livestream`;

  const [proxyCh, proxyLs] = await Promise.all([
    fetchViaProxy(channelTarget),
    fetchViaProxy(livestreamTarget),
  ]);

  if (proxyCh.data || proxyLs.data) {
    const baseChannel = proxyCh.data
      ? mapChannelV2Data(proxyCh.data, clean)
      : rosterEntry
        ? rosterEntryToStreamItem(rosterEntry)
        : {
            slug: clean,
            username: clean,
            displayName: clean,
            title: clean,
            category: 'Just Chatting',
            categoryAr: 'Just Chatting',
            language: 'ar',
            isLive: false,
            viewersCount: 0,
            viewerDelta1h: 0,
            thumbnailUrl: '',
            avatarUrl: '',
            playbackUrl: null,
            chatroomId: null,
            startedAt: '',
            qualities: ['1080p60', '720p60', '480p', '360p'],
            accentTheme: '#7A00FF',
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
          thumbnailUrl: (() => {
            const rawThumb = lsInfo?.thumbnailUrl || baseChannel.thumbnailUrl || '';
            const upgraded = rawThumb.replace(
              /^(https:\/\/web\.kick\.com\/api\/v1\/channels\/\d+\/thumbnail\.jpeg).*$/i,
              '$1?height=1080'
            );
            if (playbackUrl && (!upgraded || /\/offline_banner\//i.test(upgraded))) {
              if (baseChannel.kickChannelId && baseChannel.kickChannelId > 0) {
                return `https://web.kick.com/api/v1/channels/${Math.trunc(baseChannel.kickChannelId)}/thumbnail.jpeg?height=1080`;
              }
            }
            return upgraded;
          })(),
          language: lsInfo?.language || baseChannel.language,
          startedAt: lsInfo?.startedAt || baseChannel.startedAt,
          viewersCount: lsInfo?.viewersCount ?? baseChannel.viewersCount,
          playbackUrl,
          isLive: Boolean(playbackUrl),
        },
      };
    }
  }

  const serverRes = await fetchJsonSafe(`/api/kick/channel/${encodeURIComponent(clean)}`);
  if (serverRes.status === 404) {
    throw new Error(`القناة "${clean}" غير موجودة على Kick.com`);
  }
  if (serverRes.data && 'channel' in serverRes.data && serverRes.data.channel) {
    const payload = serverRes.data as unknown as KickChannelResponse;
    if (rosterEntry) {
      payload.channel = {
        ...payload.channel,
        displayName: rosterEntry.displayName || payload.channel.displayName,
        characterName: rosterEntry.characterName,
        lastSeenHint: rosterEntry.lastSeenHint,
        isRespectMember: true,
      };
    }
    return payload;
  }

  throw new Error('تعذر جلب بيانات القناة من Kick.com حالياً — يرجى المحاولة مرة أخرى.');
}

// جلب دفعة سريعة عبر API
export async function fetchKickData(params?: {
  lang?: string;
  category?: string;
  sort?: 'viewers' | 'recent';
}): Promise<KickStreamsResponse> {
  const query = new URLSearchParams();
  if (params?.lang) query.set('lang', params.lang);
  if (params?.category) query.set('category', params.category);
  if (params?.sort) query.set('sort', params.sort);

  const serverRes = await fetchJsonSafe(`/api/kick/streams?${query.toString()}`);
  if (serverRes.data && Array.isArray(serverRes.data.streams)) {
    return serverRes.data as unknown as KickStreamsResponse;
  }

  return {
    ok: false,
    source: 'unavailable',
    streams: [],
  };
}

// البحث المرتبط بـ Kick.com (مع مطابقة قائمة ريسبكت + جلب أي قناة حقيقية على Kick)
export async function searchKickChannels(
  q: string,
  signal?: AbortSignal
): Promise<KickSearchResponse> {
  const trimmed = q.trim().replace(/^@/, '');
  if (!trimmed) return { ok: true, source: 'unavailable', results: [] };

  const clean = sanitizeSlug(trimmed);
  const lowerQ = trimmed.toLowerCase();
  const merged = new Map<string, KickStreamItem>();

  // 1. مطابقة فورية لستريمرز ريسبكت (الاسم، اليوزر، أو الشخصية العربية)
  for (const r of RESPECT_ROSTER) {
    if (
      r.slug.toLowerCase().includes(lowerQ) ||
      r.displayName.toLowerCase().includes(lowerQ) ||
      r.characterName.toLowerCase().includes(lowerQ)
    ) {
      merged.set(r.slug.toLowerCase(), rosterEntryToStreamItem(r));
      if (merged.size >= 8) break;
    }
  }

  const serverPromise = fetchJsonSafe(`/api/kick/search?q=${encodeURIComponent(trimmed)}`, signal);
  const proxyPromise = clean
    ? fetchViaProxy(`https://kick.com/api/v2/channels/${encodeURIComponent(clean)}`, signal)
    : Promise.resolve({ status: 400, data: null });

  const [proxyRes, serverRes] = await Promise.all([proxyPromise, serverPromise]);

  if (proxyRes.data && clean) {
    const ch = mapChannelV2Data(proxyRes.data, clean);
    merged.set(ch.slug.toLowerCase(), ch);
  }

  if (serverRes.data && Array.isArray(serverRes.data.results)) {
    for (const item of serverRes.data.results as KickStreamItem[]) {
      const key = item.slug.toLowerCase();
      const existing = merged.get(key);
      merged.set(key, {
        ...existing,
        ...item,
        characterName: existing?.characterName || item.characterName,
        isRespectMember: existing?.isRespectMember || item.isRespectMember,
      });
    }
  }

  const results = sortRespectStreams(Array.from(merged.values()));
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
      streams: params.streams
        .filter((s) => s.isLive)
        .slice(0, 25)
        .map((s) => ({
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

export interface KickLiveChatMessage {
  id: string;
  authorName: string;
  authorColor?: string;
  badgeLabel?: string;
  text: string;
  createdAt: string;
}

export interface KickChannelChatResponse {
  ok: boolean;
  channelId: number | null;
  chatroomId: number | null;
  messages: KickLiveChatMessage[];
  pinnedMessage?: { authorName: string; text: string } | null;
}

export async function fetchKickChannelChat(
  username: string,
  channelIdHint?: number | null
): Promise<KickChannelChatResponse> {
  const clean = sanitizeSlug(username);
  if (!clean) {
    return { ok: false, channelId: null, chatroomId: null, messages: [] };
  }
  const qs =
    typeof channelIdHint === 'number' && channelIdHint > 0
      ? `?channelId=${encodeURIComponent(String(channelIdHint))}`
      : '';
  const res = await fetchJsonSafe(`/api/kick/channel/${encodeURIComponent(clean)}/chat${qs}`);
  if (!res.data) {
    return { ok: false, channelId: channelIdHint ?? null, chatroomId: null, messages: [] };
  }
  return {
    ok: Boolean(res.data.ok),
    channelId:
      typeof res.data.channelId === 'number'
        ? res.data.channelId
        : channelIdHint ?? null,
    chatroomId: typeof res.data.chatroomId === 'number' ? res.data.chatroomId : null,
    messages: Array.isArray(res.data.messages)
      ? (res.data.messages as KickLiveChatMessage[])
      : [],
    pinnedMessage:
      res.data.pinnedMessage && typeof res.data.pinnedMessage === 'object'
        ? (res.data.pinnedMessage as { authorName: string; text: string })
        : null,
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

export interface KickLiveDvrInfo {
  available: boolean;
  subOnly?: boolean;
  videoId?: string | null;
  title?: string | null;
  playbackUrl: string | null;
  durationSec: number;
  startedAt?: string | null;
  thumbnailUrl?: string | null;
  fetchedAtMs?: number;
}

export interface KickLiveDvrResponse {
  ok: boolean;
  dvr: KickLiveDvrInfo;
}

export async function fetchKickLiveDvr(
  username: string,
  signal?: AbortSignal
): Promise<KickLiveDvrResponse> {
  const clean = sanitizeSlug(username);
  if (!clean) {
    return {
      ok: false,
      dvr: { available: false, playbackUrl: null, durationSec: 0 },
    };
  }
  const res = await fetchJsonSafe(`/api/kick/channel/${encodeURIComponent(clean)}/live-dvr`, signal);
  const raw = res.data as Record<string, unknown> | null;
  if (!raw) {
    return {
      ok: false,
      dvr: { available: false, playbackUrl: null, durationSec: 0 },
    };
  }
  const dvrObj = (
    raw.dvr && typeof raw.dvr === 'object' ? raw.dvr : raw
  ) as Record<string, unknown>;
  const playbackUrl =
    typeof dvrObj.playbackUrl === 'string' && dvrObj.playbackUrl.startsWith('https://')
      ? dvrObj.playbackUrl
      : null;
  const durationSec =
    typeof dvrObj.durationSec === 'number' && Number.isFinite(dvrObj.durationSec)
      ? Math.max(0, Math.round(dvrObj.durationSec))
      : 0;
  return {
    ok: Boolean(raw.ok),
    dvr: {
      available: Boolean((raw.available ?? dvrObj.available) && playbackUrl),
      subOnly: Boolean(raw.subOnly ?? dvrObj.subOnly),
      videoId:
        typeof dvrObj.id === 'string'
          ? dvrObj.id
          : typeof dvrObj.videoId === 'string'
            ? dvrObj.videoId
            : null,
      title: typeof dvrObj.title === 'string' ? dvrObj.title : null,
      playbackUrl,
      durationSec,
      startedAt: typeof dvrObj.startedAt === 'string' ? dvrObj.startedAt : null,
      thumbnailUrl: typeof dvrObj.thumbnailUrl === 'string' ? dvrObj.thumbnailUrl : null,
      fetchedAtMs: Date.now(),
    },
  };
}

export async function clearServerCache(): Promise<{ ok: boolean; clearedEntries: number }> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('Admin sign-in required to clear server cache');
  }
  const res = await fetch('/api/admin/clear-cache', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) throw new Error('Failed to clear cache');
  return (await res.json()) as { ok: boolean; clearedEntries: number };
}
