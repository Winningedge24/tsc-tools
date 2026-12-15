(function (root) {
  "use strict";

  function setup(label, explanation, points) {
    return { label: label, explanation: explanation, points: points };
  }

  var patterns = {
    up: setup("Uptrend", "Several rallies set higher highs, and several pullbacks hold higher lows.", [0, 3, 1, 5, 2.7, 8, 4.7, 9]),
    range: setup("Noise / range", "The swings overlap. New highs and lows fail to establish a sustained direction.", [2, 5, 0.7, 4.6, 1.3, 5.2, 0.5, 3.8]),
    impulseUp: setup("Bullish impulse leg", "One fast push, a few shallow red bars, then another push. There is little developed swing structure.", [2, 2.5, 1.8, 2.7, 2.1, 7.6, 6.9, 10]),
    pullUp: setup("Bullish pullback", "An established advance retraces in one broad swing, holds above its prior low, and starts up again.", [0, 3, 1, 6, 3.5, 9, 5, 8]),
    flagUp: setup("Bull flag", "A fast rise is followed by several small swings in a falling channel, then an upside break.", [0, 1, 0.6, 8.6, 6.5, 8, 5.9, 7.4, 5.3, 9.4]),
    pennantUp: setup("Bullish pennant", "A steep pole leads into converging swings, with lower highs and higher lows, before an upside break.", [0, 1.1, 8.8, 4.7, 8, 5.5, 7.4, 6.15, 9.6]),
    triangle: setup("Symmetrical triangle", "Lower highs and higher lows squeeze toward one another. The chart ends before a break.", [2, 9, 1, 7.8, 2.6, 6.7, 3.9, 5.8]),
    ascending: setup("Ascending triangle", "Highs meet a nearly flat ceiling while each meaningful swing low rises toward it.", [2, 8.5, 1, 8.4, 3, 8.55, 5.1, 7.9]),
    risingWedge: setup("Rising wedge", "Both boundaries climb, but the lows climb faster than the highs, narrowing the range.", [3, 6, 1, 7.2, 3.4, 8.3, 5.5, 9.1, 7.4]),
    doubleTop: setup("Double top", "Two similar peaks follow an advance. Price then breaks below the low between the peaks.", [0, 3, 1.9, 8.5, 5, 8.4, 5.3, 3.5]),
    headShoulders: setup("Head and shoulders", "The tall middle peak sits between two lower shoulders. The example ends below the neckline.", [0, 2.5, 1.5, 7, 4.6, 9.7, 4.8, 7.1, 3.1]),
    tripleTop: setup("Triple top", "Three similar peaks test the ceiling before price breaks the reaction lows.", [0, 3, 1.9, 8.6, 5, 8.45, 4.9, 8.7, 3.6]),
    breakUp: setup("Upside breakout", "Price clears the range ceiling, stays above it, and extends without returning to test it.", [2.4, 5, 1, 4.9, 1.4, 4.2, 8, 7, 10]),
    retestUp: setup("Upside break and retest", "Price breaks above the ceiling, returns close to it, holds, and then moves up again.", [2.4, 5, 1, 4.9, 1.4, 7.9, 5.1, 9]),
    bullTrap: setup("Bull trap", "The upside break fails. Price returns inside the range and moves away from the old ceiling.", [2.4, 5, 1, 4.9, 1.4, 7.2, 3.8, 4.6, 1.1])
  };

  [
    ["down", "up", "Downtrend", "Several selloffs set lower lows, and rebounds peak at lower highs."],
    ["impulseDown", "impulseUp", "Bearish impulse leg", "One fast selloff, a few shallow green bars, then another push down. There is little developed swing structure."],
    ["pullDown", "pullUp", "Bearish pullback", "An established decline retraces in one broad bounce, remains below its prior high, and rolls over."],
    ["flagDown", "flagUp", "Bear flag", "A fast selloff is followed by a small rising channel and a break below it."],
    ["pennantDown", "pennantUp", "Bearish pennant", "A fast selloff leads into tightening swings, followed by a downside break."],
    ["descending", "ascending", "Descending triangle", "Lows meet a nearly flat floor while the rebound highs fall toward it."],
    ["fallingWedge", "risingWedge", "Falling wedge", "Both boundaries fall, but the highs fall faster than the lows, narrowing the range."],
    ["doubleBottom", "doubleTop", "Double bottom", "Two similar troughs follow a decline. Price then breaks above the high between the troughs."],
    ["inverseHeadShoulders", "headShoulders", "Inverse head and shoulders", "The deep middle trough sits between two shallower shoulders. The example ends above the neckline."],
    ["tripleBottom", "tripleTop", "Triple bottom", "Three similar troughs test the floor before price breaks the reaction highs."],
    ["breakDown", "breakUp", "Downside breakout", "Price breaks below the range floor and extends without returning to retest it."],
    ["retestDown", "retestUp", "Downside break and retest", "Price breaks below the floor, returns close to it, rejects it, and sells off again."],
    ["bearTrap", "bullTrap", "Bear trap", "The downside break fails. Price returns inside the range and rallies away from the old floor."]
  ].forEach(function (variant) {
    patterns[variant[0]] = setup(variant[2], variant[3], patterns[variant[1]].points.map(function (point) { return -point; }));
  });

  var levels = [
    { name: "Trend or range", keys: ["up", "down", "range"] },
    { name: "Impulse vs. trend", keys: ["up", "down", "impulseUp", "impulseDown", "range"] },
    { name: "Pullbacks and continuation", keys: ["pullUp", "pullDown", "flagUp", "flagDown", "pennantUp", "pennantDown"] },
    { name: "Consolidation patterns", keys: ["range", "triangle", "ascending", "descending", "risingWedge", "fallingWedge"] },
    { name: "Reversal patterns", keys: ["doubleTop", "doubleBottom", "headShoulders", "inverseHeadShoulders", "tripleTop", "tripleBottom"] },
    { name: "Breakouts, retests, and traps", keys: ["breakUp", "breakDown", "retestUp", "retestDown", "bullTrap", "bearTrap"] }
  ];

  function shuffle(values, random) {
    var result = values.slice();
    for (var i = result.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var value = result[i];
      result[i] = result[j];
      result[j] = value;
    }
    return result;
  }

  function deckFor(level, random) {
    var keys = levels[level].keys;
    var deck = keys.slice();
    while (deck.length < 8) deck = deck.concat(shuffle(keys, random).slice(0, 8 - deck.length));
    return shuffle(deck, random);
  }

  function between(random, low, high) { return low + (high - low) * random(); }
  function tick(price) { return Math.round(price * 4) / 4; }

  function buildChart(answer, level, random) {
    var template = patterns[answer].points;
    var impulse = answer === "impulseUp" || answer === "impulseDown";
    var base = between(random, 18000, 23200);
    var scale = between(random, 4, 12);
    var pace = between(random, 0.83, 1.24);
    var candles = [];
    var marks = [];
    var previous = tick(base + template[0] * scale);
    var first = previous;
    var context = Math.floor(between(random, 5, 13));

    function add(close, volatility) {
      var gap = random() < 0.12 ? between(random, -0.2, 0.2) * volatility : 0;
      var open = tick(previous + gap);
      close = tick(close);
      var high = tick(Math.max(open, close) + between(random, 0.08, 1.1) * volatility);
      var low = tick(Math.min(open, close) - between(random, 0.08, 1.1) * volatility);
      candles.push({ open: open, high: high, low: low, close: close });
      previous = close;
    }

    for (var k = 0; k < context; k++) {
      add(first + Math.sin(k / 2) * between(random, 0.08, 0.6) * scale, scale * 0.22);
    }

    for (var n = 1; n < template.length; n++) {
      var start = previous;
      var end = base + (template[n] + between(random, -0.16, 0.16)) * scale;
      var brief = impulse && n === 6;
      var fast = impulse && n >= 5 && !brief;
      var bars = brief ? 2 + Math.floor(random() * 2) : Math.max(4, Math.round(between(random, 4, fast ? 7 : 10) * pace));
      var volatility = (brief ? 0.08 : between(random, 0.16, 0.43) + level * 0.043) * scale;
      var drift = 0;
      var walk = [];
      for (var i = 0; i < bars; i++) {
        drift += between(random, -1, 1) * volatility * (random() < 0.17 ? 1.7 : 1);
        walk.push(drift);
      }
      for (var j = 1; j <= bars; j++) {
        var fraction = j / bars;
        var bridge = brief ? 0 : walk[j - 1] - drift * fraction;
        var progress = brief ? fraction : fraction + between(random, -0.1, 0.1) * Math.sin(Math.PI * fraction);
        add(start + (end - start) * progress + bridge, volatility);
      }
      marks.push({ bar: candles.length - 1, price: previous, above: end > start });
    }
    return { candles: candles, marks: marks, answer: answer };
  }

  var api = { patterns: patterns, levels: levels, deckFor: deckFor, buildChart: buildChart };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PriceActionPatterns = api;
})(typeof globalThis === "object" ? globalThis : this);