/* Unique drop tracker: storage. Picks one of three places to keep data:
   "shared": the artifact database (everyone who opens the published page sees the same data)
   "server": your own server's /api (server.js)
   "local":  this browser only (localStorage), seeded from data/*.json */
(function (root) {
  'use strict';
  var C = root.DropCore;
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function withTimeout(p, ms) { return Promise.race([p, new Promise(function (r) { setTimeout(function () { r(null); }, ms); })]); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var MODE_KEY = 'drop-tracker-mode', LAST_KEY = 'drop-tracker-last';

  /* Reads JSON from the server. Anything else (an error page, a "starting up" page from the host) counts as a failure. */
  function fetchJson(url, ms) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, t = ctl ? setTimeout(function () { ctl.abort(); }, ms || 70000) : null;
    return fetch(url, { cache: 'no-store', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      clearTimeout(t);
      var ct = r.headers.get('content-type') || '';
      if (!r.ok || ct.indexOf('json') < 0) throw new Error('not json (' + r.status + ')');
      return r.json();
    }, function (e) { clearTimeout(t); throw e; });
  }
  /* A free host puts the site to sleep when nobody has visited for a while, and the first request can take up to a minute. */
  function retry(fn, tries) {
    var n = 0;
    function go() { return fn().catch(function (e) { if (++n >= tries) throw e; return sleep(Math.min(5000, 1500 + n * 700)).then(go); }); }
    return go();
  }
  /* The last state this browser got from the server, so a returning visitor sees data at once while the server wakes up. */
  function readLast() {
    try { var o = JSON.parse(lsGet(LAST_KEY) || 'null'); return o && o.state && Array.isArray(o.state.drops) ? o : null; } catch (e) { return null; }
  }
  function writeLast(j) {
    var txt; try { txt = JSON.stringify({ savedAt: new Date().toISOString(), state: j }); } catch (e) { return; }
    if (txt.length < 3e6) lsSet(LAST_KEY, txt);
  }

  function seedFetch() {
    var get = function (n) { return fetch('data/' + n + '.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    return Promise.all([get('drops'), get('prices'), get('config')]).then(function (a) {
      return {
        drops: C.sortDrops(((a[0] && a[0].drops) || []).map(C.cleanDrop)), sample: !!(a[0] && a[0].sample),
        prices: C.normPrices(a[1] && a[1].prices), config: C.normConfig(a[2])
      };
    });
  }

  /* ---------- local: this browser only ---------- */
  function localAdapter(seed, emit) {
    var KEY = 'drop-tracker-v3', s = null;
    try { s = JSON.parse(lsGet(KEY) || 'null'); } catch (e) {}
    var state = s && s.drops ? { drops: C.sortDrops(s.drops), prices: C.normPrices(s.prices), config: C.normConfig(s.config), sample: !!s.sample, updatedAt: s.updatedAt || null }
      : { drops: seed.drops, prices: seed.prices, config: seed.config, sample: seed.sample, updatedAt: null };
    function push() {
      state.updatedAt = new Date().toISOString();
      lsSet(KEY, JSON.stringify({ drops: state.drops.map(C.cleanDrop), prices: state.prices, config: state.config, sample: state.sample, updatedAt: state.updatedAt }));
      emit(view());
    }
    function view() { return { ready: true, mode: 'local', canWrite: true, canAdmin: true, drops: state.drops, prices: state.prices, config: state.config, sample: state.sample, updatedAt: state.updatedAt }; }
    var api = {
      addDrops: function (list) {
        var r = C.mergeDrops(state.sample ? [] : state.drops, list);
        state.drops = r.list; state.sample = false; push(); return Promise.resolve(r.added);
      },
      replaceAll: function (list) { state.drops = C.sortDrops(list.slice()); state.sample = false; push(); return Promise.resolve(list.length); },
      clearAll: function () { state.drops = []; state.sample = false; push(); return Promise.resolve(0); },
      setPrices: function (p) { state.prices = C.normPrices(p); push(); return Promise.resolve(); },
      setConfig: function (c) { state.config = C.normConfig(c); push(); return Promise.resolve(); },
      restore: function (b) { state.drops = b.drops; state.prices = b.prices; state.config = b.config; state.sample = false; push(); return Promise.resolve(b.drops.length); }
    };
    emit(view());
    return api;
  }

  /* ---------- server: your own server.js ---------- */
  function serverAdapter(seed, emit, first) {
    var state = null, rev = -1, build = '', TOKEN = 'drop-tracker-token', me = { locked: false, canWrite: true };
    function headers() {
      var h = { 'Content-Type': 'application/json' }, t = lsGet(TOKEN);
      if (t) h['x-admin-token'] = t;
      return h;
    }
    function checkMe() {
      return fetch('/api/me', { headers: headers() }).then(function (r) { return r.json(); }).then(function (j) { me = { locked: !!j.locked, canWrite: !!j.canWrite }; }).catch(function () {});
    }
    function view() {
      return { ready: true, mode: 'server', locked: me.locked, canWrite: me.canWrite, canAdmin: me.canWrite, drops: state.drops, prices: state.prices, config: state.config, sample: state.sample, updatedAt: state.updatedAt, build: build };
    }
    function apply(j) {
      lsSet(MODE_KEY, 'server'); writeLast(j);
      rev = j.rev; build = j.build || '';
      state = { updatedAt: j.updatedAt || null, drops: C.sortDrops((j.drops || []).map(C.cleanDrop)), prices: C.normPrices(j.prices), config: C.normConfig(j.config), sample: !!j.sample };
      emit(view());
    }
    function load() { return fetchJson('/api/state').then(apply); }
    function send(method, path, body) {
      return fetch(path, { method: method, headers: headers(), body: JSON.stringify(body) }).then(function (r) {
        if (r.status === 401) throw new Error('The server needs the admin token. Enter it in the Setup tab.');
        if (r.status === 409) throw new Error('The server refused: this would remove existing drops.');
        if (!r.ok) throw new Error('The server refused the change (' + r.status + ').');
        return r.json();
      }).then(function (j) { return load().then(function () { return j; }); });
    }
    /* Quietly checks the server: new data is applied in place, and a changed page build is reported so the app can reload itself. */
    function poll() {
      if (document.hidden) return;
      fetch('/api/state', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
        if (j.rev !== rev) apply(j);
        else if ((j.build || '') !== build) { build = j.build || ''; emit(view()); }
      }).catch(function () {});
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
    window.addEventListener('online', poll);
    var api = {
      addDrops: function (list) { return send('POST', '/api/drops', { mode: 'add', drops: list.map(C.cleanDrop) }).then(function (j) { return j.added; }); },
      replaceAll: function (list) { return send('POST', '/api/drops', { mode: 'replace', force: true, drops: list.map(C.cleanDrop) }).then(function (j) { return j.total; }); },
      clearAll: function () { return send('POST', '/api/drops', { mode: 'clear', force: true, drops: [] }).then(function () { return 0; }); },
      setPrices: function (p) { return send('PUT', '/api/prices', { prices: p }); },
      setConfig: function (c) { return send('PUT', '/api/config', { config: c }); },
      restore: function (b) {
        return send('POST', '/api/drops', { mode: 'replace', force: true, drops: b.drops.map(C.cleanDrop) })
          .then(function () { return send('PUT', '/api/prices', { prices: b.prices }); })
          .then(function () { return send('PUT', '/api/config', { config: b.config }); }).then(function () { return b.drops.length; });
      },
      /* Sign in as an editor with the server's admin token. Resolves true if the server accepts it. */
      signIn: function (t) { lsSet(TOKEN, t || ''); return checkMe().then(function () { if (state) emit(view()); return me.canWrite; }); },
      signOut: function () { lsSet(TOKEN, ''); return checkMe().then(function () { if (state) emit(view()); }); }
    };
    return checkMe().then(function () { if (first) apply(first); else return load(); }).then(function () { setInterval(poll, 20000); return api; });
  }

  /* ---------- shared: artifact database ---------- */
  function sharedAdapter(db, user, seed, emit) {
    var days = {}, prices = {}, config = C.normConfig(), ready = false, error = '';
    var holder = 'v' + Math.random().toString(36).slice(2, 10);
    var canWrite = true, canAdmin = true;
    function permissions() {
      if (!user) return;
      Promise.resolve().then(function () {
        var w = user.can ? user.can('data.write') : null;
        return Promise.resolve(w).then(function (v) { if (v === false) canWrite = false; });
      }).then(function () { return Promise.resolve(user.canEdit ? user.canEdit() : true).then(function (v) { if (v === false) canAdmin = false; }); })
        .then(function () { if (!canWrite) canAdmin = false; push(); }).catch(function () {});
    }
    function push() {
      var all = [];
      Object.keys(days).forEach(function (k) { (days[k] || []).forEach(function (d) { all.push(Object.assign({}, d)); }); });
      var real = all.length > 0, drops = real ? C.sortDrops(all) : (seed.sample ? seed.drops : []);
      emit({ ready: ready, mode: 'shared', canWrite: canWrite, canAdmin: canAdmin, error: error, drops: drops, prices: prices, config: config, sample: !real && seed.sample && drops.length > 0 });
    }
    db.collection('days').onSnapshot(function (snap) {
      var next = {};
      snap.docs.forEach(function (d) { var v = d.data(); next[d.id] = (v && v.drops) ? clone(v.drops) : []; });
      days = next; ready = true; error = ''; push();
    }, function (e) { ready = true; error = 'Could not reach the shared data (' + (e && e.code || 'error') + ').'; push(); });
    db.doc('settings/prices').onSnapshot(function (s) { prices = s.exists && s.data() ? C.normPrices(s.data().map) : {}; push(); }, function () {});
    db.doc('settings/config').onSnapshot(function (s) { config = s.exists && s.data() ? C.normConfig(s.data()) : C.normConfig(); push(); }, function () {});
    setTimeout(function () { if (!ready) { ready = true; error = 'The shared data is slow to answer. Showing what is available.'; push(); } }, 10000);
    permissions();

    function writeDay(date, incoming, replace) {
      var ref = db.doc('days/' + date);
      if (replace) return ref.set({ date: date, drops: C.sortDrops(incoming.slice()).map(C.cleanDrop) }).then(function () { return incoming.length; });
      var tries = 0;
      function attempt() {
        return ref.acquire({ holder: holder, ttlMs: 8000 }).then(function (r) {
          if (!r.acquired) {
            if (++tries >= 6) throw new Error('Someone else is saving to ' + C.fmtDay(date) + '. Try again in a moment.');
            return sleep(300 + Math.random() * 500).then(attempt);
          }
          return ref.get().then(function (snap) {
            var existing = snap.exists && snap.data() && snap.data().drops ? clone(snap.data().drops) : [];
            var m = C.mergeDrops(existing, incoming);
            return ref.set({ date: date, drops: m.list.map(C.cleanDrop) }).then(function () { return m.added; });
          });
        });
      }
      return attempt();
    }
    function writeAll(list, replace) {
      var by = C.groupByDate(list), dates = Object.keys(by), total = 0;
      var stale = replace ? Object.keys(days).filter(function (d) { return !by[d]; }) : [];
      var chain = Promise.resolve();
      stale.forEach(function (d) { chain = chain.then(function () { return db.doc('days/' + d).delete(); }); });
      dates.forEach(function (d) { chain = chain.then(function () { return writeDay(d, by[d], replace).then(function (n) { total += n; }); }); });
      return chain.then(function () { return total; });
    }
    return {
      addDrops: function (list) { return writeAll(list, false); },
      replaceAll: function (list) { return writeAll(list, true); },
      clearAll: function () {
        var chain = Promise.resolve();
        Object.keys(days).forEach(function (d) { chain = chain.then(function () { return db.doc('days/' + d).delete(); }); });
        return chain.then(function () { return 0; });
      },
      setPrices: function (p) { return db.doc('settings/prices').set({ map: C.normPrices(p) }); },
      setConfig: function (c) { return db.doc('settings/config').set(C.normConfig(c)); },
      restore: function (b) {
        return writeAll(b.drops, true)
          .then(function () { return db.doc('settings/prices').set({ map: b.prices }); })
          .then(function () { return db.doc('settings/config').set(b.config); }).then(function () { return b.drops.length; });
      }
    };
  }

  /* ---------- unavailable: opened as a published page but the shared data cannot be reached ---------- */
  function unavailableAdapter(seed, emit) {
    emit({ ready: true, mode: 'unavailable', canWrite: false, canAdmin: false, error: 'The shared data could not be reached. Sign in to Claude and reload, or ask the owner to share this page with you.', drops: seed.drops, prices: {}, config: seed.config, sample: false });
    var no = function () { return Promise.reject(new Error('This page is view only.')); };
    return { addDrops: no, replaceAll: no, clearAll: no, setPrices: no, setConfig: no, restore: no };
  }

  /* ---------- the server is not answering (after a long wait) ---------- */
  function offlineAdapter(last, emit) {
    var j = last ? last.state : null;
    emit({ ready: true, mode: 'offline', canWrite: false, canAdmin: false, cached: !!j, cachedAt: last ? last.savedAt : '', error: 'The server did not answer. Reload the page to try again.', drops: j ? C.sortDrops(j.drops.map(C.cleanDrop)) : [], prices: j ? C.normPrices(j.prices) : {}, config: C.normConfig(j && j.config), sample: false, updatedAt: j ? j.updatedAt || null : null });
    var no = function () { return Promise.reject(new Error('The server is not reachable right now.')); };
    return { addDrops: no, replaceAll: no, clearAll: no, setPrices: no, setConfig: no, restore: no };
  }

  /* ---------- choose ---------- */
  function init(emit) {
    var claude = root.claude, plain = !(claude && claude.use);
    /* This browser has seen the server before: show the saved copy at once (before anything is fetched) and keep trying until the server answers. */
    var known = plain && lsGet(MODE_KEY) === 'server', last = known ? readLast() : null;
    if (last) {
      var j = last.state;
      emit({ ready: true, mode: 'server', cached: true, cachedAt: last.savedAt, locked: true, canWrite: false, canAdmin: false, drops: C.sortDrops(j.drops.map(C.cleanDrop)), prices: C.normPrices(j.prices), config: C.normConfig(j.config), sample: !!j.sample, updatedAt: j.updatedAt || null, build: '' });
    }
    var seedP = known ? Promise.resolve({ drops: [], prices: {}, config: C.normConfig(), sample: false }) : seedFetch();
    return seedP.then(function (seed) {
      var dbP = claude && claude.use ? withTimeout(claude.use('db').catch(function () { return null; }), 6000) : Promise.resolve(null);
      return dbP.then(function (db) {
        if (db) {
          var userP = withTimeout(claude.use('user').catch(function () { return null; }), 3000);
          return userP.then(function (user) { return sharedAdapter(db, user, seed, emit); });
        }
        if (claude && claude.use) return unavailableAdapter(seed, emit);
        if (known) return retry(function () { return fetchJson('/api/state'); }, 45).then(function (first) { return serverAdapter(seed, emit, first); }, function () { return offlineAdapter(last, emit); });
        return fetchJson('/api/state', 20000).then(function (first) { return serverAdapter(seed, emit, first); }).catch(function () { return localAdapter(seed, emit); });
      });
    });
  }

  root.DropStore = { init: init };
})(typeof self !== 'undefined' ? self : this);
