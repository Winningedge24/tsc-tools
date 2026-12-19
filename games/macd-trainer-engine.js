(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MacdTrainerEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var FAST = 12, SLOW = 26, SIGNAL = 9, EMA_PRICE = 9;
  var WARMUP = 60;     // hidden warm-up bars before the visible chart
  var VISIBLE = 72;    // bars shown at decision time
  var FORWARD = 10;    // bars revealed after the answer
  var PIVOT = 3;       // swing pivot half-width

  /* ---------- indicator math (standard MACD 12, 26, 9) ---------- */
  // EMA seeded with the SMA of the first period values (TradingView ta.ema convention).
  function ema(values, period) {
    var out = new Array(values.length).fill(null);
    if (values.length < period) return out;
    var k = 2 / (period + 1), sum = 0;
    for (var i = 0; i < period; i++) sum += values[i];
    var prev = sum / period;
    out[period - 1] = prev;
    for (var j = period; j < values.length; j++) { prev = values[j] * k + prev * (1 - k); out[j] = prev; }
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

  function atr(bars, end, n) {
    n = n || 14;
    var sum = 0, c = 0;
    for (var i = Math.max(1, end - n + 1); i <= end; i++) {
      var b = bars[i], p = bars[i - 1];
      sum += Math.max(b.high - b.low, Math.abs(b.high - p.close), Math.abs(b.low - p.close)); c++;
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
  function f2(x) { return (x >= 0 ? "+" : "\u2212") + Math.abs(x).toFixed(2); }

  /* ---------- detectors (use bars/indicators up to the decision bar d only) ---------- */
  function indicatorsFor(bars) { return macd(bars.map(function (b) { return b.close; })); }

  // Drill 1: regime from zero-line position of the MACD line.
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

  // Trend context for Drills 2 & 3: which side of zero MACD lived on over the last 40 bars.
  // A pullback or a fading (diverging) push can sit near zero, so the recent regime alone is too strict.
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

  // Drill 2: pullback re-expansion vs late chase vs chop / wrong side.
  function detectPullback(bars, ind, d) {
    var reg = { label: trendContext(ind, d) }, m = ind.macd, h = ind.hist, ref = maxAbs(m, d - 59, d) || 1e-9;
    var info = { regime: reg.label, ref: ref };
    if (reg.label === "chop") return { label: "chop", info: info };
    var dir = reg.label === "bull" ? 1 : -1;
    var cs = crosses(m, ind.signal, d - 40, d), last = null;
    for (var k = cs.length - 1; k >= 0; k--) if (cs[k].dir === dir) { last = cs[k]; break; }
    info.cross = last ? last.i : null;
    var crossDist = last ? Math.abs(m[last.i]) / ref : null;
    info.crossDist = crossDist;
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
    var resetAgo = d - (function () { var bi = extI, bv = Infinity; for (var z = extI; z <= d; z++) if (m[z] * dir < bv) { bv = m[z] * dir; bi = z; } return bi; })();
    info.resetAgo = resetAgo;
    info.expandingNow = expandingNow;
    if (expandingNow && resetAgo <= 14 && info.pullbackDepth >= 0.45 && info.nearRatio < 0.5 && info.nowRatio < 0.75 && info.nowRatio > 0.1) return { label: "green", info: info };
    if (crossDist != null && crossDist > 0.7 && d - last.i <= 8) return { label: "late", info: info };
    return { label: "unclear", info: info };
  }

  // Drill 3: price-vs-MACD divergence at the decision bar.
  // Compare the latest confirmed swing with the previous swing of the same kind.
  // Momentum at a swing = strongest MACD-line / histogram reading within 2 bars of it (in trend direction).
  function detectDivergence(bars, ind, d) {
    var ctx = trendContext(ind, d), m = ind.macd, h = ind.hist;
    var out = { label: "chop", marks: [], info: { regime: ctx } };
    if (ctx === "chop") return out;
    var dir = ctx === "bull" ? 1 : -1, kind = dir > 0 ? "high" : "low";
    var from = d - 50;
    var ps = pivots(bars, from, d, kind);
    // include a just-printed extreme (not yet pivot-confirmed) if it is the highest/lowest of the last 3 bars
    var lastExt = d, vLast = dir > 0 ? bars[d].high : bars[d].low;
    for (var q = d - 2; q <= d; q++) { var vq = dir > 0 ? bars[q].high : bars[q].low; if ((vq - vLast) * dir >= 0) { vLast = vq; lastExt = q; } }
    if (lastExt >= d - 2 && (!ps.length || lastExt - ps[ps.length - 1] >= 6)) {
      var isExt = true;
      for (var w = lastExt - 3; w < lastExt; w++) { var vw = dir > 0 ? bars[w].high : bars[w].low; if ((vw - vLast) * dir > 0) isExt = false; }
      if (isExt) ps.push(lastExt);
    }
    if (ps.length < 2) { out.label = "unclear"; return out; }
    var p2 = ps[ps.length - 1];
    if (d - p2 > 8) { out.label = "unclear"; return out; }
    function val(i) { return dir > 0 ? bars[i].high : bars[i].low; }
    function peak(arr, i) { var best = -Infinity; for (var k = Math.max(0, i - 2); k <= Math.min(arr.length - 1, i + 2); k++) if (arr[k] != null && arr[k] * dir > best) best = arr[k] * dir; return best; }
    // previous swing: the strongest momentum swing before p2 that is separated by a pullback
    var p1 = -1;
    for (var j = ps.length - 2; j >= 0; j--) { if (p2 - ps[j] >= 8) { p1 = ps[j]; break; } }
    if (p1 < 0) { out.label = "unclear"; return out; }
    var v1 = val(p1), v2 = val(p2);
    var m1 = peak(m, p1), m2 = peak(m, p2);
    // histogram momentum of each push = strongest trend-direction histogram bar during the push into the swing
    function pushPeak(a, b) { var best = -Infinity; for (var k = Math.max(0, a); k <= Math.min(h.length - 1, b + 2); k++) if (h[k] != null && h[k] * dir > best) best = h[k] * dir; return best; }
    var opp = pivots(bars, from - 10, p1, dir > 0 ? "low" : "high").filter(function (i) { return i < p1; });
    var hh1 = pushPeak(opp.length ? opp[opp.length - 1] : p1 - 15, p1);
    var hh2 = pushPeak(p1 + 1, p2);
    var newExtreme = (v2 - v1) * dir > 0;
    // price must have pulled back between the swings
    var pull = 0;
    for (var t = p1 + 1; t < p2; t++) { var vt = dir > 0 ? bars[t].low : bars[t].high; pull = Math.max(pull, (v1 - vt) * dir); }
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

  var DRILLS = {
    d1: { id: "d1", name: "Drill 1 \u00b7 Regime & Chop Filter", short: "Regime & Chop",
      lesson: "Above zero = long bias, below zero = short bias, hugging zero = chop. Stand down in chop.",
      choices: [
        { id: "bull", label: "Bullish Regime (Look Long)", key: "1", tone: "long" },
        { id: "bear", label: "Bearish Regime (Look Short)", key: "2", tone: "short" },
        { id: "chop", label: "Zero-Line Chop (Stand Down)", key: "3", tone: "standdown" }] },
    d2: { id: "d2", name: "Drill 2 \u00b7 Pullback vs. Late Chase", short: "Pullback vs Chase",
      lesson: "Best entries happen when MACD resets toward zero and re-expands. Skip late crossovers at extremes.",
      choices: [
        { id: "green", label: "Green Light \u00b7 Pullback", key: "1", tone: "long" },
        { id: "late", label: "Late Chase \u00b7 Skip", key: "2", tone: "standdown" },
        { id: "chop", label: "Chop / Wrong Side \u00b7 Skip", key: "3", tone: "standdown" }] },
    d3: { id: "d3", name: "Drill 3 \u00b7 Divergence Warning", short: "Divergence",
      lesson: "Divergence means momentum is fading \u2014 stop chasing and tighten up, don't blindly guess a top.",
      choices: [
        { id: "fuel", label: "Fuel Still Strong (Trend Intact)", key: "1", tone: "long" },
        { id: "div", label: "Divergence Warning (Stand Down / Protect)", key: "2", tone: "standdown" },
        { id: "chop", label: "Chop / No Edge (Skip)", key: "3", tone: "standdown" }] }
  };
  DRILLS.mix = { id: "mix", name: "Pro Mix \u00b7 All 3 Drills", short: "Pro Mix", lesson: "Mixed setups: decide which MACD question applies first, then read the zero line, histogram slope and swings.", choices: [] };

  function detect(drill, bars, ind, d) {
    if (drill === "d1") return detectRegime(bars, ind, d);
    if (drill === "d2") return detectPullback(bars, ind, d);
    return detectDivergence(bars, ind, d);
  }

  /* ---------- deterministic synthetic scenarios ---------- */
  function rng(seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  function r2(x) { return Math.round(x * 100) / 100; }
  function barsFromDrifts(drifts, seed, start, t0) {
    var r = rng(seed), bars = [], prev = start;
    for (var i = 0; i < drifts.length; i++) {
      var open = prev, close = open + drifts[i] + (r() - 0.5) * 3.0;
      var high = Math.max(open, close) + 0.8 + r() * 3.2, low = Math.min(open, close) - 0.8 - r() * 3.2;
      bars.push({ time: t0 + i * 300000, open: r2(open), high: r2(high), low: r2(low), close: r2(close) });
      prev = close;
    }
    return bars;
  }
  function seg(list, n, drift) { for (var i = 0; i < n; i++) list.push(typeof drift === "function" ? drift(i, n) : drift); return list; }

  var T0 = Date.UTC(2026, 10, 2, 14, 30);
  var RECIPES = [
    { id: "d1-bull-1", drill: "d1", want: "bull", seed: 11, title: "Steady uptrend above zero", build: function (L) { seg(L, 70, 0.2); seg(L, 62, 3.2); seg(L, 10, 2.6); } },
    { id: "d1-bull-2", drill: "d1", want: "bull", seed: 12, title: "Uptrend with shallow dips", build: function (L) { seg(L, 66, 0); seg(L, 30, 3.6); seg(L, 8, -2.2); seg(L, 28, 3.4); seg(L, 10, 2.2); } },
    { id: "d1-bear-1", drill: "d1", want: "bear", seed: 13, title: "Steady downtrend below zero", build: function (L) { seg(L, 70, -0.2); seg(L, 62, -3.1); seg(L, 10, -2.5); } },
    { id: "d1-bear-2", drill: "d1", want: "bear", seed: 14, title: "Downtrend with weak bounces", build: function (L) { seg(L, 66, 0); seg(L, 30, -3.5); seg(L, 8, 2.1); seg(L, 28, -3.3); seg(L, 10, -2.2); } },
    { id: "d1-chop-1", drill: "d1", want: "chop", seed: 15, title: "Sideways range around zero", build: function (L) { seg(L, 60, 0); seg(L, 82, function (i) { return Math.sin(i / 3.2) * 4.2; }); } },
    { id: "d1-chop-2", drill: "d1", want: "chop", seed: 16, title: "Tight chop, MACD hugging zero", build: function (L) { seg(L, 60, 0); seg(L, 82, function (i) { return Math.sin(i / 2.1) * 3.0 + Math.cos(i / 5.3) * 1.5; }); } },
    { id: "d1-chop-3", drill: "d1", want: "chop", seed: 17, title: "Trend faded into zero-line chop", build: function (L) { seg(L, 50, 0); seg(L, 30, 3.0); seg(L, 62, function (i) { return Math.sin(i / 2.8) * 3.8; }); } },
    { id: "d2-green-1", drill: "d2", want: "green", seed: 21, title: "Uptrend pullback resets MACD", build: function (L) { seg(L, 60, 0); seg(L, 40, 3.4); seg(L, 16, -2.6); seg(L, 4, 3.6); seg(L, 12, 3.4); seg(L, 10, 3.0); } },
    { id: "d2-green-2", drill: "d2", want: "green", seed: 22, offset: -2, title: "Downtrend pullback resets MACD", build: function (L) { seg(L, 60, 0); seg(L, 40, -3.4); seg(L, 16, 2.6); seg(L, 4, -3.6); seg(L, 12, -3.4); seg(L, 10, -3.0); } },
    { id: "d2-green-3", drill: "d2", want: "green", seed: 23, offset: 4, title: "Second pullback in an uptrend", build: function (L) { seg(L, 56, 0); seg(L, 30, 3.2); seg(L, 12, -2.4); seg(L, 16, 3.2); seg(L, 13, -2.6); seg(L, 5, 3.8); seg(L, 10, 3.0); } },
    { id: "d2-late-1", drill: "d2", want: "late", seed: 24, title: "Extended uptrend, MACD stretched", build: function (L) { seg(L, 60, 0); seg(L, 72, 3.6); seg(L, 10, 3.8); } },
    { id: "d2-late-2", drill: "d2", want: "late", seed: 25, title: "Extended selloff, MACD at lows", build: function (L) { seg(L, 60, 0); seg(L, 72, -3.6); seg(L, 10, -3.8); } },
    { id: "d2-late-3", drill: "d2", want: "late", seed: 26, title: "Accelerating late leg up", build: function (L) { seg(L, 62, 0); seg(L, 40, 2.2); seg(L, 30, function (i) { return 2.5 + i * 0.18; }); seg(L, 10, 6.0); } },
    { id: "d2-chop-1", drill: "d2", want: "chop", seed: 27, title: "Crossover inside sideways chop", build: function (L) { seg(L, 60, 0); seg(L, 82, function (i) { return Math.sin(i / 3.0) * 4.0; }); } },
    { id: "d2-chop-2", drill: "d2", want: "chop", seed: 28, title: "Whipsaw range, no trend side", build: function (L) { seg(L, 58, 0); seg(L, 84, function (i) { return Math.sin(i / 2.4) * 3.4 + Math.sin(i / 6.1) * 2.0; }); } },
    { id: "d3-div-1", drill: "d3", want: "div", seed: 31, title: "Higher high on weaker MACD", build: function (L) { seg(L, 58, 0); seg(L, 36, 4.2); seg(L, 12, -3.2); seg(L, 22, 2.3); seg(L, 4, -1.2); seg(L, 10, -2.6); } },
    { id: "d3-div-2", drill: "d3", want: "div", seed: 32, title: "Lower low on weaker MACD", build: function (L) { seg(L, 58, 0); seg(L, 36, -4.2); seg(L, 12, 3.2); seg(L, 22, -2.3); seg(L, 4, 1.2); seg(L, 10, 2.6); } },
    { id: "d3-fuel-1", drill: "d3", want: "fuel", seed: 33, title: "Higher high confirmed by MACD", build: function (L) { seg(L, 58, 0); seg(L, 30, 3.0); seg(L, 10, -2.4); seg(L, 30, 3.8); seg(L, 4, 1.0); seg(L, 10, 3.2); } },
    { id: "d3-fuel-2", drill: "d3", want: "fuel", seed: 34, title: "Lower low confirmed by MACD", build: function (L) { seg(L, 58, 0); seg(L, 30, -3.0); seg(L, 10, 2.4); seg(L, 30, -3.8); seg(L, 4, -1.0); seg(L, 10, -3.2); } },
    { id: "d3-chop-1", drill: "d3", want: "chop", seed: 35, title: "Range swings with no momentum edge", build: function (L) { seg(L, 60, 0); seg(L, 82, function (i) { return Math.sin(i / 3.4) * 4.4; }); } },
    { id: "d3-chop-2", drill: "d3", want: "chop", seed: 36, title: "Flat chop, swings mean little", build: function (L) { seg(L, 60, 0); seg(L, 82, function (i) { return Math.sin(i / 2.6) * 3.2 + Math.cos(i / 7.0) * 1.8; }); } }
  ];

  function buildScenario(recipe) {
    var L = [];
    recipe.build(L);
    if (recipe.offset > 0) L = L.slice(recipe.offset);
    if (recipe.offset < 0) L = Array(-recipe.offset).fill(L[0]).concat(L);
    var need = WARMUP + VISIBLE + FORWARD;
    while (L.length < need) L.push(0);
    L = L.slice(0, need);
    var bars = barsFromDrifts(L, recipe.seed, 18500, T0);
    var ind = indicatorsFor(bars);
    var d = WARMUP + VISIBLE - 1;
    var det = detect(recipe.drill, bars, ind, d);
    return { id: recipe.id, drill: recipe.drill, answer: recipe.want, detected: det.label, title: recipe.title,
      source: "scenario", bars: bars, ind: ind, cut: d, start: WARMUP, end: need - 1, marks: det.marks || [], info: det.info,
      timeframe: "5m" };
  }
  var cache = null;
  function scenarios() { if (!cache) cache = RECIPES.map(buildScenario); return cache; }

  /* ---------- live tape ---------- */
  function inferStep(bars) {
    var counts = {}, best = 0, step = 0;
    for (var i = 1; i < bars.length; i++) { var dd = bars[i].time - bars[i - 1].time; if (!(dd > 0)) continue; counts[dd] = (counts[dd] || 0) + 1; if (counts[dd] > best) { best = counts[dd]; step = dd; } }
    return step;
  }
  function tfLabel(step) {
    var m = Math.round(step / 60000);
    if (!m) return "tape";
    return m % 60 === 0 ? (m / 60) + "h" : m + "m";
  }
  function tapeScenarios(bars, drill) {
    var step = inferStep(bars), out = [], drills = drill === "mix" ? ["d1", "d2", "d3"] : [drill];
    if (bars.length < WARMUP + VISIBLE + FORWARD + 5) return out;
    var ind = indicatorsFor(bars);
    var breaks = [0];
    for (var b = 1; b < bars.length; b++) if (step && bars[b].time - bars[b - 1].time !== step) breaks.push(b);
    breaks.push(bars.length);
    for (var s = 0; s < breaks.length - 1; s++) {
      var from = breaks[s], to = breaks[s + 1];
      for (var d = from + WARMUP + VISIBLE - 1; d + FORWARD < to; d += 6) {
        for (var k = 0; k < drills.length; k++) {
          var det = detect(drills[k], bars, ind, d);
          if (det.label === "unclear") continue;
          out.push({ id: "tape-" + drills[k] + "-" + d, drill: drills[k], answer: det.label, detected: det.label, title: "Live tape setup",
            source: "tape", bars: bars, ind: ind, cut: d, start: d - VISIBLE + 1, end: d + FORWARD, marks: det.marks || [], info: det.info, timeframe: tfLabel(step) });
        }
      }
    }
    return out;
  }

  /* ---------- debrief ---------- */
  function forwardMove(sc) {
    var a = sc.bars[sc.cut].close, b = sc.bars[Math.min(sc.end, sc.bars.length - 1)].close;
    return b - a;
  }
  function debrief(sc) {
    var ind = sc.ind, d = sc.cut, m = ind.macd, h = ind.hist, info = sc.info || {}, mv = forwardMove(sc);
    var fwd = "Next " + (sc.end - d) + " bars: price moved " + (mv >= 0 ? "+" : "\u2212") + Math.abs(mv).toFixed(2) + " pts.";
    var lines = [], st = histState(h[d], h[d - 1]);
    var stateName = { "green-up": "bright green (expanding up)", "green-fade": "muted green (fading)", "red-down": "bright red (expanding down)", "red-fade": "muted red (fading)" }[st];
    if (sc.drill === "d1") {
      if (sc.answer === "bull") lines.push("MACD line sat at " + f2(m[d]) + ", above the 0.00 zero line, and stayed positive for most of the last 10 bars \u2014 bullish regime, look for longs on pullbacks.");
      else if (sc.answer === "bear") lines.push("MACD line sat at " + f2(m[d]) + ", below the 0.00 zero line, and stayed negative for most of the last 10 bars \u2014 bearish regime, look for shorts on pullbacks.");
      else lines.push("MACD line is at " + f2(m[d]) + ", only " + pct(Math.abs(info.now || 0)) + " of its recent peak distance from zero" + (info.flips ? ", and it flipped sides " + info.flips + "\u00d7 in the last 12 bars" : "") + " \u2014 hugging zero means chop, so stand down.");
      lines.push("Histogram at the decision bar was " + stateName + " (" + f2(h[d]) + ").");
    } else if (sc.drill === "d2") {
      if (sc.answer === "green") lines.push("MACD reset " + (info.pullbackDepth >= 0.97 ? "all the way back to the zero line" : pct(info.pullbackDepth || 0) + " of the way toward zero") + " inside the " + (info.dir > 0 ? "uptrend" : "downtrend") + ", then the histogram turned back to expanding \u2014 a trend-pullback re-expansion.");
      else if (sc.answer === "late") lines.push("MACD was stretched to " + pct(info.nowRatio || 0) + " of its recent extreme" + (info.emaDist != null ? " with price " + info.emaDist.toFixed(1) + " ATR from the 9 EMA" : "") + " \u2014 a late chase after the move already ran.");
      else lines.push("MACD kept crossing back and forth around zero \u2014 no trend side to pull back within, so any crossover here is noise.");
      lines.push("Histogram at the decision bar was " + stateName + "; MACD line " + f2(m[d]) + ".");
    } else {
      if ((sc.answer === "div" || sc.answer === "fuel") && info.p1 != null) {
        var up = info.dir > 0, dp = Math.abs(info.price2 - info.price1);
        var hm = info.hist1 ? 1 - Math.abs(info.hist2) / Math.abs(info.hist1) : 0;
        var mm = info.macd1 ? 1 - Math.abs(info.macd2) / Math.abs(info.macd1) : 0;
        if (sc.answer === "div") lines.push("Price made a " + (up ? "higher high" : "lower low") + " (" + (up ? "+" : "\u2212") + dp.toFixed(2) + " pts) while the MACD line made a " + pct(mm) + " weaker " + (up ? "peak" : "trough") + " and the histogram " + pct(hm) + " weaker \u2014 classic " + (up ? "bearish" : "bullish") + " divergence: stop chasing and protect, don't blindly fade.");
        else lines.push("Price made a " + (up ? "higher high" : "lower low") + " (" + (up ? "+" : "\u2212") + dp.toFixed(2) + " pts) and MACD confirmed with an equal or stronger " + (up ? "peak" : "trough") + " \u2014 momentum still supports the trend.");
      } else lines.push("MACD stayed near zero with overlapping swings \u2014 no trend and no meaningful divergence to act on.");
      lines.push("Histogram at the decision bar was " + stateName + "; MACD line " + f2(m[d]) + ".");
    }
    lines.push(fwd);
    return lines;
  }

  /* ---------- scoring / stats ---------- */
  function emptyStats() {
    return { answered: 0, correct: 0, streak: 0, best: 0, trapsAvoided: 0,
      drills: { d1: { answered: 0, correct: 0 }, d2: { answered: 0, correct: 0 }, d3: { answered: 0, correct: 0 } } };
  }
  var TRAPS = { d1: ["chop"], d2: ["late", "chop"], d3: ["div", "chop"] };
  var MASTER_MIN = 6, MASTER_ACC = 0.8;
  function isMastered(ds) { return !!ds && ds.answered >= MASTER_MIN && ds.correct / ds.answered >= MASTER_ACC; }
  function record(stats, sc, choice) {
    var s = JSON.parse(JSON.stringify(stats || emptyStats()));
    var ok = choice === sc.answer;
    s.answered++; s.drills[sc.drill].answered++;
    if (ok) {
      s.correct++; s.drills[sc.drill].correct++; s.streak++; s.best = Math.max(s.best, s.streak);
      if (TRAPS[sc.drill].indexOf(sc.answer) >= 0) s.trapsAvoided++;
    } else s.streak = 0;
    return { stats: s, correct: ok };
  }
  function accuracy(s) { return s.answered ? s.correct / s.answered : 0; }
  function mastered(s) { return ["d1", "d2", "d3"].filter(function (k) { return isMastered(s.drills[k]); }); }

  return { FAST: FAST, SLOW: SLOW, SIGNAL: SIGNAL, WARMUP: WARMUP, VISIBLE: VISIBLE, FORWARD: FORWARD,
    ema: ema, macd: macd, histState: histState, histStates: histStates, atr: atr, pivots: pivots,
    detectRegime: detectRegime, detectPullback: detectPullback, detectDivergence: detectDivergence, detect: detect, trendContext: trendContext,
    DRILLS: DRILLS, RECIPES: RECIPES, scenarios: scenarios, buildScenario: buildScenario, tapeScenarios: tapeScenarios, inferStep: inferStep, tfLabel: tfLabel,
    debrief: debrief, emptyStats: emptyStats, record: record, accuracy: accuracy, mastered: mastered, isMastered: isMastered };
});
