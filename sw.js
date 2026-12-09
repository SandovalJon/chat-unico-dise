/* Chat único Dise — service worker
   Cachea el cascarón de la app (página, manifest, iconos) y las librerías CDN
   (mqtt.js y Firebase) para que la app abra instalada aunque falle la red.
   El tráfico en vivo (MQTT por wss y la autenticación de Firebase) NO se cachea. */
const CACHE = 'chat-unico-dise-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-180.png',
  './icon-maskable-512.png'
];
const CDN = [
  'https://unpkg.com/mqtt@5.14.1/dist/mqtt.min.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      await c.addAll(SHELL);
      // Las CDN se cachean sin bloquear la instalación si alguna falla.
      await Promise.allSettled(CDN.map((u) => c.add(u)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Navegación: red primero (página fresca), caché como respaldo sin conexión.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Librerías CDN conocidas: caché primero, refresco en segundo plano.
  if (CDN.includes(req.url)) {
    e.respondWith(
      caches.match(req).then((hit) => {
        const net = fetch(req).then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
          return res;
        }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // Archivos propios (iconos, manifest): caché primero.
  if (url.origin === self.location.origin) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
  }
  // Todo lo demás (auth de Firebase, APIs): directo a la red, sin tocar.
});
