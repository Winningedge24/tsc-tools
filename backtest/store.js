/* Parsed bars live in IndexedDB and stay on this device.
   A separate datasetMeta store lists files without reading bar arrays.
   Replay sessions (cursor, trades, settings, drawings) live in localStorage,
   which is the first-paint cache. Heavy session payloads also mirror into
   IndexedDB (sessionMeta + sessionPayload) and are omitted from list calls.
   Drawings also stay in tsc-bt-drawings-v1, one list per dataset, as the
   signed-out cache. When the site header has a Discord session, the session
   object — drawings included — syncs to public.backtest_sessions through the
   public anon key. No service-role key. The row stays under 1MB.
   Listing sessions reads metadata only. The full data column is downloaded
   for one session when that session is opened. Deleted session ids are
   tombstoned in localStorage (tsc-backtest-session-tombstones-v1) and on
   the Datasets catalog row (deletedSessions) so another device drops them
   instead of uploading the session back.
   Signed-in uploads also gzip the parsed file into the private
   backtest-datasets bucket at <user.id>/<datasetId>.json.gz. A lightweight
   catalog (hash, path, size, symbol, dates) rides along in the synced book.
   Deleted dataset ids are tombstoned on that catalog (deletedDatasets) so
   another device drops them instead of syncing the file back.
   The same catalog row stores databentoApiKey for the signed-in user.
   That field is additive: pushes still send deletedDatasets and
   deletedSessions unchanged.
   Each device downloads a file once and keeps it in IndexedDB. Guests never
   touch storage. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscBacktestStore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function hostGlobal() {
    if (typeof globalThis !== "undefined") return globalThis;
    if (typeof self !== "undefined") return self;
    if (typeof window !== "undefined") return window;
    return null;
  }

  var DB_NAME = "tsc-backtest-v1";
  var DB_VERSION = 3;
  var DB_STORE = "datasets";
  var META_STORE = "datasetMeta";
  var CHUNK_STORE = "datasetChunks";
  var SESSION_STORE = "sessionPayload";
  var SESSION_META_STORE = "sessionMeta";
  var SESSION_KEY = "tsc-backtest-sessions-v1";
  var TOMBSTONE_KEY = "tsc-backtest-session-tombstones-v1";
  var DRAW_KEY = "tsc-bt-drawings-v1";
  var DRAW_MERGED_KEY = "tsc-bt-drawings-merged-v1";
  var CLOUD_TABLE = "backtest_sessions";
  var SESSION_INDEX_SELECT = "id,name,symbol,status,trade_count,account_count,total_spent,created_at,updated_at";
  var SESSION_INDEX_JSON = "id,name,created_at,updated_at,client_id:data->>id,kind:data->>kind,symbol:data->>symbol,status:data->>status,trade_count:data->>tradeCount,account_count:data->>accountCount,total_spent:data->>totalSpent,summary_trades:data->summary->>trades,summary_net:data->summary->>net,summary_win:data->summary->>winRate,replay_ms:data->>replayMs,dataset_id:data->>datasetId";
  var SAVE_MS = 800;
  var READY_MS = 5000;
  var SESSION_CAP = 40;
  var PAYLOAD_LIMIT = 900000;
  var DATASET_BUCKET = "backtest-datasets";
  var DATASET_QUOTA = 100 * 1024 * 1024;
  var DATASET_FILE_CAP = 50 * 1024 * 1024;
  var CATALOG_KIND = "dataset-catalog";
  var DB_KEY_STORAGE = "tsc-bt-databento-key";
  var dbKeySync = { remoteKey: "", dirty: false, cleared: false, loaded: false };
  var CHUNK_BARS = 50000;
  var CHUNK_FIELDS = 6;
  var CHUNK_CACHE_MAX = 8;

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("no-idb"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        var needMeta = !db.objectStoreNames.contains(META_STORE);
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: "id" });
        if (needMeta) db.createObjectStore(META_STORE, { keyPath: "id" });
        if (!db.objectStoreNames.contains(SESSION_STORE)) db.createObjectStore(SESSION_STORE, { keyPath: "id" });
        if (!db.objectStoreNames.contains(SESSION_META_STORE)) db.createObjectStore(SESSION_META_STORE, { keyPath: "id" });
        if (!db.objectStoreNames.contains(CHUNK_STORE)) db.createObjectStore(CHUNK_STORE, { keyPath: "id" });
        var tx = req.transaction;
        if (needMeta && tx && tx.objectStoreNames.contains(DB_STORE) && tx.objectStoreNames.contains(META_STORE)) {
          var cursorReq = tx.objectStore(DB_STORE).openCursor();
          cursorReq.onsuccess = function () {
            var cursor = cursorReq.result;
            if (!cursor) return;
            try { tx.objectStore(META_STORE).put(datasetMetaFromRow(cursor.value)); }
            catch (err) { /* a bad legacy row cannot block the upgrade */ }
            cursor.continue();
          };
          cursorReq.onerror = function (event) {
            if (event && event.preventDefault) event.preventDefault();
          };
        }
      };
      req.onsuccess = function () {
        var db = req.result;
        db.onversionchange = function () {
          try { db.close(); } catch (err) { /* the page is going away */ }
        };
        resolve(db);
      };
      req.onerror = function () { reject(req.error || new Error("idb")); };
      req.onblocked = function () { /* wait until the other tab closes its connection */ };
    });
  }

  function withNamedStore(name, mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        if (!db.objectStoreNames.contains(name)) {
          reject(new Error("no-store"));
          return;
        }
        var tx = db.transaction(name, mode);
        var store = tx.objectStore(name);
        var result;
        try { result = fn(store); }
        catch (err) { reject(err); return; }
        if (!result) { resolve(null); return; }
        result.onsuccess = function () { resolve(result.result); };
        result.onerror = function () { reject(result.error || new Error("idb")); };
      });
    });
  }

  function withStores(names, mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        for (var i = 0; i < names.length; i++) {
          if (!db.objectStoreNames.contains(names[i])) {
            reject(new Error("no-store"));
            return;
          }
        }
        var tx = db.transaction(names, mode);
        var stores = {};
        names.forEach(function (name) { stores[name] = tx.objectStore(name); });
        var result;
        try { result = fn(stores, tx); }
        catch (err) { reject(err); return; }
        tx.oncomplete = function () { resolve(result); };
        tx.onerror = function () { reject(tx.error || new Error("idb")); };
        tx.onabort = function () { reject(tx.error || new Error("idb")); };
      });
    });
  }

  function withStore(mode, fn) {
    return withNamedStore(DB_STORE, mode, fn);
  }

  function datasetMetaFromRow(row) {
    if (!row || row.id == null || row.id === "") return null;
    var start = row.start != null ? row.start : null;
    var end = row.end != null ? row.end : null;
    if ((start == null || end == null) && row.bars && row.bars.length) {
      var first = row.bars[0];
      var last = row.bars[row.bars.length - 1];
      if (start == null) start = first && first.t != null ? first.t : (first ? first[0] : null);
      if (end == null) end = last && last.t != null ? last.t : (last ? last[0] : null);
    }
    var count = row.barCount || row.count || 0;
    if (!count && row.bars && row.bars.length) count = row.bars.length;
    var meta = {
      id: row.id,
      name: row.name || "",
      symbol: row.symbol || "",
      source: row.source || "",
      barMs: row.barMs || null,
      start: start,
      end: end,
      savedAt: row.savedAt || "",
      demo: row.demo === true,
      count: count,
      barCount: count
    };
    if (row.chunked) meta.chunked = true;
    if (Array.isArray(row.chunks) && row.chunks.length) meta.chunks = row.chunks;
    return meta;
  }

  function sortDatasets(rows) {
    return (rows || []).slice().sort(function (a, b) {
      return String(b.savedAt || "").localeCompare(String(a.savedAt || ""));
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

  /* In-memory chunk cache for this page visit. IndexedDB is the cold path.
     When indexedDB is missing (node selftest), memoryChunks is the store. */
  var chunkCache = { map: {}, order: [], hits: 0, misses: 0, reads: 0 };
  var metaMem = {};
  var memoryChunks = {};
  var memLegacy = {};
  var useMemoryStore = typeof indexedDB === "undefined";

  function chunkKey(datasetId, index) {
    return String(datasetId) + "#" + index;
  }

  function asPacked(value) {
    if (value instanceof Float64Array) return value;
    if (value && value.buffer) return new Float64Array(value.buffer, value.byteOffset || 0, (value.byteLength || value.length || 0) / 8);
    return new Float64Array(value || []);
  }

  function packBars(bars) {
    var list = bars || [];
    var n = list.length;
    var out = new Float64Array(n * CHUNK_FIELDS);
    for (var i = 0; i < n; i++) {
      var bar = list[i];
      var o = i * CHUNK_FIELDS;
      if (bar && bar.t != null) {
        out[o] = +bar.t;
        out[o + 1] = +bar.o;
        out[o + 2] = +bar.h;
        out[o + 3] = +bar.l;
        out[o + 4] = +bar.c;
        out[o + 5] = +bar.v || 0;
      } else {
        out[o] = +bar[0];
        out[o + 1] = +bar[1];
        out[o + 2] = +bar[2];
        out[o + 3] = +bar[3];
        out[o + 4] = +bar[4];
        out[o + 5] = +bar[5] || 0;
      }
    }
    return out;
  }

  function unpackBars(packed, fromBar, toBar) {
    var src = asPacked(packed);
    var total = (src.length / CHUNK_FIELDS) | 0;
    var start = fromBar > 0 ? fromBar | 0 : 0;
    if (start > total) start = total;
    var end = toBar == null ? total : toBar | 0;
    if (end > total) end = total;
    if (end < start) end = start;
    var out = new Array(end - start);
    for (var i = start; i < end; i++) {
      var o = i * CHUNK_FIELDS;
      out[i - start] = { t: src[o], o: src[o + 1], h: src[o + 2], l: src[o + 3], c: src[o + 4], v: src[o + 5] };
    }
    return out;
  }

  function splitPacked(packed) {
    var src = asPacked(packed);
    var total = (src.length / CHUNK_FIELDS) | 0;
    var parts = [];
    var index = [];
    for (var start = 0; start < total; start += CHUNK_BARS) {
      var count = Math.min(CHUNK_BARS, total - start);
      var copy = new Float64Array(count * CHUNK_FIELDS);
      copy.set(src.subarray(start * CHUNK_FIELDS, (start + count) * CHUNK_FIELDS));
      parts.push(copy);
      index.push([copy[0], copy[(count - 1) * CHUNK_FIELDS], count]);
    }
    return { parts: parts, index: index };
  }

  function cacheStore(key, packed) {
    if (!key || !packed) return;
    var idx = chunkCache.order.indexOf(key);
    if (idx >= 0) chunkCache.order.splice(idx, 1);
    chunkCache.map[key] = packed;
    chunkCache.order.push(key);
    while (chunkCache.order.length > CHUNK_CACHE_MAX) {
      var old = chunkCache.order.shift();
      delete chunkCache.map[old];
    }
  }

  function cacheLookup(key) {
    var packed = chunkCache.map[key];
    if (!packed) return null;
    chunkCache.hits++;
    var idx = chunkCache.order.indexOf(key);
    if (idx >= 0) chunkCache.order.splice(idx, 1);
    chunkCache.order.push(key);
    return packed;
  }

  function dropCacheFor(id) {
    var prefix = String(id) + "#";
    chunkCache.order = chunkCache.order.filter(function (key) {
      if (String(key).indexOf(prefix) === 0) {
        delete chunkCache.map[key];
        return false;
      }
      return true;
    });
  }

  function clearChunkCache() {
    chunkCache.map = {};
    chunkCache.order = [];
  }

  function chunkCacheStats() {
    return {
      hits: chunkCache.hits,
      misses: chunkCache.misses,
      reads: chunkCache.reads,
      size: chunkCache.order.length
    };
  }

  function chunkIndexesForRange(index, startTs, endTs) {
    var hits = [];
    var list = index || [];
    var start = Number(startTs);
    var end = Number(endTs);
    if (!list.length || !isFinite(start) || !isFinite(end)) return hits;
    if (end < start) return hits;
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row) continue;
      if (row[1] < start || row[0] > end) continue;
      hits.push(i);
    }
    return hits;
  }

  function sliceSpec(index, targetTs, barsBefore, barsAfter) {
    var list = index || [];
    var n = list.length;
    if (!n) return { from: 0, to: -1, origin: 0 };
    var target = Number(targetTs);
    if (!isFinite(target)) target = list[0][0];
    var i = 0;
    while (i < n && list[i][1] < target) i++;
    if (i >= n) i = n - 1;
    var before = Math.max(0, barsBefore || 0);
    var after = Math.max(0, barsAfter || 0);
    var chunk = list[i];
    var span = chunk[1] - chunk[0];
    var frac = span > 0 ? (target - chunk[0]) / span : 0;
    if (frac < 0) frac = 0;
    if (frac > 1) frac = 1;
    var beforeIn = Math.round(frac * Math.max(0, chunk[2] - 1));
    var from = i;
    var have = beforeIn;
    while (from > 0 && have < before) {
      from--;
      have += list[from][2];
    }
    var to = i;
    var haveAfter = Math.max(0, chunk[2] - 1 - beforeIn);
    while (to < n - 1 && haveAfter < after) {
      to++;
      haveAfter += list[to][2];
    }
    var origin = 0;
    for (var k = 0; k < from; k++) origin += list[k][2];
    return { from: from, to: to, origin: origin };
  }

  function chunksForIndexRange(index, startIndex, endIndex) {
    var list = index || [];
    var start = Math.max(0, startIndex | 0);
    var end = endIndex == null ? start : endIndex | 0;
    if (end < start) end = start;
    var cursor = 0;
    var chunks = [];
    var origin = 0;
    var started = false;
    for (var i = 0; i < list.length; i++) {
      var count = list[i][2];
      var next = cursor + count;
      if (next > start && cursor <= end) {
        if (!started) {
          origin = cursor;
          started = true;
        }
        chunks.push(i);
      }
      cursor = next;
    }
    return { chunks: chunks, origin: origin };
  }

  function migrateLegacyDataset(row) {
    var source = row || {};
    var stored = source.bars || [];
    var packed = packBars(stored);
    var split = splitPacked(packed);
    var count = (packed.length / CHUNK_FIELDS) | 0;
    var start = split.index.length ? split.index[0][0] : (source.start != null ? source.start : null);
    var end = split.index.length ? split.index[split.index.length - 1][1] : (source.end != null ? source.end : null);
    var meta = datasetMetaFromRow({
      id: source.id,
      name: source.name || source.filename || "",
      symbol: source.symbol || "",
      source: source.source || "",
      barMs: source.barMs || null,
      start: start,
      end: end,
      savedAt: source.savedAt || "",
      demo: source.demo === true,
      count: count,
      barCount: count,
      chunked: true,
      chunks: split.index
    });
    return {
      meta: meta,
      parts: split.parts,
      stub: {
        id: source.id,
        name: source.name || source.filename || "",
        symbol: source.symbol || "",
        source: source.source || "",
        barMs: source.barMs || null,
        start: start,
        end: end,
        savedAt: source.savedAt || new Date().toISOString(),
        demo: source.demo === true,
        count: count,
        barCount: count,
        chunked: true,
        chunks: split.index,
        bars: []
      }
    };
  }

  function stageChunkedDataset(migrated) {
    if (!migrated || !migrated.meta || migrated.meta.id == null) return null;
    var id = String(migrated.meta.id);
    memoryChunks[id] = migrated;
    metaMem[id] = migrated.meta;
    delete memLegacy[id];
    return migrated.meta;
  }

  function stageLegacyDataset(row) {
    if (!row || row.id == null) return null;
    var id = String(row.id);
    memLegacy[id] = row;
    delete memoryChunks[id];
    delete metaMem[id];
    var meta = datasetMetaFromRow(row);
    if (meta) metaMem[id] = meta;
    return meta;
  }

  function bufferOf(packed) {
    var src = asPacked(packed);
    if (src.byteOffset === 0 && src.byteLength === src.buffer.byteLength) return src.buffer;
    return src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength);
  }

  function persistChunked(migrated) {
    var meta = migrated.meta;
    var id = meta.id;
    var names = [DB_STORE, META_STORE, CHUNK_STORE];
    return withStores(names, "readwrite", function (stores) {
      var oldN = migrated.prevChunks || 0;
      var parts = migrated.parts || [];
      for (var i = 0; i < parts.length; i++) {
        var row = meta.chunks[i];
        stores[CHUNK_STORE].put({
          id: chunkKey(id, i),
          datasetId: id,
          index: i,
          start: row ? row[0] : null,
          end: row ? row[1] : null,
          count: row ? row[2] : 0,
          data: bufferOf(parts[i])
        });
      }
      var clearUntil = Math.max(oldN, parts.length) + 2;
      for (var d = parts.length; d < clearUntil; d++) stores[CHUNK_STORE].delete(chunkKey(id, d));
      stores[META_STORE].put(meta);
      stores[DB_STORE].put(migrated.stub);
    }).catch(function () { return null; });
  }

  function rememberMigrated(migrated, keepMemory) {
    var id = String(migrated.meta.id);
    metaMem[id] = migrated.meta;
    if (keepMemory || useMemoryStore) memoryChunks[id] = migrated;
    delete memLegacy[id];
    dropCacheFor(id);
    (migrated.parts || []).forEach(function (part, index) {
      cacheStore(chunkKey(id, index), part);
    });
  }

  function datasetRecord(meta, bars, extra) {
    var count = meta && (meta.barCount || meta.count) ? (meta.barCount || meta.count) : (bars ? bars.length : 0);
    var row = {
      id: meta.id,
      name: meta.name || meta.filename || "",
      symbol: meta.symbol || "",
      source: meta.source || "",
      barMs: meta.barMs || null,
      start: meta.start != null ? meta.start : null,
      end: meta.end != null ? meta.end : null,
      savedAt: meta.savedAt || "",
      demo: meta.demo === true,
      bars: bars || [],
      origin: extra && extra.origin ? extra.origin : 0,
      barCount: count,
      partial: !!(extra && extra.partial),
      cacheHit: !!(extra && extra.cacheHit),
      storageRead: !!(extra && extra.storageRead),
      migrated: !!(extra && extra.migrated),
      chunksTouched: extra && extra.chunksTouched ? extra.chunksTouched : 0
    };
    if (extra && extra.alignCursor) row.alignCursor = true;
    return row;
  }

  function sliceStoredBars(rows, startTs, endTs) {
    var list = rows || [];
    var n = list.length;
    function timeAt(i) {
      var bar = list[i];
      if (!bar) return NaN;
      return bar.t != null ? +bar.t : +bar[0];
    }
    function expandOne(i) {
      var bar = list[i];
      if (bar && bar.t != null) return { t: +bar.t, o: +bar.o, h: +bar.h, l: +bar.l, c: +bar.c, v: +bar.v || 0 };
      return { t: +bar[0], o: +bar[1], h: +bar[2], l: +bar[3], c: +bar[4], v: +bar[5] || 0 };
    }
    if (!n) return { bars: [], origin: 0, barCount: 0 };
    var start = Number(startTs);
    var end = Number(endTs);
    var lo = 0;
    var hi = n - 1;
    if (isFinite(start)) {
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (timeAt(mid) < start) lo = mid + 1;
        else hi = mid;
      }
    } else lo = 0;
    var from = lo;
    var to = n - 1;
    if (isFinite(end)) {
      lo = from;
      hi = n - 1;
      while (lo < hi) {
        var mid2 = (lo + hi + 1) >> 1;
        if (timeAt(mid2) > end) hi = mid2 - 1;
        else lo = mid2;
      }
      to = lo;
    }
    if (from > to || (isFinite(start) && timeAt(from) > end)) return { bars: [], origin: from, barCount: n };
    var bars = new Array(to - from + 1);
    for (var i = from; i <= to; i++) bars[i - from] = expandOne(i);
    return { bars: bars, origin: from, barCount: n };
  }

  function unpackOverlap(packed, startTs, endTs) {
    var src = asPacked(packed);
    var total = (src.length / CHUNK_FIELDS) | 0;
    if (!total) return { bars: [], skip: 0 };
    var start = Number(startTs);
    var end = Number(endTs);
    var lo = 0;
    var hi = total - 1;
    if (isFinite(start)) {
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (src[mid * CHUNK_FIELDS] < start) lo = mid + 1;
        else hi = mid;
      }
    } else lo = 0;
    var from = lo;
    var to = total - 1;
    if (isFinite(end)) {
      lo = from;
      hi = total - 1;
      while (lo < hi) {
        var mid2 = (lo + hi + 1) >> 1;
        if (src[mid2 * CHUNK_FIELDS] > end) hi = mid2 - 1;
        else lo = mid2;
      }
      to = lo;
    }
    if (from > to || (isFinite(start) && src[from * CHUNK_FIELDS] > end)) return { bars: [], skip: from };
    return { bars: unpackBars(src, from, to + 1), skip: from };
  }

  function readChunkFromIdb(id, index) {
    var key = chunkKey(id, index);
    return withNamedStore(CHUNK_STORE, "readonly", function (store) { return store.get(key); }).then(function (row) {
      if (!row || row.data == null) return null;
      return asPacked(row.data);
    }).catch(function () { return null; });
  }

  function loadParts(id, indexes) {
    var parts = new Array(indexes.length);
    var missing = [];
    for (var i = 0; i < indexes.length; i++) {
      var key = chunkKey(id, indexes[i]);
      var hit = cacheLookup(key);
      if (hit) parts[i] = hit;
      else missing.push(i);
    }
    if (!missing.length) {
      return Promise.resolve({ parts: parts, cacheHit: true, storageRead: false });
    }
    chunkCache.misses += missing.length;
    var mem = memoryChunks[id];
    if (mem && mem.parts) {
      missing.forEach(function (slot) {
        var packed = mem.parts[indexes[slot]];
        if (!packed) return;
        chunkCache.reads++;
        cacheStore(chunkKey(id, indexes[slot]), packed);
        parts[slot] = packed;
      });
      return Promise.resolve({ parts: parts, cacheHit: false, storageRead: true });
    }
    if (useMemoryStore) return Promise.resolve({ parts: parts, cacheHit: false, storageRead: true });
    var chain = Promise.resolve();
    missing.forEach(function (slot) {
      chain = chain.then(function () {
        return readChunkFromIdb(id, indexes[slot]).then(function (packed) {
          if (!packed) return;
          chunkCache.reads++;
          cacheStore(chunkKey(id, indexes[slot]), packed);
          parts[slot] = packed;
        });
      });
    });
    return chain.then(function () {
      return { parts: parts, cacheHit: false, storageRead: true };
    });
  }

  function resolveMeta(id) {
    var key = String(id || "");
    if (!key) return Promise.resolve(null);
    if (metaMem[key] && (metaMem[key].chunked || metaMem[key].chunks)) return Promise.resolve(metaMem[key]);
    if (memoryChunks[key]) return Promise.resolve(memoryChunks[key].meta);
    if (useMemoryStore) return Promise.resolve(metaMem[key] || null);
    return withNamedStore(META_STORE, "readonly", function (store) { return store.get(key); }).then(function (row) {
      var meta = row ? datasetMetaFromRow(row) : null;
      if (meta) metaMem[key] = meta;
      return meta;
    }).catch(function () { return metaMem[key] || null; });
  }

  function readDatasetMeta(id) {
    return resolveMeta(id);
  }

  function rangeIsCached(id, startTs, endTs) {
    var meta = metaMem[String(id || "")];
    if (!meta || !meta.chunks || !meta.chunks.length) return false;
    var indexes = chunkIndexesForRange(meta.chunks, startTs, endTs);
    if (!indexes.length) return false;
    for (var i = 0; i < indexes.length; i++) {
      if (!chunkCache.map[chunkKey(id, indexes[i])]) return false;
    }
    return true;
  }

  function finishRange(meta, bars, origin, loaded, extra) {
    var count = meta.barCount || meta.count || (bars ? bars.length : 0);
    var partial = origin > 0 || (bars ? bars.length : 0) < count;
    return datasetRecord(meta, bars, {
      origin: origin || 0,
      partial: partial,
      cacheHit: !!(loaded && loaded.cacheHit),
      storageRead: !!(loaded && loaded.storageRead),
      migrated: !!(extra && extra.migrated),
      chunksTouched: extra && extra.chunksTouched != null ? extra.chunksTouched : (loaded && loaded.parts ? loaded.parts.length : 0),
      alignCursor: !!(extra && extra.alignCursor)
    });
  }

  function rangeFromChunked(meta, startTs, endTs, extra) {
    var indexes = chunkIndexesForRange(meta.chunks, startTs, endTs);
    if (!indexes.length) return Promise.resolve(finishRange(meta, [], 0, { cacheHit: false, storageRead: false, parts: [] }, extra));
    return loadParts(meta.id, indexes).then(function (loaded) {
      var origin = 0;
      for (var k = 0; k < indexes[0]; k++) origin += meta.chunks[k][2];
      var bars = [];
      for (var i = 0; i < indexes.length; i++) {
        var piece = unpackOverlap(loaded.parts[i], startTs, endTs);
        if (i === 0) origin += piece.skip || 0;
        var got = piece.bars || [];
        for (var b = 0; b < got.length; b++) bars.push(got[b]);
      }
      return finishRange(meta, bars, origin, loaded, {
        migrated: extra && extra.migrated,
        chunksTouched: indexes.length,
        alignCursor: extra && extra.alignCursor
      });
    });
  }

  function loadLegacyRow(id) {
    if (memLegacy[id]) return Promise.resolve(memLegacy[id]);
    if (useMemoryStore) return Promise.resolve(null);
    return withStore("readonly", function (store) { return store.get(id); }).catch(function () { return null; });
  }

  var migrating = {};

  function scheduleMigration(row, prefer) {
    if (!row || row.id == null || row.chunked) return;
    var id = String(row.id);
    if (migrating[id] || (metaMem[id] && metaMem[id].chunked)) return;
    migrating[id] = true;
    var kick = function () {
      try {
        var migrated = migrateLegacyDataset(row);
        if (!migrated.meta) {
          delete migrating[id];
          return;
        }
        var prev = metaMem[id];
        migrated.prevChunks = prev && prev.chunks ? prev.chunks.length : (migrated.parts || []).length;
        rememberMigrated(migrated, true);
        (prefer || []).forEach(function (index) {
          if (migrated.parts[index]) cacheStore(chunkKey(id, index), migrated.parts[index]);
        });
        if (useMemoryStore) {
          delete migrating[id];
          return;
        }
        persistChunked(migrated).then(function () {
          delete memoryChunks[id];
          delete migrating[id];
        }, function () { delete migrating[id]; });
      } catch (err) { delete migrating[id]; }
    };
    if (useMemoryStore || typeof setTimeout !== "function") kick();
    else setTimeout(kick, 0);
  }

  function loadDatasetRange(id, startTs, endTs) {
    var key = String(id || "");
    if (!key) return Promise.resolve(null);
    return resolveMeta(key).then(function (meta) {
      if (meta && meta.chunks && meta.chunks.length) return rangeFromChunked(meta, startTs, endTs, null);
      return loadLegacyRow(key).then(function (row) {
        if (!row || !row.bars || !row.bars.length) return null;
        var sliced = sliceStoredBars(row.bars, startTs, endTs);
        var prefer = [];
        if (sliced.bars.length) {
          var firstChunk = Math.floor(sliced.origin / CHUNK_BARS);
          var lastChunk = Math.floor((sliced.origin + sliced.bars.length - 1) / CHUNK_BARS);
          for (var p = firstChunk; p <= lastChunk; p++) prefer.push(p);
        }
        scheduleMigration(row, prefer);
        var info = datasetMetaFromRow(row) || { id: key };
        info.barCount = row.bars.length;
        info.count = row.bars.length;
        if (info.start == null && row.bars.length) {
          var first = row.bars[0];
          var last = row.bars[row.bars.length - 1];
          info.start = first && first.t != null ? first.t : first[0];
          info.end = last && last.t != null ? last.t : last[0];
        }
        return finishRange(info, sliced.bars, sliced.origin, { cacheHit: false, storageRead: true, parts: [] }, {
          migrated: true,
          chunksTouched: prefer.length || 1
        });
      });
    }).then(function (dataset) {
      if (dataset) return dataset;
      var cloud = findDatasetMeta(key);
      if (!cloud || !cloud.storagePath) return null;
      return ensureDataset(key).then(function (full) {
        if (!full || !full.bars || !full.bars.length) return null;
        var sliced = sliceStoredBars(full.bars, startTs, endTs);
        var info = {
          id: full.id,
          name: full.name,
          symbol: full.symbol,
          source: full.source,
          barMs: full.barMs,
          start: full.bars[0].t,
          end: full.bars[full.bars.length - 1].t,
          barCount: full.bars.length,
          count: full.bars.length,
          savedAt: full.savedAt,
          demo: full.demo === true
        };
        return finishRange(info, sliced.bars, sliced.origin, { cacheHit: false, storageRead: true, parts: [] }, { migrated: true, chunksTouched: 1 });
      });
    });
  }

  function ensureDatasetSlice(id, targetTs, barsBefore, barsAfter) {
    return resolveMeta(id).then(function (meta) {
      var before = Math.max(0, barsBefore || 0);
      var after = Math.max(0, barsAfter || 0);
      var target = Number(targetTs);
      if (!meta || !meta.chunks || !meta.chunks.length) {
        var barMs = Number(meta && meta.barMs) || 60000;
        var start = (isFinite(target) ? target : 0) - before * barMs;
        var end = (isFinite(target) ? target : 0) + after * barMs;
        return loadDatasetRange(id, start, end).then(function (dataset) {
          if (dataset) dataset.alignCursor = false;
          return dataset;
        });
      }
      var spec = sliceSpec(meta.chunks, target, before, after);
      if (spec.to < spec.from) return loadDatasetRange(id, target, target);
      return loadDatasetRange(id, meta.chunks[spec.from][0], meta.chunks[spec.to][1]);
    });
  }

  function ensureDatasetCursor(id, cursor, barsBefore, barsAfter) {
    return resolveMeta(id).then(function (meta) {
      var before = Math.max(0, barsBefore || 0);
      var after = Math.max(0, barsAfter || 0);
      var target = Math.max(0, cursor | 0);
      if (!meta || !meta.chunks || !meta.chunks.length) {
        return loadLegacyRow(id).then(function (row) {
          if (!row || !row.bars) return null;
          var n = row.bars.length;
          var start = Math.max(0, target - before);
          var end = Math.min(n - 1, target + after);
          var sliced = sliceStoredBars(row.bars, timeOfStored(row.bars[start]), timeOfStored(row.bars[end]));
          scheduleMigration(row);
          var info = datasetMetaFromRow(row) || { id: String(id) };
          info.barCount = n;
          info.count = n;
          var dataset = finishRange(info, sliced.bars, sliced.origin, { cacheHit: false, storageRead: true, parts: [] }, {
            migrated: true,
            alignCursor: true,
            chunksTouched: 1
          });
          return dataset;
        }).then(function (dataset) {
          if (dataset) return dataset;
          var key = String(id || "");
          var cloud = findDatasetMeta(key);
          if (!cloud || !cloud.storagePath) return null;
          return ensureDataset(key).then(function (full) {
            if (!full || !full.bars || !full.bars.length) return null;
            var n = full.bars.length;
            var start = Math.max(0, target - before);
            var end = Math.min(n - 1, target + after);
            var sliced = sliceStoredBars(full.bars, timeOfStored(full.bars[start]), timeOfStored(full.bars[end]));
            var info = {
              id: full.id,
              name: full.name,
              symbol: full.symbol,
              source: full.source,
              barMs: full.barMs,
              start: full.bars[0].t,
              end: full.bars[full.bars.length - 1].t,
              barCount: n,
              count: n,
              savedAt: full.savedAt,
              demo: full.demo === true
            };
            return finishRange(info, sliced.bars, sliced.origin, { cacheHit: false, storageRead: true, parts: [] }, {
              migrated: true,
              alignCursor: true,
              chunksTouched: 1
            });
          });
        });
      }
      var count = 0;
      for (var c = 0; c < meta.chunks.length; c++) count += meta.chunks[c][2];
      if (target >= count) target = Math.max(0, count - 1);
      var startIndex = Math.max(0, target - before);
      var endIndex = Math.min(count - 1, target + after);
      var spec = chunksForIndexRange(meta.chunks, startIndex, endIndex);
      if (!spec.chunks.length) return Promise.resolve(null);
      return loadParts(meta.id, spec.chunks).then(function (loaded) {
        var bars = [];
        var abs = spec.origin;
        var origin = startIndex;
        for (var i = 0; i < spec.chunks.length; i++) {
          var chunkCount = meta.chunks[spec.chunks[i]][2];
          var localFrom = Math.max(0, startIndex - abs);
          var localTo = Math.min(chunkCount, endIndex - abs + 1);
          if (localTo > localFrom && loaded.parts[i]) {
            var piece = unpackBars(loaded.parts[i], localFrom, localTo);
            if (!bars.length) origin = abs + localFrom;
            for (var b = 0; b < piece.length; b++) bars.push(piece[b]);
          }
          abs += chunkCount;
        }
        var dataset = finishRange(meta, bars, origin, loaded, { alignCursor: true, chunksTouched: spec.chunks.length });
        return dataset;
      });
    });
  }

  function timeOfStored(bar) {
    if (!bar) return NaN;
    return bar.t != null ? +bar.t : +bar[0];
  }

  function tuplesJsonBytes(packed) {
    var src = asPacked(packed);
    var n = (src.length / CHUNK_FIELDS) | 0;
    var tuples = new Array(n);
    for (var i = 0; i < n; i++) {
      var o = i * CHUNK_FIELDS;
      tuples[i] = [src[o], src[o + 1], src[o + 2], src[o + 3], src[o + 4], src[o + 5]];
    }
    return toU8(JSON.stringify(tuples));
  }

  function datasetPayloadBytesFromPacked(meta, packed) {
    var info = meta || {};
    var src = asPacked(packed);
    var n = (src.length / CHUNK_FIELDS) | 0;
    var tuples = new Array(n);
    for (var i = 0; i < n; i++) {
      var o = i * CHUNK_FIELDS;
      tuples[i] = [src[o], src[o + 1], src[o + 2], src[o + 3], src[o + 4], src[o + 5]];
    }
    return toU8(JSON.stringify({
      id: info.id,
      name: info.name || "Upload",
      symbol: info.symbol || "",
      source: info.source || "",
      barMs: info.barMs || null,
      bars: tuples
    }));
  }

  function metaForPick(row) {
    if (!row || row.id == null || row.id === "") return null;
    var start = row.start != null ? row.start : row.startTs;
    var end = row.end != null ? row.end : row.endTs;
    var count = row.barCount || row.count || 0;
    var place = "local";
    if (typeof datasetAvailability === "function") place = datasetAvailability(row);
    var ready = place !== "other" && count >= 2 && start != null && end != null && isFinite(Number(start)) && isFinite(Number(end));
    return {
      ready: ready,
      id: String(row.id),
      symbol: String(row.symbol || "CSV").slice(0, 32),
      name: row.filename || row.name || "Upload",
      barCount: count,
      barMs: row.barMs || null,
      start: start != null ? Number(start) : null,
      end: end != null ? Number(end) : null,
      startTs: start != null ? Number(start) : null,
      endTs: end != null ? Number(end) : null,
      availability: place,
      dataset: {
        id: String(row.id),
        name: row.filename || row.name || "Upload",
        symbol: String(row.symbol || "").slice(0, 32),
        source: row.source || "",
        barMs: row.barMs || null,
        start: start != null ? Number(start) : null,
        end: end != null ? Number(end) : null,
        savedAt: row.savedAt || "",
        demo: row.demo === true,
        barCount: count,
        bars: null,
        partial: true,
        metaOnly: true
      }
    };
  }

  function putDataset(dataset) {
    if (!dataset || dataset.metaOnly) return Promise.resolve(dataset && dataset.id);
    var bars = dataset.bars || [];
    if (dataset.partial && Number(dataset.barCount) > bars.length) return Promise.resolve(dataset.id);
    var id = dataset.id;
    if (!bars.length) {
      var empty = {
        id: id,
        name: dataset.name,
        symbol: dataset.symbol || "",
        source: dataset.source || "",
        barMs: dataset.barMs || null,
        start: dataset.start != null ? dataset.start : null,
        end: dataset.end != null ? dataset.end : null,
        savedAt: dataset.savedAt || new Date().toISOString(),
        demo: dataset.demo === true,
        bars: []
      };
      var emptyMeta = datasetMetaFromRow(empty);
      if (useMemoryStore) {
        delete memoryChunks[id];
        if (emptyMeta) metaMem[id] = emptyMeta;
        return Promise.resolve(id);
      }
      return withStore("readwrite", function (store) { return store.put(empty); }).then(function () {
        if (!emptyMeta) return id;
        return withNamedStore(META_STORE, "readwrite", function (store) { return store.put(emptyMeta); }).catch(function () { return null; });
      }).then(function () { return id; });
    }
    var prev = metaMem[id];
    var migrated = migrateLegacyDataset({
      id: id,
      name: dataset.name,
      symbol: dataset.symbol || "",
      source: dataset.source || "",
      barMs: dataset.barMs || null,
      savedAt: dataset.savedAt || new Date().toISOString(),
      demo: dataset.demo === true,
      bars: bars
    });
    migrated.prevChunks = prev && prev.chunks ? prev.chunks.length : (migrated.parts ? migrated.parts.length : 0);
    rememberMigrated(migrated, useMemoryStore);
    if (useMemoryStore) return Promise.resolve(id);
    return persistChunked(migrated).then(function () { return id; });
  }

  function assembleAll(id, info) {
    return resolveMeta(id).then(function (meta) {
      var use = meta && meta.chunks && meta.chunks.length ? meta : info;
      if ((!use || !use.chunks || !use.chunks.length) && memoryChunks[id]) use = memoryChunks[id].meta;
      if (!use || !use.chunks || !use.chunks.length) return null;
      var indexes = [];
      for (var i = 0; i < use.chunks.length; i++) indexes.push(i);
      return loadParts(use.id || id, indexes).then(function (loaded) {
        var bars = [];
        for (var n = 0; n < indexes.length; n++) {
          if (!loaded.parts[n]) continue;
          var piece = unpackBars(loaded.parts[n]);
          for (var b = 0; b < piece.length; b++) bars.push(piece[b]);
        }
        var row = datasetRecord(use, bars, { origin: 0, partial: false, cacheHit: loaded.cacheHit, storageRead: loaded.storageRead, chunksTouched: indexes.length });
        row.partial = false;
        return row;
      });
    });
  }

  function presentDataset(row) {
    return {
      id: row.id,
      name: row.name,
      symbol: row.symbol || "",
      source: row.source || "",
      barMs: row.barMs || null,
      savedAt: row.savedAt || "",
      demo: row.demo === true,
      start: row.start != null ? row.start : null,
      end: row.end != null ? row.end : null,
      bars: expandBars(row.bars || [])
    };
  }

  function getDataset(id) {
    var key = String(id || "");
    if (!key) return Promise.resolve(null);
    if (useMemoryStore && memoryChunks[key]) return assembleAll(key, memoryChunks[key].meta);
    return withStore("readonly", function (store) { return store.get(key); }).then(function (row) {
      if (row && row.chunked) return assembleAll(key, datasetMetaFromRow(row));
      if (row && row.bars && row.bars.length) {
        scheduleMigration(row);
        return presentDataset(row);
      }
      if (row && !(row.bars && row.bars.length)) return assembleAll(key, datasetMetaFromRow(row)).then(function (built) {
        return built || presentDataset(row);
      });
      if (memoryChunks[key]) return assembleAll(key, memoryChunks[key].meta);
      return null;
    }).catch(function () {
      if (memoryChunks[key]) return assembleAll(key, memoryChunks[key].meta);
      return null;
    });
  }

  function listDatasetsFull() {
    return withStore("readonly", function (store) { return store.getAll(); }).then(function (rows) {
      var list = [];
      (rows || []).forEach(function (row) {
        var meta = datasetMetaFromRow(row);
        if (meta) list.push(meta);
      });
      list.forEach(function (meta) {
        withNamedStore(META_STORE, "readwrite", function (store) { return store.put(meta); }).catch(function () {});
      });
      return sortDatasets(list);
    });
  }

  function listDatasets() {
    return withNamedStore(META_STORE, "readonly", function (store) { return store.getAll(); }).then(function (rows) {
      var list = [];
      (rows || []).forEach(function (row) {
        var meta = datasetMetaFromRow(row);
        if (meta) list.push(meta);
      });
      if (list.length) return sortDatasets(list);
      return withStore("readonly", function (store) { return store.count(); }).then(function (n) {
        if (!n) return [];
        return listDatasetsFull();
      });
    }).catch(function () { return listDatasetsFull(); });
  }

  function deleteDataset(id) {
    var key = String(id || "");
    var known = metaMem[key];
    var n = known && known.chunks ? known.chunks.length : 0;
    dropCacheFor(key);
    delete metaMem[key];
    delete memoryChunks[key];
    delete memLegacy[key];
    if (useMemoryStore) return Promise.resolve();
    var sweep = n || 64;
    return withStores([DB_STORE, META_STORE, CHUNK_STORE], "readwrite", function (stores) {
      stores[DB_STORE].delete(key);
      stores[META_STORE].delete(key);
      for (var i = 0; i < sweep; i++) stores[CHUNK_STORE].delete(chunkKey(key, i));
    }).catch(function () {
      return withStore("readwrite", function (store) { return store.delete(key); }).then(function () {
        return withNamedStore(META_STORE, "readwrite", function (store) { return store.delete(key); }).catch(function () { return null; });
      });
    });
  }

  function emptySessions() {
    return { version: 1, activeId: "", sessions: [], datasets: [], deletedDatasets: {} };
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function cloneBook(value) {
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value)) {
      var arr = new Array(value.length);
      for (var i = 0; i < value.length; i++) arr[i] = cloneBook(value[i]);
      return arr;
    }
    var out = {};
    var keys = Object.keys(value);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (key === "bars" && Array.isArray(value.bars)) out.bars = value.bars;
      else out[key] = cloneBook(value[key]);
    }
    return out;
  }

  function normalizeBook(data) {
    var sessions = [];
    var source = data && Array.isArray(data.sessions) ? data.sessions : [];
    source.forEach(function (session) {
      if (!session || session.id == null || session.id === "") return;
      sessions.push(session);
    });
    var deletedDatasets = normalizeDeletedDatasets(data && data.deletedDatasets);
    var datasets = [];
    normalizeDatasetList(data && data.datasets).forEach(function (row) {
      var stamp = deletedDatasets[row.id];
      if (stamp && String(row.savedAt || "") <= stamp) return;
      if (stamp) delete deletedDatasets[row.id];
      datasets.push(row);
    });
    return {
      version: 1,
      activeId: data && data.activeId ? String(data.activeId) : "",
      sessions: sessions,
      datasets: datasets,
      deletedDatasets: deletedDatasets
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
  var tombMemory = {};
  var remoteCatalogRows = [];
  var bookGen = 0;
  var pulling = false;
  var userId = "";
  var cloudClient = null;
  var saveTimer = null;
  var applyingCloud = false;
  var readyInfo = null;
  var readyResolve = null;
  var listeners = [];
  var pushTail = Promise.resolve();
  var authSerial = 0;

  function readTombstones() {
    var source = {};
    try {
      if (typeof localStorage === "undefined") source = tombMemory || {};
      else {
        var raw = localStorage.getItem(TOMBSTONE_KEY);
        if (!raw) source = tombMemory || {};
        else {
          var data = JSON.parse(raw);
          if (data && typeof data === "object" && !Array.isArray(data)) source = data;
          else source = tombMemory || {};
        }
      }
    } catch (err) {
      source = tombMemory || {};
    }
    tombMemory = normalizeDeletedSessions(source);
    return tombMemory;
  }

  function writeTombstones(map) {
    tombMemory = normalizeDeletedSessions(map);
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(tombMemory));
    } catch (err) { /* private mode */ }
  }

  function isSessionTombstoned(id) {
    if (id == null || id === "") return false;
    return !!readTombstones()[String(id)];
  }

  function sessionMeta(session) {
    if (!session || session.id == null || session.id === "") return null;
    var accounts = Array.isArray(session.accounts) ? session.accounts.filter(function (acct) {
      return acct && acct.firm && acct.firm !== "none";
    }) : [];
    var spent = session.totalSpent != null && isFinite(Number(session.totalSpent)) ? Number(session.totalSpent) : 0;
    if (!(spent > 0)) {
      accounts.forEach(function (acct) {
        var cost = Number(acct.cost);
        if (isFinite(cost) && cost > 0) spent += cost;
      });
    }
    var trades = session.tradeCount != null && session.tradeCount !== ""
      ? Number(session.tradeCount)
      : (session.summary && session.summary.trades != null
        ? Number(session.summary.trades)
        : (Array.isArray(session.trades) ? session.trades.length : 0));
    if (!isFinite(trades) || trades < 0) trades = 0;
    return {
      id: String(session.id),
      name: session.name || "Replay",
      symbol: session.symbol || (session.summary && session.summary.symbol) || "",
      status: session.status === "completed" ? "completed" : "active",
      tradeCount: trades,
      accountCount: session.accountCount != null && isFinite(Number(session.accountCount)) ? Number(session.accountCount) : accounts.length,
      totalSpent: spent,
      created_at: session.createdAt || "",
      updated_at: session.updatedAt || "",
      createdAt: session.createdAt || "",
      updatedAt: session.updatedAt || "",
      datasetId: session.datasetId || "",
      partial: session.partial === true,
      last_opened_at: session.last_opened_at || "",
      replayMs: replayMsOf(session)
    };
  }

  function replayMsOf(session) {
    var n = session && session.replayMs != null && session.replayMs !== "" ? Number(session.replayMs) : NaN;
    if (!isFinite(n)) {
      n = session && session.summary && session.summary.replayMs != null ? Number(session.summary.replayMs) : 0;
    }
    if (!isFinite(n) || n < 0) return 0;
    return n;
  }

  function listSessions() {
    if (!memory) memory = readLocal();
    var tombs = readTombstones();
    var out = [];
    (memory.sessions || []).forEach(function (session) {
      if (!session || tombs[String(session.id)]) return;
      var meta = sessionMeta(session);
      if (meta) out.push(meta);
    });
    out.sort(function (a, b) { return String(b.updated_at || "").localeCompare(String(a.updated_at || "")); });
    return out;
  }

  function readSessions() {
    if (!memory) memory = readLocal();
    var book = cloneBook(memory);
    var tombs = readTombstones();
    var keys = Object.keys(tombs);
    if (!keys.length) return book;
    book.sessions = (book.sessions || []).filter(function (session) {
      return session && !tombs[String(session.id)];
    });
    if (book.activeId && tombs[String(book.activeId)]) book.activeId = "";
    return book;
  }

  function writeSessions(data) {
    var copy = normalizeBook(data);
    var tombs = readTombstones();
    if (Object.keys(tombs).length) {
      copy.sessions = copy.sessions.filter(function (session) { return session && !tombs[String(session.id)]; });
      if (copy.activeId && tombs[String(copy.activeId)]) copy.activeId = "";
    }
    memory = copy;
    bookGen += 1;
    writeLocal(copy);
    mirrorSessionBook(copy);
    if (!applyingCloud && userId && cloudClient) scheduleCloudSave();
    return cloneBook(copy);
  }

  function mirrorSessionBook(book) {
    var sessions = (book && book.sessions) || [];
    if (typeof indexedDB === "undefined") return;
    sessions.forEach(function (session) {
      if (!session || session.id == null || session.partial || isSessionTombstoned(session.id)) return;
      var meta = sessionMeta(session);
      var payload = cloneBook(session);
      delete payload.bars;
      withNamedStore(SESSION_META_STORE, "readwrite", function (store) { return store.put(meta); }).catch(function () {});
      withNamedStore(SESSION_STORE, "readwrite", function (store) { return store.put(payload); }).catch(function () {});
    });
  }

  function purgeSessionRecords(ids) {
    var list = ids || [];
    if (!list.length || typeof indexedDB === "undefined") return Promise.resolve();
    var chain = Promise.resolve();
    list.forEach(function (id) {
      chain = chain.then(function () {
        return withNamedStore(SESSION_META_STORE, "readwrite", function (store) { return store.delete(String(id)); }).catch(function () { return null; });
      }).then(function () {
        return withNamedStore(SESSION_STORE, "readwrite", function (store) { return store.delete(String(id)); }).catch(function () { return null; });
      });
    });
    return chain;
  }

  function applySessionDeletes(book, ids, tombstones) {
    var drop = {};
    (ids || []).forEach(function (id) {
      if (id == null || id === "") return;
      drop[String(id)] = true;
    });
    var tombs = normalizeDeletedSessions(tombstones);
    var stamp = new Date().toISOString();
    Object.keys(drop).forEach(function (id) {
      if (!tombs[id] || stamp > tombs[id]) tombs[id] = stamp;
    });
    var next = normalizeBook(book);
    next.sessions = next.sessions.filter(function (session) { return session && !drop[String(session.id)]; });
    if (drop[String(next.activeId || "")]) next.activeId = "";
    return { book: next, tombstones: tombs, ids: Object.keys(drop) };
  }

  function deleteCloudSessions(ids) {
    if (!ids || !ids.length) return Promise.resolve({ ok: true, skipped: true });
    if (!userId || !cloudClient) return Promise.resolve({ ok: false, offline: true });
    var rowIds = [];
    ids.forEach(function (id) {
      var text = String(id || "");
      if (!text) return;
      rowIds.push(rowIdForSession(text));
    });
    if (!rowIds.length) return Promise.resolve({ ok: true, skipped: true });
    return Promise.resolve(cloudClient.from(CLOUD_TABLE).delete().in("id", rowIds).eq("user_id", userId)).then(function (result) {
      if (result && result.error) return { ok: false, error: result.error };
      return { ok: true };
    }).catch(function (err) { return { ok: false, error: err }; });
  }

  function removeSessions(ids) {
    var applied = applySessionDeletes(readSessions(), ids, readTombstones());
    writeTombstones(applied.tombstones);
    applyingCloud = true;
    try { writeSessions(applied.book); }
    finally { applyingCloud = false; }
    var removedIds = applied.ids.slice();
    var cloud = deleteCloudSessions(removedIds);
    var pushed = (userId && cloudClient) ? enqueuePush() : Promise.resolve(null);
    return purgeSessionRecords(removedIds).then(function () {
      return Promise.all([cloud, pushed]);
    }).then(function (parts) {
      return { ok: true, ids: removedIds, cloud: parts[0], book: readSessions() };
    });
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

  function stampMs(value) {
    if (value == null || value === "") return 0;
    if (typeof value === "number" && isFinite(value)) return value;
    var ms = Date.parse(String(value));
    return isFinite(ms) ? ms : 0;
  }

  /* Download when the cloud instant differs. String order is not safe:
     "2026-03-02T16:00:00+00:00" sorts before "2026-03-02T16:00:00.000Z". */
  function cloudNeedsFetch(localSession, cloudStamp) {
    if (!localSession || localSession.partial) return true;
    var localMs = stampMs(localSession.updatedAt);
    var cloudMs = stampMs(cloudStamp);
    if (!localMs || !cloudMs) return true;
    return cloudMs !== localMs;
  }

  function tradeMergeKey(trade) {
    if (!trade) return "";
    if (trade.id != null && trade.id !== "") return "id:" + trade.id;
    return "k:" + [trade.attempt, trade.side, trade.entryTime, trade.exitTime, trade.pnl, trade.entry, trade.exit].join("|");
  }

  function mergeTradeLists(primary, secondary) {
    var seen = {};
    var out = [];
    function add(list) {
      (list || []).forEach(function (trade) {
        if (!trade) return;
        var key = tradeMergeKey(trade);
        if (!key || seen[key]) return;
        seen[key] = true;
        out.push(trade);
      });
    }
    add(primary);
    add(secondary);
    out.sort(function (a, b) {
      var at = Number(a && a.exitTime) || 0;
      var bt = Number(b && b.exitTime) || 0;
      if (at !== bt) return at - bt;
      return String((a && a.id) || "").localeCompare(String((b && b.id) || ""));
    });
    return out;
  }

  function payoutMergeKey(payout) {
    if (!payout) return "";
    return [payout.at, payout.gross, payout.net, payout.cursor].join("|");
  }

  function mergePayoutLists(primary, secondary) {
    var seen = {};
    var out = [];
    function add(list) {
      (list || []).forEach(function (payout) {
        if (!payout) return;
        var key = payoutMergeKey(payout);
        if (!key || seen[key]) return;
        seen[key] = true;
        out.push(payout);
      });
    }
    add(primary);
    add(secondary);
    out.sort(function (a, b) { return (Number(a.at) || 0) - (Number(b.at) || 0); });
    return out;
  }

  function accountMergeKey(acct) {
    if (!acct) return "";
    if (acct.id != null && acct.id !== "") return "id:" + acct.id;
    return "n:" + acct.n;
  }

  function mergeAccountPair(primary, secondary) {
    var src = primary || secondary || {};
    var base = {};
    Object.keys(src).forEach(function (key) { base[key] = src[key]; });
    if (secondary) {
      Object.keys(secondary).forEach(function (key) {
        if (base[key] == null || base[key] === "") base[key] = secondary[key];
      });
    }
    var payouts = mergePayoutLists(primary && primary.payouts, secondary && secondary.payouts);
    base.payouts = payouts;
    if (payouts.length) {
      var last = payouts[payouts.length - 1];
      base.payoutCycleAt = last && last.at != null ? last.at : null;
      base.payoutCycleIndex = last && last.cursor != null ? last.cursor : null;
      var gross = 0;
      payouts.forEach(function (payout) {
        var n = Number(payout && payout.gross);
        if (isFinite(n) && n > 0) gross += n;
      });
      base.withdrawn = Math.round(gross * 100) / 100;
      if (last && last.locked && last.floorAfter != null) {
        base.mllLock = last.floorAfter;
        base.mllFrozen = true;
      }
    }
    return base;
  }

  function mergeAccountLists(primary, secondary) {
    var order = [];
    var map = {};
    function touch(acct, which) {
      if (!acct) return;
      var key = accountMergeKey(acct);
      if (!key) return;
      if (!map[key]) {
        map[key] = { primary: null, secondary: null };
        order.push(key);
      }
      map[key][which] = acct;
    }
    (primary || []).forEach(function (acct) { touch(acct, "primary"); });
    (secondary || []).forEach(function (acct) { touch(acct, "secondary"); });
    return order.map(function (key) {
      return mergeAccountPair(map[key].primary, map[key].secondary);
    });
  }

  /* Newer session wins scalars. Trades and payouts are unioned so an offline
     fill and a payout reset made on the other device both survive. */
  function mergeSessionPair(primary, secondary) {
    if (!primary) return secondary ? cloneBook(secondary) : null;
    if (!secondary) return cloneBook(primary);
    if (primary.partial && !secondary.partial) return mergeSessionPair(secondary, primary);
    var base = cloneBook(primary);
    if (secondary.partial) return base;
    base.trades = mergeTradeLists(primary.trades, secondary.trades);
    base.accounts = mergeAccountLists(primary.accounts, secondary.accounts);
    if (stampMs(secondary.updatedAt) > stampMs(primary.updatedAt)) base.updatedAt = secondary.updatedAt;
    return base;
  }

  function mergeSessionBooks(localBook, cloudRows, tombstones) {
    var local = normalizeBook(localBook);
    var tombs = normalizeDeletedSessions(tombstones);
    var map = {};
    local.sessions.forEach(function (session) {
      if (tombs[String(session.id)]) return;
      map[String(session.id)] = cloneBook(session);
    });
    var seen = {};
    var activeId = "";
    var activeStamp = "";
    (cloudRows || []).forEach(function (row) {
      var parsed = sessionFromCloudRow(row);
      if (!parsed.session) return;
      var id = String(parsed.session.id);
      if (tombs[id]) return;
      seen[id] = true;
      var prev = map[id];
      if (!prev || prev.partial) map[id] = parsed.session;
      else {
        var cloudFirst = stampMs(parsed.updatedAt) >= stampMs(prev.updatedAt);
        map[id] = mergeSessionPair(cloudFirst ? parsed.session : prev, cloudFirst ? prev : parsed.session);
      }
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
        datasets: normalizeDatasetList(local.datasets),
        deletedDatasets: normalizeDeletedDatasets(local.deletedDatasets)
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

  /* The whole session, including each account's charges and payout history,
     is the JSON stored in localStorage, IndexedDB, and the Supabase row. */
  function sessionPayload(session, activeId) {
    if (!session || session.id == null || session.id === "" || session.partial) return null;
    var data = cloneBook(session);
    delete data.bars;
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

  function cloudRow(session, activeId, ownerId) {
    var owner = ownerId || userId;
    if (!session || !session.id || !owner || session.partial) return null;
    var data = sessionPayload(session, activeId);
    if (!data) return null;
    var name = String(session.name || "Replay").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80) || "Replay";
    var row = {
      id: rowIdForSession(session.id),
      user_id: owner,
      name: name,
      data: data,
      updated_at: isoOrEmpty(session.updatedAt) || new Date().toISOString()
    };
    var created = isoOrEmpty(session.createdAt);
    if (created) row.created_at = created;
    return row;
  }

  function cloudRowsForBook(book, ownerId, tombstones) {
    var owner = ownerId || userId;
    var normalized = normalizeBook(book);
    var tombs = normalizeDeletedSessions(tombstones != null ? tombstones : readTombstones());
    var rows = [];
    normalized.sessions.forEach(function (session) {
      if (!session || !session.id || tombs[String(session.id)]) return;
      var row = cloudRow(session, normalized.activeId, owner);
      if (row) rows.push(row);
    });
    if (owner) {
      rows.push({
        id: rowIdForSession("dataset-catalog"),
        user_id: owner,
        name: "Datasets",
        data: catalogPayload(normalized.datasets, normalized.deletedDatasets, tombs),
        updated_at: new Date().toISOString()
      });
    }
    return rows;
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

  /* Always push the book as it is when the request runs. A generation
     check used to drop the snapshot when a cloud merge wrote the book
     with applyingCloud (no new timer). That left new sessions only on
     the desktop: the dataset catalog upsert still ran, and the session
     row never did. If the book changes while a push is in flight, push
     once more with the latest copy. */
  function enqueuePush() {
    var owner = userId;
    var client = cloudClient;
    pushTail = pushTail.then(function pump() {
      if (!owner || !client) return null;
      if (userId && userId !== owner) return null;
      var seen = bookGen;
      return pushBook(readSessions(), owner, client).then(function (result) {
        if ((!userId || userId === owner) && seen !== bookGen && owner) return pump();
        return result;
      });
    }).catch(function () { return null; });
    return pushTail;
  }

  function pushBook(book, ownerId, client) {
    var owner = ownerId || userId;
    var api = client || cloudClient;
    if (!owner || !api) return Promise.resolve(null);
    return fetchRemoteCatalog(owner, api).then(function (remote) {
      var base = (!userId || userId === owner) ? readSessions() : normalizeBook(book);
      var merged = mergeDatasetCatalogs(base.datasets, remote.datasets, base.deletedDatasets, remote.deletedDatasets);
      var tombs = mergeDeletedSessionMaps(readTombstones(), remote.deletedSessions);
      var local = !userId || userId === owner;
      var ready = local
        ? applySessionTombstoneMap(tombs).then(function () { return applyMergedCatalog(merged); })
        : Promise.resolve(null);
      return ready.then(function () {
        var next = local ? readSessions() : stripTombstonedSessions(base, tombs, merged);
        return pushNormalized(next, owner, api);
      });
    });
  }

  function pushNormalized(normalized, owner, api) {
    var tombs = readTombstones();
    var keep = {};
    normalized.sessions.forEach(function (session) {
      if (!session || !session.id || tombs[String(session.id)]) return;
      keep[rowIdForSession(session.id)] = true;
    });
    keep[rowIdForSession("dataset-catalog")] = true;
    var rows = cloudRowsForBook(normalized, owner);
    function upsert(list) {
      if (!list.length) return Promise.resolve({ error: null, data: null });
      return Promise.resolve(api.from(CLOUD_TABLE).upsert(list, { onConflict: "id" }));
    }
    return upsert(rows).then(function (result) {
      if (result && !result.error) return true;
      var chain = Promise.resolve(false);
      rows.forEach(function (row) {
        chain = chain.then(function (prev) {
          return upsert([row]).then(function (one) {
            if (one && !one.error) return true;
            return prev;
          }).catch(function () { return prev; });
        });
      });
      return chain;
    }).then(function (ok) {
      if (!ok) return null;
      ackDatabentoKeySync();
      return api.from(CLOUD_TABLE).select("id").eq("user_id", owner);
    }).then(function (listed) {
      if (!listed || listed.error) return null;
      var gone = [];
      (listed.data || []).forEach(function (row) {
        var id = String(row.id || "").toLowerCase();
        if (!keep[id]) gone.push(row.id);
      });
      if (!gone.length) return null;
      return api.from(CLOUD_TABLE).delete().in("id", gone).eq("user_id", owner);
    });
  }

  function cloudIndexQuery(select) {
    return Promise.resolve(cloudClient.from(CLOUD_TABLE).select(select).eq("user_id", userId).order("updated_at", { ascending: true }));
  }

  function fetchCloudIndex() {
    return cloudIndexQuery(SESSION_INDEX_JSON).then(function (result) {
      if (result && !result.error) return result.data || [];
      return cloudIndexQuery(SESSION_INDEX_SELECT).then(function (columns) {
        if (columns && !columns.error) return columns.data || [];
        return cloudIndexQuery("id,name,created_at,updated_at").then(function (slim) {
          if (!slim || slim.error) throw (slim && slim.error) || new Error("index");
          return slim.data || [];
        });
      });
    });
  }

  function stubFromIndex(row) {
    var id = row && row.client_id ? String(row.client_id) : "";
    if (!id || id === "dataset-catalog") return null;
    var trades = row.trade_count != null && row.trade_count !== "" ? Number(row.trade_count) : Number(row.summary_trades);
    if (!isFinite(trades) || trades < 0) trades = 0;
    var accounts = row.account_count != null && row.account_count !== "" ? Number(row.account_count) : 0;
    if (!isFinite(accounts) || accounts < 0) accounts = 0;
    var spent = row.total_spent != null && row.total_spent !== "" ? Number(row.total_spent) : 0;
    if (!isFinite(spent)) spent = 0;
    var replayMs = row.replay_ms != null && row.replay_ms !== "" ? Number(row.replay_ms) : 0;
    if (!isFinite(replayMs) || replayMs < 0) replayMs = 0;
    var net = row.summary_net != null && row.summary_net !== "" ? Number(row.summary_net) : null;
    if (net != null && !isFinite(net)) net = null;
    var winRate = row.summary_win != null && row.summary_win !== "" ? Number(row.summary_win) : null;
    if (winRate != null && !isFinite(winRate)) winRate = null;
    return {
      id: id,
      name: row.name || "Replay",
      symbol: row.symbol || "",
      status: row.status === "completed" ? "completed" : "active",
      tradeCount: trades,
      accountCount: accounts,
      totalSpent: spent,
      replayMs: replayMs,
      datasetId: row.dataset_id || "",
      createdAt: isoOrEmpty(row.created_at) || "",
      updatedAt: isoOrEmpty(row.updated_at) || String(row.updated_at || ""),
      summary: { symbol: row.symbol || "", trades: trades, datasetName: "", net: net, winRate: winRate, replayMs: replayMs },
      accounts: [],
      trades: [],
      drawings: [],
      partial: true
    };
  }

  function rememberFullSession(session) {
    if (!session || !session.id || isSessionTombstoned(session.id)) return;
    var book = readSessions();
    var replaced = false;
    var next = [];
    book.sessions.forEach(function (item) {
      if (String(item.id) !== String(session.id)) {
        next.push(item);
        return;
      }
      replaced = true;
      if (!item.partial && stampMs(item.updatedAt) > stampMs(session.updatedAt)) next.push(mergeSessionPair(item, session));
      else next.push(mergeSessionPair(session, item));
    });
    if (!replaced) next.push(session);
    book.sessions = next;
    applyingCloud = true;
    try { writeSessions(book); }
    finally { applyingCloud = false; }
  }

  function fetchSessionRow(rowId) {
    return Promise.resolve(cloudClient.from(CLOUD_TABLE).select("id,name,data,created_at,updated_at").eq("user_id", userId).eq("id", rowId).limit(1)).then(function (result) {
      if (!result || result.error) return null;
      var row = (result.data || [])[0];
      if (!row) return null;
      if (asObject(row.data).kind === CATALOG_KIND) return null;
      var parsed = sessionFromCloudRow(row);
      return parsed.session || null;
    });
  }

  function fetchCatalog(serial) {
    return fetchRemoteCatalog(userId, cloudClient).then(function (remote) {
      if (serial !== authSerial) return null;
      var tombs = mergeDeletedSessionMaps(readTombstones(), remote.deletedSessions);
      return applySessionTombstoneMap(tombs).then(function () {
        if (serial !== authSerial || !remote.found) return null;
        return syncDatasetCatalog(remote.datasets, remote.deletedDatasets);
      });
    });
  }

  function loadSession(id) {
    if (isSessionTombstoned(id)) return Promise.resolve(null);
    var local = null;
    readSessions().sessions.forEach(function (session) {
      if (String(session.id) === String(id)) local = session;
    });
    if (local && !local.partial) return Promise.resolve(local);
    if (!userId || !cloudClient) return Promise.resolve(local);
    return fetchSessionRow(rowIdForSession(id)).then(function (full) {
      if (!full || isSessionTombstoned(full.id)) return local && !isSessionTombstoned(local.id) ? local : null;
      rememberFullSession(full);
      var saved = null;
      readSessions().sessions.forEach(function (session) {
        if (String(session.id) === String(full.id)) saved = session;
      });
      return saved || full;
    });
  }

  function pullAndMerge(serial) {
    return fetchCatalog(serial).then(function () {
      if (serial !== authSerial) return null;
      if (!drawingsWereMerged()) {
        var folded = mergeDrawingsIntoBook(readSessions(), readDrawCache());
        if (folded.changed) {
          applyingCloud = true;
          try { writeSessions(folded.book); }
          finally { applyingCloud = false; }
        }
        markDrawingsMerged();
      }
      return fetchCloudIndex();
    }).then(function (rows) {
      if (serial !== authSerial || rows == null) return null;
      var tombs = readTombstones();
      var local = readSessions();
      var byRow = {};
      local.sessions.forEach(function (session) {
        if (!session || tombs[String(session.id)]) return;
        byRow[rowIdForSession(session.id)] = session;
      });
      var catalogId = rowIdForSession("dataset-catalog");
      var need = [];
      var stubs = [];
      (rows || []).forEach(function (row) {
        var rid = String(row.id || "").toLowerCase();
        if (!rid || rid === catalogId) return;
        var clientId = row.client_id ? String(row.client_id) : "";
        if (!clientId && row.data && row.data.id != null && row.data.id !== "") clientId = String(row.data.id);
        if (clientId && tombs[clientId]) return;
        var tombRow = false;
        Object.keys(tombs).forEach(function (id) {
          if (rowIdForSession(id) === rid) tombRow = true;
        });
        if (tombRow) return;
        var prev = byRow[rid] || null;
        if (!prev && clientId) {
          local.sessions.forEach(function (session) {
            if (String(session.id) === clientId) prev = session;
          });
        }
        var cloudStamp = row.updated_at || (row.data && row.data.updatedAt) || "";
        if (prev && !cloudNeedsFetch(prev, cloudStamp)) return;
        if (!prev && clientId) {
          var stub = stubFromIndex(row);
          if (stub && !tombs[stub.id]) stubs.push(stub);
        }
        need.push(row);
      });
      if (stubs.length) {
        var book = readSessions();
        stubs.forEach(function (stub) {
          var exists = false;
          book.sessions.forEach(function (session) {
            if (String(session.id) === stub.id) exists = true;
          });
          if (!exists) book.sessions.push(stub);
        });
        applyingCloud = true;
        try { writeSessions(book); }
        finally { applyingCloud = false; }
        emit({ signedIn: true, hydrated: false });
      }
      var chain = Promise.resolve();
      need.forEach(function (row) {
        chain = chain.then(function () {
          if (serial !== authSerial) return null;
          return fetchSessionRow(row.id).then(function (full) {
            if (serial !== authSerial || !full || isSessionTombstoned(full.id)) return null;
            rememberFullSession(full);
            return null;
          });
        });
      });
      return chain;
    }).then(function () {
      if (serial !== authSerial) return null;
      return backfillUnsyncedDatasets();
    }).then(function () {
      if (serial !== authSerial) return null;
      return enqueuePush(readSessions());
    });
  }

  function acceptAuth(user, client) {
    if (client) cloudClient = client;
    var nextId = user && user.id ? String(user.id) : "";
    if (nextId === userId && (pulling || (nextId && readyInfo && readyInfo.hydrated))) return;
    if (!nextId && nextId === userId && readyInfo) return;
    authSerial += 1;
    var serial = authSerial;
    if (saveTimer && userId && cloudClient) {
      clearTimeout(saveTimer);
      saveTimer = null;
      enqueuePush(readSessions());
    } else {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    userId = nextId;
    pulling = false;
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
    emit({ signedIn: true, hydrated: false });
    finishReady({ signedIn: true, hydrated: false });
    pulling = true;
    pullAndMerge(serial).then(function () {
      if (serial !== authSerial) return;
      pulling = false;
      readyInfo = { signedIn: true, hydrated: true };
      emit(readyInfo);
    }).catch(function () {
      if (serial !== authSerial) return;
      pulling = false;
      emit({ signedIn: true, hydrated: false });
    });
  }

  function pullCloud() {
    if (!userId || !cloudClient) return Promise.resolve(readSessions());
    authSerial += 1;
    var serial = authSerial;
    pulling = true;
    return pullAndMerge(serial).then(function () {
      if (serial !== authSerial) return readSessions();
      pulling = false;
      readyInfo = { signedIn: true, hydrated: true };
      emit(readyInfo);
      return readSessions();
    }, function (err) {
      if (serial === authSerial) pulling = false;
      throw err;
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
    var host = hostGlobal();
    var jobs = host && host.TscDataJobs;
    if (jobs && jobs.compressAsync && jobs.workerReady && jobs.workerReady()) return jobs.compressAsync(bytes);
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
    var host = hostGlobal();
    var jobs = host && host.TscDataJobs;
    if (jobs && jobs.decompressAsync && jobs.workerReady && jobs.workerReady()) return jobs.decompressAsync(bytes);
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

  function normalizeDeletedDatasets(map) {
    var raw = {};
    if (map && typeof map === "object" && !Array.isArray(map)) {
      Object.keys(map).forEach(function (id) {
        var key = String(id || "");
        if (!key || key === "demo-btcusdt") return;
        var iso = isoOrEmpty(map[id]);
        if (!iso) return;
        if (!raw[key] || iso > raw[key]) raw[key] = iso;
      });
    }
    var out = {};
    Object.keys(raw).sort().forEach(function (key) { out[key] = raw[key]; });
    return out;
  }

  function mergeDeletedMaps(localMap, remoteMap) {
    var out = normalizeDeletedDatasets(localMap);
    var extra = normalizeDeletedDatasets(remoteMap);
    Object.keys(extra).forEach(function (id) {
      if (!out[id] || extra[id] > out[id]) out[id] = extra[id];
    });
    return normalizeDeletedDatasets(out);
  }

  function sessionTombstoneIso(value) {
    if (value == null || value === false || value === "") return "";
    if (value === true) return "1970-01-01T00:00:00.000Z";
    if (typeof value === "number" && isFinite(value)) {
      var ms = Math.abs(value) < 1e12 ? value * 1000 : value;
      var dt = new Date(ms);
      if (!isFinite(dt.getTime())) return "";
      return dt.toISOString();
    }
    var text = String(value).trim();
    if (/^-?\d+(\.\d+)?$/.test(text)) return sessionTombstoneIso(Number(text));
    return isoOrEmpty(text);
  }

  function normalizeDeletedSessions(map) {
    var raw = {};
    if (map && typeof map === "object" && !Array.isArray(map)) {
      Object.keys(map).forEach(function (id) {
        var key = String(id || "");
        if (!key) return;
        var iso = sessionTombstoneIso(map[id]);
        if (!iso) return;
        if (!raw[key] || iso > raw[key]) raw[key] = iso;
      });
    }
    var out = {};
    Object.keys(raw).sort().forEach(function (key) { out[key] = raw[key]; });
    return out;
  }

  function mergeDeletedSessionMaps(localMap, remoteMap) {
    var out = normalizeDeletedSessions(localMap);
    var extra = normalizeDeletedSessions(remoteMap);
    Object.keys(extra).forEach(function (id) {
      if (!out[id] || extra[id] > out[id]) out[id] = extra[id];
    });
    return normalizeDeletedSessions(out);
  }

  function browserStorage() {
    try {
      var host = hostGlobal();
      if (host && host.localStorage) return host.localStorage;
    } catch (err) { return null; }
    return null;
  }

  function readStoredDbKey() {
    try {
      var storage = browserStorage();
      if (!storage) return "";
      var value = String(storage.getItem(DB_KEY_STORAGE) || "");
      return value.indexOf("db-") === 0 ? value : "";
    } catch (err) { return ""; }
  }

  function writeStoredDbKey(key) {
    try {
      var storage = browserStorage();
      if (!storage) return;
      if (key) storage.setItem(DB_KEY_STORAGE, key);
      else storage.removeItem(DB_KEY_STORAGE);
    } catch (err) { /* private mode */ }
  }

  function notifyDbKey() {
    var host = hostGlobal();
    if (!host || typeof host.CustomEvent !== "function" || !host.dispatchEvent) return;
    try {
      host.dispatchEvent(new host.CustomEvent("tsc-db-key", { detail: { key: readStoredDbKey() } }));
    } catch (err2) { /* ignore */ }
  }

  function absorbDatabentoKey(data) {
    var obj = asObject(data);
    if (obj.kind !== CATALOG_KIND) return;
    dbKeySync.loaded = true;
    if (!Object.prototype.hasOwnProperty.call(obj, "databentoApiKey")) return;
    var remote = String(obj.databentoApiKey || "").trim();
    if (remote.indexOf("db-") !== 0) remote = "";
    if (dbKeySync.dirty) return;
    dbKeySync.remoteKey = remote;
    var local = readStoredDbKey();
    if (remote && !local) {
      writeStoredDbKey(remote);
      dbKeySync.cleared = false;
      notifyDbKey();
      return;
    }
    if (!remote && obj.databentoApiKey === "" && local) {
      writeStoredDbKey("");
      dbKeySync.cleared = true;
      dbKeySync.remoteKey = "";
      notifyDbKey();
    }
  }

  function catalogApiKeyValue() {
    if (dbKeySync.cleared) return "";
    var key = readStoredDbKey();
    if (!key && dbKeySync.remoteKey && dbKeySync.remoteKey.indexOf("db-") === 0) key = dbKeySync.remoteKey;
    return key || null;
  }

  function saveDatabentoApiKey(key) {
    var next = String(key || "").trim();
    if (next.indexOf("db-") !== 0) return false;
    writeStoredDbKey(next);
    dbKeySync.remoteKey = next;
    dbKeySync.cleared = false;
    dbKeySync.dirty = true;
    if (userId && cloudClient) scheduleCloudSave();
    return true;
  }

  function clearDatabentoApiKey() {
    writeStoredDbKey("");
    dbKeySync.remoteKey = "";
    dbKeySync.cleared = true;
    dbKeySync.dirty = true;
    if (userId && cloudClient) scheduleCloudSave();
    return true;
  }

  function ackDatabentoKeySync() {
    dbKeySync.dirty = false;
    if (dbKeySync.cleared) dbKeySync.remoteKey = "";
    else {
      var key = readStoredDbKey();
      if (key) dbKeySync.remoteKey = key;
    }
  }

  function catalogPayload(datasets, deleted, deletedSessions) {
    var data = {
      kind: CATALOG_KIND,
      datasets: normalizeDatasetList(datasets),
      deletedDatasets: normalizeDeletedDatasets(deleted),
      deletedSessions: normalizeDeletedSessions(deletedSessions != null ? deletedSessions : readTombstones())
    };
    var apiKey = catalogApiKeyValue();
    if (apiKey != null) data.databentoApiKey = apiKey;
    return data;
  }

  function catalogSignature(datasets, deleted) {
    var rows = normalizeDatasetList(datasets).slice().sort(function (a, b) {
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    return JSON.stringify({ datasets: rows, deleted: normalizeDeletedDatasets(deleted) });
  }

  function noteRemoteCatalog(list) {
    remoteCatalogRows = normalizeDatasetList(list);
  }

  function forgetDatasetMeta(id) {
    var key = String(id || "");
    if (!key || key === "demo-btcusdt") return;
    var book = readSessions();
    book.datasets = (book.datasets || []).filter(function (item) { return String(item.id) !== key; });
    var tombs = normalizeDeletedDatasets(book.deletedDatasets);
    tombs[key] = new Date().toISOString();
    book.deletedDatasets = tombs;
    writeSessions(book);
  }

  function mergeDatasetCatalogs(localList, remoteList, localDeleted, remoteDeleted) {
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
    var tombs = mergeDeletedMaps(localDeleted, remoteDeleted);
    Object.keys(map).forEach(function (id) {
      var stamp = tombs[id];
      if (!stamp) return;
      if (String(map[id].savedAt || "") > stamp) {
        delete tombs[id];
        return;
      }
      delete map[id];
    });
    return {
      datasets: Object.keys(map).map(function (id) { return map[id]; }),
      deletedDatasets: normalizeDeletedDatasets(tombs)
    };
  }

  function applyMergedCatalog(merged) {
    var book = readSessions();
    var nextDeleted = normalizeDeletedDatasets(merged && merged.deletedDatasets);
    var nextDatasets = (merged && merged.datasets) || [];
    if (catalogSignature(book.datasets, book.deletedDatasets) !== catalogSignature(nextDatasets, nextDeleted)) {
      book.datasets = nextDatasets;
      book.deletedDatasets = nextDeleted;
      applyingCloud = true;
      try { writeSessions(book); }
      finally { applyingCloud = false; }
    }
    var ids = Object.keys(nextDeleted);
    var chain = Promise.resolve();
    ids.forEach(function (id) {
      chain = chain.then(function () {
        return deleteDataset(id).catch(function () { return null; });
      });
    });
    return chain.then(function () { return readSessions(); });
  }

  function syncDatasetCatalog(remoteList, remoteDeleted) {
    noteRemoteCatalog(remoteList);
    var book = readSessions();
    var merged = mergeDatasetCatalogs(book.datasets, remoteList, book.deletedDatasets, remoteDeleted);
    return applyMergedCatalog(merged);
  }

  function stripTombstonedSessions(book, tombs, merged) {
    var normalized = normalizeDeletedSessions(tombs);
    var sessions = [];
    (book && book.sessions || []).forEach(function (session) {
      if (!session || session.id == null || session.id === "") return;
      if (normalized[String(session.id)]) return;
      sessions.push(session);
    });
    var activeId = book && book.activeId ? String(book.activeId) : "";
    if (activeId && normalized[activeId]) activeId = "";
    return {
      version: 1,
      activeId: activeId,
      sessions: sessions,
      datasets: (merged && merged.datasets) || [],
      deletedDatasets: normalizeDeletedDatasets(merged && merged.deletedDatasets)
    };
  }

  function sessionBookDirty(book, tombs) {
    var dirty = false;
    (book && book.sessions || []).forEach(function (session) {
      if (session && session.id != null && tombs[String(session.id)]) dirty = true;
    });
    if (book && book.activeId && tombs[String(book.activeId)]) dirty = true;
    return dirty;
  }

  function applySessionTombstoneMap(tombs) {
    var normalized = normalizeDeletedSessions(tombs);
    writeTombstones(normalized);
    if (!memory) memory = readLocal();
    var dirty = sessionBookDirty(memory, normalized);
    if (!dirty && typeof localStorage !== "undefined") {
      try {
        var raw = localStorage.getItem(SESSION_KEY);
        if (raw) dirty = sessionBookDirty(JSON.parse(raw), normalized);
      } catch (err) { /* a bad cache is rewritten below if memory is dirty */ }
    }
    if (dirty) {
      var book = readSessions();
      applyingCloud = true;
      try { writeSessions(book); }
      finally { applyingCloud = false; }
      emit({ signedIn: !!userId, hydrated: !!(readyInfo && readyInfo.hydrated) });
    }
    return purgeSessionRecords(Object.keys(normalized)).then(function () { return readSessions(); });
  }

  function fetchRemoteCatalog(owner, client) {
    var api = client || cloudClient;
    var empty = { datasets: [], deletedDatasets: {}, deletedSessions: {}, found: false };
    if (!owner || !api || !api.from) return Promise.resolve(empty);
    var id = rowIdForSession("dataset-catalog");
    return Promise.resolve(api.from(CLOUD_TABLE).select("data").eq("user_id", owner).eq("id", id).limit(1)).then(function (result) {
      if (!result || result.error) return empty;
      var row = (result.data || [])[0];
      if (!row) return empty;
      var split = splitCloudRows([{ data: row.data }]);
      return {
        datasets: split.datasets || [],
        deletedDatasets: split.deletedDatasets || {},
        deletedSessions: split.deletedSessions || {},
        found: true
      };
    }).catch(function () { return empty; });
  }

  function splitCloudRows(rows) {
    var sessions = [];
    var datasets = [];
    var deletedDatasets = {};
    var deletedSessions = {};
    var sawCatalog = false;
    (rows || []).forEach(function (row) {
      var data = asObject(row && row.data);
      if (data.kind === CATALOG_KIND) {
        sawCatalog = true;
        absorbDatabentoKey(data);
        datasets = datasets.concat(data.datasets || []);
        deletedDatasets = mergeDeletedMaps(deletedDatasets, data.deletedDatasets);
        deletedSessions = mergeDeletedSessionMaps(deletedSessions, data.deletedSessions);
        return;
      }
      sessions.push(row);
    });
    if (sawCatalog) noteRemoteCatalog(datasets);
    return { sessions: sessions, datasets: datasets, deletedDatasets: deletedDatasets, deletedSessions: deletedSessions };
  }

  function catalogCloudRow(datasets, deleted) {
    if (!userId) return null;
    return {
      id: rowIdForSession("dataset-catalog"),
      user_id: userId,
      name: "Datasets",
      data: catalogPayload(datasets, deleted, readTombstones()),
      updated_at: new Date().toISOString()
    };
  }

  function bindCloud(user, client) {
    userId = user && user.id ? String(user.id) : "";
    cloudClient = client || null;
    if (!userId) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  function isStorageMissing(error) {
    if (!error) return false;
    if (typeof error === "string") {
      var text = error.toLowerCase();
      return text.indexOf("not found") !== -1 || text.indexOf("404") !== -1;
    }
    var status = error.status != null ? error.status : error.statusCode;
    if (Number(status) === 404) return true;
    var msg = String(error.message || error.error_description || error.name || "").toLowerCase();
    if (msg.indexOf("not found") !== -1 || msg.indexOf("does not exist") !== -1 || msg.indexOf("404") !== -1) return true;
    if (error.error && typeof error.error === "object" && error.error !== error) return isStorageMissing(error.error);
    if (typeof error.error === "string" && error.error !== error) return isStorageMissing(error.error);
    return false;
  }

  function collectDatasetPaths(id) {
    var key = String(id || "");
    var paths = [];
    function add(path) {
      var text = String(path || "").trim();
      if (!text || text.indexOf("..") !== -1) return;
      if (paths.indexOf(text) !== -1) return;
      paths.push(text);
    }
    if (!userId || !key) return paths;
    var local = findDatasetMeta(key);
    if (local) add(local.storagePath);
    (remoteCatalogRows || []).forEach(function (row) {
      if (row && String(row.id) === key) add(row.storagePath);
    });
    add(datasetStoragePath(userId, key));
    return paths.filter(function (path) { return path.indexOf(userId + "/") === 0; });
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

  /* Local files skipped under the old 10 MB cap keep storagePath "".
     Upload them on sign-in when the gzip is at most 50 MB and the
     account still has room under the 100 MB quota. */
  var MONTHS = "FGHJKMNQUVXZ";

  function normalizeRoot(symbol) {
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

  function datasetInterval(row) {
    var ms = Number(row && row.barMs);
    if (!isFinite(ms) || ms <= 0) return "";
    return String(Math.round(ms));
  }

  function datasetSpan(row) {
    var start = Number(row && row.start);
    var end = Number(row && row.end);
    if (!isFinite(start) || !isFinite(end) || end < start) return null;
    return { start: start, end: end, span: end - start };
  }

  function isLocalDataset(row) {
    if (!row || row.demo || row.id === "demo-btcusdt") return false;
    if (row.local === false || row.onDevice === false) return false;
    if (row.local === true || row.onDevice === true) return true;
    if (row.bars && row.bars.length) return true;
    return false;
  }

  function keeperScore(item) {
    var bars = Number(item.row.barCount) || (item.row.bars && item.row.bars.length) || 0;
    return {
      bars: bars,
      stored: item.row.storagePath ? 1 : 0,
      saved: String(item.row.savedAt || ""),
      id: String(item.row.id)
    };
  }

  function betterKeeper(sup, item) {
    var a = keeperScore(sup);
    var b = keeperScore(item);
    if (a.bars !== b.bars) return a.bars > b.bars;
    if (a.stored !== b.stored) return a.stored > b.stored;
    if (a.saved !== b.saved) return a.saved > b.saved;
    return a.id < b.id;
  }

  function indexShift(fromRow, toRow) {
    var barMs = Number(fromRow && fromRow.barMs) || Number(toRow && toRow.barMs);
    if (!(barMs > 0) || fromRow.start == null || toRow.start == null) return 0;
    var delta = Math.round((Number(fromRow.start) - Number(toRow.start)) / barMs);
    return isFinite(delta) ? delta : 0;
  }

  function shiftIndexed(value, delta) {
    if (!delta || value == null || value === "") return value;
    var n = Number(value);
    if (!isFinite(n)) return value;
    return n + delta;
  }

  function shiftSession(session, delta) {
    var copy = {};
    Object.keys(session).forEach(function (key) { copy[key] = session[key]; });
    copy.cursor = shiftIndexed(session.cursor || 0, delta);
    if (session.position) {
      copy.position = {};
      Object.keys(session.position).forEach(function (key) { copy.position[key] = session.position[key]; });
      copy.position.entryIndex = shiftIndexed(session.position.entryIndex, delta);
    }
    copy.trades = (session.trades || []).map(function (trade) {
      if (!trade) return trade;
      var next = {};
      Object.keys(trade).forEach(function (key) { next[key] = trade[key]; });
      next.entryIndex = shiftIndexed(trade.entryIndex, delta);
      next.exitIndex = shiftIndexed(trade.exitIndex, delta);
      return next;
    });
    if (session.accounts) {
      copy.accounts = session.accounts.map(function (acct) {
        if (!acct || !acct.position) return acct;
        var next = {};
        Object.keys(acct).forEach(function (key) { next[key] = acct[key]; });
        next.position = {};
        Object.keys(acct.position).forEach(function (key) { next.position[key] = acct.position[key]; });
        next.position.entryIndex = shiftIndexed(acct.position.entryIndex, delta);
        return next;
      });
    }
    return copy;
  }

  /* Subsets whose [start, end] sits inside a broader local dataset for the
     same root and bar size are redundant. Sessions that pointed at a
     dropped id are retargeted, and bar indexes move by the start gap. */
  function planDatasetPrune(datasets, sessions) {
    var list = Array.isArray(datasets) ? datasets : [];
    var groups = {};
    list.forEach(function (row) {
      if (!row || row.id == null || row.id === "" || row.demo) return;
      var root = normalizeRoot(row.symbol || row.filename || row.name);
      var interval = datasetInterval(row);
      var span = datasetSpan(row);
      if (!root || !interval || !span) return;
      var key = root + "|" + interval;
      if (!groups[key]) groups[key] = [];
      groups[key].push({ row: row, span: span, local: isLocalDataset(row) });
    });
    var dropMap = {};
    var keeperRow = {};
    Object.keys(groups).forEach(function (key) {
      var items = groups[key];
      var locals = items.filter(function (item) { return item.local; });
      items.forEach(function (item) {
        var best = null;
        locals.forEach(function (sup) {
          if (String(sup.row.id) === String(item.row.id)) return;
          if (sup.span.start > item.span.start || sup.span.end < item.span.end) return;
          var strict = sup.span.start < item.span.start || sup.span.end > item.span.end;
          var equal = sup.span.start === item.span.start && sup.span.end === item.span.end;
          if (!strict && !(equal && betterKeeper(sup, item))) return;
          if (!best || sup.span.span > best.span.span || (sup.span.span === best.span.span && sup.span.start < best.span.start)) {
            best = sup;
          } else if (best && sup.span.span === best.span.span && sup.span.start === best.span.start && betterKeeper(sup, best)) {
            best = sup;
          }
        });
        if (!best) return;
        dropMap[String(item.row.id)] = String(best.row.id);
        keeperRow[String(best.row.id)] = best.row;
      });
    });
    function resolve(id) {
      var seen = {};
      var cur = String(id);
      while (dropMap[cur] && !seen[cur]) {
        seen[cur] = true;
        cur = dropMap[cur];
      }
      return cur;
    }
    var drop = [];
    var remap = {};
    var shifts = {};
    Object.keys(dropMap).forEach(function (id) {
      var keeper = resolve(id);
      if (!keeper || keeper === id) return;
      remap[id] = keeper;
      drop.push({ id: id, coveredBy: keeper });
    });
    var byId = {};
    list.forEach(function (row) { if (row && row.id != null) byId[String(row.id)] = row; });
    var nextSessions = (sessions || []).map(function (session) {
      if (!session) return session;
      var id = String(session.datasetId || "");
      var keeper = remap[id];
      if (!keeper || keeper === id) return session;
      var delta = indexShift(byId[id], keeperRow[keeper] || byId[keeper]);
      shifts[id] = delta;
      var copy = delta ? shiftSession(session, delta) : (function () {
        var bare = {};
        Object.keys(session).forEach(function (key) { bare[key] = session[key]; });
        return bare;
      })();
      copy.datasetId = keeper;
      return copy;
    });
    return { drop: drop, remap: remap, shifts: shifts, sessions: nextSessions };
  }

  function datasetsToBackfill(metas, usedBytes) {
    var used = Math.max(0, Number(usedBytes) || 0);
    var picks = [];
    var flags = {};
    (Array.isArray(metas) ? metas : []).forEach(function (row) {
      if (!row || row.id == null) return;
      flags[String(row.id)] = row.local === true || row.onDevice === true;
    });
    var marked = normalizeDatasetList(metas).map(function (meta) {
      var copy = clone(meta);
      if (flags[copy.id]) {
        copy.onDevice = true;
        copy.local = true;
      } else if (!copy.storagePath) {
        copy.onDevice = true;
        copy.local = true;
      }
      return copy;
    });
    var covered = {};
    planDatasetPrune(marked, []).drop.forEach(function (item) { covered[item.id] = true; });
    marked.forEach(function (meta) {
      if (covered[meta.id]) return;
      if (meta.storagePath) return;
      var size = Number(meta.compressedBytes) || 0;
      if (!(size > 0) || size > DATASET_FILE_CAP) return;
      var decision = quotaDecision(used, size);
      if (!decision.ok) return;
      picks.push(meta);
      used += size;
    });
    return picks;
  }

  function gzipDatasetBytes(dataset) {
    var host = hostGlobal();
    var jobs = host && host.TscDataJobs;
    if (jobs && jobs.compressDataset && jobs.workerReady && jobs.workerReady()) return jobs.compressDataset(dataset);
    return gzipBytes(datasetPayloadBytes(dataset));
  }

  function backfillUnsyncedDatasets() {
    if (!userId || !cloudClient || !cloudClient.storage) return Promise.resolve();
    return listDatasets().then(function (rows) {
      var metas = datasetMetas();
      var byId = {};
      metas.forEach(function (meta) { byId[meta.id] = meta; });
      var ids = [];
      (rows || []).forEach(function (row) {
        if (!row || row.demo || row.id === "demo-btcusdt") return;
        var meta = byId[row.id];
        if (meta && meta.storagePath) return;
        ids.push(String(row.id));
      });
      metas.forEach(function (meta) {
        if (!meta.storagePath && ids.indexOf(meta.id) === -1) ids.push(meta.id);
      });
      var onDevice = {};
      (rows || []).forEach(function (row) {
        if (row && !row.demo && row.id !== "demo-btcusdt") onDevice[String(row.id)] = true;
      });
      var pool = [];
      Object.keys(byId).forEach(function (id) {
        if (!onDevice[id]) return;
        var copy = clone(byId[id]);
        copy.onDevice = true;
        copy.local = true;
        pool.push(copy);
      });
      (rows || []).forEach(function (row) {
        if (!row || row.demo || byId[row.id]) return;
        pool.push({
          id: String(row.id),
          symbol: row.symbol || "",
          filename: row.name || "",
          barMs: row.barMs || null,
          start: row.start != null ? row.start : null,
          end: row.end != null ? row.end : null,
          barCount: row.count || 0,
          onDevice: true,
          local: true
        });
      });
      var skip = {};
      planDatasetPrune(pool, []).drop.forEach(function (item) { skip[item.id] = true; });
      ids = ids.filter(function (id) { return !skip[id]; });
      if (!ids.length) return null;
      return usedCompressedBytes().then(function (used) {
        var running = Math.max(0, Number(used) || 0);
        var chain = Promise.resolve();
        ids.forEach(function (id) {
          chain = chain.then(function () {
            var known = byId[id];
            if (known && known.storagePath) return null;
            if (known && Number(known.compressedBytes) > DATASET_FILE_CAP) return null;
            return getDataset(id).then(function (dataset) {
              if (!dataset || dataset.demo || !dataset.bars || dataset.bars.length < 2) return null;
              return gzipDatasetBytes(dataset).then(function (gz) {
                if (!gz || gz.length > DATASET_FILE_CAP) return null;
                var decision = quotaDecision(running, gz.length);
                if (!decision.ok) return null;
                var path = datasetStoragePath(userId, dataset.id || id);
                if (!path) return null;
                return uploadGzip(path, gz).then(function () {
                  running += gz.length;
                  var next = metaFromDataset(dataset, (known && known.hash) || "", path, gz.length);
                  if (!next) return null;
                  byId[next.id] = next;
                  rememberDatasetMeta(next);
                  return next;
                });
              });
            }).catch(function () { return null; });
          });
        });
        return chain;
      });
    }).catch(function () { return null; });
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

  function utcDayText(ms) {
    var d = new Date(Number(ms));
    if (!isFinite(d.getTime())) return "";
    var month = d.getUTCMonth() + 1;
    var day = d.getUTCDate();
    return d.getUTCFullYear() + "-" + (month < 10 ? "0" : "") + month + "-" + (day < 10 ? "0" : "") + day;
  }

  function mergedDatasetFilename(symbol, start, end) {
    var sym = String(symbol || "").trim();
    if (!sym) return "";
    var a = utcDayText(start);
    var b = utcDayText(end);
    if (!a || !b) return "";
    if (a > b) {
      var swap = a;
      a = b;
      b = swap;
    }
    return (sym + " " + a + " to " + b + ".csv").slice(0, 180);
  }

  function barRange(bars, fallbackStart, fallbackEnd) {
    var start = null;
    var end = null;
    (bars || []).forEach(function (bar) {
      var t = Number(bar && bar.t);
      if (!isFinite(t)) return;
      if (start == null || t < start) start = t;
      if (end == null || t > end) end = t;
    });
    if (start == null && fallbackStart != null && fallbackStart !== "") {
      var from = Number(fallbackStart);
      if (isFinite(from)) start = from;
    }
    if (end == null && fallbackEnd != null && fallbackEnd !== "") {
      var to = Number(fallbackEnd);
      if (isFinite(to)) end = to;
    }
    return { start: start, end: end };
  }

  function stampDatabentoName(dataset) {
    if (!dataset || dataset.source !== "databento") return dataset;
    var span = barRange(dataset.bars, dataset.start, dataset.end);
    var named = mergedDatasetFilename(dataset.symbol || "", span.start, span.end);
    if (named) dataset.name = named;
    return dataset;
  }

  function metaFromDataset(dataset, hash, storagePath, compressedBytes) {
    var bars = dataset && dataset.bars ? dataset.bars : [];
    var span = barRange(bars, dataset && dataset.start, dataset && dataset.end);
    var start = span.start;
    var end = span.end;
    var filename = (dataset && dataset.name) || "Upload";
    if (dataset && dataset.source === "databento") {
      var named = mergedDatasetFilename(dataset.symbol || "", start, end);
      if (named) filename = named;
    }
    return normalizeDatasetMeta({
      id: dataset.id,
      filename: filename,
      symbol: dataset.symbol || "",
      barCount: bars.length,
      start: start,
      end: end,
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

  function coveringReuse(copy, options) {
    var incomingId = "incoming-new";
    return listDatasets().then(function (rows) {
      var localIds = {};
      (rows || []).forEach(function (row) {
        if (!row || row.demo || row.id === "demo-btcusdt") return;
        localIds[String(row.id)] = row;
      });
      var metas = [];
      datasetMetas().forEach(function (meta) {
        if (!localIds[meta.id]) return;
        var item = clone(meta);
        item.onDevice = true;
        item.local = true;
        if (!item.barMs && localIds[meta.id].barMs) item.barMs = localIds[meta.id].barMs;
        if (item.start == null && localIds[meta.id].start != null) item.start = localIds[meta.id].start;
        if (item.end == null && localIds[meta.id].end != null) item.end = localIds[meta.id].end;
        metas.push(item);
      });
      Object.keys(localIds).forEach(function (id) {
        if (metas.some(function (meta) { return meta.id === id; })) return;
        var row = localIds[id];
        metas.push({
          id: id,
          symbol: row.symbol || "",
          filename: row.name || "",
          barMs: row.barMs || null,
          start: row.start != null ? row.start : null,
          end: row.end != null ? row.end : null,
          barCount: row.count || 0,
          onDevice: true,
          local: true
        });
      });
      var incoming = metaFromDataset(copy, "", "", 0);
      if (!incoming) return null;
      incoming.id = incomingId;
      incoming.onDevice = true;
      incoming.local = true;
      var plan = planDatasetPrune(metas.concat([incoming]), []);
      var keeper = plan.remap[incomingId];
      if (!keeper) return null;
      var meta = findDatasetMeta(keeper);
      if (options && options.skipBars) {
        return {
          ok: true,
          reused: true,
          covered: true,
          dataset: {
            id: keeper,
            symbol: (meta && meta.symbol) || incoming.symbol || "",
            name: (meta && meta.filename) || "",
            barMs: (meta && meta.barMs) || copy.barMs || null,
            start: meta && meta.start != null ? meta.start : null,
            end: meta && meta.end != null ? meta.end : null,
            barCount: meta && meta.barCount ? meta.barCount : 0,
            bars: null,
            partial: true,
            metaOnly: true
          },
          meta: meta
        };
      }
      return ensureDataset(keeper).then(function (dataset) {
        return {
          ok: true,
          reused: true,
          covered: true,
          dataset: dataset || { id: keeper, symbol: incoming.symbol, bars: [] },
          meta: meta
        };
      });
    }).catch(function () { return null; });
  }

  function pruneRedundantDatasets() {
    return libraryDatasets().then(function (rows) {
      var book = readSessions();
      var plan = planDatasetPrune(rows || [], (book && book.sessions) || []);
      if (!plan.drop.length) return plan;
      var dropIds = {};
      plan.drop.forEach(function (item) { dropIds[item.id] = true; });
      book.sessions = plan.sessions;
      book.datasets = (book.datasets || []).filter(function (item) {
        return item && !dropIds[String(item.id)];
      });
      writeSessions(book);
      var chain = Promise.resolve();
      plan.drop.forEach(function (item) {
        chain = chain.then(function () {
          return removeStoredDataset(item.id).catch(function () { return null; });
        });
      });
      return chain.then(function () { return plan; });
    });
  }

  function publishDataset(dataset, fileBytes, options) {
    var opt = options || {};
    var copy = stampDatabentoName({
      id: dataset && dataset.id ? String(dataset.id) : "",
      name: dataset && dataset.name ? String(dataset.name) : "Upload",
      symbol: dataset && dataset.symbol ? String(dataset.symbol) : "",
      source: dataset && dataset.source ? String(dataset.source) : "",
      barMs: dataset && dataset.barMs ? dataset.barMs : null,
      demo: false,
      savedAt: (dataset && dataset.savedAt) || new Date().toISOString(),
      bars: (dataset && dataset.bars) || [],
      start: dataset && dataset.start != null ? dataset.start : null,
      end: dataset && dataset.end != null ? dataset.end : null
    });
    return coveringReuse(copy).then(function (covered) {
      if (covered) return covered;
      return publishPrepared(copy, fileBytes, opt);
    });
  }

  function publishPrepared(copy, fileBytes, opt) {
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
    return gzipDatasetBytes(copy).then(function (gz) {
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

  function completeCloudSync(dataset, gz, hash) {
    if (!dataset || !gz) return Promise.resolve(null);
    var existing = hash ? findDatasetByHash(hash) : null;
    if (existing && existing.id === String(dataset.id) && existing.storagePath) return Promise.resolve(existing);
    if (!userId || !cloudClient || !cloudClient.storage) {
      var guest = metaFromDataset(dataset, hash || "", "", gz.length);
      if (guest && hash) rememberDatasetMeta(guest);
      return Promise.resolve(guest);
    }
    return usedCompressedBytes().then(function (used) {
      var decision = quotaDecision(used, gz.length);
      if (!decision.ok) {
        var blocked = metaFromDataset(dataset, hash || "", "", gz.length);
        if (blocked) rememberDatasetMeta(blocked);
        return { quota: true, meta: blocked, used: decision.used, next: gz.length, limit: decision.limit };
      }
      var path = datasetStoragePath(userId, dataset.id);
      if (!path) return null;
      return uploadGzip(path, gz).then(function () {
        var meta = metaFromDataset(dataset, hash || "", path, gz.length);
        if (meta) rememberDatasetMeta(meta);
        return meta;
      }).catch(function () {
        var failed = metaFromDataset(dataset, hash || "", "", gz.length);
        if (failed) rememberDatasetMeta(failed);
        return failed;
      });
    });
  }

  function syncPacked(meta, packed, symbol, mapping, fileBytes) {
    var payload = datasetPayloadBytesFromPacked(meta, packed);
    var material = fileBytes ? fileBytes : tuplesJsonBytes(packed);
    var hash = sha256Bytes(hashMaterial(material, symbol || "", mapping || null));
    return gzipBytes(payload).then(function (gz) {
      return { gz: gz, hash: hash };
    });
  }

  function backgroundSync(dataset, fileBytes, mapping, workerScript) {
    var bars = dataset && dataset.bars ? dataset.bars : [];
    var packed = packBars(bars);
    var meta = {
      id: dataset.id,
      name: dataset.name || "Upload",
      symbol: dataset.symbol || "",
      source: dataset.source || "",
      barMs: dataset.barMs || null
    };
    var finish = function (result) {
      if (!result || !result.gz) return null;
      return completeCloudSync(dataset, result.gz, result.hash || "");
    };
    if (typeof Worker === "function") {
      return new Promise(function (resolve) {
        var worker = null;
        var host = hostGlobal();
        var jobs = host && host.TscDataJobs;
        var workerUrl = workerScript || (jobs && jobs.workerScript ? jobs.workerScript() : "data-worker.js?v=2");
        try { worker = new Worker(workerUrl); }
        catch (err) { worker = null; }
        if (!worker) {
          syncPacked(meta, packed, meta.symbol, mapping, fileBytes).then(finish).then(resolve, function () { resolve(null); });
          return;
        }
        var settled = false;
        function done(value) {
          if (settled) return;
          settled = true;
          try { worker.terminate(); } catch (ignore) { /* already closed */ }
          resolve(value || null);
        }
        worker.onmessage = function (event) {
          var msg = event.data || {};
          if (!msg.ok) { done(null); return; }
          Promise.resolve(finish(msg.result)).then(done, function () { done(null); });
        };
        worker.onerror = function () { done(null); };
        try {
          worker.postMessage({
            id: "sync-" + meta.id,
            op: "prepareDatasetSync",
            meta: meta,
            packed: packed,
            symbol: meta.symbol,
            mapping: mapping || null,
            fileBytes: fileBytes || null
          });
        } catch (err2) {
          try { worker.terminate(); } catch (ignore2) { /* ignore */ }
          syncPacked(meta, packed, meta.symbol, mapping, fileBytes).then(finish).then(resolve, function () { resolve(null); });
        }
      });
    }
    return syncPacked(meta, packed, meta.symbol, mapping, fileBytes).then(finish);
  }

  function publishLocal(dataset, fileBytes, options) {
    var opt = options || {};
    var copy = stampDatabentoName({
      id: dataset && dataset.id ? String(dataset.id) : "",
      name: dataset && dataset.name ? String(dataset.name) : "Upload",
      symbol: dataset && dataset.symbol ? String(dataset.symbol) : "",
      source: dataset && dataset.source ? String(dataset.source) : "",
      barMs: dataset && dataset.barMs ? dataset.barMs : null,
      demo: false,
      savedAt: (dataset && dataset.savedAt) || new Date().toISOString(),
      bars: (dataset && dataset.bars) || [],
      start: dataset && dataset.start != null ? dataset.start : null,
      end: dataset && dataset.end != null ? dataset.end : null
    });
    return coveringReuse(copy, { skipBars: true }).then(function (covered) {
      if (covered && covered.reused) {
        covered.sync = Promise.resolve(null);
        return covered;
      }
      return putDataset(copy).then(function () {
        var meta = metaFromDataset(copy, "", "", 0);
        if (meta) rememberDatasetMeta(meta);
        var sync = Promise.resolve().then(function () {
          return backgroundSync(copy, fileBytes, opt.mapping, opt.workerScript);
        }).then(function () {
          return pruneRedundantDatasets();
        }).catch(function () { return null; });
        return { ok: true, local: true, dataset: copy, meta: meta, sync: sync };
      });
    });
  }

  function removeStoredDataset(id) {
    var key = String(id || "");
    if (!key) return Promise.resolve(false);
    var paths = collectDatasetPaths(key);
    var remote = Promise.resolve();
    if (paths.length && userId && cloudClient && cloudClient.storage) {
      remote = Promise.resolve(cloudClient.storage.from(DATASET_BUCKET).remove(paths)).then(function (res) {
        if (res && res.error && !isStorageMissing(res.error)) throw res.error;
      }).catch(function (err) {
        if (isStorageMissing(err)) return null;
        throw err;
      });
    }
    return remote.then(function () {
      return deleteDataset(key).catch(function () { return null; });
    }).then(function () {
      forgetDatasetMeta(key);
      return true;
    });
  }

  /* local: bars are in this device's IndexedDB.
     cloud: a storage path can be downloaded.
     other: catalog-only, saved on another device and never uploaded. */
  function datasetAvailability(row) {
    var local = !!(row && row.onDevice);
    var cloud = !!(row && String(row.storagePath || "").trim());
    if (cloud) return "cloud";
    if (local) return "local";
    return "other";
  }

  function datasetAvailabilityLabel(row) {
    var place = datasetAvailability(row);
    if (place === "cloud") return "Cloud synced";
    if (place === "local") return "Available";
    return "On another device";
  }

  function datasetCanReuse(row) {
    var place = datasetAvailability(row);
    return place === "local" || place === "cloud";
  }

  var DATASET_OTHER_DEVICE = "This file is only saved on the device where it was downloaded. Open Backtest there while signed in to sync it to the cloud.";

  function libraryDatasets() {
    var metas = datasetMetas();
    var byId = {};
    metas.forEach(function (row) {
      var copy = clone(row);
      copy.onDevice = false;
      byId[row.id] = copy;
    });
    return listDatasets().then(function (rows) {
      (rows || []).forEach(function (row) {
        if (!row || row.demo || row.id === "demo-btcusdt") return;
        if (!byId[row.id]) {
          byId[row.id] = {
            id: row.id,
            filename: row.name || "Upload",
            symbol: row.symbol || "",
            barCount: row.count || 0,
            start: row.start != null ? row.start : null,
            end: row.end != null ? row.end : null,
            compressedBytes: 0,
            storagePath: "",
            hash: "",
            source: row.source || "",
            barMs: row.barMs || null,
            demo: false,
            savedAt: row.savedAt || "",
            onDevice: true
          };
        } else {
          byId[row.id].onDevice = true;
          if (!byId[row.id].barCount && row.count) byId[row.id].barCount = row.count;
          if (byId[row.id].start == null && row.start != null) byId[row.id].start = row.start;
          if (byId[row.id].end == null && row.end != null) byId[row.id].end = row.end;
          if (!byId[row.id].barMs && row.barMs) byId[row.id].barMs = row.barMs;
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
    DATASET_FILE_CAP: DATASET_FILE_CAP,
    putDataset: putDataset,
    getDataset: getDataset,
    listDatasets: listDatasets,
    deleteDataset: deleteDataset,
    readSessions: readSessions,
    writeSessions: writeSessions,
    listSessions: listSessions,
    sessionMeta: sessionMeta,
    loadSession: loadSession,
    removeSessions: removeSessions,
    applySessionDeletes: applySessionDeletes,
    isSessionTombstoned: isSessionTombstoned,
    readTombstones: readTombstones,
    normalizeDeletedSessions: normalizeDeletedSessions,
    mergeDeletedSessionMaps: mergeDeletedSessionMaps,
    pullCloud: pullCloud,
    sessionIndexSelect: function () { return SESSION_INDEX_JSON; },
    whenReady: whenReady,
    isSignedIn: function () { return !!userId; },
    onChange: onChange,
    rowIdForSession: rowIdForSession,
    sessionFromCloudRow: sessionFromCloudRow,
    mergeSessionBooks: mergeSessionBooks,
    mergeSessionPair: mergeSessionPair,
    cloudNeedsFetch: cloudNeedsFetch,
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
    datasetsToBackfill: datasetsToBackfill,
    planDatasetPrune: planDatasetPrune,
    pruneRedundantDatasets: pruneRedundantDatasets,
    normalizeRoot: normalizeRoot,
    datasetPayloadBytes: datasetPayloadBytes,
    cloudRowsForBook: cloudRowsForBook,
    datasetStoragePath: datasetStoragePath,
    normalizeDatasetList: normalizeDatasetList,
    mergeDatasetCatalogs: mergeDatasetCatalogs,
    syncDatasetCatalog: syncDatasetCatalog,
    bindCloud: bindCloud,
    splitCloudRows: splitCloudRows,
    readDatabentoApiKey: readStoredDbKey,
    saveDatabentoApiKey: saveDatabentoApiKey,
    clearDatabentoApiKey: clearDatabentoApiKey,
    publishDataset: publishDataset,
    publishLocal: publishLocal,
    ensureDataset: ensureDataset,
    loadDatasetRange: loadDatasetRange,
    ensureDatasetSlice: ensureDatasetSlice,
    ensureDatasetCursor: ensureDatasetCursor,
    readDatasetMeta: readDatasetMeta,
    rangeIsCached: rangeIsCached,
    metaForPick: metaForPick,
    packBars: packBars,
    unpackBars: unpackBars,
    migrateLegacyDataset: migrateLegacyDataset,
    sliceSpec: sliceSpec,
    chunksForIndexRange: chunksForIndexRange,
    chunkIndexesForRange: chunkIndexesForRange,
    stageChunkedDataset: stageChunkedDataset,
    stageLegacyDataset: stageLegacyDataset,
    clearChunkCache: clearChunkCache,
    chunkCacheStats: chunkCacheStats,
    datasetPayloadBytesFromPacked: datasetPayloadBytesFromPacked,
    tuplesJsonBytes: tuplesJsonBytes,
    CHUNK_BARS: CHUNK_BARS,
    CHUNK_CACHE_MAX: CHUNK_CACHE_MAX,
    removeStoredDataset: removeStoredDataset,
    libraryDatasets: libraryDatasets,
    findDatasetMeta: findDatasetMeta,
    findDatasetByHash: findDatasetByHash,
    datasetMetas: datasetMetas,
    datasetAvailability: datasetAvailability,
    datasetAvailabilityLabel: datasetAvailabilityLabel,
    datasetCanReuse: datasetCanReuse,
    DATASET_OTHER_DEVICE: DATASET_OTHER_DEVICE,
    publishPlan: publishPlan
  };
});
