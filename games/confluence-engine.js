(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ConfluenceEngine = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var CREDIT_RULES = Object.freeze({
    WRONG_FIRST_READ: -5,
    PROBABILITY_CORRECT: 1,
    REPLAY_CORRECT: 2
  });

  var INDICATORS = Object.freeze([
    {
      id: "ema",
      name: "EMA 9",
      shortName: "EMA",
      family: "trend",
      unlockAt: 0,
      starter: true,
      subtitle: "Price vs Moving Average",
      overlapGroup: "moving-average",
      role: "Shows the short-term trend direction by smoothing recent closing prices."
    },
    {
      id: "macd",
      name: "MACD",
      shortName: "MACD",
      family: "momentum",
      unlockAt: 0,
      starter: true,
      subtitle: "Lines & Histogram",
      overlapGroup: "moving-average",
      role: "Tracks momentum shifts using the gap between two moving averages."
    },
    {
      id: "rsi",
      name: "RSI (14)",
      shortName: "RSI",
      family: "momentum",
      unlockAt: 0,
      starter: true,
      subtitle: "30 / 50 / 70 Oscillator",
      overlapGroup: "momentum-oscillator",
      role: "Measures how strong recent up moves are compared to recent down moves."
    },
    {
      id: "volume",
      name: "Volume",
      shortName: "VOL",
      family: "participation",
      unlockAt: 5,
      starter: false,
      subtitle: "Participation vs Avg",
      overlapGroup: "participation",
      role: "Measures how many contracts or shares are backing a price move — independent of price-only formulas."
    },
    {
      id: "vwap",
      name: "VWAP",
      shortName: "VWAP",
      family: "trend",
      unlockAt: 10,
      starter: false,
      subtitle: "Session Fair Value",
      overlapGroup: "session-average",
      role: "Shows the volume-weighted average price of the session, often used as institutional fair value."
    },
    {
      id: "sr",
      name: "Support & Resistance",
      shortName: "S/R",
      family: "structure",
      unlockAt: 15,
      starter: false,
      subtitle: "Key Price Zones",
      overlapGroup: "price-structure",
      role: "Marks price areas where buyers or sellers previously stepped in — pure price structure, not a lagging math formula."
    },
    {
      id: "dmi",
      name: "DMI / ADX",
      shortName: "DMI",
      family: "trend",
      unlockAt: 20,
      starter: false,
      subtitle: "+DI / -DI / Trend Strength",
      overlapGroup: "trend-strength",
      role: "Measures whether a real trend exists (ADX) and whether buyers (+DI) or sellers (-DI) are stronger."
    }
  ]);

  var INDICATOR_MAP = {};
  INDICATORS.forEach(function (ind) { INDICATOR_MAP[ind.id] = ind; });

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function pick(arr, rng) {
    var r = typeof rng === "function" ? rng() : Math.random();
    return arr[Math.floor(clamp(r, 0, 0.999999) * arr.length)];
  }

  function jitter(rng, amp) {
    var r = typeof rng === "function" ? rng() : Math.random();
    return (r - 0.5) * 2 * amp;
  }

  function getUnlockedIndicators(mastery) {
    var m = Math.max(0, Math.floor(Number(mastery) || 0));
    return INDICATORS.filter(function (ind) { return m >= ind.unlockAt; });
  }

  function getUnlockProgress(mastery) {
    var m = Math.max(0, Math.floor(Number(mastery) || 0));
    var unlocked = getUnlockedIndicators(m);
    var next = INDICATORS.find(function (ind) { return m < ind.unlockAt; }) || null;
    var prevThreshold = 0;
    if (next) {
      for (var i = 0; i < INDICATORS.length; i++) {
        if (INDICATORS[i].unlockAt < next.unlockAt) prevThreshold = INDICATORS[i].unlockAt;
      }
    }
    return {
      mastery: m,
      unlocked: unlocked,
      unlockedIds: unlocked.map(function (i) { return i.id; }),
      total: INDICATORS.length,
      nextIndicator: next,
      remaining: next ? Math.max(0, next.unlockAt - m) : 0,
      progressPct: next
        ? Math.round(clamp((m - prevThreshold) / Math.max(1, next.unlockAt - prevThreshold), 0, 1) * 100)
        : 100
    };
  }

  function resolveActiveIndicatorIds(mastery, enabledExtras) {
    var unlockedIds = getUnlockedIndicators(mastery).map(function (i) { return i.id; });
    var starter = ["ema", "macd", "rsi"];
    var extras = Array.isArray(enabledExtras) ? enabledExtras : [];
    var out = starter.slice();
    extras.forEach(function (id) {
      if (out.indexOf(id) === -1 && unlockedIds.indexOf(id) !== -1) {
        out.push(id);
      }
    });
    return out;
  }

  function classifySignal(reels) {
    if (!Array.isArray(reels) || !reels.length) return "mixed";
    var bull = 0, bear = 0, neutral = 0;
    for (var i = 0; i < reels.length; i++) {
      var c = reels[i].condition;
      if (c === "bullish") bull++;
      else if (c === "bearish") bear++;
      else neutral++;
    }
    var n = reels.length;
    if (bull === n) return "bullish";
    if (bear === n) return "bearish";
    if (n >= 4 && bear === 0 && bull / n >= 0.75) return "bullish";
    if (n >= 4 && bull === 0 && bear / n >= 0.75) return "bearish";
    return "mixed";
  }

  function makeEmaData(condition, rng) {
    var candles = [];
    var ema = [];
    var base = condition === "bullish" ? 34 : condition === "bearish" ? 68 : 50;
    var p = base;
    for (var i = 0; i < 14; i++) {
      var drift = condition === "bullish" ? 2.4 : condition === "bearish" ? -2.4 : (i % 2 === 0 ? 3.2 : -3.2);
      var o = p;
      var c = clamp(o + drift + jitter(rng, 2.2), 14, 86);
      var h = clamp(Math.max(o, c) + 1.5 + Math.abs(jitter(rng, 2.5)), 16, 92);
      var l = clamp(Math.min(o, c) - 1.5 - Math.abs(jitter(rng, 2.5)), 8, 84);
      candles.push({ o: +o.toFixed(1), h: +h.toFixed(1), l: +l.toFixed(1), c: +c.toFixed(1) });
      p = c;
    }
    var avg = candles[0].c;
    for (var j = 0; j < candles.length; j++) {
      avg = avg * 0.68 + candles[j].c * 0.32;
      var offset = condition === "bullish" ? -5.5 : condition === "bearish" ? 5.5 : 0;
      ema.push(+clamp(avg + offset, 12, 88).toFixed(1));
    }
    var variantText = condition === "bullish"
      ? {
          status: "Price above rising EMA",
          explanation: "Candles are holding above a smooth, rising EMA 9 line. For beginners, this shows buyers have been pushing price higher candle after candle."
        }
      : condition === "bearish"
      ? {
          status: "Price below falling EMA",
          explanation: "Candles are staying below a downward-sloping EMA 9 line. That tells us sellers have controlled recent closes and rallies are getting rejected."
        }
      : {
          status: "Flat EMA · choppy price",
          explanation: "Price keeps crossing back and forth through a flat EMA 9 line. Neither buyers nor sellers have clear control, which usually means choppy, sideways action."
        };
    return {
      chartType: "ema",
      candles: candles,
      ema: ema,
      status: variantText.status,
      explanation: variantText.explanation
    };
  }

  function makeMacdData(condition, rng) {
    var fast = [], slow = [], hist = [];
    for (var i = 0; i < 14; i++) {
      var t = i / 13;
      var f, s;
      if (condition === "bullish") {
        f = -10 + t * 28 + jitter(rng, 1.2);
        s = -8 + t * 18 + jitter(rng, 0.8);
      } else if (condition === "bearish") {
        f = 10 - t * 28 + jitter(rng, 1.2);
        s = 8 - t * 18 + jitter(rng, 0.8);
      } else {
        f = Math.sin(i * 0.9) * 4 + jitter(rng, 1.4);
        s = Math.cos(i * 0.7) * 3.5 + jitter(rng, 1.0);
      }
      var h = f - s;
      fast.push(+f.toFixed(1));
      slow.push(+s.toFixed(1));
      hist.push(+h.toFixed(1));
    }
    // Guarantee clear final bar sign
    if (condition === "bullish" && hist[13] <= 3) { fast[13] = 16; slow[13] = 9; hist[13] = 7; }
    if (condition === "bearish" && hist[13] >= -3) { fast[13] = -16; slow[13] = -9; hist[13] = -7; }
    var text = condition === "bullish"
      ? {
          status: "Bullish cross · green histogram",
          explanation: "The fast cyan MACD line crossed above the amber signal line and the green bars are growing above zero — showing upward momentum is building."
        }
      : condition === "bearish"
      ? {
          status: "Bearish cross · red histogram",
          explanation: "The fast MACD line dropped under the signal line with expanding red bars below zero — showing downward selling momentum is picking up."
        }
      : {
          status: "Flat near zero · tangled lines",
          explanation: "The MACD and signal lines are hugging each other near the zero line with tiny bars. That means momentum is weak and undecided."
        };
    return {
      chartType: "macd",
      fast: fast,
      slow: slow,
      hist: hist,
      status: text.status,
      explanation: text.explanation
    };
  }

  function makeRsiData(condition, rng) {
    var values = [];
    var stretched = false;
    for (var i = 0; i < 14; i++) {
      var t = i / 13;
      var v;
      if (condition === "bullish") {
        v = 48 + t * 15 + jitter(rng, 2.2);
      } else if (condition === "bearish") {
        v = 52 - t * 15 + jitter(rng, 2.2);
      } else {
        v = 50 + Math.sin(i * 1.1) * 4.5 + jitter(rng, 2.0);
      }
      values.push(+clamp(v, 18, 82).toFixed(1));
    }
    var last = values[values.length - 1];
    if (condition === "bullish") {
      last = +clamp(last, 56, 67).toFixed(1);
      values[values.length - 1] = last;
    } else if (condition === "bearish") {
      last = +clamp(last, 33, 44).toFixed(1);
      values[values.length - 1] = last;
    } else {
      last = +clamp(last, 46, 54).toFixed(1);
      values[values.length - 1] = last;
    }
    var text = condition === "bullish"
      ? {
          status: "RSI " + Math.round(last) + " · healthy bull momentum",
          explanation: "RSI is climbing cleanly above the 50 midline (around " + Math.round(last) + ") without being stretched over 70. Buyers have momentum with room to run."
        }
      : condition === "bearish"
      ? {
          status: "RSI " + Math.round(last) + " · bear momentum",
          explanation: "RSI is sitting below the 50 midline (around " + Math.round(last) + ") and sloping down. Sellers have the upper hand without being oversold under 30."
        }
      : {
          status: "RSI " + Math.round(last) + " · neutral midline",
          explanation: "RSI is hovering right around the 50 midline (" + Math.round(last) + "). Neither buyers nor sellers have a momentum edge here."
        };
    return {
      chartType: "rsi",
      values: values,
      latest: last,
      stretched: stretched,
      status: text.status,
      explanation: text.explanation
    };
  }

  function makeVolumeData(condition, rng) {
    var bars = [];
    var avgLine = 42;
    for (var i = 0; i < 14; i++) {
      var up = condition === "bullish" ? (i > 4 ? true : i % 2 === 0) : condition === "bearish" ? (i > 4 ? false : i % 2 === 1) : (i % 2 === 0);
      var vol = condition === "neutral"
        ? 26 + Math.abs(jitter(rng, 16))
        : (i >= 9 ? 62 + Math.abs(jitter(rng, 24)) : 32 + Math.abs(jitter(rng, 14)));
      bars.push({ v: +clamp(vol, 12, 95).toFixed(1), up: up });
    }
    var text = condition === "bullish"
      ? {
          status: "Expanding green volume",
          explanation: "Tall green volume bars are breaking above the average line on up moves — real buyer participation is stepping in, not just thin drift."
        }
      : condition === "bearish"
      ? {
          status: "Heavy red selling volume",
          explanation: "Tall red volume bars well above average show strong seller conviction pushing price lower."
        }
      : {
          status: "Light, mixed volume",
          explanation: "Volume bars are staying below the average line with alternating colors — weak participation often leads to fakeouts and chop."
        };
    return { chartType: "volume", bars: bars, avgLine: avgLine, status: text.status, explanation: text.explanation };
  }

  function makeVwapData(condition, rng) {
    var line = [], vwap = [];
    var p = condition === "bullish" ? 40 : condition === "bearish" ? 60 : 50;
    for (var i = 0; i < 14; i++) {
      var v = 50 + (condition === "bullish" ? i * 0.6 : condition === "bearish" ? -i * 0.6 : 0);
      if (condition === "bullish") p = v + 6 + i * 0.9 + jitter(rng, 2.2);
      else if (condition === "bearish") p = v - 6 - i * 0.9 + jitter(rng, 2.2);
      else p = v + Math.sin(i * 1.15) * 6 + jitter(rng, 2);
      vwap.push(+clamp(v, 22, 78).toFixed(1));
      line.push(+clamp(p, 12, 88).toFixed(1));
    }
    var text = condition === "bullish"
      ? {
          status: "Holding above VWAP",
          explanation: "Price is trading steadily above session VWAP, meaning buyers are paying above the day's average price and defending pullbacks."
        }
      : condition === "bearish"
      ? {
          status: "Rejected below VWAP",
          explanation: "Price remains trapped underneath session VWAP, signaling sellers are defending average value and leaning short."
        }
      : {
          status: "Magnetized to flat VWAP",
          explanation: "Price is crisscrossing right on top of VWAP, which typically marks a balanced, range-bound session."
        };
    return { chartType: "vwap", price: line, vwap: vwap, status: text.status, explanation: text.explanation };
  }

  function makeSrData(condition, rng) {
    var price = [];
    var support = 28, resistance = 72;
    for (var i = 0; i < 14; i++) {
      var t = i / 13;
      var p;
      if (condition === "bullish") {
        // Pullback to support then strong bounce
        p = i < 6 ? 48 - i * 3.2 : 30 + (i - 5) * 5.2;
      } else if (condition === "bearish") {
        // Rally into resistance then sharp rejection
        p = i < 6 ? 52 + i * 3.2 : 70 - (i - 5) * 5.2;
      } else {
        p = 50 + Math.sin(i * 1.0) * 9;
      }
      price.push(+clamp(p + jitter(rng, 1.8), 14, 86).toFixed(1));
    }
    var text = condition === "bullish"
      ? {
          status: "Clean bounce off support",
          explanation: "Price dipped into the green support zone and bounced sharply higher — buyers clearly defended that price floor."
        }
      : condition === "bearish"
      ? {
          status: "Rejected at resistance",
          explanation: "Price pushed into the red resistance ceiling and snapped back down — sellers stepped in to defend that level."
        }
      : {
          status: "Stuck mid-range",
          explanation: "Price is floating in the middle between support and resistance, where risk-to-reward is poor and direction is unclear."
        };
    return { chartType: "sr", price: price, support: support, resistance: resistance, status: text.status, explanation: text.explanation };
  }

  function makeDmiData(condition, rng) {
    var plusDi = [], minusDi = [], adx = [];
    for (var i = 0; i < 14; i++) {
      var t = i / 13;
      if (condition === "bullish") {
        plusDi.push(+(22 + t * 18 + jitter(rng, 1.5)).toFixed(1));
        minusDi.push(+(20 - t * 9 + jitter(rng, 1.2)).toFixed(1));
        adx.push(+(18 + t * 16 + jitter(rng, 1.0)).toFixed(1));
      } else if (condition === "bearish") {
        plusDi.push(+(20 - t * 9 + jitter(rng, 1.2)).toFixed(1));
        minusDi.push(+(22 + t * 18 + jitter(rng, 1.5)).toFixed(1));
        adx.push(+(18 + t * 16 + jitter(rng, 1.0)).toFixed(1));
      } else {
        plusDi.push(+(21 + Math.sin(i) * 3 + jitter(rng, 1.2)).toFixed(1));
        minusDi.push(+(21 - Math.sin(i) * 3 + jitter(rng, 1.2)).toFixed(1));
        adx.push(+(14 + jitter(rng, 1.5)).toFixed(1));
      }
    }
    var text = condition === "bullish"
      ? {
          status: "+DI leading · rising ADX",
          explanation: "Green +DI is well above red -DI while purple ADX is rising past 25 — confirming a genuine, strengthening uptrend."
        }
      : condition === "bearish"
      ? {
          status: "-DI leading · rising ADX",
          explanation: "Red -DI dominates above +DI while ADX climbs past 25 — confirming sellers are driving a strong downtrend."
        }
      : {
          status: "Low ADX · tangled DI lines",
          explanation: "ADX is flat under 20 and +DI/-DI keep crossing — a classic warning that the market has no real trend strength."
        };
    return { chartType: "dmi", plusDi: plusDi, minusDi: minusDi, adx: adx, status: text.status, explanation: text.explanation };
  }

  function buildReel(id, condition, rng) {
    var meta = INDICATOR_MAP[id];
    if (!meta) throw new Error("Unknown indicator: " + id);
    var chart;
    if (id === "ema") chart = makeEmaData(condition, rng);
    else if (id === "macd") chart = makeMacdData(condition, rng);
    else if (id === "rsi") chart = makeRsiData(condition, rng);
    else if (id === "volume") chart = makeVolumeData(condition, rng);
    else if (id === "vwap") chart = makeVwapData(condition, rng);
    else if (id === "sr") chart = makeSrData(condition, rng);
    else chart = makeDmiData(condition, rng);

    return {
      id: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      family: meta.family,
      subtitle: meta.subtitle,
      overlapGroup: meta.overlapGroup,
      condition: condition,
      status: chart.status,
      explanation: chart.explanation,
      chart: chart
    };
  }

  function buildRedundancyNote(reels) {
    var byId = {};
    reels.forEach(function (r) { byId[r.id] = r; });

    var notes = [];
    if (byId.ema && byId.macd && byId.ema.condition === byId.macd.condition && byId.ema.condition !== "neutral") {
      notes.push("EMA and MACD are both built from moving averages of price. When both point " + byId.ema.condition + ", they are partly echoing the same trend — that's indicator redundancy, not two separate guarantees.");
    }
    if (byId.macd && byId.rsi && byId.macd.condition === byId.rsi.condition && byId.macd.condition !== "neutral") {
      notes.push("MACD and RSI both measure price momentum. Having both agree feels reassuring, but they react to the same recent candles and can still flip together.");
    }
    if (byId.volume || byId.sr) {
      var extra = byId.volume && byId.sr ? "Volume and Support/Resistance" : byId.volume ? "Volume" : "Support & Resistance";
      notes.push(extra + " adds genuinely different information (participation or key levels) instead of repeating the same price-average math.");
    }
    if (!notes.length) {
      notes.push("Multiple indicators often measure overlapping aspects of price (trend or momentum). Even when several agree, they only shift probabilities — never guarantee a winning trade.");
    }
    return {
      headline: "Indicators are tools, not guarantees",
      body: notes[0],
      extra: notes.length > 1 ? notes[1] : "Think in probabilities: a clean setup still loses ~30% of the time, so risk management always matters more than stacking extra indicators."
    };
  }

  function generateScenario(opts) {
    opts = opts || {};
    var rng = typeof opts.rng === "function" ? opts.rng : Math.random;
    var activeIds = Array.isArray(opts.activeIds) && opts.activeIds.length >= 3
      ? opts.activeIds.slice()
      : ["ema", "macd", "rsi"];

    var targetSignal = opts.forceSignal || pick(["bullish", "bearish", "mixed"], rng);
    var conditions = {};

    if (targetSignal === "bullish") {
      activeIds.forEach(function (id) { conditions[id] = "bullish"; });
    } else if (targetSignal === "bearish") {
      activeIds.forEach(function (id) { conditions[id] = "bearish"; });
    } else {
      // Mixed: generate a genuinely mixed beginner scenario (e.g. 2 agree + 1 opposite, or 1 bull + 1 bear + 1 neutral, or all neutral)
      var patterns = [
        ["bullish", "bullish", "bearish"],
        ["bearish", "bearish", "bullish"],
        ["bullish", "neutral", "bearish"],
        ["bullish", "bullish", "neutral"],
        ["bearish", "neutral", "bearish"],
        ["neutral", "neutral", "neutral"]
      ];
      var chosen = pick(patterns, rng);
      activeIds.forEach(function (id, idx) {
        conditions[id] = idx < chosen.length ? chosen[idx] : pick(["bullish", "bearish", "neutral"], rng);
      });
      // Ensure it actually classifies as mixed
      var guard = 0;
      while (classifySignal(activeIds.map(function (id) { return { condition: conditions[id] }; })) !== "mixed" && guard < 6) {
        conditions[activeIds[activeIds.length - 1]] = conditions[activeIds[0]] === "bullish" ? "bearish" : "bullish";
        guard++;
      }
    }

    var reels = activeIds.map(function (id) { return buildReel(id, conditions[id], rng); });
    var signal = classifySignal(reels);
    var isNormallyWinningSetup = signal === "bullish" || signal === "bearish";
    var baseWinProbability = isNormallyWinningSetup ? 0.68 : 0.38;
    var redundancyNote = buildRedundancyNote(reels);

    var roundId = opts.roundId || ("conf-" + Date.now().toString(36) + "-" + Math.floor(rng() * 1e6).toString(36));

    return {
      roundId: roundId,
      signal: signal,
      direction: signal === "bearish" ? "short" : "long",
      isNormallyWinningSetup: isNormallyWinningSetup,
      baseWinProbability: baseWinProbability,
      reels: reels,
      redundancyNote: redundancyNote
    };
  }

  function evaluateFirstRead(scenario, choice) {
    var normalized = String(choice || "").toLowerCase();
    var correct = normalized === scenario.signal;
    return {
      correct: correct,
      expected: scenario.signal,
      chosen: normalized,
      delta: correct ? 0 : CREDIT_RULES.WRONG_FIRST_READ,
      penalty: correct ? 0 : Math.abs(CREDIT_RULES.WRONG_FIRST_READ),
      masteryGain: correct ? 1 : 0,
      message: correct
        ? "Nice read! All reels point to a " + scenario.signal.toUpperCase() + " picture."
        : "Not quite — these reels show a " + scenario.signal.toUpperCase() + " signal. (−5 credits for a wrong first answer)"
    };
  }

  function evaluateProbabilityDecision(scenario, decision) {
    var normalized = String(decision || "").toLowerCase();
    var expectedDecision = scenario.isNormallyWinningSetup ? "take" : "skip";
    var correct = normalized === expectedDecision;
    var delta = correct ? CREDIT_RULES.PROBABILITY_CORRECT : 0;
    var explanation;
    if (scenario.isNormallyWinningSetup) {
      explanation = correct
        ? "+1 credit — Probability-wise, aligned indicators normally give a winning edge (~" + Math.round(scenario.baseWinProbability * 100) + "% win rate), so taking the setup is the disciplined call."
        : "0 credits on probability check — When your indicators align cleanly, that's normally a high-probability setup (~" + Math.round(scenario.baseWinProbability * 100) + "%) worth taking with proper risk.";
    } else {
      explanation = correct
        ? "+1 credit — Smart discipline! Mixed or conflicting indicators have no statistical edge, so skipping is the higher-probability decision."
        : "0 credits on probability check — Conflicting indicators signal chop and low odds. Probability-wise, skipping mixed setups protects your account.";
    }
    return {
      correct: correct,
      expectedDecision: expectedDecision,
      decision: normalized,
      delta: delta,
      explanation: explanation
    };
  }

  function generateReplay(scenario, rng) {
    var r = typeof rng === "function" ? rng : Math.random;
    var winProb = typeof scenario.baseWinProbability === "number"
      ? scenario.baseWinProbability
      : (scenario.isNormallyWinningSetup ? 0.68 : 0.38);
    var outcome = r() < winProb ? "win" : "loss";
    var dir = scenario.direction === "short" ? -1 : 1;

    var entry = 100.0;
    var tp = +(entry + dir * 10.0).toFixed(2);
    var sl = +(entry - dir * 8.0).toFixed(2);

    var candles = [];
    var price = entry;
    var hitIndex = -1;
    var totalBars = 16;
    var targetHitBar = Math.floor(7 + clamp(r(), 0, 0.999) * 7); // bars 7..13

    for (var i = 0; i < totalBars; i++) {
      var o = price;
      var step;
      if (hitIndex === -1) {
        var goal = outcome === "win" ? tp : sl;
        var barsLeft = Math.max(1, targetHitBar - i);
        var pull = (goal - o) / barsLeft;
        var noise = jitter(r, 2.1);
        // Add a realistic slight pullback early before heading to target/stop
        if (i < 3) noise += (outcome === "win" ? -dir * 1.1 : dir * 1.2);
        step = pull + noise;
      } else {
        step = jitter(r, 1.4);
      }

      var c = +(o + step).toFixed(2);
      var h = +(Math.max(o, c) + 0.6 + Math.abs(jitter(r, 1.4))).toFixed(2);
      var l = +(Math.min(o, c) - 0.6 - Math.abs(jitter(r, 1.4))).toFixed(2);

      // Force clean hit on targetHitBar if not yet hit
      if (hitIndex === -1 && i >= targetHitBar) {
        if (outcome === "win") {
          if (dir === 1) { h = Math.max(h, +(tp + 1.2).toFixed(2)); c = Math.max(c, +(tp + 0.4).toFixed(2)); }
          else { l = Math.min(l, +(tp - 1.2).toFixed(2)); c = Math.min(c, +(tp - 0.4).toFixed(2)); }
        } else {
          if (dir === 1) { l = Math.min(l, +(sl - 1.2).toFixed(2)); c = Math.min(c, +(sl - 0.4).toFixed(2)); }
          else { h = Math.max(h, +(sl + 1.2).toFixed(2)); c = Math.max(c, +(sl + 0.4).toFixed(2)); }
        }
      }

      // Prevent premature opposite hit before resolution
      if (hitIndex === -1) {
        if (outcome === "win") {
          if (dir === 1 && l <= sl) { l = +(sl + 0.8).toFixed(2); c = Math.max(c, +(sl + 1.1).toFixed(2)); }
          if (dir === -1 && h >= sl) { h = +(sl - 0.8).toFixed(2); c = Math.min(c, +(sl - 1.1).toFixed(2)); }
          if ((dir === 1 && h >= tp) || (dir === -1 && l <= tp)) hitIndex = i;
        } else {
          if (dir === 1 && h >= tp) { h = +(tp - 0.8).toFixed(2); c = Math.min(c, +(tp - 1.1).toFixed(2)); }
          if (dir === -1 && l <= tp) { l = +(tp + 0.8).toFixed(2); c = Math.max(c, +(tp + 1.1).toFixed(2)); }
          if ((dir === 1 && l <= sl) || (dir === -1 && h >= sl)) hitIndex = i;
        }
      }

      candles.push({ o: o, h: h, l: l, c: c });
      price = c;
    }

    var note;
    if (scenario.isNormallyWinningSetup && outcome === "loss") {
      note = "Even with aligned indicators, this replay hit the stop! That's the core lesson: indicators are probability tools, never guarantees.";
    } else if (scenario.isNormallyWinningSetup && outcome === "win") {
      note = "The aligned setup followed through to target. Over many trades, stacking clean probability odds is what builds consistency.";
    } else if (!scenario.isNormallyWinningSetup && outcome === "loss") {
      note = "Mixed signals chopped and failed — sitting out low-probability setups saves both capital and mental energy.";
    } else {
      note = "Even a messy mixed chart can randomly run to target once in a while! Don't mistake a lucky win on low-probability signals for a repeatable edge.";
    }

    return {
      candles: candles,
      entry: entry,
      tp: tp,
      sl: sl,
      direction: scenario.direction,
      outcome: outcome,
      hitIndex: hitIndex === -1 ? targetHitBar : hitIndex,
      note: note
    };
  }

  function evaluateReplayDecision(replay, decision) {
    var d = String(decision || "").toLowerCase();
    var correct = (d === "take" && replay.outcome === "win") || (d === "skip" && replay.outcome === "loss");
    var delta = correct ? CREDIT_RULES.REPLAY_CORRECT : 0;
    var takeaway;
    if (d === "take" && replay.outcome === "win") {
      takeaway = "+2 credits — Target hit! Your decision matched the replay outcome.";
    } else if (d === "skip" && replay.outcome === "loss") {
      takeaway = "+2 credits — Great skip! Price failed on the replay and you stayed out of trouble.";
    } else if (d === "take" && replay.outcome === "loss") {
      takeaway = "0 replay credits — Stopped out on the replay. Remember: even good probability setups lose sometimes!";
    } else {
      takeaway = "0 replay credits — Price hit target while you sat out. That's okay — stick to repeatable odds, not hindsight.";
    }
    return {
      correct: correct,
      delta: delta,
      outcome: replay.outcome,
      decision: d,
      takeaway: takeaway
    };
  }

  function applyCreditDelta(balance, delta) {
    var b = Math.max(0, Math.floor(Number(balance) || 0));
    var d = Math.trunc(Number(delta) || 0);
    if (d > 0) {
      return { balance: b + d, applied: d };
    }
    if (d < 0) {
      var penalty = Math.min(Math.abs(d), b);
      return { balance: b - penalty, applied: penalty ? -penalty : 0 };
    }
    return { balance: b, applied: 0 };
  }

  return {
    CREDIT_RULES: CREDIT_RULES,
    INDICATORS: INDICATORS,
    INDICATOR_MAP: INDICATOR_MAP,
    getUnlockedIndicators: getUnlockedIndicators,
    getUnlockProgress: getUnlockProgress,
    resolveActiveIndicatorIds: resolveActiveIndicatorIds,
    classifySignal: classifySignal,
    buildRedundancyNote: buildRedundancyNote,
    generateScenario: generateScenario,
    evaluateFirstRead: evaluateFirstRead,
    evaluateProbabilityDecision: evaluateProbabilityDecision,
    generateReplay: generateReplay,
    evaluateReplayDecision: evaluateReplayDecision,
    applyCreditDelta: applyCreditDelta
  };
});
