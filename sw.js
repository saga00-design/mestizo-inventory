const CACHE = 'mestizo-__BUILD__';
const ASSETS = /* __PRECACHE__ */ [];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(path=>new Request(path,{cache:'reload'})))));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('mestizo-') && key !== CACHE)
      .map(key => caches.delete(key)))),
  ]));
});
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request,{cache:'no-store'}).catch(() => caches.open(CACHE).then(cache => cache.match('/'))));
    return;
  }
  if (ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname, { ignoreVary: true }))
      .then(response => response || fetch(request)));
  }
});
