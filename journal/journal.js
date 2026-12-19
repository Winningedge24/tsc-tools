/* TSC trading journal, file schema v1, guided entry v2.
   Stored in localStorage under tsc-journal-v1. That copy is the cache.
   Optional Discord sign-in (see sync.js) syncs it when the public
   Supabase config is filled in. An empty config leaves this file local-only.

   schemaVersion stays 1 so a v1 backup still imports. A higher
   schemaVersion is a newer journal and is rejected. Guided fields are
   optional. migrateTrade / migrateNote fill the blanks and set
   entryVersion to 2 (see guide.js). Old files do not break.

   A later Supabase sync can upsert trades and notes by id, using updatedAt
   as the version and tombstones as deletions. Ids stay stable across exports.

   Journal: { schemaVersion, trades, notes, tombstones, backup }
   Trade:    id, createdAt, updatedAt, tradedAt, symbol, side, size,
             entry, exit, stop, target, pnl, pnlMode, pointValue,
             setup, tags, followedRules, emotions, mistakes, notes,
             chartUrl, sample,
             result, session, confluences, planAdherence, brokenRules,
             emotionBefore, emotionDuring, exitReason, grade, backtest,
             summary, summaryEdited, answers, entryVersion
   Note:     id, createdAt, updatedAt, date, plan, review, sample,
             planBias, planLevels, planMaxTrades, planMaxLoss, planFocus,
             checkinFollowed, checkinStopped, checkinLesson, recap, recapEdited
   Tombstone:{ id, type: "trade"|"note", deletedAt }
   backup:   { lastBackupAt }
*/
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscJournal = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var guideApi = loadGuide();
  var csvApi = loadCsv();

  function loadGuide() {
    if (typeof require === "function") return require("./guide.js");
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return (scope && scope.TscJournalGuide) || {};
  }

  function loadCsv() {
    if (typeof require === "function") return require("./csv-import.js");
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return (scope && scope.TscJournalCsv) || {};
  }

  var SCHEMA_VERSION = 1;
  var STORAGE_KEY = "tsc-journal-v1";
  var APP_ID = "tsc-journal";
  var BACKUP_AFTER_DAYS = 7;
  var BACKUP_AFTER_TRADES = 20;
  var MAX_TRADES = 5000;
  var MAX_NOTES = 5000;
  var MAX_TEXT = 8000;
  var MAX_URL = 2000;
  var POINT_VALUES = Object.freeze({
    MNQ: 2,
    NQ: 20,
    ES: 50,
    MES: 5,
    RTY: 50,
    M2K: 5,
    YM: 5,
    MYM: 0.5,
    CL: 1000,
    MCL: 100,
    GC: 100,
    MGC: 10,
    SI: 5000,
    NG: 10000
  });

  function readCached(key) {
    try {
      if (typeof localStorage === "undefined") return emptyJournal();
      var raw = localStorage.getItem(key || STORAGE_KEY);
      if (!raw) return emptyJournal();
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      return data;
    } catch (err) {
      return null;
    }
  }

  function emptyJournal() {
    return {
      schemaVersion: SCHEMA_VERSION,
      trades: [],
      notes: [],
      tombstones: [],
      backup: { lastBackupAt: null }
    };
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function createId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function roundMoney(value) {
    return Math.round(value * 100) / 100;
  }

  /* Dollar P&L from a decimal keypad. The field holds the absolute amount.
     loss true, or a leading minus, stores a negative. Zero stays zero. */
  function signedPnl(raw, loss) {
    var text = String(raw == null ? "" : raw).trim();
    var typedLoss = /^-/.test(text);
    var abs = text.replace(/^[+-]/, "");
    var isLoss = typedLoss || loss === true;
    if (!abs) return { ok: true, empty: true, loss: isLoss, text: "", value: null, display: "" };
    if (!/^\d+(\.\d+)?$/.test(abs)) {
      return { ok: false, empty: false, loss: isLoss, text: (isLoss ? "-" : "") + abs, value: null, display: abs };
    }
    var amount = Number(abs);
    if (amount === 0) return { ok: true, empty: false, loss: false, text: "0", value: 0, display: "0" };
    var value = roundMoney(isLoss ? -amount : amount);
    return {
      ok: true,
      empty: false,
      loss: value < 0,
      text: value < 0 ? "-" + abs : abs,
      value: value,
      display: abs
    };
  }

  function pointValueFor(symbol) {
    var key = String(symbol || "").trim().toUpperCase();
    if (Object.prototype.hasOwnProperty.call(POINT_VALUES, key)) return POINT_VALUES[key];
    return null;
  }

  function calcPnlFromPrices(input) {
    if (!input) return null;
    var side = input.side === "short" ? "short" : input.side === "long" ? "long" : null;
    if (!side) return null;
    var entry = Number(input.entry);
    var exit = Number(input.exit);
    var size = Number(input.size);
    var pointValue = Number(input.pointValue);
    if (!Number.isFinite(entry) || !Number.isFinite(exit) || !Number.isFinite(size) || !Number.isFinite(pointValue)) {
      return null;
    }
    if (size <= 0 || pointValue < 0) return null;
    var points = side === "short" ? entry - exit : exit - entry;
    return roundMoney(points * size * pointValue);
  }

  function isTimestamp(value) {
    if (typeof value !== "string") return false;
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/.exec(value);
    if (!match) return false;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var hour = Number(match[4]);
    var minute = Number(match[5]);
    var second = Number(match[6]);
    if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false;
    var date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  function validId(value) {
    return typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
  }

  function readNumber(value) {
    if (value == null || value === "") return { ok: true, empty: true, value: null };
    if (typeof value === "number" && Number.isFinite(value)) return { ok: true, empty: false, value: value };
    if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) {
      return { ok: true, empty: false, value: Number(value.trim()) };
    }
    return { ok: false, empty: false, value: null };
  }

  function realDate(year, month, day) {
    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    var date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  function normalizeTradedAt(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(value || "").trim());
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var hour = match[4] == null ? 0 : Number(match[4]);
    var minute = match[5] == null ? 0 : Number(match[5]);
    if (!realDate(year, month, day) || hour > 23 || minute > 59) return null;
    function pad(n) { return String(n).padStart(2, "0"); }
    return match[1] + "-" + pad(month) + "-" + pad(day) + "T" + pad(hour) + ":" + pad(minute);
  }

  function normalizeDay(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
    if (!match) return null;
    if (!realDate(Number(match[1]), Number(match[2]), Number(match[3]))) return null;
    return match[0];
  }

  function parseTagList(value) {
    var source = Array.isArray(value) ? value : String(value || "").split(/[,|]/);
    var seen = {};
    var tags = [];
    source.forEach(function (item) {
      var text = String(item == null ? "" : item).trim();
      if (!text) return;
      var key = text.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      tags.push(text);
    });
    return tags;
  }

  function tagError(tags, label) {
    if (tags.length > 20) return label + " can include up to 20 tags.";
    for (var i = 0; i < tags.length; i++) {
      if (tags[i].length > 40) return label + " must be 40 characters or fewer.";
    }
    return "";
  }

  function normalizeChartUrl(value) {
    var text = String(value || "").trim();
    if (!text) return { ok: true, url: "" };
    if (text.length > MAX_URL) return { ok: false, error: "Chart link is too long." };
    if (!/^https?:\/\/[^\s]+$/i.test(text)) {
      return {
        ok: false,
        error: "Chart link must be an http or https URL. Image files are not stored in the journal."
      };
    }
    return { ok: true, url: text };
  }

  function normalizeTrade(raw) {
    var errors = [];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, errors: ["Trade is missing."], trade: null };
    }
    raw = guideApi.migrateTrade(raw);
    if (!validId(raw.id)) errors.push("Trade id must be a short stable id.");
    var tradedAt = normalizeTradedAt(raw.tradedAt);
    if (!tradedAt) errors.push("Trade date must be a real date and time.");
    if (!isTimestamp(raw.createdAt)) errors.push("Trade createdAt must be an ISO timestamp.");
    if (!isTimestamp(raw.updatedAt)) errors.push("Trade updatedAt must be an ISO timestamp.");
    var symbol = String(raw.symbol || "").trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9./-]{0,15}$/.test(symbol)) errors.push("Enter a symbol such as MNQ, NQ, ES, or MES.");
    var side = raw.side === "long" || raw.side === "short" ? raw.side : "";
    if (!side) errors.push("Side must be long or short.");
    var size = readNumber(raw.size);
    if (!size.ok || size.empty || size.value <= 0) errors.push("Contracts must be a number above zero.");
    var entry = readNumber(raw.entry);
    var exit = readNumber(raw.exit);
    var stop = readNumber(raw.stop);
    var target = readNumber(raw.target);
    var pointValue = readNumber(raw.pointValue);
    if (!entry.ok) errors.push("Entry must be a number or blank.");
    if (!exit.ok) errors.push("Exit must be a number or blank.");
    if (!stop.ok) errors.push("Stop must be a number or blank.");
    if (!target.ok) errors.push("Target must be a number or blank.");
    if (!pointValue.ok || (!pointValue.empty && pointValue.value < 0)) errors.push("Point value must be zero or more, or blank.");
    var pnl = readNumber(raw.pnl);
    if (!pnl.ok || pnl.empty) errors.push("P&L must be a dollar amount. Use 0 for a scratch.");
    var setup = String(raw.setup || "").trim();
    if (setup.length > 80) errors.push("Setup must be 80 characters or fewer.");
    var tags = parseTagList(raw.tags);
    var emotions = parseTagList(raw.emotions);
    var mistakes = parseTagList(raw.mistakes);
    var tagsProblem = tagError(tags, "Setup tags");
    var emotionsProblem = tagError(emotions, "Emotion tags");
    var mistakesProblem = tagError(mistakes, "Mistake tags");
    if (tagsProblem) errors.push(tagsProblem);
    if (emotionsProblem) errors.push(emotionsProblem);
    if (mistakesProblem) errors.push(mistakesProblem);
    var adherence = guideApi.syncAdherence(raw.followedRules, raw.planAdherence);
    var followed = adherence.followedRules;
    if (followed != null && followed !== true && followed !== false) errors.push("Followed-my-rules must be yes, no, or blank.");
    var notes = String(raw.notes || "");
    if (notes.length > MAX_TEXT) errors.push("Notes must be 8000 characters or fewer.");
    var chart = normalizeChartUrl(raw.chartUrl);
    if (!chart.ok) errors.push(chart.error);
    var pnlMode = raw.pnlMode === "points" ? "points" : "manual";
    var guided = guideApi.readGuidedTrade(raw);
    guided.errors.forEach(function (error) { errors.push(error); });
    if (errors.length) return { ok: false, errors: errors, trade: null };
    var guidedFields = guided.fields;
    guidedFields.planAdherence = adherence.planAdherence;
    guidedFields.result = guideApi.deriveResult(guidedFields.result, pnl.value);
    return {
      ok: true,
      errors: [],
      trade: {
        id: raw.id,
        createdAt: raw.createdAt,
        updatedAt: raw.updatedAt,
        tradedAt: tradedAt,
        symbol: symbol,
        side: side,
        size: size.value,
        entry: entry.empty ? null : entry.value,
        exit: exit.empty ? null : exit.value,
        stop: stop.empty ? null : stop.value,
        target: target.empty ? null : target.value,
        pnl: roundMoney(pnl.value),
        pnlMode: pnlMode,
        pointValue: pointValue.empty ? null : pointValue.value,
        setup: setup,
        tags: tags,
        followedRules: followed,
        emotions: emotions,
        mistakes: mistakes,
        notes: notes,
        chartUrl: chart.url,
        sample: raw.sample === true,
        result: guidedFields.result,
        session: guidedFields.session,
        confluences: guidedFields.confluences,
        planAdherence: guidedFields.planAdherence,
        brokenRules: guidedFields.brokenRules,
        emotionBefore: guidedFields.emotionBefore,
        emotionDuring: guidedFields.emotionDuring,
        exitReason: guidedFields.exitReason,
        grade: guidedFields.grade,
        backtest: guidedFields.backtest,
        summary: guidedFields.summary,
        summaryEdited: guidedFields.summaryEdited,
        answers: guidedFields.answers,
        entryVersion: guidedFields.entryVersion,
        journaled: !!(
          setup ||
          guidedFields.planAdherence ||
          guidedFields.grade ||
          guidedFields.backtest ||
          guidedFields.emotionBefore ||
          guidedFields.emotionDuring ||
          String(guidedFields.summary || "").trim() ||
          followed === true ||
          followed === false ||
          emotions.length ||
          guidedFields.brokenRules.length ||
          guidedFields.confluences.length ||
          mistakes.length ||
          Object.keys(guidedFields.answers).length
        ),
        needsReview: raw.needsReview === true,
        importHash: /^[A-Za-z0-9|.:_-]{0,180}$/.test(String(raw.importHash || "")) ? String(raw.importHash || "") : "",
        importSource: /^[a-z0-9-]{0,40}$/.test(String(raw.importSource || "")) ? String(raw.importSource || "") : ""
      }
    };
  }

  function normalizeNote(raw) {
    var errors = [];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, errors: ["Daily note is missing."], note: null };
    }
    raw = guideApi.migrateNote(raw);
    if (!validId(raw.id)) errors.push("Daily note id must be a short stable id.");
    var date = normalizeDay(raw.date);
    if (!date) errors.push("Daily note date must be YYYY-MM-DD.");
    if (!isTimestamp(raw.createdAt)) errors.push("Daily note createdAt must be an ISO timestamp.");
    if (!isTimestamp(raw.updatedAt)) errors.push("Daily note updatedAt must be an ISO timestamp.");
    var guided = guideApi.readGuidedNote(raw);
    guided.errors.forEach(function (error) { errors.push(error); });
    var plan = String(raw.plan || "");
    var review = String(raw.review || "");
    var generatedPlan = guideApi.guidePlanText(guided.fields);
    if (!plan.trim() && generatedPlan) plan = generatedPlan;
    if (!review.trim() && guided.fields.recap.trim()) review = guided.fields.recap;
    if (plan.length > MAX_TEXT || review.length > MAX_TEXT) errors.push("Daily notes must be 8000 characters or fewer.");
    if (!plan.trim() && !review.trim()) errors.push("Write a pre-market plan, a post-session review, or both.");
    if (errors.length) return { ok: false, errors: errors, note: null };
    return {
      ok: true,
      errors: [],
      note: {
        id: raw.id,
        createdAt: raw.createdAt,
        updatedAt: raw.updatedAt,
        date: date,
        plan: plan,
        review: review,
        sample: raw.sample === true,
        planBias: guided.fields.planBias,
        planLevels: guided.fields.planLevels,
        planMaxTrades: guided.fields.planMaxTrades,
        planMaxLoss: guided.fields.planMaxLoss,
        planFocus: guided.fields.planFocus,
        checkinFollowed: guided.fields.checkinFollowed,
        checkinStopped: guided.fields.checkinStopped,
        checkinLesson: guided.fields.checkinLesson,
        recap: guided.fields.recap,
        recapEdited: guided.fields.recapEdited
      }
    };
  }

  function normalizeTombstones(list, errors) {
    if (list == null) return [];
    if (!Array.isArray(list)) {
      errors.push("Deletions must be a list.");
      return [];
    }
    var map = {};
    list.forEach(function (item, index) {
      var where = "Deletion " + (index + 1);
      if (!item || typeof item !== "object" || !validId(item.id) || (item.type !== "trade" && item.type !== "note") || !isTimestamp(item.deletedAt)) {
        errors.push(where + " must include an id, a trade or note type, and a timestamp.");
        return;
      }
      var key = item.type + ":" + item.id;
      if (!map[key] || item.deletedAt > map[key].deletedAt) {
        map[key] = { id: item.id, type: item.type, deletedAt: item.deletedAt };
      }
    });
    return Object.keys(map).map(function (key) { return map[key]; });
  }

  function validateImport(data) {
    var errors = [];
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { ok: false, errors: ["This file is not a journal backup."], journal: null };
    }
    if (data.app != null && data.app !== APP_ID) errors.push("This file is not a TSC journal backup.");
    if (data.schemaVersion !== SCHEMA_VERSION) {
      errors.push(typeof data.schemaVersion === "number" && data.schemaVersion > SCHEMA_VERSION
        ? "This backup is from a newer journal. Reload the page after it updates, then import again."
        : "schemaVersion must be 1.");
    }
    if (!Array.isArray(data.trades)) errors.push("trades must be a list.");
    if (data.notes != null && !Array.isArray(data.notes)) errors.push("notes must be a list.");
    if (Array.isArray(data.trades) && data.trades.length > MAX_TRADES) errors.push("A backup can hold up to 5000 trades.");
    if (Array.isArray(data.notes) && data.notes.length > MAX_NOTES) errors.push("A backup can hold up to 5000 daily notes.");
    var backupAt = data.backup && data.backup.lastBackupAt;
    if (backupAt != null && backupAt !== "" && !isTimestamp(backupAt)) errors.push("backup.lastBackupAt is not a timestamp.");
    var tombstones = normalizeTombstones(data.tombstones, errors);
    if (errors.length) return { ok: false, errors: errors.slice(0, 12), journal: null };

    var trades = [];
    var tradeIds = {};
    data.trades.forEach(function (raw, index) {
      var result = normalizeTrade(raw);
      if (!result.ok) {
        result.errors.forEach(function (error) { errors.push("Trade " + (index + 1) + ": " + error); });
        return;
      }
      if (tradeIds[result.trade.id]) errors.push("Trade " + (index + 1) + ": duplicate id " + result.trade.id + ".");
      tradeIds[result.trade.id] = true;
      trades.push(result.trade);
    });

    var notes = [];
    var noteIds = {};
    var noteDates = {};
    (data.notes || []).forEach(function (raw, index) {
      var result = normalizeNote(raw);
      if (!result.ok) {
        result.errors.forEach(function (error) { errors.push("Daily note " + (index + 1) + ": " + error); });
        return;
      }
      if (noteIds[result.note.id]) errors.push("Daily note " + (index + 1) + ": duplicate id " + result.note.id + ".");
      if (noteDates[result.note.date]) errors.push("Daily note " + (index + 1) + ": " + result.note.date + " is already in this file.");
      noteIds[result.note.id] = true;
      noteDates[result.note.date] = true;
      notes.push(result.note);
    });

    if (errors.length) return { ok: false, errors: errors.slice(0, 12), journal: null };
    return {
      ok: true,
      errors: [],
      journal: {
        schemaVersion: SCHEMA_VERSION,
        trades: trades,
        notes: notes,
        tombstones: tombstones,
        backup: { lastBackupAt: isTimestamp(backupAt) ? backupAt : null }
      }
    };
  }

  function findById(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return -1;
  }

  function findTombstone(list, type, id) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].type === type && list[i].id === id) return list[i];
    }
    return null;
  }

  function mergeTombstones(left, right) {
    return normalizeTombstones(left.concat(right), []);
  }

  function laterStamp(left, right) {
    var leftOk = isTimestamp(left);
    var rightOk = isTimestamp(right);
    if (leftOk && rightOk) return left > right ? left : right;
    if (leftOk) return left;
    if (rightOk) return right;
    return null;
  }

  function applyRecord(list, incoming, tombstones, type) {
    var tomb = findTombstone(tombstones, type, incoming.id);
    if (tomb && tomb.deletedAt >= incoming.updatedAt) return;
    var index = findById(list, incoming.id);
    if (index === -1) list.push(clone(incoming));
    else if (incoming.updatedAt > list[index].updatedAt) list[index] = clone(incoming);
  }

  function applyTombstones(list, tombstones, type) {
    return list.filter(function (item) {
      var tomb = findTombstone(tombstones, type, item.id);
      return !(tomb && tomb.deletedAt >= item.updatedAt);
    });
  }

  function dropStaleTombstones(records, tombstones, type) {
    return tombstones.filter(function (tomb) {
      if (tomb.type !== type) return true;
      var index = findById(records, tomb.id);
      return !(index !== -1 && records[index].updatedAt > tomb.deletedAt);
    });
  }

  function collapseNotes(notes, currentNotes, tombstones) {
    var local = {};
    currentNotes.forEach(function (note) { local[note.id] = true; });
    var groups = {};
    notes.forEach(function (note) {
      if (!groups[note.date]) groups[note.date] = [];
      groups[note.date].push(note);
    });
    var kept = [];
    Object.keys(groups).forEach(function (date) {
      var group = groups[date].slice().sort(function (a, b) {
        if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
        return (local[b.id] ? 1 : 0) - (local[a.id] ? 1 : 0);
      });
      kept.push(group[0]);
      for (var i = 1; i < group.length; i++) {
        tombstones.push({ id: group[i].id, type: "note", deletedAt: group[0].updatedAt });
      }
    });
    kept.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { notes: kept, tombstones: mergeTombstones(tombstones, []) };
  }

  function applyImport(current, incoming, mode) {
    if (mode !== "merge" && mode !== "replace") throw new Error("Unknown import mode");
    var base = current && current.trades ? current : emptyJournal();
    var nextIn = incoming && incoming.trades ? incoming : emptyJournal();
    var backup = {
      lastBackupAt: laterStamp(
        base.backup && base.backup.lastBackupAt,
        nextIn.backup && nextIn.backup.lastBackupAt
      )
    };
    if (mode === "replace") {
      var replaceTombs = mergeTombstones(nextIn.tombstones || [], []);
      var replaceTrades = applyTombstones(clone(nextIn.trades), replaceTombs, "trade");
      replaceTombs = dropStaleTombstones(replaceTrades, replaceTombs, "trade");
      var replaceNotes = applyTombstones(clone(nextIn.notes), replaceTombs, "note");
      var collapsedReplace = collapseNotes(replaceNotes, [], replaceTombs);
      collapsedReplace.tombstones = dropStaleTombstones(collapsedReplace.notes, collapsedReplace.tombstones, "note");
      return {
        schemaVersion: SCHEMA_VERSION,
        trades: replaceTrades,
        notes: collapsedReplace.notes,
        tombstones: collapsedReplace.tombstones,
        backup: backup
      };
    }
    var tombstones = mergeTombstones(base.tombstones || [], nextIn.tombstones || []);
    var trades = clone(base.trades || []);
    nextIn.trades.forEach(function (trade) { applyRecord(trades, trade, tombstones, "trade"); });
    trades = applyTombstones(trades, tombstones, "trade");
    tombstones = dropStaleTombstones(trades, tombstones, "trade");
    var notes = clone(base.notes || []);
    nextIn.notes.forEach(function (note) { applyRecord(notes, note, tombstones, "note"); });
    notes = applyTombstones(notes, tombstones, "note");
    var collapsed = collapseNotes(notes, base.notes || [], tombstones);
    collapsed.tombstones = dropStaleTombstones(collapsed.notes, collapsed.tombstones, "note");
    return {
      schemaVersion: SCHEMA_VERSION,
      trades: trades,
      notes: collapsed.notes,
      tombstones: collapsed.tombstones,
      backup: backup
    };
  }

  function importPlan(current, incoming) {
    var merged = applyImport(current, incoming, "merge");
    var plan = {
      fileTrades: incoming.trades.length,
      fileNotes: incoming.notes.length,
      localTrades: current.trades.length,
      localNotes: current.notes.length,
      addTrades: 0,
      updateTrades: 0,
      skipTrades: 0,
      addNotes: 0,
      updateNotes: 0,
      skipNotes: 0
    };
    function kept(list, id) {
      return findById(list, id) !== -1;
    }
    incoming.trades.forEach(function (trade) {
      var localIndex = findById(current.trades, trade.id);
      if (localIndex === -1 && kept(merged.trades, trade.id)) plan.addTrades += 1;
      else if (localIndex !== -1 && trade.updatedAt > current.trades[localIndex].updatedAt && kept(merged.trades, trade.id)) plan.updateTrades += 1;
      else plan.skipTrades += 1;
    });
    incoming.notes.forEach(function (note) {
      var localIndex = findById(current.notes, note.id);
      var sameDate = -1;
      current.notes.forEach(function (item, index) { if (item.date === note.date) sameDate = index; });
      var survives = kept(merged.notes, note.id) || (sameDate !== -1 && merged.notes.some(function (item) {
        return item.date === note.date && item.updatedAt === note.updatedAt;
      }));
      if (localIndex === -1 && sameDate === -1 && survives) plan.addNotes += 1;
      else if (survives && ((localIndex !== -1 && note.updatedAt > current.notes[localIndex].updatedAt) || (sameDate !== -1 && note.updatedAt > current.notes[sameDate].updatedAt))) plan.updateNotes += 1;
      else plan.skipNotes += 1;
    });
    return plan;
  }

  function pnlOf(trade) {
    var value = Number(trade && trade.pnl);
    return Number.isFinite(value) ? value : 0;
  }

  function compareTradeTime(a, b) {
    var aTime = String(a.tradedAt || "");
    var bTime = String(b.tradedAt || "");
    if (aTime < bTime) return -1;
    if (aTime > bTime) return 1;
    var aCreated = String(a.createdAt || "");
    var bCreated = String(b.createdAt || "");
    if (aCreated < bCreated) return -1;
    if (aCreated > bCreated) return 1;
    var aId = String(a.id || "");
    var bId = String(b.id || "");
    if (aId < bId) return -1;
    if (aId > bId) return 1;
    return 0;
  }

  function computeStats(trades) {
    var list = Array.isArray(trades) ? trades : [];
    var wins = [];
    var losses = [];
    var scratches = 0;
    var grossWin = 0;
    var grossLoss = 0;
    var net = 0;
    var best = null;
    var worst = null;
    list.forEach(function (trade) {
      var pnl = pnlOf(trade);
      net += pnl;
      if (pnl > 0) { wins.push(pnl); grossWin += pnl; }
      else if (pnl < 0) { losses.push(pnl); grossLoss += Math.abs(pnl); }
      else scratches += 1;
      var snapshot = {
        id: trade.id,
        symbol: trade.symbol,
        tradedAt: trade.tradedAt,
        pnl: pnl,
        createdAt: trade.createdAt
      };
      if (!best || pnl > best.pnl || (pnl === best.pnl && compareTradeTime(snapshot, best) < 0)) best = snapshot;
      if (!worst || pnl < worst.pnl || (pnl === worst.pnl && compareTradeTime(snapshot, worst) < 0)) worst = snapshot;
    });
    var ordered = list.slice().sort(compareTradeTime);
    var streak = { type: "none", count: 0 };
    if (ordered.length && pnlOf(ordered[ordered.length - 1]) !== 0) {
      var kind = pnlOf(ordered[ordered.length - 1]) > 0 ? "win" : "loss";
      var count = 0;
      for (var i = ordered.length - 1; i >= 0; i--) {
        var pnl = pnlOf(ordered[i]);
        if (kind === "win" && pnl > 0) count += 1;
        else if (kind === "loss" && pnl < 0) count += 1;
        else break;
      }
      streak = { type: kind, count: count };
    }
    var profitFactor = null;
    if (grossLoss > 0) profitFactor = grossWin / grossLoss;
    else if (grossWin > 0) profitFactor = "infinite";
    function pick(trade) {
      if (!trade) return null;
      return { id: trade.id, symbol: trade.symbol || "", tradedAt: trade.tradedAt || "", pnl: trade.pnl };
    }
    return {
      total: list.length,
      wins: wins.length,
      losses: losses.length,
      scratches: scratches,
      winRate: list.length ? wins.length / list.length : null,
      netPnl: roundMoney(net),
      avgWin: wins.length ? roundMoney(grossWin / wins.length) : null,
      avgLoss: losses.length ? roundMoney(-grossLoss / losses.length) : null,
      profitFactor: profitFactor,
      best: pick(best),
      worst: pick(worst),
      streak: streak
    };
  }

  function equitySeries(trades) {
    var points = [{ id: null, tradedAt: null, pnl: 0, equity: 0 }];
    var equity = 0;
    (Array.isArray(trades) ? trades.slice() : []).sort(compareTradeTime).forEach(function (trade) {
      equity = roundMoney(equity + pnlOf(trade));
      points.push({ id: trade.id, tradedAt: trade.tradedAt, pnl: pnlOf(trade), equity: equity });
    });
    return points;
  }

  function equityMarks(trades, startBalance) {
    var start = Number(startBalance);
    if (!Number.isFinite(start)) start = 0;
    var series = equitySeries(trades);
    var points = series.map(function (point, index) {
      return {
        index: index,
        id: point.id,
        tradedAt: point.tradedAt,
        pnl: point.pnl,
        equity: roundMoney(start + point.equity)
      };
    });
    var ath = null;
    var atl = null;
    points.forEach(function (point) {
      if (!ath || point.equity > ath.equity || (point.equity === ath.equity && point.index < ath.index)) ath = point;
      if (!atl || point.equity < atl.equity || (point.equity === atl.equity && point.index < atl.index)) atl = point;
    });
    var current = points.length ? points[points.length - 1].equity : start;
    return {
      start: start,
      points: points,
      ath: ath,
      atl: atl,
      current: current,
      drawdown: ath ? roundMoney(ath.equity - current) : 0
    };
  }

  function equityTickIndexes(points) {
    var dated = [];
    (points || []).forEach(function (point, index) {
      if (point && point.tradedAt) dated.push({ index: index, day: String(point.tradedAt).slice(0, 10) });
    });
    if (!dated.length) return [];
    var first = dated[0].day;
    var last = dated[dated.length - 1].day;
    var span = 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(first) && /^\d{4}-\d{2}-\d{2}$/.test(last)) {
      span = Math.round((Date.parse(last + "T00:00:00Z") - Date.parse(first + "T00:00:00Z")) / 86400000);
    }
    var step = span <= 14 ? 1 : span <= 70 ? 7 : span <= 400 ? 30 : 90;
    var ticks = [];
    var lastKept = "";
    dated.forEach(function (item) {
      if (!lastKept) {
        ticks.push(item.index);
        lastKept = item.day;
        return;
      }
      var gap = Math.round((Date.parse(item.day + "T00:00:00Z") - Date.parse(lastKept + "T00:00:00Z")) / 86400000);
      if (gap >= step) {
        ticks.push(item.index);
        lastKept = item.day;
      }
    });
    var lastIndex = dated[dated.length - 1].index;
    if (ticks[ticks.length - 1] !== lastIndex) ticks.push(lastIndex);
    if (ticks.length > 6) {
      var slim = [ticks[0]];
      var stride = Math.ceil((ticks.length - 1) / 5);
      for (var i = stride; i < ticks.length - 1; i += stride) slim.push(ticks[i]);
      slim.push(ticks[ticks.length - 1]);
      ticks = slim;
    }
    return ticks;
  }

  function filterTrades(trades, filters) {
    var options = filters || {};
    var from = String(options.from || "");
    var to = String(options.to || "");
    if (from && to && from > to) return [];
    var symbol = String(options.symbol || "").trim().toUpperCase();
    var setup = String(options.setup || "").trim().toLowerCase();
    var side = options.side === "long" || options.side === "short" ? options.side : "";
    var query = String(options.query || "").trim().toLowerCase();
    return (trades || []).filter(function (trade) {
      var day = String(trade.tradedAt || "").slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (symbol && String(trade.symbol || "").toUpperCase() !== symbol) return false;
      if (side && trade.side !== side) return false;
      if (setup) {
        var setupHay = [trade.setup].concat(trade.tags || []).join(" ").toLowerCase();
        if (setupHay.indexOf(setup) === -1) return false;
      }
      if (query) {
        var hay = [
          trade.symbol, trade.side, trade.setup, trade.notes, trade.summary,
          trade.session, trade.grade, trade.backtest, trade.exitReason,
          trade.emotionBefore, trade.emotionDuring, trade.planAdherence,
          (trade.tags || []).join(" "),
          (trade.emotions || []).join(" "),
          (trade.mistakes || []).join(" "),
          (trade.confluences || []).join(" "),
          (trade.brokenRules || []).join(" ")
        ].join(" ").toLowerCase();
        if (hay.indexOf(query) === -1) return false;
      }
      return true;
    });
  }

  function sortTrades(trades, key, direction) {
    var sortKey = key === "symbol" || key === "side" || key === "size" || key === "pnl" || key === "setup" ? key : "tradedAt";
    var mul = direction === "asc" ? 1 : -1;
    return (trades || []).slice().sort(function (a, b) {
      if (sortKey === "tradedAt") return compareTradeTime(a, b) * mul;
      var left = sortKey === "pnl" || sortKey === "size" ? Number(a[sortKey]) : String(a[sortKey] || "").toLowerCase();
      var right = sortKey === "pnl" || sortKey === "size" ? Number(b[sortKey]) : String(b[sortKey] || "").toLowerCase();
      if (left < right) return -1 * mul;
      if (left > right) return 1 * mul;
      return compareTradeTime(a, b);
    });
  }

  function csvCell(value, asText) {
    if (value == null || value === "") return "";
    var text = String(value);
    if (asText && /^[=+\-@]/.test(text)) text = "'" + text;
    if (/[",\n\r]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function joinTags(list) {
    return (list || []).join(" | ");
  }

  function tradesToCsv(trades) {
    var header = ["id", "tradedAt", "symbol", "side", "size", "entry", "exit", "stop", "target", "pnl", "pnlMode", "pointValue", "setup", "tags", "followedRules", "emotions", "mistakes", "notes", "chartUrl", "createdAt", "updatedAt", "result", "session", "confluences", "planAdherence", "brokenRules", "emotionBefore", "emotionDuring", "exitReason", "grade", "backtest", "summary", "entryVersion", "needsReview", "importHash", "importSource", "journaled"];
    var lines = [header.join(",")];
    sortTrades(trades || [], "tradedAt", "asc").forEach(function (trade) {
      var rules = trade.followedRules === true ? "yes" : trade.followedRules === false ? "no" : "";
      var cells = [
        csvCell(trade.id, true),
        csvCell(trade.tradedAt, true),
        csvCell(trade.symbol, true),
        csvCell(trade.side, true),
        csvCell(trade.size, false),
        csvCell(trade.entry, false),
        csvCell(trade.exit, false),
        csvCell(trade.stop, false),
        csvCell(trade.target, false),
        csvCell(trade.pnl, false),
        csvCell(trade.pnlMode, true),
        csvCell(trade.pointValue, false),
        csvCell(trade.setup, true),
        csvCell(joinTags(trade.tags), true),
        csvCell(rules, true),
        csvCell(joinTags(trade.emotions), true),
        csvCell(joinTags(trade.mistakes), true),
        csvCell(trade.notes, true),
        csvCell(trade.chartUrl, true),
        csvCell(trade.createdAt, true),
        csvCell(trade.updatedAt, true),
        csvCell(trade.result, true),
        csvCell(trade.session, true),
        csvCell(joinTags(trade.confluences), true),
        csvCell(trade.planAdherence, true),
        csvCell(joinTags(trade.brokenRules), true),
        csvCell(trade.emotionBefore, true),
        csvCell(trade.emotionDuring, true),
        csvCell(trade.exitReason, true),
        csvCell(trade.grade, true),
        csvCell(trade.backtest, true),
        csvCell(trade.summary, true),
        csvCell(trade.entryVersion, false),
        csvCell(trade.needsReview ? "yes" : "", true),
        csvCell(trade.importHash, true),
        csvCell(trade.importSource, true),
        csvCell(trade.journaled ? "yes" : "no", true)
      ];
      lines.push(cells.join(","));
    });
    return lines.join("\n") + "\n";
  }

  function daysBetween(thenIso, nowIso) {
    var start = Date.parse(String(thenIso).slice(0, 10) + "T00:00:00Z");
    var end = Date.parse(String(nowIso).slice(0, 10) + "T00:00:00Z");
    if (Number.isNaN(start) || Number.isNaN(end)) return 0;
    return Math.round((end - start) / 86400000);
  }

  function backupStatus(journal, nowIso) {
    var source = journal && journal.trades ? journal : emptyJournal();
    var last = source.backup && isTimestamp(source.backup.lastBackupAt) ? source.backup.lastBackupAt : null;
    var trades = source.trades || [];
    var daysSince = null;
    var oldestTradeDays = null;
    var newTrades;
    if (last) {
      daysSince = Math.max(0, daysBetween(last, nowIso));
      newTrades = trades.filter(function (trade) { return String(trade.createdAt || "") > last; }).length;
    } else {
      newTrades = trades.length;
      var created = trades.map(function (trade) { return trade.createdAt; }).filter(isTimestamp).sort();
      if (created.length) oldestTradeDays = Math.max(0, daysBetween(created[0], nowIso));
    }
    var remind = last
      ? daysSince >= BACKUP_AFTER_DAYS || newTrades >= BACKUP_AFTER_TRADES
      : newTrades >= BACKUP_AFTER_TRADES || (oldestTradeDays != null && oldestTradeDays >= BACKUP_AFTER_DAYS);
    var label = "Last backup: never";
    if (last && daysSince === 0) label = "Last backup: today";
    else if (last && daysSince === 1) label = "Last backup: 1 day ago";
    else if (last) label = "Last backup: " + daysSince + " days ago";
    var message = label;
    if (remind) {
      var reasons = [];
      if (last && daysSince >= BACKUP_AFTER_DAYS) reasons.push(daysSince + " days since the last backup");
      if (!last && oldestTradeDays != null && oldestTradeDays >= BACKUP_AFTER_DAYS) reasons.push("the oldest saved trade is " + oldestTradeDays + " days old");
      if (newTrades >= BACKUP_AFTER_TRADES) reasons.push(newTrades + " new trades since the last backup");
      message = label + ". A backup is due (" + reasons.join("; ") + "). Export a JSON file so a cleared browser does not take the journal with it.";
    }
    return {
      lastBackupAt: last,
      daysSince: daysSince,
      newTrades: newTrades,
      oldestTradeDays: oldestTradeDays,
      remind: remind,
      label: label,
      message: message
    };
  }

  function rememberBackup(journal, nowIso) {
    if (!isTimestamp(nowIso)) throw new Error("Backup time must be an ISO timestamp");
    var next = clone(journal);
    next.backup = { lastBackupAt: nowIso };
    return next;
  }

  function withoutTombstone(list, type, id) {
    return list.filter(function (item) { return !(item.type === type && item.id === id); });
  }

  function upsertTrade(journal, trade) {
    var next = clone(journal);
    var index = findById(next.trades, trade.id);
    if (index === -1) next.trades.push(clone(trade));
    else next.trades[index] = clone(trade);
    next.tombstones = withoutTombstone(next.tombstones, "trade", trade.id);
    return next;
  }

  function upsertNote(journal, note) {
    var next = clone(journal);
    next.notes.forEach(function (item) {
      if (item.date === note.date && item.id !== note.id) {
        next.tombstones.push({ id: item.id, type: "note", deletedAt: note.updatedAt });
      }
    });
    next.notes = next.notes.filter(function (item) { return item.date !== note.date && item.id !== note.id; });
    next.notes.push(clone(note));
    next.tombstones = withoutTombstone(mergeTombstones(next.tombstones, []), "note", note.id);
    return next;
  }

  function deleteRecord(journal, type, id, nowIso) {
    if (!isTimestamp(nowIso)) throw new Error("Deletion time must be an ISO timestamp");
    var next = clone(journal);
    if (type === "note") next.notes = next.notes.filter(function (item) { return item.id !== id; });
    else next.trades = next.trades.filter(function (item) { return item.id !== id; });
    next.tombstones = withoutTombstone(next.tombstones, type === "note" ? "note" : "trade", id);
    next.tombstones.push({ id: id, type: type === "note" ? "note" : "trade", deletedAt: nowIso });
    return next;
  }

  function stripSamples(journal, nowIso) {
    if (!isTimestamp(nowIso)) throw new Error("Deletion time must be an ISO timestamp");
    var next = clone(journal);
    next.trades.forEach(function (trade) {
      if (trade.sample) next.tombstones.push({ id: trade.id, type: "trade", deletedAt: nowIso });
    });
    next.notes.forEach(function (note) {
      if (note.sample) next.tombstones.push({ id: note.id, type: "note", deletedAt: nowIso });
    });
    next.trades = next.trades.filter(function (trade) { return !trade.sample; });
    next.notes = next.notes.filter(function (note) { return !note.sample; });
    next.tombstones = mergeTombstones(next.tombstones, []);
    return next;
  }

  function addDays(iso, days) {
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
    var date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function sampleTrade(id, day, time, fields) {
    var tradedAt = day + "T" + time;
    var stamp = day + "T16:00:00.000Z";
    var pnl = calcPnlFromPrices(fields);
    return {
      id: id,
      createdAt: stamp,
      updatedAt: stamp,
      tradedAt: tradedAt,
      symbol: fields.symbol,
      side: fields.side,
      size: fields.size,
      entry: fields.entry,
      exit: fields.exit,
      stop: fields.stop,
      target: fields.target,
      pnl: pnl,
      pnlMode: "points",
      pointValue: fields.pointValue,
      setup: fields.setup,
      tags: fields.tags || [],
      followedRules: fields.followedRules,
      emotions: fields.emotions || [],
      mistakes: fields.mistakes || [],
      notes: fields.notes || "",
      chartUrl: "",
      sample: true,
      session: fields.session || "",
      confluences: fields.confluences || [],
      exitReason: fields.exitReason || "",
      grade: fields.grade || "",
      backtest: fields.backtest || "",
      emotionBefore: fields.emotionBefore || "",
      emotionDuring: fields.emotionDuring || ""
    };
  }

  function finishSampleTrade(raw) {
    var norm = normalizeTrade(raw);
    if (!norm.ok) throw new Error(norm.errors.join("; "));
    norm.trade.summary = guideApi.writeTradeSummary(norm.trade);
    norm.trade.summaryEdited = false;
    return norm.trade;
  }

  function sampleJournal(nowIso, createIdFn) {
    var newId = createIdFn || createId;
    var today = String(nowIso).slice(0, 10);
    var trades = [
      sampleTrade(newId(), addDays(today, -4), "09:35", {
        symbol: "MNQ", side: "long", size: 2, entry: 21450, exit: 21470, stop: 21440, target: 21480, pointValue: 2,
        setup: "Opening range", tags: ["trend"], followedRules: true, emotions: ["Calm"], notes: "Sample trade. Waited for the open to break.",
        session: "ny-open", grade: "A", backtest: "50-plus", exitReason: "target", confluences: ["Trend aligned", "Key level"], emotionBefore: "Calm"
      }),
      sampleTrade(newId(), addDays(today, -3), "10:15", {
        symbol: "ES", side: "short", size: 1, entry: 5900, exit: 5912, stop: 5910, target: 5880, pointValue: 50,
        setup: "Failed breakout", tags: ["reversal"], followedRules: false, emotions: ["Anxious"], mistakes: ["Chased"],
        notes: "Sample trade. Entered late and the stop was too close.",
        session: "ny-open", grade: "D", backtest: "none", exitReason: "stop", emotionBefore: "Anxious"
      }),
      sampleTrade(newId(), addDays(today, -2), "11:00", {
        symbol: "NQ", side: "long", size: 1, entry: 21000, exit: 21025, stop: 20980, target: 21040, pointValue: 20,
        setup: "Opening range", tags: ["trend"], followedRules: true, emotions: ["Confident"], notes: "Sample trade. Held to the target.",
        session: "mid-morning", grade: "A", backtest: "50-plus", exitReason: "target", emotionBefore: "Confident"
      }),
      sampleTrade(newId(), addDays(today, -1), "13:40", {
        symbol: "MES", side: "short", size: 3, entry: 5905, exit: 5901, stop: 5910, target: 5895, pointValue: 5,
        setup: "Mean revert", tags: ["range"], followedRules: true, emotions: ["Calm"], notes: "Sample trade. Small fade back to the morning range.",
        session: "mid-day", grade: "B", backtest: "few", exitReason: "target", emotionBefore: "Calm"
      }),
      sampleTrade(newId(), today, "09:50", {
        symbol: "MNQ", side: "long", size: 1, entry: 21500, exit: 21496, stop: 21488, target: 21520, pointValue: 2,
        setup: "Opening range", tags: ["trend"], followedRules: false, emotions: ["Impatient"], mistakes: ["Early exit"],
        notes: "Sample trade. Scratched the idea before the stop.",
        session: "ny-open", grade: "C", backtest: "none", exitReason: "manual", emotionBefore: "Impatient"
      })
    ].map(finishSampleTrade);
    var notes = [
      {
        id: newId(),
        createdAt: addDays(today, -1) + "T14:00:00.000Z",
        updatedAt: addDays(today, -1) + "T20:00:00.000Z",
        date: addDays(today, -1),
        plan: "Sample plan. Trade the open only if MNQ holds the first five-minute range.",
        review: "Sample review. Took the fade on MES and skipped a chase on ES.",
        sample: true
      },
      {
        id: newId(),
        createdAt: today + "T13:00:00.000Z",
        updatedAt: today + "T13:00:00.000Z",
        date: today,
        plan: "Sample plan. One MNQ idea at the open. Stop goes in before the entry.",
        review: "",
        sample: true,
        planBias: "long",
        planLevels: "21500 / 21480",
        planMaxTrades: 1,
        planMaxLoss: 100,
        planFocus: ["A+ setups only", "Stop before entry"]
      }
    ].map(function (note) {
      var norm = normalizeNote(note);
      if (!norm.ok) throw new Error(norm.errors.join("; "));
      return norm.note;
    });
    return { schemaVersion: SCHEMA_VERSION, trades: trades, notes: notes, tombstones: [], backup: { lastBackupAt: null } };
  }

  function buildGuideTrade(guideInput, meta) {
    var source = guideInput || {};
    var input = {};
    Object.keys(source).forEach(function (key) { input[key] = source[key]; });
    if (input.pnlMode === "prices" && (input.computedPnl == null || input.computedPnl === "")) {
      var symbol = input.symbol === "other" ? input.symbolOther : input.symbol;
      input.computedPnl = calcPnlFromPrices({
        side: input.side,
        entry: input.entry,
        exit: input.exit,
        size: input.size || 1,
        pointValue: input.pointValue != null && input.pointValue !== "" ? input.pointValue : pointValueFor(symbol)
      });
    }
    var raw = guideApi.assembleGuideTrade(input, meta || {});
    var draft = normalizeTrade(raw);
    if (!draft.ok) return draft;
    var generated = guideApi.writeTradeSummary(draft.trade);
    if (source.summaryTouched && String(source.summary || "").trim()) {
      draft.trade.summary = String(source.summary);
      draft.trade.summaryEdited = String(source.summary) !== generated;
    } else {
      draft.trade.summary = generated;
      draft.trade.summaryEdited = false;
    }
    return draft;
  }

  function monthPad(n) { return String(n).padStart(2, "0"); }

  function monthKey(date) {
    return date.getUTCFullYear() + "-" + monthPad(date.getUTCMonth() + 1) + "-" + monthPad(date.getUTCDate());
  }

  function monthCell(date, inMonth, byDay, noteDays) {
    var key = monthKey(date);
    var bucket = byDay[key] || { net: 0, count: 0 };
    var tone = "";
    if (bucket.count) tone = bucket.net > 0 ? "win" : bucket.net < 0 ? "loss" : "flat";
    return {
      date: key,
      inMonth: inMonth,
      netPnl: bucket.count ? bucket.net : 0,
      count: bucket.count,
      tone: tone,
      hasNote: !!noteDays[key]
    };
  }

  function monthCalendar(trades, notes, year, month) {
    var y = Number(year);
    var m = Number(month);
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var summary = { netPnl: 0, tradeCount: 0, winDays: 0, lossDays: 0, flatDays: 0, winRate: null };
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12 || Math.round(m) !== m) {
      return { year: y, month: m, label: "", weeks: [], summary: summary };
    }
    var byDay = {};
    (Array.isArray(trades) ? trades : []).forEach(function (trade) {
      var day = String(trade && trade.tradedAt || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      if (!byDay[day]) byDay[day] = { net: 0, count: 0 };
      byDay[day].net = roundMoney(byDay[day].net + pnlOf(trade));
      byDay[day].count += 1;
    });
    var noteDays = {};
    (Array.isArray(notes) ? notes : []).forEach(function (note) {
      var day = String(note && note.date || "");
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) noteDays[day] = true;
    });
    var firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    var daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var cells = [];
    for (var lead = 0; lead < firstDow; lead++) {
      cells.push(monthCell(new Date(Date.UTC(y, m - 1, 1 - (firstDow - lead))), false, byDay, noteDays));
    }
    for (var day = 1; day <= daysIn; day++) {
      cells.push(monthCell(new Date(Date.UTC(y, m - 1, day)), true, byDay, noteDays));
    }
    var extra = 1;
    while (cells.length % 7 !== 0) {
      cells.push(monthCell(new Date(Date.UTC(y, m - 1, daysIn + extra)), false, byDay, noteDays));
      extra += 1;
    }
    var weeks = [];
    for (var index = 0; index < cells.length; index += 7) {
      var days = cells.slice(index, index + 7);
      var net = 0;
      var count = 0;
      days.forEach(function (item) {
        net += item.netPnl;
        count += item.count;
      });
      weeks.push({ days: days, netPnl: roundMoney(net), count: count });
    }
    cells.forEach(function (item) {
      if (!item.inMonth) return;
      summary.tradeCount += item.count;
      summary.netPnl = roundMoney(summary.netPnl + item.netPnl);
      if (!item.count) return;
      if (item.netPnl > 0) summary.winDays += 1;
      else if (item.netPnl < 0) summary.lossDays += 1;
      else summary.flatDays += 1;
    });
    var decided = summary.winDays + summary.lossDays;
    summary.winRate = decided ? summary.winDays / decided : null;
    return { year: y, month: m, label: months[m - 1] + " " + y, weeks: weeks, summary: summary };
  }

  /* Dashboard numbers from the same trades the rest of the journal uses.
     Scores are 0–100. Null means there is nothing to score.
     Win %: wins / all trades.
     Profit factor: 2.5 maps to 100. No losses is 100.
     Avg win/loss: average win ÷ average loss. 2.5 maps to 100. No losses is 100.
     Recovery factor: net P&L ÷ max daily drawdown. 5 maps to 100. No drawdown and a profit is 100.
     Max drawdown: 100 when the daily curve never leaves its peak, 0 when the hole is as large as the peak profit (or gross wins).
     Consistency: how evenly winning days share gross daily profit. One winning day is 0. Equal winning days are 100.
     TSC Score is the rounded average of the axes that have a score. */
  function clampScore(value) {
    if (!Number.isFinite(value)) return null;
    if (value < 0) return 0;
    if (value > 100) return 100;
    return Math.round(value);
  }

  function utcDayMs(day) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || "");
    if (!match) return null;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  function formatUtcDay(ms) {
    var date = new Date(ms);
    return date.getUTCFullYear() + "-" + monthPad(date.getUTCMonth() + 1) + "-" + monthPad(date.getUTCDate());
  }

  function tradeIsOpen(trade) {
    return !!(trade && (trade.open === true || trade.status === "open"));
  }

  function tradeIsJournaled(trade, predicate) {
    if (typeof predicate === "function") return !!predicate(trade);
    return !!(trade && trade.journaled === true);
  }

  function dashboardModel(trades, options) {
    var list = Array.isArray(trades) ? trades : [];
    var opts = options || {};
    var stats = computeStats(list);
    var start = Number(opts.startBalance);
    if (!Number.isFinite(start)) start = 0;
    var today = String(opts.today || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) today = formatUtcDay(Date.now());
    var grossWin = 0;
    var grossLoss = 0;
    var byDay = {};
    list.forEach(function (trade) {
      var pnl = pnlOf(trade);
      if (pnl > 0) grossWin += pnl;
      else if (pnl < 0) grossLoss += Math.abs(pnl);
      var day = String(trade && trade.tradedAt || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
      if (!byDay[day]) byDay[day] = { date: day, net: 0, count: 0, wins: 0, losses: 0, scratches: 0, journaled: 0 };
      var bucket = byDay[day];
      bucket.net = roundMoney(bucket.net + pnl);
      bucket.count += 1;
      if (pnl > 0) bucket.wins += 1;
      else if (pnl < 0) bucket.losses += 1;
      else bucket.scratches += 1;
      if (tradeIsJournaled(trade, opts.isJournaled)) bucket.journaled += 1;
    });
    grossWin = roundMoney(grossWin);
    grossLoss = roundMoney(grossLoss);
    var daily = Object.keys(byDay).sort().map(function (day) { return byDay[day]; });
    var cum = 0;
    var peak = 0;
    var maxDrawdown = 0;
    daily.forEach(function (day) {
      cum = roundMoney(cum + day.net);
      if (cum > peak) peak = cum;
      day.cum = cum;
      day.equity = roundMoney(start + cum);
      day.drawdown = roundMoney(cum - peak);
      var hole = roundMoney(peak - cum);
      if (hole > maxDrawdown) maxDrawdown = hole;
    });
    var winDays = 0;
    var lossDays = 0;
    var flatDays = 0;
    daily.forEach(function (day) {
      if (day.net > 0) winDays += 1;
      else if (day.net < 0) lossDays += 1;
      else flatDays += 1;
    });
    var daysTraded = winDays + lossDays + flatDays;
    var dayWinRate = daysTraded ? winDays / daysTraded : null;
    var recoveryFactor = null;
    if (stats.total) {
      if (maxDrawdown > 0) recoveryFactor = stats.netPnl / maxDrawdown;
      else if (stats.netPnl > 0) recoveryFactor = "infinite";
      else recoveryFactor = 0;
    }
    var avgRatio = null;
    if (stats.avgWin != null && stats.losses) avgRatio = stats.avgWin / Math.abs(stats.avgLoss);
    else if (stats.avgWin != null) avgRatio = "infinite";
    else if (stats.losses) avgRatio = 0;
    var winAbs = stats.avgWin != null ? stats.avgWin : 0;
    var lossAbs = stats.avgLoss != null ? Math.abs(stats.avgLoss) : 0;
    var winShare = winAbs + lossAbs > 0 ? winAbs / (winAbs + lossAbs) : null;
    var winScore = stats.total ? clampScore(stats.winRate * 100) : null;
    var pfScore = null;
    if (stats.profitFactor === "infinite") pfScore = 100;
    else if (typeof stats.profitFactor === "number") pfScore = clampScore(stats.profitFactor / 2.5 * 100);
    var avgScore = null;
    if (avgRatio === "infinite") avgScore = 100;
    else if (typeof avgRatio === "number") avgScore = clampScore(avgRatio / 2.5 * 100);
    var recoveryScore = null;
    if (recoveryFactor === "infinite") recoveryScore = 100;
    else if (typeof recoveryFactor === "number") recoveryScore = clampScore(Math.max(0, recoveryFactor) / 5 * 100);
    var drawdownScore = null;
    if (stats.total) {
      var reference = Math.max(peak, grossWin, maxDrawdown, 1);
      drawdownScore = clampScore(100 * (1 - Math.min(1, maxDrawdown / reference)));
    }
    var consistencyScore = null;
    if (stats.total) {
      var winningDays = daily.filter(function (day) { return day.net > 0; });
      var sumWins = 0;
      var bestDay = 0;
      winningDays.forEach(function (day) {
        sumWins += day.net;
        if (day.net > bestDay) bestDay = day.net;
      });
      sumWins = roundMoney(sumWins);
      if (winningDays.length < 2 || sumWins <= 0) consistencyScore = 0;
      else {
        var raw = bestDay / sumWins;
        var even = 1 / winningDays.length;
        consistencyScore = clampScore((1 - raw) / (1 - even) * 100);
      }
    }
    var axes = [
      { id: "win", label: "Win %", score: winScore },
      { id: "profitFactor", label: "Profit factor", score: pfScore },
      { id: "avg", label: "Avg win/loss", score: avgScore },
      { id: "recovery", label: "Recovery factor", score: recoveryScore },
      { id: "drawdown", label: "Max drawdown", score: drawdownScore },
      { id: "consistency", label: "Consistency", score: consistencyScore }
    ];
    var scored = axes.filter(function (axis) { return axis.score != null; });
    var tscScore = null;
    if (scored.length) {
      var totalScore = 0;
      scored.forEach(function (axis) { totalScore += axis.score; });
      tscScore = Math.round(totalScore / scored.length);
    }
    var todayBucket = byDay[today] || { count: 0, journaled: 0 };
    var recent = list.filter(function (trade) { return !tradeIsOpen(trade); }).slice().sort(function (a, b) {
      return compareTradeTime(b, a);
    }).slice(0, 12).map(function (trade) {
      return {
        id: trade.id,
        tradedAt: trade.tradedAt,
        symbol: trade.symbol || "",
        pnl: pnlOf(trade)
      };
    });
    var openPositions = list.filter(tradeIsOpen).map(function (trade) {
      return { id: trade.id, tradedAt: trade.tradedAt, symbol: trade.symbol || "", pnl: pnlOf(trade) };
    });
    return {
      empty: stats.total === 0,
      tradeCount: stats.total,
      netPnl: stats.netPnl,
      wins: stats.wins,
      losses: stats.losses,
      scratches: stats.scratches,
      winRate: stats.winRate,
      profitFactor: stats.profitFactor,
      grossWin: grossWin,
      grossLoss: grossLoss,
      avgWin: stats.avgWin,
      avgLoss: stats.avgLoss,
      avgRatio: avgRatio,
      winShare: winShare,
      dayWinRate: dayWinRate,
      winDays: winDays,
      lossDays: lossDays,
      flatDays: flatDays,
      daysTraded: daysTraded,
      best: stats.best,
      worst: stats.worst,
      streak: stats.streak,
      maxDrawdown: maxDrawdown,
      peakPnl: roundMoney(peak),
      recoveryFactor: recoveryFactor,
      axes: axes,
      tscScore: tscScore,
      daily: daily,
      heatmap: dashboardHeatmap(byDay, today),
      today: {
        date: today,
        trades: todayBucket.count,
        journaled: todayBucket.journaled,
        label: todayBucket.journaled + "/" + todayBucket.count
      },
      recent: recent,
      openPositions: openPositions,
      hasCashflows: false,
      cashflows: [],
      startBalance: start
    };
  }

  function dashboardHeatmap(byDay, today) {
    var endMs = utcDayMs(today);
    if (endMs == null) return { weeks: [], monthLabels: [], maxAbs: 0 };
    var endDow = new Date(endMs).getUTCDay();
    var startMs = endMs - (endDow + 17 * 7) * 86400000;
    var weeks = [];
    var monthLabels = [];
    var monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var lastLabel = "";
    var lastLabelAt = -99;
    var maxAbs = 0;
    var cursor = startMs;
    var weekIndex = 0;
    while (cursor <= endMs) {
      var column = [];
      var dayIndex;
      for (dayIndex = 0; dayIndex < 7; dayIndex++) {
        var ms = cursor + dayIndex * 86400000;
        var date = formatUtcDay(ms);
        var bucket = byDay[date];
        var net = bucket ? bucket.net : 0;
        var count = bucket ? bucket.count : 0;
        if (count && Math.abs(net) > maxAbs) maxAbs = Math.abs(net);
        column.push({ date: date, net: net, count: count, level: 0 });
        if (date.slice(8, 10) === "01") {
          var label = monthNames[new Date(ms).getUTCMonth()];
          if (weekIndex - lastLabelAt >= 2 && label !== lastLabel) {
            monthLabels.push({ index: weekIndex, label: label });
            lastLabel = label;
            lastLabelAt = weekIndex;
          }
        }
      }
      weeks.push(column);
      cursor += 7 * 86400000;
      weekIndex += 1;
    }
    weeks.forEach(function (column) {
      column.forEach(function (cell) {
        if (!cell.count) cell.level = 0;
        else if (!(maxAbs > 0)) cell.level = 1;
        else {
          var span = Math.abs(cell.net) / maxAbs;
          cell.level = span <= 0 ? 1 : span < 0.25 ? 1 : span < 0.5 ? 2 : span < 0.75 ? 3 : 4;
        }
      });
    });
    return { weeks: weeks, monthLabels: monthLabels, maxAbs: roundMoney(maxAbs) };
  }

  function serializeJournal(journal, options) {
    var copy = clone(journal);
    copy.app = APP_ID;
    if (options && options.exportedAt) copy.exportedAt = options.exportedAt;
    return JSON.stringify(copy, null, 2);
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    STORAGE_KEY: STORAGE_KEY,
    readCached: readCached,
    APP_ID: APP_ID,
    BACKUP_AFTER_DAYS: BACKUP_AFTER_DAYS,
    BACKUP_AFTER_TRADES: BACKUP_AFTER_TRADES,
    POINT_VALUES: POINT_VALUES,
    emptyJournal: emptyJournal,
    createId: createId,
    escapeHtml: escapeHtml,
    pointValueFor: pointValueFor,
    calcPnlFromPrices: calcPnlFromPrices,
    signedPnl: signedPnl,
    normalizeTrade: normalizeTrade,
    normalizeNote: normalizeNote,
    validateImport: validateImport,
    applyImport: applyImport,
    importPlan: importPlan,
    computeStats: computeStats,
    dashboardModel: dashboardModel,
    equitySeries: equitySeries,
    filterTrades: filterTrades,
    sortTrades: sortTrades,
    tradesToCsv: tradesToCsv,
    backupStatus: backupStatus,
    rememberBackup: rememberBackup,
    upsertTrade: upsertTrade,
    upsertNote: upsertNote,
    deleteRecord: deleteRecord,
    stripSamples: stripSamples,
    sampleJournal: sampleJournal,
    monthCalendar: monthCalendar,
    serializeJournal: serializeJournal,
    parseTagList: parseTagList,
    ENTRY_VERSION: guideApi.ENTRY_VERSION,
    WIZARD_STEPS: guideApi.WIZARD_STEPS,
    PLAN_FIELDS: guideApi.PLAN_FIELDS,
    SESSIONS: guideApi.SESSIONS,
    BACKTESTS: guideApi.BACKTESTS,
    CONFLUENCES: guideApi.CONFLUENCES,
    sessionClock: guideApi.sessionClock,
    sessionFromLocal: guideApi.sessionFromLocal,
    sessionTag: guideApi.sessionTag,
    inferGrade: guideApi.inferGrade,
    inferExitReason: guideApi.inferExitReason,
    sanitizeCustom: guideApi.sanitizeCustom,
    readCustomStore: guideApi.readCustomStore,
    addCustom: guideApi.addCustom,
    removeCustom: guideApi.removeCustom,
    equityMarks: equityMarks,
    equityTickIndexes: equityTickIndexes,
    phraseVariant: guideApi.phraseVariant,
    summarySeed: guideApi.summarySeed,
    writeTradeSummary: guideApi.writeTradeSummary,
    coachingTakeaway: guideApi.coachingTakeaway,
    dailyRecap: guideApi.dailyRecap,
    patternInsights: guideApi.patternInsights,
    weeklyInsights: guideApi.weeklyInsights,
    guidePlanText: guideApi.guidePlanText,
    buildGuideTrade: buildGuideTrade,
    COACH_KEY: "tsc-journal-coach-v1",
    CSV_MAP_KEY: "tsc-journal-csv-map-v1",
    parseBrokerCsv: function (text, options) {
      var opts = {};
      var source = options || {};
      Object.keys(source).forEach(function (key) { opts[key] = source[key]; });
      opts.pointValueFor = pointValueFor;
      return csvApi.parseBrokerCsv(text, opts);
    },
    dedupeBrokerTrades: csvApi.dedupeBrokerTrades,
    rootSymbol: csvApi.rootSymbol,
    materializeBrokerTrades: materializeBrokerTrades
  };

  function materializeBrokerTrades(drafts, meta) {
    var info = meta || {};
    var now = info.now;
    var makeId = info.createId || createId;
    var trades = [];
    var errors = [];
    (drafts || []).forEach(function (draft, index) {
      var norm = normalizeTrade({
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        tradedAt: draft.tradedAt,
        symbol: draft.symbol,
        side: draft.side,
        size: draft.size,
        entry: draft.entry,
        exit: draft.exit,
        pnl: draft.pnl,
        pnlMode: "manual",
        pointValue: draft.pointValue,
        setup: "",
        tags: [],
        followedRules: null,
        emotions: [],
        mistakes: [],
        notes: draft.contract && draft.contract !== draft.symbol ? "Imported contract " + draft.contract + "." : "",
        chartUrl: "",
        sample: false,
        needsReview: true,
        importHash: draft.importHash,
        importSource: draft.importSource,
        session: draft.session || (guideApi.sessionFromLocal(draft.tradedAt, info.timeZone).id),
        entryVersion: guideApi.ENTRY_VERSION
      });
      if (!norm.ok) errors.push("Trade " + (index + 1) + ": " + norm.errors[0]);
      else trades.push(norm.trade);
    });
    return { ok: errors.length === 0, trades: trades, errors: errors };
  }
});
