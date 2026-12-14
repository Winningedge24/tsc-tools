/* Rolling chart window for multi-million-bar replays.
   Saved bars stay complete. The chart and indicators only see a slice
   ending at the replay cursor, plus a warmup prefix so EMA 200 and
   other lookbacks settle before the first plotted bar. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscChartWindow = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var TARGET = 22000;
  var MAX = 25000;
  var WARMUP = 800;
  var EDGE = 48;
  var CHUNK = 8000;

  function barsPerCandle(tfMs, barMs) {
    var tf = tfMs > 0 ? tfMs : 60000;
    var base = barMs > 0 ? barMs : tf;
    var ratio = Math.round(tf / base);
    return ratio > 1 ? ratio : 1;
  }

  function clamp(value, lo, hi) {
    if (value < lo) return lo;
    if (value > hi) return hi;
    return value;
  }

  function pack(from, to, mode, bpc, barCount, cursor) {
    var active = TARGET * bpc;
    var warm = WARMUP * bpc;
    var maxSpan = MAX * bpc;
    var last = barCount - 1;
    if (last < 0) {
      return {
        from: 0,
        to: -1,
        warmupFrom: 0,
        mode: mode || "rebuild",
        barsPerCandle: bpc,
        cursor: -1,
        target: TARGET,
        max: MAX,
        warmup: WARMUP
      };
    }
    to = clamp(to, 0, last);
    from = clamp(from, 0, to);
    if (to - from + 1 > maxSpan) from = to - maxSpan + 1;
    if (from > to) from = to;
    if (mode === "rebuild" && to - from + 1 > active) from = Math.max(0, to - active + 1);
    return {
      from: from,
      to: to,
      warmupFrom: Math.max(0, from - warm),
      mode: mode,
      barsPerCandle: bpc,
      cursor: clamp(cursor, 0, last),
      target: TARGET,
      max: MAX,
      warmup: WARMUP
    };
  }

  /* req: { barCount, cursor, barsPerCandle, prev, jump, rebuild, edge,
           visibleFrom, visibleTo, seriesLength, follow } */
  function planWindow(req) {
    var input = req || {};
    var barCount = input.barCount | 0;
    var bpc = input.barsPerCandle > 0 ? input.barsPerCandle | 0 : 1;
    var cursor = barCount ? clamp(input.cursor | 0, 0, barCount - 1) : -1;
    var prev = input.prev;
    if (!barCount) return pack(0, -1, "rebuild", bpc, 0, -1);
    var active = TARGET * bpc;
    var maxSpan = MAX * bpc;
    var chunk = CHUNK * bpc;
    /* Center a past trade in the loaded slice without moving the replay cursor.
       Bars after the cursor stay hidden. A trade near the cursor keeps the
       live end of the window; an older trade slides the slice back. */
    if (input.focusIndex != null && input.focusIndex !== "" && isFinite(Number(input.focusIndex))) {
      var focus = clamp(Math.round(Number(input.focusIndex)), 0, cursor);
      var span = active;
      var focusTo;
      var focusFrom;
      if (cursor - focus + 1 <= span) {
        focusTo = cursor;
        focusFrom = Math.max(0, cursor - span + 1);
      } else {
        focusTo = Math.min(cursor, focus + Math.floor(span / 2));
        focusFrom = focusTo - span + 1;
        if (focusFrom < 0) {
          focusFrom = 0;
          focusTo = Math.min(cursor, span - 1);
        }
        if (focus < focusFrom) focusFrom = focus;
        if (focusTo < focus) focusTo = Math.min(cursor, focus);
      }
      if (focusTo - focusFrom + 1 > maxSpan) focusFrom = Math.max(0, focusTo - maxSpan + 1);
      var sameFocus = prev && prev.from === focusFrom && prev.to === focusTo && prev.barsPerCandle === bpc;
      return pack(focusFrom, focusTo, sameFocus ? "hold" : "slide", bpc, barCount, cursor);
    }
    if (!prev || input.rebuild || input.jump || prev.barsPerCandle !== bpc || prev.to == null || prev.to < 0) {
      return pack(cursor - active + 1, cursor, "rebuild", bpc, barCount, cursor);
    }
    if (input.edge) {
      var seriesLength = input.seriesLength | 0;
      var nearLeft = input.visibleFrom != null && input.visibleFrom < EDGE;
      var nearRight = seriesLength > 0 && input.visibleTo != null && input.visibleTo > seriesLength - EDGE;
      if (nearLeft && prev.from > 0) {
        var length = prev.to - prev.from + 1;
        var room = Math.max(0, maxSpan - length);
        var want = Math.min(chunk, prev.from);
        if (want > room && input.follow) return pack(prev.from, prev.to, "hold", bpc, barCount, cursor);
        var nextFrom = prev.from - want;
        var nextTo = prev.to;
        if (want > room) nextTo = prev.to - (want - room);
        if (nextTo < nextFrom) nextTo = nextFrom;
        var mode = nextFrom === prev.from && nextTo === prev.to ? "hold" : "slide";
        return pack(nextFrom, nextTo, mode, bpc, barCount, cursor);
      }
      if (nearRight && prev.to < cursor) {
        var grow = Math.min(chunk, cursor - prev.to);
        var rightTo = prev.to + grow;
        var rightFrom = prev.from;
        if (rightTo - rightFrom + 1 > maxSpan) rightFrom = Math.max(0, rightTo - active + 1);
        var rightMode = rightFrom === prev.from ? "extend" : "slide";
        return pack(rightFrom, rightTo, rightMode, bpc, barCount, cursor);
      }
      return pack(prev.from, prev.to, "hold", bpc, barCount, cursor);
    }
    if (cursor > prev.to) {
      var stepFrom = prev.from;
      var stepMode = "extend";
      if (cursor - stepFrom + 1 > maxSpan) {
        stepFrom = Math.max(0, cursor - active + 1);
        stepMode = "slide";
      }
      return pack(stepFrom, cursor, stepMode, bpc, barCount, cursor);
    }
    if (cursor < prev.from) return pack(cursor - active + 1, cursor, "slide", bpc, barCount, cursor);
    if (cursor < prev.to) return pack(prev.from, cursor, "trim", bpc, barCount, cursor);
    return pack(prev.from, prev.to, "hold", bpc, barCount, cursor);
  }

  function plottedOffset(candles, fromBar) {
    var list = candles || [];
    var i = 0;
    while (i < list.length && list[i] && list[i].to < fromBar) i++;
    return i;
  }

  return {
    TARGET: TARGET,
    MAX: MAX,
    WARMUP: WARMUP,
    EDGE: EDGE,
    CHUNK: CHUNK,
    barsPerCandle: barsPerCandle,
    planWindow: planWindow,
    plottedOffset: plottedOffset
  };
});
