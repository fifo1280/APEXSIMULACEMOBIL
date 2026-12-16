const V = 'apex-mobil-v13';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'js/engine.js', 'js/audio.js', 'web/menu.html', 'web/sluzby.html', 'web/nastaveni.html', 'web/napoveda.html', 'web/ui.css', 'web/theme.js', 'js/config.js', 'js/users.js', 'js/ui.js', 'js/app.js', 'data/data.json', 'data/audio.json', 'data/budik.mp3', 'pdf/prehled_sluzeb.pdf', 'pdf/sluzebni_texty.pdf',
  'panel/panel.html', 'panel/panel2.html', 'panel/state.js', 'fonts/LiberationSans-Regular.ttf', 'fonts/LiberationSans-Bold.ttf', 'fonts/LiberationSerif-Regular.ttf', 'fonts/LiberationSerif-Bold.ttf', 'fonts/DejaVuSans.ttf', 'fonts/DejaVuSans-Bold.ttf',
  'fonts/lmsans10-regular.otf', 'fonts/lmsans10-bold.otf', 'img/dpml_mark.png', 'img/logo.png', 'img/panel_foto.jpg', 'img/panel_ad.jpg', 'img/icon-192.png', 'img/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url), big = /\.(mp3|pdf|ttf|otf|jpg|png)$/.test(u.pathname);
  // kód a stránky: nejdřív síť (vždy čerstvé), při výpadku cache; velké soubory: cache first
  e.respondWith(big ? caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(res => { if (res.ok && u.origin === location.origin) { const cp = res.clone(); caches.open(V).then(c => c.put(e.request, cp)); } return res; }))
    : fetch(e.request).then(res => { if (res.ok && u.origin === location.origin) { const cp = res.clone(); caches.open(V).then(c => c.put(e.request, cp)); } return res; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
