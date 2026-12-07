/* Replay simulation. Pure functions: no DOM, no storage, no network.
   Market orders fill at the next bar's open. Stops and targets are
   checked on each underlying bar. If one bar touches both, the stop
   fills. A stop that gaps through fills at the open. */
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

  var FILL_NOTE = "Buy and Sell fill at the next bar's open. Play and Step move one chart candle. If a bar touches both the stop and the target, the stop fills. If a bar opens through the stop, the fill is the open. A manual close fills at the current bar's close.";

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
    var entry = bar.o;
    var prices = bracketPrices(order.side, entry, order, state.pointValue);
    state.position = {
      id: order.id,
      side: order.side,
      contracts: order.contracts,
      entry: entry,
      stop: prices.stop,
      target: prices.target,
      entryTime: bar.t,
      entryIndex: index,
      pointValue: state.pointValue,
      commission: state.commission
    };
    state.pending = null;
    return { type: "fill", position: state.position };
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
    createState: createState,
    queueMarket: queueMarket,
    bracketPrices: bracketPrices,
    advance: advance,
    closeManual: closeManual,
    breakeven: breakeven,
    setStop: setStop,
    setTarget: setTarget,
    unrealized: unrealized,
    aggregate: aggregate,
    stepCursor: stepCursor,
    indexAtOrAfter: indexAtOrAfter,
    sessionKey: sessionKey,
    vwapPush: vwapPush,
    summarize: summarize,
    money: money
  };
});
