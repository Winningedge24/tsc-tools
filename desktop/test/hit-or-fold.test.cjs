'use strict';
// Run: cd desktop && npm test   (also: node --test desktop/test/hit-or-fold.test.cjs)
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..', '..');
// Always normalize Windows CRLF so multi-line checks behave the same on every OS.
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const E = require(path.join(root, 'games', 'hit-or-fold-engine.js'));

// Build a 72-bar hand from a list of closes; wicks are small unless overridden.
function barsFrom(closes, wick = 0.5) {
  return closes.map((c, i) => { const o = i ? closes[i - 1] : c; return { time: 1767623400000 + i * 300000, open: o, high: Math.max(o, c) + wick, low: Math.min(o, c) - wick, close: c, volume: 1 }; });
}
function ramp(n, from, step) { return Array.from({ length: n }, (_, i) => from + step * (i + 1)); }
// setup 24 flat-ish bars ending at 100, then legs defined by the caller.
function handWith(future, side, wager, mode) {
  const setup = Array.from({ length: 24 }, (_, i) => 100 + (i % 2 ? 0.5 : -0.5));
  const closes = setup.concat(future);
  while (closes.length < 72) closes.push(closes[closes.length - 1]);
  const h = E.newHand('t', barsFrom(closes), mode || 'live');
  h.wager = wager; h.practice = wager === 0;
  E.enter(h, side);
  return h;
}
const flat = v => Array(12).fill(v);

test('9 EMA uses alpha 0.2 and matches a manual calculation', () => {
  const line = E.ema([10, 12, 11, 13], 9);
  assert.equal(line[0], 10);
  assert.ok(Math.abs(line[1] - (12 * 0.2 + 10 * 0.8)) < 1e-12);
  assert.ok(Math.abs(line[2] - (11 * 0.2 + line[1] * 0.8)) < 1e-12);
});

test('key points mark swing highs/lows with HH/HL labels and support/resistance', () => {
  const closes = [100, 102, 104, 106, 104, 102, 103, 105, 108, 110, 108, 106, 107, 109, 112, 114, 112, 110, 109, 111, 113, 112, 111, 110];
  const kp = E.keyPoints(barsFrom(closes));
  assert.ok(kp.marks.some(m => m.above), 'has swing highs');
  assert.ok(kp.marks.some(m => !m.above), 'has swing lows');
  assert.ok(kp.marks.every(m => typeof m.label === 'string' && m.label));
  assert.ok(kp.levels.some(l => l.kind === 'resistance'));
  assert.ok(kp.levels.some(l => l.kind === 'support'));
  assert.ok(Array.isArray(kp.emaTouches));
});

test('windows only use consecutive bars and need 72 bars', () => {
  const bars = barsFrom(ramp(100, 100, 1));
  assert.equal(E.windows(bars).pool.length, 100 - 72 + 1);
  assert.equal(E.windows(bars.slice(0, 71)).pool.length, 0);
});

test('no-wager practice: +1 credit on fold or after hits, never a penalty', () => {
  let h = handWith(flat(95), 1, 0);
  E.afterReveal(h); assert.equal(h.phase, 'decide');
  E.fold(h); assert.equal(h.net, 1); assert.equal(h.returned, 1);
  h = handWith(flat(95), 1, 0);
  E.afterReveal(h); E.hit(h); E.afterReveal(h); assert.equal(h.phase, 'decide');
  E.fold(h); assert.equal(h.net, 1); assert.equal(h.outcome, 'practice');
});

test('red Fold cuts the loss in half (-2.5 on 5) and returns half the wager', () => {
  const h = handWith(flat(96), 1, 5);
  E.afterReveal(h); assert.equal(E.color(h), 'red');
  assert.match(E.describe(h).fold, /−2\.5/);
  E.fold(h);
  assert.equal(h.outcome, 'cut'); assert.equal(h.net, -2.5); assert.equal(h.returned, 2.5); assert.equal(h.earlyCut, true);
});

test('red Hit that stays red is a full bust (-5 on 5)', () => {
  const h = handWith(flat(96).concat(flat(94)), 1, 5);
  E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.equal(h.outcome, 'bust'); assert.equal(h.net, -5); assert.equal(h.returned, 0);
});

test('red Hit that recovers green pays the 2x base win (wager 5 -> capped +5, auto max)', () => {
  let h = handWith(flat(96).concat(flat(104)), 1, 5);
  E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.equal(h.greenLegs, 1);
  assert.equal(h.outcome, 'max'); assert.equal(h.net, 5); assert.equal(h.returned, 10);
  h = handWith(flat(96).concat(flat(104)), 1, 1);
  E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.equal(h.phase, 'decide');
  E.fold(h); assert.equal(h.net, 2); assert.equal(h.returned, 3);
});

test('green Fold locks 2x wager (wager 2 -> +4)', () => {
  const h = handWith(flat(104), 1, 2);
  E.afterReveal(h); assert.equal(E.color(h), 'green');
  E.fold(h); assert.equal(h.outcome, 'win'); assert.equal(h.net, 4); assert.equal(h.returned, 6);
});

test('green Hit doubles profit up to the +5 cap, then auto max win (wager 5 is capped on leg 1)', () => {
  let h = handWith(ramp(48, 100, 1), 1, 5);
  E.afterReveal(h); assert.equal(h.greenLegs, 1);
  assert.equal(h.outcome, 'max'); assert.equal(h.net, 5); assert.equal(h.returned, 10);
  h = handWith(ramp(48, 100, 1), 1, 1);
  E.afterReveal(h); assert.equal(E.profitFor(h), 2);
  E.hit(h); assert.equal(h.beStop, true); E.afterReveal(h);
  assert.equal(h.phase, 'decide'); assert.equal(E.profitFor(h), 4);
  E.hit(h); E.afterReveal(h);
  assert.equal(h.outcome, 'max'); assert.equal(h.net, 5); assert.equal(h.returned, 6);
});

test('green Hit that reverses through entry is stopped at breakeven (0 net, wager back)', () => {
  const h = handWith(flat(104).concat(flat(99)), 1, 1);
  E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.equal(h.outcome, 'breakeven'); assert.equal(h.net, 0); assert.equal(h.returned, 1);
});

test('short side mirrors long: green when price falls', () => {
  const h = handWith(flat(95), -1, 4);
  E.afterReveal(h); assert.equal(E.color(h), 'green');
  assert.equal(h.outcome, 'max'); assert.equal(h.net, 5); // 4 x 2 = 8 -> capped +5
});

test('odd wagers keep exact halves on red Fold (wager 3 -> -1.5); green wager 3 hits the +5 cap', () => {
  let h = handWith(flat(96), 1, 3); E.afterReveal(h); E.fold(h); assert.equal(h.net, -1.5);
  h = handWith(flat(104), 1, 3); E.afterReveal(h); assert.equal(h.outcome, 'max'); assert.equal(h.net, 5);
});

test('wager validation: 0..5 live, capped by balance', () => {
  const h = E.newHand('v', barsFrom(ramp(72, 100, 0.1)), 'live');
  assert.throws(() => E.placeWager(h, 6, 100));
  assert.throws(() => E.placeWager(h, 3, 2));
  assert.equal(E.placeWager(h, 0, 0).practice, true);
});

// ---------- Beginner Charts ----------
test('Beginner Charts: deterministic textbook scenarios with 72 bars each', () => {
  assert.ok(E.SCENARIO_KEYS.length >= 5);
  for (const k of E.SCENARIO_KEYS) {
    const a = E.beginnerScenario(k, 7), b = E.beginnerScenario(k, 7);
    assert.equal(a.bars.length, 72, k);
    assert.deepEqual(a.bars, b.bars, k + ' deterministic');
    for (const bar of a.bars) assert.ok(bar.high >= Math.max(bar.open, bar.close) && bar.low <= Math.min(bar.open, bar.close), k + ' valid OHLC');
  }
});

test('Beginner Charts: each archetype shows its textbook follow-through', () => {
  const move = (k, idx) => { const s = E.beginnerScenario(k, 3); return s.bars[idx].close - s.bars[23].close; };
  assert.ok(move('pullback_long', 35) > 0);
  assert.ok(move('bounce_short', 35) < 0);
  assert.ok(move('extended_up', 35) < 0, 'chasing an extended up leg snaps back');
  assert.ok(move('extended_down', 35) > 0);
  assert.ok(move('resistance_reject', 35) < 0);
  assert.ok(move('support_bounce', 35) > 0);
});

function beginnerHand(key, side, wager, seed = 3) {
  const s = E.beginnerScenario(key, seed);
  const h = E.newHand('b', s.bars, 'beginner', key);
  E.placeWager(h, wager, 100);
  E.enter(h, side);
  return h;
}

test('Beginner: wager is capped at 1 credit', () => {
  const h = E.newHand('b', E.beginnerScenario('chop', 1).bars, 'beginner', 'chop');
  assert.throws(() => E.placeWager(h, 2, 100));
  assert.equal(E.placeWager(h, 1, 100).wager, 1);
});

test('Beginner: no wager earns +0.25 per completed hand, no penalty', () => {
  const h = beginnerHand('extended_up', 1, 0);
  E.afterReveal(h); E.fold(h);
  assert.equal(h.outcome, 'practice'); assert.equal(h.net, 0.25); assert.equal(h.returned, 0.25);
});

test('Beginner: base win +2 on a 1-credit wager (2x)', () => {
  const h = beginnerHand('pullback_long', 1, 1);
  E.afterReveal(h); assert.equal(E.color(h), 'green');
  E.fold(h); assert.equal(h.net, 2); assert.equal(h.returned, 3);
});

test('Beginner: green Hit doubles +2 -> +4, then +5 cap', () => {
  const h = beginnerHand('pullback_long', 1, 1);
  E.afterReveal(h); assert.equal(E.profitFor(h), 2);
  E.hit(h); E.afterReveal(h);
  assert.equal(h.phase, 'decide'); assert.equal(E.profitFor(h), 4);
  E.hit(h); E.afterReveal(h); // 8 -> capped +5, auto max win
  assert.equal(h.outcome, 'max'); assert.equal(h.net, 5);
});

test('Beginner: red Fold = -0.5, red Hit bust = -1.0', () => {
  let h = beginnerHand('extended_up', 1, 1);
  E.afterReveal(h); assert.equal(E.color(h), 'red');
  E.fold(h); assert.equal(h.outcome, 'cut'); assert.equal(h.net, -0.5); assert.equal(h.returned, 0.5);
  h = beginnerHand('extended_up', 1, 1);
  E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.equal(h.outcome, 'bust'); assert.equal(h.net, -1); assert.equal(h.returned, 0);
});

test('Beginner: green Hit reversal stops at breakeven', () => {
  const s = E.beginnerScenario('pullback_long', 3);
  const bars = s.bars.map(b => ({ ...b }));
  for (let i = 36; i < 48; i++) { bars[i].low = Math.min(bars[i].low, bars[23].close - 1); }
  const h = E.newHand('b', bars, 'beginner', 'pullback_long');
  E.placeWager(h, 1, 10); E.enter(h, 1); E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.equal(h.outcome, 'breakeven'); assert.equal(h.net, 0); assert.equal(h.returned, 1);
});

// ---------- fractional credits ----------
test('quarter-chip ledger keeps 0.25/0.5 precision on an integer wallet', () => {
  let wallet = 10, q = 0;
  const apply = amt => { const r = E.splitQuarters(amt, q); wallet += r.whole; q = r.quarters; return wallet + q / 4; };
  assert.equal(apply(0.25), 10.25);
  assert.equal(apply(0.25), 10.5);
  assert.equal(apply(0.25), 10.75);
  assert.equal(apply(0.25), 11); assert.equal(q, 0);
  // escrow 5, red fold returns 2.5
  assert.equal(apply(-5), 6);
  assert.equal(apply(2.5), 8.5); assert.equal(Number.isInteger(wallet), true);
  // escrow 1 with only quarters? balance 8.5, escrow fine
  assert.equal(apply(-1), 7.5);
  // escrow that dips into saved quarters borrows one credit and keeps the rest
  q = 1; wallet = 0; // 0.25 available
  const r = E.splitQuarters(-1, q); assert.equal(r.whole, -1); assert.equal(r.quarters, 1);
  for (const amt of [0.25, 0.5, 0.75, -0.25, -0.5, 2.5, 7.5, -5, 12.5]) {
    for (let qq = 0; qq < 4; qq++) {
      const s = E.splitQuarters(amt, qq);
      assert.ok(Number.isInteger(s.whole)); assert.ok(s.quarters >= 0 && s.quarters <= 3);
      assert.equal(s.whole + s.quarters / 4, qq / 4 + amt);
    }
  }
});

test('shared credits really are integers (tsc-credits.js floors balances)', () => {
  const src = read('assets', 'tsc-credits.js');
  assert.match(src, /function int\(n\) \{ n = Math\.floor\(Number\(n\)\)/);
  assert.match(read('supabase', 'signal-rush.sql'), /credits int/);
  const mig = read('supabase', 'migrations', '0012_hit_or_fold_credits.sql');
  assert.match(mig, /p_delta int/);
});

function loadWallet() {
  const m = new Map();
  const win = { localStorage: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) },
    addEventListener() {}, dispatchEvent() {}, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    document: { readyState: 'complete', documentElement: { classList: { contains: () => false } }, addEventListener() {}, querySelector: () => null } };
  win.window = win; vm.createContext(win);
  vm.runInContext(read('assets', 'tsc-credits.js'), win);
  return win.TscCredits;
}

test('credits persistence: whole deltas go through the shared wallet idempotently', () => {
  const w = loadWallet();
  w.earn(10);
  let q = 0;
  const apply = (amt, id) => { const s = E.splitQuarters(amt, q); if (s.whole) w.applyDelta({ id: 'hof:' + id, delta: s.whole, reason: 'hit-or-fold' }); q = s.quarters; return w.get() + q / 4; };
  assert.equal(apply(-5, 'h1:escrow'), 5);
  assert.equal(apply(-5, 'h1:escrow'), 5, 'repeat escrow ignored');
  assert.equal(apply(2.5, 'h1:settle'), 7.5);
  assert.equal(apply(0.25, 'b1:settle'), 7.75);
  assert.equal(apply(0.25, 'b2:settle'), 8);
  assert.equal(w.get(), 8);
});

// ---------- Trade Debrief ----------
function settled(closesFuture, side, wager, setupCloses, outcomeFn) {
  const closes = setupCloses.concat(closesFuture);
  while (closes.length < 72) closes.push(closes[closes.length - 1]);
  const h = E.newHand('d', barsFrom(closes), 'live');
  h.wager = wager; h.practice = wager === 0;
  E.enter(h, side); E.afterReveal(h);
  outcomeFn(h);
  return h;
}
const keys = h => E.debrief(h).map(d => d.key);

test('debrief flags a trend / 9 EMA mismatch', () => {
  const setup = ramp(24, 120, -1); // steady decline, falling EMA, close below it
  const h = settled(flat(setup[23] - 3), 1, 5, setup, x => E.fold(x));
  assert.ok(keys(h).includes('trend'), JSON.stringify(E.debrief(h)));
  assert.match(E.debrief(h).find(d => d.key === 'trend').text, /below a falling 9 EMA/);
});

test('debrief flags an extended impulse entry', () => {
  const setup = ramp(16, 100, 0.3).concat(ramp(8, 105, 6));
  const h = settled(flat(setup[23] - 5), 1, 5, setup, x => E.fold(x));
  assert.ok(keys(h).includes('extended'), JSON.stringify(E.debrief(h)));
});

test('debrief flags choppy / noisy ranges', () => {
  const setup = Array.from({ length: 24 }, (_, i) => 100 + (i % 2 ? 3 : -3));
  const h = settled(flat(96), 1, 5, setup, x => E.fold(x));
  assert.ok(keys(h).includes('chop'), JSON.stringify(E.debrief(h)));
});

test('debrief flags longing right under resistance', () => {
  const s = E.beginnerScenario('resistance_reject', 3);
  const h = E.newHand('d', s.bars, 'live');
  h.wager = 5; E.enter(h, 1); E.afterReveal(h);
  if (h.phase === 'decide') E.fold(h);
  assert.ok(keys(h).includes('level'), JSON.stringify(E.debrief(h)));
});

test('debrief gives Fold/Hit discipline feedback', () => {
  let h = handWith(flat(96), 1, 5); E.afterReveal(h); E.fold(h);
  assert.match(E.debrief(h).find(d => d.key === 'discipline').text, /Disciplined cut/);
  h = handWith(flat(96).concat(flat(94)), 1, 5); E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.match(E.debrief(h).find(d => d.key === 'discipline').text, /cost the full 5-credit wager/);
  h = handWith(flat(104).concat(flat(99)), 1, 1); E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.match(E.debrief(h).find(d => d.key === 'discipline').text, /breakeven stop protected/);
  h = handWith(ramp(12, 100, 1), 1, 1); E.afterReveal(h); E.fold(h);
  assert.match(E.debrief(h).find(d => d.key === 'win').text, /Clean win/);
  for (const x of [h]) assert.ok(E.debrief(x).length <= 3);
});

test('Beginner debrief leads with the scenario lesson', () => {
  const h = beginnerHand('chop', 1, 0);
  E.afterReveal(h); E.fold(h);
  const d = E.debrief(h);
  assert.equal(d[0].key, 'scenario'); assert.match(d[0].text, /Choppy/); assert.ok(d.length <= 3);
});

test('UI: Hit or Fold page, engine, mode toggle, dark styling, Games card', () => {
  const html = read('games', 'hit-or-fold.html');
  assert.match(html, /hit-or-fold-engine\.js/);
  assert.match(html, /history\.js/);
  assert.match(html, /backtest\/store\.js/);
  assert.match(html, /Live Tape \(CSV\)/);
  assert.match(html, /Beginner Charts/);
  assert.match(html, /TRADE DEBRIEF/);
  assert.match(html, /splitQuarters/);
  assert.match(html, /hit_or_fold_credit_delta/);
  assert.doesNotMatch(html, /background:\s*(#fff\b|#ffffff\b|white\b)/i);
  assert.match(read('games', 'index.html'), /href="hit-or-fold\.html"/);
});

// ---------- Timeframe continuity, shared scale, Skip · Noise ----------
test('live windows reject session/overnight gaps anywhere across Card 1, Card 2 and the reveal cards', () => {
  const bars = barsFrom(ramp(200, 100, 0.5));
  const clean = E.windows(bars);
  assert.ok(clean.pool.length > 0);
  for (const start of clean.pool) assert.ok(E.validHandWindow(bars.slice(start, start + 72), clean.step));
  // inject a 60-minute overnight gap at index 100
  const gapped = bars.map((b, i) => ({ ...b, time: b.time + (i >= 100 ? 3600000 : 0) }));
  const w = E.windows(gapped);
  for (const start of w.pool) {
    const win = gapped.slice(start, start + 72);
    assert.ok(!(start < 100 && start + 72 > 100), 'window spanning the gap must be rejected');
    assert.ok(E.validHandWindow(win, w.step));
  }
  assert.equal(E.contiguous(gapped, 300000, 95, 105), false);
  assert.equal(E.contiguous(gapped, 300000, 101, 150), true);
});

test('every Beginner scenario is one continuous 5m timeframe across all cards', () => {
  for (const k of E.SCENARIO_KEYS) {
    const s = E.beginnerScenario(k, 5);
    assert.ok(E.validHandWindow(s.bars, 300000), k);
    for (let c = 0; c < 6; c++) assert.equal(s.bars.slice(c * 12, c * 12 + 12).length, 12);
  }
});

test('card badges show the exact timeframe and contiguous ranges', () => {
  const bars = barsFrom(ramp(72, 100, 0.5));
  const b1 = E.cardBadge(bars, 0, 12, 300000), b2 = E.cardBadge(bars, 12, 24, 300000), b3 = E.cardBadge(bars, 24, 36, 300000);
  assert.match(b1, /^5m · \d\d:\d\d–\d\d:\d\d UTC$/);
  const end = s => s.split('–')[1].replace(' UTC',''), start = s => s.split('–')[0].split(' · ')[1];
  assert.equal(end(b1), start(b2));
  assert.equal(end(b2), start(b3));
});

test('shared Y-axis scale covers Card 1 + Card 2 (and revealed cards) together', () => {
  const s = E.beginnerScenario('pullback_long', 3);
  const setup = E.sharedScale(s.bars, 0);
  const all = s.bars.slice(0, 24);
  assert.ok(setup.lo <= Math.min(...all.map(b => b.low)) && setup.hi >= Math.max(...all.map(b => b.high)));
  const c1 = s.bars.slice(0, 12), c2 = s.bars.slice(12, 24);
  // both cards map a price to the same relative height because they use the same lo/hi
  const rel = v => (setup.hi - v) / (setup.hi - setup.lo);
  assert.ok(rel(c1[11].close) >= 0 && rel(c2[0].open) <= 1);
  const revealed = E.sharedScale(s.bars, 12, [s.bars[23].close]);
  const withReveal = s.bars.slice(0, 36);
  assert.ok(revealed.lo <= Math.min(...withReveal.map(b => b.low)) && revealed.hi >= Math.max(...withReveal.map(b => b.high)));
  const html = read('games', 'hit-or-fold.html');
  assert.match(html, /function sharedNow\(\)\{return E\.sharedScale/);
  assert.doesNotMatch(html, /const lo=Math\.min\(\.\.\.bars\.map\(b=>b\.low\)\)/);
  assert.match(html, /LEFT_GUTTER=66/);
});

test('Skip · Noise: zero credit delta, smart-skip detection on chop/extended, neutral on clean setups', () => {
  const chop = E.skipResult({ bars: E.beginnerScenario('chop', 3).bars });
  assert.equal(chop.delta, 0); assert.equal(chop.smart, true); assert.match(chop.message, /Good pass — choppy noise/);
  const ext = E.skipResult({ bars: E.beginnerScenario('extended_up', 3).bars });
  assert.equal(ext.delta, 0); assert.equal(ext.smart, true);
  const clean = E.skipResult({ bars: E.beginnerScenario('pullback_long', 3).bars });
  assert.equal(clean.delta, 0); assert.equal(clean.smart, false); assert.equal(clean.message, 'Passed — dealing a fresh hand.');
  const html = read('games', 'hit-or-fold.html');
  assert.match(html, /id="hof-skipnoise"/);
  assert.match(html, /SKIP · NOISE/);
  assert.match(html, /k==='x'\|\|k==='p'/);
  const skipFn = html.slice(html.indexOf('function skipNoise(){'), html.indexOf("el('skipnoise').onclick"));
  assert.doesNotMatch(skipFn, /applyHalf/);
  assert.match(skipFn, /deal\(\)/);
});

// ---------- 2x payout, doubling Hits, +5 max profit cap ----------
test('2x base win and doubling per green Hit, capped at +5, for wagers 1..5', () => {
  const expect = { 1: [2, 4, 5], 2: [4, 5, 5], 3: [5, 5, 5], 4: [5, 5, 5], 5: [5, 5, 5] };
  for (const w of [1, 2, 3, 4, 5]) {
    for (let k = 1; k <= 3; k++) {
      const h = handWith(ramp(48, 100, 1), 1, w);
      E.afterReveal(h);
      for (let leg = 2; leg <= k && !h.settled; leg++) { E.hit(h); E.afterReveal(h); }
      const want = expect[w][k - 1];
      if (!h.settled) E.fold(h);
      assert.equal(h.net, want, `wager ${w} green legs ${k}`);
      assert.equal(h.returned, w + want);
      assert.ok(h.net <= 5);
    }
  }
});

test('wagers 3, 4, 5 auto-settle at the +5 cap on the first green card', () => {
  for (const w of [3, 4, 5]) {
    const h = handWith(flat(104), 1, w);
    E.afterReveal(h);
    assert.equal(h.outcome, 'max', 'wager ' + w); assert.equal(h.net, 5);
  }
  for (const w of [1, 2]) {
    const h = handWith(flat(104), 1, w);
    E.afterReveal(h);
    assert.equal(h.phase, 'decide', 'wager ' + w);
  }
});

test('free wager (0) keeps +1 per hand with no penalty under the 2x rules', () => {
  let h = handWith(flat(104), 1, 0); E.afterReveal(h); E.fold(h); assert.equal(h.net, 1);
  h = handWith(flat(96), 1, 0); E.afterReveal(h); E.fold(h); assert.equal(h.net, 1);
});

test('loss rules unchanged: red Fold halves, red Hit bust, green Hit reversal = breakeven', () => {
  for (const w of [1, 2, 3, 4, 5]) {
    let h = handWith(flat(96), 1, w); E.afterReveal(h); E.fold(h); assert.equal(h.net, -w / 2);
    h = handWith(flat(96).concat(flat(94)), 1, w); E.afterReveal(h); E.hit(h); E.afterReveal(h); assert.equal(h.net, -w);
  }
  const h = handWith(flat(104).concat(flat(99)), 1, 1);
  E.afterReveal(h); E.hit(h); E.afterReveal(h);
  assert.equal(h.outcome, 'breakeven'); assert.equal(h.net, 0); assert.equal(h.returned, 1);
});

test('no UI or engine copy still mentions 0.5x wins or +7.5', () => {
  const html = read('games', 'hit-or-fold.html'), eng = read('games', 'hit-or-fold-engine.js');
  assert.match(html, /WIN PAYS 2× · HITS DOUBLE · MAX \+5 CAP · FOLD HALVES LOSS/);
  assert.doesNotMatch(html, /0\.5×|\+7\.5|\+1\.5×/);
  assert.doesNotMatch(eng, /PROFIT_CAP_X|capX/);
});
