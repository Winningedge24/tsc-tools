/* Parsed bars live in IndexedDB and stay on this device.
   Replay sessions (cursor, trades, settings, drawings) live in localStorage.
   Drawings also stay in tsc-bt-drawings-v1, one list per dataset, as the
   signed-out cache. When the site header has a Discord session, the session
   object — drawings included — syncs to public.backtest_sessions through the
   public anon key. No service-role key. The row stays under 1MB. */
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
  var DRAW_KEY = "tsc-bt-drawings-v1";
  var DRAW_MERGED_KEY = "tsc-bt-drawings-merged-v1";
  var CLOUD_TABLE = "backtest_sessions";
  var SAVE_MS = 800;
  var READY_MS = 5000;
  var SESSION_CAP = 40;
  var PAYLOAD_LIMIT = 900000;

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

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalizeBook(data) {
    var sessions = [];
    var source = data && Array.isArray(data.sessions) ? data.sessions : [];
    source.forEach(function (session) {
      if (!session || session.id == null || session.id === "") return;
      sessions.push(session);
    });
    return {
      version: 1,
      activeId: data && data.activeId ? String(data.activeId) : "",
      sessions: sessions
    };
  }

  function readLocal() {
    try {
      if (typeof localStorage === "undefined") return emptySessions();
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return emptySessions();
      var data = JSON.parse(raw);
      return normalizeBook(data);
    } catch (err) {
      return emptySessions();
    }
  }

  function writeLocal(copy) {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(SESSION_KEY, JSON.stringify(copy));
    } catch (err) { /* private mode or a full disk */ }
  }

  var memory = null;
  var bookGen = 0;
  var userId = "";
  var cloudClient = null;
  var saveTimer = null;
  var applyingCloud = false;
  var readyInfo = null;
  var readyResolve = null;
  var listeners = [];
  var pushTail = Promise.resolve();
  var authSerial = 0;

  function readSessions() {
    if (!memory) memory = readLocal();
    return clone(memory);
  }

  function writeSessions(data) {
    var copy = normalizeBook(data);
    memory = copy;
    bookGen += 1;
    writeLocal(copy);
    if (!applyingCloud && userId && cloudClient) scheduleCloudSave();
    return clone(copy);
  }

  function fnv1a(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rowIdForSession(id) {
    var text = String(id || "");
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return text.toLowerCase();
    var hex = "";
    var n;
    for (n = 0; n < 4; n++) hex += ("00000000" + fnv1a(text + "\0" + n).toString(16)).slice(-8);
    var variant = ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16);
    if (variant.length < 2) variant = "0" + variant;
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-5" + hex.slice(13, 16) + "-" + variant + hex.slice(18, 20) + "-" + hex.slice(20, 32);
  }

  function asObject(value) {
    if (typeof value === "string") {
      try { value = JSON.parse(value); } catch (err) { return {}; }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return value;
  }

  function isoOrEmpty(value) {
    var text = String(value || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(text)) return "";
    var ms = Date.parse(text);
    if (!isFinite(ms)) return "";
    return new Date(ms).toISOString();
  }

  function sessionFromCloudRow(row) {
    var data = clone(asObject(row && row.data));
    var bookActiveId = data.bookActiveId ? String(data.bookActiveId) : "";
    delete data.bookActiveId;
    if (!data.id && row && row.id) data.id = String(row.id);
    if (row && row.name && !data.name) data.name = String(row.name);
    if (!data.createdAt && row && row.created_at) data.createdAt = isoOrEmpty(row.created_at) || String(row.created_at);
    if (!data.updatedAt && row && row.updated_at) data.updatedAt = isoOrEmpty(row.updated_at) || String(row.updated_at);
    var updatedAt = String(data.updatedAt || (row && row.updated_at) || "");
    return {
      session: data.id ? data : null,
      bookActiveId: bookActiveId,
      updatedAt: updatedAt
    };
  }

  function mergeSessionBooks(localBook, cloudRows) {
    var local = normalizeBook(localBook);
    var map = {};
    local.sessions.forEach(function (session) {
      map[String(session.id)] = clone(session);
    });
    var seen = {};
    var activeId = "";
    var activeStamp = "";
    (cloudRows || []).forEach(function (row) {
      var parsed = sessionFromCloudRow(row);
      if (!parsed.session) return;
      var id = String(parsed.session.id);
      seen[id] = true;
      var prev = map[id];
      if (!prev || String(parsed.updatedAt || "") >= String(prev.updatedAt || "")) map[id] = parsed.session;
      var stamp = String(parsed.updatedAt || "");
      if (parsed.bookActiveId && stamp >= activeStamp) {
        activeStamp = stamp;
        activeId = parsed.bookActiveId;
      }
    });
    var sessions = Object.keys(map).map(function (key) { return map[key]; });
    sessions.sort(function (a, b) {
      return String(a.updatedAt || "").localeCompare(String(b.updatedAt || ""));
    });
    if (sessions.length > SESSION_CAP) sessions = sessions.slice(sessions.length - SESSION_CAP);
    var ids = {};
    sessions.forEach(function (session) { ids[String(session.id)] = true; });
    var nextActive = activeId && ids[activeId] ? activeId : (ids[local.activeId] ? local.activeId : (sessions.length ? String(sessions[sessions.length - 1].id) : ""));
    var upload = local.sessions.filter(function (session) {
      return session && session.id && !seen[String(session.id)] && ids[String(session.id)];
    });
    return {
      book: { version: 1, activeId: nextActive, sessions: sessions },
      upload: upload
    };
  }

  function byteLength(text) {
    var n = 0;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c >= 0xD800 && c <= 0xDBFF) {
        n += 4;
        i += 1;
      } else n += 3;
    }
    return n;
  }

  function sessionPayload(session, activeId) {
    if (!session || session.id == null || session.id === "") return null;
    var data = clone(session);
    delete data.bookActiveId;
    data.bookActiveId = activeId || "";
    if (!Array.isArray(data.drawings)) data.drawings = [];
    else data.drawings = data.drawings.slice();
    var encoded = "";
    try { encoded = JSON.stringify(data); } catch (err) { return null; }
    var drawings = data.drawings;
    while (drawings.length && byteLength(encoded) > PAYLOAD_LIMIT) {
      drawings.pop();
      data.drawings = drawings;
      try { encoded = JSON.stringify(data); } catch (err2) { return null; }
    }
    if (byteLength(encoded) > PAYLOAD_LIMIT) return null;
    return data;
  }

  function readDrawCache() {
    try {
      if (typeof localStorage === "undefined") return {};
      var data = JSON.parse(localStorage.getItem(DRAW_KEY) || "{}");
      if (!data || typeof data !== "object" || Array.isArray(data)) return {};
      return data;
    } catch (err) {
      return {};
    }
  }

  function drawingsWereMerged() {
    try {
      return typeof localStorage !== "undefined" && localStorage.getItem(DRAW_MERGED_KEY) === "1";
    } catch (err) {
      return false;
    }
  }

  function markDrawingsMerged() {
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(DRAW_MERGED_KEY, "1");
    } catch (err) { /* private mode */ }
  }

  function unionDrawings(existing, extra) {
    var seen = {};
    var out = [];
    function add(list) {
      (list || []).forEach(function (item) {
        if (!item || typeof item !== "object") return;
        var id = item.id == null ? "" : String(item.id);
        if (!id || seen[id]) return;
        seen[id] = true;
        out.push(item);
      });
    }
    add(existing);
    var before = out.length;
    add(extra);
    return { items: out, added: out.length > before };
  }

  function mergeDrawingsIntoBook(book, cache) {
    var next = normalizeBook(book);
    var changed = false;
    var stamp = new Date().toISOString();
    next.sessions.forEach(function (session) {
      var local = cache && session.datasetId ? cache[String(session.datasetId)] : null;
      if (!Array.isArray(local) || !local.length) return;
      var merged = unionDrawings(session.drawings, local);
      if (!merged.added) return;
      session.drawings = merged.items;
      session.updatedAt = stamp;
      changed = true;
    });
    return { book: next, changed: changed };
  }

  function missingDatasetPrompt(session) {
    var summary = session && session.summary ? session.summary : {};
    var name = summary.datasetName || "the same data file";
    var symbol = summary.symbol || "";
    var tf = (session && session.tf) || summary.tf || "";
    var label = String(name);
    if (symbol && label.indexOf(String(symbol)) === -1) label += " (" + symbol + ")";
    if (tf) label += " · " + tf;
    return "Load " + label + " to continue this replay. The cursor is saved.";
  }

  function cloudRow(session, activeId) {
    if (!session || !session.id || !userId) return null;
    var data = sessionPayload(session, activeId);
    if (!data) return null;
    var name = String(session.name || "Replay").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80) || "Replay";
    var row = {
      id: rowIdForSession(session.id),
      user_id: userId,
      name: name,
      data: data,
      updated_at: isoOrEmpty(session.updatedAt) || new Date().toISOString()
    };
    var created = isoOrEmpty(session.createdAt);
    if (created) row.created_at = created;
    return row;
  }

  function emit(info) {
    var book = readSessions();
    var meta = info || { signedIn: !!userId, hydrated: false };
    listeners.forEach(function (fn) {
      try { fn(book, meta); } catch (err) { /* a listener cannot break sync */ }
    });
  }

  function finishReady(info) {
    if (readyInfo) return;
    readyInfo = info;
    if (readyResolve) readyResolve(info);
  }

  function whenReady() {
    if (readyInfo) return Promise.resolve(readyInfo);
    return new Promise(function (resolve) {
      readyResolve = resolve;
      setTimeout(function () {
        finishReady({ signedIn: !!userId, hydrated: false });
      }, READY_MS);
    });
  }

  function scheduleCloudSave() {
    if (!userId || !cloudClient) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      enqueuePush(readSessions());
    }, SAVE_MS);
  }

  function enqueuePush(book) {
    var gen = bookGen;
    var snapshot = clone(normalizeBook(book));
    pushTail = pushTail.then(function () {
      if (!userId || !cloudClient || gen !== bookGen) return null;
      return pushBook(snapshot);
    }).catch(function () { return null; });
    return pushTail;
  }

  function pushBook(book) {
    var rows = [];
    book.sessions.forEach(function (session) {
      var row = cloudRow(session, book.activeId);
      if (row) rows.push(row);
    });
    var keep = {};
    rows.forEach(function (row) { keep[row.id] = true; });
    var write = rows.length
      ? cloudClient.from(CLOUD_TABLE).upsert(rows, { onConflict: "id" })
      : Promise.resolve({ error: null, data: null });
    return Promise.resolve(write).then(function (result) {
      if (!result || result.error) return null;
      return cloudClient.from(CLOUD_TABLE).select("id").eq("user_id", userId);
    }).then(function (listed) {
      if (!listed || listed.error) return null;
      var gone = [];
      (listed.data || []).forEach(function (row) {
        var id = String(row.id || "").toLowerCase();
        if (!keep[id]) gone.push(row.id);
      });
      if (!gone.length) return null;
      return cloudClient.from(CLOUD_TABLE).delete().in("id", gone).eq("user_id", userId);
    });
  }

  function pullAndMerge(serial) {
    return Promise.resolve(cloudClient.from(CLOUD_TABLE).select("id,name,data,created_at,updated_at").eq("user_id", userId).order("updated_at", { ascending: true })).then(function (result) {
      if (serial !== authSerial) return;
      if (!result || result.error) throw result && result.error;
      var merged = mergeSessionBooks(readSessions(), result.data || []);
      var foldDrawings = !drawingsWereMerged();
      if (foldDrawings) merged.book = mergeDrawingsIntoBook(merged.book, readDrawCache()).book;
      applyingCloud = true;
      try { writeSessions(merged.book); }
      finally { applyingCloud = false; }
      if (foldDrawings) markDrawingsMerged();
      return enqueuePush(readSessions());
    });
  }

  function acceptAuth(user, client) {
    if (client) cloudClient = client;
    var nextId = user && user.id ? String(user.id) : "";
    if (nextId === userId && (nextId ? readyInfo && readyInfo.hydrated : readyInfo)) return;
    authSerial += 1;
    var serial = authSerial;
    userId = nextId;
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!userId) {
      var signedOut = { signedIn: false, hydrated: false };
      emit(signedOut);
      finishReady(signedOut);
      return;
    }
    if (!cloudClient) {
      var missing = { signedIn: true, hydrated: false };
      emit(missing);
      finishReady(missing);
      return;
    }
    pullAndMerge(serial).then(function () {
      if (serial !== authSerial) return;
      var info = { signedIn: true, hydrated: true };
      emit(info);
      finishReady(info);
    }).catch(function () {
      if (serial !== authSerial) return;
      var failed = { signedIn: true, hydrated: false };
      emit(failed);
      finishReady(failed);
    });
  }

  function onChange(fn) {
    if (typeof fn !== "function") return function () {};
    listeners.push(fn);
    return function () {
      listeners = listeners.filter(function (item) { return item !== fn; });
    };
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("tsc-auth", function (event) {
      var detail = event && event.detail ? event.detail : {};
      acceptAuth(detail.user || null, detail.client || null);
    });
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
    whenReady: whenReady,
    isSignedIn: function () { return !!userId; },
    onChange: onChange,
    rowIdForSession: rowIdForSession,
    sessionFromCloudRow: sessionFromCloudRow,
    mergeSessionBooks: mergeSessionBooks,
    mergeDrawingsIntoBook: mergeDrawingsIntoBook,
    sessionPayload: sessionPayload,
    missingDatasetPrompt: missingDatasetPrompt,
    byteLength: byteLength,
    PAYLOAD_LIMIT: PAYLOAD_LIMIT,
    compactBars: compactBars,
    expandBars: expandBars
  };
});
