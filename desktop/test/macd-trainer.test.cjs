// Unit and contract tests for the casino-style MACD Pro Trainer (synced CSV only).
// Run: cd desktop && npm test   (also: node --test desktop/test/macd-trainer.test.cjs)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const E = require(path.join(root, 'games', 'macd-trainer-engine.js'));

function read(...parts) {
  return fs.readFileSync(path.join(root, ...parts), 'utf8').replace(/\r\n/g, '\n');
}

// Helper: deterministic 5-minute OHLC bars from price drifts (for unit tests only)
function makeBars(drifts, startPrice = 21400, t0 = Date.UTC(2026, 10, 2, 14, 30)) {
  const bars = [];
  let prev = startPrice;
  for (let i = 0; i < drifts.length; i++) {
    const open = prev;
    const close = +(open + drifts[i]).toFixed(2);
    const high = +(Math.max(open, close) + 4.5).toFixed(2);
    const low = +(Math.min(open, close) - 4.5).toFixed(2);
    bars.push({ time: t0 + i * 300000, open, high, low, close });
    prev = close;
  }
  return bars;
}

test('standard MACD (12, 26, 9): EMA seeded with SMA, exact line/signal/histogram math', () => {
  const closes = [];
  for (let i = 0; i < 80; i++) closes.push(21000 + i * 2.5 + Math.sin(i / 4) * 12);
  const e12 = E.ema(closes, 12);
  const e26 = E.ema(closes, 26);
  const m = E.macd(closes);

  assert.equal(e12[10], null);
  assert.ok(Math.abs(e12[11] - closes.slice(0, 12).reduce((a, b) => a + b, 0) / 12) < 1e-9);
  for (let i = 0; i < closes.length; i++) {
    if (i < 25) { assert.equal(m.macd[i], null); continue; }
    assert.ok(Math.abs(m.macd[i] - (e12[i] - e26[i])) < 1e-9);
  }
  for (let i = 33; i < closes.length; i++) {
    assert.ok(Math.abs(m.hist[i] - (m.macd[i] - m.signal[i])) < 1e-12);
  }
});

test('4-state histogram distinguishes expanding vs fading green and red', () => {
  assert.equal(E.histState(2.5, 1.8), 'green-up');
  assert.equal(E.histState(1.2, 2.0), 'green-fade');
  assert.equal(E.histState(-2.5, -1.5), 'red-down');
  assert.equal(E.histState(-1.1, -2.4), 'red-fade');
  assert.equal(E.histState(null, 1.0), null);
});

test('synthetic mode is completely removed from the engine', () => {
  assert.equal(E.syntheticScenarios, undefined);
  assert.equal(E.RECIPES, undefined);
  assert.equal(E.DRILLS, undefined);
});

test('chartQuality rejects <45pt flat chop and freak single-candle spikes, accepts clean MNQ bars', () => {
  const flat = makeBars(new Array(36).fill(0).map((_, i) => (i % 2 ? 0.5 : -0.5)));
  assert.equal(E.chartQuality(flat), 'low-range');

  const clean = makeBars(new Array(36).fill(0).map((_, i) => (i % 3 === 0 ? -1.5 : 3.2)));
  assert.equal(E.chartQuality(clean), 'ok');

  const spiked = clean.map((b, i) => (i === 18 ? { ...b, high: b.high + 180, low: b.low - 120 } : b));
  assert.equal(E.chartQuality(spiked), 'freak-wick');
});

test('tapeScenarios scans contiguous 5m bars, respects gaps, and deals long/short/notrade hands', () => {
  const drifts = [];
  // Warmup + steady bull run -> long
  for (let i = 0; i < 65; i++) drifts.push(0.2);
  for (let i = 0; i < 70; i++) drifts.push(i % 5 === 0 ? -2.0 : 3.4);
  // Zero-line chop segment -> notrade
  for (let i = 0; i < 90; i++) drifts.push(Math.sin(i / 2.5) * 14);
  // Steady bear run -> short
  for (let i = 0; i < 75; i++) drifts.push(i % 5 === 0 ? 2.0 : -3.5);

  const bars = makeBars(drifts);
  const hands = E.tapeScenarios(bars, { stride: 3 });
  assert.ok(hands.length > 0, 'should extract real tape hands');
  const actions = new Set(hands.map((h) => h.action));
  assert.ok(actions.has('long') || actions.has('short'), 'includes directional setups');
  assert.ok(actions.has('notrade'), 'includes chop/trap no-trade setups');
  for (const h of hands) {
    assert.equal(h.source, 'tape');
    assert.equal(h.end - h.cut, E.FORWARD);
    assert.equal(h.cut - h.start + 1, E.VISIBLE);
    assert.ok(['long', 'short', 'notrade'].includes(h.action));
  }

  // Time gap breaks contiguity so no dealt hand straddles a session break
  const gapped = bars.map((b, i) => (i >= 150 ? { ...b, time: b.time + 3600000 } : b));
  const gapHands = E.tapeScenarios(gapped, { stride: 3 });
  for (const h of gapHands) {
    assert.ok(h.end < 150 || h.start >= 150, 'no hand straddles a gap');
  }
});

test('streak multiplier ladder and casino wager payouts match VIP table rules', () => {
  assert.deepEqual(E.WAGERS, [1, 2, 3, 5]);
  assert.equal(E.multiplierForStreak(0), 1);
  assert.equal(E.multiplierForStreak(1), 1);
  assert.equal(E.multiplierForStreak(2), 1.5);
  assert.equal(E.multiplierForStreak(3), 2);
  assert.equal(E.multiplierForStreak(4), 3);
  assert.equal(E.multiplierForStreak(9), 3);

  assert.equal(E.potentialPayout(2, 3), 4);   // 2 CR x 2x = +4 CR
  assert.equal(E.potentialPayout(3, 2), 4.5); // 3 CR x 1.5x = +4.5 CR
  assert.equal(E.potentialPayout(5, 4), 15);  // 5 CR x 3x = +15 CR

  // Correct NO TRADE on chop counts as win & advances streak
  const chopHand = { action: 'notrade' };
  const win = E.resolveCall(chopHand, 'notrade', 2, 3);
  assert.equal(win.outcome, 'win');
  assert.equal(win.correct, true);
  assert.equal(win.delta, 4);
  assert.equal(win.nextStreak, 4);

  // Wrong call loses wager and resets streak to 0
  const loss = E.resolveCall({ action: 'long' }, 'short', 5, 4);
  assert.equal(loss.outcome, 'loss');
  assert.equal(loss.correct, false);
  assert.equal(loss.delta, -5);
  assert.equal(loss.nextStreak, 0);

  // Fold skips hand with 0 credit impact and preserves streak
  const folded = E.resolveCall({ action: 'long' }, 'fold', 5, 3);
  assert.equal(folded.outcome, 'fold');
  assert.equal(folded.delta, 0);
  assert.equal(folded.wager, 0);
  assert.equal(folded.nextStreak, 3);
});

test('splitHalves banks .5 streak payouts cleanly into whole integer credits', () => {
  assert.deepEqual(E.splitHalves(1.5, 0), { whole: 1, halves: 1 });
  assert.deepEqual(E.splitHalves(1.5, 1), { whole: 2, halves: 0 });
  assert.deepEqual(E.splitHalves(-2, 1), { whole: -2, halves: 1 });
  assert.deepEqual(E.splitHalves(4, 0), { whole: 4, halves: 0 });
});

test('macd-trainer.html VIP casino UI, dark-mode, synced-CSV-only, and keyboard contracts', () => {
  const html = read('games', 'macd-trainer.html');
  const hub = read('games', 'index.html');

  assert.match(html, /<script src="macd-trainer-engine\.js\?v=2"><\/script>/);
  assert.match(html, /<script src="history\.js\?v=11"><\/script>/);
  assert.equal((html.match(/<\/head>/g) || []).length, 1, 'single </head> tag');
  assert.equal((html.match(/<body\b/g) || []).length, 1, 'single <body> tag');

  // No synthetic / beginner mode toggle
  assert.doesNotMatch(html, /Beginner Charts|Textbook Charts|syntheticScenarios/i);

  // VIP Casino elements & shortcuts
  assert.match(html, /MACD PRO TRAINER/);
  assert.match(html, /PLAYS TO EXIT/);
  assert.match(html, /0\.00 ZERO/);
  assert.match(html, /BUY \/ LONG/);
  assert.match(html, /NO TRADE \/ CHOP/);
  assert.match(html, /SELL \/ SHORT/);
  assert.match(html, /FOLD · 0 CR/);
  assert.match(html, /data-v="1"/);
  assert.match(html, /data-v="2"/);
  assert.match(html, /data-v="3"/);
  assert.match(html, /data-v="5"/);
  assert.match(html, /STREAK/);
  assert.match(html, /HOT STREAK/);
  assert.match(html, /macd_trainer_credit_delta/);
  assert.match(html, /TscCredits/);
  assert.match(html, /k === "x" \|\| k === "4"/);

  // Strict dark mode: no white/light button or card backgrounds in page styles
  const styleBlock = (html.match(/<style>([\s\S]*?)<\/style>/) || ['', ''])[1];
  assert.doesNotMatch(styleBlock, /background\s*:\s*(#fff|#ffffff|white|rgb\(255)/i);

  // Arcade hub link intact
  assert.match(hub, /href="macd-trainer\.html"/);
});

test('0019_macd_trainer_credits.sql enforces valid deltas (-5..15), replay protection, and authenticated execute', () => {
  const sql = read('supabase', 'migrations', '0019_macd_trainer_credits.sql');
  assert.match(sql, /create table if not exists public\.macd_trainer_credit_log/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /create or replace function public\.macd_trainer_credit_delta/i);
  assert.match(sql, /p_delta < -5 or p_delta > 15 or p_delta = 0/i);
  assert.match(sql, /revoke all on function public\.macd_trainer_credit_delta\(int, text, text\) from public, anon/i);
  assert.match(sql, /grant execute on function public\.macd_trainer_credit_delta\(int, text, text\) to authenticated/i);
});
