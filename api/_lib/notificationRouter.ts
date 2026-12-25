import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  claimExternalNotificationLock,
  dispatchWebPush,
  getSubscriptionByEndpoint,
  getSubscriptionsArray,
  getVapidPersistenceStatus,
  hydratePushSubscriptionsFromFirestore,
  recordBroadcastInFeed,
  recordLiveEventInFeed,
  type PushNotificationKind,
  type StoredPushSubscription,
} from './analyticsAndPush.ts';
import {
  adminDeleteFirestoreDoc,
  adminGetFirestoreDoc,
  adminListFirestoreCollection,
  adminUpsertFirestoreDoc,
  hasFirestoreAdminCredentials,
} from './firestoreAdminRest.ts';
import { ADMIN_EMAIL, fetchKickChannelReal, sanitizeSlug } from './kickShared.ts';

export type NotificationAudience =
  | 'all'
  | 'channel_subscribers'
  | 'broadcast_custom'
  | 'user_uids'
  | 'staff_by_permission';

export type DeliveryLogStatus =
  | 'sent'
  | 'partial'
  | 'failed'
  | 'deduplicated'
  | 'disabled'
  | 'no_recipients';

export type DeliverySource = 'webhook' | 'poll' | 'user_event' | 'admin' | 'system';

export interface NotificationTypeRule {
  enabled: boolean;
  cooldownSec: number;
  titleTemplateAr?: string;
  titleTemplateEn?: string;
  bodyTemplateAr?: string;
  bodyTemplateEn?: string;
}

export interface NotificationPlatformSettings {
  masterEnabled: boolean;
  kickWebhookEnabled: boolean;
  types: Record<PushNotificationKind, NotificationTypeRule>;
  lastKickWebhookAt?: string;
  lastKickWebhookEvent?: string;
  lastCronRunAt?: string;
  lastCronLiveCount?: number;
  updatedAt: string;
}

export interface DeliveryLogEntry {
  id: string;
  eventId: string;
  type: PushNotificationKind;
  source: DeliverySource;
  title: string;
  body: string;
  url: string;
  channelSlug?: string;
  audience: NotificationAudience;
  targetUids?: string[];
  requiredPermission?: string;
  sent: number;
  failed: number;
  removed: number;
  inAppCreated: number;
  status: DeliveryLogStatus;
  errorSummary?: string;
  createdAt: string;
}

export interface RouteNotificationInput {
  eventId?: string;
  type: PushNotificationKind;
  source: DeliverySource;
  title: string;
  body: string;
  titleEn?: string;
  bodyEn?: string;
  url?: string;
  channelSlug?: string;
  image?: string;
  audience: NotificationAudience;
  targetUids?: string[];
  excludeUid?: string;
  requiredPermission?: 'channels' | 'feedback' | 'moderation' | 'community' | 'admin';
  bypassCooldown?: boolean;
  bypassGlobalToggle?: boolean;
  skipInAppMirror?: boolean;
  reportDate?: string;
}

export interface PushDiagnosticCheck {
  key: string;
  status: 'ok' | 'warn' | 'fail';
  labelAr: string;
  labelEn: string;
  detailAr: string;
  detailEn: string;
}

export interface PushDiagnosticResult {
  ok: boolean;
  scope: 'user' | 'admin';
  checkedAt: string;
  checks: PushDiagnosticCheck[];
  recommendationsAr: string[];
  recommendationsEn: string[];
  summary: {
    endpointRegistered: boolean;
    ownerLinked: boolean;
    lastDeliveryAt?: string;
    vapidPersistent?: boolean;
    vapidSource?: 'env' | 'disk' | 'ephemeral';
    firestoreAdminReady?: boolean;
    cronSecretConfigured?: boolean;
    vapidKeyMatches?: boolean;
    activeSubscriptionsCount?: number;
    lastError?: string;
    kickWebhookLastAt?: string;
    cronLastRunAt?: string;
  };
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const SETTINGS_FILE = path.join(DATA_DIR, 'notification-settings.json');
const LOGS_FILE = path.join(DATA_DIR, 'notification-delivery-logs.json');
const MAX_DELIVERY_LOGS = 120;
const KICK_PUBLIC_KEY_URL = 'https://api.kick.com/public/v1/public-key';

const DEFAULT_SETTINGS: NotificationPlatformSettings = {
  masterEnabled: true,
  kickWebhookEnabled: true,
  types: {
    live: {
      enabled: true,
      cooldownSec: 1200,
      titleTemplateAr: '{name} بدأ البث المباشر الآن!',
      titleTemplateEn: '{name} is LIVE on Kick!',
      bodyTemplateAr: '{title}',
      bodyTemplateEn: '{title}',
    },
    community_post: {
      enabled: true,
      cooldownSec: 30,
      titleTemplateAr: 'منشور جديد من {name}',
      titleTemplateEn: 'New post from {name}',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
    broadcast: {
      enabled: true,
      cooldownSec: 10,
      titleTemplateAr: '{title}',
      titleTemplateEn: '{title}',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
    mention: {
      enabled: true,
      cooldownSec: 15,
      titleTemplateAr: '{name} ذكرك في المجتمع',
      titleTemplateEn: '{name} mentioned you',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
    reply: {
      enabled: true,
      cooldownSec: 15,
      titleTemplateAr: 'رد جديد من {name}',
      titleTemplateEn: 'New reply from {name}',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
    dm: {
      enabled: true,
      cooldownSec: 5,
      titleTemplateAr: 'رسالة خاصة من {name}',
      titleTemplateEn: 'New message from {name}',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
    admin_request: {
      enabled: true,
      cooldownSec: 10,
      titleTemplateAr: 'طلب إضافة قناة جديدة',
      titleTemplateEn: 'New channel request',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
    admin_feedback: {
      enabled: true,
      cooldownSec: 10,
      titleTemplateAr: 'اقتراح أو بلاغ جديد',
      titleTemplateEn: 'New feedback or bug report',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
    daily_report: {
      enabled: true,
      cooldownSec: 3600,
      titleTemplateAr: 'التقرير اليومي لـ RESPECT ZONE',
      titleTemplateEn: 'RESPECT ZONE 24h Report',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
    system: {
      enabled: true,
      cooldownSec: 0,
      titleTemplateAr: '{title}',
      titleTemplateEn: '{title}',
      bodyTemplateAr: '{body}',
      bodyTemplateEn: '{body}',
    },
  },
  updatedAt: new Date(0).toISOString(),
};

let settingsCache: NotificationPlatformSettings = structuredClone(DEFAULT_SETTINGS);
let deliveryLogsCache: DeliveryLogEntry[] = [];
let diskLoaded = false;
let lastMetaHydrateAt = 0;
let cachedKickPublicKeyPem: string | null = null;
let cachedKickPublicKeyAt = 0;
const cooldownMap = new Map<string, number>();

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch {
    // ignore read-only serverless fs
  }
}

function safeWriteJson(filePath: string, data: unknown): void {
  try {
    ensureDataDir();
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, filePath);
  } catch {
    // ignore read-only fs in serverless
  }
}

function loadDiskCaches(): void {
  if (diskLoaded) return;
  diskLoaded = true;
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) as Partial<NotificationPlatformSettings>;
      settingsCache = mergeSettings(raw);
    }
  } catch {
    settingsCache = structuredClone(DEFAULT_SETTINGS);
  }
  try {
    if (fs.existsSync(LOGS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(LOGS_FILE, 'utf8')) as DeliveryLogEntry[];
      if (Array.isArray(raw)) {
        deliveryLogsCache = raw.slice(0, MAX_DELIVERY_LOGS);
      }
    }
  } catch {
    deliveryLogsCache = [];
  }
}

function mergeSettings(raw: Partial<NotificationPlatformSettings> | null | undefined): NotificationPlatformSettings {
  const base = structuredClone(DEFAULT_SETTINGS);
  if (!raw || typeof raw !== 'object') return base;
  if (typeof raw.masterEnabled === 'boolean') base.masterEnabled = raw.masterEnabled;
  if (typeof raw.kickWebhookEnabled === 'boolean') base.kickWebhookEnabled = raw.kickWebhookEnabled;
  if (typeof raw.lastKickWebhookAt === 'string') base.lastKickWebhookAt = raw.lastKickWebhookAt;
  if (typeof raw.lastKickWebhookEvent === 'string') base.lastKickWebhookEvent = raw.lastKickWebhookEvent;
  if (typeof raw.lastCronRunAt === 'string') base.lastCronRunAt = raw.lastCronRunAt;
  if (typeof raw.lastCronLiveCount === 'number') base.lastCronLiveCount = raw.lastCronLiveCount;
  if (typeof raw.updatedAt === 'string') base.updatedAt = raw.updatedAt;

  if (raw.types && typeof raw.types === 'object') {
    for (const kind of Object.keys(base.types) as PushNotificationKind[]) {
      const incoming = raw.types[kind];
      if (!incoming || typeof incoming !== 'object') continue;
      if (typeof incoming.enabled === 'boolean') base.types[kind].enabled = incoming.enabled;
      if (typeof incoming.cooldownSec === 'number' && Number.isFinite(incoming.cooldownSec)) {
        base.types[kind].cooldownSec = Math.max(0, Math.min(86400, Math.round(incoming.cooldownSec)));
      }
      if (typeof incoming.titleTemplateAr === 'string') {
        base.types[kind].titleTemplateAr = incoming.titleTemplateAr.trim().slice(0, 120);
      }
      if (typeof incoming.titleTemplateEn === 'string') {
        base.types[kind].titleTemplateEn = incoming.titleTemplateEn.trim().slice(0, 120);
      }
      if (typeof incoming.bodyTemplateAr === 'string') {
        base.types[kind].bodyTemplateAr = incoming.bodyTemplateAr.trim().slice(0, 240);
      }
      if (typeof incoming.bodyTemplateEn === 'string') {
        base.types[kind].bodyTemplateEn = incoming.bodyTemplateEn.trim().slice(0, 240);
      }
    }
  }
  return base;
}

export function sanitizeInternalUrl(raw?: string, fallback = '/?view=notifications'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  if (/[\r\n\t]/.test(trimmed)) return fallback;
  return trimmed.slice(0, 260);
}

function sanitizeSafeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || `evt_${Date.now()}`;
}

export async function hydrateNotificationRouterFromFirestore(force = false): Promise<void> {
  loadDiskCaches();
  if (!hasFirestoreAdminCredentials()) return;
  const now = Date.now();
  if (!force && now - lastMetaHydrateAt < 45_000) return;
  lastMetaHydrateAt = now;

  try {
    const [settingsDoc, logsDoc] = await Promise.all([
      adminGetFirestoreDoc('notification_meta', 'platform_settings'),
      adminGetFirestoreDoc('notification_meta', 'delivery_logs'),
    ]);
    const sData = settingsDoc.exists ? settingsDoc.data : null;
    if (sData && typeof sData.settingsJson === 'string') {
      const parsed = JSON.parse(sData.settingsJson) as Partial<NotificationPlatformSettings>;
      settingsCache = mergeSettings(parsed);
      safeWriteJson(SETTINGS_FILE, settingsCache);
    }
    const lData = logsDoc.exists ? logsDoc.data : null;
    if (lData && typeof lData.itemsJson === 'string') {
      const parsed = JSON.parse(lData.itemsJson) as DeliveryLogEntry[];
      if (Array.isArray(parsed)) {
        deliveryLogsCache = parsed.slice(0, MAX_DELIVERY_LOGS);
        safeWriteJson(LOGS_FILE, deliveryLogsCache);
      }
    }
  } catch {
    // keep cached values
  }
}

export async function getPlatformNotificationSettings(): Promise<NotificationPlatformSettings> {
  await hydrateNotificationRouterFromFirestore(false);
  return structuredClone(settingsCache);
}

export async function savePlatformNotificationSettings(
  patch: Partial<NotificationPlatformSettings>
): Promise<NotificationPlatformSettings> {
  await hydrateNotificationRouterFromFirestore(false);
  const next = mergeSettings({
    ...settingsCache,
    ...patch,
    types: {
      ...settingsCache.types,
      ...(patch.types || {}),
    },
    updatedAt: new Date().toISOString(),
  });
  settingsCache = next;
  safeWriteJson(SETTINGS_FILE, next);
  if (hasFirestoreAdminCredentials()) {
    await adminUpsertFirestoreDoc('notification_meta', 'platform_settings', {
      settingsJson: JSON.stringify(next),
      updatedAt: next.updatedAt,
    }).catch(() => {});
  }
  return structuredClone(next);
}

export async function recordCronRunMeta(liveCount: number): Promise<void> {
  loadDiskCaches();
  settingsCache.lastCronRunAt = new Date().toISOString();
  settingsCache.lastCronLiveCount = liveCount;
  safeWriteJson(SETTINGS_FILE, settingsCache);
  if (hasFirestoreAdminCredentials()) {
    void adminUpsertFirestoreDoc('notification_meta', 'platform_settings', {
      settingsJson: JSON.stringify(settingsCache),
      updatedAt: settingsCache.updatedAt,
    }).catch(() => {});
  }
}

async function persistDeliveryLogs(): Promise<void> {
  safeWriteJson(LOGS_FILE, deliveryLogsCache.slice(0, MAX_DELIVERY_LOGS));
  if (hasFirestoreAdminCredentials()) {
    await adminUpsertFirestoreDoc('notification_meta', 'delivery_logs', {
      itemsJson: JSON.stringify(deliveryLogsCache.slice(0, MAX_DELIVERY_LOGS)),
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  }
}

async function appendDeliveryLog(entry: DeliveryLogEntry): Promise<void> {
  loadDiskCaches();
  deliveryLogsCache.unshift(entry);
  if (deliveryLogsCache.length > MAX_DELIVERY_LOGS) {
    deliveryLogsCache.length = MAX_DELIVERY_LOGS;
  }
  await persistDeliveryLogs();
}

export async function listDeliveryLogs(filters?: {
  type?: string;
  status?: string;
  q?: string;
  limit?: number;
}): Promise<DeliveryLogEntry[]> {
  await hydrateNotificationRouterFromFirestore(false);
  const typeFilter = filters?.type?.trim().toLowerCase() || '';
  const statusFilter = filters?.status?.trim().toLowerCase() || '';
  const query = filters?.q?.trim().toLowerCase() || '';
  const max = Math.min(120, Math.max(1, Number(filters?.limit || 80)));

  return deliveryLogsCache
    .filter((entry) => {
      if (typeFilter && typeFilter !== 'all' && entry.type.toLowerCase() !== typeFilter) return false;
      if (statusFilter && statusFilter !== 'all' && entry.status.toLowerCase() !== statusFilter) return false;
      if (query) {
        const hay = `${entry.title} ${entry.body} ${entry.channelSlug || ''} ${entry.type} ${entry.eventId}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    })
    .slice(0, max);
}

export async function deleteDeliveryLog(logId: string): Promise<boolean> {
  await hydrateNotificationRouterFromFirestore(false);
  const before = deliveryLogsCache.length;
  deliveryLogsCache = deliveryLogsCache.filter((e) => e.id !== logId);
  if (deliveryLogsCache.length === before) return false;
  await persistDeliveryLogs();
  if (hasFirestoreAdminCredentials()) {
    void adminDeleteFirestoreDoc('notification_delivery_logs', sanitizeSafeDocId(logId)).catch(() => {});
  }
  return true;
}

export function getDeliveryLogById(logId: string): DeliveryLogEntry | null {
  loadDiskCaches();
  return deliveryLogsCache.find((e) => e.id === logId) || null;
}

export function applyTemplate(template: string | undefined, vars: Record<string, string>, fallback: string): string {
  const base = template && template.trim() ? template : fallback;
  return base.replace(/\{(name|title|body|slug)\}/g, (_m, k: string) => vars[k] ?? '').trim();
}

function hasStaffPermission(
  role: string | undefined,
  email: string | undefined,
  permissions: string[] | undefined,
  required?: RouteNotificationInput['requiredPermission']
): boolean {
  const normalizedEmail = (email || '').toLowerCase();
  if (normalizedEmail === ADMIN_EMAIL.toLowerCase()) return true;
  if (role === 'admin') return true;
  if (role !== 'moderator') return false;
  if (!required || required === 'moderation' || required === 'community') return true;
  if (required === 'admin') return false;
  const list = Array.isArray(permissions) ? permissions.map((p) => p.toLowerCase()) : [];
  if (list.length === 0) return true; // moderators without scoped list get standard mod alerts
  if (required === 'channels') return list.includes('channels') || list.includes('roster') || list.includes('manage_channels');
  if (required === 'feedback') return list.includes('feedback') || list.includes('reports') || list.includes('moderation');
  return true;
}

export async function resolveStaffRecipientUids(
  required?: RouteNotificationInput['requiredPermission']
): Promise<string[]> {
  const uids = new Set<string>();
  // Subscriptions already know their verified ownerUid/role
  for (const sub of getSubscriptionsArray()) {
    if (sub.ownerUid && hasStaffPermission(sub.ownerRole, sub.ownerEmail, sub.ownerPermissions, required)) {
      uids.add(sub.ownerUid);
    }
  }
  // When Firestore admin credentials are available, also resolve staff docs so in-app inbox gets the alert
  if (hasFirestoreAdminCredentials()) {
    try {
      const users = await adminListFirestoreCollection('users', 200);
      for (const docItem of users) {
        const d = docItem.data;
        const role = typeof d.role === 'string' ? d.role : 'user';
        const email = typeof d.email === 'string' ? d.email : '';
        const perms = Array.isArray(d.permissions)
          ? d.permissions.filter((p): p is string => typeof p === 'string')
          : undefined;
        if (hasStaffPermission(role, email, perms, required)) {
          uids.add(docItem.id);
        }
      }
    } catch {
      // fall back to subscription-linked staff
    }
  }
  return Array.from(uids);
}

function matchesSubscriptionTypePreference(
  sub: StoredPushSubscription,
  type: PushNotificationKind,
  channelSlug?: string
): boolean {
  if (sub.mode === 'off') return false;
  switch (type) {
    case 'live': {
      if (!channelSlug) return sub.mode === 'all';
      if (sub.mode === 'all') return true;
      return sub.mode === 'selected' && sub.selectedSlugs.includes(channelSlug.toLowerCase());
    }
    case 'broadcast':
    case 'system':
      return sub.adminBroadcasts !== false;
    case 'community_post':
      return sub.notifPosts !== false;
    case 'mention':
      return sub.notifMentions !== false;
    case 'reply':
      return sub.notifReplies !== false;
    case 'dm':
      return sub.notifDms !== false;
    case 'admin_request':
    case 'admin_feedback':
      return sub.notifAdminAlerts !== false;
    case 'daily_report':
      return sub.dailyReport24h !== false;
    default:
      return true;
  }
}

export async function routeNotificationEvent(input: RouteNotificationInput): Promise<{
  ok: boolean;
  log: DeliveryLogEntry;
  sent: number;
  failed: number;
  removed: number;
  inAppCreated: number;
  deduplicated?: boolean;
  disabled?: boolean;
}> {
  await Promise.all([
    hydrateNotificationRouterFromFirestore(false),
    hydratePushSubscriptionsFromFirestore(false),
  ]);

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const cleanType = input.type;
  const cleanSlug = input.channelSlug ? sanitizeSlug(input.channelSlug) || undefined : undefined;
  const cleanTitle = input.title.trim().slice(0, 120) || 'RESPECT ZONE';
  const cleanBody = input.body.trim().slice(0, 400) || cleanTitle;
  const cleanTitleEn = (input.titleEn || cleanTitle).trim().slice(0, 120);
  const cleanBodyEn = (input.bodyEn || cleanBody).trim().slice(0, 400);
  const safeUrl = sanitizeInternalUrl(
    input.url,
    cleanSlug ? `/${encodeURIComponent(cleanSlug)}` : '/?view=notifications'
  );
  const eventId = sanitizeSafeDocId(
    input.eventId ||
      `${cleanType}_${crypto.createHash('sha256').update(`${cleanType}|${cleanSlug || ''}|${cleanTitle}|${cleanBody.slice(0, 80)}|${Math.floor(now / 15_000)}`).digest('hex').slice(0, 18)}`
  );
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const typeRule = settingsCache.types[cleanType];
  if (!input.bypassGlobalToggle && (!settingsCache.masterEnabled || !typeRule?.enabled)) {
    const log: DeliveryLogEntry = {
      id: logId,
      eventId,
      type: cleanType,
      source: input.source,
      title: cleanTitle,
      body: cleanBody,
      url: safeUrl,
      channelSlug: cleanSlug,
      audience: input.audience,
      requiredPermission: input.requiredPermission,
      sent: 0,
      failed: 0,
      removed: 0,
      inAppCreated: 0,
      status: 'disabled',
      errorSummary: !settingsCache.masterEnabled ? 'Master notifications switch disabled' : `${cleanType} disabled in admin settings`,
      createdAt: nowIso,
    };
    await appendDeliveryLog(log);
    return { ok: true, log, sent: 0, failed: 0, removed: 0, inAppCreated: 0, disabled: true };
  }

  // Cooldown guard
  const cooldownMs = Math.max(0, (typeRule?.cooldownSec || 0) * 1000);
  const cooldownKey = `${cleanType}:${cleanSlug || input.audience}:${(input.targetUids || []).slice(0, 3).join(',')}`;
  if (!input.bypassCooldown && cooldownMs > 0) {
    const lastSentAt = cooldownMap.get(cooldownKey) || 0;
    if (lastSentAt > 0 && now - lastSentAt < cooldownMs) {
      const log: DeliveryLogEntry = {
        id: logId,
        eventId,
        type: cleanType,
        source: input.source,
        title: cleanTitle,
        body: cleanBody,
        url: safeUrl,
        channelSlug: cleanSlug,
        audience: input.audience,
        requiredPermission: input.requiredPermission,
        sent: 0,
        failed: 0,
        removed: 0,
        inAppCreated: 0,
        status: 'deduplicated',
        errorSummary: `Cooldown active (${typeRule.cooldownSec}s)`,
        createdAt: nowIso,
      };
      await appendDeliveryLog(log);
      return { ok: true, log, sent: 0, failed: 0, removed: 0, inAppCreated: 0, deduplicated: true };
    }
  }

  // Atomic cross-instance lock
  const lockAcquired = await claimExternalNotificationLock(eventId, {
    type: cleanType,
    ref: cleanSlug || input.audience,
  });
  if (!lockAcquired) {
    const log: DeliveryLogEntry = {
      id: logId,
      eventId,
      type: cleanType,
      source: input.source,
      title: cleanTitle,
      body: cleanBody,
      url: safeUrl,
      channelSlug: cleanSlug,
      audience: input.audience,
      requiredPermission: input.requiredPermission,
      sent: 0,
      failed: 0,
      removed: 0,
      inAppCreated: 0,
      status: 'deduplicated',
      errorSummary: 'Duplicate event suppressed by atomic lock',
      createdAt: nowIso,
    };
    await appendDeliveryLog(log);
    return { ok: true, log, sent: 0, failed: 0, removed: 0, inAppCreated: 0, deduplicated: true };
  }

  cooldownMap.set(cooldownKey, now);
  if (cooldownMap.size > 1000) {
    const first = cooldownMap.keys().next().value;
    if (first) cooldownMap.delete(first);
  }

  // Record in public feed for live/broadcast events
  if (cleanType === 'live' && cleanSlug) {
    recordLiveEventInFeed({
      id: eventId,
      slug: cleanSlug,
      displayName: cleanTitle.slice(0, 60),
      title: cleanBody.slice(0, 140),
      category: 'Live',
      viewersCount: 0,
      thumbnailUrl: input.image || '',
      detectedAt: nowIso,
    });
  } else if (cleanType === 'broadcast' || cleanType === 'community_post') {
    recordBroadcastInFeed({
      id: eventId,
      title: cleanTitle,
      body: cleanBody,
      url: safeUrl,
      type: cleanType === 'broadcast' ? 'broadcast' : 'system',
      ...(cleanSlug ? { channelSlug: cleanSlug } : {}),
      createdAt: nowIso,
    });
  }

  // Resolve target UIDs for in-app mirroring & push filtering
  let resolvedTargetUids: string[] = [];
  if (input.audience === 'user_uids') {
    resolvedTargetUids = Array.from(
      new Set((input.targetUids || []).filter((u) => typeof u === 'string' && u.length > 0 && u !== input.excludeUid))
    ).slice(0, 50);
  } else if (input.audience === 'staff_by_permission') {
    resolvedTargetUids = (await resolveStaffRecipientUids(input.requiredPermission)).filter(
      (u) => u !== input.excludeUid
    );
  }

  // Mirror in-app Firestore notification docs for targeted recipients when Admin SDK credentials exist
  let inAppCreated = 0;
  if (!input.skipInAppMirror && hasFirestoreAdminCredentials() && resolvedTargetUids.length > 0) {
    const safeNotifId = sanitizeSafeDocId(eventId);
    await Promise.all(
      resolvedTargetUids.slice(0, 40).map(async (uid) => {
        try {
          await adminUpsertFirestoreDoc(`users/${uid}/notifications`, safeNotifId, {
            id: safeNotifId,
            ownerId: uid,
            title: cleanTitle,
            body: cleanBody,
            type: cleanType,
            actionUrl: safeUrl,
            eventId: safeNotifId,
            ...(cleanSlug ? { channelSlug: cleanSlug } : {}),
            ...(input.reportDate ? { reportDate: input.reportDate.slice(0, 24) } : {}),
            isRead: false,
            createdAt: new Date(now),
          });
          inAppCreated += 1;
        } catch {
          // non-fatal per recipient
        }
      })
    );
  }

  // Filter Web Push subscriptions
  const targetUidSet = new Set(resolvedTargetUids);
  const subs = getSubscriptionsArray().filter((sub) => {
    if (input.excludeUid && sub.ownerUid === input.excludeUid) return false;
    if (input.audience === 'user_uids') {
      if (!sub.ownerUid || !targetUidSet.has(sub.ownerUid)) return false;
    } else if (input.audience === 'staff_by_permission') {
      const allowedByRole = hasStaffPermission(
        sub.ownerRole,
        sub.ownerEmail,
        sub.ownerPermissions,
        input.requiredPermission
      );
      if (!allowedByRole && !(sub.ownerUid && targetUidSet.has(sub.ownerUid))) return false;
    }
    return matchesSubscriptionTypePreference(sub, cleanType, cleanSlug);
  });

  const pushResult =
    subs.length > 0
      ? await dispatchWebPush(subs, (sub) => ({
          id: eventId,
          title: sub.lang === 'en' ? cleanTitleEn : cleanTitle,
          body: sub.lang === 'en' ? cleanBodyEn : cleanBody,
          url: safeUrl,
          tag: `rf-${cleanType}-${eventId}`.slice(0, 64),
          type: cleanType,
          ...(cleanSlug ? { channelSlug: cleanSlug } : {}),
          ...(input.image && input.image.startsWith('https://') ? { image: input.image } : {}),
          suppressWhenVisible: false,
        }))
      : { sent: 0, failed: 0, removed: 0, errors: [] as string[] };

  let status: DeliveryLogStatus;
  if (subs.length === 0 && inAppCreated === 0) {
    status = 'no_recipients';
  } else if (pushResult.sent > 0 && pushResult.failed === 0) {
    status = 'sent';
  } else if (pushResult.sent > 0 && pushResult.failed > 0) {
    status = 'partial';
  } else if (pushResult.failed > 0 && pushResult.sent === 0 && inAppCreated === 0) {
    status = 'failed';
  } else if (inAppCreated > 0 && subs.length === 0) {
    status = 'sent';
  } else {
    status = pushResult.failed > 0 ? 'failed' : 'no_recipients';
  }

  const log: DeliveryLogEntry = {
    id: logId,
    eventId,
    type: cleanType,
    source: input.source,
    title: cleanTitle,
    body: cleanBody,
    url: safeUrl,
    channelSlug: cleanSlug,
    audience: input.audience,
    ...(resolvedTargetUids.length > 0 ? { targetUids: resolvedTargetUids.slice(0, 30) } : {}),
    requiredPermission: input.requiredPermission,
    sent: pushResult.sent,
    failed: pushResult.failed,
    removed: pushResult.removed,
    inAppCreated,
    status,
    ...(pushResult.errors.length > 0 ? { errorSummary: pushResult.errors.join(' | ').slice(0, 260) } : {}),
    createdAt: nowIso,
  };
  await appendDeliveryLog(log);

  return {
    ok: true,
    log,
    sent: pushResult.sent,
    failed: pushResult.failed,
    removed: pushResult.removed,
    inAppCreated,
  };
}

export async function runPushSelfDiagnosis(params: {
  endpoint?: string;
  uid?: string;
  includeServerDetails?: boolean;
}): Promise<PushDiagnosticResult> {
  await Promise.all([
    hydrateNotificationRouterFromFirestore(false),
    hydratePushSubscriptionsFromFirestore(true),
  ]);

  const includeServerDetails = params.includeServerDetails === true;
  const vapid = getVapidPersistenceStatus();
  const matchedSub = params.endpoint ? getSubscriptionByEndpoint(params.endpoint) : null;
  const endpointRegistered = Boolean(matchedSub);
  const vapidKeyMatches = matchedSub
    ? !matchedSub.vapidKeyHash || matchedSub.vapidKeyHash === vapid.publicKeyHash
    : false;
  const ownerLinked = Boolean(matchedSub?.ownerUid && (!params.uid || matchedSub.ownerUid === params.uid));

  const checks: PushDiagnosticCheck[] = [];
  const recommendationsAr: string[] = [];
  const recommendationsEn: string[] = [];

  if (!includeServerDetails) {
    // Member-safe diagnostics: zero server internals, zero API paths, zero admin instructions
    checks.push({
      key: 'device_reg',
      status: endpointRegistered ? 'ok' : 'warn',
      labelAr: 'حالة تفعيل هذا الجهاز',
      labelEn: 'Device Notification Status',
      detailAr: endpointRegistered
        ? 'جهازك مسجل وجاهز لاستقبال الإشعارات.'
        : 'جهازك غير مفعّل بعد — اضغط "تفعيل إشعارات الهاتف".',
      detailEn: endpointRegistered
        ? 'Your device is active and ready to receive notifications.'
        : 'Notifications are not active on this device yet — tap Enable.',
    });
    if (!endpointRegistered) {
      recommendationsAr.push('اضغط زر "تفعيل إشعارات الهاتف" ثم وافق على السماح.');
      recommendationsEn.push('Tap Enable Phone Notifications and click Allow.');
    }

    if (endpointRegistered && !vapidKeyMatches) {
      checks.push({
        key: 'sync_status',
        status: 'warn',
        labelAr: 'تحديث ربط الإشعارات',
        labelEn: 'Notification Link Status',
        detailAr: 'يلزم إعادة تفعيل الإشعارات على هذا الجهاز لتحديث الربط.',
        detailEn: 'Please turn notifications off and back on to refresh this device.',
      });
      recommendationsAr.push('أوقف الإشعارات مؤقتاً ثم أعد تفعيلها لتحديث الربط على هاتفك.');
      recommendationsEn.push('Toggle notifications off and back on to refresh your device link.');
    } else if (endpointRegistered) {
      checks.push({
        key: 'sync_status',
        status: 'ok',
        labelAr: 'تحديث ربط الإشعارات',
        labelEn: 'Notification Link Status',
        detailAr: 'الربط محدّث ويعمل بشكل سليم.',
        detailEn: 'Your notification link is up to date.',
      });
    }

    checks.push({
      key: 'owner_link',
      status: ownerLinked ? 'ok' : 'warn',
      labelAr: 'ربط الجهاز بحسابك',
      labelEn: 'Account Link',
      detailAr: ownerLinked
        ? 'مرتبط بحسابك لاستقبال الرسائل الخاصة، المنشن، والردود.'
        : 'سجّل دخولك لتصلك إشعارات الرسائل الخاصة، المنشن، والردود.',
      detailEn: ownerLinked
        ? 'Linked to your account for DMs, mentions, and replies.'
        : 'Sign in to receive DMs, mentions, and reply notifications.',
    });
    if (!ownerLinked) {
      recommendationsAr.push('سجّل الدخول بحسابك ثم اضغط تفعيل الإشعارات لتصلك تنبيهات الخاص والمنشن والردود.');
      recommendationsEn.push('Sign in and enable notifications to receive DMs, mentions, and replies.');
    }

    if (matchedSub?.lastError) {
      checks.push({
        key: 'last_delivery',
        status: 'warn',
        labelAr: 'آخر محاولة تسليم',
        labelEn: 'Last Delivery Check',
        detailAr: 'تعذر تسليم آخر إشعار لهذا الجهاز — جرب إرسال إشعار تجريبي أو أعد التفعيل.',
        detailEn: 'The last alert could not reach this device — try sending a test or re-enabling.',
      });
    } else if (matchedSub?.lastDeliveryAt) {
      checks.push({
        key: 'last_delivery',
        status: 'ok',
        labelAr: 'آخر إشعار وصل لجهازك',
        labelEn: 'Last Delivered Alert',
        detailAr: `تم التسليم بنجاح بتاريخ ${new Date(matchedSub.lastDeliveryAt).toLocaleString('ar-SA')}.`,
        detailEn: `Delivered successfully at ${new Date(matchedSub.lastDeliveryAt).toLocaleString('en-US')}.`,
      });
    }

    return {
      ok: true,
      scope: 'user',
      checkedAt: new Date().toISOString(),
      checks,
      recommendationsAr,
      recommendationsEn,
      summary: {
        endpointRegistered,
        ownerLinked,
        ...(matchedSub?.lastDeliveryAt ? { lastDeliveryAt: matchedSub.lastDeliveryAt } : {}),
      },
    };
  }

  // Verified Admin-only full technical diagnostics
  const firestoreAdminReady = hasFirestoreAdminCredentials();
  const cronSecretConfigured = Boolean((process.env.CRON_SECRET || '').trim());
  const allSubs = getSubscriptionsArray();

  checks.push({
    key: 'vapid',
    status: vapid.persistent ? 'ok' : 'warn',
    labelAr: 'مفاتيح التشفير الثابتة (VAPID)',
    labelEn: 'Persistent VAPID Keys',
    detailAr: vapid.persistent
      ? 'ثابتة في بيئة الخادم ولن تتغير عند إعادة التشغيل.'
      : 'مؤقتة — عند إعادة تشغيل الخادم تتغير المفاتيح وتنقطع الإشعارات.',
    detailEn: vapid.persistent
      ? 'Configured persistently in server env.'
      : 'Using ephemeral keys — subscriptions break on cold start.',
  });
  if (!vapid.persistent) {
    recommendationsAr.push('أضف VAPID_PUBLIC_KEY و VAPID_PRIVATE_KEY في إعدادات Vercel لمنع فقدان اشتراكات الهواتف.');
    recommendationsEn.push('Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel env settings.');
  }

  checks.push({
    key: 'firestore_admin',
    status: firestoreAdminReady ? 'ok' : 'fail',
    labelAr: 'قاعدة بيانات الخادم (Firestore Admin)',
    labelEn: 'Server Firestore Persistence',
    detailAr: firestoreAdminReady
      ? 'متصلة — يتم حفظ الاشتراكات وسجل التسليم والإشعارات بشكل دائم.'
      : 'غير مفعلة — الخادم لا يستطيع حفظ الاشتراكات أو إرسال إشعارات الإدارة والمجتمع في الخلفية.',
    detailEn: firestoreAdminReady
      ? 'Connected — subscriptions, logs, and in-app alerts persist reliably.'
      : 'Not configured — add FIREBASE_SERVICE_ACCOUNT_JSON to enable persistent push.',
  });
  if (!firestoreAdminReady) {
    recommendationsAr.push('أضف FIREBASE_SERVICE_ACCOUNT_JSON في Vercel ليعمل إرسال الإشعارات وسجل التسليم بشكل دائم.');
    recommendationsEn.push('Set FIREBASE_SERVICE_ACCOUNT_JSON in Vercel for reliable background delivery.');
  }

  checks.push({
    key: 'device_reg',
    status: endpointRegistered ? 'ok' : 'fail',
    labelAr: 'تسجيل جهاز المسؤول الحالي على الخادم',
    labelEn: 'Current Admin Device Registered',
    detailAr: endpointRegistered
      ? 'هذا الهاتف/المتصفح مسجل وجاهز لاستقبال الإشعارات.'
      : 'هذا الجهاز غير مسجل بعد على الخادم — فعّل الإشعارات من صفحة الإشعارات في متصفح مستقل.',
    detailEn: endpointRegistered
      ? 'This device endpoint is active on the server.'
      : 'This device is not registered yet — enable notifications in a standalone browser.',
  });
  if (!endpointRegistered) {
    recommendationsAr.push('افتح الموقع في متصفح مستقل واضغط "تفعيل إشعارات الهاتف" لتسجيل جهازك.');
    recommendationsEn.push('Open the site in a standalone browser and enable phone notifications.');
  }

  checks.push({
    key: 'vapid_match',
    status: !endpointRegistered ? 'warn' : vapidKeyMatches ? 'ok' : 'fail',
    labelAr: 'تطابق مفتاح الجهاز مع الخادم',
    labelEn: 'VAPID Key Match',
    detailAr: !endpointRegistered
      ? 'بانتظار تسجيل الجهاز.'
      : vapidKeyMatches
        ? 'المفتاح متطابق تماماً.'
        : 'مفتاح الجهاز قديم — يجب إعادة ربط الإشعارات.',
    detailEn: !endpointRegistered
      ? 'Waiting for device registration.'
      : vapidKeyMatches
        ? 'Device key matches server key.'
        : 'Device key is outdated — resubscribe to refresh.',
  });
  if (endpointRegistered && !vapidKeyMatches) {
    recommendationsAr.push('أوقف الإشعارات ثم أعد تفعيلها لتحديث مفتاح التشفير على هذا الجهاز.');
    recommendationsEn.push('Disable and re-enable notifications to rotate this device key.');
  }

  checks.push({
    key: 'owner_link',
    status: ownerLinked ? 'ok' : 'warn',
    labelAr: 'ربط الجهاز بحساب الإدارة',
    labelEn: 'Account Binding (Staff Alerts)',
    detailAr: ownerLinked
      ? 'مرتبط بحسابك — ستصلك رسائل الخاص والمنشن وتنبيهات الإدارة.'
      : 'غير مرتبط بحساب مسجل — سجّل دخولك وفعّل الإشعارات لتصل تنبيهات الإدارة.',
    detailEn: ownerLinked
      ? 'Bound to your account for DMs, replies, and staff alerts.'
      : 'Sign in to bind this device to your account for staff alerts.',
  });

  checks.push({
    key: 'realtime_detection',
    status: settingsCache.lastKickWebhookAt || settingsCache.lastCronRunAt ? 'ok' : 'warn',
    labelAr: 'رصد البث المباشر الفوري',
    labelEn: 'Instant Live Stream Detection',
    detailAr: settingsCache.lastKickWebhookAt
      ? `آخر إشارة Webhook: ${settingsCache.lastKickWebhookAt}`
      : settingsCache.lastCronRunAt
        ? `آخر فحص تلقائي: ${settingsCache.lastCronRunAt}`
        : 'لم تصل بعد إشارة Webhook أو فحص تلقائي متكرر.',
    detailEn: settingsCache.lastKickWebhookAt
      ? `Last webhook: ${settingsCache.lastKickWebhookAt}`
      : settingsCache.lastCronRunAt
        ? `Last poll: ${settingsCache.lastCronRunAt}`
        : 'No webhook or fast poll recorded yet.',
  });
  if (!settingsCache.lastKickWebhookAt && !settingsCache.lastCronRunAt) {
    recommendationsAr.push('اربط Kick Webhook على /api/webhooks/kick أو شغّل فحص /api/cron/tick كل دقيقة.');
    recommendationsEn.push('Connect Kick Webhook to /api/webhooks/kick or poll /api/cron/tick every minute.');
  }

  if (matchedSub?.lastError) {
    checks.push({
      key: 'last_error',
      status: 'warn',
      labelAr: 'آخر نتيجة إرسال لهذا الجهاز',
      labelEn: 'Last Device Delivery Error',
      detailAr: matchedSub.lastError,
      detailEn: matchedSub.lastError,
    });
  }

  return {
    ok: true,
    scope: 'admin',
    checkedAt: new Date().toISOString(),
    checks,
    recommendationsAr,
    recommendationsEn,
    summary: {
      vapidPersistent: vapid.persistent,
      vapidSource: vapid.source,
      firestoreAdminReady,
      cronSecretConfigured,
      endpointRegistered,
      vapidKeyMatches,
      ownerLinked,
      activeSubscriptionsCount: allSubs.length,
      lastDeliveryAt: matchedSub?.lastDeliveryAt,
      lastError: matchedSub?.lastError,
      kickWebhookLastAt: settingsCache.lastKickWebhookAt,
      cronLastRunAt: settingsCache.lastCronRunAt,
    },
  };
}

export async function getAdminNotificationsOverview() {
  await Promise.all([
    hydrateNotificationRouterFromFirestore(false),
    hydratePushSubscriptionsFromFirestore(false),
  ]);
  const subs = getSubscriptionsArray();
  const vapid = getVapidPersistenceStatus();
  const dayAgoMs = Date.now() - 24 * 60 * 60_000;
  const recentLogs = deliveryLogsCache.filter((l) => Date.parse(l.createdAt) >= dayAgoMs);
  const sentToday = recentLogs.reduce((acc, l) => acc + l.sent, 0);
  const failedToday = recentLogs.reduce((acc, l) => acc + l.failed, 0);
  const totalAttempts = sentToday + failedToday;
  const successRate = totalAttempts > 0 ? Math.round((sentToday / totalAttempts) * 100) : 100;
  const staffDevicesCount = subs.filter(
    (s) => s.ownerRole === 'admin' || s.ownerRole === 'moderator' || s.ownerEmail?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  ).length;

  return {
    ok: true,
    settings: settingsCache,
    stats: {
      totalDevices: subs.length,
      linkedDevices: subs.filter((s) => Boolean(s.ownerUid)).length,
      staffDevices: staffDevicesCount,
      sentToday,
      failedToday,
      successRate,
      logsCount: deliveryLogsCache.length,
    },
    readiness: {
      vapidPersistent: vapid.persistent,
      vapidSource: vapid.source,
      vapidKeyHash: vapid.publicKeyHash,
      firestoreAdminReady: hasFirestoreAdminCredentials(),
      cronSecretConfigured: Boolean((process.env.CRON_SECRET || '').trim()),
      kickWebhookReady: true,
      kickWebhookPath: '/api/webhooks/kick',
      cronTickPath: '/api/cron/tick',
      lastKickWebhookAt: settingsCache.lastKickWebhookAt || null,
      lastKickWebhookEvent: settingsCache.lastKickWebhookEvent || null,
      lastCronRunAt: settingsCache.lastCronRunAt || null,
      lastCronLiveCount: settingsCache.lastCronLiveCount ?? null,
    },
  };
}

async function fetchKickPublicKeyPem(forceRefresh = false): Promise<string | null> {
  const now = Date.now();
  if (!forceRefresh && cachedKickPublicKeyPem && now - cachedKickPublicKeyAt < 6 * 60 * 60_000) {
    return cachedKickPublicKeyPem;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(KICK_PUBLIC_KEY_URL, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return cachedKickPublicKeyPem;
    const json = (await res.json()) as { data?: { public_key?: string } };
    const pem = json?.data?.public_key;
    if (typeof pem === 'string' && pem.includes('BEGIN PUBLIC KEY')) {
      cachedKickPublicKeyPem = pem;
      cachedKickPublicKeyAt = now;
      return pem;
    }
    return cachedKickPublicKeyPem;
  } catch {
    return cachedKickPublicKeyPem;
  } finally {
    clearTimeout(timer);
  }
}

function verifyKickSignature(
  pem: string,
  signatureB64: string,
  messageId: string,
  timestamp: string,
  rawBody: string
): boolean {
  try {
    const sigBuf = Buffer.from(signatureB64, 'base64');
    // Official Kick signed payload: `${Kick-Event-Message-Id}.${Kick-Event-Message-Timestamp}.${rawBody}`
    const canonical = `${messageId}.${timestamp}.${rawBody}`;
    const v1 = crypto.createVerify('RSA-SHA256');
    v1.update(canonical, 'utf8');
    v1.end();
    if (v1.verify(pem, sigBuf)) return true;

    // Secondary fallback only for raw-body test relays signed with the official Kick key
    const v2 = crypto.createVerify('RSA-SHA256');
    v2.update(rawBody, 'utf8');
    v2.end();
    return v2.verify(pem, sigBuf);
  } catch {
    return false;
  }
}

export async function verifyAndHandleKickWebhook(params: {
  rawBody: string;
  headers: Record<string, string | string[] | undefined>;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  await hydrateNotificationRouterFromFirestore(false);
  if (!settingsCache.kickWebhookEnabled) {
    return { status: 200, body: { ok: true, ignored: true, reason: 'webhook_disabled' } };
  }

  const getHeader = (name: string): string => {
    const val = params.headers[name.toLowerCase()];
    if (Array.isArray(val)) return String(val[0] || '').trim();
    return typeof val === 'string' ? val.trim() : '';
  };

  const signature = getHeader('kick-event-signature');
  const messageId = getHeader('kick-event-message-id');
  const timestamp = getHeader('kick-event-message-timestamp');
  const eventType = getHeader('kick-event-type');

  if (!signature || !messageId || !timestamp) {
    return { status: 401, body: { ok: false, error: 'Missing Kick webhook signature headers' } };
  }

  // Reject stale replay attempts (> 15 minutes skew if timestamp parses)
  const parsedTs = Date.parse(timestamp);
  if (Number.isFinite(parsedTs) && Math.abs(Date.now() - parsedTs) > 15 * 60_000) {
    return { status: 401, body: { ok: false, error: 'Expired webhook timestamp' } };
  }

  let pem = await fetchKickPublicKeyPem(false);
  if (!pem) {
    return { status: 503, body: { ok: false, error: 'Kick public key unavailable' } };
  }

  let valid = verifyKickSignature(pem, signature, messageId, timestamp, params.rawBody);
  if (!valid) {
    // Refresh Kick public key once in case of key rotation
    pem = await fetchKickPublicKeyPem(true);
    if (!pem || !verifyKickSignature(pem, signature, messageId, timestamp, params.rawBody)) {
      return { status: 401, body: { ok: false, error: 'Invalid Kick webhook signature' } };
    }
  }

  // Atomic idempotency check using Kick-Event-Message-Id
  const safeMsgId = sanitizeSafeDocId(`kickmsg_${messageId}`);
  const acquired = await claimExternalNotificationLock(safeMsgId, {
    type: 'kick_webhook',
    ref: eventType || 'unknown',
  });
  if (!acquired) {
    return { status: 200, body: { ok: true, deduplicated: true } };
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(params.rawBody || '{}') as Record<string, unknown>;
  } catch {
    return { status: 400, body: { ok: false, error: 'Malformed JSON body' } };
  }

  // Update webhook health metadata
  settingsCache.lastKickWebhookAt = new Date().toISOString();
  settingsCache.lastKickWebhookEvent = (eventType || 'unknown').slice(0, 80);
  safeWriteJson(SETTINGS_FILE, settingsCache);
  if (hasFirestoreAdminCredentials()) {
    void adminUpsertFirestoreDoc('notification_meta', 'platform_settings', {
      settingsJson: JSON.stringify(settingsCache),
      updatedAt: settingsCache.updatedAt,
    }).catch(() => {});
  }

  if (eventType === 'livestream.status.updated') {
    const isLive = payload.is_live === true;
    const broadcaster =
      payload.broadcaster && typeof payload.broadcaster === 'object'
        ? (payload.broadcaster as Record<string, unknown>)
        : {};
    const rawSlug =
      typeof broadcaster.channel_slug === 'string'
        ? broadcaster.channel_slug
        : typeof broadcaster.username === 'string'
          ? broadcaster.username
          : '';
    const slug = sanitizeSlug(rawSlug);

    if (isLive && slug) {
      let displayName =
        typeof broadcaster.username === 'string' && broadcaster.username.trim()
          ? broadcaster.username.trim().slice(0, 60)
          : slug;
      let streamTitle =
        typeof payload.title === 'string' && payload.title.trim()
          ? payload.title.trim().slice(0, 140)
          : 'بث مباشر على Kick!';
      let image = '';

      try {
        const enriched = await fetchKickChannelReal(slug);
        if (enriched.ok && enriched.channel) {
          displayName = enriched.channel.displayName || displayName;
          streamTitle = enriched.channel.title || streamTitle;
          image = enriched.channel.thumbnailUrl || enriched.channel.avatarUrl || '';
        }
      } catch {
        // non-fatal; still push immediately
      }

      const startedBucket =
        typeof payload.started_at === 'string' && Date.parse(payload.started_at) > 0
          ? `s${Math.floor(Date.parse(payload.started_at) / 60_000)}`
          : `b${Math.floor(Date.now() / (30 * 60_000))}`;

      const liveRule = settingsCache.types.live;
      const titleAr = applyTemplate(
        liveRule?.titleTemplateAr,
        { name: displayName, title: streamTitle, body: streamTitle, slug },
        `${displayName} بدأ البث المباشر الآن!`
      );
      const titleEn = applyTemplate(
        liveRule?.titleTemplateEn,
        { name: displayName, title: streamTitle, body: streamTitle, slug },
        `${displayName} is LIVE on Kick!`
      );

      const routeResult = await routeNotificationEvent({
        eventId: `live_${slug}_${startedBucket}`,
        type: 'live',
        source: 'webhook',
        title: titleAr,
        titleEn,
        body: streamTitle,
        bodyEn: streamTitle,
        url: `/${encodeURIComponent(slug)}`,
        channelSlug: slug,
        image,
        audience: 'channel_subscribers',
      });

      return {
        status: 200,
        body: {
          ok: true,
          eventType,
          slug,
          sent: routeResult.sent,
          deduplicated: Boolean(routeResult.deduplicated),
        },
      };
    }
  }

  return { status: 200, body: { ok: true, eventType: eventType || 'ignored' } };
}
