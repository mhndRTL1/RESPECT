import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import type { KickStreamItem } from '../../src/types.ts';
import {
  adminCreateFirestoreDocIfAbsent,
  adminDeleteFirestoreDoc,
  adminGetFirestoreDoc,
  adminListFirestoreCollection,
  adminUpsertFirestoreDoc,
  hasFirestoreAdminCredentials,
} from './firestoreAdminRest.ts';

export type ServerNotificationMode = 'all' | 'selected' | 'off';

export type PushNotificationKind =
  | 'live'
  | 'community_post'
  | 'broadcast'
  | 'mention'
  | 'reply'
  | 'dm'
  | 'admin_request'
  | 'admin_feedback'
  | 'daily_report'
  | 'system';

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
  notifPosts?: boolean;
  notifMentions?: boolean;
  notifReplies?: boolean;
  notifDms?: boolean;
  notifAdminAlerts?: boolean;
  ownerUid?: string;
  ownerEmail?: string;
  ownerRole?: 'user' | 'moderator' | 'admin';
  ownerPermissions?: string[];
  vapidKeyHash?: string;
  lastDeliveryAt?: string;
  lastError?: string;
  lang: 'ar' | 'en';
  updatedAt: string;
}

export interface HourlyStreamerStat {
  slug: string;
  displayName: string;
  peakViewers: number;
  peakAt: string;
  viewersSum: number;
  samples: number;
  liveMinutes: number;
  category?: string;
  title?: string;
}

export interface HourlyStatBucket {
  hourKey: string;
  totalViewersSum: number;
  samplesCount: number;
  avgViewers: number;
  peakViewers: number;
  peakAt?: string;
  activeChannelsMax: number;
  topChannelSlug: string;
  topChannelName: string;
  topChannelViewers: number;
  streamers?: Record<string, HourlyStreamerStat>;
  updatedAt: string;
}

export interface DailyStreamerStat {
  slug: string;
  displayName: string;
  peakViewers: number;
  peakAt?: string;
  peakTitle?: string;
  lastCategory?: string;
  viewersSum: number;
  samples: number;
  liveMinutes: number;
  sessionsCount?: number;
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
  peakAt?: string;
  avgViewers: number;
  totalLiveHours: number;
  activeChannelsPeak: number;
  uniqueStreamersLive: number;
  samplesCount: number;
  topStreamers: Array<{
    slug: string;
    displayName: string;
    peakViewers: number;
    peakAt?: string;
    avgViewers?: number;
    liveMinutes: number;
    liveHours: number;
  }>;
  manualNonce?: string;
}

export interface LiveTransitionEvent {
  id: string;
  sessionKey?: string;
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
const LIVE_RENOTIFY_COOLDOWN_MS = 20 * 60_000; // 20 minutes anti-flap cooldown
const LIVE_OFFLINE_HYSTERESIS_MS = 8 * 60_000; // Must be offline 8m before re-notifying same session
const MIN_SAMPLE_INTERVAL_MS = 18_000; // 18 seconds deduplication guard
const MAX_REASONABLE_VIEWERS = 2_500_000;
const MANUAL_REPORT_DEBOUNCE_MS = 5_000;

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
  version: 2,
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
let vapidSource: 'env' | 'disk' | 'ephemeral' = 'ephemeral';
let vapidEnvWarningLogged = false;
let initialized = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let pushFlushTimer: ReturnType<typeof setTimeout> | null = null;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;

// Track per-channel live state persistently (mirrored to Firestore live_push_state)
let liveBaselineReady = false;
let liveStateHydratedFromFirestore = false;
let lastLiveStateHydrateAt = 0;
let lastManualReportAt = 0;
interface ChannelLivePushState {
  isLive: boolean;
  lastLiveAt: number;
  offlineSinceAt: number;
  lastNotifiedAt: number;
  lastSessionKey: string;
}
const liveStateMap = new Map<string, ChannelLivePushState>();
const recentLiveEvents: LiveTransitionEvent[] = [];
const dispatchedLockCache = new Set<string>();
export interface BroadcastFeedItem {
  id: string;
  title: string;
  body: string;
  url?: string;
  type?: 'broadcast' | 'live' | 'system';
  channelSlug?: string;
  createdAt: string;
}
const recentBroadcasts: BroadcastFeedItem[] = [];
let latestRosterRef: KickStreamItem[] = [];
let pendingLiveDispatchPromise: Promise<{ sent: number; failed: number; removed: number; eventsSent: number }> | null = null;
let lastFeedHydrateAt = 0;

function sanitizeViewerCount(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > MAX_REASONABLE_VIEWERS) return 0;
  return Math.round(num);
}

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

function parseRiyadhHourKeyToMs(hourKey: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})$/.exec(hourKey);
  if (!m) return 0;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), 0, 0) - 3 * 3600_000;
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

function sanitizeAndNormalizeAnalyticsStore(): void {
  const dedupHourly = new Map<string, HourlyStatBucket>();
  for (const h of analyticsStore.hourly) {
    if (!h || typeof h.hourKey !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}$/.test(h.hourKey)) continue;
    const samplesCount = Math.max(1, Math.round(Number(h.samplesCount) || 1));
    const totalViewersSum = Math.max(0, Math.round(Number(h.totalViewersSum) || 0));
    const weightedAvg = Math.round(totalViewersSum / samplesCount);
    const peakViewers = Math.max(weightedAvg, sanitizeViewerCount(h.peakViewers));
    const cleanStreamers: Record<string, HourlyStreamerStat> = {};
    if (h.streamers && typeof h.streamers === 'object') {
      for (const [slugKey, st] of Object.entries(h.streamers)) {
        if (!st || !st.slug) continue;
        const stSamples = Math.max(1, Math.round(Number(st.samples) || 1));
        const stSum = Math.max(0, Math.round(Number(st.viewersSum) || 0));
        cleanStreamers[slugKey.toLowerCase()] = {
          slug: st.slug,
          displayName: st.displayName || st.slug,
          peakViewers: Math.max(Math.round(stSum / stSamples), sanitizeViewerCount(st.peakViewers)),
          peakAt: st.peakAt || h.updatedAt || new Date().toISOString(),
          viewersSum: stSum,
          samples: stSamples,
          liveMinutes: Math.min(60, Math.max(0, Number(st.liveMinutes) || 0)),
          ...(st.category ? { category: st.category } : {}),
          ...(st.title ? { title: st.title } : {}),
        };
      }
    }
    dedupHourly.set(h.hourKey, {
      hourKey: h.hourKey,
      totalViewersSum,
      samplesCount,
      avgViewers: weightedAvg,
      peakViewers,
      peakAt: h.peakAt || h.updatedAt || new Date().toISOString(),
      activeChannelsMax: Math.max(0, Math.round(Number(h.activeChannelsMax) || 0)),
      topChannelSlug: h.topChannelSlug || '',
      topChannelName: h.topChannelName || '',
      topChannelViewers: sanitizeViewerCount(h.topChannelViewers),
      streamers: cleanStreamers,
      updatedAt: h.updatedAt || new Date().toISOString(),
    });
  }
  analyticsStore.hourly = Array.from(dedupHourly.values())
    .sort((a, b) => a.hourKey.localeCompare(b.hourKey))
    .slice(-MAX_HOURLY_ENTRIES);

  const cleanDaily: Record<string, DailyStatBucket> = {};
  for (const [dayKey, d] of Object.entries(analyticsStore.daily || {})) {
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) continue;
    const samplesCount = Math.max(1, Math.round(Number(d.samplesCount) || 1));
    const totalViewersSum = Math.max(0, Math.round(Number(d.totalViewersSum) || 0));
    const weightedAvg = Math.round(totalViewersSum / samplesCount);
    const activeMax = Math.max(0, Math.round(Number(d.activeChannelsMax) || 0));
    const cleanStreamers: Record<string, DailyStreamerStat> = {};
    for (const [slugKey, st] of Object.entries(d.streamers || {})) {
      if (!st || !st.slug) continue;
      const stSamples = Math.max(1, Math.round(Number(st.samples) || 1));
      const stSum = Math.max(0, Math.round(Number(st.viewersSum) || 0));
      cleanStreamers[slugKey.toLowerCase()] = {
        slug: st.slug,
        displayName: st.displayName || st.slug,
        peakViewers: Math.max(Math.round(stSum / stSamples), sanitizeViewerCount(st.peakViewers)),
        peakAt: st.peakAt || d.peakAt || d.updatedAt || new Date().toISOString(),
        ...(st.peakTitle ? { peakTitle: st.peakTitle } : {}),
        ...(st.lastCategory ? { lastCategory: st.lastCategory } : {}),
        viewersSum: stSum,
        samples: stSamples,
        liveMinutes: Math.min(1440, Math.max(0, Number(st.liveMinutes) || 0)),
        sessionsCount: Math.max(1, Math.round(Number(st.sessionsCount) || 1)),
      };
    }
    cleanDaily[dayKey] = {
      dayKey,
      totalViewersSum,
      samplesCount,
      avgViewers: weightedAvg,
      peakViewers: Math.max(weightedAvg, sanitizeViewerCount(d.peakViewers)),
      peakAt: d.peakAt || d.updatedAt || new Date().toISOString(),
      activeChannelsMax: activeMax,
      totalLiveMinutes: Math.min(Math.max(1, activeMax) * 1440, Math.max(0, Number(d.totalLiveMinutes) || 0)),
      streamers: cleanStreamers,
      updatedAt: d.updatedAt || new Date().toISOString(),
    };
  }
  analyticsStore.daily = cleanDaily;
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
          version: 2,
          hourly: Array.isArray(raw.hourly) ? raw.hourly.slice(-MAX_HOURLY_ENTRIES) : [],
          daily: raw.daily && typeof raw.daily === 'object' ? raw.daily : {},
          lastSampleAt: typeof raw.lastSampleAt === 'number' ? raw.lastSampleAt : 0,
          lastDailyReportDate:
            typeof raw.lastDailyReportDate === 'string' ? raw.lastDailyReportDate : '',
          latestDailyReport: raw.latestDailyReport ?? null,
        };
        sanitizeAndNormalizeAnalyticsStore();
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
    vapidSource = 'env';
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
          vapidSource = 'disk';
        }
      }
    } catch {
      // ignore and regenerate
    }
  }

  if (!vapidConfig) {
    if (!vapidEnvWarningLogged && process.env.NODE_ENV === 'production') {
      vapidEnvWarningLogged = true;
      console.warn(
        '[Push] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set in env. Configure them in Vercel to keep push subscriptions valid across cold starts.'
      );
    }
    const generated = webpush.generateVAPIDKeys();
    vapidConfig = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSubject,
    };
    vapidSource = 'ephemeral';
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
    vapidSource = 'ephemeral';
    webpush.setVapidDetails(vapidConfig.subject, vapidConfig.publicKey, vapidConfig.privateKey);
  }

  return vapidConfig;
}

export function getPublicVapidKey(): string {
  loadStoresFromDisk();
  return initVapidKeys().publicKey;
}

export function getVapidKeyHash(publicKey?: string): string {
  const key = publicKey || getPublicVapidKey();
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
}

export function getVapidPersistenceStatus(): {
  persistent: boolean;
  source: 'env' | 'disk' | 'ephemeral';
  publicKeyHash: string;
} {
  loadStoresFromDisk();
  const cfg = initVapidKeys();
  return {
    persistent: vapidSource === 'env',
    source: vapidSource,
    publicKeyHash: getVapidKeyHash(cfg.publicKey),
  };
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
  previousEndpoint?: string;
  keys: { p256dh: string; auth: string };
  mode?: ServerNotificationMode;
  selectedSlugs?: string[];
  adminBroadcasts?: boolean;
  dailyReport24h?: boolean;
  notifPosts?: boolean;
  notifMentions?: boolean;
  notifReplies?: boolean;
  notifDms?: boolean;
  notifAdminAlerts?: boolean;
  ownerUid?: string;
  ownerEmail?: string;
  ownerRole?: 'user' | 'moderator' | 'admin';
  ownerPermissions?: string[];
  lang?: 'ar' | 'en';
}): { ok: boolean; id?: string; vapidKeyHash?: string; persistentVapid?: boolean; error?: string } {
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
  // If browser rotated endpoint, immediately remove old dead endpoint so device never gets duplicate pushes
  if (
    input.previousEndpoint &&
    input.previousEndpoint !== input.endpoint &&
    isValidPushEndpointUrl(input.previousEndpoint)
  ) {
    const oldId = getSubscriptionId(input.previousEndpoint);
    if (oldId !== id) {
      delete pushStore.subscriptions[oldId];
      if (hasFirestoreAdminCredentials()) {
        void adminDeleteFirestoreDoc('push_subscriptions', oldId).catch(() => {});
      }
    }
  }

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
  const vapidStatus = getVapidPersistenceStatus();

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
    notifPosts:
      typeof input.notifPosts === 'boolean' ? input.notifPosts : existing?.notifPosts ?? true,
    notifMentions:
      typeof input.notifMentions === 'boolean' ? input.notifMentions : existing?.notifMentions ?? true,
    notifReplies:
      typeof input.notifReplies === 'boolean' ? input.notifReplies : existing?.notifReplies ?? true,
    notifDms: typeof input.notifDms === 'boolean' ? input.notifDms : existing?.notifDms ?? true,
    notifAdminAlerts:
      typeof input.notifAdminAlerts === 'boolean'
        ? input.notifAdminAlerts
        : existing?.notifAdminAlerts ?? true,
    ownerUid: input.ownerUid ? input.ownerUid.slice(0, 128) : existing?.ownerUid,
    ownerEmail: input.ownerEmail ? input.ownerEmail.slice(0, 160) : existing?.ownerEmail,
    ownerRole: input.ownerRole ? input.ownerRole : existing?.ownerRole,
    ownerPermissions:
      input.ownerPermissions !== undefined
        ? input.ownerPermissions.filter((p) => typeof p === 'string').slice(0, 32)
        : existing?.ownerPermissions,
    vapidKeyHash: vapidStatus.publicKeyHash,
    lastDeliveryAt: existing?.lastDeliveryAt,
    lastError: existing?.lastError,
    lang: input.lang === 'en' ? 'en' : existing?.lang || 'ar',
    updatedAt: new Date().toISOString(),
  };

  const saved = pushStore.subscriptions[id];
  schedulePushFlush();
  if (hasFirestoreAdminCredentials()) {
    void adminUpsertFirestoreDoc('push_subscriptions', id, { ...saved }).catch(() => {});
  }
  return {
    ok: true,
    id,
    vapidKeyHash: vapidStatus.publicKeyHash,
    persistentVapid: vapidStatus.persistent,
  };
}

export function updatePushPreferencesByEndpoint(input: {
  endpoint: string;
  mode?: ServerNotificationMode;
  selectedSlugs?: string[];
  adminBroadcasts?: boolean;
  dailyReport24h?: boolean;
  notifPosts?: boolean;
  notifMentions?: boolean;
  notifReplies?: boolean;
  notifDms?: boolean;
  notifAdminAlerts?: boolean;
  ownerUid?: string;
  ownerEmail?: string;
  ownerRole?: 'user' | 'moderator' | 'admin';
  ownerPermissions?: string[];
  lang?: 'ar' | 'en';
}): { ok: boolean; found: boolean; vapidKeyHash?: string; persistentVapid?: boolean } {
  loadStoresFromDisk();
  if (!isValidPushEndpointUrl(input.endpoint)) {
    return { ok: false, found: false };
  }
  const id = getSubscriptionId(input.endpoint);
  const existing = pushStore.subscriptions[id];
  if (!existing) {
    return { ok: true, found: false };
  }
  const vapidStatus = getVapidPersistenceStatus();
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
    notifPosts:
      typeof input.notifPosts === 'boolean' ? input.notifPosts : existing.notifPosts ?? true,
    notifMentions:
      typeof input.notifMentions === 'boolean' ? input.notifMentions : existing.notifMentions ?? true,
    notifReplies:
      typeof input.notifReplies === 'boolean' ? input.notifReplies : existing.notifReplies ?? true,
    notifDms: typeof input.notifDms === 'boolean' ? input.notifDms : existing.notifDms ?? true,
    notifAdminAlerts:
      typeof input.notifAdminAlerts === 'boolean'
        ? input.notifAdminAlerts
        : existing.notifAdminAlerts ?? true,
    ownerUid: input.ownerUid ? input.ownerUid.slice(0, 128) : existing.ownerUid,
    ownerEmail: input.ownerEmail ? input.ownerEmail.slice(0, 160) : existing.ownerEmail,
    ownerRole: input.ownerRole ? input.ownerRole : existing.ownerRole,
    ownerPermissions:
      input.ownerPermissions !== undefined
        ? input.ownerPermissions.filter((p) => typeof p === 'string').slice(0, 32)
        : existing.ownerPermissions,
    vapidKeyHash: existing.vapidKeyHash || vapidStatus.publicKeyHash,
    lang: input.lang === 'en' || input.lang === 'ar' ? input.lang : existing.lang,
    updatedAt: new Date().toISOString(),
  };
  const updated = pushStore.subscriptions[id];
  schedulePushFlush();
  if (hasFirestoreAdminCredentials()) {
    void adminUpsertFirestoreDoc('push_subscriptions', id, { ...updated }).catch(() => {});
  }
  return {
    ok: true,
    found: true,
    vapidKeyHash: vapidStatus.publicKeyHash,
    persistentVapid: vapidStatus.persistent,
  };
}

export function removePushSubscription(endpoint: string): boolean {
  loadStoresFromDisk();
  if (!endpoint) return false;
  const id = getSubscriptionId(endpoint);
  if (pushStore.subscriptions[id]) {
    delete pushStore.subscriptions[id];
    schedulePushFlush();
    if (hasFirestoreAdminCredentials()) {
      void adminDeleteFirestoreDoc('push_subscriptions', id).catch(() => {});
    }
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

export interface PushNotificationPayload {
  id?: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  type: PushNotificationKind;
  channelSlug?: string;
  image?: string;
  suppressWhenVisible?: boolean;
}

export function getSubscriptionsArray(): StoredPushSubscription[] {
  loadStoresFromDisk();
  return Object.values(pushStore.subscriptions);
}

export function getSubscriptionByEndpoint(endpoint: string): StoredPushSubscription | null {
  loadStoresFromDisk();
  if (!isValidPushEndpointUrl(endpoint)) return null;
  return pushStore.subscriptions[getSubscriptionId(endpoint)] || null;
}

export async function claimExternalNotificationLock(
  lockId: string,
  meta: { type: string; ref?: string }
): Promise<boolean> {
  return claimNotificationLock(lockId, meta);
}

export function recordLiveEventInFeed(ev: LiveTransitionEvent): void {
  if (!recentLiveEvents.some((e) => e.id === ev.id)) {
    recentLiveEvents.unshift(ev);
    if (recentLiveEvents.length > 60) recentLiveEvents.length = 60;
    void persistRecentLiveEvents();
  }
}

export function recordBroadcastInFeed(item: BroadcastFeedItem): void {
  if (!recentBroadcasts.some((b) => b.id === item.id)) {
    recentBroadcasts.unshift(item);
    if (recentBroadcasts.length > 20) recentBroadcasts.length = 20;
    void persistRecentBroadcasts();
  }
}

function sanitizeSafePushDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `lock_${Date.now()}`;
}

function sanitizePushTopic(tag: string): string {
  return crypto.createHash('sha256').update(tag || 'respect-zone').digest('base64url').slice(0, 32);
}

/**
 * Computes a deterministic session key matching the frontend so live alerts
 * never duplicate between client detection, server feed, and Web Push.
 */
function computeLiveSessionKey(ch: Pick<KickStreamItem, 'startedAt'>, nowMs: number): string {
  if (ch.startedAt) {
    const ms = Date.parse(ch.startedAt);
    if (Number.isFinite(ms) && ms > 0) {
      return `s${Math.floor(ms / 60_000)}`;
    }
  }
  return `b${Math.floor(nowMs / (30 * 60_000))}`;
}

/**
 * Claims an atomic cross-instance lock for a notification ID.
 * Returns true ONLY for the first caller globally across all serverless instances.
 */
async function claimNotificationLock(
  lockId: string,
  meta: { type: string; ref?: string }
): Promise<boolean> {
  const safeId = sanitizeSafePushDocId(lockId);
  if (dispatchedLockCache.has(safeId)) {
    return false;
  }

  if (hasFirestoreAdminCredentials()) {
    const result = await adminCreateFirestoreDocIfAbsent('notification_locks', safeId, {
      id: safeId,
      type: meta.type,
      ref: (meta.ref || '').slice(0, 120),
      createdAt: new Date().toISOString(),
    });
    if (result === 'exists') {
      dispatchedLockCache.add(safeId);
      return false;
    }
    if (result === 'created') {
      dispatchedLockCache.add(safeId);
      if (dispatchedLockCache.size > 1500) {
        const first = dispatchedLockCache.values().next().value;
        if (first) dispatchedLockCache.delete(first);
      }
      return true;
    }
  }

  // Fallback when admin credentials are unavailable: local process memory guard
  dispatchedLockCache.add(safeId);
  if (dispatchedLockCache.size > 1500) {
    const first = dispatchedLockCache.values().next().value;
    if (first) dispatchedLockCache.delete(first);
  }
  return true;
}

export async function hydrateLivePushStateFromFirestore(force = false): Promise<void> {
  if (!hasFirestoreAdminCredentials()) return;
  const now = Date.now();
  if (!force && liveStateHydratedFromFirestore && now - lastLiveStateHydrateAt < 45_000) {
    return;
  }
  lastLiveStateHydrateAt = now;
  try {
    const docs = await adminListFirestoreCollection('live_push_state', 300);
    for (const item of docs) {
      const slug = item.id.toLowerCase();
      const d = item.data;
      const incomingUpdated = Number(d.lastLiveAt || 0) || Number(d.offlineSinceAt || 0) || 0;
      const existing = liveStateMap.get(slug);
      if (!existing || incomingUpdated >= Math.max(existing.lastLiveAt, existing.offlineSinceAt)) {
        liveStateMap.set(slug, {
          isLive: Boolean(d.isLive),
          lastLiveAt: Number(d.lastLiveAt || 0),
          offlineSinceAt: Number(d.offlineSinceAt || 0),
          lastNotifiedAt: Number(d.lastNotifiedAt || 0),
          lastSessionKey: typeof d.lastSessionKey === 'string' ? d.lastSessionKey : '',
        });
      }
    }
    if (docs.length > 0) {
      liveBaselineReady = true;
    }
    liveStateHydratedFromFirestore = true;
  } catch {
    // Keep existing local state
  }
}

export async function hydrateNotificationMetaFromFirestore(force = false): Promise<void> {
  if (!hasFirestoreAdminCredentials()) return;
  const now = Date.now();
  if (!force && lastFeedHydrateAt > 0 && now - lastFeedHydrateAt < 45_000) {
    return;
  }
  lastFeedHydrateAt = now;
  try {
    const [dailyDoc, liveDoc, bcDoc] = await Promise.all([
      adminGetFirestoreDoc('notification_meta', 'daily_state'),
      adminGetFirestoreDoc('notification_meta', 'recent_live_events'),
      adminGetFirestoreDoc('notification_meta', 'recent_broadcasts'),
    ]);

    if (dailyDoc.exists && dailyDoc.data) {
      const remoteDate =
        typeof dailyDoc.data.lastDailyReportDate === 'string'
          ? dailyDoc.data.lastDailyReportDate
          : '';
      if (remoteDate && remoteDate > analyticsStore.lastDailyReportDate) {
        analyticsStore.lastDailyReportDate = remoteDate;
      }
      if (
        dailyDoc.data.latestDailyReportJson &&
        typeof dailyDoc.data.latestDailyReportJson === 'string'
      ) {
        try {
          const parsed = JSON.parse(dailyDoc.data.latestDailyReportJson) as Daily24hReportPayload;
          if (parsed?.date && (!analyticsStore.latestDailyReport || parsed.date >= analyticsStore.latestDailyReport.date)) {
            analyticsStore.latestDailyReport = parsed;
          }
        } catch {
          // ignore invalid JSON
        }
      }
    }

    if (liveDoc.exists && liveDoc.data && typeof liveDoc.data.itemsJson === 'string') {
      try {
        const items = JSON.parse(liveDoc.data.itemsJson) as LiveTransitionEvent[];
        if (Array.isArray(items)) {
          const merged = new Map<string, LiveTransitionEvent>();
          for (const ev of [...recentLiveEvents, ...items]) {
            if (ev && ev.id && !merged.has(ev.id)) merged.set(ev.id, ev);
          }
          const sorted = Array.from(merged.values())
            .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt))
            .slice(0, 60);
          recentLiveEvents.splice(0, recentLiveEvents.length, ...sorted);
        }
      } catch {
        // ignore invalid JSON
      }
    }

    if (bcDoc.exists && bcDoc.data && typeof bcDoc.data.itemsJson === 'string') {
      try {
        const items = JSON.parse(bcDoc.data.itemsJson) as BroadcastFeedItem[];
        if (Array.isArray(items)) {
          const merged = new Map<string, BroadcastFeedItem>();
          for (const bc of [...recentBroadcasts, ...items]) {
            if (bc && bc.id && !merged.has(bc.id)) merged.set(bc.id, bc);
          }
          const sorted = Array.from(merged.values())
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 20);
          recentBroadcasts.splice(0, recentBroadcasts.length, ...sorted);
        }
      } catch {
        // ignore invalid JSON
      }
    }
  } catch {
    // Non-blocking meta hydration
  }
}

async function persistRecentLiveEvents(): Promise<void> {
  if (!hasFirestoreAdminCredentials()) return;
  await adminUpsertFirestoreDoc('notification_meta', 'recent_live_events', {
    itemsJson: JSON.stringify(recentLiveEvents.slice(0, 40)),
    updatedAt: new Date().toISOString(),
  }).catch(() => {});
}

async function persistRecentBroadcasts(): Promise<void> {
  if (!hasFirestoreAdminCredentials()) return;
  await adminUpsertFirestoreDoc('notification_meta', 'recent_broadcasts', {
    itemsJson: JSON.stringify(recentBroadcasts.slice(0, 20)),
    updatedAt: new Date().toISOString(),
  }).catch(() => {});
}

export async function dispatchWebPush(
  subs: StoredPushSubscription[],
  buildPayload: (sub: StoredPushSubscription) => PushNotificationPayload
): Promise<{ sent: number; failed: number; removed: number; errors: string[] }> {
  loadStoresFromDisk();
  initVapidKeys();
  if (subs.length === 0) return { sent: 0, failed: 0, removed: 0, errors: [] };

  let sent = 0;
  let failed = 0;
  let removed = 0;
  const errors: string[] = [];
  const batchSize = 20;
  let dirty = false;

  for (let i = 0; i < subs.length; i += batchSize) {
    const slice = subs.slice(i, i + batchSize);
    await Promise.all(
      slice.map(async (sub) => {
        try {
          const payload = buildPayload(sub);
          const ttl =
            payload.type === 'live'
              ? 1800
              : payload.type === 'daily_report'
                ? 43_200
                : 21_600;
          const urgency: 'high' | 'normal' =
            payload.type === 'live' ||
            payload.type === 'broadcast' ||
            payload.type === 'dm' ||
            payload.type === 'mention' ||
            payload.type === 'reply' ||
            payload.type === 'admin_request' ||
            payload.type === 'admin_feedback'
              ? 'high'
              : 'normal';
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys,
            },
            JSON.stringify(payload),
            {
              TTL: ttl,
              urgency,
              topic: sanitizePushTopic(payload.tag),
            }
          );
          sent += 1;
          const nowIso = new Date().toISOString();
          if (pushStore.subscriptions[sub.id]) {
            pushStore.subscriptions[sub.id].lastDeliveryAt = nowIso;
            pushStore.subscriptions[sub.id].lastError = '';
            dirty = true;
            if (hasFirestoreAdminCredentials()) {
              void adminUpsertFirestoreDoc('push_subscriptions', sub.id, {
                ...pushStore.subscriptions[sub.id],
              }).catch(() => {});
            }
          }
        } catch (err) {
          failed += 1;
          const statusCode =
            err && typeof err === 'object' && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          const rawMsg =
            err instanceof Error
              ? err.message
              : statusCode
                ? `HTTP ${statusCode}`
                : 'Push send error';
          const shortErr = (statusCode ? `HTTP ${statusCode}: ` : '') + rawMsg.slice(0, 140);
          if (errors.length < 5 && !errors.includes(shortErr)) {
            errors.push(shortErr);
          }
          if (statusCode === 404 || statusCode === 410) {
            delete pushStore.subscriptions[sub.id];
            removed += 1;
            dirty = true;
            if (hasFirestoreAdminCredentials()) {
              void adminDeleteFirestoreDoc('push_subscriptions', sub.id).catch(() => {});
            }
          } else if (pushStore.subscriptions[sub.id]) {
            pushStore.subscriptions[sub.id].lastError = shortErr;
            dirty = true;
            if (hasFirestoreAdminCredentials()) {
              void adminUpsertFirestoreDoc('push_subscriptions', sub.id, {
                ...pushStore.subscriptions[sub.id],
              }).catch(() => {});
            }
          }
        }
      })
    );
  }

  if (removed > 0 || dirty) schedulePushFlush();
  return { sent, failed, removed, errors };
}

export async function sendTestPushToEndpoint(endpoint: string, lang: 'ar' | 'en' = 'ar') {
  loadStoresFromDisk();
  await hydratePushSubscriptionsFromFirestore(false);
  if (!isValidPushEndpointUrl(endpoint)) {
    return { ok: false, error: 'Invalid endpoint' };
  }
  const id = getSubscriptionId(endpoint);
  const sub = pushStore.subscriptions[id];
  if (!sub) {
    return { ok: false, error: 'Subscription not registered on server' };
  }
  const res = await dispatchWebPush([sub], () => ({
    id: `test_${Date.now()}`,
    title: lang === 'ar' ? 'تجربة إشعارات RESPECT ZONE' : 'RESPECT ZONE Push Test',
    body:
      lang === 'ar'
        ? 'تم الربط بنجاح! ستصلك تنبيهات البثوث والإعلانات والتقارير حتى عند إغلاق التطبيق.'
        : 'Connected! You will receive live stream, broadcast, and report alerts even when closed.',
    url: '/?view=notifications',
    tag: 'rf-test-push',
    type: 'system',
    suppressWhenVisible: false,
  }));
  return { ok: res.sent > 0, ...res };
}

export async function dispatchBroadcastPush(
  title: string,
  body: string,
  broadcastId?: string,
  options?: {
    url?: string;
    type?: 'broadcast' | 'live' | 'system';
    channelSlug?: string;
    image?: string;
    sessionKey?: string;
  }
): Promise<{ sent: number; failed: number; removed: number; deduplicated?: boolean; id?: string }> {
  loadStoresFromDisk();
  await hydratePushSubscriptionsFromFirestore(false);
  const cleanTitle = title.trim().slice(0, 120);
  const cleanBody = body.trim().slice(0, 400);
  if (!cleanTitle || !cleanBody) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const notifType = options?.type || 'broadcast';
  const cleanSlug =
    typeof options?.channelSlug === 'string'
      ? options.channelSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64)
      : '';
  const safeUrl =
    typeof options?.url === 'string' && options.url.startsWith('/') && !options.url.startsWith('//')
      ? options.url.slice(0, 260)
      : cleanSlug
        ? `/${encodeURIComponent(cleanSlug)}`
        : '/?view=notifications';
  const rawId =
    broadcastId && /^[a-zA-Z0-9_-]{3,100}$/.test(broadcastId)
      ? broadcastId
      : `bc_${crypto.createHash('sha256').update(`${notifType}|${cleanTitle}|${cleanBody.slice(0, 120)}`).digest('hex').slice(0, 20)}`;

  // Atomic cross-instance deduplication lock
  const lockKey = notifType === 'live' && cleanSlug && options?.sessionKey
    ? `live_${cleanSlug}_${options.sessionKey}`
    : `bc_${rawId}`;
  const acquired = await claimNotificationLock(lockKey, {
    type: notifType,
    ref: cleanSlug || rawId,
  });
  if (!acquired) {
    return { sent: 0, failed: 0, removed: 0, deduplicated: true, id: rawId };
  }

  const createdAt = new Date().toISOString();
  if (notifType !== 'live') {
    recentBroadcasts.unshift({
      id: rawId,
      title: cleanTitle,
      body: cleanBody,
      url: safeUrl,
      type: notifType,
      ...(cleanSlug ? { channelSlug: cleanSlug } : {}),
      createdAt,
    });
    if (recentBroadcasts.length > 20) recentBroadcasts.length = 20;
    await persistRecentBroadcasts();
  } else if (cleanSlug) {
    const ev: LiveTransitionEvent = {
      id: rawId,
      sessionKey: options?.sessionKey,
      slug: cleanSlug,
      displayName: cleanTitle.slice(0, 60),
      title: cleanBody.slice(0, 140),
      category: 'Live',
      viewersCount: 0,
      thumbnailUrl: options?.image || '',
      detectedAt: createdAt,
    };
    if (!recentLiveEvents.some((e) => e.id === ev.id)) {
      recentLiveEvents.unshift(ev);
      if (recentLiveEvents.length > 60) recentLiveEvents.length = 60;
      await persistRecentLiveEvents();
    }
  }

  const subs = Object.values(pushStore.subscriptions).filter((s) => {
    if (s.mode === 'off') return false;
    if (notifType === 'live' && cleanSlug) {
      if (s.mode === 'all') return true;
      if (s.mode === 'selected') return s.selectedSlugs.includes(cleanSlug);
      return false;
    }
    return s.adminBroadcasts !== false;
  });

  const tag =
    notifType === 'live' && cleanSlug && options?.sessionKey
      ? `rf-live-${cleanSlug}-${options.sessionKey}`
      : `rf-bc-${rawId}`;

  const result = await dispatchWebPush(subs, () => ({
    id: rawId,
    title: cleanTitle,
    body: cleanBody.slice(0, 300),
    url: safeUrl,
    tag,
    type: notifType,
    ...(cleanSlug ? { channelSlug: cleanSlug } : {}),
    ...(options?.image && options.image.startsWith('https://') ? { image: options.image } : {}),
    suppressWhenVisible: false,
  }));

  return { ...result, id: rawId };
}

async function dispatchLiveTransitionPush(
  events: LiveTransitionEvent[]
): Promise<{ sent: number; failed: number; removed: number; eventsSent: number }> {
  if (events.length === 0) return { sent: 0, failed: 0, removed: 0, eventsSent: 0 };
  loadStoresFromDisk();
  await hydratePushSubscriptionsFromFirestore(false);
  const allSubs = Object.values(pushStore.subscriptions).filter((s) => s.mode !== 'off');

  let totalSent = 0;
  let totalFailed = 0;
  let totalRemoved = 0;
  let eventsSent = 0;
  let feedChanged = false;

  for (const ev of events.slice(0, 8)) {
    const slugLower = ev.slug.toLowerCase();
    const sessionKey = ev.sessionKey || `b${Math.floor(Date.now() / (30 * 60_000))}`;
    const lockId = `live_${slugLower}_${sessionKey}`;
    const acquired = await claimNotificationLock(lockId, { type: 'live', ref: slugLower });
    if (!acquired) continue;

    if (!recentLiveEvents.some((e) => e.id === ev.id)) {
      recentLiveEvents.unshift(ev);
      if (recentLiveEvents.length > 60) recentLiveEvents.length = 60;
      feedChanged = true;
    }

    const matchingSubs = allSubs.filter((s) => {
      if (s.mode === 'all') return true;
      if (s.mode === 'selected') return s.selectedSlugs.includes(slugLower);
      return false;
    });
    if (matchingSubs.length === 0) continue;

    const r = await dispatchWebPush(matchingSubs, (sub) => ({
      id: ev.id,
      title:
        sub.lang === 'en'
          ? `${ev.displayName} is LIVE on Kick!`
          : `${ev.displayName} بدأ البث المباشر الآن!`,
      body: ev.title || ev.category,
      url: `/${encodeURIComponent(slugLower)}`,
      tag: `rf-live-${slugLower}-${sessionKey}`,
      type: 'live',
      channelSlug: ev.slug,
      ...(ev.thumbnailUrl && ev.thumbnailUrl.startsWith('https://')
        ? { image: ev.thumbnailUrl }
        : {}),
      suppressWhenVisible: false,
    }));
    totalSent += r.sent;
    totalFailed += r.failed;
    totalRemoved += r.removed;
    eventsSent += 1;
  }

  if (feedChanged) {
    await persistRecentLiveEvents();
  }

  return { sent: totalSent, failed: totalFailed, removed: totalRemoved, eventsSent };
}

export async function waitForPendingLivePushDispatch(): Promise<{
  sent: number;
  failed: number;
  removed: number;
  eventsSent: number;
}> {
  if (!pendingLiveDispatchPromise) {
    return { sent: 0, failed: 0, removed: 0, eventsSent: 0 };
  }
  try {
    return await pendingLiveDispatchPromise;
  } catch {
    return { sent: 0, failed: 0, removed: 0, eventsSent: 0 };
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

  // Deduplicate by slug keeping live preference & sanitized viewer counts
  const dedupMap = new Map<string, KickStreamItem>();
  for (const raw of streams) {
    if (!raw || !raw.slug) continue;
    const key = raw.slug.trim().toLowerCase();
    const existing = dedupMap.get(key);
    const sanitizedViewers = raw.isLive ? sanitizeViewerCount(raw.viewersCount) : 0;
    const normalized: KickStreamItem = {
      ...raw,
      viewersCount: sanitizedViewers,
    };
    if (!existing || (!existing.isLive && normalized.isLive) || (normalized.isLive && sanitizedViewers > existing.viewersCount)) {
      dedupMap.set(key, normalized);
    }
  }

  const dedupedStreams = Array.from(dedupMap.values());
  if (dedupedStreams.length === 0) return;
  latestRosterRef = dedupedStreams;

  const now = Date.now();
  const liveChannels = dedupedStreams.filter((s) => s.isLive);
  const totalViewers = liveChannels.reduce((acc, s) => acc + sanitizeViewerCount(s.viewersCount), 0);
  const topChannel = [...liveChannels].sort((a, b) => b.viewersCount - a.viewersCount)[0] || null;

  // 1. Live transition detection (Offline -> Live) with persistent Firestore hysteresis & session IDs
  const liveSlugsNow = new Set(liveChannels.map((s) => s.slug.toLowerCase()));
  const detectedEvents: LiveTransitionEvent[] = [];
  const newlyStartedSlugs = new Set<string>();
  const stateWrites: Array<{ slug: string; state: ChannelLivePushState }> = [];

  for (const ch of dedupedStreams) {
    const slug = ch.slug.toLowerCase();
    const prevState = liveStateMap.get(slug);
    if (ch.isLive) {
      const sessionKey = computeLiveSessionKey(ch, now);
      if (!liveBaselineReady && !liveStateHydratedFromFirestore) {
        const nextSt: ChannelLivePushState = {
          isLive: true,
          lastLiveAt: now,
          offlineSinceAt: 0,
          lastNotifiedAt: 0,
          lastSessionKey: sessionKey,
        };
        liveStateMap.set(slug, nextSt);
        stateWrites.push({ slug, state: nextSt });
      } else {
        const wasOfflineLongEnough =
          !prevState ||
          (!prevState.isLive &&
            (prevState.offlineSinceAt === 0 || now - prevState.offlineSinceAt >= LIVE_OFFLINE_HYSTERESIS_MS));
        const isBrandNewSession =
          Boolean(ch.startedAt) && Boolean(prevState?.lastSessionKey) && prevState!.lastSessionKey !== sessionKey;
        const wasOffline = !prevState || !prevState.isLive;
        if (wasOffline) newlyStartedSlugs.add(slug);

        const cooldownElapsed =
          !prevState || prevState.lastNotifiedAt === 0 || now - prevState.lastNotifiedAt >= LIVE_RENOTIFY_COOLDOWN_MS;
        const shouldNotify =
          ((wasOfflineLongEnough && cooldownElapsed) || (isBrandNewSession && cooldownElapsed)) &&
          prevState?.lastSessionKey !== sessionKey;

        if (shouldNotify) {
          const evId = `live_${slug}_${sessionKey}`;
          const ev: LiveTransitionEvent = {
            id: evId,
            sessionKey,
            slug: ch.slug,
            displayName: ch.displayName,
            title: ch.title || ch.category,
            category: ch.category,
            viewersCount: ch.viewersCount || 0,
            thumbnailUrl: ch.thumbnailUrl || ch.avatarUrl || '',
            detectedAt: new Date(now).toISOString(),
          };
          detectedEvents.push(ev);
          const nextSt: ChannelLivePushState = {
            isLive: true,
            lastLiveAt: now,
            offlineSinceAt: 0,
            lastNotifiedAt: now,
            lastSessionKey: sessionKey,
          };
          liveStateMap.set(slug, nextSt);
          stateWrites.push({ slug, state: nextSt });
        } else {
          const nextSt: ChannelLivePushState = {
            isLive: true,
            lastLiveAt: now,
            offlineSinceAt: 0,
            lastNotifiedAt: prevState?.lastNotifiedAt || 0,
            lastSessionKey: prevState?.lastSessionKey || sessionKey,
          };
          liveStateMap.set(slug, nextSt);
          if (!prevState || !prevState.isLive || now - prevState.lastLiveAt >= 5 * 60_000) {
            stateWrites.push({ slug, state: nextSt });
          }
        }
      }
    } else if (prevState?.isLive) {
      const nextSt: ChannelLivePushState = {
        isLive: false,
        lastLiveAt: prevState.lastLiveAt,
        offlineSinceAt: now,
        lastNotifiedAt: prevState.lastNotifiedAt,
        lastSessionKey: prevState.lastSessionKey,
      };
      liveStateMap.set(slug, nextSt);
      stateWrites.push({ slug, state: nextSt });
    } else if (!prevState) {
      liveStateMap.set(slug, {
        isLive: false,
        lastLiveAt: 0,
        offlineSinceAt: now,
        lastNotifiedAt: 0,
        lastSessionKey: '',
      });
    }
  }

  for (const [slug, st] of liveStateMap.entries()) {
    if (st.isLive && !liveSlugsNow.has(slug)) {
      const nextSt: ChannelLivePushState = {
        isLive: false,
        lastLiveAt: st.lastLiveAt,
        offlineSinceAt: now,
        lastNotifiedAt: st.lastNotifiedAt,
        lastSessionKey: st.lastSessionKey,
      };
      liveStateMap.set(slug, nextSt);
      stateWrites.push({ slug, state: nextSt });
    }
  }
  liveBaselineReady = true;

  if (stateWrites.length > 0 && hasFirestoreAdminCredentials()) {
    // Persist changed states in background (up to 30 per tick to keep Firestore quota tight)
    void Promise.all(
      stateWrites.slice(0, 30).map(({ slug, state }) =>
        adminUpsertFirestoreDoc('live_push_state', slug, {
          ...state,
          updatedAt: new Date(now).toISOString(),
        }).catch(() => {})
      )
    );
  }

  if (detectedEvents.length > 0) {
    pendingLiveDispatchPromise = dispatchLiveTransitionPush(detectedEvents).finally(() => {
      pendingLiveDispatchPromise = null;
    });
  }

  // Guard against double-counting rapid bursts (< 18s apart)
  if (analyticsStore.lastSampleAt > 0 && now - analyticsStore.lastSampleAt < MIN_SAMPLE_INTERVAL_MS) {
    return;
  }

  // 2. Accumulate 24/7 Hourly & Daily Statistics (platform + per-streamer)
  const rawDiffMin = analyticsStore.lastSampleAt > 0 ? (now - analyticsStore.lastSampleAt) / 60_000 : 0.75;
  // On cold restart after downtime (>10 min), credit only 1 polling cycle (0.75m) to avoid inflating hours
  const elapsedMinutes = rawDiffMin > 10 ? 0.75 : Math.min(2.5, Math.max(0.25, rawDiffMin));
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
      peakAt: nowIso,
      activeChannelsMax: liveChannels.length,
      topChannelSlug: topChannel?.slug || '',
      topChannelName: topChannel?.displayName || '',
      topChannelViewers: topChannel?.viewersCount || 0,
      streamers: {},
      updatedAt: nowIso,
    };
    analyticsStore.hourly.push(hourBucket);
  } else {
    hourBucket.totalViewersSum += totalViewers;
    hourBucket.samplesCount += 1;
    hourBucket.avgViewers = Math.round(hourBucket.totalViewersSum / hourBucket.samplesCount);
    if (totalViewers > hourBucket.peakViewers || !hourBucket.peakAt) {
      hourBucket.peakViewers = Math.max(totalViewers, hourBucket.peakViewers);
      hourBucket.peakAt = nowIso;
      if (topChannel) {
        hourBucket.topChannelSlug = topChannel.slug;
        hourBucket.topChannelName = topChannel.displayName;
        hourBucket.topChannelViewers = topChannel.viewersCount;
      }
    }
    if (liveChannels.length > hourBucket.activeChannelsMax) {
      hourBucket.activeChannelsMax = liveChannels.length;
    }
    if (!hourBucket.streamers) hourBucket.streamers = {};
    hourBucket.updatedAt = nowIso;
  }

  for (const ch of liveChannels) {
    const slug = ch.slug.toLowerCase();
    const v = sanitizeViewerCount(ch.viewersCount);
    const prevHourSt = hourBucket.streamers![slug];
    if (!prevHourSt) {
      hourBucket.streamers![slug] = {
        slug: ch.slug,
        displayName: ch.displayName,
        peakViewers: v,
        peakAt: nowIso,
        viewersSum: v,
        samples: 1,
        liveMinutes: Number(Math.min(60, elapsedMinutes).toFixed(2)),
        category: ch.category,
        title: ch.title?.slice(0, 140),
      };
    } else {
      prevHourSt.displayName = ch.displayName || prevHourSt.displayName;
      if (v > prevHourSt.peakViewers || !prevHourSt.peakAt) {
        prevHourSt.peakViewers = Math.max(v, prevHourSt.peakViewers);
        prevHourSt.peakAt = nowIso;
        if (ch.title) prevHourSt.title = ch.title.slice(0, 140);
      }
      if (ch.category) prevHourSt.category = ch.category;
      prevHourSt.viewersSum += v;
      prevHourSt.samples += 1;
      prevHourSt.liveMinutes = Number(Math.min(60, prevHourSt.liveMinutes + elapsedMinutes).toFixed(2));
    }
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
  if (totalViewers > dayBucket.peakViewers || !dayBucket.peakAt) {
    dayBucket.peakViewers = Math.max(totalViewers, dayBucket.peakViewers);
    dayBucket.peakAt = nowIso;
  }
  if (liveChannels.length > dayBucket.activeChannelsMax) {
    dayBucket.activeChannelsMax = liveChannels.length;
  }
  dayBucket.totalLiveMinutes = Number(
    Math.min(
      Math.max(1, dayBucket.activeChannelsMax) * 1440,
      dayBucket.totalLiveMinutes + liveChannels.length * elapsedMinutes
    ).toFixed(2)
  );
  dayBucket.updatedAt = nowIso;

  for (const ch of liveChannels) {
    const slug = ch.slug.toLowerCase();
    const v = sanitizeViewerCount(ch.viewersCount);
    const prevSt = dayBucket.streamers[slug];
    if (!prevSt) {
      if (Object.keys(dayBucket.streamers).length < 240) {
        dayBucket.streamers[slug] = {
          slug: ch.slug,
          displayName: ch.displayName,
          peakViewers: v,
          peakAt: nowIso,
          peakTitle: ch.title?.slice(0, 140),
          lastCategory: ch.category,
          viewersSum: v,
          samples: 1,
          liveMinutes: Number(Math.min(1440, elapsedMinutes).toFixed(2)),
          sessionsCount: 1,
        };
      }
    } else {
      prevSt.displayName = ch.displayName || prevSt.displayName;
      if (v > prevSt.peakViewers || !prevSt.peakAt) {
        prevSt.peakViewers = Math.max(v, prevSt.peakViewers);
        prevSt.peakAt = nowIso;
        if (ch.title) prevSt.peakTitle = ch.title.slice(0, 140);
      }
      if (ch.category) prevSt.lastCategory = ch.category;
      prevSt.viewersSum += v;
      prevSt.samples += 1;
      prevSt.liveMinutes = Number(Math.min(1440, prevSt.liveMinutes + elapsedMinutes).toFixed(2));
      prevSt.sessionsCount = (prevSt.sessionsCount || 1) + (newlyStartedSlugs.has(slug) ? 1 : 0);
    }
  }

  pruneOldAnalytics();
  scheduleAnalyticsFlush();
}

function resolveDateRangeWindow(options: {
  range?: string;
  from?: string;
  to?: string;
}): {
  range: 'today' | '7d' | 'month' | 'year' | 'custom';
  fromKey: string;
  toKey: string;
  useHourly: boolean;
  todayKey: string;
} {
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

  const dayDiff = Math.max(
    1,
    Math.round((new Date(toKey).getTime() - new Date(fromKey).getTime()) / 86_400_000) + 1
  );
  const useHourly = range === 'today' || (range === 'custom' && dayDiff <= 2);

  return { range, fromKey, toKey, useHourly, todayKey };
}

/**
 * Pure single-calendar-day summary (never blends yesterday's peak into today).
 * Used for Firestore daily_stats synchronization and daily archive consistency.
 */
export function buildCalendarDayReport(targetDate?: string): Daily24hReportPayload {
  loadStoresFromDisk();
  const todayKey = getRiyadhDateKey();
  const dateKey =
    targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? targetDate : todayKey;

  const dayBucket = analyticsStore.daily[dateKey];
  const dayHours = analyticsStore.hourly.filter((h) => h.hourKey.startsWith(dateKey));

  let peakViewers = dayBucket?.peakViewers || 0;
  let peakAt = dayBucket?.peakAt || '';
  let totalViewersSum = dayBucket?.totalViewersSum || 0;
  let samplesCount = dayBucket?.samplesCount || 0;
  let activeChannelsPeak = dayBucket?.activeChannelsMax || 0;
  let totalLiveMinutes = dayBucket?.totalLiveMinutes || 0;

  if (samplesCount === 0 && dayHours.length > 0) {
    for (const h of dayHours) {
      totalViewersSum += h.totalViewersSum;
      samplesCount += h.samplesCount;
      if (h.peakViewers > peakViewers) {
        peakViewers = h.peakViewers;
        peakAt = h.peakAt || h.updatedAt;
      }
      if (h.activeChannelsMax > activeChannelsPeak) activeChannelsPeak = h.activeChannelsMax;
    }
  }

  const avgViewers = samplesCount > 0 ? Math.round(totalViewersSum / samplesCount) : 0;

  const mergedStreamers = new Map<
    string,
    { slug: string; displayName: string; peakViewers: number; peakAt?: string; viewersSum: number; samples: number; liveMinutes: number }
  >();

  if (dayBucket) {
    for (const s of Object.values(dayBucket.streamers || {})) {
      mergedStreamers.set(s.slug.toLowerCase(), {
        slug: s.slug,
        displayName: s.displayName,
        peakViewers: s.peakViewers,
        peakAt: s.peakAt,
        viewersSum: s.viewersSum,
        samples: s.samples,
        liveMinutes: s.liveMinutes,
      });
    }
  }

  if (mergedStreamers.size === 0 && dateKey === todayKey && latestRosterRef.length > 0) {
    const liveNow = latestRosterRef.filter((s) => s.isLive);
    const sumViewers = liveNow.reduce((a, s) => a + sanitizeViewerCount(s.viewersCount), 0);
    const nowIso = new Date().toISOString();
    peakViewers = Math.max(peakViewers, sumViewers);
    if (!peakAt) peakAt = nowIso;
    activeChannelsPeak = Math.max(activeChannelsPeak, liveNow.length);
    for (const ch of liveNow) {
      const v = sanitizeViewerCount(ch.viewersCount);
      mergedStreamers.set(ch.slug.toLowerCase(), {
        slug: ch.slug,
        displayName: ch.displayName,
        peakViewers: v,
        peakAt: nowIso,
        viewersSum: v,
        samples: 1,
        liveMinutes: 1,
      });
    }
    return {
      id: `daily_${dateKey}`,
      date: dateKey,
      generatedAt: nowIso,
      peakViewers,
      peakAt,
      avgViewers: avgViewers || sumViewers,
      totalLiveHours: Number((totalLiveMinutes / 60).toFixed(1)),
      activeChannelsPeak,
      uniqueStreamersLive: mergedStreamers.size,
      samplesCount: Math.max(1, samplesCount),
      topStreamers: Array.from(mergedStreamers.values())
        .sort((a, b) => b.peakViewers - a.peakViewers)
        .slice(0, 5)
        .map((s) => ({
          slug: s.slug,
          displayName: s.displayName,
          peakViewers: s.peakViewers,
          peakAt: s.peakAt,
          avgViewers: s.samples > 0 ? Math.round(s.viewersSum / s.samples) : s.peakViewers,
          liveMinutes: Math.round(s.liveMinutes),
          liveHours: Number((s.liveMinutes / 60).toFixed(1)),
        })),
    };
  }

  const topStreamers = Array.from(mergedStreamers.values())
    .sort((a, b) => {
      if (b.peakViewers !== a.peakViewers) return b.peakViewers - a.peakViewers;
      return b.liveMinutes - a.liveMinutes;
    })
    .slice(0, 5)
    .map((s) => ({
      slug: s.slug,
      displayName: s.displayName,
      peakViewers: s.peakViewers,
      peakAt: s.peakAt,
      avgViewers: s.samples > 0 ? Math.round(s.viewersSum / s.samples) : s.peakViewers,
      liveMinutes: Math.round(s.liveMinutes),
      liveHours: Number((s.liveMinutes / 60).toFixed(1)),
    }));

  return {
    id: `daily_${dateKey}`,
    date: dateKey,
    generatedAt: new Date().toISOString(),
    peakViewers,
    peakAt: peakAt || dayBucket?.updatedAt || new Date().toISOString(),
    avgViewers,
    totalLiveHours: Number((totalLiveMinutes / 60).toFixed(1)),
    activeChannelsPeak,
    uniqueStreamersLive: mergedStreamers.size,
    samplesCount: Math.max(1, samplesCount),
    topStreamers,
  };
}

export function buildDaily24hReport(targetDate?: string, manualNonce?: string): Daily24hReportPayload {
  loadStoresFromDisk();
  const todayKey = getRiyadhDateKey();
  const dateKey =
    targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? targetDate : todayKey;

  if (dateKey !== todayKey) {
    const cal = buildCalendarDayReport(dateKey);
    return { ...cal, ...(manualNonce ? { manualNonce } : {}) };
  }

  const now = Date.now();
  const cutoff24h = now - 24 * 3600_000;
  const recentHours = analyticsStore.hourly.filter((h) => {
    const ms = parseRiyadhHourKeyToMs(h.hourKey);
    return ms >= cutoff24h - 3599_000 && ms <= now + 3600_000;
  });

  if (recentHours.length === 0) {
    const cal = buildCalendarDayReport(todayKey);
    return { ...cal, ...(manualNonce ? { manualNonce } : {}) };
  }

  let peakViewers = 0;
  let peakAt = '';
  let totalViewersSum = 0;
  let samplesCount = 0;
  let activeChannelsPeak = 0;
  let totalLiveMinutes = 0;

  const mergedStreamers = new Map<
    string,
    { slug: string; displayName: string; peakViewers: number; peakAt?: string; viewersSum: number; samples: number; liveMinutes: number }
  >();

  for (const h of recentHours) {
    totalViewersSum += h.totalViewersSum;
    samplesCount += h.samplesCount;
    if (h.peakViewers > peakViewers) {
      peakViewers = h.peakViewers;
      peakAt = h.peakAt || h.updatedAt;
    }
    if (h.activeChannelsMax > activeChannelsPeak) {
      activeChannelsPeak = h.activeChannelsMax;
    }

    const stEntries = Object.values(h.streamers || {});
    if (stEntries.length > 0) {
      for (const s of stEntries) {
        totalLiveMinutes += s.liveMinutes;
        const key = s.slug.toLowerCase();
        const prev = mergedStreamers.get(key);
        if (!prev) {
          mergedStreamers.set(key, {
            slug: s.slug,
            displayName: s.displayName,
            peakViewers: s.peakViewers,
            peakAt: s.peakAt,
            viewersSum: s.viewersSum,
            samples: s.samples,
            liveMinutes: s.liveMinutes,
          });
        } else {
          if (s.peakViewers > prev.peakViewers) {
            prev.peakViewers = s.peakViewers;
            prev.peakAt = s.peakAt;
          }
          prev.viewersSum += s.viewersSum;
          prev.samples += s.samples;
          prev.liveMinutes += s.liveMinutes;
        }
      }
    }
  }

  // Fallback for legacy pre-v2 hourly buckets that did not record per-hour streamer maps
  if (mergedStreamers.size === 0) {
    const cal = buildCalendarDayReport(todayKey);
    return {
      ...cal,
      peakViewers: Math.max(peakViewers, cal.peakViewers),
      avgViewers: samplesCount > 0 ? Math.round(totalViewersSum / samplesCount) : cal.avgViewers,
      activeChannelsPeak: Math.max(activeChannelsPeak, cal.activeChannelsPeak),
      samplesCount: Math.max(1, samplesCount, cal.samplesCount),
      ...(manualNonce ? { manualNonce } : {}),
    };
  }

  const avgViewers = samplesCount > 0 ? Math.round(totalViewersSum / samplesCount) : 0;
  const topStreamers = Array.from(mergedStreamers.values())
    .sort((a, b) => {
      if (b.peakViewers !== a.peakViewers) return b.peakViewers - a.peakViewers;
      return b.liveMinutes - a.liveMinutes;
    })
    .slice(0, 5)
    .map((s) => ({
      slug: s.slug,
      displayName: s.displayName,
      peakViewers: s.peakViewers,
      peakAt: s.peakAt,
      avgViewers: s.samples > 0 ? Math.round(s.viewersSum / s.samples) : s.peakViewers,
      liveMinutes: Math.round(s.liveMinutes),
      liveHours: Number((s.liveMinutes / 60).toFixed(1)),
    }));

  return {
    id: `daily_${dateKey}`,
    date: dateKey,
    generatedAt: new Date().toISOString(),
    peakViewers,
    peakAt: peakAt || new Date().toISOString(),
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
    ? 'تقرير RESPECT ZONE اليومي · آخر 24 ساعة'
    : 'RESPECT ZONE · 24H DAILY ANALYTICS';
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

  const titleAnchor = isAr ? 1052 : 148;
  const titleAlign = isAr ? 'end' : 'start';
  const logoX = isAr ? 1068 : 64;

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
    <radialGradient id="rfGlow" cx="50%" cy="18%" r="48%">
      <stop offset="0%" stop-color="#7A00FF" stop-opacity="0.32" />
      <stop offset="100%" stop-color="#7A00FF" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1200" height="675" fill="url(#rfBg)" />
  <rect width="1200" height="675" fill="url(#rfGlow)" />
  <rect x="28" y="28" width="1144" height="619" rx="28" fill="none" stroke="#C9A8FF" stroke-opacity="0.28" stroke-width="2" />
  <rect x="64" y="60" width="1072" height="5" rx="3" fill="url(#rfBar)" />

  <image href="/respect-hex-logo.png" x="${logoX}" y="84" width="68" height="68" preserveAspectRatio="xMidYMid meet" />
  <text x="${titleAnchor}" y="114" text-anchor="${titleAlign}" fill="#FFFFFF" font-size="32" font-weight="900" font-family="Cairo, Orbitron, system-ui, sans-serif">${escapeXml(titleText)}</text>
  <text x="${titleAnchor}" y="148" text-anchor="${titleAlign}" fill="#C9A8FF" font-size="18" font-weight="600" font-family="Cairo, system-ui, sans-serif">${escapeXml(subText)}</text>

  ${kpis
    .map((k, i) => {
      const x = 64 + i * 273;
      const kx = isAr ? x + 231 : x + 22;
      return `
    <rect x="${x}" y="192" width="253" height="122" rx="20" fill="#171422" stroke="#C9A8FF" stroke-opacity="0.22" />
    <text x="${kx}" y="232" text-anchor="${titleAlign}" fill="#BCA7E8" font-size="16" font-weight="700" font-family="Cairo, system-ui, sans-serif">${escapeXml(k.label)}</text>
    <text x="${kx}" y="284" text-anchor="${titleAlign}" direction="ltr" fill="${k.accent}" font-size="34" font-weight="900" font-family="monospace">${escapeXml(k.value)}</text>
  `;
    })
    .join('')}

  <text x="${isAr ? 1136 : 64}" y="366" text-anchor="${titleAlign}" fill="#FFFFFF" font-size="22" font-weight="800" font-family="Cairo, system-ui, sans-serif">${escapeXml(isAr ? 'أفضل 3 ستريمرز خلال آخر 24 ساعة' : 'Top 3 Streamers · Last 24 Hours')}</text>
  ${topRows.join('')}

  <text x="600" y="636" text-anchor="middle" fill="#8C7BAE" font-size="14" font-weight="700" font-family="monospace">RESPECT ZONE · RESPECT ZONE ANALYTICS</text>
</svg>`;
}

export async function triggerDailyReportCheck(force = false, sendPush = true): Promise<{
  triggered: boolean;
  deduplicated?: boolean;
  report: Daily24hReportPayload;
  pushResult?: { sent: number; failed: number; removed: number };
}> {
  loadStoresFromDisk();
  await hydrateNotificationMetaFromFirestore(false);
  const todayKey = getRiyadhDateKey();
  const nowMinutes = getRiyadhMinutesOfDay();

  if (!force) {
    const yesterdayKey = getRiyadhDateKey(Date.now() - 24 * 3600_000);
    const hasYesterdayData = Boolean(analyticsStore.daily[yesterdayKey]);
    const targetKey = nowMinutes >= 5 && hasYesterdayData ? yesterdayKey : todayKey;
    if (analyticsStore.lastDailyReportDate === targetKey) {
      const existing = analyticsStore.latestDailyReport || buildDaily24hReport(targetKey);
      return { triggered: false, deduplicated: true, report: existing };
    }
    if (targetKey === todayKey && nowMinutes < 1430) {
      const existing = analyticsStore.latestDailyReport || buildDaily24hReport(todayKey);
      return { triggered: false, report: existing };
    }

    // Atomic distributed lock: guarantees daily report NEVER duplicates across serverless instances!
    const acquired = await claimNotificationLock(`daily_${targetKey}`, {
      type: 'daily_report',
      ref: targetKey,
    });
    if (!acquired) {
      analyticsStore.lastDailyReportDate = targetKey;
      const existing = analyticsStore.latestDailyReport || buildDaily24hReport(targetKey);
      return { triggered: false, deduplicated: true, report: existing };
    }

    const report = buildDaily24hReport(targetKey);
    analyticsStore.lastDailyReportDate = targetKey;
    analyticsStore.latestDailyReport = report;
    scheduleAnalyticsFlush();

    if (hasFirestoreAdminCredentials()) {
      await adminUpsertFirestoreDoc('notification_meta', 'daily_state', {
        lastDailyReportDate: targetKey,
        latestDailyReportJson: JSON.stringify(report),
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }

    let pushResult;
    if (sendPush) {
      await hydratePushSubscriptionsFromFirestore(false);
      const subs = Object.values(pushStore.subscriptions).filter(
        (s) => s.mode !== 'off' && s.dailyReport24h !== false
      );
      pushResult = await dispatchWebPush(subs, (sub) => {
        const topName = report.topStreamers[0]?.displayName || 'Respect';
        return {
          id: `daily_${report.date}`,
          title:
            sub.lang === 'en'
              ? `RESPECT ZONE 24h Report (${report.date})`
              : `تقرير RESPECT ZONE اليومي (${report.date})`,
          body:
            sub.lang === 'en'
              ? `Peak ${report.peakViewers.toLocaleString()} viewers · ${report.totalLiveHours}h live · #1 ${topName}`
              : `الذروة ${report.peakViewers.toLocaleString()} مشاهد · ${report.totalLiveHours} ساعة بث · المتصدر ${topName}`,
          url: '/?view=notifications',
          tag: `rf-daily-${report.date}`,
          type: 'daily_report',
          suppressWhenVisible: false,
        };
      });
    }
    return { triggered: true, report, pushResult };
  }

  // Prevent accidental double-click spam on manual test button (5s debounce)
  const now = Date.now();
  if (now - lastManualReportAt < MANUAL_REPORT_DEBOUNCE_MS) {
    const existing = analyticsStore.latestDailyReport || buildDaily24hReport(todayKey);
    return { triggered: false, deduplicated: true, report: existing };
  }
  lastManualReportAt = now;

  const nonce = String(now);
  const report = buildDaily24hReport(todayKey, nonce);
  analyticsStore.lastDailyReportDate = todayKey;
  analyticsStore.latestDailyReport = report;
  scheduleAnalyticsFlush();

  let pushResult = { sent: 0, failed: 0, removed: 0 };
  if (sendPush) {
    await hydratePushSubscriptionsFromFirestore(false);
    const subs = Object.values(pushStore.subscriptions).filter(
      (s) => s.mode !== 'off' && s.dailyReport24h !== false
    );
    pushResult = await dispatchWebPush(subs, (sub) => {
      const topName = report.topStreamers[0]?.displayName || 'Respect';
      return {
        id: `daily_${report.date}_${nonce}`,
        title:
          sub.lang === 'en'
            ? `RESPECT ZONE 24h Report (${report.date})`
            : `تقرير RESPECT ZONE اليومي (${report.date})`,
        body:
          sub.lang === 'en'
            ? `Peak ${report.peakViewers.toLocaleString()} viewers · ${report.totalLiveHours}h live · #1 ${topName}`
            : `الذروة ${report.peakViewers.toLocaleString()} مشاهد · ${report.totalLiveHours} ساعة بث · المتصدر ${topName}`,
        url: '/?view=notifications',
        tag: `rf-daily-${report.date}-${nonce}`,
        type: 'daily_report',
        suppressWhenVisible: false,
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

export async function getNotificationFeedSnapshot() {
  loadStoresFromDisk();
  await hydrateNotificationMetaFromFirestore(false);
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
  const { range, fromKey, toKey, useHourly, todayKey } = resolveDateRangeWindow(options);

  const series: Array<{
    key: string;
    label: string;
    dateLabel: string;
    avgViewers: number;
    peakViewers: number;
    peakAt: string;
    activeChannels: number;
    liveHours: number;
    samplesCount: number;
    topChannelSlug: string;
    topChannelName: string;
  }> = [];

  let peakViewers = 0;
  let peakAt = '';
  let peakHourKey = '';
  let viewersWeightedSum = 0;
  let samplesCount = 0;
  let totalLiveMinutes = 0;
  let activeChannelsPeak = 0;

  const streamerAcc = new Map<
    string,
    { slug: string; displayName: string; peakViewers: number; peakAt: string; viewersSum: number; samples: number; liveMinutes: number }
  >();

  if (useHourly) {
    const filtered = analyticsStore.hourly
      .filter((h) => {
        const d = h.hourKey.slice(0, 10);
        return d >= fromKey && d <= toKey;
      })
      .sort((a, b) => a.hourKey.localeCompare(b.hourKey));

    for (const h of filtered) {
      const stList = Object.values(h.streamers || {});
      const hourLiveMinutes =
        stList.length > 0
          ? stList.reduce((acc, s) => acc + s.liveMinutes, 0)
          : Math.min(24 * 60, h.activeChannelsMax * Math.min(60, h.samplesCount * 0.75));

      series.push({
        key: h.hourKey,
        label: `${h.hourKey.slice(11, 13)}:00`,
        dateLabel: h.hourKey.slice(0, 10),
        avgViewers: h.avgViewers,
        peakViewers: h.peakViewers,
        peakAt: h.peakAt || h.updatedAt,
        activeChannels: h.activeChannelsMax,
        liveHours: Number((hourLiveMinutes / 60).toFixed(1)),
        samplesCount: h.samplesCount,
        topChannelSlug: h.topChannelSlug,
        topChannelName: h.topChannelName || h.topChannelSlug,
      });

      if (h.peakViewers > peakViewers) {
        peakViewers = h.peakViewers;
        peakAt = h.peakAt || h.updatedAt;
        peakHourKey = h.hourKey;
      }
      if (h.activeChannelsMax > activeChannelsPeak) activeChannelsPeak = h.activeChannelsMax;
      viewersWeightedSum += h.totalViewersSum;
      samplesCount += h.samplesCount;
      totalLiveMinutes += hourLiveMinutes;

      for (const s of stList) {
        const k = s.slug.toLowerCase();
        const prev = streamerAcc.get(k);
        if (!prev) {
          streamerAcc.set(k, {
            slug: s.slug,
            displayName: s.displayName,
            peakViewers: s.peakViewers,
            peakAt: s.peakAt,
            viewersSum: s.viewersSum,
            samples: s.samples,
            liveMinutes: s.liveMinutes,
          });
        } else {
          if (s.peakViewers > prev.peakViewers) {
            prev.peakViewers = s.peakViewers;
            prev.peakAt = s.peakAt;
          }
          prev.viewersSum += s.viewersSum;
          prev.samples += s.samples;
          prev.liveMinutes += s.liveMinutes;
        }
      }
    }
  }

  // For multi-day ranges OR supplementing hourly streamers if legacy hourly lacked map
  const matchingDays = Object.keys(analyticsStore.daily)
    .filter((k) => k >= fromKey && k <= toKey)
    .sort()
    .map((k) => analyticsStore.daily[k]);

  if (!useHourly) {
    for (const b of matchingDays) {
      const top = Object.values(b.streamers || {}).sort((x, y) => y.peakViewers - x.peakViewers)[0];
      series.push({
        key: b.dayKey,
        label: b.dayKey.slice(5, 10),
        dateLabel: b.dayKey,
        avgViewers: b.avgViewers,
        peakViewers: b.peakViewers,
        peakAt: b.peakAt || b.updatedAt,
        activeChannels: b.activeChannelsMax,
        liveHours: Number((b.totalLiveMinutes / 60).toFixed(1)),
        samplesCount: b.samplesCount,
        topChannelSlug: top?.slug || '',
        topChannelName: top?.displayName || top?.slug || '—',
      });

      if (b.peakViewers > peakViewers) {
        peakViewers = b.peakViewers;
        peakAt = b.peakAt || b.updatedAt;
      }
      if (b.activeChannelsMax > activeChannelsPeak) activeChannelsPeak = b.activeChannelsMax;
      viewersWeightedSum += b.totalViewersSum;
      samplesCount += b.samplesCount;
      totalLiveMinutes += b.totalLiveMinutes;

      for (const s of Object.values(b.streamers || {})) {
        const k = s.slug.toLowerCase();
        const prev = streamerAcc.get(k);
        if (!prev) {
          streamerAcc.set(k, {
            slug: s.slug,
            displayName: s.displayName,
            peakViewers: s.peakViewers,
            peakAt: s.peakAt || b.peakAt || b.updatedAt,
            viewersSum: s.viewersSum,
            samples: s.samples,
            liveMinutes: s.liveMinutes,
          });
        } else {
          if (s.peakViewers > prev.peakViewers) {
            prev.peakViewers = s.peakViewers;
            prev.peakAt = s.peakAt || b.peakAt || b.updatedAt;
          }
          prev.viewersSum += s.viewersSum;
          prev.samples += s.samples;
          prev.liveMinutes += s.liveMinutes;
        }
      }
    }
  } else {
    // Reconcile day totals for the hourly window (e.g. liveMinutes & daily peak/streamers if needed)
    for (const d of matchingDays) {
      if (d.peakViewers > peakViewers) {
        peakViewers = d.peakViewers;
        peakAt = d.peakAt || d.updatedAt;
      }
      if (d.activeChannelsMax > activeChannelsPeak) activeChannelsPeak = d.activeChannelsMax;
      if (streamerAcc.size === 0) {
        for (const s of Object.values(d.streamers || {})) {
          streamerAcc.set(s.slug.toLowerCase(), {
            slug: s.slug,
            displayName: s.displayName,
            peakViewers: s.peakViewers,
            peakAt: s.peakAt || d.peakAt || d.updatedAt,
            viewersSum: s.viewersSum,
            samples: s.samples,
            liveMinutes: s.liveMinutes,
          });
        }
        if (totalLiveMinutes === 0) totalLiveMinutes = d.totalLiveMinutes;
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
      peakAt: s.peakAt,
      avgViewers: s.samples > 0 ? Math.round(s.viewersSum / s.samples) : s.peakViewers,
      liveMinutes: Math.round(s.liveMinutes),
      liveHours: Number((s.liveMinutes / 60).toFixed(1)),
    }));

  const availableDates = Object.keys(analyticsStore.daily).sort();
  const activeDaysCount = matchingDays.length > 0 ? matchingDays.length : series.length > 0 ? 1 : 0;

  return {
    ok: true,
    range,
    from: fromKey,
    to: toKey,
    resolution: useHourly ? ('hourly' as const) : ('daily' as const),
    availableRange: {
      earliestDate: availableDates[0] || todayKey,
      latestDate: availableDates[availableDates.length - 1] || todayKey,
      totalDaysTracked: availableDates.length,
    },
    summary: {
      peakViewers,
      peakAt: peakAt || new Date().toISOString(),
      peakHourKey: peakHourKey || undefined,
      avgViewers,
      totalLiveHours: Number((totalLiveMinutes / 60).toFixed(1)),
      activeChannelsPeak,
      activeDaysCount,
      samplesCount,
    },
    series,
    topStreamers,
  };
}

export function getStreamerStatsHistory(options: {
  slug: string;
  range?: string;
  from?: string;
  to?: string;
}) {
  loadStoresFromDisk();
  const slugLower = (options.slug || '').trim().replace(/^@/, '').toLowerCase();
  const { range, fromKey, toKey, useHourly, todayKey } = resolveDateRangeWindow(options);
  const availableDates = Object.keys(analyticsStore.daily).sort();

  const liveChannel = latestRosterRef.find((s) => s.slug.toLowerCase() === slugLower);
  let displayName = liveChannel?.displayName || options.slug;

  const series: Array<{
    key: string;
    label: string;
    dateLabel: string;
    avgViewers: number;
    peakViewers: number;
    peakAt: string;
    liveHours: number;
    samples: number;
    sessionsCount?: number;
    title?: string;
    category?: string;
  }> = [];

  let peakViewers = 0;
  let peakAt = '';
  let peakTitle = liveChannel?.title || '';
  let lastCategory = liveChannel?.category || '';
  let viewersSum = 0;
  let samplesCount = 0;
  let totalLiveMinutes = 0;
  let sessionsCount = 0;
  let bestRank: number | null = null;
  let sharePctSum = 0;
  let shareSamples = 0;

  if (useHourly) {
    const filtered = analyticsStore.hourly
      .filter((h) => {
        const d = h.hourKey.slice(0, 10);
        return d >= fromKey && d <= toKey;
      })
      .sort((a, b) => a.hourKey.localeCompare(b.hourKey));

    for (const h of filtered) {
      const st = h.streamers?.[slugLower];
      if (!st) continue;
      if (st.displayName) displayName = st.displayName;
      if (st.category) lastCategory = st.category;
      const avg = st.samples > 0 ? Math.round(st.viewersSum / st.samples) : st.peakViewers;
      series.push({
        key: h.hourKey,
        label: `${h.hourKey.slice(11, 13)}:00`,
        dateLabel: h.hourKey.slice(0, 10),
        avgViewers: avg,
        peakViewers: st.peakViewers,
        peakAt: st.peakAt || h.peakAt || h.updatedAt,
        liveHours: Number((st.liveMinutes / 60).toFixed(2)),
        samples: st.samples,
        title: st.title,
        category: st.category,
      });

      if (st.peakViewers > peakViewers) {
        peakViewers = st.peakViewers;
        peakAt = st.peakAt || h.peakAt || h.updatedAt;
        if (st.title) peakTitle = st.title;
      }
      viewersSum += st.viewersSum;
      samplesCount += st.samples;
      totalLiveMinutes += st.liveMinutes;

      if (h.avgViewers > 0) {
        sharePctSum += Math.min(100, (avg / h.avgViewers) * 100);
        shareSamples += 1;
      }

      const ranked = Object.values(h.streamers || {}).sort((a, b) => b.peakViewers - a.peakViewers);
      const rIdx = ranked.findIndex((item) => item.slug.toLowerCase() === slugLower);
      if (rIdx >= 0) {
        const rank = rIdx + 1;
        bestRank = bestRank === null ? rank : Math.min(bestRank, rank);
      }
    }
    if (series.length > 0) {
      const daySt = analyticsStore.daily[todayKey]?.streamers?.[slugLower];
      sessionsCount = daySt?.sessionsCount || 1;
    }
  } else {
    const dayKeys = Object.keys(analyticsStore.daily)
      .filter((k) => k >= fromKey && k <= toKey)
      .sort();

    for (const dk of dayKeys) {
      const b = analyticsStore.daily[dk];
      const st = b.streamers?.[slugLower];
      if (!st) continue;
      if (st.displayName) displayName = st.displayName;
      if (st.lastCategory) lastCategory = st.lastCategory;
      const avg = st.samples > 0 ? Math.round(st.viewersSum / st.samples) : st.peakViewers;
      series.push({
        key: dk,
        label: dk.slice(5, 10),
        dateLabel: dk,
        avgViewers: avg,
        peakViewers: st.peakViewers,
        peakAt: st.peakAt || b.peakAt || b.updatedAt,
        liveHours: Number((st.liveMinutes / 60).toFixed(1)),
        samples: st.samples,
        sessionsCount: st.sessionsCount || 1,
        title: st.peakTitle,
        category: st.lastCategory,
      });

      if (st.peakViewers > peakViewers) {
        peakViewers = st.peakViewers;
        peakAt = st.peakAt || b.peakAt || b.updatedAt;
        if (st.peakTitle) peakTitle = st.peakTitle;
      }
      viewersSum += st.viewersSum;
      samplesCount += st.samples;
      totalLiveMinutes += st.liveMinutes;
      sessionsCount += st.sessionsCount || 1;

      if (b.avgViewers > 0) {
        sharePctSum += Math.min(100, (avg / b.avgViewers) * 100);
        shareSamples += 1;
      }

      const ranked = Object.values(b.streamers || {}).sort((a, b) => b.peakViewers - a.peakViewers);
      const rIdx = ranked.findIndex((item) => item.slug.toLowerCase() === slugLower);
      if (rIdx >= 0) {
        const rank = rIdx + 1;
        bestRank = bestRank === null ? rank : Math.min(bestRank, rank);
      }
    }
  }

  // Reconcile with verified live state if currently live & no buckets or higher live viewers
  if (liveChannel?.isLive && toKey >= todayKey) {
    const liveV = sanitizeViewerCount(liveChannel.viewersCount);
    const nowIso = new Date().toISOString();
    if (liveV > peakViewers) {
      peakViewers = liveV;
      peakAt = nowIso;
      peakTitle = liveChannel.title || peakTitle;
    }
    if (series.length === 0 && liveV > 0) {
      const hourKey = getRiyadhHourKey();
      series.push({
        key: useHourly ? hourKey : todayKey,
        label: useHourly ? `${hourKey.slice(11, 13)}:00` : todayKey.slice(5, 10),
        dateLabel: todayKey,
        avgViewers: liveV,
        peakViewers: liveV,
        peakAt: nowIso,
        liveHours: 0.1,
        samples: 1,
        sessionsCount: 1,
        title: liveChannel.title,
        category: liveChannel.category,
      });
      samplesCount = 1;
      viewersSum = liveV;
      sessionsCount = 1;
    }
  }

  const avgViewers = samplesCount > 0 ? Math.round(viewersSum / samplesCount) : 0;

  return {
    ok: true,
    slug: liveChannel?.slug || options.slug,
    displayName,
    range,
    from: fromKey,
    to: toKey,
    resolution: useHourly ? ('hourly' as const) : ('daily' as const),
    availableRange: {
      earliestDate: availableDates[0] || todayKey,
      latestDate: availableDates[availableDates.length - 1] || todayKey,
      totalDaysTracked: availableDates.length,
    },
    summary: {
      peakViewers,
      peakAt,
      peakTitle,
      avgViewers,
      totalLiveMinutes: Math.round(totalLiveMinutes),
      totalLiveHours: Number((totalLiveMinutes / 60).toFixed(1)),
      sessionsCount,
      activeBucketsCount: series.length,
      samplesCount,
      bestRank,
      avgSharePct: shareSamples > 0 ? Number((sharePctSum / shareSamples).toFixed(1)) : 0,
      lastCategory,
    },
    series,
  };
}

let firestoreHydrateInflight: Promise<{ ok: boolean; daysMerged: number; snapshotsMerged: number }> | null = null;
let lastFirestoreHydrateAt = 0;

interface FirestoreRestConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
  apiKey?: string;
}

function loadFirestoreRestConfig(): FirestoreRestConfig {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirestoreRestConfig;
    }
  } catch {
    // ignore
  }
  return {};
}

function utcHourKeyToRiyadhHourKey(rawHourKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})$/.exec(rawHourKey.trim());
  if (!m) return '';
  const utcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), 0, 0);
  return getRiyadhHourKey(utcMs);
}

/**
 * Strictly non-destructive (monotonic max/append-only) merge of a daily stat record.
 * Never lowers peakViewers, samplesCount, activeChannelsMax, or totalLiveMinutes,
 * and never deletes any existing date or streamer record.
 */
function mergeDailyBucketMonotonic(incoming: Partial<DailyStatBucket> & { dayKey: string }): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(incoming.dayKey)) return false;
  const ex = analyticsStore.daily[incoming.dayKey];
  const inSamples = Math.max(1, Math.round(Number(incoming.samplesCount) || 1));
  const inPeak = sanitizeViewerCount(incoming.peakViewers);
  const inAvg = sanitizeViewerCount(incoming.avgViewers);
  const inSum = Math.max(
    inAvg * inSamples,
    Math.round(Number(incoming.totalViewersSum) || 0)
  );
  const inActive = Math.max(0, Math.round(Number(incoming.activeChannelsMax) || 0));
  const inMins = Math.max(0, Number(incoming.totalLiveMinutes) || 0);
  const nowIso = incoming.updatedAt || new Date().toISOString();

  if (!ex) {
    analyticsStore.daily[incoming.dayKey] = {
      dayKey: incoming.dayKey,
      totalViewersSum: inSum,
      samplesCount: inSamples,
      avgViewers: inSamples > 0 ? Math.round(inSum / inSamples) : inAvg,
      peakViewers: Math.max(inPeak, inAvg),
      peakAt: incoming.peakAt || nowIso,
      activeChannelsMax: inActive,
      totalLiveMinutes: Math.min(Math.max(1, inActive) * 1440, inMins),
      streamers: incoming.streamers ? { ...incoming.streamers } : {},
      updatedAt: nowIso,
    };
    return true;
  }

  let changed = false;
  if (inPeak > ex.peakViewers) {
    ex.peakViewers = inPeak;
    if (incoming.peakAt) ex.peakAt = incoming.peakAt;
    changed = true;
  }
  if (inActive > ex.activeChannelsMax) {
    ex.activeChannelsMax = inActive;
    changed = true;
  }
  if (inMins > ex.totalLiveMinutes) {
    ex.totalLiveMinutes = Math.min(Math.max(1, ex.activeChannelsMax) * 1440, inMins);
    changed = true;
  }
  // Keep richer sample count & weighted average — never let a partial post-restart record overwrite a richer day
  if (inSamples > ex.samplesCount) {
    ex.samplesCount = inSamples;
    ex.totalViewersSum = Math.max(ex.totalViewersSum, inSum);
    ex.avgViewers = inAvg > 0 ? inAvg : Math.round(ex.totalViewersSum / ex.samplesCount);
    changed = true;
  }
  if (incoming.streamers) {
    for (const [slugKey, st] of Object.entries(incoming.streamers)) {
      if (!st || !st.slug) continue;
      const k = slugKey.toLowerCase();
      const prevSt = ex.streamers[k];
      if (!prevSt) {
        ex.streamers[k] = { ...st };
        changed = true;
      } else {
        if (st.peakViewers > prevSt.peakViewers) {
          prevSt.peakViewers = st.peakViewers;
          if (st.peakAt) prevSt.peakAt = st.peakAt;
          changed = true;
        }
        if (st.liveMinutes > prevSt.liveMinutes) {
          prevSt.liveMinutes = st.liveMinutes;
          changed = true;
        }
        if (st.samples > prevSt.samples) {
          prevSt.samples = st.samples;
          prevSt.viewersSum = Math.max(prevSt.viewersSum, st.viewersSum);
          changed = true;
        }
      }
    }
  }
  return changed;
}

/**
 * Strictly non-destructive (monotonic max/append-only) merge of an hourly bucket.
 */
function mergeHourlyBucketMonotonic(incoming: Partial<HourlyStatBucket> & { hourKey: string }): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}$/.test(incoming.hourKey)) return false;
  const ex = analyticsStore.hourly.find((h) => h.hourKey === incoming.hourKey);
  const inSamples = Math.max(1, Math.round(Number(incoming.samplesCount) || 1));
  const inPeak = sanitizeViewerCount(incoming.peakViewers);
  const inAvg = sanitizeViewerCount(incoming.avgViewers);
  const inSum = Math.max(
    inAvg * inSamples,
    Math.round(Number(incoming.totalViewersSum) || 0)
  );
  const inActive = Math.max(0, Math.round(Number(incoming.activeChannelsMax) || 0));
  const nowIso = incoming.updatedAt || new Date().toISOString();

  if (!ex) {
    analyticsStore.hourly.push({
      hourKey: incoming.hourKey,
      totalViewersSum: inSum,
      samplesCount: inSamples,
      avgViewers: inSamples > 0 ? Math.round(inSum / inSamples) : inAvg,
      peakViewers: Math.max(inPeak, inAvg),
      peakAt: incoming.peakAt || nowIso,
      activeChannelsMax: inActive,
      topChannelSlug: incoming.topChannelSlug || '',
      topChannelName: incoming.topChannelName || incoming.topChannelSlug || '',
      topChannelViewers: sanitizeViewerCount(incoming.topChannelViewers),
      streamers: incoming.streamers ? { ...incoming.streamers } : {},
      updatedAt: nowIso,
    });
    return true;
  }

  let changed = false;
  if (inPeak > ex.peakViewers) {
    ex.peakViewers = inPeak;
    if (incoming.peakAt) ex.peakAt = incoming.peakAt;
    changed = true;
  }
  if (inActive > ex.activeChannelsMax) {
    ex.activeChannelsMax = inActive;
    changed = true;
  }
  if (inSamples > ex.samplesCount) {
    ex.samplesCount = inSamples;
    ex.totalViewersSum = Math.max(ex.totalViewersSum, inSum);
    ex.avgViewers = inAvg > 0 ? inAvg : Math.round(ex.totalViewersSum / ex.samplesCount);
    changed = true;
  }
  if (!ex.topChannelSlug && incoming.topChannelSlug) {
    ex.topChannelSlug = incoming.topChannelSlug;
    ex.topChannelName = incoming.topChannelName || incoming.topChannelSlug;
    ex.topChannelViewers = sanitizeViewerCount(incoming.topChannelViewers);
    changed = true;
  }
  return changed;
}

/**
 * Hydrates permanent real historical data from Firestore daily_stats & stats_snapshots
 * so container rebuilds/updates NEVER reset or wipe analytics.
 */
export async function hydrateAnalyticsFromFirestore(
  force = false
): Promise<{ ok: boolean; daysMerged: number; snapshotsMerged: number }> {
  loadStoresFromDisk();
  const now = Date.now();
  if (!force && lastFirestoreHydrateAt > 0 && now - lastFirestoreHydrateAt < 10 * 60_000) {
    return { ok: true, daysMerged: 0, snapshotsMerged: 0 };
  }
  if (firestoreHydrateInflight) return firestoreHydrateInflight;

  firestoreHydrateInflight = (async () => {
    const cfg = loadFirestoreRestConfig();
    if (!cfg.projectId || !cfg.firestoreDatabaseId || !cfg.apiKey) {
      return { ok: false, daysMerged: 0, snapshotsMerged: 0 };
    }
    const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:runQuery?key=${encodeURIComponent(
      cfg.apiKey
    )}`;

    let daysMerged = 0;
    let snapshotsMerged = 0;
    let dirty = false;

    try {
      const [dailyRes, snapRes] = await Promise.all([
        fetch(queryUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'daily_stats' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'peakViewers' },
                  op: 'GREATER_THAN_OR_EQUAL',
                  value: { integerValue: '0' },
                },
              },
              limit: 400,
            },
          }),
          signal: AbortSignal.timeout(8000),
        }).then((r) => (r.ok ? r.json() : [])),
        fetch(queryUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'stats_snapshots' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'totalViewers' },
                  op: 'GREATER_THAN_OR_EQUAL',
                  value: { integerValue: '0' },
                },
              },
              limit: 500,
            },
          }),
          signal: AbortSignal.timeout(8000),
        }).then((r) => (r.ok ? r.json() : [])),
      ]);

      // 1) Merge permanent Firestore daily_stats (authoritative multi-day rollups)
      const dailyRows = Array.isArray(dailyRes) ? dailyRes : [];
      for (const row of dailyRows) {
        const docFields = row?.document?.fields as Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number; timestampValue?: string }> | undefined;
        if (!docFields) continue;
        const docId = String(row.document.name || '').split('/').pop() || '';
        const dayKey = docFields.dayKey?.stringValue || docId;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) continue;

        const peakViewers = Number(docFields.peakViewers?.integerValue ?? docFields.peakViewers?.doubleValue ?? 0);
        const avgViewers = Number(docFields.avgViewers?.integerValue ?? docFields.avgViewers?.doubleValue ?? 0);
        const activeChannelsMax = Number(docFields.activeChannelsMax?.integerValue ?? docFields.activeChannelsMax?.doubleValue ?? 0);
        const samplesCount = Number(docFields.samplesCount?.integerValue ?? docFields.samplesCount?.doubleValue ?? 1);
        const totalLiveMinutes = Number(docFields.totalLiveMinutes?.integerValue ?? docFields.totalLiveMinutes?.doubleValue ?? 0);
        const updatedAt = docFields.updatedAt?.timestampValue || docFields.createdAt?.timestampValue || `${dayKey}T12:00:00.000Z`;

        const streamers: Record<string, DailyStreamerStat> = {};
        const perSlotMinutes = Math.round(totalLiveMinutes / Math.max(1, activeChannelsMax || 2));
        for (const idx of [1, 2, 3] as const) {
          const slug = docFields[`top${idx}Slug`]?.stringValue || '';
          const name = docFields[`top${idx}Name`]?.stringValue || slug;
          const peak = Number(docFields[`top${idx}Peak`]?.integerValue ?? docFields[`top${idx}Peak`]?.doubleValue ?? 0);
          if (slug && peak > 0) {
            streamers[slug.toLowerCase()] = {
              slug,
              displayName: name || slug,
              peakViewers: sanitizeViewerCount(peak),
              peakAt: updatedAt,
              viewersSum: sanitizeViewerCount(peak),
              samples: 1,
              liveMinutes: Math.max(1, perSlotMinutes),
              sessionsCount: 1,
            };
          }
        }

        if (
          mergeDailyBucketMonotonic({
            dayKey,
            totalViewersSum: Math.max(0, avgViewers) * Math.max(1, samplesCount),
            samplesCount,
            avgViewers,
            peakViewers,
            peakAt: updatedAt,
            activeChannelsMax,
            totalLiveMinutes,
            streamers,
            updatedAt,
          })
        ) {
          daysMerged += 1;
          dirty = true;
        }
      }

      // 2) Merge permanent Firestore stats_snapshots (fills earlier unrolled days like 2026-12-08..11)
      const snapRows = Array.isArray(snapRes) ? snapRes : [];
      const snapByDay = new Map<
        string,
        {
          totalSum: number;
          count: number;
          peak: number;
          peakAt: string;
          activeMax: number;
          estMinutes: number;
          streamers: Record<string, DailyStreamerStat>;
        }
      >();

      for (const row of snapRows) {
        const docFields = row?.document?.fields as Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number; timestampValue?: string }> | undefined;
        if (!docFields) continue;
        const rawHourKey = docFields.hourKey?.stringValue || '';
        const riyadhHourKey = utcHourKeyToRiyadhHourKey(rawHourKey);
        if (!riyadhHourKey) continue;

        const viewers = sanitizeViewerCount(docFields.totalViewers?.integerValue ?? docFields.totalViewers?.doubleValue ?? 0);
        const active = Math.max(0, Number(docFields.activeChannels?.integerValue ?? docFields.activeChannels?.doubleValue ?? 0));
        const topSlug = docFields.topChannelSlug?.stringValue || '';
        const topViewers = sanitizeViewerCount(docFields.topChannelViewers?.integerValue ?? docFields.topChannelViewers?.doubleValue ?? 0);
        const createdAt = docFields.createdAt?.timestampValue || `${riyadhHourKey}:00:00+03:00`;

        if (
          mergeHourlyBucketMonotonic({
            hourKey: riyadhHourKey,
            totalViewersSum: viewers,
            samplesCount: 1,
            avgViewers: viewers,
            peakViewers: viewers,
            peakAt: createdAt,
            activeChannelsMax: active,
            topChannelSlug: topSlug,
            topChannelName: topSlug,
            topChannelViewers: topViewers,
            updatedAt: createdAt,
          })
        ) {
          snapshotsMerged += 1;
          dirty = true;
        }

        const dayKey = riyadhHourKey.slice(0, 10);
        const acc = snapByDay.get(dayKey) || {
          totalSum: 0,
          count: 0,
          peak: 0,
          peakAt: createdAt,
          activeMax: 0,
          estMinutes: 0,
          streamers: {},
        };
        acc.totalSum += viewers;
        acc.count += 1;
        if (viewers > acc.peak) {
          acc.peak = viewers;
          acc.peakAt = createdAt;
        }
        if (active > acc.activeMax) acc.activeMax = active;
        // Each hourly snapshot honestly represents ~60 mins of observed broadcast per active channel only if unseen by daily_stats
        acc.estMinutes += Math.max(1, active) * 60;
        if (topSlug) {
          const sk = topSlug.toLowerCase();
          const prevSt = acc.streamers[sk];
          if (!prevSt || topViewers > prevSt.peakViewers) {
            acc.streamers[sk] = {
              slug: topSlug,
              displayName: topSlug,
              peakViewers: topViewers || viewers,
              peakAt: createdAt,
              viewersSum: (prevSt?.viewersSum || 0) + (topViewers || viewers),
              samples: (prevSt?.samples || 0) + 1,
              liveMinutes: Math.min(1440, (prevSt?.liveMinutes || 0) + 60),
              sessionsCount: 1,
            };
          }
        }
        snapByDay.set(dayKey, acc);
      }

      // Only backfill daily buckets from hourly snapshots for dates NOT already richer in daily_stats
      for (const [dayKey, acc] of snapByDay.entries()) {
        if (!analyticsStore.daily[dayKey]) {
          if (
            mergeDailyBucketMonotonic({
              dayKey,
              totalViewersSum: acc.totalSum,
              samplesCount: acc.count,
              avgViewers: Math.round(acc.totalSum / Math.max(1, acc.count)),
              peakViewers: acc.peak,
              peakAt: acc.peakAt,
              activeChannelsMax: acc.activeMax,
              totalLiveMinutes: Math.min(Math.max(1, acc.activeMax) * 1440, acc.estMinutes),
              streamers: acc.streamers,
              updatedAt: acc.peakAt,
            })
          ) {
            daysMerged += 1;
            dirty = true;
          }
        }
      }

      if (dirty) {
        analyticsStore.hourly.sort((a, b) => a.hourKey.localeCompare(b.hourKey));
        sanitizeAndNormalizeAnalyticsStore();
        pruneOldAnalytics();
        safeWriteJson(ANALYTICS_FILE, analyticsStore);
      }
      lastFirestoreHydrateAt = Date.now();
      return { ok: true, daysMerged, snapshotsMerged };
    } catch {
      return { ok: false, daysMerged, snapshotsMerged };
    } finally {
      firestoreHydrateInflight = null;
    }
  })();

  return firestoreHydrateInflight;
}

export function exportAnalyticsBackup() {
  loadStoresFromDisk();
  const days = Object.keys(analyticsStore.daily).sort();
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    coverage: {
      earliestDate: days[0] || getRiyadhDateKey(),
      latestDate: days[days.length - 1] || getRiyadhDateKey(),
      totalDaysTracked: days.length,
      totalHourlyBuckets: analyticsStore.hourly.length,
    },
    hourly: analyticsStore.hourly,
    daily: analyticsStore.daily,
  };
}

export function importAnalyticsBackupMergeOnly(payload: unknown): {
  ok: boolean;
  daysMerged: number;
  hoursMerged: number;
  totalDaysTracked: number;
  error?: string;
} {
  loadStoresFromDisk();
  if (!payload || typeof payload !== 'object') {
    return { ok: false, daysMerged: 0, hoursMerged: 0, totalDaysTracked: Object.keys(analyticsStore.daily).length, error: 'صيغة الملف غير صالحة.' };
  }
  const obj = payload as { hourly?: unknown; daily?: unknown };
  let daysMerged = 0;
  let hoursMerged = 0;

  if (obj.daily && typeof obj.daily === 'object' && !Array.isArray(obj.daily)) {
    for (const [k, v] of Object.entries(obj.daily as Record<string, Partial<DailyStatBucket>>)) {
      if (!v || typeof v !== 'object') continue;
      if (mergeDailyBucketMonotonic({ ...v, dayKey: v.dayKey || k })) {
        daysMerged += 1;
      }
    }
  }
  if (Array.isArray(obj.hourly)) {
    for (const h of obj.hourly.slice(0, MAX_HOURLY_ENTRIES * 2)) {
      if (!h || typeof h !== 'object') continue;
      const rec = h as Partial<HourlyStatBucket>;
      if (rec.hourKey && mergeHourlyBucketMonotonic({ ...rec, hourKey: rec.hourKey })) {
        hoursMerged += 1;
      }
    }
  }

  sanitizeAndNormalizeAnalyticsStore();
  pruneOldAnalytics();
  safeWriteJson(ANALYTICS_FILE, analyticsStore);

  return {
    ok: true,
    daysMerged,
    hoursMerged,
    totalDaysTracked: Object.keys(analyticsStore.daily).length,
  };
}

let lastPushHydrateAt = 0;
let lastFirestoreFlushAt = 0;

export async function hydratePushSubscriptionsFromFirestore(
  force = false
): Promise<{ ok: boolean; loaded: number }> {
  loadStoresFromDisk();
  if (!hasFirestoreAdminCredentials()) {
    return { ok: false, loaded: Object.keys(pushStore.subscriptions).length };
  }
  const now = Date.now();
  if (!force && now - lastPushHydrateAt < 60_000) {
    return { ok: true, loaded: Object.keys(pushStore.subscriptions).length };
  }
  lastPushHydrateAt = now;

  try {
    const docs = await adminListFirestoreCollection('push_subscriptions', 500);
    let loaded = 0;
    for (const item of docs) {
      const d = item.data;
      const endpoint = typeof d.endpoint === 'string' ? d.endpoint : '';
      const keys = d.keys as { p256dh?: unknown; auth?: unknown } | undefined;
      if (
        !endpoint ||
        !isValidPushEndpointUrl(endpoint) ||
        !keys ||
        typeof keys.p256dh !== 'string' ||
        typeof keys.auth !== 'string'
      ) {
        continue;
      }
      const id = getSubscriptionId(endpoint);
      const incomingUpdated = typeof d.updatedAt === 'string' ? d.updatedAt : '';
      const existing = pushStore.subscriptions[id];
      if (!existing || (incomingUpdated && incomingUpdated > existing.updatedAt)) {
        pushStore.subscriptions[id] = {
          id,
          endpoint,
          keys: { p256dh: keys.p256dh, auth: keys.auth },
          mode:
            d.mode === 'selected' || d.mode === 'off' ? d.mode : 'all',
          selectedSlugs: sanitizeSlugList(d.selectedSlugs),
          adminBroadcasts: d.adminBroadcasts !== false,
          dailyReport24h: d.dailyReport24h !== false,
          notifPosts: d.notifPosts !== false,
          notifMentions: d.notifMentions !== false,
          notifReplies: d.notifReplies !== false,
          notifDms: d.notifDms !== false,
          notifAdminAlerts: d.notifAdminAlerts !== false,
          ownerUid: typeof d.ownerUid === 'string' ? d.ownerUid : undefined,
          ownerEmail: typeof d.ownerEmail === 'string' ? d.ownerEmail : undefined,
          ownerRole:
            d.ownerRole === 'admin' || d.ownerRole === 'moderator' || d.ownerRole === 'user'
              ? d.ownerRole
              : undefined,
          ownerPermissions: Array.isArray(d.ownerPermissions)
            ? d.ownerPermissions.filter((p): p is string => typeof p === 'string').slice(0, 32)
            : undefined,
          vapidKeyHash: typeof d.vapidKeyHash === 'string' ? d.vapidKeyHash : undefined,
          lastDeliveryAt: typeof d.lastDeliveryAt === 'string' ? d.lastDeliveryAt : undefined,
          lastError: typeof d.lastError === 'string' ? d.lastError : undefined,
          lang: d.lang === 'en' ? 'en' : 'ar',
          updatedAt: incomingUpdated || new Date().toISOString(),
        };
        loaded += 1;
      }
    }
    if (loaded > 0) schedulePushFlush();
    return { ok: true, loaded };
  } catch {
    return { ok: false, loaded: 0 };
  }
}

export async function flushAnalyticsToFirestore(
  force = false
): Promise<{ ok: boolean; dailySaved: boolean; hourlySaved: boolean }> {
  loadStoresFromDisk();
  if (!hasFirestoreAdminCredentials()) {
    return { ok: false, dailySaved: false, hourlySaved: false };
  }
  const now = Date.now();
  if (!force && now - lastFirestoreFlushAt < 55_000) {
    return { ok: false, dailySaved: false, hourlySaved: false };
  }
  lastFirestoreFlushAt = now;

  const todayKey = getRiyadhDateKey(now);
  const dayBucket = analyticsStore.daily[todayKey];
  const latestHourly =
    analyticsStore.hourly.length > 0
      ? analyticsStore.hourly[analyticsStore.hourly.length - 1]
      : null;

  let dailySaved = false;
  let hourlySaved = false;

  if (dayBucket) {
    const sortedTop = Object.values(dayBucket.streamers || {})
      .sort((a, b) => b.peakViewers - a.peakViewers)
      .slice(0, 3);
    const dailyPayload: Record<string, unknown> = {
      dayKey: todayKey,
      peakViewers: Math.max(0, Math.round(dayBucket.peakViewers || 0)),
      avgViewers: Math.max(0, Math.round(dayBucket.avgViewers || 0)),
      activeChannelsMax: Math.max(0, Math.round(dayBucket.activeChannelsMax || 0)),
      samplesCount: Math.max(1, Math.round(dayBucket.samplesCount || 1)),
      totalLiveMinutes: Math.max(0, Math.round(dayBucket.totalLiveMinutes || 0)),
      top1Slug: sortedTop[0]?.slug || '',
      top1Name: sortedTop[0]?.displayName || '',
      top1Peak: Math.max(0, Math.round(sortedTop[0]?.peakViewers || 0)),
      top2Slug: sortedTop[1]?.slug || '',
      top2Name: sortedTop[1]?.displayName || '',
      top2Peak: Math.max(0, Math.round(sortedTop[1]?.peakViewers || 0)),
      top3Slug: sortedTop[2]?.slug || '',
      top3Name: sortedTop[2]?.displayName || '',
      top3Peak: Math.max(0, Math.round(sortedTop[2]?.peakViewers || 0)),
      updatedAt: new Date(now),
      source: 'server-cron',
    };
    dailySaved = await adminUpsertFirestoreDoc('daily_stats', todayKey, dailyPayload);
  }

  if (latestHourly) {
    const utcNow = new Date(now);
    const utcHourKey = `${utcNow.getUTCFullYear()}-${String(utcNow.getUTCMonth() + 1).padStart(2, '0')}-${String(utcNow.getUTCDate()).padStart(2, '0')}T${String(utcNow.getUTCHours()).padStart(2, '0')}`;
    const topHourly = Object.values(latestHourly.streamers || {}).sort(
      (a, b) => b.peakViewers - a.peakViewers
    )[0];
    const snapPayload: Record<string, unknown> = {
      hourKey: utcHourKey,
      totalViewers: Math.max(0, Math.round(latestHourly.peakViewers || 0)),
      activeCount: Math.max(0, Math.round(latestHourly.activeChannelsMax || 0)),
      peakChannelSlug: topHourly?.slug || '',
      peakChannelName: topHourly?.displayName || '',
      peakChannelViewers: Math.max(0, Math.round(topHourly?.peakViewers || 0)),
      capturedAt: new Date(now),
      source: 'server-cron',
    };
    hourlySaved = await adminUpsertFirestoreDoc('stats_snapshots', utcHourKey, snapPayload);
  }

  return { ok: dailySaved || hourlySaved, dailySaved, hourlySaved };
}

