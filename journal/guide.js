/* Guided journal copy: wizard steps, summaries, coaching, recaps, insights.
   Deterministic templates only. No network and no model.

   Add a later question by pushing a step onto WIZARD_STEPS.
   kind "choice" or "multi" with a field name is enough: the answer is
   stored on trade.answers and rides along in export. First-class fields
   (session, backtest, grade, and the rest) are still columns on the trade.
*/
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscJournalGuide = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var ENTRY_VERSION = 2;
  var MAX_TEXT = 8000;

  var INSTRUMENTS = [
    { id: "MNQ", label: "MNQ" },
    { id: "NQ", label: "NQ" },
    { id: "ES", label: "ES" },
    { id: "MES", label: "MES" },
    { id: "other", label: "Other" }
  ];

  /* Minutes from midnight, New York time. End is exclusive.
     Asia wraps past midnight: 18:00 through 2:59. */
  var SESSIONS = [
    { id: "asia", label: "Asia / overnight", start: 18 * 60, end: 3 * 60 },
    { id: "london", label: "London", start: 3 * 60, end: 8 * 60 },
    { id: "pre-market", label: "Pre-market", start: 8 * 60, end: 9 * 60 + 30 },
    { id: "ny-open", label: "NY open", start: 9 * 60 + 30, end: 11 * 60 },
    { id: "mid-day", label: "Mid-day", start: 11 * 60, end: 14 * 60 },
    { id: "afternoon", label: "Afternoon", start: 14 * 60, end: 15 * 60 },
    { id: "power-hour", label: "Power hour", start: 15 * 60, end: 16 * 60 },
    { id: "after-hours", label: "After hours", start: 16 * 60, end: 18 * 60 }
  ];
  var LEGACY_SESSIONS = [
    { id: "mid-morning", label: "Mid-morning" }
  ];

  var SETUPS = [
    { id: "pullback", label: "Pullback in trend" },
    { id: "breakout", label: "Breakout" },
    { id: "retest", label: "Break and retest" },
    { id: "reversal", label: "Reversal" },
    { id: "range-fade", label: "Range fade" },
    { id: "vwap", label: "VWAP bounce" },
    { id: "ict", label: "ICT FVG / order block" },
    { id: "other", label: "Other" }
  ];

  var BACKTESTS = [
    { id: "50-plus", label: "Yes, backtested with 50+ trades" },
    { id: "few", label: "Yes, a few trades" },
    { id: "forward", label: "Forward-testing it now" },
    { id: "none", label: "No" }
  ];

  var CONFLUENCES = [
    { id: "trend", label: "Trend aligned" },
    { id: "level", label: "Key level" },
    { id: "volume", label: "Volume" },
    { id: "vwap", label: "VWAP" },
    { id: "ema", label: "EMA" },
    { id: "htf", label: "Higher-timeframe bias" }
  ];

  var BROKEN_RULES = [
    { id: "early", label: "Entered early" },
    { id: "no-stop", label: "No stop" },
    { id: "moved-stop", label: "Moved stop" },
    { id: "oversized", label: "Oversized" },
    { id: "revenge", label: "Revenge trade" },
    { id: "fomo", label: "FOMO chase" },
    { id: "held", label: "Held too long" },
    { id: "cut-winner", label: "Cut winner early" }
  ];

  var EMOTIONS = [
    { id: "calm", label: "Calm" },
    { id: "confident", label: "Confident" },
    { id: "anxious", label: "Anxious" },
    { id: "impatient", label: "Impatient" },
    { id: "greedy", label: "Greedy" },
    { id: "fearful", label: "Fearful" },
    { id: "bored", label: "Bored" },
    { id: "tilted", label: "Tilted" }
  ];

  var EXITS = [
    { id: "target", label: "Target" },
    { id: "stop", label: "Stop" },
    { id: "manual", label: "Manual" },
    { id: "time", label: "Time" }
  ];

  var GRADES = [
    { id: "A", label: "A" },
    { id: "B", label: "B" },
    { id: "C", label: "C" },
    { id: "D", label: "D" }
  ];

  var RESULTS = [
    { id: "win", label: "Win" },
    { id: "loss", label: "Loss" },
    { id: "breakeven", label: "Breakeven" }
  ];

  var WIZARD_STEPS = [
    {
      id: "details",
      title: "Trade details",
      optional: false,
      kind: "details",
      question: 0,
      options: INSTRUMENTS,
      tip: "This is the trade itself, not a journal question. Your clock is converted to New York time so the session is named for you."
    },
    {
      id: "setup",
      title: "What setup did you take?",
      optional: false,
      kind: "setup",
      question: 1,
      options: SETUPS,
      tip: "Name the setup the same way every time, and note whether you have actually tested it."
    },
    {
      id: "plan",
      title: "Did you stick to your plan?",
      optional: false,
      kind: "plan",
      question: 2,
      options: [
        { id: "all", label: "All rules" },
        { id: "partly", label: "Partly" },
        { id: "none", label: "No" }
      ],
      brokenOptions: BROKEN_RULES,
      tip: "A green trade that broke a rule is still a bad rep. This is how you separate skill from luck."
    },
    {
      id: "emotion",
      title: "How were you feeling?",
      optional: false,
      kind: "emotion",
      question: 3,
      options: EMOTIONS,
      tip: "One feeling is enough. Anxious and tilted trades often look fine in the moment and expensive later."
    },
    {
      id: "summary",
      title: "Your journal entry",
      optional: false,
      kind: "summary",
      question: 0,
      tip: "Read this out loud. The grade is filled in from the plan and the backtest. You can change it."
    }
  ];

  var PLAN_FIELDS = {
    bias: [
      { id: "long", label: "Long" },
      { id: "short", label: "Short" },
      { id: "two-way", label: "Two-way" },
      { id: "flat", label: "Stand aside" }
    ],
    maxTrades: [1, 2, 3, 5],
    maxLoss: [50, 100, 200, 300],
    focus: [
      { id: "aplus", label: "A+ setups only" },
      { id: "first-hour", label: "First hour only" },
      { id: "stop-first", label: "Stop before entry" },
      { id: "no-revenge", label: "No revenge trades" }
    ],
    checkinFollowed: [
      { id: "all", label: "All" },
      { id: "partly", label: "Partly" },
      { id: "none", label: "No" }
    ],
    checkinStopped: [
      { id: "yes", label: "Yes" },
      { id: "no", label: "No" },
      { id: "na", label: "Didn't hit it" }
    ]
  };

  var SESSION_IDS = SESSIONS.map(function (item) { return item.id; }).concat(LEGACY_SESSIONS.map(function (item) { return item.id; }));
  var BACKTEST_IDS = BACKTESTS.map(function (item) { return item.id; });
  var EXIT_IDS = EXITS.map(function (item) { return item.id; });

  function stepById(id) {
    for (var i = 0; i < WIZARD_STEPS.length; i++) {
      if (WIZARD_STEPS[i].id === id) return WIZARD_STEPS[i];
    }
    return null;
  }

  function optionLabel(options, id) {
    var key = String(id == null ? "" : id);
    var list = options || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === key) return list[i].label;
    }
    return "";
  }

  function sessionClock(id) {
    var clocks = {
      asia: "20:00",
      london: "04:00",
      "pre-market": "08:30",
      "ny-open": "09:47",
      "mid-morning": "10:30",
      "mid-day": "12:00",
      afternoon: "14:30",
      "power-hour": "15:15",
      "after-hours": "16:30"
    };
    return clocks[id] || "";
  }

  function sessionPhrase(id) {
    var phrases = {
      asia: "during the Asia overnight",
      london: "during the London session",
      "pre-market": "during pre-market",
      "ny-open": "during the NY open",
      "mid-morning": "during the mid-morning",
      "mid-day": "during the mid-day",
      afternoon: "during the afternoon",
      "power-hour": "during the power hour",
      "after-hours": "during after hours"
    };
    if (phrases[id]) return phrases[id];
    var label = sessionName(id);
    return label ? "during " + label.toLowerCase() : "";
  }

  function sessionName(id) {
    return optionLabel(SESSIONS, id) || optionLabel(LEGACY_SESSIONS, id) || String(id || "");
  }

  function sessionForMinute(minute) {
    var m = ((Number(minute) % 1440) + 1440) % 1440;
    for (var i = 0; i < SESSIONS.length; i++) {
      var item = SESSIONS[i];
      if (item.start < item.end) {
        if (m >= item.start && m < item.end) return item;
      } else if (m >= item.start || m < item.end) return item;
    }
    return SESSIONS[0];
  }

  function zoneParts(date, timeZone) {
    var fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
    var map = {};
    fmt.formatToParts(date).forEach(function (part) {
      if (part.type !== "literal") map[part.type] = part.value;
    });
    var hour = Number(map.hour);
    if (hour === 24) hour = 0;
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour: hour,
      minute: Number(map.minute)
    };
  }

  function zoneOffsetMinutes(date, timeZone) {
    var parts = zoneParts(date, timeZone);
    var asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    return Math.round((asUtc - date.getTime()) / 60000);
  }

  function zonedWallToDate(year, month, day, hour, minute, timeZone) {
    var utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
    var offset = zoneOffsetMinutes(new Date(utcGuess), timeZone);
    var utc = utcGuess - offset * 60000;
    var offset2 = zoneOffsetMinutes(new Date(utc), timeZone);
    if (offset2 !== offset) utc = utcGuess - offset2 * 60000;
    return new Date(utc);
  }

  function formatClock(hour, minute) {
    var suffix = hour >= 12 ? "PM" : "AM";
    var h12 = hour % 12 || 12;
    return h12 + ":" + String(minute).padStart(2, "0") + " " + suffix;
  }

  function sessionFromLocal(tradedAt, timeZone) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(tradedAt || ""));
    var zone = timeZone || (typeof Intl !== "undefined" && Intl.DateTimeFormat ? Intl.DateTimeFormat().resolvedOptions().timeZone : "") || "America/New_York";
    if (!match) return { id: "", label: "", clock: "", text: "", timeZone: zone };
    var local = zonedWallToDate(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]), zone);
    var et = zoneParts(local, "America/New_York");
    var item = sessionForMinute(et.hour * 60 + et.minute);
    var clock = formatClock(et.hour, et.minute);
    return {
      id: item.id,
      label: item.label,
      clock: clock,
      text: item.label + ", " + clock + " ET",
      timeZone: zone,
      etHour: et.hour,
      etMinute: et.minute
    };
  }

  function sessionTag(tradedAt, timeZone, overrideId) {
    var info = sessionFromLocal(tradedAt, timeZone);
    if (!info.id) return { id: "", text: "", clock: "" };
    if (overrideId && sessionName(overrideId)) {
      return { id: overrideId, text: sessionName(overrideId) + ", " + info.clock + " ET", clock: info.clock, inferredId: info.id };
    }
    return { id: info.id, text: info.text, clock: info.clock, inferredId: info.id };
  }

  function inferExitReason(trade) {
    var existing = cleanChoice(trade && trade.exitReason, EXIT_IDS);
    if (existing) return existing;
    var exit = Number(trade && trade.exit);
    if (!Number.isFinite(exit)) return "";
    function near(value) {
      var n = Number(value);
      if (!Number.isFinite(n)) return false;
      return Math.abs(exit - n) <= Math.max(0.25, Math.abs(n) * 0.0001);
    }
    if (near(trade.target)) return "target";
    if (near(trade.stop)) return "stop";
    return "";
  }

  function inferGrade(trade) {
    var existing = cleanGrade(trade && trade.grade);
    if (existing) return existing;
    var plan = adherenceOf(trade || {});
    var tested = backtestOf(trade || {});
    var blob = [
      trade && trade.emotionBefore,
      (trade && trade.brokenRules || []).join(" "),
      (trade && trade.mistakes || []).join(" ")
    ].join(" ").toLowerCase();
    var serious = blob.indexOf("revenge") !== -1 || blob.indexOf("fomo") !== -1 || blob.indexOf("no stop") !== -1;
    if (plan === "none" || serious) return "D";
    if (plan === "partly") return "C";
    if (plan === "all" && tested === "50-plus") return "A";
    if (plan === "all" && (tested === "few" || tested === "forward")) return "B";
    if (plan === "all" && tested === "none") return "C";
    if (plan === "all") return "B";
    return "";
  }

  function sanitizeCustom(value) {
    var text = String(value == null ? "" : value).replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/[<>&"']/g, "").replace(/\s+/g, " ").trim();
    if (text.length > 40) text = text.slice(0, 40).trim();
    return text;
  }

  function emptyCustomStore() {
    return { setups: [], rules: [], emotions: [] };
  }

  function customKey(kind) {
    if (kind === "rule" || kind === "rules") return "rules";
    if (kind === "emotion" || kind === "emotions") return "emotions";
    return "setups";
  }

  function readCustomStore(raw) {
    var store = emptyCustomStore();
    var data = raw;
    if (typeof raw === "string") {
      try { data = JSON.parse(raw); } catch (err) { data = null; }
    }
    if (!data || typeof data !== "object") return store;
    ["setups", "rules", "emotions"].forEach(function (key) {
      store[key] = uniqueList(data[key]).map(sanitizeCustom).filter(Boolean).slice(0, 20);
    });
    return store;
  }

  function addCustom(store, kind, text) {
    var clean = sanitizeCustom(text);
    var next = readCustomStore(store);
    if (!clean) return next;
    var key = customKey(kind);
    next[key] = next[key].filter(function (item) { return item.toLowerCase() !== clean.toLowerCase(); });
    next[key].push(clean);
    next[key] = next[key].slice(-20);
    return next;
  }

  function removeCustom(store, kind, text) {
    var clean = sanitizeCustom(text).toLowerCase();
    var next = readCustomStore(store);
    var key = customKey(kind);
    next[key] = next[key].filter(function (item) { return item.toLowerCase() !== clean; });
    return next;
  }

  function phraseVariant(seed, count) {
    var text = String(seed == null ? "trade" : seed);
    var hash = 0;
    var size = count || 1;
    for (var i = 0; i < text.length; i++) hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
    return size <= 1 ? 0 : hash % size;
  }

  function summarySeed(trade) {
    return [
      trade && trade.id,
      trade && trade.symbol,
      trade && trade.side,
      trade && trade.session,
      trade && trade.setup,
      trade && trade.pnl,
      trade && trade.grade,
      trade && trade.backtest
    ].join("|");
  }

  function roundMoney(value) {
    return Math.round(Number(value) * 100) / 100;
  }

  function pnlOf(trade) {
    var value = Number(trade && trade.pnl);
    return Number.isFinite(value) ? value : 0;
  }

  function formatSummaryMoney(value) {
    var n = roundMoney(value);
    if (!Number.isFinite(n)) return "$0";
    var abs = Math.abs(n);
    var text = Math.abs(abs - Math.round(abs)) < 0.001 ? String(Math.round(abs)) : abs.toFixed(2);
    if (n > 0) return "+$" + text;
    if (n < 0) return "-$" + text;
    return "$0";
  }

  function article(phrase) {
    var c = String(phrase || "").trim().charAt(0).toLowerCase();
    return "aeiou".indexOf(c) === -1 ? "a" : "an";
  }

  function cleanChoice(value, allowed) {
    var text = String(value == null ? "" : value).trim();
    if (!text) return "";
    if (allowed.indexOf(text) !== -1) return text;
    var lower = text.toLowerCase();
    for (var i = 0; i < allowed.length; i++) {
      if (String(allowed[i]).toLowerCase() === lower) return allowed[i];
    }
    return "";
  }

  function cleanGrade(value) {
    return cleanChoice(String(value == null ? "" : value).trim().toUpperCase(), ["A", "B", "C", "D"]);
  }

  function listOf(value) {
    if (Array.isArray(value)) return value.map(function (item) { return String(item == null ? "" : item).trim(); }).filter(Boolean);
    if (value == null || value === "") return [];
    return String(value).split(/[,|]/).map(function (item) { return item.trim(); }).filter(Boolean);
  }

  function uniqueList(items, limit) {
    var seen = {};
    var out = [];
    listOf(items).forEach(function (item) {
      var key = item.toLowerCase();
      if (seen[key] || item.length > 40) return;
      seen[key] = true;
      out.push(item);
    });
    return out.slice(0, limit || 20);
  }

  function adherenceOf(trade) {
    var value = cleanChoice(trade && trade.planAdherence, ["all", "partly", "none"]);
    if (value) return value;
    if (trade && trade.followedRules === true) return "all";
    if (trade && trade.followedRules === false) return "none";
    return "";
  }

  function backtestOf(trade) {
    var value = cleanChoice(trade && trade.backtest, BACKTEST_IDS);
    if (value) return value;
    var answers = trade && trade.answers;
    if (answers && typeof answers === "object") return cleanChoice(answers.backtest, BACKTEST_IDS);
    return "";
  }

  function emotionNames(trade) {
    return uniqueList([trade && trade.emotionBefore, trade && trade.emotionDuring].concat((trade && trade.emotions) || []));
  }

  function hasEmotion(trade, name) {
    var needle = String(name || "").toLowerCase();
    return emotionNames(trade).some(function (item) { return item.toLowerCase() === needle; });
  }

  function tagBlob(trade) {
    return emotionNames(trade)
      .concat((trade && trade.mistakes) || [], (trade && trade.brokenRules) || [])
      .join(" ")
      .toLowerCase();
  }

  function listPhrase(items) {
    var list = uniqueList(items).map(function (item) { return item.toLowerCase(); });
    if (!list.length) return "";
    if (list.length === 1) return list[0];
    if (list.length === 2) return list[0] + " and " + list[1];
    return list.slice(0, -1).join(", ") + ", and " + list[list.length - 1];
  }

  function coachingContext(trade) {
    var blob = tagBlob(trade);
    var plan = adherenceOf(trade);
    return {
      plan: plan,
      brokePlan: plan === "partly" || plan === "none",
      pnl: pnlOf(trade),
      backtest: backtestOf(trade),
      revenge: blob.indexOf("revenge") !== -1,
      fomo: blob.indexOf("fomo") !== -1,
      tilted: hasEmotion(trade, "Tilted") || blob.indexOf("tilted") !== -1
    };
  }

  var COACHING_RULES = [
    {
      id: "revenge-fomo",
      test: function (ctx) { return ctx.revenge || ctx.fomo; },
      lines: [
        "Revenge or FOMO showed up on this one. Take a break before the next trade.",
        "This trade had revenge or FOMO in it. Step away, then come back to the plan.",
        "Chasing or trading mad is a signal to stop for a bit, not to click again."
      ]
    },
    {
      id: "lucky-win",
      test: function (ctx) { return ctx.brokePlan && ctx.pnl > 0; },
      lines: [
        "A broke-rule trade that won is a lucky win. Do not reinforce it.",
        "The money was green and the plan was not. Treat it as luck, not a new rule.",
        "Do not size up off a win that broke your rules. The P&L is not the lesson."
      ]
    },
    {
      id: "untested-win",
      test: function (ctx) { return ctx.backtest === "none" && ctx.pnl > 0; },
      lines: [
        "A win on an untested setup is not a reason to size up. Go backtest it first.",
        "This setup has no backtest behind it. Nice result, but do not add size until you test it.",
        "Green on a guess can be expensive later. Backtest this setup before you trust it."
      ]
    },
    {
      id: "untested-loss",
      test: function (ctx) { return ctx.backtest === "none" && ctx.pnl < 0; },
      lines: [
        "An untested setup is a guess. Backtest it before you pay for another rep.",
        "This loss came from a setup you have not tested. Go find out if it has an edge.",
        "Guessing has a cost. Test this setup on paper or in a replay before the next live try."
      ]
    },
    {
      id: "thin-sample",
      test: function (ctx) { return ctx.backtest === "few" && ctx.pnl > 0; },
      lines: [
        "A few backtests is a start, not a green light to size up.",
        "The sample behind this setup is still thin. Keep the size small until you have more reps.",
        "You have only backtested this a little. Do not treat one live win as proof."
      ]
    },
    {
      id: "forward-test",
      test: function (ctx) { return ctx.backtest === "forward"; },
      lines: [
        "You are forward-testing this. Keep the size small and log every rep.",
        "Forward-testing counts only if you journal each trade and do not raise size yet.",
        "Treat this as data collection. Same size, same rules, until the sample is real."
      ]
    },
    {
      id: "tilted",
      test: function (ctx) { return ctx.tilted; },
      lines: [
        "You marked this trade tilted. Take a break before the next one.",
        "Tilt is a stop sign. Flat is a position.",
        "Nothing good happens on the trade after a tilt. Step away."
      ]
    },
    {
      id: "process-loss",
      test: function (ctx) { return ctx.plan === "all" && ctx.pnl < 0; },
      lines: [
        "A good trade that lost means you did it right. Grade the process, not the P&L.",
        "You followed the plan and the trade lost. That is a cost of a real edge, not a mistake.",
        "Process was clean on a red trade. Do not rewrite the setup because of one loss."
      ]
    },
    {
      id: "discipline",
      test: function (ctx) { return ctx.plan === "all" && ctx.pnl > 0; },
      lines: [
        "Nice discipline.",
        "That is the kind of rep worth repeating.",
        "You did the work and got paid. Save this as the standard."
      ]
    },
    {
      id: "steady",
      test: function () { return true; },
      lines: [
        "Log it and move on. The next trade starts from the plan, not from this result.",
        "Noted. Keep the next decision on the checklist.",
        "One trade is one rep. The journal gets useful after a string of honest ones."
      ]
    }
  ];

  function coachingTakeaway(trade) {
    var ctx = coachingContext(trade || {});
    var rule = COACHING_RULES[COACHING_RULES.length - 1];
    for (var i = 0; i < COACHING_RULES.length; i++) {
      if (COACHING_RULES[i].test(ctx)) {
        rule = COACHING_RULES[i];
        break;
      }
    }
    var index = phraseVariant(summarySeed(trade || {}) + "|" + rule.id, rule.lines.length);
    return { id: rule.id, text: rule.lines[index] };
  }

  function backtestSentence(trade, variant) {
    var id = backtestOf(trade);
    var lines = {
      "50-plus": [
        "The setup is backtested (50+ trades).",
        "You have a 50-trade backtest behind this setup.",
        "This setup has a real backtest behind it."
      ],
      few: [
        "You have backtested this setup only a few times.",
        "The backtest so far is only a few trades.",
        "This setup has a small backtest, not a full one."
      ],
      forward: [
        "You are forward-testing this setup.",
        "This setup is in forward-testing.",
        "You marked this as a forward test."
      ],
      none: [
        "This setup is not backtested.",
        "There is no backtest behind this setup.",
        "You have not backtested this setup."
      ]
    };
    if (!lines[id]) return "";
    return lines[id][variant % lines[id].length];
  }

  function writeTradeSummary(trade) {
    var source = trade || {};
    var side = source.side === "short" ? "short" : "long";
    var symbol = String(source.symbol || "the market").trim() || "the market";
    var setup = String(source.setup || "").trim();
    var setupLower = setup.toLowerCase();
    var confluences = uniqueList(source.confluences);
    var when = sessionPhrase(source.session);
    var variant = phraseVariant(summarySeed(source), 3);
    var conf = "";
    if (confluences.length === 1) conf = " with 1 confluence";
    else if (confluences.length > 1) conf = " with " + confluences.length + " confluences";
    var setupBit = setup ? " on " + article(setupLower) + " " + setupLower : "";
    var whenBit = when ? " " + when : "";
    var openers = [
      "You went " + side + " " + symbol + whenBit + setupBit + conf + ".",
      side.charAt(0).toUpperCase() + side.slice(1) + " " + symbol + whenBit + (setup ? ", " + setupLower : "") + conf + ".",
      "This was a " + side + " " + symbol + whenBit + setupBit + conf + "."
    ];
    var exitLines = {
      target: ["exited at target", "took the target", "closed at the target"],
      stop: ["got stopped out", "honored the stop", "exited at the stop"],
      manual: ["exited manually", "closed it by hand", "scratched it manually"],
      time: ["exited on time", "closed it when the time was up", "flattened on the clock"]
    };
    var exitId = cleanChoice(source.exitReason, EXIT_IDS);
    var verbs = exitLines[exitId] || ["closed the trade", "finished the trade", "got out"];
    var verb = verbs[variant % verbs.length];
    var money = " for " + formatSummaryMoney(pnlOf(source));
    var broken = listPhrase(source.brokenRules && source.brokenRules.length ? source.brokenRules : source.mistakes);
    var plan = adherenceOf(source);
    var process;
    if (plan === "all") process = "You followed your plan and " + verb + money + ".";
    else if (plan === "partly") {
      process = "You followed the plan only in part" + (broken ? " (" + broken + ")" : "") + " and " + verb + money + ".";
    } else if (plan === "none") {
      process = "You did not follow the plan and " + verb + money + "." + (broken ? " Broken rule: " + broken + "." : "");
    } else process = "You " + verb + money + ".";
    var parts = [openers[variant], process];
    var tested = backtestSentence(source, variant);
    if (tested) parts.push(tested);
    var grade = cleanGrade(source.grade);
    if (grade) parts.push("Grade " + grade + ".");
    parts.push(coachingTakeaway(source).text);
    return parts.join(" ");
  }

  function mostCommon(items) {
    var counts = {};
    var order = [];
    listOf(items).forEach(function (item) {
      var key = item.toLowerCase();
      if (!counts[key]) {
        counts[key] = { label: item, count: 0 };
        order.push(key);
      }
      counts[key].count += 1;
    });
    var best = null;
    order.forEach(function (key) {
      if (!best || counts[key].count > best.count) best = counts[key];
    });
    return best ? best.label : "";
  }

  function emptyBucket(id, label) {
    return { id: id, label: label, count: 0, wins: 0, losses: 0, scratches: 0, netPnl: 0, winRate: null };
  }

  function addToBucket(bucket, trade) {
    var pnl = pnlOf(trade);
    bucket.count += 1;
    bucket.netPnl = roundMoney(bucket.netPnl + pnl);
    if (pnl > 0) bucket.wins += 1;
    else if (pnl < 0) bucket.losses += 1;
    else bucket.scratches += 1;
    bucket.winRate = bucket.count ? bucket.wins / bucket.count : null;
    return bucket;
  }

  function groupStats(trades, keyFn) {
    var map = {};
    var order = [];
    (trades || []).forEach(function (trade) {
      var key = keyFn(trade);
      if (!key || !key.id) return;
      if (!map[key.id]) {
        map[key.id] = emptyBucket(key.id, key.label || key.id);
        order.push(key.id);
      }
      addToBucket(map[key.id], trade);
    });
    return order.map(function (id) { return map[id]; });
  }

  function bestAndWorst(groups) {
    var list = (groups || []).filter(function (item) { return item && item.count; });
    if (!list.length) return { best: null, worst: null };
    var ranked = list.slice().sort(function (a, b) {
      if (a.netPnl !== b.netPnl) return b.netPnl - a.netPnl;
      if (a.wins !== b.wins) return b.wins - a.wins;
      return String(a.label).localeCompare(String(b.label));
    });
    return {
      best: ranked[0],
      worst: ranked.length > 1 ? ranked[ranked.length - 1] : null
    };
  }

  function rulesSplit(trades) {
    var followed = emptyBucket("followed", "Rules followed");
    var broken = emptyBucket("broken", "Rules broken");
    var answered = 0;
    (trades || []).forEach(function (trade) {
      var plan = adherenceOf(trade);
      if (!plan) return;
      answered += 1;
      if (plan === "all") addToBucket(followed, trade);
      else addToBucket(broken, trade);
    });
    return { followed: followed, broken: broken, answered: answered };
  }

  function backtestSplit(trades) {
    var tested = emptyBucket("tested", "Backtested");
    var untested = emptyBucket("untested", "Not backtested");
    var forward = emptyBucket("forward", "Forward-testing");
    (trades || []).forEach(function (trade) {
      var id = backtestOf(trade);
      if (id === "50-plus" || id === "few") addToBucket(tested, trade);
      else if (id === "none") addToBucket(untested, trade);
      else if (id === "forward") addToBucket(forward, trade);
    });
    return { tested: tested, untested: untested, forward: forward };
  }

  function percentText(rate) {
    if (rate == null || !Number.isFinite(rate)) return "0%";
    return Math.round(rate * 1000) / 10 + "%";
  }

  function anxiousHeadline(trades) {
    var anxious = [];
    var other = [];
    (trades || []).forEach(function (trade) {
      if (hasEmotion(trade, "Anxious")) anxious.push(trade);
      else other.push(trade);
    });
    if (anxious.length < 2 || other.length < 2) return "";
    var lossA = anxious.filter(function (trade) { return pnlOf(trade) < 0; }).length / anxious.length;
    var lossO = other.filter(function (trade) { return pnlOf(trade) < 0; }).length / other.length;
    if (lossA <= lossO) return "";
    if (lossO <= 0) return "Trades taken while anxious lose, while your other trades do not.";
    var more = Math.round(((lossA - lossO) / lossO) * 100);
    if (more <= 0) return "";
    return "Trades taken while anxious lose " + more + "% more often than your other trades.";
  }

  function patternInsights(trades) {
    var list = Array.isArray(trades) ? trades : [];
    var bySetup = groupStats(list, function (trade) {
      var label = String(trade.setup || "").trim();
      if (!label) return null;
      return { id: label.toLowerCase(), label: label };
    });
    var bySession = groupStats(list, function (trade) {
      var id = cleanChoice(trade.session, SESSION_IDS);
      if (!id) {
        var inferred = sessionFromLocal(trade.tradedAt);
        id = inferred.id;
      }
      if (!id) return null;
      return { id: id, label: sessionName(id) };
    });
    var byEmotion = groupStats(list, function (trade) {
      var label = String(trade.emotionBefore || (trade.emotions && trade.emotions[0]) || "").trim();
      if (!label) return null;
      return { id: label.toLowerCase(), label: label };
    });
    var rules = rulesSplit(list);
    var backtest = backtestSplit(list);
    var ranked = bySetup.slice().sort(function (a, b) {
      if (a.netPnl !== b.netPnl) return b.netPnl - a.netPnl;
      return b.count - a.count;
    });
    var best = null;
    for (var i = 0; i < ranked.length; i++) {
      if (ranked[i].count >= 2 && ranked[i].netPnl > 0) {
        best = ranked[i];
        break;
      }
    }
    if (!best) {
      for (var j = 0; j < ranked.length; j++) {
        if (ranked[j].netPnl > 0) {
          best = ranked[j];
          break;
        }
      }
    }
    var headlines = [];
    if (best) headlines.push("Your best setup is " + best.label + ".");
    if (rules.followed.count && rules.broken.count) {
      headlines.push(
        "Win rate is " + percentText(rules.followed.winRate) +
        " when you follow the rules and " + percentText(rules.broken.winRate) +
        " when you break them."
      );
    }
    var anxiousLine = anxiousHeadline(list);
    if (anxiousLine) headlines.push(anxiousLine);
    if (backtest.tested.count && backtest.untested.count) {
      headlines.push(
        "Backtested setups: " + backtest.tested.count + " trades, " +
        percentText(backtest.tested.winRate) + " wins, " + formatSummaryMoney(backtest.tested.netPnl) +
        ". Untested setups: " + backtest.untested.count + " trades, " +
        percentText(backtest.untested.winRate) + " wins, " + formatSummaryMoney(backtest.untested.netPnl) + "."
      );
    }
    return {
      bySetup: bySetup,
      bySession: bySession,
      byEmotion: byEmotion,
      rules: rules,
      backtest: backtest,
      headlines: headlines
    };
  }

  function recapLessons(ctx) {
    var lessons = [];
    function add(text) {
      if (lessons.length >= 2 || lessons.indexOf(text) !== -1) return;
      lessons.push(text);
    }
    if (ctx.topMistake && ctx.rulesFollowedPct != null && ctx.rulesFollowedPct < 0.8) {
      add("Tomorrow, watch for " + ctx.topMistake.toLowerCase() + " and take the trade only when every rule is checked.");
    }
    var emo = String(ctx.topEmotion || "").toLowerCase();
    if (emo === "anxious" || emo === "fearful" || emo === "tilted" || emo === "greedy" || emo === "impatient") {
      add("If you feel " + emo + " before the click, stand down for one setup.");
    }
    if (ctx.netPnl < 0 && ctx.rulesAnswered && ctx.rulesFollowedPct != null && ctx.rulesFollowedPct < 1) {
      add("The red day lined up with broken rules. The next session is about following the plan, not getting it back.");
    } else if (ctx.netPnl < 0 && ctx.rulesFollowedPct === 1) {
      add("You followed the plan and still lost. That happens. Do not change the setup after one red day.");
    }
    if (ctx.bestSetup && ctx.bestSetup.netPnl > 0) add("Start with " + ctx.bestSetup.label + ". It carried the day.");
    if (!lessons.length) {
      add("Log the next trade the same way, right after you flatten, and grade the execution before you look at the P&L.");
    }
    return lessons.slice(0, 2);
  }

  function summarizeDay(list) {
    var trades = Array.isArray(list) ? list : [];
    var wins = 0;
    var losses = 0;
    var scratches = 0;
    var net = 0;
    trades.forEach(function (trade) {
      var pnl = pnlOf(trade);
      net += pnl;
      if (pnl > 0) wins += 1;
      else if (pnl < 0) losses += 1;
      else scratches += 1;
    });
    var rules = rulesSplit(trades);
    var emotions = [];
    var mistakes = [];
    trades.forEach(function (trade) {
      if (trade.emotionBefore) emotions.push(trade.emotionBefore);
      else if (trade.emotions && trade.emotions.length) emotions.push(trade.emotions[0]);
      if (trade.emotionDuring) emotions.push(trade.emotionDuring);
      (trade.brokenRules && trade.brokenRules.length ? trade.brokenRules : trade.mistakes || []).forEach(function (item) {
        mistakes.push(item);
      });
    });
    var setups = bestAndWorst(groupStats(trades, function (trade) {
      var label = String(trade.setup || "").trim();
      if (!label) return null;
      return { id: label.toLowerCase(), label: label };
    }));
    var rulesPct = rules.answered ? rules.followed.count / rules.answered : null;
    return {
      count: trades.length,
      wins: wins,
      losses: losses,
      scratches: scratches,
      netPnl: roundMoney(net),
      rulesFollowedPct: rulesPct,
      rulesAnswered: rules.answered,
      topEmotion: mostCommon(emotions),
      topMistake: mostCommon(mistakes),
      bestSetup: setups.best,
      worstSetup: setups.worst
    };
  }

  function recapParagraph(ctx) {
    if (!ctx.count) return "No trades on this date yet. Log one after you flatten and the recap will write itself.";
    var tradeWord = ctx.count === 1 ? "trade" : "trades";
    var bits = [
      "You took " + ctx.count + " " + tradeWord + ": " +
      ctx.wins + " win" + (ctx.wins === 1 ? "" : "s") + ", " +
      ctx.losses + " loss" + (ctx.losses === 1 ? "" : "es") +
      (ctx.scratches ? ", " + ctx.scratches + " flat" : "") +
      ", net " + formatSummaryMoney(ctx.netPnl) + "."
    ];
    if (ctx.rulesFollowedPct != null) {
      bits.push("You followed your rules on " + Math.round(ctx.rulesFollowedPct * 100) + "% of the trades that had a rules answer.");
    }
    if (ctx.topEmotion) bits.push("The emotion that showed up most was " + ctx.topEmotion.toLowerCase() + ".");
    if (ctx.topMistake) bits.push("The mistake that showed up most was " + ctx.topMistake.toLowerCase() + ".");
    if (ctx.bestSetup && ctx.worstSetup && ctx.bestSetup.id !== ctx.worstSetup.id) {
      bits.push(ctx.bestSetup.label + " was the best setup; " + ctx.worstSetup.label + " was the worst.");
    } else if (ctx.bestSetup) bits.push(ctx.bestSetup.label + " was the setup you traded.");
    if (ctx.lessons && ctx.lessons.length) bits.push(ctx.lessons.join(" "));
    return bits.join(" ");
  }

  function dailyRecap(trades, day) {
    var date = String(day || "").slice(0, 10);
    var list = (Array.isArray(trades) ? trades : []).filter(function (trade) {
      return String(trade && trade.tradedAt || "").slice(0, 10) === date;
    });
    var ctx = summarizeDay(list);
    ctx.date = date;
    ctx.lessons = recapLessons(ctx);
    ctx.paragraph = recapParagraph(ctx);
    return ctx;
  }

  function addDays(iso, days) {
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!match) return "";
    var date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function weeklyInsights(trades, nowIso) {
    var end = String(nowIso || "").slice(0, 10);
    var start = end ? addDays(end, -6) : "";
    var list = (Array.isArray(trades) ? trades : []).filter(function (trade) {
      var day = String(trade && trade.tradedAt || "").slice(0, 10);
      if (!start || !end) return false;
      return day >= start && day <= end;
    });
    var ctx = summarizeDay(list);
    var insights = patternInsights(list);
    var lessons = recapLessons(ctx).slice(0, 2);
    var paragraph;
    if (!ctx.count) {
      paragraph = "No trades in the last 7 days. The week review shows up after the first one.";
    } else {
      paragraph = "This week (" + start + " to " + end + "): " + ctx.count + " trade" + (ctx.count === 1 ? "" : "s") +
        ", " + ctx.wins + " win" + (ctx.wins === 1 ? "" : "s") + " and " + ctx.losses + " loss" + (ctx.losses === 1 ? "" : "es") +
        ", net " + formatSummaryMoney(ctx.netPnl) + ".";
      if (lessons.length) paragraph += " " + lessons[0];
    }
    return {
      from: start,
      to: end,
      count: ctx.count,
      wins: ctx.wins,
      losses: ctx.losses,
      scratches: ctx.scratches,
      netPnl: ctx.netPnl,
      rulesFollowedPct: ctx.rulesFollowedPct,
      paragraph: paragraph,
      headlines: insights.headlines,
      bySetup: insights.bySetup,
      bySession: insights.bySession,
      byEmotion: insights.byEmotion,
      rules: insights.rules,
      backtest: insights.backtest
    };
  }

  function guidePlanText(note) {
    var source = note || {};
    var bits = [];
    var bias = optionLabel(PLAN_FIELDS.bias, source.planBias);
    if (bias === "Stand aside") bits.push("Stand aside.");
    else if (bias) bits.push(bias + " bias.");
    var levels = String(source.planLevels || "").trim();
    if (levels) bits.push("Key levels: " + levels + ".");
    var maxTrades = Number(source.planMaxTrades);
    if (Number.isFinite(maxTrades) && maxTrades > 0) {
      bits.push("Max " + maxTrades + " trade" + (maxTrades === 1 ? "" : "s") + ".");
    }
    var maxLoss = Number(source.planMaxLoss);
    if (Number.isFinite(maxLoss) && maxLoss >= 0 && source.planMaxLoss != null && source.planMaxLoss !== "") {
      bits.push("Max loss $" + (Math.abs(maxLoss - Math.round(maxLoss)) < 0.001 ? String(Math.round(maxLoss)) : roundMoney(maxLoss).toFixed(2)) + ".");
    }
    var focus = uniqueList(source.planFocus);
    if (focus.length) bits.push("Focus: " + focus.join(", ") + ".");
    return bits.join(" ");
  }

  function migrateTrade(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
    var next = {};
    Object.keys(raw).forEach(function (key) { next[key] = raw[key]; });
    if (next.planAdherence == null || next.planAdherence === "") {
      if (next.followedRules === true) next.planAdherence = "all";
      else if (next.followedRules === false) next.planAdherence = "none";
      else next.planAdherence = "";
    }
    if (!Array.isArray(next.confluences)) next.confluences = [];
    if (!Array.isArray(next.brokenRules)) next.brokenRules = Array.isArray(next.mistakes) ? next.mistakes.slice() : [];
    if (!Array.isArray(next.emotions)) next.emotions = [];
    if ((next.emotionBefore == null || next.emotionBefore === "") && next.emotions.length) next.emotionBefore = String(next.emotions[0]);
    if ((next.emotionDuring == null || next.emotionDuring === "") && next.emotions.length > 1) next.emotionDuring = String(next.emotions[1]);
    ["session", "exitReason", "grade", "backtest", "summary", "result", "emotionBefore", "emotionDuring", "planAdherence"].forEach(function (key) {
      if (next[key] == null) next[key] = "";
    });
    if (!String(next.session || "").trim()) {
      var inferredSession = sessionFromLocal(next.tradedAt);
      if (inferredSession.id) next.session = inferredSession.id;
    }
    if (!String(next.exitReason || "").trim()) {
      var inferredExit = inferExitReason(next);
      if (inferredExit) next.exitReason = inferredExit;
    }
    if (next.summaryEdited !== true) next.summaryEdited = false;
    if (next.answers == null || typeof next.answers !== "object" || Array.isArray(next.answers)) next.answers = {};
    if (next.entryVersion == null || next.entryVersion === "") next.entryVersion = ENTRY_VERSION;
    return next;
  }

  function migrateNote(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
    var next = {};
    Object.keys(raw).forEach(function (key) { next[key] = raw[key]; });
    ["planBias", "planLevels", "checkinFollowed", "checkinStopped", "checkinLesson", "recap"].forEach(function (key) {
      if (next[key] == null) next[key] = "";
    });
    if (!Array.isArray(next.planFocus)) next.planFocus = [];
    if (next.planMaxTrades == null) next.planMaxTrades = null;
    if (next.planMaxLoss == null) next.planMaxLoss = null;
    if (next.recapEdited !== true) next.recapEdited = false;
    return next;
  }

  function readGuidedTrade(raw) {
    var errors = [];
    var summary = String(raw.summary || "");
    if (summary.length > MAX_TEXT) errors.push("Summary must be 8000 characters or fewer.");
    var before = String(raw.emotionBefore || "").trim();
    var during = String(raw.emotionDuring || "").trim();
    if (before.length > 40 || during.length > 40) errors.push("Emotion must be 40 characters or fewer.");
    var confluences = uniqueList(raw.confluences);
    var brokenRules = uniqueList(raw.brokenRules);
    if (listOf(raw.confluences).length > 20 || listOf(raw.brokenRules).length > 20) {
      errors.push("Tags can include up to 20 items.");
    }
    var answersIn = raw.answers && typeof raw.answers === "object" && !Array.isArray(raw.answers) ? raw.answers : {};
    var answers = {};
    Object.keys(answersIn).forEach(function (key) {
      if (!/^[a-z][A-Za-z0-9-]{0,40}$/.test(key)) return;
      var value = answersIn[key];
      if (Array.isArray(value)) {
        var tags = uniqueList(value);
        if (tags.length) answers[key] = tags;
      } else if (value != null && typeof value !== "object") {
        var text = String(value).trim();
        if (text && text.length <= 80) answers[key] = text;
      }
    });
    var entryVersion = Number(raw.entryVersion);
    if (!Number.isFinite(entryVersion) || entryVersion < 1) entryVersion = ENTRY_VERSION;
    return {
      errors: errors,
      fields: {
        result: cleanChoice(raw.result, ["win", "loss", "breakeven"]),
        session: cleanChoice(raw.session, SESSION_IDS),
        confluences: confluences,
        planAdherence: cleanChoice(raw.planAdherence, ["all", "partly", "none"]),
        brokenRules: brokenRules,
        emotionBefore: before.length > 40 ? "" : before,
        emotionDuring: during.length > 40 ? "" : during,
        exitReason: cleanChoice(raw.exitReason, EXIT_IDS),
        grade: cleanGrade(raw.grade),
        backtest: cleanChoice(raw.backtest, BACKTEST_IDS),
        summary: summary.length > MAX_TEXT ? "" : summary,
        summaryEdited: raw.summaryEdited === true,
        answers: answers,
        entryVersion: Math.round(entryVersion)
      }
    };
  }

  function syncAdherence(followed, adherence) {
    var plan = cleanChoice(adherence, ["all", "partly", "none"]);
    var rules = followed;
    if (plan === "all") rules = true;
    else if (plan === "partly" || plan === "none") rules = false;
    if (rules == null || rules === "") rules = null;
    if (!plan) {
      if (rules === true) plan = "all";
      else if (rules === false) plan = "none";
    }
    return { followedRules: rules, planAdherence: plan };
  }

  function deriveResult(result, pnl) {
    var known = cleanChoice(result, ["win", "loss", "breakeven"]);
    if (known) return known;
    if (!Number.isFinite(Number(pnl))) return "";
    if (Number(pnl) > 0) return "win";
    if (Number(pnl) < 0) return "loss";
    return "breakeven";
  }

  function readGuidedNote(raw) {
    var errors = [];
    var levels = String(raw.planLevels || "").trim();
    if (levels.length > 200) errors.push("Key levels must be 200 characters or fewer.");
    var lesson = String(raw.checkinLesson || "").trim();
    if (lesson.length > 280) errors.push("The check-in lesson must be 280 characters or fewer.");
    var recap = String(raw.recap || "");
    if (recap.length > MAX_TEXT) errors.push("The daily recap must be 8000 characters or fewer.");
    var maxTrades = raw.planMaxTrades;
    var maxTradesValue = null;
    if (maxTrades != null && maxTrades !== "") {
      var tradesNum = Number(maxTrades);
      if (!Number.isFinite(tradesNum) || tradesNum < 1 || tradesNum > 50) errors.push("Max trades must be blank or a number from 1 to 50.");
      else maxTradesValue = tradesNum;
    }
    var maxLoss = raw.planMaxLoss;
    var maxLossValue = null;
    if (maxLoss != null && maxLoss !== "") {
      var lossNum = Number(maxLoss);
      if (!Number.isFinite(lossNum) || lossNum < 0) errors.push("Max loss must be blank or a dollar amount.");
      else maxLossValue = roundMoney(lossNum);
    }
    var focus = uniqueList(raw.planFocus);
    if (listOf(raw.planFocus).length > 20) errors.push("Plan focus can include up to 20 tags.");
    return {
      errors: errors,
      fields: {
        planBias: cleanChoice(raw.planBias, ["long", "short", "two-way", "flat"]),
        planLevels: levels.length > 200 ? levels.slice(0, 200) : levels,
        planMaxTrades: maxTradesValue,
        planMaxLoss: maxLossValue,
        planFocus: focus,
        checkinFollowed: (function () {
          var known = cleanChoice(raw.checkinFollowed, ["all", "partly", "none"]);
          if (known) return known;
          var custom = String(raw.checkinFollowed || "").trim();
          return custom.length > 40 ? custom.slice(0, 40) : custom;
        })(),
        checkinStopped: cleanChoice(raw.checkinStopped, ["yes", "no", "na"]),
        checkinLesson: lesson.length > 280 ? lesson.slice(0, 280) : lesson,
        recap: recap.length > MAX_TEXT ? "" : recap,
        recapEdited: raw.recapEdited === true
      }
    };
  }

  function labelsFor(options, ids) {
    var out = [];
    listOf(ids).forEach(function (id) {
      var label = optionLabel(options, id) || id;
      if (label && out.indexOf(label) === -1) out.push(label);
    });
    return out;
  }

  function emotionLabel(id) {
    return optionLabel(EMOTIONS, id) || String(id || "").trim();
  }

  function assembleGuideTrade(guide, meta) {
    var input = guide || {};
    var info = meta || {};
    var setupStep = stepById("setup");
    var symbol = input.symbol === "other" ? String(input.symbolOther || "").trim() : String(input.symbol || "").trim();
    var setup = input.setup === "other"
      ? String(input.setupOther || "").trim()
      : (optionLabel(setupStep && setupStep.options, input.setup) || String(input.setup || "").trim());
    var confluences = labelsFor(CONFLUENCES, input.confluences);
    var broken = labelsFor(BROKEN_RULES, input.brokenRules).concat(uniqueList(input.extraMistakes));
    broken = uniqueList(broken);
    var before = emotionLabel(input.emotionBefore);
    var during = emotionLabel(input.emotionDuring);
    var emotions = uniqueList([before, during]);
    var plan = cleanChoice(input.planAdherence, ["all", "partly", "none"]);
    var rules = plan === "all" ? true : plan === "partly" || plan === "none" ? false : null;
    var size = Number(input.size);
    if (!Number.isFinite(size) || size <= 0) size = 1;
    var pointValue = input.pointValue === "" || input.pointValue == null ? null : Number(input.pointValue);
    if (pointValue != null && !Number.isFinite(pointValue)) pointValue = null;
    var pnlMode = input.pnlMode === "prices" ? "points" : "manual";
    var pnl = null;
    var entry = null;
    var exit = null;
    var stop = null;
    var target = null;
    if (pnlMode === "points") {
      entry = input.entry === "" || input.entry == null ? null : Number(input.entry);
      exit = input.exit === "" || input.exit == null ? null : Number(input.exit);
      stop = input.stop === "" || input.stop == null ? null : Number(input.stop);
      target = input.target === "" || input.target == null ? null : Number(input.target);
      pnl = input.computedPnl == null || input.computedPnl === "" ? null : Number(input.computedPnl);
    } else if (input.result === "breakeven") pnl = 0;
    else if (input.result === "loss" && Number.isFinite(Number(input.pnl))) pnl = roundMoney(-Math.abs(Number(input.pnl)));
    else if (input.result === "win" && Number.isFinite(Number(input.pnl))) pnl = roundMoney(Math.abs(Number(input.pnl)));
    var answers = {};
    var fields = input.fields && typeof input.fields === "object" ? input.fields : {};
    Object.keys(fields).forEach(function (key) { answers[key] = fields[key]; });
    ["session", "backtest", "exitReason", "grade"].forEach(function (key) {
      if (input[key]) answers[key] = input[key];
    });
    if (confluences.length) answers.confluences = confluences.slice();
    return {
      id: info.id,
      createdAt: info.createdAt,
      updatedAt: info.updatedAt,
      tradedAt: info.tradedAt,
      symbol: symbol,
      side: input.side,
      size: size,
      entry: entry,
      exit: exit,
      stop: stop,
      target: target,
      pnl: pnl,
      pnlMode: pnlMode,
      pointValue: pointValue,
      setup: setup,
      tags: Array.isArray(input.tags) ? input.tags : [],
      followedRules: rules,
      emotions: emotions,
      mistakes: broken.slice(),
      notes: input.notes || "",
      chartUrl: input.chartUrl || "",
      sample: info.sample === true,
      result: pnlMode === "points" ? "" : cleanChoice(input.result, ["win", "loss", "breakeven"]),
      session: cleanChoice(input.session, SESSION_IDS) || sessionFromLocal(info.tradedAt).id,
      confluences: confluences,
      planAdherence: plan,
      brokenRules: broken.slice(),
      emotionBefore: before,
      emotionDuring: during,
      exitReason: cleanChoice(input.exitReason, EXIT_IDS) || inferExitReason(input),
      grade: cleanGrade(input.grade) || inferGrade(input),
      backtest: cleanChoice(input.backtest, BACKTEST_IDS),
      summary: "",
      summaryEdited: false,
      answers: answers,
      entryVersion: ENTRY_VERSION
    };
  }

  return {
    ENTRY_VERSION: ENTRY_VERSION,
    WIZARD_STEPS: WIZARD_STEPS,
    PLAN_FIELDS: PLAN_FIELDS,
    INSTRUMENTS: INSTRUMENTS,
    SESSIONS: SESSIONS,
    SETUPS: SETUPS,
    BACKTESTS: BACKTESTS,
    CONFLUENCES: CONFLUENCES,
    BROKEN_RULES: BROKEN_RULES,
    EMOTIONS: EMOTIONS,
    stepById: stepById,
    optionLabel: optionLabel,
    sessionClock: sessionClock,
    sessionPhrase: sessionPhrase,
    sessionFromLocal: sessionFromLocal,
    sessionTag: sessionTag,
    sessionForMinute: sessionForMinute,
    inferExitReason: inferExitReason,
    inferGrade: inferGrade,
    sanitizeCustom: sanitizeCustom,
    readCustomStore: readCustomStore,
    addCustom: addCustom,
    removeCustom: removeCustom,
    phraseVariant: phraseVariant,
    summarySeed: summarySeed,
    formatSummaryMoney: formatSummaryMoney,
    writeTradeSummary: writeTradeSummary,
    coachingTakeaway: coachingTakeaway,
    dailyRecap: dailyRecap,
    patternInsights: patternInsights,
    weeklyInsights: weeklyInsights,
    guidePlanText: guidePlanText,
    migrateTrade: migrateTrade,
    migrateNote: migrateNote,
    readGuidedTrade: readGuidedTrade,
    readGuidedNote: readGuidedNote,
    syncAdherence: syncAdherence,
    deriveResult: deriveResult,
    assembleGuideTrade: assembleGuideTrade,
    adherenceOf: adherenceOf,
    backtestOf: backtestOf
  };
});
