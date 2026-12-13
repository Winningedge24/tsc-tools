/* Trading Academy picture books. Pictures and short lines only.
   Trading Words stays on #/read/<id>/<page> and #/glossary.
   Indicators stay on #/tools. ICT Concepts stays on #/ict.
   Price Action stays on #/grimes.
   A #/read/<id> link still opens the chapter wherever it lives.
   My Progress stays on #/progress.
   Progress for every course stays in localStorage on this device. */
(function () {
  "use strict";

  var STORAGE_KEY = "tsc-trading-academy-v1";
  var BOOK_URL = "book.json";
  var TOOLS_URL = "indicators.json";
  var ICT_URL = "ict.json";
  var GRIMES_URL = "grimes.json";

  var state = { books: {}, progress: loadProgress() };
  var glossaryUi = { q: "", category: "all" };
  var COURSE_ORDER = ["words", "tools", "ict", "grimes"];
  var COURSE_INFO = {
    words: { level: "Beginner", scene: "market", hash: "#/words" },
    tools: { level: "Level 2", scene: "clue-card", hash: "#/tools" },
    ict: { level: "Level 3", scene: "ict-name", hash: "#/ict" },
    grimes: { level: "Beginner", scene: "gm-pivot", hash: "#/grimes" }
  };

  function loadProgress() {
    try {
      var data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        completed: Array.isArray(data.completed) ? data.completed : [],
        quiz: data.quiz && typeof data.quiz === "object" ? data.quiz : {},
      };
    } catch (err) {
      return { completed: [], quiz: {} };
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
    } catch (err) { /* storage can be blocked */ }
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseRoute() {
    var parts = (location.hash || "#/").replace(/^#/, "").split("/").filter(Boolean);
    if (!parts.length) return { name: "shelf" };
    if (parts[0] === "glossary") return { name: "glossary", course: "words" };
    if (parts[0] === "read" && parts[1]) {
      return { name: "read", course: "words", id: decodeURIComponent(parts[1]), page: Number(parts[2] || 0) };
    }
    if (parts[0] === "words") {
      if (parts[1] === "glossary") return { name: "glossary", course: "words" };
      return { name: "home", course: "words" };
    }
    if (parts[0] === "tools") {
      if (parts[1] === "glossary") return { name: "glossary", course: "tools" };
      if (parts[1] === "read" && parts[2]) {
        return { name: "read", course: "tools", id: decodeURIComponent(parts[2]), page: Number(parts[3] || 0) };
      }
      return { name: "home", course: "tools" };
    }
    if (parts[0] === "ict") {
      if (parts[1] === "glossary") return { name: "glossary", course: "ict" };
      if (parts[1] === "read" && parts[2]) {
        return { name: "read", course: "ict", id: decodeURIComponent(parts[2]), page: Number(parts[3] || 0) };
      }
      return { name: "home", course: "ict" };
    }
    if (parts[0] === "grimes") {
      if (parts[1] === "glossary") return { name: "glossary", course: "grimes" };
      if (parts[1] === "read" && parts[2]) {
        return { name: "read", course: "grimes", id: decodeURIComponent(parts[2]), page: Number(parts[3] || 0) };
      }
      return { name: "home", course: "grimes" };
    }
    if ((location.hash || "#/") === "#/progress" || parts[0] === "progress") return { name: "progress" };
    return { name: "shelf" };
  }

  function markNav(name) {
    document.querySelectorAll("[data-nav]").forEach(function (link) {
      if (link.getAttribute("data-nav") === name) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function book(course) {
    return state.books[course] || null;
  }

  function chapters(course) {
    var current = book(course);
    return (current && current.chapters) || [];
  }

  function chapterById(course, id) {
    var list = chapters(course);
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function doneCount(course) {
    var ids = {};
    chapters(course).forEach(function (chapter) { ids[chapter.id] = true; });
    var count = 0;
    state.progress.completed.forEach(function (id) {
      if (ids[id]) count += 1;
    });
    return count;
  }

  function coverHash(course) {
    if (course === "tools") return "#/tools";
    if (course === "ict") return "#/ict";
    if (course === "grimes") return "#/grimes";
    return "#/words";
  }

  function glossaryHash(course) {
    if (course === "tools") return "#/tools/glossary";
    if (course === "ict") return "#/ict/glossary";
    if (course === "grimes") return "#/grimes/glossary";
    return "#/glossary";
  }

  function readHash(course, id, page) {
    var slug = encodeURIComponent(id) + "/" + page;
    if (course === "tools") return "#/tools/read/" + slug;
    if (course === "ict") return "#/ict/read/" + slug;
    if (course === "grimes") return "#/grimes/read/" + slug;
    return "#/read/" + slug;
  }

  function isDone(id) {
    return state.progress.completed.indexOf(id) !== -1;
  }

  function text(x, y, value, fill, size) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="' + (size || 22) + '" fill="' + (fill || "#1b2230") + '">' + escapeHtml(value) + "</text>";
  }

  function frame(inner, label) {
    return '<svg class="scene" viewBox="0 0 640 300" role="img" aria-label="' + escapeHtml(label) + '">' + inner + "</svg>";
  }

  function basketCells(originX, originY, cols, rows, size, gap) {
    var colors = ["#5b9fd4", "#e6b450", "#1c7c66", "#b8862c"];
    var cells = "";
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        cells += '<rect x="' + (originX + c * (size + gap)) + '" y="' + (originY + r * (size + gap)) + '" width="' + size + '" height="' + size + '" rx="' + Math.max(4, Math.round(size / 5)) + '" fill="' + colors[(r + c) % colors.length] + '"/>';
      }
    }
    return cells;
  }

  function panel(x, y, w, h, fill) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="16" fill="' + (fill || "#fffdf8") + '" stroke="#eadfca" stroke-width="3"/>';
  }

  function candle(x, high, open, close, low) {
    var rising = close <= open;
    var color = rising ? "#1c7c66" : "#b94a3c";
    var top = Math.min(open, close);
    var height = Math.max(14, Math.abs(close - open));
    return '<line x1="' + x + '" y1="' + high + '" x2="' + x + '" y2="' + low + '" stroke="' + color + '" stroke-width="4" stroke-linecap="round"/>' +
      '<rect x="' + (x - 12) + '" y="' + top + '" width="24" height="' + height + '" rx="4" fill="' + color + '"/>';
  }

  function vbar(x, top, height, fill) {
    return '<rect x="' + (x - 12) + '" y="' + top + '" width="24" height="' + Math.max(8, height) + '" rx="4" fill="' + fill + '"/>';
  }

  function rsiTrack(score, y) {
    var x = 80 + (score / 100) * 480;
    return '<rect x="80" y="' + y + '" width="480" height="26" rx="13" fill="#efe6cf" stroke="#eadfca" stroke-width="3"/>' +
      '<line x1="224" y1="' + (y - 8) + '" x2="224" y2="' + (y + 34) + '" stroke="#b94a3c" stroke-width="3"/>' +
      '<line x1="416" y1="' + (y - 8) + '" x2="416" y2="' + (y + 34) + '" stroke="#b8862c" stroke-width="3"/>' +
      text(92, y + 58, "0", "#6d6458", 16) +
      text(224, y + 58, "30", "#b94a3c", 16) +
      text(416, y + 58, "70", "#b8862c", 16) +
      text(536, y + 58, "100", "#6d6458", 16) +
      '<circle cx="' + x + '" cy="' + (y + 13) + '" r="14" fill="#1b2230" stroke="#fff7e8" stroke-width="4"/>' +
      text(x, y - 14, String(score), "#1b2230", 20);
  }

  function paText(x, y, value, tone, size, anchor) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="' + (anchor || "middle") + '" class="pa-t ' + (tone || "ink") + '" font-size="' + (size || 15) + '">' + escapeHtml(value) + "</text>";
  }

  function paFrame(inner, label) {
    return '<svg class="scene scene-pa" viewBox="0 0 640 300" role="img" aria-label="' + escapeHtml(label) + '">' +
      '<rect class="pa-paper" x="0" y="0" width="640" height="300"/>' + inner + "</svg>";
  }

  function paPath(points, cls) {
    var d = "";
    for (var i = 0; i < points.length; i++) d += (i ? " L" : "M") + points[i][0] + " " + points[i][1];
    return '<path d="' + d + '" class="pa-path ' + cls + '"/>';
  }

  function paHead(x, y, ux, uy, cls) {
    var ah = 12;
    var aw = 6.5;
    var bx = x - ux * ah;
    var by = y - uy * ah;
    var points = x + "," + y + " " + (bx - uy * aw) + "," + (by + ux * aw) + " " + (bx + uy * aw) + "," + (by - ux * aw);
    return '<polygon points="' + points + '" class="pa-head ' + cls + '"/>';
  }

  function paLeg(x1, y1, x2, y2, cls) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    return paPath([[x1, y1], [x2, y2]], cls) + paHead(x2, y2, dx / len, dy / len, cls);
  }

  function paDot(x, y, cls) {
    return '<circle cx="' + x + '" cy="' + y + '" r="6.5" class="pa-dot ' + (cls || "ink") + '"/>';
  }

  function paBadge(x, y, letter, cls) {
    return '<circle cx="' + x + '" cy="' + y + '" r="14" class="pa-dot ' + cls + '"/>' + paText(x, y + 5, letter, "on", 15);
  }

  function paTag(x, y, w, label, tone) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="24" rx="12" class="pa-tag ' + tone + '"/>' +
      paText(x + w / 2, y + 17, label, "on", 13);
  }

  function paH(x1, x2, y, cls) {
    return '<path d="M' + x1 + " " + y + " H" + x2 + '" class="pa-path level ' + cls + '"/>';
  }

  function paBand(x, w, label, cls) {
    return '<rect x="' + x + '" y="214" width="' + w + '" height="68" rx="10" class="' + cls + '"/>' +
      paText(x + w / 2, 254, label, "ink", 13);
  }

  var SCENES = {
    "market": function () {
      return frame(
        '<rect x="70" y="150" width="500" height="24" rx="8" fill="#c4894a"/>' +
        '<rect x="180" y="50" width="110" height="140" rx="10" fill="#5b9fd4"/>' +
        '<polygon points="235,70 248,100 280,104 256,124 264,156 235,140 206,156 214,124 190,104 222,100" fill="#e6b450"/>' +
        '<circle cx="430" cy="110" r="36" fill="#1c7c66"/>' + text(430, 116, "Buy", "#fff", 18) +
        '<circle cx="530" cy="110" r="36" fill="#b94a3c"/>' + text(530, 116, "Sell", "#fff", 18) +
        text(320, 230, "People trade here", "#1b2230", 20),
        "A card stand with a buyer and a seller."
      );
    },
    "price": function () {
      return frame(
        '<path d="M50 210 L140 180 L220 190 L320 130 L430 150 L560 70" fill="none" stroke="#1c7c66" stroke-width="6"/>' +
        '<line x1="40" y1="70" x2="600" y2="70" stroke="#e6b450" stroke-width="3" stroke-dasharray="8 6"/>' +
        '<circle cx="560" cy="70" r="8" fill="#e6b450"/>' +
        '<rect x="330" y="24" width="230" height="40" rx="10" fill="#fff7e8" stroke="#e6b450" stroke-width="3"/>' +
        text(445, 51, "21,000.25", "#1b2230", 22),
        "A price chart with the current market price marked."
      );
    },
    "profit": function () {
      return frame(
        '<rect x="70" y="80" width="180" height="120" rx="16" fill="#efe6cf"/>' + text(160, 150, "Buy $2", "#1b2230", 28) +
        '<path d="M270 140 H360" stroke="#1c7c66" stroke-width="8"/>' +
        '<path d="M340 118 L380 140 L340 162" fill="#1c7c66"/>' +
        '<rect x="390" y="70" width="190" height="140" rx="16" fill="#d7efe8"/>' + text(485, 130, "Sell $5", "#1c7c66", 28) +
        text(485, 168, "+ $3", "#1c7c66", 28),
        "Buying at two dollars and selling at five."
      );
    },
    "loss": function () {
      return frame(
        '<rect x="70" y="70" width="180" height="130" rx="16" fill="#efe6cf"/>' + text(160, 145, "Buy $5", "#1b2230", 28) +
        '<path d="M270 140 H360" stroke="#b94a3c" stroke-width="8"/>' +
        '<path d="M340 118 L380 140 L340 162" fill="#b94a3c"/>' +
        '<rect x="390" y="80" width="190" height="120" rx="16" fill="#f6ddd8"/>' + text(485, 135, "Sell $2", "#b94a3c", 28) +
        text(485, 172, "− $3", "#b94a3c", 28),
        "Buying at five dollars and selling at two."
      );
    },
    "candle": function () {
      return frame(
        '<line x1="210" y1="36" x2="210" y2="250" stroke="#1c7c66" stroke-width="6"/>' +
        '<rect x="172" y="78" width="76" height="100" rx="8" fill="#1c7c66"/>' +
        '<line x1="248" y1="36" x2="330" y2="36" stroke="#8a8172" stroke-width="2"/>' +
        '<line x1="248" y1="78" x2="330" y2="78" stroke="#8a8172" stroke-width="2"/>' +
        '<line x1="248" y1="178" x2="330" y2="178" stroke="#8a8172" stroke-width="2"/>' +
        '<line x1="248" y1="250" x2="330" y2="250" stroke="#8a8172" stroke-width="2"/>' +
        text(400, 42, "High", "#1b2230", 22) +
        text(400, 84, "Close", "#1b2230", 22) +
        text(400, 184, "Open", "#1b2230", 22) +
        text(400, 256, "Low", "#1b2230", 22),
        "A green candle labeled high, close, open, and low."
      );
    },
    "green-red": function () {
      return frame(
        '<line x1="170" y1="40" x2="170" y2="230" stroke="#1c7c66" stroke-width="8"/>' +
        '<rect x="132" y="70" width="76" height="110" rx="10" fill="#1c7c66"/>' +
        '<path d="M170 30 L190 58 H150 Z" fill="#1c7c66"/>' +
        text(170, 270, "UP", "#1c7c66", 28) +
        '<line x1="450" y1="50" x2="450" y2="230" stroke="#b94a3c" stroke-width="8"/>' +
        '<rect x="412" y="70" width="76" height="110" rx="10" fill="#b94a3c"/>' +
        '<path d="M450 250 L470 222 H430 Z" fill="#b94a3c"/>' +
        text(450, 290, "DOWN", "#b94a3c", 28),
        "A green candle with an up arrow and a red candle with a down arrow."
      );
    },
    "body": function () {
      return frame(
        '<line x1="230" y1="36" x2="230" y2="250" stroke="#d9d0bc" stroke-width="8"/>' +
        '<rect x="180" y="80" width="100" height="120" rx="12" fill="#1c7c66"/>' +
        text(400, 150, "Body", "#1b2230", 32) +
        text(400, 190, "start to finish", "#6d6458", 18),
        "The fat body of a candle."
      );
    },
    "wick": function () {
      return frame(
        '<line x1="180" y1="28" x2="180" y2="88" stroke="#b8862c" stroke-width="10"/>' +
        '<rect x="140" y="88" width="80" height="90" rx="10" fill="#efe6cf" stroke="#1b2230" stroke-width="3"/>' +
        '<line x1="180" y1="178" x2="180" y2="248" stroke="#b8862c" stroke-width="10"/>' +
        '<line x1="340" y1="58" x2="196" y2="58" stroke="#b8862c" stroke-width="3"/>' +
        '<path d="M214 48 L188 58 L214 68" fill="#b8862c"/>' +
        text(430, 66, "Wick", "#b8862c", 28) +
        '<line x1="340" y1="213" x2="196" y2="213" stroke="#b8862c" stroke-width="3"/>' +
        '<path d="M214 203 L188 213 L214 223" fill="#b8862c"/>' +
        text(430, 221, "Wick", "#b8862c", 28),
        "Arrows point from each Wick label to the upper wick and the lower wick."
      );
    },
    "bull-bear": function () {
      return frame(
        '<circle cx="170" cy="130" r="70" fill="#1c7c66"/>' +
        '<circle cx="130" cy="70" r="22" fill="#1c7c66"/><circle cx="210" cy="70" r="22" fill="#1c7c66"/>' +
        '<path d="M170 40 L190 78 H150 Z" fill="#e6b450"/>' +
        text(170, 250, "Bull · UP", "#1c7c66", 26) +
        '<circle cx="470" cy="140" r="70" fill="#b94a3c"/>' +
        '<circle cx="430" cy="80" r="24" fill="#b94a3c"/><circle cx="510" cy="80" r="24" fill="#b94a3c"/>' +
        '<path d="M470 250 L490 210 H450 Z" fill="#e6b450"/>' +
        text(470, 290, "Bear · DOWN", "#b94a3c", 26),
        "A bull that wants up and a bear that wants down."
      );
    },
    "long": function () {
      return frame(
        '<circle cx="220" cy="150" r="60" fill="#1c7c66"/>' +
        '<path d="M380 200 V70" stroke="#1c7c66" stroke-width="12"/>' +
        '<path d="M380 70 L420 120 H340 Z" fill="#1c7c66"/>' +
        text(380, 250, "Want UP", "#1c7c66", 32),
        "A long trade wants the price to go up."
      );
    },
    "short": function () {
      return frame(
        '<circle cx="220" cy="130" r="60" fill="#b94a3c"/>' +
        '<path d="M380 70 V210" stroke="#b94a3c" stroke-width="12"/>' +
        '<path d="M380 210 L420 160 H340 Z" fill="#b94a3c"/>' +
        text(380, 260, "Want DOWN", "#b94a3c", 32),
        "A short trade wants the price to go down."
      );
    },
    "flat": function () {
      return frame(
        '<circle cx="250" cy="130" r="64" fill="#efe6cf" stroke="#1b2230" stroke-width="4"/>' +
        '<circle cx="228" cy="118" r="6" fill="#1b2230"/><circle cx="272" cy="118" r="6" fill="#1b2230"/>' +
        '<path d="M228 150 H272" stroke="#1b2230" stroke-width="4"/>' +
        text(430, 140, "Watching", "#1b2230", 32),
        "Someone watching with no trade on."
      );
    },
    "point": function () {
      return frame(
        text(220, 64, "20,001", "#1b2230", 40) +
        '<line x1="220" y1="84" x2="220" y2="188" stroke="#1c7c66" stroke-width="8"/>' +
        '<path d="M220 72 L244 108 H196 Z" fill="#1c7c66"/>' +
        text(450, 140, "1 point = $2.00", "#1c7c66", 22) +
        text(450, 172, "on MNQ", "#1b2230", 18) +
        text(220, 230, "20,000", "#1b2230", 40),
        "Price moving one whole point from 20,000 to 20,001."
      );
    },
    "tick": function () {
      var chart = ["20,000.00", ".25", ".50", ".75", "20,001.00"];
      var balance = ["$0.00", "+$0.50", "+$1.00", "+$1.50", "+$2.00"];
      var centers = [86, 204, 322, 440, 558];
      var left = centers[0];
      var right = centers[centers.length - 1];
      var mid = (left + right) / 2;
      var parts = [
        '<rect x="12" y="4" width="616" height="164" rx="14" fill="#efe6cf"/>',
        '<rect x="12" y="176" width="616" height="116" rx="14" fill="#d7efe8"/>',
        '<text x="26" y="30" text-anchor="start" font-family="system-ui,sans-serif" font-weight="700" font-size="16" fill="#1b2230">Chart</text>',
        '<text x="26" y="204" text-anchor="start" font-family="system-ui,sans-serif" font-weight="700" font-size="16" fill="#1c7c66">Your Balance</text>',
        '<path d="M' + left + ' 52 L' + left + ' 34 L' + (mid - 46) + ' 34" fill="none" stroke="#b8862c" stroke-width="3" stroke-linejoin="round"/>',
        '<path d="M' + (mid + 46) + ' 34 L' + right + ' 34 L' + right + ' 52" fill="none" stroke="#b8862c" stroke-width="3" stroke-linejoin="round"/>',
        text(mid, 39, "1 point", "#b8862c", 16)
      ];
      for (var i = 0; i < centers.length; i++) {
        var x = centers[i];
        parts.push(text(x, 118, chart[i], "#1b2230", 15));
        parts.push(text(x, 258, balance[i], "#1c7c66", 15));
        if (i < centers.length - 1) {
          var next = centers[i + 1];
          var start = x + 42;
          var end = next - 42;
          parts.push(text((x + next) / 2, 74, "1 tick", "#1c7c66", 13));
          parts.push('<line x1="' + start + '" y1="112" x2="' + (end - 8) + '" y2="112" stroke="#1c7c66" stroke-width="3"/>');
          parts.push('<path d="M' + (end - 12) + ' 105 L' + end + ' 112 L' + (end - 12) + ' 119" fill="#1c7c66"/>');
          parts.push('<line x1="' + start + '" y1="252" x2="' + (end - 8) + '" y2="252" stroke="#1c7c66" stroke-width="3"/>');
          parts.push('<path d="M' + (end - 12) + ' 245 L' + end + ' 252 L' + (end - 12) + ' 259" fill="#1c7c66"/>');
        }
      }
      return frame(parts.join(""), "Four chart steps labeled 1 tick, together spanning 1 point from 20,000.00 to 20,001.00, lined up with the balance.");
    },
    "contract": function () {
      return frame(
        '<rect x="36" y="70" width="230" height="140" rx="16" fill="#efe6cf" stroke="#1b2230" stroke-width="3"/>' +
        text(151, 125, "Nasdaq stocks", "#1b2230", 20) +
        text(151, 165, "Not owned", "#b94a3c", 22) +
        '<path d="M280 140 H340" stroke="#1b2230" stroke-width="6"/>' +
        '<path d="M320 122 L360 140 L320 158" fill="#1b2230"/>' +
        '<rect x="380" y="55" width="220" height="170" rx="16" fill="#d7efe8" stroke="#1c7c66" stroke-width="4"/>' +
        text(490, 125, "Futures", "#1c7c66", 28) +
        text(490, 165, "Trade the price", "#1b2230", 18),
        "A futures contract trades the Nasdaq price. The stocks are not owned."
      );
    },
    "contract-size": function () {
      return frame(
        '<rect x="40" y="70" width="250" height="150" rx="16" fill="#1c7c66"/>' +
        text(165, 130, "1 MNQ", "#fff", 32) +
        text(165, 172, "± $2 / point", "#e6b450", 22) +
        '<rect x="350" y="70" width="250" height="150" rx="16" fill="#1c7c66"/>' +
        text(475, 130, "2 MNQ", "#fff", 32) +
        text(475, 172, "± $4 / point", "#e6b450", 22),
        "One MNQ contract is two dollars per point. Two contracts are four dollars per point."
      );
    },
    "mnq": function () {
      return frame(
        '<rect x="28" y="55" width="280" height="190" rx="16" fill="#1c7c66"/>' +
        text(168, 118, "MNQ", "#fff", 40) +
        text(168, 162, "Top 100 Nasdaq", "#e6b450", 18) +
        text(168, 202, "$2/pt", "#fff", 26) +
        '<rect x="332" y="55" width="280" height="190" rx="16" fill="#efe6cf" stroke="#1b2230" stroke-width="4"/>' +
        text(472, 118, "NQ", "#1b2230", 40) +
        text(472, 162, "10× bigger", "#b8862c", 18) +
        text(472, 202, "$20/pt", "#1b2230", 26),
        "MNQ tracks the top 100 Nasdaq companies at two dollars per point, beside NQ at twenty dollars per point."
      );
    },
    "bid-ask": function () {
      return frame(
        '<rect x="30" y="50" width="230" height="170" rx="18" fill="#d7efe8"/>' +
        text(145, 120, "Buyers", "#1c7c66", 26) + text(145, 165, "Bid $10", "#1b2230", 28) +
        '<rect x="380" y="50" width="230" height="170" rx="18" fill="#f6ddd8"/>' +
        text(495, 120, "Sellers", "#b94a3c", 26) + text(495, 165, "Ask $11", "#1b2230", 28),
        "Buyers bidding ten dollars and sellers asking eleven."
      );
    },
    "spread": function () {
      return frame(
        '<rect x="40" y="90" width="160" height="100" rx="14" fill="#d7efe8"/>' + text(120, 150, "Bid", "#1c7c66", 26) +
        '<rect x="230" y="90" width="180" height="100" rx="14" fill="#efe6cf" stroke="#b8862c" stroke-width="4"/>' +
        text(320, 135, "Gap", "#b8862c", 28) + text(320, 168, "Spread", "#1b2230", 22) +
        '<rect x="440" y="90" width="160" height="100" rx="14" fill="#f6ddd8"/>' + text(520, 150, "Ask", "#b94a3c", 26),
        "The gap between the bid and the ask."
      );
    },
    "market-order": function () {
      return frame(
        '<circle cx="150" cy="150" r="60" fill="#e6b450"/>' + text(150, 158, "Now", "#1b2230", 26) +
        '<path d="M230 150 H420" stroke="#1c7c66" stroke-width="10"/>' +
        '<path d="M400 125 L460 150 L400 175" fill="#1c7c66"/>' +
        '<rect x="470" y="100" width="130" height="100" rx="14" fill="#f6ddd8"/>' + text(535, 158, "Ask", "#b94a3c", 26),
        "Buying right now at the ask."
      );
    },
    "limit-order": function () {
      return frame(
        '<circle cx="160" cy="160" r="56" fill="#efe6cf" stroke="#1b2230" stroke-width="4"/>' + text(160, 168, "Wait", "#1b2230", 24) +
        '<rect x="360" y="80" width="180" height="120" rx="16" fill="#fff7e8" stroke="#e6b450" stroke-width="6"/>' +
        text(450, 150, "My $", "#1b2230", 32),
        "Waiting for your own price."
      );
    },
    "stop": function () {
      return frame(
        '<path d="M200 40 L280 70 V150 C280 200 200 240 200 240 C200 240 120 200 120 150 V70 Z" fill="#5b9fd4"/>' +
        text(200, 145, "Stop", "#fff", 28) +
        '<path d="M360 80 L520 210" stroke="#b94a3c" stroke-width="10"/>' +
        '<path d="M500 190 L530 220 L480 220" fill="#b94a3c"/>' +
        text(470, 70, "Wrong way", "#b94a3c", 22),
        "A shield stopping a falling price."
      );
    },
    "target": function () {
      return frame(
        '<rect x="200" y="90" width="240" height="120" rx="12" fill="#b8862c"/>' +
        '<rect x="200" y="60" width="240" height="40" rx="10" fill="#e6b450"/>' +
        '<rect x="300" y="110" width="40" height="30" fill="#fff7e8"/>' +
        text(320, 250, "Prize", "#1b2230", 28),
        "A treasure chest for the winning exit."
      );
    },
    "risk": function () {
      return frame(
        '<rect x="80" y="110" width="200" height="80" rx="14" fill="#f6ddd8"/>' + text(180, 158, "Risk", "#b94a3c", 32) +
        text(430, 158, "Coins you might lose", "#1b2230", 22),
        "A red box labeled risk."
      );
    },
    "reward": function () {
      return frame(
        '<rect x="80" y="110" width="220" height="80" rx="14" fill="#d7efe8"/>' + text(190, 158, "Reward", "#1c7c66", 32) +
        text(450, 158, "Coins you hope to win", "#1b2230", 20),
        "A green box labeled reward."
      );
    },
    "win-rate": function () {
      return frame(
        [0, 1, 2, 3].map(function (i) {
          return '<circle cx="' + (70 + i * 55) + '" cy="110" r="22" fill="#1c7c66"/>';
        }).join("") +
        [4, 5, 6, 7, 8, 9].map(function (i) {
          return '<circle cx="' + (70 + (i - 4) * 55) + '" cy="190" r="22" fill="#f6ddd8" stroke="#b94a3c" stroke-width="4"/>';
        }).join("") +
        text(480, 150, "4 of 10", "#1b2230", 32),
        "Four green wins and six losses."
      );
    },
    "profit-factor": function () {
      return frame(
        '<circle cx="170" cy="140" r="70" fill="#1c7c66"/>' + text(170, 148, "Wins", "#fff", 26) +
        '<circle cx="420" cy="160" r="40" fill="#b94a3c"/>' + text(420, 166, "Loss", "#fff", 16) +
        text(320, 260, "Wins are bigger", "#1b2230", 24),
        "A big pile of wins and a smaller pile of losses."
      );
    },
    "rth": function () {
      return frame(
        '<circle cx="140" cy="110" r="46" fill="#e6b450"/>' +
        '<rect x="250" y="70" width="300" height="110" rx="16" fill="#fff7e8" stroke="#e6b450" stroke-width="6"/>' +
        text(400, 120, "9:30", "#1b2230", 32) + text(400, 158, "to 4:00", "#1b2230", 32),
        "A sun and the daytime bell from 9:30 to 4:00."
      );
    },
    "chop": function () {
      return frame(
        '<rect x="80" y="60" width="480" height="160" rx="16" fill="none" stroke="#b8862c" stroke-width="6"/>' +
        '<path d="M110 140 Q160 90 210 140 T310 140 T410 140 T510 140" fill="none" stroke="#5b9fd4" stroke-width="8"/>' +
        text(320, 260, "Bouncing in a box", "#1b2230", 24),
        "A price line bouncing inside a box."
      );
    },
    "volume": function () {
      return frame(
        '<circle cx="80" cy="150" r="24" fill="#1c7c66"/><circle cx="140" cy="140" r="24" fill="#5b9fd4"/>' +
        '<circle cx="200" cy="155" r="24" fill="#e6b450"/><circle cx="260" cy="145" r="24" fill="#1c7c66"/>' +
        '<circle cx="320" cy="160" r="24" fill="#b94a3c"/><circle cx="380" cy="148" r="24" fill="#5b9fd4"/>' +
        text(500, 155, "Crowd", "#1b2230", 28),
        "A crowd of people trading."
      );
    },
    "trend": function () {
      return frame(
        '<path d="M80 220 L200 160 L300 180 L420 90 L540 50" fill="none" stroke="#1c7c66" stroke-width="10"/>' +
        '<path d="M510 50 L560 40 V90" fill="#1c7c66"/>' +
        text(320, 270, "Keeps going up", "#1c7c66", 26),
        "A line that keeps climbing."
      );
    },
    "sim": function () {
      return frame(
        '<ellipse cx="280" cy="160" rx="110" ry="70" fill="#f0a0c0"/>' +
        '<rect x="250" y="120" width="36" height="28" rx="8" fill="#f7c5d8"/>' +
        text(480, 155, "Play coins", "#1b2230", 28),
        "A toy piggy bank of play coins."
      );
    },
    "live": function () {
      return frame(
        '<ellipse cx="280" cy="160" rx="110" ry="70" fill="#e6b450"/>' +
        '<rect x="250" y="120" width="36" height="28" rx="8" fill="#fff7e8"/>' +
        text(490, 155, "Your coins", "#1b2230", 28),
        "A real piggy bank of your coins."
      );
    },
    "funded": function () {
      return frame(
        '<ellipse cx="250" cy="160" rx="100" ry="64" fill="#5b9fd4"/>' +
        text(250, 168, "Club", "#fff", 26) +
        text(470, 155, "Their coins", "#1b2230", 28) +
        text(470, 195, "Their rules", "#6d6458", 20),
        "A club piggy bank with rules."
      );
    },
    "drawdown": function () {
      return frame(
        '<rect x="250" y="24" width="80" height="220" rx="16" fill="#efe6cf"/>' +
        '<rect x="250" y="24" width="80" height="22" rx="12" fill="#1c7c66"/>' +
        '<rect x="250" y="36" width="80" height="110" fill="#1c7c66"/>' +
        '<line x1="220" y1="196" x2="360" y2="196" stroke="#c4453c" stroke-width="8"/>' +
        text(470, 202, "Red line", "#c4453c", 22) +
        text(320, 276, "Do not cross it", "#1b2230", 22),
        "A vertical meter with the green level above a horizontal red line."
      );
    },
    "margin": function () {
      return frame(
        '<rect x="36" y="58" width="230" height="140" rx="16" fill="#e6b450"/>' +
        text(151, 118, "$100 Margin", "#1b2230", 24) +
        text(151, 156, "Temporary deposit", "#1b2230", 16) +
        '<path d="M286 128 H360" stroke="#1b2230" stroke-width="6"/>' +
        '<path d="M340 110 L378 128 L340 146" fill="#1b2230"/>' +
        text(332, 96, "opens", "#1b2230", 16) +
        '<rect x="396" y="58" width="210" height="140" rx="16" fill="#d7efe8" stroke="#1c7c66" stroke-width="4"/>' +
        text(501, 140, "1 MNQ Trade", "#1c7c66", 24) +
        text(320, 248, "Returned when you close", "#6d6458", 18),
        "A temporary one hundred dollar margin deposit that opens one MNQ trade and comes back when you close."
      );
    },
    "stock": function () {
      return frame(
        '<rect x="28" y="28" width="250" height="244" rx="18" fill="#1c7c66"/>' +
        text(153, 132, "AAPL", "#fff", 42) +
        text(153, 176, "— 1 Company", "#e6b450", 20) +
        '<rect x="300" y="28" width="312" height="72" rx="14" fill="#efe6cf"/>' +
        text(456, 72, "Own shares", "#1b2230", 22) +
        '<rect x="300" y="114" width="312" height="72" rx="14" fill="#fff7e8" stroke="#e6b450" stroke-width="3"/>' +
        text(456, 158, "Pay full price", "#1b2230", 22) +
        '<rect x="300" y="200" width="312" height="72" rx="14" fill="#d7efe8"/>' +
        text(456, 244, "$1 move = $1/share", "#1c7c66", 18),
        "One company block for AAPL, labeled own shares, pay full price, and one dollar per share."
      );
    },
    "index-fund": function () {
      return frame(
        '<rect x="28" y="28" width="250" height="244" rx="18" fill="#efe6cf" stroke="#1b2230" stroke-width="3"/>' +
        text(153, 64, "QQQ", "#1b2230", 26) +
        text(153, 90, "— Top 100 Nasdaq", "#6d6458", 15) +
        basketCells(61, 108, 4, 3, 40, 8) +
        '<rect x="300" y="28" width="312" height="72" rx="14" fill="#d7efe8"/>' +
        text(456, 72, "Own the basket", "#1c7c66", 20) +
        '<rect x="300" y="114" width="312" height="72" rx="14" fill="#fff7e8" stroke="#e6b450" stroke-width="3"/>' +
        text(456, 158, "Pay full price", "#1b2230", 22) +
        '<rect x="300" y="200" width="312" height="72" rx="14" fill="#d7efe8"/>' +
        text(456, 244, "$1 move = $1/share", "#1c7c66", 18),
        "A grid of companies for QQQ, the top 100 Nasdaq, labeled own the basket, pay full price, and one dollar per share."
      );
    },
    "futures": function () {
      return frame(
        text(320, 26, "Trade the price — don't own shares", "#1b2230", 18) +
        '<rect x="20" y="46" width="220" height="230" rx="16" fill="#efe6cf" stroke="#1b2230" stroke-width="3"/>' +
        text(130, 74, "QQQ", "#1b2230", 16) +
        text(130, 94, "Top 100 Nasdaq", "#6d6458", 12) +
        basketCells(44, 108, 4, 3, 36, 8) +
        '<path d="M252 160 H338" stroke="#1b2230" stroke-width="6"/>' +
        '<path d="M322 144 L354 160 L322 176" fill="#1b2230"/>' +
        '<rect x="368" y="46" width="252" height="230" rx="16" fill="#d7efe8" stroke="#1c7c66" stroke-width="4"/>' +
        text(494, 110, "MNQ Contract", "#1c7c66", 22) +
        text(494, 162, "Small margin deposit", "#1b2230", 16) +
        text(494, 208, "$2 per point", "#1c7c66", 24),
        "The same Nasdaq-100 basket connected by an arrow to an MNQ contract. Trade the price, do not own shares. Small margin deposit, two dollars per point."
      );
    },
    "compare": function () {
      function column(x, cap, ink, title, sub, lines) {
        var body =
          '<rect x="' + x + '" y="18" width="196" height="264" rx="16" fill="#fffdf8" stroke="#eadfca" stroke-width="3"/>' +
          '<rect x="' + (x + 3) + '" y="21" width="190" height="56" rx="13" fill="' + cap + '"/>' +
          '<rect x="' + (x + 3) + '" y="52" width="190" height="25" fill="' + cap + '"/>' +
          text(x + 98, 46, title, ink, 16) +
          text(x + 98, 68, sub, ink, 14);
        for (var i = 0; i < lines.length; i++) {
          body += text(x + 98, 116 + i * 38, lines[i], "#1b2230", 16);
        }
        return body;
      }
      return frame(
        column(16, "#1c7c66", "#fff", "Stock", "AAPL", ["1 company", "Own it", "Full cash", "$1/share"]) +
        column(222, "#5b9fd4", "#fff", "Index Fund", "QQQ", ["100 companies", "Own it", "Full cash", "$1/share"]) +
        column(428, "#e6b450", "#1b2230", "Futures", "MNQ", ["100 companies", "Trade price", "Small deposit", "$2/point"]),
        "Three columns comparing stock AAPL, index fund QQQ, and futures MNQ."
      );
    },
    "clue-card": function () {
      return frame(
        panel(28, 36, 250, 200) +
        candle(78, 70, 96, 150, 190) +
        candle(140, 58, 140, 86, 176) +
        candle(202, 48, 120, 72, 150) +
        '<path d="M292 136 H348" stroke="#1c7c66" stroke-width="8"/>' +
        '<path d="M336 118 L378 136 L336 154" fill="#1c7c66"/>' +
        panel(390, 36, 220, 110, "#d7efe8") +
        text(500, 88, "Clue", "#1c7c66", 32) +
        text(500, 122, "from price", "#1b2230", 16) +
        '<circle cx="470" cy="214" r="28" fill="#d7ebf6" stroke="#b94a3c" stroke-width="4"/>' +
        '<path d="M456 198 Q466 188 478 202" fill="none" stroke="#fff" stroke-width="3"/>' +
        '<path d="M452 196 L488 232" stroke="#b94a3c" stroke-width="4"/>' +
        text(548, 220, "Not magic", "#b94a3c", 16),
        "Candles point to a clue card. A crystal ball is crossed out."
      );
    },
    "price-first": function () {
      return frame(
        text(200, 46, "1 · Candles", "#1b2230", 22) +
        candle(90, 70, 150, 90, 190) +
        candle(160, 84, 170, 110, 200) +
        candle(230, 60, 140, 80, 170) +
        candle(300, 78, 160, 100, 188) +
        '<path d="M360 140 H410" stroke="#b8862c" stroke-width="8"/>' +
        '<path d="M398 124 L440 140 L398 156" fill="#b8862c"/>' +
        panel(450, 78, 160, 130, "#fff7e8") +
        text(530, 132, "2", "#b8862c", 22) +
        text(530, 168, "Helper", "#1b2230", 24),
        "Candles come first. A smaller helper card comes second."
      );
    },
    "clutter": function () {
      return frame(
        panel(24, 28, 286, 244, "#f6ddd8") +
        '<path d="M48 60 L286 230 M48 210 L270 48 M60 130 L280 170 M70 240 L250 70 M90 56 L250 220" fill="none" stroke="#b94a3c" stroke-width="3"/>' +
        '<path d="M56 160 L260 90 M80 80 L240 200" fill="none" stroke="#5b9fd4" stroke-width="3"/>' +
        '<path d="M50 100 L280 140" fill="none" stroke="#e6b450" stroke-width="3"/>' +
        '<rect x="78" y="214" width="150" height="36" rx="10" fill="#fffdf8"/>' +
        text(153, 238, "Too many", "#b94a3c", 18) +
        panel(330, 28, 286, 244, "#d7efe8") +
        candle(390, 70, 150, 96, 180) +
        candle(455, 86, 160, 110, 190) +
        candle(520, 64, 140, 88, 170) +
        '<path d="M360 176 Q450 150 580 120" fill="none" stroke="#1c7c66" stroke-width="5"/>' +
        '<rect x="400" y="214" width="160" height="36" rx="10" fill="#fffdf8"/>' +
        text(480, 238, "One helper", "#1c7c66", 18),
        "A messy chart full of crossing lines beside a clean chart with one helper line."
      );
    },
    "timeframes": function () {
      var tiny = "";
      for (var i = 0; i < 6; i++) {
        var x = 58 + i * 24;
        tiny += candle(x, 118, i % 2 ? 150 : 132, i % 2 ? 136 : 156, 176);
      }
      return frame(
        panel(20, 24, 192, 252) +
        text(116, 58, "1 min", "#1b2230", 22) +
        tiny +
        text(116, 230, "Many slices", "#6d6458", 16) +
        panel(224, 24, 192, 252) +
        text(320, 58, "5 min", "#1b2230", 22) +
        candle(276, 100, 150, 118, 180) +
        candle(320, 90, 160, 110, 186) +
        candle(364, 78, 140, 96, 170) +
        text(320, 230, "Fewer slices", "#6d6458", 16) +
        panel(428, 24, 192, 252) +
        text(524, 58, "1 hour", "#1b2230", 22) +
        candle(524, 86, 176, 108, 200) +
        text(524, 230, "One picture", "#1c7c66", 16),
        "The same climb shown as many one-minute candles, fewer five-minute candles, and one hourly candle."
      );
    },
    "drawing-line": function () {
      return frame(
        panel(28, 24, 584, 252) +
        candle(120, 80, 150, 110, 190) +
        candle(190, 96, 170, 124, 200) +
        candle(260, 70, 140, 100, 180) +
        candle(330, 88, 160, 112, 186) +
        '<line x1="80" y1="168" x2="430" y2="168" stroke="#e6b450" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M90 220 L420 72" fill="none" stroke="#1c7c66" stroke-width="5" stroke-linecap="round"/>' +
        '<path d="M500 52 L548 78 L522 108 L474 82 Z" fill="#e6b450"/>' +
        '<path d="M474 82 L458 108 L496 96 Z" fill="#1b2230"/>' +
        text(520, 160, "Your marks", "#1b2230", 18),
        "Candles with a horizontal mark and a diagonal line, plus a pencil."
      );
    },
    "alert-bell": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<line x1="70" y1="78" x2="430" y2="78" stroke="#e6b450" stroke-width="4" stroke-dasharray="8 6"/>' +
        candle(140, 150, 200, 160, 230) +
        candle(210, 120, 190, 140, 220) +
        candle(280, 78, 170, 100, 200) +
        '<circle cx="280" cy="78" r="8" fill="#e6b450"/>' +
        '<path d="M520 86 Q552 78 552 112 V132 H488 V112 Q488 78 520 86 Z" fill="#e6b450"/>' +
        '<circle cx="520" cy="144" r="8" fill="#b8862c"/>' +
        text(520, 190, "Ping", "#b8862c", 26) +
        text(200, 250, "Your number", "#6d6458", 16),
        "Price touches a dashed line and a bell says ping."
      );
    },
    "watchlist": function () {
      function row(y, name) {
        return '<circle cx="210" cy="' + y + '" r="12" fill="#1c7c66"/>' +
          '<text x="236" y="' + (y + 8) + '" text-anchor="start" font-family="system-ui,sans-serif" font-weight="700" font-size="26" fill="#1b2230">' + name + "</text>";
      }
      return frame(
        panel(150, 20, 340, 260) +
        text(320, 58, "Watchlist", "#1b2230", 24) +
        row(110, "MNQ") +
        row(164, "AAPL") +
        row(218, "QQQ") +
        text(320, 256, "A short list", "#6d6458", 16),
        "A short watchlist with three markets."
      );
    },
    "support-floor": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<line x1="70" y1="210" x2="470" y2="210" stroke="#e6b450" stroke-width="7" stroke-linecap="round"/>' +
        candle(130, 70, 90, 160, 210) +
        candle(210, 60, 168, 88, 210) +
        candle(290, 84, 104, 166, 210) +
        candle(370, 56, 172, 80, 210) +
        text(545, 216, "Floor", "#b8862c", 22),
        "Candles drop to a gold floor and bounce up."
      );
    },
    "resistance-ceiling": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<line x1="70" y1="72" x2="470" y2="72" stroke="#b94a3c" stroke-width="7" stroke-linecap="round"/>' +
        candle(130, 72, 180, 100, 210) +
        candle(210, 72, 96, 176, 220) +
        candle(290, 72, 190, 108, 220) +
        candle(370, 72, 100, 184, 230) +
        text(548, 78, "Ceiling", "#b94a3c", 20),
        "Candles rise to a red ceiling and fall back."
      );
    },
    "trend-channel": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<path d="M80 176 L520 64" fill="none" stroke="#1c7c66" stroke-width="5"/>' +
        '<path d="M80 236 L520 124" fill="none" stroke="#1c7c66" stroke-width="5"/>' +
        candle(170, 160, 200, 168, 208) +
        candle(280, 132, 172, 140, 180) +
        candle(390, 104, 148, 112, 152) +
        text(320, 48, "Channel", "#1c7c66", 22),
        "Two rising parallel lines with candles traveling between them."
      );
    },
    "level-break": function () {
      return frame(
        panel(24, 28, 286, 244) +
        '<line x1="48" y1="120" x2="286" y2="120" stroke="#e6b450" stroke-width="5"/>' +
        candle(160, 58, 78, 104, 190) +
        text(167, 230, "Poke", "#b8862c", 26) +
        panel(330, 28, 286, 244) +
        '<line x1="354" y1="120" x2="592" y2="120" stroke="#e6b450" stroke-width="5"/>' +
        candle(470, 96, 136, 196, 220) +
        text(473, 248, "Break", "#b94a3c", 26),
        "A wick pokes through a line, beside a candle that closes on the other side."
      );
    },
    "volume-bars": function () {
      return frame(
        panel(28, 16, 584, 268) +
        text(110, 44, "Price", "#1b2230", 16) +
        candle(140, 56, 100, 78, 120) +
        candle(230, 52, 110, 70, 124) +
        candle(320, 64, 108, 90, 128) +
        candle(410, 50, 96, 68, 118) +
        '<line x1="70" y1="150" x2="520" y2="150" stroke="#eadfca" stroke-width="3"/>' +
        text(120, 176, "Volume", "#5b9fd4", 16) +
        vbar(140, 210, 50, "#5b9fd4") +
        vbar(230, 168, 92, "#1c7c66") +
        vbar(320, 230, 30, "#5b9fd4") +
        vbar(410, 186, 74, "#1c7c66") +
        text(520, 230, "Crowd", "#1b2230", 18),
        "Price candles above and volume bars below. Tall bars are a bigger crowd."
      );
    },
    "volume-strong": function () {
      return frame(
        panel(28, 24, 584, 252) +
        candle(180, 48, 190, 78, 210) +
        vbar(340, 90, 140, "#1c7c66") +
        text(470, 150, "Crowd", "#1c7c66", 28) +
        text(470, 186, "agrees", "#1b2230", 22),
        "A big up candle beside a tall volume bar."
      );
    },
    "volume-weak": function () {
      return frame(
        panel(28, 24, 584, 252) +
        candle(180, 48, 190, 78, 210) +
        vbar(340, 196, 28, "#b94a3c") +
        text(480, 150, "Few", "#b94a3c", 32) +
        text(480, 190, "people", "#1b2230", 22),
        "A big up candle beside a tiny volume bar."
      );
    },
    "ma-smooth": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<path d="M80 190 L130 120 L180 170 L230 90 L280 150 L330 70 L380 140 L430 64 L490 120 L550 80" fill="none" stroke="#c4b8a4" stroke-width="4"/>' +
        '<path d="M80 176 Q200 150 300 120 T550 78" fill="none" stroke="#1c7c66" stroke-width="7" stroke-linecap="round"/>' +
        text(160, 230, "Bumps", "#8a8172", 18) +
        text(430, 230, "Smooth line", "#1c7c66", 20),
        "A bumpy price line with a smooth average laid over it."
      );
    },
    "sma-equal": function () {
      return frame(
        '<rect x="36" y="78" width="100" height="100" rx="14" fill="#efe6cf"/>' + text(86, 136, "2", "#1b2230", 32) +
        '<rect x="156" y="78" width="100" height="100" rx="14" fill="#efe6cf"/>' + text(206, 136, "4", "#1b2230", 32) +
        '<rect x="276" y="78" width="100" height="100" rx="14" fill="#efe6cf"/>' + text(326, 136, "6", "#1b2230", 32) +
        '<path d="M392 128 H450" stroke="#1c7c66" stroke-width="8"/>' +
        '<path d="M436 110 L476 128 L436 146" fill="#1c7c66"/>' +
        '<rect x="490" y="70" width="110" height="116" rx="16" fill="#d7efe8"/>' + text(545, 124, "4", "#1c7c66", 40) +
        text(545, 160, "SMA", "#1b2230", 18) +
        text(320, 240, "Each one counts the same", "#1b2230", 20),
        "Three equal boxes, 2, 4, and 6, average to 4."
      );
    },
    "ema-recent": function () {
      return frame(
        '<rect x="40" y="120" width="80" height="70" rx="12" fill="#efe6cf"/>' + text(80, 164, "2", "#6d6458", 26) +
        text(80, 214, "Old", "#6d6458", 16) +
        '<rect x="150" y="96" width="100" height="94" rx="12" fill="#fff7e8" stroke="#e6b450" stroke-width="3"/>' + text(200, 152, "4", "#1b2230", 30) +
        '<rect x="280" y="56" width="130" height="134" rx="14" fill="#e6b450"/>' + text(345, 118, "6", "#1b2230", 40) +
        text(345, 156, "Newest", "#1b2230", 16) +
        '<path d="M424 120 H470" stroke="#1c7c66" stroke-width="8"/>' +
        '<path d="M456 102 L496 120 L456 138" fill="#1c7c66"/>' +
        '<rect x="508" y="64" width="100" height="120" rx="16" fill="#d7efe8"/>' + text(558, 118, "5", "#1c7c66", 40) +
        text(558, 156, "EMA", "#1b2230", 18) +
        text(220, 250, "Newest counts more", "#1b2230", 20),
        "The newest price is the biggest box, so the average is pulled toward it."
      );
    },
    "ma-support": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<path d="M70 220 L170 186 L270 150 L370 114 L490 78" fill="none" stroke="#1c7c66" stroke-width="6" stroke-linecap="round"/>' +
        candle(170, 96, 150, 118, 186) +
        candle(270, 70, 124, 96, 150) +
        candle(370, 48, 96, 70, 114) +
        text(520, 200, "Moving", "#1c7c66", 20) +
        text(520, 228, "floor", "#1c7c66", 20),
        "Candles bouncing off a rising average."
      );
    },
    "vwap-line": function () {
      return frame(
        '<polygon points="320,154 292,228 348,228" fill="#1b2230"/>' +
        '<line x1="70" y1="196" x2="560" y2="108" stroke="#5b9fd4" stroke-width="8" stroke-linecap="round"/>' +
        '<circle cx="130" cy="162" r="40" fill="#e6b450"/>' + text(130, 170, "Big", "#1b2230", 22) +
        '<circle cx="500" cy="96" r="16" fill="#efe6cf" stroke="#8a8172" stroke-width="3"/>' +
        text(320, 64, "VWAP", "#5b9fd4", 28) +
        text(150, 250, "Pulls hard", "#b8862c", 18) +
        text(500, 150, "Tiny", "#6d6458", 16),
        "A see-saw labeled VWAP, tipped down by a big trade."
      );
    },
    "vwap-fair": function () {
      return frame(
        '<rect x="48" y="24" width="544" height="112" rx="16" fill="#d7efe8"/>' +
        text(320, 88, "Above · stronger", "#1c7c66", 26) +
        '<rect x="48" y="156" width="544" height="116" rx="16" fill="#f6ddd8"/>' +
        text(320, 224, "Below · softer", "#b94a3c", 26) +
        '<rect x="48" y="124" width="544" height="48" fill="#e6b450"/>' +
        text(320, 154, "VWAP · fair price", "#1b2230", 22),
        "A fair-price line with stronger above it and softer below it."
      );
    },
    "vwap-reset": function () {
      return frame(
        panel(24, 36, 286, 220) +
        text(167, 72, "Day 1", "#1b2230", 22) +
        '<path d="M56 180 Q140 110 270 150" fill="none" stroke="#5b9fd4" stroke-width="6"/>' +
        panel(330, 36, 286, 220) +
        text(473, 72, "Day 2", "#1b2230", 22) +
        '<path d="M362 190 Q450 90 580 130" fill="none" stroke="#1c7c66" stroke-width="6"/>' +
        text(473, 220, "New line", "#1c7c66", 20) +
        text(320, 286, "Starts over", "#6d6458", 18),
        "Two days, each with its own VWAP line."
      );
    },
    "rsi-gauge": function () {
      return frame(
        text(320, 52, "RSI", "#1b2230", 28) +
        rsiTrack(55, 108) +
        text(170, 250, "Falling fast", "#b94a3c", 18) +
        text(480, 250, "Rising fast", "#1c7c66", 18),
        "An RSI meter from 0 to 100 with the marker in the middle."
      );
    },
    "rsi-high": function () {
      return frame(
        candle(150, 36, 78, 48, 96) +
        candle(210, 28, 70, 40, 88) +
        candle(270, 20, 60, 32, 78) +
        rsiTrack(82, 130) +
        text(320, 268, "Fast climb", "#b8862c", 22),
        "Rising candles and an RSI marker above 70."
      );
    },
    "rsi-low": function () {
      return frame(
        candle(150, 24, 36, 70, 96) +
        candle(210, 40, 52, 86, 110) +
        candle(270, 56, 68, 102, 124) +
        rsiTrack(22, 176) +
        text(320, 278, "Fast drop", "#b94a3c", 22),
        "Falling candles and an RSI marker below 30."
      );
    },
    "rsi-trend": function () {
      return frame(
        candle(120, 90, 124, 104, 140) +
        candle(190, 72, 106, 86, 122) +
        candle(260, 54, 88, 68, 104) +
        candle(330, 36, 70, 50, 86) +
        rsiTrack(78, 160) +
        text(320, 276, "Still climbing", "#1c7c66", 20),
        "Price keeps climbing while RSI stays above 70."
      );
    },
    "macd-lines": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<line x1="70" y1="168" x2="520" y2="168" stroke="#eadfca" stroke-width="3"/>' +
        '<path d="M70 190 L190 176 L310 160 L430 150 L540 142" fill="none" stroke="#e6b450" stroke-width="6" stroke-linecap="round"/>' +
        '<path d="M70 220 L190 196 L310 148 L430 100 L540 72" fill="none" stroke="#5b9fd4" stroke-width="6" stroke-linecap="round"/>' +
        text(500, 48, "Fast", "#5b9fd4", 18) +
        text(150, 150, "Slow", "#b8862c", 18) +
        text(320, 250, "A cross", "#1b2230", 20),
        "A fast average crossing up through a slow average."
      );
    },
    "macd-cross": function () {
      return frame(
        '<path d="M70 200 L300 156 L560 112" fill="none" stroke="#e6b450" stroke-width="7" stroke-linecap="round"/>' +
        '<path d="M70 230 L280 160 L560 52" fill="none" stroke="#5b9fd4" stroke-width="7" stroke-linecap="round"/>' +
        '<circle cx="292" cy="156" r="11" fill="#1b2230"/>' +
        '<path d="M360 128 V76" stroke="#1c7c66" stroke-width="8"/>' +
        '<path d="M360 76 L384 106 H336 Z" fill="#1c7c66"/>' +
        text(360, 62, "Push", "#1c7c66", 16) +
        text(590, 48, "Fast", "#5b9fd4", 16) +
        text(590, 124, "Slow", "#b8862c", 16),
        "The fast line crossing above the slow line, with an up arrow."
      );
    },
    "macd-hist": function () {
      var bars = [24, 40, 58, 82, 108, 136];
      var marks = "";
      for (var i = 0; i < bars.length; i++) {
        marks += vbar(100 + i * 70, 210 - bars[i], bars[i], "#1c7c66");
      }
      return frame(
        '<line x1="60" y1="210" x2="540" y2="210" stroke="#1b2230" stroke-width="3"/>' +
        text(40, 216, "0", "#6d6458", 16) +
        marks +
        text(480, 70, "Wider", "#1c7c66", 22) +
        text(480, 98, "gap", "#1c7c66", 22),
        "Histogram bars growing taller above a zero line."
      );
    },
    "bb-bands": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<path d="M80 78 Q300 48 540 86" fill="none" stroke="#5b9fd4" stroke-width="5"/>' +
        '<path d="M80 150 Q300 124 540 146" fill="none" stroke="#e6b450" stroke-width="4" stroke-dasharray="7 6"/>' +
        '<path d="M80 224 Q300 198 540 214" fill="none" stroke="#5b9fd4" stroke-width="5"/>' +
        candle(180, 104, 140, 118, 176) +
        candle(280, 96, 156, 112, 184) +
        candle(380, 90, 132, 108, 168) +
        text(560, 70, "Upper", "#5b9fd4", 14) +
        text(560, 240, "Lower", "#5b9fd4", 14),
        "An average with a band above and a band below, and candles inside."
      );
    },
    "bb-squeeze": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<path d="M80 128 H520" fill="none" stroke="#5b9fd4" stroke-width="5"/>' +
        '<path d="M80 154 H520" fill="none" stroke="#e6b450" stroke-width="4" stroke-dasharray="7 6"/>' +
        '<path d="M80 180 H520" fill="none" stroke="#5b9fd4" stroke-width="5"/>' +
        candle(200, 140, 148, 158, 170) +
        candle(280, 138, 150, 156, 172) +
        candle(360, 142, 148, 160, 168) +
        text(320, 80, "Quiet", "#1b2230", 32) +
        text(320, 240, "Pinched shut", "#5b9fd4", 18),
        "Bands pinched close together around tiny candles."
      );
    },
    "bb-expand": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<path d="M90 150 Q200 70 560 48" fill="none" stroke="#5b9fd4" stroke-width="5"/>' +
        '<path d="M90 150 H540" fill="none" stroke="#e6b450" stroke-width="4" stroke-dasharray="7 6"/>' +
        '<path d="M90 150 Q200 220 560 248" fill="none" stroke="#5b9fd4" stroke-width="5"/>' +
        candle(220, 110, 170, 130, 190) +
        candle(320, 70, 180, 100, 210) +
        candle(430, 56, 160, 90, 220) +
        text(130, 70, "Loud", "#b94a3c", 28),
        "Bands springing wide apart around big candles."
      );
    },
    "bb-walk": function () {
      return frame(
        panel(28, 24, 584, 252) +
        '<path d="M70 200 L540 56" fill="none" stroke="#5b9fd4" stroke-width="6"/>' +
        '<path d="M70 250 L540 120" fill="none" stroke="#e6b450" stroke-width="4" stroke-dasharray="7 6"/>' +
        candle(160, 156, 196, 168, 214) +
        candle(260, 120, 164, 132, 184) +
        candle(360, 88, 132, 100, 152) +
        candle(460, 58, 100, 70, 120) +
        text(500, 230, "Riding it", "#1c7c66", 20),
        "Green candles walking up along the upper band."
      );
    },
    "two-tools": function () {
      return frame(
        '<rect x="36" y="56" width="220" height="150" rx="18" fill="#1c7c66"/>' +
        text(146, 124, "Trend", "#fff", 30) +
        text(146, 162, "direction", "#e6b450", 18) +
        text(320, 140, "+", "#1b2230", 48) +
        '<rect x="384" y="56" width="220" height="150" rx="18" fill="#5b9fd4"/>' +
        text(494, 124, "Volume", "#fff", 30) +
        text(494, 162, "the crowd", "#fff7e8", 18) +
        text(320, 250, "Different jobs", "#1c7c66", 24),
        "A trend card plus a volume card."
      );
    },
    "conflict-signs": function () {
      return frame(
        '<path d="M150 200 V78" stroke="#1c7c66" stroke-width="14" stroke-linecap="round"/>' +
        '<path d="M150 70 L192 118 H108 Z" fill="#1c7c66"/>' +
        text(150, 246, "Up", "#1c7c66", 26) +
        '<path d="M490 78 V200" stroke="#b94a3c" stroke-width="14" stroke-linecap="round"/>' +
        '<path d="M490 214 L532 166 H448 Z" fill="#b94a3c"/>' +
        text(490, 260, "Down", "#b94a3c", 26) +
        '<rect x="246" y="104" width="148" height="84" rx="18" fill="#fff7e8" stroke="#e6b450" stroke-width="5"/>' +
        text(320, 156, "Wait", "#1b2230", 32),
        "One arrow up, one arrow down, and a sign that says wait."
      );
    },
    "price-leads": function () {
      return frame(
        text(150, 42, "1", "#1b2230", 22) +
        candle(90, 64, 150, 90, 190) +
        candle(150, 78, 168, 108, 200) +
        candle(210, 56, 140, 84, 176) +
        '<path d="M260 140 H330" stroke="#1b2230" stroke-width="8"/>' +
        '<path d="M316 122 L358 140 L316 158" fill="#1b2230"/>' +
        panel(380, 70, 200, 140, "#fff7e8") +
        text(480, 124, "2", "#b8862c", 22) +
        text(480, 164, "One tool", "#1b2230", 24),
        "Step one is the candles. Step two is one tool."
      );
    },
    "clean-chart": function () {
      return frame(
        panel(28, 24, 584, 252) +
        candle(150, 80, 140, 104, 170) +
        candle(230, 70, 150, 96, 176) +
        candle(310, 64, 132, 88, 160) +
        candle(390, 76, 146, 100, 172) +
        '<path d="M110 168 Q250 150 460 120" fill="none" stroke="#1c7c66" stroke-width="5"/>' +
        vbar(150, 214, 28, "#5b9fd4") +
        vbar(230, 200, 42, "#1c7c66") +
        vbar(310, 220, 22, "#5b9fd4") +
        vbar(390, 206, 36, "#1c7c66") +
        '<circle cx="530" cy="150" r="28" fill="#1c7c66"/>' +
        '<path d="M516 150 L526 162 L546 136" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>' +
        text(530, 210, "Clear", "#1c7c66", 18),
        "A tidy chart with candles, one average, small volume bars, and a check."
      );
    },
    "ict-name": function () {
      return frame(
        '<circle cx="210" cy="140" r="92" fill="#1c7c66"/>' +
        text(210, 132, "ICT", "#fff", 48) +
        text(210, 168, "ideas", "#e6b450", 20) +
        candle(390, 70, 150, 96, 190) +
        candle(450, 58, 140, 88, 176) +
        candle(510, 80, 150, 108, 186) +
        text(450, 250, "Inner Circle Trader", "#1b2230", 20),
        "The letters ICT beside a few candles."
      );
    },
    "ict-lens": function () {
      return frame(
        '<rect x="70" y="48" width="250" height="180" rx="28" fill="none" stroke="#1b2230" stroke-width="10"/>' +
        candle(150, 78, 140, 100, 180) +
        candle(210, 70, 150, 96, 190) +
        text(195, 268, "A way to look", "#1b2230", 24) +
        '<rect x="390" y="70" width="180" height="140" rx="18" fill="#efe6cf"/>' +
        text(480, 130, "Not a", "#6d6458", 22) +
        text(480, 164, "machine", "#b94a3c", 26),
        "A window looking at candles, next to a card that says it is not a machine."
      );
    },
    "ict-maybe": function () {
      return frame(
        '<path d="M70 190 L180 120 L260 150 L360 70" fill="none" stroke="#1c7c66" stroke-width="8" stroke-linecap="round"/>' +
        '<circle cx="430" cy="120" r="54" fill="#fff7e8" stroke="#e6b450" stroke-width="6"/>' +
        text(430, 132, "?", "#b8862c", 54) +
        text(320, 250, "Maybe. Not a promise.", "#1b2230", 26),
        "A rising line that ends in a question mark."
      );
    },
    "ict-old-charts": function () {
      return frame(
        panel(40, 70, 150, 120, "#efe6cf") + text(115, 140, "Mon", "#6d6458", 26) +
        panel(210, 50, 150, 120, "#fff7e8") + text(285, 120, "Tue", "#1b2230", 26) +
        panel(380, 70, 150, 120, "#d7efe8") + text(455, 140, "Wed", "#1c7c66", 26) +
        '<circle cx="520" cy="200" r="36" fill="#e6b450"/>' +
        '<circle cx="520" cy="200" r="16" fill="none" stroke="#1b2230" stroke-width="4"/>' +
        '<path d="M544 224 L572 252" stroke="#1b2230" stroke-width="8" stroke-linecap="round"/>' +
        text(250, 250, "Old charts first", "#1b2230", 24),
        "Three old day cards and a magnifying glass."
      );
    },
    "swing-points": function () {
      return frame(
        '<path d="M70 190 L170 70 L280 210 L400 60 L530 200" fill="none" stroke="#1b2230" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>' +
        '<circle cx="170" cy="70" r="8" fill="#1c7c66"/>' +
        '<circle cx="280" cy="210" r="8" fill="#b94a3c"/>' +
        '<circle cx="400" cy="60" r="8" fill="#1c7c66"/>' +
        '<circle cx="530" cy="200" r="8" fill="#b94a3c"/>' +
        text(170, 48, "High", "#1c7c66", 18) +
        text(280, 246, "Low", "#b94a3c", 18) +
        text(400, 40, "High", "#1c7c66", 18) +
        text(560, 246, "Low", "#b94a3c", 18),
        "A zigzag of peaks labeled high and valleys labeled low."
      );
    },
    "trend-steps": function () {
      return frame(
        '<path d="M50 220 L120 160 L170 190 L250 80" fill="none" stroke="#1c7c66" stroke-width="6" stroke-linejoin="round"/>' +
        text(250, 58, "HH", "#1c7c66", 22) +
        text(170, 220, "HL", "#1c7c66", 20) +
        text(140, 268, "Up", "#1c7c66", 26) +
        '<path d="M360 70 L440 140 L490 100 L590 220" fill="none" stroke="#b94a3c" stroke-width="6" stroke-linejoin="round"/>' +
        text(360, 52, "LH", "#b94a3c", 22) +
        text(590, 252, "LL", "#b94a3c", 20) +
        text(490, 268, "Down", "#b94a3c", 26),
        "An up staircase marked HH and HL, and a down staircase marked LH and LL."
      );
    },
    "bos-break": function () {
      return frame(
        '<line x1="80" y1="100" x2="520" y2="100" stroke="#b8862c" stroke-width="3" stroke-dasharray="8 6"/>' +
        text(130, 84, "Old high", "#b8862c", 16) +
        candle(160, 150, 190, 160, 220) +
        candle(250, 120, 180, 140, 210) +
        candle(340, 90, 160, 120, 190) +
        candle(450, 48, 130, 72, 160) +
        text(520, 160, "BOS", "#1c7c66", 28),
        "A candle closing above a dashed line marked as the old high, labeled BOS."
      );
    },
    "choch-turn": function () {
      return frame(
        text(168, 40, "Last valley", "#b94a3c", 18) +
        '<line x1="80" y1="168" x2="500" y2="168" stroke="#b94a3c" stroke-width="3" stroke-dasharray="8 6"/>' +
        candle(150, 108, 148, 120, 168) +
        candle(250, 58, 140, 90, 150) +
        candle(345, 78, 118, 142, 158) +
        candle(460, 96, 128, 220, 248) +
        text(545, 236, "CHoCH", "#b94a3c", 24),
        "Price rises, then a red candle closes through the last valley, labeled CHoCH."
      );
    },
    "buy-stops": function () {
      return frame(
        '<line x1="70" y1="150" x2="430" y2="150" stroke="#e6b450" stroke-width="4"/>' +
        '<rect x="130" y="46" width="58" height="30" rx="8" fill="#e6b450"/>' +
        '<rect x="214" y="46" width="58" height="30" rx="8" fill="#e6b450"/>' +
        '<rect x="298" y="46" width="58" height="30" rx="8" fill="#e6b450"/>' +
        text(520, 72, "Buy stops", "#b8862c", 20) +
        candle(170, 150, 186, 170, 226) +
        candle(280, 150, 194, 176, 232) +
        candle(390, 150, 180, 166, 220) +
        text(300, 276, "Above the highs", "#1b2230", 22),
        "Gold tickets sitting above a row of highs."
      );
    },
    "sell-stops": function () {
      return frame(
        '<line x1="70" y1="120" x2="430" y2="120" stroke="#5b9fd4" stroke-width="4"/>' +
        candle(170, 46, 70, 100, 120) +
        candle(280, 38, 64, 96, 120) +
        candle(390, 52, 76, 104, 120) +
        '<rect x="130" y="156" width="58" height="30" rx="8" fill="#5b9fd4"/>' +
        '<rect x="214" y="156" width="58" height="30" rx="8" fill="#5b9fd4"/>' +
        '<rect x="298" y="156" width="58" height="30" rx="8" fill="#5b9fd4"/>' +
        text(520, 178, "Sell stops", "#5b9fd4", 20) +
        text(300, 260, "Under the lows", "#1b2230", 22),
        "Blue tickets sitting under a row of lows."
      );
    },
    "equal-levels": function () {
      return frame(
        '<line x1="70" y1="80" x2="570" y2="80" stroke="#e6b450" stroke-width="4" stroke-dasharray="8 6"/>' +
        text(320, 58, "Same price", "#b8862c", 22) +
        candle(180, 80, 130, 160, 210) +
        candle(320, 80, 120, 150, 200) +
        candle(470, 110, 140, 170, 220) +
        text(320, 268, "Equal highs", "#1b2230", 26),
        "Two candle peaks touching the same dashed line."
      );
    },
    "stop-sweep": function () {
      return frame(
        '<line x1="80" y1="90" x2="500" y2="90" stroke="#e6b450" stroke-width="4" stroke-dasharray="8 6"/>' +
        text(150, 70, "Stops", "#b8862c", 22) +
        candle(200, 100, 150, 170, 210) +
        candle(300, 96, 140, 168, 206) +
        candle(430, 36, 120, 150, 200) +
        text(540, 150, "Sweep", "#b94a3c", 26) +
        text(320, 268, "Poke, then back", "#1b2230", 24),
        "A wick pokes above the stop line and the candle closes back underneath."
      );
    },
    "fvg-pocket": function () {
      return frame(
        '<rect x="175" y="125" width="280" height="50" rx="8" fill="#e6b450"/>' +
        candle(150, 175, 185, 205, 225) +
        candle(320, 48, 210, 70, 230) +
        candle(490, 40, 115, 72, 125) +
        text(320, 276, "FVG", "#b8862c", 28),
        "Three candles with a gold hole between the first high and the third low."
      );
    },
    "imbalance-rush": function () {
      return frame(
        candle(160, 150, 170, 190, 210) +
        candle(320, 36, 220, 64, 240) +
        candle(480, 70, 100, 120, 150) +
        text(320, 276, "One side rushed", "#1c7c66", 26),
        "A huge middle candle between two small candles."
      );
    },
    "gap-return": function () {
      return frame(
        '<rect x="140" y="128" width="250" height="48" rx="8" fill="#e6b450"/>' +
        candle(120, 175, 185, 205, 220) +
        candle(240, 50, 200, 72, 220) +
        candle(360, 46, 110, 74, 128) +
        candle(510, 70, 90, 160, 188) +
        text(510, 250, "Comes back", "#b8862c", 18),
        "A later candle wicks back down into the gold hole."
      );
    },
    "ob-last": function () {
      return frame(
        '<rect x="108" y="120" width="84" height="130" rx="10" fill="#d7efe8" stroke="#1c7c66" stroke-width="4"/>' +
        candle(150, 130, 150, 200, 235) +
        candle(280, 70, 190, 100, 220) +
        candle(380, 48, 120, 78, 160) +
        candle(480, 36, 90, 60, 130) +
        '<path d="M200 250 H250" stroke="#1c7c66" stroke-width="4"/>' +
        text(360, 276, "Last opposite candle", "#1c7c66", 20),
        "A boxed down candle, then strong candles leaving upward."
      );
    },
    "bull-ob": function () {
      return frame(
        '<rect x="96" y="128" width="88" height="120" rx="10" fill="#d7efe8" stroke="#1c7c66" stroke-width="4"/>' +
        candle(140, 140, 160, 210, 236) +
        candle(270, 60, 200, 90, 230) +
        candle(380, 40, 110, 70, 150) +
        '<path d="M200 90 Q250 40 300 70" fill="none" stroke="#b8862c" stroke-width="4"/>' +
        '<path d="M286 58 L304 74 L280 80" fill="#b8862c"/>' +
        text(470, 150, "Bullish", "#1c7c66", 26) +
        text(470, 184, "watch a return", "#6d6458", 16),
        "A down candle boxed in green, a run up, and a curved arrow back toward the box."
      );
    },
    "bear-ob": function () {
      return frame(
        '<rect x="96" y="40" width="88" height="120" rx="10" fill="#f6ddd8" stroke="#b94a3c" stroke-width="4"/>' +
        candle(140, 52, 140, 90, 148) +
        candle(270, 80, 100, 180, 220) +
        candle(380, 140, 160, 220, 250) +
        '<path d="M210 200 Q270 250 330 210" fill="none" stroke="#b8862c" stroke-width="4"/>' +
        text(500, 150, "Bearish", "#b94a3c", 26) +
        text(500, 184, "watch a return", "#6d6458", 16),
        "An up candle boxed in red, then candles dropping away."
      );
    },
    "breaker-flip": function () {
      return frame(
        '<rect x="28" y="116" width="584" height="54" fill="#d7efe8"/>' +
        '<line x1="28" y1="116" x2="612" y2="116" stroke="#1c7c66" stroke-width="3"/>' +
        '<line x1="28" y1="170" x2="612" y2="170" stroke="#1c7c66" stroke-width="3"/>' +
        '<rect x="24" y="108" width="64" height="74" rx="10" fill="#d7efe8" stroke="#1c7c66" stroke-width="4"/>' +
        candle(56, 124, 136, 160, 168) +
        candle(118, 68, 148, 82, 158) +
        candle(180, 40, 92, 52, 104) +
        candle(242, 36, 48, 100, 112) +
        candle(308, 58, 72, 196, 208) +
        candle(374, 178, 188, 222, 232) +
        candle(440, 168, 218, 184, 228) +
        candle(506, 176, 186, 214, 224) +
        candle(572, 200, 208, 240, 250) +
        text(78, 30, "Order block", "#1c7c66", 15) +
        text(408, 46, "Broken", "#b94a3c", 18) +
        text(408, 74, "Failed OB", "#b94a3c", 15) +
        text(440, 146, "Retest", "#1b2230", 15) +
        text(400, 284, "Breaker — now a ceiling", "#b94a3c", 16),
        "A boxed red order block and its shaded zone. Red candles break through, price retests the underside, then falls."
      );
    },
    "range-box": function () {
      return frame(
        '<path d="M120 230 L220 150 L300 190 L400 70 L520 120" fill="none" stroke="#1b2230" stroke-width="5" stroke-linejoin="round"/>' +
        '<line x1="80" y1="70" x2="560" y2="70" stroke="#1c7c66" stroke-width="4"/>' +
        '<line x1="80" y1="230" x2="560" y2="230" stroke="#b94a3c" stroke-width="4"/>' +
        '<line x1="70" y1="70" x2="70" y2="230" stroke="#1b2230" stroke-width="4"/>' +
        text(460, 54, "Swing high", "#1c7c66", 18) +
        text(460, 258, "Swing low", "#b94a3c", 18),
        "A swing from a low line up to a high line, bracketed as a box."
      );
    },
    "half-line": function () {
      return frame(
        '<rect x="90" y="40" width="460" height="210" rx="12" fill="#fffdf8" stroke="#eadfca" stroke-width="3"/>' +
        '<line x1="90" y1="145" x2="550" y2="145" stroke="#b8862c" stroke-width="5" stroke-dasharray="10 7"/>' +
        text(320, 136, "50%", "#b8862c", 32) +
        text(160, 80, "High", "#1c7c66", 20) +
        text(160, 220, "Low", "#b94a3c", 20),
        "A tall box with a dashed line across the middle marked 50 percent."
      );
    },
    "prem-disc": function () {
      return frame(
        '<rect x="150" y="24" width="340" height="96" rx="16" fill="#f6ddd8" stroke="#b94a3c" stroke-width="3"/>' +
        text(320, 70, "Premium", "#b94a3c", 28) +
        text(320, 98, "expensive", "#6d6458", 16) +
        '<rect x="150" y="164" width="340" height="96" rx="16" fill="#d7efe8" stroke="#1c7c66" stroke-width="3"/>' +
        text(320, 210, "Discount", "#1c7c66", 28) +
        text(320, 238, "cheap", "#6d6458", 16) +
        '<rect x="246" y="128" width="148" height="40" rx="20" fill="#fff7e8" stroke="#b8862c" stroke-width="4"/>' +
        text(320, 155, "50%", "#b8862c", 22),
        "Premium on top, discount below, and a 50 percent badge between the two halves."
      );
    },
    "ote-band": function () {
      return frame(
        '<rect x="150" y="30" width="280" height="240" rx="8" fill="#fffdf8" stroke="#eadfca" stroke-width="3"/>' +
        '<rect x="150" y="30" width="280" height="105" fill="#f6ddd8" fill-opacity="0.65"/>' +
        '<rect x="150" y="165" width="280" height="105" fill="#d7efe8" fill-opacity="0.7"/>' +
        '<rect x="150" y="78" width="280" height="42" fill="#e6b450" fill-opacity="0.95"/>' +
        '<rect x="150" y="186" width="280" height="42" fill="#e6b450" fill-opacity="0.95"/>' +
        '<line x1="150" y1="150" x2="430" y2="150" stroke="#1b2230" stroke-width="3" stroke-dasharray="6 5"/>' +
        text(290, 108, "Sell OTE", "#1b2230", 18) +
        text(290, 214, "Buy OTE", "#1b2230", 18) +
        text(520, 100, "62–79%", "#b8862c", 18) +
        text(520, 210, "62–79%", "#b8862c", 18) +
        text(520, 156, "50%", "#1b2230", 16),
        "A range with a gold band in the expensive half and a gold band in the cheap half."
      );
    },
    "session-day": function () {
      return frame(
        panel(24, 36, 190, 190) +
        text(119, 90, "Asia", "#1b2230", 26) +
        text(119, 130, "8pm–12am ET", "#6d6458", 15) +
        text(119, 158, "5–9pm PT", "#1c7c66", 16) +
        panel(226, 36, 190, 190) +
        text(321, 90, "London", "#1b2230", 26) +
        text(321, 130, "2–5am ET", "#6d6458", 16) +
        text(321, 158, "11pm–2am PT", "#1c7c66", 16) +
        panel(428, 36, 190, 190) +
        text(523, 90, "New York", "#1b2230", 22) +
        text(523, 130, "7–10am ET", "#6d6458", 16) +
        text(523, 158, "4–7am PT", "#1c7c66", 16) +
        text(320, 262, "Usual windows", "#6d6458", 18),
        "Three cards for Asia, London, and New York with Eastern and Pacific times."
      );
    },
    "asia-range": function () {
      return frame(
        text(320, 42, "8 PM – 12 AM ET", "#1b2230", 22) +
        text(320, 70, "5 PM – 9 PM PT", "#1c7c66", 18) +
        '<rect x="90" y="100" width="460" height="120" rx="14" fill="#efe6cf" stroke="#e6b450" stroke-width="4"/>' +
        candle(180, 130, 145, 160, 190) +
        candle(270, 125, 150, 165, 195) +
        candle(360, 128, 148, 162, 188) +
        candle(450, 132, 150, 168, 192) +
        text(320, 262, "Often quiet", "#b8862c", 22),
        "Small candles sitting inside a quiet box, with Asia's usual clocks."
      );
    },
    "london-open": function () {
      return frame(
        text(320, 40, "2 – 5 AM ET", "#1b2230", 24) +
        text(320, 68, "11 PM – 2 AM PT", "#1c7c66", 18) +
        '<rect x="70" y="110" width="180" height="90" rx="10" fill="none" stroke="#e6b450" stroke-width="4"/>' +
        candle(120, 130, 150, 165, 185) +
        candle(190, 128, 148, 168, 188) +
        candle(340, 90, 180, 120, 200) +
        candle(450, 78, 150, 100, 176) +
        text(500, 250, "First push", "#1c7c66", 22),
        "Price leaving a small box with a strong candle during the London window."
      );
    },
    "ny-open": function () {
      return frame(
        text(320, 40, "7 – 10 AM ET", "#1b2230", 24) +
        text(320, 68, "4 – 7 AM PT", "#1c7c66", 18) +
        candle(140, 80, 150, 110, 190) +
        candle(230, 60, 140, 90, 180) +
        candle(330, 90, 120, 160, 200) +
        candle(430, 70, 150, 100, 186) +
        candle(520, 55, 130, 84, 170) +
        text(320, 262, "Busy window", "#b8862c", 24),
        "Several tall candles under the New York morning clocks."
      );
    },
    "amd-three": function () {
      return frame(
        '<rect x="30" y="70" width="180" height="140" rx="18" fill="#efe6cf"/>' +
        text(120, 130, "A", "#1b2230", 40) +
        text(120, 170, "Quiet", "#6d6458", 18) +
        '<rect x="230" y="70" width="180" height="140" rx="18" fill="#fff3c4"/>' +
        text(320, 130, "M", "#b8862c", 40) +
        text(320, 170, "Fake poke", "#6d6458", 18) +
        '<rect x="430" y="70" width="180" height="140" rx="18" fill="#d7efe8"/>' +
        text(520, 130, "D", "#1c7c66", 40) +
        text(520, 170, "Real move", "#6d6458", 18) +
        text(320, 252, "Power of 3", "#1b2230", 24),
        "Three cards labeled A for quiet, M for a fake poke, and D for the real move."
      );
    },
    "accum-quiet": function () {
      return frame(
        '<rect x="100" y="90" width="440" height="120" rx="16" fill="#efe6cf" stroke="#e6b450" stroke-width="4"/>' +
        candle(190, 120, 140, 155, 180) +
        candle(280, 116, 138, 160, 186) +
        candle(370, 122, 142, 158, 182) +
        candle(460, 118, 140, 162, 184) +
        text(320, 58, "Builds quietly", "#1b2230", 26),
        "Small candles resting inside a range."
      );
    },
    "manip-poke": function () {
      return frame(
        '<rect x="120" y="70" width="360" height="100" rx="12" fill="none" stroke="#e6b450" stroke-width="4"/>' +
        candle(220, 90, 110, 140, 160) +
        candle(320, 100, 120, 148, 240) +
        candle(430, 88, 130, 150, 168) +
        text(320, 276, "A poke, not a promise", "#b94a3c", 22),
        "A wick pokes below a range and closes back inside."
      );
    },
    "distrib-run": function () {
      return frame(
        candle(120, 180, 200, 170, 230) +
        candle(210, 150, 190, 140, 210) +
        candle(310, 110, 170, 120, 190) +
        candle(410, 70, 140, 90, 170) +
        candle(510, 40, 110, 64, 140) +
        text(320, 276, "The real run", "#1c7c66", 26),
        "Candles climbing hard after a small start."
      );
    },
    "daily-guess": function () {
      return frame(
        '<path d="M180 210 V70" stroke="#1c7c66" stroke-width="14" stroke-linecap="round"/>' +
        '<path d="M180 60 L220 110 H140 Z" fill="#1c7c66"/>' +
        text(180, 250, "Guess", "#1c7c66", 26) +
        '<circle cx="430" cy="130" r="58" fill="#fff7e8" stroke="#e6b450" stroke-width="6"/>' +
        text(430, 146, "?", "#b8862c", 54) +
        text(430, 250, "Then check", "#1b2230", 22),
        "An up arrow labeled guess beside a question mark labeled then check."
      );
    },
    "setup-steps": function () {
      var xs = [90, 230, 370, 510];
      var names = ["Bias", "Sweep", "Shift", "Gap"];
      var colors = ["#5b9fd4", "#e6b450", "#1c7c66", "#b8862c"];
      var parts = ['<path d="M90 120 H510" stroke="#eadfca" stroke-width="10"/>'];
      for (var i = 0; i < xs.length; i++) {
        parts.push('<circle cx="' + xs[i] + '" cy="120" r="40" fill="' + colors[i] + '"/>');
        parts.push(text(xs[i], 130, String(i + 1), "#fff", 28));
        parts.push(text(xs[i], 196, names[i], "#1b2230", 20));
      }
      parts.push(text(320, 258, "One story to study", "#1c7c66", 24));
      return frame(parts.join(""), "Four steps in a row: bias, sweep, shift, and gap.");
    },
    "risk-first": function () {
      return frame(
        '<rect x="36" y="56" width="250" height="160" rx="18" fill="#b94a3c"/>' +
        text(161, 120, "1", "#fff", 36) +
        text(161, 164, "The loss", "#fff", 28) +
        '<path d="M310 136 H360" stroke="#1b2230" stroke-width="8"/>' +
        '<path d="M348 116 L388 136 L348 156" fill="#1b2230"/>' +
        '<rect x="400" y="78" width="200" height="120" rx="18" fill="#1c7c66"/>' +
        text(500, 132, "2", "#fff", 28) +
        text(500, 166, "The win", "#e6b450", 24),
        "A large card for the loss comes before a smaller card for the win."
      );
    },
    "stop-small": function () {
      return frame(
        candle(180, 60, 110, 80, 160) +
        candle(270, 80, 120, 150, 200) +
        '<line x1="80" y1="210" x2="360" y2="210" stroke="#b94a3c" stroke-width="5"/>' +
        text(210, 246, "Stop", "#b94a3c", 22) +
        '<rect x="420" y="90" width="150" height="90" rx="16" fill="#d7efe8" stroke="#1c7c66" stroke-width="4"/>' +
        text(495, 142, "Small", "#1c7c66", 28),
        "A red stop line under the candles, beside a card that says small."
      );
    },
    "old-check": function () {
      return frame(
        '<circle cx="120" cy="70" r="18" fill="#1c7c66"/>' +
        '<path d="M110 70 L118 80 L134 60" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' +
        text(250, 78, "Old charts", "#1b2230", 26) +
        '<circle cx="120" cy="150" r="18" fill="#1c7c66"/>' +
        '<path d="M110 150 L118 160 L134 140" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' +
        text(230, 158, "Practice", "#1b2230", 26) +
        '<circle cx="120" cy="230" r="18" fill="#b94a3c"/>' +
        '<path d="M110 220 L130 240 M130 220 L110 240" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' +
        text(240, 238, "A promise", "#b94a3c", 26),
        "Checks beside old charts and practice, and an X beside a promise."
      );
    },
    "gm-pivot": function () {
      return paFrame(
        paPath([[72, 196], [176, 74], [286, 164], [372, 122], [478, 224], [582, 112]], "ink") +
        paDot(176, 74, "up") +
        paDot(478, 224, "down") +
        paText(176, 50, "Swing high", "up", 16) +
        paText(478, 256, "Swing low", "down", 16) +
        paText(320, 286, "Turning points", "muted", 14),
        "A price line with a peak labeled swing high and a valley labeled swing low."
      );
    },
    "gm-leg": function () {
      return paFrame(
        paLeg(64, 214, 210, 68, "up") +
        paLeg(210, 68, 430, 214, "down") +
        paLeg(430, 214, 590, 118, "up") +
        paDot(210, 68, "up") +
        paDot(430, 214, "down") +
        paText(108, 168, "Up leg", "up", 16) +
        paText(330, 118, "Down leg", "down", 16) +
        paText(520, 168, "Up leg", "up", 16),
        "Three legs: up, down, and up, each running from one pivot to the next."
      );
    },
    "gm-impulse": function () {
      return paFrame(
        '<rect x="168" y="64" width="112" height="92" rx="12" class="pa-soft-down"/>' +
        paLeg(48, 220, 176, 68, "up") +
        paLeg(176, 68, 278, 148, "down") +
        paLeg(278, 148, 478, 52, "up") +
        paPath([[478, 52], [575, 104]], "down thin") +
        paDot(176, 68, "up") +
        paDot(278, 148, "down") +
        paDot(478, 52, "up") +
        paText(108, 196, "Impulse", "up", 16) +
        paText(228, 82, "Pullback", "down", 15) +
        paText(390, 140, "Impulse", "up", 16) +
        paText(320, 278, "Strong push, then a quiet pause", "muted", 15),
        "Two long up pushes and a shorter down pause between them."
      );
    },
    "gm-simple-complex": function () {
      return paFrame(
        '<path d="M320 28 V250" class="pa-path thin muted"/>' +
        paText(160, 32, "Simple pullback", "ink", 16) +
        paText(480, 32, "Complex pullback", "ink", 16) +
        paLeg(36, 196, 108, 78, "up") +
        paLeg(108, 78, 186, 136, "down") +
        paLeg(186, 136, 292, 62, "up") +
        paDot(108, 78, "up") +
        paDot(186, 136, "down") +
        paText(150, 176, "1 leg", "down", 15) +
        paLeg(348, 196, 412, 74, "up") +
        paLeg(412, 74, 468, 132, "down") +
        paLeg(468, 132, 518, 96, "up") +
        paLeg(518, 96, 566, 146, "down") +
        paLeg(566, 146, 616, 64, "up") +
        paBadge(452, 162, "A", "down") +
        paBadge(492, 74, "B", "up") +
        paBadge(548, 176, "C", "down") +
        paText(160, 276, "One step against the trend", "muted", 13) +
        paText(480, 276, "Two steps against the trend", "muted", 13),
        "A one-leg pause beside a two-leg A-B-C pause."
      );
    },
    "gm-measured": function () {
      return paFrame(
        paLeg(78, 214, 196, 84, "up") +
        paLeg(196, 84, 312, 158, "down") +
        paLeg(312, 158, 470, 44, "up") +
        paDot(78, 214, "ink") +
        paDot(196, 84, "up") +
        paDot(312, 158, "down") +
        paDot(470, 44, "up") +
        paText(58, 236, "A", "ink", 16) +
        paText(176, 66, "B", "up", 16) +
        paText(312, 184, "C", "down", 16) +
        paText(498, 36, "D", "up", 16) +
        '<path d="M48 214 V84" class="pa-path thin gold dash"/>' +
        '<path d="M540 158 V44" class="pa-path thin gold dash"/>' +
        paText(320, 246, "AB = CD", "gold", 22) +
        paText(320, 278, "Same direction, about the same size", "muted", 14),
        "Two up legs of about equal length, labeled A B and C D."
      );
    },
    "gm-range": function () {
      return paFrame(
        '<rect x="78" y="78" width="484" height="132" rx="12" class="pa-zone"/>' +
        paH(78, 562, 78, "gold dash") +
        paH(78, 562, 210, "gold dash") +
        paPath([[96, 188], [168, 96], [246, 196], [328, 90], [408, 192], [486, 100], [554, 176]], "ink") +
        paText(168, 58, "Resistance", "gold", 16) +
        paText(168, 240, "Support", "gold", 16) +
        paText(430, 276, "Price stays between the two lines", "muted", 14),
        "Price bouncing between a resistance ceiling and a support floor."
      );
    },
    "gm-breakout": function () {
      return paFrame(
        '<path d="M320 24 V248" class="pa-path thin muted"/>' +
        '<rect x="28" y="108" width="210" height="92" rx="10" class="pa-zone"/>' +
        '<rect x="352" y="108" width="196" height="92" rx="10" class="pa-zone"/>' +
        paText(150, 28, "Breakout", "up", 16) +
        paText(490, 28, "Failed breakout", "down", 16) +
        paPath([[44, 168], [90, 122], [136, 182], [182, 128], [214, 160]], "ink") +
        paLeg(214, 160, 292, 58, "up") +
        paPath([[368, 172], [412, 124], [456, 184], [500, 150]], "ink") +
        paLeg(500, 150, 528, 64, "down") +
        paLeg(528, 64, 456, 168, "down") +
        paText(150, 276, "Leaves and stays out", "up", 14) +
        paText(490, 276, "Snaps back inside", "down", 14),
        "One price path leaves a box and stays out. The other pokes out and returns."
      );
    },
    "gm-failure": function () {
      return paFrame(
        '<rect x="268" y="156" width="120" height="78" rx="8" class="pa-soft-down"/>' +
        paH(48, 592, 156, "gold dash") +
        paPath([[52, 118], [140, 78], [220, 132]], "ink") +
        paLeg(220, 132, 340, 222, "down") +
        paLeg(340, 222, 470, 86, "up") +
        paPath([[470, 86], [580, 52]], "up thin") +
        paDot(340, 222, "down") +
        paText(96, 188, "Support", "gold", 15) +
        paText(392, 236, "Poke", "down", 15) +
        paText(520, 118, "Snaps back", "up", 15) +
        paText(320, 286, "A quick trap, then a reverse", "muted", 14),
        "Price pokes below a support line and immediately reverses back above it."
      );
    },
    "gm-anti": function () {
      return paFrame(
        paPath([[48, 64], [118, 118], [186, 82], [258, 146], [328, 112]], "down") +
        paLeg(328, 112, 400, 206, "down") +
        paLeg(400, 206, 500, 96, "up") +
        paLeg(500, 96, 562, 150, "gold") +
        paPath([[562, 150], [612, 112]], "up thin") +
        paDot(400, 206, "down") +
        paDot(500, 96, "up") +
        paDot(562, 150, "gold") +
        paText(170, 40, "Old downtrend", "down", 15) +
        paText(456, 124, "New trend", "up", 14) +
        paText(548, 78, "Anti", "gold", 16) +
        paText(400, 248, "Trend turns", "muted", 14) +
        paText(530, 276, "First pullback", "gold", 14),
        "A downtrend ends, a new rise starts, and the first dip is marked Anti."
      );
    },
    "gm-climax": function () {
      return paFrame(
        '<polygon points="40,168 470,78 470,138 40,220" class="pa-zone"/>' +
        paPath([[52, 196], [120, 156], [180, 176], [246, 128], [310, 148], [380, 108]], "up") +
        paLeg(380, 108, 470, 32, "down") +
        paPath([[470, 32], [548, 96], [608, 148]], "down") +
        '<circle cx="470" cy="32" r="16" class="pa-ring down"/>' +
        paText(250, 248, "Normal pushes", "muted", 14) +
        paText(400, 58, "Too far", "down", 15) +
        paText(548, 58, "Climax", "down", 16) +
        paText(320, 282, "The last push runs outside", "muted", 14),
        "A steady climb, then one spike far above the normal band, then a turn down."
      );
    },
    "gm-noise": function () {
      return paFrame(
        paPath([[36, 150], [68, 96], [96, 176], [128, 84], [162, 168], [198, 110], [232, 188], [268, 72], [304, 160], [338, 118], [372, 196], [408, 80], [444, 170], [478, 104], [512, 182], [546, 120], [590, 156]], "muted") +
        paText(320, 42, "Most of this is noise", "ink", 18) +
        paText(320, 276, "You cannot know the next wiggle", "muted", 15),
        "A jagged price line with no clean trend, labeled as noise."
      );
    },
    "gm-edge": function () {
      return paFrame(
        (function () {
          var colors = ["up", "up", "down", "up", "down", "up", "up", "down", "up", "down"];
          var dots = "";
          for (var i = 0; i < colors.length; i++) {
            dots += '<circle cx="' + (58 + i * 58) + '" cy="128" r="18" class="pa-dot ' + colors[i] + '"/>';
          }
          return dots;
        })() +
        paText(320, 48, "Any one trade can go either way", "ink", 16) +
        paText(200, 196, "6 wins", "up", 18) +
        paText(440, 196, "4 losses", "down", 18) +
        paText(320, 250, "Over many trades, a small edge can show up", "muted", 15),
        "Ten trade dots, six green wins and four red losses."
      );
    },
    "gm-cycle": function () {
      return paFrame(
        paBand(20, 148, "Accumulation", "pa-zone") +
        paBand(174, 146, "Markup", "pa-soft-up") +
        paBand(326, 150, "Distribution", "pa-gold-soft") +
        paBand(482, 138, "Markdown", "pa-soft-down") +
        paPath([[36, 168], [78, 150], [118, 176], [158, 158]], "muted") +
        paLeg(158, 158, 292, 46, "up") +
        paPath([[292, 46], [346, 70], [398, 48], [446, 68]], "gold") +
        paLeg(446, 68, 590, 186, "down"),
        "A market cycle: sideways, a rise, sideways at the highs, then a drop."
      );
    },
    "gm-accum": function () {
      return paFrame(
        paLeg(40, 48, 168, 168, "down") +
        '<rect x="168" y="128" width="420" height="84" rx="12" class="pa-zone"/>' +
        paPath([[186, 176], [250, 146], [320, 186], [390, 150], [460, 182], [530, 154], [575, 172]], "ink") +
        paText(100, 230, "After a drop", "down", 15) +
        paText(390, 108, "Quiet sideways", "muted", 16) +
        paText(390, 262, "Accumulation", "ink", 18),
        "A drop into a sideways box near the lows."
      );
    },
    "gm-markup": function () {
      return paFrame(
        paLeg(48, 230, 150, 150, "up") +
        paLeg(150, 150, 230, 186, "down") +
        paLeg(230, 186, 340, 96, "up") +
        paLeg(340, 96, 410, 128, "down") +
        paLeg(410, 128, 540, 46, "up") +
        paPath([[540, 46], [600, 72]], "up thin") +
        paText(320, 276, "Markup, the rise", "up", 18),
        "A staircase of higher peaks and higher valleys."
      );
    },
    "gm-distrib": function () {
      return paFrame(
        paLeg(40, 230, 180, 78, "up") +
        '<rect x="180" y="52" width="410" height="84" rx="12" class="pa-gold-soft"/>' +
        paPath([[196, 108], [260, 70], [330, 118], [400, 74], [470, 116], [540, 78], [585, 104]], "ink") +
        paText(100, 200, "After a rise", "up", 15) +
        paText(390, 164, "Quiet sideways", "muted", 16) +
        paText(390, 262, "Distribution", "ink", 18),
        "A rise into a sideways box near the highs."
      );
    },
    "gm-markdown": function () {
      return paFrame(
        paLeg(48, 52, 150, 120, "down") +
        paLeg(150, 120, 220, 86, "up") +
        paLeg(220, 86, 330, 168, "down") +
        paLeg(330, 168, 400, 132, "up") +
        paLeg(400, 132, 530, 220, "down") +
        paPath([[530, 220], [600, 196]], "down thin") +
        paText(320, 276, "Markdown, the drop", "down", 18),
        "A staircase of lower peaks and lower valleys."
      );
    },
    "gm-trend": function () {
      return paFrame(
        paLeg(56, 224, 150, 132, "up") +
        paLeg(150, 132, 230, 186, "down") +
        paLeg(230, 186, 340, 78, "up") +
        paLeg(340, 78, 430, 132, "down") +
        paLeg(430, 132, 560, 44, "up") +
        paDot(150, 132, "up") +
        paDot(230, 186, "down") +
        paDot(340, 78, "up") +
        paDot(430, 132, "down") +
        paDot(560, 44, "up") +
        paText(150, 112, "HH", "up", 14) +
        paText(340, 58, "HH", "up", 14) +
        paText(548, 28, "HH", "up", 14) +
        paText(230, 212, "HL", "down", 14) +
        paText(430, 158, "HL", "down", 14) +
        paText(320, 276, "Higher highs and higher lows", "ink", 16),
        "An uptrend built from legs, with higher highs and higher lows marked."
      );
    },
    "gm-strength": function () {
      return paFrame(
        '<path d="M40 220 V64" class="pa-path thin up"/>' +
        '<path d="M28 220 H52 M28 64 H52" class="pa-path thin up"/>' +
        '<path d="M250 68 V150" class="pa-path thin down"/>' +
        '<path d="M238 68 H262 M238 150 H262" class="pa-path thin down"/>' +
        paLeg(56, 220, 200, 64, "up") +
        paLeg(200, 64, 300, 150, "down") +
        paLeg(300, 150, 560, 48, "up") +
        paText(78, 250, "Big", "up", 16) +
        paText(300, 40, "Small", "down", 16) +
        paText(320, 282, "The push is bigger than the pause", "muted", 15),
        "A long up leg beside a much shorter down pause, each with a size bracket."
      );
    },
    "gm-healthy": function () {
      return paFrame(
        paLeg(40, 228, 140, 148, "up") +
        paLeg(140, 148, 200, 176, "down") +
        paLeg(200, 176, 310, 88, "up") +
        paLeg(310, 88, 370, 116, "down") +
        paLeg(370, 116, 500, 40, "up") +
        paPath([[500, 40], [590, 64]], "up thin") +
        paText(320, 270, "Pauses stay smaller than the pushes", "up", 16),
        "A clean staircase where each dip is shallow."
      );
    },
    "gm-tired": function () {
      return paFrame(
        paLeg(40, 200, 150, 56, "up") +
        paLeg(150, 56, 260, 176, "down") +
        paLeg(260, 176, 340, 120, "up") +
        paLeg(340, 120, 450, 200, "down") +
        paLeg(450, 200, 510, 168, "up") +
        paLeg(510, 168, 600, 230, "down") +
        paText(320, 276, "Pauses grow. Pushes shrink.", "down", 16),
        "A trend where each pause gets deeper and each push gets smaller."
      );
    },
    "gm-setup-pullback": function () {
      return paFrame(
        paLeg(48, 206, 168, 70, "up") +
        paLeg(168, 70, 276, 158, "down") +
        paLeg(276, 158, 400, 92, "up") +
        paPath([[400, 92], [575, 44]], "up thin") +
        paDot(276, 158, "down") +
        paH(188, 360, 186, "down dash") +
        paTag(196, 198, 64, "Stop", "down") +
        paTag(430, 112, 70, "Enter", "up") +
        paText(320, 276, "Past the stop, the idea is wrong", "muted", 15),
        "An uptrend pauses, then turns up. Enter is on the turn. Stop is under the pause."
      );
    },
    "gm-setup-breakout": function () {
      return paFrame(
        '<rect x="56" y="104" width="270" height="112" rx="12" class="pa-zone"/>' +
        paH(56, 326, 104, "gold") +
        paH(70, 310, 136, "down dash") +
        paPath([[78, 186], [130, 122], [186, 196], [242, 128], [292, 176]], "ink") +
        paLeg(292, 176, 400, 62, "up") +
        paPath([[400, 62], [560, 40]], "up thin") +
        paTag(64, 224, 64, "Stop", "down") +
        paTag(456, 88, 70, "Enter", "up") +
        paText(150, 84, "Range", "gold", 14) +
        paText(320, 276, "Stop is back inside the box", "muted", 15),
        "Price leaves a range. Enter is on the break. Stop is back inside the box."
      );
    },
    "gm-setup-failure": function () {
      return paFrame(
        paH(40, 600, 150, "gold dash") +
        paPath([[48, 108], [130, 74], [210, 128]], "ink") +
        paLeg(210, 128, 318, 214, "down") +
        paLeg(318, 214, 430, 96, "up") +
        paPath([[430, 96], [575, 48]], "up thin") +
        paDot(318, 214, "down") +
        paH(250, 380, 240, "down dash") +
        paTag(250, 250, 64, "Stop", "down") +
        paTag(468, 118, 70, "Enter", "up") +
        paText(86, 178, "Support", "gold", 14) +
        paText(378, 228, "Poke", "down", 14),
        "Price pokes under support and comes back. Enter is on the return. Stop is past the poke."
      );
    },
    "gm-setup-anti": function () {
      return paFrame(
        paPath([[40, 60], [110, 112], [176, 78], [250, 140], [320, 108]], "down") +
        paLeg(320, 108, 360, 204, "down") +
        paLeg(360, 204, 455, 92, "up") +
        paLeg(455, 92, 515, 146, "gold") +
        paLeg(515, 146, 600, 96, "up") +
        paDot(360, 204, "down") +
        paDot(515, 146, "gold") +
        paH(470, 610, 172, "down dash") +
        paTag(500, 180, 64, "Stop", "down") +
        paTag(548, 58, 70, "Enter", "up") +
        paText(160, 40, "Old trend", "down", 14) +
        paText(500, 78, "Anti", "gold", 14) +
        paText(300, 276, "Stop is past the first pause", "muted", 15),
        "After a trend change, the first pause is the entry. The stop sits under that pause."
      );
    },
    "gm-coin": function () {
      return paFrame(
        '<path d="M310 40 V230" class="pa-path thin muted"/>' +
        '<circle cx="155" cy="120" r="58" class="pa-gold-soft"/>' +
        '<circle cx="155" cy="120" r="58" class="pa-ring"/>' +
        paText(155, 132, "?", "gold", 48) +
        paText(155, 214, "This one trade", "ink", 16) +
        (function () {
          var colors = ["up", "down", "up", "up", "down", "up", "down", "up"];
          var dots = "";
          for (var i = 0; i < colors.length; i++) {
            var col = i % 4;
            var row = Math.floor(i / 4);
            dots += '<circle cx="' + (390 + col * 52) + '" cy="' + (96 + row * 52) + '" r="16" class="pa-dot ' + colors[i] + '"/>';
          }
          return dots;
        })() +
        paText(468, 214, "Many trades", "ink", 16) +
        paText(320, 276, "The edge shows up in the row, not in one flip", "muted", 14),
        "One trade marked with a question mark beside a grid of many wins and losses."
      );
    },
    "gm-size": function () {
      return paFrame(
        '<rect x="48" y="108" width="52" height="52" rx="8" class="pa-fill up"/>' +
        '<rect x="116" y="108" width="52" height="52" rx="8" class="pa-fill up"/>' +
        '<rect x="184" y="108" width="52" height="52" rx="8" class="pa-fill up"/>' +
        paText(142, 196, "Same size", "up", 16) +
        '<rect x="390" y="64" width="140" height="140" rx="12" class="pa-fill down"/>' +
        paText(460, 148, "All in", "on", 22) +
        paText(320, 270, "One giant bet can wipe out the edge", "muted", 15),
        "Three equal small bets beside one huge bet."
      );
    },
    "gm-gut": function () {
      return paFrame(
        '<rect x="36" y="48" width="250" height="176" rx="16" class="pa-soft-up"/>' +
        '<rect x="354" y="48" width="250" height="176" rx="16" class="pa-soft-down"/>' +
        paText(161, 84, "The plan", "up", 18) +
        paText(161, 124, "Setup", "ink", 15) +
        paText(161, 154, "Trigger", "ink", 15) +
        paText(161, 184, "Stop", "ink", 15) +
        '<path d="M78 118 l8 8 l14 -16 M78 148 l8 8 l14 -16 M78 178 l8 8 l14 -16" class="pa-path thin up"/>' +
        paText(479, 100, "A feeling", "down", 18) +
        paText(479, 156, "?", "down", 42) +
        paText(320, 268, "The edge lives in the plan", "ink", 16),
        "A plan card with checks beside a feeling card with a question mark."
      );
    },
    "gm-q-pivot": function () {
      return paFrame(
        paPath([[80, 190], [190, 78], [300, 160], [400, 124], [490, 214], [590, 120]], "ink") +
        paBadge(190, 78, "A", "up") +
        paBadge(490, 214, "B", "down") +
        paText(320, 276, "Two turns. Which one is the peak?", "muted", 15),
        "A price line with badge A on the peak and badge B on the valley."
      );
    },
    "gm-q-legs": function () {
      return paFrame(
        paLeg(56, 210, 200, 78, "up") +
        paLeg(200, 78, 330, 156, "down") +
        paLeg(330, 156, 560, 52, "up") +
        paBadge(118, 128, "A", "up") +
        paBadge(268, 96, "B", "down") +
        paBadge(460, 150, "C", "up") +
        paText(320, 276, "A and C push up. B steps down.", "muted", 15),
        "Three legs labeled A, B, and C. B is the short down step."
      );
    },
    "gm-q-complex": function () {
      return paFrame(
        paLeg(40, 200, 130, 70, "up") +
        paLeg(130, 70, 230, 150, "down") +
        paLeg(230, 150, 340, 100, "up") +
        paLeg(340, 100, 450, 162, "down") +
        paLeg(450, 162, 600, 52, "up") +
        paBadge(210, 180, "A", "down") +
        paBadge(340, 68, "B", "up") +
        paBadge(470, 196, "C", "down") +
        paText(320, 270, "Down, up, down, then the trend resumes", "muted", 15),
        "An uptrend with a two-leg pause labeled A, B, and C."
      );
    },
  };

  function icon(name) {
    var art = {
      shop: '<path d="M8 28 L32 10 L56 28 V50 H8 Z" fill="#1c7c66"/>',
      tag: '<path d="M12 20 H36 L54 34 L34 54 L12 36 Z" fill="#e6b450"/>',
      coin: '<circle cx="32" cy="32" r="16" fill="#e6b450"/>',
      candle: '<rect x="24" y="18" width="16" height="28" rx="3" fill="#1c7c66"/>',
      bull: '<circle cx="32" cy="34" r="14" fill="#1c7c66"/>',
      bear: '<circle cx="32" cy="34" r="14" fill="#b94a3c"/>',
      eye: '<circle cx="32" cy="32" r="14" fill="#efe6cf" stroke="#1b2230" stroke-width="3"/>',
      hop: '<circle cx="18" cy="40" r="8" fill="#e6b450"/><circle cx="34" cy="28" r="8" fill="#1c7c66"/><circle cx="48" cy="18" r="8" fill="#5b9fd4"/>',
      ticket: '<rect x="14" y="20" width="36" height="24" rx="4" fill="#5b9fd4"/>',
      gap: '<rect x="8" y="24" width="16" height="16" fill="#1c7c66"/><rect x="40" y="24" width="16" height="16" fill="#b94a3c"/>',
      bolt: '<path d="M36 8 L16 36 H30 L26 56 L48 26 H34 Z" fill="#e6b450"/>',
      check: '<circle cx="32" cy="32" r="16" fill="#1c7c66"/>',
      shield: '<path d="M32 8 L52 16 V32 C52 46 32 56 32 56 C32 56 12 46 12 32 V16 Z" fill="#5b9fd4"/>',
      chest: '<rect x="12" y="24" width="40" height="24" fill="#b8862c"/>',
      star: '<path d="M32 8 L38 24 H56 L42 34 L48 52 L32 42 L16 52 L22 34 L8 24 H26 Z" fill="#e6b450"/>',
      pig: '<ellipse cx="32" cy="36" rx="18" ry="12" fill="#f0a0c0"/>',
      sun: '<circle cx="32" cy="32" r="12" fill="#e6b450"/>',
      wave: '<path d="M6 40 Q16 24 26 40 T46 40 T62 40" fill="none" stroke="#5b9fd4" stroke-width="4"/>',
      crowd: '<circle cx="18" cy="32" r="8" fill="#1c7c66"/><circle cx="34" cy="28" r="8" fill="#e6b450"/><circle cx="48" cy="34" r="8" fill="#b94a3c"/>',
      line: '<path d="M8 48 H56" stroke="#c4453c" stroke-width="4"/>',
      block: '<rect x="16" y="16" width="32" height="32" rx="6" fill="#1c7c66"/>',
      grid: '<rect x="12" y="14" width="16" height="16" rx="3" fill="#5b9fd4"/><rect x="34" y="14" width="16" height="16" rx="3" fill="#e6b450"/><rect x="12" y="36" width="16" height="16" rx="3" fill="#1c7c66"/><rect x="34" y="36" width="16" height="16" rx="3" fill="#b8862c"/>',
      gauge: '<path d="M14 40 A18 18 0 0 1 50 40" fill="none" stroke="#1c7c66" stroke-width="6" stroke-linecap="round"/><circle cx="32" cy="40" r="4" fill="#e6b450"/>',
      clock: '<circle cx="32" cy="32" r="16" fill="none" stroke="#1b2230" stroke-width="4"/><path d="M32 20 V32 H42" fill="none" stroke="#1b2230" stroke-width="4" stroke-linecap="round"/>',
      pencil: '<path d="M16 46 L24 50 L48 18 L40 12 Z" fill="#e6b450"/><path d="M16 46 L12 54 L24 50 Z" fill="#1b2230"/>',
      bell: '<path d="M32 12 V16 A12 12 0 0 1 44 30 V40 H20 V30 A12 12 0 0 1 32 16 Z" fill="#e6b450"/><circle cx="32" cy="46" r="4" fill="#b8862c"/>',
      list: '<rect x="16" y="12" width="34" height="40" rx="4" fill="#efe6cf"/><path d="M22 24 H44 M22 34 H44 M22 44 H36" stroke="#1b2230" stroke-width="3" stroke-linecap="round"/>',
      floor: '<path d="M10 46 H54" stroke="#e6b450" stroke-width="6" stroke-linecap="round"/><rect x="24" y="18" width="16" height="22" rx="3" fill="#1c7c66"/>',
      ceiling: '<path d="M10 16 H54" stroke="#b94a3c" stroke-width="6" stroke-linecap="round"/><rect x="24" y="24" width="16" height="22" rx="3" fill="#b94a3c"/>',
      bars: '<rect x="12" y="30" width="10" height="20" rx="2" fill="#5b9fd4"/><rect x="28" y="14" width="10" height="36" rx="2" fill="#1c7c66"/><rect x="44" y="34" width="10" height="16" rx="2" fill="#5b9fd4"/>',
      average: '<path d="M8 46 Q24 40 32 28 T56 14" fill="none" stroke="#1c7c66" stroke-width="5" stroke-linecap="round"/>',
      pulse: '<path d="M6 34 H18 L26 16 L36 48 L44 26 H58" fill="none" stroke="#1c7c66" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
      scale: '<path d="M32 14 V50 M14 22 H50" stroke="#1b2230" stroke-width="4" stroke-linecap="round"/><circle cx="16" cy="36" r="8" fill="#e6b450"/><circle cx="48" cy="30" r="5" fill="#5b9fd4"/>',
      arrow: '<path d="M32 52 V14 M32 14 L18 30 M32 14 L46 30" fill="none" stroke="#1c7c66" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
      down: '<path d="M32 12 V50 M32 50 L18 34 M32 50 L46 34" fill="none" stroke="#b94a3c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
      bands: '<path d="M8 18 H56 M8 32 H56 M8 46 H56" fill="none" stroke="#5b9fd4" stroke-width="4" stroke-linecap="round"/>',
      stack: '<rect x="16" y="12" width="32" height="8" rx="2" fill="#b94a3c"/><rect x="12" y="26" width="40" height="8" rx="2" fill="#e6b450"/><rect x="18" y="40" width="28" height="8" rx="2" fill="#5b9fd4"/>',
      chart: '<rect x="12" y="12" width="40" height="40" rx="6" fill="#fff7e8" stroke="#1b2230" stroke-width="3"/><path d="M18 40 L28 26 L36 32 L46 18" fill="none" stroke="#1c7c66" stroke-width="3" stroke-linecap="round"/>',
      moon: '<path d="M40 14 A14 14 0 1 0 40 50 A10 10 0 1 1 40 14 Z" fill="#5b9fd4"/>',
    };
    return '<svg class="mini" viewBox="0 0 64 64" aria-hidden="true">' + (art[name] || art.star) + "</svg>";
  }

  function sceneHtml(name) {
    var draw = SCENES[name] || SCENES.market;
    return '<div class="stage" data-scene="' + escapeHtml(name) + '">' + draw() + "</div>";
  }

  function sceneThumb(name) {
    var draw = SCENES[name] || SCENES.market;
    var html = draw().replace('role="img"', 'aria-hidden="true" focusable="false"');
    return '<div class="thumb" aria-hidden="true">' + html + "</div>";
  }

  function courseTitle(key) {
    var current = book(key);
    if (current && current.title) return current.title;
    if (key === "tools") return "Indicators & Tools";
    if (key === "ict") return "ICT Concepts";
    if (key === "grimes") return "Price Action";
    return "Trading Words";
  }

  function quizScoreLine(course) {
    if (course !== "grimes") return "";
    var saved = state.progress.quiz["gm-quiz"];
    if (!saved || !saved.done || !(saved.total > 0)) return "";
    return '<p class="card-meta">Quiz score: ' + saved.score + " of " + saved.total + " saved on this device</p>";
  }

  function progressBar(label, done, total) {
    var max = total > 0 ? total : 1;
    var now = total > 0 ? done : 0;
    var pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return (
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + max +
      '" aria-valuenow="' + now + '" aria-label="' + escapeHtml(label) + '">' +
        '<span class="progress-fill" style="width:' + pct + '%"></span>' +
      "</div>"
    );
  }

  function courseCardHtml(key) {
    var info = COURSE_INFO[key];
    var current = book(key);
    var total = chapters(key).length;
    var done = doneCount(key);
    var title = courseTitle(key);
    var blurb = current ? current.subtitle : "This picture book could not be loaded.";
    var finished = total > 0 && done === total;
    var countLabel = total === 1 ? "1 chapter" : total + " chapters";
    var meta = total ? (countLabel + " · " + done + " of " + total + " done") : "Not loaded";
    return (
      '<a class="course-card' + (finished ? " done" : "") + '" href="' + info.hash + '">' +
        sceneThumb(info.scene) +
        '<div class="card-body">' +
          '<span class="level">' + escapeHtml(info.level) + "</span>" +
          "<strong>" + escapeHtml(title) + "</strong>" +
          '<span class="card-blurb">' + escapeHtml(blurb) + "</span>" +
          '<p class="card-meta">' + escapeHtml(meta) + "</p>" +
          progressBar(title + " progress", done, total) +
        "</div></a>"
    );
  }

  function renderShelf() {
    var cards = COURSE_ORDER.map(courseCardHtml).join("");
    document.title = "Trading Academy";
    document.getElementById("app").innerHTML =
      '<div class="page-intro"><h1>Trading Academy</h1>' +
      '<p class="lede">Four picture books for someone who has never traded. Pick a course. Look at the picture. Read the line.</p></div>' +
      '<div class="course-grid">' + cards + "</div>";
  }

  function renderHome(course) {
    var current = book(course);
    if (!current) {
      document.title = "Trading Academy";
      document.getElementById("app").innerHTML =
        '<div class="sheet"><p>That picture book could not be loaded.</p><p><a class="back-pill" href="#/">← Back to Courses</a></p></div>';
      return;
    }
    var info = COURSE_INFO[course];
    var total = chapters(course).length;
    var done = doneCount(course);
    document.title = current.title + " · Trading Academy";
    var tiles = chapters(course).map(function (chapter) {
      var scene = (chapter.pages[0] && chapter.pages[0].scene) || "market";
      var stateLabel = isDone(chapter.id) ? "Done" : ("Chapter " + chapter.number);
      return (
        '<a class="chapter-tile' + (isDone(chapter.id) ? " done" : "") + '" href="' + readHash(course, chapter.id, 0) + '">' +
          sceneThumb(scene) +
          '<span class="chapter-copy">' +
            '<span class="tile-kicker">' + stateLabel + "</span>" +
            "<strong>" + escapeHtml(chapter.title) + "</strong>" +
            "<span>" + escapeHtml(chapter.summary) + "</span>" +
          "</span></a>"
      );
    }).join("");
    document.getElementById("app").innerHTML =
      '<div class="page-intro">' +
        '<div class="course-nav">' +
          '<a class="back-pill" href="#/">← Back to Courses</a>' +
          '<a class="nav-side" href="' + glossaryHash(course) + '">Picture Dictionary</a>' +
        "</div>" +
        '<span class="level">' + escapeHtml(info.level) + "</span>" +
        "<h1>" + escapeHtml(current.title) + "</h1>" +
        '<p class="lede">' + escapeHtml(current.subtitle) + " Look at the picture. Read the line. Tap Next.</p>" +
        '<p class="card-meta">' + escapeHtml(done + " of " + total + " chapters done") + "</p>" +
        progressBar(current.title + " progress", done, total) +
        quizScoreLine(course) +
      "</div>" +
      '<div class="chapter-grid">' + tiles + "</div>";
  }

  function renderProgress() {
    document.title = "My Progress · Trading Academy";
    var rows = COURSE_ORDER.map(function (key) {
      var info = COURSE_INFO[key];
      var title = courseTitle(key);
      var total = chapters(key).length;
      var done = doneCount(key);
      var next = null;
      chapters(key).forEach(function (chapter) {
        if (!next && !isDone(chapter.id)) next = chapter;
      });
      var href = next ? readHash(key, next.id, 0) : info.hash;
      var action = !total ? "Open" : (done === 0 ? "Start" : (done === total ? "Review" : "Continue"));
      var meta = total ? (done + " of " + total + " chapters") : "Not loaded";
      return (
        '<article class="progress-row">' +
          sceneThumb(info.scene) +
          '<div class="card-body">' +
            '<span class="level">' + escapeHtml(info.level) + "</span>" +
            "<strong>" + escapeHtml(title) + "</strong>" +
            '<p class="card-meta">' + escapeHtml(meta) + "</p>" +
            progressBar(title + " progress", done, total) +
            quizScoreLine(key) +
          "</div>" +
          '<a class="btn" href="' + href + '">' + action + "</a>" +
        "</article>"
      );
    }).join("");
    document.getElementById("app").innerHTML =
      '<div class="page-intro">' +
        '<p class="crumb"><a href="#/">Courses</a></p>' +
        "<h1>My Progress</h1>" +
        '<p class="lede">Saved on this device only. No account.</p>' +
      "</div>" +
      '<div class="progress-list">' + rows + "</div>";
  }

  function resolveRead(course, id) {
    if (chapterById(course, id)) return course;
    var order = COURSE_ORDER;
    for (var i = 0; i < order.length; i++) {
      if (chapterById(order[i], id)) return order[i];
    }
    return course;
  }

  function swipeStartsInBlocked(node) {
    var el = node;
    var app = document.getElementById("app");
    while (el && el.nodeType === 1) {
      var tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || tag === "A") return true;
      var ox = window.getComputedStyle(el).overflowX;
      if ((ox === "auto" || ox === "scroll" || ox === "overlay") && el.scrollWidth > el.clientWidth + 1) return true;
      if (el === app) break;
      el = el.parentElement;
    }
    return false;
  }

  function bindReaderSwipe() {
    var app = document.getElementById("app");
    if (!app || app.getAttribute("data-reader-swipe") === "1") return;
    app.setAttribute("data-reader-swipe", "1");
    var start = null;

    function readerEl() {
      return app.querySelector(".reader");
    }

    function settleReader(reader) {
      if (!reader) return;
      var reduce = false;
      try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (err) { reduce = false; }
      if (reduce) {
        reader.style.transition = "none";
        reader.style.transform = "";
        return;
      }
      reader.style.transition = "transform 180ms ease";
      reader.style.transform = "translateX(0px)";
      var done = function () {
        reader.style.transition = "";
        reader.style.transform = "";
        reader.removeEventListener("transitionend", done);
      };
      reader.addEventListener("transitionend", done);
    }

    app.addEventListener("touchstart", function (event) {
      start = null;
      if (!readerEl() || !event.touches || event.touches.length !== 1) return;
      if (swipeStartsInBlocked(event.target)) return;
      var touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY, id: touch.identifier, locked: false };
    }, { passive: true });

    app.addEventListener("touchmove", function (event) {
      if (!start || !event.touches || event.touches.length !== 1) return;
      var touch = event.touches[0];
      if (touch.identifier !== start.id) return;
      var dx = touch.clientX - start.x;
      var dy = touch.clientY - start.y;
      if (!start.locked) {
        if (!(Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy))) return;
        start.locked = true;
      }
      if (event.cancelable) event.preventDefault();
      var reader = readerEl();
      if (!reader) return;
      var shift = dx * 0.22;
      if (shift > 28) shift = 28;
      if (shift < -28) shift = -28;
      reader.style.transition = "none";
      reader.style.transform = "translateX(" + shift.toFixed(1) + "px)";
    }, { passive: false });

    app.addEventListener("touchend", function (event) {
      if (!start) return;
      var touch = null;
      var changed = event.changedTouches || [];
      for (var i = 0; i < changed.length; i++) {
        if (changed[i].identifier === start.id) touch = changed[i];
      }
      var from = start;
      start = null;
      var reader = readerEl();
      if (!touch || (event.touches && event.touches.length)) {
        settleReader(reader);
        return;
      }
      var dx = touch.clientX - from.x;
      var dy = touch.clientY - from.y;
      var horizontal = Math.abs(dx) > Math.abs(dy);
      var goNext = horizontal && dx <= -36;
      var goBack = horizontal && dx >= 36;
      if (!goNext && !goBack) {
        settleReader(reader);
        return;
      }
      if (reader) {
        reader.style.transition = "";
        reader.style.transform = "";
      }
      var button = document.getElementById(goNext ? "page-next" : "page-back");
      if (button) button.click();
    }, { passive: true });

    app.addEventListener("touchcancel", function () {
      var reader = readerEl();
      start = null;
      settleReader(reader);
    }, { passive: true });
  }

  function renderRead(course, id, page) {
    course = resolveRead(course, id);
    var current = book(course);
    var chapter = chapterById(course, id);
    if (!current || !chapter) {
      document.getElementById("app").innerHTML = '<div class="sheet"><p>That page is not in this book.</p><p><a class="back-pill" href="' + coverHash(course) + '">← Back to Chapters</a></p></div>';
      return;
    }
    var list = chapters(course);
    var total = chapter.pages.length + 1;
    if (!isFinite(page) || page < 0) page = 0;
    if (page > total - 1) page = total - 1;
    var onPractice = page === chapter.pages.length;
    document.title = chapter.title + " · " + current.title;
    var dots = "";
    for (var i = 0; i < total; i++) {
      dots += '<span class="dot' + (i === page ? " on" : "") + (i === total - 1 ? " quiz-dot" : "") + '"></span>';
    }
    var body = onPractice ? '<div id="practice-mount"></div>' : infoHtml(chapter.pages[page]);
    var backLabel = page === 0 ? "← Back to Chapters" : "Back";
    var nextLabel = onPractice ? (chapter.number === list.length ? "The end" : "Next chapter") : (page === chapter.pages.length - 1 ? "Practice" : "Next");
    document.getElementById("app").innerHTML =
      '<article class="reader">' +
        '<div class="course-nav">' +
          '<a class="back-pill" href="' + coverHash(course) + '">← Back to Chapters</a>' +
          '<span class="nav-meta">' + chapter.number + " of " + list.length + "</span>" +
        "</div>" +
        body +
        '<div class="dots" aria-hidden="true">' + dots + "</div>" +
        '<div class="turn">' +
          '<button type="button" class="turn-btn" id="page-back">' + backLabel + "</button>" +
          '<button type="button" class="turn-btn next" id="page-next">' + nextLabel + "</button>" +
        "</div></article>";
    if (onPractice) paintPractice(chapter);
    document.getElementById("page-back").addEventListener("click", function () {
      location.hash = page === 0 ? coverHash(course) : readHash(course, chapter.id, page - 1);
    });
    document.getElementById("page-next").addEventListener("click", function () {
      if (!onPractice) {
        location.hash = readHash(course, chapter.id, page + 1);
        return;
      }
      var next = list[chapter.number];
      location.hash = next ? readHash(course, next.id, 0) : coverHash(course);
    });
    bindReaderSwipe();
  }

  function infoHtml(item) {
    var line = item.text;
    if (item.scene === "ob-last") {
      line = "An order block is the last opposite candle before a strong push. Big buyers stepped in heavily at that candle and often leave unfilled orders there. If price returns to that zone, buyers may defend it again and push price back up.";
    }
    return (
      '<h1 class="term-title">' + escapeHtml(item.term) + "</h1>" +
      sceneHtml(item.scene) +
      '<p class="page-line">' + escapeHtml(line) + "</p>"
    );
  }

  function choicePicked(value) {
    return value === 0 || value > 0;
  }

  function practiceHtml(chapter) {
    if (chapter.quiz && chapter.quiz.length > 1) return practiceManyHtml(chapter);
    var question = chapter.quiz[0];
    var saved = (state.progress.quiz[chapter.id] || {}).choice;
    var picked = choicePicked(saved) ? saved : null;
    return practiceOneHtml(chapter, question, picked, "Quick practice");
  }

  function practiceOneHtml(chapter, question, picked, kicker) {
    var buttons = question.answers.map(function (answer, index) {
      var cls = "choice";
      if (picked !== null) {
        if (index === question.correct_index) cls += " correct";
        else if (index === picked) cls += " wrong";
      }
      return '<button type="button" class="' + cls + '" data-choice="' + index + '"' + (picked !== null ? " disabled" : "") + ">" + escapeHtml(answer) + "</button>";
    }).join("");
    return (
      '<p class="practice-kicker">' + escapeHtml(kicker) + "</p>" +
      sceneHtml(question.scene || chapter.pages[0].scene) +
      '<div class="quiz" id="quiz">' +
        '<p class="question">' + escapeHtml(question.question) + "</p>" +
        '<div class="choices">' + buttons + "</div>" +
        '<div id="quiz-feedback" aria-live="polite">' + (picked !== null ? feedbackHtml(question, picked) : "") + "</div>" +
      "</div>"
    );
  }

  function manyState(chapter) {
    var saved = state.progress.quiz[chapter.id];
    var choices = saved && Array.isArray(saved.choices) ? saved.choices.slice() : [];
    var index = saved && saved.index ? saved.index : 0;
    if (index < 0) index = 0;
    if (index > chapter.quiz.length - 1) index = chapter.quiz.length - 1;
    return {
      choices: choices,
      index: index,
      done: !!(saved && saved.done),
      score: saved ? saved.score : 0,
      total: chapter.quiz.length
    };
  }

  function correctCount(chapter, choices) {
    var n = 0;
    chapter.quiz.forEach(function (question, index) {
      if (choices[index] === question.correct_index) n += 1;
    });
    return n;
  }

  function scoreNote(score, total) {
    if (score === total) return "You got every picture. Nice work. You can try again any time.";
    if (score * 2 >= total) return "That is a real start. The ones you missed are worth another look.";
    return "Missing some is normal. Look at the pictures again, then try once more.";
  }

  function practiceManyHtml(chapter) {
    var saved = manyState(chapter);
    if (saved.done) {
      var score = correctCount(chapter, saved.choices);
      return (
        '<p class="practice-kicker">Your score</p>' +
        '<p class="question" id="quiz-score">' + score + " of " + chapter.quiz.length + "</p>" +
        '<p class="page-line">' + escapeHtml(scoreNote(score, chapter.quiz.length)) + "</p>" +
        '<div class="quiz-actions"><button type="button" class="turn-btn next" id="quiz-retry">Try again</button></div>'
      );
    }
    var question = chapter.quiz[saved.index];
    var picked = choicePicked(saved.choices[saved.index]) ? saved.choices[saved.index] : null;
    var soFar = correctCount(chapter, saved.choices);
    var kicker = "Question " + (saved.index + 1) + " of " + chapter.quiz.length;
    if (saved.choices.length) kicker += " · " + soFar + " correct so far";
    var html = practiceOneHtml(chapter, question, picked, kicker);
    if (picked !== null) {
      var nextLabel = saved.index === chapter.quiz.length - 1 ? "See your score" : "Next question";
      html += '<div class="quiz-actions">' +
        '<button type="button" class="turn-btn" id="quiz-retry">Start over</button>' +
        '<button type="button" class="turn-btn next" id="quiz-next">' + nextLabel + "</button>" +
      "</div>";
    }
    return html;
  }

  function paintPractice(chapter) {
    var mount = document.getElementById("practice-mount");
    if (!mount) return;
    mount.innerHTML = practiceHtml(chapter);
    bindPractice(chapter);
  }

  function feedbackHtml(question, choice) {
    var ok = choice === question.correct_index;
    var note = ok ? "Yes!" : "Not this one.";
    var extra = ok ? '<div class="confetti" aria-hidden="true">★ ★ ★</div>' : "";
    return extra + '<div class="feedback ' + (ok ? "ok" : "no") + '"><strong>' + note + "</strong> " + escapeHtml(question.explanation) + "</div>";
  }

  function bindPractice(chapter) {
    if (chapter.quiz && chapter.quiz.length > 1) {
      bindPracticeMany(chapter);
      return;
    }
    var root = document.getElementById("quiz");
    if (!root) return;
    root.addEventListener("click", function (event) {
      var button = event.target.closest("[data-choice]");
      if (!button || button.disabled) return;
      var choice = Number(button.getAttribute("data-choice"));
      var question = chapter.quiz[0];
      state.progress.quiz[chapter.id] = { choice: choice };
      if (state.progress.completed.indexOf(chapter.id) === -1) state.progress.completed.push(chapter.id);
      saveProgress();
      Array.prototype.forEach.call(root.querySelectorAll(".choice"), function (node) {
        node.disabled = true;
        var index = Number(node.getAttribute("data-choice"));
        if (index === question.correct_index) node.classList.add("correct");
        if (index === choice && choice !== question.correct_index) node.classList.add("wrong");
      });
      document.getElementById("quiz-feedback").innerHTML = feedbackHtml(question, choice);
    });
  }

  function writeMany(chapter, saved) {
    state.progress.quiz[chapter.id] = {
      choices: saved.choices,
      index: saved.index,
      done: !!saved.done,
      score: saved.score,
      total: saved.total || chapter.quiz.length
    };
    saveProgress();
  }

  function bindPracticeMany(chapter) {
    var root = document.getElementById("quiz");
    if (root) {
      root.addEventListener("click", function (event) {
        var button = event.target.closest("[data-choice]");
        if (!button || button.disabled) return;
        var saved = manyState(chapter);
        if (choicePicked(saved.choices[saved.index])) return;
        saved.choices[saved.index] = Number(button.getAttribute("data-choice"));
        saved.done = false;
        writeMany(chapter, saved);
        paintPractice(chapter);
      });
    }
    var next = document.getElementById("quiz-next");
    if (next) {
      next.addEventListener("click", function () {
        var saved = manyState(chapter);
        if (saved.index >= chapter.quiz.length - 1) {
          saved.done = true;
          saved.score = correctCount(chapter, saved.choices);
          saved.total = chapter.quiz.length;
          if (state.progress.completed.indexOf(chapter.id) === -1) state.progress.completed.push(chapter.id);
        } else {
          saved.index += 1;
        }
        writeMany(chapter, saved);
        paintPractice(chapter);
      });
    }
    var retry = document.getElementById("quiz-retry");
    if (retry) {
      retry.addEventListener("click", function () {
        state.progress.quiz[chapter.id] = { choices: [], index: 0, done: false, score: 0, total: chapter.quiz.length };
        saveProgress();
        paintPractice(chapter);
      });
    }
  }

  function allTerms(course) {
    var list = [];
    chapters(course).forEach(function (chapter) {
      (chapter.terms || []).forEach(function (item) {
        list.push({
          term: item.term,
          definition: item.definition,
          example: item.example || "",
          category: item.category,
          icon: item.icon,
        });
      });
    });
    list.sort(function (a, b) { return a.term.localeCompare(b.term); });
    return list;
  }

  function renderGlossary(course) {
    var current = book(course);
    if (!current) {
      document.title = "Picture Dictionary · Trading Academy";
      document.getElementById("app").innerHTML =
        '<div class="sheet"><p>That picture book could not be loaded.</p><p><a href="#/">All courses</a></p></div>';
      return;
    }
    document.title = "Picture Dictionary · " + current.title;
    glossaryUi = { q: "", category: "all" };
    var terms = allTerms(course);
    var categories = [];
    terms.forEach(function (item) {
      if (categories.indexOf(item.category) === -1) categories.push(item.category);
    });
    var chips = '<button type="button" class="chip" data-category="all" aria-pressed="true">All</button>' +
      categories.map(function (name) {
        return '<button type="button" class="chip" data-category="' + escapeHtml(name) + '" aria-pressed="false">' + escapeHtml(name) + "</button>";
      }).join("");
    var hint = course === "tools"
      ? "Try RSI, volume, VWAP…"
      : (course === "ict"
        ? "Try FVG, liquidity, order block…"
        : (course === "grimes" ? "Try pivot, leg, pullback…" : "Try price, bull, tick…"));
    document.getElementById("app").innerHTML =
      '<div class="page-intro">' +
        '<p class="crumb"><a href="#/">Courses</a> · <a href="' + coverHash(course) + '">' + escapeHtml(current.title) + "</a></p>" +
        "<h1>Picture Dictionary</h1>" +
        '<p class="lede">Each card is one word, one little picture, and one sentence.</p>' +
      "</div>" +
      '<div class="toolbar">' +
        '<label for="glossary-search" class="unit-label">Search</label>' +
        '<input class="search" id="glossary-search" type="search" placeholder="' + escapeHtml(hint) + '">' +
        '<div class="filters" id="glossary-categories">' + chips + "</div>" +
      "</div>" +
      '<div class="dict-grid" id="glossary-list"></div>';
    paintGlossary(terms);
    document.getElementById("glossary-search").addEventListener("input", function (event) {
      glossaryUi.q = event.target.value;
      paintGlossary(terms);
    });
    document.getElementById("glossary-categories").addEventListener("click", function (event) {
      var chip = event.target.closest("[data-category]");
      if (!chip) return;
      glossaryUi.category = chip.getAttribute("data-category");
      Array.prototype.forEach.call(document.querySelectorAll("#glossary-categories .chip"), function (node) {
        node.setAttribute("aria-pressed", node === chip ? "true" : "false");
      });
      paintGlossary(terms);
    });
  }

  function paintGlossary(terms) {
    var q = glossaryUi.q.trim().toLowerCase();
    var shown = terms.filter(function (item) {
      if (glossaryUi.category !== "all" && item.category !== glossaryUi.category) return false;
      if (!q) return true;
      return (item.term + " " + item.definition).toLowerCase().indexOf(q) !== -1;
    });
    var html = shown.length ? shown.map(function (item) {
      return (
        '<article class="dict-card">' +
          icon(item.icon) +
          "<h2>" + escapeHtml(item.term) + "</h2>" +
          "<p>" + escapeHtml(item.definition) + "</p>" +
        "</article>"
      );
    }).join("") : '<p class="empty">No words match.</p>';
    document.getElementById("glossary-list").innerHTML = html;
  }

  function navName(route) {
    if (route.name === "shelf") return "home";
    if (route.name === "glossary") return "glossary";
    if (route.name === "progress") return "progress";
    if (route.course === "tools") return "tools";
    if (route.course === "ict") return "ict";
    if (route.course === "grimes") return "grimes";
    return "words";
  }

  function syncGlossaryLink(route) {
    var link = document.querySelector('[data-nav="glossary"]');
    if (!link) return;
    link.setAttribute("href", glossaryHash(route.course || "words"));
  }

  function syncChapterMenu(route) {
    var item = document.getElementById("chapters-item");
    var panel = document.getElementById("chapters-panel");
    var btn = document.getElementById("chapters-btn");
    if (!item || !panel || !btn) return;
    var show = route.course && (route.name === "home" || route.name === "read" || route.name === "glossary");
    var list = show ? chapters(route.course) : [];
    if (!show || !list.length) {
      item.hidden = true;
      panel.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      btn.removeAttribute("aria-label");
      panel.innerHTML = "";
      return;
    }
    item.hidden = false;
    btn.setAttribute("aria-label", "Chapters in " + courseTitle(route.course));
    panel.innerHTML = list.map(function (chapter) {
      var here = route.name === "read" && route.id === chapter.id;
      return (
        '<a href="' + readHash(route.course, chapter.id, 0) + '"' + (here ? ' aria-current="page"' : "") + ">" +
          '<span class="ch-num">' + chapter.number + "</span>" +
          "<span>" + escapeHtml(chapter.title) + "</span>" +
          (isDone(chapter.id) ? '<span class="ch-done">Done</span>' : "") +
        "</a>"
      );
    }).join("");
  }

  function syncCoursesSection(route) {
    var btn = document.getElementById("courses-btn");
    if (!btn) return;
    var onCourses = route.name === "shelf" || route.name === "home" || route.name === "read";
    btn.classList.toggle("is-section", onCourses);
  }

  function render() {
    if (!COURSE_ORDER.some(function (key) { return state.books[key]; })) return;
    var route = parseRoute();
    if (route.name === "read") route.course = resolveRead(route.course, route.id);
    markNav(navName(route));
    syncGlossaryLink(route);
    syncChapterMenu(route);
    syncCoursesSection(route);
    if (route.name === "shelf") renderShelf();
    else if (route.name === "glossary") renderGlossary(route.course);
    else if (route.name === "progress") renderProgress();
    else if (route.name === "read") renderRead(route.course, route.id, route.page);
    else renderHome(route.course);
    window.scrollTo(0, 0);
  }

  function initMenu() {
    if (window.__tscNavBound) return;
    var toggle = document.getElementById("nav-toggle");
    var menu = document.getElementById("site-menu");
    var backdrop = document.getElementById("nav-backdrop");
    var label = document.getElementById("nav-toggle-label");
    if (!toggle || !menu) return;
    var pairs = [
      ["courses-btn", "courses-panel"],
      ["chapters-btn", "chapters-panel"],
      ["more-btn", "more-panel"]
    ];
    var mq = window.matchMedia("(max-width: 880px)");

    function mobile() { return mq.matches; }

    function setExpanded(btn, open) {
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      var panel = document.getElementById(btn.getAttribute("aria-controls"));
      if (panel) panel.hidden = !open;
    }

    function closeDropdowns(exceptId) {
      pairs.forEach(function (pair) {
        if (pair[0] === exceptId) return;
        var btn = document.getElementById(pair[0]);
        if (btn) setExpanded(btn, false);
      });
    }

    function menuOpen() { return document.body.classList.contains("nav-open"); }

    function applyMobileHidden() {
      if (mobile() && !menuOpen()) {
        menu.setAttribute("inert", "");
        menu.setAttribute("aria-hidden", "true");
      } else {
        menu.removeAttribute("inert");
        menu.removeAttribute("aria-hidden");
      }
    }

    function openMobile() {
      document.body.classList.add("nav-open");
      toggle.setAttribute("aria-expanded", "true");
      if (label) label.textContent = "Close menu";
      if (backdrop) backdrop.hidden = false;
      applyMobileHidden();
      var first = menu.querySelector("button, a");
      if (first) first.focus();
    }

    function closeMobile(focusToggle) {
      document.body.classList.remove("nav-open");
      toggle.setAttribute("aria-expanded", "false");
      if (label) label.textContent = "Open menu";
      if (backdrop) backdrop.hidden = true;
      closeDropdowns();
      applyMobileHidden();
      if (focusToggle) toggle.focus();
    }

    toggle.addEventListener("click", function () {
      if (menuOpen()) closeMobile(false);
      else openMobile();
    });
    if (backdrop) backdrop.addEventListener("click", function () { closeMobile(true); });

    pairs.forEach(function (pair) {
      var btn = document.getElementById(pair[0]);
      var panel = document.getElementById(pair[1]);
      if (!btn || !panel) return;
      btn.addEventListener("click", function () {
        var open = btn.getAttribute("aria-expanded") === "true";
        closeDropdowns(pair[0]);
        setExpanded(btn, !open);
      });
      btn.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowDown" && event.key !== "Enter" && event.key !== " ") return;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          closeDropdowns(pair[0]);
          setExpanded(btn, true);
          var first = panel.querySelector("a, button");
          if (first) first.focus();
        }
      });
      panel.addEventListener("keydown", function (event) {
        var items = Array.prototype.filter.call(panel.querySelectorAll("a, button"), function (el) {
          return !el.closest("[hidden]");
        });
        var index = Array.prototype.indexOf.call(items, document.activeElement);
        if (event.key === "ArrowDown") {
          event.preventDefault();
          if (items.length) items[(index + 1) % items.length].focus();
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          if (index <= 0) btn.focus();
          else items[index - 1].focus();
        } else if (event.key === "Home") {
          event.preventDefault();
          if (items[0]) items[0].focus();
        } else if (event.key === "End") {
          event.preventDefault();
          if (items.length) items[items.length - 1].focus();
        }
      });
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      var openBtn = null;
      pairs.forEach(function (pair) {
        var btn = document.getElementById(pair[0]);
        if (btn && btn.getAttribute("aria-expanded") === "true") openBtn = btn;
      });
      if (openBtn) {
        event.preventDefault();
        setExpanded(openBtn, false);
        openBtn.focus();
        return;
      }
      if (mobile() && menuOpen()) {
        event.preventDefault();
        closeMobile(true);
      }
    });

    document.addEventListener("click", function (event) {
      if (event.target.closest(".topbar") || event.target.closest("#nav-backdrop")) return;
      closeDropdowns();
    });

    document.addEventListener("focusin", function (event) {
      if (event.target.closest(".menu-item")) return;
      closeDropdowns();
    });

    menu.addEventListener("click", function (event) {
      if (event.target.closest("a") && mobile()) closeMobile(false);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Tab" || !mobile() || !menuOpen()) return;
      var brand = document.querySelector(".brand");
      var nodes = [brand, toggle].concat(Array.prototype.slice.call(menu.querySelectorAll("a, button")));
      var visible = nodes.filter(function (el) {
        return el && !el.closest("[hidden]") && !el.hasAttribute("disabled");
      });
      if (!visible.length) return;
      var first = visible[0];
      var last = visible[visible.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    window.addEventListener("hashchange", function () {
      closeDropdowns();
      if (menuOpen()) closeMobile(false);
    });

    function onModeChange() {
      if (!mobile()) {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
        if (label) label.textContent = "Open menu";
        if (backdrop) backdrop.hidden = true;
      }
      applyMobileHidden();
    }
    if (mq.addEventListener) mq.addEventListener("change", onModeChange);
    else if (mq.addListener) mq.addListener(onModeChange);
    applyMobileHidden();
  }

  initMenu();

  function takeBook(course, data) {
    if (!data || !Array.isArray(data.chapters)) return;
    data.chapters.sort(function (a, b) { return a.number - b.number; });
    state.books[course] = data;
  }

  fetch(BOOK_URL)
    .then(function (res) {
      if (!res.ok) throw new Error("missing book");
      return res.json();
    })
    .then(function (words) {
      takeBook("words", words);
      return fetch(TOOLS_URL).then(function (res) {
        if (!res.ok) throw new Error("missing tools");
        return res.json();
      }).catch(function () { return null; });
    })
    .then(function (tools) {
      takeBook("tools", tools);
      return fetch(ICT_URL).then(function (res) {
        if (!res.ok) throw new Error("missing ict");
        return res.json();
      }).catch(function () { return null; });
    })
    .then(function (ict) {
      takeBook("ict", ict);
      return fetch(GRIMES_URL).then(function (res) {
        if (!res.ok) throw new Error("missing grimes");
        return res.json();
      }).catch(function () { return null; });
    })
    .then(function (grimes) {
      takeBook("grimes", grimes);
      render();
      window.addEventListener("hashchange", render);
    })
    .catch(function () {
      document.getElementById("app").innerHTML = '<div class="sheet"><p>The picture book could not be loaded.</p></div>';
    });
})();
