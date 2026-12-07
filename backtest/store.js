/* Parsed bars live in IndexedDB. Replay sessions (cursor, trades, settings)
   live in localStorage. Nothing is uploaded. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscBacktestStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DB_NAME = "tsc-backtest-v1";
  var DB_STORE = "datasets";
  var SESSION_KEY = "tsc-backtest-sessions-v1";

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("no-idb"));
        return;
      }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: "id" });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("idb")); };
    });
  }

  function withStore(mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, mode);
        var store = tx.objectStore(DB_STORE);
        var result;
        try { result = fn(store); }
        catch (err) { reject(err); return; }
        result.onsuccess = function () { resolve(result.result); };
        result.onerror = function () { reject(result.error || new Error("idb")); };
      });
    });
  }

  function compactBars(bars) {
    var out = new Array(bars.length);
    for (var i = 0; i < bars.length; i++) {
      var bar = bars[i];
      out[i] = [bar.t, bar.o, bar.h, bar.l, bar.c, bar.v];
    }
    return out;
  }

  function expandBars(rows) {
    var out = new Array(rows.length);
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      out[i] = { t: row[0], o: row[1], h: row[2], l: row[3], c: row[4], v: row[5] };
    }
    return out;
  }

  function putDataset(dataset) {
    var copy = {
      id: dataset.id,
      name: dataset.name,
      symbol: dataset.symbol || "",
      source: dataset.source || "",
      barMs: dataset.barMs || null,
      savedAt: dataset.savedAt || new Date().toISOString(),
      demo: dataset.demo === true,
      bars: compactBars(dataset.bars || [])
    };
    return withStore("readwrite", function (store) { return store.put(copy); }).then(function () { return copy.id; });
  }

  function getDataset(id) {
    return withStore("readonly", function (store) { return store.get(id); }).then(function (row) {
      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        symbol: row.symbol || "",
        source: row.source || "",
        barMs: row.barMs || null,
        savedAt: row.savedAt || "",
        demo: row.demo === true,
        bars: expandBars(row.bars || [])
      };
    });
  }

  function listDatasets() {
    return withStore("readonly", function (store) { return store.getAll(); }).then(function (rows) {
      return (rows || []).map(function (row) {
        return {
          id: row.id,
          name: row.name,
          symbol: row.symbol || "",
          source: row.source || "",
          barMs: row.barMs || null,
          savedAt: row.savedAt || "",
          demo: row.demo === true,
          count: (row.bars && row.bars.length) || 0
        };
      }).sort(function (a, b) { return String(b.savedAt).localeCompare(String(a.savedAt)); });
    });
  }

  function deleteDataset(id) {
    return withStore("readwrite", function (store) { return store.delete(id); });
  }

  function emptySessions() {
    return { version: 1, activeId: "", sessions: [] };
  }

  function readSessions() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return emptySessions();
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.sessions)) return emptySessions();
      return { version: 1, activeId: data.activeId || "", sessions: data.sessions };
    } catch (err) {
      return emptySessions();
    }
  }

  function writeSessions(data) {
    var copy = {
      version: 1,
      activeId: data.activeId || "",
      sessions: data.sessions || []
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(copy));
    return copy;
  }

  return {
    DB_NAME: DB_NAME,
    SESSION_KEY: SESSION_KEY,
    putDataset: putDataset,
    getDataset: getDataset,
    listDatasets: listDatasets,
    deleteDataset: deleteDataset,
    readSessions: readSessions,
    writeSessions: writeSessions,
    compactBars: compactBars,
    expandBars: expandBars
  };
});
