/* Node checks for the CSV parsers, fill rules, and journal adapter. */
"use strict";

var assert = require("assert");
var time = require("./time.js");
var parse = require("./parsers.js");
var engine = require("./engine.js");
var journal = require("./journal-adapter.js");
var pine = require("./pine.js");

var failures = 0;

var pending = [];

function check(name, fn) {
  try {
    var result = fn();
    if (result && typeof result.then === "function") {
      pending.push(result.then(function () {
        console.log("ok  " + name);
      }, function (err) {
        failures++;
        console.error("FAIL " + name);
        console.error(err && err.stack ? err.stack : err);
      }));
      return;
    }
    console.log("ok  " + name);
  } catch (err) {
    failures++;
    console.error("FAIL " + name);
    console.error(err && err.stack ? err.stack : err);
  }
}

check("eastern clock", function () {
  var winter = time.etWallToUtcMs(2024, 1, 2, 9, 30, 0);
  assert.strictEqual(winter, Date.UTC(2024, 0, 2, 14, 30, 0));
  assert.strictEqual(time.formatEt(winter), "2024-01-02 09:30");
  var summer = time.etWallToUtcMs(2024, 7, 2, 9, 30, 0);
  assert.strictEqual(summer, Date.UTC(2024, 6, 2, 13, 30, 0));
  assert.strictEqual(time.formatEt(summer), "2024-07-02 09:30");
  assert.strictEqual(time.chartTime(winter), Math.floor(Date.UTC(2024, 0, 2, 9, 30) / 1000));
  assert.strictEqual(time.chartTimeToUtc(time.chartTime(winter)), winter);
  assert.strictEqual(time.chartTimeToUtc(time.chartTime(summer)), summer);
  assert.strictEqual(time.rthUtc(2024, 1, 2), winter);
  assert.strictEqual(time.globexUtc(2024, 1, 2), time.etWallToUtcMs(2024, 1, 1, 18, 0, 0));
  assert.strictEqual(time.zone(), "ET");
  time.setZone("CT");
  assert.strictEqual(time.formatActive(winter), "2024-01-02 08:30");
  assert.strictEqual(time.formatClock(winter), "2024-01-02 08:30 CT");
  assert.strictEqual(time.zoneName(), "US Central");
  assert.strictEqual(time.zoneIana(), "America/Chicago");
  time.setZone("PT");
  assert.strictEqual(time.formatActive(winter), "2024-01-02 06:30");
  assert.strictEqual(time.formatClock(summer), "2024-07-02 06:30 PT");
  assert.strictEqual(time.chartTime(winter), Math.floor(Date.UTC(2024, 0, 2, 6, 30) / 1000));
  assert.strictEqual(time.chartTimeToUtc(time.chartTime(summer)), summer);
  assert.strictEqual(time.formatEt(winter), "2024-01-02 09:30");
  time.setZone("ET");
  assert.strictEqual(time.chartTime(winter), Math.floor(Date.UTC(2024, 0, 2, 9, 30) / 1000));
  assert.strictEqual(time.chartTimeToUtc(time.chartTime(winter)), winter);
});

check("databento ISO and symbol filter", function () {
  var csv = [
    "ts_event,open,high,low,close,volume,symbol",
    "2024-01-02T14:30:00.000000000Z,21000.00,21010.50,20990.25,21005.00,1200,MNQH4",
    "2024-01-02T14:31:00.000000000Z,21005.00,21012.00,21001.00,21008.00,800,MNQH4",
    "2024-01-02T14:30:00.000000000Z,5000.00,5002.00,4998.00,5001.00,100,MESH4"
  ].join("\n");
  var pending = parse.parse(csv, {});
  assert.strictEqual(pending.ok, true);
  assert.strictEqual(pending.format, "databento");
  assert.strictEqual(pending.needsSymbol, true);
  assert.strictEqual(pending.bars.length, 0);
  assert.strictEqual(pending.symbols.length, 2);
  var mnq = parse.parse(csv, { symbol: "MNQH4" });
  assert.strictEqual(mnq.bars.length, 2);
  assert.strictEqual(mnq.bars[0].t, Date.UTC(2024, 0, 2, 14, 30, 0));
  assert.strictEqual(mnq.bars[0].o, 21000);
  assert.strictEqual(mnq.bars[0].h, 21010.5);
  assert.strictEqual(mnq.bars[0].v, 1200);
  assert.strictEqual(mnq.bars[1].c, 21008);
});

check("databento front-month stitch drops spreads", function () {
  var csv = [
    "ts_event,open,high,low,close,volume,symbol",
    "2024-01-02T14:30:00.000000000Z,21000,21010,20990,21005,100,MNQH5",
    "2024-01-02T14:31:00.000000000Z,21005,21012,21001,21008,100,MNQH5",
    "2024-01-02T14:30:00.000000000Z,20000,20010,19990,20005,50,MNQM5",
    "2024-01-02T14:31:00.000000000Z,20005,20012,20001,20008,50,MNQM5",
    "2024-01-02T14:32:00.000000000Z,100,101,99,100,9999,MNQH5-MNQM5",
    "2024-01-03T14:30:00.000000000Z,21100,21110,21090,21105,10,MNQH5",
    "2024-01-03T14:30:00.000000000Z,20100,20120,20090,20110,500,MNQM5"
  ].join("\n");
  var stitched = parse.parse(csv, {});
  assert.strictEqual(stitched.ok, true);
  assert.strictEqual(stitched.needsSymbol, false);
  assert.strictEqual(stitched.stitched, true);
  assert.strictEqual(stitched.symbols.length, 1);
  assert.strictEqual(stitched.symbols[0].symbol, "MNQ");
  assert.strictEqual(stitched.bars.length, 3);
  assert.strictEqual(stitched.bars[0].o, 21000);
  assert.strictEqual(stitched.bars[1].c, 21008);
  assert.strictEqual(stitched.bars[2].o, 20100);
  assert.strictEqual(stitched.bars[2].v, 500);
  var picked = parse.parse(csv, { symbol: "MNQM5" });
  assert.strictEqual(picked.ok, true);
  assert.strictEqual(picked.stitched, undefined);
  assert.strictEqual(picked.bars.length, 3);
  assert.strictEqual(picked.bars[0].o, 20000);
  assert.strictEqual(picked.bars[2].o, 20100);
  var mixed = [
    "ts_event,open,high,low,close,volume,symbol",
    "2024-01-02T14:30:00.000000000Z,21000,21010,20990,21005,100,MNQH5",
    "2024-01-02T14:30:00.000000000Z,5000,5002,4998,5001,80,MESH5",
    "2024-01-02T14:31:00.000000000Z,1,2,1,1,9000,MNQH5-MNQM5"
  ].join("\n");
  var pending = parse.parse(mixed, {});
  assert.strictEqual(pending.needsSymbol, true);
  assert.strictEqual(pending.bars.length, 0);
  assert.strictEqual(pending.symbols.length, 2);
  assert.strictEqual(pending.symbols[0].symbol, "MNQH5");
  assert.strictEqual(pending.symbols[1].symbol, "MESH5");
  var one = [
    "ts_event,open,high,low,close,volume,symbol",
    "2024-01-02T14:30:00.000000000Z,21000,21010,20990,21005,100,MNQH5",
    "2024-01-02T14:31:00.000000000Z,21005,21012,21001,21008,80,MNQH5",
    "2024-01-02T14:32:00.000000000Z,1,2,1,1,50,MNQH5-MNQM5"
  ].join("\n");
  var single = parse.parse(one, {});
  assert.strictEqual(single.ok, true);
  assert.strictEqual(single.needsSymbol, false);
  assert.strictEqual(single.symbols[0].symbol, "MNQH5");
  assert.strictEqual(single.bars.length, 2);
  assert.strictEqual(single.bars[1].c, 21008);
});

check("databento nanoseconds and 1e9 prices", function () {
  var csv = [
    "ts_event,rtype,publisher_id,instrument_id,open,high,low,close,volume,symbol",
    "1704205800000000000,33,1,1,21000000000000,21010000000000,20990000000000,21005000000000,100,MNQH4",
    "1704205860000000000,33,1,1,21005000000000,21012000000000,21001000000000,21008000000000,80,MNQH4"
  ].join("\n");
  var result = parse.parse(csv, { symbol: "MNQH4" });
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.scaledPrices, true);
  assert.strictEqual(result.bars.length, 2);
  assert.strictEqual(result.bars[0].o, 21000);
  assert.strictEqual(result.bars[0].c, 21005);
  assert.strictEqual(result.bars[0].t, 1704205800000);
  assert.ok(result.bars[0].o < 1e6);
});

check("tradingview unix export", function () {
  var csv = [
    "time,open,high,low,close,Volume",
    "1704205800,21000,21010,20990,21005,500",
    "1704205860,21005,21012,21001,21008,400"
  ].join("\n");
  var result = parse.parse(csv, {});
  assert.strictEqual(result.format, "tradingview");
  assert.strictEqual(result.scaledPrices, false);
  assert.strictEqual(result.bars.length, 2);
  assert.strictEqual(result.bars[0].t, 1704205800000);
  assert.strictEqual(result.bars[0].v, 500);
  assert.strictEqual(result.bars[1].h, 21012);
});

check("ninjatrader semicolon export", function () {
  var csv = [
    "20240102 093000;21000;21010;20990;21005;500",
    "20240102 093100;21005;21015;21002;21012;450"
  ].join("\n");
  var result = parse.parse(csv, {});
  assert.strictEqual(result.format, "ninjatrader");
  assert.strictEqual(result.bars.length, 2);
  assert.strictEqual(result.bars[0].t, Date.UTC(2024, 0, 2, 14, 30, 0));
  assert.strictEqual(result.bars[0].o, 21000);
  assert.strictEqual(result.bars[1].c, 21012);
  assert.strictEqual(result.bars[1].v, 450);
  var headed = "Date;Open;High;Low;Close;Volume\n" + csv;
  var again = parse.parse(headed, {});
  assert.strictEqual(again.format, "ninjatrader");
  assert.strictEqual(again.bars.length, 2);
});

check("generic column mapping", function () {
  var csv = [
    "When,Foo,Up,Down,Last,Qty",
    "2024-01-02 09:30,100,101,99,100.5,10",
    "2024-01-02 09:31,100.5,102,100,101.25,12"
  ].join("\n");
  var unmapped = parse.parse(csv, {});
  assert.strictEqual(unmapped.needsMapping, true);
  assert.ok(unmapped.headers.indexOf("when") !== -1);
  var mapped = parse.parse(csv, {
    mapping: { time: "When", open: "Foo", high: "Up", low: "Down", close: "Last", volume: "Qty" }
  });
  assert.strictEqual(mapped.ok, true);
  assert.strictEqual(mapped.format, "generic");
  assert.strictEqual(mapped.bars.length, 2);
  assert.strictEqual(mapped.bars[0].t, time.etWallToUtcMs(2024, 1, 2, 9, 30, 0));
  assert.strictEqual(mapped.bars[0].o, 100);
  assert.strictEqual(mapped.bars[1].c, 101.25);
  assert.strictEqual(mapped.bars[1].v, 12);
});

check("alias headers and quoted commas", function () {
  var csv = [
    "Date,Open,High,Low,Close,Volume",
    "\"2024-01-02 09:30\",\"1,000.5\",1001,999,1000.25,8"
  ].join("\n");
  var result = parse.parse(csv, {});
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.bars.length, 1);
  assert.strictEqual(result.bars[0].o, 1000.5);
  assert.strictEqual(result.bars[0].c, 1000.25);
});

check("many ninja rows stay ordered", function () {
  var lines = [];
  for (var i = 0; i < 5000; i++) {
    var minute = i % 60;
    var hour = 9 + Math.floor(i / 60);
    var hh = hour < 10 ? "0" + hour : String(hour);
    var mm = minute < 10 ? "0" + minute : String(minute);
    var px = 21000 + (i % 7);
    lines.push("20240102 " + hh + mm + "00;" + px + ";" + (px + 2) + ";" + (px - 2) + ";" + (px + 1) + ";" + (100 + i));
  }
  var result = parse.parse(lines.join("\n"), {});
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.bars.length, 5000);
  assert.ok(result.bars[1].t > result.bars[0].t);
  assert.strictEqual(result.bars[0].v, 100);
  assert.strictEqual(result.bars[4999].v, 5099);
});

function bar(t, o, h, l, c) {
  return { t: t, o: o, h: h, l: l, c: c, v: 1 };
}

check("market click fills at the current close", function () {
  var t0 = Date.UTC(2024, 0, 2, 14, 30);
  var bars = [bar(t0, 100, 110, 90, 105), bar(t0 + 60000, 102, 104, 101, 103)];
  var state = engine.createState({ pointValue: 2, commission: 0 });
  var fill = engine.openMarket(state, bars[0], 0, { side: "long", contracts: 1, riskMode: "points", stopDist: 10, targetDist: 20 });
  assert.strictEqual(fill.type, "fill");
  assert.strictEqual(state.position.entry, 105);
  assert.strictEqual(state.position.entryIndex, 0);
  assert.strictEqual(state.position.stop, 95);
  assert.strictEqual(state.position.target, 125);
  assert.strictEqual(state.pending, null);
  assert.strictEqual(state.trades.length, 0);
  var flat = engine.applyMarket(state, bars[0], 0, { side: "short", contracts: 1 });
  assert.strictEqual(flat.type, "close");
  assert.strictEqual(state.position, null);
  assert.strictEqual(state.trades[0].exit, 105);
});

check("market fill is the next bar open", function () {
  var t0 = Date.UTC(2024, 0, 2, 14, 30);
  var bars = [bar(t0, 100, 101, 99, 100.5), bar(t0 + 60000, 102, 104, 101, 103)];
  var state = engine.createState({ pointValue: 2, commission: 0 });
  engine.queueMarket(state, { side: "long", contracts: 2, riskMode: "points", stopDist: 10, targetDist: 20 });
  var step = engine.advance(state, bars, 0, 1);
  assert.strictEqual(step.events[0].type, "fill");
  assert.strictEqual(state.position.entry, 102);
  assert.strictEqual(state.position.stop, 92);
  assert.strictEqual(state.position.target, 122);
  assert.strictEqual(state.position.contracts, 2);
  assert.strictEqual(state.trades.length, 0);
});

check("stop fills before target on the same bar", function () {
  var t0 = Date.UTC(2024, 0, 2, 14, 30);
  var bars = [bar(t0, 100, 100, 100, 100), bar(t0 + 60000, 100, 110, 90, 100)];
  var state = engine.createState({ pointValue: 2, commission: 0.5 });
  engine.queueMarket(state, { id: "both", side: "long", contracts: 1, riskMode: "points", stopDist: 5, targetDist: 5 });
  engine.advance(state, bars, 0, 1);
  assert.strictEqual(state.position, null);
  assert.strictEqual(state.trades.length, 1);
  assert.strictEqual(state.trades[0].reason, "stop");
  assert.strictEqual(state.trades[0].exit, 95);
  assert.strictEqual(state.trades[0].gross, -10);
  assert.strictEqual(state.trades[0].pnl, -11);
  var shortState = engine.createState({ pointValue: 2, commission: 0 });
  engine.queueMarket(shortState, { side: "short", contracts: 1, riskMode: "points", stopDist: 5, targetDist: 5 });
  engine.advance(shortState, bars, 0, 1);
  assert.strictEqual(shortState.trades[0].reason, "stop");
  assert.strictEqual(shortState.trades[0].exit, 105);
});

check("gap through the stop fills at the open", function () {
  var t0 = Date.UTC(2024, 0, 2, 14, 30);
  var bars = [
    bar(t0, 100, 100, 100, 100),
    bar(t0 + 60000, 100, 101, 99, 100),
    bar(t0 + 120000, 80, 85, 78, 82)
  ];
  var state = engine.createState({ pointValue: 2, commission: 0 });
  engine.queueMarket(state, { side: "long", contracts: 1, riskMode: "points", stopDist: 10, targetDist: 30 });
  engine.advance(state, bars, 0, 2);
  assert.strictEqual(state.trades.length, 1);
  assert.strictEqual(state.trades[0].reason, "stop");
  assert.strictEqual(state.trades[0].exit, 80);
  assert.strictEqual(state.trades[0].entry, 100);
});

check("dollars convert using point value and contracts", function () {
  var prices = engine.bracketPrices("long", 100, {
    side: "long", contracts: 2, riskMode: "dollars", stopDist: 40, targetDist: 80
  }, 2);
  assert.strictEqual(prices.stop, 90);
  assert.strictEqual(prices.target, 120);
});

check("manual close, breakeven, and aggregation", function () {
  var base = 1700000000000;
  base = Math.floor(base / 300000) * 300000;
  var bars = [];
  for (var i = 0; i < 6; i++) {
    var px = 50 + i;
    bars.push(bar(base + i * 60000, px, px + 2, px - 1, px + 1));
  }
  var state = engine.createState({ pointValue: 5, commission: 1 });
  engine.queueMarket(state, { side: "long", contracts: 1, riskMode: "points", stopDist: 20, targetDist: 40 });
  engine.advance(state, bars, 0, 1);
  assert.strictEqual(state.position.entry, bars[1].o);
  assert.strictEqual(engine.breakeven(state), true);
  assert.strictEqual(state.position.stop, state.position.entry);
  var closed = engine.closeManual(state, bars[1], 1);
  assert.strictEqual(closed.trade.reason, "manual");
  assert.strictEqual(closed.trade.exit, bars[1].c);
  assert.strictEqual(closed.trade.pnl, engine.roundMoney((bars[1].c - bars[1].o) * 5 - 2));
  var candles = engine.aggregate(bars, 0, 4, 300000);
  assert.strictEqual(candles.length, 1);
  assert.strictEqual(candles[0].o, bars[0].o);
  assert.strictEqual(candles[0].c, bars[4].c);
  assert.strictEqual(candles[0].h, bars[4].h);
  assert.strictEqual(candles[0].l, bars[0].l);
  assert.strictEqual(candles[0].v, 5);
  assert.strictEqual(engine.stepCursor(bars, 0, 300000), 4);
  assert.strictEqual(engine.stepCursor(bars, 4, 300000), 5);
  assert.strictEqual(engine.stepCursorBack(bars, 0, 300000), 0);
  assert.strictEqual(engine.stepCursorBack(bars, 4, 300000), 0);
  assert.strictEqual(engine.stepCursorBack(bars, 5, 300000), 4);
  assert.strictEqual(engine.stepCursorBack(bars, 2, 60000), 1);
});

check("replay step can walk inside a higher chart bucket", function () {
  var base = Math.floor(Date.UTC(2024, 0, 2, 14, 30) / 900000) * 900000;
  var bars = [];
  for (var i = 0; i < 4; i++) {
    bars.push(bar(base + i * 60000, 100 + i, 110 + i, 90 - i, 105 + i));
    bars[i].v = 10 + i;
  }
  var partial = engine.aggregate(bars, 0, 2, 900000);
  assert.strictEqual(partial.length, 1);
  assert.strictEqual(partial[0].o, bars[0].o);
  assert.strictEqual(partial[0].h, bars[2].h);
  assert.strictEqual(partial[0].l, bars[2].l);
  assert.strictEqual(partial[0].c, bars[2].c);
  assert.strictEqual(partial[0].v, 33);
  assert.strictEqual(engine.stepCursor(bars, 0, 60000), 1);
  assert.strictEqual(engine.stepCursor(bars, 1, 60000), 2);
  assert.strictEqual(engine.stepCursorBack(bars, 2, 60000), 1);
  assert.strictEqual(engine.stepCursor(bars, 0, 900000), 3);
  assert.strictEqual(engine.stepFitsBase("1m", 60000), true);
  assert.strictEqual(engine.stepFitsBase("1m", 300000), false);
  assert.strictEqual(engine.stepFitsBase("2m", 300000), false);
  assert.strictEqual(engine.stepFitsBase("5m", 300000), true);
  assert.strictEqual(engine.stepFitsBase("15m", null), true);
});

check("buy then sell of the same size flattens", function () {
  var t0 = Date.UTC(2024, 0, 2, 14, 30);
  var bars = [bar(t0, 100, 101, 99, 100), bar(t0 + 60000, 102, 106, 101, 104)];
  var state = engine.createState({ pointValue: 2, commission: 0 });
  engine.queueMarket(state, { side: "long", contracts: 1, riskMode: "points", stopDist: 10, targetDist: 20 });
  engine.advance(state, bars, 0, 1);
  assert.strictEqual(state.position.side, "long");
  assert.strictEqual(state.position.contracts, 1);
  var closed = engine.applyMarket(state, bars[1], 1, { side: "short", contracts: 1 });
  assert.strictEqual(closed.type, "close");
  assert.strictEqual(state.position, null);
  assert.strictEqual(state.trades.length, 1);
  assert.strictEqual(state.trades[0].side, "long");
  assert.strictEqual(state.trades[0].contracts, 1);
  assert.strictEqual(state.trades[0].exit, 104);
  var again = engine.createState({ pointValue: 2, commission: 0 });
  engine.queueMarket(again, { side: "short", contracts: 1, riskMode: "points", stopDist: 10, targetDist: 20 });
  engine.advance(again, bars, 0, 1);
  var flat = engine.applyMarket(again, bars[1], 1, { side: "long", contracts: 1 });
  assert.strictEqual(flat.type, "close");
  assert.strictEqual(again.position, null);
  assert.strictEqual(again.trades[0].side, "short");
});

check("scale in, scale out, and flip only when larger", function () {
  var t0 = Date.UTC(2024, 0, 2, 14, 30);
  var bars = [bar(t0, 100, 101, 99, 100), bar(t0 + 60000, 102, 106, 101, 104)];
  var state = engine.createState({ pointValue: 2, commission: 0 });
  engine.queueMarket(state, { side: "long", contracts: 1, riskMode: "points", stopDist: 50, targetDist: 50 });
  engine.advance(state, bars, 0, 1);
  engine.applyMarket(state, bars[1], 1, { side: "long", contracts: 1 });
  assert.strictEqual(state.position.side, "long");
  assert.strictEqual(state.position.contracts, 2);
  assert.strictEqual(state.position.entry, 103);
  assert.strictEqual(state.trades.length, 0);
  engine.applyMarket(state, bars[1], 1, { side: "short", contracts: 1 });
  assert.strictEqual(state.position.side, "long");
  assert.strictEqual(state.position.contracts, 1);
  assert.strictEqual(state.trades.length, 1);
  var flipped = engine.applyMarket(state, bars[1], 1, { side: "short", contracts: 2, riskMode: "points", stopDist: 10, targetDist: 20 });
  assert.strictEqual(flipped.type, "flip");
  assert.strictEqual(state.position.side, "short");
  assert.strictEqual(state.position.contracts, 1);
  assert.strictEqual(state.position.entry, 104);
  assert.strictEqual(state.trades.length, 2);
});

check("aggregate extends and trims without rebuilding earlier candles", function () {
  var base = 1700000000000;
  base = Math.floor(base / 60000) * 60000;
  var bars = [];
  for (var i = 0; i < 5; i++) bars.push(bar(base + i * 60000, 10 + i, 12 + i, 9 + i, 11 + i));
  var candles = engine.aggregate(bars, 0, 2, 60000);
  assert.strictEqual(candles.length, 3);
  var first = candles[0];
  engine.extendAggregate(bars, candles, 4, 60000);
  assert.strictEqual(candles.length, 5);
  assert.strictEqual(candles[0], first);
  assert.strictEqual(candles[4].c, bars[4].c);
  engine.trimAggregate(bars, candles, 1, 60000);
  assert.strictEqual(candles.length, 2);
  assert.strictEqual(candles[0], first);
  assert.strictEqual(candles[1].c, bars[1].c);
});

check("stats, drawdown, and account limits", function () {
  var t0 = Date.UTC(2024, 0, 2, 15, 0);
  var trades = [
    { pnl: 10, exitTime: t0 },
    { pnl: -4, exitTime: t0 + 60000 },
    { pnl: 0, exitTime: t0 + 120000 }
  ];
  var stats = engine.summarize(trades, { accountSize: 50000, trailingDrawdown: 2000, dailyLossLimit: 500 });
  assert.strictEqual(stats.count, 3);
  assert.strictEqual(stats.wins, 1);
  assert.strictEqual(stats.losses, 1);
  assert.strictEqual(stats.scratches, 1);
  assert.strictEqual(stats.winRate, 1 / 3);
  assert.strictEqual(stats.profitFactor, 2.5);
  assert.strictEqual(stats.expectancy, 2);
  assert.strictEqual(stats.avgWin, 10);
  assert.strictEqual(stats.avgLoss, -4);
  assert.strictEqual(stats.net, 6);
  assert.strictEqual(stats.maxDrawdown, 4);
  assert.strictEqual(stats.breached, false);
  var bust = engine.summarize([{ pnl: -2000, exitTime: t0 }], { accountSize: 50000, trailingDrawdown: 2000, dailyLossLimit: 0 });
  assert.strictEqual(bust.trailBreach, true);
  var day = engine.summarize([{ pnl: -600, exitTime: t0 }], { accountSize: 50000, trailingDrawdown: 0, dailyLossLimit: 500 });
  assert.strictEqual(day.dailyBreach, true);
  assert.strictEqual(day.worstDay, "2024-01-02");
});

check("session vwap resets and weights volume", function () {
  var t0 = time.etWallToUtcMs(2024, 1, 2, 18, 0, 0);
  var bars = [
    { t: t0, o: 10, h: 10, l: 10, c: 10, v: 1 },
    { t: t0 + 60000, o: 20, h: 20, l: 20, c: 20, v: 3 }
  ];
  var state = { key: null, pv: 0, v: 0 };
  assert.strictEqual(engine.vwapPush(state, bars[0], "globex"), 10);
  assert.strictEqual(engine.vwapPush(state, bars[1], "globex"), 17.5);
  var nextSession = { key: null, pv: 0, v: 0 };
  var later = time.etWallToUtcMs(2024, 1, 3, 18, 0, 0);
  engine.vwapPush(nextSession, bars[0], "globex");
  var reset = engine.vwapPush(nextSession, { t: later, o: 5, h: 5, l: 5, c: 5, v: 1 }, "globex");
  assert.strictEqual(reset, 5);
});

function near(actual, expected, digits) {
  assert.ok(Math.abs(actual - expected) < (digits || 1e-9), actual + " ~= " + expected);
}

check("ema sma bollinger and keltner", function () {
  var closes = [1, 2, 3, 4, 5];
  var ema3 = engine.ema(closes, 3);
  assert.strictEqual(ema3[0], null);
  assert.strictEqual(ema3[1], null);
  assert.strictEqual(ema3[2], 2);
  assert.strictEqual(ema3[3], 3);
  assert.strictEqual(ema3[4], 4);
  var sma3 = engine.sma(closes, 3);
  assert.strictEqual(sma3[2], 2);
  assert.strictEqual(sma3[3], 3);
  assert.strictEqual(sma3[4], 4);
  var bb = engine.bollinger(closes, 5, 2);
  var dev = Math.sqrt(2);
  near(bb[4].mid, 3);
  near(bb[4].upper, 3 + 2 * dev);
  near(bb[4].lower, 3 - 2 * dev);
  var bars = [
    { h: 2, l: 1, c: 1 },
    { h: 3, l: 1, c: 2 },
    { h: 3, l: 2, c: 3 },
    { h: 4, l: 3, c: 4 },
    { h: 5, l: 3, c: 4 }
  ];
  var kc = engine.keltner(bars, 3, 3, 2);
  assert.strictEqual(kc[0], null);
  assert.strictEqual(kc[1], null);
  near(kc[2].mid, 2);
  near(kc[2].upper, 14 / 3);
  near(kc[2].lower, -2 / 3);
  near(kc[3].mid, 3);
  near(kc[3].upper, 3 + 2 * (11 / 9));
  near(kc[4].mid, 3.5);
  near(kc[4].upper, 3.5 + 2 * (40 / 27));
  near(kc[4].lower, 3.5 - 2 * (40 / 27));
});

check("rsi and no lookahead", function () {
  var closes = [10, 11, 10, 12, 11];
  var out = engine.rsi(closes, 3);
  assert.strictEqual(out[0], null);
  assert.strictEqual(out[2], null);
  near(out[3], 75);
  near(out[4], 600 / 11);
  var series = [];
  for (var i = 0; i < 80; i++) series.push(100 + Math.sin(i / 3) * 5 + (i % 5) * 0.2);
  var full = engine.rsi(series, 14);
  var cut = engine.rsi(series.slice(0, 40), 14);
  for (var j = 0; j < cut.length; j++) {
    if (full[j] == null) assert.strictEqual(cut[j], null);
    else near(cut[j], full[j], 1e-10);
  }
  var extended = series.concat([99999]);
  var more = engine.rsi(extended, 14);
  for (j = 0; j < full.length; j++) {
    if (full[j] == null) assert.strictEqual(more[j], null);
    else near(more[j], full[j], 1e-10);
  }
  var kcFull = engine.keltner(series.map(function (c, idx) {
    return { h: c + 1, l: c - 1, c: c };
  }), 20, 10, 2);
  var prefixBars = series.slice(0, 40).map(function (c) {
    return { h: c + 1, l: c - 1, c: c };
  });
  var kcCut = engine.keltner(prefixBars, 20, 10, 2);
  for (j = 0; j < kcCut.length; j++) {
    if (kcFull[j] == null) assert.strictEqual(kcCut[j], null);
    else near(kcCut[j].upper, kcFull[j].upper, 1e-8);
  }
});

check("dmi adx matches wilder and ignores the future", function () {
  var bars = [
    { h: 10, l: 8, c: 9 },
    { h: 11, l: 9, c: 10 },
    { h: 12, l: 10, c: 11 },
    { h: 11, l: 9, c: 10 },
    { h: 13, l: 11, c: 12 },
    { h: 12, l: 10, c: 11 },
    { h: 14, l: 12, c: 13 },
    { h: 13, l: 11, c: 12 }
  ];
  var out = engine.dmi(bars, 3, 3);
  assert.strictEqual(out[0], null);
  assert.strictEqual(out[2], null);
  near(out[3].plus, 100 / 3);
  near(out[3].minus, 100 / 6);
  assert.strictEqual(out[3].adx, null);
  near(out[4].plus, 1000 / 21);
  near(out[4].minus, 200 / 21);
  assert.strictEqual(out[4].adx, null);
  near(out[5].plus, 100 / 3);
  near(out[5].minus, 65 / 3);
  near(out[5].adx, 4000 / 99);
  var longer = bars.slice();
  for (var i = 0; i < 30; i++) {
    var last = longer[longer.length - 1];
    var drift = (i % 4) - 1;
    longer.push({
      h: last.h + 1 + drift,
      l: last.l + drift,
      c: last.c + 0.5 + drift
    });
  }
  var full = engine.dmi(longer, 14, 14);
  var cut = engine.dmi(longer.slice(0, 24), 14, 14);
  for (var j = 0; j < cut.length; j++) {
    if (full[j] == null) assert.strictEqual(cut[j], null);
    else {
      near(cut[j].plus, full[j].plus, 1e-8);
      near(cut[j].minus, full[j].minus, 1e-8);
      if (full[j].adx == null) assert.strictEqual(cut[j].adx, null);
      else near(cut[j].adx, full[j].adx, 1e-8);
    }
  }
  var spiked = longer.concat([{ h: 500, l: 1, c: 400 }]);
  var after = engine.dmi(spiked, 14, 14);
  for (j = 0; j < full.length; j++) {
    if (full[j] == null) assert.strictEqual(after[j], null);
    else {
      near(after[j].plus, full[j].plus, 1e-8);
      if (full[j].adx == null) assert.strictEqual(after[j].adx, null);
      else near(after[j].adx, full[j].adx, 1e-8);
    }
  }
});

check("indicator stepper matches a one-shot series and a replaced bar", function () {
  function samePoint(actual, expected) {
    if (expected == null || typeof expected !== "object") {
      if (expected == null) assert.strictEqual(actual, null);
      else near(actual, expected, 1e-8);
      return;
    }
    assert.ok(actual && typeof actual === "object", "expected an object point");
    Object.keys(expected).forEach(function (key) {
      if (expected[key] == null) assert.strictEqual(actual[key], null);
      else near(actual[key], expected[key], 1e-8);
    });
  }
  function walk(type, params, bars) {
    var runner = engine.makeIndicator(type, params);
    var out = [];
    bars.forEach(function (bar) { out.push(runner.push(bar)); });
    return { runner: runner, out: out };
  }
  var bars = [];
  for (var i = 0; i < 96; i++) {
    var c = 100 + Math.sin(i / 4) * 6 + (i % 7) * 0.35;
    bars.push({ o: c - 0.4, h: c + 1.2, l: c - 1.1, c: c, t: 1700000000000 + i * 60000 });
  }
  var closes = bars.map(function (bar) { return bar.c; });
  var hlc3 = bars.map(function (bar) { return (bar.h + bar.l + bar.c) / 3; });
  function expectBatch(type, params) {
    if (type === "ema") return engine.ema(params.source === "hlc3" ? hlc3 : closes, params.length || 20);
    if (type === "sma") return engine.sma(closes, params.length || 20);
    if (type === "rsi") return engine.rsi(closes, params.length || 14);
    if (type === "macd") return engine.macd(closes, params.fast || 12, params.slow || 26, params.signal || 9);
    if (type === "bb") return engine.bollinger(closes, params.length || 20, params.mult == null ? 2 : params.mult);
    if (type === "kc") return engine.keltner(bars, params.length || 20, params.atr || 10, params.mult == null ? 2 : params.mult);
    if (type === "dmi") return engine.dmi(bars, params.length || 14, params.smooth || 14);
    return [];
  }
  [
    ["ema", { length: 20 }],
    ["ema", { length: 8, source: "hlc3" }],
    ["sma", { length: 10 }],
    ["rsi", { length: 14 }],
    ["macd", { fast: 12, slow: 26, signal: 9 }],
    ["bb", { length: 20, mult: 2 }],
    ["kc", { length: 20, atr: 10, mult: 2 }],
    ["dmi", { length: 14, smooth: 14 }]
  ].forEach(function (spec) {
    var batch = expectBatch(spec[0], spec[1]);
    var stepped = walk(spec[0], spec[1], bars);
    assert.strictEqual(stepped.out.length, batch.length, spec[0]);
    for (var n = 0; n < batch.length; n++) samePoint(stepped.out[n], batch[n]);
    var mutated = bars.map(function (bar) { return { o: bar.o, h: bar.h, l: bar.l, c: bar.c, t: bar.t }; });
    var last = mutated[mutated.length - 1];
    mutated[mutated.length - 1] = { o: last.o, h: last.h + 3, l: last.l - 2, c: last.c + 1.5, t: last.t };
    var replaced = engine.makeIndicator(spec[0], spec[1]);
    for (n = 0; n < bars.length; n++) replaced.push(bars[n]);
    var lastPoint = replaced.replaceLast(mutated[mutated.length - 1]);
    var again = expectBatch(spec[0], spec[1]);
    if (spec[0] === "ema" && spec[1].source === "hlc3") {
      again = engine.ema(mutated.map(function (bar) { return (bar.h + bar.l + bar.c) / 3; }), spec[1].length);
    } else if (spec[0] === "ema") again = engine.ema(mutated.map(function (bar) { return bar.c; }), spec[1].length);
    else if (spec[0] === "sma") again = engine.sma(mutated.map(function (bar) { return bar.c; }), spec[1].length);
    else if (spec[0] === "rsi") again = engine.rsi(mutated.map(function (bar) { return bar.c; }), spec[1].length);
    else if (spec[0] === "macd") again = engine.macd(mutated.map(function (bar) { return bar.c; }), 12, 26, 9);
    else if (spec[0] === "bb") again = engine.bollinger(mutated.map(function (bar) { return bar.c; }), spec[1].length, spec[1].mult);
    else if (spec[0] === "kc") again = engine.keltner(mutated, spec[1].length, spec[1].atr, spec[1].mult);
    else again = engine.dmi(mutated, spec[1].length, spec[1].smooth);
    samePoint(lastPoint, again[again.length - 1]);
    var extra = { o: 110, h: 112, l: 109, c: 111, t: last.t + 60000 };
    var pushed = replaced.push(extra);
    var withExtra = mutated.concat([extra]);
    var extended;
    if (spec[0] === "ema" && spec[1].source === "hlc3") {
      extended = engine.ema(withExtra.map(function (bar) { return (bar.h + bar.l + bar.c) / 3; }), spec[1].length);
    } else if (spec[0] === "ema") extended = engine.ema(withExtra.map(function (bar) { return bar.c; }), spec[1].length);
    else if (spec[0] === "sma") extended = engine.sma(withExtra.map(function (bar) { return bar.c; }), spec[1].length);
    else if (spec[0] === "rsi") extended = engine.rsi(withExtra.map(function (bar) { return bar.c; }), spec[1].length);
    else if (spec[0] === "macd") extended = engine.macd(withExtra.map(function (bar) { return bar.c; }), 12, 26, 9);
    else if (spec[0] === "bb") extended = engine.bollinger(withExtra.map(function (bar) { return bar.c; }), spec[1].length, spec[1].mult);
    else if (spec[0] === "kc") extended = engine.keltner(withExtra, spec[1].length, spec[1].atr, spec[1].mult);
    else extended = engine.dmi(withExtra, spec[1].length, spec[1].smooth);
    samePoint(pushed, extended[extended.length - 1]);
  });
});

check("prop drawdown types, daily loss, and contract cap", function () {
  var day1 = Date.UTC(2024, 0, 2, 15, 0);
  var day2 = Date.UTC(2024, 0, 3, 15, 0);
  var day3 = Date.UTC(2024, 0, 4, 15, 0);
  var base = {
    enabled: true,
    accountSize: 50000,
    profitTarget: 3000,
    maxLoss: 2000,
    drawdownType: "eod",
    trailLock: "start",
    dailyLossLimit: 1000,
    dailyLossMode: "fail",
    consistency: null,
    minDays: 0
  };
  function evalProp(trades, extra) {
    var opts = {};
    Object.keys(base).forEach(function (key) { opts[key] = base[key]; });
    Object.keys(extra || {}).forEach(function (key) { opts[key] = extra[key]; });
    return engine.evaluateProp(trades, opts);
  }
  var sameDay = evalProp([{ pnl: 500, exitTime: day1 }], { cursorTime: day1, dailyLossLimit: 0 });
  assert.strictEqual(sameDay.floor, 48000);
  assert.strictEqual(sameDay.status, "Active");
  var nextDay = evalProp([{ pnl: 500, exitTime: day1 }], { cursorTime: day2, dailyLossLimit: 0 });
  assert.strictEqual(nextDay.floor, 48500);
  var neverDown = evalProp([
    { pnl: 500, exitTime: day1 },
    { pnl: -100, exitTime: day2 }
  ], { cursorTime: day3, dailyLossLimit: 0 });
  assert.strictEqual(neverDown.floor, 48500);
  var locked = evalProp([{ pnl: 3000, exitTime: day1 }], { cursorTime: day2, dailyLossLimit: 0, profitTarget: 0 });
  assert.strictEqual(locked.floor, 50000);
  var intra = evalProp([{ pnl: 500, exitTime: day1 }], { drawdownType: "intraday", trailLock: "none", cursorTime: day1, dailyLossLimit: 0 });
  assert.strictEqual(intra.floor, 48500);
  var marked = evalProp([], { drawdownType: "intraday", trailLock: "none", openPnl: 1000, dailyLossLimit: 0, profitTarget: 0 });
  assert.strictEqual(marked.balance, 51000);
  assert.strictEqual(marked.floor, 49000);
  var fixed = evalProp([{ pnl: 5000, exitTime: day1 }], { drawdownType: "static", cursorTime: day2, dailyLossLimit: 0 });
  assert.strictEqual(fixed.floor, 48000);
  var bust = evalProp([{ pnl: -1000, exitTime: day1 }], { cursorTime: day1 });
  assert.strictEqual(bust.status, "Failed");
  assert.ok(bust.rules.indexOf("Daily loss limit") !== -1);
  assert.strictEqual(bust.dailyLossUsed, 1000);
  var warn = evalProp([{ pnl: -1000, exitTime: day1 }], { cursorTime: day1, dailyLossMode: "soft" });
  assert.strictEqual(warn.failed, false);
  assert.strictEqual(warn.dailyHit, true);
  assert.strictEqual(warn.status, "Active");
  var stillAbove = evalProp([
    { pnl: 2000, exitTime: day1 },
    { pnl: -1000, exitTime: day2 }
  ], { cursorTime: day2, dailyLossMode: "below-start", maxLoss: 5000, profitTarget: 9000 });
  assert.strictEqual(stillAbove.balance, 51000);
  assert.strictEqual(stillAbove.dailyHit, true);
  assert.strictEqual(stillAbove.failed, false);
  var under = evalProp([{ pnl: -1000, exitTime: day1 }], { cursorTime: day1, dailyLossMode: "below-start" });
  assert.strictEqual(under.status, "Failed");
  var raised = evalProp([
    { pnl: 2200, exitTime: day1 },
    { pnl: 800, exitTime: day2 }
  ], { cursorTime: day3, consistency: 0.55, consistencyOf: "target", minDays: 2, dailyLossLimit: 0, maxLoss: 5000 });
  assert.strictEqual(raised.target, 4000);
  assert.strictEqual(raised.baseTarget, 3000);
  assert.strictEqual(raised.targetAdjusted, true);
  assert.strictEqual(raised.targetNote, "Target adjusted to $4,000 due to 55% consistency rule");
  assert.strictEqual(raised.passed, false);
  var share = evalProp([
    { pnl: 2000, exitTime: day1 }
  ], { cursorTime: day2, consistency: 0.5, consistencyOf: "profit", minDays: 0, dailyLossLimit: 0, maxLoss: 5000, profitTarget: 3000 });
  assert.strictEqual(share.target, 4000);
  assert.strictEqual(share.targetAdjusted, true);
  assert.strictEqual(share.targetNote, "Target adjusted to $4,000 due to 50% consistency rule");
  assert.strictEqual(share.passed, false);
  var shareHit = evalProp([
    { pnl: 2000, exitTime: day1 },
    { pnl: 2000, exitTime: day2 }
  ], { cursorTime: day3, consistency: 0.5, consistencyOf: "profit", minDays: 0, dailyLossLimit: 0, maxLoss: 5000, profitTarget: 3000 });
  assert.strictEqual(shareHit.bestDay, 2000);
  assert.strictEqual(shareHit.target, 4000);
  assert.strictEqual(shareHit.passed, true);
  var underCap = evalProp([
    { pnl: 1000, exitTime: day1 }
  ], { cursorTime: day2, consistency: 0.5, consistencyOf: "profit", minDays: 0, dailyLossLimit: 0, maxLoss: 5000, profitTarget: 3000 });
  assert.strictEqual(underCap.target, 3000);
  assert.strictEqual(underCap.targetAdjusted, false);
  var ceiled = evalProp([
    { pnl: 2000.2, exitTime: day1 }
  ], { cursorTime: day2, consistency: 0.5, consistencyOf: "target", minDays: 0, dailyLossLimit: 0, maxLoss: 5000, profitTarget: 3000 });
  assert.strictEqual(ceiled.target, 4001);
  var cleared = evalProp([
    { pnl: 2200, exitTime: day1 },
    { pnl: 1800, exitTime: day2 }
  ], { cursorTime: day3, consistency: 0.55, consistencyOf: "target", minDays: 2, dailyLossLimit: 0, maxLoss: 5000 });
  assert.strictEqual(cleared.status, "Passed");
  var crossed = evalProp([
    { pnl: 1200, exitTime: day1 },
    { pnl: 1870, exitTime: day2 }
  ], {
    cursorTime: day3,
    consistency: 0.55,
    consistencyOf: "target",
    minDays: 2,
    dailyLossLimit: 0,
    maxLoss: 2000,
    profitTarget: 3000,
    accountSize: 50000,
    drawdownType: "eod",
    trailLock: "start"
  });
  assert.strictEqual(crossed.balance, 53070);
  assert.strictEqual(crossed.net, 3070);
  assert.strictEqual(crossed.passed, true);
  assert.strictEqual(crossed.status, "Passed");
  assert.strictEqual(crossed.gracePass, true);
  assert.ok(crossed.consistencyText.indexOf("Within") === 0);
  var profitCross = evalProp([
    { pnl: 1500, exitTime: day1 },
    { pnl: 1570, exitTime: day2 }
  ], { cursorTime: day3, consistency: 0.5, consistencyOf: "profit", minDays: 2, dailyLossLimit: 0, maxLoss: 5000, profitTarget: 3000, accountSize: 50000 });
  assert.strictEqual(profitCross.balance, 53070);
  assert.strictEqual(profitCross.passed, true);
  var stillBlocked = evalProp([
    { pnl: 2200, exitTime: day1 },
    { pnl: 870, exitTime: day2 }
  ], { cursorTime: day3, consistency: 0.55, consistencyOf: "target", minDays: 2, dailyLossLimit: 0, maxLoss: 5000, profitTarget: 3000, accountSize: 50000 });
  assert.strictEqual(stillBlocked.net, 3070);
  assert.strictEqual(stillBlocked.passed, false);
  var oneShot = evalProp([
    { pnl: 3070, exitTime: day1 }
  ], { cursorTime: day2, consistency: 0.5, consistencyOf: "profit", minDays: 0, dailyLossLimit: 0, maxLoss: 5000, profitTarget: 3000 });
  assert.strictEqual(oneShot.passed, false);
  var bigDay = evalProp([
    { pnl: 1500, exitTime: day1 },
    { pnl: 5000, exitTime: day2 }
  ], { cursorTime: day3, consistency: 0.5, consistencyOf: "profit", minDays: 0, dailyLossLimit: 0, maxLoss: 20000, profitTarget: 3000 });
  assert.strictEqual(bigDay.passed, false);
  var top = engine.propPlan("topstep-50k");
  assert.strictEqual(top.profitTarget, 3000);
  assert.strictEqual(top.maxLoss, 2000);
  assert.strictEqual(top.maxMini, 5);
  assert.strictEqual(top.maxMicro, 50);
  var apex = engine.propPlan("apex-50k");
  assert.strictEqual(apex.drawdownType, "intraday");
  assert.strictEqual(apex.maxMicro, 60);
  assert.strictEqual(apex.consistency, null);
  var blocked = engine.contractLimit({ enabled: true, maxMini: 5, maxMicro: 50 }, "MNQ", 51);
  assert.strictEqual(blocked.ok, false);
  assert.strictEqual(engine.contractLimit({ enabled: true, maxMini: 5, maxMicro: 50 }, "NQ", 5).ok, true);
  assert.strictEqual(engine.contractLimit({ enabled: false, maxMini: 1, maxMicro: 1 }, "NQ", 4).ok, true);
  var state = engine.createState({ pointValue: 2, commission: 0 });
  var bars = [
    { t: day1, o: 100, h: 100, l: 100, c: 100 },
    { t: day1 + 60000, o: 100, h: 110, l: 99, c: 108 }
  ];
  engine.queueMarket(state, { side: "long", contracts: 1, stopDist: 50, targetDist: 5, attempt: 4 });
  engine.advance(state, bars, 0, 1);
  assert.strictEqual(state.trades.length, 1);
  assert.strictEqual(state.trades[0].attempt, 4);
  assert.strictEqual(state.trades[0].reason, "target");
  var plain = engine.createState({ pointValue: 2, commission: 0 });
  engine.queueMarket(plain, { side: "long", contracts: 1, stopDist: 50, targetDist: 5 });
  engine.advance(plain, bars, 0, 1);
  assert.strictEqual(plain.trades[0].attempt, undefined);
  var rollup = engine.summarizeEvals([
    {
      accounts: [
        { firm: "topstep", firmName: "Topstep", cost: 150, status: "Blown" },
        { firm: "topstep", firmName: "Topstep", cost: 150, status: "Blown" },
        { firm: "topstep", firmName: "Topstep", cost: 150, status: "Blown" },
        { firm: "topstep", firmName: "Topstep", cost: 150, status: "Passed" }
      ]
    },
    {
      accounts: [
        { firm: "apex", firmName: "Apex", cost: 100, status: "Active" },
        { firm: "none", firmName: "", cost: 999, status: "Blown" }
      ]
    }
  ]);
  assert.strictEqual(rollup.spent, 700);
  assert.strictEqual(rollup.lost, 450);
  assert.strictEqual(rollup.passed, 1);
  assert.strictEqual(rollup.blown, 3);
  assert.strictEqual(rollup.active, 1);
  assert.strictEqual(rollup.passRate, 0.25);
  assert.strictEqual(rollup.firms.length, 2);
  assert.strictEqual(rollup.firms[0].firm, "Apex");
  assert.strictEqual(rollup.firms[0].evals, 1);
  assert.strictEqual(rollup.firms[1].firm, "Topstep");
  assert.strictEqual(rollup.firms[1].spent, 600);
  assert.strictEqual(rollup.firms[1].blown, 3);
  assert.strictEqual(rollup.firms[1].passed, 1);
  assert.strictEqual(engine.summarizeEvals([{ accounts: [] }]).passRate, null);
  assert.strictEqual(engine.mapEvalDrawdown("trailing_eod"), "eod");
  assert.strictEqual(engine.mapEvalDrawdown("trailing_intraday"), "intraday");
  assert.strictEqual(engine.mapEvalDrawdown("static"), "static");
  assert.strictEqual(engine.mapEvalDrawdown(null), "");
  var raised = engine.parseEvalConsistency("Best day must stay under 55% of profit target; exceeding it raises your target.");
  assert.strictEqual(raised.consistency, 0.55);
  assert.strictEqual(raised.consistencyOf, "target");
  assert.strictEqual(engine.parseEvalConsistency("None in evaluation").consistency, null);
  assert.strictEqual(engine.parseEvalConsistency("40% max single day").consistencyOf, "profit");
  var monthly = {
    firm: "topstep",
    firmName: "Topstep",
    cost: 49,
    billing: "monthly",
    status: "Passed",
    charges: [
      { kind: "month", amount: 49, at: 1 },
      { kind: "month", amount: 49, at: 2 },
      { kind: "activation", amount: 149, at: 3 }
    ]
  };
  assert.strictEqual(engine.accountSpend(monthly), 247);
  var blownReset = {
    firm: "tradeify",
    firmName: "Tradeify",
    cost: 145,
    billing: "one_time",
    status: "Blown",
    charges: [
      { kind: "purchase", amount: 145, at: 1 },
      { kind: "reset", amount: 95, at: 2 }
    ]
  };
  var charged = engine.summarizeEvals([{ accounts: [monthly, blownReset] }]);
  assert.strictEqual(charged.spent, 487);
  assert.strictEqual(charged.lost, 240);
  assert.strictEqual(engine.accountSpend({ firm: "topstep", cost: 49, billing: "monthly" }), 49);
  var parts = engine.spendBreakdown([monthly, blownReset, { firm: "none", cost: 999, charges: [{ kind: "activation", amount: 50 }] }]);
  assert.strictEqual(parts.evals, 338);
  assert.strictEqual(parts.activations, 149);
  assert.strictEqual(parts.total, 487);
  assert.strictEqual(engine.spendBreakdown([{ firm: "topstep", cost: 49 }]).evals, 49);
  assert.strictEqual(engine.spendBreakdown([{ firm: "topstep", cost: 49 }]).activations, 0);
  var rolled = engine.spendBreakdownSessions([{ accounts: [monthly] }, { accounts: [blownReset] }]);
  assert.strictEqual(rolled.total, 487);
  assert.strictEqual(rolled.activations, 149);
});

check("journal adapter tags Backtest and keeps existing trades", function () {
  var api = require("../journal/journal.js");
  var t0 = Date.UTC(2024, 0, 2, 14, 31);
  var old = api.normalizeTrade({
    id: "old-trade",
    createdAt: "2024-01-01T15:00:00.000Z",
    updatedAt: "2024-01-01T15:00:00.000Z",
    tradedAt: "2024-01-01T10:00",
    symbol: "MES",
    side: "long",
    size: 1,
    entry: 5000,
    exit: 5001,
    stop: 4990,
    target: 5010,
    pnl: 5,
    pnlMode: "points",
    pointValue: 5,
    setup: "",
    tags: [],
    followedRules: null,
    emotions: [],
    mistakes: [],
    notes: "",
    chartUrl: "",
    sample: false
  }).trade;
  old.calendarMark = "keep-me";
  var existing = {
    schemaVersion: 1,
    trades: [old],
    notes: [],
    tombstones: [],
    backup: { lastBackupAt: null }
  };
  var closed = [{
    id: "replay-1",
    side: "long",
    contracts: 2,
    entry: 21000,
    exit: 21010,
    stop: 20990,
    target: 21020,
    entryTime: t0,
    exitTime: t0 + 60000,
    reason: "target",
    pnl: 40,
    pointValue: 2
  }];
  var result = journal.addTrades(existing, closed, { symbol: "MNQH4", sessionId: "sess-1", pointValue: 2 }, "2024-01-02T20:00:00.000Z");
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.added, 1);
  assert.strictEqual(result.journal.trades.length, 2);
  assert.strictEqual(result.journal.trades[0].calendarMark, "keep-me");
  var added = result.journal.trades[1];
  assert.deepStrictEqual(added.tags, ["Backtest"]);
  assert.strictEqual(added.symbol, "MNQH4");
  assert.strictEqual(added.pnl, 40);
  assert.strictEqual(added.importSource, "backtest");
  assert.strictEqual(added.exitReason, "target");
  assert.strictEqual(added.side, "long");
  assert.strictEqual(added.size, 2);
  var again = journal.addTrades(result.journal, closed, { symbol: "MNQH4", sessionId: "sess-1", pointValue: 2 }, "2024-01-02T20:05:00.000Z");
  assert.strictEqual(again.added, 0);
  assert.strictEqual(again.skipped, 1);
  assert.strictEqual(again.journal.trades.length, 2);
  var checked = api.validateImport(JSON.parse(result.json));
  assert.strictEqual(checked.ok, true, checked.errors && checked.errors.join("; "));
  assert.strictEqual(checked.journal.trades[1].tags[0], "Backtest");
});

check("session drawings merge by id and stay under 1MB", function () {
  var store = require("./store.js");
  var book = {
    version: 1,
    activeId: "a",
    sessions: [{
      id: "a",
      datasetId: "ds-1",
      drawings: [{ id: "1", type: "trend" }],
      updatedAt: "2020-01-01T00:00:00.000Z"
    }]
  };
  var cache = { "ds-1": [{ id: "1", type: "trend" }, { id: "2", type: "hline" }, { id: "2", type: "dup" }] };
  var once = store.mergeDrawingsIntoBook(book, cache);
  assert.strictEqual(once.changed, true);
  assert.strictEqual(once.book.sessions[0].drawings.length, 2);
  assert.strictEqual(once.book.sessions[0].drawings[0].id, "1");
  assert.strictEqual(once.book.sessions[0].drawings[1].id, "2");
  assert.notStrictEqual(once.book.sessions[0].updatedAt, "2020-01-01T00:00:00.000Z");
  var twice = store.mergeDrawingsIntoBook(once.book, cache);
  assert.strictEqual(twice.changed, false);
  assert.strictEqual(twice.book.sessions[0].drawings.length, 2);
  assert.strictEqual(twice.book.sessions[0].updatedAt, once.book.sessions[0].updatedAt);
  var kept = store.sessionPayload({ id: "s1", name: "Replay", drawings: [{ id: "a", type: "trend" }] }, "s1");
  assert.strictEqual(kept.drawings.length, 1);
  assert.strictEqual(kept.bookActiveId, "s1");
  var huge = store.sessionPayload({
    id: "s2",
    name: "Replay",
    drawings: [{ id: "big", text: new Array(950000).join("x") }, { id: "keep", type: "hline" }]
  }, "");
  assert.ok(huge);
  assert.ok(store.byteLength(JSON.stringify(huge)) <= store.PAYLOAD_LIMIT);
  assert.ok(huge.drawings.length < 2);
  assert.strictEqual(store.missingDatasetPrompt({
    tf: "5m",
    summary: { datasetName: "mnq.csv", symbol: "MNQH4", tf: "1m" }
  }), "Load mnq.csv (MNQH4) · 5m to continue this replay. The cursor is saved.");
});

check("dataset hash, gzip, quota, and catalog", function () {
  var store = require("./store.js");
  assert.strictEqual(store.sha256Bytes("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.strictEqual(store.sha256Bytes(new Uint8Array(0)), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  var file = new Uint8Array([65, 66, 67, 10, 49, 44, 50]);
  var once = store.sha256Bytes(store.hashMaterial(file, "MNQH4"));
  var twice = store.sha256Bytes(store.hashMaterial(file, "MNQH4"));
  var other = store.sha256Bytes(store.hashMaterial(file, "MESH4"));
  assert.strictEqual(once, twice);
  assert.notStrictEqual(once, other);
  var hello = store.gzipStore(new Uint8Array([104, 101, 108, 108, 111]));
  var back = store.gzipUnwrapStore(hello);
  assert.ok(back);
  assert.strictEqual(Array.prototype.map.call(back, function (n) { return n; }).join(","), "104,101,108,108,111");
  var big = new Uint8Array(70000);
  for (var i = 0; i < big.length; i++) big[i] = i & 255;
  var wrapped = store.gzipUnwrapStore(store.gzipStore(big));
  assert.strictEqual(wrapped.length, big.length);
  assert.strictEqual(wrapped[0], 0);
  assert.strictEqual(wrapped[65535], 255);
  assert.strictEqual(wrapped[69999], (69999 & 255));
  var room = store.quotaDecision(9 * 1024 * 1024, 512 * 1024);
  assert.strictEqual(room.ok, true);
  var over = store.quotaDecision(99 * 1024 * 1024, 2 * 1024 * 1024);
  assert.strictEqual(over.ok, false);
  assert.strictEqual(over.limit, 100 * 1024 * 1024);
  var path = store.datasetStoragePath("user-1", "ds-abc");
  assert.strictEqual(path.indexOf("user-1/"), 0);
  assert.ok(/\.json\.gz$/.test(path));
  assert.strictEqual(store.datasetStoragePath("", "ds-abc"), "");
  assert.strictEqual(store.publishPlan({ id: "ds-1", storagePath: "user-1/ds-1.json.gz" }, true), "reuse");
  assert.strictEqual(store.publishPlan({ id: "ds-1", storagePath: "" }, false), "reuse");
  assert.strictEqual(store.publishPlan({ id: "ds-1", storagePath: "" }, true), "upload");
  assert.strictEqual(store.publishPlan(null, false), "local");
  var merged = store.mergeDatasetCatalogs(
    [{ id: "ds-a", filename: "a.csv", symbol: "MNQ", hash: "h1", storagePath: "", compressedBytes: 10, savedAt: "2024-01-01T00:00:00.000Z" }],
    [{ id: "ds-a", filename: "a.csv", symbol: "MNQ", hash: "h1", storagePath: "user-1/ds-a.json.gz", compressedBytes: 40, savedAt: "2024-02-01T00:00:00.000Z" }]
  );
  assert.strictEqual(merged.datasets.length, 1);
  assert.strictEqual(merged.datasets[0].storagePath, "user-1/ds-a.json.gz");
  assert.strictEqual(merged.datasets[0].compressedBytes, 40);
  assert.deepStrictEqual(merged.deletedDatasets, {});
  var split = store.splitCloudRows([
    { id: "row-1", data: { id: "sess-1", name: "Replay" } },
    { id: "cat", data: { kind: "dataset-catalog", datasets: [{ id: "ds-a", filename: "a.csv" }] } }
  ]);
  assert.strictEqual(split.sessions.length, 1);
  assert.strictEqual(split.datasets.length, 1);
  assert.strictEqual(split.datasets[0].id, "ds-a");
  var book = store.mergeSessionBooks({
    version: 1,
    activeId: "sess-1",
    sessions: [{ id: "sess-1", datasetId: "ds-a", updatedAt: "2024-01-01T00:00:00.000Z" }],
    datasets: [{ id: "ds-a", filename: "a.csv", symbol: "MNQ" }]
  }, []).book;
  assert.strictEqual(book.datasets.length, 1);
  assert.strictEqual(book.datasets[0].filename, "a.csv");
  assert.strictEqual(book.sessions[0].datasetId, "ds-a");
});

check("new session cloud upsert and 100 MB dataset quota", function () {
  var store = require("./store.js");
  assert.strictEqual(store.DATASET_QUOTA, 100 * 1024 * 1024);
  assert.strictEqual(store.DATASET_FILE_CAP, 50 * 1024 * 1024);
  var skipped = Math.round(25.8 * 1024 * 1024);
  var fits = store.quotaDecision(20 * 1024 * 1024, skipped);
  assert.strictEqual(fits.ok, true);
  assert.strictEqual(fits.limit, 100 * 1024 * 1024);
  var session = {
    id: "sess-new",
    name: "Morning MNQ",
    symbol: "MNQ",
    status: "active",
    createdAt: "2026-12-12T10:30:24.000Z",
    updatedAt: "2026-12-12T10:30:24.000Z",
    datasetId: "ds-mnq",
    trades: [],
    drawings: [],
    summary: { symbol: "MNQ", trades: 0 }
  };
  var rows = store.cloudRowsForBook({
    version: 1,
    activeId: "sess-new",
    sessions: [session, { id: "sess-partial", name: "Stub", partial: true, updatedAt: "2026-12-12T10:30:24.000Z" }],
    datasets: [{
      id: "ds-mnq",
      filename: "mnq.csv",
      symbol: "MNQ",
      storagePath: "",
      compressedBytes: skipped,
      savedAt: "2026-12-12T10:30:24.000Z"
    }]
  }, "user-1");
  var saved = rows.filter(function (row) { return row.data && row.data.id === "sess-new"; });
  assert.strictEqual(saved.length, 1);
  assert.strictEqual(saved[0].id, store.rowIdForSession("sess-new"));
  assert.strictEqual(saved[0].user_id, "user-1");
  assert.strictEqual(saved[0].name, "Morning MNQ");
  assert.strictEqual(saved[0].data.bookActiveId, "sess-new");
  assert.strictEqual(saved[0].data.partial, undefined);
  assert.strictEqual(rows.some(function (row) { return row.data && row.data.id === "sess-partial"; }), false);
  var catalog = rows.filter(function (row) { return row.data && row.data.kind === "dataset-catalog"; });
  assert.strictEqual(catalog.length, 1);
  assert.strictEqual(catalog[0].id, store.rowIdForSession("dataset-catalog"));
  assert.strictEqual(catalog[0].data.datasets[0].storagePath, "");
  var pending = store.datasetsToBackfill([
    { id: "ds-mnq", filename: "mnq.csv", symbol: "MNQ", storagePath: "", compressedBytes: skipped, savedAt: "2026-12-12T10:00:00.000Z" },
    { id: "ds-huge", filename: "big.csv", symbol: "ES", storagePath: "", compressedBytes: 60 * 1024 * 1024, savedAt: "2026-12-12T10:00:00.000Z" },
    { id: "ds-synced", filename: "done.csv", symbol: "NQ", storagePath: "user-1/ds-synced.json.gz", compressedBytes: 1000, savedAt: "2026-12-12T10:00:00.000Z" }
  ], 0);
  assert.strictEqual(pending.length, 1);
  assert.strictEqual(pending[0].id, "ds-mnq");
  var full = store.datasetsToBackfill([
    { id: "ds-mnq", filename: "mnq.csv", symbol: "MNQ", storagePath: "", compressedBytes: skipped, savedAt: "2026-12-12T10:00:00.000Z" }
  ], 90 * 1024 * 1024);
  assert.strictEqual(full.length, 0);
  assert.strictEqual(store.datasetAvailability({ onDevice: true, storagePath: "" }), "local");
  assert.strictEqual(store.datasetAvailabilityLabel({ onDevice: true, storagePath: "" }), "Available");
  assert.strictEqual(store.datasetAvailability({ onDevice: false, storagePath: "user-1/a.json.gz" }), "cloud");
  assert.strictEqual(store.datasetAvailabilityLabel({ onDevice: false, storagePath: "user-1/a.json.gz" }), "Cloud synced");
  assert.strictEqual(store.datasetAvailability({ onDevice: true, storagePath: "user-1/a.json.gz" }), "cloud");
  assert.strictEqual(store.datasetAvailability({ onDevice: false, storagePath: "" }), "other");
  assert.strictEqual(store.datasetAvailability({ storagePath: "   " }), "other");
  assert.strictEqual(store.datasetAvailabilityLabel({ storagePath: "" }), "On another device");
  assert.strictEqual(store.datasetCanReuse({ onDevice: false, storagePath: "" }), false);
  assert.strictEqual(store.datasetCanReuse({ onDevice: true, storagePath: "" }), true);
  assert.strictEqual(store.datasetCanReuse({ onDevice: false, storagePath: "user-1/a.json.gz" }), true);
  assert.ok(store.DATASET_OTHER_DEVICE.indexOf("only saved on the device where it was downloaded") !== -1);
});

check("databento roots, coverage, presets, and credits", function () {
  var db = require("./databento.js");
  assert.strictEqual(db.rootOf("mnq"), "MNQ");
  assert.strictEqual(db.rootOf("MNQ.v.0"), "MNQ");
  assert.strictEqual(db.rootOf("MNQH5"), "MNQ");
  assert.strictEqual(db.rootOf("MNQH24"), "MNQ");
  assert.strictEqual(db.rootOf("MESM4"), "MES");
  assert.strictEqual(db.rootOf("6EH5"), "6E");
  assert.strictEqual(db.rootOf("M2KH5"), "M2K");
  assert.strictEqual(db.rootOf(" ES "), "ES");
  assert.strictEqual(db.rootOf(""), "");
  var typed = db.suggestions("nq").map(function (item) { return item.root; });
  assert.strictEqual(typed[0], "NQ");
  assert.ok(typed.indexOf("MNQ") !== -1);
  var custom = db.suggestions("SIL");
  assert.strictEqual(custom[custom.length - 1].root, "SIL");
  assert.strictEqual(custom[custom.length - 1].custom, true);
  var year = db.presetRange("2025", Date.UTC(2026, 11, 12));
  assert.deepStrictEqual(year, { start: "2025-01-01", end: "2025-12-31" });
  var half = db.presetRange("6m", Date.UTC(2026, 11, 12));
  assert.deepStrictEqual(half, { start: "2026-06-12", end: "2026-12-12" });
  var month = db.presetRange("30d", Date.UTC(2026, 11, 12));
  assert.deepStrictEqual(month, { start: "2026-11-12", end: "2026-12-12" });
  var quote = db.rangeQuery("MNQ", "2025-01-01", "2025-12-31");
  assert.deepStrictEqual(quote, {
    dataset: "GLBX.MDP3",
    symbols: "MNQ.v.0",
    schema: "ohlcv-1m",
    stype_in: "continuous",
    start: "2025-01-01T00:00:00Z",
    end: "2025-12-31T23:59:00Z"
  });
  var savedStart = Date.parse("2025-01-01T00:00:00Z");
  var savedEnd = Date.parse("2025-12-31T23:59:00Z");
  assert.strictEqual(db.covers(savedStart, savedEnd, "2025-02-01", "2025-12-31"), true);
  assert.strictEqual(db.covers(savedStart, savedEnd, "2024-12-01", "2025-12-31"), false);
  assert.strictEqual(db.covers(savedStart, savedEnd, "2025-01-01", "2026-01-02"), false);
  var rows = [
    { id: "old", symbol: "MNQH5", start: savedStart, end: savedEnd, savedAt: "2025-01-02T00:00:00.000Z" },
    { id: "new", symbol: "MNQ.v.0", start: savedStart, end: savedEnd, savedAt: "2025-06-01T00:00:00.000Z" },
    { id: "es", symbol: "ES.v.0", start: savedStart, end: savedEnd, savedAt: "2025-07-01T00:00:00.000Z" },
    { id: "short", symbol: "MNQ", start: Date.parse("2025-03-01T00:00:00Z"), end: savedEnd, savedAt: "2025-08-01T00:00:00.000Z" }
  ];
  assert.strictEqual(db.findCovering(rows, "MNQ", "2025-02-01", "2025-12-31").id, "new");
  assert.strictEqual(db.findCovering(rows, "MNQ", "2025-01-01", "2025-12-31").id, "new");
  assert.strictEqual(db.findCovering(rows, "CL", "2025-02-01", "2025-12-31"), null);
  assert.strictEqual(db.formatUsd(2.41), "$2.41");
  assert.strictEqual(db.formatUsd(0), "$0.00");
  var mem = {
    bag: {},
    getItem: function (key) { return Object.prototype.hasOwnProperty.call(this.bag, key) ? this.bag[key] : null; },
    setItem: function (key, value) { this.bag[key] = String(value); }
  };
  assert.strictEqual(db.readCredits(mem), 125);
  assert.strictEqual(db.writeCredits(mem, 10), 10);
  assert.strictEqual(db.readCredits(mem), 10);
  assert.strictEqual(db.writeCredits(mem, db.readCredits(mem) - 2.41), 7.59);
  assert.ok(db.creditRecord(mem).updatedAt);
  var remoteNewer = db.mergeCredits(
    { balance: 10, updatedAt: "2026-01-01T00:00:00.000Z" },
    { balance: 80, updatedAt: "2026-06-01T00:00:00.000Z" }
  );
  assert.strictEqual(remoteNewer.balance, 80);
  assert.strictEqual(remoteNewer.apply, true);
  assert.strictEqual(remoteNewer.push, false);
  var localNewer = db.mergeCredits(
    { balance: 40, updatedAt: "2026-07-01T00:00:00.000Z" },
    { balance: 80, updatedAt: "2026-06-01T00:00:00.000Z" }
  );
  assert.strictEqual(localNewer.balance, 40);
  assert.strictEqual(localNewer.push, true);
  assert.strictEqual(localNewer.apply, false);
  var deviceOnly = db.mergeCredits({ balance: 10, updatedAt: "2026-01-01T00:00:00.000Z" }, null);
  assert.strictEqual(deviceOnly.balance, 10);
  assert.strictEqual(deviceOnly.push, true);
  var row = db.creditRow("user-1", deviceOnly);
  assert.strictEqual(row.id, "databento-credits");
  assert.strictEqual(row.user_id, "user-1");
  assert.strictEqual(row.payload.balance, 10);
  var low = db.warningState(10, 2.41);
  assert.strictEqual(low.show, true);
  assert.strictEqual(low.low, true);
  assert.strictEqual(low.exceeds, false);
  var over = db.warningState(20, 25);
  assert.strictEqual(over.show, true);
  assert.strictEqual(over.exceeds, true);
  var fine = db.warningState(15, 2.41);
  assert.strictEqual(fine.show, false);
  assert.strictEqual(db.REUSE_NOTICE, "Already saved in your library — $0 (reuses your existing dataset)");
  assert.strictEqual(db.ROOTS.length, 15);
  assert.strictEqual(db.createAction({ dbBusy: true, fromFetch: false, autoFetch: true }), "ignore");
  assert.strictEqual(db.createAction({ dbBusy: true, fromFetch: true, autoFetch: true }), "submit");
  assert.strictEqual(db.createAction({ dbBusy: false, fromFetch: false, autoFetch: true }), "fetch");
  assert.strictEqual(db.createAction({ dbBusy: false, fromFetch: false, autoFetch: false }), "submit");
  assert.strictEqual(db.createAction({ dbBusy: false, fromFetch: true, autoFetch: true }), "submit");
});

check("databento gap plan merges only missing dates", function () {
  var db = require("./databento.js");
  var y2025 = {
    id: "y2025",
    symbol: "MNQ.v.0",
    filename: "MNQ.v.0 2025.csv",
    start: Date.parse("2025-01-02T14:30:00Z"),
    end: Date.parse("2025-12-31T20:59:00Z"),
    savedAt: "2026-01-01T00:00:00.000Z"
  };
  var partial = db.coveragePlan([y2025], "mnq", "2024-01-01", "2025-12-31");
  assert.deepStrictEqual(partial.gaps, [{ start: "2024-01-01", end: "2024-12-31" }]);
  assert.strictEqual(partial.covers.length, 1);
  assert.strictEqual(partial.covers[0].id, "y2025");
  assert.strictEqual(
    db.gapCostNotice(partial.gaps, 1.28),
    "Reusing saved data + fetching missing range (2024-01-01 to 2024-12-31) — Estimated cost: $1.28"
  );
  var outright = {
    id: "outright",
    symbol: "mnqh5",
    start: Date.parse("2025-01-02T00:00:00Z"),
    end: Date.parse("2025-12-30T22:00:00Z")
  };
  assert.deepStrictEqual(db.coveragePlan([outright], "MNQ", "2025-01-01", "2025-12-31").gaps, []);
  var y2024 = {
    id: "y2024",
    symbol: "MNQ",
    start: Date.parse("2024-01-02T00:00:00Z"),
    end: Date.parse("2024-12-30T23:00:00Z")
  };
  var both = db.coveragePlan([y2024, y2025, { id: "es", symbol: "ES.v.0", start: y2024.start, end: y2025.end }], "MNQ", "2024-01-01", "2025-12-31");
  assert.deepStrictEqual(both.gaps, []);
  assert.deepStrictEqual(both.covers.map(function (row) { return row.id; }), ["y2024", "y2025"]);
  var spring = { id: "spr", symbol: "MNQH5", start: Date.parse("2025-01-02T00:00:00Z"), end: Date.parse("2025-06-30T20:00:00Z") };
  var fall = { id: "fall", symbol: "MNQ", start: Date.parse("2025-08-01T00:00:00Z"), end: Date.parse("2025-12-31T20:00:00Z") };
  assert.deepStrictEqual(db.coveragePlan([spring, fall], "MNQ", "2025-01-01", "2025-12-31").gaps, [
    { start: "2025-07-01", end: "2025-07-31" }
  ]);
  assert.strictEqual(
    db.gapCostNotice([
      { start: "2024-01-01", end: "2024-05-31" },
      { start: "2024-07-01", end: "2024-12-31" }
    ], 2.5),
    "Reusing saved data + fetching missing ranges (2024-01-01 to 2024-05-31, 2024-07-01 to 2024-12-31) — Estimated cost: $2.50"
  );
  var jan3 = { id: "jan3", symbol: "MNQ", start: Date.parse("2025-01-03T23:00:00Z"), end: Date.parse("2025-12-29T21:00:00Z") };
  assert.deepStrictEqual(db.coveragePlan([jan3], "MNQ", "2025-01-01", "2025-12-31").gaps, []);
  var jan4 = { id: "jan4", symbol: "MNQ", start: Date.parse("2025-01-04T00:00:00Z"), end: Date.parse("2025-12-31T21:00:00Z") };
  assert.deepStrictEqual(db.coveragePlan([jan4], "MNQ", "2025-01-01", "2025-12-31").gaps, [
    { start: "2025-01-01", end: "2025-01-03" }
  ]);
  var old = { id: "old", symbol: "MNQ", start: Date.parse("2020-01-02T00:00:00Z"), end: Date.parse("2020-12-31T00:00:00Z") };
  var missed = db.coveragePlan([old], "MNQ", "2024-01-01", "2024-12-31");
  assert.deepStrictEqual(missed.gaps, [{ start: "2024-01-01", end: "2024-12-31" }]);
  assert.strictEqual(missed.covers.length, 0);
  var merged = db.mergeBars([
    [{ t: 300, o: 1 }, { t: 100, o: 2 }],
    [{ t: 100, o: 9 }, { t: 200, o: 3 }]
  ]);
  assert.deepStrictEqual(merged.map(function (bar) { return bar.t; }), [100, 200, 300]);
  assert.strictEqual(merged[0].o, 2);
  assert.strictEqual(merged.length, 3);
  var extended = db.mergeBars([
    [
      { t: Date.parse("2025-01-02T14:30:00Z"), o: 1 },
      { t: Date.parse("2025-12-31T21:00:00Z"), o: 1 }
    ],
    [
      { t: Date.parse("2020-01-02T14:30:00Z"), o: 2 },
      { t: Date.parse("2025-06-01T14:30:00Z"), o: 3 }
    ]
  ]);
  assert.strictEqual(extended[0].t, Date.parse("2020-01-02T14:30:00Z"));
  assert.strictEqual(
    db.mergedFilename("MNQ", extended[0].t, extended[extended.length - 1].t),
    "MNQ 2020-01-02 to 2025-12-31.csv"
  );
  assert.strictEqual(db.rootOf("MNQ 2020-01-02 to 2025-12-31.csv"), "MNQ");
  assert.strictEqual(db.mergedFilename("ES", Date.parse("2024-03-01T00:00:00Z"), Date.parse("2024-03-02T00:00:00Z")), "ES 2024-03-01 to 2024-03-02.csv");
});

check("pine preset plots EMA 9 and shades a rising environment", function () {
  var preset = pine.preset();
  var info = pine.inspect(preset.source);
  assert.strictEqual(info.ok, true);
  assert.strictEqual(info.overlay, true);
  assert.strictEqual(info.title, "TSC Momentum Setup (Pine)");
  assert.ok(info.inputs.some(function (input) { return input.id === "emaLen" && input.def === 9; }));
  var bars = [];
  var price = 100;
  for (var i = 0; i < 180; i++) {
    var move = 0.15 + i * 0.04;
    var open = price;
    var close = price + move;
    bars.push({
      t: Date.UTC(2024, 0, 2, 14, 30) + i * 60000,
      o: open,
      h: Math.max(open, close) + 0.05,
      l: Math.min(open, close) - 0.02,
      c: close,
      v: 1000
    });
    price = close;
  }
  var run = pine.run(preset.source, bars, { inputs: { emaLen: 9, shadeBars: 5 } });
  assert.strictEqual(run.ok, true);
  assert.strictEqual(run.plots.length, 1);
  assert.strictEqual(run.plots[0].title, "EMA 9");
  assert.ok(run.plots[0].values[7] == null);
  assert.ok(run.plots[0].values[8] != null);
  assert.ok(run.backgrounds.filter(Boolean).length >= 5);
  var closes = bars.map(function (bar) { return bar.c; });
  var ema = engine.ema(closes, 9);
  var diff = Math.abs(ema[40] - run.plots[0].values[40]);
  assert.ok(diff < 1e-6);
  var shorter = pine.run("plot(ta.ema(close, 9))", bars.slice(0, 40));
  var longer = pine.run("plot(ta.ema(close, 9))", bars.slice(0, 41));
  assert.strictEqual(shorter.plots[0].values[30], longer.plots[0].values[30]);
});

check("pine reports TradingView-only calls without throwing", function () {
  var source = [
    "//@version=5",
    "indicator(\"Bad\", overlay=true)",
    "x = request.security(syminfo.tickerid, \"D\", close)",
    "strategy.entry(\"L\", strategy.long)",
    "line.new(bar_index, high, bar_index, low)",
    "plot(close)"
  ].join("\n");
  var info = pine.inspect(source);
  assert.strictEqual(info.ok, true);
  assert.ok(info.warnings.join(" ").indexOf("request.security") !== -1);
  assert.ok(info.warnings.join(" ").indexOf("TradingView-only") !== -1);
  var run = pine.run(source, [{ t: 1, o: 1, h: 2, l: 0.5, c: 1.5, v: 10 }]);
  assert.strictEqual(run.ok, true);
  assert.strictEqual(run.plots[0].values[0], 1.5);
});

check("pine var, functions, macd tuples, and if", function () {
  var counter = pine.run("var n = 0\nn := n + 1\nplot(n)", [
    { t: 1, o: 1, h: 1, l: 1, c: 1, v: 1 },
    { t: 2, o: 1, h: 1, l: 1, c: 1, v: 1 },
    { t: 3, o: 1, h: 1, l: 1, c: 1, v: 1 }
  ]);
  assert.deepStrictEqual(counter.plots[0].values, [1, 2, 3]);
  var fn = pine.run("double(x) =>\n    x * 2\nplot(double(close))", [
    { t: 1, o: 1, h: 2, l: 1, c: 3, v: 1 }
  ]);
  assert.strictEqual(fn.plots[0].values[0], 6);
  var branched = pine.run("x = if close > open\n    1\nelse\n    -1\nplot(x)", [
    { t: 1, o: 2, h: 3, l: 1, c: 1, v: 1 },
    { t: 2, o: 1, h: 3, l: 1, c: 2, v: 1 }
  ]);
  assert.deepStrictEqual(branched.plots[0].values, [-1, 1]);
  var bars = [];
  for (var i = 0; i < 40; i++) {
    bars.push({ t: Date.UTC(2024, 0, 2, 14, 30) + i * 60000, o: 100 + i, h: 102 + i, l: 99 + i, c: 101 + i, v: 50 });
  }
  var macd = pine.run("[a, b, c] = ta.macd(close, 12, 26, 9)\nplot(a)", bars);
  assert.strictEqual(macd.ok, true);
  assert.ok(macd.plots[0].values[35] == null || typeof macd.plots[0].values[35] === "number");
});

check("pine accepts typed vars, underscore tuples, and alertcondition", function () {
  var source = [
    "//@version=5",
    "indicator(\"Sean Momentum Setup\", overlay=true)",
    "emaLen      = input.int(9, \"EMA length\")",
    "allowShorts = input.bool(true, \"Show shorts\")",
    "minBars     = input.int(5, \"Bars for strong environment\")",
    "ema9 = ta.ema(close, emaLen)",
    "[p1, m1, a1] = ta.dmi(14, 14)",
    "[p2, m2, a2] = ta.dmi(9, 9)",
    "[p3, m3, a3] = ta.dmi(6, 21)",
    "adxUp  = a1 > a1[1] and a2 > a2[1] and a3 > a3[1]",
    "diBull = p1 > m1 and p2 > m2 and p3 > m3",
    "diBear = m1 > p1 and m2 > p2 and m3 > p3",
    "[_, _, h1] = ta.macd(close, 12, 36, 9)",
    "[_, _, h2] = ta.macd(close, 9, 12, 14)",
    "bullEnv = adxUp and diBull and h1 > 0 and h2 > 0 and close > ema9",
    "bearEnv = allowShorts and adxUp and diBear and h1 < 0 and h2 < 0 and close < ema9",
    "var int bullCount = 0",
    "var int bearCount = 0",
    "bullCount := bullEnv ? bullCount + 1 : 0",
    "bearCount := bearEnv ? bearCount + 1 : 0",
    "bullStrong    = bullCount >= minBars",
    "bearStrong    = bearCount >= minBars",
    "bullStrongNew = bullCount == minBars",
    "bearStrongNew = bearCount == minBars",
    "longSig  = bullStrong and low <= ema9",
    "shortSig = bearStrong and high >= ema9",
    "longNew  = longSig and not longSig[1]",
    "shortNew = shortSig and not shortSig[1]",
    "envEnded = (bullEnv[1] and not bullEnv) or (bearEnv[1] and not bearEnv)",
    "plot(ema9, \"EMA 9\", color.orange)",
    "envColor = bullStrong ? color.new(color.green, 70) : bearStrong ? color.new(color.red, 70) : na",
    "bgcolor(envColor)",
    "plotshape(longNew,  \"Long\",  shape.triangleup,   location.belowbar, color.green, size=size.small)",
    "plotshape(shortNew, \"Short\", shape.triangledown, location.abovebar, color.red,   size=size.small)",
    "alertcondition(longNew,  \"Long setup\",  \"NQ long: 5+ bar environment + touched EMA 9\")",
    "alertcondition(shortNew, \"Short setup\", \"NQ short: 5+ bar environment + touched EMA 9\")",
    "alertcondition(envEnded, \"Environment ended\", \"NQ: environment is off\")",
    "alertcondition(bullStrongNew, \"Bull environment 5+ bars\", \"NQ: bullish environment on for 5 bars\")",
    "alertcondition(bearStrongNew, \"Bear environment 5+ bars\", \"NQ: bearish environment on for 5 bars\")",
    "alertcondition(bullStrongNew or bearStrongNew, \"Environment appears\", \"NQ: your environment just appeared (5+ bars)\")"
  ].join("\n");
  var info = pine.inspect(source);
  assert.strictEqual(info.ok, true, info.error);
  assert.deepStrictEqual(info.warnings, []);
  var bars = [];
  for (var i = 0; i < 80; i++) {
    var base = 100 + Math.sin(i / 4) * 3 + i * 0.15;
    bars.push({ t: Date.UTC(2024, 0, 2, 14, 30) + i * 60000, o: base, h: base + 1.2, l: base - 1.1, c: base + 0.4, v: 40 + i });
  }
  var run = pine.run(source, bars);
  assert.strictEqual(run.ok, true, run.error);
  assert.deepStrictEqual(run.warnings, []);
  assert.ok(run.plots.length >= 1);
  assert.strictEqual(run.shapes.length, 2);
  assert.strictEqual(run.shapes[0].style, "shape.triangleup");
  assert.strictEqual(run.shapes[0].location, "location.belowbar");
  assert.strictEqual(run.shapes[1].style, "shape.triangledown");
  assert.strictEqual(run.shapes[1].location, "location.abovebar");
});

check("session list stays metadata and deletes stay tombstoned", function () {
  var store = require("./store.js");
  var select = store.sessionIndexSelect();
  assert.ok(select.indexOf("data,") === -1);
  assert.ok(select.indexOf("data->>id") !== -1);
  assert.ok(select.indexOf("symbol") !== -1);
  var bars = [];
  for (var i = 0; i < 1000; i++) bars.push({ t: i, o: 1, h: 2, l: 0.5, c: 1.5, v: 3 });
  var book = {
    version: 1,
    activeId: "keep",
    sessions: [
      { id: "keep", name: "Keep", symbol: "MNQ", status: "active", updatedAt: "2024-02-01T00:00:00.000Z", summary: { trades: 2 }, accounts: [], bars: bars },
      { id: "drop", name: "Drop", symbol: "ES", status: "active", updatedAt: "2024-01-01T00:00:00.000Z", tradeCount: 4, accountCount: 1, totalSpent: 150, bars: bars }
    ],
    datasets: []
  };
  var listed = store.sessionMeta(book.sessions[1]);
  assert.strictEqual(listed.tradeCount, 4);
  assert.strictEqual(listed.accountCount, 1);
  assert.strictEqual(listed.totalSpent, 150);
  assert.strictEqual(listed.symbol, "ES");
  var removed = store.applySessionDeletes(book, ["drop"], {});
  assert.strictEqual(removed.book.sessions.length, 1);
  assert.strictEqual(removed.book.sessions[0].id, "keep");
  assert.ok(removed.tombstones.drop);
  var resurrected = store.mergeSessionBooks(removed.book, [
    { id: "cloud-drop", name: "Drop", created_at: "2024-01-01T00:00:00.000Z", updated_at: "2024-06-01T00:00:00.000Z", data: { id: "drop", name: "Drop", updatedAt: "2024-06-01T00:00:00.000Z", bars: bars } },
    { id: "cloud-keep", name: "Keep", created_at: "2024-01-01T00:00:00.000Z", updated_at: "2024-01-15T00:00:00.000Z", data: { id: "keep", name: "Keep", updatedAt: "2024-01-15T00:00:00.000Z" } }
  ], removed.tombstones);
  assert.strictEqual(resurrected.book.sessions.length, 1);
  assert.strictEqual(resurrected.book.sessions[0].id, "keep");
  assert.strictEqual(resurrected.book.sessions[0].bars, bars);
  var started = Date.now();
  for (var n = 0; n < 50; n++) store.sessionMeta(book.sessions[0]);
  var metaMs = Date.now() - started;
  assert.ok(metaMs < 200, "metadata listing stayed cheap (" + metaMs + "ms)");
});

check("pine playback can skip a lookback prefix", function () {
  var pine = require("./pine.js");
  var bars = [];
  for (var i = 0; i < 400; i++) {
    bars.push({ t: Date.UTC(2024, 0, 2, 14, 30) + i * 60000, o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i, v: 10 });
  }
  var source = "indicator(\"ema\", overlay=true)\nplot(ta.ema(close, 9))";
  var full = pine.run(source, bars);
  var fast = pine.run(source, bars, { lookback: 40 });
  assert.strictEqual(full.ok, true, full.error);
  assert.strictEqual(fast.ok, true, fast.error);
  assert.strictEqual(fast.plots.length, 1);
  var fullLast = full.plots[0].values[full.plots[0].values.length - 1];
  var fastLast = fast.plots[0].values[fast.plots[0].values.length - 1];
  assert.ok(fullLast != null && isFinite(fullLast));
  assert.ok(fastLast != null && isFinite(fastLast));
});

check("windowed chart keeps a cursor slice and expands at the left edge", function () {
  var win = require("./chart-window.js");
  var bars = [];
  for (var i = 0; i < 120000; i++) bars.push(i);
  assert.strictEqual(bars.length, 120000);
  assert.strictEqual(win.barsPerCandle(60000, 60000), 1);
  assert.strictEqual(win.barsPerCandle(300000, 60000), 5);
  var opened = win.planWindow({
    barCount: bars.length,
    cursor: bars.length - 1,
    barsPerCandle: 1
  });
  assert.strictEqual(opened.mode, "rebuild");
  assert.strictEqual(opened.to, bars.length - 1);
  assert.strictEqual(opened.to - opened.from + 1, win.TARGET);
  assert.strictEqual(opened.warmupFrom, opened.from - win.WARMUP);
  assert.ok(opened.warmup >= 500 && opened.warmup <= 1000);
  var stepped = win.planWindow({
    barCount: bars.length,
    cursor: opened.to + 1 > bars.length - 1 ? opened.to : opened.cursor,
    barsPerCandle: 1,
    prev: opened
  });
  assert.strictEqual(stepped.mode, "hold");
  var advanced = win.planWindow({
    barCount: bars.length + 1,
    cursor: opened.to + 1,
    barsPerCandle: 1,
    prev: opened
  });
  assert.strictEqual(advanced.mode, "extend");
  assert.strictEqual(advanced.from, opened.from);
  assert.strictEqual(advanced.to, opened.to + 1);
  var full = win.planWindow({
    barCount: 80000,
    cursor: win.MAX,
    barsPerCandle: 1,
    prev: { from: 0, to: win.MAX - 1, barsPerCandle: 1, warmupFrom: 0 }
  });
  assert.strictEqual(full.mode, "slide");
  assert.strictEqual(full.to, win.MAX);
  assert.ok(full.to - full.from + 1 <= win.MAX);
  assert.ok(full.from > 0);
  var edge = win.planWindow({
    barCount: bars.length,
    cursor: 90000,
    barsPerCandle: 1,
    prev: { from: 40000, to: 61999, barsPerCandle: 1, warmupFrom: 39200 },
    edge: true,
    visibleFrom: 8,
    visibleTo: 40,
    seriesLength: 22000,
    follow: false
  });
  assert.strictEqual(edge.mode, "slide");
  assert.ok(edge.from < 40000);
  assert.ok(edge.to - edge.from + 1 <= win.MAX);
  assert.strictEqual(edge.warmupFrom, Math.max(0, edge.from - win.WARMUP));
  var jumped = win.planWindow({
    barCount: bars.length,
    cursor: 1500,
    barsPerCandle: 1,
    prev: opened,
    jump: true
  });
  assert.strictEqual(jumped.mode, "rebuild");
  assert.strictEqual(jumped.to, 1500);
  assert.strictEqual(jumped.from, 0);
  var focused = win.planWindow({
    barCount: bars.length,
    cursor: 90000,
    barsPerCandle: 1,
    prev: { from: 68000, to: 90000, barsPerCandle: 1 },
    focusIndex: 1000
  });
  assert.ok(focused.from <= 1000);
  assert.ok(focused.to >= 1000);
  assert.ok(focused.to < 90000);
  assert.strictEqual(focused.cursor, 90000);
  var near = win.planWindow({
    barCount: bars.length,
    cursor: 90000,
    barsPerCandle: 1,
    focusIndex: 89000
  });
  assert.strictEqual(near.to, 90000);
  assert.ok(near.from <= 89000);
  assert.strictEqual(near.cursor, 90000);
  var offset = win.plottedOffset([
    { to: 10 },
    { to: 20 },
    { to: 30 }
  ], 21);
  assert.strictEqual(offset, 2);
  assert.strictEqual(bars.length, 120000);
  var closes = [];
  for (var c = 0; c < 4000; c++) closes.push(100 + Math.sin(c / 12));
  var emaFull = engine.ema(closes, 200);
  var warmed = engine.ema(closes.slice(closes.length - (win.TARGET > closes.length ? closes.length : 2200) - win.WARMUP), 200);
  var fullLast = emaFull[emaFull.length - 1];
  var warmLast = warmed[warmed.length - 1];
  assert.ok(Math.abs(fullLast - warmLast) < 0.02);
});

check("resample uses the worker when present and the sync fallback otherwise", function () {
  var jobs = require("./data-jobs.js");
  var bars = [];
  for (var i = 0; i < 12; i++) {
    bars.push({ t: Date.UTC(2024, 0, 2, 14, 30) + i * 60000, o: 10 + i, h: 11 + i, l: 9 + i, c: 10.5 + i, v: 3 });
  }
  var sync = jobs.resampleSync(bars, 0, 11, 120000);
  var direct = engine.aggregate(bars, 0, 11, 120000);
  assert.strictEqual(sync.length, direct.length);
  assert.strictEqual(sync[0].o, direct[0].o);
  assert.strictEqual(sync[sync.length - 1].c, direct[direct.length - 1].c);
  assert.strictEqual(sync[0].from, 0);
  function FakeWorker() {
    this.postMessage = function (msg) {
      var self = this;
      Promise.resolve(jobs.handleJob(msg)).then(function (result) {
        if (self.onmessage) self.onmessage({ data: { ok: true, id: msg.id, result: result } });
      });
    };
    this.terminate = function () {};
  }
  return jobs.resample(bars, 2, 11, 120000, { Worker: FakeWorker, forceWorker: true }).then(function (candles) {
    var expected = engine.aggregate(bars, 2, 11, 120000);
    assert.strictEqual(candles.length, expected.length);
    assert.strictEqual(candles[0].from, expected[0].from);
    assert.strictEqual(candles[0].o, expected[0].o);
    assert.strictEqual(candles[candles.length - 1].c, expected[expected.length - 1].c);
    return jobs.resample(bars, 0, 11, 60000, { Worker: null });
  }).then(function (fallback) {
    assert.strictEqual(fallback.length, bars.length);
    assert.strictEqual(fallback[3].c, bars[3].c);
    var parsed = jobs.handleJob({
      op: "parse",
      text: "ts_event,open,high,low,close,volume,symbol\n2024-01-02T14:30:00.000000000Z,10,11,9,10.5,3,MNQH4\n",
      options: { symbol: "MNQH4" }
    });
    assert.strictEqual(parsed.ok, true);
    assert.strictEqual(parsed.bars.length, 1);
    var packed = jobs.handleJob({ op: "gzip", bytes: new Uint8Array([7, 8, 9]) });
    var unpacked = jobs.handleJob({ op: "gunzip", bytes: packed });
    assert.strictEqual(unpacked[0], 7);
    assert.strictEqual(unpacked[2], 9);
    var prep = jobs.handleJob({
      op: "backfill",
      usedBytes: 0,
      metas: [
        { id: "ds-wide", filename: "wide.csv", symbol: "MNQ", barMs: 60000, start: Date.UTC(2020, 0, 1), end: Date.UTC(2025, 11, 31), storagePath: "user/wide.json.gz", compressedBytes: 100, onDevice: true, local: true },
        { id: "ds-year", filename: "2025.csv", symbol: "MNQH5", barMs: 60000, start: Date.UTC(2025, 0, 2), end: Date.UTC(2025, 11, 30), storagePath: "", compressedBytes: 40, onDevice: true, local: true }
      ]
    });
    assert.strictEqual(prep.length, 0);
  });
});

check("redundant subset datasets are pruned and sessions remap onto the superset", function () {
  var store = require("./store.js");
  var wideStart = Date.UTC(2020, 0, 1);
  var wideEnd = Date.UTC(2025, 11, 31);
  var year = Date.UTC(2021, 0, 1);
  var barMs = 60000;
  var datasets = [
    { id: "ds-wide", symbol: "MNQ", filename: "MNQ 2020-2025", barMs: barMs, start: wideStart, end: wideEnd, barCount: 2000000, onDevice: true, local: true, savedAt: "2026-01-01T00:00:00.000Z" },
    { id: "ds-2025", symbol: "MNQH5", filename: "2025.csv", barMs: barMs, start: Date.UTC(2025, 0, 2), end: Date.UTC(2025, 11, 30), barCount: 300000, onDevice: true, local: true, savedAt: "2026-02-01T00:00:00.000Z" },
    { id: "ds-mid", symbol: "MNQ.v.0", filename: "2021-2023.csv", barMs: barMs, start: Date.UTC(2021, 0, 4), end: Date.UTC(2023, 11, 29), barCount: 800000, onDevice: true, local: true, savedAt: "2024-01-01T00:00:00.000Z" },
    { id: "ds-span", symbol: "MNQ", filename: "2021-2025.csv", barMs: barMs, start: year, end: Date.UTC(2025, 11, 30), barCount: 1500000, onDevice: true, local: true, savedAt: "2025-06-01T00:00:00.000Z" },
    { id: "ds-es", symbol: "ES", filename: "ES 2025.csv", barMs: barMs, start: Date.UTC(2025, 0, 2), end: Date.UTC(2025, 11, 30), barCount: 10, onDevice: true, local: true },
    { id: "ds-5m", symbol: "MNQ", filename: "MNQ 5m.csv", barMs: 300000, start: Date.UTC(2025, 0, 2), end: Date.UTC(2025, 11, 30), barCount: 10, onDevice: true, local: true },
    { id: "ds-overlap", symbol: "MNQ", filename: "overlap.csv", barMs: barMs, start: Date.UTC(2019, 0, 1), end: Date.UTC(2021, 5, 1), barCount: 10, onDevice: true, local: true },
    { id: "ds-cloud", symbol: "MNQ", filename: "cloud-only.csv", barMs: barMs, start: Date.UTC(2018, 0, 1), end: Date.UTC(2026, 0, 1), barCount: 10, onDevice: false, local: false, storagePath: "user/cloud.json.gz" }
  ];
  var trade = { id: "t1", pnl: 42, entryIndex: 4, exitIndex: 9, entryTime: Date.UTC(2025, 0, 2), notes: "kept" };
  var sessions = [{
    id: "sess-1",
    name: "Morning",
    datasetId: "ds-2025",
    cursor: 12,
    notes: "still here",
    trades: [trade],
    position: { side: "long", entryIndex: 4, entry: 100 },
    drawings: [{ id: "d1", type: "trend" }]
  }];
  var plan = store.planDatasetPrune(datasets, sessions);
  var dropped = plan.drop.map(function (item) { return item.id; }).sort();
  assert.deepStrictEqual(dropped, ["ds-2025", "ds-mid", "ds-span"]);
  assert.strictEqual(plan.remap["ds-2025"], "ds-wide");
  assert.strictEqual(plan.remap["ds-mid"], "ds-wide");
  assert.strictEqual(plan.remap["ds-span"], "ds-wide");
  assert.strictEqual(plan.remap["ds-es"], undefined);
  assert.strictEqual(plan.remap["ds-5m"], undefined);
  assert.strictEqual(plan.remap["ds-overlap"], undefined);
  assert.strictEqual(plan.remap["ds-cloud"], undefined);
  var session = plan.sessions[0];
  var delta = Math.round((Date.UTC(2025, 0, 2) - wideStart) / barMs);
  assert.strictEqual(session.id, "sess-1");
  assert.strictEqual(session.name, "Morning");
  assert.strictEqual(session.notes, "still here");
  assert.strictEqual(session.datasetId, "ds-wide");
  assert.strictEqual(session.cursor, 12 + delta);
  assert.strictEqual(session.trades.length, 1);
  assert.strictEqual(session.trades[0].pnl, 42);
  assert.strictEqual(session.trades[0].entryIndex, 4 + delta);
  assert.strictEqual(session.trades[0].exitIndex, 9 + delta);
  assert.strictEqual(session.trades[0].entryTime, trade.entryTime);
  assert.strictEqual(session.position.entry, 100);
  assert.strictEqual(session.position.entryIndex, 4 + delta);
  assert.strictEqual(session.position.side, "long");
  assert.strictEqual(session.drawings.length, 1);
  assert.strictEqual(session.drawings[0].id, "d1");
  assert.strictEqual(sessions[0].datasetId, "ds-2025");
  assert.strictEqual(sessions[0].trades[0].entryIndex, 4);
  assert.strictEqual(plan.shifts["ds-2025"], delta);
  var pending = store.datasetsToBackfill([
    { id: "ds-wide", filename: "wide.csv", symbol: "MNQ", barMs: barMs, start: wideStart, end: wideEnd, storagePath: "user/wide.json.gz", compressedBytes: 80, onDevice: true, local: true, savedAt: "2026-01-01T00:00:00.000Z" },
    { id: "ds-2025", filename: "2025.csv", symbol: "MNQ", barMs: barMs, start: Date.UTC(2025, 0, 2), end: Date.UTC(2025, 11, 30), storagePath: "", compressedBytes: 40, onDevice: true, local: true, savedAt: "2026-02-01T00:00:00.000Z" }
  ], 0);
  assert.strictEqual(pending.length, 0);
});

check("chunked bars pack, range-load, migrate, and cache", function () {
  var store = require("./store.js");
  store.clearChunkCache();
  var price = 21000.25;
  var bars = [
    { t: 60000, o: price, h: price + 1, l: price - 1, c: price + 0.5, v: 3 },
    { t: 120000, o: 2, h: 3, l: 1, c: 2.5, v: 4 }
  ];
  var packed = store.packBars(bars);
  assert.ok(packed instanceof Float64Array);
  assert.strictEqual(packed.length, 12);
  var back = store.unpackBars(packed);
  assert.strictEqual(back.length, 2);
  assert.strictEqual(back[0].t, 60000);
  assert.strictEqual(back[0].o, price);
  assert.strictEqual(back[1].c, 2.5);
  var dataset = { id: "ds-pack", name: "n", symbol: "MNQ", source: "csv", barMs: 60000, bars: bars };
  var meta = { id: "ds-pack", name: "n", symbol: "MNQ", source: "csv", barMs: 60000 };
  assert.strictEqual(
    store.sha256Bytes(store.datasetPayloadBytes(dataset)),
    store.sha256Bytes(store.datasetPayloadBytesFromPacked(meta, packed))
  );
  assert.strictEqual(
    store.sha256Bytes(store.tuplesJsonBytes(packed)),
    store.sha256Bytes(JSON.stringify(store.compactBars(bars)))
  );

  var index = [];
  for (var i = 0; i < 42; i++) {
    index.push([i * 50000 * 60000, ((i + 1) * 50000 - 1) * 60000, 50000]);
  }
  var edge = store.sliceSpec(index, index[10][0] + 1000, 22800, 2000);
  assert.ok(edge.to >= edge.from);
  assert.ok(edge.to - edge.from + 1 <= 2);
  assert.ok(edge.from <= 10 && edge.to >= 10);
  var midTs = index[10][0] + (index[10][1] - index[10][0]) / 2;
  var one = store.sliceSpec(index, midTs, 22800, 2000);
  assert.strictEqual(one.from, 10);
  assert.strictEqual(one.to, 10);
  var span = store.chunksForIndexRange(index, 50000 * 10 + 100, 50000 * 10 + 40000);
  assert.deepStrictEqual(span.chunks, [10]);
  assert.strictEqual(span.origin, 50000 * 10);

  var n = 50001;
  var tuples = new Array(n);
  for (var t = 0; t < n; t++) tuples[t] = [t * 60000, 1, 2, 0.5, 1.5, 3];
  var legacy = { id: "ds-legacy", name: "legacy.csv", symbol: "MNQ", source: "csv", barMs: 60000, bars: tuples };
  var migrated = store.migrateLegacyDataset(legacy);
  assert.strictEqual(migrated.meta.chunked, true);
  assert.strictEqual(migrated.parts.length, 2);
  assert.strictEqual(migrated.stub.bars.length, 0);
  assert.strictEqual(migrated.stub.chunked, true);
  var total = 0;
  migrated.parts.forEach(function (part) { total += part.length / 6; });
  assert.strictEqual(total, n);
  assert.strictEqual(store.unpackBars(migrated.parts[0])[0].t, 0);
  assert.strictEqual(store.unpackBars(migrated.parts[1])[0].t, 50000 * 60000);
  assert.strictEqual(store.unpackBars(migrated.parts[1])[0].c, 1.5);

  store.stageLegacyDataset(legacy);
  var boundaryStart = 49990 * 60000;
  var boundaryEnd = 50010 * 60000;
  return store.loadDatasetRange("ds-legacy", boundaryStart, boundaryEnd).then(function (slice) {
    assert.ok(slice);
    assert.strictEqual(slice.migrated, true);
    assert.strictEqual(slice.cacheHit, false);
    assert.strictEqual(slice.bars.length, 11);
    assert.ok(slice.bars[0].t >= boundaryStart);
    assert.ok(slice.bars[slice.bars.length - 1].t <= boundaryEnd);
    assert.strictEqual(slice.barCount, n);
    assert.strictEqual(slice.bars[0].t, 49990 * 60000);
    assert.strictEqual(slice.bars[10].t, 50000 * 60000);
    var before = store.chunkCacheStats().reads;
    return store.loadDatasetRange("ds-legacy", boundaryStart, boundaryEnd).then(function (again) {
      assert.strictEqual(again.cacheHit, true);
      assert.strictEqual(again.storageRead, false);
      assert.strictEqual(again.bars.length, 11);
      assert.strictEqual(again.bars[10].c, 1.5);
      assert.ok(store.chunkCacheStats().hits >= 1);
      assert.strictEqual(store.chunkCacheStats().reads, before);
      return store.loadDatasetRange("ds-legacy", 0, (n - 1) * 60000);
    });
  }).then(function (full) {
    assert.strictEqual(full.bars.length, n);
    assert.strictEqual(full.bars[0].t, 0);
    assert.strictEqual(full.bars[n - 1].t, (n - 1) * 60000);
    store.clearChunkCache();
    store.stageChunkedDataset(migrated);
    var coldBefore = store.chunkCacheStats().reads;
    return store.loadDatasetRange("ds-legacy", boundaryStart, boundaryEnd).then(function (cold) {
      assert.strictEqual(cold.cacheHit, false);
      assert.strictEqual(cold.storageRead, true);
      assert.strictEqual(cold.chunksTouched, 2);
      assert.ok(store.chunkCacheStats().reads > coldBefore);
      assert.ok(store.chunkCacheStats().size <= store.CHUNK_CACHE_MAX);
      return store.loadDatasetRange("ds-legacy", boundaryStart, boundaryEnd);
    });
  }).then(function (warm) {
    assert.strictEqual(warm.cacheHit, true);
      assert.strictEqual(warm.bars.length, 11);
    var cursor = store.ensureDatasetCursor("ds-legacy", 50000, 30, 10);
    return cursor;
  }).then(function (around) {
    assert.ok(around.bars.length <= 41);
    assert.strictEqual(around.origin, 49970);
    assert.strictEqual(around.bars[30].t, 50000 * 60000);
    assert.strictEqual(around.alignCursor, true);
    var pick = store.metaForPick({
      id: "ds-mnq",
      symbol: "MNQ",
      filename: "MNQ.csv",
      barCount: 2100000,
      barMs: 60000,
      start: Date.UTC(2020, 0, 1),
      end: Date.UTC(2024, 0, 1),
      onDevice: true,
      storagePath: ""
    });
    assert.strictEqual(pick.ready, true);
    assert.strictEqual(pick.barCount, 2100000);
    assert.strictEqual(pick.symbol, "MNQ");
    assert.strictEqual(pick.startTs, Date.UTC(2020, 0, 1));
    assert.strictEqual(pick.endTs, Date.UTC(2024, 0, 1));
    assert.strictEqual(pick.availability, "local");
    assert.strictEqual(pick.dataset.metaOnly, true);
    assert.strictEqual(pick.dataset.bars, null);
    assert.ok(!pick.bars);
    var other = store.metaForPick({ id: "ds-x", symbol: "ES", barCount: 10, start: 1, end: 2, onDevice: false, storagePath: "" });
    assert.strictEqual(other.ready, false);
    assert.strictEqual(other.availability, "other");
    var raw = new Uint8Array([1, 2, 3, 4, 5, 9, 8, 7]);
    return store.gzipBytes(raw).then(function (gz) {
      assert.ok(gz && gz.length > 0);
      return store.gunzipBytes(gz);
    }).then(function (plain) {
      assert.strictEqual(plain.length, raw.length);
      for (var b = 0; b < raw.length; b++) assert.strictEqual(plain[b], raw[b]);
    });
  });
});

check("prop firm one-click locks and date field calendar", function () {
  var catalog = require("./data/prop-firms.json");
  function firm(id) {
    for (var i = 0; i < catalog.firms.length; i++) if (catalog.firms[i].id === id) return catalog.firms[i];
    return null;
  }
  var apex = firm("apex");
  var bulenox = firm("bulenox");
  var funded = firm("fundednext");
  assert.ok(apex && bulenox && funded);
  assert.ok(engine.planChooserVisible(apex.plans.length));
  assert.strictEqual(engine.planChooserVisible(1), false);
  var intraday = null;
  apex.plans.forEach(function (plan) { if (plan.id === "apex_intraday_standard") intraday = plan; });
  assert.ok(intraday && intraday.sizes.length >= 4);
  var locks = engine.catalogFieldLocks(intraday.sizes[0]);
  assert.strictEqual(locks.dailyLoss.offered, false);
  assert.strictEqual(locks.dailyLoss.locked, true);
  assert.strictEqual(locks.dailyLoss.label, "No daily loss limit");
  assert.strictEqual(locks.drawdown.locked, true);
  assert.strictEqual(locks.drawdown.value, "intraday");
  assert.strictEqual(locks.drawdown.label, "Trailing intraday");
  assert.strictEqual(locks.startBalance, 25000);
  assert.ok(locks.evalFee.offered && locks.evalFee.value > 0);
  assert.ok(locks.activation.offered && locks.activation.value > 0);
  var eod = null;
  bulenox.plans.forEach(function (plan) { if (plan.id === "bulenox_eod") eod = plan; });
  var eodLocks = engine.catalogFieldLocks(eod.sizes[1]);
  assert.strictEqual(eodLocks.dailyLoss.value, 1100);
  assert.strictEqual(eodLocks.activation.value, 148);
  assert.strictEqual(eodLocks.drawdown.value, "eod");
  var rapid = null;
  funded.plans.forEach(function (plan) { if (plan.id === "fn_rapid_pro") rapid = plan; });
  var rapidLocks = engine.catalogFieldLocks(rapid.sizes[0]);
  assert.strictEqual(rapidLocks.dailyLoss.label, "No daily loss limit");
  assert.strictEqual(rapidLocks.activation.label, "Not offered");
  assert.strictEqual(rapidLocks.profitTarget.value, 1500);
  assert.strictEqual(engine.datePickerOnInput(false, "", "db-start"), "open");
  assert.strictEqual(engine.datePickerOnInput(true, "db-start", "db-start"), "stay");
  assert.strictEqual(engine.datePickerOnInput(true, "db-start", "db-end"), "open");
  catalog.firms.forEach(function (row) {
    assert.ok(row.plans.length > 0, row.id);
    row.plans.forEach(function (plan) {
      assert.ok(plan.sizes.length > 0, plan.id);
      plan.sizes.forEach(function (size) {
        assert.ok(size.accountSize > 0);
        assert.ok(Object.prototype.hasOwnProperty.call(size, "maxDrawdown"));
        assert.ok(Object.prototype.hasOwnProperty.call(size, "dailyLossLimit"));
        assert.ok(Object.prototype.hasOwnProperty.call(size, "activationFee"));
      });
    });
  });
});

check("home filters, cumulative stats, and per-session results", function () {
  assert.strictEqual(engine.normalizeHomeFilter("passed"), "all");
  assert.strictEqual(engine.normalizeHomeFilter("blown"), "all");
  assert.strictEqual(engine.normalizeHomeFilter("ACTIVE"), "active");
  assert.strictEqual(engine.normalizeHomeFilter("completed"), "completed");
  assert.strictEqual(engine.normalizeHomeFilter(""), "all");
  assert.strictEqual(engine.normalizeHomeFilter("nope"), "all");

  var active = {
    id: "a",
    status: "active",
    progress: 40,
    replayMs: 100 * 3600000 + 38 * 60000,
    trades: [{ pnl: 10 }, { pnl: -4 }],
    accounts: [
      { firm: "topstep", firmName: "Topstep", cost: 150, status: "Passed", charges: [
        { amount: 150, kind: "eval" },
        { amount: 149, kind: "activation" }
      ] }
    ]
  };
  var done = { id: "b", status: "completed", trades: [{ pnl: -5 }], replayMs: 60000 };
  var finishedTf = { id: "c", status: "active", progress: 100, trades: [], replayMs: 0 };
  var ended = {
    id: "d",
    status: "active",
    progress: 10,
    end: 1000,
    summary: { rangeEnd: 1000, trades: 2, net: 20, winRate: 0.5 },
    replayMs: 0
  };
  var blownActive = {
    id: "e",
    status: "active",
    progress: 12,
    trades: [{ pnl: 1 }, { pnl: 1 }, { pnl: -3 }],
    accounts: [{ firm: "apex", firmName: "Apex", cost: 100, status: "Blown" }]
  };

  assert.strictEqual(engine.sessionListBucket(active), "active");
  assert.strictEqual(engine.sessionListBucket(done), "completed");
  assert.strictEqual(engine.sessionListBucket(finishedTf), "completed");
  assert.strictEqual(engine.sessionListBucket(ended), "completed");
  assert.strictEqual(engine.sessionListBucket(blownActive), "active");
  assert.strictEqual(engine.sessionMatchesHomeFilter(active, "all"), true);
  assert.strictEqual(engine.sessionMatchesHomeFilter(done, "all"), true);
  assert.strictEqual(engine.sessionMatchesHomeFilter(blownActive, "active"), true);
  assert.strictEqual(engine.sessionMatchesHomeFilter(blownActive, "passed"), true);
  assert.strictEqual(engine.sessionMatchesHomeFilter(blownActive, "blown"), true);
  assert.strictEqual(engine.sessionMatchesHomeFilter(active, "completed"), false);
  assert.strictEqual(engine.sessionMatchesHomeFilter(done, "active"), false);
  assert.strictEqual(engine.sessionMatchesHomeFilter(finishedTf, "completed"), true);
  assert.strictEqual(engine.sessionMatchesHomeFilter(ended, "completed"), true);

  var roll = engine.homeRollup([active, done, finishedTf, ended, blownActive]);
  assert.strictEqual(roll.timeInvested, "100h 39m");
  assert.strictEqual(roll.sessionWin, "50.00%");
  assert.strictEqual(roll.sessionsWithTrades, 4);
  assert.strictEqual(roll.winningSessions, 2);
  assert.strictEqual(roll.tradeCount, 8);
  assert.strictEqual(roll.tradeWin, "50.00%");
  assert.strictEqual(engine.formatInvested(0), "0m");
  assert.strictEqual(engine.formatInvested(59999), "0m");
  assert.strictEqual(engine.formatInvested(38 * 60000), "38m");
  assert.strictEqual(engine.formatInvested(100 * 3600000 + 38 * 60000), "100h 38m");
  assert.strictEqual(engine.formatWinPct(0.5771), "57.71%");
  assert.strictEqual(engine.formatWinPct(null), "—");
  assert.strictEqual(engine.homeRollup([]).timeInvested, "0m");
  assert.strictEqual(engine.homeRollup([]).sessionWin, "—");
  assert.strictEqual(engine.homeRollup([]).tradeWin, "—");
  assert.strictEqual(engine.homeRollup([{ trades: [], replayMs: 0 }]).tradeWin, "—");

  var clock = engine.accrueReplayMs(0, 0, 1000, true);
  assert.strictEqual(clock.replayMs, 0);
  assert.strictEqual(clock.mark, 1000);
  var stopped = engine.accrueReplayMs(clock.replayMs, clock.mark, 2500, false);
  assert.strictEqual(stopped.replayMs, 1500);
  assert.strictEqual(stopped.mark, 0);
  var kept = engine.accrueReplayMs(stopped.replayMs, 2500, 4000, true);
  assert.strictEqual(kept.replayMs, 3000);
  assert.strictEqual(kept.mark, 4000);

  var one = engine.sessionResults(active);
  assert.strictEqual(one.trades, 2);
  assert.strictEqual(one.net, 6);
  assert.strictEqual(one.winRate, 0.5);
  assert.strictEqual(one.profitFactor, 2.5);
  assert.strictEqual(one.passed, 1);
  assert.strictEqual(one.blown, 0);
  assert.strictEqual(one.spentEvals, 150);
  assert.strictEqual(one.spentActivations, 149);
  assert.strictEqual(one.spentTotal, 299);
  assert.strictEqual(one.firms.length, 1);
  assert.strictEqual(one.firms[0].firm, "Topstep");
  assert.strictEqual(one.firms[0].passed, 1);
  var other = engine.sessionResults(done);
  assert.strictEqual(other.trades, 1);
  assert.strictEqual(other.net, -5);
  assert.strictEqual(other.passed, 0);
  assert.strictEqual(other.spentTotal, 0);
  var blown = engine.sessionResults(blownActive);
  assert.strictEqual(blown.blown, 1);
  assert.strictEqual(blown.lost, 100);
  assert.strictEqual(blown.firms[0].firm, "Apex");
  assert.notStrictEqual(one.net, other.net);
  assert.notStrictEqual(one.firms[0].firm, blown.firms[0].firm);

  var store = require("./store.js");
  assert.ok(store.sessionIndexSelect().indexOf("data->>replayMs") !== -1);
  assert.ok(store.sessionIndexSelect().indexOf("data,") === -1);
  assert.strictEqual(store.sessionMeta({ id: "s", replayMs: 60000, summary: { replayMs: 1 } }).replayMs, 60000);
  assert.strictEqual(store.sessionMeta({ id: "s2", summary: { replayMs: 120000 } }).replayMs, 120000);
  assert.strictEqual(store.sessionMeta({ id: "s3" }).replayMs, 0);
});

check("dataset deletes tombstone across devices and storage cleanup", function () {
  var store = require("./store.js");
  var hidden = store.mergeDatasetCatalogs(
    [{ id: "ds-b", filename: "2025.csv", symbol: "MNQ", savedAt: "2026-01-01T00:00:00.000Z" }],
    [{ id: "ds-b", filename: "2025.csv", symbol: "MNQ", savedAt: "2026-01-01T00:00:00.000Z" }],
    {},
    { "ds-b": "2026-06-01T00:00:00.000Z" }
  );
  assert.strictEqual(hidden.datasets.length, 0);
  assert.strictEqual(hidden.deletedDatasets["ds-b"], "2026-06-01T00:00:00.000Z");
  var newest = store.mergeDatasetCatalogs([], [], { "ds-b": "2026-05-01T00:00:00.000Z" }, { "ds-b": "2026-08-01T00:00:00.000Z" });
  assert.strictEqual(newest.deletedDatasets["ds-b"], "2026-08-01T00:00:00.000Z");
  var revived = store.mergeDatasetCatalogs(
    [],
    [{ id: "ds-b", filename: "MNQ 2020-01-02 to 2025-12-31.csv", symbol: "MNQ", savedAt: "2026-09-01T00:00:00.000Z" }],
    { "ds-b": "2026-06-01T00:00:00.000Z" },
    {}
  );
  assert.strictEqual(revived.datasets.length, 1);
  assert.ok(!revived.deletedDatasets["ds-b"]);
  var tied = store.mergeDatasetCatalogs(
    [{ id: "ds-b", filename: "2025.csv", symbol: "MNQ", savedAt: "2026-06-01T00:00:00.000Z" }],
    [],
    { "ds-b": "2026-06-01T00:00:00.000Z" },
    {}
  );
  assert.strictEqual(tied.datasets.length, 0);

  var removed = [];
  function storageBucket(mode) {
    return {
      remove: function (paths) {
        removed.push(paths.slice());
        if (mode === "missing") return Promise.resolve({ data: null, error: { message: "Object not found", statusCode: 404 } });
        return Promise.resolve({ data: [], error: null });
      },
      list: function () { return Promise.resolve({ data: [], error: null }); }
    };
  }
  function cloudApi(mode) {
    var rows = [];
    function builder() {
      var state = { op: "select", values: null, filters: [] };
      var b = {
        select: function () { state.op = "select"; return b; },
        upsert: function (list) { state.op = "upsert"; state.values = list; return b; },
        delete: function () { state.op = "delete"; return b; },
        eq: function (col, val) { state.filters.push([col, val]); return b; },
        in: function (col, vals) { state.filters.push([col, vals, "in"]); return b; },
        order: function () { return b; },
        limit: function () { return b; },
        then: function (ok, fail) {
          return Promise.resolve().then(function () {
            if (state.op === "upsert") {
              (state.values || []).forEach(function (row) {
                var idx = -1;
                rows.forEach(function (item, i) { if (item.id === row.id) idx = i; });
                if (idx >= 0) rows[idx] = row;
                else rows.push(row);
              });
              return { data: state.values, error: null };
            }
            if (state.op === "delete") return { data: null, error: null };
            var data = rows.filter(function (row) {
              for (var i = 0; i < state.filters.length; i++) {
                var f = state.filters[i];
                if (f[2] === "in") {
                  if (f[1].indexOf(row[f[0]]) === -1) return false;
                } else if (String(row[f[0]]) !== String(f[1])) return false;
              }
              return true;
            });
            return { data: data, error: null };
          }).then(ok, fail);
        }
      };
      return b;
    }
    var api = {
      rows: rows,
      from: function () { return builder(); },
      storage: { from: function () { return storageBucket(mode); } }
    };
    return api;
  }

  var client = cloudApi("ok");
  client.rows.push({
    id: store.rowIdForSession("dataset-catalog"),
    user_id: "user-1",
    name: "Datasets",
    data: {
      kind: "dataset-catalog",
      datasets: [{ id: "ds-push", filename: "2025.csv", symbol: "MNQ", savedAt: "2026-01-01T00:00:00.000Z" }],
      deletedDatasets: {}
    }
  });
  var bars = [
    { t: 1, o: 1, h: 1, l: 1, c: 1, v: 1 },
    { t: 2, o: 1, h: 1, l: 1, c: 1, v: 1 }
  ];
  store.bindCloud({ id: "user-1" }, client);
  store.writeSessions({
    version: 1,
    activeId: "",
    sessions: [],
    datasets: [{ id: "ds-push", filename: "2025.csv", symbol: "MNQ", storagePath: "", savedAt: "2026-01-01T00:00:00.000Z" }],
    deletedDatasets: {}
  });
  return store.removeStoredDataset("ds-push").then(function () {
    return new Promise(function (resolve) { setTimeout(resolve, 1200); });
  }).then(function () {
    var catalog = null;
    client.rows.forEach(function (row) {
      if (row && row.data && row.data.kind === "dataset-catalog") catalog = row;
    });
    assert.ok(catalog, "cloud catalog row");
    assert.strictEqual(catalog.data.datasets.some(function (row) { return row.id === "ds-push"; }), false);
    assert.ok(catalog.data.deletedDatasets["ds-push"]);
    var stamp = catalog.data.deletedDatasets["ds-push"];
    store.bindCloud(null, null);
    store.writeSessions({
      version: 1,
      activeId: "",
      sessions: [],
      datasets: [{ id: "ds-push", filename: "2025.csv", symbol: "MNQ", savedAt: "2026-01-01T00:00:00.000Z" }],
      deletedDatasets: {}
    });
    return store.putDataset({ id: "ds-push", name: "2025.csv", symbol: "MNQ", bars: bars }).then(function () {
      return store.syncDatasetCatalog(
        [{ id: "ds-push", filename: "2025.csv", symbol: "MNQ", savedAt: "2026-01-01T00:00:00.000Z" }],
        { "ds-push": stamp }
      );
    }).then(function (synced) {
      assert.strictEqual(synced.datasets.some(function (row) { return row.id === "ds-push"; }), false);
      assert.strictEqual(synced.deletedDatasets["ds-push"], stamp);
      return store.getDataset("ds-push");
    }).then(function (gone) {
      assert.ok(!gone);
      return store.publishLocal({
        id: "ds-push",
        name: "2025.csv",
        symbol: "MNQ",
        source: "csv",
        bars: bars,
        savedAt: "2099-01-01T00:00:00.000Z"
      });
    });
  }).then(function (saved) {
    var again = store.readSessions();
    assert.ok(!again.deletedDatasets["ds-push"]);
    assert.strictEqual(again.datasets.some(function (row) { return row.id === "ds-push"; }), true);
    var early = Date.parse("2020-01-02T14:30:00Z");
    var late = Date.parse("2025-12-31T21:00:00Z");
    return store.publishLocal({
      id: "ds-extend",
      name: "MNQ 2025-01-02 to 2025-12-31.csv",
      symbol: "MNQ",
      source: "databento",
      barMs: 60000,
      bars: [
        { t: late, o: 1, h: 1, l: 1, c: 1, v: 1 },
        { t: early, o: 1, h: 1, l: 1, c: 1, v: 1 }
      ],
      savedAt: "2099-02-01T00:00:00.000Z"
    }).then(function (extended) {
      assert.strictEqual(extended.dataset.name, "MNQ 2020-01-02 to 2025-12-31.csv");
      assert.strictEqual(store.findDatasetMeta("ds-extend").filename, "MNQ 2020-01-02 to 2025-12-31.csv");
      var pending = [];
      if (saved && saved.sync) pending.push(saved.sync);
      if (extended && extended.sync) pending.push(extended.sync);
      return Promise.all(pending);
    });
  }).then(function () {
    removed.length = 0;
    store.bindCloud(null, null);
    store.splitCloudRows([{
      data: {
        kind: "dataset-catalog",
        datasets: [{ id: "ds-remote", filename: "a.csv", symbol: "MNQ", storagePath: "user-1/from-cloud.json.gz", savedAt: "2026-01-01T00:00:00.000Z" }]
      }
    }]);
    store.writeSessions({
      version: 1,
      activeId: "",
      sessions: [],
      datasets: [
        { id: "ds-remote", filename: "a.csv", symbol: "MNQ", storagePath: "", savedAt: "2026-01-01T00:00:00.000Z" },
        { id: "ds-fallback", filename: "b.csv", symbol: "ES", storagePath: "", savedAt: "2026-01-01T00:00:00.000Z" }
      ],
      deletedDatasets: {}
    });
    store.bindCloud({ id: "user-1" }, cloudApi("ok"));
    return store.removeStoredDataset("ds-remote");
  }).then(function (ok) {
    assert.strictEqual(ok, true);
    var paths = removed[removed.length - 1];
    assert.ok(paths.indexOf("user-1/from-cloud.json.gz") !== -1);
    assert.ok(paths.indexOf("user-1/ds-remote.json.gz") !== -1);
    removed.length = 0;
    store.bindCloud({ id: "user-1" }, cloudApi("missing"));
    return store.removeStoredDataset("ds-fallback");
  }).then(function (ok) {
    assert.strictEqual(ok, true);
    assert.deepStrictEqual(removed[removed.length - 1], ["user-1/ds-fallback.json.gz"]);
    var book = store.readSessions();
    assert.ok(book.deletedDatasets["ds-remote"]);
    assert.ok(book.deletedDatasets["ds-fallback"]);
    store.bindCloud(null, null);
  });
});

check("databento key syncs on the dataset catalog without dropping tombstones", function () {
  var resolved = require.resolve("./store.js");
  var previous = require.cache[resolved];
  var previousStorage = global.localStorage;
  var mem = {};
  var storage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem: function (k, v) { mem[k] = String(v); },
    removeItem: function (k) { delete mem[k]; }
  };
  delete require.cache[resolved];
  global.localStorage = storage;
  try {
    var store = require("./store.js");
    var remote = {
      kind: "dataset-catalog",
      datasets: [{ id: "ds-a", filename: "a.csv", symbol: "MNQ", savedAt: "2026-01-01T00:00:00.000Z" }],
      deletedDatasets: { "ds-x": "2026-06-01T00:00:00.000Z" },
      deletedSessions: { "sess-x": "2026-06-01T00:00:00.000Z" },
      databentoApiKey: "db-from-cloud"
    };
    store.splitCloudRows([{ data: remote }]);
    assert.strictEqual(store.readDatabentoApiKey(), "db-from-cloud");
    var book = {
      version: 1,
      activeId: "",
      sessions: [],
      datasets: remote.datasets,
      deletedDatasets: { "ds-x": "2026-06-01T00:00:00.000Z" }
    };
    var tombs = { "sess-x": "2026-06-01T00:00:00.000Z" };
    function catalogOf() {
      var rows = store.cloudRowsForBook(book, "user-1", tombs);
      return rows.filter(function (row) { return row.data && row.data.kind === "dataset-catalog"; })[0];
    }
    var catalog = catalogOf();
    assert.strictEqual(catalog.data.databentoApiKey, "db-from-cloud");
    assert.strictEqual(catalog.data.deletedDatasets["ds-x"], "2026-06-01T00:00:00.000Z");
    assert.strictEqual(catalog.data.deletedSessions["sess-x"], "2026-06-01T00:00:00.000Z");
    assert.strictEqual(store.saveDatabentoApiKey("nope"), false);
    assert.strictEqual(store.saveDatabentoApiKey("db-local-key"), true);
    assert.strictEqual(store.readDatabentoApiKey(), "db-local-key");
    catalog = catalogOf();
    assert.strictEqual(catalog.data.databentoApiKey, "db-local-key");
    assert.strictEqual(catalog.data.deletedDatasets["ds-x"], "2026-06-01T00:00:00.000Z");
    assert.strictEqual(catalog.data.deletedSessions["sess-x"], "2026-06-01T00:00:00.000Z");
    assert.strictEqual(store.clearDatabentoApiKey(), true);
    assert.strictEqual(store.readDatabentoApiKey(), "");
    catalog = catalogOf();
    assert.strictEqual(catalog.data.databentoApiKey, "");
    assert.ok(catalog.data.deletedDatasets["ds-x"]);
    assert.ok(catalog.data.deletedSessions["sess-x"]);
    mem["tsc-bt-databento-key"] = "db-keep-local";
    store.splitCloudRows([{ data: {
      kind: "dataset-catalog",
      datasets: [],
      deletedDatasets: { "ds-x": "2026-06-01T00:00:00.000Z" },
      deletedSessions: { "sess-x": "2026-06-01T00:00:00.000Z" },
      databentoApiKey: "db-other"
    } }]);
    assert.strictEqual(store.readDatabentoApiKey(), "db-keep-local");
  } finally {
    if (previous) require.cache[resolved] = previous;
    else delete require.cache[resolved];
    if (previousStorage === undefined) delete global.localStorage;
    else global.localStorage = previousStorage;
  }
});

function finish() {
  if (failures) {
    console.error(failures + " failed");
    process.exit(1);
  }
  console.log("all passed");
}

function runSessionDeviceSync() {
  var uploads = [];
  function memoryStorage() {
    var map = {};
    return {
      getItem: function (key) {
        return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
      },
      setItem: function (key, value) { map[key] = String(value); },
      removeItem: function (key) { delete map[key]; }
    };
  }
  function memoryIdb() {
    var dbs = {};
    function makeStore(bucket) {
      return {
        put: function (value) {
          var req = {};
          var key = value && value.id != null ? String(value.id) : "";
          if (key) bucket[key] = value;
          setTimeout(function () { req.result = key; if (req.onsuccess) req.onsuccess(); }, 0);
          return req;
        },
        delete: function (key) {
          var req = {};
          delete bucket[String(key)];
          setTimeout(function () { if (req.onsuccess) req.onsuccess(); }, 0);
          return req;
        },
        get: function (key) {
          var req = {};
          setTimeout(function () {
            req.result = bucket[String(key)];
            if (req.onsuccess) req.onsuccess();
          }, 0);
          return req;
        },
        getAll: function () {
          var req = {};
          setTimeout(function () {
            req.result = Object.keys(bucket).map(function (key) { return bucket[key]; });
            if (req.onsuccess) req.onsuccess();
          }, 0);
          return req;
        },
        openCursor: function () {
          var req = {};
          var keys = Object.keys(bucket);
          var index = 0;
          function step() {
            if (index >= keys.length) {
              req.result = null;
              if (req.onsuccess) req.onsuccess();
              return;
            }
            var key = keys[index++];
            req.result = { key: key, value: bucket[key], continue: function () { setTimeout(step, 0); } };
            if (req.onsuccess) req.onsuccess();
          }
          setTimeout(step, 0);
          return req;
        }
      };
    }
    return {
      _dbs: dbs,
      open: function (name, version) {
        var req = {};
        if (!dbs[name]) dbs[name] = { version: 0, buckets: {} };
        var existing = dbs[name];
        var needsUpgrade = (existing.version || 0) < version;
        var db = {
          objectStoreNames: {
            contains: function (storeName) { return !!existing.buckets[storeName]; }
          },
          createObjectStore: function (storeName) {
            if (!existing.buckets[storeName]) existing.buckets[storeName] = {};
            return makeStore(existing.buckets[storeName]);
          },
          transaction: function () {
            var tx = {
              objectStoreNames: {
                contains: function (storeName) { return !!existing.buckets[storeName]; }
              },
              objectStore: function (storeName) {
                if (!existing.buckets[storeName]) existing.buckets[storeName] = {};
                return makeStore(existing.buckets[storeName]);
              }
            };
            setTimeout(function () {
              if (typeof tx.oncomplete === "function") tx.oncomplete();
            }, 0);
            return tx;
          },
          close: function () {}
        };
        req.result = db;
        setTimeout(function () {
          if (needsUpgrade) {
            existing.version = version;
            req.transaction = db.transaction();
            if (typeof req.onupgradeneeded === "function") req.onupgradeneeded();
          }
          if (typeof req.onsuccess === "function") req.onsuccess();
        }, 0);
        return req;
      }
    };
  }
  function cloudApi() {
    var rows = [];
    function matches(row, filters) {
      for (var i = 0; i < filters.length; i++) {
        var f = filters[i];
        if (f[2] === "in") {
          if (f[1].indexOf(row[f[0]]) === -1) return false;
        } else if (String(row[f[0]]) !== String(f[1])) return false;
      }
      return true;
    }
    function builder() {
      var state = { op: "select", values: null, filters: [] };
      var b = {
        select: function () { state.op = "select"; return b; },
        upsert: function (list) { state.op = "upsert"; state.values = list; return b; },
        delete: function () { state.op = "delete"; return b; },
        eq: function (col, val) { state.filters.push([col, val]); return b; },
        in: function (col, vals) { state.filters.push([col, vals, "in"]); return b; },
        order: function () { return b; },
        limit: function () { return b; },
        then: function (ok, fail) {
          return Promise.resolve().then(function () {
            if (state.op === "upsert") {
              (state.values || []).forEach(function (row) {
                if (row && row.data && row.data.id && row.data.kind !== "dataset-catalog") uploads.push(String(row.data.id));
                var idx = -1;
                rows.forEach(function (item, i) { if (item.id === row.id) idx = i; });
                if (idx >= 0) rows[idx] = row;
                else rows.push(row);
              });
              return { data: state.values, error: null };
            }
            if (state.op === "delete") {
              for (var i = rows.length - 1; i >= 0; i--) {
                if (matches(rows[i], state.filters)) rows.splice(i, 1);
              }
              return { data: null, error: null };
            }
            return { data: rows.filter(function (row) { return matches(row, state.filters); }), error: null };
          }).then(ok, fail);
        }
      };
      return b;
    }
    return {
      rows: rows,
      from: function () { return builder(); },
      storage: { from: function () { return { remove: function () { return Promise.resolve({ data: [], error: null }); }, list: function () { return Promise.resolve({ data: [], error: null }); } }; } }
    };
  }
  function loadStore() {
    var resolved = require.resolve("./store.js");
    delete require.cache[resolved];
    return require("./store.js");
  }
  function use(device) {
    global.localStorage = device.storage;
    global.indexedDB = device.idb;
  }
  function makeSession(id, updated) {
    return {
      id: id,
      name: id,
      symbol: "MNQ",
      status: "active",
      createdAt: updated,
      updatedAt: updated,
      datasetId: "ds-old",
      trades: [],
      drawings: [],
      summary: { symbol: "MNQ", trades: 0 }
    };
  }
  function makeBook(activeId) {
    return {
      version: 1,
      activeId: activeId,
      sessions: [
        makeSession("s1", "2026-10-01T00:00:00.000Z"),
        makeSession("s2", "2026-10-02T00:00:00.000Z"),
        makeSession("s3", "2027-01-01T00:00:00.000Z"),
        makeSession("sNum", "2026-10-03T00:00:00.000Z"),
        makeSession("keep", "2026-10-04T00:00:00.000Z")
      ],
      datasets: [{
        id: "ds-old",
        filename: "old.csv",
        symbol: "MNQ",
        storagePath: "",
        savedAt: "2026-01-01T00:00:00.000Z"
      }],
      deletedDatasets: {}
    };
  }
  function waitUntil(fn) {
    return new Promise(function (resolve, reject) {
      var left = 50;
      function tick() {
        var ok = false;
        try { ok = !!fn(); } catch (err) { ok = false; }
        if (ok) { resolve(); return; }
        if (--left <= 0) { reject(new Error("timed out waiting for storage")); return; }
        setTimeout(tick, 10);
      }
      tick();
    });
  }
  function buckets(device) {
    var db = device.idb._dbs["tsc-backtest-v1"];
    return db ? db.buckets : {};
  }
  function stored(device, storeName, id) {
    var bucket = buckets(device)[storeName] || {};
    return !!bucket[String(id)];
  }
  function bookIds(storage) {
    var raw = storage.getItem("tsc-backtest-sessions-v1");
    var book = raw ? JSON.parse(raw) : { sessions: [], activeId: "" };
    return {
      activeId: book.activeId || "",
      ids: (book.sessions || []).map(function (session) { return String(session.id); }).sort(),
      datasets: (book.datasets || []).map(function (row) { return String(row.id); }).sort(),
      deletedDatasets: book.deletedDatasets || {}
    };
  }
  function tombMap(storage) {
    var raw = storage.getItem("tsc-backtest-session-tombstones-v1");
    return raw ? JSON.parse(raw) : {};
  }
  function listedIds(store) {
    return store.listSessions().map(function (session) { return session.id; }).sort();
  }
  function cloudIds(rows) {
    return rows.filter(function (row) {
      return row && row.data && row.data.id && row.data.kind !== "dataset-catalog";
    }).map(function (row) { return String(row.data.id); }).sort();
  }
  function catalogRow(rows, store) {
    var id = store.rowIdForSession("dataset-catalog");
    var found = null;
    rows.forEach(function (row) { if (row && row.id === id) found = row; });
    return found;
  }
  function assertAbsent(device, id) {
    var saved = bookIds(device.storage);
    assert.ok(saved.ids.indexOf(id) === -1, id + " still in localStorage");
    assert.notStrictEqual(saved.activeId, id);
    assert.ok(!stored(device, "sessionMeta", id), id + " still in sessionMeta");
    assert.ok(!stored(device, "sessionPayload", id), id + " still in sessionPayload");
    assert.ok(listedIds(device.store).indexOf(id) === -1, id + " still in the session list");
    assert.ok(device.store.readSessions().sessions.every(function (session) { return String(session.id) !== id; }));
  }
  function assertNotUploaded(since, id) {
    var again = uploads.slice(since);
    assert.ok(again.indexOf(id) === -1, id + " was re-uploaded: " + again.join(","));
  }

  var deviceA = { storage: memoryStorage(), idb: memoryIdb(), store: null };
  var deviceB = { storage: memoryStorage(), idb: memoryIdb(), store: null };
  var client = cloudApi();
  use(deviceA);
  deviceA.store = loadStore();
  var mergedNums = deviceA.store.mergeDeletedSessionMaps(
    { s3: Date.parse("2026-12-01T00:00:00.000Z"), legacy: "1600000000000" },
    { s3: "2026-11-01T00:00:00.000Z", legacy: "2026-08-01T00:00:00.000Z" }
  );
  assert.strictEqual(mergedNums.s3, "2026-12-01T00:00:00.000Z");
  assert.strictEqual(mergedNums.legacy, "2026-08-01T00:00:00.000Z");
  assert.strictEqual(deviceA.store.normalizeDeletedSessions({ n: 1600000000000 }).n, new Date(1600000000000).toISOString());

  function seed(device, activeId) {
    use(device);
    if (!device.store) device.store = loadStore();
    device.store.writeSessions(makeBook(activeId));
    return device.store.putDataset({
      id: "ds-old",
      name: "old.csv",
      symbol: "MNQ",
      bars: [],
      savedAt: "2026-01-01T00:00:00.000Z"
    }).then(function () {
      return waitUntil(function () {
        return stored(device, "sessionMeta", "s1") && stored(device, "sessionPayload", "s1") &&
          stored(device, "sessionMeta", "s3") && stored(device, "sessionPayload", "s3") &&
          stored(device, "datasetMeta", "ds-old");
      });
    });
  }

  return seed(deviceA, "keep").then(function () {
    return seed(deviceB, "s1");
  }).then(function () {
    use(deviceA);
    deviceA.store.bindCloud({ id: "user-1" }, client);
    return deviceA.store.pullCloud();
  }).then(function () {
    assert.ok(cloudIds(client.rows).indexOf("s1") !== -1);
    assert.ok(cloudIds(client.rows).indexOf("s3") !== -1);
    var catalog = catalogRow(client.rows, deviceA.store);
    assert.ok(catalog && catalog.data && catalog.data.kind === "dataset-catalog");
    catalog.data.deletedSessions = { s3: "2026-11-01T00:00:00.000Z" };
    catalog.data.deletedDatasets = { "ds-old": "2026-11-01T00:00:00.000Z" };
    var since = uploads.length;
    use(deviceA);
    return deviceA.store.pullCloud().then(function () {
      assertAbsent(deviceA, "s3");
      assertNotUploaded(since, "s3");
      assert.ok(cloudIds(client.rows).indexOf("s3") === -1, "pre-existing tombstone left s3 in Supabase");
      var saved = bookIds(deviceA.storage);
      assert.ok(saved.datasets.indexOf("ds-old") === -1);
      assert.ok(saved.deletedDatasets["ds-old"]);
      assert.ok(!stored(deviceA, "datasetMeta", "ds-old"));
      assert.strictEqual(bookIds(deviceA.storage).activeId, "keep");
      var remote = catalogRow(client.rows, deviceA.store);
      assert.strictEqual(remote.data.deletedSessions.s3, "2026-11-01T00:00:00.000Z");
      assert.ok(remote.data.deletedDatasets["ds-old"]);
      assert.ok(remote.data.datasets.every(function (row) { return row.id !== "ds-old"; }));
    });
  }).then(function () {
    use(deviceB);
    deviceB.storage.setItem("tsc-backtest-session-tombstones-v1", JSON.stringify({
      s3: Date.parse("2026-12-01T00:00:00.000Z"),
      sNum: 1600000000000
    }));
    deviceB.store.bindCloud({ id: "user-1" }, client);
    var since = uploads.length;
    return deviceB.store.pullCloud().then(function () {
      assertAbsent(deviceB, "s3");
      assertAbsent(deviceB, "sNum");
      assertNotUploaded(since, "s3");
      assertNotUploaded(since, "sNum");
      assert.strictEqual(bookIds(deviceB.storage).activeId, "s1");
      assert.ok(listedIds(deviceB.store).indexOf("s1") !== -1);
      var tombs = tombMap(deviceB.storage);
      assert.strictEqual(tombs.s3, "2026-12-01T00:00:00.000Z");
      assert.strictEqual(tombs.sNum, new Date(1600000000000).toISOString());
      var remote = catalogRow(client.rows, deviceB.store);
      assert.strictEqual(remote.data.deletedSessions.s3, "2026-12-01T00:00:00.000Z");
      assert.strictEqual(remote.data.deletedSessions.sNum, new Date(1600000000000).toISOString());
      var saved = bookIds(deviceB.storage);
      assert.ok(saved.datasets.indexOf("ds-old") === -1);
      assert.ok(saved.deletedDatasets["ds-old"]);
      assert.ok(!stored(deviceB, "datasetMeta", "ds-old"));
    });
  }).then(function () {
    use(deviceA);
    var since = uploads.length;
    return deviceA.store.removeSessions(["s1"]).then(function () {
      assertAbsent(deviceA, "s1");
      assert.ok(stored(deviceA, "sessionMeta", "keep"));
      assert.ok(stored(deviceA, "sessionPayload", "s2"));
      var tombs = tombMap(deviceA.storage);
      assert.ok(/^\d{4}-\d{2}-\d{2}T/.test(tombs.s1));
      var remote = catalogRow(client.rows, deviceA.store);
      assert.strictEqual(remote.data.deletedSessions.s1, tombs.s1);
      assert.ok(cloudIds(client.rows).indexOf("s1") === -1);
      assertNotUploaded(since, "s1");
      assert.ok(remote.data.deletedDatasets["ds-old"]);
    });
  }).then(function () {
    use(deviceB);
    assert.ok(stored(deviceB, "sessionMeta", "s1"));
    assert.ok(stored(deviceB, "sessionPayload", "s1"));
    assert.strictEqual(bookIds(deviceB.storage).activeId, "s1");
    var since = uploads.length;
    return deviceB.store.pullCloud().then(function () {
      assertAbsent(deviceB, "s1");
      assert.strictEqual(bookIds(deviceB.storage).activeId, "");
      assert.strictEqual(deviceB.store.readSessions().activeId, "");
      assertNotUploaded(since, "s1");
      assert.ok(cloudIds(client.rows).indexOf("s1") === -1);
      assert.ok(listedIds(deviceB.store).indexOf("s2") !== -1);
      assert.ok(listedIds(deviceB.store).indexOf("keep") !== -1);
      assert.ok(stored(deviceB, "sessionMeta", "s2"));
    });
  }).then(function () {
    use(deviceB);
    var since = uploads.length;
    return deviceB.store.removeSessions(["s2"]).then(function () {
      assertAbsent(deviceB, "s2");
      var remote = catalogRow(client.rows, deviceB.store);
      assert.ok(remote.data.deletedSessions.s2);
      assert.ok(cloudIds(client.rows).indexOf("s2") === -1);
      assertNotUploaded(since, "s2");
    });
  }).then(function () {
    use(deviceA);
    assert.ok(bookIds(deviceA.storage).ids.indexOf("s2") !== -1);
    assert.ok(stored(deviceA, "sessionMeta", "s2"));
    assert.ok(stored(deviceA, "sessionPayload", "s2"));
    var since = uploads.length;
    return deviceA.store.pullCloud().then(function () {
      assertAbsent(deviceA, "s2");
      assertAbsent(deviceA, "s1");
      assertAbsent(deviceA, "s3");
      assertAbsent(deviceA, "sNum");
      assertNotUploaded(since, "s2");
      assertNotUploaded(since, "s1");
      assert.ok(cloudIds(client.rows).indexOf("s2") === -1);
      assert.ok(cloudIds(client.rows).indexOf("keep") !== -1);
      assert.ok(listedIds(deviceA.store).indexOf("keep") !== -1);
      assert.strictEqual(bookIds(deviceA.storage).activeId, "keep");
      var remote = catalogRow(client.rows, deviceA.store);
      assert.ok(remote.data.deletedSessions.s1);
      assert.ok(remote.data.deletedSessions.s2);
      assert.ok(remote.data.deletedSessions.s3);
      assert.ok(remote.data.deletedDatasets["ds-old"]);
      assert.ok(remote.data.datasets.every(function (row) { return row.id !== "ds-old"; }));
      deviceA.store.bindCloud(null, null);
      deviceB.store.bindCloud(null, null);
      delete global.localStorage;
      delete global.indexedDB;
    });
  }).then(function () {
    console.log("ok  session deletes sync both ways across devices");
  }, function (err) {
    failures++;
    console.error("FAIL session deletes sync both ways across devices");
    console.error(err && err.stack ? err.stack : err);
    try {
      delete global.localStorage;
      delete global.indexedDB;
    } catch (ignore) { /* already clear */ }
  });
}

check("funded payout eligibility, balance, and net profit", function () {
  var catalog = require("./data/prop-firms.json");
  var store = require("./store.js");
  function firm(id) {
    for (var i = 0; i < catalog.firms.length; i++) if (catalog.firms[i].id === id) return catalog.firms[i];
    return null;
  }
  function plan(firmId, planId) {
    var row = firm(firmId);
    var found = null;
    (row.plans || []).forEach(function (item) { if (item.id === planId) found = item; });
    return found;
  }
  catalog.firms.forEach(function (row) {
    row.plans.forEach(function (item) {
      assert.ok(item.payout, item.id);
      assert.ok(item.payout.split > 0 && item.payout.split <= 1, item.id);
      assert.ok(item.payout.postPayoutMll === "lock-start" || item.payout.postPayoutMll === "keep", item.id);
    });
  });
  var topstep = plan("topstep", "topstep_combine_standard").payout;
  assert.strictEqual(topstep.minWinningDays, 5);
  assert.strictEqual(topstep.winningDayMin, 150);
  assert.strictEqual(topstep.split, 0.9);
  assert.strictEqual(topstep.minPayout, 125);
  function day(n) { return time.etWallToUtcMs(2026, 1, n, 10, 0, 0); }
  function trades(days, pnl) {
    return days.map(function (n) { return { pnl: pnl, exitTime: day(n) }; });
  }
  var base = {
    accountSize: 50000,
    maxDD: 2000,
    balance: 54000,
    floor: 52000,
    cursorTime: day(10),
    cursor: 40,
    payouts: [],
    rules: topstep
  };
  var denied = engine.quotePayout(Object.assign({}, base, { stage: "eval", trades: trades([5, 6, 7, 8, 9], 800) }));
  assert.strictEqual(denied.eligible, false);
  assert.strictEqual(denied.funded, false);
  assert.ok(denied.block.indexOf("Available once funded") === 0);
  var earlyCommit = engine.commitPayout(Object.assign({}, base, { stage: "eval", amount: 2000, trades: trades([5, 6, 7, 8, 9], 800) }));
  assert.strictEqual(earlyCommit.ok, false);

  var short = engine.quotePayout(Object.assign({}, base, { stage: "funded", status: "Active", trades: trades([5, 6, 7, 8], 800) }));
  assert.strictEqual(short.eligible, false);
  var winning = null;
  short.checks.forEach(function (check) { if (check.id === "winning") winning = check; });
  assert.ok(winning && winning.pass === false);
  assert.ok(winning.detail.indexOf("4/5") === 0);

  var apex = plan("apex", "apex_intraday_standard").payout;
  var thin = engine.quotePayout({
    stage: "funded",
    status: "Active",
    accountSize: 50000,
    maxDD: 2000,
    balance: 51000,
    floor: 49000,
    cursorTime: day(10),
    trades: trades([5, 6, 7, 8, 9], 200),
    payouts: [],
    rules: apex
  });
  assert.strictEqual(thin.eligible, false);
  var buffer = null;
  thin.checks.forEach(function (check) { if (check.id === "buffer") buffer = check; });
  assert.ok(buffer && buffer.pass === false);
  assert.ok(thin.block.indexOf("Safety buffer") === 0);

  var readyTrades = trades([5, 6, 7, 8, 9], 800);
  var ready = engine.quotePayout(Object.assign({}, base, { stage: "funded", status: "Active", trades: readyTrades, amount: 2000 }));
  assert.strictEqual(ready.eligible, true);
  assert.strictEqual(ready.maxWithdrawable, 2000);
  assert.strictEqual(ready.netToYou, 1800);
  assert.strictEqual(ready.floorAfter, 50000);
  assert.strictEqual(engine.payoutAmountIssue(50, ready), "Minimum payout is $125.00.");
  assert.ok(engine.payoutAmountIssue(5000, ready).indexOf("Maximum withdrawable") === 0);

  var committed = engine.commitPayout(Object.assign({}, base, { stage: "funded", status: "Active", trades: readyTrades, amount: 2000 }));
  assert.strictEqual(committed.ok, true);
  assert.strictEqual(committed.withdrawn, 2000);
  assert.strictEqual(committed.balanceAfter, 52000);
  assert.strictEqual(committed.floorAfter, 50000);
  assert.strictEqual(committed.mllFrozen, true);
  assert.strictEqual(committed.mllLock, 50000);
  assert.strictEqual(committed.payouts.length, 1);
  assert.strictEqual(committed.payout.net, 1800);
  assert.strictEqual(committed.payout.gross, 2000);
  assert.strictEqual(committed.payout.split, 0.9);
  assert.strictEqual(committed.payoutCycleAt, day(10));

  var view = engine.evaluateProp(readyTrades, {
    enabled: true,
    accountSize: 50000,
    maxLoss: 2000,
    profitTarget: 3000,
    drawdownType: "eod",
    trailLock: "none",
    withdrawn: committed.withdrawn,
    mllLock: committed.mllLock,
    cursorTime: day(11)
  });
  assert.strictEqual(view.balance, 52000);
  assert.strictEqual(view.floor, 50000);
  assert.strictEqual(view.failed, false);
  var breached = engine.evaluateProp(readyTrades, {
    enabled: true,
    accountSize: 50000,
    maxLoss: 2000,
    profitTarget: 3000,
    drawdownType: "eod",
    trailLock: "none",
    withdrawn: 2000,
    cursorTime: day(11)
  });
  assert.strictEqual(breached.floor, 52000);
  assert.strictEqual(breached.failed, true);

  var again = engine.quotePayout({
    stage: "funded",
    status: "Active",
    accountSize: 50000,
    maxDD: 2000,
    balance: view.balance,
    floor: view.floor,
    cursorTime: day(11),
    trades: readyTrades,
    payouts: committed.payouts,
    payoutCycleAt: committed.payoutCycleAt,
    rules: topstep
  });
  var reset = null;
  again.checks.forEach(function (check) { if (check.id === "winning") reset = check; });
  assert.ok(reset && reset.pass === false);
  assert.ok(reset.detail.indexOf("0/5") === 0);
  assert.strictEqual(again.eligible, false);

  var accounts = [
    { firm: "topstep", stage: "eval", charges: [{ kind: "purchase", amount: 49 }, { kind: "activation", amount: 149 }] },
    { firm: "topstep", stage: "funded", payouts: committed.payouts, charges: [] }
  ];
  var roi = engine.roiSummary(accounts);
  assert.strictEqual(roi.payouts, 1800);
  assert.strictEqual(roi.spending, 198);
  assert.strictEqual(roi.net, 1602);
  assert.strictEqual(roi.net, roi.payouts - roi.spending);

  var payload = store.sessionPayload({
    id: "11111111-1111-4111-8111-111111111111",
    name: "Replay",
    accounts: [{
      firm: "topstep",
      stage: "funded",
      payouts: committed.payouts,
      withdrawn: committed.withdrawn,
      mllLock: committed.mllLock,
      mllFrozen: true,
      payoutCycleAt: committed.payoutCycleAt
    }]
  }, "11111111-1111-4111-8111-111111111111");
  assert.strictEqual(payload.accounts[0].payouts[0].net, 1800);
  assert.strictEqual(payload.accounts[0].withdrawn, 2000);
  var cloud = store.sessionFromCloudRow({ id: payload.id, name: "Replay", data: payload });
  assert.strictEqual(cloud.session.accounts[0].mllLock, 50000);
  assert.strictEqual(cloud.session.accounts[0].payouts[0].balanceAfter, 52000);
});

check("spending after a blow counts each new account and each reset once", function () {
  var blown = {
    firm: "topstep",
    status: "Blown",
    billing: "monthly",
    cost: 49,
    activationFee: 149,
    charges: [
      { kind: "month", amount: 49, at: 1 },
      { kind: "activation", amount: 149, at: 1 }
    ]
  };
  var added = {
    firm: "topstep",
    status: "Active",
    billing: "monthly",
    cost: 49,
    activationFee: 149,
    resetFee: 49,
    startedAt: 2,
    charges: engine.openingCharges({ billing: "monthly", cost: 49, activationFee: 149, at: 2 })
  };
  assert.strictEqual(engine.roiSummary([blown]).spending, 198);
  assert.strictEqual(engine.roiSummary([blown, added]).spending, 396);
  added.charges.push({ kind: "reset", amount: 49, at: 3 });
  assert.strictEqual(engine.roiSummary([blown, added]).spending, 445);
  engine.ensureAccountCharges(added);
  engine.ensureAccountCharges(added);
  assert.strictEqual(added.charges.filter(function (charge) { return charge.kind === "activation"; }).length, 1);
  assert.strictEqual(added.charges.filter(function (charge) { return charge.kind === "month"; }).length, 1);
  assert.strictEqual(engine.roiSummary([blown, added]).spending, 445);
  var bare = { firm: "apex", cost: 197, activationFee: 109, charges: [{ kind: "purchase", amount: 197 }] };
  assert.strictEqual(engine.roiSummary([bare]).spending, 306);
  engine.ensureAccountCharges(bare);
  assert.strictEqual(engine.roiSummary([bare]).spending, 306);
  var store = require("./store.js");
  var hit = time.etWallToUtcMs(2024, 1, 3, 10, 0, 0);
  added.dllLockSession = engine.tradingSessionKey(hit);
  var payload = store.sessionPayload({
    id: "sess-spend-lock",
    name: "Spend",
    updatedAt: "2026-12-14T12:00:00.000Z",
    accounts: [blown, added]
  }, "");
  assert.ok(payload);
  assert.strictEqual(payload.accounts[1].charges.filter(function (charge) { return charge.kind === "activation"; })[0].amount, 149);
  assert.strictEqual(payload.accounts[1].dllLockSession, added.dllLockSession);
  var cloud = store.sessionFromCloudRow({ id: payload.id, name: "Spend", data: payload });
  assert.strictEqual(cloud.session.accounts[1].dllLockSession, added.dllLockSession);
  assert.strictEqual(engine.roiSummary(cloud.session.accounts).spending, 445);
});

check("soft daily loss locks until 6pm ET, no-DLL never locks, hard DLL fails", function () {
  var beforeRoll = time.etWallToUtcMs(2024, 1, 3, 17, 59, 0);
  var hit = time.etWallToUtcMs(2024, 1, 3, 19, 0, 0);
  var still = time.etWallToUtcMs(2024, 1, 4, 10, 0, 0);
  var rollover = time.etWallToUtcMs(2024, 1, 4, 18, 0, 0);
  assert.notStrictEqual(engine.tradingSessionKey(beforeRoll), engine.tradingSessionKey(hit));
  assert.strictEqual(engine.tradingSessionKey(hit), engine.tradingSessionKey(still));
  assert.notStrictEqual(engine.tradingSessionKey(still), engine.tradingSessionKey(rollover));
  function run(extra) {
    return engine.evaluateProp([{ pnl: -1000, exitTime: hit }], Object.assign({
      enabled: true,
      accountSize: 50000,
      profitTarget: 3000,
      maxLoss: 5000,
      drawdownType: "eod",
      trailLock: "start",
      dailyLossLimit: 1000,
      dailyLossMode: "soft",
      cursorTime: still,
      openPnl: -200,
      openTime: still
    }, extra || {}));
  }
  var locked = run();
  assert.strictEqual(locked.failed, false);
  assert.strictEqual(locked.status, "Active");
  assert.strictEqual(locked.dailyLocked, true);
  assert.strictEqual(locked.dailyHit, true);
  assert.ok(locked.dailyLossUsed >= 1000);
  var unlocked = run({ cursorTime: rollover, openPnl: 0, openTime: null });
  assert.strictEqual(unlocked.dailyLocked, false);
  assert.strictEqual(unlocked.failed, false);
  assert.strictEqual(unlocked.dailyHit, false);
  var noDll = run({ dailyLossLimit: null });
  assert.strictEqual(noDll.dailyLocked, false);
  assert.strictEqual(noDll.dailyHit, false);
  assert.strictEqual(noDll.failed, false);
  var zero = run({ dailyLossLimit: 0 });
  assert.strictEqual(zero.dailyLocked, false);
  var hard = run({ dailyLossMode: "fail" });
  assert.strictEqual(hard.failed, true);
  assert.strictEqual(hard.dailyLocked, false);
  assert.ok(hard.rules.indexOf("Daily loss limit") !== -1);
  var catalog = require("./data/prop-firms.json");
  catalog.firms.forEach(function (firm) {
    firm.plans.forEach(function (plan) {
      plan.sizes.forEach(function (size) {
        if (size.dailyLossLimit == null) {
          assert.strictEqual(engine.catalogFieldLocks(size).dailyLoss.label, "No daily loss limit", plan.id);
        } else {
          assert.ok(size.dailyLossMode === "soft" || size.dailyLossMode === "fail" || size.dailyLossMode === "below-start", plan.id);
        }
      });
    });
  });
});

check("trade marks stay on the selected account and inside revealed bars", function () {
  var trades = [
    { id: "long-win", attempt: 1, side: "long", entry: 100, exit: 110, entryIndex: 2, exitIndex: 5, entryTime: 2000, exitTime: 5000, pnl: 10 },
    { id: "short-loss", attempt: 2, side: "short", entry: 110, exit: 120, entryIndex: 3, exitIndex: 8, entryTime: 3000, exitTime: 8000, pnl: -5 },
    { id: "later", attempt: "1", side: "long", entry: 90, exit: 80, entryIndex: 20, exitIndex: 30, entryTime: 20000, exitTime: 30000, pnl: -4 },
    { id: "open-exit", attempt: 1, side: "short", entry: 50, exit: 40, entryIndex: 4, exitIndex: 15, entryTime: 4000, exitTime: 15000, pnl: 8 }
  ];
  var acct1 = engine.tradeMarks(trades, 1, 10, 10000);
  var ids1 = acct1.map(function (mark) { return mark.id; });
  assert.deepStrictEqual(ids1, ["long-win", "open-exit"]);
  assert.strictEqual(acct1[0].side, "long");
  assert.strictEqual(acct1[0].entry, 100);
  assert.strictEqual(acct1[0].exit, 110);
  assert.strictEqual(acct1[0].win, true);
  assert.strictEqual(acct1[0].pnl, 10);
  assert.strictEqual(acct1[0].contracts, 1);
  assert.strictEqual(acct1[0].entryIndex, 2);
  assert.strictEqual(acct1[0].exitIndex, 5);
  assert.strictEqual(acct1[1].exit, null);
  assert.strictEqual(acct1[1].exitIndex, null);
  assert.strictEqual(acct1[1].entry, 50);
  assert.strictEqual(acct1[1].win, true);
  var acct2 = engine.tradeMarks(trades, 2, 10, 10000);
  assert.strictEqual(acct2.length, 1);
  assert.strictEqual(acct2[0].id, "short-loss");
  assert.strictEqual(acct2[0].side, "short");
  assert.strictEqual(acct2[0].loss, true);
  assert.ok(ids1.indexOf("short-loss") === -1);
  assert.ok(acct2.map(function (mark) { return mark.id; }).indexOf("long-win") === -1);
  var hidden = engine.tradeMarks(trades, 1, 1, 1000);
  assert.strictEqual(hidden.length, 0);
  var swapped = engine.tradeMarks(trades, 2, 30, 40000);
  assert.strictEqual(swapped.length, 1);
  assert.strictEqual(swapped[0].id, "short-loss");
  var all = engine.tradesForAccount(trades, 0);
  assert.strictEqual(all.length, 4);
  assert.strictEqual(engine.tradesForAccount(trades, 1).length, 3);
  assert.strictEqual(engine.tradesForAccount(trades, 2).length, 1);
});

check("winning days and UP&L share the 6pm ET session and ignore device zone", function () {
  var evening = time.etWallToUtcMs(2026, 1, 5, 19, 0, 0);
  var morning = time.etWallToUtcMs(2026, 1, 6, 10, 0, 0);
  var rollover = time.etWallToUtcMs(2026, 1, 6, 18, 0, 0);
  var before = time.etWallToUtcMs(2026, 1, 6, 17, 59, 0);
  assert.strictEqual(time.sessionDayKey(evening), time.sessionDayKey(morning));
  assert.notStrictEqual(time.sessionDayKey(morning), time.sessionDayKey(rollover));
  assert.strictEqual(time.sessionDayKey(before), time.sessionDayKey(morning));
  var trades = [
    { id: "a", pnl: 200, exitTime: evening },
    { id: "b", pnl: 80, exitTime: morning }
  ];
  assert.strictEqual(engine.sessionDayPnl(trades, morning, 40), 320);
  assert.strictEqual(engine.sessionDayPnl(trades, before, 0), 280);
  assert.strictEqual(engine.sessionDayPnl(trades, rollover, 15), 15);
  assert.strictEqual(engine.sessionDayPnl(trades, rollover, 0), 0);
  function winsAt(cursor, zone) {
    if (time.setZone) time.setZone(zone);
    var quote = engine.quotePayout({
      stage: "funded",
      status: "Active",
      accountSize: 50000,
      maxDD: 2000,
      balance: 53000,
      floor: 48000,
      cursorTime: cursor,
      trades: trades,
      openPnl: 0,
      payouts: [],
      rules: { minWinningDays: 5, winningDayMin: 150, split: 0.9, minPayout: 125, maxPayoutPct: 0.5, buffer: 0 }
    });
    var row = null;
    quote.checks.forEach(function (check) { if (check.id === "winning") row = check; });
    return row ? row.detail : "";
  }
  var et = winsAt(morning, "ET");
  var pt = winsAt(morning, "PT");
  var ct = winsAt(morning, "CT");
  assert.strictEqual(et, pt);
  assert.strictEqual(et, ct);
  assert.ok(et.indexOf("1/5") === 0, et);
  var combined = [
    { id: "e", pnl: 100, exitTime: evening },
    { id: "m", pnl: 100, exitTime: morning }
  ];
  var oneSession = engine.quotePayout({
    stage: "funded",
    status: "Active",
    accountSize: 50000,
    maxDD: 2000,
    balance: 53000,
    floor: 48000,
    cursorTime: morning,
    trades: combined,
    openPnl: 0,
    payouts: [],
    rules: { minWinningDays: 5, winningDayMin: 150, split: 0.9, minPayout: 125, maxPayoutPct: 0.5, buffer: 0 }
  });
  var oneRow = null;
  oneSession.checks.forEach(function (check) { if (check.id === "winning") oneRow = check; });
  assert.ok(oneRow.detail.indexOf("1/5") === 0, oneRow.detail);
  assert.strictEqual(oneRow.progress, 0.2);
  if (time.setZone) time.setZone("ET");
  var child = require("child_process");
  var script = "var t=require('./time.js'); process.stdout.write(t.sessionDayKey(t.etWallToUtcMs(2026,1,5,19,0,0))+' '+t.sessionDayKey(t.etWallToUtcMs(2026,1,6,18,0,0)));";
  function zoned(zone) {
    return child.execSync(process.execPath + " -e " + JSON.stringify(script), {
      cwd: __dirname,
      env: { PATH: process.env.PATH, TZ: zone },
      encoding: "utf8"
    }).trim();
  }
  assert.strictEqual(zoned("America/Los_Angeles"), zoned("America/New_York"));
  assert.strictEqual(zoned("Pacific/Auckland"), zoned("UTC"));
});

check("payout reset and offline trades merge to one winning-day count", function () {
  var store = require("./store.js");
  var cycle = time.etWallToUtcMs(2026, 1, 8, 11, 0, 0);
  var early = [
    { id: "d5", pnl: 200, exitTime: time.etWallToUtcMs(2026, 1, 5, 11, 0, 0) },
    { id: "d6", pnl: 200, exitTime: time.etWallToUtcMs(2026, 1, 6, 11, 0, 0) },
    { id: "d7", pnl: 200, exitTime: time.etWallToUtcMs(2026, 1, 7, 11, 0, 0) }
  ];
  var later = { id: "d9", pnl: 220, exitTime: time.etWallToUtcMs(2026, 1, 9, 11, 0, 0) };
  var payout = { at: cycle, cursor: 12, gross: 500, split: 0.9, net: 450, balanceAfter: 52000, floorAfter: 50000, locked: true };
  var phone = {
    id: "sess-pay",
    name: "Replay",
    updatedAt: "2026-03-02T18:00:00.000Z",
    trades: early.concat([later]),
    accounts: [{ id: "acct-1", n: 1, firm: "topstep", stage: "funded", payouts: [], payoutCycleAt: null, openPnl: 0, cursorTime: later.exitTime }]
  };
  var desktop = {
    id: "sess-pay",
    name: "Replay",
    updatedAt: "2026-03-02T16:00:00+00:00",
    trades: early.slice(),
    accounts: [{ id: "acct-1", n: 1, firm: "topstep", stage: "funded", payouts: [payout], payoutCycleAt: cycle, withdrawn: 500, mllLock: 50000, mllFrozen: true }]
  };
  assert.strictEqual(store.cloudNeedsFetch(phone, "2026-03-02T16:00:00+00:00"), true);
  assert.strictEqual(store.cloudNeedsFetch({ updatedAt: "2026-03-02T16:00:00.000Z", partial: false }, "2026-03-02T16:00:00+00:00"), false);
  var merged = store.mergeSessionBooks(
    { version: 1, activeId: "sess-pay", sessions: [phone], datasets: [] },
    [{ id: "row", name: "Replay", updated_at: "2026-03-02T16:00:00+00:00", data: desktop }]
  ).book.sessions[0];
  assert.strictEqual(merged.trades.length, 4);
  assert.strictEqual(merged.accounts[0].payouts.length, 1);
  assert.strictEqual(merged.accounts[0].payoutCycleAt, cycle);
  function count(session) {
    var quote = engine.quotePayout({
      stage: "funded",
      status: "Active",
      accountSize: 50000,
      maxDD: 2000,
      balance: 53000,
      floor: 50000,
      cursorTime: later.exitTime,
      openPnl: 40,
      trades: session.trades,
      payouts: session.accounts[0].payouts,
      payoutCycleAt: session.accounts[0].payoutCycleAt,
      rules: { minWinningDays: 5, winningDayMin: 150, split: 0.9, minPayout: 125, maxPayoutPct: 0.5, buffer: 0 }
    });
    var row = null;
    quote.checks.forEach(function (check) { if (check.id === "winning") row = check; });
    return row.detail;
  }
  var phoneOnly = count(phone);
  var after = count(merged);
  assert.ok(phoneOnly.indexOf("4/5") === 0, phoneOnly);
  assert.ok(after.indexOf("1/5") === 0, after);
  if (time.setZone) time.setZone("PT");
  assert.strictEqual(count(merged), after);
  if (time.setZone) time.setZone("ET");
});

if (pending.length) Promise.all(pending).then(runSessionDeviceSync).then(finish);
else runSessionDeviceSync().then(finish);
