/* CSV parsers for the replay page. All parsing stays in the browser.
   Formats: Databento OHLCV, TradingView chart export, NinjaTrader
   minute export, and a generic OHLCV file with a column map. */
(function (root, factory) {
  "use strict";
  var timeApi = root && root.TscBacktestTime;
  if (!timeApi && typeof require === "function") timeApi = require("./time.js");
  var api = factory(timeApi || {});
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscBacktestParse = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (time) {
  "use strict";

  var TIME_NAMES = { time: 1, date: 1, datetime: 1, timestamp: 1, ts: 1, bartime: 1 };
  var OPEN_NAMES = { open: 1, o: 1 };
  var HIGH_NAMES = { high: 1, h: 1 };
  var LOW_NAMES = { low: 1, l: 1 };
  var CLOSE_NAMES = { close: 1, c: 1, last: 1 };
  var VOL_NAMES = { volume: 1, vol: 1, v: 1 };
  var SYM_NAMES = { symbol: 1, instrument: 1, ticker: 1, contract: 1, raw_symbol: 1 };

  function normHeader(value) {
    return String(value || "").replace(/^\uFEFF/, "").trim().toLowerCase().replace(/\s+/g, "");
  }

  function splitCsvLine(line, delim) {
    if (line.indexOf('"') === -1) return line.split(delim);
    var out = [];
    var cur = "";
    var quoted = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (quoted) {
        if (ch === '"') {
          if (line.charAt(i + 1) === '"') {
            cur += '"';
            i++;
          } else quoted = false;
        } else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delim) {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function detectDelim(line) {
    var counts = { ",": 0, ";": 0, "\t": 0 };
    var quoted = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (ch === '"') quoted = !quoted;
      else if (!quoted && counts[ch] != null) counts[ch]++;
    }
    var best = ",";
    var bestN = -1;
    Object.keys(counts).forEach(function (key) {
      if (counts[key] > bestN) {
        best = key;
        bestN = counts[key];
      }
    });
    return bestN > 0 ? best : ",";
  }

  function nonEmptyLines(text) {
    var src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var lines = src.split("\n");
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line || !line.trim()) continue;
      if (line.charAt(0) === "#") continue;
      out.push(line);
    }
    return out;
  }

  function ninjaMatch(line) {
    return /^"?(\d{8})\s+(\d{6})"?\s*[;,]/.exec(String(line || "").trim());
  }

  function parseNumber(value) {
    if (value == null) return null;
    var s = String(value).trim();
    if (!s) return null;
    s = s.replace(/[$,]/g, "");
    if (!/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s)) return null;
    var n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function parseTime(value, naive) {
    var s = String(value || "").trim();
    if (!s) return null;
    if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s)) {
      var n = Number(s);
      if (!Number.isFinite(n)) return null;
      var abs = Math.abs(n);
      if (abs >= 1e17) return Math.round(n / 1e6);
      if (abs >= 1e14) return Math.round(n / 1e3);
      if (abs >= 1e11) return Math.round(n);
      return Math.round(n * 1000);
    }
    var iso = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2})(?:\.(\d+))?([zZ]|[+-]\d{2}:?\d{2})$/.exec(s);
    if (iso) {
      var frac = (iso[2] || "0").slice(0, 3);
      while (frac.length < 3) frac += "0";
      var zone = iso[3].toUpperCase() === "Z" ? "Z" : iso[3];
      var parsed = Date.parse(iso[1].replace(" ", "T") + "." + frac + zone);
      return Number.isFinite(parsed) ? parsed : null;
    }
    var compact = /^(\d{4})(\d{2})(\d{2})[ T](\d{2})(\d{2})(\d{2})$/.exec(s);
    if (compact) {
      return time.etWallToUtcMs(Number(compact[1]), Number(compact[2]), Number(compact[3]), Number(compact[4]), Number(compact[5]), Number(compact[6]));
    }
    var naiveIso = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (naiveIso) {
      return time.etWallToUtcMs(Number(naiveIso[1]), Number(naiveIso[2]), Number(naiveIso[3]), Number(naiveIso[4] || 0), Number(naiveIso[5] || 0), Number(naiveIso[6] || 0));
    }
    var us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (us) {
      return time.etWallToUtcMs(Number(us[3]), Number(us[1]), Number(us[2]), Number(us[4] || 0), Number(us[5] || 0), Number(us[6] || 0));
    }
    if (naive === "utc") {
      var utcParsed = Date.parse(s);
      return Number.isFinite(utcParsed) ? utcParsed : null;
    }
    return null;
  }

  function findName(headers, names) {
    for (var i = 0; i < headers.length; i++) {
      if (names[headers[i]]) return i;
    }
    return -1;
  }

  function columnIndex(headers, mappingValue) {
    if (mappingValue == null || mappingValue === "") return -1;
    if (typeof mappingValue === "number" && isFinite(mappingValue)) return mappingValue;
    var name = normHeader(mappingValue);
    if (/^\d+$/.test(name)) return Number(name);
    for (var i = 0; i < headers.length; i++) {
      if (headers[i] === name) return i;
    }
    return -1;
  }

  function baseResult(format) {
    return {
      ok: false,
      format: format || "",
      errors: [],
      warnings: [],
      symbols: [],
      needsSymbol: false,
      needsMapping: false,
      headers: [],
      preview: [],
      delimiter: ",",
      bars: [],
      barMs: null,
      scaledPrices: false,
      rowCount: 0,
      dropped: 0
    };
  }

  function median(values) {
    if (!values.length) return 0;
    var copy = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(copy.length / 2);
    if (copy.length % 2) return copy[mid];
    return (copy[mid - 1] + copy[mid]) / 2;
  }

  function tallySymbols(result, rows) {
    var counts = {};
    var order = [];
    rows.forEach(function (row) {
      var sym = row.symbol || "";
      if (!counts[sym]) {
        counts[sym] = 0;
        order.push(sym);
      }
      counts[sym]++;
    });
    result.symbols = order.map(function (sym) {
      return { symbol: sym, count: counts[sym] };
    }).sort(function (a, b) { return b.count - a.count; });
  }

  function isSpreadSymbol(symbol) {
    return String(symbol || "").indexOf("-") !== -1;
  }

  function cmeRoot(symbol) {
    var match = /^([A-Z][A-Z0-9]*?)([FGHJKMNQUVXZ])(\d{1,4})$/.exec(String(symbol || "").trim().toUpperCase());
    if (!match || !match[1]) return "";
    return match[1];
  }

  function utcDayKey(ms) {
    var d = new Date(ms);
    var month = d.getUTCMonth() + 1;
    var day = d.getUTCDate();
    return d.getUTCFullYear() + "-" + (month < 10 ? "0" : "") + month + "-" + (day < 10 ? "0" : "") + day;
  }

  function stitchFrontMonth(rows) {
    var named = [];
    var seen = {};
    var names = [];
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].symbol) continue;
      named.push(rows[i]);
      var sym = String(rows[i].symbol);
      if (!seen[sym]) {
        seen[sym] = true;
        names.push(sym);
      }
    }
    if (names.length < 2) return null;
    var root = cmeRoot(names[0]);
    if (!root) return null;
    for (var r = 1; r < names.length; r++) {
      if (cmeRoot(names[r]) !== root) return null;
    }
    var byDay = {};
    for (var b = 0; b < named.length; b++) {
      var row = named[b];
      var day = utcDayKey(row.t);
      var key = String(row.symbol);
      if (!byDay[day]) byDay[day] = {};
      if (!byDay[day][key]) byDay[day][key] = { volume: 0, count: 0 };
      byDay[day][key].volume += row.v > 0 ? row.v : 0;
      byDay[day][key].count += 1;
    }
    var winner = {};
    Object.keys(byDay).forEach(function (day) {
      var best = "";
      var bestVol = -1;
      var bestCount = -1;
      Object.keys(byDay[day]).forEach(function (sym) {
        var rec = byDay[day][sym];
        var better = rec.volume > bestVol ||
          (rec.volume === bestVol && rec.count > bestCount) ||
          (rec.volume === bestVol && rec.count === bestCount && (best === "" || sym < best));
        if (better) {
          best = sym;
          bestVol = rec.volume;
          bestCount = rec.count;
        }
      });
      winner[day] = best;
    });
    var kept = [];
    for (var k = 0; k < named.length; k++) {
      var item = named[k];
      if (winner[utcDayKey(item.t)] === String(item.symbol)) kept.push(item);
    }
    return { rows: kept, root: root };
  }

  function commitBars(result, bars, symbolLabel) {
    bars.sort(function (a, b) { return a.t - b.t; });
    var deduped = [];
    for (var i = 0; i < bars.length; i++) {
      var bar = bars[i];
      var last = deduped[deduped.length - 1];
      if (last && last.t === bar.t) deduped[deduped.length - 1] = bar;
      else deduped.push(bar);
    }
    if (symbolLabel) result.symbols = [{ symbol: symbolLabel, count: deduped.length }];
    deduped.forEach(function (bar) { delete bar.symbol; });
    result.bars = deduped;
    result.rowCount = deduped.length;
    if (deduped.length >= 2) {
      var deltas = [];
      var limit = Math.min(deduped.length - 1, 200);
      for (var d = 0; d < limit; d++) deltas.push(deduped[d + 1].t - deduped[d].t);
      var mid = median(deltas.filter(function (n) { return n > 0; }));
      result.barMs = mid ? Math.round(mid) : null;
    }
    if (!deduped.length) {
      result.ok = false;
      result.errors.push("No bars were found in that file.");
      return result;
    }
    result.ok = true;
    return result;
  }

  function finishBars(result, rows, symbolFilter) {
    var wanted = symbolFilter ? String(symbolFilter).toUpperCase() : "";
    if (wanted) {
      tallySymbols(result, rows);
      var matched = [];
      var found = false;
      rows.forEach(function (row) {
        if (String(row.symbol || "").toUpperCase() === wanted) {
          found = true;
          matched.push(row);
        }
      });
      if (!found) {
        result.ok = false;
        result.errors.push("That symbol is not in the file.");
        return result;
      }
      return commitBars(result, matched);
    }
    var outright = [];
    var spreadCount = 0;
    rows.forEach(function (row) {
      if (isSpreadSymbol(row.symbol)) spreadCount++;
      else outright.push(row);
    });
    if (spreadCount) {
      result.warnings.push("Dropped " + spreadCount + " calendar-spread row" + (spreadCount === 1 ? "" : "s") + ".");
    }
    var stitched = stitchFrontMonth(outright);
    if (stitched) {
      result.warnings.push("Stitched the front month into " + stitched.root + " by daily volume.");
      result.stitched = true;
      return commitBars(result, stitched.rows, stitched.root);
    }
    tallySymbols(result, outright);
    var named = result.symbols.filter(function (item) { return item.symbol; });
    if (named.length > 1) {
      result.needsSymbol = true;
      result.ok = true;
      result.errors = [];
      result.bars = [];
      result.warnings.push("This file has " + named.length + " symbols. Pick one to replay.");
      return result;
    }
    return commitBars(result, outright);
  }

  function scalePrices(rows, result) {
    var sample = [];
    for (var i = 0; i < rows.length && sample.length < 80; i++) {
      var px = Math.abs(rows[i].c);
      if (px > 0) sample.push(px);
    }
    if (median(sample) < 1e8) return;
    result.scaledPrices = true;
    rows.forEach(function (row) {
      row.o /= 1e9;
      row.h /= 1e9;
      row.l /= 1e9;
      row.c /= 1e9;
    });
    result.warnings.push("Prices looked like fixed-point values (scaled by 1e9) and were converted to decimals.");
  }

  function buildBar(t, o, h, l, c, v, symbol) {
    if (t == null || o == null || h == null || l == null || c == null) return null;
    if (!(h >= l)) {
      var swap = h;
      h = l;
      l = swap;
    }
    if (o > h) h = o;
    if (c > h) h = c;
    if (o < l) l = o;
    if (c < l) l = c;
    if (!(v > 0)) v = 0;
    return { t: t, o: o, h: h, l: l, c: c, v: v, symbol: symbol || "" };
  }

  function parseTable(lines, delim, headers, format, options, indexes) {
    var result = baseResult(format);
    result.headers = headers.slice();
    result.delimiter = delim;
    result.preview = lines.slice(1, 4).map(function (line) { return splitCsvLine(line, delim); });
    var idx = indexes || {
      time: findName(headers, { ts_event: 1, time: 1, timestamp: 1, datetime: 1, date: 1 }),
      open: findName(headers, OPEN_NAMES),
      high: findName(headers, HIGH_NAMES),
      low: findName(headers, LOW_NAMES),
      close: findName(headers, CLOSE_NAMES),
      volume: findName(headers, VOL_NAMES),
      symbol: headers.indexOf("symbol") !== -1 ? headers.indexOf("symbol") : findName(headers, SYM_NAMES)
    };
    if (idx.time < 0 || idx.open < 0 || idx.high < 0 || idx.low < 0 || idx.close < 0) {
      result.needsMapping = true;
      result.errors.push("Choose which column is time, open, high, low, and close.");
      return result;
    }
    var rows = [];
    var dropped = 0;
    for (var i = 1; i < lines.length; i++) {
      var cols = splitCsvLine(lines[i], delim);
      var t = parseTime(cols[idx.time], format === "tradingview" ? "utc" : "et");
      var bar = buildBar(
        t,
        parseNumber(cols[idx.open]),
        parseNumber(cols[idx.high]),
        parseNumber(cols[idx.low]),
        parseNumber(cols[idx.close]),
        idx.volume >= 0 ? parseNumber(cols[idx.volume]) : 0,
        idx.symbol >= 0 ? String(cols[idx.symbol] || "").trim() : ""
      );
      if (!bar) dropped++;
      else rows.push(bar);
    }
    result.dropped = dropped;
    if (dropped) result.warnings.push(dropped + " row" + (dropped === 1 ? "" : "s") + " skipped.");
    if (format !== "tradingview") scalePrices(rows, result);
    if (format === "generic" || format === "ninjatrader") {
      result.warnings.push("Times without a timezone are read as US Eastern.");
    }
    return finishBars(result, rows, options && options.symbol);
  }

  function parseNinja(lines, options) {
    var start = 0;
    if (!ninjaMatch(lines[0]) && lines.length > 1 && ninjaMatch(lines[1])) start = 1;
    var delim = lines[start].indexOf(";") !== -1 ? ";" : ",";
    var result = baseResult("ninjatrader");
    result.delimiter = delim;
    var rows = [];
    var dropped = 0;
    for (var i = start; i < lines.length; i++) {
      if (!ninjaMatch(lines[i]) && i === start) continue;
      var cols = splitCsvLine(lines[i], delim);
      var match = /^(\d{4})(\d{2})(\d{2})\s+(\d{2})(\d{2})(\d{2})$/.exec(String(cols[0] || "").trim());
      var t = match ? time.etWallToUtcMs(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6])) : null;
      var bar = buildBar(t, parseNumber(cols[1]), parseNumber(cols[2]), parseNumber(cols[3]), parseNumber(cols[4]), parseNumber(cols[5]), "");
      if (!bar) dropped++;
      else rows.push(bar);
    }
    result.dropped = dropped;
    result.warnings.push("NinjaTrader times are read as US Eastern.");
    if (dropped) result.warnings.push(dropped + " row" + (dropped === 1 ? "" : "s") + " skipped.");
    return finishBars(result, rows, options && options.symbol);
  }

  function aliasIndexes(headers) {
    var idx = {
      time: findName(headers, TIME_NAMES),
      open: findName(headers, OPEN_NAMES),
      high: findName(headers, HIGH_NAMES),
      low: findName(headers, LOW_NAMES),
      close: findName(headers, CLOSE_NAMES),
      volume: findName(headers, VOL_NAMES),
      symbol: findName(headers, SYM_NAMES)
    };
    if (idx.time < 0 || idx.open < 0 || idx.high < 0 || idx.low < 0 || idx.close < 0) return null;
    return idx;
  }

  function parse(text, options) {
    var opt = options || {};
    var lines = nonEmptyLines(text);
    if (!lines.length) {
      var empty = baseResult("");
      empty.errors.push("The file is empty.");
      return empty;
    }
    if (opt.mapping) {
      var delim = opt.delimiter || detectDelim(lines[0]);
      var headers = splitCsvLine(lines[0], delim).map(normHeader);
      var mapped = {
        time: columnIndex(headers, opt.mapping.time),
        open: columnIndex(headers, opt.mapping.open),
        high: columnIndex(headers, opt.mapping.high),
        low: columnIndex(headers, opt.mapping.low),
        close: columnIndex(headers, opt.mapping.close),
        volume: columnIndex(headers, opt.mapping.volume),
        symbol: columnIndex(headers, opt.mapping.symbol)
      };
      return parseTable(lines, delim, headers, "generic", opt, mapped);
    }
    var ninjaAt = -1;
    for (var i = 0; i < lines.length && i < 5; i++) {
      if (ninjaMatch(lines[i])) { ninjaAt = i; break; }
    }
    if (ninjaAt >= 0 && ninjaAt < 3) return parseNinja(lines, opt);
    var delimMain = detectDelim(lines[0]);
    var headers = splitCsvLine(lines[0], delimMain).map(normHeader);
    if (headers.indexOf("ts_event") !== -1) return parseTable(lines, delimMain, headers, "databento", opt);
    var alias = aliasIndexes(headers);
    if (!alias) {
      var needs = baseResult("");
      needs.needsMapping = true;
      needs.headers = headers;
      needs.delimiter = delimMain;
      needs.preview = lines.slice(1, 4).map(function (line) { return splitCsvLine(line, delimMain); });
      needs.errors.push("Choose which column is time, open, high, low, and close.");
      return needs;
    }
    var sample = splitCsvLine(lines[1] || "", delimMain);
    var sampleTime = String(sample[alias.time] || "").trim();
    var format = headers[alias.time] === "time" && /^-?\d+(\.\d+)?$/.test(sampleTime) ? "tradingview" : "generic";
    return parseTable(lines, delimMain, headers, format, opt, alias);
  }

  return {
    parse: parse,
    splitCsvLine: splitCsvLine,
    parseTime: parseTime
  };
});
