/* Unique drop tracker: React interface. Views are pure components so they can be rendered and tested on their own. */
(function (root) {
  'use strict';
  var C = root.DropCore, S = root.DropStore, R = root.React, h = R.createElement;
  var useState = R.useState, useEffect = R.useEffect, useMemo = R.useMemo, useRef = R.useRef;
  var fmt = C.fmt, fmtDay = C.fmtDay;
  var TABS = [['players', 'Players'], ['drops', 'Drops'], ['prices', 'Prices'], ['insights', 'Insights'], ['setup', 'Setup']];

  var ISO_RE = /^\d{4}-\d\d-\d\d$/;
  function emptyFilters() { return { q: '', day: '', from: '', to: '', player: '', items: {}, maps: {} }; }
  /* The address bar carries the tab and every filter, so a copied link opens the same view: #drops?day=2026-12-18&item=... */
  function readHash() {
    var raw = (location.hash || '').slice(1), qi = raw.indexOf('?'), t = qi < 0 ? raw : raw.slice(0, qi), f = emptyFilters();
    if (qi >= 0) {
      try {
        var q = new URLSearchParams(raw.slice(qi + 1));
        f.q = q.get('q') || ''; f.player = q.get('player') || '';
        ['day', 'from', 'to'].forEach(function (k) { var v = q.get(k) || ''; f[k] = ISO_RE.test(v) ? v : ''; });
        q.getAll('item').forEach(function (v) { f.items[v] = 1; }); q.getAll('map').forEach(function (v) { f.maps[v] = 1; });
      } catch (e) {}
    }
    return { tab: TABS.some(function (x) { return x[0] === t; }) ? t : '', f: f };
  }
  function buildHash(tab, f) {
    var q = new URLSearchParams();
    if (f.q) q.set('q', f.q); if (f.day) q.set('day', f.day); if (f.from) q.set('from', f.from); if (f.to) q.set('to', f.to); if (f.player) q.set('player', f.player);
    Object.keys(f.items).forEach(function (k) { q.append('item', k); }); Object.keys(f.maps).forEach(function (k) { q.append('map', k); });
    var str = q.toString();
    return '#' + tab + (str ? '?' + str : '');
  }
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
  function Dot(p) { return h('i', { className: 'dot', style: { background: 'hsl(' + hue(p.name) + ' 68% 58%)' } }); }
  function Tag(p) { return p.tag ? h('span', { className: 'text-xs text-muted mr-1.5 font-normal' }, p.tag) : null; }
  function Big() { return h('span', { className: 'pill-big', title: 'At or above your alert amount' }, 'BIG'); }
  function Empty(p) { return h('div', { className: 'py-8 text-center text-muted' }, p.children); }
  function Label(p) { return h('span', { className: 'block text-[11px] font-semibold tracking-[0.1em] uppercase text-muted mb-1.5' }, p.children); }


  /* ---------- pagination ---------- */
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
    var top = players[0], nbig = rows.filter(function (d) { return d.big; }).length;
    function K(label, value, sub, cls, small) {
      return h('div', { className: 'card px-4 py-3.5 min-w-0 ' + (cls || ''), key: label },
        h(Label, null, label),
        h('div', { className: 'font-display font-bold leading-tight break-words tabular-nums ' + (small ? 'text-xl' : 'text-[28px]') }, value),
        h('div', { className: 'text-xs text-muted mt-0.5 break-words' }, sub));
    }
    var days = p.dayCount;
    var tiles = [
      K('Drops', rows.length, (p.day ? p.day : days + (days === 1 ? ' day' : ' days')) + ' logged'),
      K('Players', players.length, players.length ? 'with at least one drop' : 'none yet'),
      priced ? K('Est. value', [fmt(total), h('small', { key: 's', className: 'text-sm font-medium text-muted ml-1' }, cur)], rows.length ? 'avg ' + fmt(total / rows.length) + ' per drop' : '', 'kpi-hot')
        : K('Est. value', 'Set prices', 'Add item prices in the Prices tab.', 'kpi-hot', true),
      K(priced ? 'Top earner' : 'Most drops', top ? top.name : '-', top ? (priced ? fmt(top.value) + ' ' + cur + ' from ' : '') + top.drops + ' drops' : '', '', true)
    ];
    if (p.config.alertThreshold > 0) tiles.push(K('Big drops', nbig, 'at or above ' + fmt(p.config.alertThreshold) + ' ' + cur, nbig ? 'kpi-alert' : ''));
    return h('section', { className: 'grid gap-3 grid-cols-[repeat(auto-fit,minmax(150px,1fr))]', 'aria-label': 'Summary' }, tiles);
  }

  /* ---------- filters ---------- */
  /* A long list of chips stays tidy: the first few are shown, the rest open with one click or are found by typing. Selected chips always stay visible. */
  function Chips(p) {
    var ex = useState(false), open = ex[0], setOpen = ex[1], qs = useState(''), q = qs[0], setQ = qs[1];
    var LIMIT = p.limit || 10, list = p.list, selKeys = Object.keys(p.sel), qq = q.trim().toLowerCase();
    var matched = qq ? list.filter(function (x) { return x[0].toLowerCase().indexOf(qq) >= 0; }) : list;
    var shown = (open || qq) ? matched : matched.slice(0, LIMIT);
    if (!open && !qq) matched.slice(LIMIT).forEach(function (x) { if (p.sel[x[0]]) shown = shown.concat([x]); });
    var hidden = matched.length - shown.length, long = list.length > LIMIT;
    function chip(x) {
      return h('button', { key: x[0], type: 'button', className: 'chip' + (x[1] === 0 ? ' zero' : ''), 'aria-pressed': !!p.sel[x[0]], title: x[0], onClick: function () { p.onToggle(x[0]); } },
        h('span', { className: 't' }, x[0]), h('span', { className: 'n' }, fmt(x[1])));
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
    var f = p.f, today = C.localISO(new Date()), yest = C.addDays(today, -1), wk = C.addDays(today, -6);
    var isRange = !f.day && !!(f.from || f.to);
    function quick(label, patch, on) {
      return h('button', { key: label, type: 'button', className: 'btn sm', 'aria-pressed': on, onClick: function () { p.set(on ? { day: '', from: '', to: '' } : patch); } }, label);
    }
    var rangeText = isRange ? (f.from ? fmtDay(f.from) : 'Start') + ' \u2013 ' + (f.to ? fmtDay(f.to) : 'Now') : '';
    var dayOpts = [h('option', { key: '', value: '' }, 'All days')];
    if (isRange) dayOpts.push(h('option', { key: '__range', value: '__range' }, rangeText));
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
      f.player ? h('div', { className: 'grid grid-cols-[44px_minmax(0,1fr)] gap-2 items-start' }, h('span', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted mt-1.5' }, 'Player'),
        h('div', { className: 'flex flex-wrap gap-1.5' }, h('button', { type: 'button', className: 'chip', 'aria-pressed': true, title: 'Clear the player filter', onClick: function () { p.set({ player: '' }); } }, playerLabel(f.player), h('span', { className: 'text-muted' }, '\u2715')))) : null,
      h('div', { className: 'grid grid-cols-[44px_minmax(0,1fr)] gap-2 items-start' }, h('span', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted mt-1.5' }, 'Item'),
        h(Chips, { list: p.itemCounts, sel: f.items, noun: 'items', onClear: function () { p.set({ items: {} }); }, onToggle: function (v) { p.toggle('items', v); } })),
      h('div', { className: 'grid grid-cols-[44px_minmax(0,1fr)] gap-2 items-start' }, h('span', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted mt-1.5' }, 'Map'),
        h(Chips, { list: p.mapCounts, sel: f.maps, noun: 'maps', onClear: function () { p.set({ maps: {} }); }, onToggle: function (v) { p.toggle('maps', v); } })));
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
          h('div', { className: 'font-semibold break-words' }, h(Dot, { name: d.item }), ' ', d.item),
          h('div', { className: 'text-sm mt-0.5' }, h(Tag, { tag: d.tag }), d.player, ' in ', d.map),
          h('div', { className: 'flex justify-between mt-1 text-xs text-muted font-mono' }, h('span', null, fmtDay(d.date) + ' ' + d.time), h('span', { className: 'text-accent font-semibold' }, fmt(d.price))));
      })));
  }
  function Podium(p) {
    var cls = ['md:order-2', 'md:order-1', 'md:order-3'], med = ['m1', 'm2', 'm3'];
    return h('div', { className: 'grid gap-3 mb-4 items-end md:grid-cols-[1fr_1.14fr_1fr]' }, p.players.slice(0, 3).map(function (pl, i) {
      var best = C.bestItem(pl);
      return h('article', { key: pl.key, className: 'card pod pod' + (i + 1) + ' ' + cls[i] + ' ' + (i === 0 ? 'py-6 px-4' : 'p-4') },
        h('span', { className: 'medal ' + med[i] }, i + 1),
        h('div', { className: 'font-display font-semibold text-lg break-words' }, h(Tag, { tag: pl.tag }), h(PlayerLink, { pk: pl.key, name: pl.name, player: p.player, onPick: p.onPlayer }), pl.big ? ' ' : null, pl.big ? h(Big) : null),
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
        h('td', { className: 'item' }, h(Dot, { name: name }), ' ', name),
        h('td', { className: 'num' }, 'x' + it.count), h('td', { className: 'num' }, price ? fmt(price) : '-'), h('td', { className: 'num' }, price ? fmt(it.value) : '-'),
        h('td', { className: 'tms' }, h(TimesCell, { times: it.times })));
    });
    return h('details', { className: 'border-t border-line', open: !!p.open, onToggle: function (e) { p.onOpen(pl.key, e.currentTarget.open); } },
      h('summary', { className: 'prow' },
        h('span', { className: 'rank' + (p.i < 3 ? ' top' : '') }, p.i + 1),
        h('span', { className: 'pname' }, h(Tag, { tag: pl.tag }), h(PlayerLink, { pk: pl.key, name: pl.name, player: p.player, onPick: p.onPlayer }), pl.big ? ' ' : null, pl.big ? h(Big) : null),
        h('span', { className: 'pnum d' }, pl.drops),
        h('span', { className: 'pnum v' }, p.priced ? fmt(pl.value) : '-'),
        h('span', { className: 'meter' }, h('i', { style: { width: p.share + '%' } }))),
      h('div', { className: 'pbody' },
        h('div', { className: 'flex flex-wrap items-center gap-x-4 gap-y-2 mb-3' },
          h('button', { type: 'button', className: 'btn primary sm', onClick: function () { p.onCopy(pl, p.i + 1, withTimes); } }, 'Copy for Discord'),
          h('label', { className: 'inline-flex items-center gap-2 text-[13px] text-muted cursor-pointer' },
            h('input', { type: 'checkbox', className: 'chk', checked: withTimes, onChange: function (e) { setWithTimes(e.target.checked); } }), 'Include drop times'),
          h('button', { type: 'button', className: 'btn ghost sm', 'aria-expanded': showPrev, onClick: function () { setShowPrev(!showPrev); } }, showPrev ? 'Hide preview' : 'Preview')),
        showPrev ? h('pre', { className: 'discord-pre', 'aria-label': 'Discord message preview' }, p.buildText(pl, p.i + 1, withTimes)) : null,
        h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl' },
        h('thead', null, h('tr', null, h('th', null, 'Item'), h('th', { className: 'r' }, 'Qty'), h('th', { className: 'r' }, 'Price'), h('th', { className: 'r' }, 'Subtotal'), h('th', null, 'Times'))),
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
          h('p', { className: 'text-[13px] text-muted mt-0.5' }, pl.length + (pl.length === 1 ? ' player' : ' players') + (p.day ? ' on ' + p.day : '') + (priced ? '. Ranked by ' + (byValue ? 'estimated value.' : 'drop count.') : '. Add item prices to estimate profit.'))),
        h('div', { className: 'flex flex-wrap gap-2 ml-auto' },
          h('button', { type: 'button', className: 'btn', 'aria-pressed': byValue, onClick: function () { p.setRank('value'); } }, 'By value'),
          h('button', { type: 'button', className: 'btn', 'aria-pressed': !byValue, onClick: function () { p.setRank('drops'); } }, 'By drops'),
          h('button', { type: 'button', className: 'btn ghost', onClick: p.copyCsv }, 'Copy players CSV'))),
      h(Alerts, { rows: p.rows, config: p.config }),
      pl.length ? h(Podium, { players: pl, priced: priced, config: p.config, player: p.player, onPlayer: p.onPlayer }) : null,
      h('div', { className: 'card py-2 px-0' },
        h('div', { className: 'prow head' }, h('span', null, '#'), h('span', null, 'Player'), h('span', { className: 'text-right' }, 'Drops'), h('span', { className: 'text-right' }, 'Est. value (' + p.config.currency + ')')),
        shown.length ? shown.map(function (x, i) {
          return h(PlayerRow, { key: x.key, pl: x, i: start + i, priced: priced, prices: p.prices, config: p.config, day: p.day, player: p.player, onPlayer: p.onPlayer, buildText: p.buildText, onCopy: p.onCopy, open: p.open[x.key], onOpen: p.onOpen, share: Math.round((byValue && priced ? x.value : x.drops) / max * 100) });
        }) : h(Empty, null, 'No players yet. Use Import data to add your drop log.'),
        h('div', { className: 'px-3' }, h(Pager, { total: pl.length, page: pgNo, size: size, sizes: SIZES, onPage: p.setPage, onSize: p.setSize, noun: 'players' }))));
  }

  /* ---------- drops table ---------- */
  function DropsView(p) {
    var k = p.sort.key, dir = p.sort.dir;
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
          h('p', { className: 'text-[13px] text-muted mt-0.5' }, p.rows.length + (p.rows.length === 1 ? ' drop' : ' drops') + (p.day ? ' on ' + p.day : ''))),
        h('button', { type: 'button', className: 'btn ghost', onClick: p.copyCsv }, 'Copy drops CSV')),
      h('div', { className: 'card py-1.5 px-2' }, h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl sortable' },
        h('thead', null, h('tr', null, th('n', '#'), th('ts', 'When'), th('player', 'Player'), th('item', 'Item'), th('map', 'Map'), th('price', 'Value', 'r'))),
        h('tbody', null, shown.map(function (d) {
          return h('tr', { key: d.key || d.n },
            h('td', { className: 'mono' }, d.n), h('td', { className: 'mono' }, fmtDay(d.date) + ' \u00b7 ' + (d.time || '-')),
            h('td', null, h(Tag, { tag: d.tag }), h(PlayerLink, { pk: d.tag + d.player, name: d.player, player: p.player, onPick: p.onPlayer })), h('td', { className: 'item' }, h(Dot, { name: d.item }), ' ', d.item, d.big ? ' ' : null, d.big ? h(Big) : null),
            h('td', null, d.map), h('td', { className: 'num' }, d.price ? fmt(d.price) : '-'));
        })))),
        p.rows.length ? null : h(Empty, null, 'No drops match these filters.'),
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
  function HourChart(p) {
    var hc = C.hourCounts(p.rows);
    if (hc.hi < 0) return h(Empty, null, 'No timed drops to chart.');
    var lo = hc.lo, hi = hc.hi, n = hi - lo + 1, max = 0, x;
    for (x = lo; x <= hi; x++) if ((hc.by[x] || 0) > max) max = hc.by[x];
    var top = max <= 4 ? 4 : Math.ceil(max / 2) * 2, W = 720, H = 230, pl = 36, pr = 8, pt = 16, pb = 26;
    var cw = (W - pl - pr) / n, bw = Math.min(cw * 0.66, 44);
    function yAt(v) { return pt + (H - pt - pb) * (1 - v / top); }
    function lab(hr) { return ((hr % 12) || 12) + (hr < 12 ? 'a' : 'p'); }
    var kids = [h('defs', { key: 'd' }, h('linearGradient', { id: 'gbar', x1: 0, y1: 0, x2: 0, y2: 1 }, h('stop', { offset: 0, style: { stopColor: 'var(--accent)' } }), h('stop', { offset: 1, style: { stopColor: 'var(--accent-2)' } })))];
    for (var t = 0; t <= 4; t++) {
      var v = top / 4 * t;
      kids.push(h('line', { key: 'g' + t, className: 'gridl', x1: pl, x2: W - pr, y1: yAt(v), y2: yAt(v) }));
      kids.push(h('text', { key: 'a' + t, className: 'axis', x: pl - 6, y: yAt(v) + 4, textAnchor: 'end' }, Math.round(v * 10) / 10));
    }
    for (x = lo; x <= hi; x++) {
      var c = hc.by[x] || 0, bx = pl + (x - lo) * cw + (cw - bw) / 2, by = yAt(c);
      kids.push(h('rect', { key: 'r' + x, x: bx, y: by, width: bw, height: Math.max(0, yAt(0) - by), rx: 4, fill: 'url(#gbar)' }, h('title', null, lab(x) + ': ' + c + ' drops')));
      if (c) kids.push(h('text', { key: 'c' + x, className: 'axis', x: bx + bw / 2, y: by - 5, textAnchor: 'middle', style: { fill: 'var(--fg)' } }, c));
      kids.push(h('text', { key: 'l' + x, className: 'axis', x: bx + bw / 2, y: H - 8, textAnchor: 'middle' }, lab(x)));
    }
    return h('svg', { className: 'w-full h-auto block', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Drops by hour of day' }, kids);
  }
  function Heat(p) {
    var hp = useState(1), heatPage = hp[0], setHeatPage = hp[1], HEAT_PAGE = 10;
    var items = C.counts(p.rows, 'item').map(function (x) { return x[0]; }), maps = C.counts(p.rows, 'map').map(function (x) { return x[0]; });
    if (!p.rows.length) return h(Empty, null, 'No data.');
    var cell = {}, max = 1;
    p.rows.forEach(function (d) { var k = d.map + '|' + d.item; cell[k] = (cell[k] || 0) + 1; if (cell[k] > max) max = cell[k]; });
    return h('div', null, h('div', { className: 'overflow-x-auto' }, h('table', { className: 'tbl heat' },
      h('thead', null, h('tr', null, [h('th', { key: 'm' }, 'Map')].concat(items.map(function (i) { return h('th', { key: i }, h(Dot, { name: i }), ' ', i); })))),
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
        card('Drops by hour of day', h(HourChart, { rows: p.rows }), true),
        card('Where each item drops', h(Heat, { rows: p.rows }), true),
        card(p.priced ? 'Est. value per day (' + p.config.currency + ')' : 'Drops per day', h(Bars, { list: days, limit: 10, label: fmtDay, dim: function (k) { return !C.dayIn(p.f, k); } })),
        card('Drops per item', h(Bars, { list: C.counts(p.rows, 'item'), label: function (n) { return [h(Dot, { key: 'd', name: n }), ' ', n]; } })),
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
    function field(label, id, input, help) { return h('div', { className: 'grid gap-1.5 content-start' }, h('label', { className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted', htmlFor: id }, label), input, h('p', { className: 'text-xs text-muted' }, help)); }
    return h('section', { role: 'tabpanel', 'aria-label': 'Setup', className: 'grid gap-4' },
      h('div', null, h('h2', { className: 'sec-title' }, 'Setup'), h('p', { className: 'text-[13px] text-muted mt-0.5' }, MODE_TEXT[p.mode] || '')),
      p.canAdmin ? null : h('p', { className: 'banner' }, 'Only editors can change these settings.'),
      h('div', { className: 'card grid gap-4 grid-cols-[repeat(auto-fit,minmax(240px,1fr))]' },
        field('Big drop alert (' + p.config.currency + ')', 'alert', h('input', { id: 'alert', className: 'input font-mono', placeholder: 'e.g. 20m, empty for off', disabled: !p.canAdmin, value: thv, onChange: function (e) { setTh(e.target.value); }, onBlur: saveTh, onKeyDown: function (e) { if (e.key === 'Enter') e.currentTarget.blur(); } }),
          'Drops worth at least this much get a BIG tag and show in the Big drops strip. Leave empty to turn alerts off.'),
        field('Currency name', 'cur', h('input', { id: 'cur', className: 'input', disabled: !p.canAdmin, value: cuv, onChange: function (e) { setCu(e.target.value); }, onBlur: saveCu, onKeyDown: function (e) { if (e.key === 'Enter') e.currentTarget.blur(); } }), 'Shown next to every value.'),
        null),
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
    var parsed = useMemo(function () { return C.parseDrops(raw, date); }, [raw, date]);
    var fresh = useMemo(function () { return C.mergeDrops(p.sample ? [] : p.drops, parsed).added; }, [parsed, p.drops, p.sample]);
    var status = !raw.trim() ? 'Paste the channel text to begin.' : parsed.length ? parsed.length + ' drops found, ' + fresh + ' new.' : 'No drops found. Each drop line should read "Player dropped Item in Map."';
    return h('section', { className: 'card grid gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(240px,1fr)]', 'aria-label': 'Import data' },
      h('div', null, h('label', { htmlFor: 'raw' }, h(Label, null, 'Raw Discord text')),
        h('textarea', { id: 'raw', className: 'ta h-[220px]', spellCheck: false, placeholder: 'Paste the copied channel messages here', value: raw, onChange: function (e) { setRaw(e.target.value); } })),
      h('div', { className: 'grid gap-2.5 content-start' },
        h('div', null, h('label', { htmlFor: 'refdate' }, h(Label, null, 'Date of "Today" in this paste')), h('input', { id: 'refdate', type: 'date', className: 'input', value: date, onChange: function (e) { setDate(e.target.value); } })),
        h('p', { className: 'text-[13px] text-muted', 'aria-live': 'polite' }, status),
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
      p.serverCopy ? h('p', { className: 'text-xs text-muted' }, 'The server also keeps a copy of the current data in its data/backups folder before it makes this change.') : null,
      h('div', { className: 'grid gap-1.5 max-w-[320px]' },
        h('label', { htmlFor: 'confirm-word', className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted' }, 'Type ' + p.word + ' to confirm'),
        h('input', { id: 'confirm-word', className: 'input font-mono', autoComplete: 'off', autoFocus: true, value: typed, onChange: function (e) { setTyped(e.target.value); }, onKeyDown: function (e) { if (e.key === 'Enter' && ok) p.onConfirm(); if (e.key === 'Escape') p.onCancel(); } })),
      h('div', { className: 'flex flex-wrap gap-2' },
        h('button', { type: 'button', className: 'btn primary', onClick: p.onCancel }, 'Cancel'),
        p.onBackup ? h('button', { type: 'button', className: 'btn', onClick: p.onBackup }, 'Save backup file first') : null,
        h('button', { type: 'button', className: 'btn ghost', disabled: !ok, onClick: p.onConfirm }, p.action)));
  }

  /* ---------- app shell ---------- */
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
    var tb = useState(function () { return readHash().tab || 'players'; }), tabRaw = tb[0], setTab = tb[1];
    var tab = tabRaw === 'setup' && !st.canAdmin ? 'players' : tabRaw;
    var f0 = useState(function () { return readHash().f; }), f = f0[0], setF = f0[1];
    var nw = useState(Date.now()), now = nw[0], setNow = nw[1];
    var mine = useRef(0), seen = useRef(null), booted = useRef(''), stale = useRef(false), lastAct = useRef(Date.now()), quiet = useRef(true);
    var rk = useState('value'), rankBy = rk[0], setRank = rk[1];
    var pgs = useState({ drops: 1, players: 1 }), pages = pgs[0], setPages = pgs[1];
    var szs = useState({ drops: 25, players: 10 }), sizes = szs[0], setSizes = szs[1];
    var op = useState({}), open = op[0], setOpen = op[1];
    var so = useState({ key: 'n', dir: 1 }), sort = so[0], setSortState = so[1];
    var im = useState(false), importOpen = im[0], setImportOpen = im[1];
    var ts = useState(''), toast = ts[0], setToast = ts[1];
    var timer = useRef(null);
    function setPage(k) { return function (n) { var o = Object.assign({}, pages); o[k] = n; setPages(o); var t = document.querySelector('[role=tablist]'); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); }; }
    function setSize(k) { return function (n) { var o = Object.assign({}, sizes); o[k] = n; setSizes(o); setPages({ drops: 1, players: 1 }); }; }
    var sg = useState(false), signInOpen = sg[0], setSignInOpen = sg[1];
    var tk = useState(''), token = tk[0], setToken = tk[1];
    var pc = useState(null), pending = pc[0], setPending = pc[1];

    function say(msg, ms) { setToast(msg); clearTimeout(timer.current); timer.current = setTimeout(function () { setToast(''); }, ms || 2400); }
    function fail(err) { say(err && err.message ? err.message : 'That change could not be saved.'); }
    useEffect(function () {
      var dead = false;
      S.init(function (s) { if (!dead) setSt(s); }).then(function (api) { storeRef.current = api; }).catch(function () { say('Could not load the data.'); });
      function onHash() { var r = readHash(); if (r.tab) setTab(r.tab); setF(r.f); }
      window.addEventListener('hashchange', onHash);
      return function () { dead = true; window.removeEventListener('hashchange', onHash); };
    }, []);

    useEffect(function () { setPages({ drops: 1, players: 1 }); }, [f, sort, rankBy]);
    useEffect(function () { var t = setInterval(function () { setNow(Date.now()); }, 30000); return function () { clearInterval(t); }; }, []);
    /* Keep the address bar in step with the view, so the link can be copied or shared at any time. */
    useEffect(function () {
      var hsh = buildHash(tab, f);
      try { if (location.hash !== hsh) history.replaceState(null, '', location.pathname + location.search + hsh); } catch (e) {}
    }, [tab, f]);
    /* Tell visitors when the data changes while they have the page open (their own edits are skipped). */
    useEffect(function () {
      if (!st.ready) return;
      var cur = { at: st.updatedAt || '', n: st.sample ? 0 : st.drops.length }, prev = seen.current;
      seen.current = cur;
      if (prev && cur.at && prev.at !== cur.at && Date.now() - mine.current > 4000) {
        var d = cur.n - prev.n;
        say(d > 0 ? d + (d === 1 ? ' new drop' : ' new drops') + ' added. Updated ' + fmtStamp(cur.at) : 'Data updated ' + fmtStamp(cur.at), 6000);
      }
    }, [st.updatedAt, st.ready, st.drops]);
    /* New version of the page files: reload quietly at a calm moment (tab hidden, 30 s idle, or when switching tabs). Filters live in the address bar, so the view comes back as it was. */
    quiet.current = !importOpen && !pending && !signInOpen;
    function reloadNow() { try { sessionStorage.setItem('drop-scroll', String(window.scrollY || 0)); } catch (e) {} location.reload(); }
    useEffect(function () {
      if (!st.ready || !st.build) return;
      if (!booted.current) { booted.current = st.build; return; }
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
    var days = useMemo(function () { var seen = {}; rows.forEach(function (d) { seen[d.date] = 1; }); return Object.keys(seen).sort().reverse(); }, [rows]);
    var filtered = useMemo(function () { return C.filterRows(rows, f); }, [rows, f]);
    var players = useMemo(function () { return C.groupPlayers(filtered, rankBy); }, [filtered, rankBy]);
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

    var dayText = f.day ? fmtDay(f.day) : (f.from || f.to) ? (f.from ? fmtDay(f.from) : 'Start') + ' \u2013 ' + (f.to ? fmtDay(f.to) : 'Now') : '';
    function scopeParts() {
      var a = [dayText || 'All days'], it = Object.keys(f.items), mp = Object.keys(f.maps);
      if (it.length) a.push(it.length > 3 ? it.slice(0, 3).join(', ') + ' +' + (it.length - 3) + ' more' : it.join(', '));
      if (mp.length) a.push(mp.length > 3 ? mp.slice(0, 3).join(', ') + ' +' + (mp.length - 3) + ' more' : mp.join(', '));
      if (f.q) a.push('Search \u201c' + f.q + '\u201d');
      return a;
    }
    function buildText(pl, rank, times) { return C.discordText(pl, { rank: rank, prices: st.prices, currency: st.config.currency, priced: priced, scope: scopeParts(), times: times }); }
    function onCopyPlayer(pl, rank, times) {
      var text = buildText(pl, rank, times), note = '';
      if (text.length > 2000 && times) { text = buildText(pl, rank, false); note = ' without times (Discord allows 2,000 characters)'; }
      var over = text.length > 2000;
      copyText(text, function () { say(over ? 'Copied, but it is ' + text.length + ' characters. Discord allows 2,000, so paste it in two messages.' : pl.name + ' copied' + note + '. Paste it in Discord.', over ? 5000 : 3200); }, function () { say('Copy failed'); });
    }
    function onPlayer(key) { setFilter({ player: f.player === key ? '' : key }); }
    function copyLink() { copyText(location.origin + location.pathname + buildHash(tab, f), function () { say('Link copied. It opens this same view.'); }, function () { say('Copy failed'); }); }
    var api = function () { return storeRef.current; };
    function doSignIn() {
      var a = api(); if (!a || !a.signIn) return;
      a.signIn(token.trim()).then(function (okay) { if (okay) { setSignInOpen(false); setToken(''); say('Signed in as editor'); } else say('That token was not accepted.'); });
    }
    function doSignOut() { var a = api(); if (a && a.signOut) a.signOut().then(function () { say('Signed out'); }); }
    function guard(fn) { return function () { mine.current = Date.now(); var a = api(); if (!a) { say('Still loading. Try again in a moment.'); return; } return fn.apply(null, [a].concat([].slice.call(arguments))); }; }
    function goTab(t) { if (stale.current && quiet.current) { try { history.replaceState(null, '', buildHash(t, f)); } catch (e) {} reloadNow(); return; } setTab(t); }
    function setFilter(patch) { setF(Object.assign({}, f, patch)); }
    function toggle(kind, v) { var bag = Object.assign({}, f[kind]); if (bag[v]) delete bag[v]; else bag[v] = 1; var p = {}; p[kind] = bag; setFilter(p); }
    function resetFilters() { setF(emptyFilters()); }

    var onPrice = guard(function (a, item, v) { var p = Object.assign({}, st.prices); if (v > 0) p[item] = v; else delete p[item]; a.setPrices(p).catch(fail); });
    var onBulk = guard(function (a, text) {
      var p = Object.assign({}, st.prices), n = 0, known = itemCounts.map(function (x) { return x[0]; });
      text.split(/\r?\n/).forEach(function (line) {
        var m = line.trim().match(/^(.+?)\s*(?:=|\t|:|,)\s*([\d.,]+\s*[kKmMbB]?)\s*$/); if (!m) return;
        var v = C.parsePrice(m[2]); if (!(v > 0)) return;
        var name = m[1].trim(); known.forEach(function (k) { if (k.toLowerCase() === name.toLowerCase()) name = k; });
        p[name] = v; n++;
      });
      if (!n) { say('No prices found in that text.'); return; }
      a.setPrices(p).then(function () { say(n + (n === 1 ? ' price set' : ' prices set')); }).catch(fail);
    });
    var onClearPrices = guard(function (a) { a.setPrices({}).then(function () { say('Prices cleared'); }).catch(fail); });
    var onConfig = guard(function (a, c) { a.setConfig(c).then(function () { say('Settings saved'); }).catch(fail); });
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
    if (!st.ready) body = h('div', { className: 'card py-10 text-center text-muted' }, 'Loading drops...');
    else if (tab === 'players') body = h(PlayersView, { players: players, rows: filtered, prices: st.prices, config: st.config, priced: priced, rankBy: rankBy, setRank: setRank, day: dayText, player: f.player, onPlayer: onPlayer, buildText: buildText, onCopy: onCopyPlayer, open: open, onOpen: function (k, o) { var n = Object.assign({}, open); if (o) n[k] = 1; else delete n[k]; setOpen(n); }, page: pages.players, size: sizes.players, setPage: setPage('players'), setSize: setSize('players'), copyCsv: function () { copyText(C.playersCsv(players), function () { say('Players CSV copied'); }, function () { say('Copy failed'); }); } });
    else if (tab === 'drops') body = h(DropsView, { rows: filtered, day: dayText, player: f.player, onPlayer: onPlayer, sort: sort, page: pages.drops, size: sizes.drops, setPage: setPage('drops'), setSize: setSize('drops'), setSort: function (k) { setSortState(sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: 1 }); }, copyCsv: function () { copyText(C.dropsCsv(filtered), function () { say('Drops CSV copied'); }, function () { say('Copy failed'); }); } });
    else if (tab === 'prices') body = h(PricesView, { items: itemCounts, prices: st.prices, config: st.config, canEdit: st.canAdmin, onPrice: onPrice, onBulk: onBulk, onClearPrices: onClearPrices });
    else if (tab === 'insights') body = h(InsightsView, { rows: filtered, all: rows, f: f, day: dayText, dayCount: days.length, priced: priced, config: st.config });
    else body = h(SetupView, { config: st.config, mode: st.mode, canAdmin: st.canAdmin, canWrite: st.canWrite, onConfig: onConfig, onExport: onExport, onCopyJson: onCopyJson, onRestore: onRestore });

    var sub = st.drops.length ? st.drops.length + ' drops from ' + days.length + (days.length === 1 ? ' day' : ' days') + (st.sample ? ' (sample)' : '') : (st.ready ? 'No drops yet' : '');
    var actions = [
      !st.canWrite && st.ready && st.mode !== 'local' ? h('span', { key: 'v', className: 'pill-view' }, 'View only') : null,
      st.mode === 'server' && st.locked ? h('button', { key: 's', type: 'button', className: 'btn ghost', onClick: function () { if (st.canWrite) doSignOut(); else setSignInOpen(!signInOpen); } }, st.canWrite ? 'Sign out' : 'Editor sign in') : null,
      st.canWrite ? h('button', { key: 'i', type: 'button', className: 'btn primary', 'aria-expanded': importOpen, onClick: function () { setImportOpen(!importOpen); } }, importOpen ? 'Close import' : 'Import data') : null
    ];
    return h(R.Fragment, null,
      h('header', { className: 'topbar' }, h('div', { className: 'topbar-in' },
        h('div', { className: 'brand' }, h('img', { src: '/assets/logo.png', alt: '', width: 40, height: 42 }),
          h('div', { className: 'min-w-0' }, h('b', null, 'Cabal Sage'), h('span', null, 'Unique drop tracker'))),
        h('div', { className: 'flex flex-wrap items-center gap-2' }, actions))),
      h('div', { className: 'relative z-[1] mx-auto grid max-w-[1200px] gap-4 px-4 pt-5 [&>*]:min-w-0' },
      h('section', { className: 'hero', 'aria-label': 'Overview' },
        h('div', { className: 'hero-copy' }, h('h1', null, 'Unique drops'),
          h('p', null, 'Rank players, price items and spot the big drops from the #unique-drops log.' + (sub ? ' ' + sub + '.' : '')),
          st.updatedAt && fmtStamp(st.updatedAt) ? h('p', { className: 'upd', title: 'Shown in your time zone' + (zoneName() ? ' (' + zoneName() + ')' : '') },
            h('i', { className: 'live', 'aria-hidden': true }), 'Last updated ' + fmtStamp(st.updatedAt), h('span', { className: 'text-muted' }, ' \u2022 ' + ago(st.updatedAt, now))) : null),
        ),
      signInOpen && !st.canWrite ? h('div', { className: 'card flex flex-wrap items-end gap-3' },
        h('div', { className: 'grid gap-1.5 flex-1 min-w-[220px]' }, h('label', { htmlFor: 'token', className: 'text-[11px] font-semibold tracking-[0.1em] uppercase text-muted' }, 'Admin token'),
          h('input', { id: 'token', type: 'password', className: 'input font-mono', value: token, autoComplete: 'off', onChange: function (e) { setToken(e.target.value); }, onKeyDown: function (e) { if (e.key === 'Enter') doSignIn(); } })),
        h('button', { type: 'button', className: 'btn primary', onClick: doSignIn }, 'Sign in')) : null,
      pending ? h(ConfirmBox, { key: pending.id, title: pending.title, lines: pending.lines, word: pending.word, action: pending.action, serverCopy: st.mode === 'server',
        onBackup: onExport, onCancel: function () { setPending(null); }, onConfirm: function () { var r = pending.run; setPending(null); r(); } }) : null,
      st.error ? h('p', { className: 'banner' }, st.error) : null,
      st.sample ? h('div', { className: 'banner flex flex-wrap items-center justify-between gap-2.5' }, h('span', null, st.canWrite ? 'Showing sample data. Import your own #unique-drops text to replace it.' : 'Showing sample data. The owner has not imported any drops yet.'), st.canWrite ? h('button', { type: 'button', className: 'btn', onClick: function () { setImportOpen(true); } }, 'Import my data') : null) : null,
      importOpen && st.canWrite ? h(ImportDrawer, { drops: st.drops, sample: st.sample, canWrite: st.canWrite, onAdd: onAdd, onClear: onClear }) : null,
      st.ready ? h(Kpis, { rows: filtered, players: players, config: st.config, priced: priced, day: dayText, dayCount: days.length }) : null,
      h('nav', { className: 'tabs', role: 'tablist', 'aria-label': 'Sections' }, TABS.filter(function (t) { return t[0] !== 'setup' || st.canAdmin; }).map(function (t) {
        return h('button', { key: t[0], type: 'button', role: 'tab', id: 't-' + t[0], 'aria-selected': tab === t[0], onClick: function () { goTab(t[0]); } }, t[1], t[0] === 'prices' && unpriced ? h('span', { className: 'badge' }, unpriced) : null);
      })),
      st.ready && tab !== 'prices' && tab !== 'setup' ? h(FilterBar, { f: f, set: setFilter, toggle: toggle, reset: resetFilters, copyLink: copyLink, days: days, itemCounts: itemChips, mapCounts: mapChips }) : null,
      body,
      toast ? h('div', { className: 'toast', role: 'status' }, toast) : null));
  }

  root.DropUI = { App: App, Kpis: Kpis, PlayersView: PlayersView, DropsView: DropsView, PricesView: PricesView, InsightsView: InsightsView, SetupView: SetupView, ImportDrawer: ImportDrawer, FilterBar: FilterBar };
  var mount = document.getElementById('root');
  if (mount && root.ReactDOM) {
    if (root.ReactDOM.createRoot) root.ReactDOM.createRoot(mount).render(h(App)); else root.ReactDOM.render(h(App), mount);
  }
})(typeof self !== 'undefined' ? self : this);
