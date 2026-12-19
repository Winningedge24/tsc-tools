'use strict';
// Run: cd desktop && npm test   (also: node --test desktop/test/macd-trainer.test.cjs)
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..', '..');
// Always normalize Windows CRLF so multi-line checks behave the same on every OS.
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const E = require(path.join(root, 'games', 'macd-trainer-engine.js'));

// Independent reference EMA: SMA seed, alpha = 2/(n+1).
function refEma(values, n) {
  const out = new Array(values.length).fill(null);
  if (values.length < n) return out;
  let prev = values.slice(0, n).reduce((a, b) => a + b, 0) / n;
  out[n - 1] = prev;
  const k = 2 / (n + 1);
  for (let i = n; i < values.length; i++) { prev = values[i] * k + prev * (1 - k); out[i] = prev; }
  return out;
}
function series(n, seed = 7) {
  let s = seed; const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const out = []; let p = 18000;
  for (let i = 0; i < n; i++) { p += (r() - 0.5) * 20 + Math.sin(i / 9) * 3; out.push(p); }
  return out;
}

test('EMA uses an SMA seed and alpha 2/(n+1)', () => {
  const v = [1, 2, 3, 4, 5, 6];
  const e = E.ema(v, 3);
  assert.equal(e[0], null); assert.equal(e[1], null);
  assert.equal(e[2], 2);
  assert.ok(Math.abs(e[3] - (4 * 0.5 + 2 * 0.5)) < 1e-12);
  assert.ok(Math.abs(e[4] - (5 * 0.5 + e[3] * 0.5)) < 1e-12);
  assert.deepEqual(E.ema([1, 2], 9), [null, null]);
});

test('MACD (12, 26, 9) matches an independent calculation', () => {
  assert.equal(E.FAST, 12); assert.equal(E.SLOW, 26); assert.equal(E.SIGNAL, 9);
  const closes = series(200);
  const m = E.macd(closes);
  const e12 = refEma(closes, 12), e26 = refEma(closes, 26);
  for (let i = 0; i < closes.length; i++) {
    if (i < 25) { assert.equal(m.macd[i], null); continue; }
    assert.ok(Math.abs(m.macd[i] - (e12[i] - e26[i])) < 1e-9, 'macd line at ' + i);
  }
  const defined = m.macd.slice(25);
  const sig = refEma(defined, 9);
  for (let i = 0; i < defined.length; i++) {
    const idx = 25 + i;
    if (sig[i] == null) { assert.equal(m.signal[idx], null); continue; }
    assert.ok(Math.abs(m.signal[idx] - sig[i]) < 1e-9, 'signal at ' + idx);
    assert.ok(Math.abs(m.hist[idx] - (m.macd[idx] - m.signal[idx])) < 1e-12, 'hist at ' + idx);
  }
  assert.equal(m.signal[32], null);
  assert.notEqual(m.signal[33], null);
  const e9 = refEma(closes, 9);
  closes.forEach((_, i) => { if (e9[i] != null) assert.ok(Math.abs(m.ema9[i] - e9[i]) < 1e-9); });
});

test('histogram has four states', () => {
  assert.equal(E.histState(2, 1), 'green-up');
  assert.equal(E.histState(1, 2), 'green-fade');
  assert.equal(E.histState(-2, -1), 'red-down');
  assert.equal(E.histState(-1, -2), 'red-fade');
  assert.equal(E.histState(0, 0), 'green-up');
  assert.equal(E.histState(1, null), null);
  const states = new Set(E.histStates(E.macd(series(300, 3)).hist).filter(Boolean));
  assert.deepEqual([...states].sort(), ['green-fade', 'green-up', 'red-down', 'red-fade']);
});

test('scenario library has 18-24 deterministic scenarios covering every drill and answer', () => {
  const all = E.scenarios();
  assert.ok(all.length >= 18 && all.length <= 24, 'count ' + all.length);
  assert.equal(new Set(all.map(s => s.id)).size, all.length);
  const counts = {};
  for (const s of all) { const k = s.drill + ':' + s.answer; counts[k] = (counts[k] || 0) + 1; }
  for (const k of ['d1:bull', 'd1:bear', 'd1:chop', 'd2:green', 'd2:late', 'd2:chop', 'd3:fuel', 'd3:div', 'd3:chop']) assert.ok(counts[k] >= 2, k + ' has ' + counts[k]);
  for (const d of ['d1', 'd2', 'd3']) assert.ok(all.filter(s => s.drill === d).length >= 6, d + ' has 6+');
  const again = E.RECIPES.map(E.buildScenario);
  assert.deepEqual(again.map(s => s.bars), all.map(s => s.bars), 'deterministic');
});

test('every scenario is verified by the computed MACD (12, 26, 9) at the decision bar', () => {
  for (const s of E.scenarios()) {
    assert.equal(s.cut, E.WARMUP + E.VISIBLE - 1);
    assert.equal(s.end - s.cut, E.FORWARD);
    assert.ok(E.FORWARD >= 8 && E.FORWARD <= 12);
    const ind = E.macd(s.bars.map(b => b.close));
    const det = E.detect(s.drill, s.bars, ind, s.cut);
    assert.equal(det.label, s.answer, s.id + ' detected ' + det.label + ' but labeled ' + s.answer);
    assert.ok(E.DRILLS[s.drill].choices.some(c => c.id === s.answer), s.id + ' answer is a choice');
    const d = s.cut, m = ind.macd;
    if (s.drill === 'd1' && s.answer === 'bull') assert.ok(m[d] > 0 && det.info.same >= 9, s.id);
    if (s.drill === 'd1' && s.answer === 'bear') assert.ok(m[d] < 0 && det.info.same >= 9, s.id);
    if (s.drill === 'd1' && s.answer === 'chop') assert.ok(Math.abs(det.info.now) < 0.4 || det.info.avgRatio < 0.3, s.id);
    if (s.drill === 'd2' && s.answer === 'green') {
      assert.ok(det.info.pullbackDepth >= 0.45, s.id + ' pulled back toward zero');
      assert.ok(det.info.expandingNow, s.id + ' histogram re-expanding');
      assert.ok(det.info.nowRatio < 0.75, s.id + ' not at an extreme');
    }
    if (s.drill === 'd2' && s.answer === 'late') assert.ok(det.info.nowRatio > 0.8, s.id + ' MACD stretched');
    if (s.drill === 'd2' && s.answer === 'chop') assert.equal(det.info.regime, 'chop', s.id);
    if (s.drill === 'd3' && (s.answer === 'div' || s.answer === 'fuel')) {
      const f = det.info, dir = f.dir;
      assert.equal(det.marks.length, 2, s.id);
      assert.ok((f.price2 - f.price1) * dir > 0, s.id + ' price made a new extreme');
      if (s.answer === 'div') { assert.ok(f.macd2 * dir < f.macd1 * dir * 0.8, s.id + ' MACD weaker'); assert.ok(f.hist2 * dir < f.hist1 * dir * 0.85, s.id + ' histogram weaker'); }
      else assert.ok(f.macd2 * dir >= f.macd1 * dir * 0.95, s.id + ' MACD confirmed');
    }
  }
});

test('scenario detection only uses bars up to the decision bar (no lookahead)', () => {
  for (const s of E.scenarios()) {
    const cutBars = s.bars.slice(0, s.cut + 1).concat(s.bars.slice(s.cut + 1).map(b => ({ ...b, open: 1, high: 1, low: 1, close: 1 })));
    const det = E.detect(s.drill, cutBars, E.macd(cutBars.map(b => b.close)), s.cut);
    assert.equal(det.label, s.answer, s.id);
  }
});

test('debrief gives 3 deterministic bullets with the forward move', () => {
  for (const s of E.scenarios()) {
    const a = E.debrief(s), b = E.debrief(s);
    assert.deepEqual(a, b);
    assert.equal(a.length, 3, s.id);
    assert.match(a[2], /^Next 10 bars: price moved [+−]\d+\.\d\d pts\.$/);
    a.forEach(t => assert.ok(!/NaN|undefined/.test(t), s.id + ': ' + t));
  }
});

test('drills expose the requested lessons and three choices with keys 1-3', () => {
  assert.equal(E.DRILLS.d1.lesson, 'Above zero = long bias, below zero = short bias, hugging zero = chop. Stand down in chop.');
  assert.equal(E.DRILLS.d2.lesson, 'Best entries happen when MACD resets toward zero and re-expands. Skip late crossovers at extremes.');
  assert.equal(E.DRILLS.d3.lesson, "Divergence means momentum is fading — stop chasing and tighten up, don't blindly guess a top.");
  for (const d of ['d1', 'd2', 'd3']) assert.deepEqual(E.DRILLS[d].choices.map(c => c.key), ['1', '2', '3']);
});

test('scoring tracks accuracy, streaks, traps avoided and mastery', () => {
  const all = E.scenarios();
  const by = id => all.find(s => s.id === id);
  let s = E.emptyStats(), r;
  r = E.record(s, by('d1-chop-1'), 'chop'); s = r.stats; assert.equal(r.correct, true);
  assert.equal(s.trapsAvoided, 1); assert.equal(s.streak, 1);
  r = E.record(s, by('d1-bull-1'), 'bull'); s = r.stats; assert.equal(s.trapsAvoided, 1, 'non-trap correct answers do not count as traps');
  r = E.record(s, by('d2-late-1'), 'green'); s = r.stats; assert.equal(r.correct, false); assert.equal(s.streak, 0); assert.equal(s.best, 2);
  r = E.record(s, by('d3-div-1'), 'div'); s = r.stats; assert.equal(s.trapsAvoided, 2);
  assert.equal(s.answered, 4); assert.equal(s.correct, 3);
  assert.ok(Math.abs(E.accuracy(s) - 0.75) < 1e-12);
  assert.deepEqual(E.mastered(s), []);
  for (let i = 0; i < 6; i++) s = E.record(s, by('d2-green-1'), 'green').stats;
  assert.deepEqual(E.mastered(s), ['d2']);
  assert.equal(E.emptyStats().answered, 0, 'record does not mutate the empty template');
});

test('live tape scanner labels real bars with the same detectors and skips gaps', () => {
  const bars = [];
  for (const s of E.scenarios()) for (const b of s.bars.slice(E.WARMUP, s.cut + 1)) bars.push({ ...b });
  bars.forEach((b, i) => { b.time = Date.UTC(2025, 0, 2) + i * 300000; });
  for (const d of ['d1', 'd2', 'd3', 'mix']) {
    const t = E.tapeScenarios(bars, d);
    for (const x of t) {
      assert.equal(x.source, 'tape');
      assert.equal(x.timeframe, '5m');
      assert.equal(E.detect(x.drill, x.bars, x.ind, x.cut).label, x.answer);
      assert.ok(x.end < bars.length);
      if (d !== 'mix') assert.equal(x.drill, d);
    }
  }
  assert.deepEqual(E.tapeScenarios(bars.slice(0, 50), 'd1'), []);
});

test('page, hub card and engine are wired with dark-only controls', () => {
  const html = read('games', 'macd-trainer.html');
  const hub = read('games', 'index.html');
  assert.match(html, /<script src="macd-trainer-engine\.js\?v=1"><\/script>/);
  assert.match(html, /How Pros Read MACD/);
  assert.match(html, /tsc-macd-trainer-stats-v1/);
  assert.match(html, /Standard MACD \(12, 26, 9\)/);
  assert.ok(!/class="skip"/.test(html), 'no .skip class (site CSS hides it)');
  assert.match(hub, /href="macd-trainer\.html"/);
  assert.match(hub, /INDICATOR LAB · MACD/);
  const light = html.match(/background(?:-color)?:\s*(#fff\b|#ffffff\b|white\b|#f[8-9a-f]{5}\b)/gi) || [];
  assert.deepEqual(light, [], 'no white/light control backgrounds');
});
