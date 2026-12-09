/* Change VERSION whenever any shell file changes. Never cache personal data or weather requests. */
const PREFIX = `personal-hub-shell:${new URL(self.registration.scope).pathname}:`;
const VERSION = `${PREFIX}v38`;
const FILES = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './src/app.js', './src/domain.js', './src/schema.js', './src/storage.js', './src/completion-storage.js',
  './src/activity-alarms.js',
  './src/platform.js', './src/weather.js', './src/activity-icons.js', './src/spending-view.js', './src/receipt-sync.js', './src/inventory-art.js',
  ...['apple.png', 'avocado.png', 'banana.png', 'beans.png', 'carrot.png', 'cookie.png', 'cracker.png', 'cucumber.png',
    'curry.png', 'fish.png', 'jar.png', 'kimchi.png', 'lettuce.png', 'milk.png', 'noodles.png', 'oil.png', 'pet.png',
    'potato.png', 'rice.png', 'sauce.png', 'seasoning.png', 'snack.png', 'softener.png', 'takuan.jpg', 'water.png',
    'zucchini.png', 'LICENSE.txt', 'CREDITS.md'].map(file => `./assets/inventory/${file}`),
  './assets/icon.svg', './assets/icon-192.png', './assets/icon-512.png', './assets/apple-touch-icon.png', './assets/ambient-lake.webp',
  './assets/activity-walk.webp', './assets/activity-book.webp', './assets/activity-meal.webp', './assets/activity-cook.webp',
  './assets/activity-basket.webp', './assets/activity-plant.webp', './assets/activity-language.webp', './assets/activity-stats.webp',
  './assets/activity-ball.webp', './assets/activity-game.webp', './assets/activity-media.webp', './assets/activity-paw.webp',
  './assets/activity-briefcase.webp', './assets/activity-heart.webp', './assets/activity-wheel.webp', './assets/activity-layers.webp'
];
const SHELL_URLS = new Set(FILES.map(file => new URL(file, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(FILES.map(file => new Request(new URL(file, self.registration.scope), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Restrict cleanup to this app on a GitHub Pages origin shared with other projects.
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== VERSION).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url), scope = new URL(self.registration.scope);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // Keep the active document and modules on the same shell version, even while online.
  if (request.mode === 'navigate' && (url.pathname === scope.pathname || url.pathname === new URL('./index.html', scope).pathname)) {
    event.respondWith(caches.open(VERSION).then(async cache => (await cache.match(new URL('./index.html', scope))) || fetch(request)));
  } else if (SHELL_URLS.has(url.href)) {
    event.respondWith(caches.open(VERSION).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
