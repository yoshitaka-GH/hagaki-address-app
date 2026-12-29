const CACHE = 'hagaki-web-20261211s';
const FILES = [
  './', './index.html', './styles.css', './app.js', './xlsx-reader.js', './manifest.webmanifest',
  './assets/icons/app-icon.svg', './assets/backgrounds/winter-nandina.png',
  './assets/backgrounds/winter-camellia.png', './assets/backgrounds/white-plum.png',
  './assets/backgrounds/reference-newyear-card.png'
];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.searchParams.has('app-update-check')) return;
  const options = event.request.mode === 'navigate' ? { cache: 'no-cache' } : undefined;
  event.respondWith(fetch(event.request, options).then(response => {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(event.request, copy));
    return response;
  }).catch(() => caches.match(event.request).then(response => response || caches.match('./index.html'))));
});
