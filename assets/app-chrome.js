/* Phone app bar, bottom tabs, and the More sheet. Desktop keeps the top menu. */
(function () {
  "use strict";
  if (window.__tscAppChrome) return;
  window.__tscAppChrome = true;

  var brand = document.querySelector(".brand");
  var bar = document.querySelector(".topbar-inner");
  if (!brand || !bar) return;

  var mq = window.matchMedia("(max-width: 768px)");
  var root = brand.getAttribute("href") || "./";
  var page = document.body.getAttribute("data-page") || "";
  var home = root;
  var journal = root + "journal/";
  var studies = document.querySelector('a[data-nav="studies"]');
  var sheetOpen = false;
  var lastFocus = null;

  var titles = {
    home: "Dashboard",
    journal: "Journal",
    calculator: "Calculator",
    tape: "Hype Tape",
    pit: "Meme Pit",
    studies: "Studies",
    news: "News",
    backtest: "Backtest"
  };

  function icon(name) {
    var body = {
      home: '<path d="M4 11.2 12 4l8 7.2V20a1 1 0 0 1-1 1h-5.2v-5.4H10.2V21H5a1 1 0 0 1-1-1v-8.8Z"/>',
      journal: '<path d="M7 3.5h7.2L19 8.2V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8h4.5M9 12h6M9 16h6"/>',
      log: '<path d="M12 6v12M6 12h12"/>',
      tools: '<rect x="4" y="4" width="7" height="7" rx="1.4"/><rect x="13" y="4" width="7" height="7" rx="1.4"/><rect x="4" y="13" width="7" height="7" rx="1.4"/><rect x="13" y="13" width="7" height="7" rx="1.4"/>',
      more: '<circle cx="6" cy="12" r="1.35" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.35" fill="currentColor" stroke="none"/>',
      studies: '<path d="M5 4.5h10.5L19 8v11.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1Z"/><path d="M8 11h8M8 15h5"/>'
    };
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + body[name] + "</svg>";
  }

  function currentTitle() {
    if (page === "journal" && location.hash === "#log") return "Log a trade";
    if (titles[page]) return titles[page];
    var heading = document.querySelector("#app h1, h1");
    var text = heading ? heading.textContent.replace(/\s+/g, " ").trim() : "";
    if ((location.pathname || "").indexOf("trading-class") !== -1) return text || "Academy";
    return text || "TSC";
  }

  var titleEl = document.createElement("p");
  titleEl.className = "app-title";
  titleEl.id = "app-title";
  brand.insertAdjacentElement("afterend", titleEl);

  function paintTitle() {
    titleEl.textContent = currentTitle();
  }

  function activeTab() {
    var hash = location.hash || "";
    if (page === "journal" && hash === "#log") return "log";
    if (page === "journal") return "journal";
    if (page === "home" && hash === "#hub-tools") return "tools";
    if (page === "calculator" || page === "tape" || page === "pit" || page === "backtest") return "tools";
    if (page === "studies") return "studies";
    if (page === "home") return "home";
    if (page === "news") return "more";
    if ((location.pathname || "").indexOf("trading-class") !== -1) return "more";
    return "home";
  }

  var tabs = document.createElement("nav");
  tabs.className = "app-tabs";
  tabs.setAttribute("aria-label", "Sections");

  function addLink(id, label, href, iconName, extra) {
    var link = document.createElement("a");
    link.className = "app-tab" + (extra ? " " + extra : "");
    link.href = href;
    link.setAttribute("data-app-tab", id);
    link.innerHTML = icon(iconName) + "<span></span>";
    link.querySelector("span").textContent = label;
    tabs.appendChild(link);
    return link;
  }

  addLink("home", "Dashboard", home, "home");
  addLink("journal", "Journal", journal, "journal");
  addLink("log", "Log trade", journal + "#log", "log", "app-tab-log");
  if (studies) addLink("studies", "Studies", studies.getAttribute("href"), "studies");
  else addLink("tools", "Tools", home + "#hub-tools", "tools");

  var moreBtn = document.createElement("button");
  moreBtn.type = "button";
  moreBtn.className = "app-tab";
  moreBtn.setAttribute("data-app-tab", "more");
  moreBtn.setAttribute("aria-expanded", "false");
  moreBtn.setAttribute("aria-controls", "app-sheet");
  moreBtn.innerHTML = icon("more") + "<span></span>";
  moreBtn.querySelector("span").textContent = "More";
  tabs.appendChild(moreBtn);
  document.body.appendChild(tabs);

  var sheet = document.createElement("div");
  sheet.className = "app-sheet";
  sheet.id = "app-sheet";
  sheet.hidden = true;
  sheet.innerHTML =
    '<button type="button" class="app-sheet-backdrop" data-app-close="1">Close</button>' +
    '<div class="app-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="app-sheet-title">' +
      '<div class="app-sheet-grab" aria-hidden="true"></div>' +
      '<div class="app-sheet-head"><h2 id="app-sheet-title">More</h2>' +
      '<button type="button" class="app-sheet-close" data-app-close="1">Close</button></div>' +
      '<div class="app-sheet-body"></div>' +
    "</div>";
  document.body.appendChild(sheet);
  var sheetBody = sheet.querySelector(".app-sheet-body");

  function addSheetLink(label, href) {
    var link = document.createElement("a");
    link.className = "app-sheet-link";
    link.href = href;
    link.textContent = label;
    sheetBody.appendChild(link);
  }

  addSheetLink("News", root + "news/");
  addSheetLink("Trading Academy", root + "trading-class/");
  addSheetLink("Dictionary", root + "trading-class/#/glossary");
  addSheetLink("My Progress", root + "trading-class/#/progress");
  addSheetLink("Position calculator", root + "calculator/");
  addSheetLink("Replay backtest", root + "backtest/");
  addSheetLink("Hype Tape", root + "meme-screener/");
  addSheetLink("Meme Pit", root + "meme-coins/");
  if (page === "news") {
    var newsLink = sheetBody.querySelector('a[href$="news/"]');
    if (newsLink) newsLink.setAttribute("aria-current", "page");
  }
  if (page === "backtest") {
    var backtestLink = sheetBody.querySelector('a[href$="backtest/"]');
    if (backtestLink) backtestLink.setAttribute("aria-current", "page");
  }

  function paintActive() {
    var on = activeTab();
    Array.prototype.forEach.call(tabs.querySelectorAll("[data-app-tab]"), function (el) {
      var match = el.getAttribute("data-app-tab") === on;
      if (el.tagName === "BUTTON") {
        el.classList.toggle("is-active", match || sheetOpen);
        el.setAttribute("aria-expanded", sheetOpen ? "true" : "false");
        el.removeAttribute("aria-current");
      } else if (match) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
  }

  function openSheet() {
    if (!mq.matches) return;
    lastFocus = document.activeElement;
    sheet.hidden = false;
    sheetOpen = true;
    document.body.classList.add("app-sheet-open");
    paintActive();
    var close = sheet.querySelector(".app-sheet-close");
    if (close) close.focus();
  }

  function closeSheet(focusBack) {
    sheet.hidden = true;
    sheetOpen = false;
    document.body.classList.remove("app-sheet-open");
    paintActive();
    if (focusBack && lastFocus && lastFocus.focus) lastFocus.focus();
  }

  tabs.addEventListener("click", function (event) {
    var link = event.target.closest("[data-app-tab='log']");
    if (!link || page !== "journal" || location.hash !== "#log") return;
    event.preventDefault();
    document.dispatchEvent(new CustomEvent("tsc-journal-log"));
  });
  moreBtn.addEventListener("click", function () {
    if (sheetOpen) closeSheet(false);
    else openSheet();
  });
  sheet.addEventListener("click", function (event) {
    if (event.target.closest("[data-app-close]")) closeSheet(true);
    if (event.target.closest("a")) closeSheet(false);
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && sheetOpen) {
      event.preventDefault();
      closeSheet(true);
    }
  });

  function applyMode() {
    document.body.classList.toggle("app-phone", mq.matches);
    if (!mq.matches) closeSheet(false);
    paintTitle();
    paintActive();
  }
  if (mq.addEventListener) mq.addEventListener("change", applyMode);
  else if (mq.addListener) mq.addListener(applyMode);
  window.addEventListener("hashchange", function () {
    closeSheet(false);
    paintTitle();
    paintActive();
  });

  var host = document.getElementById("app");
  if (host && window.MutationObserver) {
    var observer = new MutationObserver(function () {
      paintTitle();
      paintActive();
    });
    observer.observe(host, { childList: true, subtree: true, characterData: true });
  }
  applyMode();
})();

/* Active Backtesting Replay time. Counts only while /backtest/ is visible
   and the trader has interacted in the last minute. Stored locally so the
   dashboard can unlock avatar borders. Does not touch backtest/app.js. */
(function () {
  "use strict";
  if (window.__tscReplayClock) return;
  window.__tscReplayClock = true;
  if (!document.body || document.body.getAttribute("data-page") !== "backtest") return;

  var KEY = "tsc-replay-active-v1";
  var IDLE_MS = 60000;
  var MAX_SECONDS = 100000000;
  var lastInteract = 0;

  function readSeconds() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return 0;
      var data = JSON.parse(raw);
      var seconds = typeof data === "number" ? data : Number(data && data.seconds);
      if (!isFinite(seconds) || seconds < 0) return 0;
      return Math.min(MAX_SECONDS, Math.floor(seconds));
    } catch (err) { return 0; }
  }

  function writeSeconds(seconds) {
    var safe = Math.max(0, Math.min(MAX_SECONDS, Math.floor(seconds)));
    try {
      localStorage.setItem(KEY, JSON.stringify({ seconds: safe, updatedAt: new Date().toISOString() }));
    } catch (err) { /* private mode still shows the in-memory second */ }
  }

  function mark() { lastInteract = Date.now(); }

  ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"].forEach(function (name) {
    document.addEventListener(name, mark, { passive: true, capture: true });
  });

  window.setInterval(function () {
    if (document.visibilityState !== "visible") return;
    if (!lastInteract || Date.now() - lastInteract > IDLE_MS) return;
    writeSeconds(readSeconds() + 1);
  }, 1000);
})();
