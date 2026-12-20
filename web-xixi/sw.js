const version = 'xixi-shell-v2';
const paths = ['','index.html','style.css','app.js','manifest.webmanifest','icon.svg']
  .map(file => new URL(file, self.registration.scope).href);
self.addEventListener('install', e => e.waitUntil(caches.open(version).then(c => c.addAll(paths))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(k => k.startsWith('xixi-shell-') && k !== version).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !paths.includes(e.request.url)) return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.open(version)).match(e.request)));
});
