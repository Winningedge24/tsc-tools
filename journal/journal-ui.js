/* Browser UI for the trading journal. Logic lives in journal.js. */
(function () {
  "use strict";

  if (typeof window === "undefined" || !window.TscJournal) return;
  var api = window.TscJournal;
  var doc = document;
  if (!doc.getElementById("trade-form")) return;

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

  function writeState() {
    if (holdWrites) return false;
    try {
      window.localStorage.setItem(api.STORAGE_KEY, api.serializeJournal(state));
      return true;
    } catch (err) {
      el.storageError.hidden = false;
      el.storageError.textContent = "This browser could not save the journal. Export a JSON backup, then free up site storage.";
      announce("The journal could not be saved in this browser.");
      return false;
    }
  }

  function loadState() {
    var raw = null;
    try { raw = window.localStorage.getItem(api.STORAGE_KEY); }
    catch (err) { raw = null; }
    if (!raw) {
      state = api.emptyJournal();
      holdWrites = false;
      return;
    }
    var data;
    try { data = JSON.parse(raw); }
    catch (err) {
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
    ["add-trade", "load-sample", "remove-sample", "export-json", "export-csv", "note-form"].forEach(function (id) {
      var node = doc.getElementById(id);
      if (!node) return;
      if (node.tagName === "FORM") {
        Array.prototype.forEach.call(node.querySelectorAll("input, textarea, button"), function (control) {
          control.disabled = locked;
        });
      } else node.disabled = locked;
    });
    el.reset.hidden = !locked;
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
    renderEquity(filtered, stats);
  }

  function renderEquity(trades, stats) {
    var points = api.equitySeries(trades);
    if (points.length < 2) {
      el.equity.innerHTML = '<p class="note">The equity curve shows up after the first trade in this view.</p>';
      return;
    }
    var values = points.map(function (point) { return point.equity; });
    var min = Math.min.apply(null, values);
    var max = Math.max.apply(null, values);
    if (min === max) { min -= 1; max += 1; }
    var span = max - min;
    min -= span * 0.12;
    max += span * 0.12;
    var width = 640;
    var height = 200;
    var padX = 8;
    var padY = 16;
    var innerW = width - padX * 2;
    var innerH = height - padY * 2;
    function x(index) { return padX + innerW * (index / (points.length - 1)); }
    function y(value) { return padY + innerH * (1 - (value - min) / (max - min)); }
    var line = points.map(function (point, index) {
      return (index ? "L" : "M") + x(index).toFixed(1) + " " + y(point.equity).toFixed(1);
    }).join(" ");
    var zero = Math.max(padY, Math.min(height - padY, y(0)));
    var area = line + " L" + x(points.length - 1).toFixed(1) + " " + zero.toFixed(1) + " L" + x(0).toFixed(1) + " " + zero.toFixed(1) + " Z";
    var end = points[points.length - 1].equity;
    var stroke = end > 0 ? "var(--ok)" : end < 0 ? "var(--danger)" : "var(--accent)";
    var label = "Equity curve across " + (points.length - 1) + " trades, starting at $0 and ending at " + formatMoney(end) + ".";
    var rows = points.slice(1).map(function (point) {
      return "<tr><td>" + api.escapeHtml(formatWhen(point.tradedAt)) + "</td><td>" + api.escapeHtml(formatMoney(point.equity)) + "</td></tr>";
    }).join("");
    el.equity.innerHTML =
      '<div class="equity-frame"><svg viewBox="0 0 ' + width + " " + height + '" role="img" aria-label="' + api.escapeHtml(label) + '">' +
      "<title>" + api.escapeHtml(label) + "</title>" +
      '<line x1="' + padX + '" y1="' + zero.toFixed(1) + '" x2="' + (width - padX) + '" y2="' + zero.toFixed(1) + '" stroke="var(--line-strong)" stroke-dasharray="4 4"></line>' +
      '<path d="' + area + '" fill="var(--accent-soft)" stroke="none"></path>' +
      '<path d="' + line + '" fill="none" stroke="' + stroke + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></path>' +
      '<circle cx="' + x(points.length - 1).toFixed(1) + '" cy="' + y(end).toFixed(1) + '" r="4" fill="' + stroke + '"></circle>' +
      "</svg></div>" +
      '<p class="note equity-summary">Ends at ' + api.escapeHtml(formatMoney(end)) + " after " + stats.total + " trade" + (stats.total === 1 ? "" : "s") + ".</p>" +
      '<table class="sr-only"><caption>Cumulative profit and loss after each trade</caption><thead><tr><th>Trade time</th><th>Equity</th></tr></thead><tbody>' + rows + "</tbody></table>";
  }

  function tradeActions(trade) {
    var label = trade.symbol + " " + formatWhen(trade.tradedAt);
    return '<button type="button" class="btn" data-action="edit" data-id="' + api.escapeHtml(trade.id) + '">Edit <span class="sr-only">' + api.escapeHtml(label) + "</span></button>" +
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
      return "<tr>" +
        "<td>" + api.escapeHtml(formatWhen(trade.tradedAt)) + "</td>" +
        "<td><strong>" + api.escapeHtml(trade.symbol) + "</strong>" + (trade.sample ? ' <span class="badge">Sample</span>' : "") + "</td>" +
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
      return '<article class="trade-card">' +
        '<div class="trade-card-top"><strong>' + api.escapeHtml(trade.symbol) + "</strong>" +
        '<span class="' + (trade.side === "short" ? "side-short" : "side-long") + '">' + (trade.side === "short" ? "Short" : "Long") + "</span>" +
        (trade.sample ? '<span class="badge">Sample</span>' : "") +
        '<span class="' + moneyClass(trade.pnl) + '">' + api.escapeHtml(formatMoney(trade.pnl)) + "</span></div>" +
        "<p>" + api.escapeHtml(formatWhen(trade.tradedAt)) + " · " + api.escapeHtml(qtyText(trade.size)) + "</p>" +
        "<p>" + api.escapeHtml(tags || "No setup") + " · Rules: " + rulesText(trade.followedRules) + "</p>" +
        (trade.notes ? '<p class="note-snippet">' + api.escapeHtml(trade.notes) + "</p>" : "") +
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

  function renderNotes() {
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
    var note = findNoteByDate(doc.getElementById("note-date").value);
    el.noteDelete.hidden = !note;
  }

  function loadNoteIntoForm(date) {
    var note = findNoteByDate(date);
    doc.getElementById("note-plan").value = note ? note.plan : "";
    doc.getElementById("note-review").value = note ? note.review : "";
    noteDirty = false;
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

  function setRules(value) {
    doc.getElementById("rules-yes").setAttribute("aria-pressed", value === true ? "true" : "false");
    doc.getElementById("rules-no").setAttribute("aria-pressed", value === false ? "true" : "false");
    doc.getElementById("rules-unset").setAttribute("aria-pressed", value == null ? "true" : "false");
  }

  function currentRules() {
    if (doc.getElementById("rules-yes").getAttribute("aria-pressed") === "true") return true;
    if (doc.getElementById("rules-no").getAttribute("aria-pressed") === "true") return false;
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
    doc.getElementById("trade-setup").value = "";
    doc.getElementById("trade-tags").value = "";
    doc.getElementById("trade-emotions").value = "";
    doc.getElementById("trade-mistakes").value = "";
    doc.getElementById("trade-notes").value = "";
    doc.getElementById("trade-chart").value = "";
    doc.getElementById("calc-hint").textContent = "MNQ is $2/pt, NQ $20/pt, ES $50/pt, MES $5/pt. Long points are exit minus entry. You can type P&L yourself.";
    setSide("long");
    setRules(null);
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
    doc.getElementById("trade-pnl").value = String(trade.pnl);
    doc.getElementById("trade-setup").value = trade.setup || "";
    doc.getElementById("trade-tags").value = (trade.tags || []).join(", ");
    doc.getElementById("trade-notes").value = trade.notes || "";
    doc.getElementById("trade-chart").value = trade.chartUrl || "";
    setSide(trade.side);
    setRules(trade.followedRules);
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
    doc.getElementById("trade-pnl").value = String(pnl);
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
    var pnlValue = numberOrNull("trade-pnl");
    var pnlMode = calculated != null && pnlValue != null && Math.abs(Number(pnlValue) - calculated) < 0.001 ? "points" : "manual";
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
      pnl: doc.getElementById("trade-pnl").value,
      pnlMode: pnlMode,
      pointValue: doc.getElementById("trade-point").value,
      setup: doc.getElementById("trade-setup").value,
      tags: doc.getElementById("trade-tags").value,
      followedRules: currentRules(),
      emotions: selectedChips("emotion").concat(api.parseTagList(doc.getElementById("trade-emotions").value)),
      mistakes: selectedChips("mistake").concat(api.parseTagList(doc.getElementById("trade-mistakes").value)),
      notes: doc.getElementById("trade-notes").value,
      chartUrl: doc.getElementById("trade-chart").value,
      sample: false
    };
    var result = api.normalizeTrade(raw);
    if (!result.ok) {
      showFormErrors(result.errors);
      return;
    }
    state = api.upsertTrade(state, result.trade);
    if (!writeState()) return;
    closeTradeDialog();
    render();
    announce(existing ? "Trade updated." : "Trade saved.");
  }

  function onTradeClick(event) {
    var button = event.target.closest("[data-action]");
    if (!button) return;
    var trade = findTrade(button.getAttribute("data-id"));
    if (!trade) return;
    if (button.getAttribute("data-action") === "edit") {
      openTradeDialog(trade);
      return;
    }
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
    doc.getElementById(id).addEventListener("input", function () { renderStats(); renderList(); });
    doc.getElementById(id).addEventListener("change", function () { renderStats(); renderList(); });
  });
  doc.getElementById("filter-clear").addEventListener("click", function () {
    doc.getElementById("filter-from").value = "";
    doc.getElementById("filter-to").value = "";
    el.symbolFilter.value = "";
    doc.getElementById("filter-setup").value = "";
    doc.getElementById("filter-side").value = "";
    renderStats();
    renderList();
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

  el.addTrade.addEventListener("click", function () { openTradeDialog(null); });
  doc.getElementById("trade-form").addEventListener("submit", saveTrade);
  doc.getElementById("trade-cancel").addEventListener("click", closeTradeDialog);
  doc.getElementById("trade-dismiss").addEventListener("click", closeTradeDialog);
  doc.getElementById("calc-pnl").addEventListener("click", calculatePnl);
  doc.getElementById("trade-symbol").addEventListener("input", suggestPoint);
  doc.getElementById("trade-point").addEventListener("input", function () { pointAuto = false; });
  doc.getElementById("side-long").addEventListener("click", function () { setSide("long"); });
  doc.getElementById("side-short").addEventListener("click", function () { setSide("short"); });
  doc.getElementById("rules-yes").addEventListener("click", function () { setRules(true); });
  doc.getElementById("rules-no").addEventListener("click", function () { setRules(false); });
  doc.getElementById("rules-unset").addEventListener("click", function () { setRules(null); });
  doc.body.addEventListener("click", function (event) {
    var chip = event.target.closest(".chip");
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

  doc.getElementById("note-date").addEventListener("change", function (event) {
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
  doc.getElementById("note-plan").addEventListener("input", function () { noteDirty = true; });
  doc.getElementById("note-review").addEventListener("input", function () { noteDirty = true; });
  doc.getElementById("note-form").addEventListener("submit", function (event) {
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
      sample: false
    });
    if (!result.ok) {
      el.noteErrors.hidden = false;
      el.noteErrors.textContent = result.errors.join(" ");
      return;
    }
    el.noteErrors.hidden = true;
    state = api.upsertNote(state, result.note);
    if (!writeState()) return;
    noteDirty = false;
    renderNotes();
    syncNoteDelete();
    renderBanner();
    announce("Daily note saved.");
  });
  el.noteDelete.addEventListener("click", function () {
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
  el.noteList.addEventListener("click", function (event) {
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
    download("tsc-journal-" + localDay(new Date()) + ".json", api.serializeJournal(state, { exportedAt: now }), "application/json");
    renderBanner();
    announce("JSON backup downloaded.");
  });
  doc.getElementById("export-csv").addEventListener("click", function () {
    var csv = "\uFEFF" + api.tradesToCsv(state.trades);
    download("tsc-journal-trades-" + localDay(new Date()) + ".csv", csv, "text/csv");
    announce("Trade CSV downloaded. The JSON backup is the full copy.");
  });
  doc.getElementById("import-open").addEventListener("click", function () {
    doc.getElementById("import-file").click();
  });
  doc.getElementById("import-file").addEventListener("change", function (event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || "");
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
    reader.onerror = function () { showImportErrors(["That file could not be read."]); };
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
      " from this browser and load the file instead. Export a JSON backup first if you still need this copy.";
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
      try { window.localStorage.removeItem(api.STORAGE_KEY); } catch (err) { /* ignore */ }
      state = api.emptyJournal();
      holdWrites = false;
      el.storageError.hidden = true;
      setLocked(false);
      render();
      announce("Saved journal reset.");
    });
  });

  loadState();
  var today = localDay(new Date());
  doc.getElementById("note-date").value = today;
  doc.getElementById("note-date").setAttribute("data-current", today);
  setLocked(holdWrites);
  if (!holdWrites) loadNoteIntoForm(today);
  render();
})();
