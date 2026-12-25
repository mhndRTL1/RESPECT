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

  const isLive = payload.type === 'live' || Boolean(slug && payload.type !== 'admin_request');
  const isAdminAlert = payload.type === 'admin_request' || payload.type === 'admin_feedback';
  const isCommunity =
    payload.type === 'dm' ||
    payload.type === 'mention' ||
    payload.type === 'reply' ||
    payload.type === 'community_post';
  const actions = isLive
    ? [
        { action: 'open', title: 'شاهد الآن' },
        { action: 'dismiss', title: 'إغلاق' },
      ]
    : isAdminAlert
      ? [
          { action: 'open', title: 'عرض الطلب' },
          { action: 'dismiss', title: 'إغلاق' },
        ]
      : isCommunity
        ? [
            { action: 'open', title: payload.type === 'dm' ? 'فتح المحادثة' : 'فتح المجتمع' },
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
    // renotify: false guarantees duplicate pushes with the same tag NEVER buzz or stack again
    renotify: false,
    timestamp: Date.now(),
    vibrate: [120, 60, 120],
    dir: 'auto',
    actions,
    data: {
      id: typeof payload.id === 'string' ? payload.id : '',
      url: targetUrl,
      channelSlug: slug,
      type: payload.type || 'system',
    },
  };

  if (isSafePushImageUrl(payload.image)) {
    options.image = payload.image.trim();
  }

  event.waitUntil(
    (async () => {
      // Inform any open windows so they record this notification ID immediately and never duplicate toasts
      try {
        const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of windowClients) {
          try {
            client.postMessage({
              type: 'RZ_PUSH_RECEIVED',
              id: typeof payload.id === 'string' ? payload.id : '',
              tag: options.tag,
              notifType: payload.type || 'system',
              channelSlug: slug,
            });
          } catch {
            // ignore client message errors
          }
        }
      } catch {
        // ignore matchAll errors
      }
      await self.registration.showNotification(payload.title || 'RESPECT ZONE', options);
    })()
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

        // Preserve user's saved notification preferences instead of resetting to defaults
        let savedPrefs = {
          mode: 'all',
          selectedSlugs: [],
          adminBroadcasts: true,
          dailyReport24h: true,
          notifPosts: true,
          notifMentions: true,
          notifReplies: true,
          notifDms: true,
          notifAdminAlerts: true,
          lang: 'ar',
        };
        try {
          const cache = await caches.open('rf-push-meta');
          const cached = await cache.match('/__rz_push_prefs');
          if (cached) {
            const parsed = await cached.json();
            if (parsed && typeof parsed === 'object') {
              savedPrefs = { ...savedPrefs, ...parsed };
            }
          }
        } catch {
          // keep safe defaults if cache unavailable
        }

        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: newSub.toJSON(),
            previousEndpoint: event.oldSubscription ? event.oldSubscription.endpoint : undefined,
            preferences: savedPrefs,
          }),
        });
      } catch {
        // Silent recovery attempt
      }
    })()
  );
});
