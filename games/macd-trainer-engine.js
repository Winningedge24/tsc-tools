(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MacdTrainerEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var FAST = 12, SLOW = 26, SIGNAL = 9, EMA_PRICE = 9;
  var WARMUP = 60;      // hidden warm-up bars before the visible chart
  var VISIBLE = 54;     // real 5m candles shown at decision time
  var FORWARD = 12;     // PLAYS TO EXIT bars revealed after the call
  var QUALITY_BARS = 36; // 36-bar window matching Signal Rush real-chart quality filter
  var MIN_RANGE = 45;
  var WICK_SHARE = 0.45;
  var WICK_MEDIAN_MULT = 4.5;
  var PIVOT = 3;

  var WAGERS = [1, 2, 3, 5];
  var STREAK_TIERS = [
    { minStreak: 0, mult: 1,   label: "1×",         sub: "START" },
    { minStreak: 2, mult: 1.5, label: "1.5×",       sub: "STREAK 2" },
    { minStreak: 3, mult: 2,   label: "2×",         sub: "STREAK 3" },
    { minStreak: 4, mult: 3,   label: "3× 🔥", sub: "HOT STREAK" }
  ];

  var ACTIONS = [
    { id: "long",    label: "BUY / LONG",      key: "1", desc: "MACD confirms upside continuation" },
    { id: "notrade", label: "NO TRADE / CHOP", key: "2", desc: "Zero-line chop or late-chase trap" },
    { id: "short",   label: "SELL / SHORT",    key: "3", desc: "MACD confirms downside continuation" },
    { id: "fold",    label: "FOLD · 0 CR", key: "X", desc: "Skip hand · no credits" }
  ];

  /* ---------- indicator math (standard MACD 12, 26, 9) ---------- */
  // EMA seeded with the SMA of the first period values (TradingView ta.ema convention).
  function ema(values, period) {
    var out = new Array(values.length).fill(null);
    if (values.length < period) return out;
    var k = 2 / (period + 1), sum = 0;
    for (var i = 0; i < period; i++) sum += values[i];
    var prev = sum / period;
    out[period - 1] = prev;
    for (var j = period; j < values.length; j++) {
      prev = values[j] * k + prev * (1 - k);
      out[j] = prev;
    }
    return out;
  }

  function macd(closes) {
    var f = ema(closes, FAST), s = ema(closes, SLOW);
    var line = closes.map(function (_, i) { return f[i] == null || s[i] == null ? null : f[i] - s[i]; });
    var start = line.findIndex(function (v) { return v != null; });
    var sig = new Array(closes.length).fill(null);
    if (start >= 0) {
      var part = ema(line.slice(start), SIGNAL);
      for (var i = 0; i < part.length; i++) sig[start + i] = part[i];
    }
    var hist = line.map(function (v, i) { return v == null || sig[i] == null ? null : v - sig[i]; });
    return { macd: line, signal: sig, hist: hist, ema9: ema(closes, EMA_PRICE), ema12: f, ema26: s };
  }

  /* 4-state histogram: bright green = positive & growing, muted green = positive & shrinking,
     bright red = negative & growing (more negative), muted red = negative & shrinking. */
  function histState(h, prev) {
    if (h == null || prev == null) return null;
    if (h >= 0) return h >= prev ? "green-up" : "green-fade";
    return h <= prev ? "red-down" : "red-fade";
  }

  function histStates(hist) {
    return hist.map(function (h, i) { return i ? histState(h, hist[i - 1]) : null; });
  }

  function histStateLabel(st) {
    return {
      "green-up": "Bright green · expanding",
      "green-fade": "Muted green · fading",
      "red-down": "Bright red · expanding",
      "red-fade": "Muted red · fading"
    }[st] || "—";
  }

  function atr(bars, end, n) {
    n = n || 14;
    var sum = 0, c = 0;
    for (var i = Math.max(1, end - n + 1); i <= end; i++) {
      var b = bars[i], p = bars[i - 1];
      sum += Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close));
      c++;
    }
    return c ? sum / c : 0;
  }

  function pivots(bars, from, to, kind) {
    var out = [];
    for (var i = Math.max(from, PIVOT); i <= Math.min(to, bars.length - 1 - PIVOT); i++) {
      var ok = true;
      for (var k = 1; k <= PIVOT && ok; k++) {
        if (kind === "high") ok = bars[i].high > bars[i - k].high && bars[i].high >= bars[i + k].high;
        else ok = bars[i].low < bars[i - k].low && bars[i].low <= bars[i + k].low;
      }
      if (ok) out.push(i);
    }
    return out;
  }

  function maxAbs(arr, from, to) {
    var m = 0;
    for (var i = Math.max(0, from); i <= to; i++) if (arr[i] != null) m = Math.max(m, Math.abs(arr[i]));
    return m;
  }

  function pct(x) { return Math.round(x * 100) + "%"; }
  function f2(x) { return (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(2); }

  function indicatorsFor(bars) {
    return macd(bars.map(function (b) { return b.close; }));
  }

  /* ---------- real-chart quality filter (Signal Rush standard) ---------- */
  // Rejects flat/choppy junk (<45pt 36-bar range) and freak single-candle spikes.
  function chartQuality(setup) {
    if (!setup || setup.length < QUALITY_BARS) return "short";
    var hi = -Infinity, lo = Infinity;
    var barRanges = new Array(setup.length);
    for (var i = 0; i < setup.length; i++) {
      var b = setup[i];
      if (b.high > hi) hi = b.high;
      if (b.low < lo) lo = b.low;
      barRanges[i] = b.high - b.low;
    }
    var range = hi - lo;
    if (!(range >= MIN_RANGE)) return "low-range";
    barRanges.sort(function (a, b) { return a - b; });
    var median = barRanges[Math.floor(barRanges.length / 2)];
    var maxBar = barRanges[barRanges.length - 1];
    if (maxBar > WICK_SHARE * range || (median > 0 && maxBar > WICK_MEDIAN_MULT * median)) return "freak-wick";
    return "ok";
  }

  /* ---------- MACD setup detectors (decision bar d only) ---------- */
  function detectRegime(bars, ind, d) {
    var m = ind.macd, ref = maxAbs(m, d - 59, d) || 1e-9;
    var sum = 0, flips = 0;
    for (var i = d - 11; i <= d; i++) {
      sum += Math.abs(m[i]);
      if (i > d - 11 && Math.sign(m[i]) !== Math.sign(m[i - 1]) && m[i] !== 0) flips++;
    }
    var avgRatio = sum / 12 / ref, now = m[d] / ref;
    var info = { ref: ref, avgRatio: avgRatio, now: now, flips: flips, macd: m[d] };
    if (avgRatio < 0.3 || Math.abs(now) < 0.15) return { label: "chop", info: info };
    var side = m[d] > 0 ? 1 : -1, same = 0;
    for (var j = d - 9; j <= d; j++) if (Math.sign(m[j]) === side) same++;
    info.same = same;
    if (same < 9) return { label: "chop", info: info };
    return { label: side > 0 ? "bull" : "bear", info: info };
  }

  function crosses(m, s, from, to) {
    var out = [];
    for (var i = Math.max(1, from); i <= to; i++) {
      if (m[i - 1] == null || s[i - 1] == null) continue;
      var a = m[i - 1] - s[i - 1], b = m[i] - s[i];
      if (a <= 0 && b > 0) out.push({ i: i, dir: 1 });
      if (a >= 0 && b < 0) out.push({ i: i, dir: -1 });
    }
    return out;
  }

  function trendContext(ind, d) {
    var m = ind.macd, pos = 0, neg = 0, hi = 0, lo = 0, flips = 0;
    for (var i = d - 39; i <= d; i++) {
      if (m[i] > 0) pos++; else if (m[i] < 0) neg++;
      hi = Math.max(hi, m[i]); lo = Math.min(lo, m[i]);
      if (i > d - 39 && Math.sign(m[i]) !== Math.sign(m[i - 1])) flips++;
    }
    var now = detectRegime(null, ind, d).label;
    if (now === "bull" || now === "bear") return now;
    if (flips >= 3) return "chop";
    if (pos >= 28 && hi >= 2 * Math.abs(lo)) return "bull";
    if (neg >= 28 && Math.abs(lo) >= 2 * hi) return "bear";
    return "chop";
  }

  function detectPullback(bars, ind, d) {
    var reg = { label: trendContext(ind, d) }, m = ind.macd, h = ind.hist, ref = maxAbs(m, d - 59, d) || 1e-9;
    var info = { regime: reg.label, ref: ref };
    if (reg.label === "chop") return { label: "chop", info: info };
    var dir = reg.label === "bull" ? 1 : -1;
    var cs = crosses(m, ind.signal, d - 40, d), last = null;
    for (var k = cs.length - 1; k >= 0; k--) if (cs[k].dir === dir) { last = cs[k]; break; }
    info.cross = last ? last.i : null;
    info.crossDist = last ? Math.abs(m[last.i]) / ref : null;
    var reexp = -1;
    for (var i = d - 2; i <= d; i++) {
      var turned = dir > 0 ? (h[i] > h[i - 1] && h[i - 1] <= h[i - 2]) : (h[i] < h[i - 1] && h[i - 1] >= h[i - 2]);
      if (turned) reexp = i;
    }
    var ext = 0, extI = d - 30;
    for (var j = d - 30; j <= d; j++) if (m[j] * dir > ext) { ext = m[j] * dir; extI = j; }
    var near = Infinity;
    for (var q = extI; q <= d; q++) near = Math.min(near, m[q] * dir);
    info.pullbackDepth = 1 - near / (ext || 1e-9);
    info.nearRatio = near / ref;
    info.reexpand = reexp;
    info.nowRatio = m[d] * dir / ref;
    var close = bars[d].close, e9 = ind.ema9[d], a = atr(bars, d) || 1e-9;
    info.emaDist = (close - e9) * dir / a;
    info.dir = dir;
    if (info.nowRatio > 0.8 && info.emaDist > 1.2 && info.pullbackDepth < 0.3) return { label: "late", info: info };
    var expandingNow = h[d] * dir > h[d - 1] * dir && h[d] * dir > 0;
    var resetAgo = d - (function () {
      var bi = extI, bv = Infinity;
      for (var z = extI; z <= d; z++) if (m[z] * dir < bv) { bv = m[z] * dir; bi = z; }
      return bi;
    })();
    info.resetAgo = resetAgo;
    info.expandingNow = expandingNow;
    if (info.pullbackDepth >= 0.45 && (reexp >= 0 || (expandingNow && resetAgo <= 10)) && info.emaDist > -0.8 && info.emaDist < 1.3) {
      return { label: "green", info: info };
    }
    return { label: "unclear", info: info };
  }

  function detectDivergence(bars, ind, d) {
    var ctx = trendContext(ind, d), m = ind.macd, h = ind.hist;
    var out = { label: "chop", marks: [], info: { regime: ctx } };
    if (ctx === "chop") return out;
    var dir = ctx === "bull" ? 1 : -1, kind = dir > 0 ? "high" : "low";
    var from = d - 50;
    var ps = pivots(bars, from, d, kind);
    var lastExt = d, vLast = dir > 0 ? bars[d].high : bars[d].low;
    for (var q = d - 2; q <= d; q++) {
      var vq = dir > 0 ? bars[q].high : bars[q].low;
      if ((vq - vLast) * dir >= 0) { vLast = vq; lastExt = q; }
    }
    if (lastExt >= d - 2 && (!ps.length || lastExt - ps[ps.length - 1] >= 6)) {
      var isExt = true;
      for (var w = lastExt - 3; w < lastExt; w++) {
        var vw = dir > 0 ? bars[w].high : bars[w].low;
        if ((vw - vLast) * dir > 0) isExt = false;
      }
      if (isExt) ps.push(lastExt);
    }
    if (ps.length < 2) { out.label = "unclear"; return out; }
    var p2 = ps[ps.length - 1];
    if (d - p2 > 8) { out.label = "unclear"; return out; }
    function val(i) { return dir > 0 ? bars[i].high : bars[i].low; }
    function peak(arr, i) {
      var best = -Infinity;
      for (var k = Math.max(0, i - 2); k <= Math.min(arr.length - 1, i + 2); k++) {
        if (arr[k] != null && arr[k] * dir > best) best = arr[k] * dir;
      }
      return best;
    }
    var p1 = -1;
    for (var j = ps.length - 2; j >= 0; j--) { if (p2 - ps[j] >= 8) { p1 = ps[j]; break; } }
    if (p1 < 0) { out.label = "unclear"; return out; }
    var v1 = val(p1), v2 = val(p2);
    var m1 = peak(m, p1), m2 = peak(m, p2);
    function pushPeak(a, b) {
      var best = -Infinity;
      for (var k = Math.max(0, a); k <= Math.min(h.length - 1, b + 2); k++) {
        if (h[k] != null && h[k] * dir > best) best = h[k] * dir;
      }
      return best;
    }
    var opp = pivots(bars, from - 10, p1, dir > 0 ? "low" : "high").filter(function (i) { return i < p1; });
    var hh1 = pushPeak(opp.length ? opp[opp.length - 1] : p1 - 15, p1);
    var hh2 = pushPeak(p1 + 1, p2);
    var newExtreme = (v2 - v1) * dir > 0;
    var pull = 0;
    for (var t = p1 + 1; t < p2; t++) {
      var vt = dir > 0 ? bars[t].low : bars[t].high;
      pull = Math.max(pull, (v1 - vt) * dir);
    }
    out.marks = [{ i: p1, price: v1 }, { i: p2, price: v2 }];
    out.info = { regime: ctx, dir: dir, p1: p1, p2: p2, price1: v1, price2: v2, macd1: m1 * dir, macd2: m2 * dir, hist1: hh1 * dir, hist2: hh2 * dir, newExtreme: newExtreme, pull: pull };
    if (!newExtreme || pull <= 0) { out.label = "unclear"; return out; }
    var macdWeaker = m2 < m1 * 0.8, histWeaker = hh2 < hh1 * 0.85 || hh2 <= 0;
    var macdStronger = m2 >= m1 * 0.95;
    if (macdWeaker && histWeaker) out.label = "div";
    else if (macdStronger && hh2 > 0) out.label = "fuel";
    else out.label = "unclear";
    return out;
  }

  /* ---------- unified VIP table hand classification ---------- */
  // Maps real MNQ 5m tape bar d to: "long" | "short" | "notrade" | "unclear".
  function classifyHand(bars, ind, d) {
    var reg = detectRegime(bars, ind, d);
    var pb = detectPullback(bars, ind, d);
    var dv = detectDivergence(bars, ind, d);
    var st = histState(ind.hist[d], ind.hist[d - 1]);
    var close = bars[d].close, e9 = ind.ema9[d];

    if (reg.label === "chop") {
      return { action: "notrade", tag: "Zero-Line Chop", subtype: "chop", marks: [], info: reg.info };
    }
    if (pb.label === "late") {
      return { action: "notrade", tag: "Late-Chase Trap", subtype: "late", marks: [], info: pb.info };
    }
    if (dv.label === "div") {
      return { action: "notrade", tag: "Momentum Divergence Trap", subtype: "div", marks: dv.marks, info: dv.info };
    }
    if (pb.label === "green") {
      var pdir = pb.info.dir > 0 ? "long" : "short";
      return {
        action: pdir,
        tag: pdir === "long" ? "Bullish Pullback Re-Expansion" : "Bearish Pullback Re-Expansion",
        subtype: "pullback",
        marks: [],
        info: pb.info
      };
    }
    if (reg.label === "bull" && st === "green-up" && close >= e9 && pb.info.emaDist != null && pb.info.emaDist <= 1.2) {
      return {
        action: "long",
        tag: "Bullish Momentum Continuation",
        subtype: "continuation",
        marks: dv.label === "fuel" ? dv.marks : [],
        info: Object.assign({}, reg.info, { emaDist: pb.info.emaDist, dir: 1 })
      };
    }
    if (reg.label === "bear" && st === "red-down" && close <= e9 && pb.info.emaDist != null && pb.info.emaDist <= 1.2) {
      return {
        action: "short",
        tag: "Bearish Momentum Continuation",
        subtype: "continuation",
        marks: dv.label === "fuel" ? dv.marks : [],
        info: Object.assign({}, reg.info, { emaDist: pb.info.emaDist, dir: -1 })
      };
    }
    return { action: "unclear", tag: "", subtype: "unclear", marks: [], info: reg.info };
  }

  /* ---------- real synced CSV tape scanning (no synthetic mode) ---------- */
  function inferStep(bars) {
    if (bars.length < 2) return 300000;
    var counts = {}, best = 0, step = 300000;
    for (var i = 1; i < Math.min(bars.length, 400); i++) {
      var dt = bars[i].time - bars[i - 1].time;
      if (dt <= 0) continue;
      counts[dt] = (counts[dt] || 0) + 1;
      if (counts[dt] > best) { best = counts[dt]; step = dt; }
    }
    return step;
  }

  function tfLabel(step) {
    var m = Math.round(step / 60000);
    if (!m) return "5m";
    return m % 60 === 0 ? (m / 60) + "h" : m + "m";
  }

  function tapeScenarios(bars, opts) {
    opts = opts || {};
    var relaxed = !!opts.relaxedQuality;
    var stride = opts.stride || 6;
    var out = [];
    if (!bars || bars.length < WARMUP + VISIBLE + FORWARD + 2) return out;
    var step = inferStep(bars);
    var ind = indicatorsFor(bars);
    var breaks = [0];
    for (var b = 1; b < bars.length; b++) {
      if (step && bars[b].time - bars[b - 1].time !== step) breaks.push(b);
    }
    breaks.push(bars.length);

    for (var s = 0; s < breaks.length - 1; s++) {
      var from = breaks[s], to = breaks[s + 1];
      for (var d = from + WARMUP + VISIBLE - 1; d + FORWARD < to; d += stride) {
        if (!relaxed) {
          var q = chartQuality(bars.slice(d - QUALITY_BARS + 1, d + 1));
          if (q !== "ok") continue;
        }
        var cls = classifyHand(bars, ind, d);
        if (cls.action === "unclear") continue;
        out.push({
          id: "macd-" + bars[d].time + "-" + d,
          action: cls.action,
          answer: cls.action,
          tag: cls.tag,
          subtype: cls.subtype,
          source: "tape",
          bars: bars,
          ind: ind,
          cut: d,
          start: d - VISIBLE + 1,
          end: d + FORWARD,
          marks: cls.marks || [],
          info: cls.info,
          timeframe: tfLabel(step)
        });
      }
    }
    if (!out.length && !relaxed && !opts.strictQuality) {
      return tapeScenarios(bars, Object.assign({}, opts, { relaxedQuality: true }));
    }
    return out;
  }

  /* ---------- casino wager, streak multiplier & credit settlement ---------- */
  function roundHalf(x) { return Math.round(x * 2) / 2; }

  function streakTierIndex(streak) {
    var s = Math.max(0, Math.floor(Number(streak) || 0));
    var idx = 0;
    for (var i = 0; i < STREAK_TIERS.length; i++) {
      if (s >= STREAK_TIERS[i].minStreak) idx = i;
    }
    return idx;
  }

  function multiplierForStreak(streak) {
    return STREAK_TIERS[streakTierIndex(streak)].mult;
  }

  function potentialPayout(wager, streak) {
    var w = WAGERS.indexOf(Number(wager)) >= 0 ? Number(wager) : WAGERS[0];
    return roundHalf(w * multiplierForStreak(streak));
  }

  function resolveCall(hand, pick, wager, streak) {
    var s = Math.max(0, Math.floor(Number(streak) || 0));
    var mult = multiplierForStreak(s);
    if (pick === "fold") {
      return {
        outcome: "fold",
        correct: null,
        pick: "fold",
        answer: hand ? hand.action : null,
        wager: 0,
        multiplier: mult,
        delta: 0,
        nextStreak: s
      };
    }
    var w = WAGERS.indexOf(Number(wager)) >= 0 ? Number(wager) : WAGERS[0];
    var correct = !!(hand && pick === hand.action);
    return {
      outcome: correct ? "win" : "loss",
      correct: correct,
      pick: pick,
      answer: hand ? hand.action : null,
      wager: w,
      multiplier: mult,
      delta: correct ? roundHalf(w * mult) : -w,
      nextStreak: correct ? s + 1 : 0
    };
  }

  // Splits a credit delta (possibly .5 from 1.5x streak payouts) into whole credits for the
  // integer rush_player ledger plus 0 or 1 saved half-credit chips on this device.
  function splitHalves(amount, savedHalves) {
    var prev = savedHalves === 1 ? 1 : 0;
    var totalHalves = prev + Math.round(amount * 2);
    var whole = Math.floor(totalHalves / 2);
    var halves = totalHalves - whole * 2;
    return { whole: whole, halves: halves };
  }

  function fmtCredits(n) {
    var v = roundHalf(Number(n) || 0);
    var sign = v > 0 ? "+" : v < 0 ? "−" : "";
    return sign + (Math.abs(v) % 1 === 0 ? String(Math.abs(v)) : Math.abs(v).toFixed(1));
  }

  /* ---------- readout & debrief ---------- */
  function readout(sc) {
    var d = sc.cut, ind = sc.ind, b = sc.bars[d];
    var m = ind.macd[d], s = ind.signal[d], h = ind.hist[d], hp = ind.hist[d - 1], e9 = ind.ema9[d];
    var st = histState(h, hp);
    return {
      macd: m,
      signal: s,
      hist: h,
      histState: st,
      histLabel: histStateLabel(st),
      zeroLine: m > 0 ? "MACD above 0" : m < 0 ? "MACD below 0" : "MACD at 0.00",
      vsEma9: b.close > e9 ? "Above" : b.close < e9 ? "Below" : "At 9 EMA",
      ema9: e9,
      close: b.close
    };
  }

  function forwardMove(sc) {
    var a = sc.bars[sc.cut].close;
    var b = sc.bars[Math.min(sc.end, sc.bars.length - 1)].close;
    return b - a;
  }

  function debrief(sc) {
    var ind = sc.ind, d = sc.cut, m = ind.macd, h = ind.hist, info = sc.info || {}, mv = forwardMove(sc);
    var fwd = "Next " + (sc.end - d) + " bars: price moved " + (mv >= 0 ? "+" : "−") + Math.abs(mv).toFixed(2) + " pts.";
    var st = histState(h[d], h[d - 1]);
    var lines = [];
    if (sc.subtype === "chop") {
      lines.push("MACD sat at " + f2(m[d]) + ", hugging the 0.00 zero line" + (info.flips ? " (" + info.flips + "× flips in 12 bars)" : "") + " — classic zero-line chop. Calling NO TRADE preserves bankroll and builds your streak.");
    } else if (sc.subtype === "late") {
      lines.push("MACD was stretched to " + pct(info.nowRatio || 0) + " of its recent extreme" + (info.emaDist != null ? " with price " + info.emaDist.toFixed(1) + " ATR from EMA 9" : "") + " — late-chase trap, so NO TRADE is the disciplined call.");
    } else if (sc.subtype === "div") {
      lines.push("Price printed a new swing extreme while MACD momentum faded (" + f2(info.macd1 || 0) + " → " + f2(info.macd2 || 0) + ") — divergence trap, stand down with NO TRADE.");
    } else if (sc.subtype === "pullback") {
      lines.push("MACD pulled back " + pct(info.pullbackDepth || 0) + " toward zero inside a " + (sc.action === "long" ? "bullish" : "bearish") + " regime and histogram re-expanded (" + histStateLabel(st) + ") — high-probability " + (sc.action === "long" ? "BUY / LONG" : "SELL / SHORT") + ".");
    } else {
      lines.push("MACD held firmly " + (sc.action === "long" ? "above" : "below") + " 0.00 (" + f2(m[d]) + ") with expanding histogram (" + f2(h[d]) + ") and price aligned with EMA 9 — clean " + (sc.action === "long" ? "BUY / LONG" : "SELL / SHORT") + " continuation.");
    }
    lines.push(fwd);
    return lines;
  }

  return {
    FAST: FAST, SLOW: SLOW, SIGNAL: SIGNAL, EMA_PRICE: EMA_PRICE,
    WARMUP: WARMUP, VISIBLE: VISIBLE, FORWARD: FORWARD,
    QUALITY_BARS: QUALITY_BARS, MIN_RANGE: MIN_RANGE, WICK_SHARE: WICK_SHARE, WICK_MEDIAN_MULT: WICK_MEDIAN_MULT,
    WAGERS: WAGERS, STREAK_TIERS: STREAK_TIERS, ACTIONS: ACTIONS,
    ema: ema, macd: macd, histState: histState, histStates: histStates, histStateLabel: histStateLabel,
    atr: atr, indicatorsFor: indicatorsFor,
    chartQuality: chartQuality,
    detectRegime: detectRegime, detectPullback: detectPullback, detectDivergence: detectDivergence,
    classifyHand: classifyHand,
    inferStep: inferStep, tfLabel: tfLabel,
    tapeScenarios: tapeScenarios,
    roundHalf: roundHalf, streakTierIndex: streakTierIndex, multiplierForStreak: multiplierForStreak,
    potentialPayout: potentialPayout, resolveCall: resolveCall, splitHalves: splitHalves, fmtCredits: fmtCredits,
    readout: readout, forwardMove: forwardMove, debrief: debrief
  };
});
