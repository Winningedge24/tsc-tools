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
  var FIB_EXT = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618];

  function create(opts) {
    var canvas = opts.canvas;
    var ctx = canvas.getContext("2d");
    var state = {
      items: [],
      datasetId: "",
      tool: "crosshair",
      magnet: false,
      stay: false,
      locked: false,
      hidden: false,
      nav: "crosshair",
      color: "#0f5c56",
      selected: "",
      draft: null,
      ghost: null,
      sticky: false,
      anchor: null,
      gesture: null
    };
    var editor = null;
    var haloPass = false;
    var styleItem = null;
    var stylePreview = false;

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
      return coarsePointer() ? 18 : 8;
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
      armHistory();
      state.items = next;
      if (state.selected === id) setSelected("");
      persist();
      render();
      commitHistory();
      return true;
    }

    var persistTimer = 0;
    var persistPending = null;

    function writePersistNow() {
      var pending = persistPending;
      persistPending = null;
      persistTimer = 0;
      if (!pending || !pending.datasetId) return;
      try {
        var all = {};
        try { all = JSON.parse(localStorage.getItem(STORAGE) || "{}") || {}; } catch (err) { all = {}; }
        all[pending.datasetId] = pending.items;
        localStorage.setItem(STORAGE, JSON.stringify(all));
      } catch (err2) { /* private mode or a full disk */ }
    }

    function schedulePersistWrite() {
      if (!state.datasetId) return;
      persistPending = { datasetId: state.datasetId, items: state.items };
      if (persistTimer) return;
      var arm = function () {
        persistTimer = setTimeout(writePersistNow, 0);
      };
      if (typeof window !== "undefined" && window.requestAnimationFrame) window.requestAnimationFrame(arm);
      else arm();
    }

    function flushPersist() {
      if (!persistPending && !persistTimer) return;
      clearTimeout(persistTimer);
      writePersistNow();
    }

    function persist() {
      schedulePersistWrite();
      if (opts.onChange) opts.onChange();
    }

    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("pagehide", flushPersist);

    var undoStack = [];
    var redoStack = [];
    var historyLock = false;
    var armedBefore = null;
    var editBefore = null;
    var editTimer = 0;
    var HISTORY_LIMIT = 80;

    function itemsJson() {
      return JSON.stringify(state.items);
    }

    function notifyHistory() {
      if (opts.onHistory) opts.onHistory({ undo: undoStack.length, redo: redoStack.length });
    }

    function resetHistory() {
      undoStack = [];
      redoStack = [];
      armedBefore = null;
      editBefore = null;
      clearTimeout(editTimer);
      editTimer = 0;
      notifyHistory();
    }

    function pushUndo(snapshot) {
      if (historyLock || snapshot == null) return;
      undoStack.push(snapshot);
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
      redoStack = [];
      notifyHistory();
    }

    function dropArm() {
      armedBefore = null;
    }

    function flushEdit() {
      clearTimeout(editTimer);
      editTimer = 0;
      if (editBefore == null || historyLock) {
        editBefore = null;
        return;
      }
      var before = editBefore;
      editBefore = null;
      if (before !== itemsJson()) pushUndo(before);
    }

    function armHistory() {
      if (historyLock || armedBefore != null) return;
      flushEdit();
      armedBefore = itemsJson();
    }

    function commitHistory() {
      if (historyLock) {
        armedBefore = null;
        return;
      }
      flushEdit();
      if (armedBefore == null) return;
      var before = armedBefore;
      armedBefore = null;
      if (before !== itemsJson()) pushUndo(before);
    }

    function noteEdit() {
      if (historyLock) return;
      if (armedBefore != null) commitHistory();
      if (editBefore == null) editBefore = itemsJson();
      clearTimeout(editTimer);
      editTimer = setTimeout(flushEdit, 400);
    }

    function restoreHistory(json) {
      historyLock = true;
      try { state.items = JSON.parse(json); }
      catch (err) { state.items = []; }
      state.draft = null;
      state.gesture = null;
      if (state.selected && !find(state.selected)) setSelected("");
      render();
      schedulePersistWrite();
      historyLock = false;
      notifyHistory();
      if (opts.onChange) opts.onChange();
      if (opts.onSelect) opts.onSelect(state.selected);
    }

    function undo() {
      flushEdit();
      if (armedBefore != null) commitHistory();
      if (!undoStack.length || historyLock) return false;
      redoStack.push(itemsJson());
      restoreHistory(undoStack.pop());
      return true;
    }

    function redo() {
      flushEdit();
      if (armedBefore != null) commitHistory();
      if (!redoStack.length || historyLock) return false;
      undoStack.push(itemsJson());
      restoreHistory(redoStack.pop());
      return true;
    }

    function load(id) {
      var next = id || "";
      if (state.datasetId && state.datasetId !== next) {
        flushPersist();
        if (opts.onChange) opts.onChange();
      }
      dropArm();
      state.datasetId = next;
      state.items = [];
      setSelected("");
      state.draft = null;
      state.gesture = null;
      closeEditor(false);
      if (!state.datasetId) {
        resetHistory();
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
      resetHistory();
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
        ctx.fillStyle = hexAlpha(band.color, band.opacity == null ? 0.12 : band.opacity);
        ctx.fill();
      });
    }

    function stroke(color, width, dash) {
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      var w = width || 1.5;
      var d = dash || [];
      if (styleItem && !stylePreview && !haloPass) {
        var chosen = Number(styleItem.width);
        if (chosen >= 1 && chosen <= 4) w = chosen;
        if (styleItem.style === "dashed") d = [8, 5];
        else if (styleItem.style === "dotted") d = [1.5, 4];
        else if (styleItem.style === "solid") d = [];
      }
      if (haloPass) {
        ctx.strokeStyle = ink();
        ctx.lineWidth = w + 4;
        ctx.setLineDash([]);
        return;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.setLineDash(d);
    }

    function handleAt(x, y) {
      var r = 5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#2962ff";
      ctx.setLineDash([]);
      ctx.stroke();
    }

    function labelInk(item, fallback) {
      return (item && item.textColor) || fallback;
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

    function fontPx(size) {
      return size + "px " + (opts.font || "Segoe UI, sans-serif");
    }

    function putLabel(text, x, y, color, align) {
      if (haloPass || !text) return;
      ctx.font = fontPx(11);
      ctx.fillStyle = color || ink();
      ctx.textAlign = align || "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(text, x, y);
    }

    function clipInfinite(x1, y1, x2, y2, box) {
      var dx = x2 - x1;
      var dy = y2 - y1;
      if (!dx && !dy) return null;
      var hits = [];
      function add(t) {
        if (t == null || !isFinite(t)) return;
        var x = x1 + dx * t;
        var y = y1 + dy * t;
        if (x >= -1 && x <= box.w + 1 && y >= -1 && y <= box.h + 1) hits.push({ x: x, y: y, t: t });
      }
      if (dx) {
        add((0 - x1) / dx);
        add((box.w - x1) / dx);
      }
      if (dy) {
        add((0 - y1) / dy);
        add((box.h - y1) / dy);
      }
      if (hits.length < 2) return null;
      hits.sort(function (a, b) { return a.t - b.t; });
      return { x1: hits[0].x, y1: hits[0].y, x2: hits[hits.length - 1].x, y2: hits[hits.length - 1].y };
    }

    function arrowHead(x1, y1, x2, y2, color) {
      if (haloPass) return;
      var ang = Math.atan2(y2 - y1, x2 - x1);
      var len = 11;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - len * Math.cos(ang - 0.45), y2 - len * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - len * Math.cos(ang + 0.45), y2 - len * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    }

    function strokePoly(points, color, width, dash, alpha) {
      if (!points || points.length < 2) return false;
      var started = false;
      ctx.beginPath();
      for (var i = 0; i < points.length; i++) {
        var x = xForUtc(points[i].t);
        var y = yForPrice(points[i].p);
        if (x == null || y == null) continue;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      if (!started) return false;
      stroke(alpha != null ? hexAlpha(color, alpha) : color, width || 1.75, dash || []);
      ctx.stroke();
      return true;
    }

    function barSpan(t1, t2) {
      var list = rows();
      if (!list.length || t1 == null || t2 == null) return 1;
      var a = opts.chartTime(Math.min(t1, t2));
      var b = opts.chartTime(Math.max(t1, t2));
      var n = 0;
      for (var i = 0; i < list.length; i++) {
        if (list[i].time >= a && list[i].time <= b) n++;
      }
      return Math.max(1, n);
    }

    function durText(t1, t2) {
      var ms = Math.abs((t2 || 0) - (t1 || 0));
      var mins = Math.round(ms / 60000);
      if (mins < 90) return Math.max(1, mins) + "m";
      var hours = Math.floor(mins / 60);
      var rem = mins % 60;
      return hours + "h" + (rem ? " " + rem + "m" : "");
    }

    function deltaText(p1, p2) {
      var d = (p2 || 0) - (p1 || 0);
      var info = spec();
      var pct = p1 ? (d / p1) * 100 : 0;
      var ticks = info.tick > 0 ? Math.round(Math.abs(d) / info.tick) : 0;
      var money = d * info.pointValue * info.contracts;
      var sign = d > 0 ? "+" : d < 0 ? "−" : "";
      return sign + fmtPx(Math.abs(d)) + "  " + (pct > 0 ? "+" : pct < 0 ? "−" : "") + Math.abs(pct).toFixed(2) + "%  " + ticks + " ticks  " + fmtMoney(money);
    }

    function channelOffset(item) {
      var a = item.points[0];
      var b = item.points[1] || a;
      var c = item.points[2] || b;
      var span = b.t - a.t;
      var frac = span ? (c.t - a.t) / span : 0;
      return c.p - (a.p + (b.p - a.p) * frac);
    }

    const extra=globalThis.TscDrawingExtras;
    const def=key=>extra&&Object.hasOwn(extra.definitions,key)?extra.definitions[key]:null;
    const openPath=t=>t==="path"||def(t)?.n===0;
    const isNote=t=>["callout","note","signpost","comment","pricenote"].includes(t);
    function shape(item,box){
      const P=item.points.map(pt=>[xForUtc(pt.t),yForPrice(pt.p)]);
      if(!P.length||P.some(p=>p.some(v=>!Number.isFinite(v))))return {lines:[],texts:[]};
      return extra.geometry(item,P,box,(x1,x2)=>{
        const ts=chart().timeScale(),out=[],list=rows();
        const lo=Math.max(0,Math.round(ts.coordinateToLogical(Math.min(x1,x2))));
        const hi=x2===Infinity?list.length-1:Math.min(list.length-1,Math.round(ts.coordinateToLogical(Math.max(x1,x2))));
        for(let j=lo;j<=hi;j++){
          const r=list[j];
          out.push({x:ts.logicalToCoordinate(j),o:yForPrice(r.open),h:yForPrice(r.high),l:yForPrice(r.low),y:yForPrice(r.close),
            vol:r.volume||0,typ:yForPrice((r.high+r.low+r.close)/3)});
        }
        return out;
      });
    }
    function drawSpecial(item, preview, color, box) {
      if(def(item.type)){
        const geo=shape(item,box);
        ctx.save();stroke(color,preview?1.5:2,preview?[4,3]:[]);
        ctx.beginPath();
        for(const line of geo.lines)line.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
        ctx.stroke();
        if(!haloPass)for(const [[x,y],label] of geo.texts){
          if(def(item.type).n===1){ctx.font="bold 22px system-ui";ctx.textAlign="center";ctx.fillStyle=color;ctx.fillText(label,x,y);}
          else putLabel(label,x,y,labelInk(item,color),"center");
        }
        ctx.restore();return true;
      }
      var type = item.type;
      if (type === "extended") {
        var a = item.points[0];
        var b = item.points[1] || a;
        var x1 = xForUtc(a.t);
        var y1 = yForPrice(a.p);
        var x2 = xForUtc(b.t);
        var y2 = yForPrice(b.p);
        if (x1 == null || y1 == null || x2 == null || y2 == null) return true;
        var seg = clipInfinite(x1, y1, x2, y2, box);
        if (!seg) return true;
        stroke(color, preview ? 1.5 : 1.75, preview ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
        ctx.stroke();
        return true;
      }
      if (type === "cross") {
        var cx = xForUtc(item.points[0].t);
        var cy = yForPrice(item.points[0].p);
        if (cx == null || cy == null) return true;
        stroke(color, 1.5, preview ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(box.w, cy);
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, box.h);
        ctx.stroke();
        putLabel(fmtPx(item.points[0].p), box.w - 4, cy - 2, color, "right");
        return true;
      }
      if (type === "channel") {
        var p0 = item.points[0];
        var p1 = item.points[1] || p0;
        var off = channelOffset(item);
        var top = [{ t: p0.t, p: p0.p + off }, { t: p1.t, p: p1.p + off }];
        var xa = xForUtc(p0.t);
        var ya = yForPrice(p0.p);
        var xb = xForUtc(p1.t);
        var yb = yForPrice(p1.p);
        var xc = xForUtc(top[0].t);
        var yc = yForPrice(top[0].p);
        var xd = xForUtc(top[1].t);
        var yd = yForPrice(top[1].p);
        if (xa == null || ya == null || xb == null || yb == null || xc == null || yc == null || xd == null || yd == null) return true;
        if (!haloPass) {
          ctx.fillStyle = hexAlpha(color, 0.12);
          ctx.beginPath();
          ctx.moveTo(xa, ya);
          ctx.lineTo(xb, yb);
          ctx.lineTo(xd, yd);
          ctx.lineTo(xc, yc);
          ctx.closePath();
          ctx.fill();
        }
        stroke(color, 1.5, preview ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(xa, ya);
        ctx.lineTo(xb, yb);
        ctx.moveTo(xc, yc);
        ctx.lineTo(xd, yd);
        ctx.stroke();
        return true;
      }
      if (type === "fibext") {
        var fa = item.points[0];
        var fb = item.points[1] || fa;
        var fc = item.points[2] || fb;
        var fx1 = xForUtc(fa.t);
        var fy1 = yForPrice(fa.p);
        var fx2 = xForUtc(fb.t);
        var fy2 = yForPrice(fb.p);
        var fx3 = xForUtc(fc.t);
        var fy3 = yForPrice(fc.p);
        if (fx1 == null || fy1 == null || fx2 == null || fy2 == null || fx3 == null || fy3 == null) return true;
        stroke(hexAlpha(color, 0.75), 1, [3, 3]);
        ctx.beginPath();
        ctx.moveTo(fx1, fy1);
        ctx.lineTo(fx2, fy2);
        ctx.lineTo(fx3, fy3);
        ctx.stroke();
        var xStart = Math.min(fx1, fx2, fx3);
        var delta = fb.p - fa.p;
        FIB_EXT.forEach(function (level) {
          var price = fc.p + delta * level;
          var y = yForPrice(price);
          if (y == null) return;
          stroke(color, level === 0 || level === 1 ? 1.5 : 1, []);
          ctx.beginPath();
          ctx.moveTo(xStart, y);
          ctx.lineTo(box.w, y);
          ctx.stroke();
          putLabel(level + "  " + fmtPx(price), xStart + 4, y - 1, color, "left");
        });
        return true;
      }
      if (type === "arrow") {
        var aa = item.points[0];
        var ab = item.points[1] || aa;
        var ax1 = xForUtc(aa.t);
        var ay1 = yForPrice(aa.p);
        var ax2 = xForUtc(ab.t);
        var ay2 = yForPrice(ab.p);
        if (ax1 == null || ay1 == null || ax2 == null || ay2 == null) return true;
        stroke(color, 1.75, preview ? [4, 3] : []);
        ctx.beginPath();
        ctx.moveTo(ax1, ay1);
        ctx.lineTo(ax2, ay2);
        ctx.stroke();
        arrowHead(ax1, ay1, ax2, ay2, color);
        return true;
      }
      if (type === "ellipse") {
        var ea = item.points[0];
        var eb = item.points[1] || ea;
        var ex1 = xForUtc(ea.t);
        var ey1 = yForPrice(ea.p);
        var ex2 = xForUtc(eb.t);
        var ey2 = yForPrice(eb.p);
        if (ex1 == null || ey1 == null || ex2 == null || ey2 == null) return true;
        var erx = Math.max(2, Math.abs(ex2 - ex1) / 2);
        var ery = Math.max(2, Math.abs(ey2 - ey1) / 2);
        var ecx = (ex1 + ex2) / 2;
        var ecy = (ey1 + ey2) / 2;
        if (!haloPass) {
          ctx.fillStyle = hexAlpha(color, 0.12);
          ctx.beginPath();
          ctx.ellipse(ecx, ecy, erx, ery, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        stroke(color, 1.5, preview ? [4, 3] : []);
        ctx.beginPath();
        ctx.ellipse(ecx, ecy, erx, ery, 0, 0, Math.PI * 2);
        ctx.stroke();
        return true;
      }
      if (type === "brush" || type === "highlighter" || type === "path") {
        var wide = type === "highlighter" ? 12 : type === "brush" ? 2.25 : 1.75;
        var alpha = type === "highlighter" ? 0.38 : null;
        strokePoly(item.points, color, wide, preview ? [4, 3] : [], alpha);
        return true;
      }
      if (type === "prange" || type === "drange" || type === "dprange" || type === "measure") {
        var ra = item.points[0];
        var rb = item.points[1] || ra;
        var rx1 = xForUtc(ra.t);
        var ry1 = yForPrice(ra.p);
        var rx2 = xForUtc(rb.t);
        var ry2 = yForPrice(rb.p);
        if (rx1 == null || ry1 == null || rx2 == null || ry2 == null) return true;
        var left = Math.min(rx1, rx2);
        var right = Math.max(rx1, rx2);
        var topY = Math.min(ry1, ry2);
        var botY = Math.max(ry1, ry2);
        var midX = (left + right) / 2;
        var midY = (topY + botY) / 2;
        if (type !== "drange" && !haloPass) {
          ctx.fillStyle = hexAlpha(color, 0.1);
          ctx.fillRect(left, topY, Math.max(2, right - left), Math.max(2, botY - topY));
        }
        stroke(color, 1.5, preview ? [4, 3] : []);
        ctx.beginPath();
        if (type === "prange") {
          ctx.moveTo(left, ry1);
          ctx.lineTo(right, ry1);
          ctx.moveTo(left, ry2);
          ctx.lineTo(right, ry2);
          ctx.moveTo(midX, topY);
          ctx.lineTo(midX, botY);
        } else if (type === "drange") {
          ctx.moveTo(rx1, 0);
          ctx.lineTo(rx1, box.h);
          ctx.moveTo(rx2, 0);
          ctx.lineTo(rx2, box.h);
        } else {
          ctx.strokeRect(left, topY, Math.max(2, right - left), Math.max(2, botY - topY));
          ctx.beginPath();
          ctx.moveTo(rx1, ry1);
          ctx.lineTo(rx2, ry2);
        }
        ctx.stroke();
        var bits = [];
        if (type !== "drange") bits.push(deltaText(ra.p, rb.p));
        if (type !== "prange") bits.push(barSpan(ra.t, rb.t) + " bars · " + durText(ra.t, rb.t));
        putLabel(bits.join("   "), midX, (type === "drange" ? 18 : topY - 2), color, "center");
        return true;
      }
      if (type === "callout") {
        var ca = item.points[0];
        var cb = item.points[1] || ca;
        var cax = xForUtc(ca.t);
        var cay = yForPrice(ca.p);
        var cbx = xForUtc(cb.t);
        var cby = yForPrice(cb.p);
        if (cax == null || cay == null || cbx == null || cby == null) return true;
        var label = item.text || "Callout";
        ctx.font = fontPx(13);
        var tw = Math.max(36, ctx.measureText(label).width);
        var bx = cax;
        var by = cay - 22;
        stroke(color, 1.25, []);
        ctx.beginPath();
        ctx.moveTo(cbx, cby);
        ctx.lineTo(bx + 8, by + 22);
        ctx.stroke();
        if (!haloPass) {
          ctx.fillStyle = "rgba(255,255,255,0.94)";
          ctx.fillRect(bx, by, tw + 12, 22);
        }
        stroke(color, 1.5, []);
        ctx.strokeRect(bx, by, tw + 12, 22);
        if (!haloPass) {
          ctx.fillStyle = labelInk(item, color);
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(label, bx + 6, by + 11);
        }
        return true;
      }
      if (type === "price") {
        var px0 = xForUtc(item.points[0].t);
        var py0 = yForPrice(item.points[0].p);
        if (px0 == null || py0 == null) return true;
        var tag = fmtPx(item.points[0].p);
        ctx.font = fontPx(11);
        var pw = ctx.measureText(tag).width;
        stroke(color, 1.25, []);
        ctx.beginPath();
        ctx.moveTo(px0, py0);
        ctx.lineTo(px0 + 10, py0);
        ctx.stroke();
        if (!haloPass) {
          ctx.fillStyle = color;
          ctx.fillRect(px0 + 10, py0 - 9, pw + 10, 18);
          ctx.fillStyle = "#fff";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(tag, px0 + 15, py0);
        }
        return true;
      }
      return false;
    }

    function drawItem(item, preview) {
      if (state.hidden && !preview) return;
      styleItem = item;
      stylePreview = !!preview;
      var color = item.color || state.color;
      var box = plotBox();
      if (drawSpecial(item, preview, color, box)) return;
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
        if (!haloPass && item.text) putLabel(item.text, (x1 + end.x) / 2, Math.min(y1, end.y) - 4, labelInk(item, color), "center");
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
        ctx.fillStyle = labelInk(item, color);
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
      if (state.ghost) drawItem(state.ghost, true);
      if (state.draft) drawItem(state.draft, true);
      if (selected) {
        haloPass = true;
        drawItem(selected, false);
        haloPass = false;
        drawItem(selected, false);
      }
      ctx.restore();
      if (selected) drawHandles(selected);
      if(opts.onRendered)opts.onRendered();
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

    function hitPolyline(points, x, y) {
      var r = hitRadius();
      if (!points || points.length < 2) return false;
      for (var i = 1; i < points.length; i++) {
        var x1 = xForUtc(points[i - 1].t);
        var y1 = yForPrice(points[i - 1].p);
        var x2 = xForUtc(points[i].t);
        var y2 = yForPrice(points[i].p);
        if (x1 == null || y1 == null || x2 == null || y2 == null) continue;
        if (distSeg(x, y, x1, y1, x2, y2) <= r + 2) return true;
      }
      return false;
    }

    function hitSpecial(item, x, y) {
      if(def(item.type)){
        const geo=shape(item,plotBox()),r=hitRadius()+2;
        return geo.lines.some(line=>line.some(([u,v],i)=>i&&distSeg(x,y,...line[i-1],u,v)<=r))||
          geo.texts.some(([[u,v],s])=>Math.abs(x-u)<Math.max(10,s.length*4)&&Math.abs(y-v)<14);
      }
      var type = item.type;
      var known = {
        extended: 1, cross: 1, channel: 1, fibext: 1, arrow: 1, ellipse: 1,
        brush: 1, highlighter: 1, path: 1, prange: 1, drange: 1, dprange: 1,
        measure: 1, callout: 1, price: 1
      };
      if (!known[type]) return null;
      var box = plotBox();
      var r = hitRadius();
      if (type === "brush" || type === "highlighter" || type === "path" || type === "arrow") {
        return hitPolyline(item.points, x, y);
      }
      if (type === "extended") {
        var a = item.points[0];
        var b = item.points[1] || a;
        var x1 = xForUtc(a.t);
        var y1 = yForPrice(a.p);
        var x2 = xForUtc(b.t);
        var y2 = yForPrice(b.p);
        if (x1 == null || y1 == null || x2 == null || y2 == null) return false;
        var seg = clipInfinite(x1, y1, x2, y2, box);
        return !!(seg && distSeg(x, y, seg.x1, seg.y1, seg.x2, seg.y2) <= r);
      }
      if (type === "cross") {
        var cx = xForUtc(item.points[0].t);
        var cy = yForPrice(item.points[0].p);
        if (cx == null || cy == null) return false;
        return (Math.abs(y - cy) <= r && x >= 0 && x <= box.w) || (Math.abs(x - cx) <= r && y >= 0 && y <= box.h);
      }
      if (type === "channel") {
        var base = [item.points[0], item.points[1] || item.points[0]];
        var off = channelOffset(item);
        var parallel = [
          { t: base[0].t, p: base[0].p + off },
          { t: base[1].t, p: base[1].p + off }
        ];
        return hitPolyline(base, x, y) || hitPolyline(parallel, x, y);
      }
      if (type === "fibext") {
        if (hitPolyline(item.points, x, y)) return true;
        var fa = item.points[0];
        var fb = item.points[1] || fa;
        var fc = item.points[2] || fb;
        var xStart = Math.min(xForUtc(fa.t) || 0, xForUtc(fb.t) || 0, xForUtc(fc.t) || 0);
        var delta = fb.p - fa.p;
        for (var i = 0; i < FIB_EXT.length; i++) {
          var yy = yForPrice(fc.p + delta * FIB_EXT[i]);
          if (yy != null && Math.abs(y - yy) <= r && x >= xStart - r && x <= box.w) return true;
        }
        return false;
      }
      if (type === "ellipse") {
        var ea = item.points[0];
        var eb = item.points[1] || ea;
        var ex1 = xForUtc(ea.t);
        var ey1 = yForPrice(ea.p);
        var ex2 = xForUtc(eb.t);
        var ey2 = yForPrice(eb.p);
        if (ex1 == null || ey1 == null || ex2 == null || ey2 == null) return false;
        var erx = Math.max(4, Math.abs(ex2 - ex1) / 2);
        var ery = Math.max(4, Math.abs(ey2 - ey1) / 2);
        var nx = (x - (ex1 + ex2) / 2) / erx;
        var ny = (y - (ey1 + ey2) / 2) / ery;
        return nx * nx + ny * ny <= 1.2;
      }
      if (type === "prange" || type === "dprange" || type === "measure" || type === "callout" || type === "price") {
        var pa = item.points[0];
        var pb = item.points[1] || pa;
        var px1 = xForUtc(pa.t);
        var py1 = yForPrice(pa.p);
        var px2 = xForUtc(pb.t);
        var py2 = yForPrice(pb.p);
        if (px1 == null || py1 == null || px2 == null || py2 == null) return false;
        if (type === "price") return Math.abs(x - px1) <= 48 && Math.abs(y - py1) <= r + 8;
        var left = Math.min(px1, px2) - r;
        var right = Math.max(px1, px2) + r;
        var top = Math.min(py1, py2) - r;
        var bot = Math.max(py1, py2) + r;
        return x >= left && x <= right && y >= top && y <= bot;
      }
      if (type === "drange") {
        var d1 = xForUtc(item.points[0].t);
        var d2 = xForUtc((item.points[1] || item.points[0]).t);
        if (d1 == null || d2 == null) return false;
        var lo = Math.min(d1, d2) - r;
        var hi = Math.max(d1, d2) + r;
        return x >= lo && x <= hi && y >= 0 && y <= box.h;
      }
      return false;
    }

    function hitBody(item, x, y) {
      if (state.hidden) return false;
      var special = hitSpecial(item, x, y);
      if (special != null) return special;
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
      return {
        id: uid(),
        type: type,
        color: state.color,
        points: points,
        text: "",
        textColor: state.color,
        width: 2,
        style: "solid",
        locked: false
      };
    }

    function updateDraft(draft, origin, cur) {
      if (!draft || !origin || !cur) return;
      if (draft.freehand) {
        var last = draft.points[draft.points.length - 1];
        var x1 = xForUtc(last.t);
        var y1 = yForPrice(last.p);
        var x2 = xForUtc(cur.t);
        var y2 = yForPrice(cur.p);
        if (x1 == null || y1 == null || x2 == null || y2 == null) {
          draft.points.push({ t: cur.t, p: cur.p });
          return;
        }
        var dx = x1 - x2;
        var dy = y1 - y2;
        if (dx * dx + dy * dy >= 16) draft.points.push({ t: cur.t, p: cur.p });
        return;
      }
      if (draft.extend && draft.points && draft.points.length) {
        draft.points[draft.points.length - 1] = { t: cur.t, p: cur.p };
        return;
      }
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

    function needsMore(item) {
      if (!item) return false;
      if(openPath(item.type))return !item.done;
      if(def(item.type))return item.points.length<def(item.type).n;
      if (item.type === "channel" || item.type === "fibext") return !item.points || item.points.length < 3;
      return false;
    }

    function finishDraft() {
      var draft = state.draft;
      if (!draft) return false;
      if (draft.type === "zoom") {
        if (meaningful(draft)) applyZoom(draft);
        state.draft = null;
        state.gesture = null;
        render();
        if (!state.stay) setTool(state.nav || "select");
        return false;
      }
      if (openPath(draft.type)) draft.done = true;
      if (!meaningful(draft)) {
        state.draft = null;
        state.gesture = null;
        render();
        return false;
      }
      state.items.push(draft);
      setSelected(draft.id);
      state.draft = null;
      state.gesture = null;
      persist();
      commitHistory();
      render();
      if (isNote(draft.type)) openEditor(draft.points[0], draft);
      if (!state.stay && state.tool !== "select" && state.tool !== "crosshair") setTool(state.nav || "select");
      return true;
    }

    function applyZoom(item) {
      var c = chart();
      var s = series();
      if (!c || !s || !item.points || item.points.length < 2) return;
      var x1 = xForUtc(item.points[0].t);
      var x2 = xForUtc(item.points[1].t);
      if (x1 == null || x2 == null) return;
      var l1 = c.timeScale().coordinateToLogical(x1);
      var l2 = c.timeScale().coordinateToLogical(x2);
      if (l1 == null || l2 == null || !isFinite(l1) || !isFinite(l2)) return;
      var lo = Math.min(l1, l2);
      var hi = Math.max(l1, l2);
      if (hi - lo < 2) hi = lo + 2;
      try { c.timeScale().setVisibleLogicalRange({ from: lo, to: hi }); } catch (err) { /* ignore */ }
      var p1 = item.points[0].p;
      var p2 = item.points[1].p;
      try {
        var scale = s.priceScale();
        if (scale && scale.setVisibleRange && Math.abs(p1 - p2) > 0) {
          scale.applyOptions({ autoScale: false });
          scale.setVisibleRange({ from: Math.min(p1, p2), to: Math.max(p1, p2) });
        }
      } catch (err2) { /* price scale stays automatic */ }
    }

    function meaningful(item) {
      if(item && def(item.type))return item.points.length>=(def(item.type).n||2);
      if (!item) return false;
      if (item.type === "hline" || item.type === "hray" || item.type === "vline" || item.type === "text" || item.type === "cross" || item.type === "price") return true;
      if (item.type === "brush" || item.type === "highlighter" || item.type === "path") return !!(item.points && item.points.length >= 2);
      if (item.type === "channel" || item.type === "fibext") return !!(item.points && item.points.length >= 3);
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
        armHistory();
        if (value) editing.text = value.slice(0, 80);
        else state.items = state.items.filter(function (item) { return item !== editing; });
        persist();
        commitHistory();
      } else if (value && point) {
        armHistory();
        var item = makePointItem("text", [point]);
        item.text = value.slice(0, 80);
        state.items.push(item);
        setSelected(item.id);
        persist();
        commitHistory();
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

    function singleClickTool(tool) {
      if(def(tool))return def(tool).n===1;
      return tool === "hline" || tool === "hray" || tool === "vline" || tool === "cross" || tool === "price";
    }

    function twoClickTool(tool) {
      if(def(tool))return def(tool).n!==1;
      return ["trend", "ray", "extended", "fib", "fibext", "rect", "ellipse", "path", "arrow", "long", "short", "prange", "drange", "dprange", "measure", "callout", "channel", "zoom"].indexOf(tool) !== -1;
    }

    function clearPlacement() {
      state.draft = null;
      state.ghost = null;
      state.sticky = false;
      state.anchor = null;
      state.gesture = null;
    }

    function beginClick(pt) {
      state.ghost = null;
      state.anchor = { t: pt.t, p: pt.p };
      state.sticky = true;
      state.gesture = null;
      setSelected("");
      if (state.tool === "long" || state.tool === "short") {
        state.draft = {
          id: uid(),
          type: state.tool,
          color: state.tool === "short" ? downColor() : upColor(),
          textColor: state.color,
          width: 2,
          style: "solid",
          locked: false,
          text: "",
          entry: pt.p,
          stop: pt.p,
          target: pt.p,
          t1: pt.t,
          t2: pt.t
        };
        updateDraft(state.draft, pt, pt);
      } else if (openPath(state.tool)) {
        state.draft = makePointItem(state.tool, [pt]);
        state.draft.clickAt = Date.now();
      } else {
        state.draft = makePointItem(state.tool, [pt, { t: pt.t, p: pt.p }]);
      }
      render();
    }

    function advanceClick(pt) {
      var draft = state.draft;
      if (!draft) return false;
      if (openPath(draft.type)) {
        if (Date.now() - (draft.clickAt || 0) < 320 && draft.points && draft.points.length >= 2) {
          var tail = draft.points[draft.points.length - 1];
          var prev = draft.points[draft.points.length - 2];
          if (tail && prev && tail.t === prev.t && tail.p === prev.p) draft.points.pop();
          state.sticky = false;
          state.anchor = null;
          finishDraft();
          return true;
        }
        var end = draft.points[draft.points.length - 1];
        if (end) {
          end.t = pt.t;
          end.p = pt.p;
        }
        draft.points.push({ t: pt.t, p: pt.p });
        draft.extend = true;
        draft.clickAt = Date.now();
        state.anchor = { t: pt.t, p: pt.p };
        render();
        return true;
      }
      updateDraft(draft, state.anchor, pt);
      if (draft.points && draft.points.length < (def(draft.type)?.n || (["channel","fibext"].includes(draft.type)?3:2))) {
        draft.points.push({ t: pt.t, p: pt.p });
        draft.extend = true;
        state.anchor = { t: pt.t, p: pt.p };
        render();
        return true;
      }
      state.sticky = false;
      state.anchor = null;
      finishDraft();
      return true;
    }

    function pointerDown(event) {
      if (event.button != null && event.button !== 0) return false;
      armHistory();
      var loc = local(event);
      if (state.draft && state.draft.waiting) {
        var next = readPoint(event);
        if (!next) return true;
        if (openPath(state.draft.type) && Date.now() - (state.draft.clickAt || 0) < 320) {
          finishDraft();
          return true;
        }
        state.draft.points.push({ t: next.t, p: next.p });
        state.draft.extend = true;
        state.draft.waiting = false;
        state.gesture = { kind: "draft", origin: next };
        render();
        return true;
      }
      if (state.tool === "eraser") {
        if (state.locked) return false;
        if (!inPlot(loc.x, loc.y)) return false;
        var erased = hitTest(loc.x, loc.y);
        if (!erased) return false;
        removeById(erased.id);
        return true;
      }
      if (state.tool === "select" || state.tool === "crosshair") {
        if (!inPlot(loc.x, loc.y)) return false;
        if (state.hidden) return false;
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
        if (state.locked || (item && item.locked)) {
          render();
          return true;
        }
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
      if (state.tool === "brush" || state.tool === "highlighter") {
        state.draft = makePointItem(state.tool, [pt]);
        state.draft.freehand = true;
        state.gesture = { kind: "draft", origin: pt };
        render();
        return true;
      }
      if (singleClickTool(state.tool)) {
        var made = makePointItem(state.tool, [pt]);
        state.items.push(made);
        setSelected(made.id);
        state.ghost = null;
        state.draft = null;
        state.gesture = null;
        persist();
        commitHistory();
        render();
        if (!state.stay) setTool(state.nav || "select");
        return true;
      }
      if (twoClickTool(state.tool)) {
        if (state.sticky && state.draft) return advanceClick(pt);
        beginClick(pt);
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
      var handle = gesture.handle || "";
      if (handle.charAt(0) === "p" && item.points) {
        var idx = Number(handle.slice(1));
        if (item.points[idx]) {
          if (item.type === "hline") item.points[idx] = { t: item.points[idx].t, p: cur.p };
          else if (item.type === "vline") item.points[idx] = { t: cur.t, p: item.points[idx].p };
          else item.points[idx] = { t: cur.t, p: cur.p };
          return;
        }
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
      if (!state.gesture && state.sticky && state.draft) {
        var live = readPoint(event);
        if (!live) return true;
        updateDraft(state.draft, state.anchor, live);
        render();
        return true;
      }
      if (!state.gesture && !state.draft && singleClickTool(state.tool)) {
        var hover = readPoint(event);
        if (!hover) {
          if (state.ghost) {
            state.ghost = null;
            render();
          }
          return false;
        }
        if (!state.ghost || state.ghost.type !== state.tool) state.ghost = makePointItem(state.tool, [hover]);
        else {
          state.ghost.color = state.color;
          state.ghost.points[0] = { t: hover.t, p: hover.p };
        }
        render();
        return true;
      }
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
      if (state.sticky) {
        state.gesture = null;
        return false;
      }
      var g = state.gesture;
      var tapped = !!(g && g.kind === "pending");
      var changed = false;
      if (state.draft && state.draft.type === "zoom") {
        dropArm();
        finishDraft();
        return false;
      }
      if (state.draft && openPath(state.draft.type) && state.draft.points && state.draft.points.length === 2) {
        var pa = state.draft.points[0];
        var pb = state.draft.points[1];
        if (pa.t === pb.t && pa.p === pb.p) state.draft.points.pop();
      }
      if (state.draft && needsMore(state.draft)) {
        state.draft.waiting = true;
        state.draft.extend = false;
        state.draft.clickAt = Date.now();
        state.gesture = null;
        render();
        return false;
      }
      if (state.draft) {
        if (meaningful(state.draft)) {
          var made = state.draft;
          state.items.push(made);
          setSelected(made.id);
          changed = true;
          state.draft = null;
          if (made.type === "callout") openEditor(made.points[0], made);
        } else state.draft = null;
      }
      if (g && g.kind !== "draft" && g.kind !== "pending") changed = true;
      state.gesture = null;
      if (changed) {
        persist();
        commitHistory();
      } else dropArm();
      render();
      if (changed && !state.stay && state.tool !== "select" && state.tool !== "crosshair" && state.tool !== "eraser") {
        setTool(state.nav || "select");
      }
      if (tapped && (state.tool === "select" || state.tool === "crosshair") && state.selected && opts.onTapSelect) opts.onTapSelect(state.selected);
      return changed;
    }

    function cursorFor(event) {
      if (state.tool !== "select" && state.tool !== "crosshair") return "crosshair";
      var loc = local(event);
      var hit = hitTest(loc.x, loc.y);
      if (!hit) return state.tool === "crosshair" ? "crosshair" : "";
      var held = find(hit.id);
      if (held && held.locked) return "default";
      return hit.handle ? "pointer" : "move";
    }

    function setTool(tool) {
      state.tool = tool || "select";
      if (state.tool === "select" || state.tool === "crosshair") state.nav = state.tool;
      clearPlacement();
      render();
      if (opts.onTool) opts.onTool(state.tool);
    }

    return {
      setDataset: load,
      setTool: setTool,
      getTool: function () { return state.tool; },
      isPlacing: function () {
        return !!(state.draft || (state.gesture && state.gesture.kind === "draft"));
      },
      setMagnet: function (on) { state.magnet = !!on; },
      getMagnet: function () { return state.magnet; },
      setColor: function (color) {
        state.color = color || state.color;
        var sel = find(state.selected);
        if (sel) {
          noteEdit();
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
      previewItems: function(items){state.items=items;render();},
      pointerDown: pointerDown,
      pointerMove: pointerMove,
      pointerUp: pointerUp,
      cursorFor: cursorFor,
      hasSelection: function () { return !!state.selected && !!find(state.selected); },
      deleteSelected: function () {
        if (state.locked) return false;
        return removeById(state.selected);
      },
      removeSelected: function () { return removeById(state.selected); },
      selectedSnapshot: function () {
        var item = find(state.selected);
        if (!item) return null;
        var spots = anchors(item);
        var keys = Object.keys(spots);
        var screen = null;
        for (var i = 0; i < keys.length; i++) {
          var pt = spots[keys[i]];
          if (!pt || pt.x == null || pt.y == null || !isFinite(pt.x) || !isFinite(pt.y)) continue;
          var rect = canvas.getBoundingClientRect();
          screen = { x: rect.left + pt.x, y: rect.top + pt.y };
          break;
        }
        return {
          id: item.id,
          type: item.type,
          color: item.color || state.color,
          text: item.text || "",
          textColor: item.textColor || item.color || state.color,
          width: item.width >= 1 ? Number(item.width) : 2,
          style: item.style || "solid",
          locked: !!item.locked,
          x: screen ? screen.x : null,
          y: screen ? screen.y : null
        };
      },
      patchSelected: function (patch) {
        var item = find(state.selected);
        if (!item || !patch) return false;
        noteEdit();
        if (patch.color) {
          item.color = patch.color;
          state.color = patch.color;
        }
        if (patch.textColor) item.textColor = patch.textColor;
        if (patch.text != null) item.text = String(patch.text).slice(0, 80);
        if (patch.width != null) {
          var width = Math.round(Number(patch.width));
          if (width >= 1 && width <= 4) item.width = width;
        }
        if (patch.style === "solid" || patch.style === "dashed" || patch.style === "dotted") item.style = patch.style;
        if (patch.locked != null) item.locked = !!patch.locked;
        persist();
        render();
        if (opts.onSelect) opts.onSelect(item.id);
        return true;
      },
      setStay: function (on) { state.stay = !!on; },
      getStay: function () { return state.stay; },
      setLocked: function (on) { state.locked = !!on; },
      getLocked: function () { return state.locked; },
      setHidden: function (on) {
        state.hidden = !!on;
        if (state.hidden) setSelected("");
        render();
      },
      getHidden: function () { return state.hidden; },
      clearAll: function () {
        if (!state.items.length && !state.draft) return false;
        armHistory();
        state.items = [];
        state.draft = null;
        state.gesture = null;
        setSelected("");
        persist();
        commitHistory();
        render();
        return true;
      },
      addHorizontal: function (price, time) {
        if (price == null || !isFinite(Number(price))) return false;
        armHistory();
        var item = makePointItem("hline", [{ t: time || Date.now(), p: snapTick(Number(price)) }]);
        state.items.push(item);
        setSelected(item.id);
        clearPlacement();
        persist();
        commitHistory();
        render();
        return true;
      },
      cancel: function () {
        closeEditor(false);
        clearPlacement();
        setSelected("");
        if (state.tool !== "select") setTool("select");
        else render();
      },
      cancelGesture: function () {
        if (state.gesture && state.gesture.snapshot && state.gesture.id) {
          var item = find(state.gesture.id);
          if (item) restore(item, state.gesture.snapshot);
        }
        clearPlacement();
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
      importItems: function (items, opts) {
        historyLock = true;
        dropArm();
        state.items = clone(items || []);
        state.draft = null;
        state.gesture = null;
        setSelected("");
        render();
        historyLock = false;
        resetHistory();
        if (opts && opts.silent) schedulePersistWrite();
        else persist();
      },
      flushPersist: flushPersist,
      undo: undo,
      redo: redo,
      canUndo: function () { return undoStack.length > 0; },
      canRedo: function () { return redoStack.length > 0; }
    };
  }

  return { create: create };
});
