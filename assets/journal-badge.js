/* Count of trades that still need a journal entry, on the header Journal link. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscJournalBadge = api;
  if (root && root.document) {
    var paint = function () { api.paint(root.document); };
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", paint);
    else paint();
    root.addEventListener("storage", function (event) {
      if (!event || event.key === "tsc-journal-v1") paint();
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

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

  function countFromJournal(data) {
    var trades = data && Array.isArray(data.trades) ? data.trades : [];
    var count = 0;
    trades.forEach(function (trade) { if (trade && !isJournaled(trade)) count += 1; });
    return count;
  }

  function paint(doc) {
    if (!doc || !doc.querySelectorAll) return 0;
    var count = 0;
    try {
      count = countFromJournal(JSON.parse(doc.defaultView.localStorage.getItem("tsc-journal-v1") || "null"));
    } catch (err) {
      count = 0;
    }
    var label = count === 1 ? "1 trade to journal" : count + " trades to journal";
    function place(node, mark) {
      if (!node) return;
      var badge = node.querySelector(".nav-count");
      if (!count) {
        if (badge) badge.remove();
        if (mark) node.removeAttribute("data-journal-count");
        return;
      }
      if (!badge) {
        badge = doc.createElement("span");
        badge.className = "nav-count";
        node.appendChild(badge);
      }
      badge.textContent = String(count);
      badge.setAttribute("aria-label", label);
      if (mark) node.setAttribute("data-journal-count", String(count));
    }
    Array.prototype.forEach.call(doc.querySelectorAll("[data-nav='journal']"), function (link) {
      place(link, true);
    });
    place(doc.getElementById("more-btn"), false);
    return count;
  }

  return { isJournaled: isJournaled, countFromJournal: countFromJournal, paint: paint };
});
