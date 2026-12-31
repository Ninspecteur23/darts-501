// Réseau d'abord (mises à jour immédiates), cache si hors ligne.
const CACHE = 'f501-v12';
const FILES = ['./', 'index.html', 'style.css', 'rules.js', 'names.js', 'voice.js', 'sync.js', 'app.js', 'manifest.webmanifest',
  'audio/voice-en.json', 'audio/voice-en.bin', 'audio/voice-fr.json', 'audio/voice-fr.bin',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  // Les appels à l'API GitHub (autre origine) ne passent jamais par le cache.
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
