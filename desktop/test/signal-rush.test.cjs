'use strict';
// Run: cd desktop && npm test   (also: node --test desktop/test/signal-rush.test.cjs)
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..', '..');
// Always normalize Windows CRLF so multi-line checks behave the same on every OS.
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const html = read('games', 'signal-rush.html');

function rulesFor(desktop, saved) {
  const start = html.indexOf('const RUSH_FIXED_TP=');
  const end = html.indexOf('function nextChart(){');
  assert.ok(start > 0 && end > start, 'fixed TP/SL block present');
  const store = new Map(saved ? [['tsc-rush-tpsl-v1', saved]] : []);
  const ctx = { desktop, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), removeItem: k => store.delete(k), setItem: (k, v) => store.set(k, String(v)) } };
  vm.createContext(ctx);
  vm.runInContext(html.slice(start, end) + '\nthis.__tpsl = tpsl;', ctx);
  return { tpsl: ctx.__tpsl, store };
}

test('Signal Rush has no custom TP/SL controls', () => {
  assert.doesNotMatch(html, /id="rush-settings"/);
  assert.doesNotMatch(html, /rush-settings-dialog|rush-tp-input|rush-sl-input|rush-settings-form/);
  assert.doesNotMatch(html, /settingsPanel|validPoints|loadTpSl/);
  assert.doesNotMatch(html, /<input[^>]*(tp|sl|take|stop)/i);
  assert.match(html, /id="rush-tpsl-pill"[^>]*>🔒 <b>25 pt TP \/ 25 pt SL<\/b> · 1:1<\/span>/);
  assert.match(html, /#rush \.rush-tpsl-pill\{[^}]*background:#13172d/);
});

test('desktop Signal Rush is locked to 25 pt TP / 25 pt SL (1:1) and ignores stale localStorage', () => {
  const fresh = rulesFor(true, null).tpsl;
  assert.equal(fresh.tp, 25); assert.equal(fresh.sl, 25); assert.equal(fresh.tp / fresh.sl, 1);
  for (const saved of ['{"tp":8,"sl":8}', '{"tp":50,"sl":10}', '{"tp":3,"sl":37.5}', 'garbage']) {
    const { tpsl, store } = rulesFor(true, saved);
    assert.equal(tpsl.tp, 25, 'stale ' + saved); assert.equal(tpsl.sl, 25, 'stale ' + saved);
    assert.equal(store.has('tsc-rush-tpsl-v1'), false, 'stale saved TP/SL removed');
  }
  assert.ok(Object.isFrozen(fresh), 'rules cannot be mutated');
  // Web/mobile keeps its original fixed 8/8 rules (settings were never offered there).
  const web = rulesFor(false, '{"tp":50,"sl":10}').tpsl;
  assert.equal(web.tp, 8); assert.equal(web.sl, 8);
});

test('engine, chart lines and server call use the locked rules', () => {
  assert.match(html, /function simulate\(\{prices,trend,bars\},pick,rules=tpsl\)/);
  assert.match(html, /const rules=\{\.\.\.tpsl\},stamp=chart\.bars\[0\]\.time;/);
  assert.match(html, /p_tp:rules\.tp,p_sl:rules\.sl/);
  assert.match(html, /if\(desktop&&!legacyFallback\)result=\{\.\.\.result,tp:RUSH_FIXED_TP,sl:RUSH_FIXED_SL\};/);
  assert.doesNotMatch(html, /localStorage\.setItem\(TPSL_KEY/);
  assert.match(html, /fixed at 25 points each \(1:1\)/);
});

test('simulation with 25/25 resolves at 25 points and returns the locked distances', () => {
  const simSrc = html.slice(html.indexOf('function averages('), html.indexOf('function renderStats('));
  const fixed = rulesFor(true, '{"tp":4,"sl":4}').tpsl;
  const simulate = (chart, pick) => new Function('chart', 'pick', 'rules', simSrc + '\nreturn simulate(chart,pick,rules);')(chart, pick, fixed);
  // Long entry at the EMA (101), then a later leg defined by the caller.
  const mk = leg => {
    const bars = [];
    for (let i = 0; i < 48; i++) bars.push({ open: 100, high: 100.5, low: 99.5, close: 100 });
    for (let i = 36; i < 48; i++) bars[i] = { open: 100.5, high: 100.75, low: 100.25, close: 100.5 };
    for (let i = 38; i < 42; i++) bars[i] = { open: 101, high: 105, low: 100.75, close: 104 };
    bars[42] = { open: 103, high: 103, low: 95, close: 96 };
    for (let i = 43; i < 48; i++) bars[i] = leg;
    return { bars, trend: 1, prices: bars.map(b => b.close * 4) };
  };
  const win = simulate(mk({ open: 100, high: 130, low: 99, close: 128 }), 1);
  assert.equal(win.entry, 404); assert.equal(win.tp, 25); assert.equal(win.sl, 25);
  assert.equal(win.outcome, 'win', '+29 pt push reaches the 25 pt target');
  assert.equal(simulate(mk({ open: 100, high: 111, low: 99, close: 110 }), 1).outcome, 'open', '+10 pt push (past the old 8 pt target) stays open at 25 pt');
  assert.equal(simulate(mk({ open: 100, high: 101, low: 70, close: 72 }), 1).outcome, 'loss', '-31 pt drop hits the 25 pt stop');
  assert.equal(simulate(mk({ open: 100, high: 101, low: 89, close: 90 }), 1).outcome, 'open', '-12 pt dip (past the old 8 pt stop) stays open at 25 pt');
});
