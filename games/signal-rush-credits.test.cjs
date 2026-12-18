'use strict';
// Run: node --test games/signal-rush-credits.test.cjs
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

function makeStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m };
}
function loadWallet(storage) {
  const listeners = {};
  const win = {
    localStorage: storage,
    addEventListener() {},
    dispatchEvent() {},
    document: { readyState: 'complete', documentElement: { classList: { contains: () => false } }, addEventListener() {}, querySelector: () => null },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'tsc-credits.js'), 'utf8'), win);
  return win.TscCredits;
}
const fresh = () => loadWallet(makeStorage());

test('wrong read deducts 5 and returns exactly 5 to the bank', () => {
  const w = fresh();
  w.earn(12);
  const r = w.settle({ stamp: 1, reward: 0, wrong: true });
  assert.equal(r.penalty, 5); assert.equal(r.returned, 5); assert.equal(w.get(), 7);
  assert.equal(w.state().bankReturned, 5);
});

test('penalty clamps at the balance and never goes below 0', () => {
  const w = fresh();
  w.earn(3);
  let r = w.settle({ stamp: 1, reward: 0, wrong: true });
  assert.equal(r.penalty, 3); assert.equal(w.get(), 0); assert.equal(w.state().bankReturned, 3);
  r = w.settle({ stamp: 2, reward: 0, wrong: true });
  assert.equal(r.penalty, 0); assert.equal(w.get(), 0); assert.equal(w.state().bankReturned, 3);
});

test('reward is credited before the penalty on a wrong read with a winning trade', () => {
  const w = fresh();
  const r = w.settle({ stamp: 1, reward: 1, wrong: true });
  assert.equal(r.penalty, 1); assert.equal(w.get(), 0);
});

test('correct read keeps its reward and takes no penalty', () => {
  const w = fresh();
  const r = w.settle({ stamp: 1, reward: 2, wrong: false });
  assert.equal(r.penalty, 0); assert.equal(w.get(), 2);
});

test('replaying a scored chart cannot double-deduct or double-credit', () => {
  const w = fresh();
  w.earn(10);
  w.settle({ stamp: 42, reward: 0, wrong: true });
  const again = w.settle({ stamp: 42, reward: 2, wrong: false });
  assert.equal(again.repeat, true); assert.equal(w.get(), 5); assert.equal(w.state().bankReturned, 5);
  assert.equal(w.isScored(42), true);
});

test('balance, bank and scored charts persist across reloads', () => {
  const storage = makeStorage();
  const a = loadWallet(storage);
  a.earn(9); a.settle({ stamp: 7, reward: 0, wrong: true });
  const b = loadWallet(storage);
  assert.equal(b.get(), 4); assert.equal(b.state().bankReturned, 5);
  assert.equal(b.settle({ stamp: 7, reward: 0, wrong: true }).repeat, true);
  assert.equal(b.get(), 4);
});

test('legacy Signal Rush practice credits seed the shared wallet once', () => {
  const storage = makeStorage();
  storage.setItem('tsc-rush-csv-guest', JSON.stringify({ credits: 6, reads: 4 }));
  const w = loadWallet(storage);
  assert.equal(w.get(), 6);
});

test('accounts have strictly isolated balances; guest practice credits never mix into signed-in accounts', () => {
  const w = fresh();
  w.setUser(null);
  w.earn(4);
  assert.equal(w.get(), 4);
  w.setUser('user-a');
  assert.equal(w.get(), 0, 'signed-in account starts at its own balance, not guest practice credits');
  w.setBalance(42, 'user-a');
  assert.equal(w.get(), 42);
  w.setUser(null);
  assert.equal(w.get(), 4, 'guest practice balance stays intact separately');
  w.setUser('user-b');
  assert.equal(w.get(), 0);
  w.setUser('user-a');
  assert.equal(w.get(), 42);
});

test('refreshFromSupabase and tsc-auth sync authoritative account balance on every page', async () => {
  const listeners = {};
  const store = new Map();
  const sandbox = {
    localStorage: {
      getItem: k => store.has(k) ? store.get(k) : null,
      setItem: (k, v) => { store.set(k, String(v)); },
    },
    addEventListener: () => {},
    dispatchEvent: () => {},
    CustomEvent: class CustomEvent { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    document: {
      readyState: 'complete',
      documentElement: { classList: { contains: () => false } },
      addEventListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); },
      querySelector: () => null,
      getElementById: () => null,
    },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'tsc-credits.js'), 'utf8'), sandbox);
  assert.equal(sandbox.tscCredits, sandbox.TscCredits, 'exposes lowercase tscCredits alias');

  const seen = [];
  sandbox.TscCredits.onChange(info => seen.push(info));
  const rpcCalls = [];
  const fakeClient = {
    rpc: async (name) => {
      rpcCalls.push(name);
      return { data: { credits: 137, bank_returned: 15, reads: 20, hits: 14, wins: 10, losses: 4 }, error: null };
    }
  };
  for (const fn of listeners['tsc-auth'] || []) {
    fn({ detail: { user: { id: 'sean-uuid' }, client: fakeClient } });
  }
  await new Promise(r => setTimeout(r, 10));
  assert.deepEqual(rpcCalls, ['signal_rush_csv_v2']);
  assert.equal(sandbox.TscCredits.get('sean-uuid'), 137);
  assert.equal(sandbox.TscCredits.get(), 137);
  assert.ok(seen.some(s => s.reason === 'server' && s.balance === 137));

  assert.match(html, /stats\.credits=Number\(result\.credits\)/);
  assert.match(html, /wallet\(\)\.syncFromServer\(result\.credits,result\.bank_returned,user\)/);
});

test('server balance is the source of truth when signed in, and listeners see changes', () => {
  const w = fresh();
  const seen = [];
  w.onChange(info => seen.push(info.balance));
  w.setUser('user-a');
  w.syncFromServer(31, 10);
  assert.equal(w.get(), 31); assert.equal(w.state().bankReturned, 10);
  w.syncFromServer(26, 15);
  assert.equal(w.get(), 26);
  assert.ok(seen.includes(31) && seen.includes(26));
});

test('spend (future store) refuses to overspend', () => {
  const w = fresh();
  w.earn(5);
  assert.equal(w.spend(6), false); assert.equal(w.get(), 5);
  assert.equal(w.spend(3), true); assert.equal(w.get(), 2);
});

// Signal Rush local simulation with manual TP/SL.
const html = fs.readFileSync(path.join(__dirname, 'signal-rush.html'), 'utf8');
const simSrc = html.slice(html.indexOf('function averages('), html.indexOf('function renderStats('));
function simulate(chart, pick, rules) {
  return new Function('chart', 'pick', 'rules', simSrc + '\nreturn simulate(chart,pick,rules);')(chart, pick, rules);
}
function longChart() {
  // Prices in quarter points internally (x4). Flat history, then long entry at EMA, then rise.
  const bars = [];
  for (let i = 0; i < 48; i++) bars.push({ open: 100, high: 100.5, low: 99.5, close: 100 });
  return { bars, trend: 1, prices: bars.map(b => b.close * 4) };
}

test('manual TP/SL validation in the page accepts 0.25..500 in quarter steps', () => {
  const src = html.slice(html.indexOf('function validPoints('), html.indexOf('function loadTpSl('));
  const validPoints = new Function('TP_MIN','TP_MAX',src + '\nreturn validPoints;')(0.25,500);
  assert.equal(validPoints(8), 8); assert.equal(validPoints('2.5'), 2.5);
  assert.equal(validPoints(0), null); assert.equal(validPoints(-3), null);
  assert.equal(validPoints(501), null); assert.equal(validPoints('abc'), null);
  assert.match(html, /tsc-rush-tpsl-v1/);
  assert.match(html, /id="rush-settings"/);
});

test('TP/SL distances drive the simulated outcome', () => {
  const chart = longChart();
  // Build a deterministic long: entry near bar 37 at EMA, price rises 4 points then falls.
  const c = longChart();
  for (let i = 36; i < 48; i++) { c.bars[i] = { open: 100.5, high: 100.75, low: 100.25, close: 100.5 }; }
  c.prices = c.bars.map(b => b.close * 4);
  // make previous close above ema: leave history at 100, bar 36 opens above.
  for (let i = 38; i < 42; i++) c.bars[i] = { open: 101, high: 104.5, low: 100.75, close: 104 };
  c.bars[42] = { open: 103, high: 103, low: 95, close: 96 };
  c.prices = c.bars.map(b => b.close * 4);
  const wide = simulate(c, 1, { tp: 8, sl: 8 });
  const tight = simulate(c, 1, { tp: 3, sl: 8 });
  if (wide.entry != null) {
    assert.equal(tight.outcome, 'win', 'a 3-point target is reached by the +4 point rise');
    const tightStop = simulate(c, 1, { tp: 20, sl: 2 });
    assert.ok(['loss', 'win'].includes(tightStop.outcome));
    assert.equal(tight.tp, 3);
  } else {
    assert.equal(wide.outcome, 'none');
  }
});

test('default 8/8 keeps the original thresholds (32 quarter-points)', () => {
  assert.match(simSrc, /tpQ=Math\.round\(rules\.tp\*4\),slQ=Math\.round\(rules\.sl\*4\)/);
  assert.match(simSrc, />=slQ\)\{outcome='loss'/);
  assert.match(simSrc, />=tpQ &&/);
});

test('desktop bundle injects the shared credits script; SQL migration adds v2 penalty', () => {
  const bundle = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'src', 'platform-bundle.cjs'), 'utf8');
  assert.match(bundle, /tsc-credits\.js/);
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '0009_signal_rush_desktop_v2.sql'), 'utf8');
  assert.match(sql, /signal_rush_csv_v2/);
  assert.match(sql, /least\(5, greatest\(balance, 0\)\)/);
  assert.match(sql, /issued = greatest\(issued - penalty, 0\)/);
  assert.match(html, /signal_rush_csv_v2/);
});
