/* Service worker for the unique drop tracker.
   A free host (Render) puts the site to sleep when nobody has visited for a while, and the first request can then take 30 to 50 seconds.
   This keeps the page files in the browser, so a returning visitor gets the page at once (with the "waking up the server" screen and
   their last saved data) while the host starts. Page files are always fetched fresh first; the saved copy is only used when the host
   is slow (more than a few seconds) or offline. Data (/api/) is never touched here. */
'use strict';
var VER = 'v1', SHELL = 'cs-shell-' + VER, ASSETS = 'cs-assets-' + VER, CDN = 'cs-cdn-' + VER;
var FILES = ['/', '/core.js', '/records.js', '/store.js', '/app.js', '/assets/logo.png', '/assets/bg.webp'];
var CDN_HOSTS = ['cdn.tailwindcss.com', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
var WAIT = 3500;

/* A host that is starting up can answer with its own "please wait" page. Never keep one of those as if it were our file. */
function isGood(res, key) {
  if (!res || !res.ok) return Promise.resolve(false);
  var ct = res.headers.get('content-type') || '';
  if (key === '/') return ct.indexOf('text/html') >= 0 ? res.clone().text().then(function (t) { return t.indexOf('name="drop-build"') >= 0; }) : Promise.resolve(false);
  if (/\.js$/.test(key)) return Promise.resolve(ct.indexOf('javascript') >= 0);
  if (/\.(png|webp|svg|ico)$/.test(key)) return Promise.resolve(ct.indexOf('image') >= 0);
  return Promise.resolve(true);
}
function keep(cacheName, key, res) {
  return isGood(res, key).then(function (ok) { return ok ? caches.open(cacheName).then(function (c) { return c.put(key, res.clone()); }) : null; }).catch(function () {});
}

self.addEventListener('install', function (e) {
  e.waitUntil(Promise.all(FILES.map(function (u) { return fetch(u, { cache: 'reload' }).then(function (r) { return keep(SHELL, u, r); }).catch(function () {}); })).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { return n.indexOf('cs-') === 0 && n !== SHELL && n !== ASSETS && n !== CDN; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

function freshFirst(e, key) {
  var req = e.request;
  return caches.open(SHELL).then(function (c) { return c.match(key); }).then(function (cached) {
    var raw = fetch(req), saved = raw.then(function (res) { return keep(SHELL, key, res).then(function () { return res; }); });
    if (!cached) return raw;                                   // first visit: nothing saved, so wait for the host like a normal page
    e.waitUntil(saved.catch(function () {}));
    var tmo = new Promise(function (r) { setTimeout(function () { r(null); }, WAIT); });
    return Promise.race([raw.then(function (res) { return isGood(res, key).then(function (ok) { return ok ? res : null; }); }, function () { return null; }), tmo]).then(function (res) { return res || cached; });
  });
}
function staleWhileRevalidate(e, cacheName) {
  var req = e.request, key = new URL(req.url).pathname;
  return caches.open(cacheName).then(function (c) {
    return c.match(key).then(function (hit) {
      var net = fetch(req).then(function (res) { return isGood(res, key).then(function (ok) { if (ok) c.put(key, res.clone()); return res; }); });
      if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
      return net;
    });
  });
}
function cacheFirst(e, cacheName) {
  return caches.open(cacheName).then(function (c) {
    return c.match(e.request).then(function (hit) {
      return hit || fetch(e.request).then(function (res) { if (res.ok || res.type === 'opaque') c.put(e.request, res.clone()); return res; });
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin === self.location.origin) {
    var p = url.pathname;
    if (p.indexOf('/api/') === 0 || p === '/healthz' || p === '/sw.js') return;
    if (p.indexOf('/assets/') === 0) return e.respondWith(staleWhileRevalidate(e, ASSETS));
    if (req.mode === 'navigate' || p === '/' || p === '/index.html') return e.respondWith(freshFirst(e, '/'));
    if (FILES.indexOf(p) >= 0) return e.respondWith(freshFirst(e, p));
    return;
  }
  if (CDN_HOSTS.indexOf(url.hostname) >= 0) e.respondWith(cacheFirst(e, CDN));
});
