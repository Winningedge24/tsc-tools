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
  const simulate = (chart, pick) => new Function('chart', 'pick', 'rules', 'desktop', simSrc + '\nreturn simulate(chart,pick,rules);')(chart, pick, fixed, true);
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

// Desktop play-to-TP/SL: build a long setup (entry at 101 on bar 40), keep bars 41..N inside +/-20 pt, then resolve.
function simFor(desktop) {
  const simSrc = html.slice(html.indexOf('function averages('), html.indexOf('function renderStats('));
  const fixed = rulesFor(true, null).tpsl;
  return (chart, pick, rules = fixed) => new Function('chart', 'pick', 'rules', 'desktop', simSrc + '\nreturn simulate(chart,pick,rules);')(chart, pick, rules, desktop);
}
function longSetup(total, resolveAt, resolveBar) {
  const bars = [];
  for (let i = 0; i < total; i++) bars.push({ open: 100, high: 100.5, low: 99.5, close: 100 });
  for (let i = 36; i < total; i++) bars[i] = { open: 100.5, high: 100.75, low: 100.25, close: 100.5 };
  for (let i = 38; i < 42; i++) bars[i] = { open: 101, high: 105, low: 100.75, close: 104 };
  bars[42] = { open: 103, high: 103, low: 95, close: 96 };
  for (let i = 43; i < total; i++) bars[i] = { open: 101, high: 115, low: 86, close: 101 }; // stays inside +/-20 pt of 101
  if (resolveAt != null) bars[resolveAt] = resolveBar;
  return { bars, trend: 1, prices: bars.map(b => b.close * 4) };
}
const TP_BAR = { open: 101, high: 127, low: 99, close: 126 };
const SL_BAR = { open: 101, high: 102, low: 75, close: 76 };

test('desktop trades keep playing past 12 bars and resolve on the exact bar where the 25 pt TP is hit', () => {
  const sim = simFor(true);
  const c = longSetup(70, 53, TP_BAR); // bar index 53 = bar 54
  const r = sim(c, 1);
  assert.equal(r.entry, 404); assert.equal(r.atbar, 40);
  assert.equal(r.outcome, 'win');
  assert.equal(r.exitbar, 54, 'resolves on the bar that hits +25');
  // The old 12-bar window (first 48 bars) would have left this trade unresolved.
  assert.equal(simFor(false)({ ...c, bars: c.bars.slice(0, 48), prices: c.prices.slice(0, 48) }, 1).outcome, 'open');
});

test('desktop trades keep playing past 12 bars and resolve on the exact bar where the 25 pt SL is hit', () => {
  const r = simFor(true)(longSetup(80, 61, SL_BAR), 1);
  assert.equal(r.outcome, 'loss');
  assert.equal(r.exitbar, 62);
});

test('desktop reveal stops on the resolution bar; Noise / no-entry / old 12-bar scoring keep 12 bars', () => {
  const src = html.slice(html.indexOf('function slice48('), html.indexOf('let serverTwelveLast=false;'));
  const mk = (result, serverTwelveLast = false, desktop = true) => {
    const ctx = { desktop, serverTwelveLast, chart: { bars: new Array(120) } };
    vm.createContext(ctx);
    vm.runInContext(src + '\nthis.__t = revealTarget;', ctx);
    return ctx.__t(result);
  };
  assert.equal(mk({ outcome: 'win', exitbar: 54 }), 18);
  assert.equal(mk({ outcome: 'loss', exitbar: 62 }), 26);
  assert.equal(mk({ outcome: 'none' }), 12, 'no entry reveals 12');
  assert.equal(mk({ outcome: 'none', pick: 0 }), 12, 'Noise reveals 12');
  assert.equal(mk({ outcome: 'open', entry: 404 }), 84, 'unresolved trade shows the rest of the tape');
  assert.equal(mk({ outcome: 'open', entry: 404 }, true), 12, 'v2 fallback stays at 12 bars');
  assert.equal(mk({ outcome: 'win', exitbar: 44 }, false, false), 12, 'web stays at 12 bars');
});

test('desktop deals only setups whose Long and Short resolve, sends the forward tape to v3, and labels the future box', () => {
  assert.match(html, /if\(trend&&\[1,-1\]\.some\(side=>simulate\(\{prices,trend,bars\},side\)\.outcome==='open'\)\)continue;/);
  assert.match(html, /windowData\.forward=chart\.bars\.slice\(48\)/);
  assert.match(html, /cloud\.rpc\('signal_rush_csv_v3'/);
  assert.match(html, /bars:scored\.map\(b=>\[b\.open,b\.high,b\.low,b\.close\]\)/, 'bars stays the 48-bar window');
  assert.match(html, /desktop\?'Plays to TP \/ SL':'\+12 bars'/);
  assert.match(html, /const slots=Math\.max\(48,prices\.length\)/);
  assert.match(html, /TP HIT':'SL HIT'/);
  const sql = read('supabase', 'migrations', '0015_signal_rush_play_to_exit.sql');
  assert.match(sql, /signal_rush_csv_v3/);
  assert.match(sql, /fwd := p_window->'forward'/);
  assert.match(sql, /i > 36 and i <= 48 and trend <> 0/);
  assert.match(sql, /for i in 2\.\.n loop/);
});

test('HH/HL pullback to the EMA that recovered before bar 36 is Uptrend, not Noise (MNQ 2025-03-21 15:55 UTC)', () => {
  const rows = [
    ['13:00',19681.25,19682.5,19655.75,19670.5],['13:05',19670.5,19679.75,19652,19661.25],['13:10',19661.25,19669.5,19650,19654.25],
    ['13:15',19654.75,19673.25,19646.75,19668],['13:20',19667.75,19674.5,19622.25,19623.5],['13:25',19623.25,19664.75,19602.5,19658],
    ['13:30',19657.75,19711.75,19622,19656.25],['13:35',19656,19660.25,19607,19636.5],['13:40',19635.75,19702.5,19626.5,19683.75],
    ['13:45',19684.5,19718,19662.5,19704.5],['13:50',19704.25,19739.75,19676.75,19718.5],['13:55',19719,19752.5,19704.5,19718.75],
    ['14:00',19719.25,19728.5,19687.5,19722.25],['14:05',19722.25,19737.75,19677,19683.75],['14:10',19683.75,19723,19663,19717.25],
    ['14:15',19717,19735.75,19696.25,19720.75],['14:20',19721,19771.25,19704.5,19759.75],['14:25',19759.5,19773,19737.75,19744.75],
    ['14:30',19744.75,19759.5,19724.25,19745.25],['14:35',19746.25,19760.75,19713,19714.25],['14:40',19713.25,19746,19694.5,19737],
    ['14:45',19736.75,19758.25,19723.75,19742.75],['14:50',19742,19753,19717,19741.25],['14:55',19741.5,19796.25,19736.5,19793.25],
    ['15:00',19793.75,19811.75,19782.25,19785],['15:05',19785,19799,19774,19789],['15:10',19788.5,19794.75,19748.25,19750.25],
    ['15:15',19749.75,19755.25,19725.25,19726.5],['15:20',19726.75,19738.75,19711.25,19720.75],['15:25',19720.5,19727.75,19707.75,19716.25],
    ['15:30',19716,19748.75,19709.5,19729.75],['15:35',19729.75,19738,19718,19720.75],['15:40',19721,19728.5,19679.5,19684.25],
    ['15:45',19684,19722.5,19680.75,19707.5],['15:50',19707.5,19732.75,19685.5,19717.25],['15:55',19717.5,19738.25,19711.5,19712.25],
  ];
  const bars = rows.map(([t, open, high, low, close], i) => ({ time: Date.parse('2025-03-21T' + t + ':00Z'), open, high, low, close }));
  for (let i = 36; i < 48; i++) bars.push({ time: bars[35].time + (i - 35) * 300000, open: 19712, high: 19720, low: 19705, close: 19712 });
  const history = fs.readFileSync(path.join(root, 'games', 'history.js'), 'utf8');
  const hctx = {}; vm.createContext(hctx); vm.runInContext(history, hctx);
  const P = hctx.PriceActionHistory || vm.runInContext('typeof PriceActionHistory!=="undefined"?PriceActionHistory:null', hctx);
  assert.ok(P && P.structure, 'history.js exposes structure');
  const run = desktop => {
    const ctx = { desktop, data: bars, pool: [], simulate: () => ({ outcome: 'none' }), PriceActionHistory: P, RUSH_FORWARD: 240 };
    vm.createContext(ctx);
    vm.runInContext(html.slice(html.indexOf('const RUSH_MIN_RANGE='), html.indexOf('function averages(')) + '\nthis.__c = nextChart;', ctx);
    return ctx.__c();
  };
  const marks = P.structure(bars.slice(0, 36), true).marks;
  assert.ok(marks[1].price > marks[0].price && marks[3].price > marks[2].price, 'marked swings are higher high + higher low');
  assert.ok(bars[32].close < marks[3].price, 'bar 33 closed below the higher low');
  assert.ok(bars[35].close > marks[3].price, 'bar 36 closed back above the higher low');
  const d = run(true);
  assert.equal(d.trend, 1, 'desktop labels the HH/HL setup Uptrend');
  assert.equal(d.broken, false);
  assert.equal(run(false).trend, 0, 'web keeps its original rule');
  // Mirror: if bar 36 itself closes below the higher low, desktop still calls it broken (Noise).
  bars[35] = { ...bars[35], low: 19680, close: 19685 };
  const b = run(true);
  assert.equal(b.trend, 0); assert.equal(b.broken, true);
  assert.match(html, /but bar 36 closed below the higher low/);
  const sql = read('supabase', 'migrations', '0015_signal_rush_play_to_exit.sql');
  assert.match(sql, /trend = 1 and closes\[36\] < lows\[pivot\]/);
});

test('signed-in v3 scoring: no plpgsql variable named n may clash with the ordinality column n', () => {
  // 0015 declared "n int"; Postgres then failed every signal_rush_csv_v3 call with
  // 'column reference "n" is ambiguous' (HTTP 400), so signed-in clicks never replayed.
  const files = fs.readdirSync(path.join(root, 'supabase', 'migrations')).filter(f => f.endsWith('.sql')).sort();
  const defining = files.filter(f => /create or replace function public\.signal_rush_csv_v3\(/.test(read('supabase', 'migrations', f)));
  assert.ok(defining.length >= 1);
  const latest = read('supabase', 'migrations', defining[defining.length - 1]);
  assert.match(latest, /with ordinality a\(v, n\)/);
  const decl = latest.slice(latest.indexOf('declare'), latest.indexOf('\nbegin'));
  assert.doesNotMatch(decl, /(^|[\s;])n\s+(int|integer|bigint)\b/i, 'plpgsql variable n clashes with ordinality column n');
  assert.match(latest, /n_bars := jsonb_array_length\(bars\);/);
});

test('signed-in click falls back to v2 when v3 errors, and no removed settings element is referenced', () => {
  assert.match(html, /if\(response\.error\)\{rushV3=false;response=null\}/);
  assert.doesNotMatch(html, /rush-settings|settingsPanel|tp-input|sl-input/);
  for (const id of new Set([...html.matchAll(/el\('([a-z-]+)'\)/g)].map(m => m[1]))) {
    assert.ok(html.includes('id="rush-' + id + '"'), 'el(' + id + ') has no matching element');
  }
});

// Chart-quality filter fixtures from MNQ 5m history (36 setup bars: [open, high, low, close]).
const QUALITY_FIXTURES = {"thin-tie":{"t":"2025-01-02T03:35:00.000Z","marks":[21333,21339.5,21288,21306.75],"bars":[[21183.75,21218.5,21181.25,21216.75],[21217.5,21240.25,21214.75,21226.25],[21226.75,21244.5,21220,21238.5],[21238.25,21248.75,21226,21231.75],[21231.75,21279,21231.75,21262.75],[21263.25,21282.75,21258.75,21259.25],[21259.5,21276.75,21259.25,21273.5],[21274,21287,21267.5,21268.5],[21268.75,21297,21264.5,21294.25],[21294.75,21300,21282,21282.5],[21282.25,21290.5,21266.5,21270],[21269.75,21309.25,21262,21304.5],[21304.25,21306.5,21292.5,21299.75],[21299,21304.5,21286.25,21293.25],[21292.75,21313.5,21290,21309.5],[21309,21310.75,21287.75,21295.25],[21294.75,21300.25,21287.5,21295.5],[21295.5,21308,21291.5,21297.5],[21297.5,21304.75,21292.25,21295.5],[21295,21301.25,21288,21300.5],[21301,21309.75,21297,21299.5],[21300,21325.75,21297.75,21321.25],[21321.25,21322.25,21310,21314.75],[21314,21326.5,21309,21324.5],[21323.75,21332,21320.25,21328],[21327.5,21329.75,21324.25,21327.75],[21328,21333,21315.25,21315.75],[21316,21325.75,21315,21322.25],[21321.75,21326.25,21313.25,21317.25],[21317.5,21320,21310.5,21315.25],[21315.75,21321.25,21310.75,21313.75],[21314,21321.75,21306.75,21320.5],[21320.75,21331,21317.75,21328.5],[21328.25,21339.5,21324.5,21330.25],[21331,21334.25,21321,21325.25],[21325.5,21325.75,21317.25,21318]]},
 "ok0":{"t":"2025-01-02T03:40:00.000Z","marks":[21333,21339.5,21288,21306.75],"bars":[[21217.5,21240.25,21214.75,21226.25],[21226.75,21244.5,21220,21238.5],[21238.25,21248.75,21226,21231.75],[21231.75,21279,21231.75,21262.75],[21263.25,21282.75,21258.75,21259.25],[21259.5,21276.75,21259.25,21273.5],[21274,21287,21267.5,21268.5],[21268.75,21297,21264.5,21294.25],[21294.75,21300,21282,21282.5],[21282.25,21290.5,21266.5,21270],[21269.75,21309.25,21262,21304.5],[21304.25,21306.5,21292.5,21299.75],[21299,21304.5,21286.25,21293.25],[21292.75,21313.5,21290,21309.5],[21309,21310.75,21287.75,21295.25],[21294.75,21300.25,21287.5,21295.5],[21295.5,21308,21291.5,21297.5],[21297.5,21304.75,21292.25,21295.5],[21295,21301.25,21288,21300.5],[21301,21309.75,21297,21299.5],[21300,21325.75,21297.75,21321.25],[21321.25,21322.25,21310,21314.75],[21314,21326.5,21309,21324.5],[21323.75,21332,21320.25,21328],[21327.5,21329.75,21324.25,21327.75],[21328,21333,21315.25,21315.75],[21316,21325.75,21315,21322.25],[21321.75,21326.25,21313.25,21317.25],[21317.5,21320,21310.5,21315.25],[21315.75,21321.25,21310.75,21313.75],[21314,21321.75,21306.75,21320.5],[21320.75,21331,21317.75,21328.5],[21328.25,21339.5,21324.5,21330.25],[21331,21334.25,21321,21325.25],[21325.5,21325.75,21317.25,21318],[21318.5,21319.25,21303.5,21306]]},
 "ok1":{"t":"2025-01-02T03:50:00.000Z","marks":[21333,21339.5,21288,21306.75],"bars":[[21238.25,21248.75,21226,21231.75],[21231.75,21279,21231.75,21262.75],[21263.25,21282.75,21258.75,21259.25],[21259.5,21276.75,21259.25,21273.5],[21274,21287,21267.5,21268.5],[21268.75,21297,21264.5,21294.25],[21294.75,21300,21282,21282.5],[21282.25,21290.5,21266.5,21270],[21269.75,21309.25,21262,21304.5],[21304.25,21306.5,21292.5,21299.75],[21299,21304.5,21286.25,21293.25],[21292.75,21313.5,21290,21309.5],[21309,21310.75,21287.75,21295.25],[21294.75,21300.25,21287.5,21295.5],[21295.5,21308,21291.5,21297.5],[21297.5,21304.75,21292.25,21295.5],[21295,21301.25,21288,21300.5],[21301,21309.75,21297,21299.5],[21300,21325.75,21297.75,21321.25],[21321.25,21322.25,21310,21314.75],[21314,21326.5,21309,21324.5],[21323.75,21332,21320.25,21328],[21327.5,21329.75,21324.25,21327.75],[21328,21333,21315.25,21315.75],[21316,21325.75,21315,21322.25],[21321.75,21326.25,21313.25,21317.25],[21317.5,21320,21310.5,21315.25],[21315.75,21321.25,21310.75,21313.75],[21314,21321.75,21306.75,21320.5],[21320.75,21331,21317.75,21328.5],[21328.25,21339.5,21324.5,21330.25],[21331,21334.25,21321,21325.25],[21325.5,21325.75,21317.25,21318],[21318.5,21319.25,21303.5,21306],[21306.5,21309.75,21294.5,21303.75],[21304,21313.5,21303,21312.25]]},
 "freak-wick":{"t":"2025-01-02T04:00:00.000Z","marks":[21333,21339.5,21306.75,21294.5],"bars":[[21263.25,21282.75,21258.75,21259.25],[21259.5,21276.75,21259.25,21273.5],[21274,21287,21267.5,21268.5],[21268.75,21297,21264.5,21294.25],[21294.75,21300,21282,21282.5],[21282.25,21290.5,21266.5,21270],[21269.75,21309.25,21262,21304.5],[21304.25,21306.5,21292.5,21299.75],[21299,21304.5,21286.25,21293.25],[21292.75,21313.5,21290,21309.5],[21309,21310.75,21287.75,21295.25],[21294.75,21300.25,21287.5,21295.5],[21295.5,21308,21291.5,21297.5],[21297.5,21304.75,21292.25,21295.5],[21295,21301.25,21288,21300.5],[21301,21309.75,21297,21299.5],[21300,21325.75,21297.75,21321.25],[21321.25,21322.25,21310,21314.75],[21314,21326.5,21309,21324.5],[21323.75,21332,21320.25,21328],[21327.5,21329.75,21324.25,21327.75],[21328,21333,21315.25,21315.75],[21316,21325.75,21315,21322.25],[21321.75,21326.25,21313.25,21317.25],[21317.5,21320,21310.5,21315.25],[21315.75,21321.25,21310.75,21313.75],[21314,21321.75,21306.75,21320.5],[21320.75,21331,21317.75,21328.5],[21328.25,21339.5,21324.5,21330.25],[21331,21334.25,21321,21325.25],[21325.5,21325.75,21317.25,21318],[21318.5,21319.25,21303.5,21306],[21306.5,21309.75,21294.5,21303.75],[21304,21313.5,21303,21312.25],[21311.75,21313.5,21303.25,21307],[21306.25,21317.75,21305.25,21308.75]]},
 "ok-1":{"t":"2025-01-02T13:45:00.000Z","marks":[21490.75,21453,21413.75,21403.25],"bars":[[21397,21399.75,21366,21378.75],[21378.25,21399.25,21378,21397.25],[21398,21399.25,21370.5,21385.75],[21385.25,21392.75,21377,21387],[21387,21403.25,21386.5,21396],[21396,21407.75,21390.25,21403.25],[21403.5,21406.5,21397,21400.5],[21400.75,21406.5,21395.75,21401],[21401,21402,21386,21391],[21391.5,21405,21389.5,21404],[21404,21427.25,21402.75,21425.75],[21425.75,21447,21423.5,21441.75],[21441.75,21442.75,21430.25,21438.5],[21438.5,21470,21436.5,21467.5],[21467,21478.25,21455.25,21464.5],[21463.75,21480.75,21456.5,21476],[21476.25,21482,21468.25,21479.5],[21479.25,21490.75,21475,21478.25],[21479.75,21485.75,21471.5,21477.75],[21478.5,21486.75,21472.5,21483.25],[21483.5,21486.75,21466.75,21468.75],[21468.75,21482.5,21465,21477],[21477.25,21483,21445.25,21452.5],[21452.5,21454.5,21437,21441.75],[21441.75,21443.5,21413.75,21431.75],[21430.75,21447.25,21426.75,21443.5],[21443.5,21449,21431,21445],[21444.5,21453,21434,21439.5],[21439,21441.5,21431.5,21433],[21432.75,21438,21422.25,21422.25],[21422,21436.25,21410.5,21424.25],[21423.75,21426.25,21409.25,21417.75],[21420.25,21445.25,21403.25,21442.5],[21442.25,21457.75,21427.25,21448.25],[21448.75,21466.75,21441.5,21460.5],[21460,21460.25,21434.5,21440.75]]},
 "low-range":{"t":"2025-01-06T03:10:00.000Z","marks":[21501.25,21519,21483.25,21495.5],"bars":[[21509.75,21516.5,21498.25,21503.25],[21503.5,21507.25,21493,21505.75],[21505.75,21508.25,21497.5,21502.5],[21502.5,21503.5,21485.75,21493.25],[21493.25,21494.75,21485,21486],[21486.25,21491,21478.75,21484.75],[21484.5,21495.75,21482.25,21492.25],[21492.5,21501.75,21491.5,21497.75],[21497.25,21500.75,21486.75,21496.25],[21496.5,21503.25,21492.25,21499.75],[21500,21501.5,21486.75,21489.75],[21489.25,21503,21486.5,21498.25],[21497.75,21507,21495.75,21501.25],[21500.5,21501,21489,21493],[21492.75,21495.75,21489.25,21492.25],[21493.5,21498.5,21491.75,21495.5],[21496.25,21497.75,21482.25,21488.75],[21488.75,21493.25,21483.75,21491.5],[21491.25,21495.5,21487.75,21488.5],[21488,21493,21485,21492.75],[21492.75,21501.25,21492,21500.5],[21500,21500.25,21483.25,21487.25],[21487.25,21500.5,21486.5,21495.75],[21496,21511.75,21495.5,21509.25],[21509,21516.25,21508,21515.25],[21515,21519,21511,21514.25],[21514.25,21516,21501.5,21502.75],[21503.75,21510,21498,21505.75],[21504.75,21511.5,21503.25,21510.25],[21509.75,21511,21495.5,21499.5],[21499.25,21510.5,21498.5,21510],[21510.25,21511.75,21506.25,21510.25],[21509.75,21512.5,21509,21510],[21510.25,21512.75,21507.5,21508.5],[21508.25,21511,21503,21506.25],[21506,21511.75,21504.5,21511.25]]},
 "ugly":{"t":"2025-02-25T03:40","bars":[[21442,21442.75,21434.5,21440.25],[21440.25,21445,21436.25,21437],[21437,21441.25,21430.75,21433],[21433,21448,21421.5,21446.25],[21446.25,21449,21434.25,21438.5],[21438.25,21441,21425.25,21427.25],[21427.5,21438.5,21424.25,21428.5],[21428.5,21433.5,21422.5,21424.75],[21425,21426.75,21408.5,21424.25],[21424.5,21451.5,21424.5,21443.25],[21443.5,21448,21433.25,21440],[21440.25,21446.5,21436.75,21440.25],[21441.25,21442,21426.25,21431.5],[21431.5,21442.75,21428.75,21438.75],[21438.75,21445,21436.5,21442.5],[21442,21452,21440,21445.5],[21446.25,21448.25,21438.25,21441.25],[21441.5,21448.5,21440.25,21445.5],[21445.5,21447.75,21442,21442.25],[21443.75,21444.5,21397,21425.75],[21424.75,21434.75,21423,21425.25],[21424.75,21431.75,21418.75,21424],[21424.25,21431.25,21421.5,21430],[21430.25,21437.75,21430.25,21434.5],[21434.75,21434.75,21429,21431.5],[21431.75,21435,21427.75,21431.5],[21431.5,21439.25,21429,21438],[21438,21444.75,21434.25,21442.5],[21442.5,21443,21436,21436.25],[21436.25,21440,21432,21439.25],[21439,21439,21433.5,21434.25],[21434.5,21439.5,21430,21434.25],[21434.5,21439,21432.5,21433.75],[21433.25,21434.75,21429,21430.75],[21431,21431.5,21425.75,21428],[21428.25,21432.5,21426.5,21430.75]]}}
;
function qualityFixture(name) {
  const f = QUALITY_FIXTURES[name];
  return f.bars.map(([open, high, low, close], i) => ({ time: Date.parse(f.t.length > 16 ? f.t : f.t + ':00Z') + i * 300000, open, high, low, close }));
}
function qualityTools() {
  const history = fs.readFileSync(path.join(root, 'games', 'history.js'), 'utf8');
  const hctx = {}; vm.createContext(hctx); vm.runInContext(history, hctx);
  const P = hctx.PriceActionHistory || vm.runInContext('PriceActionHistory', hctx);
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(html.slice(html.indexOf('const RUSH_MIN_RANGE='), html.indexOf('let relaxedQuality=false;')) + '\nthis.__q = chartQuality;', ctx);
  return { P, q: ctx.__q, check: name => { const bars = qualityFixture(name); const marks = P.structure(bars, true).marks; return { bars, marks, verdict: ctx.__q(bars, marks) }; } };
}

test('chart quality filter rejects the ugly 2025-02-25 03:40 UTC chart, low-range chop, and razor-thin peak/dip ties', () => {
  const { check } = qualityTools();
  const ugly = check('ugly');
  assert.notEqual(ugly.verdict, 'ok', 'freak wick + thin peak tie chart is rejected');
  assert.equal(check('freak-wick').verdict, 'freak-wick');
  assert.equal(check('low-range').verdict, 'low-range');
  assert.equal(check('thin-tie').verdict, 'thin-tie');
});

test('chart quality filter keeps clean Uptrend, Downtrend, and Noise setups', () => {
  const { check, P } = qualityTools();
  for (const [name, want] of [['ok1', 1], ['ok-1', -1], ['ok0', 0]]) {
    const { marks, verdict } = check(name);
    assert.equal(verdict, 'ok', name + ' passes');
    const h = marks[1].price - marks[0].price, l = marks[3].price - marks[2].price;
    const swing = h > 0 && l > 0 ? 1 : h < 0 && l < 0 ? -1 : 0;
    if (want !== 0) assert.equal(swing, want, name + ' swing direction');
  }
  assert.match(html, /if\(desktop&&!relaxedQuality&&chartQuality\(bars\.slice\(0,36\),marks\)!=='ok'\)continue;/);
  assert.match(html, /if\(desktop&&!relaxedQuality\)\{relaxedQuality=true;pool=\[\];return nextChart\(\)\}/, 'small CSV fallback');
});

test('Skip button is dark, desktop-only, costs 0 credits, makes no scoring call, and deals a fresh chart', () => {
  assert.match(html, /<button disabled type="button" class="rush-skip" id="rush-skip"[^>]*>⊘ Skip<small>4 · 0 credits<\/small><\/button>/);
  assert.match(html, /#rush \.rush-skip\{[^}]*background:#13172d;color:#c9cdee/);
  assert.match(html, /html:not\(\.tsc-desktop\) #rush \.rush-skip\{display:none\}/);
  const src = html.slice(html.indexOf('function skipChart(){'), html.indexOf("if(el('skip'))el('skip').onclick=skipChart;"));
  assert.doesNotMatch(src, /rpc|wallet|settle|credits|stats|streak/);
  assert.match(src, /if\(!ready\|\|!desktop\|\|!chart\)return;/);
  assert.match(src, /start\(\)/);
  // Skip is disabled while a replay runs / after answering (lock) and re-enabled by start() -> lock(false).
  assert.match(html, /if\(el\('skip'\)\)el\('skip'\)\.disabled=value;/);
  assert.match(html, /event\.key==='4'\|\|event\.key==='x'\|\|event\.key==='X'/);
  // Behavioral: run skipChart with stubs.
  let dealt = 0, locked = [];
  const ctx = { ready: true, desktop: true, chart: {}, lock: v => locked.push(v), start: () => { dealt++; }, pool: [], el: () => ({}) };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.__skip = skipChart;', ctx);
  ctx.__skip();
  assert.equal(dealt, 1); assert.deepEqual(locked, [true]);
  ctx.ready = false; ctx.__skip();
  assert.equal(dealt, 1, 'skip does nothing once an answer is submitted');
});

test('Downtrend keeps its original rose styling after Skip became the last button in the row', () => {
  assert.doesNotMatch(html, /\.rush-choice:last-child/);
  assert.match(html, /#rush \.rush-choice\[value="-1"\]\{background:#361e2b;color:#ff8899\}/);
  assert.match(html, /#rush \.rush-choice:first-child\{background:#0e332d;color:#50efba\}/);
  assert.match(html, /value="-1">↘ Downtrend/);
});
