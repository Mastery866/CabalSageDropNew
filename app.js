/* Unique drop tracker: React interface. Views are pure components so they can be rendered and tested on their own. */
(function (root) {
  'use strict';
  var C = root.DropCore, X = root.DropRecords, S = root.DropStore, R = root.React, h = R.createElement;
  var useState = R.useState, useEffect = R.useEffect, useMemo = R.useMemo, useRef = R.useRef, useContext = R.useContext, useLayoutEffect = R.useLayoutEffect;
  var fmt = C.fmt, fmtDay = C.fmtDay;
  /* id, label, icon. The first five-ish are the phone's bottom bar; the rest open from "More". */
  var TABS = [['players', 'Players', 'users'], ['drops', 'Drops', 'gem'], ['items', 'Items', 'box'], ['maps', 'Maps', 'pin'], ['farm', 'Farm', 'target'], ['seasons', 'Seasons', 'trophy'], ['fame', 'Hall of fame', 'star'],
    ['compare', 'Compare', 'bars'], ['prices', 'Prices', 'coin'], ['insights', 'Insights', 'chart'], ['setup', 'Setup', 'cog']];
  var PHONE_TABS = ['players', 'drops', 'items', 'maps'];
  var FILTER_TABS = ['players', 'drops', 'maps', 'insights'];            // the pages the filter bar applies to
  var Kit = R.createContext({ rarity: {}, rarityBy: 'price', sum: {}, cur: 'Alz', priced: false, hidden: false, openItem: function () {}, say: function () {}, today: '' });
  var NOPRICES = {};
  var TIER_ORDER = { gold: 0, purple: 1, blue: 2, common: 3 };
  /* showP false (prices hidden) leaves the price out of the copied line. */
  function dropText(d, cur, showP) {
    return (d.tag ? d.tag + ' ' : '') + d.player + ' dropped ' + d.item + ' in ' + d.map + ' \u00b7 ' + fmtDay(d.date) + (d.time ? ' ' + d.time : '') + ' UTC' + (showP !== false && d.price ? ' \u00b7 ' + fmt(d.price) + ' ' + cur : '');
  }

  var ISO_RE = /^\d{4}-\d\d-\d\d$/;
  function emptyFilters() { return { q: '', day: '', from: '', to: '', player: '', items: {}, maps: {} }; }
  /* A plain visit (no filters in the address) opens on the current UTC day. "All days" is kept in links as day=all, so it stays All days. */
  function defaultFilters() { var f = emptyFilters(); f.day = C.utcISO(new Date()); return f; }
  /* The address bar carries the tab and every filter, so a copied link opens the same view: #drops?day=2026-12-18&item=... */
  function readHash() {
    var raw = (location.hash || '').slice(1), qi = raw.indexOf('?'), t = qi < 0 ? raw : raw.slice(0, qi), f = qi < 0 ? defaultFilters() : emptyFilters(), profile = '', farm = '', pitem = '', sk = 'w';
    if (qi >= 0) {
      try {
        var q = new URLSearchParams(raw.slice(qi + 1));
        f.q = q.get('q') || ''; f.player = q.get('player') || ''; profile = q.get('profile') || ''; farm = q.get('farm') || ''; pitem = q.get('pitem') || ''; sk = q.get('sk') === 'm' ? 'm' : 'w';
        ['day', 'from', 'to'].forEach(function (k) { var v = q.get(k) || ''; f[k] = ISO_RE.test(v) ? v : ''; });
        if (!f.day && !f.from && !f.to && q.get('day') !== 'all' && !q.toString()) { f.day = C.utcISO(new Date()); }
        q.getAll('item').forEach(function (v) { f.items[v] = 1; }); q.getAll('map').forEach(function (v) { f.maps[v] = 1; });
      } catch (e) {}
    }
    return { tab: TABS.some(function (x) { return x[0] === t; }) ? t : '', f: f, profile: profile, farm: farm, pitem: pitem, sk: sk };
  }
  function buildHash(tab, f, profile, farm, pitem, sk) {
    var q = new URLSearchParams();
    if (f.q) q.set('q', f.q); if (f.day) q.set('day', f.day); else if (f.from || f.to) { if (f.from) q.set('from', f.from); if (f.to) q.set('to', f.to); } else q.set('day', 'all'); if (f.player) q.set('player', f.player); if (profile) q.set('profile', profile); if (pitem && !profile) q.set('pitem', pitem); if (farm && tab === 'farm') q.set('farm', farm); if (sk === 'm' && tab === 'seasons') q.set('sk', 'm');
    Object.keys(f.items).forEach(function (k) { q.append('item', k); }); Object.keys(f.maps).forEach(function (k) { q.append('map', k); });
    var str = q.toString();
    return '#' + tab + (str ? '?' + str : '');
  }
  function utcLabel(o) { return 'UTC' + (o >= 0 ? '+' : '\u2212') + Math.abs(o); }
  function playerLabel(key) { return String(key).replace(/^([\[(][^\])]{1,12}[\])])\s*(.+)$/, '$1 $2'); }
  /* Times are shown in the visitor's own time zone (the browser's), with the zone name. */
  function fmtStamp(iso) {
    var d = new Date(iso); if (isNaN(d.getTime())) return '';
    try { return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); } catch (e) { return d.toLocaleString(); }
  }
  function ago(iso, now) {
    var s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) { var hr = Math.floor(s / 3600); return hr + (hr === 1 ? ' hour ago' : ' hours ago'); }
    var dd = Math.floor(s / 86400); return dd + (dd === 1 ? ' day ago' : ' days ago');
  }
  function zoneName() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } }
  function PlayerLink(p) {
    var on = p.player === p.pk;
    return h('button', { type: 'button', className: 'plink' + (on ? ' on' : ''), 'aria-pressed': on, title: on ? 'Clear the player filter' : 'Show only ' + p.name,
      onClick: function (e) { e.preventDefault(); e.stopPropagation(); p.onPick(p.pk); } }, p.name);
  }
  function hue(name) { var x = 0; for (var i = 0; i < name.length; i++) x = (x * 31 + name.charCodeAt(i)) % 360; return x; }
  /* Item icons live in assets/icons/<name-as-slug>.png. An item without a file gets a coloured letter tile. */
  function iconSlug(name) {
    return String(name).replace(/\s*[\u00b7\u2022]\s*\d+-slot\s*$/i, '').toLowerCase().replace(/[\u2018\u2019'`]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  /* Dungeon entry images live in assets/maps/<slug>.png. Names are matched loosely (case, punctuation, "Lv.", parentheses). */
  var MAP_SLUGS = ["abandoned-city", "ancient-tomb", "catacomb-frost-awakened", "chaos-arena-lv-6", "chaos-arena-lv-7", "devils-tower-part1", "devils-tower-part2", "edge-of-phantom", "flame-nest", "forbidden-island-awakened", "forgotten-temple-b2f", "forgotten-temple-b2f-awakened", "forgotten-temple-b3f", "frozen-canyon", "garden-of-dust", "hazardous-valley-awakened", "holy-keldrasil", "holy-windmill", "illusion-castle-radiant-hall-apocrypha", "illusion-castle-underworld-apocrypha", "labyrinth", "lava-hellfire-awakened", "maquinas-outpost", "mirage-island", "pandemonium", "panic-cave-awakened", "streamer-crazy-awakened", "terminus-machina", "tower-of-the-dead-b3f-part2", "tower-of-undead-b3f"];
  var MAP_KEYS = MAP_SLUGS.map(function (s) { return [s.replace(/-/g, ''), s]; });
  var mapCache = {};
  function mapKey(n) { return String(n).toLowerCase().replace(/[\u2018\u2019'`]/g, '').replace(/[^a-z0-9]+/g, ''); }
  function mapSlug(name) {
    if (name == null) return null;
    if (mapCache[name] !== undefined) return mapCache[name];
    var k = mapKey(name), r = null, i;
    for (i = 0; i < MAP_KEYS.length && !r; i++) if (MAP_KEYS[i][0] === k) r = MAP_KEYS[i][1];
    if (!r) { var k2 = mapKey(String(name).replace(/\([^)]*\)/g, '')); for (i = 0; i < MAP_KEYS.length && !r; i++) if (MAP_KEYS[i][0] === k2) r = MAP_KEYS[i][1]; }
    if (!r && k.length > 5) { var best = 0; MAP_KEYS.forEach(function (m) { if ((k.indexOf(m[0]) === 0 || m[0].indexOf(k) === 0) && m[0].length > best) { best = m[0].length; r = m[1]; } }); }
    return (mapCache[name] = r);
  }
  function MapIcon(p) {
    var fs = useState(false), failed = fs[0], setFailed = fs[1], slug = mapSlug(p.name), size = p.size || 22, w = Math.round(size * 0.88);
    if (!slug || failed) return h('span', { className: 'mapico fb', style: { width: w, height: size }, 'aria-hidden': 'true' }, h(KIcon, { name: 'pin', size: Math.round(size * 0.6) }));
    return h('span', { className: 'mapico', style: { width: w, height: size } }, h('img', { src: '/assets/maps/' + slug + '.png', alt: '', width: w, height: size, loading: 'lazy', onError: function () { setFailed(true); } }));
  }
  function MapTag(p) { return h('span', { className: 'maptag' + (p.big ? ' big' : '') }, h(MapIcon, { name: p.name, size: p.size || 18 }), h('span', { className: 'maptag-n' }, p.name)); }
  function ItemIcon(p) {
    var k = useContext(Kit), tier = k.rarity[p.name];
    var fs = useState(false), failed = fs[0], setFailed = fs[1], size = p.size || 22, slot = /(\d+)-slot\s*$/i.exec(p.name);
    var letter = String(p.name).replace(/^[^A-Za-z0-9]+/, '').charAt(0).toUpperCase() || '?';
    return h('span', { className: 'icow' + (tier && tier !== 'common' ? ' r-' + tier : ''), style: { width: size, height: size }, 'data-item': p.noHover ? null : p.name },
      failed ? h('span', { className: 'ico fb', style: { width: size, height: size, fontSize: Math.round(size * 0.5), background: 'hsl(' + hue(p.name) + ' 40% 26%)' } }, letter)
        : h('img', { className: 'ico', src: '/assets/icons/' + iconSlug(p.name) + '.png', alt: '', width: size, height: size, loading: 'lazy', onError: function () { setFailed(true); } }),
      slot ? h('span', { className: 'slotb', title: slot[1] + '-slot' }, slot[1]) : null);
  }
  /* Item icon that opens the item page when clicked, and shows the hover card. */
  function Dot(p) {
    var k = useContext(Kit);
    return h('button', { type: 'button', className: 'dotbtn', 'data-item': p.name, 'aria-label': 'Open ' + p.name, onClick: function (e) { e.preventDefault(); e.stopPropagation(); k.openItem(p.name); } }, h(ItemIcon, { name: p.name, size: p.size, noHover: true }));
  }
  /* Icon and name together: one click target for the item page. */
  function ItemLink(p) {
    var k = useContext(Kit);
    return h('button', { type: 'button', className: 'ilink', 'data-item': p.name, title: 'Open ' + p.name, onClick: function (e) { e.preventDefault(); e.stopPropagation(); k.openItem(p.name); } },
      h(ItemIcon, { name: p.name, size: p.size, noHover: true }), h('span', { className: 'ilink-t' }, p.label || p.name));
  }
  /* Font size that keeps a long number on one line: shrinks only as far as the card's width needs. */
  function fitStyle(text, maxPx, unit) {
    var em = 0; String(text).split('').forEach(function (c) { em += (c === ',' || c === '.') ? 0.3 : 0.64; });
    var unitPx = unit ? String(unit).length * 8 + 12 : 0;
    return { fontSize: 'min(' + maxPx + 'px, calc((100cqw - ' + unitPx + 'px) / ' + em.toFixed(2) + '))' };
  }
  function Avatar(p) {
    var size = p.size || 28, hu = hue(p.name), letter = String(p.name).replace(/^[^A-Za-z0-9]+/, '').charAt(0).toUpperCase() || '?';
    return h('span', { className: 'avatar' + (p.ring ? ' ring' : ''), style: { width: size, height: size, fontSize: Math.round(size * 0.46), background: 'linear-gradient(135deg, hsl(' + hu + ' 55% 40%), hsl(' + ((hu + 40) % 360) + ' 55% 22%))' }, 'aria-hidden': true }, letter);
  }
  var KICONS = {
    gem: '<path d="M6 3h12l4 6-10 13L2 9z"/><path d="M2 9h20"/><path d="M11 3 8 9l4 13 4-13-3-6"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5h3.75a1.75 1.75 0 0 1 0 3.5h-2.5a1.75 1.75 0 0 0 0 3.5H14.5"/>',
    crown: '<path d="M2 18h20l-2-11-5 4-3-7-3 7-5-4z"/>',
    flame: '<path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
    pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    trophy: '<path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    bars: '<path d="M4 20v-8M10 20V4M16 20v-12M22 20H2"/>',
    chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    rows: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>'
  };
  function KIcon(p) { return h('svg', { className: 'kico', viewBox: '0 0 24 24', width: p.size || 18, height: p.size || 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, dangerouslySetInnerHTML: { __html: KICONS[p.name] || '' } }); }
  /* Counts a number up from zero (or from its last value) so figures feel alive. Skipped for people who ask for less motion. */
  function useCountUp(target, ms) {
    var vs = useState(0), val = vs[0], setVal = vs[1], ref = useRef(0);
    useEffect(function () {
      var from = ref.current, to = target;
      if (from === to || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) { ref.current = to; setVal(to); return; }
      var start = null, raf;
      function tick(ts) {
        if (start === null) start = ts;
        var t = Math.min(1, (ts - start) / (ms || 900)), e = 1 - Math.pow(1 - t, 3), v = Math.round(from + (to - from) * e);
        ref.current = v; setVal(v);
        if (t < 1) raf = requestAnimationFrame(tick); else ref.current = to;
      }
      raf = requestAnimationFrame(tick);
      return function () { cancelAnimationFrame(raf); };
    }, [target]);
    return val;
  }
  function Num(p) { return fmt(useCountUp(p.value, p.ms)); }
  function Tag(p) { return p.tag ? h('span', { className: 'text-xs text-muted mr-1.5 font-normal' }, p.tag) : null; }
  function Big() { var k = useContext(Kit); return k.hidden ? null : h('span', { className: 'pill-big', title: 'At or above your alert amount' }, 'BIG'); }
  /* Friendly empty state: an icon, a short line and (optionally) the next thing to do. */
  function Empty(p) {
    return h('div', { className: 'empty' }, h('span', { className: 'empty-ico' }, h(KIcon, { name: p.icon || 'inbox', size: 26 })),
      p.title ? h('b', { className: 'empty-t' }, p.title) : null, h('span', { className: 'empty-s' }, p.children),
      p.action ? h('button', { type: 'button', className: 'btn sm primary', onClick: p.action[1] }, p.action[0]) : null);
  }
  function Label(p) { return h('span', { className: 'block text-[11px] font-semibold tracking-[0.1em] uppercase text-muted mb-1.5' }, p.children); }


  /* ---------- pagination ---------- */
  /* Prices are hidden but the order still follows value: say so, so nobody wonders why a player with fewer drops is higher. */
  function RankNote(p) { return h('p', { className: 'ranknote' }, h('b', null, 'Ranked by value.'), ' ' + (p.text || 'Prices are hidden, so you see drop counts, but the order still follows what the drops are worth.')); }
  var SIZES = [10, 25, 50, 100];
  function pageCount(total, size) { return Math.max(1, Math.ceil(total / size)); }
  function clampPage(page, total, size) { return Math.min(Math.max(1, page), pageCount(total, size)); }
  function slicePage(list, page, size) { var pg = clampPage(page, list.length, size); return list.slice((pg - 1) * size, pg * size); }
  function pageNums(cur, n) {
    var out = [], last = 0, i;
    for (i = 1; i <= n; i++) {
      if (i === 1 || i === n || Math.abs(i - cur) <= 1 || (cur <= 3 && i <= 4) || (cur >= n - 2 && i >= n - 3)) {
        if (last && i - last > 1) out.push('gap' + i);
        out.push(i); last = i;
      }
    }
    return out;
  }
  /* Page buttons, a range summary and (when `sizes` is given) a rows-per-page menu. Hidden while everything fits on one page. */
  function Pager(p) {
    var size = p.size, total = p.total, sizes = p.sizes;
    var n = pageCount(total, size), cur = clampPage(p.page, total, size);
    if (total <= (sizes ? sizes[0] : size)) return null;
    var from = (cur - 1) * size + 1, to = Math.min(total, cur * size);
    function go(x) { return function () { p.onPage(Math.min(Math.max(1, x), n)); }; }
    var kids = [
      h('button', { key: 'first', type: 'button', 'aria-label': 'First page', disabled: cur === 1, onClick: go(1) }, '\u00ab'),
      h('button', { key: 'prev', type: 'button', 'aria-label': 'Previous page', disabled: cur === 1, onClick: go(cur - 1) }, '\u2039')
    ];
    pageNums(cur, n).forEach(function (x) {
      if (typeof x === 'string') kids.push(h('span', { key: x, className: 'gap pg-num', 'aria-hidden': true }, '\u2026'));
      else kids.push(h('button', { key: x, type: 'button', className: 'pg-num', 'aria-label': 'Page ' + x, 'aria-current': x === cur ? 'page' : null, onClick: go(x) }, x));
    });
    kids.push(h('span', { key: 'cur', className: 'pg-cur' }, 'Page ' + cur + ' of ' + n));
    kids.push(h('button', { key: 'next', type: 'button', 'aria-label': 'Next page', disabled: cur === n, onClick: go(cur + 1) }, '\u203a'));
    kids.push(h('button', { key: 'last', type: 'button', 'aria-label': 'Last page', disabled: cur === n, onClick: go(n) }, '\u00bb'));
    return h('div', { className: 'pager' + (p.flat ? ' flat' : '') },
      h('div', { className: 'flex flex-wrap items-center gap-x-4 gap-y-2' },
        h('span', null, 'Showing ' + fmt(from) + '\u2013' + fmt(to) + ' of ' + fmt(total) + ' ' + (p.noun || 'rows')),
        sizes ? h('label', { className: 'size' }, p.sizeLabel || 'Rows per page',
          h('select', { className: 'input', value: size, onChange: function (e) { p.onSize(+e.target.value); } }, sizes.map(function (x) { return h('option', { key: x, value: x }, x); }))) : null),
      h('nav', { 'aria-label': 'Pagination' }, kids));
  }

  /* ---------- top summary ---------- */
  function Kpis(p) {
    var rows = p.rows, players = p.players, cur = p.config.currency;
    var total = rows.reduce(function (s, d) { return s + d.price; }, 0), priced = p.priced;
    var top = players[0], nbig = rows.filter(function (d) { return d.big; }).length, days = p.dayCount, n = 0;
    function shell(label, icon, cls, kids) {
      return h('div', { key: label, className: 'card kpi rise ' + (cls || ''), style: { '--i': n++ } },
        h('div', { className: 'kpi-head' }, h('span', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted' }, label), h('span', { className: 'kpi-ico' }, h(KIcon, { name: icon }))), kids);
    }
    function sub(t) { return h('div', { className: 'text-xs text-muted mt-1 break-words' }, t); }
    function big(v) { return h('div', { className: 'font-display font-bold leading-tight tabular-nums text-[30px]' }, h(Num, { value: v })); }
    var topBest = top ? C.bestItem(top) : null, topVal = top && priced ? fmt(top.value) : '';
    var tiles = [
      shell('Drops', 'gem', '', [big(rows.length), sub((p.day ? p.day : days + (days === 1 ? ' day' : ' days')) + ' logged')]),
      shell('Players', 'users', '', [big(players.length), sub(players.length ? 'with at least one drop' : 'none yet')]),
      priced ? shell('Est. value', 'coin', 'kpi-hot kpi-wide', [
        h('div', { className: 'kfit font-display font-bold leading-tight tabular-nums whitespace-nowrap text-[22px]' }, h('span', { style: fitStyle(fmt(total), 28, cur) }, h(Num, { value: total, ms: 1300 })), h('small', { className: 'text-sm font-medium text-muted ml-1' }, cur)),
        sub(rows.length ? 'avg ' + fmt(total / rows.length) + ' per drop' : '')])
        : p.hidden ? null : shell('Est. value', 'coin', 'kpi-hot', [h('div', { className: 'font-display font-bold text-xl leading-tight' }, 'Set prices'), sub('Add item prices in the Prices tab.')]),
      shell(priced ? 'Top earner' : p.hidden ? 'Top player' : 'Most drops', 'crown', 'kpi-top', top ? [
        h('div', { className: 'flex items-center gap-3 min-w-0' }, h(Avatar, { name: top.name, size: 42, ring: true }),
          h('div', { className: 'min-w-0 flex-1' },
            top.tag ? h('div', { className: 'text-[11px] text-muted leading-none mb-0.5' }, top.tag) : null,
            h('div', { className: 'font-display font-bold text-[19px] leading-tight break-words' }, top.name),
            h('div', { className: 'text-xs text-muted' }, priced ? 'from ' + top.drops + ' drops' : p.hidden ? 'ranked by value' : 'top of the board'))),
        priced ? h('div', { className: 'kfit font-display font-bold tabular-nums whitespace-nowrap text-[18px] text-gold mt-2.5' }, h('span', { style: fitStyle(topVal, 22, cur) }, h(Num, { value: top.value, ms: 1300 })), h('small', { className: 'text-xs font-medium text-muted ml-1' }, cur))
          : h('div', { className: 'font-display font-bold text-[22px] text-gold mt-2.5' }, h(Num, { value: top.drops }), ' drops'),
        topBest ? h('div', { className: 'text-xs text-muted mt-1.5 flex items-center min-w-0' }, h(ItemIcon, { name: topBest.name, size: 18 }), h('span', { className: 'truncate' }, topBest.name + ' x' + topBest.count)) : null]
        : [h('div', { className: 'font-display font-bold text-xl' }, '-'), sub('')])
    ];
    if (p.config.alertThreshold > 0 && !p.hidden) tiles.push(shell('Big drops', 'flame', nbig ? 'kpi-alert' : '', [big(nbig), sub('at or above ' + fmt(p.config.alertThreshold) + ' ' + cur)]));
    return h('section', { className: 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(150px,1fr))]', 'aria-label': 'Summary' }, tiles);
  }
  /* A long list of chips stays tidy: the first few are shown, the rest open with one click or are found by typing. Selected chips always stay visible. */
  function Chips(p) {
    var ex = useState(false), open = ex[0], setOpen = ex[1], qs = useState(''), q = qs[0], setQ = qs[1];
    var LIMIT = p.limit || 10, list = p.list, selKeys = Object.keys(p.sel), qq = q.trim().toLowerCase();
    var matched = qq ? list.filter(function (x) { return x[0].toLowerCase().indexOf(qq) >= 0; }) : list;
    var shown = (open || qq) ? matched : matched.slice(0, LIMIT);
    if (!open && !qq) matched.slice(LIMIT).forEach(function (x) { if (p.sel[x[0]]) shown = shown.concat([x]); });
    var hidden = matched.length - shown.length, long = list.length > LIMIT;
    function chip(x) {
      return h('button', { key: x[0], type: 'button', className: 'chip' + (p.icons ? ' hasico' : '') + (x[1] === 0 ? ' zero' : ''), 'aria-pressed': !!p.sel[x[0]], title: x[0], onClick: function () { p.onToggle(x[0]); } },
        p.icons === 'map' ? h(MapIcon, { name: x[0], size: 20 }) : p.icons ? h(ItemIcon, { name: x[0], size: 20 }) : null, h('span', { className: 't' }, x[0]), h('span', { className: 'n' }, fmt(x[1])));
    }
    return h('div', { className: 'grid gap-2' },
      long || selKeys.length ? h('div', { className: 'chipbar' },
        long ? h('input', { type: 'search', className: 'input', placeholder: 'Find ' + p.noun + ' (' + list.length + ')', 'aria-label': 'Find ' + p.noun, value: q, onChange: function (e) { setQ(e.target.value); } }) : null,
        selKeys.length ? h('button', { type: 'button', className: 'linkbtn', onClick: p.onClear }, 'Clear ' + selKeys.length + ' selected') : null) : null,
      h('div', { className: 'flex flex-wrap gap-1.5' },
        shown.map(chip),
        !open && !qq && hidden > 0 ? h('button', { type: 'button', className: 'chip more', onClick: function () { setOpen(true); } }, 'Show all ' + list.length) : null,
        open && !qq && long ? h('button', { type: 'button', className: 'chip more', onClick: function () { setOpen(false); } }, 'Show less') : null,
        qq && !matched.length ? h('span', { className: 'text-[13px] text-muted py-1' }, 'No ' + p.noun + ' match \u201c' + q.trim() + '\u201d.') : null));
  }
  function FilterBar(p) {
    var f = p.f, today = C.utcISO(new Date()), yest = C.addDays(today, -1), wk = C.addDays(today, -6);
    var isRange = !f.day && !!(f.from || f.to);
    function quick(label, patch, on) {
      return h('button', { key: label, type: 'button', className: 'btn sm', 'aria-pressed': on, onClick: function () { p.set(on ? { day: '', from: '', to: '' } : patch); } }, label);
    }
    var rangeText = isRange ? (f.from ? fmtDay(f.from) : 'Start') + ' \u2013 ' + (f.to ? fmtDay(f.to) : 'Now') : '';
    var dayOpts = [h('option', { key: '', value: '' }, 'All days')];
    if (isRange) dayOpts.push(h('option', { key: '__range', value: '__range' }, rangeText));
    if (f.day && p.days.indexOf(f.day) < 0) dayOpts.push(h('option', { key: f.day, value: f.day }, fmtDay(f.day)));
    p.days.forEach(function (d) { dayOpts.push(h('option', { key: d, value: d }, fmtDay(d))); });
    return h('section', { className: 'card grid gap-3 px-4 py-3', 'aria-label': 'Filters' },
      h('div', { className: 'flex flex-wrap gap-2 items-center' },
        h('input', { type: 'search', id: 'q', className: 'input flex-1 min-w-[200px]', placeholder: 'Search player, item or map', 'aria-label': 'Search drops', value: f.q, onChange: function (e) { p.set({ q: e.target.value }); } }),
        h('select', { id: 'day', className: 'input', 'aria-label': 'Day', value: f.day || (isRange ? '__range' : ''), onChange: function (e) { var v = e.target.value; if (v !== '__range') p.set({ day: v, from: '', to: '' }); } }, dayOpts),
        h('div', { className: 'flex flex-wrap gap-1.5', role: 'group', 'aria-label': 'Quick dates' },
          quick('Today', { day: today, from: '', to: '' }, f.day === today),
          quick('Yesterday', { day: yest, from: '', to: '' }, f.day === yest),
          quick('Last 7 days', { day: '', from: wk, to: today }, isRange && f.from === wk && f.to === today)),
        h('button', { type: 'button', className: 'btn ghost', onClick: p.reset }, 'Reset'),
        h('button', { type: 'button', className: 'btn ghost', onClick: p.copyLink, title: 'Copy a link that opens this exact view' }, 'Copy link')),
      h('p', { className: 'text-[11px] text-muted -mt-1' }, 'Days and times follow UTC, the same as the game\u2019s daily reset.'),
      f.player ? h('div', { className: 'grid grid-cols-[44px_minmax(0,1fr)] gap-2 items-start' }, h('span', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted mt-1.5' }, 'Player'),
        h('div', { className: 'flex flex-wrap gap-1.5' }, h('button', { type: 'button', className: 'chip', 'aria-pressed': true, title: 'Clear the player filter', onClick: function () { p.set({ player: '' }); } }, playerLabel(f.player), h('span', { className: 'text-muted' }, '\u2715')))) : null,
      h('div', { className: 'grid grid-cols-[44px_minmax(0,1fr)] gap-2 items-start' }, h('span', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted mt-1.5' }, 'Item'),
        h(Chips, { list: p.itemCounts, sel: f.items, noun: 'items', icons: true, onClear: function () { p.set({ items: {} }); }, onToggle: function (v) { p.toggle('items', v); } })),
      h('div', { className: 'grid grid-cols-[44px_minmax(0,1fr)] gap-2 items-start' }, h('span', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted mt-1.5' }, 'Map'),
        h(Chips, { list: p.mapCounts, sel: f.maps, noun: 'maps', icons: 'map', onClear: function () { p.set({ maps: {} }); }, onToggle: function (v) { p.toggle('maps', v); } })));
  }

  /* ---------- players ---------- */
  function Alerts(p) {
    var list = C.bigDrops(p.rows).slice(0, 6);
    if (!p.config.alertThreshold || !list.length) return null;
    return h('div', { className: 'card alert-card p-4 mb-4' },
      h('div', { className: 'flex flex-wrap items-baseline justify-between gap-2 mb-3' },
        h('h3', { className: 'font-display font-semibold text-[15px]' }, 'Big drops'),
        h('span', { className: 'text-xs text-muted' }, 'Items worth at least ' + fmt(p.config.alertThreshold) + ' ' + p.config.currency)),
      h('div', { className: 'grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(230px,1fr))]' }, list.map(function (d) {
        return h('div', { key: d.key || d.n, className: 'rounded-xl border border-line bg-card2 px-3 py-2.5 min-w-0' },
          h('div', { className: 'font-semibold break-words' }, h(ItemLink, { name: d.item })),
          h('div', { className: 'text-sm mt-0.5' }, h(Tag, { tag: d.tag }), d.player, ' in ', h(MapTag, { name: d.map, size: 16 })),
          h('div', { className: 'flex justify-between mt-1 text-xs text-muted font-mono' }, h('span', null, fmtDay(d.date) + ' ' + d.time), h('span', { className: 'text-accent font-semibold' }, fmt(d.price))));
      })));
  }
  function Podium(p) {
    var cls = ['md:order-2', 'md:order-1', 'md:order-3'], med = ['m1', 'm2', 'm3'];
    return h('div', { className: 'grid gap-3 mb-4 items-end md:grid-cols-[1fr_1.14fr_1fr]' }, p.players.slice(0, 3).map(function (pl, i) {
      var best = C.bestItem(pl);
      return h('article', { key: pl.key, className: 'card pod rise pod' + (i + 1) + ' ' + cls[i] + ' ' + (i === 0 ? 'py-6 px-4' : 'p-4'), style: { '--i': i === 0 ? 1 : i === 1 ? 0 : 2 } },
        h('div', { className: 'flex items-center gap-3 mb-2' }, h('span', { className: 'medal ' + med[i], style: { marginBottom: 0 } }, i + 1), h(Avatar, { name: pl.name, size: i === 0 ? 40 : 34, ring: i === 0 })),
        h('div', { className: 'font-display font-semibold text-lg break-words' }, h(Tag, { tag: pl.tag }), h(PlayerLink, { pk: pl.key, name: pl.name, player: p.player, onPick: p.onPlayer }), pl.big ? ' ' : null, pl.big ? h(Big) : null),
        h('button', { type: 'button', className: 'linkbtn -ml-1.5', onClick: function () { p.onProfile(pl.key); } }, 'View profile \u2192'),
        h('div', { className: 'font-display font-bold tabular-nums break-words mt-1 ' + (i === 0 ? 'text-[30px] text-gold' : 'text-[26px]') },
          p.priced ? fmt(pl.value) : pl.drops, h('small', { className: 'text-xs font-medium text-muted ml-1' }, p.priced ? p.config.currency : 'drops')),
        h('div', { className: 'text-xs text-muted mt-1' }, (p.priced ? pl.drops + ' drops \u00b7 ' : '') + (best ? best.name + ' x' + best.count : '')));
    }));
  }
  /* Drop times for one item: a short summary, with the full list (grouped by day) one click away. */
  function TimesCell(p) {
    var open = useState(false), isOpen = open[0], setOpen = open[1];
    var t = p.times, last = t[t.length - 1];
    var byDay = {}, order = [];
    t.forEach(function (x) { if (!byDay[x.date]) { byDay[x.date] = []; order.push(x.date); } byDay[x.date].push(x.time); });
    if (t.length <= 2) return h('span', null, t.map(function (x) { return fmtDay(x.date) + ' ' + x.time; }).join(', '));
    return h('div', null,
      h('div', { className: 'flex flex-wrap items-center gap-x-2 gap-y-1' },
        h('span', null, 'Last ' + fmtDay(last.date) + ' ' + last.time),
        h('span', { className: 'text-muted' }, '\u00b7 ' + order.length + (order.length === 1 ? ' day' : ' days')),
        h('button', { type: 'button', className: 'underline text-accent', 'aria-expanded': isOpen, onClick: function () { setOpen(!isOpen); } }, isOpen ? 'Hide' : 'All times')),
      isOpen ? h('ul', { className: 'mt-1.5 grid gap-0.5 list-none p-0 m-0 max-h-56 overflow-y-auto' }, order.slice().reverse().map(function (d) {
        return h('li', { key: d }, h('span', { className: 'text-fg' }, fmtDay(d)), ' ', byDay[d].join(', '));
      })) : null);
  }
  function PlayerRow(p) {
    var pl = p.pl, cur = p.config.currency;
    var pgS = useState(1), itemPage = pgS[0], setItemPage = pgS[1], ITEM_PAGE = 8;
    var tm = useState(false), withTimes = tm[0], setWithTimes = tm[1], pv = useState(false), showPrev = pv[0], setShowPrev = pv[1];
    var names = Object.keys(pl.items).sort(function (a, b) { return pl.items[b].count - pl.items[a].count || a.localeCompare(b); });
    var body = slicePage(names, itemPage, ITEM_PAGE).map(function (name) {
      var it = pl.items[name], price = p.prices[name] || 0;
      return h('tr', { key: name },
        h('td', { className: 'item' }, h(ItemLink, { name: name })),
        h('td', { className: 'num' }, 'x' + it.count), p.hidden ? null : h('td', { className: 'num' }, price ? fmt(price) : '-'), p.hidden ? null : h('td', { className: 'num' }, price ? fmt(it.value) : '-'),
        h('td', { className: 'tms' }, h(TimesCell, { times: it.times })),
        h('td', { className: 'cp' }, h(CopyBtn, { text: pl.name + ': ' + name + ' x' + it.count + (price && !p.hidden ? ' \u00b7 ' + fmt(price) + ' ' + cur + ' each = ' + fmt(it.value) + ' ' + cur : '') })));
    });
    return h('details', { className: 'border-t border-line rise-row', style: { '--i': p.delay || 0 }, open: !!p.open, onToggle: function (e) { p.onOpen(pl.key, e.currentTarget.open); } },
      h('summary', { className: 'prow' },
        p.i < 3 ? h('span', { className: 'rankchip r' + (p.i + 1) }, p.i + 1) : h('span', { className: 'rank' }, p.i + 1),
        h('span', { className: 'pname flex items-center gap-2.5 min-w-0' }, h(Avatar, { name: pl.name, size: 28 }), h('span', { className: 'min-w-0' }, h(Tag, { tag: pl.tag }), h(PlayerLink, { pk: pl.key, name: pl.name, player: p.player, onPick: p.onPlayer }), pl.big ? ' ' : null, pl.big ? h(Big) : null)),
        h('span', { className: 'pnum d' }, pl.drops),
        p.hidden ? null : h('span', { className: 'pnum v' }, p.priced ? fmt(pl.value) : '-'),
        h('span', { className: 'meter' }, h('i', { style: { width: p.share + '%' } }))),
      h('div', { className: 'pbody' },
        h('div', { className: 'flex flex-wrap items-center gap-x-4 gap-y-2 mb-3' },
          h('button', { type: 'button', className: 'btn primary sm', onClick: function () { p.onCopy(pl, p.i + 1, withTimes); } }, 'Copy for Discord'),
          h('button', { type: 'button', className: 'btn sm', onClick: function () { p.onImage(pl, p.i + 1); } }, 'Create image'),
          h('button', { type: 'button', className: 'btn sm', onClick: function () { p.onProfile(pl.key); } }, 'View profile'),
          h('label', { className: 'inline-flex items-center gap-2 text-[13px] text-muted cursor-pointer' },
            h('input', { type: 'checkbox', className: 'chk', checked: withTimes, onChange: function (e) { setWithTimes(e.target.checked); } }), 'Include drop times'),
          h('button', { type: 'button', className: 'btn ghost sm', 'aria-expanded': showPrev, onClick: function () { setShowPrev(!showPrev); } }, showPrev ? 'Hide preview' : 'Preview')),
        showPrev ? h('pre', { className: 'discord-pre', 'aria-label': 'Discord message preview' }, p.buildText(pl, p.i + 1, withTimes)) : null,
        h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl' },
        h('thead', null, h('tr', null, h('th', null, 'Item'), h('th', { className: 'r' }, 'Qty'), p.hidden ? null : h('th', { className: 'r' }, 'Price'), p.hidden ? null : h('th', { className: 'r' }, 'Subtotal'), h('th', null, 'Times'), h('th', { className: 'cp' }, h('span', { className: 'sr-only' }, 'Copy')))),
        h('tbody', null, body))),
        h(Pager, { total: names.length, page: itemPage, size: ITEM_PAGE, onPage: setItemPage, noun: 'items', flat: true })));
  }
  function PlayersView(p) {
    var pl = p.players, priced = p.priced, byValue = p.rankBy === 'value';
    var size = p.size, pgNo = clampPage(p.page, pl.length, size), start = (pgNo - 1) * size, shown = slicePage(pl, pgNo, size), max = 1;
    pl.forEach(function (x) { var s = byValue && priced ? x.value : x.drops; if (s > max) max = s; });
    return h('section', { role: 'tabpanel', 'aria-label': 'Players' },
      h('div', { className: 'flex flex-wrap justify-between items-end gap-2.5 mb-3.5' },
        h('div', null, h('h2', { className: 'sec-title' }, 'Players'),
          h('p', { className: 'text-[13px] text-muted mt-0.5' }, pl.length + (pl.length === 1 ? ' player' : ' players') + (p.day ? ' on ' + p.day : '') + (priced ? '. Ranked by ' + (byValue ? 'estimated value.' : 'drop count.') : p.hidden ? '' : '. Add item prices to estimate profit.'))),
        h('div', { className: 'flex flex-wrap gap-2 ml-auto' },
          p.hidden ? null : h('button', { type: 'button', className: 'btn', 'aria-pressed': byValue, onClick: function () { p.setRank('value'); } }, 'By value'),
          p.hidden ? null : h('button', { type: 'button', className: 'btn', 'aria-pressed': !byValue, onClick: function () { p.setRank('drops'); } }, 'By drops'),
          h(DensityToggle, { density: p.density, setDensity: p.setDensity }),
          h('button', { type: 'button', className: 'btn primary', disabled: !pl.length, onClick: p.onBoard }, 'Top 10 image'),
          h('button', { type: 'button', className: 'btn ghost', onClick: p.copyCsv }, 'Copy players CSV'))),
      p.hidden ? h(RankNote, null) : null,
      p.hidden ? null : h(Alerts, { rows: p.rows, config: p.config }),
      pl.length ? h(Podium, { players: pl, priced: priced, config: p.config, player: p.player, onPlayer: p.onPlayer, onProfile: p.onProfile }) : null,
      h('div', { className: 'card py-2 px-0' + (p.hidden ? ' nov' : '') },
        h('div', { className: 'prow head' }, h('span', null, '#'), h('span', null, 'Player'), h('span', { className: 'text-right' }, 'Drops'), p.hidden ? null : h('span', { className: 'text-right' }, 'Est. value (' + p.config.currency + ')')),
        shown.length ? shown.map(function (x, i) {
          return h(PlayerRow, { key: x.key, pl: x, i: start + i, delay: i, onImage: p.onImage, priced: priced, hidden: p.hidden, prices: p.prices, config: p.config, day: p.day, player: p.player, onPlayer: p.onPlayer, onProfile: p.onProfile, buildText: p.buildText, onCopy: p.onCopy, open: p.open[x.key], onOpen: p.onOpen, share: Math.round((byValue && priced ? x.value : x.drops) / max * 100) });
        }) : (p.hasFilters ? h(Empty, { icon: 'search', title: 'No players match these filters', action: ['Reset filters', p.reset] }, 'Try a different day, item or map, or clear the search box.')
          : h(Empty, { icon: 'users', title: 'No players yet', action: p.canWrite ? ['Import data', p.onImport] : null }, p.canWrite ? 'Paste your #unique-drops log to see who found what.' : 'The owner has not added any drops yet. Check back soon.')),
        h('div', { className: 'px-3' }, h(Pager, { total: pl.length, page: pgNo, size: size, sizes: SIZES, onPage: p.setPage, onSize: p.setSize, noun: 'players' }))));
  }

  /* ---------- drops table ---------- */
  function DropsView(p) {
    var kit = useContext(Kit), k = kit.hidden && p.sort.key === 'price' ? 'n' : p.sort.key, dir = p.sort.dir;
    var list = p.rows.slice().sort(function (a, b) {
      var x = a[k], y = b[k];
      if (typeof x === 'string') return x.localeCompare(y) * dir;
      return (x - y) * dir;
    });
    var size = p.size, pgNo = clampPage(p.page, list.length, size), shown = slicePage(list, pgNo, size);
    function th(key, label, cls) { return h('th', { key: key, scope: 'col', className: cls || '', 'aria-sort': k === key ? (dir > 0 ? 'ascending' : 'descending') : null, onClick: function () { p.setSort(key); } }, label); }
    return h('section', { role: 'tabpanel', 'aria-label': 'All drops' },
      h('div', { className: 'flex flex-wrap justify-between items-end gap-2.5 mb-3.5' },
        h('div', null, h('h2', { className: 'sec-title' }, 'All drops'),
          h('p', { className: 'text-[13px] text-muted mt-0.5' }, p.rows.length + (p.rows.length === 1 ? ' drop' : ' drops') + (p.day ? ' on ' + p.day : '')),
          h(RarityLegend, null)),
        h('div', { className: 'flex flex-wrap items-center gap-2' }, h(DensityToggle, { density: p.density, setDensity: p.setDensity }), h('button', { type: 'button', className: 'btn ghost', onClick: p.copyCsv }, 'Copy drops CSV'))),
      h('div', { className: 'card py-1.5 px-2' }, h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl sortable' },
        h('thead', null, h('tr', null, th('n', '#'), th('ts', 'When (UTC)'), th('player', 'Player'), th('item', 'Item'), th('map', 'Map'), kit.hidden ? null : th('price', 'Value', 'r'), h('th', { className: 'cp' }, h('span', { className: 'sr-only' }, 'Copy')))),
        h('tbody', null, shown.map(function (d, ri) {
          return h('tr', { key: d.key || d.n, className: 'rise-row', style: { '--i': ri } },
            h('td', { className: 'mono' }, d.n), h('td', { className: 'mono' }, h('span', { className: 'timechip' }, fmtDay(d.date) + ' \u00b7 ' + (d.time || '-'))),
            h('td', null, h(Tag, { tag: d.tag }), h(PlayerLink, { pk: d.tag + d.player, name: d.player, player: p.player, onPick: p.onPlayer })), h('td', { className: 'item' }, h(ItemLink, { name: d.item }), d.big ? ' ' : null, d.big ? h(Big) : null),
            h('td', null, h('span', { className: 'mappill' }, h(MapIcon, { name: d.map, size: 16 }), d.map)), kit.hidden ? null : h('td', { className: 'num' }, d.price ? h('span', { className: 'valpill' }, fmt(d.price)) : '-'),
            h('td', { className: 'cp' }, h(CopyBtn, { text: dropText(d, kit.cur, !kit.hidden) })));
        })))),
        p.rows.length ? null : h(Empty, { icon: 'search', title: 'No drops match these filters', action: p.hasFilters ? ['Reset filters', p.reset] : null }, p.hasFilters ? 'Try a different day, item or map, or clear the search box.' : 'Use Import data to add your #unique-drops log.'),
        h(Pager, { total: list.length, page: pgNo, size: size, sizes: SIZES, onPage: p.setPage, onSize: p.setSize, noun: 'drops' })));
  }

  /* ---------- prices ---------- */
  function PriceCard(p) {
    var cur = p.price ? String(p.price) : '';
    var st = useState(cur), draft = st[0], setDraft = st[1];
    useEffect(function () { setDraft(cur); }, [cur]);
    function commit() {
      var v = C.parsePrice(draft);
      if (draft.trim() !== '' && !(v > 0)) { setDraft(cur); return; }
      if (v !== p.price) p.onPrice(p.item, v);
    }
    return h('div', { className: 'pcard' + (p.price ? '' : ' missing') },
      h('div', { className: 'flex gap-2 items-baseline min-w-0' }, h(Dot, { name: p.item }), h('span', { className: 'font-semibold break-words flex-1' }, p.item), h('span', { className: 'font-mono text-xs text-muted' }, 'x' + p.count)),
      h('div', { className: 'flex gap-2 items-center' },
        h('input', { type: 'text', inputMode: 'decimal', className: 'input flex-1 min-w-0 text-right font-mono', id: 'price-' + p.idx, 'aria-label': 'Price for ' + p.item, placeholder: 'e.g. 5m', disabled: !p.canEdit, value: draft,
          onChange: function (e) { setDraft(e.target.value); }, onBlur: commit, onKeyDown: function (e) { if (e.key === 'Enter') e.currentTarget.blur(); } }),
        h('span', { className: 'text-xs text-muted' }, p.cur)));
  }
  function PricesView(p) {
    var done = p.items.filter(function (x) { return p.prices[x[0]] > 0; }).length, bulk = useState(''), text = bulk[0], setText = bulk[1];
    var pz = useState(24), psize = pz[0], setPsize = pz[1], pn = useState(1), ppage = pn[0], setPpage = pn[1];
    var PSIZES = [12, 24, 48], pgNo = clampPage(ppage, p.items.length, psize), start = (pgNo - 1) * psize;
    return h('section', { role: 'tabpanel', 'aria-label': 'Item prices' },
      h('div', { className: 'mb-3.5' }, h('h2', { className: 'sec-title' }, 'Item prices'),
        h('p', { className: 'text-[13px] text-muted mt-0.5' }, 'Price per item in ' + p.config.currency + '. Use k, m or b, for example 250k or 5m. Press Enter or leave the box to save.')),
      p.canEdit ? null : h('p', { className: 'banner mb-3' }, 'Prices are set by the owner and editors. You can see them here.'),
      p.hidden ? h('p', { className: 'banner mb-3' }, 'Prices are hidden in your own view (Prices: Off). Editors can still open and edit this list; visitors who have prices off do not see this page.') : null,
      h('div', { className: 'card' },
        h('div', { className: 'flex flex-wrap items-center gap-3 mb-3.5' }, h('span', { className: 'text-muted' }, p.items.length ? done + ' of ' + p.items.length + ' items priced' : 'No items yet'),
          h('div', { className: 'flex-1 basis-[200px] h-1.5 rounded bg-card2 overflow-hidden' }, h('i', { className: 'block h-full pfill', style: { width: (p.items.length ? Math.round(done / p.items.length * 100) : 0) + '%' } }))),
        p.items.length ? h('div', { className: 'grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]' }, slicePage(p.items, pgNo, psize).map(function (x, i) {
          return h(PriceCard, { key: x[0], item: x[0], count: x[1], idx: start + i, price: p.prices[x[0]] || 0, cur: p.config.currency, canEdit: p.canEdit, onPrice: p.onPrice });
        })) : h(Empty, null, 'Import your drop log to list the items here.'),
        h(Pager, { total: p.items.length, page: pgNo, size: psize, sizes: PSIZES, sizeLabel: 'Items per page', onPage: setPpage, onSize: function (n) { setPsize(n); setPpage(1); }, noun: 'items', flat: true }),
        h('details', { className: 'mt-4' },
          h('summary', { className: 'cursor-pointer font-semibold mb-2' }, 'Paste a price list'),
          h('p', { className: 'text-xs text-muted mb-2' }, 'One item per line, like "Accessory Extender (Awakened) = 5m".'),
          h('textarea', { id: 'price-bulk', className: 'ta h-[100px]', spellCheck: false, 'aria-label': 'Price list', value: text, onChange: function (e) { setText(e.target.value); } }),
          h('div', { className: 'flex flex-wrap gap-2 mt-2' },
            h('button', { type: 'button', className: 'btn primary', disabled: !p.canEdit, onClick: function () { p.onBulk(text); } }, 'Apply prices'),
            h('button', { type: 'button', className: 'btn ghost', disabled: !p.canEdit, onClick: p.onClearPrices }, 'Clear all prices')))));
  }

  /* ---------- insights ---------- */
  function Bars(p) {
    var top = p.list.slice(0, p.limit || 8), max = top.length ? top[0][1] : 1;
    return top.length ? h('div', null, top.map(function (x) {
      return h('div', { key: x[0], className: 'bar' + (p.dim && p.dim(x[0]) ? ' dim' : '') }, h('span', { className: 'name' }, p.label ? p.label(x[0]) : x[0]), h('span', { className: 'num' }, fmt(x[1])),
        h('span', { className: 'track' }, h('span', { className: 'fill', style: { width: Math.round(x[1] / Math.max(max, 1) * 100) + '%' } })));
    })) : h(Empty, null, 'No data.');
  }
  /* ---------- when drops are found (busiest hours in the visitor's own time zone) ---------- */
  /* The saved times are UTC once converted in Setup. Until then they are still in the pasted log's zone. */
  function srcOffset(cfg) { return cfg && cfg.utcDays ? 0 : ((cfg && cfg.logOffset) || 0); }
  function tzInfo() {
    var off = 0; try { off = -new Date().getTimezoneOffset(); } catch (e) {}
    var a = Math.abs(off), hh = Math.floor(a / 60), mm = a % 60, gmt = 'UTC' + (off >= 0 ? '+' : '\u2212') + hh + (mm ? ':' + (mm < 10 ? '0' : '') + mm : ''), name = zoneName().replace(/_/g, ' ');
    return { name: name, gmt: gmt, label: !name ? 'Your time zone (' + gmt + ')' : /^(UTC|GMT|Etc\/UTC)$/i.test(name) ? 'UTC' : name + ' (' + gmt + ')' };
  }
  function hour12(hr) { return ((hr % 12) || 12) + ' ' + (hr % 24 < 12 ? 'AM' : 'PM'); }
  function hourRange(hr) { return hour12(hr) + ' to ' + hour12((hr + 1) % 24); }
  function niceStep(raw) { var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), n = raw / mag; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag; }
  /* 24 bars, one per hour of the day in the visitor's time zone, with the busiest hour in gold. It shows when players log drops,
     not a better chance of a drop, and it stays hidden until there are enough drops with a recorded time. */
  function WhenFound(p) {
    var w = useMemo(function () { return X.whenFound(p.rows, { srcOffset: p.src }); }, [p.rows, p.src]), tz = tzInfo();
    var head = h('div', { className: 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-2' }, h(Label, null, 'When drops are found'),
      w.enough ? h('span', { className: 'wf-tz', title: 'Hours use the time zone of this device' }, tz.label) : null);
    var skipped = w.skipped ? h('p', { className: 'text-xs text-muted mt-1.5' }, fmt(w.skipped) + (w.skipped === 1 ? ' drop has' : ' drops have') + ' no recorded time and ' + (w.skipped === 1 ? 'is' : 'are') + ' left out of this chart.') : null;
    if (!w.enough) {
      return h('div', { className: 'wf' }, head,
        h('p', { className: 'font-display font-bold text-[16px]' }, 'Not enough data yet'),
        h('p', { className: 'text-[13px] text-muted mt-1' }, 'This chart needs at least ' + w.min + ' drops with a recorded time. ' + (w.timed ? 'There ' + (w.timed === 1 ? 'is ' : 'are ') + fmt(w.timed) + ' here.' : 'There are none here yet.') + (p.limited ? ' Your filter only counts drops from ' + p.limited + '. Choose All days to count more.' : '')),
        skipped);
    }
    var max = w.peakCount, step = niceStep(Math.max(max, 4) / 4), top = step * 4, W = 720, H = p.h || 210, pl = 34, pr = 8, pt = 18, pb = 26, cw = (W - pl - pr) / 24, bw = cw * 0.68, kids = [], t, hr;
    function yAt(v) { return pt + (H - pt - pb) * (1 - v / top); }
    function lab(x) { return ((x % 12) || 12) + (x < 12 ? 'a' : 'p'); }
    for (t = 0; t <= 4; t++) {
      kids.push(h('line', { key: 'g' + t, className: 'gridl', x1: pl, x2: W - pr, y1: yAt(step * t), y2: yAt(step * t) }));
      kids.push(h('text', { key: 'a' + t, className: 'axis', x: pl - 6, y: yAt(step * t) + 4, textAnchor: 'end' }, fmtShort(step * t)));
    }
    for (hr = 0; hr < 24; hr++) {
      var c = w.hours[hr], peak = w.peaks.indexOf(hr) >= 0, bx = pl + hr * cw + (cw - bw) / 2, by = yAt(c);
      kids.push(h('rect', { key: 'r' + hr, x: bx, y: by, width: bw, height: Math.max(c ? 2 : 0, yAt(0) - by), rx: 3, className: 'wf-bar bar-anim' + (peak ? ' peak' : ''), style: { '--i': hr } }, h('title', null, hourRange(hr) + ': ' + c + (c === 1 ? ' drop' : ' drops'))));
      if (peak) kids.push(h('text', { key: 'c' + hr, className: 'axis', x: bx + bw / 2, y: by - 5, textAnchor: 'middle', style: { fill: 'var(--gold)', fontWeight: 700 } }, c));
      if (hr % 3 === 0) kids.push(h('text', { key: 'l' + hr, className: 'axis', x: bx + bw / 2, y: H - 8, textAnchor: 'middle' }, lab(hr)));
    }
    var pk = w.peaks, pct = Math.round(w.share * 100), each = pk.length > 1 ? ' each' : '', unit = max === 1 ? ' drop' : ' drops', summary;
    if (pk.length === 1) summary = 'Busiest hour: ' + hourRange(pk[0]) + ', with ' + max + unit + ' (' + pct + '% of the ' + fmt(w.timed) + ' drops that have a time)';
    else if (pk.length <= 3) summary = 'Busiest hours: ' + pk.map(hourRange).join(pk.length === 2 ? ' and ' : ', ') + ', with ' + max + unit + each;
    else summary = 'Busiest hours: ' + pk.length + ' hours tied, with ' + max + unit + each;
    return h('div', { className: 'wf' }, head,
      h('p', { className: 'wf-sum' }, h('i', { className: 'wf-dot', 'aria-hidden': true }), summary),
      h('svg', { className: 'w-full h-auto block mt-1', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Drops by hour of day in ' + tz.label + '. ' + summary }, kids),
      h('p', { className: 'text-xs text-muted mt-1.5' }, 'Shows when players found drops, not a better chance of a drop. Hours follow the time zone of this device.'),
      skipped);
  }
  function Heat(p) {
    var hp = useState(1), heatPage = hp[0], setHeatPage = hp[1], HEAT_PAGE = 10;
    var items = C.counts(p.rows, 'item').map(function (x) { return x[0]; }), maps = C.counts(p.rows, 'map').map(function (x) { return x[0]; });
    if (!p.rows.length) return h(Empty, null, 'No data.');
    var cell = {}, max = 1;
    p.rows.forEach(function (d) { var k = d.map + '|' + d.item; cell[k] = (cell[k] || 0) + 1; if (cell[k] > max) max = cell[k]; });
    return h('div', null, h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl heat' },
      h('thead', null, h('tr', null, [h('th', { key: 'm' }, 'Map')].concat(items.map(function (i) { return h('th', { key: i }, h(ItemLink, { name: i })); })))),
      h('tbody', null, slicePage(maps, heatPage, HEAT_PAGE).map(function (m) {
        return h('tr', { key: m }, [h('td', { key: 'n' }, m)].concat(items.map(function (i) {
          var c = cell[m + '|' + i] || 0, pct = c ? Math.max(14, Math.round(c / max * 75)) : 0;
          return h('td', { key: i, className: 'c', style: { background: 'color-mix(in srgb, var(--accent) ' + pct + '%, transparent)' } }, c || '');
        })));
      })))),
      h(Pager, { total: maps.length, page: heatPage, size: HEAT_PAGE, onPage: setHeatPage, noun: 'maps', flat: true }));
  }
  function InsightsView(p) {
    var dayVals = {};
    p.all.forEach(function (d) { dayVals[d.date] = (dayVals[d.date] || 0) + (p.priced ? d.price : 1); });
    var days = Object.keys(dayVals).sort().map(function (k) { return [k, dayVals[k]]; });
    function card(title, child, wide) { return h('div', { className: 'card min-w-0' + (wide ? ' col-span-full' : '') }, h(Label, null, title), child); }
    return h('section', { role: 'tabpanel', 'aria-label': 'Insights' },
      h('div', { className: 'mb-3.5' }, h('h2', { className: 'sec-title' }, 'Insights'),
        h('p', { className: 'text-[13px] text-muted mt-0.5' }, p.rows.length + ' drops' + (p.day ? ' on ' + p.day : ' across ' + p.dayCount + (p.dayCount === 1 ? ' day' : ' days')))),
      h('div', { className: 'grid gap-4 grid-cols-[repeat(auto-fit,minmax(300px,1fr))]' },
        h('div', { className: 'card min-w-0 col-span-full' }, h(WhenFound, { rows: p.rows, src: srcOffset(p.config), limited: p.day })),
        card('Where each item drops', h(Heat, { rows: p.rows }), true),
        card(p.priced ? 'Est. value per day (' + p.config.currency + ')' : 'Drops per day', h(Bars, { list: days, limit: 10, label: fmtDay, dim: function (k) { return !C.dayIn(p.f, k); } })),
        card('Drops per item', h(Bars, { list: C.counts(p.rows, 'item'), label: function (n) { return h(ItemLink, { name: n }); } })),
        card('Drops per map', h(Bars, { list: C.counts(p.rows, 'map') }))));
  }

  /* ---------- setup ---------- */
  var MODE_TEXT = {
    shared: 'Shared. Everyone you share this page with sees the same drops, prices and settings. Only you and the editors you add can change them.',
    server: 'Saved on your server. Everyone who opens the site sees the same data. Only editors can change it.',
    local: 'Saved in this browser only. Other people and other devices do not see it.'
  };
  function SetupView(p) {
    var th = useState(p.config.alertThreshold ? String(p.config.alertThreshold) : ''), thv = th[0], setTh = th[1];
    var cu = useState(p.config.currency), cuv = cu[0], setCu = cu[1];
    useEffect(function () { setTh(p.config.alertThreshold ? String(p.config.alertThreshold) : ''); setCu(p.config.currency); }, [p.config.alertThreshold, p.config.currency]);
    function saveTh() {
      var v = thv.trim() === '' ? 0 : C.parsePrice(thv);
      if (thv.trim() !== '' && !(v > 0)) { setTh(p.config.alertThreshold ? String(p.config.alertThreshold) : ''); return; }
      if (v !== p.config.alertThreshold) p.onConfig({ alertThreshold: v, currency: p.config.currency });
    }
    function saveCu() { var v = cuv.trim(); if (!v) { setCu(p.config.currency); return; } if (v !== p.config.currency) p.onConfig({ alertThreshold: p.config.alertThreshold, currency: v }); }
    var lo = useState(String(p.config.logOffset)), lov = lo[0], setLo = lo[1];
    useEffect(function () { setLo(String(p.config.logOffset)); }, [p.config.logOffset]);
    function saveLo() { var v = parseFloat(lov); if (!isFinite(v) || v < -12 || v > 14) { setLo(String(p.config.logOffset)); return; } if (v !== p.config.logOffset) p.onConfig({ logOffset: v }); }
    function field(label, id, input, help) { return h('div', { className: 'grid gap-1.5 content-start' }, h('label', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted', htmlFor: id }, label), input, h('p', { className: 'text-xs text-muted' }, help)); }
    return h('section', { role: 'tabpanel', 'aria-label': 'Setup', className: 'grid gap-4' },
      h('div', null, h('h2', { className: 'sec-title' }, 'Setup'), h('p', { className: 'text-[13px] text-muted mt-0.5' }, MODE_TEXT[p.mode] || '')),
      p.canAdmin ? null : h('p', { className: 'banner' }, 'Only editors can change these settings.'),
      h('div', { className: 'card grid gap-4 grid-cols-[repeat(auto-fit,minmax(240px,1fr))]' },
        field('Big drop alert (' + p.config.currency + ')', 'alert', h('input', { id: 'alert', className: 'input font-mono', placeholder: 'e.g. 20m, empty for off', disabled: !p.canAdmin, value: thv, onChange: function (e) { setTh(e.target.value); }, onBlur: saveTh, onKeyDown: function (e) { if (e.key === 'Enter') e.currentTarget.blur(); } }),
          'Drops worth at least this much get a BIG tag and show in the Big drops strip. Leave empty to turn alerts off.'),
        field('Currency name', 'cur', h('input', { id: 'cur', className: 'input', disabled: !p.canAdmin, value: cuv, onChange: function (e) { setCu(e.target.value); }, onBlur: saveCu, onKeyDown: function (e) { if (e.key === 'Enter') e.currentTarget.blur(); } }), 'Shown next to every value.'),
        null),
      h('div', { className: 'card' }, h(Label, null, 'Prices for new visitors'),
        h('p', { className: 'text-sm text-muted mb-3' }, 'What someone sees the first time they open the site. Every visitor can switch with the Prices: On / Off button (top bar, or More on a phone). That choice is saved in their own browser and only affects them, and once they have chosen they keep it.'),
        h('div', { className: 'flex flex-wrap items-center gap-2' },
          h('button', { type: 'button', className: 'btn', 'aria-pressed': !p.config.hidePricesDefault, disabled: !p.canAdmin, onClick: function () { if (p.config.hidePricesDefault) p.onConfig({ hidePricesDefault: false }); } }, 'Prices shown'),
          h('button', { type: 'button', className: 'btn', 'aria-pressed': !!p.config.hidePricesDefault, disabled: !p.canAdmin, onClick: function () { if (!p.config.hidePricesDefault) p.onConfig({ hidePricesDefault: true }); } }, 'Prices hidden')),
        h('p', { className: 'text-xs text-muted mt-2.5' }, 'With prices hidden, values, price columns, charts, big-drop alerts, the celebration, copied Discord text and CSV files all leave the numbers out. Rankings still follow value and say so. The rarity glow stays. Your backup file always keeps every price. This hides prices on the page; it is not a secret, since the price list is still part of the site data.')),
      h('div', { className: 'card grid gap-3' }, h(Label, null, 'Time zone'),
        h('p', { className: 'text-sm text-muted' }, 'The game resets its day at UTC midnight, so this site shows every day and time in UTC. Discord shows times in the time zone of whoever copies the channel, so tell the site which zone your pasted text is in. New pastes are converted to UTC for you.'),
        field('Pasted log time zone (hours from UTC)', 'logoff', h('input', { id: 'logoff', type: 'number', step: '0.5', min: '-12', max: '14', className: 'input font-mono w-[120px]', disabled: !p.canAdmin, value: lov, onChange: function (e) { setLo(e.target.value); }, onBlur: saveLo, onKeyDown: function (e) { if (e.key === 'Enter') e.currentTarget.blur(); } }),
          'The Philippines is 8, so your pastes are read as ' + utcLabel(p.config.logOffset) + '. Type 0 if your Discord already shows UTC.'),
        p.config.utcDays ? h('p', { className: 'text-sm', style: { color: 'var(--good)' } }, '\u2713 Saved drops are in UTC. New pastes are converted from ' + utcLabel(p.config.logOffset) + '.')
          : h('div', { className: 'banner grid gap-2.5' }, h('span', null, 'Your saved drops are still in ' + utcLabel(p.config.logOffset) + '. Convert them once so every day and time matches the game. A backup is saved first, and you will be asked to confirm.'),
            h('div', null, h('button', { type: 'button', className: 'btn primary', disabled: !p.canAdmin, onClick: p.onConvert }, 'Convert saved drops to UTC...')))),
      h('div', { className: 'card' }, h(Label, null, 'Big drop celebration'),
        h('p', { className: 'text-sm text-muted mb-3' }, 'When a big drop is added while someone has the site open, they see a gold animation and a message such as "Lyka just found Astral Bikecard - QW7". A drop counts as big when it is worth at least the alert amount above (or, with no alert set, when the item is Legendary).'),
        h('button', { type: 'button', className: 'btn', onClick: p.onTestCele }, 'Preview the celebration')),
      h('div', { className: 'card' }, h(Label, null, 'Backup as JSON'),
        h('p', { className: 'text-sm text-muted mb-3' }, 'Save all drops, prices and settings to one JSON file, or restore from one. Restoring replaces what is stored now, and asks you to confirm first.'),
        h('div', { className: 'flex flex-wrap gap-2 items-center' },
          h('button', { type: 'button', className: 'btn primary', onClick: p.onExport }, 'Save backup'),
          h('button', { type: 'button', className: 'btn', onClick: p.onCopyJson }, 'Copy JSON'),
          h('label', { className: 'btn cursor-pointer' + (p.canWrite ? '' : ' opacity-50 pointer-events-none'), htmlFor: 'restore' }, 'Restore from file'),
          h('input', { id: 'restore', type: 'file', accept: 'application/json,.json', className: 'sr-only', disabled: !p.canWrite, onChange: function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) p.onRestore(f); } }))));
  }

  /* ---------- import drawer ---------- */
  function ImportDrawer(p) {
    var st = useState(''), raw = st[0], setRaw = st[1];
    var dt = useState(C.localISO(new Date())), date = dt[0], setDate = dt[1];
    var parsed = useMemo(function () { return C.parseDrops(raw, date, p.offset); }, [raw, date, p.offset]);
    var fresh = useMemo(function () { return C.mergeDrops(p.sample ? [] : p.drops, parsed).added; }, [parsed, p.drops, p.sample]);
    var status = !raw.trim() ? 'Paste the channel text to begin.' : parsed.length ? parsed.length + ' drops found, ' + fresh + ' new.' : 'No drops found. Each drop line should read "Player dropped Item in Map."';
    return h('section', { className: 'card grid gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(240px,1fr)]', 'aria-label': 'Import data' },
      h('div', null, h('label', { htmlFor: 'raw' }, h(Label, null, 'Raw Discord text')),
        h('textarea', { id: 'raw', className: 'ta h-[220px]', spellCheck: false, placeholder: 'Paste the copied channel messages here', value: raw, onChange: function (e) { setRaw(e.target.value); } })),
      h('div', { className: 'grid gap-2.5 content-start' },
        h('div', null, h('label', { htmlFor: 'refdate' }, h(Label, null, 'Date of "Today" in this paste')), h('input', { id: 'refdate', type: 'date', className: 'input', value: date, onChange: function (e) { setDate(e.target.value); } })),
        h('p', { className: 'text-[13px] text-muted', 'aria-live': 'polite' }, status),
        p.offset ? h('p', { className: 'text-xs text-muted' }, 'Times are converted from ' + utcLabel(p.offset) + ' (set in Setup) to UTC when you add them.') : null,
        p.canWrite ? null : h('p', { className: 'banner' }, 'You can view this page but not add drops.'),
        h('div', { className: 'flex flex-wrap gap-2' },
          h('button', { type: 'button', className: 'btn primary', disabled: !p.canWrite || !parsed.length, onClick: function () { p.onAdd(parsed, false, function () { setRaw(''); }); } }, 'Add to my data')),
        h('p', { className: 'text-xs text-muted' }, 'Add keeps what you already have and skips lines it has seen before, so you can paste a few times a day or on different days. Set the date when the paste says "Today" for an older day.'),
        h('div', { className: 'grid gap-2 pt-3 mt-1', style: { borderTop: '1px solid var(--line)' } },
          h(Label, null, 'Danger zone'),
          h('p', { className: 'text-xs text-muted' }, 'These remove drops that are already saved. You will be asked to confirm first.'),
          h('div', { className: 'flex flex-wrap gap-2' },
            h('button', { type: 'button', className: 'btn ghost', disabled: !p.canWrite || !parsed.length, onClick: function () { p.onAdd(parsed, true, function () { setRaw(''); }); } }, 'Replace all data...'),
            h('button', { type: 'button', className: 'btn ghost', disabled: !p.canWrite, onClick: function () { p.onClear(); } }, 'Clear all data...')))));
  }

  /* ---------- confirmation for anything that removes saved drops ---------- */
  function ConfirmBox(p) {
    var t = useState(''), typed = t[0], setTyped = t[1];
    var ok = typed.trim().toUpperCase() === p.word;
    return h('section', { className: 'card grid gap-3', role: 'alertdialog', 'aria-label': p.title, style: { borderColor: 'var(--accent)' } },
      h('h2', { className: 'sec-title' }, p.title),
      p.lines.map(function (l, i) { return h('p', { key: i, className: 'text-sm' }, l); }),
      p.serverCopy ? h('p', { className: 'text-xs text-muted' }, 'The server also keeps a backup copy of the current data before it makes this change.') : null,
      h('div', { className: 'grid gap-1.5 max-w-[320px]' },
        h('label', { htmlFor: 'confirm-word', className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted' }, 'Type ' + p.word + ' to confirm'),
        h('input', { id: 'confirm-word', className: 'input font-mono', autoComplete: 'off', autoFocus: true, value: typed, onChange: function (e) { setTyped(e.target.value); }, onKeyDown: function (e) { if (e.key === 'Enter' && ok) p.onConfirm(); if (e.key === 'Escape') p.onCancel(); } })),
      h('div', { className: 'flex flex-wrap gap-2' },
        h('button', { type: 'button', className: 'btn primary', onClick: p.onCancel }, 'Cancel'),
        p.onBackup ? h('button', { type: 'button', className: 'btn', onClick: p.onBackup }, 'Save backup file first') : null,
        h('button', { type: 'button', className: 'btn ghost', disabled: !ok, onClick: p.onConfirm }, p.action)));
  }

  /* ---------- app shell ---------- */
  /* ---------- shared bits for the maps, compare and profile pages ---------- */
  function fmtShort(n) {
    var a = Math.abs(n), u = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']], i;
    for (i = 0; i < u.length; i++) if (a >= u[i][0]) { var v = n / u[i][0]; return (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10) + u[i][1]; }
    return String(Math.round(n * 10) / 10);
  }
  function weekdayShort(iso) { try { return new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' }); } catch (e) { return iso.slice(5); } }
  function Delta(p) {
    var d = p.a - p.b;
    if (p.a === 0 && p.b === 0) return h('span', { className: 'delta same' }, '\u2022 none');
    if (p.b === 0) return h('span', { className: 'delta up' }, '\u25B2 new');
    if (d === 0) return h('span', { className: 'delta same' }, '\u2022 same');
    var pct = Math.round(d / p.b * 100);
    return h('span', { className: 'delta ' + (d > 0 ? 'up' : 'down') }, (d > 0 ? '\u25B2 ' : '\u25BC ') + fmt(Math.abs(d)) + ' (' + (pct > 0 ? '+' : '') + pct + '%)');
  }
  function Back(p) { return h('button', { type: 'button', className: 'btn ghost sm', onClick: p.onClick }, '\u2190 ' + p.label); }
  function PageHead(p) {
    return h('div', { className: 'mb-3.5 flex flex-wrap items-end justify-between gap-3' },
      h('div', null, h('h2', { className: 'sec-title' }, p.title), p.sub ? h('p', { className: 'text-[13px] text-muted mt-0.5' }, p.sub) : null),
      p.children ? h('div', { className: 'flex flex-wrap gap-2 items-center' }, p.children) : null);
  }

  /* ---------- charts ---------- */
  /* Bars over time. points: [{ label, v, title }]. */
  function TimeChart(p) {
    var pts = p.points, n = pts.length;
    if (!n) return h(Empty, null, 'Nothing to chart yet.');
    var max = 0; pts.forEach(function (x) { if (x.v > max) max = x.v; });
    var top = max <= 4 ? 4 : max, W = 720, H = p.h || 230, pl = 46, pr = 8, pt = 14, pb = 28, cw = (W - pl - pr) / n, bw = Math.max(2, Math.min(cw * 0.7, 36));
    function yAt(v) { return pt + (H - pt - pb) * (1 - v / top); }
    var gid = p.gid || 'gbar2', every = Math.ceil(n / 9);
    var kids = [h('defs', { key: 'd' }, h('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, h('stop', { offset: 0, style: { stopColor: 'var(--accent-hover)' } }), h('stop', { offset: 1, style: { stopColor: 'var(--accent-3)' } })))];
    for (var t = 0; t <= 4; t++) {
      var v = top / 4 * t;
      kids.push(h('line', { key: 'g' + t, className: 'gridl', x1: pl, x2: W - pr, y1: yAt(v), y2: yAt(v) }));
      kids.push(h('text', { key: 'a' + t, className: 'axis', x: pl - 6, y: yAt(v) + 4, textAnchor: 'end' }, fmtShort(v)));
    }
    pts.forEach(function (x, i) {
      var bx = pl + i * cw + (cw - bw) / 2, by = yAt(x.v);
      kids.push(h('rect', { key: 'r' + i, x: bx, y: by, width: bw, height: Math.max(0, yAt(0) - by), rx: Math.min(4, bw / 2), fill: 'url(#' + gid + ')', className: 'bar-anim', style: { '--i': i } }, h('title', null, x.title)));
      if (i % every === 0) kids.push(h('text', { key: 'l' + i, className: 'axis', x: bx + bw / 2, y: H - 9, textAnchor: 'middle' }, x.label));
    });
    return h('svg', { className: 'w-full h-auto block', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': p.label }, kids);
  }
  /* Two bars per day: the earlier week (muted) beside the later week (accent). */
  function CompareChart(p) {
    var a = p.a, b = p.b, n = a.length, key = p.metric, max = 0, i;
    for (i = 0; i < n; i++) { max = Math.max(max, a[i][key], b[i] ? b[i][key] : 0); }
    var top = max <= 4 ? 4 : max, W = 720, H = 240, pl = 46, pr = 8, pt = 14, pb = 30, cw = (W - pl - pr) / n, bw = Math.min(cw * 0.32, 30);
    function yAt(v) { return pt + (H - pt - pb) * (1 - v / top); }
    var kids = [];
    for (var t = 0; t <= 4; t++) {
      var v = top / 4 * t;
      kids.push(h('line', { key: 'g' + t, className: 'gridl', x1: pl, x2: W - pr, y1: yAt(v), y2: yAt(v) }));
      kids.push(h('text', { key: 'a' + t, className: 'axis', x: pl - 6, y: yAt(v) + 4, textAnchor: 'end' }, fmtShort(v)));
    }
    for (i = 0; i < n; i++) {
      var cx = pl + i * cw + cw / 2, av = a[i][key], bv = b[i] ? b[i][key] : 0;
      kids.push(h('rect', { key: 'b' + i, x: cx - bw - 2, y: yAt(bv), width: bw, height: Math.max(0, yAt(0) - yAt(bv)), rx: 4, fill: 'var(--card-3)', stroke: 'rgba(255,255,255,.18)', className: 'bar-anim', style: { '--i': i } }, h('title', null, fmtDay(b[i].date) + ': ' + fmt(bv))));
      kids.push(h('rect', { key: 'a' + i, x: cx + 2, y: yAt(av), width: bw, height: Math.max(0, yAt(0) - yAt(av)), rx: 4, fill: 'var(--accent)', className: 'bar-anim', style: { '--i': i + 1 } }, h('title', null, fmtDay(a[i].date) + ': ' + fmt(av))));
      kids.push(h('text', { key: 'l' + i, className: 'axis', x: cx, y: H - 10, textAnchor: 'middle' }, weekdayShort(a[i].date)));
    }
    return h('svg', { className: 'w-full h-auto block', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Daily comparison of the two weeks' }, kids);
  }

  /* The players who farm a map, with a toggle from the top 8 to everyone. */
  function MapFarmers(p) {
    var sa = useState(false), all = sa[0], setAll = sa[1], m = p.m, list = m.playerList, shown = all ? list : list.slice(0, 8), fmax = list.length ? list[0].drops : 1;
    return h('div', null, h(Label, null, 'Who farms here (' + (all || list.length <= 8 ? list.length : 'top 8 of ' + list.length) + ')'),
      shown.map(function (f) {
        return h('div', { key: f.key, className: 'bar' },
          h('span', { className: 'name' }, h(Tag, { tag: f.tag }), h(PlayerLink, { pk: f.key, name: f.name, player: p.player, onPick: p.onPlayer }), h('button', { type: 'button', className: 'linkbtn', title: 'Open profile', 'aria-label': 'Open profile of ' + f.name, onClick: function () { p.onProfile(f.key); } }, '\u2197')),
          h('span', { className: 'num' }, f.drops + (f.drops === 1 ? ' drop' : ' drops') + (p.priced ? ' \u00b7 ' + fmt(f.value) : '')),
          h('span', { className: 'track' }, h('span', { className: 'fill', style: { width: Math.round(f.drops / fmax * 100) + '%' } })));
      }),
      list.length > 8 ? h('button', { type: 'button', className: 'linkbtn', onClick: function () { setAll(!all); } }, all ? 'Show the top 8 only' : 'Show all ' + list.length + ' players') : null);
  }

  /* ---------- maps ---------- */
  function MapsView(p) {
    var s1 = useState('drops'), sortBy = s1[0], setSortBy = s1[1], s2 = useState(1), page = s2[0], setPage = s2[1], s3 = useState(10), size = s3[0], setSize = s3[1];
    var by = p.priced ? sortBy : 'drops';
    var maps = useMemo(function () {
      var list = C.groupMaps(p.rows);
      list.sort(function (a, b) { return (by === 'value' ? b.value - a.value : 0) || b.drops - a.drops || a.name.localeCompare(b.name); });
      return list;
    }, [p.rows, by]);
    var byMap = useMemo(function () { var o = {}; p.rows.forEach(function (d) { (o[d.map] = o[d.map] || []).push(d); }); return o; }, [p.rows]);
    var total = p.rows.length, pgNo = clampPage(page, maps.length, size), start = (pgNo - 1) * size, cur = p.config.currency, max = 1;
    maps.forEach(function (m) { var v = by === 'value' ? m.value : m.drops; if (v > max) max = v; });
    function row(m, i) {
      var share = total ? Math.round(m.drops / total * 1000) / 10 : 0, v = by === 'value' ? m.value : m.drops, sel = !!p.selMaps[m.name];
      var farmers = m.playerList.slice(0, 8), items = m.itemList.slice(0, 8), fmax = farmers.length ? farmers[0].drops : 1;
      return h('details', { key: m.name, className: 'border-t border-line' },
        h('summary', { className: 'mrow' },
          h('span', { className: 'rank' + (start + i < 3 ? ' top' : '') }, start + i + 1),
          h('span', { className: 'pname flex items-center gap-2' }, h(MapIcon, { name: m.name, size: 30 }), m.name, sel ? h('span', { className: 'pill-view ml-2' }, 'filtered') : null),
          h('span', { className: 'pnum hide-sm' }, fmt(m.playerList.length)),
          h('span', { className: 'pnum' }, fmt(m.drops)),
          h('span', { className: 'pnum v' }, p.priced ? fmt(m.value) : share + '%'),
          h('span', { className: 'meter' }, h('i', { style: { width: Math.max(2, Math.round(v / max * 100)) + '%' } }))),
        h('div', { className: 'pbody' },
          h('div', { className: 'flex flex-wrap items-center gap-3 mb-3' },
            h('button', { type: 'button', className: 'btn sm' + (sel ? '' : ' primary'), onClick: function () { p.onMap(m.name); } }, sel ? 'Remove map filter' : 'Show only this map'),
            p.priced && m.best && m.best.price > 0 ? h('span', { className: 'text-[13px] text-muted inline-flex items-center gap-2' }, 'Best drop:', h(Dot, { name: m.best.item, size: 20 }), h('b', { className: 'text-fg font-semibold' }, m.best.item), 'by ' + m.best.player + ' (' + fmt(m.best.price) + ')') : null,
            m.big && !p.hidden ? h('span', { className: 'text-[13px] text-muted' }, m.big + ' big ' + (m.big === 1 ? 'drop' : 'drops')) : null),
          h('div', { className: 'grid gap-6 md:grid-cols-2' },
            h(MapFarmers, { m: m, priced: p.priced, player: p.player, onPlayer: p.onPlayer, onProfile: p.onProfile }),
            h('div', null, h(Label, null, 'What drops here'),
              items.map(function (x) {
                return h('div', { key: x.name, className: 'flex items-center gap-2.5 py-1.5 border-b border-line last:border-0' },
                  h(Dot, { name: x.name, size: 26 }), h('span', { className: 'flex-1 min-w-0 break-words font-medium' }, x.name),
                  h('span', { className: 'font-display tabular-nums text-[13px]' }, 'x' + x.count), p.priced && x.value ? h('span', { className: 'text-xs text-muted tabular-nums w-[110px] text-right' }, fmt(x.value)) : null);
              }))),
          h('div', { className: 'mt-5 border-t border-line pt-4' }, h(WhenFound, { rows: byMap[m.name] || [], src: srcOffset(p.config), limited: p.day }))));
    }
    return h('section', { role: 'tabpanel', 'aria-label': 'Maps' },
      h(PageHead, { title: 'Maps', sub: maps.length + (maps.length === 1 ? ' map' : ' maps') + (p.day ? ' on ' + p.day : '') + (p.player ? ' for ' + playerLabel(p.player) : '') + '. Open a map to see who farms there and what drops.' },
        p.priced ? [h('button', { key: 'd', type: 'button', className: 'btn', 'aria-pressed': by === 'drops', onClick: function () { setSortBy('drops'); } }, 'By drops'), h('button', { key: 'v', type: 'button', className: 'btn', 'aria-pressed': by === 'value', onClick: function () { setSortBy('value'); } }, 'By value')] : null),
      maps.length ? h('div', { className: 'card px-0 pb-3 pt-2 overflow-hidden' },
        h('div', { className: 'mrow head' }, h('span', null, '#'), h('span', null, 'Map'), h('span', { className: 'text-right hide-sm' }, 'Players'), h('span', { className: 'text-right' }, 'Drops'), h('span', { className: 'text-right' }, p.priced ? 'Est. value (' + cur + ')' : 'Share')),
        slicePage(maps, pgNo, size).map(row),
        h('div', { className: 'px-3' }, h(Pager, { total: maps.length, page: pgNo, size: size, sizes: SIZES, onPage: setPage, onSize: function (n) { setSize(n); setPage(1); }, noun: 'maps' })))
        : h('div', { className: 'card' }, h(Empty, { icon: 'pin', title: 'No maps to show', action: p.hasFilters ? ['Reset filters', p.reset] : null }, p.hasFilters ? 'No drops match these filters.' : 'Maps appear here once drops are imported.')));
  }

  /* ---------- week against week ---------- */
  function CompareView(p) {
    var an = useState(''), anchorSel = an[0], setAnchor = an[1], md = useState('rolling'), mode = md[0], setMode = md[1], mt = useState('drops'), metric = mt[0], setMetric = mt[1];
    var today = C.utcISO(new Date()), latest = '';
    p.rows.forEach(function (d) { if (d.date > latest) latest = d.date; });
    var anchor = anchorSel || (latest && latest < C.addDays(today, -6) ? latest : today), A, B;
    if (mode === 'calendar') {
      var dow = new Date(anchor + 'T00:00:00').getDay(), ws = C.addDays(anchor, -((dow + 6) % 7));
      A = { from: ws, to: C.addDays(ws, 6) }; B = { from: C.addDays(ws, -7), to: C.addDays(ws, -1) };
    } else { A = { from: C.addDays(anchor, -6), to: anchor }; B = { from: C.addDays(anchor, -13), to: C.addDays(anchor, -7) }; }
    var a = useMemo(function () { return C.windowStats(p.rows, A.from, A.to); }, [p.rows, A.from, A.to]);
    var b = useMemo(function () { return C.windowStats(p.rows, B.from, B.to); }, [p.rows, B.from, B.to]);
    var cur = p.config.currency, mk = p.priced ? metric : 'drops', thisName = mode === 'calendar' ? 'This week' : 'Last 7 days', prevName = mode === 'calendar' ? 'Previous week' : 'Previous 7 days';
    function range(w) { return fmtDay(w.from) + ' \u2013 ' + fmtDay(w.to); }
    function tile(label, av, bv, money, sub) {
      return h('div', { key: label, className: 'card px-4 py-3.5 min-w-0' }, h(Label, null, label),
        h('div', { className: 'kfit font-display font-bold leading-tight tabular-nums whitespace-nowrap text-[22px]' }, h('span', { style: fitStyle(fmt(av), 26, money ? cur : '') }, fmt(av)), money ? h('small', { className: 'text-sm font-medium text-muted ml-1' }, cur) : null),
        h('div', { className: 'text-xs mt-1 flex flex-wrap items-center gap-x-2' }, h(Delta, { a: av, b: bv }), h('span', { className: 'text-muted' }, 'was ' + fmt(bv))));
    }
    var tiles = [tile('Drops', a.drops, b.drops, false)];
    if (p.priced) tiles.push(tile('Est. value', a.value, b.value, true));
    tiles.push(tile('Active players', a.players.length, b.players.length, false));
    if (p.config.alertThreshold > 0 && !p.hidden) tiles.push(tile('Big drops', a.big, b.big, false));
    var rankKey = p.priced ? 'value' : 'drops', bIdx = {}; b.players.forEach(function (x, i) { bIdx[x.key] = { i: i, x: x }; });
    var topPl = a.players.slice(0, 10);
    var bMaps = {}; b.maps.forEach(function (m) { bMaps[m.name] = m; });
    var bItems = {}; b.items.forEach(function (m) { bItems[m.name] = m; });
    var mapsTop = a.maps.slice().sort(function (x, y) { return y.drops - x.drops || x.name.localeCompare(y.name); }).slice(0, 8);
    function listRow(name, icon, av, bv) {
      return h('div', { key: name, className: 'flex items-center gap-2.5 py-1.5 border-b border-line last:border-0' },
        icon ? h(Dot, { name: name, size: 24 }) : null, h('span', { className: 'flex-1 min-w-0 break-words font-medium' }, name),
        h('span', { className: 'font-display tabular-nums text-[13px] w-10 text-right' }, av), h('span', { className: 'text-xs text-muted tabular-nums w-10 text-right' }, bv), h('span', { className: 'w-[120px] text-right text-xs' }, h(Delta, { a: av, b: bv })));
    }
    var empty = !a.drops && !b.drops;
    return h('section', { role: 'tabpanel', 'aria-label': 'Compare weeks' },
      h(PageHead, { title: 'Compare weeks', sub: 'Everything here uses all drops. The day and filter bar does not apply.' },
        h('button', { type: 'button', className: 'btn', 'aria-pressed': mode === 'rolling', onClick: function () { setMode('rolling'); } }, 'Last 7 days'),
        h('button', { type: 'button', className: 'btn', 'aria-pressed': mode === 'calendar', onClick: function () { setMode('calendar'); } }, 'Calendar week (Mon\u2013Sun)'),
        h('label', { className: 'inline-flex items-center gap-2 text-[13px] text-muted' }, mode === 'calendar' ? 'Week of' : 'Ending',
          h('input', { type: 'date', className: 'input', value: anchor, max: C.addDays(today, 0), onChange: function (e) { if (e.target.value) setAnchor(e.target.value); } })),
        anchorSel ? h('button', { type: 'button', className: 'btn ghost sm', onClick: function () { setAnchor(''); } }, 'Reset date') : null),
      h('div', { className: 'flex flex-wrap gap-x-6 gap-y-1 mb-3 text-[13px]' },
        h('span', { className: 'inline-flex items-center gap-2' }, h('i', { className: 'dot', style: { background: 'var(--accent)' } }), h('b', null, thisName), h('span', { className: 'text-muted' }, range(A))),
        h('span', { className: 'inline-flex items-center gap-2' }, h('i', { className: 'dot', style: { background: 'var(--card-3)', border: '1px solid rgba(255,255,255,.3)' } }), h('b', null, prevName), h('span', { className: 'text-muted' }, range(B)))),
      empty ? h('div', { className: 'card' }, h(Empty, null, 'No drops in either week. Pick another date above.')) : h(R.Fragment, null,
        h('section', { className: 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(200px,1fr))] mb-4', 'aria-label': 'Week totals' }, tiles),
        h('div', { className: 'card mb-4' },
          h('div', { className: 'flex flex-wrap items-center justify-between gap-2 mb-2' }, h(Label, null, 'Day by day'),
            p.priced ? h('div', { className: 'flex gap-2' }, h('button', { type: 'button', className: 'btn sm', 'aria-pressed': mk === 'drops', onClick: function () { setMetric('drops'); } }, 'Drops'), h('button', { type: 'button', className: 'btn sm', 'aria-pressed': mk === 'value', onClick: function () { setMetric('value'); } }, 'Est. value')) : null),
          h(CompareChart, { a: a.series, b: b.series, metric: mk })),
        h('div', { className: 'card px-0 pb-2 pt-3 mb-4' },
          h('div', { className: 'px-4' }, h(Label, null, 'Top players'), p.hidden ? h(RankNote, { text: 'Prices are hidden, so you see drop counts, but the order still follows what the drops are worth.' }) : null),
          topPl.length ? h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl' },
            h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Player'), h('th', { className: 'r' }, thisName), h('th', { className: 'r' }, prevName), h('th', null, 'Change'), h('th', null, 'Rank'))),
            h('tbody', null, topPl.map(function (x, i) {
              var was = bIdx[x.key], av = x[rankKey], bv = was ? was.x[rankKey] : 0, mv = was ? was.i - i : null;
              return h('tr', { key: x.key },
                h('td', { className: 'mono' }, i + 1),
                h('td', null, h(Tag, { tag: x.tag }), h(PlayerLink, { pk: x.key, name: x.name, player: p.player, onPick: p.onPlayer })),
                h('td', { className: 'num' }, fmt(av) + (p.priced ? '' : ' drops')), h('td', { className: 'num text-muted' }, fmt(bv)),
                h('td', null, h(Delta, { a: av, b: bv })),
                h('td', null, mv === null ? h('span', { className: 'delta up' }, 'NEW') : mv > 0 ? h('span', { className: 'delta up' }, '\u25B2 ' + mv) : mv < 0 ? h('span', { className: 'delta down' }, '\u25BC ' + Math.abs(mv)) : h('span', { className: 'delta same' }, '\u2022')));
            })))) : h(Empty, null, 'No players this week.')),
        h('div', { className: 'grid gap-4 md:grid-cols-2' },
          h('div', { className: 'card' }, h('div', { className: 'flex items-center gap-2 mb-1' }, h(Label, null, 'Top items'), h('span', { className: 'text-[11px] text-muted ml-auto' }, 'now / before')),
            a.items.slice(0, 8).map(function (x) { return listRow(x.name, true, x.count, bItems[x.name] ? bItems[x.name].count : 0); })),
          h('div', { className: 'card' }, h('div', { className: 'flex items-center gap-2 mb-1' }, h(Label, null, 'Top maps'), h('span', { className: 'text-[11px] text-muted ml-auto' }, 'now / before')),
            mapsTop.map(function (x) { return listRow(x.name, false, x.drops, bMaps[x.name] ? bMaps[x.name].drops : 0); })))));
  }

  /* ---------- shareable image (PNG for Discord) ---------- */
  function loadImg(src) { return new Promise(function (res) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = src; }); }
  function rrect(ctx, x, y, w, h2, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h2, r); ctx.arcTo(x + w, y + h2, x, y + h2, r); ctx.arcTo(x, y + h2, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fitFont(ctx, text, maxW, size, weight, fam, min) { var s = size; for (; ;) { ctx.font = weight + ' ' + s + 'px ' + fam; if (ctx.measureText(text).width <= maxW || s <= min) return s; s -= 1; } }
  function cut(ctx, text, maxW) { if (ctx.measureText(text).width <= maxW) return text; while (text.length > 1 && ctx.measureText(text + '\u2026').width > maxW) text = text.slice(0, -1); return text + '\u2026'; }
  /* Draws one player's drops as a card in the site's look: art banner, stat tiles, item icons with names, value column and a total. */
  function renderPlayerCard(pl, o) {
    var FD = '"Space Grotesk", "Segoe UI", system-ui, sans-serif', FB = 'Inter, "Segoe UI", system-ui, sans-serif';
    var W = 820, PAD = 32, S = 2, ROW = 58, MAX = 10, cur = o.currency, priced = o.priced;
    var names = Object.keys(pl.items).sort(function (a, b) { return pl.items[b].count - pl.items[a].count || (pl.items[b].value - pl.items[a].value) || a.localeCompare(b); });
    var show = names.slice(0, MAX), more = names.length - show.length;
    var best = null; show.forEach(function (n) { var pr = o.prices[n] || 0; if (pr > 0 && (!best || pr > best.price)) best = { name: n, price: pr }; });
    names.forEach(function (n) { var pr = o.prices[n] || 0; if (pr > 0 && (!best || pr > best.price)) best = { name: n, price: pr }; });
    var fonts = ['700 38px "Space Grotesk"', '600 17px Inter', '500 13px Inter', '700 12px "Space Grotesk"', '600 18px "Space Grotesk"'];
    var wait = Promise.all(fonts.map(function (f) { return document.fonts && document.fonts.load ? document.fonts.load(f).catch(function () {}) : null; }));
    var timeout = new Promise(function (r) { setTimeout(r, 2500); });
    var imgs = {}, jobs = show.map(function (n) { return loadImg('/assets/icons/' + iconSlug(n) + '.png').then(function (im) { imgs[n] = im; }); });
    var extra = Promise.all([loadImg('/assets/bg.webp'), loadImg('/assets/logo.png')]);
    return Promise.race([wait, timeout]).then(function () { return Promise.all(jobs.concat([extra])); }).then(function (res) {
      var bg = res[res.length - 1][0], logo = res[res.length - 1][1];
      var bannerH = 250, tilesY = 206, tileH = 88, labelY = 326, rowsY = 344, rowsEnd = rowsY + show.length * ROW + (more > 0 ? 34 : 0), totalY = rowsEnd + 14, totalH = 66, footY = totalY + totalH + 28, H = footY + 24;
      var cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
      var ctx = cv.getContext('2d'); ctx.scale(S, S); ctx.textBaseline = 'alphabetic';
      // page and art banner
      ctx.fillStyle = '#070a10'; ctx.fillRect(0, 0, W, H);
      if (bg) { var bw = W, bh = W * bg.height / bg.width; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, bannerH); ctx.clip(); ctx.drawImage(bg, 0, -34, bw, bh); ctx.restore(); }
      var g1 = ctx.createLinearGradient(0, 0, 0, bannerH); g1.addColorStop(0, 'rgba(7,10,16,.30)'); g1.addColorStop(.55, 'rgba(7,10,16,.62)'); g1.addColorStop(1, 'rgba(7,10,16,1)'); ctx.fillStyle = g1; ctx.fillRect(0, 0, W, bannerH);
      var g2 = ctx.createLinearGradient(0, 0, W, 0); g2.addColorStop(0, 'rgba(7,10,16,.85)'); g2.addColorStop(.62, 'rgba(7,10,16,.15)'); g2.addColorStop(1, 'rgba(7,10,16,0)'); ctx.fillStyle = g2; ctx.fillRect(0, 0, W, bannerH);
      var gt = ctx.createLinearGradient(0, 0, W, 0); gt.addColorStop(0, '#d97706'); gt.addColorStop(.5, '#fbbf24'); gt.addColorStop(1, '#d97706'); ctx.fillStyle = gt; ctx.fillRect(0, 0, W, 4);
      // brand row
      if (logo) ctx.drawImage(logo, PAD, 24, 38, 40);
      ctx.fillStyle = '#fff'; ctx.font = '700 15px ' + FD; try { ctx.letterSpacing = '2.4px'; } catch (e) {} ctx.fillText('CABAL SAGE', PAD + 50, 42);
      ctx.fillStyle = '#94a3b8'; ctx.font = '500 12px ' + FB; try { ctx.letterSpacing = '0px'; } catch (e) {} ctx.fillText('Unique drop tracker', PAD + 50, 60);
      ctx.textAlign = 'right'; ctx.fillStyle = '#cbd5e1'; ctx.font = '500 13px ' + FB; ctx.fillText(cut(ctx, o.scope || 'All drops', 400), W - PAD, 42); ctx.textAlign = 'left';
      // medal, tag, name
      var mx = PAD + 26, my = 136, rk = o.rank, mg = ctx.createLinearGradient(mx - 24, my - 24, mx + 24, my + 24);
      if (rk === 1) { mg.addColorStop(0, '#fde68a'); mg.addColorStop(1, '#f59e0b'); } else if (rk === 2) { mg.addColorStop(0, '#f1f5f9'); mg.addColorStop(1, '#94a3b8'); } else if (rk === 3) { mg.addColorStop(0, '#f3c19a'); mg.addColorStop(1, '#b4713c'); } else { mg.addColorStop(0, '#1c2433'); mg.addColorStop(1, '#151c27'); }
      ctx.save(); ctx.shadowColor = rk <= 3 ? 'rgba(245,158,11,.55)' : 'rgba(0,0,0,0)'; ctx.shadowBlur = 18; ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 24, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      if (rk > 3) { ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(mx, my, 24, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = rk <= 3 ? '#1a1207' : '#e2e8f0'; ctx.font = '700 22px ' + FD; ctx.textAlign = 'center'; ctx.fillText(String(rk), mx, my + 8); ctx.textAlign = 'left';
      var nx = PAD + 66;
      if (pl.tag) { ctx.fillStyle = '#94a3b8'; ctx.font = '600 14px ' + FB; ctx.fillText(pl.tag, nx, 120); }
      ctx.fillStyle = '#fff'; fitFont(ctx, pl.name, W - nx - PAD, 40, '700', FD, 22); ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 14; ctx.fillText(pl.name, nx, pl.tag ? 158 : 148); ctx.restore();
      ctx.fillStyle = '#b6c2d4'; ctx.font = '500 14px ' + FB; ctx.fillText('Rank #' + rk + '  \u2022  ' + pl.drops + (pl.drops === 1 ? ' unique drop' : ' unique drops'), nx, pl.tag ? 182 : 174);
      // stat tiles
      var gap = 12, inner = W - PAD * 2 - gap * 2, tw = priced ? [inner * .24, inner * .42, inner * .34] : [inner * .4, inner * .3, inner * .3], tx = PAD;
      function tile(x, w, label, drawVal, accent) {
        ctx.save(); rrect(ctx, x, tilesY, w, tileH, 14); ctx.fillStyle = accent ? 'rgba(245,158,11,.10)' : 'rgba(21,28,39,.92)'; ctx.fill(); ctx.strokeStyle = accent ? 'rgba(245,158,11,.45)' : 'rgba(255,255,255,.09)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#94a3b8'; ctx.font = '700 11px ' + FD; try { ctx.letterSpacing = '1.6px'; } catch (e) {} ctx.fillText(label.toUpperCase(), x + 16, tilesY + 26); try { ctx.letterSpacing = '0px'; } catch (e) {}
        drawVal(x + 16, w - 32);
      }
      tile(tx, tw[0], 'Drops', function (x) { ctx.fillStyle = '#fff'; ctx.font = '700 32px ' + FD; ctx.fillText(fmt(pl.drops), x, tilesY + 66); }); tx += tw[0] + gap;
      if (priced) {
        tile(tx, tw[1], 'Est. value', function (x, w) { var unit = ' ' + cur; ctx.font = '500 13px ' + FB; var uw = ctx.measureText(unit).width; var s = fitFont(ctx, fmt(pl.value), w - uw - 4, 32, '700', FD, 14); ctx.fillStyle = '#fbbf24'; ctx.fillText(fmt(pl.value), x, tilesY + 66); var vw = ctx.measureText(fmt(pl.value)).width; ctx.fillStyle = '#94a3b8'; ctx.font = '500 13px ' + FB; ctx.fillText(unit, x + vw + 2, tilesY + 66); }, true); tx += tw[1] + gap;
        tile(tx, tw[2], 'Best drop', function (x, w) { if (!best) { ctx.fillStyle = '#94a3b8'; ctx.font = '500 15px ' + FB; ctx.fillText('-', x, tilesY + 62); return; } ctx.fillStyle = '#fff'; fitFont(ctx, fmt(best.price), w, 24, '700', FD, 13); ctx.fillText(fmt(best.price), x, tilesY + 56); ctx.fillStyle = '#94a3b8'; ctx.font = '500 12px ' + FB; ctx.fillText(cut(ctx, best.name, w), x, tilesY + 76); });
      } else {
        tile(tx, tw[1], 'Items', function (x) { ctx.fillStyle = '#fff'; ctx.font = '700 32px ' + FD; ctx.fillText(String(names.length), x, tilesY + 66); }); tx += tw[1] + gap;
        tile(tx, tw[2], 'Top item', function (x, w) { ctx.fillStyle = '#fff'; ctx.font = '600 15px ' + FB; ctx.fillText(cut(ctx, names[0] || '-', w), x, tilesY + 62); });
      }
      // items
      ctx.fillStyle = '#94a3b8'; ctx.font = '700 11px ' + FD; try { ctx.letterSpacing = '1.6px'; } catch (e) {} ctx.fillText('ITEMS DROPPED', PAD, labelY); try { ctx.letterSpacing = '0px'; } catch (e) {}
      var lg = ctx.createLinearGradient(PAD + 118, 0, W - PAD, 0); lg.addColorStop(0, 'rgba(245,158,11,.5)'); lg.addColorStop(1, 'rgba(245,158,11,0)'); ctx.fillStyle = lg; ctx.fillRect(PAD + 118, labelY - 4, W - PAD * 2 - 118, 1.5);
      var valW = 0; ctx.font = '600 18px ' + FD; if (priced) show.forEach(function (n) { var it = pl.items[n]; valW = Math.max(valW, ctx.measureText((o.prices[n] > 0) ? fmt(it.value) : '-').width); });
      var qtyX = W - PAD - (priced ? valW + 22 : 0) - 56;
      show.forEach(function (n, i) {
        var it = pl.items[n], y = rowsY + i * ROW, cy = y + ROW / 2, im = imgs[n], pr = o.prices[n] || 0, isz = 42, ix = PAD, iy = cy - isz / 2;
        if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.022)'; rrect(ctx, PAD - 10, y + 2, W - PAD * 2 + 20, ROW - 4, 12); ctx.fill(); }
        ctx.save(); rrect(ctx, ix, iy, isz, isz, 9); ctx.clip();
        if (im) ctx.drawImage(im, ix, iy, isz, isz); else { ctx.fillStyle = 'hsl(' + hue(n) + ' 40% 26%)'; ctx.fillRect(ix, iy, isz, isz); ctx.fillStyle = '#e2e8f0'; ctx.font = '700 20px ' + FD; ctx.textAlign = 'center'; ctx.fillText((n.replace(/^[^A-Za-z0-9]+/, '').charAt(0) || '?').toUpperCase(), ix + isz / 2, iy + isz / 2 + 7); ctx.textAlign = 'left'; }
        ctx.restore();
        var slot = /(\d+)-slot\s*$/i.exec(n);
        if (slot) { ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(ix + isz - 3, iy + isz - 3, 9, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#0a0a0a'; ctx.font = '700 11px ' + FD; ctx.textAlign = 'center'; ctx.fillText(slot[1], ix + isz - 3, iy + isz + 1); ctx.textAlign = 'left'; }
        var tx0 = ix + isz + 16, nameMax = qtyX - tx0 - 14;
        ctx.fillStyle = '#f1f5f9'; ctx.font = '600 17px ' + FB; ctx.fillText(cut(ctx, n, nameMax), tx0, priced && it.count > 1 && pr ? cy - 3 : cy + 6);
        if (priced && it.count > 1 && pr) { ctx.fillStyle = '#7c8aa0'; ctx.font = '500 12px ' + FB; ctx.fillText(fmt(pr) + ' each', tx0, cy + 16); }
        // quantity pill
        var qt = '\u00D7' + it.count; ctx.font = '700 14px ' + FD; var qw = Math.max(38, ctx.measureText(qt).width + 22), qx = qtyX + 56 - qw;
        ctx.fillStyle = 'rgba(255,255,255,.08)'; rrect(ctx, qx, cy - 13, qw, 26, 13); ctx.fill(); ctx.fillStyle = '#e2e8f0'; ctx.textAlign = 'center'; ctx.fillText(qt, qx + qw / 2, cy + 5); ctx.textAlign = 'left';
        if (priced) { ctx.textAlign = 'right'; ctx.font = '600 18px ' + FD; ctx.fillStyle = pr ? '#fbbf24' : '#64748b'; ctx.fillText(pr ? fmt(it.value) : '-', W - PAD, cy + 6); ctx.textAlign = 'left'; }
      });
      if (more > 0) { ctx.fillStyle = '#94a3b8'; ctx.font = '500 13px ' + FB; ctx.fillText('+ ' + more + (more === 1 ? ' more item' : ' more items') + ' not shown', PAD, rowsY + show.length * ROW + 22); }
      // total bar
      var tg = ctx.createLinearGradient(PAD, 0, W - PAD, 0); tg.addColorStop(0, 'rgba(245,158,11,.20)'); tg.addColorStop(1, 'rgba(245,158,11,.06)');
      ctx.save(); rrect(ctx, PAD - 10, totalY, W - PAD * 2 + 20, totalH, 16); ctx.fillStyle = tg; ctx.fill(); ctx.strokeStyle = 'rgba(245,158,11,.5)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
      ctx.fillStyle = '#fbbf24'; ctx.font = '700 12px ' + FD; try { ctx.letterSpacing = '2px'; } catch (e) {} ctx.fillText('TOTAL', PAD + 6, totalY + 28); try { ctx.letterSpacing = '0px'; } catch (e) {}
      ctx.fillStyle = '#cbd5e1'; ctx.font = '500 14px ' + FB; ctx.fillText(pl.drops + (pl.drops === 1 ? ' drop' : ' drops') + ' across ' + names.length + (names.length === 1 ? ' item' : ' items'), PAD + 6, totalY + 49);
      if (priced) { ctx.textAlign = 'right'; ctx.font = '500 14px ' + FB; var cw = ctx.measureText(' ' + cur).width; ctx.fillStyle = '#94a3b8'; ctx.fillText(' ' + cur, W - PAD - 4, totalY + 42); fitFont(ctx, fmt(pl.value), 330, 30, '700', FD, 16); ctx.fillStyle = '#fbbf24'; ctx.fillText(fmt(pl.value), W - PAD - 4 - cw, totalY + 42); ctx.textAlign = 'left'; }
      // footer
      ctx.fillStyle = '#64748b'; ctx.font = '500 12px ' + FB; ctx.fillText(o.site || '', PAD, footY); ctx.textAlign = 'right'; ctx.fillText('Days and times in UTC', W - PAD, footY); ctx.textAlign = 'left';
      return new Promise(function (resolve, reject) { cv.toBlob(function (b) { b ? resolve({ blob: b, width: cv.width, height: cv.height }) : reject(new Error('Could not create the image.')); }, 'image/png'); });
    });
  }
  /* ---------- leaderboard image ---------- */
  function medalGrad(ctx, rk, x, y, r) {
    var g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    if (rk === 1) { g.addColorStop(0, '#fde68a'); g.addColorStop(1, '#f59e0b'); } else if (rk === 2) { g.addColorStop(0, '#f1f5f9'); g.addColorStop(1, '#94a3b8'); } else if (rk === 3) { g.addColorStop(0, '#f3c19a'); g.addColorStop(1, '#b4713c'); } else { g.addColorStop(0, '#1c2433'); g.addColorStop(1, '#151c27'); }
    return g;
  }
  /* The top players as one card: medal, avatar, name, favourite item icons, a share bar and the value. o: { players, totals, priced, currency, scope, site, rankBy } */
  function renderBoardCard(o) {
    var FD = '"Space Grotesk", "Segoe UI", system-ui, sans-serif', FB = 'Inter, "Segoe UI", system-ui, sans-serif', FC = '"Cinzel Decorative", Georgia, serif';
    var W = 820, PAD = 32, S = 2, ROW = 74, list = o.players, n = list.length, priced = o.priced, cur = o.currency;
    var picks = list.map(function (pl) { return Object.keys(pl.items).sort(function (a, b) { return pl.items[b].count - pl.items[a].count || pl.items[b].value - pl.items[a].value || a.localeCompare(b); }).slice(0, 3); });
    var need = {}; picks.forEach(function (a) { a.forEach(function (nm) { need[nm] = 1; }); });
    var imgs = {}, jobs = Object.keys(need).map(function (nm) { return loadImg('/assets/icons/' + iconSlug(nm) + '.png').then(function (im) { imgs[nm] = im; }); });
    var fonts = ['700 40px "Cinzel Decorative"', '700 20px "Space Grotesk"', '600 18px Inter', '500 13px Inter', '700 12px "Space Grotesk"'];
    var wait = Promise.all(fonts.map(function (f) { return document.fonts && document.fonts.load ? document.fonts.load(f).catch(function () {}) : null; }));
    var timeout = new Promise(function (r) { setTimeout(r, 2500); }), extra = Promise.all([loadImg('/assets/bg.webp'), loadImg('/assets/logo.png')]);
    return Promise.race([wait, timeout]).then(function () { return Promise.all(jobs.concat([extra])); }).then(function (res) {
      var bg = res[res.length - 1][0], logo = res[res.length - 1][1];
      var bannerH = 204, y0 = bannerH + 14, totalY = y0 + n * ROW + 14, totalH = 64, footY = totalY + totalH + 28, H = footY + 24;
      var cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
      var ctx = cv.getContext('2d'); ctx.scale(S, S); ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#070a10'; ctx.fillRect(0, 0, W, H);
      if (bg) { var bh = W * bg.height / bg.width; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, bannerH); ctx.clip(); ctx.drawImage(bg, 0, -30, W, bh); ctx.restore(); }
      var g1 = ctx.createLinearGradient(0, 0, 0, bannerH); g1.addColorStop(0, 'rgba(7,10,16,.28)'); g1.addColorStop(.55, 'rgba(7,10,16,.6)'); g1.addColorStop(1, 'rgba(7,10,16,1)'); ctx.fillStyle = g1; ctx.fillRect(0, 0, W, bannerH);
      var g2 = ctx.createLinearGradient(0, 0, W, 0); g2.addColorStop(0, 'rgba(7,10,16,.86)'); g2.addColorStop(.6, 'rgba(7,10,16,.15)'); g2.addColorStop(1, 'rgba(7,10,16,0)'); ctx.fillStyle = g2; ctx.fillRect(0, 0, W, bannerH);
      var gt = ctx.createLinearGradient(0, 0, W, 0); gt.addColorStop(0, '#d97706'); gt.addColorStop(.5, '#fbbf24'); gt.addColorStop(1, '#d97706'); ctx.fillStyle = gt; ctx.fillRect(0, 0, W, 4);
      if (logo) ctx.drawImage(logo, PAD, 24, 38, 40);
      ctx.fillStyle = '#fff'; ctx.font = '700 15px ' + FD; try { ctx.letterSpacing = '2.4px'; } catch (e) {} ctx.fillText('CABAL SAGE', PAD + 50, 42);
      ctx.fillStyle = '#94a3b8'; ctx.font = '500 12px ' + FB; try { ctx.letterSpacing = '0px'; } catch (e) {} ctx.fillText('Unique drop tracker', PAD + 50, 60);
      ctx.textAlign = 'right'; ctx.fillStyle = '#cbd5e1'; ctx.font = '500 13px ' + FB; ctx.fillText(cut(ctx, o.scope || 'All drops', 400), W - PAD, 42); ctx.textAlign = 'left';
      ctx.fillStyle = '#fff'; ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 16; ctx.font = '700 40px ' + FC; ctx.fillText(n >= 10 ? 'Top 10 players' : 'Top ' + n + (n === 1 ? ' player' : ' players'), PAD, 140); ctx.restore();
      ctx.fillStyle = '#b6c2d4'; ctx.font = '500 14px ' + FB; ctx.fillText('Ranked by ' + (o.rankBy === 'value' && priced ? 'estimated value (' + cur + ')' : o.rankV ? 'value' : 'number of drops') + '  \u2022  ' + o.totals.players + (o.totals.players === 1 ? ' player' : ' players') + ' in total', PAD, 170);
      var maxV = 1; list.forEach(function (pl) { var v = priced ? pl.value : pl.drops; if (v > maxV) maxV = v; });
      ctx.font = '700 19px ' + FD; var valW = 90; list.forEach(function (pl) { valW = Math.max(valW, ctx.measureText(priced ? fmt(pl.value) : fmt(pl.drops) + ' drops').width); });
      var colX = W - PAD - valW - 16 - 3 * 36;
      list.forEach(function (pl, i) {
        var y = y0 + i * ROW, cy = y + ROW / 2, rk = i + 1;
        if (i === 0) { var hg = ctx.createLinearGradient(PAD - 10, 0, W - PAD + 10, 0); hg.addColorStop(0, 'rgba(245,158,11,.20)'); hg.addColorStop(1, 'rgba(245,158,11,.05)'); ctx.fillStyle = hg; rrect(ctx, PAD - 10, y + 3, W - PAD * 2 + 20, ROW - 6, 14); ctx.fill(); ctx.strokeStyle = 'rgba(245,158,11,.4)'; ctx.lineWidth = 1; ctx.stroke(); }
        else if (i % 2 === 0) { ctx.fillStyle = 'rgba(255,255,255,.025)'; rrect(ctx, PAD - 10, y + 3, W - PAD * 2 + 20, ROW - 6, 14); ctx.fill(); }
        var mx = PAD + 16;
        ctx.save(); ctx.shadowColor = rk <= 3 ? 'rgba(245,158,11,.45)' : 'rgba(0,0,0,0)'; ctx.shadowBlur = 12; ctx.fillStyle = medalGrad(ctx, rk, mx, cy, 16); ctx.beginPath(); ctx.arc(mx, cy, 16, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        if (rk > 3) { ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(mx, cy, 16, 0, Math.PI * 2); ctx.stroke(); }
        ctx.fillStyle = rk <= 3 ? '#1a1207' : '#cbd5e1'; ctx.font = '700 15px ' + FD; ctx.textAlign = 'center'; ctx.fillText(String(rk), mx, cy + 5.5); ctx.textAlign = 'left';
        var ax = PAD + 62, hu = hue(pl.name), ag = ctx.createLinearGradient(ax - 20, cy - 20, ax + 20, cy + 20); ag.addColorStop(0, 'hsl(' + hu + ' 55% 40%)'); ag.addColorStop(1, 'hsl(' + ((hu + 40) % 360) + ' 55% 22%)');
        ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(ax, cy, 20, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = rk === 1 ? '#fbbf24' : 'rgba(255,255,255,.2)'; ctx.lineWidth = rk === 1 ? 2 : 1; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '700 18px ' + FD; ctx.textAlign = 'center'; ctx.fillText((pl.name.replace(/^[^A-Za-z0-9]+/, '').charAt(0) || '?').toUpperCase(), ax, cy + 6.5); ctx.textAlign = 'left';
        var nx = PAD + 94, nameMax = colX - nx - 16, hasTag = !!pl.tag;
        if (hasTag) { ctx.fillStyle = '#7c8aa0'; ctx.font = '600 11px ' + FB; ctx.fillText(pl.tag, nx, cy - 19); }
        ctx.fillStyle = '#f8fafc'; ctx.font = '700 19px ' + FD; ctx.fillText(cut(ctx, pl.name, nameMax), nx, hasTag ? cy + 1 : cy - 4);
        ctx.fillStyle = '#8b99ad'; ctx.font = '500 12px ' + FB; ctx.fillText(pl.drops + (pl.drops === 1 ? ' drop' : ' drops') + (pl.big ? '  \u2022  ' + pl.big + ' big' : ''), nx, hasTag ? cy + 18 : cy + 13);
        var bw = nameMax, bx = nx, by = y + ROW - 14, ratio = Math.max(0.02, (priced ? pl.value : pl.drops) / maxV);
        ctx.fillStyle = 'rgba(255,255,255,.08)'; rrect(ctx, bx, by, bw, 4, 2); ctx.fill();
        var bgr = ctx.createLinearGradient(bx, 0, bx + bw, 0); bgr.addColorStop(0, '#d97706'); bgr.addColorStop(1, '#fbbf24'); ctx.fillStyle = bgr; rrect(ctx, bx, by, Math.max(4, bw * ratio), 4, 2); ctx.fill();
        picks[i].forEach(function (nm, k) {
          var ix = colX + k * 36, iy = cy - 15, im = imgs[nm];
          ctx.save(); rrect(ctx, ix, iy, 30, 30, 7); ctx.clip();
          if (im) ctx.drawImage(im, ix, iy, 30, 30); else { ctx.fillStyle = 'hsl(' + hue(nm) + ' 40% 26%)'; ctx.fillRect(ix, iy, 30, 30); ctx.fillStyle = '#e2e8f0'; ctx.font = '700 14px ' + FD; ctx.textAlign = 'center'; ctx.fillText((nm.replace(/^[^A-Za-z0-9]+/, '').charAt(0) || '?').toUpperCase(), ix + 15, iy + 20); ctx.textAlign = 'left'; }
          ctx.restore();
        });
        ctx.textAlign = 'right'; ctx.font = '700 19px ' + FD; ctx.fillStyle = priced ? '#fbbf24' : '#f1f5f9'; ctx.fillText(priced ? fmt(pl.value) : fmt(pl.drops) + ' drops', W - PAD, cy + 6.5); ctx.textAlign = 'left';
      });
      var tg = ctx.createLinearGradient(PAD, 0, W - PAD, 0); tg.addColorStop(0, 'rgba(245,158,11,.20)'); tg.addColorStop(1, 'rgba(245,158,11,.06)');
      ctx.save(); rrect(ctx, PAD - 10, totalY, W - PAD * 2 + 20, totalH, 16); ctx.fillStyle = tg; ctx.fill(); ctx.strokeStyle = 'rgba(245,158,11,.5)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
      ctx.fillStyle = '#fbbf24'; ctx.font = '700 12px ' + FD; try { ctx.letterSpacing = '2px'; } catch (e) {} ctx.fillText('ALL PLAYERS', PAD + 6, totalY + 28); try { ctx.letterSpacing = '0px'; } catch (e) {}
      ctx.fillStyle = '#cbd5e1'; ctx.font = '500 14px ' + FB; ctx.fillText(o.totals.players + (o.totals.players === 1 ? ' player' : ' players') + '  \u2022  ' + fmt(o.totals.drops) + ' drops', PAD + 6, totalY + 49);
      if (priced) { ctx.textAlign = 'right'; ctx.font = '500 14px ' + FB; var cw = ctx.measureText(' ' + cur).width; ctx.fillStyle = '#94a3b8'; ctx.fillText(' ' + cur, W - PAD - 4, totalY + 42); fitFont(ctx, fmt(o.totals.value), 330, 30, '700', FD, 16); ctx.fillStyle = '#fbbf24'; ctx.fillText(fmt(o.totals.value), W - PAD - 4 - cw, totalY + 42); ctx.textAlign = 'left'; }
      ctx.fillStyle = '#64748b'; ctx.font = '500 12px ' + FB; ctx.fillText(o.site || '', PAD, footY); ctx.textAlign = 'right'; ctx.fillText('Days and times in UTC', W - PAD, footY); ctx.textAlign = 'left';
      return new Promise(function (resolve, reject) { cv.toBlob(function (b) { b ? resolve({ blob: b, width: cv.width, height: cv.height }) : reject(new Error('Could not create the image.')); }, 'image/png'); });
    });
  }

  /* Preview window for the image: copy it, download it, or share it (phones). */
  function CardModal(p) {
    var st = useState(null), res = st[0], setRes = st[1], er = useState(''), err = er[0], setErr = er[1], urlS = useState(''), url = urlS[0], setUrl = urlS[1];
    var isBoard = p.req.kind === 'board', pl = p.req.pl || { name: 'Top players' }, file = isBoard ? 'cabal-sage-top-players.png' : 'cabal-sage-' + String(pl.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '.png';
    useEffect(function () {
      var alive = true, made = '';
      (isBoard ? renderBoardCard({ players: p.req.players, totals: p.req.totals, rankBy: p.req.rankBy, rankV: p.hidden, currency: p.config.currency, priced: p.priced, scope: p.req.scope, site: location.host })
        : renderPlayerCard(pl, { rank: p.req.rank, prices: p.prices, currency: p.config.currency, priced: p.priced, scope: p.req.scope, site: location.host })).then(function (r) { if (!alive) return; made = URL.createObjectURL(r.blob); setUrl(made); setRes(r); }).catch(function (e) { if (alive) setErr((e && e.message) || 'Could not create the image.'); });
      function esc(e) { if (e.key === 'Escape') p.onClose(); }
      document.addEventListener('keydown', esc);
      return function () { alive = false; document.removeEventListener('keydown', esc); if (made) URL.revokeObjectURL(made); };
    }, []);
    function copy() {
      if (!res) return;
      if (!navigator.clipboard || !window.ClipboardItem) { p.say('This browser cannot copy images. Use Download instead.'); return; }
      navigator.clipboard.write([new ClipboardItem({ 'image/png': res.blob })]).then(function () { p.say('Image copied. Paste it in Discord with Ctrl+V.', 3500); }).catch(function () { p.say('Copy was blocked. Use Download instead.'); });
    }
    function download() { if (!res) return; var a = document.createElement('a'); a.href = url; a.download = file; document.body.appendChild(a); a.click(); document.body.removeChild(a); }
    function share() { try { var f = new File([res.blob], file, { type: 'image/png' }); navigator.share({ files: [f], title: (isBoard ? 'Top players' : pl.name) + ' \u2022 Cabal Sage' }).catch(function () {}); } catch (e) {} }
    var canShare = res && navigator.canShare && navigator.share && (function () { try { return navigator.canShare({ files: [new File([res.blob], file, { type: 'image/png' })] }); } catch (e) { return false; } })();
    return h('div', { className: 'modal-back', onClick: function (e) { if (e.target === e.currentTarget) p.onClose(); } },
      h('div', { className: 'modal', role: 'dialog', 'aria-modal': true, 'aria-label': 'Share image for ' + (isBoard ? 'top players' : pl.name) },
        h('div', { className: 'flex items-center justify-between gap-3 mb-3' }, h('h2', { className: 'sec-title' }, 'Share image'), h('button', { type: 'button', className: 'btn ghost sm', onClick: p.onClose, autoFocus: true }, 'Close')),
        err ? h('p', { className: 'banner' }, err) : url ? h('img', { className: 'card-preview', src: url, alt: isBoard ? 'Top players leaderboard' : 'Drop card for ' + pl.name }) : h('div', { className: 'card-skel', 'aria-busy': true }, 'Drawing the image...'),
        h('div', { className: 'flex flex-wrap gap-2 mt-3' },
          h('button', { type: 'button', className: 'btn primary', disabled: !res, onClick: copy }, 'Copy image'),
          h('button', { type: 'button', className: 'btn', disabled: !res, onClick: download }, 'Download PNG'),
          canShare ? h('button', { type: 'button', className: 'btn', onClick: share }, 'Share...') : null),
        h('p', { className: 'text-xs text-muted mt-2' }, 'Paste it straight into Discord, or download it and drop it in a channel.')));
  }

  /* ---------- where to farm ---------- */
  /* What the player sees when a map row is opened in the Farm guide: who found the item there and how often, when, and what else drops. */
  function FarmDetail(p) {
    var sp = useState(false), all = sp[0], setAll = sp[1], m = p.m, cur = p.config.currency, price = p.prices[p.item] || 0;
    var data = useMemo(function () {
      var mine = p.rows.filter(function (d) { return d.map === m.name; }), its = mine.filter(function (d) { return d.item === p.item; });
      var first = its[0].date, last = its[0].date, days = {};
      its.forEach(function (d) { if (d.date < first) first = d.date; if (d.date > last) last = d.date; days[d.date] = 1; });
      var from = first, floor = C.addDays(last, -59); if (floor > from) from = floor;
      return {
        first: first, last: last, activeDays: Object.keys(days).length, cut: from !== first,
        series: C.dailySeries(its, from, last),
        recent: its.slice().sort(function (a, b) { return a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0; }).slice(0, 6),
        others: C.groupItems(mine.filter(function (d) { return d.item !== p.item; })).slice(0, 6), mineN: mine.length
      };
    }, [p.rows, p.item, m.name]);
    var pl = m.playerList, maxP = pl[0] ? pl[0].count : 1, shown = all ? pl : pl.slice(0, 10);
    function stat(label, value, sub) { return h('div', { key: label, className: 'fstat' }, h('div', { className: 'fstat-l' }, label), h('div', { className: 'fstat-v' }, value), sub ? h('div', { className: 'fstat-s' }, sub) : null); }
    var stats = [
      stat('Seen here', fmt(m.count), p.pct(m.conc) + ' of the ' + fmt(m.mapTotal) + ' drops on this map'),
      stat('Players', fmt(pl.length), pl.length === 1 ? 'player found it' : 'players found it'),
      stat('Per active day', (Math.round(m.count / Math.max(1, data.activeDays) * 10) / 10) + '', data.activeDays + (data.activeDays === 1 ? ' day' : ' days') + ' with a drop')
    ];
    if (price) stats.push(stat('Value found here', fmt(m.count * price), cur));
    stats.push(stat('First to last seen', fmtDay(data.first) === fmtDay(data.last) ? fmtDay(data.first) : fmtDay(data.first) + ' \u2013 ' + fmtDay(data.last)));
    return h('div', { className: 'pbody fdetail' },
      h('div', { className: 'fstats' }, stats),
      h('div', { className: 'grid gap-6 lg:grid-cols-2 mt-4' },
        h('div', null, h(Label, null, 'Who found it here (' + pl.length + ')'),
          shown.map(function (x) {
            return h('div', { key: x.key, className: 'bar' },
              h('span', { className: 'name' }, h(Tag, { tag: x.tag }), h('button', { type: 'button', className: 'plink', title: 'Open profile of ' + x.name, onClick: function () { p.onProfile(x.key); } }, x.name)),
              h('span', { className: 'num' }, x.count + (x.count === 1 ? ' drop' : ' drops') + ' \u00b7 ' + p.pct(x.count / m.count)),
              h('span', { className: 'track' }, h('span', { className: 'fill', style: { width: Math.round(x.count / maxP * 100) + '%' } })));
          }),
          pl.length > 10 ? h('button', { type: 'button', className: 'linkbtn', onClick: function () { setAll(!all); } }, all ? 'Show the top 10 only' : 'Show all ' + pl.length + ' players') : null),
        h('div', null,
          h(Label, null, 'Per day here' + (data.cut ? ' (last 60 days)' : '')),
          h(TimeChart, { gid: 'gfd', h: 170, label: 'Drops of ' + p.item + ' per day on ' + m.name, points: data.series.map(function (x) { return { v: x.drops, label: fmtDay(x.date), title: fmtDay(x.date) + ': ' + x.drops + (x.drops === 1 ? ' drop' : ' drops') }; }) }),
          h('div', { className: 'mt-4' }, h(Label, null, 'Latest here'),
            data.recent.map(function (d, i) {
              return h('div', { key: i, className: 'flex items-center gap-2.5 py-1.5 border-b border-line last:border-0 text-[13px]' }, h(Avatar, { name: d.player, size: 24 }),
                h('span', { className: 'flex-1 min-w-0 truncate' }, h(Tag, { tag: d.tag }), d.player), h('span', { className: 'text-muted tabular-nums' }, fmtDay(d.date) + ' \u00b7 ' + (d.time || '-')));
            })),
          data.others.length ? h('div', { className: 'mt-4' }, h(Label, null, 'Also drops on this map'),
            data.others.map(function (x) {
              return h('div', { key: x.name, className: 'flex items-center gap-2.5 py-1.5 border-b border-line last:border-0' }, h(Dot, { name: x.name, size: 24 }),
                h('span', { className: 'flex-1 min-w-0 break-words text-[13px] font-medium' }, x.name), h('span', { className: 'font-display tabular-nums text-[13px]' }, 'x' + fmt(x.count)), h('span', { className: 'text-xs text-muted tabular-nums w-12 text-right' }, p.pct(x.count / data.mineN)));
            })) : null)));
  }


  function FarmView(p) {
    var op = useState({}), openMaps = op[0], setOpenMaps = op[1], pd = useState('all'), period = pd[0], setPeriod = pd[1], pg = useState(1), page = pg[0], setPage = pg[1], sz = useState(10), size = sz[0], setSize = sz[1];
    var from = period === 'all' ? '' : C.addDays(C.utcISO(new Date()), period === '7' ? -6 : -29);
    var scoped = useMemo(function () { return from ? p.rows.filter(function (d) { return d.date >= from; }) : p.rows; }, [p.rows, from]);
    var chipList = useMemo(function () { return C.groupItems(scoped).map(function (x) { return [x.name, x.count]; }); }, [scoped]);
    var item = p.item || (chipList[0] ? chipList[0][0] : '');
    var st = useMemo(function () { return item ? C.farmStats(scoped, item) : null; }, [scoped, item]);
    var cur = p.config.currency, price = item ? (p.prices[item] || 0) : 0;
    var sel = {}; if (item) sel[item] = 1;
    function pick(name) { setPage(1); setOpenMaps({}); p.setItem(name); }
    var maps = st ? st.maps : [], pgNo = clampPage(page, maps.length, size), start = (pgNo - 1) * size, maxC = maps.length ? maps[0].count : 1;
    var odds = null; maps.forEach(function (m) { if (m.count >= 3 && (!odds || m.score > odds.score)) odds = m; });
    var peak = []; if (st) st.hours.map(function (c, hr) { return [hr, c]; }).sort(function (a, b) { return b[1] - a[1] || a[0] - b[0]; }).slice(0, 3).forEach(function (x) { if (x[1] > 0) peak.push(x); });
    function pct(x) { return (x >= 0.1 ? Math.round(x * 100) : Math.round(x * 1000) / 10) + '%'; }
    function hr2(n) { return (n < 10 ? '0' : '') + n + ':00'; }
    function row(m, i) {
      var rank = start + i, few = m.count < 3;
      return h('details', { key: m.name + '|' + item, className: 'fdet rise-row', style: { '--i': i }, onToggle: function (e) { var o = e.currentTarget.open, nm = m.name; setOpenMaps(function (cur) { var n = Object.assign({}, cur); n[nm] = o; return n; }); } },
        h('summary', { className: 'frow' },
          rank < 3 ? h('span', { className: 'rankchip r' + (rank + 1) }, rank + 1) : h('span', { className: 'rank' }, rank + 1),
          h('div', { className: 'min-w-0' },
            h('div', { className: 'flex flex-wrap items-center gap-2' }, h('span', { className: 'pname flex items-center gap-2' }, h(MapIcon, { name: m.name, size: 28 }), m.name),
              rank === 0 ? h('span', { className: 'tagpill gold' }, 'Top pick') : null, odds && odds.name === m.name ? h('span', { className: 'tagpill green' }, 'Best odds') : null, few ? h('span', { className: 'tagpill' }, 'Few samples') : null),
            h('div', { className: 'text-xs text-muted mt-0.5 break-words' }, 'Found by ' + m.playerList.slice(0, 3).map(function (x) { return (x.tag ? x.tag + ' ' : '') + x.name + ' \u00d7' + x.count; }).join(' \u00b7 ') + (m.playerList.length > 3 ? ' +' + (m.playerList.length - 3) + ' more' : '')),
            h('div', { className: 'meter mt-1.5', style: { gridColumn: 'auto' } }, h('i', { style: { width: Math.max(3, Math.round(m.count / maxC * 100)) + '%' } }))),
          h('span', { className: 'pnum' }, fmt(m.count)), h('span', { className: 'pnum hide-sm' }, pct(m.share)), h('span', { className: 'pnum v' }, pct(m.conc)), h('span', { className: 'pnum hide-sm text-muted' }, fmtDay(m.last)),
          h('span', { className: 'frow-act' }, h('button', { type: 'button', className: 'linkbtn', onClick: function (e) { e.preventDefault(); e.stopPropagation(); p.onOpenMap(m.name); } }, 'Open map'), h('span', { className: 'chev', 'aria-hidden': true }, '\u25BE'))),
        openMaps[m.name] ? h(FarmDetail, { m: m, rows: scoped, item: item, prices: p.prices, config: p.config, pct: pct, onProfile: p.onProfile }) : null);
    }
    return h('section', { role: 'tabpanel', 'aria-label': 'Where to farm' },
      h(PageHead, { title: 'Where to farm', sub: 'Pick an item to see which maps it has dropped on, ranked from the logged unique drops.' },
        [['all', 'All time'], ['30', 'Last 30 days'], ['7', 'Last 7 days']].map(function (x) { return h('button', { key: x[0], type: 'button', className: 'btn', 'aria-pressed': period === x[0], onClick: function () { setPeriod(x[0]); setPage(1); } }, x[1]); })),
      h('div', { className: 'card mb-4' }, h(Label, null, 'Choose an item'), chipList.length ? h(Chips, { list: chipList, sel: sel, noun: 'items', icons: true, limit: 12, onClear: function () { pick(''); }, onToggle: pick }) : h(Empty, null, 'No drops in this period.')),
      st && item ? h('div', { key: item },
        h('div', { className: 'card farm-hero mb-4 rise' },
          h('div', { className: 'flex flex-wrap items-center gap-4' },
            h(ItemIcon, { name: item, size: 64 }),
            h('div', { className: 'min-w-0 flex-1' },
              h('h3', { className: 'font-display font-bold text-[22px] leading-tight break-words' }, item),
              h('p', { className: 'text-[13px] text-muted mt-0.5' }, st.total ? fmt(st.total) + (st.total === 1 ? ' drop' : ' drops') + ' on ' + maps.length + (maps.length === 1 ? ' map' : ' maps') + (price ? ' \u00b7 worth ' + fmt(price) + ' ' + cur + ' each' : '') : 'No drops of this item in this period.')),
            maps.length ? h('div', { className: 'farm-pick' }, h('span', { className: 'text-[11px] uppercase tracking-[0.1em] text-muted font-semibold' }, 'Best place to look'), h('b', { className: 'font-display text-[20px] text-gold flex items-center gap-2 leading-tight' }, h(MapIcon, { name: maps[0].name, size: 40 }), maps[0].name),
              h('span', { className: 'text-xs text-muted' }, fmt(maps[0].count) + ' of ' + fmt(st.total) + ' drops (' + pct(maps[0].share) + ')' + (odds && odds.name !== maps[0].name ? ' \u00b7 best odds on ' + odds.name + ' (' + pct(odds.conc) + ')' : ''))) : null)),
        maps.length ? h('div', { className: 'card px-0 pb-3 pt-2 mb-4 overflow-hidden' },
          h('div', { className: 'frow head' }, h('span', null, '#'), h('span', null, 'Map'), h('span', { className: 'text-right' }, 'Seen'), h('span', { className: 'text-right hide-sm' }, 'Of item'), h('span', { className: 'text-right', title: 'Share of all unique drops on that map that were this item' }, 'Of map'), h('span', { className: 'text-right hide-sm' }, 'Last seen'), h('span', null)),
          slicePage(maps, pgNo, size).map(row),
          h('div', { className: 'px-3' }, h(Pager, { total: maps.length, page: pgNo, size: size, sizes: SIZES, onPage: setPage, onSize: function (n) { setSize(n); setPage(1); }, noun: 'maps' }))) : null,
        st.total ? h('div', { className: 'card mb-3' },
          h('div', { className: 'flex flex-wrap items-baseline justify-between gap-2 mb-1' }, h(Label, null, 'When it drops (UTC hour)'), peak.length ? h('span', { className: 'text-[13px] text-muted' }, 'Peak: ' + peak.map(function (x) { return hr2(x[0]) + ' (' + x[1] + ')'; }).join(' \u00b7 ')) : null),
          h(TimeChart, { gid: 'gfarm', label: 'Drops of ' + item + ' by UTC hour', points: st.hours.map(function (c, hr) { return { v: c, label: hr2(hr).slice(0, 2), title: hr2(hr) + ' UTC: ' + c + (c === 1 ? ' drop' : ' drops') }; }) })) : null,
        h('p', { className: 'text-xs text-muted' }, 'Based on logged unique drops, not kill counts, so treat it as a guide. "Of map" is how much of that map\u2019s unique drops were this item. Best odds weighs how many drops were logged, so a small map cannot win on luck. Click a map to see who found the item there. More logged drops make the advice better.')) : null);
  }

  /* ---------- player profile ---------- */
  function ProfileView(p) {
    var hs = useState(1), histPage = hs[0], setHistPage = hs[1], hz = useState(10), histSize = hz[0], setHistSize = hz[1], mt = useState('drops'), metric = mt[0], setMetric = mt[1];
    var mine = useMemo(function () { return p.rows.filter(function (d) { return d.tag + d.player === p.pk; }); }, [p.rows, p.pk]);
    var players = useMemo(function () { return C.groupPlayers(p.rows, p.priced || p.hidden ? 'value' : 'drops'); }, [p.rows, p.priced, p.hidden]);
    var idx = -1; players.forEach(function (x, i) { if (x.key === p.pk) idx = i; });
    if (!mine.length || idx < 0) return h('section', { 'aria-label': 'Player profile' }, h('div', { className: 'mb-3' }, h(Back, { label: 'Back to players', onClick: p.onBack })), h('div', { className: 'card' }, h(Empty, null, 'No drops found for this player.')));
    var pl = players[idx], cur = p.config.currency, first = mine[0].date, last = mine[0].date;
    mine.forEach(function (d) { if (d.date < first) first = d.date; if (d.date > last) last = d.date; });
    var series = C.dailySeries(mine, first, last), active = series.filter(function (x) { return x.drops > 0; }).length, mk = p.priced ? metric : 'drops';
    var points;
    if (series.length > 90) {
      points = []; for (var i = 0; i < series.length; i += 7) { var chunk = series.slice(i, i + 7), v = 0; chunk.forEach(function (x) { v += x[mk]; }); points.push({ v: v, label: fmtDay(chunk[0].date), title: 'Week of ' + fmtDay(chunk[0].date) + ': ' + fmt(v) }); }
    } else points = series.map(function (x) { return { v: x[mk], label: fmtDay(x.date), title: fmtDay(x.date) + ': ' + fmt(x[mk]) + (mk === 'value' ? ' ' + cur : ' drops') }; });
    var maps = C.counts(mine, 'map'), items = C.groupItems(mine), fav = maps[0];
    var metrics = X.playerMetrics(mine, { firstMap: p.fame ? p.fame.firstMap : {}, wins: p.wins || {} }), badges = X.playerBadges(metrics).filter(function (b) { return !(p.hidden && b.id === 'big'); });
    var bestList = p.priced ? mine.filter(function (d) { return d.price > 0; }).sort(function (x, y) { return y.price - x.price || (x.ts < y.ts ? 1 : -1); }).slice(0, 8) : [];
    var history = mine.slice().sort(function (x, y) { return x.ts < y.ts ? 1 : x.ts > y.ts ? -1 : 0; });
    var pgNo = clampPage(histPage, history.length, histSize), hstart = (pgNo - 1) * histSize;
    function K(label, value, sub, fit) {
      return h('div', { key: label, className: 'card px-4 py-3.5 min-w-0' }, h(Label, null, label),
        fit ? h('div', { className: 'kfit font-display font-bold leading-tight tabular-nums whitespace-nowrap text-[20px] flex items-center' }, fit.icon || null,
          h('span', { style: fitStyle(fit.text, 24, fit.unit || (fit.icon ? 'iiii' : '')) }, fit.text), fit.unit ? h('small', { className: 'text-sm font-medium text-muted ml-1' }, fit.unit) : null)
          : h('div', { className: 'font-display font-bold text-[24px] leading-tight break-words tabular-nums' }, value),
        sub ? h('div', { className: 'text-xs text-muted mt-0.5 break-words' }, sub) : null);
    }
    function copyAll() {
      var text = C.discordText(pl, { rank: idx + 1, prices: p.prices, currency: cur, priced: p.priced, scope: ['All time'], times: false });
      copyText(text, function () { p.say(pl.name + ' copied. Paste it in Discord.'); }, function () { p.say('Copy failed'); });
    }
    var maxMap = maps.length ? maps[0][1] : 1;
    return h('section', { role: 'region', 'aria-label': 'Player profile' },
      h('div', { className: 'mb-3' }, h(Back, { label: 'Back to players', onClick: p.onBack })),
      h('div', { className: 'card mb-4 flex flex-wrap items-center justify-between gap-4' },
        h('div', { className: 'min-w-0' },
          h('h2', { className: 'font-display font-bold text-[28px] leading-tight break-words' }, h(Tag, { tag: pl.tag }), pl.name),
          h('p', { className: 'text-[13px] text-muted mt-1' }, 'Rank ' + (idx + 1) + ' of ' + players.length + (p.priced ? ' by est. value' : p.hidden ? ' by value' : ' by drops') + ' \u00b7 first drop ' + fmtDay(first) + ' \u00b7 latest ' + fmtDay(last) + ' \u00b7 ' + active + (active === 1 ? ' active day' : ' active days'))),
        h('div', { className: 'flex flex-wrap gap-2' },
          h('button', { type: 'button', className: 'btn primary sm', onClick: copyAll }, 'Copy for Discord'),
          h('button', { type: 'button', className: 'btn sm', onClick: function () { p.onImage(pl, idx + 1, 'All time'); } }, 'Create image'),
          h('button', { type: 'button', className: 'btn sm', onClick: function () { p.onFilter(p.pk); } }, 'Filter the site to this player'))),
      h(BadgeRow, { badges: badges, metrics: metrics }),
      h('section', { className: 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(170px,1fr))] mb-4', 'aria-label': 'Player totals' },
        K('Drops', fmt(pl.drops), pl.big && !p.hidden ? pl.big + ' big' : ''),
        p.priced ? K('Est. value', null, 'avg ' + fmt(pl.value / pl.drops) + ' per drop', { text: fmt(pl.value), unit: cur }) : null,
        K('Per active day', (Math.round(pl.drops / Math.max(active, 1) * 10) / 10) + '', 'drops on days they played'),
        bestList.length ? K('Best drop', null, bestList[0].item + ' on ' + fmtDay(bestList[0].date), { icon: h(Dot, { name: bestList[0].item, size: 28 }), text: fmt(bestList[0].price) }) : null,
        fav ? K('Favorite map', h(MapTag, { name: fav[0], size: 22 }), fav[1] + (fav[1] === 1 ? ' drop' : ' drops') + ' (' + Math.round(fav[1] / pl.drops * 100) + '%)') : null),
      h('div', { className: 'card mb-4' },
        h('div', { className: 'flex flex-wrap items-center justify-between gap-2 mb-2' }, h(Label, null, series.length > 90 ? 'Drops per week' : 'Drops per day'),
          p.priced ? h('div', { className: 'flex gap-2' }, h('button', { type: 'button', className: 'btn sm', 'aria-pressed': mk === 'drops', onClick: function () { setMetric('drops'); } }, 'Drops'), h('button', { type: 'button', className: 'btn sm', 'aria-pressed': mk === 'value', onClick: function () { setMetric('value'); } }, 'Est. value')) : null),
        h(TimeChart, { points: points, label: 'Drops over time for ' + pl.name })),
      h('div', { className: 'grid gap-4 md:grid-cols-2 mb-4' },
        h('div', { className: 'card' }, h(Label, null, 'Favorite maps'),
          maps.slice(0, 8).map(function (x) {
            return h('div', { key: x[0], className: 'bar' }, h('span', { className: 'name' }, x[0]), h('span', { className: 'num' }, x[1] + ' \u00b7 ' + Math.round(x[1] / pl.drops * 100) + '%'), h('span', { className: 'track' }, h('span', { className: 'fill', style: { width: Math.round(x[1] / maxMap * 100) + '%' } })));
          })),
        h('div', { className: 'card' }, h(Label, null, bestList.length ? 'Best drops' : 'Items dropped'),
          bestList.length ? bestList.map(function (d, i) {
            return h('div', { key: i, className: 'flex items-center gap-2.5 py-1.5 border-b border-line last:border-0' }, h(Dot, { name: d.item, size: 26 }),
              h('span', { className: 'flex-1 min-w-0' }, h('span', { className: 'block font-medium break-words' }, d.item), h('span', { className: 'block text-xs text-muted' }, d.map + ' \u00b7 ' + fmtDay(d.date) + (d.time ? ' \u00b7 ' + d.time : ''))),
              h('span', { className: 'font-display tabular-nums text-[13px] text-gold' }, fmt(d.price)));
          }) : items.slice(0, 8).map(function (x) {
            return h('div', { key: x.name, className: 'flex items-center gap-2.5 py-1.5 border-b border-line last:border-0' }, h(Dot, { name: x.name, size: 26 }), h('span', { className: 'flex-1 min-w-0 break-words font-medium' }, x.name), h('span', { className: 'font-display tabular-nums text-[13px]' }, 'x' + x.count));
          }))),
      bestList.length ? h('div', { className: 'card mb-4' }, h(Label, null, 'Items dropped'),
        h('div', { className: 'grid gap-x-8 md:grid-cols-2' }, items.slice(0, 12).map(function (x) {
          return h('div', { key: x.name, className: 'flex items-center gap-2.5 py-1.5 border-b border-line' }, h(Dot, { name: x.name, size: 26 }), h('span', { className: 'flex-1 min-w-0 break-words font-medium' }, x.name),
            h('span', { className: 'font-display tabular-nums text-[13px]' }, 'x' + x.count), p.priced && x.value ? h('span', { className: 'text-xs text-muted tabular-nums w-[110px] text-right' }, fmt(x.value)) : null);
        }))) : null,
      h('div', { className: 'card px-0 pb-3 pt-3' },
        h('div', { className: 'px-4' }, h(Label, null, 'Drop history')),
        h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl' },
          h('thead', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Time (UTC)'), h('th', null, 'Item'), h('th', null, 'Map'), p.priced ? h('th', { className: 'r' }, 'Est. value') : null, h('th', { className: 'cp' }, h('span', { className: 'sr-only' }, 'Copy')))),
          h('tbody', null, slicePage(history, pgNo, histSize).map(function (d, i) {
            return h('tr', { key: hstart + i }, h('td', { className: 'mono' }, fmtDay(d.date)), h('td', { className: 'mono' }, d.time || '-'), h('td', { className: 'item' }, h(ItemLink, { name: d.item }), d.big ? ' ' : null, d.big ? h(Big) : null), h('td', null, h('span', { className: 'mappill' }, h(MapIcon, { name: d.map, size: 16 }), d.map)), p.priced ? h('td', { className: 'num' }, d.price ? fmt(d.price) : '-') : null, h('td', { className: 'cp' }, h(CopyBtn, { text: dropText(d, cur, p.priced) })));
          })))),
        h('div', { className: 'px-3' }, h(Pager, { total: history.length, page: pgNo, size: histSize, sizes: SIZES, onPage: setHistPage, onSize: function (n) { setHistSize(n); setHistPage(1); }, noun: 'drops' }))));
  }

  /* ====================================================================================================
     New in this version: today strip, rarity glow, item pages and hover cards, seasons, hall of fame,
     quick search, big-drop celebration, phone navigation, skeletons, density and shortcuts.
     ==================================================================================================== */

  /* ---------- small shared pieces ---------- */
  /* One small button that copies the text of its table row. */
  function CopyBtn(p) {
    var st = useState(false), done = st[0], setDone = st[1], t = useRef(null);
    useEffect(function () { return function () { clearTimeout(t.current); }; }, []);
    return h('button', { type: 'button', className: 'rowcopy' + (done ? ' done' : ''), title: 'Copy this row', 'aria-label': 'Copy this row',
      onClick: function (e) { e.stopPropagation(); copyText(p.text, function () { setDone(true); clearTimeout(t.current); t.current = setTimeout(function () { setDone(false); }, 1400); }, function () {}); } },
      h(KIcon, { name: done ? 'check' : 'copy', size: 14 }));
  }
  function DensityToggle(p) {
    return h('div', { className: 'seg', role: 'group', 'aria-label': 'Table density' },
      [['comfortable', 'Comfortable'], ['compact', 'Compact']].map(function (x) { return h('button', { key: x[0], type: 'button', 'aria-pressed': p.density === x[0], onClick: function () { p.setDensity(x[0]); } }, x[1]); }));
  }
  function RarityPill(p) { return p.tier && p.tier !== 'common' ? h('span', { className: 'rpill r-' + p.tier }, X.RARITY_LABEL[p.tier]) : h('span', { className: 'rpill r-common' }, X.RARITY_LABEL.common); }
  function RarityLegend() {
    var k = useContext(Kit);
    if (!Object.keys(k.rarity).length) return null;
    return h('div', { className: 'rlegend', 'aria-label': 'Icon glow shows rarity' }, h('span', null, 'Icon glow by ' + (k.hidden ? 'rarity' : k.rarityBy === 'price' ? 'price' : 'how rarely it drops') + ':'),
      ['gold', 'purple', 'blue'].map(function (t) { return h('span', { key: t, className: 'rl r-' + t }, h('i'), X.RARITY_LABEL[t]); }));
  }
  function PLink(p) { return h('span', null, h(Tag, { tag: p.tag }), h('button', { type: 'button', className: 'plink', title: 'Open profile of ' + p.name, onClick: function () { p.onProfile(p.pk); } }, p.name)); }

  /* ---------- badges ---------- */
  function BadgeRow(p) {
    var b = p.badges, next = b.filter(function (x) { return x.next; }).slice(0, 3);
    return h('div', { className: 'card mb-4' },
      h('div', { className: 'flex flex-wrap items-baseline justify-between gap-2 mb-2.5' }, h(Label, null, 'Badges'), b.length ? h('span', { className: 'text-xs text-muted' }, b.length + (b.length === 1 ? ' earned' : ' earned')) : null),
      b.length ? h('div', { className: 'flex flex-wrap gap-2' }, b.map(function (x) {
        return h('span', { key: x.id, className: 'badge-chip t-' + x.tone, title: x.desc + (x.next ? '. Next: ' + x.next[1] : '. Top tier reached.') },
          h(KIcon, { name: x.icon, size: 16 }), h('b', null, x.label), x.levels > 1 ? h('span', { className: 'lv' }, x.level + '/' + x.levels) : null);
      })) : h('p', { className: 'text-[13px] text-muted' }, 'No badges yet. The first ones are 5 drops in a day, a 3-day streak or 5 different items.'),
      next.length ? h('p', { className: 'text-xs text-muted mt-2.5' }, 'Next up: ' + next.map(function (x) { return x.next[1] + ' (now ' + x.value + ')'; }).join(' \u00b7 ')) : null);
  }

  /* ---------- today so far ---------- */
  function ResetClock() {
    var st = useState(Date.now()), now = st[0], setNow = st[1];
    useEffect(function () { var t = setInterval(function () { setNow(Date.now()); }, 1000); return function () { clearInterval(t); }; }, []);
    var q = C.utcISO(new Date(now)).split('-');
    return h('span', { className: 'tabular-nums' }, X.fmtClock(Date.UTC(+q[0], +q[1] - 1, +q[2] + 1) - now));
  }
  function TodayStrip(p) {
    var t = p.today, cur = p.cur, top = t.top, big = t.biggest, last = t.latest, pick = p.priced && big ? big : last;
    function cell(label, body) { return h('div', { className: 'today-c' }, h('span', { className: 'today-l' }, label), body); }
    return h('section', { className: 'card today', 'aria-label': 'Today so far' },
      h('div', { className: 'today-h' }, h('i', { className: 'live', 'aria-hidden': true }), h('b', null, 'Today so far'), h('span', null, fmtDay(t.date) + ' \u00b7 UTC')),
      cell('Drops today', h('div', null, h('b', { className: 'today-v' + (t.count ? '' : ' dim') }, h(Num, { value: t.count })),
        h('span', { className: 'today-s' }, t.count ? t.players + (t.players === 1 ? ' player' : ' players') + (p.priced && t.value ? ' \u00b7 ' + fmtShort(t.value) + ' ' + cur : '') : (t.previous ? 'last drop ' + fmtDay(t.previous.date) : 'nothing logged yet')))),
      cell('Top finder', top ? h('div', null, h('span', { className: 'today-v sm flex items-center gap-2 min-w-0' }, h(Avatar, { name: top.name, size: 24 }), h(Tag, { tag: top.tag }),
        h('button', { type: 'button', className: 'plink truncate', onClick: function () { p.onProfile(top.key); } }, top.name)),
        h('span', { className: 'today-s' }, top.drops + (top.drops === 1 ? ' drop' : ' drops') + (p.priced && top.value ? ' \u00b7 ' + fmtShort(top.value) + ' ' + cur : '') + (p.hidden ? ' \u00b7 ranked by value' : '')))
        : h('div', null, h('b', { className: 'today-v dim sm' }, '\u2014'), h('span', { className: 'today-s' }, 'be the first'))),
      cell(p.priced && big ? 'Biggest drop' : 'Latest drop', pick ? h('div', null, h('span', { className: 'today-v sm flex items-center min-w-0' }, h(ItemLink, { name: pick.item, size: 26 })),
        h('span', { className: 'today-s' }, (p.priced && big ? fmt(big.price) + ' ' + cur + ' \u00b7 ' : '') + 'by ' + pick.player + (pick.time ? ' \u00b7 ' + pick.time : '')))
        : h('div', null, h('b', { className: 'today-v dim sm' }, '\u2014'), h('span', { className: 'today-s' }, 'no drops yet'))),
      cell('Day resets in', h('div', null, h('b', { className: 'today-v sm' }, h(ResetClock)), h('span', { className: 'today-s' }, 'UTC midnight'))));
  }

  /* ---------- hover card for items ---------- */
  function ItemHover() {
    var k = useContext(Kit), cs = useState(null), cur = cs[0], setCur = cs[1], tm = useRef(null), ht = useRef(null), ref = useRef(null), shown = useRef('');
    shown.current = cur ? cur.name : '';
    useEffect(function () {
      if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      function find(t) { return t && t.closest ? t.closest('[data-item]') : null; }
      function show(el) {
        var name = el.getAttribute('data-item'); clearTimeout(ht.current);
        if (shown.current === name) { clearTimeout(tm.current); return; }
        clearTimeout(tm.current); tm.current = setTimeout(function () { setCur({ name: name, rect: el.getBoundingClientRect() }); }, 220);
      }
      function hide() { clearTimeout(tm.current); clearTimeout(ht.current); ht.current = setTimeout(function () { setCur(null); }, 140); }
      function over(e) { var el = find(e.target); if (el) show(el); }
      function out(e) { var el = find(e.target); if (!el) return; if (e.relatedTarget && el.contains(e.relatedTarget)) return; hide(); }
      function off() { clearTimeout(tm.current); clearTimeout(ht.current); setCur(null); }
      function key(e) { if (e.key === 'Escape') off(); }
      document.addEventListener('mouseover', over); document.addEventListener('mouseout', out); document.addEventListener('focusin', over); document.addEventListener('focusout', out);
      document.addEventListener('keydown', key); window.addEventListener('scroll', off, true); window.addEventListener('blur', off);
      return function () {
        clearTimeout(tm.current); clearTimeout(ht.current);
        document.removeEventListener('mouseover', over); document.removeEventListener('mouseout', out); document.removeEventListener('focusin', over); document.removeEventListener('focusout', out);
        document.removeEventListener('keydown', key); window.removeEventListener('scroll', off, true); window.removeEventListener('blur', off);
      };
    }, []);
    useLayoutEffect(function () {
      var el = ref.current; if (!el || !cur) return;
      var r = cur.rect, w = el.offsetWidth, hh = el.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
      var left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8), top = r.bottom + 8;
      if (top + hh > vh - 8) top = Math.max(8, r.top - hh - 8);
      el.style.left = left + 'px'; el.style.top = top + 'px'; el.style.visibility = 'visible';
    }, [cur]);
    if (!cur) return null;
    var name = cur.name, s = k.sum[name], price = k.prices ? k.prices[name] || 0 : 0, tier = k.rarity[name] || 'common';
    function stat(l, v) { return h('div', { key: l, className: 'hc-s' }, h('span', null, l), h('b', null, v)); }
    return h('div', { ref: ref, className: 'hcard r-' + tier, role: 'tooltip', style: { visibility: 'hidden', left: 0, top: 0 },
      onMouseEnter: function () { clearTimeout(ht.current); }, onMouseLeave: function () { clearTimeout(ht.current); ht.current = setTimeout(function () { setCur(null); }, 140); } },
      h('div', { className: 'flex items-center gap-3 min-w-0' }, h(ItemIcon, { name: name, size: 48, noHover: true }),
        h('div', { className: 'min-w-0 flex-1' }, h('div', { className: 'font-display font-bold leading-tight break-words' }, name),
          h('div', { className: 'flex flex-wrap items-center gap-2 mt-1' }, h(RarityPill, { tier: tier }), k.hidden ? null : h('span', { className: 'text-xs ' + (price ? 'text-gold font-semibold' : 'text-muted') }, price ? fmt(price) + ' ' + k.cur : 'No price set')))),
      s ? h('div', { className: 'hc-grid' }, stat('Drops', fmt(s.count)), stat('Best map', s.bestMap ? h(MapTag, { name: s.bestMap.name, size: 16 }) : '-'), stat('Top finder', s.topFinder ? s.topFinder.name + ' \u00d7' + s.topFinder.count : '-'), stat('Last drop', fmtDay(s.last.date) + (s.last.time ? ' ' + s.last.time : ''))) : h('p', { className: 'text-xs text-muted mt-2' }, 'No drops logged yet.'),
      h('div', { className: 'hc-f' }, 'Click the item for its page'));
  }

  /* ---------- item page ---------- */
  /* Price over time: a step line, because a price stays the same until somebody changes it. */
  function PriceChart(p) {
    var pts = p.points;
    if (!pts.length) return h(Empty, { icon: 'coin' }, 'No price set yet.');
    var W = 720, H = 210, pl = 58, pr = 16, pt = 14, pb = 30, vals = pts.map(function (x) { return x[1]; }), lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var pad = (hi - lo) || hi * 0.25 || 1, y0 = Math.max(0, lo - pad * 0.4), y1 = hi + pad * 0.4;
    function dn(iso) { var q = iso.split('-'); return Date.UTC(+q[0], +q[1] - 1, +q[2]) / 864e5; }
    var d0 = dn(pts[0][0]), d1 = dn(pts[pts.length - 1][0]), span = Math.max(1, d1 - d0), single = pts.length === 1;
    function xAt(iso) { return single ? pl + (W - pl - pr) / 2 : pl + (dn(iso) - d0) / span * (W - pl - pr); }
    function yAt(v) { return pt + (H - pt - pb) * (1 - (v - y0) / (y1 - y0)); }
    var kids = [h('defs', { key: 'd' }, h('linearGradient', { id: 'gprice', x1: 0, y1: 0, x2: 0, y2: 1 }, h('stop', { offset: 0, stopColor: '#f59e0b', stopOpacity: 0.32 }), h('stop', { offset: 1, stopColor: '#f59e0b', stopOpacity: 0 })))], t, line = '', area = '';
    for (t = 0; t <= 3; t++) {
      var v = y0 + (y1 - y0) / 3 * t;
      kids.push(h('line', { key: 'g' + t, className: 'gridl', x1: pl, x2: W - pr, y1: yAt(v), y2: yAt(v) }));
      kids.push(h('text', { key: 'a' + t, className: 'axis', x: pl - 8, y: yAt(v) + 4, textAnchor: 'end' }, fmtShort(v)));
    }
    if (single) { line = 'M' + pl + ' ' + yAt(pts[0][1]) + ' H' + (W - pr); area = line + ' V' + yAt(y0) + ' H' + pl + ' Z'; }
    else {
      pts.forEach(function (x, i) { line += (i ? ' H' + xAt(x[0]) + ' V' + yAt(x[1]) : 'M' + xAt(x[0]) + ' ' + yAt(x[1])); });
      area = line + ' V' + yAt(y0) + ' H' + xAt(pts[0][0]) + ' Z';
    }
    kids.push(h('path', { key: 'ar', d: area, fill: 'url(#gprice)' }), h('path', { key: 'ln', d: line, fill: 'none', stroke: 'var(--accent)', strokeWidth: 2.2, strokeLinejoin: 'round', className: 'price-line' }));
    pts.forEach(function (x, i) { kids.push(h('circle', { key: 'p' + i, cx: xAt(x[0]), cy: yAt(x[1]), r: 4.2, fill: 'var(--bg)', stroke: 'var(--accent-hover)', strokeWidth: 2 }, h('title', null, fmtDay(x[0]) + ': ' + fmt(x[1]) + ' ' + p.cur))); });
    kids.push(h('text', { key: 'x0', className: 'axis', x: single ? xAt(pts[0][0]) : pl, y: H - 8, textAnchor: single ? 'middle' : 'start' }, fmtDay(pts[0][0])));
    if (!single) kids.push(h('text', { key: 'x1', className: 'axis', x: W - pr, y: H - 8, textAnchor: 'end' }, fmtDay(pts[pts.length - 1][0])));
    return h('svg', { className: 'w-full h-auto block', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Price of ' + p.name + ' over time' }, kids);
  }
  function ItemView(p) {
    var kit = useContext(Kit), name = p.name, s = p.sum[name], cur = p.config.currency, price = p.prices[name] || 0, tier = p.rarity[name] || 'common', today = p.today;
    var mine = useMemo(function () { return p.rows.filter(function (d) { return d.item === name; }); }, [p.rows, name]);
    var farm = useMemo(function () { return C.farmStats(p.rows, name); }, [p.rows, name]);
    var rs = useState(1), rpage = rs[0], setRpage = rs[1];
    if (!s) return h('section', { 'aria-label': 'Item' }, h('div', { className: 'mb-3' }, h(Back, { label: 'Back', onClick: p.onBack })), h('div', { className: 'card' }, h(Empty, { icon: 'box', title: 'No drops of this item yet' }, 'It will show up here after the first drop is imported.')));
    var series = X.priceSeries(p.config.priceHistory, name, price, today), first = s.first, last = s.last;
    var to = last.date > today ? last.date : today, from = C.addDays(to, -59); if (from < first.date) from = first.date;
    var daily = C.dailySeries(mine, from, to), cut = from !== first.date;
    var recent = mine.slice().sort(function (a, b) { return a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0; }), RSIZE = 8, rp = clampPage(rpage, recent.length, RSIZE);
    var finders = s.finders.slice(0, 8), maxF = finders[0] ? finders[0].count : 1, maps = farm.maps.slice(0, 6), maxM = maps[0] ? maps[0].count : 1;
    var change = null; if (series.length > 1 && !kit.hidden) { var a0 = series[0][1], a1 = series[series.length - 1][1]; change = { pct: Math.round((a1 - a0) / a0 * 100), from: series[0][0] }; }
    function pct(x) { return (x >= 0.1 ? Math.round(x * 100) : Math.round(x * 1000) / 10) + '%'; }
    function K(label, value, sub, fit) {
      return h('div', { key: label, className: 'card px-4 py-3.5 min-w-0' }, h(Label, null, label),
        fit ? h('div', { className: 'kfit font-display font-bold leading-tight tabular-nums whitespace-nowrap text-[20px]' }, h('span', { style: fitStyle(fit.text, 24, fit.unit) }, fit.text), h('small', { className: 'text-sm font-medium text-muted ml-1' }, fit.unit))
          : h('div', { className: 'font-display font-bold text-[22px] leading-tight break-words tabular-nums' }, value),
        sub ? h('div', { className: 'text-xs text-muted mt-0.5 break-words' }, sub) : null);
    }
    var discord = '**' + name + '**\n' + fmt(s.count) + ' drops' + (price ? ' \u00b7 ' + fmt(price) + ' ' + cur + ' each' : '') + (s.bestMap ? '\nBest map: ' + s.bestMap.name + ' (' + s.bestMap.count + ' drops)' : '') + (s.topFinder ? '\nTop finder: ' + s.topFinder.name + ' (' + s.topFinder.count + ')' : '');
    return h('section', { role: 'region', 'aria-label': 'Item ' + name },
      h('div', { className: 'mb-3' }, h(Back, { label: 'Back', onClick: p.onBack })),
      h('div', { className: 'card mb-4 itemhead r-' + tier },
        h('div', { className: 'flex flex-wrap items-center gap-4' },
          h('span', { className: 'ihero' }, h(ItemIcon, { name: name, size: 76, noHover: true })),
          h('div', { className: 'min-w-0 flex-1' },
            h('h2', { className: 'font-display font-bold text-[26px] leading-tight break-words' }, name),
            h('div', { className: 'flex flex-wrap items-center gap-2.5 mt-1.5' }, h(RarityPill, { tier: tier }),
              kit.hidden ? null : h('span', { className: price ? 'font-display font-bold text-gold text-[18px]' : 'text-muted text-[13px]' }, price ? fmt(price) + ' ' + cur + ' each' : 'No price set yet'),
              change ? h('span', { className: 'delta ' + (change.pct > 0 ? 'up' : change.pct < 0 ? 'down' : 'same') }, (change.pct > 0 ? '\u25B2 ' : change.pct < 0 ? '\u25BC ' : '\u2022 ') + Math.abs(change.pct) + '% since ' + fmtDay(change.from)) : null),
            h('p', { className: 'text-[13px] text-muted mt-1.5' }, (kit.hidden ? 'The glow shows how rare or valuable this item is.' : 'Rarity is worked out from ' + (kit.rarityBy === 'price' ? 'item prices (top 20% Legendary, next 25% Epic, next 30% Rare).' : 'how rarely items drop, since no prices are set yet.')))),
          h('div', { className: 'flex flex-wrap gap-2' },
            h('button', { type: 'button', className: 'btn primary sm', onClick: function () { p.onFarm(name); } }, 'Where to farm'),
            h('button', { type: 'button', className: 'btn sm', onClick: function () { p.onShowDrops(name); } }, 'Show these drops'),
            h('button', { type: 'button', className: 'btn sm', onClick: function () { copyText(discord, function () { p.say(name + ' copied. Paste it in Discord.'); }, function () { p.say('Copy failed'); }); } }, 'Copy for Discord')))),
      h('section', { className: 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(170px,1fr))] mb-4', 'aria-label': 'Item totals' },
        K('Total drops', fmt(s.count), pct(s.share) + ' of all ' + fmt(p.rows.length) + ' drops'),
        p.priced ? K('Est. value', null, price ? fmt(s.count) + ' \u00d7 ' + fmt(price) : 'set a price in Prices', { text: fmt(s.value), unit: cur }) : null,
        s.bestMap ? K('Best map', h(MapTag, { name: s.bestMap.name, size: 24 }), s.bestMap.count + (s.bestMap.count === 1 ? ' drop' : ' drops') + ' \u00b7 ' + pct(s.bestMap.conc) + ' of that map') : null,
        K('First found', fmtDay(first.date) + (first.time ? ' ' + first.time : ''), 'by ' + (first.tag ? first.tag + ' ' : '') + first.player),
        K('Last dropped', fmtDay(last.date) + (last.time ? ' ' + last.time : ''), 'by ' + (last.tag ? last.tag + ' ' : '') + last.player)),
      h('div', { className: 'grid gap-4 mb-4' + (kit.hidden ? '' : ' md:grid-cols-2') },
        kit.hidden ? null : h('div', { className: 'card min-w-0' }, h(Label, null, 'Price over time (' + cur + ')'), h(PriceChart, { points: series, name: name, cur: cur }),
          series.length < 2 ? h('p', { className: 'text-xs text-muted mt-1' }, price ? 'Every price change from now on is recorded here, so you can see how the price moves.' : 'Set a price in the Prices tab to start the history.') : h('p', { className: 'text-xs text-muted mt-1' }, series.length - 1 + (series.length === 2 ? ' price change' : ' price changes') + ' recorded.')),
        h('div', { className: 'card min-w-0' }, h(Label, null, 'Drops per day' + (cut ? ' (last 60 days)' : '')),
          h(TimeChart, { gid: 'gitem', h: 210, label: 'Drops of ' + name + ' per day', points: daily.map(function (x) { return { v: x.drops, label: fmtDay(x.date), title: fmtDay(x.date) + ': ' + x.drops + (x.drops === 1 ? ' drop' : ' drops') }; }) }))),
      h('div', { className: 'card min-w-0 mb-4' }, h(WhenFound, { rows: mine, src: srcOffset(p.config) })),
      h('div', { className: 'grid gap-4 md:grid-cols-2 mb-4' },
        h('div', { className: 'card' }, h(Label, null, 'Top finders (' + s.finders.length + (s.finders.length === 1 ? ' player' : ' players') + ')'),
          finders.map(function (x) {
            return h('div', { key: x.key, className: 'bar' }, h('span', { className: 'name' }, h(Avatar, { name: x.name, size: 22 }), ' ', h(PLink, { pk: x.key, name: x.name, tag: x.tag, onProfile: p.onProfile })),
              h('span', { className: 'num' }, x.count + (x.count === 1 ? ' drop' : ' drops') + ' \u00b7 ' + pct(x.count / s.count)), h('span', { className: 'track' }, h('span', { className: 'fill', style: { width: Math.round(x.count / maxF * 100) + '%' } })));
          })),
        h('div', { className: 'card' }, h(Label, null, 'Where it drops'),
          maps.map(function (m) {
            return h('div', { key: m.name, className: 'bar' }, h('span', { className: 'name' }, h(MapIcon, { name: m.name, size: 20 }), h('button', { type: 'button', className: 'plink', title: 'Open ' + m.name, onClick: function () { p.onOpenMap(m.name); } }, m.name)),
              h('span', { className: 'num' }, m.count + (m.count === 1 ? ' drop' : ' drops') + ' \u00b7 ' + pct(m.conc) + ' of map'), h('span', { className: 'track' }, h('span', { className: 'fill', style: { width: Math.round(m.count / maxM * 100) + '%' } })));
          }), farm.maps.length > 6 ? h('p', { className: 'text-xs text-muted' }, '+' + (farm.maps.length - 6) + ' more maps. ') : null,
          h('button', { type: 'button', className: 'linkbtn', onClick: function () { p.onFarm(name); } }, 'Open the farm guide \u2192'))),
      h('div', { className: 'card px-0 pb-3 pt-3' }, h('div', { className: 'px-4' }, h(Label, null, 'Latest drops')),
        h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl' },
          h('thead', null, h('tr', null, h('th', null, 'When (UTC)'), h('th', null, 'Player'), h('th', null, 'Map'), p.priced ? h('th', { className: 'r' }, 'Value') : null, h('th', { className: 'cp' }, h('span', { className: 'sr-only' }, 'Copy')))),
          h('tbody', null, slicePage(recent, rp, RSIZE).map(function (d, i) {
            return h('tr', { key: d.key || i }, h('td', { className: 'mono' }, h('span', { className: 'timechip' }, fmtDay(d.date) + ' \u00b7 ' + (d.time || '-'))), h('td', null, h(PLink, { pk: d.tag + d.player, name: d.player, tag: d.tag, onProfile: p.onProfile })),
              h('td', null, h('span', { className: 'mappill' }, h(MapIcon, { name: d.map, size: 16 }), d.map)), p.priced ? h('td', { className: 'num' }, d.price ? h('span', { className: 'valpill' }, fmt(d.price)) : '-') : null, h('td', { className: 'cp' }, h(CopyBtn, { text: dropText(d, cur, !kit.hidden) })));
          })))),
        h('div', { className: 'px-3' }, h(Pager, { total: recent.length, page: rp, size: RSIZE, onPage: setRpage, noun: 'drops', flat: true }))));
  }

  /* ---------- items index ---------- */
  function ItemsView(p) {
    var ss = useState('rarity'), sortBy = ss[0], setSortBy = ss[1], ts = useState({}), tiers = ts[0], setTiers = ts[1], qs = useState(''), q = qs[0], setQ = qs[1], pg = useState(1), page = pg[0], setPage = pg[1], SIZE = 24;
    var kit = useContext(Kit), sortKey = sortBy === 'value' && !p.priced ? 'rarity' : sortBy;
    var all = useMemo(function () { return Object.keys(p.sum).map(function (n) { return p.sum[n]; }); }, [p.sum]);
    var tierCount = { gold: 0, purple: 0, blue: 0, common: 0 }; all.forEach(function (x) { tierCount[p.rarity[x.name] || 'common']++; });
    var any = Object.keys(tiers).length, qq = q.trim().toLowerCase();
    var list = all.filter(function (x) { return (!any || tiers[p.rarity[x.name] || 'common']) && (!qq || x.name.toLowerCase().indexOf(qq) >= 0); });
    list.sort(function (a, b) {
      var pa = p.prices[a.name] || 0, pb = p.prices[b.name] || 0;
      if (sortKey === 'name') return a.name.localeCompare(b.name);
      if (sortKey === 'drops') return b.count - a.count || pb - pa || a.name.localeCompare(b.name);
      if (sortKey === 'value') return b.value - a.value || b.count - a.count || a.name.localeCompare(b.name);
      return TIER_ORDER[p.rarity[a.name] || 'common'] - TIER_ORDER[p.rarity[b.name] || 'common'] || pb - pa || a.count - b.count || a.name.localeCompare(b.name);
    });
    var pgNo = clampPage(page, list.length, SIZE), maxC = 1; all.forEach(function (x) { if (x.count > maxC) maxC = x.count; });
    function toggleTier(t) { var o = Object.assign({}, tiers); if (o[t]) delete o[t]; else o[t] = 1; setTiers(o); setPage(1); }
    return h('section', { role: 'tabpanel', 'aria-label': 'Items' },
      h(PageHead, { title: 'Items', sub: all.length + (all.length === 1 ? ' item' : ' items') + ' dropped so far. Click one for its page: ' + (kit.hidden ? '' : 'price history, ') + 'best map and top finders.' },
        [['rarity', 'Rarity'], ['drops', 'Most drops'], p.priced ? ['value', 'Most value'] : null, ['name', 'A\u2013Z']].filter(Boolean).map(function (x) { return h('button', { key: x[0], type: 'button', className: 'btn', 'aria-pressed': sortKey === x[0], onClick: function () { setSortBy(x[0]); setPage(1); } }, x[1]); })),
      h('div', { className: 'card mb-4 flex flex-wrap items-center gap-2' },
        h('input', { type: 'search', className: 'input flex-1 min-w-[180px]', placeholder: 'Find an item (' + all.length + ')', 'aria-label': 'Find an item', value: q, onChange: function (e) { setQ(e.target.value); setPage(1); } }),
        ['gold', 'purple', 'blue', 'common'].map(function (t) {
          return h('button', { key: t, type: 'button', className: 'chip tierchip r-' + t, 'aria-pressed': !!tiers[t], onClick: function () { toggleTier(t); } }, h('i', { className: 'tdot' }), h('span', { className: 't' }, X.RARITY_LABEL[t]), h('span', { className: 'n' }, tierCount[t]));
        }), any ? h('button', { type: 'button', className: 'linkbtn', onClick: function () { setTiers({}); } }, 'Clear') : null,
        h('p', { className: 'text-[11px] text-muted w-full' }, kit.hidden ? 'The glow shows how rare or valuable an item is: Legendary is the rarest, then Epic, Rare and Common.' : kit.rarityBy === 'price' ? 'Rarity follows the price list: the top 20% of priced items are Legendary, the next 25% Epic, the next 30% Rare. Items at or above the big drop alert are always Legendary.' : 'No prices are set yet, so rarity follows how rarely each item drops. Set prices and it switches to value.')),
      list.length ? h('div', { className: 'grid gap-3 grid-cols-[repeat(auto-fill,minmax(210px,1fr))]' }, slicePage(list, pgNo, SIZE).map(function (x, i) {
        var tier = p.rarity[x.name] || 'common', price = p.prices[x.name] || 0;
        return h('button', { key: x.name, type: 'button', className: 'icard rise r-' + tier, style: { '--i': i }, 'data-item': x.name, onClick: function () { kit.openItem(x.name); } },
          h('span', { className: 'flex items-center gap-3 min-w-0' }, h(ItemIcon, { name: x.name, size: 52, noHover: true }),
            h('span', { className: 'min-w-0 flex-1 text-left' }, h('span', { className: 'block font-semibold leading-tight break-words' }, x.name), h(RarityPill, { tier: tier }))),
          h('span', { className: 'flex justify-between items-baseline mt-2.5 text-[13px]' }, kit.hidden ? h('span', null) : h('span', { className: price ? 'text-gold font-semibold tabular-nums' : 'text-muted' }, price ? fmt(price) + ' ' + p.cur : 'No price'), h('span', { className: 'text-muted tabular-nums' }, 'x' + fmt(x.count))),
          h('span', { className: 'meter mt-2', style: { gridColumn: 'auto', display: 'block' } }, h('i', { style: { width: Math.max(3, Math.round(x.count / maxC * 100)) + '%' } })));
      })) : h('div', { className: 'card' }, h(Empty, { icon: 'box', title: all.length ? 'No items match' : 'No items yet', action: any || qq ? ['Clear filters', function () { setTiers({}); setQ(''); }] : null }, all.length ? 'Try a different name or rarity.' : 'Items appear here once drops are imported.')),
      h(Pager, { total: list.length, page: pgNo, size: SIZE, onPage: setPage, noun: 'items', flat: true }));
  }

  /* ---------- seasons ---------- */
  function BoardRows(p) {
    var max = 1; p.list.forEach(function (x) { var v = p.by === 'value' ? x.value : x.drops; if (v > max) max = v; });
    return h('div', null,
      h('div', { className: 'prow brow head' }, h('span', null, '#'), h('span', null, 'Player'), h('span', { className: 'text-right' }, 'Drops'), h('span', { className: 'text-right' }, p.priced ? 'Est. value (' + p.cur + ')' : ''), h('span', null)),
      p.list.map(function (x, i) {
        var rank = (p.start || 0) + i, v = p.by === 'value' ? x.value : x.drops;
        return h('div', { key: x.key, className: 'prow brow rise-row', style: { '--i': i } },
          rank < 3 ? h('span', { className: 'rankchip r' + (rank + 1) }, rank + 1) : h('span', { className: 'rank' }, rank + 1),
          h('span', { className: 'pname flex items-center gap-2.5 min-w-0' }, h(Avatar, { name: x.name, size: 26 }), h(PLink, { pk: x.key, name: x.name, tag: x.tag, onProfile: p.onProfile })),
          h('span', { className: 'pnum d' }, x.drops), h('span', { className: 'pnum v' }, p.priced ? fmt(x.value) : ''),
          h('span', { className: 'cp' }, h(CopyBtn, { text: '#' + (rank + 1) + ' ' + (x.tag ? x.tag + ' ' : '') + x.name + ' \u00b7 ' + x.drops + ' drops' + (p.priced ? ' \u00b7 ' + fmt(x.value) + ' ' + p.cur : '') })),
          h('span', { className: 'meter' }, h('i', { style: { width: Math.max(2, Math.round(v / max * 100)) + '%' } })));
      }));
  }
  function SeasonClock(p) {
    var st = useState(Date.now()), now = st[0], setNow = st[1];
    useEffect(function () { var t = setInterval(function () { setNow(Date.now()); }, 1000); return function () { clearInterval(t); }; }, []);
    return h('span', { className: 'tabular-nums' }, X.fmtClock(X.msLeft(p.season, now)));
  }
  function SeasonsView(p) {
    var rs = useState(p.priced ? 'value' : 'drops'), rankBy = rs[0], setRankBy = rs[1], pg = useState(1), page = pg[0], setPage = pg[1], SIZE = 10;
    var today = C.utcISO(new Date(p.now)), kind = p.kind, by = p.priced ? rankBy : (p.hidden ? 'value' : 'drops'), cur = p.cur, wk = kind === 'w';
    var hist = useMemo(function () { return X.seasonHistory(p.rows, p.archive, kind, today, p.priced || p.hidden); }, [p.rows, p.archive, kind, today, p.priced, p.hidden]);
    var season = X.seasonOf(today, kind), board = useMemo(function () { return C.groupPlayers(X.seasonRows(p.rows, season), by); }, [p.rows, season.key, by]);
    var past = hist.filter(function (x) { return x.over; }), lastS = past[0], vals = { drops: 0, value: 0 };
    board.forEach(function (x) { vals.drops += x.drops; vals.value += x.value; });
    var pgNo = clampPage(page, board.length, SIZE);
    function winners(e) {
      return h('div', { className: 'flex flex-wrap gap-2.5' }, e.top.slice(0, 3).map(function (x, i) {
        return h('div', { key: x.key, className: 'winner w' + (i + 1) }, h('span', { className: 'rankchip r' + (i + 1) }, i + 1), h(Avatar, { name: x.name, size: 30, ring: i === 0 }),
          h('div', { className: 'min-w-0' }, h('div', { className: 'font-semibold break-words leading-tight' }, h(PLink, { pk: x.key, name: x.name, tag: x.tag, onProfile: p.onProfile })), h('div', { className: 'text-xs text-muted tabular-nums' }, x.drops + ' drops' + (e.by === 'value' && p.priced ? ' \u00b7 ' + fmtShort(x.value) + ' ' + cur : ''))));
      }));
    }
    return h('section', { role: 'tabpanel', 'aria-label': 'Seasons' },
      h(PageHead, { title: 'Seasons', sub: 'Leaderboards that reset on UTC. A finished season keeps its winners.' },
        [['w', 'Weekly'], ['m', 'Monthly']].map(function (x) { return h('button', { key: x[0], type: 'button', className: 'btn', 'aria-pressed': kind === x[0], onClick: function () { p.setKind(x[0]); setPage(1); } }, x[1]); })),
      h('div', { className: 'card season-hero mb-4' },
        h('div', { className: 'flex flex-wrap items-start justify-between gap-3 mb-3' },
          h('div', null, h('span', { className: 'tagpill gold' }, wk ? 'This week' : 'This month'), h('h3', { className: 'font-display font-bold text-[22px] mt-1.5' }, X.seasonLabel(season)),
            h('p', { className: 'text-[13px] text-muted mt-0.5' }, 'Ends in ', h(SeasonClock, { season: season }), ' (UTC midnight). ' + fmt(vals.drops) + (vals.drops === 1 ? ' drop' : ' drops') + ' from ' + board.length + (board.length === 1 ? ' player' : ' players') + (p.priced && vals.value ? ' \u00b7 ' + fmtShort(vals.value) + ' ' + cur : ''))),
          p.priced ? h('div', { className: 'flex gap-2' }, h('button', { type: 'button', className: 'btn sm', 'aria-pressed': by === 'value', onClick: function () { setRankBy('value'); } }, 'By value'), h('button', { type: 'button', className: 'btn sm', 'aria-pressed': by === 'drops', onClick: function () { setRankBy('drops'); } }, 'By drops')) : null),
        p.hidden ? h(RankNote, null) : null,
        board.length ? h('div', null, h(BoardRows, { list: slicePage(board, pgNo, SIZE), start: (pgNo - 1) * SIZE, by: by, priced: p.priced, cur: cur, onProfile: p.onProfile }), h(Pager, { total: board.length, page: pgNo, size: SIZE, onPage: setPage, noun: 'players', flat: true }))
          : h(Empty, { icon: 'trophy', title: 'Nobody has dropped anything yet', }, 'The first unique drop of ' + (wk ? 'the week' : 'the month') + ' starts the board.')),
      lastS ? h('div', { className: 'card mb-4' }, h('div', { className: 'flex flex-wrap items-center justify-between gap-2 mb-3' }, h(Label, null, (wk ? 'Last week' : 'Last month') + '\u2019s winners \u00b7 ' + lastS.label),
        h('span', { className: 'tagpill ' + (lastS.frozen ? 'green' : '') , title: lastS.frozen ? 'Saved when the season ended' : 'Worked out from current drops' + (p.hidden ? '' : ' and prices') }, lastS.frozen ? 'Saved' : 'Live')), winners(lastS.entry)) : null,
      past.length ? h('div', { className: 'card px-0 pb-2 pt-3' }, h('div', { className: 'px-4 mb-1' }, h(Label, null, 'Past ' + (wk ? 'weeks' : 'months') + ' (' + past.length + ')')),
        past.map(function (s) {
          var e = s.entry, w = e.top[0];
          return h('details', { key: s.key, className: 'border-t border-line' },
            h('summary', { className: 'srow' }, h('span', { className: 'font-semibold' }, s.label), h('span', { className: 'min-w-0 truncate' }, w ? h('span', { className: 'text-gold' }, '\u2605 ' + (w.tag ? w.tag + ' ' : '') + w.name) : '-'),
              h('span', { className: 'text-xs text-muted tabular-nums hide-sm' }, e.drops + ' drops \u00b7 ' + e.players + ' players'), h('span', { className: 'chev', 'aria-hidden': true }, '\u25BE')),
            h('div', { className: 'pbody' }, h(BoardRows, { list: e.top, by: e.by, priced: e.by === 'value' && p.priced, cur: cur, onProfile: p.onProfile }), h('p', { className: 'text-xs text-muted mt-2' }, (s.frozen ? 'Saved when the season ended' : 'Worked out from the current drops' + (p.hidden ? '' : ' and prices')) + ', ranked by ' + (e.by === 'value' ? (p.priced ? 'estimated value' : 'value') : 'drops') + '. Top 10 shown.')));
        })) : h('div', { className: 'card' }, h(Empty, { icon: 'calendar', title: 'No finished seasons yet' }, 'When this ' + (wk ? 'week' : 'month') + ' ends, its winners are saved here.')));
  }

  /* ---------- hall of fame ---------- */
  function Rec(p) {
    return h('div', { className: 'card rec min-w-0' }, h('span', { className: 'rec-ico' }, h(KIcon, { name: p.icon, size: 20 })), h(Label, null, p.label), p.children);
  }
  function FameView(p) {
    var f = p.fame, cur = p.cur, kit = useContext(Kit), fp = useState(1), fpage = fp[0], setFpage = fp[1], FSIZE = 10;
    var big = f.biggest[0], day = f.mostInDay[0], st = f.streaks[0], bd = f.busiest[0];
    if (!p.rows.length) return h('section', { role: 'tabpanel', 'aria-label': 'Hall of fame' }, h(PageHead, { title: 'Hall of fame', sub: 'All-time records.' }), h('div', { className: 'card' }, h(Empty, { icon: 'star', title: 'No records yet' }, 'Records appear after the first drops are imported.')));
    function list(rows, render) { return h('div', null, rows.map(function (x, i) { return h('div', { key: i, className: 'frec' }, h('span', { className: 'rank' + (i < 3 ? ' top' : '') }, i + 1), render(x), h(CopyBtn, { text: '#' + (i + 1) + ' ' + render.text(x) })); })); }
    function mk(view, text) { view.text = text; return view; }
    var firstsPage = slicePage(f.firsts, clampPage(fpage, f.firsts.length, FSIZE), FSIZE);
    return h('section', { role: 'tabpanel', 'aria-label': 'Hall of fame' },
      h(PageHead, { title: 'Hall of fame', sub: 'All-time records across every logged drop.' }),
      h('div', { className: 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(220px,1fr))] mb-4' },
        big ? h(Rec, { key: 'b', icon: 'gem', label: p.hidden ? 'Most valuable drop' : 'Biggest drop' }, p.hidden ? null : h('div', { className: 'rec-v' }, fmt(big.price), h('small', null, ' ' + cur)), h('div', { className: 'mt-1' }, h(ItemLink, { name: big.item, size: 24 })), h('div', { className: 'text-xs text-muted mt-1' }, 'by ', h(PLink, { pk: big.tag + big.player, name: big.player, tag: big.tag, onProfile: p.onProfile }), ' \u00b7 ' + fmtDay(big.date))) : null,
        day ? h(Rec, { key: 'd', icon: 'flame', label: 'Most drops in one day' }, h('div', { className: 'rec-v' }, day.count, h('small', null, ' drops')), h('div', { className: 'mt-1 font-semibold' }, h(PLink, { pk: day.key, name: day.name, tag: day.tag, onProfile: p.onProfile })), h('div', { className: 'text-xs text-muted mt-1' }, fmtDay(day.date) + (p.priced && day.value ? ' \u00b7 ' + fmtShort(day.value) + ' ' + cur : ''))) : null,
        st ? h(Rec, { key: 's', icon: 'calendar', label: 'Longest streak' }, h('div', { className: 'rec-v' }, st.len, h('small', null, st.len === 1 ? ' day' : ' days')), h('div', { className: 'mt-1 font-semibold' }, h(PLink, { pk: st.key, name: st.name, tag: st.tag, onProfile: p.onProfile }), st.live ? h('span', { className: 'tagpill green ml-2' }, 'ongoing') : null), h('div', { className: 'text-xs text-muted mt-1' }, fmtDay(st.start) + (st.start === st.end ? '' : ' \u2013 ' + fmtDay(st.end)))) : null,
        bd ? h(Rec, { key: 'y', icon: 'clock', label: 'Busiest day' }, h('div', { className: 'rec-v' }, bd.count, h('small', null, ' drops')), h('div', { className: 'mt-1 font-semibold' }, fmtDay(bd.date)), h('div', { className: 'text-xs text-muted mt-1' }, bd.players + (bd.players === 1 ? ' player' : ' players'))) : null),
      h('div', { className: 'grid gap-4 md:grid-cols-2 mb-4' },
        f.biggest.length ? h('div', { className: 'card' }, h(Label, null, p.hidden ? 'Most valuable drops' : 'Biggest drops'), list(f.biggest, mk(function (d) { return h('span', { className: 'frec-m' }, h('span', { className: 'min-w-0' }, h(ItemLink, { name: d.item, size: 22 }), h('span', { className: 'text-xs text-muted' }, ' by ' + d.player + ' \u00b7 ' + fmtDay(d.date))), p.hidden ? null : h('b', { className: 'text-gold tabular-nums' }, fmt(d.price))); }, function (d) { return d.item + ' \u00b7 ' + d.player + ' \u00b7 ' + fmtDay(d.date) + (p.hidden ? '' : ' \u00b7 ' + fmt(d.price) + ' ' + cur); }))) : null,
        h('div', { className: 'card' }, h(Label, null, 'Most drops in one day'), list(f.mostInDay, mk(function (x) { return h('span', { className: 'frec-m' }, h('span', null, h(PLink, { pk: x.key, name: x.name, tag: x.tag, onProfile: p.onProfile }), h('span', { className: 'text-xs text-muted' }, ' \u00b7 ' + fmtDay(x.date))), h('b', { className: 'tabular-nums' }, x.count)); }, function (x) { return x.name + ' \u00b7 ' + x.count + ' drops on ' + fmtDay(x.date); }))),
        h('div', { className: 'card' }, h(Label, null, 'Longest streaks (days in a row)'), list(f.streaks, mk(function (x) { return h('span', { className: 'frec-m' }, h('span', null, h(PLink, { pk: x.key, name: x.name, tag: x.tag, onProfile: p.onProfile }), h('span', { className: 'text-xs text-muted' }, ' \u00b7 ' + fmtDay(x.start) + (x.start === x.end ? '' : ' \u2013 ' + fmtDay(x.end))), x.live ? h('span', { className: 'tagpill green ml-1.5' }, 'on') : null), h('b', { className: 'tabular-nums' }, x.len)); }, function (x) { return x.name + ' \u00b7 ' + x.len + '-day streak (' + fmtDay(x.start) + ' \u2013 ' + fmtDay(x.end) + ')'; }))),
        h('div', { className: 'card' }, h(Label, null, 'Most different items found'), list(f.collectors, mk(function (x) { return h('span', { className: 'frec-m' }, h(PLink, { pk: x.key, name: x.name, tag: x.tag, onProfile: p.onProfile }), h('b', { className: 'tabular-nums' }, x.count)); }, function (x) { return x.name + ' \u00b7 ' + x.count + ' different items'; })))),
      h('div', { className: 'card px-0 pb-3 pt-3 mb-4' }, h('div', { className: 'px-4' }, h(Label, null, 'First finder of each item (' + f.firsts.length + ')')),
        h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl' },
          h('thead', null, h('tr', null, h('th', null, 'Item'), h('th', null, 'First found by'), h('th', null, 'When (UTC)'), h('th', null, 'Map'), h('th', { className: 'cp' }, h('span', { className: 'sr-only' }, 'Copy')))),
          h('tbody', null, firstsPage.map(function (x) {
            return h('tr', { key: x.item }, h('td', { className: 'item' }, h(ItemLink, { name: x.item })), h('td', null, h(PLink, { pk: x.key, name: x.name, tag: x.tag, onProfile: p.onProfile })),
              h('td', { className: 'mono' }, h('span', { className: 'timechip' }, fmtDay(x.date) + ' \u00b7 ' + (x.time || '-'))), h('td', null, h('span', { className: 'mappill' }, h(MapIcon, { name: x.map, size: 16 }), x.map)),
              h('td', { className: 'cp' }, h(CopyBtn, { text: x.item + ' \u00b7 first found by ' + x.name + ' \u00b7 ' + fmtDay(x.date) + (x.time ? ' ' + x.time : '') + ' \u00b7 ' + x.map })));
          })))), h('div', { className: 'px-3' }, h(Pager, { total: f.firsts.length, page: fpage, size: FSIZE, onPage: setFpage, noun: 'items', flat: true }))),
      h('div', { className: 'card' }, h(Label, null, 'Player badges'), h('p', { className: 'text-[13px] text-muted mb-3' }, 'Earned automatically and shown on each player profile. Each badge has tiers.'),
        h('div', { className: 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(240px,1fr))]' }, X.BADGES.filter(function (b) { return !(p.hidden && b.id === 'big'); }).map(function (b) {
          return h('div', { key: b.id, className: 'badge-def' }, h('span', { className: 'badge-chip t-' + b.tone }, h(KIcon, { name: b.icon, size: 16 }), h('b', null, b.name)), h('p', { className: 'text-xs text-muted mt-1.5' }, b.desc + ': ' + b.tiers.map(function (t) { return t[1]; }).join(', ')));
        }))));
  }

  /* ---------- quick search (Ctrl+K) ---------- */
  var GROUPS = { player: 'Players', item: 'Items', map: 'Maps', go: 'Go to' };
  var GROUP_ORDER = { player: 0, item: 1, map: 2, go: 3 };
  function QuickSearch(p) {
    var qs = useState(''), q = qs[0], setQ = qs[1], is = useState(0), idx = is[0], setIdx = is[1], inp = useRef(null), box = useRef(null);
    useEffect(function () { if (inp.current) inp.current.focus(); }, []);
    var results = useMemo(function () {
      var out;
      if (!q.trim()) {
        out = p.entries.filter(function (e) { return e.type === 'go'; });
        ['player', 'item'].forEach(function (t) { out = p.entries.filter(function (e) { return e.type === t; }).sort(function (a, b) { return b.weight - a.weight; }).slice(0, 4).concat(out); });
        return out.sort(function (a, b) { return GROUP_ORDER[a.type] - GROUP_ORDER[b.type]; });
      }
      return X.search(p.entries, q, 5).sort(function (a, b) { return GROUP_ORDER[a.e.type] - GROUP_ORDER[b.e.type] || b.s - a.s; }).map(function (x) { return x.e; });
    }, [q, p.entries]);
    var at = Math.min(idx, Math.max(0, results.length - 1));
    useEffect(function () { var el = box.current && box.current.querySelector('[aria-selected="true"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, [at, results]);
    function onKey(e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((at + 1) % Math.max(1, results.length)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((at - 1 + results.length) % Math.max(1, results.length)); }
      else if (e.key === 'Enter') { e.preventDefault(); if (results[at]) p.onPick(results[at]); }
      else if (e.key === 'Escape') { e.preventDefault(); p.onClose(); }
    }
    var lastType = '';
    return h('div', { className: 'qs-back', onMouseDown: function (e) { if (e.target === e.currentTarget) p.onClose(); } },
      h('div', { className: 'qs', role: 'dialog', 'aria-modal': true, 'aria-label': 'Quick search' },
        h('div', { className: 'qs-in' }, h(KIcon, { name: 'search', size: 18 }),
          h('input', { ref: inp, type: 'text', className: 'qs-input', placeholder: 'Jump to a player, item, map or page', 'aria-label': 'Search players, items and maps', autoComplete: 'off', spellCheck: false, value: q, onChange: function (e) { setQ(e.target.value); setIdx(0); }, onKeyDown: onKey }),
          h('kbd', { onClick: p.onClose }, 'Esc')),
        h('div', { className: 'qs-list', ref: box, role: 'listbox' },
          results.length ? results.map(function (e, i) {
            var head = e.type !== lastType ? h('div', { key: 'h' + e.type, className: 'qs-h' }, GROUPS[e.type]) : null; lastType = e.type;
            return [head, h('button', { key: e.type + e.id, type: 'button', role: 'option', className: 'qs-r', 'aria-selected': i === at, onMouseMove: function () { if (i !== at) setIdx(i); }, onClick: function () { p.onPick(e); } },
              h('span', { className: 'qs-ico' }, e.type === 'player' ? h(Avatar, { name: e.name, size: 26 }) : e.type === 'item' ? h(ItemIcon, { name: e.id, size: 26, noHover: true }) : e.type === 'map' ? h(MapIcon, { name: e.id, size: 26 }) : h(KIcon, { name: e.icon || 'pin', size: 18 })),
              h('span', { className: 'min-w-0 flex-1 text-left' }, h('span', { className: 'block font-medium truncate' }, e.type === 'player' ? (e.tag ? e.tag + ' ' : '') + e.name : e.label || e.text), h('span', { className: 'block text-xs text-muted truncate' }, e.sub)),
              i === at ? h('span', { className: 'qs-enter' }, '\u21B5') : null)];
          }) : h('div', { className: 'py-8 text-center text-muted text-[13px]' }, 'Nothing matches \u201c' + q.trim() + '\u201d. Try a shorter name.')),
        h('div', { className: 'qs-f' }, h('span', null, h('kbd', null, '\u2191'), h('kbd', null, '\u2193'), ' move'), h('span', null, h('kbd', null, '\u21B5'), ' open'), h('span', null, h('kbd', null, 'Esc'), ' close'), h('span', { className: 'ml-auto' }, p.entries.filter(function (e) { return e.type === 'player'; }).length + ' players \u00b7 ' + p.entries.filter(function (e) { return e.type === 'item'; }).length + ' items'))));
  }

  /* ---------- big drop celebration ---------- */
  function Celebration(p) {
    var d = p.drop, kit = useContext(Kit);
    useEffect(function () { var t = setTimeout(p.onClose, 7000); return function () { clearTimeout(t); }; }, [p.id]);
    var sparks = useMemo(function () {
      var a = [], i; for (i = 0; i < 30; i++) { var ang = i / 30 * Math.PI * 2 + (i % 3) * 0.2, dist = 110 + (i * 37 % 190); a.push({ x: Math.round(Math.cos(ang) * dist), y: Math.round(Math.sin(ang) * dist * 0.7), d: (i % 7) * 55, s: 4 + (i % 4) * 2 }); }
      return a;
    }, [p.id]);
    var price = d.price && !kit.hidden ? fmt(d.price) + ' ' + kit.cur + ' \u00b7 ' : '';
    return h('div', { className: 'cele', role: 'status', 'aria-live': 'polite' },
      h('div', { className: 'cele-flash', 'aria-hidden': true }),
      h('div', { className: 'cele-fx', 'aria-hidden': true }, h('i', { className: 'cele-ring' }), sparks.map(function (s, i) { return h('i', { key: i, className: 'cele-spark', style: { '--x': s.x + 'px', '--y': s.y + 'px', '--d': s.d + 'ms', '--s': s.s + 'px' } }); })),
      h('div', { className: 'cele-toast' },
        h('button', { type: 'button', className: 'cele-main', onClick: function () { p.onOpen(d.item); } }, h(ItemIcon, { name: d.item, size: 52, noHover: true }),
          h('span', { className: 'cele-txt' }, h('span', { className: 'cele-k' }, 'Big drop'), h('b', null, (d.tag ? d.tag + ' ' : '') + d.player + ' just found ' + d.item), h('span', { className: 'cele-s' }, price + d.map + (p.more ? ' \u00b7 +' + p.more + ' more big ' + (p.more === 1 ? 'drop' : 'drops') : '')))),
        h('button', { type: 'button', className: 'cele-x', 'aria-label': 'Dismiss', onClick: p.onClose }, h(KIcon, { name: 'close', size: 14 }))));
  }

  /* ---------- phone navigation, shortcuts help ---------- */
  function BottomNav(p) {
    var more = !PHONE_TABS.some(function (t) { return t === p.tab; }) || p.moreOpen;
    return h('nav', { className: 'bottombar', 'aria-label': 'Main' },
      TABS.filter(function (t) { return PHONE_TABS.indexOf(t[0]) >= 0; }).map(function (t) {
        return h('button', { key: t[0], type: 'button', 'aria-current': p.tab === t[0] && !p.moreOpen ? 'page' : null, onClick: function () { p.onTab(t[0]); } }, h(KIcon, { name: t[2], size: 22 }), h('span', null, t[1]));
      }),
      h('button', { type: 'button', 'aria-current': more ? 'page' : null, 'aria-expanded': p.moreOpen, onClick: p.onMore }, h(KIcon, { name: 'more', size: 22 }), h('span', null, 'More')));
  }
  function MoreSheet(p) {
    return h('div', { className: 'sheet-back', onMouseDown: function (e) { if (e.target === e.currentTarget) p.onClose(); } },
      h('div', { className: 'sheet', role: 'dialog', 'aria-label': 'More pages' },
        h('div', { className: 'sheet-grip', 'aria-hidden': true }),
        h('div', { className: 'grid grid-cols-3 gap-2.5' }, TABS.filter(function (t) { return PHONE_TABS.indexOf(t[0]) < 0 && (t[0] !== 'setup' || p.canAdmin) && !(t[0] === 'prices' && p.hidden && !p.canAdmin); }).map(function (t) {
          return h('button', { key: t[0], type: 'button', className: 'sheet-i', 'aria-current': p.tab === t[0] ? 'page' : null, onClick: function () { p.onTab(t[0]); } }, h(KIcon, { name: t[2], size: 24 }), h('span', null, t[1]));
        })),
        h('div', { className: 'flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-line' }, h('span', { className: 'text-xs text-muted' }, 'Table density'), h(DensityToggle, { density: p.density, setDensity: p.setDensity })),
        p.priced ? h('div', { className: 'flex flex-wrap items-center justify-between gap-3 mt-3' }, h('span', { className: 'text-xs text-muted' }, 'Prices on this device'),
          h('button', { type: 'button', className: 'btn sm', 'aria-pressed': p.showP, onClick: p.onPrices }, 'Prices: ' + (p.showP ? 'On' : 'Off'))) : null));
  }
  var SHORTCUTS = [['Ctrl K  or  /', 'Search players, items, maps'], ['g then p', 'Players'], ['g then d', 'Drops'], ['g then i', 'Items'], ['g then m', 'Maps'], ['g then f', 'Farm'], ['g then s', 'Seasons'], ['g then h', 'Hall of fame'],
    ['g then c', 'Compare'], ['g then r', 'Prices'], ['g then n', 'Insights'], ['v', 'Switch table density'], ['Esc', 'Close a window, or go back from a profile or item'], ['?', 'Show this list']];
  function ShortcutsModal(p) {
    return h('div', { className: 'qs-back', onMouseDown: function (e) { if (e.target === e.currentTarget) p.onClose(); } },
      h('div', { className: 'qs kbd-help', role: 'dialog', 'aria-modal': true, 'aria-label': 'Keyboard shortcuts' },
        h('div', { className: 'qs-in' }, h(KIcon, { name: 'keyboard', size: 18 }), h('b', { className: 'flex-1' }, 'Keyboard shortcuts'), h('kbd', { onClick: p.onClose }, 'Esc')),
        h('div', { className: 'p-3 grid gap-1.5' }, SHORTCUTS.map(function (s) { return h('div', { key: s[0], className: 'flex items-center justify-between gap-4 text-[13px]' }, h('span', { className: 'text-muted' }, s[1]), h('span', null, s[0].split(' ').map(function (k, i) { return /^(then|or)$/.test(k) ? h('span', { key: i, className: 'text-muted text-xs mx-1' }, k) : h('kbd', { key: i }, k); }))); }))));
  }
  /* Phone only: a sticky strip inside the top bar that shows which filters are on. */
  function FilterStrip(p) {
    var f = p.f, parts = [];
    if (p.dayText) parts.push(p.dayText); if (f.player) parts.push(playerLabel(f.player));
    var ni = Object.keys(f.items).length, nm = Object.keys(f.maps).length;
    if (ni) parts.push(ni === 1 ? Object.keys(f.items)[0] : ni + ' items'); if (nm) parts.push(nm === 1 ? Object.keys(f.maps)[0] : nm + ' maps'); if (f.q) parts.push('\u201c' + f.q + '\u201d');
    if (!parts.length) return null;
    return h('div', { className: 'fstrip' }, h(KIcon, { name: 'filter', size: 14 }), h('span', { className: 'fstrip-t' }, parts.map(function (x, i) { return h('b', { key: i }, x); })),
      h('button', { type: 'button', onClick: p.onEdit }, 'Edit'), h('button', { type: 'button', onClick: p.onClear }, 'Clear'));
  }

  /* ---------- loading: skeletons and the "waking up" notice ---------- */
  function SkeletonView() {
    var es = useState(0), sec = es[0], setSec = es[1];
    useEffect(function () { var t0 = Date.now(), t = setInterval(function () { setSec(Math.floor((Date.now() - t0) / 1000)); }, 1000); return function () { clearInterval(t); }; }, []);
    var msg = sec < 5 ? ['Loading drops\u2026', ''] : sec < 15 ? ['Waking up the server\u2026', 'The site was asleep. It will be ready in a moment.']
      : ['Still waking up\u2026', 'Free hosting puts the site to sleep when nobody has visited for a while, and starting it can take up to a minute. This page fills in by itself.'];
    function skRow(i) { return h('div', { key: i, className: 'skel-row' }, h('i', { className: 'skel c' }), h('i', { className: 'skel', style: { width: (38 + i * 7 % 30) + '%' } }), h('i', { className: 'skel w20' })); }
    return h('div', { className: 'grid gap-4', 'aria-busy': true },
      h('div', { className: 'card wake', role: 'status' }, h('span', { className: 'wake-spin' }), h('div', { className: 'min-w-0 flex-1' }, h('b', { className: 'font-display text-[17px]' }, msg[0]), msg[1] ? h('p', { className: 'text-[13px] text-muted mt-0.5' }, msg[1]) : null, sec >= 5 ? h('p', { className: 'text-xs text-muted mt-1 tabular-nums' }, sec + ' s') : null), h('div', { className: 'wake-bar', 'aria-hidden': true }, h('i'))),
      h('div', { className: 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(150px,1fr))]' }, [0, 1, 2, 3].map(function (i) { return h('div', { key: i, className: 'card skel-card' }, h('i', { className: 'skel w40' }), h('i', { className: 'skel w70 big' }), h('i', { className: 'skel w55' })); })),
      h('div', { className: 'card' }, [0, 1, 2, 3, 4, 5].map(skRow)));
  }

  function copyText(text, done, fail) {
    var fb = function () {
      var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { fail(); }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fb); else fb();
  }
  function saveFile(name, text, type) {
    var claude = root.claude;
    var viaAnchor = function () {
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      return 'Backup saved';
    };
    if (claude && claude.use) {
      return claude.use('downloads').then(function (d) {
        if (!d) return viaAnchor();
        return d.save({ filename: name, data: text }).then(function () { return 'Backup saved'; });
      });
    }
    return Promise.resolve(viaAnchor());
  }

  function App() {
    var s0 = useState({ ready: false, mode: '', canWrite: true, canAdmin: true, drops: [], prices: {}, config: C.normConfig(), sample: false, error: '' }), st = s0[0], setSt = s0[1];
    var storeRef = useRef(null);
    var pf = useState(function () { return readHash().profile; }), profile = pf[0], setProfile = pf[1];
    var fm = useState(function () { return readHash().farm; }), farm = fm[0], setFarm = fm[1];
    var pi = useState(function () { return readHash().pitem; }), pitem = pi[0], setPitem = pi[1];
    var sk0 = useState(function () { return readHash().sk; }), sKind = sk0[0], setSKind = sk0[1];
    var dn = useState(function () { try { return localStorage.getItem('drop-density') === 'compact' ? 'compact' : 'comfortable'; } catch (e) { return 'comfortable'; } }), density = dn[0], setDensityRaw = dn[1];
    /* Prices: On / Off. A visitor's own choice lives in this browser only; until they choose, the owner's Setup default decides. */
    var pp = useState(function () { try { var pv = localStorage.getItem('drop-prices'); return pv === 'on' || pv === 'off' ? pv : ''; } catch (e) { return ''; } }), pricePref = pp[0], setPricePref = pp[1];
    var hidden = Object.keys(st.prices).length > 0 && (pricePref ? pricePref === 'off' : !!st.config.hidePricesDefault);
    var so2 = useState(false), searchOpen = so2[0], setSearchOpen = so2[1], hp = useState(false), helpOpen = hp[0], setHelpOpen = hp[1], mo = useState(false), moreOpen = mo[0], setMoreOpen = mo[1];
    var ce = useState(null), cele = ce[0], setCele = ce[1], ar = useState(0), apiTick = ar[0], setApiTick = ar[1];
    var stRef = useRef(null), knownKeys = useRef(null), lastCached = useRef(false), triedArch = useRef({}), gSeq = useRef(0);
    var tb = useState(function () { return readHash().tab || 'players'; }), tabRaw = tb[0], setTab = tb[1];
    var tab = (tabRaw === 'setup' && !st.canAdmin) || (tabRaw === 'prices' && hidden && !st.canAdmin) ? 'players' : tabRaw;
    var f0 = useState(function () { return readHash().f; }), f = f0[0], setF = f0[1];
    var nw = useState(Date.now()), now = nw[0], setNow = nw[1];
    var cq = useState(null), cardReq = cq[0], setCardReq = cq[1];
    var mine = useRef(0), seen = useRef(null), booted = useRef(''), stale = useRef(false), lastAct = useRef(Date.now()), quiet = useRef(true);
    var rk = useState('value'), rankBy = rk[0], setRank = rk[1];
    var pgs = useState({ drops: 1, players: 1 }), pages = pgs[0], setPages = pgs[1];
    var szs = useState({ drops: 25, players: 10 }), sizes = szs[0], setSizes = szs[1];
    var op = useState({}), open = op[0], setOpen = op[1];
    var so = useState({ key: 'n', dir: 1 }), sort = so[0], setSortState = so[1];
    var im = useState(false), importOpen = im[0], setImportOpen = im[1];
    var ts = useState(''), toast = ts[0], setToast = ts[1];
    var timer = useRef(null);
    function setPage(k) { return function (n) { var o = Object.assign({}, pages); o[k] = n; setPages(o); var t = document.querySelector('[role=tablist]'); if (!t || !t.offsetParent) t = document.getElementById('view'); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); }; }
    function setSize(k) { return function (n) { var o = Object.assign({}, sizes); o[k] = n; setSizes(o); setPages({ drops: 1, players: 1 }); }; }
    var sg = useState(false), signInOpen = sg[0], setSignInOpen = sg[1];
    var tk = useState(''), token = tk[0], setToken = tk[1];
    var pc = useState(null), pending = pc[0], setPending = pc[1];

    function say(msg, ms) { setToast(msg); clearTimeout(timer.current); timer.current = setTimeout(function () { setToast(''); }, ms || 2400); }
    function fail(err) { say(err && err.message ? err.message : 'That change could not be saved.'); }
    useEffect(function () {
      var dead = false;
      S.init(function (s) { if (!dead) setSt(s); }).then(function (api) { storeRef.current = api; setApiTick(1); }).catch(function () { say('Could not load the data.'); });
      function onHash() { var r = readHash(); if (r.tab) setTab(r.tab); setF(r.f); setProfile(r.profile); setFarm(r.farm); setPitem(r.pitem); setSKind(r.sk); }
      window.addEventListener('hashchange', onHash);
      return function () { dead = true; window.removeEventListener('hashchange', onHash); };
    }, []);

    useEffect(function () { setPages({ drops: 1, players: 1 }); }, [f, sort, rankBy]);
    useEffect(function () { var t = setInterval(function () { setNow(Date.now()); }, 30000); return function () { clearInterval(t); }; }, []);
    /* Keep the address bar in step with the view, so the link can be copied or shared at any time. */
    useEffect(function () {
      var hsh = buildHash(tab, f, profile, farm, pitem, sKind);
      try { if (location.hash !== hsh) history.replaceState(null, '', location.pathname + location.search + hsh); } catch (e) {}
    }, [tab, f, profile, farm, pitem, sKind]);
    /* Tell visitors when the data changes while they have the page open (their own edits are skipped). */
    useEffect(function () {
      if (!st.ready) return;
      var cur = { at: st.updatedAt || '', n: st.sample ? 0 : st.drops.length, cached: !!st.cached }, prev = seen.current;
      seen.current = cur;
      if (prev && !prev.cached && !cur.cached && cur.at && prev.at !== cur.at && Date.now() - mine.current > 4000) {
        var d = cur.n - prev.n;
        say(d > 0 ? d + (d === 1 ? ' new drop' : ' new drops') + ' added. Updated ' + fmtStamp(cur.at) : 'Data updated ' + fmtStamp(cur.at), 6000);
      }
    }, [st.updatedAt, st.ready, st.drops]);
    /* New version of the page files: reload quietly at a calm moment (tab hidden, 30 s idle, or when switching tabs). Filters live in the address bar, so the view comes back as it was. */
    quiet.current = !importOpen && !pending && !signInOpen;
    function reloadNow() {
      /* A copy kept for a sleeping server can be old; reload at most once every 5 minutes so a slow host can never cause a reload loop. */
      try { var lr = +sessionStorage.getItem('drop-reload') || 0; if (Date.now() - lr < 300000) { stale.current = false; return; } sessionStorage.setItem('drop-reload', String(Date.now())); sessionStorage.setItem('drop-scroll', String(window.scrollY || 0)); } catch (e) {}
      location.reload();
    }
    useEffect(function () {
      if (!st.ready || !st.build) return;
      if (!booted.current) { var mb = ''; try { var me = document.querySelector('meta[name="drop-build"]'); mb = me ? me.content : ''; } catch (e) {} booted.current = mb && mb !== '__BUILD__' ? mb : st.build; }
      if (st.build !== booted.current) stale.current = true;
    }, [st.build, st.ready]);
    useEffect(function () {
      function act() { lastAct.current = Date.now(); }
      function check() { if (stale.current && quiet.current && (document.hidden || Date.now() - lastAct.current > 30000)) reloadNow(); }
      function vis() { if (!document.hidden) act(); check(); }
      var evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
      evs.forEach(function (e) { window.addEventListener(e, act, { passive: true }); });
      document.addEventListener('visibilitychange', vis);
      var t = setInterval(check, 5000);
      return function () { evs.forEach(function (e) { window.removeEventListener(e, act); }); document.removeEventListener('visibilitychange', vis); clearInterval(t); };
    }, []);
    useEffect(function () {
      if (!st.ready) return;
      var y = 0; try { y = +sessionStorage.getItem('drop-scroll') || 0; sessionStorage.removeItem('drop-scroll'); } catch (e) {}
      if (y > 0) setTimeout(function () { window.scrollTo(0, y); }, 60);
    }, [st.ready]);
    var rows = useMemo(function () { return C.enrich(st.drops, st.prices, st.config); }, [st.drops, st.prices, st.config]);
    var priced = useMemo(function () { return Object.keys(st.prices).length > 0; }, [st.prices]);
    var showP = priced && !hidden, pr = showP ? st.prices : NOPRICES;
    var days = useMemo(function () { var seen = {}; rows.forEach(function (d) { seen[d.date] = 1; }); return Object.keys(seen).sort().reverse(); }, [rows]);
    var filtered = useMemo(function () { return C.filterRows(rows, f); }, [rows, f]);
    var players = useMemo(function () { return C.groupPlayers(filtered, hidden ? 'value' : rankBy); }, [filtered, rankBy, hidden]);
    var itemCounts = useMemo(function () { return C.counts(rows, 'item'); }, [rows]);
    /* Chip counts follow the other filters (day, search, and the other chip group), so picking a day shows that day's quantities. */
    function chipCounts(key, ignore) {
      var g = Object.assign({}, f); g[ignore] = {};
      var list = C.counts(C.filterRows(rows, g), key);
      Object.keys(f[ignore === 'items' ? 'items' : 'maps']).forEach(function (k) { if (!list.some(function (x) { return x[0] === k; })) list.push([k, 0]); });
      return list;
    }
    var itemChips = useMemo(function () { return chipCounts('item', 'items'); }, [rows, f]);
    var mapChips = useMemo(function () { return chipCounts('map', 'maps'); }, [rows, f]);
    var unpriced = itemCounts.filter(function (x) { return !(st.prices[x[0]] > 0); }).length;
    stRef.current = st;
    var todayIso = C.utcISO(new Date(now)), cur0 = st.config.currency;
    var sum = useMemo(function () { return X.itemSummaries(rows); }, [rows]);
    var rar = useMemo(function () {
      var names = Object.keys(sum), cnt = {}; names.forEach(function (n) { cnt[n] = sum[n].count; });
      return X.rarityMap(names, st.prices, cnt, st.config.alertThreshold);
    }, [sum, st.prices, st.config.alertThreshold]);
    var fame = useMemo(function () { return X.hallOfFame(rows, todayIso); }, [rows, todayIso]);
    var wins = useMemo(function () { return X.seasonWins(rows, st.config.seasonArchive, todayIso, priced); }, [rows, st.config.seasonArchive, todayIso, priced]);
    var todayStats = useMemo(function () { return X.todayStats(rows, todayIso); }, [rows, todayIso]);
    var allPlayers = useMemo(function () { return C.groupPlayers(rows, priced ? 'value' : 'drops'); }, [rows, priced]);
    var kit = useMemo(function () { return { rarity: rar.map, rarityBy: rar.by, sum: sum, prices: pr, cur: cur0, priced: showP, hidden: hidden, say: say, today: todayIso, openItem: openItem }; }, [rar, sum, pr, cur0, showP, hidden, todayIso]);
    var searchEntries = useMemo(function () {
      var out = [], KW = { fame: 'records hall of fame', seasons: 'seasons weekly monthly leaderboard', items: 'items', farm: 'where to farm', setup: 'setup settings backup' };
      allPlayers.forEach(function (pl) { out.push({ type: 'player', id: pl.key, name: pl.name, tag: pl.tag, text: (pl.tag ? pl.tag + ' ' : '') + pl.name, sub: pl.drops + (pl.drops === 1 ? ' drop' : ' drops') + (showP ? ' \u00b7 ' + fmtShort(pl.value) + ' ' + cur0 : ''), weight: pl.drops }); });
      Object.keys(sum).forEach(function (n) { var ip = showP ? st.prices[n] || 0 : 0; out.push({ type: 'item', id: n, text: n, sub: 'x' + sum[n].count + (ip ? ' \u00b7 ' + fmt(ip) + ' ' + cur0 : '') + ' \u00b7 ' + X.RARITY_LABEL[rar.map[n] || 'common'], weight: sum[n].count }); });
      C.counts(rows, 'map').forEach(function (m) { out.push({ type: 'map', id: m[0], text: m[0], sub: m[1] + (m[1] === 1 ? ' drop' : ' drops'), weight: m[1], icon: 'pin' }); });
      TABS.forEach(function (t) { if (t[0] === 'setup' && !st.canAdmin) return; if (t[0] === 'prices' && hidden && !st.canAdmin) return; out.push({ type: 'go', id: t[0], label: t[1], text: t[1] + ' ' + (KW[t[0]] || ''), sub: 'Page', weight: 0, icon: t[2] }); });
      return out;
    }, [allPlayers, sum, rar, rows, showP, hidden, cur0, st.prices, st.canAdmin]);

    var dayText = f.day ? fmtDay(f.day) : (f.from || f.to) ? (f.from ? fmtDay(f.from) : 'Start') + ' \u2013 ' + (f.to ? fmtDay(f.to) : 'Now') : '';
    function scopeParts() {
      var a = [dayText ? dayText + ' (UTC)' : 'All days'], it = Object.keys(f.items), mp = Object.keys(f.maps);
      if (it.length) a.push(it.length > 3 ? it.slice(0, 3).join(', ') + ' +' + (it.length - 3) + ' more' : it.join(', '));
      if (mp.length) a.push(mp.length > 3 ? mp.slice(0, 3).join(', ') + ' +' + (mp.length - 3) + ' more' : mp.join(', '));
      if (f.q) a.push('Search \u201c' + f.q + '\u201d');
      return a;
    }
    function buildText(pl, rank, times) { return C.discordText(pl, { rank: rank, prices: pr, currency: st.config.currency, priced: showP, scope: scopeParts(), times: times }); }
    function onCopyPlayer(pl, rank, times) {
      var text = buildText(pl, rank, times), note = '';
      if (text.length > 2000 && times) { text = buildText(pl, rank, false); note = ' without times (Discord allows 2,000 characters)'; }
      var over = text.length > 2000;
      copyText(text, function () { say(over ? 'Copied, but it is ' + text.length + ' characters. Discord allows 2,000, so paste it in two messages.' : pl.name + ' copied' + note + '. Paste it in Discord.', over ? 5000 : 3200); }, function () { say('Copy failed'); });
    }
    function toTop() { setTimeout(function () { window.scrollTo({ top: 0, behavior: 'smooth' }); }, 0); }
    function openMapView(name) { var nf = emptyFilters(); nf.maps[name] = 1; setF(nf); setProfile(''); setPitem(''); setTab('maps'); toTop(); }
    function openItem(name) { setProfile(''); setPitem(name); toTop(); }
    function itemToFarm(name) { setPitem(''); setProfile(''); setFarm(name); setTab('farm'); toTop(); }
    function itemToDrops(name) { var nf = emptyFilters(); nf.items[name] = 1; setF(nf); setPitem(''); setProfile(''); setTab('drops'); toTop(); }
    function openBoard() {
      var top = players.slice(0, 10), td = 0, tv = 0; players.forEach(function (x) { td += x.drops; tv += x.value; });
      setCardReq({ kind: 'board', players: top, rankBy: hidden ? 'value' : rankBy, totals: { players: players.length, drops: td, value: tv }, scope: scopeParts().join('  \u2022  ') });
    }
    function openProfile(key) { setPitem(''); setProfile(key); toTop(); }
    function profileToFilter(key) { setF(Object.assign({}, f, { player: key })); setProfile(''); setPitem(''); setTab('players'); }
    function openCard(pl, rank, scope) { setCardReq({ pl: pl, rank: rank, scope: scope || scopeParts().join('  \u2022  ') }); }
    function onPlayer(key) { setFilter({ player: f.player === key ? '' : key }); }
    function copyLink() { copyText(location.origin + location.pathname + buildHash(tab, f, profile, farm, pitem, sKind), function () { say('Link copied. It opens this same view.'); }, function () { say('Copy failed'); }); }
    var api = function () { return storeRef.current; };
    function doSignIn() {
      var a = api(); if (!a || !a.signIn) return;
      a.signIn(token.trim()).then(function (okay) { if (okay) { setSignInOpen(false); setToken(''); say('Signed in as editor'); } else say('That token was not accepted.'); });
    }
    function doSignOut() { var a = api(); if (a && a.signOut) a.signOut().then(function () { say('Signed out'); }); }
    function guard(fn) { return function () { mine.current = Date.now(); var a = api(); if (!a) { say('Still loading. Try again in a moment.'); return; } return fn.apply(null, [a].concat([].slice.call(arguments))); }; }
    function goTab(t) { setMoreOpen(false); if (stale.current && quiet.current) { try { history.replaceState(null, '', buildHash(t, f, '', farm, '', sKind)); } catch (e) {} reloadNow(); return; } setProfile(''); setPitem(''); setTab(t); toTop(); }
    function setPricesPref(on) { var v = on ? 'on' : 'off'; setPricePref(v); try { localStorage.setItem('drop-prices', v); } catch (e) {} }
    function setDensity(d) { setDensityRaw(d); try { localStorage.setItem('drop-density', d); } catch (e) {} }
    function pickSearch(e) {
      setSearchOpen(false);
      if (e.type === 'player') openProfile(e.id); else if (e.type === 'item') openItem(e.id); else if (e.type === 'map') openMapView(e.id); else goTab(e.id);
    }
    var hasFilters = !!(f.q || f.day || f.from || f.to || f.player || Object.keys(f.items).length || Object.keys(f.maps).length);
    /* Big-drop celebration: when drops arrive while the page is open (not from this person's own import, not a copy saved on this device,
       not old days), the biggest one gets a gold animation and a toast. */
    function dropId(d) { return d.key || [d.tag + d.player, d.item, d.map, d.date, d.minutes, d.n].join('|'); }
    function startCelebration(list) {
      var best = list.slice().sort(function (a, b) { return b.price - a.price; })[0];
      setCele({ id: Date.now(), drop: best, more: list.length - 1 });
    }
    useEffect(function () {
      if (!st.ready || st.sample) return;
      var cur = {}, fresh = [], first = knownKeys.current === null;
      rows.forEach(function (d) { var k = dropId(d); cur[k] = 1; if (!first && !knownKeys.current[k]) fresh.push(d); });
      var wasCached = lastCached.current; lastCached.current = !!st.cached;
      knownKeys.current = cur;
      if (first || st.cached || wasCached || hidden || Date.now() - mine.current < 4000 || !fresh.length) return;
      var floor = C.addDays(C.utcISO(new Date()), -1), th = st.config.alertThreshold;
      var big = fresh.filter(function (d) { return d.date >= floor && (th > 0 ? d.big : rar.map[d.item] === 'gold'); });
      if (big.length && big.length <= 6) startCelebration(big);
    }, [rows, st.ready, st.cached]);
    /* Editors' browsers save the winners of each finished season once, so later price edits do not rewrite them. */
    useEffect(function () {
      if (!st.ready || !st.canAdmin || st.sample || st.cached || !st.drops.length || st.mode === 'offline' || st.mode === 'unavailable' || !storeRef.current) return;
      var pend = X.pendingArchives(rows, st.config.seasonArchive, todayIso, priced).filter(function (x) { return !triedArch.current[x.kind + x.key]; });
      if (!pend.length) return;
      pend.forEach(function (x) { triedArch.current[x.kind + x.key] = 1; });
      mine.current = Date.now();
      storeRef.current.setConfig(Object.assign({}, stRef.current.config, { seasonArchive: X.mergeArchive(stRef.current.config.seasonArchive, pend) })).catch(function () {});
    }, [st.ready, st.canAdmin, rows, st.config.seasonArchive, priced, apiTick]);
    /* Keyboard: Ctrl+K or / for search, g then a letter for a page, v for density, ? for help, Esc to close or go back. */
    useEffect(function () {
      var GO = { p: 'players', d: 'drops', i: 'items', m: 'maps', f: 'farm', s: 'seasons', h: 'fame', c: 'compare', r: 'prices', n: 'insights', u: 'setup' };
      function onKey(e) {
        var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
        if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 'k') { e.preventDefault(); setHelpOpen(false); setSearchOpen(function (o) { return !o; }); return; }
        if (e.key === 'Escape') {
          if (searchOpen) { setSearchOpen(false); return; } if (helpOpen) { setHelpOpen(false); return; } if (moreOpen) { setMoreOpen(false); return; } if (cele) { setCele(null); return; }
          if (!typing && (profile || pitem)) { setProfile(''); setPitem(''); } return;
        }
        if (typing || e.ctrlKey || e.metaKey || e.altKey || searchOpen) return;
        if (e.key === '/') { e.preventDefault(); setSearchOpen(true); return; }
        if (e.key === '?') { e.preventDefault(); setHelpOpen(function (o) { return !o; }); return; }
        if (gSeq.current && Date.now() - gSeq.current < 1300) {
          gSeq.current = 0; var dest = GO[String(e.key).toLowerCase()];
          if (dest && (dest !== 'setup' || stRef.current.canAdmin)) { e.preventDefault(); goTab(dest); }
          return;
        }
        if (e.key === 'g') { gSeq.current = Date.now(); return; }
        if (e.key === 'v') setDensity(density === 'compact' ? 'comfortable' : 'compact');
      }
      window.addEventListener('keydown', onKey);
      return function () { window.removeEventListener('keydown', onKey); };
    });
    function testCelebration() {
      if (hidden) { say('Turn Prices on to preview the celebration.'); return; }
      var pool = rows.slice().sort(function (a, b) { return b.price - a.price; })[0];
      setCele({ id: Date.now(), drop: pool || { player: 'Lyka', tag: '', item: 'Astral Bikecard - QW7', map: 'Chaos Arena', price: 0 }, more: 0 });
    }

    function setFilter(patch) { setF(Object.assign({}, f, patch)); }
    function toggle(kind, v) { var bag = Object.assign({}, f[kind]); if (bag[v]) delete bag[v]; else bag[v] = 1; var p = {}; p[kind] = bag; setFilter(p); }
    function resetFilters() { setF(emptyFilters()); }

    /* Saves prices, then records what changed so the item pages can show price over time. */
    function savePrices(a, p) {
      var firstDates = {}; Object.keys(sum).forEach(function (n) { firstDates[n] = sum[n].first.date; });
      var hist = X.recordPriceChanges(st.config.priceHistory, st.prices, p, firstDates, todayIso), changed = JSON.stringify(hist) !== JSON.stringify(st.config.priceHistory);
      return a.setPrices(p).then(function () { if (changed) return a.setConfig(Object.assign({}, stRef.current.config, { priceHistory: hist })); });
    }
    var onPrice = guard(function (a, item, v) { var p = Object.assign({}, st.prices); if (v > 0) p[item] = v; else delete p[item]; savePrices(a, p).catch(fail); });
    var onBulk = guard(function (a, text) {
      var p = Object.assign({}, st.prices), n = 0, known = itemCounts.map(function (x) { return x[0]; });
      text.split(/\r?\n/).forEach(function (line) {
        var m = line.trim().match(/^(.+?)\s*(?:=|\t|:|,)\s*([\d.,]+\s*[kKmMbB]?)\s*$/); if (!m) return;
        var v = C.parsePrice(m[2]); if (!(v > 0)) return;
        var name = m[1].trim(); known.forEach(function (k) { if (k.toLowerCase() === name.toLowerCase()) name = k; });
        p[name] = v; n++;
      });
      if (!n) { say('No prices found in that text.'); return; }
      savePrices(a, p).then(function () { say(n + (n === 1 ? ' price set' : ' prices set')); }).catch(fail);
    });
    var onClearPrices = guard(function (a) { savePrices(a, {}).then(function () { say('Prices cleared'); }).catch(fail); });
    var onConfig = guard(function (a, c) { a.setConfig(Object.assign({}, st.config, c)).then(function () { say('Settings saved'); }).catch(fail); });
    /* Anything that removes saved drops waits here until the person types the confirmation word. */
    function askConfirm(c) { c.id = Date.now(); setPending(c); }
    var current = function () { return st.sample ? [] : st.drops; };
    var onAdd = guard(function (a, list, replace, done) {
      function run() {
        var go = replace ? a.replaceAll(list).then(function (n) { return n + ' drops loaded'; }) : a.addDrops(list).then(function (n) { return n + ' new drops added'; });
        go.then(function (msg) { done(); setF(emptyFilters()); setImportOpen(false); say(msg); }).catch(fail);
      }
      var cur = current();
      if (!replace || !cur.length) return run();
      var d = C.diffDrops(cur, list);
      askConfirm({ title: 'Replace all data?', word: 'REPLACE', action: 'Replace all data', run: run, lines: [
        'This swaps your ' + cur.length + ' saved drops for the ' + list.length + ' in this paste.',
        d.removed ? d.removed + ' saved drops are not in this paste and will be removed.' : 'Every saved drop is also in this paste, so nothing is lost.',
        'If you only meant to add new drops, cancel and use Add to my data.'] });
    });
    var onClear = guard(function (a) {
      var cur = current();
      if (!cur.length) { say('There is nothing to clear.'); return; }
      askConfirm({ title: 'Clear all drops?', word: 'CLEAR', action: 'Clear all data', run: function () { a.clearAll().then(function () { say('All data cleared'); }).catch(fail); },
        lines: ['This removes all ' + cur.length + ' saved drops. Prices and settings are kept.'] });
    });
    var onConvert = guard(function (a) {
      var cur = current(), off = st.config.logOffset, nextCfg = Object.assign({}, st.config, { utcDays: true });
      if (!cur.length) { a.setConfig(nextCfg).then(function () { say('Days and times now follow UTC'); }).catch(fail); return; }
      var r = C.convertDropsToUtc(cur, off);
      askConfirm({ title: 'Convert saved drops to UTC?', word: 'CONVERT', action: 'Convert to UTC', serverCopy: true,
        run: function () { a.restore({ drops: r.list, prices: st.prices, config: nextCfg }).then(function () { say('Converted ' + r.list.length + ' drops to UTC'); }).catch(fail); },
        lines: ['All ' + cur.length + ' saved drops move from ' + utcLabel(off) + ' to UTC (' + Math.abs(off) + (Math.abs(off) === 1 ? ' hour ' : ' hours ') + (off >= 0 ? 'earlier' : 'later') + ').',
          r.moved + ' of them land on the day before, because they were dropped late at night.' + (r.noTime ? ' ' + r.noTime + ' drops have no time and keep their date.' : ''),
          'Do this only once. Afterwards pasting the same Discord text again still skips drops you already have.'] });
    });
    var onExport = function () { saveFile('drop-tracker-backup.json', C.backupJson(st), 'application/json').then(say).catch(function (e) { say(e && e.code === 'not_granted' ? 'Saving was declined.' : 'Could not save the file. Try Copy JSON.'); }); };
    var onCopyJson = function () { copyText(C.backupJson(st), function () { say('JSON copied'); }, function () { say('Copy failed'); }); };
    var onRestore = guard(function (a, file) {
      var rd = new FileReader();
      rd.onload = function () {
        var b; try { b = C.readBackup(String(rd.result)); } catch (e) { fail(e); return; }
        function run() { a.restore(b).then(function (n) { say('Restored ' + n + ' drops'); }).catch(fail); }
        var cur = current();
        if (!cur.length) return run();
        var d = C.diffDrops(cur, b.drops);
        askConfirm({ title: 'Restore from this file?', word: 'RESTORE', action: 'Restore from file', run: run, lines: [
          'This replaces your ' + cur.length + ' saved drops, prices and settings with the file: ' + b.drops.length + ' drops, ' + Object.keys(b.prices).length + ' prices.',
          d.removed ? d.removed + ' saved drops are not in the file and will be removed.' : 'Every saved drop is also in the file, so no drops are lost.'] });
      };
      rd.onerror = function () { say('Could not read that file.'); };
      rd.readAsText(file);
    });

    var body;
    if (!st.ready) body = h(SkeletonView);
    else if (profile) body = h(ProfileView, { pk: profile, rows: rows, priced: showP, hidden: hidden, config: st.config, prices: pr, say: say, fame: fame, wins: wins, onBack: function () { setProfile(''); }, onFilter: profileToFilter, onImage: openCard });
    else if (pitem) body = h(ItemView, { name: pitem, rows: rows, sum: sum, rarity: rar.map, prices: pr, config: st.config, priced: showP, hidden: hidden, today: todayIso, say: say, onBack: function () { setPitem(''); }, onProfile: openProfile, onFarm: itemToFarm, onShowDrops: itemToDrops, onOpenMap: openMapView });
    else if (tab === 'items') body = h(ItemsView, { sum: sum, rarity: rar.map, prices: pr, priced: showP, hidden: hidden, cur: cur0 });
    else if (tab === 'seasons') body = h(SeasonsView, { rows: rows, archive: st.config.seasonArchive, priced: showP, hidden: hidden, cur: cur0, now: now, kind: sKind, setKind: setSKind, onProfile: openProfile });
    else if (tab === 'fame') body = h(FameView, { fame: fame, rows: rows, priced: showP, hidden: hidden, cur: cur0, onProfile: openProfile });
    else if (tab === 'farm') body = h(FarmView, { rows: rows, priced: showP, hidden: hidden, config: st.config, prices: pr, item: farm, setItem: setFarm, onOpenMap: openMapView, onProfile: openProfile });
    else if (tab === 'maps') body = h(MapsView, { rows: filtered, priced: showP, hidden: hidden, config: st.config, day: dayText, player: f.player, selMaps: f.maps, onMap: function (n) { toggle('maps', n); }, onPlayer: onPlayer, onProfile: openProfile, hasFilters: hasFilters, reset: resetFilters });
    else if (tab === 'compare') body = h(CompareView, { rows: rows, priced: showP, hidden: hidden, config: st.config, player: '', onPlayer: openProfile });
    else if (tab === 'players') body = h(PlayersView, { players: players, onProfile: openProfile, onImage: openCard, onBoard: openBoard, rows: filtered, prices: pr, config: st.config, priced: showP, hidden: hidden, rankBy: hidden ? 'value' : rankBy, setRank: setRank, day: dayText, player: f.player, onPlayer: onPlayer, buildText: buildText, onCopy: onCopyPlayer, density: density, setDensity: setDensity, hasFilters: hasFilters, reset: resetFilters, canWrite: st.canWrite, onImport: function () { setImportOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }, open: open, onOpen: function (k, o) { var n = Object.assign({}, open); if (o) n[k] = 1; else delete n[k]; setOpen(n); }, page: pages.players, size: sizes.players, setPage: setPage('players'), setSize: setSize('players'), copyCsv: function () { copyText(C.playersCsv(players, showP), function () { say('Players CSV copied'); }, function () { say('Copy failed'); }); } });
    else if (tab === 'drops') body = h(DropsView, { density: density, setDensity: setDensity, hasFilters: hasFilters, reset: resetFilters, rows: filtered, day: dayText, player: f.player, onPlayer: onPlayer, sort: sort, page: pages.drops, size: sizes.drops, setPage: setPage('drops'), setSize: setSize('drops'), setSort: function (k) { setSortState(sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: 1 }); }, copyCsv: function () { copyText(C.dropsCsv(filtered, showP), function () { say('Drops CSV copied'); }, function () { say('Copy failed'); }); } });
    else if (tab === 'prices') body = h(PricesView, { hidden: hidden, items: itemCounts, prices: st.prices, config: st.config, canEdit: st.canAdmin, onPrice: onPrice, onBulk: onBulk, onClearPrices: onClearPrices });
    else if (tab === 'insights') body = h(InsightsView, { rows: filtered, all: rows, f: f, day: dayText, dayCount: days.length, priced: showP, hidden: hidden, config: st.config });
    else body = h(SetupView, { config: st.config, mode: st.mode, canAdmin: st.canAdmin, canWrite: st.canWrite, onConfig: onConfig, onConvert: onConvert, onTestCele: testCelebration, onExport: onExport, onCopyJson: onCopyJson, onRestore: onRestore });

    var sub = st.drops.length ? st.drops.length + ' drops from ' + days.length + (days.length === 1 ? ' day' : ' days') + (st.sample ? ' (sample)' : '') : (st.ready ? 'No drops yet' : '');
    var actions = [
      !st.canWrite && st.ready && st.mode !== 'local' ? h('span', { key: 'v', className: 'pill-view' }, 'View only') : null,
      st.mode === 'server' && st.locked ? h('button', { key: 's', type: 'button', className: 'btn ghost', onClick: function () { if (st.canWrite) doSignOut(); else setSignInOpen(!signInOpen); } }, st.canWrite ? 'Sign out' : 'Editor sign in') : null,
      st.canWrite ? h('button', { key: 'i', type: 'button', className: 'btn primary', 'aria-expanded': importOpen, onClick: function () { setImportOpen(!importOpen); } }, importOpen ? 'Close import' : 'Import data') : null
    ];
    var fTab = FILTER_TABS.indexOf(tab) >= 0 && !profile && !pitem, onMain = !profile && !pitem;
    var tabsShown = TABS.filter(function (t) { return (t[0] !== 'setup' || st.canAdmin) && !(t[0] === 'prices' && hidden && !st.canAdmin); });
    return h(Kit.Provider, { value: kit }, h(R.Fragment, null,
      h('header', { className: 'topbar' }, h('div', { className: 'topbar-in' },
        h('div', { className: 'brand' }, h('img', { src: '/assets/logo.png', alt: '', width: 40, height: 42 }),
          h('div', { className: 'min-w-0' }, h('b', null, 'Cabal Sage'), h('span', null, 'Unique drop tracker'))),
        h('div', { className: 'flex flex-wrap items-center gap-2' },
          st.ready ? h('button', { type: 'button', className: 'searchbtn', onClick: function () { setSearchOpen(true); }, 'aria-label': 'Search players, items and maps (Ctrl+K)' }, h(KIcon, { name: 'search', size: 16 }), h('span', { className: 'sb-t' }, 'Search'), h('kbd', null, 'Ctrl K')) : null,
          st.ready && priced ? h('button', { type: 'button', className: 'btn pricebtn', 'aria-pressed': showP, title: 'Show or hide prices. Saved on this device only.', onClick: function () { setPricesPref(!showP); } }, 'Prices: ' + (showP ? 'On' : 'Off')) : null,
          actions)),
        st.ready && fTab && hasFilters ? h(FilterStrip, { f: f, dayText: dayText, onClear: resetFilters, onEdit: function () { var el = document.getElementById('filters'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } } }) : null),
      h('div', { className: 'relative z-[1] mx-auto grid max-w-[1200px] gap-4 px-4 pt-5 [&>*]:min-w-0 dens-' + density },
      st.ready ? h(TodayStrip, { today: todayStats, priced: showP, hidden: hidden, cur: cur0, onProfile: openProfile }) : h('div', { className: 'card today skel-today', 'aria-hidden': true }, h('i', { className: 'skel w40' }), h('i', { className: 'skel w55' })),
      h('section', { className: 'hero', 'aria-label': 'Overview' },
        h('div', { className: 'hero-copy' }, h('h1', null, 'Unique drops'),
          h('p', null, 'Rank players, price items and spot the big drops from the #unique-drops log.' + (sub ? ' ' + sub + '.' : '')),
          st.updatedAt && fmtStamp(st.updatedAt) ? h('p', { className: 'upd', title: 'Shown in your time zone' + (zoneName() ? ' (' + zoneName() + ')' : '') },
            h('i', { className: 'live', 'aria-hidden': true }), 'Last updated ' + fmtStamp(st.updatedAt), h('span', { className: 'text-muted' }, ' \u2022 ' + ago(st.updatedAt, now))) : null),
        ),
      st.cached ? h('div', { className: 'banner flex items-center gap-2.5', role: 'status' }, h('span', { className: 'wake-spin sm' }), h('span', null, 'Showing the copy saved on this device' + (st.cachedAt && fmtStamp(st.cachedAt) ? ' (' + fmtStamp(st.cachedAt) + ')' : '') + '. The server is waking up, so this fills in with the latest drops in a moment.')) : null,
      signInOpen && !st.canWrite ? h('div', { className: 'card flex flex-wrap items-end gap-3' },
        h('div', { className: 'grid gap-1.5 flex-1 min-w-[220px]' }, h('label', { htmlFor: 'token', className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted' }, 'Admin token'),
          h('input', { id: 'token', type: 'password', className: 'input font-mono', value: token, autoComplete: 'off', onChange: function (e) { setToken(e.target.value); }, onKeyDown: function (e) { if (e.key === 'Enter') doSignIn(); } })),
        h('button', { type: 'button', className: 'btn primary', onClick: doSignIn }, 'Sign in')) : null,
      pending ? h(ConfirmBox, { key: pending.id, title: pending.title, lines: pending.lines, word: pending.word, action: pending.action, serverCopy: st.mode === 'server',
        onBackup: onExport, onCancel: function () { setPending(null); }, onConfirm: function () { var r = pending.run; setPending(null); r(); } }) : null,
      st.error ? h('p', { className: 'banner' }, st.error) : null,
      st.sample ? h('div', { className: 'banner flex flex-wrap items-center justify-between gap-2.5' }, h('span', null, st.canWrite ? 'Showing sample data. Import your own #unique-drops text to replace it.' : 'Showing sample data. The owner has not imported any drops yet.'), st.canWrite ? h('button', { type: 'button', className: 'btn', onClick: function () { setImportOpen(true); } }, 'Import my data') : null) : null,
      st.ready && st.canAdmin && !st.config.utcDays && !st.sample ? h('div', { className: 'banner flex flex-wrap items-center justify-between gap-2.5' }, h('span', null, 'Days and times now follow UTC, but your saved drops are still in ' + utcLabel(st.config.logOffset) + '. Convert them once in Setup.'), h('button', { type: 'button', className: 'btn sm', onClick: function () { goTab('setup'); } }, 'Open Setup')) : null,
      importOpen && st.canWrite ? h(ImportDrawer, { offset: st.config.utcDays ? st.config.logOffset : 0, drops: st.drops, sample: st.sample, canWrite: st.canWrite, onAdd: onAdd, onClear: onClear }) : null,
      st.ready && fTab ? h(Kpis, { rows: filtered, players: players, config: st.config, priced: showP, hidden: hidden, day: dayText, dayCount: days.length }) : null,
      h('nav', { className: 'tabs', role: 'tablist', 'aria-label': 'Sections' }, tabsShown.map(function (t) {
        return h('button', { key: t[0], type: 'button', role: 'tab', id: 't-' + t[0], 'aria-selected': tab === t[0] && onMain, onClick: function () { goTab(t[0]); } }, t[1], t[0] === 'prices' && unpriced ? h('span', { className: 'badge' }, unpriced) : null);
      })),
      st.ready && fTab ? h('div', { id: 'filters' }, h(FilterBar, { f: f, set: setFilter, toggle: toggle, reset: resetFilters, copyLink: copyLink, days: days, itemCounts: itemChips, mapCounts: mapChips })) : null,
      h('div', { key: (profile || pitem || tab), id: 'view', className: 'view-in' }, body),
      cardReq ? h(CardModal, { key: (cardReq.kind || 'player') + (cardReq.pl ? cardReq.pl.key : '') + cardReq.scope, req: cardReq, prices: pr, config: st.config, priced: showP, hidden: hidden, say: say, onClose: function () { setCardReq(null); } }) : null,
      toast ? h('div', { className: 'toast', role: 'status' }, toast) : null),
      st.ready ? h(ItemHover) : null,
      st.ready ? h(BottomNav, { tab: onMain ? tab : '', moreOpen: moreOpen, onTab: goTab, onMore: function () { setMoreOpen(!moreOpen); } }) : null,
      moreOpen ? h(MoreSheet, { tab: tab, canAdmin: st.canAdmin, priced: priced, showP: showP, hidden: hidden, onPrices: function () { setPricesPref(!showP); }, density: density, setDensity: setDensity, onTab: goTab, onClose: function () { setMoreOpen(false); } }) : null,
      searchOpen ? h(QuickSearch, { entries: searchEntries, onPick: pickSearch, onClose: function () { setSearchOpen(false); } }) : null,
      helpOpen ? h(ShortcutsModal, { onClose: function () { setHelpOpen(false); } }) : null,
      cele && !hidden ? h(Celebration, { key: cele.id, id: cele.id, drop: cele.drop, more: cele.more, onClose: function () { setCele(null); }, onOpen: function (n) { setCele(null); openItem(n); } }) : null));
  }

  root.DropUI = { MapsView: MapsView, CompareView: CompareView, ProfileView: ProfileView, App: App, Kpis: Kpis, PlayersView: PlayersView, DropsView: DropsView, PricesView: PricesView, InsightsView: InsightsView, SetupView: SetupView, ImportDrawer: ImportDrawer, FilterBar: FilterBar, ItemView: ItemView, ItemsView: ItemsView, SeasonsView: SeasonsView, FameView: FameView, QuickSearch: QuickSearch, TodayStrip: TodayStrip, Celebration: Celebration, Kit: Kit };
  /* Keeps the page files in the browser so a returning visitor sees the page while a sleeping host wakes up (see sw.js). */
  try {
    if ('serviceWorker' in navigator && !root.claude && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
    }
  } catch (e) {}
  var mount = document.getElementById('root');
  if (mount && root.ReactDOM) {
    if (root.ReactDOM.createRoot) root.ReactDOM.createRoot(mount).render(h(App)); else root.ReactDOM.render(h(App), mount);
  }
})(typeof self !== 'undefined' ? self : this);
