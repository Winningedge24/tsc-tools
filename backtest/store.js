/* Parsed bars live in IndexedDB and stay on this device.
   Replay sessions (cursor, trades, settings, drawings) live in localStorage.
   Drawings also stay in tsc-bt-drawings-v1, one list per dataset, as the
   signed-out cache. When the site header has a Discord session, the session
   object — drawings included — syncs to public.backtest_sessions through the
   public anon key. No service-role key. The row stays under 1MB.
   Signed-in uploads also gzip the parsed file into the private
   backtest-datasets bucket at <user.id>/<datasetId>.json.gz. A lightweight
   catalog (hash, path, size, symbol, dates) rides along in the synced book.
   Each device downloads a file once and keeps it in IndexedDB. Guests never
   touch storage. */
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
  var DATASET_BUCKET = "backtest-datasets";
  var DATASET_QUOTA = 10 * 1024 * 1024;
  var CATALOG_KIND = "dataset-catalog";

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
    return { version: 1, activeId: "", sessions: [], datasets: [] };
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
      sessions: sessions,
      datasets: normalizeDatasetList(data && data.datasets)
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
      book: {
        version: 1,
        activeId: nextActive,
        sessions: sessions,
        datasets: normalizeDatasetList(local.datasets)
      },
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
    var catalog = catalogCloudRow(book && book.datasets);
    if (catalog) rows.push(catalog);
    var keep = {};
    rows.forEach(function (row) { keep[row.id] = true; });
    keep[rowIdForSession("dataset-catalog")] = true;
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
      var split = splitCloudRows(result.data || []);
      var merged = mergeSessionBooks(readSessions(), split.sessions);
      merged.book.datasets = mergeDatasetCatalogs(readSessions().datasets, split.datasets);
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

  function toU8(bytes) {
    if (bytes instanceof Uint8Array) return bytes;
    if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
    if (typeof bytes === "string") {
      if (typeof TextEncoder === "function") return new TextEncoder().encode(bytes);
      var raw = new Uint8Array(bytes.length);
      for (var i = 0; i < bytes.length; i++) raw[i] = bytes.charCodeAt(i) & 255;
      return raw;
    }
    return new Uint8Array(bytes || []);
  }

  function decodeUtf8(bytes) {
    var src = toU8(bytes);
    if (typeof TextDecoder === "function") return new TextDecoder("utf-8").decode(src);
    var out = "";
    var size = 0x8000;
    for (var i = 0; i < src.length; i += size) {
      out += String.fromCharCode.apply(null, src.subarray(i, Math.min(src.length, i + size)));
    }
    return out;
  }

  function rotr32(n, x) { return (x >>> n) | (x << (32 - n)); }

  function sha256Bytes(bytes) {
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var src = toU8(bytes);
    var bitHi = Math.floor(src.length / 0x20000000);
    var bitLo = (src.length << 3) >>> 0;
    var withOne = src.length + 1 + 8;
    var pad = (64 - (withOne % 64)) % 64;
    var data = new Uint8Array(src.length + 1 + pad + 8);
    data.set(src);
    data[src.length] = 0x80;
    var view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    view.setUint32(data.length - 8, bitHi);
    view.setUint32(data.length - 4, bitLo);
    var w = new Uint32Array(64);
    for (var i = 0; i < data.length; i += 64) {
      var t;
      for (t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4);
      for (t = 16; t < 64; t++) {
        var s0 = rotr32(7, w[t - 15]) ^ rotr32(18, w[t - 15]) ^ (w[t - 15] >>> 3);
        var s1 = rotr32(17, w[t - 2]) ^ rotr32(19, w[t - 2]) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr32(6, e) ^ rotr32(11, e) ^ rotr32(25, e);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
        var S0 = rotr32(2, a) ^ rotr32(13, a) ^ rotr32(22, a);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0;
      H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0;
      H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0;
      H[7] = (H[7] + h) >>> 0;
    }
    var hex = "";
    for (i = 0; i < 8; i++) hex += ("00000000" + H[i].toString(16)).slice(-8);
    return hex;
  }

  function hashMaterial(fileBytes, symbol, mapping) {
    var extra = "|" + String(symbol || "");
    if (mapping && typeof mapping === "object") {
      var keys = Object.keys(mapping).sort();
      extra += "|" + keys.map(function (key) { return key + ":" + mapping[key]; }).join(",");
    }
    var head = toU8(fileBytes);
    var tail = toU8(extra);
    var out = new Uint8Array(head.length + tail.length);
    out.set(head, 0);
    out.set(tail, head.length);
    return out;
  }

  var CRC_TABLE = null;
  function crc32(bytes) {
    if (!CRC_TABLE) {
      CRC_TABLE = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        CRC_TABLE[n] = c >>> 0;
      }
    }
    var crc = 0xffffffff;
    var src = toU8(bytes);
    for (var i = 0; i < src.length; i++) crc = CRC_TABLE[(crc ^ src[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function gzipStore(bytes) {
    var src = toU8(bytes);
    var blocks = [];
    var offset = 0;
    do {
      var last = offset + 65535 >= src.length;
      var len = Math.min(65535, src.length - offset);
      if (len < 0) len = 0;
      var block = new Uint8Array(5 + len);
      block[0] = last ? 1 : 0;
      block[1] = len & 255;
      block[2] = (len >> 8) & 255;
      var nlen = (~len) & 0xffff;
      block[3] = nlen & 255;
      block[4] = (nlen >> 8) & 255;
      if (len) block.set(src.subarray(offset, offset + len), 5);
      blocks.push(block);
      offset += len;
    } while (offset < src.length);
    var header = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff]);
    var sum = crc32(src);
    var isize = src.length >>> 0;
    var trailer = new Uint8Array(8);
    trailer[0] = sum & 255;
    trailer[1] = (sum >>> 8) & 255;
    trailer[2] = (sum >>> 16) & 255;
    trailer[3] = (sum >>> 24) & 255;
    trailer[4] = isize & 255;
    trailer[5] = (isize >>> 8) & 255;
    trailer[6] = (isize >>> 16) & 255;
    trailer[7] = (isize >>> 24) & 255;
    var size = header.length + trailer.length;
    blocks.forEach(function (block) { size += block.length; });
    var out = new Uint8Array(size);
    var p = 0;
    out.set(header, 0);
    p = header.length;
    blocks.forEach(function (block) { out.set(block, p); p += block.length; });
    out.set(trailer, p);
    return out;
  }

  function gzipUnwrapStore(bytes) {
    var src = toU8(bytes);
    if (src.length < 18 || src[0] !== 0x1f || src[1] !== 0x8b || src[2] !== 8) return null;
    var flags = src[3];
    var p = 10;
    if (flags & 4) {
      if (p + 2 > src.length) return null;
      p += 2 + (src[p] | (src[p + 1] << 8));
    }
    if (flags & 8) { while (p < src.length && src[p] !== 0) p++; p++; }
    if (flags & 16) { while (p < src.length && src[p] !== 0) p++; p++; }
    if (flags & 2) p += 2;
    var parts = [];
    var total = 0;
    while (p + 8 < src.length) {
      var hdr = src[p];
      var btype = (hdr >> 1) & 3;
      if (btype !== 0) return null;
      p += 1;
      if (p + 4 > src.length) return null;
      var len = src[p] | (src[p + 1] << 8);
      var nlen = src[p + 2] | (src[p + 3] << 8);
      if (((len ^ 0xffff) & 0xffff) !== nlen) return null;
      p += 4;
      if (p + len > src.length) return null;
      parts.push(src.subarray(p, p + len));
      total += len;
      p += len;
      if (hdr & 1) break;
    }
    var merged = new Uint8Array(total);
    var q = 0;
    parts.forEach(function (part) { merged.set(part, q); q += part.length; });
    if (p + 8 > src.length) return null;
    var expect = src[p] | (src[p + 1] << 8) | (src[p + 2] << 16) | (src[p + 3] << 24);
    var size = src[p + 4] | (src[p + 5] << 8) | (src[p + 6] << 16) | (src[p + 7] << 24);
    if ((expect >>> 0) !== crc32(merged) || (size >>> 0) !== (merged.length >>> 0)) return null;
    return merged;
  }

  function gzipBytes(bytes) {
    var src = toU8(bytes);
    if (typeof CompressionStream === "function" && typeof Blob === "function" && typeof Response === "function") {
      try {
        var stream = new Blob([src]).stream().pipeThrough(new CompressionStream("gzip"));
        return new Response(stream).arrayBuffer().then(function (buf) {
          return new Uint8Array(buf);
        }).catch(function () { return gzipStore(src); });
      } catch (err) { /* stored-block gzip still round-trips */ }
    }
    return Promise.resolve(gzipStore(src));
  }

  function gunzipBytes(bytes) {
    var src = toU8(bytes);
    if (typeof DecompressionStream === "function" && typeof Blob === "function" && typeof Response === "function") {
      try {
        var stream = new Blob([src]).stream().pipeThrough(new DecompressionStream("gzip"));
        return new Response(stream).arrayBuffer().then(function (buf) {
          return new Uint8Array(buf);
        }).catch(function () {
          var plain = gzipUnwrapStore(src);
          if (plain) return plain;
          throw new Error("gzip");
        });
      } catch (err2) { /* try the stored-block fallback */ }
    }
    var stored = gzipUnwrapStore(src);
    if (stored) return Promise.resolve(stored);
    return Promise.reject(new Error("gzip"));
  }

  function finiteOrNull(value) {
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function normalizeDatasetMeta(row) {
    if (!row || row.id == null || row.id === "") return null;
    var id = String(row.id);
    if (id === "demo-btcusdt" || row.demo === true) return null;
    return {
      id: id,
      filename: String(row.filename || row.name || "Upload").slice(0, 180),
      symbol: String(row.symbol || "").slice(0, 32),
      barCount: Math.max(0, Number(row.barCount) || 0),
      start: finiteOrNull(row.start),
      end: finiteOrNull(row.end),
      compressedBytes: Math.max(0, Number(row.compressedBytes) || 0),
      storagePath: String(row.storagePath || ""),
      hash: String(row.hash || ""),
      source: String(row.source || ""),
      barMs: row.barMs || null,
      demo: false,
      savedAt: String(row.savedAt || "")
    };
  }

  function normalizeDatasetList(list) {
    var out = [];
    var seen = {};
    (Array.isArray(list) ? list : []).forEach(function (row) {
      var meta = normalizeDatasetMeta(row);
      if (!meta || seen[meta.id]) return;
      seen[meta.id] = true;
      out.push(meta);
    });
    return out;
  }

  function datasetMetas() {
    return normalizeDatasetList(readSessions().datasets);
  }

  function findDatasetMeta(id) {
    var found = null;
    datasetMetas().forEach(function (row) { if (row.id === String(id || "")) found = row; });
    return found;
  }

  function findDatasetByHash(hash) {
    var key = String(hash || "");
    if (!key) return null;
    var found = null;
    datasetMetas().forEach(function (row) {
      if (row.hash !== key) return;
      if (!found) found = row;
      else if (row.storagePath && !found.storagePath) found = row;
      else if (String(row.savedAt) >= String(found.savedAt) && (!found.storagePath || row.storagePath)) found = row;
    });
    return found;
  }

  function rememberDatasetMeta(meta) {
    var row = normalizeDatasetMeta(meta);
    if (!row) return null;
    var book = readSessions();
    var next = [];
    var replaced = false;
    (book.datasets || []).forEach(function (item) {
      if (String(item.id) === row.id) {
        next.push(row);
        replaced = true;
      } else next.push(item);
    });
    if (!replaced) next.push(row);
    book.datasets = next;
    writeSessions(book);
    return row;
  }

  function forgetDatasetMeta(id) {
    var book = readSessions();
    book.datasets = (book.datasets || []).filter(function (item) { return String(item.id) !== String(id); });
    writeSessions(book);
  }

  function mergeDatasetCatalogs(localList, remoteList) {
    var map = {};
    function add(list) {
      normalizeDatasetList(list).forEach(function (row) {
        var prev = map[row.id];
        if (!prev || String(row.savedAt || "") >= String(prev.savedAt || "")) {
          var next = clone(row);
          if (prev && prev.storagePath && !next.storagePath) {
            next.storagePath = prev.storagePath;
            next.compressedBytes = next.compressedBytes || prev.compressedBytes;
          }
          if (prev && prev.hash && !next.hash) next.hash = prev.hash;
          map[row.id] = next;
        } else if (row.storagePath && !prev.storagePath) {
          prev.storagePath = row.storagePath;
          prev.compressedBytes = prev.compressedBytes || row.compressedBytes;
          prev.hash = prev.hash || row.hash;
        }
      });
    }
    add(localList);
    add(remoteList);
    return Object.keys(map).map(function (id) { return map[id]; });
  }

  function splitCloudRows(rows) {
    var sessions = [];
    var datasets = [];
    (rows || []).forEach(function (row) {
      var data = asObject(row && row.data);
      if (data.kind === CATALOG_KIND) {
        datasets = datasets.concat(data.datasets || []);
        return;
      }
      sessions.push(row);
    });
    return { sessions: sessions, datasets: datasets };
  }

  function catalogCloudRow(datasets) {
    if (!userId) return null;
    return {
      id: rowIdForSession("dataset-catalog"),
      user_id: userId,
      name: "Datasets",
      data: { kind: CATALOG_KIND, datasets: normalizeDatasetList(datasets) },
      updated_at: new Date().toISOString()
    };
  }

  function datasetStoragePath(ownerId, datasetId) {
    var owner = String(ownerId || "");
    var id = String(datasetId || "").replace(/[^a-zA-Z0-9._-]/g, "");
    if (!owner || !id) return "";
    return owner + "/" + id + ".json.gz";
  }

  function quotaDecision(usedBytes, nextBytes) {
    var used = Math.max(0, Number(usedBytes) || 0);
    var next = Math.max(0, Number(nextBytes) || 0);
    var after = used + next;
    return {
      ok: after <= DATASET_QUOTA && next <= DATASET_QUOTA,
      used: used,
      after: after,
      next: next,
      limit: DATASET_QUOTA
    };
  }

  function storageSize(item) {
    if (!item) return 0;
    var meta = item.metadata || {};
    var size = Number(meta.size != null ? meta.size : meta.contentLength);
    if (!isFinite(size) || size < 0) size = Number(item.size);
    return isFinite(size) && size > 0 ? size : 0;
  }

  function listStorageObjects() {
    if (!userId || !cloudClient || !cloudClient.storage) return Promise.resolve([]);
    return Promise.resolve(cloudClient.storage.from(DATASET_BUCKET).list(userId, { limit: 1000 })).then(function (res) {
      if (!res || res.error) return [];
      return res.data || [];
    }).catch(function () { return []; });
  }

  function usedCompressedBytes() {
    var catalog = 0;
    datasetMetas().forEach(function (row) {
      if (row.storagePath) catalog += Number(row.compressedBytes) || 0;
    });
    return listStorageObjects().then(function (items) {
      var remote = 0;
      items.forEach(function (item) { remote += storageSize(item); });
      if (!items.length) return catalog;
      return Math.max(catalog, remote);
    });
  }

  function metaFromDataset(dataset, hash, storagePath, compressedBytes) {
    var bars = dataset && dataset.bars ? dataset.bars : [];
    return normalizeDatasetMeta({
      id: dataset.id,
      filename: dataset.name || "Upload",
      symbol: dataset.symbol || "",
      barCount: bars.length,
      start: bars.length ? bars[0].t : null,
      end: bars.length ? bars[bars.length - 1].t : null,
      compressedBytes: compressedBytes || 0,
      storagePath: storagePath || "",
      hash: hash || "",
      source: dataset.source || "",
      barMs: dataset.barMs || null,
      savedAt: dataset.savedAt || new Date().toISOString()
    });
  }

  function datasetPayloadBytes(dataset) {
    var payload = {
      id: dataset.id,
      name: dataset.name || "Upload",
      symbol: dataset.symbol || "",
      source: dataset.source || "",
      barMs: dataset.barMs || null,
      bars: compactBars(dataset.bars || [])
    };
    return toU8(JSON.stringify(payload));
  }

  function uploadGzip(path, bytes) {
    var owner = String(userId || "");
    if (!owner || String(path).indexOf(owner + "/") !== 0 || String(path).indexOf("..") !== -1) {
      return Promise.reject(new Error("path"));
    }
    var body = toU8(bytes);
    var file = typeof Blob === "function" ? new Blob([body], { type: "application/gzip" }) : body;
    return Promise.resolve(cloudClient.storage.from(DATASET_BUCKET).upload(path, file, {
      upsert: true,
      contentType: "application/gzip"
    })).then(function (res) {
      if (!res || res.error) throw (res && res.error) || new Error("upload");
      return path;
    });
  }

  function downloadGzip(path) {
    var owner = String(userId || "");
    if (!owner || String(path).indexOf(owner + "/") !== 0) return Promise.reject(new Error("path"));
    return Promise.resolve(cloudClient.storage.from(DATASET_BUCKET).download(path)).then(function (res) {
      if (!res || res.error || !res.data) throw (res && res.error) || new Error("download");
      var blob = res.data;
      if (blob && blob.arrayBuffer) return blob.arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
      return toU8(blob);
    });
  }

  function publishPlan(existing, signedIn) {
    if (existing && (existing.storagePath || !signedIn)) return "reuse";
    if (signedIn) return "upload";
    return "local";
  }

  function publishDataset(dataset, fileBytes, options) {
    var opt = options || {};
    var copy = {
      id: dataset && dataset.id ? String(dataset.id) : "",
      name: dataset && dataset.name ? String(dataset.name) : "Upload",
      symbol: dataset && dataset.symbol ? String(dataset.symbol) : "",
      source: dataset && dataset.source ? String(dataset.source) : "",
      barMs: dataset && dataset.barMs ? dataset.barMs : null,
      demo: false,
      savedAt: (dataset && dataset.savedAt) || new Date().toISOString(),
      bars: (dataset && dataset.bars) || []
    };
    var material = fileBytes ? hashMaterial(fileBytes, copy.symbol, opt.mapping) : null;
    var hash = material ? sha256Bytes(material) : "";
    var existing = hash ? findDatasetByHash(hash) : null;
    if (publishPlan(existing, !!userId) === "reuse") {
      copy.id = existing.id;
      return putDataset(copy).then(function () {
        return { ok: true, reused: true, local: !existing.storagePath, dataset: copy, meta: existing };
      });
    }
    if (hash) copy.id = existing && existing.id ? existing.id : ("ds-" + hash.slice(0, 32));
    else if (!copy.id) copy.id = "ds-" + sha256Bytes(datasetPayloadBytes(copy)).slice(0, 32);
    return gzipBytes(datasetPayloadBytes(copy)).then(function (gz) {
      var signedIn = !!(userId && cloudClient && cloudClient.storage && fileBytes);
      var usedPromise = signedIn ? usedCompressedBytes() : Promise.resolve(0);
      return usedPromise.then(function (used) {
        var decision = quotaDecision(used, gz.length);
        if (signedIn && !decision.ok) {
          var blocked = metaFromDataset(copy, hash, "", gz.length);
          rememberDatasetMeta(blocked);
          return putDataset(copy).then(function () {
            return {
              ok: false,
              quota: true,
              dataset: copy,
              meta: blocked,
              used: decision.used,
              next: gz.length,
              limit: decision.limit
            };
          });
        }
        if (!signedIn) {
          var guest = metaFromDataset(copy, hash, "", gz.length);
          if (hash) rememberDatasetMeta(guest);
          return putDataset(copy).then(function () {
            return { ok: true, local: true, dataset: copy, meta: guest };
          });
        }
        var path = datasetStoragePath(userId, copy.id);
        return uploadGzip(path, gz).then(function () {
          var meta = metaFromDataset(copy, hash, path, gz.length);
          rememberDatasetMeta(meta);
          return putDataset(copy).then(function () {
            return { ok: true, uploaded: true, dataset: copy, meta: meta };
          });
        }).catch(function () {
          var failed = metaFromDataset(copy, hash, "", gz.length);
          rememberDatasetMeta(failed);
          return putDataset(copy).then(function () {
            return { ok: true, local: true, warning: "sync", dataset: copy, meta: failed };
          });
        });
      });
    }).catch(function () {
      return putDataset(copy).then(function () {
        return { ok: true, local: true, dataset: copy };
      });
    });
  }

  function ensureDataset(id) {
    if (!id) return Promise.resolve(null);
    return getDataset(id).catch(function () { return null; }).then(function (local) {
      if (local && local.bars && local.bars.length) return local;
      var meta = findDatasetMeta(id);
      if (!meta || !meta.storagePath || !userId || !cloudClient || !cloudClient.storage) return local || null;
      return downloadGzip(meta.storagePath).then(gunzipBytes).then(function (plain) {
        var data = JSON.parse(decodeUtf8(plain));
        var dataset = {
          id: meta.id,
          name: (data && data.name) || meta.filename || "Upload",
          symbol: (data && data.symbol) || meta.symbol || "",
          source: (data && data.source) || meta.source || "",
          barMs: (data && data.barMs) || meta.barMs || null,
          demo: false,
          savedAt: meta.savedAt || new Date().toISOString(),
          bars: expandBars((data && data.bars) || [])
        };
        return putDataset(dataset).then(function () { return dataset; });
      });
    });
  }

  function removeStoredDataset(id) {
    var meta = findDatasetMeta(id);
    var path = meta && meta.storagePath;
    var remote = Promise.resolve();
    if (path && userId && cloudClient && cloudClient.storage && String(path).indexOf(userId + "/") === 0) {
      remote = Promise.resolve(cloudClient.storage.from(DATASET_BUCKET).remove([path])).then(function (res) {
        if (res && res.error) throw res.error;
      });
    }
    return remote.then(function () {
      return deleteDataset(id).catch(function () { return null; });
    }).then(function () {
      forgetDatasetMeta(id);
      return true;
    });
  }

  function libraryDatasets() {
    var metas = datasetMetas();
    var byId = {};
    metas.forEach(function (row) { byId[row.id] = row; });
    return listDatasets().then(function (rows) {
      (rows || []).forEach(function (row) {
        if (!row || row.demo || row.id === "demo-btcusdt") return;
        if (!byId[row.id]) {
          byId[row.id] = {
            id: row.id,
            filename: row.name || "Upload",
            symbol: row.symbol || "",
            barCount: row.count || 0,
            start: null,
            end: null,
            compressedBytes: 0,
            storagePath: "",
            hash: "",
            source: row.source || "",
            barMs: row.barMs || null,
            demo: false,
            savedAt: row.savedAt || ""
          };
        } else if (!byId[row.id].barCount && row.count) {
          byId[row.id].barCount = row.count;
        }
      });
      return Object.keys(byId).map(function (key) { return byId[key]; }).sort(function (a, b) {
        return String(b.savedAt || "").localeCompare(String(a.savedAt || ""));
      });
    }).catch(function () { return metas; });
  }

  return {
    DB_NAME: DB_NAME,
    SESSION_KEY: SESSION_KEY,
    DATASET_BUCKET: DATASET_BUCKET,
    DATASET_QUOTA: DATASET_QUOTA,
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
    expandBars: expandBars,
    sha256Bytes: sha256Bytes,
    hashMaterial: hashMaterial,
    gzipStore: gzipStore,
    gzipUnwrapStore: gzipUnwrapStore,
    gzipBytes: gzipBytes,
    gunzipBytes: gunzipBytes,
    quotaDecision: quotaDecision,
    datasetStoragePath: datasetStoragePath,
    normalizeDatasetList: normalizeDatasetList,
    mergeDatasetCatalogs: mergeDatasetCatalogs,
    splitCloudRows: splitCloudRows,
    publishDataset: publishDataset,
    ensureDataset: ensureDataset,
    removeStoredDataset: removeStoredDataset,
    libraryDatasets: libraryDatasets,
    findDatasetMeta: findDatasetMeta,
    findDatasetByHash: findDatasetByHash,
    datasetMetas: datasetMetas,
    publishPlan: publishPlan
  };
});
