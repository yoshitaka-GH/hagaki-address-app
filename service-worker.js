const CACHE = 'hagaki-web-20261211j';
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
  event.respondWith(fetch(event.request).then(response => {
    const copy = response.clone();
    caches.open(CACHE).then(cache => cache.put(event.request, copy));
    return response;
  }).catch(() => caches.match(event.request).then(response => response || caches.match('./index.html'))));
});
