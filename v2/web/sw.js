// Family Quest Board service worker: makes the app installable and lets it
// open in the store with no signal. App shell is cached; data always goes to
// the network (the page keeps its own last state, and grocery taps queue up
// in the Outbox until there's signal).
const CACHE = 'fqb2-shell-v3';
const SHELL = ['./', './index.html', './app.css', './core.js', './logic.js', './screens.js', './recipes.js', './parent.js', './messages.js', './photos.js', './alerts.js', './main.js', './manifest.json', './icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/api/') || url.pathname.includes('/photos/') || url.pathname.endsWith('/login') || url.pathname.endsWith('/share')) return;
  // Network first (so edits show up), fall back to the cached shell when offline.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('index.html')))
  );
});
