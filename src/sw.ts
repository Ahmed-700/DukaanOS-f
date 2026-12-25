/// <reference lib="webworker" />
import { openDB } from 'idb';
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope;

/* ---------------------------------------------------------------- inbound Web Share Target
 * Registered FIRST so it wins for POST /share-target (Workbox routes only match GET).
 * Files go into the separate `dukaanos-share` IndexedDB; the app's staging page decides what,
 * if anything, gets uploaded. Nothing leaves the device from here. */
const SHARE_MAX_FILES = 5;
const SHARE_MAX_BYTES = 25 * 1024 * 1024;

async function handleShareTarget(request: Request): Promise<Response> {
  try {
    const form = await request.formData();
    const files = form
      .getAll('media')
      .filter((f): f is File => f instanceof File && f.type.startsWith('image/') && f.size <= SHARE_MAX_BYTES)
      .slice(0, SHARE_MAX_FILES);
    const text = [form.get('title'), form.get('text')].filter((v) => typeof v === 'string' && v).join(' ').slice(0, 300) || null;
    const db = await openDB('dukaanos-share', 1, {
      upgrade(d) {
        d.createObjectStore('inbox', { keyPath: 'id' });
      },
    });
    for (const f of files) {
      await db.put('inbox', { id: crypto.randomUUID(), blob: f, name: f.name.slice(0, 120), type: f.type, text, at: Date.now() });
    }
    db.close();
    return Response.redirect(`/share-target?staged=${files.length}`, 303);
  } catch {
    return Response.redirect('/share-target?error=1', 303);
  }
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.origin === self.location.origin && url.pathname === '/share-target') {
    event.respondWith(handleShareTarget(event.request));
  }
});

/* ---------------------------------------------------------------- app shell (offline) */
clientsClaim();
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// SPA navigations → cached index.html. API calls are NEVER cached by the SW (tenant data
// lives in IndexedDB and is wiped on sign-out).
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }));

// Urdu font: not precached for everyone; cached on first use for people who choose Urdu.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !/\/assets\/noto-nastaliq-[^/]+\.woff2$/.test(url.pathname)) return;
  event.respondWith(
    caches.open('urdu-font').then(async (cache) => {
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const res = await fetch(event.request);
      if (res.ok) void cache.put(event.request, res.clone());
      return res;
    }),
  );
});

// Product photos (public Supabase Storage URLs that never change at a given address):
// cache-first so the counter grid shows them instantly and offline. Kept to the newest 500.
const PHOTO_CACHE = 'product-images';
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.includes('/storage/v1/object/public/product-images/')) return;
  event.respondWith(
    caches.open(PHOTO_CACHE).then(async (cache) => {
      const hit = await cache.match(event.request);
      if (hit) return hit;
      const res = await fetch(event.request);
      if (res.ok || res.type === 'opaque') {
        await cache.put(event.request, res.clone());
        const keys = await cache.keys();
        if (keys.length > 500) await Promise.all(keys.slice(0, keys.length - 500).map((k) => cache.delete(k)));
      }
      return res;
    }),
  );
});

// Fonts are self-hosted and precached above. Drop the caches older versions kept for Google Fonts.
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all(['google-fonts-css', 'google-fonts'].map((n) => caches.delete(n))));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

/* ---------------------------------------------------------------- Web Push
 * Custom `sound` in showNotification() is non-standard and ignored by most browsers/OSes,
 * so: (1) if a DukaanOS window is open we postMessage it and the page plays the bundled
 * chime via <audio>/Web Audio, and mark the notification silent to avoid a double sound;
 * (2) otherwise the OS's default notification sound/vibration is the graceful fallback. */
interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  kind?: string;
  sound?: string;
}

self.addEventListener('push', (event) => {
  let data: PushPayload = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const visible = windows.some((c) => c.visibilityState === 'visible');
      windows.forEach((c) => c.postMessage({ type: 'PUSH_ALERT', payload: data }));
      const options: NotificationOptions & Record<string, unknown> = {
        body: data.body ?? '',
        tag: data.tag ?? 'dukaanos',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        data: { url: data.url ?? '/' },
        silent: visible,
        renotify: true,
        vibrate: [80, 40, 80],
        requireInteraction: data.kind === 'proof_submitted',
        sound: data.sound ?? '/sounds/dukaanos-alert.wav',
      };
      await self.registration.showNotification(data.title ?? 'DukaanOS', options);
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data as { url?: string } | undefined)?.url ?? '/';
  // Only ever open same-origin paths from a notification.
  const target = new URL(raw.startsWith('/') ? raw : '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        if ('navigate' in existing) await (existing as WindowClient).navigate(target).catch(() => undefined);
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
