/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { createHandlerBoundToURL } from 'workbox-precaching';
import { bumpAppBadge } from './lib/appBadge';

declare let self: ServiceWorkerGlobalScope;
declare const __BUILD_ID__: string;

interface SyncEvent extends ExtendableEvent {
  tag: string;
}
interface SyncManager {
  register(tag: string): Promise<void>;
}

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

clientsClaim();

const handler = createHandlerBoundToURL('index.html');
const navigationRoute = new NavigationRoute(handler, {
  allowlist: [/^\/test2\//],
  denylist: [/^\/test2\/auth\//, /\/rest\/v1\//, /\/auth\/v1\//],
});
registerRoute(navigationRoute);



registerRoute(
  /\/howTo\/.*\.mp4$/i,
  new CacheFirst({
    cacheName: 'howto-videos',
    plugins: [
      new ExpirationPlugin({ maxEntries: 15, maxAgeSeconds: 60 * 60 * 24 * 90 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  ({ url }) => url.hostname.includes('tile.openstreetmap.org'),
  new CacheFirst({
    cacheName: 'map-tiles',
    plugins: [
      new ExpirationPlugin({ maxEntries: 2000, maxAgeSeconds: 30 * 24 * 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  ({ url }) => url.hostname === 'elevation-tiles-prod.s3.amazonaws.com',
  new CacheFirst({
    cacheName: 'dem-tiles',
    plugins: [
      new ExpirationPlugin({ maxEntries: 2000, maxAgeSeconds: 30 * 24 * 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [200] }),
    ],
  })
);

registerRoute(
  ({ url }) => url.hostname === 'tiles.openfreemap.org' && url.pathname === '/planet',
  new NetworkFirst({
    cacheName: 'ofm-tilejson',
    networkTimeoutSeconds: 4,
    plugins: [new CacheableResponsePlugin({ statuses: [200] })],
  })
);

registerRoute(
  ({ url }) => url.hostname === 'tiles.openfreemap.org' && url.pathname !== '/planet',
  new CacheFirst({
    cacheName: 'ofm-tiles',
    plugins: [
      new ExpirationPlugin({ maxEntries: 4000, maxAgeSeconds: 30 * 24 * 60 * 60 }),
      new CacheableResponsePlugin({ statuses: [200] }),
    ],
  })
);


self.addEventListener('push', (event) => {
  let raw: Record<string, unknown> = {};
  try {
    raw = event.data ? event.data.json() : {};
  } catch {
    raw = {};
  }

  const notif = (raw.notification || {}) as Record<string, unknown>;
  const data = (raw.data || {}) as Record<string, unknown>;

  const title = (raw.title || data.title || notif.title || 'ADTMC') as string;
  const body = (raw.body || data.body || notif.body || '') as string;
  const url = (raw.url || data.url || notif.url || '/test2/?view=admin') as string;
  const tag = typeof data.tag === 'string' ? data.tag : null;

  const options: NotificationOptions & { renotify?: boolean } = {
    body,
    icon: '/test2/icon-192.png',
    badge: '/test2/icon-144.png',
    data: { url },
    tag: tag ?? 'adtmc-push',
    ...(tag ? { renotify: true } : {}),
  };

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clients) => {
        const visibleClients = clients.filter(
          (c) => c.visibilityState === 'visible'
        );
        if (visibleClients.length > 0) {
          visibleClients.forEach((c) =>
            c.postMessage({ type: 'PUSH_RECEIVED', title, body: options.body, url: options.data?.url })
          );
          return;
        }
        const shown = self.registration.showNotification(title, options);
        if (!url.includes('view=messages')) return shown;
        const badged = bumpAppBadge()
          .then(() => clients.forEach((c) => c.postMessage({ type: 'BADGE_SYNC' })))
          .catch(() => { });
        return Promise.all([shown, badged]).then(() => undefined);
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = (event.notification.data?.url as string) || '/test2/?view=admin';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes('/test2/') && 'focus' in client) {
          client.postMessage({ type: 'NOTIFICATION_CLICK', url: targetUrl });
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});


(self as any).addEventListener('sync', (event: SyncEvent) => {
  if (event.tag === 'signal-outbound-flush') {
    event.waitUntil(
      import('./lib/signal/swFlush').then(m => m.flushOutboundQueue())
    );
  }
});

const SW_META_CACHE = 'sw-meta';
const SW_BUILD_KEY = 'build-id';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SW_META_CACHE).then(cache =>
      cache.match(SW_BUILD_KEY).then(entry => {
        if (!entry) self.skipWaiting();
      })
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all([
    caches.open(SW_META_CACHE).then(cache =>
      cache.put(SW_BUILD_KEY, new Response(__BUILD_ID__, {
        headers: { 'Content-Type': 'text/plain' },
      }))
    ),
    caches.delete('supabase-api-cache'),
    caches.delete('supabase-storage-cache'),
  ]));
});


self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }

  if (event.data && event.data.type === 'QUEUE_UPDATED') {
    if ('sync' in self.registration) {
      (self.registration as ServiceWorkerRegistration & { sync: SyncManager })
        .sync.register('signal-outbound-flush').catch(() => { });
    } else {
      import('./lib/signal/swFlush').then(m => m.flushOutboundQueue()).catch(() => { });
    }
  }
});
