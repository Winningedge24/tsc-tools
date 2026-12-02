/* Trading Words — a still picture book. Pictures and short lines only.
   Progress stays on this device under tsc-trading-academy-v1. */
(function () {
  "use strict";

  var STORAGE_KEY = "tsc-trading-academy-v1";
  var BOOK_URL = "book.json";

  var state = { book: null, progress: loadProgress() };
  var glossaryUi = { q: "", category: "all" };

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
    if (!parts.length) return { name: "home" };
    if (parts[0] === "glossary") return { name: "glossary" };
    if (parts[0] === "read" && parts[1]) {
      return { name: "read", id: decodeURIComponent(parts[1]), page: Number(parts[2] || 0) };
    }
    return { name: "home" };
  }

  function markNav(name) {
    document.querySelectorAll("[data-nav]").forEach(function (link) {
      if (link.getAttribute("data-nav") === name) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function chapters() {
    return (state.book && state.book.chapters) || [];
  }

  function chapterById(id) {
    for (var i = 0; i < chapters().length; i++) {
      if (chapters()[i].id === id) return chapters()[i];
    }
    return null;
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
    };
    return '<svg class="mini" viewBox="0 0 64 64" aria-hidden="true">' + (art[name] || art.star) + "</svg>";
  }

  function sceneHtml(name) {
    var draw = SCENES[name] || SCENES.market;
    return '<div class="stage" data-scene="' + escapeHtml(name) + '">' + draw() + "</div>";
  }

  function renderHome() {
    markNav("home");
    var book = state.book;
    document.title = book.title + " · TSC Trading Academy";
    var tiles = chapters().map(function (chapter) {
      return (
        '<a class="chapter-tile' + (isDone(chapter.id) ? " done" : "") + '" href="#/read/' + encodeURIComponent(chapter.id) + '/0">' +
          '<span class="tile-num">' + (isDone(chapter.id) ? "✓" : chapter.number) + "</span>" +
          "<strong>" + escapeHtml(chapter.title) + "</strong>" +
          "<span>" + escapeHtml(chapter.summary) + "</span>" +
        "</a>"
      );
    }).join("");
    document.getElementById("app").innerHTML =
      '<div class="cover"><h1>' + escapeHtml(book.title) + "</h1>" +
      '<p class="lede">' + escapeHtml(book.subtitle) + " Look at the picture. Read the line. Tap Next.</p>" +
      '<div class="chapter-grid">' + tiles + "</div></div>";
  }

  function renderRead(id, page) {
    markNav("home");
    var chapter = chapterById(id);
    if (!chapter) {
      document.getElementById("app").innerHTML = '<div class="sheet"><p>That page is not in this book.</p><p><a href="#/">Cover</a></p></div>';
      return;
    }
    var total = chapter.pages.length + 1;
    if (!isFinite(page) || page < 0) page = 0;
    if (page > total - 1) page = total - 1;
    var onPractice = page === chapter.pages.length;
    document.title = chapter.title + " · Trading Words";
    var dots = "";
    for (var i = 0; i < total; i++) {
      dots += '<span class="dot' + (i === page ? " on" : "") + (i === total - 1 ? " quiz-dot" : "") + '"></span>';
    }
    var body = onPractice ? practiceHtml(chapter) : infoHtml(chapter.pages[page]);
    var backLabel = page === 0 ? "Cover" : "Back";
    var nextLabel = onPractice ? (chapter.number === chapters().length ? "The end" : "Next chapter") : (page === chapter.pages.length - 1 ? "Practice" : "Next");
    document.getElementById("app").innerHTML =
      '<article class="reader">' +
        '<p class="crumb"><a href="#/">Cover</a> · ' + chapter.number + " of " + chapters().length + "</p>" +
        body +
        '<div class="dots" aria-hidden="true">' + dots + "</div>" +
        '<div class="turn">' +
          '<button type="button" class="turn-btn" id="page-back">' + backLabel + "</button>" +
          '<button type="button" class="turn-btn next" id="page-next">' + nextLabel + "</button>" +
        "</div></article>";
    if (onPractice) bindPractice(chapter);
    document.getElementById("page-back").addEventListener("click", function () {
      location.hash = page === 0 ? "#/" : "#/read/" + encodeURIComponent(chapter.id) + "/" + (page - 1);
    });
    document.getElementById("page-next").addEventListener("click", function () {
      if (!onPractice) {
        location.hash = "#/read/" + encodeURIComponent(chapter.id) + "/" + (page + 1);
        return;
      }
      var next = chapters()[chapter.number];
      location.hash = next ? "#/read/" + encodeURIComponent(next.id) + "/0" : "#/";
    });
  }

  function infoHtml(item) {
    return (
      '<h1 class="term-title">' + escapeHtml(item.term) + "</h1>" +
      sceneHtml(item.scene) +
      '<p class="page-line">' + escapeHtml(item.text) + "</p>"
    );
  }

  function practiceHtml(chapter) {
    var question = chapter.quiz[0];
    var saved = (state.progress.quiz[chapter.id] || {}).choice;
    var picked = saved === 0 || saved > 0 ? saved : null;
    var buttons = question.answers.map(function (answer, index) {
      var cls = "choice";
      if (picked !== null) {
        if (index === question.correct_index) cls += " correct";
        else if (index === picked) cls += " wrong";
      }
      return '<button type="button" class="' + cls + '" data-choice="' + index + '"' + (picked !== null ? " disabled" : "") + ">" + escapeHtml(answer) + "</button>";
    }).join("");
    return (
      '<p class="practice-kicker">Quick practice</p>' +
      sceneHtml(question.scene || chapter.pages[0].scene) +
      '<div class="quiz" id="quiz">' +
        '<p class="question">' + escapeHtml(question.question) + "</p>" +
        '<div class="choices">' + buttons + "</div>" +
        '<div id="quiz-feedback">' + (picked !== null ? feedbackHtml(question, picked) : "") + "</div>" +
      "</div>"
    );
  }

  function feedbackHtml(question, choice) {
    var ok = choice === question.correct_index;
    var note = ok ? "Yes!" : "Not this one.";
    var extra = ok ? '<div class="confetti" aria-hidden="true">★ ★ ★</div>' : "";
    return extra + '<div class="feedback ' + (ok ? "ok" : "no") + '"><strong>' + note + "</strong> " + escapeHtml(question.explanation) + "</div>";
  }

  function bindPractice(chapter) {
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

  function allTerms() {
    var list = [];
    chapters().forEach(function (chapter) {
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

  function renderGlossary() {
    markNav("glossary");
    document.title = "Picture Dictionary · Trading Words";
    glossaryUi = { q: "", category: "all" };
    var terms = allTerms();
    var categories = [];
    terms.forEach(function (item) {
      if (categories.indexOf(item.category) === -1) categories.push(item.category);
    });
    var chips = '<button type="button" class="chip" data-category="all" aria-pressed="true">All</button>' +
      categories.map(function (name) {
        return '<button type="button" class="chip" data-category="' + escapeHtml(name) + '">' + escapeHtml(name) + "</button>";
      }).join("");
    document.getElementById("app").innerHTML =
      "<h1>Picture Dictionary</h1>" +
      '<p class="lede">Each card is one word, one little picture, and one sentence.</p>' +
      '<div class="sheet">' +
        '<label for="glossary-search" class="unit-label">Search</label>' +
        '<input class="search" id="glossary-search" type="search" placeholder="Try price, bull, tick…">' +
        '<div class="filters" id="glossary-categories">' + chips + "</div>" +
        '<div class="dict-grid" id="glossary-list"></div>' +
      "</div>";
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

  function render() {
    if (!state.book) return;
    var route = parseRoute();
    if (route.name === "glossary") renderGlossary();
    else if (route.name === "read") renderRead(route.id, route.page);
    else renderHome();
    window.scrollTo(0, 0);
  }

  function boot(book) {
    book.chapters.sort(function (a, b) { return a.number - b.number; });
    state.book = book;
    render();
    window.addEventListener("hashchange", render);
  }

  fetch(BOOK_URL)
    .then(function (res) {
      if (!res.ok) throw new Error("missing book");
      return res.json();
    })
    .then(boot)
    .catch(function () {
      document.getElementById("app").innerHTML = '<div class="sheet"><p>The picture book could not be loaded.</p></div>';
    });
})();
