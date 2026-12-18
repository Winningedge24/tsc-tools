'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const Engine = require('./confluence-engine.js');
const creditsSrc = fs.readFileSync(path.resolve(__dirname, '..', 'assets', 'tsc-credits.js'), 'utf8');
const mig0010Src = fs.readFileSync(path.resolve(__dirname, '..', 'supabase', 'migrations', '0010_confluence_credits.sql'), 'utf8');

function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function loadWallet() {
  const map = new Map();
  const storage = {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k)
  };
  const win = {
    localStorage: storage,
    addEventListener() {},
    dispatchEvent() {},
    CustomEvent: function CustomEvent(name, init) { this.type = name; this.detail = init && init.detail; }
  };
  win.window = win;
  const doc = { readyState: 'complete', addEventListener() {}, querySelector() { return null; } };
  vm.runInNewContext(creditsSrc, { window: win, document: doc, localStorage: storage, CustomEvent: win.CustomEvent, BroadcastChannel: undefined, console });
  return win.tscCredits;
}

test('starts exclusively beginner-focused with EMA, MACD, and RSI visual chart reels', () => {
  const prog = Engine.getUnlockProgress(0);
  assert.deepEqual(prog.unlockedIds, ['ema', 'macd', 'rsi']);
  assert.equal(prog.nextIndicator.id, 'volume');
  assert.equal(prog.remaining, 5);

  const scenario = Engine.generateScenario({ forceSignal: 'bullish', rng: seededRng(11) });
  assert.equal(scenario.reels.length, 3);
  assert.deepEqual(scenario.reels.map(r => r.id), ['ema', 'macd', 'rsi']);

  // Every reel carries structured visual chart data (not just text) + beginner explanation
  assert.equal(scenario.reels[0].chart.chartType, 'ema');
  assert.equal(scenario.reels[0].chart.candles.length, 14);
  assert.equal(scenario.reels[0].chart.ema.length, 14);

  assert.equal(scenario.reels[1].chart.chartType, 'macd');
  assert.equal(scenario.reels[1].chart.hist.length, 14);
  assert.equal(scenario.reels[1].chart.fast.length, 14);

  assert.equal(scenario.reels[2].chart.chartType, 'rsi');
  assert.equal(scenario.reels[2].chart.values.length, 14);
  assert.ok(scenario.reels[2].chart.latest >= 55 && scenario.reels[2].chart.latest <= 70);

  for (const reel of scenario.reels) {
    assert.ok(reel.explanation && reel.explanation.length > 25, 'beginner explanation present for ' + reel.id);
    assert.ok(reel.status && reel.status.length > 5);
  }
});

test('signal classification distinguishes bullish, bearish, and mixed accurately', () => {
  assert.equal(Engine.classifySignal([
    { condition: 'bullish' }, { condition: 'bullish' }, { condition: 'bullish' }
  ]), 'bullish');

  assert.equal(Engine.classifySignal([
    { condition: 'bearish' }, { condition: 'bearish' }, { condition: 'bearish' }
  ]), 'bearish');

  assert.equal(Engine.classifySignal([
    { condition: 'bullish' }, { condition: 'bullish' }, { condition: 'bearish' }
  ]), 'mixed');

  assert.equal(Engine.classifySignal([
    { condition: 'bullish' }, { condition: 'neutral' }, { condition: 'bullish' }
  ]), 'mixed');

  assert.equal(Engine.classifySignal([
    { condition: 'neutral' }, { condition: 'neutral' }, { condition: 'neutral' }
  ]), 'mixed');
});

test('credit rules: -5 wrong first read, +1 only for taking an aligned setup, skip = 0, replay = 0, clamped at 0', () => {
  const bull = Engine.generateScenario({ forceSignal: 'bullish', rng: seededRng(21) });
  const bear = Engine.generateScenario({ forceSignal: 'bearish', rng: seededRng(23) });
  const mixed = Engine.generateScenario({ forceSignal: 'mixed', rng: seededRng(22) });

  // Wrong first answer deducts 5 credits
  const wrongRead = Engine.evaluateFirstRead(bull, 'bearish');
  assert.equal(wrongRead.correct, false);
  assert.equal(wrongRead.delta, -5);
  assert.equal(wrongRead.penalty, 5);
  assert.equal(wrongRead.masteryGain, 0);
  assert.equal(Engine.evaluateFirstRead(mixed, 'bullish').delta, -5);

  // Correct first answer deducts nothing and awards mastery
  const rightRead = Engine.evaluateFirstRead(bull, 'bullish');
  assert.equal(rightRead.correct, true);
  assert.equal(rightRead.delta, 0);
  assert.equal(rightRead.masteryGain, 1);

  // +1 only when taking an aligned Bullish / Bearish setup, and that plays the visual replay
  for (const sc of [bull, bear]) {
    const take = Engine.evaluateProbabilityDecision(sc, 'take');
    assert.equal(take.delta, 1);
    assert.equal(take.playReplay, true);
  }

  // Skip Setup never earns credits and never plays out a trade
  for (const sc of [bull, bear, mixed]) {
    const skip = Engine.evaluateProbabilityDecision(sc, 'skip');
    assert.equal(skip.delta, 0);
    assert.equal(skip.playReplay, false);
  }
  assert.equal(Engine.evaluateProbabilityDecision(mixed, 'take').delta, 0);

  // Mixed signals never play a replay
  assert.equal(Engine.shouldPlayReplay(mixed, 'take'), false);
  assert.equal(Engine.shouldPlayReplay(mixed, 'skip'), false);
  assert.equal(Engine.shouldPlayReplay(bull, 'skip'), false);
  assert.equal(Engine.shouldPlayReplay(bull, 'take'), true);
  assert.equal(Engine.shouldPlayReplay(bear, 'take'), true);

  // Replay section awards 0 credits in every outcome
  assert.equal(Engine.CREDIT_RULES.REPLAY_CORRECT, 0);
  for (const outcome of ['win', 'loss']) {
    for (const d of ['take', 'skip']) {
      const r = Engine.evaluateReplayDecision({ outcome }, d);
      assert.equal(r.delta, 0);
      assert.match(r.takeaway, /0 credits/);
      assert.doesNotMatch(r.takeaway, /\+2/);
    }
  }

  // Clamped at 0
  assert.deepEqual(Engine.applyCreditDelta(3, -5), { balance: 0, applied: -3 });
  assert.deepEqual(Engine.applyCreditDelta(0, -5), { balance: 0, applied: 0 });
  assert.deepEqual(Engine.applyCreditDelta(10, -5), { balance: 5, applied: -5 });
  assert.deepEqual(Engine.applyCreditDelta(5, 1), { balance: 6, applied: 1 });
});

test('Confluence page: mixed ends after Step 1, skip plays no replay, no +2 replay reward text or calls', () => {
  const html = fs.readFileSync(path.resolve(__dirname, 'confluence.html'), 'utf8');
  assert.doesNotMatch(html, /\+2 Credits replay match|\+2 replay decision|replay_decision/);
  assert.doesNotMatch(html, /applyAccountCredit\([^)]*replay/i);
  assert.match(html, /if \(scenario\.signal === "mixed"\)/);
  assert.match(html, /Mixed signals mean no clear edge — disciplined traders sit out\. Ready for the next spin\./);
  assert.match(html, /id="mixed-spin-btn"/);
  assert.match(html, /id="skip-spin-btn"/);
  assert.match(html, /if \(!E\.shouldPlayReplay\(scenario, step2Result\.decision\)\)/);
  assert.match(html, /Visual replay · 0 credits/);
});

test('window.tscCredits.applyDelta enforces idempotency and clamps deductions at 0', () => {
  const w = loadWallet();
  w.earn(3);
  const d1 = w.applyDelta({ id: 'conf-1:read', delta: -5, reason: 'wrong_first_read' });
  assert.equal(d1.repeat, false);
  assert.equal(d1.applied, -3);
  assert.equal(d1.balance, 0);

  // Replaying same round step id does not double-apply
  const dup = w.applyDelta({ id: 'conf-1:read', delta: -5, reason: 'wrong_first_read' });
  assert.equal(dup.repeat, true);
  assert.equal(dup.balance, 0);

  const d2 = w.applyDelta({ id: 'conf-1:prob', delta: 1, reason: 'probability_read' });
  assert.equal(d2.balance, 1);
  
});

test('gradual indicator unlocking progresses at 5, 10, 15, and 20 mastery reads', () => {
  assert.deepEqual(Engine.getUnlockProgress(0).unlockedIds, ['ema', 'macd', 'rsi']);
  assert.deepEqual(Engine.getUnlockProgress(4).unlockedIds, ['ema', 'macd', 'rsi']);
  assert.deepEqual(Engine.getUnlockProgress(5).unlockedIds, ['ema', 'macd', 'rsi', 'volume']);
  assert.deepEqual(Engine.getUnlockProgress(10).unlockedIds, ['ema', 'macd', 'rsi', 'volume', 'vwap']);
  assert.deepEqual(Engine.getUnlockProgress(15).unlockedIds, ['ema', 'macd', 'rsi', 'volume', 'vwap', 'sr']);
  assert.deepEqual(Engine.getUnlockProgress(20).unlockedIds, ['ema', 'macd', 'rsi', 'volume', 'vwap', 'sr', 'dmi']);

  // Locked indicators cannot be activated prematurely
  assert.deepEqual(Engine.resolveActiveIndicatorIds(3, ['volume', 'dmi']), ['ema', 'macd', 'rsi']);
  assert.deepEqual(Engine.resolveActiveIndicatorIds(12, ['volume', 'vwap', 'dmi']), ['ema', 'macd', 'rsi', 'volume', 'vwap']);
});

test('redundancy notes teach that indicators are tools, not guarantees, and highlight overlapping math', () => {
  const bull = Engine.generateScenario({ forceSignal: 'bullish', rng: seededRng(99) });
  assert.match(bull.redundancyNote.headline, /tools, not guarantees/i);
  assert.match(bull.redundancyNote.body, /EMA and MACD.*moving averages.*redundancy/i);

  const withVol = Engine.generateScenario({
    activeIds: ['ema', 'macd', 'rsi', 'volume'],
    forceSignal: 'bullish',
    rng: seededRng(100)
  });
  assert.equal(withVol.reels.length, 4);
  assert.equal(withVol.reels[3].chart.chartType, 'volume');
});

test('replay reflects realistic probabilities (aligned setups still lose sometimes)', () => {
  const bull = Engine.generateScenario({ forceSignal: 'bullish', rng: seededRng(5) });
  const rng = seededRng(777);
  let wins = 0, losses = 0;
  for (let i = 0; i < 60; i++) {
    const rep = Engine.generateReplay(bull, rng);
    assert.equal(rep.candles.length, 16);
    if (rep.outcome === 'win') wins++;
    else losses++;
  }
  assert.ok(wins > 25 && losses > 5, 'expected both wins and losses on aligned setups: ' + wins + '/' + losses);
});

test('0010_confluence_credits.sql enforces valid deltas, replay protection, and authenticated-only execute', () => {
  assert.match(mig0010Src, /create or replace function public.confluence_credit_delta/i);
  assert.match(mig0010Src, /p_delta not in \(-5, 1, 2\)/i);
  assert.match(mig0010Src, /security definer set search_path = pg_catalog/i);
  assert.match(mig0010Src, /primary key \(player, round_id\)/i);
  assert.match(mig0010Src, /grant execute on function public\.confluence_credit_delta\(int, text, text\) to authenticated/i);
});
