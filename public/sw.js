/*
 * Vasantham Online service worker.
 *
 * - Pages: network first, so prices and stock are always fresh; falls back to the
 *   last copy of the page, then to /offline when there is no connection.
 * - Build assets (/_next/static), icons, fonts and product images: cached and
 *   served from the cache, refreshed in the background.
 * - API calls, admin, checkout, account and payment pages are never cached.
 *
 * Bump VERSION to drop old caches after a change to this file.
 */
const VERSION = 'v1';
const PAGE_CACHE = `vasantham-pages-${VERSION}`;
const ASSET_CACHE = `vasantham-assets-${VERSION}`;
const OFFLINE_URL = '/offline';
const PRECACHE = [OFFLINE_URL, '/', '/icons/icon-192.png', '/logo.png'];

const NEVER_CACHE = [/^\/api\//, /^\/admin/, /^\/checkout/, /^\/account/, /^\/order-success/, /^\/login/, /^\/register/, /^\/forgot-password/];
const MAX_PAGES = 40;
const MAX_ASSETS = 200;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(PAGE_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('vasantham-') && key !== PAGE_CACHE && key !== ASSET_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).then(() => trim(PAGE_CACHE, MAX_PAGES));
    }
    return response;
  } catch {
    return (await cache.match(request)) || (await cache.match(OFFLINE_URL)) || Response.error();
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') {
        cache.put(request, response.clone()).then(() => trim(ASSET_CACHE, MAX_ASSETS));
      }
      return response;
    })
    .catch(() => cached);
  return cached || refresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin && NEVER_CACHE.some((re) => re.test(url.pathname))) return;

  if (request.mode === 'navigate' && sameOrigin) {
    event.respondWith(networkFirstPage(request));
    return;
  }

  const isStaticAsset =
    (sameOrigin &&
      (url.pathname.startsWith('/_next/static/') ||
        url.pathname.startsWith('/_next/image') ||
        url.pathname.startsWith('/icons/') ||
        /\.(png|jpe?g|webp|avif|svg|ico|woff2?)$/.test(url.pathname))) ||
    url.hostname === 'res.cloudinary.com' ||
    url.hostname === 'images.unsplash.com' ||
    url.hostname === 'fonts.gstatic.com' ||
    url.hostname === 'fonts.googleapis.com';

  if (isStaticAsset) event.respondWith(staleWhileRevalidate(request));
});
