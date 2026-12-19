/* Client-side broker CSV import. No network.
   Header names come from public exporter docs and journal importers,
   not from guessed layouts. Sources, named without links:
   - TopstepX Trades: Tradeways, StopTilt, TradeTally, Marble.
     Id, ContractName, EnteredAt, ExitedAt, EntryPrice, ExitPrice,
     Fees, PnL, Size, Type, TradeDay. Optional TradeDuration, Commissions.
   - TopstepX Orders: TradePilot Coach, UpSkalr, Actal.
     Id, AccountName, ContractName, Status, Size, Side, FilledAt,
     ExecutePrice, PositionDisposition. Side Bid is a buy, Ask is a sell.
     Only Status Filled is a fill.
   - Tradovate Performance: Roundturn, Actal, Sweep.
     symbol, _priceFormat, _priceFormatType, _tickSize, buyFillId,
     sellFillId, qty, buyPrice, sellPrice, pnl, boughtTimestamp,
     soldTimestamp, duration. No fee column. The earlier timestamp
     is the entry, so a sell-first row is a short. Losses use $(36.00).
   - NinjaTrader 8 Executions: NinjaTrader Executions help and Actal.
     Instrument, Action, Quantity, Price, Time, ID, E/X, Position,
     Order ID, Name, Commission, Rate, Account, Connection.
     Fills. Commission is per fill.
   - NinjaTrader 8 Trades: Actal.
     Trade number, Instrument, Market pos., Qty, Entry price, Exit price,
     Entry time, Exit time, Profit, Commission, plus fee columns
     Clearing Fee, Exchange Fee, IP Fee, NFA Fee when present.
   - Rithmic R | Trader Order History: Actal, Tradeways, TradeRonin.
     A Completed Orders section. Buy/Sell, Qty Filled, Symbol,
     Avg Fill Price, Order Number, Update Time or Last Fill Time
     (the header may include a zone, such as Update Time (EDT)),
     Commission, Commission Fill Rate. Working Orders are ignored.
     Status must contain Filled.
   - Rithmic Performance: Tradeways.
     Entry Buy/Sell, Exit Buy/Sell, Entry Price, Exit Price, Fill Size,
     Entry Time, Exit Time, Entry Order Number, Exit Order Number,
     Commission & Fees. Symbol is read when the export includes it.

   When a fee column is present, net P&L is after those fees.
   If the file P&L already matches price P&L minus fees, it is kept.
*/
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscJournalCsv = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var ROOTS = ["MNQ", "MES", "MYM", "M2K", "MCL", "MGC", "NQ", "ES", "YM", "RTY", "CL", "GC", "SI", "NG"];
  var MONTH_CODE = /^[FGHJKMNQUVXZ]\d{0,4}$/;
  var MONTH_NAME = /^(JAN|JANUARY|FEB|FEBRUARY|MAR|MARCH|APR|APRIL|MAY|JUN|JUNE|JUL|JULY|AUG|AUGUST|SEP|SEPT|SEPTEMBER|OCT|OCTOBER|NOV|NOVEMBER|DEC|DECEMBER)\s*\d{0,4}$/;
  var POINT_VALUES = { MNQ: 2, NQ: 20, ES: 50, MES: 5, RTY: 50, M2K: 5, YM: 5, MYM: 0.5, CL: 1000, MCL: 100, GC: 100, MGC: 10, SI: 5000, NG: 10000 };

  var PRESETS = [
    {
      id: "topstep-trades",
      label: "TopstepX trades",
      kind: "round",
      test: function (h) { return has(h, "ContractName") && has(h, "EnteredAt") && has(h, "ExitedAt") && has(h, "EntryPrice"); }
    },
    {
      id: "topstep-orders",
      label: "TopstepX orders",
      kind: "fills",
      test: function (h) { return has(h, "ContractName") && has(h, "ExecutePrice") && has(h, "FilledAt") && has(h, "Status"); }
    },
    {
      id: "tradovate-performance",
      label: "Tradovate performance",
      kind: "round",
      test: function (h) { return has(h, "buyPrice") && has(h, "sellPrice") && has(h, "boughtTimestamp") && has(h, "soldTimestamp"); }
    },
    {
      id: "ninjatrader-executions",
      label: "NinjaTrader executions",
      kind: "fills",
      test: function (h) { return has(h, "Instrument") && has(h, "Action") && has(h, "Quantity") && has(h, "Price") && has(h, "Time") && has(h, "E/X") && !has(h, "Entry price"); }
    },
    {
      id: "ninjatrader-trades",
      label: "NinjaTrader trades",
      kind: "round",
      test: function (h) { return has(h, "Instrument") && has(h, "Market pos.") && has(h, "Entry price") && has(h, "Exit price"); }
    },
    {
      id: "rithmic-orders",
      label: "Rithmic order history",
      kind: "fills",
      test: function (h) { return has(h, "Buy/Sell") && has(h, "Qty Filled") && has(h, "Avg Fill Price") && (has(h, "Update Time") || has(h, "Last Fill Time")); }
    },
    {
      id: "rithmic-performance",
      label: "Rithmic performance",
      kind: "round",
      test: function (h) { return has(h, "Entry Buy/Sell") && has(h, "Exit Buy/Sell") && has(h, "Entry Price") && has(h, "Fill Size"); }
    }
  ];

  var MAP_FIELDS = [
    { id: "tradedAt", label: "Date / time" },
    { id: "symbol", label: "Symbol" },
    { id: "side", label: "Side" },
    { id: "size", label: "Quantity" },
    { id: "entry", label: "Entry price" },
    { id: "exit", label: "Exit price" },
    { id: "pnl", label: "P&L" },
    { id: "fees", label: "Fees / commissions" }
  ];

  function pad(n) { return String(n).padStart(2, "0"); }

  function roundMoney(value) {
    return Math.round(Number(value) * 100) / 100;
  }

  function headerKey(value) {
    return String(value || "").replace(/^\uFEFF/, "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function has(headers, name) {
    return findCol(headers, [name]) !== -1;
  }

  function findCol(headers, names) {
    var keys = (headers || []).map(headerKey);
    for (var i = 0; i < names.length; i++) {
      var want = headerKey(names[i]);
      for (var c = 0; c < keys.length; c++) {
        if (keys[c] === want) return c;
        if (want.length >= 8 && keys[c].indexOf(want) === 0) return c;
      }
    }
    return -1;
  }

  function cell(row, headers, names) {
    var index = findCol(headers, names);
    if (index < 0 || !row || index >= row.length) return "";
    return String(row[index] == null ? "" : row[index]).trim();
  }

  function parseCsv(text) {
    var src = String(text || "").replace(/^\uFEFF/, "");
    var rows = [];
    var row = [];
    var field = "";
    var quoted = false;
    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i);
      if (quoted) {
        if (ch === '"') {
          if (src.charAt(i + 1) === '"') { field += '"'; i += 1; }
          else quoted = false;
        } else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else if (ch !== "\r") field += ch;
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(function (item) {
      return item.some(function (value) { return String(value || "").trim() !== ""; });
    });
  }

  function sliceSection(rows, marker) {
    var start = -1;
    for (var i = 0; i < rows.length; i++) {
      var label = rows[i].map(function (value) { return String(value || "").trim(); }).join(" ").toLowerCase();
      if (label.indexOf(marker) !== -1 && rows[i].filter(function (value) { return String(value || "").trim(); }).length <= 2) {
        start = i + 1;
        break;
      }
    }
    if (start === -1) return rows;
    var end = rows.length;
    for (var j = start + 1; j < rows.length; j++) {
      var text = rows[j].map(function (value) { return String(value || "").trim(); }).join(" ").toLowerCase();
      if ((text.indexOf("working orders") !== -1 || text.indexOf("completed orders") !== -1) && rows[j].length <= 2) {
        end = j;
        break;
      }
    }
    return rows.slice(start, end);
  }

  function tableFrom(text, presetId) {
    var rows = parseCsv(text);
    if (presetId === "rithmic-orders" || (!presetId && rows.some(function (row) {
      return row.join(" ").toLowerCase().indexOf("completed orders") !== -1;
    }))) {
      rows = sliceSection(rows, "completed orders");
    }
    if (!rows.length) return { headers: [], records: [] };
    var headers = rows[0].map(function (value) { return String(value || "").replace(/^\uFEFF/, "").trim(); });
    var records = [];
    for (var i = 1; i < rows.length; i++) {
      if (rows[i].every(function (value) { return !String(value || "").trim(); })) continue;
      records.push(rows[i]);
    }
    return { headers: headers, records: records };
  }

  function detectPreset(headers) {
    for (var i = 0; i < PRESETS.length; i++) {
      if (PRESETS[i].test(headers || [])) return PRESETS[i].id;
    }
    return "";
  }

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }

  function to24(hour, ap) {
    var h = Number(hour) % 12;
    if (String(ap || "").toLowerCase() === "pm") h += 12;
    return h;
  }

  function realDate(year, month, day) {
    var date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  function parseWhen(value) {
    var text = String(value || "").trim().replace(/\s*(Z|[+-]\d{2}:?\d{2})$/i, "").trim();
    if (!text) return "";
    var iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(text);
    var us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i.exec(text);
    var year;
    var month;
    var day;
    var hour = 0;
    var minute = 0;
    if (iso) {
      year = Number(iso[1]); month = Number(iso[2]); day = Number(iso[3]);
      hour = Number(iso[4]); minute = Number(iso[5]);
      if (iso[7]) hour = to24(hour, iso[7]);
    } else if (us) {
      month = Number(us[1]); day = Number(us[2]); year = Number(us[3]);
      if (us[4] != null) {
        hour = Number(us[4]); minute = Number(us[5]);
        if (us[7]) hour = to24(hour, us[7]);
      }
    } else return "";
    if (!realDate(year, month, day) || hour > 23 || minute > 59) return "";
    return year + "-" + pad(month) + "-" + pad(day) + "T" + pad(hour) + ":" + pad(minute);
  }

  function parseMoney(value) {
    if (value == null) return null;
    var text = String(value).trim();
    if (!text || text === "-" || text === "—" || text === "$-") return null;
    var neg = false;
    if (/^\(.*\)$/.test(text)) { neg = true; text = text.slice(1, -1).trim(); }
    text = text.replace(/\$/g, "").replace(/,/g, "").replace(/\s/g, "");
    if (/^\(.*\)$/.test(text)) { neg = true; text = text.slice(1, -1); }
    if (text.charAt(0) === "-") { neg = true; text = text.slice(1); }
    if (!/^\d+(\.\d+)?$/.test(text)) return null;
    var number = Number(text);
    return neg ? -number : number;
  }

  function parseQty(value) {
    var number = Number(String(value || "").replace(/,/g, "").trim());
    if (!Number.isFinite(number) || number <= 0) return null;
    return number;
  }

  function rootSymbol(raw) {
    var text = String(raw || "").trim().toUpperCase().replace(/\s+/g, " ");
    text = text.replace(/\.(CME|NYMEX|COMEX|CBOT|NYMEX|GLOBEX)$/i, "");
    if (!text) return "";
    var roots = ROOTS.slice().sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < roots.length; i++) {
      var root = roots[i];
      if (text === root) return root;
      if (text.indexOf(root) !== 0) continue;
      var rest = text.slice(root.length).trim();
      if (!rest) return root;
      if (MONTH_CODE.test(rest) || MONTH_NAME.test(rest) || /^[\d\-/]+$/.test(rest)) return root;
    }
    var lead = /^[A-Z0-9./-]+/.exec(text.replace(/\s/g, ""));
    return lead ? lead[0].slice(0, 16) : "";
  }

  function sideFrom(value) {
    var text = String(value || "").trim().toLowerCase();
    if (!text) return "";
    if (text === "long" || text === "buy" || text === "b" || text === "bid") return "long";
    if (text === "short" || text === "sell" || text === "s" || text === "ask") return "short";
    if (text.indexOf("long") !== -1 || text.indexOf("buy") !== -1) return "long";
    if (text.indexOf("short") !== -1 || text.indexOf("sell") !== -1) return "short";
    return "";
  }

  function fillSide(value) {
    var text = String(value || "").trim().toLowerCase();
    if (text === "buy" || text === "b" || text === "bid" || text.indexOf("buy") === 0) return "buy";
    if (text === "sell" || text === "s" || text === "ask" || text.indexOf("sell") === 0) return "sell";
    return "";
  }

  function defaultPointValue(symbol) {
    var key = rootSymbol(symbol);
    if (Object.prototype.hasOwnProperty.call(POINT_VALUES, key)) return POINT_VALUES[key];
    return null;
  }

  function grossPnl(side, entry, exit, size, pointValue) {
    if (pointValue == null || entry == null || exit == null || !size) return null;
    var points = side === "short" ? entry - exit : exit - entry;
    return roundMoney(points * size * pointValue);
  }

  function resolveNet(filePnl, fees, gross) {
    var fee = fees == null ? 0 : fees;
    if (!Number.isFinite(fee) || fee < 0) fee = 0;
    if (filePnl == null || !Number.isFinite(filePnl)) {
      if (gross == null) return null;
      return roundMoney(gross - fee);
    }
    if (!fee) return roundMoney(filePnl);
    if (gross != null && Math.abs(filePnl - roundMoney(gross - fee)) <= 0.05) return roundMoney(filePnl);
    if (gross != null && Math.abs(filePnl - gross) <= 0.05) return roundMoney(filePnl - fee);
    return roundMoney(filePnl - fee);
  }

  function importHash(trade) {
    function num(value) {
      if (value == null || value === "") return "";
      var number = Number(value);
      return Number.isFinite(number) ? String(roundMoney(number * 100) / 100) : "";
    }
    return [
      "v1",
      trade.tradedAt || "",
      trade.symbol || "",
      trade.side || "",
      num(trade.size),
      num(trade.entry),
      num(trade.exit)
    ].join("|");
  }

  function makeTrade(fields) {
    var symbol = rootSymbol(fields.symbol);
    var pointValue = fields.pointValue != null ? fields.pointValue : defaultPointValue(symbol);
    var gross = grossPnl(fields.side, fields.entry, fields.exit, fields.size, pointValue);
    var pnl = resolveNet(fields.filePnl, fields.fees, gross);
    if (!symbol || !fields.side || !fields.size || !fields.tradedAt || pnl == null) return null;
    var trade = {
      symbol: symbol,
      contract: String(fields.symbol || "").trim(),
      side: fields.side,
      size: fields.size,
      entry: fields.entry == null ? null : fields.entry,
      exit: fields.exit == null ? null : fields.exit,
      pnl: pnl,
      fees: fields.fees || 0,
      tradedAt: fields.tradedAt,
      pointValue: pointValue,
      importSource: fields.importSource || "",
      needsReview: true
    };
    trade.importHash = importHash(trade);
    return trade;
  }

  function pairFills(fills, importSource, pointValueFor) {
    var groups = {};
    var order = [];
    (fills || []).forEach(function (fill) {
      var symbol = String(fill.symbol || "").trim().toUpperCase();
      if (!rootSymbol(symbol)) return;
      if (!groups[symbol]) { groups[symbol] = []; order.push(symbol); }
      groups[symbol].push(fill);
    });
    var trades = [];
    var open = [];
    order.forEach(function (symbol) {
      var lots = [];
      groups[symbol].slice().sort(function (a, b) {
        if (a.time !== b.time) return a.time < b.time ? -1 : 1;
        return String(a.id || "").localeCompare(String(b.id || ""));
      }).forEach(function (fill) {
        var remaining = fill.qty;
        var feePer = fill.qty ? (Number(fill.fee) || 0) / fill.qty : 0;
        if (lots.length && lots[0].side !== fill.side && remaining > 0) {
          var closed = 0;
          var entryNotional = 0;
          var entryFee = 0;
          var entryTime = lots[0].time;
          var openSide = lots[0].side;
          while (remaining > 0 && lots.length && lots[0].side !== fill.side) {
            var take = Math.min(remaining, lots[0].qty);
            entryNotional += take * lots[0].price;
            entryFee += take * lots[0].feePer;
            lots[0].qty = roundMoney(lots[0].qty - take);
            remaining = roundMoney(remaining - take);
            closed += take;
            if (lots[0].qty <= 0.0000001) lots.shift();
          }
          if (closed > 0) {
            var side = openSide === "buy" ? "long" : "short";
            var trade = makeTrade({
              symbol: symbol,
              side: side,
              size: closed,
              entry: entryNotional / closed,
              exit: fill.price,
              filePnl: null,
              fees: entryFee + feePer * closed,
              tradedAt: entryTime,
              pointValue: pointValueFor(rootSymbol(symbol)),
              importSource: importSource
            });
            if (trade) trades.push(trade);
          }
        }
        if (remaining > 0.0000001) {
          lots.push({ side: fill.side, qty: remaining, price: fill.price, time: fill.time, feePer: feePer });
        }
      });
      lots.forEach(function (lot) {
        if (lot.qty > 0) open.push({ symbol: rootSymbol(symbol), qty: lot.qty, side: lot.side });
      });
    });
    return { trades: trades, open: open };
  }

  function readFills(preset, headers, records) {
    var fills = [];
    var skipped = [];
    records.forEach(function (row, index) {
      var symbol = "";
      var action = "";
      var qty = null;
      var price = null;
      var time = "";
      var fee = 0;
      var id = String(index + 1);
      var status = "";
      if (preset === "topstep-orders") {
        status = cell(row, headers, ["Status"]);
        if (status && status.toLowerCase() !== "filled") { skipped.push("Row " + (index + 2) + " is " + status + ", not a fill."); return; }
        symbol = cell(row, headers, ["ContractName"]);
        action = fillSide(cell(row, headers, ["Side"]));
        qty = parseQty(cell(row, headers, ["Size"]));
        price = parseMoney(cell(row, headers, ["ExecutePrice"]));
        time = parseWhen(cell(row, headers, ["FilledAt"]));
        id = cell(row, headers, ["Id"]) || id;
      } else if (preset === "ninjatrader-executions") {
        symbol = cell(row, headers, ["Instrument"]);
        action = fillSide(cell(row, headers, ["Action"]));
        qty = parseQty(cell(row, headers, ["Quantity"]));
        price = parseMoney(cell(row, headers, ["Price"]));
        time = parseWhen(cell(row, headers, ["Time"]));
        fee = parseMoney(cell(row, headers, ["Commission"])) || 0;
        id = cell(row, headers, ["ID"]) || id;
      } else if (preset === "rithmic-orders") {
        status = cell(row, headers, ["Status"]);
        if (status && status.toLowerCase().indexOf("filled") === -1) { skipped.push("Row " + (index + 2) + " is not filled."); return; }
        symbol = cell(row, headers, ["Symbol"]);
        action = fillSide(cell(row, headers, ["Buy/Sell"]));
        qty = parseQty(cell(row, headers, ["Qty Filled"]));
        price = parseMoney(cell(row, headers, ["Avg Fill Price"]));
        time = parseWhen(cell(row, headers, ["Update Time", "Last Fill Time"]));
        var commission = parseMoney(cell(row, headers, ["Commission"]));
        var rate = parseMoney(cell(row, headers, ["Commission Fill Rate"]));
        fee = commission != null ? commission : (rate != null && qty ? rate * qty : 0);
        id = cell(row, headers, ["Order Number"]) || id;
      } else {
        symbol = cell(row, headers, ["Symbol", "Instrument", "Contract", "ContractName"]);
        action = fillSide(cell(row, headers, ["Side", "B/S", "Buy/Sell", "Action"]));
        qty = parseQty(cell(row, headers, ["Qty", "Quantity", "Size", "Qty Filled"]));
        price = parseMoney(cell(row, headers, ["Price", "Entry price", "Avg Fill Price", "ExecutePrice"]));
        time = parseWhen(cell(row, headers, ["Time", "Date", "Date/Time", "Timestamp", "FilledAt"]));
        fee = parseMoney(cell(row, headers, ["Fees", "Commission", "Commissions"])) || 0;
      }
      if (!symbol || !action || !qty || price == null || !time) {
        skipped.push("Row " + (index + 2) + " is missing a symbol, side, quantity, price, or time.");
        return;
      }
      fills.push({ symbol: symbol, side: action, qty: qty, price: price, time: time, fee: fee, id: id });
    });
    return { fills: fills, skipped: skipped };
  }

  function readRounds(preset, headers, records, pointValueFor) {
    var trades = [];
    var skipped = [];
    records.forEach(function (row, index) {
      var fields = { importSource: preset };
      if (preset === "topstep-trades") {
        if (!parseWhen(cell(row,headers,["ExitedAt"]))) { skipped.push("Row "+(index+2)+" has no closed exit time.");return; }
        fields.symbol = cell(row, headers, ["ContractName"]);
        fields.side = sideFrom(cell(row, headers, ["Type"]));
        fields.size = parseQty(cell(row, headers, ["Size"]));
        fields.entry = parseMoney(cell(row, headers, ["EntryPrice"]));
        fields.exit = parseMoney(cell(row, headers, ["ExitPrice"]));
        fields.tradedAt = parseWhen(cell(row, headers, ["EnteredAt"]));
        fields.filePnl = parseMoney(cell(row, headers, ["PnL"]));
        var fees = parseMoney(cell(row, headers, ["Fees"])) || 0;
        var commissions = parseMoney(cell(row, headers, ["Commissions"])) || 0;
        fields.fees = roundMoney(fees + commissions);
      } else if (preset === "tradovate-performance") {
        var bought = parseWhen(cell(row, headers, ["boughtTimestamp"]));
        var sold = parseWhen(cell(row, headers, ["soldTimestamp"]));
        if (!bought || !sold) { skipped.push("Row "+(index+2)+" has no complete buy and sell time.");return; }
        var buyPrice = parseMoney(cell(row, headers, ["buyPrice"]));
        var sellPrice = parseMoney(cell(row, headers, ["sellPrice"]));
        fields.symbol = cell(row, headers, ["symbol"]);
        fields.size = parseQty(cell(row, headers, ["qty"]));
        fields.filePnl = parseMoney(cell(row, headers, ["pnl"]));
        fields.fees = 0;
        if (bought && sold && bought <= sold) {
          fields.side = "long"; fields.entry = buyPrice; fields.exit = sellPrice; fields.tradedAt = bought;
        } else {
          fields.side = "short"; fields.entry = sellPrice; fields.exit = buyPrice; fields.tradedAt = sold || bought;
        }
      } else if (preset === "ninjatrader-trades") {
        if (!parseWhen(cell(row,headers,["Exit time"]))) { skipped.push("Row "+(index+2)+" has no closed exit time.");return; }
        fields.symbol = cell(row, headers, ["Instrument"]);
        fields.side = sideFrom(cell(row, headers, ["Market pos."]));
        fields.size = parseQty(cell(row, headers, ["Qty"]));
        fields.entry = parseMoney(cell(row, headers, ["Entry price"]));
        fields.exit = parseMoney(cell(row, headers, ["Exit price"]));
        fields.tradedAt = parseWhen(cell(row, headers, ["Entry time"]));
        fields.filePnl = parseMoney(cell(row, headers, ["Profit"]));
        fields.fees = roundMoney(
          (parseMoney(cell(row, headers, ["Commission"])) || 0) +
          (parseMoney(cell(row, headers, ["Clearing Fee"])) || 0) +
          (parseMoney(cell(row, headers, ["Exchange Fee"])) || 0) +
          (parseMoney(cell(row, headers, ["IP Fee"])) || 0) +
          (parseMoney(cell(row, headers, ["NFA Fee"])) || 0)
        );
      } else if (preset === "rithmic-performance") {
        if (!parseWhen(cell(row,headers,["Exit Time"]))) { skipped.push("Row "+(index+2)+" has no closed exit time.");return; }
        fields.symbol = cell(row, headers, ["Symbol", "Contract", "Instrument"]);
        fields.side = sideFrom(cell(row, headers, ["Entry Buy/Sell"]));
        fields.size = parseQty(cell(row, headers, ["Fill Size"]));
        fields.entry = parseMoney(cell(row, headers, ["Entry Price"]));
        fields.exit = parseMoney(cell(row, headers, ["Exit Price"]));
        fields.tradedAt = parseWhen(cell(row, headers, ["Entry Time"]));
        fields.filePnl = null;
        fields.fees = parseMoney(cell(row, headers, ["Commission & Fees"])) || 0;
      }
      fields.pointValue = pointValueFor(rootSymbol(fields.symbol));
      var trade = fields.entry == null || fields.exit == null ? null : makeTrade(fields);
      if (!trade) skipped.push("Row " + (index + 2) + " could not be read as a closed trade.");
      else {
        if (preset === "topstep-trades") trade.brokerId = cell(row, headers, ["Id"]);
        else if (preset === "tradovate-performance") {
          var buyId = cell(row, headers, ["buyFillId"]), sellId = cell(row, headers, ["sellFillId"]);
          if (buyId && sellId) trade.brokerId = buyId + ":" + sellId;
        }
        trades.push(trade);
      }
    });
    return { trades: trades, skipped: skipped };
  }

  function suggestMap(headers) {
    var guesses = {
      tradedAt: ["date/time", "datetime", "timestamp", "entry time", "time", "date", "filledat", "enteredat"],
      symbol: ["symbol", "contract", "contractname", "instrument", "market"],
      side: ["side", "b/s", "buy/sell", "type", "action", "market pos."],
      size: ["qty", "quantity", "size", "contracts", "qty filled"],
      entry: ["entry price", "entryprice", "price", "avg fill price", "executeprice", "buyprice"],
      exit: ["exit price", "exitprice", "sellprice"],
      pnl: ["p&l", "pnl", "profit", "net p&l", "net pnl"],
      fees: ["fees", "commission", "commissions", "commission & fees"]
    };
    var map = {};
    Object.keys(guesses).forEach(function (field) {
      var index = findCol(headers, guesses[field]);
      map[field] = index === -1 ? "" : headers[index];
    });
    return map;
  }

  function headerSignature(headers) {
    return (headers || []).map(headerKey).join("|");
  }

  function readMapped(headers, records, mapping, pointValueFor) {
    var map = mapping || {};
    function col(row, field) {
      if (!map[field]) return "";
      return cell(row, headers, [map[field]]);
    }
    var asFills = !map.exit;
    if (asFills) {
      var fills = [];
      var skipped = [];
      records.forEach(function (row, index) {
        var fill = {
          symbol: col(row, "symbol"),
          side: fillSide(col(row, "side")) || (sideFrom(col(row, "side")) === "long" ? "buy" : sideFrom(col(row, "side")) === "short" ? "sell" : ""),
          qty: parseQty(col(row, "size")),
          price: parseMoney(col(row, "entry")),
          time: parseWhen(col(row, "tradedAt")),
          fee: parseMoney(col(row, "fees")) || 0,
          id: String(index + 1)
        };
        if (!fill.symbol || !fill.side || !fill.qty || fill.price == null || !fill.time) {
          skipped.push("Row " + (index + 2) + " is missing a mapped value.");
          return;
        }
        fills.push(fill);
      });
      var paired = pairFills(fills, "mapped", pointValueFor);
      return { trades: paired.trades, skipped: skipped, open: paired.open, kind: "fills" };
    }
    var trades = [];
    var missed = [];
    records.forEach(function (row, index) {
      var fields = {
        symbol: col(row, "symbol"),
        side: sideFrom(col(row, "side")),
        size: parseQty(col(row, "size")),
        entry: parseMoney(col(row, "entry")),
        exit: parseMoney(col(row, "exit")),
        tradedAt: parseWhen(col(row, "tradedAt")),
        filePnl: parseMoney(col(row, "pnl")),
        fees: parseMoney(col(row, "fees")) || 0,
        importSource: "mapped",
        pointValue: pointValueFor(rootSymbol(col(row, "symbol")))
      };
      var trade = makeTrade(fields);
      if (!trade) missed.push("Row " + (index + 2) + " could not be read with this mapping.");
      else trades.push(trade);
    });
    return { trades: trades, skipped: missed, open: [], kind: "round" };
  }

  // Exact column aliases only. Partition the raw rows BEFORE matching fills:
  // two accounts can trade the same instrument in opposite directions.
  function accountColumn(headers) {
    var keys = (headers || []).map(function (h) { return headerKey(h).replace(/[ _#-]/g, ""); });
    var names = ["accountid","accountnumber","accountname","account","acctid","acct"];
    for (var i = 0; i < names.length; i++) {
      var index = keys.indexOf(names[i]);
      if (index >= 0) return index;
    }
    return -1;
  }

  function parseBrokerCsv(text, options) {
    var opts = options || {};
    var pointValueFor = opts.pointValueFor || defaultPointValue;
    var probed = tableFrom(text, "");
    var presetId = opts.preset || detectPreset(probed.headers);
    if (!presetId && !opts.mapping) {
      return {
        ok: false, preset: "", presetLabel: "", kind: "", headers: probed.headers,
        trades: [], skipped: [], open: [], groups: [],
        warnings: probed.headers.length ? ["These headers are not a known export. Map the columns."] : ["This file has no header row."],
        needsMapping: probed.headers.length > 0,
        suggestedMap: suggestMap(probed.headers), signature: headerSignature(probed.headers)
      };
    }
    var table = presetId ? tableFrom(text, presetId) : probed;
    var preset = presetById(presetId);
    if (presetId && !preset) return finish({trades:[],skipped:["Unsupported preset."],open:[]}, "", table.headers, false);
    var col = accountColumn(table.headers), groups = [], grouped = new Map();
    table.records.forEach(function(row){
      var id = col < 0 ? "" : String(row[col] == null ? "" : row[col]).trim();
      // Oversized or invalid account names must never be silently matched.
      if (id.length > 160 || /[\u0000-\u001f]/.test(id)) id = "";
      if (!grouped.has(id)) { var group={accountId:id,records:[]}; grouped.set(id,group);groups.push(group); }
      grouped.get(id).records.push(row);
    });
    var all = {trades:[],skipped:[],open:[],kind:preset ? preset.kind : (opts.mapping.exit ? "round" : "fills")}, details=[];
    groups.forEach(function(group){
      var read;
      if (!preset || (opts.mapping && opts.forceMap)) read=readMapped(table.headers,group.records,opts.mapping,pointValueFor);
      else if (preset.kind === "fills") {
        var fills=readFills(presetId,table.headers,group.records);
        var paired=pairFills(fills.fills,presetId,pointValueFor);
        read={trades:paired.trades,skipped:fills.skipped,open:paired.open};
      } else read=readRounds(presetId,table.headers,group.records,pointValueFor);
      details.push({accountId:group.accountId,trades:read.trades || [],skipped:read.skipped || [],open:read.open || []});
      all.trades=all.trades.concat(read.trades || []);
      all.skipped=all.skipped.concat(read.skipped || []);
      all.open=all.open.concat(read.open || []);
    });
    var result=finish(all,presetId || "",table.headers,false);
    result.groups=details;
    result.accountColumn=col>=0 ? table.headers[col] : "";
    return result;
  }

  function finish(read, presetId, headers, needsMapping) {
    var preset = presetById(presetId);
    var warnings = (read.skipped || []).slice(0, 8);
    (read.open || []).forEach(function (lot) {
      warnings.push(lot.qty + " " + lot.symbol + " still open, so that piece was left out.");
    });
    return {
      ok: (read.trades || []).length > 0,
      preset: presetId,
      presetLabel: preset ? preset.label : (presetId === "mapped" ? "Mapped columns" : ""),
      kind: read.kind || (preset ? preset.kind : ""),
      headers: headers,
      trades: read.trades || [],
      skipped: read.skipped || [],
      open: read.open || [],
      warnings: warnings,
      needsMapping: needsMapping,
      suggestedMap: suggestMap(headers),
      signature: headerSignature(headers)
    };
  }

  function dedupeBrokerTrades(existing, incoming) {
    var seen = {};
    (existing || []).forEach(function (trade) {
      if (trade && trade.importHash) seen[trade.importHash] = true;
    });
    var add = [];
    var skip = [];
    (incoming || []).forEach(function (trade) {
      var hash = trade && trade.importHash;
      if (hash && seen[hash]) skip.push(trade);
      else {
        if (hash) seen[hash] = true;
        add.push(trade);
      }
    });
    return { add: add, skip: skip };
  }

  return {
    PRESETS: PRESETS.map(function (item) { return { id: item.id, label: item.label, kind: item.kind }; }),
    MAP_FIELDS: MAP_FIELDS,
    parseCsv: parseCsv,
    detectPreset: detectPreset,
    parseWhen: parseWhen,
    parseMoney: parseMoney,
    rootSymbol: rootSymbol,
    importHash: importHash,
    pairFills: pairFills,
    suggestMap: suggestMap,
    headerSignature: headerSignature,
    parseBrokerCsv: parseBrokerCsv,
    dedupeBrokerTrades: dedupeBrokerTrades,
    resolveNet: resolveNet
  };
});
