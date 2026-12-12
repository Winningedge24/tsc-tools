/* A small Pine v5/v6 indicator runner for the replay.
   Scripts run bar by bar on the candles they are given. Those candles are
   the revealed bars of the active timeframe, so a script cannot see the
   future. TradingView-only calls are reported and skipped. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscPine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PRESET_NAME = "TSC Momentum Setup (Pine)";
  var PRESET = [
    "//@version=5",
    "indicator(\"TSC Momentum Setup (Pine)\", overlay=true)",
    "emaLen = input.int(9, \"EMA length\", minval=1)",
    "dmiLen = input.int(14, \"DMI length\", minval=1)",
    "shadeBars = input.int(5, \"Shade after bars\", minval=1)",
    "bullColor = input.color(color.teal, \"Bull environment\")",
    "bearColor = input.color(color.red, \"Bear environment\")",
    "ema9 = ta.ema(close, emaLen)",
    "[diPlus1, diMinus1, adx1] = ta.dmi(dmiLen, dmiLen)",
    "[diPlus2, diMinus2, adx2] = ta.dmi(dmiLen * 2, dmiLen)",
    "[diPlus3, diMinus3, adx3] = ta.dmi(dmiLen * 3, dmiLen)",
    "dmiBull = diPlus1 > diMinus1 and diPlus2 > diMinus2 and diPlus3 > diMinus3 and diPlus1 > diPlus1[1] and diPlus2 > diPlus2[1] and diPlus3 > diPlus3[1]",
    "dmiBear = diMinus1 > diPlus1 and diMinus2 > diPlus2 and diMinus3 > diPlus3 and diMinus1 > diMinus1[1] and diMinus2 > diMinus2[1] and diMinus3 > diMinus3[1]",
    "[macd1, sig1, hist1] = ta.macd(close, 12, 26, 9)",
    "[macd2, sig2, hist2] = ta.macd(close, 8, 21, 5)",
    "macdBull = macd1 > sig1 and macd2 > sig2",
    "macdBear = macd1 < sig1 and macd2 < sig2",
    "bull = dmiBull and macdBull and close > ema9",
    "bear = dmiBear and macdBear and close < ema9",
    "var bullCount = 0",
    "var bearCount = 0",
    "if bull",
    "    bullCount := bullCount + 1",
    "    bearCount := 0",
    "else if bear",
    "    bearCount := bearCount + 1",
    "    bullCount := 0",
    "else",
    "    bullCount := 0",
    "    bearCount := 0",
    "shade = bullCount >= shadeBars ? color.new(bullColor, 78) : bearCount >= shadeBars ? color.new(bearColor, 78) : na",
    "bgcolor(shade)",
    "plot(ema9, \"EMA 9\", color=color.teal, linewidth=2)"
  ].join("\n");

  var COLORS = {
    red: "#f23645",
    green: "#0f6b4c",
    blue: "#2962ff",
    teal: "#0f5c56",
    orange: "#ff9800",
    yellow: "#fdd835",
    purple: "#7b1fa2",
    white: "#ffffff",
    black: "#1a1f26",
    gray: "#787b86",
    grey: "#787b86",
    silver: "#b2b5be",
    lime: "#00c853",
    aqua: "#00acc1",
    fuchsia: "#e040fb",
    maroon: "#880e4f",
    navy: "#1a237e",
    olive: "#827717"
  };

  var TYPE_WORDS = { int: 1, float: 1, bool: 1, string: 1, color: 1 };
  var TA = {
    ema: 1, sma: 1, wma: 1, rma: 1, rsi: 1, macd: 1, dmi: 1, atr: 1, kc: 1, bb: 1,
    vwap: 1, crossover: 1, crossunder: 1, highest: 1, lowest: 1, change: 1, rising: 1, falling: 1
  };
  var MATH = { abs: 1, max: 1, min: 1, round: 1, floor: 1, ceil: 1, sqrt: 1, pow: 1, log: 1 };
  var SKIP_PREFIX = ["request.", "strategy.", "table.", "array.", "matrix.", "map.", "label.", "box.", "polyline.", "line.", "drawing."];

  function isNA(value) {
    return value == null || (typeof value === "number" && !isFinite(value));
  }

  function truthy(value) {
    if (isNA(value) || value === false || value === 0) return false;
    return true;
  }

  function num(value) {
    if (value == null || value === false) return value === false ? 0 : null;
    if (value === true) return 1;
    if (typeof value === "number") return isFinite(value) ? value : null;
    if (typeof value === "string" && value.trim() !== "") {
      var parsed = Number(value);
      return isFinite(parsed) ? parsed : null;
    }
    return null;
  }

  function cssOf(value) {
    if (isNA(value)) return null;
    if (typeof value === "string") return value;
    if (!value || value.kind !== "color") return null;
    var hex = value.hex || "#0f5c56";
    var transp = value.transp || 0;
    if (transp <= 0) return hex;
    var h = hex.replace("#", "");
    if (h.length !== 6) return hex;
    var n = parseInt(h, 16);
    var alpha = Math.max(0, Math.min(1, 1 - transp / 100));
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha.toFixed(3) + ")";
  }

  function colorValue(hex, transp) {
    return { kind: "color", hex: hex, transp: transp || 0 };
  }

  function unsupportedText(name) {
    return name + " is a TradingView-only feature. This replay runs the script on bars already revealed, so that call is skipped.";
  }

  function isUnsupportedName(name) {
    if (!name) return false;
    for (var i = 0; i < SKIP_PREFIX.length; i++) {
      if (name.indexOf(SKIP_PREFIX[i]) === 0) return true;
    }
    return false;
  }

  function lex(source) {
    var text = String(source || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var lines = text.split("\n");
    var tokens = [];
    var indents = [0];
    var depth = 0;
    function push(type, value, line) {
      tokens.push({ type: type, value: value, line: line });
    }
    function tokenize(line, textLine, lineNo) {
      var i = 0;
      while (i < textLine.length) {
        var ch = textLine.charAt(i);
        if (ch === " " || ch === "\t") { i++; continue; }
        if (ch === "/" && textLine.charAt(i + 1) === "/") break;
        if (ch === "\"" || ch === "'") {
          var quote = ch;
          var s = "";
          i++;
          while (i < textLine.length && textLine.charAt(i) !== quote) {
            if (textLine.charAt(i) === "\\" && i + 1 < textLine.length) {
              s += textLine.charAt(i + 1);
              i += 2;
              continue;
            }
            s += textLine.charAt(i);
            i++;
          }
          i++;
          push("string", s, lineNo);
          continue;
        }
        if (ch === "." && /[0-9]/.test(textLine.charAt(i + 1)) || /[0-9]/.test(ch)) {
          var start = i;
          i++;
          while (i < textLine.length && /[0-9.]/.test(textLine.charAt(i))) i++;
          push("number", Number(textLine.slice(start, i)), lineNo);
          continue;
        }
        if (/[A-Za-z_]/.test(ch)) {
          var id = "";
          while (i < textLine.length && /[A-Za-z0-9_]/.test(textLine.charAt(i))) {
            id += textLine.charAt(i);
            i++;
          }
          if (id === "and" || id === "or" || id === "not" || id === "if" || id === "else" || id === "var") push(id, id, lineNo);
          else push("ident", id, lineNo);
          continue;
        }
        var two = textLine.slice(i, i + 2);
        if (two === "==" || two === "!=" || two === ">=" || two === "<=" || two === ":=" || two === "=>") {
          push(two, two, lineNo);
          i += 2;
          continue;
        }
        if ("+-*/%?:<>=()[],.".indexOf(ch) !== -1) {
          if (ch === "(" || ch === "[") depth++;
          if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
          push(ch, ch, lineNo);
          i++;
          continue;
        }
        i++;
      }
    }
    for (var ln = 0; ln < lines.length; ln++) {
      var raw = lines[ln];
      var trimmed = raw.replace(/\/\/.*$/, "").trim();
      if (!trimmed) continue;
      if (depth === 0) {
        var indent = 0;
        for (var c = 0; c < raw.length; c++) {
          if (raw.charAt(c) === " ") indent++;
          else if (raw.charAt(c) === "\t") indent += 4;
          else break;
        }
        if (indent > indents[indents.length - 1]) {
          indents.push(indent);
          push("indent", indent, ln + 1);
        } else {
          while (indents.length > 1 && indent < indents[indents.length - 1]) {
            indents.pop();
            push("dedent", indent, ln + 1);
          }
        }
      }
      tokenize(ln, raw, ln + 1);
      if (depth === 0) push("nl", "", ln + 1);
    }
    while (indents.length > 1) {
      indents.pop();
      push("dedent", 0, lines.length);
    }
    push("eof", "", lines.length);
    return tokens;
  }

  function compile(source) {
    var warnings = [];
    function warn(text) {
      if (warnings.indexOf(text) === -1) warnings.push(text);
    }
    var tokens;
    try { tokens = lex(source); }
    catch (err) {
      return { ok: false, error: "This script could not be read.", warnings: warnings, inputs: [], body: [], fns: {}, overlay: false, title: "" };
    }
    var p = 0;
    var nextId = 1;
    function peek() { return tokens[p]; }
    function at(kind) { return peek() && peek().type === kind; }
    function eat(kind) {
      var tok = peek();
      if (!tok || (kind && tok.type !== kind)) {
        var got = tok ? tok.type : "end";
        throw new Error("Expected " + (kind || "more") + " near " + got + (tok && tok.line ? " on line " + tok.line : ""));
      }
      p++;
      return tok;
    }
    function skipNl() {
      while (at("nl")) p++;
    }
    function node(base) {
      base.id = nextId++;
      return base;
    }
    function calleeName(expr) {
      if (!expr) return "";
      if (expr.type === "ident") return expr.name;
      if (expr.type === "member") {
        var left = calleeName(expr.object);
        return left ? left + "." + expr.name : expr.name;
      }
      return "";
    }
    function parseArgs() {
      eat("(");
      var args = [];
      skipNl();
      while (!at(")") && !at("eof")) {
        skipNl();
        if (at(")")) break;
        var name = null;
        if (at("ident") && tokens[p + 1] && tokens[p + 1].type === "=") {
          name = eat("ident").value;
          eat("=");
        }
        args.push({ name: name, value: parseExpr() });
        skipNl();
        if (at(",")) { eat(","); skipNl(); continue; }
        break;
      }
      eat(")");
      return args;
    }
    function parsePrimary() {
      if (at("number")) return node({ type: "number", value: eat("number").value });
      if (at("string")) return node({ type: "string", value: eat("string").value });
      if (at("(")) {
        eat("(");
        skipNl();
        var inner = parseExpr();
        skipNl();
        eat(")");
        return inner;
      }
      if (at("[")) {
        eat("[");
        var items = [];
        skipNl();
        while (!at("]") && !at("eof")) {
          items.push(parseExpr());
          skipNl();
          if (at(",")) { eat(","); skipNl(); continue; }
          break;
        }
        eat("]");
        return node({ type: "array", items: items });
      }
      if (at("ident")) return node({ type: "ident", name: eat("ident").value });
      var tok = peek();
      throw new Error("Unexpected " + (tok ? tok.type : "end") + (tok && tok.line ? " on line " + tok.line : ""));
    }
    function parsePostfix() {
      var expr = parsePrimary();
      while (true) {
        if (at("(")) expr = node({ type: "call", callee: expr, args: parseArgs() });
        else if (at("[")) {
          eat("[");
          var index = parseExpr();
          eat("]");
          expr = node({ type: "index", expr: expr, index: index });
        } else if (at(".")) {
          eat(".");
          expr = node({ type: "member", object: expr, name: eat("ident").value });
        } else break;
      }
      return expr;
    }
    function parseUnary() {
      if (at("+") || at("-")) {
        var op = eat().type;
        return node({ type: "unary", op: op, expr: parseUnary() });
      }
      return parsePostfix();
    }
    function parseProduct() {
      var left = parseUnary();
      while (at("*") || at("/") || at("%")) {
        var op = eat().type;
        left = node({ type: "binary", op: op, left: left, right: parseUnary() });
      }
      return left;
    }
    function parseSum() {
      var left = parseProduct();
      while (at("+") || at("-")) {
        var op = eat().type;
        left = node({ type: "binary", op: op, left: left, right: parseProduct() });
      }
      return left;
    }
    function parseCmp() {
      var left = parseSum();
      if (at("==") || at("!=") || at(">") || at("<") || at(">=") || at("<=")) {
        var op = eat().type;
        left = node({ type: "binary", op: op, left: left, right: parseSum() });
      }
      return left;
    }
    function parseNot() {
      if (at("not")) {
        eat("not");
        return node({ type: "unary", op: "not", expr: parseNot() });
      }
      return parseCmp();
    }
    function parseAnd() {
      var left = parseNot();
      while (at("and")) {
        eat("and");
        left = node({ type: "binary", op: "and", left: left, right: parseNot() });
      }
      return left;
    }
    function parseOr() {
      var left = parseAnd();
      while (at("or")) {
        eat("or");
        left = node({ type: "binary", op: "or", left: left, right: parseAnd() });
      }
      return left;
    }
    function parseTernary() {
      var cond = parseOr();
      if (!at("?")) return cond;
      eat("?");
      var yes = parseOr();
      eat(":");
      var no = parseTernary();
      return node({ type: "ternary", cond: cond, yes: yes, no: no });
    }
    function parseBlock() {
      skipNl();
      if (at("indent")) {
        eat("indent");
        var body = parseBody();
        if (at("dedent")) eat("dedent");
        skipNl();
        return body;
      }
      return [parseStmt()];
    }
    function parseIf() {
      eat("if");
      var cond = parseTernary();
      var thenBody = parseBlock();
      var elifs = [];
      var elseBody = null;
      skipNl();
      while (at("else")) {
        eat("else");
        skipNl();
        if (at("if")) {
          eat("if");
          var cond2 = parseTernary();
          elifs.push({ cond: cond2, body: parseBlock() });
          skipNl();
        } else {
          elseBody = parseBlock();
          break;
        }
      }
      return node({ type: "if", cond: cond, then: thenBody, elifs: elifs, else: elseBody });
    }
    function parseExpr() {
      if (at("if")) return parseIf();
      return parseTernary();
    }
    function looksLikeFn() {
      if (!at("ident") || !tokens[p + 1] || tokens[p + 1].type !== "(") return false;
      var depth = 0;
      for (var k = p + 1; k < tokens.length; k++) {
        var kind = tokens[k].type;
        if (kind === "(") depth++;
        else if (kind === ")") {
          depth--;
          if (depth === 0) return tokens[k + 1] && tokens[k + 1].type === "=>";
        } else if ((kind === "nl" || kind === "indent" || kind === "dedent") && depth === 0) return false;
      }
      return false;
    }
    function parseFn() {
      var name = eat("ident").value;
      eat("(");
      var params = [];
      skipNl();
      while (!at(")") && !at("eof")) {
        params.push(eat("ident").value);
        skipNl();
        if (at(",")) { eat(","); skipNl(); continue; }
        break;
      }
      eat(")");
      eat("=>");
      return { type: "fn", name: name, params: params, body: parseBlock() };
    }
    function isTypeWord(tok) {
      return !!(tok && tok.type === "ident" && TYPE_WORDS[tok.value]);
    }
    function looksLikeDecl() {
      if (at("var")) return true;
      if (!at("ident")) return false;
      var n1 = tokens[p + 1];
      if (!n1) return false;
      if (n1.type === "=" || n1.type === ":=") return true;
      if (isTypeWord(peek()) && n1.type === "ident") {
        var n2 = tokens[p + 2];
        return !!(n2 && (n2.type === "=" || n2.type === ":="));
      }
      return false;
    }
    function parseStmt() {
      skipNl();
      if (looksLikeFn()) return parseFn();
      if (looksLikeDecl()) {
        var isVar = false;
        if (at("var")) { eat("var"); isVar = true; }
        if (isTypeWord(peek())) eat("ident");
        var name = eat("ident").value;
        var op = eat().type;
        var expr = parseExpr();
        return { type: "assign", name: name, op: op, isVar: isVar, expr: expr };
      }
      if (at("[")) {
        var ahead = p;
        var names = [];
        var tuple = true;
        ahead++;
        while (tokens[ahead] && tokens[ahead].type !== "]" && tokens[ahead].type !== "eof") {
          if (tokens[ahead].type === "ident") names.push(tokens[ahead].value);
          else if (tokens[ahead].type !== ",") { tuple = false; break; }
          ahead++;
        }
        if (tuple && tokens[ahead] && tokens[ahead].type === "]" && tokens[ahead + 1] && tokens[ahead + 1].type === "=") {
          eat("[");
          var got = [];
          while (!at("]")) {
            got.push(eat("ident").value);
            if (at(",")) eat(",");
            else break;
          }
          eat("]");
          eat("=");
          return { type: "tuple", names: got, expr: parseExpr() };
        }
      }
      return { type: "expr", expr: parseExpr() };
    }
    function parseBody() {
      var body = [];
      skipNl();
      while (peek() && !at("dedent") && !at("eof") && !at("else")) {
        body.push(parseStmt());
        skipNl();
      }
      return body;
    }
    var body = [];
    var error = "";
    try { body = parseBody(); }
    catch (err) {
      error = err && err.message ? err.message : "This script could not be read.";
    }
    var inputs = [];
    var fns = {};
    var overlay = false;
    var title = "";
    function constEval(expr) {
      if (!expr) return null;
      if (expr.type === "number" || expr.type === "string") return expr.value;
      if (expr.type === "ident") {
        if (expr.name === "true") return true;
        if (expr.name === "false") return false;
        if (expr.name === "na") return null;
        return null;
      }
      if (expr.type === "unary") {
        var v = constEval(expr.expr);
        if (expr.op === "-") return isNA(v) ? null : -Number(v);
        if (expr.op === "not") return !truthy(v);
        return v;
      }
      if (expr.type === "member" && expr.object && expr.object.type === "ident" && expr.object.name === "color") {
        return colorValue(COLORS[expr.name] || "#0f5c56", 0);
      }
      if (expr.type === "array") {
        return expr.items.map(constEval);
      }
      if (expr.type === "call" && calleeName(expr.callee) === "color.new") {
        var base = constEval(expr.args[0] ? expr.args[0].value : null);
        var transp = constEval(expr.args[1] ? expr.args[1].value : null);
        var hex = base && base.hex ? base.hex : "#0f5c56";
        return colorValue(hex, Number(transp) || 0);
      }
      return null;
    }
    function argMap(args, order) {
      var map = {};
      var pi = 0;
      (args || []).forEach(function (arg) {
        if (arg.name) map[arg.name] = arg.value;
        else if (order[pi]) map[order[pi++]] = arg.value;
      });
      return map;
    }
    function walk(expr, fn) {
      if (!expr || typeof expr !== "object") return;
      if (expr.type) fn(expr);
      if (Array.isArray(expr)) {
        expr.forEach(function (item) { walk(item, fn); });
        return;
      }
      Object.keys(expr).forEach(function (key) {
        if (key === "type" || key === "id") return;
        var child = expr[key];
        if (Array.isArray(child)) child.forEach(function (item) { walk(item, fn); });
        else if (child && typeof child === "object" && child.type) walk(child, fn);
      });
    }
    function scrape(stmts) {
      (stmts || []).forEach(function (st) {
        if (!st) return;
        if (st.type === "fn") {
          fns[st.name] = st;
          scrape(st.body);
          return;
        }
        if (st.type === "assign" && st.expr && st.expr.type === "call" && calleeName(st.expr.callee).indexOf("input.") === 0) {
          var kind = calleeName(st.expr.callee).slice(6);
          var order = kind === "source" ? ["defval", "title"] : ["defval", "title"];
          var map = argMap(st.expr.args, order);
          var def = map.defval && map.defval.type === "ident" && kind === "source"
            ? map.defval.name
            : constEval(map.defval);
          var titleText = map.title ? constEval(map.title) : st.name;
          var options = map.options ? constEval(map.options) : null;
          inputs.push({
            id: st.name,
            nodeId: st.expr.id,
            kind: kind,
            title: titleText || st.name,
            def: def,
            min: map.minval ? constEval(map.minval) : null,
            max: map.maxval ? constEval(map.maxval) : null,
            step: map.step ? constEval(map.step) : null,
            options: Array.isArray(options) ? options : null
          });
        }
        if (st.type === "expr" && st.expr && st.expr.type === "call" && calleeName(st.expr.callee) === "indicator") {
          var imap = argMap(st.expr.args, ["title", "shorttitle", "overlay"]);
          if (imap.title) title = String(constEval(imap.title) || title || "");
          if (imap.overlay) overlay = !!truthy(constEval(imap.overlay));
        }
        if (st.type === "if") {
          scrape(st.then);
          (st.elifs || []).forEach(function (part) { scrape(part.body); });
          scrape(st.else);
        }
        walk(st.expr || st, function (expr) {
          if (expr.type !== "call") return;
          var name = calleeName(expr.callee);
          if (name === "alertcondition") return;
          if (isUnsupportedName(name)) warn(unsupportedText(name));
          else if (name.indexOf("ta.") === 0 && !TA[name.slice(3)]) warn(name + " is not available in this replay.");
          else if (name.indexOf("math.") === 0 && !MATH[name.slice(5)]) warn(name + " is not available in this replay.");
        });
      });
    }
    if (!error) scrape(body);
    return {
      ok: !error,
      error: error,
      warnings: warnings,
      inputs: inputs,
      body: body,
      fns: fns,
      overlay: overlay,
      title: title
    };
  }

  function inspect(source) {
    var compiled = compile(source);
    return {
      ok: compiled.ok,
      error: compiled.error || "",
      warnings: compiled.warnings.slice(),
      inputs: compiled.inputs.map(function (input) {
        return {
          id: input.id,
          kind: input.kind,
          title: input.title,
          def: input.def,
          min: input.min,
          max: input.max,
          step: input.step,
          options: input.options,
          value: input.def
        };
      }),
      overlay: !!compiled.overlay,
      title: compiled.title || ""
    };
  }

  function emptyRma() {
    return { sum: 0, count: 0, prev: null };
  }

  function rmaPush(state, value, length) {
    var p = length | 0;
    if (!(p >= 1) || isNA(value)) return null;
    if (state.prev == null) {
      state.sum += value;
      state.count++;
      if (state.count < p) return null;
      state.prev = state.sum / p;
      return state.prev;
    }
    state.prev = (state.prev * (p - 1) + value) / p;
    return state.prev;
  }

  function emaPush(state, value, length) {
    var p = length | 0;
    if (!(p >= 1) || isNA(value)) return null;
    if (state.prev == null) {
      state.sum += value;
      state.count++;
      if (state.count < p) return null;
      state.prev = state.sum / p;
      return state.prev;
    }
    var k = 2 / (p + 1);
    state.prev = value * k + state.prev * (1 - k);
    return state.prev;
  }

  function dayKey(ms) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(new Date(ms));
    } catch (err) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }

  function run(source, bars, options) {
    var compiled = compile(source);
    if (!compiled.ok) {
      return {
        ok: false,
        error: compiled.error,
        warnings: compiled.warnings,
        inputs: [],
        overlay: false,
        title: "",
        plots: [],
        shapes: [],
        backgrounds: [],
        barColors: [],
        hlines: []
      };
    }
    var overrides = options && options.inputs ? options.inputs : {};
    var inputValues = {};
    compiled.inputs.forEach(function (input) {
      var raw = Object.prototype.hasOwnProperty.call(overrides, input.id) ? overrides[input.id] : input.def;
      if (input.kind === "int") {
        var iv = num(raw);
        inputValues[input.nodeId] = iv == null ? 0 : Math.round(iv);
      } else if (input.kind === "float") {
        var fv = num(raw);
        inputValues[input.nodeId] = fv == null ? 0 : fv;
      } else if (input.kind === "bool") {
        inputValues[input.nodeId] = raw === true || raw === "true" || raw === 1 || raw === "1";
      } else if (input.kind === "source") {
        var src = String(raw || input.def || "close");
        inputValues[input.nodeId] = src;
      } else if (input.kind === "color") {
        if (raw && raw.kind === "color") inputValues[input.nodeId] = raw;
        else if (typeof raw === "string" && raw) inputValues[input.nodeId] = colorValue(raw, 0);
        else inputValues[input.nodeId] = input.def && input.def.kind === "color" ? input.def : colorValue("#0f5c56", 0);
      } else {
        inputValues[input.nodeId] = raw == null ? "" : String(raw);
      }
    });
    var publicInputs = compiled.inputs.map(function (input) {
      var value = input.kind === "source" || input.kind === "string" || input.kind === "bool" || input.kind === "color"
        ? inputValues[input.nodeId]
        : inputValues[input.nodeId];
      return {
        id: input.id,
        kind: input.kind,
        title: input.title,
        def: input.def,
        min: input.min,
        max: input.max,
        step: input.step,
        options: input.options,
        value: value
      };
    });
    var list = bars || [];
    var bar = 0;
    var meta = { overlay: !!compiled.overlay, title: compiled.title || "" };
    var persistent = {};
    var scopes = [{ hist: {}, locals: {} }];
    var exprHist = {};
    var taState = {};
    var argHist = {};
    var plots = {};
    var plotOrder = [];
    var shapes = {};
    var shapeOrder = [];
    var bgs = {};
    var bgOrder = [];
    var barsColors = {};
    var barOrder = [];
    var hlines = {};
    var hlineOrder = [];
    var depth = 0;
    var failed = "";

    function rootScope() { return scopes[0]; }
    function lookup(name) {
      for (var s = scopes.length - 1; s >= 0; s--) {
        if (Object.prototype.hasOwnProperty.call(scopes[s].locals, name)) return scopes[s].locals[name];
      }
      if (Object.prototype.hasOwnProperty.call(persistent, name)) return persistent[name];
      return null;
    }
    function lookupHist(name, index) {
      if (index < 0) return null;
      for (var s = scopes.length - 1; s >= 0; s--) {
        var hist = scopes[s].hist[name];
        if (hist) {
          var value = hist[index];
          return value === undefined ? null : value;
        }
      }
      return null;
    }
    function writeSeries(name, value, toPersistent) {
      var scope = rootScope();
      if (!toPersistent) {
        for (var s = scopes.length - 1; s >= 0; s--) {
          if (Object.prototype.hasOwnProperty.call(scopes[s].locals, name) || scopes[s].hist[name]) {
            scope = scopes[s];
            break;
          }
        }
      }
      if (!scope.hist[name]) scope.hist[name] = [];
      scope.hist[name][bar] = value;
      scope.locals[name] = value;
    }
    function sourceValue(name) {
      var b = list[bar];
      if (!b) return null;
      if (name === "open") return b.o;
      if (name === "high") return b.h;
      if (name === "low") return b.l;
      if (name === "close") return b.c;
      if (name === "volume") return b.v;
      if (name === "hl2") return (b.h + b.l) / 2;
      if (name === "hlc3") return (b.h + b.l + b.c) / 3;
      if (name === "ohlc4") return (b.o + b.h + b.l + b.c) / 4;
      if (name === "bar_index") return bar;
      if (name === "time") return b.t;
      return null;
    }
    function builtinName(name) {
      return name === "open" || name === "high" || name === "low" || name === "close" || name === "volume" ||
        name === "hl2" || name === "hlc3" || name === "ohlc4" || name === "bar_index" || name === "time" ||
        name === "na" || name === "true" || name === "false";
    }

    function evalExpr(expr) {
      if (!expr) return null;
      if (expr._bar === bar && expr._hit) return expr._value;
      var value = evalRaw(expr);
      expr._bar = bar;
      expr._hit = true;
      expr._value = value;
      if (!exprHist[expr.id]) exprHist[expr.id] = [];
      exprHist[expr.id][bar] = value;
      return value;
    }
    function evalRaw(expr) {
      if (expr.type === "number" || expr.type === "string") return expr.value;
      if (expr.type === "ident") {
        if (expr.name === "true") return true;
        if (expr.name === "false") return false;
        if (expr.name === "na") return null;
        if (builtinName(expr.name)) return sourceValue(expr.name);
        return lookup(expr.name);
      }
      if (expr.type === "unary") {
        var inner = evalExpr(expr.expr);
        if (expr.op === "not") return !truthy(inner);
        if (expr.op === "-") {
          var n = num(inner);
          return n == null ? null : -n;
        }
        return num(inner);
      }
      if (expr.type === "binary") return evalBinary(expr);
      if (expr.type === "ternary") return truthy(evalExpr(expr.cond)) ? evalExpr(expr.yes) : evalExpr(expr.no);
      if (expr.type === "if") return execIf(expr);
      if (expr.type === "array") return expr.items.map(evalExpr);
      if (expr.type === "index") return evalIndex(expr);
      if (expr.type === "member") return evalMember(expr);
      if (expr.type === "call") return evalCall(expr);
      return null;
    }
    function evalBinary(expr) {
      if (expr.op === "and") {
        var leftAnd = evalExpr(expr.left);
        if (!truthy(leftAnd)) return false;
        return truthy(evalExpr(expr.right));
      }
      if (expr.op === "or") {
        var leftOr = evalExpr(expr.left);
        if (truthy(leftOr)) return true;
        return truthy(evalExpr(expr.right));
      }
      var a = evalExpr(expr.left);
      var b = evalExpr(expr.right);
      if (expr.op === "+") {
        if (typeof a === "string" || typeof b === "string") return String(a == null ? "" : a) + String(b == null ? "" : b);
        var sa = num(a);
        var sb = num(b);
        return sa == null || sb == null ? null : sa + sb;
      }
      var na = num(a);
      var nb = num(b);
      if (expr.op === "-" || expr.op === "*" || expr.op === "/" || expr.op === "%") {
        if (na == null || nb == null) return null;
        if (expr.op === "-") return na - nb;
        if (expr.op === "*") return na * nb;
        if (expr.op === "/") return nb === 0 ? null : na / nb;
        return nb === 0 ? null : na % nb;
      }
      if (isNA(a) || isNA(b)) return false;
      if (expr.op === "==") return a === b;
      if (expr.op === "!=") return a !== b;
      if (na == null || nb == null) return false;
      if (expr.op === ">") return na > nb;
      if (expr.op === "<") return na < nb;
      if (expr.op === ">=") return na >= nb;
      if (expr.op === "<=") return na <= nb;
      return false;
    }
    function evalIndex(expr) {
      var backRaw = evalExpr(expr.index);
      var back = num(backRaw);
      var shift = back == null ? 0 : Math.floor(back);
      if (expr.expr.type === "ident") return lookupHist(expr.expr.name, bar - shift);
      evalExpr(expr.expr);
      var hist = exprHist[expr.expr.id];
      if (!hist) return null;
      var value = hist[bar - shift];
      return value === undefined ? null : value;
    }
    function evalMember(expr) {
      if (expr.object && expr.object.type === "ident") {
        var host = expr.object.name;
        if (host === "color") return colorValue(COLORS[expr.name] || "#0f5c56", 0);
        if (host === "shape" || host === "location" || host === "size") return host + "." + expr.name;
      }
      return null;
    }
    function namedArgs(args, order) {
      var map = {};
      var pi = 0;
      (args || []).forEach(function (arg) {
        if (arg.name) map[arg.name] = arg.value;
        else if (order[pi]) map[order[pi++]] = arg.value;
      });
      return map;
    }
    function calleeOf(expr) {
      if (!expr) return "";
      if (expr.type === "ident") return expr.name;
      if (expr.type === "member") {
        var left = calleeOf(expr.object);
        return left ? left + "." + expr.name : expr.name;
      }
      return "";
    }
    function pad(slot, key) {
      var arr = slot[key];
      while (arr.length < bar) arr.push(null);
    }
    function evalCall(expr) {
      var name = calleeOf(expr.callee);
      var args = expr.args || [];
      if (isUnsupportedName(name)) return null;
      if (name === "na") return args[0] ? isNA(evalExpr(args[0].value)) : true;
      if (name === "nz") {
        var base = args[0] ? evalExpr(args[0].value) : null;
        var repl = args[1] ? evalExpr(args[1].value) : 0;
        return isNA(base) ? repl : base;
      }
      if (name === "color.new") {
        var col = args[0] ? evalExpr(args[0].value) : null;
        var transp = args[1] ? num(evalExpr(args[1].value)) : 0;
        var hex = col && col.hex ? col.hex : (typeof col === "string" ? col : "#0f5c56");
        var t = transp == null ? 0 : Math.max(0, Math.min(100, transp));
        return colorValue(hex, t);
      }
      if (name === "indicator") {
        var imap = namedArgs(args, ["title", "shorttitle", "overlay"]);
        if (imap.title) {
          var label = evalExpr(imap.title);
          if (label) meta.title = String(label);
        }
        if (imap.overlay) meta.overlay = !!truthy(evalExpr(imap.overlay));
        return null;
      }
      if (name.indexOf("input.") === 0) {
        if (name === "input.source") {
          var which = inputValues[expr.id] || "close";
          return sourceValue(which);
        }
        return Object.prototype.hasOwnProperty.call(inputValues, expr.id) ? inputValues[expr.id] : null;
      }
      if (name === "alertcondition") return null;
      if (name === "plot") return doPlot(expr, args);
      if (name === "plotshape") return doShape(expr, args);
      if (name === "bgcolor") return doBg(expr, args);
      if (name === "barcolor") return doBarColor(expr, args);
      if (name === "hline") return doHline(expr, args);
      if (name.indexOf("ta.") === 0) return evalTa(name.slice(3), expr, args);
      if (name.indexOf("math.") === 0) return evalMath(name.slice(5), args);
      if (compiled.fns[name]) return callUser(compiled.fns[name], args, expr.id);
      return null;
    }
    function doPlot(expr, args) {
      var map = namedArgs(args, ["series", "title", "color", "linewidth"]);
      var value = map.series ? num(evalExpr(map.series)) : null;
      var title = map.title ? evalExpr(map.title) : "Plot";
      var color = map.color ? evalExpr(map.color) : colorValue("#0f5c56", 0);
      var width = map.linewidth ? num(evalExpr(map.linewidth)) : 2;
      var slot = plots[expr.id];
      if (!slot) {
        slot = plots[expr.id] = { title: String(title || "Plot"), color: cssOf(color) || "#0f5c56", width: width || 2, values: [], overlay: meta.overlay };
        plotOrder.push(expr.id);
      }
      slot.overlay = meta.overlay;
      if (cssOf(color)) slot.color = cssOf(color);
      pad(slot, "values");
      slot.values[bar] = value;
      return value;
    }
    function doShape(expr, args) {
      var map = namedArgs(args, ["series", "title", "style", "location", "color"]);
      var raw = map.series ? evalExpr(map.series) : null;
      var title = map.title ? evalExpr(map.title) : "Shape";
      var style = map.style ? evalExpr(map.style) : "shape.circle";
      var location = map.location ? evalExpr(map.location) : "location.abovebar";
      var color = map.color ? evalExpr(map.color) : colorValue("#0f5c56", 0);
      var slot = shapes[expr.id];
      if (!slot) {
        slot = shapes[expr.id] = {
          title: String(title || "Shape"),
          style: String(style || "shape.circle"),
          location: String(location || "location.abovebar"),
          color: cssOf(color) || "#0f5c56",
          values: [],
          prices: []
        };
        shapeOrder.push(expr.id);
      }
      if (typeof style === "string") slot.style = style;
      if (typeof location === "string") slot.location = location;
      if (cssOf(color)) slot.color = cssOf(color);
      pad(slot, "values");
      pad(slot, "prices");
      var mark = truthy(raw);
      slot.values[bar] = mark;
      slot.prices[bar] = typeof raw === "number" && isFinite(raw) ? raw : null;
      return mark;
    }
    function doBg(expr, args) {
      var color = args[0] ? evalExpr(args[0].value) : null;
      var slot = bgs[expr.id];
      if (!slot) {
        slot = bgs[expr.id] = { values: [] };
        bgOrder.push(expr.id);
      }
      pad(slot, "values");
      slot.values[bar] = cssOf(color);
      return color;
    }
    function doBarColor(expr, args) {
      var color = args[0] ? evalExpr(args[0].value) : null;
      var slot = barsColors[expr.id];
      if (!slot) {
        slot = barsColors[expr.id] = { values: [] };
        barOrder.push(expr.id);
      }
      pad(slot, "values");
      slot.values[bar] = cssOf(color);
      return color;
    }
    function doHline(expr, args) {
      var map = namedArgs(args, ["price", "title", "color"]);
      var price = map.price ? num(evalExpr(map.price)) : null;
      var title = map.title ? evalExpr(map.title) : "";
      var color = map.color ? evalExpr(map.color) : colorValue("#5c6773", 0);
      var slot = hlines[expr.id];
      if (!slot) {
        slot = hlines[expr.id] = { price: price, title: String(title || ""), color: cssOf(color) || "#5c6773", overlay: meta.overlay };
        hlineOrder.push(expr.id);
      }
      if (price != null) slot.price = price;
      slot.overlay = meta.overlay;
      if (cssOf(color)) slot.color = cssOf(color);
      return price;
    }
    function seriesAt(arg, shift) {
      if (!arg) return null;
      evalExpr(arg);
      var hist = exprHist[arg.id];
      if (!hist) return null;
      var value = hist[bar - shift];
      return value === undefined ? null : value;
    }
    function lengthOf(arg, fallback) {
      var n = arg ? num(evalExpr(arg)) : fallback;
      if (n == null) n = fallback;
      n = Math.floor(n);
      if (!(n >= 1)) n = fallback;
      if (n > 5000) n = 5000;
      return n;
    }
    function taBag(id) {
      if (!taState[id]) taState[id] = {};
      return taState[id];
    }
    function evalTa(method, expr, args) {
      if (!TA[method]) return null;
      var a0 = args[0] ? args[0].value : null;
      var a1 = args[1] ? args[1].value : null;
      var a2 = args[2] ? args[2].value : null;
      var a3 = args[3] ? args[3].value : null;
      if (method === "crossover" || method === "crossunder") {
        var leftNow = seriesAt(a0, 0);
        var leftPrev = seriesAt(a0, 1);
        var rightNow = seriesAt(a1, 0);
        var rightPrev = seriesAt(a1, 1);
        var ln = num(leftNow);
        var lp = num(leftPrev);
        var rn = num(rightNow);
        var rp = num(rightPrev);
        if (ln == null || lp == null || rn == null || rp == null) return false;
        return method === "crossover" ? (lp <= rp && ln > rn) : (lp >= rp && ln < rn);
      }
      if (method === "change") {
        var lenChange = a1 ? lengthOf(a1, 1) : 1;
        var now = num(seriesAt(a0, 0));
        var prev = num(seriesAt(a0, lenChange));
        if (now == null || prev == null) return null;
        return now - prev;
      }
      if (method === "highest" || method === "lowest" || method === "rising" || method === "falling") {
        var lenWin = lengthOf(a1, 1);
        if (method === "rising" || method === "falling") {
          for (var step = 1; step <= lenWin; step++) {
            var newer = num(seriesAt(a0, step - 1));
            var older = num(seriesAt(a0, step));
            if (newer == null || older == null) return false;
            if (method === "rising" && !(newer > older)) return false;
            if (method === "falling" && !(newer < older)) return false;
          }
          return true;
        }
        var best = null;
        for (var w = 0; w < lenWin; w++) {
          var sample = num(seriesAt(a0, w));
          if (sample == null) return null;
          if (best == null || (method === "highest" ? sample > best : sample < best)) best = sample;
        }
        return best;
      }
      if (method === "sma" || method === "wma") {
        var src = num(evalExpr(a0));
        var len = lengthOf(a1, 20);
        var bag = taBag(expr.id);
        if (!bag.buf) bag.buf = [];
        bag.buf.push(src);
        if (bag.buf.length > len) bag.buf.shift();
        if (bag.buf.length < len) return null;
        for (var bi = 0; bi < bag.buf.length; bi++) if (bag.buf[bi] == null) return null;
        if (method === "sma") {
          var sum = 0;
          for (var si = 0; si < bag.buf.length; si++) sum += bag.buf[si];
          return sum / len;
        }
        var wsum = 0;
        var wdiv = 0;
        for (var wi = 0; wi < bag.buf.length; wi++) {
          var weight = wi + 1;
          wsum += bag.buf[wi] * weight;
          wdiv += weight;
        }
        return wdiv ? wsum / wdiv : null;
      }
      if (method === "ema" || method === "rma") {
        var srcMa = num(evalExpr(a0));
        var lenMa = lengthOf(a1, method === "rma" ? 14 : 9);
        var state = taBag(expr.id);
        if (!state.r) state.r = emptyRma();
        return method === "ema" ? emaPush(state.r, srcMa, lenMa) : rmaPush(state.r, srcMa, lenMa);
      }
      if (method === "rsi") {
        var srcR = num(evalExpr(a0));
        var lenR = lengthOf(a1, 14);
        var stR = taBag(expr.id);
        if (!stR.g) stR.g = emptyRma();
        if (!stR.l) stR.l = emptyRma();
        var change = stR.prev == null || srcR == null ? null : srcR - stR.prev;
        if (srcR != null) stR.prev = srcR;
        var gain = change == null ? null : (change > 0 ? change : 0);
        var loss = change == null ? null : (change < 0 ? -change : 0);
        var ag = rmaPush(stR.g, gain, lenR);
        var al = rmaPush(stR.l, loss, lenR);
        if (ag == null || al == null) return null;
        if (al === 0) return 100;
        return 100 - 100 / (1 + ag / al);
      }
      if (method === "macd") {
        var srcM = num(evalExpr(a0));
        var fast = lengthOf(a1, 12);
        var slow = lengthOf(a2, 26);
        var sigLen = lengthOf(a3, 9);
        var stM = taBag(expr.id);
        if (!stM.fast) stM.fast = emptyRma();
        if (!stM.slow) stM.slow = emptyRma();
        if (!stM.sig) stM.sig = emptyRma();
        var fastV = emaPush(stM.fast, srcM, fast);
        var slowV = emaPush(stM.slow, srcM, slow);
        var line = fastV == null || slowV == null ? null : fastV - slowV;
        var sig = emaPush(stM.sig, line, sigLen);
        var hist = line == null || sig == null ? null : line - sig;
        return [line, sig, hist];
      }
      if (method === "bb") {
        var srcB = num(evalExpr(a0));
        var lenB = lengthOf(a1, 20);
        var multB = a2 ? num(evalExpr(a2)) : 2;
        if (multB == null) multB = 2;
        var stB = taBag(expr.id);
        if (!stB.buf) stB.buf = [];
        stB.buf.push(srcB);
        if (stB.buf.length > lenB) stB.buf.shift();
        if (stB.buf.length < lenB || srcB == null) return [null, null, null];
        var mid = 0;
        for (var m = 0; m < stB.buf.length; m++) {
          if (stB.buf[m] == null) return [null, null, null];
          mid += stB.buf[m];
        }
        mid /= lenB;
        var dev = 0;
        for (var d = 0; d < stB.buf.length; d++) {
          var diff = stB.buf[d] - mid;
          dev += diff * diff;
        }
        dev = Math.sqrt(dev / lenB) * multB;
        return [mid, mid + dev, mid - dev];
      }
      if (method === "atr" || method === "dmi" || method === "kc" || method === "vwap") return evalBarTa(method, expr, args);
      return null;
    }
    function evalBarTa(method, expr, args) {
      var b = list[bar];
      if (!b) return null;
      if (method === "atr") {
        var lenA = lengthOf(args[0] ? args[0].value : null, 14);
        var stA = taBag(expr.id);
        if (!stA.r) stA.r = emptyRma();
        var trA = stA.prev == null ? (b.h - b.l) : Math.max(b.h - b.l, Math.abs(b.h - stA.prev), Math.abs(b.l - stA.prev));
        stA.prev = b.c;
        return rmaPush(stA.r, trA, lenA);
      }
      if (method === "vwap") {
        var srcV = args[0] ? num(evalExpr(args[0].value)) : (b.h + b.l + b.c) / 3;
        var stV = taBag(expr.id);
        var key = dayKey(b.t);
        if (stV.key !== key) {
          stV.key = key;
          stV.pv = 0;
          stV.vol = 0;
          stV.value = null;
        }
        var vol = num(b.v);
        if (srcV != null && vol != null && vol > 0) {
          stV.pv += srcV * vol;
          stV.vol += vol;
          stV.value = stV.vol ? stV.pv / stV.vol : null;
        }
        return stV.value == null ? null : stV.value;
      }
      if (method === "dmi") {
        var lenD = lengthOf(args[0] ? args[0].value : null, 14);
        var smooth = lengthOf(args[1] ? args[1].value : null, lenD);
        var stD = taBag(expr.id);
        if (!stD.rp) stD.rp = emptyRma();
        if (!stD.rm) stD.rm = emptyRma();
        if (!stD.rt) stD.rt = emptyRma();
        if (!stD.rd) stD.rd = emptyRma();
        var plusDM = null;
        var minusDM = null;
        var trD;
        if (!stD.prev) trD = b.h - b.l;
        else {
          var up = b.h - stD.prev.h;
          var down = stD.prev.l - b.l;
          plusDM = up > down && up > 0 ? up : 0;
          minusDM = down > up && down > 0 ? down : 0;
          trD = Math.max(b.h - b.l, Math.abs(b.h - stD.prev.c), Math.abs(b.l - stD.prev.c));
        }
        stD.prev = { h: b.h, l: b.l, c: b.c };
        var smP = rmaPush(stD.rp, plusDM, lenD);
        var smM = rmaPush(stD.rm, minusDM, lenD);
        var smT = rmaPush(stD.rt, trD, lenD);
        var rawP = smP != null && smM != null && smT ? 100 * smP / smT : null;
        var rawM = smP != null && smM != null && smT ? 100 * smM / smT : null;
        if (rawP == null) rawP = stD.lastP;
        else stD.lastP = rawP;
        if (rawM == null) rawM = stD.lastM;
        else stD.lastM = rawM;
        var dx = null;
        if (rawP != null && rawM != null) {
          var sum = rawP + rawM;
          dx = Math.abs(rawP - rawM) / (sum === 0 ? 1 : sum);
        }
        var adx = rmaPush(stD.rd, dx, smooth);
        return [rawP, rawM, adx == null ? null : 100 * adx];
      }
      if (method === "kc") {
        var srcK = num(evalExpr(args[0] ? args[0].value : null));
        var lenK = lengthOf(args[1] ? args[1].value : null, 20);
        var multK = args[2] ? num(evalExpr(args[2].value)) : 2;
        if (multK == null) multK = 2;
        var useTr = args[3] ? truthy(evalExpr(args[3].value)) : true;
        var stK = taBag(expr.id);
        if (!stK.mid) stK.mid = emptyRma();
        if (!stK.range) stK.range = emptyRma();
        var midK = emaPush(stK.mid, srcK, lenK);
        var rangeRaw;
        if (!stK.prev) rangeRaw = b.h - b.l;
        else if (useTr) rangeRaw = Math.max(b.h - b.l, Math.abs(b.h - stK.prev), Math.abs(b.l - stK.prev));
        else rangeRaw = b.h - b.l;
        stK.prev = b.c;
        var range = useTr ? rmaPush(stK.range, rangeRaw, lenK) : emaPush(stK.range, rangeRaw, lenK);
        if (midK == null || range == null) return [null, null, null];
        return [midK, midK + multK * range, midK - multK * range];
      }
      return null;
    }
    function evalMath(method, args) {
      if (!MATH[method]) return null;
      var vals = args.map(function (arg) { return evalExpr(arg.value); });
      if (method === "abs") {
        var n = num(vals[0]);
        return n == null ? null : Math.abs(n);
      }
      if (method === "max" || method === "min") {
        var best = null;
        for (var i = 0; i < vals.length; i++) {
          var n2 = num(vals[i]);
          if (n2 == null) return null;
          if (best == null || (method === "max" ? n2 > best : n2 < best)) best = n2;
        }
        return best;
      }
      var n0 = num(vals[0]);
      if (method === "round") return n0 == null ? null : Math.round(n0);
      if (method === "floor") return n0 == null ? null : Math.floor(n0);
      if (method === "ceil") return n0 == null ? null : Math.ceil(n0);
      if (method === "sqrt") return n0 == null || n0 < 0 ? null : Math.sqrt(n0);
      if (method === "log") return n0 == null || n0 <= 0 ? null : Math.log(n0);
      if (method === "pow") {
        var n1 = num(vals[1]);
        if (n0 == null || n1 == null) return null;
        var pow = Math.pow(n0, n1);
        return isFinite(pow) ? pow : null;
      }
      return null;
    }
    function callUser(fn, args, site) {
      if (depth > 8) return null;
      depth++;
      var frame = { hist: {}, locals: {} };
      for (var i = 0; i < fn.params.length; i++) {
        var param = fn.params[i];
        var value = args[i] ? evalExpr(args[i].value) : null;
        var key = site + ":" + param;
        if (!argHist[key]) argHist[key] = [];
        argHist[key][bar] = value;
        frame.hist[param] = argHist[key];
        frame.locals[param] = value;
      }
      scopes.push(frame);
      var result = execList(fn.body);
      scopes.pop();
      depth--;
      return result;
    }
    function assign(name, value, isVar, reassign) {
      if (isVar) {
        if (!Object.prototype.hasOwnProperty.call(persistent, name)) persistent[name] = value;
        value = persistent[name];
      } else if (reassign && Object.prototype.hasOwnProperty.call(persistent, name)) {
        persistent[name] = value;
      }
      writeSeries(name, value, isVar || Object.prototype.hasOwnProperty.call(persistent, name));
      return value;
    }
    function execAssign(st) {
      if (st.isVar && Object.prototype.hasOwnProperty.call(persistent, st.name)) {
        return assign(st.name, persistent[st.name], true, false);
      }
      var value = evalExpr(st.expr);
      return assign(st.name, value, st.isVar, st.op === ":=");
    }
    function execIf(st) {
      if (truthy(evalExpr(st.cond))) return execList(st.then);
      var elifs = st.elifs || [];
      for (var i = 0; i < elifs.length; i++) {
        if (truthy(evalExpr(elifs[i].cond))) return execList(elifs[i].body);
      }
      if (st.else) return execList(st.else);
      return null;
    }
    function execStmt(st) {
      if (!st || st.type === "fn") return null;
      if (st.type === "assign") return execAssign(st);
      if (st.type === "tuple") {
        var value = evalExpr(st.expr);
        var arr = Array.isArray(value) ? value : [value];
        st.names.forEach(function (name, index) {
          if (name === "_") return;
          assign(name, index < arr.length ? arr[index] : null, false, false);
        });
        return value;
      }
      if (st.type === "expr") return evalExpr(st.expr);
      if (st.type === "if") return execIf(st);
      return null;
    }
    function execList(stmts) {
      var last = null;
      (stmts || []).forEach(function (st) { last = execStmt(st); });
      return last;
    }
    function seedBar() {
      var b = list[bar];
      ["open", "high", "low", "close", "volume", "hl2", "hlc3", "ohlc4", "bar_index", "time"].forEach(function (name) {
        writeSeries(name, sourceValue(name), true);
      });
      if (!b) return;
    }
    var startBar = 0;
    if (options && options.lookback > 0 && list.length > options.lookback) startBar = list.length - (options.lookback | 0);
    try {
      for (bar = startBar; bar < list.length; bar++) {
        seedBar();
        execList(compiled.body);
      }
    } catch (err) {
      failed = "This script stopped on bar " + (bar + 1) + ".";
    }
    function column(order, bag, key) {
      var cols = order.map(function (id) { return bag[id][key] || []; });
      var out = new Array(list.length);
      for (var i = 0; i < list.length; i++) {
        var chosen = null;
        for (var c = 0; c < cols.length; c++) {
          if (cols[c][i] != null && cols[c][i] !== false) chosen = cols[c][i];
        }
        out[i] = chosen;
      }
      return out;
    }
    return {
      ok: !failed,
      error: failed,
      warnings: compiled.warnings.slice(),
      inputs: publicInputs,
      overlay: !!meta.overlay,
      title: meta.title || compiled.title || "",
      plots: plotOrder.map(function (id) { return plots[id]; }),
      shapes: shapeOrder.map(function (id) { return shapes[id]; }),
      backgrounds: column(bgOrder, bgs, "values"),
      barColors: column(barOrder, barsColors, "values"),
      hlines: hlineOrder.map(function (id) { return hlines[id]; }).filter(function (line) { return line.price != null; })
    };
  }

  return {
    compile: compile,
    inspect: inspect,
    run: run,
    preset: function () { return { name: PRESET_NAME, source: PRESET }; }
  };
});
