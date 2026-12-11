/* Recommended Challenge on the home page.
   Reads tsc-journal-v1, the same localStorage cache journal.js writes.
   When a Discord session is signed in, sync.js merges the cloud copy
   back into that key, so this file sees the synced journal without a
   network call. Tags, setups, mistake chips, and emotion chips live on
   each trade (tags, mistakes, brokenRules, emotions). Daily notes live
   on the notes list. Check-ins for the challenge itself are stored
   separately at tsc-home-challenge-v1. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscHomeChallenge = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { api.boot(document); });
    else api.boot(document);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var JOURNAL_KEY = "tsc-journal-v1";
  var PROGRESS_KEY = "tsc-home-challenge-v1";
  var IDS = ["revenge", "chase", "overtrade", "cutting", "journal"];

  var COPY = {
    revenge: {
      title: "Stand down after a loss",
      rule: "After a losing trade, stop for the rest of the session. Do not try to make it back."
    },
    chase: {
      title: "Wait for confirmation",
      rule: "Each day, skip the first impulse entry. Take the trade only after your setup confirms."
    },
    overtrade: {
      title: "Cap the trade count",
      rule: "Stop after two trades for the next 5 sessions, even when the next setup looks obvious."
    },
    cutting: {
      title: "Let the plan play out",
      rule: "Leave the stop and the target where you planned them. Do not cut a winner early or widen a stop."
    },
    journal: {
      title: "Journal every trade",
      rule: "Journal every trade for 5 sessions. Write one line on the trade, or a daily note, before you leave the desk."
    }
  };

  /* family keeps one record from scoring twice for the same idea.
     The quoted evidence uses the exact word that matched. */
  var REVENGE_PATTERNS = [
    { re: /\brevenge\b/, family: "revenge", strong: true },
    { re: /\btilted\b/, family: "tilt", strong: true },
    { re: /\btilt\b/, family: "tilt", strong: true },
    { re: /\bmake it back\b/, family: "makeup", strong: true },
    { re: /\bget it back\b/, family: "makeup", strong: true },
    { re: /\bforced\b/, family: "forced", strong: false }
  ];

  var CHASE_PATTERNS = [
    { re: /\bfomo\b/, family: "fomo", strong: true },
    { re: /\bchased\b/, family: "chase", strong: true },
    { re: /\bchasing\b/, family: "chase", strong: true },
    { re: /\bchase\b/, family: "chase", strong: true },
    { re: /\bjumped in\b/, family: "jumped", strong: true },
    { re: /\bno confirmation\b/, family: "confirm", strong: true },
    { re: /\bentered early\b/, family: "early", strong: true },
    { re: /\bearly entry\b/, family: "early", strong: true },
    { re: /\btoo early\b/, family: "early", strong: true },
    { re: /\bearly\b/, family: "early", strong: false },
    { re: /\bincomplete\b/, family: "incomplete", strong: false },
    { re: /\bmissed\b/, family: "missed", strong: false }
  ];

  var OVERTRADE_PATTERNS = [
    { re: /\bovertraded\b/, family: "over", strong: true },
    { re: /\bovertrading\b/, family: "over", strong: true },
    { re: /\bovertrade\b/, family: "over", strong: true },
    { re: /\btoo many\b/, family: "many", strong: true }
  ];

  var CUTTING_PATTERNS = [
    { re: /\bcutting early\b/, family: "cut", strong: true },
    { re: /\bcut early\b/, family: "cut", strong: true },
    { re: /\bearly exits?\b/, family: "cut", strong: true },
    { re: /\bcutting (?:a |the )?winners?\b/, family: "cut", strong: true },
    { re: /\bcut (?:a |the )?winners?\b/, family: "cut", strong: true },
    { re: /\bmoving (?:the |my )?stops?\b/, family: "stop", strong: true },
    { re: /\bmoved (?:the |my )?stops?\b/, family: "stop", strong: true },
    { re: /\bwidened (?:the |my )?stops?\b/, family: "widen", strong: true },
    { re: /\bscared\b/, family: "scared", strong: false },
    { re: /\bhesitated\b/, family: "hesitate", strong: false },
    { re: /\bhesitating\b/, family: "hesitate", strong: false },
    { re: /\bhesitate\b/, family: "hesitate", strong: false }
  ];

  function storage() {
    try { return (typeof globalThis !== "undefined" ? globalThis : window).localStorage; }
    catch (err) { return null; }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function isoDay(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, "0");
    var d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function addDays(iso, days) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return "";
    var date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    date.setDate(date.getDate() + days);
    return isoDay(date);
  }

  function dayOf(trade) {
    var match = /^(\d{4}-\d{2}-\d{2})/.exec(String(trade && trade.tradedAt || ""));
    return match ? match[1] : "";
  }

  function joinList(value) {
    if (Array.isArray(value)) {
      return value.map(function (item) { return item == null ? "" : String(item); }).join(" ");
    }
    if (value == null || typeof value === "object") return "";
    return String(value);
  }

  function flattenAnswers(answers) {
    if (!answers || typeof answers !== "object" || Array.isArray(answers)) return "";
    var bits = [];
    Object.keys(answers).forEach(function (key) {
      var value = answers[key];
      if (Array.isArray(value)) bits.push(joinList(value));
      else if (value != null && typeof value !== "object") bits.push(String(value));
    });
    return bits.join(" ");
  }

  function normalizeBlob(parts) {
    return parts.map(function (part) { return part == null ? "" : String(part); }).join(" \n ").replace(/-/g, " ").toLowerCase();
  }

  function scrubNegatives(text) {
    return String(text || "").replace(/\b(?:no|not|dont|don't|didn't|didnt|did not|do not|without|avoid|never|wasn't|wasnt)\s+(?:a\s+|any\s+|the\s+|my\s+)?(?:revenge(?:\s+trades?)?|tilt(?:ed)?|fomo|chas(?:e|ed|ing)|overtrad(?:e|ed|ing|es)?)\b/g, " ");
  }

  function tradeText(trade) {
    return scrubNegatives(normalizeBlob([
      trade.notes, trade.summary, trade.setup, trade.exitReason,
      trade.emotionBefore, trade.emotionDuring,
      joinList(trade.tags), joinList(trade.mistakes), joinList(trade.brokenRules),
      joinList(trade.emotions), flattenAnswers(trade.answers)
    ]));
  }

  function noteText(note) {
    return scrubNegatives(normalizeBlob([
      note.plan, note.review, note.recap, note.checkinLesson, note.planLevels, joinList(note.planFocus)
    ]));
  }

  function noteHasText(note) {
    return normalizeBlob([
      note.plan, note.review, note.recap, note.checkinLesson, note.planLevels, joinList(note.planFocus)
    ]).trim().length > 0;
  }

  function chaseText(text) {
    return String(text || "")
      .replace(/\bcut(?:ting)? early\b/g, " ")
      .replace(/\bearly exits?\b/g, " ")
      .replace(/\b(?:exited|exit) early\b/g, " ")
      .replace(/\bcut(?:ting)? (?:a |the )?winners?\b/g, " ");
  }

  function readJournal(store) {
    var box = store || storage();
    var empty = { trades: [], notes: [], tombstones: [] };
    if (!box) return empty;
    try {
      var raw = box.getItem(JOURNAL_KEY);
      if (!raw) return empty;
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object" || Array.isArray(data)) return empty;
      return {
        trades: Array.isArray(data.trades) ? data.trades : [],
        notes: Array.isArray(data.notes) ? data.notes : [],
        tombstones: Array.isArray(data.tombstones) ? data.tombstones : []
      };
    } catch (err) {
      return empty;
    }
  }

  function liveLists(journal) {
    var dead = {};
    var tombs = journal && Array.isArray(journal.tombstones) ? journal.tombstones : [];
    tombs.forEach(function (tomb) {
      if (tomb && tomb.id) dead[String(tomb.id)] = true;
    });
    var trades = [];
    var notes = [];
    (journal && Array.isArray(journal.trades) ? journal.trades : []).forEach(function (trade) {
      if (!trade || typeof trade !== "object" || Array.isArray(trade)) return;
      if (trade.id && dead[String(trade.id)]) return;
      trades.push(trade);
    });
    (journal && Array.isArray(journal.notes) ? journal.notes : []).forEach(function (note) {
      if (!note || typeof note !== "object" || Array.isArray(note)) return;
      if (note.id && dead[String(note.id)]) return;
      notes.push(note);
    });
    return { trades: trades, notes: notes };
  }

  function selectRecent(trades, notes, today) {
    var sortedTrades = trades.slice().sort(function (a, b) {
      return String(b.tradedAt || "").localeCompare(String(a.tradedAt || ""));
    });
    var cutoff = addDays(today, -21);
    var inWindow = sortedTrades.filter(function (trade) {
      var day = dayOf(trade);
      return day && cutoff && day >= cutoff;
    });
    var usedTrades = inWindow.length >= 8 ? inWindow : sortedTrades.slice(0, 40);
    var earliest = "";
    usedTrades.forEach(function (trade) {
      var day = dayOf(trade);
      if (day && (!earliest || day < earliest)) earliest = day;
    });
    var noteFloor = earliest && cutoff && earliest < cutoff ? earliest : cutoff;
    var sortedNotes = notes.slice().sort(function (a, b) {
      return String(b.date || "").localeCompare(String(a.date || ""));
    });
    var usedNotes = sortedNotes.filter(function (note) {
      var day = String(note && note.date || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(day) && noteFloor && day >= noteFloor;
    });
    if (!usedNotes.length) usedNotes = sortedNotes.slice(0, 30);
    return { trades: usedTrades, notes: usedNotes };
  }

  function recordsFrom(trades, notes) {
    var records = [];
    trades.forEach(function (trade) {
      records.push({ kind: "trade", trade: trade, text: tradeText(trade) });
    });
    notes.forEach(function (note) {
      var text = noteText(note);
      if (!text.trim()) return;
      records.push({ kind: "note", note: note, text: text });
    });
    return records;
  }

  function scan(records, patterns, textOf) {
    var tally = {};
    records.forEach(function (record) {
      var text = textOf ? textOf(record) : record.text;
      var matchedFamily = {};
      patterns.forEach(function (pattern) {
        var family = pattern.family || pattern.label;
        if (matchedFamily[family]) return;
        var match = text.match(pattern.re);
        if (!match) return;
        matchedFamily[family] = true;
        var surface = String(match[0]).replace(/\s+/g, " ").toLowerCase();
        if (!tally[surface]) tally[surface] = { label: surface, count: 0, strong: false };
        tally[surface].count += 1;
        if (pattern.strong) tally[surface].strong = true;
      });
    });
    return Object.keys(tally).map(function (key) { return tally[key]; });
  }

  function languageQualifies(hits) {
    var strong = 0;
    var weak = 0;
    hits.forEach(function (hit) {
      if (hit.strong) strong += hit.count;
      else weak += hit.count;
    });
    return strong >= 1 || weak >= 2;
  }

  function languagePoints(hits) {
    var points = 0;
    hits.forEach(function (hit) {
      points += Math.min(hit.count, 5) * (hit.strong ? 3 : 1);
    });
    return points;
  }

  function keywordBullet(hits) {
    var top = hits.slice().sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      if (a.label < b.label) return -1;
      if (a.label > b.label) return 1;
      return 0;
    }).slice(0, 2);
    if (!top.length) return "";
    if (top.length === 1) {
      var one = top[0];
      return "Notes and tags mention \"" + one.label + "\" in " + one.count + " " + (one.count === 1 ? "entry" : "entries") + ".";
    }
    return "Notes and tags mention \"" + top[0].label + "\" (" + top[0].count + ") and \"" + top[1].label + "\" (" + top[1].count + ").";
  }

  function pushEvidence(list, text) {
    if (!text || list.length >= 2) return;
    list.push(text);
  }

  function pnlNumber(trade) {
    var pnl = trade && trade.pnl;
    if (typeof pnl === "number" && Number.isFinite(pnl)) return pnl;
    if (typeof pnl === "string" && /^-?\d+(\.\d+)?$/.test(pnl.trim())) return Number(pnl.trim());
    return null;
  }

  function outcome(trade) {
    var pnl = pnlNumber(trade);
    if (pnl != null) {
      if (pnl > 0) return "win";
      if (pnl < 0) return "loss";
      return "flat";
    }
    var result = String(trade && trade.result || "").toLowerCase();
    if (result === "win" || result === "loss") return result;
    if (result === "breakeven") return "flat";
    return "unknown";
  }

  function numberOrNull(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number(value.trim());
    return null;
  }

  function formatMoney(value) {
    var n = Math.round(Number(value) * 100) / 100;
    if (!Number.isFinite(n)) return "$0";
    var sign = n < 0 ? "-" : n > 0 ? "+" : "";
    var abs = Math.abs(n);
    var text = Math.abs(abs - Math.round(abs)) < 0.001 ? String(Math.round(abs)) : abs.toFixed(2);
    return sign + "$" + text;
  }

  function mean(values) {
    var sum = 0;
    values.forEach(function (value) { sum += value; });
    return Math.round((sum / values.length) * 100) / 100;
  }

  function byDay(trades) {
    var map = {};
    var order = [];
    trades.forEach(function (trade) {
      var day = dayOf(trade);
      if (!day) return;
      if (!map[day]) {
        map[day] = [];
        order.push(day);
      }
      map[day].push(trade);
    });
    return order.map(function (day) {
      var list = map[day].slice().sort(function (a, b) {
        return String(a.tradedAt || "").localeCompare(String(b.tradedAt || ""));
      });
      return { day: day, trades: list };
    });
  }

  function lossClusters(days) {
    var hitDays = 0;
    var followLosses = 0;
    days.forEach(function (bucket) {
      var sawLoss = false;
      var dayHit = false;
      bucket.trades.forEach(function (trade) {
        var kind = outcome(trade);
        if (kind === "unknown") return;
        if (sawLoss && kind === "loss") {
          followLosses += 1;
          dayHit = true;
        }
        if (kind === "loss") sawLoss = true;
      });
      if (dayHit) hitDays += 1;
    });
    return { days: hitDays, followLosses: followLosses };
  }

  function clusterBullet(stats) {
    if (!stats || stats.days < 2) return "";
    var dayWord = stats.days === 1 ? "day" : "days";
    var line = "On " + stats.days + " " + dayWord + ", a losing trade was followed by another loss the same day";
    if (stats.followLosses !== stats.days) line += " (" + stats.followLosses + " follow-up losses)";
    return line + ".";
  }

  function dayNet(bucket) {
    var net = 0;
    var known = 0;
    bucket.trades.forEach(function (trade) {
      var pnl = pnlNumber(trade);
      if (pnl == null) return;
      known += 1;
      net += pnl;
    });
    if (!known) return null;
    return Math.round(net * 100) / 100;
  }

  function decidedStats(rows) {
    var wins = 0;
    var decided = 0;
    rows.forEach(function (row) {
      row.trades.forEach(function (trade) {
        var kind = outcome(trade);
        if (kind !== "win" && kind !== "loss") return;
        decided += 1;
        if (kind === "win") wins += 1;
      });
    });
    return { wins: wins, decided: decided };
  }

  function compareLoad(days) {
    var busy = [];
    var selective = [];
    days.forEach(function (bucket) {
      var net = dayNet(bucket);
      if (net == null) return;
      var row = { count: bucket.trades.length, net: net, trades: bucket.trades };
      if (row.count >= 4) busy.push(row);
      else if (row.count >= 1 && row.count <= 2) selective.push(row);
    });
    if (busy.length < 2 || selective.length < 2) return null;
    var busyAvg = mean(busy.map(function (row) { return row.net; }));
    var selAvg = mean(selective.map(function (row) { return row.net; }));
    var dollar = Math.round((selAvg - busyAvg) * 100) / 100;
    var busyDec = decidedStats(busy);
    var selDec = decidedStats(selective);
    var rateGap = busyDec.decided >= 4 && selDec.decided >= 4 &&
      (selDec.wins / selDec.decided) - (busyDec.wins / busyDec.decided) >= 0.25;
    var dollarGap = dollar >= 25 || (busyAvg < 0 && selAvg >= 0 && dollar >= 10);
    if (!dollarGap && !rateGap) return null;
    return {
      busyDays: busy.length,
      selDays: selective.length,
      busyAvg: busyAvg,
      selAvg: selAvg,
      dollarGap: dollarGap,
      rateGap: rateGap,
      busyWins: busyDec.wins,
      busyDecided: busyDec.decided,
      selWins: selDec.wins,
      selDecided: selDec.decided
    };
  }

  function loadBullet(cmp) {
    if (!cmp) return "";
    if (cmp.dollarGap) {
      return cmp.busyDays + " days with 4 or more trades averaged " + formatMoney(cmp.busyAvg) +
        ". " + cmp.selDays + " days with 1-2 trades averaged " + formatMoney(cmp.selAvg) + ".";
    }
    if (cmp.rateGap) {
      return "Trades on days with 4 or more trades won " + cmp.busyWins + " of " + cmp.busyDecided +
        ". Trades on days with 1-2 trades won " + cmp.selWins + " of " + cmp.selDecided + ".";
    }
    return "";
  }

  function rewardRatio(trade) {
    var entry = numberOrNull(trade.entry);
    var stop = numberOrNull(trade.stop);
    var exit = numberOrNull(trade.exit);
    var target = numberOrNull(trade.target);
    if (entry == null || stop == null || exit == null) return null;
    var risk = Math.abs(entry - stop);
    if (!(risk > 0)) return null;
    var shortSide = String(trade.side || "").toLowerCase() === "short";
    var favorable = shortSide ? entry - exit : exit - entry;
    var planned = null;
    if (target != null) {
      var reward = shortSide ? entry - target : target - entry;
      planned = reward / risk;
    }
    return { realized: favorable / risk, planned: planned };
  }

  function cutShortCount(trades) {
    var count = 0;
    trades.forEach(function (trade) {
      if (outcome(trade) !== "win") return;
      var ratio = rewardRatio(trade);
      if (!ratio || ratio.planned == null) return;
      if (ratio.planned >= 1 && ratio.realized < 0.5) count += 1;
    });
    return count;
  }

  function skewStats(trades) {
    var wins = [];
    var losses = [];
    trades.forEach(function (trade) {
      var pnl = pnlNumber(trade);
      if (pnl == null || pnl === 0) return;
      if (pnl > 0) wins.push(pnl);
      else losses.push(Math.abs(pnl));
    });
    if (wins.length < 3 || losses.length < 3) return null;
    var avgW = mean(wins);
    var avgL = mean(losses);
    if (!(avgL > 0) || avgW >= avgL * 0.6) return null;
    return { avgW: avgW, avgL: avgL, wins: wins.length, losses: losses.length, severe: wins.length >= 4 && losses.length >= 4 && avgW < avgL * 0.5 };
  }

  function skewBullet(skew) {
    if (!skew) return "";
    return "Winning trades averaged " + formatMoney(skew.avgW) + " (" + skew.wins + " " + (skew.wins === 1 ? "trade" : "trades") +
      "). Losing trades averaged -$" + formatLoss(skew.avgL) + " (" + skew.losses + " " + (skew.losses === 1 ? "trade" : "trades") + ").";
  }

  function formatLoss(value) {
    var abs = Math.abs(Number(value));
    var rounded = Math.round(abs * 100) / 100;
    return Math.abs(rounded - Math.round(rounded)) < 0.001 ? String(Math.round(rounded)) : rounded.toFixed(2);
  }

  function cutBullet(count) {
    if (!count) return "";
    var noun = count === 1 ? "winning trade was" : "winning trades were";
    return count + " " + noun + " closed before half the planned reward.";
  }

  function coverageOf(trades, notes) {
    var noteDays = {};
    notes.forEach(function (note) {
      if (!noteHasText(note)) return;
      var day = String(note.date || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day)) noteDays[day] = true;
    });
    var written = 0;
    trades.forEach(function (trade) {
      var own = String(trade.notes || "").trim() || String(trade.summary || "").trim();
      if (own || noteDays[dayOf(trade)]) written += 1;
    });
    return { trades: trades.length, written: written, dailyNotes: Object.keys(noteDays).length };
  }

  function journalBullet(coverage) {
    var trades = coverage.trades;
    var written = coverage.written;
    var tradeWord = trades === 1 ? "trade" : "trades";
    var tail = written === 0
      ? "none have a trade note, a summary, or a daily journal note on that day."
      : "only " + written + " " + (written === 1 ? "has" : "have") + " a trade note, a summary, or a daily journal note on that day.";
    return trades + " recent " + tradeWord + ", and " + tail;
  }

  function makeChallenge(id, score, evidence) {
    var copy = COPY[id];
    return {
      id: id,
      title: copy.title,
      rule: copy.rule,
      score: score,
      order: IDS.indexOf(id),
      evidence: evidence.slice(0, 2)
    };
  }

  function analyze(journal, now) {
    var clock = now instanceof Date && !isNaN(now.getTime()) ? now : new Date();
    var today = isoDay(clock);
    var live = liveLists(journal);
    var anyNote = live.notes.some(noteHasText);
    if (!live.trades.length && !anyNote) {
      return { empty: true, challenges: [], evidence: [] };
    }
    var recent = selectRecent(live.trades, live.notes, today);
    var records = recordsFrom(recent.trades, recent.notes);
    var days = byDay(recent.trades);
    var challenges = [];

    var revengeHits = scan(records, REVENGE_PATTERNS);
    var clusters = lossClusters(days);
    var revengeEvidence = [];
    pushEvidence(revengeEvidence, clusterBullet(clusters));
    pushEvidence(revengeEvidence, keywordBullet(revengeHits));
    if (revengeEvidence.length && (languageQualifies(revengeHits) || clusters.days >= 2)) {
      var revengeScore = languagePoints(revengeHits) + (clusters.days >= 2 ? 8 + Math.min(clusters.days, 5) : 0);
      challenges.push(makeChallenge("revenge", revengeScore, revengeEvidence));
    }

    var chaseHits = scan(records, CHASE_PATTERNS, function (record) { return chaseText(record.text); });
    var chaseEvidence = [];
    pushEvidence(chaseEvidence, keywordBullet(chaseHits));
    if (chaseEvidence.length && languageQualifies(chaseHits)) {
      challenges.push(makeChallenge("chase", languagePoints(chaseHits), chaseEvidence));
    }

    var overHits = scan(records, OVERTRADE_PATTERNS);
    var load = compareLoad(days);
    var overEvidence = [];
    pushEvidence(overEvidence, loadBullet(load));
    pushEvidence(overEvidence, keywordBullet(overHits));
    if (overEvidence.length && (languageQualifies(overHits) || load)) {
      challenges.push(makeChallenge("overtrade", languagePoints(overHits) + (load ? 12 : 0), overEvidence));
    }

    var cutHits = scan(records, CUTTING_PATTERNS);
    var cutCount = cutShortCount(recent.trades);
    var skew = skewStats(recent.trades);
    var cutLanguage = languageQualifies(cutHits);
    var cutBehavior = cutCount >= 2 || (skew && (cutLanguage || cutCount >= 1 || skew.severe));
    var cutEvidence = [];
    if (cutCount >= 2 || (cutCount >= 1 && !keywordBullet(cutHits))) pushEvidence(cutEvidence, cutBullet(cutCount));
    pushEvidence(cutEvidence, keywordBullet(cutHits));
    pushEvidence(cutEvidence, skew && (cutLanguage || cutCount >= 1 || skew.severe) ? skewBullet(skew) : "");
    if (cutEvidence.length && (cutLanguage || cutBehavior)) {
      var cutScore = languagePoints(cutHits) + (cutCount >= 2 ? 8 : 0) + (skew && cutBehavior ? 6 : 0);
      challenges.push(makeChallenge("cutting", cutScore, cutEvidence));
    }

    challenges.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.order - b.order;
    });

    var coverage = coverageOf(recent.trades, recent.notes);
    var sparse = coverage.trades >= 3 && coverage.written * 2 < coverage.trades;
    if (sparse) challenges.push(makeChallenge("journal", 1, [journalBullet(coverage)]));

    if (!challenges.length) {
      return { empty: false, challenges: [], evidence: quietEvidence(recent.trades, recent.notes) };
    }
    return { empty: false, challenges: challenges, evidence: [] };
  }

  function quietEvidence(trades, notes) {
    var parts = [];
    if (trades.length) parts.push(trades.length + " saved " + (trades.length === 1 ? "trade" : "trades"));
    var noteCount = notes.filter(noteHasText).length;
    if (noteCount) parts.push(noteCount + " daily " + (noteCount === 1 ? "note" : "notes"));
    var lead = parts.length ? parts.join(" and ") : "The recent journal";
    return [lead + " in the recent journal. None of the habit leaks showed up in the notes, tags, or results."];
  }

  function cleanDays(value) {
    var days = [false, false, false, false, false];
    if (!Array.isArray(value)) return days;
    for (var i = 0; i < 5; i++) days[i] = value[i] === true;
    return days;
  }

  function knownId(id) {
    return IDS.indexOf(id) !== -1;
  }

  function emptyProgress() {
    return { selectedId: "", byId: {} };
  }

  function normalizeProgress(raw) {
    var progress = emptyProgress();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return progress;
    if (knownId(raw.selectedId)) progress.selectedId = raw.selectedId;
    var byId = raw.byId && typeof raw.byId === "object" && !Array.isArray(raw.byId) ? raw.byId : {};
    IDS.forEach(function (id) {
      var row = byId[id];
      if (!row || typeof row !== "object" || Array.isArray(row)) return;
      progress.byId[id] = { started: row.started === true, days: cleanDays(row.days) };
    });
    return progress;
  }

  function readProgress(store) {
    var box = store || storage();
    if (!box) return emptyProgress();
    try { return normalizeProgress(JSON.parse(box.getItem(PROGRESS_KEY) || "null")); }
    catch (err) { return emptyProgress(); }
  }

  function writeProgress(store, progress) {
    var box = store || storage();
    if (!box) return;
    try { box.setItem(PROGRESS_KEY, JSON.stringify(normalizeProgress(progress))); }
    catch (err) { /* private mode still shows the click until reload */ }
  }

  function cloneProgress(progress) {
    return normalizeProgress(JSON.parse(JSON.stringify(normalizeProgress(progress))));
  }

  function applyAction(progress, action, challengeId, ids) {
    var next = cloneProgress(progress);
    var list = Array.isArray(ids) ? ids.filter(knownId) : [];
    if (action === "another") {
      if (list.length < 2) return next;
      var current = list.indexOf(next.selectedId);
      if (current < 0) current = list.indexOf(challengeId);
      if (current < 0) current = 0;
      next.selectedId = list[(current + 1) % list.length];
      return next;
    }
    if (!knownId(challengeId)) return next;
    next.selectedId = challengeId;
    if (!next.byId[challengeId]) next.byId[challengeId] = { started: false, days: cleanDays([]) };
    var row = next.byId[challengeId];
    if (action === "start") {
      row.started = true;
      return next;
    }
    var day = /^day-([0-4])$/.exec(action || "");
    if (day && row.started) row.days[Number(day[1])] = !row.days[Number(day[1])];
    return next;
  }

  function activeIndex(challenges, selectedId) {
    for (var i = 0; i < challenges.length; i++) {
      if (challenges[i].id === selectedId) return i;
    }
    return 0;
  }

  function shownChallenge(model, progress) {
    if (!model || !model.challenges || !model.challenges.length) return null;
    return model.challenges[activeIndex(model.challenges, progress && progress.selectedId)];
  }

  function li(text) {
    return "<li>" + escapeHtml(text) + "</li>";
  }

  function emptyHtml() {
    return [
      '<span class="level">Journal</span>',
      "<h3>Unlock a tailored challenge</h3>",
      '<p class="hub-challenge-rule">Log a few trades or daily journal notes in the journal. This page reads them on this device and recommends a 5-day habit.</p>',
      '<div class="hub-actions">',
      '<a href="journal/#log">Log a trade</a>',
      '<a href="journal/#journal">Daily journal</a>',
      "</div>"
    ].join("");
  }

  function quietHtml(model) {
    var evidence = model && model.evidence ? model.evidence : [];
    return [
      '<span class="level">5-day habit</span>',
      "<h3>No habit leak stood out</h3>",
      '<p class="hub-challenge-rule">Keep logging trades and daily notes. A 5-day challenge shows up when a pattern is actually in the journal.</p>',
      evidence.length ? '<p class="hub-challenge-kicker">Why this was picked</p><ul class="hub-challenge-why">' + evidence.map(li).join("") + "</ul>" : "",
      '<p class="hub-challenge-foot">From your journal on this device.</p>'
    ].join("");
  }

  function daysHtml(days) {
    return days.map(function (on, index) {
      return '<button type="button" class="hub-challenge-day" data-challenge-action="day-' + index + '" aria-pressed="' +
        (on ? "true" : "false") + '">Day ' + (index + 1) + "</button>";
    }).join("");
  }

  function challengeHtml(challenge, row, index, total) {
    var rank = total > 1 ? '<span class="hub-challenge-rank">Suggestion ' + (index + 1) + " of " + total + "</span>" : "";
    var done = 0;
    row.days.forEach(function (on) { if (on) done += 1; });
    var track = row.started
      ? '<div class="hub-challenge-track" role="group" aria-label="5-day check-in">' + daysHtml(row.days) + "</div>" +
        '<p class="hub-challenge-count">' + done + " of 5 days checked in</p>"
      : '<button type="button" class="hub-challenge-start" data-challenge-action="start">Start challenge</button>';
    var another = total > 1
      ? '<button type="button" class="hub-challenge-next" data-challenge-action="another">Show another suggestion</button>'
      : "";
    return [
      '<div class="hub-challenge-top">',
      '<span class="level">5-day habit</span>',
      rank,
      "</div>",
      "<h3>" + escapeHtml(challenge.title) + "</h3>",
      '<p class="hub-challenge-rule">' + escapeHtml(challenge.rule) + "</p>",
      '<p class="hub-challenge-kicker">Why this was picked</p>',
      '<ul class="hub-challenge-why">' + challenge.evidence.map(li).join("") + "</ul>",
      track,
      another,
      '<p class="hub-challenge-foot">From your journal on this device.</p>'
    ].join("");
  }

  function renderHtml(model, progress) {
    if (!model || model.empty) return emptyHtml();
    if (!model.challenges || !model.challenges.length) return quietHtml(model);
    var challenge = shownChallenge(model, progress);
    var row = progress && progress.byId && progress.byId[challenge.id]
      ? progress.byId[challenge.id]
      : { started: false, days: cleanDays([]) };
    var index = activeIndex(model.challenges, challenge.id);
    return challengeHtml(challenge, { started: row.started === true, days: cleanDays(row.days) }, index, model.challenges.length);
  }

  function announcement(action, progress, id) {
    if (action === "start") return "Challenge started. Mark each day when you keep the rule.";
    if (action === "another") return "Showing another suggestion.";
    var day = /^day-([0-4])$/.exec(action || "");
    if (!day) return "";
    var on = progress.byId[id] && progress.byId[id].days[Number(day[1])];
    var label = "Day " + (Number(day[1]) + 1);
    return on ? label + " marked done." : label + " cleared.";
  }

  function boot(doc) {
    var page = doc || (typeof document !== "undefined" ? document : null);
    if (!page || typeof page.getElementById !== "function") return;
    var root = page.getElementById("hub-challenge");
    if (!root || root.getAttribute("data-challenge-ready") === "1") return;
    root.setAttribute("data-challenge-ready", "1");
    var status = page.getElementById("hub-challenge-status");
    var memory = readProgress(storage());

    function modelNow() {
      try { return analyze(readJournal(storage()), new Date()); }
      catch (err) { return { empty: true, challenges: [], evidence: [] }; }
    }

    function paint(announce) {
      var model = modelNow();
      var focus = page.activeElement && page.activeElement.getAttribute && root.contains(page.activeElement)
        ? page.activeElement.getAttribute("data-challenge-action")
        : "";
      root.innerHTML = renderHtml(model, memory);
      var state = model.empty ? "empty" : (model.challenges.length ? "active" : "quiet");
      root.setAttribute("data-challenge-state", state);
      var shown = shownChallenge(model, memory);
      root.setAttribute("data-challenge-id", shown ? shown.id : "");
      if (focus) {
        var again = root.querySelector('[data-challenge-action="' + focus + '"]');
        if (again && again.focus) again.focus();
      }
      if (announce && status) status.textContent = announce;
    }

    root.addEventListener("click", function (event) {
      var target = event.target;
      var button = target && target.closest ? target.closest("[data-challenge-action]") : null;
      if (!button || !root.contains(button)) return;
      var action = button.getAttribute("data-challenge-action") || "";
      var model = modelNow();
      var shown = shownChallenge(model, memory);
      if (!shown) return;
      var ids = model.challenges.map(function (item) { return item.id; });
      memory = applyAction(memory, action, shown.id, ids);
      writeProgress(storage(), memory);
      paint(announcement(action, memory, memory.selectedId || shown.id));
    });

    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("storage", function (event) {
        if (event && event.key && event.key !== JOURNAL_KEY && event.key !== PROGRESS_KEY) return;
        memory = readProgress(storage());
        paint("");
      });
    }

    paint("");
  }

  return {
    JOURNAL_KEY: JOURNAL_KEY,
    PROGRESS_KEY: PROGRESS_KEY,
    analyze: analyze,
    readJournal: readJournal,
    readProgress: readProgress,
    applyAction: applyAction,
    renderHtml: renderHtml,
    boot: boot
  };
});
