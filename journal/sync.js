/* Optional cloud sync for the trading journal.
   localStorage stays the cache. This file is pure: it merges, it does
   not open a network connection. sync-ui.js does that when
   assets/supabase-config.js has a URL and an anon key.

   Trades and notes merge by id. The newer updatedAt wins. The same
   timestamp keeps the copy whose canonical JSON sorts higher, so two
   devices agree. A tombstone wins when its deletedAt is at least the
   record's updatedAt. Nothing is removed unless a tombstone says so,
   or two daily notes share a date (the journal keeps one note per day
   and tombstones the older one). */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscJournalSync = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var journalApi = loadJournal();

  function loadJournal() {
    if (typeof require === "function") {
      try { return require("./journal.js"); }
      catch (err) { /* browser bundle has no require of a missing file */ }
    }
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return (scope && scope.TscJournal) || {};
  }

  var SETTINGS_KEY = "tsc-journal-settings-v1";
  var HOLD_KEY = "tsc-journal-sync-hold-v1";
  var SETTINGS_ID = "default";
  var PAGE_SIZE = 1000;
  var DEBOUNCE_MS = 800;
  var TABLES = { trade: "trades", note: "daily_notes", settings: "user_settings" };
  var STATUS = {
    synced: "Synced · just now",
    offline: "Offline — will sync",
    error: "Sync error"
  };
  var SUPABASE_UMD_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js";
  var SUPABASE_UMD_SRI = "sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV";

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function canonicalTimestamp(value) {
    var text = value instanceof Date ? value.toISOString() : typeof value === "string" ? value.trim() : "";
    if (!text) return null;
    if (!(value instanceof Date) && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(text)) {
      return null;
    }
    var ms = Date.parse(text);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString();
  }

  function decodeJwtPayload(key) {
    var parts = String(key || "").split(".");
    if (parts.length < 2) return null;
    try {
      var body = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      while (body.length % 4) body += "=";
      if (typeof atob !== "function") return null;
      var json = atob(body);
      return JSON.parse(json);
    } catch (err) {
      return null;
    }
  }

  function resolveConfig(config) {
    var source = config || {};
    var url = String(source.SUPABASE_URL || source.url || "").trim().replace(/\/+$/, "");
    var anonKey = String(source.SUPABASE_ANON_KEY || source.anonKey || "").trim();
    if (!url || !anonKey) return { enabled: false, reason: "empty", url: "", anonKey: "" };
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
      return { enabled: false, reason: "empty", url: "", anonKey: "" };
    }
    if (anonKey.length < 20) return { enabled: false, reason: "empty", url: "", anonKey: "" };
    var claims = decodeJwtPayload(anonKey);
    if (claims && claims.role === "service_role") {
      return { enabled: false, reason: "service-role", url: "", anonKey: "" };
    }
    return { enabled: true, reason: "", url: url, anonKey: anonKey };
  }

  function clientOptions() {
    return {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce"
      }
    };
  }

  function journalRedirectUrl(locationLike) {
    var loc = locationLike || {};
    var origin = String(loc.origin || "");
    var path = String(loc.pathname || "/");
    if (!/^https?:\/\//i.test(origin)) return "";
    return origin + path;
  }

  function discordSignInOptions(redirectTo) {
    return {
      provider: "discord",
      options: { redirectTo: redirectTo }
    };
  }

  function discordProfile(user) {
    var meta = user && user.user_metadata && typeof user.user_metadata === "object" ? user.user_metadata : {};
    var claims = meta.custom_claims && typeof meta.custom_claims === "object" ? meta.custom_claims : {};
    var name = String(claims.global_name || meta.full_name || meta.name || meta.preferred_username || meta.user_name || "Discord account");
    name = name.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
    if (!name) name = "Discord account";
    if (name.length > 80) name = name.slice(0, 80).trim();
    var avatar = String(meta.avatar_url || "");
    if (!/^https:\/\//i.test(avatar) && !/^data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]/i.test(avatar)) avatar = "";
    return { name: name, avatar: avatar };
  }

  function emptySettings() {
    return { customChips: {}, mappingPresets: {}, startingBalance: null, updatedAt: null };
  }

  function cleanChips(value) {
    var out = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    Object.keys(value).slice(0, 20).forEach(function (key) {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(key)) return;
      var list = Array.isArray(value[key]) ? value[key] : [];
      var seen = {};
      out[key] = [];
      list.forEach(function (item) {
        var text = String(item == null ? "" : item).trim();
        if (!text || text.length > 40 || seen[text.toLowerCase()] || out[key].length >= 20) return;
        seen[text.toLowerCase()] = true;
        out[key].push(text);
      });
    });
    return out;
  }

  function cleanPresets(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    var out = {};
    Object.keys(value).slice(0, 30).forEach(function (signature) {
      if (!signature || signature.length > 200) return;
      var map = value[signature];
      if (!map || typeof map !== "object" || Array.isArray(map)) return;
      var clean = {};
      Object.keys(map).slice(0, 20).forEach(function (field) {
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(field)) return;
        if (typeof map[field] !== "string" || map[field].length > 80) return;
        clean[field] = map[field];
      });
      out[signature] = clean;
    });
    return out;
  }

  function cleanBalance(value) {
    if (value == null || value === "") return null;
    var number = typeof value === "number" ? value : Number(String(value).trim());
    if (!Number.isFinite(number) || number < -1000000000 || number > 1000000000) return null;
    return Math.round(number * 100) / 100;
  }

  function normalizeSettings(raw) {
    var source = raw && typeof raw === "object" ? raw : {};
    return {
      customChips: cleanChips(source.customChips),
      mappingPresets: cleanPresets(source.mappingPresets),
      startingBalance: cleanBalance(source.startingBalance),
      updatedAt: canonicalTimestamp(source.updatedAt)
    };
  }

  function settingsFromStorage(csvMap, settingsRaw) {
    var stored = normalizeSettings(settingsRaw);
    var presets = cleanPresets(csvMap);
    if (Object.keys(presets).length) {
      stored.mappingPresets = cleanPresets(Object.assign({}, stored.mappingPresets, presets));
    }
    return stored;
  }

  function unionChips(left, right) {
    var out = cleanChips(left);
    var more = cleanChips(right);
    Object.keys(more).forEach(function (key) {
      var seen = {};
      (out[key] || []).forEach(function (item) { seen[item.toLowerCase()] = true; });
      out[key] = (out[key] || []).slice();
      more[key].forEach(function (item) {
        if (seen[item.toLowerCase()] || out[key].length >= 20) return;
        seen[item.toLowerCase()] = true;
        out[key].push(item);
      });
    });
    return out;
  }

  function unionPresets(left, right) {
    return cleanPresets(Object.assign({}, left || {}, right || {}));
  }

  function settingsSignature(settings) {
    var clean = normalizeSettings(settings);
    return JSON.stringify({
      customChips: clean.customChips,
      mappingPresets: clean.mappingPresets,
      startingBalance: clean.startingBalance
    });
  }

  function mergeSettings(local, cloud, nowIso) {
    var left = normalizeSettings(local);
    var right = normalizeSettings(cloud);
    var winner;
    if (left.updatedAt && right.updatedAt && left.updatedAt !== right.updatedAt) {
      winner = left.updatedAt > right.updatedAt ? left : right;
    } else {
      winner = {
        customChips: unionChips(right.customChips, left.customChips),
        mappingPresets: unionPresets(right.mappingPresets, left.mappingPresets),
        startingBalance: left.startingBalance != null ? left.startingBalance : right.startingBalance,
        updatedAt: left.updatedAt || right.updatedAt
      };
    }
    winner = normalizeSettings(winner);
    var changed = settingsSignature(winner) !== settingsSignature(right);
    if (changed && !winner.updatedAt) winner.updatedAt = canonicalTimestamp(nowIso);
    return { settings: winner, changed: changed };
  }

  function tieKey(record) {
    return JSON.stringify(record);
  }

  function preferRecord(left, right) {
    var leftAt = canonicalTimestamp(left && left.updatedAt) || "";
    var rightAt = canonicalTimestamp(right && right.updatedAt) || "";
    if (leftAt !== rightAt) return leftAt > rightAt ? left : right;
    return tieKey(left) >= tieKey(right) ? left : right;
  }

  function prepareRecord(raw, kind) {
    if (!raw || typeof raw !== "object") return { ok: false };
    var copy = clone(raw);
    var updatedAt = canonicalTimestamp(copy.updatedAt);
    var createdAt = canonicalTimestamp(copy.createdAt) || updatedAt;
    if (!updatedAt || !createdAt) return { ok: false };
    copy.updatedAt = updatedAt;
    copy.createdAt = createdAt;
    var norm = kind === "note" ? journalApi.normalizeNote(copy) : journalApi.normalizeTrade(copy);
    if (!norm || !norm.ok) return { ok: false, id: copy.id || "" };
    var record = norm.trade || norm.note;
    record.updatedAt = updatedAt;
    record.createdAt = createdAt;
    return { ok: true, record: record };
  }

  function indexById(list) {
    var map = {};
    (list || []).forEach(function (item) {
      if (item && item.id) map[item.id] = item;
    });
    return map;
  }

  function mergeJournal(localJournal, cloudRows, localSettings, cloudSettings, nowIso) {
    var local = localJournal && localJournal.trades ? localJournal : journalApi.emptyJournal();
    var skipped = [];
    var trades = {};
    var notes = {};
    var tombstones = {};

    function addTombstone(type, id, deletedAt) {
      var stamp = canonicalTimestamp(deletedAt);
      if (!stamp || !id) return;
      var key = type + ":" + id;
      if (!tombstones[key] || stamp > tombstones[key].deletedAt) {
        tombstones[key] = { id: id, type: type, deletedAt: stamp };
      }
    }

    function addRecord(kind, raw) {
      var prepared = prepareRecord(raw, kind);
      if (!prepared.ok) {
        if (prepared.id) skipped.push({ kind: kind, id: String(prepared.id) });
        return;
      }
      var bucket = kind === "note" ? notes : trades;
      var current = bucket[prepared.record.id];
      bucket[prepared.record.id] = current ? preferRecord(current, prepared.record) : prepared.record;
    }

    (local.trades || []).forEach(function (trade) { addRecord("trade", trade); });
    (local.notes || []).forEach(function (note) { addRecord("note", note); });
    (local.tombstones || []).forEach(function (tomb) {
      if (tomb && (tomb.type === "trade" || tomb.type === "note")) addTombstone(tomb.type, tomb.id, tomb.deletedAt);
    });

    (cloudRows || []).forEach(function (row) {
      if (!row || (row.kind !== "trade" && row.kind !== "note") || !row.id) {
        skipped.push({ kind: row && row.kind || "", id: row && row.id ? String(row.id) : "" });
        return;
      }
      var columnAt = canonicalTimestamp(row.updatedAt);
      var payloadAt = canonicalTimestamp(row.payload && row.payload.updatedAt);
      if (row.deleted) {
        if (!columnAt) skipped.push({ kind: row.kind, id: String(row.id) });
        else addTombstone(row.kind, row.id, columnAt);
        return;
      }
      var payload = row.payload && typeof row.payload === "object" ? clone(row.payload) : null;
      if (!payload) {
        skipped.push({ kind: row.kind, id: String(row.id) });
        return;
      }
      payload.id = row.id;
      var stamp = columnAt && payloadAt ? (columnAt > payloadAt ? columnAt : payloadAt) : (columnAt || payloadAt);
      if (stamp) payload.updatedAt = stamp;
      addRecord(row.kind, payload);
    });

    var tradeList = Object.keys(trades).map(function (id) { return trades[id]; });
    var noteList = Object.keys(notes).map(function (id) { return notes[id]; });
    noteList.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
      var ak = tieKey(a);
      var bk = tieKey(b);
      if (ak === bk) return 0;
      return ak < bk ? 1 : -1;
    });
    var tombList = Object.keys(tombstones).map(function (key) { return tombstones[key]; });
    var backupAt = canonicalTimestamp(local.backup && local.backup.lastBackupAt);
    var combined = {
      schemaVersion: journalApi.SCHEMA_VERSION,
      trades: tradeList,
      notes: noteList,
      tombstones: tombList,
      backup: { lastBackupAt: backupAt }
    };
    var merged = journalApi.applyImport(journalApi.emptyJournal(), combined, "replace");
    merged.backup = { lastBackupAt: backupAt };
    var checked = journalApi.validateImport(merged);
    if (!checked.ok) {
      return {
        ok: false,
        journal: clone(local),
        settings: normalizeSettings(localSettings),
        changes: [],
        settingsChange: null,
        skipped: skipped,
        errors: checked.errors
      };
    }
    var settingsMerge = mergeSettings(localSettings, cloudSettings, nowIso);
    var changes = changesSince(checked.journal, cloudRows);
    return {
      ok: true,
      journal: checked.journal,
      settings: settingsMerge.settings,
      changes: changes,
      settingsChange: settingsMerge.changed ? settingsMerge.settings : null,
      skipped: skipped,
      errors: []
    };
  }

  function cloudIndex(rows) {
    var map = {};
    (rows || []).forEach(function (row) {
      if (!row || !row.id || (row.kind !== "trade" && row.kind !== "note")) return;
      map[row.kind + ":" + row.id] = row;
    });
    return map;
  }

  function payloadDiffers(row, record) {
    if (!row || row.deleted || !row.payload) return true;
    var prepared = prepareRecord(Object.assign({}, row.payload, { id: row.id, updatedAt: canonicalTimestamp(row.updatedAt) || record.updatedAt }), row.kind);
    if (!prepared.ok) return true;
    return tieKey(prepared.record) !== tieKey(record);
  }

  function changesSince(journal, cloudRows) {
    var cloud = cloudIndex(cloudRows);
    var changes = [];
    function consider(kind, record) {
      var row = cloud[kind + ":" + record.id];
      var localAt = canonicalTimestamp(record.updatedAt);
      if (row && row.deleted) {
        var deletedAt = canonicalTimestamp(row.updatedAt);
        if (!deletedAt || deletedAt >= localAt) return;
      }
      var cloudAt = row && !row.deleted ? canonicalTimestamp(row.updatedAt) : null;
      if (!row || row.deleted || !cloudAt || cloudAt < localAt || (cloudAt === localAt && payloadDiffers(row, record))) {
        changes.push({
          kind: kind,
          id: record.id,
          payload: clone(record),
          updatedAt: localAt,
          deleted: false
        });
      }
    }
    (journal.trades || []).forEach(function (trade) { consider("trade", trade); });
    (journal.notes || []).forEach(function (note) { consider("note", note); });
    (journal.tombstones || []).forEach(function (tomb) {
      var row = cloud[tomb.type + ":" + tomb.id];
      var stamp = canonicalTimestamp(tomb.deletedAt);
      var cloudAt = row ? canonicalTimestamp(row.updatedAt) : null;
      if (!row || !row.deleted || !cloudAt || cloudAt < stamp) {
        changes.push({
          kind: tomb.type,
          id: tomb.id,
          payload: {},
          updatedAt: stamp,
          deleted: true
        });
      }
    });
    return changes;
  }

  function withoutHeld(changes, hold) {
    var blocks = hold && typeof hold === "object" ? hold : {};
    return (changes || []).filter(function (change) {
      var held = blocks[change.kind + ":" + change.id];
      if (!held) return true;
      var heldAt = canonicalTimestamp(held);
      var nextAt = canonicalTimestamp(change.updatedAt);
      return !!(heldAt && nextAt && nextAt > heldAt);
    });
  }

  function holdFromJournal(journal, settings) {
    var hold = {};
    var source = journal && journal.trades ? journal : { trades: [], notes: [], tombstones: [] };
    (source.trades || []).forEach(function (trade) { hold["trade:" + trade.id] = trade.updatedAt; });
    (source.notes || []).forEach(function (note) { hold["note:" + note.id] = note.updatedAt; });
    (source.tombstones || []).forEach(function (tomb) { hold[tomb.type + ":" + tomb.id] = tomb.deletedAt; });
    if (settings && settings.updatedAt) hold["settings:" + SETTINGS_ID] = settings.updatedAt;
    return hold;
  }

  function holdAllowsSettings(hold, settings) {
    if (!settings || !settings.updatedAt) return false;
    if (!hold) return true;
    var held = hold["settings:" + SETTINGS_ID];
    if (!held) return true;
    var heldAt = canonicalTimestamp(held);
    var nextAt = canonicalTimestamp(settings.updatedAt);
    return !!(heldAt && nextAt && nextAt > heldAt);
  }

  function rowsFromRemote(table, data) {
    var kind = table === TABLES.note ? "note" : "trade";
    return (data || []).map(function (row) {
      return {
        kind: kind,
        id: row.id,
        payload: row.payload,
        updatedAt: row.updated_at,
        deleted: row.deleted === true
      };
    });
  }

  function settingsFromRemote(data) {
    var rows = data || [];
    var best = null;
    rows.forEach(function (row) {
      if (!row || row.deleted || String(row.id || "").indexOf("bt-layout-") === 0) return;
      var stamp = canonicalTimestamp(row.updated_at);
      var payload = row.payload && typeof row.payload === "object" ? clone(row.payload) : {};
      payload.updatedAt = stamp;
      if (!best || (stamp && (!best.updatedAt || stamp > best.updatedAt))) best = payload;
    });
    return normalizeSettings(best);
  }

  function toDbRow(userId, change) {
    return {
      user_id: userId,
      id: change.id,
      payload: change.deleted ? {} : change.payload,
      updated_at: change.updatedAt,
      deleted: change.deleted === true
    };
  }

  function settingsRow(userId, settings) {
    var clean = normalizeSettings(settings);
    return {
      user_id: userId,
      id: SETTINGS_ID,
      payload: {
        customChips: clean.customChips,
        mappingPresets: clean.mappingPresets,
        startingBalance: clean.startingBalance
      },
      updated_at: clean.updatedAt,
      deleted: false
    };
  }

  function errorText(error) {
    if (!error) return "";
    if (typeof error === "string") return error;
    var parts = [error.message, error.details, error.hint, error.code, error.name];
    return parts.filter(Boolean).join(" ");
  }

  function errorStatus(error) {
    if (!error || typeof error !== "object") return 0;
    var status = Number(error.status || error.statusCode || 0);
    return Number.isFinite(status) ? status : 0;
  }

  function friendlyAuthError(error) {
    var text = errorText(error);
    if (/provider is not enabled|provider disabled|unsupported provider/i.test(text)) {
      return "Discord sign-in isn't turned on yet";
    }
    return "";
  }

  function classifySyncFailure(error, online) {
    var text = errorText(error);
    var status = errorStatus(error);
    if (online === false) {
      return {
        status: STATUS.offline,
        notice: "You are offline. The journal stays in this browser and will sync when you reconnect."
      };
    }
    if (/service.role/i.test(text)) {
      return {
        status: STATUS.error,
        notice: "Sync is turned off because this page is configured with a service-role key. Remove it and use the anon key. The journal stays in this browser."
      };
    }
    if (/paused|project is inactive|service is currently unavailable/i.test(text) || status === 540) {
      return {
        status: STATUS.offline,
        notice: "Cloud sync is paused right now. Your journal is still saved in this browser and will sync when the project is back."
      };
    }
    if (/failed to fetch|networkerror|network error|load failed|timeout|failed to fetch supabase/i.test(text) || status === 0 || status === 502 || status === 503 || status === 504 || status === 521 || status === 522) {
      return {
        status: STATUS.offline,
        notice: "Cloud sync could not be reached. Your journal is still saved in this browser and will sync when the connection is back."
      };
    }
    return {
      status: STATUS.error,
      notice: "Sync hit a problem. Your journal is still saved in this browser."
    };
  }

  function throwIfError(result, fallback) {
    if (!result) throw { message: fallback || "Sync could not reach the cloud.", status: 0 };
    if (result.error) {
      var error = result.error;
      if (typeof error === "string") error = { message: error, status: result.status || 0 };
      if (result.status && !error.status) error.status = result.status;
      throw error;
    }
    return result.data || [];
  }

  function pullTable(client, table, pageSize) {
    var size = pageSize || PAGE_SIZE;
    var rows = [];
    function next(from) {
      return Promise.resolve(client.from(table).select("id,payload,updated_at,deleted").range(from, from + size - 1)).then(function (result) {
        var page = throwIfError(result, "Could not read " + table + ".");
        rows = rows.concat(page);
        if (page.length < size) return rows;
        return next(from + size);
      });
    }
    return next(0);
  }

  function pullAll(client, pageSize) {
    return pullTable(client, TABLES.trade, pageSize).then(function (trades) {
      return pullTable(client, TABLES.note, pageSize).then(function (notes) {
        return pullTable(client, TABLES.settings, pageSize).then(function (settingsRows) {
          return {
            rows: rowsFromRemote(TABLES.trade, trades).concat(rowsFromRemote(TABLES.note, notes)),
            settings: settingsFromRemote(settingsRows)
          };
        });
      });
    });
  }

  function chunk(list, size) {
    var out = [];
    for (var i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  function pushChanges(client, userId, changes, settings, pageSize) {
    var size = pageSize || 200;
    var groups = { trade: [], note: [] };
    (changes || []).forEach(function (change) {
      if (change.kind !== "trade" && change.kind !== "note") return;
      groups[change.kind].push(toDbRow(userId, change));
    });
    function writeGroup(kind) {
      var table = TABLES[kind];
      var batches = chunk(groups[kind], size);
      var chain = Promise.resolve();
      batches.forEach(function (batch) {
        chain = chain.then(function () {
          return Promise.resolve(client.from(table).upsert(batch, { onConflict: "user_id,id" })).then(function (result) {
            throwIfError(result, "Could not save " + table + ".");
          });
        });
      });
      return chain;
    }
    return writeGroup("trade").then(function () { return writeGroup("note"); }).then(function () {
      if (!settings || !settings.updatedAt) return null;
      return Promise.resolve(client.from(TABLES.settings).upsert([settingsRow(userId, settings)], { onConflict: "user_id,id" })).then(function (result) {
        throwIfError(result, "Could not save settings.");
      });
    });
  }

  function deleteCloud(client, userId) {
    function remove(table) {
      var query = client.from(table).delete().eq("user_id", userId);
      if (table === TABLES.settings) query = query.eq("id", SETTINGS_ID);
      return Promise.resolve(query).then(function (result) {
        throwIfError(result, "Could not delete " + table + ".");
      });
    }
    return remove(TABLES.trade).then(function () {
      return remove(TABLES.note);
    }).then(function () {
      return remove(TABLES.settings);
    });
  }

  function touchSettings(settings, mappingPresets, nowIso) {
    var next = normalizeSettings(settings);
    next.mappingPresets = cleanPresets(mappingPresets);
    next.updatedAt = canonicalTimestamp(nowIso);
    return next;
  }

  return {
    SETTINGS_KEY: SETTINGS_KEY,
    HOLD_KEY: HOLD_KEY,
    SETTINGS_ID: SETTINGS_ID,
    PAGE_SIZE: PAGE_SIZE,
    DEBOUNCE_MS: DEBOUNCE_MS,
    TABLES: TABLES,
    STATUS: STATUS,
    SUPABASE_UMD_URL: SUPABASE_UMD_URL,
    SUPABASE_UMD_SRI: SUPABASE_UMD_SRI,
    canonicalTimestamp: canonicalTimestamp,
    resolveConfig: resolveConfig,
    clientOptions: clientOptions,
    journalRedirectUrl: journalRedirectUrl,
    discordSignInOptions: discordSignInOptions,
    discordProfile: discordProfile,
    emptySettings: emptySettings,
    normalizeSettings: normalizeSettings,
    settingsFromStorage: settingsFromStorage,
    mergeSettings: mergeSettings,
    mergeJournal: mergeJournal,
    changesSince: changesSince,
    withoutHeld: withoutHeld,
    holdFromJournal: holdFromJournal,
    holdAllowsSettings: holdAllowsSettings,
    friendlyAuthError: friendlyAuthError,
    classifySyncFailure: classifySyncFailure,
    pullAll: pullAll,
    pushChanges: pushChanges,
    deleteCloud: deleteCloud,
    touchSettings: touchSettings,
    settingsRow: settingsRow
  };
});
