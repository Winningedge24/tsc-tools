/* Hit or Fold — pure game engine (Blackjack × Signal Rush).
   Shared by games/hit-or-fold.html and desktop/test/hit-or-fold.test.cjs.
   Credits in the app are whole numbers (Supabase rush_player.credits int,
   assets/tsc-credits.js floors every balance), so half-credit outcomes are
   settled with per-player "half chips": two half chips = 1 whole credit,
   banked automatically. All payout math below is exact in half-credit units. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.HitOrFold = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var CARD_BARS = 12;      // bars per dealt "card"
  var SETUP_BARS = 24;     // two cards
  var LEG_BARS = 12;       // bars revealed per leg
  var MAX_LEGS = 4;        // 24 + 48 = 72 bars per hand window
  var WINDOW = SETUP_BARS + LEG_BARS * MAX_LEGS;
  var MAX_WAGER = 5;
  var PROFIT_CAP = 5;      // max +5 coins profit per hand (win pays 2x, each right Hit doubles)

  function ema(values, period) {
    period = period || 9;
    var k = 2 / (period + 1), out = [];
    for (var i = 0; i < values.length; i++) out.push(i ? values[i] * k + out[i - 1] * (1 - k) : values[i]);
    return out;
  }

  function roundHalf(n) { return Math.round(n * 2) / 2; }
  function fmt(n) { n = roundHalf(Number(n) || 0); return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 1 }); }

  /* Consecutive windows. step defaults to the modal bar spacing so 1m/5m/15m CSVs all work. */
  function inferStep(bars) {
    var counts = {}, best = 0, step = 0;
    for (var i = 1; i < bars.length; i++) {
      var d = bars[i].time - bars[i - 1].time;
      if (!(d > 0)) continue;
      counts[d] = (counts[d] || 0) + 1;
      if (counts[d] > best) { best = counts[d]; step = d; }
    }
    return step;
  }
  function windows(bars, step) {
    step = step || inferStep(bars);
    var pool = [], run = 0;
    for (var i = 0; i < bars.length; i++) {
      run = i && step && bars[i].time - bars[i - 1].time === step ? run + 1 : 1;
      if (run >= WINDOW) pool.push(i - WINDOW + 1);
    }
    return { pool: pool, step: step };
  }

  /* True when every bar in [from, to) follows the previous by exactly one interval. */
  function contiguous(bars, step, from, to) {
    from = from || 0; to = to == null ? bars.length : to;
    if (!step) return false;
    for (var i = from + 1; i < to; i++) if (bars[i].time - bars[i - 1].time !== step) return false;
    return to - from > 0;
  }
  /* A dealt hand is valid only if all 72 bars share one interval with no gaps,
     and each card holds exactly 12 bars. */
  function validHandWindow(bars, step) {
    if (!bars || bars.length < WINDOW) return false;
    step = step || inferStep(bars);
    if (!contiguous(bars, step, 0, WINDOW)) return false;
    for (var c = 0; c < WINDOW / CARD_BARS; c++) {
      if (bars.slice(c * CARD_BARS, (c + 1) * CARD_BARS).length !== CARD_BARS) return false;
    }
    return true;
  }
  function tfLabel(ms) {
    if (!ms) return "";
    if (ms % 3600000 === 0) return (ms / 3600000) + "h";
    if (ms % 60000 === 0) return (ms / 60000) + "m";
    return Math.round(ms / 1000) + "s";
  }
  function hhmm(t) { var d = new Date(t); return ("0" + d.getUTCHours()).slice(-2) + ":" + ("0" + d.getUTCMinutes()).slice(-2); }
  /* Badge text for one card, e.g. "5m · 14:20–15:15 UTC" (end = close time of last bar). */
  function cardBadge(bars, from, to, step) {
    if (!bars || !bars.length || from >= bars.length) return "";
    var last = bars[Math.min(to, bars.length) - 1];
    return tfLabel(step) + " · " + hhmm(bars[from].time) + "–" + hhmm(last.time + (step || 0)) + " UTC";
  }
  /* One shared Y-axis range for every visible card so price and the 9 EMA hand off
     at the same height from card to card. through = number of revealed bars. */
  function sharedScale(bars, through, extra) {
    var end = Math.min(bars.length, SETUP_BARS + Math.max(0, through || 0));
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < end; i++) { lo = Math.min(lo, bars[i].low); hi = Math.max(hi, bars[i].high); }
    (extra || []).forEach(function (v) { if (v != null && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
    var pad = (hi - lo) * 0.12 || 1;
    return { lo: lo - pad, hi: hi + pad };
  }

  /* Side-neutral read of the setup (Card 1 + Card 2) used by Skip · Noise. */
  function analyzeSetup(hand) {
    var setup = hand.bars.slice(0, SETUP_BARS), n = setup.length;
    var line = ema(setup.map(function (b) { return b.close; }), 9);
    var a = atr(setup, 14) || 1e-9, last = setup[n - 1];
    var slope = (line[n - 1] - line[n - 6]) / a;
    var crosses = 0;
    for (var i = 1; i < n; i++) {
      var s0 = Math.sign(setup[i - 1].close - line[i - 1]), s1 = Math.sign(setup[i].close - line[i]);
      if (s0 && s1 && s0 !== s1) crosses++;
    }
    var run = 1, best = 1;
    for (var k = n - 1; k > 0; k--) {
      var d1 = Math.sign(setup[k].close - setup[k].open), d0 = Math.sign(setup[k - 1].close - setup[k - 1].open);
      if (d1 && d1 === d0) { run++; best = Math.max(best, run); } else break;
    }
    var kp = keyPoints(setup);
    var hs = kp.marks.filter(function (m) { return m.above; }).map(function (m) { return m.label; });
    var ls = kp.marks.filter(function (m) { return !m.above; }).map(function (m) { return m.label; });
    var upStruct = hs.indexOf("HH") >= 0 && ls.indexOf("HL") >= 0, dnStruct = hs.indexOf("LH") >= 0 && ls.indexOf("LL") >= 0;
    var flat = Math.abs(slope) < 0.15;
    var chop = (flat && crosses >= 3) || crosses >= 4 || (flat && !upStruct && !dnStruct && crosses >= 2);
    var noStructure = !upStruct && !dnStruct;
    var extended = best >= 4 || Math.abs(last.close - line[n - 1]) / a > 1.5;
    var smart = chop || extended || (noStructure && flat);
    var reason = chop ? "choppy noise around a " + (flat ? "flat" : "mixed") + " 9 EMA (" + crosses + " EMA crosses)"
      : extended ? "an extended impulse leg with no pullback to the 9 EMA"
      : smart ? "no clean HH/HL or LH/LL structure" : "";
    return { smart: smart, reason: reason, chop: chop, extended: extended, noStructure: noStructure, slope: slope, crosses: crosses, run: best, upStruct: upStruct, dnStruct: dnStruct };
  }
  /* Skip before entering: never changes credits. */
  function skipResult(hand) {
    var a = analyzeSetup(hand);
    return { delta: 0, smart: a.smart, message: a.smart ? "Good pass — " + a.reason + ". Capital protected." : "Passed — dealing a fresh hand.", analysis: a };
  }

  /* Swing highs/lows (pivot strength 2) → key levels + labels. */
  function keyPoints(bars) {
    var highs = [], lows = [], s = 2;
    for (var i = s; i < bars.length - s; i++) {
      var hi = true, lo = true;
      for (var j = 1; j <= s; j++) {
        if (!(bars[i].high > bars[i - j].high && bars[i].high >= bars[i + j].high)) hi = false;
        if (!(bars[i].low < bars[i - j].low && bars[i].low <= bars[i + j].low)) lo = false;
      }
      if (hi) highs.push({ bar: i, price: bars[i].high });
      if (lo) lows.push({ bar: i, price: bars[i].low });
    }
    var marks = [];
    highs.forEach(function (p, k) { marks.push({ bar: p.bar, price: p.price, above: true, label: k && p.price > highs[k - 1].price ? "HH" : k ? "LH" : "High" }); });
    lows.forEach(function (p, k) { marks.push({ bar: p.bar, price: p.price, above: false, label: k && p.price > lows[k - 1].price ? "HL" : k ? "LL" : "Low" }); });
    marks.sort(function (a, b) { return a.bar - b.bar; });
    // Key support / resistance: most recent swing high and swing low, extended right.
    var levels = [];
    if (highs.length) levels.push({ kind: "resistance", price: highs[highs.length - 1].price, from: highs[highs.length - 1].bar });
    if (lows.length) levels.push({ kind: "support", price: lows[lows.length - 1].price, from: lows[lows.length - 1].bar });
    // 9 EMA touches inside the setup (low/high straddles the EMA).
    var line = ema(bars.map(function (b) { return b.close; }), 9), touches = [];
    for (var t = 1; t < bars.length; t++) if (bars[t].low <= line[t] && bars[t].high >= line[t]) touches.push(t);
    return { marks: marks, levels: levels, emaTouches: touches, ema: line };
  }

  var MODES = {
    live: { maxWager: 5, practiceReward: 1 },
    beginner: { maxWager: 1, practiceReward: 0.25 }
  };
  function modeOf(hand) { return MODES[hand && hand.mode] || MODES.live; }
  function q(n) { return Math.round(n * 4) / 4; }
  function plain(n) { n = q(n); return (Math.round(n * 100) / 100).toString(); }

  function newHand(id, bars, mode, scenario) {
    var setup = bars.slice(0, SETUP_BARS);
    return {
      id: id, mode: mode === "beginner" ? "beginner" : "live", scenario: scenario || null,
      bars: bars.slice(0, WINDOW), phase: "deal", wager: 0, side: 0,
      entry: setup[SETUP_BARS - 1].close, legs: 0, revealed: 0, greenLegs: 0,
      beStop: false, practice: false, outcome: null, net: 0, settled: false,
      earlyCut: false, runners: 0, redHits: 0, history: []
    };
  }

  function pnlPoints(hand) {
    if (!hand.revealed) return 0;
    var last = hand.bars[SETUP_BARS + hand.revealed - 1].close;
    return (last - hand.entry) * hand.side;
  }
  function color(hand) { var p = pnlPoints(hand); return p > 0 ? "green" : p < 0 ? "red" : "flat"; }

  function placeWager(hand, wager, balance) {
    if (hand.phase !== "deal") throw Error("Wager already locked");
    wager = Math.floor(Number(wager) || 0);
    if (wager < 0 || wager > modeOf(hand).maxWager) throw Error("Wager 0 to " + modeOf(hand).maxWager + " credits");
    if (wager > Math.floor(balance)) throw Error("Not enough credits");
    hand.wager = wager; hand.practice = wager === 0;
    return hand;
  }

  /* Enter long/short. Returns credits escrowed (whole credits). */
  function enter(hand, side) {
    if (hand.phase !== "deal") throw Error("Already entered");
    side = side > 0 ? 1 : -1;
    hand.side = side; hand.phase = "reveal"; hand.legs = 1; hand.revealed = LEG_BARS;
    hand.history.push(side > 0 ? "Long" : "Short");
    return { escrow: hand.wager };
  }

  /* Win pays 2x the wager; each further green leg doubles the profit; capped at +5. */
  function profitFor(hand) { return hand.greenLegs > 0 ? Math.min(PROFIT_CAP, hand.wager * Math.pow(2, hand.greenLegs)) : 0; }
  function nextProfitFor(hand) { return Math.min(PROFIT_CAP, hand.wager * Math.pow(2, hand.greenLegs + 1)); }
  function atCap(hand) { return hand.greenLegs > 0 && profitFor(hand) >= PROFIT_CAP; }

  function settle(hand, outcome, net, returned) {
    hand.phase = "settled"; hand.settled = true; hand.outcome = outcome;
    hand.net = q(net); hand.returned = q(returned);
    return hand;
  }

  /* Called after the reveal animation of the current leg finishes. Auto-settles
     forced outcomes; otherwise moves to "decide" (Hit or Fold). */
  function afterReveal(hand) {
    if (hand.phase !== "reveal") return hand;
    var c = color(hand);
    if (hand.practice) {
      hand.phase = "decide";
      return hand;
    }
    if (hand.legs === 1) {
      if (c === "green") hand.greenLegs = 1;
      if (c === "green" && atCap(hand)) return settle(hand, "max", profitFor(hand), hand.wager + profitFor(hand));
      hand.phase = "decide";
      return hand;
    }
    var prev = hand.history[hand.history.length - 1];
    if (hand.beStop) {
      // Pressed a green runner with the stop at breakeven.
      var stopped = false;
      for (var i = SETUP_BARS + (hand.legs - 1) * LEG_BARS; i < SETUP_BARS + hand.legs * LEG_BARS; i++) {
        var b = hand.bars[i];
        if (hand.side > 0 ? b.low <= hand.entry : b.high >= hand.entry) { stopped = true; break; }
      }
      if (stopped || c !== "green") return settle(hand, "breakeven", 0, hand.wager);
      hand.greenLegs++;
      if (atCap(hand)) return settle(hand, "max", profitFor(hand), hand.wager + profitFor(hand));
      if (hand.legs >= MAX_LEGS) return settle(hand, "runner", profitFor(hand), hand.wager + profitFor(hand));
      hand.phase = "decide";
      return hand;
    }
    // Hoped & held a red/flat position.
    if (c === "green") { hand.greenLegs = 1; hand.recovered = true; if (atCap(hand)) return settle(hand, "max", profitFor(hand), hand.wager + profitFor(hand)); hand.phase = "decide"; return hand; }
    if (c === "flat") return settle(hand, "flat", 0, hand.wager);
    return settle(hand, "bust", -hand.wager, 0);
  }

  function fold(hand) {
    if (hand.phase !== "decide") throw Error("Nothing to fold");
    var c = color(hand);
    hand.history.push("Fold");
    if (hand.practice) { var pr = modeOf(hand).practiceReward; return settle(hand, "practice", pr, pr); }
    if (hand.greenLegs > 0 && c === "green") {
      var p = profitFor(hand);
      return settle(hand, hand.greenLegs > 1 ? "runner" : "win", p, hand.wager + p);
    }
    if (c === "red") { hand.earlyCut = true; return settle(hand, "cut", -hand.wager / 2, hand.wager / 2); }
    return settle(hand, "flat", 0, hand.wager);
  }

  function hit(hand) {
    if (hand.phase !== "decide") throw Error("Nothing to hit");
    if (hand.legs >= MAX_LEGS) throw Error("No more bars");
    var c = color(hand);
    hand.history.push("Hit");
    if (hand.practice) { /* practice only */ }
    else if (hand.greenLegs > 0 && c === "green") { hand.beStop = true; hand.runners++; }
    else { hand.beStop = false; hand.redHits++; }
    hand.legs++; hand.revealed = hand.legs * LEG_BARS; hand.phase = "reveal";
    return hand;
  }

  function canHit(hand) { return hand.phase === "decide" && hand.legs < MAX_LEGS; }

  /* Human-readable choices for the current decision point. */
  function describe(hand) {
    var w = hand.wager, c = color(hand);
    if (hand.practice) return {
      state: "Practice · no wager",
      fold: "Fold · collect +" + plain(modeOf(hand).practiceReward) + " credit" + (modeOf(hand).practiceReward === 1 ? "" : "s"),
      hit: canHit(hand) ? "Hit · watch 12 more bars (practice, still +" + plain(modeOf(hand).practiceReward) + ")" : "",
    };
    if (hand.greenLegs > 0 && c === "green") {
      var p = profitFor(hand), nxt = nextProfitFor(hand);
      return {
        state: "Green · " + fmt(p) + " profit",
        fold: "Fold · lock " + fmt(p),
        hit: canHit(hand) ? "Hit · doubles profit to " + fmt(nxt) + ", breakeven stop" : ""
      };
    }
    if (c === "red") return {
      state: "Red · −" + (w / 2) + " if you cut now",
      fold: "Fold · cut loss early, −" + (w / 2),
      hit: canHit(hand) ? "Hit · hope & hold, risk full −" + w : ""
    };
    return { state: "Flat · 0", fold: "Fold · wager back, 0", hit: canHit(hand) ? "Hit · 12 more bars" : "" };
  }

  /* Half-chip settlement: converts an exact half-credit amount into whole
     credits + half chips. state = { halves: 0|1 }. Returns whole delta. */
  function splitHalves(amount, halves) { var r = splitQuarters(amount, halves ? 2 : 0); return { whole: r.whole, halves: r.quarters / 2 }; }
  /* Quarter-chip ledger: shared credits are whole numbers (rush_player.credits int),
     so fractional parts (0.25 / 0.5 / 0.75) are kept as quarter chips 0..3.
     Positive amounts bank whole credits as quarters reach 4. A negative amount
     (wager escrow) that would dip into saved quarters borrows one whole credit,
     which comes back when later winnings refill the quarters. */
  function splitQuarters(amount, quarters) {
    quarters = Math.max(0, Math.min(3, Math.floor(Number(quarters) || 0)));
    var units = Math.round(q(amount) * 4);
    var total = quarters + units;
    if (total >= 0) return { whole: Math.floor(total / 4), quarters: total % 4 };
    var borrow = Math.ceil(-total / 4);
    return { whole: -borrow, quarters: total + borrow * 4 };
  }


  function atr(bars, period) {
    period = period || 14;
    var trs = [];
    for (var i = 0; i < bars.length; i++) {
      var b = bars[i], pc = i ? bars[i - 1].close : b.open;
      trs.push(Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)));
    }
    var n = Math.min(period, trs.length), sum = 0;
    for (var j = trs.length - n; j < trs.length; j++) sum += trs[j];
    return n ? sum / n : 0;
  }
  function px(n) { return (Math.round(n * 100) / 100).toLocaleString("en-US"); }

  /* Deterministic diagnostics from the hand's real setup bars (Card 1 + Card 2). */
  function analyzeEntry(hand) {
    var setup = hand.bars.slice(0, SETUP_BARS), side = hand.side, n = setup.length;
    var line = ema(setup.map(function (b) { return b.close; }), 9);
    var a = atr(setup, 14) || 1e-9, last = setup[n - 1], e = line[n - 1];
    var slope = (line[n - 1] - line[n - 6]) / a;
    var dist = (last.close - e) / a;
    var crosses = 0;
    for (var i = 1; i < n; i++) {
      var s0 = Math.sign(setup[i - 1].close - line[i - 1]), s1 = Math.sign(setup[i].close - line[i]);
      if (s0 && s1 && s0 !== s1) crosses++;
    }
    var run = 0;
    for (var k = n - 1; k >= 0; k--) {
      var dir = Math.sign(setup[k].close - setup[k].open);
      if (dir === side) run++; else break;
    }
    var touchedRecently = false;
    for (var t = Math.max(0, n - 4); t < n; t++) if (setup[t].low <= line[t] && setup[t].high >= line[t]) touchedRecently = true;
    var kp = keyPoints(setup);
    var res = null, sup = null;
    kp.levels.forEach(function (l) { if (l.kind === "resistance") res = l; else sup = l; });
    var flags = [];
    var wrongSide = side > 0 ? last.close < e : last.close > e;
    var againstSlope = side > 0 ? slope < -0.15 : slope > 0.15;
    if (wrongSide && againstSlope) flags.push({ key: "trend", text: "You went " + (side > 0 ? "Long below a falling" : "Short above a rising") + " 9 EMA (slope " + (slope > 0 ? "+" : "") + slope.toFixed(2) + " ATR over 5 bars, close " + px(last.close) + " vs EMA " + px(e) + "). Wait for price to " + (side > 0 ? "reclaim" : "reject") + " the 9 EMA and for the EMA to turn with your side before entering." });
    else if (againstSlope) flags.push({ key: "trend", text: "The 9 EMA was sloping " + (side > 0 ? "down" : "up") + " against your " + (side > 0 ? "Long" : "Short") + ". Trade in the EMA's direction, or wait for it to flatten and turn." });
    var stretched = side * dist > 1.2;
    if (run >= 3 || (stretched && !touchedRecently)) flags.push({ key: "extended", text: "Entry chased an extended move: " + (run >= 3 ? run + " straight " + (side > 0 ? "green" : "red") + " bars into entry" : "price was " + Math.abs(dist).toFixed(2) + " ATR from the 9 EMA") + (stretched && run >= 3 ? ", " + Math.abs(dist).toFixed(2) + " ATR from the 9 EMA" : "") + ". Wait for a pullback to the 9 EMA" + (side > 0 ? "" : " (bounce)") + " and a confirmation candle instead of chasing." });
    var flat = Math.abs(slope) < 0.15;
    var hs = kp.marks.filter(function (m) { return m.above; }).map(function (m) { return m.label; });
    var ls = kp.marks.filter(function (m) { return !m.above; }).map(function (m) { return m.label; });
    var upStruct = hs.indexOf("HH") >= 0 && ls.indexOf("HL") >= 0, dnStruct = hs.indexOf("LH") >= 0 && ls.indexOf("LL") >= 0;
    if ((flat && crosses >= 3) || crosses >= 4 || (flat && !upStruct && !dnStruct && crosses >= 2)) flags.push({ key: "chop", text: "Choppy environment: the 9 EMA was " + (flat ? "flat" : "mixed") + " and price crossed it " + crosses + " times across Card 1 and Card 2" + (!upStruct && !dnStruct ? ", with no clear HH/HL or LH/LL structure" : "") + ". This looked like noise — stay patient or keep the wager at 0." });
    var near = 0.5 * a;
    if (side > 0 && res && res.price >= last.close && res.price - last.close <= near) flags.push({ key: "level", text: "You longed right under resistance at " + px(res.price) + " (swing high, only " + ((res.price - last.close) / a).toFixed(2) + " ATR above entry). Wait for a clean break and hold above it, or a rejection to short." });
    if (side < 0 && sup && sup.price <= last.close && last.close - sup.price <= near) flags.push({ key: "level", text: "You shorted right on support at " + px(sup.price) + " (swing low, only " + ((last.close - sup.price) / a).toFixed(2) + " ATR below entry). Wait for a clean break and hold below it, or a bounce to buy." });
    var aligned = !wrongSide && (side > 0 ? slope > 0.15 : slope < -0.15);
    return { flags: flags, slope: slope, dist: dist, crosses: crosses, run: run, atr: a, aligned: aligned, upStruct: upStruct, dnStruct: dnStruct };
  }

  function debrief(hand) {
    var out = [], an = hand.side ? analyzeEntry(hand) : { flags: [], aligned: false };
    var lost = hand.net < 0 || hand.outcome === "breakeven";
    switch (hand.outcome) {
      case "cut": out.push({ key: "discipline", tone: "good", text: "Disciplined cut: folding the red trade after 12 bars saved half your wager (" + fmt(-hand.wager / 2) + " instead of −" + hand.wager + ")." }); break;
      case "bust": out.push({ key: "discipline", tone: "bad", text: "Holding the loser and hitting for 12 more bars cost the full " + hand.wager + "-credit wager. Folding while red would have cut that loss to −" + (hand.wager / 2) + "." }); break;
      case "breakeven": out.push({ key: "discipline", tone: "good", text: "The breakeven stop protected your principal: the runner reversed, but you got your " + hand.wager + "-credit wager back." }); break;
      case "win": case "runner": case "max":
        out.push({ key: "win", tone: "good", text: (hand.outcome === "max" ? "Max win. " : "Clean win. ") + (an.aligned ? "Your " + (hand.side > 0 ? "Long" : "Short") + " was aligned with the 9 EMA slope" : "Price followed through in your direction") + ((hand.side > 0 ? an.upStruct : an.dnStruct) ? " and the swing structure agreed (" + (hand.side > 0 ? "HH/HL" : "LH/LL") + ")." : ".") });
        break;
      case "practice": out.push({ key: "discipline", tone: "info", text: "Practice hand: +" + plain(modeOf(hand).practiceReward) + " credit" + (modeOf(hand).practiceReward === 1 ? "" : "s") + ", no penalty. Use it to rehearse cutting red trades early." }); break;
    }
    if (hand.scenario && SCENARIOS[hand.scenario] && SCENARIOS[hand.scenario].ideal === hand.side) an.flags = an.flags.filter(function (f) { return f.key !== "trend"; });
    var env = an.flags.map(function (f) { return { key: f.key, tone: lost ? "bad" : "warn", text: f.text }; });
    var list = out.concat(env);
    if ((hand.outcome === "win" || hand.outcome === "runner" || hand.outcome === "max")) list = out.concat(env.slice(0, 1));
    if (!env.length && lost) list.push({ key: "clean", tone: "info", text: "The setup itself was reasonable — no EMA fight, chase, chop, or key-level entry was detected. Some good setups still fail; the key is keeping the loss small." });
    if (hand.scenario && SCENARIOS[hand.scenario]) {
      var sc = SCENARIOS[hand.scenario], ideal = sc.ideal;
      var took = hand.side > 0 ? "Long" : "Short";
      var tip = { key: "scenario", tone: ideal === 0 || ideal !== hand.side ? "warn" : "good",
        text: "Beginner chart · " + sc.name + ": " + sc.lesson + (ideal === 0 ? " Best play here was staying small (0 wager) or sitting out." : " Textbook side: " + (ideal > 0 ? "Long" : "Short") + (ideal !== hand.side ? " — you chose " + took + "." : " — you picked it.")) };
      list = [tip].concat(list.filter(function (d) { return d.key !== "clean"; }));
    }
    return list.slice(0, 3);
  }

  /* ---------- Beginner Charts: deterministic textbook scenarios ---------- */
  function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var SCENARIOS = {
    pullback_long: { name: "Uptrend pullback to the 9 EMA", ideal: 1, lesson: "Higher highs and higher lows, price pulled back to a rising 9 EMA and held — a clean long with the trend." },
    bounce_short: { name: "Downtrend bounce to the 9 EMA", ideal: -1, lesson: "Lower highs and lower lows, price bounced into a falling 9 EMA and rejected — a clean short with the trend." },
    extended_up: { name: "Extended impulse up, no pullback", ideal: 0, lesson: "Several strong green bars stretched far above the 9 EMA with no pullback. Chasing here buys the top of the leg; wait for a pullback." },
    extended_down: { name: "Extended impulse down, no bounce", ideal: 0, lesson: "Several strong red bars stretched far below the 9 EMA with no bounce. Chasing a short here sells the low; wait for a bounce." },
    chop: { name: "Choppy, noisy range", ideal: 0, lesson: "Price criss-crossed a flat 9 EMA with overlapping bars and no clear structure. Noise is a spot to be patient." },
    resistance_reject: { name: "Rejection at key resistance", ideal: -1, lesson: "Price rallied into a marked swing-high resistance and stalled with upper wicks — rejection favours the short unless it breaks and holds." },
    support_bounce: { name: "Bounce at key support", ideal: 1, lesson: "Price sold off into a marked swing-low support and held with lower wicks — the bounce favours the long unless it breaks and holds below." }
  };
  var SCENARIO_KEYS = Object.keys(SCENARIOS);

  function buildBars(closes, r, wick) {
    var bars = [], t0 = Date.UTC(2026, 0, 5, 14, 30), prev = closes[0];
    for (var i = 0; i < closes.length; i++) {
      var o = i ? prev : closes[0] - 0.5, c = closes[i];
      var up = Math.abs(c - o) * 0.25 + 0.6 + r() * wick, dn = Math.abs(c - o) * 0.25 + 0.6 + r() * wick;
      bars.push({ time: t0 + i * 300000, open: q2(o), high: q2(Math.max(o, c) + up), low: q2(Math.min(o, c) - dn), close: q2(c), volume: 100 });
      prev = c;
    }
    return bars;
  }
  function q2(n) { return Math.round(n * 4) / 4; }

  function beginnerScenario(key, seed) {
    if (SCENARIO_KEYS.indexOf(key) < 0) key = SCENARIO_KEYS[Math.floor((seed || 0) % SCENARIO_KEYS.length)];
    var r = rng((seed || 1) * 7919 + SCENARIO_KEYS.indexOf(key) * 104729);
    var base = 21000 + Math.floor(r() * 40) * 5, closes = [], i, c = base, wick = 1.2;
    var push = function (d) { c += d; closes.push(c); };
    var n = WINDOW;
    var up = key === "pullback_long" || key === "extended_up" || key === "support_bounce" ? 1 : key === "chop" || key === "resistance_reject" ? 0 : -1;
    if (key === "pullback_long" || key === "bounce_short") {
      var d = key === "pullback_long" ? 1 : -1;
      for (i = 0; i < 19; i++) push(d * (3.5 + r() * 2) * (i % 5 === 4 ? -0.9 : 1));       // trend with small dips
      for (i = 0; i < 4; i++) push(-d * (3 + r() * 0.6));                                    // orderly pullback toward the EMA
      push(d * (4 + r()));                                                                   // confirmation candle off the 9 EMA
      for (i = 0; i < 12; i++) push(d * (3 + r() * 2) * (i % 6 === 5 ? -0.5 : 1));            // leg 1 follows through
      for (i = 0; i < 24; i++) push(d * (2.5 + r() * 2) * (i % 7 === 6 ? -0.6 : 1));          // trend continues
      for (i = 0; i < n - closes.length; i++) push(d * (2 + r() * 2));
    } else if (key === "extended_up" || key === "extended_down") {
      var e = key === "extended_up" ? 1 : -1;
      for (i = 0; i < 17; i++) push((r() - 0.5) * 5 + e * 0.6);
      for (i = 0; i < 7; i++) push(e * (6 + r() * 2));                                        // impulse into entry
      for (i = 0; i < 12; i++) push(-e * (3.2 + r() * 2) * (i % 5 === 4 ? -0.4 : 1));         // snaps back toward EMA
      for (i = 0; i < n - closes.length; i++) push((r() - 0.5) * 5 - e * 0.8);
    } else if (key === "chop") {
      wick = 3.2;
      for (i = 0; i < n; i++) { var target = base + Math.sin(i * 1.9) * 7 + (r() - 0.5) * 6; c += (target - c) * 0.8; closes.push(c); }
    } else if (key === "resistance_reject") {
      for (i = 0; i < 6; i++) push(3 + r() * 2);
      var top = c;
      for (i = 0; i < 6; i++) push(-(3 + r() * 2));
      for (i = 0; i < 9; i++) push((top - c) / (9 - i) + (r() - 0.5) * 1.5);                 // rally back to resistance
      for (i = 0; i < 3; i++) push((r() - 0.5) * 1.5);
      for (i = 0; i < 12; i++) push(-(2.8 + r() * 2) * (i % 6 === 5 ? -0.4 : 1));            // rejects
      for (i = 0; i < n - closes.length; i++) push(-(1.5 + r() * 2) * (i % 6 === 5 ? -0.5 : 1));
    } else { // support_bounce
      for (i = 0; i < 6; i++) push(-(3 + r() * 2));
      var bot = c;
      for (i = 0; i < 6; i++) push(3 + r() * 2);
      for (i = 0; i < 9; i++) push((bot - c) / (9 - i) + (r() - 0.5) * 1.5);
      for (i = 0; i < 3; i++) push((r() - 0.5) * 1.5);
      for (i = 0; i < 12; i++) push((2.8 + r() * 2) * (i % 6 === 5 ? -0.4 : 1));
      for (i = 0; i < n - closes.length; i++) push((1.5 + r() * 2) * (i % 6 === 5 ? -0.5 : 1));
    }
    while (closes.length < n) push((r() - 0.5) * 4 + (up || 0) * 1.2);
    closes = closes.slice(0, n);
    var bars = buildBars(closes, r, wick);
    if (key === "resistance_reject") { var hi = Math.max.apply(null, bars.slice(3, 9).map(function (b) { return b.high; })); for (i = 20; i < 24; i++) bars[i].high = q2(Math.max(bars[i].high, hi - 0.5) + (i % 2 ? 0.75 : 0.25)); }
    if (key === "support_bounce") { var lo = Math.min.apply(null, bars.slice(3, 9).map(function (b) { return b.low; })); for (i = 20; i < 24; i++) bars[i].low = q2(Math.min(bars[i].low, lo + 0.5) - (i % 2 ? 0.75 : 0.25)); }
    return { key: key, name: SCENARIOS[key].name, bars: bars };
  }

  return {
    MODES: MODES, modeOf: modeOf, splitQuarters: splitQuarters, SCENARIOS: SCENARIOS, SCENARIO_KEYS: SCENARIO_KEYS, beginnerScenario: beginnerScenario,
    contiguous: contiguous, validHandWindow: validHandWindow, tfLabel: tfLabel, cardBadge: cardBadge, sharedScale: sharedScale, analyzeSetup: analyzeSetup, skipResult: skipResult,
    atr: atr, analyzeEntry: analyzeEntry, debrief: debrief,
    CARD_BARS: CARD_BARS, SETUP_BARS: SETUP_BARS, LEG_BARS: LEG_BARS, MAX_LEGS: MAX_LEGS, WINDOW: WINDOW, MAX_WAGER: MAX_WAGER,
    ema: ema, fmt: fmt, roundHalf: roundHalf, inferStep: inferStep, windows: windows, keyPoints: keyPoints,
    newHand: newHand, pnlPoints: pnlPoints, color: color, placeWager: placeWager, enter: enter,
    afterReveal: afterReveal, fold: fold, hit: hit, canHit: canHit, describe: describe, profitFor: profitFor, splitHalves: splitHalves
  };
});
