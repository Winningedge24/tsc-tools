(function () {
  "use strict";

  var labels = { up: "Uptrend", down: "Downtrend", noise: "Noise / range" };

  function shuffled(values, random) {
    var result = values.slice();
    for (var i = result.length - 1; i > 0; i--) {
      var j = Math.floor(random() * (i + 1));
      var saved = result[i];
      result[i] = result[j];
      result[j] = saved;
    }
    return result;
  }

  function between(random, low, high) {
    return low + random() * (high - low);
  }

  function buildChart(answer, random) {
    var pivots = [];
    var candles = [];
    var base = between(random, 80, 240);
    var span = between(random, 9, 18);
    var stride = between(random, 1.6, 6);
    var direction = answer === "up" ? 1 : answer === "down" ? -1 : 0;
    var lowOffsets = shuffled([0.05, 0.28, -0.22, 0.19, -0.12], random);
    var highOffsets = shuffled([-0.05, -0.21, 0.31, -0.14, 0.16], random);
    var highFirst = random() < 0.5;

    for (var pair = 0; pair < 5; pair++) {
      for (var turn = 0; turn < 2; turn++) {
        var high = highFirst ? turn === 0 : turn === 1;
        var offset = high ? highOffsets[pair] : lowOffsets[pair];
        var price = base + (high ? span : 0) + (direction
          ? direction * stride * pair + between(random, -0.35, 0.35)
          : offset * span);
        pivots.push({ kind: high ? "high" : "low", price: price });
      }
    }

    function addCandle(close, low, high, turn) {
      var previous = candles.length ? candles[candles.length - 1].close : close;
      var open = Math.max(low, Math.min(high, previous + (close - previous) * random() * 0.5));
      var wick = between(random, 0.2, 1.1);
      var candle = {
        open: open,
        close: close,
        high: Math.min(high, Math.max(open, close) + wick),
        low: Math.max(low, Math.min(open, close) - wick)
      };
      if (turn) turn.bar = candles.length;
      candles.push(candle);
    }

    var first = pivots[0];
    addCandle(first.price, first.price - (first.kind === "high" ? 1 : 0), first.price + (first.kind === "low" ? 1 : 0), first);
    pivots.slice(1).forEach(function (end, index) {
      var start = pivots[index];
      var size = Math.round(between(random, 4, 9));
      var low = Math.min(start.price, end.price);
      var high = Math.max(start.price, end.price);
      for (var j = 1; j <= size; j++) {
        var fraction = j / size;
        var wiggle = between(random, -0.15, 0.15) * Math.sin(fraction * Math.PI);
        var close = start.price + (end.price - start.price) * (fraction + wiggle);
        var isTurn = j === size;
        if (!isTurn) {
          var inset = Math.min(0.45, (high - low) / 4);
          addCandle(Math.max(low + inset, Math.min(high - inset, close)), low + inset, high - inset);
        } else {
          addCandle(end.price, low, high, end);
        }
      }
    });
    return { candles: candles, pivots: pivots, answer: answer };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { buildChart: buildChart, shuffled: shuffled };
    return;
  }

  var canvas = document.getElementById("chart");
  if (!canvas) return;
  var context = canvas.getContext("2d");
  var roundLabel = document.getElementById("round");
  var scoreLabel = document.getElementById("score");
  var streakLabel = document.getElementById("streak");
  var choices = Array.from(document.querySelectorAll("[data-answer]"));
  var feedback = document.getElementById("feedback");
  var next = document.getElementById("next");
  var table = document.getElementById("candle-data");
  var deck, round, correct, streak, answered, chart;
  var priceFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function draw() {
    if (!context || !chart) return;
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    if (!width || !height) return;
    var dpi = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpi);
    canvas.height = Math.round(height * dpi);
    context.setTransform(dpi, 0, 0, dpi, 0, 0);
    var style = getComputedStyle(canvas);
    var ink = style.getPropertyValue("--ink").trim();
    var background = style.getPropertyValue("--bg").trim();
    var line = style.getPropertyValue("--line").trim();
    var up = style.getPropertyValue("--ok").trim();
    var down = style.getPropertyValue("--danger").trim();
    var marker = style.getPropertyValue("--accent-ink").trim();
    var candles = chart.candles;
    var min = Math.min.apply(null, candles.map(function (bar) { return bar.low; }));
    var max = Math.max.apply(null, candles.map(function (bar) { return bar.high; }));
    var margin = (max - min) * 0.17;
    min -= margin;
    max += margin;
    var left = 13, right = width - 54, top = 10, bottom = height - 12;
    var step = (right - left) / candles.length;
    var bodyWidth = Math.max(1.5, step * 0.64);

    function x(index) { return left + (index + 0.5) * step; }
    function y(value) { return bottom - (value - min) / (max - min) * (bottom - top); }

    context.font = "11px system-ui";
    context.textBaseline = "middle";
    for (var row = 0; row <= 4; row++) {
      var price = min + (max - min) * row / 4;
      var lineY = y(price);
      context.strokeStyle = line;
      context.beginPath();
      context.moveTo(left, lineY);
      context.lineTo(right, lineY);
      context.stroke();
      context.fillStyle = ink;
      context.fillText(priceFormat.format(price), right + 6, lineY);
    }

    candles.forEach(function (bar, i) {
      var barX = x(i);
      context.strokeStyle = context.fillStyle = bar.close >= bar.open ? up : down;
      context.beginPath();
      context.moveTo(barX, y(bar.high));
      context.lineTo(barX, y(bar.low));
      context.stroke();
      context.fillRect(barX - bodyWidth / 2, y(Math.max(bar.open, bar.close)), bodyWidth,
        Math.max(1.25, Math.abs(y(bar.open) - y(bar.close))));
    });

    if (!answered) return;
    ["high", "low"].forEach(function (kind) {
      var points = chart.pivots.filter(function (point) { return point.kind === kind; });
      context.strokeStyle = marker;
      context.setLineDash([3, 4]);
      context.beginPath();
      points.forEach(function (point, index) {
        if (index) context.lineTo(x(point.bar), y(point.price));
        else context.moveTo(x(point.bar), y(point.price));
      });
      context.stroke();
      context.setLineDash([]);
      points.forEach(function (point, index) {
        var prior = points[index - 1];
        var letter = kind === "high" ? "H" : "L";
        var change = prior ? point.price - prior.price : 0;
        var label = !prior || Math.abs(change) < 0.25 ? letter : (change > 0 ? "H" : "L") + letter;
        var labelX = Math.max(left + 7, Math.min(right - 7, x(point.bar)));
        var labelY = y(point.price) + (kind === "high" ? -11 : 11);
        var labelWidth = context.measureText(label).width + 6;
        context.fillStyle = background;
        context.fillRect(labelX - labelWidth / 2, labelY - 6, labelWidth, 12);
        context.fillStyle = marker;
        context.textAlign = "center";
        context.fillText(label, labelX, labelY);
        context.textAlign = "left";
      });
    });
  }

  function updateStats() {
    roundLabel.textContent = "Round " + (round + 1) + " of " + deck.length;
    scoreLabel.textContent = "Correct " + correct + " / " + (round + Number(answered));
    streakLabel.textContent = "Streak " + streak;
  }

  function showRound() {
    answered = false;
    chart = buildChart(deck[round], Math.random);
    canvas.setAttribute("aria-label", "Candlestick chart for round " + (round + 1));
    feedback.textContent = "";
    next.hidden = true;
    choices.forEach(function (choice) {
      choice.disabled = false;
      delete choice.dataset.result;
    });
    table.replaceChildren();
    chart.candles.forEach(function (bar, i) {
      var row = table.insertRow();
      row.insertCell().textContent = String(i + 1);
      ["open", "high", "low", "close"].forEach(function (key) {
        row.insertCell().textContent = priceFormat.format(bar[key]);
      });
    });
    updateStats();
    draw();
  }

  function start() {
    deck = shuffled(Array.from({ length: 12 }, function (_, i) { return ["up", "down", "noise"][i % 3]; }), Math.random);
    round = correct = streak = 0;
    showRound();
  }

  var explanations = {
    up: "The marked highs rise (HH), and the marked pullbacks also bottom higher (HL).",
    down: "The marked lows fall (LL), and the rebounds also peak lower (LH).",
    noise: "The swings overlap. The highs and lows do not both keep moving in the same direction."
  };

  function answer(choice) {
    if (answered) return;
    answered = true;
    var selected = choice.dataset.answer;
    var right = selected === chart.answer;
    if (right) {
      correct++;
      streak++;
    } else streak = 0;
    choices.forEach(function (button) {
      button.disabled = true;
      if (button.dataset.answer === chart.answer) button.dataset.result = "correct";
      else if (button === choice) button.dataset.result = "incorrect";
    });
    var message = (right ? "Correct. " : "You chose " + labels[selected] + ". ") +
      labels[chart.answer] + ". " + explanations[chart.answer];
    if (round + 1 === deck.length) message += " Final score: " + correct + " of " + deck.length + ".";
    feedback.textContent = message;
    canvas.setAttribute("aria-label", "Candlestick chart with marked swings. " + explanations[chart.answer]);
    next.textContent = round + 1 === deck.length ? "Play again" : "Next chart";
    next.hidden = false;
    updateStats();
    draw();
    next.focus();
  }

  choices.forEach(function (choice) { choice.addEventListener("click", function () { answer(choice); }); });
  next.addEventListener("click", function () {
    if (round + 1 === deck.length) start();
    else {
      round++;
      showRound();
    }
    choices[0].focus();
  });
  document.addEventListener("keydown", function (event) {
    if (answered || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target.closest("input, select, textarea, [contenteditable]")) return;
    var key = Number(event.key);
    if (key >= 1 && key <= 3 && event.key.length === 1) answer(choices[key - 1]);
  });
  if (window.ResizeObserver) new ResizeObserver(draw).observe(canvas);
  else window.addEventListener("resize", draw);
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  start();
})();