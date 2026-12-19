/* Sticky site menu: dropdowns on desktop, slide-out drawer on small screens.
   Current page comes from body[data-page]. Trading Academy keeps its own menu
   code in app.js so course chapters and hash routes stay in that file. */
(function () {
  "use strict";
  if (typeof document === "undefined") return;

  /* Browsers without cross-document view transitions get a short entry fade.
     The head script adds site-enter before paint. This never sets opacity to 0
     after the page is already showing, and bfcache restore cancels the fade. */
  var root = document.documentElement;

  function motionReduced() {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (err) { return false; }
  }

  function supportsCrossDocumentVT() {
    try { return "CSSViewTransitionRule" in window; }
    catch (err) { return false; }
  }

  function clearEntryFade() {
    root.classList.remove("site-enter");
    if (!document.body) return;
    document.body.style.opacity = "";
    if (!document.body.getAnimations) return;
    document.body.getAnimations().forEach(function (anim) {
      try { anim.cancel(); } catch (err) { /* the page stays visible */ }
    });
  }

  window.addEventListener("pageshow", function (event) {
    if (!event.persisted) return;
    clearEntryFade();
    root.classList.remove("tsc-nav-on", "tsc-nav-out");
    try { sessionStorage.removeItem("tsc-nav-transition"); } catch (err) { /* private mode */ }
  });

  bindSectionLoader();

  if (!root.classList.contains("site-enter") && !motionReduced() && !supportsCrossDocumentVT() && document.readyState === "loading") {
    root.classList.add("site-enter");
  }

  bindPhoneKeyboard();

  var toggle = document.getElementById("nav-toggle");
  var menu = document.getElementById("site-menu");
  var backdrop = document.getElementById("nav-backdrop");
  var label = document.getElementById("nav-toggle-label");
  if (!toggle || !menu || window.__tscNavBound) return;
  window.__tscNavBound = true;

  var morePanel = document.getElementById("more-panel");
  if (morePanel && !morePanel.querySelector("[data-nav='backtest']")) {
    var backtestLink = document.createElement("a");
    backtestLink.href = siteRoot() + "backtest/";
    backtestLink.setAttribute("data-nav", "backtest");
    backtestLink.textContent = "Replay backtest";
    morePanel.appendChild(backtestLink);
  }

  layoutSidebar(menu);

  var page = document.body.getAttribute("data-page");
  if (page) {
    document.querySelectorAll("[data-nav]").forEach(function (el) {
      if (el.getAttribute("data-nav") === page) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
    if (page === "journal") {
      document.querySelectorAll(".journal-nav").forEach(function (el) {
        el.setAttribute("aria-current", "page");
      });
    }
    var toolsBtn = document.getElementById("more-btn");
    if (toolsBtn) {
      toolsBtn.classList.toggle("is-section", page === "calculator" || page === "tape" || page === "pit");
    }
    if (page === "backtest") {
      var backtestNav = menu.querySelector(":scope > a.menu-link[data-nav='backtest']");
      if (backtestNav) backtestNav.setAttribute("aria-current", "page");
    }
  }

  var pairIds = [
    ["chapters-btn", "chapters-panel"],
    ["more-btn", "more-panel"]
  ];
  var mq = window.matchMedia("(max-width: 880px)");

  function mobile() { return mq.matches; }

  var SIDEBAR_KEY = "tsc-sidebar";
  var replayChoice = null;
  var lastReplay = false;

  function persistCollapsed(collapsed) {
    try { localStorage.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "open"); }
    catch (err) { /* the choice still applies until reload */ }
  }

  function readCollapsed() {
    try { return localStorage.getItem(SIDEBAR_KEY) !== "open"; }
    catch (err) { return true; }
  }

  /* One hamburger, always immediately left of the TSC Tools brand. The open
     sidebar used to move this same button to the panel's upper-right. */
  function pinChromeLock() {
    if (!toggle || !menu) return;
    toggle.classList.remove("is-docked");
    menu.classList.remove("has-docked-toggle");
    var bar = document.querySelector(".topbar-inner");
    if (!bar) return;
    var brand = bar.querySelector(".brand") || document.querySelector(".brand");
    var lock = bar.querySelector(".tsc-chrome-lock");
    if (!lock) {
      lock = document.createElement("div");
      lock.className = "tsc-chrome-lock";
      bar.insertBefore(lock, bar.firstChild);
    }
    if (toggle.parentElement !== lock) lock.insertBefore(toggle, lock.firstChild);
    if (brand && brand.parentElement !== lock) lock.appendChild(brand);
  }

  function applySidebar() {
    var replay = document.body.classList.contains("bt-mode-replay");
    var enteredReplay = replay && !lastReplay;
    lastReplay = replay;
    var collapsed = false;
    if (!mobile()) {
      if (!replay) replayChoice = null;
      else if (replayChoice === null) replayChoice = !window.tscNativeReplay;
      collapsed = replay ? replayChoice : readCollapsed();
    } else if (enteredReplay) {
      /* Phone replay always starts with the drawer shut. The open state is
         nav-open only, so a leftover home-screen menu cannot stay on the chart. */
      document.body.classList.remove("nav-open");
      if (backdrop) backdrop.hidden = true;
      closeDropdowns();
    }
    document.body.classList.toggle("sidebar-collapsed", collapsed);
    if (mobile()) document.documentElement.classList.remove("tsc-sidebar-collapsed");
    else document.documentElement.classList.toggle("tsc-sidebar-collapsed", collapsed);
    pinChromeLock();
  }

  function navIcon(name) {
    var paths = {
      home: '<path d="M4 11.2 12 4l8 7.2V20a1 1 0 0 1-1 1h-5.2v-5.4H10.2V21H5a1 1 0 0 1-1-1v-8.8Z"/>',
      journal: '<path d="M7 3.5h7.2L19 8.2V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8h4.5"/>',
      backtest: '<path d="M4 19h16"/><path d="M7 16v-4"/><path d="M12 16V8"/><path d="M17 16v-6"/>',
      studies: '<path d="M7 4.5h7.2L19 9.2V19a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1Z"/><path d="M9 12h6M9 16h4"/>',
      news: '<path d="M5 6.5h11.5A2.5 2.5 0 0 1 19 9v9.2H7.2A2.2 2.2 0 0 0 5 20.4V6.5Z"/><path d="M8 10h7M8 13.5h7"/>',
      earnings: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3.5v3.2M16 3.5v3.2M3.5 10h17"/><path d="M8 17.2V14M12 17.2v-4.4M16 17.2v-2.2"/>',
      settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 13a7.6 7.6 0 0 0 .1-2l1.8-1.1-1.8-3.1-2 .7a7.8 7.8 0 0 0-1.7-1L15.2 4h-3.4l-.6 2.5a7.8 7.8 0 0 0-1.7 1l-2-.7-1.8 3.1L7.5 11a7.6 7.6 0 0 0 .1 2l-1.8 1.1 1.8 3.1 2-.7a7.8 7.8 0 0 0 1.7 1l.6 2.5h3.4l.6-2.5a7.8 7.8 0 0 0 1.7-1l2 .7 1.8-3.1-1.8-1.1Z"/>',
      academy: '<path d="M3.5 10 12 6l8.5 4L12 14 3.5 10Z"/><path d="M7 12.2V16c1.6 1.4 3.2 2 5 2s3.4-.6 5-2v-3.8"/>',
      dojo: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m10 9.5 5 2.5-5 2.5v-5Z"/>',
      dictionary: '<path d="M6 5.5h9.5A2.5 2.5 0 0 1 18 8v11H8.2A2.2 2.2 0 0 0 6 21.2V5.5Z"/><path d="M6 5.5A2.2 2.2 0 0 1 8.2 4H18"/>',
      rift: '<circle cx="12" cy="12" r="8"/><path d="M12 4c4 1 6 4 4 8-2 4-6 4-8 1-1-2 0-4 2-5"/>',
      games: '<path d="M7.5 8h9a4 4 0 0 1 3.8 2.8l1 3.4a2.5 2.5 0 0 1-4 2.6l-2-1.8H8.7l-2 1.8a2.5 2.5 0 0 1-4-2.6l1-3.4A4 4 0 0 1 7.5 8Z"/><path d="M7.5 10v4m-2-2h4m5.5-1h.01m2 2h.01"/>',
      progress: '<path d="M4 16.5 9 11l3 3 7-7"/><path d="M14 7h5v5"/>',
      tools: '<rect x="4" y="4" width="7" height="7" rx="1.4"/><rect x="13" y="4" width="7" height="7" rx="1.4"/><rect x="4" y="13" width="7" height="7" rx="1.4"/><rect x="13" y="13" width="7" height="7" rx="1.4"/>',
      chapters: '<path d="M8 7h10M8 12h10M8 17h6"/><path d="M4.5 7h.5M4.5 12h.5M4.5 17h.5"/>'
    };
    return '<svg class="nav-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || "") + "</svg>";
  }

  function paintIcon(el, name) {
    if (!el || el.querySelector(".nav-ico")) return;
    el.insertAdjacentHTML("afterbegin", navIcon(name));
  }

  function siteRoot() {
    var brandLink = document.querySelector(".brand");
    var rootHref = (brandLink && brandLink.getAttribute("href")) || "./";
    if (rootHref.charAt(rootHref.length - 1) !== "/") rootHref += "/";
    return rootHref;
  }

  function groupLabel(text) {
    var node = document.createElement("p");
    node.className = "nav-group";
    node.textContent = text;
    return node;
  }

  function layoutSidebar(nav) {
    if (!nav || nav.getAttribute("data-sidebar") === "1") return;
    nav.setAttribute("data-sidebar", "1");
    var home = nav.querySelector("a.menu-link[data-nav='home'], a.menu-link[data-nav='hub']");
    var news = nav.querySelector("a.menu-link[data-nav='news']");
    var earnings = nav.querySelector("a.menu-link[data-nav='earnings']");
    if (!earnings) {
      earnings = document.createElement("a");
      earnings.className = "menu-link";
      earnings.setAttribute("data-nav", "earnings");
      earnings.textContent = "Earnings";
    }
    earnings.href = siteRoot() + "earnings/?nav=36";
    var studies = nav.querySelector("a.menu-link[data-nav='studies']");
    var academy = document.getElementById("courses-btn");
    var chapters = document.getElementById("chapters-item");
    var tools = nav.querySelector(".menu-more");
    var dictionary = nav.querySelector("a.menu-link[href*='glossary']");
    var progress = nav.querySelector("a.menu-link[href*='progress']");
    var dojo = nav.querySelector("a.menu-link[data-nav='dojo']");
    if (!dojo) {
      dojo = document.createElement("a");
      dojo.className = "menu-link";
      dojo.setAttribute("data-nav", "dojo");
      dojo.textContent = "Bandit's Dojo";
    }
    dojo.href = siteRoot() + "dojo/";
    var games = document.createElement("a");
    games.className = "menu-link";
    games.href = siteRoot() + "games/";
    games.setAttribute("data-nav", "games");
    games.textContent = "Games";
    var journal = document.querySelector(".journal-nav");
    var nestedBacktest = nav.querySelector("#more-panel [data-nav='backtest']");
    var backtest = nav.querySelector(":scope > a.menu-link[data-nav='backtest']");
    if (!backtest && nestedBacktest) {
      backtest = document.createElement("a");
      backtest.className = "menu-link";
      backtest.href = nestedBacktest.getAttribute("href");
      backtest.setAttribute("data-nav", "backtest");
      backtest.textContent = "Backtesting";
    }
    paintIcon(home, "home");
    paintIcon(journal, "journal");
    paintIcon(backtest, "backtest");
    paintIcon(studies, "studies");
    paintIcon(news, "news");
    paintIcon(earnings, "earnings");
    paintIcon(academy, "academy");
    paintIcon(dojo, "dojo");
    paintIcon(dictionary, "dictionary");
    paintIcon(progress, "progress");
    paintIcon(games, "games");
    paintIcon(document.getElementById("more-btn"), "tools");
    paintIcon(document.getElementById("chapters-btn"), "chapters");
    var frag = document.createDocumentFragment();
    frag.appendChild(groupLabel("Main"));
    [home, journal, backtest, studies, news, earnings].forEach(function (el) { if (el) frag.appendChild(el); });
    frag.appendChild(groupLabel("Learn"));
    [dojo, academy, chapters, dictionary, progress, games].forEach(function (el) { if (el) frag.appendChild(el); });
    if (root.classList.contains("tsc-desktop")) {
      var rift = document.createElement("a");
      rift.className = "menu-link"; rift.href = siteRoot() + "games/rift.html";
      rift.setAttribute("data-nav", "rift"); rift.textContent = "The Rift";
      paintIcon(rift, "rift"); frag.appendChild(rift);
    }
    frag.appendChild(groupLabel("Tools"));
    if (tools) frag.appendChild(tools);
    Array.prototype.slice.call(nav.children).forEach(function (el) {
      if (el.classList && el.classList.contains("journal-drawer")) return;
      frag.appendChild(el);
    });
    nav.appendChild(frag);
  }

  function setExpanded(btn, open) {
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    var panel = document.getElementById(btn.getAttribute("aria-controls"));
    if (panel) panel.hidden = !open;
  }

  function closeDropdowns(exceptId) {
    pairIds.forEach(function (pair) {
      if (pair[0] === exceptId) return;
      var btn = document.getElementById(pair[0]);
      if (btn) setExpanded(btn, false);
    });
  }

  function menuOpen() { return document.body.classList.contains("nav-open"); }

  function applyMobileHidden() {
    var hide = (mobile() && !menuOpen()) || (!mobile() && document.body.classList.contains("sidebar-collapsed"));
    if (hide) {
      menu.setAttribute("inert", "");
      menu.setAttribute("aria-hidden", "true");
    } else {
      menu.removeAttribute("inert");
      menu.removeAttribute("aria-hidden");
    }
  }

  function syncToggle() {
    var open = mobile() ? menuOpen() : !document.body.classList.contains("sidebar-collapsed");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (label) label.textContent = open ? "Close menu" : "Open menu";
  }

  function openMobile() {
    document.body.classList.add("nav-open");
    if (backdrop) backdrop.hidden = false;
    applyMobileHidden();
    syncToggle();
    var first = menu.querySelector("button, a");
    if (first) first.focus();
  }

  function closeMobile(focusToggle) {
    document.body.classList.remove("nav-open");
    if (backdrop) backdrop.hidden = true;
    closeDropdowns();
    applyMobileHidden();
    syncToggle();
    if (focusToggle) toggle.focus();
  }

  toggle.addEventListener("click", function () {
    if (mobile()) {
      if (menuOpen()) closeMobile(false);
      else openMobile();
      return;
    }
    var nextCollapsed = !document.body.classList.contains("sidebar-collapsed");
    if (document.body.classList.contains("bt-mode-replay")) {
      replayChoice = nextCollapsed;
      lastReplay = true;
    } else persistCollapsed(nextCollapsed);
    applySidebar();
    applyMobileHidden();
    syncToggle();
  });
  if (backdrop) backdrop.addEventListener("click", function () { closeMobile(true); });

  pairIds.forEach(function (pair) {
    var btn = document.getElementById(pair[0]);
    var panel = document.getElementById(pair[1]);
    if (!btn || !panel) return;
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      closeDropdowns(pair[0]);
      setExpanded(btn, !open);
    });
    btn.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowDown" && event.key !== "Enter" && event.key !== " ") return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        closeDropdowns(pair[0]);
        setExpanded(btn, true);
        var first = panel.querySelector("a, button");
        if (first) first.focus();
      }
    });
    panel.addEventListener("keydown", function (event) {
      var items = Array.prototype.filter.call(panel.querySelectorAll("a, button"), function (el) {
        return !el.closest("[hidden]");
      });
      var index = Array.prototype.indexOf.call(items, document.activeElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (items.length) items[(index + 1) % items.length].focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (index <= 0) btn.focus();
        else items[index - 1].focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        if (items[0]) items[0].focus();
      } else if (event.key === "End") {
        event.preventDefault();
        if (items.length) items[items.length - 1].focus();
      }
    });
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    var openBtn = null;
    pairIds.forEach(function (pair) {
      var btn = document.getElementById(pair[0]);
      if (btn && btn.getAttribute("aria-expanded") === "true") openBtn = btn;
    });
    if (openBtn) {
      event.preventDefault();
      setExpanded(openBtn, false);
      openBtn.focus();
      return;
    }
    if (mobile() && menuOpen()) {
      event.preventDefault();
      closeMobile(true);
      return;
    }
    if (!mobile() && document.body.classList.contains("bt-mode-replay") && !document.body.classList.contains("sidebar-collapsed")) {
      event.preventDefault();
      replayChoice = true;
      applySidebar();
      applyMobileHidden();
      syncToggle();
    }
  });

  document.addEventListener("click", function (event) {
    var closest = event.target && event.target.closest ? event.target.closest.bind(event.target) : function () { return null; };
    if (mobile() && menuOpen() && !closest("#site-menu") && !closest("#nav-toggle")) closeMobile(false);
    if (closest(".topbar") || closest("#nav-backdrop")) return;
    closeDropdowns();
  });

  document.addEventListener("focusin", function (event) {
    if (event.target.closest(".menu-item")) return;
    closeDropdowns();
  });

  menu.addEventListener("click", function (event) {
    if (event.target.closest("a") && mobile()) closeMobile(false);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Tab" || !mobile() || !menuOpen()) return;
    var brand = document.querySelector(".brand");
    var nodes = [brand, toggle].concat(Array.prototype.slice.call(menu.querySelectorAll("a, button")));
    var visible = nodes.filter(function (el) {
      return el && !el.closest("[hidden]") && !el.hasAttribute("disabled");
    });
    if (!visible.length) return;
    var first = visible[0];
    var last = visible[visible.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  window.addEventListener("hashchange", function () {
    closeDropdowns();
    if (menuOpen()) closeMobile(false);
  });

  function onModeChange() {
    if (!mobile()) {
      document.body.classList.remove("nav-open");
      if (backdrop) backdrop.hidden = true;
    }
    applySidebar();
    applyMobileHidden();
    syncToggle();
  }
  if (mq.addEventListener) mq.addEventListener("change", onModeChange);
  else if (mq.addListener) mq.addListener(onModeChange);
  applySidebar();
  applyMobileHidden();
  syncToggle();
  if (window.MutationObserver) {
    new MutationObserver(function () {
      applySidebar();
      applyMobileHidden();
      syncToggle();
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }

  var phoneMq = window.matchMedia("(max-width: 768px)");
  var phoneApplying = false;
  var phoneFolds = Array.prototype.slice.call(document.querySelectorAll("details[data-fold]"));
  var phoneBar = document.querySelector(".phone-tabs");

  function phoneMobile() { return phoneMq.matches; }

  function applyFolds() {
    phoneApplying = true;
    phoneFolds.forEach(function (el) {
      var summary = el.querySelector("summary");
      if (summary) {
        if (phoneMobile()) summary.removeAttribute("tabindex");
        else summary.setAttribute("tabindex", "-1");
      }
      if (!phoneMobile()) {
        el.open = true;
        return;
      }
      if (el.getAttribute("data-user-fold") === "1") return;
      el.open = el.getAttribute("data-fold") !== "closed";
    });
    phoneApplying = false;
  }

  phoneFolds.forEach(function (el) {
    el.addEventListener("toggle", function () {
      if (phoneApplying || !phoneMobile()) return;
      el.setAttribute("data-user-fold", "1");
    });
  });

  function showPhoneTab(id) {
    if (!phoneBar) return;
    var buttons = phoneBar.querySelectorAll("[data-phone-tab]");
    var panels = document.querySelectorAll("[data-phone-panel]");
    Array.prototype.forEach.call(buttons, function (btn) {
      var on = btn.getAttribute("data-phone-tab") === id;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    Array.prototype.forEach.call(panels, function (panel) {
      panel.classList.toggle("is-phone-on", panel.getAttribute("data-phone-panel") === id);
    });
  }

  function activePhoneTab() {
    if (!phoneBar) return "trades";
    var pressed = phoneBar.querySelector("[aria-pressed='true']");
    return pressed ? pressed.getAttribute("data-phone-tab") : "trades";
  }

  function tabForHash() {
    var hash = (window.location.hash || "").replace(/^#/, "");
    var map = {
      trades: "trades",
      equity: "curve",
      stats: "curve",
      insights: "insights",
      backup: "more",
      notes: "more",
      "how-to-journal": "more"
    };
    return map[hash] || "";
  }

  function applyPhoneTabs() {
    if (!phoneBar) return;
    var on = phoneMobile();
    document.body.classList.toggle("phone-panels", on);
    if (!on) return;
    var fromHash = tabForHash();
    showPhoneTab(fromHash || activePhoneTab());
  }

  if (phoneBar) {
    phoneBar.addEventListener("click", function (event) {
      var btn = event.target.closest("[data-phone-tab]");
      if (!btn) return;
      showPhoneTab(btn.getAttribute("data-phone-tab"));
    });
    phoneBar.addEventListener("keydown", function (event) {
      var buttons = Array.prototype.slice.call(phoneBar.querySelectorAll("[data-phone-tab]"));
      var index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      var next = index;
      if (event.key === "ArrowRight") next = (index + 1) % buttons.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + buttons.length) % buttons.length;
      else return;
      event.preventDefault();
      buttons[next].focus();
      showPhoneTab(buttons[next].getAttribute("data-phone-tab"));
    });
  }

  function onPhoneMode() {
    phoneFolds.forEach(function (el) { el.removeAttribute("data-user-fold"); });
    applyFolds();
    applyPhoneTabs();
  }
  if (phoneMq.addEventListener) phoneMq.addEventListener("change", onPhoneMode);
  else if (phoneMq.addListener) phoneMq.addListener(onPhoneMode);
  applyFolds();
  applyPhoneTabs();

  if (window.TscJournalBadge) window.TscJournalBadge.paint(document);

  var THEME_KEY = "tsc-bt-theme";

  function readTheme() {
    try { return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"; }
    catch (err) { return "light"; }
  }

  function paintTheme(mode) {
    var dark = mode === "dark";
    var rootEl = document.documentElement;
    rootEl.setAttribute("data-theme", dark ? "dark" : "light");
    rootEl.style.colorScheme = dark ? "dark" : "light";
    rootEl.style.backgroundColor = dark ? "#101418" : "#f4f6f8";
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#101418" : "#ffffff");
    document.querySelectorAll("[data-theme-choice]").forEach(function (btn) {
      var on = btn.getAttribute("data-theme-choice") === (dark ? "dark" : "light");
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var lightBtn = document.getElementById("theme-light");
    var darkBtn = document.getElementById("theme-dark");
    if (lightBtn) lightBtn.setAttribute("aria-pressed", dark ? "false" : "true");
    if (darkBtn) darkBtn.setAttribute("aria-pressed", dark ? "true" : "false");
  }

  function applyTheme(mode) {
    var next = mode === "dark" ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* private mode */ }
    paintTheme(next);
  }

  document.addEventListener("click", function (event) {
    var btn = event.target && event.target.closest ? event.target.closest("[data-theme-choice]") : null;
    if (!btn || (btn.closest && btn.closest(".bt-theme"))) return;
    applyTheme(btn.getAttribute("data-theme-choice"));
  });

  function warmNavLinks(doc) {
    var page = doc || document;
    var seen = Object.create(null);

    function documentUrl(anchor) {
      var url;
      try { url = new URL(anchor.href, window.location.href); }
      catch (err) { return ""; }
      if (url.origin !== window.location.origin) return "";
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      if (anchor.hasAttribute("download")) return "";
      var target = anchor.getAttribute("target");
      if (target && target !== "_self") return "";
      if (url.pathname === window.location.pathname && url.search === window.location.search) return "";
      return url.origin + url.pathname + url.search;
    }

    function warm(anchor) {
      var href = documentUrl(anchor);
      if (!href || seen[href]) return;
      var existing = page.querySelectorAll('link[rel="prefetch"]');
      for (var i = 0; i < existing.length; i++) {
        if (existing[i].href === href) {
          seen[href] = true;
          return;
        }
      }
      seen[href] = true;
      var link = page.createElement("link");
      link.rel = "prefetch";
      link.as = "document";
      link.href = href;
      if (page.head) page.head.appendChild(link);
    }

    function fromEvent(event) {
      var target = event.target;
      if (!target || !target.closest) return;
      var anchor = target.closest("a[href]");
      if (!anchor || !anchor.closest("#site-menu, .topbar")) return;
      warm(anchor);
    }

    page.addEventListener("pointerover", fromEvent, true);
    page.addEventListener("focusin", fromEvent, true);
  }

  function bindSectionLoader() {
    if (window.__tscNavLoader) return;
    window.__tscNavLoader = true;
    var token = 0;

    function dismissNavLoader() {
      if (!root.classList.contains("tsc-nav-on")) {
        try { sessionStorage.removeItem("tsc-nav-transition"); } catch (err) { /* private mode */ }
        return;
      }
      root.classList.add("tsc-nav-out");
      setTimeout(function () {
        root.classList.remove("tsc-nav-on", "tsc-nav-out");
        try { sessionStorage.removeItem("tsc-nav-transition"); } catch (err) { /* private mode */ }
      }, 200);
    }

    function scheduleDismiss() {
      if (!root.classList.contains("tsc-nav-on")) return;
      var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
      function reveal() { raf(function () { raf(dismissNavLoader); }); }
      if (!document.getElementById("site-menu") || root.hasAttribute("data-sidebar-ready")) {
        reveal();
        return;
      }
      var timeout = setTimeout(finish, 4000);
      document.addEventListener("tsc-sidebar-ready", finish);
      function finish() {
        clearTimeout(timeout);
        document.removeEventListener("tsc-sidebar-ready", finish);
        reveal();
      }
    }

    function sectionUrl(anchor) {
      if (!anchor || anchor.hasAttribute("download")) return "";
      var target = anchor.getAttribute("target");
      if (target && target !== "_self") return "";
      var url;
      try { url = new URL(anchor.href, window.location.href); }
      catch (err) { return ""; }
      if (url.origin !== window.location.origin) return "";
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      if (url.pathname === window.location.pathname && url.search === window.location.search) return "";
      return url.href;
    }

    document.addEventListener("click", function (event) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var target = event.target;
      if (!target || !target.closest) return;
      var anchor = target.closest("a[href]");
      if (!sectionUrl(anchor)) return;
      token += 1;
      var mine = token;
      root.classList.add("tsc-nav-on");
      root.classList.remove("tsc-nav-out");
      try { sessionStorage.setItem("tsc-nav-transition", "1"); } catch (err) { /* private mode */ }
      setTimeout(function () {
        if (mine !== token) return;
        if (root.classList.contains("tsc-nav-on") && !root.classList.contains("tsc-nav-out")) dismissNavLoader();
      }, 4000);
    }, true);

    scheduleDismiss();
  }

  function bindPhoneKeyboard() {
    if (window.__tscKeyboardBound || !document.body) return;
    window.__tscKeyboardBound = true;
    var mq = window.matchMedia("(max-width: 768px)");
    var SHRINK = 120;
    var layoutHeight = window.innerHeight || 0;

    function phone() {
      try { return mq.matches; }
      catch (err) { return false; }
    }

    function textField(el) {
      if (!el || !el.tagName) return false;
      var tag = el.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return true;
      if (tag !== "INPUT") return false;
      var type = String(el.type || "text").toLowerCase();
      return type !== "checkbox" && type !== "radio" && type !== "range";
    }

    function viewportShrunk() {
      var vv = window.visualViewport;
      if (!vv || !vv.height) return false;
      var full = Math.max(window.innerHeight || 0, layoutHeight || 0);
      return full - vv.height > SHRINK;
    }

    function syncKeyboard() {
      if (!phone()) {
        document.body.classList.remove("is-keyboard-open");
        return;
      }
      var open = textField(document.activeElement) || viewportShrunk();
      document.body.classList.toggle("is-keyboard-open", open);
    }

    document.addEventListener("focusin", function () { syncKeyboard(); });
    document.addEventListener("focusout", function () {
      setTimeout(syncKeyboard, 0);
    });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncKeyboard);
      window.visualViewport.addEventListener("scroll", syncKeyboard);
    }
    window.addEventListener("resize", function () {
      if (!viewportShrunk()) layoutHeight = window.innerHeight || layoutHeight;
      syncKeyboard();
    });
    if (mq.addEventListener) mq.addEventListener("change", syncKeyboard);
    else if (mq.addListener) mq.addListener(syncKeyboard);
  }

  paintTheme(readTheme());
  warmNavLinks(document);
  window.addEventListener("storage", function (event) {
    if (!event || event.key !== THEME_KEY) return;
    paintTheme(event.newValue === "dark" ? "dark" : "light");
  });
})();

/* Header Discord control. Loaded on every page that includes this file.
   Supabase is fetched only after the public config is present. A failed
   library load leaves the header unchanged. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscSiteAuth = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { api.mount(document); });
    else api.mount(document);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var LOGIN_LABEL = "Log in with Discord";
  var ALLOWED_REDIRECTS = [
    "https://winningedge24.github.io/tsc-tools/",
    "https://winningedge24.github.io/tsc-tools",
    "https://winningedge24.github.io/tsc-tools/index.html",
    "https://winningedge24.github.io/tsc-tools/journal/",
    "https://winningedge24.github.io/tsc-tools/journal/index.html",
    "http://localhost:8000/",
    "http://localhost:8000/index.html",
    "http://127.0.0.1:8000/",
    "http://127.0.0.1:8000/index.html",
    "http://localhost:8000/journal/",
    "http://127.0.0.1:8000/journal/"
  ];

  function pageUrl(locationLike) {
    var loc = locationLike || {};
    var origin = String(loc.origin || "");
    var path = String(loc.pathname || "/");
    if (!/^https?:\/\//i.test(origin)) return "";
    return origin + path;
  }

  function landingUrl(locationLike, sitePath) {
    var current = pageUrl(locationLike);
    if (!current) return "";
    var origin = new URL(current).origin;
    if (origin === "https://winningedge24.github.io") return origin + "/tsc-tools/";
    var candidate = new URL(sitePath || "/", current);
    return candidate.origin === origin ? candidate.href : origin + "/";
  }

  function loginRedirect(locationLike, sitePath) {
    var current = pageUrl(locationLike);
    if (ALLOWED_REDIRECTS.indexOf(current) !== -1) return current;
    return landingUrl(locationLike, sitePath);
  }

  function present(input) {
    var signedIn = !!(input && (input.signedIn || input.user));
    return {
      loginLabel: LOGIN_LABEL,
      showLogin: !signedIn,
      showAccount: signedIn,
      items: ["Journal", "Sync status", "Sign out"]
    };
  }

  function mount(doc) {
    var page = doc || (typeof document !== "undefined" ? document : null);
    if (!page || !page.querySelector) return;
    var menuNav = page.getElementById("site-menu");
    if (!menuNav || page.querySelector(".site-auth")) return;
    var scope = typeof globalThis !== "undefined" ? globalThis : window;
    var loginIntent = false;
    var pageRoot = assetBase().replace(/assets\/$/, "");
    var host = page.createElement("div");
    host.className = "site-auth";
    host.innerHTML =
      '<button type="button" class="site-auth-login" hidden>' +
        '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M19.3 5.2A17 17 0 0 0 15 4l-.4.7a15 15 0 0 1 3.6 1.4 16 16 0 0 0-13.4 0A12 12 0 0 1 8.4 4.7L8 4a17 17 0 0 0-4.3 1.2C1.2 8.7.4 12.1.7 15.4A17.4 17.4 0 0 0 6 18l.8-1.1a11.3 11.3 0 0 1-1.7-.8l.4-.3c3.2 1.5 6.7 1.5 9.9 0l.4.3c-.5.3-1.1.6-1.7.8l.8 1.1a17.4 17.4 0 0 0 5.3-2.6c.4-3.8-.6-7.1-2.9-10.2ZM8.7 13.7c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.9.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.9.9 1.8 2-.8 2-1.8 2Z"/></svg>' +
        '<span class="site-auth-label">Log in with Discord</span>' +
      "</button>" +
      '<div class="site-auth-signed" hidden>' +
        '<button type="button" class="site-auth-chip" aria-expanded="false" aria-controls="site-profile-popover">' +
          '<img class="site-auth-avatar" alt="" width="28" height="28" hidden>' +
          '<span class="site-auth-name"></span>' +
        "</button>" +
        '<div class="site-auth-menu site-auth-profile" id="site-profile-popover" role="region" aria-label="Account options" hidden>' +
          '<div class="site-profile-identity">' +
            '<img class="site-profile-avatar" width="36" height="36" alt="" hidden>' +
            '<strong class="site-profile-name"></strong>' +
          '</div>' +
          '<a class="site-auth-item" data-profile-settings><span class="site-profile-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/></svg></span>Settings</a>' +
          '<a class="site-auth-item" data-profile-feedback><span class="site-profile-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"><path d="M3 4h18v13H9l-6 4Z M7 9h10 M7 13h6"/></svg></span>Give feedback</a>' +
          '<a class="site-auth-item" data-profile-help><span class="site-profile-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4.6 2.5c-1 .6-1.6 1.1-1.6 2.5m0 3h.01"/></svg></span>Help &amp; support</a>' +
          '<button type="button" class="site-auth-item" data-profile-logout><span class="site-profile-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4H5v16h5m5-12 4 4-4 4m-6-4h10"/></svg></span>Log out</button>' +
          '<p class="site-auth-sync" role="status" hidden></p>' +
        "</div>" +
      "</div>";
    var login = host.querySelector(".site-auth-login");
    if (login) login.setAttribute("aria-label", LOGIN_LABEL);
    if (login && page.body && page.body.getAttribute("data-page") === "home") {
      var quietLabel = login.querySelector(".site-auth-label");
      if (quietLabel) quietLabel.textContent = "Sign in";
      login.setAttribute("aria-label", "Sign in with Discord");
      login.classList.add("is-quiet");
    }
    var signed = host.querySelector(".site-auth-signed");
    var chip = host.querySelector(".site-auth-chip");
    var avatar = host.querySelector(".site-auth-avatar");
    var nameEl = host.querySelector(".site-auth-name");
    var profilePopover = host.querySelector("#site-profile-popover");
    var profileName = profilePopover.querySelector(".site-profile-name");
    var profileAvatar = profilePopover.querySelector(".site-profile-avatar");
    var settings = profilePopover.querySelector("[data-profile-settings]");
    settings.href = pageRoot + "settings/";
    profilePopover.querySelector("[data-profile-help]").href = pageRoot + "help/";
    profilePopover.querySelector("[data-profile-feedback]").href = pageRoot + "help/#feedback";
    var logout = profilePopover.querySelector("[data-profile-logout]");
    var logoutStatus = profilePopover.querySelector("[role='status']");

    function placeProfilePopover() {
      if (profilePopover.hidden) return;
      var rect = chip.getBoundingClientRect();
      var width = profilePopover.offsetWidth;
      var height = profilePopover.offsetHeight;
      var above = rect.top - height - 6;
      profilePopover.style.left = Math.max(8, Math.min(rect.left, scope.innerWidth - width - 8)) + "px";
      var top = above >= 8 ? above : rect.bottom + 6;
      profilePopover.style.top = Math.max(8, Math.min(top, scope.innerHeight - height - 8)) + "px";
    }

    function closeProfilePopover(restoreFocus) {
      if (profilePopover.hidden) return;
      profilePopover.hidden = true;
      chip.setAttribute("aria-expanded", "false");
      if (restoreFocus) chip.focus();
    }

    chip.addEventListener("click", function () {
      if (!profilePopover.hidden) {
        closeProfilePopover(false);
        return;
      }
      page.body.appendChild(profilePopover);
      profilePopover.style.position = "fixed";
      profilePopover.style.right = "auto";
      profilePopover.style.zIndex = "1000";
      logoutStatus.hidden = true;
      profilePopover.hidden = false;
      chip.setAttribute("aria-expanded", "true");
      placeProfilePopover();
      settings.focus();
    });
    page.addEventListener("click", function (event) {
      if (!chip.contains(event.target) && !profilePopover.contains(event.target)) closeProfilePopover(false);
    });
    page.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !profilePopover.hidden) {
        event.preventDefault();
        closeProfilePopover(true);
      }
    });
    scope.addEventListener("resize", placeProfilePopover);
    page.addEventListener("scroll", placeProfilePopover, true);
    var footer = page.createElement("div");
    footer.className = "nav-account";
    footer.appendChild(host);
    var links = page.createElement("div");
    links.className = "site-menu-links";
    while (menuNav.firstChild) links.appendChild(menuNav.firstChild);
    menuNav.appendChild(links);
    menuNav.appendChild(footer);
    menuNav.classList.add("has-account-footer");
    if (page.body) page.body.classList.add("has-site-auth");

    function requestDiscordLogin() {
      var btn = page.querySelector(".site-auth-login");
      if (btn && !btn.hidden) {
        btn.click();
        return;
      }
      loginIntent = true;
      var pending = scope.TSC_CLOUD_CLIENT_PROMISE;
      if (pending && pending.start) pending.start();
    }

    var landingCta = page.getElementById("landing-discord");
    var headerSignIn = page.getElementById("landing-header-signin");
    if (landingCta) landingCta.addEventListener("click", requestDiscordLogin);
    if (headerSignIn) headerSignIn.addEventListener("click", requestDiscordLogin);
    if (page.body && page.body.getAttribute("data-page") === "home" && !page.documentElement.classList.contains("tsc-signed-in") && page.documentElement.getAttribute("data-gate") !== "pending") {
      var dashNow = page.getElementById("dashboard");
      if (dashNow) {
        dashNow.setAttribute("inert", "");
        dashNow.setAttribute("aria-hidden", "true");
      }
    }

    function finishSidebar() {
      var root = page.documentElement;
      if (root.hasAttribute("data-sidebar-ready")) return;
      root.setAttribute("data-sidebar-ready", "");
      page.dispatchEvent(new Event("tsc-sidebar-ready"));
    }

    function fail() { finishSidebar(); }

    function assetBase() {
      var link = page.querySelector('link[href*="site.css"]');
      var href = link ? link.getAttribute("href") || "" : "assets/site.css";
      return href.replace(/site\.css(?:\?.*)?$/, "");
    }

    function loadScript(src, mark) {
      return new Promise(function (resolve, reject) {
        var scripts = page.getElementsByTagName("script");
        var file = src.split("/").pop().split("?")[0];
        for (var i = 0; i < scripts.length; i++) {
          var have = scripts[i].getAttribute("src") || "";
          if (have.indexOf(file) === -1) continue;
          if (file === "supabase-config.js" && scope.TSC_SUPABASE) { resolve(); return; }
          if (file === "sync.js" && scope.TscJournalSync) { resolve(); return; }
          if (mark && scope.supabase && scope.supabase.createClient) { resolve(); return; }
          scripts[i].addEventListener("load", function () { resolve(); });
          scripts[i].addEventListener("error", function () { reject(new Error("script")); });
          return;
        }
        var script = page.createElement("script");
        script.src = src;
        script.onload = function () { resolve(); };
        script.onerror = function () { reject(new Error("script")); };
        if (mark) {
          script.integrity = mark.integrity;
          script.crossOrigin = "anonymous";
          script.setAttribute("data-supabase-js", "1");
        }
        page.head.appendChild(script);
      });
    }

    var base = assetBase();
    var rootBase = base.replace(/assets\/$/, "");
    function loadCloud() {
      return loadScript(base + "supabase-config.js?v=2").then(function () {
        return loadScript(rootBase + "journal/sync.js?v=7");
      }).then(function () {
        var syncApi = scope.TscJournalSync;
        if (!syncApi || typeof syncApi.resolveConfig !== "function") throw new Error("sync");
        var config = syncApi.resolveConfig(scope.TSC_SUPABASE || {});
        if (!config.enabled) return null;
        var ready = scope.supabase && typeof scope.supabase.createClient === "function"
          ? Promise.resolve(scope.supabase)
          : loadScript(syncApi.SUPABASE_UMD_URL, { integrity: syncApi.SUPABASE_UMD_SRI }).then(function () {
            if (!scope.supabase || typeof scope.supabase.createClient !== "function") throw new Error("library");
            return scope.supabase;
          });
        return ready.then(function (lib) {
          var client = lib.createClient(config.url, config.anonKey, syncApi.clientOptions());
          var sessionPromise = client.auth.getSession();
          return { client: client, syncApi: syncApi, config: config, sessionPromise: sessionPromise };
        });
      });
    }
    if (!scope.TSC_CLOUD_CLIENT_PROMISE) {
      var startLoad = null;
      var cloudPromise = new Promise(function (resolve, reject) {
        startLoad = function () { loadCloud().then(resolve, reject); };
      });
      cloudPromise.start = function () {
        if (startLoad) {
          var go = startLoad;
          startLoad = null;
          go();
        }
        return cloudPromise;
      };
      scope.TSC_CLOUD_CLIENT_PROMISE = cloudPromise;
    }
    function startCloud() {
      var pending = scope.TSC_CLOUD_CLIENT_PROMISE;
      if (pending && pending.start) pending = pending.start();
      if (!pending || !pending.then) {
        finishSidebar();
        return;
      }
      pending.then(function (ready) {
        if (!ready || !ready.client) {
          finishSidebar();
          return;
        }
        return open(ready.syncApi, ready.config, ready.client, ready.sessionPromise);
      }).catch(fail);
    }
    startCloud();

    function open(syncApi, config, existing, sessionPromise) {
      var client = existing || scope.supabase.createClient(config.url, config.anonKey, syncApi.clientOptions());
      var hubUser = null;

      function applyHubGate(user) {
        if (!page.body || page.body.getAttribute("data-page") !== "home") return;
        var rootEl = page.documentElement;
        var signedIn = !!(user && (user.id || user.email || user.user_metadata));
        var wasIn = rootEl.classList.contains("tsc-signed-in");
        rootEl.classList.toggle("tsc-signed-in", signedIn);
        rootEl.setAttribute("data-gate", signedIn ? "in" : "out");
        var dash = page.getElementById("dashboard");
        var land = page.getElementById("landing");
        if (dash) {
          if (signedIn) {
            dash.removeAttribute("inert");
            dash.removeAttribute("aria-hidden");
          } else {
            dash.setAttribute("inert", "");
            dash.setAttribute("aria-hidden", "true");
          }
        }
        if (land) {
          if (signedIn) {
            land.setAttribute("inert", "");
            land.setAttribute("aria-hidden", "true");
          } else {
            land.removeAttribute("inert");
            land.removeAttribute("aria-hidden");
          }
        }
        var skip = page.querySelector("a.skip");
        if (skip) skip.setAttribute("href", signedIn ? "#dashboard" : "#landing");
        var note = page.getElementById("landing-gate-note");
        var hash = "";
        try { hash = String((scope.location && scope.location.hash) || ""); } catch (err) { hash = ""; }
        if (note) note.hidden = !(!signedIn && (hash === "#dashboard" || hash === "#/dashboard"));
        if (wasIn && !signedIn) {
          try { scope.scrollTo(0, 0); } catch (err2) { /* the landing still replaces the dashboard */ }
        }
      }

      function accountLabel(user) {
        var profile = syncApi.discordProfile(user);
        var custom = "";
        try {
          var data = JSON.parse(scope.localStorage.getItem("tsc-profile-v1") || "null");
          custom = data && data.name ? String(data.name).replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim() : "";
          if (custom.length > 32) custom = custom.slice(0, 32).trim();
        } catch (err) { custom = ""; }
        return custom || (profile && profile.name) || "Discord";
      }

      function paint(session) {
        var user = session && session.user ? session.user : null;
        hubUser = user;
        applyHubGate(user);
        try {
          scope.__tscAuth = { user: user, client: client };
          page.dispatchEvent(new CustomEvent("tsc-auth", { detail: { user: user, client: client } }));
        } catch (err) { /* the banner can stay on the signed-out profile */ }
        if (!login || !signed) {
          finishSidebar();
          return;
        }
        if (!user) {
          closeProfilePopover(false);
          signed.hidden = true;
          login.hidden = false;
          finishSidebar();
          if (loginIntent) {
            loginIntent = false;
            login.click();
          }
          return;
        }
        var profile = syncApi.discordProfile(user);
        var label = accountLabel(user);
        login.hidden = true;
        signed.hidden = false;
        loginIntent = false;
        nameEl.textContent = label;
        profileName.textContent = label;
        chip.setAttribute("aria-label", label + ". Profile and account");
        [avatar, profileAvatar].forEach(function (image) {
          image.hidden = !(profile && profile.avatar);
          if (image.hidden) image.removeAttribute("src");
          else image.src = profile.avatar;
        });
        finishSidebar();
      }

      logout.addEventListener("click", function () {
        if (logout.disabled) return;
        logout.disabled = true;
        logoutStatus.hidden = true;
        Promise.resolve().then(function () {
          return client.auth.signOut();
        }).then(function (result) {
          if (result && result.error) throw result.error;
          if (hubUser) paint(null);
          scope.location.assign(landingUrl(scope.location, pageRoot));
        }).catch(function () {
          logoutStatus.textContent = "Could not log out. Try again.";
          logoutStatus.hidden = false;
          placeProfilePopover();
          if (!profilePopover.hidden) logout.focus();
        }).finally(function () {
          logout.disabled = false;
        });
      });
      if (login) login.addEventListener("click", function () {
        var redirectTo = loginRedirect(scope.location || {}, pageRoot);
        Promise.resolve(client.auth.signInWithOAuth(syncApi.discordSignInOptions(redirectTo))).then(function () {}, fail);
      });
      scope.addEventListener("hashchange", function () { applyHubGate(hubUser); });
      page.addEventListener("tsc-profile", function () {
        if (!hubUser || !nameEl) return;
        var label = accountLabel(hubUser);
        nameEl.textContent = label;
        profileName.textContent = label;
        if (chip) chip.setAttribute("aria-label", label + ". Profile and account");
      });

      if (scope.TscSiteAuth) {
        scope.TscSiteAuth.previewAccount = function (user) { paint(user ? { user: user } : null); };
      }
      if (scope.TSC_SITE_AUTH_SESSION) {
        paint(scope.TSC_SITE_AUTH_SESSION);
        return;
      }
      Promise.resolve(sessionPromise || client.auth.getSession()).then(function (result) {
        paint(result && result.data && result.data.session);
        client.auth.onAuthStateChange(function (event, session) {
          if (event === "TOKEN_REFRESHED") return;
          paint(session);
        });
      }).catch(fail);
    }
  }

  return {
    LOGIN_LABEL: LOGIN_LABEL,
    ALLOWED_REDIRECTS: ALLOWED_REDIRECTS,
    loginRedirect: loginRedirect,
    landingUrl: landingUrl,
    present: present,
    mount: mount
  };
});
