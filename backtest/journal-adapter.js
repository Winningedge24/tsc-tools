/* Writes closed replay trades into the existing journal (tsc-journal-v1).
   Only the new trades are normalized. Trades already in the journal
   are left as they were stored, including fields this page does not know. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscBacktestJournal = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var STORAGE_KEY = "tsc-journal-v1";

  function journalApi() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    if (scope && scope.TscJournal && scope.TscJournal.normalizeTrade) return scope.TscJournal;
    if (typeof require === "function") return require("../journal/journal.js");
    return null;
  }

  function timeApi() {
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    if (scope && scope.TscBacktestTime) return scope.TscBacktestTime;
    if (typeof require === "function") return require("./time.js");
    return null;
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function safeId(value) {
    return String(value || "").replace(/[^A-Za-z0-9|.:_-]/g, "").slice(0, 60);
  }

  function rootSymbol(symbol) {
    var text = String(symbol || "").trim().toUpperCase();
    if (/^[A-Z0-9][A-Z0-9./-]{0,15}$/.test(text)) return text;
    var letters = text.replace(/[^A-Z0-9./-]/g, "");
    if (/^[A-Z0-9][A-Z0-9./-]{0,15}$/.test(letters)) return letters;
    return "MNQ";
  }

  function draftFor(trade, meta, now, id) {
    var info = meta || {};
    var clock = timeApi();
    var tradedAt = clock && trade.entryTime ? clock.formatTradedAt(trade.entryTime) : String(trade.tradedAt || "");
    var reason = trade.reason === "stop" || trade.reason === "target" || trade.reason === "manual" ? trade.reason : "manual";
    var sessionId = "";
    var api = journalApi();
    if (api && api.sessionFromLocal && tradedAt) {
      var session = api.sessionFromLocal(tradedAt, "America/New_York");
      sessionId = session && session.id ? session.id : "";
    }
    var hash = "bt|" + safeId(info.sessionId || "replay") + "|" + safeId(trade.id || id);
    var note = "Replay backtest. Exit: " + reason + ".";
    return {
      id: id,
      createdAt: now,
      updatedAt: now,
      tradedAt: tradedAt,
      symbol: rootSymbol(info.symbol),
      side: trade.side === "short" ? "short" : "long",
      size: trade.contracts,
      entry: trade.entry,
      exit: trade.exit,
      stop: trade.stop == null ? null : trade.stop,
      target: trade.target == null ? null : trade.target,
      pnl: trade.pnl,
      pnlMode: "points",
      pointValue: trade.pointValue != null ? trade.pointValue : info.pointValue,
      setup: "",
      tags: ["Backtest"],
      followedRules: null,
      emotions: [],
      mistakes: [],
      notes: note,
      chartUrl: "",
      sample: false,
      session: sessionId,
      exitReason: reason,
      needsReview: true,
      importHash: hash,
      importSource: "backtest",
      entryVersion: 2
    };
  }

  function addTrades(journal, trades, meta, nowIso) {
    var api = journalApi();
    if (!api) return { ok: false, added: 0, skipped: 0, errors: ["Journal code is not loaded."], journal: null, json: "" };
    var now = nowIso || new Date().toISOString();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(now)) {
      return { ok: false, added: 0, skipped: 0, errors: ["Clock time was not a timestamp."], journal: null, json: "" };
    }
    var next = journal && typeof journal === "object" ? clone(journal) : api.emptyJournal();
    if (typeof next.schemaVersion === "number" && next.schemaVersion > api.SCHEMA_VERSION) {
      return { ok: false, added: 0, skipped: 0, errors: ["This journal is from a newer version. Reload the site, then try again."], journal: null, json: "" };
    }
    if (!Array.isArray(next.trades)) next.trades = [];
    if (!Array.isArray(next.notes)) next.notes = [];
    if (!Array.isArray(next.tombstones)) next.tombstones = [];
    if (next.schemaVersion == null) next.schemaVersion = api.SCHEMA_VERSION;
    var seen = {};
    next.trades.forEach(function (trade) {
      if (trade && trade.importHash) seen[trade.importHash] = true;
    });
    var added = 0;
    var skipped = 0;
    var errors = [];
    (trades || []).forEach(function (trade, index) {
      var id = api.createId();
      var draft = draftFor(trade, meta, now, id);
      if (seen[draft.importHash]) {
        skipped++;
        return;
      }
      var norm = api.normalizeTrade(draft);
      if (!norm.ok) {
        errors.push("Trade " + (index + 1) + ": " + norm.errors[0]);
        return;
      }
      next = api.upsertTrade(next, norm.trade);
      seen[draft.importHash] = true;
      added++;
    });
    return {
      ok: errors.length === 0,
      added: added,
      skipped: skipped,
      errors: errors,
      journal: next,
      json: api.serializeJournal(next)
    };
  }

  function addToBrowser(trades, meta) {
    var scope = typeof globalThis !== "undefined" ? globalThis : window;
    var store = scope.localStorage;
    if (!store) return { ok: false, added: 0, skipped: 0, errors: ["This browser has no local storage."] };
    var raw = "";
    try { raw = store.getItem(STORAGE_KEY) || ""; }
    catch (err) { return { ok: false, added: 0, skipped: 0, errors: ["The journal could not be read."] }; }
    var parsed = null;
    if (raw) {
      try { parsed = JSON.parse(raw); }
      catch (err2) { return { ok: false, added: 0, skipped: 0, errors: ["The journal file in this browser could not be read."] }; }
    }
    var result = addTrades(parsed, trades, meta, new Date().toISOString());
    if (!result.json || (result.added === 0 && !result.ok)) return result;
    if (result.added > 0) {
      try { store.setItem(STORAGE_KEY, result.json); }
      catch (err3) {
        result.ok = false;
        result.errors.push("The journal could not be saved in this browser.");
      }
    }
    return result;
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    addTrades: addTrades,
    addToBrowser: addToBrowser,
    rootSymbol: rootSymbol
  };
});
