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

/* Global Help & Support. Inserted before site-nav.js lays out the sidebar,
   and mounted on every page that loads this file. */
(function () {
  "use strict";
  if (window.__tscHelp) return;
  window.__tscHelp = true;

  var script = document.currentScript;
  if (!document.querySelector('link[href*="app-chrome.css"]')) {
    var href = "assets/app-chrome.css?v=1";
    var src = script && script.getAttribute("src");
    if (src) href = src.replace(/app-chrome\.js(\?.*)?$/, "app-chrome.css?v=1");
    var sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = href;
    document.head.appendChild(sheet);
  }

  var menu = document.getElementById("site-menu");
  if (menu && !document.getElementById("nav-help")) {
    var block = document.createElement("div");
    block.className = "nav-support-block";
    var label = document.createElement("p");
    label.className = "nav-group nav-support";
    label.textContent = "Support";
    var item = document.createElement("button");
    item.type = "button";
    item.className = "menu-link";
    item.id = "nav-help";
    item.setAttribute("data-tsc-help", "key");
    item.setAttribute("aria-haspopup", "dialog");
    item.setAttribute("aria-controls", "db-help-dialog");
    item.innerHTML = '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M9.6 9.5a2.4 2.4 0 1 1 3.8 1.9c-.8.4-1.4 1.1-1.4 1.9V14.2"/><circle cx="12" cy="17.2" r="0.9" fill="currentColor" stroke="none"/></svg>Help &amp; Support';
    block.appendChild(label);
    block.appendChild(item);
    menu.appendChild(block);
  }

  var FORMULA = '"[Your Broker / Platform] export trades to CSV"';
  var EXAMPLES = [
    "TopstepX export trades CSV",
    "Tradovate trade history CSV",
    "NinjaTrader export executions CSV",
    "Thinkorswim trade history CSV"
  ];

  var dialog = document.getElementById("db-help-dialog");
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "db-help-dialog";
    dialog.className = "tsc-help";
    dialog.setAttribute("aria-labelledby", "db-help-title");
    dialog.innerHTML = "<div class=\"tsc-help-sheet\">\n      <div class=\"bt-db-guide-head\">\n        <h2 id=\"db-help-title\">Help &amp; Support</h2>\n        <div class=\"bt-db-guide-tabs\" id=\"db-help-tabs\" role=\"tablist\" aria-label=\"Help guides\">\n          <button type=\"button\" role=\"tab\" id=\"db-help-tab-key\" aria-selected=\"true\" aria-controls=\"db-help-panel-key\" tabindex=\"0\">Databento API Key</button>\n          <button type=\"button\" role=\"tab\" id=\"db-help-tab-csv\" aria-selected=\"false\" aria-controls=\"db-help-panel-csv\" tabindex=\"-1\">Trade Journal CSV Guide</button>\n        </div>\n        <button type=\"button\" class=\"bt-db-guide-x\" id=\"db-help-close\" aria-label=\"Close\">\n          <svg viewBox=\"0 0 16 16\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 4 L12 12 M12 4 L4 12\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\"/></svg>\n        </button>\n      </div>\n      <div class=\"tsc-help-body\">\n<div class=\"bt-db-guide-panel\" id=\"db-help-panel-key\" role=\"tabpanel\" aria-labelledby=\"db-help-tab-key\">\n          <aside class=\"tsc-help-callout\" id=\"tsc-help-callout\">\n            <p class=\"tsc-help-kicker\">Step 1</p>\n            <h3>Open your Databento API keys</h3>\n            <p>Go to <strong>Backtesting → Create Session → Historical data → Databento API key</strong>. The <strong>Databento API keys</strong> link is right under that field.</p>\n            <a class=\"tsc-help-btn\" href=\"https://databento.com/portal/keys\" target=\"_blank\" rel=\"noopener\">Open Databento API keys</a>\n          </aside>\n\n          <p class=\"bt-db-guide-lead\">How to get your Databento API key</p>\n          <ol class=\"bt-db-guide-steps\">\n            <li class=\"bt-db-step\">\n              <div class=\"bt-db-step-copy\">\n                <span class=\"bt-db-step-num\">1</span>\n                <div>\n                  <h3>Sign up or log in at Databento</h3>\n                  <p>Open the Databento portal and create an account or sign in. New accounts include free starter credit.</p>\n                  <a class=\"tsc-help-btn\" href=\"https://databento.com/portal/keys\" target=\"_blank\" rel=\"noopener\">Open Databento Portal ↗</a>\n                </div>\n              </div>\n              <div class=\"bt-db-figure\" role=\"img\" aria-label=\"Databento sign-up page with Create free account highlighted and a free starter credit callout\">\n                <svg viewBox=\"0 0 640 236\" aria-hidden=\"true\">\n                  <rect class=\"win\" x=\"8\" y=\"8\" width=\"624\" height=\"220\" rx=\"14\"/>\n                  <rect class=\"bar\" x=\"9\" y=\"9\" width=\"622\" height=\"36\" rx=\"13\"/>\n                  <rect class=\"bar\" x=\"9\" y=\"28\" width=\"622\" height=\"17\"/>\n                  <line class=\"rule\" x1=\"20\" y1=\"45\" x2=\"620\" y2=\"45\"/>\n                  <circle class=\"dot-r\" cx=\"30\" cy=\"27\" r=\"5\"/>\n                  <circle class=\"dot-y\" cx=\"48\" cy=\"27\" r=\"5\"/>\n                  <circle class=\"dot-g\" cx=\"66\" cy=\"27\" r=\"5\"/>\n                  <rect class=\"url\" x=\"86\" y=\"16\" width=\"168\" height=\"22\" rx=\"11\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"170\" y=\"31\" text-anchor=\"middle\">databento.com</text>\n                  <rect class=\"soft\" x=\"24\" y=\"64\" width=\"172\" height=\"108\" rx=\"12\"/>\n                  <text class=\"on-soft\" font-size=\"14\" font-weight=\"700\" x=\"110\" y=\"104\" text-anchor=\"middle\">Free starter</text>\n                  <text class=\"on-soft\" font-size=\"14\" font-weight=\"700\" x=\"110\" y=\"124\" text-anchor=\"middle\">credit</text>\n                  <text class=\"muted\" font-size=\"12\" x=\"110\" y=\"148\" text-anchor=\"middle\">New accounts</text>\n                  <rect class=\"card\" x=\"216\" y=\"60\" width=\"396\" height=\"152\" rx=\"12\"/>\n                  <text font-size=\"15\" font-weight=\"700\" x=\"236\" y=\"88\">Sign up or log in</text>\n                  <rect class=\"field\" x=\"236\" y=\"100\" width=\"356\" height=\"28\" rx=\"7\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"248\" y=\"119\">you@email.com</text>\n                  <rect class=\"field\" x=\"236\" y=\"136\" width=\"356\" height=\"28\" rx=\"7\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"248\" y=\"155\">Password</text>\n                  <rect class=\"accent\" x=\"236\" y=\"172\" width=\"356\" height=\"30\" rx=\"8\"/>\n                  <text class=\"on-accent\" font-size=\"13\" font-weight=\"700\" x=\"414\" y=\"192\" text-anchor=\"middle\">Create free account</text>\n                  <rect class=\"ring\" x=\"230\" y=\"166\" width=\"368\" height=\"42\" rx=\"11\"/>\n                  <path class=\"arrow\" d=\"M196 118 C214 118 214 187 226 187\"/>\n                  <path class=\"arrow\" d=\"M218 181 L228 187 L218 193\"/>\n                </svg>\n              </div>\n            </li>\n            <li class=\"bt-db-step\">\n              <div class=\"bt-db-step-copy\">\n                <span class=\"bt-db-step-num\">2</span>\n                <div>\n                  <h3>Open API Keys in the Portal</h3>\n                  <p>In the Databento portal, choose API Keys in the left sidebar.</p>\n                </div>\n              </div>\n              <div class=\"bt-db-figure\" role=\"img\" aria-label=\"Databento portal sidebar with API Keys highlighted\">\n                <svg viewBox=\"0 0 640 236\" aria-hidden=\"true\">\n                  <rect class=\"win\" x=\"8\" y=\"8\" width=\"624\" height=\"220\" rx=\"14\"/>\n                  <rect class=\"bar\" x=\"9\" y=\"9\" width=\"622\" height=\"36\" rx=\"13\"/>\n                  <rect class=\"bar\" x=\"9\" y=\"28\" width=\"622\" height=\"17\"/>\n                  <line class=\"rule\" x1=\"20\" y1=\"45\" x2=\"620\" y2=\"45\"/>\n                  <circle class=\"dot-r\" cx=\"30\" cy=\"27\" r=\"5\"/>\n                  <circle class=\"dot-y\" cx=\"48\" cy=\"27\" r=\"5\"/>\n                  <circle class=\"dot-g\" cx=\"66\" cy=\"27\" r=\"5\"/>\n                  <rect class=\"url\" x=\"86\" y=\"16\" width=\"220\" height=\"22\" rx=\"11\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"196\" y=\"31\" text-anchor=\"middle\">databento.com/portal</text>\n                  <rect class=\"card\" x=\"24\" y=\"60\" width=\"188\" height=\"152\" rx=\"12\"/>\n                  <text class=\"muted\" font-size=\"12\" font-weight=\"700\" x=\"40\" y=\"86\">Portal</text>\n                  <text font-size=\"13\" x=\"48\" y=\"114\">Catalog</text>\n                  <rect class=\"hi\" x=\"36\" y=\"124\" width=\"164\" height=\"32\" rx=\"8\"/>\n                  <text class=\"on-soft\" font-size=\"13\" font-weight=\"700\" x=\"48\" y=\"145\">API Keys</text>\n                  <rect class=\"ring\" x=\"30\" y=\"118\" width=\"176\" height=\"44\" rx=\"10\"/>\n                  <text font-size=\"13\" x=\"48\" y=\"180\">Billing</text>\n                  <text font-size=\"13\" x=\"48\" y=\"204\">Usage</text>\n                  <rect class=\"card\" x=\"228\" y=\"60\" width=\"384\" height=\"152\" rx=\"12\"/>\n                  <text font-size=\"15\" font-weight=\"700\" x=\"248\" y=\"92\">API Keys</text>\n                  <text class=\"muted\" font-size=\"12\" x=\"248\" y=\"114\">Manage keys for this account</text>\n                  <line class=\"rule\" x1=\"248\" y1=\"128\" x2=\"588\" y2=\"128\"/>\n                  <text class=\"muted\" font-size=\"12\" font-weight=\"700\" x=\"248\" y=\"152\">Name</text>\n                  <text class=\"muted\" font-size=\"12\" font-weight=\"700\" x=\"430\" y=\"152\">Created</text>\n                  <text class=\"muted\" font-size=\"13\" x=\"248\" y=\"184\">No keys yet</text>\n                  <path class=\"arrow\" d=\"M206 140 H222\"/>\n                  <path class=\"arrow\" d=\"M214 134 L224 140 L214 146\"/>\n                </svg>\n              </div>\n            </li>\n            <li class=\"bt-db-step\">\n              <div class=\"bt-db-step-copy\">\n                <span class=\"bt-db-step-num\">3</span>\n                <div>\n                  <h3>Create and copy your key</h3>\n                  <p>Click Create API key, name it (for example TSC Tools), and copy the generated db- secret. Databento shows it only once.</p>\n                </div>\n              </div>\n              <div class=\"bt-db-figure\" role=\"img\" aria-label=\"Create API key form named TSC Tools with the secret and Copy button highlighted\">\n                <svg viewBox=\"0 0 640 268\" aria-hidden=\"true\">\n                  <rect class=\"win\" x=\"8\" y=\"8\" width=\"624\" height=\"252\" rx=\"14\"/>\n                  <rect class=\"bar\" x=\"9\" y=\"9\" width=\"622\" height=\"36\" rx=\"13\"/>\n                  <rect class=\"bar\" x=\"9\" y=\"28\" width=\"622\" height=\"17\"/>\n                  <line class=\"rule\" x1=\"20\" y1=\"45\" x2=\"620\" y2=\"45\"/>\n                  <circle class=\"dot-r\" cx=\"30\" cy=\"27\" r=\"5\"/>\n                  <circle class=\"dot-y\" cx=\"48\" cy=\"27\" r=\"5\"/>\n                  <circle class=\"dot-g\" cx=\"66\" cy=\"27\" r=\"5\"/>\n                  <rect class=\"url\" x=\"86\" y=\"16\" width=\"268\" height=\"22\" rx=\"11\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"220\" y=\"31\" text-anchor=\"middle\">databento.com/portal/keys</text>\n                  <text font-size=\"15\" font-weight=\"700\" x=\"28\" y=\"84\">API keys</text>\n                  <rect class=\"accent\" x=\"430\" y=\"62\" width=\"178\" height=\"32\" rx=\"8\"/>\n                  <text class=\"on-accent\" font-size=\"13\" font-weight=\"700\" x=\"519\" y=\"83\" text-anchor=\"middle\">Create API key</text>\n                  <rect class=\"ring\" x=\"424\" y=\"56\" width=\"190\" height=\"44\" rx=\"11\"/>\n                  <text class=\"muted\" font-size=\"12\" font-weight=\"700\" x=\"28\" y=\"114\">Name</text>\n                  <rect class=\"field\" x=\"28\" y=\"130\" width=\"360\" height=\"34\" rx=\"8\"/>\n                  <text font-size=\"14\" font-weight=\"700\" x=\"42\" y=\"152\">TSC Tools</text>\n                  <rect class=\"ring\" x=\"22\" y=\"124\" width=\"372\" height=\"46\" rx=\"11\"/>\n                  <rect class=\"warn\" x=\"28\" y=\"184\" width=\"580\" height=\"64\" rx=\"10\"/>\n                  <text class=\"on-warn\" font-size=\"12\" font-weight=\"700\" x=\"44\" y=\"206\">Shown only once</text>\n                  <text class=\"mono\" font-size=\"14\" font-weight=\"700\" x=\"44\" y=\"230\">db-7H3k9pQ2aL8mN4wR6t</text>\n                  <rect class=\"card\" x=\"468\" y=\"198\" width=\"116\" height=\"32\" rx=\"8\"/>\n                  <text font-size=\"13\" font-weight=\"700\" x=\"526\" y=\"219\" text-anchor=\"middle\">Copy</text>\n                  <rect class=\"ring\" x=\"462\" y=\"192\" width=\"128\" height=\"44\" rx=\"11\"/>\n                </svg>\n              </div>\n            </li>\n            <li class=\"bt-db-step\">\n              <div class=\"bt-db-step-copy\">\n                <span class=\"bt-db-step-num\">4</span>\n                <div>\n                  <h3>Paste and verify in TSC Tools</h3>\n                  <p>Paste the db- key into the Backtest field and click Verify &amp; Save. Signed in, your key syncs securely to your account and stays private.</p>\n                </div>\n              </div>\n              <div class=\"bt-db-figure\" role=\"img\" aria-label=\"TSC Tools Databento API key field with the key pasted and Verify and Save highlighted\">\n                <svg viewBox=\"0 0 640 236\" aria-hidden=\"true\">\n                  <rect class=\"win\" x=\"8\" y=\"8\" width=\"624\" height=\"220\" rx=\"14\"/>\n                  <text font-size=\"15\" font-weight=\"700\" x=\"28\" y=\"40\">TSC Tools</text>\n                  <text class=\"muted\" font-size=\"12\" x=\"128\" y=\"40\">Backtesting</text>\n                  <line class=\"rule\" x1=\"20\" y1=\"54\" x2=\"620\" y2=\"54\"/>\n                  <rect class=\"accent\" x=\"28\" y=\"68\" width=\"112\" height=\"28\" rx=\"14\"/>\n                  <text class=\"on-accent\" font-size=\"12\" font-weight=\"700\" x=\"84\" y=\"87\" text-anchor=\"middle\">Databento</text>\n                  <rect class=\"field\" x=\"148\" y=\"68\" width=\"112\" height=\"28\" rx=\"14\"/>\n                  <text font-size=\"12\" x=\"204\" y=\"87\" text-anchor=\"middle\">Upload CSV</text>\n                  <rect class=\"field\" x=\"268\" y=\"68\" width=\"112\" height=\"28\" rx=\"14\"/>\n                  <text font-size=\"12\" x=\"324\" y=\"87\" text-anchor=\"middle\">Saved data</text>\n                  <rect class=\"soft\" x=\"478\" y=\"84\" width=\"64\" height=\"22\" rx=\"11\"/>\n                  <text class=\"on-soft\" font-size=\"12\" font-weight=\"700\" x=\"510\" y=\"99\" text-anchor=\"middle\">Click</text>\n                  <path class=\"arrow\" d=\"M510 110 V124\"/>\n                  <path class=\"arrow\" d=\"M504 116 L510 126 L516 116\"/>\n                  <text class=\"muted\" font-size=\"12\" font-weight=\"700\" x=\"28\" y=\"116\">Databento API key</text>\n                  <rect class=\"field\" x=\"28\" y=\"134\" width=\"360\" height=\"36\" rx=\"8\"/>\n                  <rect class=\"hi\" x=\"40\" y=\"142\" width=\"228\" height=\"20\" rx=\"4\"/>\n                  <text class=\"mono\" font-size=\"13\" font-weight=\"700\" x=\"48\" y=\"157\">db-7H3k9pQ2aL8mN4wR6t</text>\n                  <rect class=\"ring\" x=\"22\" y=\"128\" width=\"372\" height=\"48\" rx=\"11\"/>\n                  <rect class=\"accent\" x=\"412\" y=\"134\" width=\"196\" height=\"36\" rx=\"8\"/>\n                  <text class=\"on-accent\" font-size=\"13\" font-weight=\"700\" x=\"510\" y=\"157\" text-anchor=\"middle\">Verify &amp; Save</text>\n                  <rect class=\"ring\" x=\"406\" y=\"128\" width=\"208\" height=\"48\" rx=\"11\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"28\" y=\"204\">Saved privately on your signed-in account</text>\n                </svg>\n              </div>\n            </li>\n          </ol>\n          <section class=\"bt-db-guide-support\" aria-label=\"Troubleshooting and support\">\n            <h3>Troubleshooting / Support</h3>\n            <ul>\n              <li>The key must start with <code>db-</code>. A missing prefix is rejected.</li>\n              <li>An expired or revoked key fails verification. Create a new key in the portal.</li>\n              <li>If Verify &amp; Save does not finish, refresh the page and paste the key again.</li>\n              <li>Still stuck? Ask in the Traders Support Collective Discord.</li>\n            </ul>\n          </section>\n        </div>\n\n        <div class=\"bt-db-guide-panel\" id=\"db-help-panel-csv\" role=\"tabpanel\" aria-labelledby=\"db-help-tab-csv\" hidden>\n          <h3 class=\"bt-db-guide-title\">Trade Journal CSV Guide</h3>\n          <p class=\"bt-db-guide-sub\">How to export your executed trades from your broker or prop firm and import them into the TSC Journal</p>\n          <ol class=\"bt-db-guide-steps\">\n            <li class=\"bt-db-step\">\n              <div class=\"bt-db-step-copy\">\n                <span class=\"bt-db-step-num\">1</span>\n                <div>\n                  <h3>Find your platform's exact export steps</h3>\n                  <p class=\"tsc-help-search-label\">Search Google or YouTube for:</p>\n                  <div class=\"tsc-help-query\">\n                    <code id=\"tsc-help-formula\"></code>\n                    <button type=\"button\" class=\"tsc-help-copy\" id=\"tsc-help-copy\">Copy</button>\n                  </div>\n                  <ul class=\"tsc-help-examples\" id=\"tsc-help-examples\"></ul>\n                </div>\n              </div>\n              <div class=\"bt-db-figure\" role=\"img\" aria-label=\"Search box with the phrase [Your Broker / Platform] export trades to CSV highlighted, and example searches for TopstepX, Tradovate, NinjaTrader, and Thinkorswim\">\n                <svg viewBox=\"0 0 640 260\" aria-hidden=\"true\">\n                  <rect class=\"win\" x=\"8\" y=\"8\" width=\"624\" height=\"244\" rx=\"14\"/>\n                  <rect class=\"bar\" x=\"9\" y=\"9\" width=\"622\" height=\"36\" rx=\"13\"/>\n                  <rect class=\"bar\" x=\"9\" y=\"28\" width=\"622\" height=\"17\"/>\n                  <line class=\"rule\" x1=\"20\" y1=\"45\" x2=\"620\" y2=\"45\"/>\n                  <circle class=\"dot-r\" cx=\"30\" cy=\"27\" r=\"5\"/>\n                  <circle class=\"dot-y\" cx=\"48\" cy=\"27\" r=\"5\"/>\n                  <circle class=\"dot-g\" cx=\"66\" cy=\"27\" r=\"5\"/>\n                  <rect class=\"url\" x=\"86\" y=\"16\" width=\"150\" height=\"22\" rx=\"11\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"161\" y=\"31\" text-anchor=\"middle\">google.com</text>\n                  <text font-size=\"15\" font-weight=\"700\" x=\"28\" y=\"74\">Search</text>\n                  <rect class=\"hi\" x=\"24\" y=\"86\" width=\"592\" height=\"40\" rx=\"10\"/>\n                  <rect class=\"ring\" x=\"18\" y=\"80\" width=\"604\" height=\"52\" rx=\"12\"/>\n                  <text class=\"mono on-soft\" font-size=\"13\" font-weight=\"700\" x=\"40\" y=\"111\">\"[Your Broker / Platform] export trades to CSV\"</text>\n                  <text class=\"muted\" font-size=\"12\" font-weight=\"700\" x=\"28\" y=\"156\">Examples</text>\n                  <rect class=\"soft\" x=\"24\" y=\"166\" width=\"250\" height=\"28\" rx=\"8\"/>\n                  <text class=\"mono on-soft\" font-size=\"11\" font-weight=\"700\" x=\"36\" y=\"185\">\"TopstepX export trades CSV\"</text>\n                  <rect class=\"field\" x=\"284\" y=\"166\" width=\"268\" height=\"28\" rx=\"8\"/>\n                  <text class=\"mono\" font-size=\"11\" font-weight=\"700\" x=\"296\" y=\"185\">\"Tradovate trade history CSV\"</text>\n                  <rect class=\"field\" x=\"24\" y=\"204\" width=\"300\" height=\"28\" rx=\"8\"/>\n                  <text class=\"mono\" font-size=\"11\" font-weight=\"700\" x=\"36\" y=\"223\">\"NinjaTrader export executions CSV\"</text>\n                  <rect class=\"field\" x=\"334\" y=\"204\" width=\"270\" height=\"28\" rx=\"8\"/>\n                  <text class=\"mono\" font-size=\"11\" font-weight=\"700\" x=\"346\" y=\"223\">\"Thinkorswim trade history CSV\"</text>\n                </svg>\n              </div>\n            </li>\n            <li class=\"bt-db-step\">\n              <div class=\"bt-db-step-copy\">\n                <span class=\"bt-db-step-num\">2</span>\n                <div>\n                  <h3>Where it usually lives in your platform</h3>\n                  <p>Look for <strong>Reports</strong>, <strong>Trade History</strong>, <strong>Executions</strong>, <strong>Performance</strong>, or <strong>Account Statement</strong>. Pick your date range, then click <strong>Export / Download CSV</strong>.</p>\n                </div>\n              </div>\n              <div class=\"bt-db-figure\" role=\"img\" aria-label=\"Platform menu with Trade History highlighted, a date range, and Export / Download CSV\">\n                <svg viewBox=\"0 0 640 280\" aria-hidden=\"true\">\n                  <rect class=\"win\" x=\"8\" y=\"8\" width=\"624\" height=\"264\" rx=\"14\"/>\n                  <text font-size=\"15\" font-weight=\"700\" x=\"28\" y=\"40\">Your platform</text>\n                  <text class=\"muted\" font-size=\"12\" x=\"160\" y=\"40\">Trade history</text>\n                  <line class=\"rule\" x1=\"20\" y1=\"54\" x2=\"620\" y2=\"54\"/>\n                  <rect class=\"card\" x=\"24\" y=\"68\" width=\"220\" height=\"188\" rx=\"12\"/>\n                  <text font-size=\"13\" x=\"40\" y=\"98\">Reports</text>\n                  <rect class=\"hi\" x=\"36\" y=\"110\" width=\"196\" height=\"30\" rx=\"8\"/>\n                  <text class=\"on-soft\" font-size=\"13\" font-weight=\"700\" x=\"48\" y=\"130\">Trade History</text>\n                  <rect class=\"ring\" x=\"30\" y=\"104\" width=\"208\" height=\"42\" rx=\"10\"/>\n                  <text font-size=\"13\" x=\"40\" y=\"168\">Executions</text>\n                  <text font-size=\"13\" x=\"40\" y=\"196\">Performance</text>\n                  <text font-size=\"13\" x=\"40\" y=\"224\">Account Statement</text>\n                  <rect class=\"card\" x=\"260\" y=\"68\" width=\"352\" height=\"188\" rx=\"12\"/>\n                  <text class=\"muted\" font-size=\"12\" font-weight=\"700\" x=\"278\" y=\"98\">Date range</text>\n                  <rect class=\"field\" x=\"278\" y=\"108\" width=\"140\" height=\"32\" rx=\"8\"/>\n                  <text class=\"muted\" font-size=\"13\" x=\"292\" y=\"129\">Start</text>\n                  <text class=\"muted\" font-size=\"13\" x=\"428\" y=\"129\">to</text>\n                  <rect class=\"field\" x=\"450\" y=\"108\" width=\"142\" height=\"32\" rx=\"8\"/>\n                  <text class=\"muted\" font-size=\"13\" x=\"464\" y=\"129\">End</text>\n                  <rect class=\"accent\" x=\"278\" y=\"164\" width=\"314\" height=\"36\" rx=\"8\"/>\n                  <text class=\"on-accent\" font-size=\"13\" font-weight=\"700\" x=\"435\" y=\"187\" text-anchor=\"middle\">Export / Download CSV</text>\n                  <rect class=\"ring\" x=\"272\" y=\"158\" width=\"326\" height=\"48\" rx=\"11\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"278\" y=\"230\">Save the file as .csv</text>\n                </svg>\n              </div>\n            </li>\n            <li class=\"bt-db-step\">\n              <div class=\"bt-db-step-copy\">\n                <span class=\"bt-db-step-num\">3</span>\n                <div>\n                  <h3>What the file contains</h3>\n                  <p>Executed trades or fills: symbol, side/direction, entry and exit time/price, size, and P&amp;L, saved as a <strong>.csv</strong> file.</p>\n                </div>\n              </div>\n              <div class=\"bt-db-figure\" role=\"img\" aria-label=\"Spreadsheet of executed trades with symbol, side, entry, exit, size, and P and L columns\">\n                <svg viewBox=\"0 0 640 220\" aria-hidden=\"true\">\n                  <rect class=\"win\" x=\"8\" y=\"8\" width=\"624\" height=\"204\" rx=\"14\"/>\n                  <text font-size=\"15\" font-weight=\"700\" x=\"28\" y=\"40\">trades.csv</text>\n                  <text class=\"muted\" font-size=\"12\" x=\"124\" y=\"40\">Executed fills</text>\n                  <line class=\"rule\" x1=\"20\" y1=\"54\" x2=\"620\" y2=\"54\"/>\n                  <rect class=\"hi\" x=\"24\" y=\"68\" width=\"592\" height=\"36\" rx=\"8\"/>\n                  <rect class=\"ring\" x=\"18\" y=\"62\" width=\"604\" height=\"48\" rx=\"11\"/>\n                  <text class=\"on-soft\" font-size=\"12\" font-weight=\"700\" x=\"36\" y=\"91\">symbol</text>\n                  <text class=\"on-soft\" font-size=\"12\" font-weight=\"700\" x=\"112\" y=\"91\">side</text>\n                  <text class=\"on-soft\" font-size=\"12\" font-weight=\"700\" x=\"176\" y=\"91\">entry</text>\n                  <text class=\"on-soft\" font-size=\"12\" font-weight=\"700\" x=\"330\" y=\"91\">exit</text>\n                  <text class=\"on-soft\" font-size=\"12\" font-weight=\"700\" x=\"484\" y=\"91\">size</text>\n                  <text class=\"on-soft\" font-size=\"12\" font-weight=\"700\" x=\"548\" y=\"91\">P&amp;L</text>\n                  <text class=\"mono\" font-size=\"12\" x=\"36\" y=\"132\">MNQ</text>\n                  <text class=\"mono\" font-size=\"12\" x=\"112\" y=\"132\">Long</text>\n                  <text class=\"mono\" font-size=\"12\" x=\"176\" y=\"132\">09:31 · 18420.50</text>\n                  <text class=\"mono\" font-size=\"12\" x=\"330\" y=\"132\">09:44 · 18448.25</text>\n                  <text class=\"mono\" font-size=\"12\" x=\"484\" y=\"132\">2</text>\n                  <text class=\"mono\" font-size=\"12\" font-weight=\"700\" x=\"548\" y=\"132\">+110</text>\n                  <text class=\"mono muted\" font-size=\"12\" x=\"36\" y=\"160\">ES</text>\n                  <text class=\"mono muted\" font-size=\"12\" x=\"112\" y=\"160\">Short</text>\n                  <text class=\"mono muted\" font-size=\"12\" x=\"176\" y=\"160\">10:05 · 5124.25</text>\n                  <text class=\"mono muted\" font-size=\"12\" x=\"330\" y=\"160\">10:18 · 5118.00</text>\n                  <text class=\"mono muted\" font-size=\"12\" x=\"484\" y=\"160\">1</text>\n                  <text class=\"mono muted\" font-size=\"12\" x=\"548\" y=\"160\">+312</text>\n                  <text class=\"muted\" font-size=\"12\" x=\"28\" y=\"192\">Fills only. Time and price for the entry and the exit.</text>\n                </svg>\n              </div>\n            </li>\n            <li class=\"bt-db-step\">\n              <div class=\"bt-db-step-copy\">\n                <span class=\"bt-db-step-num\">4</span>\n                <div>\n                  <h3>Import into TSC Journal</h3>\n                  <p>Open <strong>Journal</strong> from the left side menu → click <strong>Import CSV</strong> → select or drop your <strong>.csv</strong> file.</p>\n                  <p class=\"tsc-help-note\">On the Journal page the button is labeled Import broker CSV, under More actions.</p>\n                </div>\n              </div>\n              <div class=\"bt-db-figure\" role=\"img\" aria-label=\"TSC sidebar with Journal highlighted, then Import CSV and a trades.csv file\">\n                <svg viewBox=\"0 0 640 236\" aria-hidden=\"true\">\n                  <rect class=\"win\" x=\"8\" y=\"8\" width=\"624\" height=\"220\" rx=\"14\"/>\n                  <text font-size=\"15\" font-weight=\"700\" x=\"28\" y=\"40\">TSC Tools</text>\n                  <text class=\"muted\" font-size=\"12\" x=\"124\" y=\"40\">Journal</text>\n                  <line class=\"rule\" x1=\"20\" y1=\"54\" x2=\"620\" y2=\"54\"/>\n                  <rect class=\"card\" x=\"24\" y=\"70\" width=\"188\" height=\"146\" rx=\"12\"/>\n                  <text class=\"muted\" font-size=\"11\" font-weight=\"700\" x=\"40\" y=\"94\">MAIN</text>\n                  <text font-size=\"13\" x=\"48\" y=\"118\">Dashboard</text>\n                  <rect class=\"hi\" x=\"36\" y=\"128\" width=\"164\" height=\"30\" rx=\"8\"/>\n                  <text class=\"on-soft\" font-size=\"13\" font-weight=\"700\" x=\"48\" y=\"148\">Journal</text>\n                  <rect class=\"ring\" x=\"30\" y=\"122\" width=\"176\" height=\"42\" rx=\"10\"/>\n                  <text font-size=\"13\" x=\"48\" y=\"186\">Backtesting</text>\n                  <rect class=\"card\" x=\"228\" y=\"70\" width=\"384\" height=\"146\" rx=\"12\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"248\" y=\"98\">More actions</text>\n                  <rect class=\"soft\" x=\"248\" y=\"114\" width=\"128\" height=\"32\" rx=\"8\"/>\n                  <text class=\"on-soft\" font-size=\"12\" font-weight=\"700\" x=\"312\" y=\"135\" text-anchor=\"middle\">trades.csv</text>\n                  <path class=\"arrow\" d=\"M384 130 H404\"/>\n                  <path class=\"arrow\" d=\"M396 124 L406 130 L396 136\"/>\n                  <rect class=\"accent\" x=\"412\" y=\"114\" width=\"176\" height=\"32\" rx=\"8\"/>\n                  <text class=\"on-accent\" font-size=\"13\" font-weight=\"700\" x=\"500\" y=\"135\" text-anchor=\"middle\">Import CSV</text>\n                  <rect class=\"ring\" x=\"406\" y=\"108\" width=\"188\" height=\"44\" rx=\"11\"/>\n                  <text class=\"muted\" font-size=\"12\" x=\"248\" y=\"176\">Select or drop the .csv file</text>\n                  <text class=\"muted\" font-size=\"12\" x=\"248\" y=\"196\">Left menu → Journal</text>\n                </svg>\n              </div>\n            </li>\n          </ol>\n        </div>\n      </div>\n    </div>";
    document.body.appendChild(dialog);
  }

  var formulaNode = dialog.querySelector("#tsc-help-formula");
  if (formulaNode) formulaNode.textContent = FORMULA;
  var exampleList = dialog.querySelector("#tsc-help-examples");
  if (exampleList && !exampleList.childElementCount) {
    EXAMPLES.forEach(function (phrase) {
      var li = document.createElement("li");
      var link = document.createElement("a");
      link.href = "https://www.google.com/search?q=" + encodeURIComponent('"' + phrase + '"');
      link.target = "_blank";
      link.rel = "noopener";
      link.title = "Search Google for " + phrase;
      link.textContent = '"' + phrase + '"';
      li.appendChild(link);
      exampleList.appendChild(li);
    });
  }

  var copyTimer = 0;

  function copyFormula(button) {
    function done() {
      window.clearTimeout(copyTimer);
      button.textContent = "Copied";
      copyTimer = window.setTimeout(function () { button.textContent = "Copy"; }, 1400);
    }
    function fallback() {
      var area = document.createElement("textarea");
      area.value = FORMULA;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      try { document.execCommand("copy"); done(); }
      catch (err) { /* the formula stays selected in the guide */ }
      document.body.removeChild(area);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(FORMULA).then(done, fallback);
    } else fallback();
  }

  function showHelpTab(name) {
    var csv = name === "csv";
    var keyTab = document.getElementById("db-help-tab-key");
    var csvTab = document.getElementById("db-help-tab-csv");
    var keyPanel = document.getElementById("db-help-panel-key");
    var csvPanel = document.getElementById("db-help-panel-csv");
    if (keyTab) {
      keyTab.setAttribute("aria-selected", csv ? "false" : "true");
      keyTab.tabIndex = csv ? -1 : 0;
    }
    if (csvTab) {
      csvTab.setAttribute("aria-selected", csv ? "true" : "false");
      csvTab.tabIndex = csv ? 0 : -1;
    }
    if (keyPanel) keyPanel.hidden = csv;
    if (csvPanel) csvPanel.hidden = !csv;
    var body = dialog.querySelector(".tsc-help-body");
    if (body) body.scrollTop = 0;
  }

  function closeMobileNav() {
    if (!document.body.classList.contains("nav-open")) return;
    document.body.classList.remove("nav-open");
    var backdrop = document.getElementById("nav-backdrop");
    if (backdrop) backdrop.hidden = true;
    var nav = document.getElementById("site-menu");
    if (nav) {
      nav.setAttribute("inert", "");
      nav.setAttribute("aria-hidden", "true");
    }
    var toggle = document.getElementById("nav-toggle");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
    var toggleLabel = document.getElementById("nav-toggle-label");
    if (toggleLabel) toggleLabel.textContent = "Open menu";
  }

  function openHelp(name) {
    showHelpTab(name === "csv" ? "csv" : "key");
    closeMobileNav();
    if (dialog.showModal && !dialog.open) dialog.showModal();
    var focus = document.getElementById(name === "csv" ? "db-help-tab-csv" : "db-help-tab-key");
    if (focus && focus.focus) focus.focus();
  }

  function closeHelp() {
    if (dialog.open) dialog.close();
  }

  window.tscOpenHelp = openHelp;

  document.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    if (target.closest("#tsc-help-copy")) {
      event.preventDefault();
      copyFormula(target.closest("#tsc-help-copy"));
      return;
    }
    var tab = target.closest("#db-help-tabs [role='tab']");
    if (tab) {
      showHelpTab(tab.id === "db-help-tab-csv" ? "csv" : "key");
      return;
    }
    if (target.closest("#db-help-close")) {
      event.preventDefault();
      closeHelp();
      return;
    }
    var opener = target.closest("[data-tsc-help], [data-db-help]");
    if (!opener || opener.closest("#db-help-dialog")) return;
    event.preventDefault();
    event.stopPropagation();
    var which = opener.getAttribute("data-tsc-help") || opener.getAttribute("data-db-help") || "key";
    openHelp(which === "csv" ? "csv" : "key");
  });

  var tabs = document.getElementById("db-help-tabs");
  if (tabs) {
    tabs.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      var next = event.key === "ArrowRight" ? "csv" : "key";
      showHelpTab(next);
      var focus = document.getElementById(next === "csv" ? "db-help-tab-csv" : "db-help-tab-key");
      if (focus && focus.focus) focus.focus();
    });
  }

  dialog.addEventListener("cancel", function (event) {
    event.preventDefault();
    closeHelp();
  });
  dialog.addEventListener("click", function (event) {
    var sheet = dialog.querySelector(".tsc-help-sheet");
    if (sheet && (event.target === sheet || sheet.contains(event.target))) return;
    closeHelp();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !dialog.open) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    closeHelp();
  }, true);
})();

/* Desktop: the menu button lives in the sidebar header while the panel is
   open, and returns to the top bar when the panel is collapsed or the
   phone drawer is closed so it can always be opened again. */
(function () {
  "use strict";
  if (window.__tscNavDock) return;
  window.__tscNavDock = true;

  var desktopQuery = window.matchMedia("(min-width: 881px)");

  function dockOpen() {
    return desktopQuery.matches && !document.body.classList.contains("sidebar-collapsed");
  }

  function placeToggle() {
    var toggle = document.getElementById("nav-toggle");
    var menu = document.getElementById("site-menu");
    var bar = document.querySelector(".topbar-inner");
    if (!toggle || !menu || !bar) return;
    var head = document.getElementById("nav-side-head");
    if (dockOpen()) {
      if (!head) {
        head = document.createElement("div");
        head.id = "nav-side-head";
        head.className = "nav-side-head";
      }
      if (head.parentNode !== menu || menu.firstChild !== head) menu.insertBefore(head, menu.firstChild);
      if (toggle.parentNode !== head) head.appendChild(toggle);
      return;
    }
    if (toggle.parentNode !== bar) bar.insertBefore(toggle, bar.firstChild);
    if (head && head.parentNode) head.parentNode.removeChild(head);
  }

  function boot() {
    var toggle = document.getElementById("nav-toggle");
    placeToggle();
    if (toggle) {
      toggle.addEventListener("click", function () {
        var wasDocked = !!toggle.closest("#nav-side-head");
        placeToggle();
        if (wasDocked && toggle.parentNode && toggle.parentNode.classList.contains("topbar-inner")) toggle.focus();
      });
    }
    if (desktopQuery.addEventListener) desktopQuery.addEventListener("change", placeToggle);
    else if (desktopQuery.addListener) desktopQuery.addListener(placeToggle);
    if (window.MutationObserver && document.body) {
      new MutationObserver(placeToggle).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
