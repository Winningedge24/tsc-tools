/* Browser UI for the trading journal. Logic lives in journal.js. */
(function () {
  "use strict";

  if (typeof window === "undefined" || !window.TscJournal) return;
  var api = window.TscJournal;
  var doc = document;
  if (!doc.getElementById("trade-form")) return;

  var accounts = window.TscJournalAccounts;
  var smartImport = window.TscJournalSmartImport;
  var activeAccount = accounts.active(window.localStorage);
  function accountKey() { return accounts.storageKey(activeAccount); }
  function balanceKey() { return accounts.balanceKey(activeAccount); }
  function accountName() {
    var row = accounts.registry(window.localStorage).find(function (row) { return row.id === activeAccount; });
    return row ? row.name : "General";
  }
  function backupName() { return accountName().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || activeAccount; }
  var state = api.emptyJournal();
  var holdWrites = false;
  var editingId = null;
  var pointAuto = true;
  var lastAutoSymbol = "MNQ";
  var pendingImport = null;
  var sortKey = "tradedAt";
  var sortDir = "desc";
  var noteDirty = false;
  var lastFocus = null;

  var el = {
    banner: doc.getElementById("backup-banner"),
    backupStatus: doc.getElementById("backup-status"),
    storageError: doc.getElementById("storage-error"),
    stats: doc.getElementById("stats"),
    statsScope: doc.getElementById("stats-scope"),
    equity: doc.getElementById("equity"),
    tradeBody: doc.getElementById("trade-body"),
    tradeCards: doc.getElementById("trade-cards"),
    tableWrap: doc.getElementById("trade-table-wrap"),
    empty: doc.getElementById("empty-state"),
    filterEmpty: doc.getElementById("filter-empty"),
    listCount: doc.getElementById("list-count"),
    rangeNote: doc.getElementById("filter-range-note"),
    symbolFilter: doc.getElementById("filter-symbol"),
    setupList: doc.getElementById("setup-list"),
    loadSample: doc.getElementById("load-sample"),
    removeSample: doc.getElementById("remove-sample"),
    addTrade: doc.getElementById("add-trade"),
    noteList: doc.getElementById("note-list"),
    noteDelete: doc.getElementById("note-delete"),
    noteErrors: doc.getElementById("note-errors"),
    reset: doc.getElementById("reset-storage"),
    live: doc.getElementById("live"),
    tradeDialog: doc.getElementById("trade-dialog"),
    importDialog: doc.getElementById("import-dialog"),
    confirmDialog: doc.getElementById("confirm-dialog")
  };

  function pad(n) { return String(n).padStart(2, "0"); }

  function localDay(date) {
    var d = date || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function localDateTime(date) {
    var d = date || new Date();
    return localDay(d) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function announce(message) {
    el.live.textContent = "";
    window.setTimeout(function () { el.live.textContent = message; }, 30);
  }

  var saveTimer = null;
  var calCursor = null;
  var dayOpen = "";

  function showSaved(text) {
    var node = doc.getElementById("save-confirm");
    if (!node) return;
    node.classList.remove("is-error");
    node.textContent = text || "Saved";
    node.hidden = false;
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(function () { node.hidden = true; }, 2600);
  }

  function showSaveError(text) {
    var node = doc.getElementById("save-confirm");
    var message = text || "Couldn't save this entry.";
    if (node) {
      node.classList.add("is-error");
      node.textContent = message;
      node.hidden = false;
      if (saveTimer) window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(function () {
        node.hidden = true;
        node.classList.remove("is-error");
      }, 4200);
    }
    announce(message);
  }

  function viewedMonth() {
    if (!calCursor) {
      var now = new Date();
      calCursor = { year: now.getFullYear(), month: now.getMonth() + 1 };
    }
    return calCursor;
  }

  function focusMonth(date) {
    var match = /^(\d{4})-(\d{2})/.exec(String(date || ""));
    if (!match) return;
    calCursor = { year: Number(match[1]), month: Number(match[2]) };
  }

  function revealNode(node) {
    if (!node) return;
    var reduce = false;
    try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (err) { reduce = false; }
    var bar = doc.querySelector(".app-tabs");
    var barH = 0;
    if (bar) {
      var barStyle = window.getComputedStyle(bar);
      if (barStyle.display !== "none") barH = bar.getBoundingClientRect().height;
    }
    var rect = node.getBoundingClientRect();
    var topLimit = doc.body.classList.contains("app-phone") ? 112 : 76;
    var bottomLimit = window.innerHeight - barH - 16;
    if (rect.top >= topLimit && rect.bottom <= bottomLimit && rect.height > 0) return;
    var next = window.scrollY + rect.top - topLimit - 8;
    window.scrollTo({ top: Math.max(0, next), behavior: reduce ? "auto" : "smooth" });
  }

  function revealTrade(id) {
    if (window.TradePortalJournal) window.TradePortalJournal.show("trades", id);
    var tab = doc.getElementById("phone-tab-trades");
    if (tab && doc.body.classList.contains("phone-panels") && tab.getAttribute("aria-pressed") !== "true") tab.click();
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        var nodes = doc.querySelectorAll('[data-trade-id="' + id + '"]');
        var node = null;
        for (var i = 0; i < nodes.length; i++) {
          if (nodes[i].getClientRects().length) { node = nodes[i]; break; }
        }
        revealNode(node || nodes[0] || doc.getElementById("trade-cards") || doc.getElementById("calendar"));
      });
    });
  }

  function formatMoney(value) {
    if (value == null || !Number.isFinite(Number(value))) return "—";
    var amount = Math.abs(Number(value)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (Number(value) > 0) return "+$" + amount;
    if (Number(value) < 0) return "−$" + amount;
    return "$0.00";
  }

  function formatWhen(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || "");
    if (!match) return "—";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var hour = Number(match[4]);
    var suffix = hour >= 12 ? "PM" : "AM";
    var h12 = hour % 12 || 12;
    return months[Number(match[2]) - 1] + " " + Number(match[3]) + ", " + match[1] + ", " + h12 + ":" + match[5] + " " + suffix;
  }

  function formatRate(value) {
    if (value == null) return "—";
    return (value * 100).toFixed(1) + "%";
  }

  function formatFactor(value) {
    if (value == null) return "—";
    if (value === "infinite") return "∞";
    return Number(value).toFixed(2);
  }

  function moneyClass(value) {
    if (value > 0) return "pnl-pos";
    if (value < 0) return "pnl-neg";
    return "pnl-zero";
  }

  function toneFor(value) {
    if (value > 0) return "success";
    if (value < 0) return "danger";
    return "";
  }

  function rulesText(value) {
    if (value === true) return "Yes";
    if (value === false) return "No";
    return "—";
  }

  function qtyText(size) {
    var n = Number(size);
    var label = n === 1 ? "contract" : "contracts";
    return String(n) + " " + label;
  }

  function readFilters() {
    return {
      from: doc.getElementById("filter-from").value,
      to: doc.getElementById("filter-to").value,
      symbol: el.symbolFilter.value,
      setup: doc.getElementById("filter-setup").value.trim(),
      side: doc.getElementById("filter-side").value
    };
  }

  function dashboardTrades() {
    return api.filterTrades(state.trades, readFilters());
  }

  function listedTrades() {
    var filters = readFilters();
    filters.query = doc.getElementById("trade-search").value.trim();
    return api.sortTrades(api.filterTrades(dashboardTrades(), { query: filters.query }), sortKey, sortDir);
  }

  var applyingRemote = false;

  function writeState() {
    if (holdWrites) return false;
    try {
      window.localStorage.setItem(accountKey(), api.serializeJournal(state));
      if (!applyingRemote && activeAccount === accounts.GENERAL) {
        try { doc.dispatchEvent(new CustomEvent("tsc-journal-saved")); }
        catch (err) { /* ignore */ }
      }
      if (window.TscJournalBadge) window.TscJournalBadge.paint(doc);
      return true;
    } catch (err) {
      el.storageError.hidden = false;
      el.storageError.textContent = "This browser could not save the journal. Export a JSON backup, then free up site storage.";
      announce("The journal could not be saved in this browser.");
      return false;
    }
  }

  doc.addEventListener("tsc-journal-apply", function (event) {
    var detail = event.detail || {};
    if (!detail.journal) return;
    var parsed = api.validateImport(detail.journal);
    if (!parsed.ok) return;
    // The legacy Discord sync only applies to General, even while another journal is open.
    if (activeAccount !== accounts.GENERAL) {
      try { window.localStorage.setItem(api.STORAGE_KEY, api.serializeJournal(parsed.journal)); }
      catch (err) { announce("Couldn't save the synced General journal."); }
      if (window.TscJournalBadge) window.TscJournalBadge.paint(doc);
      return;
    }
    state = parsed.journal;
    holdWrites = false;
    applyingRemote = true;
    var saved = writeState();
    applyingRemote = false;
    if (!saved) return;
    el.storageError.hidden = true;
    setLocked(false);
    render();
    var noteDate = doc.getElementById("note-date");
    if (!noteDirty && noteDate && noteDate.value) loadNoteIntoForm(noteDate.value);
  });

  function loadState() {
    var data = api.readCached ? api.readCached(accountKey()) : null;
    if (!api.readCached) {
      var raw = null;
      try { raw = window.localStorage.getItem(accountKey()); }
      catch (err) { raw = null; }
      if (!raw) {
        state = api.emptyJournal();
        holdWrites = false;
        return;
      }
      try { data = JSON.parse(raw); }
      catch (err2) {
        state = api.emptyJournal();
        holdWrites = true;
        return;
      }
    }
    if (data == null) {
      state = api.emptyJournal();
      holdWrites = true;
      return;
    }
    var result = api.validateImport(data);
    if (!result.ok) {
      state = api.emptyJournal();
      holdWrites = true;
      return;
    }
    state = result.journal;
    holdWrites = false;
  }

  function setLocked(locked) {
    ["add-trade", "add-trade-manual", "import-csv", "review-next", "load-sample", "remove-sample", "export-json", "export-csv", "note-form"].forEach(function (id) {
      var node = doc.getElementById(id);
      if (!node) return;
      if (node.tagName === "FORM") {
        Array.prototype.forEach.call(node.querySelectorAll("input, textarea, button"), function (control) {
          control.disabled = locked;
        });
      } else node.disabled = locked;
    });
    el.reset.hidden = !locked;
    doc.documentElement.setAttribute("data-journal-locked", locked ? "1" : "0");
    if (locked) {
      el.storageError.hidden = false;
      el.storageError.textContent = "The saved journal in this browser could not be read, so it was left untouched. Import a JSON backup, or reset this browser's copy.";
    }
  }

  function askConfirm(title, text, okLabel) {
    return new Promise(function (resolve) {
      doc.getElementById("confirm-title").textContent = title;
      doc.getElementById("confirm-text").textContent = text;
      doc.getElementById("confirm-ok").textContent = okLabel;
      function finish(value) {
        el.confirmDialog.removeEventListener("close", onClose);
        resolve(value);
      }
      function onClose() { finish(el.confirmDialog.returnValue === "ok"); }
      el.confirmDialog.addEventListener("close", onClose);
      el.confirmDialog.showModal();
    });
  }

  doc.getElementById("confirm-ok").addEventListener("click", function () { el.confirmDialog.close("ok"); });
  doc.getElementById("confirm-cancel").addEventListener("click", function () { el.confirmDialog.close("cancel"); });

  function renderBanner() {
    var status = api.backupStatus(state, new Date().toISOString());
    el.banner.textContent = status.message;
    el.banner.classList.toggle("is-due", status.remind);
    el.backupStatus.textContent = status.label;
  }

  function renderStats() {
    var filters = readFilters();
    var filtered = dashboardTrades();
    var stats = api.computeStats(filtered);
    var all = state.trades.length;
    el.rangeNote.hidden = !(filters.from && filters.to && filters.from > filters.to);
    el.statsScope.textContent = filtered.length === all
      ? all + " saved trade" + (all === 1 ? "" : "s") + ". Stats use the filters above."
      : filtered.length + " of " + all + " trades match the filters.";
    var winDetail = stats.total
      ? stats.wins + " up, " + stats.losses + " down, " + stats.scratches + " flat"
      : "No closed trades in this view";
    var streakValue = "None";
    var streakTone = "";
    if (stats.streak.type === "win") {
      streakValue = stats.streak.count + (stats.streak.count === 1 ? " win" : " wins");
      streakTone = "success";
    } else if (stats.streak.type === "loss") {
      streakValue = stats.streak.count + (stats.streak.count === 1 ? " loss" : " losses");
      streakTone = "danger";
    }
    if (window.TscJournalDash && window.TscJournalDash.paint) {
      window.TscJournalDash.paint({
        trades: filtered,
        startBalance: readStartBalance(),
        today: localDay(new Date()),
        isJournaled: function (trade) { return !!(api.isJournaled && api.isJournaled(trade)); },
        formatMoney: formatMoney,
        formatWhen: formatWhen,
        onSelect: function (id) { revealTrade(id); }
      });
    } else {
      var cards = [
        ["Total trades", String(stats.total), winDetail, ""],
        ["Win rate", formatRate(stats.winRate), "Share of trades above $0", ""],
        ["Net P&L", formatMoney(stats.netPnl), "Sum of trade P&L", toneFor(stats.netPnl)],
        ["Average win", formatMoney(stats.avgWin), stats.wins ? stats.wins + " winning trades" : "No winning trades", stats.avgWin ? "success" : ""],
        ["Average loss", formatMoney(stats.avgLoss), stats.losses ? stats.losses + " losing trades" : "No losing trades", stats.avgLoss ? "danger" : ""],
        ["Profit factor", formatFactor(stats.profitFactor), "Gross wins divided by gross losses", stats.profitFactor === "infinite" || Number(stats.profitFactor) > 1 ? "success" : Number(stats.profitFactor) < 1 && stats.profitFactor != null ? "danger" : ""],
        ["Best trade", stats.best ? formatMoney(stats.best.pnl) : "—", stats.best ? stats.best.symbol + " · " + formatWhen(stats.best.tradedAt) : "No trades yet", stats.best && stats.best.pnl > 0 ? "success" : ""],
        ["Worst trade", stats.worst ? formatMoney(stats.worst.pnl) : "—", stats.worst ? stats.worst.symbol + " · " + formatWhen(stats.worst.tradedAt) : "No trades yet", stats.worst && stats.worst.pnl < 0 ? "danger" : ""],
        ["Current streak", streakValue, "Latest run of wins or losses", streakTone]
      ];
      el.stats.innerHTML = cards.map(function (card) {
        return '<div class="metric ' + card[3] + '"><div class="val">' + api.escapeHtml(card[1]) + '</div><div class="lbl">' + api.escapeHtml(card[0]) + '</div><div class="det">' + api.escapeHtml(card[2]) + '</div></div>';
      }).join("");
    }
    renderEquity(filtered, stats);
    if (window.TradePortalJournal) window.TradePortalJournal.paint(filtered, state.notes, readFilters());
  }

  function shortDay(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
    if (!match) return "Start";
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return months[Number(match[2]) - 1] + " " + Number(match[3]);
  }
  function readStartBalance() {
    var input = doc.getElementById("start-balance");
    if (input && String(input.value).trim() !== "") {
      var typed = Number(input.value);
      return Number.isFinite(typed) ? typed : 0;
    }
    try {
      var saved = Number(window.localStorage.getItem(balanceKey()));
      return Number.isFinite(saved) ? saved : 0;
    } catch (err) { return 0; }
  }
  function smoothEquityPath(pts) {
    if (pts.length < 2) return "";
    if (pts.length === 2) {
      return "M" + pts[0].x.toFixed(1) + " " + pts[0].y.toFixed(1) + " L" + pts[1].x.toFixed(1) + " " + pts[1].y.toFixed(1);
    }
    var n = pts.length;
    var dx = [];
    var slope = [];
    var i;
    for (i = 0; i < n - 1; i++) {
      dx.push(pts[i + 1].x - pts[i].x);
      slope.push(dx[i] === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx[i]);
    }
    var tangent = new Array(n);
    tangent[0] = slope[0];
    tangent[n - 1] = slope[n - 2];
    for (i = 1; i < n - 1; i++) {
      tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
    }
    for (i = 0; i < n - 1; i++) {
      if (Math.abs(slope[i]) < 1e-6) {
        tangent[i] = 0;
        tangent[i + 1] = 0;
      } else {
        var a = tangent[i] / slope[i];
        var b = tangent[i + 1] / slope[i];
        var hypot = Math.sqrt(a * a + b * b);
        if (hypot > 3) {
          var tau = 3 / hypot;
          tangent[i] = tau * a * slope[i];
          tangent[i + 1] = tau * b * slope[i];
        }
      }
    }
    var path = "M" + pts[0].x.toFixed(1) + " " + pts[0].y.toFixed(1);
    for (i = 0; i < n - 1; i++) {
      var seg = dx[i] / 3;
      var c1x = pts[i].x + seg;
      var c1y = pts[i].y + tangent[i] * seg;
      var c2x = pts[i + 1].x - seg;
      var c2y = pts[i + 1].y - tangent[i + 1] * seg;
      path += " C" + c1x.toFixed(1) + " " + c1y.toFixed(1) + " " + c2x.toFixed(1) + " " + c2y.toFixed(1) + " " + pts[i + 1].x.toFixed(1) + " " + pts[i + 1].y.toFixed(1);
    }
    return path;
  }

  function renderEquity(trades, stats) {
    var marks = api.equityMarks(trades, readStartBalance());
    var points = marks.points;
    if (el.equity._eqObserver) {
      el.equity._eqObserver.disconnect();
      el.equity._eqObserver = null;
    }
    if (points.length < 2) {
      el.equity.innerHTML = '<p class="note">The equity curve shows up after the first trade in this view.</p>';
      return;
    }
    var values = points.map(function (point) { return point.equity; });
    var dataMin = Math.min.apply(null, values);
    var dataMax = Math.max.apply(null, values);
    var min = dataMin;
    var max = dataMax;
    var reach = Math.max(dataMax - dataMin, 1);
    if ((dataMin <= 0 && dataMax >= 0) || Math.min(Math.abs(dataMin), Math.abs(dataMax)) <= reach * 1.5) {
      min = Math.min(min, 0);
      max = Math.max(max, 0);
    }
    if (min === max) { min -= 1; max += 1; }
    var span = max - min;
    min -= span * 0.16;
    max += span * 0.18;
    var width = 720;
    var height = 320;
    var padL = 108;
    var padR = 22;
    var padT = 28;
    var padB = 42;
    var innerW = width - padL - padR;
    var innerH = height - padT - padB;
    function x(index) { return padL + innerW * (index / (points.length - 1)); }
    function y(value) { return padT + innerH * (1 - (value - min) / (max - min)); }
    var plotPts = points.map(function (point, index) {
      return { x: x(index), y: y(point.equity) };
    });
    var line = smoothEquityPath(plotPts);
    var zeroY = y(0);
    var area = line + " L" + plotPts[plotPts.length - 1].x.toFixed(1) + " " + zeroY.toFixed(1) + " L" + plotPts[0].x.toFixed(1) + " " + zeroY.toFixed(1) + " Z";
    var end = points[points.length - 1].equity;
    var yTicks = [];
    var tick;
    for (tick = 0; tick < 4; tick++) yTicks.push(min + (max - min) * (tick / 3));
    if (0 > min && 0 < max) {
      var nearest = 0;
      var best = Infinity;
      yTicks.forEach(function (value, index) {
        var dist = Math.abs(y(value) - y(0));
        if (dist < best) { best = dist; nearest = index; }
      });
      if (best < 22) yTicks[nearest] = 0;
      else yTicks.push(0);
    }
    yTicks.sort(function (a, b) { return a - b; });
    var compact = [];
    yTicks.forEach(function (value) {
      if (!compact.length) { compact.push(value); return; }
      var prev = compact[compact.length - 1];
      if (Math.abs(y(value) - y(prev)) < 16 || formatMoney(value) === formatMoney(prev)) {
        if (Math.abs(value) < 0.005) compact[compact.length - 1] = 0;
        return;
      }
      compact.push(value);
    });
    yTicks = compact;
    var grid = yTicks.filter(function (value) { return Math.abs(value) >= 0.005; }).map(function (value) {
      var yy = y(value).toFixed(1);
      return '<line class="eq-grid" x1="' + padL + '" y1="' + yy + '" x2="' + (width - padR) + '" y2="' + yy + '"></line>';
    }).join("");
    var zero = y(0);
    var zeroLine = zero >= padT && zero <= height - padB
      ? '<line class="eq-zero" x1="' + padL + '" y1="' + zero.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + zero.toFixed(1) + '"></line>'
      : "";
    var yLabels = yTicks.map(function (value) {
      return '<text x="' + (padL - 10) + '" y="' + y(value).toFixed(1) + '" text-anchor="end" dominant-baseline="middle" class="axis-label">' + api.escapeHtml(formatMoney(value)) + "</text>";
    }).join("");
    var tickIndexes = api.equityTickIndexes(points);
    var xKept = [];
    var lastKeptX = -Infinity;
    var finalTick = tickIndexes.length ? tickIndexes[tickIndexes.length - 1] : 0;
    tickIndexes.forEach(function (index, order) {
      var pos = x(index);
      var isEdge = order === 0 || order === tickIndexes.length - 1;
      if (!isEdge && (pos - lastKeptX < 52 || x(finalTick) - pos < 52)) return;
      xKept.push(index);
      lastKeptX = pos;
    });
    var xLabels = xKept.map(function (index, order) {
      var pos = x(index);
      var anchor = "middle";
      if (order === 0 && pos < padL + 8) anchor = "start";
      if (order === xKept.length - 1 && pos > width - padR - 4) anchor = "end";
      return '<text x="' + pos.toFixed(1) + '" y="' + (height - 16) + '" text-anchor="' + anchor + '" class="axis-label">' + api.escapeHtml(shortDay(points[index].tradedAt)) + "</text>";
    }).join("");
    function marker(point, tone) {
      if (!point) return "";
      var cx = x(point.index).toFixed(1);
      var cy = y(point.equity).toFixed(1);
      return '<circle class="eq-ring eq-ring-' + tone + '" cx="' + cx + '" cy="' + cy + '" r="5"></circle>' +
        '<circle class="eq-dot eq-dot-' + tone + '" cx="' + cx + '" cy="' + cy + '" r="2.15"></circle>';
    }
    function callout(point, name) {
      if (!point) return "";
      var place = name === "ATL" ? "below" : "above";
      var text = formatMoney(point.equity) + " · " + shortDay(point.tradedAt);
      return '<div class="eq-callout eq-callout-' + name.toLowerCase() + '" data-place="' + place + '" data-prefer="' + place + '" style="left:' +
        ((x(point.index) / width) * 100).toFixed(2) + "%;top:" + ((y(point.equity) / height) * 100).toFixed(2) + '%" aria-hidden="true">' +
        '<span class="eq-callout-k">' + name + '</span><span class="eq-callout-v">' + api.escapeHtml(text) + "</span></div>";
    }
    var endIndex = points.length - 1;
    var endMarked = (marks.ath && marks.ath.index === endIndex) || (marks.atl && marks.atl.index === endIndex);
    var endMark = endMarked ? "" :
      '<circle class="eq-end-ring" cx="' + x(endIndex).toFixed(1) + '" cy="' + y(end).toFixed(1) + '" r="4.25"></circle>' +
      '<circle class="eq-end-dot" cx="' + x(endIndex).toFixed(1) + '" cy="' + y(end).toFixed(1) + '" r="1.8"></circle>';
    var label = "Equity curve across " + (points.length - 1) + " trades, ending at " + formatMoney(end) + ".";
    var rows = points.slice(1).map(function (point) {
      return "<tr><td>" + api.escapeHtml(formatWhen(point.tradedAt)) + "</td><td>" + api.escapeHtml(formatMoney(point.equity)) + "</td></tr>";
    }).join("");
    function chip(tone, name, value) {
      return '<span class="equity-chip equity-chip-' + tone + '"><span class="equity-chip-k">' + name + '</span><span class="equity-chip-v">' + api.escapeHtml(formatMoney(value)) + "</span></span>";
    }
    var chips = '<div class="equity-stats">' +
      chip("ath", "ATH", marks.ath.equity) +
      chip("atl", "ATL", marks.atl.equity) +
      chip("dd", "Drawdown", marks.drawdown) +
      "</div>";
    el.equity.innerHTML = chips +
      '<div class="equity-frame"><div class="equity-plot">' +
      '<svg viewBox="0 0 ' + width + " " + height + '" role="img" aria-label="' + api.escapeHtml(label) + '">' +
      "<title>" + api.escapeHtml(label) + "</title>" +
      "<defs><linearGradient id=\"eq-fill\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\">" +
      '<stop offset="0%" stop-color="var(--eq-line)" stop-opacity="0.30"/>' +
      '<stop offset="100%" stop-color="var(--eq-line)" stop-opacity="0"/>' +
      "</linearGradient></defs>" +
      grid + zeroLine +
      '<path class="eq-area" d="' + area + '" fill="url(#eq-fill)"></path>' +
      '<path class="eq-line" d="' + line + '"></path>' +
      endMark +
      marker(marks.atl, "atl") + marker(marks.ath, "ath") +
      yLabels + xLabels +
      "</svg>" +
      callout(marks.ath, "ATH") + callout(marks.atl, "ATL") +
      '<div class="equity-tip" id="equity-tip" hidden></div></div></div>' +
      '<p class="note equity-summary">Ends at ' + api.escapeHtml(formatMoney(end)) + " after " + stats.total + " trade" + (stats.total === 1 ? "" : "s") + ".</p>" +
      '<table class="sr-only"><caption>Cumulative profit and loss after each trade</caption><thead><tr><th>Trade time</th><th>Equity</th></tr></thead><tbody>' + rows + "</tbody></table>";
    var plot = el.equity.querySelector(".equity-plot");
    var frame = el.equity.querySelector("svg");
    var tip = doc.getElementById("equity-tip");
    function layoutCallouts() {
      if (!plot) return;
      var nodes = Array.prototype.slice.call(plot.querySelectorAll(".eq-callout"));
      if (!nodes.length) return;
      var bounds = plot.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      var pad = 4;
      var leftLimit = bounds.left + (padL / width) * bounds.width + 2;
      var rightLimit = bounds.right - 6;
      var topLimit = bounds.top + 3;
      var bottomLimit = bounds.bottom - (30 / height) * bounds.height;
      function shift(node, dx, dy) {
        var below = node.getAttribute("data-place") === "below";
        var yExpr = below ? "10px" : "-100% - 10px";
        node.dataset.dx = String(dx);
        node.dataset.dy = String(dy);
        node.style.transform = "translate(calc(-50% + " + dx.toFixed(1) + "px), calc(" + yExpr + " + " + dy.toFixed(1) + "px))";
      }
      nodes.forEach(function (node) {
        var prefer = node.getAttribute("data-prefer") || "above";
        node.setAttribute("data-place", prefer);
        shift(node, 0, 0);
        var box = node.getBoundingClientRect();
        var overflowTop = box.top < topLimit;
        var overflowBottom = box.bottom > bottomLimit;
        if ((prefer === "above" && overflowTop) || (prefer === "below" && overflowBottom)) {
          node.setAttribute("data-place", prefer === "above" ? "below" : "above");
          shift(node, 0, 0);
        }
        box = node.getBoundingClientRect();
        var dx = 0;
        var dy = 0;
        if (box.left < leftLimit) dx = leftLimit - box.left;
        if (box.right > rightLimit) dx -= box.right - rightLimit;
        if (box.top < topLimit) dy = topLimit - box.top;
        if (box.bottom > bottomLimit) dy -= box.bottom - bottomLimit;
        if (dx || dy) shift(node, dx, dy);
      });
      if (nodes.length === 2) {
        var boxA = nodes[0].getBoundingClientRect();
        var boxB = nodes[1].getBoundingClientRect();
        var overlapX = Math.min(boxA.right, boxB.right) - Math.max(boxA.left, boxB.left);
        var overlapY = Math.min(boxA.bottom, boxB.bottom) - Math.max(boxA.top, boxB.top);
        if (overlapX > 2 && overlapY > 2) {
          var lower = boxA.top > boxB.top ? nodes[0] : nodes[1];
          var upperBox = lower === nodes[0] ? boxB : boxA;
          var lowerBox = lower.getBoundingClientRect();
          var push = upperBox.bottom + 6 - lowerBox.top;
          var dx = Number(lower.dataset.dx || 0);
          var dy = Number(lower.dataset.dy || 0) + push;
          shift(lower, dx, dy);
          var again = lower.getBoundingClientRect();
          if (again.bottom > bottomLimit) shift(lower, dx, dy - (again.bottom - bottomLimit));
          if (again.top < topLimit) shift(lower, dx, Number(lower.dataset.dy || 0) + (topLimit - lower.getBoundingClientRect().top));
        }
      }
    }
    layoutCallouts();
    if (window.ResizeObserver && plot) {
      var observer = new ResizeObserver(function () { layoutCallouts(); });
      observer.observe(plot);
      el.equity._eqObserver = observer;
    }
    if (!frame || !tip) return;
    function showTip(clientX, clientY) {
      var rect = frame.getBoundingClientRect();
      if (!rect.width) return;
      var rel = (clientX - rect.left) / rect.width;
      var index = Math.round(rel * (points.length - 1));
      index = Math.max(0, Math.min(points.length - 1, index));
      var point = points[index];
      var trade = point.id ? findTrade(point.id) : null;
      tip.hidden = false;
      tip.textContent = (point.tradedAt ? formatWhen(point.tradedAt) : "Start") + (trade ? " · " + trade.symbol + " " + formatMoney(point.pnl) : "") + " · " + formatMoney(point.equity);
      var left = clientX - rect.left;
      var top = clientY - rect.top - 8;
      tip.style.left = Math.max(8, Math.min(rect.width - 8, left)) + "px";
      tip.style.top = Math.max(8, top) + "px";
    }
    frame.addEventListener("pointermove", function (event) { showTip(event.clientX, event.clientY); });
    frame.addEventListener("pointerdown", function (event) { showTip(event.clientX, event.clientY); });
    frame.addEventListener("pointerleave", function () { tip.hidden = true; });
  }

  function tradeActions(trade) {
    var label = trade.symbol + " " + formatWhen(trade.tradedAt);
    var journalBtn = api.isJournaled(trade) ? "" : '<button type="button" class="btn" data-action="journal" data-id="' + api.escapeHtml(trade.id) + '">Journal this</button>';
    return '<button type="button" class="btn" data-action="inspect" data-id="' + api.escapeHtml(trade.id) + '">View</button>' + journalBtn + '<button type="button" class="btn" data-action="edit" data-id="' + api.escapeHtml(trade.id) + '">Edit <span class="sr-only">' + api.escapeHtml(label) + "</span></button>" +
      '<button type="button" class="btn danger" data-action="delete" data-id="' + api.escapeHtml(trade.id) + '">Delete <span class="sr-only">' + api.escapeHtml(label) + "</span></button>";
  }

  function chartBits(trade) {
    if (!trade.chartUrl) return "";
    var safe = api.escapeHtml(trade.chartUrl);
    return '<a class="chart-link" href="' + safe + '" target="_blank" rel="noopener noreferrer">Chart screenshot</a>' +
      '<img class="chart-thumb" alt="Chart screenshot for ' + api.escapeHtml(trade.symbol) + '" src="' + safe + '" referrerpolicy="no-referrer">';
  }

  function renderList() {
    var filters = readFilters();
    var search = doc.getElementById("trade-search").value.trim();
    var rows = listedTrades();
    var filteredCount = dashboardTrades().length;
    var hasTrades = state.trades.length > 0;
    var rangeBad = filters.from && filters.to && filters.from > filters.to;
    el.empty.hidden = hasTrades || holdWrites;
    el.filterEmpty.hidden = !hasTrades || rows.length > 0 || rangeBad;
    if (!el.filterEmpty.hidden) {
      el.filterEmpty.textContent = search && filteredCount > 0 ? "No trades match this search." : "No trades match these filters.";
    }
    el.tableWrap.hidden = rows.length === 0;
    el.tradeCards.hidden = rows.length === 0;
    var searchNote = search ? " Search only narrows the list." : "";
    el.listCount.textContent = hasTrades ? "Showing " + rows.length + " of " + filteredCount + " filtered trades." + searchNote : "";
    el.tradeBody.innerHTML = rows.map(function (trade) {
      return '<tr data-trade-id="' + api.escapeHtml(trade.id) + '">' +
        "<td>" + api.escapeHtml(formatWhen(trade.tradedAt)) + "</td>" +
        "<td><strong>" + api.escapeHtml(trade.symbol) + "</strong>" + (trade.sample ? ' <span class="badge">Sample</span>' : "") + (!api.isJournaled(trade) ? ' <span class="badge">Journal this</span>' : "") + "</td>" +
        '<td class="' + (trade.side === "short" ? "side-short" : "side-long") + '">' + (trade.side === "short" ? "Short" : "Long") + "</td>" +
        "<td>" + api.escapeHtml(String(trade.size)) + "</td>" +
        "<td>" + (trade.entry == null ? "—" : api.escapeHtml(String(trade.entry))) + "</td>" +
        "<td>" + (trade.exit == null ? "—" : api.escapeHtml(String(trade.exit))) + "</td>" +
        '<td class="' + moneyClass(trade.pnl) + '">' + api.escapeHtml(formatMoney(trade.pnl)) + "</td>" +
        '<td class="setup">' + api.escapeHtml(trade.setup || "—") + "</td>" +
        "<td>" + rulesText(trade.followedRules) + "</td>" +
        '<td><div class="row-actions">' + tradeActions(trade) + "</div></td>" +
        "</tr>";
    }).join("");
    el.tradeCards.innerHTML = rows.map(function (trade) {
      var tags = [trade.setup].concat(trade.tags || []).filter(Boolean).join(", ");
      return '<article class="trade-card" data-trade-id="' + api.escapeHtml(trade.id) + '">' +
        '<div class="trade-card-top"><strong>' + api.escapeHtml(trade.symbol) + "</strong>" +
        '<span class="' + (trade.side === "short" ? "side-short" : "side-long") + '">' + (trade.side === "short" ? "Short" : "Long") + "</span>" +
        (trade.sample ? '<span class="badge">Sample</span>' : "") +
        (!api.isJournaled(trade) ? '<span class="badge">Journal this</span>' : "") +
        '<span class="' + moneyClass(trade.pnl) + '">' + api.escapeHtml(formatMoney(trade.pnl)) + "</span></div>" +
        "<p>" + api.escapeHtml(formatWhen(trade.tradedAt)) + " · " + api.escapeHtml(qtyText(trade.size)) + "</p>" +
        "<p>" + api.escapeHtml(tags || "No setup") + " · Rules: " + rulesText(trade.followedRules) + "</p>" +
        (trade.notes ? '<p class="note-snippet">' + api.escapeHtml(trade.notes) + "</p>" : "") +
        ((trade.summary || trade.setup) ? '<p class="summary-snippet">' + api.escapeHtml(trade.summary || api.writeTradeSummary(trade)) + "</p>" : "") +
        chartBits(trade) +
        '<div class="row-actions">' + tradeActions(trade) + "</div></article>";
    }).join("");
    Array.prototype.forEach.call(doc.querySelectorAll(".chart-thumb"), function (img) {
      img.addEventListener("error", function () { img.hidden = true; });
    });
    updateSortHeaders();
  }

  function updateSortHeaders() {
    Array.prototype.forEach.call(doc.querySelectorAll(".trade-table th"), function (th) {
      var button = th.querySelector("[data-sort]");
      if (!button) return;
      var key = button.getAttribute("data-sort");
      if (key === sortKey) th.setAttribute("aria-sort", sortDir === "asc" ? "ascending" : "descending");
      else th.setAttribute("aria-sort", "none");
    });
    var select = doc.getElementById("trade-sort");
    var wanted = sortKey + ":" + sortDir;
    Array.prototype.forEach.call(select.options, function (option) {
      if (option.value === wanted) select.value = wanted;
    });
  }

  function fillFilterChoices() {
    var current = el.symbolFilter.value;
    var symbols = [];
    var setups = [];
    state.trades.forEach(function (trade) {
      if (symbols.indexOf(trade.symbol) === -1) symbols.push(trade.symbol);
      if (trade.setup && setups.indexOf(trade.setup) === -1) setups.push(trade.setup);
      (trade.tags || []).forEach(function (tag) {
        if (setups.indexOf(tag) === -1) setups.push(tag);
      });
    });
    symbols.sort();
    setups.sort();
    el.symbolFilter.innerHTML = '<option value="">All symbols</option>' + symbols.map(function (symbol) {
      return '<option value="' + api.escapeHtml(symbol) + '">' + api.escapeHtml(symbol) + "</option>";
    }).join("");
    if (current && symbols.indexOf(current) !== -1) el.symbolFilter.value = current;
    el.setupList.innerHTML = setups.map(function (setup) {
      return '<option value="' + api.escapeHtml(setup) + '"></option>';
    }).join("");
  }

  function renderSampleButtons() {
    var hasSample = state.trades.some(function (trade) { return trade.sample; }) || state.notes.some(function (note) { return note.sample; });
    el.loadSample.hidden = hasSample || state.trades.length > 0;
    el.removeSample.hidden = !hasSample;
  }

  // The Daily notes section was removed from the Journal page. Its handlers stay wired to an
  // inert detached element when the markup is absent, so nothing throws; stored notes are kept.
  function onNoteElement(target) {
    var node = typeof target === "string" ? doc.getElementById(target) : target;
    return node || doc.createElement("div");
  }

  function renderNotes() {
    if (!el.noteList) return; // Daily notes section removed from the page; stored notes are untouched.
    var notes = state.notes.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    if (!notes.length) {
      el.noteList.innerHTML = '<li class="empty-state">No daily notes yet. Write today\'s plan above.</li>';
      return;
    }
    el.noteList.innerHTML = notes.map(function (note) {
      var bits = [];
      if (note.plan) bits.push("Plan: " + note.plan);
      if (note.review) bits.push("Review: " + note.review);
      var snippet = bits.join(" ").replace(/\s+/g, " ");
      if (snippet.length > 160) snippet = snippet.slice(0, 157) + "…";
      return "<li><button type=\"button\" class=\"linkish\" data-note-date=\"" + api.escapeHtml(note.date) + "\">" +
        api.escapeHtml(note.date) + (note.sample ? " · Sample" : "") + "</button><p class=\"note-snippet\">" +
        api.escapeHtml(snippet) + "</p></li>";
    }).join("");
  }

  function render() {
    renderBanner();
    fillFilterChoices();
    renderStats();
    renderList();
    renderSampleButtons();
    renderNotes();
    syncNoteDelete();
    renderHow();
    renderInsights();
    renderLatest();
    renderReview();
    renderPlanGuide();
    renderRecap();
    renderCalendar();
    if (dayOpen && doc.getElementById("day-dialog") && doc.getElementById("day-dialog").open) paintDay();
  }

  function findTrade(id) {
    for (var i = 0; i < state.trades.length; i++) if (state.trades[i].id === id) return state.trades[i];
    return null;
  }

  function findNoteByDate(date) {
    for (var i = 0; i < state.notes.length; i++) if (state.notes[i].date === date) return state.notes[i];
    return null;
  }

  function syncNoteDelete() {
    if (!el.noteDelete || !doc.getElementById("note-date")) return;
    var note = findNoteByDate(doc.getElementById("note-date").value);
    el.noteDelete.hidden = !note;
  }

  function loadNoteIntoForm(date) {
    if (!doc.getElementById("note-plan") || !doc.getElementById("note-review")) { noteDirty = false; return; }
    var note = findNoteByDate(date);
    doc.getElementById("note-plan").value = note ? note.plan : "";
    doc.getElementById("note-review").value = note ? note.review : "";
    noteDirty = false;
    planTyped = false;
    reviewTyped = false;
    loadPlanFromNote(note);
    renderRecap();
    syncNoteDelete();
  }

  function showFormErrors(errors) {
    var box = doc.getElementById("form-errors");
    if (!errors.length) { box.hidden = true; box.textContent = ""; return; }
    box.hidden = false;
    box.textContent = errors.join(" ");
    box.focus && box.setAttribute("tabindex", "-1");
    box.focus();
  }

  function setSide(side) {
    doc.getElementById("side-long").setAttribute("aria-pressed", side === "short" ? "false" : "true");
    doc.getElementById("side-short").setAttribute("aria-pressed", side === "short" ? "true" : "false");
  }

  function currentSide() {
    return doc.getElementById("side-short").getAttribute("aria-pressed") === "true" ? "short" : "long";
  }

  function setAdherence(mode) {
    doc.getElementById("rules-yes").setAttribute("aria-pressed", mode === "all" ? "true" : "false");
    doc.getElementById("rules-partly").setAttribute("aria-pressed", mode === "partly" ? "true" : "false");
    doc.getElementById("rules-no").setAttribute("aria-pressed", mode === "none" ? "true" : "false");
    doc.getElementById("rules-unset").setAttribute("aria-pressed", mode !== "all" && mode !== "partly" && mode !== "none" ? "true" : "false");
  }

  function currentAdherence() {
    if (doc.getElementById("rules-yes").getAttribute("aria-pressed") === "true") return "all";
    if (doc.getElementById("rules-partly").getAttribute("aria-pressed") === "true") return "partly";
    if (doc.getElementById("rules-no").getAttribute("aria-pressed") === "true") return "none";
    return "";
  }

  function setRules(value) {
    setAdherence(value === true ? "all" : value === false ? "none" : "");
  }

  function currentRules() {
    var mode = currentAdherence();
    if (mode === "all") return true;
    if (mode === "partly" || mode === "none") return false;
    return null;
  }

  function clearChips(kind) {
    Array.prototype.forEach.call(doc.querySelectorAll('[data-chip="' + kind + '"]'), function (chip) {
      chip.setAttribute("aria-pressed", "false");
    });
  }

  function pressChips(kind, tags) {
    clearChips(kind);
    var known = {};
    Array.prototype.forEach.call(doc.querySelectorAll('[data-chip="' + kind + '"]'), function (chip) {
      known[chip.textContent.trim().toLowerCase()] = chip;
    });
    var extra = [];
    (tags || []).forEach(function (tag) {
      var chip = known[String(tag).toLowerCase()];
      if (chip) chip.setAttribute("aria-pressed", "true");
      else extra.push(tag);
    });
    return extra;
  }

  function selectedChips(kind) {
    var tags = [];
    Array.prototype.forEach.call(doc.querySelectorAll('[data-chip="' + kind + '"]'), function (chip) {
      if (chip.getAttribute("aria-pressed") === "true") tags.push(chip.textContent.trim());
    });
    return tags;
  }

  function blankForm() {
    editingId = null;
    pointAuto = true;
    lastAutoSymbol = "MNQ";
    doc.getElementById("trade-dialog-title").textContent = "Add trade";
    doc.getElementById("trade-when").value = localDateTime(new Date());
    doc.getElementById("trade-symbol").value = "MNQ";
    doc.getElementById("trade-size").value = "1";
    doc.getElementById("trade-point").value = "2";
    doc.getElementById("trade-entry").value = "";
    doc.getElementById("trade-exit").value = "";
    doc.getElementById("trade-stop").value = "";
    doc.getElementById("trade-target").value = "";
    doc.getElementById("trade-pnl").value = "";
    setTradeSign(false);
    doc.getElementById("trade-setup").value = "";
    doc.getElementById("trade-tags").value = "";
    doc.getElementById("trade-emotions").value = "";
    doc.getElementById("trade-mistakes").value = "";
    doc.getElementById("trade-notes").value = "";
    doc.getElementById("trade-chart").value = "";
    doc.getElementById("trade-summary").value = "";
    preserved = null;
    doc.getElementById("calc-hint").textContent = "MNQ is $2/pt, NQ $20/pt, ES $50/pt, MES $5/pt. Long points are exit minus entry. You can type P&L yourself.";
    setSide("long");
    setAdherence("");
    clearChips("emotion");
    clearChips("mistake");
    doc.getElementById("sample-edit-note").hidden = true;
    showFormErrors([]);
  }

  function fillForm(trade) {
    editingId = trade.id;
    pointAuto = false;
    lastAutoSymbol = trade.symbol;
    doc.getElementById("trade-dialog-title").textContent = "Edit trade";
    doc.getElementById("trade-when").value = trade.tradedAt;
    doc.getElementById("trade-symbol").value = trade.symbol;
    doc.getElementById("trade-size").value = String(trade.size);
    doc.getElementById("trade-point").value = trade.pointValue == null ? "" : String(trade.pointValue);
    doc.getElementById("trade-entry").value = trade.entry == null ? "" : String(trade.entry);
    doc.getElementById("trade-exit").value = trade.exit == null ? "" : String(trade.exit);
    doc.getElementById("trade-stop").value = trade.stop == null ? "" : String(trade.stop);
    doc.getElementById("trade-target").value = trade.target == null ? "" : String(trade.target);
    paintTradePnl(trade.pnl);
    doc.getElementById("trade-setup").value = trade.setup || "";
    doc.getElementById("trade-tags").value = (trade.tags || []).join(", ");
    doc.getElementById("trade-notes").value = trade.notes || "";
    doc.getElementById("trade-chart").value = trade.chartUrl || "";
    doc.getElementById("trade-summary").value = trade.summary || "";
    preserved = trade;
    setSide(trade.side);
    setAdherence(trade.planAdherence || (trade.followedRules === true ? "all" : trade.followedRules === false ? "none" : ""));
    doc.getElementById("trade-emotions").value = pressChips("emotion", trade.emotions).join(", ");
    doc.getElementById("trade-mistakes").value = pressChips("mistake", trade.mistakes).join(", ");
    doc.getElementById("sample-edit-note").hidden = !trade.sample;
    showFormErrors([]);
  }

  function openTradeDialog(trade) {
    lastFocus = doc.activeElement;
    if (trade) fillForm(trade);
    else blankForm();
    el.tradeDialog.showModal();
    doc.getElementById("trade-when").focus();
  }

  function closeTradeDialog() {
    if (el.tradeDialog.open) el.tradeDialog.close();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function numberOrNull(id) {
    var value = doc.getElementById(id).value.trim();
    if (!value) return null;
    var parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }

  function suggestPoint() {
    var symbol = doc.getElementById("trade-symbol").value;
    var suggested = api.pointValueFor(symbol);
    var previous = api.pointValueFor(lastAutoSymbol);
    var currentRaw = doc.getElementById("trade-point").value.trim();
    var current = currentRaw === "" ? null : Number(currentRaw);
    if (suggested == null) {
      lastAutoSymbol = symbol.trim().toUpperCase();
      return;
    }
    if (pointAuto || currentRaw === "" || current === previous) {
      doc.getElementById("trade-point").value = String(suggested);
      pointAuto = true;
    }
    lastAutoSymbol = symbol.trim().toUpperCase();
  }

  function setTradeSign(loss) {
    doc.getElementById("trade-pnl-win").setAttribute("aria-pressed", loss ? "false" : "true");
    doc.getElementById("trade-pnl-loss").setAttribute("aria-pressed", loss ? "true" : "false");
  }

  function tradeIsLoss() {
    return doc.getElementById("trade-pnl-loss").getAttribute("aria-pressed") === "true";
  }

  function paintTradePnl(value) {
    var parsed = api.signedPnl(value, false);
    setTradeSign(parsed.loss);
    doc.getElementById("trade-pnl").value = parsed.display;
  }

  function tradePnlText() {
    return api.signedPnl(doc.getElementById("trade-pnl").value, tradeIsLoss()).text;
  }

  function calculatePnl() {
    var pnl = api.calcPnlFromPrices({
      side: currentSide(),
      entry: numberOrNull("trade-entry"),
      exit: numberOrNull("trade-exit"),
      size: numberOrNull("trade-size"),
      pointValue: numberOrNull("trade-point")
    });
    var hint = doc.getElementById("calc-hint");
    if (pnl == null) {
      hint.textContent = "Enter entry, exit, contracts, and point value to calculate P&L.";
      return;
    }
    paintTradePnl(pnl);
    hint.textContent = "Filled " + formatMoney(pnl) + " from prices. You can still type over it.";
  }

  function saveTrade(event) {
    event.preventDefault();
    var now = new Date().toISOString();
    var existing = editingId ? findTrade(editingId) : null;
    var calculated = api.calcPnlFromPrices({
      side: currentSide(),
      entry: numberOrNull("trade-entry"),
      exit: numberOrNull("trade-exit"),
      size: numberOrNull("trade-size"),
      pointValue: numberOrNull("trade-point")
    });
    var pnlText = tradePnlText();
    var pnlValue = pnlText === "" ? null : Number(pnlText);
    if (pnlText !== "" && !Number.isFinite(pnlValue)) pnlValue = pnlText;
    var pnlMode = calculated != null && typeof pnlValue === "number" && Math.abs(pnlValue - calculated) < 0.001 ? "points" : "manual";
    var raw = {
      id: existing ? existing.id : api.createId(),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      tradedAt: doc.getElementById("trade-when").value,
      symbol: doc.getElementById("trade-symbol").value,
      side: currentSide(),
      size: doc.getElementById("trade-size").value,
      entry: doc.getElementById("trade-entry").value,
      exit: doc.getElementById("trade-exit").value,
      stop: doc.getElementById("trade-stop").value,
      target: doc.getElementById("trade-target").value,
      pnl: pnlText,
      pnlMode: pnlMode,
      pointValue: doc.getElementById("trade-point").value,
      setup: doc.getElementById("trade-setup").value,
      tags: doc.getElementById("trade-tags").value,
      followedRules: currentRules(),
      emotions: selectedChips("emotion").concat(api.parseTagList(doc.getElementById("trade-emotions").value)),
      mistakes: selectedChips("mistake").concat(api.parseTagList(doc.getElementById("trade-mistakes").value)),
      notes: doc.getElementById("trade-notes").value,
      chartUrl: doc.getElementById("trade-chart").value,
      sample: false,
      planAdherence: currentAdherence(),
      summary: doc.getElementById("trade-summary").value,
      session: preserved ? preserved.session : "",
      confluences: preserved ? preserved.confluences : [],
      brokenRules: preserved ? preserved.brokenRules : [],
      emotionBefore: preserved ? preserved.emotionBefore : "",
      emotionDuring: preserved ? preserved.emotionDuring : "",
      exitReason: preserved ? preserved.exitReason : "",
      grade: preserved ? preserved.grade : "",
      backtest: preserved ? preserved.backtest : "",
      answers: preserved ? preserved.answers : {},
      importHash: preserved ? preserved.importHash : "",
      importSource: preserved ? preserved.importSource : "",
      needsReview: preserved ? preserved.needsReview === true : false,
      entryVersion: api.ENTRY_VERSION
    };
    if (!String(raw.summary || "").trim()) {
      raw.summary = "";
      raw.summaryEdited = false;
    } else {
      raw.summaryEdited = true;
    }
    var result = api.normalizeTrade(raw);
    if (!result.ok) {
      showFormErrors(result.errors);
      return;
    }
    var previousTrade = state;
    state = api.upsertTrade(state, result.trade);
    if (!writeState()) {
      state = previousTrade;
      showSaveError("Couldn't save this trade.");
      return;
    }
    closeTradeDialog();
    focusMonth(result.trade.tradedAt);
    render();
    showSaved("Saved");
    revealTrade(result.trade.id);
    announce("Saved");
  }

  function onTradeClick(event) {
    var button = event.target.closest("[data-action]");
    if (!button) return;
    var trade = findTrade(button.getAttribute("data-id"));
    if (!trade) return;
    if (button.getAttribute("data-action") === "inspect") {
      if (window.TradePortalJournal) window.TradePortalJournal.show("trades", trade.id);
      return;
    }
    if (button.getAttribute("data-action") === "journal") {
      doc.dispatchEvent(new CustomEvent("tsc-journal-reflect", { detail: { id: trade.id } }));
      return;
    }
    if (button.getAttribute("data-action") === "edit") {
      if (!api.isJournaled(trade)) {
        doc.dispatchEvent(new CustomEvent("tsc-journal-reflect", { detail: { id: trade.id } }));
        return;
      }
      if (trade.summary) openGuide(trade, "summary");
      else openTradeDialog(trade);
      return;
    }
    if (button.getAttribute("data-action") !== "delete") return;
    askConfirm(
      "Delete this trade?",
      trade.symbol + " · " + formatWhen(trade.tradedAt) + " · " + formatMoney(trade.pnl) + ". This removes it from this browser. Import can bring it back only if a backup still has a newer copy.",
      "Delete trade"
    ).then(function (yes) {
      if (!yes) return;
      state = api.deleteRecord(state, "trade", trade.id, new Date().toISOString());
      if (!writeState()) return;
      render();
      announce("Trade deleted.");
    });
  }

  function showImportErrors(errors) {
    pendingImport = null;
    doc.getElementById("import-preview").hidden = true;
    doc.getElementById("import-confirm").hidden = true;
    var box = doc.getElementById("import-errors");
    box.hidden = false;
    box.innerHTML = "<strong>This file was not imported.</strong><ul>" + errors.map(function (error) {
      return "<li>" + api.escapeHtml(error) + "</li>";
    }).join("") + "</ul>";
    if (!el.importDialog.open) el.importDialog.showModal();
  }

  function showImportPreview(plan) {
    doc.getElementById("import-errors").hidden = true;
    doc.getElementById("import-confirm").hidden = true;
    doc.getElementById("import-preview").hidden = false;
    doc.getElementById("import-summary").textContent =
      "This file has " + plan.fileTrades + " trade" + (plan.fileTrades === 1 ? "" : "s") +
      " and " + plan.fileNotes + " daily note" + (plan.fileNotes === 1 ? "" : "s") +
      ". Merge would add " + plan.addTrades + " trade" + (plan.addTrades === 1 ? "" : "s") +
      " and update " + plan.updateTrades + ". " + plan.skipTrades + " trade" + (plan.skipTrades === 1 ? "" : "s") +
      " would be skipped. This browser currently has " + plan.localTrades + " trade" + (plan.localTrades === 1 ? "" : "s") + ".";
    if (!el.importDialog.open) el.importDialog.showModal();
  }

  function finishImport(mode) {
    if (!pendingImport) return;
    state = api.applyImport(state, pendingImport, mode);
    holdWrites = false;
    el.storageError.hidden = true;
    setLocked(false);
    pendingImport = null;
    if (!writeState()) return;
    el.importDialog.close();
    render();
    announce(mode === "replace" ? "Journal replaced from the backup." : "Backup merged into this journal.");
  }

  doc.getElementById("filters").addEventListener("submit", function (event) { event.preventDefault(); });
  ["filter-from", "filter-to", "filter-symbol", "filter-setup", "filter-side"].forEach(function (id) {
    doc.getElementById(id).addEventListener("input", function () { renderStats(); renderList(); renderInsights(); });
    doc.getElementById(id).addEventListener("change", function () { renderStats(); renderList(); renderInsights(); });
  });
  doc.getElementById("filter-clear").addEventListener("click", function () {
    doc.getElementById("filter-from").value = "";
    doc.getElementById("filter-to").value = "";
    el.symbolFilter.value = "";
    doc.getElementById("filter-setup").value = "";
    doc.getElementById("filter-side").value = "";
    renderStats();
    renderList();
    renderInsights();
    announce("Filters cleared.");
  });
  doc.getElementById("trade-search").addEventListener("input", renderList);
  doc.getElementById("trade-sort").addEventListener("change", function (event) {
    var parts = event.target.value.split(":");
    sortKey = parts[0];
    sortDir = parts[1];
    renderList();
  });
  doc.querySelector(".trade-table thead").addEventListener("click", function (event) {
    var button = event.target.closest("[data-sort]");
    if (!button) return;
    var key = button.getAttribute("data-sort");
    if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
    else {
      sortKey = key;
      sortDir = key === "tradedAt" || key === "pnl" ? "desc" : "asc";
    }
    renderList();
  });

  el.addTrade.addEventListener("click", function () {
    doc.dispatchEvent(new CustomEvent("tsc-journal-log"));
  });
  doc.getElementById("add-trade-manual").addEventListener("click", function () { openTradeDialog(null); });
  doc.getElementById("trade-form").addEventListener("submit", saveTrade);
  doc.getElementById("trade-cancel").addEventListener("click", closeTradeDialog);
  doc.getElementById("trade-dismiss").addEventListener("click", closeTradeDialog);
  doc.getElementById("calc-pnl").addEventListener("click", calculatePnl);
  doc.getElementById("trade-symbol").addEventListener("input", suggestPoint);
  doc.getElementById("trade-point").addEventListener("input", function () { pointAuto = false; });
  doc.getElementById("side-long").addEventListener("click", function () { setSide("long"); });
  doc.getElementById("side-short").addEventListener("click", function () { setSide("short"); });
  doc.getElementById("rules-yes").addEventListener("click", function () { setAdherence("all"); });
  doc.getElementById("rules-partly").addEventListener("click", function () { setAdherence("partly"); });
  doc.getElementById("rules-no").addEventListener("click", function () { setAdherence("none"); });
  doc.getElementById("rules-unset").addEventListener("click", function () { setAdherence(""); });
  doc.getElementById("trade-pnl-win").addEventListener("click", function () { setTradeSign(false); });
  doc.getElementById("trade-pnl-loss").addEventListener("click", function () { setTradeSign(true); });
  doc.getElementById("trade-pnl").addEventListener("input", function () {
    var input = doc.getElementById("trade-pnl");
    if (!/^[+-]/.test(input.value)) return;
    var parsed = api.signedPnl(input.value, tradeIsLoss());
    setTradeSign(parsed.loss);
    input.value = parsed.display;
  });
  doc.body.addEventListener("click", function (event) {
    var chip = event.target.closest("[data-chip]");
    if (!chip) return;
    chip.setAttribute("aria-pressed", chip.getAttribute("aria-pressed") === "true" ? "false" : "true");
  });
  el.tradeBody.addEventListener("click", onTradeClick);
  el.tradeCards.addEventListener("click", onTradeClick);

  el.loadSample.addEventListener("click", function () {
    var sample = api.sampleJournal(new Date().toISOString(), api.createId);
    state = api.applyImport(state, sample, "merge");
    if (!writeState()) return;
    render();
    announce("Sample trades loaded. Remove them any time without deleting your own.");
  });
  el.removeSample.addEventListener("click", function () {
    askConfirm(
      "Remove sample trades?",
      "Sample trades and sample notes will be deleted from this browser. Trades you edited and saved stay.",
      "Remove sample trades"
    ).then(function (yes) {
      if (!yes) return;
      state = api.stripSamples(state, new Date().toISOString());
      if (!writeState()) return;
      render();
      announce("Sample trades removed.");
    });
  });

  onNoteElement("note-date").addEventListener("change", function (event) {
    var nextDate = event.target.value;
    var previous = event.target.getAttribute("data-current") || localDay(new Date());
    if (!noteDirty) {
      event.target.setAttribute("data-current", nextDate);
      loadNoteIntoForm(nextDate);
      return;
    }
    askConfirm("Discard unsaved note?", "The plan or review for this day has not been saved.", "Discard changes").then(function (yes) {
      if (!yes) {
        event.target.value = previous;
        return;
      }
      noteDirty = false;
      event.target.setAttribute("data-current", nextDate);
      loadNoteIntoForm(nextDate);
    });
  });
  onNoteElement("note-plan").addEventListener("input", function () { noteDirty = true; planTyped = true; });
  onNoteElement("note-review").addEventListener("input", function () { noteDirty = true; reviewTyped = true; });
  onNoteElement("note-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var now = new Date().toISOString();
    var date = doc.getElementById("note-date").value;
    var existing = findNoteByDate(date);
    var result = api.normalizeNote({
      id: existing ? existing.id : api.createId(),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      date: date,
      plan: doc.getElementById("note-plan").value,
      review: doc.getElementById("note-review").value,
      sample: false,
      planBias: planPick.planBias,
      planLevels: planPick.planLevels,
      planMaxTrades: planPick.planMaxTrades,
      planMaxLoss: planPick.planMaxLoss,
      planFocus: planPick.planFocus,
      checkinFollowed: planPick.checkinFollowed,
      checkinStopped: planPick.checkinStopped,
      checkinLesson: "",
      recap: doc.getElementById("note-review").value,
      recapEdited: reviewTyped
    });
    if (!result.ok) {
      el.noteErrors.hidden = false;
      el.noteErrors.textContent = result.errors.join(" ");
      return;
    }
    el.noteErrors.hidden = true;
    var previousNote = state;
    state = api.upsertNote(state, result.note);
    if (!writeState()) {
      state = previousNote;
      showSaveError("Couldn't save this note.");
      return;
    }
    noteDirty = false;
    focusMonth(result.note.date);
    render();
    showSaved("Saved");
    revealNote(result.note.date);
    announce("Saved");
  });
  onNoteElement(el.noteDelete).addEventListener("click", function () {
    var date = doc.getElementById("note-date").value;
    var note = findNoteByDate(date);
    if (!note) return;
    askConfirm("Delete this daily note?", "The note for " + date + " will be removed from this browser.", "Delete note").then(function (yes) {
      if (!yes) return;
      state = api.deleteRecord(state, "note", note.id, new Date().toISOString());
      if (!writeState()) return;
      noteDirty = false;
      loadNoteIntoForm(date);
      renderNotes();
      renderBanner();
      announce("Daily note deleted.");
    });
  });
  onNoteElement(el.noteList).addEventListener("click", function (event) {
    var button = event.target.closest("[data-note-date]");
    if (!button) return;
    var date = button.getAttribute("data-note-date");
    doc.getElementById("note-date").value = date;
    doc.getElementById("note-date").setAttribute("data-current", date);
    loadNoteIntoForm(date);
    doc.getElementById("note-plan").focus();
  });

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var link = doc.createElement("a");
    link.href = url;
    link.download = filename;
    doc.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  doc.getElementById("export-json").addEventListener("click", function () {
    var now = new Date().toISOString();
    state = api.rememberBackup(state, now);
    if (!writeState()) return;
    download("tsc-journal-" + backupName() + "-" + localDay(new Date()) + ".json", api.serializeJournal(state, { exportedAt: now }), "application/json");
    renderBanner();
    announce("JSON backup downloaded.");
  });
  doc.getElementById("export-csv").addEventListener("click", function () {
    var csv = "\uFEFF" + api.tradesToCsv(state.trades);
    download("tsc-journal-" + backupName() + "-trades-" + localDay(new Date()) + ".csv", csv, "text/csv");
    announce("Trade CSV downloaded. The JSON backup is the full copy.");
  });
  doc.getElementById("import-open").addEventListener("click", function () {
    importMode = "json";
    var input = doc.getElementById("import-file");
    input.accept = "application/json,.json";
    input.click();
  });
  doc.getElementById("import-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    var csvFile = importMode === "csv" || /\.csv$/i.test(file.name);
    importMode = "json";
    var importedInto = activeAccount;
    var reader = new FileReader();
    reader.onload = function () {
      if (importedInto !== activeAccount) {
        announce("Journal changed before the file was read. Please import again in the intended journal.");
        return;
      }
      var text = String(reader.result || "");
      if (csvFile) { if (text.length > 5000000) { showSaveError("CSV file is too large. Export a shorter date range."); return; } openCsv(text,""); return; }
      if (text.length > 5000000) {
        showImportErrors(["That file is too large."]);
        return;
      }
      var data;
      try { data = JSON.parse(text); }
      catch (err) {
        showImportErrors(["This file is not valid JSON."]);
        return;
      }
      var result = api.validateImport(data);
      if (!result.ok) {
        showImportErrors(result.errors);
        return;
      }
      pendingImport = result.journal;
      showImportPreview(api.importPlan(holdWrites ? api.emptyJournal() : state, result.journal));
    };
    reader.onerror = function () { if (importedInto === activeAccount) showImportErrors(["That file could not be read."]); };
    reader.readAsText(file);
  });
  doc.getElementById("import-merge").addEventListener("click", function () { finishImport("merge"); });
  doc.getElementById("import-replace").addEventListener("click", function () {
    if (!pendingImport) return;
    doc.getElementById("import-preview").hidden = true;
    doc.getElementById("import-confirm").hidden = false;
    doc.getElementById("import-confirm-text").textContent =
      "Replace will remove " + state.trades.length + " trade" + (state.trades.length === 1 ? "" : "s") +
      " and " + state.notes.length + " daily note" + (state.notes.length === 1 ? "" : "s") +
      " from " + accountName() + " and load the file instead. Export a JSON backup first if you still need this copy.";
  });
  doc.getElementById("import-confirm-back").addEventListener("click", function () {
    doc.getElementById("import-confirm").hidden = true;
    doc.getElementById("import-preview").hidden = false;
  });
  doc.getElementById("import-replace-confirm").addEventListener("click", function () { finishImport("replace"); });
  doc.getElementById("import-close").addEventListener("click", function () {
    pendingImport = null;
    el.importDialog.close();
  });
  el.reset.addEventListener("click", function () {
    askConfirm(
      "Reset this browser's journal?",
      "The saved data that could not be read will be deleted from this browser. This cannot be undone.",
      "Reset journal"
    ).then(function (yes) {
      if (!yes) return;
      try { window.localStorage.removeItem(accountKey()); } catch (err) { /* ignore */ }
      state = api.emptyJournal();
      holdWrites = false;
      el.storageError.hidden = true;
      setLocked(false);
      render();
      announce("Saved journal reset.");
    });
  });


  var guideIndex = 0;
  var guideExisting = null;
  var guide = null;
  var importMode = "json";
  var csvParsed = null;
  var csvNativeId = "";
  var csvRoutes = [];
  var downloads = window.tscTradePortal && window.tscTradePortal.journalDownloads;
  var downloadStatus = {enabled:false,pending:[],message:""};
  var autoBusy = false;
  var autoSeen = new Set();
  var csvMapping = null;
  var planPick = blankPlan();
  var planTyped = false;
  var reviewTyped = false;
  var preserved = null;

  function coachStore() {
    try { return JSON.parse(window.localStorage.getItem(api.COACH_KEY) || "{}") || {}; }
    catch (err) { return {}; }
  }
  function coachWrite(next) {
    try { window.localStorage.setItem(api.COACH_KEY, JSON.stringify(next)); }
    catch (err) { /* ignore */ }
  }
  function blankPlan() {
    return { planBias: "", planLevels: "", planMaxTrades: null, planMaxLoss: null, planFocus: [], checkinFollowed: "", checkinStopped: "", checkinLesson: "" };
  }
  function blankGuide() {
    return {
      symbol: "MNQ", symbolOther: "", side: "long", size: 1, result: "", pnl: "", pnlMode: "dollars",
      entry: "", exit: "", stop: "", target: "", pointValue: 2, session: "", sessionOverride: false, customWhen: "", setup: "", setupOther: "",
      confluences: [], planAdherence: "", brokenRules: [], emotionBefore: "", emotionDuring: "",
      exitReason: "", grade: "", gradeTouched: false, backtest: "", notes: "", chartUrl: "", fields: {}, summary: "",
      summaryTouched: false, extraMistakes: [], otherOpen: ""
    };
  }
  function stepById(id) {
    var steps = api.WIZARD_STEPS || [];
    for (var i = 0; i < steps.length; i++) if (steps[i].id === id) return steps[i];
    return null;
  }
  function optionId(options, label) {
    var want = String(label || "").trim().toLowerCase();
    var list = options || [];
    for (var i = 0; i < list.length; i++) if (String(list[i].label).toLowerCase() === want || list[i].id === label) return list[i].id;
    return "";
  }
  function idsFor(options, labels) {
    var out = [];
    (labels || []).forEach(function (label) {
      var id = optionId(options, label);
      if (id && out.indexOf(id) === -1) out.push(id);
      else if (!id && label) out.push(label);
    });
    return out;
  }
  function guideFromTrade(trade) {
    var next = blankGuide();
    var known = { MNQ: 1, NQ: 1, ES: 1, MES: 1 };
    if (known[trade.symbol]) next.symbol = trade.symbol;
    else { next.symbol = "other"; next.symbolOther = trade.symbol || ""; }
    next.side = trade.side === "short" ? "short" : "long";
    next.size = trade.size || 1;
    next.pointValue = trade.pointValue == null ? (api.pointValueFor(trade.symbol) || "") : trade.pointValue;
    next.result = trade.result || (trade.pnl > 0 ? "win" : trade.pnl < 0 ? "loss" : "breakeven");
    next.pnl = trade.pnl == null ? "" : String(Math.abs(trade.pnl));
    next.pnlMode = trade.entry != null && trade.exit != null ? "prices" : "dollars";
    next.entry = trade.entry == null ? "" : String(trade.entry);
    next.exit = trade.exit == null ? "" : String(trade.exit);
    next.session = trade.session || "";
    next.sessionOverride = !!trade.session;
    next.customWhen = trade.tradedAt || "";
    next.stop = trade.stop == null ? "" : String(trade.stop);
    next.target = trade.target == null ? "" : String(trade.target);
    next.gradeTouched = !!trade.grade;
    var setup = stepById("setup");
    var setupId = optionId(setup && setup.options, trade.setup);
    if (setupId && setupId !== "other") next.setup = setupId;
    else if (trade.setup) { next.setup = "other"; next.setupOther = trade.setup; }
    var conf = stepById("confluences");
    next.confluences = idsFor(conf && conf.options, trade.confluences);
    next.backtest = trade.backtest || "";
    next.planAdherence = trade.planAdherence || (trade.followedRules === true ? "all" : trade.followedRules === false ? "none" : "");
    var plan = stepById("plan");
    var knownBroken = idsFor(plan && plan.brokenOptions, trade.brokenRules && trade.brokenRules.length ? trade.brokenRules : trade.mistakes);
    next.brokenRules = knownBroken.filter(function (id) { return optionId(plan && plan.brokenOptions, id); });
    next.extraMistakes = (trade.mistakes || []).filter(function (label) {
      return !optionId(plan && plan.brokenOptions, label);
    });
    var emotions = stepById("emotion");
    next.emotionBefore = optionId(emotions && emotions.options, trade.emotionBefore) || "";
    next.emotionDuring = optionId(emotions && emotions.options, trade.emotionDuring) || "";
    next.exitReason = trade.exitReason || "";
    next.grade = trade.grade || "";
    next.notes = trade.notes || "";
    next.chartUrl = trade.chartUrl || "";
    next.summary = trade.summary || "";
    next.summaryTouched = trade.summaryEdited === true;
    next.fields = trade.answers && typeof trade.answers === "object" ? JSON.parse(JSON.stringify(trade.answers)) : {};
    return next;
  }
  function choiceValue(step) {
    if (!step.field) return "";
    if (step.field === "session" || step.field === "backtest" || step.field === "exitReason" || step.field === "grade") return guide[step.field] || "";
    var extra = guide.fields[step.field];
    return extra == null ? "" : extra;
  }
  function setChoice(step, value) {
    if (step.field === "session" || step.field === "backtest" || step.field === "exitReason" || step.field === "grade") guide[step.field] = value;
    else guide.fields[step.field] = value;
    if (step.field === "backtest") guide.backtest = value;
  }
  function chipButtons(options, selected, attr) {
    return '<div class="guide-chips">' + (options || []).map(function (opt) {
      var on = Array.isArray(selected) ? selected.indexOf(opt.id) !== -1 : selected === opt.id;
      return '<button type="button" class="chip" ' + attr + '="' + api.escapeHtml(opt.id) + '" aria-pressed="' + (on ? "true" : "false") + '">' + api.escapeHtml(opt.label) + "</button>";
    }).join("") + "</div>";
  }
  var customStore = api.readCustomStore();
  var CUSTOM_KEY = "tsc-journal-custom-v1";
  function loadCustoms() {
    try { customStore = api.readCustomStore(window.localStorage.getItem(CUSTOM_KEY)); }
    catch (err) { customStore = api.readCustomStore(); }
  }
  function saveCustoms() {
    try { window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(customStore)); }
    catch (err) { /* ignore */ }
  }
  function splitWhen(value) {
    var match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value || "");
    if (!match) {
      var now = localDateTime(new Date());
      return { date: now.slice(0, 10), time: now.slice(11, 16) };
    }
    return { date: match[1], time: match[2] };
  }
  function joinWhen(date, time) {
    if (!date) return "";
    return date + "T" + (time || "00:00");
  }
  function otherRow(kind, label) {
    var open = guide.otherOpen === kind;
    return '<button type="button" class="chip" data-other="' + kind + '" aria-pressed="' + (open ? "true" : "false") + '">Other…</button>' +
      (open ? '<div class="field other-field"><label for="other-' + kind + '">' + api.escapeHtml(label) + '</label><input id="other-' + kind + '" maxlength="40" placeholder="Type your own"><button type="button" class="btn" data-other-add="' + kind + '">Use this</button></div>' : "");
  }
  function customChips(kind, attr, selected) {
    var key = kind === "rule" ? "rules" : kind === "emotion" ? "emotions" : "setups";
    return (customStore[key] || []).map(function (label) {
      var on = Array.isArray(selected) ? selected.indexOf(label) !== -1 : selected === label;
      return '<span class="custom-chip"><button type="button" class="chip" ' + attr + '="' + api.escapeHtml(label) + '" aria-pressed="' + (on ? "true" : "false") + '">' + api.escapeHtml(label) + '</button><button type="button" class="chip-x" data-remove-custom="' + kind + '" data-value="' + api.escapeHtml(label) + '" aria-label="Remove ' + api.escapeHtml(label) + '">×</button></span>';
    }).join("");
  }
  function currentSessionTag() {
    var tag = api.sessionTag(guide.customWhen || localDateTime(new Date()), undefined, guide.sessionOverride ? guide.session : "");
    return tag;
  }
  function resultBlock() {
    var dollars = guide.pnlMode !== "prices";
    return chipButtons([{ id: "win", label: "Win" }, { id: "loss", label: "Loss" }, { id: "breakeven", label: "Breakeven" }], guide.result, "data-result") +
      '<div class="segmented" role="group" aria-label="How to enter the result">' +
      '<button type="button" data-pnl-mode="dollars" aria-pressed="' + dollars + '">Dollar P&amp;L</button>' +
      '<button type="button" data-pnl-mode="prices" aria-pressed="' + (!dollars) + '">Entry and exit</button></div>' +
      (dollars
        ? '<div class="field"><label for="guide-pnl">P&amp;L in dollars</label><input id="guide-pnl" inputmode="decimal" value="' + api.escapeHtml(guide.pnl) + '" placeholder="75"></div>'
        : '<div class="grid"><div class="field"><label for="guide-entry">Entry</label><input id="guide-entry" inputmode="decimal" value="' + api.escapeHtml(guide.entry) + '"></div><div class="field"><label for="guide-exit">Exit</label><input id="guide-exit" inputmode="decimal" value="' + api.escapeHtml(guide.exit) + '"></div></div>' +
          "<p class=\"field-label\">Contracts</p>" + chipButtons([{ id: "1", label: "1" }, { id: "2", label: "2" }, { id: "3", label: "3" }, { id: "5", label: "5" }], String(guide.size), "data-size") +
          '<p class="note" id="guide-calc"></p>');
  }
  function renderStepBody(step) {
    if (step.kind === "details") {
      var when = splitWhen(guide.customWhen);
      var tag = currentSessionTag();
      var override = guide.sessionOverride
        ? "<p class=\"field-label\">Session</p>" + chipButtons(api.SESSIONS, guide.session, "data-session") + '<button type="button" class="btn" id="session-reset">Use the clock</button>'
        : "";
      return "<p class=\"field-label\">Instrument</p>" + chipButtons(step.options, guide.symbol, "data-symbol") +
        (guide.symbol === "other" ? '<div class="field"><label for="guide-symbol-other">Symbol</label><input id="guide-symbol-other" value="' + api.escapeHtml(guide.symbolOther) + '" maxlength="16"></div>' : "") +
        '<p class="field-label">Long or short</p><div class="segmented" role="group" aria-label="Long or short">' +
        '<button type="button" data-side="long" aria-pressed="' + (guide.side !== "short") + '">Long</button>' +
        '<button type="button" data-side="short" aria-pressed="' + (guide.side === "short") + '">Short</button></div>' +
        '<div class="grid"><div class="field"><label for="guide-date">Date</label><input id="guide-date" type="date" value="' + api.escapeHtml(when.date) + '"></div>' +
        '<div class="field"><label for="guide-time">Entry time</label><input id="guide-time" type="time" value="' + api.escapeHtml(when.time) + '"></div></div>' +
        '<p class="session-tag" id="session-tag">' + api.escapeHtml(tag.text || "Session appears when the time is set") + '</p>' +
        '<button type="button" class="text-btn" id="session-change">Change</button>' + override +
        '<p class="field-label">Result</p>' + resultBlock();
    }
    if (step.kind === "setup") {
      var selected = guide.setup === "other" ? guide.setupOther : guide.setup;
      return '<p class="prompt">' + api.escapeHtml(step.title) + "</p>" +
        '<div class="guide-chips">' + chipButtons(step.options.filter(function (opt) { return opt.id !== "other"; }), guide.setup, "data-setup").replace('<div class="guide-chips">', "").replace("</div>", "") +
        customChips("setup", "data-custom-setup", selected) + otherRow("setup", "Your setup") + "</div>" +
        '<p class="field-label">Backtested?</p>' + chipButtons(api.BACKTESTS, guide.backtest, "data-backtest");
    }
    if (step.kind === "plan") {
      var broken = guide.planAdherence && guide.planAdherence !== "all"
        ? '<p class="field-label">Which rule broke?</p><div class="guide-chips">' +
          chipButtons(step.brokenOptions, guide.brokenRules, "data-broken").replace('<div class="guide-chips">', "").replace("</div>", "") +
          customChips("rule", "data-custom-rule", guide.brokenRules) + otherRow("rule", "Which rule") + "</div>"
        : "";
      return '<p class="prompt">' + api.escapeHtml(step.title) + "</p>" + chipButtons(step.options, guide.planAdherence, "data-plan") + broken;
    }
    if (step.kind === "emotion") {
      return '<p class="prompt">' + api.escapeHtml(step.title) + '</p><div class="guide-chips">' +
        chipButtons(step.options, guide.emotionBefore, "data-emotion").replace('<div class="guide-chips">', "").replace("</div>", "") +
        customChips("emotion", "data-custom-emotion", guide.emotionBefore) + otherRow("emotion", "How you felt") + "</div>";
    }
    if (step.kind === "summary") {
      if (!guide.gradeTouched) {
        var heldGrade = guide.grade;
        guide.grade = "";
        guide.grade = api.inferGrade(guidePayload()) || heldGrade;
      }
      var text = guide.summaryTouched ? guide.summary : previewSummary();
      return '<div class="summary-card"><label for="guide-summary">Journal entry</label><textarea id="guide-summary" rows="6">' + api.escapeHtml(text) + "</textarea></div>" +
        '<button type="button" class="btn" id="guide-rewrite">Rewrite from the chips</button>' +
        '<p class="field-label">Grade the execution</p>' + chipButtons(api.WIZARD_STEPS ? [{ id: "A", label: "A" }, { id: "B", label: "B" }, { id: "C", label: "C" }, { id: "D", label: "D" }] : [], guide.grade, "data-grade") +
        '<details class="more-detail"><summary>Add more detail</summary>' +
        '<p class="field-label">Confluences</p>' + chipButtons(api.CONFLUENCES, guide.confluences, "data-multi") +
        '<p class="field-label">Exit reason</p>' + chipButtons([{ id: "target", label: "Target" }, { id: "stop", label: "Stop" }, { id: "manual", label: "Manual" }, { id: "time", label: "Time" }], guide.exitReason, "data-exit") +
        '<div class="field"><label for="guide-note">One line</label><input id="guide-note" maxlength="280" value="' + api.escapeHtml(guide.notes) + '"></div>' +
        '<div class="field"><label for="guide-chart">Screenshot URL</label><input id="guide-chart" type="url" inputmode="url" maxlength="2000" value="' + api.escapeHtml(guide.chartUrl) + '"></div></details>';
    }
    return "<p class=\"note\">This question is not on the page yet.</p>";
  }
  function previewSummary() {
    var draft = api.buildGuideTrade(guidePayload(), { id: "preview", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", tradedAt: guideWhen() });
    return draft.ok ? draft.trade.summary : "";
  }
  function guidePayload() {
    var copy = blankGuide();
    Object.keys(guide).forEach(function (key) { copy[key] = guide[key]; });
    copy.fields = guide.fields;
    return copy;
  }
  function guideWhen() {
    if (guide.customWhen) return guide.customWhen;
    return localDateTime(new Date());
  }
  function showGuideError(message) {
    var box = doc.getElementById("guide-errors");
    box.hidden = !message;
    box.textContent = message || "";
  }
  function renderGuide() {
    var steps = api.WIZARD_STEPS;
    var step = steps[guideIndex];
    doc.getElementById("guide-title").textContent = step.question ? step.title : step.title;
    doc.getElementById("guide-step-label").textContent = step.question ? (step.question + " of 3") : (step.kind === "summary" ? "Review" : "Trade details");
    paintTourProgress(doc.getElementById("guide-progress"), guideIndex, steps.length);
    doc.getElementById("guide-tip").textContent = "Why we track this: " + (step.tip || "");
    doc.getElementById("guide-skip").hidden = !step.optional;
    doc.getElementById("guide-back").hidden = guideIndex === 0;
    doc.getElementById("guide-next").textContent = guideIndex === steps.length - 1 ? "Save trade" : "Next";
    doc.getElementById("guide-step").innerHTML = renderStepBody(step);
    showGuideError("");
    if (step.kind === "result" && guide.pnlMode === "prices") updateGuideCalc();
  }
  function updateGuideCalc() {
    var node = doc.getElementById("guide-calc");
    if (!node) return;
    var pnl = api.calcPnlFromPrices({
      side: guide.side, entry: guide.entry, exit: guide.exit, size: guide.size || 1,
      pointValue: guide.pointValue === "" ? api.pointValueFor(guide.symbol === "other" ? guide.symbolOther : guide.symbol) : guide.pointValue
    });
    node.textContent = pnl == null ? "Enter entry and exit. The journal does the dollar math." : "That's " + formatMoney(pnl) + ".";
  }
  function guideError(step) {
    if (step.optional) return "";
    if (step.kind === "details") {
      if (guide.symbol === "other" && !String(guide.symbolOther || "").trim()) return "Type the symbol.";
      if (guide.side !== "long" && guide.side !== "short") return "Pick long or short.";
      if (!guide.customWhen) return "Set the date and entry time.";
      if (guide.pnlMode === "prices") {
        var pnl = api.calcPnlFromPrices({ side: guide.side, entry: guide.entry, exit: guide.exit, size: guide.size || 1, pointValue: guide.pointValue });
        return pnl == null ? "Enter entry and exit so the P&L can be calculated." : "";
      }
      if (guide.result !== "win" && guide.result !== "loss" && guide.result !== "breakeven") return "Pick win, loss, or breakeven.";
      if (guide.result !== "breakeven" && !Number.isFinite(Number(guide.pnl))) return "Enter the P&L in dollars.";
      return "";
    }
    if (step.kind === "setup") {
      if (!guide.setup) return "Pick the setup, or choose Other and type one.";
      if (guide.setup === "other" && !String(guide.setupOther || "").trim()) return "Type the setup.";
      return "";
    }
    if (step.kind === "plan" && !guide.planAdherence) return "Pick whether you stuck to the plan.";
    if (step.kind === "emotion" && !guide.emotionBefore) return "Pick how you were feeling, or choose Other and type it.";
    return "";
  }
  function clearStep(step) {
    if (step.kind === "choice") setChoice(step, "");
    if (step.kind === "multi") guide.confluences = [];
    if (step.kind === "setup") { guide.setup = ""; guide.setupOther = ""; }
    if (step.kind === "emotions") { guide.emotionBefore = ""; guide.emotionDuring = ""; }
    if (step.kind === "note") { guide.notes = ""; guide.chartUrl = ""; }
    if (step.kind === "plan") { guide.planAdherence = ""; guide.brokenRules = []; }
    if (step.field) guide.fields[step.field] = step.kind === "multi" ? [] : "";
  }
  function readGuideInputs() {
    var other = doc.getElementById("guide-symbol-other");
    if (other) guide.symbolOther = other.value;
    var setupOther = doc.getElementById("guide-setup-other");
    if (setupOther) guide.setupOther = setupOther.value;
    var pnl = doc.getElementById("guide-pnl");
    if (pnl) {
      var typed = pnl.value.trim();
      if (/^-/.test(typed)) {
        guide.result = "loss";
        var parsed = api.signedPnl(typed, true);
        pnl.value = parsed.display;
        Array.prototype.forEach.call(doc.querySelectorAll("[data-result]"), function (button) {
          button.setAttribute("aria-pressed", button.getAttribute("data-result") === "loss" ? "true" : "false");
        });
        guide.pnl = parsed.display;
      } else guide.pnl = typed.replace(/^\+/, "");
    }
    var entry = doc.getElementById("guide-entry");
    if (entry) guide.entry = entry.value.trim();
    var exit = doc.getElementById("guide-exit");
    if (exit) guide.exit = exit.value.trim();
    var date = doc.getElementById("guide-date");
    var time = doc.getElementById("guide-time");
    if (date) guide.customWhen = joinWhen(date.value, time ? time.value : "");
    var note = doc.getElementById("guide-note");
    if (note) guide.notes = note.value;
    var chart = doc.getElementById("guide-chart");
    if (chart) guide.chartUrl = chart.value.trim();
    var summary = doc.getElementById("guide-summary");
    if (summary) guide.summary = summary.value;
    if (guide.symbol !== "other") guide.pointValue = api.pointValueFor(guide.symbol) || guide.pointValue;
  }
  function openGuide(trade, startId) {
    guideExisting = trade || null;
    loadCustoms();
    guide = trade ? guideFromTrade(trade) : blankGuide();
    if (!guide.customWhen) guide.customWhen = localDateTime(new Date());
    guideIndex = 0;
    if (startId) {
      api.WIZARD_STEPS.forEach(function (step, index) { if (step.id === startId) guideIndex = index; });
    }
    lastFocus = doc.activeElement;
    renderGuide();
    doc.getElementById("guide-dialog").showModal();
  }
  function closeGuide() {
    var dialog = doc.getElementById("guide-dialog");
    if (dialog.open) dialog.close();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function saveGuide() {
    readGuideInputs();
    var now = new Date().toISOString();
    var existing = guideExisting;
    if (!guide.sessionOverride) guide.session = api.sessionFromLocal(guideWhen()).id;
    if (!guide.gradeTouched) guide.grade = api.inferGrade(guidePayload());
    var result = api.buildGuideTrade(guidePayload(), {
      id: existing ? existing.id : api.createId(),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      tradedAt: guideWhen(),
      sample: false
    });
    if (!result.ok) { showGuideError(result.errors.join(" ")); return; }
    if (existing && existing.importHash) {
      result.trade.importHash = existing.importHash;
      result.trade.importSource = existing.importSource || "";
    }
    result.trade.needsReview = false;
    if (existing && existing.sample) result.trade.sample = false;
    var previousGuide = state;
    state = api.upsertTrade(state, result.trade);
    if (!writeState()) {
      state = previousGuide;
      showGuideError("Couldn't save this trade.");
      return;
    }
    closeGuide();
    focusMonth(result.trade.tradedAt);
    render();
    showSaved("Saved");
    revealTrade(result.trade.id);
    announce("Saved");
  }
  function onGuideClick(event) {
    var button = event.target.closest("button");
    if (!button || !doc.getElementById("guide-step").contains(button)) return;
    readGuideInputs();
    if (button.hasAttribute("data-symbol")) {
      guide.symbol = button.getAttribute("data-symbol");
      if (guide.symbol !== "other") guide.pointValue = api.pointValueFor(guide.symbol) || 0;
    } else if (button.hasAttribute("data-side")) guide.side = button.getAttribute("data-side");
    else if (button.hasAttribute("data-result")) guide.result = button.getAttribute("data-result");
    else if (button.hasAttribute("data-pnl-mode")) guide.pnlMode = button.getAttribute("data-pnl-mode");
    else if (button.hasAttribute("data-size")) guide.size = Number(button.getAttribute("data-size"));
    else if (button.hasAttribute("data-setup")) { guide.setup = button.getAttribute("data-setup"); guide.setupOther = ""; guide.otherOpen = ""; }
    else if (button.hasAttribute("data-custom-setup")) { guide.setup = "other"; guide.setupOther = button.getAttribute("data-custom-setup"); guide.otherOpen = ""; }
    else if (button.hasAttribute("data-backtest")) guide.backtest = button.getAttribute("data-backtest");
    else if (button.hasAttribute("data-session")) { guide.session = button.getAttribute("data-session"); guide.sessionOverride = true; }
    else if (button.id === "session-change") guide.sessionOverride = !guide.sessionOverride;
    else if (button.id === "session-reset") { guide.sessionOverride = false; guide.session = ""; }
    else if (button.hasAttribute("data-other")) guide.otherOpen = button.getAttribute("data-other");
    else if (button.hasAttribute("data-other-add")) {
      var kind = button.getAttribute("data-other-add");
      var typed = api.sanitizeCustom((doc.getElementById("other-" + kind) || {}).value || "");
      if (!typed) return;
      customStore = api.addCustom(customStore, kind, typed);
      saveCustoms();
      if (kind === "setup") { guide.setup = "other"; guide.setupOther = typed; }
      if (kind === "rule") { if (guide.brokenRules.indexOf(typed) === -1) guide.brokenRules.push(typed); }
      if (kind === "emotion") guide.emotionBefore = typed;
      guide.otherOpen = "";
    } else if (button.hasAttribute("data-remove-custom")) {
      customStore = api.removeCustom(customStore, button.getAttribute("data-remove-custom"), button.getAttribute("data-value"));
      saveCustoms();
    } else if (button.hasAttribute("data-custom-rule")) {
      var customRule = button.getAttribute("data-custom-rule");
      var rules = guide.brokenRules.slice();
      var atRule = rules.indexOf(customRule);
      if (atRule === -1) rules.push(customRule); else rules.splice(atRule, 1);
      guide.brokenRules = rules;
    } else if (button.hasAttribute("data-emotion") || button.hasAttribute("data-custom-emotion")) {
      guide.emotionBefore = button.getAttribute("data-emotion") || button.getAttribute("data-custom-emotion");
      guide.otherOpen = "";
    } else if (button.hasAttribute("data-grade")) { guide.grade = button.getAttribute("data-grade"); guide.gradeTouched = true; }
    else if (button.hasAttribute("data-exit")) guide.exitReason = button.getAttribute("data-exit");
    else if (button.hasAttribute("data-choice")) setChoice(api.WIZARD_STEPS[guideIndex], button.getAttribute("data-choice"));
    else if (button.hasAttribute("data-multi")) {
      var id = button.getAttribute("data-multi");
      var list = guide.confluences.slice();
      var at = list.indexOf(id);
      if (at === -1) list.push(id); else list.splice(at, 1);
      guide.confluences = list;
      guide.fields.confluences = list.slice();
    } else if (button.hasAttribute("data-plan")) {
      guide.planAdherence = button.getAttribute("data-plan");
      if (guide.planAdherence === "all") guide.brokenRules = [];
    } else if (button.hasAttribute("data-broken")) {
      var rule = button.getAttribute("data-broken");
      var rules = guide.brokenRules.slice();
      var pos = rules.indexOf(rule);
      if (pos === -1) rules.push(rule); else rules.splice(pos, 1);
      guide.brokenRules = rules;
    } else if (button.hasAttribute("data-before")) guide.emotionBefore = button.getAttribute("data-before");
    else if (button.hasAttribute("data-during")) guide.emotionDuring = button.getAttribute("data-during");
    else if (button.id === "guide-rewrite") { guide.summaryTouched = false; guide.summary = ""; }
    else return;
    renderGuide();
  }
  function renderHow() {
    var card = doc.getElementById("how-to-journal");
    if (!card) return;
    card.hidden = coachStore().card === true;
  }
  function renderInsights() {
    var box = doc.getElementById("insights-body");
    var weekBox = doc.getElementById("insights-weekly");
    if (!box || !weekBox) return;
    var scoped = dashboardTrades();
    var real = scoped.filter(function (trade) { return !trade.sample; });
    var journaled = (real.length ? real : scoped).filter(function (trade) { return api.isJournaled(trade); });
    var week = api.weeklyInsights(journaled, localDay(new Date()) + "T12:00:00.000Z");
    var patterns = api.patternInsights(journaled);
    var basis = "Based on " + journaled.length + " journaled trade" + (journaled.length === 1 ? "" : "s") + (real.length ? " (sample trades excluded)." : scoped.length ? " (sample data)." : ".");
    weekBox.innerHTML = '<article class="recap-card"><h3>This week</h3><p>' + api.escapeHtml(week.paragraph) + '</p><p class="note">' + api.escapeHtml(basis) + "</p></article>";
    if (!patterns.bySetup.length && !patterns.headlines.length) {
      box.innerHTML = '<p class="note">Journal a few trades and the patterns show up here: setup, emotion, rules, and whether the setup was backtested. ' + api.escapeHtml(basis) + "</p>";
      return;
    }
    var lines = ""; // The workspace surfaces only sample-qualified findings.
    function buckets(title, list) {
      if (!list.length) return "";
      var rows = list.slice(0, 6).map(function (item) {
        var rate = item.winRate == null ? "—" : Math.round(item.winRate * 100) + "%";
        return "<tr><td>" + api.escapeHtml(item.label) + "</td><td>" + item.count + "</td><td>" + rate + "</td><td class=\"" + moneyClass(item.netPnl) + "\">" + api.escapeHtml(formatMoney(item.netPnl)) + "</td></tr>";
      }).join("");
      return "<section><h3>" + api.escapeHtml(title) + "</h3><table class=\"bucket-table\"><thead><tr><th>Name</th><th>Trades</th><th>Win rate</th><th>Net</th></tr></thead><tbody>" + rows + "</tbody></table></section>";
    }
    box.innerHTML = '<p class="note">' + api.escapeHtml(basis) + "</p>" + lines + '<div class="insight-grid">' + buckets("By setup", patterns.bySetup) + buckets("By session", patterns.bySession) + buckets("By emotion", patterns.byEmotion) + "</div>";
  }
  function renderLatest() {
    var node = doc.getElementById("latest-summary");
    if (!node) return;
    var trades = state.trades.slice().sort(function (a, b) { return String(b.tradedAt).localeCompare(String(a.tradedAt)); });
    if (!trades.length) { node.hidden = true; node.innerHTML = ""; return; }
    var trade = trades[0];
    var text = trade.summary || api.writeTradeSummary(trade);
    node.hidden = false;
    node.innerHTML = '<p class="field-label">Latest entry</p><p>' + api.escapeHtml(text) + "</p>";
  }
  function renderReview() {
    var waiting = api.unjournaledTrades ? api.unjournaledTrades(state.trades) : state.trades.filter(function (trade) { return !api.isJournaled(trade); });
    var banner = doc.getElementById("review-banner");
    var button = doc.getElementById("review-next");
    if (!banner || !button) return;
    banner.hidden = waiting.length === 0;
    button.hidden = waiting.length === 0;
    if (!waiting.length) return;
    banner.textContent = waiting.length === 1
      ? "1 trade to journal. The numbers are saved. Journal adds the setup, the plan, and the feeling."
      : waiting.length + " trades to journal. The numbers are saved. Journal adds the setup, the plan, and the feeling.";
    button.textContent = "Journal next";
  }
  function renderRecap() {
    var node = doc.getElementById("daily-recap");
    if (!node || !doc.getElementById("note-date")) return;
    var day = doc.getElementById("note-date").value;
    var recap = api.dailyRecap(state.trades, day);
    node.innerHTML = "<h3>Daily recap</h3><p class=\"recap-text\">" + api.escapeHtml(recap.paragraph) + "</p>" +
      (recap.count ? '<button type="button" class="btn" id="use-recap">Use this recap as my review</button>' : "");
  }
  function renderPlanGuide() {
    var host = doc.getElementById("plan-guide");
    if (!host) return;
    if (!host.childElementCount) {
    var fields = api.PLAN_FIELDS;
    function chips(group, items, multi) {
      return '<div class="chips" data-plan-group="' + group + '">' + items.map(function (item) {
        var id = typeof item === "number" ? String(item) : item.id;
        var label = typeof item === "number" ? (group === "maxLoss" ? "$" + item : String(item)) : item.label;
        return '<button type="button" class="chip" data-plan-chip="' + group + '" data-plan-value="' + api.escapeHtml(id) + '" aria-pressed="false">' + api.escapeHtml(label) + "</button>";
      }).join("") + "</div>";
    }
    host.innerHTML =
      '<p class="field-label">Bias</p>' + chips("bias", fields.bias, false) +
      '<div class="field"><label for="plan-levels">Key levels</label><input id="plan-levels" maxlength="200" placeholder="21480 / 21440"></div>' +
      '<p class="field-label">Max trades</p>' + chips("maxTrades", fields.maxTrades, false) +
      '<p class="field-label">Max loss</p>' + chips("maxLoss", fields.maxLoss, false) +
      '<p class="field-label">Focus</p>' + chips("focus", fields.focus, true) +
      '<p class="field-label">After the session: did you follow the plan?</p>' + chips("checkin", fields.checkinFollowed, false) +
      '<p class="field-label">Did you honor the max loss?</p>' + chips("stopped", fields.checkinStopped, false) +
      '<p class="note">The chips fill the plan. You can still type over it.</p>';
    bindPlanLevels();
    }
    syncPlanChips();
  }
  function syncPlanChips() {
    Array.prototype.forEach.call(doc.querySelectorAll("[data-plan-chip]"), function (chip) {
      var group = chip.getAttribute("data-plan-chip");
      var value = chip.getAttribute("data-plan-value");
      var on = false;
      if (group === "bias") on = planPick.planBias === value;
      if (group === "maxTrades") on = String(planPick.planMaxTrades || "") === value;
      if (group === "maxLoss") on = String(planPick.planMaxLoss || "") === value;
      if (group === "focus") on = planPick.planFocus.indexOf(chip.textContent.trim()) !== -1;
      if (group === "checkin") on = planPick.checkinFollowed === value;
      if (group === "stopped") on = planPick.checkinStopped === value;
      chip.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var levels = doc.getElementById("plan-levels");
    if (levels && document.activeElement !== levels) levels.value = planPick.planLevels || "";
  }
  function planTextFromPick() {
    var focusLabels = planPick.planFocus.slice();
    return api.guidePlanText({
      planBias: planPick.planBias,
      planLevels: planPick.planLevels,
      planMaxTrades: planPick.planMaxTrades,
      planMaxLoss: planPick.planMaxLoss,
      planFocus: focusLabels
    });
  }
  function applyPlanToForm() {
    var planField = doc.getElementById("note-plan");
    if (!planTyped && planField) planField.value = planTextFromPick();
  }
  function loadPlanFromNote(note) {
    planPick = blankPlan();
    if (!note) { syncPlanChips(); return; }
    planPick.planBias = note.planBias || "";
    planPick.planLevels = note.planLevels || "";
    planPick.planMaxTrades = note.planMaxTrades;
    planPick.planMaxLoss = note.planMaxLoss;
    planPick.planFocus = (note.planFocus || []).slice();
    planPick.checkinFollowed = note.checkinFollowed || "";
    planPick.checkinStopped = note.checkinStopped || "";
    syncPlanChips();
  }

  doc.getElementById("guide-step").addEventListener("click", onGuideClick);
  doc.getElementById("guide-step").addEventListener("input", function (event) {
    readGuideInputs();
    if (event.target.id === "guide-summary") guide.summaryTouched = true;
    if (event.target.id === "guide-entry" || event.target.id === "guide-exit") updateGuideCalc();
    if (event.target.id === "guide-date" || event.target.id === "guide-time") {
      var tag = doc.getElementById("session-tag");
      if (tag) tag.textContent = currentSessionTag().text;
    }
  });
  doc.getElementById("guide-form").addEventListener("submit", function (event) {
    event.preventDefault();
    doc.getElementById("guide-next").click();
  });
  doc.getElementById("guide-next").addEventListener("click", function () {
    readGuideInputs();
    var step = api.WIZARD_STEPS[guideIndex];
    var problem = guideError(step);
    if (problem) { showGuideError(problem); return; }
    if (guideIndex === api.WIZARD_STEPS.length - 1) { saveGuide(); return; }
    guideIndex += 1;
    renderGuide();
  });
  doc.getElementById("guide-back").addEventListener("click", function () {
    readGuideInputs();
    if (guideIndex === 0) return;
    guideIndex -= 1;
    renderGuide();
  });
  doc.getElementById("guide-skip").addEventListener("click", function () {
    var step = api.WIZARD_STEPS[guideIndex];
    if (!step.optional) return;
    clearStep(step);
    guideIndex += 1;
    renderGuide();
  });
  doc.getElementById("guide-close").addEventListener("click", closeGuide);
  doc.getElementById("guide-manual").addEventListener("click", function () {
    var trade = guideExisting;
    closeGuide();
    openTradeDialog(trade || null);
  });
  doc.getElementById("how-dismiss").addEventListener("click", function () {
    var store = coachStore(); store.card = true; coachWrite(store); renderHow();
  });
  doc.getElementById("how-replay").addEventListener("click", openCoach);
  doc.getElementById("coach-next").addEventListener("click", function () { stepCoach(1); });
  doc.getElementById("coach-skip").addEventListener("click", function () { finishCoach(); });

  var coachIndex = 0;
  var coachSlides = [
    ["The journal can write", "You tap chips. The page turns them into a plain-English entry. You do not have to stare at a blank box."],
    ["Grade the work, not the money", "A loss can be an A when you followed the plan. A win can be a D when you broke a rule."],
    ["Read one line before the next trade", "The coaching line is a rule, not a vibe. Revenge, FOMO, or a lucky break of the plan means do not size up."]
  ];
  function paintTourProgress(bar, stepIndex, total) {
    if (!bar) return;
    var html = "";
    var i;
    for (i = 0; i < total; i++) {
      html += '<span class="tour-seg' + (i <= stepIndex ? " is-on" : "") + '"></span>';
    }
    bar.innerHTML = html;
    bar.setAttribute("aria-valuemin", "1");
    bar.setAttribute("aria-valuemax", String(total));
    bar.setAttribute("aria-valuenow", String(stepIndex + 1));
    bar.setAttribute("aria-valuetext", "Step " + (stepIndex + 1) + " of " + total);
  }
  function openCoach() {
    coachIndex = 0;
    paintCoach();
    var dialog = doc.getElementById("coach-dialog");
    dialog.showModal();
    lockCoachSize(dialog);
  }
  function paintCoach() {
    doc.getElementById("coach-title").textContent = coachSlides[coachIndex][0];
    doc.getElementById("coach-body").textContent = coachSlides[coachIndex][1];
    doc.getElementById("coach-next").textContent = coachIndex === coachSlides.length - 1 ? "Start logging" : "Next";
    paintTourProgress(doc.getElementById("coach-progress"), coachIndex, coachSlides.length);
  }
  function lockCoachSize(dialog) {
    if (!dialog || !dialog.open) return;
    var saved = coachIndex;
    var max = 0;
    var i;
    dialog.style.minHeight = "0px";
    for (i = 0; i < coachSlides.length; i++) {
      coachIndex = i;
      paintCoach();
      max = Math.max(max, dialog.getBoundingClientRect().height);
    }
    dialog.style.minHeight = Math.ceil(max) + "px";
    coachIndex = saved;
    paintCoach();
  }
  window.addEventListener("resize", function () {
    lockCoachSize(doc.getElementById("coach-dialog"));
  });
  function stepCoach() {
    if (coachIndex === coachSlides.length - 1) { finishCoach(); return; }
    coachIndex += 1;
    paintCoach();
  }
  function finishCoach() {
    var store = coachStore(); store.tour = true; coachWrite(store);
    var dialog = doc.getElementById("coach-dialog");
    if (dialog.open) dialog.close();
  }
  function renderPlanAndRecap() {
    renderPlanGuide();
    renderRecap();
    syncPlanChips();
  }

  onNoteElement("plan-guide").addEventListener("click", function (event) {
    var chip = event.target.closest("[data-plan-chip]");
    if (!chip) return;
    var group = chip.getAttribute("data-plan-chip");
    var value = chip.getAttribute("data-plan-value");
    if (group === "bias") planPick.planBias = planPick.planBias === value ? "" : value;
    if (group === "maxTrades") planPick.planMaxTrades = String(planPick.planMaxTrades || "") === value ? null : Number(value);
    if (group === "maxLoss") planPick.planMaxLoss = String(planPick.planMaxLoss || "") === value ? null : Number(value);
    if (group === "focus") {
      var label = chip.textContent.trim();
      var at = planPick.planFocus.indexOf(label);
      if (at === -1) planPick.planFocus.push(label); else planPick.planFocus.splice(at, 1);
    }
    if (group === "checkin") planPick.checkinFollowed = planPick.checkinFollowed === value ? "" : value;
    if (group === "stopped") planPick.checkinStopped = planPick.checkinStopped === value ? "" : value;
    syncPlanChips();
    applyPlanToForm();
  });
  function bindPlanLevels() {
    var levels = doc.getElementById("plan-levels");
    if (!levels || levels.getAttribute("data-bound")) return;
    levels.setAttribute("data-bound", "1");
    levels.addEventListener("input", function (event) {
      planPick.planLevels = event.target.value;
      applyPlanToForm();
    });
  }
  onNoteElement("daily-recap").addEventListener("click", function (event) {
    if (!event.target.closest("#use-recap")) return;
    var day = doc.getElementById("note-date").value;
    doc.getElementById("note-review").value = api.dailyRecap(state.trades, day).paragraph;
    reviewTyped = false;
    noteDirty = true;
  });

  function pickBrokerFile() {
    var dialog = doc.getElementById("smart-import-dialog");
    if (dialog.open) dialog.close();
    importMode = "csv";
    var input = doc.getElementById("import-file");
    input.accept = ".csv,text/csv,text/plain";
    input.click();
  }
  function openImportDialog() {
    var dialog = doc.getElementById("smart-import-dialog");
    if (!dialog.open) dialog.showModal();
    paintDownloadInbox();
  }

  var exportCatalog = window.TscJournalExports;
  var exportSelect = doc.getElementById("jw-export-platform");
  var exportButton = doc.getElementById("jw-export-open");
  var exportStatus = doc.getElementById("jw-export-status");
  var exportRememberKey = "tsc-journal-export-platform-v1";
  function exportMessage(message) {
    exportStatus.textContent = message;
    exportStatus.hidden = !message;
  }
  function paintExportGuide() {
    var platform = exportCatalog && exportCatalog.get(exportSelect.value);
    doc.getElementById("jw-export-hint").hidden = !!platform;
    doc.getElementById("jw-export-guide").hidden = !platform;
    doc.getElementById("jw-export-steps").textContent = platform ? platform.steps : "";
    doc.getElementById("jw-export-note").textContent = platform ? platform.note : "";
    exportButton.hidden = !platform || !platform.url;
    exportButton.textContent = platform && platform.url ? "Open " + platform.tabName : "Open platform";
    exportMessage("");
  }
  if (exportCatalog) {
    exportCatalog.platforms.forEach(function (p) {
      var option = doc.createElement("option");
      option.value = p.id; option.textContent = p.name; exportSelect.append(option);
    });
    try {
      var last = window.localStorage.getItem(exportRememberKey);
      if (exportCatalog.get(last)) exportSelect.value = last;
    } catch (err) {}
    exportSelect.addEventListener("change", function () {
      try { window.localStorage.setItem(exportRememberKey, exportSelect.value); } catch (err) {}
      paintExportGuide();
    });
    paintExportGuide();
    exportButton.addEventListener("click", async function () {
      var p = exportCatalog.get(exportSelect.value);
      if (!p || !p.url || exportButton.disabled) return;
      var browser = window.tscTradePortal && window.tscTradePortal.browser;
      var embedded = browser && typeof browser.openTab === "function";
      exportButton.disabled = true;
      exportSelect.disabled = true;
      try {
        var result;
        if (embedded && p.id === "topstepx") {
          result = await exportCatalog.launchTopstepExport({ doc: doc, browser: browser, onStarted: startTopstepExport });
        } else {
          if (embedded) {
            // A native browser view cannot be controlled through a modal dialog.
            doc.getElementById("smart-import-dialog").close();
            var logDialog = doc.getElementById("log-dialog");
            if (logDialog && logDialog.open) logDialog.close();
            doc.dispatchEvent(new CustomEvent("tsc-journal-export-guide", { detail: { id: p.id } }));
          }
          result = await exportCatalog.open(p.id, browser, function (url) { window.open(url, "_blank", "noopener,noreferrer"); });
          if (!result.ok) throw new Error(result.error);
          if (embedded) doc.dispatchEvent(new CustomEvent("tsc-journal-export-ready", { detail: { id: p.id } }));
        }
        if (!embedded) exportMessage("Platform opened in a new tab. Download the CSV and return here to choose it.");
      } catch (err) {
        if (embedded) {
          doc.dispatchEvent(new CustomEvent("tsc-journal-export-guide", { detail: null }));
          openImportDialog();
        }
        exportMessage("Couldn't open the platform. " + (err.message || "Try again or import a file directly."));
      } finally {
        exportButton.disabled = false;
        exportSelect.disabled = false;
      }
    });
  }
  // Pending TopstepX export target: which journal started the export (15 minute TTL).
  var exportTargetKey = "tsc-journal-export-target-v1";
  var exportTargetTtl = 15 * 60 * 1000;
  function writeExportTarget(target) {
    try {
      if (target) window.localStorage.setItem(exportTargetKey, JSON.stringify(target));
      else window.localStorage.removeItem(exportTargetKey);
    } catch (err) {}
  }
  function readExportTarget() {
    try {
      var t = JSON.parse(window.localStorage.getItem(exportTargetKey) || "null");
      if (!t || t.platformKey !== "topstepx" || typeof t.journalId !== "string" || !t.journalId) return null;
      var age = Date.now() - Number(t.startedAt);
      if (!Number.isFinite(age) || age < 0 || age > exportTargetTtl) { writeExportTarget(null); return null; }
      if (!registry().some(function (r) { return r.id === t.journalId; })) return null;
      return t;
    } catch (err) { return null; }
  }
  function startTopstepExport(result, browser) {
    writeExportTarget({ platformKey: "topstepx", journalId: activeAccount, journalName: String(accountName() || "").slice(0, 60), startedAt: Date.now() });
    var tabId = result && result.tab && result.tab.id;
    if (!downloads || typeof downloads.exportStart !== "function" || !tabId) return;
    // Main process enables download auto-catch and arms the Trades -> Export finder for this panel.
    Promise.resolve(downloads.exportStart({ platformKey: "topstepx", tabId: tabId, journalName: accountName() })).then(function () {
      return downloads.status();
    }).then(receiveDownloadStatus).catch(function () {});
  }
  // Desktop + Topstep journal: "Import trades" goes straight to TopstepX + auto-export.
  // Every other journal, and the web version, keeps the import dialog.
  var directImportBusy = false;
  function embeddedBrowser() {
    var browser = window.tscTradePortal && window.tscTradePortal.browser;
    return browser && typeof browser.openTab === "function" ? browser : null;
  }
  function directTopstepImport() {
    return !!(exportCatalog && typeof exportCatalog.launchTopstepExport === "function" && typeof exportCatalog.isTopstepJournal === "function"
      && embeddedBrowser() && exportCatalog.isTopstepJournal(activeAccount, accountName()));
  }
  async function startDirectTopstepImport() {
    if (directImportBusy) return;
    var browser = embeddedBrowser();
    if (!browser) { openImportDialog(); return; }
    directImportBusy = true;
    var importButton = doc.getElementById("jw-import");
    if (importButton) importButton.setAttribute("aria-busy", "true");
    try {
      try { window.localStorage.setItem(exportRememberKey, "topstepx"); } catch (err) {}
      if (exportSelect) { exportSelect.value = "topstepx"; paintExportGuide(); }
      await exportCatalog.launchTopstepExport({ doc: doc, browser: browser, onStarted: startTopstepExport });
    } catch (err) {
      doc.dispatchEvent(new CustomEvent("tsc-journal-export-guide", { detail: null }));
      openImportDialog();
      exportMessage("Couldn't open TopstepX. " + ((err && err.message) || "Try again or import a file directly."));
    } finally {
      directImportBusy = false;
      if (importButton) importButton.removeAttribute("aria-busy");
    }
  }
  // Capture phase on the document runs before the workspace header forwards
  // #jw-import clicks to #import-csv, so the dialog never flashes open.
  doc.addEventListener("click", function (event) {
    var target = event.target;
    var button = target && target.closest ? target.closest("#jw-import") : null;
    if (!button || !directTopstepImport()) return;
    event.preventDefault();
    event.stopPropagation();
    startDirectTopstepImport();
  }, true);
  doc.addEventListener("tsc-journal-export-return", function () {
    if (downloads && typeof downloads.exportCancel === "function") Promise.resolve(downloads.exportCancel("")).catch(function () {});
    openImportDialog();
  });
  doc.getElementById("import-csv").addEventListener("click", openImportDialog);
  doc.getElementById("smart-import-close").addEventListener("click", function(){doc.getElementById("smart-import-dialog").close();});
  doc.getElementById("smart-import-pick").addEventListener("click",pickBrokerFile);
  var dropZone=doc.getElementById("smart-import-drop");
  dropZone.addEventListener("dragover",function(event){event.preventDefault();dropZone.classList.add("is-dragging");});
  dropZone.addEventListener("dragleave",function(){dropZone.classList.remove("is-dragging");});
  dropZone.addEventListener("drop",function(event){
    event.preventDefault();dropZone.classList.remove("is-dragging");
    var files=event.dataTransfer && event.dataTransfer.files;
    if(!files || files.length!==1 || !/\.csv$/i.test(files[0].name) || files[0].size>5000000){showSaveError("Drop one CSV file under 5 MB.");return;}
    var file=files[0],current=activeAccount;
    doc.getElementById("smart-import-dialog").close();
    file.text().then(function(text){if(current===activeAccount)openCsv(text,"");else showSaveError("Journal changed. Import the file again.");}).catch(function(){showSaveError("Couldn't read the CSV.");});
  });
  doc.getElementById("review-next").addEventListener("click", function () {
    doc.dispatchEvent(new CustomEvent("tsc-journal-home", { detail: { view: "picker" } }));
  });
  doc.addEventListener("tsc-journal-save-trade", function (event) {
    var detail = event.detail || {};
    var trade = detail.trade;
    if (!trade) return;
    if (holdWrites) {
      detail.ok = false;
      detail.error = "This browser's journal could not be read, so the new entry was not saved.";
      showSaveError(detail.error);
      return;
    }
    var previousTrade = state;
    state = api.upsertTrade(state, trade);
    if (!writeState()) {
      state = previousTrade;
      detail.ok = false;
      detail.error = "Couldn't save this trade in this browser.";
      showSaveError(detail.error);
      return;
    }
    detail.ok = true;
    focusMonth(trade.tradedAt);
    render();
    showSaved("Saved");
    revealTrade(trade.id);
    announce("Saved");
  });
  doc.addEventListener("tsc-journal-save-note", function (event) {
    var detail = event.detail || {};
    var note = detail.note;
    if (!note) return;
    if (holdWrites) {
      detail.ok = false;
      detail.error = "This browser's journal could not be read, so the new entry was not saved.";
      showSaveError(detail.error);
      return;
    }
    var previousNote = state;
    state = api.upsertNote(state, note);
    if (!writeState()) {
      state = previousNote;
      detail.ok = false;
      detail.error = "Couldn't save this note in this browser.";
      showSaveError(detail.error);
      return;
    }
    detail.ok = true;
    var dateInput = doc.getElementById("note-date");
    if (dateInput && note.date) {
      dateInput.value = note.date;
      dateInput.setAttribute("data-current", note.date);
      loadNoteIntoForm(note.date);
    }
    focusMonth(note.date);
    render();
    showSaved("Saved");
    revealNote(note.date);
    announce("Saved");
  });
  doc.getElementById("csv-close").addEventListener("click", function () { doc.getElementById("csv-dialog").close(); });
  doc.getElementById("csv-dialog").addEventListener("close",function(){csvNativeId="";csvParsed=null;csvRoutes=[];doc.getElementById("csv-dialog").removeAttribute("data-text");});
  doc.getElementById("csv-map-apply").addEventListener("click", function () {
    if (!csvParsed) return;
    var mapping = {};
    Array.prototype.forEach.call(doc.querySelectorAll("[data-map-field]"), function (select) {
      mapping[select.getAttribute("data-map-field")] = select.value;
    });
    csvMapping = mapping;
    try {
      var saved = JSON.parse(window.localStorage.getItem(api.CSV_MAP_KEY) || "{}");
      saved[csvParsed.signature] = mapping;
      window.localStorage.setItem(api.CSV_MAP_KEY, JSON.stringify(saved));
      try { doc.dispatchEvent(new CustomEvent("tsc-journal-settings-saved")); }
      catch (err2) { /* ignore */ }
    } catch (err) { /* ignore */ }
    csvParsed = api.parseBrokerCsv(csvParsed.text, { mapping: mapping });
    csvParsed.text = doc.getElementById("csv-dialog").getAttribute("data-text") || "";
    csvRoutes = [];
    showCsvPreview();
  });
  doc.getElementById("csv-save").addEventListener("click", saveCsvTrades);
  doc.getElementById("csv-map-back").addEventListener("click", function () {
    doc.getElementById("csv-preview").hidden = true;
    doc.getElementById("csv-map").hidden = false;
  });

  function savedCsvMap(signature) {
    try {
      var saved = JSON.parse(window.localStorage.getItem(api.CSV_MAP_KEY) || "{}");
      return saved[signature] || null;
    } catch (err) { return null; }
  }
  function openCsv(text,nativeId) {
    csvNativeId = nativeId || "";
    csvRoutes = [];
    doc.getElementById("csv-remember").checked = true;
    var parsed = api.parseBrokerCsv(text);
    parsed.text = text;
    csvParsed = parsed;
    doc.getElementById("csv-dialog").setAttribute("data-text", text);
    doc.getElementById("csv-errors").hidden = true;
    if (parsed.needsMapping) {
      var remembered = savedCsvMap(parsed.signature);
      if (remembered) {
        parsed = api.parseBrokerCsv(text, { mapping: remembered });
        parsed.text = text;
        csvParsed = parsed;
        if (parsed.trades.length) { showCsvPreview(); return; }
      }
      showCsvMap(parsed);
      return;
    }
    if (!parsed.trades.length) {
      showCsvError(parsed.warnings.length ? parsed.warnings : ["No closed trades were found in that file."]);
      return;
    }
    showCsvPreview();
  }
  function showCsvError(errors) {
    var box = doc.getElementById("csv-errors");
    box.hidden = false;
    box.textContent = errors.join(" ");
    doc.getElementById("csv-map").hidden = true;
    doc.getElementById("csv-preview").hidden = true;
    if (!doc.getElementById("csv-dialog").open) doc.getElementById("csv-dialog").showModal();
  }
  function showCsvMap(parsed) {
    doc.getElementById("csv-map").hidden = false;
    doc.getElementById("csv-preview").hidden = true;
    doc.getElementById("csv-map-note").textContent = "This file is not a known Topstep, Tradovate, NinjaTrader, or Rithmic export. Match the columns once. The choice is remembered in this browser.";
    var suggested = parsed.suggestedMap || {};
    doc.getElementById("csv-map-fields").innerHTML = (api.WIZARD_STEPS ? [] : []).concat([{ id: "tradedAt", label: "Date / time" }, { id: "symbol", label: "Symbol" }, { id: "side", label: "Side" }, { id: "size", label: "Quantity" }, { id: "entry", label: "Entry price" }, { id: "exit", label: "Exit price" }, { id: "pnl", label: "P&L" }, { id: "fees", label: "Fees" }]).map(function (field) {
      var options = '<option value="">Skip</option>' + parsed.headers.map(function (header) {
        var selected = suggested[field.id] === header ? " selected" : "";
        return '<option value="' + api.escapeHtml(header) + '"' + selected + ">" + api.escapeHtml(header) + "</option>";
      }).join("");
      return '<div class="field"><label for="map-' + field.id + '">' + field.label + '</label><select id="map-' + field.id + '" data-map-field="' + field.id + '">' + options + "</select></div>";
    }).join("");
    if (!doc.getElementById("csv-dialog").open) doc.getElementById("csv-dialog").showModal();
  }
  function registry() {return accounts.registry(window.localStorage);}
  function paintRoutes() {
    var parsed=csvParsed, rows=smartImport.groups(parsed), journals=registry();
    if(csvRoutes.length!==rows.length)csvRoutes=smartImport.destinations(window.localStorage,parsed,journals,activeAccount);
    var host=doc.getElementById("csv-account-routes");
    host.textContent="";
    rows.forEach(function(group,i){
      var line=doc.createElement("div");line.className="jw-import-route";
      var label=doc.createElement("label");label.htmlFor="csv-route-"+i;
      label.textContent=(group.accountId || "Account not specified in file")+" · "+group.trades.length+" trade"+(group.trades.length===1?"":"s");
      var select=doc.createElement("select");select.id="csv-route-"+i;select.setAttribute("aria-label","Journal for "+(group.accountId||"this file"));
      var placeholder=doc.createElement("option");placeholder.value="";placeholder.textContent="Choose journal";select.append(placeholder);
      journals.forEach(function(row){var option=doc.createElement("option");option.value=row.id;option.textContent=row.name;select.append(option);});
      if(group.accountId){
        var create=doc.createElement("option");create.value="__create__";create.textContent="+ Create journal for this account";select.append(create);
      }
      select.value=csvRoutes[i]||"";
      select.addEventListener("change",function(){
        if(select.value==="__create__"){
          var id="account-"+api.createId().toLowerCase().replace(/[^a-z0-9-]/g,"");
          var name=((parsed.presetLabel||"Trading account").split(" ")[0]+" "+group.accountId).slice(0,48);
          try {accounts.saveName(window.localStorage,id,name);csvRoutes[i]=id;paintAccounts();paintRoutes();}
          catch(err){select.value=csvRoutes[i]||"";showSaveError(err.message||"Couldn't create journal.");}
        }else csvRoutes[i]=select.value;
        updateCsvSummary();
      });
      line.append(label,select);host.append(line);
    });
    doc.getElementById("csv-remember-label").hidden=!rows.some(function(g){return !!smartImport.scope(parsed,g);});
  }
  function currentCsvPlan(){
    return smartImport.plan(window.localStorage,csvParsed,csvRoutes,registry(),accounts,api);
  }
  function updateCsvSummary() {
    var plan=currentCsvPlan(),parsed=csvParsed;
    var label=parsed.presetLabel||"CSV";
    var summary=doc.getElementById("csv-preview-summary"),save=doc.getElementById("csv-save");
    summary.textContent=plan.ok ? label+": "+plan.added+" new trade"+(plan.added===1?"":"s")+
      (plan.skipped?", "+plan.skipped+" duplicate"+(plan.skipped===1?"":"s")+" skipped":"")+
      ". New trades are marked Needs review." : plan.error;
    save.disabled=!plan.ok;
    save.textContent=plan.ok && !plan.added ? "Done — already imported" : "Save to journals";
  }
  function showCsvPreview() {
    var parsed=csvParsed;
    if(!parsed.trades.length){showCsvError(parsed.warnings.length?parsed.warnings:["No closed trades were found."]);return;}
    doc.getElementById("csv-map").hidden=true;
    doc.getElementById("csv-preview").hidden=false;
    doc.getElementById("csv-map-back").hidden=parsed.preset!=="mapped" && parsed.preset!=="";
    paintRoutes();
    updateCsvSummary();
    var rows=[];
    smartImport.groups(parsed).forEach(function(group){group.trades.forEach(function(trade){
      if(rows.length>=12)return;
      rows.push("<tr><td>"+api.escapeHtml(group.accountId||"—")+"</td><td>"+api.escapeHtml(trade.symbol)+"</td><td>"+(trade.side==="short"?"Short":"Long")+"</td><td>"+api.escapeHtml(String(trade.size))+"</td><td>"+api.escapeHtml(formatMoney(trade.pnl))+"</td></tr>");
    });});
    doc.getElementById("csv-preview-table").innerHTML="<thead><tr><th>Account</th><th>Symbol</th><th>Side</th><th>Qty</th><th>Net P&amp;L</th></tr></thead><tbody>"+rows.join("")+"</tbody>";
    var warn=doc.getElementById("csv-errors");
    var warnings=(parsed.warnings||[]).slice();
    if(parsed.kind==="fills")warnings.push("Verify reconstructed fills and overnight positions before saving. Closed-trade reports are safer.");
    warn.hidden=!warnings.length;warn.textContent=warnings.join(" ");
    if(!doc.getElementById("csv-dialog").open)doc.getElementById("csv-dialog").showModal();
  }
  function commitCsv(plan) {
    var result=smartImport.commit(window.localStorage,plan,accounts,api);
    if(result.saved.some(function(batch){return batch.id===activeAccount;})){
      loadState();
      render();
    }
    if(result.saved.some(function(batch){return batch.id===accounts.GENERAL;})){
      doc.dispatchEvent(new CustomEvent("tsc-journal-saved"));
    }
    if(window.TscJournalBadge)window.TscJournalBadge.paint(doc);
    return result;
  }
  function importMessage(plan){
    return plan.added+" trade"+(plan.added===1?"":"s")+" imported"+(plan.skipped?" · "+plan.skipped+" duplicate"+(plan.skipped===1?"":"s")+" skipped":"");
  }
  function saveCsvTrades(){
    if(!csvParsed)return;
    var plan=currentCsvPlan(), result=commitCsv(plan);
    if(!result.ok){showSaveError(result.error);updateCsvSummary();return;}
    if(doc.getElementById("csv-remember").checked){
      try{smartImport.remember(window.localStorage,csvParsed,csvRoutes);autoSeen.clear();}
      catch(err){showSaveError("Trades were saved, but account links could not be remembered.");}
    }
    var nativeId=csvNativeId;
    csvNativeId="";
    if(nativeId)autoSeen.add(nativeId);
    doc.getElementById("csv-dialog").close();
    if(nativeId && downloads){
      // The user confirmed this pending download and the trades are saved: safely remove the downloaded CSV.
      var finish=typeof downloads.complete==="function"?downloads.complete:downloads.dismiss;
      Promise.resolve(finish.call(downloads,nativeId)).then(function(done){
        receiveDownloadStatus(done && done.status ? done.status : done);
        if(done && done.deleted){var cleaned=importMessage(plan)+" · CSV cleaned up";showSaved(cleaned);announce(cleaned);}
        else {showSaved(importMessage(plan));announce(importMessage(plan));}
      }).catch(function(){showSaved(importMessage(plan));announce(importMessage(plan));showSaveError("Trades saved. Dismiss the completed report from the inbox.");});
    }
    if(!(nativeId && downloads)){showSaved(importMessage(plan));announce(importMessage(plan));}
    var active=plan.batches.find(function(batch){return batch.id===activeAccount && batch.added;});
    if(active){var trade=active.journal.trades[active.journal.trades.length-1];if(trade){focusMonth(trade.tradedAt);render();}}
    processDownloadInbox();
  }
  function paintDownloadInbox() {
    var section=doc.getElementById("smart-import-native");
    section.hidden=!downloads;
    if(!downloads)return;
    doc.getElementById("smart-import-enabled").checked=downloadStatus.enabled;
    var count=(downloadStatus.pending||[]).length;
    var header=doc.getElementById("jw-import");
    header.textContent=count?"Import trades ("+count+")":"Import trades";
    var status=doc.getElementById("smart-import-status");
    status.textContent=downloadStatus.message || (count?count+" report"+(count===1?"":"s")+" awaiting review.":"No pending reports.");
    var host=doc.getElementById("smart-import-pending");host.textContent="";
    (downloadStatus.pending||[]).forEach(function(ref){
      var row=doc.createElement("div");row.className="jw-import-inbox-row";
      var details=doc.createElement("div");
      var name=doc.createElement("strong");name.textContent=ref.name;
      var source=doc.createElement("div");source.className="note";source.textContent=ref.source;
      details.append(name,source);
      var review=doc.createElement("button");review.type="button";review.className="btn primary";review.textContent="Review";
      review.addEventListener("click",function(){
        review.disabled=true;
        downloads.read(ref.id).then(function(file){
          if(!file.ok){status.textContent=file.error;review.disabled=false;return;}
          doc.getElementById("smart-import-dialog").close();openCsv(file.text,ref.id);
        }).catch(function(){status.textContent="Couldn't read this report.";review.disabled=false;});
      });
      var dismiss=doc.createElement("button");dismiss.type="button";dismiss.className="btn";dismiss.textContent="Dismiss";
      dismiss.addEventListener("click",function(){downloads.dismiss(ref.id).then(receiveDownloadStatus).catch(function(){status.textContent="Couldn't dismiss this report.";});});
      row.append(details,review,dismiss);host.append(row);
    });
  }
  function receiveDownloadStatus(status){
    if(!status || !Array.isArray(status.pending))return;
    downloadStatus=status;
    paintDownloadInbox();
    processDownloadInbox();
  }
  // A TopstepX CSV downloaded while an export Sean started from a journal is still active
  // (15 min) goes into that journal, even when the file has no AccountName column.
  // Anything ambiguous (warnings, skipped/open rows, several accounts, other sources,
  // expired target) stays queued for manual review.
  function exportTargetFor(ref,parsed){
    if(!ref || ref.source!=="topstepx.com")return null;
    var target=readExportTarget();
    if(!target)return null;
    if(!parsed || !parsed.preset || parsed.kind!=="round" || !(parsed.trades||[]).length)return null;
    if((parsed.warnings||[]).length || (parsed.skipped||[]).length || (parsed.open||[]).length)return null;
    if(smartImport.groups(parsed).length!==1)return null;
    return target;
  }
  function autoImportMessage(plan,target){
    var name=target.journalName || "your journal";
    var dup=plan.skipped+" duplicate"+(plan.skipped===1?"":"s")+" skipped";
    if(!plan.added && plan.skipped)return "All "+plan.skipped+" trade"+(plan.skipped===1?" was":"s were")+" already in "+name;
    return "Imported "+plan.added+" trade"+(plan.added===1?"":"s")+" into "+name+(plan.skipped?" ("+dup+")":"");
  }
  async function processDownloadInbox(){
    if(!downloads || autoBusy || !downloadStatus.enabled || doc.querySelector("dialog[open]"))return;
    autoBusy=true;
    try{
      var refs=(downloadStatus.pending||[]).slice();
      for(var i=0;i<refs.length;i++){
        var ref=refs[i];
        if(autoSeen.has(ref.id))continue;
        if(doc.querySelector("dialog[open]") || !downloadStatus.enabled)break;
        autoSeen.add(ref.id);
        var file=await downloads.read(ref.id);
        if(!file.ok)continue;
        if(doc.querySelector("dialog[open]") || !downloadStatus.enabled){autoSeen.delete(ref.id);break;}
        var parsed=api.parseBrokerCsv(file.text);
        // Only recognized, complete closed-trade reports with explicit, confirmed
        // account links can be imported unattended. Everything else stays queued,
        // unless it is the TopstepX export Sean just started from a journal (below).
        var ids=null, target=null;
        if(smartImport.canAuto(window.localStorage,parsed,registry())){
          ids=smartImport.destinations(window.localStorage,parsed,registry(),"");
        }else{
          target=exportTargetFor(ref,parsed);
          if(target)ids=[target.journalId];
        }
        if(!ids)continue;
        var plan=smartImport.plan(window.localStorage,parsed,ids,registry(),accounts,api);
        var result=commitCsv(plan);
        if(!result.ok){showSaveError(result.error);continue;}
        // Trades are persisted: safely delete the downloaded CSV (dismiss kept the file).
        var cleanedUp=false;
        if(typeof downloads.complete==="function"){
          var done=await downloads.complete(ref.id);
          cleanedUp=!!(done && done.deleted);
          receiveDownloadStatus(done && done.status ? done.status : done);
        }else{
          await downloads.dismiss(ref.id).then(receiveDownloadStatus);
        }
        if(target){
          var message=autoImportMessage(plan,target)+(cleanedUp?" · CSV cleaned up":"");
          if(target.journalId!==activeAccount && plan.batches.some(function(b){return b.id===target.journalId;}))switchAccount(target.journalId);
          showSaved(message);announce(message);
          doc.dispatchEvent(new CustomEvent("tsc-journal-auto-imported",{detail:{message:message,journalId:target.journalId,journalName:target.journalName||"",added:plan.added,skipped:plan.skipped}}));
        }else{
          showSaved(importMessage(plan)+(cleanedUp?" · CSV cleaned up":""));announce(importMessage(plan)+(cleanedUp?" · CSV cleaned up":""));
        }
      }
    }catch(err){showSaveError("A downloaded report needs review. Open Import trades.");}
    finally{autoBusy=false;
      if(downloadStatus.enabled && !doc.querySelector("dialog[open]") && downloadStatus.pending.some(function(ref){return !autoSeen.has(ref.id);}))setTimeout(processDownloadInbox,0);
    }
  }
  if(downloads){
    doc.getElementById("smart-import-enabled").addEventListener("change",function(event){
      var desired=event.target.checked;
      autoSeen.clear();
      if(!desired)downloadStatus.enabled=false;
      downloads.setEnabled(desired).then(receiveDownloadStatus).catch(function(){paintDownloadInbox();showSaveError("Couldn't save the download import setting.");});
    });
    doc.getElementById("smart-import-forget").addEventListener("click",function(){
      try{window.localStorage.removeItem(smartImport.LINK_KEY);autoSeen.clear();doc.getElementById("smart-import-status").textContent="Account links forgotten. Existing trades are unchanged.";}
      catch(err){showSaveError("Couldn't reset account links.");}
    });
    doc.querySelectorAll("dialog").forEach(function(dialog){dialog.addEventListener("close",function(){setTimeout(processDownloadInbox,0);});});
    downloads.onChange(receiveDownloadStatus);
    // Fetch after the journal is fully initialized below.
  }

  function shortMoney(value) {
    var n = Number(value);
    if (!Number.isFinite(n)) return "—";
    var sign = n > 0 ? "+" : n < 0 ? "−" : "";
    var abs = Math.abs(n);
    var body;
    if (abs >= 1000) {
      var scaled = abs / 1000;
      body = (scaled >= 10 ? scaled.toFixed(0) : scaled.toFixed(1)).replace(/\.0$/, "") + "k";
    } else if (Math.abs(abs - Math.round(abs)) < 0.05) body = String(Math.round(abs));
    else body = abs.toFixed(0);
    return sign + "$" + body;
  }

  function longDate(date) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
    if (!match) return date || "";
    var weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return weekdays[utc.getUTCDay()] + ", " + months[utc.getUTCMonth()] + " " + Number(match[3]) + ", " + match[1];
  }

  function shiftMonth(delta) {
    var cursor = viewedMonth();
    var month = cursor.month + delta;
    var year = cursor.year;
    while (month < 1) { month += 12; year -= 1; }
    while (month > 12) { month -= 12; year += 1; }
    calCursor = { year: year, month: month };
    renderCalendar();
  }

  function renderCalendar() {
    var grid = doc.getElementById("cal-grid");
    var summary = doc.getElementById("cal-summary");
    var label = doc.getElementById("cal-label");
    if (!grid || !summary || !label || !api.monthCalendar) return;
    var cursor = viewedMonth();
    var model = api.monthCalendar(state.trades, state.notes, cursor.year, cursor.month);
    label.textContent = model.label || "Calendar";
    var stats = model.summary || { netPnl: 0, winDays: 0, lossDays: 0, flatDays: 0, winRate: null, tradeCount: 0 };
    var rate = stats.winRate == null ? "—" : Math.round(stats.winRate * 100) + "%";
    var daysTraded = (stats.winDays || 0) + (stats.lossDays || 0) + (stats.flatDays || 0);
    var monthMoney = stats.tradeCount ? formatMoney(stats.netPnl) : "—";
    summary.innerHTML =
      '<p class="cal-chip"><span>Monthly stats</span><strong class="' + moneyClass(stats.netPnl) + '">' + api.escapeHtml(monthMoney) + "</strong></p>" +
      '<p class="cal-chip"><span>Days</span><strong>' + daysTraded + (daysTraded === 1 ? " day" : " days") + "</strong></p>" +
      '<p class="cal-chip"><span>Win days</span><strong>' + stats.winDays + "</strong></p>" +
      '<p class="cal-chip"><span>Loss days</span><strong>' + stats.lossDays + "</strong></p>" +
      '<p class="cal-chip"><span>Day win rate</span><strong>' + api.escapeHtml(rate) + "</strong></p>";
    var today = localDay(new Date());
    var winsByDay = {};
    state.trades.forEach(function (trade) {
      var key = String(trade.tradedAt || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
      if (!winsByDay[key]) winsByDay[key] = { wins: 0, count: 0 };
      winsByDay[key].count += 1;
      if (Number(trade.pnl) > 0) winsByDay[key].wins += 1;
    });
    var dows = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var html = dows.map(function (name) {
      return '<div class="cal-dow" role="columnheader">' + name + "</div>";
    }).join("") + '<div class="cal-dow cal-week-h" role="columnheader">Week</div>';
    (model.weeks || []).forEach(function (week, weekIndex) {
      html += week.days.map(function (day) {
        var classes = "cal-day";
        if (!day.inMonth) classes += " is-out";
        if (day.tone) classes += " is-" + day.tone;
        if (day.date === today) classes += " is-today";
        if (day.date === dayOpen) classes += " is-open";
        var num = String(Number(day.date.slice(8, 10)));
        var dayWins = winsByDay[day.date];
        var winPct = dayWins && dayWins.count ? Math.round(dayWins.wins / dayWins.count * 100) + "%" : "";
        var labelText = longDate(day.date) + ". ";
        if (!day.count) labelText += "No trades.";
        else labelText += "Net " + formatMoney(day.netPnl) + ". " + day.count + (day.count === 1 ? " trade." : " trades.") + (winPct ? " Win rate " + winPct + "." : "");
        if (day.hasNote) labelText += " Has a note.";
        var body = '<span class="cal-num">' + num + "</span>";
        if (day.hasNote) body += '<span class="cal-dot" aria-hidden="true"></span>';
        if (day.count) {
          body += '<span class="cal-pnl">' + api.escapeHtml(shortMoney(day.netPnl)) + "</span>";
          body += '<span class="cal-meta">' + day.count + (day.count === 1 ? " trade" : " trades") + (winPct ? " · " + winPct : "") + "</span>";
        }
        return '<button type="button" class="' + classes + '" data-cal-day="' + day.date + '" aria-label="' + api.escapeHtml(labelText) + '"' +
          (day.date === dayOpen ? ' aria-current="date"' : "") + ">" + body + "</button>";
      }).join("");
      var tradedDays = 0;
      week.days.forEach(function (day) { if (day.count) tradedDays += 1; });
      var weekName = "Week " + (weekIndex + 1);
      var weekLabel = weekName + ". " + (week.count ? formatMoney(week.netPnl) + ", " + tradedDays + (tradedDays === 1 ? " day traded" : " days traded") : "no trades");
      html += '<div class="cal-week' + (week.netPnl > 0 ? " is-win" : week.netPnl < 0 ? " is-loss" : "") + '" role="gridcell" aria-label="' + api.escapeHtml(weekLabel) + '">' +
        '<span class="cal-week-k">' + weekName + "</span>" +
        '<span class="cal-pnl">' + api.escapeHtml(week.count ? shortMoney(week.netPnl) : "—") + "</span>" +
        '<span class="cal-count">' + tradedDays + (tradedDays === 1 ? " day" : " days") + "</span>" +
        "</div>";
    });
    grid.innerHTML = html;
  }

  function paintDay() {
    var date = dayOpen;
    var title = doc.getElementById("day-title");
    var summary = doc.getElementById("day-summary");
    var list = doc.getElementById("day-trades");
    var noteBox = doc.getElementById("day-note");
    if (!title || !summary || !list || !noteBox) return;
    title.textContent = longDate(date);
    var trades = state.trades.filter(function (trade) {
      return String(trade.tradedAt || "").slice(0, 10) === date;
    }).slice().sort(function (a, b) {
      return String(a.tradedAt).localeCompare(String(b.tradedAt));
    });
    var net = 0;
    trades.forEach(function (trade) { net += Number(trade.pnl) || 0; });
    net = Math.round(net * 100) / 100;
    summary.textContent = trades.length
      ? trades.length + (trades.length === 1 ? " trade" : " trades") + " · " + formatMoney(net)
      : "No trades this day.";
    if (!trades.length) list.innerHTML = '<p class="empty-state">Nothing logged for this day yet.</p>';
    else {
      list.innerHTML = trades.map(function (trade) {
        var journal = api.isJournaled && api.isJournaled(trade)
          ? ""
          : '<button type="button" class="btn" data-day-journal-trade="' + api.escapeHtml(trade.id) + '">Journal this</button>';
        return '<article class="day-trade">' +
          '<div class="trade-card-top"><strong>' + api.escapeHtml(trade.symbol) + "</strong>" +
          '<span class="' + (trade.side === "short" ? "side-short" : "side-long") + '">' + (trade.side === "short" ? "Short" : "Long") + "</span>" +
          '<span class="' + moneyClass(trade.pnl) + '">' + api.escapeHtml(formatMoney(trade.pnl)) + "</span></div>" +
          "<p>" + api.escapeHtml(formatWhen(trade.tradedAt)) + (trade.setup ? " · " + api.escapeHtml(trade.setup) : "") + "</p>" +
          (trade.summary ? '<p class="summary-snippet">' + api.escapeHtml(trade.summary) + "</p>" : "") +
          journal + "</article>";
      }).join("");
    }
    var note = findNoteByDate(date);
    if (!note || (!note.plan && !note.review)) noteBox.innerHTML = '<p class="note">No journal note for this day.</p>';
    else {
      var bits = [];
      if (note.plan) bits.push("<p><strong>Plan.</strong> " + api.escapeHtml(note.plan) + "</p>");
      if (note.review) bits.push("<p><strong>Review.</strong> " + api.escapeHtml(note.review) + "</p>");
      noteBox.innerHTML = bits.join("");
    }
  }

  function openDayView(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return;
    dayOpen = date;
    focusMonth(date);
    renderCalendar();
    paintDay();
    var dialog = doc.getElementById("day-dialog");
    if (!dialog) return;
    Array.prototype.forEach.call(doc.querySelectorAll("dialog[open]"), function (other) {
      if (other !== dialog) other.close();
    });
    if (!dialog.open) dialog.showModal();
  }

  function revealNote(date) {
    if (window.TradePortalJournal) window.TradePortalJournal.show("daily");
    var tab = doc.getElementById("phone-tab-more");
    if (tab && doc.body.classList.contains("phone-panels") && tab.getAttribute("aria-pressed") !== "true") tab.click();
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        var node = doc.querySelector('[data-note-date="' + date + '"]');
        revealNode(node || doc.getElementById("note-list"));
      });
    });
  }

  var calPrev = doc.getElementById("cal-prev");
  var calNext = doc.getElementById("cal-next");
  var calToday = doc.getElementById("cal-today");
  var calGrid = doc.getElementById("cal-grid");
  if (calPrev) calPrev.addEventListener("click", function () { shiftMonth(-1); });
  if (calNext) calNext.addEventListener("click", function () { shiftMonth(1); });
  if (calToday) calToday.addEventListener("click", function () {
    var now = new Date();
    calCursor = { year: now.getFullYear(), month: now.getMonth() + 1 };
    renderCalendar();
    revealNode(doc.querySelector('[data-cal-day="' + localDay(now) + '"]'));
  });
  if (calGrid) calGrid.addEventListener("click", function (event) {
    var button = event.target.closest("[data-cal-day]");
    if (!button) return;
    openDayView(button.getAttribute("data-cal-day"));
  });
  var dayClose = doc.getElementById("day-close");
  var dayDialog = doc.getElementById("day-dialog");
  if (dayClose && dayDialog) dayClose.addEventListener("click", function () { dayDialog.close(); });
  if (dayDialog) dayDialog.addEventListener("close", function () {
    dayOpen = "";
    renderCalendar();
  });
  var dayLog = doc.getElementById("day-log");
  if (dayLog) dayLog.addEventListener("click", function () {
    var date = dayOpen;
    if (dayDialog && dayDialog.open) dayDialog.close();
    doc.dispatchEvent(new CustomEvent("tsc-journal-log", { detail: { date: date } }));
  });
  var dayJournal = doc.getElementById("day-journal");
  if (dayJournal) dayJournal.addEventListener("click", function () {
    var date = dayOpen;
    if (dayDialog && dayDialog.open) dayDialog.close();
    doc.dispatchEvent(new CustomEvent("tsc-journal-day", { detail: { date: date } }));
  });
  var dayTrades = doc.getElementById("day-trades");
  if (dayTrades) dayTrades.addEventListener("click", function (event) {
    var button = event.target.closest("[data-day-journal-trade]");
    if (!button) return;
    if (dayDialog && dayDialog.open) dayDialog.close();
    doc.dispatchEvent(new CustomEvent("tsc-journal-reflect", { detail: { id: button.getAttribute("data-day-journal-trade") } }));
  });

  var balanceInput = doc.getElementById("start-balance");
  if (balanceInput) {
    try {
      var savedBalance = window.localStorage.getItem(balanceKey());
      if (savedBalance != null && savedBalance !== "") balanceInput.value = savedBalance;
    } catch (err) { /* ignore */ }
    balanceInput.addEventListener("change", function () {
      var value = balanceInput.value || "0";
      try { window.localStorage.setItem(balanceKey(), value); }
      catch (err) { /* ignore */ }
      if (activeAccount === accounts.GENERAL) try {
        var settings = JSON.parse(window.localStorage.getItem("tsc-journal-settings-v1") || "{}");
        if (!settings || typeof settings !== "object") settings = {};
        settings.startingBalance = Number(value);
        settings.updatedAt = new Date().toISOString();
        window.localStorage.setItem("tsc-journal-settings-v1", JSON.stringify(settings));
        doc.dispatchEvent(new CustomEvent("tsc-journal-settings-saved"));
      } catch (err2) { /* ignore */ }
      renderStats();
    });
  }
  var journalSelect = doc.getElementById("journal-account");
  var accountDialog = doc.getElementById("journal-account-dialog");
  var accountForm = doc.getElementById("journal-account-form");
  var accountNameInput = doc.getElementById("journal-account-name");
  var accountError = doc.getElementById("journal-account-error");
  var renameAccount = false;

  function paintAccounts() {
    journalSelect.textContent = "";
    accounts.registry(window.localStorage).forEach(function (row) {
      var option = doc.createElement("option");
      option.value = row.id;
      option.textContent = row.name;
      journalSelect.appendChild(option);
    });
    if (activeAccount !== accounts.GENERAL) {
      var rename = doc.createElement("option");
      rename.value = "__rename__";
      rename.textContent = "Rename this journal…";
      journalSelect.appendChild(rename);
    }
    var add = doc.createElement("option");
    add.value = "__new__";
    add.textContent = "+ New journal…";
    journalSelect.appendChild(add);
    journalSelect.value = activeAccount;
    journalSelect.title = activeAccount === accounts.GENERAL ? "General journal" : accountName() + " — stored on this device";
    paintAccountPicker();
    doc.documentElement.dataset.journalAccount = activeAccount;
    doc.getElementById("journal-account-scope").hidden = activeAccount === accounts.GENERAL;
    doc.dispatchEvent(new CustomEvent("tsc-journal-account-changed", {detail:{id:activeAccount}}));
  }

  function switchAccount(id) {
    if (id === activeAccount) { paintAccounts(); return; }
    function switchNow() {
      try { accounts.select(window.localStorage, id); }
      catch (err) { paintAccounts(); showSaveError("Couldn't switch journals. Local storage is unavailable."); return; }
      activeAccount = id;
      editingId = null;
      pendingImport = null;
      csvParsed = null;
      csvMapping = null;
      guide = null;
      guideExisting = null;
      noteDirty = false;
      dayOpen = "";
      calCursor = null;
      ["filter-from","filter-to","filter-symbol","filter-setup","filter-side","trade-search","jw-overview-search"].forEach(function (key) {
        var input = doc.getElementById(key);
        if (input) input.value = "";
      });
      if (balanceInput) {
        try { balanceInput.value = window.localStorage.getItem(balanceKey()) || "0"; }
        catch (err) { balanceInput.value = "0"; }
      }
      loadState();
      setLocked(holdWrites);
      if (!holdWrites) el.storageError.hidden = true;
      var date = localDay(new Date());
      var noteDate = doc.getElementById("note-date");
      if (noteDate) {
      noteDate.value = date;
      noteDate.setAttribute("data-current",date);
      loadNoteIntoForm(date);
      }
      paintAccounts();
      render();
      announce(accountName() + " journal selected.");
    }
    if (noteDirty) {
      askConfirm("Discard unsaved note?", "Save the note before switching journals, or discard the changes.", "Discard changes").then(function (yes) {
        if (yes) switchNow(); else paintAccounts();
      });
    } else switchNow();
  }

  // Dark custom journal menu that mirrors the native #journal-account select
  // (kept in the DOM for scripts/tests). Each non-General row has a delete button.
  var accountPicker = doc.getElementById("journal-account-picker");
  var accountTrigger = doc.getElementById("journal-account-trigger");
  var accountMenu = doc.getElementById("journal-account-menu");

  function paintAccountPicker() {
    if (!accountPicker || !accountTrigger || !accountMenu) return;
    var current = accounts.registry(window.localStorage).find(function (row) { return row.id === activeAccount; });
    accountTrigger.textContent = current ? current.name : "General";
    accountTrigger.title = journalSelect.title || "";
    var wasOpen = !accountMenu.hidden;
    accountMenu.textContent = "";
    Array.prototype.forEach.call(journalSelect.options, function (option) {
      var row = doc.createElement("div");
      row.className = "jw-account-row";
      row.setAttribute("role", "none");
      var item = doc.createElement("button");
      item.type = "button";
      item.className = "jw-account-option" + (option.value.indexOf("__") === 0 ? " jw-account-action" : "");
      item.setAttribute("role", "option");
      item.setAttribute("data-value", option.value);
      item.setAttribute("aria-selected", String(option.value === activeAccount));
      item.tabIndex = -1;
      item.textContent = option.textContent;
      row.appendChild(item);
      if (accounts.canRemove(window.localStorage, option.value)) {
        var del = doc.createElement("button");
        del.type = "button";
        del.className = "jw-account-delete";
        del.setAttribute("data-delete", option.value);
        del.setAttribute("aria-label", "Delete " + option.textContent + " journal");
        del.title = "Delete " + option.textContent + " journal";
        del.tabIndex = -1;
        del.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>';
        row.appendChild(del);
      }
      accountMenu.appendChild(row);
    });
    if (wasOpen) focusMenuItem(accountMenu.querySelector('.jw-account-option[aria-selected="true"]'));
  }

  function menuFocusables() {
    return accountMenu ? Array.prototype.slice.call(accountMenu.querySelectorAll("button")) : [];
  }
  function focusMenuItem(node) {
    if (!node && accountMenu) node = accountMenu.querySelector(".jw-account-option");
    if (node) node.focus();
  }
  function openAccountMenu(focusLast) {
    if (!accountMenu || !accountTrigger) return;
    accountMenu.hidden = false;
    accountTrigger.setAttribute("aria-expanded", "true");
    var items = menuFocusables();
    focusMenuItem(focusLast ? items[items.length - 1] : accountMenu.querySelector('.jw-account-option[aria-selected="true"]'));
  }
  function closeAccountMenu(refocus) {
    if (!accountMenu || !accountTrigger) return;
    accountMenu.hidden = true;
    accountTrigger.setAttribute("aria-expanded", "false");
    if (refocus) accountTrigger.focus();
  }
  function chooseAccountOption(value) {
    closeAccountMenu(true);
    journalSelect.value = value;
    journalSelect.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function requestDeleteJournal(id) {
    var row = accounts.registry(window.localStorage).find(function (r) { return r.id === id; });
    closeAccountMenu(false);
    if (!row || !accounts.canRemove(window.localStorage, id)) { paintAccounts(); return; }
    askConfirm(
      "Delete “" + row.name + "” journal?",
      "This permanently deletes the “" + row.name + "” journal and all of its trades, notes, and settings from this device. This can't be undone.",
      "Delete journal"
    ).then(function (yes) {
      if (!yes) { if (accountTrigger) accountTrigger.focus(); return; }
      var wasActive = activeAccount === id, next;
      try { next = accounts.remove(window.localStorage, id); }
      catch (err) { paintAccounts(); showSaveError(err.message || "Couldn't delete the journal."); return; }
      if (wasActive || activeAccount === id) {
        // The open journal is gone: load the next journal (General) from scratch.
        activeAccount = id;
        noteDirty = false;
        switchAccount(next);
      } else {
        paintAccounts();
      }
      announce(row.name + " journal deleted.");
      if (accountTrigger) accountTrigger.focus();
    });
  }

  if (accountPicker && accountTrigger && accountMenu) {
    accountTrigger.addEventListener("click", function () {
      if (accountMenu.hidden) openAccountMenu(false); else closeAccountMenu(false);
    });
    accountTrigger.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openAccountMenu(event.key === "ArrowUp");
      }
    });
    accountMenu.addEventListener("click", function (event) {
      var del = event.target.closest("[data-delete]");
      if (del) { event.preventDefault(); requestDeleteJournal(del.getAttribute("data-delete")); return; }
      var option = event.target.closest(".jw-account-option");
      if (option) chooseAccountOption(option.getAttribute("data-value"));
    });
    accountMenu.addEventListener("keydown", function (event) {
      var items = menuFocusables(), index = items.indexOf(doc.activeElement);
      if (event.key === "Escape") { event.preventDefault(); closeAccountMenu(true); }
      else if (event.key === "ArrowDown") { event.preventDefault(); focusMenuItem(items[Math.min(items.length - 1, index + 1)]); }
      else if (event.key === "ArrowUp") { event.preventDefault(); focusMenuItem(items[Math.max(0, index - 1)]); }
      else if (event.key === "Home") { event.preventDefault(); focusMenuItem(items[0]); }
      else if (event.key === "End") { event.preventDefault(); focusMenuItem(items[items.length - 1]); }
      else if (event.key === "Tab") { closeAccountMenu(false); }
      else if ((event.key === "Delete" || event.key === "Backspace") && doc.activeElement && doc.activeElement.classList.contains("jw-account-option")) {
        var id = doc.activeElement.getAttribute("data-value");
        if (accounts.canRemove(window.localStorage, id)) { event.preventDefault(); requestDeleteJournal(id); }
      }
    });
    doc.addEventListener("click", function (event) {
      if (!accountMenu.hidden && !accountPicker.contains(event.target)) closeAccountMenu(false);
    });
    doc.addEventListener("focusin", function (event) {
      if (!accountMenu.hidden && !accountPicker.contains(event.target)) closeAccountMenu(false);
    });
  }

  journalSelect.addEventListener("change", function () {
    var next = journalSelect.value;
    if (next === "__new__" || next === "__rename__") {
      renameAccount = next === "__rename__";
      journalSelect.value = activeAccount;
      doc.getElementById("journal-account-title").textContent = renameAccount ? "Rename journal" : "New journal";
      doc.getElementById("journal-account-save").textContent = renameAccount ? "Save name" : "Create journal";
      accountNameInput.value = renameAccount ? accountName() : "";
      accountError.hidden = true;
      accountDialog.showModal();
      accountNameInput.focus();
    } else switchAccount(next);
  });
  accountForm.addEventListener("submit", function (event) {
    event.preventDefault();
    var id = renameAccount ? activeAccount : "account-" + api.createId().toLowerCase().replace(/[^a-z0-9-]/g, "");
    try { accounts.saveName(window.localStorage, id, accountNameInput.value); }
    catch (err) { accountError.textContent = err.message || "Couldn't save the journal."; accountError.hidden = false; return; }
    accountDialog.close();
    if (renameAccount) paintAccounts();
    else switchAccount(id);
  });
  doc.getElementById("journal-account-cancel").addEventListener("click", function () { accountDialog.close(); });
  paintAccounts();
  loadState();
  var today = localDay(new Date());
  var initialNoteDate = doc.getElementById("note-date");
  if (initialNoteDate) {
    initialNoteDate.value = today;
    initialNoteDate.setAttribute("data-current", today);
  }
  setLocked(holdWrites);
  if (!holdWrites) loadNoteIntoForm(today);
  render();
  if (!holdWrites && !coachStore().tour) openCoach();
  if(downloads)downloads.status().then(receiveDownloadStatus).catch(function(){});
  if (location.hash === "#review") {
    if (window.TradePortalJournal) window.TradePortalJournal.show("trades");
    var reviewNode = doc.getElementById("review-banner");
    if (reviewNode) reviewNode.scrollIntoView();
  }
})();
