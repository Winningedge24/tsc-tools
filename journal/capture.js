/* Fast trade log and the short journal flows.
   A trade is journaled when it has reflection answers (setup, plan,
   feeling, grade, summary, and the rest). A fast log and a broker
   import do not. Existing trades that already have those answers stay
   journaled. Session is inferred from the clock and is not an answer. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) {
    root.TscJournalCapture = api;
    if (root.TscJournal) {
      root.TscJournal.isJournaled = api.isJournaled;
      root.TscJournal.unjournaledTrades = api.unjournaledTrades;
      root.TscJournal.inferSession = api.inferSession;
      root.TscJournal.sessionLabel = api.sessionLabel;
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var journalApi = loadJournal();

  function loadJournal() {
    if (typeof require === "function") {
      try { return require("./journal.js"); }
      catch (err) { /* browser */ }
    }
    var scope = typeof globalThis !== "undefined" ? globalThis : this;
    return (scope && scope.TscJournal) || {};
  }

  var TRADE_QUESTIONS = [
    {
      id: "setup",
      title: "What was the setup?",
      prompt: "Name the setup, then say whether you have tested it. Other is there when the list misses yours."
    },
    {
      id: "plan",
      title: "Did you follow your plan?",
      prompt: "All, partly, or no. If a rule broke, tap it. Other covers a rule that is not on the list."
    },
    {
      id: "feeling",
      title: "How did you feel?",
      prompt: "The feeling before the click. Other is a word of your own."
    }
  ];

  var DAY_QUESTIONS = [
    {
      id: "plan",
      title: "What was the plan?",
      prompt: "Bias, size of the day, and what you will focus on. Chips only."
    },
    {
      id: "checkin",
      title: "How did the session go?",
      prompt: "Did you follow the plan, and did you honor the max loss?"
    },
    {
      id: "lesson",
      title: "What is the lesson?",
      prompt: "One takeaway. Other is a sentence of your own."
    }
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

  var BROKEN = [
    { id: "early", label: "Entered early" },
    { id: "no-stop", label: "No stop" },
    { id: "moved-stop", label: "Moved stop" },
    { id: "oversized", label: "Oversized" },
    { id: "revenge", label: "Revenge trade" },
    { id: "fomo", label: "FOMO chase" },
    { id: "held", label: "Held too long" },
    { id: "cut-winner", label: "Cut winner early" },
    { id: "other", label: "Other" }
  ];

  var FEELINGS = [
    { id: "calm", label: "Calm" },
    { id: "confident", label: "Confident" },
    { id: "anxious", label: "Anxious" },
    { id: "impatient", label: "Impatient" },
    { id: "greedy", label: "Greedy" },
    { id: "fearful", label: "Fearful" },
    { id: "bored", label: "Bored" },
    { id: "tilted", label: "Tilted" },
    { id: "other", label: "Other" }
  ];

  var BACKTEST_CHOICES = [
    { id: "50-plus", label: "Yes, backtested with 50+ trades" },
    { id: "few", label: "Yes, a few trades" },
    { id: "forward", label: "Forward-testing it now" },
    { id: "none", label: "No" },
    { id: "other", label: "Other" }
  ];

  var PLAN_CHOICES = [
    { id: "all", label: "All rules" },
    { id: "partly", label: "Partly" },
    { id: "none", label: "No" },
    { id: "other", label: "Other" }
  ];

  var LESSONS = [
    { id: "aplus", label: "Wait for A+ setups" },
    { id: "stop-first", label: "Stop before entry" },
    { id: "no-revenge", label: "No revenge trades" },
    { id: "stand-down", label: "Stand down after a loss" },
    { id: "other", label: "Other" }
  ];

  function optionLabel(options, id) {
    var key = String(id == null ? "" : id);
    for (var i = 0; i < options.length; i++) {
      if (options[i].id === key) return options[i].label;
    }
    return "";
  }

  function isJournaled(trade) {
    if (!trade || typeof trade !== "object") return false;
    if (String(trade.setup || "").trim()) return true;
    if (String(trade.planAdherence || "").trim()) return true;
    if (String(trade.grade || "").trim()) return true;
    if (String(trade.backtest || "").trim()) return true;
    if (String(trade.emotionBefore || "").trim() || String(trade.emotionDuring || "").trim()) return true;
    if (String(trade.summary || "").trim()) return true;
    if (trade.followedRules === true || trade.followedRules === false) return true;
    if (trade.emotions && trade.emotions.length) return true;
    if (trade.brokenRules && trade.brokenRules.length) return true;
    if (trade.confluences && trade.confluences.length) return true;
    if (trade.mistakes && trade.mistakes.length) return true;
    var answers = trade.answers;
    if (answers && typeof answers === "object" && !Array.isArray(answers)) {
      var keys = Object.keys(answers);
      for (var i = 0; i < keys.length; i++) {
        var value = answers[keys[i]];
        if (Array.isArray(value) && value.length) return true;
        if (value != null && typeof value !== "object" && String(value).trim()) return true;
      }
    }
    return trade.journaled === true;
  }

  function unjournaledTrades(trades) {
    return (Array.isArray(trades) ? trades : []).filter(function (trade) {
      return trade && !isJournaled(trade);
    }).slice().sort(function (a, b) {
      var at = String(a.tradedAt || "");
      var bt = String(b.tradedAt || "");
      if (at !== bt) return at < bt ? 1 : -1;
      var ac = String(a.createdAt || "");
      var bc = String(b.createdAt || "");
      if (ac !== bc) return ac < bc ? 1 : -1;
      return String(a.id || "") < String(b.id || "") ? 1 : -1;
    });
  }

  function inferSession(tradedAt) {
    var match = /T(\d{2}):(\d{2})/.exec(String(tradedAt || ""));
    if (!match) return "";
    var minutes = Number(match[1]) * 60 + Number(match[2]);
    if (minutes < 9 * 60 + 30) return "pre-market";
    if (minutes < 10 * 60 + 30) return "ny-open";
    if (minutes < 12 * 60 + 30) return "mid-morning";
    if (minutes < 15 * 60 + 15) return "mid-day";
    if (minutes < 16 * 60 + 30) return "power-hour";
    return "after-hours";
  }

  function sessionLabel(id) {
    var sessions = [
      ["pre-market", "Pre-market"],
      ["ny-open", "NY open"],
      ["mid-morning", "Mid-morning"],
      ["mid-day", "Mid-day"],
      ["power-hour", "Power hour"],
      ["after-hours", "After hours"]
    ];
    for (var i = 0; i < sessions.length; i++) {
      if (sessions[i][0] === id) return sessions[i][1];
    }
    return "";
  }

  function buildFastTrade(input, meta) {
    var source = input || {};
    var info = meta || {};
    var now = info.now;
    var tradedAt = String(source.tradedAt || "").trim();
    var sessionInfo = journalApi.sessionFromLocal ? journalApi.sessionFromLocal(tradedAt, info.timeZone) : null;
    var session = sessionInfo && sessionInfo.id ? sessionInfo.id : inferSession(tradedAt);
    var symbol = String(source.symbol || "").trim();
    var pointValue = source.pointValue;
    if (pointValue == null || pointValue === "") {
      if (journalApi.pointValueFor) pointValue = journalApi.pointValueFor(symbol);
    }
    var entry = source.entry;
    var exit = source.exit;
    var pnl = source.pnl;
    var pnlMode = "manual";
    if ((pnl == null || pnl === "") && entry !== "" && entry != null && exit !== "" && exit != null && journalApi.calcPnlFromPrices) {
      pnl = journalApi.calcPnlFromPrices({
        side: source.side,
        entry: entry,
        exit: exit,
        size: source.size || 1,
        pointValue: pointValue
      });
      pnlMode = "points";
    } else if (entry !== "" && entry != null && exit !== "" && exit != null) {
      pnlMode = "points";
    }
    var raw = {
      id: info.id || (journalApi.createId ? journalApi.createId() : "trade"),
      createdAt: info.createdAt || now,
      updatedAt: now,
      tradedAt: tradedAt,
      symbol: symbol,
      side: source.side,
      size: source.size,
      entry: entry === "" ? null : entry,
      exit: exit === "" ? null : exit,
      stop: null,
      target: null,
      pnl: pnl,
      pnlMode: pnlMode,
      pointValue: pointValue,
      setup: "",
      tags: [],
      followedRules: null,
      emotions: [],
      mistakes: [],
      notes: "",
      chartUrl: "",
      sample: false,
      session: session,
      journaled: false,
      needsReview: false,
      entryVersion: journalApi.ENTRY_VERSION || 2
    };
    return journalApi.normalizeTrade(raw);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function applyReflection(trade, input, meta) {
    var source = input || {};
    var info = meta || {};
    var next = clone(trade || {});
    var setup = source.setup === "other"
      ? String(source.setupOther || "").trim()
      : (optionLabel(SETUPS, source.setup) || String(source.setup || "").trim());
    var backtest = source.backtest === "other" ? "" : String(source.backtest || "");
    var answers = next.answers && typeof next.answers === "object" && !Array.isArray(next.answers) ? clone(next.answers) : {};
    if (source.backtest === "other" && String(source.backtestOther || "").trim()) answers.backtestOther = String(source.backtestOther).trim().slice(0, 80);
    else delete answers.backtestOther;
    var plan = source.planAdherence === "other" ? "" : String(source.planAdherence || "");
    if (source.planAdherence === "other" && String(source.planOther || "").trim()) answers.planOther = String(source.planOther).trim().slice(0, 80);
    else delete answers.planOther;
    var brokenIds = Array.isArray(source.brokenRules) ? source.brokenRules : [];
    var brokenLabels = [];
    brokenIds.forEach(function (id) {
      if (id === "other") return;
      var label = optionLabel(BROKEN, id) || String(id || "").trim();
      if (label && brokenLabels.indexOf(label) === -1) brokenLabels.push(label);
    });
    var brokenOther = String(source.brokenOther || "").trim();
    if (brokenOther && brokenLabels.indexOf(brokenOther) === -1) brokenLabels.push(brokenOther.slice(0, 40));
    var feeling = source.feeling === "other"
      ? String(source.feelingOther || "").trim().slice(0, 40)
      : (optionLabel(FEELINGS, source.feeling) || String(source.feeling || "").trim());
    next.setup = setup;
    next.backtest = backtest;
    next.planAdherence = plan;
    next.followedRules = plan === "all" ? true : plan === "partly" || plan === "none" ? false : next.followedRules;
    next.brokenRules = plan === "all" ? [] : brokenLabels;
    next.mistakes = next.brokenRules.slice();
    next.emotionBefore = feeling;
    next.emotions = feeling ? [feeling] : [];
    next.answers = answers;
    next.needsReview = false;
    next.updatedAt = info.now || next.updatedAt;
    var generated = journalApi.writeTradeSummary ? journalApi.writeTradeSummary(next) : "";
    if (info.summaryTouched && String(source.summary || "").trim()) {
      next.summary = String(source.summary);
      next.summaryEdited = next.summary !== generated;
    } else {
      next.summary = generated;
      next.summaryEdited = false;
    }
    var norm = journalApi.normalizeTrade(next);
    if (norm.ok) norm.trade.journaled = true;
    return norm;
  }

  function lessonText(input) {
    var source = input || {};
    if (source.lesson === "other") return String(source.lessonOther || "").trim().slice(0, 280);
    return optionLabel(LESSONS, source.lesson) || "";
  }

  function buildDayNote(input, meta) {
    var source = input || {};
    var info = meta || {};
    var followed = source.checkinFollowed === "other"
      ? String(source.checkinOther || "").trim().slice(0, 40)
      : String(source.checkinFollowed || "");
    var lesson = lessonText(source);
    var focus = Array.isArray(source.planFocus) ? source.planFocus : [];
    var draft = {
      id: info.id,
      createdAt: info.createdAt || info.now,
      updatedAt: info.now,
      date: source.date,
      plan: "",
      review: "",
      planBias: source.planBias || "",
      planLevels: source.planLevels || "",
      planMaxTrades: source.planMaxTrades,
      planMaxLoss: source.planMaxLoss,
      planFocus: focus,
      checkinFollowed: followed,
      checkinStopped: source.checkinStopped || "",
      checkinLesson: lesson,
      recap: "",
      recapEdited: false
    };
    var planText = journalApi.guidePlanText ? journalApi.guidePlanText(draft) : "";
    if (followed && followed !== "all" && followed !== "partly" && followed !== "none") {
      planText = (planText ? planText + " " : "") + "Check-in: " + followed + ".";
    }
    var dayTrades = Array.isArray(info.trades) ? info.trades : [];
    var recap = journalApi.dailyRecap ? journalApi.dailyRecap(dayTrades, source.date) : { paragraph: "" };
    var review = recap.paragraph || "";
    if (lesson) review = (review ? review + " " : "") + "Lesson: " + lesson + ".";
    draft.plan = planText;
    draft.review = review;
    draft.recap = recap.paragraph || review;
    return journalApi.normalizeNote(draft);
  }

  return {
    TRADE_QUESTIONS: TRADE_QUESTIONS,
    DAY_QUESTIONS: DAY_QUESTIONS,
    SETUPS: SETUPS,
    BROKEN: BROKEN,
    FEELINGS: FEELINGS,
    BACKTEST_CHOICES: BACKTEST_CHOICES,
    PLAN_CHOICES: PLAN_CHOICES,
    LESSONS: LESSONS,
    isJournaled: isJournaled,
    unjournaledTrades: unjournaledTrades,
    inferSession: inferSession,
    sessionLabel: sessionLabel,
    buildFastTrade: buildFastTrade,
    applyReflection: applyReflection,
    buildDayNote: buildDayNote
  };
});
