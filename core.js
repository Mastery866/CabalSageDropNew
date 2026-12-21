/* Unique drop tracker: pure logic (no DOM, no network). Used by the page and by server.js. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DropCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Map names may contain dots (for example "Chaos Arena Lv.7"), so only one final dot is dropped. */
  var DROP_RE = /^(?:\d+\.\s*)?(?:\u{1F48E}\s*)?(?:Rare drop\s*)?(.+?) dropped (.+) in (.+?)\.?$/u;
  /* "Today at 12:24 PM", "Yesterday at 1:05 AM", "12/13/2026 2:27 PM" (month/day/year), with or without "at". */
  var TIME_RE = /(Today|Yesterday|\d{1,2}\/\d{1,2}\/\d{2,4})(?:\s+at)?\s+(\d{1,2}):(\d{2})\s*([AP]M)/i;
  var TAG_RE = /^([\[(][^\])]{1,12}[\])])\s*(.+)$/;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------- dates and numbers ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }
  function localISO(dt) { return isoOf(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); }
  /* The site's days follow UTC, like the game's daily reset. */
  function utcISO(dt) { return isoOf(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()); }
  function addDays(iso, k) {
    var p = iso.split('-'), t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + k));
    return isoOf(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  function timeLabel(minutes) {
    var hr = Math.floor(minutes / 60), mi = minutes % 60;
    return ((hr % 12) || 12) + ':' + pad2(mi) + ' ' + (hr >= 12 ? 'PM' : 'AM');
  }
  /* Moves a date and minutes-after-midnight from a log in UTC+offset to UTC. A late-night drop can land on the day before. */
  function shiftStamp(date, minutes, offsetHours) {
    var total = minutes - Math.round(offsetHours * 60), dayShift = Math.floor(total / 1440);
    return { date: dayShift ? addDays(date, dayShift) : date, minutes: total - dayShift * 1440 };
  }
  function fmtDay(iso) { var p = String(iso).split('-'); return p.length === 3 ? MONTHS[+p[1] - 1] + ' ' + (+p[2]) : String(iso); }
  function fmt(n) { return Math.round(n || 0).toLocaleString('en-US'); }
  function parsePrice(s) {
    var m = String(s).trim().toLowerCase().replace(/,/g, '').match(/^(\d*\.?\d+)\s*([kmb]?)$/);
    return m ? parseFloat(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2]] || 1) : 0;
  }
  function resolveDay(label, ref) {
    if (/^today$/i.test(label)) return ref;
    if (/^yesterday$/i.test(label)) return addDays(ref, -1);
    var m = label.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (m) { var y = +m[3]; if (y < 100) y += 2000; return isoOf(y, +m[1], +m[2]); }
    return ref;
  }

  /* ---------- parsing and merging the Discord log ---------- */
  function cleanDrop(d) {
    return { player: d.player, tag: d.tag || '', item: d.item, map: d.map, date: d.date, minutes: d.minutes == null ? null : d.minutes, time: d.time || '', key: d.key || '' };
  }

  function sortDrops(list) {
    list.forEach(function (d, i) { d._i = i; });
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      var am = a.minutes == null ? 1e9 : a.minutes, bm = b.minutes == null ? 1e9 : b.minutes;
      return (am - bm) || (a._i - b._i);
    });
    list.forEach(function (d, i) { d.n = i + 1; d.ts = d.date + ' ' + (d.minutes == null ? '9999' : ('0000' + d.minutes).slice(-4)); });
    return list;
  }

  /* text: raw Discord copy. ref: the date (YYYY-MM-DD) that "Today" means in this paste. */
  function parseDrops(text, ref, offsetHours) {
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); });
    var out = [], occ = {};
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(DROP_RE);
      if (!m) continue;
      var rawPlayer = m[1].trim(), tag = '', name = rawPlayer;
      var t = rawPlayer.match(TAG_RE);
      if (t) { tag = t[1]; name = t[2]; }
      var day = '', minutes = null, label = '';
      for (var j = i; j < Math.min(i + 4, lines.length); j++) {
        if (j > i && DROP_RE.test(lines[j])) break;
        var tm = lines[j].match(TIME_RE);
        if (tm) {
          var hr = parseInt(tm[2], 10) % 12;
          if (/pm/i.test(tm[4])) hr += 12;
          minutes = hr * 60 + parseInt(tm[3], 10);
          day = tm[1];
          label = tm[2] + ':' + tm[3] + ' ' + tm[4].toUpperCase();
          break;
        }
      }
      var date = day ? resolveDay(day, ref) : ref;
      if (offsetHours && minutes != null) { var sh = shiftStamp(date, minutes, offsetHours); date = sh.date; minutes = sh.minutes; label = timeLabel(minutes); }
      var d = { player: name, tag: tag, item: m[2].trim(), map: m[3].trim(), date: date, minutes: minutes, time: label, key: '' };
      if (d.time) {
        var base = [d.tag + d.player, d.item, d.map, d.date, d.time].join('|');
        occ[base] = (occ[base] || 0) + 1;
        d.key = base + '#' + occ[base];
      }
      out.push(d);
    }
    return sortDrops(out);
  }

  /* One-time conversion of saved drops from a log in UTC+offset to UTC. Keys are rebuilt the same way parseDrops builds them,
     so pasting the same Discord text again afterwards is still recognised as already saved. */
  function convertDropsToUtc(list, offsetHours) {
    var moved = 0, noTime = 0;
    var out = list.map(function (d) {
      var o = Object.assign({}, d);
      if (d.minutes == null) { noTime++; return o; }
      var s = shiftStamp(d.date, d.minutes, offsetHours);
      if (s.date !== d.date) moved++;
      o.date = s.date; o.minutes = s.minutes; o.time = timeLabel(s.minutes);
      if (d.key) { var m = /#(\d+)$/.exec(d.key); o.key = [d.tag + d.player, d.item, d.map, o.date, o.time].join('|') + '#' + (m ? m[1] : '1'); }
      return o;
    });
    return { list: sortDrops(out), moved: moved, noTime: noTime };
  }

  /* Adds incoming drops that are not already present (same key). Returns {list, added}. */
  function mergeDrops(base, incoming) {
    var have = {}, list = base.slice(), added = 0;
    base.forEach(function (d) { if (d.key) have[d.key] = 1; });
    incoming.forEach(function (d) {
      if (d.key && have[d.key]) return;
      if (d.key) have[d.key] = 1;
      list.push(d); added++;
    });
    return { list: sortDrops(list), added: added };
  }

  /* How a replace would change the stored drops: how many current drops are not in the incoming list.
     Drops without a key cannot be matched, so they count as removed (the cautious answer). */
  function diffDrops(base, incoming) {
    var inKeys = {};
    incoming.forEach(function (d) { if (d.key) inKeys[d.key] = 1; });
    var removed = base.filter(function (d) { return !(d.key && inKeys[d.key]); }).length;
    return { removed: removed, kept: base.length - removed, incoming: incoming.length };
  }

  function groupByDate(drops) {
    var by = {};
    drops.forEach(function (d) { (by[d.date] = by[d.date] || []).push(d); });
    return by;
  }

  /* ---------- settings ---------- */
  function defaultConfig() { return { currency: 'Alz', alertThreshold: 0, logOffset: 8, utcDays: false, hidePricesDefault: false, priceHistory: {}, seasonArchive: { w: {}, m: {} } }; }
  /* Price history: { "Item name": [[YYYY-MM-DD, price], ...] }, oldest first, one entry per day (the last change that day wins). Price 0 means "no price". */
  function normHistory(h) {
    var out = {};
    if (!h || typeof h !== 'object') return out;
    Object.keys(h).slice(0, 400).forEach(function (k) {
      if (!Array.isArray(h[k])) return;
      var by = {};
      h[k].forEach(function (e) { if (Array.isArray(e) && /^\d{4}-\d\d-\d\d$/.test(e[0]) && +e[1] >= 0) by[e[0]] = +e[1]; });
      var list = Object.keys(by).sort().map(function (d) { return [d, by[d]]; });
      if (list.length) out[k] = list.slice(-60);
    });
    return out;
  }
  /* Saved season results (frozen when a season ends, so later price edits do not rewrite history).
     { w: { "2026-12-07": entry }, m: { "2026-12": entry } }, entry = { start, end, by, players, drops, value, top: [{key,name,tag,drops,value}], savedAt } */
  function normArchive(a) {
    var out = { w: {}, m: {} };
    if (!a || typeof a !== 'object') return out;
    ['w', 'm'].forEach(function (kind) {
      var src = a[kind];
      if (!src || typeof src !== 'object') return;
      Object.keys(src).sort().slice(-104).forEach(function (k) {
        var e = src[k];
        if (!e || typeof e !== 'object' || !/^\d{4}-\d\d(-\d\d)?$/.test(k) || !Array.isArray(e.top)) return;
        out[kind][k] = {
          start: /^\d{4}-\d\d-\d\d$/.test(e.start) ? e.start : '', end: /^\d{4}-\d\d-\d\d$/.test(e.end) ? e.end : '', by: e.by === 'drops' ? 'drops' : 'value',
          players: Math.max(0, +e.players || 0), drops: Math.max(0, +e.drops || 0), value: Math.max(0, +e.value || 0), savedAt: typeof e.savedAt === 'string' ? e.savedAt.slice(0, 30) : '',
          top: e.top.slice(0, 10).filter(function (t) { return t && t.name; }).map(function (t) { return { key: String(t.key || (t.tag || '') + t.name), name: String(t.name), tag: String(t.tag || ''), drops: Math.max(0, +t.drops || 0), value: Math.max(0, +t.value || 0) }; })
        };
      });
    });
    return out;
  }
  function normConfig(c) {
    var d = defaultConfig(); c = c || {};
    var cur = typeof c.currency === 'string' && c.currency.trim() ? c.currency.trim().slice(0, 12) : d.currency;
    var th = +c.alertThreshold;
    var lo = parseFloat(c.logOffset);
    lo = isFinite(lo) ? Math.min(14, Math.max(-12, Math.round(lo * 4) / 4)) : d.logOffset;
    return { currency: cur, alertThreshold: th > 0 ? th : 0, logOffset: lo, utcDays: !!c.utcDays, hidePricesDefault: !!c.hidePricesDefault, priceHistory: normHistory(c.priceHistory), seasonArchive: normArchive(c.seasonArchive) };
  }
  function normPrices(p) {
    var out = {};
    if (p && typeof p === 'object') Object.keys(p).forEach(function (k) { if (+p[k] > 0) out[k] = +p[k]; });
    return out;
  }

  /* ---------- values and alerts ---------- */
  /* Adds price (from the price list) and big (at or above the alert amount) to each drop. */
  function enrich(drops, prices, cfg) {
    var th = cfg && cfg.alertThreshold > 0 ? cfg.alertThreshold : 0;
    return drops.map(function (d) {
      var price = (prices && prices[d.item]) || 0, o = Object.assign({}, d);
      o.price = price; o.big = th > 0 && price >= th;
      return o;
    });
  }

  /* Is this date inside the chosen day or range? */
  function dayIn(f, date) {
    if (f.day) return date === f.day;
    if (f.from && date < f.from) return false;
    if (f.to && date > f.to) return false;
    return true;
  }
  function filterRows(rows, f) {
    var q = (f.q || '').toLowerCase();
    var hasI = f.items && Object.keys(f.items).length, hasM = f.maps && Object.keys(f.maps).length;
    return rows.filter(function (d) {
      if (!dayIn(f, d.date)) return false;
      if (f.player && (d.tag + d.player) !== f.player) return false;
      if (hasI && !f.items[d.item]) return false;
      if (hasM && !f.maps[d.map]) return false;
      if (q && (d.tag + d.player + ' ' + d.item + ' ' + d.map).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function counts(rows, key) {
    var c = {};
    rows.forEach(function (d) { c[d[key]] = (c[d[key]] || 0) + 1; });
    return Object.keys(c).map(function (k) { return [k, c[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
  }

  /* ---------- Discord copy ---------- */
  function padR(x, n) { x = String(x); while (x.length < n) x += ' '; return x; }
  function padL(x, n) { x = String(x); while (x.length < n) x = ' ' + x; return x; }
  /* One player's drops as Discord markdown: bold headings plus a code block so the columns line up.
     o: { rank, prices, currency, priced, scope: [text], times: bool } */
  function discordText(pl, o) {
    o = o || {};
    var prices = o.prices || {}, cur = o.currency || 'Alz';
    var names = Object.keys(pl.items).sort(function (a, b) { return pl.items[b].count - pl.items[a].count || a.localeCompare(b); });
    var rows = names.map(function (n) { var it = pl.items[n], pr = prices[n] > 0; return { name: n, qty: String(it.count), val: o.priced ? (pr ? fmt(it.value) : '-') : '' }; });
    var total = { name: 'Total', qty: String(pl.drops), val: o.priced ? fmt(pl.value) : '' };
    var head = { name: 'Item', qty: 'Qty', val: 'Value' };
    var wn = 0, wq = 0, wv = 0;
    rows.concat([total, head]).forEach(function (r) { wn = Math.max(wn, r.name.length); wq = Math.max(wq, r.qty.length); wv = Math.max(wv, r.val.length); });
    function line(r) { return padR(r.name, wn) + '  ' + padL(r.qty, wq) + (o.priced ? '  ' + padL(r.val, wv) : ''); }
    var rule = new Array(line(head).length + 1).join('-');
    var medal = o.rank === 1 ? '\uD83E\uDD47' : o.rank === 2 ? '\uD83E\uDD48' : o.rank === 3 ? '\uD83E\uDD49' : '\u2694\uFE0F';
    var out = [];
    out.push('**' + medal + ' ' + (pl.tag ? pl.tag + ' ' : '') + pl.name + '**');
    out.push('**Scope:** ' + ((o.scope && o.scope.length) ? o.scope.join(' \u2022 ') : 'All drops'));
    out.push('**Drops:** ' + pl.drops + (o.priced ? '  \u2022  **Est. value:** ' + fmt(pl.value) + ' ' + cur : ''));
    out.push('```');
    out.push(line(head)); out.push(rule);
    rows.forEach(function (r) { out.push(line(r)); });
    out.push(rule); out.push(line(total));
    out.push('```');
    if (o.times) {
      out.push('**Drop times (UTC)**');
      names.forEach(function (n) {
        var it = pl.items[n], byDay = {}, order = [];
        it.times.forEach(function (t) { if (!byDay[t.date]) { byDay[t.date] = []; order.push(t.date); } byDay[t.date].push(t.time || '-'); });
        out.push('\u2022 **' + n + '** \u00D7' + it.count);
        order.sort().forEach(function (d) { out.push('> ' + fmtDay(d) + ': ' + byDay[d].join(', ')); });
      });
    }
    return out.join('\n');
  }

  /* ---------- maps, items and history ---------- */
  function groupItems(rows) {
    var m = {};
    rows.forEach(function (d) { var x = m[d.item] || (m[d.item] = { name: d.item, count: 0, value: 0 }); x.count++; x.value += d.price; });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.count - a.count || b.value - a.value || a.name.localeCompare(b.name); });
  }
  /* One entry per map: totals, who farms there (playerList) and what drops there (itemList). */
  function groupMaps(rows) {
    var m = {};
    rows.forEach(function (d) {
      var x = m[d.map] || (m[d.map] = { name: d.map, drops: 0, value: 0, big: 0, players: {}, items: {}, best: null });
      x.drops++; x.value += d.price; if (d.big) x.big++;
      var k = d.tag + d.player, p = x.players[k] || (x.players[k] = { key: k, name: d.player, tag: d.tag, drops: 0, value: 0 });
      p.drops++; p.value += d.price;
      var it = x.items[d.item] || (x.items[d.item] = { name: d.item, count: 0, value: 0 });
      it.count++; it.value += d.price;
      if (!x.best || d.price > x.best.price) x.best = { item: d.item, price: d.price, player: d.player };
    });
    return Object.keys(m).map(function (k) {
      var x = m[k];
      x.playerList = Object.keys(x.players).map(function (q) { return x.players[q]; }).sort(function (a, b) { return b.drops - a.drops || b.value - a.value || a.name.localeCompare(b.name); });
      x.itemList = Object.keys(x.items).map(function (q) { return x.items[q]; }).sort(function (a, b) { return b.count - a.count || b.value - a.value || a.name.localeCompare(b.name); });
      return x;
    });
  }
  /* One point per calendar day from..to (inclusive), zero for quiet days. */
  function dailySeries(rows, from, to) {
    var by = {}, out = [], d = from, guard = 0;
    rows.forEach(function (r) { var x = by[r.date] || (by[r.date] = { drops: 0, value: 0 }); x.drops++; x.value += r.price; });
    while (d <= to && guard++ < 1500) { var x = by[d] || { drops: 0, value: 0 }; out.push({ date: d, drops: x.drops, value: x.value }); d = addDays(d, 1); }
    return out;
  }
  /* Everything the week comparison needs for the days from..to. */
  function windowStats(rows, from, to) {
    var r = rows.filter(function (d) { return d.date >= from && d.date <= to; }), value = 0, big = 0;
    r.forEach(function (d) { value += d.price; if (d.big) big++; });
    return { rows: r, from: from, to: to, drops: r.length, value: value, big: big, players: groupPlayers(r, 'value'), items: groupItems(r), maps: groupMaps(r), series: dailySeries(r, from, to) };
  }

  /* Lower bound of the likely true rate (Wilson, ~90%): a 5-out-of-5 map no longer beats a 600-out-of-1000 one on luck. */
  function wilsonLow(k, n) {
    if (!n) return 0;
    var z = 1.2816, p = k / n, z2 = z * z;
    return (p + z2 / (2 * n) - z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / (1 + z2 / n);
  }
  /* Where an item has dropped: per map, how often it was seen, its share of that map's drops, who found it, and at which UTC hours. */
  function farmStats(rows, item) {
    var mapTotals = {}, byMap = {}, hours = [], total = 0, i;
    for (i = 0; i < 24; i++) hours.push(0);
    rows.forEach(function (d) { mapTotals[d.map] = (mapTotals[d.map] || 0) + 1; });
    rows.forEach(function (d) {
      if (d.item !== item) return;
      total++;
      var m = byMap[d.map] || (byMap[d.map] = { name: d.map, count: 0, mapTotal: mapTotals[d.map], players: {}, last: '' });
      m.count++; if (d.date > m.last) m.last = d.date;
      var k = d.tag + d.player, p = m.players[k] || (m.players[k] = { key: k, name: d.player, tag: d.tag, count: 0 });
      p.count++;
      if (d.minutes != null) hours[Math.floor(d.minutes / 60) % 24]++;
    });
    var maps = Object.keys(byMap).map(function (k) {
      var m = byMap[k];
      m.share = total ? m.count / total : 0; m.conc = m.mapTotal ? m.count / m.mapTotal : 0;
      m.score = wilsonLow(m.count, m.mapTotal);
      m.playerList = Object.keys(m.players).map(function (q) { return m.players[q]; }).sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
      return m;
    }).sort(function (a, b) { return b.count - a.count || b.conc - a.conc || a.name.localeCompare(b.name); });
    return { item: item, total: total, maps: maps, hours: hours };
  }

  function groupPlayers(rows, rankBy) {
    var map = {};
    rows.forEach(function (d) {
      var k = d.tag + d.player;
      var p = map[k] || (map[k] = { key: k, name: d.player, tag: d.tag, drops: 0, value: 0, big: 0, items: {} });
      p.drops++; p.value += d.price; if (d.big) p.big++;
      var it = p.items[d.item] || (p.items[d.item] = { count: 0, value: 0, times: [] });
      it.count++; it.value += d.price; it.times.push({ date: d.date, time: d.time });
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    var byValue = rankBy !== 'drops';
    list.sort(function (a, b) { return (byValue ? b.value - a.value : 0) || b.drops - a.drops || a.name.localeCompare(b.name); });
    return list;
  }
  function bestItem(p) {
    var best = '', bs = -1;
    Object.keys(p.items).forEach(function (n) {
      var s = p.items[n].value * 1000 + p.items[n].count;
      if (s > bs) { bs = s; best = n; }
    });
    return best ? { name: best, count: p.items[best].count } : null;
  }
  function bigDrops(rows) {
    return rows.filter(function (d) { return d.big; }).sort(function (a, b) { return a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0; });
  }
  function hourCounts(rows) {
    var by = {}, lo = 24, hi = -1;
    rows.forEach(function (d) {
      if (d.minutes == null) return;
      var hr = Math.floor(d.minutes / 60);
      by[hr] = (by[hr] || 0) + 1;
      if (hr < lo) lo = hr;
      if (hr > hi) hi = hr;
    });
    return { by: by, lo: lo, hi: hi };
  }

  /* ---------- export ---------- */
  function q(s) { return '"' + String(s).replace(/"/g, '""') + '"'; }
  /* withPrices false (prices hidden for this visitor) leaves the price column out entirely. */
  function dropsCsv(rows, withPrices) {
    var wp = withPrices !== false;
    return ['n,date,time,player,guild_tag,item,map' + (wp ? ',price' : '')].concat(rows.map(function (d) {
      var cols = [d.n, d.date, q(d.time), q(d.player), q(d.tag), q(d.item), q(d.map)];
      if (wp) cols.push(d.price || '');
      return cols.join(',');
    })).join('\n');
  }
  /* Rows stay in the order they are given (ranked by value when prices are hidden); only the value column is dropped. */
  function playersCsv(players, withPrices) {
    var wp = withPrices !== false;
    return ['rank,player,guild_tag,drops' + (wp ? ',est_value' : '')].concat(players.map(function (p, i) {
      var cols = [i + 1, q(p.name), q(p.tag), p.drops];
      if (wp) cols.push(Math.round(p.value));
      return cols.join(',');
    })).join('\n');
  }
  function backupJson(state) {
    return JSON.stringify({ app: 'unique-drop-tracker', version: 1, exportedAt: new Date().toISOString(), config: state.config, prices: state.prices, drops: state.drops.map(cleanDrop) }, null, 2);
  }
  /* Reads a backup file's text. Throws a readable Error if it is not a backup. */
  function readBackup(text) {
    var o;
    try { o = JSON.parse(text); } catch (e) { throw new Error('That file is not valid JSON.'); }
    if (!o || !Array.isArray(o.drops)) throw new Error('This JSON has no "drops" list.');
    var drops = o.drops.filter(function (d) { return d && d.player && d.item && d.map && /^\d{4}-\d\d-\d\d$/.test(d.date || ''); }).map(cleanDrop);
    return { drops: sortDrops(drops), prices: normPrices(o.prices), config: normConfig(o.config) };
  }

  return {
    MONTHS: MONTHS, localISO: localISO, utcISO: utcISO, timeLabel: timeLabel, shiftStamp: shiftStamp, convertDropsToUtc: convertDropsToUtc, addDays: addDays, fmtDay: fmtDay, fmt: fmt, parsePrice: parsePrice,
    cleanDrop: cleanDrop, sortDrops: sortDrops, parseDrops: parseDrops, mergeDrops: mergeDrops, diffDrops: diffDrops, groupByDate: groupByDate,
    defaultConfig: defaultConfig, normConfig: normConfig, normPrices: normPrices, enrich: enrich, filterRows: filterRows, dayIn: dayIn, discordText: discordText,
    counts: counts, groupPlayers: groupPlayers, groupItems: groupItems, farmStats: farmStats, groupMaps: groupMaps, dailySeries: dailySeries, windowStats: windowStats, bestItem: bestItem, bigDrops: bigDrops, hourCounts: hourCounts,
    dropsCsv: dropsCsv, playersCsv: playersCsv, backupJson: backupJson, readBackup: readBackup
  };
});
