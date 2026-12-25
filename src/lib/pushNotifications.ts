import { auth } from '../lib/firebase';
import { Language, NotificationMode } from '../types';

const PUSH_ENDPOINT_STORAGE_KEY = 'rf_push_endpoint_v1';

export interface PushEnvironmentInfo {
  notificationSupported: boolean;
  pushSupported: boolean;
  serviceWorkerSupported: boolean;
  isIframe: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
  permission: NotificationPermission | 'unsupported';
}

export interface ServerPushPreferencesPayload {
  mode: NotificationMode;
  selectedSlugs: string[];
  adminBroadcasts: boolean;
  dailyReport24h: boolean;
  notifPosts?: boolean;
  notifMentions?: boolean;
  notifReplies?: boolean;
  notifDms?: boolean;
  notifAdminAlerts?: boolean;
  lang: Language;
}

export interface PushSyncStatus {
  registered: boolean;
  serverConfirmed: boolean;
  persistentVapid: boolean;
  ownerLinked: boolean;
}

export interface PushDiagnosticCheckItem {
  key: string;
  status: 'ok' | 'warn' | 'fail';
  labelAr: string;
  labelEn: string;
  detailAr: string;
  detailEn: string;
}

export interface PushDiagnosticReport {
  ok: boolean;
  scope?: 'user' | 'admin';
  checkedAt: string;
  checks: PushDiagnosticCheckItem[];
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
  testSend?: { ok: boolean; sent?: number; failed?: number; error?: string };
}

export type NotificationClientEventPayload =
  | { type: 'admin_request'; refId?: string; channelSlug?: string; title: string; body: string }
  | { type: 'admin_feedback'; refId?: string; title: string; body: string }
  | { type: 'dm'; refId?: string; targetUid: string; title: string; body: string }
  | { type: 'reply'; refId?: string; targetUid: string; title: string; body: string }
  | { type: 'mention'; refId?: string; targetUids: string[]; title: string; body: string }
  | { type: 'community_post'; refId?: string; title: string; body: string };

async function getOptionalAuthHeaders(): Promise<Record<string, string>> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) {
      return {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
    }
  } catch {
    // non-fatal; guest push remains supported
  }
  return { 'Content-Type': 'application/json' };
}

export function detectPushEnvironment(): PushEnvironmentInfo {
  if (typeof window === 'undefined') {
    return {
      notificationSupported: false,
      pushSupported: false,
      serviceWorkerSupported: false,
      isIframe: false,
      isIOS: false,
      isAndroid: false,
      isStandalone: false,
      permission: 'unsupported',
    };
  }

  const notificationSupported = 'Notification' in window;
  const serviceWorkerSupported = 'serviceWorker' in navigator;
  const pushSupported = serviceWorkerSupported && 'PushManager' in window && notificationSupported;
  let isIframe = false;
  try {
    isIframe = window.self !== window.top;
  } catch {
    isIframe = true;
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isAndroid = /Android/i.test(ua);
  const navWithStandalone = navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || navWithStandalone.standalone === true;

  return {
    notificationSupported,
    pushSupported,
    serviceWorkerSupported,
    isIframe,
    isIOS,
    isAndroid,
    isStandalone,
    permission: notificationSupported ? Notification.permission : 'unsupported',
  };
}

export function getSavedPushEndpoint(): string | null {
  try {
    return localStorage.getItem(PUSH_ENDPOINT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function savePushEndpoint(endpoint: string | null): void {
  try {
    if (endpoint) {
      localStorage.setItem(PUSH_ENDPOINT_STORAGE_KEY, endpoint);
    } else {
      localStorage.removeItem(PUSH_ENDPOINT_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const PUSH_PREFS_CACHE_NAME = 'rf-push-meta';
const PUSH_PREFS_CACHE_KEY = '/__rz_push_prefs';

async function savePrefsForServiceWorker(prefs: ServerPushPreferencesPayload): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(PUSH_PREFS_CACHE_NAME);
    await cache.put(
      PUSH_PREFS_CACHE_KEY,
      new Response(JSON.stringify(prefs), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
  } catch {
    // non-fatal
  }
}

export async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) {
      void existing.update().catch(() => {});
      await navigator.serviceWorker.ready;
      return existing;
    }
  } catch {
    // ignore and try direct registration
  }

  for (const swPath of ['/sw.js', '/sw-push.js']) {
    try {
      const reg = await navigator.serviceWorker.register(swPath, { scope: '/' });
      await navigator.serviceWorker.ready;
      return reg;
    } catch {
      // try next script path
    }
  }
  return null;
}

export async function getExistingPushSubscription(): Promise<PushSubscription | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) return null;
    const sub = await reg.pushManager.getSubscription();
    if (sub?.endpoint) {
      savePushEndpoint(sub.endpoint);
    }
    return sub;
  } catch {
    return null;
  }
}

export async function subscribeDeviceToWebPush(prefs: ServerPushPreferencesPayload): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  endpoint?: string;
  serverConfirmed?: boolean;
  persistentVapid?: boolean;
  ownerLinked?: boolean;
  reason?: string;
}> {
  const env = detectPushEnvironment();
  if (!env.notificationSupported) {
    return { ok: false, permission: 'unsupported', reason: 'notifications-unsupported' };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      return { ok: false, permission, reason: 'permission-request-failed' };
    }
  }
  if (permission !== 'granted') {
    return { ok: false, permission, reason: 'permission-denied' };
  }

  if (!env.pushSupported) {
    return { ok: true, permission, serverConfirmed: false, persistentVapid: false, reason: 'browser-notification-only' };
  }

  const reg = await registerPushServiceWorker();
  if (!reg) {
    return { ok: false, permission, reason: 'sw-unavailable' };
  }

  const keyRes = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
  if (!keyRes.ok) {
    return { ok: false, permission, reason: 'vapid-fetch-failed' };
  }
  const keyData = (await keyRes.json()) as { ok?: boolean; publicKey?: string };
  if (!keyData.ok || !keyData.publicKey) {
    return { ok: false, permission, reason: 'vapid-missing' };
  }

  const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
  const previousEndpoint = getSavedPushEndpoint() || undefined;
  let sub = await reg.pushManager.getSubscription();
  const oldSubEndpoint = sub?.endpoint || previousEndpoint;

  if (sub && sub.options && sub.options.applicationServerKey) {
    const existingBytes = new Uint8Array(sub.options.applicationServerKey);
    const sameLength = existingBytes.length === appServerKey.length;
    const sameKey = sameLength && existingBytes.every((b, idx) => b === appServerKey[idx]);
    if (!sameKey) {
      try {
        await sub.unsubscribe();
      } catch {
        // ignore unsubscribe errors before resubscribing
      }
      sub = null;
    }
  }

  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
      });
    } catch {
      return { ok: false, permission, reason: 'push-subscribe-failed' };
    }
  }

  await savePrefsForServiceWorker(prefs);

  const headers = await getOptionalAuthHeaders();
  const json = sub.toJSON();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      subscription: json,
      previousEndpoint: oldSubEndpoint && oldSubEndpoint !== sub.endpoint ? oldSubEndpoint : undefined,
      preferences: prefs,
    }),
  });
  if (!res.ok) {
    return { ok: false, permission, reason: 'server-subscribe-failed' };
  }

  const data = (await res.json()) as {
    serverConfirmed?: boolean;
    persistentVapid?: boolean;
    ownerLinked?: boolean;
  };
  savePushEndpoint(sub.endpoint);
  return {
    ok: true,
    permission,
    endpoint: sub.endpoint,
    serverConfirmed: data.serverConfirmed !== false,
    persistentVapid: Boolean(data.persistentVapid),
    ownerLinked: Boolean(data.ownerLinked),
  };
}

export async function syncDevicePushPreferences(prefs: ServerPushPreferencesPayload): Promise<PushSyncStatus> {
  await savePrefsForServiceWorker(prefs);
  try {
    const existing = await getExistingPushSubscription();
    const endpoint = existing?.endpoint || getSavedPushEndpoint();
    if (!endpoint) {
      return { registered: false, serverConfirmed: false, persistentVapid: false, ownerLinked: false };
    }
    const headers = await getOptionalAuthHeaders();
    const res = await fetch('/api/push/preferences', {
      method: 'POST',
      headers,
      body: JSON.stringify({ endpoint, preferences: prefs }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        found?: boolean;
        serverConfirmed?: boolean;
        persistentVapid?: boolean;
        ownerLinked?: boolean;
      };
      if (data.found === false && existing) {
        const reSubRes = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers,
          body: JSON.stringify({ subscription: existing.toJSON(), preferences: prefs }),
        });
        if (!reSubRes.ok) {
          return { registered: false, serverConfirmed: false, persistentVapid: false, ownerLinked: false };
        }
        const reData = (await reSubRes.json()) as {
          serverConfirmed?: boolean;
          persistentVapid?: boolean;
          ownerLinked?: boolean;
        };
        return {
          registered: true,
          serverConfirmed: reData.serverConfirmed !== false,
          persistentVapid: Boolean(reData.persistentVapid),
          ownerLinked: Boolean(reData.ownerLinked),
        };
      }
      return {
        registered: data.found !== false,
        serverConfirmed: Boolean(data.serverConfirmed),
        persistentVapid: Boolean(data.persistentVapid),
        ownerLinked: Boolean(data.ownerLinked),
      };
    }
    return { registered: false, serverConfirmed: false, persistentVapid: false, ownerLinked: false };
  } catch {
    return { registered: false, serverConfirmed: false, persistentVapid: false, ownerLinked: false };
  }
}

export async function runDevicePushDiagnostics(
  lang: Language,
  sendTest = false,
  scope: 'user' | 'admin' = 'user'
): Promise<PushDiagnosticReport | null> {
  try {
    const existing = await getExistingPushSubscription();
    const endpoint = existing?.endpoint || getSavedPushEndpoint() || undefined;
    const headers = await getOptionalAuthHeaders();
    const res = await fetch('/api/push/diagnose', {
      method: 'POST',
      headers,
      body: JSON.stringify({ endpoint, lang, sendTest, scope }),
    });
    if (!res.ok) return null;
    return (await res.json()) as PushDiagnosticReport;
  } catch {
    return null;
  }
}

export async function sendSelfTestPush(lang: Language): Promise<{ ok: boolean; error?: string }> {
  const existing = await getExistingPushSubscription();
  const endpoint = existing?.endpoint || getSavedPushEndpoint();
  if (!endpoint) {
    return { ok: false, error: 'not-subscribed' };
  }
  try {
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint, lang }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    return { ok: Boolean(data.ok), error: data.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'network-error' };
  }
}

export async function emitNotificationEvent(payload: NotificationClientEventPayload): Promise<void> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    await fetch('/api/notifications/event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking background alert trigger
  }
}

export async function unsubscribeDeviceFromWebPush(): Promise<void> {
  try {
    const sub = await getExistingPushSubscription();
    const endpoint = sub?.endpoint || getSavedPushEndpoint();
    if (endpoint) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
      }).catch(() => {});
    }
    if (sub) {
      await sub.unsubscribe().catch(() => {});
    }
  } finally {
    savePushEndpoint(null);
  }
}
