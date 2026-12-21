// RESPECT LIVE — Background Web Push & Deep-Link Notification Handler

self.addEventListener('push', (event) => {
  let payload = {
    title: 'RESPECT LIVE',
    body: 'بث مباشر جديد متاح الآن!',
    url: '/?view=notifications',
    tag: 'respect-live-alert',
    channelSlug: '',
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

  const targetUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/')
      ? payload.url
      : payload.channelSlug
        ? `/?channel=${encodeURIComponent(payload.channelSlug)}`
        : '/?view=notifications';

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/notification-badge.png',
    tag: payload.tag || 'respect-live-alert',
    renotify: true,
    dir: 'auto',
    data: {
      url: targetUrl,
      channelSlug: payload.channelSlug || '',
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title || 'RESPECT LIVE', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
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
