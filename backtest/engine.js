/* Replay simulation. Pure functions: no DOM, no storage, no network.
   A market click fills at the current bar's close. A working order
   queued for later fills at the next bar's open when the replay moves.
   Stops and targets are checked on bars after the fill. If one bar
   touches both, the stop fills. A stop that gaps through fills at the open. */
(function (root, factory) {
  "use strict";
  var timeApi = root && root.TscBacktestTime;
  if (!timeApi && typeof require === "function") timeApi = require("./time.js");
  var api = factory(timeApi || {});
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscBacktest = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (time) {
  "use strict";

  var TIMEFRAMES = [
    { id: "1m", label: "1m", ms: 60000 },
    { id: "2m", label: "2m", ms: 120000 },
    { id: "5m", label: "5m", ms: 300000 },
    { id: "15m", label: "15m", ms: 900000 },
    { id: "1h", label: "1h", ms: 3600000 }
  ];

  var INSTRUMENTS = [
    { id: "MNQ", label: "MNQ", pointValue: 2, tick: 0.25 },
    { id: "NQ", label: "NQ", pointValue: 20, tick: 0.25 },
    { id: "MES", label: "MES", pointValue: 5, tick: 0.25 },
    { id: "ES", label: "ES", pointValue: 50, tick: 0.25 },
    { id: "custom", label: "Custom", pointValue: 1, tick: 0 }
  ];

  var FILL_NOTE = "Buy and Sell market orders fill at the current bar's close and do not move the replay. A working limit or stop fills at the next bar's open when Play or Step moves. If a bar touches both the stop and the target, the stop fills. If a bar opens through the stop, the fill is the open. A manual close fills at the current bar's close.";

  function roundMoney(value) {
    return Math.round(value * 100) / 100;
  }

  function num(value) {
    var n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function timeframeMs(id) {
    for (var i = 0; i < TIMEFRAMES.length; i++) {
      if (TIMEFRAMES[i].id === id) return TIMEFRAMES[i].ms;
    }
    return 60000;
  }

  function stepFitsBase(id, barMs) {
    var base = Number(barMs);
    if (!(base > 0)) return true;
    return timeframeMs(id) + 1 >= base * 0.75;
  }

  function createState(opts) {
    var o = opts || {};
    var point = num(o.pointValue);
    var commission = num(o.commission);
    return {
      pointValue: point != null && point > 0 ? point : 1,
      commission: commission != null && commission >= 0 ? commission : 0,
      trades: [],
      position: null,
      pending: null
    };
  }

  function queueMarket(state, order) {
    var src = order || {};
    var contracts = num(src.contracts);
    state.pending = {
      id: src.id || ("ord-" + state.trades.length),
      side: src.side === "short" ? "short" : "long",
      contracts: contracts != null && contracts > 0 ? contracts : 1,
      riskMode: src.riskMode === "dollars" ? "dollars" : "points",
      stopDist: src.stopDist == null || src.stopDist === "" ? null : num(src.stopDist),
      targetDist: src.targetDist == null || src.targetDist === "" ? null : num(src.targetDist)
    };
    if (src.attempt != null && src.attempt !== "") {
      var attempt = num(src.attempt);
      if (attempt != null) state.pending.attempt = attempt;
    }
    return state.pending;
  }

  function pointsFor(dist, mode, pointValue, contracts) {
    if (dist == null) return null;
    if (mode === "dollars") {
      var denom = pointValue * contracts;
      if (!(denom > 0)) return null;
      return dist / denom;
    }
    return dist;
  }

  function bracketPrices(side, entry, order, pointValue) {
    var stopPts = pointsFor(order.stopDist, order.riskMode, pointValue, order.contracts);
    var targetPts = pointsFor(order.targetDist, order.riskMode, pointValue, order.contracts);
    var stop = null;
    var target = null;
    if (stopPts != null) stop = side === "long" ? entry - stopPts : entry + stopPts;
    if (targetPts != null) target = side === "long" ? entry + targetPts : entry - targetPts;
    return { stop: stop, target: target };
  }

  function feeFor(position) {
    return roundMoney((position.commission || 0) * position.contracts * 2);
  }

  function grossFor(position, exitPrice) {
    var points = position.side === "long" ? exitPrice - position.entry : position.entry - exitPrice;
    return roundMoney(points * position.contracts * position.pointValue);
  }

  function closePosition(state, exitPrice, bar, index, reason) {
    var pos = state.position;
    if (!pos) return null;
    var gross = grossFor(pos, exitPrice);
    var fees = feeFor(pos);
    var trade = {
      id: pos.id,
      side: pos.side,
      contracts: pos.contracts,
      entry: pos.entry,
      exit: exitPrice,
      stop: pos.stop,
      target: pos.target,
      entryTime: pos.entryTime,
      exitTime: bar.t,
      entryIndex: pos.entryIndex,
      exitIndex: index,
      reason: reason,
      gross: gross,
      commission: fees,
      pnl: roundMoney(gross - fees),
      pointValue: pos.pointValue
    };
    if (pos.attempt != null) trade.attempt = pos.attempt;
    state.trades.push(trade);
    state.position = null;
    return { type: "close", trade: trade };
  }

  function checkExit(state, bar, index) {
    var pos = state.position;
    if (!pos) return null;
    var stopHit = false;
    var targetHit = false;
    if (pos.stop != null) {
      stopHit = pos.side === "long" ? bar.l <= pos.stop : bar.h >= pos.stop;
    }
    if (pos.target != null) {
      targetHit = pos.side === "long" ? bar.h >= pos.target : bar.l <= pos.target;
    }
    if (stopHit) {
      var stopPrice = pos.stop;
      if (pos.side === "long" && bar.o <= pos.stop) stopPrice = bar.o;
      if (pos.side === "short" && bar.o >= pos.stop) stopPrice = bar.o;
      return closePosition(state, stopPrice, bar, index, "stop");
    }
    if (targetHit) {
      var targetPrice = pos.target;
      if (pos.side === "long" && bar.o >= pos.target) targetPrice = bar.o;
      if (pos.side === "short" && bar.o <= pos.target) targetPrice = bar.o;
      return closePosition(state, targetPrice, bar, index, "target");
    }
    return null;
  }

  function fillPending(state, bar, index) {
    var order = state.pending;
    if (!order) return null;
    return openAt(state, bar, index, order, bar.o);
  }

  /* Open at a chosen price on this bar. The click path uses the close
     so the position exists before the replay moves. A queued order still
     uses the next bar's open via fillPending. Stops are not checked on
     the fill bar: the fill is the last price of that bar. */
  function openAt(state, bar, index, order, entry) {
    if (!state || !bar || !order || state.position) return null;
    var price = num(entry);
    if (price == null) return null;
    var prices = bracketPrices(order.side, price, order, state.pointValue);
    state.position = {
      id: order.id,
      side: order.side,
      contracts: order.contracts,
      entry: price,
      stop: prices.stop,
      target: prices.target,
      entryTime: bar.t,
      entryIndex: index,
      pointValue: state.pointValue,
      commission: state.commission
    };
    if (order.attempt != null) state.position.attempt = order.attempt;
    state.pending = null;
    return { type: "fill", position: state.position };
  }

  function openMarket(state, bar, index, order) {
    if (!state || !bar || state.position) return null;
    var src = order || {};
    var contracts = num(src.contracts);
    var built = {
      id: src.id || ("ord-" + state.trades.length),
      side: src.side === "short" ? "short" : "long",
      contracts: contracts != null && contracts > 0 ? contracts : 1,
      riskMode: src.riskMode === "dollars" ? "dollars" : "points",
      stopDist: src.stopDist == null || src.stopDist === "" ? null : num(src.stopDist),
      targetDist: src.targetDist == null || src.targetDist === "" ? null : num(src.targetDist)
    };
    if (src.attempt != null && src.attempt !== "") {
      var attempt = num(src.attempt);
      if (attempt != null) built.attempt = attempt;
    }
    return openAt(state, bar, index, built, bar.c);
  }

  function advance(state, bars, from, to) {
    var events = [];
    var cursor = from;
    var last = Math.min(to, bars.length - 1);
    for (var i = from + 1; i <= last; i++) {
      cursor = i;
      var bar = bars[i];
      if (state.pending && !state.position) {
        var fill = fillPending(state, bar, i);
        if (fill) events.push(fill);
        var sameBar = checkExit(state, bar, i);
        if (sameBar) events.push(sameBar);
      } else if (state.position) {
        var hit = checkExit(state, bar, i);
        if (hit) events.push(hit);
      }
    }
    return { cursor: cursor, events: events };
  }

  function closeManual(state, bar, index) {
    if (!state.position || !bar) return null;
    state.pending = null;
    return closePosition(state, bar.c, bar, index, "manual");
  }

  function roundPx(value) {
    return Math.round(value * 1e8) / 1e8;
  }

  function closeSlice(state, pos, qty, exitPrice, bar, index, reason) {
    var part = {
      side: pos.side,
      contracts: qty,
      entry: pos.entry,
      pointValue: pos.pointValue
    };
    var gross = grossFor(part, exitPrice);
    var fees = roundMoney((pos.commission || 0) * qty * 2);
    var trade = {
      id: (pos.id || "tr") + "-" + (state.trades.length + 1),
      side: pos.side,
      contracts: qty,
      entry: pos.entry,
      exit: exitPrice,
      stop: pos.stop,
      target: pos.target,
      entryTime: pos.entryTime,
      exitTime: bar.t,
      entryIndex: pos.entryIndex,
      exitIndex: index,
      reason: reason,
      gross: gross,
      commission: fees,
      pnl: roundMoney(gross - fees),
      pointValue: pos.pointValue
    };
    if (pos.attempt != null) trade.attempt = pos.attempt;
    state.trades.push(trade);
    return trade;
  }

  /* Change an open position at the current bar's close.
     Same side adds contracts at a weighted average entry.
     An opposite order smaller than the position reduces it.
     An equal opposite order flattens and does not open the other side.
     A larger opposite order closes this side and opens the extra contracts. */
  function applyMarket(state, bar, index, order) {
    var pos = state.position;
    if (!state || !pos || !bar) return null;
    var src = order || {};
    var qty = num(src.contracts);
    if (!(qty > 0)) qty = 1;
    var side = src.side === "short" ? "short" : "long";
    var fill = bar.c;
    state.pending = null;
    if (pos.side === side) {
      var nextQty = pos.contracts + qty;
      pos.entry = roundPx((pos.entry * pos.contracts + fill * qty) / nextQty);
      pos.contracts = nextQty;
      return { type: "scale", position: pos };
    }
    if (qty < pos.contracts - 1e-6) {
      var reduced = closeSlice(state, pos, qty, fill, bar, index, "manual");
      pos.contracts = roundPx(pos.contracts - qty);
      return { type: "reduce", trade: reduced, position: pos };
    }
    if (qty <= pos.contracts + 1e-6) {
      return closePosition(state, fill, bar, index, "manual");
    }
    var closed = closePosition(state, fill, bar, index, "manual");
    var remain = roundPx(qty - closed.trade.contracts);
    var bracket = {
      contracts: remain,
      riskMode: src.riskMode === "dollars" ? "dollars" : "points",
      stopDist: src.stopDist == null || src.stopDist === "" ? null : num(src.stopDist),
      targetDist: src.targetDist == null || src.targetDist === "" ? null : num(src.targetDist)
    };
    var prices = bracketPrices(side, fill, bracket, state.pointValue);
    state.position = {
      id: src.id || ("ord-" + state.trades.length),
      side: side,
      contracts: remain,
      entry: fill,
      stop: prices.stop,
      target: prices.target,
      entryTime: bar.t,
      entryIndex: index,
      pointValue: state.pointValue,
      commission: state.commission
    };
    if (src.attempt != null && src.attempt !== "") {
      var attempt = num(src.attempt);
      if (attempt != null) state.position.attempt = attempt;
    }
    return { type: "flip", trade: closed.trade, position: state.position };
  }

  function extendAggregate(bars, candles, toIndex, tfMs) {
    var list = candles || [];
    var end = Math.min(toIndex, bars.length - 1);
    if (end < 0 || !bars.length) return list;
    var bucketMs = tfMs > 0 ? tfMs : 60000;
    var start = 0;
    if (list.length) {
      var last = list[list.length - 1];
      if (last.to >= end && last.from <= end) return list;
      start = last.to + 1;
    }
    if (start > end) return list;
    var more = aggregate(bars, start, end, tfMs);
    if (list.length && more.length) {
      var prev = list[list.length - 1];
      var nxt = more[0];
      var prevBucket = prev.bucket != null ? prev.bucket : Math.floor(prev.t / bucketMs) * bucketMs;
      var nextBucket = nxt.bucket != null ? nxt.bucket : Math.floor(nxt.t / bucketMs) * bucketMs;
      if (prevBucket === nextBucket) {
        if (nxt.h > prev.h) prev.h = nxt.h;
        if (nxt.l < prev.l) prev.l = nxt.l;
        prev.c = nxt.c;
        prev.v += nxt.v;
        prev.to = nxt.to;
        more.shift();
      }
    }
    for (var i = 0; i < more.length; i++) list.push(more[i]);
    return list;
  }

  function trimAggregate(bars, candles, toIndex, tfMs) {
    var list = candles || [];
    var end = Math.max(0, Math.min(toIndex, bars.length - 1));
    if (!bars.length) return list;
    while (list.length && list[list.length - 1].from > end) list.pop();
    if (!list.length) return aggregate(bars, 0, end, tfMs);
    var last = list[list.length - 1];
    if (last.to > end) {
      var rebuilt = aggregate(bars, last.from, end, tfMs);
      if (rebuilt.length) list[list.length - 1] = rebuilt[rebuilt.length - 1];
      else list.pop();
    }
    return list;
  }

  function breakeven(state) {
    if (!state.position) return false;
    state.position.stop = state.position.entry;
    return true;
  }

  function setStop(state, price) {
    if (!state.position) return;
    state.position.stop = price == null || price === "" ? null : num(price);
  }

  function setTarget(state, price) {
    if (!state.position) return;
    state.position.target = price == null || price === "" ? null : num(price);
  }

  function unrealized(state, bar) {
    if (!state.position || !bar) return 0;
    return roundMoney(grossFor(state.position, bar.c) - feeFor(state.position));
  }

  function aggregate(bars, from, to, tfMs) {
    var out = [];
    var bucketMs = tfMs > 0 ? tfMs : 60000;
    var cur = null;
    var start = Math.max(0, from);
    var end = Math.min(to, bars.length - 1);
    for (var i = start; i <= end; i++) {
      var bar = bars[i];
      var key = Math.floor(bar.t / bucketMs) * bucketMs;
      if (!cur || key !== cur.bucket) {
        cur = { t: key, o: bar.o, h: bar.h, l: bar.l, c: bar.c, v: bar.v, from: i, to: i, bucket: key };
        out.push(cur);
      } else {
        if (bar.h > cur.h) cur.h = bar.h;
        if (bar.l < cur.l) cur.l = bar.l;
        cur.c = bar.c;
        cur.v += bar.v;
        cur.to = i;
      }
    }
    return out;
  }

  function stepCursor(bars, cursor, tfMs) {
    if (!bars.length || cursor >= bars.length - 1) return Math.max(0, cursor);
    var bucketMs = tfMs > 0 ? tfMs : 60000;
    var next = cursor + 1;
    var bucket = Math.floor(bars[next].t / bucketMs);
    var i = next;
    while (i + 1 < bars.length && Math.floor(bars[i + 1].t / bucketMs) === bucket) i++;
    return i;
  }

  function stepCursorBack(bars, cursor, tfMs) {
    if (!bars.length || cursor <= 0) return 0;
    var bucketMs = tfMs > 0 ? tfMs : 60000;
    var bucket = Math.floor(bars[cursor].t / bucketMs);
    var i = cursor;
    while (i > 0 && Math.floor(bars[i - 1].t / bucketMs) === bucket) i--;
    if (i <= 0) return 0;
    return i - 1;
  }

  function indexAtOrAfter(bars, utcMs) {
    if (!bars.length) return -1;
    var lo = 0;
    var hi = bars.length - 1;
    if (utcMs <= bars[0].t) return 0;
    if (utcMs > bars[hi].t) return -1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (bars[mid].t < utcMs) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function sessionKey(utcMs, mode) {
    if (mode === "utc") {
      var day = new Date(utcMs);
      return day.getUTCFullYear() + "-" + day.getUTCMonth() + "-" + day.getUTCDate();
    }
    var p = time.utcToEtParts(utcMs);
    var stamp = Date.UTC(p.year, p.month - 1, p.day);
    if (p.hour * 60 + p.minute < 18 * 60) stamp -= 86400000;
    return String(stamp);
  }

  function vwapPush(state, bar, mode) {
    var key = sessionKey(bar.t, mode);
    if (key !== state.key) {
      state.key = key;
      state.pv = 0;
      state.v = 0;
    }
    var weight = bar.v > 0 ? bar.v : 1;
    var typical = (bar.h + bar.l + bar.c) / 3;
    state.pv += typical * weight;
    state.v += weight;
    return state.v ? state.pv / state.v : typical;
  }

  function summarize(trades, opts) {
    var options = opts || {};
    var list = trades || [];
    var wins = 0;
    var losses = 0;
    var scratches = 0;
    var grossWin = 0;
    var grossLoss = 0;
    var net = 0;
    list.forEach(function (trade) {
      var pnl = Number(trade.pnl) || 0;
      net += pnl;
      if (pnl > 0) {
        wins++;
        grossWin += pnl;
      } else if (pnl < 0) {
        losses++;
        grossLoss += pnl;
      } else scratches++;
    });
    var account = num(options.accountSize);
    if (account == null || account < 0) account = 0;
    var trailing = num(options.trailingDrawdown);
    if (trailing == null || trailing < 0) trailing = 0;
    var dailyLimit = num(options.dailyLossLimit);
    if (dailyLimit == null || dailyLimit < 0) dailyLimit = 0;
    var openPnl = num(options.openPnl) || 0;
    var equity = 0;
    var peak = 0;
    var maxDd = 0;
    var curve = [{ t: options.startTime || null, equity: 0 }];
    var high = account;
    var accountEquity = account;
    var trailBreach = false;
    var trailAt = null;
    list.forEach(function (trade) {
      equity = roundMoney(equity + (Number(trade.pnl) || 0));
      if (equity > peak) peak = equity;
      if (peak - equity > maxDd) maxDd = peak - equity;
      curve.push({ t: trade.exitTime, equity: equity });
      accountEquity = roundMoney(account + equity);
      if (accountEquity > high) high = accountEquity;
      if (trailing > 0 && accountEquity <= roundMoney(high - trailing)) {
        trailBreach = true;
        if (trailAt == null) trailAt = trade.exitTime;
      }
    });
    var marked = roundMoney(accountEquity + openPnl);
    if (openPnl) curve.push({ t: options.openTime || null, equity: roundMoney(equity + openPnl) });
    var markedPnl = roundMoney(equity + openPnl);
    if (markedPnl > peak) peak = markedPnl;
    if (peak - markedPnl > maxDd) maxDd = peak - markedPnl;
    if (marked > high) high = marked;
    var floor = trailing > 0 ? roundMoney(high - trailing) : null;
    if (trailing > 0 && marked <= floor) {
      trailBreach = true;
      if (trailAt == null) trailAt = options.openTime || null;
    }
    var days = {};
    list.forEach(function (trade) {
      var key = time.dateKey ? time.dateKey(trade.exitTime) : String(trade.exitTime).slice(0, 10);
      days[key] = roundMoney((days[key] || 0) + (Number(trade.pnl) || 0));
    });
    if (openPnl && options.openTime && time.dateKey) {
      var openKey = time.dateKey(options.openTime);
      days[openKey] = roundMoney((days[openKey] || 0) + openPnl);
    }
    var worst = 0;
    var worstDay = "";
    Object.keys(days).forEach(function (key) {
      if (days[key] < worst) {
        worst = days[key];
        worstDay = key;
      }
    });
    var dailyBreach = dailyLimit > 0 && worst <= -dailyLimit;
    var count = list.length;
    return {
      count: count,
      wins: wins,
      losses: losses,
      scratches: scratches,
      winRate: count ? wins / count : null,
      profitFactor: grossLoss < 0 ? grossWin / Math.abs(grossLoss) : (grossWin > 0 ? Infinity : null),
      expectancy: count ? roundMoney(net / count) : null,
      avgWin: wins ? roundMoney(grossWin / wins) : null,
      avgLoss: losses ? roundMoney(grossLoss / losses) : null,
      net: roundMoney(net),
      maxDrawdown: roundMoney(maxDd),
      equity: curve,
      openPnl: roundMoney(openPnl),
      accountEquity: marked,
      trailingFloor: floor,
      trailBreach: trailBreach,
      trailAt: trailAt,
      worstDay: worstDay,
      worstDayPnl: roundMoney(worst),
      dailyBreach: dailyBreach,
      breached: trailBreach || dailyBreach
    };
  }

  /* Causal indicators. Index i depends only on bars 0..i, so a replay
     that has not revealed the future cannot leak it in. EMA and RMA
     seed with a simple average of the first period of non-null values,
     matching TradingView. Keltner Channels are an EMA with Wilder ATR.
     DMI matches TradingView's Directional Movement Index (ta.dmi):
     +DM/-DM start on bar 1, true range includes bar 0, both are Wilder
     smoothed, and ADX is a second Wilder smooth of DX. */

  function empty(len) {
    var out = new Array(len);
    for (var i = 0; i < len; i++) out[i] = null;
    return out;
  }

  function rma(values, period) {
    var len = values ? values.length : 0;
    var out = empty(len);
    var p = period | 0;
    if (!(p >= 1)) return out;
    var sum = 0;
    var count = 0;
    var prev = null;
    for (var i = 0; i < len; i++) {
      var v = values[i];
      if (v == null || !isFinite(v)) continue;
      if (prev == null) {
        sum += v;
        count++;
        if (count < p) continue;
        prev = sum / p;
        out[i] = prev;
      } else {
        prev = (prev * (p - 1) + v) / p;
        out[i] = prev;
      }
    }
    return out;
  }

  function ema(values, period) {
    var len = values ? values.length : 0;
    var out = empty(len);
    var p = period | 0;
    if (!(p >= 1)) return out;
    var k = 2 / (p + 1);
    var sum = 0;
    var count = 0;
    var prev = null;
    for (var i = 0; i < len; i++) {
      var v = values[i];
      if (v == null || !isFinite(v)) continue;
      if (prev == null) {
        sum += v;
        count++;
        if (count < p) continue;
        prev = sum / p;
        out[i] = prev;
      } else {
        prev = v * k + prev * (1 - k);
        out[i] = prev;
      }
    }
    return out;
  }

  function sma(values, period) {
    var len = values ? values.length : 0;
    var out = empty(len);
    var p = period | 0;
    if (!(p >= 1)) return out;
    var sum = 0;
    var count = 0;
    for (var i = 0; i < len; i++) {
      var v = Number(values[i]);
      if (!isFinite(v)) {
        sum = 0;
        count = 0;
        continue;
      }
      sum += v;
      count++;
      if (count > p) {
        sum -= Number(values[i - p]);
        count = p;
      }
      if (count === p) out[i] = sum / p;
    }
    return out;
  }

  function trueRanges(bars) {
    var len = bars ? bars.length : 0;
    var out = empty(len);
    for (var i = 0; i < len; i++) {
      var bar = bars[i];
      var span = bar.h - bar.l;
      if (!i) {
        out[i] = span;
        continue;
      }
      var prev = bars[i - 1].c;
      out[i] = Math.max(span, Math.abs(bar.h - prev), Math.abs(bar.l - prev));
    }
    return out;
  }

  function atr(bars, period) {
    return rma(trueRanges(bars || []), period);
  }

  function closesOf(bars) {
    var out = new Array(bars.length);
    for (var i = 0; i < bars.length; i++) out[i] = bars[i].c;
    return out;
  }

  function keltner(bars, emaLength, atrLength, mult) {
    var src = bars || [];
    var mid = ema(closesOf(src), emaLength);
    var range = atr(src, atrLength);
    var m = Number(mult);
    if (!isFinite(m)) m = 2;
    var out = empty(src.length);
    for (var i = 0; i < src.length; i++) {
      if (mid[i] == null || range[i] == null) continue;
      out[i] = {
        mid: mid[i],
        upper: mid[i] + m * range[i],
        lower: mid[i] - m * range[i]
      };
    }
    return out;
  }

  function bollinger(values, period, mult) {
    var src = values || [];
    var mid = sma(src, period);
    var p = period | 0;
    var m = Number(mult);
    if (!isFinite(m)) m = 2;
    var out = empty(src.length);
    if (!(p >= 1)) return out;
    for (var i = 0; i < src.length; i++) {
      if (mid[i] == null) continue;
      var sum = 0;
      for (var j = i - p + 1; j <= i; j++) {
        var d = src[j] - mid[i];
        sum += d * d;
      }
      var dev = Math.sqrt(sum / p) * m;
      out[i] = { mid: mid[i], upper: mid[i] + dev, lower: mid[i] - dev };
    }
    return out;
  }

  function rsi(values, period) {
    var src = values || [];
    var gains = empty(src.length);
    var losses = empty(src.length);
    for (var i = 1; i < src.length; i++) {
      var change = src[i] - src[i - 1];
      gains[i] = change > 0 ? change : 0;
      losses[i] = change < 0 ? -change : 0;
    }
    var avgG = rma(gains, period);
    var avgL = rma(losses, period);
    var out = empty(src.length);
    for (var k = 0; k < src.length; k++) {
      if (avgG[k] == null || avgL[k] == null) continue;
      if (avgL[k] === 0) out[k] = 100;
      else out[k] = 100 - 100 / (1 + avgG[k] / avgL[k]);
    }
    return out;
  }

  function macd(values, fast, slow, signal) {
    var src = values || [];
    var fastE = ema(src, fast);
    var slowE = ema(src, slow);
    var line = empty(src.length);
    for (var i = 0; i < src.length; i++) {
      if (fastE[i] == null || slowE[i] == null) continue;
      line[i] = fastE[i] - slowE[i];
    }
    var sig = ema(line, signal);
    var out = empty(src.length);
    for (var k = 0; k < src.length; k++) {
      if (line[k] == null) continue;
      out[k] = {
        macd: line[k],
        signal: sig[k],
        hist: sig[k] == null ? null : line[k] - sig[k]
      };
    }
    return out;
  }

  function dmi(bars, diLength, adxSmoothing) {
    var src = bars || [];
    var n = src.length;
    var plusDM = empty(n);
    var minusDM = empty(n);
    var tr = empty(n);
    for (var i = 0; i < n; i++) {
      if (!i) {
        tr[i] = src[i].h - src[i].l;
        continue;
      }
      var up = src[i].h - src[i - 1].h;
      var down = src[i - 1].l - src[i].l;
      plusDM[i] = up > down && up > 0 ? up : 0;
      minusDM[i] = down > up && down > 0 ? down : 0;
      var prev = src[i - 1].c;
      tr[i] = Math.max(src[i].h - src[i].l, Math.abs(src[i].h - prev), Math.abs(src[i].l - prev));
    }
    var smPlus = rma(plusDM, diLength);
    var smMinus = rma(minusDM, diLength);
    var smTr = rma(tr, diLength);
    var plus = empty(n);
    var minus = empty(n);
    var dx = empty(n);
    var lastPlus = null;
    var lastMinus = null;
    for (var k = 0; k < n; k++) {
      var rawP = null;
      var rawM = null;
      if (smPlus[k] != null && smMinus[k] != null && smTr[k]) {
        rawP = 100 * smPlus[k] / smTr[k];
        rawM = 100 * smMinus[k] / smTr[k];
      }
      if (rawP == null || !isFinite(rawP)) plus[k] = lastPlus;
      else {
        plus[k] = rawP;
        lastPlus = rawP;
      }
      if (rawM == null || !isFinite(rawM)) minus[k] = lastMinus;
      else {
        minus[k] = rawM;
        lastMinus = rawM;
      }
      if (plus[k] == null || minus[k] == null) continue;
      var sum = plus[k] + minus[k];
      dx[k] = Math.abs(plus[k] - minus[k]) / (sum === 0 ? 1 : sum);
    }
    var adxR = rma(dx, adxSmoothing);
    var out = empty(n);
    for (var j = 0; j < n; j++) {
      if (plus[j] == null && minus[j] == null) continue;
      out[j] = {
        plus: plus[j],
        minus: minus[j],
        adx: adxR[j] == null ? null : 100 * adxR[j]
      };
    }
    return out;
  }

  /* Incremental twins of the batch indicators. A replay precomputes the
     series once, then push() / replaceLast() keep the same values as the
     batch functions without walking from bar 0 on every forward tick. */
  function sourcePrice(bar, name) {
    if (!bar) return null;
    var open = bar.o != null ? bar.o : bar.open;
    var high = bar.h != null ? bar.h : bar.high;
    var low = bar.l != null ? bar.l : bar.low;
    var close = bar.c != null ? bar.c : bar.close;
    if (name === "open") return open;
    if (name === "high") return high;
    if (name === "low") return low;
    if (name === "hl2") return (Number(high) + Number(low)) / 2;
    if (name === "hlc3") return (Number(high) + Number(low) + Number(close)) / 3;
    if (name === "ohlc4") return (Number(open) + Number(high) + Number(low) + Number(close)) / 4;
    return close;
  }

  function barHLC(bar) {
    return {
      h: Number(bar && (bar.h != null ? bar.h : bar.high)),
      l: Number(bar && (bar.l != null ? bar.l : bar.low)),
      c: Number(bar && (bar.c != null ? bar.c : bar.close))
    };
  }

  function emaApply(period, state, value) {
    var p = period | 0;
    var sum = state ? state.sum : 0;
    var count = state ? state.count : 0;
    var prev = state ? state.prev : null;
    var out = null;
    if (!(p >= 1) || value == null || !isFinite(value)) {
      return { sum: sum, count: count, prev: prev, out: null };
    }
    if (prev == null) {
      sum += value;
      count++;
      if (count >= p) {
        prev = sum / p;
        out = prev;
      }
    } else {
      var k = 2 / (p + 1);
      prev = value * k + prev * (1 - k);
      out = prev;
    }
    return { sum: sum, count: count, prev: prev, out: out };
  }

  function smaApply(period, state, value) {
    var p = period | 0;
    var buf = state && state.buf ? state.buf.slice() : [];
    var sum = state ? state.sum : 0;
    var out = null;
    var v = Number(value);
    if (!(p >= 1) || !isFinite(v)) {
      buf = [];
      sum = 0;
    } else {
      buf.push(v);
      sum += v;
      if (buf.length > p) sum -= buf.shift();
      if (buf.length === p) out = sum / p;
    }
    return { buf: buf, sum: sum, out: out };
  }

  function rmaApply(period, state, value) {
    var p = period | 0;
    var sum = state ? state.sum : 0;
    var count = state ? state.count : 0;
    var prev = state ? state.prev : null;
    var out = null;
    if (!(p >= 1) || value == null || !isFinite(value)) {
      return { sum: sum, count: count, prev: prev, out: null };
    }
    if (prev == null) {
      sum += value;
      count++;
      if (count >= p) {
        prev = sum / p;
        out = prev;
      }
    } else {
      prev = (prev * (p - 1) + value) / p;
      out = prev;
    }
    return { sum: sum, count: count, prev: prev, out: out };
  }

  function rsiApply(period, state, price) {
    var prevClose = state ? state.prevClose : null;
    var gain = null;
    var loss = null;
    var finite = price != null && isFinite(price);
    if (prevClose != null && finite) {
      var change = price - prevClose;
      gain = change > 0 ? change : 0;
      loss = change < 0 ? -change : 0;
    } else if (prevClose != null) {
      gain = 0;
      loss = 0;
    }
    var g = rmaApply(period, state && state.g, gain);
    var l = rmaApply(period, state && state.l, loss);
    var out = null;
    if (g.out != null && l.out != null) {
      if (l.out === 0) out = 100;
      else out = 100 - 100 / (1 + g.out / l.out);
    }
    return { prevClose: finite ? price : prevClose, g: g, l: l, out: out };
  }

  function macdApply(fast, slow, signal, state, price) {
    var f = emaApply(fast, state && state.f, price);
    var s = emaApply(slow, state && state.s, price);
    var line = (f.out == null || s.out == null) ? null : f.out - s.out;
    var sig = emaApply(signal, state && state.sig, line);
    var out = null;
    if (line != null) {
      out = {
        macd: line,
        signal: sig.out,
        hist: sig.out == null ? null : line - sig.out
      };
    }
    return { f: f, s: s, sig: sig, out: out };
  }

  function bbApply(period, mult, state, price) {
    var mid = smaApply(period, state && state.mid, price);
    var out = null;
    if (mid.out != null && mid.buf && mid.buf.length) {
      var p = mid.buf.length;
      var sum = 0;
      var m = Number(mult);
      if (!isFinite(m)) m = 2;
      for (var j = 0; j < p; j++) {
        var d = mid.buf[j] - mid.out;
        sum += d * d;
      }
      var dev = Math.sqrt(sum / p) * m;
      out = { mid: mid.out, upper: mid.out + dev, lower: mid.out - dev };
    }
    return { mid: mid, out: out };
  }

  function kcApply(emaLen, atrLen, mult, state, bar, price) {
    var hl = barHLC(bar);
    var mid = emaApply(emaLen, state && state.mid, price);
    var prevC = state ? state.prevC : null;
    var tr = prevC == null ? hl.h - hl.l : Math.max(hl.h - hl.l, Math.abs(hl.h - prevC), Math.abs(hl.l - prevC));
    var atr = rmaApply(atrLen, state && state.atr, tr);
    var m = Number(mult);
    if (!isFinite(m)) m = 2;
    var out = null;
    if (mid.out != null && atr.out != null) {
      out = { mid: mid.out, upper: mid.out + m * atr.out, lower: mid.out - m * atr.out };
    }
    return { mid: mid, atr: atr, prevC: hl.c, out: out };
  }

  function dmiApply(diLen, adxLen, state, bar) {
    var hl = barHLC(bar);
    var prev = state && state.prevBar;
    var tr;
    var plusDM = null;
    var minusDM = null;
    if (!prev) tr = hl.h - hl.l;
    else {
      var up = hl.h - prev.h;
      var down = prev.l - hl.l;
      plusDM = up > down && up > 0 ? up : 0;
      minusDM = down > up && down > 0 ? down : 0;
      tr = Math.max(hl.h - hl.l, Math.abs(hl.h - prev.c), Math.abs(hl.l - prev.c));
    }
    var smPlus = rmaApply(diLen, state && state.smPlus, plusDM);
    var smMinus = rmaApply(diLen, state && state.smMinus, minusDM);
    var smTr = rmaApply(diLen, state && state.smTr, tr);
    var lastPlus = state ? state.lastPlus : null;
    var lastMinus = state ? state.lastMinus : null;
    var rawP = null;
    var rawM = null;
    if (smPlus.out != null && smMinus.out != null && smTr.out) {
      rawP = 100 * smPlus.out / smTr.out;
      rawM = 100 * smMinus.out / smTr.out;
    }
    var plus;
    var minus;
    if (rawP == null || !isFinite(rawP)) plus = lastPlus;
    else { plus = rawP; lastPlus = rawP; }
    if (rawM == null || !isFinite(rawM)) minus = lastMinus;
    else { minus = rawM; lastMinus = rawM; }
    var dx = null;
    if (plus != null && minus != null) {
      var sum = plus + minus;
      dx = Math.abs(plus - minus) / (sum === 0 ? 1 : sum);
    }
    var adx = rmaApply(adxLen, state && state.adx, dx);
    var out = null;
    if (!(plus == null && minus == null)) {
      out = { plus: plus, minus: minus, adx: adx.out == null ? null : 100 * adx.out };
    }
    return {
      prevBar: { h: hl.h, l: hl.l, c: hl.c },
      smPlus: smPlus,
      smMinus: smMinus,
      smTr: smTr,
      lastPlus: lastPlus,
      lastMinus: lastMinus,
      adx: adx,
      out: out
    };
  }

  function extraStudyStep(type, p) {
    var defaults = { atr: 14, wma: 9, vwma: 20, mom: 10, roc: 9, cci: 20, willr: 14 };
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || defaults[type]));
    var source = p.source || (type === "cci" ? "hlc3" : "close");

    if (type === "atr") {
      return function (state, bar) {
        var row = barHLC(bar);
        var range = row.h - row.l;
        if (state) range = Math.max(range, Math.abs(row.h - state.close), Math.abs(row.l - state.close));
        var average = rmaApply(length, state && state.average, range);
        return { close: row.c, average: average, out: average.out };
      };
    }

    var lagged = type === "mom" || type === "roc";
    var size = length + (lagged ? 1 : 0);
    return function (state, bar) {
      var values = state ? state.values.slice(Math.max(0, state.values.length - size + 1)) : [];
      var value = Number(sourcePrice(bar, source));
      var row = barHLC(bar);
      var volume = bar.v != null ? bar.v : bar.volume;
      values.push({ price: value, high: row.h, low: row.l, volume: volume == null ? NaN : Number(volume) });
      var out = null;
      if (values.length === size) {
        if (lagged) {
          var previous = values[0].price;
          if (type === "mom") out = value - previous;
          else if (previous !== 0) out = 100 * (value - previous) / previous;
        } else if (type === "willr") {
          var high = Math.max.apply(null, values.map(function (point) { return point.high; }));
          var low = Math.min.apply(null, values.map(function (point) { return point.low; }));
          if (high !== low) out = -100 * (high - row.c) / (high - low);
        } else if (type === "cci") {
          var mean = values.reduce(function (sum, point) { return sum + point.price; }, 0) / length;
          var deviation = values.reduce(function (sum, point) { return sum + Math.abs(point.price - mean); }, 0) / length;
          if (deviation) out = (value - mean) / (0.015 * deviation);
        } else {
          var sum = 0;
          var weightSum = 0;
          values.forEach(function (point, index) {
            var weight = type === "wma" ? index + 1 : point.volume;
            weightSum += weight;
            sum += weight * point.price;
          });
          if (weightSum > 0) out = sum / weightSum;
        }
      }
      return { values: values, out: out != null && isFinite(out) ? out : null };
    };
  }

  function additionalStudyStep(type, p) {
    var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || (type === "cmf" ? 20 : type === "smma" ? 7 : 9)));
    if (type === "smma") {
      return function (state, bar) { return rmaApply(length, state, sourcePrice(bar, p.source || "close")); };
    }
    if (type === "dema" || type === "tema") {
      return function (state, bar) {
        var first = emaApply(length, state && state.first, sourcePrice(bar, p.source || "close"));
        var second = emaApply(length, state && state.second, first.out);
        var third = type === "tema" ? emaApply(length, state && state.third, second.out) : null;
        var out = null;
        if (second.out != null && (!third || third.out != null)) {
          out = third ? 3 * first.out - 3 * second.out + third.out : 2 * first.out - second.out;
        }
        return { first: first, second: second, third: third, out: out };
      };
    }
    if (type === "ao") {
      return function (state, bar) {
        var price = sourcePrice(bar, "hl2");
        var fast = smaApply(5, state && state.fast, price);
        var slow = smaApply(34, state && state.slow, price);
        return { fast: fast, slow: slow, out: slow.out == null ? null : fast.out - slow.out };
      };
    }
    if (type === "bop") {
      return function (_, bar) {
        var row = barHLC(bar);
        return { out: row.h === row.l ? 0 : (row.c - sourcePrice(bar, "open")) / (row.h - row.l) };
      };
    }
    if (type === "cmf" || type === "adl" || type === "obv" || type === "pvt" || type === "netvol") {
      return function (state, bar) {
        var row = barHLC(bar);
        var rawVolume = bar.v != null ? bar.v : bar.volume;
        var volume = rawVolume == null ? NaN : Number(rawVolume);
        var previous = state ? state.close : row.c;
        var direction = Math.sign(row.c - previous);
        var flow = row.h === row.l && isFinite(volume) ? 0 : volume * (2 * row.c - row.h - row.l) / (row.h - row.l);
        if (type === "cmf") {
          var flows = smaApply(length, state && state.flows, flow);
          var volumes = smaApply(length, state && state.volumes, volume);
          return { flows: flows, volumes: volumes, out: isFinite(volume) && volumes.out > 0 && flows.out != null ? flows.out / volumes.out : null };
        }
        var delta = flow;
        if (type === "obv" || type === "netvol") delta = direction * volume;
        if (type === "pvt") delta = previous === 0 ? NaN : volume * (row.c - previous) / previous;
        var total = (state ? state.total : 0) + (isFinite(delta) ? delta : 0);
        return { close: row.c, total: total, out: isFinite(delta) ? (type === "netvol" ? delta : total) : null };
      };
    }
    return null;
  }

  function candleStudyStep(type, p) {
    var defaults = { donchian: 20, supertrend: 10, bbpercent: 20, bbwidth: 20, adx: 14, mfi: 14, nvi: 1, pvi: 1 };
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || defaults[type]));
    var factor = p.mult == null ? (type === "supertrend" ? 3 : 2) : p.mult;
    if (type === "adx") {
      var smooth = Math.max(1, Math.min(200, Math.round(Number(p.smooth)) || 14));
      return function (state, bar) {
        var dmi = dmiApply(length, smooth, state && state.dmi, bar);
        return { dmi: dmi, out: dmi.out ? dmi.out.adx : null };
      };
    }
    if (type === "bbpercent" || type === "bbwidth") {
      return function (state, bar) {
        var price = sourcePrice(bar, p.source || "close");
        var band = bbApply(length, factor, state && state.band, price);
        var out = null;
        if (band.out) {
          var span = band.out.upper - band.out.lower;
          if (type === "bbpercent" && span !== 0) out = (price - band.out.lower) / span;
          if (type === "bbwidth" && band.out.mid !== 0) out = 100 * span / band.out.mid;
        }
        return { band: band, out: out };
      };
    }
    if (type === "donchian") {
      return function (state, bar) {
        var rows = state ? state.rows.slice(Math.max(0, state.rows.length - length + 1)) : [];
        rows.push(barHLC(bar));
        var out = null;
        if (rows.length === length) {
          var upper = -Infinity;
          var lower = Infinity;
          rows.forEach(function (row) {
            upper = Math.max(upper, row.h);
            lower = Math.min(lower, row.l);
          });
          out = { upper: upper, mid: (upper + lower) / 2, lower: lower };
        }
        return { rows: rows, out: out };
      };
    }
    if (type === "supertrend") {
      var atrStep = extraStudyStep("atr", { length: length });
      return function (state, bar) {
        var atr = atrStep(state && state.atr, bar);
        var row = barHLC(bar);
        if (atr.out == null) return { atr: atr, out: null };
        var center = (row.h + row.l) / 2;
        var lower = center - factor * atr.out;
        var upper = center + factor * atr.out;
        var falling = true;
        if (state && state.out != null) {
          if (lower <= state.lower && state.atr.close >= state.lower) lower = state.lower;
          if (upper >= state.upper && state.atr.close <= state.upper) upper = state.upper;
          falling = state.falling ? row.c <= upper : row.c < lower;
        }
        return { atr: atr, lower: lower, upper: upper, falling: falling, out: falling ? upper : lower };
      };
    }
    return function (state, bar) {
      var price = sourcePrice(bar, type === "mfi" ? p.source || "hlc3" : "close");
      var rawVolume = bar.v != null ? bar.v : bar.volume;
      var volume = rawVolume == null ? NaN : Number(rawVolume);
      if (type === "mfi") {
        var change = state ? price - state.price : 0;
        var flow = price * volume;
        var positive = smaApply(length, state && state.positive, isFinite(flow) ? (change > 0 ? flow : 0) : NaN);
        var negative = smaApply(length, state && state.negative, isFinite(flow) ? (change < 0 ? flow : 0) : NaN);
        var total = positive.out + negative.out;
        var out = positive.out != null && negative.out != null && total > 0 ? 100 * positive.out / total : null;
        return { price: price, positive: positive, negative: negative, out: out };
      }
      var index = state ? state.index : 1000;
      if (state && state.price !== 0 && isFinite(volume) && isFinite(state.volume)) {
        var match = type === "nvi" ? volume < state.volume : volume > state.volume;
        if (match) index *= price / state.price;
      }
      return { price: price, volume: volume, index: index, out: isFinite(volume) ? index : null };
    };
  }


  function volumeAndRangeStep(type, p) {
    if (type !== "aroonosc" && type !== "eom" && type !== "chaikin") return null;
    var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || (type === "chaikin" ? 3 : 14)));
    if (type === "chaikin") {
      var slowLength = Math.max(1, Math.min(400, Math.round(Number(p.slow)) || 10));
      var step = additionalStudyStep("adl", {});
      return function (state, bar) {
        var adl = step(state && state.adl, bar);
        var fast = emaApply(length, state && state.fast, adl.out);
        var slow = emaApply(slowLength, state && state.slow, adl.out);
        return { adl: adl, fast: fast, slow: slow, out: fast.out == null || slow.out == null ? null : fast.out - slow.out };
      };
    }
    if (type === "eom") {
      var divisor = Math.max(1, Number(p.divisor) || 10000);
      return function (state, bar) {
        var row = barHLC(bar);
        var mid = (row.h + row.l) / 2;
        var rawVolume = bar.v == null ? bar.volume : bar.v;
        var volume = rawVolume == null ? NaN : Number(rawVolume);
        var value = state && volume > 0 ? divisor * (mid - state.mid) * (row.h - row.l) / volume : NaN;
        var average = smaApply(length, state && state.average, value);
        return { mid: mid, average: average, out: average.out };
      };
    }
    return function (state, bar) {
      var rows = state ? state.rows.slice(Math.max(0, state.rows.length - length)) : [];
      rows.push(barHLC(bar));
      var out = null;
      if (rows.length === length + 1) {
        var high = 0;
        var low = 0;
        for (var i = 1; i < rows.length; i++) {
          if (rows[i].h >= rows[high].h) high = i;
          if (rows[i].l <= rows[low].l) low = i;
        }
        out = 100 * (high - low) / length;
      }
      return { rows: rows, out: out };
    };
  }

  function replayStudyStep(type, p) {
    var defaults = {"adratio":9,"cmo":9,"chop":14,"efi":13,"lsma":25,"mcginley":14,"trix":18,"ulcer":14,"trendstrength":14};
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || defaults[type]));
    var source = p.source || "close";
    if (type === "efi") {
      return function (state, bar) {
        var close = sourcePrice(bar, "close");
        var volume = bar.v == null ? bar.volume : bar.v;
        var average = emaApply(length, state && state.average, state && volume != null ? (close - state.close) * volume : null);
        return { close: close, average: average, out: average.out };
      };
    }
    if (type === "trix") {
      return function (state, bar) {
        var first = emaApply(length, state && state.first, sourcePrice(bar, source));
        var second = emaApply(length, state && state.second, first.out);
        var third = emaApply(length, state && state.third, second.out);
        var previous = state && state.third.out;
        return { first: first, second: second, third: third, out: previous && third.out != null ? 100 * (third.out - previous) / previous : null };
      };
    }
    if (type === "mcginley") {
      return function (state, bar) {
        var price = sourcePrice(bar, source);
        var previous = state && state.out;
        var ratio = previous ? price / previous : 0;
        return { out: ratio ? previous + (price - previous) / (length * Math.pow(ratio, 4)) : price };
      };
    }
    return function (state, bar) {
      var hlc = barHLC(bar);
      var price = Number(sourcePrice(bar, source));
      var previous = state && state.price;
      var change = state ? price - previous : null;
      var range = state ? Math.max(hlc.h - hlc.l, Math.abs(hlc.h - previous), Math.abs(hlc.l - previous)) : hlc.h - hlc.l;
      var history = state ? state.history.slice(Math.max(0, state.history.length - length + 1)) : [];
      history.push({ price: price, change: change, high: hlc.h, low: hlc.l, range: range });
      var out = null;
      var drawdowns = null;
      if (type === "ulcer") {
        var peak = Math.max.apply(null, history.map(function (point) { return point.price; }));
        var drawdown = history.length === length && peak !== 0 ? 100 * (price - peak) / peak : null;
        drawdowns = smaApply(length, state && state.drawdowns, drawdown == null ? NaN : drawdown * drawdown);
        if (drawdowns.out != null) out = Math.sqrt(drawdowns.out);
      } else if (history.length === length) {
        if (type === "adratio" || type === "cmo") {
          var up = 0;
          var down = 0;
          history.forEach(function (point) {
            if (point.change > 0) up += type === "adratio" ? 1 : point.change;
            if (point.change < 0) down += type === "adratio" ? 1 : -point.change;
          });
          if (history[0].change != null) {
            if (type === "adratio") out = down ? up / down : null;
            else if (up + down) out = 100 * (up - down) / (up + down);
          }
        } else if (type === "chop") {
          var high = Math.max.apply(null, history.map(function (point) { return point.high; }));
          var low = Math.min.apply(null, history.map(function (point) { return point.low; }));
          var ranges = history.reduce(function (sum, point) { return sum + point.range; }, 0);
          if (high > low && length > 1) out = 100 * Math.log(ranges / (high - low)) / Math.log(length);
        } else {
          var center = (length - 1) / 2;
          var mean = history.reduce(function (sum, point) { return sum + point.price; }, 0) / length;
          var covariance = 0;
          var priceVariance = 0;
          var timeVariance = 0;
          history.forEach(function (point, i) {
            var dt = i - center;
            var dp = point.price - mean;
            covariance += dt * dp;
            priceVariance += dp * dp;
            timeVariance += dt * dt;
          });
          if (type === "lsma") out = timeVariance ? mean + center * covariance / timeVariance : mean;
          else if (timeVariance && priceVariance) out = covariance / Math.sqrt(timeVariance * priceVariance);
        }
      }
      return { price: price, history: history, drawdowns: drawdowns, out: Number.isFinite(out) ? out : null };
    };
  }

  function oscillatorStudyStep(type, p) {
    var defaults = {stoch: 14, stochrsi: 14, aroon: 14, ppo: 12, pvo: 12, envelope: 20, bullbear: 13};
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, defaults[type]);
    if (type === "ppo" || type === "pvo") {
      var slowLength = period(p.slow, 26);
      var signalLength = period(p.signal, 9);
      return function (state, bar) {
        var rawVolume = bar.v == null ? bar.volume : bar.v;
        var value = type === "ppo" ? sourcePrice(bar, p.source || "close") : rawVolume;
        var fast = emaApply(length, state && state.fast, value);
        var slow = emaApply(slowLength, state && state.slow, value);
        var main = fast.out != null && slow.out ? 100 * (fast.out - slow.out) / slow.out : null;
        var signal = emaApply(signalLength, state && state.signal, main);
        return { fast: fast, slow: slow, signal: signal, out: [main, signal.out, main == null || signal.out == null ? null : main - signal.out] };
      };
    }
    if (type === "envelope" || type === "bullbear") {
      var fraction = (p.mult == null ? 10 : p.mult) / 100;
      return function (state, bar) {
        var row = barHLC(bar);
        var average = type === "bullbear"
          ? emaApply(length, state && state.average, row.c)
          : smaApply(length, state && state.average, sourcePrice(bar, p.source || "close"));
        var value = average.out;
        var out = value == null ? null : type === "bullbear"
          ? row.h + row.l - 2 * value
          : [value * (1 + fraction), value, value * (1 - fraction)];
        return { average: average, out: out };
      };
    }
    var windowSize = length + (type === "aroon" ? 1 : 0);
    var rsiLength = period(p.slow, 14);
    var kLength = period(p.fast, 3);
    var dLength = period(p.signal, 3);
    return function (state, bar) {
      var rows = state ? state.rows.slice(Math.max(0, state.rows.length - windowSize + 1)) : [];
      var row = barHLC(bar);
      var rsi = null;
      if (type === "stochrsi") {
        rsi = rsiApply(rsiLength, state && state.rsi, sourcePrice(bar, p.source || "close"));
        if (rsi.out != null) rows.push({ h: rsi.out, l: rsi.out, c: rsi.out });
      } else rows.push(row);
      if (rows.length < windowSize) return { rows: rows, rsi: rsi, out: null };
      var high = 0;
      var low = 0;
      for (var i = 1; i < rows.length; i++) {
        if (rows[i].h >= rows[high].h) high = i;
        if (rows[i].l <= rows[low].l) low = i;
      }
      if (type === "aroon") return { rows: rows, out: [100 * high / length, 100 * low / length] };
      var spread = rows[high].h - rows[low].l;
      var rawK = spread > 0 ? 100 * (rows[rows.length - 1].c - rows[low].l) / spread : NaN;
      var k = smaApply(kLength, state && state.k, rawK);
      var d = smaApply(dLength, state && state.d, k.out == null ? NaN : k.out);
      return { rows: rows, rsi: rsi, k: k, d: d, out: [k.out, d.out] };
    };
  }

  function compositeStudyStep(type, p) {
    var defaults = { temaerg: 5, smiemaosc: 5, tsi: 13, hma: 9, vortex: 14, ultosc: 7 };
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, defaults[type]);
    if (type === "hma") {
      var half = extraStudyStep("wma", { length: Math.max(1, Math.floor(length / 2)), source: p.source });
      var whole = extraStudyStep("wma", { length: length, source: p.source });
      var finalStep = extraStudyStep("wma", { length: Math.round(Math.sqrt(length)) });
      return function (state, bar) {
        var first = half(state && state.first, bar);
        var second = whole(state && state.second, bar);
        var last = state && state.last;
        if (second.out != null) last = finalStep(last, { c: 2 * first.out - second.out });
        return { first: first, second: second, last: last, out: last ? last.out : null };
      };
    }
    if (type === "vortex" || type === "ultosc") {
      var middle = period(p.fast, 14);
      var longest = period(p.slow, 28);
      var windowSize = type === "vortex" ? length : Math.max(length, middle, longest);
      return function (state, bar) {
        var row = barHLC(bar);
        var prev = state && state.bar;
        var history = state ? state.history.slice(Math.max(0, state.history.length - windowSize + 1)) : [];
        if (prev) {
          var low = Math.min(row.l, prev.c);
          history.push({
            tr: Math.max(row.h, prev.c) - low,
            pressure: row.c - low,
            up: Math.abs(row.h - prev.l),
            down: Math.abs(row.l - prev.h)
          });
        }
        function ratio(count, key) {
          var sum = 0;
          var range = 0;
          for (var i = history.length - count; i < history.length; i++) {
            sum += history[i][key];
            range += history[i].tr;
          }
          return range ? sum / range : null;
        }
        var out = null;
        if (history.length === windowSize) {
          if (type === "vortex") out = [ratio(length, "up"), ratio(length, "down")];
          else {
            var fast = ratio(length, "pressure");
            var medium = ratio(middle, "pressure");
            var slow = ratio(longest, "pressure");
            if (fast != null && medium != null && slow != null) out = 100 * (4 * fast + 2 * medium + slow) / 7;
          }
        }
        return { bar: row, history: history, out: out };
      };
    }
    var slowLength = period(p.slow, type === "tsi" ? 25 : 20);
    var signalLength = period(p.signal, type === "tsi" ? 13 : 5);
    return function (state, bar) {
      var price = sourcePrice(bar, p.source || "close");
      var momentum = state ? price - state.price : null;
      var first = emaApply(slowLength, state && state.first, momentum);
      var absFirst = emaApply(slowLength, state && state.absFirst, momentum == null ? null : Math.abs(momentum));
      var second = emaApply(length, state && state.second, first.out);
      var absSecond = emaApply(length, state && state.absSecond, absFirst.out);
      var main = second.out != null && absSecond.out ? (type === "tsi" ? 100 : 1) * second.out / absSecond.out : null;
      var signal = emaApply(signalLength, state && state.signal, main);
      var out = type === "smiemaosc" ? (main == null || signal.out == null ? null : main - signal.out) : [main, signal.out];
      return { price: price, first: first, absFirst: absFirst, second: second, absSecond: absSecond, signal: signal, out: out };
    };
  }

  function adaptiveStudyStep(type, p) {
    var defaults = { alma: 9, coppock: 10, mass: 10, rvi: 10, smi: 10, kama: 10 };
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, defaults[type]);
    if (type === "mass") {
      var emaLength = period(p.slow, 9);
      return function (state, bar) {
        var row = barHLC(bar);
        var first = emaApply(emaLength, state && state.first, row.h - row.l);
        var second = emaApply(emaLength, state && state.second, first.out);
        var sum = smaApply(length, state && state.sum, second.out ? first.out / second.out : NaN);
        return { first: first, second: second, sum: sum, out: sum.out == null ? null : sum.out * length };
      };
    }
    if (type === "rvi") {
      function symmetric(values) {
        return (values[0] + 2 * values[1] + 2 * values[2] + values[3]) / 6;
      }
      return function (state, bar) {
        var row = barHLC(bar);
        var closes = state ? state.closes.slice(-3) : [];
        var ranges = state ? state.ranges.slice(-3) : [];
        var history = state ? state.history.slice(-3) : [];
        closes.push(row.c - sourcePrice(bar, "open"));
        ranges.push(row.h - row.l);
        var num = smaApply(length, state && state.num, closes.length === 4 ? symmetric(closes) : NaN);
        var den = smaApply(length, state && state.den, ranges.length === 4 ? symmetric(ranges) : NaN);
        var main = num.out != null && den.out ? num.out / den.out : null;
        if (main != null) history.push(main);
        else history = [];
        return { closes: closes, ranges: ranges, history: history, num: num, den: den, out: [main, history.length === 4 ? symmetric(history) : null] };
      };
    }
    var fast = period(p.fast, type === "coppock" ? 11 : type === "kama" ? 2 : 3);
    var slow = period(p.slow, type === "coppock" ? 14 : 30);
    var signalLength = period(p.signal, 3);
    var size = type === "coppock" ? Math.max(fast, slow) + 1 : type === "kama" ? length + 1 : length;
    var wma = type === "coppock" ? extraStudyStep("wma", { length: length }) : null;
    var weights = [];
    var totalWeight = 0;
    if (type === "alma") {
      var center = (p.center == null ? 0.85 : Math.max(0, Math.min(1, p.center))) * (length - 1);
      var spread = length / (p.sigma > 0 ? p.sigma : 6);
      for (var i = 0; i < length; i++) {
        var weight = Math.exp(-Math.pow(i - center, 2) / (2 * spread * spread));
        weights.push(weight);
        totalWeight += weight;
      }
    }
    return function (state, bar) {
      var history = state ? state.history.slice(Math.max(0, state.history.length - size + 1)) : [];
      var price = Number(sourcePrice(bar, p.source || "close"));
      var row = barHLC(bar);
      history.push({ price: price, high: row.h, low: row.l });
      if (history.length < size) return { history: history, out: null };
      if (type === "alma") {
        var weighted = history.reduce(function (sum, item, i) { return sum + item.price * weights[i]; }, 0);
        return { history: history, out: weighted / totalWeight };
      }
      if (type === "coppock") {
        var oldFast = history[history.length - 1 - fast].price;
        var oldSlow = history[history.length - 1 - slow].price;
        var value = oldFast && oldSlow ? 100 * ((price / oldFast - 1) + (price / oldSlow - 1)) : NaN;
        var avg = wma(state && state.avg, { c: value });
        return { history: history, avg: avg, out: avg.out };
      }
      if (type === "kama") {
        var volatility = 0;
        for (var j = 1; j < history.length; j++) volatility += Math.abs(history[j].price - history[j - 1].price);
        var efficient = volatility ? Math.abs(price - history[0].price) / volatility : 0;
        var slowAlpha = 2 / (slow + 1);
        var alpha = Math.pow(slowAlpha + efficient * (2 / (fast + 1) - slowAlpha), 2);
        var previous = state && state.out;
        return { history: history, out: previous == null ? price : previous + alpha * (price - previous) };
      }
      var high = Math.max.apply(null, history.map(function (item) { return item.high; }));
      var low = Math.min.apply(null, history.map(function (item) { return item.low; }));
      var first = emaApply(fast, state && state.first, row.c - (high + low) / 2);
      var rangeFirst = emaApply(fast, state && state.rangeFirst, high - low);
      var second = emaApply(fast, state && state.second, first.out);
      var rangeSecond = emaApply(fast, state && state.rangeSecond, rangeFirst.out);
      var smi = second.out != null && rangeSecond.out ? 200 * second.out / rangeSecond.out : null;
      var signal = emaApply(signalLength, state && state.signal, smi);
      return { history: history, first: first, rangeFirst: rangeFirst, second: second, rangeSecond: rangeSecond, signal: signal, out: [smi, signal.out] };
    };
  }

  function comparisonStudyStep(type, p) {
    var defaults = { bbtrend: 20, rci: 9, rciribbon: 9, pmo: 35, volstop: 20 };
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, defaults[type]);
    var source = p.source || "close";
    if (type === "bbtrend") {
      var longLength = period(p.slow, 50);
      var stddev = p.mult == null ? 2 : p.mult;
      return function (state, bar) {
        var price = sourcePrice(bar, source);
        var shortBand = bbApply(length, stddev, state && state.shortBand, price);
        var longBand = bbApply(longLength, stddev, state && state.longBand, price);
        var a = shortBand.out;
        var b = longBand.out;
        var out = a && b && a.mid ? 100 * (Math.abs(a.lower - b.lower) - Math.abs(a.upper - b.upper)) / a.mid : null;
        return { shortBand: shortBand, longBand: longBand, out: out };
      };
    }
    if (type === "volstop") {
      var atrStep = extraStudyStep("atr", { length: length });
      var factor = p.mult == null ? 2 : p.mult;
      return function (state, bar) {
        var atr = atrStep(state && state.atr, bar);
        var price = sourcePrice(bar, source);
        if (atr.out == null) return { atr: atr, out: null };
        var started = state && state.out != null;
        var high = started ? Math.max(state.high, price) : price;
        var low = started ? Math.min(state.low, price) : price;
        var up = !started || state.up;
        var distance = factor * atr.out;
        var stop = up ? high - distance : low + distance;
        if (started) stop = up ? Math.max(state.out, stop) : Math.min(state.out, stop);
        var nextUp = price >= stop;
        if (up !== nextUp) {
          high = low = price;
          stop = nextUp ? price - distance : price + distance;
        }
        return { atr: atr, high: high, low: low, up: nextUp, out: stop };
      };
    }
    if (type === "pmo") {
      var slowLength = period(p.slow, 20);
      var signalLength = period(p.signal, 10);
      function smooth(prev, value, n) {
        return value == null ? prev : prev == null ? value : prev + (2 / n) * (value - prev);
      }
      return function (state, bar) {
        var price = sourcePrice(bar, source);
        var change = state && state.price ? 100 * (price / state.price - 1) : null;
        var first = smooth(state && state.first, change, length);
        var second = smooth(state && state.second, first == null ? null : 10 * first, slowLength);
        var signal = emaApply(signalLength, state && state.signal, second);
        return { price: price, first: first, second: second, signal: signal, out: [second, signal.out] };
      };
    }
    var lengths = type === "rci" ? [length] : [length, period(p.fast, 26), period(p.slow, 52)];
    var size = Math.max.apply(null, lengths);
    function rankedCorrelation(history, count) {
      if (history.length < count || count <= 1) return null;
      var prices = history.slice(history.length - count).map(function (price, i) { return { price: price, index: i }; });
      prices.sort(function (a, b) { return a.price - b.price; });
      var ranks = [];
      for (var i = 0; i < count;) {
        var end = i + 1;
        while (end < count && prices[end].price === prices[i].price) end++;
        var average = (i + end - 1) / 2;
        while (i < end) ranks[prices[i++].index] = average;
      }
      var center = (count - 1) / 2;
      var covariance = 0;
      var timeVariance = 0;
      var rankVariance = 0;
      ranks.forEach(function (rank, i) {
        var x = i - center;
        var y = rank - center;
        covariance += x * y;
        timeVariance += x * x;
        rankVariance += y * y;
      });
      return rankVariance ? 100 * covariance / Math.sqrt(timeVariance * rankVariance) : null;
    }
    return function (state, bar) {
      var history = state ? state.history.slice(Math.max(0, state.history.length - size + 1)) : [];
      history.push(sourcePrice(bar, source));
      var values = lengths.map(function (n) { return rankedCorrelation(history, n); });
      return { history: history, out: type === "rci" ? values[0] : values };
    };
  }

  function stopAndMomentumStep(type, p) {
    var defaults = { crsi: 3, fisher: 9, psar: 1, ckstop: 10 };
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, defaults[type]);
    if (type === "psar") {
      var initial = p.start > 0 ? p.start : 0.02;
      var increment = p.increment > 0 ? p.increment : 0.02;
      var maximum = p.maximum > 0 ? p.maximum : 0.2;
      return function (state, bar) {
        var row = barHLC(bar);
        if (!state) return { row: row, out: null };
        var prev = state.row;
        var started = state.out != null;
        var up = started ? state.up : row.c > prev.c;
        var extreme = started ? state.extreme : up ? row.h : row.l;
        var acceleration = started ? state.acceleration : initial;
        var sar = started ? state.out : up ? prev.l : prev.h;
        sar += acceleration * (extreme - sar);
        if ((up && sar > row.l) || (!up && sar < row.h)) {
          sar = up ? Math.max(row.h, extreme) : Math.min(row.l, extreme);
          up = !up;
          extreme = up ? row.h : row.l;
          acceleration = initial;
        } else if (started && ((up && row.h > extreme) || (!up && row.l < extreme))) {
          extreme = up ? row.h : row.l;
          acceleration = Math.min(maximum, acceleration + increment);
        }
        sar = up ? Math.min(sar, prev.l) : Math.max(sar, prev.h);
        if (state.prior) sar = up ? Math.min(sar, state.prior.l) : Math.max(sar, state.prior.h);
        return { row: row, prior: prev, extreme: extreme, acceleration: acceleration, up: up, out: sar };
      };
    }
    if (type === "crsi") {
      var streakLength = period(p.fast, 2);
      var rankLength = period(p.slow, 100);
      return function (state, bar) {
        var price = sourcePrice(bar, p.source || "close");
        var direction = state ? Math.sign(price - state.price) : 0;
        var streak = state && Math.sign(state.streak) === direction ? state.streak + direction : direction;
        var change = state && state.price !== 0 ? 100 * (price / state.price - 1) : null;
        var history = state ? state.history.slice(-rankLength) : [];
        var main = rsiApply(length, state && state.main, price);
        var streakRsi = rsiApply(streakLength, state && state.streakRsi, streak);
        var out = null;
        if (change != null && history.length === rankLength && main.out != null && streakRsi.out != null) {
          var rank = history.filter(function (value) { return value < change; }).length;
          out = (main.out + streakRsi.out + 100 * rank / rankLength) / 3;
        }
        if (change != null) history.push(change);
        return { price: price, streak: streak, main: main, streakRsi: streakRsi, history: history, out: out };
      };
    }
    if (type === "fisher") {
      return function (state, bar) {
        var price = sourcePrice(bar, p.source || "hl2");
        var history = state ? state.history.slice(Math.max(0, state.history.length - length + 1)) : [];
        history.push(price);
        if (history.length < length) return { history: history, out: null };
        var high = Math.max.apply(null, history);
        var low = Math.min.apply(null, history);
        var previousValue = state && state.value || 0;
        var previousFisher = state && state.fisher;
        var scaled = high === low ? 0 : 0.66 * ((price - low) / (high - low) - 0.5);
        var value = Math.max(-0.999, Math.min(0.999, scaled + 0.67 * previousValue));
        var fisher = 0.5 * Math.log((1 + value) / (1 - value)) + 0.5 * (previousFisher || 0);
        return { history: history, value: value, fisher: fisher, out: [fisher, previousFisher == null ? null : previousFisher] };
      };
    }
    var stopLength = period(p.slow, 9);
    var factor = p.mult == null ? 1 : p.mult;
    var atrStep = extraStudyStep("atr", { length: length });
    return function (state, bar) {
      var atr = atrStep(state && state.atr, bar);
      var history = state ? state.history.slice(Math.max(0, state.history.length - length + 1)) : [];
      var stops = state ? state.stops.slice(Math.max(0, state.stops.length - stopLength + 1)) : [];
      history.push(barHLC(bar));
      if (atr.out == null) return { atr: atr, history: history, stops: stops, out: null };
      var high = Math.max.apply(null, history.map(function (row) { return row.h; }));
      var low = Math.min.apply(null, history.map(function (row) { return row.l; }));
      stops.push({ upper: high - factor * atr.out, lower: low + factor * atr.out });
      var out = stops.length === stopLength ? [
        Math.max.apply(null, stops.map(function (row) { return row.upper; })),
        Math.min.apply(null, stops.map(function (row) { return row.lower; }))
      ] : null;
      return { atr: atr, history: history, stops: stops, out: out };
    };
  }

  function rateCompositeStep(type, p) {
    if (type !== "kst" && type !== "specialk" && type !== "dpo") return null;
    var source = p.source || "close";
    if (type === "dpo") {
      var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || 21));
      var lag = Math.floor(length / 2) + 1;
      return function (state, bar) {
        var price = sourcePrice(bar, source);
        var average = smaApply(length, state && state.average, price);
        var averages = state ? state.averages.slice(-lag) : [];
        averages.push(average.out);
        var past = averages.length > lag ? averages[0] : null;
        return { average: average, averages: averages, out: past == null ? null : price - past };
      };
    }
    var rocLengths = type === "kst" ? [10, 15, 20, 30] : [10, 15, 20, 30, 40, 65, 75, 100, 195, 265, 390, 530];
    var averages = type === "kst" ? [10, 10, 10, 15] : [10, 10, 10, 15, 50, 65, 75, 100, 130, 130, 130, 195];
    var signalLength = Math.max(1, Math.min(400, Math.round(Number(p.signal)) || 9));
    var longest = rocLengths[rocLengths.length - 1];
    return function (state, bar) {
      var price = sourcePrice(bar, source);
      var prices = state ? state.prices.slice(-longest) : [];
      prices.push(price);
      var total = 0;
      var valid = true;
      var parts = rocLengths.map(function (lag, i) {
        var old = prices[prices.length - lag - 1];
        var roc = old ? 100 * (price / old - 1) : NaN;
        var part = smaApply(averages[i], state && state.parts[i], roc);
        if (part.out == null) valid = false;
        else total += (i % 4 + 1) * part.out;
        return part;
      });
      if (type === "specialk") return { prices: prices, parts: parts, out: valid ? total : null };
      var signal = smaApply(signalLength, state && state.signal, valid ? total : NaN);
      return { prices: prices, parts: parts, signal: signal, out: [valid ? total : null, signal.out] };
    };
  }

  function movingAverageStudyStep(type, p) {
    if (type !== "maribbon" && type !== "macross" && type !== "alligator") return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, type === "maribbon" ? 20 : type === "macross" ? 9 : 13);
    var source = p.source || (type === "alligator" ? "hl2" : "close");
    var periods = type === "maribbon"
      ? [length, period(p.second, 50), period(p.third, 100), period(p.slow, 200)]
      : type === "macross" ? [length, period(p.slow, 26)] : [length, period(p.slow, 8), period(p.fast, 5)];
    var methods = [p.ma1, p.ma2, p.ma3, p.ma4];
    var runners = periods.map(function (n, i) {
      if (type === "alligator" || methods[i] === 2) return function (state, bar, price) { return rmaApply(n, state, price); };
      if (methods[i] === 1) return function (state, bar, price) { return emaApply(n, state, price); };
      if (methods[i] === 3 || methods[i] === 4) return extraStudyStep(methods[i] === 3 ? "wma" : "vwma", { length: n, source: source });
      return function (state, bar, price) { return smaApply(n, state, price); };
    });
    return function (state, bar) {
      var price = sourcePrice(bar, source);
      var parts = runners.map(function (step, i) { return step(state && state.parts[i], bar, price); });
      var out = parts.map(function (part) { return part.out; });
      if (type === "macross") {
        var gap = out[0] == null || out[1] == null ? null : out[0] - out[1];
        var prior = state && state.gap;
        var cross = gap != null && prior != null && ((gap > 0 && prior <= 0) || (gap < 0 && prior >= 0));
        out.push(cross ? out[0] : null);
        return { parts: parts, gap: gap, out: out };
      }
      return { parts: parts, out: out };
    };
  }

  function structureStudyStep(type, p) {
    if (type !== "ichimoku" && type !== "pivothl") return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, type === "ichimoku" ? 9 : 10);
    var slow = period(p.slow, type === "ichimoku" ? 26 : 10);
    var third = period(p.third, 52);
    var size = type === "ichimoku" ? Math.max(length, slow, third) : length + slow + 1;
    function midpoint(rows, count) {
      if (rows.length < count) return null;
      var high = -Infinity;
      var low = Infinity;
      for (var i = rows.length - count; i < rows.length; i++) {
        high = Math.max(high, rows[i].h);
        low = Math.min(low, rows[i].l);
      }
      return (high + low) / 2;
    }
    return function (state, bar) {
      var rows = state ? state.rows.slice(Math.max(0, state.rows.length - size + 1)) : [];
      var row = barHLC(bar);
      rows.push(row);
      if (type === "ichimoku") {
        var conversion = midpoint(rows, length);
        var base = midpoint(rows, slow);
        var lead = conversion == null || base == null ? null : (conversion + base) / 2;
        return { rows: rows, out: [conversion, base, lead, midpoint(rows, third), row.c] };
      }
      if (rows.length < size) return { rows: rows, out: null };
      var center = rows[length];
      var high = true;
      var low = true;
      for (var i = 0; i < rows.length; i++) {
        if (i === length) continue;
        if (rows[i].h >= center.h) high = false;
        if (rows[i].l <= center.l) low = false;
      }
      return { rows: rows, out: [high ? center.h : null, low ? center.l : null] };
    };
  }

  function exitAndVolumeStep(type, p) {
    var defaults = { chandelier: 22, klinger: 34, relvolidx: 10 };
    if (!Object.prototype.hasOwnProperty.call(defaults, type)) return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, defaults[type]);
    if (type === "chandelier") {
      var atrStep = extraStudyStep("atr", { length: length });
      var factor = p.mult == null ? 3 : p.mult;
      return function (state, bar) {
        var atr = atrStep(state && state.atr, bar);
        var rows = state ? state.rows.slice(Math.max(0, state.rows.length - length + 1)) : [];
        var row = barHLC(bar);
        rows.push(row);
        if (atr.out == null) return { atr: atr, rows: rows, out: null };
        var high = Math.max.apply(null, rows.map(function (item) { return item.h; }));
        var low = Math.min.apply(null, rows.map(function (item) { return item.l; }));
        return { atr: atr, rows: rows, out: [high - factor * atr.out, low + factor * atr.out] };
      };
    }
    if (type === "klinger") {
      var slowLength = period(p.slow, 55);
      var signalLength = period(p.signal, 13);
      return function (state, bar) {
        var row = barHLC(bar);
        var typical = row.h + row.l + row.c;
        var range = row.h - row.l;
        var trend = state && typical > state.typical ? 1 : -1;
        var cumulative = state ? (trend === state.trend ? state.cumulative : state.range) + range : range;
        var rawVolume = bar.v == null ? bar.volume : bar.v;
        var force = state && cumulative > 0 && rawVolume != null
          ? Number(rawVolume) * Math.abs(2 * (range / cumulative - 1)) * trend * 100 : null;
        var fast = emaApply(length, state && state.fast, force);
        var slow = emaApply(slowLength, state && state.slow, force);
        var main = fast.out == null || slow.out == null ? null : fast.out - slow.out;
        var signal = emaApply(signalLength, state && state.signal, main);
        return { typical: typical, range: range, trend: trend, cumulative: cumulative, fast: fast, slow: slow, signal: signal, out: [main, signal.out] };
      };
    }
    var smoothing = period(p.smooth, 14);
    return function (state, bar) {
      var price = sourcePrice(bar, p.source || "close");
      var bands = bbApply(length, 1, state && state.bands, price);
      var deviation = bands.out ? bands.out.upper - bands.out.mid : null;
      var up = emaApply(smoothing, state && state.up, deviation == null ? null : price > (state && state.price) ? deviation : 0);
      var down = emaApply(smoothing, state && state.down, deviation == null ? null : price <= (state && state.price) ? deviation : 0);
      var total = up.out + down.out;
      return { price: price, bands: bands, up: up, down: down, out: total ? 100 * up.out / total : null };
    };
  }

  function replayPeriodKey(timestamp, anchor) {
    var key = sessionKey(timestamp, "globex");
    if (anchor !== 1 && anchor !== 2) return key;
    var date = new Date(Number(key) + 86400000);
    return anchor === 1
      ? Math.floor((date.getTime() + 3 * 86400000) / (7 * 86400000))
      : date.getUTCFullYear() * 12 + date.getUTCMonth();
  }

  function sessionStudyStep(type, p) {
    if (type !== "adr" && type !== "pivstandard") return null;
    var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || 14));
    return function (state, bar) {
      var key = replayPeriodKey(bar.t, p.anchor);
      var row = barHLC(bar);
      var prior = state && state.prior;
      var history = state && state.history || [];
      if (state && key !== state.key) {
        prior = state.period;
        if (type === "adr") history = history.slice(Math.max(0, history.length - length + 1)).concat(prior.h - prior.l);
      } else if (state) {
        row.h = Math.max(row.h, state.period.h);
        row.l = Math.min(row.l, state.period.l);
      }
      var out = null;
      if (type === "adr" && history.length === length) {
        out = history.reduce(function (sum, range) { return sum + range; }, 0) / length;
      } else if (type === "pivstandard" && prior) {
        var h = prior.h;
        var l = prior.l;
        var pivot = (h + l + prior.c) / 3;
        out = [
          pivot,
          2 * pivot - l, 2 * pivot - h,
          pivot + h - l, pivot - h + l,
          2 * pivot + h - 2 * l, 2 * pivot - 2 * h + l,
          3 * pivot + h - 3 * l, 3 * pivot - 3 * h + l,
          4 * pivot + h - 4 * l, 4 * pivot - 4 * h + l
        ];
      }
      return { key: key, period: row, prior: prior, history: history, out: out };
    };
  }

  function medianAndTimeStep(type, p) {
    if (type !== "median" && type !== "twap" && type !== "fractals") return null;
    var source = p.source || (type === "twap" ? "ohlc4" : "hl2");
    if (type === "twap") {
      return function (state, bar) {
        var key = replayPeriodKey(bar.t, p.anchor);
        var price = sourcePrice(bar, source);
        var count = state && state.key === key ? state.count + 1 : 1;
        var sum = state && state.key === key ? state.sum + price : price;
        return { key: key, count: count, sum: sum, out: sum / count };
      };
    }
    if (type === "median") {
      var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || 3));
      var rangeStep = extraStudyStep("atr", { length: p.atr || 14 });
      var factor = p.mult == null ? 2 : p.mult;
      return function (state, bar) {
        var values = state ? state.values.slice(Math.max(0, state.values.length - length + 1)) : [];
        values.push(sourcePrice(bar, source));
        var atr = rangeStep(state && state.atr, bar);
        if (values.length < length) return { values: values, atr: atr, out: null };
        var sorted = values.slice().sort(function (a, b) { return a - b; });
        var middle = Math.floor(length / 2);
        var median = length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
        var ema = emaApply(length, state && state.ema, median);
        var distance = atr.out == null ? null : factor * atr.out;
        return { values: values, atr: atr, ema: ema, out: [median, ema.out, distance == null ? null : median + distance, distance == null ? null : median - distance] };
      };
    }
    var radius = Math.max(2, Math.min(100, Math.round(Number(p.length)) || 2));
    var keep = 2 * radius + 5;
    return function (state, bar) {
      var rows = state ? state.rows.slice(Math.max(0, state.rows.length - keep + 1)) : [];
      rows.push(barHLC(bar));
      var centerIndex = rows.length - 1 - radius;
      if (centerIndex < radius) return { rows: rows, out: null };
      var center = rows[centerIndex];
      function confirmed(key, direction) {
        var pivot = center[key] * direction;
        for (var i = 1; i <= radius; i++) {
          if (rows[centerIndex + i][key] * direction >= pivot) return false;
        }
        var equal = 0;
        while (equal < 4 && centerIndex - equal - 1 >= 0 && rows[centerIndex - equal - 1][key] === center[key]) equal++;
        if (centerIndex - equal < radius) return false;
        for (var j = 1; j <= radius; j++) {
          if (rows[centerIndex - equal - j][key] * direction >= pivot) return false;
        }
        return true;
      }
      return { rows: rows, out: [confirmed("h", 1) ? center.h : null, confirmed("l", -1) ? center.l : null] };
    };
  }

  function relativeVolumeStep(p) {
    var length = Math.max(1, Math.min(100, Math.round(Number(p.length)) || 10));
    var regular = p.volumeMode === 1;
    return function (state, bar) {
      var key = replayPeriodKey(bar.t, p.anchor);
      var samePeriod = state && state.key === key;
      var archive = state ? state.archive : [];
      if (state && !samePeriod) {
        var previous = [];
        for (var item = state.latest; item; item = item.previous) previous.push(item);
        previous.reverse();
        archive = archive.slice(Math.max(0, archive.length - length + 1)).concat([previous]);
      }
      var start = samePeriod ? state.start : bar.t;
      var offset = bar.t - start;
      var rawVolume = bar.v == null ? bar.volume : bar.v;
      var volume = rawVolume == null ? NaN : Number(rawVolume);
      var cumulative = (samePeriod ? state.cumulative : 0) + (isFinite(volume) ? volume : 0);
      var value = regular ? volume : cumulative;
      var sum = 0;
      var count = 0;
      archive.forEach(function (period) {
        var first = 0;
        var end = period.length;
        while (first < end) {
          var midpoint = Math.floor((first + end) / 2);
          if (period[midpoint].offset <= offset) first = midpoint + 1;
          else end = midpoint;
        }
        var candidate = period[first - 1];
        if (candidate && isFinite(candidate.value)) {
          sum += candidate.value;
          count++;
        }
      });
      return {
        key: key, start: start, cumulative: cumulative, archive: archive,
        latest: { offset: offset, value: value, previous: samePeriod ? state.latest : null },
        out: sum > 0 && isFinite(volume) ? value * count / sum : null
      };
    };
  }

  function statisticalStudyStep(type, p) {
    if (type !== "hv" && type !== "rsidiv") return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    var length = period(p.length, type === "hv" ? 10 : 14);
    if (type === "hv") {
      var annual = Math.sqrt(365 / (p.barDays > 1 ? 7 : 1));
      return function (state, bar) {
        var price = Number(sourcePrice(bar, p.source || "close"));
        var ret = state && state.price > 0 && price > 0 ? Math.log(price / state.price) : NaN;
        var bands = bbApply(length, 1, state && state.bands, ret);
        return { price: price, bands: bands, out: bands.out ? 100 * annual * (bands.out.upper - bands.out.mid) : null };
      };
    }
    var left = period(p.leftBars, 5);
    var right = period(p.rightBars, 5);
    var min = period(p.minimum, 5);
    var max = period(p.maximum, 60);
    var size = left + right + 1;
    return function (state, bar) {
      var rsi = rsiApply(length, state && state.rsi, sourcePrice(bar, p.source || "close"));
      var index = state ? state.index + 1 : 0;
      var rows = state ? state.rows.slice(Math.max(0, state.rows.length - size + 1)) : [];
      var row = barHLC(bar);
      rows.push({ rsi: rsi.out, h: row.h, l: row.l, index: index });
      var priorLow = state && state.priorLow;
      var priorHigh = state && state.priorHigh;
      var out = [rsi.out, null, null, null, null];
      if (rows.length === size && rows[left].rsi != null) {
        var center = rows[left];
        var isLow = true;
        var isHigh = true;
        for (var i = 0; i < rows.length; i++) {
          if (i === left) continue;
          var value = rows[i].rsi;
          if (value == null || value <= center.rsi) isLow = false;
          if (value == null || value >= center.rsi) isHigh = false;
        }
        if (isLow) {
          var lowGap = priorLow ? center.index - priorLow.index : 0;
          if (priorLow && lowGap >= min && lowGap <= max) {
            if (center.rsi > priorLow.rsi && center.l < priorLow.l) out[1] = center.rsi;
            if (p.showHidden && center.rsi < priorLow.rsi && center.l > priorLow.l) out[3] = center.rsi;
          }
          priorLow = center;
        }
        if (isHigh) {
          var highGap = priorHigh ? center.index - priorHigh.index : 0;
          if (priorHigh && highGap >= min && highGap <= max) {
            if (center.rsi < priorHigh.rsi && center.h > priorHigh.h) out[2] = center.rsi;
            if (p.showHidden && center.rsi > priorHigh.rsi && center.h < priorHigh.h) out[4] = center.rsi;
          }
          priorHigh = center;
        }
      }
      return { rsi: rsi, index: index, rows: rows, priorLow: priorLow, priorHigh: priorHigh, out: out };
    };
  }

  function patternStudyStep(type, p) {
    if (type === "woodies") {
      var first = extraStudyStep("cci", { length: p.length || 14, source: p.source || "hlc3" });
      var second = extraStudyStep("cci", { length: p.fast || 6, source: p.source || "hlc3" });
      return function (state, bar) {
        var main = first(state && state.main, bar);
        var turbo = second(state && state.turbo, bar);
        return { main: main, turbo: turbo, out: [main.out, turbo.out, main.out] };
      };
    }
    if (type !== "zigzag") return null;
    var radius = Math.max(1, Math.min(200, Math.floor((Number(p.length) || 10) / 2)));
    var threshold = Math.max(0.001, Number(p.mult) || 5) / 100;
    var capacity = 2 * radius + 1;
    return function (state, bar) {
      var recent = state ? state.recent.slice(Math.max(0, state.recent.length - capacity + 1)) : [];
      var row = barHLC(bar);
      recent.push({ time: bar.t, high: row.h, low: row.l });
      var last = state && state.last;
      var out = null;
      if (recent.length === capacity) {
        var center = recent[radius];
        function isPivot(key, direction) {
          for (var i = 0; i < capacity; i++) {
            if (i === radius) continue;
            var difference = direction * (center[key] - recent[i][key]);
            if (difference < 0 || (difference === 0 && i < radius)) return false;
          }
          return true;
        }
        function accept(price, side) {
          var candidate = { time: center.time, price: price, side: side };
          if (last && last.side === side && (price - last.price) * side <= 0) return;
          if (last && last.side !== side) {
            var deviation = Math.abs(price - last.price) / Math.abs(last.price);
            if (!Number.isFinite(deviation) || deviation < threshold) return;
          }
          out = { point: candidate, replace: !!(last && last.side === side) };
          last = candidate;
        }
        var canHigh = isPivot("high", 1);
        var canLow = isPivot("low", -1);
        if (canHigh && canLow && last && last.side === 1) accept(center.low, -1);
        else if (canHigh) accept(center.high, 1);
        else if (canLow) accept(center.low, -1);
      }
      return { recent: recent, last: last, out: out };
    };
  }

  function technicalRatingRunner() {
    var lengths = [10, 20, 30, 50, 100, 200];
    var makers = lengths.map(function (length) { return ["sma", { length: length }]; })
      .concat(lengths.map(function (length) { return ["ema", { length: length }]; }))
      .concat([["hma", {}], ["vwma", {}], ["ichimoku", {}]]);
    var oscillators = [
      ["rsi", {}], ["stoch", {}], ["cci", {}], ["dmi", {}],
      ["ao", {}], ["mom", {}], ["macd", {}], ["stochrsi", {}], ["willr", {}],
      ["ema", { length: 13 }], ["ultosc", {}]
    ];
    function make(part) { return makeIndicator(part[0], part[1]); }
    var studies = makers.concat(oscillators).map(make);
    var current = null;
    var previous = null;
    var last = null;
    var offsets = makers.length;
    function vote(buy, sell) { return buy ? 1 : sell ? -1 : 0; }
    function calculate(bar, replace) {
      var close = sourcePrice(bar, "close");
      if (!replace) {
        previous = last;
        last = current;
      }
      current = { close: close, h: sourcePrice(bar, "high"), l: sourcePrice(bar, "low"), values: studies.map(function (study) {
        return replace ? study.replaceLast(bar) : study.push(bar);
      }) };
      var x = current.values;
      var y = last ? last.values : [];
      var before = previous ? previous.values : [];
      var moving = x.slice(0, offsets - 1).filter(Number.isFinite).map(function (value) { return Math.sign(close - value); });
      var ichi = x[offsets - 1];
      if (ichi && ichi.slice(0, 4).every(Number.isFinite)) {
        var conversion = ichi[0], base = ichi[1], spanA = ichi[2], spanB = ichi[3];
        moving.push(vote(spanA > spanB && base > spanA && conversion > base && close > conversion, spanA < spanB && base < spanA && conversion < base && close < conversion));
      }
      var oscillator = [];
      function old(i) { return y[offsets + i]; }
      function now(i) { return x[offsets + i]; }
      function finite(a, b) { return Number.isFinite(a) && Number.isFinite(b); }
      function kd(pair, low, high, buy, sell) {
        if (!pair || !finite(pair[0], pair[1])) return;
        oscillator.push(vote(buy && pair[0] < low && pair[1] < low && pair[0] > pair[1], sell && pair[0] > high && pair[1] > high && pair[0] < pair[1]));
      }
      if (finite(now(0), old(0))) oscillator.push(vote(now(0) < 30 && now(0) > old(0), now(0) > 70 && now(0) < old(0)));
      kd(now(1), 20, 80, true, true);
      if (finite(now(2), old(2))) oscillator.push(vote(now(2) < -100 && now(2) > old(2), now(2) > 100 && now(2) < old(2)));
      if (now(3) && old(3) && finite(now(3).adx, old(3).adx)) {
        var dmi = now(3);
        oscillator.push(vote(dmi.adx > 20 && dmi.plus > dmi.minus && dmi.adx > old(3).adx, dmi.adx > 20 && dmi.plus < dmi.minus && dmi.adx < old(3).adx));
      }
      if (finite(now(4), old(4))) {
        var older = before[offsets + 4];
        oscillator.push(vote(now(4) > 0 && (old(4) <= 0 || (now(4) > old(4) && old(4) < older)),
          now(4) < 0 && (old(4) >= 0 || (now(4) < old(4) && old(4) > older))));
      }
      if (finite(now(5), old(5))) oscillator.push(Math.sign(now(5) - old(5)));
      if (now(6) && finite(now(6).macd, now(6).signal)) oscillator.push(Math.sign(now(6).macd - now(6).signal));
      var trend = x[9];
      if (Number.isFinite(trend)) kd(now(7), 20, 80, close < trend, close > trend);
      if (finite(now(8), old(8))) oscillator.push(vote(now(8) < -80 && now(8) > old(8), now(8) > -20 && now(8) < old(8)));
      if (last && Number.isFinite(trend) && finite(now(9), old(9))) {
        var bear = current.l - now(9);
        var bull = current.h - now(9);
        oscillator.push(vote(close > trend && bear < 0 && bear > last.l - old(9), close < trend && bull > 0 && bull < last.h - old(9)));
      }
      if (Number.isFinite(now(10))) oscillator.push(vote(now(10) > 70, now(10) < 30));
      function mean(items) { return items.length ? items.reduce(function (a, b) { return a + b; }, 0) / items.length : null; }
      var ma = mean(moving);
      var osc = mean(oscillator);
      return [ma == null || osc == null ? null : (ma + osc) / 2, ma, osc];
    }
    return {
      push: function (bar) { return calculate(bar, false); },
      replaceLast: function (bar) { return calculate(bar, true); }
    };
  }

  function autoSwingRunner(type, p) {
    var zigzag = makeIndicator("zigzag", { length: p.length, mult: type === "pitchfork" ? 0.001 : p.mult });
    var last = null;
    var previous = null;
    function calculate(bar, replace) {
      if (!replace) previous = last;
      var pivots = previous || [];
      var change = replace ? zigzag.replaceLast(bar) : zigzag.push(bar);
      if (change) {
        pivots = pivots.slice(0, change.replace ? -1 : pivots.length);
        pivots.push(change.point);
        if (pivots.length > 3) pivots.shift();
      }
      last = pivots;
      return pivots.length >= (type === "autofib" ? 2 : 3) ? pivots : null;
    }
    return {
      push: function (bar) { return calculate(bar, false); },
      replaceLast: function (bar) { return calculate(bar, true); }
    };
  }

  function vwapAnchorKey(t, anchor, mode) {
    if (anchor < 7) {
      if (anchor === 1 || anchor === 2) return replayPeriodKey(t, anchor);
      return sessionKey(t, mode || "globex");
    }
    var date = new Date(Number(replayPeriodKey(t, 0)) + 86400000);
    var year = date.getUTCFullYear();
    if (anchor === 7) return year * 4 + Math.floor(date.getUTCMonth() / 3);
    return anchor === 8 ? year : Math.floor(year / (anchor === 9 ? 10 : 100));
  }

  function autoVwapStep(p) {
    var length = Math.max(1, Math.min(1000, Math.round(Number(p.length)) || 100));
    var source = p.source || "hlc3";
    var anchor = Number(p.anchor) || 0;
    var rolling = anchor >= 3 && anchor <= 5;
    if (!anchor) anchor = p.barDays >= 61 ? 9 : p.barDays >= 11 ? 8 : p.barDays >= 2 ? 7 : p.barDays >= 1 ? 2 : 6;
    function outputs(sum, squares, volume, start) {
      if (!(volume > 0)) return null;
      var average = sum / volume;
      var unit = p.bandMode === 1 ? average / 100 : Math.sqrt(Math.max(0, squares / volume - average * average));
      var out = [average];
      [p.mult == null ? 1 : p.mult, p.bandTwo == null ? 2 : p.bandTwo, p.bandThree == null ? 3 : p.bandThree].forEach(function (factor) {
        out.push(average + factor * unit, average - factor * unit);
      });
      out.anchor = start;
      return out;
    }
    return function (state, bar) {
      var price = Number(sourcePrice(bar, source));
      var volume = Number(bar.v == null ? bar.volume : bar.v);
      if (!(volume > 0) || !Number.isFinite(price)) volume = 0;
      var row = barHLC(bar);
      var point = { t: bar.t, price: price || 0, volume: volume, score: anchor === 3 ? row.h : anchor === 4 ? -row.l : volume };
      if (rolling) {
        var rows = state ? state.rows.slice(Math.max(0, state.rows.length - length + 1)) : [];
        rows.push(point);
        var start = 0;
        for (var i = 1; i < rows.length; i++) if (rows[i].score >= rows[start].score) start = i;
        var total = 0;
        var sum = 0;
        var squares = 0;
        for (var j = start; j < rows.length; j++) {
          var r = rows[j];
          total += r.volume;
          sum += r.price * r.volume;
          squares += r.price * r.price * r.volume;
        }
        return { rows: rows, out: outputs(sum, squares, total, rows[start].t) };
      }
      var period = vwapAnchorKey(bar.t, anchor, p.sessionMode);
      var same = state && state.period === period;
      var totalVolume = (same ? state.totalVolume : 0) + volume;
      var weighted = (same ? state.weighted : 0) + point.price * volume;
      var weightedSquares = (same ? state.weightedSquares : 0) + point.price * point.price * volume;
      var begin = same ? state.begin : bar.t;
      return { period: period, totalVolume: totalVolume, weighted: weighted, weightedSquares: weightedSquares, begin: begin, out: outputs(weighted, weightedSquares, totalVolume, begin) };
    };
  }

  function bookerStudyStep(type, p) {
    if (type === "bookreversal") {
      var osc = oscillatorStudyStep("stoch", { length: p.length || 14, fast: p.signal || 3 });
      var upper = p.upperLimit == null ? 80 : p.upperLimit;
      var lower = p.lowerLimit == null ? 20 : p.lowerLimit;
      return function (state, bar) {
        var row = barHLC(bar);
        var macd = macdApply(p.fast || 12, p.slow || 26, 9, state && state.macd, row.c);
        var stoch = osc(state && state.stoch, bar);
        var value = macd.out && macd.out.macd;
        var old = state && state.macd.out && state.macd.out.macd;
        var k = stoch.out && stoch.out[0];
        var valid = Number.isFinite(value) && Number.isFinite(old) && Number.isFinite(k);
        var out = [valid && old <= 0 && value > 0 && k < lower ? row.l : null,
          valid && old >= 0 && value < 0 && k > upper ? row.h : null];
        return { macd: macd, stoch: stoch, out: out };
      };
    }
    if (type !== "bookintraday" && type !== "bookghost") return null;
    var span = [3600000, 14400000, 28800000][p.bookPeriod] || 3600000;
    return function (state, bar) {
      var row = barHLC(bar);
      function pivot(group) { return (group.h + group.l + group.c) / 3; }
      function collect(old, key) {
        if (old && old.key === key) return {key: key, h: Math.max(old.h, row.h), l: Math.min(old.l, row.l), c: row.c};
        return {key: key, h: row.h, l: row.l, c: row.c};
      }
      if (type === "bookintraday") {
        var key = Math.floor(bar.t / span);
        var old = state && state.group;
        var group = collect(old, key);
        var previous = old && old.key !== key ? pivot(old) : state && state.previous;
        return { group: group, previous: previous, out: [previous] };
      }
      var keys = [Math.floor(bar.t / 14400000), Math.floor(bar.t / 28800000), replayPeriodKey(bar.t, 1), replayPeriodKey(bar.t, 2)];
      var groups = keys.map(function (key, i) { return collect(state && state.groups[i], key); });
      return { groups: groups, out: groups.map(pivot) };
    };
  }

  // Primary lunar phase times in UTC: U.S. Naval Observatory, with 2023 from AstroPixels.
  var LUNAR_PHASES = [[1546738080000,0],[1548047760000,1],[1549314240000,0],[1550591580000,1],[1551888240000,0],[1553132580000,1],[1554454200000,0],[1555672320000,1],[1557009900000,0],[1558213860000,1],[1559556120000,0],[1560760260000,1],[1562094960000,0],[1563313080000,1],[1564629120000,0],[1565872140000,1],[1567161420000,0],[1568435580000,1],[1569695160000,0],[1571000880000,1],[1572233880000,0],[1573565640000,1],[1574780760000,0],[1576127520000,1],[1577337180000,0],[1578684060000,1],[1579902120000,0],[1581233580000,1],[1582471920000,0],[1583776080000,1],[1585042080000,0],[1586313300000,1],[1587608760000,0],[1588848300000,1],[1590169140000,0],[1591384320000,1],[1592721660000,0],[1593924240000,1],[1595266380000,0],[1596470340000,1],[1597804920000,0],[1599024120000,1],[1600340400000,0],[1601586300000,1],[1602876660000,0],[1604155740000,1],[1605416820000,0],[1606728600000,1],[1607962560000,0],[1609298880000,1],[1610514000000,0],[1611861360000,1],[1613070360000,0],[1614413820000,1],[1615630860000,0],[1616957280000,1],[1618194660000,0],[1619494260000,1],[1620759600000,0],[1622027640000,1],[1623322380000,0],[1624560000000,1],[1625879820000,0],[1627094220000,1],[1628430600000,0],[1629633720000,1],[1630975920000,0],[1632182100000,1],[1633518300000,0],[1634741820000,1],[1636060440000,0],[1637312220000,1],[1638603780000,0],[1639888500000,1],[1641148380000,0],[1642463280000,1],[1643694360000,0],[1645030560000,1],[1646242500000,0],[1647587820000,1],[1648794240000,0],[1650135300000,1],[1651350480000,0],[1652674440000,1],[1653910200000,0],[1655207520000,1],[1656471120000,0],[1657737480000,1],[1659030900000,0],[1660268160000,1],[1661588220000,0],[1662803940000,1],[1664142840000,0],[1665348900000,1],[1666694940000,0],[1667905320000,1],[1669244220000,0],[1670472480000,1],[1671790620000,0],[1673046480000,1],[1674334380000,0],[1675621740000,1],[1676876760000,0],[1678192800000,1],[1679419380000,0],[1680755700000,1],[1681963920000,0],[1683308040000,1],[1684511580000,0],[1685850120000,1],[1687063020000,0],[1688384340000,1],[1689618720000,0],[1690914720000,1],[1692178680000,0],[1693445700000,1],[1694742000000,0],[1695981480000,1],[1697306100000,0],[1698524640000,1],[1699867620000,0],[1701076560000,1],[1702423920000,0],[1703637180000,1],[1704974220000,0],[1706205240000,1],[1707519540000,0],[1708777800000,1],[1710061200000,0],[1711350000000,1],[1712600460000,0],[1713916140000,1],[1715138520000,0],[1716472380000,1],[1717677480000,0],[1719018480000,1],[1720220220000,0],[1721557020000,1],[1722769980000,0],[1724091960000,1],[1725328500000,0],[1726626840000,1],[1727894940000,0],[1729164360000,1],[1730465220000,0],[1731706080000,1],[1733034060000,0],[1734253320000,1],[1735597620000,0],[1736807220000,1],[1738154160000,0],[1739368380000,1],[1740703500000,0],[1741935300000,1],[1743245880000,0],[1744503720000,1],[1745782260000,0],[1747068960000,1],[1748314920000,0],[1749627840000,1],[1750847460000,0],[1752179820000,1],[1753384260000,0],[1754726100000,1],[1755929160000,0],[1757268540000,1],[1758484440000,0],[1759808820000,1],[1761049500000,0],[1762348740000,1],[1763621220000,0],[1764890040000,1],[1766194980000,0],[1767434580000,1],[1768765920000,0],[1769983740000,1],[1771329660000,0],[1772537880000,1],[1773883380000,0],[1775095920000,1],[1776426720000,0],[1777656180000,1],[1778961660000,0],[1780217100000,1],[1781492040000,0],[1782777360000,1],[1784022180000,0],[1785335760000,1],[1786556220000,0],[1787890680000,1],[1789097220000,0],[1790441340000,1],[1791647400000,0],[1792987920000,1],[1794207720000,0],[1795531980000,1],[1796777520000,0],[1798075680000,1],[1799353440000,0],[1800620220000,1],[1801929360000,0],[1803165780000,1],[1804498140000,0],[1805712240000,1],[1807055460000,0],[1808260020000,1],[1809601080000,0],[1810810740000,1],[1812138000000,0],[1813365840000,1],[1814670120000,0],[1815925500000,1],[1817201100000,0],[1818487740000,1],[1819734060000,0],[1821049380000,1],[1822271760000,0],[1823608020000,1],[1824816960000,0],[1826162760000,1],[1827372240000,0],[1828714140000,1],[1829938320000,0]];
  function historyContextStep(type, p) {
    if (type === "moonphases") {
      return function (state, bar) {
        var t = bar.t;
        if (t < LUNAR_PHASES[0][0] || t > Date.UTC(2028, 0, 1)) return { t: t, out: null };
        var lo = 0, hi = LUNAR_PHASES.length;
        while (lo < hi) {
          var mid = (lo + hi) >>> 1;
          if (LUNAR_PHASES[mid][0] <= t) lo = mid + 1;
          else hi = mid;
        }
        var last = LUNAR_PHASES[lo - 1];
        var marked = !!(state && state.t < last[0]);
        return { t: t, out: { phase: last[1], marked: marked, high: sourcePrice(bar, "high"), low: sourcePrice(bar, "low") } };
      };
    }
    if (type === "performance") {
      var day = 86400000;
      return function (state, bar) {
        var key = Number(replayPeriodKey(bar.t, 0)) + day;
        var close = Number(sourcePrice(bar, "close"));
        var previous = state ? state.previous : [];
        if (state && state.key !== key) {
          previous = previous.filter(function (point) { return point.key >= key - 370 * day; });
          previous.push({ key: state.key, close: state.close });
        }
        var date = new Date(key);
        function profile(days) {
          var target = key - days * day;
          var index = previous.length - 1;
          while (index >= 0 && previous[index].key > target) index--;
          return index >= 0 && previous[index].close ? 100 * (close / previous[index].close - 1) : null;
        }
        var ytd = Math.round((key - Date.UTC(date.getUTCFullYear(), 0, 1)) / day) + 1;
        return { key: key, previous: previous, close: close,
          out: [profile(1), profile(5), profile(30), profile(90), profile(180), profile(ytd), profile(365)] };
      };
    }
    if (type !== "seasonality") return null;
    return function (state, bar) {
      var period = replayPeriodKey(bar.t, 2);
      var close = sourcePrice(bar, "close");
      var first = Math.max(1900, Math.min(2100, Number(p.startYear) || 2000));
      var history = state ? state.history : [];
      var reference = state && state.reference;
      if (state && state.period !== period) {
        if (state.reference > 0 && Math.floor(state.period / 12) >= first) {
          history = history.concat({ period: state.period, change: 100 * (state.close / state.reference - 1) });
        }
        reference = state.close;
      }
      return { period: period, close: close, reference: reference, history: history,
        out: { history: history, period: period, change: reference > 0 ? 100 * (close / reference - 1) : null } };
    };
  }

  function missedPivotRunner(p) {
    var previous = null;
    var current = null;
    var pivot = null;
    var pending = [];
    function advance(bar, replace) {
      if (!replace) previous = current;
      var key = replayPeriodKey(bar.t, p.anchor);
      var row = barHLC(bar);
      var same = previous && previous.key === key;
      pivot = previous && previous.pivot;
      pending = previous ? previous.pending : [];
      if (previous && !same) {
        if (previous.pivot && !previous.hit) pending = pending.concat(previous.pivot).slice(-40);
        var group = previous.group;
        pivot = { t: bar.t, price: (group.h + group.l + group.c) / 3 };
      }
      var hit = !!(pivot && row.l <= pivot.price && row.h >= pivot.price) || !!(same && previous.hit);
      var group = same
        ? { h: Math.max(row.h, previous.group.h), l: Math.min(row.l, previous.group.l), c: row.c }
        : row;
      var remaining = pending.filter(function (level) { return level.price < row.l || level.price > row.h; });
      current = { key: key, group: group, pivot: pivot, hit: hit, pending: remaining };
      return { levels: remaining };
    }
    return { push: function (bar) { return advance(bar, false); }, replaceLast: function (bar) { return advance(bar, true); } };
  }

  function crossAndSeasonalStep(type, p) {
    if (type === "annualseasonals") {
      var keep = Math.max(1, Math.min(5, Math.round(p.years) || 3)) * 366;
      var day = 86400000;
      return function (state, bar) {
        var key = Number(replayPeriodKey(bar.t, 0)) + day;
        var close = Number(sourcePrice(bar, "close"));
        var daily = state ? state.daily : [];
        if (state && state.key !== key) daily = daily.slice(Math.max(0, daily.length - keep + 1)).concat({ t: state.key, c: state.close });
        return { key: key, close: close, daily: daily, out: { daily: daily, current: { t: key, c: close } } };
      };
    }
    if (type !== "macrossstrategy" && type !== "ma2cross") return null;
    var length = Math.max(1, Math.min(400, Math.round(Number(p.length)) || 9));
    var slowLength = Math.max(1, Math.min(400, Math.round(Number(p.slow)) || 18));
    var confirm = Math.max(1, Math.min(400, Math.round(Number(p.confirm)) || 1));
    return function (state, bar) {
      var close = sourcePrice(bar, p.source || "close");
      var fast = smaApply(length, state && state.fast, close);
      var slow = type === "ma2cross" ? smaApply(slowLength, state && state.slow, close) : null;
      var gap = fast.out == null || (slow && slow.out == null) ? null : slow ? fast.out - slow.out : close - fast.out;
      var direction = gap == null ? 0 : Math.sign(gap);
      var run = !direction ? 0 : state && state.direction === direction ? state.run + 1 : 1;
      var lastSignal = state ? state.lastSignal : 0;
      var signal = false;
      if (slow) {
        var previous = state && state.gap;
        signal = previous != null && ((direction > 0 && previous <= 0) || (direction < 0 && previous >= 0));
      } else if (run >= confirm && direction !== lastSignal) {
        signal = true;
        lastSignal = direction;
      }
      var up = signal && direction > 0 ? sourcePrice(bar, "low") : null;
      var down = signal && direction < 0 ? sourcePrice(bar, "high") : null;
      return { fast: fast, slow: slow, direction: direction, run: run, lastSignal: lastSignal, gap: gap,
        out: slow ? [fast.out, slow.out, up, down] : [fast.out, up, down] };
    };
  }

  function comparisonCorrelationStep(p) {
    var length = Math.max(2, Math.min(400, Math.round(Number(p.length)) || 20));
    return function (state, bar) {
      var comparison = p.benchmark && p.benchmark.get(bar.t);
      var windows = state ? state.windows : [];
      var x = Number(sourcePrice(bar, "close"));
      if (!Number.isFinite(comparison) || !Number.isFinite(x)) return { windows: windows, out: null };
      windows = windows.slice(Math.max(0, windows.length - length + 1));
      windows.push({ x: x, y: comparison });
      if (windows.length < length) return { windows: windows, out: null };
      var means = windows.reduce(function (sums, point) { return { x: sums.x + point.x, y: sums.y + point.y }; }, { x: 0, y: 0 });
      var mx = means.x / length, my = means.y / length;
      var covariance = 0, vx = 0, vy = 0;
      windows.forEach(function (point) {
        var dx = point.x - mx, dy = point.y - my;
        covariance += dx * dy;
        vx += dx * dx;
        vy += dy * dy;
      });
      return { windows: windows, out: vx > 0 && vy > 0 ? Math.max(-1, Math.min(1, covariance / Math.sqrt(vx * vy))) : null };
    };
  }

  function reconstructedStudyStep(type, p) {
    if (type !== "chopzone" && type !== "bookadx" && type !== "bookknox") return null;
    function period(value, fallback) {
      return Math.max(1, Math.min(400, Math.round(Number(value)) || fallback));
    }
    if (type === "bookadx") {
      var di = period(p.length, 14);
      var smooth = period(p.smooth, 14);
      var threshold = p.upperLimit == null ? 25 : p.upperLimit;
      return function (state, bar) {
        var dmi = dmiApply(di, smooth, state && state.dmi, bar);
        var value = dmi.out;
        var prior = state && state.dmi.out;
        var active = value && typeof value.adx === "number" && prior && typeof prior.adx === "number" && prior.adx <= threshold && value.adx > threshold;
        return { dmi: dmi, out: value ? [value.adx, active && value.plus > value.minus ? value.adx : null, active && value.minus > value.plus ? value.adx : null] : null };
      };
    }
    var source = p.source || "close";
    if (type === "chopzone") {
      var length = period(p.length, 34);
      var range = period(p.slow, 30);
      return function (state, bar) {
        var row = barHLC(bar);
        var rows = state ? state.rows.slice(Math.max(0, state.rows.length - range + 1)) : [];
        rows.push(row);
        var average = emaApply(length, state && state.average, sourcePrice(bar, source));
        var last = state && state.average.out;
        var out = null;
        if (rows.length === range && last != null && average.out != null) {
          var high = Math.max.apply(null, rows.map(function (point) { return point.h; }));
          var low = Math.min.apply(null, rows.map(function (point) { return point.l; }));
          var mid = (row.h + row.l) / 2;
          var angle = high > low && mid !== 0 ? Math.round(Math.atan(25 * (average.out - last) / (high - low)) * 180 / Math.PI) : 0;
          var magnitude = Math.abs(angle);
          var zone = magnitude >= 5 ? 4 : magnitude >= 4 ? 3 : magnitude >= 3 ? 2 : magnitude >= 2 ? 1 : 0;
          out = [angle, zone * Math.sign(angle)];
        }
        return { rows: rows, average: average, out: out };
      };
    }
    var momentumLength = period(p.length, 20);
    var rsiLength = period(p.fast, 14);
    var left = period(p.leftBars, 5);
    var right = period(p.rightBars, 5);
    var span = left + right + 1;
    return function (state, bar) {
      var row = barHLC(bar);
      var close = sourcePrice(bar, source);
      var prices = state ? state.prices.slice(-momentumLength) : [];
      var momentum = prices.length === momentumLength ? close - prices[0] : null;
      prices.push(close);
      var rsi = rsiApply(rsiLength, state && state.rsi, close);
      var recent = state ? state.recent.slice(Math.max(0, state.recent.length - span + 1)) : [];
      recent.push({ h: row.h, l: row.l, momentum: momentum, rsi: rsi.out });
      var lastLow = state && state.lastLow;
      var lastHigh = state && state.lastHigh;
      var out = [null, null];
      if (recent.length === span) {
        var center = recent[left];
        var bottom = true, top = true;
        for (var i = 0; i < recent.length; i++) {
          if (i === left) continue;
          if (center.h <= recent[i].h) top = false;
          if (center.l >= recent[i].l) bottom = false;
        }
        if (bottom && Number.isFinite(center.momentum) && Number.isFinite(center.rsi)) {
          if (lastLow && center.l < lastLow.l && center.momentum > lastLow.momentum && center.rsi <= (p.lowerLimit == null ? 30 : p.lowerLimit)) out[0] = center.l;
          lastLow = center;
        }
        if (top && Number.isFinite(center.momentum) && Number.isFinite(center.rsi)) {
          if (lastHigh && center.h > lastHigh.h && center.momentum < lastHigh.momentum && center.rsi >= (p.upperLimit == null ? 70 : p.upperLimit)) out[1] = center.h;
          lastHigh = center;
        }
      }
      return { prices: prices, recent: recent, rsi: rsi, lastLow: lastLow, lastHigh: lastHigh, out: out };
    };
  }

  function makeIndicator(type, params) {
    if (type === "technicalrating") return technicalRatingRunner();
    if (type === "bookmissed") return missedPivotRunner(params || {});
    if (type === "autofib" || type === "fibext" || type === "pitchfork") return autoSwingRunner(type, params || {});
    var p = params || {};
    var stepFn = null;
    if (type === "correlation") stepFn = comparisonCorrelationStep(p);
    else if (type === "autovwap") stepFn = autoVwapStep(p);
    else if (type === "ema") {
      stepFn = function (state, bar) { return emaApply(p.length || 20, state, sourcePrice(bar, p.source || "close")); };
    } else if (type === "sma") {
      stepFn = function (state, bar) { return smaApply(p.length || 20, state, sourcePrice(bar, p.source || "close")); };
    } else if (type === "rsi") {
      stepFn = function (state, bar) { return rsiApply(p.length || 14, state, sourcePrice(bar, p.source || "close")); };
    } else if (type === "macd") {
      stepFn = function (state, bar) {
        return macdApply(p.fast || 12, p.slow || 26, p.signal || 9, state, sourcePrice(bar, p.source || "close"));
      };
    } else if (type === "bb") {
      stepFn = function (state, bar) {
        return bbApply(p.length || 20, p.mult == null ? 2 : p.mult, state, sourcePrice(bar, p.source || "close"));
      };
    } else if (type === "kc") {
      stepFn = function (state, bar) {
        var src = p.source || "close";
        return kcApply(p.length || 20, p.atr || 10, p.mult == null ? 2 : p.mult, state, bar, sourcePrice(bar, src));
      };
    } else if (type === "dmi") {
      stepFn = function (state, bar) { return dmiApply(p.length || 14, p.smooth || 14, state, bar); };
    }
    if (!stepFn && type === "relvoltime") stepFn = relativeVolumeStep(p);
    if (!stepFn) stepFn = extraStudyStep(type, p) || additionalStudyStep(type, p) || candleStudyStep(type, p) || replayStudyStep(type, p) || volumeAndRangeStep(type, p) || oscillatorStudyStep(type, p) || compositeStudyStep(type, p) || adaptiveStudyStep(type, p) || comparisonStudyStep(type, p) || stopAndMomentumStep(type, p) || rateCompositeStep(type, p) || movingAverageStudyStep(type, p) || structureStudyStep(type, p) || exitAndVolumeStep(type, p) || medianAndTimeStep(type, p) || sessionStudyStep(type, p) || statisticalStudyStep(type, p) || patternStudyStep(type, p) || bookerStudyStep(type, p) || historyContextStep(type, p) || crossAndSeasonalStep(type, p) || reconstructedStudyStep(type, p);
    if (!stepFn) return null;
    var state = null;
    var prior = null;
    return {
      push: function (bar) {
        prior = state;
        state = stepFn(state, bar);
        return state ? state.out : null;
      },
      replaceLast: function (bar) {
        state = stepFn(prior, bar);
        return state ? state.out : null;
      }
    };
  }

  /* Prop-firm evaluation presets. Checked December 7, 2026 against each
     firm's own help pages. Rules change — the page tells the trader to
     verify, and every number stays editable.
     Topstep Trading Combine (EOD trail locks at the start, optional DLL
     does not fail the account, best day above 55% of the profit target
     raises the target, 2 minimum days):
     https://help.topstep.com/en/articles/8284197-trading-combine-parameters
     https://help.topstep.com/en/articles/8284204-what-is-the-maximum-loss-limit
     https://help.topstep.com/en/articles/10490293-daily-loss-limit-in-the-trading-combine-and-express-funded-account
     https://help.topstep.com/en/articles/8284208-consistency-at-topstep
     Apex intraday evaluation (real-time trail, no DLL, no consistency,
     no minimum days; on Rithmic and WealthCharts the trail stops at the
     profit-target balance, while Tradovate trails without a stop):
     https://apextraderfunding.com/help-center/evaluation-accounts-ea/intraday-trailing-drawdown-evaluations/
     https://apextraderfunding.com/help-center/intraday-trailing-drawdown-accounts/intraday-trailing-drawdown-explained/
     https://apextraderfunding.com/help-center/additional-helpful-items/position-sizing-evaluation/
     Tradeify Select evaluation (EOD trail, enforced live, does not lock
     on an evaluation, 40% consistency, 3 minimum days, no DLL on these sizes):
     https://help.tradeify.co/en/articles/12853921-select-evaluation-accounts
     https://help.tradeify.co/en/articles/10495897-rules-trailing-max-drawdowns
     My Funded Futures evaluations (help article updated September 24, 2026).
     Builder is EOD with a soft daily loss limit and no consistency.
     Pro is EOD, 50% consistency, 2 days, no DLL.
     Rapid's help section is titled Intraday; the plans page also describes
     an intraday trail. The help table still labels that row "(EOD)":
     https://help.myfundedfutures.com/en/articles/11802636-traders-evaluation-simplified
     https://help.myfundedfutures.com/en/articles/11994562-consistency-rule-at-my-fundedfutures
     https://myfundedfutures.com/plans/rapid
     LucidDaily (50% consistency, trail locks $100 above the start, DLL is
     optional and a soft breach):
     https://support.lucidtrading.com/en/articles/15996664-luciddaily-evaluation
     https://support.lucidtrading.com/en/articles/15998336-luciddaily-consistency
     https://support.lucidtrading.com/en/articles/15998425-luciddaily-drawdown
     https://support.lucidtrading.com/en/articles/16033858-luciddaily-customization
     https://support.lucidtrading.com/en/articles/16085900-luciddaily-daily-loss-limit
     Take Profit Trader Test (Classic is EOD and locks at the start,
     Intraday trails live, the EOD plan adds a DLL that fails the account
     only while balance is under the start, 50% consistency, 3 days):
     https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/40866438124957-Classic-Plan-Overview-Specifications
     https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/40866422052125-Intraday-Plan-Overview-Specifications
     https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/15170265979165-Rule-3-Stay-Within-Your-Drawdown-and-Daily-Loss-Limit
     https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/15170316538013-Rule-5-Be-Consistent
     https://takeprofittraderhelp.zendesk.com/hc/en-us/articles/40739474201501-Classic-vs-EOD-vs-Intraday-Which-Plan-Is-Right-for-You
  */
  var PROP_PLANS = [
    { id: "topstep-50k", firm: "topstep", firmLabel: "Topstep", label: "50K Combine", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "eod", trailLock: "start", trailBuffer: 0, dailyLossLimit: 1000, dailyLossMode: "soft", maxMini: 5, maxMicro: 50, consistency: 0.55, consistencyOf: "target", minDays: 2 },
    { id: "topstep-100k", firm: "topstep", firmLabel: "Topstep", label: "100K Combine", accountSize: 100000, profitTarget: 6000, maxLoss: 3000, drawdownType: "eod", trailLock: "start", trailBuffer: 0, dailyLossLimit: 2000, dailyLossMode: "soft", maxMini: 10, maxMicro: 100, consistency: 0.55, consistencyOf: "target", minDays: 2 },
    { id: "topstep-150k", firm: "topstep", firmLabel: "Topstep", label: "150K Combine", accountSize: 150000, profitTarget: 9000, maxLoss: 4500, drawdownType: "eod", trailLock: "start", trailBuffer: 0, dailyLossLimit: 3000, dailyLossMode: "soft", maxMini: 15, maxMicro: 150, consistency: 0.55, consistencyOf: "target", minDays: 2 },
    { id: "apex-25k", firm: "apex", firmLabel: "Apex", label: "25K Intraday", accountSize: 25000, profitTarget: 1500, maxLoss: 1000, drawdownType: "intraday", trailLock: "target", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 4, maxMicro: 40, consistency: null, consistencyOf: "profit", minDays: 0 },
    { id: "apex-50k", firm: "apex", firmLabel: "Apex", label: "50K Intraday", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "intraday", trailLock: "target", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 6, maxMicro: 60, consistency: null, consistencyOf: "profit", minDays: 0 },
    { id: "apex-100k", firm: "apex", firmLabel: "Apex", label: "100K Intraday", accountSize: 100000, profitTarget: 6000, maxLoss: 3000, drawdownType: "intraday", trailLock: "target", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 8, maxMicro: 80, consistency: null, consistencyOf: "profit", minDays: 0 },
    { id: "apex-150k", firm: "apex", firmLabel: "Apex", label: "150K Intraday", accountSize: 150000, profitTarget: 9000, maxLoss: 4000, drawdownType: "intraday", trailLock: "target", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 12, maxMicro: 120, consistency: null, consistencyOf: "profit", minDays: 0 },
    { id: "tradeify-50k", firm: "tradeify", firmLabel: "Tradeify", label: "Select 50K", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "eod", trailLock: "none", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 4, maxMicro: 40, consistency: 0.4, consistencyOf: "profit", minDays: 3 },
    { id: "tradeify-100k", firm: "tradeify", firmLabel: "Tradeify", label: "Select 100K", accountSize: 100000, profitTarget: 6000, maxLoss: 3000, drawdownType: "eod", trailLock: "none", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 8, maxMicro: 80, consistency: 0.4, consistencyOf: "profit", minDays: 3 },
    { id: "tradeify-150k", firm: "tradeify", firmLabel: "Tradeify", label: "Select 150K", accountSize: 150000, profitTarget: 9000, maxLoss: 4500, drawdownType: "eod", trailLock: "none", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 12, maxMicro: 120, consistency: 0.4, consistencyOf: "profit", minDays: 3 },
    { id: "mff-builder-50k", firm: "mff", firmLabel: "My Funded Futures", label: "Builder 50K", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "eod", trailLock: "none", trailBuffer: 0, dailyLossLimit: 1000, dailyLossMode: "soft", maxMini: 4, maxMicro: 40, consistency: null, consistencyOf: "profit", minDays: 1 },
    { id: "mff-pro-50k", firm: "mff", firmLabel: "My Funded Futures", label: "Pro 50K", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "eod", trailLock: "none", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 3, maxMicro: 30, consistency: 0.5, consistencyOf: "profit", minDays: 2 },
    { id: "mff-pro-100k", firm: "mff", firmLabel: "My Funded Futures", label: "Pro 100K", accountSize: 100000, profitTarget: 6000, maxLoss: 3000, drawdownType: "eod", trailLock: "none", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 6, maxMicro: 60, consistency: 0.5, consistencyOf: "profit", minDays: 2 },
    { id: "mff-rapid-50k", firm: "mff", firmLabel: "My Funded Futures", label: "Rapid 50K", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "intraday", trailLock: "none", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 5, maxMicro: 50, consistency: 0.5, consistencyOf: "profit", minDays: 2 },
    { id: "lucid-50k-eod", firm: "lucid", firmLabel: "Lucid", label: "Daily 50K EOD", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "eod", trailLock: "buffer", trailBuffer: 100, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 4, maxMicro: 40, consistency: 0.5, consistencyOf: "profit", minDays: 0 },
    { id: "lucid-50k-intraday", firm: "lucid", firmLabel: "Lucid", label: "Daily 50K intraday", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "intraday", trailLock: "buffer", trailBuffer: 100, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 4, maxMicro: 40, consistency: 0.5, consistencyOf: "profit", minDays: 0 },
    { id: "lucid-50k-dll", firm: "lucid", firmLabel: "Lucid", label: "Daily 50K + DLL", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "eod", trailLock: "buffer", trailBuffer: 100, dailyLossLimit: 1200, dailyLossMode: "soft", maxMini: 4, maxMicro: 40, consistency: 0.5, consistencyOf: "profit", minDays: 0 },
    { id: "lucid-100k-eod", firm: "lucid", firmLabel: "Lucid", label: "Daily 100K EOD", accountSize: 100000, profitTarget: 6000, maxLoss: 3000, drawdownType: "eod", trailLock: "buffer", trailBuffer: 100, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 6, maxMicro: 60, consistency: 0.5, consistencyOf: "profit", minDays: 0 },
    { id: "tpt-classic-25k", firm: "tpt", firmLabel: "Take Profit Trader", label: "Classic 25K", accountSize: 25000, profitTarget: 1500, maxLoss: 1000, drawdownType: "eod", trailLock: "start", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 3, maxMicro: 30, consistency: 0.5, consistencyOf: "profit", minDays: 3 },
    { id: "tpt-classic-50k", firm: "tpt", firmLabel: "Take Profit Trader", label: "Classic 50K", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "eod", trailLock: "start", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 6, maxMicro: 60, consistency: 0.5, consistencyOf: "profit", minDays: 3 },
    { id: "tpt-classic-150k", firm: "tpt", firmLabel: "Take Profit Trader", label: "Classic 150K", accountSize: 150000, profitTarget: 9000, maxLoss: 4500, drawdownType: "eod", trailLock: "start", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 12, maxMicro: 120, consistency: 0.5, consistencyOf: "profit", minDays: 3 },
    { id: "tpt-intraday-50k", firm: "tpt", firmLabel: "Take Profit Trader", label: "Intraday 50K", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "intraday", trailLock: "start", trailBuffer: 0, dailyLossLimit: 0, dailyLossMode: "soft", maxMini: 6, maxMicro: 60, consistency: 0.5, consistencyOf: "profit", minDays: 3 },
    { id: "tpt-eod-50k", firm: "tpt", firmLabel: "Take Profit Trader", label: "EOD 50K", accountSize: 50000, profitTarget: 3000, maxLoss: 2000, drawdownType: "eod", trailLock: "start", trailBuffer: 0, dailyLossLimit: 1000, dailyLossMode: "below-start", maxMini: 6, maxMicro: 60, consistency: 0.5, consistencyOf: "profit", minDays: 3 }
  ];

  var PROP_FIRMS = [
    { id: "topstep", label: "Topstep" },
    { id: "apex", label: "Apex" },
    { id: "tradeify", label: "Tradeify" },
    { id: "mff", label: "My Funded Futures" },
    { id: "lucid", label: "Lucid" },
    { id: "tpt", label: "Take Profit Trader" },
    { id: "alpha", label: "Alpha Futures" },
    { id: "custom", label: "Custom" }
  ];

  function propPlan(id) {
    for (var i = 0; i < PROP_PLANS.length; i++) if (PROP_PLANS[i].id === id) return PROP_PLANS[i];
    return null;
  }

  function copyPlan(plan) {
    var src = plan || {};
    return {
      enabled: src.enabled === true,
      firm: src.firm || "custom",
      plan: src.id || src.plan || "custom",
      firmLabel: src.firmLabel || "Custom",
      label: src.label || "Custom",
      accountSize: num(src.accountSize) || 0,
      profitTarget: num(src.profitTarget) || 0,
      maxLoss: num(src.maxLoss) || 0,
      drawdownType: src.drawdownType === "intraday" || src.drawdownType === "static" ? src.drawdownType : "eod",
      trailLock: src.trailLock === "start" || src.trailLock === "target" || src.trailLock === "buffer" ? src.trailLock : "none",
      trailBuffer: num(src.trailBuffer) || 0,
      dailyLossLimit: num(src.dailyLossLimit) || 0,
      dailyLossMode: src.dailyLossMode === "fail" || src.dailyLossMode === "below-start" ? src.dailyLossMode : "soft",
      maxMini: num(src.maxMini) || 0,
      maxMicro: num(src.maxMicro) || 0,
      consistency: src.consistency == null || src.consistency === "" ? null : num(src.consistency),
      consistencyOf: src.consistencyOf === "target" ? "target" : "profit",
      minDays: num(src.minDays) || 0
    };
  }

  function defaultProp() {
    var prop = copyPlan(propPlan("topstep-50k"));
    prop.enabled = false;
    return prop;
  }

  function raiseFloor(floor, highBalance, prop) {
    if (prop.drawdownType === "static" || !(prop.maxLoss > 0)) return floor;
    var next = roundMoney(highBalance - prop.maxLoss);
    if (prop.trailLock === "start") next = Math.min(next, prop.accountSize);
    else if (prop.trailLock === "buffer") next = Math.min(next, roundMoney(prop.accountSize + (prop.trailBuffer || 0)));
    else if (prop.trailLock === "target" && prop.profitTarget > 0) next = Math.min(next, roundMoney(prop.accountSize + prop.profitTarget));
    return next > floor ? next : floor;
  }

  function evaluateProp(trades, opts) {
    var raw = opts || {};
    var prop = copyPlan(raw);
    if (raw.enabled === true) prop.enabled = true;
    var account = prop.accountSize;
    var list = trades || [];
    var openPnl = num(raw.openPnl) || 0;
    var cursorKey = raw.cursorTime && time.dateKey ? time.dateKey(raw.cursorTime) : "";
    var openKey = raw.openTime && time.dateKey ? time.dateKey(raw.openTime) : "";
    var dayPnls = {};
    var dayOrder = [];
    var balance = account;
    var peak = account;
    var floor = prop.maxLoss > 0 ? roundMoney(account - prop.maxLoss) : null;
    var failed = false;
    var rules = [];
    list.forEach(function (trade) {
      balance = roundMoney(balance + (Number(trade.pnl) || 0));
      var key = time.dateKey ? time.dateKey(trade.exitTime) : String(trade.exitTime).slice(0, 10);
      if (!dayPnls[key] && dayPnls[key] !== 0) {
        dayPnls[key] = 0;
        dayOrder.push(key);
      }
      dayPnls[key] = roundMoney(dayPnls[key] + (Number(trade.pnl) || 0));
      if (prop.drawdownType === "intraday" && balance > peak) {
        peak = balance;
        if (floor != null) floor = raiseFloor(floor, peak, prop);
      }
      if (floor != null && balance <= floor) failed = true;
    });
    if (prop.drawdownType === "eod" && floor != null) {
      var bal = account;
      var high = account;
      var eodFloor = floor;
      dayOrder.forEach(function (key) {
        if (cursorKey && key === cursorKey) return;
        bal = roundMoney(bal + dayPnls[key]);
        if (bal <= eodFloor) failed = true;
        if (bal > high) {
          high = bal;
          eodFloor = raiseFloor(eodFloor, high, prop);
        }
      });
      floor = eodFloor;
      if (high > peak) peak = high;
    }
    var live = roundMoney(balance + openPnl);
    if (prop.drawdownType === "intraday" && live > peak) {
      peak = live;
      if (floor != null) floor = raiseFloor(floor, peak, prop);
    }
    if (floor != null && live <= floor) failed = true;
    if (failed && rules.indexOf("Max loss") === -1) rules.push("Max loss");
    /* Withdrawals are not trading losses. They reduce equity after the
       trail is computed. A frozen post-payout MLL replaces that trail. */
    var withdrawnAmt = num(raw.withdrawn);
    if (withdrawnAmt == null || withdrawnAmt < 0) withdrawnAmt = 0;
    var lockRaw = raw.mllLock;
    var hasLock = lockRaw != null && lockRaw !== "" && isFinite(Number(lockRaw));
    if (withdrawnAmt) {
      balance = roundMoney(balance - withdrawnAmt);
      live = roundMoney(live - withdrawnAmt);
    }
    if (hasLock) floor = roundMoney(Number(lockRaw));
    if ((withdrawnAmt || hasLock) && floor != null && live <= floor) {
      failed = true;
      if (rules.indexOf("Max loss") === -1) rules.push("Max loss");
    }
    var todayKey = cursorKey || openKey || (dayOrder.length ? dayOrder[dayOrder.length - 1] : "");
    var today = todayKey && dayPnls[todayKey] != null ? dayPnls[todayKey] : 0;
    if (openPnl && (!openKey || !todayKey || openKey === todayKey)) today = roundMoney(today + openPnl);
    var dailyHit = prop.dailyLossLimit > 0 && today <= -prop.dailyLossLimit;
    if (dailyHit) {
      var failDaily = prop.dailyLossMode === "fail" || (prop.dailyLossMode === "below-start" && live < account);
      if (failDaily) {
        failed = true;
        rules.push("Daily loss limit");
      }
    }
    var best = 0;
    dayOrder.forEach(function (key) { if (dayPnls[key] > best) best = dayPnls[key]; });
    if (today > best) best = today;
    var net = roundMoney(live - account);
    var consistencyPct = net > 0 && best > 0 ? best / net : null;
    var baseTarget = prop.profitTarget;
    var raised = raisedProfitTarget(best, prop.consistency, baseTarget);
    var effectiveTarget = raised.target;
    var targetAdjusted = raised.adjusted;
    var consistencyOk = true;
    if (prop.consistency != null && prop.consistency > 0 && prop.consistencyOf === "profit" && consistencyPct != null) {
      consistencyOk = consistencyPct <= prop.consistency + 1e-9;
    }
    var tradeDays = dayOrder.length;
    if (openKey && dayOrder.indexOf(openKey) === -1) tradeDays += 1;
    var dayProfits = dayOrder.map(function (key) { return dayPnls[key]; });
    if (openPnl) {
      var todayIdx = todayKey ? dayOrder.indexOf(todayKey) : -1;
      if (todayIdx >= 0) dayProfits[todayIdx] = roundMoney(dayProfits[todayIdx] + openPnl);
      else dayProfits.push(roundMoney(openPnl));
    }
    var grace = crossingGrace(dayProfits, net, baseTarget, prop.consistency);
    if (grace) {
      effectiveTarget = baseTarget;
      targetAdjusted = false;
      consistencyOk = true;
    }
    var profitOk = prop.profitTarget > 0 && net >= effectiveTarget - 0.001;
    var daysOk = tradeDays >= (prop.minDays || 0);
    var passed = prop.enabled && !failed && profitOk && daysOk && consistencyOk;
    var status = !prop.enabled ? "Off" : failed ? "Failed" : passed ? "Passed" : "Active";
    var targetNote = targetAdjusted
      ? ("Target adjusted to " + wholeDollars(effectiveTarget) + " due to " + Math.round(prop.consistency * 100) + "% consistency rule")
      : "";
    var detail = "";
    if (!prop.enabled) detail = "Prop mode is off.";
    else if (failed) detail = rules.join(". ") + ".";
    else if (passed && grace) detail = "Profit target and minimum days are met. Earlier days stayed within the consistency allowance, and a later day crossed the target.";
    else if (passed) detail = "Profit target, consistency, and minimum days are met.";
    else {
      var bits = [];
      if (!profitOk) bits.push(engineMoneyGap(effectiveTarget - net) + " to the profit target");
      if (!daysOk) bits.push((prop.minDays - tradeDays) + " more trading day" + (prop.minDays - tradeDays === 1 ? "" : "s"));
      if (!consistencyOk && consistencyPct != null) bits.push("best day is " + (consistencyPct * 100).toFixed(0) + "% of profit");
      detail = bits.length ? bits.join(" · ") : "Still working the objectives.";
    }
    if (targetNote) detail = detail ? (targetNote + " " + detail) : targetNote;
    var consistencyState = "none";
    var consistencyText = "";
    if (prop.consistency != null && prop.consistency > 0) {
      var pctLabel = Math.round(prop.consistency * 100) + "%";
      var shareLabel = consistencyPct == null ? "—" : (consistencyPct * 100).toFixed(0) + "%";
      if (grace && tradeDays >= (prop.minDays || 0) && !failed) {
        consistencyState = "ok";
        consistencyText = "Within " + pctLabel + " · later day crossed the target";
      } else if (grace) {
        consistencyState = "ok";
        consistencyText = "Within " + pctLabel + " · earlier days inside the allowance";
      } else if (prop.consistencyOf === "profit") {
        consistencyState = consistencyOk ? "ok" : "over";
        consistencyText = "Best day " + shareLabel + " / " + pctLabel + (consistencyOk ? "" : " · over");
      } else if (best <= baseTarget * prop.consistency + 1e-6) {
        consistencyState = "ok";
        consistencyText = "Best day within " + pctLabel + " of target";
      } else if (profitOk) {
        consistencyState = "ok";
        consistencyText = "Best day " + shareLabel + " · target adjusted";
      } else {
        consistencyState = "over";
        consistencyText = "Best day " + shareLabel + " / " + pctLabel + " · over";
      }
    }
    return {
      enabled: prop.enabled,
      status: status,
      detail: detail,
      rules: rules,
      balance: live,
      net: net,
      floor: floor,
      distance: floor == null ? null : roundMoney(live - floor),
      dailyPnl: roundMoney(today),
      dailyLossUsed: roundMoney(Math.max(0, -today)),
      dailyHit: dailyHit,
      dailyFails: prop.dailyLossMode !== "soft",
      progress: effectiveTarget > 0 ? net / effectiveTarget : null,
      baseTarget: baseTarget,
      target: effectiveTarget,
      targetAdjusted: targetAdjusted,
      targetNote: targetNote,
      consistency: consistencyPct,
      consistencyLimit: prop.consistency,
      consistencyOk: consistencyOk,
      consistencyState: consistencyState,
      consistencyText: consistencyText,
      gracePass: !!grace,
      tradeDays: tradeDays,
      minDays: prop.minDays || 0,
      bestDay: roundMoney(best),
      failed: failed,
      passed: passed
    };
  }

  /* A later day may cross the profit target by a small amount after earlier
     days already sat inside the consistency allowance (vs the base target,
     or vs total profit). That crossing day does not raise the target or
     block a pass. A single day that jumps the whole target still has to
     satisfy the normal rule. */
  function crossingGrace(profits, net, baseTarget, cap) {
    if (!(cap > 0) || !(baseTarget > 0) || !(net + 0.001 >= baseTarget)) return false;
    if (!profits || profits.length < 2) return false;
    var allowance = baseTarget * cap;
    var profitAllowance = net * cap;
    var cum = 0;
    var cross = -1;
    for (var i = 0; i < profits.length; i++) {
      var next = cum + (Number(profits[i]) || 0);
      if (cross < 0 && next + 1e-6 >= baseTarget) cross = i;
      cum = next;
    }
    if (cross <= 0) return false;
    for (var j = 0; j < cross; j++) {
      var day = Number(profits[j]) || 0;
      var withinTarget = day <= allowance + 1e-6;
      var withinProfit = day <= profitAllowance + 1e-6;
      if (!withinTarget && !withinProfit) return false;
    }
    var overshoot = net - baseTarget;
    return overshoot <= Math.max(150, baseTarget * 0.05) + 1e-6;
  }

  /* A single day above baseTarget * cap lifts the required profit to
     ceil(bestDay / cap), the way Topstep, Tradeify, and similar evals
     keep that day inside the consistency share. */
  function raisedProfitTarget(best, cap, base) {
    var start = base > 0 ? base : 0;
    if (!(cap > 0) || !(best > 0) || !(start > 0)) return { target: start, adjusted: false };
    if (!(best > cap * start + 1e-6)) return { target: start, adjusted: false };
    var raw = best / cap;
    var nearest = Math.round(raw);
    var bumped = Math.abs(raw - nearest) < 1e-6 ? nearest : Math.ceil(raw - 1e-9);
    if (!(bumped > start)) return { target: start, adjusted: false };
    return { target: bumped, adjusted: true };
  }

  function wholeDollars(value) {
    var n = Math.round(Number(value) || 0);
    return "$" + n.toLocaleString("en-US");
  }

  function engineMoneyGap(value) {
    return "$" + Math.abs(roundMoney(value)).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  }

  function contractLimit(prop, instrumentId, qty) {
    var check = { ok: true, message: "" };
    if (!prop || prop.enabled !== true) return check;
    var count = num(qty) || 0;
    var micros = { MNQ: 1, MES: 1, MYM: 1, M2K: 1 };
    var isMicro = !!micros[instrumentId];
    var cap = isMicro ? num(prop.maxMicro) || 0 : num(prop.maxMini) || 0;
    if (!(cap > 0) || count <= cap) return check;
    check.ok = false;
    check.message = "That order is " + count + (isMicro ? " micros" : " minis") + ". This plan allows " + cap + ".";
    return check;
  }

  function mapEvalDrawdown(type) {
    if (type === "trailing_intraday" || type === "intraday") return "intraday";
    if (type === "trailing_eod" || type === "eod") return "eod";
    if (type === "static") return "static";
    return "";
  }

  var DRAWDOWN_LABELS = {
    eod: "Trailing end-of-day",
    intraday: "Trailing intraday",
    static: "Static"
  };

  /* A catalog rule is offered only when the firm publishes a positive amount.
     "none", null, and 0 mean the firm does not offer that rule. */
  function catalogMoneyState(value) {
    if (value == null || value === "" || value === "none") return { offered: false, locked: true, label: "Not offered", value: 0 };
    var n = Number(value);
    if (!isFinite(n) || n <= 0) return { offered: false, locked: true, label: "Not offered", value: 0 };
    return { offered: true, locked: false, label: "", value: n };
  }

  function catalogFieldLocks(size) {
    var src = size || {};
    var dd = mapEvalDrawdown(src.drawdownType);
    var drawdown = dd
      ? { offered: true, locked: true, value: dd, label: DRAWDOWN_LABELS[dd] || dd }
      : { offered: false, locked: true, value: "", label: "Not offered" };
    var price = src.price;
    var evalFee = price == null || price === ""
      ? { offered: true, locked: false, label: "", value: "" }
      : catalogMoneyState(price);
    return {
      evalFee: evalFee,
      activation: catalogMoneyState(src.activationFee),
      maxDrawdown: catalogMoneyState(src.maxDrawdown),
      profitTarget: catalogMoneyState(src.profitTarget),
      dailyLoss: catalogMoneyState(src.dailyLossLimit),
      drawdown: drawdown,
      startBalance: Number(src.accountSize) || 0
    };
  }

  function planChooserVisible(planCount) {
    return Number(planCount) > 1;
  }

  /* Clicking the date text opens the calendar. A second click in the same
     open field stays open instead of toggling it shut. */
  function datePickerOnInput(open, openFor, inputId) {
    if (open && openFor === inputId) return "stay";
    return "open";
  }

  function parseEvalConsistency(text) {
    var none = { consistency: null, consistencyOf: "profit" };
    if (text == null || text === "") return none;
    var s = String(text);
    if (/^\s*none\b/i.test(s)) return none;
    var match = s.match(/(\d+(?:\.\d+)?)\s*%/);
    if (!match) return none;
    var pct = Number(match[1]) / 100;
    if (!isFinite(pct)) return none;
    var ofTarget = /profit target|raises your target|\btarget\b/i.test(s);
    return { consistency: pct, consistencyOf: ofTarget ? "target" : "profit" };
  }

  /* Spend is the sum of logged charges (first month or purchase, later
     months, resets, activation). Older accounts that only stored cost
     still count that cost once. */
  function accountSpend(acct) {
    if (!acct || !acct.firm || acct.firm === "none") return 0;
    if (Array.isArray(acct.charges) && acct.charges.length) {
      var sum = 0;
      acct.charges.forEach(function (charge) {
        var n = Number(charge && charge.amount);
        if (isFinite(n) && n > 0) sum += n;
      });
      return roundMoney(sum);
    }
    var cost = Number(acct.cost);
    if (!isFinite(cost) || cost < 0) cost = 0;
    return roundMoney(cost);
  }

  function summarizeEvals(sessions) {
    var spent = 0;
    var lost = 0;
    var passed = 0;
    var blown = 0;
    var active = 0;
    var firms = {};
    (sessions || []).forEach(function (session) {
      var accounts = session && session.accounts;
      if (!Array.isArray(accounts)) return;
      accounts.forEach(function (acct) {
        if (!acct || !acct.firm || acct.firm === "none" || acct.stage === "funded") return;
        var paid = accountSpend(acct);
        var name = String(acct.firmName || acct.firm);
        spent += paid;
        if (!firms[name]) firms[name] = { firm: name, evals: 0, spent: 0, blown: 0, passed: 0 };
        firms[name].evals += 1;
        firms[name].spent = roundMoney(firms[name].spent + paid);
        if (acct.status === "Blown") {
          blown += 1;
          lost += paid;
          firms[name].blown += 1;
        } else if (acct.status === "Passed") {
          passed += 1;
          firms[name].passed += 1;
        } else {
          active += 1;
        }
      });
    });
    var decided = passed + blown;
    var rows = Object.keys(firms).map(function (key) { return firms[key]; });
    rows.sort(function (a, b) { return a.firm.localeCompare(b.firm); });
    return {
      spent: roundMoney(spent),
      lost: roundMoney(lost),
      passed: passed,
      blown: blown,
      active: active,
      passRate: decided ? passed / decided : null,
      firms: rows
    };
  }

  /* Eval charges are purchases, months, and resets. Activation is the
     fee added when a passed eval is turned into a funded account. */
  function spendBreakdown(accounts) {
    var evals = 0;
    var activations = 0;
    (accounts || []).forEach(function (acct) {
      if (!acct || !acct.firm || acct.firm === "none") return;
      if (Array.isArray(acct.charges) && acct.charges.length) {
        acct.charges.forEach(function (charge) {
          var n = Number(charge && charge.amount);
          if (!isFinite(n) || !(n > 0)) return;
          if (charge.kind === "activation") activations += n;
          else evals += n;
        });
        return;
      }
      var cost = Number(acct.cost);
      if (isFinite(cost) && cost > 0) evals += cost;
    });
    return {
      evals: roundMoney(evals),
      activations: roundMoney(activations),
      total: roundMoney(evals + activations)
    };
  }

  function spendBreakdownSessions(sessions) {
    var accounts = [];
    (sessions || []).forEach(function (session) {
      var list = session && session.accounts;
      if (!Array.isArray(list)) return;
      list.forEach(function (acct) { accounts.push(acct); });
    });
    return spendBreakdown(accounts);
  }

  /* Home list buckets ignore eval Passed/Blown. A session is completed when
     it is marked complete, the saved progress is finished, or the replay
     cursor has reached the session end. Anything else stays active. */
  function sessionListBucket(session) {
    if (!session) return "active";
    if (session.status === "completed") return "completed";
    var progress = session.progress != null && session.progress !== "" ? Number(session.progress) : NaN;
    if (isFinite(progress) && progress >= 100) return "completed";
    var end = session.end != null && session.end !== "" ? Number(session.end) : NaN;
    var cursor = NaN;
    if (session.summary && session.summary.rangeEnd != null && session.summary.rangeEnd !== "") {
      cursor = Number(session.summary.rangeEnd);
    }
    if (isFinite(end) && isFinite(cursor) && cursor >= end) return "completed";
    return "active";
  }

  function normalizeHomeFilter(value) {
    var v = String(value == null ? "" : value).trim().toLowerCase();
    if (v === "active" || v === "completed") return v;
    return "all";
  }

  function sessionMatchesHomeFilter(session, filter) {
    if (normalizeHomeFilter(filter) === "all") return true;
    return sessionListBucket(session) === normalizeHomeFilter(filter);
  }

  function readReplayMs(session) {
    var n = session && session.replayMs != null && session.replayMs !== "" ? Number(session.replayMs) : NaN;
    if (!isFinite(n)) {
      n = session && session.summary && session.summary.replayMs != null ? Number(session.summary.replayMs) : 0;
    }
    if (!isFinite(n) || n < 0) return 0;
    return n;
  }

  function formatInvested(ms) {
    var n = Number(ms);
    if (!isFinite(n) || n <= 0) return "0m";
    var minutes = Math.floor(n / 60000);
    if (minutes <= 0) return "0m";
    var hours = Math.floor(minutes / 60);
    var rem = minutes % 60;
    if (hours > 0) return hours + "h " + rem + "m";
    return rem + "m";
  }

  function formatWinPct(rate) {
    if (rate == null || !isFinite(Number(rate))) return "—";
    return (Number(rate) * 100).toFixed(2) + "%";
  }

  /* Wall-clock replay time. `mark` is the timestamp playback started, or 0
     when the replay is paused. Calling this while still running keeps the
     clock open so the next save does not count the same span twice. */
  function accrueReplayMs(total, mark, now, running) {
    var base = Number(total);
    if (!isFinite(base) || base < 0) base = 0;
    var start = Number(mark);
    var at = Number(now);
    if (isFinite(start) && start > 0 && isFinite(at) && at > start) base += at - start;
    return { replayMs: base, mark: running && isFinite(at) ? at : 0 };
  }

  function finiteOrNull(value) {
    if (value == null || value === "") return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function sessionTradeFacts(session) {
    var trades = session && Array.isArray(session.trades) ? session.trades : [];
    if (trades.length) {
      var stats = summarize(trades, {});
      return {
        hasTrades: stats.count > 0,
        count: stats.count,
        net: stats.net,
        wins: stats.wins,
        winRate: stats.winRate,
        profitFactor: stats.profitFactor
      };
    }
    var summary = session && session.summary ? session.summary : {};
    var count = finiteOrNull(summary.trades);
    if (count == null || count <= 0) {
      return { hasTrades: false, count: 0, net: null, wins: null, winRate: null, profitFactor: null };
    }
    var winRate = finiteOrNull(summary.winRate);
    var pf = summary.profitFactor === Infinity ? Infinity : finiteOrNull(summary.profitFactor);
    return {
      hasTrades: true,
      count: count,
      net: finiteOrNull(summary.net),
      wins: winRate == null ? null : winRate * count,
      winRate: winRate,
      profitFactor: pf
    };
  }

  function homeRollup(sessions) {
    var replayMs = 0;
    var withTrades = 0;
    var green = 0;
    var tradeCount = 0;
    var tradeWins = 0;
    var winsKnown = false;
    (sessions || []).forEach(function (session) {
      replayMs += readReplayMs(session);
      var facts = sessionTradeFacts(session);
      if (facts.hasTrades && facts.net != null) {
        withTrades += 1;
        if (facts.net > 0) green += 1;
      }
      if (facts.hasTrades && facts.wins != null && facts.count > 0) {
        winsKnown = true;
        tradeCount += facts.count;
        tradeWins += facts.wins;
      }
    });
    var sessionRate = withTrades ? green / withTrades : null;
    var tradeRate = winsKnown && tradeCount ? tradeWins / tradeCount : null;
    return {
      replayMs: replayMs,
      timeInvested: formatInvested(replayMs),
      sessionWinRate: sessionRate,
      sessionWin: formatWinPct(sessionRate),
      tradeWinRate: tradeRate,
      tradeWin: formatWinPct(tradeRate),
      sessionsWithTrades: withTrades,
      winningSessions: green,
      tradeCount: tradeCount,
      tradeWins: winsKnown ? tradeWins : null
    };
  }

  function sessionResults(session) {
    var facts = sessionTradeFacts(session);
    var evals = summarizeEvals(session ? [session] : []);
    var spend = spendBreakdownSessions(session ? [session] : []);
    return {
      name: session && session.name ? String(session.name) : "Replay",
      trades: facts.count,
      winRate: facts.winRate,
      net: facts.net == null ? 0 : facts.net,
      profitFactor: facts.profitFactor,
      spentEvals: spend.evals,
      spentActivations: spend.activations,
      spentTotal: spend.total,
      lost: evals.lost,
      passed: evals.passed,
      blown: evals.blown,
      passRate: evals.passRate,
      firms: evals.firms
    };
  }

  /* Funded-account payouts. Rules live on each plan in prop-firms.json.
     A withdrawal leaves the account in full. The trader receives the
     profit split. Winning days and consistency restart the next session
     after the payout date. */

  function defaultPayoutRaw() {
    return {
      minWinningDays: 5,
      winningDayMin: 150,
      split: 0.9,
      minPayout: 125,
      maxPayoutPct: 0.5,
      maxPayoutOf: "profit",
      buffer: "dd",
      retainBuffer: true,
      postPayoutMll: "lock-start",
      cycleProfitMin: 0.01
    };
  }

  function payoutDefined(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] != null && obj[key] !== "";
  }

  function resolveBuffer(value, maxLoss) {
    if (value == null || value === "" || value === 0 || value === "none") return 0;
    if (value === "dd") return Math.max(0, Number(maxLoss) || 0);
    if (value === "dd+100") return Math.max(0, (Number(maxLoss) || 0) + 100);
    var n = Number(value);
    return isFinite(n) && n > 0 ? n : 0;
  }

  function copyNumList(list) {
    if (!Array.isArray(list) || !list.length) return null;
    var out = [];
    list.forEach(function (item) {
      var n = Number(item);
      if (isFinite(n) && n > 0) out.push(n);
    });
    return out.length ? out : null;
  }

  function copyTiers(list) {
    if (!Array.isArray(list) || !list.length) return null;
    var out = [];
    list.forEach(function (tier) {
      if (!tier) return;
      var split = Number(tier.split);
      if (!isFinite(split) || split < 0) return;
      if (split > 1) split = 1;
      var upTo = tier.upTo == null || tier.upTo === "" ? null : Number(tier.upTo);
      if (upTo != null && (!isFinite(upTo) || upTo <= 0)) upTo = null;
      out.push({ upTo: upTo, split: split });
    });
    return out.length ? out : null;
  }

  function normalizePayoutRules(raw, account, sizeRaw) {
    var src = raw && typeof raw === "object" ? raw : defaultPayoutRaw();
    var acct = account || {};
    var size = Number(acct.accountSize) || 0;
    var maxLoss = Number(acct.maxDD);
    if (!isFinite(maxLoss) || maxLoss < 0) maxLoss = Number(acct.maxLoss) || 0;
    var by = {};
    if (src.bySize && size) by = src.bySize[String(size)] || src.bySize[size] || {};
    var over = sizeRaw && typeof sizeRaw === "object" ? sizeRaw : {};
    function pick(key, fallback) {
      if (payoutDefined(over, key)) return over[key];
      if (payoutDefined(by, key)) return by[key];
      if (payoutDefined(src, key)) return src[key];
      return fallback;
    }
    var split = Number(pick("split", 0.9));
    if (!isFinite(split) || split < 0) split = 0;
    if (split > 1) split = 1;
    var minWinning = Math.max(0, Math.round(Number(pick("minWinningDays", 0)) || 0));
    var minTrading = Math.max(0, Math.round(Number(pick("minTradingDays", 0)) || 0));
    var winMin = Number(pick("winningDayMin", 0));
    if (!isFinite(winMin) || winMin < 0) winMin = 0;
    var minPayout = Number(pick("minPayout", 0));
    if (!isFinite(minPayout) || minPayout < 0) minPayout = 0;
    var maxPayout = pick("maxPayout", null);
    maxPayout = maxPayout == null || maxPayout === "" ? null : Number(maxPayout);
    if (maxPayout != null && (!isFinite(maxPayout) || maxPayout <= 0)) maxPayout = null;
    var pct = Number(pick("maxPayoutPct", 0));
    if (!isFinite(pct) || pct <= 0) pct = 0;
    if (pct > 1) pct = 1;
    var consistency = pick("consistency", null);
    consistency = consistency == null || consistency === "" ? null : Number(consistency);
    if (consistency != null && (!isFinite(consistency) || consistency <= 0)) consistency = null;
    var cycleMin = Number(pick("cycleProfitMin", 0));
    if (!isFinite(cycleMin) || cycleMin < 0) cycleMin = 0;
    var cycleNext = pick("cycleProfitNext", null);
    cycleNext = cycleNext == null || cycleNext === "" ? null : Number(cycleNext);
    if (cycleNext != null && (!isFinite(cycleNext) || cycleNext < 0)) cycleNext = null;
    var cooldown = Math.max(0, Math.round(Number(pick("cooldownDays", 0)) || 0));
    var maxPayouts = pick("maxPayouts", null);
    maxPayouts = maxPayouts == null || maxPayouts === "" ? null : Math.round(Number(maxPayouts));
    if (maxPayouts != null && (!isFinite(maxPayouts) || maxPayouts <= 0)) maxPayouts = null;
    var perMonth = Math.max(0, Math.round(Number(pick("maxPerMonth", 0)) || 0));
    var postBuffer = Number(pick("postPayoutBuffer", 0));
    if (!isFinite(postBuffer) || postBuffer < 0) postBuffer = 0;
    var mode = pick("postPayoutMll", "lock-start") === "keep" ? "keep" : "lock-start";
    var dllMul = Number(pick("dllCapMultiplier", 0));
    if (!isFinite(dllMul) || dllMul < 1) dllMul = 0;
    var cushion = pick("cushion", 1);
    cushion = cushion == null || cushion === "" ? 1 : Number(cushion);
    if (!isFinite(cushion) || cushion < 0) cushion = 1;
    var caps = copyNumList(payoutDefined(over, "caps") ? over.caps : (payoutDefined(by, "caps") ? by.caps : src.caps));
    var tiers = copyTiers(payoutDefined(over, "splitTiers") ? over.splitTiers : (payoutDefined(by, "splitTiers") ? by.splitTiers : src.splitTiers));
    var byPay = copyNumList(payoutDefined(over, "consistencyByPayout") ? over.consistencyByPayout : (payoutDefined(by, "consistencyByPayout") ? by.consistencyByPayout : src.consistencyByPayout));
    return {
      minWinningDays: minWinning,
      winningDayMin: winMin,
      minTradingDays: minTrading,
      split: split,
      splitTiers: tiers,
      minPayout: roundMoney(minPayout),
      maxPayout: maxPayout == null ? null : roundMoney(maxPayout),
      maxPayoutPct: pct,
      maxPayoutOf: pick("maxPayoutOf", "profit") === "balance" ? "balance" : "profit",
      caps: caps,
      uncappedAfter: pick("uncappedAfter", false) === true,
      pctAfterCaps: pick("pctAfterCaps", false) === true,
      buffer: resolveBuffer(pick("buffer", 0), maxLoss),
      retainBuffer: pick("retainBuffer", false) === true,
      consistency: consistency,
      consistencyMode: pick("consistencyMode", "at-most") === "below" ? "below" : "at-most",
      consistencyByPayout: byPay,
      cycleProfitMin: roundMoney(cycleMin),
      cycleProfitNext: cycleNext == null ? null : roundMoney(cycleNext),
      firstProfitExempt: pick("firstProfitExempt", false) === true,
      cooldownDays: cooldown,
      maxPayouts: maxPayouts,
      maxPerMonth: perMonth,
      postPayoutMll: mode,
      postPayoutBuffer: roundMoney(postBuffer),
      dllCapMultiplier: dllMul,
      mustBeFlat: pick("mustBeFlat", false) === true,
      cushion: cushion
    };
  }

  function payoutDateKey(ms) {
    if (ms == null || ms === "" || !isFinite(Number(ms))) return "";
    if (time.sessionDayKey) return time.sessionDayKey(Number(ms));
    if (time.dateKey) return time.dateKey(Number(ms));
    return new Date(Number(ms)).toISOString().slice(0, 10);
  }

  /* Closed trades in the cursor's CME session, plus the open mark.
     A missing cursor is a new session with nothing booked yet. */
  function sessionDayPnl(trades, cursorTime, openPnl) {
    var key = payoutDateKey(cursorTime);
    if (!key) return 0;
    var sum = 0;
    (trades || []).forEach(function (trade) {
      if (!trade || payoutDateKey(trade.exitTime) !== key) return;
      sum += Number(trade.pnl) || 0;
    });
    var open = Number(openPnl) || 0;
    if (open) sum += open;
    return roundMoney(sum);
  }

  function payoutDaySpan(fromKey, toKey) {
    var am = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromKey || "");
    var bm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toKey || "");
    if (!am || !bm) return 0;
    var ad = Date.UTC(Number(am[1]), Number(am[2]) - 1, Number(am[3]));
    var bd = Date.UTC(Number(bm[1]), Number(bm[2]) - 1, Number(bm[3]));
    return Math.round((bd - ad) / 86400000);
  }

  function cycleBook(trades, cycleAt, openPnl, cursorTime) {
    var cycleKey = payoutDateKey(cycleAt);
    var days = {};
    var order = [];
    (trades || []).forEach(function (trade) {
      if (!trade) return;
      var key = payoutDateKey(trade.exitTime);
      if (!key || (cycleKey && key <= cycleKey)) return;
      if (days[key] == null) {
        days[key] = 0;
        order.push(key);
      }
      days[key] = roundMoney(days[key] + (Number(trade.pnl) || 0));
    });
    var open = Number(openPnl) || 0;
    if (open) {
      var cursorKey = payoutDateKey(cursorTime);
      if (cursorKey && (!cycleKey || cursorKey > cycleKey)) {
        if (days[cursorKey] == null) {
          days[cursorKey] = 0;
          order.push(cursorKey);
        }
        days[cursorKey] = roundMoney(days[cursorKey] + open);
      }
    }
    var profit = 0;
    var best = 0;
    order.forEach(function (key) {
      profit = roundMoney(profit + days[key]);
      if (days[key] > best) best = days[key];
    });
    return { days: days, order: order, profit: profit, best: roundMoney(best) };
  }

  function lifetimeGross(payouts) {
    var sum = 0;
    (payouts || []).forEach(function (payout) {
      var n = Number(payout && payout.gross);
      if (isFinite(n) && n > 0) sum += n;
    });
    return roundMoney(sum);
  }

  function traderNet(gross, already, rules) {
    var amount = roundMoney(Number(gross) || 0);
    if (!(amount > 0)) return 0;
    var tiers = rules && rules.splitTiers;
    if (!tiers || !tiers.length) return roundMoney(amount * (Number(rules && rules.split) || 0));
    var left = amount;
    var cursor = Math.max(0, Number(already) || 0);
    var net = 0;
    for (var i = 0; i < tiers.length && left > 0.001; i++) {
      var tier = tiers[i];
      var room = tier.upTo == null ? left : Math.max(0, roundMoney(tier.upTo - cursor));
      var take = Math.min(left, room);
      net += take * tier.split;
      left = roundMoney(left - take);
      cursor = roundMoney(cursor + take);
    }
    if (left > 0.001) net += left * (Number(rules.split) || 0);
    return roundMoney(net);
  }

  function splitSchedule(rules) {
    if (!rules || !rules.splitTiers || !rules.splitTiers.length) {
      return Math.round((Number(rules && rules.split) || 0) * 100) + "%";
    }
    var parts = [];
    rules.splitTiers.forEach(function (tier, index) {
      var pct = Math.round(tier.split * 100) + "%";
      if (tier.upTo != null && index < rules.splitTiers.length - 1) parts.push(pct + " up to " + wholeDollars(tier.upTo));
      else parts.push(pct);
    });
    return parts.join(", then ");
  }

  function nextPayoutFloor(rules, accountSize, currentFloor) {
    if (!rules || rules.postPayoutMll === "keep") return currentFloor == null ? null : roundMoney(currentFloor);
    return roundMoney((Number(accountSize) || 0) + (Number(rules.postPayoutBuffer) || 0));
  }

  function payoutRoom(rules, balance, accountSize, currentFloor) {
    var locks = !rules || rules.postPayoutMll !== "keep";
    var floorAfter = nextPayoutFloor(rules, accountSize, currentFloor);
    var stop = locks ? floorAfter : currentFloor;
    var cushion = rules && rules.cushion != null ? Number(rules.cushion) : 1;
    if (!isFinite(cushion) || cushion < 0) cushion = 1;
    var floorStop = stop == null ? 0 : roundMoney(Number(stop) + cushion);
    var retain = 0;
    if (rules && rules.retainBuffer && rules.buffer > 0) retain = roundMoney((Number(accountSize) || 0) + rules.buffer);
    var remain = Math.max(floorStop, retain);
    var room = roundMoney((Number(balance) || 0) - remain);
    if (room < 0) room = 0;
    return { room: room, floorAfter: floorAfter, locks: locks };
  }

  function payoutCap(rules, count, dailyLimit) {
    var hard = null;
    var pct = rules.maxPayoutPct > 0 ? rules.maxPayoutPct : 0;
    var caps = rules.caps;
    if (caps && caps.length && count < caps.length) {
      hard = caps[count];
      if (rules.pctAfterCaps) pct = 0;
    } else if (caps && caps.length && count >= caps.length && rules.uncappedAfter) {
      hard = null;
    } else if (rules.maxPayout != null) {
      hard = rules.maxPayout;
    }
    if (hard != null && rules.dllCapMultiplier > 1 && Number(dailyLimit) > 0) {
      hard = roundMoney(hard * rules.dllCapMultiplier);
    }
    return { hard: hard, pct: pct };
  }

  function quotePayout(state) {
    var src = state || {};
    var rules = normalizePayoutRules(src.rules, src, src.sizePayout);
    var funded = src.stage === "funded";
    var blown = src.status === "Blown" || src.failed === true;
    var balance = roundMoney(Number(src.balance) || 0);
    var accountSize = roundMoney(Number(src.accountSize) || 0);
    var profit = roundMoney(balance - accountSize);
    var payouts = Array.isArray(src.payouts) ? src.payouts : [];
    var count = payouts.length;
    var book = cycleBook(src.trades, src.payoutCycleAt, src.openPnl, src.cursorTime);
    var roomInfo = payoutRoom(rules, balance, accountSize, src.floor);
    var capInfo = payoutCap(rules, count, src.dailyLimit);
    var pctBase = rules.maxPayoutOf === "balance" ? Math.max(0, balance) : Math.max(0, profit);
    var maxAmt = roomInfo.room;
    if (capInfo.pct > 0) maxAmt = Math.min(maxAmt, roundMoney(pctBase * capInfo.pct));
    if (capInfo.hard != null) maxAmt = Math.min(maxAmt, capInfo.hard);
    if (maxAmt < 0) maxAmt = 0;
    maxAmt = roundMoney(maxAmt);
    var checks = [];
    var winningCount = 0;
    function add(id, label, pass, detail, need) {
      checks.push({ id: id, label: label, pass: !!pass, detail: detail, need: need || detail });
    }
    if (rules.minWinningDays > 0) {
      var wins = 0;
      book.order.forEach(function (key) {
        var day = book.days[key];
        if (rules.winningDayMin > 0) {
          if (day + 0.001 >= rules.winningDayMin) wins += 1;
        } else if (day > 0.001) wins += 1;
      });
      winningCount = wins;
      var winPass = wins >= rules.minWinningDays;
      var winWord = rules.winningDayMin > 0 ? " of " + wholeDollars(rules.winningDayMin) + "+" : "";
      var winLeft = Math.max(0, rules.minWinningDays - wins);
      add("winning", "Winning days", winPass, wins + "/" + rules.minWinningDays + winWord,
        winPass ? (wins + "/" + rules.minWinningDays + winWord) : ("Winning days " + wins + "/" + rules.minWinningDays + ". Need " + winLeft + " more day" + (winLeft === 1 ? "" : "s") + winWord + "."));
      checks[checks.length - 1].progress = Math.max(0, Math.min(1, wins / rules.minWinningDays));
    }
    if (rules.minTradingDays > 0) {
      var traded = book.order.length;
      var tradePass = traded >= rules.minTradingDays;
      var tradeLeft = Math.max(0, rules.minTradingDays - traded);
      add("trading", "Trading days", tradePass, traded + "/" + rules.minTradingDays,
        tradePass ? (traded + "/" + rules.minTradingDays) : ("Trading days " + traded + "/" + rules.minTradingDays + ". Need " + tradeLeft + " more."));
    }
    if (rules.buffer > 0) {
      var bufPass = profit + 0.001 >= rules.buffer;
      var bufLeft = Math.max(0, roundMoney(rules.buffer - Math.max(0, profit)));
      add("buffer", "Min profit / safety buffer", bufPass,
        "Profit " + money(Math.max(0, profit)) + " / " + money(rules.buffer),
        bufPass ? ("Safety buffer " + money(rules.buffer) + " met") : ("Safety buffer " + money(bufLeft) + " left."));
    }
    var cycleNeed = rules.cycleProfitMin;
    if (count > 0 && rules.cycleProfitNext != null) cycleNeed = rules.cycleProfitNext;
    var cycleExempt = count === 0 && rules.firstProfitExempt;
    if (cycleNeed > 0 || rules.cooldownDays > 0 || rules.maxPerMonth > 0) {
      var cyclePass = true;
      var cycleDetail = [];
      var cycleNeedText = "";
      if (cycleNeed > 0 && cycleExempt) cycleDetail.push("First payout");
      else if (cycleNeed > 0) {
        var profitPass = book.profit + 0.001 >= cycleNeed;
        cyclePass = profitPass;
        cycleDetail.push(money(book.profit) + " / " + money(cycleNeed));
        if (!profitPass) cycleNeedText = "Cycle profit " + money(book.profit) + ". Need " + money(cycleNeed) + ".";
      }
      if (rules.cooldownDays > 0) {
        if (!count) cycleDetail.push("No wait on the first payout");
        else {
          var span = payoutDaySpan(payoutDateKey(src.payoutCycleAt), payoutDateKey(src.cursorTime));
          if (span < 0) span = 0;
          var coolPass = span >= rules.cooldownDays;
          cyclePass = cyclePass && coolPass;
          cycleDetail.push(span + "/" + rules.cooldownDays + " days");
          if (!coolPass) cycleNeedText = (rules.cooldownDays - span) + " more day" + (rules.cooldownDays - span === 1 ? "" : "s") + " in the payout cooldown.";
        }
      }
      if (rules.maxPerMonth > 0) {
        var month = payoutDateKey(src.cursorTime).slice(0, 7);
        var used = 0;
        payouts.forEach(function (payout) {
          if (payoutDateKey(payout && payout.at).slice(0, 7) === month) used += 1;
        });
        var monthPass = !month || used < rules.maxPerMonth;
        cyclePass = cyclePass && monthPass;
        cycleDetail.push(used + "/" + rules.maxPerMonth + " this month");
        if (!monthPass) cycleNeedText = "Monthly payout limit is " + rules.maxPerMonth + ".";
      }
      add("cycle", "Cooldown / cycle", cyclePass, cycleDetail.join(" · ") || "Ready", cyclePass ? (cycleDetail.join(" · ") || "Ready") : cycleNeedText);
    }
    var capPct = rules.consistency;
    if (rules.consistencyByPayout && rules.consistencyByPayout.length) {
      capPct = rules.consistencyByPayout[Math.min(count, rules.consistencyByPayout.length - 1)];
    }
    if (capPct != null && capPct > 0) {
      var share = book.profit > 0 && book.best > 0 ? book.best / book.profit : null;
      var consPass = false;
      if (book.profit > 0 && share != null) {
        consPass = rules.consistencyMode === "below" ? share < capPct - 1e-9 : share <= capPct + 1e-9;
      }
      var shareLabel = share == null ? "—" : (share * 100).toFixed(0) + "%";
      var capLabel = Math.round(capPct * 100) + "%";
      add("consistency", "Consistency rule", consPass,
        "Best day " + shareLabel + " / " + capLabel,
        consPass ? ("Best day " + shareLabel + " / " + capLabel) : ("Best day is " + shareLabel + " of this cycle. Consistency limit is " + capLabel + "."));
    }
    if (rules.mustBeFlat) {
      var flat = src.open !== true;
      add("flat", "Flat", flat, flat ? "No open position" : "Position still open", flat ? "Flat" : "Close the open position before requesting a payout.");
    }
    var minPass = maxAmt + 0.001 >= Math.max(rules.minPayout, 0.01);
    add("min", "Min payout", minPass,
      money(rules.minPayout) + " min · " + money(maxAmt) + " available",
      minPass ? (money(rules.minPayout) + " minimum met") : ("Minimum payout is " + money(rules.minPayout) + ". Max withdrawable now is " + money(maxAmt) + "."));
    if (rules.maxPayouts != null) {
      var countPass = count < rules.maxPayouts;
      add("count", "Payout limit", countPass, count + "/" + rules.maxPayouts,
        countPass ? (count + "/" + rules.maxPayouts) : ("This account allows " + rules.maxPayouts + " payouts."));
    }
    var block = "";
    if (!funded) block = "Available once funded";
    else if (blown) block = "Drawdown breached.";
    else {
      for (var i = 0; i < checks.length; i++) {
        if (!checks[i].pass) {
          block = checks[i].need;
          break;
        }
      }
    }
    var eligible = funded && !blown && !block;
    var requested = num(src.amount);
    if (requested == null || requested < 0) requested = 0;
    requested = roundMoney(requested);
    var netToYou = requested > 0 ? traderNet(requested, lifetimeGross(payouts), rules) : 0;
    var effective = requested > 0 ? roundMoney(netToYou / requested) : rules.split;
    return {
      funded: funded,
      eligible: eligible,
      block: block,
      rules: rules,
      balance: balance,
      availableProfit: profit,
      maxWithdrawable: maxAmt,
      minPayout: rules.minPayout,
      floorAfter: roomInfo.floorAfter,
      locksMll: roomInfo.locks,
      split: rules.split,
      splitLabel: splitSchedule(rules),
      effectiveSplit: effective,
      requested: requested,
      netToYou: netToYou,
      balanceAfter: roundMoney(balance - requested),
      checks: checks,
      winningDays: winningCount,
      cycleProfit: book.profit,
      payoutCount: count
    };
  }

  function payoutAmountIssue(amount, quote) {
    if (!quote || !quote.funded) return quote && quote.block ? quote.block : "Available once funded";
    if (quote.block && !quote.eligible) return quote.block;
    var n = Number(amount);
    if (!isFinite(n) || n <= 0) return "Enter a payout amount.";
    n = roundMoney(n);
    var minPay = Math.max(Number(quote.minPayout) || 0, 0.01);
    if (n + 0.001 < minPay) return "Minimum payout is " + money(minPay) + ".";
    if (n > Number(quote.maxWithdrawable) + 0.001) return "Maximum withdrawable now is " + money(quote.maxWithdrawable) + ".";
    return "";
  }

  function commitPayout(state) {
    var quote = quotePayout(state || {});
    var issue = payoutAmountIssue(state && state.amount, quote);
    if (issue) return { ok: false, reason: issue, quote: quote };
    var gross = roundMoney(Number(state.amount));
    var payouts = Array.isArray(state.payouts) ? state.payouts.slice() : [];
    var net = traderNet(gross, lifetimeGross(payouts), quote.rules);
    var balanceAfter = roundMoney(quote.balance - gross);
    var record = {
      at: state.cursorTime == null || state.cursorTime === "" || !isFinite(Number(state.cursorTime)) ? null : Number(state.cursorTime),
      cursor: state.cursor == null || state.cursor === "" || !isFinite(Number(state.cursor)) ? null : Number(state.cursor),
      gross: gross,
      split: gross > 0 ? roundMoney(net / gross) : quote.rules.split,
      net: net,
      balanceAfter: balanceAfter,
      floorAfter: quote.floorAfter,
      locked: quote.locksMll === true
    };
    payouts.push(record);
    var withdrawn = roundMoney((Number(state.withdrawn) || 0) + gross);
    return {
      ok: true,
      reason: "",
      quote: quote,
      payout: record,
      payouts: payouts,
      withdrawn: withdrawn,
      payoutCycleAt: record.at,
      payoutCycleIndex: record.cursor,
      mllLock: quote.locksMll ? quote.floorAfter : (state.mllLock == null || state.mllLock === "" || !isFinite(Number(state.mllLock)) ? null : roundMoney(Number(state.mllLock))),
      mllFrozen: quote.locksMll ? true : state.mllFrozen === true,
      balanceAfter: balanceAfter,
      floorAfter: quote.floorAfter
    };
  }

  function attemptNumber(trade) {
    if (!trade || trade.attempt == null || trade.attempt === "") return 0;
    var n = Number(trade.attempt);
    return isFinite(n) ? n : 0;
  }

  /* Trades stored on the session, limited to one account. Account 0 is the
     single book used before an eval account is selected, so it keeps every
     trade. A numbered account keeps only trades tagged with that attempt,
     including attempts that synced back as numeric strings. */
  function tradesForAccount(trades, account) {
    var list = Array.isArray(trades) ? trades : [];
    var n = account == null || account === "" ? 0 : Number(account);
    if (!isFinite(n) || n === 0) {
      var all = [];
      for (var i = 0; i < list.length; i++) if (list[i]) all.push(list[i]);
      return all;
    }
    var out = [];
    for (var j = 0; j < list.length; j++) {
      if (list[j] && attemptNumber(list[j]) === n) out.push(list[j]);
    }
    return out;
  }

  function finiteOrNull(value) {
    if (value == null || value === "") return null;
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  function markRevealed(index, time, cursor, revealedTime) {
    if (index != null) return index <= cursor;
    if (time != null && revealedTime != null && isFinite(Number(time))) return Number(time) <= revealedTime;
    return false;
  }

  /* Entry and exit marks for the selected account, built only from trade
     records. A mark is omitted when its bar is still past the replay cursor. */
  function tradeMarks(trades, account, cursor, revealedTime) {
    var owned = tradesForAccount(trades, account);
    var hasCursor = cursor != null && cursor !== "" && isFinite(Number(cursor));
    var end = hasCursor ? Number(cursor) : Infinity;
    var revealedAt = revealedTime != null && isFinite(Number(revealedTime)) ? Number(revealedTime) : null;
    var marks = [];
    for (var i = 0; i < owned.length; i++) {
      var trade = owned[i];
      var entryIndex = finiteOrNull(trade.entryIndex);
      var exitIndex = finiteOrNull(trade.exitIndex);
      var entryOn = markRevealed(entryIndex, trade.entryTime, end, revealedAt);
      var exitOn = markRevealed(exitIndex, trade.exitTime, end, revealedAt);
      if (exitIndex == null && (trade.exit == null || trade.exit === "")) exitOn = false;
      if (!entryOn && !exitOn) continue;
      var pnl = Number(trade.pnl);
      var qty = finiteOrNull(trade.contracts);
      marks.push({
        id: trade.id == null ? "" : String(trade.id),
        side: trade.side === "short" ? "short" : "long",
        contracts: qty != null && qty > 0 ? qty : 1,
        entry: entryOn ? finiteOrNull(trade.entry) : null,
        exit: exitOn ? finiteOrNull(trade.exit) : null,
        entryTime: entryOn && trade.entryTime != null ? trade.entryTime : null,
        exitTime: exitOn && trade.exitTime != null ? trade.exitTime : null,
        entryIndex: entryOn ? entryIndex : null,
        exitIndex: exitOn ? exitIndex : null,
        pnl: isFinite(pnl) ? pnl : 0,
        win: pnl > 0,
        loss: pnl < 0
      });
    }
    return marks;
  }

  function payoutsReceived(accounts) {
    var sum = 0;
    (accounts || []).forEach(function (acct) {
      (acct && acct.payouts || []).forEach(function (payout) {
        var n = Number(payout && payout.net);
        if (isFinite(n) && n > 0) sum += n;
      });
    });
    return roundMoney(sum);
  }

  function roiSummary(accounts) {
    var spend = spendBreakdown(accounts);
    var received = payoutsReceived(accounts);
    return {
      payouts: received,
      spending: spend.total,
      evals: spend.evals,
      activations: spend.activations,
      net: roundMoney(received - spend.total)
    };
  }

  function money(value) {
    if (value == null || !isFinite(value)) return "—";
    var sign = value < 0 ? "-" : "";
    return sign + "$" + Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  return {
    TIMEFRAMES: TIMEFRAMES,
    INSTRUMENTS: INSTRUMENTS,
    FILL_NOTE: FILL_NOTE,
    roundMoney: roundMoney,
    timeframeMs: timeframeMs,
    stepFitsBase: stepFitsBase,
    createState: createState,
    queueMarket: queueMarket,
    openMarket: openMarket,
    bracketPrices: bracketPrices,
    advance: advance,
    closeManual: closeManual,
    applyMarket: applyMarket,
    extendAggregate: extendAggregate,
    trimAggregate: trimAggregate,
    breakeven: breakeven,
    setStop: setStop,
    setTarget: setTarget,
    unrealized: unrealized,
    aggregate: aggregate,
    stepCursor: stepCursor,
    stepCursorBack: stepCursorBack,
    indexAtOrAfter: indexAtOrAfter,
    sessionKey: sessionKey,
    vwapAnchorKey: vwapAnchorKey,
    vwapPush: vwapPush,
    ema: ema,
    sma: sma,
    atr: atr,
    keltner: keltner,
    bollinger: bollinger,
    rsi: rsi,
    macd: macd,
    dmi: dmi,
    makeIndicator: makeIndicator,
    summarize: summarize,
    PROP_FIRMS: PROP_FIRMS,
    PROP_PLANS: PROP_PLANS,
    propPlan: propPlan,
    copyPlan: copyPlan,
    defaultProp: defaultProp,
    evaluateProp: evaluateProp,
    summarizeEvals: summarizeEvals,
    mapEvalDrawdown: mapEvalDrawdown,
    catalogFieldLocks: catalogFieldLocks,
    planChooserVisible: planChooserVisible,
    datePickerOnInput: datePickerOnInput,
    parseEvalConsistency: parseEvalConsistency,
    accountSpend: accountSpend,
    spendBreakdown: spendBreakdown,
    spendBreakdownSessions: spendBreakdownSessions,
    normalizePayoutRules: normalizePayoutRules,
    sessionDayPnl: sessionDayPnl,
    quotePayout: quotePayout,
    payoutAmountIssue: payoutAmountIssue,
    commitPayout: commitPayout,
    payoutsReceived: payoutsReceived,
    tradesForAccount: tradesForAccount,
    tradeMarks: tradeMarks,
    roiSummary: roiSummary,
    contractLimit: contractLimit,
    money: money,
    sessionListBucket: sessionListBucket,
    normalizeHomeFilter: normalizeHomeFilter,
    sessionMatchesHomeFilter: sessionMatchesHomeFilter,
    readReplayMs: readReplayMs,
    formatInvested: formatInvested,
    formatWinPct: formatWinPct,
    accrueReplayMs: accrueReplayMs,
    homeRollup: homeRollup,
    sessionResults: sessionResults
  };
});
