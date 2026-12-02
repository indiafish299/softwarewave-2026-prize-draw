/* The production build inserts the revision and exact asset list. */
const cachePrefix = 'expo-prize-draw:' + self.registration.scope + ':';
const cacheName = cachePrefix + '2fd61f6c65760746';
const files = ["./","./assets/Tooltip-CZbopDoR.js","./assets/index-CU96dYZY.css","./assets/index-DyTJ1qsU.js","./icons/icon-192.png","./icons/icon-512.png","./images/prize-celebration-cutout.png","./images/prize-celebration.png","./images/prizes/keyboard.jpg","./images/prizes/mouse.jpg","./images/prizes/octopus.jpg","./images/prizes/pen.jpg","./index.html","./manifest.webmanifest"];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files.map((file) => new Request(new URL(file, self.registration.scope), { cache: 'reload' })));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (request.mode === 'navigate') {
      return (await cache.match(new URL('./index.html', self.registration.scope))) || fetch(request);
    }
    return (await cache.match(request)) || fetch(request);
  })());
});
