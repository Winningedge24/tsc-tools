/* TradePortal desktop skin, Command-Center Dashboard & 1-click TopstepX login.
   Loaded only by the desktop app preloads (platform-preload.cjs / backtest-preload.cjs),
   so web and mobile browsers never run it. Everything is also gated on html.tsc-desktop. */
(function () {
  "use strict";
  if (window.__tpDesktop) return;
  window.__tpDesktop = true;
  var root = document.documentElement;
  root.classList.add("tsc-desktop", "tp-desktop");

  var TOPSTEPX_LOGIN = "https://www.topstepx.com/login";
  var JOURNAL_KEY = "tsc-journal-v1";
  var ACADEMY_KEY = "tsc-trading-academy-v1";
  var WATCHLIST_KEY = "tp-watchlist-v1";
  var PLATFORMS_KEY = "tp-custom-platforms-v1";
  var RISK_KEY = "tp-cc-risk-v1";
  var TZ_KEY = "tp-cc-tz-v1";
  var SUPA_FALLBACK = {
    url: "https://uerrtweedpjnputjvjub.supabase.co",
    anonKey: "sb_publishable_csq1SxaSJ4D1Aya1sN9YSA_Yp0tJmGP"
  };

  var DEFAULT_WATCHLIST = [
    { s: "VANTAGE:NAS100FT", d: "NAS100FT" },
    { s: "FOREXCOM:SPXUSD", d: "SP500" },
    { s: "FOREXCOM:DJI", d: "US30" },
    { s: "OANDA:XAUUSD", d: "GOLD" },
    { s: "NASDAQ:NVDA", d: "NVDA" },
    { s: "NASDAQ:AAPL", d: "AAPL" }
  ];

  var DEFAULT_PLATFORMS = [
    { id: "topstepx", name: "TopstepX", badge: "T", cls: "pl-topstep", active: true, action: "topstepx" },
    { id: "tradovate", name: "Tradovate", badge: "▲", cls: "pl-tradovate", url: "https://trader.tradovate.com" },
    { id: "tradingview", name: "TradingView", badge: "TV", cls: "pl-tv", url: "https://www.tradingview.com/chart/" },
    { id: "ninjatrader", name: "NinjaTrader", badge: "NT", cls: "pl-ninja", url: "https://account.ninjatrader.com" }
  ];

  var TICKER_STRIP = [
    { symbol: "VANTAGE:NAS100FT", label: "NQ (Nasdaq 100)" },
    { symbol: "FOREXCOM:SPXUSD", label: "ES (S&P 500)" },
    { symbol: "FOREXCOM:DJI", label: "YM (Dow)" },
    { symbol: "OANDA:XAUUSD", label: "Gold (GC)" }
  ];

  var CONTRACTS = [
    { id: "MNQ", label: "MNQ · $2.00/pt", value: 2 },
    { id: "NQ", label: "NQ · $20.00/pt", value: 20 },
    { id: "MES", label: "MES · $5.00/pt", value: 5 },
    { id: "ES", label: "ES · $50.00/pt", value: 50 },
    { id: "MGC", label: "MGC · $10.00/pt", value: 10 },
    { id: "GC", label: "GC · $100.00/pt", value: 100 }
  ];

  var TIMEFRAMES = [
    { label: "1m", iv: "1" },
    { label: "5m", iv: "5" },
    { label: "15m", iv: "15" },
    { label: "30m", iv: "30" },
    { label: "1h", iv: "60" },
    { label: "4h", iv: "240" },
    { label: "D", iv: "D" }
  ];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svg(markup) {
    var s = document.createElement("span");
    s.innerHTML = markup;
    return s.firstChild;
  }
  var ICON = {
    logo: '<svg class="tp-logo" viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="tpLogoGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a855f7"/><stop offset=".55" stop-color="#6366f1"/><stop offset="1" stop-color="#22d3ee"/></linearGradient><linearGradient id="tpLogoFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1440"/><stop offset="1" stop-color="#0b1a33"/></linearGradient></defs><path d="M20 2.5 35.5 11v18L20 37.5 4.5 29V11Z" fill="url(#tpLogoFill)" stroke="url(#tpLogoGrad)" stroke-width="2" stroke-linejoin="round"/><path d="M11 13h11.5" stroke="#c4b5fd" stroke-width="2.6" stroke-linecap="round"/><path d="M16.7 13v14" stroke="#c4b5fd" stroke-width="2.6" stroke-linecap="round"/><path d="M24 13v14" stroke="#67e8f9" stroke-width="2.6" stroke-linecap="round"/><path d="M24 13h3.6a3.6 3.6 0 0 1 0 7.2H24" fill="none" stroke="#67e8f9" stroke-width="2.6" stroke-linejoin="round"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    tv: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17.5 9 7l4 7 2.5-4.5L20 17.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.5" cy="6" r="2" fill="currentColor"/></svg>',
    topstep: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 4 11 13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 8.5h6M8 12h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    game: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="11" rx="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7.5 10.5v4M5.5 12.5h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="15.5" cy="11.5" r="1" fill="currentColor"/><circle cx="17.5" cy="13.8" r="1" fill="currentColor"/></svg>',
    settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 2-2.4 3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="16.8" r="1" fill="currentColor"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 9.5h17M8 3.2v3.2M16 3.2v3.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    globe: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.8 12h16.4M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5Z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    calc: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="8" y="6.5" width="8" height="3.2" rx=".8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8.5 13h1.5M11.3 13h1.5M14.2 13h1.5M8.5 16.5h1.5M11.3 16.5h1.5M14.2 16.5h1.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    news: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7.5 9h5M7.5 12.5h9M7.5 15.8h6.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };

  function siteHref(rel) {
    var base = location.pathname.indexOf("/tsc-tools/") === 0 ? "/tsc-tools/" : "/";
    return base + String(rel || "").replace(/^\/+/, "");
  }

  function safeHttps(raw) {
    try {
      var u = new URL(String(raw || "").trim());
      return u.protocol === "https:" ? u.toString() : null;
    } catch (e) { return null; }
  }

  // Stable key for a saved custom platform: legacy entries keep their index key
  // ("custom-N") so existing logins stay attached; newer entries store their own key.
  function customPlatformKey(c, idx) {
    return c && typeof c.key === "string" && /^[a-z0-9-]{1,40}$/.test(c.key) ? c.key : "custom-" + idx;
  }

  function openExternalUrl(url) {
    var safe = safeHttps(url);
    if (!safe) return;
    try { window.open(safe, "_blank", "noopener"); } catch (e) {}
  }

  function openTopstepX(trigger) {
    var bridge = window.tscTradePortal;
    if (trigger) { trigger.disabled = true; trigger.setAttribute("aria-busy", "true"); }
    var done = function (ok) {
      if (trigger) {
        trigger.disabled = false;
        trigger.removeAttribute("aria-busy");
        trigger.classList.toggle("tp-opened", !!ok);
        var note = trigger.getAttribute("data-tp-note");
        if (note) {
          var n = document.getElementById(note);
          if (n) n.textContent = ok ? "TopstepX opened. Export your newest trades CSV there, then choose the file below." : "Could not open TopstepX. Try again.";
        }
      }
    };
    if (bridge && bridge.browser && typeof bridge.browser.openTab === "function") {
      Promise.resolve(bridge.browser.openTab({ platformKey: "topstepx", name: "TopstepX", url: TOPSTEPX_LOGIN }))
        .then(function (r) { done(!r || r.ok !== false); }, function () {
          if (typeof bridge.openTopstepX === "function") {
            Promise.resolve(bridge.openTopstepX()).then(function (r2) { done(!r2 || r2.ok !== false); }, function () { fallback(done); });
          } else fallback(done);
        });
      return;
    }
    if (bridge && typeof bridge.openTopstepX === "function") {
      Promise.resolve(bridge.openTopstepX()).then(function (r) { done(!r || r.ok !== false); }, function () { fallback(done); });
      return;
    }
    fallback(done);
  }
  function browserBridge() {
    var b = window.tscTradePortal;
    return b && b.browser && typeof b.browser.openTab === "function" ? b.browser : null;
  }
  function openPlatformTab(opts) {
    var bb = browserBridge();
    if (bb && opts && opts.url) {
      return Promise.resolve(bb.openTab({
        platformKey: opts.platformKey || opts.id || "",
        name: opts.name || "",
        url: opts.url,
        newTab: !!opts.newTab
      })).catch(function () { openExternalUrl(opts.url); });
    }
    if (opts && opts.url) openExternalUrl(opts.url);
    return Promise.resolve({ ok: true, external: true });
  }
  function fallback(done) {
    var w = null;
    try { w = window.open(TOPSTEPX_LOGIN, "_blank", "noopener"); } catch (e) { w = null; }
    done(true);
    return w;
  }
  /* ---------- Synced TradingView (persistent persist:tradingview session) ---------- */
  var TV_CHART_HOME = "https://www.tradingview.com/chart/";
  var tvState = { signedIn: false, known: false, listeners: [] };
  function tvBridge() {
    var b = window.tscTradePortal;
    return b && typeof b.openTradingViewLogin === "function" ? b : null;
  }
  function tvChartUrl(symbol, interval) {
    var sym = typeof symbol === "string" && /^[A-Z0-9_.-]{1,24}:[A-Z0-9_!.-]{1,32}$/.test(symbol) ? symbol : "VANTAGE:NAS100FT";
    var url = TV_CHART_HOME + "?symbol=" + encodeURIComponent(sym);
    if (interval && /^(1|3|5|15|30|60|120|240|D|W|M)$/.test(String(interval))) url += "&interval=" + encodeURIComponent(String(interval));
    return url;
  }
  function tvNotify() {
    tvState.listeners.slice().forEach(function (fn) { try { fn(tvState.signedIn); } catch (e) {} });
    document.querySelectorAll(".tp-side-tv").forEach(function (b) {
      b.classList.toggle("is-synced", tvState.signedIn);
      var label = b.querySelector("span");
      if (label) label.textContent = tvState.signedIn ? "TradingView: Synced" : "TradingView Login";
      b.title = tvState.signedIn ? "TradingView is signed in and synced — open your TradingView" : "Sign in to TradingView to sync your indicators, drawings and layouts";
    });
  }
  function tvSetSignedIn(v) {
    var next = !!v;
    var changed = next !== tvState.signedIn || !tvState.known;
    tvState.signedIn = next;
    tvState.known = true;
    if (changed) tvNotify();
  }
  function tvRefreshStatus() {
    var b = tvBridge();
    if (!b || typeof b.getTradingViewStatus !== "function") return Promise.resolve(false);
    return Promise.resolve(b.getTradingViewStatus()).then(function (st) { tvSetSignedIn(st && st.signedIn); return tvState.signedIn; }, function () { return tvState.signedIn; });
  }
  function tvOnStatus(fn) { tvState.listeners.push(fn); }
  var tvWired = false;
  function tvWire() {
    if (tvWired) return;
    tvWired = true;
    var b = tvBridge();
    if (b && typeof b.onTradingViewStatus === "function") b.onTradingViewStatus(function (st) { tvSetSignedIn(st && st.signedIn); });
    window.addEventListener("focus", function () { tvRefreshStatus(); });
    tvRefreshStatus();
  }
  function openTradingViewLogin(trigger, options) {
    var b = tvBridge();
    if (trigger) { trigger.disabled = true; trigger.setAttribute("aria-busy", "true"); }
    var done = function () {
      if (trigger) { trigger.disabled = false; trigger.removeAttribute("aria-busy"); }
      setTimeout(tvRefreshStatus, 400);
    };
    var bb = browserBridge();
    var opts = options && typeof options === "object" ? options : {};
    if (bb && !opts.popout) {
      var tvUrl = opts.chart || tvState.signedIn ? tvChartUrl(opts.symbol, opts.interval) : "https://www.tradingview.com/accounts/signin/";
      Promise.resolve(bb.openTab({ platformKey: "tradingview", name: "TradingView", url: tvUrl, newTab: !!opts.newTab })).then(done, done);
      return;
    }
    if (b) {
      Promise.resolve(b.openTradingViewLogin(opts)).then(done, done);
      return;
    }
    try { window.open(TV_CHART_HOME, "_blank", "noopener"); } catch (e) {}
    done();
  }

  function topstepButton(extraClass, noteId) {
    var b = el("button", "tp-btn tp-topstepx" + (extraClass ? " " + extraClass : ""));
    b.type = "button";
    b.appendChild(svg(ICON.topstep));
    b.appendChild(el("span", "", "TopstepX Login"));
    if (noteId) b.setAttribute("data-tp-note", noteId);
    b.title = "Open TopstepX login to download your newest trades CSV";
    b.addEventListener("click", function () { openTopstepX(b); });
    return b;
  }

  /* ---------- Market time helpers (PT / CME Globex) ---------- */
  function ptParts(date) {
    var d = date || new Date();
    try {
      var fmt = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        weekday: "short", year: "numeric", month: "short", day: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: false
      });
      var parts = {};
      fmt.formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });
      var wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      var hr = Number(parts.hour); if (hr === 24) hr = 0;
      return {
        weekday: parts.weekday || "Thu",
        dayNum: wdMap[parts.weekday] != null ? wdMap[parts.weekday] : d.getDay(),
        month: parts.month || "",
        day: parts.day || "",
        year: parts.year || "",
        hour: hr,
        minute: Number(parts.minute) || 0,
        dateLabel: (parts.weekday || "") + ", " + (parts.month || "") + " " + (parts.day || "") + ", " + (parts.year || "")
      };
    } catch (e) {
      return { weekday: "", dayNum: d.getDay(), month: "", day: String(d.getDate()), year: String(d.getFullYear()), hour: d.getHours(), minute: d.getMinutes(), dateLabel: d.toDateString() };
    }
  }

  function futuresMarketStatus(date) {
    // CME Globex Equity Index Futures in America/Los_Angeles:
    // Open Sun 15:00 PT -> Fri 14:00 PT, with daily maintenance break 14:00-15:00 PT Mon-Thu.
    var p = ptParts(date);
    var mins = p.hour * 60 + p.minute;
    var wd = p.dayNum;
    if (wd === 6) return { open: false, title: "Markets Closed", sub: "Weekend · opens Sun 3:00 PM PT" };
    if (wd === 0) {
      if (mins < 15 * 60) return { open: false, title: "Markets Closed", sub: "Opens today at 3:00 PM PT" };
      return { open: true, title: "Markets Open", sub: "Futures session · closes 2:00 PM PT" };
    }
    if (wd === 5 && mins >= 14 * 60) return { open: false, title: "Markets Closed", sub: "Weekend · opens Sun 3:00 PM PT" };
    if (mins >= 14 * 60 && mins < 15 * 60) return { open: false, title: "Daily Break", sub: "Reopens at 3:00 PM PT" };
    return { open: true, title: "Markets Open", sub: "Futures session · closes 2:00 PM PT" };
  }

  /* ---------- Branding ---------- */
  function brand() {
    document.querySelectorAll(".tsc-workstation-brand").forEach(function (mark) {
      if (mark.getAttribute("data-tp") === "1") return;
      mark.setAttribute("data-tp", "1");
      mark.classList.add("tp-brand");
      var old = mark.querySelector("svg, img");
      if (old) old.replaceWith(svg(ICON.logo)); else mark.prepend(svg(ICON.logo));
      var label = mark.querySelector("span:not(.tp-logo)");
      if (label) label.textContent = "TradePortal";
    });
    var top = document.querySelector(".topbar .brand > span");
    if (top) top.textContent = "TradePortal";
    var badge = document.getElementById("tsc-desktop-edition");
    if (badge) badge.textContent = "DESKTOP";
    if (/TSC Tools/.test(document.title)) document.title = document.title.replace(/TSC Tools/g, "TradePortal");
  }

  /* ---------- Top bar: title, credits, search, date, futures status, updater ---------- */
  function topbar() {
    var bar = document.querySelector(".topbar-inner");
    if (!bar || bar.querySelector(".tp-topbar-tools")) return;

    var search = el("div", "tp-search");
    search.appendChild(svg(ICON.search));
    var input = el("input", "tp-search-input");
    input.type = "search";
    input.placeholder = "Search markets, tools, lessons, or anything…";
    input.setAttribute("aria-label", "Search TradePortal pages");
    input.autocomplete = "off";
    search.appendChild(input);
    var kbd = el("kbd", "tp-kbd", /Mac/.test(navigator.platform) ? "⌘K" : "Ctrl K");
    search.appendChild(kbd);
    var results = el("div", "tp-search-results");
    results.hidden = true;
    results.setAttribute("role", "listbox");
    search.appendChild(results);

    var tools = el("div", "tp-topbar-tools");

    var datePill = el("span", "tp-top-pill tp-date-pill");
    datePill.appendChild(svg(ICON.cal));
    var dateText = el("span", "", "");
    datePill.appendChild(dateText);

    var mktPill = el("span", "tp-top-pill tp-mkt-pill");
    var mktDot = el("i", "tp-mkt-dot");
    var mktWrap = el("span", "tp-mkt-copy");
    var mktTitle = el("b", "", "");
    var mktSub = el("small", "", "");
    mktWrap.appendChild(mktTitle);
    mktWrap.appendChild(mktSub);
    mktPill.appendChild(mktDot);
    mktPill.appendChild(mktWrap);

    function refreshTopPills() {
      var p = ptParts();
      dateText.textContent = p.dateLabel;
      var st = futuresMarketStatus();
      mktPill.classList.toggle("is-open", st.open);
      mktPill.classList.toggle("is-closed", !st.open);
      mktTitle.textContent = st.title;
      mktSub.textContent = st.sub;
    }
    refreshTopPills();
    setInterval(refreshTopPills, 60000);

    tools.appendChild(datePill);
    tools.appendChild(mktPill);

    var alertPill = el("a", "tp-top-pill tp-macro-alert");
    alertPill.hidden = true;
    alertPill.setAttribute("role", "status");
    alertPill.title = "Open the Economic Calendar";
    alertPill.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4M12 17.2v.1"/></svg>');
    var alertText = el("span", "tp-macro-alert-text", "");
    alertPill.appendChild(alertText);
    function refreshMacroAlert() {
      var a = null;
      try { a = todayMacroAlert(new Date()); } catch (e) { a = null; }
      if (!a) { alertPill.hidden = true; alertText.textContent = ""; return; }
      alertText.textContent = a.text;
      alertPill.title = a.text + " \u00b7 Open the Economic Calendar";
      alertPill.setAttribute("data-kind", a.kind);
      alertPill.hidden = false;
    }
    alertPill.addEventListener("click", function (e) {
      e.preventDefault();
      var card = document.querySelector(".tp-cc-cal");
      if (card) { try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (x) { card.scrollIntoView(); } return; }
      try { sessionStorage.setItem("tp-open-econ-cal", "1"); } catch (x) {}
      location.href = siteHref("");
    });
    refreshMacroAlert();
    setInterval(refreshMacroAlert, 60000);
    tools.appendChild(alertPill);

    bar.appendChild(search);
    bar.appendChild(tools);
    var title = document.getElementById("app-title");
    if (title) title.classList.add("tp-page-title");

    function pages() {
      var out = [], seen = {};
      document.querySelectorAll("#site-menu a[href], .topbar a.journal-nav[href]").forEach(function (a) {
        var label = (a.textContent || "").replace(/\s+/g, " ").trim();
        var href = a.href;
        if (!label || !href || seen[href + label]) return;
        seen[href + label] = 1;
        out.push({ label: label, href: href });
      });
      [["Settings", "settings/"], ["Help", "help/"], ["Confluence", "games/confluence.html"], ["Signal Rush", "games/signal-rush.html"]].forEach(function (p) {
        var href = siteHref(p[1]);
        if (!seen[href + p[0]]) out.push({ label: p[0], href: href });
      });
      return out;
    }
    function paint() {
      var q = input.value.trim().toLowerCase();
      results.textContent = "";
      var list = pages().filter(function (p) { return !q || p.label.toLowerCase().indexOf(q) !== -1; }).slice(0, 8);
      if (!list.length) results.appendChild(el("p", "tp-search-empty", "No matching pages"));
      list.forEach(function (p, i) {
        var a = el("a", "tp-search-item" + (i === 0 ? " is-first" : ""), p.label);
        a.href = p.href;
        a.setAttribute("role", "option");
        results.appendChild(a);
      });
      results.hidden = false;
    }
    input.addEventListener("focus", paint);
    input.addEventListener("input", paint);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { var first = results.querySelector("a"); if (first) location.href = first.href; }
      if (e.key === "Escape") { results.hidden = true; input.blur(); }
    });
    document.addEventListener("click", function (e) { if (!search.contains(e.target)) results.hidden = true; });
    document.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); input.focus(); input.select(); }
    });
  }

  /* ---------- Sidebar bottom utilities ---------- */
  function sidebarUtils() {
    var menu = document.getElementById("site-menu");
    if (!menu || menu.querySelector(".tp-side-utils")) return;
    var u = el("div", "tp-side-utils");
    [["Settings", "settings/", ICON.settings], ["Help", "help/", ICON.help], ["TopstepX Login", null, ICON.topstep], ["TradingView Login", null, ICON.tv]].forEach(function (item) {
      var node;
      if (item[1]) { node = el("a", "tp-side-util"); node.href = siteHref(item[1]); }
      else if (item[0] === "TradingView Login") {
        node = el("button", "tp-side-util tp-side-tv"); node.type = "button";
        node.addEventListener("click", function () { openTradingViewLogin(node); });
      }
      else { node = el("button", "tp-side-util"); node.type = "button"; node.addEventListener("click", function () { openTopstepX(node); }); }
      node.title = item[0];
      node.setAttribute("aria-label", item[0]);
      node.appendChild(svg(item[2]));
      node.appendChild(el("span", "", item[0]));
      if (item[0] === "TradingView Login") node.appendChild(el("i", "tp-side-tv-dot"));
      u.appendChild(node);
    });
    var account = menu.querySelector(".nav-account");
    if (account) menu.insertBefore(u, account); else menu.appendChild(u);
    tvWire();
    tvNotify();
  }

  /* ---------- Journal data (preserved for TPDesktop API & tests) ---------- */
  function readJSON(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function trades() {
    var j = readJSON(JOURNAL_KEY);
    var list = j && Array.isArray(j.trades) ? j.trades : [];
    return list.filter(function (t) { return t && typeof t === "object"; }).map(function (t) {
      var p = Number(t.pnl);
      return { pnl: isFinite(p) ? p : 0, at: String(t.tradedAt || t.createdAt || "") };
    }).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
  }
  function stats(list) {
    var net = 0, wins = 0, gw = 0, gl = 0, wc = 0, lc = 0;
    list.forEach(function (t) {
      net += t.pnl;
      if (t.pnl > 0) { wins++; gw += t.pnl; wc++; } else if (t.pnl < 0) { gl -= t.pnl; lc++; }
    });
    var n = list.length;
    return {
      n: n, net: net,
      winRate: n ? Math.round(wins / n * 100) : null,
      pf: gl > 0 ? gw / gl : (gw > 0 ? Infinity : null),
      rr: wc && lc ? (gw / wc) / (gl / lc) : null
    };
  }

  /* ---------- TradingView widget URL builders ---------- */
  function tvSrcdoc(scriptUrl, cfg, bg) {
    var json = JSON.stringify(cfg).replace(/</g, "\\u003c");
    return '<!doctype html><html style="background:' + (bg || "#0d0f1e") + ';color-scheme:normal"><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:' + (bg || "#0d0f1e") + '!important;color-scheme:normal}iframe{color-scheme:normal!important;background:transparent!important}.tradingview-widget-container,.tradingview-widget-container__widget{width:100%;height:100%}.tradingview-widget-copyright{display:none!important}</style></head><body><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div><script type="text/javascript" src="' + scriptUrl + '" async>' + json + '<\/script></div></body></html>';
  }
  function tvSingleQuoteDoc(symbol) {
    return tvSrcdoc("https://s3.tradingview.com/external-embedding/embed-widget-single-quote.js", {
      symbol: symbol,
      width: "100%",
      isTransparent: true,
      colorTheme: "dark",
      locale: "en"
    }, "#0d0f1e");
  }
  function tvAdvancedChartUrl(symbol, interval) {
    var params = new URLSearchParams({
      frameElementId: "tp_tv_chart",
      symbol: symbol,
      interval: interval || "15",
      hidesidetoolbar: "1",
      symboledit: "0",
      saveimage: "0",
      toolbarbg: "0b0d1a",
      theme: "dark",
      style: "1",
      timezone: "America/Los_Angeles",
      withdateranges: "0",
      hide_top_toolbar: "1",
      hide_legend: "0",
      allow_symbol_change: "0",
      backgroundColor: "#0b0d1a",
      gridColor: "rgba(139, 92, 246, 0.08)",
      locale: "en"
    });
    return "https://s.tradingview.com/widgetembed/?" + params.toString();
  }
  function tvMarketQuotesDoc(items) {
    return tvSrcdoc("https://s3.tradingview.com/external-embedding/embed-widget-market-quotes.js", {
      width: "100%",
      height: "100%",
      symbolsGroups: [{ name: "Watchlist", originalName: "Watchlist", symbols: items.map(function (it) { return { name: it.s, displayName: it.d || it.s }; }) }],
      showSymbolLogo: false,
      isTransparent: true,
      colorTheme: "dark",
      locale: "en"
    }, "#0b0d1a");
  }

  /* ---------- Dark modal helper ---------- */
  function openDarkModal(titleText, buildBody) {
    var existing = document.getElementById("tp-cc-modal");
    if (existing) existing.remove();
    var backdrop = el("div", "tp-modal-backdrop");
    backdrop.id = "tp-cc-modal";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    var dialog = el("div", "tp-modal");
    var head = el("div", "tp-modal-head");
    head.appendChild(el("h3", "tp-modal-title", titleText));
    var closeBtn = el("button", "tp-modal-close", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close");
    head.appendChild(closeBtn);
    dialog.appendChild(head);
    var body = el("div", "tp-modal-body");
    dialog.appendChild(body);
    backdrop.appendChild(dialog);
    function close() { backdrop.remove(); document.removeEventListener("keydown", onKey); }
    function onKey(e) { if (e.key === "Escape") close(); }
    closeBtn.addEventListener("click", close);
    backdrop.addEventListener("click", function (e) { if (e.target === backdrop) close(); });
    document.addEventListener("keydown", onKey);
    buildBody(body, close);
    document.body.appendChild(backdrop);
  }

  /* ---------- Upcoming US Macro Dates (live-filtered in PT) ----------
     Bundled schedule of officially published US release dates (no live macro feed exists in the app):
     FOMC meetings: federalreserve.gov/monetarypolicy/fomccalendars.htm (decision 2:00 PM ET on day 2)
     FOMC minutes:  federalreserve.gov/newsevents (2:00 PM ET)
     CPI / PPI / Employment Situation (NFP): bls.gov release schedules (8:30 AM ET)
     Personal Income & Outlays (Core PCE) / GDP: bea.gov release schedule (8:30 AM ET)
     Extend this list when agencies publish later dates. */
  var MACRO_SCHEDULE = [
      { utc: "2026-12-23T13:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2026-12-23T13:30:00Z", name: "US GDP (Q3 Third Estimate)", impact: "Med" },
      { utc: "2026-12-24T13:30:00Z", name: "Initial Jobless Claims", impact: "Med" },
      { utc: "2026-12-30T19:00:00Z", name: "FOMC Minutes", impact: "High" },
      { utc: "2027-01-08T13:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-01-13T13:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-01-14T13:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-01-27T19:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-01-28T13:30:00Z", name: "US GDP Advance (Q4)", impact: "High" },
      { utc: "2027-01-28T13:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-02-05T13:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-02-11T13:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-02-12T13:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-02-25T13:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-03-05T13:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-03-10T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-03-12T12:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-03-17T18:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-03-31T12:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-04-02T12:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-04-13T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-04-14T12:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-04-28T18:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-04-29T12:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-05-07T12:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-05-12T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-05-13T12:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-05-27T12:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-06-04T12:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-06-09T18:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-06-10T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-06-11T12:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-06-25T12:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-07-02T12:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-07-14T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-07-15T12:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-07-28T18:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-07-29T12:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-08-06T12:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-08-11T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-08-10T12:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-08-25T12:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-09-03T12:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-09-14T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-09-10T12:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-09-15T18:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-09-30T12:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-10-08T12:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-10-14T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-10-15T12:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-10-27T18:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-10-28T12:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-11-05T13:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-11-10T13:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-11-12T13:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-11-17T19:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-11-24T13:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-12-03T13:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-12-10T13:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-12-15T13:30:00Z", name: "PPI Inflation Report", impact: "High" },
      { utc: "2027-12-22T13:30:00Z", name: "Core PCE Price Index", impact: "High" }
  ];

  function upcomingMacroEvents(now) {
    var base = now || new Date();
    var events = MACRO_SCHEDULE.slice();
    // Also synthesize the next Thursday's Initial Jobless Claims (8:30 AM ET)
    for (var i = 1; i <= 7; i++) {
      var probe = new Date(base.getTime() + i * 86400000);
      if (probe.getUTCDay() === 4) {
        var iso = probe.toISOString().slice(0, 10) + "T13:30:00Z";
        if (!events.some(function (ev) { return ev.name === "Initial Jobless Claims" && ev.utc.slice(0, 10) === iso.slice(0, 10); })) {
          events.push({ utc: iso, name: "Initial Jobless Claims", impact: "Med" });
        }
        break;
      }
    }
    var nowMs = base.getTime();
    return events.map(function (ev) {
      var d = new Date(ev.utc);
      return { date: d, ms: d.getTime(), name: ev.name, impact: ev.impact };
    }).filter(function (ev) { return ev.ms > nowMs; })
      .sort(function (a, b) { return a.ms - b.ms; });
  }

  function ptDayKey(d) {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    } catch (e) { return d.toISOString().slice(0, 10); }
  }

  /* High-impact US macro event scheduled today (PT). FOMC wins when several share the day. */
  function macroAlertKind(name) {
    var n = String(name || "");
    if (/\bFOMC\b|Fed Chair|Powell/i.test(n)) return "fomc";
    if (/\bCPI\b/i.test(n)) return "cpi";
    if (/\bNFP\b|Non-?Farm/i.test(n)) return "nfp";
    if (/\bPPI\b/i.test(n)) return "ppi";
    if (/\bPCE\b/i.test(n)) return "pce";
    return null;
  }

  function todayMacroAlert(now, schedule) {
    var base = now || new Date();
    var today = ptDayKey(base);
    var list = (schedule || MACRO_SCHEDULE).map(function (ev) {
      var d = ev.date instanceof Date ? ev.date : new Date(ev.utc);
      return { date: d, ms: d.getTime(), name: ev.name, impact: ev.impact, kind: macroAlertKind(ev.name) };
    }).filter(function (ev) { return ev.kind && ev.impact === "High" && ptDayKey(ev.date) === today; })
      .sort(function (a, b) { return a.ms - b.ms; });
    if (!list.length) return null;
    var pick = list.filter(function (ev) { return ev.kind === "fomc"; })[0] || list[0];
    var time = formatPtEventTime(pick.date).replace(/\s+/g, " ").replace(/^0/, "") + " PT";
    var text;
    if (pick.kind === "fomc") {
      var label = /minutes/i.test(pick.name) ? "FOMC minutes" : (/chair|powell/i.test(pick.name) ? pick.name : "FOMC meeting");
      text = "Important: " + label + ". Trade with caution today \u00b7 " + (label === "FOMC meeting" ? "FOMC meeting time: " : "Time: ") + time;
    } else {
      text = "Important: " + pick.name + ". Trade with caution today \u00b7 Time: " + time;
    }
    return { name: pick.name, kind: pick.kind, date: pick.date, time: time, text: text };
  }

  function formatPtEventTime(d) {
    try {
      return new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hour12: true }).format(d);
    } catch (e) { return ""; }
  }
  function formatPtEventDate(d) {
    try {
      return new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric" }).format(d);
    } catch (e) { return d.toDateString(); }
  }
  function formatCountdown(ms) {
    var diff = Math.max(0, ms - Date.now());
    var mins = Math.floor(diff / 60000);
    var days = Math.floor(mins / 1440);
    var hrs = Math.floor((mins % 1440) / 60);
    var rem = mins % 60;
    if (days > 0) return "in " + days + "d " + hrs + "h";
    if (hrs > 0) return "in " + hrs + "h " + rem + "m";
    return "in " + Math.max(1, rem) + "m";
  }


  /* ---------- Symbols, crypto normalization & quote formatting ---------- */
  var TICKERS_KEY = "tp-ticker-strip-v1";
  var WL_COLS_KEY = "tp-watchlist-columns-v1";
  var CHART_SYM_KEY = "tp-chart-symbol-v1";
  var SYMBOL_RE = /^[A-Z0-9_.-]{1,24}:[A-Z0-9_!.-]{1,32}$/;
  var CRYPTO_BASES = ["BTC", "ETH", "SOL", "XRP", "DOGE", "PEPE", "ADA", "AVAX", "LINK", "SUI", "SHIB", "BNB",
    "LTC", "DOT", "TRX", "TON", "MATIC", "POL", "UNI", "ATOM", "NEAR", "APT", "ARB", "OP", "HBAR", "XLM", "BCH", "ETC", "FIL", "ICP"];
  var CRYPTO_PRESETS = ["BTC", "ETH", "SOL", "XRP", "DOGE"];
  var CRYPTO_EXCHANGES = ["BINANCE", "COINBASE", "CRYPTO", "KUCOIN", "BYBIT", "BITSTAMP", "KRAKEN", "OKX", "BITFINEX",
    "GEMINI", "MEXC", "GATEIO", "BITGET", "CRYPTOCAP", "BINANCEUS", "HUOBI", "HTX", "UPBIT", "BITMEX", "DERIBIT"];
  var CRYPTO_SLUGS = { BTC: "bitcoin", ETH: "ethereum", SOL: "solana", XRP: "xrp", DOGE: "dogecoin", PEPE: "pepe", ADA: "cardano",
    AVAX: "avalanche", LINK: "chainlink", SUI: "sui", SHIB: "shiba-inu", BNB: "bnb", LTC: "litecoin", DOT: "polkadot", TRX: "tron",
    TON: "toncoin", MATIC: "polygon", POL: "polygon-ecosystem-token", UNI: "uniswap", ATOM: "cosmos", NEAR: "near-protocol" };

  // Mirrors desktop/src/quotes.cjs: plain crypto tickers become real TradingView pairs.
  function normalizeSymbol(raw) {
    if (typeof raw !== "string") return null;
    var s = raw.trim().toUpperCase().replace(/\s+/g, "");
    if (!s || s.length > 60) return null;
    if (s.indexOf(":") >= 0) return SYMBOL_RE.test(s) ? s : null;
    s = s.replace(/^[$#]/, "").replace(/[\/-]/g, "");
    if (!/^[A-Z0-9]{2,20}$/.test(s)) return null;
    if (CRYPTO_BASES.indexOf(s) >= 0) return "BINANCE:" + s + "USDT";
    var m = /^([A-Z0-9]+?)(USDT|USDC)$/.exec(s);
    if (m && CRYPTO_BASES.indexOf(m[1]) >= 0) return "BINANCE:" + s;
    m = /^([A-Z0-9]+?)USD$/.exec(s);
    if (m && CRYPTO_BASES.indexOf(m[1]) >= 0) return "CRYPTO:" + s;
    return null;
  }
  /* ---------- Plain ticker auto-resolve (Edit Watchlist) ----------
     Mirrors desktop/src/symbols.cjs built-ins so common futures / crypto / FX / metals resolve
     instantly, even offline or without the desktop bridge. Stocks/ETFs resolve through the
     main-process Yahoo Finance search (tscTradePortal.symbolResolve / symbolSearch). */
  var BUILTIN_SYMBOLS = [
    ["MNQ", "CME_MINI:MNQ1!", "Micro E-mini Nasdaq-100 Futures", "CME Futures", "MNQ1!"],
    ["NQ", "CME_MINI:NQ1!", "E-mini Nasdaq-100 Futures", "CME Futures", "NQ1!"],
    ["MES", "CME_MINI:MES1!", "Micro E-mini S&P 500 Futures", "CME Futures", "MES1!"],
    ["ES", "CME_MINI:ES1!", "E-mini S&P 500 Futures", "CME Futures", "ES1!"],
    ["MYM", "CBOT_MINI:MYM1!", "Micro E-mini Dow Futures", "CME Futures", "MYM1!"],
    ["YM", "CBOT_MINI:YM1!", "E-mini Dow Futures", "CME Futures", "YM1!"],
    ["M2K", "CME_MINI:M2K1!", "Micro E-mini Russell 2000 Futures", "CME Futures", ""],
    ["RTY", "CME_MINI:RTY1!", "E-mini Russell 2000 Futures", "CME Futures", ""],
    ["MGC", "COMEX:MGC1!", "Micro Gold Futures", "CME Futures", ""],
    ["GC", "COMEX:GC1!", "Gold Futures", "CME Futures", ""],
    ["SIL", "COMEX:SIL1!", "Micro Silver Futures", "CME Futures", ""],
    ["SI", "COMEX:SI1!", "Silver Futures", "CME Futures", ""],
    ["MCL", "NYMEX:MCL1!", "Micro WTI Crude Oil Futures", "CME Futures", ""],
    ["CL", "NYMEX:CL1!", "Crude Oil Futures", "CME Futures", ""],
    ["NG", "NYMEX:NG1!", "Natural Gas Futures", "CME Futures", ""],
    ["HG", "COMEX:HG1!", "Copper Futures", "CME Futures", ""],
    ["NAS100", "VANTAGE:NAS100FT", "Nasdaq 100", "Index", "NAS100FT NDX USTEC US100"],
    ["SPX", "FOREXCOM:SPXUSD", "S&P 500", "Index", "SP500 SPX500 US500"],
    ["US30", "FOREXCOM:DJI", "Dow Jones 30", "Index", "DJI DOW"],
    ["GOLD", "OANDA:XAUUSD", "Gold Spot / US Dollar", "FX/Metals", "XAUUSD XAU"],
    ["SILVER", "OANDA:XAGUSD", "Silver Spot / US Dollar", "FX/Metals", "XAGUSD XAG"],
    ["DXY", "TVC:DXY", "US Dollar Index", "Index", "USDOLLAR"],
    ["EURUSD", "OANDA:EURUSD", "Euro / US Dollar", "FX/Metals", ""],
    ["GBPUSD", "OANDA:GBPUSD", "British Pound / US Dollar", "FX/Metals", ""],
    ["USDJPY", "OANDA:USDJPY", "US Dollar / Japanese Yen", "FX/Metals", ""],
    ["USDCAD", "OANDA:USDCAD", "US Dollar / Canadian Dollar", "FX/Metals", ""],
    ["AUDUSD", "OANDA:AUDUSD", "Australian Dollar / US Dollar", "FX/Metals", ""],
    ["NZDUSD", "OANDA:NZDUSD", "New Zealand Dollar / US Dollar", "FX/Metals", ""],
    ["USDCHF", "OANDA:USDCHF", "US Dollar / Swiss Franc", "FX/Metals", ""],
    ["EURJPY", "OANDA:EURJPY", "Euro / Japanese Yen", "FX/Metals", ""],
    ["GBPJPY", "OANDA:GBPJPY", "British Pound / Japanese Yen", "FX/Metals", ""]
  ];
  function plainKey(raw) {
    return String(raw || "").trim().toUpperCase().replace(/\s+/g, "").replace(/^[$#]/, "").replace(/\//g, "");
  }
  function builtinExact(raw) {
    var k = plainKey(raw);
    if (!k || k.indexOf(":") >= 0) return null;
    var m = /^([A-Z0-9]+)-(USD|USDT)$/.exec(k);
    if (m) k = m[1];
    for (var i = 0; i < BUILTIN_SYMBOLS.length; i++) {
      var b = BUILTIN_SYMBOLS[i];
      if (b[0] === k || (b[4] && b[4].split(" ").indexOf(k) >= 0)) return { symbol: b[1], label: b[0], name: b[2], badge: b[3] };
    }
    return null;
  }
  function builtinSearch(raw) {
    var q = String(raw || "").trim().toUpperCase();
    if (!q) return [];
    var compact = q.replace(/\s+/g, "");
    var scored = [];
    BUILTIN_SYMBOLS.forEach(function (b) {
      var keys = [b[0]].concat(b[4] ? b[4].split(" ") : []);
      var score = keys.indexOf(compact) >= 0 ? 3 : keys.some(function (k) { return k.indexOf(compact) === 0; }) ? 2 : (q.length >= 3 && b[2].toUpperCase().indexOf(q) >= 0 ? 1 : 0);
      if (score) scored.push({ score: score, item: { symbol: b[1], ticker: b[0], name: b[2], badge: b[3] } });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, 8).map(function (x) { return x.item; });
  }
  // Synchronous resolution: explicit EXCHANGE:SYMBOL, built-ins, plain crypto. Null if a lookup is needed.
  function resolveLocalSymbol(raw) {
    if (typeof raw !== "string") return null;
    var t = raw.trim();
    if (!t) return null;
    if (t.indexOf(":") >= 0) {
      var ex = t.toUpperCase().replace(/\s+/g, "");
      return SYMBOL_RE.test(ex) ? { symbol: ex, label: defaultLabel(ex) } : null;
    }
    var b = builtinExact(t);
    if (b) return { symbol: b.symbol, label: b.label };
    var n = normalizeSymbol(t);
    if (n) return { symbol: n, label: defaultLabel(n) };
    return null;
  }
  // Full async resolution (adds the main-process Yahoo lookup). Never throws.
  function resolveSymbolAsync(raw) {
    var local = resolveLocalSymbol(raw);
    if (local) return Promise.resolve(local);
    var t = String(raw || "").trim();
    if (!t) return Promise.resolve(null);
    var bridge = window.tscTradePortal;
    var plain = plainKey(t);
    var fallback = /^[A-Z][A-Z0-9.\-]{0,9}$/.test(plain) ? { symbol: plain, label: plain.slice(0, 14), unresolved: true } : null;
    if (!bridge || typeof bridge.symbolResolve !== "function") return Promise.resolve(fallback);
    return bridge.symbolResolve(t).then(function (res) {
      if (res && res.ok && typeof res.symbol === "string" && res.symbol) {
        return { symbol: res.symbol, label: String(res.label || defaultLabel(res.symbol)).slice(0, 14), unresolved: !!res.unresolved };
      }
      return null;
    }).catch(function () { return fallback; });
  }
  function searchSymbolsAsync(raw) {
    var t = String(raw || "").trim();
    if (!t || t.indexOf(":") >= 0) return Promise.resolve([]);
    var local = builtinSearch(t);
    var bridge = window.tscTradePortal;
    if (!bridge || typeof bridge.symbolSearch !== "function") {
      var n = normalizeSymbol(t);
      if (n && !local.some(function (x) { return x.symbol === n; })) local.push({ symbol: n, ticker: defaultLabel(n), name: defaultLabel(n), badge: "Crypto" });
      return Promise.resolve(local);
    }
    return bridge.symbolSearch(t).then(function (res) {
      var remote = (res && Array.isArray(res.results)) ? res.results : [];
      var out = [];
      local.concat(remote).forEach(function (x) {
        if (x && typeof x.symbol === "string" && !out.some(function (y) { return y.symbol === x.symbol; })) out.push(x);
      });
      return out.slice(0, 8);
    }).catch(function () { return local; });
  }
  // Stored watchlist symbols: full TradingView symbols, or a plain ticker saved while offline.
  function storedSymbol(raw) {
    var n = normalizeSymbol(raw);
    if (n) return n;
    if (typeof raw !== "string" || raw.indexOf(":") >= 0) return null;
    var b = builtinExact(raw);
    if (b) return b.symbol;
    var p = plainKey(raw);
    return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(p) ? p : null;
  }

  function isCryptoSymbol(sym) {
    return typeof sym === "string" && sym.indexOf(":") > 0 && CRYPTO_EXCHANGES.indexOf(sym.split(":")[0]) >= 0;
  }
  function cryptoBase(sym) {
    if (!isCryptoSymbol(sym)) return null;
    var t = sym.split(":")[1].replace(/[!].*$/, "");
    var m = /^([A-Z0-9]+?)(USDT|USDC|USD|BTC|ETH)$/.exec(t);
    return m ? m[1] : t;
  }
  function coinMarketCapUrl(sym) {
    var base = cryptoBase(sym);
    if (!base) return null;
    return CRYPTO_SLUGS[base] ? "https://coinmarketcap.com/currencies/" + CRYPTO_SLUGS[base] + "/" : "https://coinmarketcap.com/search/?q=" + encodeURIComponent(base);
  }
  function shortTicker(sym) { return String(sym || "").split(":").pop(); }
  function defaultLabel(sym) {
    var base = cryptoBase(sym);
    return base || shortTicker(sym);
  }
  function trimZeros(s) { return s.indexOf(".") >= 0 ? s.replace(/0+$/, "").replace(/\.$/, "") : s; }
  // Prices: 27,401.03 · 55.48 · 0.00000376 (sub-cent coins never collapse to 0.00)
  function fmtPrice(n) {
    if (typeof n !== "number" || !isFinite(n)) return "—";
    var a = Math.abs(n);
    if (a >= 1000) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (a >= 1 || a === 0) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: a >= 1 && a < 10 ? 4 : 2 }).replace(/(\.[0-9]{2,}?)0+$/, "$1");
    if (a >= 0.01) return trimZeros(n.toFixed(5));
    var digits = Math.min(12, Math.ceil(-Math.log(a) / Math.LN10) + 3);
    return trimZeros(n.toFixed(digits));
  }
  function fmtSigned(n) {
    if (typeof n !== "number" || !isFinite(n)) return "—";
    var s = fmtPrice(Math.abs(n));
    return (n > 0 ? "+" : n < 0 ? "−" : "") + s;
  }
  function fmtPct(n) {
    if (typeof n !== "number" || !isFinite(n)) return "—";
    return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
  }
  function fmtVolume(n) {
    if (typeof n !== "number" || !isFinite(n) || n <= 0) return "—";
    if (n >= 1e12) return trimZeros((n / 1e12).toFixed(2)) + "T";
    if (n >= 1e9) return trimZeros((n / 1e9).toFixed(2)) + "B";
    if (n >= 1e6) return trimZeros((n / 1e6).toFixed(2)) + "M";
    if (n >= 1e3) return trimZeros((n / 1e3).toFixed(1)) + "K";
    return trimZeros(n.toFixed(2));
  }
  function dirClass(n) { return typeof n === "number" && n > 0 ? " is-up" : typeof n === "number" && n < 0 ? " is-down" : ""; }

  /* ---------- Live quotes (via desktop main process) with offline fallback ---------- */
  var quoteCache = {};
  var quoteListeners = [];
  var quoteState = { ok: null, at: 0 };
  function onQuotes(fn) { quoteListeners.push(fn); }
  function requestQuotes(symbols) {
    var bridge = window.tscTradePortal;
    var list = [];
    symbols.forEach(function (s) { var n = storedSymbol(s); if (n && list.indexOf(n) < 0) list.push(n); });
    if (!list.length) return Promise.resolve(quoteCache);
    if (!bridge || typeof bridge.quotes !== "function") {
      quoteState.ok = false;
      quoteListeners.forEach(function (fn) { try { fn(); } catch (e) {} });
      return Promise.resolve(quoteCache);
    }
    return bridge.quotes(list).then(function (res) {
      var q = (res && res.quotes) || {};
      Object.keys(q).forEach(function (k) { if (q[k] && q[k].ok) quoteCache[k] = q[k]; });
      quoteState.ok = !!(res && res.ok);
      quoteState.at = Date.now();
      quoteListeners.forEach(function (fn) { try { fn(); } catch (e) {} });
      return quoteCache;
    }).catch(function () {
      quoteState.ok = false;
      quoteListeners.forEach(function (fn) { try { fn(); } catch (e) {} });
      return quoteCache;
    });
  }

  /* ---------- Watchlist column preferences ---------- */
  var WL_METRICS = [
    { id: "last", label: "Value (Last)", head: "Value" },
    { id: "change", label: "Change", head: "Change" },
    { id: "changePct", label: "Change %", head: "Chg %" },
    { id: "volume", label: "Volume", head: "Volume" }
  ];
  function normalizeColumns(saved) {
    var cols = { last: true, change: true, changePct: false, volume: false, display: "symbol" };
    if (saved && typeof saved === "object") {
      ["last", "change", "changePct", "volume"].forEach(function (k) { if (typeof saved[k] === "boolean") cols[k] = saved[k]; });
      if (saved.display === "name" || saved.display === "symbol") cols.display = saved.display;
    }
    if (!cols.last && !cols.change && !cols.changePct && !cols.volume) cols.last = true;
    return cols;
  }

  function cryptoPresetRow(onPick) {
    var row = el("div", "tp-crypto-presets");
    row.appendChild(el("span", "tp-crypto-presets-label", "Crypto"));
    CRYPTO_PRESETS.forEach(function (c) {
      var b = el("button", "tp-crypto-preset", c);
      b.type = "button";
      b.title = "Add " + normalizeSymbol(c);
      b.addEventListener("click", function () { onPick(c); });
      row.appendChild(b);
    });
    var cmc = el("a", "tp-crypto-cmc", "CoinMarketCap ↗");
    cmc.href = "https://coinmarketcap.com/";
    cmc.target = "_blank";
    cmc.rel = "noopener noreferrer";
    cmc.title = "Open CoinMarketCap";
    row.appendChild(cmc);
    return row;
  }

  /* ---------- Command-Center Dashboard (desktop-only on index.html) ---------- */
  function dashboard() {
    if (!document.body || document.body.getAttribute("data-page") !== "home") return;
    var dash = document.getElementById("dashboard");
    if (!dash || dash.querySelector(".tp-cc-dash")) return;

    var wrap = el("div", "tp-cc-dash");

    // 1. Greeting header
    var helloWrap = el("header", "tp-cc-hello");
    var h1 = el("h1", "tp-cc-title");
    var greetLead = el("span", "tp-cc-greet-lead", "");
    var greetName = el("span", "tp-cc-greet-name", "");
    h1.appendChild(greetLead);
    h1.appendChild(greetName);
    var sub = el("p", "tp-cc-sub", ptParts().dateLabel + " · Here's your market command center.");
    helloWrap.appendChild(h1);
    helloWrap.appendChild(sub);
    wrap.appendChild(helloWrap);

    function syncGreeting() {
      var p = ptParts();
      var sal = p.hour < 12 ? "Good morning, " : (p.hour < 17 ? "Good afternoon, " : "Good evening, ");
      var name = "Trader";
      var gEl = document.getElementById("hub-greeting");
      if (gEl && gEl.textContent) {
        var raw = gEl.textContent.trim();
        var m = raw.match(/,\s*([^.!]+)$/);
        if (m && m[1]) name = m[1].trim();
      }
      try {
        var prof = JSON.parse(localStorage.getItem("tsc-profile-v1") || "null");
        if (prof && prof.name) name = String(prof.name).trim();
      } catch (e) {}
      greetLead.textContent = sal;
      greetName.textContent = name;
    }
    syncGreeting();
    var origGreet = document.getElementById("hub-greeting");
    if (origGreet && window.MutationObserver) {
      new MutationObserver(syncGreeting).observe(origGreet, { childList: true, characterData: true, subtree: true });
    }
    document.addEventListener("tsc-auth", function () { setTimeout(syncGreeting, 150); });

    // 2. Top Ticker Strip (native live quote cards, customizable symbols)
    function loadTickers() {
      var saved = readJSON(TICKERS_KEY);
      if (Array.isArray(saved) && saved.length) {
        var clean = [];
        saved.forEach(function (x) {
          var s = normalizeSymbol(x && typeof x === "object" ? x.s : x);
          if (s && !clean.some(function (c) { return c.s === s; })) clean.push({ s: s, d: (x && x.d) || defaultLabel(s) });
        });
        if (clean.length) return clean.slice(0, 8);
      }
      return TICKER_STRIP.map(function (t) { return { s: t.symbol, d: t.label }; });
    }
    var tickerList = loadTickers();
    var tickers = el("section", "tp-cc-tickers");
    tickers.setAttribute("aria-label", "Live futures quotes");
    function renderTickers() {
      tickers.textContent = "";
      tickers.style.gridTemplateColumns = "repeat(" + tickerList.length + ",minmax(0,1fr)) 34px";
      tickerList.forEach(function (tk) {
        var card = el("button", "tp-cc-card tp-cc-tick tp-cc-tick-native");
        card.type = "button";
        card.title = "Chart " + tk.s;
        card.setAttribute("data-sym", tk.s);
        var top = el("div", "tp-cc-tick-top");
        top.appendChild(el("span", "tp-cc-tick-label", tk.d));
        top.appendChild(el("span", "tp-cc-tick-sym", tk.s));
        var q = quoteCache[tk.s];
        var price = el("div", "tp-cc-tick-price", q ? fmtPrice(q.last) : "—");
        var chg = el("div", "tp-cc-tick-chg" + (q ? dirClass(q.change) : ""), q ? fmtSigned(q.change) + "  (" + fmtPct(q.changePct) + ")" : "Loading…");
        card.appendChild(top);
        card.appendChild(price);
        card.appendChild(chg);
        card.addEventListener("click", function () { setChartSymbol(tk.s); });
        tickers.appendChild(card);
      });
      var editTick = el("button", "tp-cc-tick-edit", "⚙");
      editTick.type = "button";
      editTick.title = "Customize ticker strip symbols";
      editTick.setAttribute("aria-label", "Customize ticker strip symbols");
      editTick.addEventListener("click", openTickerEditor);
      tickers.appendChild(editTick);
    }
    function openTickerEditor() {
      openDarkModal("Customize Ticker Strip", function (body, close) {
        var form = el("form", "tp-modal-form");
        var l1 = el("label", "tp-modal-field");
        l1.appendChild(el("span", "", "TradingView symbol (EXCHANGE:SYMBOL) or crypto ticker"));
        var symIn = el("input", "tp-modal-input");
        symIn.placeholder = "e.g. CME_MINI:NQ1!, NASDAQ:NVDA or BTC";
        l1.appendChild(symIn);
        var l2 = el("label", "tp-modal-field");
        l2.appendChild(el("span", "", "Label (optional)"));
        var lblIn = el("input", "tp-modal-input");
        lblIn.placeholder = "e.g. NQ Futures";
        l2.appendChild(lblIn);
        var err = el("p", "tp-modal-err", "");
        var actions = el("div", "tp-modal-actions");
        var addB = el("button", "tp-modal-btn is-primary", "Add symbol");
        addB.type = "submit";
        var resetB = el("button", "tp-modal-btn", "Reset defaults");
        resetB.type = "button";
        actions.appendChild(addB);
        actions.appendChild(resetB);
        form.appendChild(l1); form.appendChild(l2);
        form.appendChild(cryptoPresetRow(function (sym) { symIn.value = sym; addTicker(); }));
        form.appendChild(err); form.appendChild(actions);
        var listBox = el("div", "tp-modal-list");
        function save() { writeJSON(TICKERS_KEY, tickerList); renderTickers(); refreshQuotes(); }
        function drawList() {
          listBox.textContent = "";
          tickerList.forEach(function (it, idx) {
            var row = el("div", "tp-modal-row");
            row.appendChild(el("span", "", it.d + " (" + it.s + ")"));
            var rm = el("button", "tp-modal-del", "Remove");
            rm.type = "button";
            rm.disabled = tickerList.length <= 1;
            rm.addEventListener("click", function () {
              if (tickerList.length <= 1) return;
              tickerList.splice(idx, 1);
              save(); drawList();
            });
            row.appendChild(rm);
            listBox.appendChild(row);
          });
        }
        function addTicker() {
          var s = normalizeSymbol(symIn.value);
          if (!s) { err.textContent = "Use EXCHANGE:SYMBOL (e.g. CME_MINI:NQ1!) or a crypto ticker like BTC."; return; }
          if (tickerList.length >= 8) { err.textContent = "The ticker strip holds up to 8 symbols."; return; }
          if (!tickerList.some(function (x) { return x.s === s; })) {
            tickerList.push({ s: s, d: (lblIn.value.trim() || defaultLabel(s)).slice(0, 22) });
            save(); drawList();
          }
          symIn.value = ""; lblIn.value = ""; err.textContent = "";
        }
        form.addEventListener("submit", function (e) { e.preventDefault(); addTicker(); });
        resetB.addEventListener("click", function () {
          tickerList = TICKER_STRIP.map(function (t) { return { s: t.symbol, d: t.label }; });
          try { localStorage.removeItem(TICKERS_KEY); } catch (e) {}
          renderTickers(); refreshQuotes();
          close();
        });
        body.appendChild(form);
        body.appendChild(el("h4", "tp-modal-subhead", "Current ticker symbols"));
        drawList();
        body.appendChild(listBox);
        symIn.focus();
      });
    }
    wrap.appendChild(tickers);

    // 3. Main 2-column grid (68% left / 32% right)
    var grid = el("div", "tp-cc-grid");
    var leftCol = el("div", "tp-cc-left");
    var rightCol = el("div", "tp-cc-right");

    // 3a. Trading Platforms Quick-Launch Bar
    var platBar = el("section", "tp-cc-card tp-cc-platforms");
    platBar.setAttribute("aria-label", "Trading platforms");
    function loadCustomPlatforms() {
      var arr = readJSON(PLATFORMS_KEY);
      return Array.isArray(arr) ? arr.filter(function (x) { return x && x.name && safeHttps(x.url); }) : [];
    }
    function renderPlatforms() {
      platBar.textContent = "";
      platBar.appendChild(el("span", "tp-cc-plat-label", "Trading platforms"));
      var all = DEFAULT_PLATFORMS.concat(loadCustomPlatforms().map(function (c, idx) {
        return { id: customPlatformKey(c, idx), name: c.name, badge: String(c.name).slice(0, 2).toUpperCase(), cls: "pl-custom", url: c.url, custom: true };
      }));
      all.forEach(function (pl) {
        var btn = el("button", "tp-cc-plat" + (pl.active ? " is-active" : ""));
        btn.type = "button";
        var ico = el("i", pl.cls, pl.badge);
        btn.appendChild(ico);
        btn.appendChild(el("span", "", pl.name));
        btn.addEventListener("click", function () {
          if (pl.action === "topstepx") openTopstepX(btn);
          else if (pl.id === "tradingview" && !pl.custom) openPlatformTab({ platformKey: "tradingview", name: "TradingView", url: tvChartUrl(activeSymbol, activeInterval) });
          else openPlatformTab({ platformKey: pl.id, name: pl.name, url: pl.url });
        });
        platBar.appendChild(btn);
      });
      var addBtn = el("button", "tp-cc-plat tp-cc-add", "+ Add");
      addBtn.type = "button";
      addBtn.addEventListener("click", function () {
        openDarkModal("Add trading platform", function (body, close) {
          var form = el("form", "tp-modal-form");
          var l1 = el("label", "tp-modal-field");
          l1.appendChild(el("span", "", "Platform name"));
          var nameIn = el("input", "tp-modal-input");
          nameIn.placeholder = "e.g. Apex, Quantower, Sierra Chart";
          nameIn.required = true;
          l1.appendChild(nameIn);
          var l2 = el("label", "tp-modal-field");
          l2.appendChild(el("span", "", "Launch URL (https://)"));
          var urlIn = el("input", "tp-modal-input");
          urlIn.type = "url";
          urlIn.placeholder = "https://...";
          urlIn.required = true;
          l2.appendChild(urlIn);
          var err = el("p", "tp-modal-err", "");
          var actions = el("div", "tp-modal-actions");
          var saveBtn = el("button", "tp-modal-btn is-primary", "Save shortcut");
          saveBtn.type = "submit";
          actions.appendChild(saveBtn);
          form.appendChild(l1); form.appendChild(l2); form.appendChild(err); form.appendChild(actions);
          form.addEventListener("submit", function (e) {
            e.preventDefault();
            var nm = nameIn.value.trim().slice(0, 24);
            var safe = safeHttps(urlIn.value);
            if (!nm || !safe) { err.textContent = "Enter a name and a valid https:// URL."; return; }
            var list = loadCustomPlatforms();
            var taken = DEFAULT_PLATFORMS.map(function (p) { return p.id; }).concat(list.map(function (c, i) { return customPlatformKey(c, i); }));
            var host = "";
            try { host = new URL(safe).hostname.toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); } catch (e2) {}
            var base = host || "custom";
            if (DEFAULT_PLATFORMS.some(function (p) { return p.id === base; }) || base === "topstep") base += "-site";
            var key = base, n = 2;
            while (taken.indexOf(key) !== -1) { key = base.slice(0, 36) + "-" + n; n++; }
            list.push({ name: nm, url: safe, key: key });
            writeJSON(PLATFORMS_KEY, list);
            renderPlatforms();
            close();
          });
          body.appendChild(form);
          var existingCustom = loadCustomPlatforms();
          if (existingCustom.length) {
            body.appendChild(el("h4", "tp-modal-subhead", "Saved shortcuts"));
            var ul = el("div", "tp-modal-list");
            existingCustom.forEach(function (item, i) {
              var row = el("div", "tp-modal-row");
              row.appendChild(el("span", "", item.name));
              var del = el("button", "tp-modal-del", "Remove");
              del.type = "button";
              del.addEventListener("click", function () {
                var list = loadCustomPlatforms();
                list.splice(i, 1);
                writeJSON(PLATFORMS_KEY, list);
                renderPlatforms();
                close();
              });
              row.appendChild(del);
              ul.appendChild(row);
            });
            body.appendChild(ul);
          }
          nameIn.focus();
        });
      });
      platBar.appendChild(addBtn);
    }
    renderPlatforms();
    leftCol.appendChild(platBar);

    // 3b. Combined Chart + Watchlist Card
    function loadWatchlist() {
      var saved = readJSON(WATCHLIST_KEY);
      if (Array.isArray(saved) && saved.length) {
        var clean = saved.filter(function (x) { return x && typeof x.s === "string" && storedSymbol(x.s); }).map(function (x) {
          var s = storedSymbol(x.s);
          return { s: s, d: (x.d || defaultLabel(s)).trim() };
        });
        if (clean.length) return clean;
      }
      return DEFAULT_WATCHLIST.slice();
    }
    var watchlist = loadWatchlist();
    var wlCols = normalizeColumns(readJSON(WL_COLS_KEY));
    var savedChart = storedSymbol(readJSON(CHART_SYM_KEY));
    var activeSymbol = savedChart || watchlist[0].s;
    var activeInterval = "15";

    var chartCard = el("section", "tp-cc-card tp-cc-chartcard");
    var chartPane = el("div", "tp-cc-chartpane");
    var chartHead = el("div", "tp-cc-chart-head");
    var symLabel = el("div", "tp-cc-chart-sym");
    var symSwitch = el("div", "tp-cc-symswitch");
    var symBtn = el("button", "tp-cc-symbtn");
    symBtn.type = "button";
    symBtn.title = "Change chart symbol";
    symBtn.setAttribute("aria-haspopup", "true");
    var symCode = el("strong", "", activeSymbol);
    symBtn.appendChild(symCode);
    symBtn.appendChild(el("span", "tp-cc-symcaret", "▾"));
    var symPop = el("div", "tp-cc-sympop");
    symPop.hidden = true;
    symPop.setAttribute("role", "dialog");
    symPop.setAttribute("aria-label", "Change chart symbol");
    symSwitch.appendChild(symBtn);
    symSwitch.appendChild(symPop);
    symLabel.appendChild(symSwitch);
    var tfBar = el("div", "tp-cc-tf");
    var chartWrap = el("div", "tp-cc-chart-wrap");
    var chartFrame = document.createElement("iframe");
    chartFrame.className = "tp-tv-chart";
    chartFrame.title = "TradingView live chart";
    chartFrame.setAttribute("frameborder", "0");
    chartFrame.setAttribute("allowtransparency", "true");
    chartFrame.setAttribute("scrolling", "no");

    function setChartSymbol(sym, remember) {
      var s = storedSymbol(sym);
      if (!s) return false;
      activeSymbol = s;
      if (remember !== false) writeJSON(CHART_SYM_KEY, s);
      updateChart();
      return true;
    }

    function buildSymPop() {
      symPop.textContent = "";
      var form = el("form", "tp-cc-symform");
      var input = el("input", "tp-cc-syminput");
      input.type = "text";
      input.placeholder = "NASDAQ:TSLA, CME_MINI:NQ1!, BTC…";
      input.setAttribute("aria-label", "TradingView symbol or crypto ticker");
      input.spellcheck = false;
      var load = el("button", "tp-cc-symload", "Load");
      load.type = "submit";
      form.appendChild(input);
      form.appendChild(load);
      var err = el("p", "tp-cc-symerr", "");
      err.hidden = true;
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (setChartSymbol(input.value)) { closeSymPop(); }
        else { err.textContent = "Use EXCHANGE:SYMBOL (e.g. NASDAQ:TSLA) or a crypto ticker like BTC."; err.hidden = false; }
      });
      symPop.appendChild(form);
      symPop.appendChild(err);
      symPop.appendChild(el("div", "tp-cc-pophead", "Watchlist"));
      var quick = el("div", "tp-cc-symquick");
      watchlist.forEach(function (it) {
        var b = el("button", "tp-cc-wl-chip" + (it.s === activeSymbol ? " on" : ""), it.d);
        b.type = "button";
        b.title = it.s;
        b.addEventListener("click", function () { setChartSymbol(it.s); closeSymPop(); });
        quick.appendChild(b);
      });
      symPop.appendChild(quick);
      symPop.appendChild(el("div", "tp-cc-pophead", "Crypto"));
      var cq = el("div", "tp-cc-symquick");
      CRYPTO_PRESETS.forEach(function (c) {
        var s = normalizeSymbol(c);
        var b = el("button", "tp-cc-wl-chip" + (s === activeSymbol ? " on" : ""), c);
        b.type = "button";
        b.title = s;
        b.addEventListener("click", function () { setChartSymbol(s); closeSymPop(); });
        cq.appendChild(b);
      });
      var cmcUrl = coinMarketCapUrl(activeSymbol);
      if (cmcUrl) {
        var cmc = el("a", "tp-crypto-cmc", "CoinMarketCap ↗");
        cmc.href = cmcUrl;
        cmc.target = "_blank";
        cmc.rel = "noopener noreferrer";
        cq.appendChild(cmc);
      }
      symPop.appendChild(cq);
      return input;
    }
    function closeSymPop() { symPop.hidden = true; symBtn.setAttribute("aria-expanded", "false"); }
    symBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      closeColsMenu();
      if (!symPop.hidden) { closeSymPop(); return; }
      var input = buildSymPop();
      symPop.hidden = false;
      symBtn.setAttribute("aria-expanded", "true");
      input.focus();
    });
    symPop.addEventListener("click", function (e) { e.stopPropagation(); });

    function updateChart() {
      symCode.textContent = activeSymbol;
      if (chartFrame.getAttribute("src") !== tvAdvancedChartUrl(activeSymbol, activeInterval)) chartFrame.src = tvAdvancedChartUrl(activeSymbol, activeInterval);
      tfBar.querySelectorAll("button").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-iv") === activeInterval);
      });
      watchRows.querySelectorAll(".tp-wl-row").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-sym") === activeSymbol);
      });
      tickers.querySelectorAll(".tp-cc-tick-native").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-sym") === activeSymbol);
      });
    }

    TIMEFRAMES.forEach(function (tf) {
      var b = el("button", "tp-cc-tf-btn" + (tf.iv === activeInterval ? " on" : ""), tf.label);
      b.type = "button";
      b.setAttribute("data-iv", tf.iv);
      b.addEventListener("click", function () { activeInterval = tf.iv; updateChart(); });
      tfBar.appendChild(b);
    });

    chartHead.appendChild(symLabel);
    var headRight = el("div", "tp-cc-chart-right");
    headRight.appendChild(tfBar);
    chartHead.appendChild(headRight);
    chartWrap.appendChild(chartFrame);
    chartPane.appendChild(chartHead);
    chartPane.appendChild(chartWrap);

    // Watchlist right pane (native dark table: no iframe, no horizontal scroll)
    var watchPane = el("div", "tp-cc-watch");
    var watchHead = el("div", "tp-cc-watch-head");
    var watchTitle = el("span", "");
    watchTitle.appendChild(svg(ICON.list));
    watchTitle.appendChild(el("span", "", "Watchlist"));
    var watchTools = el("div", "tp-cc-watch-tools");
    var colsWrap = el("div", "tp-wl-colswrap");
    var colsBtn = el("button", "tp-cc-plus tp-wl-colsbtn", "⚙");
    colsBtn.type = "button";
    colsBtn.title = "Customize watchlist columns";
    colsBtn.setAttribute("aria-label", "Customize watchlist columns");
    colsBtn.setAttribute("aria-haspopup", "true");
    var colsMenu = el("div", "tp-wl-colsmenu");
    colsMenu.hidden = true;
    colsMenu.setAttribute("role", "menu");
    colsWrap.appendChild(colsBtn);
    colsWrap.appendChild(colsMenu);
    var editWlBtn = el("button", "tp-cc-plus", "+");
    editWlBtn.type = "button";
    editWlBtn.title = "Add or edit watchlist symbols";
    editWlBtn.setAttribute("aria-label", "Edit Watchlist");
    watchTools.appendChild(colsWrap);
    watchTools.appendChild(editWlBtn);
    watchHead.appendChild(watchTitle);
    watchHead.appendChild(watchTools);

    var watchTable = el("div", "tp-wl-table");
    watchTable.setAttribute("role", "table");
    var watchColsHead = el("div", "tp-wl-cols-head");
    var watchRows = el("div", "tp-wl-rows");
    watchTable.appendChild(watchColsHead);
    watchTable.appendChild(watchRows);
    var watchFoot = el("div", "tp-cc-watch-foot", "TradingView live quotes · click a row to chart");

    function closeColsMenu() { colsMenu.hidden = true; colsBtn.setAttribute("aria-expanded", "false"); }
    function saveCols() { writeJSON(WL_COLS_KEY, wlCols); renderWatchlist(); }

    function metricValue(id, q) {
      if (!q) return "—";
      if (id === "last") return fmtPrice(q.last);
      if (id === "change") return fmtSigned(q.change);
      if (id === "changePct") return fmtPct(q.changePct);
      return fmtVolume(q.volume);
    }
    function visibleMetrics() { return WL_METRICS.filter(function (m) { return wlCols[m.id]; }); }
    function gridTemplate() {
      var n = visibleMetrics().length;
      return "minmax(0,1.3fr) repeat(" + n + ",minmax(0,1fr))";
    }
    function rowName(item) {
      if (wlCols.display === "name") {
        var q = quoteCache[item.s];
        return (q && q.description) || item.d || shortTicker(item.s);
      }
      return item.d || shortTicker(item.s);
    }

    function buildColsMenu() {
      colsMenu.textContent = "";
      colsMenu.appendChild(el("div", "tp-cc-pophead", "Customize Columns"));
      WL_METRICS.forEach(function (m) {
        var lab = el("label", "tp-wl-opt");
        var cb = el("input", "");
        cb.type = "checkbox";
        cb.checked = !!wlCols[m.id];
        cb.addEventListener("change", function () {
          var next = Object.assign({}, wlCols);
          next[m.id] = cb.checked;
          if (!next.last && !next.change && !next.changePct && !next.volume) { cb.checked = true; return; }
          wlCols = next;
          saveCols();
        });
        lab.appendChild(cb);
        lab.appendChild(el("span", "tp-wl-box", ""));
        lab.appendChild(el("span", "", m.label));
        colsMenu.appendChild(lab);
      });
      colsMenu.appendChild(el("div", "tp-cc-pophead tp-wl-sep", "Symbol Display"));
      [["symbol", "Symbol"], ["name", "Name"]].forEach(function (opt) {
        var lab = el("label", "tp-wl-opt");
        var rb = el("input", "");
        rb.type = "radio";
        rb.name = "tp-wl-display";
        rb.checked = wlCols.display === opt[0];
        rb.addEventListener("change", function () { if (rb.checked) { wlCols.display = opt[0]; saveCols(); } });
        lab.appendChild(rb);
        lab.appendChild(el("span", "tp-wl-radio", ""));
        lab.appendChild(el("span", "", opt[1]));
        colsMenu.appendChild(lab);
      });
    }
    colsBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      closeSymPop();
      if (!colsMenu.hidden) { closeColsMenu(); return; }
      buildColsMenu();
      colsMenu.hidden = false;
      colsBtn.setAttribute("aria-expanded", "true");
    });
    colsMenu.addEventListener("click", function (e) { e.stopPropagation(); });
    document.addEventListener("click", function () { closeColsMenu(); closeSymPop(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeColsMenu(); closeSymPop(); } });

    function renderWatchlist() {
      var metrics = visibleMetrics();
      var tpl = gridTemplate();
      watchColsHead.textContent = "";
      watchColsHead.style.gridTemplateColumns = tpl;
      watchColsHead.appendChild(el("span", "tp-wl-h-name", wlCols.display === "name" ? "Name" : "Name"));
      metrics.forEach(function (m) { watchColsHead.appendChild(el("span", "tp-wl-h-num", m.head)); });
      watchRows.textContent = "";
      watchlist.forEach(function (item) {
        var q = quoteCache[item.s];
        var row = el("button", "tp-wl-row" + (item.s === activeSymbol ? " on" : ""));
        row.type = "button";
        row.style.gridTemplateColumns = tpl;
        row.title = "Chart " + item.s;
        row.setAttribute("data-sym", item.s);
        var name = el("span", "tp-wl-name", rowName(item));
        row.appendChild(name);
        metrics.forEach(function (m) {
          var cls = "tp-wl-num" + (m.id === "last" ? " tp-wl-last" : "");
          if ((m.id === "change" || m.id === "changePct") && q) cls += dirClass(q.change);
          if (m.id === "last" && q) cls += dirClass(q.change);
          row.appendChild(el("span", cls, metricValue(m.id, q)));
        });
        row.addEventListener("click", function () { setChartSymbol(item.s); });
        watchRows.appendChild(row);
      });
    }

    editWlBtn.addEventListener("click", function () {
      openDarkModal("Edit Watchlist", function (body, close) {
        var form = el("form", "tp-modal-form");
        var l1 = el("label", "tp-modal-field tp-sym-field");
        l1.appendChild(el("span", "", "Ticker or symbol"));
        var symIn = el("input", "tp-modal-input");
        symIn.placeholder = "e.g. TSLA, NVDA, MNQ, BTC, or Gold";
        symIn.setAttribute("autocomplete", "off");
        symIn.setAttribute("spellcheck", "false");
        symIn.setAttribute("role", "combobox");
        symIn.setAttribute("aria-autocomplete", "list");
        symIn.setAttribute("aria-expanded", "false");
        l1.appendChild(symIn);
        var drop = el("div", "tp-sym-drop");
        drop.id = "tp-sym-drop";
        drop.setAttribute("role", "listbox");
        drop.hidden = true;
        l1.appendChild(drop);
        symIn.setAttribute("aria-controls", drop.id);
        var l2 = el("label", "tp-modal-field");
        l2.appendChild(el("span", "", "Short label (optional)"));
        var lblIn = el("input", "tp-modal-input");
        lblIn.placeholder = "e.g. TSLA";
        l2.appendChild(lblIn);
        var err = el("p", "tp-modal-err", "");
        var actions = el("div", "tp-modal-actions");
        var addB = el("button", "tp-modal-btn is-primary", "Add symbol");
        addB.type = "submit";
        var resetB = el("button", "tp-modal-btn", "Reset defaults");
        resetB.type = "button";
        resetB.addEventListener("click", function () {
          watchlist = DEFAULT_WATCHLIST.slice();
          writeJSON(WATCHLIST_KEY, watchlist);
          if (!watchlist.some(function (x) { return x.s === activeSymbol; })) setChartSymbol(watchlist[0].s);
          renderWatchlist();
          updateChart();
          close();
        });
        actions.appendChild(addB);
        actions.appendChild(resetB);
        form.appendChild(l1); form.appendChild(l2);
        var listBox = el("div", "tp-modal-list");
        function drawList() {
          listBox.textContent = "";
          watchlist.forEach(function (it, idx) {
            var row = el("div", "tp-modal-row");
            var label = el("span", "tp-modal-rowlabel", it.d + " (" + (it.s.indexOf(":") >= 0 ? it.s : it.s + " · plain") + ")");
            row.appendChild(label);
            var right = el("span", "tp-modal-rowactions");
            var cmcUrl = coinMarketCapUrl(it.s);
            if (cmcUrl) {
              var cmc = el("a", "tp-crypto-cmc", "CMC ↗");
              cmc.href = cmcUrl;
              cmc.target = "_blank";
              cmc.rel = "noopener noreferrer";
              cmc.title = "View on CoinMarketCap";
              right.appendChild(cmc);
            }
            var rm = el("button", "tp-modal-del", "Remove");
            rm.type = "button";
            rm.disabled = watchlist.length <= 1;
            rm.addEventListener("click", function () {
              if (watchlist.length <= 1) return;
              watchlist.splice(idx, 1);
              writeJSON(WATCHLIST_KEY, watchlist);
              if (!watchlist.some(function (x) { return x.s === activeSymbol; })) setChartSymbol(watchlist[0].s);
              renderWatchlist();
              updateChart();
              drawList();
            });
            right.appendChild(rm);
            row.appendChild(right);
            listBox.appendChild(row);
          });
        }

        /* Live dark search dropdown */
        var results = [];
        var hi = -1;
        var seq = 0;
        var debounceTimer = null;
        function hideDrop() {
          drop.hidden = true;
          drop.textContent = "";
          results = [];
          hi = -1;
          symIn.setAttribute("aria-expanded", "false");
        }
        function paintHi() {
          Array.prototype.forEach.call(drop.children, function (c, i) { c.classList.toggle("is-active", i === hi); });
        }
        function drawDrop() {
          drop.textContent = "";
          if (!results.length) { hideDrop(); return; }
          results.forEach(function (r, i) {
            var opt = el("div", "tp-sym-opt" + (i === hi ? " is-active" : ""));
            opt.setAttribute("role", "option");
            opt.setAttribute("data-sym", r.symbol);
            var main = el("span", "tp-sym-opt-main");
            main.appendChild(el("span", "tp-sym-opt-ticker", r.ticker || defaultLabel(r.symbol)));
            main.appendChild(el("span", "tp-sym-opt-name", r.name || r.symbol));
            opt.appendChild(main);
            opt.appendChild(el("span", "tp-sym-badge", r.badge || ""));
            opt.addEventListener("mousedown", function (e) { e.preventDefault(); });
            opt.addEventListener("mouseenter", function () { hi = i; paintHi(); });
            opt.addEventListener("click", function () { pick(r); });
            drop.appendChild(opt);
          });
          drop.hidden = false;
          symIn.setAttribute("aria-expanded", "true");
        }
        function runSearch() {
          var q = symIn.value.trim();
          var mine = ++seq;
          if (!q || q.indexOf(":") >= 0) { hideDrop(); return; }
          searchSymbolsAsync(q).then(function (list) {
            if (mine !== seq || symIn.value.trim() !== q || !document.body.contains(drop)) return;
            results = list || [];
            hi = -1;
            drawDrop();
          });
        }
        symIn.addEventListener("input", function () {
          clearTimeout(debounceTimer);
          err.textContent = "";
          debounceTimer = setTimeout(runSearch, 200);
        });
        symIn.addEventListener("keydown", function (e) {
          if (drop.hidden || !results.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); hi = (hi + 1) % results.length; paintHi(); }
          else if (e.key === "ArrowUp") { e.preventDefault(); hi = (hi - 1 + results.length) % results.length; paintHi(); }
          else if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(results[hi]); }
          else if (e.key === "Escape") { e.stopPropagation(); hideDrop(); }
        });
        symIn.addEventListener("blur", function () { setTimeout(hideDrop, 120); });

        var busy = false;
        function commit(sym, label) {
          var d = (lblIn.value.trim() || label || defaultLabel(sym)).slice(0, 14);
          // Replace an earlier plain (offline) entry of the same ticker once it resolves.
          var plainIdx = sym.indexOf(":") >= 0 ? watchlist.findIndex(function (x) { return x.s.indexOf(":") < 0 && sym.split(":").pop().replace(/1!$/, "") === x.s; }) : -1;
          if (plainIdx >= 0) {
            var wasActive = watchlist[plainIdx].s === activeSymbol;
            watchlist[plainIdx] = { s: sym, d: d };
            writeJSON(WATCHLIST_KEY, watchlist);
            if (wasActive) setChartSymbol(sym);
          } else if (!watchlist.some(function (x) { return x.s === sym; })) {
            watchlist.push({ s: sym, d: d });
            writeJSON(WATCHLIST_KEY, watchlist);
          }
          renderWatchlist();
          refreshQuotes();
          drawList();
          symIn.value = ""; lblIn.value = ""; err.textContent = "";
          hideDrop();
          symIn.focus();
        }
        function pick(r) {
          clearTimeout(debounceTimer);
          seq++;
          commit(r.symbol, r.ticker || defaultLabel(r.symbol));
        }
        function addSymbol() {
          if (busy) return;
          var typed = symIn.value;
          if (!typed.trim()) { err.textContent = "Type a ticker or name, e.g. TSLA, MNQ, BTC, or Gold."; return; }
          busy = true;
          addB.disabled = true;
          clearTimeout(debounceTimer);
          seq++;
          resolveSymbolAsync(typed).then(function (res) {
            busy = false;
            addB.disabled = false;
            if (!res) {
              err.textContent = "Couldn't find \"" + typed.trim().slice(0, 20) + "\". Try the ticker (e.g. TSLA) or pick a search result.";
              return;
            }
            commit(res.symbol, res.label);
          });
        }
        form.addEventListener("submit", function (e) { e.preventDefault(); addSymbol(); });
        form.appendChild(cryptoPresetRow(function (sym) { symIn.value = sym; addSymbol(); }));
        form.appendChild(err); form.appendChild(actions);
        body.appendChild(form);
        body.appendChild(el("h4", "tp-modal-subhead", "Current symbols"));
        drawList();
        body.appendChild(listBox);
        symIn.focus();
      });
    });

    // Plain tickers saved while offline: resolve them once the lookup is reachable again.
    function upgradePlainWatchlist() {
      var plains = watchlist.filter(function (x) { return x.s.indexOf(":") < 0; });
      if (!plains.length || !window.tscTradePortal || typeof window.tscTradePortal.symbolResolve !== "function") return;
      Promise.all(plains.map(function (x) {
        return resolveSymbolAsync(x.s).then(function (res) {
          if (!res || res.unresolved || res.symbol.indexOf(":") < 0 || res.symbol === x.s) return;
          var idx = watchlist.indexOf(x);
          if (idx < 0) return;
          if (watchlist.some(function (y) { return y.s === res.symbol; })) { watchlist.splice(idx, 1); return; }
          var wasActive = activeSymbol === x.s;
          var keepLabel = x.d && x.d !== x.s ? x.d : res.label;
          watchlist[idx] = { s: res.symbol, d: keepLabel };
          if (wasActive) setChartSymbol(res.symbol);
        });
      })).then(function () {
        writeJSON(WATCHLIST_KEY, watchlist);
        renderWatchlist();
        refreshQuotes();
      });
    }

    watchPane.appendChild(watchHead);
    watchPane.appendChild(watchTable);
    watchPane.appendChild(watchFoot);

    chartCard.appendChild(chartPane);
    chartCard.appendChild(watchPane);
    leftCol.appendChild(chartCard);

    function refreshQuotes() {
      var syms = watchlist.map(function (x) { return x.s; }).concat(tickerList.map(function (x) { return x.s; }));
      return requestQuotes(syms);
    }
    onQuotes(function () {
      renderWatchlist();
      renderTickers();
      watchFoot.textContent = quoteState.ok === false
        ? (Object.keys(quoteCache).length ? "Offline · showing last quotes · click a row to chart" : "Live quotes unavailable offline · click a row to chart")
        : "TradingView live quotes · click a row to chart";
    });

    renderTickers();
    renderWatchlist();
    updateChart();
    refreshQuotes();
    upgradePlainWatchlist();
    setInterval(function () { if (!document.hidden) refreshQuotes(); }, 20000);

    // 3c. Bottom Left Row: Market Sessions + Risk Calculator
    var bottomRow = el("div", "tp-cc-bottom");

    // Market Sessions card
    var sessCard = el("section", "tp-cc-card tp-cc-sessions");
    var sessHead = el("div", "tp-cc-card-head");
    var sessTitle = el("span", "tp-cc-h");
    sessTitle.appendChild(svg(ICON.globe));
    sessTitle.appendChild(el("span", "", "Market Sessions"));
    var tzSelect = el("select", "tp-cc-select");
    tzSelect.setAttribute("aria-label", "Session timezone");
    [
      { id: "America/Los_Angeles", label: "Timezone: PT (UTC-8)", offset: -8 },
      { id: "America/New_York", label: "Timezone: ET (UTC-5)", offset: -5 },
      { id: "UTC", label: "Timezone: UTC (UTC+0)", offset: 0 }
    ].forEach(function (tz) {
      var opt = el("option", "", tz.label);
      opt.value = tz.id;
      tzSelect.appendChild(opt);
    });
    var savedTz = readJSON(TZ_KEY);
    if (savedTz && ["America/Los_Angeles", "America/New_York", "UTC"].indexOf(savedTz) !== -1) tzSelect.value = savedTz;
    sessHead.appendChild(sessTitle);
    sessHead.appendChild(tzSelect);
    sessCard.appendChild(sessHead);

    var sessBody = el("div", "tp-cc-sess");
    sessCard.appendChild(sessBody);

    function fmtHrLabel(h) {
      var hr = ((Math.floor(h) % 24) + 24) % 24;
      var m = Math.round((h - Math.floor(h)) * 60);
      var ap = hr >= 12 ? "PM" : "AM";
      var h12 = hr % 12 || 12;
      return m ? h12 + ":" + (m < 10 ? "0" : "") + m + " " + ap : h12 + " " + ap;
    }

    function tzOffsetHours(tzId) {
      try {
        var now = new Date();
        var utcStr = now.toLocaleString("en-US", { timeZone: "UTC" });
        var tzStr = now.toLocaleString("en-US", { timeZone: tzId });
        return Math.round((new Date(tzStr).getTime() - new Date(utcStr).getTime()) / 1800000) / 2;
      } catch (e) {
        return tzId === "America/Los_Angeles" ? -8 : (tzId === "America/New_York" ? -5 : 0);
      }
    }

    function renderSessions() {
      var tzId = tzSelect.value;
      var off = tzOffsetHours(tzId);
      sessBody.textContent = "";

      // Hour ruler: 12 AM, 6 AM, 12 PM, 6 PM, 12 AM
      var hrsRow = el("div", "tp-cc-sess-hours");
      hrsRow.appendChild(el("span", "", ""));
      var hrsTrack = el("div", "tp-cc-hours");
      [["12 AM", 0], ["6 AM", 25], ["12 PM", 50], ["6 PM", 75], ["12 AM", 100]].forEach(function (tick) {
        var sp = el("span", "", tick[0]);
        sp.style.left = tick[1] + "%";
        hrsTrack.appendChild(sp);
      });
      hrsRow.appendChild(hrsTrack);
      sessBody.appendChild(hrsRow);

      // Base UTC session windows: Asia 00:00-09:00 UTC, London 08:00-16:30 UTC, New York 13:30-20:00 UTC
      var defs = [
        { name: "Asia", cls: "bar-asia", sUtc: 23, eUtc: 8 },
        { name: "London", cls: "bar-london", sUtc: 8, eUtc: 16.5 },
        { name: "New York", cls: "bar-ny", sUtc: 14.5, eUtc: 21 }
      ];

      // Compute current time percentage in selected timezone
      var now = new Date();
      var nowH = 0, nowLabel = "";
      try {
        var parts = {};
        new Intl.DateTimeFormat("en-US", { timeZone: tzId, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now).forEach(function (p) { parts[p.type] = p.value; });
        var hh = Number(parts.hour); if (hh === 24) hh = 0;
        nowH = hh + (Number(parts.minute) || 0) / 60;
        nowLabel = new Intl.DateTimeFormat("en-US", { timeZone: tzId, hour: "numeric", minute: "2-digit", hour12: true }).format(now);
      } catch (e) {
        nowH = now.getHours() + now.getMinutes() / 60;
        nowLabel = fmtHrLabel(nowH);
      }
      var nowPct = Math.max(0, Math.min(100, (nowH / 24) * 100));

      defs.forEach(function (def, idx) {
        var row = el("div", "tp-cc-sess-row");
        row.appendChild(el("span", "", def.name));
        var track = el("div", "tp-cc-track");
        var s = ((def.sUtc + off) % 24 + 24) % 24;
        var e = ((def.eUtc + off) % 24 + 24) % 24;
        if (e === 0) e = 24;
        var segs = s < e ? [[s, e]] : [[0, e], [s, 24]];
        segs.forEach(function (seg) {
          var bar = el("em", "tp-cc-bar " + def.cls, fmtHrLabel(seg[0]) + " – " + fmtHrLabel(seg[1]));
          bar.style.left = (seg[0] / 24 * 100).toFixed(2) + "%";
          bar.style.width = ((seg[1] - seg[0]) / 24 * 100).toFixed(2) + "%";
          track.appendChild(bar);
        });
        // Add live vertical cyan marker line spanning each track
        var nowLine = el("span", "tp-cc-now");
        nowLine.style.left = nowPct.toFixed(2) + "%";
        if (idx === 0) nowLine.appendChild(el("b", "", ""));
        if (idx === defs.length - 1) nowLine.appendChild(el("em", "", nowLabel));
        track.appendChild(nowLine);
        row.appendChild(track);
        sessBody.appendChild(row);
      });
    }
    tzSelect.addEventListener("change", function () { writeJSON(TZ_KEY, tzSelect.value); renderSessions(); });
    renderSessions();
    setInterval(renderSessions, 30000);

    // Risk Calculator card
    var riskCard = el("section", "tp-cc-card tp-cc-risk");
    var riskHead = el("div", "tp-cc-card-head");
    var riskTitle = el("span", "tp-cc-h");
    riskTitle.appendChild(svg(ICON.calc));
    riskTitle.appendChild(el("span", "", "Risk Calculator"));
    var journalLink = el("a", "tp-cc-link", "Open Journal ›");
    journalLink.href = siteHref("journal/");
    riskHead.appendChild(riskTitle);
    riskHead.appendChild(journalLink);
    riskCard.appendChild(riskHead);

    var savedRisk = Object.assign({ balance: 50000, riskPct: 1, stop: 20, contract: "MNQ" }, readJSON(RISK_KEY) || {});
    var riskGrid = el("div", "tp-cc-risk-grid");

    function mkField(labelTxt, inputEl) {
      var l = el("label", "");
      l.appendChild(el("span", "", labelTxt));
      l.appendChild(inputEl);
      return l;
    }
    var balIn = el("input", "tp-cc-input");
    balIn.type = "number"; balIn.min = "0"; balIn.step = "500"; balIn.value = String(savedRisk.balance);
    balIn.setAttribute("aria-label", "Account Balance");

    var pctIn = el("input", "tp-cc-input");
    pctIn.type = "number"; pctIn.min = "0.1"; pctIn.max = "100"; pctIn.step = "0.25"; pctIn.value = String(savedRisk.riskPct);
    pctIn.setAttribute("aria-label", "Risk Per Trade percent");

    var riskAmtOut = el("div", "tp-cc-input tp-cc-readonly", "$500.00");

    var stopIn = el("input", "tp-cc-input");
    stopIn.type = "number"; stopIn.min = "0.25"; stopIn.step = "0.25"; stopIn.value = String(savedRisk.stop);
    stopIn.setAttribute("aria-label", "Stop Distance in points");

    var contractSel = el("select", "tp-cc-input");
    contractSel.setAttribute("aria-label", "Contract Value");
    CONTRACTS.forEach(function (c) {
      var o = el("option", "", c.label);
      o.value = c.id;
      contractSel.appendChild(o);
    });
    contractSel.value = CONTRACTS.some(function (c) { return c.id === savedRisk.contract; }) ? savedRisk.contract : "MNQ";

    var contractsBox = el("div", "tp-cc-contracts");
    contractsBox.appendChild(el("span", "", "Contracts"));
    var contractsOut = el("b", "", "12");
    contractsBox.appendChild(contractsOut);

    riskGrid.appendChild(mkField("Account Balance ($)", balIn));
    riskGrid.appendChild(mkField("Risk Per Trade (%)", pctIn));
    riskGrid.appendChild(mkField("Risk Amount", riskAmtOut));
    riskGrid.appendChild(mkField("Stop Distance (pts)", stopIn));
    riskGrid.appendChild(mkField("Contract Value", contractSel));
    riskGrid.appendChild(contractsBox);
    riskCard.appendChild(riskGrid);

    function calcRisk() {
      var bal = Math.max(0, Number(balIn.value) || 0);
      var pct = Math.max(0, Number(pctIn.value) || 0);
      var stop = Math.max(0, Number(stopIn.value) || 0);
      var cObj = CONTRACTS.filter(function (c) { return c.id === contractSel.value; })[0] || CONTRACTS[0];
      var riskAmt = bal * (pct / 100);
      riskAmtOut.textContent = "$" + riskAmt.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      var perContract = stop * cObj.value;
      var qty = perContract > 0 ? Math.floor(riskAmt / perContract) : 0;
      contractsOut.textContent = String(qty);
      writeJSON(RISK_KEY, { balance: bal, riskPct: pct, stop: stop, contract: cObj.id });
    }
    [balIn, pctIn, stopIn, contractSel].forEach(function (ctrl) {
      ctrl.addEventListener("input", calcRisk);
      ctrl.addEventListener("change", calcRisk);
    });
    calcRisk();

    bottomRow.appendChild(sessCard);
    bottomRow.appendChild(riskCard);
    leftCol.appendChild(bottomRow);

    // 4. Right Column: Economic Calendar / Earnings + Market News
    var calCard = el("section", "tp-cc-card tp-cc-cal");
    var calHead = el("div", "tp-cc-card-head");
    var calTitle = el("span", "tp-cc-h");
    calTitle.appendChild(svg(ICON.cal));
    calTitle.appendChild(el("span", "", "Economic Calendar"));
    var allEventsLink = el("a", "tp-cc-link", "All Events ›");
    allEventsLink.href = siteHref("earnings/");
    calHead.appendChild(calTitle);
    calHead.appendChild(allEventsLink);
    calCard.appendChild(calHead);

    var seg = el("div", "tp-cc-seg");
    seg.setAttribute("role", "tablist");
    var tabDates = el("button", "tp-cc-seg-btn on", "Important Dates");
    tabDates.type = "button"; tabDates.setAttribute("role", "tab"); tabDates.setAttribute("aria-selected", "true");
    var tabEarn = el("button", "tp-cc-seg-btn", "Earnings");
    tabEarn.type = "button"; tabEarn.setAttribute("role", "tab"); tabEarn.setAttribute("aria-selected", "false");
    seg.appendChild(tabDates);
    seg.appendChild(tabEarn);
    calCard.appendChild(seg);

    var nextBanner = el("div", "tp-cc-next");
    var nextTag = el("span", "tp-cc-next-tag", "Next Event");
    var nextName = el("b", "", "");
    var nextIn = el("span", "tp-cc-next-in", "");
    nextBanner.appendChild(nextTag);
    nextBanner.appendChild(nextName);
    nextBanner.appendChild(nextIn);
    calCard.appendChild(nextBanner);

    var datesPane = el("div", "tp-cc-cal-pane");
    var earnPane = el("div", "tp-cc-cal-pane");
    earnPane.hidden = true;

    function renderMacroDates() {
      var list = upcomingMacroEvents(new Date());
      if (list.length) {
        nextName.textContent = list[0].name;
        nextIn.textContent = formatCountdown(list[0].ms);
      } else {
        nextName.textContent = "No scheduled events";
        nextIn.textContent = "";
      }
      datesPane.textContent = "";
      var hdr = el("div", "tp-cc-cal-row tp-cc-cal-hdr");
      hdr.appendChild(el("span", "", "Time (PT)"));
      hdr.appendChild(el("span", "", "Event"));
      hdr.appendChild(el("span", "", "Impact"));
      datesPane.appendChild(hdr);
      list.slice(0, 4).forEach(function (ev) {
        var r = el("div", "tp-cc-cal-row");
        r.appendChild(el("span", "tp-cc-cal-time", formatPtEventTime(ev.date)));
        var evBox = el("span", "tp-cc-cal-ev");
        evBox.appendChild(document.createTextNode(ev.name));
        evBox.appendChild(el("small", "", formatPtEventDate(ev.date)));
        r.appendChild(evBox);
        var imp = el("span", "tp-cc-imp " + (ev.impact === "High" ? "p-high" : "p-med"));
        imp.appendChild(el("i", "", ""));
        imp.appendChild(document.createTextNode(ev.impact));
        r.appendChild(imp);
        datesPane.appendChild(r);
      });
      datesPane.appendChild(earnStrip);
    }

    var earnStrip = el("div", "tp-cc-earn-strip");
    var earnStripHead = el("div", "tp-cc-earn-head");
    var earnStripTitle = el("span", "");
    earnStripTitle.appendChild(document.createTextNode("Upcoming Earnings "));
    earnStripTitle.appendChild(el("small", "", "· Est. EPS"));
    var earnLink = el("a", "tp-cc-link", "Earnings ›");
    earnLink.href = siteHref("earnings/");
    earnStripHead.appendChild(earnStripTitle);
    earnStripHead.appendChild(earnLink);
    var earnStripGrid = el("div", "tp-cc-earn-grid");
    earnStripGrid.appendChild(el("span", "tp-cc-muted", "Loading earnings…"));
    earnStrip.appendChild(earnStripHead);
    earnStrip.appendChild(earnStripGrid);

    renderMacroDates();
    setInterval(renderMacroDates, 60000);

    tabDates.addEventListener("click", function () {
      tabDates.classList.add("on"); tabDates.setAttribute("aria-selected", "true");
      tabEarn.classList.remove("on"); tabEarn.setAttribute("aria-selected", "false");
      datesPane.hidden = false; earnPane.hidden = true;
    });
    tabEarn.addEventListener("click", function () {
      tabEarn.classList.add("on"); tabEarn.setAttribute("aria-selected", "true");
      tabDates.classList.remove("on"); tabDates.setAttribute("aria-selected", "false");
      earnPane.hidden = false; datesPane.hidden = true;
    });

    calCard.appendChild(datesPane);
    calCard.appendChild(earnPane);
    rightCol.appendChild(calCard);

    // Load live earnings from earnings/data/earnings.json
    fetch(siteHref("earnings/data/earnings.json"), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var todayIso = new Date().toISOString().slice(0, 10);
        var flat = [];
        if (data && Array.isArray(data.days)) {
          data.days.forEach(function (day) {
            if (!day || !Array.isArray(day.rows)) return;
            day.rows.forEach(function (row) {
              if (!row || !row.symbol) return;
              flat.push({ date: day.date, row: row });
            });
          });
        }
        var upcoming = flat.filter(function (x) { return x.date >= todayIso; });
        if (!upcoming.length) upcoming = flat;
        upcoming.sort(function (a, b) {
          if (a.date !== b.date) return a.date < b.date ? -1 : 1;
          if (!!b.row.major !== !!a.row.major) return b.row.major ? 1 : -1;
          return (Number(b.row.marketCap) || 0) - (Number(a.row.marketCap) || 0);
        });
        function shortDate(iso) {
          try {
            var d = new Date(iso + "T12:00:00Z");
            return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(d);
          } catch (e) { return iso; }
        }
        earnStripGrid.textContent = "";
        if (!upcoming.length) {
          earnStripGrid.appendChild(el("span", "tp-cc-muted", "No upcoming earnings."));
        } else {
          upcoming.slice(0, 4).forEach(function (item) {
            var r = item.row;
            var cell = el("div", "tp-cc-earn");
            cell.appendChild(el("b", "", r.symbol));
            cell.appendChild(el("span", "", shortDate(item.date)));
            var tm = String(r.timing || "TBD").toUpperCase();
            cell.appendChild(el("em", tm === "BMO" ? "t-bmo" : "t-amc", tm));
            var eps = r.epsForecast != null ? Number(r.epsForecast).toFixed(2) : "—";
            cell.appendChild(el("span", "tp-cc-earn-eps", eps));
            earnStripGrid.appendChild(cell);
          });
        }
        earnPane.textContent = "";
        if (!upcoming.length) {
          earnPane.appendChild(el("p", "tp-cc-muted", "No upcoming earnings scheduled."));
        } else {
          upcoming.slice(0, 8).forEach(function (item) {
            var r = item.row;
            var row = el("div", "tp-cc-earn-full");
            var left = el("div", "tp-cc-earn-l");
            left.appendChild(el("b", "", r.symbol));
            left.appendChild(el("small", "", (r.name || "").slice(0, 26)));
            var right = el("div", "tp-cc-earn-r");
            var tm = String(r.timing || "TBD").toUpperCase();
            right.appendChild(el("span", "tp-cc-earn-dt", shortDate(item.date)));
            right.appendChild(el("em", tm === "BMO" ? "t-bmo" : "t-amc", tm));
            var eps = r.epsForecast != null ? "EPS " + Number(r.epsForecast).toFixed(2) : "EPS —";
            right.appendChild(el("span", "tp-cc-earn-eps", eps));
            row.appendChild(left);
            row.appendChild(right);
            earnPane.appendChild(row);
          });
        }
      })
      .catch(function () {
        earnStripGrid.textContent = "";
        earnStripGrid.appendChild(el("span", "tp-cc-muted", "Earnings calendar unavailable offline."));
      });

    // Market News card (live from Supabase public.news_items)
    var newsCard = el("section", "tp-cc-card tp-cc-news");
    var newsHead = el("div", "tp-cc-card-head");
    var newsTitle = el("span", "tp-cc-h");
    newsTitle.appendChild(svg(ICON.news));
    newsTitle.appendChild(el("span", "", "Market News"));
    var allNewsLink = el("a", "tp-cc-link", "All News ›");
    allNewsLink.href = siteHref("news/");
    newsHead.appendChild(newsTitle);
    newsHead.appendChild(allNewsLink);
    newsCard.appendChild(newsHead);

    var newsList = el("div", "tp-cc-news-list");
    newsList.appendChild(el("p", "tp-cc-muted", "Loading latest headlines…"));
    newsCard.appendChild(newsList);
    rightCol.appendChild(newsCard);

    function loadNews() {
      var cfg = (window.TSC_SUPABASE && window.TSC_SUPABASE.SUPABASE_URL && window.TSC_SUPABASE.SUPABASE_ANON_KEY)
        ? { url: window.TSC_SUPABASE.SUPABASE_URL, anonKey: window.TSC_SUPABASE.SUPABASE_ANON_KEY }
        : SUPA_FALLBACK;
      var endpoint = String(cfg.url).replace(/\/+$/, "") +
        "/rest/v1/news_items?select=id,channel,title,url,source,published_at,posted_at&order=posted_at.desc,id.desc&limit=5";
      fetch(endpoint, {
        headers: {
          apikey: cfg.anonKey,
          Authorization: "Bearer " + cfg.anonKey,
          Accept: "application/json"
        }
      })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (rows) {
          newsList.textContent = "";
          if (!Array.isArray(rows) || !rows.length) {
            newsList.appendChild(el("p", "tp-cc-muted", "No recent market headlines yet."));
            return;
          }
          rows.slice(0, 5).forEach(function (item) {
            var row = el("div", "tp-cc-news-row");
            var ts = item.published_at || item.posted_at;
            var timeStr = "";
            if (ts) {
              var dt = new Date(ts);
              if (!isNaN(dt.getTime())) {
                try {
                  timeStr = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit", hour12: true }).format(dt);
                } catch (e) { timeStr = dt.toTimeString().slice(0, 5); }
              }
            }
            row.appendChild(el("span", "tp-cc-news-time", timeStr || "Now"));
            var body = el("div", "tp-cc-news-body");
            var href = safeHttps(item.url);
            if (href) {
              var a = el("a", "tp-cc-news-link", String(item.title || "").trim());
              a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
              body.appendChild(a);
            } else {
              body.appendChild(el("span", "tp-cc-news-link", String(item.title || "").trim()));
            }
            if (item.source) body.appendChild(el("span", "tp-cc-news-src", String(item.source).trim()));
            row.appendChild(body);
            newsList.appendChild(row);
          });
        })
        .catch(function () {
          newsList.textContent = "";
          newsList.appendChild(el("p", "tp-cc-muted", "Headlines unavailable offline."));
        });
    }
    loadNews();

    grid.appendChild(leftCol);
    grid.appendChild(rightCol);
    wrap.appendChild(grid);

    dash.insertBefore(wrap, dash.firstChild);
    dash.classList.add("tp-has-dash");
  }

  // Customizable dashboard layout (close / add / drag panels). Loads its own script + stylesheet.
  function dashboardLayout() {
    if (!document.body || document.body.getAttribute("data-page") !== "home") return;
    if (!document.querySelector("#dashboard .tp-cc-dash") || document.getElementById("tp-dashboard-layout-script")) return;
    var brand = document.querySelector("a.brand");
    var base;
    try { base = new URL((brand && brand.getAttribute("href")) || "./", location.href); } catch (e) { return; }
    if (/index\.html$/.test(base.pathname)) base.pathname = base.pathname.slice(0, -"index.html".length);
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL("assets/dashboard-layout.css?v=1", base).href;
    document.head.appendChild(link);
    var s = document.createElement("script");
    s.id = "tp-dashboard-layout-script";
    s.src = new URL("assets/dashboard-layout.js?v=1", base).href;
    document.head.appendChild(s);
  }

  /* ---------- Journal CSV import area ---------- */
  function journalImport() {
    if (!document.body || document.body.getAttribute("data-page") !== "journal") return;
    if (document.getElementById("jw-export-platform")) return;
    function add(after, cls) {
      if (!after || !after.parentNode || after.parentNode.querySelector(".tp-topstepx")) return;
      after.insertAdjacentElement("afterend", topstepButton(cls));
    }
    add(document.getElementById("import-csv"), "tp-ghost tp-journal-btn");
    add(document.getElementById("log-csv"), "tp-ghost tp-journal-btn");
    var note = document.querySelector("#csv-dialog .note");
    if (note && !document.getElementById("tp-csv-topstepx")) {
      var row = el("div", "tp-csv-row");
      row.id = "tp-csv-topstepx";
      row.appendChild(topstepButton("tp-ghost", "tp-csv-note"));
      var n = el("p", "tp-csv-note", "Opens TopstepX login so you can export your newest trades CSV.");
      n.id = "tp-csv-note";
      row.appendChild(n);
      note.insertAdjacentElement("afterend", row);
    }
  }

  /* ---------- In-app updater: top-bar Update button + Fortnite-style download bar ---------- */
  var UPD_ICON = {
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4-4m4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 19h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M19.8 4.5v4.2h-4.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function mb(bytes) { return (Math.max(0, Number(bytes) || 0) / 1048576).toFixed(1); }
  function updaterUI() {
    var api = window.tscDesktop && window.tscDesktop.updater;
    if (!api || !root.classList.contains("tsc-desktop")) return;
    var bar = document.querySelector(".topbar-inner");
    if (!bar || document.getElementById("tp-update-btn")) return;
    var btn = el("button", "tp-update-btn");
    btn.type = "button"; btn.id = "tp-update-btn";
    var icon = el("span", "tp-update-ico");
    var label = el("span", "tp-update-label", "Check updates");
    btn.appendChild(icon); btn.appendChild(label);
    var tools = bar.querySelector(".tp-topbar-tools");
    if (tools) tools.appendChild(btn); else bar.appendChild(btn);

    var dock = el("div", "tp-update-dock");
    dock.id = "tp-update-dock"; dock.hidden = true;
    dock.setAttribute("role", "status"); dock.setAttribute("aria-live", "polite");
    var head = el("div", "tp-update-head");
    var badge = el("span", "tp-update-badge", "");
    var stage = el("span", "tp-update-stage", "");
    var pct = el("span", "tp-update-pct", "");
    head.appendChild(badge); head.appendChild(stage); head.appendChild(pct);
    var track = el("div", "tp-update-track");
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-valuemin", "0"); track.setAttribute("aria-valuemax", "100");
    var fill = el("div", "tp-update-fill");
    track.appendChild(fill);
    var meta = el("div", "tp-update-meta");
    var sizes = el("span", "tp-update-sizes", "");
    var speed = el("span", "tp-update-speed", "");
    meta.appendChild(sizes); meta.appendChild(speed);
    var errText = el("span", "tp-update-error", "");
    var retry = el("button", "tp-update-retry", "Retry");
    retry.type = "button";
    var errRow = el("div", "tp-update-errrow");
    errRow.appendChild(errText); errRow.appendChild(retry);
    dock.appendChild(head); dock.appendChild(track); dock.appendChild(meta); dock.appendChild(errRow);
    var topbarEl = document.querySelector(".topbar") || bar;
    topbarEl.insertAdjacentElement("afterend", dock);

    var state = null;
    var flashTimer = null;
    function version(v) { return v ? "v" + v : ""; }
    function paint(next) {
      if (!next || typeof next !== "object") return;
      state = next;
      if (next.supported === false) { btn.hidden = true; dock.hidden = true; return; }
      btn.hidden = false;
      var st = next.status || "idle";
      var latest = version(next.latestVersion);
      var busy = st === "downloading" || st === "verifying" || st === "installing";
      var percent = Math.max(0, Math.min(100, Number(next.percent) || 0));
      btn.classList.toggle("is-available", st === "available");
      btn.classList.toggle("is-busy", busy || st === "checking");
      btn.disabled = busy;
      btn.setAttribute("aria-busy", busy || st === "checking" ? "true" : "false");
      icon.innerHTML = st === "available" || busy ? UPD_ICON.download : UPD_ICON.refresh;
      if (st === "available") label.textContent = "Update " + latest;
      else if (st === "checking") label.textContent = "Checking…";
      else if (st === "downloading") label.textContent = "Updating " + Math.floor(percent) + "%…";
      else if (st === "verifying") label.textContent = "Verifying…";
      else if (st === "installing") label.textContent = "Installing…";
      else if (st === "error") label.textContent = next.latestVersion ? "Retry update" : "Check updates";
      else label.textContent = "v" + next.currentVersion;
      btn.title = st === "available" ? "Download and install TradePortal " + latest + " now"
        : busy ? "Updating TradePortal" : "Check for TradePortal updates (running v" + next.currentVersion + ")";

      var showDock = busy || st === "error";
      dock.hidden = !showDock;
      dock.classList.toggle("is-error", st === "error");
      dock.classList.toggle("is-busy", busy);
      root.classList.toggle("tp-update-docked", showDock);
      if (!showDock) return;
      errRow.hidden = st !== "error";
      track.hidden = st === "error";
      meta.hidden = st === "error";
      if (st === "error") {
        badge.textContent = next.latestVersion ? "Update to " + latest + " failed" : "Update check failed";
        stage.textContent = ""; pct.textContent = "";
        errText.textContent = next.error || "Something went wrong while updating. Please retry.";
        return;
      }
      badge.textContent = "Updating TradePortal to " + latest;
      if (st === "downloading") {
        stage.textContent = "Downloading…";
        pct.textContent = Math.floor(percent) + "%";
        sizes.textContent = mb(next.downloadedBytes) + " MB / " + mb(next.totalBytes) + " MB";
        speed.textContent = next.bytesPerSecond > 0 ? (next.bytesPerSecond / 1048576).toFixed(1) + " MB/s" : "";
      } else if (st === "verifying") {
        stage.textContent = "Verifying integrity…"; pct.textContent = "100%";
        sizes.textContent = mb(next.totalBytes || next.downloadedBytes) + " MB / " + mb(next.totalBytes || next.downloadedBytes) + " MB";
        speed.textContent = "SHA-256 check";
      } else {
        stage.textContent = "Installing & restarting…"; pct.textContent = "100%";
        sizes.textContent = "TradePortal will close and reopen on " + latest + ".";
        speed.textContent = "";
      }
      var shown = st === "downloading" ? percent : 100;
      fill.style.width = shown + "%";
      track.setAttribute("aria-valuenow", String(Math.floor(shown)));
      dock.classList.toggle("is-indeterminate", st !== "downloading");
    }
    btn.addEventListener("click", function () {
      if (!state || btn.disabled) return;
      clearTimeout(flashTimer);
      if (state.status === "available" || (state.status === "error" && state.latestVersion)) {
        Promise.resolve(api.install()).then(paint, function () {});
      } else {
        Promise.resolve(api.check({ force: true })).then(function (s) {
          paint(s);
          if (s && s.status === "up-to-date") {
            label.textContent = "Up to date";
            flashTimer = setTimeout(function () { paint(state); }, 2500);
          }
        }, function () {});
      }
    });
    retry.addEventListener("click", function () {
      if (!state) return;
      var p = state.latestVersion ? api.install() : api.check({ force: true });
      Promise.resolve(p).then(paint, function () {});
    });
    if (typeof api.onStatus === "function") api.onStatus(paint);
    Promise.resolve(api.getState()).then(paint, function () {});
  }


  /* ---------- Multi-Panel Trading Workspace: sidebar "Trading platforms" + independent WebContentsViews ---------- */
  var tradeWorkspace = null;

  var WS_ICON = {
    sidebar: '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    single: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.6"/></svg>',
    two: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2" y="2.5" width="5.2" height="11" rx="1.2"/><rect x="8.8" y="2.5" width="5.2" height="11" rx="1.2"/></svg>',
    three: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2" y="2.5" width="5.6" height="11" rx="1.2"/><rect x="9.2" y="2.5" width="4.8" height="4.7" rx="1.1"/><rect x="9.2" y="8.8" width="4.8" height="4.7" rx="1.1"/></svg>',
    four: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="2" y="2.5" width="5.2" height="4.7" rx="1.1"/><rect x="8.8" y="2.5" width="5.2" height="4.7" rx="1.1"/><rect x="2" y="8.8" width="5.2" height="4.7" rx="1.1"/><rect x="8.8" y="8.8" width="5.2" height="4.7" rx="1.1"/></svg>',
    save: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2.5h8l2 2v9a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z"/><path d="M5 2.5v3.5h5V2.5M5 10h6"/></svg>',
    popout: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5 8 8"/><path d="M7 3.5H3.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V9"/></svg>',
    rocket: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2.5c2.2 0 4 .5 4 .5s.5 1.8.5 4c0 2.5-2.2 4.7-4.7 5.5L6 9.2C6.8 6.7 7 4.7 9.5 2.5Z"/><path d="M6 9.2 3.5 10l-.5 2.5L5.5 12l.8-2.5"/><circle cx="10.2" cy="5.8" r="1"/></svg>'
  };

  /* ---------- Desktop sidebar labels: "Live Trading" + "Earnings Calendar" ---------- */
  function sidebarLabels() {
    var menu = document.getElementById("site-menu");
    if (!menu) return;
    var trade = menu.querySelector(".tp-nav-trade");
    if (trade) {
      var ts = trade.querySelector("span:not(.nav-ico)");
      if (ts && ts.textContent !== "Live Trading") ts.textContent = "Live Trading";
    }
    var earn = menu.querySelector("a.menu-link[data-nav='earnings']");
    if (earn) {
      for (var i = 0; i < earn.childNodes.length; i++) {
        var n = earn.childNodes[i];
        if (n.nodeType === 3 && /^\s*Earnings\s*$/.test(n.nodeValue)) n.nodeValue = "Earnings Calendar";
      }
      var es = earn.querySelector("span:not(.nav-ico)");
      if (es && /^\s*Earnings\s*$/.test(es.textContent)) es.textContent = "Earnings Calendar";
      if (earn.getAttribute("title") === "Earnings") earn.setAttribute("title", "Earnings Calendar");
    }
  }

  function tradeNavItem() {
    if (!browserBridge()) return;
    var menu = document.getElementById("site-menu");
    if (!menu || menu.querySelector(".tp-nav-trade")) return;
    var anchor = menu.querySelector("a.menu-link[data-nav='earnings']")
      || menu.querySelector("a.menu-link[data-nav='home'], a.menu-link[data-nav='hub']");
    if (!anchor) return;
    var b = el("button", "menu-link tp-nav-trade");
    b.type = "button";
    b.setAttribute("data-nav", "trade");
    b.title = "Live Trading — multi-panel Trading Workspace";
    b.insertAdjacentHTML("afterbegin", WS_ICON.sidebar);
    b.appendChild(el("span", "", "Live Trading"));
    b.addEventListener("click", function () { if (tradeWorkspace) tradeWorkspace.enter(); });
    anchor.parentNode.insertBefore(b, anchor.nextSibling);
  }

  function platformBrowserUI() {
    var api = browserBridge();
    if (!api || document.getElementById("tp-browser-host")) return;

    var TRADE_OPEN_KEY = "tp-trade-open-v1";
    var MIN_PANE_W = 260;
    var MIN_PANE_H = 180;

    var host = el("section", "tp-pb-host tp-ws-host");
    host.id = "tp-browser-host";
    host.setAttribute("aria-label", "Trading Workspace");
    host.hidden = true;

    // 1. Workspace Header Bar (matching Photo 3)
    var header = el("div", "tp-ws-header");
    var heading = el("h2", "tp-ws-heading", "Trading Workspace");
    header.appendChild(heading);

    var layoutsWrap = el("div", "tp-ws-layouts");
    layoutsWrap.setAttribute("role", "group");
    layoutsWrap.setAttribute("aria-label", "Workspace layout");
    var layoutButtons = {};
    [
      { id: "single", label: "Single pane", icon: WS_ICON.single },
      { id: "two", label: "2 columns", icon: WS_ICON.two },
      { id: "three", label: "3 panes", icon: WS_ICON.three },
      { id: "four", label: "4 panes", icon: WS_ICON.four }
    ].forEach(function (item) {
      var b = el("button", "tp-ws-layout-btn");
      b.type = "button";
      b.setAttribute("data-layout", item.id);
      b.insertAdjacentHTML("afterbegin", item.icon);
      b.appendChild(el("span", "", item.label));
      b.addEventListener("click", function () {
        Promise.resolve(api.setLayout(item.id)).then(paint, function () {});
      });
      layoutsWrap.appendChild(b);
      layoutButtons[item.id] = b;
    });
    header.appendChild(layoutsWrap);

    var actions = el("div", "tp-ws-actions");
    var saveBtn = el("button", "tp-ws-act-btn");
    saveBtn.type = "button";
    saveBtn.insertAdjacentHTML("afterbegin", WS_ICON.save);
    saveBtn.appendChild(el("span", "", "Save layout"));

    var popoutBtn = el("button", "tp-ws-act-btn");
    popoutBtn.type = "button";
    popoutBtn.title = "Pop out focused panel into a separate window";
    popoutBtn.insertAdjacentHTML("afterbegin", WS_ICON.popout);
    popoutBtn.appendChild(el("span", "", "Pop out"));

    var addBtn = el("button", "tp-ws-act-btn is-primary", "+ Add platform");
    addBtn.type = "button";

    actions.appendChild(saveBtn);
    actions.appendChild(popoutBtn);
    actions.appendChild(addBtn);
    header.appendChild(actions);
    host.appendChild(header);

    // Journal export guide stays in trusted app chrome, outside the broker view.
    var exportGuide = el("section", "tp-ws-export-guide");
    exportGuide.id = "tp-ws-export-guide";
    exportGuide.hidden = true;
    var exportCopy = el("div", "tp-ws-export-copy");
    var exportLabel = el("strong", "", "");
    var exportSteps = el("span", "", "");
    exportCopy.appendChild(exportLabel);
    exportCopy.appendChild(exportSteps);
    var exportReturn = el("button", "tp-ws-act-btn is-primary", "Back to Journal");
    exportReturn.type = "button";
    exportGuide.appendChild(exportCopy);
    exportGuide.appendChild(exportReturn);
    // TopstepX only: keep manual CSV upload / download inbox reachable.
    var exportManual = el("button", "tp-ws-act-btn tp-ws-export-manual", "Import CSV instead");
    exportManual.type = "button";
    exportManual.hidden = true;
    exportGuide.appendChild(exportManual);
    host.appendChild(exportGuide);
    var exportGuideId = null;
    function setExportGuide(platform) {
      exportGuideId = platform ? platform.id : null;
      if (!platform) { helperInfo = null; helperTabId = null; }
      exportReturn.disabled = !!platform;
      exportManual.hidden = !(platform && platform.id === "topstepx");
      exportManual.disabled = !!platform;
      exportGuide.hidden = !platform;
      exportLabel.textContent = platform ? platform.tabName + " · Export trades" : "";
      exportSteps.textContent = platform ? platform.steps : "";
      paintHelper();
    }
    document.addEventListener("tsc-journal-export-guide", function (event) {
      var catalog = window.TscJournalExports;
      var platform = catalog && event.detail && catalog.get(event.detail.id);
      setExportGuide(platform && platform.url ? platform : null);
    });
    // Wait for the opening and maximizing IPC commands to finish before the
    // user can return. Refresh the renderer even if a native notification is late.
    document.addEventListener("tsc-journal-export-ready", function (event) {
      var id = event.detail && event.detail.id;
      if (!id || id !== exportGuideId) return;
      Promise.resolve(api.getState()).then(function (s) {
        if (exportGuideId !== id) return;
        paint(s);
        exportReturn.disabled = false;
        exportManual.disabled = false;
      }, function () {
        if (exportGuideId === id) { exportReturn.disabled = false; exportManual.disabled = false; }
      });
    });
    // TopstepX export helper banner controls + auto-import toast (trusted chrome, dark mode).
    var exportRetry = el("button", "tp-ws-act-btn tp-ws-export-retry", "Try again");
    exportRetry.type = "button";
    exportRetry.hidden = true;
    var exportDismiss = el("button", "tp-ws-act-btn tp-ws-export-dismiss", "Dismiss");
    exportDismiss.type = "button";
    exportDismiss.hidden = true;
    exportGuide.appendChild(exportRetry);
    exportGuide.appendChild(exportDismiss);
    var importToast = el("div", "tp-ws-import-toast");
    importToast.id = "tp-ws-import-toast";
    importToast.hidden = true;
    importToast.setAttribute("role", "status");
    var importToastText = el("span", "tp-ws-import-toast-text", "");
    var importToastView = el("button", "tp-ws-act-btn is-primary", "View Journal");
    importToastView.type = "button";
    var importToastClose = el("button", "tp-ws-act-btn", "Dismiss");
    importToastClose.type = "button";
    importToast.appendChild(importToastText);
    importToast.appendChild(importToastView);
    importToast.appendChild(importToastClose);
    host.appendChild(importToast);
    var helperInfo = null;
    var helperTabId = null;
    var downloadsApi = window.tscTradePortal && window.tscTradePortal.journalDownloads;
    function helperMessage(info) {
      var name = info.journalName || "your journal";
      if (info.state === "waiting-login") return "Sign in to TopstepX — we'll open the Trades Export dialog right after";
      if (info.state === "searching") return "Finding the Trades Export button on TopstepX…";
      if (info.state === "opened-export") return "Export dialog opened — pick your dates and click Export. Your CSV will auto-import into " + name + ".";
      if (info.state === "not-found") return "Couldn't find the Trades Export button — open the Trades tab at the bottom and click Export. We'll still auto-import the CSV.";
      return "";
    }
    function paintHelper() {
      var show = exportGuideId === "topstepx" && helperInfo && helperInfo.state !== "cancelled" && (!helperTabId || helperInfo.tabId === helperTabId);
      var msg = show ? helperMessage(helperInfo) : "";
      if (msg) {
        exportLabel.textContent = "TopstepX · Export trades";
        exportSteps.textContent = msg;
      } else if (exportGuideId) {
        var catalog = window.TscJournalExports;
        var platform = catalog && catalog.get(exportGuideId);
        exportSteps.textContent = platform ? platform.steps : "";
      }
      exportGuide.setAttribute("data-helper-state", show ? helperInfo.state : "");
      exportRetry.hidden = !(show && helperInfo.state === "not-found");
      exportDismiss.hidden = !(show && helperInfo.state === "not-found");
      scheduleBoundsSync(true);
    }
    if (downloadsApi && typeof downloadsApi.onExportHelperStatus === "function") {
      downloadsApi.onExportHelperStatus(function (info) {
        helperInfo = info;
        if (!helperTabId) helperTabId = info.tabId;
        paintHelper();
      });
    }
    exportRetry.addEventListener("click", function () {
      if (!downloadsApi || typeof downloadsApi.exportRetry !== "function" || !helperInfo) return;
      exportRetry.disabled = true;
      Promise.resolve(downloadsApi.exportRetry(helperInfo.tabId)).catch(function () {}).finally(function () { exportRetry.disabled = false; });
    });
    exportDismiss.addEventListener("click", function () {
      if (helperInfo) helperInfo = { tabId: helperInfo.tabId, state: "cancelled", journalName: helperInfo.journalName };
      paintHelper();
    });
    var importToastTimer = null;
    function hideImportToast() {
      importToast.hidden = true;
      if (importToastTimer) clearTimeout(importToastTimer);
      importToastTimer = null;
      scheduleBoundsSync(true);
    }
    document.addEventListener("tsc-journal-auto-imported", function (event) {
      var d = event.detail || {};
      if (!d.message) return;
      importToastText.textContent = "✓ " + String(d.message).slice(0, 200);
      importToast.hidden = false;
      if (importToastTimer) clearTimeout(importToastTimer);
      importToastTimer = setTimeout(hideImportToast, 15000);
      scheduleBoundsSync(true);
    });
    importToastClose.addEventListener("click", hideImportToast);
    importToastView.addEventListener("click", function () {
      hideImportToast();
      if (!exportGuideId) { Promise.resolve(leave()).catch(function () {}); return; }
      exportReturn.click();
    });

    function returnToJournal(trigger) {
      if (trigger.disabled || !exportGuideId) return;
      exportReturn.disabled = true;
      exportManual.disabled = true;
      Promise.resolve(leave()).then(function () {
        document.dispatchEvent(new CustomEvent("tsc-journal-export-return"));
      }, function () {
        exportSteps.textContent = "Couldn't return to the Journal. Please try again.";
      }).finally(function () { exportReturn.disabled = false; exportManual.disabled = false; });
    }
    exportReturn.addEventListener("click", function () { returnToJournal(exportReturn); });
    // Same return path as "Back to Journal": hide TopstepX, then the Journal opens
    // the import dialog (manual CSV + download inbox).
    exportManual.addEventListener("click", function () { returnToJournal(exportManual); });

    // 2. Inline Drawer (positioned ABOVE WebContentsViews so it is never covered!)
    var drawer = el("div", "tp-ws-drawer");
    drawer.hidden = true;
    host.appendChild(drawer);

    // 3. Multi-Panel Grid Container
    var grid = el("div", "tp-ws-grid");
    host.appendChild(grid);

    // 4. Bottom Quick Launch Dock Bar (matching Photo 3)
    var dock = el("div", "tp-ws-dock");
    host.appendChild(dock);

    // 5. Order Hotkeys bar (native keystrokes to the target panel — no API, no injection)
    var HOTKEYS_KEY = "tp-order-hotkeys-v1";
    var HOTKEYS_VISIBLE_KEY = "tp-order-hotkeys-visible-v1";
    var HOTKEY_ACTIONS = [
      { id: "buyBid", label: "Buy Bid", def: "Shift+Q", kind: "pill" },
      { id: "buyMarket", label: "Buy Market", def: "Shift+B", kind: "buy" },
      { id: "sellMarket", label: "Sell Market", def: "Shift+S", kind: "sell" },
      { id: "sellAsk", label: "Sell Ask", def: "Shift+A", kind: "pill" },
      { id: "flatten", label: "Flatten", def: "Shift+F", kind: "pill" },
      { id: "cancelAll", label: "Cancel All", def: "Shift+C", kind: "pill" }
    ];
    var HK_MODS = { shift: "Shift", ctrl: "Ctrl", control: "Ctrl", alt: "Alt", option: "Alt", meta: "Meta", cmd: "Meta", command: "Meta", super: "Meta", win: "Meta", cmdorctrl: null, commandorcontrol: null };
    var HK_NAMED = { escape: "Escape", esc: "Escape", space: "Space", spacebar: "Space", enter: "Enter", return: "Enter", tab: "Tab", backspace: "Backspace", delete: "Delete", del: "Delete", insert: "Insert", home: "Home", end: "End", pageup: "PageUp", pagedown: "PageDown", up: "Up", down: "Down", left: "Left", right: "Right", arrowup: "Up", arrowdown: "Down", arrowleft: "Left", arrowright: "Right", plus: "+", minus: "-", comma: ",", period: ".", slash: "/", semicolon: ";", quote: "'", bracketleft: "[", bracketright: "]", backslash: "\\", backquote: "`" };
    var HK_PUNCT = "-=,./;'[]\\`";

    // Mirrors the main-process parseAccelerator rules so bad combos are caught before sending.
    function normalizeHotkey(raw) {
      if (typeof raw !== "string") return null;
      var text = raw.trim();
      if (!text || text.length > 48) return null;
      var parts = [], buf = "";
      for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        if (ch === "+" && buf.trim() !== "") { parts.push(buf.trim()); buf = ""; }
        else buf += ch;
      }
      if (buf.trim() !== "") parts.push(buf.trim());
      else if (text.slice(-1) === "+" && text.length > 1 && text.charAt(text.length - 2) === "+") parts.push("+");
      if (!parts.length) return null;
      var keyToken = parts.pop();
      var mods = [];
      for (var j = 0; j < parts.length; j++) {
        var m = HK_MODS[parts[j].toLowerCase()];
        if (m === null) m = /Mac|iPhone|iPad/.test(navigator.platform || "") ? "Meta" : "Ctrl";
        if (!m || mods.indexOf(m) !== -1) return null;
        mods.push(m);
      }
      var order = ["Ctrl", "Alt", "Shift", "Meta"];
      mods.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
      var lower = keyToken.toLowerCase(), label = null;
      if (/^[a-z]$/.test(lower) || /^[0-9]$/.test(lower)) label = lower.toUpperCase();
      else if (/^f([1-9]|1[0-9]|2[0-4])$/.test(lower)) label = lower.toUpperCase();
      else if (HK_NAMED[lower]) label = HK_NAMED[lower];
      else if (keyToken === "+") label = "+";
      else if (keyToken.length === 1 && HK_PUNCT.indexOf(keyToken) !== -1) label = keyToken;
      if (!label) return null;
      return mods.concat([label]).join("+");
    }

    function hotkeyFromEvent(e) {
      var k = e.key;
      if (!k || k === "Shift" || k === "Control" || k === "Alt" || k === "Meta") return null;
      var label;
      if (k === " ") label = "Space";
      else if (k === "+") label = "+";
      else if (k.length === 1) label = k.toUpperCase();
      else label = HK_NAMED[k.toLowerCase()] || (/^F([1-9]|1[0-9]|2[0-4])$/.test(k) ? k : null);
      if (k === "ArrowUp") label = "Up"; else if (k === "ArrowDown") label = "Down";
      else if (k === "ArrowLeft") label = "Left"; else if (k === "ArrowRight") label = "Right";
      if (!label) return null;
      var mods = [];
      if (e.ctrlKey) mods.push("Ctrl");
      if (e.altKey) mods.push("Alt");
      if (e.shiftKey) mods.push("Shift");
      if (e.metaKey) mods.push("Meta");
      return normalizeHotkey(mods.concat([label]).join("+"));
    }

    function defaultHotkeys() {
      var out = {};
      HOTKEY_ACTIONS.forEach(function (a) { out[a.id] = a.def; });
      return out;
    }
    function loadHotkeys() {
      var out = defaultHotkeys();
      var saved = readJSON(HOTKEYS_KEY);
      if (saved && typeof saved === "object") {
        HOTKEY_ACTIONS.forEach(function (a) {
          var n = normalizeHotkey(saved[a.id]);
          if (n) out[a.id] = n;
        });
      }
      return out;
    }
    function saveHotkeys() { try { localStorage.setItem(HOTKEYS_KEY, JSON.stringify(hotkeys)); } catch (e) {} }

    var hotkeys = loadHotkeys();
    var hotkeysArmed = false; // always LOCKED on app start
    var hotkeysVisible = true;
    try { hotkeysVisible = localStorage.getItem(HOTKEYS_VISIBLE_KEY) !== "0"; } catch (e) {}
    var hotkeyTargetId = null;
    var hotkeyButtons = {};
    var hotkeyMsgTimer = 0;

    var hkBar = el("div", "tp-oh-bar");
    hkBar.setAttribute("role", "toolbar");
    hkBar.setAttribute("aria-label", "Order Hotkeys");
    host.insertBefore(hkBar, dock);

    var hkLeft = el("div", "tp-oh-left");
    var hkTitle = el("span", "tp-oh-title", "Order Hotkeys");
    var hkTargetWrap = el("label", "tp-oh-target");
    hkTargetWrap.appendChild(el("span", "tp-oh-target-lbl", "Target:"));
    var hkTarget = el("select", "tp-oh-select");
    hkTarget.setAttribute("aria-label", "Target panel for order hotkeys");
    hkTarget.addEventListener("change", function () { hotkeyTargetId = hkTarget.value || null; renderHotkeys(); });
    hkTargetWrap.appendChild(hkTarget);
    var hkArm = el("button", "tp-oh-arm");
    hkArm.type = "button";
    hkArm.setAttribute("aria-pressed", "false");
    hkArm.appendChild(el("i", "tp-oh-arm-track")).appendChild(el("i", "tp-oh-arm-knob"));
    var hkArmText = el("span", "tp-oh-arm-text", "LOCKED");
    hkArm.appendChild(hkArmText);
    hkArm.addEventListener("click", function () {
      hotkeysArmed = !hotkeysArmed;
      setHotkeyMsg(hotkeysArmed ? "Armed — clicks send the broker's own hotkey" : "Locked", hotkeysArmed ? "ok" : "");
      renderHotkeys();
    });
    hkLeft.appendChild(hkTitle);
    hkLeft.appendChild(hkTargetWrap);
    hkLeft.appendChild(hkArm);
    hkBar.appendChild(hkLeft);

    var hkCenter = el("div", "tp-oh-center");
    HOTKEY_ACTIONS.forEach(function (a) {
      var cls = a.kind === "buy" ? "tp-oh-btn is-buy" : a.kind === "sell" ? "tp-oh-btn is-sell" : "tp-oh-btn is-pill";
      var b = el("button", cls);
      b.type = "button";
      b.setAttribute("data-action", a.id);
      b.appendChild(el("span", "tp-oh-btn-label", a.label));
      var key = el("span", "tp-oh-key", hotkeys[a.id]);
      b.appendChild(key);
      b.addEventListener("click", function () { fireHotkey(a, b); });
      hkCenter.appendChild(b);
      hotkeyButtons[a.id] = { btn: b, key: key };
    });
    hkBar.appendChild(hkCenter);

    var hkRight = el("div", "tp-oh-right");
    var hkMsg = el("span", "tp-oh-msg", "");
    hkMsg.setAttribute("role", "status");
    var hkEdit = el("button", "tp-oh-edit", "Edit Keys");
    hkEdit.type = "button";
    var hkHide = el("button", "tp-oh-hide", "×");
    hkHide.type = "button";
    hkHide.title = "Hide Order Hotkeys bar";
    hkHide.setAttribute("aria-label", "Hide Order Hotkeys bar");
    hkHide.addEventListener("click", function () { setHotkeysVisible(false); });
    hkLeft.appendChild(hkMsg);
    hkRight.appendChild(hkEdit);
    hkRight.appendChild(hkHide);
    hkBar.appendChild(hkRight);

    function setHotkeyMsg(text, kind) {
      hkMsg.textContent = text || "";
      hkMsg.className = "tp-oh-msg" + (kind ? " is-" + kind : "");
      if (hotkeyMsgTimer) clearTimeout(hotkeyMsgTimer);
      if (text) hotkeyMsgTimer = setTimeout(function () { hkMsg.textContent = ""; hkMsg.className = "tp-oh-msg"; }, 2600);
    }

    function setHotkeysVisible(v) {
      hotkeysVisible = !!v;
      try { localStorage.setItem(HOTKEYS_VISIBLE_KEY, hotkeysVisible ? "1" : "0"); } catch (e) {}
      if (!hotkeysVisible && activeDrawer === "hotkeys") closeDrawer();
      renderHotkeys();
      renderDock();
      scheduleBoundsSync(true);
    }

    function hotkeyCandidates() {
      return state.tabs.filter(function (t) { return !t.minimized; });
    }

    function resolveHotkeyTarget() {
      var list = hotkeyCandidates();
      if (!list.length) return null;
      var chosen = hotkeyTargetId && list.find(function (t) { return t.id === hotkeyTargetId; });
      if (chosen) return chosen;
      var ts = list.find(function (t) { return t.platformKey === "topstepx"; });
      if (ts) return ts;
      var active = state.activeTabId && list.find(function (t) { return t.id === state.activeTabId; });
      return active || list[0];
    }

    function fireHotkey(action, btn) {
      if (!hotkeysArmed) { setHotkeyMsg("Arm hotkeys to send", "warn"); return; }
      var target = resolveHotkeyTarget();
      if (!target) { setHotkeyMsg("Open a platform panel first", "warn"); return; }
      if (typeof api.sendHotkey !== "function") { setHotkeyMsg("Update TradePortal to use Order Hotkeys", "warn"); return; }
      var combo = hotkeys[action.id];
      Promise.resolve(api.sendHotkey(target.id, combo)).then(function (res) {
        if (res && res.ok) {
          btn.classList.remove("is-fired");
          void btn.offsetWidth;
          btn.classList.add("is-fired");
          setTimeout(function () { btn.classList.remove("is-fired"); }, 450);
          setHotkeyMsg(action.label + " (" + combo + ") → " + (target.name || "panel"), "ok");
        } else {
          setHotkeyMsg((res && res.error) || "Could not send hotkey", "warn");
        }
      }, function () { setHotkeyMsg("Could not send hotkey", "warn"); });
    }

    function renderHotkeys() {
      hkBar.hidden = !hotkeysVisible;
      var list = hotkeyCandidates();
      var target = resolveHotkeyTarget();
      var sig = list.map(function (t) { return t.id + ":" + (t.name || ""); }).join("|") + "#" + (target ? target.id : "");
      if (hkTarget.getAttribute("data-sig") !== sig) {
        hkTarget.setAttribute("data-sig", sig);
        hkTarget.textContent = "";
        if (!list.length) {
          var none = el("option", "", "No panels open");
          none.value = "";
          hkTarget.appendChild(none);
        }
        list.forEach(function (t) {
          var o = el("option", "", t.name || t.title || "Platform");
          o.value = t.id;
          hkTarget.appendChild(o);
        });
      }
      hkTarget.value = target ? target.id : "";
      hkTarget.disabled = !list.length;

      hkArm.classList.toggle("is-armed", hotkeysArmed);
      hkArm.setAttribute("aria-pressed", hotkeysArmed ? "true" : "false");
      hkArm.title = hotkeysArmed ? "Armed: clicking an order button sends the hotkey. Click to lock." : "Locked: click to arm order hotkeys";
      hkArmText.textContent = hotkeysArmed ? "ARMED" : "LOCKED";
      hkBar.classList.toggle("is-armed", hotkeysArmed);

      var canSend = !!target && typeof api.sendHotkey === "function";
      HOTKEY_ACTIONS.forEach(function (a) {
        var ref = hotkeyButtons[a.id];
        ref.key.textContent = hotkeys[a.id];
        ref.btn.disabled = !hotkeysArmed || !canSend;
        ref.btn.title = !hotkeysArmed ? "Arm hotkeys to send" : (!target ? "Open a platform panel first" : (a.label + " — sends " + hotkeys[a.id] + " to " + (target.name || "the target panel")));
      });
      hkEdit.classList.toggle("is-open", activeDrawer === "hotkeys");
    }

    function renderHotkeysDrawer() {
      drawer.textContent = "";
      var row = el("div", "tp-ws-drawer-row tp-oh-drawer-row");
      row.appendChild(el("span", "tp-ws-drawer-label", "Order hotkeys:"));
      row.appendChild(el("span", "tp-oh-drawer-hint", "Click a field, then press the combo (or type it)."));
      HOTKEY_ACTIONS.forEach(function (a) {
        var wrap = el("label", "tp-oh-field");
        wrap.appendChild(el("span", "tp-oh-field-lbl" + (a.kind === "buy" ? " is-buy" : a.kind === "sell" ? " is-sell" : ""), a.label));
        var inp = el("input", "tp-ws-drawer-in tp-oh-key-in");
        inp.type = "text";
        inp.value = hotkeys[a.id];
        inp.spellcheck = false;
        inp.setAttribute("aria-label", a.label + " shortcut");
        inp.addEventListener("keydown", function (e) {
          if (e.key === "Tab") return;
          if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) { inp.blur(); return; }
          e.preventDefault();
          e.stopPropagation();
          var combo = hotkeyFromEvent(e);
          if (!combo) return;
          inp.value = combo;
          commit(combo);
        });
        inp.addEventListener("change", function () {
          var combo = normalizeHotkey(inp.value);
          if (!combo) { inp.value = hotkeys[a.id]; setHotkeyMsg("Invalid shortcut for " + a.label, "warn"); return; }
          inp.value = combo;
          commit(combo);
        });
        function commit(combo) {
          hotkeys[a.id] = combo;
          saveHotkeys();
          renderHotkeys();
          setHotkeyMsg(a.label + " set to " + combo, "ok");
        }
        wrap.appendChild(inp);
        row.appendChild(wrap);
      });
      var reset = el("button", "tp-ws-drawer-pill", "Reset Defaults");
      reset.type = "button";
      reset.addEventListener("click", function () {
        hotkeys = defaultHotkeys();
        saveHotkeys();
        renderHotkeysDrawer();
        renderHotkeys();
        setHotkeyMsg("Hotkeys reset to defaults", "ok");
      });
      row.appendChild(reset);
      var cls = el("button", "tp-ws-drawer-close", "×");
      cls.type = "button";
      cls.title = "Close";
      cls.addEventListener("click", closeDrawer);
      row.appendChild(cls);
      drawer.appendChild(row);
    }

    hkEdit.addEventListener("click", function () {
      if (activeDrawer === "hotkeys") { closeDrawer(); renderHotkeys(); return; }
      if (activeDrawer) closeDrawer();
      activeDrawer = "hotkeys";
      renderHotkeysDrawer();
      drawer.hidden = false;
      addBtn.classList.remove("is-open");
      saveBtn.classList.remove("is-open");
      renderHotkeys();
      scheduleBoundsSync(true);
    });

    document.body.appendChild(host);
    refreshSavedLogins();

    var state = {
      tabs: [],
      activeTabId: null,
      maximized: false,
      maximizedTabId: null,
      workspaceVisible: false,
      layout: "three",
      ratios: { col: 0.56, leftRow: 0.5, rightRow: 0.5 },
      savedLayouts: []
    };
    var tradeOpen = false;
    var leavingTrade = false;
    var lastStateRevision = -1;
    try { tradeOpen = sessionStorage.getItem(TRADE_OPEN_KEY) === "1"; } catch (e) {}
    var activeDrawer = null; // null | "add" | "save"
    var savedCurrent = null;
    var savedTitle = null;
    var lastBoundsKey = "";
    var liveRatios = { col: 0.56, leftRow: 0.5, rightRow: 0.5 };
    var stageNodesByTabId = {};
    var lastGridSig = "";
    var boundsRaf = 0;

    function setTradeOpen(v) {
      tradeOpen = !!v;
      try { sessionStorage.setItem(TRADE_OPEN_KEY, tradeOpen ? "1" : "0"); } catch (e) {}
    }

    function platformBadgeInfo(tab) {
      var k = String((tab && (tab.platformKey || tab.id)) || "").toLowerCase();
      if (k === "topstepx") return { cls: "pl-topstep", text: "T" };
      if (k === "tradovate") return { cls: "pl-tradovate", text: "▲" };
      if (k === "tradingview") return { cls: "pl-tv", text: "TV" };
      if (k === "ninjatrader") return { cls: "pl-ninja", text: "NT" };
      return { cls: "pl-custom", text: String((tab && tab.name) || "P").slice(0, 2).toUpperCase() };
    }

    function allPlatformChoices() {
      var custom = readJSON(PLATFORMS_KEY);
      var list = DEFAULT_PLATFORMS.map(function (p) {
        return { platformKey: p.id, name: p.name, badge: p.badge, cls: p.cls, url: p.action === "topstepx" ? TOPSTEPX_LOGIN : p.url };
      });
      if (Array.isArray(custom)) {
        custom.forEach(function (c, idx) {
          if (c && c.name && safeHttps(c.url)) {
            list.push({ platformKey: customPlatformKey(c, idx), name: c.name, badge: String(c.name).slice(0, 2).toUpperCase(), cls: "pl-custom", url: c.url });
          }
        });
      }
      var labels = loadQuickLabels();
      list.forEach(function (c) { if (labels[c.platformKey]) c.name = labels[c.platformKey]; });
      return list;
    }

    function openChoice(item, newTab, replaceActive) {
      closeDrawer();
      setTradeOpen(true);
      Promise.resolve(api.openTab({
        platformKey: item.platformKey,
        name: item.name,
        url: item.url,
        newTab: !!newTab,
        replaceActive: !!replaceActive
      })).then(paint, function () {});
    }

    // ---- OS-encrypted Saved Logins (main process safeStorage; decrypted values never reach this page) ----
    var loginsApi = window.tscTradePortal && window.tscTradePortal.logins && typeof window.tscTradePortal.logins.list === "function" ? window.tscTradePortal.logins : null;
    var savedLogins = {}; // platformKey -> [{ id, label, accountLabel, usernameHint, hasUsername, hasPassword, updatedAt }]
    var loginsAvailable = true;
    var loginDrawer = null; // { tabId, platformKey, name, selectedId, editing: false|"new"|"update", confirmDelete, status, statusKind }

    function loginKeyFor(tab) {
      return String((tab && (tab.platformKey || tab.id)) || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    }
    function savedLoginKeysSig() {
      return Object.keys(savedLogins).sort().map(function (k) { return k + ":" + savedLogins[k].map(function (e) { return e.id; }).join("+"); }).join(",");
    }
    function loginsFor(key) { return (key && savedLogins[key]) || []; }
    function selectedLogin(ctx) {
      var list = loginsFor(ctx.platformKey);
      if (!list.length) return null;
      return list.find(function (e) { return e.id === ctx.selectedId; }) || list[0];
    }
    function loginAccountName(e, idx) {
      return (e && e.accountLabel) || ("Account " + (idx + 1));
    }
    function platformHasAutoFill(key) {
      return loginsFor(key).some(function (e) { return e && e.autoFill === true; });
    }
    // Subtle, non-sensitive status when a panel auto-fills its saved login (never credential text).
    if (loginsApi && typeof loginsApi.onAutoFillStatus === "function") {
      loginsApi.onAutoFillStatus(function (info) {
        if (!info || !info.message) return;
        if (loginDrawer && activeDrawer === "logins" && (!info.tabId || loginDrawer.tabId === info.tabId)) {
          setLoginStatus(info.message, "ok");
        }
        showAutoFillToast(info.message);
      });
    }
    var autoFillToastTimer = null;
    function showAutoFillToast(text) {
      var t = document.getElementById("tp-sl-autofill-toast");
      if (!t) {
        t = el("div", "tp-sl-autofill-toast");
        t.id = "tp-sl-autofill-toast";
        t.setAttribute("role", "status");
        document.body.appendChild(t);
      }
      t.textContent = "🔑 " + text;
      t.classList.add("is-show");
      if (autoFillToastTimer) clearTimeout(autoFillToastTimer);
      autoFillToastTimer = setTimeout(function () { t.classList.remove("is-show"); }, 4500);
    }
    function autoFillToggle(ctx, entry) {
      var on = entry.autoFill === true;
      var b = el("button", "tp-sl-autofill-toggle" + (on ? " is-on" : ""));
      b.type = "button";
      b.setAttribute("role", "switch");
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.title = on
        ? "Auto-fill is on: this login is typed into " + ctx.name + "'s login page and signed in automatically."
        : "Turn on to type this login into " + ctx.name + "'s login page and sign in automatically.";
      var track = el("span", "tp-sl-autofill-track");
      track.appendChild(el("span", "tp-sl-autofill-knob"));
      b.appendChild(track);
      b.appendChild(el("span", "tp-sl-autofill-lbl", "Auto-fill on login page"));
      b.appendChild(el("span", "tp-sl-autofill-state", on ? "On" : "Off"));
      b.disabled = !on && !(entry.hasUsername && entry.hasPassword);
      b.addEventListener("click", function (e) {
        e.stopPropagation();
        if (typeof loginsApi.setAutoFill !== "function") { setLoginStatus("Update TradePortal to use login auto-fill.", "warn"); return; }
        b.disabled = true;
        Promise.resolve(loginsApi.setAutoFill(ctx.platformKey, entry.id, !on)).then(function (res) {
          var err = loginResultError(res, "Could not update auto-fill.");
          if (err) { b.disabled = false; setLoginStatus(err, "warn"); return; }
          refreshSavedLogins().then(function () {
            renderLoginsDrawer();
            setLoginStatus(!on ? "Auto-fill on — login pages fill and sign in automatically" : "Auto-fill off", "ok");
          });
        }, function () { b.disabled = false; setLoginStatus("Could not update auto-fill.", "warn"); });
      });
      return b;
    }

    function refreshSavedLogins() {
      if (!loginsApi) return Promise.resolve();
      return Promise.resolve(loginsApi.list()).then(function (res) {
        var next = {};
        if (res && Array.isArray(res.entries)) {
          res.entries.forEach(function (e) {
            if (!e || typeof e.platformKey !== "string") return;
            (next[e.platformKey] = next[e.platformKey] || []).push(e);
          });
        }
        loginsAvailable = !res || res.available !== false;
        var changed = Object.keys(next).sort().map(function (k) { return k + ":" + next[k].map(function (e) { return e.id; }).join("+"); }).join(",") !== savedLoginKeysSig();
        savedLogins = next;
        if (changed) { lastGridSig = ""; paint(); }
      }, function () {});
    }

    function loginBtn(label, cls, fn, title) {
      var b = el("button", "tp-ws-drawer-pill tp-sl-btn" + (cls ? " " + cls : ""), label);
      b.type = "button";
      if (title) b.title = title;
      b.addEventListener("click", function (e) { e.stopPropagation(); fn(); });
      return b;
    }

    function setLoginStatus(text, kind) {
      if (!loginDrawer) return;
      loginDrawer.status = text || "";
      loginDrawer.statusKind = kind || "";
      var s = drawer.querySelector(".tp-sl-status");
      if (s) { s.textContent = loginDrawer.status; s.className = "tp-sl-status" + (kind ? " is-" + kind : ""); }
    }

    function loginResultError(res, fallback) {
      if (res && res.ok) return "";
      return (res && res.error) || fallback;
    }

    function renderLoginsDrawer() {
      if (!loginDrawer) return;
      var ctx = loginDrawer;
      drawer.textContent = "";
      drawer.classList.remove("tp-add-bar");
      var list = loginsFor(ctx.platformKey);
      var saved = selectedLogin(ctx);
      if (saved) ctx.selectedId = saved.id;
      var savedIdx = saved ? list.indexOf(saved) : -1;
      var row = el("div", "tp-ws-drawer-row tp-sl-row");
      var title = el("span", "tp-ws-drawer-label tp-sl-title");
      title.appendChild(el("span", "tp-sl-key-ico", "🔑"));
      title.appendChild(el("span", "", ctx.name + " · Saved Login" + (list.length > 1 ? "s" : "")));
      row.appendChild(title);
      row.appendChild(el("span", "tp-sl-pill", "Encrypted by OS"));

      var showForm = !saved || !!ctx.editing;
      if (!loginsApi) {
        row.appendChild(el("span", "tp-ws-drawer-err", "Saved Logins are only available in the TradePortal desktop app."));
        showForm = false;
      } else if (!loginsAvailable) {
        row.appendChild(el("span", "tp-ws-drawer-err", "OS credential encryption is unavailable on this device."));
        showForm = false;
      } else {
        if (list.length) {
          var sel = el("div", "tp-sl-accounts");
          sel.setAttribute("role", "tablist");
          sel.setAttribute("aria-label", "Saved accounts for " + ctx.name);
          list.forEach(function (e, idx) {
            var pill = el("button", "tp-sl-acct-pill" + (saved && e.id === saved.id ? " is-on" : ""));
            pill.type = "button";
            pill.setAttribute("role", "tab");
            pill.setAttribute("aria-selected", saved && e.id === saved.id ? "true" : "false");
            pill.appendChild(el("span", "tp-sl-acct-name", loginAccountName(e, idx)));
            if (e.usernameHint) pill.appendChild(el("span", "tp-sl-acct-hint", e.usernameHint));
            pill.title = loginAccountName(e, idx) + (e.usernameHint ? " · " + e.usernameHint : "");
            pill.addEventListener("click", function () {
              ctx.selectedId = e.id; ctx.editing = false; ctx.confirmDelete = false; ctx.status = "";
              renderLoginsDrawer();
            });
            sel.appendChild(pill);
          });
          row.appendChild(sel);
        }
        if (!(ctx.editing === "new")) {
          row.appendChild(loginBtn("+ Add Login", "is-add", function () {
            ctx.editing = "new"; ctx.confirmDelete = false; ctx.status = "";
            renderLoginsDrawer();
            var f = drawer.querySelector(".tp-sl-label-in") || drawer.querySelector("input");
            if (f) f.focus();
          }, "Save another account for " + ctx.name));
        }
      }

      if (loginsApi && loginsAvailable && saved && !ctx.editing) {
        var acct = el("span", "tp-sl-account");
        acct.appendChild(el("span", "tp-sl-account-lbl", loginAccountName(saved, savedIdx) + ":"));
        acct.appendChild(el("span", "tp-sl-account-val", saved.usernameHint || (saved.hasUsername ? "Saved" : "(no email saved)")));
        if (!saved.hasPassword) acct.appendChild(el("span", "tp-sl-account-lbl", "· no password saved"));
        row.appendChild(acct);

        function typeIt(field) {
          setLoginStatus(field === "both" ? "Typing email + password…" : "Typing…", "");
          Promise.resolve(loginsApi.type(ctx.tabId, ctx.platformKey, field, saved.id)).then(function (res) {
            var err = loginResultError(res, "Could not type into the panel.");
            if (err) setLoginStatus(err, "warn");
            else setLoginStatus((field === "both" ? "Email + password" : field === "password" ? "Password" : "Email") + " typed into " + ctx.name, "ok");
          }, function () { setLoginStatus("Could not type into the panel.", "warn"); });
        }
        function copyIt(field) {
          Promise.resolve(loginsApi.copy(ctx.platformKey, field, saved.id)).then(function (res) {
            var err = loginResultError(res, "Could not copy.");
            if (err) setLoginStatus(err, "warn");
            else setLoginStatus(field === "password" ? "Password copied — clears in 20s" : "Email copied", "ok");
          }, function () { setLoginStatus("Could not copy.", "warn"); });
        }
        var typeBoth = loginBtn("Type Both", "is-type is-both", function () { typeIt("both"); }, "Click inside the site's email box first, then click Type Both — types email, presses Tab, then types the password");
        var typeEmail = loginBtn("Type Email", "is-type", function () { typeIt("username"); }, "Click inside the site's email box first, then click Type Email");
        var typePass = loginBtn("Type Password", "is-type", function () { typeIt("password"); }, "Click inside the site's password box first, then click Type Password");
        typeBoth.disabled = !(saved.hasUsername && saved.hasPassword);
        typeEmail.disabled = !saved.hasUsername;
        typePass.disabled = !saved.hasPassword;
        row.appendChild(typeBoth);
        row.appendChild(typeEmail);
        row.appendChild(typePass);
        var copyEmail = loginBtn("Copy Email", "", function () { copyIt("username"); });
        var copyPass = loginBtn("Copy Password (20s)", "", function () { copyIt("password"); }, "Copies for 20 seconds, then clears the clipboard");
        copyEmail.disabled = !saved.hasUsername;
        copyPass.disabled = !saved.hasPassword;
        row.appendChild(copyEmail);
        row.appendChild(copyPass);
        row.appendChild(autoFillToggle(ctx, saved));
        row.appendChild(loginBtn("Update", "", function () { ctx.editing = "update"; ctx.confirmDelete = false; ctx.status = ""; renderLoginsDrawer(); }));
        if (ctx.confirmDelete) {
          row.appendChild(loginBtn("Confirm Delete", "is-danger", function () {
            Promise.resolve(loginsApi.delete(ctx.platformKey, saved.id)).then(function (res) {
              var err = loginResultError(res, "Could not delete the saved login.");
              if (err) { setLoginStatus(err, "warn"); return; }
              ctx.confirmDelete = false;
              ctx.selectedId = null;
              refreshSavedLogins().then(function () { renderLoginsDrawer(); setLoginStatus("Saved login deleted", "ok"); });
            }, function () { setLoginStatus("Could not delete the saved login.", "warn"); });
          }));
          row.appendChild(loginBtn("Keep", "", function () { ctx.confirmDelete = false; renderLoginsDrawer(); }));
        } else {
          row.appendChild(loginBtn("Delete", "is-danger", function () { ctx.confirmDelete = true; renderLoginsDrawer(); }));
        }
      } else if (showForm && loginsApi && loginsAvailable) {
        var isUpdate = ctx.editing === "update" && !!saved;
        var form = el("form", "tp-ws-drawer-form tp-sl-form");
        form.setAttribute("autocomplete", "off");
        if (list.length) form.appendChild(el("span", "tp-sl-form-lbl", isUpdate ? "Update " + loginAccountName(saved, savedIdx) : "New account"));
        var labelIn = el("input", "tp-ws-drawer-in tp-sl-in tp-sl-label-in");
        labelIn.type = "text"; labelIn.placeholder = "Account label (optional, e.g. Funded #1)"; labelIn.maxLength = 40;
        labelIn.setAttribute("autocomplete", "off");
        labelIn.setAttribute("aria-label", "Account label");
        if (isUpdate && saved.accountLabel) labelIn.value = saved.accountLabel;
        var userIn = el("input", "tp-ws-drawer-in tp-sl-in");
        userIn.type = "text"; userIn.placeholder = "Email / Username"; userIn.spellcheck = false;
        userIn.setAttribute("autocomplete", "off");
        userIn.setAttribute("aria-label", ctx.name + " email or username");
        var passIn = el("input", "tp-ws-drawer-in tp-sl-in");
        passIn.type = "password"; passIn.placeholder = "Password";
        passIn.setAttribute("autocomplete", "new-password");
        passIn.setAttribute("aria-label", ctx.name + " password");
        var autoWrap = el("label", "tp-sl-autofill-check");
        var autoIn = el("input", "tp-sl-autofill-cb");
        autoIn.type = "checkbox";
        // New login on a platform with no auto-fill account yet: default on. Otherwise keep current state.
        autoIn.checked = isUpdate ? saved.autoFill === true : !platformHasAutoFill(ctx.platformKey);
        autoWrap.appendChild(autoIn);
        autoWrap.appendChild(el("span", "tp-sl-autofill-box"));
        autoWrap.appendChild(el("span", "tp-sl-autofill-check-lbl", "Auto-fill on login page"));
        autoWrap.title = "Type this login into " + ctx.name + "'s login page and sign in automatically.";
        var saveB = el("button", "tp-ws-drawer-cta tp-sl-save", "Save Encrypted");
        saveB.type = "submit";
        var cancelB = el("button", "tp-ws-drawer-pill tp-sl-btn", "Cancel");
        cancelB.type = "button";
        cancelB.addEventListener("click", function () {
          if (list.length) { ctx.editing = false; ctx.status = ""; renderLoginsDrawer(); }
          else closeDrawer();
        });
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var u = userIn.value.trim(), p = passIn.value;
          if (!u && !p) { setLoginStatus("Enter an email/username or password.", "warn"); return; }
          saveB.disabled = true;
          var payload = { platformKey: ctx.platformKey, label: ctx.name, accountLabel: labelIn.value.trim(), username: u, password: p, autoFill: !!autoIn.checked && !!u && !!p };
          if (isUpdate) payload.id = saved.id;
          Promise.resolve(loginsApi.save(payload)).then(function (res) {
            saveB.disabled = false;
            var err = loginResultError(res, "Could not save the encrypted login.");
            if (err) { setLoginStatus(err, "warn"); return; }
            userIn.value = ""; passIn.value = ""; labelIn.value = "";
            if (res.entry && res.entry.id) ctx.selectedId = res.entry.id;
            ctx.editing = false;
            refreshSavedLogins().then(function () { renderLoginsDrawer(); setLoginStatus("Saved — encrypted by your OS", "ok"); });
          }, function () { saveB.disabled = false; setLoginStatus("Could not save the encrypted login.", "warn"); });
        });
        form.appendChild(labelIn);
        form.appendChild(userIn);
        form.appendChild(passIn);
        form.appendChild(autoWrap);
        form.appendChild(saveB);
        form.appendChild(cancelB);
        row.appendChild(form);
      }

      var status = el("span", "tp-sl-status" + (ctx.statusKind ? " is-" + ctx.statusKind : ""), ctx.status || "");
      status.setAttribute("role", "status");
      row.appendChild(status);
      var cls = el("button", "tp-ws-drawer-close", "×");
      cls.type = "button";
      cls.title = "Close";
      cls.addEventListener("click", closeDrawer);
      row.appendChild(cls);
      drawer.appendChild(row);
      if (showForm) {
        drawer.appendChild(el("div", "tp-sl-note", "Stored only on this computer, encrypted with Windows Credential Manager / macOS Keychain. Never synced to the cloud. Re-enter the email and password when updating a login."));
      } else if (saved && loginsApi && loginsAvailable) {
        drawer.appendChild(el("div", "tp-sl-note", (saved.autoFill
          ? "Auto-fill on: when this panel shows its login page, the email and password are typed in and the login is submitted automatically. "
          : "") + "Click inside the site's email box first, then click Type Both (or use Type Email / Type Password separately for 2-screen logins)."));
      }
    }

    function openLoginsDrawer(tab) {
      var key = loginKeyFor(tab);
      if (loginDrawer && activeDrawer === "logins" && loginDrawer.tabId === tab.id) { closeDrawer(); return; }
      if (activeDrawer && activeDrawer !== "logins") closeDrawer();
      loginDrawer = { tabId: tab.id, platformKey: key, name: tab.name || tab.title || "Platform", selectedId: null, editing: false, confirmDelete: false, status: "", statusKind: "" };
      activeDrawer = "logins";
      addBtn.classList.remove("is-open");
      saveBtn.classList.remove("is-open");
      renderLoginsDrawer();
      drawer.hidden = false;
      if (typeof renderHotkeys === "function") renderHotkeys();
      scheduleBoundsSync(true);
      refreshSavedLogins().then(function () { if (activeDrawer === "logins") renderLoginsDrawer(); });
      var first = drawer.querySelector("input");
      if (first) first.focus();
    }

    function closeDrawer() {
      if (!activeDrawer) return;
      if (activeDrawer === "add" && addFlow) cancelAddFlow(true);
      activeDrawer = null;
      drawer.hidden = true;
      drawer.textContent = "";
      drawer.classList.remove("tp-add-bar");
      loginDrawer = null;
      panelSettings = null;
      addBtn.classList.remove("is-open");
      saveBtn.classList.remove("is-open");
      if (typeof renderHotkeys === "function") renderHotkeys();
      scheduleBoundsSync(true);
    }

    // ---- Panel Settings & rename (gear on panel headers; double-click / right-click / pencil on Quick Launch pills) ----
    var panelSettings = null; // { tabId, key, fromQuickLaunch, error }

    function panelSettingsTab() {
      if (!panelSettings) return null;
      if (panelSettings.tabId) return state.tabs.find(function (t) { return t.id === panelSettings.tabId; }) || null;
      return state.tabs.find(function (t) { return t.platformKey === panelSettings.key; }) || null;
    }
    function currentDisplayName(key, tab) {
      var labels = loadQuickLabels();
      if (labels[key]) return labels[key];
      var q = loadQuickLaunch().find(function (x) { return x.key === key; });
      if (q) return q.name;
      return (tab && (tab.name || tab.title)) || defaultNameForKey(key, tab);
    }
    function setPanelSettingsError(msg) {
      if (!panelSettings) return;
      panelSettings.error = msg || "";
      var e = drawer.querySelector(".tp-ps-err");
      if (e) { e.textContent = panelSettings.error; e.hidden = !panelSettings.error; }
    }
    function commitPanelSettingsName(reset) {
      if (!panelSettings) return;
      var ps = panelSettings;
      var tab = panelSettingsTab();
      var key = ps.key;
      var name;
      if (reset) {
        name = resetPlatformDisplayName(key, tab);
      } else {
        var inp = drawer.querySelector(".tp-ps-name");
        var r = setPlatformDisplayName(key, inp ? inp.value : "", tab);
        if (!r.ok) { setPanelSettingsError(r.error); if (inp) inp.focus(); return; }
        name = r.name;
      }
      closeDrawer();
      renameOpenTabsForKey(key, name, tab ? tab.id : null);
    }
    function renderPanelSettings() {
      if (!panelSettings) return;
      var ps = panelSettings;
      var tab = panelSettingsTab();
      var key = ps.key;
      drawer.textContent = "";
      drawer.classList.remove("tp-add-bar");
      var row = el("div", "tp-ws-drawer-row tp-ps-row");
      var title = el("span", "tp-ws-drawer-label tp-ps-title");
      title.appendChild(el("span", "tp-ps-gear-ico", "⚙"));
      title.appendChild(el("span", "", ps.fromQuickLaunch ? "Rename Quick Launch" : "Panel Settings"));
      row.appendChild(title);
      var host = hostOf(urlForKey(key, tab));
      var badge = el("span", "tp-ps-badge");
      var bInfo = platformBadgeInfo(tab || { platformKey: key, name: currentDisplayName(key, tab) });
      badge.appendChild(el("i", "tp-pb-badge " + bInfo.cls, bInfo.text));
      badge.appendChild(el("span", "", host || key));
      badge.title = "Platform key: " + key + (host ? " · " + host : "");
      row.appendChild(badge);

      var form = el("form", "tp-ws-drawer-form tp-ps-form");
      var lab = el("label", "tp-ps-lbl", "Display name");
      var inp = el("input", "tp-ws-drawer-in tp-ps-name");
      inp.type = "text";
      inp.maxLength = DISPLAY_NAME_MAX;
      inp.autocomplete = "off";
      inp.spellcheck = false;
      inp.value = currentDisplayName(key, tab);
      inp.setAttribute("aria-label", "Display name");
      lab.htmlFor = inp.id = "tp-ps-name-in";
      inp.addEventListener("input", function () { setPanelSettingsError(""); });
      form.appendChild(lab);
      form.appendChild(inp);
      var save = el("button", "tp-ws-drawer-cta tp-ps-save", "Save Name");
      save.type = "submit";
      form.appendChild(save);
      var def = defaultNameForKey(key, tab);
      var labels = loadQuickLabels();
      if (labels[key] && labels[key] !== def) {
        var reset = el("button", "tp-ws-drawer-pill tp-ps-reset", "Reset");
        reset.type = "button";
        reset.title = "Restore default name: " + def;
        reset.addEventListener("click", function () { commitPanelSettingsName(true); });
        form.appendChild(reset);
      }
      var cancel = el("button", "tp-ws-drawer-pill tp-ps-cancel", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", closeDrawer);
      form.appendChild(cancel);
      form.addEventListener("submit", function (e) { e.preventDefault(); commitPanelSettingsName(false); });
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); closeDrawer(); }
      });
      row.appendChild(form);
      var err = el("span", "tp-ws-drawer-err tp-ps-err", ps.error || "");
      err.hidden = !ps.error;
      row.appendChild(err);
      row.appendChild(el("span", "tp-ps-hint", "Updates this panel and its Quick Launch button. Saved logins stay linked."));
      var cls = el("button", "tp-ws-drawer-close", "×");
      cls.type = "button";
      cls.title = "Close";
      cls.addEventListener("click", closeDrawer);
      row.appendChild(cls);
      drawer.appendChild(row);
    }
    function openPanelSettings(opts) {
      var key = String(opts.key || "").toLowerCase();
      if (!key) return;
      if (activeDrawer === "settings" && panelSettings && panelSettings.key === key && (panelSettings.tabId || null) === (opts.tabId || null)) {
        closeDrawer(); renderGrid(); return;
      }
      if (activeDrawer) closeDrawer();
      panelSettings = { tabId: opts.tabId || null, key: key, fromQuickLaunch: !!opts.fromQuickLaunch, error: "" };
      activeDrawer = "settings";
      addBtn.classList.remove("is-open");
      saveBtn.classList.remove("is-open");
      renderPanelSettings();
      drawer.hidden = false;
      lastGridSig = "";
      renderGrid();
      if (typeof renderHotkeys === "function") renderHotkeys();
      scheduleBoundsSync(true);
      var inp = drawer.querySelector(".tp-ps-name");
      if (inp) { inp.focus(); inp.select(); }
    }

    // ---- Browser-style "+ Add" flow: URL bar -> live single-pane preview -> name -> Save to Quick Launch ----
    var addFlow = null; // { tabId, key, url, name, nameTouched, error, busy, prevActiveTabId }

    function normalizeAddUrl(raw) {
      var v = String(raw || "").trim();
      if (!v) return null;
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = "https://" + v.replace(/^\/+/, "");
      var safe = safeHttps(v);
      if (!safe) return null;
      try { if (!new URL(safe).hostname.includes(".")) return null; } catch (e) { return null; }
      return safe;
    }
    function domainShortName(url) {
      try {
        var parts = new URL(url).hostname.toLowerCase().replace(/^www\./, "").split(".");
        var base = parts.length > 2 && /^(co|com|org|net)$/.test(parts[parts.length - 2]) ? parts[parts.length - 3] : parts[parts.length - 2];
        base = base || parts[0] || "Site";
        return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, 24);
      } catch (e) { return "Site"; }
    }
    function suggestAddName(tab, url) {
      var t = tab && typeof tab.title === "string" ? tab.title.trim() : "";
      if (t && !/^https?:\/\//i.test(t) && !/^about:/i.test(t)) {
        var seg = t.split(/\s+[|\-–—:·]\s+/)[0].trim();
        if (seg.length >= 2) return seg.slice(0, 24);
      }
      return domainShortName(url);
    }
    function addFlowTab() {
      return addFlow && addFlow.tabId ? (state.tabs.find(function (t) { return t.id === addFlow.tabId; }) || null) : null;
    }

    function openAddFlow() {
      if (activeDrawer === "add" && addFlow) { closeDrawer(); return; }
      if (activeDrawer) closeDrawer();
      addFlow = { tabId: null, key: "", url: "", name: "", nameTouched: false, error: "", busy: false, prevActiveTabId: state.activeTabId || null };
      activeDrawer = "add";
      renderAddFlow();
      drawer.hidden = false;
      addBtn.classList.add("is-open");
      saveBtn.classList.remove("is-open");
      lastGridSig = "";
      renderGrid();
      scheduleBoundsSync(true);
      var inp = drawer.querySelector(".tp-add-url");
      if (inp) inp.focus();
    }

    // Close the temporary preview tab (if opened) and restore the previously active panel.
    function cancelAddFlow(fromCloseDrawer) {
      var f = addFlow;
      addFlow = null;
      if (!f) return;
      var chain = Promise.resolve();
      if (f.tabId) chain = chain.then(function () { return api.closeTab(f.tabId); });
      if (!leavingTrade && f.prevActiveTabId && f.prevActiveTabId !== f.tabId) {
        chain = chain.then(function () {
          if (!leavingTrade && state.tabs.some(function (t) { return t.id === f.prevActiveTabId; })) return api.activateTab(f.prevActiveTabId);
        });
      }
      chain.then(function (r) {
        lastGridSig = "";
        paint(r && r.state ? r : null);
      }, function () { lastGridSig = ""; paint(); });
      if (!fromCloseDrawer) {
        activeDrawer = null;
        drawer.hidden = true;
        drawer.textContent = "";
        addBtn.classList.remove("is-open");
      }
    }

    function setAddError(msg) {
      if (!addFlow) return;
      addFlow.error = msg || "";
      var e = drawer.querySelector(".tp-add-err");
      if (e) e.textContent = addFlow.error;
    }

    function goAddUrl() {
      if (!addFlow || addFlow.busy) return;
      var inp = drawer.querySelector(".tp-add-url");
      var safe = normalizeAddUrl(inp ? inp.value : addFlow.url);
      if (!safe) { setAddError("Enter a valid website, e.g. apex.com or https://trader.tradovate.com"); return; }
      var f = addFlow;
      f.busy = true;
      f.error = "";
      f.url = safe;
      var taken = BUILTIN_KEYS.concat(savedCustomPlatforms().map(function (c, i) { return customPlatformKey(c, i); }));
      loadQuickLaunch().forEach(function (q) { if (taken.indexOf(q.key) === -1) taken.push(q.key); });
      state.tabs.forEach(function (t) { if (t.platformKey && taken.indexOf(t.platformKey) === -1) taken.push(t.platformKey); });
      f.key = stableCustomKey(safe, taken);
      f.name = domainShortName(safe);
      f.nameTouched = false;
      renderAddFlow();
      lastGridSig = "";
      renderGrid();
      Promise.resolve(api.openTab({ platformKey: f.key, name: f.name, url: safe, newTab: true, activate: true })).then(function (r) {
        if (addFlow !== f) { // cancelled while opening
          if (r && r.ok && r.tab) Promise.resolve(api.closeTab(r.tab.id)).catch(function () {});
          return;
        }
        f.busy = false;
        if (!r || !r.ok || !r.tab) { f.tabId = null; renderAddFlow(); setAddError((r && r.error) || "Could not open that site."); return; }
        f.tabId = r.tab.id;
        paint(r);
        syncAddFlowFromState();
        renderAddFlow();
        var n = drawer.querySelector(".tp-add-name");
        if (n) { n.focus(); n.select(); }
      }, function () {
        if (addFlow !== f) return;
        f.busy = false; renderAddFlow(); setAddError("Could not open that site.");
      });
    }

    // Called on every paint: if the preview tab vanished, leave Add mode; otherwise refresh
    // the suggested name when the page title arrives (unless the user typed their own).
    function syncAddFlowFromState() {
      if (!addFlow || !addFlow.tabId) return;
      var tab = addFlowTab();
      if (!tab) {
        addFlow = null;
        if (activeDrawer === "add") {
          activeDrawer = null; drawer.hidden = true; drawer.textContent = "";
          addBtn.classList.remove("is-open");
        }
        lastGridSig = "";
        return;
      }
      if (!addFlow.nameTouched) {
        var sug = suggestAddName(tab, addFlow.url);
        if (sug && sug !== addFlow.name) {
          addFlow.name = sug;
          var n = drawer.querySelector(".tp-add-name");
          if (n && (document.activeElement !== n || !n.value)) n.value = sug;
        }
      }
      var st = drawer.querySelector(".tp-add-status");
      if (st) st.textContent = tab.loading ? "Loading " + domainShortName(addFlow.url) + "…" : (tab.error ? "This page couldn't load inside TradePortal — you can still save it." : "Page loaded — name it, then save.");
    }

    function saveAddFlow() {
      if (!addFlow || !addFlow.tabId || addFlow.busy) return;
      var f = addFlow;
      var n = drawer.querySelector(".tp-add-name");
      var nm = String((n && n.value) || f.name || "").trim().slice(0, 24);
      if (!nm) { setAddError("Enter a name for this site."); return; }
      f.busy = true;
      var list = savedCustomPlatforms();
      list.push({ name: nm, url: f.url, key: f.key });
      writeJSON(PLATFORMS_KEY, list);
      addToQuickLaunch({ key: f.key, name: nm, url: f.url, custom: true });
      var tabId = f.tabId;
      var rename = typeof api.renameTab === "function" ? api.renameTab(tabId, nm) : Promise.resolve(null);
      Promise.resolve(rename).catch(function () {}).then(function () {
        // Show the new panel where the previously active panel sat, so it is visible in 2/3/4-pane layouts too.
        // Prefer the previously active panel if it is on screen; otherwise the first visible slot.
        var shown = state.maximizedTabId ? [] : state.tabs.filter(function (t) { return !t.minimized; }).slice(0, visibleSlotCount());
        if (state.maximizedTabId || state.layout === "single") shown = visiblePanels().filter(function (t) { return t.id !== tabId; });
        var prevTab = shown.find(function (t) { return t.id === f.prevActiveTabId; }) || shown[0] || null;
        var prev = prevTab ? prevTab.id : null;
        if (prev && prev !== tabId && typeof api.swapTabs === "function") {
          return Promise.resolve(api.swapTabs(tabId, prev)).catch(function () {});
        }
      }).then(function () {
        return api.activateTab(tabId);
      }).then(function (r) {
        if (addFlow === f) addFlow = null;
        activeDrawer = null;
        drawer.hidden = true;
        drawer.textContent = "";
        drawer.classList.remove("tp-add-bar");
        addBtn.classList.remove("is-open");
        lastGridSig = "";
        paint(r && r.state ? r : null);
        renderDock();
        scheduleBoundsSync(true);
      }, function () { f.busy = false; setAddError("Could not save this site."); });
    }

    function renderAddFlow() {
      if (!addFlow) return;
      var f = addFlow;
      var keepUrl = drawer.querySelector(".tp-add-url");
      var typedUrl = keepUrl ? keepUrl.value : f.url;
      drawer.textContent = "";
      drawer.classList.add("tp-add-bar");
      var bar = el("div", "tp-add-row");
      var brand = el("span", "tp-add-brand");
      brand.appendChild(el("span", "tp-add-brand-ico", "+"));
      brand.appendChild(el("span", "", "Add platform"));
      bar.appendChild(brand);

      if (!f.tabId) {
        var form = el("form", "tp-add-form");
        var urlIn = el("input", "tp-add-in tp-add-url");
        urlIn.type = "text";
        urlIn.placeholder = "Type a website address, e.g. apex.com or https://trader.tradovate.com";
        urlIn.spellcheck = false;
        urlIn.setAttribute("autocomplete", "off");
        urlIn.setAttribute("aria-label", "Website address");
        urlIn.value = typedUrl || "";
        urlIn.addEventListener("input", function () { f.url = urlIn.value; setAddError(""); });
        var go = el("button", "tp-add-btn is-primary", f.busy ? "Opening…" : "Go");
        go.type = "submit";
        go.disabled = f.busy;
        form.appendChild(el("span", "tp-add-step", "1"));
        form.appendChild(urlIn);
        form.appendChild(go);
        form.addEventListener("submit", function (e) { e.preventDefault(); goAddUrl(); });
        bar.appendChild(form);
      } else {
        var addr = el("span", "tp-add-addr");
        addr.title = f.url;
        addr.appendChild(el("span", "tp-add-lock", "🔒"));
        addr.appendChild(el("span", "tp-add-addr-txt", f.url));
        bar.appendChild(addr);
        var nf = el("form", "tp-add-form");
        nf.appendChild(el("span", "tp-add-step", "2"));
        nf.appendChild(el("label", "tp-add-lbl", "Name this site"));
        var nameIn = el("input", "tp-add-in tp-add-name");
        nameIn.type = "text";
        nameIn.maxLength = 24;
        nameIn.placeholder = "Site name";
        nameIn.setAttribute("autocomplete", "off");
        nameIn.value = f.name || "";
        nameIn.addEventListener("input", function () { f.nameTouched = true; f.name = nameIn.value; setAddError(""); });
        var save = el("button", "tp-add-btn is-primary", "Save to Quick Launch");
        save.type = "submit";
        nf.appendChild(nameIn);
        nf.appendChild(save);
        nf.addEventListener("submit", function (e) { e.preventDefault(); saveAddFlow(); });
        bar.appendChild(nf);
      }
      var cancel = el("button", "tp-add-btn", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", function () { closeDrawer(); });
      bar.appendChild(cancel);
      drawer.appendChild(bar);
      var foot = el("div", "tp-add-foot");
      var status = el("span", "tp-add-status", !f.tabId ? "Press Enter or click Go — the site opens live below, then you name it." : "");
      foot.appendChild(status);
      foot.appendChild(el("span", "tp-add-err", f.error || ""));
      drawer.appendChild(foot);
      if (f.tabId) syncAddFlowFromState();
    }

    function renderSaveDrawer() {
      drawer.textContent = "";
      var row = el("div", "tp-ws-drawer-row");
      row.appendChild(el("span", "tp-ws-drawer-label", "Workspace layouts:"));

      var form = el("form", "tp-ws-drawer-form");
      var nameIn = el("input", "tp-ws-drawer-in");
      nameIn.placeholder = "Layout name (e.g. NY Open 3-Pane)";
      nameIn.maxLength = 40;
      var saveSub = el("button", "tp-ws-drawer-cta", "Save current");
      saveSub.type = "submit";
      form.appendChild(nameIn);
      form.appendChild(saveSub);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var nm = nameIn.value.trim() || ("Layout " + ((state.savedLayouts || []).length + 1));
        Promise.resolve(api.saveNamedLayout(nm)).then(function (r) {
          paint(r);
          renderSaveDrawer();
        }, function () {});
      });
      row.appendChild(form);

      var savedWrap = el("div", "tp-ws-saved-list");
      (state.savedLayouts || []).forEach(function (l) {
        var chip = el("div", "tp-ws-saved-chip");
        var apply = el("button", "tp-ws-saved-apply");
        apply.type = "button";
        apply.textContent = l.name + " (" + l.layout + ")";
        apply.addEventListener("click", function () {
          closeDrawer();
          Promise.resolve(api.applySavedLayout(l.id)).then(paint, function () {});
        });
        var del = el("button", "tp-ws-saved-del", "×");
        del.type = "button";
        del.title = "Delete saved layout";
        del.addEventListener("click", function () {
          Promise.resolve(api.deleteSavedLayout(l.id)).then(function (r) {
            paint(r);
            renderSaveDrawer();
          }, function () {});
        });
        chip.appendChild(apply);
        chip.appendChild(del);
        savedWrap.appendChild(chip);
      });
      if (savedWrap.childNodes.length) row.appendChild(savedWrap);

      var resetBtn = el("button", "tp-ws-drawer-pill", "Reset splits");
      resetBtn.type = "button";
      resetBtn.addEventListener("click", function () {
        liveRatios = { col: 0.56, leftRow: 0.5, rightRow: 0.5 };
        Promise.resolve(api.setRatios(liveRatios)).then(paint, function () {});
      });
      row.appendChild(resetBtn);

      var cls = el("button", "tp-ws-drawer-close", "×");
      cls.type = "button";
      cls.title = "Close";
      cls.addEventListener("click", closeDrawer);
      row.appendChild(cls);
      drawer.appendChild(row);
    }

    addBtn.addEventListener("click", function () { openAddFlow(); });

    saveBtn.addEventListener("click", function () {
      if (activeDrawer === "save") { closeDrawer(); return; }
      if (activeDrawer) closeDrawer();
      activeDrawer = "save";
      renderSaveDrawer();
      drawer.hidden = false;
      saveBtn.classList.add("is-open");
      addBtn.classList.remove("is-open");
      scheduleBoundsSync(true);
    });

    popoutBtn.addEventListener("click", function () {
      var target = state.tabs.find(function (t) { return t.id === state.activeTabId; })
        || state.tabs.find(function (t) { return !t.minimized && !t.detached; });
      if (!target) return;
      Promise.resolve(api.detachTab(target.id)).then(paint, function () {});
    });

    function syncBounds(force) {
      if (!tradeOpen || host.hidden) return;
      var map = {};
      var keys = [];
      Object.keys(stageNodesByTabId).forEach(function (tabId) {
        var node = stageNodesByTabId[tabId];
        var tab = state.tabs.find(function (t) { return t.id === tabId; });
        if (!node || !node.isConnected || !tab || tab.minimized || tab.detached || tab.error) return;
        var r = node.getBoundingClientRect();
        var rect = {
          x: Math.max(0, Math.round(r.left)),
          y: Math.max(0, Math.round(r.top)),
          width: Math.max(0, Math.round(r.width)),
          height: Math.max(0, Math.round(r.height))
        };
        if (rect.width > 0 && rect.height > 0) {
          map[tabId] = rect;
          keys.push(tabId + ":" + rect.x + "," + rect.y + "," + rect.width + "," + rect.height);
        }
      });
      var sig = keys.sort().join("|");
      if (!force && sig === lastBoundsKey) return;
      lastBoundsKey = sig;
      if (typeof api.setPanelBounds === "function") {
        Promise.resolve(api.setPanelBounds(map)).catch(function () {});
      }
    }

    function scheduleBoundsSync(force) {
      if (boundsRaf) cancelAnimationFrame(boundsRaf);
      boundsRaf = requestAnimationFrame(function () {
        boundsRaf = 0;
        syncBounds(!!force);
      });
    }

    function paintSidebar(show) {
      tradeNavItem();
      var trade = document.querySelector("#site-menu .tp-nav-trade");
      var title = document.querySelector(".topbar .app-title");
      if (show) {
        if (savedCurrent === null) {
          savedCurrent = [];
          document.querySelectorAll("#site-menu [aria-current], .topbar [aria-current]").forEach(function (n) {
            if (n !== trade) savedCurrent.push(n);
          });
        }
        document.querySelectorAll("#site-menu [aria-current], .topbar [aria-current]").forEach(function (n) {
          if (n !== trade) n.removeAttribute("aria-current");
        });
        if (trade) { trade.setAttribute("aria-current", "page"); trade.classList.add("is-active"); }
        if (title) {
          if (savedTitle === null) savedTitle = title.textContent;
          title.textContent = "Trading Workspace";
        }
      } else {
        if (trade) { trade.removeAttribute("aria-current"); trade.classList.remove("is-active"); }
        if (savedCurrent) { savedCurrent.forEach(function (n) { if (n.isConnected) n.setAttribute("aria-current", "page"); }); savedCurrent = null; }
        if (title && savedTitle !== null) { title.textContent = savedTitle; savedTitle = null; }
      }
    }

    var paneDragId = null;
    function clearPaneDropMarks() {
      grid.querySelectorAll(".tp-ws-pane.is-drop-target").forEach(function (n) { n.classList.remove("is-drop-target"); });
    }
    function swapPanels(idA, idB) {
      if (!idA || !idB || idA === idB || typeof api.swapTabs !== "function") return;
      // Keep whichever panel was active focused after the swap.
      var keepActive = state.activeTabId;
      Promise.resolve(api.swapTabs(idA, idB)).then(function (r) {
        paint(r);
        if (keepActive && state.activeTabId !== keepActive && state.tabs.some(function (t) { return t.id === keepActive; })) {
          return Promise.resolve(api.activateTab(keepActive)).then(paint, function () {});
        }
      }, function () {});
    }

    function visibleSlotCount() {
      if (state.maximizedTabId) return 1;
      if (state.layout === "single") return 1;
      if (state.layout === "two") return 2;
      if (state.layout === "four") return 4;
      return 3;
    }

    function visiblePanels() {
      if (addFlow) {
        var pv = addFlowTab();
        return pv ? [pv] : [];
      }
      if (state.maximizedTabId) {
        var m = state.tabs.find(function (t) { return t.id === state.maximizedTabId && !t.minimized; });
        return m ? [m] : [];
      }
      var activeList = state.tabs.filter(function (t) { return !t.minimized; });
      var count = visibleSlotCount();
      if (count === 1) {
        var focused = activeList.find(function (t) { return t.id === state.activeTabId; }) || activeList[0];
        return focused ? [focused] : [];
      }
      return activeList.slice(0, count);
    }

    function buildPaneCard(tab, slotIndex) {
      if (!tab) {
        var empty = el("div", "tp-ws-pane is-empty");
        var eHead = el("div", "tp-ws-pane-head");
        eHead.appendChild(el("span", "tp-ws-pane-empty-lbl", "Pane " + (slotIndex + 1)));
        empty.appendChild(eHead);
        var eBody = el("div", "tp-ws-empty-body");
        eBody.appendChild(el("p", "tp-ws-empty-title", "Add a trading platform"));
        var eGrid = el("div", "tp-ws-empty-pills");
        allPlatformChoices().slice(0, 6).forEach(function (item) {
          var b = el("button", "tp-ws-empty-pill");
          b.type = "button";
          b.appendChild(el("i", "tp-pb-badge " + item.cls, item.badge));
          b.appendChild(el("span", "", item.name));
          b.addEventListener("click", function () { openChoice(item, false); });
          eGrid.appendChild(b);
        });
        eBody.appendChild(eGrid);
        empty.appendChild(eBody);
        return empty;
      }

      var isFocused = tab.id === state.activeTabId;
      var isMax = state.maximizedTabId === tab.id;
      var pane = el("div", "tp-ws-pane" + (isFocused ? " is-focused" : "") + (tab.detached ? " is-detached" : ""));
      pane.setAttribute("data-tab-id", tab.id);

      var head = el("div", "tp-ws-pane-head");
      head.title = "Double-click to expand or restore";
      head.addEventListener("dblclick", function (e) {
        // Ignore double-clicks on header buttons (zoom +/-, refresh, etc.).
        var t = e.target;
        if (t && t.closest && t.closest("button")) return;
        e.preventDefault();
        Promise.resolve(api.toggleMaximize(tab.id)).then(paint, function () {});
      });
      head.addEventListener("mousedown", function () {
        if (state.activeTabId !== tab.id) {
          Promise.resolve(api.activateTab(tab.id)).then(paint, function () {});
        }
      });
      // Drag the header to swap this panel with another panel (2 / 3 / 4-pane modes).
      var canDragPane = !state.maximizedTabId && state.layout !== "single" && !tab.detached;
      head.setAttribute("draggable", canDragPane ? "true" : "false");
      if (canDragPane) {
        head.classList.add("is-draggable");
        head.title = "Drag to swap with another panel · Double-click to expand or restore";
      }
      head.addEventListener("dragstart", function (e) {
        var t = e.target;
        if (!canDragPane || (t && t.closest && t.closest("button, input, select"))) { e.preventDefault(); return; }
        paneDragId = tab.id;
        head.classList.add("is-drag-source");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          try { e.dataTransfer.setData("application/x-tp-panel", tab.id); e.dataTransfer.setData("text/plain", tab.id); } catch (err) {}
        }
      });
      head.addEventListener("dragend", function () {
        paneDragId = null;
        head.classList.remove("is-drag-source");
        clearPaneDropMarks();
      });
      function paneDragOver(e) {
        if (!paneDragId || paneDragId === tab.id || tab.detached) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        if (!pane.classList.contains("is-drop-target")) {
          clearPaneDropMarks();
          pane.classList.add("is-drop-target");
        }
      }
      function paneDrop(e) {
        if (!paneDragId || paneDragId === tab.id || tab.detached) return;
        e.preventDefault();
        e.stopPropagation();
        var from = paneDragId;
        paneDragId = null;
        clearPaneDropMarks();
        swapPanels(from, tab.id);
      }
      head.addEventListener("dragover", paneDragOver);
      pane.addEventListener("dragover", paneDragOver);
      head.addEventListener("dragleave", function (e) {
        if (e.relatedTarget && pane.contains(e.relatedTarget)) return;
        pane.classList.remove("is-drop-target");
      });
      head.addEventListener("drop", paneDrop);
      pane.addEventListener("drop", paneDrop);

      var left = el("div", "tp-ws-pane-left");
      var bInfo = platformBadgeInfo(tab);
      left.appendChild(el("i", "tp-pb-badge " + bInfo.cls, bInfo.text));
      left.appendChild(el("span", "tp-ws-pane-name", tab.name || tab.title || "Platform"));

      var statusCls = tab.error ? "is-err" : tab.detached ? "is-det" : tab.loading ? "is-load" : "is-ok";
      var statusText = tab.error ? "Unavailable" : tab.detached ? "Popped out" : tab.loading ? "Loading…" : "Connected";
      var status = el("span", "tp-ws-status " + statusCls);
      status.appendChild(el("i", "tp-ws-dot"));
      status.appendChild(el("span", "", statusText));
      left.appendChild(status);
      head.appendChild(left);

      var ctrls = el("div", "tp-ws-pane-ctrls");
      function ctrlBtn(txt, title, cls, fn) {
        var b = el("button", "tp-ws-ctrl" + (cls ? " " + cls : ""), txt);
        b.type = "button";
        b.title = title;
        b.setAttribute("aria-label", title);
        b.addEventListener("click", function (e) { e.stopPropagation(); fn(); });
        ctrls.appendChild(b);
        return b;
      }

      if (loginsApi) {
        var lk = loginKeyFor(tab);
        var hasLogin = loginsFor(lk).length > 0;
        var keyOpen = activeDrawer === "logins" && !!loginDrawer && loginDrawer.tabId === tab.id;
        var keyB = el("button", "tp-ws-ctrl tp-ws-pane-key" + (hasLogin ? " has-login" : "") + (keyOpen ? " is-on" : ""));
        keyB.type = "button";
        keyB.title = hasLogin ? "Saved login for " + (tab.name || "this panel") : "Save a login for " + (tab.name || "this panel");
        keyB.setAttribute("aria-label", keyB.title);
        keyB.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M10.8 12.2 20 3"/><path d="m16 7 3 3"/><path d="m14 9 2.5 2.5"/></svg>';
        keyB.addEventListener("click", function (e) { e.stopPropagation(); openLoginsDrawer(tab); });
        ctrls.appendChild(keyB);
      }

      // Panel settings & rename (gear) — directly beside the Saved Logins key.
      var gearOpen = activeDrawer === "settings" && !!panelSettings && panelSettings.tabId === tab.id;
      var gearB = el("button", "tp-ws-ctrl tp-ws-pane-gear" + (gearOpen ? " is-on" : ""));
      gearB.type = "button";
      gearB.title = "Panel settings & rename";
      gearB.setAttribute("aria-label", "Panel settings & rename");
      gearB.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
      gearB.addEventListener("click", function (e) { e.stopPropagation(); openPanelSettings({ tabId: tab.id, key: tab.platformKey || loginKeyFor(tab) }); });
      ctrls.appendChild(gearB);

      // Independent per-panel Zoom controls (50% - 150%)
      var zoomPct = Math.round((tab.zoom || 1) * 100);
      var zoomWrap = el("span", "tp-ws-zoom");
      var zOut = el("button", "tp-ws-zoom-btn", "−");
      zOut.type = "button"; zOut.title = "Zoom out"; zOut.disabled = zoomPct <= 50;
      zOut.addEventListener("click", function (e) {
        e.stopPropagation();
        Promise.resolve(api.setZoom(tab.id, Math.max(0.5, (tab.zoom || 1) - 0.1))).then(paint, function () {});
      });
      var zVal = el("button", "tp-ws-zoom-val", zoomPct + "%");
      zVal.type = "button"; zVal.title = "Reset zoom to 100%";
      zVal.addEventListener("click", function (e) {
        e.stopPropagation();
        Promise.resolve(api.setZoom(tab.id, 1)).then(paint, function () {});
      });
      var zIn = el("button", "tp-ws-zoom-btn", "+");
      zIn.type = "button"; zIn.title = "Zoom in"; zIn.disabled = zoomPct >= 150;
      zIn.addEventListener("click", function (e) {
        e.stopPropagation();
        Promise.resolve(api.setZoom(tab.id, Math.min(1.5, (tab.zoom || 1) + 0.1))).then(paint, function () {});
      });
      zoomWrap.appendChild(zOut);
      zoomWrap.appendChild(zVal);
      zoomWrap.appendChild(zIn);
      ctrls.appendChild(zoomWrap);

      ctrlBtn("↻", "Refresh " + tab.name, tab.loading ? "is-loading" : "", function () {
        Promise.resolve(api.reload(tab.id)).then(paint, function () {});
      });
      ctrlBtn("—", "Minimize " + tab.name, "", function () {
        Promise.resolve(api.toggleMinimize(tab.id)).then(paint, function () {});
      });
      ctrlBtn(isMax ? "⤡" : "⤢", isMax ? "Restore multi-pane layout" : "Maximize " + tab.name, isMax ? "is-on" : "", function () {
        Promise.resolve(api.toggleMaximize(tab.id)).then(paint, function () {});
      });
      ctrlBtn(tab.detached ? "↙" : "⧉", tab.detached ? "Bring back to workspace" : "Detach " + tab.name + " to window", "", function () {
        var p = tab.detached ? api.reattachTab(tab.id) : api.detachTab(tab.id);
        Promise.resolve(p).then(paint, function () {});
      });
      ctrlBtn("×", "Close " + tab.name, "is-close", function () {
        Promise.resolve(api.closeTab(tab.id)).then(paint, function () {});
      });

      head.appendChild(ctrls);
      pane.appendChild(head);

      var stage = el("div", "tp-ws-pane-stage");
      stageNodesByTabId[tab.id] = stage;

      if (tab.error && !tab.detached) {
        var card = el("div", "tp-pb-card");
        var inner = el("div", "tp-pb-card-inner");
        inner.appendChild(el("h3", "", tab.name + " couldn't load inside TradePortal"));
        inner.appendChild(el("p", "tp-pb-card-desc", (tab.error.description || "Embedding was blocked or connection failed.") + " (" + tab.error.code + ")"));
        var acts = el("div", "tp-pb-card-actions");
        var rBtn = el("button", "tp-pb-cta is-secondary", "Retry");
        rBtn.type = "button";
        rBtn.addEventListener("click", function () { Promise.resolve(api.reload(tab.id)).then(paint, function () {}); });
        var eBtn = el("button", "tp-pb-cta is-primary", "Open in External Browser ↗");
        eBtn.type = "button";
        eBtn.addEventListener("click", function () { Promise.resolve(api.openExternal(tab.id)).catch(function () {}); });
        acts.appendChild(rBtn);
        acts.appendChild(eBtn);
        inner.appendChild(acts);
        card.appendChild(inner);
        stage.appendChild(card);
      } else if (tab.detached) {
        var dCard = el("div", "tp-pb-card");
        var dInner = el("div", "tp-pb-card-inner");
        dInner.appendChild(el("h3", "", tab.name + " is open in a separate window"));
        dInner.appendChild(el("p", "tp-pb-card-desc", "Your live session stays synced. Focus it or bring it right back into this pane."));
        var dActs = el("div", "tp-pb-card-actions");
        var fBtn = el("button", "tp-pb-cta is-secondary", "Focus Window");
        fBtn.type = "button";
        fBtn.addEventListener("click", function () { Promise.resolve(api.activateTab(tab.id)).then(paint, function () {}); });
        var bBtn = el("button", "tp-pb-cta is-primary", "↙ Bring Back");
        bBtn.type = "button";
        bBtn.addEventListener("click", function () { Promise.resolve(api.reattachTab(tab.id)).then(paint, function () {}); });
        dActs.appendChild(fBtn);
        dActs.appendChild(bBtn);
        dInner.appendChild(dActs);
        dCard.appendChild(dInner);
        stage.appendChild(dCard);
      }

      pane.appendChild(stage);
      return pane;
    }

    function makeSplitter(axis, ratioKey, containerEl, firstEl, secondEl) {
      var sp = el("div", "tp-ws-split " + (axis === "v" ? "is-v" : "is-h"));
      sp.setAttribute("role", "separator");
      sp.setAttribute("aria-orientation", axis === "v" ? "vertical" : "horizontal");
      sp.addEventListener("pointerdown", function (e) {
        e.preventDefault();
        sp.classList.add("is-dragging");
        if (sp.setPointerCapture) { try { sp.setPointerCapture(e.pointerId); } catch (err) {} }
        var box = containerEl.getBoundingClientRect();
        var total = axis === "v" ? box.width : box.height;
        var minPx = axis === "v" ? MIN_PANE_W : MIN_PANE_H;

        function onMove(ev) {
          if (total <= 0) return;
          var pos = axis === "v" ? (ev.clientX - box.left) : (ev.clientY - box.top);
          var clampedPx = Math.max(minPx, Math.min(total - minPx, pos));
          var ratio = Math.max(0.2, Math.min(0.8, clampedPx / total));
          liveRatios[ratioKey] = Math.round(ratio * 1000) / 1000;
          firstEl.style.flex = liveRatios[ratioKey] + " 1 0%";
          secondEl.style.flex = (1 - liveRatios[ratioKey]) + " 1 0%";
          scheduleBoundsSync(true);
        }
        function onUp() {
          sp.classList.remove("is-dragging");
          sp.removeEventListener("pointermove", onMove);
          sp.removeEventListener("pointerup", onUp);
          sp.removeEventListener("pointercancel", onUp);
          Promise.resolve(api.setRatios(liveRatios)).catch(function () {});
        }
        sp.addEventListener("pointermove", onMove);
        sp.addEventListener("pointerup", onUp);
        sp.addEventListener("pointercancel", onUp);
      });
      sp.title = "Double-click to reset to an even split";
      sp.addEventListener("dblclick", function (e) {
        e.preventDefault();
        // Autosize: reset this split back to an even 50/50.
        liveRatios[ratioKey] = 0.5;
        firstEl.style.flex = "0.5 1 0%";
        secondEl.style.flex = "0.5 1 0%";
        scheduleBoundsSync(true);
        Promise.resolve(api.setRatios({
          col: liveRatios.col, leftRow: liveRatios.leftRow, rightRow: liveRatios.rightRow
        })).catch(function () {});
      });
      return sp;
    }

    function renderGrid() {
      var panels = visiblePanels();
      var mode = addFlow ? "single" : (state.maximizedTabId ? "single" : state.layout);
      var sig = (addFlow ? "ADD|" : "") + mode + "|" + (state.maximizedTabId || "") + "|" + (state.activeTabId || "") + "|" +
        panels.map(function (t) {
          return t.id + ":" + (t.loading ? 1 : 0) + ":" + (t.detached ? 1 : 0) + ":" + (t.error ? t.error.code : 0) + ":" + Math.round((t.zoom || 1) * 100);
        }).join(",") + "|L:" + savedLoginKeysSig() + "|D:" + (activeDrawer === "logins" && loginDrawer ? loginDrawer.tabId : "") + "|S:" + (activeDrawer === "settings" && panelSettings ? (panelSettings.tabId || "ql") : "");

      // Avoid rebuilding DOM if only ratios changed on disk while same panels are mounted
      if (sig === lastGridSig && grid.childNodes.length) {
        scheduleBoundsSync(false);
        return;
      }
      lastGridSig = sig;
      stageNodesByTabId = {};
      grid.textContent = "";

      if (addFlow && !panels.length) {
        var ph = el("div", "tp-ws-pane is-empty tp-add-placeholder");
        ph.style.flex = "1 1 0%"; // full-width Add stage (no leftover column width)
        var phHead = el("div", "tp-ws-pane-head");
        phHead.appendChild(el("span", "tp-ws-pane-empty-lbl", addFlow.busy ? "Opening…" : "New platform"));
        ph.appendChild(phHead);
        var phBody = el("div", "tp-ws-empty-body");
        phBody.appendChild(el("p", "tp-ws-empty-title", addFlow.busy ? "Opening the site…" : "Type a website address above and press Enter"));
        phBody.appendChild(el("p", "tp-add-placeholder-sub", "The page loads live here. Once it opens, give it a name and click Save to Quick Launch."));
        ph.appendChild(phBody);
        grid.appendChild(ph);
      } else if (mode === "single") {
        var p0 = buildPaneCard(panels[0] || null, 0);
        p0.style.flex = "1 1 0%";
        grid.appendChild(p0);
      } else if (mode === "two") {
        var row2 = el("div", "tp-ws-row");
        var c0 = buildPaneCard(panels[0] || null, 0);
        var c1 = buildPaneCard(panels[1] || null, 1);
        c0.style.flex = liveRatios.col + " 1 0%";
        c1.style.flex = (1 - liveRatios.col) + " 1 0%";
        row2.appendChild(c0);
        row2.appendChild(makeSplitter("v", "col", row2, c0, c1));
        row2.appendChild(c1);
        grid.appendChild(row2);
      } else if (mode === "three") {
        // Photo 3 exact layout: 1 tall left pane + 2 stacked right panes
        var row3 = el("div", "tp-ws-row");
        var leftPane = buildPaneCard(panels[0] || null, 0);
        var rightCol = el("div", "tp-ws-col");
        var rTop = buildPaneCard(panels[1] || null, 1);
        var rBot = buildPaneCard(panels[2] || null, 2);
        leftPane.style.flex = liveRatios.col + " 1 0%";
        rightCol.style.flex = (1 - liveRatios.col) + " 1 0%";
        rTop.style.flex = liveRatios.rightRow + " 1 0%";
        rBot.style.flex = (1 - liveRatios.rightRow) + " 1 0%";
        rightCol.appendChild(rTop);
        rightCol.appendChild(makeSplitter("h", "rightRow", rightCol, rTop, rBot));
        rightCol.appendChild(rBot);
        row3.appendChild(leftPane);
        row3.appendChild(makeSplitter("v", "col", row3, leftPane, rightCol));
        row3.appendChild(rightCol);
        grid.appendChild(row3);
      } else {
        // 4 panes: 2x2 grid with independent left/right horizontal dividers and center vertical divider
        var row4 = el("div", "tp-ws-row");
        var lCol = el("div", "tp-ws-col");
        var rCol = el("div", "tp-ws-col");
        var p00 = buildPaneCard(panels[0] || null, 0);
        var p10 = buildPaneCard(panels[2] || null, 2);
        var p01 = buildPaneCard(panels[1] || null, 1);
        var p11 = buildPaneCard(panels[3] || null, 3);
        lCol.style.flex = liveRatios.col + " 1 0%";
        rCol.style.flex = (1 - liveRatios.col) + " 1 0%";
        p00.style.flex = liveRatios.leftRow + " 1 0%";
        p10.style.flex = (1 - liveRatios.leftRow) + " 1 0%";
        p01.style.flex = liveRatios.rightRow + " 1 0%";
        p11.style.flex = (1 - liveRatios.rightRow) + " 1 0%";
        lCol.appendChild(p00);
        lCol.appendChild(makeSplitter("h", "leftRow", lCol, p00, p10));
        lCol.appendChild(p10);
        rCol.appendChild(p01);
        rCol.appendChild(makeSplitter("h", "rightRow", rCol, p01, p11));
        rCol.appendChild(p11);
        row4.appendChild(lCol);
        row4.appendChild(makeSplitter("v", "col", row4, lCol, rCol));
        row4.appendChild(rCol);
        grid.appendChild(row4);
      }

      scheduleBoundsSync(true);
    }


    // ---- Customizable Quick Launch (ordered, drag-to-reorder; first 4 = layout priority) ----
    var QUICK_LAUNCH_KEY = "tp-quick-launch-v1";
    var QUICK_PRIORITY_SLOTS = 4;
    var BUILTIN_KEYS = DEFAULT_PLATFORMS.map(function (p) { return p.id; });
    var qlDragKey = null;
    var qlSuppressClick = false;
    var dockDragging = false;

    function builtinChoice(key) {
      var p = DEFAULT_PLATFORMS.find(function (x) { return x.id === key; });
      if (!p) return null;
      return { key: p.id, name: p.name, url: p.action === "topstepx" ? TOPSTEPX_LOGIN : p.url, custom: false };
    }
    function defaultQuickLaunch() {
      return BUILTIN_KEYS.map(builtinChoice);
    }
    function hostSlug(url) {
      try {
        var h = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
        return h.replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "custom";
      } catch (e) { return "custom"; }
    }
    function savedCustomPlatforms() {
      var arr = readJSON(PLATFORMS_KEY);
      return Array.isArray(arr) ? arr : [];
    }
    // Stable partition key for a new custom site, derived from its host (persist:platform-<slug>).
    function stableCustomKey(url, taken) {
      var base = hostSlug(url);
      if (BUILTIN_KEYS.indexOf(base) !== -1 || base === "topstep") base = base + "-site";
      var key = base, n = 2;
      while (taken.indexOf(key) !== -1) { key = base.slice(0, 36) + "-" + n; n++; }
      return key;
    }
    function addCustomPlatform(nm, safe) {
      var list = savedCustomPlatforms();
      var taken = BUILTIN_KEYS.concat(list.map(function (c, i) { return customPlatformKey(c, i); }));
      loadQuickLaunch().forEach(function (q) { if (taken.indexOf(q.key) === -1) taken.push(q.key); });
      var key = stableCustomKey(safe, taken);
      list.push({ name: nm, url: safe, key: key });
      writeJSON(PLATFORMS_KEY, list);
      addToQuickLaunch({ key: key, name: nm, url: safe, custom: true });
      return { platformKey: key, name: nm, url: safe };
    }
    function loadQuickLaunch() {
      var saved = readJSON(QUICK_LAUNCH_KEY);
      var out = [], seen = {};
      function push(item) {
        if (!item || seen[item.key]) return;
        seen[item.key] = true;
        out.push(item);
      }
      if (saved && Array.isArray(saved.items)) {
        saved.items.forEach(function (it) {
          if (!it || typeof it.key !== "string") return;
          if (BUILTIN_KEYS.indexOf(it.key) !== -1) { push(builtinChoice(it.key)); return; }
          var url = safeHttps(it.url);
          if (it.custom && url && typeof it.name === "string" && it.name.trim() && /^[a-z0-9-]{1,40}$/.test(it.key)) {
            push({ key: it.key, name: it.name.trim().slice(0, 24), url: url, custom: true });
          }
        });
        // Built-ins are protected: re-add any missing default at the end.
        BUILTIN_KEYS.forEach(function (k) { push(builtinChoice(k)); });
        // Custom shortcuts saved elsewhere (e.g. Dashboard "+ Add") join the dock unless removed.
        var removed = Array.isArray(saved.removed) ? saved.removed : [];
        savedCustomPlatforms().forEach(function (c, idx) {
          if (!c || !c.name || !safeHttps(c.url)) return;
          var k = customPlatformKey(c, idx);
          if (removed.indexOf(k) !== -1) return;
          push({ key: k, name: String(c.name).slice(0, 24), url: safeHttps(c.url), custom: true });
        });
        return out; // labels applied by the loadQuickLaunch wrapper
      }
      defaultQuickLaunch().forEach(push);
      savedCustomPlatforms().forEach(function (c, idx) {
        if (c && c.name && safeHttps(c.url)) push({ key: customPlatformKey(c, idx), name: String(c.name).slice(0, 24), url: safeHttps(c.url), custom: true });
      });
      return out;
    }
    var _loadQuickLaunchRaw = loadQuickLaunch;
    loadQuickLaunch = function () {
      var labels = loadQuickLabels();
      return _loadQuickLaunchRaw().map(function (q) {
        q.origName = q.name;
        if (labels[q.key]) q.name = labels[q.key];
        return q;
      });
    };

    // ---- Custom Quick Launch / panel display names (built-in + custom), keyed by platform key ----
    // Keys/URLs never change, so Saved Logins, hotkeys and sessions stay bound to the same site.
    var QUICK_LABELS_KEY = "tp-quick-launch-labels-v1";
    var DISPLAY_NAME_MAX = 24;
    function loadQuickLabels() {
      var raw = readJSON(QUICK_LABELS_KEY);
      var out = {};
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        Object.keys(raw).forEach(function (k) {
          if (!/^[a-z0-9-]{1,40}$/.test(k) || typeof raw[k] !== "string") return;
          var n = raw[k].trim().replace(/\s+/g, " ").slice(0, DISPLAY_NAME_MAX);
          if (n) out[k] = n;
        });
      }
      return out;
    }
    function cleanDisplayName(v) { return String(v || "").trim().replace(/\s+/g, " ").slice(0, DISPLAY_NAME_MAX); }
    function defaultNameForKey(key, tab) {
      var b = builtinChoice(key);
      if (b) return b.name;
      var raw = _loadQuickLaunchRaw().find(function (q) { return q.key === key; });
      if (raw) return raw.name;
      var list = savedCustomPlatforms();
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].name && customPlatformKey(list[i], i) === key) return String(list[i].name).slice(0, 24);
      }
      return (tab && (tab.name || tab.title)) || "Platform";
    }
    function urlForKey(key, tab) {
      var b = builtinChoice(key);
      if (b) return b.url;
      var q = _loadQuickLaunchRaw().find(function (x) { return x.key === key; });
      return (q && q.url) || (tab && (tab.url || tab.initialUrl)) || "";
    }
    function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; } }
    // Rename (or reset when name is empty/default) a platform everywhere: label store, open panels, dock.
    function setPlatformDisplayName(key, name, tab) {
      var labels = loadQuickLabels();
      var def = defaultNameForKey(key, tab);
      var clean = cleanDisplayName(name);
      if (!clean) return { ok: false, error: "Enter a name." };
      if (clean === def) delete labels[key]; else labels[key] = clean;
      writeJSON(QUICK_LABELS_KEY, labels);
      return { ok: true, name: clean === def ? def : clean };
    }
    function resetPlatformDisplayName(key, tab) {
      var labels = loadQuickLabels();
      delete labels[key];
      writeJSON(QUICK_LABELS_KEY, labels);
      return defaultNameForKey(key, tab);
    }
    function renameOpenTabsForKey(key, name, extraTabId) {
      var ids = (state.tabs || []).filter(function (t) { return t.platformKey === key && t.name !== name; }).map(function (t) { return t.id; });
      if (extraTabId && ids.indexOf(extraTabId) === -1) {
        var et = (state.tabs || []).find(function (t) { return t.id === extraTabId; });
        if (et && et.name !== name) ids.push(extraTabId);
      }
      if (typeof api.renameTab !== "function" || !ids.length) {
        lastGridSig = ""; renderGrid(); renderDock();
        return Promise.resolve();
      }
      return Promise.all(ids.map(function (id) { return Promise.resolve(api.renameTab(id, name)).catch(function () { return null; }); })).then(function (rs) {
        var last = null;
        rs.forEach(function (r) { if (r && (r.state || Array.isArray(r.tabs))) last = r; });
        lastGridSig = "";
        if (last) paint(last); else { renderGrid(); renderDock(); }
      });
    }
    // Restored / reopened panels pick up the persisted custom display name.
    var nameSyncInFlight = {};
    function syncOpenTabNames() {
      if (typeof api.renameTab !== "function") return;
      var labels = loadQuickLabels();
      (state.tabs || []).forEach(function (t) {
        var want = t.platformKey && labels[t.platformKey];
        if (!want || t.name === want || nameSyncInFlight[t.id] === want) return;
        nameSyncInFlight[t.id] = want;
        Promise.resolve(api.renameTab(t.id, want)).then(function (r) {
          delete nameSyncInFlight[t.id];
          if (r && r.ok !== false) { lastGridSig = ""; paint(r); }
        }, function () { delete nameSyncInFlight[t.id]; });
      });
    }
    function saveQuickLaunch(items, removed) {
      var prev = readJSON(QUICK_LAUNCH_KEY);
      var rem = removed || (prev && Array.isArray(prev.removed) ? prev.removed : []);
      writeJSON(QUICK_LAUNCH_KEY, {
        items: items.map(function (q) { return { key: q.key, name: q.origName || q.name, url: q.url, custom: !!q.custom }; }),
        removed: rem
      });
    }
    function addToQuickLaunch(item) {
      var items = loadQuickLaunch();
      var prev = readJSON(QUICK_LAUNCH_KEY);
      var rem = (prev && Array.isArray(prev.removed) ? prev.removed : []).filter(function (k) { return k !== item.key; });
      if (!items.some(function (q) { return q.key === item.key; })) items.push(item);
      saveQuickLaunch(items, rem);
    }
    function removeQuickLaunchItem(key) {
      var items = loadQuickLaunch();
      var target = items.find(function (q) { return q.key === key; });
      if (!target || !target.custom) return; // built-ins stay (protected)
      var prev = readJSON(QUICK_LAUNCH_KEY);
      var rem = (prev && Array.isArray(prev.removed) ? prev.removed : []).slice();
      if (rem.indexOf(key) === -1) rem.push(key);
      saveQuickLaunch(items.filter(function (q) { return q.key !== key; }), rem);
      renderDock();
    }
    function quickLaunchChoice(q) {
      var b = builtinChoice(q.key);
      var badge = b ? DEFAULT_PLATFORMS.find(function (p) { return p.id === q.key; }) : null;
      return {
        platformKey: q.key,
        name: q.name,
        url: q.url,
        badge: badge ? badge.badge : String(q.name || "P").slice(0, 2).toUpperCase(),
        cls: badge ? badge.cls : "pl-custom"
      };
    }

    // Map the Quick Launch order onto the open panels: first 4 on the left fill slots 1-4.
    function applyQuickLaunchOrder(items) {
      if (typeof api.reorderTabs !== "function") return Promise.resolve(null);
      var used = {}, ids = [];
      items.forEach(function (q) {
        var t = state.tabs.find(function (x) { return !used[x.id] && x.platformKey === q.key; });
        if (t) { used[t.id] = true; ids.push(t.id); }
      });
      if (ids.length < 2) return Promise.resolve(null);
      var current = state.tabs.map(function (t) { return t.id; });
      var want = ids.concat(current.filter(function (id) { return ids.indexOf(id) === -1; }));
      if (want.join(",") === current.join(",")) return Promise.resolve(null);
      return Promise.resolve(api.reorderTabs(ids)).then(paint, function () {});
    }

    function clearDockDropMarks() {
      dock.querySelectorAll(".is-drop-before, .is-drop-after").forEach(function (n) {
        n.classList.remove("is-drop-before", "is-drop-after");
      });
    }

    function moveQuickLaunchItem(fromKey, toKey, after) {
      var items = loadQuickLaunch();
      var from = items.findIndex(function (q) { return q.key === fromKey; });
      if (from < 0) return;
      var moved = items.splice(from, 1)[0];
      var to = toKey === null ? items.length : items.findIndex(function (q) { return q.key === toKey; });
      if (to < 0) to = items.length;
      else if (after) to += 1;
      items.splice(to, 0, moved);
      saveQuickLaunch(items);
      renderDock();
      applyQuickLaunchOrder(items);
    }

    function wireDockDrag(node, key) {
      node.setAttribute("draggable", "true");
      node.addEventListener("dragstart", function (e) {
        if (e.target && e.target.closest && e.target.closest(".tp-ws-dock-remove, .tp-ws-dock-edit")) { e.preventDefault(); return; }
        qlDragKey = key;
        dockDragging = true;
        node.classList.add("is-dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          try { e.dataTransfer.setData("application/x-tp-quick-launch", key); e.dataTransfer.setData("text/plain", key); } catch (err) {}
        }
      });
      node.addEventListener("dragend", function () {
        qlDragKey = null;
        dockDragging = false;
        node.classList.remove("is-dragging");
        clearDockDropMarks();
        qlSuppressClick = true;
        setTimeout(function () { qlSuppressClick = false; }, 0);
      });
      node.addEventListener("dragover", function (e) {
        if (!qlDragKey || qlDragKey === key) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        var r = node.getBoundingClientRect();
        var after = e.clientX > r.left + r.width / 2;
        clearDockDropMarks();
        node.classList.add(after ? "is-drop-after" : "is-drop-before");
      });
      node.addEventListener("dragleave", function () {
        node.classList.remove("is-drop-before", "is-drop-after");
      });
      node.addEventListener("drop", function (e) {
        if (!qlDragKey || qlDragKey === key) return;
        e.preventDefault();
        e.stopPropagation();
        var r = node.getBoundingClientRect();
        var after = e.clientX > r.left + r.width / 2;
        var from = qlDragKey;
        qlDragKey = null;
        clearDockDropMarks();
        moveQuickLaunchItem(from, key, after);
      });
    }

    function renderDock() {
      if (dockDragging) return; // don't rebuild the dock mid-drag
      dock.textContent = "";
      var lbl = el("span", "tp-ws-dock-label");
      lbl.insertAdjacentHTML("afterbegin", WS_ICON.rocket);
      lbl.appendChild(el("span", "", "Quick Launch"));
      lbl.title = "Drag to reorder. The first 4 on the left fill panels 1–4.";
      dock.appendChild(lbl);
      dock.appendChild(el("span", "tp-ws-dock-sep"));

      var pills = el("div", "tp-ws-dock-pills");
      var items = loadQuickLaunch();
      items.forEach(function (q, idx) {
        var item = quickLaunchChoice(q);
        var existing = state.tabs.find(function (t) { return t.platformKey === item.platformKey; });
        var priority = idx < QUICK_PRIORITY_SLOTS;
        var cls = "tp-ws-dock-pill" + (existing ? (existing.minimized ? " is-min" : " is-open") : "") +
          (priority ? " is-priority" : " is-extra") + (q.custom ? " is-custom" : "");
        var b = el("button", cls);
        b.type = "button";
        b.setAttribute("data-ql-key", q.key);
        var base = existing ? (existing.minimized ? "Restore minimized " + item.name : "Focus " + item.name) : ("Open " + item.name);
        b.title = base + (priority ? " · Panel slot " + (idx + 1) : "") + " · Drag to reorder · Double-click or right-click to rename";
        if (priority) {
          var slot = el("span", "tp-ws-dock-slot", String(idx + 1));
          slot.title = "Panel slot " + (idx + 1);
          b.appendChild(slot);
        }
        b.appendChild(el("i", "tp-pb-badge " + item.cls, item.badge));
        b.appendChild(el("span", "", item.name));
        if (existing && existing.minimized) b.appendChild(el("span", "tp-ws-dock-min", "Minimized"));
        var ed = el("span", "tp-ws-dock-edit", "✎");
        ed.title = "Rename " + item.name;
        ed.setAttribute("role", "button");
        ed.setAttribute("aria-label", "Rename " + item.name);
        ed.addEventListener("click", function (e) {
          e.stopPropagation();
          e.preventDefault();
          openPanelSettings({ tabId: null, key: q.key, fromQuickLaunch: true });
        });
        ed.addEventListener("dblclick", function (e) { e.stopPropagation(); e.preventDefault(); });
        b.appendChild(ed);
        if (q.custom) {
          var rm = el("span", "tp-ws-dock-remove", "×");
          rm.title = "Remove " + item.name + " from Quick Launch";
          rm.setAttribute("role", "button");
          rm.addEventListener("click", function (e) {
            e.stopPropagation();
            e.preventDefault();
            removeQuickLaunchItem(q.key);
          });
          b.appendChild(rm);
        }
        b.addEventListener("click", function (e) {
          if (qlSuppressClick) return;
          if (e && e.detail > 1) return; // second click of a double-click (rename) — don't re-switch
          // Move the clicked platform into the active panel's slot.
          openChoice(item, false, true);
        });
        b.addEventListener("dblclick", function (e) {
          e.preventDefault();
          e.stopPropagation();
          if (qlSuppressClick) return;
          openPanelSettings({ tabId: null, key: q.key, fromQuickLaunch: true });
        });
        b.addEventListener("contextmenu", function (e) {
          e.preventDefault();
          e.stopPropagation();
          openPanelSettings({ tabId: null, key: q.key, fromQuickLaunch: true });
        });
        wireDockDrag(b, q.key);
        pills.appendChild(b);
        if (idx === QUICK_PRIORITY_SLOTS - 1) {
          var div = el("span", "tp-ws-dock-priority-div");
          div.title = "The first 4 on the left fill panels 1–4";
          div.appendChild(el("span", "", "1–4"));
          pills.appendChild(div);
        }
      });

      var addPill = el("button", "tp-ws-dock-pill tp-ws-dock-add", "+ Add");
      addPill.type = "button";
      addPill.title = "Add a platform to Quick Launch";
      addPill.addEventListener("click", function () {
        if (activeDrawer === "add") { closeDrawer(); return; }
        openAddFlow();
        return;
        drawer.hidden = false;
        addBtn.classList.add("is-open");
        saveBtn.classList.remove("is-open");
        scheduleBoundsSync(true);
      });
      // Dropping a dragged pill on "+ Add" moves it to the end of the dock.
      addPill.addEventListener("dragover", function (e) {
        if (!qlDragKey) return;
        e.preventDefault();
        clearDockDropMarks();
        addPill.classList.add("is-drop-before");
      });
      addPill.addEventListener("dragleave", function () { addPill.classList.remove("is-drop-before"); });
      addPill.addEventListener("drop", function (e) {
        if (!qlDragKey) return;
        e.preventDefault();
        e.stopPropagation();
        var from = qlDragKey;
        qlDragKey = null;
        clearDockDropMarks();
        moveQuickLaunchItem(from, null, false);
      });
      pills.appendChild(addPill);

      var hkToggle = el("button", "tp-ws-dock-pill tp-oh-dock-toggle" + (hotkeysVisible ? " is-open" : ""));
      hkToggle.type = "button";
      hkToggle.title = hotkeysVisible ? "Hide the Order Hotkeys bar" : "Show the Order Hotkeys bar";
      hkToggle.setAttribute("aria-pressed", hotkeysVisible ? "true" : "false");
      hkToggle.appendChild(el("i", "tp-oh-dock-ico", "⌨"));
      hkToggle.appendChild(el("span", "", "Hotkeys"));
      hkToggle.addEventListener("click", function () { setHotkeysVisible(!hotkeysVisible); });
      pills.appendChild(hkToggle);
      dock.appendChild(pills);
    }

    function paint(next) {
      if (next && typeof next === "object") {
        var s = next.state && typeof next.state === "object" ? next.state : next;
        if (Array.isArray(s.tabs)) {
          // Native snapshots may arrive both as an IPC response and as a
          // broadcast. Never let a stale open snapshot undo a newer hide.
          if (Number.isInteger(s.revision)) {
            if (s.revision < lastStateRevision) return;
            lastStateRevision = s.revision;
          }
          var prevActive = state.activeTabId;
          state = {
            tabs: s.tabs,
            activeTabId: s.activeTabId || null,
            maximized: !!s.maximized,
            maximizedTabId: s.maximizedTabId || null,
            workspaceVisible: !!s.workspaceVisible,
            layout: s.layout || state.layout || "three",
            ratios: s.ratios || state.ratios,
            savedLayouts: Array.isArray(s.savedLayouts) ? s.savedLayouts : state.savedLayouts
          };
          if (state.ratios) liveRatios = { col: state.ratios.col, leftRow: state.ratios.leftRow, rightRow: state.ratios.rightRow };
          if (!leavingTrade && state.workspaceVisible && (state.activeTabId !== prevActive || !tradeOpen)) setTradeOpen(true);
        }
      }

      var show = tradeOpen;
      host.hidden = !show;
      root.classList.toggle("tp-browser-active", show);
      paintSidebar(show);
      if (!show) { lastBoundsKey = ""; lastGridSig = ""; return; }

      Object.keys(layoutButtons).forEach(function (k) {
        layoutButtons[k].classList.toggle("is-active", !state.maximizedTabId && state.layout === k);
      });
      popoutBtn.disabled = !state.tabs.some(function (t) { return !t.minimized && !t.detached; });

      if (addFlow) syncAddFlowFromState();
      if (activeDrawer === "settings" && panelSettings && panelSettings.tabId && !state.tabs.some(function (t) { return t.id === panelSettings.tabId; })) closeDrawer();
      syncOpenTabNames();
      renderGrid();
      renderDock();
      renderHotkeys();
    }

    function enter() {
      setTradeOpen(true);
      Promise.resolve(api.showWorkspace()).then(paint, function () { paint(); });
    }
    async function leave() {
      // Always ask the native host to hide. The local snapshot may still
      // describe the state before the workspace finished opening.
      leavingTrade = true;
      setTradeOpen(false);
      closeDrawer();
      paint();
      try {
        var result = await api.hideTabs();
        if (!result || result.ok === false) throw new Error("Could not hide trading workspace.");
        setTradeOpen(false);
        paint(result);
        setExportGuide(null);
      } catch (err) {
        // A failed IPC must not pretend the broker web contents were hidden.
        setTradeOpen(true);
        paint();
        throw err;
      } finally { leavingTrade = false; }
    }
    tradeWorkspace = { enter: enter, leave: leave, isOpen: function () { return tradeOpen; } };

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(function () { scheduleBoundsSync(false); }).observe(grid);
    }
    window.addEventListener("resize", function () { scheduleBoundsSync(true); });
    if (typeof MutationObserver === "function") {
      var mo = new MutationObserver(function () { scheduleBoundsSync(true); });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    }

    document.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest(".tp-nav-trade")) return;
      var link = t.closest("#site-menu a[href], #site-menu button.menu-btn, .topbar a[href], .tp-search-item, .tp-side-util[href]");
      if (!link) return;
      if (tradeOpen) setTradeOpen(false);
      setExportGuide(null);
      closeDrawer();
      if (state.workspaceVisible || state.activeTabId) Promise.resolve(api.hideTabs()).catch(function () {});
    }, true);

    if (typeof api.onState === "function") api.onState(paint);
    Promise.resolve(api.getState()).then(function (st) {
      var s = st && st.state ? st.state : st;
      if (!tradeOpen && s && s.workspaceVisible) {
        return Promise.resolve(api.hideTabs()).then(paint, function () {});
      }
      if (tradeOpen) {
        return Promise.resolve(api.showWorkspace()).then(paint, function () { paint(st); });
      }
      paint(st);
    }, function () {});
    tradeNavItem();
  }

  function boot() {
    try { brand(); } catch (e) {}
    try { topbar(); } catch (e) {}
    try { sidebarUtils(); } catch (e) {}
    try { dashboard(); } catch (e) {}
    try { dashboardLayout(); } catch (e) {}
    try {
      if (sessionStorage.getItem("tp-open-econ-cal") === "1") {
        sessionStorage.removeItem("tp-open-econ-cal");
        var tries2 = 0;
        var t2 = setInterval(function () {
          var card = document.querySelector(".tp-cc-cal");
          if (card) { try { card.scrollIntoView({ block: "start" }); } catch (x) {} }
          if (card || ++tries2 > 20) clearInterval(t2);
        }, 250);
      }
    } catch (e) {}
    try { journalImport(); } catch (e) {}
    try { updaterUI(); } catch (e) {}
    try { platformBrowserUI(); } catch (e) {}
    try { tradeNavItem(); } catch (e) {}
    try { sidebarLabels(); } catch (e) {}
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      brand(); sidebarUtils(); journalImport(); updaterUI(); tradeNavItem(); sidebarLabels();
      if (tries > 20) clearInterval(t);
    }, 250);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();

  window.TPDesktop = {
    watchlistSymbols: { resolveLocal: resolveLocalSymbol, resolve: resolveSymbolAsync, search: searchSymbolsAsync, stored: storedSymbol },
    TOPSTEPX_LOGIN: TOPSTEPX_LOGIN,
    stats: stats,
    trades: trades,
    openTopstepX: openTopstepX,
    futuresMarketStatus: futuresMarketStatus,
    upcomingMacroEvents: upcomingMacroEvents,
    todayMacroAlert: todayMacroAlert,
    macroSchedule: MACRO_SCHEDULE
  };
})();
