(function () {
  "use strict";

  var model = window.PriceActionPatterns;
  var progressKey = "tsc-price-action-level";
  var unlocked = 0;
  try { unlocked = Math.max(0, Math.min(model.levels.length - 1, Math.floor(Number(localStorage.getItem(progressKey))) || 0)); }
  catch (error) { /* keep progression for this visit */ }

  var canvas = document.getElementById("chart");
  if (!canvas) return;
  var context = canvas.getContext("2d");
  var roundLabel = document.getElementById("round");
  var scoreLabel = document.getElementById("score");
  var streakLabel = document.getElementById("streak");
  var choices = [];
  var answers = document.getElementById("answers");
  var levelSelect = document.getElementById("level");
  var level;
  var history = window.PriceActionHistory;
  var realData = null;
  var realMode = false;
  var playbookMode = false;
  var playbookRules = document.getElementById('playbook-rules');
  var fileInput = document.getElementById("history-file");
  var importStatus = document.getElementById("history-status");
  var modeButton = document.getElementById("history-mode");
  var levelControls = document.querySelector(".drill-level");
  var rules = document.getElementById("history-rules");
  var chartSource = document.getElementById("chart-source");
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
    var candles = displayedCandles();
    var min = Math.min.apply(null, candles.map(function (bar) { return bar.low; }));
    var max = Math.max.apply(null, candles.map(function (bar) { return bar.high; }));
    if (realMode && !playbookMode) {
      min = Math.min(min, chart.target, chart.failure);
      max = Math.max(max, chart.target, chart.failure);
    }
    var margin = Math.max(0.25, (max - min) * 0.17);
    min -= margin;
    max += margin;
    var left = 13, right = width - 76, top = 10, bottom = height - 12;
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

    if (realMode) {
      if (answered) {
        context.fillStyle = line;
        context.globalAlpha = 0.24;
        var split = left + chart.candles.length * step;
        context.fillRect(split, top, right - split, bottom - top);
        context.globalAlpha = 1;
      }
      var levels = playbookMode
        ? (answered && Number.isFinite(chart.boundary) ? [[chart.boundary, "Trigger"]] : [])
        : [[chart.boundary, "Break"], [chart.target, "Target"], [chart.failure, "Fail"]];
      levels.forEach(function (level) {
        var lineY = y(level[0]);
        context.strokeStyle = marker;
        context.setLineDash([4, 4]);
        context.beginPath();
        context.moveTo(left, lineY);
        context.lineTo(right, lineY);
        context.stroke();
        context.setLineDash([]);
        context.fillStyle = ink;
        context.fillText(level[1], left + 2, lineY - 7);
      });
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
    context.fillStyle = marker;
    chart.marks.forEach(function (point) {
      context.beginPath();
      context.arc(x(point.bar), y(point.price) + (point.above ? -8 : 8), 3.4, 0, Math.PI * 2);
      context.fill();
    });
  }

  function updateStats() {
    roundLabel.textContent = "Round " + (round + 1) + " of " + deck.length;
    scoreLabel.textContent = (playbookMode ? "Playbook points " : "Correct ") + correct + " / " + (round + Number(answered));
    streakLabel.textContent = (playbookMode ? "Playbook streak " : "Streak ") + streak;
  }

  function showRound() {
    answered = false;
    chart = realMode ? history.chart(realData, deck[round]) : model.buildChart(deck[round], level, Math.random);
    canvas.setAttribute("aria-label", "Candlestick chart for round " + (round + 1));
    feedback.textContent = "";
    next.hidden = true;
    choices.forEach(function (choice) {
      choice.disabled = false;
      delete choice.dataset.result;
    });
    paintCandleTable();
    updateStats();
    draw();
  }

  function displayedCandles() {
    return realMode && answered ? chart.candles.concat(chart.future) : chart.candles;
  }

  function paintCandleTable() {
    table.replaceChildren();
    displayedCandles().forEach(function (bar, i) {
      var row = table.insertRow();
      row.insertCell().textContent = (i >= chart.candles.length ? "Reveal " : "") + String(i + 1);
      ["open", "high", "low", "close"].forEach(function (key) {
        row.insertCell().textContent = priceFormat.format(bar[key]);
      });
    });
  }

  function showLevels() {
    levelSelect.replaceChildren();
    model.levels.forEach(function (group, i) {
      var option = document.createElement("option");
      option.value = String(i);
      option.textContent = "Level " + (i + 1) + " · " + group.name + (i > unlocked ? " (locked)" : "");
      option.disabled = i > unlocked;
      levelSelect.appendChild(option);
    });
    levelSelect.value = String(level);
  }

  function start(selection) {
    level = selection;
    deck = realMode ? history.deck(realData, Math.random, playbookMode) : model.deckFor(level, Math.random);
    levelControls.hidden = realMode;
    rules.hidden = !realMode || playbookMode;
    playbookRules.hidden = !playbookMode;
    chartSource.textContent = realMode ? "Historical candles · 5 minutes" : "Simulated futures-style candles";
    modeButton.value = playbookMode ? "playbook" : realMode ? "breakout" : "simulated";
    round = correct = streak = 0;
    showLevels();
    answers.replaceChildren();
    var historicalLabels = playbookMode ? history.playbookLabels : history.labels;
    var keys = realMode ? Object.keys(historicalLabels) : model.levels[level].keys;
    choices = keys.map(function (key, i) {
      var button = document.createElement("button");
      var shortcut = document.createElement("kbd");
      button.type = "button";
      button.dataset.answer = key;
      button.append(document.createTextNode((realMode ? historicalLabels[key] : model.patterns[key].label) + " "));
      shortcut.textContent = String(i + 1);
      button.appendChild(shortcut);
      button.addEventListener("click", function () { answer(button); });
      answers.appendChild(button);
      return button;
    });
    showRound();
  }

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
    if (realMode) {
      var historicalLabels = playbookMode ? history.playbookLabels : history.labels;
      var explanation = playbookMode ? playbookFeedback() : chart.answer === "stall"
        ? "No candle closed past either threshold in the next 12 bars."
        : "Bar " + chart.hit + " after your answer point first closed " +
          (chart.answer === "follow" ? "past the target." : "past the failure line.");
      var historicalMessage = (right ? "Correct. " : "You chose " + historicalLabels[selected] + ". ") +
        historicalLabels[chart.answer] + ". " + explanation + " The shaded area shows all 12 subsequent candles.";
      if (playbookMode) {
        var move = chart.future[chart.future.length - 1].close - chart.candles[chart.candles.length - 1].close;
        historicalMessage += " After 12 candles, price closed " + (move === 0 ? "unchanged." :
          priceFormat.format(Math.abs(move)) + " points " + (move > 0 ? "higher." : "lower."));
      }
      if (round + 1 === deck.length) historicalMessage += " Final score " + correct + " of " + deck.length + ".";
      feedback.textContent = historicalMessage;
      canvas.setAttribute("aria-label", "Historical chart with 12 subsequent candles revealed. " + explanation);
      paintCandleTable();
      next.textContent = round + 1 === deck.length ? "Play again" : "Next chart";
      next.hidden = false;
      updateStats();
      draw();
      next.focus();
      return;
    }
    var pattern = model.patterns[chart.answer];
    var message = (right ? "Correct. " : "You chose " + model.patterns[selected].label + ". ") +
      pattern.label + ". " + pattern.explanation;
    var finished = round + 1 === deck.length;
    var advance = finished && correct >= 6 && level < model.levels.length - 1;
    if (finished) {
      message += " Final score: " + correct + " of " + deck.length + ".";
      if (advance && level === unlocked) {
        unlocked++;
        try { localStorage.setItem(progressKey, String(unlocked)); }
        catch (error) { /* keep progression for this visit */ }
        showLevels();
        message += " Level " + (unlocked + 1) + " unlocked.";
      }
    }
    feedback.textContent = message;
    canvas.setAttribute("aria-label", "Chart with swing landmarks. " + pattern.explanation);
    next.textContent = !finished ? "Next chart" : advance ? "Next level" :
      level === model.levels.length - 1 ? "Play again" : "Retry level";
    next.hidden = false;
    updateStats();
    draw();
    next.focus();
  }

  function playbookFeedback() {
    var reason;
    if (chart.answer === "take") reason = "Price closed above the trigger while the pullback still qualified.";
    else if (chart.answer === "wait") reason = "The setup was forming, but price had not closed above the trigger.";
    else if (chart.setup === "Prior swing low broken") reason = "The pullback broke the last confirmed higher low.";
    else if (chart.setup === "Entry already extended") reason = "Price had already moved beyond the pullback entry window.";
    else reason = "There was no qualifying uptrend or bullish continuation structure at this point.";
    return chart.setup + ". " + reason;
  }

  fileInput.addEventListener("change", async function () {
    var file = fileInput.files[0];
    if (!file) return;
    fileInput.disabled = true;
    modeButton.disabled = true;
    importStatus.textContent = "Reading candles from " + file.name + "…";
    try {
      realData = await history.load(file);
      realMode = true;
      var playbookCount = Object.values(realData.playbook).reduce(function (sum, group) { return sum + group.length; }, 0);
      var breakoutCount = Object.values(realData.groups).reduce(function (sum, group) { return sum + group.length; }, 0);
      playbookMode = playbookCount > 0;
      modeButton.querySelector('[value="playbook"]').disabled = !playbookCount;
      modeButton.querySelector('[value="breakout"]').disabled = !breakoutCount;
      modeButton.hidden = false;
      importStatus.textContent = file.name + " · " + playbookCount.toLocaleString() + " playbook windows";
      start(level);
    } catch (error) {
      importStatus.textContent = error.message || "Could not read this CSV.";
    } finally {
      fileInput.value = "";
      fileInput.disabled = false;
      modeButton.disabled = false;
    }
  });
  modeButton.addEventListener("change", function () {
    if (!realData) return;
    playbookMode = modeButton.value === "playbook";
    realMode = modeButton.value !== "simulated";
    start(level);
  });

  levelSelect.addEventListener("change", function () {
    var value = Number(levelSelect.value);
    if (Number.isInteger(value) && value >= 0 && value <= unlocked && value !== level) start(value);
  });
  next.addEventListener("click", function () {
    if (!answered) return;
    if (round + 1 === deck.length) start(!realMode && correct >= 6 && level < model.levels.length - 1 ? level + 1 : level);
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
    if (key >= 1 && key <= choices.length && event.key.length === 1) answer(choices[key - 1]);
  });
  if (window.ResizeObserver) new ResizeObserver(draw).observe(canvas);
  else window.addEventListener("resize", draw);
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  start(unlocked);
})();