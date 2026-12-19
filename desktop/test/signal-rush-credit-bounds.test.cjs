'use strict';
// Run: cd desktop && npm test
// Signal Rush credit bounds: wrong read -2 (max loss 2), correct read +1, correct read with a winning trade +2 (max win 2).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const html = read('games', 'signal-rush.html');

function loadWallet() {
  const m = new Map();
  const win = {
    localStorage: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) },
    addEventListener() {}, dispatchEvent() {},
    document: { readyState: 'complete', documentElement: { classList: { contains: () => false } }, addEventListener() {}, querySelector: () => null },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(read('assets', 'tsc-credits.js'), win);
  return win.TscCredits;
}

// Load the page's local simulate() (plus its helpers) for desktop or web.
function loadSimulate(desktop) {
  const a = html.indexOf('function averages(prices){');
  const b = html.indexOf('function renderStats(){');
  assert.ok(a > 0 && b > a, 'simulate block present');
  const ctx = { desktop, tpsl: desktop ? { tp: 25, sl: 50 } : { tp: 8, sl: 8 } };
  vm.createContext(ctx);
  vm.runInContext(html.slice(a, b) + '\nthis.__simulate = simulate;', ctx);
  return ctx.__simulate;
}

// Flat 100 setup; bar 38 pulls back to the EMA from the pick's side to trigger an entry,
// then price drifts in direction move (0 = stays flat, so the trade stays open).
function chart(trend, pick, move) {
  const bars = [];
  for (let i = 0; i < 90; i++) bars.push({ time: i * 300000, open: 100, high: 100.5, low: 99.5, close: 100 });
  bars[37] = pick === 1 ? { time: 37 * 300000, open: 100.5, high: 100.75, low: 99.9, close: 100.4 }
    : { time: 37 * 300000, open: 99.5, high: 100.1, low: 99.25, close: 99.6 };
  for (let i = 38; i < 90; i++) {
    const c = 100 + (i - 37) * 2 * move, o = 100 + (i - 38) * 2 * move;
    bars[i] = { time: i * 300000, open: o, high: Math.max(o, c) + 0.25, low: Math.min(o, c) - 0.25, close: c };
  }
  return { bars, trend, prices: bars.map(b => b.close * 4) };
}

test('wrong answer deducts 2 credits and never more than 2 in a round', () => {
  const w = loadWallet();
  w.earn(10);
  const r = w.settle({ stamp: 1, reward: 0, wrong: true });
  assert.equal(r.penalty, 2); assert.equal(w.get(), 8);
  assert.equal(w.get() - 10, -2);
  assert.equal(w.PENALTY, 2);
  // Even a bogus oversized reward on a wrong read is ignored.
  const r2 = w.settle({ stamp: 2, reward: 50, wrong: true });
  assert.equal(r2.reward, 0); assert.equal(r2.penalty, 2); assert.equal(w.get(), 6);
});

test('wrong answer penalty floors at 0 balance', () => {
  const w = loadWallet();
  w.earn(1);
  const r = w.settle({ stamp: 1, reward: 0, wrong: true });
  assert.equal(r.penalty, 1); assert.equal(w.get(), 0);
  const r2 = w.settle({ stamp: 2, reward: 0, wrong: true });
  assert.equal(r2.penalty, 0); assert.equal(w.get(), 0);
});

test('right answer with a winning trade awards +2 (base +1 plus +1 trade-win bonus), never more', () => {
  const w = loadWallet();
  const r = w.settle({ stamp: 1, reward: 2, wrong: false });
  assert.equal(r.reward, 2); assert.equal(r.penalty, 0); assert.equal(w.get(), 2);
  // Hard cap: an oversized reward is clamped to +2.
  const r2 = w.settle({ stamp: 2, reward: 9, wrong: false });
  assert.equal(r2.reward, 2); assert.equal(w.get(), 4);
});

test('right answer without a winning trade (Noise or non-winning trade) awards +1', () => {
  const w = loadWallet();
  const r = w.settle({ stamp: 1, reward: 1, wrong: false });
  assert.equal(r.reward, 1); assert.equal(w.get(), 1);
});

test('hard clamp keeps every round credit delta within [-2, +2]', () => {
  const w = loadWallet();
  w.earn(20);
  let stamp = 100;
  for (const reward of [-5, 0, 1, 2, 3, 100]) for (const wrong of [false, true]) {
    const before = w.get();
    w.settle({ stamp: stamp++, reward, wrong });
    const delta = w.get() - before;
    assert.ok(delta >= -2 && delta <= 2, 'delta ' + delta + ' out of bounds');
    if (wrong) assert.equal(delta, -2);
  }
});

test('desktop local simulate: +1 correct, +2 correct and TP hit, 0 for a wrong read even if its trade wins', () => {
  const sim = loadSimulate(true);
  const win = sim(chart(1, 1, 1), 1);
  assert.equal(win.outcome, 'win'); assert.equal(win.reward, 2);
  const flat = sim(chart(1, 1, 0), 1);
  assert.notEqual(flat.outcome, 'win'); assert.equal(flat.reward, 1);
  assert.equal(sim(chart(0, 0, 0), 0).reward, 1);
  // Wrong short on an uptrend whose short trade hits TP: no reward.
  const wrong = sim(chart(1, -1, -1), -1);
  assert.equal(wrong.outcome, 'win'); assert.equal(wrong.reward, 0);
  assert.equal(sim(chart(0, 0, 0), 1).reward, 0);
});

test('web practice simulate keeps its original reward rule', () => {
  const sim = loadSimulate(false);
  assert.match(html, /reward:desktop&&pick!==trend\?0:Number\(pick===trend\)\+Number\(outcome==='win'\)/);
  assert.equal(sim(chart(0, 0, 0), 0).reward, 1);
  const wrong = sim(chart(1, -1, -1), -1);
  assert.equal(wrong.outcome, 'win'); assert.equal(wrong.reward, 1);
});

test('rules text and SQL migration use the 2-credit bounds', () => {
  assert.match(html, /a wrong read loses 2 credits \(or whatever is left, down to 0\)/);
  assert.doesNotMatch(html, /wrong read loses 5 credits/);
  const sql = read('supabase', 'migrations', '0021_signal_rush_credit_bounds.sql');
  assert.equal((sql.match(/penalty := least\(2, greatest\(balance, 0\)\);/g) || []).length, 2);
  assert.equal((sql.match(/case when p_pick = trend then least\(2, 1 \+ \(outcome = 'win'\)::int\) else 0 end/g) || []).length, 2);
  assert.doesNotMatch(sql, /least\(5, greatest\(balance, 0\)\)/);
  assert.match(sql, /function public\.signal_rush_csv_v3\(/);
  assert.match(sql, /function public\.signal_rush_csv_v2\(/);
  assert.doesNotMatch(sql, /function public\.signal_rush_csv\(/);
});
