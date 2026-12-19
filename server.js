// Unique drop tracker server. No dependencies. Needs Node 18 or newer.
//   node server.js            then open http://localhost:3000
//   PORT=8080 ADMIN_TOKEN=secret node server.js
// Everyone who opens the site sees the same drops, prices and settings. They are saved in the data/ folder.
// If ADMIN_TOKEN is set, changes need it (enter it in the Setup tab); reading stays open.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const C = require('./core.js');
const crypto = require('crypto');

const ROOT = __dirname, DATA = path.join(ROOT, 'data');
const PORT = +process.env.PORT || 3000, TOKEN = process.env.ADMIN_TOKEN || '';
const STATIC = { '/': 'index.html', '/index.html': 'index.html', '/core.js': 'core.js', '/store.js': 'store.js', '/app.js': 'app.js' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

// A missing file is fine (first run). A file that exists but cannot be read is NOT treated as empty:
// starting empty would let the next save overwrite whatever is in it.
function readJson(name, fallback) {
  const file = path.join(DATA, name);
  if (!fs.existsSync(file)) return fallback;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new Error('data/' + name + ' exists but could not be read (' + e.message + '). Fix or restore it from data/backups/, then start again. Nothing was changed.'); }
}
function writeJson(name, value) {
  const file = path.join(DATA, name), tmp = file + '.tmp';
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1));
  fs.renameSync(tmp, file);
}

// When the data last changed (ISO time, UTC). Browsers show it in the visitor's own time zone.
function readUpdatedAt() {
  try { const m = readJson('meta.json', null); if (m && m.updatedAt) return m.updatedAt; } catch (e) {}
  try { return fs.statSync(path.join(DATA, 'drops.json')).mtime.toISOString(); } catch (e) { return null; }
}
// Changes whenever a page file changes. Open pages compare it and reload themselves quietly when it differs.
function buildId() {
  const h = crypto.createHash('md5');
  ['index.html', 'app.js', 'core.js', 'store.js'].forEach(f => { try { const s = fs.statSync(path.join(ROOT, f)); h.update(f + s.size + ':' + s.mtimeMs); } catch (e) {} });
  return h.digest('hex').slice(0, 10);
}

let state;
try {
  const d0 = readJson('drops.json', { sample: false, drops: [] });
  state = {
    rev: 1, sample: !!d0.sample,
    drops: C.sortDrops((d0.drops || []).map(C.cleanDrop)),
    prices: C.normPrices((readJson('prices.json', {}) || {}).prices),
    config: C.normConfig(readJson('config.json', {})),
    updatedAt: readUpdatedAt()
  };
} catch (e) {
  if (require.main === module) { console.error('\nCannot start: ' + e.message + '\n'); process.exit(1); }
  throw e;
}
// Snapshot of everything, in the same format as Setup > Save backup, so Restore from file can load it directly.
// Taken before any change that removes drops. If the snapshot cannot be written the change is refused.
const BACKUPS = path.join(DATA, 'backups'), KEEP = +process.env.BACKUP_KEEP || 30;
function snapshot(reason) {
  if (state.sample || !state.drops.length) return null;
  fs.mkdirSync(BACKUPS, { recursive: true });
  const name = 'backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + reason + '.json';
  const body = { app: 'unique-drop-tracker', version: 1, exportedAt: new Date().toISOString(), config: state.config, prices: state.prices, drops: state.drops.map(C.cleanDrop) };
  const file = path.join(BACKUPS, name), tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(body, null, 1));
  fs.renameSync(tmp, file);
  fs.readdirSync(BACKUPS).filter(f => /^backup-.*\.json$/.test(f)).sort().slice(0, -KEEP).forEach(f => { try { fs.unlinkSync(path.join(BACKUPS, f)); } catch (e) {} });
  return name;
}
function touch() { state.updatedAt = new Date().toISOString(); try { writeJson('meta.json', { updatedAt: state.updatedAt }); } catch (e) {} }
const saveDrops = () => writeJson('drops.json', { sample: state.sample, drops: state.drops.map(C.cleanDrop) });

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(body);
}
function body(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > 5e6) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
function allowed(req) { return !TOKEN || req.headers['x-admin-token'] === TOKEN; }

async function api(req, res, url) {
  if (url === '/api/me' && req.method === 'GET') return send(res, 200, { locked: !!TOKEN, canWrite: allowed(req) });
  if (url === '/api/state' && req.method === 'GET') {
    return send(res, 200, { rev: state.rev, build: buildId(), updatedAt: state.updatedAt, sample: state.sample, drops: state.drops.map(C.cleanDrop), prices: state.prices, config: state.config });
  }
  if (req.method !== 'POST' && req.method !== 'PUT') return send(res, 404, { error: 'not found' });
  if (!allowed(req)) return send(res, 401, { error: 'admin token needed' });
  let b;
  try { b = await body(req); } catch (e) { return send(res, 400, { error: e.message }); }
  const clean = list => (Array.isArray(list) ? list : []).filter(d => d && d.player && d.item && d.map && /^\d{4}-\d\d-\d\d$/.test(d.date || '')).map(C.cleanDrop);

  if (url === '/api/drops' && req.method === 'POST') {
    const list = clean(b.drops);
    const real = state.sample ? [] : state.drops;
    if (b.mode === 'clear' || b.mode === 'replace') {
      // Removing existing drops needs force:true. The site sends it only after the person has confirmed.
      const removed = b.mode === 'clear' ? real.length : C.diffDrops(real, list).removed;
      if (removed > 0 && b.force !== true) {
        return send(res, 409, { error: 'This would remove ' + removed + ' existing drops. Send force:true to confirm.', code: 'confirm_needed', removed });
      }
      let saved = null;
      try { saved = snapshot(b.mode); } catch (e) { return send(res, 500, { error: 'Could not write a backup first, so nothing was changed.' }); }
      state.drops = b.mode === 'clear' ? [] : C.sortDrops(list); state.sample = false; state.rev++; saveDrops(); touch();
      return send(res, 200, { total: state.drops.length, backup: saved });
    }
    if (b.mode === 'add') {
      const r = C.mergeDrops(state.sample ? [] : state.drops, list);
      state.drops = r.list; state.sample = false; state.rev++; saveDrops(); if (r.added > 0) touch();
      return send(res, 200, { added: r.added, total: state.drops.length });
    }
    return send(res, 400, { error: 'mode must be add, replace or clear' });
  }
  if (url === '/api/prices' && req.method === 'PUT') {
    state.prices = C.normPrices(b.prices); state.rev++; writeJson('prices.json', { prices: state.prices }); touch();
    return send(res, 200, { ok: true });
  }
  if (url === '/api/config' && req.method === 'PUT') {
    state.config = C.normConfig(b.config); state.rev++; writeJson('config.json', state.config); touch();
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'not found' });
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/api/')) return api(req, res, url).catch(() => send(res, 500, { error: 'server error' }));
  const file = STATIC[url] || (/^\/(data\/(drops|prices|config)\.json|assets\/[\w.-]+\.(png|webp|svg|ico))$/.test(url) ? url.slice(1) : null);
  if (!file || req.method !== 'GET') { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(ROOT, file), (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log('Unique drop tracker on http://localhost:' + PORT + (TOKEN ? ' (changes need the admin token)' : ' (anyone can change data; set ADMIN_TOKEN to lock it)')));
}
module.exports = { server, state };
