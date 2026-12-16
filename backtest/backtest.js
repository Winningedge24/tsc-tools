/* Replay UI. Bars stay in this browser. Chart: TradingView Lightweight Charts. */
(function () {
  "use strict";

  var engine = window.TscBacktest;
  var time = window.TscBacktestTime;
  var store = window.TscBacktestStore;
  var journal = window.TscBacktestJournal;
  var chartWindow = window.TscChartWindow;
  var dataJobs = window.TscDataJobs;
  var PINE_KEY = "tsc-bt-pine-v1";
  var railState = { open: true, tab: "order" };
  var scriptEditing = "";
  try {
    var savedRail = JSON.parse(localStorage.getItem("tsc-bt-rail") || "");
    if (savedRail && (savedRail.tab === "order" || savedRail.tab === "sessions" || savedRail.tab === "scripts")) {
      railState.open = savedRail.open !== false;
      railState.tab = savedRail.tab;
    }
  } catch (err) { /* keep the order panel open */ }
  var VIEW_MODE_KEY = "tsc-bt-sessions-view";
  var FILTER_KEY = "tsc-bt-session-filter";
  var STATS_OPEN_KEY = "tsc-bt-stats-open";
  var THEME_KEY = "tsc-bt-theme";
  var OTAB_KEY = "tsc-bt-order-tabs";
  var OTABS = [
    { id: "order", label: "Order" },
    { id: "bracket", label: "Bracket" }
  ];
  var chartUi = null;
  var orderTab = "order";
  var bracketOpen = false;
  var bookView = "closed";

  var S = {
    bars: [],
    meta: null,
    cursor: 0,
    engine: null,
    settings: defaultSettings(),
    accountStageFilter: "",
    sessionId: "",
    sessionName: "Replay",
    tf: "1m",
    stepTf: "1m",
    speed: 2,
    vwapOn: true,
    vwapMode: "globex",
    studies: [],
    studyCache: {},
    bandFills: [],
    hover: null,
    playing: false,
    reversing: false,
    barPick: false,
    timer: null,
    saveTimer: null,
    chart: null,
    candle: null,
    volume: null,
    vwap: null,
    lines: { stop: null, target: null, entry: null },
    painted: [],
    drag: "",
    datasets: [],
    pendingText: "",
    pendingName: "",
    waitingSession: null,
    booting: true,
    prop: null,
    notes: "",
    createdAt: "",
    rangeStart: null,
    description: "",
    symbol: "",
    sessionStart: null,
    sessionEnd: null,
    startBalance: 50000,
    status: "active",
    layout: null,
    progress: 0,
    lastOpenedAt: "",
    awaitingData: false,
    view: "home",
    filter: "all",
    replayMs: 0,
    replayMark: 0,
    listMode: "list",
    picked: new Set(),
    menuFor: "",
    accounts: [],
    selectedAccount: 0,
    books: {},
    formMode: "create",
    editingId: "",
    dbGen: 0,
    dbBusy: false,
    dbCost: null,
    dbCover: null,
    dbQuoteKey: "",
    dbCostTimer: null,
    barOrigin: 0,
    barTotal: 0,
    datasetStart: null,
    datasetEnd: null,
    indicesRelative: false,
    libraryRows: [],
    chunkLoading: null
  };

  function $(id) { return document.getElementById(id); }

  function defaultSettings() {
    return {
      instrument: "MNQ",
      pointValue: 2,
      contracts: 1,
      commission: 0,
      riskMode: "points",
      stopDist: 10,
      targetDist: 20,
      account: 50000,
      trailing: 2000,
      dailyLoss: 1000,
      riskSizing: "contracts",
      riskValue: 1,
      orderSide: "long",
      stopUnit: "pts",
      targetUnit: "pts",
      bracketOn: true
    };
  }

  function normalizeSettings(raw) {
    var base = defaultSettings();
    var s = {};
    var src = raw || {};
    Object.keys(base).forEach(function (key) {
      s[key] = src[key] == null ? base[key] : src[key];
    });
    if (src.riskMode === "dollars" && !src.stopUnit) {
      var scale = (Number(s.pointValue) || 1) * Math.max(1, Number(s.contracts) || 1);
      if (scale > 0) {
        if (s.stopDist != null) s.stopDist = Number(s.stopDist) / scale;
        if (s.targetDist != null) s.targetDist = Number(s.targetDist) / scale;
      }
    }
    s.riskMode = "points";
    if (s.riskSizing !== "pct" && s.riskSizing !== "usd" && s.riskSizing !== "contracts") s.riskSizing = "contracts";
    if (s.orderSide !== "short") s.orderSide = "long";
    if (s.stopUnit !== "ticks" && s.stopUnit !== "usd") s.stopUnit = "pts";
    if (s.targetUnit !== "rr" && s.targetUnit !== "ticks" && s.targetUnit !== "usd") s.targetUnit = "pts";
    if (s.riskValue == null || !isFinite(Number(s.riskValue))) s.riskValue = s.contracts || 1;
    return s;
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function uid(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function hash(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function num(value, fallback) {
    if (value == null || String(value).trim() === "") return fallback;
    var n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function blankNum(value) {
    if (value == null || String(value).trim() === "") return null;
    var n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function trimNum(value) {
    if (value == null || !isFinite(value)) return "";
    var rounded = Math.round(value * 100) / 100;
    return String(rounded);
  }

  function px(value) {
    if (value == null || !isFinite(value)) return "—";
    return Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function instrumentById(id) {
    var list = engine.INSTRUMENTS;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[list.length - 1];
  }

  function presetForSymbol(symbol) {
    var s = String(symbol || "").toUpperCase();
    if (s.indexOf("MNQ") === 0) return "MNQ";
    if (s.indexOf("MES") === 0) return "MES";
    if (s.indexOf("MYM") === 0) return null;
    if (s.indexOf("NQ") === 0) return "NQ";
    if (s.indexOf("ES") === 0) return "ES";
    return null;
  }

  function sourceLabel(source) {
    return {
      databento: "Databento",
      tradingview: "TradingView",
      ninjatrader: "NinjaTrader",
      generic: "CSV",
      binance: "Demo data: BTC"
    }[source] || source || "CSV";
  }

  function setStatus(text) {
    $("status").textContent = text || "";
  }

  function dirty() {
    return !!(S.engine && (S.engine.trades.length || S.engine.position));
  }

  function bindDialogScrollLock() {
    var dialogs = document.querySelectorAll("dialog");
    if (!dialogs.length || !window.MutationObserver) return;
    var sync = function () {
      document.body.classList.toggle("bt-dialog-open", !!document.querySelector("dialog[open]"));
    };
    Array.prototype.forEach.call(dialogs, function (dialog) {
      new MutationObserver(sync).observe(dialog, { attributes: true, attributeFilter: ["open"] });
    });
  }

  function setTicket() {
    var ticket = $("ticket");
    var backdrop = $("ticket-backdrop");
    if (ticket) {
      ticket.classList.remove("is-open");
      ticket.removeAttribute("inert");
    }
    if (backdrop) backdrop.hidden = true;
    document.body.classList.remove("bt-ticket-open");
    var fab = $("fab");
    if (fab) fab.setAttribute("aria-expanded", "false");
  }

  function showPanel(name) {
    if (name === "sessions") name = "trades";
    if (name === "positions") name = "openpos";
    if (workspaceDesktop() && toolLayout && ["order", "bracket", "trades", "openpos", "closed", "results", "prop", "data", "settings"].indexOf(name) !== -1) {
      focusTool(name);
      return;
    }
    ["trades", "openpos", "closed", "results", "prop", "data", "settings"].forEach(function (id) {
      var on = id === name;
      var panel = $("panel-" + id);
      var tab = $("tab-" + id);
      var term = $("bt-mobile-terminal");
      if (panel && term && term.contains(panel) && document.body.classList.contains("bt-mobile-replay")) {
        if (tab) tab.setAttribute("aria-selected", on ? "true" : "false");
        return;
      }
      if (panel) panel.hidden = !on;
      if (tab) tab.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (name === "results") renderStats();
    if (name === "prop") renderProp();
    if (name === "openpos") renderPositions();
    if (name === "closed") renderClosed();
    if (name === "settings") syncRewindSettings();
    document.body.classList.toggle("bt-reading", name !== "trades");
  }

  function tickSize() {
    var inst = instrumentById(S.settings.instrument);
    return inst && inst.tick > 0 ? inst.tick : 0;
  }

  function pointsFromInput(raw, unit) {
    if (raw == null) return null;
    var tick = tickSize() || 0.01;
    var pv = S.settings.pointValue || 1;
    if (unit === "ticks") return raw * tick;
    if (unit === "usd") return pv > 0 ? raw / pv : null;
    return raw;
  }

  function inputFromPoints(points, unit) {
    if (points == null || !isFinite(points)) return "";
    var tick = tickSize() || 0.01;
    var pv = S.settings.pointValue || 1;
    if (unit === "ticks") return trimNum(points / tick);
    if (unit === "usd") return trimNum(points * pv);
    return trimNum(points);
  }

  function riskBalance() {
    var acct = accountByN(S.selectedAccount);
    if (acct && acct.firm && acct.firm !== "none") {
      return (Number(acct.accountSize) || 0) + realizedPnl(acct.n) + openPnlFor(acct.n);
    }
    var net = 0;
    var trades = (S.engine && S.engine.trades) || [];
    for (var i = 0; i < trades.length; i++) net += Number(trades[i].pnl) || 0;
    var start = Number(S.startBalance);
    if (!isFinite(start)) start = Number(S.settings.account) || 0;
    return start + net;
  }

  function contractsForRisk() {
    var mode = S.settings.riskSizing || "contracts";
    var raw = Number(S.settings.riskValue);
    if (mode === "contracts") {
      var typed = Math.round(raw);
      return typed >= 1 ? typed : 1;
    }
    var stopPts = S.settings.stopDist;
    var pv = S.settings.pointValue || 0;
    var per = stopPts > 0 && pv > 0 ? stopPts * pv : 0;
    var dollars = mode === "pct" ? riskBalance() * (raw > 0 ? raw : 0) / 100 : (raw > 0 ? raw : 0);
    if (!(per > 0) || !(dollars > 0)) return 0;
    return Math.floor(dollars / per + 1e-9);
  }

  function syncDistancesFromInputs() {
    var stopRaw = blankNum($("stop-dist") && $("stop-dist").value);
    S.settings.stopDist = pointsFromInput(stopRaw, S.settings.stopUnit || "pts");
    var targetRaw = blankNum($("target-dist") && $("target-dist").value);
    if ((S.settings.targetUnit || "pts") === "rr") {
      S.settings.targetDist = S.settings.stopDist != null && targetRaw != null ? S.settings.stopDist * targetRaw : null;
    } else S.settings.targetDist = pointsFromInput(targetRaw, S.settings.targetUnit || "pts");
  }

  function readSettings() {
    if ($("instrument")) S.settings.instrument = $("instrument").value || "MNQ";
    if ($("point-value")) S.settings.pointValue = Math.max(0.0001, num($("point-value").value, S.settings.pointValue));
    if ($("commission")) S.settings.commission = Math.max(0, num($("commission").value, 0));
    S.settings.riskMode = "points";
    syncDistancesFromInputs();
    if ($("contracts")) {
      var rawQty = $("contracts").value;
      if (!(document.activeElement === $("contracts") && rawQty === "")) {
        var typedQty = Math.round(Number(rawQty));
        if (typedQty >= 1) {
          S.settings.riskSizing = "contracts";
          S.settings.riskValue = typedQty;
        }
      }
    }
    if ($("risk-amount") && document.activeElement === $("risk-amount")) {
      var live = blankNum($("risk-amount").value);
      if (live != null) S.settings.riskValue = live;
    } else if ($("risk-amount")) {
      var shown = blankNum($("risk-amount").value);
      if (shown != null) S.settings.riskValue = shown;
    }
    S.settings.contracts = contractsForRisk();
    var bracketPick = $("order-bracket") || $("bracket-enabled");
    if (bracketPick) S.settings.bracketOn = bracketPick.value !== "off";
    readProp();
    var name = $("session-name").value.trim();
    if (name) S.sessionName = name.slice(0, 80);
    renderSessionTitle();
    if (S.engine) {
      S.engine.pointValue = S.settings.pointValue;
      S.engine.commission = S.settings.commission;
    }
  }

  function setField(id, value) {
    var el = $(id);
    if (!el || document.activeElement === el) return;
    if (el.value !== String(value)) el.value = value;
  }

  function writeSettings() {
    var s = S.settings;
    setField("instrument", s.instrument);
    setField("point-value", s.pointValue);
    setField("commission", s.commission);
    if (document.activeElement !== $("stop-dist")) setField("stop-dist", inputFromPoints(s.stopDist, s.stopUnit || "pts"));
    if (document.activeElement !== $("target-dist")) {
      if ((s.targetUnit || "pts") === "rr") {
        var rr = s.stopDist > 0 && s.targetDist != null ? s.targetDist / s.stopDist : "";
        setField("target-dist", rr === "" ? "" : trimNum(rr));
      } else setField("target-dist", inputFromPoints(s.targetDist, s.targetUnit || "pts"));
    }
    if ($("risk-amount") && document.activeElement !== $("risk-amount")) {
      var riskShown = s.riskSizing === "contracts" ? (s.contracts || s.riskValue || 1) : s.riskValue;
      setField("risk-amount", riskShown == null ? "" : riskShown);
    }
    if ($("contracts") && document.activeElement !== $("contracts")) setField("contracts", s.contracts || 1);
    setField("session-name", S.sessionName);
    renderSessionTitle();
    writeProp();
    var speed = $("speed");
    if (speed && document.activeElement !== speed) speed.value = String(S.speed || 2);
    syncSpeedLabel();
    var bracketVal = s.bracketOn === false ? "off" : "on";
    setField("order-bracket", bracketVal);
    setField("bracket-enabled", bracketVal);
    if ($("tf") && document.activeElement !== $("tf")) $("tf").value = S.tf || "1m";
    if (chartUi) chartUi.refreshTf();
    refreshStepTf();
    paintOrderUnits();
  }

  function paintOrderUnits() {
    var sizing = S.settings.riskSizing || "contracts";
    document.querySelectorAll("[data-risk]").forEach(function (btn) {
      var on = btn.getAttribute("data-risk") === sizing;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    document.querySelectorAll("[data-stop-unit]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-stop-unit") === (S.settings.stopUnit || "pts") ? "true" : "false");
    });
    document.querySelectorAll("[data-target-unit]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-target-unit") === (S.settings.targetUnit || "pts") ? "true" : "false");
    });
    var amount = $("risk-amount");
    if (amount && document.activeElement !== amount) {
      if (sizing === "contracts") { amount.step = "1"; amount.min = "1"; amount.setAttribute("aria-label", "Contracts"); }
      else if (sizing === "pct") { amount.step = "0.1"; amount.min = "0"; amount.setAttribute("aria-label", "Risk percent"); }
      else { amount.step = "1"; amount.min = "0"; amount.setAttribute("aria-label", "Risk in dollars"); }
    }
    var side = S.settings.orderSide === "short" ? "short" : "long";
    if ($("side-sell")) $("side-sell").setAttribute("aria-pressed", side === "short" ? "true" : "false");
    if ($("side-buy")) $("side-buy").setAttribute("aria-pressed", side === "long" ? "true" : "false");
    document.querySelectorAll("[data-otype]").forEach(function (btn) {
      btn.setAttribute("aria-selected", btn.getAttribute("data-otype") === orderTab ? "true" : "false");
    });
    var orderKind = ($("order-type") && $("order-type").value) || "market";
    if ($("order-price-row")) $("order-price-row").hidden = orderKind === "market";
    var apart = bracketDockedApart();
    var bracketHere = !apart && orderTab === "bracket";
    var orderPane = $("ticket-pane-order");
    var bracketPane = $("ticket-pane-bracket");
    if (orderPane) orderPane.hidden = bracketHere;
    if (!apart && bracketPane) bracketPane.hidden = !bracketHere;
    var foot = document.querySelector("#ticket .bt-ticket-foot");
    if (foot) foot.hidden = bracketHere;
    var config = $("bracket-config");
    if (config) config.hidden = false;
    document.querySelectorAll("[data-qty]").forEach(function (btn) {
      var key = btn.getAttribute("data-qty");
      btn.classList.toggle("is-on", key === String(S.settings.contracts || 1));
    });
    var dollars = (S.settings.stopUnit === "usd" && S.settings.targetUnit === "usd");
    if ($("mode-points")) $("mode-points").setAttribute("aria-pressed", dollars ? "false" : "true");
    if ($("mode-dollars")) $("mode-dollars").setAttribute("aria-pressed", dollars ? "true" : "false");
    if ($("mode-points") && $("stop-label")) $("stop-label").textContent = dollars ? "Stop (dollars)" : "Stop (points)";
    if ($("mode-points") && $("target-label")) $("target-label").textContent = dollars ? "Target (dollars)" : "Target (points)";
  }

  function resetEngine() {
    S.engine = engine.createState({
      pointValue: S.settings.pointValue,
      commission: S.settings.commission
    });
    S.books = {};
    (S.accounts || []).forEach(function (acct) {
      S.books[acct.n] = { position: null, pending: null };
      acct.position = null;
      acct.pending = null;
      acct.pnl = 0;
      acct.trades = 0;
      if (acct.firm && acct.firm !== "none") {
        acct.status = "Active";
        acct.endedAt = null;
      }
    });
  }

  function ensureChart() {
    if (chartUi) chartUi.ensureChart();
  }

  function chartRows(candles) {
    var out = [];
    var last = -1;
    for (var i = 0; i < candles.length; i++) {
      var c = candles[i];
      var t = time.chartTime(c.t);
      if (t <= last) t = last + 60;
      last = t;
      out.push({ time: t, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v, from: c.from, to: c.to });
    }
    return out;
  }

  var chartRowCache = null;
  function cachedChartRows(candles, plan) {
    var last = candles && candles.length ? candles[candles.length - 1] : null;
    var tail = last ? last.t + ":" + last.o + ":" + last.h + ":" + last.l + ":" + last.c : "";
    var key = (plan ? plan.from : 0) + "|" + (plan ? plan.to : 0) + "|" + activeTfMs() + "|" +
      (S.bars ? S.bars.length : 0) + "|" + (candles ? candles.length : 0) + "|" + tail + "|" +
      ((S.meta && S.meta.id) || "");
    if (chartRowCache && chartRowCache.key === key) return chartRowCache.rows;
    var rows = chartRows(candles);
    chartRowCache = { key: key, rows: rows };
    return rows;
  }

  var glideGen = 0;

  function activeTfMs() {
    return engine.timeframeMs(($("tf") && $("tf").value) || S.tf || "1m");
  }

  function planChartWindow(opts) {
    var options = opts || {};
    var tfMs = activeTfMs();
    var barMs = S.meta && S.meta.barMs > 0 ? S.meta.barMs : 0;
    var bpc = chartWindow ? chartWindow.barsPerCandle(tfMs, barMs) : 1;
    if (!chartWindow) {
      var end = S.bars.length ? Math.max(0, Math.min(S.cursor, S.bars.length - 1)) : -1;
      return { from: 0, to: end, warmupFrom: 0, mode: "rebuild", barsPerCandle: bpc, cursor: end };
    }
    return chartWindow.planWindow({
      barCount: S.bars.length,
      cursor: S.bars.length ? S.cursor : -1,
      barsPerCandle: bpc,
      prev: options.jump ? null : S.barWindow,
      jump: !!options.jump,
      edge: !!options.edge,
      visibleFrom: options.visibleFrom,
      visibleTo: options.visibleTo,
      seriesLength: S.painted ? S.painted.length : 0,
      follow: !!options.follow,
      focusIndex: options.focusIndex
    });
  }

  function rememberCandles(plan, tfMs, candles) {
    S.candleCache = {
      tfMs: tfMs,
      bars: S.bars,
      warmupFrom: plan.warmupFrom,
      from: plan.from,
      to: plan.to,
      cursor: plan.to,
      candles: candles
    };
    return candles;
  }

  function loadWindowCandles(plan) {
    var tfMs = activeTfMs();
    if (!S.bars.length || plan.to < 0) return rememberCandles(plan, tfMs, []);
    var cache = S.candleCache;
    var same = cache && cache.tfMs === tfMs && cache.bars === S.bars && cache.candles &&
      cache.warmupFrom === plan.warmupFrom && cache.from === plan.from;
    if (same) {
      if (plan.to > cache.cursor) engine.extendAggregate(S.bars, cache.candles, plan.to, tfMs);
      else if (plan.to < cache.cursor) engine.trimAggregate(S.bars, cache.candles, plan.to, tfMs);
      cache.cursor = plan.to;
      cache.to = plan.to;
      return cache.candles;
    }
    var span = plan.to - plan.warmupFrom + 1;
    var heavy = span > 50000 && (plan.mode === "rebuild" || plan.mode === "slide");
    if (heavy && dataJobs && dataJobs.resample) {
      var gen = (S.resampleGen || 0) + 1;
      S.resampleGen = gen;
      dataJobs.resample(S.bars, plan.warmupFrom, plan.to, tfMs).then(function (candles) {
        var live = S.barWindow;
        if (gen !== S.resampleGen || !candles || !live) return;
        if (live.from !== plan.from || live.to !== plan.to || live.warmupFrom !== plan.warmupFrom) return;
        if (activeTfMs() !== tfMs) return;
        rememberCandles(plan, tfMs, candles);
        paint(false, { keepRange: true, resampled: true });
      }).catch(function () {
        if (gen !== S.resampleGen) return;
        rememberCandles(plan, tfMs, engine.aggregate(S.bars, plan.warmupFrom, plan.to, tfMs));
        paint(false, { keepRange: true, resampled: true });
      });
      return null;
    }
    return rememberCandles(plan, tfMs, engine.aggregate(S.bars, Math.max(0, plan.warmupFrom), plan.to, tfMs));
  }

  function aggregatedCandles() {
    var plan = S.barWindow || planChartWindow(null);
    var candles = loadWindowCandles(plan);
    return candles || [];
  }

  function stepInterval() {
    var speed = Math.max(1, Number($("speed") && $("speed").value) || S.speed || 1);
    return Math.max(40, Math.round(420 / speed));
  }

  function glideRange(target, duration) {
    if (!S.chart) return;
    var start = null;
    try { start = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { start = null; }
    if (!start) {
      try { S.chart.timeScale().setVisibleLogicalRange(target); } catch (err2) { /* ignore */ }
      return;
    }
    var delta = Math.abs(target.to - start.to);
    if (delta < 0.02) return;
    if (delta > 2.5) {
      glideGen += 1;
      try { S.chart.timeScale().setVisibleLogicalRange(target); } catch (err3) { /* ignore */ }
      return;
    }
    var gen = ++glideGen;
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    var ms = duration > 0 ? duration : 180;
    function tick(now) {
      if (gen !== glideGen) return;
      var p = Math.min(1, (now - t0) / ms);
      var e = 1 - Math.pow(1 - p, 3);
      try {
        S.chart.timeScale().setVisibleLogicalRange({
          from: start.from + (target.from - start.from) * e,
          to: start.to + (target.to - start.to) * e
        });
      } catch (err4) { /* chart gone */ }
      if (p < 1) S.rangeRaf = requestAnimationFrame(tick);
      else S.rangeRaf = 0;
    }
    if (S.rangeRaf) cancelAnimationFrame(S.rangeRaf);
    S.rangeRaf = requestAnimationFrame(tick);
  }

  function paint(reset, opts) {
    if (!S.candle) return;
    var options = opts || {};
    if (reset) options.jump = true;
    if (reset && chartUi && chartUi.clearUserView) chartUi.clearUserView();
    var step = !!options.step;
    var keepRange = !!options.keepRange;
    var plan = planChartWindow(options);
    if (options.edge && plan.mode === "hold") return;
    S.barWindow = plan;
    S.painting = true;
    var range = null;
    try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
    var heldView = !!(chartUi && chartUi.userHoldsView && chartUi.userHoldsView());
    var follow = !heldView && (!range || !S.painted.length || range.to >= S.painted.length - 3);
    var all = loadWindowCandles(plan);
    if (!all) {
      S.painting = false;
      return;
    }
    var offset = chartWindow ? chartWindow.plottedOffset(all, plan.from) : 0;
    var candles = offset > 0 ? all.slice(offset) : all;
    var rows = cachedChartRows(candles, plan);
    var prevFirst = S.painted.length ? S.painted[0].time : null;
    var prevLen = S.painted.length;
    var prevTime = prevLen ? S.painted[0].time : null;
    var prevLast = prevLen ? S.painted[prevLen - 1].time : null;
    var sameWindow = prevLen && rows.length && rows[0].time === prevTime &&
      (rows.length === prevLen || rows.length === prevLen + 1);
    var appended = !!(prevLast != null && rows.length && rows[rows.length - 1].time > prevLast);
    if (appended && rows.length > 1) {
      var kept = false;
      for (var ri = rows.length - 1; ri >= 0 && ri >= rows.length - 3; ri--) {
        if (rows[ri].time === prevLast) kept = true;
      }
      appended = kept;
    }
    var stable = plan.mode === "extend" || plan.mode === "hold";
    var canUpdate = !reset && !keepRange && !options.edge && stable && (sameWindow || appended);
    if (chartUi && chartUi.beginSeriesUpdate) chartUi.beginSeriesUpdate();
    try {
    if (chartUi && chartUi.paintPrice) chartUi.paintPrice(rows, canUpdate);
    else if (S.candle) {
      if (canUpdate) {
        var last = rows[rows.length - 1];
        try {
          S.candle.update({ time: last.time, open: last.open, high: last.high, low: last.low, close: last.close });
        } catch (err2) { canUpdate = false; }
      }
      if (!canUpdate) {
        try {
          S.candle.setData(rows.map(function (row) {
            return { time: row.time, open: row.open, high: row.high, low: row.low, close: row.close };
          }));
        } catch (err3) { /* keep playback running if a shrink rejects one frame */ }
      }
    }
    S.painted = rows;
    refreshTradeMarks();
    if (chartUi) chartUi.paintStudies(all, candles, rows, canUpdate, {
      skipVolume: !!options.skipVolume
    });
    if (chartUi && chartUi.paintPine) chartUi.paintPine(all, candles, rows, canUpdate);
    syncLines();
    if (chartUi && chartUi.paintSecondary && workspaceLayout && workspaceLayout.charts && workspaceLayout.charts.open) {
      chartUi.paintSecondary(S.bars, S.cursor);
    }
    } finally {
      if (chartUi && chartUi.endSeriesUpdate) chartUi.endSeriesUpdate();
    }
    var originStable = !!(prevLen && rows.length && prevFirst != null && rows[0].time === prevFirst);
    var replayTarget = null;
    if (step && range && originStable && !options.edge && chartUi && chartUi.replayViewport) {
      var prevLatestIndex = prevLen - 1;
      var newLatestIndex = rows.length - 1;
      if (newLatestIndex > prevLatestIndex) replayTarget = chartUi.replayViewport(range, prevLatestIndex, newLatestIndex);
      else if (newLatestIndex < prevLatestIndex) replayTarget = { from: range.from, to: range.to };
    }
    if (options.focusIndex != null && isFinite(Number(options.focusIndex))) {
      /* focusTrade sets the range after this paint and does not move the cursor. */
    } else if (options.edge && keepRange && range) {
      var added = 0;
      if (prevFirst != null) {
        for (var ai = 0; ai < rows.length; ai++) {
          if (rows[ai].time >= prevFirst) break;
          added++;
        }
      }
      glideGen += 1;
      try {
        S.chart.timeScale().setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
      } catch (errEdge) { /* ignore */ }
    } else if (replayTarget) {
      glideGen += 1;
      if (S.rangeRaf) {
        cancelAnimationFrame(S.rangeRaf);
        S.rangeRaf = 0;
      }
      var sameReplay = range && Math.abs(replayTarget.from - range.from) < 0.001 && Math.abs(replayTarget.to - range.to) < 0.001;
      if (!sameReplay) {
        if (chartUi && chartUi.restoreRange) chartUi.restoreRange(replayTarget);
        else {
          try { S.chart.timeScale().setVisibleLogicalRange(replayTarget); } catch (errReplay) { /* ignore */ }
        }
      }
    } else if ((keepRange || heldView) && range) {
      glideGen += 1;
      if (S.rangeRaf) {
        cancelAnimationFrame(S.rangeRaf);
        S.rangeRaf = 0;
      }
      if (chartUi && chartUi.restoreRange) chartUi.restoreRange(range);
      else {
        try { S.chart.timeScale().setVisibleLogicalRange(range); } catch (err4) { /* ignore */ }
      }
    } else if (reset || !range) {
      glideGen += 1;
      S.chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, rows.length - 90),
        to: rows.length + 5
      });
    } else if (follow && rows.length) {
      var width = Math.max(20, range.to - range.from);
      var target = {
        from: rows.length - width + 5,
        to: rows.length + 5
      };
      if (step && (S.playing || S.reversing)) {
        glideGen += 1;
        if (S.rangeRaf) {
          cancelAnimationFrame(S.rangeRaf);
          S.rangeRaf = 0;
        }
        var playShift = Math.abs(target.from - range.from) >= 0.001 || Math.abs(target.to - range.to) >= 0.001;
        if (playShift && rows.length !== prevLen) {
          if (chartUi && chartUi.restoreRange) chartUi.restoreRange(target);
          else {
            try { S.chart.timeScale().setVisibleLogicalRange(target); } catch (errPlay) { /* ignore */ }
          }
        }
      } else if (step) {
        if (chartUi && chartUi.restoreRange) chartUi.restoreRange(range);
        glideRange(target, 180);
      } else {
        glideGen += 1;
        S.chart.timeScale().setVisibleLogicalRange(target);
      }
    }
    if (chartUi) chartUi.afterPaint(step);
    renderClock();
    S.painting = false;
  }

  function syncLines() {
    if (chartUi) chartUi.syncLines();
  }

  function writeDist() {
    var pos = S.engine && S.engine.position;
    if (!pos) return;
    var stopPts = pos.stop == null ? null : Math.abs(pos.entry - pos.stop);
    var targetPts = pos.target == null ? null : Math.abs(pos.target - pos.entry);
    S.settings.stopDist = stopPts;
    S.settings.targetDist = targetPts;
    if (document.activeElement !== $("stop-dist")) setField("stop-dist", inputFromPoints(stopPts, S.settings.stopUnit || "pts"));
    if (document.activeElement !== $("target-dist")) {
      if ((S.settings.targetUnit || "pts") === "rr") {
        var rr = stopPts > 0 && targetPts != null ? targetPts / stopPts : "";
        setField("target-dist", rr === "" ? "" : trimNum(rr));
      } else setField("target-dist", inputFromPoints(targetPts, S.settings.targetUnit || "pts"));
    }
    readSettings();
  }

  function applyBracket() {
    var pos = S.engine && S.engine.position;
    if (!pos) return;
    var prices = engine.bracketPrices(pos.side, pos.entry, {
      contracts: pos.contracts,
      riskMode: S.settings.riskMode,
      stopDist: S.settings.stopDist,
      targetDist: S.settings.targetDist
    }, pos.pointValue);
    engine.setStop(S.engine, prices.stop);
    engine.setTarget(S.engine, prices.target);
    syncLines();
  }

  function readdBracket() {
    if (!S.engine || !S.engine.position) return;
    readSettings();
    applyBracket();
    renderPositions();
    renderTicket();
    scheduleSave();
    setStatus("Bracket restored from the current stop and target.");
    noteUndo();
  }

  function setBracketPrice(kind, price) {
    var pos = S.engine && S.engine.position;
    if (!pos || price == null || !isFinite(price)) return;
    if (kind === "stop") engine.setStop(S.engine, price);
    else engine.setTarget(S.engine, price);
    syncLines();
    renderPositions();
    renderTicket();
    scheduleSave();
    noteUndo();
  }

  function renderClock() {
    var el = $("clock");
    var label = $("clock-text");
    if (!el) return;
    if (!S.bars.length) {
      if (label) label.textContent = "—";
      else el.textContent = "—";
      syncClockButton("—");
      syncStepPill();
      return;
    }
    var bar = S.bars[Math.min(S.cursor, S.bars.length - 1)];
    var text = zoneStamp(bar.t);
    if (label) label.textContent = text;
    else el.textContent = text;
    syncClockButton(text);
    syncStepPill();
  }

  function refreshStepTf() {
    var sel = $("step-tf");
    if (!sel || !engine.TIMEFRAMES) return;
    var base = S.meta && S.meta.barMs > 0 ? S.meta.barMs : 0;
    var allowed = engine.TIMEFRAMES.filter(function (tf) {
      return engine.stepFitsBase(tf.id, base);
    });
    if (!allowed.length) allowed = engine.TIMEFRAMES.slice();
    var current = S.stepTf || "1m";
    var ok = false;
    for (var i = 0; i < allowed.length; i++) if (allowed[i].id === current) ok = true;
    if (!ok) {
      current = allowed[0].id;
      S.stepTf = current;
    }
    var signature = allowed.map(function (tf) { return tf.id; }).join(",");
    if (sel.getAttribute("data-steps") !== signature) {
      sel.innerHTML = allowed.map(function (tf) {
        return "<option value=\"" + tf.id + "\">" + tf.label + "</option>";
      }).join("");
      sel.setAttribute("data-steps", signature);
    }
    if (document.activeElement !== sel && sel.value !== current) sel.value = current;
  }

  function replayStepMs() {
    return engine.timeframeMs(S.stepTf || ($("step-tf") && $("step-tf").value) || "1m");
  }

  function syncStepPill() {
    refreshStepTf();
  }

  function syncSpeedLabel() {
    var speed = $("speed");
    var read = $("speed-readout");
    var label = (speed && speed.value ? speed.value : "1") + "x";
    if (read && speed) read.textContent = label;
    if ($("bt-m-speed")) $("bt-m-speed").textContent = label;
  }

  function syncPlayButton() {
    var btn = $("play");
    var on = !!(S.playing || S.reversing);
    if (btn) {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", on ? "Pause" : "Play");
      btn.title = on ? "Pause" : "Play";
      if (S.reversing) btn.disabled = false;
    }
    var rev = $("reverse-play");
    if (rev) {
      rev.setAttribute("aria-pressed", S.reversing ? "true" : "false");
      var atStart = !S.bars.length || S.cursor <= 0;
      rev.disabled = atStart;
      rev.title = atStart ? "Already at the first bar" : "Reverse play";
    }
  }

  function updateBadge() {
    var el = $("data-badge");
    if (!S.meta) {
      el.textContent = "No data yet";
      el.classList.remove("is-demo");
      if (chartUi) chartUi.refreshMeta();
      return;
    }
    if (S.waitingSession && !S.bars.length) {
      el.classList.remove("is-demo");
      var waitingName = (S.waitingSession.summary && S.waitingSession.summary.datasetName) || S.meta.name || S.meta.symbol || "Saved replay";
      el.textContent = waitingName + " · not on this device";
      if (chartUi) chartUi.refreshMeta();
      return;
    }
    if (S.meta.demo) {
      el.textContent = "Demo data: BTC";
      el.classList.add("is-demo");
      if (chartUi) chartUi.refreshMeta();
      return;
    }
    el.classList.remove("is-demo");
    var bits = [];
    if (S.meta.symbol) bits.push(S.meta.symbol);
    bits.push(sourceLabel(S.meta.source));
    bits.push(S.bars.length.toLocaleString() + " bars");
    el.textContent = bits.join(" · ");
    if (chartUi) chartUi.refreshMeta();
  }

  function contractSymbol() {
    var inst = instrumentById(S.settings.instrument);
    if (inst && inst.id !== "custom") return inst.label;
    var sym = (S.meta && S.meta.symbol) || "";
    return sym || (inst && inst.label) || "contracts";
  }

  function bracketSide() {
    var pos = S.engine && S.engine.position;
    if (pos) return pos.side === "short" ? "short" : "long";
    return S.settings.orderSide === "short" ? "short" : "long";
  }

  function referenceEntry() {
    var pos = S.engine && S.engine.position;
    if (pos && pos.entry != null) return pos.entry;
    var bar = S.bars.length ? S.bars[Math.min(S.cursor, S.bars.length - 1)] : null;
    return bar ? bar.c : null;
  }

  function signedMoneyText(value, plus) {
    var text = engine.money(Math.abs(value));
    if (value < 0) return "-" + text;
    return plus ? "+" + text : text;
  }

  function renderTicket() {
    paintOrderUnits();
    var pos = S.engine && S.engine.position;
    var atEnd = !S.bars.length || S.cursor >= endLimitIndex();
    var locked = !!accountOrderBlock();
    var flatBlocked = !pos && (atEnd || locked || !S.bars.length);
    var qty = Math.max(0, Math.round(Number(S.settings.contracts) || 0));
    var noSize = !(qty >= 1);
    if ($("btn-buy")) $("btn-buy").disabled = flatBlocked || noSize;
    if ($("btn-sell")) $("btn-sell").disabled = flatBlocked || noSize;
    if ($("join-bid")) $("join-bid").disabled = flatBlocked || noSize;
    if ($("join-ask")) $("join-ask").disabled = flatBlocked || noSize;
    var orderWord = (($("order-type") && $("order-type").value) || "market").toUpperCase();
    if ($("btn-buy")) $("btn-buy").textContent = "BUY +" + Math.max(qty, 0) + " @ " + orderWord;
    if ($("btn-sell")) $("btn-sell").textContent = "SELL -" + Math.max(qty, 0) + " @ " + orderWord;
    if (document.body.classList.contains("bt-mobile-replay")) {
      if ($("btn-buy")) $("btn-buy").textContent = "BUY +" + Math.max(qty, 0);
      if ($("btn-sell")) $("btn-sell").textContent = "SELL -" + Math.max(qty, 0);
    }
    if ($("breakeven")) $("breakeven").disabled = !pos;
    if ($("readd-bracket")) $("readd-bracket").disabled = !pos;
    if ($("flatten")) $("flatten").disabled = !pos;
    if ($("instrument")) $("instrument").disabled = !!pos;
    var open = $("open-line");
    var badge = $("pos-badge");
    if (open) {
      if (!pos) {
        var warn = locked
          ? "This account is blown. Order entry is locked."
          : (blockedByEnd()
          ? "Session complete. The replay reached the end date."
          : (atEnd ? "End of the data. Pick an earlier start to replay again." : ""));
        open.textContent = warn || "No Active Position";
        open.className = warn ? "bt-open is-warn" : "bt-open is-flat";
        if (badge) badge.hidden = true;
      } else {
        var mark = S.bars[S.cursor] ? engine.unrealized(S.engine, S.bars[S.cursor]) : 0;
        var signed = (mark > 0 ? "+" : "") + engine.money(mark);
        var text = (pos.side === "long" ? "LONG +" : "SHORT -") + pos.contracts + " @ " + px(pos.entry) + " · " + signed;
        if (document.body.classList.contains("bt-mobile-replay")) {
          text = (pos.side === "long" ? "LONG +" : "SHORT -") + pos.contracts + " (" + signed + ")";
        }
        open.textContent = text;
        open.className = "bt-open is-pill " + (mark > 0 ? "good" : mark < 0 ? "bad" : "");
        if (badge) {
          badge.hidden = false;
          badge.textContent = text;
          badge.className = "bt-pos " + (mark > 0 ? "good" : mark < 0 ? "bad" : "");
        }
      }
    }
    var stopPts = S.settings.stopDist;
    var targetPts = S.settings.targetDist;
    var pv = S.settings.pointValue || 0;
    var riskUsd = stopPts != null && qty > 0 ? stopPts * pv * qty : 0;
    var rewardUsd = targetPts != null && qty > 0 ? targetPts * pv * qty : 0;
    var dollars = $("risk-dollars");
    var count = $("risk-contracts");
    if (dollars) dollars.textContent = engine.money(riskUsd) + " at risk";
    if (count) count.textContent = qty + (qty === 1 ? " contract" : " contracts");
    var entry = referenceEntry();
    var side = bracketSide();
    var stopPx = entry == null || stopPts == null ? null : (side === "long" ? entry - stopPts : entry + stopPts);
    var targetPx = entry == null || targetPts == null ? null : (side === "long" ? entry + targetPts : entry - targetPts);
    if ($("stop-price")) $("stop-price").textContent = stopPx == null ? "Stop —" : "Stop " + px(stopPx);
    if ($("target-price")) $("target-price").textContent = targetPx == null ? "Target —" : "Target " + px(targetPx);
    var ratio = stopPts > 0 && targetPts != null ? targetPts / stopPts : 0;
    var lossEl = $("rr-loss");
    var winEl = $("rr-win");
    if (lossEl && winEl) {
      var parts = ratio > 0 ? 1 + ratio : 1;
      var lossPct = Math.max(12, Math.min(88, (1 / parts) * 100));
      lossEl.style.width = lossPct + "%";
      winEl.style.width = (100 - lossPct) + "%";
    }
    if ($("rr-text")) {
      var rrLabel = ratio > 0 ? "1:" + trimNum(ratio) : "1:0";
      $("rr-text").textContent = rrLabel +
        " · " + signedMoneyText(-riskUsd, false) + " · " + trimNum(stopPts || 0) + " pts" +
        " · " + signedMoneyText(rewardUsd, true) + " · " + trimNum(targetPts || 0) + " pts";
    }
    var cap = engine.contractLimit(S.prop, S.settings.instrument, qty);
    var blocked = flatBlocked || noSize || (!cap.ok && !pos);
    var go = $("btn-go");
    var selling = S.settings.orderSide === "short";
    if (go) {
      go.disabled = blocked;
      go.classList.toggle("is-sell", selling);
      go.textContent = (selling ? "Sell " : "Buy ") + qty + " " + contractSymbol();
    }
    var hint = "";
    if (!cap.ok && !pos) hint = cap.message;
    else if (noSize && !pos) hint = "That risk is below one contract.";
    else if ($("order-type") && $("order-type").value !== "market") hint = "Limit and stop fill at the next bar's open.";
    if ($("risk-hint")) {
      $("risk-hint").textContent = hint;
      $("risk-hint").hidden = !hint;
    }
    syncPlayButton();
    if ($("play")) $("play").disabled = atEnd && !S.reversing && !S.playing;
    var back = $("step-back");
    if (back) {
      var atStart = !S.bars.length || S.cursor <= 0;
      back.disabled = atStart;
      back.title = atStart ? "Already at the first bar" : "Step back";
    }
    var pick = $("select-bar");
    if (pick) pick.disabled = !S.bars.length;
    if (!S.bars.length && S.barPick) {
      S.barPick = false;
      syncBarPick();
    }
    syncNavNotice();
    var rev = $("btn-reverse");
    var flatAll = $("btn-flatten-all");
    var cancel = $("btn-cancel");
    if (rev) rev.disabled = !pos;
    if (flatAll) flatAll.disabled = !pos && !(S.engine && S.engine.pending);
    if (cancel) cancel.disabled = !(S.engine && S.engine.pending);
    var cancelOrders = $("btn-cancel-orders");
    if (cancelOrders) cancelOrders.disabled = !(S.engine && S.engine.pending);
    renderQuotes();
    renderContractInfo();
    syncMobileChrome();
  }

  function renderQuotes() {
    var bar = S.bars.length ? S.bars[Math.min(S.cursor, S.bars.length - 1)] : null;
    var last = bar ? bar.c : null;
    var tick = tickSize();
    if (!(tick > 0)) tick = last != null && Math.abs(last) >= 100 ? 0.25 : 0.01;
    var bid = last;
    var ask = last == null ? null : last + tick;
    if ($("quote-bid")) $("quote-bid").textContent = bid == null ? "—" : px(bid);
    if ($("quote-ask")) $("quote-ask").textContent = ask == null ? "—" : px(ask);
    if ($("quote-last")) $("quote-last").textContent = last == null ? "—" : px(last);
    if ($("quote-spread")) $("quote-spread").textContent = last == null ? "—" : trimNum(tick);
    if ($("bt-m-px") && document.body.classList.contains("bt-mobile-replay")) {
      $("bt-m-px").textContent = last == null ? "—" : px(last);
    }
  }

  function renderContractInfo() {
    var info = $("contract-info");
    if (!info) return;
    var inst = instrumentById($("instrument") ? $("instrument").value : S.settings.instrument);
    var symbol = (S.meta && S.meta.symbol) || (inst && inst.label) || "—";
    info.textContent = symbol + " · " + engine.money(S.settings.pointValue) + " / point";
  }

  function formatEtSec(utc) {
    if (utc == null) return "—";
    if (time.formatActiveSec) return time.formatActiveSec(utc);
    if (!time.utcToEtParts) return "—";
    var p = time.utcToEtParts(Number(utc));
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return p.year + "-" + pad(p.month) + "-" + pad(p.day) + " " + pad(p.hour) + ":" + pad(p.minute) + ":" + pad(p.second || 0);
  }

  function formatDuration(start, end) {
    var ms = Number(end) - Number(start);
    if (!isFinite(ms) || ms < 0) return "—";
    var total = Math.round(ms / 1000);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return pad(h) + ":" + pad(m) + ":" + pad(s);
  }

  function renderTrades() {
    var trades = visibleTrades();
    var empty = inTool("trades", "trades-empty");
    var table = inTool("trades", "trades-table");
    if (empty) empty.hidden = trades.length > 0;
    if ($("export")) $("export").disabled = !trades.length;
    if ($("to-journal")) $("to-journal").disabled = !((S.engine && S.engine.trades) || []).length;
    var symbol = (S.meta && S.meta.symbol) || S.settings.instrument || "—";
    var html = "<table class=\"bt-trades\"><thead><tr><th>ID</th><th>Contract</th><th>Size</th><th>Entry Time</th><th>Exit Time</th><th>Duration</th><th>Entry Price</th><th>Exit Price</th><th>P&L</th><th>Direction</th><th></th></tr></thead><tbody>";
    for (var i = trades.length - 1; i >= 0; i--) {
      var t = trades[i];
      var cls = t.pnl > 0 ? "good" : t.pnl < 0 ? "bad" : "";
      var dir = t.side === "short" ? "Short" : "Long";
      html += "<tr data-focus-trade=\"" + esc(t.id || "") + "\"><td class=\"bt-id\" title=\"" + esc(t.id || "") + "\">" + esc(t.id || "—") + "</td><td>" + esc(symbol) + "</td><td>" +
        esc(t.contracts) + "</td><td>" + esc(formatEtSec(t.entryTime)) + "</td><td>" + esc(formatEtSec(t.exitTime)) + "</td><td>" +
        esc(formatDuration(t.entryTime, t.exitTime)) + "</td><td>" + esc(px(t.entry)) + "</td><td>" + esc(px(t.exit)) +
        "</td><td class=\"" + cls + "\">" + esc(engine.money(t.pnl)) + "</td><td class=\"" + (t.side === "short" ? "bad" : "good") + "\">" + dir +
        "</td><td></td></tr>";
    }
    html += "</tbody></table>";
    if (table) table.innerHTML = html;
    renderClosed();
    syncOpenCount(S.engine && S.engine.position ? 1 : 0);
  }

  function renderClosed() {
    var trades = visibleTrades();
    var empty = $("closed-empty");
    var table = $("closed-positions-table");
    if (empty) empty.hidden = trades.length > 0;
    var symbol = (S.meta && S.meta.symbol) || S.settings.instrument || "—";
    var html = "<table class=\"bt-trades\"><thead><tr><th>ID</th><th>Contract</th><th>Size</th><th>Entry Time</th><th>Exit Time</th><th>Duration</th><th>Entry Price</th><th>Exit Price</th><th>P&L</th><th>Direction</th><th></th></tr></thead><tbody>";
    if (!trades.length) html += "<tr><td colspan=\"11\">No closed positions</td></tr>";
    for (var i = trades.length - 1; i >= 0; i--) {
      var t = trades[i];
      var cls = t.pnl > 0 ? "good" : t.pnl < 0 ? "bad" : "";
      var dir = t.side === "short" ? "Short" : "Long";
      html += "<tr data-focus-trade=\"" + esc(t.id || "") + "\"><td class=\"bt-id\" title=\"" + esc(t.id || "") + "\">" + esc(t.id || "—") + "</td><td>" + esc(symbol) + "</td><td>" +
        esc(t.contracts) + "</td><td>" + esc(formatEtSec(t.entryTime)) + "</td><td>" + esc(formatEtSec(t.exitTime)) + "</td><td>" +
        esc(formatDuration(t.entryTime, t.exitTime)) + "</td><td>" + esc(px(t.entry)) + "</td><td>" + esc(px(t.exit)) +
        "</td><td class=\"" + cls + "\">" + esc(engine.money(t.pnl)) + "</td><td class=\"" + (t.side === "short" ? "bad" : "good") + "\">" + dir +
        "</td><td><button type=\"button\" class=\"bt-trash\" data-delete-trade=\"" + esc(t.id || "") + "\" aria-label=\"Delete closed trade\" title=\"Delete closed trade\">🗑</button></td></tr>";
    }
    html += "</tbody></table>";
    if (table) table.innerHTML = html;
  }

  function deleteClosedTrade(id) {
    if (!S.engine || !id) return;
    var trades = S.engine.trades || [];
    var next = [];
    var removed = false;
    for (var i = 0; i < trades.length; i++) {
      if (!removed && trades[i] && String(trades[i].id) === String(id)) {
        removed = true;
        continue;
      }
      next.push(trades[i]);
    }
    if (!removed) return;
    S.engine.trades = next;
    var acct = accountByN(S.selectedAccount);
    if (acct && acct.firm && acct.firm !== "none" && !acct.frozen && !acct.activated) {
      var view = evalAccount(acct);
      if (view.failed) acct.status = "Blown";
      else if (view.passed) acct.status = "Passed";
      else if (acct.status === "Blown" || acct.status === "Passed") {
        acct.status = "Active";
        acct.endedAt = null;
      }
    }
    if (acct) {
      acct.pnl = realizedPnl(acct.n);
      acct.trades = accountTrades(acct.n).length;
    }
    syncSelectedBook();
    renderLive();
    if ($("metrics")) renderStats();
    saveSession();
    setStatus("Deleted that closed trade. Balance and prop stats now use the trades that remain.");
    noteUndo();
  }

  function renderOrders() {
    var host = $("orders-table");
    if (!host) return;
    var pending = S.engine && S.engine.pending;
    var symbol = (S.meta && S.meta.symbol) || S.settings.instrument || "—";
    var html = "<table class=\"bt-trades\"><thead><tr><th>Contract</th><th>Type</th><th>Side</th><th>Size</th><th>Price</th><th>Placed</th></tr></thead><tbody>";
    if (!pending) html += "<tr><td colspan=\"6\">No working orders</td></tr>";
    else {
      var kind = pending.orderType === "stop" ? "Stop" : (pending.orderType === "limit" ? "Limit" : "Market");
      var side = pending.side === "short" ? "Short" : "Long";
      html += "<tr><td>" + esc(symbol) + "</td><td>" + kind + "</td><td class=\"" + (pending.side === "short" ? "bad" : "good") + "\">" + side +
        "</td><td>" + esc(pending.contracts) + "</td><td>" + esc(pending.price == null ? "—" : px(pending.price)) +
        "</td><td>" + esc(formatEtSec(pending.placedTime)) + "</td></tr>";
    }
    html += "</tbody></table>";
    host.innerHTML = html;
  }

  function syncOpenCount(n) {
    var count = Math.max(0, Number(n) || 0);
    var badge = $("openpos-count");
    if (badge) badge.textContent = "(" + count + ")";
    var label = "Open Positions (" + count + ")";
    document.querySelectorAll("[data-tool-tab='openpos'] > span:first-child").forEach(function (span) {
      if (!span.classList.contains("bt-dock-x")) span.textContent = label;
    });
  }

  function syncBookChrome() {
    syncOpenCount(S.engine && S.engine.position ? 1 : 0);
  }

  function showBook(id) {
    if (id !== "orders" && id !== "open" && id !== "closed") return;
    bookView = id;
    syncBookChrome();
    if (id === "orders") renderOrders();
    if (id === "open") renderPositions();
    if (id === "closed") renderTrades();
  }

  function renderPositions() {
    var pos = S.engine && S.engine.position;
    var symbol = (S.meta && S.meta.symbol) || S.settings.instrument || "—";
    var html = "<table class=\"bt-trades\"><thead><tr><th>Contract</th><th>Size</th><th>Entry Time</th><th>Entry Price</th><th>Stop</th><th>Target</th><th>UP&L</th><th>Direction</th><th></th></tr></thead><tbody>";
    if (!pos) {
      html += "<tr><td colspan=\"9\">No Positions</td></tr>";
    } else {
      var bar = S.bars[S.cursor];
      var upl = bar ? engine.unrealized(S.engine, bar) : 0;
      var cls = upl > 0 ? "good" : upl < 0 ? "bad" : "";
      var dir = pos.side === "short" ? "Short" : "Long";
      html += "<tr><td>" + esc(symbol) + "</td><td>" + esc(pos.contracts) + "</td><td>" + esc(formatEtSec(pos.entryTime)) +
        "</td><td>" + esc(px(pos.entry)) + "</td><td>" + esc(px(pos.stop)) + "</td><td>" + esc(px(pos.target)) +
        "</td><td class=\"" + cls + "\" data-upl=\"1\">" + esc(engine.money(upl)) + "</td><td class=\"" + (pos.side === "short" ? "bad" : "good") + "\">" + dir +
        "</td><td class=\"bt-pos-acts\"><button type=\"button\" class=\"btn\" data-pos-act=\"reverse\">Reverse</button> <button type=\"button\" class=\"btn\" data-pos-act=\"close\">Close</button></td></tr>";
    }
    html += "</tbody></table>";
    var openHost = $("open-positions-table");
    if (openHost) openHost.innerHTML = html;
    syncOpenCount(pos ? 1 : 0);
  }

  function equitySvg(points) {
    if (!points || points.length < 2) return "<p class=\"note\">Equity shows up after the first closed trade.</p>";
    var w = 640;
    var h = 180;
    var min = 0;
    var max = 0;
    points.forEach(function (p) {
      if (p.equity < min) min = p.equity;
      if (p.equity > max) max = p.equity;
    });
    if (min === max) { min -= 1; max += 1; }
    var coords = points.map(function (p, i) {
      var x = (i / (points.length - 1)) * (w - 16) + 8;
      var y = 12 + (1 - (p.equity - min) / (max - min)) * (h - 28);
      return { x: x, y: y };
    });
    var d = coords.map(function (p, i) { return (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1); }).join(" ");
    var zeroY = 12 + (1 - (0 - min) / (max - min)) * (h - 28);
    var area = d + " L" + coords[coords.length - 1].x.toFixed(1) + " " + (h - 8) + " L" + coords[0].x.toFixed(1) + " " + (h - 8) + " Z";
    return "<svg viewBox=\"0 0 " + w + " " + h + "\" role=\"img\" aria-label=\"Equity curve\">" +
      "<line x1=\"8\" x2=\"" + (w - 8) + "\" y1=\"" + zeroY.toFixed(1) + "\" y2=\"" + zeroY.toFixed(1) + "\" stroke=\"#e3e7ec\"/>" +
      "<path d=\"" + area + "\" fill=\"rgba(15,92,86,0.12)\"></path>" +
      "<path d=\"" + d + "\" fill=\"none\" stroke=\"#0f5c56\" stroke-width=\"2\"></path></svg>";
  }

  function renderStats() {
    var trades = visibleTrades();
    var open = 0;
    var openTime = null;
    if (S.engine && S.engine.position && S.bars[S.cursor]) {
      open = engine.unrealized(S.engine, S.bars[S.cursor]);
      openTime = S.bars[S.cursor].t;
    }
    var stats = engine.summarize(trades, {
      accountSize: S.settings.account,
      trailingDrawdown: S.settings.trailing,
      dailyLossLimit: S.settings.dailyLoss,
      openPnl: open,
      openTime: openTime,
      startTime: S.bars.length ? S.bars[0].t : null
    });
    function cell(label, value, cls) {
      return "<div class=\"metric" + (cls ? " " + cls : "") + "\"><div class=\"val\">" + esc(value) + "</div><div class=\"lbl\">" + esc(label) + "</div></div>";
    }
    var pf = stats.profitFactor == null ? "—" : (stats.profitFactor === Infinity ? "∞" : stats.profitFactor.toFixed(2));
    var wr = stats.winRate == null ? "—" : (stats.winRate * 100).toFixed(1) + "%";
    $("metrics").innerHTML =
      cell("Net P&L", engine.money(stats.net), stats.net > 0 ? "success" : stats.net < 0 ? "danger" : "") +
      cell("Win rate", wr) +
      cell("Profit factor", pf) +
      cell("Expectancy", stats.expectancy == null ? "—" : engine.money(stats.expectancy)) +
      cell("Avg win", stats.avgWin == null ? "—" : engine.money(stats.avgWin), "success") +
      cell("Avg loss", stats.avgLoss == null ? "—" : engine.money(stats.avgLoss), "danger") +
      cell("Max drawdown", engine.money(stats.maxDrawdown), "danger") +
      cell("Trades", String(stats.count));
    $("equity").innerHTML = equitySvg(stats.equity) +
      "<p class=\"bt-equity-cap\">Closed-trade equity" + (open ? ", plus the open trade at " + esc(engine.money(open)) : "") + ".</p>";
  }

  function renderLive() {
    syncSelectedBook();
    reviewAccounts();
    renderClock();
    updateBadge();
    renderTicket();
    renderTrades();
    renderPositions();
    renderOrders();
    syncBookChrome();
    renderProp(true);
    renderSessionTitle();
    renderAccountSwitcher();
    var resultsPanel = $("panel-results");
    if (resultsPanel && !resultsPanel.hidden) renderStats();
    syncLines();
    refreshTradeMarks();
  }

  function writeStart(utc) {
    var p = time.utcToEtParts(utc);
    var m = p.month < 10 ? "0" + p.month : String(p.month);
    var d = p.day < 10 ? "0" + p.day : String(p.day);
    var h = p.hour < 10 ? "0" + p.hour : String(p.hour);
    var min = p.minute < 10 ? "0" + p.minute : String(p.minute);
    if (document.activeElement !== $("start-date")) $("start-date").value = p.year + "-" + m + "-" + d;
    if (document.activeElement !== $("start-time")) $("start-time").value = h + ":" + min;
  }

  function readStart() {
    var date = $("start-date").value;
    var clock = $("start-time").value || "09:30";
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    var hm = /^(\d{2}):(\d{2})/.exec(clock);
    if (!match) return null;
    return time.etWallToUtcMs(Number(match[1]), Number(match[2]), Number(match[3]), hm ? Number(hm[1]) : 9, hm ? Number(hm[2]) : 30, 0);
  }

  function selectedDateParts() {
    var date = $("start-date").value;
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (match) return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
    if (!S.bars.length) return null;
    var p = time.utcToEtParts(S.bars[S.cursor].t);
    return { year: p.year, month: p.month, day: p.day };
  }

  function openingCursor(bars) {
    if (bars.length < 30) return Math.max(0, bars.length - 1);
    return Math.max(0, bars.length - 400);
  }

  function applyInstrument(dataset) {
    if (dataset.demo) {
      S.settings.instrument = "custom";
      S.settings.pointValue = 1;
      S.settings.stopDist = 80;
      S.settings.targetDist = 160;
      S.vwapMode = "utc";
      S.vwapOn = true;
      return;
    }
    var preset = presetForSymbol(dataset.symbol);
    if (preset) {
      S.settings.instrument = preset;
      S.settings.pointValue = instrumentById(preset).pointValue;
      S.settings.stopDist = 10;
      S.settings.targetDist = 20;
    }
    S.vwapMode = "globex";
    S.vwapOn = true;
  }

  function shiftRelative(delta) {
    if (!delta) return;
    S.cursor = (S.cursor || 0) + delta;
    if (S.engine) {
      if (S.engine.trades) S.engine.trades = S.engine.trades.map(function (trade) { return shiftIndexFields(trade, delta); });
      if (S.engine.position) S.engine.position = shiftIndexFields(S.engine.position, delta);
    }
    (S.accounts || []).forEach(function (acct) {
      if (acct && acct.position) acct.position = shiftIndexFields(acct.position, delta);
    });
    if (S.books) {
      Object.keys(S.books).forEach(function (key) {
        var book = S.books[key];
        if (book && book.position) book.position = shiftIndexFields(book.position, delta);
      });
    }
    if (S.barWindow) {
      S.barWindow.from += delta;
      S.barWindow.to += delta;
      S.barWindow.warmupFrom += delta;
      if (S.barWindow.cursor != null) S.barWindow.cursor += delta;
    }
    S.candleCache = null;
  }

  function datasetSpanStart(dataset) {
    if (dataset && dataset.start != null && isFinite(Number(dataset.start))) return Number(dataset.start);
    return S.bars.length ? S.bars[0].t : null;
  }

  function datasetSpanEnd(dataset) {
    if (dataset && dataset.end != null && isFinite(Number(dataset.end))) return Number(dataset.end);
    return S.bars.length ? S.bars[S.bars.length - 1].t : null;
  }

  function isoFromUtc(utc) {
    var p = time.utcToEtParts(utc);
    return p.year + "-" + (p.month < 10 ? "0" : "") + p.month + "-" + (p.day < 10 ? "0" : "") + p.day;
  }

  function applyDateBounds() {
    var date = $("start-date");
    if (!date || S.datasetStart == null || S.datasetEnd == null) return;
    date.min = isoFromUtc(S.datasetStart);
    date.max = isoFromUtc(S.datasetEnd);
  }

  function moreBefore() {
    return (S.barOrigin || 0) > 0;
  }

  function moreAfter() {
    return (S.barTotal || 0) > (S.barOrigin || 0) + (S.bars ? S.bars.length : 0);
  }

  function noteSlice(dataset) {
    S.bars = dataset && dataset.bars ? dataset.bars : [];
    S.barOrigin = dataset && dataset.origin ? dataset.origin : 0;
    S.barTotal = dataset && dataset.barCount ? dataset.barCount : S.bars.length;
    S.datasetStart = datasetSpanStart(dataset);
    S.datasetEnd = datasetSpanEnd(dataset);
    S.indicesRelative = !!(dataset && dataset.partial && (dataset.alignCursor || false));
  }

  function syncOriginShift() {
    S.indexShift = S.indicesRelative ? (S.barOrigin || 0) : (S.indexShift || 0);
  }

  function adopt(dataset, fresh) {
    pause();
    S.savedDatasetId = "";
    S.indexShift = 0;
    S.barWindow = null;
    S.candleCache = null;
    S.resampleGen = (S.resampleGen || 0) + 1;
    var align = !!(dataset && dataset.alignCursor);
    noteSlice(dataset);
    if (!fresh && align && S.barOrigin) shiftRelative(-S.barOrigin);
    S.indicesRelative = !!(dataset && dataset.partial && (align || fresh));
    S.meta = {
      id: dataset.id,
      name: dataset.name,
      symbol: dataset.symbol || "",
      source: dataset.source || "",
      demo: dataset.demo === true,
      barMs: dataset.barMs || null
    };
    if (fresh) {
      applyInstrument(dataset);
      S.studies = chartUi ? chartUi.defaultStudies() : [];
      S.sessionId = uid("sess");
      if (S.booting) S.provisionalId = S.sessionId;
      S.sessionName = dataset.demo ? "BTC demo" : (dataset.symbol || dataset.name || "Replay");
      S.tf = "1m";
      S.stepTf = "1m";
      clearEvalState();
      S.prop = engine.defaultProp();
      resetEngine();
      S.cursor = openingCursor(S.bars);
      S.createdAt = new Date().toISOString();
      S.notes = "";
      S.rangeStart = null;
      S.indicesRelative = !!dataset.partial;
    }
    syncOriginShift();
    if (S.bars.length) {
      S.cursor = Math.max(0, Math.min(S.cursor, S.bars.length - 1));
      if (S.rangeStart == null) S.rangeStart = S.bars[S.cursor].t;
      writeStart(S.bars[S.cursor].t);
      applyDateBounds();
    }
    writeSettings();
    $("symbol-row").hidden = true;
    $("map-row").hidden = true;
    ensureChart();
    if (chartUi) {
      chartUi.sync();
      chartUi.onDataset(S.meta && S.meta.id);
      chartUi.applyPriceFormat();
    }
    S.painted = [];
    paint(true);
    renderLive();
    var detailCount = S.barTotal || S.bars.length;
    var detailStart = S.datasetStart != null ? S.datasetStart : (S.bars.length ? S.bars[0].t : null);
    var detailEnd = S.datasetEnd != null ? S.datasetEnd : (S.bars.length ? S.bars[S.bars.length - 1].t : null);
    var detail = detailCount
      ? detailCount.toLocaleString() + " bars, " + (detailStart != null ? zoneWhen(detailStart) : "") + " through " + (detailEnd != null ? zoneStamp(detailEnd) : "") + "."
      : "No bars loaded.";
    var where = store.isSignedIn && store.isSignedIn()
      ? " Saved in this browser and privately on your account."
      : " Saved in this browser.";
    $("data-detail").textContent = detail + where + " A replay remembers the cursor, the trades, the settings, and the drawings.";
    if (S.meta && $("dataset").value !== S.meta.id) $("dataset").value = S.meta.id;
    scheduleSave();
    resetUndoHistory();
  }

  var BAR_OBJECT_CAP = 160000;

  function trimMaterialized() {
    if (!S.bars || S.bars.length <= BAR_OBJECT_CAP) return;
    var extra = S.bars.length - BAR_OBJECT_CAP;
    if (S.cursor < S.bars.length / 2) {
      S.bars = S.bars.slice(0, S.bars.length - extra);
      if (S.barWindow && S.barWindow.to >= S.bars.length) S.barWindow.to = S.bars.length - 1;
      S.candleCache = null;
      return;
    }
    S.bars = S.bars.slice(extra);
    shiftRelative(-extra);
    S.barOrigin = (S.barOrigin || 0) + extra;
    if (S.indicesRelative) S.indexShift = S.barOrigin || 0;
  }

  function prependBars(older, origin) {
    if (!older || !older.length) return;
    var n = older.length;
    var next = new Array(n + S.bars.length);
    for (var i = 0; i < n; i++) next[i] = older[i];
    for (var j = 0; j < S.bars.length; j++) next[n + j] = S.bars[j];
    S.bars = next;
    shiftRelative(n);
    S.barOrigin = origin != null ? origin : Math.max(0, (S.barOrigin || 0) - n);
    if (S.indicesRelative || S.barOrigin) {
      S.indicesRelative = true;
      S.indexShift = S.barOrigin || 0;
    }
    trimMaterialized();
  }

  function appendBars(added) {
    if (!added || !added.length) return;
    for (var i = 0; i < added.length; i++) S.bars.push(added[i]);
    trimMaterialized();
  }

  function absorbSlice(incoming) {
    if (!incoming || !incoming.bars || !incoming.bars.length) return;
    if (!S.bars.length) {
      noteSlice(incoming);
      S.indicesRelative = !!incoming.partial;
      syncOriginShift();
      return;
    }
    var first = S.bars[0].t;
    var last = S.bars[S.bars.length - 1].t;
    var inFirst = incoming.bars[0].t;
    var inLast = incoming.bars[incoming.bars.length - 1].t;
    var overlaps = inLast >= first && inFirst <= last;
    if (!overlaps) {
      noteSlice(incoming);
      S.indicesRelative = !!incoming.partial || (incoming.origin || 0) > 0 || incoming.bars.length < (incoming.barCount || incoming.bars.length);
      if (S.indicesRelative) S.indexShift = S.barOrigin || 0;
      S.barWindow = null;
      S.candleCache = null;
      return;
    }
    if (inFirst < first) {
      var older = [];
      for (var i = 0; i < incoming.bars.length; i++) {
        if (incoming.bars[i].t < first) older.push(incoming.bars[i]);
        else break;
      }
      if (older.length) prependBars(older, incoming.origin || 0);
    }
    if (inLast > S.bars[S.bars.length - 1].t) {
      var newer = [];
      for (var k = 0; k < incoming.bars.length; k++) {
        if (incoming.bars[k].t > last) newer.push(incoming.bars[k]);
      }
      appendBars(newer);
    }
    if (incoming.barCount) S.barTotal = incoming.barCount;
    if (incoming.start != null) S.datasetStart = Number(incoming.start);
    if (incoming.end != null) S.datasetEnd = Number(incoming.end);
  }

  function windowPad() {
    var before = chartWindow ? (chartWindow.TARGET + chartWindow.WARMUP) : 22800;
    return { before: before, after: 4000 };
  }

  function extendBars(dir) {
    if (!S.meta || !S.meta.id || !store.ensureDatasetSlice) return Promise.resolve(false);
    if (S.chunkLoading) return S.chunkLoading;
    if (dir < 0 && !moreBefore()) return Promise.resolve(false);
    if (dir > 0 && !moreAfter()) return Promise.resolve(false);
    var edge = dir < 0 ? S.bars[0].t : S.bars[S.bars.length - 1].t;
    var before = dir < 0 ? 50000 : 0;
    var after = dir > 0 ? 50000 : 0;
    S.chunkLoading = store.ensureDatasetSlice(S.meta.id, edge, before, after).then(function (incoming) {
      S.chunkLoading = null;
      if (!incoming || !incoming.bars || !incoming.bars.length) return false;
      absorbSlice(incoming);
      return true;
    }, function () {
      S.chunkLoading = null;
      return false;
    });
    return S.chunkLoading;
  }

  function ensureReplayTime(utc) {
    if (!S.bars.length || utc == null || !isFinite(Number(utc))) return Promise.resolve(false);
    if (utc >= S.bars[0].t && utc <= S.bars[S.bars.length - 1].t) return Promise.resolve(true);
    if (!S.meta || !S.meta.id || !store.ensureDatasetSlice) return Promise.resolve(false);
    var pad = windowPad();
    return store.ensureDatasetSlice(S.meta.id, Number(utc), pad.before, pad.after).then(function (incoming) {
      if (!incoming || !incoming.bars || !incoming.bars.length) return false;
      absorbSlice(incoming);
      return true;
    }).catch(function () { return false; });
  }

  function paintLivePnl() {
    var pos = S.engine && S.engine.position;
    var mark = pos && S.bars[S.cursor] ? engine.unrealized(S.engine, S.bars[S.cursor]) : 0;
    var acct = accountByN(S.selectedAccount);
    var upl = dayPnlFor(acct ? acct.n : 0);
    paintMetric("metric-upl-val", upl, true);
    var chips = $("acct-chips");
    if (chips && acct) chips.innerHTML = plChip("RP&L", realizedPnl(acct.n)) + plChip("UP&L", upl);
    var open = $("open-line");
    if (open && pos) {
      var signed = (mark > 0 ? "+" : "") + engine.money(mark);
      var text = (pos.side === "long" ? "LONG +" : "SHORT -") + pos.contracts + " @ " + px(pos.entry) + " · " + signed;
      if (document.body.classList.contains("bt-mobile-replay")) {
        text = (pos.side === "long" ? "LONG +" : "SHORT -") + pos.contracts + " (" + signed + ")";
      }
      if (open.textContent !== text) open.textContent = text;
      open.className = "bt-open is-pill " + (mark > 0 ? "good" : mark < 0 ? "bad" : "");
      var badge = $("pos-badge");
      if (badge) {
        badge.hidden = false;
        if (badge.textContent !== text) badge.textContent = text;
        badge.className = "bt-pos " + (mark > 0 ? "good" : mark < 0 ? "bad" : "");
      }
    }
    syncLines();
  }

  function notePlaybackFrame() {
    S.playFrames = (S.playFrames || 0) + 1;
    renderClock();
    renderQuotes();
    renderSessionTitle();
    syncPlayButton();
    paintLivePnl();
    renderPositions();
    if (S.playFrames % 8 === 0) renderTicket();
  }

  function revealTo(index) {
    if (!S.engine || index === S.cursor) return;
    var limit = endLimitIndex();
    if (index > limit) index = limit;
    if (index === S.cursor) return;
    var result = advanceAll(S.cursor, index);
    S.cursor = result.cursor;
    paint(false, { step: true });
    var notes = [];
    result.events.forEach(function (event) {
      if (event.type === "fill") {
        notes.push((event.position.side === "long" ? "Bought" : "Sold") + " " + event.position.contracts + " @ " + px(event.position.entry));
      } else if (event.type === "close") {
        notes.push(event.trade.reason + " " + engine.money(event.trade.pnl));
      }
    });
    if ((S.playing || S.reversing) && !notes.length) notePlaybackFrame();
    else renderLive();
    if (notes.length) setStatus(notes.join(" · "));
    scheduleSave();
  }

  function stepChart() {
    if (!S.bars.length) return false;
    if (S.cursor >= S.bars.length - 1 && moreAfter()) {
      var playing = !!(S.playing || S.reversing);
      if (!S.chunkLoading) {
        extendBars(1).then(function (ok) {
          if (ok && !S.playing && !S.reversing) stepChart();
        });
      }
      return playing;
    }
    if (moreAfter() && S.cursor >= S.bars.length - 4000 && !S.chunkLoading) extendBars(1);
    if (blockedByEnd() || S.cursor >= S.bars.length - 1) {
      if (blockedByEnd()) markSessionComplete();
      return false;
    }
    var next = engine.stepCursor(S.bars, S.cursor, replayStepMs());
    var limit = endLimitIndex();
    if (next > limit) next = limit;
    if (next === S.cursor) {
      if (blockedByEnd()) markSessionComplete();
      return false;
    }
    revealTo(next);
    if (blockedByEnd()) markSessionComplete();
    if (!S.playing && !S.reversing) noteUndo();
    return true;
  }

  function stopPlaybackLoop() {
    if (S.timer) clearInterval(S.timer);
    S.timer = null;
    if (S.playRaf) cancelAnimationFrame(S.playRaf);
    S.playRaf = 0;
  }

  function startPlaybackLoop() {
    stopPlaybackLoop();
    var nextAt = 0;
    function frame(now) {
      if (!S.playing && !S.reversing) return;
      if (!nextAt) nextAt = now;
      if (now >= nextAt) {
        var ok = false;
        try {
          ok = S.reversing ? rewindOne(true) : stepChart();
        } catch (err) {
          ok = !!(S.playing || S.reversing);
        }
        if (!ok) {
          if (!S.rewindOpen) pause();
          return;
        }
        var gap = stepInterval();
        nextAt += gap;
        if (now - nextAt > gap) nextAt = now + gap;
      }
      S.playRaf = requestAnimationFrame(frame);
    }
    S.playRaf = requestAnimationFrame(frame);
  }

  function syncReplayClock(running) {
    var next = engine.accrueReplayMs(S.replayMs, S.replayMark, Date.now(), !!running);
    S.replayMs = next.replayMs;
    S.replayMark = next.mark;
  }

  function play() {
    if (!S.bars.length || S.cursor >= endLimitIndex()) return;
    S.reversing = false;
    if (S.playing) return;
    S.playing = true;
    syncReplayClock(true);
    S.playFrames = 0;
    syncPlayButton();
    startPlaybackLoop();
  }

  function reversePlay() {
    if (S.reversing) {
      pause();
      return;
    }
    if (!S.bars.length || S.cursor <= 0) return;
    S.playing = false;
    S.reversing = true;
    syncReplayClock(true);
    S.playFrames = 0;
    syncPlayButton();
    startPlaybackLoop();
  }

  function pause() {
    var was = S.playing || S.reversing;
    S.playing = false;
    S.reversing = false;
    syncReplayClock(false);
    stopPlaybackLoop();
    syncPlayButton();
    if (!S.rewindOpen) S.rewindAck = null;
    if (was) {
      renderLive();
      flushSave();
      noteUndo();
    }
  }

  function replayMoveBlock() {
    syncSelectedBook();
    var position = !!(S.engine && S.engine.position);
    var pending = !!(S.engine && S.engine.pending);
    if (S.books) {
      Object.keys(S.books).forEach(function (key) {
        var book = S.books[key];
        if (!book) return;
        if (book.position) position = true;
        if (book.pending) pending = true;
      });
    }
    if (!position && !pending) return "";
    if (position && pending) return "Flatten the open position and cancel working orders before moving the replay.";
    if (position) return "Flatten the open position before moving the replay.";
    return "Cancel working orders before moving the replay.";
  }

  function showNavNotice(text) {
    var el = $("nav-notice");
    if (el) {
      el.hidden = !text;
      el.textContent = text || "";
    }
    var note = $("jump-note");
    var pop = $("jump-pop");
    if (note && pop && !pop.hidden) {
      note.hidden = !text;
      note.textContent = text || "";
    }
  }

  function syncNavNotice() {
    var el = $("nav-notice");
    if (!el || el.hidden) return;
    if (!replayMoveBlock()) showNavNotice("");
  }

  var jumpPick = null;
  var JUMP_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function hour12(hour24) {
    var h = hour24 % 12;
    return h === 0 ? 12 : h;
  }

  function toHour24(h12, pm) {
    h12 = Number(h12);
    if (!(h12 >= 1 && h12 <= 12)) h12 = 12;
    if (h12 === 12) return pm ? 12 : 0;
    return pm ? h12 + 12 : h12;
  }

  function jumpUtc() {
    if (!jumpPick) return null;
    return (time.wallToUtc || time.etWallToUtcMs)(jumpPick.year, jumpPick.month, jumpPick.day, jumpPick.hour, jumpPick.minute, 0);
  }

  function clampJump() {
    if (!jumpPick) return;
    var utc = jumpUtc();
    if (utc < jumpPick.minUtc) utc = jumpPick.minUtc;
    if (utc > jumpPick.maxUtc) utc = jumpPick.maxUtc;
    var p = (time.parts || time.utcToEtParts)(utc);
    jumpPick.year = p.year;
    jumpPick.month = p.month;
    jumpPick.day = p.day;
    jumpPick.hour = p.hour;
    jumpPick.minute = p.minute;
  }

  function monthLastDay(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function monthOverlaps(year, month) {
    if (!jumpPick) return false;
    var wall = time.wallToUtc || time.etWallToUtcMs;
    var start = wall(year, month, 1, 0, 0, 0);
    var end = wall(year, month, monthLastDay(year, month), 23, 59, 0);
    return end >= jumpPick.minUtc && start <= jumpPick.maxUtc;
  }

  function dayEnabled(year, month, day) {
    if (!jumpPick) return false;
    var wall = time.wallToUtc || time.etWallToUtcMs;
    var start = wall(year, month, day, 0, 0, 0);
    var end = wall(year, month, day, 23, 59, 0);
    return end >= jumpPick.minUtc && start <= jumpPick.maxUtc;
  }

  function shiftViewMonth(delta) {
    if (!jumpPick) return;
    var month = jumpPick.viewMonth + delta;
    var year = jumpPick.viewYear;
    if (month < 1) { month = 12; year -= 1; }
    if (month > 12) { month = 1; year += 1; }
    if (!monthOverlaps(year, month)) return;
    jumpPick.viewYear = year;
    jumpPick.viewMonth = month;
    renderJumpCalendar();
    placeJumpPop();
  }

  function jumpReadout() {
    if (!jumpPick) return "—";
    var pm = jumpPick.hour >= 12;
    return JUMP_MONTHS[jumpPick.month - 1] + " " + jumpPick.day + ", " + jumpPick.year + " · " + hour12(jumpPick.hour) + ":" + pad2(jumpPick.minute) + " " + (pm ? "PM" : "AM") + " " + (time.zone ? time.zone() : "ET");
  }

  function fillJumpYearMonth() {
    if (!jumpPick) return;
    var partsOf = time.parts || time.utcToEtParts;
    var minY = partsOf(jumpPick.minUtc).year;
    var maxY = partsOf(jumpPick.maxUtc).year;
    var yearSel = $("jump-year-sel");
    var monthSel = $("jump-month-sel");
    if (yearSel) {
      var years = "";
      for (var y = minY; y <= maxY; y++) years += "<option value=\"" + y + "\">" + y + "</option>";
      yearSel.innerHTML = years;
      yearSel.value = String(jumpPick.viewYear);
    }
    if (monthSel) {
      var months = "";
      for (var m = 1; m <= 12; m++) {
        if (!monthOverlaps(jumpPick.viewYear, m)) continue;
        months += "<option value=\"" + m + "\">" + JUMP_MONTHS[m - 1] + "</option>";
      }
      monthSel.innerHTML = months;
      monthSel.value = String(jumpPick.viewMonth);
    }
  }

  function renderJumpCalendar() {
    if (!jumpPick) return;
    clampJump();
    var read = $("jump-readout");
    if (read) read.textContent = jumpReadout();
    var now = $("jump-now");
    if (now && S.bars.length) {
      var bar = S.bars[Math.min(S.cursor, S.bars.length - 1)];
      now.textContent = "Current replay: " + zoneStamp(bar.t);
    }
    var title = $("jump-month-btn");
    if (title) title.textContent = JUMP_MONTHS[jumpPick.viewMonth - 1] + " " + jumpPick.viewYear;
    var prev = $("jump-prev");
    var next = $("jump-next");
    var prevMonth = jumpPick.viewMonth - 1;
    var prevYear = jumpPick.viewYear;
    if (prevMonth < 1) { prevMonth = 12; prevYear -= 1; }
    var nextMonth = jumpPick.viewMonth + 1;
    var nextYear = jumpPick.viewYear;
    if (nextMonth > 12) { nextMonth = 1; nextYear += 1; }
    if (prev) prev.disabled = !monthOverlaps(prevYear, prevMonth);
    if (next) next.disabled = !monthOverlaps(nextYear, nextMonth);
    var grid = $("jump-grid");
    if (!grid) return;
    var lead = new Date(Date.UTC(jumpPick.viewYear, jumpPick.viewMonth - 1, 1)).getUTCDay();
    var days = monthLastDay(jumpPick.viewYear, jumpPick.viewMonth);
    var html = "";
    var i;
    for (i = 0; i < lead; i++) html += "<span></span>";
    for (var d = 1; d <= days; d++) {
      var on = dayEnabled(jumpPick.viewYear, jumpPick.viewMonth, d);
      var sel = jumpPick.viewYear === jumpPick.year && jumpPick.viewMonth === jumpPick.month && d === jumpPick.day;
      html += "<button type=\"button\" class=\"bt-cal-day" + (sel ? " is-selected" : "") + "\" role=\"gridcell\" data-day=\"" + d + "\"" +
        (on ? "" : " disabled") + " aria-pressed=\"" + (sel ? "true" : "false") + "\" aria-label=\"" +
        JUMP_MONTHS[jumpPick.viewMonth - 1] + " " + d + ", " + jumpPick.viewYear + "\">" + d + "</button>";
    }
    grid.innerHTML = html;
    var hour = $("jump-hour");
    var minute = $("jump-minute");
    if (hour && document.activeElement !== hour) hour.value = String(hour12(jumpPick.hour));
    if (minute && document.activeElement !== minute) minute.value = pad2(jumpPick.minute);
    var pm = jumpPick.hour >= 12;
    var amBtn = $("jump-am");
    var pmBtn = $("jump-pm");
    if (amBtn) amBtn.setAttribute("aria-pressed", pm ? "false" : "true");
    if (pmBtn) pmBtn.setAttribute("aria-pressed", pm ? "true" : "false");
    fillJumpYearMonth();
  }

  function clockIsMobile() {
    try { return window.matchMedia("(max-width: 768px)").matches; }
    catch (err) { return false; }
  }

  function syncClockButton(text) {
    var el = $("clock");
    if (!el) return;
    var shown = text == null ? (($("clock-text") && $("clock-text").textContent) || "") : text;
    if (clockIsMobile()) {
      el.setAttribute("aria-label", "Jump to date & time");
      el.title = shown && shown !== "—" ? shown : "Jump to date & time";
      return;
    }
    el.removeAttribute("aria-label");
    if (!S.bars.length) el.title = "Jump to a time in this file";
    else el.title = "Jump to a time in this file. Bar " + (S.cursor + 1).toLocaleString() + " / " + S.bars.length.toLocaleString();
  }

  function ensureJumpLayer() {
    var pop = $("jump-pop");
    var backdrop = $("jump-backdrop");
    if (backdrop && backdrop.parentNode !== document.body) document.body.appendChild(backdrop);
    if (pop && pop.parentNode !== document.body) document.body.appendChild(pop);
    return backdrop;
  }

  function placeJumpPop() {
    var pop = $("jump-pop");
    if (!pop || pop.hidden) return;
    ensureJumpLayer();
    pop.classList.add("is-placed", "is-modal");
    pop.style.top = "";
    pop.style.left = "";
    pop.style.right = "";
    pop.style.bottom = "";
  }

  function readJumpHour() {
    var input = $("jump-hour");
    var raw = input ? parseInt(input.value, 10) : hour12(jumpPick.hour);
    if (!(raw >= 1 && raw <= 12)) raw = hour12(jumpPick.hour);
    jumpPick.hour = toHour24(raw, jumpPick.hour >= 12);
    clampJump();
    renderJumpCalendar();
  }

  function readJumpMinute() {
    var input = $("jump-minute");
    var raw = input ? parseInt(input.value, 10) : jumpPick.minute;
    if (!(raw >= 0 && raw <= 59)) raw = jumpPick.minute;
    jumpPick.minute = raw;
    clampJump();
    renderJumpCalendar();
  }

  function bumpJumpHour(delta) {
    if (!jumpPick) return;
    var h12 = hour12(jumpPick.hour) + delta;
    var pm = jumpPick.hour >= 12;
    if (h12 > 12) h12 = 1;
    if (h12 < 1) h12 = 12;
    jumpPick.hour = toHour24(h12, pm);
    clampJump();
    renderJumpCalendar();
  }

  function bumpJumpMinute(delta) {
    if (!jumpPick) return;
    var minute = jumpPick.minute + delta;
    if (minute > 59) minute = 0;
    if (minute < 0) minute = 59;
    jumpPick.minute = minute;
    clampJump();
    renderJumpCalendar();
  }

  function setJumpMeridiem(pm) {
    if (!jumpPick) return;
    jumpPick.hour = toHour24(hour12(jumpPick.hour), pm);
    clampJump();
    renderJumpCalendar();
  }

  var REWIND_KEY = "tsc-bt-rewind";

  function rewindPref() {
    try {
      var value = localStorage.getItem(REWIND_KEY);
      if (value === "keep" || value === "delete" || value === "ask") return value;
    } catch (err) { /* private mode */ }
    return "ask";
  }

  function setRewindPref(value) {
    var next = value === "keep" || value === "delete" ? value : "ask";
    try { localStorage.setItem(REWIND_KEY, next); } catch (err) { /* private mode */ }
    syncRewindSettings();
  }

  var BRACKET_X_KEY = "tsc-bt-bracket-x";

  function bracketCancelMode() {
    try { return localStorage.getItem(BRACKET_X_KEY) === "leg" ? "leg" : "oco"; } catch (err) { return "oco"; }
  }

  function setBracketCancelMode(value) {
    var next = value === "leg" ? "leg" : "oco";
    try { localStorage.setItem(BRACKET_X_KEY, next); } catch (err) { /* private mode */ }
    syncBracketCancelSettings();
  }

  function syncBracketCancelSettings() {
    var mode = bracketCancelMode();
    document.querySelectorAll('input[name="bracket-cancel"]').forEach(function (input) {
      input.checked = input.value === mode;
    });
  }

  var TZ_KEY = "tsc-bt-tz";

  function savedZone() {
    try {
      var value = localStorage.getItem(TZ_KEY);
      if (value === "CT" || value === "PT" || value === "ET") return value;
    } catch (err) { /* private mode */ }
    return "ET";
  }

  function zoneStamp(utc) {
    if (utc == null) return "—";
    if (time.formatClock) return time.formatClock(utc);
    return time.formatEt(utc) + " ET";
  }

  function zoneWhen(utc) {
    if (utc == null) return "—";
    if (time.formatActive) return time.formatActive(utc);
    return time.formatEt(utc);
  }

  function applyZone(id, repaint) {
    if (!time.setZone) return "ET";
    var next = time.setZone(id);
    try { localStorage.setItem(TZ_KEY, next); } catch (err) { /* private mode */ }
    var sel = $("tz-select");
    if (sel && sel.value !== next) sel.value = next;
    document.querySelectorAll('input[name="tz-pref"]').forEach(function (input) {
      input.checked = input.value === next;
    });
    var name = time.zoneName ? time.zoneName() : "US Eastern";
    var note = $("chart-tz-note");
    if (note) note.textContent = "Times shown in " + name + ".";
    var cal = $("jump-cal-label");
    if (cal) cal.textContent = "Date and time (" + name + ")";
    var calTime = $("jump-cal-time");
    if (calTime) calTime.setAttribute("aria-label", "Time, " + name);
    if (repaint && S.candle && S.bars && S.bars.length) paint(false, { keepRange: true });
    renderClock();
    if ($("trades-table")) renderTrades();
    if ($("positions-table")) renderPositions();
    return next;
  }

  function syncRewindSettings() {
    var pref = rewindPref();
    document.querySelectorAll('input[name="rewind-pref"]').forEach(function (input) {
      input.checked = input.value === pref;
    });
  }

  function clampCursor(index) {
    if (!S.bars.length) return 0;
    var limit = endLimitIndex();
    if (index < 0) index = 0;
    if (index > S.bars.length - 1) index = S.bars.length - 1;
    if (index > limit) index = limit;
    return index;
  }

  function afterTarget(index, timeValue, targetIndex) {
    if (index != null && index !== "" && isFinite(Number(index))) return Number(index) > targetIndex;
    if (timeValue != null && timeValue !== "" && S.bars[targetIndex]) return Number(timeValue) > S.bars[targetIndex].t;
    return false;
  }

  function attemptOf(trade) {
    if (trade && trade.attempt != null && trade.attempt !== "") return trade.attempt;
    return S.selectedAccount || 0;
  }

  function booksNow() {
    syncSelectedBook();
    var out = [];
    if (S.accounts && S.accounts.length) {
      S.accounts.forEach(function (acct) {
        out.push({ attempt: acct.n, book: ensureBook(acct.n) });
      });
    } else if (S.engine) out.push({ attempt: 0, book: S.engine });
    return out;
  }

  function orderIsAfter(order, targetIndex) {
    if (!order) return false;
    var unknown = (order.placedIndex == null || order.placedIndex === "") && (order.placedTime == null || order.placedTime === "");
    if (unknown) return true;
    return afterTarget(order.placedIndex, order.placedTime, targetIndex);
  }

  function collectAffected(targetIndex) {
    var closed = 0;
    var positions = 0;
    var orders = 0;
    ((S.engine && S.engine.trades) || []).forEach(function (trade) {
      if (afterTarget(trade.entryIndex, trade.entryTime, targetIndex) || afterTarget(trade.exitIndex, trade.exitTime, targetIndex)) closed += 1;
    });
    booksNow().forEach(function (item) {
      var book = item.book;
      if (book.position && afterTarget(book.position.entryIndex, book.position.entryTime, targetIndex)) positions += 1;
      if (orderIsAfter(book.pending, targetIndex)) orders += 1;
    });
    return { closed: closed, positions: positions, orders: orders, total: closed + positions + orders };
  }

  function affectedSentence(hit) {
    var parts = [];
    if (hit.closed === 1) parts.push("1 closed trade");
    else if (hit.closed) parts.push(hit.closed + " closed trades");
    if (hit.positions === 1) parts.push("1 open position");
    else if (hit.positions) parts.push(hit.positions + " open positions");
    if (hit.orders === 1) parts.push("1 working order");
    else if (hit.orders) parts.push(hit.orders + " working orders");
    var noun = hit.total === 1 ? "1 trade would be affected" : hit.total + " trades would be affected";
    return noun + " (" + parts.join(", ") + "). Keep them, or delete the ones taken after this bar and recalculate balance, P&L, and drawdown.";
  }

  function positionFromClosed(trade) {
    return {
      id: trade.id,
      side: trade.side,
      contracts: trade.contracts,
      entry: trade.entry,
      stop: trade.stop == null ? null : trade.stop,
      target: trade.target == null ? null : trade.target,
      entryTime: trade.entryTime,
      entryIndex: trade.entryIndex,
      pointValue: trade.pointValue || (S.engine && S.engine.pointValue) || 1,
      commission: S.engine ? S.engine.commission : 0,
      attempt: trade.attempt
    };
  }

  function mergeSlice(pos, trade) {
    if (!pos) return positionFromClosed(trade);
    if (pos.side !== trade.side) return pos;
    var q1 = Number(pos.contracts) || 0;
    var q2 = Number(trade.contracts) || 0;
    var next = q1 + q2;
    if (next > 0) pos.entry = (Number(pos.entry) * q1 + Number(trade.entry) * q2) / next;
    pos.contracts = next;
    if (trade.entryIndex != null && (pos.entryIndex == null || Number(trade.entryIndex) < Number(pos.entryIndex))) {
      pos.entryIndex = trade.entryIndex;
      pos.entryTime = trade.entryTime;
      if (trade.id) pos.id = trade.id;
    }
    if (pos.stop == null && trade.stop != null) pos.stop = trade.stop;
    if (pos.target == null && trade.target != null) pos.target = trade.target;
    return pos;
  }

  function trimPayoutsTo(acct, targetIndex) {
    if (!acct || !Array.isArray(acct.payouts) || !acct.payouts.length) return;
    var kept = acct.payouts.filter(function (payout) {
      return payout && !afterTarget(payout.cursor, payout.at, targetIndex);
    });
    if (kept.length === acct.payouts.length) return;
    acct.payouts = kept;
    acct.withdrawn = payoutWithdrawn(kept, 0);
    var last = kept.length ? kept[kept.length - 1] : null;
    acct.payoutCycleAt = last ? last.at : null;
    acct.payoutCycleIndex = last ? last.cursor : null;
    if (last && last.locked && last.floorAfter != null) {
      acct.mllLock = last.floorAfter;
      acct.mllFrozen = true;
    } else {
      acct.mllLock = null;
      acct.mllFrozen = false;
    }
  }

  function refreshAccountAfterRewind(acct) {
    if (!acct) return;
    acct.pnl = realizedPnl(acct.n);
    acct.trades = accountTrades(acct.n).length;
    if (!acct.firm || acct.firm === "none") return;
    if (acct.status !== "Blown" && acct.status !== "Passed") return;
    var view = evalAccount(acct);
    if (view.failed) acct.status = "Blown";
    else if (view.passed) acct.status = "Passed";
    else {
      acct.status = "Active";
      acct.endedAt = null;
    }
  }

  function applyRewindDelete(targetIndex) {
    if (!S.engine) return 0;
    var kept = [];
    var reopen = {};
    var removed = 0;
    (S.engine.trades || []).forEach(function (trade) {
      var entryAfter = afterTarget(trade.entryIndex, trade.entryTime, targetIndex);
      var exitAfter = afterTarget(trade.exitIndex, trade.exitTime, targetIndex);
      if (!entryAfter && !exitAfter) {
        kept.push(trade);
        return;
      }
      removed += 1;
      if (!entryAfter && exitAfter) {
        var key = String(attemptOf(trade));
        if (!reopen[key]) reopen[key] = [];
        reopen[key].push(trade);
      }
    });
    S.engine.trades = kept;
    booksNow().forEach(function (item) {
      var book = item.book;
      if (book.position && afterTarget(book.position.entryIndex, book.position.entryTime, targetIndex)) {
        book.position = null;
        removed += 1;
      }
      if (orderIsAfter(book.pending, targetIndex)) {
        book.pending = null;
        removed += 1;
      }
      (reopen[String(item.attempt)] || []).forEach(function (trade) {
        book.position = mergeSlice(book.position, trade);
      });
    });
    if (S.accounts && S.accounts.length && S.engine && S.selectedAccount && S.books[S.selectedAccount]) {
      S.engine.position = S.books[S.selectedAccount].position;
      S.engine.pending = S.books[S.selectedAccount].pending;
    }
    (S.accounts || []).forEach(function (acct) {
      trimPayoutsTo(acct, targetIndex);
      refreshAccountAfterRewind(acct);
    });
    syncLines();
    return removed;
  }

  function commitCursor(index, source, keepPlaying) {
    if (!S.bars.length) return false;
    index = clampCursor(index);
    if (!keepPlaying && (S.playing || S.reversing)) pause();
    showNavNotice("");
    if (index === S.cursor) {
      renderLive();
      return true;
    }
    var limit = endLimitIndex();
    if (S.status === "completed" && index < limit) S.status = "active";
    S.cursor = index;
    var step = source === "step";
    if (!step) S.painted = [];
    paint(!step, step ? { step: true } : null);
    if (keepPlaying && step) notePlaybackFrame();
    else renderLive();
    setStatus("Replay at " + zoneStamp(S.bars[S.cursor].t) + ".");
    scheduleSave();
    if (!keepPlaying) noteUndo();
    return true;
  }

  function openRewindModal(index, source, hit, resume, keys) {
    S.rewind = { index: index, source: source, resume: !!resume, keys: keys || [] };
    S.rewindOpen = true;
    var box = $("rewind-repeat");
    if (box) box.checked = false;
    var summary = $("rewind-summary");
    if (summary) summary.textContent = affectedSentence(hit);
    var dialog = $("rewind-dialog");
    if (dialog && dialog.showModal && !dialog.open) dialog.showModal();
  }

  function closeRewindModal() {
    S.rewindOpen = false;
    var dialog = $("rewind-dialog");
    if (dialog && dialog.open && dialog.close) dialog.close();
  }

  function finishRewind(mode) {
    var pending = S.rewind;
    if (!pending) {
      closeRewindModal();
      return;
    }
    var repeat = $("rewind-repeat") && $("rewind-repeat").checked;
    if (repeat) setRewindPref(mode);
    if (mode === "delete") applyRewindDelete(pending.index);
    if (pending.resume) rememberRewindKeys(pending.keys);
    closeRewindModal();
    S.rewind = null;
    var resume = pending.resume;
    commitCursor(pending.index, pending.source, false);
    if (resume) reversePlay();
  }

  function cancelRewind() {
    S.rewind = null;
    S.rewindResume = false;
    S.rewindAck = null;
    closeRewindModal();
  }

  function affectedKeys(targetIndex) {
    var keys = [];
    ((S.engine && S.engine.trades) || []).forEach(function (trade) {
      if (afterTarget(trade.entryIndex, trade.entryTime, targetIndex) || afterTarget(trade.exitIndex, trade.exitTime, targetIndex)) {
        keys.push("t:" + (trade.id != null && trade.id !== "" ? trade.id : String(trade.entryIndex) + ":" + String(trade.exitIndex)));
      }
    });
    booksNow().forEach(function (item) {
      var book = item.book;
      if (book.position && afterTarget(book.position.entryIndex, book.position.entryTime, targetIndex)) {
        var posId = book.position.id != null && book.position.id !== "" ? book.position.id : item.attempt;
        keys.push("p:" + posId);
      }
      if (orderIsAfter(book.pending, targetIndex)) {
        var orderId = book.pending.id != null && book.pending.id !== "" ? book.pending.id : item.attempt;
        keys.push("o:" + orderId);
      }
    });
    return keys;
  }

  function freshRewindKeys(keys) {
    var ack = S.rewindAck || {};
    var fresh = [];
    (keys || []).forEach(function (key) {
      if (!ack[key]) fresh.push(key);
    });
    return fresh;
  }

  function rememberRewindKeys(keys) {
    if (!S.rewindAck) S.rewindAck = {};
    (keys || []).forEach(function (key) { S.rewindAck[key] = true; });
  }

  function beginRewind(index, source, fromReverse) {
    if (!S.bars.length) return false;
    index = clampCursor(index);
    if (index >= S.cursor) return commitCursor(index, source, fromReverse);
    var hit = collectAffected(index);
    if (!hit.total) return commitCursor(index, source, fromReverse);
    var pref = rewindPref();
    if (pref === "keep") return commitCursor(index, source, fromReverse);
    if (pref === "delete") {
      applyRewindDelete(index);
      return commitCursor(index, source, fromReverse);
    }
    var keys = affectedKeys(index);
    if (fromReverse && !freshRewindKeys(keys).length) return commitCursor(index, source, fromReverse);
    S.rewindOpen = true;
    pause();
    openRewindModal(index, source, hit, fromReverse, keys);
    return false;
  }

  function moveCursor(index, source) {
    if (!S.bars.length) return false;
    index = clampCursor(index);
    if (index < S.cursor) return beginRewind(index, source, false);
    if ((source === "date" || source === "bar") && index !== S.cursor) {
      var block = replayMoveBlock();
      if (block) {
        showNavNotice(block);
        setStatus(block);
        return false;
      }
    }
    return commitCursor(index, source, false);
  }

  function rewindOne(fromReverse) {
    if (!S.bars.length) return false;
    if (S.cursor <= 0 && moreBefore()) {
      var playing = !!S.reversing;
      if (!S.chunkLoading) {
        extendBars(-1).then(function (ok) {
          if (ok && !S.playing && !S.reversing) rewindOne(fromReverse);
        });
      }
      return playing;
    }
    if (S.cursor <= 0) return false;
    var prev = engine.stepCursorBack(S.bars, S.cursor, replayStepMs());
    if (prev >= S.cursor) return false;
    return beginRewind(prev, "step", fromReverse);
  }

  function stepBack() {
    if (S.playing || S.reversing) pause();
    return rewindOne(false);
  }

  function closeJumpPop() {
    var pop = $("jump-pop");
    var btn = $("clock");
    if (pop) {
      pop.hidden = true;
      pop.classList.remove("is-placed", "is-modal");
      pop.removeAttribute("aria-modal");
      pop.style.top = "";
      pop.style.left = "";
      pop.style.right = "";
      pop.style.bottom = "";
    }
    var backdrop = $("jump-backdrop");
    if (backdrop) backdrop.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
    var note = $("jump-note");
    if (note) {
      note.hidden = true;
      note.textContent = "";
    }
  }

  function openJumpPop() {
    if (!S.bars.length) {
      setStatus("Load a file before jumping to a time.");
      return;
    }
    var pop = $("jump-pop");
    var btn = $("clock");
    if (!pop) return;
    var first = S.datasetStart != null ? S.datasetStart : S.bars[0].t;
    var last = S.datasetEnd != null ? S.datasetEnd : S.bars[S.bars.length - 1].t;
    var cur = S.bars[Math.min(S.cursor, S.bars.length - 1)].t;
    var p = (time.parts || time.utcToEtParts)(cur);
    jumpPick = {
      year: p.year,
      month: p.month,
      day: p.day,
      hour: p.hour,
      minute: p.minute,
      viewYear: p.year,
      viewMonth: p.month,
      minUtc: first,
      maxUtc: last
    };
    var range = $("jump-range");
    if (range) range.textContent = "Available " + zoneWhen(first) + " – " + zoneWhen(last) + " " + (time.zone ? time.zone() : "ET");
    var note = $("jump-note");
    if (note) {
      note.hidden = true;
      note.textContent = "";
    }
    var ym = $("jump-ym");
    if (ym) ym.hidden = true;
    var monthBtn = $("jump-month-btn");
    if (monthBtn) monthBtn.setAttribute("aria-expanded", "false");
    renderJumpCalendar();
    ensureJumpLayer();
    pop.classList.add("is-placed", "is-modal");
    pop.setAttribute("aria-modal", "true");
    pop.style.top = "";
    pop.style.left = "";
    pop.style.right = "";
    pop.style.bottom = "";
    pop.hidden = false;
    var backdrop = $("jump-backdrop");
    if (backdrop) backdrop.hidden = false;
    if (btn) btn.setAttribute("aria-expanded", "true");
    placeJumpPop();
  }

  function jumpFromPicker() {
    if (!S.bars.length || !jumpPick) return;
    clampJump();
    var note = $("jump-note");
    var utc = jumpUtc();
    if (utc == null || !isFinite(utc)) {
      if (note) {
        note.hidden = false;
        note.textContent = "Enter a date and time.";
      }
      return;
    }
    var first = S.datasetStart != null ? S.datasetStart : S.bars[0].t;
    var last = S.datasetEnd != null ? S.datasetEnd : S.bars[S.bars.length - 1].t;
    if (utc < first) utc = first;
    if (utc > last) utc = last;
    if (utc < S.bars[0].t || utc > S.bars[S.bars.length - 1].t) {
      ensureReplayTime(utc).then(function (ok) { if (ok) jumpFromPicker(); });
      return;
    }
    var idx = engine.indexAtOrAfter(S.bars, utc);
    if (idx < 0) idx = S.bars.length - 1;
    if (idx >= S.cursor) {
      var block = replayMoveBlock();
      if (block && idx !== S.cursor) {
        showNavNotice(block);
        setStatus(block);
        return;
      }
    }
    closeJumpPop();
    moveCursor(idx, "date");
  }

  function syncBarPick() {
    var on = !!S.barPick;
    var btn = $("select-bar");
    if (btn) btn.setAttribute("aria-pressed", on ? "true" : "false");
    var hint = $("bar-hint");
    if (hint) hint.hidden = !on;
    var plot = $("plot");
    if (plot) plot.classList.toggle("is-bar-pick", on);
  }

  function cancelBarPick() {
    if (!S.barPick) return;
    S.barPick = false;
    syncBarPick();
  }

  function toggleBarPick() {
    if (!S.bars.length) return;
    S.barPick = !S.barPick;
    if (S.barPick) closeJumpPop();
    syncBarPick();
  }

  function onBarPick(row) {
    if (!S.barPick || !row || row.to == null) return;
    if (S.playing || S.reversing) pause();
    var index = row.to;
    if (index >= S.cursor) {
      var block = replayMoveBlock();
      if (block && index !== S.cursor) {
        showNavNotice(block);
        setStatus(block);
        return;
      }
    }
    cancelBarPick();
    moveCursor(index, "bar");
  }

  function stampPending() {
    if (!S.engine || !S.engine.pending) return;
    S.engine.pending.placedIndex = S.cursor;
    S.engine.pending.placedTime = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
  }

  function adjustOpen(side) {
    var bar = S.bars[S.cursor];
    if (!bar || !S.engine || !S.engine.position) return;
    var qty = S.settings.contracts;
    if (!(qty >= 1)) return;
    var before = S.engine.position.contracts;
    var beforeSide = S.engine.position.side;
    var result = engine.applyMarket(S.engine, bar, S.cursor, {
      id: uid("tr"),
      side: side,
      contracts: qty,
      riskMode: S.settings.riskMode,
      stopDist: bracketOn() ? S.settings.stopDist : null,
      targetDist: bracketOn() ? S.settings.targetDist : null,
      attempt: S.selectedAccount || undefined
    });
    syncSelectedBook();
    syncLines();
    renderLive();
    flushSave();
    if (!result) return;
    if (result.type === "scale" && S.engine.position) {
      setStatus("Added " + qty + ". " + (side === "long" ? "Long " : "Short ") + S.engine.position.contracts + " @ " + px(S.engine.position.entry) + ".");
    } else if (result.type === "reduce" && S.engine.position) {
      setStatus("Closed " + qty + ". " + (S.engine.position.side === "long" ? "Long " : "Short ") + S.engine.position.contracts + " still open.");
    } else if (result.type === "flip" && result.position) {
      setStatus("Closed " + beforeSide + " " + before + ". Opened " + result.position.side + " " + result.position.contracts + " @ " + px(result.position.entry) + ".");
    } else if (result.trade) {
      setStatus("Closed " + beforeSide + " " + before + " at " + px(result.trade.exit) + ". Flat.");
    }
    noteUndo();
  }

  function orderKindAt(side, price) {
    var bar = S.bars.length ? S.bars[Math.min(S.cursor, S.bars.length - 1)] : null;
    var last = bar ? bar.c : null;
    if (last == null || price == null || !isFinite(price)) return "limit";
    if (side === "long") return Number(price) > last ? "stop" : "limit";
    return Number(price) > last ? "limit" : "stop";
  }

  function setOrderDraft(kind, price) {
    if ($("order-type") && kind) {
      $("order-type").value = kind;
      $("order-type").dispatchEvent(new Event("change"));
    }
    if (kind && kind !== "market" && $("order-price") && price != null && isFinite(Number(price))) {
      $("order-price").value = String(price);
    }
    renderTicket();
  }

  function prefillOrder(price, kind) {
    var next = kind || "limit";
    setOrderDraft(next, price);
    setStatus("Order panel set to " + next + " at " + px(price) + ".");
  }

  function placeAt(side, price, kind) {
    setOrderDraft(kind || orderKindAt(side, price), price);
    place(side);
  }

  function joinSide(side) {
    var bar = S.bars[S.cursor];
    if (!bar) return;
    var tick = tickSize();
    if (!(tick > 0)) tick = Math.abs(bar.c) >= 100 ? 0.25 : 0.01;
    var price = side === "short" ? bar.c + tick : bar.c;
    setOrderDraft("limit", price);
    place(side);
  }

  function place(side) {
    var bar = S.bars[S.cursor];
    if (!S.engine || !bar) return;
    readSettings();
    var qty = S.settings.contracts;
    if (!(qty >= 1)) {
      setStatus("That risk is below one contract.");
      renderTicket();
      return;
    }
    if (S.engine.position) {
      adjustOpen(side);
      return;
    }
    if (S.engine.pending && S.engine.pending.side !== side && qty === S.engine.pending.contracts) {
      S.engine.pending = null;
      syncSelectedBook();
      renderLive();
      flushSave();
      setStatus("Canceled the working order. Flat, nothing filled.");
      noteUndo();
      return;
    }
    if (S.engine.pending && S.engine.pending.side !== side && qty < S.engine.pending.contracts) {
      S.engine.pending.contracts = S.engine.pending.contracts - qty;
      syncSelectedBook();
      renderLive();
      flushSave();
      setStatus("Working order reduced to " + S.engine.pending.contracts + ".");
      noteUndo();
      return;
    }
    var accountBlock = accountOrderBlock();
    if (accountBlock) {
      setStatus(accountBlock);
      renderTicket();
      return;
    }
    var cap = engine.contractLimit(S.prop, S.settings.instrument, S.settings.contracts);
    if (!cap.ok) {
      setStatus(cap.message);
      renderTicket();
      return;
    }
    var kind = ($("order-type") && $("order-type").value) || "market";
    var order = {
      id: uid("tr"),
      side: side,
      contracts: S.settings.contracts,
      riskMode: S.settings.riskMode,
      stopDist: bracketOn() ? S.settings.stopDist : null,
      targetDist: bracketOn() ? S.settings.targetDist : null,
      attempt: S.selectedAccount || undefined
    };
    if (kind !== "market") {
      var price = blankNum($("order-price") && $("order-price").value);
      if (price == null) price = bar.c;
      engine.queueMarket(S.engine, order);
      if (S.engine.pending) {
        S.engine.pending.orderType = kind;
        S.engine.pending.price = price;
      }
      stampPending();
      syncSelectedBook();
      renderLive();
      flushSave();
      setStatus((kind === "stop" ? "Stop" : "Limit") + " " + (side === "long" ? "buy" : "sell") + " working at " + px(price) + ".");
      noteUndo();
      return;
    }
    var cursor = S.cursor;
    var opened = engine.openMarket(S.engine, bar, cursor, order);
    syncSelectedBook();
    syncLines();
    renderLive();
    flushSave();
    if (opened && opened.position && S.cursor === cursor) {
      setStatus((opened.position.side === "long" ? "Bought " : "Sold ") + opened.position.contracts + " @ " + px(opened.position.entry) + ".");
    }
    noteUndo();
  }

  function closeOpenPosition(prefix) {
    if (!S.engine || !S.engine.position) return null;
    var bar = S.bars[S.cursor];
    var closed = engine.closeManual(S.engine, bar, S.cursor);
    syncLines();
    renderLive();
    flushSave();
    if (closed) {
      setStatus((prefix || "Closed") + " at " + px(closed.trade.exit) + " · " + engine.money(closed.trade.pnl));
      noteUndo();
    }
    return closed;
  }

  function reverseOpenPosition() {
    if (!S.engine || !S.engine.position) return;
    var side = S.engine.position.side === "long" ? "short" : "long";
    undoSuppress++;
    var closed = null;
    try {
      closed = closeOpenPosition("Reversed");
      if (closed) place(side);
    } finally {
      undoSuppress--;
    }
    if (closed) noteUndo();
  }

  function seek(utc) {
    if (!S.bars.length || utc == null) return;
    if (utc < S.bars[0].t || utc > S.bars[S.bars.length - 1].t) {
      ensureReplayTime(utc).then(function (ok) {
        if (!ok) {
          setStatus("No bar at that time. Data ends " + zoneStamp(S.datasetEnd != null ? S.datasetEnd : S.bars[S.bars.length - 1].t) + ".");
          return;
        }
        seek(utc);
      });
      return;
    }
    var idx = engine.indexAtOrAfter(S.bars, utc);
    if (idx < 0) {
      setStatus("No bar at that time. Data ends " + zoneStamp(S.bars[S.bars.length - 1].t) + ".");
      return;
    }
    var limit = endLimitIndex();
    if (idx > limit) idx = limit;
    if (dirty() && !window.confirm("Move the start? Trades in this replay will be cleared.")) return;
    pause();
    resetEngine();
    S.cursor = idx;
    S.rangeStart = S.bars[idx].t;
    writeStart(S.bars[idx].t);
    S.painted = [];
    paint(true);
    renderLive();
    if (sessionEndActive() && S.cursor >= limit) markSessionComplete();
    else setStatus("Replay at " + zoneStamp(S.bars[idx].t) + ". Bars after this stay hidden.");
    scheduleSave();
  }

  function firmLabel(id) {
    var cat = catalogFirm(id);
    if (cat && cat.name) return cat.name;
    var firms = engine.PROP_FIRMS || [];
    for (var i = 0; i < firms.length; i++) if (firms[i].id === id) return firms[i].label;
    return "Custom";
  }

  function planLabel(id) {
    var plan = engine.propPlan(id);
    if (plan) return plan.label;
    var firm = catalogFirm($("prop-firm") && $("prop-firm").value);
    if (firm && firm.plans) {
      for (var i = 0; i < firm.plans.length; i++) if (firm.plans[i].id === id) return firm.plans[i].name;
    }
    return "Custom numbers";
  }

  function fillFirmSelect() {
    var sel = $("prop-firm");
    if (!sel) return;
    var current = sel.value;
    if (PROP_CATALOG && PROP_CATALOG.firms && PROP_CATALOG.firms.length) {
      var html = "";
      PROP_CATALOG.firms.forEach(function (firm) {
        html += "<option value=\"" + esc(firm.id) + "\">" + esc(firm.name || firm.id) + "</option>";
      });
      html += "<option value=\"custom\">Custom</option>";
      sel.innerHTML = html;
      var alias = FIRM_ALIAS[current] || current;
      if (alias && optionExists(sel, alias)) sel.value = alias;
      else if (current && optionExists(sel, current)) sel.value = current;
      else sel.value = "custom";
      return;
    }
    if (sel.options.length) return;
    sel.innerHTML = engine.PROP_FIRMS.map(function (firm) {
      return "<option value=\"" + esc(firm.id) + "\">" + esc(firm.label) + "</option>";
    }).join("");
  }

  function fillPlanSelect(firm, selected) {
    var sel = $("prop-plan");
    var planLabel = $("prop-plan-label");
    var sizeLabel = $("prop-size-label");
    if (!sel) return;
    var cat = catalogFirm(firm);
    if (cat) {
      var plans = orderedPlans(cat);
      sel.innerHTML = plans.map(function (plan) {
        return "<option value=\"" + esc(plan.id) + "\">" + esc(planLabelText(plan)) + "</option>";
      }).join("") + "<option value=\"custom\">Custom numbers</option>";
      if (selected && optionExists(sel, selected)) sel.value = selected;
      else if (!selected && plans[0]) sel.value = plans[0].id;
      else sel.value = "custom";
      if (planLabel) planLabel.hidden = !(engine.planChooserVisible && engine.planChooserVisible(plans.length));
      if (sizeLabel) sizeLabel.hidden = sel.value === "custom";
      fillSizeOptions("prop");
      return;
    }
    if (planLabel) planLabel.hidden = false;
    if (sizeLabel) sizeLabel.hidden = true;
    var list = firm === "custom" ? [] : engine.PROP_PLANS.filter(function (plan) { return plan.firm === firm; });
    var html = list.map(function (plan) {
      return "<option value=\"" + esc(plan.id) + "\">" + esc(plan.label) + "</option>";
    }).join("");
    html += "<option value=\"custom\">Custom numbers</option>";
    sel.innerHTML = html;
    var known = selected === "custom" || list.some(function (plan) { return plan.id === selected; });
    sel.value = known ? selected : (list[0] ? list[0].id : "custom");
  }

  function unlockPropFields() {
    ["prop-dll", "prop-target", "prop-loss"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      if (el.classList.contains("is-unoffered") || el.value === "Not offered") el.value = "0";
      el.disabled = false;
      el.readOnly = false;
      el.classList.remove("is-unoffered");
      if (el.type === "text") el.type = "number";
    });
    var dd = $("prop-dd-type");
    if (dd) {
      dd.disabled = false;
      dd.classList.remove("is-unoffered");
    }
  }

  function lockPropFromSize(size) {
    if (!size || !engine.catalogFieldLocks) {
      unlockPropFields();
      return;
    }
    var locks = engine.catalogFieldLocks(size);
    paintMoneyLock("prop-dll", locks.dailyLoss);
    paintMoneyLock("prop-target", locks.profitTarget);
    paintMoneyLock("prop-loss", locks.maxDrawdown);
    paintDrawdownLock("prop", locks.drawdown);
  }

  function applyCatalogToProp() {
    var picked = selectedSize("prop");
    if (!picked) return;
    var size = picked.size;
    var locks = engine.catalogFieldLocks(size);
    var enabled = $("prop-on") && $("prop-on").checked;
    var base = S.prop ? engine.copyPlan(S.prop) : engine.defaultProp();
    base.enabled = !!enabled;
    base.firm = ($("prop-firm") && $("prop-firm").value) || "custom";
    var firm = catalogFirm(base.firm);
    base.firmLabel = firm && firm.name ? firm.name : base.firm;
    base.plan = picked.plan.id;
    base.label = sizeOptionText(size);
    base.accountSize = Number(size.accountSize) || 0;
    base.profitTarget = locks.profitTarget.offered ? locks.profitTarget.value : 0;
    base.maxLoss = locks.maxDrawdown.offered ? locks.maxDrawdown.value : 0;
    base.drawdownType = locks.drawdown.value || "eod";
    base.dailyLossLimit = locks.dailyLoss.offered ? locks.dailyLoss.value : 0;
    var parsed = engine.parseEvalConsistency(size.consistency);
    base.consistency = parsed.consistency;
    base.consistencyOf = parsed.consistencyOf;
    base.minDays = size.minDays == null || size.minDays === "" ? 0 : Math.max(0, Number(size.minDays) || 0);
    if (size.maxContracts) {
      base.maxMini = Number(size.maxContracts.minis) || 0;
      base.maxMicro = Number(size.maxContracts.micros) || 0;
    }
    S.prop = base;
    writeProp();
    lockPropFromSize(size);
    syncAccountFromProp();
    renderProp();
  }

  function readProp() {
    if (!$("prop-on") || !$("prop-account")) return;
    S.prop = {
      enabled: $("prop-on").checked,
      firm: $("prop-firm").value || "custom",
      plan: $("prop-plan").value || "custom",
      firmLabel: firmLabel($("prop-firm").value),
      label: planLabel($("prop-plan").value),
      accountSize: Math.max(0, num($("prop-account").value, 0)),
      profitTarget: Math.max(0, num($("prop-target").value, 0)),
      maxLoss: Math.max(0, num($("prop-loss").value, 0)),
      drawdownType: $("prop-dd-type").value || "eod",
      trailLock: $("prop-lock").value || "none",
      trailBuffer: Math.max(0, num($("prop-buffer").value, 0)),
      dailyLossLimit: Math.max(0, num($("prop-dll").value, 0)),
      dailyLossMode: $("prop-dll-mode").value || "soft",
      maxMini: Math.max(0, num($("prop-mini").value, 0)),
      maxMicro: Math.max(0, num($("prop-micro").value, 0)),
      consistency: String($("prop-consistency").value || "").trim() === "" ? null : Math.max(0, num($("prop-consistency").value, 0)) / 100,
      consistencyOf: $("prop-consistency-of").value === "target" ? "target" : "profit",
      minDays: Math.max(0, num($("prop-days").value, 0))
    };
    syncAccountFromProp();
  }

  function writeProp() {
    if (!$("prop-on")) return;
    if (!S.prop) S.prop = engine.defaultProp();
    var p = S.prop;
    $("prop-on").checked = p.enabled === true;
    fillFirmSelect();
    if (document.activeElement !== $("prop-firm")) $("prop-firm").value = p.firm || "custom";
    fillPlanSelect($("prop-firm").value || p.firm, p.plan);
    setField("prop-account", p.accountSize);
    setField("prop-target", p.profitTarget);
    setField("prop-loss", p.maxLoss);
    if (document.activeElement !== $("prop-dd-type")) $("prop-dd-type").value = p.drawdownType || "eod";
    if (document.activeElement !== $("prop-lock")) $("prop-lock").value = p.trailLock || "none";
    setField("prop-buffer", p.trailBuffer || 0);
    setField("prop-dll", p.dailyLossLimit || 0);
    if (document.activeElement !== $("prop-dll-mode")) $("prop-dll-mode").value = p.dailyLossMode || "soft";
    setField("prop-mini", p.maxMini || 0);
    setField("prop-micro", p.maxMicro || 0);
    setField("prop-consistency", p.consistency == null ? "" : Math.round(p.consistency * 100));
    if (document.activeElement !== $("prop-consistency-of")) $("prop-consistency-of").value = p.consistencyOf || "profit";
    setField("prop-days", p.minDays || 0);
    if ($("prop-plan") && $("prop-plan").value !== "custom" && catalogFirm($("prop-firm") && $("prop-firm").value) && selectedSize("prop")) {
      lockPropFromSize(selectedSize("prop").size);
    } else if (!$("prop-plan") || $("prop-plan").value === "custom" || !catalogFirm($("prop-firm") && $("prop-firm").value)) {
      unlockPropFields();
    }
  }

  function applyPropPlan(id) {
    if (id !== "custom" && catalogFirm($("prop-firm") && $("prop-firm").value) && !engine.propPlan(id)) {
      applyCatalogToProp();
      return;
    }
    unlockPropFields();
    var plan = engine.propPlan(id);
    if (!plan) return;
    var enabled = $("prop-on") && $("prop-on").checked;
    S.prop = engine.copyPlan(plan);
    S.prop.enabled = !!enabled;
    writeProp();
    syncAccountFromProp();
    renderProp();
  }

  function currentPropView() {
    var acct = accountByN(S.selectedAccount);
    if (acct && acct.firm && acct.firm !== "none") return evalAccount(acct);
    var open = 0;
    var openTime = null;
    var cursorTime = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
    if (S.engine && S.engine.position && S.bars[S.cursor]) {
      open = engine.unrealized(S.engine, S.bars[S.cursor]);
      openTime = S.bars[S.cursor].t;
    }
    var opts = engine.copyPlan(S.prop || engine.defaultProp());
    opts.enabled = !!(S.prop && S.prop.enabled);
    opts.openPnl = open;
    opts.openTime = openTime;
    opts.cursorTime = cursorTime;
    return engine.evaluateProp((S.engine && S.engine.trades) || [], opts);
  }

  function renderProp(accountsReviewed) {
    if (!$("prop-status")) return;
    if (!accountsReviewed) reviewAccounts();
    var view = currentPropView();
    var acct = accountByN(S.selectedAccount);
    var status = view.status === "Failed" ? "Blown" : view.status;
    if (acct && (acct.status === "Blown" || acct.status === "Passed")) status = acct.status;
    if (acct && acct.stage === "funded" && status !== "Blown") status = "Funded (Practice)";
    $("prop-balance").textContent = engine.money(view.balance);
    $("prop-distance").textContent = view.distance == null ? "—" : engine.money(view.distance);
    $("prop-daily").textContent = S.prop && S.prop.enabled && S.prop.dailyLossLimit > 0
      ? engine.money(view.dailyLossUsed) + " / " + engine.money(S.prop.dailyLossLimit)
      : (S.prop && S.prop.enabled ? "None" : "—");
    var pct = view.progress == null ? "—" : Math.max(0, view.progress * 100).toFixed(0) + "%";
    $("prop-progress").textContent = pct;
    $("prop-consistency-out").textContent = view.consistency == null ? "—" : (view.consistency * 100).toFixed(0) + "%" + (view.consistencyLimit ? " / " + Math.round(view.consistencyLimit * 100) + "%" : "");
    var consPill = $("prop-consistency-pill");
    if (consPill) {
      var showCons = !!(view.consistencyText && S.prop && S.prop.enabled);
      consPill.hidden = !showCons;
      consPill.textContent = view.consistencyText || "";
      consPill.className = "bt-cons-pill is-" + (view.consistencyState || "none");
    }
    $("prop-status").textContent = status;
    $("prop-detail").textContent = view.detail || "";
    renderEvalChrome();
    renderPropCharges();
    var box = $("prop-status").parentNode;
    box.className = "bt-prop-stat" + (status === "Passed" ? " is-ok" : status === "Blown" ? " is-bad" : view.dailyHit ? " is-warn" : "");
    var dist = $("prop-distance").parentNode;
    dist.className = "bt-prop-stat" + (view.distance != null && view.distance <= 0 ? " is-bad" : "");
  }

  function sessionSummary(trades) {
    var open = 0;
    var openTime = null;
    if (S.engine && S.engine.position && S.bars[S.cursor]) {
      open = engine.unrealized(S.engine, S.bars[S.cursor]);
      openTime = S.bars[S.cursor].t;
    }
    var stats = engine.summarize(trades, { openPnl: open, openTime: openTime });
    var view = currentPropView();
    return {
      symbol: (S.meta && S.meta.symbol) || S.settings.instrument || "",
      datasetName: S.meta ? (S.meta.demo ? "Demo data: BTC" : (S.meta.name || "")) : "",
      rangeStart: S.rangeStart,
      rangeEnd: S.bars[S.cursor] ? S.bars[S.cursor].t : null,
      tf: $("tf").value || S.tf || "1m",
      firm: S.prop && S.prop.enabled ? (S.prop.firmLabel || firmLabel(S.prop.firm)) : "",
      plan: S.prop && S.prop.enabled ? (S.prop.label || planLabel(S.prop.plan)) : "",
      trades: stats.count,
      net: stats.net,
      winRate: stats.winRate,
      profitFactor: stats.profitFactor,
      maxDrawdown: stats.maxDrawdown,
      propStatus: view.status,
      propDetail: view.detail || "",
      replayMs: Math.round(Number(S.replayMs) || 0)
    };
  }

  function shiftIndexFields(row, delta) {
    if (!row || !delta) return row;
    var copy = {};
    Object.keys(row).forEach(function (key) { copy[key] = row[key]; });
    if (copy.entryIndex != null && isFinite(Number(copy.entryIndex))) copy.entryIndex = Number(copy.entryIndex) + delta;
    if (copy.exitIndex != null && isFinite(Number(copy.exitIndex))) copy.exitIndex = Number(copy.exitIndex) + delta;
    return copy;
  }

  function noteDatasetRemap(plan) {
    if (!plan || !plan.remap || !S.meta || !S.meta.id) return;
    var id = String(S.meta.id);
    var next = plan.remap[id];
    if (!next || next === id) return;
    S.savedDatasetId = next;
    S.indexShift = plan.shifts && plan.shifts[id] ? plan.shifts[id] : 0;
  }

  function captureSession() {
    if (!S.meta || !S.sessionId) return null;
    if (!S.createdAt) S.createdAt = new Date().toISOString();
    syncReplayClock(!!(S.playing || S.reversing));
    syncSelectedBook();
    var accounts = snapshotAccounts();
    var trades = S.engine ? S.engine.trades : [];
    var progress = cursorProgress();
    var delta = S.indexShift || 0;
    if (delta) {
      trades = trades.map(function (trade) { return shiftIndexFields(trade, delta); });
      accounts = (accounts || []).map(function (acct) {
        if (!acct || !acct.position) return acct;
        var next = {};
        Object.keys(acct).forEach(function (key) { next[key] = acct[key]; });
        next.position = shiftIndexFields(acct.position, delta);
        return next;
      });
    }
    S.progress = progress;
    return {
      id: S.sessionId,
      name: S.sessionName,
      notes: S.notes || "",
      description: S.description || "",
      symbol: S.symbol || (S.meta && S.meta.symbol) || "",
      start: S.sessionStart,
      end: S.sessionEnd,
      startBalance: S.startBalance,
      status: S.status === "completed" ? "completed" : "active",
      layout: S.layout || null,
      progress: progress,
      last_opened_at: S.lastOpenedAt || new Date().toISOString(),
      createdAt: S.createdAt,
      datasetId: S.savedDatasetId || S.meta.id,
      cursor: (S.cursor || 0) + delta,
      rangeStart: S.rangeStart,
      tf: $("tf").value || S.tf || "1m",
      stepTf: S.stepTf || ($("step-tf") && $("step-tf").value) || "1m",
      speed: Number($("speed").value) || 2,
      vwapOn: chartUi ? chartUi.vwapOn() : S.vwapOn !== false,
      vwapMode: S.vwapMode,
      indicators: chartUi ? chartUi.captureIndicators() : S.studies,
      trades: trades,
      position: delta && S.engine && S.engine.position ? shiftIndexFields(S.engine.position, delta) : (S.engine ? S.engine.position : null),
      settings: S.settings,
      prop: S.prop,
      accounts: accounts,
      selectedAccount: S.selectedAccount || 0,
      drawings: chartUi ? chartUi.exportDrawings() : [],
      summary: sessionSummary(trades),
      tradeCount: trades.length,
      accountCount: accounts.filter(function (acct) { return acct && acct.firm && acct.firm !== "none"; }).length,
      totalSpent: engine.spendBreakdown(accounts).total,
      replayMs: Math.round(Number(S.replayMs) || 0),
      updatedAt: new Date().toISOString()
    };
  }

  function fmtPct(value) {
    return value == null ? "—" : (value * 100).toFixed(1) + "%";
  }

  function fmtPf(value) {
    if (value == null) return "—";
    if (value === Infinity) return "∞";
    return value.toFixed(2);
  }

  function rangeText(session) {
    var summary = session.summary || {};
    var start = summary.rangeStart || session.rangeStart;
    var end = summary.rangeEnd;
    if (!start && !end) return "—";
    if (start && end) return zoneWhen(start) + " – " + zoneWhen(end);
    return zoneWhen(start || end);
  }

  function sessionRow(session) {
    var summary = session.summary || {};
    var status = summary.propStatus || "Off";
    var pill = status === "Passed" ? "ok" : status === "Failed" ? "bad" : status === "Active" ? "warn" : "";
    return {
      name: session.name || "Replay",
      when: (session.createdAt || session.updatedAt || "").slice(0, 10),
      symbol: summary.symbol || "",
      data: summary.datasetName || "",
      range: rangeText(session),
      tf: summary.tf || session.tf || "",
      prop: summary.firm ? (summary.firm + (summary.plan ? " · " + summary.plan : "")) : "Off",
      trades: summary.trades == null ? "—" : String(summary.trades),
      net: summary.net == null ? "—" : engine.money(summary.net),
      win: fmtPct(summary.winRate),
      pf: fmtPf(summary.profitFactor),
      dd: summary.maxDrawdown == null ? "—" : engine.money(summary.maxDrawdown),
      status: status,
      pill: pill,
      detail: summary.propDetail || "",
      notes: session.notes || ""
    };
  }

  function renderSessionTitle() {
    syncRestartButton();
    var el = $("tv-session");
    if (el) el.textContent = S.sessionName || "Replay";
    var name = $("replay-name");
    if (name) name.textContent = S.sessionName || "Replay";
    var bal = $("replay-balance");
    if (!bal) return;
    var acct = accountByN(S.selectedAccount);
    if (acct && acct.firm !== "none") {
      bal.textContent = engine.money(evalAccount(acct).balance);
      return;
    }
    var net = 0;
    var trades = (S.engine && S.engine.trades) || [];
    for (var i = 0; i < trades.length; i++) net += Number(trades[i].pnl) || 0;
    bal.textContent = engine.money((Number(S.startBalance) || 0) + net);
  }

  function renderSessions() {
    var book = store.readSessions();
    var sel = $("session");
    var list = book.sessions.slice().sort(function (a, b) {
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
    if (sel) {
      var html = list.length ? "" : "<option value=\"\">Nothing saved yet</option>";
      list.forEach(function (session) {
        html += "<option value=\"" + esc(session.id) + "\">" + esc(session.name || "Replay") + "</option>";
      });
      sel.innerHTML = html;
      if (S.sessionId) sel.value = S.sessionId;
    }
    renderSideLibrary();
    var exportBtn = $("home-export");
    if (exportBtn) exportBtn.disabled = !list.length;
  }

  function patchSession(id, fn) {
    var book = store.readSessions();
    book.sessions.forEach(function (session) { if (session.id === id) fn(session); });
    store.writeSessions(book);
  }

  function sessionById(id) {
    var found = null;
    store.readSessions().sessions.forEach(function (session) { if (session.id === id) found = session; });
    return found;
  }

  function exportSessionsCsv() {
    var list = store.readSessions().sessions || [];
    if (!list.length) return;
    var lines = ["name,date,symbol,dataset,range_start_et,range_end_et,timeframe,prop_firm,prop_plan,trades,net,win_rate,profit_factor,max_drawdown,prop_result,notes,eval_accounts,eval_spent,latest_firm,latest_status"];
    list.forEach(function (session) {
      var row = sessionRow(session);
      var summary = session.summary || {};
      var evals = engine.summarizeEvals([session]);
      var latest = latestOf((session.accounts || []).filter(function (acct) { return acct && acct.firm && acct.firm !== "none"; }));
      lines.push([
        row.name, row.when, row.symbol, row.data,
        summary.rangeStart ? time.formatEt(summary.rangeStart) : "",
        summary.rangeEnd ? time.formatEt(summary.rangeEnd) : "",
        row.tf, summary.firm || "", summary.plan || "", row.trades,
        summary.net == null ? "" : summary.net,
        summary.winRate == null ? "" : summary.winRate,
        summary.profitFactor == null || summary.profitFactor === Infinity ? "" : summary.profitFactor,
        summary.maxDrawdown == null ? "" : summary.maxDrawdown,
        row.status, row.notes,
        evals.passed + evals.blown + evals.active,
        evals.spent,
        latest ? (latest.firmName || "") : "",
        latest ? latest.status : ""
      ].map(function (value) {
        var text = String(value == null ? "" : value);
        return /[",\n]/.test(text) ? "\"" + text.replace(/"/g, "\"\"") + "\"" : text;
      }).join(","));
    });
    var blob = new Blob([lines.join("\n") + "\n"], { type: "text/csv" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "replay-sessions.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }

  function saveSession() {
    var session = captureSession();
    if (!session) return;
    if (store.isSessionTombstoned && store.isSessionTombstoned(session.id)) return;
    try {
      var book = store.readSessions();
      var idx = -1;
      for (var i = 0; i < book.sessions.length; i++) if (book.sessions[i].id === session.id) idx = i;
      if (idx === -1) book.sessions.push(session);
      else book.sessions[idx] = session;
      if (book.sessions.length > 40) book.sessions = book.sessions.slice(book.sessions.length - 40);
      book.activeId = session.id;
      store.writeSessions(book);
      if (S.waitingSession && S.waitingSession.id === session.id) S.waitingSession = session;
      if (!S.playing && !S.reversing) renderSessions();
    } catch (err) { /* private mode can refuse storage */ }
  }

  function flushSave() {
    if (S.saveTimer) {
      clearTimeout(S.saveTimer);
      S.saveTimer = null;
    }
    saveSession();
  }

  function scheduleSave() {
    if (S.booting) return;
    clearTimeout(S.saveTimer);
    var delay = (S.playing || S.reversing) ? 1000 : 350;
    S.saveTimer = setTimeout(flushSave, delay);
  }

  var storageQueue = [];
  var storageQueued = false;
  function queueStorage(fn) {
    storageQueue.push(fn);
    if (storageQueued) return;
    storageQueued = true;
    var arm = function () {
      setTimeout(function () {
        storageQueued = false;
        var batch = storageQueue.splice(0, storageQueue.length);
        for (var i = 0; i < batch.length; i++) {
          try { batch[i](); } catch (err) { /* storage can be full or private */ }
        }
      }, 0);
    };
    if (window.requestAnimationFrame) requestAnimationFrame(arm);
    else arm();
  }

  var chartBusyTimer = 0;
  function showChartBusy() {
    var el = $("chart-busy");
    if (!el) return;
    if (chartBusyTimer) {
      clearTimeout(chartBusyTimer);
      chartBusyTimer = 0;
    }
    el.classList.remove("is-out");
    el.hidden = false;
    el.classList.add("is-on");
  }

  function hideChartBusy() {
    var el = $("chart-busy");
    if (!el || el.hidden) return;
    el.classList.remove("is-on");
    el.classList.add("is-out");
    chartBusyTimer = setTimeout(function () {
      chartBusyTimer = 0;
      if (!el.classList.contains("is-out")) return;
      el.hidden = true;
      el.classList.remove("is-out");
    }, 180);
  }

  function afterFrame(work) {
    var raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    raf(function () {
      setTimeout(work, 0);
    });
  }

  function busyChange(work) {
    showChartBusy();
    afterFrame(function () {
      try { work(); }
      finally {
        if (window.requestAnimationFrame) requestAnimationFrame(hideChartBusy);
        else hideChartBusy();
      }
    });
  }

  function applySessionFields(session, dataset) {
    S.settings = normalizeSettings(session.settings || defaultSettings());
    var sameSession = !!(S.sessionId && String(S.sessionId) === String(session.id));
    S.sessionId = session.id;
    S.sessionName = session.name || "Replay";
    S.notes = session.notes || "";
    S.description = session.description || "";
    S.symbol = session.symbol || (session.summary && session.summary.symbol) || (session.settings && session.settings.instrument) || "";
    S.sessionStart = session.start == null || session.start === "" ? null : Number(session.start);
    S.sessionEnd = session.end == null || session.end === "" ? null : Number(session.end);
    if (S.sessionStart != null && !isFinite(S.sessionStart)) S.sessionStart = null;
    if (S.sessionEnd != null && !isFinite(S.sessionEnd)) S.sessionEnd = null;
    S.startBalance = session.startBalance != null && session.startBalance !== ""
      ? Number(session.startBalance)
      : ((session.settings && session.settings.account) || S.settings.account || 50000);
    if (!isFinite(S.startBalance)) S.startBalance = 50000;
    S.status = session.status === "completed" ? "completed" : "active";
    S.layout = session.layout || null;
    S.progress = session.progress != null && isFinite(Number(session.progress)) ? Number(session.progress) : 0;
    S.lastOpenedAt = session.last_opened_at || S.lastOpenedAt || new Date().toISOString();
    if (!sameSession) {
      S.replayMs = engine.readReplayMs(session);
      S.replayMark = 0;
    }
    S.createdAt = session.createdAt || session.updatedAt || "";
    S.rangeStart = session.rangeStart || null;
    S.prop = session.prop ? engine.copyPlan(session.prop) : engine.defaultProp();
    S.tf = session.tf || (session.summary && session.summary.tf) || "1m";
    S.stepTf = session.stepTf || S.tf || "1m";
    S.speed = session.speed || 2;
    S.vwapOn = session.vwapOn !== false;
    S.vwapMode = session.vwapMode || (dataset && dataset.demo ? "utc" : "globex");
    S.studies = chartUi ? chartUi.studiesFromSession(session) : (session.indicators || []);
    S.cursor = session.cursor || 0;
    resetEngine();
    S.engine.trades = session.trades || [];
    S.engine.position = session.position || null;
    S.engine.pointValue = S.settings.pointValue;
    S.engine.commission = S.settings.commission;
    loadAccounts(session);
    var selectedAcct = accountByN(S.selectedAccount);
    if (selectedAcct && selectedAcct.firm !== "none") S.prop = propFromAccount(selectedAcct);
    else if (S.accounts.length && !selectedAcct) S.prop = engine.defaultProp();
  }

  function holdForDataset(session) {
    applySessionFields(session, null);
    var summary = session.summary || {};
    S.meta = {
      id: session.datasetId,
      name: summary.datasetName || "",
      symbol: summary.symbol || "",
      source: "",
      demo: session.datasetId === "demo-btcusdt" || summary.datasetName === "Demo data: BTC",
      barMs: null
    };
    S.bars = [];
    S.painted = [];
    S.waitingSession = session;
    ensureChart();
    if (chartUi) {
      chartUi.refreshMeta();
      chartUi.refreshTf();
      chartUi.onDataset(session.datasetId || "");
      if (session.drawings) chartUi.importDrawings(session.drawings);
    }
    if (S.chart) paint(true);
    writeSettings();
    writeProp();
    renderProp();
    renderSessionTitle();
    renderAccountSwitcher();
    renderSessions();
    updateBadge();
    $("data-detail").textContent = "This replay is saved. Load the same file to see the bars. The cursor, trades, settings, and drawings stay with the replay.";
    setStatus(store.missingDatasetPrompt(session));
  }

  function resumeWithDataset(session, dataset) {
    S.waitingSession = null;
    applySessionFields(session, dataset);
    adopt(dataset, false);
    if (chartUi && session.drawings) chartUi.importDrawings(session.drawings);
    writeProp();
    renderProp();
    renderSessions();
    setStatus("Resumed " + (session.name || "replay") + ".");
  }

  function takeWaiting(dataset) {
    var waiting = S.waitingSession;
    if (!waiting || !dataset) return false;
    var anyFile = !waiting.datasetId && S.awaitingData;
    if (!anyFile && String(waiting.datasetId) !== String(dataset.id)) return false;
    if (!waiting.datasetId && !anyFile) return false;
    var startAt = waiting.start == null || waiting.start === "" ? S.sessionStart : Number(waiting.start);
    S.awaitingData = false;
    resumeWithDataset(waiting, dataset);
    if (anyFile) placeCursorAt(startAt);
    return true;
  }

  function resume(session) {
    if (!session) return Promise.resolve();
    S.waitingSession = null;
    var label = (session.summary && session.summary.datasetName) || session.symbol || "saved data";
    var cachedResume = session.rangeStart != null && store.rangeIsCached && store.rangeIsCached(session.datasetId, Number(session.rangeStart), Number(session.rangeStart));
    if (!cachedResume) showDatasetLoading("Loading " + label + "…");
    return sessionWindow(session, false).then(function (dataset) {
      hideDatasetLoading();
      if (!dataset || !dataset.bars || !dataset.bars.length) {
        if (!keepHomeForMissingBars(session)) holdForDataset(session);
        return;
      }
      if (dataset.partial) dataset.alignCursor = true;
      resumeWithDataset(session, dataset);
    }).catch(function () {
      hideDatasetLoading();
      if (!keepHomeForMissingBars(session)) holdForDataset(session);
    });
  }

  function refreshDatasets() {
    return store.listDatasets().then(function (rows) {
      S.datasets = rows || [];
      var html = "<option value=\"\">Saved data</option>";
      S.datasets.forEach(function (row) {
        var label = row.demo ? "Demo data: BTC" : (row.name || "Upload");
        if (!row.demo && row.symbol) label += " · " + row.symbol;
        html += "<option value=\"" + esc(row.id) + "\">" + esc(label) + "</option>";
      });
      $("dataset").innerHTML = html;
      if (S.meta) $("dataset").value = S.meta.id;
      renderSideLibrary();
    }).catch(function () { return null; });
  }

  function klineBars(rows) {
    var seen = {};
    var out = [];
    (rows || []).forEach(function (row) {
      var t = Number(row[0]);
      if (!t || seen[t]) return;
      seen[t] = true;
      out.push({ t: t, o: Number(row[1]), h: Number(row[2]), l: Number(row[3]), c: Number(row[4]), v: Number(row[5]) });
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }

  function fetchKlines(host) {
    var end = Date.now();
    var all = [];
    function page(n) {
      if (n >= 3) return Promise.resolve(all);
      var url = host + "/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=1000&endTime=" + end;
      return fetch(url).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      }).then(function (rows) {
        if (!Array.isArray(rows) || !rows.length) return all;
        end = Number(rows[0][0]) - 1;
        all = rows.concat(all);
        if (rows.length < 1000) return all;
        return page(n + 1);
      });
    }
    return page(0).then(klineBars);
  }

  function fetchDemoBars() {
    var hosts = ["https://data-api.binance.vision", "https://api.binance.com"];
    function attempt(i) {
      if (i >= hosts.length) return Promise.reject(new Error("Binance did not respond"));
      return fetchKlines(hosts[i]).then(function (bars) {
        if (!bars || bars.length < 2) throw new Error("empty");
        return bars;
      }).catch(function () { return attempt(i + 1); });
    }
    return attempt(0);
  }

  function demoDataset(bars) {
    return {
      id: "demo-btcusdt",
      name: "Demo data: BTC",
      symbol: "BTCUSDT",
      source: "binance",
      demo: true,
      barMs: 60000,
      bars: bars,
      savedAt: new Date().toISOString()
    };
  }

  function loadDemo(force) {
    setStatus(force ? "Refreshing demo data: BTC…" : "Loading demo data: BTC…");
    var cached = force ? Promise.resolve(null) : store.getDataset("demo-btcusdt").catch(function () { return null; });
    return cached.then(function (row) {
      if (row && row.bars && row.bars.length > 2 && !force) {
        if (takeWaiting(row)) return refreshDatasets();
        adopt(row, true);
        setStatus("Demo data: BTC. " + row.bars.length.toLocaleString() + " one-minute bars, from this browser.");
        var age = Date.now() - Date.parse(row.savedAt || 0);
        if (!(age >= 0) || age > 18 * 3600000) {
          fetchDemoBars().then(function (bars) { return store.putDataset(demoDataset(bars)); }).catch(function () {});
        }
        return refreshDatasets();
      }
      return fetchDemoBars().then(function (bars) {
        var dataset = demoDataset(bars);
        return store.putDataset(dataset).catch(function () {}).then(function () {
          if (takeWaiting(dataset)) return refreshDatasets();
          adopt(dataset, true);
          setStatus("Demo data: BTC. " + bars.length.toLocaleString() + " one-minute bars from Binance. Not futures data.");
          return refreshDatasets();
        });
      });
    }).catch(function (err) {
      setStatus("Demo data did not load. Upload a CSV, or try again. " + (err && err.message ? err.message : ""));
      showPanel("data");
    });
  }

  function showSymbols(result) {
    var row = $("symbol-row");
    row.hidden = false;
    var sel = $("symbol");
    sel.innerHTML = result.symbols.filter(function (item) { return item.symbol; }).map(function (item) {
      return "<option value=\"" + esc(item.symbol) + "\">" + esc(item.symbol) + " (" + item.count.toLocaleString() + " bars)</option>";
    }).join("");
    showPanel("trades");
  }

  function showMapping(result) {
    var row = $("map-row");
    var fields = ["time", "open", "high", "low", "close", "volume", "symbol"];
    var html = "<p>This file is not a known export. Map the columns.</p><div class=\"bt-map-grid\">";
    fields.forEach(function (field) {
      html += "<label>" + field + "<select data-map=\"" + field + "\"><option value=\"\">Skip</option>";
      result.headers.forEach(function (header, index) {
        html += "<option value=\"" + index + "\">" + esc(header || ("Column " + (index + 1))) + "</option>";
      });
      html += "</select></label>";
    });
    html += "</div><div class=\"bt-actions\"><button type=\"button\" class=\"btn primary\" id=\"apply-map\">Use these columns</button></div>";
    row.innerHTML = html;
    row.hidden = false;
    $("apply-map").addEventListener("click", function () {
      var mapping = {};
      row.querySelectorAll("[data-map]").forEach(function (sel) {
        if (sel.value !== "") mapping[sel.getAttribute("data-map")] = Number(sel.value);
      });
      parseText(S.pendingText, { mapping: mapping, delimiter: result.delimiter });
    });
  }

  function datasetId(name, result, symbol) {
    var first = result.bars[0] ? result.bars[0].t : 0;
    var last = result.bars.length ? result.bars[result.bars.length - 1].t : 0;
    return "ds-" + hash(name + "|" + result.bars.length + "|" + first + "|" + last + "|" + (symbol || ""));
  }

  function applyParse(result, options) {
    if (!result) {
      setStatus("Could not read that file.");
      return;
    }
    if (result.needsMapping) {
      showMapping(result);
      setStatus(result.errors && result.errors[0] ? result.errors[0] : "Map the columns.");
      return;
    }
    if (result.needsSymbol) {
      showSymbols(result);
      setStatus(result.warnings && result.warnings[0] ? result.warnings[0] : "Pick a contract.");
      return;
    }
    if (!result.ok || !result.bars || result.bars.length < 2) {
      setStatus(result.errors && result.errors[0] ? result.errors[0] : "Need at least two bars.");
      return;
    }
    var symbol = (options && options.symbol) || (result.symbols[0] && result.symbols[0].symbol) || "";
    var dataset = {
      id: datasetId(S.pendingName || "upload", result, symbol),
      name: S.pendingName || "Upload",
      symbol: symbol,
      source: result.format,
      barMs: result.barMs,
      bars: result.bars,
      demo: false,
      savedAt: new Date().toISOString()
    };
    var extra = (result.warnings || []).filter(Boolean).join(" ");
    var base = result.bars.length.toLocaleString() + " bars from " + sourceLabel(result.format) + (symbol ? " · " + symbol : "") + (extra ? ". " + extra : ".");
    setStatus("Saving " + (dataset.name || "file") + "…");
    publishParsed(dataset, S.pendingBytes, options && options.mapping).then(function (saved) {
      var next = (saved && saved.dataset) || dataset;
      refreshDatasets();
      renderDatasetLibrary();
      if (saved && saved.quota) setCreateQuota(quotaText(saved));
      watchDatasetSync(saved);
      if (takeWaiting(next)) {
        setStatus(notePublish(saved, "Loaded " + (next.name || "the file") + "."));
        return;
      }
      adopt(next, true);
      setStatus(notePublish(saved, base));
    }).catch(function () {
      store.putDataset(dataset).then(refreshDatasets).catch(function () {});
      if (takeWaiting(dataset)) return;
      adopt(dataset, true);
      setStatus(base);
    });
  }

  function parseBars(text, options, done) {
    var jobs = dataJobs;
    if (jobs && jobs.parse) {
      jobs.parse(text, options).then(function (result) {
        done(null, result);
      }).catch(function (err) {
        try { done(null, window.TscBacktestParse.parse(text, options || {})); }
        catch (err2) { done(err2 || err || new Error("Could not parse that file.")); }
      });
      return;
    }
    try { done(null, window.TscBacktestParse.parse(text, options || {})); }
    catch (err3) { done(err3 || new Error("Could not parse that file.")); }
  }

  function parseText(text, options) {
    setStatus("Parsing…");
    parseBars(text, options, function (err, result) {
      if (err || !result) {
        setStatus("Could not parse that file.");
        return;
      }
      applyParse(result, options || {});
    });
  }

  function onFile(file) {
    if (!file) return;
    if (!S.waitingSession && dirty() && !window.confirm("Load this file? Trades in this replay will be cleared.")) {
      $("file").value = "";
      return;
    }
    setStatus("Reading " + file.name + "…");
    readFileBytes(file).then(function (bytes) {
      S.pendingBytes = bytes;
      S.pendingText = bytesToText(bytes);
      S.pendingName = file.name;
      $("file").value = "";
      parseText(S.pendingText, {});
    }).catch(function () { setStatus("That file could not be read."); });
  }

  function exportCsv() {
    var trades = (S.engine && S.engine.trades) || [];
    if (!trades.length) return;
    var lines = ["time_et,side,contracts,entry,exit,stop,target,pnl,reason,symbol"];
    var symbol = (S.meta && S.meta.symbol) || S.settings.instrument;
    trades.forEach(function (t) {
      lines.push([
        time.formatEt(t.entryTime), t.side, t.contracts, t.entry, t.exit,
        t.stop == null ? "" : t.stop, t.target == null ? "" : t.target, t.pnl, t.reason, symbol
      ].join(","));
    });
    var blob = new Blob([lines.join("\n") + "\n"], { type: "text/csv" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "replay-trades.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }

  function addJournal() {
    var trades = (S.engine && S.engine.trades) || [];
    if (!trades.length || !journal) return;
    var symbol = S.meta && S.meta.symbol ? S.meta.symbol : (S.settings.instrument === "custom" ? "BTCUSDT" : S.settings.instrument);
    var result = journal.addToBrowser(trades, {
      symbol: symbol,
      sessionId: S.sessionId,
      pointValue: S.settings.pointValue
    });
    if (!result.added && !result.ok) {
      setStatus(result.errors && result.errors[0] ? result.errors[0] : "Could not add those trades to the journal.");
      return;
    }
    var msg = result.added
      ? "Added " + result.added + " trade" + (result.added === 1 ? "" : "s") + " to the journal, tagged Backtest."
      : "Those trades are already in the journal.";
    if (result.skipped) msg += " " + result.skipped + " already saved.";
    setStatus(msg);
  }

  function fillSelects() {
    $("tf").innerHTML = engine.TIMEFRAMES.map(function (tf) {
      return "<option value=\"" + tf.id + "\">" + tf.label + "</option>";
    }).join("");
    $("tf").value = "1m";
    refreshStepTf();
    $("instrument").innerHTML = engine.INSTRUMENTS.map(function (item) {
      var suffix = item.id === "custom" ? "" : " · $" + item.pointValue + "/pt";
      return "<option value=\"" + item.id + "\">" + item.label + suffix + "</option>";
    }).join("");
  }

  var workspaceLayout = null;

  var TOOL_IDS = ["order", "bracket", "trades", "openpos", "closed", "results", "prop", "data", "settings"];
  var TOOL_LABELS = {
    order: "Order",
    bracket: "Bracket",
    trades: "Trades",
    openpos: "Open Positions",
    closed: "Closed Positions",
    results: "Results",
    prop: "Prop Rules",
    data: "Data & help",
    settings: "Settings"
  };
  var toolLayout = null;
  var toolHomes = {};
  var toolNodes = {};
  var toolDrag = null;
  var suppressToolClick = false;

  function defaultToolLayout() {
    return {
      side: [{ id: "side-1", tabs: ["order"], active: "order" }],
      bottom: [{ id: "bottom-1", tabs: ["trades", "openpos", "closed", "results", "prop", "data", "settings"], active: "trades" }]
    };
  }

  function defaultCharts() {
    return { open: false, mode: "split", active: "a", tf: "15m", type: "candles", studies: ["volume"] };
  }

  function defaultWorkspace() {
    return {
      slots: { main: "chart", side: "order", bottom: "dock" },
      side: "right",
      sideWidth: 300,
      dockHeight: 208,
      dockClosed: false,
      tools: defaultToolLayout(),
      charts: defaultCharts()
    };
  }

  function workspaceDesktop() {
    return !!(window.matchMedia && window.matchMedia("(min-width: 1024px)").matches);
  }

  function loadWorkspace() {
    var layout = defaultWorkspace();
    try {
      var raw = localStorage.getItem("tsc-bt-workspace");
      if (!raw) return layout;
      var data = JSON.parse(raw);
      var slots = data && data.slots;
      if (!slots) return layout;
      var names = [slots.main, slots.side, slots.bottom];
      if (names.indexOf("chart") < 0 || names.indexOf("order") < 0 || names.indexOf("dock") < 0) return layout;
      if (names[0] === names[1] || names[0] === names[2] || names[1] === names[2]) return layout;
      layout.slots = { main: slots.main, side: slots.side, bottom: slots.bottom };
      layout.side = data.side === "left" ? "left" : "right";
      var sideWidth = Number(data.sideWidth);
      var dockHeight = Number(data.dockHeight);
      if (sideWidth >= 240 && sideWidth <= 900) layout.sideWidth = Math.round(sideWidth);
      if (dockHeight >= 64 && dockHeight <= 700) layout.dockHeight = Math.round(dockHeight);
      layout.dockClosed = data.dockClosed === true && slots.bottom === "dock";
      layout.tools = sanitizeTools(data.tools);
      layout.charts = sanitizeCharts(data.charts);
    } catch (err) { /* keep the default layout */ }
    return layout;
  }

  function sanitizeTools(raw) {
    if (!raw) return defaultToolLayout();
    var seen = {};
    function boxes(list) {
      var out = [];
      (list || []).forEach(function (box) {
        if (!box || !Array.isArray(box.tabs)) return;
        var tabs = [];
        box.tabs.forEach(function (rawId) {
          var id = rawId === "positions" ? "openpos" : rawId;
          if (TOOL_IDS.indexOf(id) === -1 || seen[id]) return;
          seen[id] = true;
          tabs.push(id);
        });
        if (!tabs.length) return;
        out.push({ id: box.id || uid("box"), tabs: tabs, active: tabs.indexOf(box.active) === -1 ? tabs[0] : box.active });
      });
      return out;
    }
    var side = boxes(raw.side);
    var bottom = boxes(raw.bottom);
    if (!side.length && !bottom.length) return defaultToolLayout();
    var layout = { side: side, bottom: bottom };
    if (!seen.closed) {
      var hostBox = null;
      ["bottom", "side"].forEach(function (host) {
        (layout[host] || []).forEach(function (box) {
          if (!hostBox && (box.tabs.indexOf("openpos") !== -1 || box.tabs.indexOf("trades") !== -1)) hostBox = box;
        });
      });
      if (!hostBox && layout.bottom && layout.bottom[0]) hostBox = layout.bottom[0];
      if (hostBox) {
        var at = hostBox.tabs.indexOf("openpos");
        if (at < 0) at = hostBox.tabs.indexOf("trades");
        hostBox.tabs.splice(at + 1, 0, "closed");
      }
    }
    if (!seen.prop) {
      var propHost = null;
      ["bottom", "side"].forEach(function (host) {
        (layout[host] || []).forEach(function (box) {
          if (!propHost && box.tabs.indexOf("results") !== -1) propHost = box;
        });
      });
      if (propHost) {
        var propAt = propHost.tabs.indexOf("results");
        propHost.tabs.splice(propAt + 1, 0, "prop");
      }
    }
    return layout;
  }

  function sanitizeCharts(raw) {
    var charts = defaultCharts();
    if (!raw) return charts;
    charts.open = !!raw.open;
    charts.mode = raw.mode === "tabs" ? "tabs" : "split";
    charts.active = raw.active === "b" ? "b" : "a";
    if (typeof raw.tf === "string" && raw.tf) charts.tf = raw.tf;
    if (typeof raw.type === "string" && raw.type) charts.type = raw.type;
    if (Array.isArray(raw.studies)) {
      charts.studies = raw.studies.filter(function (id) { return id === "volume" || id === "vwap" || id === "ema"; });
    }
    return charts;
  }

  function saveWorkspace() {
    try { localStorage.setItem("tsc-bt-workspace", JSON.stringify(workspaceLayout)); } catch (err) { /* private mode */ }
  }

  function panelByName(name) {
    return document.querySelector("[data-panel=\"" + name + "\"]");
  }

  function slotOfPanel(name) {
    if (!workspaceLayout) return "main";
    if (workspaceLayout.slots.main === name) return "main";
    if (workspaceLayout.slots.side === name) return "side";
    return "bottom";
  }

  function clampWorkspace() {
    var grid = $("bt-workspace-grid");
    if (!grid || !workspaceDesktop() || !workspaceLayout) return;
    var rect = grid.getBoundingClientRect();
    if (rect.width < 400 || rect.height < 280) return;
    var maxSide = Math.max(240, Math.floor(rect.width - 380));
    var maxDock = Math.max(64, Math.floor(rect.height - 220));
    if (workspaceLayout.sideWidth < 240) workspaceLayout.sideWidth = 240;
    if (workspaceLayout.sideWidth > maxSide) workspaceLayout.sideWidth = maxSide;
    if (workspaceLayout.dockHeight < 64) workspaceLayout.dockHeight = 64;
    if (workspaceLayout.dockHeight > maxDock) workspaceLayout.dockHeight = maxDock;
  }

  function clearDropMarks() {
    document.querySelectorAll("[data-panel]").forEach(function (el) {
      el.classList.remove("is-drop", "is-drop-left", "is-drop-right");
    });
  }

  function applyWorkspace() {
    var grid = $("bt-workspace-grid");
    if (!grid) return;
    if (!workspaceLayout) workspaceLayout = loadWorkspace();
    ["chart", "order", "dock"].forEach(function (name) {
      var el = panelByName(name);
      if (!el) return;
      el.style.gridArea = workspaceDesktop() ? slotOfPanel(name) : "";
    });
    var canToggle = workspaceDesktop() && workspaceLayout.slots.bottom === "dock";
    var dockClosed = canToggle && workspaceLayout.dockClosed;
    var dock = $("bt-dock");
    var splitter = $("bt-split-y");
    var toggle = $("workspace-dock-toggle");
    if (dock) dock.hidden = !!dockClosed;
    if (splitter) splitter.hidden = !!dockClosed;
    if (toggle) {
      toggle.hidden = !canToggle;
      toggle.setAttribute("aria-expanded", dockClosed ? "false" : "true");
      toggle.textContent = dockClosed ? "Restore bottom panel" : "Close bottom panel";
    }
    if (!workspaceDesktop()) {
      grid.style.removeProperty("--bt-dock-split");
      grid.style.removeProperty("--bt-side");
      grid.style.removeProperty("--bt-side-col");
      grid.style.removeProperty("--bt-split-col");
      grid.style.removeProperty("--bt-dock");
      grid.classList.remove("is-rail-collapsed");
      grid.removeAttribute("data-side");
      return;
    }
    clampWorkspace();
    grid.dataset.side = workspaceLayout.side;
    grid.style.setProperty("--bt-side", workspaceLayout.sideWidth + "px");
    grid.style.setProperty("--bt-dock", (dockClosed ? 0 : workspaceLayout.dockHeight) + "px");
    grid.style.setProperty("--bt-dock-split", dockClosed ? "0px" : "8px");
    var sideOpen = !railState || railState.open !== false;
    grid.classList.toggle("is-rail-collapsed", !sideOpen);
    grid.style.setProperty("--bt-side-col", (sideOpen ? workspaceLayout.sideWidth : 0) + "px");
    grid.style.setProperty("--bt-split-col", sideOpen ? "8px" : "0px");
  }

  function swapSlots(a, b) {
    var slotA = slotOfPanel(a);
    var slotB = slotOfPanel(b);
    var nameA = workspaceLayout.slots[slotA];
    workspaceLayout.slots[slotA] = workspaceLayout.slots[slotB];
    workspaceLayout.slots[slotB] = nameA;
  }

  function bracketDockedApart() {
    var pane = $("ticket-pane-bracket");
    var ticket = $("ticket");
    return !!(pane && ticket && !ticket.contains(pane));
  }

  function toolNode(id) {
    if (toolNodes[id]) return toolNodes[id];
    var el = id === "order" ? $("ticket") : id === "bracket" ? $("ticket-pane-bracket") : $("panel-" + id);
    if (el) toolNodes[id] = el;
    return toolNodes[id] || null;
  }

  function inTool(toolId, childId) {
    var panel = toolNode(toolId);
    if (panel && panel.querySelector) {
      var found = panel.querySelector("[id='" + childId + "']");
      if (found) return found;
    }
    return $(childId);
  }

  function rememberToolHomes() {
    TOOL_IDS.forEach(function (id) {
      var el = toolNode(id);
      if (!el || toolHomes[id]) return;
      toolHomes[id] = { parent: el.parentNode, next: el.nextSibling };
    });
  }

  function restoreToolHomes() {
    TOOL_IDS.forEach(function (id) {
      var home = toolHomes[id];
      var el = toolNode(id);
      if (!home || !el || !home.parent) return;
      if (home.next && home.next.parentNode === home.parent) home.parent.insertBefore(el, home.next);
      else home.parent.appendChild(el);
    });
  }

  function ensureToolHosts() {
    var side = $("bt-side");
    if (side && !$("tool-host-side")) {
      var host = document.createElement("div");
      host.id = "tool-host-side";
      host.className = "bt-tool-host";
      host.setAttribute("data-host", "side");
      host.setAttribute("data-group", "tool");
      side.insertBefore(host, side.firstChild);
    }
    var dock = $("bt-dock");
    if (dock && !$("tool-host-bottom")) {
      var bottom = document.createElement("div");
      bottom.id = "tool-host-bottom";
      bottom.className = "bt-tool-host";
      bottom.setAttribute("data-host", "bottom");
      bottom.setAttribute("data-group", "tool");
      dock.appendChild(bottom);
    }
  }

  function placedTools() {
    var ids = [];
    if (!toolLayout) return ids;
    ["side", "bottom"].forEach(function (host) {
      (toolLayout[host] || []).forEach(function (box) {
        box.tabs.forEach(function (id) { ids.push(id); });
      });
    });
    return ids;
  }

  function clearToolMarks() {
    document.querySelectorAll(".bt-dockbox").forEach(function (el) {
      el.classList.remove("is-combine", "is-split-left", "is-split-right", "is-split-bottom");
    });
    document.body.classList.remove("bt-drop-reject");
  }

  function renderToolDock() {
    if (!workspaceDesktop() || !workspaceLayout) {
      document.body.classList.remove("bt-dock-tools");
      restoreToolHomes();
      var sideHost = $("tool-host-side");
      var bottomHost = $("tool-host-bottom");
      if (sideHost) sideHost.hidden = true;
      if (bottomHost) bottomHost.hidden = true;
      renderTrades();
      renderPositions();
      return;
    }
    toolLayout = workspaceLayout.tools || defaultToolLayout();
    workspaceLayout.tools = toolLayout;
    rememberToolHomes();
    ensureToolHosts();
    document.body.classList.add("bt-dock-tools");
    var park = $("tool-park");
    if (!park) {
      park = document.createElement("div");
      park.id = "tool-park";
      park.hidden = true;
      document.body.appendChild(park);
    }
    TOOL_IDS.forEach(function (id) {
      var node = toolNode(id);
      if (node) park.appendChild(node);
    });
    ["side", "bottom"].forEach(function (hostName) {
      var host = $("tool-host-" + hostName);
      if (!host) return;
      host.hidden = false;
      while (host.firstChild) host.removeChild(host.firstChild);
      var boxes = toolLayout[hostName] || [];
      if (!boxes.length) {
        host.appendChild(emptyToolBox(hostName));
        return;
      }
      boxes.forEach(function (box) { host.appendChild(buildToolBox(hostName, box)); });
    });
    var active = {};
    ["side", "bottom"].forEach(function (hostName) {
      (toolLayout[hostName] || []).forEach(function (box) { if (box.active) active[box.active] = true; });
    });
    TOOL_IDS.forEach(function (id) {
      var el = toolNode(id);
      if (el) el.hidden = !active[id];
    });
    var old = { trades: "trades", openpos: "openpos", closed: "closed", results: "results", prop: "prop", data: "data", settings: "settings" };
    Object.keys(old).forEach(function (id) {
      var tab = $("tab-" + id);
      if (tab) tab.setAttribute("aria-selected", active[id] ? "true" : "false");
    });
    applyRail();
    renderTrades();
    renderPositions();
    if (active.results) renderStats();
    if (active.prop) renderProp();
    if (active.settings) {
      syncRewindSettings();
      syncBracketCancelSettings();
    }
  }

  function emptyToolBox(hostName) {
    var box = document.createElement("div");
    box.className = "bt-dockbox";
    box.setAttribute("data-dockbox", "empty-" + hostName);
    box.setAttribute("data-group", "tool");
    box.setAttribute("data-host", hostName);
    var bar = document.createElement("div");
    bar.className = "bt-dockbox-bar";
    var add = document.createElement("button");
    add.type = "button";
    add.className = "bt-dock-add";
    add.setAttribute("data-tool-add", "empty-" + hostName);
    add.title = "Add a tool panel";
    add.textContent = "+";
    bar.appendChild(add);
    var menu = document.createElement("div");
    menu.className = "bt-dockbox-menu";
    menu.hidden = true;
    menu.setAttribute("data-tool-menu", "empty-" + hostName);
    box.appendChild(bar);
    box.appendChild(menu);
    return box;
  }

  function buildToolBox(hostName, box) {
    var el = document.createElement("div");
    el.className = "bt-dockbox";
    el.setAttribute("data-dockbox", box.id);
    el.setAttribute("data-group", "tool");
    el.setAttribute("data-host", hostName);
    var bar = document.createElement("div");
    bar.className = "bt-dockbox-bar";
    box.tabs.forEach(function (id) {
      var tab = document.createElement("button");
      tab.type = "button";
      tab.className = "bt-dock-tab" + (id === box.active ? " is-on" : "");
      tab.setAttribute("data-tool-tab", id);
      var label = document.createElement("span");
      label.textContent = TOOL_LABELS[id] || id;
      var closer = document.createElement("span");
      closer.className = "bt-dock-x";
      closer.setAttribute("data-tool-x", id);
      closer.setAttribute("aria-label", "Close " + (TOOL_LABELS[id] || id));
      closer.textContent = "×";
      tab.appendChild(label);
      tab.appendChild(closer);
      bar.appendChild(tab);
    });
    var add = document.createElement("button");
    add.type = "button";
    add.className = "bt-dock-add";
    add.setAttribute("data-tool-add", box.id);
    add.title = "Add a tool panel";
    add.setAttribute("aria-label", "Add a tool panel");
    add.textContent = "+";
    bar.appendChild(add);
    var menu = document.createElement("div");
    menu.className = "bt-dockbox-menu";
    menu.hidden = true;
    menu.setAttribute("data-tool-menu", box.id);
    var body = document.createElement("div");
    body.className = "bt-dockbox-body";
    box.tabs.forEach(function (id) {
      var node = toolNode(id);
      if (node) body.appendChild(node);
    });
    el.appendChild(bar);
    el.appendChild(menu);
    el.appendChild(body);
    return el;
  }

  function removeTool(id, silent) {
    if (!toolLayout) return;
    ["side", "bottom"].forEach(function (host) {
      toolLayout[host] = (toolLayout[host] || []).map(function (box) {
        box.tabs = box.tabs.filter(function (tab) { return tab !== id; });
        if (box.tabs.indexOf(box.active) === -1) box.active = box.tabs[0] || "";
        return box;
      }).filter(function (box) { return box.tabs.length; });
    });
    if (!silent) {
      saveWorkspace();
      renderToolDock();
    }
  }

  function addTool(hostName, boxId, toolId) {
    if (!toolLayout || TOOL_IDS.indexOf(toolId) === -1) return;
    removeTool(toolId, true);
    var boxes = toolLayout[hostName] || [];
    var box = null;
    boxes.forEach(function (item) { if (item.id === boxId) box = item; });
    if (!box) {
      box = { id: uid("box"), tabs: [], active: toolId };
      boxes.push(box);
    }
    if (box.tabs.indexOf(toolId) === -1) box.tabs.push(toolId);
    box.active = toolId;
    toolLayout[hostName] = boxes;
    workspaceLayout.tools = toolLayout;
    if (toolId === "order" || toolId === "bracket") {
      railState.open = true;
      railState.tab = "order";
      rememberRail();
    }
    saveWorkspace();
    renderToolDock();
    if (chartUi && chartUi.fit) chartUi.fit();
  }

  function splitTool(toolId, hostName, boxId, side) {
    if (!toolLayout) return;
    removeTool(toolId, true);
    var created = { id: uid("box"), tabs: [toolId], active: toolId };
    if (side === "bottom" && hostName === "side") {
      toolLayout.bottom = toolLayout.bottom || [];
      toolLayout.bottom.push(created);
    } else {
      var boxes = toolLayout[hostName] || [];
      var index = boxes.length;
      boxes.forEach(function (box, i) { if (box.id === boxId) index = i; });
      boxes.splice(side === "left" ? index : index + 1, 0, created);
      toolLayout[hostName] = boxes;
    }
    workspaceLayout.tools = toolLayout;
    saveWorkspace();
    renderToolDock();
    if (chartUi && chartUi.fit) chartUi.fit();
  }

  function focusTool(id) {
    if (!toolLayout || TOOL_IDS.indexOf(id) === -1) return;
    var found = null;
    ["side", "bottom"].forEach(function (host) {
      (toolLayout[host] || []).forEach(function (box) {
        if (box.tabs.indexOf(id) !== -1) found = { host: host, box: box };
      });
    });
    if (!found) {
      addTool(id === "order" || id === "bracket" ? "side" : "bottom", "", id);
      return;
    }
    found.box.active = id;
    if (id === "order" || id === "bracket") {
      orderTab = id;
      railState.open = true;
      railState.tab = "order";
      rememberRail();
    }
    workspaceLayout.tools = toolLayout;
    saveWorkspace();
    renderToolDock();
  }

  function toggleToolMenu(boxId) {
    var menu = document.querySelector('[data-tool-menu="' + boxId + '"]');
    if (!menu) return;
    var open = menu.hidden;
    document.querySelectorAll(".bt-dockbox-menu").forEach(function (el) { el.hidden = true; });
    if (!open) return;
    var taken = {};
    placedTools().forEach(function (id) { taken[id] = true; });
    var available = TOOL_IDS.filter(function (id) { return !taken[id]; });
    menu.innerHTML = available.length
      ? available.map(function (id) {
        return '<button type="button" data-tool-pick="' + id + '">' + TOOL_LABELS[id] + "</button>";
      }).join("")
      : '<p class="bt-menu-note">Every tool panel is open.</p>';
    menu.hidden = false;
  }

  function markToolDrop(x, y) {
    clearToolMarks();
    if (!toolDrag) return;
    var hit = document.elementFromPoint(x, y);
    if (!hit || !hit.closest) { toolDrag.intent = null; return; }
    var chart = hit.closest("[data-group='chart']");
    var tool = hit.closest("[data-dockbox]");
    if (chart && !tool) {
      document.body.classList.add("bt-drop-reject");
      toolDrag.intent = null;
      return;
    }
    if (!tool) { toolDrag.intent = null; return; }
    var rect = tool.getBoundingClientRect();
    var relX = (x - rect.left) / Math.max(1, rect.width);
    var relY = (y - rect.top) / Math.max(1, rect.height);
    var bar = tool.querySelector(".bt-dockbox-bar");
    var boxId = tool.getAttribute("data-dockbox");
    var host = tool.getAttribute("data-host") || "bottom";
    if ((bar && bar.contains(hit)) || relY < 0.36) {
      tool.classList.add("is-combine");
      toolDrag.intent = { type: "combine", box: boxId, host: host };
      return;
    }
    if (relX < 0.28) {
      tool.classList.add("is-split-left");
      toolDrag.intent = { type: "split", side: "left", box: boxId, host: host };
    } else if (relX > 0.72) {
      tool.classList.add("is-split-right");
      toolDrag.intent = { type: "split", side: "right", box: boxId, host: host };
    } else {
      tool.classList.add("is-split-bottom");
      toolDrag.intent = { type: "split", side: "bottom", box: boxId, host: host };
    }
  }

  function fillChartBControls(charts) {
    var host = $("tf-buttons-b");
    if (host && !host.childNodes.length && engine && engine.TIMEFRAMES) {
      host.innerHTML = engine.TIMEFRAMES.map(function (tf) {
        return '<button type="button" class="bt-tf" data-tf-b="' + tf.id + '">' + tf.label + "</button>";
      }).join("");
    }
    if (host) host.querySelectorAll("[data-tf-b]").forEach(function (btn) {
      var on = btn.getAttribute("data-tf-b") === charts.tf;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var type = $("chart-type-b");
    if (type && !type.options.length) {
      ["candles", "hollow", "bars", "line", "area", "heikin"].forEach(function (id) {
        var opt = document.createElement("option");
        opt.value = id;
        opt.textContent = id.charAt(0).toUpperCase() + id.slice(1);
        type.appendChild(opt);
      });
    }
    if (type && charts.type) type.value = charts.type;
    document.querySelectorAll("[data-extra-ind]").forEach(function (btn) {
      var on = (charts.studies || []).indexOf(btn.getAttribute("data-extra-ind")) !== -1;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function applyChartLayout(opts) {
    if (!workspaceLayout) return;
    var charts = workspaceLayout.charts || defaultCharts();
    workspaceLayout.charts = charts;
    var stage = $("chart-stage");
    var paneA = document.querySelector("[data-chart-pane='a']");
    var paneB = $("chart-pane-b");
    var tabA = document.querySelector("[data-chart-tab='a']");
    var tabB = $("chart-tab-b");
    var layoutBtn = $("chart-layout");
    var tabsMode = charts.open && charts.mode === "tabs";
    if (stage) {
      stage.classList.toggle("is-split", charts.open && !tabsMode);
      stage.classList.toggle("is-tabs", tabsMode);
    }
    if (paneA) paneA.hidden = tabsMode && charts.active === "b";
    if (paneB) paneB.hidden = !charts.open || (tabsMode && charts.active !== "b");
    if (tabB) tabB.hidden = !charts.open;
    if (tabA) tabA.classList.toggle("is-on", !tabsMode || charts.active !== "b");
    if (tabB) tabB.classList.toggle("is-on", tabsMode && charts.active === "b");
    if (layoutBtn) {
      layoutBtn.hidden = !charts.open;
      layoutBtn.textContent = tabsMode ? "Side by side" : "Combine";
    }
    fillChartBControls(charts);
    if (chartUi && chartUi.configureSecondary) chartUi.configureSecondary(charts);
    if (opts && opts.skipPaint) return;
    if (charts.open && chartUi && chartUi.paintSecondary) chartUi.paintSecondary(S.bars, S.cursor);
    if (chartUi && chartUi.fit) chartUi.fit();
  }

  function bindWorkspace() {
    workspaceLayout = loadWorkspace();
    toolLayout = workspaceLayout.tools;
    applyWorkspace();
    renderToolDock();
    applyChartLayout();
    var drag = null;

    function splitterDrag(event, axis) {
      if (!workspaceDesktop()) return;
      var grid = $("bt-workspace-grid");
      if (!grid) return;
      event.preventDefault();
      var splitter = event.currentTarget;
      splitter.classList.add("is-active");
      grid.classList.add("is-split-drag");
      if (splitter.setPointerCapture) splitter.setPointerCapture(event.pointerId);
      function move(ev) {
        var rect = grid.getBoundingClientRect();
        if (axis === "x") {
          var railW = 44;
          var width = workspaceLayout.side === "left" ? (ev.clientX - rect.left) : (rect.right - railW - ev.clientX);
          workspaceLayout.sideWidth = Math.round(width);
        } else {
          workspaceLayout.dockHeight = Math.round(rect.bottom - ev.clientY);
        }
        applyWorkspace();
      }
      function up() {
        splitter.classList.remove("is-active");
        grid.classList.remove("is-split-drag");
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        saveWorkspace();
        if (chartUi && chartUi.fit) chartUi.fit();
      }
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      move(event);
    }

    var splitX = $("bt-split-x");
    var splitY = $("bt-split-y");
    if (splitX) splitX.addEventListener("pointerdown", function (event) { splitterDrag(event, "x"); });
    if (splitY) splitY.addEventListener("pointerdown", function (event) { splitterDrag(event, "y"); });
    var dockToggle = $("workspace-dock-toggle");
    if (dockToggle) dockToggle.addEventListener("click", function () {
      if (!workspaceDesktop() || workspaceLayout.slots.bottom !== "dock") return;
      workspaceLayout.dockClosed = !workspaceLayout.dockClosed;
      if (!workspaceLayout.dockClosed) {
        var defaults = defaultToolLayout().bottom;
        var restored = defaults[0].tabs;
        var previous = workspaceLayout.tools || defaultToolLayout();
        var side = previous.side.map(function (box) {
          var tabs = box.tabs.filter(function (id) { return restored.indexOf(id) === -1; });
          return { id: box.id, tabs: tabs, active: tabs.indexOf(box.active) >= 0 ? box.active : tabs[0] };
        }).filter(function (box) { return box.tabs.length; });
        // Preserve order tools even if they used to share the bottom dock.
        var parked = [];
        previous.bottom.forEach(function (box) {
          box.tabs.forEach(function (id) { if (restored.indexOf(id) < 0) parked.push(id); });
        });
        if (parked.length) {
          if (!side.length) side.push({ id: "side-1", tabs: parked, active: parked[0] });
          else side[0].tabs = side[0].tabs.concat(parked);
        }
        workspaceLayout.tools = { side: side, bottom: defaults };
        workspaceLayout.dockHeight = defaultWorkspace().dockHeight;
        renderToolDock();
      }
      applyWorkspace();
      saveWorkspace();
      if (chartUi && chartUi.fit) chartUi.fit();
    });
    if (splitX) splitX.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      var grow = event.key === "ArrowLeft" ? 16 : -16;
      if (workspaceLayout.side === "left") grow = -grow;
      workspaceLayout.sideWidth += grow;
      applyWorkspace();
      saveWorkspace();
    });
    if (splitY) splitY.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      workspaceLayout.dockHeight += event.key === "ArrowUp" ? 16 : -16;
      applyWorkspace();
      saveWorkspace();
    });

    document.querySelectorAll(".bt-grip").forEach(function (grip) {
      grip.addEventListener("pointerdown", function (event) {
        if (!workspaceDesktop()) return;
        event.preventDefault();
        drag = { name: grip.getAttribute("data-grip"), x: event.clientX, y: event.clientY, moved: false, pointerId: event.pointerId };
        if (grip.setPointerCapture) grip.setPointerCapture(event.pointerId);
      });
      grip.addEventListener("pointermove", function (event) {
        if (!drag || drag.pointerId !== event.pointerId) return;
        if (!drag.moved && Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) < 4) return;
        drag.moved = true;
        document.body.classList.add("bt-layout-drag");
        clearDropMarks();
        var hit = document.elementFromPoint(event.clientX, event.clientY);
        var panel = hit && hit.closest ? hit.closest("[data-panel]") : null;
        if (!panel || panel.getAttribute("data-panel") === drag.name) return;
        var targetName = panel.getAttribute("data-panel");
        if (slotOfPanel(drag.name) === "side" && slotOfPanel(targetName) === "main") {
          var rect = panel.getBoundingClientRect();
          var ratio = (event.clientX - rect.left) / Math.max(1, rect.width);
          if (ratio < 0.28) { panel.classList.add("is-drop-left"); return; }
          if (ratio > 0.72) { panel.classList.add("is-drop-right"); return; }
        }
        panel.classList.add("is-drop");
      });
      grip.addEventListener("pointerup", function (event) {
        if (!drag || drag.pointerId !== event.pointerId) return;
        var moved = drag.moved;
        var name = drag.name;
        drag = null;
        document.body.classList.remove("bt-layout-drag");
        if (!moved) { clearDropMarks(); return; }
        var edgeLeft = !!document.querySelector(".is-drop-left");
        var edgeRight = !!document.querySelector(".is-drop-right");
        var hit = document.elementFromPoint(event.clientX, event.clientY);
        var panel = hit && hit.closest ? hit.closest("[data-panel]") : null;
        clearDropMarks();
        if ((edgeLeft || edgeRight) && slotOfPanel(name) === "side") {
          workspaceLayout.side = edgeLeft ? "left" : "right";
          applyWorkspace();
          saveWorkspace();
          return;
        }
        if (!panel) return;
        var targetName = panel.getAttribute("data-panel");
        if (!targetName || targetName === name) return;
        if ((name === "chart") !== (targetName === "chart")) return;
        swapSlots(name, targetName);
        applyWorkspace();
        saveWorkspace();
      });
    });

    if ($("layout-reset")) $("layout-reset").addEventListener("click", function () {
      workspaceLayout = defaultWorkspace();
      toolLayout = workspaceLayout.tools;
      try { localStorage.removeItem("tsc-bt-workspace"); } catch (err) { /* ignore */ }
      applyWorkspace();
      renderToolDock();
      applyChartLayout();
    });
    window.addEventListener("resize", function () {
      placeJumpPop();
      placeAccountPanel();
      applyWorkspace();
      syncMobileReplay();
      if (chartUi && chartUi.fit) chartUi.fit();
    });
    document.addEventListener("pointerdown", function (event) {
      if (!event.target || !event.target.closest) return;
      if (event.target.closest("[data-tool-x]") || event.target.closest("[data-tool-add]")) return;
      var tab = event.target.closest("[data-tool-tab]");
      if (!tab || !workspaceDesktop()) return;
      toolDrag = { id: tab.getAttribute("data-tool-tab"), x: event.clientX, y: event.clientY, moved: false, pointerId: event.pointerId, intent: null };
    });
    document.addEventListener("pointermove", function (event) {
      if (!toolDrag || toolDrag.pointerId !== event.pointerId) return;
      if (!toolDrag.moved && Math.abs(event.clientX - toolDrag.x) + Math.abs(event.clientY - toolDrag.y) < 6) return;
      toolDrag.moved = true;
      markToolDrop(event.clientX, event.clientY);
    });
    document.addEventListener("pointerup", function (event) {
      if (!toolDrag || toolDrag.pointerId !== event.pointerId) return;
      var drag = toolDrag;
      toolDrag = null;
      clearToolMarks();
      if (!drag.moved || !drag.intent) return;
      suppressToolClick = true;
      if (drag.intent.type === "split") splitTool(drag.id, drag.intent.host, drag.intent.box, drag.intent.side);
      else if (drag.intent.box && drag.intent.box.indexOf("empty-") === 0) addTool(drag.intent.host, "", drag.id);
      else addTool(drag.intent.host, drag.intent.box, drag.id);
    });
    document.addEventListener("click", function (event) {
      if (suppressToolClick) { suppressToolClick = false; return; }
      if (!event.target || !event.target.closest) return;
      var closer = event.target.closest("[data-tool-x]");
      if (closer) {
        event.preventDefault();
        event.stopPropagation();
        removeTool(closer.getAttribute("data-tool-x"));
        return;
      }
      var add = event.target.closest("[data-tool-add]");
      if (add) {
        event.preventDefault();
        event.stopPropagation();
        toggleToolMenu(add.getAttribute("data-tool-add"));
        return;
      }
      var pick = event.target.closest("[data-tool-pick]");
      if (pick) {
        var menu = pick.closest("[data-tool-menu]");
        var boxId = menu ? menu.getAttribute("data-tool-menu") : "";
        var host = "bottom";
        if (boxId.indexOf("empty-") === 0) host = boxId.replace("empty-", "");
        else ["side", "bottom"].forEach(function (name) {
          (toolLayout[name] || []).forEach(function (box) { if (box.id === boxId) host = name; });
        });
        addTool(host, boxId.indexOf("empty-") === 0 ? "" : boxId, pick.getAttribute("data-tool-pick"));
        return;
      }
      if (!event.target.closest(".bt-dockbox-menu") && !event.target.closest("[data-tool-add]")) {
        document.querySelectorAll(".bt-dockbox-menu").forEach(function (el) { el.hidden = true; });
      }
      var tab = event.target.closest("[data-tool-tab]");
      if (tab) focusTool(tab.getAttribute("data-tool-tab"));
    });
  }

  function bracketOn() {
    var pick = $("order-bracket") || $("bracket-enabled");
    if (pick) return pick.value !== "off";
    return !S.settings || S.settings.bracketOn !== false;
  }

  function applyBracketEnabled(value) {
    var next = value === "off" ? "off" : "on";
    ["order-bracket", "bracket-enabled"].forEach(function (id) {
      var el = $(id);
      if (el && el.value !== next) el.value = next;
    });
    if (S.settings) S.settings.bracketOn = next === "on";
    renderTicket();
    scheduleSave();
  }

  function readOrderTabs() {
    var hidden = ["bracket"];
    var active = "order";
    try {
      var raw = JSON.parse(localStorage.getItem(OTAB_KEY) || "");
      var knownActive = raw && OTABS.some(function (tab) { return tab.id === raw.active; });
      if (raw && knownActive) {
        active = raw.active;
        if (Array.isArray(raw.hidden)) {
          hidden = raw.hidden.filter(function (id) {
            return OTABS.some(function (tab) { return tab.id === id; });
          });
        }
      }
    } catch (err) { /* defaults */ }
    if (hidden.indexOf("order") !== -1 && hidden.length >= OTABS.length) hidden = ["bracket"];
    if (hidden.indexOf(active) !== -1) active = "order";
    if (!OTABS.some(function (tab) { return tab.id === active; })) active = "order";
    return { hidden: hidden, active: active };
  }

  function writeOrderTabs(state) {
    try { localStorage.setItem(OTAB_KEY, JSON.stringify({ hidden: state.hidden, active: state.active })); } catch (err) { /* private mode */ }
  }

  function closeOrderAddMenu() {
    var menu = $("otype-add-menu");
    var btn = $("otype-add");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function renderOrderTabs() {
    var host = $("otype-tabs");
    if (!host) return;
    var state = readOrderTabs();
    host.innerHTML = OTABS.filter(function (tab) {
      return state.hidden.indexOf(tab.id) === -1;
    }).map(function (tab) {
      var on = tab.id === orderTab;
      return '<span class="bt-otab">' +
        '<button type="button" role="tab" data-otype="' + tab.id + '" aria-selected="' + (on ? "true" : "false") + '">' + tab.label + "</button>" +
        '<button type="button" class="bt-otab-x" data-hide-tab="' + tab.id + '" aria-label="Hide ' + tab.label + ' tab">×</button>' +
        "</span>";
    }).join("");
    var menu = $("otype-add-menu");
    if (!menu) return;
    var hiddenTabs = OTABS.filter(function (tab) { return state.hidden.indexOf(tab.id) !== -1; });
    menu.innerHTML = hiddenTabs.length
      ? hiddenTabs.map(function (tab) {
        return '<button type="button" role="menuitem" data-add-tab="' + tab.id + '">Add ' + tab.label + "</button>";
      }).join("")
      : '<p class="bt-menu-note">All tabs are visible.</p>';
  }

  function selectOrderTab(id) {
    if (!OTABS.some(function (tab) { return tab.id === id; })) return;
    if (workspaceDesktop() && toolLayout) {
      focusTool(id);
      closeOrderAddMenu();
      return;
    }
    var state = readOrderTabs();
    if (state.hidden.indexOf(id) !== -1) return;
    state.active = id;
    writeOrderTabs(state);
    orderTab = id;
    if (id === "bracket") bracketOpen = true;
    closeOrderAddMenu();
    renderOrderTabs();
    renderTicket();
  }

  function hideOrderTab(id) {
    var state = readOrderTabs();
    if (state.hidden.indexOf(id) === -1) state.hidden.push(id);
    if (state.hidden.length >= OTABS.length) {
      writeOrderTabs(state);
      orderTab = "";
      var orderPane = $("ticket-pane-order");
      var bracketPane = $("ticket-pane-bracket");
      if (orderPane) orderPane.hidden = true;
      if (bracketPane) bracketPane.hidden = true;
      renderOrderTabs();
      return;
    }
    if (state.active === id || orderTab === id) {
      state.active = OTABS[0].id;
      for (var i = 0; i < OTABS.length; i++) {
        if (state.hidden.indexOf(OTABS[i].id) === -1) { state.active = OTABS[i].id; break; }
      }
    }
    writeOrderTabs(state);
    selectOrderTab(state.active);
  }

  function showOrderTab(id) {
    var state = readOrderTabs();
    state.hidden = state.hidden.filter(function (item) { return item !== id; });
    state.active = id;
    writeOrderTabs(state);
    closeOrderAddMenu();
    selectOrderTab(id);
  }

  function toggleOrderAddMenu() {
    var menu = $("otype-add-menu");
    var btn = $("otype-add");
    if (!menu || !btn) return;
    var open = !!menu.hidden;
    if (open) renderOrderTabs();
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function setBracketMode(dollars) {
    readSettings();
    var unit = dollars ? "usd" : "pts";
    S.settings.stopUnit = unit;
    S.settings.targetUnit = unit;
    setField("stop-dist", inputFromPoints(S.settings.stopDist, unit));
    setField("target-dist", inputFromPoints(S.settings.targetDist, unit));
    readSettings();
    if (S.engine && S.engine.position) applyBracket();
    renderTicket();
    scheduleSave();
  }

  function readSavedTheme() {
    try { return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light"; } catch (err) { return "light"; }
  }

  function applySavedTheme(mode) {
    var dark = mode === "dark";
    var root = document.documentElement;
    root.setAttribute("data-theme", dark ? "dark" : "light");
    root.style.colorScheme = dark ? "dark" : "light";
    root.style.backgroundColor = dark ? "#101418" : "#f4f6f8";
    try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch (err) { /* private mode */ }
    if ($("theme-light")) $("theme-light").setAttribute("aria-pressed", dark ? "false" : "true");
    if ($("theme-dark")) $("theme-dark").setAttribute("aria-pressed", dark ? "true" : "false");
    document.querySelectorAll("[data-theme-choice]").forEach(function (btn) {
      var on = btn.getAttribute("data-theme-choice") === (dark ? "dark" : "light");
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#101418" : "#ffffff");
    if (chartUi && chartUi.applyTheme) chartUi.applyTheme();
  }

  function sessionRangeDates() {
    var api = dbApi();
    if (!api || !S.bars.length) return null;
    var start = api.utcDay(S.bars[0].t);
    var end = api.utcDay(S.bars[S.bars.length - 1].t);
    if (!api.validDate(start) || !api.validDate(end) || end < start) return null;
    return { start: start, end: end };
  }

  function switchRange() {
    var api = dbApi();
    var start = $("switch-start") && $("switch-start").value;
    var end = $("switch-end") && $("switch-end").value;
    if (start > todayIso()) start = todayIso();
    if (end > todayIso()) end = todayIso();
    if (api && api.validDate(start) && api.validDate(end) && end >= start) return { start: start, end: end };
    return sessionRangeDates();
  }

  function setSwitchCost(text, hide) {
    var el = $("switch-cost");
    if (!el) return;
    el.hidden = !!hide || !text;
    el.textContent = text || "";
    el.classList.toggle("is-price", !!text && text.indexOf("$") !== -1);
  }

  function setSwitchError(text) {
    var el = $("switch-error");
    if (el) el.textContent = text || "";
  }

  function switchFetchReady() {
    var api = dbApi();
    var root = api && $("switch-symbol") ? api.rootOf($("switch-symbol").value) : "";
    var range = switchRange();
    var plan = S.switchPlan;
    if (!root || !range || !plan) return false;
    if (!plan.gaps || !plan.gaps.length) return true;
    return !!readDbKey();
  }

  function paintSwitchFetch() {
    var btn = $("switch-fetch");
    if (!btn) return;
    if (S.switchBusy) {
      btn.disabled = true;
      btn.textContent = "Fetching…";
      return;
    }
    btn.textContent = "Fetch";
    btn.disabled = !switchFetchReady();
  }

  function switchChartDataset(dataset) {
    if (!dataset || !dataset.bars || dataset.bars.length < 2) throw new Error("That dataset has no bars.");
    var stamp = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
    var tf = S.tf || ($("tf") && $("tf").value) || "1m";
    var step = S.stepTf || tf;
    var balance = S.startBalance;
    var sessionId = S.sessionId;
    var sessionName = S.sessionName;
    var notes = S.notes;
    var prop = S.prop;
    var accounts = S.accounts;
    var books = S.books;
    var engineState = S.engine;
    adopt(dataset, false);
    S.tf = tf;
    S.stepTf = step;
    S.startBalance = balance;
    S.sessionId = sessionId;
    S.sessionName = sessionName;
    S.notes = notes;
    S.prop = prop;
    S.accounts = accounts;
    S.books = books;
    S.engine = engineState;
    S.symbol = dataset.symbol || S.symbol;
    if ($("tf")) $("tf").value = tf;
    if ($("step-tf")) $("step-tf").value = step;
    if (chartUi) chartUi.refreshTf();
    var preset = presetForSymbol(dataset.symbol);
    if (preset) {
      S.settings.instrument = preset;
      var inst = instrumentById(preset);
      if (inst && inst.pointValue) {
        S.settings.pointValue = inst.pointValue;
        if (S.engine) S.engine.pointValue = inst.pointValue;
      }
    }
    writeSettings();
    if (stamp != null && S.bars.length && engine.indexAtOrAfter) {
      var idx = engine.indexAtOrAfter(S.bars, Number(stamp));
      if (idx < 0) idx = S.bars.length - 1;
      var limit = endLimitIndex();
      if (idx > limit) idx = limit;
      S.cursor = Math.max(0, idx);
    }
    S.painted = [];
    paint(true);
    renderLive();
    scheduleSave();
    if (chartUi) chartUi.refreshMeta();
    setStatus("Switched to " + (dataset.symbol || "the new symbol") + ". Account and balance stayed the same.");
  }

  function renderSwitchSaved() {
    var list = $("switch-saved");
    var empty = $("switch-saved-empty");
    if (!list || !store.libraryDatasets) return Promise.resolve();
    return store.libraryDatasets().then(function (rows) {
      var items = rows || [];
      if (!items.length) {
        list.innerHTML = "";
        if (empty) empty.hidden = false;
        return;
      }
      if (empty) empty.hidden = true;
      list.innerHTML = items.map(function (row) {
        var range = datasetRangeLabel(row);
        var place = datasetPlace(row);
        var meta = (range ? range + " · " : "") + "$0 instant";
        return '<li class="bt-library-item"><button type="button" class="bt-library-pick" data-switch-dataset="' + esc(row.id) + '" data-availability="' + esc(place.id) + '">' +
          '<span class="bt-library-symbol">' + esc(row.symbol || "CSV") + "</span>" +
          '<span class="bt-library-name">' + esc(row.filename || row.name || "Saved data") + "</span>" +
          '<span class="bt-library-meta">' + datasetPlaceHtml(place) + (meta ? " · " + esc(meta) : "") + "</span></button></li>";
      }).join("");
    }).catch(function () { if (empty) empty.hidden = false; });
  }

  function renderSwitchSuggest(query) {
    var list = $("switch-suggest");
    var input = $("switch-symbol");
    var api = dbApi();
    if (!list || !input || !api) return;
    var items = api.suggestions(query);
    if (!items.length) {
      list.hidden = true;
      list.innerHTML = "";
      input.setAttribute("aria-expanded", "false");
      return;
    }
    list.innerHTML = items.map(function (item) {
      return '<li role="presentation"><button type="button" role="option" data-switch-root="' + esc(item.root) + '">' +
        '<span class="bt-db-root">' + esc(item.root) + "</span>" +
        '<span class="bt-db-name">' + esc(item.name) + "</span>" +
        '<span class="bt-db-cont">' + esc(item.root) + ".v.0</span></button></li>";
    }).join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function refreshSwitchQuote() {
    var api = dbApi();
    var input = $("switch-symbol");
    if (!api || !input) return;
    var gen = (S.switchGen || 0) + 1;
    S.switchGen = gen;
    var root = api.rootOf(input.value);
    var range = switchRange();
    S.switchPlan = null;
    S.switchCost = null;
    var map = $("switch-map");
    if (map) map.textContent = root ? ("GLBX.MDP3 · " + root + ".v.0 · continuous · ohlcv-1m") : "Type a CME root such as MNQ, ES, or CL.";
    setSwitchError("");
    paintSwitchFetch();
    if (!root || !range) {
      setSwitchCost(range ? "Enter a CME root such as MNQ." : "Load a replay before switching symbols.", false);
      return;
    }
    setSwitchCost("Checking your saved library…", false);
    planFromLibrary(root, range.start, range.end).then(function (plan) {
      if (gen !== S.switchGen) return;
      S.switchPlan = plan;
      if (!plan.gaps.length) {
        S.switchCost = 0;
        setSwitchCost("Saved data covers this range · $0", false);
        paintSwitchFetch();
        return;
      }
      var key = readDbKey();
      syncSwitchKeyForm();
      if (!key) {
        setSwitchCost("Enter your Databento API key below to preview the cost.", false);
        paintSwitchFetch();
        return;
      }
      setSwitchCost("Checking cost…", false);
      paintSwitchFetch();
      return quoteGapCost(root, range.start, range.end, plan, key).then(function (cost) {
        if (gen !== S.switchGen) return;
        S.switchCost = cost;
        var text = plan.covers.length ? api.gapCostNotice(plan.gaps, cost) : ("Estimated cost: " + api.formatUsd(cost));
        setSwitchCost(text, false);
        paintSwitchFetch();
      });
    }).catch(function (err) {
      if (gen !== S.switchGen) return;
      S.switchCost = null;
      if (!S.switchPlan && root && range) {
        S.switchPlan = { gaps: [{ start: range.start, end: range.end }], covers: [] };
      }
      setSwitchCost("", true);
      setSwitchError(err && err.message ? err.message : "Could not check the Databento cost.");
      syncSwitchKeyForm();
      paintSwitchFetch();
    });
  }

  function buildSwitchedDataset(sets, parsed, root, range, cost) {
    var api = dbApi();
    var groups = [];
    var barMs = null;
    (sets || []).forEach(function (dataset) {
      groups.push(dataset.bars);
      if (!barMs && dataset.barMs) barMs = dataset.barMs;
    });
    (parsed || []).forEach(function (result) {
      groups.push(result.bars);
      if (!barMs && result.barMs) barMs = result.barMs;
    });
    var bars = api.mergeBars(groups);
    if (!bars || bars.length < 2) return Promise.reject(new Error("Need at least two bars."));
    if (sets && sets.length === 1 && !(parsed && parsed.length)) {
      if (cost > 0) spendCredits(cost);
      return Promise.resolve(sets[0]);
    }
    var fileName = api.mergedFilename(root, bars[0].t, bars[bars.length - 1].t);
    if (!fileName) fileName = root + ".v.0 " + range.start + " to " + range.end + ".csv";
    var dataset = {
      id: datasetId(fileName, { bars: bars }, root),
      name: fileName,
      symbol: root,
      source: "databento",
      barMs: barMs,
      bars: bars,
      demo: false,
      savedAt: new Date().toISOString()
    };
    return publishParsed(dataset, null, null).then(function (saved) {
      if (cost > 0) spendCredits(cost);
      return (saved && saved.dataset) || dataset;
    });
  }

  function runSymbolSwitch() {
    if (S.switchBusy) return;
    var api = dbApi();
    var range = switchRange();
    var root = api ? api.rootOf($("switch-symbol").value) : "";
    if (!root || !range) {
      setSwitchError("Load a replay and enter a CME symbol first.");
      return;
    }
    if (!S.switchPlan) {
      setSwitchError("Still checking saved data for this symbol.");
      refreshSwitchQuote();
      return;
    }
    var plan = S.switchPlan;
    var key = readDbKey();
    if (plan.gaps.length && !key) {
      setSwitchError("Save your Databento API key to fetch this range.");
      syncSwitchKeyForm();
      return;
    }
    S.switchBusy = true;
    paintSwitchFetch();
    setSwitchError("");
    var priced = !plan.gaps.length
      ? Promise.resolve(0)
      : (S.switchCost != null && isFinite(Number(S.switchCost))
        ? Promise.resolve(Number(S.switchCost))
        : quoteGapCost(root, range.start, range.end, plan, key));
    var work = priced.then(function (cost) {
      S.switchCost = Number(cost) || 0;
      if (!plan.gaps.length) {
        return loadSavedSets(plan.covers).then(function (sets) { return buildSwitchedDataset(sets, [], root, range, 0); });
      }
      return fetchGapCsvs(root, plan.gaps, key).then(function (csvs) {
        return Promise.all(csvs.map(function (csv) { return parseCsvBars(csv, root); })).then(function (parsed) {
          return loadSavedSets(plan.covers).then(function (sets) {
            return buildSwitchedDataset(sets, parsed, root, range, S.switchCost);
          });
        });
      });
    });
    work.then(function (dataset) {
      switchChartDataset(dataset);
      S.switchBusy = false;
      paintSwitchFetch();
      closeSymbolSwitch();
    }).catch(function (err) {
      S.switchBusy = false;
      paintSwitchFetch();
      setSwitchError(err && err.message ? err.message : "Could not switch symbols.");
    });
  }

  function openSymbolSwitch() {
    var dialog = $("symbol-dialog");
    if (!dialog) return;
    var range = sessionRangeDates();
    if ($("switch-start") && range) $("switch-start").value = range.start;
    if ($("switch-end") && range) $("switch-end").value = range.end;
    var label = $("switch-range");
    if (label) {
      label.textContent = range
        ? ("Same eval, account, balance, and " + (S.tf || "1m") + " timeframe.")
        : "Load a replay before switching symbols.";
    }
    var input = $("switch-symbol");
    var api = dbApi();
    var current = api && S.meta ? (api.rootOf(S.meta.symbol) || "") : "";
    if (input && document.activeElement !== input && current) input.value = current;
    var quickValue = input ? String(input.value || "").trim().toUpperCase() : "";
    document.querySelectorAll("[data-switch-quick]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-switch-quick") === quickValue ? "true" : "false");
    });
    setSwitchError("");
    S.switchCost = null;
    S.switchPlan = null;
    S.switchBusy = false;
    syncSwitchKeyForm();
    paintSwitchFetch();
    renderSwitchSaved();
    if (dialog.showModal && !dialog.open) dialog.showModal();
    refreshSwitchQuote();
  }

  function closeSymbolSwitch() {
    var dialog = $("symbol-dialog");
    var list = $("switch-suggest");
    if (list) list.hidden = true;
    if (dialog && dialog.open && dialog.close) dialog.close();
  }

  var HIST_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var histCal = { id: "", year: 0, month: 1, anchor: null, pop: null, monthsOpen: false };

  function todayParts() {
    var now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }

  function isoFromParts(y, m, d) {
    return y + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d;
  }

  function todayIso() {
    var p = todayParts();
    return isoFromParts(p.year, p.month, p.day);
  }

  function clampHistDate(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
    if (!match) return "";
    var y = Number(match[1]);
    var m = Number(match[2]);
    var d = Number(match[3]);
    if (m < 1 || m > 12) return "";
    var dim = new Date(y, m, 0).getDate();
    if (d < 1 || d > dim) return "";
    var today = todayParts();
    if (y > today.year || (y === today.year && (m > today.month || (m === today.month && d > today.day)))) return todayIso();
    return isoFromParts(y, m, d);
  }

  function ensureHistCal() {
    if (histCal.pop) return histCal.pop;
    var pop = document.createElement("div");
    pop.id = "hist-cal";
    pop.className = "bt-hist";
    pop.hidden = true;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Historical date");
    pop.innerHTML = '<div class="bt-hist-top"><button type="button" class="bt-hist-nav" data-hist-nav="-1" aria-label="Previous month">‹</button><div class="bt-hist-title" id="hist-cal-title"><button type="button" class="bt-hist-month" id="hist-cal-month" aria-expanded="false" aria-controls="hist-cal-months"><span id="hist-cal-month-label">Month</span><svg class="bt-hist-chevron" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="bt-hist-title-year" id="hist-cal-yearlabel"></span></div><button type="button" class="bt-hist-nav" data-hist-nav="1" aria-label="Next month">›</button></div><div class="bt-hist-body"><div class="bt-hist-main"><div class="bt-hist-months" id="hist-cal-months" hidden></div><div class="bt-hist-week" aria-hidden="true"><span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span></div><div class="bt-hist-grid" id="hist-cal-grid"></div></div><div class="bt-hist-years" id="hist-cal-years" role="listbox" aria-label="Year"></div></div>';
    document.body.appendChild(pop);
    pop.addEventListener("click", function (event) {
      event.stopPropagation();
      var nav = event.target.closest ? event.target.closest("[data-hist-nav]") : null;
      if (nav && !nav.disabled) {
        shiftHistMonth(Number(nav.getAttribute("data-hist-nav")));
        return;
      }
      var monthToggle = event.target.closest ? event.target.closest("#hist-cal-month") : null;
      if (monthToggle) {
        histCal.monthsOpen = !histCal.monthsOpen;
        renderHistCal();
        return;
      }
      var monthBtn = event.target.closest ? event.target.closest("[data-month]") : null;
      if (monthBtn && !monthBtn.disabled) {
        var pickedMonth = Number(monthBtn.getAttribute("data-month"));
        if (pickedMonth >= 1 && pickedMonth <= 12) {
          histCal.month = pickedMonth;
          histCal.monthsOpen = false;
          renderHistCal();
        }
        return;
      }
      var yearBtn = event.target.closest ? event.target.closest("[data-year]") : null;
      if (yearBtn) {
        histCal.year = Number(yearBtn.getAttribute("data-year"));
        var today = todayParts();
        if (histCal.year === today.year && histCal.month > today.month) histCal.month = today.month;
        renderHistCal();
        return;
      }
      var day = event.target.closest ? event.target.closest("[data-day]") : null;
      if (day && !day.disabled) chooseHistDay(day.getAttribute("data-day"));
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && histCal.pop && !histCal.pop.hidden) closeHistCal();
    });
    document.addEventListener("click", function (event) {
      if (!histCal.pop || histCal.pop.hidden) return;
      if (histCal.pop.contains(event.target)) return;
      if (event.target.closest && event.target.closest("[data-hist-for]")) return;
      if (histCal.id && event.target.closest && event.target.closest("#" + histCal.id)) return;
      var dateWrap = event.target.closest && event.target.closest(".bt-date");
      if (dateWrap) {
        var field = dateWrap.querySelector("input");
        if (field && field.id === histCal.id) return;
      }
      closeHistCal();
    });
    histCal.pop = pop;
    return pop;
  }

  function closeHistCal() {
    if (!histCal.pop) return;
    histCal.monthsOpen = false;
    histCal.pop.hidden = true;
    if (histCal.anchor) histCal.anchor.setAttribute("aria-expanded", "false");
  }

  function shiftHistMonth(dir) {
    var today = todayParts();
    var month = histCal.month + dir;
    var year = histCal.year;
    if (month < 1) { month = 12; year -= 1; }
    if (month > 12) { month = 1; year += 1; }
    if (year > today.year || (year === today.year && month > today.month)) return;
    if (year < today.year - 40) return;
    histCal.year = year;
    histCal.month = month;
    renderHistCal();
  }

  function renderHistCal() {
    var pop = ensureHistCal();
    var today = todayParts();
    var monthLabel = $("hist-cal-month-label");
    var monthToggle = $("hist-cal-month");
    var yearLabel = $("hist-cal-yearlabel");
    if (monthLabel) monthLabel.textContent = HIST_MONTHS[histCal.month - 1];
    if (yearLabel) yearLabel.textContent = String(histCal.year);
    if (monthToggle) monthToggle.setAttribute("aria-expanded", histCal.monthsOpen ? "true" : "false");
    var months = $("hist-cal-months");
    var week = pop.querySelector(".bt-hist-week");
    if (week) week.hidden = !!histCal.monthsOpen;
    if (months) {
      months.hidden = !histCal.monthsOpen;
      if (histCal.monthsOpen) {
        var shortName = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        var mhtml = "";
        for (var m = 1; m <= 12; m++) {
          var futureMonth = histCal.year > today.year || (histCal.year === today.year && m > today.month);
          mhtml += '<button type="button" class="bt-hist-mon' + (m === histCal.month ? " is-on" : "") + '" data-month="' + m + '"' + (futureMonth ? " disabled" : "") + ">" + shortName[m - 1] + "</button>";
        }
        months.innerHTML = mhtml;
      }
    }
    pop.setAttribute("data-max-year", String(today.year));
    var next = pop.querySelector("[data-hist-nav='1']");
    if (next) next.disabled = histCal.year > today.year || (histCal.year === today.year && histCal.month >= today.month);
    var prev = pop.querySelector("[data-hist-nav='-1']");
    if (prev) prev.disabled = histCal.year <= today.year - 40 && histCal.month <= 1;
    var input = $(histCal.id);
    var selected = input ? clampHistDate(input.value) : "";
    var grid = $("hist-cal-grid");
    if (grid) {
      grid.hidden = !!histCal.monthsOpen;
    }
    if (grid && !histCal.monthsOpen) {
      var first = new Date(histCal.year, histCal.month - 1, 1);
      var startPad = first.getDay();
      var dim = new Date(histCal.year, histCal.month, 0).getDate();
      var html = "";
      for (var i = 0; i < startPad; i++) html += '<span></span>';
      for (var day = 1; day <= dim; day++) {
        var iso = isoFromParts(histCal.year, histCal.month, day);
        var future = histCal.year > today.year || (histCal.year === today.year && (histCal.month > today.month || (histCal.month === today.month && day > today.day)));
        var cls = (iso === selected ? " is-on" : "") + (iso === todayIso() ? " is-today" : "");
        html += '<button type="button" class="bt-hist-day' + cls + '" data-day="' + iso + '"' + (future ? " disabled" : "") + ">" + day + "</button>";
      }
      grid.innerHTML = html;
    }
    var years = $("hist-cal-years");
    if (years) {
      var yhtml = "";
      for (var y = today.year - 40; y <= today.year; y++) {
        yhtml += '<button type="button" class="bt-hist-year' + (y === histCal.year ? " is-on" : "") + '" data-year="' + y + '" role="option" aria-selected="' + (y === histCal.year ? "true" : "false") + '">' + y + "</button>";
      }
      years.innerHTML = yhtml;
      var keep = histCal.year;
      requestAnimationFrame(function () {
        years.scrollTop = years.scrollHeight;
        if (keep < today.year - 4) {
          var btn = years.querySelector("[data-year='" + keep + "']");
          if (btn && btn.scrollIntoView) btn.scrollIntoView({ block: "nearest" });
        }
      });
    }
  }

  function placeHistCal(anchor) {
    var pop = ensureHistCal();
    var parent = anchor && anchor.closest ? (anchor.closest("dialog") || document.body) : document.body;
    if (pop.parentNode !== parent) parent.appendChild(pop);
    var rect = anchor.getBoundingClientRect();
    var vw = window.innerWidth || document.documentElement.clientWidth || 390;
    var vh = window.innerHeight || document.documentElement.clientHeight || 800;
    var margin = 8;
    var width = Math.min(340, Math.max(260, vw - margin * 2));
    pop.style.width = width + "px";
    pop.style.maxWidth = (vw - margin * 2) + "px";
    pop.style.boxSizing = "border-box";
    var left = rect.left;
    if (left + width > vw - margin) left = vw - width - margin;
    if (left < margin) left = margin;
    var top = rect.bottom + 6;
    if (top + 360 > vh) top = Math.max(margin, rect.top - 360);
    if (top < margin) top = margin;
    pop.style.left = Math.round(left) + "px";
    pop.style.right = "auto";
    pop.style.top = Math.round(top) + "px";
  }

  function openHistCal(id, anchor) {
    var input = $(id);
    if (!input) return;
    var today = todayParts();
    var parsed = clampHistDate(input.value);
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parsed || "");
    histCal.id = id;
    histCal.anchor = anchor;
    histCal.year = match ? Number(match[1]) : today.year;
    histCal.month = match ? Number(match[2]) : today.month;
    histCal.monthsOpen = false;
    if (histCal.year > today.year) histCal.year = today.year;
    if (histCal.year === today.year && histCal.month > today.month) histCal.month = today.month;
    document.querySelectorAll("[data-hist-for]").forEach(function (btn) {
      btn.setAttribute("aria-expanded", btn === anchor ? "true" : "false");
    });
    placeHistCal(anchor);
    renderHistCal();
    ensureHistCal().hidden = false;
  }

  function chooseHistDay(iso) {
    var input = $(histCal.id);
    var next = clampHistDate(iso);
    if (input && next) {
      input.value = next;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    closeHistCal();
  }

  function openHistFromInput(id) {
    var input = $(id);
    if (!input) return;
    var open = !!(histCal.pop && !histCal.pop.hidden);
    var action = engine.datePickerOnInput ? engine.datePickerOnInput(open, histCal.id, id) : (open && histCal.id === id ? "stay" : "open");
    if (action === "stay") return;
    var btn = document.querySelector("[data-hist-for='" + id + "']");
    openHistCal(id, btn || input);
  }

  function bindHistoricalDates() {
    ["db-start", "db-end", "switch-start", "switch-end"].forEach(function (id) {
      var input = $(id);
      if (!input || input.getAttribute("data-hist") === "1") return;
      input.setAttribute("data-hist", "1");
      input.setAttribute("max", todayIso());
      input.addEventListener("focus", function () { openHistFromInput(id); });
      input.addEventListener("click", function (event) {
        event.stopPropagation();
        openHistFromInput(id);
      });
      input.addEventListener("change", function () {
        var next = clampHistDate(input.value);
        if (input.value && next && next !== input.value) input.value = next;
      });
    });
    document.querySelectorAll("[data-hist-for]").forEach(function (btn) {
      if (btn.getAttribute("data-bound") === "1") return;
      btn.setAttribute("data-bound", "1");
      btn.setAttribute("aria-expanded", "false");
      btn.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        var id = btn.getAttribute("data-hist-for");
        if (histCal.pop && !histCal.pop.hidden && histCal.id === id) closeHistCal();
        else openHistCal(id, btn);
      });
    });
    if (!window.__tscHistPlace) {
      window.__tscHistPlace = true;
      var reposition = function () {
        if (histCal.pop && !histCal.pop.hidden && histCal.anchor) placeHistCal(histCal.anchor);
      };
      window.addEventListener("resize", reposition);
      window.addEventListener("scroll", reposition, true);
    }
  }

  var LAYOUT_KEY = "tsc-bt-layouts";
  var LAYOUT_ROW_PREFIX = "bt-layout-";
  var LAYOUT_DEFAULT_ROW = LAYOUT_ROW_PREFIX + "default";
  var layoutSync = null;
  var layoutAuthCheck = null;
  var layoutAuthRevision = 0;

  function readLayoutCache(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); }
    catch (err) { return null; }
  }

  function writeLayoutCache(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (err) { /* storage is unavailable */ }
  }

  function normalizeChartLayouts(data) {
    return {
      defaultId: String(data && data.defaultId || ""),
      items: (data && Array.isArray(data.items) ? data.items : []).filter(function (item) {
        return item && /^[A-Za-z0-9_-]{1,70}$/.test(item.id) && item.id !== "default" && item.name;
      })
    };
  }

  function readChartLayouts() {
    return normalizeChartLayouts(layoutSync ? layoutSync.book : readLayoutCache(LAYOUT_KEY));
  }

  function cacheLayoutSync(sync) {
    writeLayoutCache(sync.key, {
      book: sync.book, pending: sync.pending, imported: Array.from(sync.imported)
    });
  }

  function queueLayoutRow(sync, id, payload, deleted, importOnly) {
    sync.pending[id] = {
      importOnly: importOnly === true,
      row: { user_id: sync.owner, id: id, payload: payload, deleted: deleted, updated_at: new Date().toISOString() }
    };
  }

  function writeChartLayouts(book) {
    var sync = layoutSync;
    if (!sync) {
      writeLayoutCache(LAYOUT_KEY, book);
      return;
    }
    var previous = sync.book;
    var next = normalizeChartLayouts(book);
    var oldById = new Map(previous.items.map(function (item) { return [item.id, item]; }));
    next.items.forEach(function (item) {
      if (oldById.get(item.id) !== item) queueLayoutRow(sync, LAYOUT_ROW_PREFIX + item.id, item, false);
      oldById.delete(item.id);
    });
    oldById.forEach(function (item) {
      queueLayoutRow(sync, LAYOUT_ROW_PREFIX + item.id, {}, true);
    });
    if (next.defaultId !== previous.defaultId) {
      queueLayoutRow(sync, LAYOUT_DEFAULT_ROW, { defaultId: next.defaultId }, false);
    }
    sync.book = next;
    cacheLayoutSync(sync);
    syncChartLayouts();
  }

  function fetchLayoutRows(query, offset) {
    var pageSize = 100;
    return query().order("id").range(offset, offset + pageSize - 1).then(function (result) {
      if (result.error) throw result.error;
      if (result.data.length < pageSize) return result.data;
      return fetchLayoutRows(query, offset + pageSize).then(function (remaining) {
        return result.data.concat(remaining);
      });
    });
  }

  function syncChartLayouts() {
    var sync = layoutSync;
    if (!sync || sync.running) return;
    var batch = Object.values(sync.pending);
    var imports = batch.filter(function (entry) { return entry.importOnly; });
    var changes = batch.filter(function (entry) { return !entry.importOnly; });
    function table() { return sync.client.from("user_settings"); }
    function push(entries, ignoreDuplicates) {
      if (!entries.length || layoutSync !== sync) return Promise.resolve();
      return Promise.resolve(table().upsert(entries.map(function (entry) { return entry.row; }), {
        onConflict: "user_id,id",
        ignoreDuplicates: ignoreDuplicates
      })).then(function (result) {
        if (result.error) throw result.error;
        entries.forEach(function (entry) {
          if (sync.pending[entry.row.id] === entry) delete sync.pending[entry.row.id];
        });
        cacheLayoutSync(sync);
      });
    }
    sync.running = true;
    Promise.resolve().then(function () {
      return push(imports, true);
    }).then(function () {
      return push(changes, false);
    }).then(function () {
      if (layoutSync !== sync) return null;
      return fetchLayoutRows(function () {
        return table().select("id,payload,deleted").eq("user_id", sync.owner).like("id", LAYOUT_ROW_PREFIX + "%");
      }, 0);
    }).then(function (rows) {
      if (layoutSync !== sync || !rows) return;
      var byId = new Map(rows.map(function (row) { return [row.id, row]; }));
      Object.values(sync.pending).forEach(function (entry) { byId.set(entry.row.id, entry.row); });
      var defaultRow = byId.get(LAYOUT_DEFAULT_ROW);
      byId.delete(LAYOUT_DEFAULT_ROW);
      sync.book = normalizeChartLayouts({
        defaultId: defaultRow && !defaultRow.deleted && defaultRow.payload ? defaultRow.payload.defaultId : "",
        items: Array.from(byId.values()).filter(function (row) { return !row.deleted; }).map(function (row) { return row.payload; })
      });
      cacheLayoutSync(sync);
      sync.error = false;
      sync.loaded = true;
    }).catch(function () {
      sync.error = true;
    }).finally(function () {
      sync.running = false;
      if (layoutSync !== sync) return;
      var menu = $("layout-menu");
      if (menu && !menu.hidden) renderLayoutMenu();
      if (!sync.error && Object.keys(sync.pending).length) syncChartLayouts();
    });
  }

  function applyLayoutAuth(auth) {
    var owner = auth.user && auth.user.id;
    if (!owner || !auth.client) {
      layoutSync = null;
    } else if (!layoutSync || layoutSync.owner !== owner) {
      var key = LAYOUT_KEY + ":" + owner;
      var cached = readLayoutCache(key);
      var legacyOwner = readLayoutCache(LAYOUT_KEY + ":legacy-owner");
      var legacy = (!legacyOwner || legacyOwner === owner) && readLayoutCache(LAYOUT_KEY);
      var sync = {
        owner: owner, client: auth.client, key: key,
        book: normalizeChartLayouts(cached && cached.book),
        pending: Object.assign(Object.create(null), cached && cached.pending),
        imported: new Set(cached && cached.imported || [])
      };
      if (legacy) {
        var older = normalizeChartLayouts(legacy);
        var existing = new Set(sync.book.items.map(function (item) { return item.id; }));
        older.items.forEach(function (item) {
          var rowId = LAYOUT_ROW_PREFIX + item.id;
          if (!sync.imported.has(item.id) && !existing.has(item.id) && !sync.pending[rowId]) {
            sync.book.items.push(item);
            queueLayoutRow(sync, rowId, item, false, true);
          }
          sync.imported.add(item.id);
        });
        if (!cached && older.defaultId) {
          sync.book.defaultId = older.defaultId;
          queueLayoutRow(sync, LAYOUT_DEFAULT_ROW, { defaultId: older.defaultId }, false, true);
        }
        cacheLayoutSync(sync);
        writeLayoutCache(LAYOUT_KEY + ":legacy-owner", owner);
      }
      layoutSync = sync;
      syncChartLayouts();
    }
    var menu = $("layout-menu");
    if (menu && !menu.hidden) renderLayoutMenu();
  }

  function refreshLayoutSync() {
    if (layoutSync) {
      syncChartLayouts();
      return;
    }
    var ready = window.TSC_CLOUD_CLIENT_PROMISE;
    if (!ready || layoutAuthCheck) return;
    var revision = layoutAuthRevision;
    layoutAuthCheck = Promise.resolve(typeof ready.start === "function" ? ready.start() : ready)
      .then(function (cloud) {
        if (!cloud || !cloud.client || revision !== layoutAuthRevision) return null;
        return Promise.resolve(cloud.client.auth.getSession()).then(function (result) {
          if (revision !== layoutAuthRevision || !result || result.error) return;
          var session = result.data && result.data.session;
          applyLayoutAuth({ user: session && session.user, client: cloud.client });
        });
      }).catch(function () { /* the account session can be checked again on demand */ })
      .finally(function () {
        layoutAuthCheck = null;
        var menu = $("layout-menu");
        if (menu && !menu.hidden) renderLayoutMenu();
      });
  }

  document.addEventListener("tsc-auth", function (event) {
    layoutAuthRevision += 1;
    applyLayoutAuth(event.detail || {});
  });
  refreshLayoutSync();
  window.addEventListener("focus", refreshLayoutSync);
  window.addEventListener("online", refreshLayoutSync);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) refreshLayoutSync();
  });

  function captureChartLayout(name, id) {
    return {
      id: id || uid("layout"),
      name: String(name || "Layout").slice(0, 40),
      updatedAt: new Date().toISOString(),
      indicators: chartUi && chartUi.captureIndicators ? chartUi.captureIndicators() : [],
      pine: readPineScripts(),
      chartType: chartUi && chartUi.getChartType ? chartUi.getChartType() : "candles",
      tf: ($("tf") && $("tf").value) || S.tf || "1m",
      vwapMode: S.vwapMode || "globex",
      charts: workspaceLayout && workspaceLayout.charts ? {
        open: !!workspaceLayout.charts.open,
        mode: workspaceLayout.charts.mode === "tabs" ? "tabs" : "split",
        active: workspaceLayout.charts.active === "b" ? "b" : "a",
        tf: workspaceLayout.charts.tf || "15m",
        type: workspaceLayout.charts.type || "candles",
        studies: (workspaceLayout.charts.studies || []).slice()
      } : null,
      tools: workspaceLayout && workspaceLayout.tools ? JSON.parse(JSON.stringify(workspaceLayout.tools)) : null
    };
  }

  function applySavedLayout(item) {
    if (!item) return;
    var started = (window.performance && performance.now) ? performance.now() : Date.now();
    var prevTf = (($("tf") && $("tf").value) || S.tf || "1m");
    var nextTf = item.tf || prevTf;
    var tfChanged = String(nextTf) !== String(prevTf);
    if (chartUi && chartUi.restoreIndicators) chartUi.restoreIndicators(item.indicators || []);
    if (chartUi && chartUi.captureIndicators) S.studies = chartUi.captureIndicators();
    S.tf = nextTf;
    if ($("tf") && $("tf").value !== nextTf) $("tf").value = nextTf;
    if (tfChanged) {
      if (chartUi && chartUi.refreshTf) chartUi.refreshTf();
      S.candleCache = null;
      chartRowCache = null;
      if (chartUi && chartUi.invalidateStudies) chartUi.invalidateStudies();
    }
    if (item.chartType && chartUi && chartUi.setChartType) {
      chartUi.setChartType(item.chartType, { deferPaint: true, deferStore: true });
    }
    var prevVwap = S.vwapMode;
    if (item.vwapMode) S.vwapMode = item.vwapMode;
    if (item.vwapMode && item.vwapMode !== prevVwap && chartUi && chartUi.invalidateStudies) chartUi.invalidateStudies();
    if (Array.isArray(item.pine)) {
      if (chartUi && chartUi.setPineScripts) chartUi.setPineScripts(item.pine);
      var pineCopy = item.pine;
      queueStorage(function () {
        try { localStorage.setItem(PINE_KEY, JSON.stringify(pineCopy)); } catch (err) { /* private mode */ }
      });
    }
    if (item.charts && workspaceLayout) {
      workspaceLayout.charts = sanitizeCharts(item.charts);
      applyChartLayout({ skipPaint: true });
    }
    if (item.tools && workspaceLayout) {
      workspaceLayout.tools = sanitizeTools(item.tools);
      toolLayout = workspaceLayout.tools;
      renderToolDock();
    }
    if (S.view === "replay" && S.bars && S.bars.length && S.candle) {
      paint(false, { keepRange: true, skipVolume: !tfChanged });
    }
    if ((item.tools || item.charts) && chartUi && chartUi.fit) chartUi.fit();
    var chartType = item.chartType || "";
    queueStorage(function () {
      saveWorkspace();
      if (chartType) {
        try { localStorage.setItem("tsc-bt-chart-type", chartType); } catch (err2) { /* private mode */ }
      }
    });
    scheduleSave();
    noteUndo();
    var elapsed = ((window.performance && performance.now) ? performance.now() : Date.now()) - started;
    if (!window.__btPerf) window.__btPerf = {};
    window.__btPerf.layoutMs = Math.round(elapsed * 10) / 10;
    window.__btPerf.layoutTfChanged = tfChanged;
  }

  function renderLayoutMenu() {
    var menu = $("layout-menu");
    if (!menu) return;
    var book = readChartLayouts();
    var html = "<button type=\"button\" class=\"bt-menu-btn\" data-layout-act=\"save\">Save current layout…</button>";
    book.items.forEach(function (item) {
      var star = item.id === book.defaultId;
      html += "<div class=\"bt-layout-row\"><button type=\"button\" class=\"bt-menu-btn" + (star ? " is-on" : "") + "\" data-layout-load=\"" + esc(item.id) + "\">" + esc(item.name + (star ? " · default" : "")) + "</button>" +
        "<button type=\"button\" class=\"bt-menu-btn" + (star ? " is-on" : "") + "\" data-layout-default=\"" + esc(item.id) + "\">Default</button>" +
        "<button type=\"button\" class=\"bt-menu-btn is-danger\" data-layout-delete=\"" + esc(item.id) + "\">Delete</button></div>";
    });
    var status = layoutAuthCheck ? "Checking your sign-in…" : "Saved on this device. Sign in to sync layouts.";
    if (layoutSync) {
      if (layoutSync.error) status = "Could not sync layouts. Saved changes are on this device. Reopen Layout to retry.";
      else if (!layoutSync.loaded || Object.keys(layoutSync.pending).length) status = "Syncing layouts…";
      else status = "Layouts synced to your account.";
    }
    html += "<p class=\"bt-menu-note\" role=\"status\">" + esc(status) + "</p>";
    if (!book.items.length) html += "<p class=\"bt-menu-note\">No saved layouts. New sessions stay price bars and volume until you set a default or load one.</p>";
    menu.innerHTML = html;
  }

  function toggleLayoutMenu(force) {
    var menu = $("layout-menu");
    var btn = $("layout-btn");
    if (!menu || !btn) return;
    var next = typeof force === "boolean" ? force : !!menu.hidden;
    if (next) {
      refreshLayoutSync();
      renderLayoutMenu();
    }
    menu.hidden = !next;
    btn.setAttribute("aria-expanded", next ? "true" : "false");
    if (!next) return;
    if (menu.parentNode !== document.body) document.body.appendChild(menu);
    var rect = btn.getBoundingClientRect();
    var width = 280;
    var left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    menu.style.position = "fixed";
    menu.style.zIndex = "140";
    menu.style.width = width + "px";
    menu.style.left = left + "px";
    menu.style.top = Math.round(rect.bottom + 6) + "px";
  }

  function saveNamedLayout() {
    var book = readChartLayouts();
    var name = window.prompt("Layout name. Enter an existing name to update it.", "My layout");
    if (name == null) return;
    name = String(name).trim().slice(0, 40);
    if (!name) return;
    var found = null;
    book.items.forEach(function (item) {
      if (item.name.toLowerCase() === name.toLowerCase()) found = item;
    });
    var next = captureChartLayout(name, found ? found.id : "");
    if (found) book.items = book.items.map(function (item) { return item.id === found.id ? next : item; });
    else book.items.push(next);
    writeChartLayouts(book);
    renderLayoutMenu();
  }

  function replayDrawerOpen() {
    var narrow = false;
    try { narrow = window.matchMedia("(max-width: 880px)").matches; } catch (err) { narrow = false; }
    if (narrow) return document.body.classList.contains("nav-open");
    return document.body.classList.contains("bt-mode-replay") && !document.body.classList.contains("sidebar-collapsed");
  }

  function syncReplayDrawer() {
    var backdrop = $("nav-backdrop");
    if (!backdrop || !document.body.classList.contains("bt-mode-replay")) return;
    backdrop.hidden = !replayDrawerOpen();
  }

  function closeReplayDrawer() {
    var toggle = $("nav-toggle");
    if (!replayDrawerOpen() || !toggle) return;
    toggle.click();
    setTimeout(syncReplayDrawer, 0);
  }

  function openDbHelp() {
    var dialog = $("db-help-dialog");
    if (!dialog || !dialog.showModal) return;
    showDbHelpTab("key");
    if (!dialog.open) dialog.showModal();
  }

  function closeDbHelp() {
    var dialog = $("db-help-dialog");
    if (dialog && dialog.open && dialog.close) dialog.close();
  }

  function showDbHelpTab(name) {
    var csv = name === "csv";
    var keyTab = $("db-help-tab-key");
    var csvTab = $("db-help-tab-csv");
    var keyPanel = $("db-help-panel-key");
    var csvPanel = $("db-help-panel-csv");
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
    var dialog = $("db-help-dialog");
    var body = dialog ? dialog.querySelector(".bt-sheet-body") : null;
    if (body) body.scrollTop = 0;
  }

  function bindDbHelp() {
    if (window.tscOpenHelp) return;
    document.querySelectorAll("[data-db-help]").forEach(function (btn) {
      if (btn.getAttribute("data-db-help-bound") === "1") return;
      btn.setAttribute("data-db-help-bound", "1");
      btn.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        openDbHelp();
      });
    });
    if ($("db-help-close")) {
      $("db-help-close").addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        closeDbHelp();
      });
    }
    if ($("db-help-tab-key")) $("db-help-tab-key").addEventListener("click", function () { showDbHelpTab("key"); });
    if ($("db-help-tab-csv")) $("db-help-tab-csv").addEventListener("click", function () { showDbHelpTab("csv"); });
    var tabs = $("db-help-tabs");
    if (tabs) {
      tabs.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        var next = event.key === "ArrowRight" ? "csv" : "key";
        showDbHelpTab(next);
        var focus = $(next === "csv" ? "db-help-tab-csv" : "db-help-tab-key");
        if (focus && focus.focus) focus.focus();
      });
    }
    var dialog = $("db-help-dialog");
    if (!dialog || dialog.getAttribute("data-db-help-bound") === "1") return;
    dialog.setAttribute("data-db-help-bound", "1");
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || !dialog.open) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeDbHelp();
    }, true);
    dialog.addEventListener("click", function (event) {
      var sheet = dialog.querySelector(".bt-sheet");
      if (sheet && sheet.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      closeDbHelp();
    }, true);
  }

  function bind() {
    document.addEventListener("click", function (event) {
      var btn = event.target && event.target.closest ? event.target.closest("#theme-light, #theme-dark") : null;
      if (!btn) return;
      applySavedTheme(btn.id === "theme-dark" ? "dark" : "light");
    }, true);
    bindDbHelp();
    bindHistoricalDates();
    fillSelects();
    applySavedTheme(readSavedTheme());
    if ($("tv-symbol")) $("tv-symbol").addEventListener("click", openSymbolSwitch);
    if ($("switch-cancel")) $("switch-cancel").addEventListener("click", closeSymbolSwitch);
    if ($("switch-fetch")) $("switch-fetch").addEventListener("click", runSymbolSwitch);
    if ($("switch-key-save")) $("switch-key-save").addEventListener("click", saveSwitchKey);
    if ($("switch-db-key")) $("switch-db-key").addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        saveSwitchKey();
      }
    });
    if ($("symbol-form")) $("symbol-form").addEventListener("submit", function (event) { event.preventDefault(); });
    if ($("jump-backdrop")) $("jump-backdrop").addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      closeJumpPop();
    });
    document.addEventListener("tsc-db-key", function () {
      if ($("db-key") && document.activeElement !== $("db-key")) $("db-key").value = readDbKey();
      syncSwitchKeyForm();
      var dialog = $("symbol-dialog");
      if (dialog && dialog.open) refreshSwitchQuote();
      if (S.view === "create") scheduleDbQuote();
    });
    if ($("symbol-dialog")) {
      $("symbol-dialog").addEventListener("click", function (event) {
        if (event.target === this) closeSymbolSwitch();
      });
    }
    ["switch-start", "switch-end"].forEach(function (id) {
      if (!$(id)) return;
      $(id).addEventListener("change", function () {
        clearTimeout(S.switchTimer);
        S.switchTimer = setTimeout(refreshSwitchQuote, 200);
      });
    });
    function applySwitchRoot(root) {
      var input = $("switch-symbol");
      if (input) input.value = root;
      var list = $("switch-suggest");
      if (list) list.hidden = true;
      if (input) input.setAttribute("aria-expanded", "false");
      document.querySelectorAll("[data-switch-quick]").forEach(function (btn) {
        btn.setAttribute("aria-pressed", btn.getAttribute("data-switch-quick") === root ? "true" : "false");
      });
      refreshSwitchQuote();
    }
    if ($("switch-symbol")) {
      $("switch-symbol").addEventListener("input", function () {
        var typed = String(this.value || "").trim().toUpperCase();
        document.querySelectorAll("[data-switch-quick]").forEach(function (btn) {
          btn.setAttribute("aria-pressed", btn.getAttribute("data-switch-quick") === typed ? "true" : "false");
        });
        renderSwitchSuggest(this.value);
        clearTimeout(S.switchTimer);
        S.switchTimer = setTimeout(refreshSwitchQuote, 400);
      });
    }
    document.querySelectorAll("[data-switch-quick]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applySwitchRoot(btn.getAttribute("data-switch-quick") || "");
      });
    });
    if ($("switch-suggest")) $("switch-suggest").addEventListener("click", function (event) {
      var picked = event.target.closest ? event.target.closest("[data-switch-root]") : null;
      if (!picked) return;
      applySwitchRoot(picked.getAttribute("data-switch-root") || "");
    });
    if ($("switch-saved")) $("switch-saved").addEventListener("click", function (event) {
      var picked = event.target.closest ? event.target.closest("[data-switch-dataset]") : null;
      if (!picked) return;
      if (picked.getAttribute("data-availability") === "other") {
        setSwitchError(otherDeviceMessage());
        return;
      }
      var switchStamp = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
      openDataset(picked.getAttribute("data-switch-dataset"), "saved data", switchStamp != null ? { target: switchStamp } : { tail: true }).then(function (dataset) {
        if (!dataset || !dataset.bars || dataset.bars.length < 2) throw new Error("That saved dataset could not be opened.");
        switchChartDataset(dataset);
        closeSymbolSwitch();
      }).catch(function (err) {
        setSwitchError(err && err.message ? err.message : "Could not open that dataset.");
      });
    });
    document.addEventListener("click", function (event) {
      var menu = $("otype-add-menu");
      var add = $("otype-add");
      if (!menu || menu.hidden) return;
      if (menu.contains(event.target) || (add && add.contains(event.target))) return;
      closeOrderAddMenu();
    });
    bindHome();
    $("upload-btn").addEventListener("click", function () { $("file").click(); });
    $("file").addEventListener("change", function () {
      if (this.files && this.files[0]) onFile(this.files[0]);
    });
    $("demo").addEventListener("click", function () {
      if (S.waitingSession && S.waitingSession.datasetId === "demo-btcusdt") {
        loadDemo(false);
        return;
      }
      if (dirty() && !window.confirm("Load the BTC demo? Trades in this replay will be cleared.")) return;
      loadDemo(false);
    });
    $("refresh-demo").addEventListener("click", function () {
      if (dirty() && !window.confirm("Refresh the BTC demo? Trades in this replay will be cleared.")) return;
      loadDemo(true);
    });
    $("dataset").addEventListener("change", function () {
      var id = this.value;
      if (!id || (S.meta && id === S.meta.id && S.bars.length)) return;
      var fulfilling = S.waitingSession && String(S.waitingSession.datasetId) === String(id);
      if (!fulfilling && dirty() && !window.confirm("Load this saved file? Trades in this replay will be cleared.")) {
        this.value = S.meta && S.bars.length ? S.meta.id : "";
        return;
      }
      openDataset(id, "", { tail: true }).then(function (dataset) {
        if (!dataset) {
          setStatus("That saved file is not on this device yet.");
          return;
        }
        if (takeWaiting(dataset)) return;
        adopt(dataset, true);
        setStatus("Loaded " + (dataset.demo ? "Demo data: BTC" : dataset.name) + ".");
      }).catch(function () {
        hideDatasetLoading();
        setStatus("That saved file could not be opened.");
      });
    });
    $("use-symbol").addEventListener("click", function () {
      if (!S.pendingText) return;
      parseText(S.pendingText, { symbol: $("symbol").value });
    });
    $("play").addEventListener("click", function () {
      if (S.playing || S.reversing) pause();
      else play();
    });
    if ($("reverse-play")) $("reverse-play").addEventListener("click", reversePlay);
    if ($("pause")) $("pause").addEventListener("click", pause);
    $("step").addEventListener("click", function () { pause(); stepChart(); });
    if ($("step-back")) $("step-back").addEventListener("click", stepBack);
    if ($("clock")) $("clock").addEventListener("click", function () {
      var pop = $("jump-pop");
      if (pop && !pop.hidden) closeJumpPop();
      else openJumpPop();
    });
    if ($("jump-pop")) $("jump-pop").addEventListener("click", function (event) {
      event.stopPropagation();
    });
    if ($("jump-cancel")) $("jump-cancel").addEventListener("click", closeJumpPop);
    if ($("jump-go")) $("jump-go").addEventListener("click", jumpFromPicker);
    if ($("jump-prev")) $("jump-prev").addEventListener("click", function () { shiftViewMonth(-1); });
    if ($("jump-next")) $("jump-next").addEventListener("click", function () { shiftViewMonth(1); });
    if ($("jump-month-btn")) $("jump-month-btn").addEventListener("click", function () {
      var ym = $("jump-ym");
      if (!ym) return;
      ym.hidden = !ym.hidden;
      this.setAttribute("aria-expanded", ym.hidden ? "false" : "true");
      if (!ym.hidden) fillJumpYearMonth();
      placeJumpPop();
    });
    if ($("jump-grid")) $("jump-grid").addEventListener("click", function (event) {
      var btn = event.target && event.target.closest ? event.target.closest("[data-day]") : null;
      if (!btn || btn.disabled || !jumpPick) return;
      jumpPick.year = jumpPick.viewYear;
      jumpPick.month = jumpPick.viewMonth;
      jumpPick.day = Number(btn.getAttribute("data-day"));
      clampJump();
      renderJumpCalendar();
    });
    if ($("jump-hour-up")) $("jump-hour-up").addEventListener("click", function () { bumpJumpHour(1); });
    if ($("jump-hour-down")) $("jump-hour-down").addEventListener("click", function () { bumpJumpHour(-1); });
    if ($("jump-min-up")) $("jump-min-up").addEventListener("click", function () { bumpJumpMinute(1); });
    if ($("jump-min-down")) $("jump-min-down").addEventListener("click", function () { bumpJumpMinute(-1); });
    if ($("jump-am")) $("jump-am").addEventListener("click", function () { setJumpMeridiem(false); });
    if ($("jump-pm")) $("jump-pm").addEventListener("click", function () { setJumpMeridiem(true); });
    if ($("jump-hour")) $("jump-hour").addEventListener("change", readJumpHour);
    if ($("jump-minute")) $("jump-minute").addEventListener("change", readJumpMinute);
    ["jump-hour", "jump-minute"].forEach(function (id) {
      if (!$(id)) return;
      $(id).addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          if (id === "jump-hour") readJumpHour();
          else readJumpMinute();
          jumpFromPicker();
        }
      });
    });
    if ($("jump-month-sel")) $("jump-month-sel").addEventListener("change", function () {
      if (!jumpPick) return;
      jumpPick.viewMonth = Number(this.value);
      renderJumpCalendar();
      placeJumpPop();
    });
    if ($("jump-year-sel")) $("jump-year-sel").addEventListener("change", function () {
      if (!jumpPick) return;
      jumpPick.viewYear = Number(this.value);
      if (!monthOverlaps(jumpPick.viewYear, jumpPick.viewMonth)) {
        for (var m = 1; m <= 12; m++) {
          if (monthOverlaps(jumpPick.viewYear, m)) { jumpPick.viewMonth = m; break; }
        }
      }
      renderJumpCalendar();
      placeJumpPop();
    });
    bindWorkspace();
    if ($("chart-add")) $("chart-add").addEventListener("click", function () {
      var charts = workspaceLayout.charts || defaultCharts();
      charts.open = true;
      charts.mode = "split";
      charts.active = "a";
      var mainTf = S.tf || "1m";
      charts.tf = mainTf === "15m" ? "1m" : "15m";
      charts.type = charts.type || "candles";
      if (!charts.studies || !charts.studies.length) charts.studies = ["volume"];
      workspaceLayout.charts = charts;
      saveWorkspace();
      applyChartLayout();
    });
    if ($("chart-layout")) $("chart-layout").addEventListener("click", function () {
      var charts = workspaceLayout.charts || defaultCharts();
      charts.mode = charts.mode === "tabs" ? "split" : "tabs";
      if (charts.mode === "tabs") charts.active = charts.active || "a";
      workspaceLayout.charts = charts;
      saveWorkspace();
      applyChartLayout();
    });
    var chartTabs = $("chart-tabs");
    var chartDrag = null;
    if (chartTabs) {
      chartTabs.addEventListener("click", function (event) {
        var close = event.target.closest ? event.target.closest("[data-chart-close]") : null;
        if (close) {
          event.preventDefault();
          event.stopPropagation();
          workspaceLayout.charts.open = false;
          workspaceLayout.charts.active = "a";
          workspaceLayout.charts.mode = "split";
          saveWorkspace();
          applyChartLayout();
          return;
        }
        var tab = event.target.closest ? event.target.closest("[data-chart-tab]") : null;
        if (!tab || !workspaceLayout.charts.open || workspaceLayout.charts.mode !== "tabs") return;
        workspaceLayout.charts.active = tab.getAttribute("data-chart-tab") || "a";
        saveWorkspace();
        applyChartLayout();
      });
      chartTabs.addEventListener("pointerdown", function (event) {
        var tab = event.target.closest ? event.target.closest("[data-chart-tab='b']") : null;
        if (!tab || (event.target.closest && event.target.closest("[data-chart-close]"))) return;
        chartDrag = { x: event.clientX, y: event.clientY, moved: false, pointerId: event.pointerId };
      });
      document.addEventListener("pointermove", function (event) {
        if (!chartDrag || chartDrag.pointerId !== event.pointerId) return;
        if (Math.abs(event.clientX - chartDrag.x) + Math.abs(event.clientY - chartDrag.y) > 6) chartDrag.moved = true;
      });
      document.addEventListener("pointerup", function (event) {
        if (!chartDrag || chartDrag.pointerId !== event.pointerId) return;
        var moved = chartDrag.moved;
        chartDrag = null;
        if (!moved || !workspaceLayout.charts.open) return;
        var hit = document.elementFromPoint(event.clientX, event.clientY);
        if (!hit || !hit.closest) return;
        if (hit.closest("[data-group='tool']") && !hit.closest("[data-group='chart']")) return;
        if (hit.closest("#chart-tabs")) workspaceLayout.charts.mode = "tabs";
        else if (hit.closest("#chart-stage") || hit.closest("[data-group='chart']")) workspaceLayout.charts.mode = "split";
        else return;
        saveWorkspace();
        applyChartLayout();
      });
    }
    if ($("tf-buttons-b")) $("tf-buttons-b").addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-tf-b]") : null;
      if (!btn || !workspaceLayout.charts) return;
      workspaceLayout.charts.tf = btn.getAttribute("data-tf-b");
      saveWorkspace();
      applyChartLayout();
      noteUndo();
    });
    if ($("chart-type-b")) $("chart-type-b").addEventListener("change", function () {
      if (!workspaceLayout.charts) return;
      workspaceLayout.charts.type = this.value;
      saveWorkspace();
      applyChartLayout();
      noteUndo();
    });
    if ($("ind-btn-b")) $("ind-btn-b").addEventListener("click", function (event) {
      event.stopPropagation();
      var menu = $("ind-menu-b");
      if (!menu) return;
      menu.hidden = !menu.hidden;
      this.setAttribute("aria-expanded", menu.hidden ? "false" : "true");
    });
    if ($("ind-menu-b")) $("ind-menu-b").addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-extra-ind]") : null;
      if (!btn || !workspaceLayout.charts) return;
      var id = btn.getAttribute("data-extra-ind");
      var studies = workspaceLayout.charts.studies || [];
      var index = studies.indexOf(id);
      if (index === -1) studies.push(id);
      else studies.splice(index, 1);
      workspaceLayout.charts.studies = studies;
      saveWorkspace();
      applyChartLayout();
      noteUndo();
    });
    if ($("select-bar")) $("select-bar").addEventListener("click", toggleBarPick);
    document.addEventListener("click", function (event) {
      var pop = $("jump-pop");
      if (!pop || pop.hidden) return;
      var wrap = $("clock-wrap");
      if (wrap && wrap.contains(event.target)) return;
      closeJumpPop();
    });
    $("speed").addEventListener("input", syncSpeedLabel);
    $("speed").addEventListener("change", function () {
      syncSpeedLabel();
      if (S.playing || S.reversing) startPlaybackLoop();
      scheduleSave();
    });
    $("tf").addEventListener("change", function () {
      var value = this.value;
      S.tf = value;
      if (chartUi) chartUi.refreshTf();
      showChartBusy();
      afterFrame(function () {
        try {
          if (chartUi && chartUi.invalidateStudies) chartUi.invalidateStudies();
          S.candleCache = null;
          chartRowCache = null;
          S.painted = [];
          paint(false);
          if (S.meta && S.meta.barMs && S.meta.barMs > engine.timeframeMs(S.tf) * 1.5) {
            setStatus("These bars are wider than " + S.tf + ", so a smaller timeframe cannot add detail.");
          }
          scheduleSave();
          noteUndo();
        } finally {
          if (window.requestAnimationFrame) requestAnimationFrame(hideChartBusy);
          else hideChartBusy();
        }
      });
    });
    if ($("step-tf")) $("step-tf").addEventListener("change", function () {
      S.stepTf = this.value;
      scheduleSave();
    });
    $("go").addEventListener("click", function () { seek(readStart()); });
    $("rth").addEventListener("click", function () {
      var p = selectedDateParts();
      if (!p) return;
      $("start-time").value = "09:30";
      seek(time.rthUtc(p.year, p.month, p.day));
    });
    $("globex").addEventListener("click", function () {
      var p = selectedDateParts();
      if (!p) return;
      $("start-time").value = "18:00";
      seek(time.globexUtc(p.year, p.month, p.day));
    });
    if ($("btn-go")) $("btn-go").addEventListener("click", function () {
      place(S.settings.orderSide === "short" ? "short" : "long");
    });
    if ($("btn-buy")) $("btn-buy").addEventListener("click", function () { place("long"); });
    if ($("btn-sell")) $("btn-sell").addEventListener("click", function () { place("short"); });
    if ($("side-buy")) $("side-buy").addEventListener("click", function () {
      S.settings.orderSide = "long";
      renderTicket();
    });
    if ($("side-sell")) $("side-sell").addEventListener("click", function () {
      S.settings.orderSide = "short";
      renderTicket();
    });
    var otypeTabs = $("otype-tabs");
    if (otypeTabs) otypeTabs.addEventListener("click", function (event) {
      var hide = event.target.closest ? event.target.closest("[data-hide-tab]") : null;
      if (hide) {
        event.preventDefault();
        event.stopPropagation();
        hideOrderTab(hide.getAttribute("data-hide-tab"));
        return;
      }
      var tab = event.target.closest ? event.target.closest("[data-otype]") : null;
      if (!tab) return;
      selectOrderTab(tab.getAttribute("data-otype"));
    });
    if ($("otype-add")) $("otype-add").addEventListener("click", function (event) {
      event.stopPropagation();
      toggleOrderAddMenu();
    });
    if ($("otype-add-menu")) $("otype-add-menu").addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-add-tab]") : null;
      if (!btn) return;
      event.preventDefault();
      showOrderTab(btn.getAttribute("data-add-tab"));
    });
    document.querySelectorAll("[data-qty]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var input = $("contracts");
        var cur = Math.max(1, Math.round(Number(input && input.value) || S.settings.contracts || 1));
        var key = btn.getAttribute("data-qty");
        var next = cur;
        if (key === "dec") next = Math.max(1, cur - 1);
        else if (key === "inc") next = cur + 1;
        else next = Math.max(1, Number(key) || 1);
        if (input) input.value = String(next);
        readSettings();
        renderTicket();
        scheduleSave();
      });
    });
    if ($("mode-points")) $("mode-points").addEventListener("click", function () { setBracketMode(false); });
    if ($("mode-dollars")) $("mode-dollars").addEventListener("click", function () { setBracketMode(true); });
    renderOrderTabs();
    selectOrderTab(readOrderTabs().active || "order");
    document.querySelectorAll("[data-risk]").forEach(function (btn) {
      btn.addEventListener("click", function () { setRiskSizing(btn.getAttribute("data-risk")); });
    });
    document.querySelectorAll("[data-stop-unit]").forEach(function (btn) {
      btn.addEventListener("click", function () { setStopUnit(btn.getAttribute("data-stop-unit")); });
    });
    document.querySelectorAll("[data-target-unit]").forEach(function (btn) {
      btn.addEventListener("click", function () { setTargetUnit(btn.getAttribute("data-target-unit")); });
    });
    if ($("ticket-gear")) $("ticket-gear").addEventListener("click", function (event) {
      event.stopPropagation();
      var pop = $("ticket-settings");
      if (!pop) return;
      var open = pop.hidden;
      pop.hidden = !open;
      this.setAttribute("aria-expanded", open ? "true" : "false");
    });
    document.addEventListener("click", function (event) {
      var pop = $("ticket-settings");
      var gear = $("ticket-gear");
      if (!pop || pop.hidden) return;
      if (pop.contains(event.target) || (gear && gear.contains(event.target))) return;
      pop.hidden = true;
      if (gear) gear.setAttribute("aria-expanded", "false");
    });
    if ($("activate-funded")) $("activate-funded").addEventListener("click", function () { activateFundedPractice(); });
    if ($("activate-funded-results")) $("activate-funded-results").addEventListener("click", function () { activateFundedPractice(); });
    if ($("request-payout")) $("request-payout").addEventListener("click", function () { openPayoutDialog(S.selectedAccount); });
    if ($("request-payout-results")) $("request-payout-results").addEventListener("click", function () { openPayoutDialog(S.selectedAccount); });
    if ($("payout-cancel")) $("payout-cancel").addEventListener("click", closePayoutDialog);
    if ($("payout-max")) $("payout-max").addEventListener("click", function () {
      var acct = accountByN(S.payoutAccount || S.selectedAccount);
      var input = $("payout-amount");
      if (!acct || !input) return;
      var quote = engine.quotePayout(payoutContext(acct, 0));
      input.value = quote.maxWithdrawable > 0 ? String(quote.maxWithdrawable) : "";
      paintPayoutModal();
    });
    if ($("payout-amount")) $("payout-amount").addEventListener("input", paintPayoutModal);
    if ($("payout-form")) $("payout-form").addEventListener("submit", submitPayoutRequest);
    if ($("breakeven")) $("breakeven").addEventListener("click", function () {
      if (!engine.breakeven(S.engine)) return;
      writeDist();
      syncLines();
      renderTicket();
      scheduleSave();
      setStatus("Stop moved to the entry.");
      noteUndo();
    });
    if ($("flatten")) $("flatten").addEventListener("click", function () { closeOpenPosition("Closed"); });
    if ($("btn-flatten-all")) $("btn-flatten-all").addEventListener("click", function () {
      if (S.engine && S.engine.pending) S.engine.pending = null;
      if (S.engine && S.engine.position) closeOpenPosition("Flattened");
      else {
        renderLive();
        scheduleSave();
        setStatus("Flattened. Working orders canceled.");
        noteUndo();
      }
    });
    if ($("btn-cancel-orders")) $("btn-cancel-orders").addEventListener("click", function () {
      if ($("btn-cancel")) $("btn-cancel").click();
    });
    if ($("join-bid")) $("join-bid").addEventListener("click", function () { joinSide("long"); });
    if ($("join-ask")) $("join-ask").addEventListener("click", function () { joinSide("short"); });
    if ($("bracket-gear")) $("bracket-gear").addEventListener("click", function (event) {
      event.stopPropagation();
      bracketOpen = true;
      selectOrderTab("bracket");
    });
    ["order-bracket", "bracket-enabled"].forEach(function (id) {
      if (!$(id)) return;
      $(id).addEventListener("change", function () { applyBracketEnabled(this.value); });
    });
    if ($("btn-reverse")) $("btn-reverse").addEventListener("click", reverseOpenPosition);
    document.querySelectorAll("[data-book]").forEach(function (btn) {
      btn.addEventListener("click", function () { showBook(btn.getAttribute("data-book")); });
    });
    document.addEventListener("click", function (event) {
      var posAct = event.target && event.target.closest ? event.target.closest("[data-pos-act]") : null;
      if (posAct) {
        event.preventDefault();
        event.stopPropagation();
        if (posAct.getAttribute("data-pos-act") === "reverse") reverseOpenPosition();
        else closeOpenPosition("Closed");
        return;
      }
      var trash = event.target && event.target.closest ? event.target.closest("[data-delete-trade]") : null;
      if (trash) {
        event.preventDefault();
        event.stopPropagation();
        deleteClosedTrade(trash.getAttribute("data-delete-trade"));
        return;
      }
      var tradeRow = event.target && event.target.closest ? event.target.closest("tr[data-focus-trade]") : null;
      if (!tradeRow) return;
      if (event.target.closest && event.target.closest("button, a, input, select, textarea")) return;
      focusTrade(tradeRow.getAttribute("data-focus-trade"));
    });
    if ($("btn-cancel")) $("btn-cancel").addEventListener("click", function () {
      if (!S.engine || !S.engine.pending) {
        setStatus("No working orders.");
        renderTicket();
        return;
      }
      S.engine.pending = null;
      renderLive();
      scheduleSave();
      setStatus("Canceled working orders.");
      noteUndo();
    });
    if ($("order-type")) $("order-type").addEventListener("change", function () {
      var row = $("order-price-row");
      var market = this.value === "market";
      if (row) row.hidden = market;
      if (!market && $("order-price") && S.bars[S.cursor] && $("order-price").value === "") {
        $("order-price").value = String(S.bars[S.cursor].c);
      }
      renderTicket();
    });
    if ($("chart-settings-btn")) $("chart-settings-btn").addEventListener("click", function (event) {
      event.stopPropagation();
      var menu = $("chart-settings-menu");
      if (!menu) return;
      var open = !menu.classList.contains("is-open");
      menu.classList.toggle("is-open", open);
      this.setAttribute("aria-expanded", open ? "true" : "false");
    });
    if ($("dock-toggle")) $("dock-toggle").addEventListener("click", function () {
      var dock = $("bt-dock");
      if (!dock) return;
      var collapsed = dock.classList.toggle("is-collapsed");
      this.setAttribute("aria-expanded", collapsed ? "false" : "true");
      this.textContent = collapsed ? "Expand" : "Collapse";
    });
    $("instrument").addEventListener("change", function () {
      var inst = instrumentById(this.value);
      if (inst && inst.id !== "custom") $("point-value").value = String(inst.pointValue);
      readSettings();
      if (chartUi) {
        chartUi.applyPriceFormat();
        chartUi.afterPaint();
      }
      renderTicket();
      scheduleSave();
    });
    $("point-value").addEventListener("input", function () {
      var inst = instrumentById($("instrument").value);
      if (inst && inst.id !== "custom" && Number(this.value) !== inst.pointValue) $("instrument").value = "custom";
      readSettings();
      renderTicket();
    });
    ["contracts", "risk-amount", "commission", "stop-dist", "target-dist", "session-name"].forEach(function (id) {
      if (!$(id)) return;
      $(id).addEventListener("input", function () {
        readSettings();
        if (id === "stop-dist" || id === "target-dist") {
          applyBracket();
          noteUndo();
        }
        renderTicket();
        if ($("panel-results") && !$("panel-results").hidden) renderStats();
        scheduleSave();
      });
    });
    function setRiskSizing(mode) {
      if (mode !== "pct" && mode !== "usd" && mode !== "contracts") return;
      readSettings();
      var stopPts = S.settings.stopDist;
      var pv = S.settings.pointValue || 0;
      var qty = Math.max(0, S.settings.contracts || 0);
      var dollars = stopPts > 0 && pv > 0 ? stopPts * pv * Math.max(1, qty) : 0;
      var balance = riskBalance();
      if (mode === "usd") S.settings.riskValue = Math.max(0, Math.round(dollars * 100) / 100);
      else if (mode === "pct") S.settings.riskValue = balance > 0 ? Math.round((dollars / balance) * 1000) / 10 : 1;
      else S.settings.riskValue = Math.max(1, qty || 1);
      S.settings.riskSizing = mode;
      writeSettings();
      renderTicket();
      scheduleSave();
    }
    function setStopUnit(unit) {
      if (unit !== "pts" && unit !== "ticks" && unit !== "usd") return;
      readSettings();
      var pts = S.settings.stopDist;
      S.settings.stopUnit = unit;
      setField("stop-dist", inputFromPoints(pts, unit));
      readSettings();
      if (S.engine && S.engine.position) applyBracket();
      renderTicket();
      scheduleSave();
    }
    function setTargetUnit(unit) {
      if (unit !== "rr" && unit !== "pts" && unit !== "ticks" && unit !== "usd") return;
      readSettings();
      var pts = S.settings.targetDist;
      var prev = S.settings.targetUnit;
      S.settings.targetUnit = unit;
      if (unit === "rr") {
        var rr = S.settings.stopDist > 0 && pts != null ? pts / S.settings.stopDist : 2;
        setField("target-dist", trimNum(rr));
      } else if (prev === "rr") {
        setField("target-dist", inputFromPoints(pts, unit));
      } else setField("target-dist", inputFromPoints(pts, unit));
      readSettings();
      if (S.engine && S.engine.position) applyBracket();
      renderTicket();
      scheduleSave();
    }
    $("export").addEventListener("click", exportCsv);
    $("to-journal").addEventListener("click", addJournal);
    if ($("session-new")) $("session-new").addEventListener("click", function () { $("new-session").click(); });
    if ($("session-export")) $("session-export").addEventListener("click", exportSessionsCsv);
    var sessionRoot = $("panel-sessions");
    if (sessionRoot) {
      sessionRoot.addEventListener("click", function (event) {
        var btn = event.target.closest ? event.target.closest("[data-session-act]") : null;
        if (!btn) return;
        var id = btn.getAttribute("data-session");
        var act = btn.getAttribute("data-session-act");
        var session = sessionById(id);
        if (!session) return;
        if (act === "open") {
          if (id === S.sessionId) return;
          resume(session);
        }
        else if (act === "copy") {
          var book = store.readSessions();
          var copy = JSON.parse(JSON.stringify(session));
          copy.id = uid("sess");
          copy.name = ((session.name || "Replay") + " copy").slice(0, 80);
          copy.createdAt = new Date().toISOString();
          copy.updatedAt = copy.createdAt;
          book.sessions.push(copy);
          store.writeSessions(book);
          renderSessions();
          setStatus("Duplicated " + (session.name || "session") + ".");
        } else if (act === "delete") {
          if (!window.confirm("Delete this saved session?")) return;
          deleteStored([id]);
          if (!S.sessionId) renderLive();
        }
      });
      sessionRoot.addEventListener("input", function (event) {
        var id = event.target.getAttribute && event.target.getAttribute("data-session-name");
        if (!id || id !== S.sessionId) return;
        S.sessionName = event.target.value.trim().slice(0, 80) || "Replay";
        setField("session-name", S.sessionName);
        renderSessionTitle();
      });
      sessionRoot.addEventListener("change", function (event) {
        var name = event.target.getAttribute && event.target.getAttribute("data-session-name");
        var notes = event.target.getAttribute && event.target.getAttribute("data-session-notes");
        var id = name || notes;
        if (!id) return;
        var value = event.target.value;
        if (name) {
          var next = value.trim().slice(0, 80) || "Replay";
          if (id === S.sessionId) {
            S.sessionName = next;
            setField("session-name", S.sessionName);
            renderSessionTitle();
          }
          patchSession(id, function (session) { session.name = next; });
        } else {
          if (id === S.sessionId) S.notes = value.slice(0, 500);
          patchSession(id, function (session) { session.notes = value.slice(0, 500); });
        }
      });
    }
    fillFirmSelect();
    if (!S.prop) S.prop = engine.defaultProp();
    writeProp();
    $("prop-on").addEventListener("change", function () {
      readProp();
      renderProp();
      renderTicket();
      scheduleSave();
    });
    $("prop-firm").addEventListener("change", function () {
      fillPlanSelect(this.value, "");
      if (this.value === "custom") {
        unlockPropFields();
        readProp();
        renderProp();
        scheduleSave();
        return;
      }
      applyPropPlan($("prop-plan").value);
      scheduleSave();
    });
    $("prop-plan").addEventListener("change", function () {
      if (this.value === "custom") {
        unlockPropFields();
        if ($("prop-size-label")) $("prop-size-label").hidden = true;
        readProp();
        renderProp();
      } else applyPropPlan(this.value);
      scheduleSave();
    });
    ["prop-account", "prop-target", "prop-loss", "prop-buffer", "prop-dll", "prop-mini", "prop-micro", "prop-consistency", "prop-days"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        if ($("prop-plan").value !== "custom") {
          $("prop-plan").value = "custom";
          unlockPropFields();
        }
        readProp();
        renderProp();
        renderTicket();
        scheduleSave();
      });
    });
    ["prop-dd-type", "prop-lock", "prop-dll-mode", "prop-consistency-of"].forEach(function (id) {
      $(id).addEventListener("change", function () {
        if (this.disabled) return;
        if ($("prop-plan").value !== "custom") {
          $("prop-plan").value = "custom";
          unlockPropFields();
        }
        readProp();
        renderProp();
        scheduleSave();
      });
    });
    $("new-session").addEventListener("click", function () {
      if (!S.meta) return;
      if (dirty() && !window.confirm("Start a new replay on this data? This one stays in the saved list.")) return;
      saveSession();
      S.sessionId = uid("sess");
      S.sessionName = (S.meta.symbol || "Replay") + " replay";
      S.notes = "";
      S.createdAt = new Date().toISOString();
      S.rangeStart = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
      clearEvalState();
      S.prop = engine.defaultProp();
      resetEngine();
      writeSettings();
      syncLines();
      renderLive();
      saveSession();
      setStatus("New replay. The previous one is still in the list.");
    });
    $("delete-session").addEventListener("click", function () {
      if (!S.sessionId) return;
      if (!window.confirm("Delete this saved replay?")) return;
      var id = S.sessionId;
      deleteStored([id]);
      S.notes = "";
      S.rangeStart = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
      clearEvalState();
      S.prop = engine.defaultProp();
      resetEngine();
      writeProp();
      renderLive();
    });
    $("delete-data").addEventListener("click", function () {
      if (!S.meta) return;
      if (S.meta.demo) {
        setStatus("The BTC demo stays available. Refresh it, or upload your own file.");
        return;
      }
      if (!window.confirm("Delete the saved copy of this file from this browser?")) return;
      var id = S.meta.id;
      var drop = store.removeStoredDataset ? store.removeStoredDataset(id) : store.deleteDataset(id);
      drop.then(function () {
        var book = store.readSessions();
        var ids = [];
        (book.sessions || []).forEach(function (session) {
          if (session && session.datasetId === id) ids.push(session.id);
        });
        var removed = ids.length && store.removeSessions ? store.removeSessions(ids) : Promise.resolve();
        return removed.then(function () {
          var next = store.readSessions();
          if (next.activeId) {
            next.activeId = "";
            store.writeSessions(next);
          }
          return refreshDatasets();
        });
      }).then(function () { return loadDemo(false); }).catch(function () {
        setStatus("That file could not be deleted.");
      });
    });
    $("session").addEventListener("change", function () {
      var id = this.value;
      if (!id || id === S.sessionId) return;
      var book = store.readSessions();
      var session = null;
      book.sessions.forEach(function (item) { if (item.id === id) session = item; });
      if (session) resume(session);
    });
    document.querySelectorAll("[data-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () { showPanel(btn.getAttribute("data-tab")); });
    });
    document.querySelectorAll('input[name="rewind-pref"]').forEach(function (input) {
      input.addEventListener("change", function () {
        if (this.checked) setRewindPref(this.value);
      });
    });
    document.querySelectorAll('input[name="bracket-cancel"]').forEach(function (input) {
      input.addEventListener("change", function () {
        if (this.checked) setBracketCancelMode(this.value);
      });
    });
    syncBracketCancelSettings();
    applyZone(savedZone(), false);
    if ($("tz-select")) $("tz-select").addEventListener("change", function () { applyZone(this.value, true); });
    document.querySelectorAll('input[name="tz-pref"]').forEach(function (input) {
      input.addEventListener("change", function () {
        if (this.checked) applyZone(this.value, true);
      });
    });
    if ($("readd-bracket")) $("readd-bracket").addEventListener("click", readdBracket);
    if ($("rewind-keep")) $("rewind-keep").addEventListener("click", function () { finishRewind("keep"); });
    if ($("rewind-delete")) $("rewind-delete").addEventListener("click", function () { finishRewind("delete"); });
    if ($("rewind-cancel")) $("rewind-cancel").addEventListener("click", cancelRewind);
    if ($("rewind-form")) $("rewind-form").addEventListener("submit", function (event) {
      event.preventDefault();
      finishRewind("keep");
    });
    if ($("rewind-dialog")) $("rewind-dialog").addEventListener("cancel", function (event) {
      event.preventDefault();
      cancelRewind();
    });
    syncRewindSettings();
    $("open-help").addEventListener("click", function () {
      showPanel("data");
      var help = $("data-help");
      if (help && help.scrollIntoView) help.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    bindDialogScrollLock();
    $("fab").addEventListener("click", function () { setTicket(true); });
    $("ticket-close").addEventListener("click", function () { setTicket(false); });
    if ($("ticket-tab-order")) $("ticket-tab-order").addEventListener("click", function () { selectOrderTab("market"); });
    if ($("ticket-tab-bracket")) $("ticket-tab-bracket").addEventListener("click", function () { selectOrderTab("bracket"); });
    $("ticket-backdrop").addEventListener("click", function () { setTicket(false); });
    if (chartUi) chartUi.bindChrome();
    if (store.onChange) {
      store.onChange(function () {
        if (S.picked && S.picked.forEach && store.isSessionTombstoned) {
          var dropPicked = [];
          S.picked.forEach(function (id) {
            if (store.isSessionTombstoned(id)) dropPicked.push(id);
          });
          dropPicked.forEach(function (id) { S.picked.delete(id); });
        }
        if (S.view !== "replay" && S.sessionId && store.isSessionTombstoned && store.isSessionTombstoned(S.sessionId)) {
          S.sessionId = "";
        }
        renderSessions();
        if (S.view !== "replay") renderHome();
        if (S.view === "create") renderDatasetLibrary();
      });
    }
    if ($("replay-restart")) $("replay-restart").addEventListener("click", askRestart);
    if ($("restart-cancel")) $("restart-cancel").addEventListener("click", function () {
      var dialog = $("restart-dialog");
      if (dialog && dialog.close) dialog.close();
    });
    if ($("restart-form")) $("restart-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var dialog = $("restart-dialog");
      if (dialog && dialog.close) dialog.close();
      restartReplay();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        var helpDialog = $("db-help-dialog");
        var helpTarget = event.target && event.target.closest && event.target.closest("#db-help-dialog");
        if (helpDialog && (helpDialog.open || helpTarget)) return;
        var symbolDialog = $("symbol-dialog");
        if (symbolDialog && symbolDialog.open) {
          event.preventDefault();
          closeSymbolSwitch();
          return;
        }
        if (replayDrawerOpen()) {
          event.preventDefault();
          closeReplayDrawer();
          return;
        }
        var layoutMenu = $("layout-menu");
        if (layoutMenu && !layoutMenu.hidden) {
          toggleLayoutMenu(false);
          return;
        }
        if (S.rewindOpen) {
          cancelRewind();
          return;
        }
        var jumpPop = $("jump-pop");
        var jumpOpen = !!(jumpPop && !jumpPop.hidden);
        var picking = !!S.barPick;
        if (jumpOpen) closeJumpPop();
        if (picking) cancelBarPick();
        if (jumpOpen || picking) return;
        closeSessionMenu();
        closeAccountPanel();
        var rename = $("rename-dialog");
        if (rename && rename.open && rename.close) rename.close();
        var restart = $("restart-dialog");
        if (restart && restart.open && restart.close) restart.close();
        var evalDialog = $("eval-dialog");
        if (evalDialog && evalDialog.open && evalDialog.close) evalDialog.close();
        setTicket(false);
        if (chartUi) chartUi.closeOverlays();
        var chartMenu = $("chart-settings-menu");
        if (chartMenu) chartMenu.classList.remove("is-open");
        var chartBtn = $("chart-settings-btn");
        if (chartBtn) chartBtn.setAttribute("aria-expanded", "false");
        return;
      }
      if (S.view !== "replay") return;
      if (document.querySelector("dialog[open]")) return;
      var tag = (event.target && event.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "select" || tag === "textarea" || (event.target && event.target.isContentEditable)) return;
      if ((event.key === "Delete" || event.key === "Backspace") && chartUi && chartUi.deleteSelected()) {
        event.preventDefault();
        return;
      }
      if (event.key === " ") {
        if (tag === "button") return;
        event.preventDefault();
        if (S.playing || S.reversing) pause();
        else play();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        pause();
        stepChart();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        stepBack();
      }
    });
    var mq = window.matchMedia("(max-width: 1023px)");
    function onPhone() { setTicket(false); }
    if (mq.addEventListener) mq.addEventListener("change", onPhone);
    else if (mq.addListener) mq.addListener(onPhone);
    setTicket(false);
  }

  function readHomeFilter() {
    var raw = "";
    try { raw = localStorage.getItem(FILTER_KEY) || ""; } catch (err) { raw = ""; }
    var next = engine.normalizeHomeFilter(raw);
    if (raw && raw !== next) {
      try { localStorage.setItem(FILTER_KEY, next); } catch (err2) { /* private mode */ }
    }
    return next;
  }

  function writeHomeFilter(value) {
    S.filter = engine.normalizeHomeFilter(value);
    try { localStorage.setItem(FILTER_KEY, S.filter); } catch (err) { /* private mode */ }
  }

  function readStatsOpen() {
    try { return localStorage.getItem(STATS_OPEN_KEY) === "1"; }
    catch (err) { return false; }
  }

  function applyStatsOpen(open) {
    var btn = $("stats-toggle");
    var body = $("stats-body");
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (body) body.hidden = !open;
    try { localStorage.setItem(STATS_OPEN_KEY, open ? "1" : "0"); } catch (err) { /* private mode */ }
  }

  function readListMode() {
    try {
      return localStorage.getItem(VIEW_MODE_KEY) === "grid" ? "grid" : "list";
    } catch (err) {
      return "list";
    }
  }

  function writeListMode(mode) {
    S.listMode = mode === "grid" ? "grid" : "list";
    try { localStorage.setItem(VIEW_MODE_KEY, S.listMode); } catch (err) { /* private mode */ }
  }

  var EVAL_LABELS = {
    none: "None",
    topstep: "Topstep",
    apex: "Apex",
    mff: "My Funded Futures",
    mffu: "My Funded Futures (MFFU)",
    tradeify: "Tradeify",
    tpt: "Take Profit Trader",
    take_profit_trader: "Take Profit Trader",
    lucid: "Lucid Trading",
    alpha: "Alpha Futures",
    alpha_futures: "Alpha Futures",
    other: "Other"
  };
  var FIRM_ALIAS = { mff: "mffu", tpt: "take_profit_trader", alpha: "alpha_futures" };
  var PROP_FIRM_ALIAS = { mffu: "mff", take_profit_trader: "tpt", alpha_futures: "alpha" };
  var PROP_CATALOG = null;

  var PENCIL = "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M11.2 1.5l3.3 3.3-8.6 8.6H2.6V10.1l8.6-8.6zm1-1c.4-.4 1.1-.4 1.5 0l1.8 1.8c.4.4.4 1.1 0 1.5l-1.1 1.1-3.3-3.3 1.1-1.1z\"/></svg>";

  function evalFirmLabel(id, custom) {
    if (id === "other") return String(custom || "").trim() || "Other";
    if (id === "none") return "";
    var firm = catalogFirm(id);
    if (firm && firm.name) return firm.name;
    return EVAL_LABELS[id] || custom || "Custom";
  }

  function catalogFirm(id) {
    if (!PROP_CATALOG || !id || id === "none" || id === "other") return null;
    var want = FIRM_ALIAS[id] || id;
    var firms = PROP_CATALOG.firms || [];
    for (var i = 0; i < firms.length; i++) {
      if (firms[i].id === want || firms[i].id === id) return firms[i];
    }
    return null;
  }

  function optionExists(sel, value) {
    if (!sel) return false;
    var want = String(value);
    for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === want) return true;
    return false;
  }

  function orderedPlans(firm) {
    var evals = [];
    var instant = [];
    (firm.plans || []).forEach(function (plan) {
      if (plan.type === "instant_funded") instant.push(plan);
      else evals.push(plan);
    });
    return evals.concat(instant);
  }

  function planLabelText(plan) {
    if (plan.type === "instant_funded") return "Instant funded — " + plan.name;
    return plan.name;
  }

  function sizeOptionText(size) {
    var n = Number(size.accountSize) || 0;
    var text = n >= 1000 && n % 1000 === 0 ? (n / 1000) + "K" : n.toLocaleString("en-US");
    if (size.variant) text += " · " + size.variant;
    return text;
  }

  function formatChecked(iso) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!match) return String(iso || "");
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return months[Number(match[2]) - 1] + " " + Number(match[3]) + ", " + match[1];
  }

  function needsVerify(firm, plan) {
    var notes = ((plan && plan.notes) || "") + " " + ((firm && firm.notes) || "");
    return /third[\s-]?party/i.test(notes);
  }

  function selectedPlan(prefix) {
    var firmEl = $(prefix + "-firm");
    var sel = $(prefix + "-plan");
    var firm = catalogFirm(firmEl && firmEl.value);
    if (!firm || !sel || !sel.value) return null;
    for (var i = 0; i < firm.plans.length; i++) if (firm.plans[i].id === sel.value) return firm.plans[i];
    return null;
  }

  function selectedSize(prefix) {
    var plan = selectedPlan(prefix);
    var sel = $(prefix + "-size-pick");
    if (!plan || !sel || sel.value === "" || sel.hidden) return null;
    var idx = Number(sel.value);
    if (!isFinite(idx) || !plan.sizes[idx]) return null;
    return { index: idx, size: plan.sizes[idx], plan: plan };
  }

  function fillEvalFirmSelect(id) {
    var sel = $(id);
    if (!sel || !PROP_CATALOG) return;
    var current = FIRM_ALIAS[sel.value] || sel.value;
    var html = "<option value=\"none\">None</option>";
    (PROP_CATALOG.firms || []).forEach(function (firm) {
      if (!firm || !firm.id) return;
      EVAL_LABELS[firm.id] = firm.name || firm.id;
      html += "<option value=\"" + esc(firm.id) + "\">" + esc(firm.name || firm.id) + "</option>";
    });
    html += "<option value=\"other\">Other</option>";
    sel.innerHTML = html;
    if (current && optionExists(sel, current)) sel.value = current;
    else sel.value = "none";
  }

  function fillPlanOptions(prefix, includeBlank) {
    var sel = $(prefix + "-plan");
    var firm = catalogFirm($(prefix + "-firm") && $(prefix + "-firm").value);
    if (!sel) return;
    if (!firm) { sel.innerHTML = ""; return; }
    var html = includeBlank ? "<option value=\"\">Choose a plan</option>" : "";
    orderedPlans(firm).forEach(function (plan) {
      html += "<option value=\"" + esc(plan.id) + "\">" + esc(planLabelText(plan)) + "</option>";
    });
    sel.innerHTML = html;
  }

  function fillSizeOptions(prefix) {
    var sel = $(prefix + "-size-pick");
    var plan = selectedPlan(prefix);
    if (!sel) return;
    if (!plan) { sel.innerHTML = ""; return; }
    sel.innerHTML = (plan.sizes || []).map(function (size, i) {
      return "<option value=\"" + i + "\">" + esc(sizeOptionText(size)) + "</option>";
    }).join("");
    if (prefix === "prop" && S.prop && S.prop.accountSize) {
      for (var si = 0; si < plan.sizes.length; si++) {
        if (Number(plan.sizes[si].accountSize) === Number(S.prop.accountSize)) {
          sel.value = String(si);
          break;
        }
      }
    }
    var pills = $(prefix + "-size-pills");
    if (pills) {
      var current = sel.value;
      pills.innerHTML = (plan.sizes || []).map(function (size, i) {
        var on = String(current) === String(i) ? " is-on" : "";
        return "<button type=\"button\" class=\"" + on.trim() + "\" data-size-index=\"" + i + "\">" + esc(sizeOptionText(size)) + "</button>";
      }).join("");
    }
  }

  function firmHasPlan(firmId, planId) {
    var firm = catalogFirm(firmId);
    if (!firm || !planId) return false;
    for (var i = 0; i < firm.plans.length; i++) if (firm.plans[i].id === planId) return true;
    return false;
  }

  function selectSizeAmount(prefix, amount) {
    var plan = selectedPlan(prefix);
    var sel = $(prefix + "-size-pick");
    if (!plan || !sel) return;
    for (var i = 0; i < plan.sizes.length; i++) {
      if (Number(plan.sizes[i].accountSize) === Number(amount)) {
        sel.value = String(i);
        return;
      }
    }
  }

  function setOptionalMoney(id, value, zeroOk) {
    var el = $(id);
    if (!el) return;
    if (value == null || value === "" || value === "none") { el.value = ""; return; }
    var n = Number(value);
    if (!isFinite(n)) { el.value = ""; return; }
    if (n === 0 && !zeroOk) { el.value = ""; return; }
    el.value = String(n);
  }

  function rawMoney(id) {
    var el = $(id);
    if (!el || el.classList.contains("is-unoffered")) return "";
    return String(el.value || "").trim();
  }

  function unlockEvalFields(prefix) {
    ["cost", "activation", "dd", "target", "dll"].forEach(function (key) {
      var el = $(prefix + "-" + key);
      if (!el) return;
      if (el.classList.contains("is-unoffered")) el.value = "";
      el.disabled = false;
      el.readOnly = false;
      el.classList.remove("is-unoffered");
      if (el.getAttribute("data-was-number") === "1") el.type = "number";
    });
    var dd = $(prefix + "-dd-type");
    if (dd) {
      dd.disabled = false;
      dd.classList.remove("is-unoffered");
    }
  }

  function paintMoneyLock(id, state) {
    var el = $(id);
    if (!el || !state) return;
    if (el.type === "number") el.setAttribute("data-was-number", "1");
    if (!state.offered) {
      el.type = "text";
      el.value = "Not offered";
      el.disabled = true;
      el.readOnly = true;
      el.classList.add("is-unoffered");
      return;
    }
    el.type = "number";
    el.disabled = false;
    el.readOnly = false;
    el.classList.remove("is-unoffered");
    if (state.value !== "" && state.value != null) el.value = String(state.value);
  }

  function paintDrawdownLock(prefix, state) {
    var sel = $(prefix + "-dd-type");
    if (!sel || !state) return;
    if (!state.offered) {
      if (!optionExists(sel, "")) {
        var opt = document.createElement("option");
        opt.value = "";
        opt.textContent = "Not offered";
        sel.insertBefore(opt, sel.firstChild);
      }
      sel.value = "";
      sel.disabled = true;
      sel.classList.add("is-unoffered");
      return;
    }
    sel.disabled = true;
    sel.classList.add("is-unoffered");
    if (optionExists(sel, state.value)) sel.value = state.value;
  }

  function applyCatalogLocks(prefix, size) {
    if (!size || !engine.catalogFieldLocks) {
      unlockEvalFields(prefix);
      return;
    }
    var locks = engine.catalogFieldLocks(size);
    paintMoneyLock(prefix + "-cost", locks.evalFee);
    paintMoneyLock(prefix + "-activation", locks.activation);
    paintMoneyLock(prefix + "-dd", locks.maxDrawdown);
    paintMoneyLock(prefix + "-target", locks.profitTarget);
    paintMoneyLock(prefix + "-dll", locks.dailyLoss);
    paintDrawdownLock(prefix, locks.drawdown);
    if (prefix === "create" && locks.startBalance > 0 && $("create-balance")) {
      $("create-balance").value = String(locks.startBalance);
      markBalanceButtons();
    }
  }

  function setBillingMark(prefix, billing) {
    var el = $(prefix + "-cost-per");
    if (el) el.hidden = billing !== "monthly";
  }

  function clearPresetNote(prefix) {
    var meta = $(prefix + "-preset-meta");
    var verify = $(prefix + "-verify");
    if (meta) { meta.hidden = true; meta.textContent = ""; }
    if (verify) { verify.hidden = true; verify.textContent = ""; }
    setBillingMark(prefix, "");
  }

  function updatePresetNote(prefix) {
    var meta = $(prefix + "-preset-meta");
    var verify = $(prefix + "-verify");
    var picked = selectedSize(prefix);
    var firm = catalogFirm($(prefix + "-firm") && $(prefix + "-firm").value);
    var plan = picked ? picked.plan : selectedPlan(prefix);
    if (!meta) return;
    if (!picked || !PROP_CATALOG) {
      if (plan && plan.billing) setBillingMark(prefix, plan.billing);
      else if (!picked) clearPresetNote(prefix);
      return;
    }
    var source = picked.size.source || "";
    var safe = /^https?:\/\//i.test(source) ? source : "";
    meta.hidden = false;
    meta.innerHTML = "Prices and rules checked " + esc(formatChecked(PROP_CATALOG.checked)) + (safe ? " · <a href=\"" + esc(safe) + "\" target=\"_blank\" rel=\"noopener noreferrer\">Source</a>" : "");
    var show = needsVerify(firm, plan);
    if (verify) {
      verify.hidden = !show;
      verify.textContent = show ? "Verify at checkout" : "";
    }
    setBillingMark(prefix, plan && plan.billing);
  }

  function feedPropRules(size) {
    var parsed = engine.parseEvalConsistency(size.consistency);
    if ($("prop-days")) $("prop-days").value = size.minDays == null || size.minDays === "" ? "" : String(size.minDays);
    if ($("prop-consistency")) $("prop-consistency").value = parsed.consistency == null ? "" : String(Math.round(parsed.consistency * 100));
    if ($("prop-consistency-of") && parsed.consistency != null) $("prop-consistency-of").value = parsed.consistencyOf;
    return parsed;
  }

  function layoutEval(prefix) {
    var firmEl = $(prefix + "-firm");
    var firm = firmEl ? firmEl.value : "none";
    var rest = $(prefix + "-eval-rest");
    if (rest) rest.hidden = !firm || firm === "none";
    toggleEvalName(prefix);
    var known = !!catalogFirm(firm);
    var plan = selectedPlan(prefix);
    var usePick = !!(known && plan && plan.sizes && plan.sizes.length);
    var planWrap = $(prefix + "-plan-wrap");
    var pickWrap = $(prefix + "-size-pick-wrap");
    var pick = $(prefix + "-size-pick");
    var custom = $(prefix + "-size-custom");
    var firmObj = catalogFirm(firm);
    var planCount = firmObj ? orderedPlans(firmObj).length : 0;
    if (planWrap) planWrap.hidden = !(known && engine.planChooserVisible && engine.planChooserVisible(planCount));
    if (known && selectedSize(prefix)) applyCatalogLocks(prefix, selectedSize(prefix).size);
    else if (!known || firm === "other" || firm === "none") unlockEvalFields(prefix);
    if (pickWrap) pickWrap.hidden = !usePick;
    if (pick) pick.hidden = !usePick;
    if (custom) custom.hidden = !!usePick;
    if (!known) clearPresetNote(prefix);
    if (prefix === "create") syncBalancePills();
  }

  function applySelectedSize(prefix) {
    var picked = selectedSize(prefix);
    if (!picked) return;
    var size = picked.size;
    if ($(prefix + "-size")) $(prefix + "-size").value = size.accountSize == null ? "" : String(size.accountSize);
    if ($(prefix + "-cost")) $(prefix + "-cost").value = size.price == null ? "" : String(size.price);
    setOptionalMoney(prefix + "-activation", size.activationFee, true);
    if ($(prefix + "-dd")) $(prefix + "-dd").value = size.maxDrawdown == null ? "" : String(size.maxDrawdown);
    var dd = engine.mapEvalDrawdown(size.drawdownType);
    if (dd && $(prefix + "-dd-type")) $(prefix + "-dd-type").value = dd;
    if ($(prefix + "-target")) $(prefix + "-target").value = size.profitTarget == null ? "" : String(size.profitTarget);
    setOptionalMoney(prefix + "-dll", size.dailyLossLimit, false);
    feedPropRules(size);
    applyCatalogLocks(prefix, size);
    updatePresetNote(prefix);
    if (prefix === "create") syncBalanceFromSize(false);
  }

  function writeEvalNumbers(prefix, acct) {
    if ($(prefix + "-size")) $(prefix + "-size").value = acct && acct.accountSize ? String(acct.accountSize) : "";
    if ($(prefix + "-cost")) $(prefix + "-cost").value = acct && acct.cost != null && acct.cost !== "" ? String(acct.cost) : "";
    setOptionalMoney(prefix + "-activation", acct ? acct.activationFee : "", true);
    if ($(prefix + "-dd")) $(prefix + "-dd").value = acct && acct.maxDD != null && acct.maxDD !== "" ? String(acct.maxDD) : "";
    if ($(prefix + "-dd-type") && acct && acct.ddType) $(prefix + "-dd-type").value = acct.ddType;
    if ($(prefix + "-target")) $(prefix + "-target").value = acct && acct.target ? String(acct.target) : "";
    setOptionalMoney(prefix + "-dll", acct ? acct.dailyLimit : "", false);
    setBillingMark(prefix, acct && acct.billing);
  }

  function onEvalFirmChange(prefix) {
    var firm = $(prefix + "-firm") ? $(prefix + "-firm").value : "none";
    if (catalogFirm(firm)) {
      fillPlanOptions(prefix, false);
      fillSizeOptions(prefix);
      layoutEval(prefix);
      applySelectedSize(prefix);
      return;
    }
    layoutEval(prefix);
    if (prefix === "create") syncBalanceFromSize(false);
  }

  function onEvalPlanChange(prefix) {
    fillSizeOptions(prefix);
    layoutEval(prefix);
    if (selectedSize(prefix)) applySelectedSize(prefix);
    else clearPresetNote(prefix);
  }

  function restoreEvalForm(prefix, acct) {
    var firmEl = $(prefix + "-firm");
    if (!firmEl) return;
    fillEvalFirmSelect(prefix + "-firm");
    var firm = "none";
    if (acct && acct.firm && acct.firm !== "none") firm = FIRM_ALIAS[acct.firm] || acct.firm;
    else if (prefix === "eval") firm = "topstep";
    if (!optionExists(firmEl, firm)) firm = prefix === "eval" && optionExists(firmEl, "topstep") ? "topstep" : "none";
    firmEl.value = firm;
    if ($(prefix + "-firm-name")) $(prefix + "-firm-name").value = acct && acct.firm === "other" ? (acct.firmName || "") : "";
    if ($(prefix + "-nick") && acct && acct.nickname) $(prefix + "-nick").value = acct.nickname;
    var known = !!catalogFirm(firm);
    var keepSaved = !!(acct && acct.firm && acct.firm !== "none");
    if (known) {
      var matchPlan = keepSaved && firmHasPlan(firm, acct.planId);
      fillPlanOptions(prefix, keepSaved && !acct.planId);
      if (matchPlan && $(prefix + "-plan")) $(prefix + "-plan").value = acct.planId;
      fillSizeOptions(prefix);
      if (keepSaved && acct.sizeIndex != null && optionExists($(prefix + "-size-pick"), String(acct.sizeIndex))) {
        $(prefix + "-size-pick").value = String(acct.sizeIndex);
      } else if (keepSaved) selectSizeAmount(prefix, acct.accountSize);
    }
    layoutEval(prefix);
    if (known && !keepSaved) applySelectedSize(prefix);
    else if (keepSaved) {
      writeEvalNumbers(prefix, acct);
      updatePresetNote(prefix);
      if (!selectedSize(prefix)) setBillingMark(prefix, acct.billing);
    } else clearPresetNote(prefix);
  }

  function loadPropCatalog() {
    if (S.catalogPromise) return S.catalogPromise;
    S.catalogPromise = fetch("data/prop-firms.json").then(function (res) {
      if (!res.ok) throw new Error("catalog");
      return res.json();
    }).then(function (data) {
      if (!data || !Array.isArray(data.firms)) throw new Error("catalog");
      PROP_CATALOG = data;
      fillEvalFirmSelect("create-firm");
      fillEvalFirmSelect("eval-firm");
      fillFirmSelect();
      if (S.view === "replay") writeProp();
      if (S.view === "create" && S.formMode === "edit" && S.editingId) {
        var session = sessionById(S.editingId);
        if (session) fillEditForm(session);
      } else if (S.view === "create") {
        var firm = $("create-firm") && $("create-firm").value;
        if (catalogFirm(firm)) onEvalFirmChange("create");
        else layoutEval("create");
      }
    }).catch(function () { /* list prices stay manual if the file is missing */ });
    return S.catalogPromise;
  }

  function shortAcctId() {
    var alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var out = "";
    for (var i = 0; i < 6; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return out;
  }

  function sizeLabel(amount) {
    var n = Number(amount) || 0;
    if (n >= 1000 && n % 1000 === 0) return "$" + (n / 1000) + "K";
    if (n >= 1000 && n % 500 === 0) return "$" + (n / 1000).toFixed(1) + "K";
    return "$" + Math.round(n).toLocaleString("en-US");
  }

  function accountTitle(acct) {
    if (acct && acct.stage === "funded") return "Funded (Practice)";
    return sizeLabel(acct && acct.accountSize) + " Eval";
  }

  function accountButtonLabel(acct) {
    if (!acct) return "No eval account";
    if (acct.stage === "funded") return "Funded (Practice)";
    var nick = String(acct.nickname || "").trim();
    var title = accountTitle(acct);
    return nick ? title + " (" + nick + ")" : title;
  }

  function mobileAccountLabel(acct) {
    if (!acct) return "No account";
    if (acct.stage === "funded") return "Funded";
    var size = sizeLabel(acct.accountSize).replace(/^\$/, "");
    var nick = String(acct.nickname || "").trim().replace(/^Eval\s*/i, "");
    return nick ? size + " Eval " + nick : size + " Eval";
  }

  function accountByN(n) {
    var found = null;
    (S.accounts || []).forEach(function (acct) {
      if (Number(acct.n) === Number(n)) found = acct;
    });
    return found;
  }

  function latestOf(list) {
    var best = null;
    (list || []).forEach(function (acct) {
      if (!acct) return;
      if (!best || Number(acct.n) >= Number(best.n)) best = acct;
    });
    return best;
  }

  function clearEvalState() {
    S.accountStageFilter = "";
    S.accounts = [];
    S.selectedAccount = 0;
    S.books = {};
  }

  function blankProp() {
    return {
      enabled: false,
      firm: "custom",
      plan: "custom",
      firmLabel: "Custom",
      label: "Custom",
      accountSize: 0,
      profitTarget: 0,
      maxLoss: 0,
      drawdownType: "eod",
      trailLock: "none",
      trailBuffer: 0,
      dailyLossLimit: 0,
      dailyLossMode: "soft",
      maxMini: 0,
      maxMicro: 0,
      consistency: null,
      consistencyOf: "profit",
      minDays: 0
    };
  }

  function normalizeAccounts(list) {
    if (!Array.isArray(list)) return [];
    var used = {};
    return list.map(function (raw, index) {
      var acct = raw || {};
      var firm = acct.firm === "other" || EVAL_LABELS[acct.firm] ? acct.firm : "none";
      if (!EVAL_LABELS[firm]) firm = "none";
      var id = String(acct.id || "");
      if (!id || used[id]) id = shortAcctId();
      used[id] = true;
      return {
        n: Number(acct.n) > 0 ? Number(acct.n) : index + 1,
        id: id,
        firm: firm,
        firmName: firm === "none" ? "" : (acct.firmName || evalFirmLabel(firm, "")),
        nickname: String(acct.nickname || "").slice(0, 40),
        accountSize: Math.max(0, Number(acct.accountSize) || 0),
        cost: Math.max(0, Number(acct.cost) || 0),
        maxDD: Math.max(0, Number(acct.maxDD) || 0),
        ddType: acct.ddType === "intraday" || acct.ddType === "static" ? acct.ddType : "eod",
        target: Math.max(0, Number(acct.target) || 0),
        dailyLimit: Math.max(0, Number(acct.dailyLimit) || 0),
        startedAt: acct.startedAt == null || acct.startedAt === "" || !isFinite(Number(acct.startedAt)) ? null : Number(acct.startedAt),
        endedAt: acct.endedAt == null || acct.endedAt === "" || !isFinite(Number(acct.endedAt)) ? null : Number(acct.endedAt),
        status: acct.status === "Passed" || acct.status === "Blown" ? acct.status : "Active",
        stage: acct.stage === "funded" ? "funded" : "eval",
        frozen: acct.frozen === true,
        activated: acct.activated === true,
        sourceEval: acct.sourceEval == null || acct.sourceEval === "" || !isFinite(Number(acct.sourceEval)) ? null : Number(acct.sourceEval),
        pnl: Number(acct.pnl) || 0,
        trades: Number(acct.trades) || 0,
        prop: acct.prop || null,
        position: acct.position || null,
        pending: acct.pending || null,
        billing: acct.billing === "monthly" ? "monthly" : (acct.billing === "one_time" ? "one_time" : ""),
        monthPrice: acct.monthPrice == null || acct.monthPrice === "" || !isFinite(Number(acct.monthPrice)) ? null : Math.max(0, Number(acct.monthPrice)),
        resetFee: acct.resetFee == null || acct.resetFee === "" || !isFinite(Number(acct.resetFee)) ? null : Math.max(0, Number(acct.resetFee)),
        activationFee: Math.max(0, Number(acct.activationFee) || 0),
        planId: String(acct.planId || ""),
        sizeIndex: acct.sizeIndex == null || acct.sizeIndex === "" || !isFinite(Number(acct.sizeIndex)) ? null : Number(acct.sizeIndex),
        sourceUrl: String(acct.sourceUrl || ""),
        charges: normalizeCharges(acct.charges),
        payouts: normalizePayouts(acct.payouts),
        withdrawn: payoutWithdrawn(acct.payouts, acct.withdrawn),
        payoutCycleAt: finiteOrNull(acct.payoutCycleAt),
        payoutCycleIndex: finiteOrNull(acct.payoutCycleIndex),
        mllLock: finiteOrNull(acct.mllLock),
        mllFrozen: acct.mllFrozen === true,
        openPnl: finiteOrNull(acct.openPnl) || 0,
        cursorTime: finiteOrNull(acct.cursorTime)
      };
    }).map(function (acct) {
      acct.withdrawn = payoutWithdrawn(acct.payouts, acct.withdrawn);
      if (acct.mllLock == null && acct.payouts.length && acct.payouts[acct.payouts.length - 1].locked) {
        acct.mllLock = acct.payouts[acct.payouts.length - 1].floorAfter;
        acct.mllFrozen = acct.mllLock != null;
      }
      if (!acct.payouts.length) {
        acct.payoutCycleAt = null;
        acct.payoutCycleIndex = null;
        if (!acct.mllFrozen) acct.mllLock = null;
      }
      return acct;
    });
  }

  function finiteOrNull(value) {
    if (value == null || value === "" || !isFinite(Number(value))) return null;
    return Number(value);
  }

  function normalizePayouts(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (raw) {
      if (!raw) return null;
      var gross = Number(raw.gross);
      if (!isFinite(gross) || gross <= 0) return null;
      var split = Number(raw.split);
      if (!isFinite(split) || split < 0) split = 0;
      if (split > 1) split = 1;
      var net = Number(raw.net);
      if (!isFinite(net) || net < 0) net = engine.roundMoney(gross * split);
      return {
        at: finiteOrNull(raw.at),
        cursor: finiteOrNull(raw.cursor),
        gross: engine.roundMoney(gross),
        split: split,
        net: engine.roundMoney(net),
        balanceAfter: finiteOrNull(raw.balanceAfter),
        floorAfter: finiteOrNull(raw.floorAfter),
        locked: raw.locked === true
      };
    }).filter(Boolean);
  }

  function payoutWithdrawn(list, stored) {
    var payouts = Array.isArray(list) ? list : [];
    if (payouts.length) {
      var sum = 0;
      payouts.forEach(function (payout) {
        var n = Number(payout && payout.gross);
        if (isFinite(n) && n > 0) sum += n;
      });
      return engine.roundMoney(sum);
    }
    var n = Number(stored);
    if (!isFinite(n) || n < 0) return 0;
    return engine.roundMoney(n);
  }

  function normalizeCharges(list) {
    if (!Array.isArray(list)) return null;
    return list.map(function (raw) {
      var kind = raw && (raw.kind === "month" || raw.kind === "activation" || raw.kind === "reset" || raw.kind === "purchase") ? raw.kind : "";
      if (!kind) return null;
      var amount = Number(raw.amount);
      if (!isFinite(amount) || amount < 0) amount = 0;
      var at = raw.at == null || raw.at === "" || !isFinite(Number(raw.at)) ? null : Number(raw.at);
      return { kind: kind, amount: engine.roundMoney(amount), at: at };
    }).filter(Boolean);
  }

  function firmsMatch(acctFirm, propFirm) {
    if (acctFirm === propFirm) return true;
    var map = { mff: "mffu", tpt: "take_profit_trader", alpha: "alpha_futures" };
    return map[propFirm] === acctFirm;
  }

  function applyPresetRules(acct, fields) {
    if (!acct || !fields || !fields.planId) return;
    if (!acct.prop) acct.prop = propFromAccount(acct);
    acct.prop.minDays = fields.minDays == null || fields.minDays === "" ? 0 : Math.max(0, Number(fields.minDays) || 0);
    acct.prop.consistency = fields.consistency == null || fields.consistency === "" ? null : Number(fields.consistency);
    acct.prop.consistencyOf = fields.consistencyOf === "target" ? "target" : "profit";
  }

  function retargetInitialCharge(acct, billing, cost) {
    var kind = billing === "monthly" ? "month" : "purchase";
    var amount = engine.roundMoney(Math.max(0, Number(cost) || 0));
    var at = acct.startedAt == null || !isFinite(Number(acct.startedAt)) ? null : Number(acct.startedAt);
    if (!Array.isArray(acct.charges) || !acct.charges.length) {
      acct.charges = [{ kind: kind, amount: amount, at: at }];
      return;
    }
    var first = acct.charges[0];
    if (first && (first.kind === "month" || first.kind === "purchase")) {
      first.kind = kind;
      first.amount = amount;
    }
  }

  function propFromAccount(acct) {
    var base = acct && acct.prop ? engine.copyPlan(acct.prop) : blankProp();
    if (!acct || !acct.firm || acct.firm === "none") {
      base.enabled = false;
      return base;
    }
    base.enabled = true;
    var propFirm = acct.firm === "other" ? "custom" : acct.firm;
    if (PROP_FIRM_ALIAS[propFirm]) propFirm = PROP_FIRM_ALIAS[propFirm];
    base.firm = propFirm;
    base.firmLabel = acct.firmName || evalFirmLabel(acct.firm, "");
    base.plan = base.plan && base.plan !== "custom" ? base.plan : "custom";
    base.label = accountTitle(acct);
    base.accountSize = acct.accountSize;
    base.profitTarget = acct.target;
    base.maxLoss = acct.maxDD;
    base.drawdownType = acct.ddType || "eod";
    base.dailyLossLimit = acct.dailyLimit || 0;
    if (base.dailyLossLimit > 0 && base.dailyLossMode === "soft") base.dailyLossMode = "fail";
    return base;
  }

  function nextEvalName(accounts) {
    var evals = (accounts || []).filter(function (acct) {
      return acct.stage !== "funded" && acct.firm !== "none";
    });
    var names = new Set(evals.map(function (acct) { return String(acct.nickname || "").trim().toLowerCase(); }));
    var number = evals.length + 1;
    while (names.has("eval " + number)) number += 1;
    return "Eval " + number;
  }

  function makeAccount(fields, n, startedAt, accounts) {
    var at = startedAt == null || !isFinite(Number(startedAt)) ? null : Number(startedAt);
    var billing = fields.billing === "monthly" ? "monthly" : "one_time";
    var cost = Math.max(0, Number(fields.cost) || 0);
    var listPrice = fields.listPrice == null || !isFinite(Number(fields.listPrice)) ? null : Number(fields.listPrice);
    var acct = {
      n: n,
      id: shortAcctId(),
      firm: fields.firm,
      firmName: evalFirmLabel(fields.firm, fields.firmName),
      nickname: (String(fields.nickname || "").trim() || nextEvalName(accounts)).slice(0, 40),
      accountSize: fields.accountSize,
      cost: cost,
      maxDD: fields.maxDD,
      ddType: fields.ddType || "eod",
      target: fields.target || 0,
      dailyLimit: fields.dailyLimit || 0,
      startedAt: at,
      endedAt: null,
      status: "Active",
      pnl: 0,
      trades: 0,
      prop: null,
      position: null,
      pending: null,
      billing: billing,
      monthPrice: billing === "monthly" ? (listPrice == null ? cost : listPrice) : null,
      resetFee: fields.resetFee == null || fields.resetFee === "" || !isFinite(Number(fields.resetFee)) ? null : Number(fields.resetFee),
      activationFee: Math.max(0, Number(fields.activationFee) || 0),
      planId: fields.planId || "",
      sizeIndex: fields.sizeIndex == null || fields.sizeIndex === "" ? null : Number(fields.sizeIndex),
      sourceUrl: fields.sourceUrl || "",
      charges: [{
        kind: billing === "monthly" ? "month" : "purchase",
        amount: engine.roundMoney(cost),
        at: at
      }]
    };
    acct.prop = propFromAccount(acct);
    applyPresetRules(acct, fields);
    return acct;
  }

  function freshDefaultAccount(startedAt) {
    return makeAccount({
      firm: "other",
      firmName: "Eval",
      nickname: "Eval 1",
      accountSize: 50000,
      cost: 0,
      maxDD: 0,
      ddType: "eod",
      target: 0,
      dailyLimit: 0,
      billing: "one_time",
      activationFee: 0,
      resetFee: null,
      planId: "",
      sizeIndex: null,
      sourceUrl: ""
    }, 1, startedAt);
  }

  function installFreshEval() {
    var started = S.bars && S.bars[0] ? S.bars[0].t : null;
    var fresh = freshDefaultAccount(started);
    S.accounts = [fresh];
    S.books = {};
    ensureBook(fresh.n);
    S.selectedAccount = fresh.n;
    S.startBalance = 50000;
    if (S.settings) S.settings.account = 50000;
    if (S.engine) {
      S.engine.trades = [];
      S.engine.position = null;
      S.engine.pending = null;
    }
    S.prop = propFromAccount(fresh);
    if (S.settings) writeSettings();
    else writeProp();
  }

  function focusAccount(n) {
    var acct = accountByN(n);
    if (n && (!acct || passedEvaluation(acct))) return;
    if (Number(n) !== Number(S.selectedAccount)) {
      syncSelectedBook();
      S.selectedAccount = Number(n);
      var book = acct ? ensureBook(n) : null;
      if (S.engine) {
        S.engine.position = book ? book.position : null;
        S.engine.pending = book ? book.pending : null;
      }
      S.prop = acct ? propFromAccount(acct) : engine.defaultProp();
      writeProp();
    }
  }

  function deleteAccount(n) {
    var acct = accountByN(n);
    if (!acct) return;
    var wasSelected = Number(S.selectedAccount) === Number(n);
    if (wasSelected) syncSelectedBook();
    S.accounts = (S.accounts || []).filter(function (item) { return Number(item.n) !== Number(n); });
    if (S.books && S.books[n]) delete S.books[n];
    if (S.engine && Array.isArray(S.engine.trades)) {
      S.engine.trades = S.engine.trades.filter(function (trade) {
        return Number(trade.attempt) !== Number(n);
      });
    }
    if (!S.accounts.length) installFreshEval();
    else if (wasSelected) {
      if (S.engine) {
        S.engine.position = null;
        S.engine.pending = null;
      }
      focusAccount(restoredAccount(0));
    }
    renderLive();
    saveSession();
  }

  function syncAccountFromProp() {
    var acct = accountByN(S.selectedAccount);
    if (!acct || !S.prop || !acct.firm || acct.firm === "none") return;
    acct.accountSize = S.prop.accountSize;
    acct.target = S.prop.profitTarget;
    acct.maxDD = S.prop.maxLoss;
    acct.ddType = S.prop.drawdownType || acct.ddType || "eod";
    acct.dailyLimit = S.prop.dailyLossLimit || 0;
    var nextFirm = S.prop.firm === "custom" ? "other" : S.prop.firm;
    if (!EVAL_LABELS[nextFirm]) nextFirm = "other";
    if (!firmsMatch(acct.firm, nextFirm)) {
      acct.firm = nextFirm;
      acct.firmName = nextFirm === "other" ? (S.prop.firmLabel || "Other") : evalFirmLabel(nextFirm, S.prop.firmLabel);
    }
    acct.prop = engine.copyPlan(S.prop);
    acct.prop.enabled = true;
    acct.prop.firmLabel = acct.firmName || acct.prop.firmLabel;
  }

  function ensureBook(n) {
    if (!S.books) S.books = {};
    if (!S.books[n]) S.books[n] = { position: null, pending: null };
    return S.books[n];
  }

  function syncSelectedBook() {
    if (!S.selectedAccount || !S.engine) return;
    var book = ensureBook(S.selectedAccount);
    book.position = S.engine.position;
    book.pending = S.engine.pending;
  }

  function loadAccounts(session) {
    S.accountStageFilter = "";
    S.accounts = normalizeAccounts(session && session.accounts);
    S.books = {};
    var selected = Number(session && session.selectedAccount) || 0;
    S.accounts.forEach(function (acct) {
      var position = acct.position || null;
      if (acct.n === selected && !position && session && session.position) position = session.position;
      if (position && position.attempt == null) position.attempt = acct.n;
      S.books[acct.n] = { position: position, pending: acct.pending || null };
    });
    S.selectedAccount = restoredAccount(selected);
    var book = S.books[S.selectedAccount];
    if (S.engine && (book || S.accounts.length)) {
      S.engine.position = book ? book.position : null;
      S.engine.pending = book ? book.pending : null;
    }
  }

  function snapshotAccounts() {
    syncSelectedBook();
    return (S.accounts || []).map(function (acct) {
      var book = S.books[acct.n] || {};
      return {
        n: acct.n,
        id: acct.id,
        firm: acct.firm,
        firmName: acct.firmName,
        nickname: acct.nickname,
        accountSize: acct.accountSize,
        cost: acct.cost,
        maxDD: acct.maxDD,
        ddType: acct.ddType,
        target: acct.target,
        dailyLimit: acct.dailyLimit,
        startedAt: acct.startedAt,
        endedAt: acct.endedAt,
        status: acct.status,
        stage: acct.stage === "funded" ? "funded" : "eval",
        frozen: acct.frozen === true,
        activated: acct.activated === true,
        sourceEval: acct.sourceEval == null ? null : acct.sourceEval,
        pnl: realizedPnl(acct.n),
        trades: accountTrades(acct.n).length,
        prop: acct.prop,
        position: book.position || null,
        pending: book.pending || null,
        billing: acct.billing || "",
        monthPrice: acct.monthPrice,
        resetFee: acct.resetFee,
        activationFee: acct.activationFee || 0,
        planId: acct.planId || "",
        sizeIndex: acct.sizeIndex == null ? null : acct.sizeIndex,
        sourceUrl: acct.sourceUrl || "",
        charges: acct.charges || null,
        payouts: Array.isArray(acct.payouts) ? acct.payouts.map(function (payout) {
          return payout ? {
            at: payout.at,
            cursor: payout.cursor,
            gross: payout.gross,
            split: payout.split,
            net: payout.net,
            balanceAfter: payout.balanceAfter,
            floorAfter: payout.floorAfter,
            locked: payout.locked === true
          } : payout;
        }) : [],
        withdrawn: Math.max(0, Number(acct.withdrawn) || 0),
        payoutCycleAt: acct.payoutCycleAt == null ? null : acct.payoutCycleAt,
        payoutCycleIndex: acct.payoutCycleIndex == null ? null : acct.payoutCycleIndex,
        mllLock: acct.mllLock == null ? null : acct.mllLock,
        mllFrozen: acct.mllFrozen === true,
        openPnl: openPnlFor(acct.n),
        cursorTime: S.bars && S.bars[S.cursor] ? S.bars[S.cursor].t : (acct.cursorTime == null ? null : acct.cursorTime)
      };
    });
  }

  function accountTrades(n) {
    var trades = (S.engine && S.engine.trades) || [];
    if (engine.tradesForAccount) return engine.tradesForAccount(trades, n);
    if (!n) return trades.slice();
    return trades.filter(function (trade) { return trade.attempt === n; });
  }

  function paintedRowForBar(index) {
    var rows = S.painted || [];
    var n = Number(index);
    if (!isFinite(n) || !rows.length) return -1;
    var lo = 0;
    var hi = rows.length - 1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      var row = rows[mid];
      var from = row && row.from != null ? Number(row.from) : mid;
      var to = row && row.to != null ? Number(row.to) : from;
      if (n < from) hi = mid - 1;
      else if (n > to) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  function barChartTime(index) {
    var row = paintedRowForBar(index);
    return row < 0 || !S.painted[row] ? null : S.painted[row].time;
  }

  function refreshTradeMarks() {
    if (!chartUi || !chartUi.setTradeMarks || !engine.tradeMarks) return;
    var cursor = S.bars && S.bars.length ? Math.min(Math.max(0, S.cursor | 0), S.bars.length - 1) : -1;
    var revealedTime = cursor >= 0 && S.bars[cursor] ? S.bars[cursor].t : null;
    var marks = engine.tradeMarks((S.engine && S.engine.trades) || [], S.selectedAccount || 0, cursor, revealedTime);
    for (var i = 0; i < marks.length; i++) {
      marks[i].entryChart = marks[i].entryIndex == null ? null : barChartTime(marks[i].entryIndex);
      marks[i].exitChart = marks[i].exitIndex == null ? null : barChartTime(marks[i].exitIndex);
    }
    chartUi.setTradeMarks(marks);
  }

  /* Scroll the price chart so this account's trade sits in the middle.
     Replay time (S.cursor) stays where it is. */
  function focusTrade(id) {
    if (!id || !S.chart || !S.bars || !S.bars.length) return;
    var trades = visibleTrades();
    var trade = null;
    for (var i = 0; i < trades.length; i++) {
      if (trades[i] && String(trades[i].id) === String(id)) { trade = trades[i]; break; }
    }
    if (!trade) return;
    var cursor = Math.min(Math.max(0, S.cursor | 0), S.bars.length - 1);
    var kept = S.cursor;
    var entry = Number(trade.entryIndex);
    if (!isFinite(entry) || entry > cursor) return;
    var exit = Number(trade.exitIndex);
    if (!isFinite(exit) || exit > cursor) exit = entry;
    var win = S.barWindow;
    if (!win || entry < win.from || exit > win.to) paint(false, { focusIndex: Math.round((entry + exit) / 2) });
    if (S.cursor !== kept) S.cursor = kept;
    var a = paintedRowForBar(entry);
    var b = paintedRowForBar(exit);
    if (a < 0) return;
    if (b < 0) b = a;
    var lo = Math.min(a, b);
    var hi = Math.max(a, b);
    var mid = (lo + hi) / 2;
    var range = null;
    try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
    var width = range && range.to > range.from ? (range.to - range.from) : 80;
    var span = hi - lo;
    if (span + 16 > width) width = span + 16;
    S.centering = true;
    try {
      S.chart.timeScale().setVisibleLogicalRange({ from: mid - width / 2, to: mid + width / 2 });
    } catch (err2) { /* chart gone */ }
    S.centering = false;
    if (S.cursor !== kept) S.cursor = kept;
    if (chartUi && chartUi.holdView) chartUi.holdView();
    refreshTradeMarks();
    if (chartUi && chartUi.highlightTrade) chartUi.highlightTrade(String(trade.id));
  }

  function visibleTrades() {
    if (S.selectedAccount) return accountTrades(S.selectedAccount);
    if (S.accounts && S.accounts.length) return [];
    return (S.engine && S.engine.trades) || [];
  }

  function realizedPnl(n) {
    var sum = 0;
    accountTrades(n).forEach(function (trade) { sum += Number(trade.pnl) || 0; });
    return engine.roundMoney(sum);
  }

  function cursorBarTime() {
    return S.bars && S.bars[S.cursor] ? S.bars[S.cursor].t : null;
  }

  function dayPnlFor(n) {
    var cursorTime = cursorBarTime();
    var trades = n ? accountTrades(n) : ((S.engine && S.engine.trades) || []);
    var open = 0;
    if (cursorTime) {
      if (n) open = openPnlFor(n);
      else if (S.engine && S.engine.position) open = engine.unrealized(S.engine, S.bars[S.cursor]);
      return engine.sessionDayPnl(trades, cursorTime, open);
    }
    var acct = n ? accountByN(n) : null;
    if (acct && acct.cursorTime) return engine.sessionDayPnl(trades, acct.cursorTime, acct.openPnl || 0);
    return 0;
  }

  function openPnlFor(n) {
    if (!n || !S.engine || !S.bars[S.cursor]) return 0;
    var position = n === S.selectedAccount ? S.engine.position : (S.books[n] && S.books[n].position);
    if (!position) return 0;
    return engine.unrealized({
      position: position,
      pointValue: S.engine.pointValue,
      commission: S.engine.commission
    }, S.bars[S.cursor]);
  }

  function evalAccount(acct) {
    if (!acct) return engine.evaluateProp([], { enabled: false });
    var opts = propFromAccount(acct);
    var open = openPnlFor(acct.n);
    opts.openPnl = open;
    opts.openTime = open && S.bars[S.cursor] ? S.bars[S.cursor].t : null;
    opts.cursorTime = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
    opts.withdrawn = Math.max(0, Number(acct.withdrawn) || 0);
    if (acct.mllFrozen && acct.mllLock != null && isFinite(Number(acct.mllLock))) opts.mllLock = Number(acct.mllLock);
    return engine.evaluateProp(accountTrades(acct.n), opts);
  }

  function reviewAccounts() {
    var barT = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
    var changed = false;
    (S.accounts || []).forEach(function (acct) {
      if (!acct.firm || acct.firm === "none") return;
      var trades = accountTrades(acct.n);
      var realized = realizedPnl(acct.n);
      if (acct.pnl !== realized || acct.trades !== trades.length) {
        acct.pnl = realized;
        acct.trades = trades.length;
        changed = true;
      }
      if (acct.frozen || acct.activated) return;
      if (acct.stage === "funded") {
        if (acct.status === "Blown") return;
        var fundedView = evalAccount(acct);
        if (fundedView.failed) {
          acct.status = "Blown";
          acct.endedAt = barT;
          var fundedBook = ensureBook(acct.n);
          fundedBook.pending = null;
          if (acct.n === S.selectedAccount && S.engine) S.engine.pending = null;
          syncSelectedBook();
          changed = true;
        }
        return;
      }
      if (acct.status === "Blown" || acct.status === "Passed") return;
      var view = evalAccount(acct);
      if (view.failed) {
        acct.status = "Blown";
        acct.endedAt = barT;
        var book = ensureBook(acct.n);
        book.pending = null;
        if (acct.n === S.selectedAccount && S.engine) S.engine.pending = null;
        syncSelectedBook();
        changed = true;
      } else if (view.passed && !ensureBook(acct.n).position) {
        acct.status = "Passed";
        ensureBook(acct.n).pending = null;
        if (acct.n === S.selectedAccount && S.engine) S.engine.pending = null;
        acct.endedAt = barT;
        if (!(Number(acct.activationFee) > 0)) {
          var due = catalogActivationFee(acct);
          if (due > 0) acct.activationFee = due;
        }
        changed = true;
      }
    });
    if (passedEvaluation(accountByN(S.selectedAccount))) {
      focusAccount(restoredAccount(S.selectedAccount));
      syncLines();
      changed = true;
    }
    if (changed && !S.booting) scheduleSave();
  }

  function passedEvaluation(acct) {
    return !!(acct && acct.stage !== "funded" && acct.status === "Passed");
  }

  function restoredAccount(n) {
    var acct = accountByN(n);
    if (acct && !passedEvaluation(acct)) return acct.n;
    var active = latestOf((S.accounts || []).filter(function (item) {
      return !passedEvaluation(item) && item.status !== "Blown";
    }));
    return active ? active.n : 0;
  }

  function accountOrderBlock() {
    var acct = accountByN(S.selectedAccount);
    if (acct && acct.status === "Blown") return "This account is blown. Add another account to keep trading.";
    if (passedEvaluation(acct) || (!acct && S.accounts && S.accounts.length)) {
      return "Open Accounts to select, activate, or add an account before trading.";
    }
    return "";
  }

  function wholeDollars(value) {
    var n = Math.round(Number(value) || 0);
    return "$" + n.toLocaleString("en-US");
  }

  function canFund(acct) {
    if (!acct || !acct.firm || acct.firm === "none") return false;
    if (acct.stage === "funded" || acct.activated || acct.frozen || acct.status === "Blown") return false;
    return passedEvaluation(acct);
  }

  function payoutRulesFor(acct) {
    var firm = acct ? catalogFirm(acct.firm) : null;
    var plan = null;
    if (firm) {
      (firm.plans || []).forEach(function (item) {
        if (item && item.id === acct.planId) plan = item;
      });
    }
    var size = null;
    if (plan && acct.sizeIndex != null && plan.sizes && plan.sizes[Number(acct.sizeIndex)]) size = plan.sizes[Number(acct.sizeIndex)];
    if (!size && plan && plan.sizes) {
      (plan.sizes || []).forEach(function (item) {
        if (!size && Number(item.accountSize) === Number(acct.accountSize)) size = item;
      });
    }
    return engine.normalizePayoutRules(plan && plan.payout, acct || {}, size && size.payout);
  }

  function payoutPlanLabel(acct) {
    if (!acct) return "";
    var firm = catalogFirm(acct.firm);
    var plan = null;
    if (firm) {
      (firm.plans || []).forEach(function (item) {
        if (item && item.id === acct.planId) plan = item;
      });
    }
    var n = Number(acct.accountSize) || 0;
    var size = "";
    if (n >= 1000 && n % 1000 === 0) size = (n / 1000) + "K";
    else if (n) size = n.toLocaleString("en-US");
    var name = acct.firmName || (firm && firm.name) || "Prop firm";
    var planName = plan && plan.name ? plan.name : (acct.nickname || "Funded");
    return name + " · " + planName + (size ? " · " + size : "");
  }

  function payoutContext(acct, amount) {
    var view = acct ? evalAccount(acct) : null;
    var pos = null;
    if (acct && acct.n === S.selectedAccount && S.engine) pos = S.engine.position;
    else if (acct && S.books[acct.n]) pos = S.books[acct.n].position;
    return {
      stage: acct && acct.stage,
      status: acct && acct.status,
      failed: !!(view && view.failed),
      accountSize: acct ? acct.accountSize : 0,
      maxDD: acct ? acct.maxDD : 0,
      dailyLimit: acct ? acct.dailyLimit : 0,
      balance: view ? view.balance : 0,
      floor: view ? view.floor : null,
      trades: acct ? accountTrades(acct.n) : [],
      openPnl: cursorBarTime() ? (acct ? openPnlFor(acct.n) : 0) : (acct && acct.openPnl != null ? Number(acct.openPnl) || 0 : 0),
      cursorTime: cursorBarTime() || (acct ? acct.cursorTime : null),
      cursor: S.cursor,
      open: !!pos,
      payouts: acct && acct.payouts || [],
      payoutCycleAt: acct ? acct.payoutCycleAt : null,
      withdrawn: acct ? acct.withdrawn : 0,
      mllLock: acct ? acct.mllLock : null,
      mllFrozen: !!(acct && acct.mllFrozen),
      amount: amount,
      rules: payoutRulesFor(acct)
    };
  }

  function payoutButtonState(acct) {
    if (!acct || !acct.firm || acct.firm === "none") return { show: false, enabled: false, note: "" };
    if (acct.stage === "funded") {
      var blown = acct.status === "Blown";
      return { show: true, enabled: !blown, note: blown ? "Drawdown breached." : "" };
    }
    if (acct.status === "Blown") return { show: false, enabled: false, note: "" };
    return { show: true, enabled: false, note: "Available once funded" };
  }

  function payoutState(acct, view) {
    if (!acct || acct.stage !== "funded" || !view) return null;
    var quote = engine.quotePayout(payoutContext(acct, 0));
    var text = view.failed ? "Drawdown breached." : (quote.eligible ? "Payout eligible." : (quote.block || ""));
    return { eligible: !!quote.eligible && !view.failed, text: text, quote: quote };
  }

  function roiMarkup(list) {
    var roi = engine.roiSummary(list || []);
    var cls = roi.net < 0 ? " is-down" : " is-up";
    return "<div class=\"bt-roi\">" +
      "<p class=\"bt-roi-line\"><span>Total payouts received</span><strong>" + esc(engine.money(roi.payouts)) + "</strong></p>" +
      "<p class=\"bt-roi-line\"><span>Total prop spending</span><strong>" + esc(engine.money(roi.spending)) + "</strong></p>" +
      "<p class=\"bt-roi-line bt-roi-net" + cls + "\"><span>Net profit</span><strong>" + esc(engine.money(roi.net)) + "</strong></p>" +
      "</div>";
  }

  function paintPayoutButton(id, acct) {
    var btn = $(id);
    if (!btn) return;
    var state = payoutButtonState(acct);
    btn.hidden = !state.show;
    btn.disabled = !state.enabled;
    btn.title = state.note || "";
    var note = $(id + "-note");
    if (note) {
      note.hidden = !state.note;
      note.textContent = state.note || "";
    }
  }

  function payoutMark(pass) {
    if (pass) {
      return "<svg class=\"bt-pay-ico\" viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path d=\"M3.2 8.2 6.4 11.4 12.8 4.6\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>";
    }
    return "<svg class=\"bt-pay-ico\" viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path d=\"M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\"/></svg>";
  }

  function payoutCheckHtml(check) {
    var bar = "";
    if (check.id === "winning" && check.progress != null) {
      var pct = Math.round(Math.max(0, Math.min(1, Number(check.progress) || 0)) * 100);
      bar = "<span class=\"bt-pay-bar\" role=\"progressbar\" aria-valuemin=\"0\" aria-valuemax=\"100\" aria-valuenow=\"" + pct + "\"><span style=\"width:" + pct + "%\"></span></span>";
    }
    return "<li class=\"bt-pay-check " + (check.pass ? "is-pass" : "is-fail") + "\">" +
      "<span class=\"bt-pay-mark\" aria-hidden=\"true\">" + payoutMark(check.pass) + "</span>" +
      "<span class=\"bt-pay-check-main\"><span class=\"bt-pay-check-label\">" + esc(check.label) + "</span>" +
      "<span class=\"bt-pay-check-detail\">" + esc(check.detail) + "</span></span>" +
      bar + "</li>";
  }

  function payoutHistoryHtml(payouts) {
    if (!payouts || !payouts.length) return "<p class=\"bt-pay-quiet\">No payouts yet.</p>";
    var rows = payouts.slice().reverse().map(function (payout) {
      var when = payout.at != null ? zoneStamp(payout.at) : "—";
      return "<li><span>" + esc(when) + "</span><span>Withdrawn " + esc(engine.money(payout.gross)) +
        " · " + esc(Math.round((Number(payout.split) || 0) * 100) + "%") +
        " · Net " + esc(engine.money(payout.net)) +
        " · Bal " + esc(engine.money(payout.balanceAfter)) + "</span></li>";
    }).join("");
    return "<h3>Payout history</h3><ul class=\"bt-pay-history\">" + rows + "</ul>";
  }

  function payoutImpactHtml(quote) {
    var floor = quote.floorAfter == null ? "—" : engine.money(quote.floorAfter);
    return "<p><span>Requested withdrawal</span><strong>" + esc(engine.money(quote.requested || 0)) + "</strong></p>" +
      "<p><span>Firm profit split</span><strong>" + esc(quote.splitLabel || "—") + "</strong></p>" +
      "<p class=\"bt-pay-emph\"><span>Net payout to you</span><strong>" + esc(engine.money(quote.netToYou || 0)) + "</strong></p>" +
      "<p><span>New balance after payout</span><strong>" + esc(engine.money(quote.balanceAfter)) + "</strong></p>" +
      "<p><span>New MLL / drawdown floor</span><strong>" + esc(floor) + "</strong></p>";
  }

  function paintPayoutModal() {
    var acct = accountByN(S.payoutAccount);
    var dialog = $("payout-dialog");
    if (!dialog || !acct) return;
    var amount = $("payout-amount") ? $("payout-amount").value : "";
    var quote = engine.quotePayout(payoutContext(acct, amount));
    var plan = $("payout-plan");
    if (plan) plan.textContent = payoutPlanLabel(acct);
    var stats = $("payout-stats");
    if (stats) {
      stats.innerHTML = "<p><span>Balance</span><strong>" + esc(engine.money(quote.balance)) + "</strong></p>" +
        "<p><span>Available profit</span><strong>" + esc(engine.money(quote.availableProfit)) + "</strong></p>" +
        "<p class=\"bt-pay-hero\"><span>Max withdrawable now</span><strong>" + esc(engine.money(quote.maxWithdrawable)) + "</strong></p>";
    }
    var checks = $("payout-checks");
    if (checks) checks.innerHTML = (quote.checks || []).map(payoutCheckHtml).join("");
    var impact = $("payout-impact");
    if (impact) impact.innerHTML = payoutImpactHtml(quote);
    var issue = engine.payoutAmountIssue(amount, quote);
    var echoed = false;
    (quote.checks || []).forEach(function (check) {
      if (issue && (issue === check.need || issue === check.detail)) echoed = true;
    });
    var block = $("payout-block");
    if (block) {
      var showIssue = !!issue && !echoed;
      block.hidden = !showIssue;
      block.textContent = showIssue ? issue : "";
    }
    var submit = $("payout-submit");
    if (submit) submit.disabled = !!issue;
    var history = $("payout-history");
    if (history) history.innerHTML = payoutHistoryHtml(acct.payouts);
    var roi = $("payout-roi");
    if (roi) roi.innerHTML = "<h3>Net profit vs. spending</h3>" + roiMarkup(S.accounts);
    S.payoutQuote = quote;
  }

  function openPayoutDialog(n) {
    var acct = accountByN(n || S.selectedAccount);
    if (!acct) return;
    var state = payoutButtonState(acct);
    if (!state.show || !state.enabled) return;
    if (n && n !== S.selectedAccount) selectAccount(n);
    acct = accountByN(S.selectedAccount);
    S.payoutAccount = acct ? acct.n : 0;
    var input = $("payout-amount");
    if (input) input.value = "";
    paintPayoutModal();
    var dialog = $("payout-dialog");
    if (dialog && dialog.showModal && !dialog.open) dialog.showModal();
  }

  function closePayoutDialog() {
    var dialog = $("payout-dialog");
    if (dialog && dialog.close && dialog.open) dialog.close();
    S.payoutAccount = 0;
  }

  function submitPayoutRequest(event) {
    if (event) event.preventDefault();
    var acct = accountByN(S.payoutAccount || S.selectedAccount);
    if (!acct || acct.stage !== "funded") return;
    var input = $("payout-amount");
    var result = engine.commitPayout(payoutContext(acct, input ? input.value : ""));
    if (!result.ok) {
      paintPayoutModal();
      var block = $("payout-block");
      if (block) block.textContent = result.reason || "Payout rules are not met.";
      return;
    }
    acct.payouts = result.payouts;
    acct.withdrawn = result.withdrawn;
    acct.payoutCycleAt = result.payoutCycleAt;
    acct.payoutCycleIndex = result.payoutCycleIndex;
    acct.mllLock = result.mllLock;
    acct.mllFrozen = result.mllFrozen === true;
    closePayoutDialog();
    renderLive();
    saveSession();
    var roi = engine.roiSummary(S.accounts);
    setStatus("Payout requested. " + engine.money(result.payout.gross) + " left the account. You receive " + engine.money(result.payout.net) + ". Balance " + engine.money(result.balanceAfter) + ". Net profit " + engine.money(roi.net) + ".");
  }

  function renderEvalChrome() {
    var acct = accountByN(S.selectedAccount);
    var view = currentPropView();
    var funded = !!(acct && acct.stage === "funded");
    var note = "";
    if (!funded && view && view.targetAdjusted && view.targetNote) {
      note = "Base target " + wholeDollars(view.baseTarget) + ". " + view.targetNote;
    }
    var adjust = $("eval-adjust");
    if (adjust) {
      adjust.hidden = !note;
      adjust.textContent = note;
      adjust.title = note;
    }
    var metric = $("metric-target");
    var metricVal = $("metric-target-val");
    var showTarget = !!(!funded && acct && acct.firm && acct.firm !== "none" && view && view.target > 0);
    if (metric) metric.hidden = !showTarget;
    if (metricVal && showTarget) {
      metricVal.textContent = wholeDollars(view.target);
      if (metric) metric.title = note || ("Profit target " + wholeDollars(view.baseTarget || view.target));
    }
    var offer = canFund(acct);
    ["activate-funded", "activate-funded-results"].forEach(function (id) {
      var btn = $(id);
      if (btn) btn.hidden = !offer;
    });
    paintPayoutButton("request-payout", acct);
    paintPayoutButton("request-payout-results", acct);
    var feeLabel = $("results-fee-label");
    var feeInput = $("results-activation");
    if (feeLabel) feeLabel.hidden = !offer;
    if (feeInput && offer && document.activeElement !== feeInput) {
      var shownFee = Math.max(0, Number(acct && acct.activationFee) || 0);
      if (!(shownFee > 0)) shownFee = catalogActivationFee(acct);
      if (!(shownFee > 0) && acct && acct.firm === "topstep") shownFee = 149;
      feeInput.value = String(shownFee);
    }
    var cons = $("results-consistency");
    if (cons) {
      var consText = view && view.consistencyText ? view.consistencyText : "";
      cons.hidden = !consText;
      cons.textContent = consText;
      cons.className = "bt-cons-pill is-" + ((view && view.consistencyState) || "none");
    }
    var box = $("results-eval");
    if (!box) return;
    var pay = funded ? payoutState(acct, view) : null;
    box.hidden = !(note || offer || funded);
    var targetNote = $("results-target-note");
    if (targetNote) targetNote.textContent = note;
    var fundedNote = $("results-funded-note");
    if (fundedNote) {
      fundedNote.textContent = funded
        ? ("Funded (Practice). Balance reset to " + engine.money(acct.accountSize) + ". " + (pay ? pay.text : "") + " Passed eval kept in history.")
        : "";
    }
    var payoutDialog = $("payout-dialog");
    if (payoutDialog && payoutDialog.open && S.payoutAccount) paintPayoutModal();
  }

  function catalogActivationFee(acct) {
    if (!acct) return 0;
    var firm = catalogFirm(acct.firm);
    var plan = null;
    if (firm) {
      (firm.plans || []).forEach(function (item) {
        if (item && item.id === acct.planId) plan = item;
      });
      if (!plan) {
        (firm.plans || []).forEach(function (item) {
          if (!plan && Number(item && item.activationFee) > 0) plan = item;
        });
      }
    }
    if (plan) {
      var size = plan.sizes && acct.sizeIndex != null ? plan.sizes[Number(acct.sizeIndex)] : null;
      var raw = size && size.activationFee != null && size.activationFee !== "" ? size.activationFee : plan.activationFee;
      var n = Number(raw);
      if (isFinite(n) && n >= 0) return engine.roundMoney(n);
    }
    if (acct.firm === "topstep") return 149;
    return 0;
  }

  function editedActivationFee(acct) {
    if (!acct) return null;
    var nodes = [];
    var propAmt = $("prop-activate-amt");
    if (propAmt && acct.n === S.selectedAccount) nodes.push(propAmt);
    document.querySelectorAll("[data-amt-for='activation']").forEach(function (el) {
      if (String(el.getAttribute("data-acct") || "") === String(acct.n)) nodes.push(el);
    });
    var evalAmt = $("eval-activation");
    if (evalAmt && document.activeElement === evalAmt) nodes.push(evalAmt);
    var resultsAmt = $("results-activation");
    var resultsLabel = $("results-fee-label");
    if (resultsAmt && resultsLabel && !resultsLabel.hidden && acct && String(acct.n) === String(S.selectedAccount)) nodes.push(resultsAmt);
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || el.value == null) continue;
      var raw = String(el.value).trim();
      if (raw === "") continue;
      var n = Number(raw);
      if (isFinite(n) && n >= 0) return engine.roundMoney(n);
    }
    return null;
  }

  function activationFeeDue(acct) {
    var edited = editedActivationFee(acct);
    if (edited != null && edited > 0) return edited;
    var stored = Math.max(0, Number(acct && acct.activationFee) || 0);
    if (stored > 0) return stored;
    var catalog = catalogActivationFee(acct);
    if (catalog > 0) return catalog;
    if (acct && acct.firm === "topstep") return 149;
    return edited != null ? edited : 0;
  }

  function recordActivationCharge(acct, fee) {
    if (!acct || !(fee > 0) || hasCharge(acct, "activation")) return false;
    if (!Array.isArray(acct.charges)) acct.charges = [];
    if (!acct.charges.length) {
      var seeded = Math.max(0, Number(acct.cost) || 0);
      if (seeded > 0) {
        acct.charges.push({
          kind: acct.billing === "monthly" ? "month" : "purchase",
          amount: engine.roundMoney(seeded),
          at: chargeStamp(acct)
        });
      }
    }
    acct.charges.push({ kind: "activation", amount: engine.roundMoney(fee), at: chargeStamp(acct) });
    acct.activationFee = engine.roundMoney(fee);
    return true;
  }

  function activateFundedPractice(evalId) {
    var acct = accountByN(evalId || S.selectedAccount);
    if (!canFund(acct)) return;
    acct.stage = "eval";
    acct.frozen = true;
    acct.activated = true;
    var fee = activationFeeDue(acct);
    if (!(fee > 0) && acct.firm === "topstep") fee = 149;
    recordActivationCharge(acct, fee);
    acct.endedAt = acct.endedAt || (S.bars[S.cursor] ? S.bars[S.cursor].t : null);
    var book = ensureBook(acct.n);
    book.position = null;
    book.pending = null;
    if (S.engine && acct.n === S.selectedAccount) {
      S.engine.position = null;
      S.engine.pending = null;
    }
    var n = (latestOf(S.accounts) ? latestOf(S.accounts).n : acct.n) + 1;
    var funded = {
      n: n,
      id: shortAcctId(),
      firm: acct.firm,
      firmName: acct.firmName,
      nickname: "Funded (Practice)",
      accountSize: acct.accountSize,
      cost: 0,
      maxDD: acct.maxDD,
      ddType: acct.ddType,
      target: acct.target,
      dailyLimit: acct.dailyLimit,
      startedAt: S.bars[S.cursor] ? S.bars[S.cursor].t : acct.startedAt,
      endedAt: null,
      status: "Active",
      stage: "funded",
      frozen: false,
      activated: false,
      sourceEval: acct.n,
      pnl: 0,
      trades: 0,
      prop: acct.prop ? engine.copyPlan(acct.prop) : propFromAccount(acct),
      position: null,
      pending: null,
      billing: "",
      monthPrice: null,
      resetFee: null,
      activationFee: 0,
      planId: acct.planId || "",
      sizeIndex: acct.sizeIndex,
      sourceUrl: acct.sourceUrl || "",
      charges: [],
      payouts: [],
      withdrawn: 0,
      payoutCycleAt: null,
      payoutCycleIndex: null,
      mllLock: null,
      mllFrozen: false
    };
    if (funded.prop) {
      funded.prop = engine.copyPlan(funded.prop);
      funded.prop.enabled = true;
      funded.prop.accountSize = funded.accountSize;
      funded.prop.label = "Funded (Practice)";
    }
    S.accounts.push(funded);
    S.accountStageFilter = "funded";
    ensureBook(n);
    selectAccount(n);
    paintSpend(S.accounts);
    saveSession();
    var parts = engine.spendBreakdown(S.accounts);
    setStatus("Funded (Practice) is active. Activation fee " + engine.money(fee) + " added. Spent on activations " + engine.money(parts.activations) + ". Total spent on prop firms " + engine.money(parts.total) + ".");
  }

  function advanceAll(from, to) {
    if (S.engine) {
      (S.accounts || []).forEach(function (acct) {
        if (acct.n === S.selectedAccount || acct.frozen || passedEvaluation(acct)) return;
        var book = ensureBook(acct.n);
        var state = {
          pointValue: S.engine.pointValue,
          commission: S.engine.commission,
          trades: S.engine.trades,
          position: book.position,
          pending: book.pending
        };
        engine.advance(state, S.bars, from, to);
        book.position = state.position;
        book.pending = state.pending;
      });
    }
    var result = engine.advance(S.engine, S.bars, from, to);
    syncSelectedBook();
    return result;
  }

  function selectAccount(n) {
    var acct = accountByN(n);
    if (!acct || passedEvaluation(acct)) return;
    if (n !== S.selectedAccount) {
      focusAccount(n);
      syncLines();
    }
    closeAccountPanel();
    renderLive();
    scheduleSave();
  }

  function spentOf(list) {
    return engine.spendBreakdown(list).total;
  }

  function paintSpend(list) {
    var parts = engine.spendBreakdown(list);
    var html = accountSummaryMarkup(list);
    var spent = $("acct-spent");
    if (spent) spent.innerHTML = html;
    var results = $("results-spend");
    if (results) results.innerHTML = html;
    return parts;
  }

  function chargeLabel(amount) {
    var n = engine.roundMoney(Number(amount) || 0);
    if (Math.abs(n - Math.round(n)) < 0.001) return "$" + Math.round(n).toLocaleString("en-US");
    return engine.money(n);
  }

  function monthStats(acct) {
    var count = 0;
    var sum = 0;
    (acct && acct.charges || []).forEach(function (charge) {
      if (!charge || charge.kind !== "month") return;
      count += 1;
      var amount = Number(charge.amount);
      if (isFinite(amount) && amount > 0) sum += amount;
    });
    return { n: count, sum: engine.roundMoney(sum) };
  }

  function hasCharge(acct, kind) {
    return (acct && acct.charges || []).some(function (charge) { return charge && charge.kind === kind; });
  }

  function chargeFlags(acct) {
    var monthly = acct && acct.billing === "monthly";
    var reset = !monthly && acct && acct.resetFee != null && isFinite(Number(acct.resetFee)) && Number(acct.resetFee) > 0;
    var activate = !!(acct && acct.status === "Passed" && Number(acct.activationFee) > 0 && !hasCharge(acct, "activation"));
    return { month: !!monthly, reset: !!reset, activation: activate, months: monthStats(acct) };
  }

  function chargeStamp(acct) {
    if (S.bars && S.bars[S.cursor] && S.bars[S.cursor].t != null) return S.bars[S.cursor].t;
    if (acct && acct.startedAt != null) return acct.startedAt;
    if (S.sessionStart != null) return S.sessionStart;
    return null;
  }

  function rememberChargeAmount(acct, kind, raw) {
    if (!acct || raw === "" || raw == null) return 0;
    var n = Number(raw);
    if (!isFinite(n) || n < 0) return 0;
    n = engine.roundMoney(n);
    if (!(n > 0)) return 0;
    if (kind === "month") acct.monthPrice = n;
    else if (kind === "reset") acct.resetFee = n;
    else if (kind === "activation") acct.activationFee = n;
    return n;
  }

  function defaultChargeAmount(acct, kind) {
    if (!acct) return 0;
    if (kind === "month") return Number(acct.monthPrice != null ? acct.monthPrice : acct.cost) || 0;
    if (kind === "reset") return Number(acct.resetFee) || 0;
    return Number(acct.activationFee) || 0;
  }

  function pushCharge(acct, kind, raw) {
    if (!acct || !kind) return;
    if (kind === "month" && acct.billing !== "monthly") return;
    if (kind === "reset" && acct.billing === "monthly") return;
    if (kind === "activation" && (acct.status !== "Passed" || hasCharge(acct, "activation"))) return;
    var amount = rememberChargeAmount(acct, kind, raw);
    if (!(amount > 0)) return;
    if (!Array.isArray(acct.charges)) acct.charges = [];
    acct.charges.push({ kind: kind, amount: amount, at: chargeStamp(acct) });
    renderAccountSwitcher();
    renderPropCharges();
    scheduleSave();
  }

  function setChargeButton(id, verb, amount) {
    var btn = $(id);
    if (btn) btn.textContent = verb + " (+" + chargeLabel(amount) + ")";
  }

  function renderPropCharges() {
    var box = $("prop-charges");
    if (!box) return;
    var acct = accountByN(S.selectedAccount);
    if (!acct || !acct.firm || acct.firm === "none") { box.hidden = true; return; }
    var flags = chargeFlags(acct);
    box.hidden = !(flags.month || flags.reset || flags.activation);
    var months = $("prop-months");
    if (months) {
      months.hidden = !flags.month;
      months.textContent = "Months paid: " + flags.months.n + " · " + chargeLabel(flags.months.sum);
    }
    var monthRow = $("prop-month-row");
    var resetRow = $("prop-reset-row");
    var actRow = $("prop-activate-row");
    if (monthRow) monthRow.hidden = !flags.month;
    if (resetRow) resetRow.hidden = !flags.reset;
    if (actRow) actRow.hidden = !flags.activation;
    if (flags.month) {
      setField("prop-month-amt", acct.monthPrice != null ? acct.monthPrice : (acct.cost || 0));
      setChargeButton("prop-add-month", "Add month", acct.monthPrice != null ? acct.monthPrice : acct.cost);
    }
    if (flags.reset) {
      setField("prop-reset-amt", acct.resetFee || 0);
      setChargeButton("prop-reset", "Reset", acct.resetFee);
    }
    if (flags.activation) {
      setField("prop-activate-amt", acct.activationFee || 0);
      setChargeButton("prop-activate", "Activate", acct.activationFee);
    }
  }

  function plChip(kind, value) {
    var n = Number(value) || 0;
    var cls = n > 0 ? "good" : n < 0 ? "bad" : "";
    var text = engine.money(n);
    if (n > 0) text = "+" + text;
    return "<span class=\"bt-pl " + cls + "\"><b>" + kind + "</b> " + esc(text) + "</span>";
  }

  function placeAccountPanel() {
    var panel = $("acct-panel");
    var btn = $("acct-toggle");
    if (!panel || !btn) return;
    if (panel.hidden || !workspaceDesktop()) {
      panel.classList.remove("is-fixed");
      panel.style.top = "";
      panel.style.left = "";
      panel.style.maxHeight = "";
      return;
    }
    var rect = btn.getBoundingClientRect();
    panel.classList.add("is-fixed");
    var top = Math.round(rect.bottom + 4);
    panel.style.top = top + "px";
    panel.style.left = Math.max(8, Math.round(rect.left)) + "px";
    var limit = window.innerHeight - 12;
    var dock = $("bt-dock");
    if (dock) {
      var dockTop = dock.getBoundingClientRect().top;
      if (dockTop > top + 120) limit = dockTop - 8;
    }
    panel.style.maxHeight = Math.max(160, Math.round(limit - top)) + "px";
  }

  function closeAccountPanel() {
    var panel = $("acct-panel");
    var btn = $("acct-toggle");
    if (panel) panel.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
    placeAccountPanel();
    syncMobileSheetChrome();
  }

  function toggleAccountPanel() {
    var panel = $("acct-panel");
    var btn = $("acct-toggle");
    if (!panel || !btn) return;
    var open = panel.hidden;
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) renderAccountList();
    placeAccountPanel();
    syncMobileSheetChrome();
  }

  function accountListCategory(acct) {
    if (acct && acct.status === "Blown") return "blown";
    return acct && acct.stage === "funded" ? "funded" : "eval";
  }

  function renderAccountList() {
    var host = $("acct-list");
    var mobileList = $("bt-m-acct-list");
    if (!host && !mobileList) return;
    var categories = { eval: [], funded: [], blown: [] };
    (S.accounts || []).forEach(function (acct) {
      categories[accountListCategory(acct)].push(acct);
    });
    var stage = S.accountStageFilter || accountListCategory(accountByN(S.selectedAccount));
    var labels = { eval: "Evals", funded: "Funded", blown: "Blown" };
    document.querySelectorAll("[data-account-stage]").forEach(function (btn) {
      var category = btn.getAttribute("data-account-stage");
      btn.textContent = labels[category] + " (" + categories[category].length + ")";
      btn.setAttribute("aria-pressed", String(category === stage));
    });
    var list = categories[stage].sort(function (a, b) { return a.n - b.n; });
    if (!list.length) {
      var emptyMessages = {
        eval: "No eval accounts yet.",
        funded: "No funded accounts yet.",
        blown: "No blown accounts yet."
      };
      var empty = "<p class=\"note\">" + emptyMessages[stage] + "</p>";
      if (host) host.innerHTML = empty;
      if (mobileList) mobileList.innerHTML = empty;
      return;
    }
    var cards = list.map(function (acct) {
      var passed = passedEvaluation(acct);
      var on = acct.n === S.selectedAccount;
      var funded = acct.stage === "funded" && acct.status !== "Blown";
      var pill = acct.status === "Passed" || funded ? "ok" : acct.status === "Blown" ? "bad" : "warn";
      var pillText = funded ? "Funded (Practice)" : acct.status;
      var bal = evalAccount(acct).balance;
      var payBtn = payoutButtonState(acct);
      var payout = "";
      if (acct.stage === "funded" && payBtn.show) {
        payout = "<div class=\"bt-fund-row\">" +
          "<button type=\"button\" class=\"btn bt-pay-btn\" data-request-payout=\"" + acct.n + "\"" + (payBtn.enabled ? "" : " disabled") +
          (payBtn.note ? " title=\"" + esc(payBtn.note) + "\"" : "") + ">Request Payout</button>" +
          (payBtn.note ? "<span class=\"bt-pay-note\">" + esc(payBtn.note) + "</span>" : "") +
          "</div>";
      }
      var fund = "";
      if (passed && canFund(acct)) {
        fund = "<div class=\"bt-fund-row\">" +
          "<button type=\"button\" class=\"btn primary bt-fund-btn\" data-activate-funded=\"" + acct.n + "\">Activate Funded</button></div>";
      }
      var pick = passed ? "" : " data-acct-pick=\"" + acct.n + "\" tabindex=\"0\" role=\"button\"";
      return "<article class=\"bt-acct-card" + (on ? " is-on" : "") + "\"" + pick + (on ? " aria-current=\"true\"" : "") + ">" +
        "<div class=\"bt-acct-card-top\"><strong>" + esc(accountTitle(acct)) + "</strong>" +
        "<button type=\"button\" class=\"bt-acct-delete\" data-acct-delete=\"" + acct.n + "\" aria-label=\"Delete " + esc(acct.nickname || ("Eval " + acct.n)) + "\" title=\"Delete account\">🗑</button>" +
        "<span class=\"bt-pill " + pill + "\">" + esc(pillText) + "</span></div>" +
        "<div class=\"bt-acct-nick\"><span data-nick-label=\"" + acct.n + "\">" + esc(acct.nickname || ("Eval " + acct.n)) + "</span>" +
        "<button type=\"button\" class=\"bt-nick-btn\" data-nick=\"" + acct.n + "\" aria-label=\"Rename " + esc(acct.nickname || "account") + "\">" + PENCIL + "</button></div>" +
        "<p class=\"bt-acct-meta\">ACCT " + esc(acct.id) + "</p>" +
        "<p class=\"bt-acct-meta\">BAL " + esc(engine.money(bal)) + "</p>" +
        fund +
        payout + "</article>";
    }).join("");
    if (host) host.innerHTML = cards;
    if (mobileList) mobileList.innerHTML = cards;
  }

  function renderBlownBanner() {
    var banner = $("blown-banner");
    if (!banner) return;
    var acct = accountByN(S.selectedAccount);
    var blown = !!(acct && acct.status === "Blown");
    banner.hidden = !blown;
    if (!blown || !$("blown-text")) return;
    var when = acct.endedAt ? zoneStamp(acct.endedAt) : "this bar";
    $("blown-text").textContent = accountButtonLabel(acct) + " is blown as of " + when + ". Order entry is locked.";
  }

  function renderAccountSwitcher() {
    var acct = accountByN(S.selectedAccount);
    var label = $("acct-label");
    var chips = $("acct-chips");
    var now = $("acct-now");
    if (label) label.textContent = document.body.classList.contains("bt-mobile-replay") ? mobileAccountLabel(acct) : accountButtonLabel(acct);
    if (chips) chips.innerHTML = acct ? plChip("RP&L", realizedPnl(acct.n)) + plChip("UP&L", dayPnlFor(acct.n)) : "";
    if (now) {
      now.hidden = !acct;
      now.textContent = acct ? ("Eval #" + acct.n + " · Spent so far " + engine.money(engine.spendBreakdown(S.accounts).total)) : "";
    }
    var count = $("acct-count");
    if (count) count.textContent = "Accounts (" + (S.accounts || []).length + ")";
    paintSpend(S.accounts);
    var panel = $("acct-panel");
    var sheet = $("bt-m-account-sheet");
    var sheetOpen = !!(sheet && !sheet.hidden);
    if ((panel && !panel.hidden) || sheetOpen) {
      var active = document.activeElement;
      var editing = active && ((panel && panel.contains(active)) || (sheet && sheet.contains(active))) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName || "");
      if (!editing) renderAccountList();
    }
    if (sheetOpen) paintMobileAccountExtras();
    renderPropCharges();
    renderBlownBanner();
    renderDeskMetrics();
  }

  function signedMoney(value) {
    var n = Number(value) || 0;
    var text = engine.money(n);
    if (n > 0) text = "+" + text;
    return { text: text, n: n };
  }

  function paintMetric(id, value, signed) {
    var el = $(id);
    if (!el) return;
    var row = signed ? signedMoney(value) : { text: value, n: 0 };
    el.textContent = row.text;
    var pill = el.parentNode;
    if (!pill) return;
    pill.classList.toggle("is-good", signed && row.n > 0);
    pill.classList.toggle("is-bad", signed && row.n < 0);
  }

  function renderDeskMetrics() {
    if (!$("metric-bal-val")) return;
    var acct = accountByN(S.selectedAccount);
    var balance;
    if (acct && acct.firm !== "none") {
      balance = engine.money(evalAccount(acct).balance);
    } else {
      var net = 0;
      var trades = (S.engine && S.engine.trades) || [];
      for (var i = 0; i < trades.length; i++) net += Number(trades[i].pnl) || 0;
      balance = engine.money((Number(S.startBalance) || 0) + net);
    }
    paintMetric("metric-bal-val", balance, false);
    var showMll = (acct && acct.firm && acct.firm !== "none") || (S.prop && S.prop.enabled);
    var view = showMll ? currentPropView() : null;
    var mll = $("metric-mll-val");
    if (mll) {
      var dist = view && view.distance != null ? view.distance : null;
      mll.textContent = dist == null ? "—" : engine.money(dist);
      mll.parentNode.classList.toggle("is-bad", dist != null && dist <= 0);
      mll.parentNode.classList.toggle("is-good", false);
    }
    var rpl = 0;
    var upl = dayPnlFor(acct ? acct.n : 0);
    if (acct) {
      rpl = realizedPnl(acct.n);
    } else {
      var book = (S.engine && S.engine.trades) || [];
      for (var j = 0; j < book.length; j++) rpl += Number(book[j].pnl) || 0;
      rpl = engine.roundMoney(rpl);
    }
    paintMetric("metric-rpl-val", rpl, true);
    paintMetric("metric-upl-val", upl, true);
    var cons = $("metric-consistency");
    var consVal = $("metric-consistency-val");
    if (cons && consVal) {
      var text = view && view.consistencyText ? view.consistencyText : "";
      cons.hidden = !text;
      consVal.textContent = text ? text.split(" · ")[0] : "—";
      cons.classList.toggle("is-good", !!(view && view.consistencyState === "ok"));
      cons.classList.toggle("is-bad", !!(view && view.consistencyState === "over"));
    }
  }

  function editNickname(n, button) {
    var acct = accountByN(n);
    var row = button && button.parentNode;
    if (!acct || !row) return;
    var input = document.createElement("input");
    input.setAttribute("data-nick-input", String(n));
    input.maxLength = 40;
    input.value = acct.nickname || "";
    input.setAttribute("aria-label", "Account nickname");
    var label = row.querySelector("[data-nick-label]");
    if (label) row.insertBefore(input, label);
    if (label && label.parentNode) label.parentNode.removeChild(label);
    button.hidden = true;
    input.focus();
    if (input.select) input.select();
    var done = false;
    function commit() {
      if (done) return;
      done = true;
      acct.nickname = input.value.trim().slice(0, 40) || ("Eval " + acct.n);
      renderAccountSwitcher();
      scheduleSave();
    }
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        input.value = acct.nickname || "";
        input.blur();
      }
    });
    input.addEventListener("blur", commit);
  }

  function toggleEvalName(prefix) {
    var firm = $(prefix + "-firm");
    var wrap = $(prefix + "-firm-name-wrap");
    if (wrap && firm) wrap.hidden = firm.value !== "other";
  }

  function readEvalFields(prefix) {
    var firm = $(prefix + "-firm").value;
    var firmName = $(prefix + "-firm-name") ? $(prefix + "-firm-name").value.trim() : "";
    var nickname = $(prefix + "-nick") ? $(prefix + "-nick").value.trim() : "";
    var picked = selectedSize(prefix);
    var plan = picked ? picked.plan : selectedPlan(prefix);
    var sizeRaw = $(prefix + "-size") ? $(prefix + "-size").value.trim() : "";
    if ((!sizeRaw || Number(sizeRaw) <= 0) && picked) sizeRaw = String(picked.size.accountSize || "");
    var costRaw = rawMoney(prefix + "-cost");
    var actRaw = rawMoney(prefix + "-activation");
    var ddRaw = rawMoney(prefix + "-dd");
    var targetRaw = rawMoney(prefix + "-target");
    var dllRaw = rawMoney(prefix + "-dll");
    var size = Number(sizeRaw);
    var cost = Number(costRaw);
    var activation = actRaw === "" ? 0 : Number(actRaw);
    var maxDD = Number(ddRaw);
    var target = targetRaw === "" ? 0 : Number(targetRaw);
    var daily = dllRaw === "" ? 0 : Number(dllRaw);
    var instant = !!(plan && plan.type === "instant_funded");
    var parsed = picked ? engine.parseEvalConsistency(picked.size.consistency) : { consistency: null, consistencyOf: "profit" };
    var errors = [];
    if (!firm || firm === "none") errors.push("Choose a prop firm.");
    if (firm === "other" && !firmName) errors.push("Firm name is required.");
    if (!sizeRaw || !isFinite(size) || size <= 0) errors.push("Account size is required.");
    if (costRaw === "" || !isFinite(cost) || cost < 0) errors.push("Eval cost is required.");
    if (actRaw !== "" && (!isFinite(activation) || activation < 0)) errors.push("Activation fee must be a number.");
    if (ddRaw === "" || !isFinite(maxDD) || maxDD < 0) errors.push("Max drawdown is required.");
    if (targetRaw !== "" && (!isFinite(target) || target < 0)) errors.push("Profit target must be a number.");
    else if (!instant && (targetRaw === "" || !isFinite(target) || target <= 0)) errors.push("Profit target is required.");
    if (dllRaw !== "" && (!isFinite(daily) || daily < 0)) errors.push("Daily loss limit must be a number.");
    var listPrice = picked && picked.size.price != null && isFinite(Number(picked.size.price)) ? Number(picked.size.price) : null;
    var resetFee = picked && picked.size.resetFee != null && isFinite(Number(picked.size.resetFee)) ? Number(picked.size.resetFee) : null;
    return {
      errors: errors,
      firm: firm,
      firmName: firmName,
      nickname: nickname,
      accountSize: size,
      cost: cost,
      maxDD: maxDD,
      ddType: $(prefix + "-dd-type").value || "eod",
      target: target > 0 ? target : 0,
      dailyLimit: daily > 0 ? daily : 0,
      activationFee: actRaw === "" ? 0 : activation,
      billing: plan && plan.billing === "monthly" ? "monthly" : (plan ? "one_time" : ""),
      listPrice: listPrice,
      resetFee: resetFee,
      planId: plan ? plan.id : "",
      sizeIndex: picked ? picked.index : null,
      sourceUrl: picked && picked.size.source ? picked.size.source : "",
      minDays: picked ? picked.size.minDays : null,
      consistency: parsed.consistency,
      consistencyOf: parsed.consistencyOf
    };
  }

  function readCreateEval() {
    var firm = $("create-firm") ? $("create-firm").value : "none";
    if (!firm || firm === "none") return { errors: [], firm: "none" };
    return readEvalFields("create");
  }

  function syncBalanceFromSize(keepBalance) {
    layoutEval("create");
    if (keepBalance) return;
    var firm = $("create-firm") ? $("create-firm").value : "none";
    if (!firm || firm === "none") return;
    var size = Number($("create-size") && $("create-size").value);
    if (size > 0 && $("create-balance")) {
      $("create-balance").value = String(size);
      markBalanceButtons();
    }
  }

  function symbolFromFilename(name) {
    var base = String(name || "").replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
    var parts = base.split(/[^A-Za-z0-9]+/);
    var skip = { csv: 1, txt: 1, data: 1, ohlc: 1, ohlcv: 1, export: 1, minute: 1, min: 1, bars: 1 };
    for (var i = 0; i < parts.length; i++) {
      var tok = parts[i];
      if (tok.length >= 2 && tok.length <= 16 && /[A-Za-z]/.test(tok) && !skip[tok.toLowerCase()]) return tok.toUpperCase();
    }
    return "";
  }

  function formatBytes(n) {
    var v = Number(n) || 0;
    if (v < 1024) return v + " B";
    if (v < 1048576) return (v / 1024).toFixed(v < 10240 ? 1 : 0) + " KB";
    return (v / 1048576).toFixed(v < 10485760 ? 1 : 0) + " MB";
  }

  function quotaText(result) {
    var used = result && result.used ? result.used : 0;
    var next = result && result.next ? result.next : 0;
    return "Saved datasets are over the 100 MB limit (" + formatBytes(used) + " used, this file is " + formatBytes(next) + " compressed). Delete an older dataset to free space.";
  }

  function setCreateQuota(text) {
    var el = $("create-quota");
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || "";
  }

  function textToBytes(text) {
    var value = String(text || "");
    if (typeof TextEncoder === "function") return new TextEncoder().encode(value);
    var out = new Uint8Array(value.length);
    for (var i = 0; i < value.length; i++) out[i] = value.charCodeAt(i) & 255;
    return out;
  }

  function bytesToText(bytes) {
    if (!bytes || !bytes.length) return "";
    if (typeof TextDecoder === "function") return new TextDecoder("utf-8").decode(bytes);
    var out = "";
    var size = 0x8000;
    for (var i = 0; i < bytes.length; i += size) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(bytes.length, i + size)));
    }
    return out;
  }

  function readFileBytes(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(new Uint8Array(reader.result)); };
      reader.onerror = function () { reject(reader.error || new Error("read")); };
      reader.readAsArrayBuffer(file);
    });
  }

  function showDatasetLoading(text) {
    var el = $("dataset-loading");
    if (el) el.hidden = false;
    var label = $("dataset-loading-text");
    if (label) label.textContent = text || "Loading saved data…";
    setStatus(text || "Loading saved data…");
  }

  function hideDatasetLoading() {
    var el = $("dataset-loading");
    if (el) el.hidden = true;
  }

  function openDataset(id, label, hint) {
    var range = hint || null;
    var pad = windowPad();
    if (range && range.target != null && store.ensureDatasetSlice) {
      var instant = Number(range.target);
      var cached = store.rangeIsCached && store.rangeIsCached(id, instant, instant);
      if (!cached) showDatasetLoading("Loading " + (label || "saved data") + "…");
      return store.ensureDatasetSlice(id, instant, range.barsBefore || pad.before, range.barsAfter || pad.after).then(function (dataset) {
        hideDatasetLoading();
        if (dataset) dataset.partial = dataset.barCount > (dataset.bars ? dataset.bars.length : 0);
        return dataset;
      }, function (err) {
        hideDatasetLoading();
        throw err;
      });
    }
    if (range && range.tail && store.ensureDatasetCursor && store.readDatasetMeta) {
      return store.readDatasetMeta(id).then(function (meta) {
        var count = meta && (meta.barCount || meta.count) || 0;
        if (count < 2) return openDataset(id, label);
        var cachedTail = store.rangeIsCached && meta && meta.end != null && store.rangeIsCached(id, Number(meta.end), Number(meta.end));
        if (!cachedTail) showDatasetLoading("Loading " + (label || "saved data") + "…");
        return store.ensureDatasetCursor(id, Math.max(0, count - 1), pad.before, 50).then(function (dataset) {
          hideDatasetLoading();
          return dataset;
        }, function (err) {
          hideDatasetLoading();
          throw err;
        });
      });
    }
    var load = store.ensureDataset ? store.ensureDataset.bind(store) : store.getDataset;
    return store.getDataset(id).catch(function () { return null; }).then(function (local) {
      if (local && local.bars && local.bars.length) return local;
      var meta = store.findDatasetMeta ? store.findDatasetMeta(id) : null;
      if (!meta || !meta.storagePath) return local || null;
      showDatasetLoading("Loading " + (label || meta.filename || meta.symbol || "saved data") + "…");
      return load(id).then(function (dataset) {
        hideDatasetLoading();
        return dataset;
      }, function (err) {
        hideDatasetLoading();
        throw err;
      });
    });
  }

  function sessionWindow(session, atStart) {
    if (!session || !session.datasetId) return Promise.resolve(null);
    var pad = windowPad();
    var id = session.datasetId;
    if (atStart && session.start != null && isFinite(Number(session.start)) && store.ensureDatasetSlice) {
      return store.ensureDatasetSlice(id, Number(session.start), pad.before, pad.after).then(function (dataset) {
        if (dataset) dataset.alignCursor = true;
        return dataset;
      });
    }
    var cursor = Number(session.cursor) || 0;
    if (cursor > 0 && store.ensureDatasetCursor) return store.ensureDatasetCursor(id, cursor, pad.before, pad.after);
    var ts = session.rangeStart != null && isFinite(Number(session.rangeStart)) ? Number(session.rangeStart) : Number(session.start);
    if (isFinite(ts) && store.ensureDatasetSlice) {
      return store.ensureDatasetSlice(id, ts, pad.before, pad.after).then(function (dataset) {
        if (dataset) dataset.alignCursor = true;
        return dataset;
      });
    }
    return openDataset(id);
  }

  function datasetRangeLabel(meta) {
    if (!meta || meta.start == null || meta.end == null || !time || !time.formatEt) return "";
    if (!isFinite(Number(meta.start)) || !isFinite(Number(meta.end))) return "";
    return zoneWhen(meta.start) + " – " + zoneWhen(meta.end);
  }

  function otherDeviceMessage() {
    return store.DATASET_OTHER_DEVICE || "This file is only saved on the device where it was downloaded. Open Backtest there while signed in to sync it to the cloud.";
  }

  function showHomeNotice(text) {
    var el = $("home-notice");
    if (!el) return;
    var message = text || "";
    el.textContent = message;
    el.hidden = !message;
  }

  function isDemoDatasetSession(session) {
    if (!session) return false;
    if (session.datasetId === "demo-btcusdt") return true;
    var summary = session.summary || {};
    return summary.datasetName === "Demo data: BTC";
  }

  function datasetStoragePathFor(id) {
    var meta = id && store.findDatasetMeta ? store.findDatasetMeta(id) : null;
    var path = meta && String(meta.storagePath || "").trim();
    return path || "";
  }

  function missingBarsMessage(session) {
    if (!session || !session.datasetId || isDemoDatasetSession(session)) return "";
    if (!datasetStoragePathFor(session.datasetId)) return otherDeviceMessage();
    return "Could not load this dataset from the cloud. The saved bars are not on this device.";
  }

  function keepHomeForMissingBars(session) {
    var message = missingBarsMessage(session);
    if (!message) return false;
    showView("home");
    showHomeNotice(message);
    return true;
  }

  function datasetPlace(row) {
    var id = "local";
    if (store.datasetAvailability) id = store.datasetAvailability(row);
    else if (!row || (!row.onDevice && !String(row.storagePath || "").trim())) id = "other";
    else if (String(row.storagePath || "").trim()) id = "cloud";
    var label = store.datasetAvailabilityLabel ? store.datasetAvailabilityLabel(row) : (
      id === "other" ? "On another device" : id === "cloud" ? "Cloud synced" : "Available"
    );
    return { id: id, label: label };
  }

  function datasetPlaceHtml(place) {
    if (!place || !place.label) return "";
    var id = place.id === "cloud" || place.id === "other" ? place.id : "local";
    return "<span class=\"bt-library-place is-" + id + "\">" + esc(place.label) + "</span>";
  }

  function datasetCsvParts(bars) {
    var parts = ["timestamp,open,high,low,close,volume\n"];
    var lines = [];
    bars.forEach(function (bar) {
      lines.push([new Date(bar.t).toISOString(), bar.o, bar.h, bar.l, bar.c, bar.v].join(","));
      if (lines.length === 4096) {
        parts.push(lines.join("\n") + "\n");
        lines.length = 0;
      }
    });
    if (lines.length) parts.push(lines.join("\n") + "\n");
    return parts;
  }

  function downloadSavedDataset(button) {
    var id = button.getAttribute("data-download-dataset");
    if (!id || button.disabled) return;
    var row = (S.libraryRows || []).find(function (item) { return String(item.id) === id; });
    button.disabled = true;
    button.textContent = "Preparing…";
    setCreateQuota("");
    return Promise.resolve().then(function () {
      return store.ensureDataset ? store.ensureDataset(id) : store.getDataset(id);
    }).then(function (dataset) {
      var bars = dataset && dataset.bars;
      var expected = Number(dataset && dataset.barCount) || Number(row && row.barCount) || 0;
      if (!bars || !bars.length || (expected && bars.length < expected)) {
        throw new Error("Saved dataset is incomplete or unavailable.");
      }
      var base = String(dataset.name || dataset.symbol || "dataset").replace(/\.csv(?:\.gz)?$/i, "")
        .replace(/[<>:"/\\|?*]/g, "_").trim();
      var url = URL.createObjectURL(new Blob(datasetCsvParts(bars), { type: "text/csv;charset=utf-8" }));
      var link = document.createElement("a");
      link.href = url;
      link.download = (base || "dataset") + ".csv";
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
      }
    }).catch(function () {
      setCreateQuota("Could not download this dataset. Try again while signed in or open it on the device that has the saved copy.");
    }).then(function () {
      button.disabled = false;
      button.textContent = "Download dataset";
    });
  }

  function renderDatasetLibrary() {
    var host = $("create-library");
    var list = $("create-library-list");
    if (!host || !list || !store.libraryDatasets) return Promise.resolve();
    var prep = store.pruneRedundantDatasets ? store.pruneRedundantDatasets() : Promise.resolve(null);
    return prep.catch(function () { return null; }).then(function (plan) {
      noteDatasetRemap(plan);
      return store.libraryDatasets();
    }).then(function (rows) {
      var items = rows || [];
      S.libraryRows = items;
      var empty = $("create-library-empty");
      if (!items.length) {
        host.hidden = true;
        list.innerHTML = "";
        if (empty) empty.hidden = false;
        return;
      }
      host.hidden = false;
      if (empty) empty.hidden = true;
      list.innerHTML = items.map(function (row) {
        var size = row.compressedBytes ? formatBytes(row.compressedBytes) : "";
        var range = datasetRangeLabel(row);
        var place = datasetPlace(row);
        var bits = [];
        if (range) bits.push(range);
        if (size) bits.push(size);
        else if (row.barCount) bits.push(Number(row.barCount).toLocaleString() + " bars");
        var meta = bits.join(" · ");
        return "<li class=\"bt-library-item\">" +
          "<button type=\"button\" class=\"bt-library-pick\" data-pick-dataset=\"" + esc(row.id) + "\" data-availability=\"" + esc(place.id) + "\">" +
          "<span class=\"bt-library-symbol\">" + esc(row.symbol || "CSV") + "</span>" +
          "<span class=\"bt-library-name\">" + esc(row.filename || "Upload") + "</span>" +
          "<span class=\"bt-library-meta\">" + datasetPlaceHtml(place) + (meta ? " · " + esc(meta) : "") + "</span>" +
          "</button>" +
          "<div class=\"bt-library-actions\">" +
          (place.id === "other" ? "" : "<button type=\"button\" class=\"bt-textbtn bt-library-download\" data-download-dataset=\"" + esc(row.id) + "\" aria-label=\"Download " + esc(row.filename || row.symbol || "dataset") + " as CSV\">Download dataset</button>") +
          "<button type=\"button\" class=\"bt-textbtn bt-library-delete\" data-delete-dataset=\"" + esc(row.id) + "\" aria-label=\"Delete " + esc(row.filename || row.symbol || "dataset") + "\">Delete</button>" +
          "</div></li>";
      }).join("");
    }).catch(function () { host.hidden = true; });
  }

  function notePublish(result, base) {
    if (!result) return base;
    if (result.quota) return quotaText(result);
    if (result.reused) return (base ? base + " " : "") + "Using the saved copy of this file.";
    if (result.uploaded) return (base ? base + " " : "") + "Saved privately to your account.";
    return base;
  }

  function publishParsed(dataset, fileBytes, mapping) {
    if (store.publishLocal) return store.publishLocal(dataset, fileBytes, { mapping: mapping || null });
    if (!store.publishDataset) {
      return store.putDataset(dataset).then(function () {
        return { ok: true, local: true, dataset: dataset };
      });
    }
    return store.publishDataset(dataset, fileBytes, { mapping: mapping || null });
  }

  function watchDatasetSync(saved) {
    if (!saved || !saved.sync || !saved.sync.then) return;
    saved.sync.then(function (final) {
      if (final && final.quota) setCreateQuota(quotaText(final));
      renderDatasetLibrary();
    }).catch(function () {});
  }

  function syncRestartButton() {
    var btn = $("replay-restart");
    if (!btn) return;
    btn.disabled = !S.bars.length || !S.sessionId;
  }

  function initialCursor() {
    if (!S.bars.length) return 0;
    if (S.sessionStart != null && isFinite(Number(S.sessionStart))) {
      var idx = engine.indexAtOrAfter(S.bars, Number(S.sessionStart));
      if (idx < 0) idx = 0;
      var limit = endLimitIndex();
      if (idx > limit) idx = limit;
      return idx;
    }
    return openingCursor(S.bars);
  }

  function restartReplay() {
    if (!S.meta || !S.bars.length || !S.sessionId) return;
    pause();
    var pointValue = S.settings ? S.settings.pointValue : 1;
    var commission = S.settings ? S.settings.commission : 0;
    S.accounts = [];
    resetEngine();
    if (S.engine) {
      S.engine.pointValue = pointValue;
      S.engine.commission = commission;
    }
    installFreshEval();
    if (S.engine) {
      S.engine.pointValue = pointValue;
      S.engine.commission = commission;
      S.engine.trades = [];
      S.engine.position = null;
      S.engine.pending = null;
    }
    S.status = "active";
    S.progress = 0;
    S.cursor = 0;
    S.rangeStart = S.bars[0].t;
    writeStart(S.bars[0].t);
    S.painted = [];
    paint(true);
    renderLive();
    saveSession();
    setStatus("Started over. Eval 1 is $50,000, flat, with no trades. Replay is on the first bar.");
  }

  function askRestart() {
    if (!S.bars.length || !S.sessionId) {
      setStatus("Load a data file before starting over.");
      return;
    }
    var dialog = $("restart-dialog");
    if (dialog && dialog.showModal) {
      dialog.showModal();
      return;
    }
    if (window.confirm("Start over? This clears every eval and funded account, then starts a fresh Eval 1 at $50,000 with a flat position, no trades, and the replay on the first bar. The same data file stays loaded.")) {
      restartReplay();
    }
  }

  function setCreateSummary(text, bad) {
    var el = $("create-data-summary");
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || "";
    el.classList.toggle("is-bad", !!bad);
  }

  function renderCreateSummary(data) {
    if (!data) {
      setCreateSummary("", false);
      return;
    }
    var bits = [];
    if (data.barCount) bits.push(Number(data.barCount).toLocaleString() + " bars");
    if (data.start != null && data.end != null && time && time.formatEt) {
      bits.push(zoneWhen(data.start) + " through " + zoneStamp(data.end));
    }
    if (data.label) bits.push(data.label);
    setCreateSummary((data.symbol || "CSV") + (bits.length ? " · " + bits.join(" · ") : ""), false);
  }

  function clearCreateImport() {
    S.createData = null;
    S.createText = "";
    S.createFileName = "";
    S.createBusy = false;
    var pick = $("create-symbol-pick");
    if (pick) pick.hidden = true;
    var map = $("create-map");
    if (map) { map.hidden = true; map.innerHTML = ""; }
    var file = $("create-file");
    if (file) file.value = "";
    setCreateSummary("", false);
    setCreateQuota("");
  }

  function applyPickedDataset(picked, label) {
    var data = picked && picked.dataset ? picked.dataset : null;
    if (!picked || !picked.ready || !data) {
      S.createBusy = false;
      S.createData = { ready: false, error: "That dataset isn't on this device yet." };
      setCreateSummary("That dataset isn't on this device yet.", true);
      return;
    }
    var pick = $("create-symbol-pick");
    if (pick) pick.hidden = true;
    var map = $("create-map");
    if (map) { map.hidden = true; map.innerHTML = ""; }
    S.createData = {
      ready: true,
      symbol: picked.symbol || data.symbol || "CSV",
      start: picked.start,
      end: picked.end,
      dataset: data,
      barCount: picked.barCount,
      label: label || "Saved dataset"
    };
    S.createBusy = false;
    renderCreateSummary(S.createData);
  }

  function applyCreateDataset(dataset, label, keepPick) {
    var bars = dataset && dataset.bars ? dataset.bars : [];
    var pick = $("create-symbol-pick");
    if (!keepPick && pick) pick.hidden = true;
    var map = $("create-map");
    if (map) { map.hidden = true; map.innerHTML = ""; }
    if (bars.length < 2) {
      S.createData = { ready: false, error: "Need at least two bars." };
      S.createBusy = false;
      setCreateSummary("Need at least two bars.", true);
      return;
    }
    var symbol = String(dataset.symbol || symbolFromFilename(dataset.name) || "CSV").slice(0, 32);
    dataset.symbol = symbol;
    S.createData = {
      ready: true,
      symbol: symbol,
      start: bars[0].t,
      end: bars[bars.length - 1].t,
      dataset: dataset,
      barCount: bars.length,
      label: label || ""
    };
    S.createBusy = false;
    renderCreateSummary(S.createData);
  }

  function showCreateSymbols(result) {
    var wrap = $("create-symbol-pick");
    var sel = $("create-contract");
    if (!wrap || !sel) return;
    sel.innerHTML = (result.symbols || []).filter(function (item) { return item.symbol; }).map(function (item) {
      return "<option value=\"" + esc(item.symbol) + "\">" + esc(item.symbol) + " (" + item.count.toLocaleString() + " bars)</option>";
    }).join("");
    wrap.hidden = false;
  }

  function showCreateMapping(result) {
    var row = $("create-map");
    if (!row) return;
    var fields = ["time", "open", "high", "low", "close", "volume", "symbol"];
    var html = "<p class=\"note\">Map the columns in this file.</p><div class=\"bt-map-grid\">";
    fields.forEach(function (field) {
      html += "<label>" + field + "<select data-create-map=\"" + field + "\"><option value=\"\">Skip</option>";
      (result.headers || []).forEach(function (header, index) {
        html += "<option value=\"" + index + "\">" + esc(header || ("Column " + (index + 1))) + "</option>";
      });
      html += "</select></label>";
    });
    html += "</div><button type=\"button\" class=\"btn primary\" id=\"create-apply-map\">Use these columns</button>";
    row.innerHTML = html;
    row.hidden = false;
    var apply = $("create-apply-map");
    if (apply) apply.addEventListener("click", function () {
      var mapping = {};
      row.querySelectorAll("[data-create-map]").forEach(function (sel) {
        if (sel.value !== "") mapping[sel.getAttribute("data-create-map")] = Number(sel.value);
      });
      parseCreateText(S.createText, { mapping: mapping, delimiter: result.delimiter });
    });
  }

  function ingestCreateResult(result, fileName, options) {
    var opt = options || {};
    if (!result) {
      S.createData = { ready: false, error: "Could not read that file." };
      S.createBusy = false;
      setCreateSummary("Could not read that file.", true);
      return;
    }
    if (result.needsMapping) {
      var pick = $("create-symbol-pick");
      if (pick) pick.hidden = true;
      showCreateMapping(result);
      S.createData = { ready: false, error: "Map the columns in this file." };
      S.createBusy = false;
      setCreateSummary(result.errors && result.errors[0] ? result.errors[0] : "Map the columns in this file.", true);
      return;
    }
    if (result.needsSymbol) {
      var named = (result.symbols || []).filter(function (item) { return item.symbol; });
      showCreateSymbols(result);
      if (named.length) {
        parseCreateText(S.createText, { symbol: named[0].symbol, keepPick: true });
        return;
      }
      S.createData = { ready: false, error: "Pick a contract from this file." };
      S.createBusy = false;
      setCreateSummary("This file has more than one contract. Pick one.", true);
      return;
    }
    if (!result.ok || !result.bars || result.bars.length < 2) {
      var msg = result.errors && result.errors[0] ? result.errors[0] : "Need at least two bars.";
      S.createData = { ready: false, error: msg };
      S.createBusy = false;
      setCreateSummary(msg, true);
      return;
    }
    var symbol = opt.symbol ? String(opt.symbol) : "";
    if (!symbol) {
      var one = (result.symbols || []).filter(function (item) { return item.symbol; });
      if (one.length === 1) symbol = one[0].symbol;
    }
    if (!symbol) symbol = symbolFromFilename(fileName) || "CSV";
    symbol = symbol.slice(0, 32);
    var token = S.createParseGen;
    var dataset = {
      id: datasetId(fileName || "upload", result, symbol),
      name: fileName || "Upload",
      symbol: symbol,
      source: result.format,
      barMs: result.barMs,
      bars: result.bars,
      demo: false,
      savedAt: new Date().toISOString()
    };
    setCreateSummary("Saving " + (fileName || "the file") + "…", false);
    publishParsed(dataset, S.createBytes, opt.mapping).then(function (saved) {
      if (token !== S.createParseGen || S.view !== "create") return;
      var next = (saved && saved.dataset) || dataset;
      if (saved && saved.reused && (!next.bars || next.bars.length < 2 || next.metaOnly)) {
        var metaRow = Object.assign({ onDevice: true }, saved.meta || {}, {
          id: (next && next.id) || (saved.meta && saved.meta.id) || dataset.id,
          symbol: (next && next.symbol) || dataset.symbol,
          filename: (saved.meta && saved.meta.filename) || (next && next.name) || dataset.name,
          name: (next && next.name) || dataset.name,
          barCount: (saved.meta && (saved.meta.barCount || saved.meta.count)) || (next && next.barCount) || dataset.bars.length,
          start: saved.meta && saved.meta.start != null ? saved.meta.start : dataset.bars[0].t,
          end: saved.meta && saved.meta.end != null ? saved.meta.end : dataset.bars[dataset.bars.length - 1].t,
          barMs: (next && next.barMs) || dataset.barMs,
          storagePath: saved.meta && saved.meta.storagePath ? saved.meta.storagePath : ""
        });
        var picked = store.metaForPick ? store.metaForPick(metaRow) : null;
        if (picked && picked.ready) {
          applyPickedDataset(picked, sourceLabel(result.format));
          if (saved && saved.quota) setCreateQuota(quotaText(saved));
          else setCreateQuota("");
          watchDatasetSync(saved);
          var reusedSummary = $("create-data-summary");
          if (reusedSummary && reusedSummary.textContent) setCreateSummary(reusedSummary.textContent + " · using the saved copy", false);
          renderDatasetLibrary();
          return;
        }
        next = dataset;
      }
      applyCreateDataset(next, sourceLabel(result.format), !!opt.keepPick);
      if (saved && saved.quota) setCreateQuota(quotaText(saved));
      else setCreateQuota("");
      watchDatasetSync(saved);
      if (saved && saved.reused && S.createData && S.createData.ready) {
        var current = $("create-data-summary");
        if (current && current.textContent) setCreateSummary(current.textContent + " · using the saved copy", false);
      }
      renderDatasetLibrary();
    }).catch(function () {
      if (token !== S.createParseGen || S.view !== "create") return;
      applyCreateDataset(dataset, sourceLabel(result.format), !!opt.keepPick);
    });
  }

  function parseCreateText(text, options) {
    S.createText = text || "";
    S.createBusy = true;
    S.createParseGen = (S.createParseGen || 0) + 1;
    var gen = S.createParseGen;
    setCreateSummary("Reading the file…", false);
    parseBars(text, options || {}, function (err, result) {
      if (gen !== S.createParseGen || S.view !== "create") return;
      if (err || !result) {
        S.createData = { ready: false, error: "Could not parse that file." };
        S.createBusy = false;
        setCreateSummary("Could not parse that file.", true);
        return;
      }
      ingestCreateResult(result, S.createFileName, options || {});
    });
  }

  function useCreateSample() {
    S.createBusy = true;
    S.createText = "";
    S.createFileName = "Demo data: BTC";
    S.createParseGen = (S.createParseGen || 0) + 1;
    var gen = S.createParseGen;
    var pick = $("create-symbol-pick");
    if (pick) pick.hidden = true;
    var map = $("create-map");
    if (map) { map.hidden = true; map.innerHTML = ""; }
    setCreateSummary("Loading sample data: BTC…", false);
    var cached = store.getDataset("demo-btcusdt").catch(function () { return null; });
    cached.then(function (row) {
      if (row && row.bars && row.bars.length > 1) return demoDataset(row.bars);
      return fetchDemoBars().then(function (bars) { return demoDataset(bars); });
    }).then(function (dataset) {
      if (gen !== S.createParseGen || S.view !== "create") return;
      applyCreateDataset(dataset, "Sample data");
    }).catch(function () {
      if (gen !== S.createParseGen || S.view !== "create") return;
      S.createData = { ready: false, error: "Sample data did not load. Import a CSV or TXT file." };
      S.createBusy = false;
      setCreateSummary("Sample data did not load. Import a CSV or TXT file.", true);
    });
  }

  function seedEditData(session) {
    var symbol = sessionSymbolOf(session);
    var start = session.start == null || session.start === "" ? null : Number(session.start);
    var end = session.end == null || session.end === "" ? null : Number(session.end);
    var ready = !!(symbol && start != null && end != null && isFinite(start) && isFinite(end) && end > start);
    S.createData = {
      ready: ready,
      existing: true,
      symbol: symbol,
      start: start,
      end: end,
      dataset: null,
      barCount: 0,
      label: "Saved session",
      error: ready ? "" : "Import a CSV or TXT file, or use the sample data."
    };
    S.createBusy = false;
    if (ready) renderCreateSummary(S.createData);
    else setCreateSummary("Import a CSV or TXT file, or use the sample data.", false);
  }

  function fillEditForm(session) {
    $("create-name").value = session.name || "";
    $("create-desc").value = session.description || "";
    seedEditData(session);
    var acct = latestOf(session.accounts || []);
    restoreEvalForm("create", acct && acct.firm && acct.firm !== "none" ? acct : null);
    if (session.startBalance != null && $("create-balance")) $("create-balance").value = String(session.startBalance);
    markBalanceButtons();
    var count = (session.accounts || []).filter(function (item) { return item && item.firm && item.firm !== "none"; }).length;
    if (count > 1 && $("create-error")) $("create-error").textContent = "These rules update the latest account. Earlier accounts stay as they are.";
  }

  function applyLiveEdit(session) {
    var prevPos = {};
    syncSelectedBook();
    (S.accounts || []).forEach(function (acct) {
      var book = S.books[acct.n] || {};
      prevPos[acct.n] = { position: book.position || null, pending: book.pending || null };
    });
    S.sessionName = session.name || S.sessionName;
    S.description = session.description || "";
    S.symbol = session.symbol || S.symbol;
    S.sessionStart = session.start == null ? null : Number(session.start);
    S.sessionEnd = session.end == null ? null : Number(session.end);
    S.startBalance = Number(session.startBalance) || S.startBalance;
    if (S.settings) S.settings.account = S.startBalance;
    S.accounts = normalizeAccounts(session.accounts);
    S.books = {};
    S.accounts.forEach(function (acct) {
      var prev = prevPos[acct.n] || { position: acct.position || null, pending: acct.pending || null };
      if (prev.position && prev.position.attempt == null) prev.position.attempt = acct.n;
      S.books[acct.n] = { position: prev.position, pending: prev.pending };
    });
    var selected = restoredAccount(Number(session.selectedAccount) || 0);
    S.selectedAccount = selected;
    if (S.engine) {
      var book = selected ? S.books[selected] : null;
      S.engine.position = book ? book.position : null;
      S.engine.pending = book ? book.pending : null;
    }
    var live = accountByN(selected);
    S.prop = live && live.firm !== "none" ? propFromAccount(live) : engine.defaultProp();
    writeSettings();
    renderLive();
  }

  function saveEdit(fields) {
    var session = sessionById(S.editingId);
    var err = $("create-error");
    if (!session) return;
    var accounts = normalizeAccounts(session.accounts);
    var latest = latestOf(accounts.filter(function (acct) { return acct.firm && acct.firm !== "none"; })) || latestOf(accounts);
    if (!fields.eval || fields.eval.firm === "none") {
      var traded = latest && (session.trades || []).some(function (trade) { return trade.attempt === latest.n; });
      if (latest && latest.firm !== "none" && (latest.trades > 0 || traded)) {
        if (err) err.textContent = "This account already has trades, so it stays on the session.";
        return;
      }
      if (latest) accounts = accounts.filter(function (acct) { return acct.n !== latest.n; });
    } else if (latest && latest.firm !== "none") {
      var samePreset = (latest.planId || "") === (fields.eval.planId || "") && (latest.sizeIndex == null ? null : Number(latest.sizeIndex)) === (fields.eval.sizeIndex == null ? null : Number(fields.eval.sizeIndex));
      latest.firm = fields.eval.firm;
      latest.firmName = evalFirmLabel(fields.eval.firm, fields.eval.firmName);
      if (fields.eval.nickname) latest.nickname = fields.eval.nickname.slice(0, 40);
      latest.accountSize = fields.eval.accountSize;
      latest.cost = fields.eval.cost;
      latest.maxDD = fields.eval.maxDD;
      latest.ddType = fields.eval.ddType;
      latest.target = fields.eval.target;
      latest.dailyLimit = fields.eval.dailyLimit;
      latest.billing = fields.eval.billing === "monthly" ? "monthly" : (fields.eval.planId ? "one_time" : (latest.billing || "one_time"));
      if (latest.billing === "monthly") latest.monthPrice = fields.eval.listPrice != null ? Number(fields.eval.listPrice) : latest.cost;
      if (fields.eval.planId) latest.resetFee = fields.eval.resetFee;
      latest.activationFee = Math.max(0, Number(fields.eval.activationFee) || 0);
      latest.planId = fields.eval.planId || "";
      latest.sizeIndex = fields.eval.sizeIndex == null ? null : Number(fields.eval.sizeIndex);
      if (fields.eval.sourceUrl) latest.sourceUrl = fields.eval.sourceUrl;
      retargetInitialCharge(latest, latest.billing, latest.cost);
      latest.prop = propFromAccount(latest);
      if (!samePreset) applyPresetRules(latest, fields.eval);
    } else {
      var lastAccount = latestOf(accounts);
      accounts.push(makeAccount(fields.eval, (lastAccount ? lastAccount.n : 0) + 1, fields.start, accounts));
    }
    session.name = fields.name;
    session.description = fields.description;
    session.symbol = fields.symbol;
    session.start = fields.start;
    session.end = fields.end;
    session.startBalance = fields.balance;
    if (session.settings) session.settings.account = fields.balance;
    if (fields.dataset) {
      session.datasetId = fields.dataset.id;
      if (session.summary) {
        session.summary.symbol = fields.symbol;
        session.summary.datasetName = fields.dataset.name || fields.symbol;
        session.summary.rangeStart = fields.start;
      }
    }
    session.accounts = accounts;
    var nextLatest = latestOf(accounts.filter(function (acct) { return acct.firm && acct.firm !== "none"; }));
    if (nextLatest && !accounts.some(function (acct) { return acct.n === session.selectedAccount; })) session.selectedAccount = nextLatest.n;
    if (!nextLatest) session.selectedAccount = 0;
    session.prop = nextLatest ? propFromAccount(nextLatest) : engine.defaultProp();
    if (session.summary) session.summary.symbol = fields.symbol;
    session.updatedAt = new Date().toISOString();
    var finish = function () {
      rememberSession(session);
      if (session.id === S.sessionId) applyLiveEdit(session);
      S.formMode = "create";
      S.editingId = "";
      showView("home");
    };
    if (fields.dataset) store.putDataset(fields.dataset).then(finish).catch(finish);
    else finish();
  }

  function beginEdit(session) {
    S.formMode = "edit";
    S.editingId = session.id;
    showView("create");
  }

  function lastEvalAccount() {
    return latestOf((S.accounts || []).filter(function (acct) {
      return acct && acct.stage !== "funded" && acct.firm && acct.firm !== "none";
    }));
  }

  function openAddAccount() {
    closeAccountPanel();
    var last = lastEvalAccount();
    if ($("eval-error")) $("eval-error").textContent = "";
    var show = function () {
      restoreEvalForm("eval", last || null);
      var picked = selectedSize("eval");
      var cost = $("eval-cost");
      if (cost && picked && !(Number(rawMoney("eval-cost")) > 0) && Number(picked.size.price) > 0) {
        cost.value = String(picked.size.price);
      }
      if ($("eval-nick")) $("eval-nick").value = nextEvalName(S.accounts);
      var dialog = $("eval-dialog");
      if (dialog && dialog.showModal) dialog.showModal();
    };
    if (S.catalogPromise) S.catalogPromise.then(show).catch(show);
    else show();
  }

  function submitAddAccount(event) {
    event.preventDefault();
    var fields = readEvalFields("eval");
    var err = $("eval-error");
    if (fields.errors.length) {
      if (err) err.textContent = fields.errors[0];
      return;
    }
    var n = (latestOf(S.accounts) ? latestOf(S.accounts).n : 0) + 1;
    var started = S.bars[S.cursor] ? S.bars[S.cursor].t : S.sessionStart;
    var acct = makeAccount(fields, n, started, S.accounts);
    if (!S.accounts) S.accounts = [];
    S.accounts.push(acct);
    S.accountStageFilter = "eval";
    ensureBook(n);
    var dialog = $("eval-dialog");
    if (dialog && dialog.close) dialog.close();
    selectAccount(n);
    saveSession();
    var charged = acct.charges[0].amount;
    setStatus(accountButtonLabel(acct) + " starts now. Balance is " + engine.money(acct.accountSize) +
      ". Eval cost " + engine.money(charged) + " added. Total spent on prop firms " + engine.money(spentOf(S.accounts)) + ".");
  }

  function displayStatus(session) {
    var latest = latestOf((session && session.accounts || []).filter(function (acct) { return acct && acct.firm && acct.firm !== "none"; }));
    if (latest) {
      if (latest.status === "Blown") return "blown";
      if (latest.status === "Passed") return "passed";
      return "active";
    }
    return session && session.status === "completed" ? "completed" : "active";
  }

  function sessionStatusOf(session) {
    return session && session.status === "completed" ? "completed" : "active";
  }

  function sessionSymbolOf(session) {
    if (!session) return "";
    return session.symbol || (session.summary && session.summary.symbol) || (session.settings && session.settings.instrument) || "";
  }

  function sessionTradeCount(session) {
    var n = session && session.summary && session.summary.trades != null
      ? Number(session.summary.trades)
      : ((session && session.trades && session.trades.length) || 0);
    if (!isFinite(n) || n < 0) n = 0;
    return n;
  }

  function sessionProgressValue(session) {
    if (!session) return 0;
    if (session.progress != null && session.progress !== "" && isFinite(Number(session.progress))) {
      return Math.max(0, Math.min(100, Math.round(Number(session.progress))));
    }
    var start = session.start == null || session.start === "" ? null : Number(session.start);
    var end = session.end == null || session.end === "" ? null : Number(session.end);
    var cursorTime = session.summary && session.summary.rangeEnd != null ? Number(session.summary.rangeEnd) : null;
    if (start != null && end != null && end > start && cursorTime != null && isFinite(cursorTime)) {
      var ratio = (cursorTime - start) / (end - start);
      if (ratio < 0) ratio = 0;
      if (ratio > 1) ratio = 1;
      return Math.round(ratio * 100);
    }
    return 0;
  }

  function sortedSessions() {
    return store.readSessions().sessions.slice().sort(function (a, b) {
      var aStamp = String(a.last_opened_at || a.updatedAt || a.createdAt || "");
      var bStamp = String(b.last_opened_at || b.updatedAt || b.createdAt || "");
      return bStamp.localeCompare(aStamp);
    });
  }

  function lastOpenedSession(list) {
    var best = null;
    var stamp = "";
    (list || []).forEach(function (session) {
      var next = String(session.last_opened_at || session.updatedAt || session.createdAt || "");
      if (!best || next >= stamp) {
        best = session;
        stamp = next;
      }
    });
    return best;
  }

  function closeSessionMenu() {
    var menu = $("session-menu");
    if (menu) menu.hidden = true;
    S.menuFor = "";
    document.querySelectorAll(".bt-more[aria-expanded='true']").forEach(function (btn) {
      btn.setAttribute("aria-expanded", "false");
    });
  }

  var mobileHomes = null;

  function syncMobileChrome() {
    if (!document.body.classList.contains("bt-mobile-replay")) return;
    var sym = $("bt-m-sym");
    if (sym) {
      var name = ($("tv-symbol") && $("tv-symbol").textContent.trim()) || contractSymbol();
      sym.textContent = name || "—";
    }
    var posBtn = $("bt-m-pos");
    if (posBtn) {
      var on = !$("order-bracket") || $("order-bracket").value !== "off";
      posBtn.textContent = on ? "POS: Enabled" : "POS: Off";
      posBtn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    var otype = $("bt-m-otype");
    if (otype && $("order-type") && document.activeElement !== otype && otype.value !== $("order-type").value) {
      otype.value = $("order-type").value;
    }
    syncMobileTz();
  }

  function syncMobileTz() {
    var zone = ($("tz-select") && $("tz-select").value) || "ET";
    document.querySelectorAll("[data-m-tz]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-m-tz") === zone ? "true" : "false");
    });
  }

  function mobileReplayWanted() {
    if (S.view !== "replay") return false;
    try { return window.matchMedia("(max-width: 768px)").matches; }
    catch (err) { return false; }
  }

  function takeMobile(el, slot) {
    if (!el || !slot || !el.parentNode) return;
    var term = $("bt-mobile-terminal");
    if (!term || !term.contains(el)) {
      mobileHomes.push({ el: el, parent: el.parentNode, next: el.nextSibling });
    }
    slot.appendChild(el);
  }

  function showMobileSheetTab(id) {
    if (id === "order" || id === "replay") id = "trade";
    var replayTab = document.querySelector("#bt-m-trade [data-m-tab='replay']");
    if (replayTab) replayTab.setAttribute("aria-selected", "false");
    document.querySelectorAll("#bt-m-trade [data-m-tab]").forEach(function (btn) {
      if (btn.hidden || btn.getAttribute("data-m-tab") === "replay") return;
      btn.setAttribute("aria-selected", btn.getAttribute("data-m-tab") === id ? "true" : "false");
    });
    document.querySelectorAll("#bt-m-trade [data-m-pane]").forEach(function (pane) {
      pane.hidden = pane.getAttribute("data-m-pane") !== id;
    });
    if (id === "trade") {
      if ($("ticket-pane-order")) $("ticket-pane-order").hidden = false;
      if ($("orders-table")) $("orders-table").hidden = false;
      renderOrders();
      renderTicket();
      syncMobileChrome();
    }
    if (id === "bracket") {
      if ($("ticket-pane-bracket")) $("ticket-pane-bracket").hidden = false;
      renderTicket();
    }
    if (id === "open") {
      if ($("panel-openpos")) $("panel-openpos").hidden = false;
      renderPositions();
    }
    if (id === "closed") {
      if ($("panel-closed")) $("panel-closed").hidden = false;
      renderClosed();
    }
    if (id === "trades") {
      if ($("panel-trades")) $("panel-trades").hidden = false;
      renderTrades();
      renderOrders();
    }
    if (id === "results") {
      if ($("panel-results")) $("panel-results").hidden = false;
      renderStats();
    }
    if (id === "prop") {
      setMobileAccountSheet(true);
    }
  }

  function accountSummaryMarkup(list) {
    var roi = engine.roiSummary(list || []);
    var parts = engine.spendBreakdown(list || []);
    var cls = roi.net < 0 ? " is-down" : " is-up";
    return "<div class=\"bt-acct-summary bt-acct-summary-compact\">" +
      "<p class=\"bt-acct-summary-kicker\">SUMMARY</p>" +
      "<div class=\"bt-acct-summary-stats\">" +
        "<p><span>Payouts</span><strong>" + esc(engine.money(roi.payouts)) + "</strong></p>" +
        "<p><span>Spending</span><strong>" + esc(engine.money(roi.spending)) + "</strong></p>" +
        "<p class=\"bt-roi-net" + cls + "\"><span>Net profit</span><strong>" + esc(engine.money(roi.net)) + "</strong></p>" +
      "</div>" +
      "<p class=\"bt-acct-summary-line\">Evals " + esc(engine.money(parts.evals)) +
        " · Activations " + esc(engine.money(parts.activations)) +
        " · Total " + esc(engine.money(parts.total)) + "</p>" +
      "</div>";
  }

  function paintMobileAccountExtras() {
    var roi = $("bt-m-roi");
    if (roi) roi.innerHTML = accountSummaryMarkup(S.accounts);
    var hist = $("bt-m-payhist");
    if (!hist) return;
    var acct = accountByN(S.selectedAccount);
    hist.innerHTML = acct ? payoutHistoryHtml(acct.payouts) : "<h3>Payout history</h3><p class=\"note\">No payouts yet.</p>";
  }

  function mobileOverlayOpen() {
    function showing(el) { return !!(el && !el.hidden); }
    if (document.querySelector("dialog[open]")) return true;
    return showing($("bt-m-trade")) || showing($("bt-m-account-sheet")) || showing($("bt-m-more-sheet")) ||
      showing($("acct-panel")) || showing($("ind-modal")) || showing($("ind-menu"));
  }

  function syncMobileSheetChrome() {
    document.body.classList.toggle("is-m-sheet", document.body.classList.contains("bt-mobile-replay") && mobileOverlayOpen());
  }

  function setMobileAccountSheet(open) {
    var sheet = $("bt-m-account-sheet");
    if (!sheet) return;
    sheet.hidden = !open;
    var btn = $("bt-m-account");
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    syncMobileSheetChrome();
    if (!open) return;
    closeAccountPanel();
    if ($("panel-prop")) $("panel-prop").hidden = false;
    renderAccountList();
    if (typeof renderProp === "function") renderProp();
    paintMobileAccountExtras();
    syncMobileSheetChrome();
  }

  function mountMobileReplay() {
    if (mobileHomes) return;
    var term = $("bt-mobile-terminal");
    if (!term) return;
    mobileHomes = [];
    document.documentElement.classList.add("bt-mobile-replay");
    document.body.classList.add("bt-mobile-replay");
    term.hidden = false;
    var tools = $("bt-m-tools");
    var more = $("bt-m-more-body");
    var play = $("bt-m-play");
    takeMobile($("acct-switch"), $("bt-m-switch"));
    takeMobile($("metric-bal"), $("bt-m-acct-metrics"));
    takeMobile($("metric-mll"), $("bt-m-acct-metrics"));
    takeMobile($("metric-rpl"), $("bt-m-acct-metrics"));
    takeMobile($("metric-upl"), $("bt-m-acct-metrics"));
    takeMobile($("request-payout"), $("bt-m-pay"));
    takeMobile($("request-payout-note"), $("bt-m-paynote"));
    takeMobile($("activate-funded"), $("bt-m-pay"));
    takeMobile($("draw-toggle"), tools);
    takeMobile(document.querySelector(".bt-layout-wrap"), tools);
    takeMobile($("tf"), tools);
    takeMobile(document.querySelector(".bt-type-wrap"), tools);
    takeMobile(document.querySelector("[data-chart-pane='a'] .bt-history"), tools);
    takeMobile(document.querySelector(".bt-symbol-wrap"), tools);
    takeMobile(document.querySelector("[data-chart-pane='a'] .bt-ind-wrap"), tools);
    var indBtn = $("ind-btn");
    if (indBtn) indBtn.setAttribute("aria-label", "Indicator");
    takeMobile($("chart-tabs"), more);
    takeMobile($("chart-settings-menu"), more);
    takeMobile($("replay-restart"), more);
    takeMobile($("layout-reset"), more);
    takeMobile($("side-sessions"), more);
    takeMobile($("panel-settings"), more);
    takeMobile($("panel-data"), more);
    var playMain = $("bt-m-play-main") || play;
    var playMore = $("bt-m-play-more") || play;
    takeMobile(document.querySelector(".bt-speed"), playMain);
    takeMobile($("step-back"), playMain);
    takeMobile($("reverse-play"), playMain);
    takeMobile($("play"), playMain);
    takeMobile($("step"), playMain);
    takeMobile($("select-bar"), playMain);
    takeMobile($("step-tf"), playMain);
    if ($("draw-pencil")) playMain.appendChild($("draw-pencil"));
    takeMobile($("clock-wrap"), playMore);
    takeMobile($("toolbar"), $("bt-m-chart"));
    takeMobile($("plot"), $("bt-m-stage"));
    takeMobile($("pane-stack"), $("bt-m-stage"));
    takeMobile($("chart-pane-b"), $("bt-m-chart"));
    takeMobile($("open-line"), $("bt-m-open-slot"));
    takeMobile(document.querySelector("#ticket .bt-qty"), $("bt-m-qty"));
    takeMobile($("btn-buy"), $("bt-m-buy-slot"));
    takeMobile($("btn-sell"), $("bt-m-sell-slot"));
    takeMobile($("ticket-pane-order"), $("bt-m-pane-trade"));
    takeMobile($("orders-table"), $("bt-m-pane-trade"));
    takeMobile($("ticket-pane-bracket"), $("bt-m-pane-bracket"));
    takeMobile($("panel-openpos"), $("bt-m-pane-open"));
    takeMobile($("panel-closed"), $("bt-m-pane-closed"));
    takeMobile($("panel-trades"), $("bt-m-pane-trades"));
    takeMobile($("panel-results"), $("bt-m-pane-results"));
    takeMobile($("panel-prop"), $("bt-m-prop-slot"));
    takeMobile($("side-scripts"), $("ind-pine"));
    ["side-sessions", "side-scripts", "panel-settings", "panel-data", "ticket-pane-order", "panel-prop", "panel-results"].forEach(function (id) {
      if ($(id)) $(id).hidden = false;
    });
    if ($("chart-settings-menu")) $("chart-settings-menu").classList.add("is-open");
    renderSideLibrary();
    renderTicket();
    syncSpeedLabel();
    if (window.requestAnimationFrame) {
      requestAnimationFrame(function () {
        if (chartUi && chartUi.fit) chartUi.fit();
        syncMobileChrome();
      });
    }
    applyMobilePanel(readMobilePanel());
    renderAccountSwitcher();
  }

  var MOBILE_PANEL_KEY = "tsc-bt-m-panel";

  function readMobilePanel() {
    try { return localStorage.getItem(MOBILE_PANEL_KEY) === "1"; }
    catch (err) { return false; }
  }

  function refitMobileChart() {
    if (chartUi && chartUi.fit) chartUi.fit();
  }

  function applyMobilePanel(open) {
    document.body.classList.toggle("is-m-panel", !!open);
    var panel = $("bt-m-trade");
    if (panel) panel.hidden = !open;
    var btn = $("bt-m-panel-toggle");
    if (btn) {
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.setAttribute("aria-label", open ? "Close trade panel" : "Open trade panel");
      var chev = btn.querySelector(".bt-m-panel-chev");
      if (chev) chev.textContent = open ? "›" : "‹";
    }
    var handle = $("bt-m-handle");
    if (handle) handle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) showMobileSheetTab("trade");
    syncMobileSheetChrome();
    if (window.requestAnimationFrame) {
      requestAnimationFrame(function () { requestAnimationFrame(refitMobileChart); });
    }
    setTimeout(refitMobileChart, 240);
  }

  function setMobilePanel(open) {
    try { localStorage.setItem(MOBILE_PANEL_KEY, open ? "1" : "0"); }
    catch (err) { /* private mode */ }
    applyMobilePanel(open);
  }

  function unmountMobileReplay() {
    if (!mobileHomes) return;
    var homes = mobileHomes;
    mobileHomes = null;
    document.documentElement.classList.remove("bt-mobile-replay");
    document.body.classList.remove("bt-mobile-replay");
    document.body.classList.remove("is-m-panel");
    document.body.classList.remove("is-m-sheet");
    document.body.classList.remove("bt-draw-open");
    if ($("draw-sheet")) $("draw-sheet").hidden = true;
    if ($("draw-pencil")) $("draw-pencil").setAttribute("aria-expanded", "false");
    renderAccountSwitcher();
    for (var i = homes.length - 1; i >= 0; i--) {
      var home = homes[i];
      if (!home.el || !home.parent) continue;
      if (home.next && home.next.parentNode === home.parent) home.parent.insertBefore(home.el, home.next);
      else home.parent.appendChild(home.el);
    }
    var term = $("bt-mobile-terminal");
    if (term) term.hidden = true;
    var panel = $("bt-m-trade");
    var handle = $("bt-m-handle");
    if (panel) panel.hidden = true;
    if (handle) handle.setAttribute("aria-expanded", "false");
    var tradeTab = $("bt-m-panel-toggle");
    if (tradeTab) {
      tradeTab.setAttribute("aria-expanded", "false");
      tradeTab.setAttribute("aria-label", "Open trade panel");
      var tradeChev = tradeTab.querySelector(".bt-m-panel-chev");
      if (tradeChev) tradeChev.textContent = "‹";
    }
    var moreSheet = $("bt-m-more-sheet");
    if (moreSheet) moreSheet.hidden = true;
    if ($("bt-m-more")) $("bt-m-more").setAttribute("aria-expanded", "false");
    if ($("chart-settings-menu")) $("chart-settings-menu").classList.remove("is-open");
    setMobileAccountSheet(false);
    if ($("side-sessions")) $("side-sessions").hidden = true;
    if ($("side-scripts")) $("side-scripts").hidden = true;
    if ($("ticket-pane-bracket")) $("ticket-pane-bracket").hidden = true;
    ["panel-settings", "panel-data", "panel-openpos", "panel-closed", "panel-results", "panel-prop"].forEach(function (id) {
      if ($(id)) $(id).hidden = true;
    });
    if ($("orders-table")) $("orders-table").hidden = true;
    if ($("panel-trades")) $("panel-trades").hidden = false;
    if ($("ticket-pane-order")) $("ticket-pane-order").hidden = false;
    showPanel("trades");
    renderTicket();
    if (chartUi && chartUi.fit) chartUi.fit();
  }

  function syncMobileReplay() {
    if (mobileReplayWanted()) mountMobileReplay();
    else unmountMobileReplay();
  }

  function bindMobileTerminal() {
    var handle = $("bt-m-handle");
    if (!handle || handle.getAttribute("data-bound") === "1") return;
    handle.setAttribute("data-bound", "1");
    var drag = null;
    handle.addEventListener("pointerdown", function (event) {
      if (event.button != null && event.button !== 0) return;
      drag = { id: event.pointerId, y: event.clientY, moved: false };
      if (handle.setPointerCapture) {
        try { handle.setPointerCapture(event.pointerId); } catch (err) { /* ignore */ }
      }
    });
    handle.addEventListener("pointermove", function (event) {
      if (!drag || drag.id !== event.pointerId) return;
      if (event.clientY - drag.y > 8) drag.moved = true;
    });
    function endHandle(event) {
      if (!drag || !event || drag.id !== event.pointerId) return;
      var close = !drag.moved || event.clientY - drag.y > 18;
      drag = null;
      if (close) setMobilePanel(false);
    }
    handle.addEventListener("pointerup", endHandle);
    handle.addEventListener("pointercancel", function () { drag = null; });
    handle.addEventListener("click", function () { setMobilePanel(false); });
    document.querySelectorAll("#bt-m-trade [data-m-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tabId = btn.getAttribute("data-m-tab");
        if (!tabId || tabId === "replay" || btn.hidden) return;
        if (tabId === "prop") {
          setMobileAccountSheet(true);
          return;
        }
        showMobileSheetTab(tabId);
      });
    });
    if ($("bt-m-back")) $("bt-m-back").addEventListener("click", function () {
      if ($("replay-back")) $("replay-back").click();
    });
    if ($("bt-m-panel-toggle")) $("bt-m-panel-toggle").addEventListener("click", function () {
      setMobilePanel(!document.body.classList.contains("is-m-panel"));
    });
    function syncViewportBox() {
      var vv = window.visualViewport;
      var h = vv && vv.height ? vv.height : window.innerHeight;
      if (h) document.documentElement.style.setProperty("--tsc-vvh", Math.round(h) + "px");
    }
    syncViewportBox();
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", syncViewportBox);
      window.visualViewport.addEventListener("scroll", syncViewportBox);
    }
    function setAccountSheet(open) { setMobileAccountSheet(open); }
    if ($("bt-m-account")) $("bt-m-account").addEventListener("click", function () {
      var sheet = $("bt-m-account-sheet");
      setAccountSheet(!sheet || sheet.hidden);
    });
    if ($("bt-m-account-close")) $("bt-m-account-close").addEventListener("click", function () { setAccountSheet(false); });
    if ($("bt-m-account-backdrop")) $("bt-m-account-backdrop").addEventListener("click", function () { setAccountSheet(false); });
    if ($("bt-m-add")) $("bt-m-add").addEventListener("click", function (event) {
      event.stopPropagation();
      openAddAccount();
    });
    if ($("bt-m-pos")) $("bt-m-pos").addEventListener("click", function () {
      var sel = $("order-bracket");
      if (!sel) return;
      sel.value = sel.value === "off" ? "on" : "off";
      sel.dispatchEvent(new Event("change"));
    });
    if ($("bt-m-otype")) $("bt-m-otype").addEventListener("change", function () {
      var sel = $("order-type");
      if (!sel) return;
      sel.value = this.value;
      sel.dispatchEvent(new Event("change"));
    });
    if ($("bt-m-speed")) $("bt-m-speed").addEventListener("click", function () {
      var speed = $("speed");
      if (!speed) return;
      var n = Number(speed.value) || 1;
      n = n >= 10 ? 1 : n + 1;
      speed.value = String(n);
      speed.dispatchEvent(new Event("input"));
      speed.dispatchEvent(new Event("change"));
    });
    if ($("bt-m-jump")) $("bt-m-jump").addEventListener("click", function () {
      if ($("clock")) $("clock").click();
    });
    var moreBtn = $("bt-m-more");
    var moreSheet = $("bt-m-more-sheet");
    function setMore(open) {
      if (!moreSheet || !moreBtn) return;
      moreSheet.hidden = !open;
      moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
      syncMobileSheetChrome();
      if (open) {
        if ($("side-sessions")) $("side-sessions").hidden = false;
        if ($("panel-settings")) $("panel-settings").hidden = false;
        if ($("panel-data")) $("panel-data").hidden = false;
        renderSideLibrary();
      }
    }
    if (moreBtn && moreSheet) {
      moreBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        setMore(moreSheet.hidden);
      });
    }
    if ($("bt-m-more-close")) $("bt-m-more-close").addEventListener("click", function () { setMore(false); });
    document.querySelectorAll("[data-m-tz]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var zone = btn.getAttribute("data-m-tz");
        var sel = $("tz-select");
        if (!sel || !zone) return;
        sel.value = zone;
        sel.dispatchEvent(new Event("change"));
        syncMobileTz();
      });
    });
    var symEl = $("tv-symbol");
    if (symEl && window.MutationObserver) {
      new MutationObserver(function () { syncMobileChrome(); }).observe(symEl, { childList: true, characterData: true, subtree: true });
    }
    var mq = window.matchMedia("(max-width: 768px)");
    if (mq.addEventListener) mq.addEventListener("change", syncMobileReplay);
    else if (mq.addListener) mq.addListener(syncMobileReplay);
  }

  function showView(name) {
    S.view = name === "create" || name === "replay" ? name : "home";
    var home = $("sessions-home");
    var create = $("create-view");
    var replay = $("replay-view");
    if (home) home.hidden = S.view !== "home";
    if (create) create.hidden = S.view !== "create";
    if (replay) replay.hidden = S.view !== "replay";
    document.body.classList.remove("bt-mode-home", "bt-mode-create", "bt-mode-replay");
    document.body.classList.add("bt-mode-" + S.view);
    if (S.view !== "replay") {
      pause();
      setTicket(false);
      closeSessionMenu();
    }
    if (S.view === "home") renderHome();
    if (S.view === "create") prepareCreateForm();
    if (S.view === "replay") {
      showHomeNotice("");
      stopFetchClock();
      fetchUi.mode = "";
      if (!S.openingSession) hideCreatingOverlay(false);
      ensureChart();
      renderSessionTitle();
      renderAccountSwitcher();
      applyWorkspace();
      if (window.requestAnimationFrame) {
        requestAnimationFrame(function () {
          applyWorkspace();
          if (S.bars.length) paint(true);
          if (chartUi) chartUi.afterPaint();
          if (chartUi && chartUi.fit) chartUi.fit();
          syncMobileChrome();
        });
      }
    }
    if (window.scrollTo) window.scrollTo(0, 0);
    syncMobileReplay();
  }

  function renderHome() {
    var list = sortedSessions();
    var syncNote = $("home-sync");
    if (syncNote) syncNote.hidden = !!(store.isSignedIn && store.isSignedIn());
    renderContinue(list);
    renderHomeStats(list);
    renderSessionRows(list);
    var listBtn = $("view-list");
    var gridBtn = $("view-grid");
    if (listBtn) listBtn.setAttribute("aria-pressed", S.listMode === "list" ? "true" : "false");
    if (gridBtn) gridBtn.setAttribute("aria-pressed", S.listMode === "grid" ? "true" : "false");
    var rows = $("session-rows");
    if (rows) rows.className = "bt-rows is-" + (S.listMode === "grid" ? "grid" : "list");
    S.filter = engine.normalizeHomeFilter(S.filter);
    ["all", "active", "completed"].forEach(function (id) {
      var btn = $("filter-" + id);
      if (btn) btn.setAttribute("aria-selected", S.filter === id ? "true" : "false");
    });
    updateBulk();
  }

  function renderContinue(list) {
    var bar = $("continue-bar");
    if (!bar) return;
    var session = lastOpenedSession(list);
    if (!session) {
      bar.hidden = true;
      return;
    }
    var pct = sessionProgressValue(session);
    var name = session.name || "Replay";
    bar.hidden = false;
    bar.setAttribute("data-open", session.id);
    $("continue-label").textContent = "Continue \"" + name + "\"";
    $("continue-pct").textContent = pct + "%";
    $("continue-fill").style.width = pct + "%";
  }

  function renderHomeStats(list) {
    var roll = engine.homeRollup(list);
    var timeEl = $("stat-time");
    var sessEl = $("stat-session-win");
    var tradeEl = $("stat-trade-win");
    if (timeEl) timeEl.textContent = roll.timeInvested;
    if (sessEl) sessEl.textContent = roll.sessionWin;
    if (tradeEl) tradeEl.textContent = roll.tradeWin;
    var timeNote = $("stat-expand-time");
    var sessNote = $("stat-expand-sessions");
    var tradeNote = $("stat-expand-trades");
    if (timeNote) timeNote.textContent = roll.timeInvested + " of replay across all sessions.";
    if (sessNote) {
      sessNote.textContent = roll.sessionsWithTrades
        ? roll.winningSessions + " of " + roll.sessionsWithTrades + (roll.sessionsWithTrades === 1 ? " session with trades has" : " sessions with trades have") + " a positive Net P&L."
        : "No sessions with trades yet.";
    }
    if (tradeNote) {
      tradeNote.textContent = roll.tradeCount
        ? roll.tradeWin + " win rate across " + roll.tradeCount + (roll.tradeCount === 1 ? " trade." : " trades.")
        : "No trades yet.";
    }
  }

  function resultsCell(label, value, cls) {
    return "<div" + (cls ? " class=\"" + cls + "\"" : "") + "><span>" + esc(label) + "</span><strong class=\"" + (cls || "") + "\">" + esc(value) + "</strong></div>";
  }

  function renderSessionResults(session) {
    var view = engine.sessionResults(session);
    var title = $("results-title");
    if (title) title.textContent = (session && session.name ? session.name : "Replay") + " results";
    var sub = $("results-sub");
    if (sub) {
      var symbol = sessionSymbolOf(session);
      sub.hidden = !symbol;
      sub.textContent = symbol || "";
    }
    var body = $("results-body");
    if (!body) return;
    var netCls = view.net > 0 ? "good" : view.net < 0 ? "bad" : "";
    var html = "";
    html += resultsCell("Total trades", String(view.trades || 0));
    html += resultsCell("Win rate", view.winRate == null ? "—" : (view.winRate * 100).toFixed(1) + "%");
    html += resultsCell("Net P&L", engine.money(view.net || 0), netCls);
    html += resultsCell("Profit factor", fmtPf(view.profitFactor));
    html += resultsCell("Spent on evals", engine.money(view.spentEvals || 0));
    html += resultsCell("Spent on activations", engine.money(view.spentActivations || 0));
    html += resultsCell("Total spent on prop firms", engine.money(view.spentTotal || 0));
    html += resultsCell("Lost on blown evals", engine.money(view.lost || 0), view.lost > 0 ? "bad" : "");
    html += resultsCell("Evals passed / blown", view.passed + " / " + view.blown);
    html += resultsCell("Pass rate", view.passRate == null ? "—" : (view.passRate * 100).toFixed(0) + "%");
    html += "<div class=\"bt-stat-wide\"><span>By firm</span><div class=\"bt-firms\" id=\"results-firms\">";
    if (!view.firms.length) html += "<p class=\"note\">No evals yet.</p>";
    else {
      html += "<table><thead><tr><th>Firm</th><th>Evals</th><th>Spent</th><th>Blown</th><th>Passed</th></tr></thead><tbody>";
      view.firms.forEach(function (row) {
        html += "<tr><td>" + esc(row.firm) + "</td><td>" + row.evals + "</td><td>" + esc(engine.money(row.spent)) + "</td><td>" + row.blown + "</td><td>" + row.passed + "</td></tr>";
      });
      html += "</tbody></table>";
    }
    html += "</div></div>";
    body.innerHTML = html;
  }

  function openSessionResults(id) {
    var session = sessionById(id);
    if (!session) return;
    var dialog = $("results-dialog");
    var title = $("results-title");
    var body = $("results-body");
    if (title) title.textContent = (session.name || "Replay") + " results";
    if (body && session.partial) body.innerHTML = "<p class=\"note\">Loading results…</p>";
    if (dialog && dialog.showModal && !dialog.open) dialog.showModal();
    var paint = function (full) {
      if (dialog && dialog.open === false) return;
      renderSessionResults(full || session);
    };
    if (session.partial && store.loadSession) {
      store.loadSession(id).then(function (full) { paint(full || session); }).catch(function () { paint(session); });
      return;
    }
    paint(session);
  }

  function renderSessionRows(list) {
    var host = $("session-rows");
    var empty = $("home-empty");
    if (!host) return;
    var filtered = (list || []).filter(function (session) {
      return engine.sessionMatchesHomeFilter(session, S.filter);
    });
    if (empty) {
      empty.hidden = filtered.length > 0;
      empty.textContent = list.length ? "No sessions in this tab." : "No sessions yet. Create one to start a replay.";
    }
    if (!filtered.length) {
      host.innerHTML = "";
      return;
    }
    var play = "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path fill=\"currentColor\" d=\"M5 3.2v9.6L13 8 5 3.2z\"/></svg>";
    host.innerHTML = filtered.map(function (session) {
      var id = esc(session.id);
      var name = session.name || "Replay";
      var count = sessionTradeCount(session);
      var symbol = sessionSymbolOf(session);
      var pickedOn = S.picked.has(session.id);
      var checked = pickedOn ? " checked" : "";
      var chip = displayStatus(session);
      var chipLabel = { active: "Active", passed: "Passed", blown: "Blown", completed: "Completed" }[chip] || "Active";
      var pill = chip === "passed" ? "ok" : chip === "blown" ? "bad" : chip === "active" ? "warn" : "";
      var accounts = (session.accounts || []).filter(function (acct) { return acct && acct.firm && acct.firm !== "none"; });
      var spent = 0;
      accounts.forEach(function (acct) { spent += engine.accountSpend(acct); });
      var evalMeta = accounts.length
        ? "<span>" + accounts.length + (accounts.length === 1 ? " account" : " accounts") + " · " + esc(engine.money(engine.roundMoney(spent))) + " spent</span>"
        : "";
      return "<article class=\"bt-row" + (pickedOn ? " is-picked" : "") + "\">" +
        "<label class=\"bt-pick" + (pickedOn ? " is-on" : "") + "\"><input type=\"checkbox\" data-pick=\"" + id + "\"" + checked + " aria-label=\"Select " + esc(name) + "\"><span class=\"bt-pick-dot\" aria-hidden=\"true\"></span></label>" +
        "<button type=\"button\" class=\"bt-play\" data-open=\"" + id + "\" aria-label=\"Play " + esc(name) + "\">" + play + "</button>" +
        "<div class=\"bt-row-main\">" +
          "<button type=\"button\" class=\"bt-row-name\" data-open=\"" + id + "\">" + esc(name) + "</button>" +
          "<div class=\"bt-row-meta\"><span>" + count + (count === 1 ? " trade" : " trades") + "</span>" +
            (symbol ? "<span class=\"bt-pill\">" + esc(symbol) + "</span>" : "") +
            evalMeta +
            "<span class=\"bt-pill " + pill + "\">" + esc(chipLabel) + "</span>" +
          "</div></div>" +
        "<button type=\"button\" class=\"bt-more\" data-more=\"" + id + "\" aria-expanded=\"false\" aria-label=\"Actions for " + esc(name) + "\">⋮</button>" +
        "<button type=\"button\" class=\"bt-row-delete\" data-row-delete=\"" + id + "\">Delete</button>" +
        "</article>";
    }).join("");
  }

  function updateBulk() {
    var ids = Array.from(S.picked);
    var bar = $("bulk-bar");
    if (!bar) return;
    bar.hidden = ids.length === 0;
    var count = $("bulk-count");
    if (count) count.textContent = ids.length + " selected";
  }

  function rememberSession(session) {
    var book = store.readSessions();
    var idx = -1;
    for (var i = 0; i < book.sessions.length; i++) if (book.sessions[i].id === session.id) idx = i;
    if (idx === -1) book.sessions.push(session);
    else book.sessions[idx] = session;
    if (book.sessions.length > 40) book.sessions = book.sessions.slice(book.sessions.length - 40);
    book.activeId = session.id;
    store.writeSessions(book);
  }

  function sessionEndActive() {
    if (S.sessionEnd == null || !isFinite(Number(S.sessionEnd)) || !S.bars.length) return false;
    return engine.indexAtOrAfter(S.bars, Number(S.sessionEnd)) >= 0;
  }

  function endLimitIndex() {
    if (!S.bars.length) return 0;
    if (!sessionEndActive()) return S.bars.length - 1;
    var idx = engine.indexAtOrAfter(S.bars, Number(S.sessionEnd));
    if (S.bars[idx].t > Number(S.sessionEnd)) return Math.max(0, idx - 1);
    return idx;
  }

  function blockedByEnd() {
    return sessionEndActive() && S.cursor >= endLimitIndex();
  }

  function cursorProgress() {
    if (S.status === "completed" && blockedByEnd()) return 100;
    if (S.sessionStart == null || S.sessionEnd == null || !(Number(S.sessionEnd) > Number(S.sessionStart))) {
      var kept = Number(S.progress);
      return isFinite(kept) ? Math.max(0, Math.min(100, Math.round(kept))) : 0;
    }
    var t = S.bars[S.cursor] ? S.bars[S.cursor].t : Number(S.sessionStart);
    var ratio = (t - Number(S.sessionStart)) / (Number(S.sessionEnd) - Number(S.sessionStart));
    if (ratio < 0) ratio = 0;
    if (ratio > 1) ratio = 1;
    return Math.round(ratio * 100);
  }

  function markSessionComplete() {
    if (S.status === "completed") return;
    S.status = "completed";
    S.progress = 100;
    setStatus("Session complete. The replay reached the end date.");
    renderSessionTitle();
    renderTicket();
    scheduleSave();
  }

  function placeCursorAt(utc) {
    if (!S.bars.length || utc == null || !isFinite(Number(utc))) return;
    if (Number(utc) < S.bars[0].t || Number(utc) > S.bars[S.bars.length - 1].t) {
      if (S.placingCursor) return;
      S.placingCursor = true;
      ensureReplayTime(utc).then(function (ok) {
        S.placingCursor = false;
        if (!ok || !S.bars.length) return;
        if (Number(utc) < S.bars[0].t || Number(utc) > S.bars[S.bars.length - 1].t) return;
        placeCursorAt(utc);
      });
      return;
    }
    var idx = engine.indexAtOrAfter(S.bars, Number(utc));
    if (idx < 0) {
      setStatus("No bar at the start date. Data ends " + zoneStamp(S.bars[S.bars.length - 1].t) + ".");
      idx = S.bars.length - 1;
    }
    var limit = endLimitIndex();
    if (idx > limit) idx = limit;
    pause();
    resetEngine();
    S.cursor = idx;
    S.rangeStart = S.bars[idx].t;
    writeStart(S.bars[idx].t);
    S.painted = [];
    paint(true);
    renderLive();
    if (blockedByEnd()) markSessionComplete();
    else {
      setStatus("Replay at " + zoneStamp(S.bars[idx].t) + ". Bars after this stay hidden.");
      scheduleSave();
    }
  }

  function launchSession(session, atStart) {
    if (!session) return Promise.resolve();
    if (!session.datasetId) {
      showView("replay");
      S.awaitingData = true;
      holdForDataset(session);
      return Promise.resolve();
    }
    S.awaitingData = false;
    if (session._barsReady && session._barsReady.bars && session._barsReady.bars.length) {
      var ready = session._barsReady;
      session._barsReady = null;
      ready.alignCursor = true;
      showView("replay");
      resumeWithDataset(session, ready);
      if (atStart) placeCursorAt(Number(session.start));
      return Promise.resolve();
    }
    var label = (session.summary && session.summary.datasetName) || session.symbol || "saved data";
    var targetTs = atStart ? Number(session.start) : (session.rangeStart != null ? Number(session.rangeStart) : Number(session.start));
    var cachedOpen = isFinite(targetTs) && store.rangeIsCached && store.rangeIsCached(session.datasetId, targetTs, targetTs);
    if (!cachedOpen) showDatasetLoading("Loading " + label + "…");
    return sessionWindow(session, atStart).then(function (dataset) {
      hideDatasetLoading();
      if (!dataset || !dataset.bars || dataset.bars.length < 2) {
        if (!keepHomeForMissingBars(session)) {
          showView("replay");
          holdForDataset(session);
        }
        return;
      }
      if (dataset.partial) dataset.alignCursor = true;
      showView("replay");
      resumeWithDataset(session, dataset);
      if (atStart) placeCursorAt(Number(session.start));
    }).catch(function () {
      hideDatasetLoading();
      if (!keepHomeForMissingBars(session)) {
        showView("replay");
        holdForDataset(session);
      }
    });
  }

  function openStoredSession(id) {
    var session = sessionById(id);
    if (!session) return;
    closeSessionMenu();
    showOpeningOverlay(session);
    S.openingSession = true;
    afterFrame(function () {
      var finish = function (failed) {
        S.openingSession = false;
        if (failed) hideCreatingOverlay(true);
        else if (window.requestAnimationFrame) requestAnimationFrame(function () { hideCreatingOverlay(false); });
        else hideCreatingOverlay(false);
      };
      try {
        if (S.sessionId && String(S.sessionId) !== String(id)) {
          pause();
          flushSave();
        }
        var now = new Date().toISOString();
        var go = function (full) {
          try {
            if (!full || (store.isSessionTombstoned && store.isSessionTombstoned(full.id))) {
              finish(true);
              return;
            }
            full.last_opened_at = now;
            if (!full.partial) patchSession(full.id, function (item) { item.last_opened_at = now; });
            Promise.resolve(launchSession(full, false)).then(function () { finish(false); }).catch(function () { finish(true); });
          } catch (err) { finish(true); }
        };
        if (session.partial && store.loadSession) {
          store.loadSession(id).then(go).catch(function () { go(session); });
          return;
        }
        go(session);
      } catch (err2) { finish(true); }
    });
  }

  function leaveReplay() {
    pause();
    flushSave();
    showView("home");
  }

  function matchDataset(rows, symbol) {
    var want = String(symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!want) return null;
    var best = null;
    (rows || []).forEach(function (row) {
      var sym = String(row.symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!sym) return;
      var ok = sym === want || sym.indexOf(want) === 0 || want.indexOf(sym) === 0;
      if (!ok) return;
      if (!best || String(row.savedAt || "") > String(best.savedAt || "")) best = row;
    });
    return best;
  }

  function buildSession(fields, layoutSource) {
    var now = new Date().toISOString();
    var settings = defaultSettings();
    settings.account = fields.balance;
    var preset = presetForSymbol(fields.symbol);
    if (preset) {
      settings.instrument = preset;
      settings.pointValue = instrumentById(preset).pointValue;
    } else if (String(fields.symbol).toUpperCase().indexOf("BTC") === 0) {
      settings.instrument = "custom";
      settings.pointValue = 1;
    }
    var studies = chartUi ? chartUi.defaultStudies() : [];
    var tf = "1m";
    var speed = 2;
    var vwapOn = false;
    var vwapMode = String(fields.symbol).toUpperCase().indexOf("BTC") === 0 ? "utc" : "globex";
    var layout = { mode: "scratch" };
    var savedLayout = null;
    if (layoutSource) {
      tf = layoutSource.tf || (layoutSource.summary && layoutSource.summary.tf) || tf;
      speed = layoutSource.speed || speed;
      vwapOn = layoutSource.vwapOn !== false;
      vwapMode = layoutSource.vwapMode || vwapMode;
      studies = chartUi ? chartUi.studiesFromSession(layoutSource) : (layoutSource.indicators || studies);
      layout = {
        mode: "copy",
        sourceId: layoutSource.id,
        name: layoutSource.name || "",
        tf: tf,
        speed: speed,
        vwapOn: vwapOn,
        vwapMode: vwapMode,
        indicators: studies
      };
    }
    return {
      id: uid("sess"),
      name: fields.name,
      description: fields.description,
      notes: "",
      symbol: fields.symbol,
      start: fields.start,
      end: fields.end,
      startBalance: fields.balance,
      status: "active",
      layout: layout,
      progress: 0,
      last_opened_at: now,
      createdAt: now,
      updatedAt: now,
      datasetId: "",
      cursor: 0,
      rangeStart: fields.start,
      tf: tf,
      speed: speed,
      vwapOn: vwapOn,
      vwapMode: vwapMode,
      indicators: studies,
      _applyLayout: savedLayout || null,
      trades: [],
      position: null,
      settings: settings,
      prop: fields.evalAccount ? propFromAccount(fields.evalAccount) : engine.defaultProp(),
      accounts: fields.evalAccount ? [fields.evalAccount] : [],
      selectedAccount: fields.evalAccount ? fields.evalAccount.n : 0,
      drawings: [],
      replayMs: 0,
      summary: {
        symbol: fields.symbol,
        datasetName: fields.dataset ? (fields.dataset.name || fields.symbol) : fields.symbol,
        rangeStart: fields.start,
        rangeEnd: null,
        tf: tf,
        trades: 0,
        net: 0,
        winRate: null,
        profitFactor: null,
        maxDrawdown: 0
      }
    };
  }

  function readCreateForm() {
    var name = $("create-name").value.trim();
    var imported = S.createData;
    var symbol = imported && imported.symbol ? String(imported.symbol).slice(0, 32) : "";
    var start = imported && imported.start != null && isFinite(Number(imported.start)) ? Number(imported.start) : null;
    var end = imported && imported.end != null && isFinite(Number(imported.end)) ? Number(imported.end) : null;
    var balanceRaw = $("create-balance").value.trim();
    var balance = Number(balanceRaw);
    var errors = [];
    if (!name) errors.push("Session name is required.");
    else if (name.length > 80) errors.push("Session name must be 80 characters or fewer.");
    var selectedSource = document.querySelector(".bt-source-tabs [aria-selected='true']");
    var onDatabento = selectedSource && selectedSource.getAttribute("data-source-tab") === "databento";
    var needData = onDatabento
      ? "Fetch a Databento range, import a CSV, or choose saved data."
      : "Import a CSV or TXT file, or use the sample data.";
    if (S.createBusy) errors.push("Still reading that file.");
    else if (!imported || !imported.ready) errors.push(imported && imported.error ? imported.error : needData);
    else if (!symbol) errors.push(needData);
    else if (start == null || end == null) errors.push("That file has no date range.");
    else if (!(end > start)) errors.push("End date must be after the start date.");
    if (!balanceRaw || !isFinite(balance) || balance <= 0) errors.push("Start balance is required.");
    var evalFields = readCreateEval();
    evalFields.errors.forEach(function (message) { errors.push(message); });
    var evalAccount = null;
    if (!errors.length && evalFields.firm && evalFields.firm !== "none") {
      evalAccount = makeAccount(evalFields, 1, start);
    }
    return {
      errors: errors,
      name: name.slice(0, 80),
      description: $("create-desc").value.slice(0, 500),
      symbol: symbol,
      start: start,
      end: end,
      balance: balance,
      layoutId: ($("create-layout") && $("create-layout").value) || "",
      dataset: imported && imported.dataset ? imported.dataset : null,
      eval: evalFields,
      evalAccount: evalAccount
    };
  }

  function fillSymbolOptions() {
    var list = $("symbol-options");
    if (!list) return;
    var seen = {};
    var symbols = ["MNQ", "NQ", "MES", "ES", "BTCUSDT"];
    (S.datasets || []).forEach(function (row) { if (row.symbol) symbols.push(row.symbol); });
    list.innerHTML = symbols.filter(function (symbol) {
      var key = String(symbol).toUpperCase();
      if (!key || seen[key]) return false;
      seen[key] = true;
      return true;
    }).map(function (symbol) {
      return "<option value=\"" + esc(symbol) + "\"></option>";
    }).join("");
  }

  function fillLayoutOptions() {
    var sel = $("create-layout");
    if (!sel) return;
    var current = sel.value;
    var html = "<option value=\"\">Start from scratch</option>";
    sortedSessions().forEach(function (session) {
      html += "<option value=\"" + esc(session.id) + "\">" + esc(session.name || "Replay") + "</option>";
    });
    sel.innerHTML = html;
    if (current) sel.value = current;
  }

  function balancePillsLocked() {
    var firm = $("create-firm") ? $("create-firm").value : "none";
    return !!(firm && firm !== "none");
  }

  function syncBalancePills() {
    var locked = balancePillsLocked();
    document.querySelectorAll("[data-balance]").forEach(function (btn) {
      btn.disabled = locked;
      btn.classList.toggle("is-locked", locked);
    });
    var group = document.querySelector("[aria-label='Starting balance shortcuts']");
    if (group) {
      group.classList.toggle("is-locked", locked);
      if (locked) group.setAttribute("aria-disabled", "true");
      else group.removeAttribute("aria-disabled");
    }
  }

  function markBalanceButtons() {
    var value = Number($("create-balance").value);
    document.querySelectorAll("[data-balance]").forEach(function (btn) {
      btn.classList.toggle("is-on", Number(btn.getAttribute("data-balance")) === value);
    });
    syncBalancePills();
  }

  function prepareCreateForm() {
    var editing = S.formMode === "edit" ? sessionById(S.editingId) : null;
    if (!editing) {
      S.formMode = "create";
      S.editingId = "";
    }
    var title = $("create-view") && $("create-view").querySelector("h1");
    var submit = $("create-submit");
    if (title) title.textContent = editing ? "Edit session" : "New manual backtest";
    if (submit) {
      submit.disabled = false;
      submit.textContent = editing ? "Save" : "Create session";
    }
    S.createFetching = false;
    hideCreatingOverlay(true);
    var form = $("create-form");
    if (form && !editing) form.reset();
    clearCreateImport();
    var err = $("create-error");
    if (err) err.textContent = "";
    fillSymbolOptions();
    fillLayoutOptions();
    if (editing) fillEditForm(editing);
    else layoutEval("create");
    markBalanceButtons();
    renderDatasetLibrary();
    restoreDatabentoForm();
    var name = $("create-name");
    if (name && name.focus) name.focus();
  }

  function submitCreate(event) {
    event.preventDefault();
    var fromFetch = !!(event && event.fromFetch);
    if (window.tscNativeReplay && !fromFetch && S.formMode !== 'edit' && sourceTab() === 'databento') { startNativeDatabento(); return; }
    var gateApi = dbApi();
    var action = "submit";
    if (gateApi && gateApi.createAction) {
      action = gateApi.createAction({
        dbBusy: !!S.dbBusy,
        fromFetch: fromFetch,
        autoFetch: S.formMode !== "edit" && shouldAutoFetchDatabento()
      });
    } else if (S.dbBusy && !fromFetch) action = "ignore";
    else if (!fromFetch && S.formMode !== "edit" && shouldAutoFetchDatabento()) action = "fetch";
    if (action === "ignore") return;
    var err = $("create-error");
    if (action === "fetch") {
      var gate = databentoFormErrors();
      if (gate.errors.length) {
        if (err) err.textContent = gate.errors[0];
        showCreateFoot(gate.errors[0]);
        hideCreatingOverlay(true);
        return;
      }
      if (err) err.textContent = "";
      showCreateFoot("");
      beginCreateFetch();
      startDatabento();
      return;
    }
    var fields = readCreateForm();
    if (fields.errors.length) {
      if (err) err.textContent = fields.errors[0];
      showCreateFoot(fields.errors[0]);
      hideCreatingOverlay(true);
      return;
    }
    showCreateFoot("");
    if (err) err.textContent = "";
    if (S.formMode === "edit") {
      saveEdit(fields);
      return;
    }
    showCreatingOverlay("Opening session…");
    var source = fields.layoutId ? sessionById(fields.layoutId) : null;
    var session = buildSession(fields, source);
    if (session._applyLayout) {
      applySavedLayout(session._applyLayout);
      delete session._applyLayout;
    }
    var launch = function (rows) {
      S.datasets = rows || S.datasets || [];
      if (!session.datasetId) {
        var match = matchDataset(S.datasets, session.symbol);
        if (match) session.datasetId = match.id;
      }
      rememberSession(session);
      launchSession(session, true);
    };
    var start = function () {
      store.listDatasets().then(launch).catch(function () { launch(S.datasets); });
    };
    if (fields.dataset && (fields.dataset.metaOnly || fields.dataset.partial)) {
      session.datasetId = fields.dataset.id;
      if (fields.dataset.partial && fields.dataset.bars && fields.dataset.bars.length && !fields.dataset.metaOnly) {
        session._barsReady = fields.dataset;
      }
      start();
      return;
    }
    if (fields.dataset) {
      session.datasetId = fields.dataset.id;
      store.putDataset(fields.dataset).then(start).catch(start);
      return;
    }
    start();
  }

  function renameSession(id, name) {
    var next = String(name || "").trim().slice(0, 80);
    if (!next) return;
    if (id === S.sessionId) {
      S.sessionName = next;
      setField("session-name", next);
      renderSessionTitle();
      saveSession();
    }
    patchSession(id, function (session) {
      session.name = next;
      session.updatedAt = new Date().toISOString();
    });
    renderHome();
    renderSessions();
  }

  function duplicateStored(session) {
    if (!session) return;
    var copy = JSON.parse(JSON.stringify(session));
    copy.id = uid("sess");
    copy.name = ((session.name || "Session") + " copy").slice(0, 80);
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = copy.createdAt;
    copy.last_opened_at = "";
    copy.replayMs = 0;
    if (copy.summary) copy.summary.replayMs = 0;
    var book = store.readSessions();
    book.sessions.push(copy);
    if (book.sessions.length > 40) book.sessions = book.sessions.slice(book.sessions.length - 40);
    store.writeSessions(book);
    renderHome();
    renderSessions();
  }

  function setStoredStatus(id, status) {
    var next = status === "completed" ? "completed" : "active";
    if (id === S.sessionId) {
      S.status = next;
      saveSession();
    }
    patchSession(id, function (session) {
      session.status = next;
      session.updatedAt = new Date().toISOString();
    });
    renderHome();
    renderSessions();
  }

  function deleteStored(ids) {
    var drop = {};
    ids.forEach(function (id) { drop[String(id)] = true; });
    if (S.saveTimer) {
      clearTimeout(S.saveTimer);
      S.saveTimer = null;
    }
    if (drop[String(S.sessionId)]) {
      S.sessionId = "";
      S.meta = null;
      S.bars = [];
      S.painted = [];
      S.waitingSession = null;
      S.awaitingData = false;
      resetEngine();
    }
    ids.forEach(function (id) { S.picked.delete(id); });
    closeSessionMenu();
    if (store.removeSessions) store.removeSessions(ids);
    else {
      var book = store.readSessions();
      book.sessions = book.sessions.filter(function (session) { return !drop[String(session.id)]; });
      if (drop[String(book.activeId)]) {
        book.activeId = book.sessions.length ? String(book.sessions[book.sessions.length - 1].id) : "";
      }
      store.writeSessions(book);
    }
    renderHome();
    renderSessions();
  }

  function openSessionMenu(id, anchor) {
    var session = sessionById(id);
    var menu = $("session-menu");
    if (!session || !menu || !anchor) return;
    S.menuFor = id;
    var toggle = $("menu-toggle");
    if (toggle) toggle.textContent = sessionStatusOf(session) === "completed" ? "Reopen" : "Mark complete";
    document.querySelectorAll(".bt-more[aria-expanded='true']").forEach(function (btn) {
      btn.setAttribute("aria-expanded", "false");
    });
    anchor.setAttribute("aria-expanded", "true");
    menu.hidden = false;
    var rect = anchor.getBoundingClientRect();
    var width = menu.offsetWidth || 180;
    var left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    var top = rect.bottom + 4;
    if (top + 320 > window.innerHeight) top = Math.max(8, rect.top - 4 - menu.offsetHeight);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
  }

  function dbApi() {
    return window.TscDatabento || null;
  }

  function readDbKey() {
    if (window.tscNativeReplay) return '';
    if (store && store.readDatabentoApiKey) return store.readDatabentoApiKey();
    var api = dbApi();
    if (!api) return "";
    try {
      var value = localStorage.getItem(api.KEY_STORAGE) || "";
      return value.indexOf("db-") === 0 ? value : "";
    } catch (err) { return ""; }
  }

  function persistDbKey(key) {
    if (window.tscNativeReplay) return '';
    var next = String(key || "").trim();
    if (next.indexOf("db-") === 0) {
      if (store && store.saveDatabentoApiKey) store.saveDatabentoApiKey(next);
      else {
        try { localStorage.setItem(dbApi().KEY_STORAGE, next); } catch (err) { /* private mode */ }
      }
    } else if (store && store.clearDatabentoApiKey) store.clearDatabentoApiKey();
    else {
      try { if (dbApi()) localStorage.removeItem(dbApi().KEY_STORAGE); } catch (err2) { /* private mode */ }
    }
    if ($("db-key") && document.activeElement !== $("db-key")) $("db-key").value = readDbKey();
    syncSwitchKeyForm();
    var dialog = $("symbol-dialog");
    if (dialog && dialog.open) refreshSwitchQuote();
    return readDbKey();
  }

  function syncSwitchKeyForm() {
    var box = $("switch-key");
    if (!box) return;
    box.hidden = !!readDbKey();
  }

  function saveSwitchKey() {
    var input = $("switch-db-key");
    var key = input ? input.value.trim() : "";
    var status = $("switch-key-status");
    if (key.indexOf("db-") !== 0) {
      if (status) status.textContent = "Databento API keys start with db-.";
      return;
    }
    var btn = $("switch-key-save");
    if (btn) btn.disabled = true;
    if (status) status.textContent = "Checking key…";
    dbPost("validate", key).then(function (data) {
      if (!data || data.valid !== true) throw new Error("That key was not accepted.");
      if (btn) btn.disabled = false;
      if (input) input.value = "";
      if (status) status.textContent = "";
      persistDbKey(key);
      setSwitchError("");
      setKeyStatus(store.isSignedIn && store.isSignedIn() ? "Saved on this device and your account." : "Saved on this device.", false);
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      if (status) status.textContent = err && err.message ? err.message : "Could not verify that key.";
    });
  }

  function activeDbKey() {
    var api = dbApi();
    if (!api) return "";
    var typed = $("db-key") ? $("db-key").value.trim() : "";
    if (typed.indexOf("db-") === 0) {
      if (typed !== readDbKey()) persistDbKey(typed);
      return typed;
    }
    var saved = readDbKey();
    return saved.indexOf("db-") === 0 ? saved : "";
  }

  function sourceTab() {
    var selected = document.querySelector(".bt-source-tabs [aria-selected='true']");
    return selected ? selected.getAttribute("data-source-tab") : "";
  }

  function databentoFetchReady() {
    if (sourceTab() !== "databento") return false;
    var sel = databentoSelection();
    return !!(sel && !rangeIsLoaded(sel));
  }

  function shouldAutoFetchDatabento() {
    if (S.formMode === "edit" || !databentoFetchReady()) return false;
    return databentoFormErrors().errors.length === 0;
  }

  function beginCreateFetch() {
    S.createFetching = true;
    showCreatingOverlay("Loading saved data…");
    var btn = $("create-submit");
    if (!btn) return;
    btn.disabled = true;
    btn.textContent = "Fetching & creating...";
  }

  function finishCreateFetching() {
    if (!S.createFetching) return;
    S.createFetching = false;
    var btn = $("create-submit");
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = S.formMode === "edit" ? "Save" : "Create session";
  }

  function setKeyStatus(text, bad) {
    var el = $("db-key-status");
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("is-bad", !!bad);
  }

  function setDbError(text) {
    var el = $("db-error");
    if (el) el.textContent = text || "";
  }

  function setReuse(on) {
    var el = $("db-reuse");
    var api = dbApi();
    if (!el || !api) return;
    el.hidden = !on;
    el.textContent = on ? api.REUSE_NOTICE : "";
  }

  function setCost(text, hide) {
    var el = $("db-cost");
    if (!el) return;
    el.hidden = !!hide || !text;
    el.textContent = text || "";
    var price = !!text && text.indexOf("Estimated cost:") !== -1;
    el.classList.toggle("is-price", price);
    el.classList.toggle("is-gap", price && text.indexOf("Reusing saved data") === 0);
  }

  function setFetchBusy(busy, label) {
    var btn = $("db-fetch");
    if (!btn) return;
    btn.disabled = !!busy;
    btn.textContent = label || "Fetching…";
  }

  function hideSuggest() {
    var list = $("db-suggest");
    var input = $("db-symbol");
    if (list) list.hidden = true;
    if (input) input.setAttribute("aria-expanded", "false");
  }

  function renderDbMap(root) {
    var el = $("db-map");
    if (!el) return;
    if (!root) {
      el.textContent = "Type a CME root such as MNQ, ES, or CL. It maps to the GLBX.MDP3 continuous front month.";
      return;
    }
    el.textContent = "GLBX.MDP3 · " + root + ".v.0 · continuous · ohlcv-1m";
  }

  function renderSuggest(query) {
    var list = $("db-suggest");
    var input = $("db-symbol");
    var api = dbApi();
    if (!list || !input || !api) return;
    var items = api.suggestions(query);
    if (!items.length) {
      list.hidden = true;
      list.innerHTML = "";
      input.setAttribute("aria-expanded", "false");
      return;
    }
    list.innerHTML = items.map(function (item) {
      return "<li role=\"presentation\"><button type=\"button\" role=\"option\" data-root=\"" + esc(item.root) + "\">" +
        "<span class=\"bt-db-root\">" + esc(item.root) + "</span>" +
        "<span class=\"bt-db-name\">" + esc(item.name) + "</span>" +
        "<span class=\"bt-db-cont\">" + esc(item.root) + ".v.0</span>" +
        "</button></li>";
    }).join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function renderDbWarning() {
    var el = $("db-warn");
    var api = dbApi();
    if (!el || !api) return;
    var remaining = api.readCredits(localStorage);
    var cost = S.dbCover ? 0 : S.dbCost;
    var state = api.warningState(remaining, cost);
    el.classList.toggle("is-over", !!state.exceeds);
    if (!state.show) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    var bits = ["Low Databento credit."];
    if (state.low) bits.push("Estimated remaining is " + api.formatUsd(remaining) + ", under $15.00.");
    if (state.exceeds) bits.push("This request is " + api.formatUsd(cost) + ", which is more than the " + api.formatUsd(remaining) + " you have left.");
    bits.push("Databento starts billing once the $125 free credits run out.");
    el.textContent = bits.join(" ");
    el.hidden = false;
  }

  var creditSync = { userId: "", client: null, timer: 0, pulling: false };

  function pushCreditRecord(record) {
    if (!creditSync.client || !creditSync.userId || !record || creditSync.pulling) return;
    var api = dbApi();
    if (!api || !api.creditRow) return;
    var row = api.creditRow(creditSync.userId, record);
    Promise.resolve(creditSync.client.from("user_settings").upsert([row], { onConflict: "user_id,id" })).catch(function () { /* stay on the local balance */ });
  }

  function queueCreditPush() {
    clearTimeout(creditSync.timer);
    creditSync.timer = setTimeout(function () {
      var api = dbApi();
      if (!api || !api.creditRecord) return;
      pushCreditRecord(api.creditRecord(localStorage));
    }, 400);
  }

  function pullCredits() {
    var api = dbApi();
    if (!creditSync.client || !creditSync.userId || !api || !api.mergeCredits) return;
    creditSync.pulling = true;
    Promise.resolve(creditSync.client.from("user_settings").select("payload,updated_at").eq("user_id", creditSync.userId).eq("id", "databento-credits").limit(1)).then(function (result) {
      creditSync.pulling = false;
      if (!result || result.error) return;
      var row = result.data && result.data[0];
      var remote = null;
      if (row && row.payload && row.payload.balance != null && row.payload.balance !== "") {
        remote = {
          balance: Number(row.payload.balance),
          updatedAt: row.payload.updatedAt || row.updated_at || ""
        };
      }
      var merged = api.mergeCredits(api.creditRecord(localStorage), remote);
      if (merged.apply) {
        api.writeCredits(localStorage, merged.balance, merged.updatedAt);
        var input = $("db-credits");
        if (input && document.activeElement !== input) input.value = Number(merged.balance).toFixed(2);
        renderDbWarning();
      }
      if (merged.push) pushCreditRecord({ balance: merged.balance, updatedAt: merged.updatedAt });
    }).catch(function () { creditSync.pulling = false; });
  }

  function onCreditAuth(event) {
    var detail = event && event.detail ? event.detail : {};
    var user = detail.user || null;
    creditSync.client = detail.client || creditSync.client;
    creditSync.userId = user && user.id ? String(user.id) : "";
    if (!creditSync.userId) return;
    pullCredits();
  }

  function spendCredits(cost) {
    var api = dbApi();
    if (!api || !isFinite(Number(cost))) return;
    var next = api.writeCredits(localStorage, api.readCredits(localStorage) - Number(cost));
    var input = $("db-credits");
    if (input && document.activeElement !== input) input.value = next.toFixed(2);
    renderDbWarning();
    pushCreditRecord(api.creditRecord(localStorage));
  }

  function setDataSource(name) {
    ["databento", "csv", "saved"].forEach(function (id) {
      var tab = $("src-tab-" + id);
      var pane = $("src-pane-" + id);
      var on = id === name;
      if (tab) {
        tab.setAttribute("aria-selected", on ? "true" : "false");
        tab.tabIndex = on ? 0 : -1;
      }
      if (pane) pane.hidden = !on;
    });
    if (name === "saved") renderDatasetLibrary();
  }

  function dbPost(action, key, extra) {
    if (window.tscNativeReplay) return Promise.reject(new Error('Use native Databento in the local session form.'));
    var api = dbApi();
    var payload = { action: action };
    if (extra) Object.keys(extra).forEach(function (name) { payload[name] = extra[name]; });
    return fetch(api.PROXY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-databento-key": key
      },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.text().then(function (text) {
        if (action === "range") {
          if (!res.ok) {
            var message = "Databento could not download that range.";
            try {
              var parsed = JSON.parse(text);
              if (parsed && parsed.error) message = String(parsed.error);
            } catch (ignore) { /* HTML or empty */ }
            throw new Error(message);
          }
          return text;
        }
        var data = {};
        if (text) {
          try { data = JSON.parse(text); }
          catch (err) { data = {}; }
        }
        if (!res.ok || data.valid === false) throw new Error((data && data.error) || "Databento rejected that request.");
        return data;
      });
    });
  }

  function planKey(root, startDate, endDate, plan) {
    var gaps = (plan && plan.gaps ? plan.gaps : []).map(function (gap) {
      return gap.start + ".." + gap.end;
    }).join(",");
    return root + "|" + startDate + "|" + endDate + "|" + gaps;
  }

  function planFromLibrary(root, startDate, endDate) {
    var api = dbApi();
    var load = store.libraryDatasets ? store.libraryDatasets() : Promise.resolve([]);
    return load.then(function (rows) {
      var jobs = (rows || []).map(function (row) {
        if (!row || row.demo) return Promise.resolve(null);
        if (store.datasetCanReuse && !store.datasetCanReuse(row)) return Promise.resolve(null);
        var sym = api.rootOf(row.symbol) || api.rootOf(row.filename) || api.rootOf(row.name);
        if (sym !== root) return Promise.resolve(null);
        if (row.start != null && row.end != null && isFinite(Number(row.start)) && isFinite(Number(row.end))) {
          return Promise.resolve(row);
        }
        var get = store.getDataset ? store.getDataset(row.id) : Promise.resolve(null);
        return get.then(function (dataset) {
          if (!dataset || !dataset.bars || !dataset.bars.length) return null;
          return {
            id: row.id,
            symbol: row.symbol || dataset.symbol || "",
            filename: row.filename || dataset.name || "",
            name: dataset.name || row.filename || "",
            start: dataset.bars[0].t,
            end: dataset.bars[dataset.bars.length - 1].t,
            savedAt: row.savedAt || dataset.savedAt || "",
            storagePath: row.storagePath || "",
            onDevice: !!row.onDevice,
            demo: false
          };
        }).catch(function () { return null; });
      });
      return Promise.all(jobs).then(function (items) {
        return api.coveragePlan(items.filter(Boolean), root, startDate, endDate);
      });
    }).catch(function () {
      return { gaps: [{ start: startDate, end: endDate }], covers: [] };
    });
  }

  function showGapCost(plan, cost) {
    var api = dbApi();
    S.dbCover = null;
    S.dbCost = cost;
    var text = plan.covers.length
      ? api.gapCostNotice(plan.gaps, cost)
      : "Estimated cost: " + api.formatUsd(cost);
    setReuse(false);
    setCost(text, false);
    renderDbWarning();
  }

  function scheduleDbQuote() {
    clearTimeout(S.dbCostTimer);
    if (window.tscNativeReplay) { setDbError(''); return; }
    showCreateFoot("");
    var fetchBtn = $("db-fetch");
    if (fetchBtn) fetchBtn.classList.remove("is-attention");
    S.dbCostTimer = setTimeout(refreshDbQuote, 400);
  }

  function refreshDbQuote() {
    if (window.tscNativeReplay) return;
    var api = dbApi();
    if (!api || !$("db-symbol") || S.dbBusy) return;
    var gen = (S.dbGen || 0) + 1;
    S.dbGen = gen;
    var root = api.rootOf($("db-symbol").value);
    var start = $("db-start") ? $("db-start").value : "";
    var end = $("db-end") ? $("db-end").value : "";
    S.dbCover = null;
    S.dbCost = null;
    S.dbQuoteKey = "";
    S.dbPlan = null;
    renderDbMap(root);
    setReuse(false);
    setCost("", true);
    renderDbWarning();
    if (!root || !api.validDate(start) || !api.validDate(end)) return;
    if (start > todayIso() || end > todayIso()) {
      setDbError("Dates cannot be in the future.");
      return;
    }
    if (end < start) {
      setDbError("End date must be on or after the start date.");
      return;
    }
    setDbError("");
    setCost("Checking your saved library…", false);
    planFromLibrary(root, start, end).then(function (plan) {
      if (gen !== S.dbGen || S.dbBusy) return;
      if (!plan.gaps.length) {
        S.dbCover = plan.covers[0] || { id: "merged" };
        S.dbCost = 0;
        S.dbQuoteKey = planKey(root, start, end, plan);
        rememberDbPlan(root, start, end, plan);
        setCost("", true);
        setReuse(true);
        renderDbWarning();
        return;
      }
      var key = readDbKey();
      if (!key) {
        setCost("Save your Databento API key to preview the cost.", false);
        renderDbWarning();
        return;
      }
      setCost("Checking cost…", false);
      return quoteGapCost(root, start, end, plan, key).then(function (cost) {
        if (gen !== S.dbGen || S.dbBusy) return;
        S.dbQuoteKey = planKey(root, start, end, plan);
        rememberDbPlan(root, start, end, plan);
        showGapCost(plan, cost);
      });
    }).catch(function (err) {
      if (gen !== S.dbGen || S.dbBusy) return;
      S.dbCost = null;
      setCost("", true);
      setDbError(err && err.message ? err.message : "Could not check the Databento cost.");
      renderDbWarning();
    });
  }

  function chooseRoot(root) {
    var input = $("db-symbol");
    if (input) input.value = root;
    hideSuggest();
    renderDbMap(root);
    scheduleDbQuote();
  }

  function databentoFormErrors() {
    var api = dbApi();
    var errors = [];
    var name = $("create-name").value.trim();
    var balanceRaw = $("create-balance").value.trim();
    var balance = Number(balanceRaw);
    var root = api ? api.rootOf($("db-symbol").value) : "";
    var start = $("db-start").value;
    var end = $("db-end").value;
    if (!name) errors.push("Session name is required.");
    else if (name.length > 80) errors.push("Session name must be 80 characters or fewer.");
    if (!balanceRaw || !isFinite(balance) || balance <= 0) errors.push("Start balance is required.");
    if (!root) errors.push("Enter a CME root symbol such as MNQ.");
    if (!api || !api.validDate(start) || !api.validDate(end)) errors.push("Choose a start and end date.");
    else if (start > todayIso() || end > todayIso()) errors.push("Dates cannot be in the future.");
    else if (end < start) errors.push("End date must be on or after the start date.");
    var evalFields = readCreateEval();
    (evalFields.errors || []).forEach(function (message) { errors.push(message); });
    return { errors: errors, name: name, root: root, start: start, end: end, balance: balance };
  }

  function armDatabentoSession(dataset, form, label) {
    setFetchStage("open", dataset && dataset.bars ? dataset.bars.length : 0);
    S.createBusy = false;
    S.createData = {
      ready: true,
      symbol: form.root,
      start: Date.parse(form.start + "T00:00:00Z"),
      end: Date.parse(form.end + "T23:59:00Z"),
      dataset: dataset,
      barCount: dataset.barCount || (dataset.bars ? dataset.bars.length : 0),
      label: label || "Databento"
    };
    renderCreateSummary(S.createData);
    S.dbBusy = false;
    finishCreateFetching();
    submitCreate({ preventDefault: function () {}, fromFetch: true });
    var createErr = $("create-error");
      if (createErr && createErr.textContent) {
      S.dbBusy = false;
      setFetchBusy(false);
      finishCreateFetching();
      hideCreatingOverlay(true);
      setDbError(createErr.textContent);
      return false;
    }
    return true;
  }

  function quoteGapCost(root, start, end, plan, key) {
    var api = dbApi();
    var id = planKey(root, start, end, plan);
    if (S.dbQuoteKey === id && S.dbCost != null && isFinite(Number(S.dbCost))) return Promise.resolve(S.dbCost);
    return Promise.all(plan.gaps.map(function (gap) {
      return dbPost("cost", key, api.rangeQuery(root, gap.start, gap.end)).then(function (data) {
        var cost = Number(data && data.costUsd);
        if (!isFinite(cost) || cost < 0) throw new Error("Databento did not return a cost.");
        return cost;
      });
    })).then(function (parts) {
      var sum = 0;
      parts.forEach(function (n) { sum += n; });
      return Math.round(sum * 100) / 100;
    });
  }

  function parseCsvBars(csv, root) {
    var text = String(csv || "");
    if (text.indexOf("ts_event") === -1) return Promise.reject(new Error("Databento returned no bars for that range."));
    return new Promise(function (resolve, reject) {
      parseBars(text, { symbol: root + ".v.0" }, function (err, result) {
        if (err || !result) {
          reject(new Error("Could not parse the Databento file."));
          return;
        }
        if (!result.ok || !result.bars || !result.bars.length) {
          reject(new Error(result.errors && result.errors[0] ? result.errors[0] : "Databento returned no bars for that range."));
          return;
        }
        resolve(result);
      });
    });
  }

  function loadSavedSets(covers, form) {
    var usable = (covers || []).filter(function (row) {
      return !(store.datasetAvailability && store.datasetAvailability(row) === "other");
    });
    var start = form && form.start ? Date.parse(form.start + "T00:00:00Z") : NaN;
    var end = form && form.end ? Date.parse(form.end + "T23:59:00Z") : NaN;
    return Promise.all(usable.map(function (row) {
      var barMs = Number(row.barMs) || 60000;
      var load;
      if (store.loadDatasetRange && isFinite(start) && isFinite(end)) {
        var pad = windowPad();
        load = store.loadDatasetRange(row.id, start - pad.before * barMs, end);
      } else {
        load = store.ensureDataset ? store.ensureDataset(row.id) : store.getDataset(row.id);
      }
      return Promise.resolve(load).then(function (dataset) {
        if (!dataset || !dataset.bars || !dataset.bars.length) {
          throw new Error("That saved dataset could not be opened.");
        }
        return dataset;
      });
    }));
  }

  function saveMergedSession(savedSets, parsed, form, cost) {
    var api = dbApi();
    var groups = [];
    var barMs = null;
    (savedSets || []).forEach(function (dataset) {
      groups.push(dataset.bars);
      if (!barMs && dataset.barMs) barMs = dataset.barMs;
    });
    (parsed || []).forEach(function (result) {
      groups.push(result.bars);
      if (!barMs && result.barMs) barMs = result.barMs;
    });
    var bars = api.mergeBars(groups);
    if (bars.length < 2) return Promise.reject(new Error("Need at least two bars."));
    var fileName = api.mergedFilename(form.root, bars[0].t, bars[bars.length - 1].t);
    if (!fileName) fileName = form.root + ".v.0 " + form.start + " to " + form.end + ".csv";
    var dataset = {
      id: datasetId(fileName, { bars: bars }, form.root),
      name: fileName,
      symbol: form.root,
      source: "databento",
      barMs: barMs,
      bars: bars,
      demo: false,
      savedAt: new Date().toISOString()
    };
    S.createBytes = null;
    S.createFileName = fileName;
    return publishParsed(dataset, null, null).then(function (saved) {
      if (saved && saved.reused && (!saved.dataset || !saved.dataset.bars || saved.dataset.metaOnly)) {
        watchDatasetSync(saved);
        return openSavedCover(saved.meta || saved.dataset || { id: dataset.id, barMs: dataset.barMs }, form);
      }
      var next = (saved && saved.dataset && saved.dataset.bars && saved.dataset.bars.length) ? saved.dataset : dataset;
      if (saved && saved.quota) setCreateQuota(quotaText(saved));
      if (cost > 0) spendCredits(cost);
      watchDatasetSync(saved);
      var label = cost > 0 ? "Databento" : "Saved dataset";
      setFetchStage("ready", next.bars ? next.bars.length : bars.length);
      if (!armDatabentoSession(next, form, label)) {
        throw new Error(($("db-error") && $("db-error").textContent) || "Could not start the session.");
      }
      return next;
    }).catch(function (err) {
      if (err && err.message) throw err;
      throw new Error("Could not save that dataset in this browser.");
    });
  }

  function openSavedCover(cover, form) {
    var start = Date.parse(form.start + "T00:00:00Z");
    var pad = windowPad();
    var load = store.ensureDatasetSlice
      ? store.ensureDatasetSlice(cover.id, start, pad.before, pad.after)
      : loadSavedSets([cover], form).then(function (sets) { return sets[0]; });
    return Promise.resolve(load).then(function (dataset) {
      if (!dataset || !dataset.bars || dataset.bars.length < 2) throw new Error("That saved dataset could not be opened.");
      dataset.partial = dataset.barCount > dataset.bars.length || dataset.partial === true;
      dataset.alignCursor = true;
      S.dbCover = cover;
      S.dbCost = 0;
      setReuse(true);
      setCost("", true);
      renderDbWarning();
      setFetchBusy(true, "Starting…");
      setFetchStage("ready", dataset.barCount || dataset.bars.length);
      if (!armDatabentoSession(dataset, form, "Saved dataset")) {
        throw new Error(($("db-error") && $("db-error").textContent) || "Could not start the session.");
      }
    });
  }

  function openMergedReuse(covers, form) {
    S.dbCover = covers[0] || { id: "merged" };
    S.dbCost = 0;
    setReuse(true);
    setCost("", true);
    renderDbWarning();
    setFetchBusy(true, "Starting…");
    return loadSavedSets(covers, form).then(function (sets) {
      return saveMergedSession(sets, [], form, 0);
    });
  }

  function fetchGapCsvs(root, gaps, key) {
    var api = dbApi();
    var csvs = [];
    return gaps.reduce(function (chain, gap) {
      return chain.then(function () {
        return dbPost("range", key, api.rangeQuery(root, gap.start, gap.end)).then(function (csv) {
          csvs.push(csv);
        });
      });
    }, Promise.resolve()).then(function () { return csvs; });
  }

  var FETCH_STAGES = [
    { id: "check", label: "Checking saved data" },
    { id: "request", label: "Fetching bars from Databento" },
    { id: "merge", label: "Merging saved data" },
    { id: "save", label: "Saving" },
    { id: "open", label: "Opening session..." }
  ];
  var FETCH_NEED_TEXT = "This date range isn't saved on this device yet. Create session downloads it.";
  var FETCH_SAVED_TEXT = "This range is already saved on this device. Create session opens it.";
  var fetchUi = { mode: "", stage: "", started: 0, timer: null, bars: 0, error: "", symbol: "", start: "", end: "", saved: "", missing: "", skip: {} };

  function rememberDbPlan(root, start, end, plan) {
    S.dbPlan = {
      root: root,
      start: start,
      end: end,
      gaps: (plan && plan.gaps) || [],
      covers: (plan && plan.covers) || []
    };
  }

  function isoDay(value) {
    if (value == null || value === "") return "";
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
    var n = Number(value);
    if (!isFinite(n)) return "";
    var d = new Date(n);
    if (!isFinite(d.getTime())) return "";
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

  function showCreateFoot(text) {
    var note = $("create-fetch-need");
    if (!note) return;
    note.hidden = !text;
    note.textContent = text || "";
  }

  function stopFetchClock() {
    if (fetchUi.timer) {
      clearInterval(fetchUi.timer);
      fetchUi.timer = null;
    }
  }

  function elapsedLabel() {
    var ms = fetchUi.started ? Math.max(0, Date.now() - fetchUi.started) : 0;
    var total = Math.floor(ms / 1000);
    var min = Math.floor(total / 60);
    var sec = total % 60;
    return min + ":" + (sec < 10 ? "0" : "") + sec;
  }

  var CREATE_LINES = {
    check: "Loading saved data…",
    request: "Fetching bars from Databento…",
    merge: "Merging saved data…",
    save: "Merging saved data…",
    open: "Opening session…"
  };

  function showCreatingOverlay(line, titleText) {
    var overlay = $("create-overlay");
    if (!overlay) return;
    overlay.classList.remove("is-out");
    overlay.hidden = false;
    var title = $("create-overlay-title");
    if (title) title.textContent = titleText || "Creating session";
    var note = $("create-overlay-line");
    if (note && line) note.textContent = line;
    document.body.classList.add("bt-creating");
  }

  function showOpeningOverlay(session) {
    var name = session && session.name ? session.name : "Replay";
    showCreatingOverlay(name, "Opening session");
  }

  function hideCreatingOverlay(immediate) {
    var overlay = $("create-overlay");
    if (!overlay || overlay.hidden) {
      document.body.classList.remove("bt-creating");
      return;
    }
    if (immediate) {
      overlay.classList.remove("is-out");
      overlay.hidden = true;
      document.body.classList.remove("bt-creating");
      return;
    }
    overlay.classList.add("is-out");
    setTimeout(function () {
      if (!overlay.classList.contains("is-out")) return;
      overlay.hidden = true;
      overlay.classList.remove("is-out");
      document.body.classList.remove("bt-creating");
    }, 200);
  }

  function hideFetchLive() {
    stopFetchClock();
    fetchUi.mode = "";
  }

  function paintFetchLive() {
    if (S.view === "replay") {
      stopFetchClock();
      return;
    }
    if (fetchUi.mode === "need" || fetchUi.mode === "error" || !fetchUi.mode) return;
    var line = CREATE_LINES[fetchUi.stage] || "Loading saved data…";
    if (fetchUi.stage === "open" || fetchUi.mode === "ready") line = "Opening session…";
    showCreatingOverlay(line);
  }

  function openFetchRun(form) {
    stopFetchClock();
    fetchUi.mode = "run";
    fetchUi.stage = "check";
    fetchUi.started = Date.now();
    fetchUi.bars = 0;
    fetchUi.error = "";
    fetchUi.symbol = form.root;
    fetchUi.start = form.start;
    fetchUi.end = form.end;
    fetchUi.saved = "";
    fetchUi.missing = "";
    fetchUi.skip = {};
    paintFetchLive();
    fetchUi.timer = setInterval(paintFetchLive, 1000);
  }

  function describeFetchPlan(form, plan) {
    var saved = [];
    (plan && plan.covers ? plan.covers : []).forEach(function (row) {
      var a = isoDay(row && row.start);
      var b = isoDay(row && row.end);
      if (a && b) saved.push(a + " → " + b);
    });
    var missing = (plan && plan.gaps ? plan.gaps : []).map(function (gap) {
      return gap.start + " → " + gap.end;
    });
    fetchUi.symbol = form.root;
    fetchUi.start = form.start;
    fetchUi.end = form.end;
    fetchUi.saved = saved.join(", ");
    fetchUi.missing = missing.join(", ");
    if (!plan || !plan.gaps || !plan.gaps.length) fetchUi.skip = { request: true };
    paintFetchLive();
  }

  function setFetchStage(id, bars) {
    if (id === "ready") id = "open";
    fetchUi.stage = id;
    if (bars) fetchUi.bars = bars;
    if (fetchUi.mode !== "error") fetchUi.mode = "run";
    paintFetchLive();
  }

  function failFetchLive(message) {
    fetchUi.mode = "error";
    fetchUi.error = message || "Databento could not start that session.";
    stopFetchClock();
    hideCreatingOverlay(true);
    var err = $("create-error");
    if (err) err.textContent = fetchUi.error;
  }

  function pointAtFetch() {
    var btn = $("db-fetch");
    if (!btn) return;
    btn.classList.add("is-attention");
    var reduce = false;
    try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (err) { reduce = false; }
    if (btn.scrollIntoView) btn.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    clearTimeout(S.fetchAttention);
    S.fetchAttention = setTimeout(function () { btn.classList.remove("is-attention"); }, 2600);
  }

  function showRangeNotice(sel, plan, saved) {
    fetchUi.mode = "need";
    fetchUi.stage = "";
    fetchUi.error = "";
    fetchUi.symbol = sel.root;
    fetchUi.start = sel.start;
    fetchUi.end = sel.end;
    describeFetchPlan(sel, plan || { gaps: [], covers: [] });
    fetchUi.mode = "need";
    stopFetchClock();
    var text = saved ? FETCH_SAVED_TEXT : FETCH_NEED_TEXT;
    if (!saved && plan && plan.gaps && plan.gaps.length) {
      text = "This date range isn't saved on this device yet (" + plan.gaps.map(function (gap) {
        return gap.start + " → " + gap.end;
      }).join(", ") + "). Create session downloads it.";
    }
    showCreateFoot(text);
    var err = $("create-error");
    if (err) err.textContent = text;
    hideCreatingOverlay(true);
    pointAtFetch();
  }

  function databentoSelection() {
    var selected = document.querySelector(".bt-source-tabs [aria-selected='true']");
    if (!selected || selected.getAttribute("data-source-tab") !== "databento") return null;
    var api = dbApi();
    if (!api || !$("db-symbol")) return null;
    var root = api.rootOf($("db-symbol").value);
    var start = $("db-start") ? $("db-start").value : "";
    var end = $("db-end") ? $("db-end").value : "";
    if (!root || !api.validDate(start) || !api.validDate(end)) return null;
    if (start > todayIso() || end > todayIso() || end < start) return null;
    return { root: root, start: start, end: end };
  }

  function rangeIsLoaded(sel) {
    var data = S.createData;
    if (!sel || !data || !data.ready || data.symbol !== sel.root) return false;
    return data.start === Date.parse(sel.start + "T00:00:00Z") && data.end === Date.parse(sel.end + "T23:59:00Z");
  }

  function explainUnfetched(sel) {
    var plan = S.dbPlan;
    if (plan && plan.root === sel.root && plan.start === sel.start && plan.end === sel.end) {
      showRangeNotice(sel, plan, !(plan.gaps && plan.gaps.length));
      return;
    }
    fetchUi.mode = "run";
    fetchUi.stage = "check";
    fetchUi.started = Date.now();
    fetchUi.error = "";
    fetchUi.symbol = sel.root;
    fetchUi.start = sel.start;
    fetchUi.end = sel.end;
    fetchUi.saved = "";
    fetchUi.missing = "";
    fetchUi.skip = {};
    fetchUi.bars = 0;
    paintFetchLive();
    showCreatingOverlay("Loading saved data…");
    showCreateFoot("Checking whether this date range is saved on this device…");
    var gen = (S.fetchNeedGen || 0) + 1;
    S.fetchNeedGen = gen;
    planFromLibrary(sel.root, sel.start, sel.end).then(function (next) {
      if (gen !== S.fetchNeedGen) return;
      rememberDbPlan(sel.root, sel.start, sel.end, next);
      showRangeNotice(sel, next, !(next.gaps && next.gaps.length));
    }).catch(function () {
      if (gen !== S.fetchNeedGen) return;
      showRangeNotice(sel, { gaps: [{ start: sel.start, end: sel.end }], covers: [] }, false);
    });
  }

  function startDatabento() {
    if (window.tscNativeReplay) { startNativeDatabento(); return; }
    if (S.dbBusy || !dbApi()) {
      if (!S.dbBusy) {
        finishCreateFetching();
        hideCreatingOverlay(true);
      }
      return;
    }
    var form = databentoFormErrors();
    if (form.errors.length) {
      setDbError(form.errors[0]);
      var createErr = $("create-error");
      if (createErr) createErr.textContent = form.errors[0];
      showCreateFoot(form.errors[0]);
      finishCreateFetching();
      hideCreatingOverlay(true);
      return;
    }
    setDbError("");
    var topErr = $("create-error");
    if (topErr) topErr.textContent = "";
    showCreateFoot("");
    var fetchBtn = $("db-fetch");
    if (fetchBtn) fetchBtn.classList.remove("is-attention");
    var key = activeDbKey();
    S.dbBusy = true;
    S.dbGen = (S.dbGen || 0) + 1;
    S.fetchNeedGen = (S.fetchNeedGen || 0) + 1;
    setFetchBusy(true, "Fetching…");
    openFetchRun(form);
    planFromLibrary(form.root, form.start, form.end).then(function (plan) {
      rememberDbPlan(form.root, form.start, form.end, plan);
      describeFetchPlan(form, plan);
      if (!plan.gaps.length) {
        setFetchStage("merge");
        if (plan.covers.length === 1) return openSavedCover(plan.covers[0], form);
        if (plan.covers.length > 1) {
          setFetchStage("save");
          return openMergedReuse(plan.covers, form);
        }
        throw new Error("That saved dataset could not be opened.");
      }
      if (!key) throw new Error("Verify and save your Databento API key first.");
      setFetchStage("request");
      return quoteGapCost(form.root, form.start, form.end, plan, key).then(function (cost) {
        S.dbQuoteKey = planKey(form.root, form.start, form.end, plan);
        showGapCost(plan, cost);
        return fetchGapCsvs(form.root, plan.gaps, key).then(function (csvs) {
          setFetchStage("merge");
          return Promise.all(csvs.map(function (csv) { return parseCsvBars(csv, form.root); })).then(function (parsed) {
            setFetchStage("save");
            return loadSavedSets(plan.covers, form).then(function (sets) {
              return saveMergedSession(sets, parsed, form, cost);
            });
          });
        });
      });
    }).catch(function (err) {
      S.dbBusy = false;
      setFetchBusy(false);
      finishCreateFetching();
      var message = err && err.message ? err.message : "Databento could not start that session.";
      setDbError(message);
      failFetchLive(message);
    });
  }

  function verifyDbKey() {
    if (window.tscNativeReplay) { window.tscNativeReplay.activate().then(renderNativeConnection).catch(function(e){setKeyStatus(e.message,true);}); return; }
    var input = $("db-key");
    var key = input ? input.value.trim() : "";
    if (key.indexOf("db-") !== 0) {
      setKeyStatus("Databento API keys start with db-.", true);
      return;
    }
    var btn = $("db-verify");
    if (btn) btn.disabled = true;
    setKeyStatus("Checking key…", false);
    dbPost("validate", key).then(function (data) {
      if (!data || data.valid !== true) throw new Error("That key was not accepted.");
      persistDbKey(key);
      if (btn) btn.disabled = false;
      setKeyStatus(store.isSignedIn && store.isSignedIn() ? "Saved on this device and your account." : "Saved on this device.", false);
      scheduleDbQuote();
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      setKeyStatus(err && err.message ? err.message : "Could not verify that key.", true);
    });
  }

  function clearDbKey() {
    if (window.tscNativeReplay) { window.tscNativeReplay.disconnect().then(renderNativeConnection).catch(function(e){setKeyStatus(e.message,true);}); return; }
    persistDbKey("");
    if ($("db-key")) $("db-key").value = "";
    setKeyStatus(store.isSignedIn && store.isSignedIn()
      ? "Disconnected. The key was removed from this browser and your account."
      : "Disconnected. The key was removed from this browser.", false);
    S.dbCost = null;
    S.dbQuoteKey = "";
    scheduleDbQuote();
  }

  function applyDbPreset(id) {
    var api = dbApi();
    if (!api) return;
    var range = api.presetRange(id, new Date());
    if (!range) return;
    if ($("db-start")) $("db-start").value = range.start;
    if ($("db-end")) $("db-end").value = range.end;
    document.querySelectorAll("[data-db-preset]").forEach(function (btn) {
      btn.classList.toggle("is-on", btn.getAttribute("data-db-preset") === id);
    });
    scheduleDbQuote();
  }

  function renderNativeConnection(status) {
    var connected = status && status.state === 'connected';
    if ($('db-verify')) { $('db-verify').textContent = connected ? 'Futures Data Connected ✓' : 'Activate Futures Data'; $('db-verify').disabled = connected; }
    if ($('db-clear')) $('db-clear').hidden = !connected && (!status || status.state !== 'unverified');
    setKeyStatus(connected ? 'Verified · API key stored in the operating system.' : (status && status.message) || 'Connect once. Your key and downloaded data stay on this computer.', false);
  }
  function startNativeDatabento() {
    if (S.dbBusy) return;
    var form = databentoFormErrors();
    var err = $('create-error');
    if (form.errors.length) {
      if (err) err.textContent = form.errors[0];
      setDbError(form.errors[0]); return;
    }
    if (err) err.textContent = '';
    setDbError('');
    S.dbBusy = true;
    var generation = S.dbGen = (S.dbGen || 0) + 1;
    beginCreateFetch();
    showCreatingOverlay('Connecting to desktop market data…');
    var current = function() { return generation === S.dbGen && S.view === 'create'; };
    function reset(message) {
      if (!current()) return;
      S.dbBusy = false; finishCreateFetching(); hideCreatingOverlay(true);
      setDbError(message || ''); showCreateFoot(message || '');
      if (err) err.textContent = message || '';
      window.tscNativeReplay.status().then(renderNativeConnection).catch(function(){});
    }
    window.tscNativeReplay.request({root:form.root,start:form.start,end:form.end}).then(function(result) {
      if (!current()) return;
      if (!result || result.cancelled) { reset(''); return; }
      showCreatingOverlay('Preparing local replay…');
      return parseCsvBars(result.csv, form.root).then(function(parsed) {
        if (!current()) return;
        return saveMergedSession([], [parsed], form, 0);
      });
    }).catch(function(e){ reset(e && e.message ? e.message : 'Could not create the local replay.'); });
  }

  function restoreDatabentoForm() {
    if (!$("src-pane-databento") || !dbApi()) return;
    clearTimeout(S.dbCostTimer);
    S.dbBusy = false;
    S.dbGen = (S.dbGen || 0) + 1;
    S.dbCover = null;
    S.dbCost = null;
    S.dbQuoteKey = "";
    setDataSource("databento");
    setFetchBusy(false);
    if (window.tscNativeReplay) {
      if ($('db-symbol') && !$('db-symbol').value) $('db-symbol').value = 'MNQ';
      if ($('db-start') && !$('db-start').value) $('db-start').value = new Date(Date.now() - 31*86400000).toISOString().slice(0,10);
      if ($('db-end') && !$('db-end').value) $('db-end').value = new Date(Date.now() - 2*86400000).toISOString().slice(0,10);
      setReuse(false); setCost('', true); setDbError(''); hideFetchLive(); showCreateFoot(''); hideSuggest();
      renderDbMap(dbApi().rootOf($('db-symbol').value));
      window.tscNativeReplay.status().then(renderNativeConnection).catch(function(e){setKeyStatus(e.message,true);});
      return;
    }
    var key = readDbKey();
    if ($("db-key")) $("db-key").value = key;
    setKeyStatus(key ? (store.isSignedIn && store.isSignedIn() ? "Saved on this device and your account." : "Saved on this device.") : "Paste your personal db- key, then verify it. Signed in, it also syncs to your other devices.", false);
    var credits = dbApi().readCredits(localStorage);
    if ($("db-credits")) $("db-credits").value = credits.toFixed(2);
    setReuse(false);
    setCost("", true);
    setDbError("");
    hideFetchLive();
    showCreateFoot("");
    hideSuggest();
    document.querySelectorAll("[data-db-preset]").forEach(function (btn) { btn.classList.remove("is-on"); });
    renderDbMap(dbApi().rootOf($("db-symbol") ? $("db-symbol").value : ""));
    renderDbWarning();
  }

  function bindDatabento() {
    if (!$("src-tab-databento") || !dbApi()) return;
    document.querySelectorAll("[data-source-tab]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        setDataSource(tab.getAttribute("data-source-tab"));
      });
    });
    if ($("db-verify")) $("db-verify").addEventListener("click", verifyDbKey);
    if ($("db-clear")) $("db-clear").addEventListener("click", clearDbKey);
    if ($("db-key")) {
      $("db-key").addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          verifyDbKey();
        }
      });
    }
    if ($("db-symbol")) {
      $("db-symbol").addEventListener("input", function () {
        renderSuggest(this.value);
        renderDbMap(dbApi().rootOf(this.value));
        scheduleDbQuote();
      });
      $("db-symbol").addEventListener("focus", function () { renderSuggest(this.value); });
      $("db-symbol").addEventListener("blur", function () { setTimeout(hideSuggest, 180); });
      $("db-symbol").addEventListener("keydown", function (event) {
        if (event.key === "Escape") hideSuggest();
        if (event.key === "Enter") {
          event.preventDefault();
          var list = $("db-suggest");
          var first = list && !list.hidden ? list.querySelector("[data-root]") : null;
          if (first) chooseRoot(first.getAttribute("data-root"));
          else scheduleDbQuote();
        }
      });
    }
    if ($("db-suggest")) {
      $("db-suggest").addEventListener("mousedown", function (event) {
        var btn = event.target.closest ? event.target.closest("[data-root]") : null;
        if (!btn) return;
        event.preventDefault();
        chooseRoot(btn.getAttribute("data-root"));
      });
    }
    ["db-start", "db-end"].forEach(function (id) {
      if (!$(id)) return;
      $(id).addEventListener("input", function () {
        document.querySelectorAll("[data-db-preset]").forEach(function (btn) { btn.classList.remove("is-on"); });
        scheduleDbQuote();
      });
      $(id).addEventListener("change", scheduleDbQuote);
    });
    document.querySelectorAll("[data-db-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () { applyDbPreset(btn.getAttribute("data-db-preset")); });
    });
    if ($("db-credits")) {
      var saveCredits = function () {
        var n = Number($("db-credits").value);
        if (!isFinite(n) || n < 0) return;
        var next = dbApi().writeCredits(localStorage, n);
        if (document.activeElement !== $("db-credits")) $("db-credits").value = next.toFixed(2);
        renderDbWarning();
        queueCreditPush();
      };
      $("db-credits").addEventListener("input", saveCredits);
      $("db-credits").addEventListener("change", function () {
        var n = Number(this.value);
        if (!isFinite(n) || n < 0) this.value = dbApi().readCredits(localStorage).toFixed(2);
        else this.value = dbApi().writeCredits(localStorage, n).toFixed(2);
        renderDbWarning();
        queueCreditPush();
      });
    }
  }

  function bindCreateFieldFocus() {
    var form = $("create-form");
    if (!form || form.getAttribute("data-focus-scroll") === "1") return;
    form.setAttribute("data-focus-scroll", "1");
    form.addEventListener("focusin", function (event) {
      var el = event.target;
      if (!el || !el.matches || !el.matches("input, select, textarea")) return;
      var narrow = false;
      var reduce = false;
      try { narrow = window.matchMedia("(max-width: 768px)").matches; } catch (err) { narrow = false; }
      if (!narrow || typeof el.scrollIntoView !== "function") return;
      try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (err2) { reduce = false; }
      el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    });
  }

  function bindHome() {
    bindCreateFieldFocus();
    $("create-open").addEventListener("click", function () {
      S.formMode = "create";
      S.editingId = "";
      showView("create");
    });
    $("create-cancel").addEventListener("click", function () {
      S.formMode = "create";
      S.editingId = "";
      showView("home");
    });
    $("create-form").addEventListener("submit", submitCreate);
    bindDatabento();
    if ($("create-upload") && $("create-file")) {
      $("create-upload").addEventListener("click", function () { $("create-file").click(); });
      $("create-file").addEventListener("change", function () {
        var file = this.files && this.files[0];
        if (!file) return;
        S.createFileName = file.name;
        readFileBytes(file).then(function (bytes) {
          $("create-file").value = "";
          S.createBytes = bytes;
          parseCreateText(bytesToText(bytes), {});
        }).catch(function () {
          S.createData = { ready: false, error: "That file could not be read." };
          S.createBusy = false;
          setCreateSummary("That file could not be read.", true);
        });
      });
    }
    if ($("create-sample")) $("create-sample").addEventListener("click", useCreateSample);
    if ($("create-library-list")) {
      $("create-library-list").addEventListener("click", function (event) {
        var download = event.target.closest ? event.target.closest("[data-download-dataset]") : null;
        if (download) {
          downloadSavedDataset(download);
          return;
        }
        var del = event.target.closest ? event.target.closest("[data-delete-dataset]") : null;
        if (del) {
          var id = del.getAttribute("data-delete-dataset");
          if (del.getAttribute("data-armed") !== "1") {
            del.setAttribute("data-armed", "1");
            del.textContent = "Delete?";
            return;
          }
          var remove = store.removeStoredDataset ? store.removeStoredDataset(id) : store.deleteDataset(id);
          remove.then(function () {
            if (S.createData && S.createData.dataset && S.createData.dataset.id === id) clearCreateImport();
            setCreateQuota("");
            setCreateSummary("Deleted that dataset.", false);
            return renderDatasetLibrary();
          }).catch(function () {
            setCreateQuota("Could not delete that dataset. Try again.");
          });
          return;
        }
        var pick = event.target.closest ? event.target.closest("[data-pick-dataset]") : null;
        if (!pick) return;
        if (pick.getAttribute("data-availability") === "other") {
          var unavailable = otherDeviceMessage();
          S.createBusy = false;
          S.createData = { ready: false, error: unavailable };
          setCreateSummary(unavailable, true);
          var unavailableErr = $("create-error");
          if (unavailableErr) unavailableErr.textContent = unavailable;
          return;
        }
        var pickId = pick.getAttribute("data-pick-dataset");
        S.createParseGen = (S.createParseGen || 0) + 1;
        setCreateQuota("");
        var row = null;
        (S.libraryRows || []).forEach(function (item) {
          if (item && String(item.id) === String(pickId)) row = item;
        });
        var picked = row && store.metaForPick ? store.metaForPick(row) : null;
        if (picked && picked.ready) {
          applyPickedDataset(picked, "Saved dataset");
          return;
        }
        if (!store.metaForPick || !store.readDatasetMeta) {
          var legacyLoad = store.ensureDataset ? store.ensureDataset(pickId) : (store.getDataset ? store.getDataset(pickId) : Promise.resolve(null));
          S.createBusy = true;
          var legacyGen = S.createParseGen;
          Promise.resolve(legacyLoad).then(function (dataset) {
            if (legacyGen !== S.createParseGen || S.view !== "create") return;
            if (!dataset || !dataset.bars || dataset.bars.length < 2) {
              S.createBusy = false;
              S.createData = { ready: false, error: "That dataset isn't on this device yet." };
              setCreateSummary("That dataset isn't on this device yet.", true);
              return;
            }
            applyCreateDataset(dataset, "Saved dataset");
          }).catch(function () {
            if (legacyGen !== S.createParseGen) return;
            S.createBusy = false;
            setCreateSummary("That dataset could not be loaded.", true);
          });
          return;
        }
        S.createBusy = true;
        var gen = S.createParseGen;
        store.readDatasetMeta(pickId).then(function (meta) {
          if (gen !== S.createParseGen || S.view !== "create") return;
          var next = store.metaForPick ? store.metaForPick(Object.assign({}, row || {}, meta || {}, { onDevice: true })) : null;
          if (!next || !next.ready) {
            S.createBusy = false;
            S.createData = { ready: false, error: "That dataset isn't on this device yet." };
            setCreateSummary("That dataset isn't on this device yet.", true);
            return;
          }
          applyPickedDataset(next, "Saved dataset");
        }).catch(function () {
          if (gen !== S.createParseGen) return;
          S.createBusy = false;
          setCreateSummary("That dataset could not be loaded.", true);
        });
      });
    }
    if ($("create-contract")) $("create-contract").addEventListener("change", function () {
      if (!S.createText) return;
      parseCreateText(S.createText, { symbol: this.value, keepPick: true });
    });
    $("create-balance").addEventListener("input", markBalanceButtons);
    if ($("db-key-toggle")) $("db-key-toggle").addEventListener("click", function () {
      var input = $("db-key");
      if (!input) return;
      var shown = input.classList.toggle("is-shown");
      this.setAttribute("aria-pressed", shown ? "true" : "false");
      this.textContent = shown ? "Hide" : "Show";
    });
    ["create", "eval", "prop"].forEach(function (prefix) {
      var wrap = $(prefix + "-size-pick-wrap") || $(prefix + "-size-label");
      if (wrap && wrap.getAttribute("data-size-guard") !== "1") {
        wrap.setAttribute("data-size-guard", "1");
        wrap.addEventListener("mousedown", function (event) {
          var interactive = event.target.closest && event.target.closest("button, a, input, textarea");
          if (interactive) return;
          event.preventDefault();
        });
      }
      var sel = $(prefix + "-size-pick");
      if (sel && sel.getAttribute("data-size-dead") !== "1") {
        sel.setAttribute("data-size-dead", "1");
        sel.tabIndex = -1;
        sel.setAttribute("aria-hidden", "true");
        sel.addEventListener("mousedown", function (event) {
          event.preventDefault();
          event.stopPropagation();
        });
        sel.addEventListener("focus", function () {
          try { this.blur(); } catch (err) { /* already hidden */ }
        });
      }
      var pills = $(prefix + "-size-pills");
      if (!pills || pills.getAttribute("data-bound") === "1") return;
      pills.setAttribute("data-bound", "1");
      pills.addEventListener("click", function (event) {
        var pill = event.target.closest ? event.target.closest("[data-size-index]") : null;
        if (!pill) return;
        event.preventDefault();
        var pick = $(prefix + "-size-pick");
        if (pick) pick.value = pill.getAttribute("data-size-index");
        pills.querySelectorAll("[data-size-index]").forEach(function (btn) {
          var on = btn === pill;
          btn.classList.toggle("is-on", on);
          btn.setAttribute("aria-pressed", on ? "true" : "false");
        });
        if (prefix === "prop") applyCatalogToProp();
        else applySelectedSize(prefix);
      });
    });
    if ($("layout-btn")) $("layout-btn").addEventListener("click", function (event) {
      event.stopPropagation();
      toggleLayoutMenu();
    });
    if ($("layout-more")) $("layout-more").addEventListener("click", function (event) {
      event.stopPropagation();
      toggleLayoutMenu(true);
    });
    if ($("layout-menu")) $("layout-menu").addEventListener("click", function (event) {
      event.stopPropagation();
      var act = event.target.closest ? event.target.closest("[data-layout-act], [data-layout-load], [data-layout-default], [data-layout-delete]") : null;
      if (!act) return;
      if (act.getAttribute("data-layout-act") === "save") {
        saveNamedLayout();
        return;
      }
      var book = readChartLayouts();
      var id = act.getAttribute("data-layout-load") || act.getAttribute("data-layout-default") || act.getAttribute("data-layout-delete");
      var item = null;
      book.items.forEach(function (row) { if (row.id === id) item = row; });
      if (act.hasAttribute("data-layout-load") && item) {
        toggleLayoutMenu(false);
        showChartBusy();
        afterFrame(function () {
          try { applySavedLayout(item); }
          finally {
            if (window.requestAnimationFrame) requestAnimationFrame(hideChartBusy);
            else hideChartBusy();
          }
        });
      } else if (act.hasAttribute("data-layout-default")) {
        book.defaultId = book.defaultId === id ? "" : id;
        writeChartLayouts(book);
        renderLayoutMenu();
      } else if (act.hasAttribute("data-layout-delete")) {
        book.items = book.items.filter(function (row) { return row.id !== id; });
        if (book.defaultId === id) book.defaultId = "";
        writeChartLayouts(book);
        renderLayoutMenu();
      }
    });
    document.addEventListener("click", function (event) {
      var menu = $("layout-menu");
      if (!menu || menu.hidden) return;
      if (event.target.closest && event.target.closest("#layout-menu, #layout-btn, #layout-more")) return;
      toggleLayoutMenu(false);
    });
    if ($("nav-toggle")) $("nav-toggle").addEventListener("click", function () { setTimeout(syncReplayDrawer, 0); });
    if ($("nav-backdrop")) $("nav-backdrop").addEventListener("click", function () {
      if (document.body.classList.contains("bt-mode-replay")) closeReplayDrawer();
    });
    if ($("create-firm")) $("create-firm").addEventListener("change", function () { onEvalFirmChange("create"); });
    if ($("create-plan")) $("create-plan").addEventListener("change", function () { onEvalPlanChange("create"); });
    if ($("create-size-pick")) $("create-size-pick").addEventListener("change", function () { applySelectedSize("create"); });
    if ($("create-size")) $("create-size").addEventListener("input", function () { syncBalanceFromSize(false); });
    if ($("home-export")) $("home-export").addEventListener("click", exportSessionsCsv);
    if ($("acct-toggle")) {
      $("acct-toggle").addEventListener("click", function (event) {
        event.stopPropagation();
        toggleAccountPanel();
      });
    }
    function onAccountListClick(event) {
        var remove = event.target.closest ? event.target.closest("[data-acct-delete]") : null;
        if (remove) {
          event.preventDefault();
          event.stopPropagation();
          deleteAccount(Number(remove.getAttribute("data-acct-delete")));
          return;
        }
        var nick = event.target.closest ? event.target.closest("[data-nick]") : null;
        if (nick) {
          event.stopPropagation();
          editNickname(Number(nick.getAttribute("data-nick")), nick);
          return;
        }
        var payBtn = event.target.closest ? event.target.closest("[data-request-payout]") : null;
        if (payBtn) {
          event.stopPropagation();
          event.preventDefault();
          if (payBtn.disabled) return;
          openPayoutDialog(Number(payBtn.getAttribute("data-request-payout")));
          return;
        }
        var fundBtn = event.target.closest ? event.target.closest("[data-activate-funded]") : null;
        if (fundBtn) {
          event.stopPropagation();
          event.preventDefault();
          var fundN = Number(fundBtn.getAttribute("data-activate-funded"));
          if (fundN) activateFundedPractice(fundN);
          return;
        }
        var chargeBtn = event.target.closest ? event.target.closest("[data-charge]") : null;
        if (chargeBtn) {
          event.stopPropagation();
          event.preventDefault();
          var acctN = Number(chargeBtn.getAttribute("data-acct"));
          var kind = chargeBtn.getAttribute("data-charge");
          var input = event.currentTarget.querySelector("[data-amt-for=\"" + kind + "\"][data-acct=\"" + acctN + "\"]");
          pushCharge(accountByN(acctN), kind, input ? input.value : "");
          return;
        }
        if (event.target.closest && event.target.closest(".bt-charge")) {
          event.stopPropagation();
          return;
        }
        var card = event.target.closest ? event.target.closest("[data-acct-pick]") : null;
        if (!card) return;
        selectAccount(Number(card.getAttribute("data-acct-pick")));
    }
    document.querySelectorAll("[data-account-stage]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        S.accountStageFilter = btn.getAttribute("data-account-stage");
        renderAccountList();
        if ($("acct-scroll")) $("acct-scroll").scrollTop = 0;
      });
    });
    if ($("acct-list")) $("acct-list").addEventListener("click", onAccountListClick);
    if ($("bt-m-acct-list")) $("bt-m-acct-list").addEventListener("click", onAccountListClick);
    ["acct-add", "blown-add", "prop-add"].forEach(function (id) {
      var btn = $(id);
      if (btn) btn.addEventListener("click", function (event) {
        event.stopPropagation();
        openAddAccount();
      });
    });
    function onAccountListInput(event) {
      var input = event.target;
      if (!input || !input.getAttribute || !input.getAttribute("data-amt-for")) return;
      var kind = input.getAttribute("data-amt-for");
      var acct = accountByN(Number(input.getAttribute("data-acct")));
      var amount = rememberChargeAmount(acct, kind, input.value);
      var btn = input.closest ? input.closest(".bt-charge") : null;
      var label = kind === "month" ? "Add month" : kind === "reset" ? "Reset" : "Activate";
      if (btn) {
        var button = btn.querySelector("[data-charge]");
        if (button) button.textContent = label + " (+" + chargeLabel(input.value === "" ? 0 : amount || Number(input.value) || 0) + ")";
      }
      if (acct && acct.n === S.selectedAccount) renderPropCharges();
    }
    if ($("acct-list")) $("acct-list").addEventListener("input", onAccountListInput);
    if ($("bt-m-acct-list")) $("bt-m-acct-list").addEventListener("input", onAccountListInput);
    [["prop-add-month", "prop-month-amt", "month"], ["prop-reset", "prop-reset-amt", "reset"], ["prop-activate", "prop-activate-amt", "activation"]].forEach(function (pair) {
      var btn = $(pair[0]);
      var input = $(pair[1]);
      if (btn) btn.addEventListener("click", function () {
        pushCharge(accountByN(S.selectedAccount), pair[2], input ? input.value : "");
      });
      if (input) input.addEventListener("input", function () {
        var acct = accountByN(S.selectedAccount);
        var amount = rememberChargeAmount(acct, pair[2], input.value);
        var verb = pair[2] === "month" ? "Add month" : pair[2] === "reset" ? "Reset" : "Activate";
        setChargeButton(pair[0], verb, input.value === "" ? 0 : (amount || Number(input.value) || 0));
        var cardInput = document.querySelector("#acct-list [data-amt-for=\"" + pair[2] + "\"][data-acct=\"" + (acct ? acct.n : "") + "\"]");
        if (cardInput && document.activeElement !== cardInput) cardInput.value = input.value;
        var cardBtn = document.querySelector("#acct-list [data-charge=\"" + pair[2] + "\"][data-acct=\"" + (acct ? acct.n : "") + "\"]");
        if (cardBtn) cardBtn.textContent = verb + " (+" + chargeLabel(input.value === "" ? 0 : (amount || Number(input.value) || 0)) + ")";
        scheduleSave();
      });
    });
    if ($("eval-firm")) $("eval-firm").addEventListener("change", function () { onEvalFirmChange("eval"); });
    if ($("eval-plan")) $("eval-plan").addEventListener("change", function () { onEvalPlanChange("eval"); });
    if ($("eval-size-pick")) $("eval-size-pick").addEventListener("change", function () { applySelectedSize("eval"); });
    if ($("eval-form")) $("eval-form").addEventListener("submit", submitAddAccount);
    if ($("eval-cancel")) {
      $("eval-cancel").addEventListener("click", function () {
        var dialog = $("eval-dialog");
        if (dialog && dialog.close) dialog.close();
      });
    }
    document.addEventListener("click", function (event) {
      var wrap = $("acct-switch");
      var panel = $("acct-panel");
      if (wrap && panel && !panel.hidden && !wrap.contains(event.target)) closeAccountPanel();
      var menu = $("chart-settings-menu");
      var chartBtn = $("chart-settings-btn");
      if (menu && menu.classList.contains("is-open") && !menu.contains(event.target) && !(chartBtn && chartBtn.contains(event.target))) {
        menu.classList.remove("is-open");
        if (chartBtn) chartBtn.setAttribute("aria-expanded", "false");
      }
    });
    document.querySelectorAll("[data-balance]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled || balancePillsLocked()) return;
        $("create-balance").value = btn.getAttribute("data-balance");
        markBalanceButtons();
      });
    });
    $("continue-bar").addEventListener("click", function () {
      var id = $("continue-bar").getAttribute("data-open");
      if (id) openStoredSession(id);
    });
    $("stats-toggle").addEventListener("click", function () {
      var open = this.getAttribute("aria-expanded") !== "false";
      applyStatsOpen(!open);
    });
    function clearResultsBody() {
      var body = $("results-body");
      if (body) body.innerHTML = "";
      var sub = $("results-sub");
      if (sub) {
        sub.textContent = "";
        sub.hidden = true;
      }
    }
    function closeResultsDialog() {
      clearResultsBody();
      var dialog = $("results-dialog");
      if (dialog && dialog.open && dialog.close) dialog.close();
    }
    if ($("results-close")) $("results-close").addEventListener("click", closeResultsDialog);
    document.querySelectorAll("dialog.bt-dialog").forEach(function (dialog) {
      if (dialog.getAttribute("data-dismiss") === "1") return;
      dialog.setAttribute("data-dismiss", "1");
      dialog.addEventListener("click", function (event) {
        var sheet = dialog.querySelector(".bt-sheet");
        if (sheet && sheet.contains(event.target)) return;
        var outside = event.target === dialog;
        if (!outside && sheet) {
          var rect = sheet.getBoundingClientRect();
          outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
        }
        if (!outside) return;
        if (dialog.id === "results-dialog") closeResultsDialog();
        else if (dialog.id === "rewind-dialog") cancelRewind();
        else if (dialog.close) dialog.close();
      });
    });
    var resultsDialog = $("results-dialog");
    if (resultsDialog) resultsDialog.addEventListener("close", clearResultsBody);
    document.querySelectorAll("[data-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        writeHomeFilter(btn.getAttribute("data-filter") || "all");
        renderHome();
      });
    });
    $("view-list").addEventListener("click", function () {
      writeListMode("list");
      renderHome();
    });
    $("view-grid").addEventListener("click", function () {
      writeListMode("grid");
      renderHome();
    });
    $("session-rows").addEventListener("click", function (event) {
      var rowDelete = event.target.closest ? event.target.closest("[data-row-delete]") : null;
      if (rowDelete) {
        event.preventDefault();
        event.stopPropagation();
        var deleteId = rowDelete.getAttribute("data-row-delete");
        if (deleteId && window.confirm("Delete this session?")) deleteStored([deleteId]);
        return;
      }
      var more = event.target.closest ? event.target.closest("[data-more]") : null;
      if (more) {
        event.stopPropagation();
        var id = more.getAttribute("data-more");
        if (S.menuFor === id && !$("session-menu").hidden) closeSessionMenu();
        else openSessionMenu(id, more);
        return;
      }
      var pick = event.target.closest ? event.target.closest(".bt-pick") : null;
      if (pick) {
        event.preventDefault();
        event.stopPropagation();
        var input = pick.querySelector("input[data-pick]");
        if (!input) return;
        var pickedId = input.getAttribute("data-pick");
        if (!pickedId) return;
        var nextOn = !S.picked.has(pickedId);
        if (nextOn) S.picked.add(pickedId);
        else S.picked.delete(pickedId);
        input.checked = nextOn;
        pick.classList.toggle("is-on", nextOn);
        var pickedRow = pick.closest(".bt-row");
        if (pickedRow) pickedRow.classList.toggle("is-picked", nextOn);
        updateBulk();
        return;
      }
      var open = event.target.closest ? event.target.closest("[data-open]") : null;
      if (!open) return;
      openStoredSession(open.getAttribute("data-open"));
    });
    $("session-rows").addEventListener("change", function (event) {
      var id = event.target.getAttribute && event.target.getAttribute("data-pick");
      if (!id) return;
      if (event.target.checked) S.picked.add(id);
      else S.picked.delete(id);
      var label = event.target.closest ? event.target.closest(".bt-pick") : null;
      if (label) label.classList.toggle("is-on", !!event.target.checked);
      var row = event.target.closest ? event.target.closest(".bt-row") : null;
      if (row) row.classList.toggle("is-picked", !!event.target.checked);
      updateBulk();
    });
    $("bulk-delete").addEventListener("click", function () {
      var ids = Array.from(S.picked);
      if (!ids.length) return;
      var label = ids.length === 1 ? "Delete this session?" : "Delete " + ids.length + " sessions?";
      if (!window.confirm(label)) return;
      deleteStored(ids);
    });
    $("session-menu").addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-menu]") : null;
      if (!btn) return;
      var id = S.menuFor;
      var session = sessionById(id);
      var act = btn.getAttribute("data-menu");
      closeSessionMenu();
      if (!session) return;
      if (act === "edit") beginEdit(session);
      else if (act === "rename") beginRename(session);
      else if (act === "duplicate") duplicateStored(session);
      else if (act === "results") openSessionResults(id);
      else if (act === "toggle") setStoredStatus(id, sessionStatusOf(session) === "completed" ? "active" : "completed");
      else if (act === "delete") {
        if (window.confirm("Delete this session?")) deleteStored([id]);
      }
    });
    document.addEventListener("click", function (event) {
      if (!S.menuFor) return;
      var menu = $("session-menu");
      if (menu && (menu === event.target || menu.contains(event.target))) return;
      if (event.target.closest && event.target.closest("[data-more]")) return;
      closeSessionMenu();
    });
    $("replay-back").addEventListener("click", leaveReplay);
    var rename = $("rename-form");
    if (rename) {
      rename.addEventListener("submit", function (event) {
        event.preventDefault();
        var id = rename.getAttribute("data-id");
        var dialog = $("rename-dialog");
        renameSession(id, $("rename-input").value);
        if (dialog && dialog.close) dialog.close();
      });
    }
    $("rename-cancel").addEventListener("click", function () {
      var dialog = $("rename-dialog");
      if (dialog && dialog.close) dialog.close();
    });
  }

  function beginRename(session) {
    var dialog = $("rename-dialog");
    var input = $("rename-input");
    var form = $("rename-form");
    if (form) form.setAttribute("data-id", session.id);
    if (input) input.value = session.name || "";
    if (dialog && dialog.showModal) {
      dialog.showModal();
      if (input && input.focus) input.focus();
      return;
    }
    var typed = window.prompt("Session name", session.name || "");
    if (typed != null) renameSession(session.id, typed);
  }

  function readPineScripts() {
    try {
      var raw = localStorage.getItem(PINE_KEY);
      var data = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data : [];
    } catch (err) { return []; }
  }

  function writePineScripts(list) {
    try { localStorage.setItem(PINE_KEY, JSON.stringify(list)); } catch (err) { /* private mode */ }
    if (chartUi && chartUi.setPineScripts) chartUi.setPineScripts(list);
  }

  function syncPineChart() {
    if (chartUi && chartUi.setPineScripts) chartUi.setPineScripts(readPineScripts());
    if (S.candle) paint(false, { keepRange: true });
  }

  function fitChartSoon() {
    function refit() { if (chartUi && chartUi.fit) chartUi.fit(); }
    if (window.requestAnimationFrame) {
      requestAnimationFrame(function () {
        refit();
        requestAnimationFrame(refit);
      });
    } else refit();
  }

  function renderSideLibrary() {
    var sessions = $("side-session-list");
    var datasets = $("side-dataset-list");
    if (sessions) {
      var list = store.readSessions().sessions.slice().sort(function (a, b) {
        return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
      });
      if (!list.length) sessions.innerHTML = "<li class=\"bt-side-meta\">No saved sessions yet.</li>";
      else sessions.innerHTML = list.map(function (session) {
        var on = session.id === S.sessionId ? " is-on" : "";
        var symbol = session.symbol || (session.summary && session.summary.symbol) || "";
        var status = session.status || "";
        return "<li class=\"bt-side-item" + on + "\"><button type=\"button\" class=\"bt-side-open\" data-side-session=\"" + esc(session.id) + "\"><span>" + esc(session.name || "Replay") + "</span><small class=\"bt-side-meta\">" + esc([symbol, status].filter(Boolean).join(" · ")) + "</small></button></li>";
      }).join("");
    }
    if (!datasets) return;
    var rows = S.datasets || [];
    if (!rows.length) {
      datasets.innerHTML = "<li class=\"bt-side-meta\">No saved files yet.</li>";
      return;
    }
    datasets.innerHTML = rows.map(function (row) {
      var on = S.meta && row.id === S.meta.id ? " is-on" : "";
      var label = row.demo ? "Demo data: BTC" : (row.name || "Upload");
      var symbol = row.symbol ? " · " + row.symbol : "";
      return "<li class=\"bt-side-item" + on + "\"><button type=\"button\" class=\"bt-side-open\" data-side-dataset=\"" + esc(row.id) + "\"><span>" + esc(label + symbol) + "</span></button></li>";
    }).join("");
  }

  function applyRail() {
    var grid = $("bt-workspace-grid");
    var desktop = workspaceDesktop();
    if (grid && desktop && workspaceLayout) {
      var open = railState.open !== false;
      grid.classList.toggle("is-rail-collapsed", !open);
      grid.style.setProperty("--bt-side-col", (open ? workspaceLayout.sideWidth : 0) + "px");
      grid.style.setProperty("--bt-split-col", open ? "8px" : "0px");
    }
    ["sessions", "scripts"].forEach(function (name) {
      var el = $(name === "sessions" ? "side-sessions" : "side-scripts");
      if (!el) return;
      var term = $("bt-mobile-terminal");
      if (term && term.contains(el) && document.body.classList.contains("bt-mobile-replay")) {
        el.hidden = false;
        return;
      }
      var show = desktop && railState.open && railState.tab === name;
      el.hidden = !show;
    });
    var host = $("tool-host-side");
    if (host && desktop && toolLayout) host.hidden = !(railState.open && railState.tab === "order");
    if (!(desktop && toolLayout)) {
      var ticket = $("ticket");
      if (ticket) ticket.hidden = desktop ? !(railState.open && railState.tab === "order") : false;
    }
    document.querySelectorAll("[data-rail]").forEach(function (btn) {
      var on = desktop && railState.open && btn.getAttribute("data-rail") === railState.tab;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var nav = $("bt-siderail");
    if (nav) nav.setAttribute("aria-expanded", railState.open ? "true" : "false");
    if (desktop && railState.open && railState.tab === "sessions") renderSideLibrary();
    if (desktop && railState.open && railState.tab === "scripts") renderScriptList();
  }

  function rememberRail() {
    try { localStorage.setItem("tsc-bt-rail", JSON.stringify(railState)); } catch (err) { /* private mode */ }
  }

  function openRail(tab) {
    railState.open = true;
    railState.tab = tab || "order";
    rememberRail();
    applyRail();
    fitChartSoon();
  }

  function setRail(tab) {
    if (!workspaceDesktop()) return;
    if (railState.open && railState.tab === tab) railState.open = false;
    else {
      railState.open = true;
      railState.tab = tab;
    }
    rememberRail();
    applyRail();
    fitChartSoon();
  }

  function scriptById(id) {
    var found = null;
    readPineScripts().forEach(function (script) { if (script.id === id) found = script; });
    return found;
  }

  function renderScriptList() {
    var host = $("script-list");
    if (!host) return;
    var list = readPineScripts();
    if (!list.length) {
      host.innerHTML = "<li class=\"bt-side-meta\">No scripts yet. Start with the momentum preset.</li>";
      return;
    }
    host.innerHTML = list.map(function (script) {
      var on = script.id === scriptEditing ? " is-on" : "";
      var name = script.name || "Script";
      return "<li class=\"bt-script-row" + on + "\">" +
        "<button type=\"button\" class=\"bt-iconbtn\" data-script-toggle=\"" + esc(script.id) + "\" aria-pressed=\"" + (script.enabled ? "true" : "false") + "\" aria-label=\"" + (script.enabled ? "Turn off " : "Turn on ") + esc(name) + "\">" + (script.enabled ? "●" : "○") + "</button>" +
        "<button type=\"button\" class=\"bt-script-name\" data-script-edit=\"" + esc(script.id) + "\"><span>" + esc(name) + "</span></button>" +
        "<button type=\"button\" class=\"bt-iconbtn\" data-script-delete=\"" + esc(script.id) + "\" aria-label=\"Delete " + esc(name) + "\">×</button>" +
        "</li>";
    }).join("");
  }

  function showScriptWarn(info) {
    var el = $("script-warn");
    if (!el) return;
    var parts = [];
    if (info && info.error) parts.push(info.error);
    if (info && info.warnings) info.warnings.forEach(function (warning) { parts.push(warning); });
    if (!parts.length) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.textContent = parts.join(" ");
  }

  function renderScriptInputs(script, info) {
    var host = $("script-inputs");
    if (!host) return;
    var inputs = (info && info.inputs) || [];
    if (!inputs.length) {
      host.innerHTML = "";
      return;
    }
    var values = script && script.inputs ? script.inputs : {};
    host.innerHTML = inputs.map(function (input) {
      var value = Object.prototype.hasOwnProperty.call(values, input.id) ? values[input.id] : input.def;
      var field = "pine-in-" + input.id;
      var label = esc(input.title || input.id);
      var key = esc(input.id);
      if (input.kind === "bool") {
        return "<label class=\"bt-script-check\" for=\"" + field + "\"><input id=\"" + field + "\" data-pine-input=\"" + key + "\" data-pine-kind=\"bool\" type=\"checkbox\"" + (value ? " checked" : "") + ">" + label + "</label>";
      }
      if (input.kind === "color") {
        var hex = value && value.hex ? value.hex : (typeof value === "string" && value.charAt(0) === "#" ? value : "#0f5c56");
        return "<label for=\"" + field + "\">" + label + "<input id=\"" + field + "\" data-pine-input=\"" + key + "\" data-pine-kind=\"color\" type=\"color\" value=\"" + esc(hex) + "\"></label>";
      }
      if (input.kind === "source") {
        var current = value || "close";
        var options = ["open", "high", "low", "close", "hl2", "hlc3", "ohlc4"];
        return "<label for=\"" + field + "\">" + label + "<select id=\"" + field + "\" data-pine-input=\"" + key + "\" data-pine-kind=\"source\">" +
          options.map(function (opt) { return "<option" + (opt === current ? " selected" : "") + ">" + opt + "</option>"; }).join("") +
          "</select></label>";
      }
      if (input.kind === "string" && input.options && input.options.length) {
        return "<label for=\"" + field + "\">" + label + "<select id=\"" + field + "\" data-pine-input=\"" + key + "\" data-pine-kind=\"string\">" +
          input.options.map(function (opt) { return "<option" + (String(opt) === String(value) ? " selected" : "") + ">" + esc(opt) + "</option>"; }).join("") +
          "</select></label>";
      }
      var type = input.kind === "int" || input.kind === "float" ? "number" : "text";
      var extra = "";
      if (input.min != null) extra += " min=\"" + esc(input.min) + "\"";
      if (input.max != null) extra += " max=\"" + esc(input.max) + "\"";
      if (input.step != null) extra += " step=\"" + esc(input.step) + "\"";
      else if (input.kind === "int") extra += " step=\"1\"";
      else if (input.kind === "float") extra += " step=\"any\"";
      return "<label for=\"" + field + "\">" + label + "<input id=\"" + field + "\" data-pine-input=\"" + key + "\" data-pine-kind=\"" + esc(input.kind || "string") + "\" type=\"" + type + "\" value=\"" + esc(value == null ? "" : value) + "\"" + extra + "></label>";
    }).join("");
  }

  function inspectEditor() {
    if (!window.TscPine || !$("script-source")) return null;
    var info = window.TscPine.inspect($("script-source").value || "");
    showScriptWarn(info);
    renderScriptInputs(scriptById(scriptEditing), info);
    return info;
  }

  function updateScriptInput(id, kind, raw) {
    if (!scriptEditing) return;
    var list = readPineScripts();
    var script = null;
    list.forEach(function (item) { if (item.id === scriptEditing) script = item; });
    if (!script) return;
    if (!script.inputs) script.inputs = {};
    if (kind === "bool") script.inputs[id] = !!raw;
    else if (kind === "int") script.inputs[id] = Math.round(Number(raw) || 0);
    else if (kind === "float") script.inputs[id] = Number(raw);
    else script.inputs[id] = raw;
    writePineScripts(list);
    if (script.enabled) syncPineChart();
  }

  function loadScriptEditor(script) {
    scriptEditing = script ? script.id : "";
    if ($("script-name")) $("script-name").value = script ? (script.name || "") : "";
    if ($("script-source")) $("script-source").value = script ? (script.source || "") : "";
    if (script) inspectEditor();
    else {
      showScriptWarn(null);
      renderScriptInputs(null, null);
    }
    renderScriptList();
  }

  function saveScriptFromEditor() {
    var name = ($("script-name") && $("script-name").value || "").trim() || "Script";
    var source = $("script-source") ? $("script-source").value : "";
    var list = readPineScripts();
    var script = null;
    list.forEach(function (item) { if (item.id === scriptEditing) script = item; });
    if (!script) {
      script = { id: uid("pine"), name: name, source: source, enabled: true, inputs: {}, updatedAt: new Date().toISOString() };
      list.unshift(script);
      scriptEditing = script.id;
    } else {
      script.name = name;
      script.source = source;
      script.updatedAt = new Date().toISOString();
    }
    writePineScripts(list);
    loadScriptEditor(script);
    if (script.enabled) syncPineChart();
  }

  function usePinePreset() {
    if (!window.TscPine) return;
    var preset = window.TscPine.preset();
    var list = readPineScripts();
    var existing = null;
    list.forEach(function (script) { if (script.name === preset.name) existing = script; });
    if (!existing) {
      existing = { id: uid("pine"), name: preset.name, source: preset.source, enabled: true, inputs: {}, updatedAt: new Date().toISOString() };
      list.unshift(existing);
    } else {
      existing.source = preset.source;
      existing.enabled = true;
      existing.updatedAt = new Date().toISOString();
    }
    writePineScripts(list);
    loadScriptEditor(existing);
    openRail("scripts");
    syncPineChart();
  }

  function bindSide() {
    applyRail();
    var rail = $("bt-siderail");
    if (rail) rail.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-rail]") : null;
      if (!btn) return;
      setRail(btn.getAttribute("data-rail"));
    });
    var sessionList = $("side-session-list");
    if (sessionList) sessionList.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-side-session]") : null;
      if (!btn) return;
      var id = btn.getAttribute("data-side-session");
      if (!id || id === S.sessionId) return;
      if (S.sessionId) saveSession();
      openStoredSession(id);
    });
    var datasetList = $("side-dataset-list");
    if (datasetList) datasetList.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-side-dataset]") : null;
      if (!btn) return;
      var sel = $("dataset");
      if (!sel) return;
      sel.value = btn.getAttribute("data-side-dataset");
      sel.dispatchEvent(new Event("change"));
    });
    var scriptList = $("script-list");
    if (scriptList) scriptList.addEventListener("click", function (event) {
      var toggle = event.target.closest ? event.target.closest("[data-script-toggle]") : null;
      var edit = event.target.closest ? event.target.closest("[data-script-edit]") : null;
      var del = event.target.closest ? event.target.closest("[data-script-delete]") : null;
      var list = readPineScripts();
      if (toggle) {
        var id = toggle.getAttribute("data-script-toggle");
        list.forEach(function (script) { if (script.id === id) script.enabled = !script.enabled; });
        writePineScripts(list);
        renderScriptList();
        syncPineChart();
        return;
      }
      if (del) {
        var removeId = del.getAttribute("data-script-delete");
        list = list.filter(function (script) { return script.id !== removeId; });
        writePineScripts(list);
        if (scriptEditing === removeId) loadScriptEditor(null);
        else renderScriptList();
        syncPineChart();
        return;
      }
      if (edit) loadScriptEditor(scriptById(edit.getAttribute("data-script-edit")));
    });
    if ($("script-save")) $("script-save").addEventListener("click", saveScriptFromEditor);
    if ($("script-new")) $("script-new").addEventListener("click", function () { loadScriptEditor(null); });
    if ($("script-preset")) $("script-preset").addEventListener("click", usePinePreset);
    if ($("script-source")) $("script-source").addEventListener("input", function () {
      clearTimeout(S.scriptTimer);
      S.scriptTimer = setTimeout(inspectEditor, 160);
    });
    var inputs = $("script-inputs");
    if (inputs) inputs.addEventListener("input", function (event) {
      var input = event.target.closest ? event.target.closest("[data-pine-input]") : null;
      if (!input) return;
      var kind = input.getAttribute("data-pine-kind");
      updateScriptInput(input.getAttribute("data-pine-input"), kind, kind === "bool" ? input.checked : input.value);
    });
    var grid = $("bt-workspace-grid");
    if (grid) grid.addEventListener("transitionend", function (event) {
      if (event.propertyName !== "--bt-side-col" && event.propertyName !== "--bt-split-col") return;
      if (chartUi && chartUi.fit) chartUi.fit();
    });
    if (chartUi && chartUi.setPineScripts) chartUi.setPineScripts(readPineScripts());
  }

  var undoPast = [];
  var undoFuture = [];
  var undoPresent = null;
  var undoLock = 0;
  var undoSuppress = 0;
  var undoTimer = 0;
  var undoGen = 0;
  var UNDO_CAP = 100;
  var tradeMemo = { stamp: "", copy: [] };
  var accountMemo = { stamp: "", list: [], json: "[]" };

  function shallowCopy(obj) {
    if (!obj || typeof obj !== "object") return obj;
    var out = {};
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] === "bars") continue;
      out[keys[i]] = obj[keys[i]];
    }
    return out;
  }

  function copyTrades(list) {
    var src = list || [];
    var out = new Array(src.length);
    for (var i = 0; i < src.length; i++) out[i] = shallowCopy(src[i]);
    return out;
  }

  function tradeStamp(trades) {
    var n = trades.length;
    var acc = n;
    var step = n > 24 ? Math.ceil(n / 16) : 1;
    for (var i = 0; i < n; i += step) {
      var trade = trades[i];
      acc = (acc + Math.round((Number(trade && trade.pnl) || 0) * 100) + (Number(trade && trade.exitTime) || 0)) % 1000000007;
    }
    var tail = n ? trades[n - 1] : null;
    return n + ":" + acc + ":" + (tail ? tail.exitTime : "") + ":" + (tail ? tail.pnl : "");
  }

  function currentTrades() {
    var trades = (S.engine && S.engine.trades) || [];
    var stamp = tradeStamp(trades);
    if (stamp === tradeMemo.stamp) return tradeMemo.copy;
    tradeMemo = { stamp: stamp, copy: copyTrades(trades) };
    return tradeMemo.copy;
  }

  function copyBooks(books) {
    var out = {};
    var keys = Object.keys(books || {});
    for (var i = 0; i < keys.length; i++) {
      var book = books[keys[i]] || {};
      out[keys[i]] = {
        position: book.position ? shallowCopy(book.position) : null,
        pending: book.pending ? shallowCopy(book.pending) : null
      };
    }
    return out;
  }

  function accountStamp() {
    var parts = [S.cursor, S.selectedAccount];
    var pos = S.engine && S.engine.position;
    parts.push(pos ? pos.entry : "", pos ? pos.stop : "", pos ? pos.target : "", pos ? pos.side : "");
    var pending = S.engine && S.engine.pending;
    parts.push(pending ? pending.price : "", pending ? pending.side : "");
    (S.accounts || []).forEach(function (acct) {
      parts.push(acct.n, acct.status, acct.stage, acct.frozen ? 1 : 0, acct.pnl, acct.trades, acct.charges && acct.charges.length || 0);
    });
    return parts.join("|");
  }

  function captureAccounts() {
    var stamp = accountStamp();
    if (stamp === accountMemo.stamp) return accountMemo;
    var list = [];
    try { list = snapshotAccounts(); } catch (err) { list = []; }
    var copied = list.map(function (acct) {
      var row = shallowCopy(acct);
      row.position = acct.position ? shallowCopy(acct.position) : null;
      row.pending = acct.pending ? shallowCopy(acct.pending) : null;
      row.prop = acct.prop ? shallowCopy(acct.prop) : acct.prop;
      if (Array.isArray(acct.charges)) row.charges = acct.charges.slice();
      return row;
    });
    accountMemo = { stamp: stamp, list: copied, json: JSON.stringify(copied) };
    return accountMemo;
  }

  function captureUndo() {
    var studies = chartUi && chartUi.captureIndicators ? chartUi.captureIndicators() : [];
    var drawings = chartUi && chartUi.exportDrawings ? chartUi.exportDrawings() : [];
    var trades = currentTrades();
    var position = S.engine && S.engine.position ? shallowCopy(S.engine.position) : null;
    var pending = S.engine && S.engine.pending ? shallowCopy(S.engine.pending) : null;
    var books = copyBooks(S.books);
    var accounts = captureAccounts();
    var settings = {
      stopDist: S.settings ? S.settings.stopDist : null,
      targetDist: S.settings ? S.settings.targetDist : null,
      bracketOn: !S.settings || S.settings.bracketOn !== false
    };
    var charts = null;
    if (workspaceLayout && workspaceLayout.charts) {
      charts = shallowCopy(workspaceLayout.charts);
      if (Array.isArray(charts.studies)) charts.studies = charts.studies.slice();
    }
    var engineJson = tradeMemo.stamp + "|" + JSON.stringify(position) + "|" + JSON.stringify(pending) + "|" +
      (S.engine ? S.engine.pointValue : "") + "|" + (S.engine ? S.engine.commission : "");
    return {
      cursor: S.cursor,
      tf: ($("tf") && $("tf").value) || S.tf || "1m",
      rangeStart: S.rangeStart,
      status: S.status,
      progress: S.progress,
      studies: studies,
      studiesJson: JSON.stringify(studies),
      chartType: chartUi && chartUi.getChartType ? chartUi.getChartType() : "candles",
      drawings: drawings,
      drawingsJson: JSON.stringify(drawings),
      engine: S.engine ? {
        trades: trades,
        position: position,
        pending: pending,
        pointValue: S.engine.pointValue,
        commission: S.engine.commission
      } : null,
      engineJson: engineJson,
      books: books,
      booksJson: JSON.stringify(books),
      accounts: accounts.list,
      accountsJson: accounts.json,
      settings: settings,
      settingsJson: JSON.stringify(settings),
      charts: charts,
      chartsJson: JSON.stringify(charts)
    };
  }

  function diffUndo(prev, next) {
    if (!prev || !next) {
      return {
        drawings: true, chartType: true, studies: true, tf: true, cursor: true,
        engine: true, charts: true, settings: true, accounts: true, books: true
      };
    }
    return {
      drawings: prev.drawingsJson !== next.drawingsJson,
      chartType: prev.chartType !== next.chartType,
      studies: prev.studiesJson !== next.studiesJson,
      tf: prev.tf !== next.tf,
      cursor: prev.cursor !== next.cursor || prev.rangeStart !== next.rangeStart || prev.status !== next.status || prev.progress !== next.progress,
      engine: prev.engineJson !== next.engineJson,
      charts: prev.chartsJson !== next.chartsJson,
      settings: prev.settingsJson !== next.settingsJson,
      accounts: prev.accountsJson !== next.accountsJson,
      books: prev.booksJson !== next.booksJson
    };
  }

  function sameUndo(a, b) {
    var parts = diffUndo(a, b);
    return !parts.drawings && !parts.chartType && !parts.studies && !parts.tf && !parts.cursor &&
      !parts.engine && !parts.charts && !parts.settings && !parts.accounts && !parts.books;
  }

  function syncUndoButtons() {
    if (chartUi && chartUi.syncHistory) chartUi.syncHistory();
  }

  function applyAccountSnap(list) {
    (list || []).forEach(function (saved) {
      var acct = null;
      (S.accounts || []).forEach(function (item) { if (item.n === saved.n) acct = item; });
      if (!acct) return;
      acct.status = saved.status;
      acct.endedAt = saved.endedAt;
      acct.pnl = saved.pnl;
      acct.trades = saved.trades;
      acct.position = saved.position ? shallowCopy(saved.position) : null;
      acct.pending = saved.pending ? shallowCopy(saved.pending) : null;
      acct.frozen = saved.frozen === true;
      acct.activated = saved.activated === true;
      if (saved.stage === "funded" || saved.stage === "eval") acct.stage = saved.stage;
    });
  }

  function markHist(kind, started) {
    var elapsed = ((window.performance && performance.now) ? performance.now() : Date.now()) - started;
    if (!window.__btPerf) window.__btPerf = {};
    window.__btPerf[kind] = Math.round(elapsed * 10) / 10;
  }

  function applyUndoSnap(snap) {
    if (!snap) return;
    var prev = undoPresent;
    var parts = diffUndo(prev, snap);
    var structural = parts.tf || parts.studies || parts.cursor || parts.engine || parts.charts || parts.settings || parts.accounts || parts.books;
    undoLock++;
    try {
      if (!structural && parts.drawings && !parts.chartType) {
        if (chartUi && chartUi.importDrawings) chartUi.importDrawings(snap.drawings || [], { silent: true });
        queueStorage(function () { scheduleSave(); });
      } else if (!structural && parts.chartType && !parts.drawings) {
        if (chartUi && chartUi.setChartType) chartUi.setChartType(snap.chartType, { deferStore: true });
        syncLines();
        queueStorage(function () { scheduleSave(); });
      } else {
        pause();
        if (parts.cursor || !prev) {
          S.cursor = Math.max(0, Number(snap.cursor) || 0);
          S.rangeStart = snap.rangeStart;
          if (snap.status) S.status = snap.status;
          if (snap.progress != null) S.progress = snap.progress;
        }
        if (parts.tf || !prev) {
          S.tf = snap.tf || "1m";
          if ($("tf")) $("tf").value = S.tf;
          S.candleCache = null;
          if (chartUi && chartUi.invalidateStudies) chartUi.invalidateStudies();
          if (chartUi && chartUi.refreshTf) chartUi.refreshTf();
        }
        if ((parts.engine || !prev) && snap.engine && S.engine) {
          S.engine.trades = copyTrades(snap.engine.trades);
          tradeMemo.stamp = "";
          S.engine.position = snap.engine.position ? shallowCopy(snap.engine.position) : null;
          S.engine.pending = snap.engine.pending ? shallowCopy(snap.engine.pending) : null;
          if (snap.engine.pointValue != null) S.engine.pointValue = snap.engine.pointValue;
          if (snap.engine.commission != null) S.engine.commission = snap.engine.commission;
        }
        if (parts.books || !prev) S.books = copyBooks(snap.books);
        if (parts.accounts || !prev) {
          applyAccountSnap(snap.accounts);
          accountMemo.stamp = "";
        }
        if ((parts.settings || !prev) && snap.settings && S.settings) {
          S.settings.stopDist = snap.settings.stopDist;
          S.settings.targetDist = snap.settings.targetDist;
          S.settings.bracketOn = snap.settings.bracketOn !== false;
        }
        if ((parts.charts || !prev) && snap.charts && workspaceLayout) {
          workspaceLayout.charts = sanitizeCharts(snap.charts);
          applyChartLayout({ skipPaint: true });
        }
        if (chartUi) {
          if ((parts.studies || !prev) && chartUi.restoreIndicators) chartUi.restoreIndicators(snap.studies || []);
          if ((parts.chartType || !prev) && chartUi.setChartType) chartUi.setChartType(snap.chartType, { deferPaint: true, deferStore: true });
          if ((parts.drawings || !prev) && chartUi.importDrawings) chartUi.importDrawings(snap.drawings || [], { silent: true });
        }
        var needPaint = !prev || parts.tf || parts.studies || parts.cursor || parts.engine || parts.charts || parts.chartType;
        if (needPaint && S.bars && S.bars.length && S.candle) paint(false, { keepRange: true });
        else if (parts.chartType && chartUi && chartUi.setChartType) chartUi.setChartType(snap.chartType, { deferStore: true, force: true });
        if (parts.engine || parts.cursor || parts.settings || !prev) {
          syncSelectedBook();
          syncLines();
          if (S.engine && S.engine.position) writeDist();
          renderLive();
        }
        queueStorage(function () { scheduleSave(); });
      }
    } finally {
      undoLock--;
    }
    undoPresent = snap;
    syncUndoButtons();
  }

  function noteUndoNow() {
    if (undoLock || undoSuppress) return;
    var next = captureUndo();
    if (!next) return;
    if (!undoPresent) {
      undoPresent = next;
      syncUndoButtons();
      return;
    }
    if (sameUndo(undoPresent, next)) return;
    undoPast.push(undoPresent);
    if (undoPast.length > UNDO_CAP) undoPast.shift();
    undoPresent = next;
    undoFuture = [];
    syncUndoButtons();
  }

  function noteUndo() {
    if (undoLock || undoSuppress) return;
    var gen = undoGen;
    clearTimeout(undoTimer);
    undoTimer = setTimeout(function () {
      undoTimer = 0;
      if (gen !== undoGen) return;
      noteUndoNow();
    }, 80);
  }

  function flushUndo() {
    if (!undoTimer) return;
    clearTimeout(undoTimer);
    undoTimer = 0;
    noteUndoNow();
  }

  function resetUndoHistory() {
    undoGen++;
    clearTimeout(undoTimer);
    undoTimer = 0;
    undoPast = [];
    undoFuture = [];
    undoPresent = captureUndo();
    syncUndoButtons();
  }

  function undoAction() {
    if (undoLock) return;
    var started = (window.performance && performance.now) ? performance.now() : Date.now();
    flushUndo();
    if (!undoPast.length) return;
    undoFuture.push(undoPresent || captureUndo());
    if (undoFuture.length > UNDO_CAP) undoFuture.shift();
    applyUndoSnap(undoPast.pop());
    setStatus("Undone.");
    markHist("undoMs", started);
  }

  function redoAction() {
    if (undoLock) return;
    var started = (window.performance && performance.now) ? performance.now() : Date.now();
    flushUndo();
    if (!undoFuture.length) return;
    undoPast.push(undoPresent || captureUndo());
    if (undoPast.length > UNDO_CAP) undoPast.shift();
    applyUndoSnap(undoFuture.pop());
    setStatus("Redone.");
    markHist("redoMs", started);
  }

  function boot() {
    if (!engine || !time || !store) {
      setStatus("The replay scripts did not load.");
      return;
    }
    var idleBoot = window.requestIdleCallback || function (fn) { setTimeout(fn, 1); };
    idleBoot(function () { loadPropCatalog(); });
    chartUi = window.TscBacktestChart.create({
      $: $,
      S: S,
      engine: engine,
      time: time,
      uid: uid,
      esc: esc,
      px: px,
      instrumentById: instrumentById,
      onBracketDrag: function () {
        writeDist();
        renderTicket();
        renderPositions();
      },
      onBracketEnd: function () {
        renderTicket();
        renderPositions();
        scheduleSave();
        noteUndo();
      },
      onBracketCancel: function () {
        renderTicket();
        renderPositions();
        scheduleSave();
        noteUndo();
      },
      onBracketPrice: setBracketPrice,
      onReaddBracket: readdBracket,
      onReverse: reverseOpenPosition,
      onClose: function () { closeOpenPosition("Closed"); },
      onStudiesChange: function () { scheduleSave(); noteUndo(); },
      onIndicatorsOpen: function () {},
      onDrawingsChange: function () { scheduleSave(); noteUndo(); },
      onChartType: function () {
        syncLines();
        setTimeout(function () {
          scheduleSave();
          noteUndo();
        }, 0);
      },
      busyChange: busyChange,
      onUserPan: function () {
        glideGen += 1;
        if (S.rangeRaf) {
          cancelAnimationFrame(S.rangeRaf);
          S.rangeRaf = 0;
        }
      },
      onVisibleRange: function (range) {
        if (!range || !S.bars.length || S.painting || S.centering) return;
        var edge = chartWindow ? chartWindow.EDGE : 48;
        var nearLeft = range.from < edge;
        var nearRight = S.painted.length && range.to > S.painted.length - edge;
        if (nearLeft && moreBefore() && S.barWindow && S.barWindow.from <= (chartWindow ? chartWindow.CHUNK : 8000)) {
          if (!S.chunkLoading) {
            extendBars(-1).then(function () {
              paint(false, {
                edge: true,
                keepRange: true,
                follow: false,
                visibleFrom: range.from,
                visibleTo: range.to
              });
            });
          }
          return;
        }
        if (!nearLeft && !nearRight) return;
        paint(false, {
          edge: true,
          keepRange: true,
          follow: !S.painted.length || range.to >= S.painted.length - 3,
          visibleFrom: range.from,
          visibleTo: range.to
        });
      },
      historyState: function () { return { undo: undoPast.length, redo: undoFuture.length }; },
      onUndo: function () { undoAction(); },
      onRedo: function () { redoAction(); },
      onContextOrder: function (side, price, kind) { placeAt(side, price, kind); },
      onPrefillOrder: function (price, kind) { prefillOrder(price, kind); },
      orderQty: function () { return Math.max(1, Math.round(Number(S.settings.contracts) || 1)); },
      orderSymbol: function () { return contractSymbol(); },
      marketPrice: function () {
        var bar = S.bars.length ? S.bars[Math.min(S.cursor, S.bars.length - 1)] : null;
        return bar ? bar.c : null;
      },
      barPickActive: function () { return !!S.barPick; },
      onBarPick: onBarPick,
      repaint: function () { paint(false); },
      spec: function () {
        var inst = instrumentById(S.settings.instrument);
        var stop = S.settings.stopDist;
        var target = S.settings.targetDist;
        var rr = stop != null && target != null && stop > 0 && target > 0 ? target / stop : 2;
        return {
          tick: inst && inst.tick > 0 ? inst.tick : 0.01,
          pointValue: S.settings.pointValue || 1,
          contracts: S.settings.contracts || 1,
          rr: rr
        };
      }
    });
    S.studies = chartUi.defaultStudies();
    S.listMode = readListMode();
    S.filter = readHomeFilter();
    applyStatsOpen(readStatsOpen());
    bind();
    bindSide();
    bindMobileTerminal();
    document.addEventListener("tsc-auth", onCreditAuth);
    if (!window.LightweightCharts) setStatus("The chart library did not load. Reload the page.");
    showView("home");
    S.booting = false;
    refreshDatasets().catch(function () {});
    window.addEventListener("beforeunload", flushSave);
    window.addEventListener("pagehide", flushSave);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
