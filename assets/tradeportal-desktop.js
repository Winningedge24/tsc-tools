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
  var TV_MODE_KEY = "tp-chart-mode-v1";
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

  /* ---------- Upcoming US Macro Dates (live-filtered in PT) ---------- */
  function upcomingMacroEvents(now) {
    var base = now || new Date();
    var events = [
      // Scheduled 2026-2027 key US macro releases (UTC timestamps, rendered in PT)
      { utc: "2026-12-24T13:30:00Z", name: "Initial Jobless Claims", impact: "Med" },
      { utc: "2027-01-08T13:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-01-13T13:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-01-14T13:30:00Z", name: "PPI & Retail Sales", impact: "Med" },
      { utc: "2027-01-27T19:00:00Z", name: "FOMC Rate Decision", impact: "High" },
      { utc: "2027-01-28T13:30:00Z", name: "US GDP Advance (Q4)", impact: "High" },
      { utc: "2027-01-29T13:30:00Z", name: "Core PCE Price Index", impact: "High" },
      { utc: "2027-02-05T13:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-02-10T13:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-03-05T13:30:00Z", name: "Non-Farm Payrolls (NFP)", impact: "High" },
      { utc: "2027-03-10T12:30:00Z", name: "CPI Inflation Report", impact: "High" },
      { utc: "2027-03-17T18:00:00Z", name: "FOMC Rate Decision", impact: "High" }
    ];
    // Also synthesize the next 2 Thursdays' Initial Jobless Claims (8:30 AM ET -> 13:30 UTC winter / 12:30 UTC summer)
    var probe = new Date(base.getTime());
    for (var i = 1; i <= 7; i++) {
      probe = new Date(base.getTime() + i * 86400000);
      if (probe.getUTCDay() === 4) {
        var iso = probe.toISOString().slice(0, 10) + "T13:30:00Z";
        if (!events.some(function (ev) { return ev.name === "Initial Jobless Claims" && new Date(ev.utc).getTime() > base.getTime(); })) {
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
    symbols.forEach(function (s) { var n = normalizeSymbol(s); if (n && list.indexOf(n) < 0) list.push(n); });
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
        return { id: "custom-" + idx, name: c.name, badge: String(c.name).slice(0, 2).toUpperCase(), cls: "pl-custom", url: c.url, custom: true };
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
            list.push({ name: nm, url: safe });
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
        var clean = saved.filter(function (x) { return x && typeof x.s === "string" && normalizeSymbol(x.s); }).map(function (x) {
          var s = normalizeSymbol(x.s);
          return { s: s, d: (x.d || defaultLabel(s)).trim() };
        });
        if (clean.length) return clean;
      }
      return DEFAULT_WATCHLIST.slice();
    }
    var watchlist = loadWatchlist();
    var wlCols = normalizeColumns(readJSON(WL_COLS_KEY));
    var savedChart = normalizeSymbol(readJSON(CHART_SYM_KEY));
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
      var s = normalizeSymbol(sym);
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
      if (typeof renderChartMode === "function") renderChartMode();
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
    // Public | My TradingView segmented toggle (desktop only, persisted)
    var modeBar = el("div", "tp-cc-tvmode");
    modeBar.setAttribute("role", "tablist");
    modeBar.setAttribute("aria-label", "Chart source");
    var modePublic = el("button", "tp-cc-tvmode-btn", "Public");
    var modeMine = el("button", "tp-cc-tvmode-btn", "My TradingView");
    [modePublic, modeMine].forEach(function (b) { b.type = "button"; b.setAttribute("role", "tab"); modeBar.appendChild(b); });
    modeMine.appendChild(el("i", "tp-cc-tvmode-dot"));
    var chartMode = readJSON(TV_MODE_KEY) === "mine" ? "mine" : "public";
    var mineView = null;
    var mineSrc = "";
    var mineCard = el("div", "tp-cc-mine-card");
    mineCard.hidden = true;
    var mineInner = el("div", "tp-cc-mine-inner");
    var mineIcon = el("div", "tp-cc-mine-icon");
    mineIcon.appendChild(svg(ICON.tv));
    mineInner.appendChild(mineIcon);
    mineInner.appendChild(el("h3", "", "My TradingView"));
    mineInner.appendChild(el("p", "", "Sign in once to sync your TradingView indicators, drawings, layouts, and paid live data."));
    var mineSignIn = el("button", "tp-cc-mine-signin", "Sign In to TradingView");
    mineSignIn.type = "button";
    mineSignIn.addEventListener("click", function () { openTradingViewLogin(mineSignIn); });
    mineInner.appendChild(mineSignIn);
    var mineBack = el("button", "tp-cc-mine-back", "Switch back to Public Chart");
    mineBack.type = "button";
    mineBack.addEventListener("click", function () { setChartMode("public"); });
    mineInner.appendChild(mineBack);
    mineCard.appendChild(mineInner);
    var mineTools = el("div", "tp-cc-mine-tools");
    mineTools.hidden = true;
    var mineBadge = el("span", "tp-cc-mine-badge", "TradingView: Synced");
    var minePop = el("button", "tp-cc-mine-tool", "Pop Out ↗");
    minePop.type = "button";
    minePop.title = "Open your synced TradingView in its own window";
    minePop.addEventListener("click", function () { openTradingViewLogin(null, { chart: true, symbol: activeSymbol, interval: activeInterval }); });
    var mineOut = el("button", "tp-cc-mine-tool", "Sign out");
    mineOut.type = "button";
    mineOut.title = "Sign out of TradingView inside TradePortal";
    mineOut.addEventListener("click", function () {
      var b = tvBridge();
      if (b && typeof b.signOutTradingView === "function") Promise.resolve(b.signOutTradingView()).then(function () { tvSetSignedIn(false); }, function () {});
    });
    mineTools.appendChild(mineBadge);
    mineTools.appendChild(minePop);
    mineTools.appendChild(mineOut);

    function removeMineView() {
      if (mineView && mineView.parentNode) mineView.parentNode.removeChild(mineView);
      mineView = null;
      mineSrc = "";
    }
    function renderChartMode() {
      var mine = chartMode === "mine";
      modePublic.classList.toggle("on", !mine);
      modeMine.classList.toggle("on", mine);
      modePublic.setAttribute("aria-selected", String(!mine));
      modeMine.setAttribute("aria-selected", String(mine));
      modeMine.classList.toggle("is-synced", tvState.signedIn);
      modeBar.hidden = !tvBridge();
      tfBar.hidden = mine;
      if (!mine) {
        chartFrame.hidden = false;
        mineCard.hidden = true;
        mineTools.hidden = true;
        removeMineView();
        return;
      }
      chartFrame.hidden = true;
      if (!tvState.signedIn) {
        mineCard.hidden = false;
        mineTools.hidden = true;
        removeMineView();
        return;
      }
      mineCard.hidden = true;
      mineTools.hidden = false;
      var url = tvChartUrl(activeSymbol, activeInterval);
      if (!mineView) {
        mineView = document.createElement("webview");
        mineView.className = "tp-tv-mine";
        mineView.setAttribute("partition", "persist:tradingview");
        mineView.setAttribute("allowpopups", "true");
        mineView.setAttribute("src", url);
        mineSrc = url;
        chartWrap.appendChild(mineView);
      } else if (mineSrc !== url) {
        mineSrc = url;
        try { if (typeof mineView.loadURL === "function" && mineView.getWebContentsId) mineView.loadURL(url); else mineView.setAttribute("src", url); }
        catch (e) { mineView.setAttribute("src", url); }
      }
    }
    function setChartMode(mode) {
      chartMode = mode === "mine" ? "mine" : "public";
      writeJSON(TV_MODE_KEY, chartMode);
      if (chartMode === "mine") tvRefreshStatus().then(renderChartMode, renderChartMode);
      renderChartMode();
    }
    modePublic.addEventListener("click", function () { setChartMode("public"); });
    modeMine.addEventListener("click", function () { setChartMode("mine"); });
    tvOnStatus(function () { renderChartMode(); });

    chartHead.appendChild(symLabel);
    var headRight = el("div", "tp-cc-chart-right");
    headRight.appendChild(modeBar);
    headRight.appendChild(tfBar);
    chartHead.appendChild(headRight);
    chartWrap.appendChild(chartFrame);
    chartWrap.appendChild(mineCard);
    chartPane.appendChild(chartHead);
    chartPane.appendChild(mineTools);
    chartPane.appendChild(chartWrap);
    renderChartMode();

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
        var l1 = el("label", "tp-modal-field");
        l1.appendChild(el("span", "", "TradingView symbol (EXCHANGE:SYMBOL) or crypto ticker"));
        var symIn = el("input", "tp-modal-input");
        symIn.placeholder = "e.g. CME_MINI:MNQ1!, NASDAQ:TSLA or BTC";
        l1.appendChild(symIn);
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
            var label = el("span", "tp-modal-rowlabel", it.d + " (" + it.s + ")");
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
        function addSymbol() {
          var raw = normalizeSymbol(symIn.value);
          if (!raw) {
            err.textContent = "Use TradingView format EXCHANGE:SYMBOL (e.g. NASDAQ:TSLA) or a crypto ticker like BTC.";
            return;
          }
          var d = (lblIn.value.trim() || defaultLabel(raw)).slice(0, 14);
          if (!watchlist.some(function (x) { return x.s === raw; })) {
            watchlist.push({ s: raw, d: d });
            writeJSON(WATCHLIST_KEY, watchlist);
            renderWatchlist();
            refreshQuotes();
            drawList();
          }
          symIn.value = ""; lblIn.value = ""; err.textContent = "";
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

  /* ---------- Journal CSV import area ---------- */
  function journalImport() {
    if (!document.body || document.body.getAttribute("data-page") !== "journal") return;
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


  /* ---------- Trade workspace: native sidebar "Trade" tab with embedded platform tabs (WebContentsView) ---------- */
  var tradeWorkspace = null;

  function tradeNavItem() {
    if (!browserBridge()) return;
    var menu = document.getElementById("site-menu");
    if (!menu || menu.querySelector(".tp-nav-trade")) return;
    var dash = menu.querySelector("a.menu-link[data-nav='home'], a.menu-link[data-nav='hub']");
    if (!dash) return;
    var b = el("button", "menu-link tp-nav-trade");
    b.type = "button";
    b.setAttribute("data-nav", "trade");
    b.title = "Trade — your trading platforms inside TradePortal";
    b.insertAdjacentHTML("afterbegin", '<svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3v3M7 15v6M17 3v6M17 18v3"/><rect x="4.5" y="6" width="5" height="9" rx="1.2"/><rect x="14.5" y="9" width="5" height="9" rx="1.2"/></svg>');
    b.appendChild(el("span", "", "Trade"));
    b.addEventListener("click", function () { if (tradeWorkspace) tradeWorkspace.enter(); });
    dash.parentNode.insertBefore(b, dash.nextSibling);
  }

  function platformBrowserUI() {
    var api = browserBridge();
    if (!api || document.getElementById("tp-browser-host")) return;

    var TRADE_OPEN_KEY = "tp-trade-open-v1";
    var host = el("section", "tp-pb-host");
    host.id = "tp-browser-host";
    host.setAttribute("aria-label", "Trade workspace");
    host.hidden = true;

    // Single slim native Trade header: segmented platform tabs, +, and quiet icon utilities
    var tabbar = el("div", "tp-pb-tabbar");
    var tabsWrap = el("div", "tp-pb-tabs");
    tabsWrap.setAttribute("role", "tablist");
    tabsWrap.setAttribute("aria-label", "Open trading platforms");
    tabbar.appendChild(tabsWrap);
    var addBtn = el("button", "tp-pb-add", "+");
    addBtn.type = "button";
    addBtn.title = "Open another platform";
    addBtn.setAttribute("aria-label", "Open another platform");
    tabbar.appendChild(addBtn);

    var tools = el("div", "tp-pb-tools");
    function tool(icon, label) {
      var b = el("button", "tp-pb-tool", icon);
      b.type = "button"; b.title = label; b.setAttribute("aria-label", label);
      tools.appendChild(b);
      return b;
    }
    var reloadBtn = tool("↻", "Reload platform");
    var maxBtn = tool("⤢", "Expand Trade workspace");
    var detachBtn = tool("⧉", "Pop out to separate window");
    var extBtn = tool("↗", "Open in external browser");
    tabbar.appendChild(tools);
    host.appendChild(tabbar);

    var picker = el("div", "tp-pb-picker");
    picker.hidden = true;
    host.appendChild(picker);

    var stage = el("div", "tp-pb-stage");

    // Native empty state (Trade clicked with no open platforms)
    var launcher = el("div", "tp-pb-launcher");
    launcher.hidden = true;
    stage.appendChild(launcher);

    // External-browser fallback card
    var fallbackCard = el("div", "tp-pb-card");
    fallbackCard.hidden = true;
    var fbInner = el("div", "tp-pb-card-inner");
    var fbTitle = el("h3", "", "Could not load inside TradePortal");
    var fbDesc = el("p", "tp-pb-card-desc", "");
    var fbActions = el("div", "tp-pb-card-actions");
    var fbRetry = el("button", "tp-pb-cta is-secondary", "Retry");
    fbRetry.type = "button";
    var fbExt = el("button", "tp-pb-cta is-primary", "Open in External Browser ↗");
    fbExt.type = "button";
    fbActions.appendChild(fbRetry);
    fbActions.appendChild(fbExt);
    fbInner.appendChild(fbTitle);
    fbInner.appendChild(fbDesc);
    fbInner.appendChild(fbActions);
    fallbackCard.appendChild(fbInner);
    stage.appendChild(fallbackCard);

    // Popped-out status card
    var detachedCard = el("div", "tp-pb-card");
    detachedCard.hidden = true;
    var dtInner = el("div", "tp-pb-card-inner");
    var dtTitle = el("h3", "", "Platform is open in a separate window");
    var dtDesc = el("p", "tp-pb-card-desc", "Your live session is running in its own TradePortal window. You can focus it or bring it back into the Trade workspace.");
    var dtActions = el("div", "tp-pb-card-actions");
    var dtFocus = el("button", "tp-pb-cta is-secondary", "Focus Window");
    dtFocus.type = "button";
    var dtReattach = el("button", "tp-pb-cta is-primary", "↙ Bring Back to Trade");
    dtReattach.type = "button";
    dtActions.appendChild(dtFocus);
    dtActions.appendChild(dtReattach);
    dtInner.appendChild(dtTitle);
    dtInner.appendChild(dtDesc);
    dtInner.appendChild(dtActions);
    detachedCard.appendChild(dtInner);
    stage.appendChild(detachedCard);

    host.appendChild(stage);
    document.body.appendChild(host);

    var state = { tabs: [], activeTabId: null, maximized: false };
    var lastBoundsKey = "";
    var lastActiveId = null;
    var tradeOpen = false;
    try { tradeOpen = sessionStorage.getItem(TRADE_OPEN_KEY) === "1"; } catch (e) {}
    var savedCurrent = null;
    var savedTitle = null;

    function setTradeOpen(v) {
      tradeOpen = !!v;
      try { sessionStorage.setItem(TRADE_OPEN_KEY, tradeOpen ? "1" : "0"); } catch (e) {}
    }

    function platformBadgeInfo(tab) {
      var k = String(tab.platformKey || "").toLowerCase();
      if (k === "topstepx") return { cls: "pl-topstep", text: "T" };
      if (k === "tradovate") return { cls: "pl-tradovate", text: "▲" };
      if (k === "tradingview") return { cls: "pl-tv", text: "TV" };
      if (k === "ninjatrader") return { cls: "pl-ninja", text: "NT" };
      return { cls: "pl-custom", text: String(tab.name || "P").slice(0, 2).toUpperCase() };
    }

    function allPlatformChoices() {
      var custom = readJSON(PLATFORMS_KEY);
      var list = DEFAULT_PLATFORMS.map(function (p) {
        return { platformKey: p.id, name: p.name, badge: p.badge, cls: p.cls, url: p.action === "topstepx" ? TOPSTEPX_LOGIN : p.url };
      });
      if (Array.isArray(custom)) {
        custom.forEach(function (c, idx) {
          if (c && c.name && safeHttps(c.url)) {
            list.push({ platformKey: "custom-" + idx, name: c.name, badge: String(c.name).slice(0, 2).toUpperCase(), cls: "pl-custom", url: c.url });
          }
        });
      }
      return list;
    }

    function openChoice(item, newTab) {
      picker.hidden = true;
      addBtn.classList.remove("is-open");
      setTradeOpen(true);
      Promise.resolve(api.openTab({ platformKey: item.platformKey, name: item.name, url: item.url, newTab: !!newTab })).then(paint, function () {});
    }

    function renderPicker() {
      picker.textContent = "";
      picker.appendChild(el("span", "tp-pb-picker-label", "Open platform:"));
      allPlatformChoices().forEach(function (item) {
        var b = el("button", "tp-pb-picker-item");
        b.type = "button";
        b.appendChild(el("i", item.cls, item.badge));
        b.appendChild(el("span", "", item.name));
        b.addEventListener("click", function () { openChoice(item, true); });
        picker.appendChild(b);
      });
      var closePicker = el("button", "tp-pb-picker-close", "×");
      closePicker.type = "button";
      closePicker.title = "Close";
      closePicker.addEventListener("click", function () {
        picker.hidden = true;
        addBtn.classList.remove("is-open");
        syncBounds(true);
      });
      picker.appendChild(closePicker);
    }

    addBtn.addEventListener("click", function () {
      var show = picker.hidden;
      if (show) renderPicker();
      picker.hidden = !show;
      addBtn.classList.toggle("is-open", show);
      syncBounds(true);
    });

    function renderLauncher() {
      launcher.textContent = "";
      var inner = el("div", "tp-pb-launch-inner");
      inner.appendChild(el("span", "tp-pb-launch-kicker", "Trade"));
      inner.appendChild(el("h2", "tp-pb-launch-title", "Choose a platform to start trading"));
      inner.appendChild(el("p", "tp-pb-launch-sub", "Your platforms open right here inside TradePortal and stay signed in between visits."));
      var grid = el("div", "tp-pb-launch-grid");
      allPlatformChoices().forEach(function (item) {
        var card = el("button", "tp-pb-launch-card");
        card.type = "button";
        card.appendChild(el("i", "tp-pb-launch-ico " + item.cls, item.badge));
        card.appendChild(el("span", "tp-pb-launch-name", item.name));
        card.appendChild(el("span", "tp-pb-launch-cta", "Open →"));
        card.addEventListener("click", function () { openChoice(item, false); });
        grid.appendChild(card);
      });
      var addCard = el("button", "tp-pb-launch-card is-add");
      addCard.type = "button";
      addCard.appendChild(el("i", "tp-pb-launch-ico pl-custom", "+"));
      addCard.appendChild(el("span", "tp-pb-launch-name", "Add Platform"));
      addCard.appendChild(el("span", "tp-pb-launch-cta", "Custom link"));
      addCard.addEventListener("click", function () {
        renderPicker();
        picker.hidden = false;
        addBtn.classList.add("is-open");
      });
      grid.appendChild(addCard);
      inner.appendChild(grid);
      launcher.appendChild(inner);
    }

    function syncBounds(force) {
      var active = state.tabs.find(function (t) { return t.id === state.activeTabId; }) || null;
      if (!tradeOpen || !active || active.detached || active.error || host.hidden) return;
      var r = stage.getBoundingClientRect();
      var rect = {
        x: Math.max(0, Math.round(r.left)),
        y: Math.max(0, Math.round(r.top)),
        width: Math.max(0, Math.round(r.width)),
        height: Math.max(0, Math.round(r.height))
      };
      if (rect.width <= 0 || rect.height <= 0) return;
      var key = rect.x + "," + rect.y + "," + rect.width + "," + rect.height;
      if (!force && key === lastBoundsKey) return;
      lastBoundsKey = key;
      Promise.resolve(api.setBounds(rect)).catch(function () {});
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
          title.textContent = "Trade";
        }
      } else {
        if (trade) { trade.removeAttribute("aria-current"); trade.classList.remove("is-active"); }
        if (savedCurrent) { savedCurrent.forEach(function (n) { if (n.isConnected) n.setAttribute("aria-current", "page"); }); savedCurrent = null; }
        if (title && savedTitle !== null) { title.textContent = savedTitle; savedTitle = null; }
      }
    }

    function paint(next) {
      if (next && typeof next === "object") {
        var s = next.state && typeof next.state === "object" ? next.state : next;
        if (Array.isArray(s.tabs)) {
          var prevActive = state.activeTabId;
          state = { tabs: s.tabs, activeTabId: s.activeTabId || null, maximized: !!s.maximized };
          if (state.activeTabId) {
            lastActiveId = state.activeTabId;
            // A platform was opened/activated (e.g. from a dashboard platform tile or login button)
            if (state.activeTabId !== prevActive || !tradeOpen) setTradeOpen(true);
          }
        }
      }

      var active = state.tabs.find(function (t) { return t.id === state.activeTabId; }) || null;
      var show = tradeOpen;

      host.hidden = !show;
      host.classList.toggle("is-maximized", show && !!active && state.maximized);
      root.classList.toggle("tp-browser-active", show);
      root.classList.toggle("tp-browser-maximized", show && !!active && state.maximized);
      paintSidebar(show);
      if (!show) { lastBoundsKey = ""; return; }

      tabsWrap.textContent = "";
      state.tabs.forEach(function (tab) {
        var item = el("div", "tp-pb-tab" + (tab.id === state.activeTabId ? " is-active" : "") + (tab.detached ? " is-detached" : ""));
        item.setAttribute("role", "tab");
        item.setAttribute("aria-selected", tab.id === state.activeTabId ? "true" : "false");
        item.title = tab.name || tab.title || "Platform";
        var hit = el("button", "tp-pb-tab-hit");
        hit.type = "button";
        var bInfo = platformBadgeInfo(tab);
        hit.appendChild(el("i", "tp-pb-badge " + bInfo.cls, bInfo.text));
        hit.appendChild(el("span", "tp-pb-tab-name", tab.name || tab.title || "Platform"));
        if (tab.loading) hit.appendChild(el("span", "tp-pb-spin"));
        if (tab.detached) hit.appendChild(el("span", "tp-pb-det-pill", "⧉"));
        hit.addEventListener("click", function () {
          picker.hidden = true;
          addBtn.classList.remove("is-open");
          Promise.resolve(api.activateTab(tab.id)).then(paint, function () {});
        });
        item.appendChild(hit);
        if (tab.detached) {
          var reBtn = el("button", "tp-pb-tab-action", "↙");
          reBtn.type = "button";
          reBtn.title = "Bring back to Trade";
          reBtn.addEventListener("click", function (e) {
            e.stopPropagation();
            Promise.resolve(api.reattachTab(tab.id)).then(paint, function () {});
          });
          item.appendChild(reBtn);
        }
        var closeBtn = el("button", "tp-pb-tab-close", "×");
        closeBtn.type = "button";
        closeBtn.title = "Close " + (tab.name || "platform");
        closeBtn.setAttribute("aria-label", "Close " + (tab.name || "platform"));
        closeBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          Promise.resolve(api.closeTab(tab.id)).then(function (r) {
            // Keep the Trade workspace open (show the launcher) after closing the last platform
            setTradeOpen(true);
            paint(r);
          }, function () {});
        });
        item.appendChild(closeBtn);
        tabsWrap.appendChild(item);
      });

      var hasTools = !!active;
      tools.hidden = !hasTools;
      if (active) {
        reloadBtn.disabled = active.detached;
        reloadBtn.classList.toggle("is-loading", !!active.loading);
        maxBtn.textContent = state.maximized ? "⤡" : "⤢";
        maxBtn.title = state.maximized ? "Exit expanded workspace" : "Expand Trade workspace";
        maxBtn.classList.toggle("is-on", state.maximized);
        detachBtn.textContent = active.detached ? "↙" : "⧉";
        detachBtn.title = active.detached ? "Bring back to Trade" : "Pop out to separate window";
      }

      var showLauncher = !active;
      launcher.hidden = !showLauncher;
      if (showLauncher) renderLauncher();
      var showFallback = !!active && !!active.error && !active.detached;
      fallbackCard.hidden = !showFallback;
      if (showFallback) {
        fbTitle.textContent = (active.name || "Platform") + " couldn't load inside TradePortal";
        fbDesc.textContent = (active.error.description || "This platform blocked embedded loading or lost connection.") + " (" + active.error.code + ")";
      }
      detachedCard.hidden = !active || !active.detached;
      if (active && active.detached) dtTitle.textContent = (active.name || "Platform") + " is open in a separate window";
      if (active) requestAnimationFrame(function () { syncBounds(true); });
      else lastBoundsKey = "";
    }

    function enter() {
      setTradeOpen(true);
      if (state.activeTabId) { paint(); return; }
      var target = state.tabs.find(function (t) { return t.id === lastActiveId; }) || state.tabs[0];
      if (target) Promise.resolve(api.activateTab(target.id)).then(paint, function () { paint(); });
      else paint();
    }
    function leave() {
      if (!tradeOpen && !state.activeTabId) return;
      setTradeOpen(false);
      picker.hidden = true;
      addBtn.classList.remove("is-open");
      Promise.resolve(api.hideTabs()).then(paint, function () { paint(); });
    }
    tradeWorkspace = { enter: enter, leave: leave, isOpen: function () { return tradeOpen; } };

    reloadBtn.addEventListener("click", function () { Promise.resolve(api.reload()).then(paint, function () {}); });
    maxBtn.addEventListener("click", function () { Promise.resolve(api.toggleMaximize()).then(paint, function () {}); });
    detachBtn.addEventListener("click", function () {
      var active = state.tabs.find(function (t) { return t.id === state.activeTabId; });
      if (!active) return;
      var p = active.detached ? api.reattachTab(active.id) : api.detachTab(active.id);
      Promise.resolve(p).then(paint, function () {});
    });
    extBtn.addEventListener("click", function () { Promise.resolve(api.openExternal()).catch(function () {}); });
    fbRetry.addEventListener("click", function () { Promise.resolve(api.reload()).then(paint, function () {}); });
    fbExt.addEventListener("click", function () { Promise.resolve(api.openExternal()).catch(function () {}); });
    dtFocus.addEventListener("click", function () {
      if (state.activeTabId) Promise.resolve(api.activateTab(state.activeTabId)).then(paint, function () {});
    });
    dtReattach.addEventListener("click", function () {
      if (state.activeTabId) Promise.resolve(api.reattachTab(state.activeTabId)).then(paint, function () {});
    });

    if (typeof ResizeObserver === "function") {
      new ResizeObserver(function () { syncBounds(false); }).observe(stage);
    }
    window.addEventListener("resize", function () { syncBounds(true); });
    if (typeof MutationObserver === "function") {
      var mo = new MutationObserver(function () { requestAnimationFrame(function () { syncBounds(true); }); });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    }

    // Any other TradePortal navigation hides the Trade workspace; platform sessions keep running in the background.
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest(".tp-nav-trade")) return;
      var link = t.closest("#site-menu a[href], #site-menu button.menu-btn, .topbar a[href], .tp-search-item, .tp-side-util[href]");
      if (!link) return;
      if (tradeOpen) setTradeOpen(false);
      if (state.activeTabId) Promise.resolve(api.hideTabs()).catch(function () {});
    }, true);

    if (typeof api.onState === "function") api.onState(paint);
    Promise.resolve(api.getState()).then(function (st) {
      var s = st && st.state ? st.state : st;
      // Fresh page load: restore Trade only if the user was in Trade on this tab; otherwise start on the page itself.
      if (!tradeOpen && s && s.activeTabId) {
        lastActiveId = s.activeTabId;
        return Promise.resolve(api.hideTabs()).then(paint, function () {});
      }
      if (tradeOpen && s && !s.activeTabId && Array.isArray(s.tabs) && s.tabs.length) {
        state = { tabs: s.tabs, activeTabId: null, maximized: false };
        enter();
        return;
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
    try { journalImport(); } catch (e) {}
    try { updaterUI(); } catch (e) {}
    try { platformBrowserUI(); } catch (e) {}
    try { tradeNavItem(); } catch (e) {}
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      brand(); sidebarUtils(); journalImport(); updaterUI(); tradeNavItem();
      if (tries > 20) clearInterval(t);
    }, 250);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();

  window.TPDesktop = {
    TOPSTEPX_LOGIN: TOPSTEPX_LOGIN,
    stats: stats,
    trades: trades,
    openTopstepX: openTopstepX,
    futuresMarketStatus: futuresMarketStatus
  };
})();
