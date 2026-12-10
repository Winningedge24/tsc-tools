/* Replay UI. Bars stay in this browser. Chart: TradingView Lightweight Charts. */
(function () {
  "use strict";

  var engine = window.TscBacktest;
  var time = window.TscBacktestTime;
  var store = window.TscBacktestStore;
  var journal = window.TscBacktestJournal;
  var CAP = 1600;
  var VIEW_MODE_KEY = "tsc-bt-sessions-view";
  var chartUi = null;

  var S = {
    bars: [],
    meta: null,
    cursor: 0,
    engine: null,
    settings: defaultSettings(),
    sessionId: "",
    sessionName: "Replay",
    tf: "1m",
    speed: 2,
    vwapOn: true,
    vwapMode: "globex",
    studies: [],
    studyCache: {},
    bandFills: [],
    hover: null,
    playing: false,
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
    listMode: "list",
    picked: {},
    menuFor: ""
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
      dailyLoss: 1000
    };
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

  function phone() {
    return window.matchMedia("(max-width: 768px)").matches;
  }

  function setTicket(open) {
    var ticket = $("ticket");
    var backdrop = $("ticket-backdrop");
    var on = !!(open && phone());
    ticket.classList.toggle("is-open", on);
    if (phone() && !on) ticket.setAttribute("inert", "");
    else ticket.removeAttribute("inert");
    backdrop.hidden = !on;
    document.body.classList.toggle("bt-ticket-open", on);
    $("fab").setAttribute("aria-expanded", on ? "true" : "false");
    if (on && chartUi) chartUi.closeDrawSheet();
  }

  function showPanel(name) {
    ["trades", "results", "sessions", "data"].forEach(function (id) {
      var on = id === name;
      $("panel-" + id).hidden = !on;
      $("tab-" + id).setAttribute("aria-selected", on ? "true" : "false");
    });
    if (name === "results") renderStats();
    if (name === "sessions") renderSessions();
    document.body.classList.toggle("bt-reading", name !== "trades");
  }

  function readSettings() {
    S.settings.instrument = $("instrument").value || "MNQ";
    S.settings.pointValue = Math.max(0.0001, num($("point-value").value, S.settings.pointValue));
    S.settings.contracts = Math.max(1, num($("contracts").value, 1));
    S.settings.commission = Math.max(0, num($("commission").value, 0));
    S.settings.riskMode = $("mode-dollars").getAttribute("aria-pressed") === "true" ? "dollars" : "points";
    S.settings.stopDist = blankNum($("stop-dist").value);
    S.settings.targetDist = blankNum($("target-dist").value);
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
    setField("contracts", s.contracts);
    setField("commission", s.commission);
    setField("stop-dist", s.stopDist == null ? "" : s.stopDist);
    setField("target-dist", s.targetDist == null ? "" : s.targetDist);
    setField("session-name", S.sessionName);
    renderSessionTitle();
    writeProp();
    var speed = $("speed");
    if (speed && document.activeElement !== speed) speed.value = String(S.speed || 2);
    if (document.activeElement !== $("tf")) $("tf").value = S.tf || "1m";
    if (chartUi) chartUi.refreshTf();
    var dollars = s.riskMode === "dollars";
    $("mode-points").setAttribute("aria-pressed", dollars ? "false" : "true");
    $("mode-dollars").setAttribute("aria-pressed", dollars ? "true" : "false");
    $("stop-label").textContent = dollars ? "Stop ($)" : "Stop (points)";
    $("target-label").textContent = dollars ? "Target ($)" : "Target (points)";
  }

  function resetEngine() {
    S.engine = engine.createState({
      pointValue: S.settings.pointValue,
      commission: S.settings.commission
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
      out.push({ time: t, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.v });
    }
    return out;
  }

  function paint(reset) {
    if (!S.candle) return;
    var range = null;
    try { range = S.chart.timeScale().getVisibleLogicalRange(); } catch (err) { range = null; }
    var follow = !range || !S.painted.length || range.to >= S.painted.length - 3;
    var tfMs = engine.timeframeMs($("tf").value || "1m");
    var all = S.bars.length ? engine.aggregate(S.bars, 0, S.cursor, tfMs) : [];
    var candles = all.length > CAP ? all.slice(all.length - CAP) : all;
    var rows = chartRows(candles);
    var canUpdate = !reset && S.painted.length && rows.length && rows[0].time === S.painted[0].time;
    if (canUpdate && (rows.length === S.painted.length || rows.length === S.painted.length + 1)) {
      var last = rows[rows.length - 1];
      S.candle.update({ time: last.time, open: last.open, high: last.high, low: last.low, close: last.close });
    } else {
      S.candle.setData(rows.map(function (row) {
        return { time: row.time, open: row.open, high: row.high, low: row.low, close: row.close };
      }));
    }
    S.painted = rows;
    if (chartUi) chartUi.paintStudies(all, candles, rows);
    syncLines();
    if (reset || !range) {
      S.chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, rows.length - 90),
        to: rows.length + 5
      });
    } else if (follow && rows.length) {
      var width = Math.max(20, range.to - range.from);
      S.chart.timeScale().setVisibleLogicalRange({
        from: rows.length - width + 5,
        to: rows.length + 5
      });
    }
    if (chartUi) chartUi.afterPaint();
    renderClock();
  }

  function syncLines() {
    if (chartUi) chartUi.syncLines();
  }

  function distText(kind, price) {
    var pos = S.engine && S.engine.position;
    if (!pos || price == null) return "";
    var points = kind === "stop"
      ? (pos.side === "long" ? pos.entry - price : price - pos.entry)
      : (pos.side === "long" ? price - pos.entry : pos.entry - price);
    var shown = S.settings.riskMode === "dollars" ? points * pos.pointValue * pos.contracts : points;
    return trimNum(shown);
  }

  function writeDist() {
    var pos = S.engine && S.engine.position;
    if (!pos) return;
    setField("stop-dist", distText("stop", pos.stop));
    setField("target-dist", distText("target", pos.target));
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

  function renderClock() {
    if (!S.bars.length) {
      $("clock").textContent = "—";
      return;
    }
    var bar = S.bars[Math.min(S.cursor, S.bars.length - 1)];
    $("clock").textContent = time.formatEt(bar.t) + " ET · bar " + (S.cursor + 1).toLocaleString() + " / " + S.bars.length.toLocaleString();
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

  function renderTicket() {
    var pos = S.engine && S.engine.position;
    var atEnd = !S.bars.length || S.cursor >= endLimitIndex();
    $("btn-buy").disabled = !!pos || atEnd;
    $("btn-sell").disabled = !!pos || atEnd;
    $("breakeven").disabled = !pos;
    $("flatten").disabled = !pos;
    $("contracts").disabled = !!pos;
    $("instrument").disabled = !!pos;
    var open = $("open-line");
    var badge = $("pos-badge");
    if (!pos) {
      open.textContent = blockedByEnd()
        ? "Session complete. The replay reached the end date."
        : (atEnd ? "End of the data. Pick an earlier start to replay again." : "Flat. Buy or Sell fills on the next bar.");
      open.className = "bt-open";
      badge.hidden = true;
    } else {
      var mark = S.bars[S.cursor] ? engine.unrealized(S.engine, S.bars[S.cursor]) : 0;
      var signed = (mark > 0 ? "+" : "") + engine.money(mark);
      var text = (pos.side === "long" ? "Long " : "Short ") + pos.contracts + " @ " + px(pos.entry) + " · " + signed;
      open.textContent = text + " · stop " + px(pos.stop) + " · target " + px(pos.target);
      open.className = "bt-open " + (mark > 0 ? "good" : mark < 0 ? "bad" : "");
      badge.hidden = false;
      badge.textContent = text;
      badge.className = "bt-pos " + (mark > 0 ? "good" : mark < 0 ? "bad" : "");
    }
    var stop = S.settings.stopDist;
    var target = S.settings.targetDist;
    var qty = S.settings.contracts;
    var pv = S.settings.pointValue;
    var hint;
    if (S.settings.riskMode === "points") {
      hint = (stop == null ? "No stop" : "Risk " + engine.money(stop * pv * qty)) +
        (target == null ? "" : " · Target " + engine.money(target * pv * qty));
    } else {
      hint = "Dollars are converted with " + engine.money(pv) + " per point × " + qty + ".";
    }
    var cap = engine.contractLimit(S.prop, S.settings.instrument, qty);
    if (!cap.ok && !pos) {
      $("btn-buy").disabled = true;
      $("btn-sell").disabled = true;
      hint = cap.message;
    }
    $("risk-hint").textContent = hint;
    $("play").setAttribute("aria-pressed", S.playing ? "true" : "false");
    $("play").disabled = atEnd;
  }

  function renderTrades() {
    var trades = (S.engine && S.engine.trades) || [];
    $("trades-empty").hidden = trades.length > 0;
    $("export").disabled = !trades.length;
    $("to-journal").disabled = !trades.length;
    if (!trades.length) {
      $("trades-table").innerHTML = "";
      return;
    }
    var html = "<table><thead><tr><th>Time (ET)</th><th>Side</th><th>Qty</th><th>Entry</th><th>Exit</th><th>P&L</th><th>Why</th></tr></thead><tbody>";
    for (var i = trades.length - 1; i >= 0; i--) {
      var t = trades[i];
      var cls = t.pnl > 0 ? "good" : t.pnl < 0 ? "bad" : "";
      html += "<tr><td>" + esc(time.formatEt(t.entryTime)) + "</td><td>" + esc(t.side) + "</td><td>" +
        esc(t.contracts) + "</td><td>" + esc(px(t.entry)) + "</td><td>" + esc(px(t.exit)) +
        "</td><td class=\"" + cls + "\">" + esc(engine.money(t.pnl)) + "</td><td>" + esc(t.reason) + "</td></tr>";
    }
    html += "</tbody></table>";
    $("trades-table").innerHTML = html;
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
    var trades = (S.engine && S.engine.trades) || [];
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
    renderClock();
    updateBadge();
    renderTicket();
    renderTrades();
    renderProp();
    renderSessionTitle();
    if (!$("panel-results").hidden) renderStats();
    if ($("panel-sessions") && !$("panel-sessions").hidden && !S.playing) renderSessions();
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

  function adopt(dataset, fresh) {
    pause();
    S.bars = dataset.bars || [];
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
      resetEngine();
      S.cursor = openingCursor(S.bars);
      S.createdAt = new Date().toISOString();
      S.notes = "";
      S.rangeStart = null;
    }
    if (S.bars.length) {
      S.cursor = Math.max(0, Math.min(S.cursor, S.bars.length - 1));
      if (S.rangeStart == null) S.rangeStart = S.bars[S.cursor].t;
      writeStart(S.bars[S.cursor].t);
      var first = time.utcToEtParts(S.bars[0].t);
      var last = time.utcToEtParts(S.bars[S.bars.length - 1].t);
      function iso(p) {
        return p.year + "-" + (p.month < 10 ? "0" : "") + p.month + "-" + (p.day < 10 ? "0" : "") + p.day;
      }
      $("start-date").min = iso(first);
      $("start-date").max = iso(last);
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
    var detail = S.bars.length
      ? S.bars.length.toLocaleString() + " bars, " + time.formatEt(S.bars[0].t) + " ET through " + time.formatEt(S.bars[S.bars.length - 1].t) + " ET."
      : "No bars loaded.";
    $("data-detail").textContent = detail + " Saved in this browser. A replay remembers the cursor, the trades, the settings, and the drawings.";
    if (S.meta && $("dataset").value !== S.meta.id) $("dataset").value = S.meta.id;
    scheduleSave();
  }

  function revealTo(index) {
    if (!S.engine || index === S.cursor) return;
    var limit = endLimitIndex();
    if (index > limit) index = limit;
    if (index === S.cursor) return;
    var result = engine.advance(S.engine, S.bars, S.cursor, index);
    S.cursor = result.cursor;
    paint(false);
    renderLive();
    var notes = [];
    result.events.forEach(function (event) {
      if (event.type === "fill") {
        notes.push((event.position.side === "long" ? "Bought" : "Sold") + " " + event.position.contracts + " @ " + px(event.position.entry));
      } else if (event.type === "close") {
        notes.push(event.trade.reason + " " + engine.money(event.trade.pnl));
      }
    });
    if (notes.length) setStatus(notes.join(" · "));
    scheduleSave();
  }

  function stepChart() {
    if (!S.bars.length || blockedByEnd() || S.cursor >= S.bars.length - 1) {
      if (blockedByEnd()) markSessionComplete();
      return false;
    }
    var next = engine.stepCursor(S.bars, S.cursor, engine.timeframeMs($("tf").value || "1m"));
    var limit = endLimitIndex();
    if (next > limit) next = limit;
    if (next === S.cursor) {
      if (blockedByEnd()) markSessionComplete();
      return false;
    }
    revealTo(next);
    if (blockedByEnd()) markSessionComplete();
    return true;
  }

  function play() {
    if (S.playing || !S.bars.length) return;
    S.playing = true;
    renderTicket();
    var speed = Math.max(1, Number($("speed").value) || 1);
    var ms = Math.max(40, Math.round(420 / speed));
    S.timer = setInterval(function () {
      if (!stepChart()) pause();
    }, ms);
  }

  function pause() {
    S.playing = false;
    if (S.timer) clearInterval(S.timer);
    S.timer = null;
    if ($("play")) $("play").setAttribute("aria-pressed", "false");
  }

  function place(side) {
    if (!S.engine || S.engine.position || S.cursor >= S.bars.length - 1) return;
    readSettings();
    var cap = engine.contractLimit(S.prop, S.settings.instrument, S.settings.contracts);
    if (!cap.ok) {
      setStatus(cap.message);
      renderTicket();
      return;
    }
    engine.queueMarket(S.engine, {
      id: uid("tr"),
      side: side,
      contracts: S.settings.contracts,
      riskMode: S.settings.riskMode,
      stopDist: S.settings.stopDist,
      targetDist: S.settings.targetDist
    });
    revealTo(S.cursor + 1);
  }

  function seek(utc) {
    if (!S.bars.length || utc == null) return;
    var idx = engine.indexAtOrAfter(S.bars, utc);
    if (idx < 0) {
      setStatus("No bar at that time. Data ends " + time.formatEt(S.bars[S.bars.length - 1].t) + " ET.");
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
    else setStatus("Replay at " + time.formatEt(S.bars[idx].t) + " ET. Bars after this stay hidden.");
    scheduleSave();
  }

  function firmLabel(id) {
    var firms = engine.PROP_FIRMS || [];
    for (var i = 0; i < firms.length; i++) if (firms[i].id === id) return firms[i].label;
    return "Custom";
  }

  function planLabel(id) {
    var plan = engine.propPlan(id);
    return plan ? plan.label : "Custom numbers";
  }

  function fillFirmSelect() {
    var sel = $("prop-firm");
    if (!sel || sel.options.length) return;
    sel.innerHTML = engine.PROP_FIRMS.map(function (firm) {
      return "<option value=\"" + esc(firm.id) + "\">" + esc(firm.label) + "</option>";
    }).join("");
  }

  function fillPlanSelect(firm, selected) {
    var sel = $("prop-plan");
    if (!sel) return;
    var list = firm === "custom" ? [] : engine.PROP_PLANS.filter(function (plan) { return plan.firm === firm; });
    var html = list.map(function (plan) {
      return "<option value=\"" + esc(plan.id) + "\">" + esc(plan.label) + "</option>";
    }).join("");
    html += "<option value=\"custom\">Custom numbers</option>";
    sel.innerHTML = html;
    var known = selected === "custom" || list.some(function (plan) { return plan.id === selected; });
    sel.value = known ? selected : (list[0] ? list[0].id : "custom");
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
  }

  function applyPropPlan(id) {
    var plan = engine.propPlan(id);
    if (!plan) return;
    var enabled = $("prop-on") && $("prop-on").checked;
    S.prop = engine.copyPlan(plan);
    S.prop.enabled = !!enabled;
    writeProp();
    renderProp();
  }

  function currentPropView() {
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

  function renderProp() {
    if (!$("prop-status")) return;
    var view = currentPropView();
    $("prop-balance").textContent = engine.money(view.balance);
    $("prop-distance").textContent = view.distance == null ? "—" : engine.money(view.distance);
    $("prop-daily").textContent = S.prop && S.prop.enabled && S.prop.dailyLossLimit > 0
      ? engine.money(view.dailyLossUsed) + " / " + engine.money(S.prop.dailyLossLimit)
      : (S.prop && S.prop.enabled ? "None" : "—");
    var pct = view.progress == null ? "—" : Math.max(0, view.progress * 100).toFixed(0) + "%";
    $("prop-progress").textContent = pct;
    $("prop-consistency-out").textContent = view.consistency == null ? "—" : (view.consistency * 100).toFixed(0) + "%" + (view.consistencyLimit ? " / " + Math.round(view.consistencyLimit * 100) + "%" : "");
    $("prop-status").textContent = view.status;
    $("prop-detail").textContent = view.detail || "";
    var box = $("prop-status").parentNode;
    box.className = "bt-prop-stat" + (view.status === "Passed" ? " is-ok" : view.status === "Failed" ? " is-bad" : view.dailyHit ? " is-warn" : "");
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
      propDetail: view.detail || ""
    };
  }

  function captureSession() {
    if (!S.meta || !S.sessionId) return null;
    if (!S.createdAt) S.createdAt = new Date().toISOString();
    var trades = S.engine ? S.engine.trades : [];
    var progress = cursorProgress();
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
      datasetId: S.meta.id,
      cursor: S.cursor,
      rangeStart: S.rangeStart,
      tf: $("tf").value || S.tf || "1m",
      speed: Number($("speed").value) || 2,
      vwapOn: chartUi ? chartUi.vwapOn() : S.vwapOn !== false,
      vwapMode: S.vwapMode,
      indicators: chartUi ? chartUi.captureIndicators() : S.studies,
      trades: trades,
      position: S.engine ? S.engine.position : null,
      settings: S.settings,
      prop: S.prop,
      drawings: chartUi ? chartUi.exportDrawings() : [],
      summary: sessionSummary(trades),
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
    if (start && end) return time.formatEt(start) + " – " + time.formatEt(end);
    return time.formatEt(start || end);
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
    var el = $("tv-session");
    if (el) el.textContent = S.sessionName || "Replay";
    var name = $("replay-name");
    if (name) name.textContent = S.sessionName || "Replay";
    var bal = $("replay-balance");
    if (!bal) return;
    var net = 0;
    var trades = (S.engine && S.engine.trades) || [];
    for (var i = 0; i < trades.length; i++) net += Number(trades[i].pnl) || 0;
    bal.textContent = engine.money((Number(S.startBalance) || 0) + net);
  }

  function sessionActions(id, current) {
    var reopen = current ? "" :
      "<button type=\"button\" class=\"btn\" data-session-act=\"open\" data-session=\"" + esc(id) + "\">Reopen</button>";
    return "<div class=\"bt-session-actions\">" + reopen +
      "<button type=\"button\" class=\"btn\" data-session-act=\"copy\" data-session=\"" + esc(id) + "\">Duplicate</button>" +
      "<button type=\"button\" class=\"btn\" data-session-act=\"delete\" data-session=\"" + esc(id) + "\">Delete</button>" +
      "</div>";
  }

  function sessionNameField(session, row, current) {
    var pill = current ? "<span class=\"bt-pill current\">Current</span>" : "";
    return "<div class=\"bt-session-name\"><input data-session-name=\"" + esc(session.id) + "\" value=\"" + esc(row.name) + "\" maxlength=\"80\" aria-label=\"Session name\">" + pill + "</div>";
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
    var empty = $("sessions-empty");
    if (empty) empty.hidden = list.length > 0;
    var syncNote = $("sessions-sync");
    if (syncNote) syncNote.hidden = !!(store.isSignedIn && store.isSignedIn());
    var active = document.activeElement;
    var editing = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA");
    if (editing && $("panel-sessions") && $("panel-sessions").contains(active)) return;
    var table = $("session-table");
    var cards = $("session-cards");
    if (!table || !cards) return;
    if (!list.length) {
      table.innerHTML = "";
      cards.innerHTML = "";
      return;
    }
    var head = "<table><thead><tr><th>Name</th><th>Date</th><th>Data</th><th>Range (ET)</th><th>TF</th><th>Prop</th><th>Trades</th><th>Net</th><th>Win</th><th>PF</th><th>Max DD</th><th>Result</th><th></th></tr></thead><tbody>";
    var cardHtml = "";
    var currentId = S.sessionId || book.activeId;
    list.forEach(function (session) {
      var row = sessionRow(session);
      var current = session.id === currentId;
      var mark = current ? " class=\"is-current\" aria-current=\"true\"" : "";
      var netCls = (session.summary && session.summary.net > 0) ? "good" : (session.summary && session.summary.net < 0) ? "bad" : "";
      head += "<tr" + mark + "><td>" + sessionNameField(session, row, current) + "</td><td>" +
        esc(row.when) + "</td><td>" + esc(row.symbol || row.data) + "</td><td>" + esc(row.range) + "</td><td>" + esc(row.tf) + "</td><td>" + esc(row.prop) +
        "</td><td>" + esc(row.trades) + "</td><td class=\"" + netCls + "\">" + esc(row.net) + "</td><td>" + esc(row.win) + "</td><td>" + esc(row.pf) +
        "</td><td>" + esc(row.dd) + "</td><td><span class=\"bt-pill " + row.pill + "\">" + esc(row.status) + "</span></td><td>" + sessionActions(session.id, current) +
        "<textarea data-session-notes=\"" + esc(session.id) + "\" rows=\"2\" maxlength=\"500\" aria-label=\"Session notes\">" + esc(row.notes) + "</textarea></td></tr>";
      cardHtml += "<article class=\"bt-session-card" + (current ? " is-current" : "") + "\"" + (current ? " aria-current=\"true\"" : "") + "><h3>" + sessionNameField(session, row, current) + "</h3>" +
        "<p class=\"bt-session-meta\">" + esc(row.when) + " · " + esc(row.symbol || row.data) + " · " + esc(row.tf) + "</p>" +
        "<p class=\"bt-session-meta\">" + esc(row.range) + "</p>" +
        "<div class=\"bt-session-stats\"><span>" + esc(row.trades) + " trades</span><span class=\"" + netCls + "\">" + esc(row.net) + "</span><span>Win " + esc(row.win) +
        "</span><span>PF " + esc(row.pf) + "</span><span>DD " + esc(row.dd) + "</span><span class=\"bt-pill " + row.pill + "\">" + esc(row.status) + "</span></div>" +
        "<p class=\"bt-session-meta\">" + esc(row.prop) + (row.detail ? " · " + esc(row.detail) : "") + "</p>" +
        "<textarea data-session-notes=\"" + esc(session.id) + "\" rows=\"2\" maxlength=\"500\" aria-label=\"Session notes\">" + esc(row.notes) + "</textarea>" +
        sessionActions(session.id, current) + "</article>";
    });
    table.innerHTML = head + "</tbody></table>";
    cards.innerHTML = cardHtml;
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
    var lines = ["name,date,symbol,dataset,range_start_et,range_end_et,timeframe,prop_firm,prop_plan,trades,net,win_rate,profit_factor,max_drawdown,prop_result,notes"];
    list.forEach(function (session) {
      var row = sessionRow(session);
      var summary = session.summary || {};
      lines.push([
        row.name, row.when, row.symbol, row.data,
        summary.rangeStart ? time.formatEt(summary.rangeStart) : "",
        summary.rangeEnd ? time.formatEt(summary.rangeEnd) : "",
        row.tf, summary.firm || "", summary.plan || "", row.trades,
        summary.net == null ? "" : summary.net,
        summary.winRate == null ? "" : summary.winRate,
        summary.profitFactor == null || summary.profitFactor === Infinity ? "" : summary.profitFactor,
        summary.maxDrawdown == null ? "" : summary.maxDrawdown,
        row.status, row.notes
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
    if (S.waitingSession) return;
    var session = captureSession();
    if (!session) return;
    try {
      var book = store.readSessions();
      var idx = -1;
      for (var i = 0; i < book.sessions.length; i++) if (book.sessions[i].id === session.id) idx = i;
      if (idx === -1) book.sessions.push(session);
      else book.sessions[idx] = session;
      if (book.sessions.length > 40) book.sessions = book.sessions.slice(book.sessions.length - 40);
      book.activeId = session.id;
      store.writeSessions(book);
      if (!S.playing) renderSessions();
    } catch (err) { /* private mode can refuse storage */ }
  }

  function scheduleSave() {
    if (S.booting) return;
    clearTimeout(S.saveTimer);
    S.saveTimer = setTimeout(saveSession, 350);
  }

  function applySessionFields(session, dataset) {
    S.settings = session.settings || defaultSettings();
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
    S.createdAt = session.createdAt || session.updatedAt || "";
    S.rangeStart = session.rangeStart || null;
    S.prop = session.prop ? engine.copyPlan(session.prop) : engine.defaultProp();
    S.tf = session.tf || (session.summary && session.summary.tf) || "1m";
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
    return store.getDataset(session.datasetId).then(function (dataset) {
      if (!dataset) {
        holdForDataset(session);
        return;
      }
      resumeWithDataset(session, dataset);
    }).catch(function () {
      holdForDataset(session);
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
    store.putDataset(dataset).then(refreshDatasets).catch(function () {});
    if (takeWaiting(dataset)) return;
    adopt(dataset, true);
    var extra = (result.warnings || []).filter(Boolean).join(" ");
    setStatus(result.bars.length.toLocaleString() + " bars from " + sourceLabel(result.format) + (symbol ? " · " + symbol : "") + (extra ? ". " + extra : "."));
  }

  function parseText(text, options) {
    setStatus("Parsing…");
    var worker = null;
    try { worker = new Worker("worker.js"); } catch (err) { worker = null; }
    if (!worker) {
      try { applyParse(window.TscBacktestParse.parse(text, options || {}), options || {}); }
      catch (err2) { setStatus("Could not parse that file."); }
      return;
    }
    worker.onmessage = function (event) {
      worker.terminate();
      var data = event.data || {};
      if (!data.ok) {
        setStatus(data.error || "Could not parse that file.");
        return;
      }
      applyParse(data.result, options || {});
    };
    worker.onerror = function () {
      worker.terminate();
      try { applyParse(window.TscBacktestParse.parse(text, options || {}), options || {}); }
      catch (err3) { setStatus("Could not parse that file."); }
    };
    worker.postMessage({ id: uid("parse"), text: text, options: options || {} });
  }

  function onFile(file) {
    if (!file) return;
    if (!S.waitingSession && dirty() && !window.confirm("Load this file? Trades in this replay will be cleared.")) {
      $("file").value = "";
      return;
    }
    setStatus("Reading " + file.name + "…");
    var reader = new FileReader();
    reader.onload = function () {
      S.pendingText = String(reader.result || "");
      S.pendingName = file.name;
      $("file").value = "";
      parseText(S.pendingText, {});
    };
    reader.onerror = function () { setStatus("That file could not be read."); };
    reader.readAsText(file);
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
    $("instrument").innerHTML = engine.INSTRUMENTS.map(function (item) {
      var suffix = item.id === "custom" ? "" : " · $" + item.pointValue + "/pt";
      return "<option value=\"" + item.id + "\">" + item.label + suffix + "</option>";
    }).join("");
  }

  function bind() {
    fillSelects();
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
      store.getDataset(id).then(function (dataset) {
        if (!dataset) return;
        if (takeWaiting(dataset)) return;
        adopt(dataset, true);
        setStatus("Loaded " + (dataset.demo ? "Demo data: BTC" : dataset.name) + ".");
      }).catch(function () { setStatus("That saved file could not be opened."); });
    });
    $("use-symbol").addEventListener("click", function () {
      if (!S.pendingText) return;
      parseText(S.pendingText, { symbol: $("symbol").value });
    });
    $("play").addEventListener("click", play);
    $("pause").addEventListener("click", pause);
    $("step").addEventListener("click", function () { pause(); stepChart(); });
    $("speed").addEventListener("change", function () {
      if (S.playing) { pause(); play(); }
      scheduleSave();
    });
    $("tf").addEventListener("change", function () {
      S.tf = this.value;
      if (chartUi) chartUi.refreshTf();
      S.painted = [];
      paint(true);
      if (S.meta && S.meta.barMs && S.meta.barMs > engine.timeframeMs(S.tf) * 1.5) {
        setStatus("These bars are wider than " + S.tf + ", so a smaller timeframe cannot add detail.");
      }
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
    $("btn-buy").addEventListener("click", function () { place("long"); });
    $("btn-sell").addEventListener("click", function () { place("short"); });
    $("breakeven").addEventListener("click", function () {
      if (!engine.breakeven(S.engine)) return;
      writeDist();
      syncLines();
      renderTicket();
      scheduleSave();
      setStatus("Stop moved to the entry.");
    });
    $("flatten").addEventListener("click", function () {
      if (!S.engine.position) return;
      var bar = S.bars[S.cursor];
      var closed = engine.closeManual(S.engine, bar, S.cursor);
      syncLines();
      renderLive();
      scheduleSave();
      if (closed) setStatus("Closed at " + px(closed.trade.exit) + " · " + engine.money(closed.trade.pnl));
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
    ["contracts", "commission", "stop-dist", "target-dist", "session-name"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        readSettings();
        if (id === "stop-dist" || id === "target-dist") applyBracket();
        if (chartUi && (id === "contracts" || id === "point-value")) chartUi.afterPaint();
        renderTicket();
        if (!$("panel-results").hidden) renderStats();
        scheduleSave();
      });
    });
    function setMode(dollars) {
      if ((S.settings.riskMode === "dollars") === dollars) return;
      readSettings();
      var scale = S.settings.pointValue * Math.max(1, S.settings.contracts);
      if (scale > 0) {
        if (S.settings.stopDist != null) S.settings.stopDist = dollars ? S.settings.stopDist * scale : S.settings.stopDist / scale;
        if (S.settings.targetDist != null) S.settings.targetDist = dollars ? S.settings.targetDist * scale : S.settings.targetDist / scale;
      }
      S.settings.riskMode = dollars ? "dollars" : "points";
      writeSettings();
      if (S.engine && S.engine.position) applyBracket();
      renderTicket();
      scheduleSave();
    }
    $("mode-points").addEventListener("click", function () { setMode(false); });
    $("mode-dollars").addEventListener("click", function () { setMode(true); });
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
          var saved = store.readSessions();
          saved.sessions = saved.sessions.filter(function (item) { return item.id !== id; });
          if (saved.activeId === id) saved.activeId = "";
          store.writeSessions(saved);
          if (id === S.sessionId) {
            S.sessionId = uid("sess");
            S.notes = "";
            S.createdAt = new Date().toISOString();
            resetEngine();
            renderLive();
            saveSession();
          } else renderSessions();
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
        readProp();
        renderProp();
      } else applyPropPlan(this.value);
      scheduleSave();
    });
    ["prop-account", "prop-target", "prop-loss", "prop-buffer", "prop-dll", "prop-mini", "prop-micro", "prop-consistency", "prop-days"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        if ($("prop-plan").value !== "custom") $("prop-plan").value = "custom";
        readProp();
        renderProp();
        renderTicket();
        scheduleSave();
      });
    });
    ["prop-dd-type", "prop-lock", "prop-dll-mode", "prop-consistency-of"].forEach(function (id) {
      $(id).addEventListener("change", function () {
        if ($("prop-plan").value !== "custom") $("prop-plan").value = "custom";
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
      var book = store.readSessions();
      book.sessions = book.sessions.filter(function (session) { return session.id !== S.sessionId; });
      book.activeId = "";
      store.writeSessions(book);
      S.sessionId = uid("sess");
      S.notes = "";
      S.createdAt = new Date().toISOString();
      S.rangeStart = S.bars[S.cursor] ? S.bars[S.cursor].t : null;
      resetEngine();
      renderLive();
      saveSession();
    });
    $("delete-data").addEventListener("click", function () {
      if (!S.meta) return;
      if (S.meta.demo) {
        setStatus("The BTC demo stays available. Refresh it, or upload your own file.");
        return;
      }
      if (!window.confirm("Delete the saved copy of this file from this browser?")) return;
      var id = S.meta.id;
      store.deleteDataset(id).then(function () {
        var book = store.readSessions();
        book.sessions = book.sessions.filter(function (session) { return session.datasetId !== id; });
        book.activeId = "";
        store.writeSessions(book);
        return refreshDatasets();
      }).then(function () { return loadDemo(false); }).catch(function () { loadDemo(false); });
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
    $("open-help").addEventListener("click", function () {
      showPanel("data");
      var help = $("data-help");
      if (help && help.scrollIntoView) help.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("fab").addEventListener("click", function () { setTicket(true); });
    $("ticket-close").addEventListener("click", function () { setTicket(false); });
    $("ticket-backdrop").addEventListener("click", function () { setTicket(false); });
    if (chartUi) chartUi.bindChrome();
    if (store.onChange) {
      store.onChange(function () {
        renderSessions();
        if (S.view !== "replay") renderHome();
      });
    }
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeSessionMenu();
        var rename = $("rename-dialog");
        if (rename && rename.open && rename.close) rename.close();
        setTicket(false);
        if (chartUi) chartUi.closeOverlays();
        return;
      }
      if (S.view !== "replay") return;
      var tag = (event.target && event.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "select" || tag === "textarea" || (event.target && event.target.isContentEditable)) return;
      if ((event.key === "Delete" || event.key === "Backspace") && chartUi && chartUi.deleteSelected()) {
        event.preventDefault();
        return;
      }
      if (event.key === " ") {
        event.preventDefault();
        if (S.playing) pause();
        else play();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        pause();
        stepChart();
      }
    });
    var mq = window.matchMedia("(max-width: 768px)");
    function onPhone() { setTicket(false); }
    if (mq.addEventListener) mq.addEventListener("change", onPhone);
    else if (mq.addListener) mq.addListener(onPhone);
    setTicket(false);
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
      ensureChart();
      renderSessionTitle();
      if (window.requestAnimationFrame) {
        requestAnimationFrame(function () {
          if (S.bars.length) paint(true);
          if (chartUi) chartUi.afterPaint();
        });
      }
    }
    if (window.scrollTo) window.scrollTo(0, 0);
  }

  function renderHome() {
    var list = sortedSessions();
    var syncNote = $("home-sync");
    if (syncNote) syncNote.hidden = !!(store.isSignedIn && store.isSignedIn());
    renderContinue(list);
    renderStatsCard(list);
    renderSessionRows(list);
    var listBtn = $("view-list");
    var gridBtn = $("view-grid");
    if (listBtn) listBtn.setAttribute("aria-pressed", S.listMode === "list" ? "true" : "false");
    if (gridBtn) gridBtn.setAttribute("aria-pressed", S.listMode === "grid" ? "true" : "false");
    var rows = $("session-rows");
    if (rows) rows.className = "bt-rows is-" + (S.listMode === "grid" ? "grid" : "list");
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

  function renderStatsCard(list) {
    var trades = [];
    (list || []).forEach(function (session) {
      (session.trades || []).forEach(function (trade) { trades.push(trade); });
    });
    var stats = engine.summarize(trades, {});
    var tradesEl = $("stat-trades");
    var winEl = $("stat-win");
    var netEl = $("stat-net");
    var pfEl = $("stat-pf");
    if (tradesEl) tradesEl.textContent = String(stats.count || 0);
    if (winEl) winEl.textContent = stats.winRate == null ? "—" : (stats.winRate * 100).toFixed(1) + "%";
    if (netEl) {
      netEl.textContent = engine.money(stats.net || 0);
      netEl.className = stats.net > 0 ? "good" : stats.net < 0 ? "bad" : "";
    }
    if (pfEl) pfEl.textContent = fmtPf(stats.profitFactor);
  }

  function renderSessionRows(list) {
    var host = $("session-rows");
    var empty = $("home-empty");
    if (!host) return;
    var filtered = (list || []).filter(function (session) {
      if (S.filter === "active") return sessionStatusOf(session) === "active";
      if (S.filter === "completed") return sessionStatusOf(session) === "completed";
      return true;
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
      var checked = S.picked[session.id] ? " checked" : "";
      return "<article class=\"bt-row\">" +
        "<label class=\"bt-pick\"><input type=\"checkbox\" data-pick=\"" + id + "\"" + checked + " aria-label=\"Select " + esc(name) + "\"></label>" +
        "<button type=\"button\" class=\"bt-play\" data-open=\"" + id + "\" aria-label=\"Play " + esc(name) + "\">" + play + "</button>" +
        "<div class=\"bt-row-main\">" +
          "<button type=\"button\" class=\"bt-row-name\" data-open=\"" + id + "\">" + esc(name) + "</button>" +
          "<div class=\"bt-row-meta\"><span>" + count + (count === 1 ? " trade" : " trades") + "</span>" +
            (symbol ? "<span class=\"bt-pill\">" + esc(symbol) + "</span>" : "") +
          "</div></div>" +
        "<button type=\"button\" class=\"bt-more\" data-more=\"" + id + "\" aria-expanded=\"false\" aria-label=\"Actions for " + esc(name) + "\">⋮</button>" +
        "</article>";
    }).join("");
  }

  function updateBulk() {
    var ids = Object.keys(S.picked).filter(function (id) { return S.picked[id]; });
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
    var idx = engine.indexAtOrAfter(S.bars, Number(utc));
    if (idx < 0) {
      setStatus("No bar at the start date. Data ends " + time.formatEt(S.bars[S.bars.length - 1].t) + " ET.");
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
      setStatus("Replay at " + time.formatEt(S.bars[idx].t) + " ET. Bars after this stay hidden.");
      scheduleSave();
    }
  }

  function launchSession(session, atStart) {
    if (!session) return Promise.resolve();
    showView("replay");
    if (!session.datasetId) {
      S.awaitingData = true;
      holdForDataset(session);
      return Promise.resolve();
    }
    S.awaitingData = false;
    return store.getDataset(session.datasetId).then(function (dataset) {
      if (!dataset) {
        holdForDataset(session);
        return;
      }
      resumeWithDataset(session, dataset);
      if (atStart) placeCursorAt(Number(session.start));
    }).catch(function () {
      holdForDataset(session);
    });
  }

  function openStoredSession(id) {
    var session = sessionById(id);
    if (!session) return;
    closeSessionMenu();
    var now = new Date().toISOString();
    session.last_opened_at = now;
    patchSession(id, function (item) { item.last_opened_at = now; });
    launchSession(session, false);
  }

  function leaveReplay() {
    pause();
    if (S.saveTimer) {
      clearTimeout(S.saveTimer);
      S.saveTimer = null;
    }
    saveSession();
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
    var vwapOn = true;
    var vwapMode = String(fields.symbol).toUpperCase().indexOf("BTC") === 0 ? "utc" : "globex";
    var layout = { mode: "scratch" };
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
      trades: [],
      position: null,
      settings: settings,
      prop: engine.defaultProp(),
      drawings: [],
      summary: {
        symbol: fields.symbol,
        datasetName: fields.symbol,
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

  function parseEtLocal(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || "");
    if (!match) return null;
    return time.etWallToUtcMs(Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]), 0);
  }

  function readCreateForm() {
    var name = $("create-name").value.trim();
    var symbol = $("create-symbol").value.trim();
    var startRaw = $("create-start").value;
    var endRaw = $("create-end").value;
    var start = parseEtLocal(startRaw);
    var end = parseEtLocal(endRaw);
    var balanceRaw = $("create-balance").value.trim();
    var balance = Number(balanceRaw);
    var errors = [];
    if (!name) errors.push("Session name is required.");
    else if (name.length > 80) errors.push("Session name must be 80 characters or fewer.");
    if (!symbol) errors.push("Symbol is required.");
    if (!startRaw) errors.push("Start date is required.");
    else if (start == null) errors.push("Start date is not valid.");
    if (!endRaw) errors.push("End date is required.");
    else if (end == null) errors.push("End date is not valid.");
    if (start != null && end != null && !(end > start)) errors.push("End date must be after the start date.");
    if (!balanceRaw || !isFinite(balance) || balance <= 0) errors.push("Start balance is required.");
    return {
      errors: errors,
      name: name.slice(0, 80),
      description: $("create-desc").value.slice(0, 500),
      symbol: symbol.slice(0, 32),
      start: start,
      end: end,
      balance: balance,
      layoutId: $("create-layout").value || ""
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

  function markBalanceButtons() {
    var value = Number($("create-balance").value);
    document.querySelectorAll("[data-balance]").forEach(function (btn) {
      btn.classList.toggle("is-on", Number(btn.getAttribute("data-balance")) === value);
    });
  }

  function prepareCreateForm() {
    var form = $("create-form");
    if (form) form.reset();
    var err = $("create-error");
    if (err) err.textContent = "";
    fillSymbolOptions();
    fillLayoutOptions();
    markBalanceButtons();
    var name = $("create-name");
    if (name && name.focus) name.focus();
  }

  function submitCreate(event) {
    event.preventDefault();
    var fields = readCreateForm();
    var err = $("create-error");
    if (fields.errors.length) {
      if (err) err.textContent = fields.errors[0];
      return;
    }
    if (err) err.textContent = "";
    var source = fields.layoutId ? sessionById(fields.layoutId) : null;
    var session = buildSession(fields, source);
    var launch = function (rows) {
      S.datasets = rows || S.datasets || [];
      var match = matchDataset(S.datasets, session.symbol);
      if (match) session.datasetId = match.id;
      rememberSession(session);
      launchSession(session, true);
    };
    store.listDatasets().then(launch).catch(function () { launch(S.datasets); });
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
    ids.forEach(function (id) { drop[id] = true; });
    var book = store.readSessions();
    book.sessions = book.sessions.filter(function (session) { return !drop[session.id]; });
    if (drop[book.activeId]) {
      book.activeId = book.sessions.length ? String(book.sessions[book.sessions.length - 1].id) : "";
    }
    store.writeSessions(book);
    ids.forEach(function (id) { delete S.picked[id]; });
    if (drop[S.sessionId]) {
      S.sessionId = "";
      S.meta = null;
      S.bars = [];
      S.waitingSession = null;
      S.awaitingData = false;
      resetEngine();
    }
    closeSessionMenu();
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
    if (top + 200 > window.innerHeight) top = Math.max(8, rect.top - 4 - menu.offsetHeight);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
  }

  function bindHome() {
    $("create-open").addEventListener("click", function () { showView("create"); });
    $("create-cancel").addEventListener("click", function () { showView("home"); });
    $("create-form").addEventListener("submit", submitCreate);
    $("create-balance").addEventListener("input", markBalanceButtons);
    document.querySelectorAll("[data-balance]").forEach(function (btn) {
      btn.addEventListener("click", function () {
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
      this.setAttribute("aria-expanded", open ? "false" : "true");
      $("stats-body").hidden = open;
    });
    document.querySelectorAll("[data-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        S.filter = btn.getAttribute("data-filter") || "all";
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
      var more = event.target.closest ? event.target.closest("[data-more]") : null;
      if (more) {
        event.stopPropagation();
        var id = more.getAttribute("data-more");
        if (S.menuFor === id && !$("session-menu").hidden) closeSessionMenu();
        else openSessionMenu(id, more);
        return;
      }
      var open = event.target.closest ? event.target.closest("[data-open]") : null;
      if (!open) return;
      openStoredSession(open.getAttribute("data-open"));
    });
    $("session-rows").addEventListener("change", function (event) {
      var id = event.target.getAttribute && event.target.getAttribute("data-pick");
      if (!id) return;
      if (event.target.checked) S.picked[id] = true;
      else delete S.picked[id];
      updateBulk();
    });
    $("bulk-delete").addEventListener("click", function () {
      var ids = Object.keys(S.picked).filter(function (id) { return S.picked[id]; });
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
      if (act === "rename") beginRename(session);
      else if (act === "duplicate") duplicateStored(session);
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

  function boot() {
    if (!engine || !time || !store) {
      setStatus("The replay scripts did not load.");
      return;
    }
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
      },
      onBracketEnd: function () { scheduleSave(); },
      onStudiesChange: function () { scheduleSave(); },
      onDrawingsChange: function () { scheduleSave(); },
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
    bind();
    if (!window.LightweightCharts) setStatus("The chart library did not load. Reload the page.");
    showView("home");
    S.booting = false;
    var ready = store.whenReady ? store.whenReady() : Promise.resolve({ signedIn: false, hydrated: false });
    ready.then(function () {
      return refreshDatasets();
    }).then(function () {
      renderHome();
      renderSessions();
    }).catch(function () {
      renderHome();
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
