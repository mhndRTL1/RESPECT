// RESPECT ZONE — Modern Background Web Push & Deep-Link Notification Handler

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

  const slug = typeof payload.channelSlug === 'string' ? payload.channelSlug.trim().toLowerCase() : '';
  const targetUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/')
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

  if (typeof payload.image === 'string' && payload.image.startsWith('/')) {
    options.image = payload.image;
  }

  event.waitUntil(self.registration.showNotification(payload.title || 'RESPECT ZONE', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') {
    return;
  }

  const rawUrl =
    (event.notification.data && event.notification.data.url) || '/?view=notifications';
  const targetUrl = typeof rawUrl === 'string' && rawUrl.startsWith('/') ? rawUrl : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      const origin = self.location.origin;
      const fullUrl = new URL(targetUrl, origin).href;
      for (const client of windowClients) {
        if (client.url.startsWith(origin) && 'focus' in client) {
          return client.navigate(fullUrl).then((navigated) => (navigated || client).focus());
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullUrl);
      }
      return undefined;
    })
  );
});
