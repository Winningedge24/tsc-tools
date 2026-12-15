(function (root) {
  "use strict";
  var minute = 60000;
  var interval = 5 * minute;
  var lookback = 36;
  var reveal = 12;
  var labels = {
    follow: "Breakout follows through",
    fail: "Breakout fails",
    stall: "Neither threshold is hit"
  };

  async function readCandles(file) {
    var reader = file.stream().getReader();
    var decoder = new TextDecoder();
    var carry = "", columns, volumeColumn, lastTime = -Infinity, bucket;
    var candles = [];

    function line(text) {
      if (!text.trim()) return;
      var cells = text.split(",").map(function (cell) { return cell.trim().replace(/^"|"$/g, ""); });
      if (!columns) {
        var names = cells.map(function (name) { return name.toLowerCase(); });
        columns = ["timestamp", "open", "high", "low", "close"].map(function (name) { return names.indexOf(name); });
        volumeColumn = names.indexOf("volume");
        if (columns[0] < 0) columns[0] = names.indexOf("ts_event");
        if (columns.some(function (index) { return index < 0; })) {
          throw new Error("Choose a CSV with timestamp, open, high, low, and close columns.");
        }
        return;
      }
      var values = columns.map(function (index) { return cells[index]; });
      var t = Date.parse(values[0]);
      var o = Number(values[1]), h = Number(values[2]), l = Number(values[3]), c = Number(values[4]);
      if (values.some(function (value) { return !value; }) || ![t, o, h, l, c].every(Number.isFinite) ||
          l > Math.min(o, c) || h < Math.max(o, c)) throw new Error("The CSV contains an invalid candle.");
      if (t <= lastTime) throw new Error("Use one contract series with unique timestamps in oldest-to-newest order.");
      lastTime = t;
      var volume = Math.max(0, Number(cells[volumeColumn]) || 0);
      var start = Math.floor(t / interval) * interval;
      if (bucket && bucket.time === start) {
        bucket.high = Math.max(bucket.high, h);
        bucket.low = Math.min(bucket.low, l);
        bucket.close = c;
        bucket.volume += volume;
      } else {
        bucket = { time: start, open: o, high: h, low: l, close: c, volume: volume };
        candles.push(bucket);
      }
    }

    try {
      while (true) {
        var part = await reader.read();
        if (part.done) break;
        var lines = (carry + decoder.decode(part.value, { stream: true })).split("\n");
        carry = lines.pop();
        lines.forEach(line);
      }
      line(carry + decoder.decode());
    } finally {
      await reader.cancel();
    }
    return candles;
  }

  function indexRounds(candles) {
    var rounds = { follow: [], fail: [], stall: [] };
    var run = 0;
    for (var i = 0; i < candles.length; i++) {
      run = i && candles[i].time - candles[i - 1].time === interval ? run + 1 : 1;
      if (run < lookback + reveal) continue;
      var cutoff = i - reveal;
      var bar = candles[cutoff];
      var high = -Infinity, low = Infinity, range = 0;
      for (var j = cutoff - 24; j < cutoff; j++) {
        var prior = candles[j];
        high = Math.max(high, prior.high);
        low = Math.min(low, prior.low);
        range += Math.max(prior.high - prior.low, Math.abs(prior.high - candles[j - 1].close), Math.abs(prior.low - candles[j - 1].close));
      }
      var atr = range / 24;
      if (!(atr > 0)) continue;
      var direction = bar.close > high ? 1 : bar.close < low ? -1 : 0;
      if (!direction) continue;
      var boundary = direction > 0 ? high : low;
      var distance = (bar.close - boundary) * direction;
      if (distance > atr * 0.6) continue;
      var target = boundary + direction * atr;
      var failure = boundary - direction * atr * 0.5;
      var outcome = "stall", hit = reveal;
      for (var k = 1; k <= reveal; k++) {
        var close = candles[cutoff + k].close;
        if ((close - target) * direction >= 0) outcome = "follow";
        else if ((close - failure) * direction <= 0) outcome = "fail";
        else continue;
        hit = k;
        break;
      }
      rounds[outcome].push({ cutoff: cutoff, boundary: boundary, target: target,
        failure: failure, answer: outcome, direction: direction, hit: hit });
    }
    return rounds;
  }

  var playbookLabels = {
    take: "Take · Pullback broke upward",
    wait: "Wait · Break still pending",
    pass: "Pass · No qualifying entry"
  };

  function swings(bars) {
    var highs = [], lows = [];
    for (var i = 2; i < bars.length - 2; i++) {
      var bar = bars[i];
      if (bar.high > bars[i - 1].high && bar.high > bars[i - 2].high &&
          bar.high >= bars[i + 1].high && bar.high >= bars[i + 2].high) highs.push({ bar: i, price: bar.high, above: true });
      if (bar.low < bars[i - 1].low && bar.low < bars[i - 2].low &&
          bar.low <= bars[i + 1].low && bar.low <= bars[i + 2].low) lows.push({ bar: i, price: bar.low, above: false });
    }
    return { highs: highs, lows: lows };
  }

  function lastTwo(points) { return points.slice(-2); }

  function continuation(bars, turns, average) {
    var last = bars.length - 1;
    for (var peak = last - 10; peak >= last - 19; peak--) {
      var origin = bars[peak - 6].close;
      var pole = bars[peak].close - origin;
      if (pole < 3 * average) continue;
      var path = 0;
      for (var p = peak - 5; p <= peak; p++) path += Math.abs(bars[p].close - bars[p - 1].close);
      if (pole / path < 0.7) continue;
      var highs = lastTwo(turns.highs.filter(function (point) { return point.bar > peak; }));
      var lows = lastTwo(turns.lows.filter(function (point) { return point.bar > peak; }));
      if (highs.length < 2 || lows.length < 2 ||
          bars.slice(peak + 1, last).some(function (b) { return b.low < bars[peak].close - pole * 0.6; })) continue;
      var upper = (highs[1].price - highs[0].price) / (highs[1].bar - highs[0].bar);
      var lower = (lows[1].price - lows[0].price) / (lows[1].bar - lows[0].bar);
      if (upper >= -average * 0.04) continue;
      var pennant = lower > average * 0.04;
      var flag = lower < -average * 0.04 && Math.abs(upper - lower) <= Math.max(Math.abs(upper), Math.abs(lower)) * 0.55;
      if (!pennant && !flag) continue;
      var ceiling = highs[1].price + upper * (last - highs[1].bar);
      var floor = lows[1].price + lower * (last - lows[1].bar);
      if (ceiling <= floor || bars[last - 1].close > ceiling + average * 0.2 ||
          bars[last].low < floor - average * 0.35 || bars[last].close > ceiling + average) continue;
      return { answer: bars[last].close > ceiling ? "take" : "wait",
        setup: pennant ? "Bullish pennant" : "Bull flag", marks: highs.concat(lows), boundary: ceiling };
    }
    return null;
  }

  function readPlaybook(bars) {
    var last = bars.length - 1;
    var average = bars.reduce(function (sum, bar) { return sum + bar.high - bar.low; }, 0) / bars.length;
    if (!average) return null;
    var turns = swings(bars);
    var pattern = continuation(bars, turns, average);
    if (pattern) return pattern;
    var highs = lastTwo(turns.highs), lows = lastTwo(turns.lows);
    var marks = highs.concat(lows);
    var up = highs.length === 2 && lows.length === 2 &&
      highs[0].bar < lows[1].bar && lows[1].bar < highs[1].bar &&
      highs[1].price - highs[0].price > average * 0.45 &&
      lows[1].price - lows[0].price > average * 0.45;
    if (!up) return { answer: "pass", setup: "No qualifying uptrend", marks: marks };
    var peak = highs[1];
    var pullback = bars.slice(peak.bar + 1).reduce(function (low, bar) { return Math.min(low, bar.low); }, Infinity);
    if (pullback <= lows[1].price) return { answer: "pass", setup: "Prior swing low broken", marks: marks };
    var trigger = bars[last - 1].high;
    if (peak.price - pullback >= average && bars[last].close > trigger && bars[last].close <= peak.price) {
      return { answer: "take", setup: "Uptrend pullback", marks: marks, boundary: trigger };
    }
    if (bars[last].close <= trigger && bars[last].close <= peak.price) {
      return { answer: "wait", setup: "Uptrend pullback", marks: marks, boundary: trigger };
    }
    return { answer: "pass", setup: "Entry already extended", marks: marks };
  }

  function indexPlaybook(candles) {
    var groups = { take: [], wait: [], pass: [] };
    var run = 0;
    for (var i = 0; i < candles.length; i++) {
      run = i && candles[i].time - candles[i - 1].time === interval ? run + 1 : 1;
      if (run < lookback + reveal) continue;
      var cutoff = i - reveal;
      var result = readPlaybook(candles.slice(cutoff - lookback + 1, cutoff + 1));
      if (result) groups[result.answer].push(Object.assign(result, { cutoff: cutoff }));
    }
    return groups;
  }

  function prepare(candles) {
    var groups = indexRounds(candles);
    var playbook = indexPlaybook(candles);
    if (!Object.values(groups).concat(Object.values(playbook)).some(function (group) { return group.length; })) {
      throw new Error("No eligible chart windows found. Try a longer 1-minute or 5-minute dataset.");
    }
    return { candles: candles, groups: groups, playbook: playbook };
  }

  async function load(file) {
    return prepare(await readCandles(file));
  }

  function fromDataset(dataset) {
    var candles = [];
    var current;
    dataset.bars.forEach(function (bar) {
      var bucket = Math.floor(bar.t / interval) * interval;
      if (current && current.time === bucket) {
        current.high = Math.max(current.high, bar.h);
        current.low = Math.min(current.low, bar.l);
        current.close = bar.c;
        current.volume += bar.v || 0;
      } else {
        current = { time: bucket, open: bar.o, high: bar.h, low: bar.l, close: bar.c, volume: bar.v || 0 };
        candles.push(current);
      }
    });
    return prepare(candles);
  }

  function toDataset(file, candles) {
    var match = /^(MNQ|NQ|MES|ES|M2K|RTY|MYM|YM)(?=[^.A-Z]|\.|$)/i.exec(file.name);
    return {
      id: "ds-game-" + globalThis.crypto.randomUUID(),
      name: file.name,
      source: "game-csv",
      symbol: match ? match[1].toUpperCase() : "",
      barMs: interval,
      bars: candles.map(function (bar) {
        return { t: bar.time, o: bar.open, h: bar.high, l: bar.low, c: bar.close, v: bar.volume || 0 };
      })
    };
  }

  function deck(data, random, playbook) {
    var picked = [];
    var groups = playbook ? data.playbook : data.groups;
    var keys = Object.keys(groups).filter(function (key) { return groups[key].length; });
    if (!keys.length) return picked;
    for (var i = 0; i < 8; i++) {
      var group = groups[keys[playbook ? i % keys.length : Math.floor(random() * keys.length)]];
      if (playbook && i < keys.length) {
        var shape = keys[i % keys.length] === "take" ? "Bull flag" : "Bullish pennant";
        var examples = group.filter(function (setup) { return setup.setup === shape; });
        if (examples.length) group = examples;
      }
      var start = Math.floor(random() * group.length);
      var found;
      for (var j = 0; j < group.length; j++) {
        var candidate = group[(start + j) % group.length];
        if (picked.every(function (other) { return Math.abs(other.cutoff - candidate.cutoff) >= lookback + reveal; })) {
          found = candidate;
          break;
        }
      }
      if (found) picked.push(found);
    }
    for (var k = picked.length - 1; playbook && k > 0; k--) {
      var swap = Math.floor(random() * (k + 1));
      var item = picked[k];
      picked[k] = picked[swap];
      picked[swap] = item;
    }
    return picked;
  }

  function chart(data, setup) {
    return Object.assign({}, setup, {
      candles: data.candles.slice(setup.cutoff - lookback + 1, setup.cutoff + 1),
      future: data.candles.slice(setup.cutoff + 1, setup.cutoff + reveal + 1),
      marks: setup.marks || []
    });
  }

  var api = { readCandles: readCandles, indexRounds: indexRounds, load: load, fromDataset: fromDataset, toDataset: toDataset, deck: deck, chart: chart, labels: labels, playbookLabels: playbookLabels, readPlaybook: readPlaybook };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PriceActionHistory = api;
})(typeof globalThis === "object" ? globalThis : this);
