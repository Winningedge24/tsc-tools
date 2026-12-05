/* Hub greeting. Local clock, optional first name, resume chips.
   No network. Name is stored under tsc-profile-v1. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscHubHello = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PROFILE_KEY = "tsc-profile-v1";
  var JOURNAL_KEY = "tsc-journal-v1";
  var ACADEMY_KEY = "tsc-trading-academy-v1";

  function greetingWhen(hour) {
    var h = Number(hour);
    if (h >= 5 && h <= 11) return "Good morning";
    if (h >= 12 && h <= 16) return "Good afternoon";
    if (h >= 17 && h <= 21) return "Good evening";
    return "Still up";
  }

  function cleanName(value) {
    var text = String(value == null ? "" : value).replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/[<>&"']/g, "").replace(/\s+/g, " ").trim();
    if (text.length > 24) text = text.slice(0, 24).trim();
    return text;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function greetingLine(hour, name) {
    var who = cleanName(name) || "trader";
    return greetingWhen(hour) + ", " + who + " \uD83D\uDC4B";
  }

  function readProfile(raw) {
    if (raw == null || raw === "") return { name: "" };
    try {
      var data = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!data || typeof data !== "object") return { name: "" };
      return { name: cleanName(data.name) };
    } catch (err) {
      return { name: cleanName(raw) };
    }
  }

  function profileJson(name) {
    return JSON.stringify({ name: cleanName(name) });
  }

  function isJournaledTrade(trade) {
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

  function journalStatLine(journal) {
    var trades = journal && Array.isArray(journal.trades) ? journal.trades : [];
    if (!trades.length) return "";
    var wins = 0;
    var open = 0;
    trades.forEach(function (trade) {
      var pnl = Number(trade && trade.pnl);
      if (pnl > 0) wins += 1;
      if (trade && !isJournaledTrade(trade)) open += 1;
    });
    var rate = Math.round((wins / trades.length) * 100);
    var line = trades.length + (trades.length === 1 ? " trade" : " trades") + " · " + rate + "% win rate";
    if (open) line += " · " + open + " to journal";
    return line;
  }

  function resumeChips(input) {
    var data = input || {};
    var chips = [];
    var progress = data.academy && typeof data.academy === "object" ? data.academy : {};
    var done = {};
    (Array.isArray(progress.completed) ? progress.completed : []).forEach(function (id) { done[String(id)] = true; });
    var courses = Array.isArray(data.courses) ? data.courses : [];
    var pick = null;
    courses.forEach(function (course) {
      if (pick) return;
      var chapters = Array.isArray(course.chapters) ? course.chapters : [];
      var any = chapters.some(function (chapter) { return done[chapter.id]; });
      if (!any) return;
      var next = null;
      chapters.forEach(function (chapter) { if (!next && !done[chapter.id]) next = chapter; });
      if (next) pick = { course: course, chapter: next };
    });
    if (pick) {
      var hash = pick.course.readHash
        ? pick.course.readHash.replace("{id}", encodeURIComponent(pick.chapter.id))
        : "trading-class/";
      chips.push({
        href: hash,
        label: "Continue: " + (pick.course.short || pick.course.title || "Academy") + " chapter " + pick.chapter.number
      });
    }
    var trades = data.journal && Array.isArray(data.journal.trades) ? data.journal.trades : [];
    var open = trades.filter(function (trade) { return trade && !isJournaledTrade(trade); }).length;
    if (open) {
      chips.push({
        href: "journal/#journal",
        label: open === 1 ? "1 trade to journal" : open + " trades to journal"
      });
    } else if (trades.length) {
      chips.push({
        href: "journal/",
        label: trades.length === 1 ? "1 saved trade" : trades.length + " saved trades"
      });
    }
    return chips;
  }

  function boot() {
    if (typeof document === "undefined" || !document.getElementById("hub-greeting")) return;
    var greeting = document.getElementById("hub-greeting");
    var nameButton = document.getElementById("hub-name");
    var clearButton = document.getElementById("hub-name-clear");
    var form = document.getElementById("hub-name-form");
    var input = document.getElementById("hub-name-input");
    var resume = document.getElementById("hub-resume");

    function storedProfile() {
      try { return readProfile(window.localStorage.getItem(PROFILE_KEY)); }
      catch (err) { return { name: "" }; }
    }
    function paint() {
      var profile = storedProfile();
      var hour = new Date().getHours();
      greeting.textContent = greetingLine(hour, profile.name);
      var who = profile.name || "trader";
      document.title = greetingWhen(hour) + ", " + who + " · TSC Tools";
      nameButton.textContent = profile.name ? "Edit name" : "Add your name";
      clearButton.hidden = !profile.name;
    }
    function saveName(value) {
      var name = cleanName(value);
      try {
        if (!name) window.localStorage.removeItem(PROFILE_KEY);
        else window.localStorage.setItem(PROFILE_KEY, profileJson(name));
      } catch (err) { /* ignore */ }
      form.hidden = true;
      paint();
    }
    nameButton.addEventListener("click", function () {
      input.value = storedProfile().name;
      form.hidden = false;
      input.focus();
    });
    clearButton.addEventListener("click", function () { saveName(""); });
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      saveName(input.value);
    });
    paint();

    function journalData() {
      try { return JSON.parse(window.localStorage.getItem(JOURNAL_KEY) || "null"); }
      catch (err) { return null; }
    }
    var stat = document.getElementById("hub-journal-stat");
    if (stat) {
      var line = journalStatLine(journalData());
      if (line) stat.textContent = line;
    }
    function academyData() {
      try { return JSON.parse(window.localStorage.getItem(ACADEMY_KEY) || "null"); }
      catch (err) { return null; }
    }
    function paintResume(courses) {
      var chips = resumeChips({ journal: journalData(), academy: academyData(), courses: courses || [] });
      resume.innerHTML = chips.map(function (chip) {
        return '<a href="' + escapeHtml(chip.href) + '">' + escapeHtml(chip.label) + "</a>";
      }).join("");
    }
    var academy = academyData();
    var journal = journalData();
    if (!academy && !(journal && journal.trades && journal.trades.length)) return;
    if (!academy) { paintResume([]); return; }
    var specs = [
      { file: "trading-class/book.json", short: "Trading Words", readHash: "trading-class/#/read/{id}/0" },
      { file: "trading-class/indicators.json", short: "Indicators", readHash: "trading-class/#/tools/read/{id}/0" },
      { file: "trading-class/ict.json", short: "ICT", readHash: "trading-class/#/ict/read/{id}/0" }
    ];
    Promise.all(specs.map(function (spec) {
      return fetch(spec.file).then(function (response) { return response.json(); }).then(function (book) {
        return { short: spec.short, readHash: spec.readHash, chapters: (book.chapters || []).map(function (chapter) {
          return { id: chapter.id, number: chapter.number, title: chapter.title };
        }) };
      }).catch(function () { return null; });
    })).then(function (courses) {
      paintResume(courses.filter(Boolean));
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }

  return {
    PROFILE_KEY: PROFILE_KEY,
    JOURNAL_KEY: JOURNAL_KEY,
    ACADEMY_KEY: ACADEMY_KEY,
    greetingWhen: greetingWhen,
    greetingLine: greetingLine,
    cleanName: cleanName,
    escapeHtml: escapeHtml,
    readProfile: readProfile,
    profileJson: profileJson,
    isJournaledTrade: isJournaledTrade,
    resumeChips: resumeChips,
    journalStatLine: journalStatLine
  };
});
