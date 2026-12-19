/* TradePortal Desktop: customizable Command-Center Dashboard layout.
   Close panels, add them back, drag panels to reorder or move them between the two columns,
   and remember the layout in localStorage. With no saved layout the dashboard renders exactly
   as the default (platforms, chart, heatmap, sessions + calculator side by side | dates, news),
   and all layout controls stay invisible until hover or Customize mode. Desktop only. */
(function () {
  "use strict";
  var KEY = "tsc-dashboard-layout-v1";
  var PANELS = [
    { id: "platforms", label: "Trading Platforms", sel: ".tp-cc-platforms", col: "main" },
    { id: "chart", label: "Price Chart & Watchlist", sel: ".tp-cc-chartcard", col: "main" },
    { id: "heatmap", label: "Market Heatmap", sel: "#tsc-market-heatmap", col: "main" },
    { id: "sessions", label: "Market Sessions", sel: ".tp-cc-sessions", col: "main" },
    { id: "calculator", label: "Position Size Calculator", sel: ".tp-cc-risk", col: "main" },
    { id: "calendar", label: "Important Dates & Earnings", sel: ".tp-cc-cal", col: "side" },
    { id: "news", label: "Market News", sel: ".tp-cc-news", col: "side" }
  ];
  var IDS = PANELS.map(function (p) { return p.id; });
  var COLS = ["main", "side"];
  var PAIR = ["sessions", "calculator"];

  function def(id) { for (var i = 0; i < PANELS.length; i++) if (PANELS[i].id === id) return PANELS[i]; return null; }
  function defaults() {
    return { version: 1, columns: { main: [], side: [] }, hidden: [] , customized: false };
  }
  function defaultLayout() {
    var s = defaults();
    PANELS.forEach(function (p) { s.columns[p.col].push(p.id); });
    return s;
  }

  // Validates saved state: drops unknown/duplicate ids, appends missing panels to their default
  // column, and falls back to defaults for corrupt data.
  function normalize(raw) {
    var s = defaultLayout();
    if (!raw || typeof raw !== "object" || !raw.columns || typeof raw.columns !== "object") return s;
    var seen = {};
    COLS.forEach(function (c) {
      var list = Array.isArray(raw.columns[c]) ? raw.columns[c] : [];
      s.columns[c] = [];
      list.forEach(function (id) {
        if (typeof id === "string" && IDS.indexOf(id) >= 0 && !seen[id]) { seen[id] = true; s.columns[c].push(id); }
      });
    });
    PANELS.forEach(function (p) { if (!seen[p.id]) s.columns[p.col].push(p.id); });
    s.hidden = (Array.isArray(raw.hidden) ? raw.hidden : []).filter(function (id, i, a) {
      return typeof id === "string" && IDS.indexOf(id) >= 0 && a.indexOf(id) === i;
    });
    s.customized = raw.customized === true;
    return s;
  }
  function load() {
    try {
      var txt = localStorage.getItem(KEY);
      if (!txt) return defaultLayout();
      return normalize(JSON.parse(txt));
    } catch (e) { return defaultLayout(); }
  }
  function save(s) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: 1, columns: s.columns, hidden: s.hidden, customized: true }));
    } catch (e) {}
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var state = null, dash = null, grid = null, cols = {}, nodes = {}, bottom = null;
  var editing = false, pop = null, custBtn = null, emptyCard = null, zones = {}, observer = null;

  function findPanels() {
    PANELS.forEach(function (p) {
      if (nodes[p.id] && nodes[p.id].isConnected) return;
      var n = p.id === "heatmap" ? document.getElementById("tsc-market-heatmap") : dash.querySelector(p.sel);
      if (n) { nodes[p.id] = n; decorate(p, n); }
    });
  }

  function decorate(p, n) {
    n.setAttribute("data-panel-id", p.id);
    n.classList.add("tp-lay-panel");
    if (n.querySelector(":scope > .tp-lay-tools")) return;
    var tools = el("div", "tp-lay-tools");
    var grip = el("button", "tp-lay-grip", "\u22ee\u22ee");
    grip.type = "button";
    grip.title = "Drag to move " + p.label;
    grip.setAttribute("aria-label", "Drag to move " + p.label);
    var close = el("button", "tp-lay-close", "\u00d7");
    close.type = "button";
    close.title = "Hide " + p.label;
    close.setAttribute("aria-label", "Hide " + p.label);
    close.addEventListener("click", function (e) { e.stopPropagation(); hide(p.id); });
    grip.addEventListener("pointerdown", function (e) { startDrag(e, p.id, grip); });
    tools.appendChild(grip);
    tools.appendChild(close);
    n.appendChild(tools);
  }

  function visible(id) { return state.hidden.indexOf(id) < 0 && !!nodes[id]; }

  function apply() {
    if (!dash) return;
    findPanels();
    // Take the default side-by-side row apart only when needed; rebuild it when the pair is adjacent.
    if (!bottom) bottom = dash.querySelector(".tp-cc-bottom");
    COLS.forEach(function (c) {
      var col = cols[c];
      var list = state.columns[c].filter(function (id) { return nodes[id]; });
      var frag = document.createDocumentFragment();
      for (var i = 0; i < list.length; i++) {
        var id = list[i], next = list[i + 1];
        if (PAIR.indexOf(id) >= 0 && PAIR.indexOf(next) >= 0 && visible(id) && visible(next)) {
          if (!bottom) { bottom = el("div", "tp-cc-bottom"); }
          bottom.appendChild(nodes[id]);
          bottom.appendChild(nodes[next]);
          frag.appendChild(bottom);
          i++;
          continue;
        }
        frag.appendChild(nodes[id]);
      }
      // Hidden panels are parked (kept in the DOM, not displayed) at the end of their column.
      list.forEach(function (id) {
        var hideIt = state.hidden.indexOf(id) >= 0;
        nodes[id].classList.toggle("tp-lay-hidden", hideIt);
      });
      var zone = zones[c];
      col.appendChild(frag);
      if (zone) col.appendChild(zone);
      var vis = list.filter(visible);
      col.classList.toggle("tp-lay-col-empty", vis.length === 0);
    });
    if (bottom && bottom.parentNode && !bottom.children.length) bottom.parentNode.removeChild(bottom);
    var mainEmpty = cols.main.classList.contains("tp-lay-col-empty");
    var sideEmpty = cols.side.classList.contains("tp-lay-col-empty");
    grid.classList.toggle("tp-lay-one-main", !mainEmpty && sideEmpty);
    grid.classList.toggle("tp-lay-one-side", mainEmpty && !sideEmpty);
    grid.classList.toggle("tp-lay-all-hidden", mainEmpty && sideEmpty);
    if (emptyCard) emptyCard.hidden = !(mainEmpty && sideEmpty);
    updateButton();
    if (pop && !pop.hidden) renderPop();
  }

  function hide(id) {
    if (state.hidden.indexOf(id) < 0) state.hidden.push(id);
    save(state);
    apply();
  }
  function show(id) {
    state.hidden = state.hidden.filter(function (x) { return x !== id; });
    save(state);
    apply();
  }
  function reset() {
    state = defaultLayout();
    try { localStorage.removeItem(KEY); } catch (e) {}
    apply();
  }

  // Moves id into column c at the visible-index `idx` (index among that column's visible panels,
  // excluding the dragged panel itself).
  function moveTo(id, c, idx) {
    COLS.forEach(function (k) { state.columns[k] = state.columns[k].filter(function (x) { return x !== id; }); });
    var list = state.columns[c];
    var visIdx = -1, at = list.length;
    for (var i = 0; i < list.length; i++) {
      if (!visible(list[i])) continue;
      visIdx++;
      if (visIdx === idx) { at = i; break; }
    }
    if (visIdx < idx) at = list.length;
    list.splice(at, 0, id);
    state.hidden = state.hidden.filter(function (x) { return x !== id; });
    save(state);
    apply();
  }

  /* ---------- toolbar + popover ---------- */
  function updateButton() {
    if (!custBtn) return;
    var n = state.hidden.filter(function (id) { return IDS.indexOf(id) >= 0; }).length;
    var badge = custBtn.querySelector(".tp-lay-badge");
    badge.textContent = n ? String(n) : "";
    badge.hidden = !n;
    custBtn.classList.toggle("has-hidden", n > 0);
    custBtn.title = n ? n + " hidden panel" + (n > 1 ? "s" : "") + " \u00b7 Customize dashboard" : "Customize dashboard panels";
  }

  function setEditing(on) {
    editing = on;
    dash.classList.toggle("tp-lay-editing", on);
    custBtn.classList.toggle("is-on", on);
    custBtn.setAttribute("aria-expanded", on ? "true" : "false");
    pop.hidden = !on;
    if (on) renderPop();
  }

  function renderPop() {
    var list = pop.querySelector(".tp-lay-pop-list");
    list.textContent = "";
    PANELS.forEach(function (p) {
      if (!nodes[p.id]) return;
      var on = state.hidden.indexOf(p.id) < 0;
      var row = el("div", "tp-lay-pop-row" + (on ? "" : " is-hidden"));
      row.setAttribute("data-panel-row", p.id);
      row.appendChild(el("span", "tp-lay-pop-name", p.label));
      var chip = el("button", "tp-lay-chip " + (on ? "is-hide" : "is-add"), on ? "Hide" : "+ Add");
      chip.type = "button";
      chip.setAttribute("aria-pressed", on ? "true" : "false");
      chip.addEventListener("click", function () { if (on) hide(p.id); else show(p.id); });
      row.appendChild(chip);
      list.appendChild(row);
    });
  }

  function buildToolbar() {
    var hello = dash.querySelector(".tp-cc-hello");
    custBtn = el("button", "tp-lay-customize");
    custBtn.type = "button";
    custBtn.setAttribute("aria-haspopup", "true");
    custBtn.setAttribute("aria-expanded", "false");
    custBtn.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M2 3h5v4H2zm7 0h5v2H9zm0 3h5v2H9zM2 9h5v4H2zm7 1h5v4H9z"/></svg>';
    custBtn.appendChild(el("span", "", "Customize"));
    var badge = el("span", "tp-lay-badge");
    badge.hidden = true;
    custBtn.appendChild(badge);
    custBtn.addEventListener("click", function (e) { e.stopPropagation(); setEditing(!editing); });
    (hello || dash).appendChild(custBtn);

    pop = el("div", "tp-lay-pop");
    pop.hidden = true;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Dashboard panels");
    var head = el("div", "tp-lay-pop-head");
    head.appendChild(el("span", "", "Dashboard panels"));
    var done = el("button", "tp-lay-done", "Done");
    done.type = "button";
    done.addEventListener("click", function () { setEditing(false); });
    head.appendChild(done);
    pop.appendChild(head);
    pop.appendChild(el("p", "tp-lay-pop-hint", "Drag a panel by its \u22ee\u22ee handle to move it. Use \u00d7 to hide it."));
    pop.appendChild(el("div", "tp-lay-pop-list"));
    var foot = el("div", "tp-lay-pop-foot");
    var resetB = el("button", "tp-lay-reset", "Reset layout");
    resetB.type = "button";
    resetB.addEventListener("click", reset);
    foot.appendChild(resetB);
    pop.appendChild(foot);
    (hello || dash).appendChild(pop);
    pop.addEventListener("click", function (e) { e.stopPropagation(); });
    document.addEventListener("click", function (e) {
      if (editing && !pop.contains(e.target) && e.target !== custBtn) setEditing(false);
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && editing) setEditing(false); });

    COLS.forEach(function (c) {
      var z = el("div", "tp-lay-zone", "Drop a panel here");
      z.setAttribute("data-zone", c);
      zones[c] = z;
      cols[c].appendChild(z);
    });

    emptyCard = el("div", "tp-lay-empty");
    emptyCard.hidden = true;
    emptyCard.appendChild(el("strong", "", "All panels are hidden"));
    emptyCard.appendChild(el("p", "", "Add panels back or restore the default TradePortal layout."));
    var acts = el("div", "tp-lay-empty-actions");
    var addB = el("button", "tp-lay-empty-add", "+ Add Panel");
    addB.type = "button";
    addB.addEventListener("click", function (e) { e.stopPropagation(); setEditing(true); });
    var resB = el("button", "tp-lay-empty-reset", "Reset layout");
    resB.type = "button";
    resB.addEventListener("click", reset);
    acts.appendChild(addB);
    acts.appendChild(resB);
    emptyCard.appendChild(acts);
    grid.parentNode.insertBefore(emptyCard, grid.nextSibling);
  }

  /* ---------- drag and drop (pointer based, iframe safe) ---------- */
  var drag = null, indicator = null;

  function columnItems(c, exceptId) {
    var items = [];
    state.columns[c].forEach(function (id) {
      if (id === exceptId || !visible(id)) return;
      items.push({ id: id, node: nodes[id] });
    });
    return items;
  }

  // Returns { col, idx, rect, where } for the pointer position.
  function targetAt(x, y) {
    var col = null;
    COLS.forEach(function (c) {
      var r = cols[c].getBoundingClientRect();
      if (!cols[c].classList.contains("tp-lay-col-empty") || editing) {
        if (x >= r.left - 6 && x <= r.right + 6) col = c;
      }
    });
    if (!col) {
      // Outside both columns horizontally: pick nearest visible column.
      var best = null, bd = Infinity;
      COLS.forEach(function (c) {
        var r = cols[c].getBoundingClientRect();
        if (r.width === 0) return;
        var d = x < r.left ? r.left - x : x - r.right;
        if (d < bd) { bd = d; best = c; }
      });
      col = best;
    }
    if (!col) return null;
    var items = columnItems(col, drag.id);
    var idx = items.length;
    for (var i = 0; i < items.length; i++) {
      var r = items[i].node.getBoundingClientRect();
      var inRow = r.top <= y && y <= r.bottom;
      var paired = items[i].node.parentNode === bottom && bottom && bottom.parentNode;
      if (paired && inRow) {
        if (x < r.left + r.width / 2) { idx = i; break; }
        idx = i + 1;
        continue;
      }
      if (y < r.top + r.height / 2) { idx = i; break; }
    }
    return { col: col, idx: idx, items: items };
  }

  function paintIndicator(t) {
    if (!indicator) {
      indicator = el("div", "tp-lay-indicator");
      document.body.appendChild(indicator);
    }
    if (!t) { indicator.hidden = true; return; }
    var items = t.items, box, vertical = false;
    var colRect = cols[t.col].getBoundingClientRect();
    indicator.classList.remove("is-zone");
    if (!items.length) {
      indicator.hidden = false;
      indicator.classList.add("is-zone");
      indicator.style.left = colRect.left + "px";
      indicator.style.top = colRect.top + "px";
      indicator.style.width = Math.max(colRect.width, 80) + "px";
      indicator.style.height = Math.max(colRect.height, 80) + "px";
      return;
    }
    if (t.idx < items.length) {
      box = items[t.idx].node.getBoundingClientRect();
      var node = items[t.idx].node;
      if (node.parentNode === bottom && bottom && bottom.parentNode) {
        vertical = true;
        indicator.style.left = (box.left - 8) + "px";
        indicator.style.top = box.top + "px";
        indicator.style.width = "4px";
        indicator.style.height = box.height + "px";
      } else {
        indicator.style.left = box.left + "px";
        indicator.style.top = (box.top - 8) + "px";
        indicator.style.width = box.width + "px";
        indicator.style.height = "4px";
      }
    } else {
      var last = items[items.length - 1].node;
      box = last.getBoundingClientRect();
      if (last.parentNode === bottom && bottom && bottom.parentNode) {
        vertical = true;
        indicator.style.left = (box.right + 4) + "px";
        indicator.style.top = box.top + "px";
        indicator.style.width = "4px";
        indicator.style.height = box.height + "px";
      } else {
        indicator.style.left = box.left + "px";
        indicator.style.top = (box.bottom + 4) + "px";
        indicator.style.width = box.width + "px";
        indicator.style.height = "4px";
      }
    }
    indicator.hidden = false;
  }

  function startDrag(e, id, handle) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    drag = { id: id, startX: e.clientX, startY: e.clientY, active: false, target: null, handle: handle };
    try { handle.setPointerCapture(e.pointerId); } catch (err) {}
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onCancel);
  }
  function onMove(e) {
    if (!drag) return;
    if (!drag.active) {
      if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) < 4) return;
      drag.active = true;
      document.body.classList.add("tp-lay-dragging");
      dash.classList.add("is-dragging");
      if (nodes[drag.id]) nodes[drag.id].classList.add("tp-lay-source");
    }
    drag.target = targetAt(e.clientX, e.clientY);
    paintIndicator(drag.target);
  }
  function endDrag() {
    var h = drag && drag.handle;
    if (h) {
      h.removeEventListener("pointermove", onMove);
      h.removeEventListener("pointerup", onUp);
      h.removeEventListener("pointercancel", onCancel);
    }
    document.body.classList.remove("tp-lay-dragging");
    if (dash) dash.classList.remove("is-dragging");
    if (drag && nodes[drag.id]) nodes[drag.id].classList.remove("tp-lay-source");
    if (indicator) indicator.hidden = true;
  }
  function onUp() {
    if (!drag) return;
    var d = drag;
    endDrag();
    drag = null;
    if (d.active && d.target) moveTo(d.id, d.target.col, d.target.idx);
  }
  function onCancel() { endDrag(); drag = null; }

  /* ---------- boot ---------- */
  function init() {
    var root = document.documentElement;
    if (!root.classList.contains("tp-desktop")) return;
    if (!document.body || document.body.getAttribute("data-page") !== "home") return;
    dash = document.querySelector("#dashboard .tp-cc-dash");
    if (!dash || dash.getAttribute("data-tp-layout") === "1") return;
    grid = dash.querySelector(".tp-cc-grid");
    if (!grid) return;
    cols.main = grid.querySelector(".tp-cc-left");
    cols.side = grid.querySelector(".tp-cc-right");
    if (!cols.main || !cols.side) return;
    dash.setAttribute("data-tp-layout", "1");
    state = load();
    buildToolbar();
    apply();
    if (window.MutationObserver) {
      observer = new MutationObserver(function () {
        if (drag && drag.active) return;
        if (!nodes.heatmap || !nodes.heatmap.isConnected || !nodes.heatmap.hasAttribute("data-panel-id")) {
          var before = nodes.heatmap;
          findPanels();
          if (nodes.heatmap && nodes.heatmap !== before) apply();
          else if (nodes.heatmap && !nodes.heatmap.hasAttribute("data-panel-id")) { decorate(def("heatmap"), nodes.heatmap); apply(); }
        }
      });
      observer.observe(dash, { childList: true, subtree: true });
    }
  }

  window.TPDashboardLayout = {
    key: KEY,
    normalize: normalize,
    defaults: defaultLayout,
    getState: function () { return state && JSON.parse(JSON.stringify(state)); },
    moveTo: moveTo, hide: hide, show: show, reset: reset, init: init
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(init, 0); }, { once: true });
  else setTimeout(init, 0);
})();
