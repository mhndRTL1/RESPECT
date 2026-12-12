import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import type { KickStreamItem } from '../../src/types.ts';

export type ServerNotificationMode = 'all' | 'selected' | 'off';

export interface StoredPushSubscription {
  id: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  mode: ServerNotificationMode;
  selectedSlugs: string[];
  adminBroadcasts: boolean;
  dailyReport24h: boolean;
  lang: 'ar' | 'en';
  updatedAt: string;
}

export interface HourlyStatBucket {
  hourKey: string;
  totalViewersSum: number;
  samplesCount: number;
  avgViewers: number;
  peakViewers: number;
  activeChannelsMax: number;
  topChannelSlug: string;
  topChannelName: string;
  topChannelViewers: number;
  updatedAt: string;
}

export interface DailyStreamerStat {
  slug: string;
  displayName: string;
  peakViewers: number;
  viewersSum: number;
  samples: number;
  liveMinutes: number;
}

export interface DailyStatBucket {
  dayKey: string;
  totalViewersSum: number;
  samplesCount: number;
  avgViewers: number;
  peakViewers: number;
  peakAt: string;
  activeChannelsMax: number;
  totalLiveMinutes: number;
  streamers: Record<string, DailyStreamerStat>;
  updatedAt: string;
}

export interface Daily24hReportPayload {
  id: string;
  date: string;
  generatedAt: string;
  peakViewers: number;
  avgViewers: number;
  totalLiveHours: number;
  activeChannelsPeak: number;
  uniqueStreamersLive: number;
  samplesCount: number;
  topStreamers: Array<{
    slug: string;
    displayName: string;
    peakViewers: number;
    liveMinutes: number;
    liveHours: number;
  }>;
  manualNonce?: string;
}

export interface LiveTransitionEvent {
  id: string;
  slug: string;
  displayName: string;
  title: string;
  category: string;
  viewersCount: number;
  thumbnailUrl: string;
  detectedAt: string;
}

interface PersistedAnalyticsStore {
  version: number;
  hourly: HourlyStatBucket[];
  daily: Record<string, DailyStatBucket>;
  lastSampleAt: number;
  lastDailyReportDate: string;
  latestDailyReport: Daily24hReportPayload | null;
}

interface PersistedPushStore {
  version: number;
  subscriptions: Record<string, StoredPushSubscription>;
}

interface VapidKeysConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const ANALYTICS_FILE = path.join(DATA_DIR, 'respect-analytics.json');
const PUSH_SUBS_FILE = path.join(DATA_DIR, 'push-subscriptions.json');
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');

const MAX_HOURLY_ENTRIES = 744; // ~31 days of hourly buckets
const MAX_DAILY_ENTRIES = 400; // >1 full year
const MAX_SUBSCRIPTIONS = 5000;
const LIVE_RENOTIFY_COOLDOWN_MS = 180_000; // 3 minutes anti-flap cooldown

const ALLOWED_PUSH_SUFFIXES = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'push.apple.com',
  'notify.windows.com',
];

let analyticsStore: PersistedAnalyticsStore = {
  version: 1,
  hourly: [],
  daily: {},
  lastSampleAt: 0,
  lastDailyReportDate: '',
  latestDailyReport: null,
};

let pushStore: PersistedPushStore = {
  version: 1,
  subscriptions: {},
};

let vapidConfig: VapidKeysConfig | null = null;
let initialized = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let pushFlushTimer: ReturnType<typeof setTimeout> | null = null;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;

// Track per-channel live state to catch offline -> live transitions reliably
let liveBaselineReady = false;
const liveStateMap = new Map<string, { isLive: boolean; lastLiveAt: number; lastNotifiedAt: number }>();
const recentLiveEvents: LiveTransitionEvent[] = [];
export interface BroadcastFeedItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}
const recentBroadcasts: BroadcastFeedItem[] = [];
let latestRosterRef: KickStreamItem[] = [];

export function getRiyadhDateKey(ts: number | Date = Date.now()): string {
  const date = ts instanceof Date ? ts : new Date(ts);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return new Date(date.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
  }
}

export function getRiyadhHourKey(ts: number | Date = Date.now()): string {
  const date = ts instanceof Date ? ts : new Date(ts);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const map = new Map(parts.map((p) => [p.type, p.value]));
    const y = map.get('year') || '2026';
    const m = map.get('month') || '01';
    const d = map.get('day') || '01';
    const h = map.get('hour') || '00';
    return `${y}-${m}-${d}T${h}`;
  } catch {
    return new Date(date.getTime() + 3 * 3600_000).toISOString().slice(0, 13);
  }
}

function getRiyadhMinutesOfDay(ts: number = Date.now()): number {
  const riyadhMs = ts + 3 * 3600_000;
  const d = new Date(riyadhMs);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function ensureDataDir(): boolean {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    return true;
  } catch {
    return false;
  }
}

function safeWriteJson(filePath: string, payload: unknown, mode = 0o600): void {
  if (!ensureDataDir()) return;
  try {
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload), { encoding: 'utf8', mode });
    fs.renameSync(tmp, filePath);
  } catch {
    // Keep memory store active even if container filesystem is read-only
  }
}

function scheduleAnalyticsFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    safeWriteJson(ANALYTICS_FILE, analyticsStore);
  }, 4000);
  if (typeof flushTimer.unref === 'function') flushTimer.unref();
}

function schedulePushFlush(): void {
  if (pushFlushTimer) return;
  pushFlushTimer = setTimeout(() => {
    pushFlushTimer = null;
    safeWriteJson(PUSH_SUBS_FILE, pushStore);
  }, 1500);
  if (typeof pushFlushTimer.unref === 'function') pushFlushTimer.unref();
}

function loadStoresFromDisk(): void {
  if (initialized) return;
  initialized = true;
  ensureDataDir();

  try {
    if (fs.existsSync(ANALYTICS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(ANALYTICS_FILE, 'utf8')) as Partial<PersistedAnalyticsStore>;
      if (raw && typeof raw === 'object') {
        analyticsStore = {
          version: 1,
          hourly: Array.isArray(raw.hourly) ? raw.hourly.slice(-MAX_HOURLY_ENTRIES) : [],
          daily: raw.daily && typeof raw.daily === 'object' ? raw.daily : {},
          lastSampleAt: typeof raw.lastSampleAt === 'number' ? raw.lastSampleAt : 0,
          lastDailyReportDate:
            typeof raw.lastDailyReportDate === 'string' ? raw.lastDailyReportDate : '',
          latestDailyReport: raw.latestDailyReport ?? null,
        };
      }
    }
  } catch {
    // Fallback to clean in-memory store
  }

  try {
    if (fs.existsSync(PUSH_SUBS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(PUSH_SUBS_FILE, 'utf8')) as Partial<PersistedPushStore>;
      if (raw && raw.subscriptions && typeof raw.subscriptions === 'object') {
        pushStore = {
          version: 1,
          subscriptions: raw.subscriptions,
        };
      }
    }
  } catch {
    // Fallback to empty subscriptions
  }

  initVapidKeys();
}

function initVapidKeys(): VapidKeysConfig {
  if (vapidConfig) return vapidConfig;
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  const envSubject = process.env.VAPID_SUBJECT?.trim() || 'mailto:respect.mhnd@gmail.com';

  if (envPublic && envPrivate && !envPublic.startsWith('MY_') && !envPrivate.startsWith('MY_')) {
    vapidConfig = { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
  } else {
    try {
      if (fs.existsSync(VAPID_FILE)) {
        const disk = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8')) as Partial<VapidKeysConfig>;
        if (disk.publicKey && disk.privateKey) {
          vapidConfig = {
            publicKey: disk.publicKey,
            privateKey: disk.privateKey,
            subject: disk.subject || envSubject,
          };
        }
      }
    } catch {
      // ignore and regenerate
    }
  }

  if (!vapidConfig) {
    const generated = webpush.generateVAPIDKeys();
    vapidConfig = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSubject,
    };
    safeWriteJson(VAPID_FILE, vapidConfig, 0o600);
  }

  try {
    webpush.setVapidDetails(vapidConfig.subject, vapidConfig.publicKey, vapidConfig.privateKey);
  } catch {
    // If invalid custom keys were supplied via env, regenerate valid keys
    const generated = webpush.generateVAPIDKeys();
    vapidConfig = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSubject,
    };
    webpush.setVapidDetails(vapidConfig.subject, vapidConfig.publicKey, vapidConfig.privateKey);
  }

  return vapidConfig;
}

export function getPublicVapidKey(): string {
  loadStoresFromDisk();
  return initVapidKeys().publicKey;
}

export function isValidPushEndpointUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.length > 1000) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return ALLOWED_PUSH_SUFFIXES.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

export function getSubscriptionId(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
}

function sanitizeSlugList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 200) break;
    }
  }
  return out;
}

export function upsertPushSubscription(input: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  mode?: ServerNotificationMode;
  selectedSlugs?: string[];
  adminBroadcasts?: boolean;
  dailyReport24h?: boolean;
  lang?: 'ar' | 'en';
}): { ok: boolean; id?: string; error?: string } {
  loadStoresFromDisk();

  if (!isValidPushEndpointUrl(input.endpoint)) {
    return { ok: false, error: 'Unsupported or invalid push endpoint URL' };
  }
  if (
    !input.keys ||
    typeof input.keys.p256dh !== 'string' ||
    typeof input.keys.auth !== 'string' ||
    input.keys.p256dh.length < 16 ||
    input.keys.p256dh.length > 512 ||
    input.keys.auth.length < 8 ||
    input.keys.auth.length > 512
  ) {
    return { ok: false, error: 'Invalid push subscription keys' };
  }

  const id = getSubscriptionId(input.endpoint);
  const existing = pushStore.subscriptions[id];

  const count = Object.keys(pushStore.subscriptions).length;
  if (!existing && count >= MAX_SUBSCRIPTIONS) {
    const oldest = Object.values(pushStore.subscriptions).sort((a, b) =>
      a.updatedAt.localeCompare(b.updatedAt)
    )[0];
    if (oldest) delete pushStore.subscriptions[oldest.id];
  }

  const mode: ServerNotificationMode =
    input.mode === 'selected' || input.mode === 'off' ? input.mode : existing?.mode || 'all';

  pushStore.subscriptions[id] = {
    id,
    endpoint: input.endpoint,
    keys: {
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
    },
    mode,
    selectedSlugs:
      input.selectedSlugs !== undefined
        ? sanitizeSlugList(input.selectedSlugs)
        : existing?.selectedSlugs || [],
    adminBroadcasts:
      typeof input.adminBroadcasts === 'boolean'
        ? input.adminBroadcasts
        : existing?.adminBroadcasts ?? true,
    dailyReport24h:
      typeof input.dailyReport24h === 'boolean'
        ? input.dailyReport24h
        : existing?.dailyReport24h ?? true,
    lang: input.lang === 'en' ? 'en' : existing?.lang || 'ar',
    updatedAt: new Date().toISOString(),
  };

  schedulePushFlush();
  return { ok: true, id };
}

export function updatePushPreferencesByEndpoint(input: {
  endpoint: string;
  mode?: ServerNotificationMode;
  selectedSlugs?: string[];
  adminBroadcasts?: boolean;
  dailyReport24h?: boolean;
  lang?: 'ar' | 'en';
}): { ok: boolean; found: boolean } {
  loadStoresFromDisk();
  if (!isValidPushEndpointUrl(input.endpoint)) {
    return { ok: false, found: false };
  }
  const id = getSubscriptionId(input.endpoint);
  const existing = pushStore.subscriptions[id];
  if (!existing) {
    return { ok: true, found: false };
  }
  pushStore.subscriptions[id] = {
    ...existing,
    mode:
      input.mode === 'all' || input.mode === 'selected' || input.mode === 'off'
        ? input.mode
        : existing.mode,
    selectedSlugs:
      input.selectedSlugs !== undefined
        ? sanitizeSlugList(input.selectedSlugs)
        : existing.selectedSlugs,
    adminBroadcasts:
      typeof input.adminBroadcasts === 'boolean'
        ? input.adminBroadcasts
        : existing.adminBroadcasts,
    dailyReport24h:
      typeof input.dailyReport24h === 'boolean'
        ? input.dailyReport24h
        : existing.dailyReport24h,
    lang: input.lang === 'en' || input.lang === 'ar' ? input.lang : existing.lang,
    updatedAt: new Date().toISOString(),
  };
  schedulePushFlush();
  return { ok: true, found: true };
}

export function removePushSubscription(endpoint: string): boolean {
  loadStoresFromDisk();
  if (!endpoint) return false;
  const id = getSubscriptionId(endpoint);
  if (pushStore.subscriptions[id]) {
    delete pushStore.subscriptions[id];
    schedulePushFlush();
    return true;
  }
  return false;
}

export function getPushStats(): { totalSubscriptions: number; vapidPublicKey: string } {
  loadStoresFromDisk();
  return {
    totalSubscriptions: Object.keys(pushStore.subscriptions).length,
    vapidPublicKey: initVapidKeys().publicKey,
  };
}

interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  type: 'live' | 'broadcast' | 'daily_report' | 'system';
  channelSlug?: string;
  image?: string;
}

async function dispatchWebPush(
  subs: StoredPushSubscription[],
  buildPayload: (sub: StoredPushSubscription) => PushNotificationPayload
): Promise<{ sent: number; failed: number; removed: number }> {
  loadStoresFromDisk();
  initVapidKeys();
  if (subs.length === 0) return { sent: 0, failed: 0, removed: 0 };

  let sent = 0;
  let failed = 0;
  let removed = 0;
  const batchSize = 20;

  for (let i = 0; i < subs.length; i += batchSize) {
    const slice = subs.slice(i, i + batchSize);
    await Promise.all(
      slice.map(async (sub) => {
        try {
          const payload = buildPayload(sub);
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys,
            },
            JSON.stringify(payload),
            { TTL: 3600 }
          );
          sent += 1;
        } catch (err) {
          failed += 1;
          const statusCode =
            err && typeof err === 'object' && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            delete pushStore.subscriptions[sub.id];
            removed += 1;
          }
        }
      })
    );
  }

  if (removed > 0) schedulePushFlush();
  return { sent, failed, removed };
}

export async function sendTestPushToEndpoint(endpoint: string, lang: 'ar' | 'en' = 'ar') {
  loadStoresFromDisk();
  if (!isValidPushEndpointUrl(endpoint)) {
    return { ok: false, error: 'Invalid endpoint' };
  }
  const id = getSubscriptionId(endpoint);
  const sub = pushStore.subscriptions[id];
  if (!sub) {
    return { ok: false, error: 'Subscription not registered on server' };
  }
  const res = await dispatchWebPush([sub], () => ({
    title: lang === 'ar' ? 'تجربة إشعارات RESPECT LIVE' : 'RESPECT LIVE Push Test',
    body:
      lang === 'ar'
        ? 'تم الربط بنجاح! ستصلك تنبيهات البثوث حتى عند إغلاق المتصفح.'
        : 'Connected! You will receive live stream alerts even when the browser is closed.',
    url: '/?view=notifications',
    tag: 'rf-test-push',
    type: 'system',
  }));
  return { ok: res.sent > 0, ...res };
}

export async function dispatchBroadcastPush(title: string, body: string, broadcastId?: string) {
  loadStoresFromDisk();
  const cleanTitle = title.trim().slice(0, 120);
  const cleanBody = body.trim().slice(0, 400);
  if (cleanTitle && cleanBody) {
    const id = broadcastId && /^[a-zA-Z0-9_-]{3,80}$/.test(broadcastId) ? broadcastId : `bc_${Date.now()}`;
    recentBroadcasts.unshift({
      id,
      title: cleanTitle,
      body: cleanBody,
      createdAt: new Date().toISOString(),
    });
    if (recentBroadcasts.length > 20) recentBroadcasts.length = 20;
  }
  const subs = Object.values(pushStore.subscriptions).filter(
    (s) => s.mode !== 'off' && s.adminBroadcasts !== false
  );
  return dispatchWebPush(subs, () => ({
    title: cleanTitle.slice(0, 120),
    body: cleanBody.slice(0, 300),
    url: '/?view=notifications',
    tag: `rf-bc-${Date.now()}`,
    type: 'broadcast',
  }));
}

async function dispatchLiveTransitionPush(events: LiveTransitionEvent[]) {
  if (events.length === 0) return;
  loadStoresFromDisk();
  const allSubs = Object.values(pushStore.subscriptions).filter((s) => s.mode !== 'off');
  if (allSubs.length === 0) return;

  for (const ev of events.slice(0, 5)) {
    const slugLower = ev.slug.toLowerCase();
    const matchingSubs = allSubs.filter((s) => {
      if (s.mode === 'all') return true;
      if (s.mode === 'selected') return s.selectedSlugs.includes(slugLower);
      return false;
    });
    if (matchingSubs.length === 0) continue;

    await dispatchWebPush(matchingSubs, (sub) => ({
      title:
        sub.lang === 'en'
          ? `${ev.displayName} is LIVE on Kick!`
          : `${ev.displayName} بدأ البث المباشر الآن!`,
      body: ev.title || ev.category,
      url: `/?channel=${encodeURIComponent(ev.slug)}`,
      tag: `rf-live-${ev.slug}`,
      type: 'live',
      channelSlug: ev.slug,
    }));
  }
}

function pruneOldAnalytics(): void {
  if (analyticsStore.hourly.length > MAX_HOURLY_ENTRIES) {
    analyticsStore.hourly.splice(0, analyticsStore.hourly.length - MAX_HOURLY_ENTRIES);
  }
  const dayKeys = Object.keys(analyticsStore.daily).sort();
  if (dayKeys.length > MAX_DAILY_ENTRIES) {
    const toRemove = dayKeys.slice(0, dayKeys.length - MAX_DAILY_ENTRIES);
    for (const key of toRemove) {
      delete analyticsStore.daily[key];
    }
  }
}

export function onRosterSnapshotCollected(streams: KickStreamItem[]): void {
  loadStoresFromDisk();
  if (!Array.isArray(streams) || streams.length === 0) return;
  latestRosterRef = streams;

  const now = Date.now();
  const liveChannels = streams.filter((s) => s.isLive);
  const totalViewers = liveChannels.reduce((acc, s) => acc + (s.viewersCount || 0), 0);
  const topChannel = [...liveChannels].sort((a, b) => b.viewersCount - a.viewersCount)[0] || null;

  // 1. Live transition detection (Offline -> Live)
  const liveSlugsNow = new Set(liveChannels.map((s) => s.slug.toLowerCase()));
  const detectedEvents: LiveTransitionEvent[] = [];

  for (const ch of streams) {
    const slug = ch.slug.toLowerCase();
    const prevState = liveStateMap.get(slug);
    if (ch.isLive) {
      if (!liveBaselineReady) {
        liveStateMap.set(slug, { isLive: true, lastLiveAt: now, lastNotifiedAt: 0 });
      } else {
        const wasOffline = !prevState || !prevState.isLive;
        const cooldownElapsed = !prevState || now - prevState.lastNotifiedAt >= LIVE_RENOTIFY_COOLDOWN_MS;
        if (wasOffline && cooldownElapsed) {
          const ev: LiveTransitionEvent = {
            id: `live_${slug}_${now}`,
            slug: ch.slug,
            displayName: ch.displayName,
            title: ch.title || ch.category,
            category: ch.category,
            viewersCount: ch.viewersCount || 0,
            thumbnailUrl: ch.thumbnailUrl || ch.avatarUrl || '',
            detectedAt: new Date(now).toISOString(),
          };
          detectedEvents.push(ev);
          recentLiveEvents.unshift(ev);
          if (recentLiveEvents.length > 60) recentLiveEvents.length = 60;
          liveStateMap.set(slug, { isLive: true, lastLiveAt: now, lastNotifiedAt: now });
        } else {
          liveStateMap.set(slug, {
            isLive: true,
            lastLiveAt: now,
            lastNotifiedAt: prevState?.lastNotifiedAt || now,
          });
        }
      }
    } else {
      // Drop live flag immediately when offline so same-session restart fires fresh alerts
      liveStateMap.set(slug, {
        isLive: false,
        lastLiveAt: prevState?.lastLiveAt || 0,
        lastNotifiedAt: prevState?.lastNotifiedAt || 0,
      });
    }
  }

  // Also clear any previously known slug that disappeared completely from the array
  for (const [slug, st] of liveStateMap.entries()) {
    if (st.isLive && !liveSlugsNow.has(slug)) {
      liveStateMap.set(slug, {
        isLive: false,
        lastLiveAt: st.lastLiveAt,
        lastNotifiedAt: st.lastNotifiedAt,
      });
    }
  }
  liveBaselineReady = true;

  if (detectedEvents.length > 0) {
    void dispatchLiveTransitionPush(detectedEvents).catch(() => {});
  }

  // 2. Accumulate 24/7 Hourly & Daily Statistics
  const elapsedMinutesRaw =
    analyticsStore.lastSampleAt > 0 ? (now - analyticsStore.lastSampleAt) / 60_000 : 0.75;
  const elapsedMinutes = Math.min(5, Math.max(0.25, elapsedMinutesRaw));
  analyticsStore.lastSampleAt = now;

  const hourKey = getRiyadhHourKey(now);
  const dayKey = getRiyadhDateKey(now);
  const nowIso = new Date(now).toISOString();

  // Hourly bucket upsert
  let hourBucket = analyticsStore.hourly.find((h) => h.hourKey === hourKey);
  if (!hourBucket) {
    hourBucket = {
      hourKey,
      totalViewersSum: totalViewers,
      samplesCount: 1,
      avgViewers: totalViewers,
      peakViewers: totalViewers,
      activeChannelsMax: liveChannels.length,
      topChannelSlug: topChannel?.slug || '',
      topChannelName: topChannel?.displayName || '',
      topChannelViewers: topChannel?.viewersCount || 0,
      updatedAt: nowIso,
    };
    analyticsStore.hourly.push(hourBucket);
  } else {
    hourBucket.totalViewersSum += totalViewers;
    hourBucket.samplesCount += 1;
    hourBucket.avgViewers = Math.round(hourBucket.totalViewersSum / hourBucket.samplesCount);
    if (totalViewers >= hourBucket.peakViewers) {
      hourBucket.peakViewers = totalViewers;
      if (topChannel) {
        hourBucket.topChannelSlug = topChannel.slug;
        hourBucket.topChannelName = topChannel.displayName;
        hourBucket.topChannelViewers = topChannel.viewersCount;
      }
    }
    if (liveChannels.length > hourBucket.activeChannelsMax) {
      hourBucket.activeChannelsMax = liveChannels.length;
    }
    hourBucket.updatedAt = nowIso;
  }

  // Daily bucket upsert (retained 400 days)
  let dayBucket = analyticsStore.daily[dayKey];
  if (!dayBucket) {
    dayBucket = {
      dayKey,
      totalViewersSum: 0,
      samplesCount: 0,
      avgViewers: 0,
      peakViewers: 0,
      peakAt: nowIso,
      activeChannelsMax: 0,
      totalLiveMinutes: 0,
      streamers: {},
      updatedAt: nowIso,
    };
    analyticsStore.daily[dayKey] = dayBucket;
  }

  dayBucket.totalViewersSum += totalViewers;
  dayBucket.samplesCount += 1;
  dayBucket.avgViewers = Math.round(dayBucket.totalViewersSum / dayBucket.samplesCount);
  if (totalViewers >= dayBucket.peakViewers) {
    dayBucket.peakViewers = totalViewers;
    dayBucket.peakAt = nowIso;
  }
  if (liveChannels.length > dayBucket.activeChannelsMax) {
    dayBucket.activeChannelsMax = liveChannels.length;
  }
  dayBucket.totalLiveMinutes = Number(
    (dayBucket.totalLiveMinutes + liveChannels.length * elapsedMinutes).toFixed(2)
  );
  dayBucket.updatedAt = nowIso;

  for (const ch of liveChannels) {
    const slug = ch.slug.toLowerCase();
    const prevSt = dayBucket.streamers[slug];
    if (!prevSt) {
      if (Object.keys(dayBucket.streamers).length < 220) {
        dayBucket.streamers[slug] = {
          slug: ch.slug,
          displayName: ch.displayName,
          peakViewers: ch.viewersCount || 0,
          viewersSum: ch.viewersCount || 0,
          samples: 1,
          liveMinutes: Number(elapsedMinutes.toFixed(2)),
        };
      }
    } else {
      prevSt.displayName = ch.displayName || prevSt.displayName;
      if ((ch.viewersCount || 0) > prevSt.peakViewers) {
        prevSt.peakViewers = ch.viewersCount || 0;
      }
      prevSt.viewersSum += ch.viewersCount || 0;
      prevSt.samples += 1;
      prevSt.liveMinutes = Number((prevSt.liveMinutes + elapsedMinutes).toFixed(2));
    }
  }

  pruneOldAnalytics();
  scheduleAnalyticsFlush();
}

export function buildDaily24hReport(targetDate?: string, manualNonce?: string): Daily24hReportPayload {
  loadStoresFromDisk();
  const todayKey = getRiyadhDateKey();
  const dateKey =
    targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? targetDate : todayKey;

  // Use last 24 hourly buckets if querying today or recent 24h rolling window
  const recentHours =
    dateKey === todayKey
      ? analyticsStore.hourly.slice(-24)
      : analyticsStore.hourly.filter((h) => h.hourKey.startsWith(dateKey));

  const dayBucket = analyticsStore.daily[dateKey];
  const prevDateKey = getRiyadhDateKey(Date.now() - 24 * 3600_000);
  const prevDayBucket = dateKey === todayKey ? analyticsStore.daily[prevDateKey] : undefined;

  let peakViewers = dayBucket?.peakViewers || 0;
  let avgViewers = dayBucket?.avgViewers || 0;
  let activeChannelsPeak = dayBucket?.activeChannelsMax || 0;
  let totalLiveMinutes = dayBucket?.totalLiveMinutes || 0;
  let samplesCount = dayBucket?.samplesCount || 0;

  if (recentHours.length > 0) {
    const hourPeaks = recentHours.map((h) => h.peakViewers);
    const hourAvgs = recentHours.map((h) => h.avgViewers);
    const hourChannels = recentHours.map((h) => h.activeChannelsMax);
    peakViewers = Math.max(peakViewers, ...hourPeaks);
    avgViewers = Math.round(hourAvgs.reduce((a, b) => a + b, 0) / hourAvgs.length);
    activeChannelsPeak = Math.max(activeChannelsPeak, ...hourChannels);
    samplesCount = Math.max(
      samplesCount,
      recentHours.reduce((a, h) => a + h.samplesCount, 0)
    );
  }

  // Merge streamer stats from today + yesterday if rolling 24h window
  const mergedStreamers = new Map<
    string,
    { slug: string; displayName: string; peakViewers: number; liveMinutes: number }
  >();

  const absorbDay = (bucket: DailyStatBucket | undefined, weight: number) => {
    if (!bucket) return;
    for (const s of Object.values(bucket.streamers || {})) {
      const slug = s.slug.toLowerCase();
      const prev = mergedStreamers.get(slug);
      if (!prev) {
        mergedStreamers.set(slug, {
          slug: s.slug,
          displayName: s.displayName,
          peakViewers: s.peakViewers,
          liveMinutes: Math.round(s.liveMinutes * weight),
        });
      } else {
        prev.peakViewers = Math.max(prev.peakViewers, s.peakViewers);
        prev.liveMinutes += Math.round(s.liveMinutes * weight);
      }
    }
  };

  absorbDay(dayBucket, 1);
  if (dateKey === todayKey && prevDayBucket) {
    // Include proportional share of yesterday if early in the Riyadh day
    const elapsedFracToday = Math.min(1, getRiyadhMinutesOfDay() / 1440);
    const yesterdayWeight = Math.max(0, 1 - elapsedFracToday);
    if (yesterdayWeight > 0.05) {
      absorbDay(prevDayBucket, yesterdayWeight);
      totalLiveMinutes += Math.round(prevDayBucket.totalLiveMinutes * yesterdayWeight);
    }
  }

  // Always seed from live roster if server just booted with zero recorded buckets
  if (mergedStreamers.size === 0 && latestRosterRef.length > 0) {
    const liveNow = latestRosterRef.filter((s) => s.isLive);
    const sumViewers = liveNow.reduce((a, s) => a + (s.viewersCount || 0), 0);
    peakViewers = Math.max(peakViewers, sumViewers);
    avgViewers = Math.max(avgViewers, sumViewers);
    activeChannelsPeak = Math.max(activeChannelsPeak, liveNow.length);
    for (const ch of liveNow) {
      mergedStreamers.set(ch.slug.toLowerCase(), {
        slug: ch.slug,
        displayName: ch.displayName,
        peakViewers: ch.viewersCount || 0,
        liveMinutes: Math.max(1, Math.round(totalLiveMinutes / Math.max(1, liveNow.length))),
      });
    }
  }

  const topStreamers = Array.from(mergedStreamers.values())
    .sort((a, b) => {
      if (b.peakViewers !== a.peakViewers) return b.peakViewers - a.peakViewers;
      return b.liveMinutes - a.liveMinutes;
    })
    .slice(0, 3)
    .map((s) => ({
      slug: s.slug,
      displayName: s.displayName,
      peakViewers: s.peakViewers,
      liveMinutes: Math.round(s.liveMinutes),
      liveHours: Number((s.liveMinutes / 60).toFixed(1)),
    }));

  return {
    id: `daily_${dateKey}`,
    date: dateKey,
    generatedAt: new Date().toISOString(),
    peakViewers,
    avgViewers,
    totalLiveHours: Number((totalLiveMinutes / 60).toFixed(1)),
    activeChannelsPeak,
    uniqueStreamersLive: mergedStreamers.size,
    samplesCount: Math.max(1, samplesCount),
    topStreamers,
    ...(manualNonce ? { manualNonce } : {}),
  };
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderDailyReportSvg(report: Daily24hReportPayload, lang: 'ar' | 'en' = 'ar'): string {
  const isAr = lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const titleText = isAr
    ? 'تقرير RESPECT LIVE اليومي · آخر 24 ساعة'
    : 'RESPECT LIVE · 24H DAILY ANALYTICS';
  const subText = isAr
    ? `تاريخ التقرير: ${report.date} · القنوات النشطة: ${report.activeChannelsPeak}`
    : `Report Date: ${report.date} · Peak Live Channels: ${report.activeChannelsPeak}`;

  const kpis = [
    {
      label: isAr ? 'ذروة المشاهدات' : 'Peak Viewers',
      value: report.peakViewers.toLocaleString(),
      accent: '#C9A8FF',
    },
    {
      label: isAr ? 'متوسط المشاهدين' : 'Avg Viewers',
      value: report.avgViewers.toLocaleString(),
      accent: '#FFFFFF',
    },
    {
      label: isAr ? 'ساعات البث' : 'Broadcast Hours',
      value: `${report.totalLiveHours.toFixed(1)}h`,
      accent: '#2EE6A6',
    },
    {
      label: isAr ? 'أعلى قناة حضوراً' : 'Active Creators',
      value: String(report.uniqueStreamersLive),
      accent: '#F59E0B',
    },
  ];

  const topRows = [0, 1, 2].map((idx) => {
    const item = report.topStreamers[idx];
    const y = 392 + idx * 78;
    const rankColor = idx === 0 ? '#F59E0B' : idx === 1 ? '#C9A8FF' : '#2EE6A6';
    if (!item) {
      return `
        <rect x="64" y="${y}" width="1072" height="62" rx="16" fill="#171422" stroke="#7A00FF" stroke-opacity="0.25" />
        <text x="600" y="${y + 38}" text-anchor="middle" fill="#A999D0" font-size="18" font-family="Cairo, system-ui, sans-serif">${escapeXml(isAr ? 'بانتظار تسجيل بثوث إضافية' : 'Awaiting additional live data')}</text>
      `;
    }
    return `
      <rect x="64" y="${y}" width="1072" height="62" rx="16" fill="#171422" stroke="${rankColor}" stroke-opacity="0.45" />
      <rect x="84" y="${y + 13}" width="44" height="36" rx="10" fill="${rankColor}" fill-opacity="0.2" />
      <text x="106" y="${y + 38}" text-anchor="middle" fill="${rankColor}" font-size="18" font-weight="800" font-family="monospace">#${idx + 1}</text>
      <text x="150" y="${y + 39}" fill="#FFFFFF" font-size="22" font-weight="700" font-family="Cairo, system-ui, sans-serif">${escapeXml(item.displayName)}</text>
      <text x="860" y="${y + 38}" text-anchor="end" fill="#C9A8FF" font-size="18" font-weight="700" font-family="monospace">${escapeXml(item.peakViewers.toLocaleString())} ${escapeXml(isAr ? 'مشاهد' : 'peak')}</text>
      <text x="1110" y="${y + 38}" text-anchor="end" fill="#2EE6A6" font-size="18" font-weight="700" font-family="monospace">${escapeXml(item.liveHours.toFixed(1))}h</text>
    `;
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675" direction="${dir}">
  <defs>
    <linearGradient id="rfBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0D0D0F" />
      <stop offset="55%" stop-color="#190833" />
      <stop offset="100%" stop-color="#0D0D0F" />
    </linearGradient>
    <linearGradient id="rfBar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#7A00FF" />
      <stop offset="100%" stop-color="#C9A8FF" />
    </linearGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#rfBg)" />
  <rect x="28" y="28" width="1144" height="619" rx="28" fill="none" stroke="#C9A8FF" stroke-opacity="0.28" stroke-width="2" />
  <rect x="64" y="64" width="1072" height="5" rx="3" fill="url(#rfBar)" />

  <text x="64" y="122" fill="#FFFFFF" font-size="34" font-weight="900" font-family="Cairo, Orbitron, system-ui, sans-serif">${escapeXml(titleText)}</text>
  <text x="64" y="158" fill="#C9A8FF" font-size="18" font-weight="600" font-family="Cairo, system-ui, sans-serif">${escapeXml(subText)}</text>

  ${kpis
    .map((k, i) => {
      const x = 64 + i * 273;
      return `
    <rect x="${x}" y="192" width="253" height="122" rx="20" fill="#171422" stroke="#C9A8FF" stroke-opacity="0.22" />
    <text x="${x + 22}" y="232" fill="#BCA7E8" font-size="16" font-weight="700" font-family="Cairo, system-ui, sans-serif">${escapeXml(k.label)}</text>
    <text x="${x + 22}" y="284" fill="${k.accent}" font-size="34" font-weight="900" font-family="monospace">${escapeXml(k.value)}</text>
  `;
    })
    .join('')}

  <text x="64" y="366" fill="#FFFFFF" font-size="22" font-weight="800" font-family="Cairo, system-ui, sans-serif">${escapeXml(isAr ? 'أفضل 3 ستريمرز خلال آخر 24 ساعة' : 'Top 3 Streamers · Last 24 Hours')}</text>
  ${topRows.join('')}

  <text x="600" y="636" text-anchor="middle" fill="#8C7BAE" font-size="14" font-weight="700" font-family="monospace">RESPECT LIVE · RESPECT COMMUNITY ANALYTICS</text>
</svg>`;
}

export async function triggerDailyReportCheck(force = false, sendPush = true): Promise<{
  triggered: boolean;
  report: Daily24hReportPayload;
  pushResult?: { sent: number; failed: number; removed: number };
}> {
  loadStoresFromDisk();
  const todayKey = getRiyadhDateKey();
  const nowMinutes = getRiyadhMinutesOfDay();

  // Automated daily report fires once every 24h after 00:05 Riyadh time for yesterday,
  // or when explicitly forced by an admin.
  if (!force) {
    const yesterdayKey = getRiyadhDateKey(Date.now() - 24 * 3600_000);
    const hasYesterdayData = Boolean(analyticsStore.daily[yesterdayKey]);
    const targetKey = nowMinutes >= 5 && hasYesterdayData ? yesterdayKey : todayKey;
    if (analyticsStore.lastDailyReportDate === targetKey) {
      const existing = analyticsStore.latestDailyReport || buildDaily24hReport(targetKey);
      return { triggered: false, report: existing };
    }
    if (targetKey === todayKey && nowMinutes < 1430) {
      const existing = analyticsStore.latestDailyReport || buildDaily24hReport(todayKey);
      return { triggered: false, report: existing };
    }
    const report = buildDaily24hReport(targetKey);
    analyticsStore.lastDailyReportDate = targetKey;
    analyticsStore.latestDailyReport = report;
    scheduleAnalyticsFlush();

    let pushResult;
    if (sendPush) {
      const subs = Object.values(pushStore.subscriptions).filter(
        (s) => s.mode !== 'off' && s.dailyReport24h !== false
      );
      pushResult = await dispatchWebPush(subs, (sub) => {
        const topName = report.topStreamers[0]?.displayName || 'Respect';
        return {
          title:
            sub.lang === 'en'
              ? `RESPECT LIVE 24h Report (${report.date})`
              : `تقرير RESPECT LIVE اليومي (${report.date})`,
          body:
            sub.lang === 'en'
              ? `Peak ${report.peakViewers.toLocaleString()} viewers · ${report.totalLiveHours}h live · #1 ${topName}`
              : `الذروة ${report.peakViewers.toLocaleString()} مشاهد · ${report.totalLiveHours} ساعة بث · المتصدر ${topName}`,
          url: '/?view=notifications',
          tag: `rf-daily-${report.date}`,
          type: 'daily_report',
        };
      });
    }
    return { triggered: true, report, pushResult };
  }

  const nonce = String(Date.now());
  const report = buildDaily24hReport(todayKey, nonce);
  analyticsStore.lastDailyReportDate = todayKey;
  analyticsStore.latestDailyReport = report;
  scheduleAnalyticsFlush();

  let pushResult = { sent: 0, failed: 0, removed: 0 };
  if (sendPush) {
    const subs = Object.values(pushStore.subscriptions).filter(
      (s) => s.mode !== 'off' && s.dailyReport24h !== false
    );
    pushResult = await dispatchWebPush(subs, (sub) => {
      const topName = report.topStreamers[0]?.displayName || 'Respect';
      return {
        title:
          sub.lang === 'en'
            ? `RESPECT LIVE 24h Report (${report.date})`
            : `تقرير RESPECT LIVE اليومي (${report.date})`,
        body:
          sub.lang === 'en'
            ? `Peak ${report.peakViewers.toLocaleString()} viewers · ${report.totalLiveHours}h live · #1 ${topName}`
            : `الذروة ${report.peakViewers.toLocaleString()} مشاهد · ${report.totalLiveHours} ساعة بث · المتصدر ${topName}`,
        url: '/?view=notifications',
        tag: `rf-daily-${report.date}-${nonce}`,
        type: 'daily_report',
      };
    });
  }

  return { triggered: true, report, pushResult };
}

export function startDailyReportScheduler(): void {
  loadStoresFromDisk();
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    void triggerDailyReportCheck(false, true).catch(() => {});
  }, 5 * 60_000);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}

export function getNotificationFeedSnapshot() {
  loadStoresFromDisk();
  return {
    ok: true,
    liveEvents: recentLiveEvents.slice(0, 30),
    recentBroadcasts: recentBroadcasts.slice(0, 15),
    latestDailyReport: analyticsStore.latestDailyReport || buildDaily24hReport(),
    serverTime: new Date().toISOString(),
  };
}

export function getStatsHistory(options: {
  range?: string;
  from?: string;
  to?: string;
}) {
  loadStoresFromDisk();
  const range =
    options.range === 'today' ||
    options.range === '7d' ||
    options.range === 'month' ||
    options.range === 'year' ||
    options.range === 'custom'
      ? options.range
      : '7d';

  const todayKey = getRiyadhDateKey();
  let fromKey = todayKey;
  let toKey = todayKey;

  if (range === 'today') {
    fromKey = todayKey;
    toKey = todayKey;
  } else if (range === '7d') {
    fromKey = getRiyadhDateKey(Date.now() - 6 * 86_400_000);
  } else if (range === 'month') {
    fromKey = getRiyadhDateKey(Date.now() - 29 * 86_400_000);
  } else if (range === 'year') {
    fromKey = getRiyadhDateKey(Date.now() - 365 * 86_400_000);
  } else if (range === 'custom') {
    const validFrom =
      options.from && /^\d{4}-\d{2}-\d{2}$/.test(options.from) ? options.from : todayKey;
    const validTo =
      options.to && /^\d{4}-\d{2}-\d{2}$/.test(options.to) ? options.to : todayKey;
    fromKey = validFrom <= validTo ? validFrom : validTo;
    toKey = validFrom <= validTo ? validTo : validFrom;
  }

  // Hourly resolution for today, or daily resolution for multi-day ranges
  const dayDiff = Math.max(
    1,
    Math.round((new Date(toKey).getTime() - new Date(fromKey).getTime()) / 86_400_000) + 1
  );
  const useHourly = range === 'today' || (range === 'custom' && dayDiff <= 2);

  const series: Array<{
    key: string;
    label: string;
    dateLabel: string;
    avgViewers: number;
    peakViewers: number;
    activeChannels: number;
    liveHours: number;
    topChannelSlug: string;
    topChannelName: string;
  }> = [];

  if (useHourly) {
    const filtered = analyticsStore.hourly.filter((h) => {
      const d = h.hourKey.slice(0, 10);
      return d >= fromKey && d <= toKey;
    });
    for (const h of filtered) {
      series.push({
        key: h.hourKey,
        label: `${h.hourKey.slice(11, 13)}:00`,
        dateLabel: h.hourKey.slice(5, 10),
        avgViewers: h.avgViewers,
        peakViewers: h.peakViewers,
        activeChannels: h.activeChannelsMax,
        liveHours: Number(((h.activeChannelsMax * Math.min(60, h.samplesCount)) / 60).toFixed(1)),
        topChannelSlug: h.topChannelSlug,
        topChannelName: h.topChannelName || h.topChannelSlug,
      });
    }
  } else {
    const dayKeys = Object.keys(analyticsStore.daily)
      .filter((k) => k >= fromKey && k <= toKey)
      .sort();
    for (const dk of dayKeys) {
      const b = analyticsStore.daily[dk];
      const top = Object.values(b.streamers || {}).sort((x, y) => y.peakViewers - x.peakViewers)[0];
      series.push({
        key: dk,
        label: dk.slice(5, 10),
        dateLabel: dk,
        avgViewers: b.avgViewers,
        peakViewers: b.peakViewers,
        activeChannels: b.activeChannelsMax,
        liveHours: Number((b.totalLiveMinutes / 60).toFixed(1)),
        topChannelSlug: top?.slug || '',
        topChannelName: top?.displayName || top?.slug || '—',
      });
    }
  }

  // Merge top streamers & totals across the selected date range
  const matchingDays = Object.keys(analyticsStore.daily)
    .filter((k) => k >= fromKey && k <= toKey)
    .map((k) => analyticsStore.daily[k]);

  let peakViewers = 0;
  let viewersWeightedSum = 0;
  let samplesCount = 0;
  let totalLiveMinutes = 0;
  let activeChannelsPeak = 0;

  const streamerAcc = new Map<
    string,
    { slug: string; displayName: string; peakViewers: number; liveMinutes: number }
  >();

  for (const d of matchingDays) {
    if (d.peakViewers > peakViewers) peakViewers = d.peakViewers;
    if (d.activeChannelsMax > activeChannelsPeak) activeChannelsPeak = d.activeChannelsMax;
    viewersWeightedSum += d.totalViewersSum;
    samplesCount += d.samplesCount;
    totalLiveMinutes += d.totalLiveMinutes;
    for (const s of Object.values(d.streamers || {})) {
      const k = s.slug.toLowerCase();
      const prev = streamerAcc.get(k);
      if (!prev) {
        streamerAcc.set(k, {
          slug: s.slug,
          displayName: s.displayName,
          peakViewers: s.peakViewers,
          liveMinutes: s.liveMinutes,
        });
      } else {
        if (s.peakViewers > prev.peakViewers) prev.peakViewers = s.peakViewers;
        prev.liveMinutes += s.liveMinutes;
      }
    }
  }

  const avgViewers = samplesCount > 0 ? Math.round(viewersWeightedSum / samplesCount) : 0;
  const topStreamers = Array.from(streamerAcc.values())
    .sort((a, b) => {
      if (b.peakViewers !== a.peakViewers) return b.peakViewers - a.peakViewers;
      return b.liveMinutes - a.liveMinutes;
    })
    .slice(0, 15)
    .map((s) => ({
      slug: s.slug,
      displayName: s.displayName,
      peakViewers: s.peakViewers,
      liveMinutes: Math.round(s.liveMinutes),
      liveHours: Number((s.liveMinutes / 60).toFixed(1)),
    }));

  const availableDates = Object.keys(analyticsStore.daily).sort();

  return {
    ok: true,
    range,
    from: fromKey,
    to: toKey,
    availableRange: {
      earliestDate: availableDates[0] || todayKey,
      latestDate: availableDates[availableDates.length - 1] || todayKey,
      totalDaysTracked: availableDates.length,
    },
    summary: {
      peakViewers,
      avgViewers,
      totalLiveHours: Number((totalLiveMinutes / 60).toFixed(1)),
      activeChannelsPeak,
      activeDaysCount: matchingDays.length,
      samplesCount,
    },
    series,
    topStreamers,
  };
}
