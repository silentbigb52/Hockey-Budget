/* Service worker: lets Hockey Budget open without an internet connection and be installed
 * on phones and computers. It only runs when the app is served over https:// (or localhost),
 * not when index.html is opened straight from a folder.
 *
 * IMPORTANT when publishing changes: installed copies keep using the files cached here until
 * this file changes. After editing ANY app file, bump CACHE_VERSION (v1 -> v2 ...), keep
 * APP_FILES in sync with the files the app loads, and upload everything again.
 */
'use strict';

const CACHE_VERSION = 'v5';
const CACHE_PREFIX = 'hockey-budget-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// './' is the app page itself (index.html as served by the host).
const APP_FILES = [
  './',
  'manifest.webmanifest',
  'css/styles.css',
  'js/utils.js',
  'js/theme.js',
  'js/vendor/chart.umd.min.js',
  'js/calc.js',
  'js/store.js',
  'js/sample.js',
  'js/ui.js',
  'js/charts.js',
  'js/forms.js',
  'js/pages/dashboard.js',
  'js/pages/players.js',
  'js/pages/expenses.js',
  'js/pages/plans.js',
  'js/pages/years.js',
  'js/pages/travel.js',
  'js/pages/settings.js',
  'js/app.js',
  'assets/icon.svg',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'assets/apple-touch-icon.png',
];

const APP_URL = new URL('./', self.location.href).href;
const INDEX_URL = new URL('index.html', self.location.href).href;

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    APP_FILES.map(async (file) => {
      // 'reload' skips the browser's HTTP cache so a new version never stores stale copies.
      const response = await fetch(new Request(file, { cache: 'reload' }));
      if (!response.ok) throw new Error(`Could not cache ${file} (${response.status})`);
      // Browsers refuse redirected responses for page loads, so keep a plain copy instead.
      const copy = response.redirected
        ? new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers: response.headers })
        : response;
      await cache.put(file, copy);
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function fromCache(request) {
  return caches.open(CACHE_NAME).then((cache) => cache.match(request, { ignoreSearch: true }));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Never touch requests to other sites.
  if (url.origin !== self.location.origin) return;

  const isNavigation = request.mode === 'navigate';
  const page = url.origin + url.pathname;
  const target = isNavigation && (page === APP_URL || page === INDEX_URL) ? APP_URL : request;

  // Cache first (fast, and works offline), then the network. Offline page loads fall back to the app.
  event.respondWith(
    fromCache(target).then(
      (cached) =>
        cached ||
        fetch(request).catch((error) => {
          if (isNavigation) return fromCache(APP_URL).then((app) => app || Promise.reject(error));
          throw error;
        })
    )
  );
});
