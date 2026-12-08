/* Drawing overlay for the replay chart. Points are anchored by UTC time
   and price, so a drawing stays put when the timeframe changes.
   localStorage keeps one list per dataset as the signed-out cache.
   The replay session is what syncs drawings across devices. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscBacktestDraw = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var STORAGE = "tsc-bt-drawings-v1";
  var FIBS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

  function create(opts) {
    var canvas = opts.canvas;
    var ctx = canvas.getContext("2d");
    var state = {
      items: [],
      datasetId: "",
      tool: "select",
      magnet: false,
      color: "#0f5c56",
      selected: "",
      draft: null,
      gesture: null
    };
    var editor = null;
    var haloPass = false;

    function spec() {
      var raw = opts.getSpec ? opts.getSpec() : {};
      var tick = raw.tick > 0 ? raw.tick : 0.01;
      return {
        tick: tick,
        pointValue: raw.pointValue > 0 ? raw.pointValue : 1,
        contracts: raw.contracts > 0 ? raw.contracts : 1,
        rr: raw.rr > 0 ? raw.rr : 2
      };
    }

    function ink() {
      return opts.getInk ? opts.getInk() : "#1a1f26";
    }

    function upColor() {
      return opts.getUp ? opts.getUp() : "#0f6b4c";
    }

    function downColor() {
      return opts.getDown ? opts.getDown() : "#9b2c2c";
    }

    function hexAlpha(hex, alpha) {
      var h = String(hex || "").replace("#", "");
      if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
      if (!/^[0-9a-fA-F]{6}$/.test(h)) return "rgba(15,92,86," + alpha + ")";
      var n = parseInt(h, 16);
      return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
    }

    function coarsePointer() {
      try {
        if (window.matchMedia) {
          if (window.matchMedia("(pointer: coarse)").matches) return true;
          if (window.matchMedia("(max-width: 768px)").matches) return true;
        }
      } catch (err) { /* matchMedia can throw in locked-down browsers */ }
      return false;
    }

    function hitRadius() {
      return coarsePointer() ? 18 : 6;
    }

    function tapSlop() {
      return coarsePointer() ? 12 : 4;
    }

    function uid() {
      return "drw-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    }

    function clone(obj) {
      return JSON.parse(JSON.stringify(obj));
    }

    function rows() {
      return opts.getRows ? opts.getRows() || [] : [];
    }

    function chart() {
      return opts.getChart ? opts.getChart() : null;
    }

    function series() {
      return opts.getSeries ? opts.getSeries() : null;
    }

    function local(event) {
      var rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    function plotBox() {
      var c = chart();
      var w = canvas.clientWidth || 0;
      var h = canvas.clientHeight || 0;
      var tw = w;
      var th = 26;
      try {
        if (c) {
          tw = c.timeScale().width();
          th = c.timeScale().height();
        }
      } catch (err) { /* scale not ready */ }
      if (!(tw > 0)) tw = w;
      if (!(th >= 0)) th = 0;
      return { w: tw, h: Math.max(0, h - th) };
    }

    function inPlot(x, y) {
      var box = plotBox();
      return x >= -4 && y >= -4 && x <= box.w + 8 && y <= box.h + 8;
    }

    function xForUtc(utcMs) {
      var list = rows();
      var c = chart();
      if (!list.length || !c || utcMs == null) return null;
      var sec = opts.chartTime(utcMs);
      var ts = c.timeScale();
      var last = list.length - 1;
      if (sec <= list[0].time) {
        var step = last > 0 ? list[1].time - list[0].time : 60;
        return ts.logicalToCoordinate((sec - list[0].time) / (step || 60));
      }
      if (sec >= list[last].time) {
        var step2 = last > 0 ? list[last].time - list[last - 1].time : 60;
        return ts.logicalToCoordinate(last + (sec - list[last].time) / (step2 || 60));
      }
      var lo = 0;
      var hi = last;
      while (lo < hi - 1) {
        var mid = (lo + hi) >> 1;
        if (list[mid].time <= sec) lo = mid;
        else hi = mid;
      }
      var span = list[hi].time - list[lo].time;
      var frac = span ? (sec - list[lo].time) / span : 0;
      return ts.logicalToCoordinate(lo + frac);
    }

    function utcFromX(x) {
      var list = rows();
      var c = chart();
      if (!list.length || !c) return null;
      var logical = c.timeScale().coordinateToLogical(x);
      if (logical == null || !isFinite(logical)) return null;
      var sec;
      var last = list.length - 1;
      if (logical <= 0) {
        var step = last > 0 ? list[1].time - list[0].time : 60;
        sec = list[0].time + logical * step;
      } else if (logical >= last) {
        var step2 = last > 0 ? list[last].time - list[last - 1].time : 60;
        sec = list[last].time + (logical - last) * step2;
      } else {
        var i = Math.floor(logical);
        var frac = logical - i;
        sec = list[i].time + (list[i + 1].time - list[i].time) * frac;
      }
      return opts.chartTimeToUtc(sec);
    }

    function yForPrice(price) {
      var s = series();
      if (!s || price == null || !isFinite(price)) return null;
      var y = s.priceToCoordinate(price);
      return y == null || !isFinite(y) ? null : y;
    }

    function priceFromY(y) {
      var s = series();
      if (!s) return null;
      var price = s.coordinateToPrice(y);
      return price == null || !isFinite(price) ? null : price;
    }

    function snapTick(price) {
      var tick = spec().tick;
      if (price == null || !isFinite(price)) return price;
      return Math.round(price / tick) * tick;
    }

    function barMs() {
      var list = rows();
      if (list.length < 2) return 60000;
      var step = list[list.length - 1].time - list[list.length - 2].time;
      return Math.max(60, step) * 1000;
    }

    function magnetize(x, y) {
      var list = rows();
      var c = chart();
      if (!list.length || !c) return null;
      var logical = c.timeScale().coordinateToLogical(x);
      if (logical == null || !isFinite(logical)) return null;
      var i = Math.round(logical);
      if (i < 0) i = 0;
      if (i > list.length - 1) i = list.length - 1;
      var row = list[i];
      var best = row.close;
      var bestD = Infinity;
      [row.open, row.high, row.low, row.close].forEach(function (price) {
        var py = yForPrice(price);
        var d = py == null ? Infinity : Math.abs(py - y);
        if (d < bestD) {
          bestD = d;
          best = price;
        }
      });
      return { t: opts.chartTimeToUtc(row.time), p: best };
    }

    function readPoint(event) {
      var loc = local(event);
      if (!inPlot(loc.x, loc.y)) return null;
      if (state.magnet) {
        var snapped = magnetize(loc.x, loc.y);
        if (snapped && snapped.t != null && snapped.p != null) return snapped;
      }
      var price = snapTick(priceFromY(loc.y));
      var t = utcFromX(loc.x);
      if (price == null || t == null) return null;
      return { t: t, p: price };
    }

    function find(id) {
      for (var i = 0; i < state.items.length; i++) {
        if (state.items[i].id === id) return state.items[i];
      }
      return null;
    }

    function setSelected(id) {
      var next = id || "";
      if (state.selected === next) return;
      state.selected = next;
      if (opts.onSelect) opts.onSelect(next);
    }

    function removeById(id) {
      if (!id) return false;
      var next = state.items.filter(function (item) { return item.id !== id; });
      if (next.length === state.items.length) return false;
      state.items = next;
      if (state.selected === id) setSelected("");
      persist();
      render();
      return true;
    }

    function persist() {
      if (!state.datasetId) return;
      try {
        var all = {};
        try { all = JSON.parse(localStorage.getItem(STORAGE) || "{}") || {}; } catch (err) { all = {}; }
        all[state.datasetId] = state.items;
        localStorage.setItem(STORAGE, JSON.stringify(all));
      } catch (err2) { /* private mode or a full disk */ }
      if (opts.onChange) opts.onChange();
    }

    function load(id) {
      var next = id || "";
      if (state.datasetId && state.datasetId !== next) persist();
      state.datasetId = next;
      state.items = [];
      setSelected("");
      state.draft = null;
      state.gesture = null;
      closeEditor(false);
      if (!state.datasetId) {
        render();
        return;
      }
      try {
        var all = JSON.parse(localStorage.getItem(STORAGE) || "{}") || {};
        var list = all[state.datasetId];
        state.items = Array.isArray(list) ? list : [];
      } catch (err) {
        state.items = [];
      }
      render();
    }

    function fmtPx(price) {
      if (price == null || !isFinite(price)) return "—";
      return Number(price).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function fmtMoney(value) {
      var sign = value < 0 ? "-" : "+";
      var body = Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return sign + "$" + body;
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var dpr = window.devicePixelRatio || 1;
      var w = Math.max(1, Math.round(rect.width * dpr));
      var h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function clipPlot() {
      var box = plotBox();
      ctx.beginPath();
      ctx.rect(0, 0, box.w, box.h);
      ctx.clip();
      return box;
    }

    function drawBands() {
      var bands = opts.getBands ? opts.getBands() : null;
      if (!bands || !bands.length) return;
      bands.forEach(function (band) {
        var pts = [];
        for (var i = 0; i < band.times.length; i++) {
          var x = xForUtc(band.times[i]);
          var y1 = yForPrice(band.upper[i]);
          var y2 = yForPrice(band.lower[i]);
          if (x == null || y1 == null || y2 == null) continue;
          pts.push({ x: x, y1: y1, y2: y2 });
        }
        if (pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y1);
        for (var k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y1);
        for (var j = pts.length - 1; j >= 0; j--) ctx.lineTo(pts[j].x, pts[j].y2);
        ctx.closePath();
        ctx.fillStyle = hexAlpha(band.color, 0.12);
        ctx.fill();
      });
    }

    function stroke(color, width, dash) {
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      if (haloPass) {
        ctx.strokeStyle = ink();
        ctx.lineWidth = (width || 1.5) + 4;
        ctx.setLineDash([]);
        return;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width || 1.5;
      ctx.setLineDash(dash || []);
    }

    function handleAt(x, y) {
      var s = coarsePointer() ? 7 : 4;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = ink();
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.fillRect(x - s, y - s, s * 2, s * 2);
      ctx.strokeRect(x - s, y - s, s * 2, s * 2);
    }

    function rayEnd(x1, y1, x2, y2, box) {
      var dx = x2 - x1;
      var dy = y2 - y1;
      if (!dx && !dy) return { x: x2, y: y2 };
      var tMax = Infinity;
      function consider(t) {
        if (!(t > 0) || t >= tMax) return;
        var x = x1 + dx * t;
        var y = y1 + dy * t;
        if (x >= -1 && x <= box.w + 1 && y >= -1 && y <= box.h + 1) tMax = t;
      }
      if (dx) {
        consider((0 - x1) / dx);
        consider((box.w - x1) / dx);
      }
      if (dy) {
        consider((0 - y1) / dy);
        consider((box.h - y1) / dy);
      }
      if (!isFinite(tMax)) tMax = 1;
      return { x: x1 + dx * tMax, y: y1 + dy * tMax };
    }

    function drawItem(item, preview) {
      var color = item.color || state.color;
      var box = plotBox();
      if (item.type === "trend" || item.type === "ray") {
        var a = item.points[0];
        var b = item.points[1] || item.points[0];
        var x1 = xForUtc(a.t);
        var y1 = yForPrice(a.p);
        var x2 = xForUtc(b.t);
        var y2 = yForPrice(b.p);
        if (x1 == null || y1 == null || x2 == null || y2 == null) return;
        var end = item.type === "ray" ? rayEnd(x1, y1, x2, y2, box) : { x: x2, y: y2 };
        stroke(color, preview ? 1.5 : 1.75, preview ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        return;
      }
      if (item.type === "hline" || item.type === "hray") {
        var y = yForPrice(item.points[0].p);
        if (y == null) return;
        var x0 = item.type === "hray" ? xForUtc(item.points[0].t) : 0;
        if (x0 == null) x0 = 0;
        stroke(color, 1.5, preview ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(box.w, y);
        ctx.stroke();
        ctx.setLineDash([]);
        if (!haloPass) {
          ctx.fillStyle = color;
          ctx.font = "11px " + (opts.font || "Segoe UI, sans-serif");
          ctx.textAlign = "right";
          ctx.textBaseline = "bottom";
          ctx.fillText(fmtPx(item.points[0].p), box.w - 4, y - 2);
        }
        return;
      }
      if (item.type === "vline") {
        var x = xForUtc(item.points[0].t);
        if (x == null) return;
        stroke(color, 1.5, preview ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, box.h);
        ctx.stroke();
        return;
      }
      if (item.type === "rect" || item.type === "fib") {
        var p0 = item.points[0];
        var p1 = item.points[1] || item.points[0];
        var xa = xForUtc(p0.t);
        var ya = yForPrice(p0.p);
        var xb = xForUtc(p1.t);
        var yb = yForPrice(p1.p);
        if (xa == null || ya == null || xb == null || yb == null) return;
        if (item.type === "rect") {
          var left = Math.min(xa, xb);
          var top = Math.min(ya, yb);
          if (!haloPass) {
            ctx.fillStyle = hexAlpha(color, 0.12);
            ctx.fillRect(left, top, Math.abs(xb - xa), Math.abs(yb - ya));
          }
          stroke(color, 1.5, preview ? [4, 3] : []);
          ctx.strokeRect(left, top, Math.abs(xb - xa), Math.abs(yb - ya));
          return;
        }
        stroke(hexAlpha(color, 0.7), 1, [3, 3]);
        ctx.beginPath();
        ctx.moveTo(xa, ya);
        ctx.lineTo(xb, yb);
        ctx.stroke();
        var xStart = Math.min(xa, xb);
        FIBS.forEach(function (level) {
          var price = p1.p + (p0.p - p1.p) * level;
          var y = yForPrice(price);
          if (y == null) return;
          stroke(color, level === 0 || level === 1 ? 1.5 : 1, []);
          ctx.beginPath();
          ctx.moveTo(xStart, y);
          ctx.lineTo(box.w, y);
          ctx.stroke();
          if (!haloPass) {
            ctx.fillStyle = color;
            ctx.font = "11px " + (opts.font || "Segoe UI, sans-serif");
            ctx.textAlign = "left";
            ctx.textBaseline = "bottom";
            ctx.fillText(level + "  " + fmtPx(price), xStart + 4, y - 1);
          }
        });
        return;
      }
      if (item.type === "text") {
        var tx = xForUtc(item.points[0].t);
        var ty = yForPrice(item.points[0].p);
        if (tx == null || ty == null) return;
        ctx.font = "13px " + (opts.font || "Segoe UI, sans-serif");
        ctx.textAlign = "left";
        ctx.textBaseline = "bottom";
        if (haloPass) {
          var label = item.text || "Text";
          var width = Math.max(16, ctx.measureText(label).width);
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          ctx.fillRect(tx - 4, ty - 18, width + 8, 22);
          stroke(color, 1.5, []);
          ctx.strokeRect(tx - 4, ty - 18, width + 8, 22);
          return;
        }
        ctx.fillStyle = color;
        ctx.fillText(item.text || "", tx, ty);
        return;
      }
      if (item.type === "long" || item.type === "short") drawPosition(item, box);
    }

    function drawPosition(item, box) {
      var x1 = xForUtc(Math.min(item.t1, item.t2));
      var x2 = xForUtc(Math.max(item.t1, item.t2));
      var yE = yForPrice(item.entry);
      var yS = yForPrice(item.stop);
      var yT = yForPrice(item.target);
      if (x1 == null || x2 == null || yE == null || yS == null || yT == null) return;
      var profit = upColor();
      var loss = downColor();
      if (!haloPass) {
        ctx.fillStyle = hexAlpha(profit, 0.16);
        ctx.fillRect(x1, Math.min(yE, yT), x2 - x1, Math.abs(yT - yE));
        ctx.fillStyle = hexAlpha(loss, 0.16);
        ctx.fillRect(x1, Math.min(yE, yS), x2 - x1, Math.abs(yS - yE));
      }
      stroke(profit, 1.25, []);
      ctx.strokeRect(x1, Math.min(yE, yT), x2 - x1, Math.abs(yT - yE));
      stroke(loss, 1.25, []);
      ctx.strokeRect(x1, Math.min(yE, yS), x2 - x1, Math.abs(yS - yE));
      stroke(item.color || profit, 1.5, []);
      ctx.beginPath();
      ctx.moveTo(x1, yE);
      ctx.lineTo(x2, yE);
      ctx.stroke();
      var info = spec();
      var risk = Math.abs(item.entry - item.stop);
      var reward = Math.abs(item.target - item.entry);
      var riskTicks = Math.round(risk / info.tick);
      var rewardTicks = Math.round(reward / info.tick);
      var qty = info.contracts;
      var riskDollars = risk * info.pointValue * qty;
      var rewardDollars = reward * info.pointValue * qty;
      var ratio = risk > 0 ? reward / risk : 0;
      ctx.font = "11px " + (opts.font || "Segoe UI, sans-serif");
      ctx.textBaseline = "middle";
      var midX = (x1 + x2) / 2;
      function placeText(text, y, color) {
        if (haloPass) return;
        ctx.fillStyle = color;
        var width = ctx.measureText(text).width;
        var boxW = Math.abs(x2 - x1);
        var yPos = Math.max(12, Math.min(box.h - 12, y));
        if (boxW >= width + 12) {
          ctx.textAlign = "center";
          ctx.fillText(text, Math.min(Math.max(midX, width / 2 + 4), box.w - width / 2 - 4), yPos);
          return;
        }
        if (x2 + 8 + width <= box.w) {
          ctx.textAlign = "left";
          ctx.fillText(text, x2 + 6, yPos);
          return;
        }
        ctx.textAlign = "right";
        ctx.fillText(text, Math.max(width + 4, x1 - 4), yPos);
      }
      function zoneText(text, yA, yB, color) {
        var midY = (yA + yB) / 2;
        if (Math.abs(yB - yA) < 14) midY = Math.min(yA, yB) - 10;
        placeText(text, midY, color);
      }
      zoneText(rewardTicks + " ticks · " + fmtMoney(rewardDollars), yE, yT, profit);
      zoneText(riskTicks + " ticks · " + fmtMoney(-riskDollars), yE, yS, loss);
      var rr = "1 : " + ratio.toFixed(2) + (qty > 1 ? " · " + qty + " cts" : "");
      placeText(rr, yE - 12, ink());
    }

    function drawHandles(item) {
      var spots = anchors(item);
      Object.keys(spots).forEach(function (key) {
        var pt = spots[key];
        if (!pt || pt.x == null || pt.y == null) return;
        handleAt(pt.x, pt.y);
      });
    }

    function anchors(item) {
      var out = {};
      if (item.points && item.points.length) {
        item.points.forEach(function (pt, idx) {
          out["p" + idx] = { x: xForUtc(pt.t), y: yForPrice(pt.p) };
        });
      }
      if (item.type === "long" || item.type === "short") {
        var x1 = xForUtc(Math.min(item.t1, item.t2));
        var x2 = xForUtc(Math.max(item.t1, item.t2));
        var mid = x1 != null && x2 != null ? (x1 + x2) / 2 : null;
        var yE = yForPrice(item.entry);
        out.entry = { x: mid, y: yE };
        out.stop = { x: mid, y: yForPrice(item.stop) };
        out.target = { x: mid, y: yForPrice(item.target) };
        out.t1 = { x: x1, y: yE };
        out.t2 = { x: x2, y: yE };
      }
      return out;
    }

    function render() {
      if (!ctx) return;
      resize();
      var w = canvas.clientWidth || 0;
      var h = canvas.clientHeight || 0;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      clipPlot();
      drawBands();
      var selected = null;
      state.items.forEach(function (item) {
        if (state.selected && item.id === state.selected) {
          selected = item;
          return;
        }
        drawItem(item, false);
      });
      if (state.draft) drawItem(state.draft, true);
      if (selected) {
        haloPass = true;
        drawItem(selected, false);
        haloPass = false;
        drawItem(selected, false);
      }
      ctx.restore();
      if (selected) drawHandles(selected);
    }

    function distSeg(px, py, x1, y1, x2, y2) {
      var dx = x2 - x1;
      var dy = y2 - y1;
      var len2 = dx * dx + dy * dy;
      var t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
      if (t < 0) t = 0;
      if (t > 1) t = 1;
      var x = x1 + t * dx;
      var y = y1 + t * dy;
      var ex = px - x;
      var ey = py - y;
      return Math.sqrt(ex * ex + ey * ey);
    }

    function near(x, y, px, py) {
      if (px == null || py == null) return false;
      var dx = x - px;
      var dy = y - py;
      var r = hitRadius() + 4;
      return dx * dx + dy * dy <= r * r;
    }

    function hitBody(item, x, y) {
      var box = plotBox();
      var r = hitRadius();
      if (item.type === "hline") {
        var yH = yForPrice(item.points[0].p);
        return yH != null && Math.abs(y - yH) <= r && x >= 0 && x <= box.w;
      }
      if (item.type === "hray") {
        var yR = yForPrice(item.points[0].p);
        var xR = xForUtc(item.points[0].t);
        return yR != null && xR != null && Math.abs(y - yR) <= r && x >= xR - r && x <= box.w;
      }
      if (item.type === "vline") {
        var xV = xForUtc(item.points[0].t);
        return xV != null && Math.abs(x - xV) <= r && y >= 0 && y <= box.h;
      }
      if (item.type === "trend" || item.type === "ray") {
        var a = item.points[0];
        var b = item.points[1] || a;
        var x1 = xForUtc(a.t);
        var y1 = yForPrice(a.p);
        var x2 = xForUtc(b.t);
        var y2 = yForPrice(b.p);
        if (x1 == null || y1 == null || x2 == null || y2 == null) return false;
        var end = item.type === "ray" ? rayEnd(x1, y1, x2, y2, box) : { x: x2, y: y2 };
        return distSeg(x, y, x1, y1, end.x, end.y) <= r;
      }
      if (item.type === "rect" || item.type === "fib") {
        var xa = xForUtc(item.points[0].t);
        var ya = yForPrice(item.points[0].p);
        var xb = xForUtc(item.points[1].t);
        var yb = yForPrice(item.points[1].p);
        if (xa == null || ya == null || xb == null || yb == null) return false;
        if (item.type === "rect") {
          var left = Math.min(xa, xb) - r;
          var right = Math.max(xa, xb) + r;
          var top = Math.min(ya, yb) - r;
          var bot = Math.max(ya, yb) + r;
          return x >= left && x <= right && y >= top && y <= bot;
        }
        if (distSeg(x, y, xa, ya, xb, yb) <= r) return true;
        var xStart = Math.min(xa, xb);
        for (var i = 0; i < FIBS.length; i++) {
          var price = item.points[1].p + (item.points[0].p - item.points[1].p) * FIBS[i];
          var yy = yForPrice(price);
          if (yy != null && Math.abs(y - yy) <= r && x >= xStart - r && x <= box.w) return true;
        }
        return false;
      }
      if (item.type === "text") {
        var tx = xForUtc(item.points[0].t);
        var ty = yForPrice(item.points[0].p);
        if (tx == null || ty == null) return false;
        var width = Math.max(24, String(item.text || "").length * 7);
        return x >= tx - 4 && x <= tx + width && y >= ty - 16 && y <= ty + 4;
      }
      if (item.type === "long" || item.type === "short") {
        var x1 = xForUtc(Math.min(item.t1, item.t2));
        var x2 = xForUtc(Math.max(item.t1, item.t2));
        var ys = [yForPrice(item.entry), yForPrice(item.stop), yForPrice(item.target)].filter(function (v) { return v != null; });
        if (x1 == null || x2 == null || ys.length < 2) return false;
        var top = Math.min.apply(null, ys) - r;
        var bot = Math.max.apply(null, ys) + r;
        return x >= x1 - r && x <= x2 + r && y >= top && y <= bot;
      }
      return false;
    }

    function hitTest(x, y) {
      var sel = find(state.selected);
      if (sel) {
        var spots = anchors(sel);
        var keys = Object.keys(spots);
        for (var i = 0; i < keys.length; i++) {
          var pt = spots[keys[i]];
          if (pt && near(x, y, pt.x, pt.y)) return { id: sel.id, handle: keys[i] };
        }
      }
      for (var j = state.items.length - 1; j >= 0; j--) {
        if (hitBody(state.items[j], x, y)) return { id: state.items[j].id, handle: null };
      }
      return null;
    }

    function makePointItem(type, points) {
      return { id: uid(), type: type, color: state.color, points: points, text: "" };
    }

    function updateDraft(draft, origin, cur) {
      if (!draft || !origin || !cur) return;
      if (draft.type === "hline") {
        draft.points[0] = { t: cur.t, p: cur.p };
        return;
      }
      if (draft.type === "hray" || draft.type === "vline") {
        draft.points[0] = { t: cur.t, p: cur.p };
        return;
      }
      if (draft.type === "long" || draft.type === "short") {
        var info = spec();
        var risk = Math.abs(cur.p - origin.p);
        if (risk < info.tick * 4) risk = info.tick * 8;
        draft.entry = origin.p;
        if (draft.type === "long") {
          draft.stop = snapTick(origin.p - risk);
          draft.target = snapTick(origin.p + risk * info.rr);
        } else {
          draft.stop = snapTick(origin.p + risk);
          draft.target = snapTick(origin.p - risk * info.rr);
        }
        var t1 = Math.min(origin.t, cur.t);
        var t2 = Math.max(origin.t, cur.t);
        if (t2 - t1 < 1000) t2 = t1 + barMs() * 8;
        draft.t1 = t1;
        draft.t2 = t2;
        return;
      }
      draft.points[0] = { t: origin.t, p: origin.p };
      draft.points[1] = { t: cur.t, p: cur.p };
    }

    function meaningful(item) {
      if (!item) return false;
      if (item.type === "hline" || item.type === "hray" || item.type === "vline" || item.type === "text") return true;
      if (item.type === "long" || item.type === "short") return item.entry != null && item.stop != null && item.target != null;
      if (!item.points || item.points.length < 2) return false;
      var a = item.points[0];
      var b = item.points[1];
      var x1 = xForUtc(a.t);
      var y1 = yForPrice(a.p);
      var x2 = xForUtc(b.t);
      var y2 = yForPrice(b.p);
      if (x1 == null || y1 == null || x2 == null || y2 == null) return Math.abs(a.p - b.p) > 0 || a.t !== b.t;
      var dx = x1 - x2;
      var dy = y1 - y2;
      return dx * dx + dy * dy >= 16;
    }

    function closeEditor(commit) {
      if (!editor) return;
      var value = editor.input.value.trim();
      var input = editor.input;
      var editing = editor.item;
      var point = editor.point;
      editor = null;
      if (input.parentNode) input.parentNode.removeChild(input);
      if (!commit) {
        render();
        return;
      }
      if (editing) {
        if (value) editing.text = value.slice(0, 80);
        else state.items = state.items.filter(function (item) { return item !== editing; });
        persist();
      } else if (value && point) {
        var item = makePointItem("text", [point]);
        item.text = value.slice(0, 80);
        state.items.push(item);
        setSelected(item.id);
        persist();
      }
      render();
    }

    function openEditor(point, item) {
      closeEditor(false);
      var parent = canvas.parentNode;
      if (!parent) return;
      var input = document.createElement("input");
      input.type = "text";
      input.className = "bt-text-input";
      input.maxLength = 80;
      input.setAttribute("aria-label", "Drawing text");
      input.value = item && item.text ? item.text : "";
      var x = xForUtc(point.t);
      var y = yForPrice(point.p);
      input.style.left = Math.max(4, (x || 8) ) + "px";
      input.style.top = Math.max(4, (y || 24) - 28) + "px";
      parent.appendChild(input);
      editor = { input: input, item: item || null, point: point };
      input.addEventListener("keydown", function (event) {
        if (event.key === "Enter") {
          event.preventDefault();
          closeEditor(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          closeEditor(false);
        }
        event.stopPropagation();
      });
      input.addEventListener("blur", function () { closeEditor(true); });
      setTimeout(function () { try { input.focus(); } catch (err) { /* ignore */ } }, 0);
    }

    function pointerDown(event) {
      if (event.button != null && event.button !== 0) return false;
      var loc = local(event);
      if (state.tool === "eraser") {
        if (!inPlot(loc.x, loc.y)) return false;
        var erased = hitTest(loc.x, loc.y);
        if (!erased) return false;
        removeById(erased.id);
        return true;
      }
      if (state.tool === "select") {
        if (!inPlot(loc.x, loc.y)) return false;
        var hit = hitTest(loc.x, loc.y);
        if (!hit) {
          setSelected("");
          render();
          return false;
        }
        var item = find(hit.id);
        if (item && item.type === "text" && hit.id === state.selected && !hit.handle) {
          openEditor(item.points[0], item);
          return true;
        }
        setSelected(hit.id);
        var origin = readPoint(event) || { t: 0, p: 0 };
        state.gesture = {
          kind: "pending",
          id: hit.id,
          handle: hit.handle,
          origin: origin,
          snapshot: clone(item),
          x: loc.x,
          y: loc.y
        };
        render();
        return true;
      }
      var pt = readPoint(event);
      if (!pt) return false;
      if (state.tool === "text") {
        openEditor(pt, null);
        return true;
      }
      setSelected("");
      if (state.tool === "hline" || state.tool === "hray" || state.tool === "vline") {
        state.draft = makePointItem(state.tool, [pt]);
        state.gesture = { kind: "draft", origin: pt };
        render();
        return true;
      }
      if (state.tool === "long" || state.tool === "short") {
        state.draft = {
          id: uid(),
          type: state.tool,
          color: state.tool === "short" ? downColor() : upColor(),
          entry: pt.p,
          stop: pt.p,
          target: pt.p,
          t1: pt.t,
          t2: pt.t
        };
        updateDraft(state.draft, pt, pt);
        state.gesture = { kind: "draft", origin: pt };
        render();
        return true;
      }
      state.draft = makePointItem(state.tool, [pt, { t: pt.t, p: pt.p }]);
      state.gesture = { kind: "draft", origin: pt };
      render();
      return true;
    }

    function applyDelta(item, snap, dP, dT) {
      if (item.type === "hline") {
        item.points[0].p = snapTick(snap.points[0].p + dP);
        return;
      }
      if (item.type === "vline") {
        item.points[0].t = snap.points[0].t + dT;
        return;
      }
      if (item.type === "long" || item.type === "short") {
        item.entry = snapTick(snap.entry + dP);
        item.stop = snapTick(snap.stop + dP);
        item.target = snapTick(snap.target + dP);
        item.t1 = snap.t1 + dT;
        item.t2 = snap.t2 + dT;
        return;
      }
      item.points = snap.points.map(function (pt) {
        return { t: pt.t + dT, p: snapTick(pt.p + dP) };
      });
    }

    function applyHandle(item, snap, gesture, cur) {
      var handle = gesture.handle;
      if (handle === "p0" && item.points && item.points[0]) {
        item.points[0] = { t: cur.t, p: cur.p };
        return;
      }
      if (handle === "p1" && item.points && item.points[1]) {
        item.points[1] = { t: cur.t, p: cur.p };
        return;
      }
      if (item.type !== "long" && item.type !== "short") return;
      if (handle === "stop") item.stop = cur.p;
      else if (handle === "target") item.target = cur.p;
      else if (handle === "t1") item.t1 = cur.t;
      else if (handle === "t2") item.t2 = cur.t;
      else if (handle === "entry") {
        var dP = cur.p - gesture.origin.p;
        item.entry = snapTick(snap.entry + dP);
        item.stop = snapTick(snap.stop + dP);
        item.target = snapTick(snap.target + dP);
      }
    }

    function restore(item, snap) {
      var copy = clone(snap);
      Object.keys(item).forEach(function (key) { delete item[key]; });
      Object.keys(copy).forEach(function (key) { item[key] = copy[key]; });
    }

    function pointerMove(event) {
      if (!state.gesture && !state.draft) return false;
      var g = state.gesture;
      if (g && g.kind === "pending") {
        var loc = local(event);
        var dx = loc.x - g.x;
        var dy = loc.y - g.y;
        var slop = tapSlop();
        if (dx * dx + dy * dy < slop * slop) return true;
        g.kind = g.handle ? "handle" : "body";
      }
      var cur = readPoint(event);
      if (!cur) return true;
      if (g && g.kind === "draft" && state.draft) updateDraft(state.draft, g.origin, cur);
      else if (g && (g.kind === "body" || g.kind === "handle")) {
        var item = find(g.id);
        if (!item) return false;
        restore(item, g.snapshot);
        if (g.kind === "body") applyDelta(item, g.snapshot, cur.p - g.origin.p, cur.t - g.origin.t);
        else applyHandle(item, g.snapshot, g, cur);
      }
      render();
      return true;
    }

    function pointerUp() {
      var g = state.gesture;
      var tapped = !!(g && g.kind === "pending");
      var changed = false;
      if (state.draft) {
        if (meaningful(state.draft)) {
          state.items.push(state.draft);
          setSelected(state.draft.id);
          changed = true;
        }
        state.draft = null;
      }
      if (g && g.kind !== "draft" && g.kind !== "pending") changed = true;
      state.gesture = null;
      if (changed) persist();
      render();
      if (tapped && state.tool === "select" && state.selected && opts.onTapSelect) opts.onTapSelect(state.selected);
      return changed;
    }

    function cursorFor(event) {
      if (state.tool !== "select") return "crosshair";
      var loc = local(event);
      var hit = hitTest(loc.x, loc.y);
      if (!hit) return "";
      return hit.handle ? "pointer" : "move";
    }

    function setTool(tool) {
      state.tool = tool || "select";
      if (state.draft) {
        state.draft = null;
        state.gesture = null;
        render();
      }
      if (opts.onTool) opts.onTool(state.tool);
    }

    return {
      setDataset: load,
      setTool: setTool,
      getTool: function () { return state.tool; },
      setMagnet: function (on) { state.magnet = !!on; },
      getMagnet: function () { return state.magnet; },
      setColor: function (color) {
        state.color = color || state.color;
        var sel = find(state.selected);
        if (sel) {
          sel.color = state.color;
          persist();
          render();
        }
      },
      getColor: function () { return state.color; },
      selectedColor: function () {
        var sel = find(state.selected);
        return sel && sel.color ? sel.color : state.color;
      },
      render: render,
      pointerDown: pointerDown,
      pointerMove: pointerMove,
      pointerUp: pointerUp,
      cursorFor: cursorFor,
      hasSelection: function () { return !!state.selected && !!find(state.selected); },
      deleteSelected: function () {
        return removeById(state.selected);
      },
      clearAll: function () {
        if (!state.items.length && !state.draft) return false;
        state.items = [];
        state.draft = null;
        state.gesture = null;
        setSelected("");
        persist();
        render();
        return true;
      },
      cancel: function () {
        closeEditor(false);
        state.draft = null;
        state.gesture = null;
        setSelected("");
        if (state.tool !== "select") setTool("select");
        else render();
      },
      cancelGesture: function () {
        if (state.gesture && state.gesture.snapshot && state.gesture.id) {
          var item = find(state.gesture.id);
          if (item) restore(item, state.gesture.snapshot);
        }
        state.draft = null;
        state.gesture = null;
        render();
      },
      isGrabbing: function () {
        return !!(state.gesture && (state.gesture.kind === "body" || state.gesture.kind === "handle"));
      },
      hitAt: function (event) {
        if (!event) return null;
        var loc = local(event);
        if (!inPlot(loc.x, loc.y)) return null;
        return hitTest(loc.x, loc.y);
      },
      select: function (id) {
        if (state.gesture && state.gesture.snapshot && state.gesture.id) {
          var moving = find(state.gesture.id);
          if (moving) restore(moving, state.gesture.snapshot);
        }
        state.draft = null;
        state.gesture = null;
        var next = id && find(id) ? id : "";
        if (state.selected !== next) setSelected(next);
        else if (opts.onSelect) opts.onSelect(next);
        if (editor) closeEditor(false);
        else render();
        return !!state.selected;
      },
      exportItems: function () { return clone(state.items); },
      importItems: function (items) {
        state.items = clone(items || []);
        state.draft = null;
        state.gesture = null;
        setSelected("");
        persist();
        render();
      }
    };
  }

  return { create: create };
});
