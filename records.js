/* Unique drop tracker: seasons, hall of fame, badges, rarity, "today so far", item summaries and search.
   Pure logic (no DOM, no network), like core.js. Rows are the enriched drops (core.js enrich): each has price and big. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.DropRecords = factory(root.DropCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /* ---------- small helpers ---------- */
  function pk(d) { return d.tag + d.player; }
  function newer(a, b) { return a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : (b.n || 0) - (a.n || 0); }
  function older(a, b) { return a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : (a.n || 0) - (b.n || 0); }
  /* Longest run of consecutive days in a sorted list of unique YYYY-MM-DD dates. */
  function longestRun(dates) {
    var best = { len: 0, start: '', end: '' }, cur = null, i;
    for (i = 0; i < dates.length; i++) {
      if (cur && C.addDays(cur.end, 1) === dates[i]) { cur.len++; cur.end = dates[i]; }
      else cur = { len: 1, start: dates[i], end: dates[i] };
      if (cur.len > best.len || (cur.len === best.len && cur.end > best.end)) best = { len: cur.len, start: cur.start, end: cur.end };
    }
    return best;
  }
  function uniqueSorted(list) { var seen = {}, out = []; list.forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } }); return out.sort(); }

  /* ---------- seasons (weekly: Monday to Sunday, monthly: calendar month, both in UTC) ---------- */
  function weekday(iso) { var p = iso.split('-'); return (new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay() + 6) % 7; }
  function seasonOf(iso, kind) {
    if (kind === 'm') {
      var y = +iso.slice(0, 4), m = +iso.slice(5, 7), last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return { kind: 'm', key: iso.slice(0, 7), start: iso.slice(0, 8) + '01', end: iso.slice(0, 8) + (last < 10 ? '0' : '') + last };
    }
    var start = C.addDays(iso, -weekday(iso));
    return { kind: 'w', key: start, start: start, end: C.addDays(start, 6) };
  }
  function seasonLabel(s) {
    if (s.kind === 'm') return MONTH_NAMES[+s.start.slice(5, 7) - 1] + ' ' + s.start.slice(0, 4);
    return C.fmtDay(s.start) + ' \u2013 ' + C.fmtDay(s.end);
  }
  function seasonByKey(kind, key) { return seasonOf(kind === 'm' ? key + '-01' : key, kind); }
  function seasonRows(rows, s) { return rows.filter(function (d) { return d.date >= s.start && d.date <= s.end; }); }
  /* Milliseconds until the season is over (UTC midnight after its last day). */
  function msLeft(s, nowMs) {
    var p = C.addDays(s.end, 1).split('-'), t = Date.UTC(+p[0], +p[1] - 1, +p[2]);
    return Math.max(0, t - nowMs);
  }
  /* One frozen result: what the archive stores for a finished season. */
  function snapshot(rows, s, priced) {
    var inS = seasonRows(rows, s), by = priced ? 'value' : 'drops', board = C.groupPlayers(inS, by), value = 0;
    inS.forEach(function (d) { value += d.price || 0; });
    return {
      start: s.start, end: s.end, by: by, players: board.length, drops: inS.length, value: value, savedAt: '',
      top: board.slice(0, 10).map(function (p) { return { key: p.key, name: p.name, tag: p.tag, drops: p.drops, value: p.value }; })
    };
  }
  /* Every season that has drops, newest first. Finished ones come from the archive when saved there, otherwise they are worked out
     from the current drops and prices (frozen: false). The running season is always live. */
  function seasonHistory(rows, archive, kind, today, priced) {
    var keys = {}, out = [];
    rows.forEach(function (d) { keys[seasonOf(d.date, kind).key] = 1; });
    var arch = (archive && archive[kind]) || {};
    Object.keys(arch).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).sort().reverse().forEach(function (k) {
      var s = seasonByKey(kind, k), over = s.end < today, saved = over ? arch[k] : null;
      if (!over && !rows.some(function (d) { return d.date >= s.start && d.date <= s.end; })) return;
      var entry = saved || snapshot(rows, s, priced);
      if (!entry.drops && !entry.top.length) return;
      out.push({ kind: kind, key: k, season: s, label: seasonLabel(s), over: over, frozen: !!saved, entry: entry });
    });
    return out;
  }
  /* Finished seasons that are not saved yet. An editor's browser stores them so their winners stay as they were. */
  function pendingArchives(rows, archive, today, priced) {
    var out = [];
    ['w', 'm'].forEach(function (kind) {
      var arch = (archive && archive[kind]) || {}, seen = {};
      rows.forEach(function (d) {
        var s = seasonOf(d.date, kind);
        if (s.end >= today || arch[s.key] || seen[s.key]) return;
        seen[s.key] = 1;
        var e = snapshot(rows, s, priced); e.savedAt = new Date().toISOString();
        out.push({ kind: kind, key: s.key, entry: e });
      });
    });
    return out;
  }
  function mergeArchive(archive, list) {
    var out = { w: Object.assign({}, archive && archive.w), m: Object.assign({}, archive && archive.m) };
    list.forEach(function (x) { out[x.kind][x.key] = x.entry; });
    return out;
  }
  /* How many finished seasons each player has won (weekly and monthly together). */
  function seasonWins(rows, archive, today, priced) {
    var wins = {};
    ['w', 'm'].forEach(function (kind) {
      seasonHistory(rows, archive, kind, today, priced).forEach(function (s) {
        if (!s.over || !s.entry.top.length) return;
        var k = s.entry.top[0].key; wins[k] = (wins[k] || 0) + 1;
      });
    });
    return wins;
  }

  /* ---------- hall of fame ---------- */
  function hallOfFame(rows, today) {
    var yest = C.addDays(today, -1), perDay = {}, perDate = {}, byPlayerDates = {}, byPlayerItems = {}, firstBy = {}, priced = false;
    rows.forEach(function (d) {
      var k = pk(d), dk = k + '|' + d.date, x = perDay[dk] || (perDay[dk] = { key: k, name: d.player, tag: d.tag, date: d.date, count: 0, value: 0 });
      x.count++; x.value += d.price || 0;
      var y = perDate[d.date] || (perDate[d.date] = { date: d.date, count: 0, value: 0, players: {} });
      y.count++; y.value += d.price || 0; y.players[k] = 1;
      (byPlayerDates[k] = byPlayerDates[k] || { name: d.player, tag: d.tag, dates: [] }).dates.push(d.date);
      (byPlayerItems[k] = byPlayerItems[k] || { name: d.player, tag: d.tag, items: {} }).items[d.item] = 1;
      if (d.price > 0) priced = true;
      if (!firstBy[d.item] || older(d, firstBy[d.item]) < 0) firstBy[d.item] = d;
    });
    var biggest = rows.filter(function (d) { return d.price > 0; }).sort(function (a, b) { return b.price - a.price || older(a, b); }).slice(0, 10);
    var mostInDay = Object.keys(perDay).map(function (k) { return perDay[k]; }).sort(function (a, b) { return b.count - a.count || b.value - a.value || (a.date < b.date ? -1 : 1); }).slice(0, 10);
    var days = Object.keys(perDate).map(function (k) { var y = perDate[k]; return { date: y.date, count: y.count, value: y.value, players: Object.keys(y.players).length }; });
    var busiest = days.slice().sort(function (a, b) { return b.count - a.count || (a.date < b.date ? -1 : 1); }).slice(0, 5);
    var richest = priced ? days.slice().sort(function (a, b) { return b.value - a.value || (a.date < b.date ? -1 : 1); }).slice(0, 5) : [];
    var streaks = Object.keys(byPlayerDates).map(function (k) {
      var p = byPlayerDates[k], r = longestRun(uniqueSorted(p.dates));
      return { key: k, name: p.name, tag: p.tag, len: r.len, start: r.start, end: r.end, live: r.end === today || r.end === yest };
    }).sort(function (a, b) { return b.len - a.len || (a.end < b.end ? 1 : -1); }).slice(0, 10);
    var collectors = Object.keys(byPlayerItems).map(function (k) { var p = byPlayerItems[k]; return { key: k, name: p.name, tag: p.tag, count: Object.keys(p.items).length }; })
      .sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); }).slice(0, 10);
    var firsts = Object.keys(firstBy).map(function (it) { var d = firstBy[it]; return { item: it, key: pk(d), name: d.player, tag: d.tag, date: d.date, time: d.time, map: d.map, ts: d.ts }; })
      .sort(function (a, b) { return a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : a.item.localeCompare(b.item); });
    var firstMap = {}; firsts.forEach(function (f) { firstMap[f.item] = f.key; });
    return { priced: priced, biggest: biggest, mostInDay: mostInDay, busiest: busiest, richest: richest, streaks: streaks, collectors: collectors, firsts: firsts, firstMap: firstMap };
  }

  /* ---------- badges ---------- */
  var BADGES = [
    { id: 'day', icon: 'flame', tone: 'gold', metric: 'bestDay', name: 'Hot day', desc: 'Most unique drops in one UTC day', tiers: [[5, '5 drops in a day'], [10, '10 drops in a day'], [20, '20 drops in a day']] },
    { id: 'streak', icon: 'calendar', tone: 'green', metric: 'streak', name: 'Streak', desc: 'Days in a row with at least one drop', tiers: [[3, '3-day streak'], [7, '7-day streak'], [14, '14-day streak'], [30, '30-day streak']] },
    { id: 'big', icon: 'gem', tone: 'purple', metric: 'big', name: 'Big hitter', desc: 'Drops at or above the big drop alert', tiers: [[1, 'Big drop'], [5, '5 big drops'], [15, '15 big drops']] },
    { id: 'collector', icon: 'box', tone: 'blue', metric: 'distinct', name: 'Collector', desc: 'Different items found', tiers: [[5, '5 different items'], [10, '10 different items'], [20, '20 different items']] },
    { id: 'total', icon: 'crown', tone: 'gold', metric: 'drops', name: 'Veteran', desc: 'Total unique drops', tiers: [[25, '25 drops'], [50, '50 drops'], [100, '100 drops'], [250, '250 drops'], [500, '500 drops']] },
    { id: 'pioneer', icon: 'star', tone: 'blue', metric: 'firsts', name: 'Pioneer', desc: 'First finder of an item on this site', tiers: [[1, 'First finder'], [5, '5 first finds'], [10, '10 first finds']] },
    { id: 'champion', icon: 'trophy', tone: 'gold', metric: 'wins', name: 'Champion', desc: 'Won a finished weekly or monthly season', tiers: [[1, 'Season winner'], [3, '3 seasons won'], [10, '10 seasons won']] }
  ];
  function playerMetrics(mine, ctx) {
    ctx = ctx || {};
    var perDay = {}, items = {}, big = 0, firsts = 0, key = mine.length ? pk(mine[0]) : '';
    mine.forEach(function (d) { perDay[d.date] = (perDay[d.date] || 0) + 1; items[d.item] = 1; if (d.big) big++; });
    var bestDay = 0, bestDate = ''; Object.keys(perDay).forEach(function (k) { if (perDay[k] > bestDay || (perDay[k] === bestDay && k < bestDate)) { bestDay = perDay[k]; bestDate = k; } });
    Object.keys(items).forEach(function (it) { if (ctx.firstMap && ctx.firstMap[it] === key) firsts++; });
    var run = longestRun(Object.keys(perDay).sort());
    return { bestDay: bestDay, bestDate: bestDate, streak: run.len, big: big, distinct: Object.keys(items).length, drops: mine.length, firsts: firsts, wins: (ctx.wins && ctx.wins[key]) || 0 };
  }
  /* The highest tier reached in each badge family, plus the next one to chase. */
  function playerBadges(metrics) {
    var out = [];
    BADGES.forEach(function (b) {
      var v = metrics[b.metric] || 0, lvl = -1;
      b.tiers.forEach(function (t, i) { if (v >= t[0]) lvl = i; });
      if (lvl < 0) return;
      out.push({ id: b.id, icon: b.icon, tone: b.tone, label: b.tiers[lvl][1], desc: b.desc, level: lvl + 1, levels: b.tiers.length, value: v, next: b.tiers[lvl + 1] || null });
    });
    return out;
  }

  /* ---------- rarity (icon glow) ---------- */
  var RARITY_LABEL = { gold: 'Legendary', purple: 'Epic', blue: 'Rare', common: 'Common' };
  function tierAt(pos) { return pos < 0.2 ? 'gold' : pos < 0.45 ? 'purple' : pos < 0.75 ? 'blue' : 'common'; }
  /* Ranks items from most to least valuable (or, when no prices are set, from least to most often dropped) and cuts the ranking into
     gold (top 20%), purple (next 25%), blue (next 30%) and common. Items with equal values share a tier. */
  function rarityMap(items, prices, counts, threshold) {
    var map = {}, priced = items.filter(function (n) { return prices[n] > 0; }), by = priced.length ? 'price' : 'scarcity', list, score;
    if (by === 'price') { list = priced; score = function (n) { return -prices[n]; }; }
    else { list = items.filter(function (n) { return counts[n] > 0; }); score = function (n) { return counts[n]; }; }
    list = list.slice().sort(function (a, b) { return score(a) - score(b) || a.localeCompare(b); });
    var flat = list.length > 0 && score(list[0]) === score(list[list.length - 1]);
    items.forEach(function (n) { map[n] = 'common'; });
    if (!flat) {
      var first = 0;
      list.forEach(function (n, i) { if (i === 0 || score(n) !== score(list[i - 1])) first = i; map[n] = tierAt(first / list.length); });
    }
    if (threshold > 0) items.forEach(function (n) { if (prices[n] >= threshold) map[n] = 'gold'; });
    return { map: map, by: by };
  }

  /* ---------- today so far ---------- */
  function todayStats(rows, today) {
    var mine = rows.filter(function (d) { return d.date === today; }), board = C.groupPlayers(mine, 'value'), best = null, latest = null, prev = null;
    mine.forEach(function (d) { if (d.price > 0 && (!best || d.price > best.price)) best = d; if (!latest || newer(d, latest) < 0) latest = d; });
    rows.forEach(function (d) { if (d.date < today && (!prev || newer(d, prev) < 0)) prev = d; });
    var value = 0; mine.forEach(function (d) { value += d.price || 0; });
    return { date: today, count: mine.length, value: value, players: board.length, top: board[0] || null, biggest: best, latest: latest, previous: prev };
  }

  /* ---------- items ---------- */
  /* One pass over all drops: what the item page and the hover card show for every item. */
  function itemSummaries(rows) {
    var mapTotals = {}, out = {};
    rows.forEach(function (d) { mapTotals[d.map] = (mapTotals[d.map] || 0) + 1; });
    rows.forEach(function (d) {
      var x = out[d.item] || (out[d.item] = { name: d.item, count: 0, value: 0, first: null, last: null, maps: {}, players: {} });
      x.count++; x.value += d.price || 0;
      if (!x.first || older(d, x.first) < 0) x.first = d;
      if (!x.last || newer(d, x.last) < 0) x.last = d;
      x.maps[d.map] = (x.maps[d.map] || 0) + 1;
      var k = pk(d), p = x.players[k] || (x.players[k] = { key: k, name: d.player, tag: d.tag, count: 0 }); p.count++;
    });
    Object.keys(out).forEach(function (k) {
      var x = out[k], bm = null;
      Object.keys(x.maps).forEach(function (m) {
        var c = x.maps[m], conc = c / mapTotals[m];
        if (!bm || c > bm.count || (c === bm.count && conc > bm.conc)) bm = { name: m, count: c, conc: conc };
      });
      x.bestMap = bm;
      x.finders = Object.keys(x.players).map(function (q) { return x.players[q]; }).sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
      x.topFinder = x.finders[0] || null;
      x.share = rows.length ? x.count / rows.length : 0;
      delete x.maps; delete x.players;
    });
    return out;
  }

  /* ---------- price history ---------- */
  /* Adds a history entry for every item whose price changed. firstDates gives the day each item was first seen, so the first
     change of an item that already had a price still starts its chart at the old price. */
  function recordPriceChanges(history, oldPrices, newPrices, firstDates, today) {
    var out = Object.assign({}, history), names = {};
    Object.keys(oldPrices || {}).forEach(function (k) { names[k] = 1; }); Object.keys(newPrices || {}).forEach(function (k) { names[k] = 1; });
    Object.keys(names).forEach(function (k) {
      var o = (oldPrices && oldPrices[k]) || 0, n = (newPrices && newPrices[k]) || 0;
      if (o === n) return;
      var list = (out[k] || []).map(function (e) { return e.slice(); });
      if (!list.length && o > 0) list.push([(firstDates && firstDates[k]) || today, o]);
      if (list.length && list[list.length - 1][0] === today) list[list.length - 1][1] = n; else list.push([today, n]);
      out[k] = list.slice(-60);
    });
    return out;
  }
  /* Points for the chart: every recorded change, then today's price carried forward. Days without a price are left out. */
  function priceSeries(history, item, current, today) {
    var pts = ((history && history[item]) || []).filter(function (e) { return e[1] > 0; }).map(function (e) { return [e[0], e[1]]; });
    if (current > 0) {
      if (!pts.length) pts.push([today, current]);
      else if (pts[pts.length - 1][0] < today) pts.push([today, current]);
      else pts[pts.length - 1][1] = current;
    }
    return pts;
  }

  /* ---------- quick search ---------- */
  function norm(s) { return String(s).toLowerCase().replace(/[\u2018\u2019'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  /* 0 means no match. Exact > starts with > a word starts with > contains > every word found > letters in order. */
  function fuzzy(query, text) {
    var q = norm(query), t = norm(text);
    if (!q) return 1;
    if (!t) return 0;
    if (t === q) return 100;
    if (t.indexOf(q) === 0) return 85 - Math.min(10, t.length - q.length) * 0.2;
    if (t.split(' ').some(function (w) { return w.indexOf(q) === 0; })) return 72;
    var at = t.indexOf(q);
    if (at >= 0) return 58 - Math.min(10, at) * 0.3;
    var toks = q.split(' ');
    if (toks.length > 1 && toks.every(function (w) { return t.indexOf(w) >= 0; })) return 46;
    if (q.length >= 2) {
      var i = 0, last = -1, gaps = 0;
      for (var j = 0; j < t.length && i < q.length; j++) if (t.charAt(j) === q.charAt(i)) { if (last >= 0) gaps += j - last - 1; last = j; i++; }
      if (i === q.length) return Math.max(8, 30 - gaps * 1.5);
    }
    return 0;
  }
  /* entries: [{ type, id, text, weight }]. Returns the best matches, at most `per` for each type, best first. */
  function search(entries, query, per) {
    var groups = {}, out = [];
    entries.forEach(function (e) {
      var s = fuzzy(query, e.text);
      if (s > 0) (groups[e.type] = groups[e.type] || []).push({ e: e, s: s });
    });
    Object.keys(groups).forEach(function (t) {
      groups[t].sort(function (a, b) { return b.s - a.s || (b.e.weight || 0) - (a.e.weight || 0) || a.e.text.localeCompare(b.e.text); });
      groups[t].slice(0, per || 5).forEach(function (x) { out.push({ e: x.e, s: x.s }); });
    });
    return out;
  }

  /* ---------- when drops are found (hour of day in the viewer's own time zone) ---------- */
  var WHEN_MIN = 20;
  /* Counts drops by hour of day (24 buckets, 0 = midnight to 1 AM) in the visitor's time zone. It looks only at the clock, never at the
     date, so a time-zone shift moves a drop to another hour but never splits it across days.
     o.srcOffset: hours from UTC that the saved date and minutes are in (0 once the drops were converted to UTC).
     o.offsetAt(ms): minutes the visitor's clock is ahead of UTC at that moment (default: the browser's own zone, so summer time is right
     for each drop's own date). o.min: drops with a recorded time needed before there is anything to show (default 20).
     Drops without a recorded time are counted in `skipped` and left out of the hours. */
  function whenFound(rows, o) {
    o = o || {};
    var src = Math.round((+o.srcOffset || 0) * 60), need = o.min > 0 ? o.min : WHEN_MIN, i, hours = [], dayMs = {}, timed = 0, skipped = 0;
    var offsetAt = typeof o.offsetAt === 'function' ? o.offsetAt : function (ms) { return -new Date(ms).getTimezoneOffset(); };
    for (i = 0; i < 24; i++) hours.push(0);
    (rows || []).forEach(function (d) {
      if (d.minutes == null || typeof d.minutes !== 'number' || !isFinite(d.minutes)) { skipped++; return; }
      var base = dayMs[d.date];
      if (base === undefined) { var p = String(d.date).split('-'); base = dayMs[d.date] = Date.UTC(+p[0], +p[1] - 1, +p[2]); }
      if (!isFinite(base)) { skipped++; return; }
      var utcMs = base + (d.minutes - src) * 60000, local = Math.floor(utcMs / 60000) + offsetAt(utcMs);
      hours[Math.floor((((local % 1440) + 1440) % 1440) / 60)]++; timed++;
    });
    var enough = timed >= need, peaks = [], peakCount = 0;
    if (enough) {
      hours.forEach(function (c) { if (c > peakCount) peakCount = c; });
      hours.forEach(function (c, hr) { if (c === peakCount) peaks.push(hr); });
    }
    return { hours: hours, timed: timed, skipped: skipped, total: (rows || []).length, min: need, enough: enough, peaks: peaks, peakCount: peakCount, share: enough && timed ? peakCount / timed : 0 };
  }

  function fmtClock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return (d ? d + 'd ' : '') + p(hh) + ':' + p(m) + ':' + p(ss);
  }

  return {
    seasonOf: seasonOf, seasonLabel: seasonLabel, seasonByKey: seasonByKey, seasonRows: seasonRows, msLeft: msLeft, snapshot: snapshot, seasonHistory: seasonHistory,
    pendingArchives: pendingArchives, mergeArchive: mergeArchive, seasonWins: seasonWins, hallOfFame: hallOfFame, longestRun: longestRun,
    BADGES: BADGES, playerMetrics: playerMetrics, playerBadges: playerBadges, RARITY_LABEL: RARITY_LABEL, rarityMap: rarityMap, todayStats: todayStats,
    itemSummaries: itemSummaries, whenFound: whenFound, WHEN_MIN: WHEN_MIN, recordPriceChanges: recordPriceChanges, priceSeries: priceSeries, fuzzy: fuzzy, search: search, fmtClock: fmtClock
  };
});
