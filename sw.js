/* The production build inserts the revision and exact asset list. */
const cachePrefix = 'expo-prize-draw:' + self.registration.scope + ':';
const cacheName = cachePrefix + '743390d54bf30697';
const files = ["./","./assets/Tooltip-_TsfsfJg.js","./assets/index-BR3tPvWP.css","./assets/index-CUKGLcaw.js","./icons/icon-192.png","./icons/icon-512.png","./images/characters/meister-game.png","./images/characters/meister-school.png","./images/characters/meister-sw.png","./images/prize-celebration-cutout.png","./images/prize-celebration.png","./images/prizes/keyboard.jpg","./images/prizes/mouse.jpg","./images/prizes/octopus.jpg","./images/prizes/pen.jpg","./index.html","./manifest.webmanifest"];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files.map((file) => new Request(new URL(file, self.registration.scope), { cache: 'reload' })));
    await self.skipWaiting();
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
      const indexUrl = new URL('./index.html', self.registration.scope);
      try {
        const fresh = await fetch(request, { cache: 'no-cache' });
        if (fresh && fresh.ok) await cache.put(indexUrl, fresh.clone());
        return fresh;
      } catch {
        return (await cache.match(indexUrl)) || Response.error();
      }
    }
    return (await cache.match(request)) || fetch(request);
  })());
});
