/* Trading Academy picture books. Pictures and short lines only.
   Trading Words stays on #/read/<id>/<page> and #/glossary.
   Indicators stay on #/tools. ICT Concepts stays on #/ict.
   Price Action stays on #/grimes.
   Grimes: Deep Dive stays on #/deep.
   Grimes Advanced stays on #/advanced. A book with parts uses a part list.
   A #/read/<id> link still opens the chapter wherever it lives.
   My Progress stays on #/progress.
   Progress for every course stays in localStorage on this device. */
(function () {
  "use strict";

  var STORAGE_KEY = "tsc-trading-academy-v1";
  var BOOK_URL = "book.json";
  var TOOLS_URL = "indicators.json";
  var ICT_URL = "ict.json";
  var LAB_URL = "price-action-lab.json";
  var GRIMES_URL = "grimes.json?v=2";
  var DEEP_URL = "grimes-deep.json";
  var ADVANCED_URL = "grimes-advanced.json?v=2";

  var state = { books: {}, progress: loadProgress() };
  var glossaryUi = { q: "", category: "all" };
  var COURSE_ORDER = ["words", "tools", "ict", "lab", "grimes", "deep", "advanced"];
  var COURSE_INFO = {
    words: { level: "Beginner", scene: "market", hash: "#/words" },
    tools: { level: "Level 2", scene: "clue-card", hash: "#/tools" },
    ict: { level: "Level 3", scene: "ict-name", hash: "#/ict" },
    lab: { level: "Game companion", scene: "pal-study-impulseUp", hash: "#/lab" },
    grimes: { level: "Beginner", scene: "gm-pivot", hash: "#/grimes" },
    deep: { level: "Intermediate", scene: "gm2-expectancy", hash: "#/deep" },
    advanced: { level: "Advanced", scene: "ga-forces", hash: "#/advanced" }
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
    if (parts[0] === "lab") {
      if (parts[1] === "glossary") return { name: "glossary", course: "lab" };
      if (parts[1] === "read" && parts[2]) {
        return { name: "read", course: "lab", id: decodeURIComponent(parts[2]), page: Number(parts[3] || 0) };
      }
      return { name: "home", course: "lab" };
    }
    if (parts[0] === "grimes") {
      if (parts[1] === "glossary") return { name: "glossary", course: "grimes" };
      if (parts[1] === "read" && parts[2]) {
        return { name: "read", course: "grimes", id: decodeURIComponent(parts[2]), page: Number(parts[3] || 0) };
      }
      return { name: "home", course: "grimes" };
    }
    if (parts[0] === "deep") {
      if (parts[1] === "glossary") return { name: "glossary", course: "deep" };
      if (parts[1] === "read" && parts[2]) {
        return { name: "read", course: "deep", id: decodeURIComponent(parts[2]), page: Number(parts[3] || 0) };
      }
      return { name: "home", course: "deep" };
    }
    if (parts[0] === "advanced") {
      if (parts[1] === "glossary") return { name: "glossary", course: "advanced" };
      if (parts[1] === "read" && parts[2]) {
        return { name: "read", course: "advanced", id: decodeURIComponent(parts[2]), page: Number(parts[3] || 0) };
      }
      return { name: "home", course: "advanced" };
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
    if (course === "lab") return "#/lab";
    if (course === "grimes") return "#/grimes";
    if (course === "deep") return "#/deep";
    if (course === "advanced") return "#/advanced";
    return "#/words";
  }

  function glossaryHash(course) {
    if (course === "tools") return "#/tools/glossary";
    if (course === "ict") return "#/ict/glossary";
    if (course === "lab") return "#/lab/glossary";
    if (course === "grimes") return "#/grimes/glossary";
    if (course === "deep") return "#/deep/glossary";
    if (course === "advanced") return "#/advanced/glossary";
    return "#/glossary";
  }

  function readHash(course, id, page) {
    var slug = encodeURIComponent(id) + "/" + page;
    if (course === "tools") return "#/tools/read/" + slug;
    if (course === "ict") return "#/ict/read/" + slug;
    if (course === "lab") return "#/lab/read/" + slug;
    if (course === "grimes") return "#/grimes/read/" + slug;
    if (course === "deep") return "#/deep/read/" + slug;
    if (course === "advanced") return "#/advanced/read/" + slug;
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

  var PA_HEAD = 12;

  function paUnit(x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    return { ux: dx / len, uy: dy / len, len: len };
  }

  function paHead(x, y, ux, uy, cls) {
    var bx = x - ux * PA_HEAD;
    var by = y - uy * PA_HEAD;
    var aw = 6.5;
    var points = x + "," + y + " " + (bx - uy * aw) + "," + (by + ux * aw) + " " + (bx + uy * aw) + "," + (by - ux * aw);
    return '<polygon points="' + points + '" class="pa-head ' + cls + '"/>';
  }

  function paLeg(x1, y1, x2, y2, cls) {
    var u = paUnit(x1, y1, x2, y2);
    var inset = Math.min(PA_HEAD, u.len * 0.45);
    return paPath([[x1, y1], [x2 - u.ux * inset, y2 - u.uy * inset]], cls) + paHead(x2, y2, u.ux, u.uy, cls);
  }

  function paSkip(points, cls, gap) {
    var u = paUnit(points[0][0], points[0][1], points[1][0], points[1][1]);
    var g = Math.min(gap, Math.max(6, u.len - 8));
    var next = [[points[0][0] + u.ux * g, points[0][1] + u.uy * g]];
    for (var i = 1; i < points.length; i++) next.push(points[i]);
    return paPath(next, cls);
  }

  function paOpenHead(x, y, ux, uy, cls) {
    var ah = 11;
    var aw = 5.5;
    var bx = x - ux * ah;
    var by = y - uy * ah;
    return '<path d="M' + (bx - uy * aw) + " " + (by + ux * aw) + " L" + x + " " + y + " L" + (bx + uy * aw) + " " + (by - ux * aw) + '" class="pa-path thin ' + cls + '"/>';
  }

  function paNib(x, y, ux, uy, cls) {
    var ah = 8;
    var aw = 4;
    var bx = x - ux * ah;
    var by = y - uy * ah;
    var points = x + "," + y + " " + (bx - uy * aw) + "," + (by + ux * aw) + " " + (bx + uy * aw) + "," + (by - ux * aw);
    return '<polygon points="' + points + '" class="pa-head ' + cls + '"/>';
  }

  function paProjectLabel(x, y, ux, uy, label, tone, fromX, fromY) {
    var width = 98;
    var len = Math.sqrt((x - fromX) * (x - fromX) + (y - fromY) * (y - fromY));
    var ly = Math.min(fromY, y) - 16;
    if (ly < 16) ly = Math.max(fromY, y) + 18;
    var lx;
    var anchor;
    if (len >= 110 && x - width > fromX + 20) {
      lx = x - 2;
      anchor = "end";
    } else {
      lx = fromX + 22;
      anchor = "start";
      if (lx + width > 634) {
        lx = 630;
        anchor = "end";
      }
    }
    if (ly > 248) ly = Math.min(fromY, y) - 14;
    return paText(lx, ly, label, tone, 12, anchor);
  }

  function paProject(points, cls, label) {
    var n = points.length;
    var from = points[n - 2];
    var tip = points[n - 1];
    var u = paUnit(from[0], from[1], tip[0], tip[1]);
    var head = 11;
    var su = paUnit(points[0][0], points[0][1], points[1][0], points[1][1]);
    var gap = Math.min(18, Math.max(8, su.len - head - 10));
    var pts = [[points[0][0] + su.ux * gap, points[0][1] + su.uy * gap]];
    for (var i = 1; i < n - 1; i++) pts.push(points[i]);
    pts.push([tip[0] - u.ux * head, tip[1] - u.uy * head]);
    var tone = ((cls || "up").split(" ")[0]) || "up";
    var note = label == null ? "Potential move" : label;
    var html = paPath(pts, cls + " dash") + paOpenHead(tip[0], tip[1], u.ux, u.uy, tone);
    if (note) html += paProjectLabel(tip[0], tip[1], u.ux, u.uy, note, tone, from[0], from[1]);
    return html;
  }

  function paPointAt(tagX, tagY, tagW, label, tone, tx, ty) {
    var cx = tagX + tagW / 2;
    var cy = tagY + 12;
    var u = paUnit(cx, cy, tx, ty);
    var halfW = tagW / 2 + 3;
    var halfH = 14;
    var edge = Math.min(
      Math.abs(u.ux) > 0.05 ? halfW / Math.abs(u.ux) : 999,
      Math.abs(u.uy) > 0.05 ? halfH / Math.abs(u.uy) : 999
    );
    var sx = cx + u.ux * edge;
    var sy = cy + u.uy * edge;
    var ex = tx - u.ux * 8;
    var ey = ty - u.uy * 8;
    var shaft = paPath([[sx, sy], [ex - u.ux * 8, ey - u.uy * 8]], tone + " thin");
    return paTag(tagX, tagY, tagW, label, tone) + shaft + paNib(ex, ey, u.ux, u.uy, tone);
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

  function paCandle(x, high, open, close, low) {
    var rising = close <= open;
    var cls = rising ? "up" : "down";
    var top = Math.min(open, close);
    var height = Math.max(8, Math.abs(close - open));
    return '<line x1="' + x + '" y1="' + high + '" x2="' + x + '" y2="' + low + '" class="pa-path pa-wick ' + cls + '"/>' +
      '<rect x="' + (x - 7) + '" y="' + top + '" width="14" height="' + height + '" rx="2" class="pa-fill ' + cls + '"/>';
  }

  function quizLegPicture(caption, size) {
    return paFrame(
      paLeg(56, 210, 200, 78, "up") +
      paLeg(200, 78, 330, 156, "down") +
      paLeg(330, 156, 560, 52, "up") +
      paBadge(118, 128, "A", "up") +
      paBadge(268, 96, "B", "down") +
      paBadge(460, 150, "C", "up") +
      paText(320, 276, caption, "muted", size || 15),
      caption
    );
  }

  function paHeadFrom(x1, y1, x2, y2, cls) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    return paHead(x2, y2, dx / len, dy / len, cls);
  }

  function amdRows(rows) {
    var html = "";
    for (var i = 0; i < rows.length; i++) {
      html += candle(rows[i][0], rows[i][1], rows[i][2], rows[i][3], rows[i][4]);
    }
    return html;
  }

  function amdChart(phase) {
    var ink = "#1b2230";
    var muted = "#6d6458";
    var gold = "#8d6a32";
    var boxX = 32;
    var boxY = 108;
    var boxW = 300;
    var boxH = 98;
    var boxLow = boxY + boxH;
    var accum = [
      [68, 130, 176, 148, 200],
      [112, 114, 144, 172, 186],
      [156, 136, 180, 150, 198],
      [200, 116, 140, 168, 182],
      [244, 132, 178, 146, 202],
      [288, 118, 148, 174, 188]
    ];
    var sweep = [404, 148, 160, 224, 248];
    var snap = [476, 134, 220, 144, 228];
    var dist = [
      [520, 78, 168, 94, 184],
      [566, 56, 108, 68, 124],
      [610, 46, 84, 56, 100]
    ];
    var early = phase === "distrib" ? "0.78" : "1";
    var lineEnd = phase === "accum" ? (boxX + boxW) : 628;
    var parts = [];
    parts.push('<rect x="' + boxX + '" y="' + boxY + '" width="' + boxW + '" height="' + boxH + '" rx="12" fill="#efe6cf" stroke="#c4a15a" stroke-width="2.5" opacity="' + early + '"/>');
    parts.push('<line x1="' + boxX + '" y1="' + boxY + '" x2="' + lineEnd + '" y2="' + boxY + '" stroke="' + gold + '" stroke-width="2" stroke-dasharray="6 5"/>');
    parts.push('<line x1="' + boxX + '" y1="' + boxLow + '" x2="' + lineEnd + '" y2="' + boxLow + '" stroke="' + gold + '" stroke-width="2" stroke-dasharray="6 5"/>');
    parts.push('<g opacity="' + early + '">' + amdRows(accum) + "</g>");
    if (phase === "accum") {
      parts.push(text(180, 78, "Range high", ink, 16));
      parts.push(text(180, 240, "Range low", ink, 16));
      parts.push(text(180, 276, "Liquidity at both edges", muted, 15));
    } else if (phase === "manip") {
      parts.push(candle(sweep[0], sweep[1], sweep[2], sweep[3], sweep[4]));
      parts.push(candle(snap[0], snap[1], snap[2], snap[3], snap[4]));
      parts.push(text(150, 78, "Range high", ink, 15));
      parts.push(text(130, 240, "Range low", muted, 14));
      parts.push(text(500, 46, "Judas swing", "#b94a3c", 16));
      parts.push(text(404, 284, "Stops", "#b94a3c", 14));
      parts.push(text(568, 168, "Back inside", "#1c7c66", 14));
    } else {
      parts.push('<g opacity="0.78">' + candle(sweep[0], sweep[1], sweep[2], sweep[3], sweep[4]) + candle(snap[0], snap[1], snap[2], snap[3], snap[4]) + "</g>");
      parts.push(amdRows(dist));
      parts.push('<circle cx="174" cy="64" r="13" fill="#1b2230"/>');
      parts.push(text(174, 69, "A", "#fff", 14));
      parts.push('<circle cx="430" cy="64" r="13" fill="#b8862c"/>');
      parts.push(text(430, 69, "M", "#fff", 14));
      parts.push(text(548, 284, "Distribution — the real run", "#1c7c66", 13));
    }
    var label = phase === "accum"
      ? "Alternating green and red candles inside a tight range, with wicks at the high and the low."
      : (phase === "manip"
        ? "The same accumulation range, then a sweep below the low that snaps back inside."
        : "The accumulation range and manipulation sweep, then strong green candles breaking above the range high.");
    return frame(parts.join(""), label);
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
        '<path d="M108 128 C78 118 48 96 42 64 L56 50 C64 82 92 102 124 114 Z" fill="#1c7c66"/>' +
        '<path d="M192 128 C222 118 252 96 258 64 L244 50 C236 82 208 102 176 114 Z" fill="#1c7c66"/>' +
        '<path d="M114 120 L98 152 L106 170 L122 174 L122 204 L178 204 L178 174 L194 170 L202 152 L186 120 Q150 104 114 120 Z" fill="#1c7c66"/>' +
        '<path d="M122 168 H178 L186 182 L174 204 H126 L114 182 Z" fill="#145c4c"/>' +
        '<circle cx="130" cy="146" r="5.5" fill="#0c3a32"/>' +
        '<circle cx="170" cy="146" r="5.5" fill="#0c3a32"/>' +
        '<ellipse cx="138" cy="186" rx="6" ry="4.5" fill="#0c3a32"/>' +
        '<ellipse cx="162" cy="186" rx="6" ry="4.5" fill="#0c3a32"/>' +
        '<path d="M292 176 V80" stroke="#e6b450" stroke-width="10"/>' +
        '<path d="M292 44 L316 92 H268 Z" fill="#e6b450"/>' +
        text(190, 262, "Bull · UP", "#1c7c66", 24) +
        '<circle cx="412" cy="64" r="24" fill="#b94a3c"/>' +
        '<circle cx="498" cy="64" r="24" fill="#b94a3c"/>' +
        '<circle cx="412" cy="66" r="12" fill="#7a2e28"/>' +
        '<circle cx="498" cy="66" r="12" fill="#7a2e28"/>' +
        '<circle cx="455" cy="132" r="64" fill="#b94a3c"/>' +
        '<ellipse cx="455" cy="154" rx="30" ry="22" fill="#e0897c"/>' +
        '<ellipse cx="455" cy="146" rx="11" ry="8" fill="#5c221c"/>' +
        '<circle cx="432" cy="120" r="5.5" fill="#3a1412"/>' +
        '<circle cx="478" cy="120" r="5.5" fill="#3a1412"/>' +
        '<path d="M590 40 V156" stroke="#e6b450" stroke-width="10"/>' +
        '<path d="M590 196 L614 148 H566 Z" fill="#e6b450"/>' +
        text(470, 262, "Bear · DOWN", "#b94a3c", 24),
        "A bull head with upward horns beside an up arrow, and a bear head with round ears beside a down arrow."
      );
    },
    "long": function () {
      return frame(
        '<circle cx="220" cy="150" r="60" fill="#1c7c66"/>' +
        '<path d="M380 200 V96" stroke="#1c7c66" stroke-width="12"/>' +
        '<path d="M380 70 L420 120 H340 Z" fill="#1c7c66"/>' +
        text(380, 250, "Want UP", "#1c7c66", 32),
        "A long trade wants the price to go up."
      );
    },
    "short": function () {
      return frame(
        '<circle cx="220" cy="130" r="60" fill="#b94a3c"/>' +
        '<path d="M380 70 V184" stroke="#b94a3c" stroke-width="12"/>' +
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
        '<path d="M80 220 L200 160 L300 180 L420 90 L528 54" fill="none" stroke="#1c7c66" stroke-width="10"/>' +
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
        '<path d="M150 200 V92" stroke="#1c7c66" stroke-width="14" stroke-linecap="round"/>' +
        '<path d="M150 70 L192 118 H108 Z" fill="#1c7c66"/>' +
        text(150, 246, "Up", "#1c7c66", 26) +
        '<path d="M490 78 V186" stroke="#b94a3c" stroke-width="14" stroke-linecap="round"/>' +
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
        '<path d="M200 90 Q250 40 292 66" fill="none" stroke="#b8862c" stroke-width="4"/>' +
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
      return amdChart("accum");
    },
    "manip-poke": function () {
      return amdChart("manip");
    },
    "distrib-run": function () {
      return amdChart("distrib");
    },
    "daily-guess": function () {
      return frame(
        '<path d="M180 210 V82" stroke="#1c7c66" stroke-width="14" stroke-linecap="round"/>' +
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
        '<rect x="28" y="36" width="268" height="176" rx="18" fill="#b94a3c"/>' +
        text(162, 78, "Step 1", "#f6d0cb", 16) +
        text(162, 118, "Set the stop", "#fff", 26) +
        text(162, 156, "and dollar risk", "#fff", 22) +
        '<path d="M308 124 H348" stroke="#1b2230" stroke-width="6"/>' +
        '<path d="M336 110 L362 124 L336 138" fill="#1b2230"/>' +
        '<rect x="372" y="52" width="240" height="144" rx="18" fill="#1c7c66"/>' +
        text(492, 92, "Step 2", "#d7efe8", 16) +
        text(492, 128, "Then size", "#fff", 24) +
        text(492, 162, "and target", "#fff", 22) +
        text(320, 258, "No clear stop? Skip the trade.", "#1b2230", 18),
        "Step 1 is set the stop and the dollar risk. Step 2 is size the trade and pick a target."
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
        '<circle cx="72" cy="78" r="18" fill="#1c7c66"/>' +
        '<path d="M62 78 L70 88 L86 66" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' +
        text(360, 86, "Historical backtesting", "#1b2230", 24) +
        '<circle cx="72" cy="158" r="18" fill="#1c7c66"/>' +
        '<path d="M62 158 L70 168 L86 146" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' +
        text(328, 166, "Deliberate practice", "#1b2230", 24) +
        '<circle cx="72" cy="238" r="18" fill="#b94a3c"/>' +
        '<path d="M60 226 L84 250 M84 226 L60 250" stroke="#fff" stroke-width="4" stroke-linecap="round"/>' +
        text(372, 246, "Automatic buy/sell signal", "#b94a3c", 22),
        "Checks for historical backtesting and deliberate practice, and an X for an automatic buy or sell signal."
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
        '<rect x="168" y="86" width="112" height="72" rx="12" class="pa-soft-down"/>' +
        paLeg(48, 214, 176, 86, "up") +
        paLeg(176, 86, 278, 150, "down") +
        paLeg(278, 150, 470, 72, "up") +
        paSkip([[470, 72], [575, 118]], "down thin", 8) +
        paDot(176, 86, "up") +
        paDot(278, 150, "down") +
        paDot(470, 72, "up") +
        paText(118, 36, "Impulse leg", "up", 15) +
        paText(310, 36, "Pullback leg", "down", 15) +
        paText(500, 36, "Impulse leg", "up", 15) +
        paText(320, 258, "Both are trend legs", "ink", 16) +
        paText(320, 284, "Strong with the trend. Shorter and weaker against it.", "muted", 14),
        "Impulse and pullback are both trend legs. The impulse is the strong leg with the trend. The pullback is the shorter, weaker leg against it."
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
        '<path d="M320 48 V248" class="pa-path thin muted"/>' +
        '<rect x="28" y="108" width="210" height="92" rx="10" class="pa-zone"/>' +
        '<rect x="340" y="108" width="276" height="92" rx="10" class="pa-zone"/>' +
        paText(150, 28, "Breakout", "up", 16) +
        paText(478, 28, "Failed breakout", "down", 16) +
        paPath([[44, 168], [90, 122], [136, 182], [182, 128], [214, 160]], "ink") +
        paLeg(214, 160, 292, 58, "up") +
        paPath([[360, 174], [408, 138], [452, 178], [488, 152]], "ink") +
        paPath([[488, 152], [540, 64]], "up") +
        paLeg(540, 64, 596, 166, "down") +
        paText(150, 276, "Leaves and stays out", "up", 14) +
        paText(490, 276, "Snaps back inside", "down", 14),
        "One price path leaves a box and stays out. The other breaks up, then snaps down to the right, back inside the box."
      );
    },
    "gm-failure": function () {
      return paFrame(
        '<rect x="268" y="164" width="110" height="70" rx="8" class="pa-soft-down"/>' +
        paH(48, 560, 156, "gold dash") +
        paPath([[52, 118], [140, 78], [220, 132]], "ink") +
        paLeg(220, 132, 340, 222, "down") +
        '<path d="M340 222 Q470 130 594 58" class="pa-path up"/>' +
        paHeadFrom(470, 130, 604, 52, "up") +
        paDot(340, 222, "down") +
        paText(96, 188, "Support", "gold", 15) +
        paText(400, 256, "Poke", "down", 15) +
        paText(430, 78, "Snaps back", "up", 15) +
        paText(320, 286, "A quick trap, then a reverse", "muted", 14),
        "Price pokes below support and reverses in one continuous move, with the arrow at the end."
      );
    },
    "gm-anti": function () {
      return paFrame(
        paPath([[48, 64], [118, 118], [186, 82], [258, 146], [328, 112]], "down") +
        paLeg(328, 112, 400, 206, "down") +
        paLeg(400, 206, 500, 96, "up") +
        paLeg(500, 96, 562, 150, "gold") +
        paProject([[562, 150], [612, 112]], "up thin") +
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
        paSkip([[470, 32], [548, 96], [608, 148]], "down", 12) +
        '<circle cx="470" cy="32" r="16" class="pa-ring down"/>' +
        paText(200, 252, "Normal pushes", "muted", 14) +
        paText(330, 48, "2× leg", "down", 15) +
        paText(560, 220, "Climax", "down", 16) +
        paText(400, 282, "About 2× a normal leg", "muted", 14),
        "A steady climb, then one spike about twice a normal leg, far above the channel, then a turn down."
      );
    },
    "gm-measure": function () {
      return paFrame(
        paH(36, 560, 124, "gold") +
        paH(36, 560, 206, "gold") +
        paCandle(78, 156, 188, 164, 198) +
        paCandle(124, 150, 190, 162, 200) +
        paCandle(170, 154, 186, 166, 198) +
        paCandle(220, 148, 192, 160, 202) +
        paCandle(270, 152, 184, 164, 198) +
        paCandle(320, 150, 190, 166, 200) +
        paText(190, 96, "Normal legs", "ink", 15) +
        paText(190, 242, "1× height", "muted", 14) +
        paCandle(470, 48, 190, 70, 198) +
        paCandle(530, 86, 100, 132, 156) +
        paText(590, 58, "2×+", "down", 16) +
        paText(120, 274, "Height or ATR", "muted", 13) +
        paText(292, 274, "Slope", "muted", 13) +
        paText(470, 274, "Bar range", "muted", 13),
        "Normal legs stay inside the channel. One push about twice as tall spikes outside."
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
        paSkip([[292, 46], [346, 70], [398, 48], [446, 68]], "gold", 12) +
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
        paProject([[540, 46], [600, 72]], "up thin") +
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
        paProject([[530, 220], [600, 196]], "down thin", "") +
        paText(620, 248, "Potential move", "down", 12, "end") +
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
        paProject([[500, 40], [590, 64]], "up thin") +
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
        paProject([[400, 92], [575, 44]], "up thin") +
        paDot(276, 158, "down") +
        paH(188, 360, 186, "down dash") +
        paTag(196, 198, 64, "Stop", "down") +
        paPointAt(292, 78, 64, "Enter", "up", 276, 158) +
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
        paProject([[400, 62], [560, 40]], "up thin") +
        paTag(64, 224, 64, "Stop", "down") +
        paDot(360, 104, "up") +
        paPointAt(392, 128, 64, "Enter", "up", 360, 104) +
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
        paProject([[430, 96], [575, 48]], "up thin") +
        paDot(318, 214, "down") +
        paH(250, 380, 240, "down dash") +
        paTag(250, 250, 64, "Stop", "down") +
        paPointAt(386, 164, 64, "Enter", "up", 318, 214) +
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
        paPointAt(428, 142, 64, "Enter", "up", 515, 146) +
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
    "gm-quiz-intro": function () {
      return quizLegPicture("Sample setup: impulse (A), pullback (B), continuation (C)", 14);
    },
    "gm-q-legs": function () {
      return quizLegPicture("A and C push up. B steps down.", 15);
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
    "gm2-random": function () {
      return paFrame(
        paPath([[36, 148], [78, 96], [118, 176], [162, 88], [206, 168], [250, 112], [294, 184], [338, 104], [382, 160], [426, 124], [470, 178], [514, 108], [558, 156], [600, 132]], "muted") +
        paText(320, 40, "No memory", "ink", 18) +
        paText(320, 268, "Each step is a coin flip", "muted", 15),
        "A jagged random-walk path with no trend."
      );
    },
    "gm2-pattern-noise": function () {
      var html = "";
      var names = ["Noise", "Noise", "Noise", "Maybe", "Noise"];
      var ok = [false, false, false, true, false];
      for (var i = 0; i < names.length; i++) {
        var x = 28 + i * 122;
        html += '<rect x="' + x + '" y="78" width="108" height="72" rx="12" class="' + (ok[i] ? "pa-soft-up" : "pa-zone") + '"/>';
        html += ok[i]
          ? '<path d="M' + (x + 40) + ' 118 L' + (x + 52) + ' 132 L' + (x + 74) + ' 100" fill="none" class="pa-path up"/>'
          : '<path d="M' + (x + 40) + ' 104 L' + (x + 68) + ' 132 M' + (x + 68) + ' 104 L' + (x + 40) + ' 132" class="pa-path down"/>';
        html += paText(x + 54, 178, names[i], ok[i] ? "up" : "muted", 14);
      }
      return paFrame(
        html + paText(320, 40, "Most shapes fail a fair test", "ink", 16) +
        paText(320, 268, "One maybe. The rest are noise.", "muted", 15),
        "Five pattern cards. Four are marked noise and one is only a maybe."
      );
    },
    "gm2-expectancy": function () {
      return paFrame(
        paText(320, 72, "40%  ×  $200   =   $80", "up", 22) +
        paText(320, 124, "60%  ×  $100   =   $60", "down", 22) +
        paText(320, 190, "Expectancy  +$20", "ink", 26) +
        paText(320, 228, "per trade", "up", 16) +
        paText(320, 276, "Win% × avg win  −  loss% × avg loss", "muted", 15),
        "Expectancy shown as 40 percent of 200 minus 60 percent of 100, a gain of 20."
      );
    },
    "gm2-sample": function () {
      return paFrame(
        '<path d="M320 56 V236" class="pa-path thin muted"/>' +
        paText(160, 40, "10 trades", "down", 16) +
        paText(480, 40, "300 trades", "up", 16) +
        paPath([[36, 150], [70, 80], [110, 200], [150, 70], [190, 190], [230, 120], [280, 170]], "down") +
        paH(350, 610, 140, "gold dash") +
        paPath([[350, 190], [400, 160], [450, 150], [500, 144], [550, 140], [600, 138]], "up") +
        paText(160, 258, "Luck still dominates", "down", 14) +
        paText(480, 258, "Settles near the edge", "up", 14),
        "A wild short sample beside a long sample that settles on the edge line."
      );
    },
    "gm2-regimes": function () {
      var names = ["Accumulation", "Markup", "Distribution", "Markdown"];
      var fills = ["pa-zone", "pa-soft-up", "pa-gold-soft", "pa-soft-down"];
      var html = "";
      for (var i = 0; i < names.length; i++) {
        var x = 16 + i * 156;
        html += '<rect x="' + x + '" y="108" width="144" height="78" rx="12" class="' + fills[i] + '"/>';
        html += paText(x + 72, 153, names[i], "ink", 13);
      }
      return paFrame(
        html +
        paText(168, 86, "Spring", "up", 14) +
        paText(480, 86, "Upthrust", "down", 14) +
        paText(320, 40, "Four regimes", "ink", 16) +
        paText(320, 250, "The trade changes at the turn", "muted", 15),
        "Four regime cards with spring and upthrust marked on the turns between them."
      );
    },
    "gm2-spring": function () {
      return paFrame(
        paH(80, 520, 168, "gold dash") +
        paPath([[40, 56], [100, 140], [150, 150], [210, 158]], "down") +
        paLeg(210, 158, 300, 236, "down") +
        paLeg(300, 236, 600, 70, "up") +
        paText(140, 40, "After the drop", "muted", 14) +
        paText(150, 200, "Support", "gold", 14) +
        paText(250, 272, "Spring", "down", 15) +
        paText(490, 40, "Markup", "up", 16),
        "Price pokes under support and snaps back up into markup."
      );
    },
    "gm2-upthrust": function () {
      return paFrame(
        paH(80, 500, 108, "gold dash") +
        paPath([[40, 210], [110, 160], [170, 190], [230, 150], [290, 168]], "ink") +
        paLeg(290, 168, 370, 48, "up") +
        paLeg(370, 48, 540, 210, "down") +
        paText(150, 88, "Resistance", "gold", 14) +
        paText(210, 40, "Upthrust", "down", 16) +
        paText(540, 260, "Markdown", "down", 16),
        "Price pokes above resistance and fails, then markdown begins."
      );
    },
    "gm2-climax-turn": function () {
      return paFrame(
        '<path d="M320 52 V240" class="pa-path thin muted"/>' +
        paText(160, 36, "Buying climax", "down", 15) +
        paText(480, 36, "Selling climax", "up", 15) +
        paPath([[36, 200], [90, 160], [140, 172], [190, 140]], "up") +
        paLeg(190, 140, 250, 72, "down") +
        paSkip([[250, 72], [300, 160]], "down", 12) +
        paPath([[348, 90], [400, 140], [450, 120], [490, 168]], "down") +
        paLeg(490, 168, 545, 228, "down") +
        paSkip([[545, 228], [608, 150]], "up", 12) +
        paText(160, 272, "Fails at the highs", "muted", 13) +
        paText(480, 272, "Fails at the lows", "muted", 13),
        "A buying climax fails at the highs. A selling climax fails at the lows."
      );
    },
    "gm2-abc": function () {
      return paFrame(
        paH(36, 430, 196, "gold dash") +
        paLeg(40, 210, 130, 64, "up") +
        paLeg(130, 64, 210, 150, "down") +
        paLeg(210, 150, 290, 96, "up") +
        paLeg(290, 96, 370, 156, "down") +
        paLeg(370, 156, 500, 48, "up") +
        paText(168, 176, "A", "down", 14) +
        paText(250, 78, "B", "up", 14) +
        paText(400, 180, "C", "down", 14) +
        paText(80, 228, "Prior low", "gold", 13) +
        paText(430, 272, "C holds above that low", "ink", 15),
        "A two-leg pullback whose second leg stays above the prior swing low."
      );
    },
    "gm2-abc-fail": function () {
      return paFrame(
        paH(36, 430, 160, "gold dash") +
        paLeg(40, 200, 130, 60, "up") +
        paLeg(130, 60, 210, 140, "down") +
        paLeg(210, 140, 290, 90, "up") +
        paLeg(290, 90, 390, 230, "down") +
        paText(175, 200, "A", "down", 14) +
        paText(250, 74, "B", "up", 14) +
        paText(360, 250, "C", "down", 14) +
        paText(78, 236, "Prior low", "gold", 13) +
        paText(430, 272, "C breaks the swing", "down", 15),
        "The second pullback leg breaks the prior swing low, so the pause is over."
      );
    },
    "gm2-anti-shift": function () {
      return paFrame(
        paPath([[40, 52], [100, 120], [160, 78], [230, 160]], "down") +
        paH(150, 300, 78, "gold dash") +
        paLeg(230, 160, 360, 40, "up") +
        paLeg(360, 40, 450, 112, "gold") +
        paProject([[450, 112], [590, 40]], "up thin") +
        paText(110, 230, "Old trend", "down", 14) +
        paText(500, 150, "Anti", "gold", 16) +
        paText(250, 40, "Break", "up", 14) +
        paText(360, 272, "First pause after the break", "muted", 14),
        "A rally breaks the old trend, and the first pullback is the anti."
      );
    },
    "gm2-anti-wait": function () {
      return paFrame(
        '<path d="M320 48 V240" class="pa-path thin muted"/>' +
        paText(160, 36, "Dip in the old trend", "down", 14) +
        paText(480, 36, "After the break", "up", 14) +
        paPath([[40, 70], [90, 120], [140, 90], [190, 140], [230, 110]], "down") +
        paLeg(230, 110, 290, 180, "down") +
        '<circle cx="250" cy="150" r="16" class="pa-ring down"/>' +
        paPath([[350, 170], [410, 90], [470, 150]], "up") +
        paLeg(470, 150, 530, 100, "gold") +
        paProject([[530, 100], [610, 56]], "up thin", "") +
        paText(630, 136, "Potential move", "up", 12, "end") +
        paText(160, 270, "Not an anti", "down", 15) +
        paText(500, 270, "Anti", "gold", 15),
        "A dip inside the old trend beside the first pause after a real break."
      );
    },
    "gm2-trapped": function () {
      return paFrame(
        paH(40, 420, 108, "gold dash") +
        paPath([[48, 190], [110, 150], [170, 176], [230, 132], [290, 156]], "ink") +
        paLeg(290, 156, 370, 58, "up") +
        paLeg(370, 58, 530, 200, "down") +
        paText(180, 40, "Major high", "gold", 15) +
        paText(500, 78, "Buyers", "up", 14) +
        paText(520, 250, "Trapped", "down", 16),
        "Buyers of a break above a major high get trapped when price falls back."
      );
    },
    "gm2-major": function () {
      return paFrame(
        '<path d="M320 48 V240" class="pa-path thin muted"/>' +
        paText(160, 36, "Major high", "ink", 15) +
        paText(480, 36, "Middle of noise", "muted", 15) +
        paH(36, 290, 120, "gold dash") +
        paPath([[48, 190], [100, 150], [160, 176], [210, 140]], "ink") +
        paLeg(210, 140, 250, 78, "down") +
        paLeg(250, 78, 300, 190, "down") +
        paPath([[350, 150], [390, 120], [430, 170], [470, 110], [510, 160], [550, 100], [600, 150]], "muted") +
        paText(160, 270, "The failure matters", "up", 14) +
        paText(480, 270, "Skip the poke", "muted", 14),
        "A failure at a major high beside a meaningless poke in noise."
      );
    },
    "gm2-real-trap": function () {
      return paFrame(
        '<path d="M320 48 V240" class="pa-path thin muted"/>' +
        '<rect x="28" y="120" width="200" height="80" rx="10" class="pa-zone"/>' +
        '<rect x="360" y="120" width="200" height="80" rx="10" class="pa-zone"/>' +
        paText(150, 36, "Real breakout", "up", 15) +
        paText(490, 36, "Trap", "down", 15) +
        paCandle(70, 150, 180, 164, 190) +
        paCandle(120, 146, 176, 158, 188) +
        paCandle(180, 70, 168, 88, 176) +
        paCandle(240, 52, 100, 64, 120) +
        paCandle(400, 150, 178, 162, 190) +
        paCandle(450, 146, 174, 160, 186) +
        paCandle(510, 64, 150, 168, 196) +
        paCandle(560, 150, 150, 172, 188) +
        paText(150, 270, "Closes out and continues", "up", 13) +
        paText(490, 270, "Closes back inside", "down", 13),
        "A breakout that closes outside and continues, beside a poke that closes back inside."
      );
    },
    "gm2-close-back": function () {
      return paFrame(
        '<path d="M320 48 V240" class="pa-path thin muted"/>' +
        paH(36, 290, 120, "gold dash") +
        paH(350, 610, 120, "gold dash") +
        paText(160, 36, "Wick only", "muted", 16) +
        paText(480, 36, "Close back inside", "down", 15) +
        paCandle(120, 70, 150, 160, 190) +
        paCandle(200, 100, 148, 168, 186) +
        paCandle(430, 64, 150, 168, 196) +
        paCandle(510, 108, 170, 140, 188) +
        paText(160, 270, "Not a failure yet", "muted", 14) +
        paText(480, 270, "Now it is a failure", "down", 14),
        "A wick through a level beside a candle that closes back inside."
      );
    },
    "gm2-squeeze": function () {
      return paFrame(
        paCandle(70, 120, 150, 168, 190) +
        paCandle(120, 128, 156, 170, 186) +
        paCandle(170, 140, 158, 166, 176) +
        paCandle(220, 146, 158, 164, 172) +
        paCandle(270, 150, 158, 164, 170) +
        paCandle(360, 48, 168, 70, 190) +
        paCandle(430, 36, 90, 52, 120) +
        paText(170, 40, "Compression", "muted", 16) +
        paText(430, 230, "Expansion", "up", 16) +
        paText(320, 276, "Small bars, then a wide move", "ink", 15),
        "A coil of shrinking candles, then a wide expansion."
      );
    },
    "gm2-atr": function () {
      return paFrame(
        paCandle(120, 70, 120, 150, 200) +
        paCandle(200, 90, 130, 160, 190) +
        paCandle(280, 80, 140, 170, 200) +
        '<path d="M360 80 V200" class="pa-path gold"/>' +
        '<path d="M348 80 H372 M348 200 H372" class="pa-path gold"/>' +
        paText(450, 110, "ATR", "gold", 22) +
        paText(450, 146, "typical bar", "gold", 14) +
        paText(200, 40, "Recent bars", "ink", 16) +
        paText(320, 268, "Inside one ATR is ordinary noise", "muted", 15),
        "Three bars beside a bracket marking average true range."
      );
    },
    "gm2-atr-stop": function () {
      return paFrame(
        '<rect x="80" y="108" width="360" height="70" rx="8" class="pa-gold-soft"/>' +
        paCandle(160, 90, 130, 150, 168) +
        paCandle(230, 100, 140, 160, 172) +
        paCandle(300, 86, 136, 156, 170) +
        paH(60, 500, 210, "down") +
        paText(250, 78, "Noise, about 1 ATR", "gold", 15) +
        paText(430, 204, "Stop", "down", 16) +
        paText(320, 268, "Outside the setup and outside the noise", "muted", 14),
        "Candles inside a noise band, with the stop line below that band."
      );
    },
    "gm2-keltner": function () {
      return paFrame(
        paPath([[40, 90], [600, 90]], "gold thin") +
        paPath([[40, 150], [600, 150]], "ink thin") +
        paPath([[40, 210], [600, 210]], "gold thin") +
        paCandle(100, 120, 160, 140, 190) +
        paCandle(170, 110, 168, 136, 188) +
        paCandle(250, 100, 156, 130, 180) +
        paCandle(360, 28, 120, 48, 150) +
        paText(120, 40, "Channel", "gold", 15) +
        paText(500, 48, "Do not chase", "down", 16) +
        paText(320, 268, "Far outside the band, the edge is gone", "muted", 14),
        "Candles inside Keltner bands and one candle stretched far above them."
      );
    },
    "gm2-fraction": function () {
      return paFrame(
        paText(320, 40, "Risk $100 either way", "ink", 16) +
        '<rect x="48" y="78" width="250" height="140" rx="14" class="pa-zone"/>' +
        '<rect x="342" y="78" width="250" height="140" rx="14" class="pa-zone"/>' +
        paText(173, 118, "Stop $2 away", "ink", 16) +
        paText(173, 158, "50 shares", "up", 22) +
        paText(173, 192, "still $100", "muted", 14) +
        paText(467, 118, "Stop $4 away", "ink", 16) +
        paText(467, 158, "25 shares", "down", 22) +
        paText(467, 192, "still $100", "muted", 14) +
        paText(320, 268, "Wider stop, smaller size", "ink", 16),
        "The same dollar risk with a tight stop and a wide stop."
      );
    },
    "gm2-size-order": function () {
      return paFrame(
        '<rect x="36" y="70" width="250" height="140" rx="16" class="pa-soft-down"/>' +
        paText(161, 112, "1", "down", 28) +
        paText(161, 152, "Place the stop", "ink", 18) +
        paText(161, 180, "outside ATR noise", "muted", 14) +
        '<path d="M300 140 H336" class="pa-path ink"/>' +
        paHeadFrom(300, 140, 348, 140, "ink") +
        '<rect x="360" y="70" width="240" height="140" rx="16" class="pa-soft-up"/>' +
        paText(480, 112, "2", "up", 28) +
        paText(480, 152, "Then size it", "ink", 18) +
        paText(480, 180, "to the dollar risk", "muted", 14) +
        paText(320, 268, "Stop first. Size second.", "ink", 16),
        "Step one places the stop outside noise. Step two sizes the trade to the dollar risk."
      );
    },
    "gm2-scale": function () {
      return paFrame(
        '<path d="M320 48 V230" class="pa-path thin muted"/>' +
        paText(160, 40, "All-out", "ink", 16) +
        paText(480, 40, "Scale out", "ink", 16) +
        '<rect x="90" y="90" width="48" height="120" rx="6" class="pa-fill up"/>' +
        paText(114, 230, "+2R or −1R", "up", 14) +
        '<rect x="400" y="120" width="40" height="70" rx="6" class="pa-fill up"/>' +
        '<rect x="460" y="70" width="40" height="120" rx="6" class="pa-fill up"/>' +
        paText(420, 210, "Half", "muted", 13) +
        paText(575, 110, "Runner", "up", 14) +
        paText(160, 270, "Full target or full stop", "muted", 13) +
        paText(480, 270, "Locks part of the win", "muted", 13),
        "One full exit beside a scale-out that banks half and leaves a runner."
      );
    },
    "gm2-drawdown": function () {
      return paFrame(
        paText(120, 70, "$10,000", "ink", 16) +
        '<rect x="80" y="84" width="80" height="130" rx="8" class="pa-fill up"/>' +
        paLeg(200, 100, 300, 190, "down") +
        paText(280, 230, "−50%", "down", 18) +
        '<rect x="340" y="150" width="70" height="64" rx="8" class="pa-fill down"/>' +
        paText(375, 140, "$5,000", "down", 14) +
        paLeg(450, 190, 560, 84, "up") +
        paText(540, 60, "+100%", "up", 18) +
        paText(320, 276, "Half off needs a double to recover", "ink", 15),
        "Equity falls by half, and the climb back is a 100 percent gain."
      );
    },
    "gm2-mae": function () {
      return paFrame(
        paPath([[80, 120], [180, 120], [260, 200], [400, 80], [560, 100]], "ink") +
        paDot(180, 120, "ink") +
        paDot(260, 200, "down") +
        paH(180, 260, 200, "down") +
        paText(120, 100, "Entry", "ink", 14) +
        paText(300, 230, "MAE", "down", 16) +
        paText(480, 64, "Exit", "up", 14) +
        paText(320, 276, "Worst open loss from the entry", "muted", 15),
        "A trade dips against the entry, marked MAE, then recovers."
      );
    },
    "gm2-mfe": function () {
      return paFrame(
        paPath([[80, 180], [180, 180], [340, 60], [480, 120], [580, 110]], "ink") +
        paDot(180, 180, "ink") +
        paDot(340, 60, "up") +
        paH(180, 340, 60, "up") +
        paText(120, 168, "Entry", "ink", 14) +
        paText(250, 44, "MFE", "up", 16) +
        paText(520, 96, "Exit", "muted", 14) +
        paText(320, 268, "Best open profit before the exit", "muted", 15),
        "A trade runs in favor, marked MFE, then pulls back to the exit."
      );
    },
    "gm2-cloud": function () {
      var dots = "";
      var wins = [[80, 150], [120, 140], [160, 160], [200, 130], [240, 155], [90, 170], [150, 145], [210, 165]];
      var losses = [[360, 120], [420, 90], [480, 150], [540, 70], [400, 180], [500, 110], [560, 160]];
      for (var i = 0; i < wins.length; i++) dots += paDot(wins[i][0], wins[i][1], "up");
      for (var j = 0; j < losses.length; j++) dots += paDot(losses[j][0], losses[j][1], "down");
      return paFrame(
        '<path d="M60 220 H600" class="pa-path thin muted"/>' +
        paText(360, 248, "MAE  →", "muted", 14) +
        dots +
        paText(140, 40, "Winners", "up", 16) +
        paText(500, 40, "Deep losers", "down", 16) +
        paText(140, 100, "Small MAE", "up", 13),
        "Winners cluster at a small adverse excursion. Deep adverse trades are the losses."
      );
    },
    "gm2-nofit": function () {
      return paFrame(
        paDot(120, 150, "up") +
        paDot(180, 170, "up") +
        paDot(150, 130, "up") +
        paDot(220, 160, "down") +
        paDot(260, 140, "up") +
        '<circle cx="430" cy="120" r="22" class="pa-ring down"/>' +
        paDot(430, 120, "down") +
        paText(170, 40, "Many trades", "ink", 16) +
        paText(470, 40, "One perfect low", "down", 15) +
        paText(170, 250, "Move the rule when these agree", "muted", 13) +
        paText(470, 250, "Curve-fitting", "down", 15),
        "A cloud of trades beside one circled point that would overfit a stop."
      );
    },
  };
  var advancedScenes = gaScenes();
  Object.keys(advancedScenes).forEach(function (key) { SCENES[key] = advancedScenes[key]; });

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

  function labChart(name) {
    var scene = /^pal-(study|quiz)-(\w+)$/.exec(name || "");
    var game = window.PriceActionPatterns;
    if (!scene || !game || !Object.prototype.hasOwnProperty.call(game.patterns, scene[2])) return "";
    var study = scene[1] === "study";
    var key = scene[2];
    var seed = Array.from(name).reduce(function (value, letter) {
      return (Math.imul(value, 31) + letter.charCodeAt(0)) >>> 0;
    }, 17);
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    var level = game.levels.findIndex(function (item) { return item.keys.indexOf(key) >= 0; });
    var chart = game.buildChart(key, level, random);
    var low = Math.min.apply(null, chart.candles.map(function (bar) { return bar.low; }));
    var high = Math.max.apply(null, chart.candles.map(function (bar) { return bar.high; }));
    var step = 600 / chart.candles.length;
    var width = Math.max(2, step * 0.72);
    function x(index) { return 20 + step * (index + 0.5); }
    function y(price) { return 220 - (price - low) * 194 / (high - low || 1); }
    var bars = chart.candles.map(function (bar, index) {
      var center = x(index);
      var top = Math.min(y(bar.open), y(bar.close));
      var height = Math.max(1, Math.abs(y(bar.open) - y(bar.close)));
      var color = bar.close >= bar.open ? "#369681" : "#d0646b";
      return '<path d="M' + center + ' ' + y(bar.high) + ' V' + y(bar.low) + '" stroke="' + color + '" stroke-width="1.5"/>' +
        '<rect x="' + (center - width / 2) + '" y="' + top + '" width="' + width + '" height="' + height + '" fill="' + color + '"/>';
    }).join("");
    var marks = study ? chart.marks.map(function (point) {
      return '<circle cx="' + x(point.bar) + '" cy="' + y(point.price) + '" r="4" fill="#e6b450" stroke="#493608"/>';
    }).join("") : "";
    var description = study ? game.patterns[key].explanation + " Gold dots mark key turns in this example." : "Unlabeled candlestick chart for the practice question.";
    return '<svg viewBox="0 0 640 246" role="img" aria-label="' + escapeHtml(description) + '">' +
      '<rect width="640" height="246" rx="10" fill="var(--surface, #161d24)"/>' +
      '<path d="M20 52H620 M20 100H620 M20 148H620 M20 196H620" stroke="var(--line, #394653)"/>' +
      bars + marks + "</svg>";
  }

  function sceneHtml(name) {
    var draw = SCENES[name] || SCENES.market;
    return '<div class="stage" data-scene="' + escapeHtml(name) + '">' + (labChart(name) || draw()) + "</div>";
  }

  function sceneThumb(name) {
    var draw = SCENES[name] || SCENES.market;
    var html = (labChart(name) || draw()).replace('role="img"', 'aria-hidden="true" focusable="false"');
    return '<div class="thumb" aria-hidden="true">' + html + "</div>";
  }

  function courseTitle(key) {
    var current = book(key);
    if (current && current.title) return current.title;
    if (key === "tools") return "Indicators & Tools";
    if (key === "ict") return "ICT Concepts";
    if (key === "lab") return "Price Action Lab";
    if (key === "grimes") return "Price Action";
    if (key === "deep") return "Grimes: Deep Dive";
    if (key === "advanced") return "Grimes Advanced";
    return "Trading Words";
  }

  function isPartCourse(course) {
    var current = book(course);
    return !!(current && (current.unit === "part" || (Array.isArray(current.parts) && current.parts.length)));
  }

  function unitPlural(course) {
    return isPartCourse(course) ? "parts" : "chapters";
  }

  function unitSingular(course) {
    return isPartCourse(course) ? "part" : "chapter";
  }

  function backUnitsLabel(course) {
    return isPartCourse(course) ? "← Back to Parts" : "← Back to Chapters";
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
    var countLabel = total === 1 ? ("1 " + unitSingular(key)) : (total + " " + unitPlural(key));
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
      '<p class="lede">Six picture books. Pick a course. Look at the picture. Read the line.</p></div>' +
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
    var partCourse = isPartCourse(course);
    document.title = current.title + " · Trading Academy";
    var tiles = chapters(course).map(function (chapter) {
      var scene = (chapter.pages[0] && chapter.pages[0].scene) || "market";
      var stateLabel = isDone(chapter.id) ? "Done" : ((partCourse ? "Part " : "Chapter ") + chapter.number);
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
    var ledeTail = partCourse
      ? " Open a part. Look at the picture. Read the line."
      : " Look at the picture. Read the line. Tap Next.";
    document.getElementById("app").innerHTML =
      '<div class="page-intro">' +
        '<div class="course-nav">' +
          '<a class="back-pill" href="#/">← Back to Courses</a>' +
          '<a class="nav-side" href="' + glossaryHash(course) + '">Picture Dictionary</a>' +
        "</div>" +
        '<span class="level">' + escapeHtml(info.level) + "</span>" +
        "<h1>" + escapeHtml(current.title) + "</h1>" +
        '<p class="lede">' + escapeHtml(current.subtitle) + ledeTail + "</p>" +
        '<p class="card-meta">' + escapeHtml(done + " of " + total + " " + unitPlural(course) + " done") + "</p>" +
        progressBar(current.title + " progress", done, total) +
        quizScoreLine(course) +
        (course === "lab" ? '<p><a class="back-pill" href="../games/">Play the Price Action game</a></p>' : "") +
      "</div>" +
      '<div class="' + (partCourse ? "chapter-grid part-grid" : "chapter-grid") + '">' + tiles + "</div>";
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
      var meta = total ? (done + " of " + total + " " + unitPlural(key)) : "Not loaded";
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
      document.getElementById("app").innerHTML = '<div class="sheet"><p>That page is not in this book.</p><p><a class="back-pill" href="' + coverHash(course) + '">' + backUnitsLabel(course) + "</a></p></div>";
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
    var backLabel = page === 0 ? backUnitsLabel(course) : "Back";
    var lastLesson = !onPractice && page === chapter.pages.length - 1;
    var introItem = lastLesson ? chapter.pages[page] : null;
    var introName = introItem ? ((introItem.term || "") + " " + (chapter.title || "")) : "";
    var quizIntro = lastLesson && chapter.quiz && chapter.quiz.length > 1 &&
      (/quiz/i.test(introName) || chapter.pages.length === 1);
    var nextLabel = onPractice ? (chapter.number === list.length ? "The end" : ("Next " + unitSingular(course))) : (quizIntro ? "Start Quiz" : (lastLesson ? "Practice" : "Next"));
    document.getElementById("app").innerHTML =
      '<article class="reader' + (isPartCourse(course) ? " part-reader" : "") + '">' +
        '<div class="course-nav">' +
          '<a class="back-pill" href="' + coverHash(course) + '">' + backUnitsLabel(course) + "</a>" +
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
      '<p class="page-line">' + escapeHtml(line) + "</p>" +
      (item.scene && item.scene.indexOf("ga-") === 0 && item.example ? '<p class="page-line lesson-example">' + escapeHtml(item.example) + "</p>" : "")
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
        : (course === "grimes"
          ? "Try pivot, leg, pullback…"
          : (course === "deep"
            ? "Try expectancy, ATR, MAE…"
            : (course === "advanced" ? "Try expectancy, pullback, anti…" : "Try price, bull, tick…"))));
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
    if (route.course === "deep") return "deep";
    if (route.course === "advanced") return "advanced";
    return "words";
  }

  function syncGlossaryLink(route) {
    var link = document.querySelector('[data-nav="glossary"]');
    if (!link) return;
    link.setAttribute("href", glossaryHash(route.course || "words"));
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
    if (!data) return;
    if (Array.isArray(data.parts) && data.parts.length) {
      data.unit = "part";
      if (!Array.isArray(data.chapters) || !data.chapters.length) data.chapters = data.parts;
    }
    if (!Array.isArray(data.chapters)) return;
    data.chapters.sort(function (a, b) { return a.number - b.number; });
    state.books[course] = data;
  }

  var BOOK_FILES = {
    words: BOOK_URL,
    tools: TOOLS_URL,
    ict: ICT_URL,
    lab: LAB_URL,
    grimes: GRIMES_URL,
    deep: DEEP_URL,
    advanced: ADVANCED_URL
  };

  function loadBook(course) {
    return fetch(BOOK_FILES[course]).then(function (res) {
      if (!res.ok) throw new Error("missing " + course);
      return res.json();
    }).then(function (data) {
      takeBook(course, data);
      return data;
    });
  }

  var routeNow = parseRoute();
  markNav(navName(routeNow));
  syncCoursesSection(routeNow);
  var firstBook = routeNow.course && BOOK_FILES[routeNow.course] ? routeNow.course : "words";
  var booksShown = false;
  function showBooks() {
    if (!COURSE_ORDER.some(function (key) { return state.books[key]; })) return;
    if (!booksShown) {
      booksShown = true;
      window.addEventListener("hashchange", render);
    }
    render();
  }
  Promise.all(COURSE_ORDER.map(function (key) {
    return loadBook(key).then(function () {
      if (key === firstBook || key === "words") showBooks();
    }).catch(function () { return null; });
  })).then(function () {
    if (!booksShown) throw new Error("missing book");
    showBooks();
  }).catch(function () {
    document.getElementById("app").innerHTML = '<div class="sheet"><p>The picture book could not be loaded.</p></div>';
  });
  function gaScenes() {
    function py(price) { return Math.round(236 - (price - 100) * 4); }
    function ry(price) { return Math.round(236 - (price - 48) * 16); }
    function cont() {
      return paPath([[52, py(100)], [128, py(112)], [190, py(108)], [292, py(120)], [368, py(114)]], "ink") +
        paDot(128, py(112), "up") + paDot(190, py(108), "down") + paDot(292, py(120), "up") + paDot(368, py(114), "down");
    }
    function zone(x, y, w, h) {
      return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="12" class="pa-zone"/>';
    }
    function soft(x, y, w, h, cls) {
      return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="10" class="' + cls + '"/>';
    }

    return {
      "ga-noise": function () {
        return paFrame(
          paPath([[32, 168], [68, 112], [104, 196], [146, 96], [188, 188], [230, 128], [274, 204], [318, 88], [362, 176], [408, 120], [452, 198], [496, 136], [540, 184], [608, 148]], "muted") +
          paPath([[40, 196], [600, 156]], "gold thin dash") +
          paText(320, 42, "Mostly noise", "ink", 18) +
          paText(320, 274, "A small drift is not a forecast", "muted", 14),
          "A jagged noise path with only a slight upward drift."
        );
      },
      "ga-forces": function () {
        return paFrame(
          paPath([[36, 36], [36, 250], [316, 250]], "thin muted") +
          paH(52, 280, 156, "gold") +
          paPath([[70, 210], [120, 168], [168, 78]], "ink") +
          paLeg(168, 78, 124, 148, "gold") +
          paText(168, 46, "Mean reversion", "gold", 15) +
          paText(160, 236, "Range", "muted", 14) +
          paLeg(360, 214, 560, 78, "up") +
          paText(470, 52, "Momentum", "up", 16) +
          paText(470, 246, "Trend", "up", 14),
          "Mean reversion pulls back to a center line. Momentum carries a push onward."
        );
      },
      "ga-lag": function () {
        return paFrame(
          paPath([[48, 196], [140, 86], [230, 170], [340, 78], [470, 160], [590, 96]], "ink") +
          paPath([[80, 210], [190, 130], [300, 176], [430, 118], [560, 150]], "gold") +
          paDot(140, 86, "up") +
          paDot(190, 130, "gold") +
          paLeg(148, 96, 184, 122, "gold") +
          paText(120, 58, "Price turns", "ink", 14) +
          paText(250, 112, "Indicator turns later", "gold", 14) +
          paText(320, 276, "Confirmation, not a new fact", "muted", 14),
          "Price turns first. A smoothed line turns later, and the arrow stops on that later turn."
        );
      },
      "ga-costs": function () {
        return paFrame(
          paText(200, 78, "Before costs", "muted", 15, "end") +
          paText(250, 78, "+0.13R", "up", 22, "start") +
          paText(200, 148, "Costs", "muted", 15, "end") +
          paText(250, 148, "−0.15R", "down", 22, "start") +
          paLeg(320, 96, 320, 168, "down") +
          paText(200, 228, "After costs", "muted", 15, "end") +
          paText(250, 228, "−0.02R", "down", 22, "start"),
          "A plus 0.13R edge minus 0.15R of costs ends below zero. The arrow stops at the result."
        );
      },
      "ga-rule": function () {
        return paFrame(
          zone(70, 36, 500, 52) + paText(320, 68, "1  Write the rule first", "ink", 16) +
          zone(70, 108, 500, 52) + paText(320, 140, "2  Large sample", "ink", 16) +
          zone(70, 180, 500, 52) + paText(320, 212, "3  Second sample, after costs", "ink", 16) +
          paLeg(320, 88, 320, 104, "ink") +
          paLeg(320, 160, 320, 176, "ink"),
          "Three steps stacked, with arrows that stop at the next step."
        );
      },
      "ga-cycle": function () {
        return paFrame(
          paBand(16, 146, "Accumulate", "pa-zone") +
          paBand(170, 146, "Markup", "pa-soft-up") +
          paBand(324, 146, "Distribute", "pa-gold-soft") +
          paBand(478, 146, "Markdown", "pa-soft-down") +
          paPath([[32, 168], [70, 150], [110, 176], [150, 158]], "muted") +
          paLeg(150, 158, 286, 48, "up") +
          paPath([[286, 48], [340, 70], [390, 46], [450, 68]], "gold") +
          paLeg(450, 68, 600, 176, "down") +
          paText(320, 28, "A template, not a clock", "ink", 15),
          "Four cycle phases with price moving sideways, up, sideways, then down."
        );
      },
      "ga-four": function () {
        return paFrame(
          paPath([[320, 28], [320, 268]], "thin muted") +
          paPath([[28, 148], [612, 148]], "thin muted") +
          paLeg(48, 124, 150, 52, "up") + paText(210, 96, "Continue", "up", 14) +
          paPath([[360, 120], [430, 58]], "up") + paLeg(430, 58, 520, 124, "down") + paText(560, 96, "Terminate", "down", 14) +
          soft(48, 176, 120, 64, "pa-zone") + paPath([[60, 220], [100, 188], [150, 214]], "ink") + paText(230, 214, "Hold", "gold", 14) +
          soft(360, 176, 100, 64, "pa-zone") + paLeg(430, 214, 520, 168, "up") + paText(575, 214, "Break", "up", 14),
          "Four trades: continuation, termination, holding an edge, and breaking an edge."
        );
      },
      "ga-season": function () {
        return paFrame(
          paPath([[40, 210], [120, 150], [180, 180], [270, 90], [340, 120], [450, 48]], "up") +
          paDot(340, 120, "up") +
          paDot(270, 90, "down") +
          paText(250, 72, "Out of season", "down", 13) +
          paText(360, 148, "In season", "up", 14) +
          paText(320, 270, "Markup: buy the pullback", "muted", 15),
          "An uptrend. A small high is marked out of season. The pullback is marked in season."
        );
      },
      "ga-fail-cycle": function () {
        return paFrame(
          paLeg(40, 48, 150, 150, "down") +
          zone(150, 132, 250, 78) +
          paPath([[168, 176], [230, 150], [290, 186], [360, 160]], "ink") +
          paLeg(360, 160, 520, 236, "down") +
          paH(150, 400, 210, "gold dash") +
          paText(250, 112, "Not accumulation", "down", 15) +
          paText(470, 268, "Markdown continues", "down", 14),
          "A drop, a range, then a break under the floor. The down arrow stops below the range."
        );
      },
      "ga-season-map": function () {
        return paFrame(
          zone(36, 36, 270, 96) + paText(171, 78, "Markup", "ink", 16) + paText(171, 106, "Continuation", "up", 14) +
          zone(334, 36, 270, 96) + paText(469, 78, "Climax", "ink", 16) + paText(469, 106, "Termination", "down", 14) +
          zone(36, 160, 270, 96) + paText(171, 202, "Range", "ink", 16) + paText(171, 230, "Hold the edges", "gold", 14) +
          zone(334, 160, 270, 96) + paText(469, 202, "Break holds", "ink", 16) + paText(469, 230, "New trend", "up", 14),
          "Four phase cards naming the trade that belongs in each phase."
        );
      },
      "ga-hhhl": function () {
        return paFrame(
          cont() +
          paText(128, py(112) - 14, "High", "up", 13) +
          paText(292, py(120) - 16, "Higher high", "up", 13) +
          paText(190, py(108) + 24, "Low", "down", 13) +
          paText(400, py(114) + 22, "Higher low", "down", 13),
          "An uptrend path with a higher high and a higher low."
        );
      },
      "ga-pb-plan": function () {
        return paFrame(
          cont() +
          paLeg(368, py(114), 430, py(116), "up") +
          paH(455, 575, py(112.5), "down") +
          paText(590, py(112.5) + 4, "112.5", "down", 13, "end") +
          paH(40, 210, py(108), "muted dash") +
          paText(48, py(108) + 18, "108", "muted", 13, "start") +
          paText(430, py(116) - 12, "115", "up", 13) +
          paText(368, py(114) + 20, "114", "down", 12),
          "The same uptrend. Entry turns up from 114. The stop line sits at 112.5, above the 108 swing."
        );
      },
      "ga-complex": function () {
        return paFrame(
          paPath([[52, py(100)], [128, py(112)], [190, py(108)], [292, py(120)], [350, py(116)], [410, py(119)], [468, py(115)], [520, py(117)], [562, py(114.5)]], "ink") +
          paLeg(562, py(114.5), 618, py(123), "up") +
          paH(280, 620, py(108), "gold dash") +
          paText(470, py(108) + 18, "108 holds", "gold", 13) +
          paText(520, py(123) - 16, "With trend", "up", 13),
          "After the impulse, a tightening coil stays above 108, then breaks with the old trend."
        );
      },
      "ga-quality": function () {
        return paFrame(
          paPath([[320, 36], [320, 250]], "thin muted") +
          paLeg(36, 200, 110, 80, "up") + paLeg(110, 80, 150, 112, "down") + paLeg(150, 112, 250, 48, "up") +
          paText(150, 230, "Healthy", "up", 15) +
          paPath([[350, 170], [400, 130], [450, 160], [500, 124], [545, 155], [590, 118]], "ink") +
          paText(480, 230, "Tired", "down", 15) +
          paText(150, 268, "Long push, short pause", "muted", 12) +
          paText(480, 268, "Overlap, smaller pushes", "muted", 12),
          "A clean impulse-and-pause trend beside a choppy, overlapping trend."
        );
      },
      "ga-measured": function () {
        return paFrame(
          cont() +
          paPath([[52, py(100)], [52, py(120)]], "gold thin dash") +
          paText(36, py(110), "20", "gold", 12, "start") +
          paProject([[368, py(114)], [560, py(134)]], "up thin", "134") +
          paH(500, 610, py(120), "gold dash") +
          paText(590, py(120) + 16, "120", "gold", 13, "end"),
          "The 100 to 120 impulse is projected from 114 toward 134. A nearer line marks 120."
        );
      },
      "ga-zones": function () {
        return paFrame(
          soft(80, ry(50.8), 480, ry(49.4) - ry(50.8), "pa-gold-soft") +
          paH(80, 560, ry(50), "down thin") +
          paPath([[70, ry(54)], [160, ry(50.2)], [250, ry(53)], [360, ry(49.8)], [470, ry(52.5)], [560, ry(50.4)]], "ink") +
          paText(160, ry(50.8) - 16, "Zone", "gold", 16) +
          paText(400, ry(50) + 22, "Not one price", "down", 13),
          "Turns cluster in a band. A hairline through the band is marked as too exact."
        );
      },
      "ga-middle": function () {
        return paFrame(
          soft(70, 70, 500, 150, "pa-zone") +
          soft(70, 70, 500, 36, "pa-soft-down") +
          soft(70, 184, 500, 36, "pa-soft-up") +
          paText(320, 94, "Ceiling", "down", 14) +
          paText(320, 208, "Floor", "up", 14) +
          paText(320, 154, "Skip", "muted", 18) +
          paPath([[100, 168], [180, 100], [280, 176], [380, 108], [480, 170], [540, 120]], "ink"),
          "A range with the ceiling and floor marked and the middle labeled skip."
        );
      },
      "ga-fail-test": function () {
        return paFrame(
          soft(60, ry(51), 360, ry(49.4) - ry(51), "pa-gold-soft") +
          paPath([[70, ry(54)], [130, ry(51)], [180, ry(53)], [220, ry(49.2)]], "ink") +
          paDot(220, ry(49.2), "down") +
          paLeg(220, ry(49.2), 360, ry(56), "up") +
          paProject([[360, ry(56)], [520, ry(58)]], "up thin", "58") +
          paH(250, 360, ry(48.7), "down") +
          paText(300, ry(48.7) + 16, "Stop 48.7", "down", 12) +
          paText(150, ry(51) - 14, "50", "gold", 13),
          "Price pokes to 49.2 under support and snaps back. The stop sits under the poke. A dashed arrow points toward 58."
        );
      },
      "ga-retests": function () {
        return paFrame(
          soft(40, 150, 560, 36, "pa-gold-soft") +
          paPath([[70, 120], [110, 158], [160, 110]], "ink") +
          paPath([[230, 100], [280, 176], [330, 120]], "ink") +
          paPath([[400, 90], [470, 210], [530, 150]], "down") +
          paText(120, 250, "Sharp reject", "up", 13) +
          paText(280, 250, "Deeper", "gold", 13) +
          paText(470, 250, "Floor eaten", "down", 13),
          "Three tests of one zone. Each dip goes deeper than the one before."
        );
      },
      "ga-absorb": function () {
        return paFrame(
          paLeg(36, 200, 180, 70, "up") +
          zone(180, 78, 280, 110) +
          paPath([[200, 160], [260, 100], [320, 168], [390, 108], [440, 150]], "ink") +
          paText(320, 64, "Balance", "muted", 14) +
          paText(120, 250, "Old trend", "up", 13) +
          paText(480, 250, "Absorbed", "muted", 13),
          "A rising leg runs into a sideways box and stays inside it."
        );
      },
      "ga-r2t": function () {
        return paFrame(
          zone(36, 130, 160, 78) +
          paPath([[48, 176], [90, 146], [130, 184], [168, 160]], "ink") +
          paLeg(168, 160, 260, 70, "up") +
          paPath([[260, 70], [320, 102]], "down") +
          paLeg(320, 102, 430, 48, "up") +
          paText(116, 118, "80–88", "gold", 13) +
          paText(360, 130, "Stays outside", "up", 14),
          "Price leaves a box and the first pullback holds above the box."
        );
      },
      "ga-t2r": function () {
        return paFrame(
          paLeg(36, 210, 140, 120, "up") +
          paLeg(140, 120, 200, 156, "down") +
          paLeg(200, 156, 280, 90, "up") +
          zone(300, 78, 250, 90) +
          paPath([[320, 140], [380, 100], [440, 148], [510, 112]], "muted") +
          paText(425, 64, "Overlap", "muted", 14) +
          paText(140, 260, "Retire continuation", "down", 14),
          "A trend's pushes shrink into a sideways overlap box."
        );
      },
      "ga-reverse": function () {
        return paFrame(
          paPath([[36, 200], [110, 140], [170, 170], [250, 80], [320, 110]], "up") +
          paLeg(320, 110, 400, 36, "down") +
          paLeg(400, 36, 500, 170, "down") +
          paPath([[500, 170], [555, 130]], "gold") +
          paLeg(555, 130, 610, 176, "down") +
          paText(430, 28, "Climax", "down", 13) +
          paText(575, 112, "Anti", "gold", 14) +
          paH(230, 360, 186, "gold dash") +
          paText(80, 260, "Swing holds until it breaks", "muted", 13),
          "An uptrend climaxes, breaks the last swing, and the first bounce is marked Anti."
        );
      },
      "ga-failrev": function () {
        return paFrame(
          paPath([[36, 80], [120, 130], [190, 90], [270, 150]], "up") +
          paLeg(270, 150, 360, 210, "down") +
          paH(240, 420, 168, "gold dash") +
          paLeg(360, 210, 520, 70, "up") +
          paText(300, 156, "Broken", "down", 13) +
          paText(470, 56, "Reclaimed", "up", 14) +
          paText(320, 270, "Same trend resumes", "muted", 14),
          "A break under a dashed level fails, and price reclaims it. The up arrow stops at the new high."
        );
      },
      "ga-sequence": function () {
        return paFrame(
          zone(28, 150, 100, 56) + paText(78, 140, "1", "ink", 13) +
          paLeg(120, 176, 210, 80, "up") + paText(180, 64, "2", "up", 13) +
          zone(230, 70, 120, 70) + paText(290, 58, "3", "muted", 13) +
          paLeg(350, 100, 450, 190, "down") + paText(470, 200, "4", "down", 13) +
          paText(78, 240, "80–88", "gold", 12) +
          paText(180, 240, "Holds", "up", 12) +
          paText(290, 240, "104–110", "muted", 12) +
          paText(450, 240, "Break 104", "down", 12),
          "One sequence: a box, a break that holds, overlap, then a break the other way."
        );
      },
      "ga-tpl-fail": function () {
        return paFrame(
          paH(48, 460, 150, "gold dash") +
          paPath([[60, 110], [140, 90], [210, 130]], "ink") +
          paLeg(210, 130, 300, 210, "down") +
          paLeg(300, 210, 470, 70, "up") +
          paDot(300, 210, "down") +
          paH(320, 470, 228, "down") +
          paText(400, 248, "Stop beyond poke", "down", 13) +
          paText(120, 176, "Major level", "gold", 13) +
          paText(430, 56, "Back inside", "up", 14),
          "A poke through a major level snaps back. The stop line is beyond the poke, and the up arrow ends on the return."
        );
      },
      "ga-tpl-pb": function () {
        return paFrame(
          paH(40, 420, 168, "gold") +
          paText(80, 156, "Old ceiling", "gold", 13) +
          paPath([[48, 210], [130, 120], [200, 150], [280, 70]], "up") +
          paLeg(280, 70, 360, 160, "down") +
          paLeg(360, 160, 500, 64, "up") +
          paDot(360, 160, "up") +
          paH(380, 520, 186, "down") +
          paText(470, 206, "Stop", "down", 13) +
          paText(200, 260, "Now support", "up", 14),
          "An uptrend pulls back to a former ceiling. The buy arrow starts at that test and the stop is underneath."
        );
      },
      "ga-tpl-ltf": function () {
        return paFrame(
          paPath([[320, 28], [320, 250]], "thin muted") +
          paPath([[36, 190], [100, 120], [150, 160], [230, 80]], "up") +
          paText(140, 48, "Higher", "ink", 14) +
          paPath([[350, 80], [400, 140], [450, 110], [490, 160]], "down") +
          paLeg(490, 160, 590, 90, "up") +
          paText(480, 48, "Lower break", "up", 14) +
          paH(500, 600, 176, "down") +
          paText(150, 260, "Wide stop", "muted", 13) +
          paText(500, 260, "Tight stop", "down", 13),
          "The same pullback. The right panel is the lower timeframe break, with a tighter stop."
        );
      },
      "ga-tpl-anti": function () {
        return paFrame(
          paPath([[320, 28], [320, 250]], "thin muted") +
          paPath([[40, 180], [90, 100], [140, 140], [180, 120], [210, 150], [250, 110]], "ink") +
          paLeg(250, 110, 300, 70, "up") +
          paText(150, 48, "Complex pause", "ink", 14) +
          paText(150, 260, "Old trend intact", "up", 12) +
          paPath([[350, 70], [420, 150], [480, 100]], "down") +
          paLeg(480, 100, 560, 160, "gold") +
          paLeg(560, 160, 610, 110, "down") +
          paText(480, 48, "Anti", "gold", 14) +
          paText(490, 260, "Old trend broken", "down", 12),
          "Left: a coil still inside the old trend. Right: the first pullback after the trend has broken."
        );
      },
      "ga-tpl-bo": function () {
        return paFrame(
          zone(28, 70, 150, 80) + paLeg(150, 120, 210, 48, "up") + paText(110, 180, "In the base", "ink", 13) +
          zone(230, 90, 120, 70) + paPath([[250, 140], [300, 110]], "up") + paPath([[300, 110], [340, 130]], "down") + paLeg(340, 130, 400, 60, "up") + paText(320, 190, "First pullback", "up", 13) +
          zone(430, 100, 120, 70) + paPath([[450, 140], [510, 70]], "up") + paLeg(510, 70, 590, 150, "down") + paText(530, 200, "Failed break", "down", 13),
          "Three breakout templates: enter in the base, on the first pullback, or on the failed break back into the box."
        );
      },
      "ga-ma": function () {
        return paFrame(
          paPath([[40, 200], [120, 150], [180, 176], [260, 110], [330, 140], [420, 70], [500, 100], [580, 48]], "up") +
          paPath([[40, 188], [140, 160], [240, 132], [360, 108], [480, 86], [590, 70]], "gold") +
          paDot(330, 140, "gold") +
          paText(300, 40, "Still center", "gold", 16) +
          paText(360, 168, "Pullback meets it", "ink", 13) +
          paText(320, 270, "A cross alone is not an entry", "muted", 14),
          "A rising average through the middle of a trend. A pullback touches it and turns."
        );
      },
      "ga-channel": function () {
        return paFrame(
          paPath([[40, 200], [600, 90]], "gold thin") +
          paPath([[40, 150], [600, 40]], "gold thin") +
          paPath([[48, 188], [140, 160], [220, 170], [320, 120], [420, 128], [520, 52]], "up") +
          paDot(520, 52, "down") +
          paText(500, 36, "Don't chase", "down", 14) +
          paText(200, 250, "Far band after a long push", "muted", 14),
          "Price tags the upper channel after a long rise. That tag is marked do not chase."
        );
      },
      "ga-macd": function () {
        return paFrame(
          paPath([[40, 70], [140, 46], [220, 90], [300, 70], [380, 100]], "ink") +
          paLeg(380, 100, 470, 64, "up") +
          paText(160, 36, "Pullback turns", "ink", 13) +
          paH(40, 600, 210, "muted thin") +
          '<rect x="80" y="210" width="22" height="40" rx="2" class="pa-fill down"/>' +
          '<rect x="140" y="210" width="22" height="28" rx="2" class="pa-fill down"/>' +
          '<rect x="200" y="210" width="22" height="16" rx="2" class="pa-fill down"/>' +
          '<rect x="280" y="196" width="22" height="14" rx="2" class="pa-fill up"/>' +
          '<rect x="340" y="182" width="22" height="28" rx="2" class="pa-fill up"/>' +
          '<rect x="400" y="168" width="22" height="42" rx="2" class="pa-fill up"/>' +
          paText(360, 270, "Histogram turns with the trend", "muted", 13),
          "Price turns up from a pullback while the histogram bars flip from down to up."
        );
      },
      "ga-mtf": function () {
        return paFrame(
          paPath([[320, 36], [320, 250]], "thin muted") +
          paLeg(70, 210, 230, 60, "up") +
          paText(150, 44, "Higher", "up", 16) +
          paPath([[360, 80], [420, 150], [470, 120]], "down") +
          paLeg(470, 120, 580, 80, "up") +
          paText(490, 210, "Times the entry", "ink", 14) +
          paText(150, 260, "Names the direction", "muted", 13),
          "A large higher-timeframe rise beside a small pullback entry. The big arrow stops inside its panel."
        );
      },
      "ga-confirm-ex": function () {
        return paFrame(
          paPath([[320, 40], [320, 230]], "thin muted") +
          paPath([[40, 180], [100, 120], [150, 150], [230, 80]], "up") +
          paPath([[50, 170], [140, 140], [230, 110]], "gold") +
          paText(140, 48, "Daily holds", "up", 15) +
          '<circle cx="150" cy="210" r="16" class="pa-dot up"/>' +
          paText(150, 216, "OK", "on", 12) +
          paPath([[360, 90], [430, 150], [520, 70]], "down") +
          paH(350, 560, 160, "down") +
          paText(460, 48, "Swing broken", "down", 15) +
          paText(460, 250, "Hourly uptick loses", "muted", 13),
          "Left: a pullback holds the average. Right: a broken swing overrules a lower-timeframe uptick."
        );
      },
      "ga-stop": function () {
        return paFrame(
          paPath([[60, 80], [180, 150], [300, 90]], "up") +
          paDot(180, 150, "down") +
          paH(150, 280, 150, "muted dash") +
          paText(300, 146, "On the pivot", "muted", 13, "start") +
          paH(160, 340, 186, "down") +
          paText(360, 190, "Beyond noise", "down", 14, "start") +
          paText(320, 260, "The idea is wrong past this line", "muted", 14),
          "A pivot with a tight line on it and the real stop beyond the noise."
        );
      },
      "ga-targets": function () {
        return paFrame(
          paDot(80, 200, "up") +
          paLeg(80, 200, 220, 150, "up") +
          paH(200, 600, 150, "gold") +
          paText(520, 140, "120 prior high", "gold", 14, "end") +
          paProject([[220, 150], [420, 70]], "up thin", "134") +
          paText(80, 230, "Entry", "up", 13) +
          paText(320, 270, "Structure first, empty space never", "muted", 14),
          "A solid arrow reaches the prior high. A dashed arrow continues toward the measured move and stops there."
        );
      },
      "ga-active": function () {
        return paFrame(
          soft(60, 150, 420, 48, "pa-soft-down") +
          paH(60, 520, 174, "muted dash") +
          paText(560, 178, "Entry", "muted", 13, "end") +
          paH(60, 520, 96, "up") +
          paText(80, 86, "1R", "up", 14, "start") +
          paDot(300, 96, "up") +
          paText(300, 230, "Entry is still inside the noise", "down", 14) +
          paText(300, 258, "Do not park the stop there yet", "muted", 13),
          "The entry sits inside a noise band. The 1R line is above that band."
        );
      },
      "ga-onebet": function () {
        return paFrame(
          paLeg(50, 180, 180, 70, "up") +
          paLeg(250, 180, 380, 70, "up") +
          paPath([[40, 200], [200, 200], [200, 50], [40, 50], [40, 200]], "gold thin") +
          paPath([[230, 200], [400, 200], [400, 50], [230, 50], [230, 200]], "gold thin") +
          paPath([[200, 120], [230, 120]], "gold") +
          paText(480, 110, "One bet", "gold", 18) +
          paText(320, 260, "They move together", "muted", 14),
          "Two rising markets bracketed together and labeled as one bet."
        );
      },
      "ga-manage-ex": function () {
        return paFrame(
          cont() +
          paLeg(368, py(114), 460, py(117.5), "up") +
          paH(470, 600, py(112.5), "down") +
          paText(590, py(112.5) + 4, "Stop", "down", 12, "end") +
          paH(470, 600, py(117.5), "up") +
          paText(590, py(117.5) - 6, "117.5", "up", 12, "end") +
          paH(500, 620, py(120), "gold dash") +
          paText(610, py(120) + 14, "120", "gold", 12, "end") +
          paText(200, 270, "Sell a third at 1R", "muted", 14),
          "The continuation path with the stop, the 117.5 partial, and the 120 target."
        );
      },
      "ga-fraction": function () {
        return paFrame(
          zone(50, 90, 540, 48) +
          soft(50, 90, 54, 48, "pa-soft-up") +
          paText(77, 120, "0.5%", "up", 12) +
          paText(360, 120, "The rest stays out of this trade", "ink", 15) +
          paLeg(320, 160, 320, 200, "ink") +
          paText(320, 236, "Then divide by the stop", "muted", 15),
          "A thin slice of a bar is the fraction at risk. An arrow points from that choice down to sizing."
        );
      },
      "ga-size-ex": function () {
        return paFrame(
          zone(28, 100, 160, 78) + paText(108, 134, "Risk", "muted", 13) + paText(108, 158, "$100", "ink", 18) +
          paLeg(188, 140, 230, 140, "ink") +
          zone(238, 100, 160, 78) + paText(318, 134, "Per unit", "muted", 13) + paText(318, 158, "$50", "ink", 18) +
          paLeg(398, 140, 440, 140, "ink") +
          zone(448, 100, 160, 78) + paText(528, 134, "Size", "muted", 13) + paText(528, 158, "2", "up", 22) +
          paText(320, 250, "100 divided by 50", "muted", 15),
          "Three cards: 100 dollars of risk, 50 dollars per contract, size 2. Arrows stop at the next card."
        );
      },
      "ga-ruin": function () {
        return paFrame(
          paPath([[320, 36], [320, 240]], "thin muted") +
          paPath([[50, 160], [110, 150], [170, 158], [230, 146]], "up") +
          paText(140, 70, "Risk 0.5%", "up", 15) +
          paText(140, 100, "About 95% left", "up", 13) +
          paLeg(360, 70, 560, 210, "down") +
          paText(470, 56, "Risk 5%", "down", 15) +
          paText(480, 248, "About 60% left", "down", 14),
          "Ten small losses barely dent a curve. Ten large losses drop it. The down arrow ends at the lower curve."
        );
      },
      "ga-misrisk": function () {
        return paFrame(
          paPath([[40, 80], [90, 140], [130, 100], [170, 150], [210, 110]], "ink") +
          paH(50, 230, 132, "down") +
          paText(140, 180, "Inside noise", "down", 14) +
          paText(140, 210, "Same $100", "muted", 13) +
          paPath([[360, 70], [430, 130], [500, 90], [580, 140]], "up") +
          paH(370, 590, 168, "up") +
          paText(470, 200, "Past structure", "up", 14) +
          paText(470, 230, "Same $100", "muted", 13) +
          paText(320, 270, "Tight is not small if you size up", "muted", 14),
          "Both stops risk the same dollars. The left stop sits in the wicks. The right stop sits beyond structure."
        );
      },
      "ga-gaps": function () {
        return paFrame(
          paH(40, 360, 150, "down") +
          paText(120, 138, "Stop", "down", 14) +
          paCandle(250, 120, 130, 148, 160) +
          paCandle(430, 60, 70, 100, 200) +
          paLeg(300, 140, 400, 90, "down") +
          paText(470, 48, "Opens through", "down", 14) +
          paText(320, 260, "The planned loss was the minimum", "muted", 14),
          "A stop line, then a later bar that opens beyond it. The arrow stops on that bar."
        );
      },
      "ga-ex-cont": function () {
        return paFrame(
          cont() +
          paLeg(368, py(114), 450, py(118), "up") +
          paH(470, 610, py(112.5), "down") +
          paText(600, py(112.5) + 5, "112.5", "down", 12, "end") +
          paH(500, 620, py(120), "gold") +
          paText(610, py(120) - 8, "120", "gold", 12, "end") +
          paProject([[450, py(118)], [600, py(134)]], "up thin", "") +
          paText(80, 40, "Markup", "up", 14, "start") +
          paText(200, 270, "In-season continuation", "muted", 14),
          "The full continuation plan: entry off 114, stop 112.5, target 120, dashed runner toward 134."
        );
      },
      "ga-ex-term": function () {
        return paFrame(
          paPath([[40, 190], [600, 150]], "gold thin") +
          paPath([[40, 210], [600, 170]], "gold thin") +
          paPath([[50, 200], [140, 176], [210, 190], [290, 168], [360, 180]], "up") +
          paLeg(360, 180, 470, 48, "down") +
          paLeg(470, 48, 580, 160, "down") +
          paText(430, 36, "About 2×", "down", 14) +
          paText(540, 190, "Back under", "down", 13) +
          paText(200, 260, "Normal legs stayed in the channel", "muted", 13),
          "Normal pushes stay inside a channel. One spike about twice as tall fails back under the prior high."
        );
      },
      "ga-ex-fail2": function () {
        return paFrame(
          paH(40, 400, ry(50), "gold dash") +
          paPath([[60, ry(54)], [140, ry(51)], [200, ry(49.2)]], "ink") +
          paDot(200, ry(49.2), "down") +
          paPath([[200, ry(49.2)], [280, ry(51)]], "up") +
          paLeg(280, ry(51), 430, ry(46.5), "down") +
          paText(300, ry(51) - 16, "Bought", "up", 13) +
          paText(460, ry(46.5) + 20, "Exit", "down", 16) +
          paText(140, 40, "50", "gold", 14),
          "A snap back above 50 fails. The next push closes through the poke and the down arrow ends at the exit."
        );
      },
      "ga-ex-para": function () {
        return paFrame(
          paCandle(80, 170, 190, 176, 200) +
          paCandle(140, 150, 176, 160, 190) +
          paCandle(210, 90, 160, 110, 170) +
          paCandle(280, 40, 100, 55, 120) +
          paText(250, 28, "No entry", "down", 14) +
          paLeg(320, 70, 430, 150, "down") +
          paH(400, 520, 46, "down") +
          paText(530, 50, "Stop", "down", 13, "start") +
          paText(460, 190, "Only after it fails", "muted", 14),
          "Bars go vertical. No buy is marked. A later failure arrow stops above a stop line at the high."
        );
      },
      "ga-ex-anti": function () {
        return paFrame(
          paPath([[36, 70], [120, 120], [190, 90], [260, 160]], "down") +
          paH(40, 300, py(108), "gold dash") +
          paText(70, py(108) - 10, "108", "gold", 13, "start") +
          paLeg(260, 160, 360, py(108) + 8, "down") +
          paPath([[360, py(108) + 8], [450, py(112)]], "gold") +
          paLeg(450, py(112), 560, py(104), "down") +
          paH(470, 590, py(112) - 14, "down") +
          paText(580, py(112) - 20, "Stop", "down", 12, "end") +
          paText(470, py(112) + 22, "112", "gold", 13),
          "108 breaks, price bounces to 112, and the short arrow leaves that failure. The stop is above 112."
        );
      },
      "ga-reinforce": function () {
        return paFrame(
          zone(40, 70, 240, 130) +
          paText(160, 120, "Bad entry", "down", 16) +
          paText(160, 156, "Gets paid", "up", 16) +
          zone(360, 70, 240, 130) +
          paText(480, 120, "Good entry", "up", 16) +
          paText(480, 156, "Takes a loss", "down", 16) +
          paText(320, 250, "Score the decision", "muted", 15),
          "A bad entry is paid and a good entry loses. The payoff and the quality do not match."
        );
      },
      "ga-bias": function () {
        return paFrame(
          paDot(80, 150, "up") + paDot(140, 150, "up") + paDot(200, 150, "up") +
          paText(140, 110, "Last three", "up", 16) +
          paDot(320, 170, "muted") + paDot(360, 180, "down") + paDot(400, 166, "up") + paDot(440, 176, "down") + paDot(480, 168, "up") + paDot(520, 182, "down") + paDot(560, 172, "up") +
          paText(450, 130, "The real sample", "muted", 14) +
          paText(320, 250, "Recent wins feel like the odds", "muted", 14),
          "Three large recent wins beside a longer, mixed row of results."
        );
      },
      "ga-urge": function () {
        return paFrame(
          zone(36, 90, 180, 80) + paText(126, 136, "Plan", "ink", 18) +
          paLeg(220, 130, 360, 130, "down") +
          paPath([[360, 70], [360, 190]], "down") +
          paText(400, 126, "Pause", "down", 16, "start") +
          paText(470, 160, "Chase stays here", "muted", 13, "start") +
          paText(320, 250, "The urge stops at the pause", "muted", 14),
          "An arrow leaves the plan and stops at a pause line. It does not cross into the chase."
        );
      },
      "ga-intuition": function () {
        return paFrame(
          paPath([[40, 170], [80, 140], [110, 180], [150, 130], [190, 176], [230, 120], [270, 168]], "muted") +
          paText(150, 80, "Reviewed", "ink", 16) +
          paText(470, 120, "?", "down", 36) +
          paText(470, 170, "Live hunch", "down", 14) +
          paText(320, 250, "Intuition is earned after review", "muted", 14),
          "A row of reviewed swings beside a single question mark labeled live hunch."
        );
      },
      "ga-psych": function () {
        return paFrame(
          zone(36, 100, 160, 70) + paText(116, 142, "Plan", "ink", 16) +
          paLeg(196, 135, 236, 135, "ink") +
          zone(244, 100, 160, 70) + paText(324, 142, "Pause", "ink", 16) +
          paLeg(404, 135, 444, 135, "ink") +
          zone(452, 100, 150, 70) + paText(527, 142, "Review", "ink", 16) +
          paText(320, 230, "Grade the decision, then stop if you broke a rule", "muted", 14),
          "Plan, pause, and review, with arrows that stop at the next card."
        );
      },
      "ga-process": function () {
        return paFrame(
          zone(24, 110, 120, 64) + paText(84, 148, "Plan", "ink", 15) +
          paLeg(144, 142, 176, 142, "ink") +
          zone(184, 110, 120, 64) + paText(244, 148, "Execute", "ink", 14) +
          paLeg(304, 142, 336, 142, "ink") +
          zone(344, 110, 120, 64) + paText(404, 148, "Record", "ink", 15) +
          paLeg(464, 142, 496, 142, "ink") +
          zone(504, 110, 112, 64) + paText(560, 148, "Review", "ink", 15) +
          paText(320, 230, "The rules place the order", "muted", 15),
          "Four steps in a loop's order. Each arrow stops at the next card."
        );
      },
      "ga-record": function () {
        return paFrame(
          zone(36, 70, 568, 130) +
          paText(80, 110, "Template", "muted", 13, "start") +
          paText(230, 110, "Stop", "muted", 13, "start") +
          paText(360, 110, "Risk", "muted", 13, "start") +
          paText(490, 110, "Exit", "muted", 13, "start") +
          paText(80, 150, "Pullback", "ink", 16, "start") +
          paText(230, 150, "112.5", "ink", 16, "start") +
          paText(360, 150, "$100", "ink", 16, "start") +
          paText(490, 150, "120", "ink", 16, "start") +
          paText(320, 250, "Numbers you can test", "muted", 14),
          "One record row: template, stop, dollar risk, and exit."
        );
      },
      "ga-stats": function () {
        return paFrame(
          zone(40, 70, 250, 120) +
          paText(165, 120, "Planned", "muted", 14) +
          paText(165, 156, "+$17", "up", 28) +
          zone(350, 70, 250, 120) +
          paText(475, 114, "Improvised", "muted", 14) +
          paText(475, 150, "+$400", "down", 26) +
          paText(475, 174, "Small sample", "down", 12) +
          paText(320, 240, "Follow the seventeen", "muted", 15),
          "Planned trades show plus 17 dollars. A larger improvised total is marked as a small sample."
        );
      },
      "ga-split": function () {
        return paFrame(
          paPath([[320, 40], [320, 230]], "thin muted") +
          paDot(120, 100, "up") + paDot(180, 140, "down") + paDot(150, 170, "up") +
          paText(150, 60, "Followed plan", "up", 15) +
          paDot(430, 90, "up") + paDot(500, 120, "up") + paDot(460, 160, "down") +
          paText(470, 60, "Improvised", "down", 15) +
          paText(150, 230, "This is the business", "up", 13) +
          paText(470, 230, "Do not mix", "down", 13),
          "Two separate clouds of trades. Planned results stay apart from improvised ones."
        );
      },
      "ga-loop": function () {
        return paFrame(
          paText(70, 70, "Cycle", "ink", 15, "start") +
          paLeg(150, 64, 200, 64, "ink") +
          paText(210, 70, "Template", "ink", 15, "start") +
          paLeg(320, 64, 370, 64, "ink") +
          paText(380, 70, "Confirm", "ink", 15, "start") +
          paText(70, 150, "Stop", "ink", 15, "start") +
          paLeg(140, 144, 190, 144, "ink") +
          paText(200, 150, "Size", "ink", 15, "start") +
          paLeg(270, 144, 320, 144, "ink") +
          paText(330, 150, "Review", "ink", 15, "start") +
          paText(70, 230, "Educational only", "muted", 16, "start"),
          "The course loop: cycle, template, confirm, stop, size, and review."
        );
      }
    };
  }

})();
