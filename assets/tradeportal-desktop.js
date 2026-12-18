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
    if (bridge && typeof bridge.openTopstepX === "function") {
      Promise.resolve(bridge.openTopstepX()).then(function (r) { done(!r || r.ok !== false); }, function () { fallback(done); });
      return;
    }
    fallback(done);
  }
  function fallback(done) {
    var w = null;
    try { w = window.open(TOPSTEPX_LOGIN, "_blank", "noopener"); } catch (e) { w = null; }
    done(true);
    return w;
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
    [["Settings", "settings/", ICON.settings], ["Help", "help/", ICON.help], ["TopstepX Login", null, ICON.topstep]].forEach(function (item) {
      var node;
      if (item[1]) { node = el("a", "tp-side-util"); node.href = siteHref(item[1]); }
      else { node = el("button", "tp-side-util"); node.type = "button"; node.addEventListener("click", function () { openTopstepX(node); }); }
      node.title = item[0];
      node.setAttribute("aria-label", item[0]);
      node.appendChild(svg(item[2]));
      node.appendChild(el("span", "", item[0]));
      u.appendChild(node);
    });
    var account = menu.querySelector(".nav-account");
    if (account) menu.insertBefore(u, account); else menu.appendChild(u);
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

    // 2. Top Ticker Strip (4 live TradingView Single Quote dark widgets)
    var tickers = el("section", "tp-cc-tickers");
    tickers.setAttribute("aria-label", "Live futures quotes");
    TICKER_STRIP.forEach(function (tk) {
      var card = el("div", "tp-cc-card tp-cc-tick");
      var frame = document.createElement("iframe");
      frame.className = "tp-tv-sq";
      frame.title = tk.label + " live quote";
      frame.srcdoc = tvSingleQuoteDoc(tk.symbol);
      frame.loading = "eager";
      frame.setAttribute("frameborder", "0");
      frame.setAttribute("allowtransparency", "true");
      frame.setAttribute("scrolling", "no");
      card.appendChild(frame);
      tickers.appendChild(card);
    });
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
          else openExternalUrl(pl.url);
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
        var clean = saved.filter(function (x) { return x && typeof x.s === "string" && x.s.trim(); }).map(function (x) {
          return { s: x.s.trim().toUpperCase(), d: (x.d || x.s.split(":").pop()).trim() };
        });
        if (clean.length) return clean;
      }
      return DEFAULT_WATCHLIST.slice();
    }
    var watchlist = loadWatchlist();
    var activeSymbol = watchlist[0].s;
    var activeInterval = "15";

    var chartCard = el("section", "tp-cc-card tp-cc-chartcard");
    var chartPane = el("div", "tp-cc-chartpane");
    var chartHead = el("div", "tp-cc-chart-head");
    var symLabel = el("div", "tp-cc-chart-sym");
    var symCode = el("strong", "", activeSymbol);
    symLabel.appendChild(symCode);
    var tfBar = el("div", "tp-cc-tf");
    var chartWrap = el("div", "tp-cc-chart-wrap");
    var chartFrame = document.createElement("iframe");
    chartFrame.className = "tp-tv-chart";
    chartFrame.title = "TradingView live chart";
    chartFrame.setAttribute("frameborder", "0");
    chartFrame.setAttribute("allowtransparency", "true");
    chartFrame.setAttribute("scrolling", "no");

    function updateChart() {
      symCode.textContent = activeSymbol;
      chartFrame.src = tvAdvancedChartUrl(activeSymbol, activeInterval);
      tfBar.querySelectorAll("button").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-iv") === activeInterval);
      });
      watchChips.querySelectorAll("button").forEach(function (b) {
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
    chartHead.appendChild(tfBar);
    chartWrap.appendChild(chartFrame);
    chartPane.appendChild(chartHead);
    chartPane.appendChild(chartWrap);

    // Watchlist right pane
    var watchPane = el("div", "tp-cc-watch");
    var watchHead = el("div", "tp-cc-watch-head");
    var watchTitle = el("span", "");
    watchTitle.appendChild(svg(ICON.list));
    watchTitle.appendChild(el("span", "", "Watchlist"));
    var editWlBtn = el("button", "tp-cc-plus", "+");
    editWlBtn.type = "button";
    editWlBtn.title = "Add or edit TradingView watchlist symbols";
    editWlBtn.setAttribute("aria-label", "Edit Watchlist");
    watchHead.appendChild(watchTitle);
    watchHead.appendChild(editWlBtn);

    var watchChips = el("div", "tp-cc-wl-chips");
    var watchFrameWrap = el("div", "tp-cc-wl-framewrap");
    var watchFrame = document.createElement("iframe");
    watchFrame.className = "tp-tv-wl";
    watchFrame.title = "TradingView live watchlist quotes";
    watchFrame.setAttribute("frameborder", "0");
    watchFrame.setAttribute("allowtransparency", "true");
    watchFrame.setAttribute("scrolling", "no");
    watchFrameWrap.appendChild(watchFrame);
    var watchFoot = el("div", "tp-cc-watch-foot", "TradingView live quotes · click a symbol above to chart");

    function renderWatchlist() {
      watchChips.textContent = "";
      watchlist.forEach(function (item) {
        var chip = el("button", "tp-cc-wl-chip" + (item.s === activeSymbol ? " on" : ""), item.d);
        chip.type = "button";
        chip.title = "Chart " + item.s;
        chip.setAttribute("data-sym", item.s);
        chip.addEventListener("click", function () { activeSymbol = item.s; updateChart(); });
        watchChips.appendChild(chip);
      });
      watchFrame.srcdoc = tvMarketQuotesDoc(watchlist);
    }

    editWlBtn.addEventListener("click", function () {
      openDarkModal("Edit TradingView Watchlist", function (body, close) {
        var form = el("form", "tp-modal-form");
        var l1 = el("label", "tp-modal-field");
        l1.appendChild(el("span", "", "TradingView symbol (EXCHANGE:SYMBOL)"));
        var symIn = el("input", "tp-modal-input");
        symIn.placeholder = "e.g. CME_MINI:MNQ1! or NASDAQ:TSLA";
        symIn.required = true;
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
          activeSymbol = watchlist[0].s;
          renderWatchlist();
          updateChart();
          close();
        });
        actions.appendChild(addB);
        actions.appendChild(resetB);
        form.appendChild(l1); form.appendChild(l2); form.appendChild(err); form.appendChild(actions);

        var listBox = el("div", "tp-modal-list");
        function drawList() {
          listBox.textContent = "";
          watchlist.forEach(function (it, idx) {
            var row = el("div", "tp-modal-row");
            row.appendChild(el("span", "", it.d + " (" + it.s + ")"));
            var rm = el("button", "tp-modal-del", "Remove");
            rm.type = "button";
            rm.disabled = watchlist.length <= 1;
            rm.addEventListener("click", function () {
              if (watchlist.length <= 1) return;
              watchlist.splice(idx, 1);
              writeJSON(WATCHLIST_KEY, watchlist);
              if (!watchlist.some(function (x) { return x.s === activeSymbol; })) activeSymbol = watchlist[0].s;
              renderWatchlist();
              updateChart();
              drawList();
            });
            row.appendChild(rm);
            listBox.appendChild(row);
          });
        }
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var raw = symIn.value.trim().toUpperCase();
          if (!/^[A-Z0-9_.-]+:[A-Z0-9_!.-]+$/.test(raw)) {
            err.textContent = "Use TradingView format EXCHANGE:SYMBOL (e.g. NASDAQ:TSLA).";
            return;
          }
          var d = (lblIn.value.trim() || raw.split(":").pop()).slice(0, 14);
          if (!watchlist.some(function (x) { return x.s === raw; })) {
            watchlist.push({ s: raw, d: d });
            writeJSON(WATCHLIST_KEY, watchlist);
            renderWatchlist();
            drawList();
          }
          symIn.value = ""; lblIn.value = ""; err.textContent = "";
        });
        body.appendChild(form);
        body.appendChild(el("h4", "tp-modal-subhead", "Current symbols"));
        drawList();
        body.appendChild(listBox);
        symIn.focus();
      });
    });

    watchPane.appendChild(watchHead);
    watchPane.appendChild(watchChips);
    watchPane.appendChild(watchFrameWrap);
    watchPane.appendChild(watchFoot);

    chartCard.appendChild(chartPane);
    chartCard.appendChild(watchPane);
    leftCol.appendChild(chartCard);

    renderWatchlist();
    updateChart();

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

  function boot() {
    try { brand(); } catch (e) {}
    try { topbar(); } catch (e) {}
    try { sidebarUtils(); } catch (e) {}
    try { dashboard(); } catch (e) {}
    try { journalImport(); } catch (e) {}
    try { updaterUI(); } catch (e) {}
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      brand(); sidebarUtils(); journalImport(); updaterUI();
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
