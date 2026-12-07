/* Fast log, trade picker, and the 3-question journal flows. */
(function () {
  "use strict";

  if (typeof window === "undefined" || !window.TscJournal || !window.TscJournalCapture) return;
  var api = window.TscJournal;
  var cap = window.TscJournalCapture;
  var doc = document;
  if (!doc.getElementById("log-dialog")) return;

  var logSide = "long";
  var pnlTouched = false;
  var reflectMode = "trade";
  var reflectTrade = null;
  var reflectIndex = 0;
  var reflect = blankReflect();
  var day = blankDay();

  function blankReflect() {
    return {
      setup: "", setupOther: "", backtest: "", backtestOther: "",
      planAdherence: "", planOther: "", brokenRules: [], brokenOther: "",
      feeling: "", feelingOther: "", summary: "", summaryTouched: false
    };
  }

  function blankDay() {
    return {
      planBias: "", planMaxTrades: "", planMaxLoss: "", planFocus: [], planLevels: "",
      checkinFollowed: "", checkinOther: "", checkinStopped: "",
      lesson: "", lessonOther: ""
    };
  }

  function pad(n) { return String(n).padStart(2, "0"); }
  function localDay(date) {
    var d = date || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function localDateTime(date) {
    var d = date || new Date();
    return localDay(d) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function readJournal() {
    try {
      var raw = window.localStorage.getItem(api.STORAGE_KEY);
      if (!raw) return api.emptyJournal();
      var parsed = api.validateImport(JSON.parse(raw));
      return parsed.ok ? parsed.journal : api.emptyJournal();
    } catch (err) {
      return api.emptyJournal();
    }
  }

  function saveTrade(trade, message) {
    var detail = { trade: trade, message: message || "Saved", ok: false, error: "" };
    doc.dispatchEvent(new CustomEvent("tsc-journal-save-trade", { detail: detail }));
    return detail;
  }

  function saveNote(note, message) {
    var detail = { note: note, message: message || "Saved", ok: false, error: "" };
    doc.dispatchEvent(new CustomEvent("tsc-journal-save-note", { detail: detail }));
    return detail;
  }

  function leaveLogHash() {
    if ((location.hash || "") !== "#log") return;
    var next = location.pathname + location.search;
    if (window.history && history.replaceState) history.replaceState(null, "", next);
    else location.hash = "";
    try { window.dispatchEvent(new HashChangeEvent("hashchange")); }
    catch (err) { window.dispatchEvent(new Event("hashchange")); }
  }

  function chips(options, selected, attr) {
    return '<div class="guide-chips">' + options.map(function (opt) {
      var on = Array.isArray(selected) ? selected.indexOf(opt.id) !== -1 : selected === opt.id;
      return '<button type="button" class="chip" ' + attr + '="' + api.escapeHtml(opt.id) + '" aria-pressed="' + (on ? "true" : "false") + '">' + api.escapeHtml(opt.label) + "</button>";
    }).join("") + "</div>";
  }

  function otherField(id, label, value, show) {
    if (!show) return "";
    return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" maxlength="80" value="' + api.escapeHtml(value || "") + '"></div>';
  }

  function showError(id, errors) {
    var node = doc.getElementById(id);
    if (!node) return;
    if (!errors || !errors.length) { node.hidden = true; node.textContent = ""; return; }
    node.hidden = false;
    node.textContent = errors.join(" ");
  }

  function openDialog(id) {
    var dialog = doc.getElementById(id);
    if (!dialog || !dialog.showModal || dialog.open) return;
    Array.prototype.forEach.call(doc.querySelectorAll("dialog[open]"), function (other) {
      if (other !== dialog) other.close();
    });
    dialog.showModal();
  }
  function closeDialog(id) {
    var dialog = doc.getElementById(id);
    if (dialog && dialog.open) dialog.close();
  }

  function paintSession() {
    var when = doc.getElementById("log-when");
    var node = doc.getElementById("log-session");
    if (!when || !node) return;
    var info = api.sessionFromLocal ? api.sessionFromLocal(when.value) : null;
    var session = info && info.id ? info.id : cap.inferSession(when.value);
    var label = info && info.text ? info.text : cap.sessionLabel(session);
    node.textContent = session ? "Session: " + label + "." : "Add a time and the session fills in.";
  }

  function setLogSign(loss) {
    doc.getElementById("log-pnl-win").setAttribute("aria-pressed", loss ? "false" : "true");
    doc.getElementById("log-pnl-loss").setAttribute("aria-pressed", loss ? "true" : "false");
  }

  function logIsLoss() {
    return doc.getElementById("log-pnl-loss").getAttribute("aria-pressed") === "true";
  }

  function absorbLogSign() {
    var input = doc.getElementById("log-pnl");
    if (!input || !/^[+-]/.test(input.value)) return;
    var parsed = api.signedPnl(input.value, logIsLoss());
    setLogSign(parsed.loss);
    input.value = parsed.display;
  }

  function paintLogPnl(value) {
    var parsed = api.signedPnl(value, false);
    setLogSign(parsed.loss);
    doc.getElementById("log-pnl").value = parsed.display;
  }

  function refreshPnl() {
    if (pnlTouched) return;
    var pnl = doc.getElementById("log-pnl");
    if (!pnl) return;
    var computed = api.calcPnlFromPrices({
      side: logSide,
      entry: doc.getElementById("log-entry").value,
      exit: doc.getElementById("log-exit").value,
      size: doc.getElementById("log-size").value,
      pointValue: api.pointValueFor(doc.getElementById("log-symbol").value)
    });
    if (computed == null) return;
    paintLogPnl(computed);
  }

  function openLog(event) {
    logSide = "long";
    pnlTouched = false;
    var preset = event && event.detail && /^\d{4}-\d{2}-\d{2}$/.test(event.detail.date) ? event.detail.date : "";
    var when = localDateTime(new Date());
    if (preset) when = preset + "T" + when.slice(11, 16);
    doc.getElementById("log-symbol").value = "MNQ";
    doc.getElementById("log-when").value = when;
    doc.getElementById("log-size").value = "1";
    doc.getElementById("log-entry").value = "";
    doc.getElementById("log-exit").value = "";
    doc.getElementById("log-pnl").value = "";
    setLogSign(false);
    doc.getElementById("log-side-long").setAttribute("aria-pressed", "true");
    doc.getElementById("log-side-short").setAttribute("aria-pressed", "false");
    showError("log-errors", []);
    paintSession();
    openDialog("log-dialog");
    doc.getElementById("log-symbol").focus();
  }

  function saveLog() {
    var result = cap.buildFastTrade({
      symbol: doc.getElementById("log-symbol").value,
      side: logSide,
      tradedAt: doc.getElementById("log-when").value,
      size: doc.getElementById("log-size").value,
      entry: doc.getElementById("log-entry").value,
      exit: doc.getElementById("log-exit").value,
      pnl: api.signedPnl(doc.getElementById("log-pnl").value, logIsLoss()).text
    }, { now: new Date().toISOString() });
    if (!result.ok) {
      showError("log-errors", result.errors);
      var box = doc.getElementById("log-errors");
      if (box && box.scrollIntoView) box.scrollIntoView({ block: "nearest" });
      return;
    }
    var saved = saveTrade(result.trade, "Saved");
    if (!saved.ok) {
      showError("log-errors", [saved.error || "Couldn't save this trade."]);
      return;
    }
    closeDialog("log-dialog");
  }

  function openHome(view) {
    doc.getElementById("reflect-choices").hidden = view === "picker";
    doc.getElementById("reflect-picker").hidden = view !== "picker";
    if (view === "picker") paintPicker();
    openDialog("reflect-home");
  }

  function paintPicker() {
    var waiting = cap.unjournaledTrades(readJournal().trades);
    var list = doc.getElementById("reflect-list");
    var empty = doc.getElementById("reflect-empty");
    var note = doc.getElementById("reflect-picker-note");
    note.textContent = waiting.length
      ? waiting.length + (waiting.length === 1 ? " trade has" : " trades have") + " no journal entry yet. Newest first."
      : "Every saved trade has a journal entry.";
    empty.hidden = waiting.length > 0;
    list.innerHTML = waiting.map(function (trade) {
      var when = String(trade.tradedAt || "").replace("T", " ");
      var pnl = Number(trade.pnl);
      var pnlText = Number.isFinite(pnl)
        ? (pnl > 0 ? "+$" : pnl < 0 ? "−$" : "$") + Math.abs(pnl).toFixed(2)
        : "";
      return '<button type="button" class="picker-row" data-journal-id="' + api.escapeHtml(trade.id) + '">' +
        "<strong>" + api.escapeHtml(trade.symbol || "Trade") + "</strong>" +
        "<span>" + api.escapeHtml(when) + "</span>" +
        "<span>" + api.escapeHtml(pnlText) + "</span>" +
        '<span class="badge">Journal this</span></button>';
    }).join("");
  }

  function findTrade(id) {
    var trades = readJournal().trades;
    for (var i = 0; i < trades.length; i++) if (trades[i].id === id) return trades[i];
    return null;
  }

  function openTradeJournal(trade) {
    if (!trade) return;
    reflectMode = "trade";
    reflectTrade = trade;
    reflectIndex = 0;
    reflect = blankReflect();
    closeDialog("reflect-home");
    renderReflect();
    openDialog("reflect-dialog");
  }

  function openDayJournal(dateArg) {
    reflectMode = "day";
    reflectTrade = null;
    reflectIndex = 0;
    day = blankDay();
    var today = localDay(new Date());
    var date = /^\d{4}-\d{2}-\d{2}$/.test(dateArg) ? dateArg : today;
    day.date = date;
    var notes = readJournal().notes || [];
    notes.forEach(function (note) {
      if (note.date !== date) return;
      day.existingId = note.id;
      day.createdAt = note.createdAt;
      day.planBias = note.planBias || "";
      day.planMaxTrades = note.planMaxTrades == null ? "" : String(note.planMaxTrades);
      day.planMaxLoss = note.planMaxLoss == null ? "" : String(note.planMaxLoss);
      day.planFocus = (note.planFocus || []).slice();
      day.planLevels = note.planLevels || "";
      day.checkinFollowed = note.checkinFollowed || "";
      day.checkinStopped = note.checkinStopped || "";
    });
    closeDialog("reflect-home");
    renderReflect();
    openDialog("reflect-dialog");
  }

  function questions() {
    return reflectMode === "day" ? cap.DAY_QUESTIONS : cap.TRADE_QUESTIONS;
  }

  function readReflectInputs() {
    var other = doc.getElementById("reflect-other");
    var otherB = doc.getElementById("reflect-other-b");
    var levels = doc.getElementById("reflect-levels");
    if (reflectMode === "day") {
      if (other && day.lesson === "other") day.lessonOther = other.value;
      if (other && day.checkinFollowed === "other") day.checkinOther = other.value;
      if (levels) day.planLevels = levels.value;
      return;
    }
    if (other && reflect.setup === "other") reflect.setupOther = other.value;
    if (otherB && reflect.backtest === "other") reflect.backtestOther = otherB.value;
    if (other && reflect.planAdherence === "other") reflect.planOther = other.value;
    if (otherB && reflect.brokenRules.indexOf("other") !== -1) reflect.brokenOther = otherB.value;
    if (other && reflect.feeling === "other") reflect.feelingOther = other.value;
    var summary = doc.getElementById("reflect-summary");
    if (summary) reflect.summary = summary.value;
  }

  function previewSummary() {
    if (!reflectTrade) return "";
    var draft = cap.applyReflection(reflectTrade, reflect, { now: reflectTrade.updatedAt, summaryTouched: false });
    return draft.ok ? draft.trade.summary : "";
  }

  function renderTradeStep(step) {
    if (step.id === "setup") {
      return "<p class=\"field-label\">Setup</p>" + chips(cap.SETUPS, reflect.setup, "data-setup") +
        otherField("reflect-other", "Your setup", reflect.setupOther, reflect.setup === "other") +
        "<p class=\"field-label\">Backtested?</p>" + chips(cap.BACKTEST_CHOICES, reflect.backtest, "data-backtest") +
        otherField("reflect-other-b", "How you tested it", reflect.backtestOther, reflect.backtest === "other");
    }
    if (step.id === "plan") {
      return chips(cap.PLAN_CHOICES, reflect.planAdherence, "data-plan") +
        otherField("reflect-other", "In your words", reflect.planOther, reflect.planAdherence === "other") +
        (reflect.planAdherence && reflect.planAdherence !== "all"
          ? "<p class=\"field-label\">Which rule broke?</p>" + chips(cap.BROKEN, reflect.brokenRules, "data-broken") +
            otherField("reflect-other-b", "The rule", reflect.brokenOther, reflect.brokenRules.indexOf("other") !== -1)
          : "");
    }
    if (step.id === "feeling") {
      return chips(cap.FEELINGS, reflect.feeling, "data-feeling") +
        otherField("reflect-other", "The feeling", reflect.feelingOther, reflect.feeling === "other");
    }
    var text = reflect.summaryTouched ? reflect.summary : previewSummary();
    return '<div class="summary-card"><label for="reflect-summary">Journal entry</label><textarea id="reflect-summary" rows="6">' + api.escapeHtml(text) + "</textarea></div>" +
      '<button type="button" class="btn" id="reflect-rewrite">Rewrite from the chips</button>';
  }

  function planFields() {
    return api.PLAN_FIELDS || { bias: [], maxTrades: [], maxLoss: [], focus: [], checkinFollowed: [], checkinStopped: [] };
  }

  function numberChips(values, selected, attr, prefix) {
    return chips(values.map(function (n) {
      return { id: String(n), label: prefix ? prefix + n : String(n) };
    }), selected, attr);
  }

  function renderDayStep(step) {
    var fields = planFields();
    if (step.id === "plan") {
      return "<p class=\"field-label\">Bias</p>" + chips(fields.bias, day.planBias, "data-bias") +
        "<p class=\"field-label\">Max trades</p>" + numberChips(fields.maxTrades, day.planMaxTrades, "data-max-trades", "") +
        "<p class=\"field-label\">Max loss</p>" + numberChips(fields.maxLoss, day.planMaxLoss, "data-max-loss", "$") +
        "<p class=\"field-label\">Focus</p>" + chips(fields.focus.map(function (item) { return { id: item.label, label: item.label }; }), day.planFocus, "data-focus") +
        '<div class="field"><label for="reflect-levels">Key levels <span class="optional">(optional)</span></label><input id="reflect-levels" maxlength="200" value="' + api.escapeHtml(day.planLevels || "") + '"></div>';
    }
    if (step.id === "checkin") {
      var followed = fields.checkinFollowed.concat([{ id: "other", label: "Other" }]);
      return "<p class=\"field-label\">Did you follow the plan?</p>" + chips(followed, day.checkinFollowed, "data-followed") +
        otherField("reflect-other", "In your words", day.checkinOther, day.checkinFollowed === "other") +
        "<p class=\"field-label\">Did you honor the max loss?</p>" + chips(fields.checkinStopped, day.checkinStopped, "data-stopped");
    }
    if (step.id === "lesson") {
      return chips(cap.LESSONS, day.lesson, "data-lesson") +
        otherField("reflect-other", "The lesson", day.lessonOther, day.lesson === "other");
    }
    var journal = readJournal();
    var built = cap.buildDayNote(day, {
      now: new Date().toISOString(),
      id: day.existingId || "preview",
      createdAt: day.createdAt || new Date().toISOString(),
      trades: journal.trades
    });
    var text = built.ok ? (built.note.recap || built.note.review) : (built.errors || []).join(" ");
    return '<article class="recap-card"><h3>Daily recap</h3><p class="recap-text">' + api.escapeHtml(text) + "</p></article>";
  }

  function renderReflect() {
    var steps = questions();
    var onSummary = reflectIndex >= steps.length;
    var step = onSummary ? null : steps[reflectIndex];
    var total = steps.length;
    var dated = reflectMode === "day" && day.date ? day.date + " · " : "";
    doc.getElementById("reflect-kicker").textContent = dated + (onSummary
      ? (reflectMode === "day" ? "Daily recap" : "Your journal entry")
      : "Question " + (reflectIndex + 1) + " of " + total);
    doc.getElementById("reflect-title").textContent = onSummary
      ? (reflectMode === "day" ? "The day, written down" : (reflectTrade ? reflectTrade.symbol + " journal" : "Journal"))
      : step.title;
    doc.getElementById("reflect-prompt").textContent = onSummary
      ? (reflectMode === "day" ? "This recap is written from the day's trades and the chips you tapped." : "Read it. Edit it if you want, then save.")
      : step.prompt;
    doc.getElementById("reflect-step").innerHTML = reflectMode === "day" ? renderDayStep(onSummary ? { id: "recap" } : step) : renderTradeStep(onSummary ? { id: "summary" } : step);
    doc.getElementById("reflect-back").hidden = reflectIndex === 0;
    var next = doc.getElementById("reflect-next");
    next.textContent = onSummary ? "Save" : "Next";
    var bar = doc.getElementById("reflect-progress");
    if (bar) bar.innerHTML = '<span class="progress-fill" style="width:' + Math.round(((onSummary ? total : reflectIndex + 1) / (total + 1)) * 100) + '%"></span>';
    showError("reflect-errors", []);
  }

  function toggle(list, id) {
    var next = list.slice();
    var at = next.indexOf(id);
    if (at === -1) next.push(id);
    else next.splice(at, 1);
    return next;
  }

  function onReflectClick(event) {
    var button = event.target.closest("button");
    if (!button || !doc.getElementById("reflect-step").contains(button)) return;
    readReflectInputs();
    if (button.id === "reflect-rewrite") {
      reflect.summaryTouched = false;
      reflect.summary = "";
      renderReflect();
      return;
    }
    if (button.hasAttribute("data-setup")) reflect.setup = button.getAttribute("data-setup");
    else if (button.hasAttribute("data-backtest")) reflect.backtest = button.getAttribute("data-backtest");
    else if (button.hasAttribute("data-plan")) {
      reflect.planAdherence = button.getAttribute("data-plan");
      if (reflect.planAdherence === "all") reflect.brokenRules = [];
    } else if (button.hasAttribute("data-broken")) reflect.brokenRules = toggle(reflect.brokenRules, button.getAttribute("data-broken"));
    else if (button.hasAttribute("data-feeling")) reflect.feeling = button.getAttribute("data-feeling");
    else if (button.hasAttribute("data-bias")) day.planBias = button.getAttribute("data-bias");
    else if (button.hasAttribute("data-max-trades")) day.planMaxTrades = button.getAttribute("data-max-trades");
    else if (button.hasAttribute("data-max-loss")) day.planMaxLoss = button.getAttribute("data-max-loss");
    else if (button.hasAttribute("data-focus")) {
      var label = button.textContent.trim();
      var focus = day.planFocus.slice();
      var at = focus.indexOf(label);
      if (at === -1) focus.push(label);
      else focus.splice(at, 1);
      day.planFocus = focus;
    } else if (button.hasAttribute("data-followed")) day.checkinFollowed = button.getAttribute("data-followed");
    else if (button.hasAttribute("data-stopped")) day.checkinStopped = button.getAttribute("data-stopped");
    else if (button.hasAttribute("data-lesson")) day.lesson = button.getAttribute("data-lesson");
    else return;
    renderReflect();
  }

  function saveReflect() {
    readReflectInputs();
    var now = new Date().toISOString();
    if (reflectMode === "day") {
      var journal = readJournal();
      var note = cap.buildDayNote(day, {
        now: now,
        id: day.existingId || api.createId(),
        createdAt: day.createdAt || now,
        trades: journal.trades
      });
      if (!note.ok) { showError("reflect-errors", note.errors); return; }
      var noted = saveNote(note.note, "Saved");
      if (!noted.ok) { showError("reflect-errors", [noted.error || "Couldn't save this entry."]); return; }
      closeDialog("reflect-dialog");
      return;
    }
    if (!reflectTrade) return;
    var result = cap.applyReflection(reflectTrade, reflect, { now: now, summaryTouched: reflect.summaryTouched });
    if (!result.ok) { showError("reflect-errors", result.errors); return; }
    var saved = saveTrade(result.trade, "Saved");
    if (!saved.ok) { showError("reflect-errors", [saved.error || "Couldn't save this entry."]); return; }
    closeDialog("reflect-dialog");
  }

  function stepNext() {
    readReflectInputs();
    var steps = questions();
    if (reflectIndex < steps.length) {
      if (reflectMode === "trade" && steps[reflectIndex].id === "feeling") {
        reflect.summaryTouched = false;
        reflect.summary = previewSummary();
      }
      reflectIndex += 1;
      renderReflect();
      return;
    }
    saveReflect();
  }

  doc.getElementById("log-side-long").addEventListener("click", function () {
    logSide = "long";
    doc.getElementById("log-side-long").setAttribute("aria-pressed", "true");
    doc.getElementById("log-side-short").setAttribute("aria-pressed", "false");
    refreshPnl();
  });
  doc.getElementById("log-side-short").addEventListener("click", function () {
    logSide = "short";
    doc.getElementById("log-side-short").setAttribute("aria-pressed", "true");
    doc.getElementById("log-side-long").setAttribute("aria-pressed", "false");
    refreshPnl();
  });
  ["log-symbol", "log-size", "log-entry", "log-exit"].forEach(function (id) {
    doc.getElementById(id).addEventListener("input", refreshPnl);
  });
  doc.getElementById("log-when").addEventListener("input", paintSession);
  doc.getElementById("log-pnl-win").addEventListener("click", function () { setLogSign(false); });
  doc.getElementById("log-pnl-loss").addEventListener("click", function () { setLogSign(true); });
  doc.getElementById("log-pnl").addEventListener("input", function () {
    absorbLogSign();
    pnlTouched = true;
  });
  doc.getElementById("log-form").addEventListener("submit", function (event) {
    event.preventDefault();
    saveLog();
  });
  doc.getElementById("log-save").addEventListener("click", saveLog);
  doc.getElementById("log-cancel").addEventListener("click", function () { closeDialog("log-dialog"); });
  doc.getElementById("log-dialog").addEventListener("close", leaveLogHash);
  doc.addEventListener("tsc-journal-day", function (event) {
    openDayJournal(event.detail && event.detail.date);
  });
  doc.getElementById("log-csv").addEventListener("click", function () {
    var button = doc.getElementById("import-csv");
    if (button) button.click();
  });

  function bindOpen(id, fn) {
    var node = doc.getElementById(id);
    if (node) node.addEventListener("click", fn);
  }
  bindOpen("hero-log", openLog);
  bindOpen("hero-journal", function () { openHome("choices"); });
  bindOpen("journal-open", function () { openHome("choices"); });
  doc.addEventListener("tsc-journal-log", openLog);
  doc.addEventListener("tsc-journal-home", function (event) {
    openHome(event.detail && event.detail.view === "picker" ? "picker" : "choices");
  });
  doc.addEventListener("tsc-journal-reflect", function (event) {
    var trade = findTrade(event.detail && event.detail.id);
    if (trade) openTradeJournal(trade);
  });

  doc.getElementById("reflect-close").addEventListener("click", function () { closeDialog("reflect-home"); });
  doc.getElementById("reflect-pick").addEventListener("click", function () { openHome("picker"); });
  doc.getElementById("reflect-day").addEventListener("click", openDayJournal);
  doc.getElementById("reflect-picker-back").addEventListener("click", function () { openHome("choices"); });
  doc.getElementById("reflect-list").addEventListener("click", function (event) {
    var button = event.target.closest("[data-journal-id]");
    if (!button) return;
    var trade = findTrade(button.getAttribute("data-journal-id"));
    if (trade) openTradeJournal(trade);
  });
  doc.getElementById("reflect-dialog-close").addEventListener("click", function () { closeDialog("reflect-dialog"); });
  doc.getElementById("reflect-back").addEventListener("click", function () {
    readReflectInputs();
    if (reflectIndex > 0) reflectIndex -= 1;
    renderReflect();
  });
  doc.getElementById("reflect-next").addEventListener("click", stepNext);
  doc.getElementById("reflect-step").addEventListener("click", onReflectClick);
  doc.getElementById("reflect-step").addEventListener("input", function (event) {
    if (event.target.id === "reflect-summary") {
      reflect.summaryTouched = true;
      reflect.summary = event.target.value;
    }
  });

  function openFromHash() {
    if (location.hash === "#log") openLog();
    else if (location.hash === "#journal") openHome("choices");
    else if (location.hash === "#review") openHome("picker");
  }
  openFromHash();
  window.addEventListener("hashchange", openFromHash);
})();
