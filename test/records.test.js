// Run with: node --test
const test = require('node:test'), assert = require('node:assert');
const C = require('../core.js'), R = require('../records.js');

function mk(list, prices, thr) {
  const drops = list.map(([player, item, map, date, min]) => ({ player, tag: '', item, map, date, minutes: min, time: C.timeLabel(min), key: [player, item, map, date, min].join('|') }));
  return C.enrich(C.sortDrops(drops), prices || {}, { alertThreshold: thr || 0 });
}

test('weekly and monthly seasons follow UTC, weeks start on Monday', () => {
  assert.deepStrictEqual(R.seasonOf('2026-12-20', 'w'), { kind: 'w', key: '2026-12-14', start: '2026-12-14', end: '2026-12-20' }); // a Sunday
  assert.strictEqual(R.seasonOf('2026-12-21', 'w').start, '2026-12-21');                                                          // Monday starts a new week
  assert.deepStrictEqual(R.seasonOf('2026-02-10', 'm'), { kind: 'm', key: '2026-02', start: '2026-02-01', end: '2026-02-28' });
  assert.strictEqual(R.seasonOf('2028-02-10', 'm').end, '2028-02-29');
  assert.strictEqual(R.seasonLabel(R.seasonOf('2026-12-20', 'm')), 'December 2026');
  const s = R.seasonOf('2026-12-20', 'w');
  assert.strictEqual(R.msLeft(s, Date.UTC(2026, 11, 20, 23, 0, 0)), 3600e3);
  assert.strictEqual(R.msLeft(s, Date.UTC(2026, 11, 22)), 0);
});

test('season history uses the saved winners for finished seasons and live numbers for the running one', () => {
  const rows = mk([['A', 'X', 'M', '2026-12-07', 600], ['A', 'X', 'M', '2026-12-08', 600], ['B', 'Y', 'M', '2026-12-09', 600], ['B', 'Y', 'M', '2026-12-15', 600]], { X: 10, Y: 100 });
  let h = R.seasonHistory(rows, { w: {}, m: {} }, 'w', '2026-12-16', true);
  assert.deepStrictEqual(h.map(x => [x.key, x.over, x.frozen]), [['2026-12-14', false, false], ['2026-12-07', true, false]]);
  assert.strictEqual(h[1].entry.top[0].name, 'B');           // 100 beats 2 x 10
  const pend = R.pendingArchives(rows, { w: {}, m: {} }, '2026-12-16', true);
  assert.ok(pend.some(p => p.kind === 'w' && p.key === '2026-12-07'));
  assert.ok(!pend.some(p => p.key === '2026-12-14'));        // still running, not saved
  const arch = R.mergeArchive({ w: {}, m: {} }, pend);
  // Prices change afterwards: the saved result must not move.
  const rows2 = C.enrich(rows, { X: 1000, Y: 1 }, {});
  h = R.seasonHistory(rows2, arch, 'w', '2026-12-16', true);
  assert.strictEqual(h[1].frozen, true);
  assert.strictEqual(h[1].entry.top[0].name, 'B');
  assert.strictEqual(R.pendingArchives(rows2, arch, '2026-12-16', true).filter(p => p.kind === 'w').length, 0);
  assert.deepStrictEqual(C.normConfig({ seasonArchive: arch }).seasonArchive.w['2026-12-07'].top[0].name, 'B'); // survives config cleaning
  assert.deepStrictEqual(R.seasonWins(rows2, arch, '2026-12-16', true), { B: 1 });     // December is not over yet, so only the saved week counts
});

test('hall of fame: biggest drop, most in a day, longest streak, first finder', () => {
  const rows = mk([
    ['Lyka', 'Gem', 'Arena', '2026-12-01', 60], ['Lyka', 'Gem', 'Arena', '2026-12-02', 60], ['Lyka', 'Ring', 'Arena', '2026-12-03', 60], ['Lyka', 'Ring', 'Arena', '2026-12-03', 120],
    ['Bo', 'Gem', 'Cave', '2026-12-01', 30], ['Bo', 'Ring', 'Cave', '2026-12-05', 30], ['Bo', 'Ring', 'Cave', '2026-12-07', 30]
  ], { Gem: 5000, Ring: 50 });
  const f = R.hallOfFame(rows, '2026-12-08');
  assert.strictEqual(f.biggest[0].price, 5000);
  assert.strictEqual(f.biggest[0].player, 'Bo');                 // earlier of the two equal Gem drops: Bo at 00:30
  assert.deepStrictEqual([f.mostInDay[0].name, f.mostInDay[0].count], ['Lyka', 2]);
  assert.deepStrictEqual([f.streaks[0].name, f.streaks[0].len, f.streaks[0].start, f.streaks[0].end], ['Lyka', 3, '2026-12-01', '2026-12-03']);
  assert.strictEqual(f.streaks[0].live, false);
  const gem = f.firsts.find(x => x.item === 'Gem'); assert.strictEqual(gem.name, 'Bo');
  assert.strictEqual(f.firstMap.Ring, 'Lyka');
  assert.deepStrictEqual([f.busiest[0].date, f.busiest[0].count], ['2026-12-01', 2]);   // 12-01 and 12-03 tie on 2: the earlier day is listed first
});

test('streaks: gaps break a run, and an unfinished run counts as live', () => {
  assert.deepStrictEqual(R.longestRun(['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06']), { len: 3, start: '2026-12-04', end: '2026-12-06' });
  assert.strictEqual(R.longestRun([]).len, 0);
  assert.strictEqual(R.longestRun(['2026-12-31', '2027-01-01']).len, 2);   // year boundary
});

test('badges climb tiers and show the next goal', () => {
  const list = []; for (let i = 0; i < 12; i++) list.push(['Z', 'Gem', 'Arena', '2026-12-10', 100 + i]);
  const rows = mk(list, { Gem: 10 }, 5);
  const fame = R.hallOfFame(rows, '2026-12-10');
  const m = R.playerMetrics(rows, { firstMap: fame.firstMap, wins: { Z: 2 } });
  assert.strictEqual(m.bestDay, 12); assert.strictEqual(m.big, 12); assert.strictEqual(m.firsts, 1); assert.strictEqual(m.wins, 2);
  const b = R.playerBadges(m), day = b.find(x => x.id === 'day');
  assert.strictEqual(day.label, '10 drops in a day'); assert.deepStrictEqual(day.next, [20, '20 drops in a day']);
  assert.strictEqual(b.find(x => x.id === 'big').label, '5 big drops');
  assert.strictEqual(b.find(x => x.id === 'champion').label, 'Season winner');
  assert.ok(!b.find(x => x.id === 'streak'));                                // one day is below the first streak tier
});

test('rarity: price ranks into gold, purple, blue; ties share a tier; the alert amount forces gold', () => {
  const names = []; const prices = {}; for (let i = 1; i <= 10; i++) { names.push('I' + i); prices['I' + i] = i * 100; }
  const r = R.rarityMap(names, prices, {}, 0);
  assert.strictEqual(r.by, 'price');
  assert.strictEqual(r.map.I10, 'gold'); assert.strictEqual(r.map.I9, 'gold');
  assert.strictEqual(r.map.I8, 'purple'); assert.strictEqual(r.map.I1, 'common');
  assert.strictEqual(R.rarityMap(names, prices, {}, 300).map.I3, 'gold');
  const tie = R.rarityMap(['A', 'B', 'C'], { A: 5, B: 5, C: 5 }, {}, 0);
  assert.deepStrictEqual(Object.values(tie.map), ['common', 'common', 'common']);   // no information, no glow
  const sc = R.rarityMap(['A', 'B', 'C', 'D', 'E'], {}, { A: 1, B: 20, C: 20, D: 40, E: 80 }, 0);
  assert.strictEqual(sc.by, 'scarcity'); assert.strictEqual(sc.map.A, 'gold'); assert.strictEqual(sc.map.E, 'common');
  assert.strictEqual(R.rarityMap(['U'], { V: 5 }, { U: 3 }, 0).map.U, 'common');    // unpriced item in a priced list
});

test('today so far', () => {
  const rows = mk([['A', 'X', 'M', '2026-12-19', 600], ['A', 'X', 'M', '2026-12-20', 600], ['B', 'Y', 'M', '2026-12-20', 700], ['B', 'Y', 'M', '2026-12-20', 800]], { X: 10, Y: 100 });
  const t = R.todayStats(rows, '2026-12-20');
  assert.strictEqual(t.count, 3); assert.strictEqual(t.top.name, 'B'); assert.strictEqual(t.biggest.item, 'Y'); assert.strictEqual(t.latest.time, C.timeLabel(800));
  assert.strictEqual(t.previous.date, '2026-12-19'); assert.strictEqual(t.value, 210);
  const q = R.todayStats(rows, '2026-12-21'); assert.strictEqual(q.count, 0); assert.strictEqual(q.top, null); assert.strictEqual(q.previous.date, '2026-12-20');
});

test('item summaries', () => {
  const rows = mk([['A', 'Gem', 'Arena', '2026-12-01', 60], ['B', 'Gem', 'Cave', '2026-12-02', 60], ['B', 'Gem', 'Cave', '2026-12-03', 60], ['A', 'Ring', 'Arena', '2026-12-03', 60]], { Gem: 10 });
  const s = R.itemSummaries(rows);
  assert.strictEqual(s.Gem.count, 3); assert.strictEqual(s.Gem.value, 30); assert.strictEqual(s.Gem.first.player, 'A'); assert.strictEqual(s.Gem.last.date, '2026-12-03');
  assert.strictEqual(s.Gem.bestMap.name, 'Cave'); assert.strictEqual(s.Gem.topFinder.name, 'B'); assert.strictEqual(s.Gem.share, 0.75);
});

test('price history starts at the old price and keeps one entry per day', () => {
  const first = { Gem: '2026-12-01' };
  let h = R.recordPriceChanges({}, { Gem: 100 }, { Gem: 150 }, first, '2026-12-10');
  assert.deepStrictEqual(h.Gem, [['2026-12-01', 100], ['2026-12-10', 150]]);
  h = R.recordPriceChanges(h, { Gem: 150 }, { Gem: 175 }, first, '2026-12-10');            // same day: replaced
  assert.deepStrictEqual(h.Gem, [['2026-12-01', 100], ['2026-12-10', 175]]);
  h = R.recordPriceChanges(h, { Gem: 175 }, { Gem: 175, Ring: 9 }, first, '2026-12-12');   // unchanged items are left alone, new price starts a history
  assert.deepStrictEqual(h.Ring, [['2026-12-12', 9]]); assert.strictEqual(h.Gem.length, 2);
  assert.deepStrictEqual(R.priceSeries(h, 'Gem', 175, '2026-12-15'), [['2026-12-01', 100], ['2026-12-10', 175], ['2026-12-15', 175]]);
  assert.deepStrictEqual(R.priceSeries({}, 'Gem', 0, '2026-12-15'), []);
  assert.deepStrictEqual(R.priceSeries({}, 'Gem', 20, '2026-12-15'), [['2026-12-15', 20]]);
  h = R.recordPriceChanges(h, { Gem: 175 }, {}, first, '2026-12-20');                      // price removed: kept as 0, left out of the chart
  assert.deepStrictEqual(R.priceSeries(h, 'Gem', 0, '2026-12-21').map(p => p[1]), [100, 175]);
});

test('search ranks exact, prefix and word matches, and handles punctuation', () => {
  assert.ok(R.fuzzy('lyka', 'Lyka') > R.fuzzy('lyk', 'Lyka') );
  assert.ok(R.fuzzy('lyk', 'Lykaon') > R.fuzzy('aon', 'Lykaon'));
  assert.ok(R.fuzzy('bike qw7', 'Astral Bikecard - QW7') > 0);
  assert.ok(R.fuzzy('qw7', 'Astral Bikecard - QW7') > 0);
  assert.ok(R.fuzzy('mazels crystal', "Mazel's Mirage Crystal") > 0);
  assert.ok(R.fuzzy('mmc', "Mazel's Mirage Crystal") > 0);                                  // letters in order
  assert.strictEqual(R.fuzzy('zzz', 'Lyka'), 0);
  const e = [{ type: 'player', id: 'a', text: 'Lyka', weight: 5 }, { type: 'player', id: 'b', text: 'Lykaon', weight: 50 }, { type: 'item', id: 'c', text: 'Lykaon card', weight: 1 }];
  const out = R.search(e, 'lyka', 5);
  assert.deepStrictEqual(out.filter(x => x.e.type === 'player').map(x => x.e.id), ['a', 'b']);
  assert.strictEqual(R.search(e, 'lyka', 1).filter(x => x.e.type === 'player').length, 1);
  assert.strictEqual(R.fmtClock(3661000), '01:01:01'); assert.strictEqual(R.fmtClock(90061000), '1d 01:01:01');
});

test('when drops are found: hour of day in the visitor\'s own zone, date ignored', () => {
  const at = off => () => off * 60;                       // a fixed visitor zone, in minutes ahead of UTC
  const rows = mk(Array.from({ length: 20 }, (_, i) => ['A', 'X', 'M', '2026-12-1' + (i % 5), 16 * 60]));   // 16:00 UTC on different days
  const w = R.whenFound(rows, { offsetAt: at(8) });          // Philippines: 16:00 UTC is midnight the next day
  assert.strictEqual(w.hours[0], 20); assert.strictEqual(w.timed, 20); assert.strictEqual(w.skipped, 0);
  assert.ok(w.enough); assert.deepStrictEqual(w.peaks, [0]); assert.strictEqual(w.peakCount, 20); assert.strictEqual(w.share, 1);
  assert.strictEqual(R.whenFound(rows, { offsetAt: at(0) }).hours[16], 20);          // UTC visitor
  assert.strictEqual(R.whenFound(mk([['A', 'X', 'M', '2026-12-01', 23 * 60 + 30]]), { offsetAt: at(8), min: 1 }).hours[7], 1);   // 23:30 UTC is 07:30 next day
  assert.strictEqual(R.whenFound(mk([['A', 'X', 'M', '2026-12-01', 2 * 60]]), { offsetAt: at(-5), min: 1 }).hours[21], 1);        // behind UTC wraps to the evening before
  assert.strictEqual(R.whenFound(mk([['A', 'X', 'M', '2026-12-01', 0]]), { offsetAt: at(5.5), min: 1 }).hours[5], 1);             // half-hour zones: 05:30
});

test('when drops are found: saved drops that are not converted yet are read in the log zone', () => {
  const rows = mk([['A', 'X', 'M', '2026-12-01', 8 * 60]]);                       // 08:00 in a UTC+8 log is 00:00 UTC
  assert.strictEqual(R.whenFound(rows, { srcOffset: 8, offsetAt: () => 0, min: 1 }).hours[0], 1);
  assert.strictEqual(R.whenFound(rows, { srcOffset: 0, offsetAt: () => 0, min: 1 }).hours[8], 1);
  assert.strictEqual(R.whenFound(rows, { srcOffset: 8, offsetAt: () => 480, min: 1 }).hours[8], 1);   // viewed in the same zone as the log: unchanged
});

test('when drops are found: summer time is applied per drop, not per visitor', () => {
  const dst = ms => (ms >= Date.UTC(2026, 5, 1) && ms < Date.UTC(2026, 8, 1) ? 120 : 60);   // +2 in summer, +1 in winter
  const w = R.whenFound(mk([['A', 'X', 'M', '2026-07-01', 600], ['A', 'X', 'M', '2026-12-01', 600]]), { offsetAt: dst, min: 1 });
  assert.strictEqual(w.hours[12], 1); assert.strictEqual(w.hours[11], 1);
});

test('when drops are found: needs 20 timed drops, skips drops with no time, reports ties', () => {
  const some = n => Array.from({ length: n }, (_, i) => ['A', 'X', 'M', '2026-12-01', (i % 2 ? 600 : 660)]);
  const few = R.whenFound(mk(some(19)), { offsetAt: () => 0 });
  assert.strictEqual(few.enough, false); assert.deepStrictEqual(few.peaks, []); assert.strictEqual(few.timed, 19); assert.strictEqual(few.min, 20);
  const ok = R.whenFound(mk(some(20)), { offsetAt: () => 0 });
  assert.ok(ok.enough); assert.deepStrictEqual(ok.peaks, [10, 11]); assert.strictEqual(ok.peakCount, 10); assert.strictEqual(ok.share, 0.5);
  const rows = mk(some(20)).concat([{ player: 'B', tag: '', item: 'X', map: 'M', date: '2026-12-01', minutes: null, time: '', key: '' }, { player: 'B', tag: '', item: 'X', map: 'M', date: '2026-12-01', minutes: null, time: '', key: '' }]);
  const sk = R.whenFound(rows, { offsetAt: () => 0 });
  assert.strictEqual(sk.skipped, 2); assert.strictEqual(sk.timed, 20); assert.strictEqual(sk.total, 22);
  assert.strictEqual(R.whenFound(mk(some(19)).concat(rows.slice(-1)), { offsetAt: () => 0 }).enough, false);    // an untimed drop does not count toward 20
  assert.strictEqual(R.whenFound([], { offsetAt: () => 0 }).enough, false);
});

test('prices hidden: CSV exports drop the price columns, normal exports keep them', () => {
  const rows = mk([['A', 'Sword', 'M', '2026-12-01', 600], ['B', 'Ring', 'M', '2026-12-01', 660]], { Sword: 1234567, Ring: 7654321 });
  const full = C.dropsCsv(rows), hid = C.dropsCsv(rows, false);
  assert.ok(full.split('\n')[0].endsWith(',price')); assert.ok(full.includes('7654321'));
  assert.strictEqual(hid.split('\n')[0], 'n,date,time,player,guild_tag,item,map');
  assert.ok(!/1234567|7654321|price/.test(hid)); assert.strictEqual(hid.split('\n')[1].split(',').length, 7);
  const pl = C.groupPlayers(rows, 'value');
  assert.ok(C.playersCsv(pl).includes('est_value')); assert.ok(C.playersCsv(pl).includes('7654321'));
  const ph = C.playersCsv(pl, false);
  assert.strictEqual(ph.split('\n')[0], 'rank,player,guild_tag,drops'); assert.ok(!/est_value|1234567|7654321/.test(ph));
  assert.ok(ph.split('\n')[1].includes('"B"'));                        // still ranked by value: B (Ring) is first
});

test('prices hidden: Discord text has no values when priced is false', () => {
  const rows = mk([['A', 'Sword', 'M', '2026-12-01', 600], ['A', 'Ring', 'M', '2026-12-01', 660]], { Sword: 1234567, Ring: 7654321 });
  const pl = C.groupPlayers(rows, 'value')[0], prices = { Sword: 1234567, Ring: 7654321 };
  assert.ok(/7,654,321/.test(C.discordText(pl, { rank: 1, prices, currency: 'Alz', priced: true, scope: [] })));
  const t = C.discordText(pl, { rank: 1, prices, currency: 'Alz', priced: false, scope: [] });
  assert.ok(!/7,654,321|1,234,567|Alz|Value|Est\./.test(t)); assert.ok(/Drops:\*\* 2/.test(t));
});

test('config: the first-visitor price default is saved, off by default, and survives normalising', () => {
  assert.strictEqual(C.normConfig().hidePricesDefault, false);
  assert.strictEqual(C.normConfig({ hidePricesDefault: true }).hidePricesDefault, true);
  assert.strictEqual(C.normConfig({ hidePricesDefault: 'yes' }).hidePricesDefault, true);
  assert.strictEqual(C.normConfig(C.normConfig({ hidePricesDefault: true })).hidePricesDefault, true);
  assert.strictEqual(C.readBackup(C.backupJson({ config: C.normConfig({ hidePricesDefault: true }), prices: {}, drops: [] })).config.hidePricesDefault, true);
  assert.strictEqual(C.normConfig({ currency: 'Alz' }).hidePricesDefault, false);                // older saved settings keep prices shown
});
