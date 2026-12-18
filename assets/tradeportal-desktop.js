/* TradePortal desktop skin + 1-click TopstepX login.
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
    help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="16.6" r="1" fill="currentColor"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  function siteRoot() {
    var brand = document.querySelector("a.brand");
    var href = (brand && brand.getAttribute("href")) || "./";
    try { return new URL(href, location.href); } catch (e) { return new URL("./", location.href); }
  }
  function siteHref(rel) { return new URL(rel, siteRoot()).href; }

  /* ---------- TopstepX login ---------- */
  function openTopstepX(trigger) {
    var bridge = window.tscTradePortal;
    var done = function (ok) {
      if (trigger) {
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
    done(true); // popup blockers report null even when the desktop shell opened the external browser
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

  /* ---------- Top bar: title, search, quick TopstepX ---------- */
  function topbar() {
    var bar = document.querySelector(".topbar-inner");
    if (!bar || bar.querySelector(".tp-topbar-tools")) return;
    var tools = el("div", "tp-topbar-tools");
    var search = el("div", "tp-search");
    search.appendChild(svg(ICON.search));
    var input = el("input", "tp-search-input");
    input.type = "search";
    input.placeholder = "Search TradePortal…";
    input.setAttribute("aria-label", "Search TradePortal pages");
    input.autocomplete = "off";
    search.appendChild(input);
    var kbd = el("kbd", "tp-kbd", /Mac/.test(navigator.platform) ? "\u2318K" : "Ctrl K");
    search.appendChild(kbd);
    var results = el("div", "tp-search-results");
    results.hidden = true;
    results.setAttribute("role", "listbox");
    search.appendChild(results);
    tools.appendChild(search);
    tools.appendChild(topstepButton("tp-topbar-topstepx"));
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
      [["Settings", "settings/"], ["Help", "help/"], ["Signal Rush", "games/signal-rush.html"]].forEach(function (p) {
        out.push({ label: p[0], href: siteHref(p[1]) });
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

  /* ---------- Journal data ---------- */
  function readJSON(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function trades() {
    var j = readJSON(JOURNAL_KEY);
    var list = j && Array.isArray(j.trades) ? j.trades : [];
    return list.filter(function (t) { return t && typeof t === "object"; }).map(function (t) {
      var p = Number(t.pnl);
      return { pnl: isFinite(p) ? p : 0, at: String(t.tradedAt || t.createdAt || "") };
    }).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
  }
  function money(v, signed) {
    var d = Math.abs(v - Math.round(v)) < 0.005 ? 0 : 2;
    var body = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
    if (v < 0) return "-$" + body;
    return (signed && v > 0 ? "+$" : "$") + body;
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
  function academy() {
    var a = readJSON(ACADEMY_KEY);
    var done = a && Array.isArray(a.completed) ? a.completed.length : 0;
    return done;
  }

  function card(cls, title) {
    var c = el("section", "tp-card " + cls);
    if (title) c.appendChild(el("h2", "tp-card-title", title));
    return c;
  }

  /* ---------- Dashboard ---------- */
  function dashboard() {
    if (!document.body || document.body.getAttribute("data-page") !== "home") return;
    var dash = document.getElementById("dashboard");
    if (!dash || dash.querySelector(".tp-dash")) return;
    var list = trades();
    var s = stats(list);

    var wrap = el("div", "tp-dash");

    // Greeting + quick actions
    var hero = el("section", "tp-hero");
    var copy = el("div", "tp-hero-copy");
    var greet = document.getElementById("hub-greeting");
    var hello = el("h1", "tp-hello", greet ? greet.textContent.trim() : "Welcome back, trader");
    copy.appendChild(hello);
    copy.appendChild(el("p", "tp-hero-sub", "Here's what's happening with your trading today."));
    hero.appendChild(copy);
    var actions = el("div", "tp-actions");
    function link(cls, href, icon, label) {
      var a = el("a", "tp-btn " + cls);
      a.href = siteHref(href);
      a.appendChild(svg(icon));
      a.appendChild(el("span", "", label));
      return a;
    }
    actions.appendChild(link("tp-primary", "backtest/", ICON.plus, "New Backtest"));
    actions.appendChild(link("tp-ghost", "journal/#log", ICON.book, "Journal Trade"));
    actions.appendChild(link("tp-ghost", "games/", ICON.game, "Start Game"));
    actions.appendChild(topstepButton("tp-ghost"));
    hero.appendChild(actions);
    wrap.appendChild(hero);
    if (greet && window.MutationObserver) {
      new MutationObserver(function () { var t = greet.textContent.trim(); if (t && hello.textContent !== t) hello.textContent = t; }).observe(greet, { childList: true, characterData: true, subtree: true });
    }

    // KPI cards
    var kpis = el("div", "tp-kpis");
    function kpi(cls, label, value, sub) {
      var k = el("div", "tp-card tp-kpi " + cls);
      k.appendChild(el("p", "tp-kpi-label", label));
      k.appendChild(el("p", "tp-kpi-value", value));
      if (sub) k.appendChild(el("p", "tp-kpi-sub", sub));
      return k;
    }
    var pnl = kpi("tp-kpi-pnl" + (s.net < 0 ? " is-neg" : ""), "Net P&L", s.n ? money(s.net, true) : "\u2014", s.n ? "All journal trades" : "No journal trades yet");
    kpis.appendChild(pnl);
    var wr = kpi("tp-kpi-wr", "Win Rate", s.winRate == null ? "\u2014" : s.winRate + "%", s.n ? s.n + (s.n === 1 ? " trade" : " trades") : "Log trades to see this");
    var ring = svg('<svg class="tp-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" fill="none" stroke="rgba(139,92,246,.18)" stroke-width="5"/><circle cx="22" cy="22" r="18" fill="none" stroke="url(#tpRingGrad)" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + ((s.winRate || 0) * 1.131) + ' 113.1" transform="rotate(-90 22 22)"/><defs><linearGradient id="tpRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs></svg>');
    wr.appendChild(ring);
    kpis.appendChild(wr);
    kpis.appendChild(kpi("tp-kpi-pf", "Profit Factor", s.pf == null ? "\u2014" : (s.pf === Infinity ? "\u221e" : s.pf.toFixed(2)), "Gross profit \u00f7 gross loss"));
    kpis.appendChild(kpi("tp-kpi-trades", "Total Trades", s.n ? String(s.n) : "0", "Logged in Journal"));
    kpis.appendChild(kpi("tp-kpi-rr", "Avg. R:R", s.rr == null ? "\u2014" : s.rr.toFixed(2), "Average win \u00f7 average loss"));
    wrap.appendChild(kpis);

    // Overview + side cards
    var mid = el("div", "tp-mid");
    var ov = card("tp-overview", "Performance Overview");
    var head = ov.querySelector(".tp-card-title");
    var link2 = el("a", "tp-card-link", "Open Journal");
    link2.href = siteHref("journal/");
    var hrow = el("div", "tp-card-head");
    head.replaceWith(hrow); hrow.appendChild(head); hrow.appendChild(link2);
    if (list.length) {
      var eq = [], run = 0;
      list.forEach(function (t) { run += t.pnl; eq.push(run); });
      ov.appendChild(el("p", "tp-overview-value" + (run < 0 ? " is-neg" : ""), money(run, true)));
      ov.appendChild(equityChart(eq));
    } else {
      var empty = el("div", "tp-empty");
      empty.appendChild(el("p", "", "No trades yet. Import your TopstepX CSV or log a trade to see your equity curve."));
      var row = el("div", "tp-empty-actions");
      row.appendChild(topstepButton("tp-ghost"));
      row.appendChild(link("tp-ghost", "journal/", ICON.book, "Import CSV in Journal"));
      empty.appendChild(row);
      ov.appendChild(empty);
    }
    mid.appendChild(ov);

    var side = el("div", "tp-side");
    var prog = card("tp-progress", "My Progress");
    var chapters = academy();
    var xp = chapters * 100 + Math.min(list.length, 500) * 10;
    var level = Math.floor(xp / 1000) + 1;
    var into = xp % 1000;
    var prow = el("div", "tp-progress-row");
    prow.appendChild(el("span", "tp-level", "Level " + level));
    prow.appendChild(el("span", "tp-xp", into.toLocaleString("en-US") + " / 1,000 XP"));
    prog.appendChild(prow);
    var bar = el("div", "tp-bar");
    var fill = el("span", "tp-bar-fill");
    fill.style.width = (into / 10) + "%";
    bar.appendChild(fill);
    prog.appendChild(bar);
    prog.appendChild(el("p", "tp-card-sub", chapters + (chapters === 1 ? " Academy chapter" : " Academy chapters") + " \u00b7 " + list.length + (list.length === 1 ? " journal trade" : " journal trades")));
    side.appendChild(prog);

    var focus = card("tp-focus", "Current Focus");
    side.appendChild(focus);
    mid.appendChild(side);
    wrap.appendChild(mid);

    // Activity + lower
    var low = el("div", "tp-low");
    var act = card("tp-activity", "Activity");
    act.appendChild(activityChart(list));
    low.appendChild(act);
    wrap.appendChild(low);

    dash.insertBefore(wrap, dash.firstChild);
    dash.classList.add("tp-has-dash");

    fillFocus(focus);
    // Existing sections keep working below, under a quiet heading.
    var label = el("h2", "tp-section-label", "Your workspace");
    wrap.parentNode.insertBefore(label, wrap.nextSibling);
  }

  function fillFocus(focus) {
    var host = document.getElementById("hub-challenge");
    function build() {
      focus.querySelectorAll(".tp-focus-list, .tp-card-sub").forEach(function (n) { n.remove(); });
      var ul = el("ul", "tp-focus-list");
      var items = [];
      if (host) {
        var h = host.querySelector("h3");
        if (h && h.textContent.trim()) items.push({ text: h.textContent.trim(), done: false });
        host.querySelectorAll("li").forEach(function (li) {
          var t = li.textContent.replace(/\s+/g, " ").trim();
          if (t) items.push({ text: t, done: li.classList.contains("is-done") || !!li.querySelector("[aria-checked='true'], input:checked") });
        });
      }
      if (!items.length) items.push({ text: "Log trades or daily notes to unlock a tailored challenge", done: false });
      items.slice(0, 5).forEach(function (it) {
        var li = el("li", "tp-focus-item" + (it.done ? " is-done" : ""));
        var box = el("span", "tp-check");
        box.appendChild(svg(ICON.check));
        li.appendChild(box);
        li.appendChild(el("span", "tp-focus-text", it.text));
        ul.appendChild(li);
      });
      focus.appendChild(ul);
      var a = el("a", "tp-card-link", "View challenge");
      a.href = "#hub-challenge";
      a.addEventListener("click", function (e) { if (host) { e.preventDefault(); host.scrollIntoView({ behavior: "smooth", block: "center" }); } });
      focus.appendChild(a);
    }
    build();
    if (host && window.MutationObserver) new MutationObserver(build).observe(host, { childList: true, subtree: true });
  }

  function equityChart(eq) {
    var W = 640, H = 220, P = 14;
    var min = Math.min.apply(null, eq.concat([0])), max = Math.max.apply(null, eq.concat([0]));
    if (max === min) max = min + 1;
    var pts = [0].concat(eq).map(function (v, i, arr) {
      var x = P + (arr.length === 1 ? 0 : i / (arr.length - 1) * (W - 2 * P));
      var y = H - P - (v - min) / (max - min) * (H - 2 * P);
      return [x, y];
    });
    var d = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
    var area = d + " L" + pts[pts.length - 1][0].toFixed(1) + " " + (H - P) + " L" + P + " " + (H - P) + " Z";
    var grid = "";
    for (var g = 0; g < 4; g++) { var gy = P + g * (H - 2 * P) / 3; grid += '<line x1="' + P + '" x2="' + (W - P) + '" y1="' + gy + '" y2="' + gy + '" stroke="rgba(148,163,184,.10)"/>'; }
    return svg('<svg class="tp-equity" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Equity curve from journal trades"><defs><linearGradient id="tpEqLine" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#a855f7"/></linearGradient><linearGradient id="tpEqFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b5cf6" stop-opacity=".38"/><stop offset="1" stop-color="#8b5cf6" stop-opacity="0"/></linearGradient></defs>' + grid + '<path d="' + area + '" fill="url(#tpEqFill)"/><path d="' + d + '" fill="none" stroke="url(#tpEqLine)" stroke-width="2.5" stroke-linejoin="round"/></svg>');
  }

  function activityChart(list) {
    var days = [], now = new Date();
    for (var i = 6; i >= 0; i--) { var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i); days.push({ d: d, n: 0 }); }
    list.forEach(function (t) {
      if (!t.at) return;
      var dt = new Date(t.at.length === 10 ? t.at + "T12:00:00" : t.at);
      if (isNaN(dt)) return;
      days.forEach(function (x) { if (dt.getFullYear() === x.d.getFullYear() && dt.getMonth() === x.d.getMonth() && dt.getDate() === x.d.getDate()) x.n++; });
    });
    var max = Math.max.apply(null, days.map(function (x) { return x.n; }).concat([1]));
    var box = el("div", "tp-bars");
    var names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    days.forEach(function (x) {
      var col = el("div", "tp-bar-col");
      col.title = x.n + (x.n === 1 ? " trade" : " trades");
      var b = el("span", "tp-bar-v" + (x.n ? "" : " is-zero"));
      b.style.height = Math.max(6, x.n / max * 100) + "%";
      col.appendChild(el("span", "tp-bar-n", x.n ? String(x.n) : ""));
      col.appendChild(b);
      col.appendChild(el("span", "tp-bar-d", names[x.d.getDay()]));
      box.appendChild(col);
    });
    var total = days.reduce(function (a, x) { return a + x.n; }, 0);
    var wrapEl = el("div", "tp-activity-body");
    wrapEl.appendChild(el("p", "tp-card-sub", total + (total === 1 ? " trade" : " trades") + " in the last 7 days"));
    wrapEl.appendChild(box);
    return wrapEl;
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
    if (tools) tools.insertBefore(btn, tools.firstChild); else bar.appendChild(btn);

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
      else if (st === "checking") label.textContent = "Checking\u2026";
      else if (st === "downloading") label.textContent = "Updating " + Math.floor(percent) + "%\u2026";
      else if (st === "verifying") label.textContent = "Verifying\u2026";
      else if (st === "installing") label.textContent = "Installing\u2026";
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
        stage.textContent = "Downloading\u2026";
        pct.textContent = Math.floor(percent) + "%";
        sizes.textContent = mb(next.downloadedBytes) + " MB / " + mb(next.totalBytes) + " MB";
        speed.textContent = next.bytesPerSecond > 0 ? (next.bytesPerSecond / 1048576).toFixed(1) + " MB/s" : "";
      } else if (st === "verifying") {
        stage.textContent = "Verifying integrity\u2026"; pct.textContent = "100%";
        sizes.textContent = mb(next.totalBytes || next.downloadedBytes) + " MB / " + mb(next.totalBytes || next.downloadedBytes) + " MB";
        speed.textContent = "SHA-256 check";
      } else {
        stage.textContent = "Installing & restarting\u2026"; pct.textContent = "100%";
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
    // Sidebar/account footer and workstation brand are built by other scripts; re-apply once they settle.
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      brand(); sidebarUtils(); journalImport(); updaterUI();
      if (tries > 20) clearInterval(t);
    }, 250);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();

  window.TPDesktop = { TOPSTEPX_LOGIN: TOPSTEPX_LOGIN, stats: stats, trades: trades, openTopstepX: openTopstepX };
})();
