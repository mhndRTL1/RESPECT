import { Language, NotificationMode } from '../types';

const PUSH_ENDPOINT_STORAGE_KEY = 'rf_push_endpoint_v1';

export interface PushEnvironmentInfo {
  notificationSupported: boolean;
  pushSupported: boolean;
  serviceWorkerSupported: boolean;
  isIframe: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  permission: NotificationPermission | 'unsupported';
}

export interface ServerPushPreferencesPayload {
  mode: NotificationMode;
  selectedSlugs: string[];
  adminBroadcasts: boolean;
  dailyReport24h: boolean;
  lang: Language;
}

export function detectPushEnvironment(): PushEnvironmentInfo {
  if (typeof window === 'undefined') {
    return {
      notificationSupported: false,
      pushSupported: false,
      serviceWorkerSupported: false,
      isIframe: false,
      isIOS: false,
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
  const navWithStandalone = navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || navWithStandalone.standalone === true;

  return {
    notificationSupported,
    pushSupported,
    serviceWorkerSupported,
    isIframe,
    isIOS,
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
      // Refresh SW in background so updated /sw-push.js rules take effect
      void existing.update().catch(() => {});
      await navigator.serviceWorker.ready;
      return existing;
    }
  } catch {
    // ignore and try direct registration
  }

  // Register Workbox /sw.js in production if present, otherwise register lightweight /sw-push.js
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
    return { ok: true, permission, reason: 'browser-notification-only' };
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

  // Check if existing subscription uses an outdated/mismatched VAPID key
  if (sub && sub.options && sub.options.applicationServerKey) {
    const existingBytes = new Uint8Array(sub.options.applicationServerKey);
    const sameLength = existingBytes.length === appServerKey.length;
    const sameKey =
      sameLength && existingBytes.every((b, idx) => b === appServerKey[idx]);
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

  const json = sub.toJSON();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscription: json,
      previousEndpoint: oldSubEndpoint && oldSubEndpoint !== sub.endpoint ? oldSubEndpoint : undefined,
      preferences: prefs,
    }),
  });
  if (!res.ok) {
    return { ok: false, permission, reason: 'server-subscribe-failed' };
  }

  savePushEndpoint(sub.endpoint);
  return { ok: true, permission, endpoint: sub.endpoint };
}

export async function syncDevicePushPreferences(prefs: ServerPushPreferencesPayload): Promise<boolean> {
  await savePrefsForServiceWorker(prefs);
  try {
    const existing = await getExistingPushSubscription();
    const endpoint = existing?.endpoint || getSavedPushEndpoint();
    if (!endpoint) return false;
    const res = await fetch('/api/push/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint, preferences: prefs }),
    });
    if (res.ok) {
      const data = (await res.json()) as { found?: boolean };
      if (data.found === false && existing) {
        const reSubRes = await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: existing.toJSON(), preferences: prefs }),
        });
        return reSubRes.ok;
      }
      return data.found !== false;
    }
    return false;
  } catch {
    return false;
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
