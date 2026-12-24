// RESPECT ZONE — Reliable Background Web Push & Deep-Link Notification Handler

const ALLOWED_IMAGE_HOSTS = [
  'images.kick.com',
  'files.kick.com',
  'web.kick.com',
  'kick.com',
];

function isSafePushImageUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_IMAGE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'RESPECT ZONE',
    body: 'بث مباشر جديد متاح الآن!',
    url: '/?view=notifications',
    tag: 'respect-zone-alert',
    channelSlug: '',
    type: 'system',
    image: '',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    }
  } catch {
    try {
      const text = event.data ? event.data.text() : '';
      if (text) payload.body = text;
    } catch {
      // keep default payload
    }
  }

  const slug =
    typeof payload.channelSlug === 'string'
      ? payload.channelSlug.trim().toLowerCase()
      : '';
  const targetUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/') && !payload.url.startsWith('//')
      ? payload.url
      : slug
        ? `/${encodeURIComponent(slug)}`
        : '/?view=notifications';

  const isLive = payload.type === 'live' || Boolean(slug);
  const actions = isLive
    ? [
        { action: 'open', title: 'شاهد الآن' },
        { action: 'dismiss', title: 'إغلاق' },
      ]
    : [
        { action: 'open', title: 'فتح' },
        { action: 'dismiss', title: 'إغلاق' },
      ];

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/notification-badge.png',
    tag: payload.tag || 'respect-zone-alert',
    renotify: true,
    vibrate: [120, 60, 120],
    dir: 'auto',
    actions,
    data: {
      url: targetUrl,
      channelSlug: slug,
    },
  };

  if (isSafePushImageUrl(payload.image)) {
    options.image = payload.image.trim();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'RESPECT ZONE', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') {
    return;
  }

  const rawUrl =
    (event.notification.data && event.notification.data.url) || '/?view=notifications';
  const targetUrl =
    typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//')
      ? rawUrl
      : '/?view=notifications';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      const origin = self.location.origin;
      const fullUrl = new URL(targetUrl, origin).href;
      for (const client of windowClients) {
        if (client.url.startsWith(origin) && 'focus' in client) {
          try {
            const navigated = 'navigate' in client ? await client.navigate(fullUrl) : client;
            if (navigated && 'focus' in navigated) {
              return navigated.focus();
            }
          } catch {
            // Fallback to postMessage + focus
            try {
              client.postMessage({ type: 'RZ_NAVIGATE', url: targetUrl });
            } catch {
              // ignore
            }
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keyRes = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
        if (!keyRes.ok) return;
        const keyData = await keyRes.json();
        if (!keyData || !keyData.publicKey) return;
        const padding = '='.repeat((4 - (keyData.publicKey.length % 4)) % 4);
        const base64 = (keyData.publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const raw = atob(base64);
        const keyBytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i += 1) keyBytes[i] = raw.charCodeAt(i);
        const newSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes.buffer,
        });
        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: newSub.toJSON(), preferences: { mode: 'all', adminBroadcasts: true, dailyReport24h: true, lang: 'ar' } }),
        });
      } catch {
        // Silent recovery attempt
      }
    })()
  );
});
