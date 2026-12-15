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
    var carry = "", columns, lastTime = -Infinity, bucket;
    var candles = [];

    function line(text) {
      if (!text.trim()) return;
      var cells = text.split(",").map(function (cell) { return cell.trim().replace(/^"|"$/g, ""); });
      if (!columns) {
        var names = cells.map(function (name) { return name.toLowerCase(); });
        columns = ["timestamp", "open", "high", "low", "close"].map(function (name) { return names.indexOf(name); });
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
      var start = Math.floor(t / interval) * interval;
      if (bucket && bucket.time === start) {
        bucket.high = Math.max(bucket.high, h);
        bucket.low = Math.min(bucket.low, l);
        bucket.close = c;
      } else {
        bucket = { time: start, open: o, high: h, low: l, close: c };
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

  async function load(file) {
    var candles = await readCandles(file);
    var groups = indexRounds(candles);
    if (!Object.keys(groups).some(function (key) { return groups[key].length; })) {
      throw new Error("No eligible breakouts found. Try a longer 1-minute or 5-minute dataset.");
    }
    return { candles: candles, groups: groups };
  }

  function deck(data, random) {
    var picked = [];
    var keys = Object.keys(labels).filter(function (key) { return data.groups[key].length; });
    for (var i = 0; i < 8; i++) {
      var group = data.groups[keys[Math.floor(random() * keys.length)]];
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
    return picked;
  }

  function chart(data, setup) {
    return Object.assign({}, setup, {
      candles: data.candles.slice(setup.cutoff - lookback + 1, setup.cutoff + 1),
      future: data.candles.slice(setup.cutoff + 1, setup.cutoff + reveal + 1),
      marks: []
    });
  }

  var api = { readCandles: readCandles, indexRounds: indexRounds, load: load, deck: deck, chart: chart, labels: labels };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PriceActionHistory = api;
})(typeof globalThis === "object" ? globalThis : this);
