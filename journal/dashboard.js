/* Paints the journal dashboard from TscJournal.dashboardModel.
   Numbers come from the trades passed in. Empty views stay empty. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscJournalDash = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var bound = false;
  var selectTrade = null;
  var plotData = {};
  var lastChartModel = null, lastMoneyFormatter = null;
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function journalApi() {
    return (typeof globalThis !== "undefined" && globalThis.TscJournal) || null;
  }

  function esc(value) {
    var api = journalApi();
    if (api && api.escapeHtml) return api.escapeHtml(value == null ? "" : value);
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function money(formatMoney, value) {
    if (value == null || !Number.isFinite(Number(value))) return "—";
    if (typeof formatMoney === "function") return formatMoney(value);
    return String(value);
  }

  function pct(rate) {
    if (rate == null || !Number.isFinite(Number(rate))) return "—";
    return (Number(rate) * 100).toFixed(1) + "%";
  }

  function factorText(value) {
    if (value == null) return "—";
    if (value === "infinite") return "∞";
    if (!Number.isFinite(Number(value))) return "—";
    return Number(value).toFixed(2);
  }

  function ratioText(value) {
    if (value == null) return "—";
    if (value === "infinite") return "∞";
    if (!Number.isFinite(Number(value))) return "—";
    return Number(value).toFixed(2);
  }

  function tone(value) {
    if (value > 0) return "pnl-pos";
    if (value < 0) return "pnl-neg";
    return "";
  }

  function shortDay(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
    if (!match) return "—";
    return months[Number(match[2]) - 1] + " " + Number(match[3]);
  }

  function closeDate(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
    if (!match) return "—";
    return months[Number(match[2]) - 1] + " " + Number(match[3]) + ", " + match[1];
  }

  function infoBtn(label, text) {
    return '<button type="button" class="dash-info" aria-expanded="false" aria-label="' + esc(label) + '" title="' + esc(text) + '">i</button>' +
      '<span class="dash-pop" hidden>' + esc(text) + "</span>";
  }

  function semiGauge(percent) {
    var shown = percent == null || !Number.isFinite(percent) ? 0 : Math.max(0, Math.min(100, percent));
    var length = Math.PI * 42;
    var dash = (shown / 100) * length;
    return '<svg class="dash-gauge" viewBox="0 0 116 70" aria-hidden="true">' +
      '<path class="dash-gauge-track" d="M16 58 A42 42 0 0 1 100 58" fill="none" stroke-width="8" stroke-linecap="round"></path>' +
      '<path class="dash-gauge-value" d="M16 58 A42 42 0 0 1 100 58" fill="none" stroke-width="8" stroke-linecap="round" stroke-dasharray="' +
      dash.toFixed(2) + " " + length.toFixed(2) + '"></path></svg>';
  }

  function donut(share) {
    var radius = 28;
    var circ = 2 * Math.PI * radius;
    var green = share == null || !Number.isFinite(share) ? 0 : Math.max(0, Math.min(1, share)) * circ;
    var red = share == null ? 0 : Math.max(0, circ - green);
    return '<svg class="dash-donut" viewBox="0 0 80 80" aria-hidden="true">' +
      '<circle class="dash-donut-track" cx="40" cy="40" r="28" fill="none" stroke-width="9"></circle>' +
      '<circle class="dash-donut-win" cx="40" cy="40" r="28" fill="none" stroke-width="9" stroke-dasharray="' + green.toFixed(2) + " " + circ.toFixed(2) + '" transform="rotate(-90 40 40)"></circle>' +
      '<circle class="dash-donut-loss" cx="40" cy="40" r="28" fill="none" stroke-width="9" stroke-dasharray="' + red.toFixed(2) + " " + circ.toFixed(2) + '" stroke-dashoffset="' + (-green).toFixed(2) + '" transform="rotate(-90 40 40)"></circle>' +
      "</svg>";
  }

  function pills(items, label) {
    return '<div class="dash-pills" aria-label="' + esc(label) + '">' + items.map(function (item) {
      return '<span class="dash-pill ' + item.cls + '">' + esc(item.text) + "</span>";
    }).join("") + "</div>";
  }

  function radar(axes) {
    var cx = 160;
    var cy = 112;
    var radius = 72;
    function point(index, frac) {
      var angle = -Math.PI / 2 + index * (Math.PI / 3);
      return [cx + Math.cos(angle) * radius * frac, cy + Math.sin(angle) * radius * frac];
    }
    function poly(frac, scores) {
      var pts = [];
      var i;
      for (i = 0; i < 6; i++) {
        var p = point(i, scores ? (scores[i] == null ? 0 : scores[i]) / 100 : frac);
        pts.push(p[0].toFixed(1) + "," + p[1].toFixed(1));
      }
      return pts.join(" ");
    }
    var rings = [0.25, 0.5, 0.75, 1].map(function (frac) {
      return '<polygon class="dash-radar-grid" points="' + poly(frac) + '"></polygon>';
    }).join("");
    var spokes = "";
    var labels = "";
    var i;
    for (i = 0; i < 6; i++) {
      var end = point(i, 1);
      spokes += '<line class="dash-radar-grid" x1="' + cx + '" y1="' + cy + '" x2="' + end[0].toFixed(1) + '" y2="' + end[1].toFixed(1) + '"></line>';
      var labelAt = point(i, 1.22);
      var anchor = "middle";
      if (labelAt[0] < cx - 8) anchor = "end";
      else if (labelAt[0] > cx + 8) anchor = "start";
      var axis = axes[i] || { label: "", score: null };
      var scoreText = axis.score == null ? "—" : String(axis.score);
      labels += '<text class="dash-radar-label" x="' + labelAt[0].toFixed(1) + '" y="' + labelAt[1].toFixed(1) + '" text-anchor="' + anchor + '" dominant-baseline="middle"><title>' +
        esc(axis.label + " " + scoreText) + "</title>" + esc(axis.label) + '<tspan x="' + labelAt[0].toFixed(1) + '" dy="12" class="dash-radar-score">' + esc(scoreText) + "</tspan></text>";
    }
    var scores = axes.map(function (axis) { return axis.score; });
    var hasScore = scores.some(function (score) { return score != null; });
    var shape = hasScore ? '<polygon class="dash-radar-fill" points="' + poly(1, scores) + '"></polygon>' : "";
    return '<svg class="dash-radar" viewBox="0 0 320 230" role="img" aria-label="TSC Score radar">' + rings + spokes + shape + labels + "</svg>";
  }

  function chartBox() {
    return { w: 360, h: 168, l: 56, r: 12, t: 12, b: 28 };
  }

  function scaler(values, box, pinZero) {
    var dataMin = Math.min.apply(null, values);
    var dataMax = Math.max.apply(null, values);
    var min = dataMin;
    var max = dataMax;
    if (pinZero !== false) {
      min = Math.min(min, 0);
      max = Math.max(max, 0);
    }
    if (min === max) { min -= 1; max += 1; }
    var span = max - min || 1;
    min -= span * 0.08;
    max += span * 0.08;
    var innerW = box.w - box.l - box.r;
    var innerH = box.h - box.t - box.b;
    return {
      min: min,
      max: max,
      box: box,
      innerW: innerW,
      xAt: function (index, count) {
        if (count <= 1) return box.l + innerW / 2;
        return box.l + innerW * (index / (count - 1));
      },
      yAt: function (value) {
        return box.t + innerH * (1 - (value - min) / (max - min));
      }
    };
  }

  function linePath(pts) {
    if (!pts.length) return "";
    var d = "M" + pts[0].x.toFixed(1) + " " + pts[0].y.toFixed(1);
    var i;
    for (i = 1; i < pts.length; i++) d += " L" + pts[i].x.toFixed(1) + " " + pts[i].y.toFixed(1);
    return d;
  }

  function areaPaths(pts, yZero) {
    var pos = [];
    var neg = [];
    if (pts.length < 2) return { pos: "", neg: "" };
    var run = [pts[0]];
    var runPos = pts[0].v >= 0;
    function store() {
      if (run.length >= 2) (runPos ? pos : neg).push(run);
    }
    var i;
    for (i = 0; i < pts.length - 1; i++) {
      var a = pts[i];
      var b = pts[i + 1];
      var bPos = b.v >= 0;
      if ((a.v >= 0) === bPos) run.push(b);
      else {
        var denom = b.v - a.v;
        var t = denom === 0 ? 0 : (0 - a.v) / denom;
        var z = { x: a.x + (b.x - a.x) * t, y: yZero, v: 0 };
        run.push(z);
        store();
        run = [z, b];
        runPos = bPos;
      }
    }
    store();
    function path(points) {
      var d = linePath(points);
      d += " L" + points[points.length - 1].x.toFixed(1) + " " + yZero.toFixed(1);
      d += " L" + points[0].x.toFixed(1) + " " + yZero.toFixed(1) + " Z";
      return d;
    }
    return { pos: pos.map(path).join(" "), neg: neg.map(path).join(" ") };
  }

  function axisLabels(scale, values, format) {
    var box = scale.box;
    var picks = [];
    function add(value) {
      if (!picks.length) { picks.push(value); return; }
      var last = picks[picks.length - 1];
      if (Math.abs(scale.yAt(value) - scale.yAt(last)) < 16) return;
      if (format(value) === format(last)) return;
      picks.push(value);
    }
    values.slice().sort(function (a, b) { return a - b; }).forEach(add);
    return picks.map(function (value) {
      return '<text class="dash-axis" x="' + (box.l - 8) + '" y="' + scale.yAt(value).toFixed(1) + '" text-anchor="end" dominant-baseline="middle">' + esc(format(value)) + "</text>";
    }).join("");
  }

  function xLabelsFrom(plotted, labels, box) {
    var count = labels.length;
    if (!count) return "";
    var indexes = [0];
    if (count > 2) indexes.push(Math.floor((count - 1) / 2));
    if (count > 1) indexes.push(count - 1);
    var seen = {};
    return indexes.filter(function (index) {
      if (seen[index]) return false;
      seen[index] = true;
      return !!labels[index];
    }).map(function (index, order, list) {
      var x = plotted[index].x;
      var anchor = "middle";
      if (order === 0) anchor = "start";
      if (order === list.length - 1) anchor = "end";
      return '<text class="dash-axis" x="' + x.toFixed(1) + '" y="' + (box.h - 8) + '" text-anchor="' + anchor + '">' + esc(labels[index]) + "</text>";
    }).join("");
  }

  function frameSvg(scale, body, label) {
    var box = scale.box;
    var zero = scale.yAt(0);
    var grid = '<line class="dash-zero" x1="' + box.l + '" y1="' + zero.toFixed(1) + '" x2="' + (box.w - box.r) + '" y2="' + zero.toFixed(1) + '"></line>';
    if(typeof document!=="undefined" && document.body.classList.contains("jw-desktop-grid")) {
      for(var i=1;i<4;i++){var y=box.t+(box.h-box.t-box.b)*i/4;grid+='<line class="dash-grid" x1="'+box.l+'" y1="'+y.toFixed(1)+'" x2="'+(box.w-box.r)+'" y2="'+y.toFixed(1)+'"></line>';}
    }
    return '<svg class="dash-svg" viewBox="0 0 ' + box.w + " " + box.h + '" role="img" aria-label="' + esc(label) + '">' +
      grid + body + "</svg>";
  }

  function remember(id, points) {
    plotData[id] = points;
  }

  function plotWrap(id, svg) {
    return '<div class="dash-plot" data-plot="' + esc(id) + '">' + svg + "</div>";
  }

  function emptyPlot(text) {
    return '<p class="dash-empty">' + esc(text) + "</p>";
  }

  function paintStats(model, formatMoney, formatWhen) {
    var host = document.getElementById("stats");
    if (!host) return;
    var netClass = model.empty ? "" : tone(model.netPnl);
    var netValue = model.empty ? "—" : money(formatMoney, model.netPnl);
    var badge = model.tradeCount + (model.tradeCount === 1 ? " trade" : " trades");
    var winPct = model.winRate == null ? null : model.winRate * 100;
    var dayPct = model.dayWinRate == null ? null : model.dayWinRate * 100;
    var greenShare = null;
    if (model.grossWin + model.grossLoss > 0) greenShare = model.grossWin / (model.grossWin + model.grossLoss);
    var winWidth = model.winShare == null ? 0 : Math.round(model.winShare * 1000) / 10;
    var lossWidth = model.winShare == null ? 0 : Math.round((100 - winWidth) * 10) / 10;
    var streak = "None";
    var streakClass = "";
    if (model.streak && model.streak.type === "win") {
      streak = model.streak.count + (model.streak.count === 1 ? " win" : " wins");
      streakClass = "pnl-pos";
    } else if (model.streak && model.streak.type === "loss") {
      streak = model.streak.count + (model.streak.count === 1 ? " loss" : " losses");
      streakClass = "pnl-neg";
    }
    function whenTrade(trade) {
      if (!trade) return "No trades yet";
      var when = typeof formatWhen === "function" ? formatWhen(trade.tradedAt) : closeDate(trade.tradedAt);
      return (trade.symbol || "Trade") + " · " + when;
    }
    host.innerHTML =
      '<article class="dash-card dash-stat"><div class="dash-card-h"><h3>Net P&amp;L</h3>' +
      infoBtn("About net P&L", "Sum of closed-trade profit and loss in this filter. The badge counts those trades.") +
      '</div><div class="dash-stat-main"><p class="dash-stat-v ' + netClass + '">' + esc(netValue) + '</p><span class="dash-badge">' + esc(badge) + "</span></div></article>" +
      '<article class="dash-card dash-stat"><div class="dash-card-h"><h3>Trade win %</h3>' +
      infoBtn("About trade win percent", "Winning trades divided by every trade in this filter, including breakeven. The arc fills to that share.") +
      '</div><div class="dash-stat-body"><p class="dash-stat-v">' + esc(pct(model.winRate)) + "</p>" + semiGauge(winPct) + "</div>" +
      pills([
        { cls: "is-win", text: model.wins + " win" },
        { cls: "is-flat", text: model.scratches + " BE" },
        { cls: "is-loss", text: model.losses + " loss" }
      ], model.wins + " winning, " + model.scratches + " breakeven, " + model.losses + " losing") +
      "</article>" +
      '<article class="dash-card dash-stat"><div class="dash-card-h"><h3>Profit factor</h3>' +
      infoBtn("About profit factor", "Gross wins divided by gross losses. The ring is green for wins and red for losses. No losing trades reads as infinite.") +
      '</div><div class="dash-stat-body"><p class="dash-stat-v">' + esc(factorText(model.profitFactor)) + "</p>" + donut(greenShare) + "</div>" +
      '<p class="dash-sub">' + esc(model.empty ? "No trades in this view" : money(formatMoney, model.grossWin) + " won · " + money(formatMoney, -model.grossLoss) + " lost") + "</p></article>" +
      '<article class="dash-card dash-stat"><div class="dash-card-h"><h3>Day win %</h3>' +
      infoBtn("About day win percent", "Days that closed green, divided by days with at least one trade. Breakeven days stay in the total.") +
      '</div><div class="dash-stat-body"><p class="dash-stat-v">' + esc(pct(model.dayWinRate)) + "</p>" + semiGauge(dayPct) + "</div>" +
      pills([
        { cls: "is-win", text: model.winDays + " winning" },
        { cls: "is-flat", text: model.flatDays + " BE" },
        { cls: "is-loss", text: model.lossDays + " losing" }
      ], model.winDays + " winning days, " + model.flatDays + " breakeven days, " + model.lossDays + " losing days") +
      "</article>" +
      '<article class="dash-card dash-stat"><div class="dash-card-h"><h3>Avg win/loss</h3>' +
      infoBtn("About average win over loss", "Average winning trade divided by the average losing trade. The bar compares those two dollar amounts.") +
      '</div><p class="dash-stat-v">' + esc(ratioText(model.avgRatio)) + "</p>" +
      '<div class="dash-split" aria-hidden="true"><span class="dash-split-win" style="width:' + winWidth + '%"></span><span class="dash-split-loss" style="width:' + lossWidth + '%"></span></div>' +
      '<div class="dash-split-labels"><span class="pnl-pos">' + esc(model.avgWin == null ? "—" : money(formatMoney, model.avgWin)) + '</span><span class="pnl-neg">' +
      esc(model.avgLoss == null ? "—" : money(formatMoney, model.avgLoss)) + "</span></div></article>" +
      '<div class="dash-extra">' +
      '<article class="dash-card dash-mini"><p class="dash-k">Best trade</p><p class="dash-mini-v ' + (model.best && model.best.pnl > 0 ? "pnl-pos" : "") + '">' +
      esc(model.best ? money(formatMoney, model.best.pnl) : "—") + '</p><p class="dash-sub">' + esc(whenTrade(model.best)) + "</p></article>" +
      '<article class="dash-card dash-mini"><p class="dash-k">Worst trade</p><p class="dash-mini-v ' + (model.worst && model.worst.pnl < 0 ? "pnl-neg" : "") + '">' +
      esc(model.worst ? money(formatMoney, model.worst.pnl) : "—") + '</p><p class="dash-sub">' + esc(whenTrade(model.worst)) + "</p></article>" +
      '<article class="dash-card dash-mini"><p class="dash-k">Current streak</p><p class="dash-mini-v ' + streakClass + '">' + esc(streak) + '</p><p class="dash-sub">Latest run of wins or losses</p></article>' +
      "</div>";
  }

  function paintScore(model) {
    var host = document.getElementById("tsc-body");
    if (!host) return;
    var score = model.tscScore;
    var mark = score == null ? "" : '<span class="tsc-meter-mark" style="left:' + score + '%"></span>';
    var label = score == null ? "TSC Score is empty until this view has trades." : "TSC Score " + score + " out of 100.";
    host.innerHTML = radar(model.axes) +
      '<p class="tsc-num">' + esc(score == null ? "—" : String(score)) + "</p>" +
      '<div class="tsc-meter" role="img" aria-label="' + esc(label) + '"><div class="tsc-meter-bar"></div>' + mark + "</div>" +
      '<p class="dash-sub">' + esc(score == null ? "No trades in this view" : "Average of the six axes") + "</p>";
  }

  function paintProgress(model, formatMoney) {
    var host = document.getElementById("progress-body");
    if (!host) return;
    if (!model.heatmap || !model.heatmap.weeks.length) {
      host.innerHTML = emptyPlot("No trades in this view.");
      return;
    }
    var weeks = model.heatmap.weeks;
    var any = false;
    var cells = "";
    weeks.forEach(function (column) {
      column.forEach(function (cell) {
        if (cell.count) any = true;
        var tip = shortDay(cell.date) + ", " + cell.date.slice(0, 4);
        if (cell.count) tip += " · " + money(formatMoney, cell.net) + " · " + cell.count + (cell.count === 1 ? " trade" : " trades");
        else tip += " · no trades";
        cells += '<span class="hm-cell hm-' + cell.level + '" title="' + esc(tip) + '"></span>';
      });
    });
    var labels = {};
    (model.heatmap.monthLabels || []).forEach(function (item) { labels[item.index] = item.label; });
    var monthRow = "";
    var i;
    for (i = 0; i < weeks.length; i++) monthRow += "<span>" + esc(labels[i] || "") + "</span>";
    var dows = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(function (name) {
      return "<span>" + name + "</span>";
    }).join("");
    var today = model.today || { trades: 0, journaled: 0, label: "0/0" };
    var width = today.trades ? Math.round(today.journaled / today.trades * 1000) / 10 : 0;
    host.innerHTML =
      (any ? "" : '<p class="dash-empty">No trades in the last four months.</p>') +
      '<div class="hm-months" style="grid-template-columns:repeat(' + weeks.length + ',12px)">' + monthRow + "</div>" +
      '<div class="hm-body"><div class="hm-dows" aria-hidden="true">' + dows + '</div><div class="hm-grid" role="img" aria-label="Trading day heatmap, Sunday through Saturday">' + cells + "</div></div>" +
      '<div class="hm-legend"><span>Less</span><i class="hm-cell hm-0"></i><i class="hm-cell hm-1"></i><i class="hm-cell hm-2"></i><i class="hm-cell hm-3"></i><i class="hm-cell hm-4"></i><span>More</span></div>' +
      '<div class="dash-today"><div class="dash-today-h"><span>Today\'s score</span><strong>' + esc(today.label || "0/0") + "</strong></div>" +
      '<div class="dash-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + today.trades + '" aria-valuenow="' + today.journaled + '" aria-label="Today\'s score ' + esc(today.label || "0/0") + '"><span style="width:' + width + '%"></span></div></div>';
  }

  function seriesSvg(id, points, mode, label, formatMoney) {
    if (!points.length) return emptyPlot("No trades in this view.");
    var box = chartBox();
    // Match the wide desktop equity panel without distorting text or axes.
    if(typeof document!=="undefined" && document.body.classList.contains("jw-desktop-grid") && (id==="cum" || id==="drawdown")) {
      var slot=document.getElementById("jw-equity-slot");
      var chartHeight=document.getElementById("cum-chart").clientHeight||document.getElementById("drawdown-chart").clientHeight||178;
      box.w=Math.max(320,Math.min(760,Math.round((slot.clientWidth-26)*box.h/chartHeight)));
    }
    var values = points.map(function (point) { return point.v; });
    var scale = scaler(values, box, mode !== "line");
    var count = points.length;
    var plotted = points.map(function (point, index) {
      var x = mode === "bars"
        ? box.l + scale.innerW * ((index + 0.5) / count)
        : scale.xAt(index, count);
      return {
        x: x,
        y: scale.yAt(point.v),
        v: point.v,
        label: point.label,
        text: point.text
      };
    });
    var yZero = scale.yAt(0);
    var areas = areaPaths(plotted, yZero);
    var body = "";
    if (mode === "area") {
      body += '<path class="dash-area-pos" d="' + areas.pos + '"></path><path class="dash-area-neg" d="' + areas.neg + '"></path>';
      body += '<path class="dash-line" d="' + linePath(plotted) + '"></path>';
    } else if (mode === "drawdown") {
      body += '<path class="dash-dd-fill" d="' + areas.neg + '"></path><path class="dash-dd-line" d="' + linePath(plotted) + '"></path>';
    } else if (mode === "bars") {
      var slot = points.length ? scale.innerW / points.length : 0;
      var barW = Math.max(2, Math.min(18, slot * 0.62));
      plotted.forEach(function (point) {
        var y = point.v >= 0 ? point.y : yZero;
        var h = Math.max(1, Math.abs(yZero - point.y));
        var cls = point.v < 0 ? "dash-bar-neg" : "dash-bar-pos";
        body += '<rect class="' + cls + '" x="' + (point.x - barW / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2"></rect>';
      });
    } else {
      body += '<path class="dash-balance-line" d="' + linePath(plotted) + '"></path>';
    }
    var yTicks = [Math.min.apply(null, values), Math.max.apply(null, values)];
    if (0 >= scale.min && 0 <= scale.max) yTicks.push(0);
    body += axisLabels(scale, yTicks, function (value) { return money(formatMoney, value); });
    body += xLabelsFrom(plotted, points.map(function (point) { return point.axis || ""; }), box);
    remember(id, plotted.map(function (point) {
      return { x: point.x / box.w, label: point.label, text: point.text };
    }));
    return plotWrap(id, frameSvg(scale, body, label));
  }

  function paintCharts(model, formatMoney) {
    var cumHost = document.getElementById("cum-chart");
    var barHost = document.getElementById("daily-chart");
    var balHost = document.getElementById("balance-chart");
    var ddHost = document.getElementById("drawdown-chart");
    var legend = document.getElementById("balance-legend");
    var daily = model.daily || [];
    var note = model.empty ? "No trades in this view." : "No dated trades in this view.";
    function dated(builder) {
      if (!daily.length) return emptyPlot(note);
      return builder();
    }
    if (cumHost) {
      var cumPoints = daily.map(function (day) {
        return { v: day.cum, label: shortDay(day.date), text: money(formatMoney, day.cum), axis: shortDay(day.date) };
      });
      if (cumPoints.length) {
        cumPoints.unshift({ v: 0, label: "Start", text: money(formatMoney, 0), axis: "" });
      }
      cumHost.innerHTML = dated(function () {
        return seriesSvg("cum", cumPoints, "area", "Daily net cumulative P&L, ending at " + money(formatMoney, daily[daily.length - 1].cum), formatMoney);
      });
    }
    if (barHost) {
      barHost.innerHTML = dated(function () {
        var bars = daily.map(function (day) {
          return { v: day.net, label: shortDay(day.date), text: money(formatMoney, day.net), axis: shortDay(day.date) };
        });
        return seriesSvg("daily", bars, "bars", "Net daily P&L", formatMoney);
      });
    }
    if (balHost) {
      balHost.innerHTML = dated(function () {
        var line = [{ v: model.startBalance, label: "Start", text: money(formatMoney, model.startBalance), axis: "" }];
        daily.forEach(function (day) {
          line.push({ v: day.equity, label: shortDay(day.date), text: money(formatMoney, day.equity), axis: shortDay(day.date) });
        });
        var flows = model.cashflows || [];
        var svg = seriesSvg("balance", line, "line", "Account balance, ending at " + money(formatMoney, line[line.length - 1].v), formatMoney);
        if (flows.length) {
          svg += '<p class="sr-only">' + flows.length + " deposits or withdrawals are included.</p>";
        }
        return svg;
      });
    }
    if (legend) {
      var keys = '<span class="dash-key"><i class="dash-swatch is-balance"></i>Balance</span>';
      if (model.cashflows && model.cashflows.length) {
        keys += '<span class="dash-key"><i class="dash-swatch is-flow"></i>Deposits / withdrawals</span>';
      }
      legend.innerHTML = keys;
    }
    if (ddHost) {
      ddHost.innerHTML = dated(function () {
        var holes = daily.map(function (day) {
          return { v: day.drawdown, label: shortDay(day.date), text: money(formatMoney, day.drawdown), axis: shortDay(day.date) };
        });
        holes.unshift({ v: 0, label: "Start", text: money(formatMoney, 0), axis: "" });
        return seriesSvg("drawdown", holes, "drawdown", "Drawdown from the daily peak, largest " + money(formatMoney, -model.maxDrawdown), formatMoney);
      });
    }
  }

  function paintTrades(model, formatMoney, formatWhen) {
    var recent = document.getElementById("recent-panel");
    var open = document.getElementById("open-panel");
    function table(rows) {
      if (!rows.length) return "";
      var body = rows.map(function (row) {
        var when = typeof formatWhen === "function" ? formatWhen(row.tradedAt) : closeDate(row.tradedAt);
        return '<tr data-dash-trade="' + esc(row.id) + '" tabindex="0"><td>' + esc(closeDate(row.tradedAt)) + '</td><td>' + esc(row.symbol || "—") +
          '</td><td class="' + tone(row.pnl) + '">' + esc(money(formatMoney, row.pnl)) + '</td><td class="sr-only">' + esc(when) + "</td></tr>";
      }).join("");
      return '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th scope="col">Close date</th><th scope="col">Symbol</th><th scope="col">Net P&amp;L</th></tr></thead><tbody>' +
        body + "</tbody></table></div>";
    }
    if (recent) {
      recent.innerHTML = model.recent && model.recent.length
        ? table(model.recent)
        : emptyPlot("No closed trades in this view.");
    }
    if (open) {
      open.innerHTML = model.openPositions && model.openPositions.length
        ? table(model.openPositions)
        : emptyPlot("No open positions.");
    }
  }

  function bind(rootEl) {
    if (bound || !rootEl) return;
    bound = true;
    var tip = document.getElementById("dash-tip");
    rootEl.addEventListener("click", function (event) {
      if (event.target.closest(".dash-pop")) return;
      var info = event.target.closest(".dash-info");
      if (info) {
        var pop = info.nextElementSibling;
        var willOpen = !(pop && pop.classList.contains("dash-pop") && !pop.hidden);
        Array.prototype.forEach.call(rootEl.querySelectorAll(".dash-pop"), function (node) { node.hidden = true; });
        Array.prototype.forEach.call(rootEl.querySelectorAll(".dash-info"), function (node) { node.setAttribute("aria-expanded", "false"); });
        if (willOpen && pop && pop.classList.contains("dash-pop")) {
          pop.hidden = false;
          info.setAttribute("aria-expanded", "true");
        }
        return;
      }
      Array.prototype.forEach.call(rootEl.querySelectorAll(".dash-pop"), function (node) { node.hidden = true; });
      Array.prototype.forEach.call(rootEl.querySelectorAll(".dash-info"), function (node) { node.setAttribute("aria-expanded", "false"); });
      var tab = event.target.closest("[data-dash-tab]");
      if (tab) {
        var name = tab.getAttribute("data-dash-tab");
        Array.prototype.forEach.call(rootEl.querySelectorAll("[data-dash-tab]"), function (btn) {
          var on = btn === tab;
          btn.setAttribute("aria-selected", on ? "true" : "false");
          btn.tabIndex = on ? 0 : -1;
        });
        var recentPanel = document.getElementById("recent-panel");
        var openPanel = document.getElementById("open-panel");
        if (recentPanel) recentPanel.hidden = name !== "recent";
        if (openPanel) openPanel.hidden = name !== "open";
        return;
      }
      var row = event.target.closest("[data-dash-trade]");
      if (row && selectTrade) selectTrade(row.getAttribute("data-dash-trade"));
    });
    rootEl.addEventListener("keydown", function (event) {
      var row = event.target.closest("[data-dash-trade]");
      if (!row || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      if (selectTrade) selectTrade(row.getAttribute("data-dash-trade"));
    });
    rootEl.addEventListener("pointermove", function (event) {
      if (!tip) return;
      var plot = event.target.closest("[data-plot]");
      if (!plot) { tip.hidden = true; return; }
      var points = plotData[plot.getAttribute("data-plot")] || [];
      if (!points.length) { tip.hidden = true; return; }
      var rect = plot.getBoundingClientRect();
      if (!rect.width) return;
      var rel = (event.clientX - rect.left) / rect.width;
      var best = points[0];
      var bestDist = Infinity;
      points.forEach(function (point) {
        var dist = Math.abs(point.x - rel);
        if (dist < bestDist) { bestDist = dist; best = point; }
      });
      tip.hidden = false;
      tip.textContent = best.label + (best.text ? " · " + best.text : "");
      var left = event.clientX + 12;
      var top = event.clientY + 14;
      if (left > window.innerWidth - 160) left = event.clientX - 150;
      if (top > window.innerHeight - 40) top = event.clientY - 28;
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    });
    rootEl.addEventListener("pointerleave", function () {
      if (tip) tip.hidden = true;
    });
  }

  function paint(options) {
    if (typeof document === "undefined") return;
    var opts = options || {};
    var api = journalApi();
    if (!api || !api.dashboardModel) return;
    var model = api.dashboardModel(opts.trades || [], {
      startBalance: opts.startBalance,
      today: opts.today,
      isJournaled: opts.isJournaled
    });
    selectTrade = typeof opts.onSelect === "function" ? opts.onSelect : null;
    plotData = {};
    paintStats(model, opts.formatMoney, opts.formatWhen);
    paintScore(model);
    paintProgress(model, opts.formatMoney);
    lastChartModel=model;lastMoneyFormatter=opts.formatMoney;
    paintCharts(model, opts.formatMoney);
    paintTrades(model, opts.formatMoney, opts.formatWhen);
    // The desktop overview moves cards outside their original grid. Delegate
    // on the stable journal content ancestor so chart tips/popovers still work.
    bind(document.getElementById("content"));
  }

  function refreshCharts(){if(lastChartModel)paintCharts(lastChartModel,lastMoneyFormatter);}
  return { paint: paint, refreshCharts: refreshCharts };
});
