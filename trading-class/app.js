/* Trading Words — one picture book. No accounts, no remote APIs.
   Progress stays on this device under tsc-trading-academy-v1. */
(function () {
  "use strict";

  var STORAGE_KEY = "tsc-trading-academy-v1";
  var BOOK_URL = "book.json";

  var state = {
    book: null,
    progress: loadProgress(),
  };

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
    } catch (err) {
      /* Private mode can block storage. The book still works. */
    }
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

  function savedChoices(id) {
    var quiz = state.progress.quiz[id];
    if (!quiz || !quiz.choices) return {};
    return quiz.choices;
  }

  function quizPageCount(chapter) {
    return chapter.pages.length + 1;
  }

  function icon(name) {
    var art = {
      shop: '<rect x="10" y="28" width="44" height="26" rx="4" fill="#f0c56a"/><path d="M8 28 L32 10 L56 28" fill="#1c7c66"/><rect x="26" y="36" width="12" height="18" fill="#fff7e8"/>',
      tag: '<path d="M12 20 H36 L54 34 L34 54 L12 36 Z" fill="#e6b450"/><circle cx="24" cy="32" r="4" fill="#1b2230"/>',
      coin: '<circle cx="32" cy="32" r="18" fill="#e6b450" stroke="#b8862c" stroke-width="3"/><text x="32" y="38" text-anchor="middle" font-size="16" font-family="system-ui" font-weight="700" fill="#1b2230">$</text>',
      candle: '<line x1="32" y1="8" x2="32" y2="56" stroke="#1c7c66" stroke-width="4"/><rect x="22" y="20" width="20" height="24" rx="3" fill="#1c7c66"/>',
      bull: '<circle cx="32" cy="36" r="16" fill="#1c7c66"/><circle cx="18" cy="18" r="6" fill="#1c7c66"/><circle cx="46" cy="18" r="6" fill="#1c7c66"/>',
      bear: '<circle cx="32" cy="36" r="16" fill="#b94a3c"/><circle cx="18" cy="20" r="7" fill="#b94a3c"/><circle cx="46" cy="20" r="7" fill="#b94a3c"/>',
      eye: '<circle cx="32" cy="32" r="16" fill="#efe6cf" stroke="#1b2230" stroke-width="3"/><circle cx="32" cy="32" r="6" fill="#1b2230"/>',
      hop: '<circle cx="14" cy="44" r="8" fill="#e6b450"/><circle cx="32" cy="30" r="8" fill="#1c7c66"/><circle cx="50" cy="18" r="8" fill="#5b9fd4"/>',
      ticket: '<rect x="12" y="18" width="40" height="28" rx="4" fill="#5b9fd4"/><circle cx="12" cy="32" r="4" fill="#fff7e8"/><circle cx="52" cy="32" r="4" fill="#fff7e8"/>',
      gap: '<rect x="8" y="24" width="16" height="16" rx="3" fill="#1c7c66"/><rect x="40" y="24" width="16" height="16" rx="3" fill="#b94a3c"/>',
      bolt: '<path d="M36 8 L16 36 H30 L26 56 L48 26 H34 Z" fill="#e6b450"/>',
      check: '<circle cx="32" cy="32" r="18" fill="#1c7c66"/><path d="M20 33 L28 42 L46 22" fill="none" stroke="#fff" stroke-width="4"/>',
      shield: '<path d="M32 8 L52 16 V32 C52 46 32 56 32 56 C32 56 12 46 12 32 V16 Z" fill="#5b9fd4"/>',
      chest: '<rect x="12" y="26" width="40" height="24" rx="3" fill="#b8862c"/><rect x="12" y="18" width="40" height="12" rx="3" fill="#e6b450"/><rect x="28" y="28" width="8" height="8" fill="#fff7e8"/>',
      star: '<path d="M32 8 L38 24 H56 L42 34 L48 52 L32 42 L16 52 L22 34 L8 24 H26 Z" fill="#e6b450"/>',
      pig: '<ellipse cx="32" cy="36" rx="20" ry="14" fill="#f0a0c0"/><circle cx="40" cy="34" r="6" fill="#f7c5d8"/><circle cx="38" cy="34" r="1.5" fill="#1b2230"/><circle cx="43" cy="34" r="1.5" fill="#1b2230"/>',
      sun: '<circle cx="32" cy="32" r="10" fill="#e6b450"/><path d="M32 8 V16 M32 48 V56 M8 32 H16 M48 32 H56 M14 14 L20 20 M44 44 L50 50 M50 14 L44 20 M20 44 L14 50" stroke="#e6b450" stroke-width="3"/>',
      wave: '<path d="M6 40 Q16 24 26 40 T46 40 T62 40" fill="none" stroke="#5b9fd4" stroke-width="4"/>',
      crowd: '<circle cx="18" cy="28" r="8" fill="#1c7c66"/><circle cx="34" cy="24" r="8" fill="#e6b450"/><circle cx="48" cy="30" r="8" fill="#b94a3c"/>',
      line: '<path d="M8 48 H56" stroke="#b94a3c" stroke-width="4"/><path d="M12 40 L24 20 L36 34 L52 12" fill="none" stroke="#1c7c66" stroke-width="4"/>',
    };
    return '<svg class="mini" viewBox="0 0 64 64" aria-hidden="true">' + (art[name] || art.star) + "</svg>";
  }

  function renderHome() {
    markNav("home");
    var book = state.book;
    document.title = book.title + " · TSC Trading Academy";
    var tiles = chapters().map(function (chapter) {
      var done = isDone(chapter.id);
      return (
        '<a class="chapter-tile' + (done ? " done" : "") + '" href="#/read/' + encodeURIComponent(chapter.id) + '/0">' +
          '<span class="tile-num">' + (done ? "✓" : chapter.number) + "</span>" +
          icon(tileIcon(chapter.play)) +
          "<strong>" + escapeHtml(chapter.title) + "</strong>" +
          "<span>" + escapeHtml(chapter.summary) + "</span>" +
        "</a>"
      );
    }).join("");
    document.getElementById("app").innerHTML =
      '<div class="cover">' +
        coverArt() +
        "<h1>" + escapeHtml(book.title) + "</h1>" +
        '<p class="lede">' + escapeHtml(book.subtitle) + " Tap a picture. Slide it. See what happens.</p>" +
        '<div class="chapter-grid">' + tiles + "</div>" +
      "</div>";
  }

  function tileIcon(play) {
    return {
      "card-stand": "shop",
      candle: "candle",
      seesaw: "bull",
      stones: "hop",
      stall: "shop",
      castle: "shield",
      stars: "star",
      sky: "sun",
      piggy: "pig",
    }[play] || "star";
  }

  function coverArt() {
    return (
      '<svg class="cover-art" viewBox="0 0 640 220" role="img" aria-label="An open picture book, a smiling sun, and a card on a stand.">' +
        '<rect x="70" y="40" width="220" height="150" rx="12" fill="#fff7e8" stroke="#e6b450" stroke-width="4"/>' +
        '<rect x="300" y="40" width="220" height="150" rx="12" fill="#fff7e8" stroke="#1c7c66" stroke-width="4"/>' +
        '<circle cx="150" cy="100" r="28" fill="#e6b450"/>' +
        '<circle cx="140" cy="94" r="3" fill="#1b2230"/><circle cx="160" cy="94" r="3" fill="#1b2230"/>' +
        '<path d="M140 110 Q150 118 160 110" fill="none" stroke="#1b2230" stroke-width="3"/>' +
        '<rect x="360" y="70" width="70" height="90" rx="6" fill="#5b9fd4"/>' +
        '<polygon points="395,78 404,96 424,98 410,112 414,132 395,122 376,132 380,112 366,98 386,96" fill="#e6b450"/>' +
        '<rect x="430" y="120" width="54" height="36" rx="6" fill="#1c7c66"/>' +
        '<text x="457" y="143" text-anchor="middle" fill="#fff7e8" font-size="14" font-family="system-ui" font-weight="700">$2</text>' +
      "</svg>"
    );
  }

  function renderRead(id, page) {
    markNav("home");
    var chapter = chapterById(id);
    if (!chapter) {
      document.getElementById("app").innerHTML = '<div class="sheet"><p>That page is not in this book.</p><p><a href="#/">Back to the cover</a></p></div>';
      return;
    }
    var total = quizPageCount(chapter);
    if (!isFinite(page) || page < 0) page = 0;
    if (page > total - 1) page = total - 1;
    var onQuiz = page === chapter.pages.length;
    document.title = chapter.title + " · Trading Words";
    var dots = "";
    for (var i = 0; i < total; i++) {
      dots += '<span class="dot' + (i === page ? " on" : "") + (i === total - 1 ? " quiz-dot" : "") + '"></span>';
    }
    var stage = onQuiz ? quizHtml(chapter) : playHtml(chapter);
    var line = onQuiz ? "Tap the best picture-answer." : chapter.pages[page].text;
    var backLabel = page === 0 ? "Cover" : "Back";
    var nextLabel = onQuiz ? (chapter.number === chapters().length ? "The end" : "Next chapter") : (page === chapter.pages.length - 1 ? "Quiz" : "Next");
    document.getElementById("app").innerHTML =
      '<article class="reader">' +
        '<p class="crumb"><a href="#/">Cover</a> · Chapter ' + chapter.number + " of " + chapters().length + "</p>" +
        "<h1>" + escapeHtml(chapter.title) + "</h1>" +
        '<div id="stage">' + stage + "</div>" +
        '<p class="page-line" id="page-line">' + escapeHtml(line) + "</p>" +
        '<div class="dots" aria-hidden="true">' + dots + "</div>" +
        '<div class="turn">' +
          '<button type="button" class="turn-btn" id="page-back">' + backLabel + "</button>" +
          '<button type="button" class="turn-btn next" id="page-next">' + nextLabel + "</button>" +
        "</div>" +
      "</article>";
    if (onQuiz) bindQuiz(chapter);
    else if (PLAY[chapter.play]) PLAY[chapter.play]();
    document.getElementById("page-back").addEventListener("click", function () {
      if (page === 0) location.hash = "#/";
      else location.hash = "#/read/" + encodeURIComponent(chapter.id) + "/" + (page - 1);
    });
    document.getElementById("page-next").addEventListener("click", function () {
      if (!onQuiz) {
        location.hash = "#/read/" + encodeURIComponent(chapter.id) + "/" + (page + 1);
        return;
      }
      var next = chapters()[chapter.number];
      location.hash = next ? "#/read/" + encodeURIComponent(next.id) + "/0" : "#/";
    });
  }

  function playHtml(chapter) {
    if (chapter.play === "card-stand") return standHtml();
    if (chapter.play === "candle") return candleHtml();
    if (chapter.play === "seesaw") return seesawHtml();
    if (chapter.play === "stones") return stonesHtml();
    if (chapter.play === "stall") return stallHtml();
    if (chapter.play === "castle") return castleHtml();
    if (chapter.play === "stars") return starsHtml();
    if (chapter.play === "sky") return skyHtml();
    if (chapter.play === "piggy") return piggyHtml();
    return "";
  }

  function readout(id) {
    return '<p class="play-readout" id="' + id + '" aria-live="polite"></p>';
  }

  function standHtml() {
    return (
      '<div class="play" data-play="card-stand">' +
        '<svg viewBox="0 0 640 280" role="img" aria-label="A trading card on a wooden stand with a price tag.">' +
          '<rect x="40" y="150" width="560" height="28" rx="8" fill="#c4894a"/>' +
          '<rect x="80" y="178" width="18" height="70" fill="#a56b32"/>' +
          '<rect x="540" y="178" width="18" height="70" fill="#a56b32"/>' +
          '<rect x="230" y="36" width="120" height="160" rx="10" fill="#5b9fd4" stroke="#1b2230" stroke-width="3"/>' +
          '<polygon points="290,58 302,86 332,90 310,110 316,140 290,126 264,140 270,110 248,90 278,86" fill="#e6b450"/>' +
          '<g id="stand-tag"><rect x="390" y="70" width="110" height="64" rx="10" fill="#fff7e8" stroke="#e6b450" stroke-width="4"/>' +
          '<text id="stand-tag-text" x="445" y="112" text-anchor="middle" font-size="28" font-family="system-ui" font-weight="700" fill="#1b2230">$2</text></g>' +
          '<g id="stand-coins"></g>' +
        "</svg>" +
        '<label class="slider-label">Price tag <input id="stand-price" type="range" min="1" max="10" value="2"></label>' +
        '<div class="play-actions">' +
          '<button type="button" class="play-btn" id="stand-buy">Buy</button>' +
          '<button type="button" class="play-btn alt" id="stand-sell">Sell</button>' +
        "</div>" +
        readout("stand-readout") +
      "</div>"
    );
  }

  function candleHtml() {
    return (
      '<div class="play" data-play="candle">' +
        '<svg id="candle-svg" viewBox="0 0 360 300" role="img" aria-label="A big candle. Slide open, high, low, and close to change it."></svg>' +
        '<div class="slider-grid">' +
          slider("Open", "candle-open", 20, 80, 40) +
          slider("High", "candle-high", 20, 100, 85) +
          slider("Low", "candle-low", 0, 80, 25) +
          slider("Close", "candle-close", 20, 80, 70) +
        "</div>" +
        readout("candle-readout") +
      "</div>"
    );
  }

  function seesawHtml() {
    return (
      '<div class="play" data-play="seesaw">' +
        '<svg id="seesaw-svg" viewBox="0 0 640 280" role="img" aria-label="A bull and a bear on a seesaw with a price balloon."></svg>' +
        '<div class="play-actions">' +
          '<button type="button" class="play-btn" id="pick-bull" aria-pressed="true">Bull · up</button>' +
          '<button type="button" class="play-btn alt" id="pick-bear" aria-pressed="false">Bear · down</button>' +
        "</div>" +
        '<label class="slider-label">Price balloon <input id="balloon" type="range" min="0" max="100" value="50"></label>' +
        readout("seesaw-readout") +
      "</div>"
    );
  }

  function stonesHtml() {
    return (
      '<div class="play" data-play="stones">' +
        '<svg id="stones-svg" viewBox="0 0 640 240" role="img" aria-label="Stepping stones and a piggy bank."></svg>' +
        '<div class="play-actions">' +
          '<button type="button" class="play-btn" id="tick-up">+1 Tick</button>' +
          '<button type="button" class="play-btn alt" id="tick-down">−1 Tick</button>' +
          '<button type="button" class="play-btn" id="point-up">+1 Point</button>' +
        "</div>" +
        '<div class="play-actions" id="ticket-row"></div>' +
        readout("stones-readout") +
      "</div>"
    );
  }

  function stallHtml() {
    return (
      '<div class="play" data-play="stall">' +
        '<svg id="stall-svg" viewBox="0 0 640 240" role="img" aria-label="Buyers on the left and sellers on the right, with a gap between them."></svg>' +
        '<label class="slider-label">Your wait price <input id="limit-price" type="range" min="6" max="14" value="9"></label>' +
        '<label class="slider-label">Move the sellers <input id="ask-slide" type="range" min="6" max="14" value="14"></label>' +
        '<div class="play-actions">' +
          '<button type="button" class="play-btn" id="market-buy">Buy Now</button>' +
          '<button type="button" class="play-btn alt" id="limit-buy">Wait for My Price</button>' +
        "</div>" +
        readout("stall-readout") +
      "</div>"
    );
  }

  function castleHtml() {
    return (
      '<div class="play" data-play="castle">' +
        '<svg id="castle-svg" viewBox="0 0 640 220" role="img" aria-label="A flag, a shield, and a treasure chest."></svg>' +
        '<label class="slider-label">Shield <input id="shield-slide" type="range" min="1" max="9" value="6"></label>' +
        '<label class="slider-label">Treasure <input id="chest-slide" type="range" min="11" max="20" value="16"></label>' +
        readout("castle-readout") +
      "</div>"
    );
  }

  function starsHtml() {
    return (
      '<div class="play" data-play="stars">' +
        '<div class="star-row" id="star-row"></div>' +
        '<label class="slider-label">How often you win <input id="win-rate" type="range" min="0" max="100" step="10" value="40"></label>' +
        '<label class="slider-label">Big win coins <input id="avg-win" type="range" min="1" max="5" value="3"></label>' +
        '<label class="slider-label">Small loss coins <input id="avg-loss" type="range" min="1" max="5" value="1"></label>' +
        readout("stars-readout") +
      "</div>"
    );
  }

  function skyHtml() {
    return (
      '<div class="play" data-play="sky">' +
        '<svg id="sky-svg" viewBox="0 0 640 260" role="img" aria-label="A sky that changes from night to a busy day bell."></svg>' +
        '<div class="play-actions wrap" id="sky-buttons">' +
          '<button type="button" class="play-btn" data-sky="asia">Asia</button>' +
          '<button type="button" class="play-btn" data-sky="london">London</button>' +
          '<button type="button" class="play-btn" data-sky="open">NY Open</button>' +
          '<button type="button" class="play-btn" data-sky="midday">Midday</button>' +
          '<button type="button" class="play-btn" data-sky="close">NY Close</button>' +
        "</div>" +
        readout("sky-readout") +
      "</div>"
    );
  }

  function piggyHtml() {
    return (
      '<div class="play" data-play="piggy">' +
        '<svg id="piggy-svg" viewBox="0 0 640 220" role="img" aria-label="A piggy bank bar with a goal flag and a red safety line."></svg>' +
        '<div class="play-actions">' +
          '<button type="button" class="play-btn" id="mode-practice" aria-pressed="true">Practice</button>' +
          '<button type="button" class="play-btn alt" id="mode-club" aria-pressed="false">Club coins</button>' +
        "</div>" +
        '<div class="play-actions">' +
          '<button type="button" class="play-btn" id="piggy-win">+ Win</button>' +
          '<button type="button" class="play-btn alt" id="piggy-loss">− Loss</button>' +
        "</div>" +
        readout("piggy-readout") +
      "</div>"
    );
  }

  function slider(label, id, min, max, value) {
    return (
      '<label class="slider-label">' + label +
      ' <input id="' + id + '" type="range" min="' + min + '" max="' + max + '" value="' + value + '"></label>'
    );
  }

  var PLAY = {
    "card-stand": bindStand,
    candle: bindCandle,
    seesaw: bindSeesaw,
    stones: bindStones,
    stall: bindStall,
    castle: bindCastle,
    stars: bindStars,
    sky: bindSky,
    piggy: bindPiggy,
  };

  function bindStand() {
    var price = document.getElementById("stand-price");
    var bought = null;
    function coins(n, win) {
      var node = document.getElementById("stand-coins");
      var color = win ? "#1c7c66" : "#b94a3c";
      var blobs = "";
      var count = Math.min(6, Math.max(1, Math.abs(n)));
      for (var i = 0; i < count; i++) {
        blobs += '<circle cx="' + (80 + i * 28) + '" cy="' + (120 - (i % 2) * 10) + '" r="16" fill="' + color + '"/>';
      }
      node.innerHTML = blobs;
    }
    function paint() {
      document.getElementById("stand-tag-text").textContent = "$" + price.value;
    }
    function say(text) {
      document.getElementById("stand-readout").textContent = text;
    }
    price.addEventListener("input", function () {
      paint();
      if (bought === null) say("The tag says $" + price.value + ".");
    });
    document.getElementById("stand-buy").addEventListener("click", function () {
      bought = Number(price.value);
      document.getElementById("stand-coins").innerHTML = "";
      say("You bought the card for $" + bought + ". Now slide the tag.");
    });
    document.getElementById("stand-sell").addEventListener("click", function () {
      if (bought === null) {
        say("Tap Buy first.");
        return;
      }
      var now = Number(price.value);
      var diff = now - bought;
      coins(diff, diff >= 0);
      if (diff > 0) say("You sold for $" + now + ". Green coins! You made $" + diff + ".");
      else if (diff < 0) say("You sold for $" + now + ". Red coins. You lost $" + Math.abs(diff) + ".");
      else say("You sold for the same $" + now + ". No extra coins.");
      bought = null;
    });
    paint();
    say("Tap Buy to start.");
  }

  function bindCandle() {
    var open = document.getElementById("candle-open");
    var high = document.getElementById("candle-high");
    var low = document.getElementById("candle-low");
    var close = document.getElementById("candle-close");
    function y(price) {
      return 24 + (100 - Number(price)) * 2.4;
    }
    function draw() {
      var o = Number(open.value);
      var c = Number(close.value);
      var h = Math.max(Number(high.value), o, c);
      var l = Math.min(Number(low.value), o, c);
      high.value = String(h);
      low.value = String(l);
      var up = c >= o;
      var color = up ? "#1c7c66" : "#b94a3c";
      var top = y(Math.max(o, c));
      var bot = y(Math.min(o, c));
      var bodyH = Math.max(10, bot - top);
      var upper = y(h) < top - 4;
      var lower = y(l) > bot + 4;
      document.getElementById("candle-svg").innerHTML =
        '<line x1="150" y1="' + y(h) + '" x2="150" y2="' + y(l) + '" stroke="' + color + '" stroke-width="6"/>' +
        '<rect x="116" y="' + top + '" width="68" height="' + bodyH + '" rx="8" fill="' + color + '"/>' +
        '<circle cx="136" cy="' + (top + bodyH / 2) + '" r="4" fill="#fff"/><circle cx="164" cy="' + (top + bodyH / 2) + '" r="4" fill="#fff"/>' +
        '<text x="210" y="52" font-size="16" font-family="system-ui" font-weight="700" fill="' + (upper ? "#b8862c" : "#8a8172") + '">Upper wick</text>' +
        '<text x="210" y="150" font-size="16" font-family="system-ui" font-weight="700" fill="#1b2230">Body</text>' +
        '<text x="210" y="248" font-size="16" font-family="system-ui" font-weight="700" fill="' + (lower ? "#b8862c" : "#8a8172") + '">Lower wick</text>';
      document.getElementById("candle-readout").textContent = up
        ? "Green candle. It finished higher than it started."
        : "Red candle. It finished lower than it started.";
    }
    [open, high, low, close].forEach(function (node) {
      node.addEventListener("input", draw);
    });
    draw();
  }

  function bindSeesaw() {
    var side = "bull";
    var balloon = document.getElementById("balloon");
    function draw() {
      var price = Number(balloon.value);
      var tilt = (price - 50) / 4;
      var bullHappy = side === "bull" && price > 55;
      var bearHappy = side === "bear" && price < 45;
      var bull = bullHappy ? "#1c7c66" : "#8fb8ac";
      var bear = bearHappy ? "#b94a3c" : "#e0b2ac";
      document.getElementById("seesaw-svg").innerHTML =
        '<rect x="300" y="190" width="40" height="50" fill="#c4894a"/>' +
        '<g transform="rotate(' + (-tilt) + ' 320 190)">' +
          '<rect x="80" y="176" width="480" height="16" rx="8" fill="#e6b450"/>' +
          '<circle cx="140" cy="140" r="36" fill="' + bull + '"/>' +
          '<circle cx="118" cy="112" r="12" fill="' + bull + '"/><circle cx="162" cy="112" r="12" fill="' + bull + '"/>' +
          '<text x="140" y="146" text-anchor="middle" fill="#fff" font-size="14" font-family="system-ui" font-weight="700">Bull</text>' +
          '<circle cx="500" cy="140" r="36" fill="' + bear + '"/>' +
          '<circle cx="478" cy="108" r="14" fill="' + bear + '"/><circle cx="522" cy="108" r="14" fill="' + bear + '"/>' +
          '<text x="500" y="146" text-anchor="middle" fill="#fff" font-size="14" font-family="system-ui" font-weight="700">Bear</text>' +
        "</g>" +
        '<circle cx="' + (120 + price * 4) + '" cy="48" r="22" fill="#f25f5c"/>' +
        '<line x1="' + (120 + price * 4) + '" y1="70" x2="320" y2="176" stroke="#1b2230" stroke-width="2"/>';
      var line = "Slide the balloon.";
      if (bullHappy) line = "The bull cheers! You wanted up, and the price went up.";
      else if (bearHappy) line = "The bear cheers! You wanted down, and the price went down.";
      else if (price > 55) line = "Price went up. The bull side likes that.";
      else if (price < 45) line = "Price went down. The bear side likes that.";
      else line = "The seesaw is almost flat. Nudge the balloon.";
      document.getElementById("seesaw-readout").textContent = line;
      document.getElementById("pick-bull").setAttribute("aria-pressed", side === "bull" ? "true" : "false");
      document.getElementById("pick-bear").setAttribute("aria-pressed", side === "bear" ? "true" : "false");
    }
    document.getElementById("pick-bull").addEventListener("click", function () { side = "bull"; draw(); });
    document.getElementById("pick-bear").addEventListener("click", function () { side = "bear"; draw(); });
    balloon.addEventListener("input", draw);
    draw();
  }

  function bindStones() {
    var ticks = 0;
    var contracts = 1;
    var row = document.getElementById("ticket-row");
    for (var n = 1; n <= 5; n++) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "play-btn tiny";
      button.textContent = n + (n === 1 ? " ticket" : " tickets");
      button.setAttribute("data-tickets", String(n));
      button.addEventListener("click", function (event) {
        contracts = Number(event.currentTarget.getAttribute("data-tickets"));
        draw();
      });
      row.appendChild(button);
    }
    function draw() {
      var dollars = ticks * 0.5 * contracts;
      var hop = Math.max(0, Math.min(8, ticks));
      var x = 70 + hop * 60;
      document.getElementById("stones-svg").innerHTML =
        [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) {
          return '<ellipse cx="' + (70 + i * 60) + '" cy="170" rx="24" ry="12" fill="' + (i < hop ? "#1c7c66" : "#e6b450") + '"/>';
        }).join("") +
        '<circle cx="' + x + '" cy="120" r="22" fill="#5b9fd4"/>' +
        '<circle cx="' + (x - 8) + '" cy="114" r="3" fill="#fff"/><circle cx="' + (x + 8) + '" cy="114" r="3" fill="#fff"/>' +
        '<ellipse cx="560" cy="150" rx="50" ry="36" fill="#f0a0c0"/>' +
        '<rect x="530" y="130" width="16" height="18" rx="4" fill="#f7c5d8"/>' +
        '<text x="560" y="156" text-anchor="middle" font-size="16" font-family="system-ui" font-weight="700" fill="#1b2230">' +
          (dollars >= 0 ? "+" : "") + "$" + Math.abs(dollars).toFixed(2) + "</text>";
      Array.prototype.forEach.call(row.querySelectorAll("button"), function (node) {
        node.setAttribute("aria-pressed", node.getAttribute("data-tickets") === String(contracts) ? "true" : "false");
      });
      var sign = dollars > 0 ? "up" : dollars < 0 ? "down" : "flat";
      document.getElementById("stones-readout").textContent =
        contracts + (contracts === 1 ? " ticket. " : " tickets. ") +
        "The piggy is " + sign + " $" + Math.abs(dollars).toFixed(2) + ". One tick is $0.50. One point is $2.";
    }
    document.getElementById("tick-up").addEventListener("click", function () { ticks += 1; draw(); });
    document.getElementById("tick-down").addEventListener("click", function () { ticks -= 1; draw(); });
    document.getElementById("point-up").addEventListener("click", function () { ticks += 4; draw(); });
    draw();
  }

  function bindStall() {
    var askSlide = document.getElementById("ask-slide");
    var limit = document.getElementById("limit-price");
    var waiting = false;
    var note = "Buyers bid $10. Sellers ask $" + askSlide.value + ".";
    function draw() {
      var ask = Number(askSlide.value);
      var mine = Number(limit.value);
      if (waiting && ask <= mine) {
        waiting = false;
        note = "Filled! The sellers came down to $" + ask + ". That was your price.";
      }
      document.getElementById("stall-svg").innerHTML =
        '<rect x="30" y="40" width="200" height="150" rx="16" fill="#d7efe8"/>' +
        '<circle cx="100" cy="100" r="28" fill="#1c7c66"/>' +
        '<text x="100" y="106" text-anchor="middle" fill="#fff" font-size="16" font-family="system-ui" font-weight="700">Bid</text>' +
        '<text x="130" y="170" text-anchor="middle" fill="#1b2230" font-size="22" font-family="system-ui" font-weight="700">$10</text>' +
        '<rect x="250" y="70" width="140" height="90" rx="12" fill="#efe6cf"/>' +
        '<text x="320" y="110" text-anchor="middle" fill="#b8862c" font-size="18" font-family="system-ui" font-weight="700">Gap $' + (ask - 10) + "</text>" +
        '<text x="320" y="136" text-anchor="middle" fill="#1b2230" font-size="14" font-family="system-ui">spread</text>' +
        '<rect x="410" y="40" width="200" height="150" rx="16" fill="#f6ddd8"/>' +
        '<circle cx="520" cy="100" r="28" fill="#b94a3c"/>' +
        '<text x="520" y="106" text-anchor="middle" fill="#fff" font-size="16" font-family="system-ui" font-weight="700">Ask</text>' +
        '<text x="500" y="170" text-anchor="middle" fill="#1b2230" font-size="22" font-family="system-ui" font-weight="700">$' + ask + "</text>";
      document.getElementById("stall-readout").textContent = note;
    }
    askSlide.addEventListener("input", function () {
      if (!waiting) note = "Sellers moved. The ask is $" + askSlide.value + ".";
      draw();
    });
    limit.addEventListener("input", function () {
      if (!waiting) note = "You will wait for $" + limit.value + ".";
      draw();
    });
    document.getElementById("market-buy").addEventListener("click", function () {
      waiting = false;
      note = "Buy Now! You paid the ask, $" + askSlide.value + ", right away.";
      draw();
    });
    document.getElementById("limit-buy").addEventListener("click", function () {
      var ask = Number(askSlide.value);
      var mine = Number(limit.value);
      if (ask <= mine) {
        waiting = false;
        note = "Filled right away. The ask is already at your price.";
      } else {
        waiting = true;
        note = "Waiting at $" + mine + ". Slide the sellers down to fill it.";
      }
      draw();
    });
    draw();
  }

  function bindCastle() {
    var shield = document.getElementById("shield-slide");
    var chest = document.getElementById("chest-slide");
    function gcd(a, b) { return b ? gcd(b, a % b) : a; }
    function draw() {
      var stop = Number(shield.value);
      var target = Number(chest.value);
      var risk = 10 - stop;
      var reward = target - 10;
      var g = gcd(risk, reward) || 1;
      var xShield = 40 + stop * 26;
      var xChest = 40 + target * 26;
      document.getElementById("castle-svg").innerHTML =
        '<line x1="40" y1="120" x2="600" y2="120" stroke="#d9d0bc" stroke-width="8"/>' +
        '<path d="M' + xShield + ' 70 L' + (xShield + 28) + ' 82 V110 H' + (xShield - 28) + ' V82 Z" fill="#5b9fd4"/>' +
        '<rect x="' + (xChest - 24) + '" y="48" width="48" height="28" rx="4" fill="#b8862c"/>' +
        '<rect x="' + (xChest - 24) + '" y="36" width="48" height="16" rx="4" fill="#e6b450"/>' +
        '<path d="M300 150 V40" stroke="#1b2230" stroke-width="4"/>' +
        '<path d="M300 40 L330 55 H270 Z" fill="#c4453c"/>' +
        '<text x="300" y="180" text-anchor="middle" font-size="16" font-family="system-ui" font-weight="700" fill="#1b2230">Entry</text>';
      document.getElementById("castle-readout").textContent =
        "Risk " + risk + " coins. Reward " + reward + " coins. That is " + (risk / g) + " to " + (reward / g) + ".";
    }
    shield.addEventListener("input", draw);
    chest.addEventListener("input", draw);
    draw();
  }

  function bindStars() {
    var rate = document.getElementById("win-rate");
    var win = document.getElementById("avg-win");
    var loss = document.getElementById("avg-loss");
    var row = document.getElementById("star-row");
    for (var i = 0; i < 10; i++) {
      var star = document.createElement("span");
      star.className = "game-star";
      star.textContent = "★";
      row.appendChild(star);
    }
    function draw() {
      var wins = Math.round(Number(rate.value) / 10);
      var avgWin = Number(win.value);
      var avgLoss = Number(loss.value);
      var losses = 10 - wins;
      var gained = wins * avgWin;
      var lost = losses * avgLoss;
      var pnl = gained - lost;
      var stars = row.querySelectorAll(".game-star");
      Array.prototype.forEach.call(stars, function (node, index) {
        node.className = "game-star " + (index < wins ? "win" : "loss");
      });
      var factor = lost === 0 ? (gained > 0 ? "all wins" : "0") : (gained / lost).toFixed(1);
      document.getElementById("stars-readout").textContent =
        wins + " green stars. Piggy " + (pnl >= 0 ? "+" : "") + pnl + " coins. Profit factor " + factor + ".";
    }
    [rate, win, loss].forEach(function (node) { node.addEventListener("input", draw); });
    draw();
  }

  function bindSky() {
    var scenes = {
      asia: { sky: "#1d2a44", orb: "#f4efe3", orbY: 70, crowd: 2, wave: 18, line: "Night sky. A small quiet crowd." },
      london: { sky: "#f0c59a", orb: "#e6b450", orbY: 90, crowd: 4, wave: 28, line: "The sky gets light. More friends show up." },
      open: { sky: "#7ec8e3", orb: "#e6b450", orbY: 54, crowd: 8, wave: 58, line: "The big bell rings. The crowd is loud and the waves are tall." },
      midday: { sky: "#f6e27a", orb: "#e6b450", orbY: 46, crowd: 5, wave: 22, line: "High sun. The waves bounce in a little box. That is chop." },
      close: { sky: "#f0a07a", orb: "#c4453c", orbY: 80, crowd: 7, wave: 46, line: "The day bell is ending. People hurry. The waves jump again." },
    };
    function draw(key) {
      var scene = scenes[key];
      var people = "";
      for (var i = 0; i < scene.crowd; i++) {
        people += '<circle cx="' + (80 + i * 60) + '" cy="200" r="16" fill="' + (i % 2 ? "#1c7c66" : "#5b9fd4") + '"/>';
      }
      document.getElementById("sky-svg").innerHTML =
        '<rect x="0" y="0" width="640" height="170" fill="' + scene.sky + '"/>' +
        '<circle cx="520" cy="' + scene.orbY + '" r="28" fill="' + scene.orb + '"/>' +
        '<path d="M0 190 Q80 ' + (190 - scene.wave) + " 160 190 T320 190 T480 190 T640 190 V240 H0 Z\" fill=\"#1c7c66\"/>" +
        people;
      document.getElementById("sky-readout").textContent = scene.line;
      Array.prototype.forEach.call(document.querySelectorAll("[data-sky]"), function (node) {
        node.setAttribute("aria-pressed", node.getAttribute("data-sky") === key ? "true" : "false");
      });
    }
    document.getElementById("sky-buttons").addEventListener("click", function (event) {
      var button = event.target.closest("[data-sky]");
      if (!button) return;
      draw(button.getAttribute("data-sky"));
    });
    draw("open");
  }

  function bindPiggy() {
    var balance = 50;
    var club = false;
    function draw() {
      var floor = club ? 42 : 30;
      var goal = 80;
      var clamped = Math.max(0, Math.min(100, balance));
      var x = 40 + clamped * 5.4;
      var warn = balance <= floor;
      var won = balance >= goal;
      document.getElementById("piggy-svg").innerHTML =
        '<rect x="40" y="90" width="540" height="28" rx="14" fill="#efe6cf"/>' +
        '<rect x="40" y="90" width="' + (clamped * 5.4) + '" height="28" rx="14" fill="' + (warn ? "#b94a3c" : "#1c7c66") + '"/>' +
        '<line x1="' + (40 + floor * 5.4) + '" y1="70" x2="' + (40 + floor * 5.4) + '" y2="140" stroke="#c4453c" stroke-width="4"/>' +
        '<text x="' + (40 + floor * 5.4) + '" y="64" text-anchor="middle" font-size="14" font-family="system-ui" fill="#c4453c">Red line</text>' +
        '<path d="M' + (40 + goal * 5.4) + ' 150 V70" stroke="#1b2230" stroke-width="3"/>' +
        '<path d="M' + (40 + goal * 5.4) + " 70 l22 12 h-44 z\" fill=\"#e6b450\"/>" +
        '<circle cx="' + x + '" cy="104" r="16" fill="#f0a0c0" stroke="#1b2230"/>' +
        '<text x="320" y="190" text-anchor="middle" font-size="22" font-family="system-ui" font-weight="700" fill="#1b2230">' + balance + " coins</text>";
      var mode = club ? "Club coins. " : "Practice coins. ";
      var line = mode + "You have " + balance + " coins.";
      if (warn) line = mode + "You crossed the red safety line. The game can stop.";
      else if (won) line = mode + "You reached the flag!";
      document.getElementById("piggy-readout").textContent = line;
      document.getElementById("mode-practice").setAttribute("aria-pressed", club ? "false" : "true");
      document.getElementById("mode-club").setAttribute("aria-pressed", club ? "true" : "false");
    }
    document.getElementById("mode-practice").addEventListener("click", function () { club = false; draw(); });
    document.getElementById("mode-club").addEventListener("click", function () { club = true; draw(); });
    document.getElementById("piggy-win").addEventListener("click", function () { balance += 10; draw(); });
    document.getElementById("piggy-loss").addEventListener("click", function () { balance -= 8; draw(); });
    draw();
  }

  function quizHtml(chapter) {
    var choices = savedChoices(chapter.id);
    var blocks = chapter.quiz.map(function (question, index) {
      var picked = Object.prototype.hasOwnProperty.call(choices, String(index)) ? choices[String(index)] : null;
      var buttons = question.answers.map(function (answer, answerIndex) {
        var cls = "choice";
        if (picked !== null) {
          if (answerIndex === question.correct_index) cls += " correct";
          else if (answerIndex === picked) cls += " wrong";
        }
        return '<button type="button" class="' + cls + '" data-q="' + index + '" data-choice="' + answerIndex + '"' +
          (picked !== null ? " disabled" : "") + ">" + escapeHtml(answer) + "</button>";
      }).join("");
      return (
        '<article class="q-block">' +
          '<p class="q-num">Question ' + (index + 1) + "</p>" +
          "<p>" + escapeHtml(question.question) + "</p>" +
          '<div class="choices">' + buttons + "</div>" +
          '<div class="q-feedback">' + (picked !== null ? feedbackHtml(question, picked) : "") + "</div>" +
        "</article>"
      );
    }).join("");
    var done = quizFinished(chapter);
    return '<div class="quiz" id="quiz" data-play="quiz">' + blocks + '<div id="quiz-score">' + (done ? scoreHtml(chapter) : "") + "</div></div>";
  }

  function feedbackHtml(question, choice) {
    var ok = choice === question.correct_index;
    return '<div class="feedback ' + (ok ? "ok" : "no") + '"><strong>' + (ok ? "Yes!" : "Not this one.") + "</strong> " + escapeHtml(question.explanation) + "</div>";
  }

  function quizFinished(chapter) {
    var choices = savedChoices(chapter.id);
    return chapter.quiz.every(function (_question, index) {
      return Object.prototype.hasOwnProperty.call(choices, String(index));
    });
  }

  function scoreHtml(chapter) {
    var choices = savedChoices(chapter.id);
    var correct = 0;
    chapter.quiz.forEach(function (question, index) {
      if (choices[String(index)] === question.correct_index) correct += 1;
    });
    var ace = correct === chapter.quiz.length;
    var stars = ace
      ? '<div class="confetti" aria-hidden="true"><span>★</span><span>★</span><span>★</span><span>★</span><span>★</span></div>'
      : "";
    var note = ace ? "You got every one. The stars are yours!" : "Good try. The green buttons show the idea. Play it again if you want.";
    return stars + '<div class="quiz-score' + (ace ? " ace" : "") + '"><strong>' + correct + " of " + chapter.quiz.length + ".</strong> " + note + "</div>" +
      '<div class="score-actions"><button type="button" class="turn-btn" id="retake-quiz">Try again</button></div>';
  }

  function bindQuiz(chapter) {
    var root = document.getElementById("quiz");
    root.addEventListener("click", function (event) {
      if (event.target.closest("#retake-quiz")) {
        delete state.progress.quiz[chapter.id];
        state.progress.completed = state.progress.completed.filter(function (id) { return id !== chapter.id; });
        saveProgress();
        render();
        return;
      }
      var button = event.target.closest("[data-choice]");
      if (!button || button.disabled) return;
      var index = Number(button.getAttribute("data-q"));
      var choice = Number(button.getAttribute("data-choice"));
      if (!state.progress.quiz[chapter.id]) state.progress.quiz[chapter.id] = { choices: {} };
      var choices = state.progress.quiz[chapter.id].choices;
      if (Object.prototype.hasOwnProperty.call(choices, String(index))) return;
      choices[String(index)] = choice;
      if (quizFinished(chapter) && state.progress.completed.indexOf(chapter.id) === -1) {
        state.progress.completed.push(chapter.id);
      }
      saveProgress();
      var block = button.closest(".q-block");
      var question = chapter.quiz[index];
      Array.prototype.forEach.call(block.querySelectorAll(".choice"), function (node) {
        node.disabled = true;
        var answerIndex = Number(node.getAttribute("data-choice"));
        if (answerIndex === question.correct_index) node.classList.add("correct");
        if (answerIndex === choice && choice !== question.correct_index) node.classList.add("wrong");
      });
      block.querySelector(".q-feedback").innerHTML = feedbackHtml(question, choice);
      if (quizFinished(chapter)) document.getElementById("quiz-score").innerHTML = scoreHtml(chapter);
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
          chapterId: chapter.id,
          chapterNumber: chapter.number,
          chapterTitle: chapter.title,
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
      '<p class="lede">Tap a card. It flips. The back tells you the word in one sentence.</p>' +
      '<div class="sheet">' +
        '<label for="glossary-search" class="unit-label">Search</label>' +
        '<input class="search" id="glossary-search" type="search" placeholder="Try tick, bull, piggy…">' +
        '<div class="filters" id="glossary-categories">' + chips + "</div>" +
        '<div class="flip-grid" id="glossary-list"></div>' +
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
      return (item.term + " " + item.definition + " " + item.example).toLowerCase().indexOf(q) !== -1;
    });
    var html = shown.length ? shown.map(function (item) {
      return (
        '<button type="button" class="flip" data-term="' + escapeHtml(item.term) + '" aria-pressed="false">' +
          '<span class="flip-inner">' +
            '<span class="flip-face front">' + icon(item.icon) + "<strong>" + escapeHtml(item.term) + "</strong></span>" +
            '<span class="flip-face back"><strong>' + escapeHtml(item.term) + "</strong><span>" + escapeHtml(item.definition) + "</span>" +
              (item.example ? '<span class="ex">' + escapeHtml(item.example) + "</span>" : "") +
            "</span>" +
          "</span>" +
        "</button>"
      );
    }).join("") : '<p class="empty">No cards match.</p>';
    var node = document.getElementById("glossary-list");
    node.innerHTML = html;
    if (!node.dataset.bound) {
      node.dataset.bound = "yes";
      node.addEventListener("click", function (event) {
        var card = event.target.closest(".flip");
        if (!card) return;
        var on = card.classList.toggle("is-flipped");
        card.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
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
