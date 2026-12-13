/* Bring-your-own Databento key helpers for the manual backtest.
   Pure functions: no DOM and no network. The page sends the key only as
   the x-databento-key header on the user's own proxy request. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscDatabento = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PROXY_URL = "https://uerrtweedpjnputjvjub.supabase.co/functions/v1/databento-proxy";
  var KEY_STORAGE = "tsc-bt-databento-key";
  var CREDIT_STORAGE = "tsc-bt-databento-credits";
  var CREDIT_AT_STORAGE = "tsc-bt-databento-credits-at";
  var CREDIT_ROW_ID = "databento-credits";
  var CREDIT_START = 125;
  var LOW_CREDIT = 15;
  var DATASET = "GLBX.MDP3";
  var SCHEMA = "ohlcv-1m";
  var STYPE_IN = "continuous";
  var MONTHS = "FGHJKMNQUVXZ";
  var REUSE_NOTICE = "Already saved in your library — $0 (reuses your existing dataset)";
  var ROOTS = [
    { root: "MNQ", name: "Micro Nasdaq-100" },
    { root: "NQ", name: "Nasdaq-100" },
    { root: "ES", name: "E-mini S&P 500" },
    { root: "MES", name: "Micro E-mini S&P 500" },
    { root: "YM", name: "E-mini Dow" },
    { root: "MYM", name: "Micro E-mini Dow" },
    { root: "RTY", name: "E-mini Russell 2000" },
    { root: "M2K", name: "Micro E-mini Russell 2000" },
    { root: "GC", name: "Gold" },
    { root: "MGC", name: "Micro Gold" },
    { root: "CL", name: "Crude Oil" },
    { root: "MCL", name: "Micro Crude Oil" },
    { root: "ZB", name: "30-Year Bond" },
    { root: "ZN", name: "10-Year Note" },
    { root: "6E", name: "Euro FX" }
  ];

  function pad(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function utcDay(ms) {
    var d = new Date(Number(ms));
    if (!isFinite(d.getTime())) return "";
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  function rootOf(symbol) {
    var s = String(symbol || "").trim().toUpperCase();
    var space = s.indexOf(" ");
    if (space > 0) s = s.slice(0, space);
    if (!s) return "";
    var dot = s.indexOf(".");
    if (dot > 0) s = s.slice(0, dot);
    s = s.replace(/[^A-Z0-9]/g, "");
    if (!s) return "";
    var year = /(\d{1,2})$/.exec(s);
    if (year && s.length - year[1].length >= 2) {
      var head = s.slice(0, -year[1].length);
      var month = head.charAt(head.length - 1);
      if (MONTHS.indexOf(month) !== -1) {
        var outright = head.slice(0, -1);
        if (/^[A-Z0-9]{1,6}$/.test(outright)) return outright;
      }
    }
    if (!/^[A-Z0-9]{1,8}$/.test(s)) return "";
    return s;
  }

  function suggestions(query) {
    var raw = String(query || "").trim().toUpperCase();
    if (!raw) return ROOTS.slice(0, 8);
    var q = raw.replace(/[^A-Z0-9]/g, "");
    var rooted = rootOf(raw);
    var ranked = ROOTS.filter(function (item) {
      return item.root.indexOf(q) !== -1 || item.name.toUpperCase().indexOf(raw) !== -1 || item.root === rooted;
    });
    ranked.sort(function (a, b) {
      function rank(item) {
        if (item.root === q || item.root === rooted) return 0;
        if (q && item.root.indexOf(q) === 0) return 1;
        return 2;
      }
      var diff = rank(a) - rank(b);
      if (diff) return diff;
      return a.root < b.root ? -1 : a.root > b.root ? 1 : 0;
    });
    var known = {};
    ranked.forEach(function (item) { known[item.root] = true; });
    var starts = ranked.some(function (item) { return q && item.root.indexOf(q) === 0; });
    if (rooted && rooted === q && !known[rooted] && !starts) {
      ranked.push({ root: rooted, name: "Custom CME root", custom: true });
    }
    return ranked.slice(0, 8);
  }

  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
    var ms = Date.parse(value + "T00:00:00Z");
    return isFinite(ms) && utcDay(ms) === value;
  }

  function rangeQuery(root, startDate, endDate) {
    return {
      dataset: DATASET,
      symbols: root + ".v.0",
      schema: SCHEMA,
      stype_in: STYPE_IN,
      start: startDate + "T00:00:00Z",
      end: endDate + "T23:59:00Z"
    };
  }

  function covers(startMs, endMs, startDate, endDate) {
    if (!validDate(startDate) || !validDate(endDate) || endDate < startDate) return false;
    var first = utcDay(startMs);
    var last = utcDay(endMs);
    if (!first || !last) return false;
    return first <= startDate && last >= endDate;
  }

  function findCovering(rows, root, startDate, endDate) {
    var want = rootOf(root);
    if (!want) return null;
    var best = null;
    (rows || []).forEach(function (row) {
      if (!row || row.demo) return;
      var sym = rootOf(row.symbol) || rootOf(row.filename) || rootOf(row.name);
      if (sym !== want) return;
      if (!covers(row.start, row.end, startDate, endDate)) return;
      if (!best || String(row.savedAt || "") > String(best.savedAt || "")) best = row;
    });
    return best;
  }

  function addUtcDays(dateStr, days) {
    var ms = Date.parse(String(dateStr) + "T00:00:00Z");
    if (!isFinite(ms)) return "";
    return utcDay(ms + days * 86400000);
  }

  /* A full-year download has no bar on New Year's Day, and the last session
     can fall on Dec 29–30 when the 31st is a weekend. Pull those edges back
     onto the calendar year so they are not quoted as a one-day gap. */
  function widenYearEdges(first, last) {
    var start = first;
    var end = last;
    if (/^\d{4}-01-0[23]$/.test(start)) start = start.slice(0, 4) + "-01-01";
    if (/^\d{4}-12-(29|30)$/.test(end)) end = end.slice(0, 4) + "-12-31";
    return { start: start, end: end };
  }

  function coveragePlan(rows, root, startDate, endDate) {
    var want = rootOf(root);
    if (!want || !validDate(startDate) || !validDate(endDate) || endDate < startDate) {
      return { gaps: [], covers: [] };
    }
    var spans = [];
    (rows || []).forEach(function (row) {
      if (!row || row.demo) return;
      var sym = rootOf(row.symbol) || rootOf(row.filename) || rootOf(row.name);
      if (sym !== want) return;
      var first = utcDay(row.start);
      var last = utcDay(row.end);
      if (!first || !last || last < first) return;
      var wide = widenYearEdges(first, last);
      if (wide.end < startDate || wide.start > endDate) return;
      spans.push({ start: wide.start, end: wide.end, row: row });
    });
    spans.sort(function (a, b) {
      if (a.start < b.start) return -1;
      if (a.start > b.start) return 1;
      var aSaved = String(a.row.savedAt || "");
      var bSaved = String(b.row.savedAt || "");
      if (aSaved < bSaved) return -1;
      if (aSaved > bSaved) return 1;
      return 0;
    });
    var clipped = [];
    spans.forEach(function (span) {
      var start = span.start > startDate ? span.start : startDate;
      var end = span.end < endDate ? span.end : endDate;
      if (start <= end) clipped.push({ start: start, end: end });
    });
    clipped.sort(function (a, b) {
      if (a.start < b.start) return -1;
      if (a.start > b.start) return 1;
      return a.end < b.end ? -1 : a.end > b.end ? 1 : 0;
    });
    var merged = [];
    clipped.forEach(function (span) {
      var prev = merged[merged.length - 1];
      if (!prev) {
        merged.push({ start: span.start, end: span.end });
        return;
      }
      if (span.start <= addUtcDays(prev.end, 1)) {
        if (span.end > prev.end) prev.end = span.end;
      } else {
        merged.push({ start: span.start, end: span.end });
      }
    });
    var gaps = [];
    var cursor = startDate;
    merged.forEach(function (span) {
      if (cursor < span.start) {
        var gapEnd = addUtcDays(span.start, -1);
        if (cursor <= gapEnd) gaps.push({ start: cursor, end: gapEnd });
      }
      var after = addUtcDays(span.end, 1);
      if (after > cursor) cursor = after;
    });
    if (cursor <= endDate) gaps.push({ start: cursor, end: endDate });
    return {
      gaps: gaps,
      covers: spans.map(function (span) { return span.row; })
    };
  }

  function mergedFilename(symbol, start, end) {
    var sym = String(symbol || "").trim();
    if (!sym) return "";
    var a = utcDay(start);
    var b = utcDay(end);
    if (!a || !b) return "";
    if (a > b) {
      var swap = a;
      a = b;
      b = swap;
    }
    return sym + " " + a + " to " + b + ".csv";
  }

  function mergeBars(groups) {
    var seen = Object.create(null);
    var out = [];
    (groups || []).forEach(function (bars) {
      (bars || []).forEach(function (bar) {
        if (!bar || !isFinite(Number(bar.t))) return;
        var key = String(Math.round(Number(bar.t)));
        if (seen[key]) return;
        seen[key] = true;
        out.push(bar);
      });
    });
    out.sort(function (a, b) { return Number(a.t) - Number(b.t); });
    return out;
  }

  function gapCostNotice(gaps, usd) {
    var list = gaps || [];
    var noun = list.length === 1 ? "range" : "ranges";
    var bits = list.map(function (gap) { return gap.start + " to " + gap.end; });
    return "Reusing saved data + fetching missing " + noun + " (" + bits.join(", ") + ") — Estimated cost: " + formatUsd(usd);
  }

  function utcDateString(d) {
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  function presetRange(id, now) {
    if (id === "2025") return { start: "2025-01-01", end: "2025-12-31" };
    var today = now ? new Date(now) : new Date();
    if (!isFinite(today.getTime())) return null;
    var end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    var start = end;
    if (id === "6m") start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 6, end.getUTCDate()));
    else if (id === "3m") start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 3, end.getUTCDate()));
    else if (id === "30d") start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - 30));
    else return null;
    return { start: utcDateString(start), end: utcDateString(end) };
  }

  function formatUsd(value) {
    var n = Number(value);
    if (!isFinite(n)) return "";
    return "$" + n.toFixed(2);
  }

  function readCredits(storage) {
    try {
      if (!storage) return CREDIT_START;
      var raw = storage.getItem(CREDIT_STORAGE);
      if (raw == null || raw === "") return CREDIT_START;
      var n = Number(raw);
      if (!isFinite(n) || n < 0) return CREDIT_START;
      return Math.round(n * 100) / 100;
    } catch (err) {
      return CREDIT_START;
    }
  }

  function readCreditStamp(storage) {
    try {
      if (!storage) return "";
      return String(storage.getItem(CREDIT_AT_STORAGE) || "");
    } catch (err) {
      return "";
    }
  }

  function writeCredits(storage, value, stamp) {
    var n = Math.round(Number(value) * 100) / 100;
    if (!isFinite(n) || n < 0) n = 0;
    if (storage) {
      storage.setItem(CREDIT_STORAGE, String(n));
      var at = stamp == null || stamp === "" ? new Date().toISOString() : String(stamp);
      storage.setItem(CREDIT_AT_STORAGE, at);
    }
    return n;
  }

  function creditRecord(storage) {
    return { balance: readCredits(storage), updatedAt: readCreditStamp(storage) };
  }

  /* Newer updatedAt wins. A signed-in copy with no local stamp replaces
     the device. A device-only balance is uploaded when the account has none. */
  function mergeCredits(local, remote) {
    var left = local || { balance: CREDIT_START, updatedAt: "" };
    var leftBal = Number(left.balance);
    if (!isFinite(leftBal) || leftBal < 0) leftBal = CREDIT_START;
    leftBal = Math.round(leftBal * 100) / 100;
    var leftAt = String(left.updatedAt || "");
    var right = remote && remote.balance != null && remote.balance !== "" && isFinite(Number(remote.balance)) ? remote : null;
    if (!right) {
      var stamp = leftAt || new Date().toISOString();
      return { balance: leftBal, updatedAt: stamp, apply: !leftAt, push: true };
    }
    var rightBal = Math.round(Math.max(0, Number(right.balance)) * 100) / 100;
    var rightAt = String(right.updatedAt || "");
    if (!leftAt && rightAt) return { balance: rightBal, updatedAt: rightAt, apply: true, push: false };
    if (leftAt && rightAt && leftAt > rightAt) return { balance: leftBal, updatedAt: leftAt, apply: false, push: true };
    if (leftAt && rightAt && rightAt > leftAt) return { balance: rightBal, updatedAt: rightAt, apply: true, push: false };
    if (leftAt && rightAt) return { balance: leftBal, updatedAt: leftAt, apply: false, push: false };
    if (leftAt) return { balance: leftBal, updatedAt: leftAt, apply: false, push: true };
    var nextAt = new Date().toISOString();
    return { balance: leftBal, updatedAt: nextAt, apply: true, push: true };
  }

  function creditRow(userId, record) {
    var balance = Math.round(Number(record && record.balance) * 100) / 100;
    if (!isFinite(balance) || balance < 0) balance = 0;
    var at = record && record.updatedAt ? String(record.updatedAt) : new Date().toISOString();
    return {
      user_id: String(userId || ""),
      id: CREDIT_ROW_ID,
      payload: { balance: balance, updatedAt: at },
      updated_at: at,
      deleted: false
    };
  }

  /* Create session on the Databento tab runs while a fetch is still marked
     busy, then runs again once the bars are ready. The second call must
     submit. Treating every busy click as a no-op drops the session and
     leaves the button on "Fetching & creating...". */
  function createAction(input) {
    var opt = input || {};
    if (opt.dbBusy && !opt.fromFetch) return "ignore";
    if (!opt.fromFetch && opt.autoFetch) return "fetch";
    return "submit";
  }

  function warningState(remaining, cost) {
    var left = Number(remaining);
    var low = isFinite(left) && left < LOW_CREDIT;
    var price = cost == null || cost === "" ? null : Number(cost);
    var exceeds = price != null && isFinite(price) && price > left;
    return { show: !!(low || exceeds), low: low, exceeds: exceeds };
  }

  return {
    PROXY_URL: PROXY_URL,
    KEY_STORAGE: KEY_STORAGE,
    CREDIT_STORAGE: CREDIT_STORAGE,
    CREDIT_AT_STORAGE: CREDIT_AT_STORAGE,
    CREDIT_ROW_ID: CREDIT_ROW_ID,
    CREDIT_START: CREDIT_START,
    LOW_CREDIT: LOW_CREDIT,
    DATASET: DATASET,
    SCHEMA: SCHEMA,
    STYPE_IN: STYPE_IN,
    REUSE_NOTICE: REUSE_NOTICE,
    ROOTS: ROOTS,
    rootOf: rootOf,
    suggestions: suggestions,
    validDate: validDate,
    rangeQuery: rangeQuery,
    utcDay: utcDay,
    covers: covers,
    findCovering: findCovering,
    addUtcDays: addUtcDays,
    coveragePlan: coveragePlan,
    mergedFilename: mergedFilename,
    mergeBars: mergeBars,
    gapCostNotice: gapCostNotice,
    presetRange: presetRange,
    formatUsd: formatUsd,
    readCredits: readCredits,
    readCreditStamp: readCreditStamp,
    writeCredits: writeCredits,
    creditRecord: creditRecord,
    mergeCredits: mergeCredits,
    creditRow: creditRow,
    warningState: warningState,
    createAction: createAction
  };
});
