(function () {
  "use strict";

  var route = new URLSearchParams(location.search).get("mode");
  if (route !== "standard" && route !== "historical") return;
  var historical = route === "historical";
  document.getElementById("games-library").hidden = true;
  document.getElementById("games-player").hidden = false;
  document.getElementById("historical-setup").hidden = !historical;
  var roundCard = document.getElementById("game-round");
  roundCard.hidden = historical;
  if (historical) {
    document.getElementById("game-title").textContent = "Historical Price Action";
    document.title = "Historical Price Action · TSC Tools";
  } else {
    document.title = "Price Action Drill · TSC Tools";
  }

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
  var levelControls = roundCard.querySelector(".drill-level");
  var rules = document.getElementById("history-rules");
  var chartSource = document.getElementById("chart-source");
  var tradePanel = document.getElementById("trade-plan");
  var tradeSide = document.getElementById("trade-side");
  var tradeTarget = document.getElementById("trade-target");
  var tradeStop = document.getElementById("trade-stop");
  var tradeSkip = document.getElementById("trade-skip");
  var tradeEntry = document.getElementById("trade-entry");
  var tradePreview = document.getElementById("trade-preview");
  var tradeScore = document.getElementById("trade-score");
  var netPoints, netRisk, tradesTaken, skips, reads;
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
    var plan = realMode ? currentTrade() : null;
    if (plan) {
      min = Math.min(min, plan.target, plan.stop);
      max = Math.max(max, plan.target, plan.stop);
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
      if (plan) levels.push([plan.target, "Your target", up], [plan.stop, "Your stop", down]);
      levels.forEach(function (level) {
        var lineY = y(level[0]);
        context.strokeStyle = level[2] || marker;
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
    scoreLabel.textContent = (playbookMode ? "Playbook points " : "Correct ") + correct + " / " +
      (realMode ? reads : round + Number(answered));
    if (realMode) {
      tradeScore.textContent = "Practice P&L " + signedPoints(netPoints) + " pts · " +
        signedPoints(netRisk) + "R · " + tradesTaken + " trades · " + skips + " skips";
    }
    streakLabel.textContent = (playbookMode ? "Playbook streak " : "Streak ") + streak;
  }

  function showRound() {
    answered = false;
    chart = realMode ? history.chart(realData, deck[round]) : model.buildChart(deck[round], level, Math.random);
    canvas.setAttribute("aria-label", "Candlestick chart for round " + (round + 1));
    feedback.textContent = "";
    next.hidden = true;
    if (realMode) {
      tradeSide.value = "";
      var entry = chart.candles[chart.candles.length - 1].close;
      var risk = Number.isFinite(chart.failure) ? Math.abs(entry - chart.failure) : 5;
      var reward = Number.isFinite(chart.target) ? Math.abs(chart.target - entry) : risk * 2;
      tradeStop.value = Math.max(0.25, Math.round(risk * 4) / 4);
      tradeTarget.value = Math.max(0.25, Math.round(reward * 4) / 4);
      tradeEntry.textContent = "Entry at the last close: " + priceFormat.format(entry) +
        ". Set your bracket, then answer to reveal.";
      setTradeEnabled(true);
      updateTradePreview();
    }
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
    netPoints = netRisk = tradesTaken = skips = reads = 0;
    tradePanel.hidden = tradeScore.hidden = !realMode;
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
    var plan = realMode && choice ? currentTrade() : null;
    var readOnly = realMode && tradeSide.value === "flat";
    if (realMode && choice && !plan && !readOnly) {
      feedback.textContent = "Choose Long or Short and enter a valid target and stop, or use Skip & reveal.";
      if (!tradeSide.value) tradeSide.focus();
      return;
    }
    if (realMode && !choice) tradeSide.value = "";
    answered = true;
    var selected = choice ? choice.dataset.answer : "";
    if (realMode && choice) reads++;
    var right = selected === chart.answer;
    if (right) {
      correct++;
      streak++;
    } else if (choice) streak = 0;
    choices.forEach(function (button) {
      button.disabled = true;
      if (button.dataset.answer === chart.answer) button.dataset.result = "correct";
      else if (button === choice) button.dataset.result = "incorrect";
    });
    if (realMode) {
      var historicalLabels = playbookMode ? history.playbookLabels : history.labels;
      var explanation = playbookMode ? playbookFeedback() : breakoutFeedback();
      var historicalMessage = (!choice ? "Skipped. " : right ? "Correct. " : "Incorrect. You chose " + historicalLabels[selected] + ". ") +
        historicalLabels[chart.answer] + ". " + explanation + " The shaded area shows all 12 subsequent candles.";
      if (playbookMode) {
        var move = chart.future[chart.future.length - 1].close - chart.candles[chart.candles.length - 1].close;
        historicalMessage += " After 12 candles, price closed " + (move === 0 ? "unchanged." :
          priceFormat.format(Math.abs(move)) + " points " + (move > 0 ? "higher." : "lower."));
      }
      if (plan) {
        var result = simulateTrade(plan, chart.future);
        tradesTaken++;
        netPoints += result.points;
        netRisk += result.points / plan.risk;
        historicalMessage += " " + result.reason + " Exit " + priceFormat.format(result.exit) +
          " (" + signedPoints(result.points) + " pts, " + signedPoints(result.points / plan.risk) + "R).";
      } else {
        skips++;
        historicalMessage += " No trade taken. Practice P&L: 0 points.";
      }
      setTradeEnabled(false);
      if (round + 1 === deck.length) historicalMessage += " Final chart score " + correct + " of " + reads + ".";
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
    var message = (right ? "Correct. " : "Incorrect. You chose " + model.patterns[selected].label + ". ") +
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

  function signedPoints(value) {
    return (value > 0 ? "+" : "") + priceFormat.format(value);
  }

  function currentTrade() {
    if (!chart || (tradeSide.value !== "long" && tradeSide.value !== "short")) return null;
    var direction = tradeSide.value === "long" ? 1 : -1;
    var entry = chart.candles[chart.candles.length - 1].close;
    var reward = tradeTarget.valueAsNumber, risk = tradeStop.valueAsNumber;
    if (!Number.isFinite(reward) || !Number.isFinite(risk) || reward <= 0 || risk <= 0 ||
        !tradeTarget.validity.valid || !tradeStop.validity.valid) return null;
    return { direction: direction, entry: entry, risk: risk,
      target: entry + direction * reward, stop: entry - direction * risk };
  }

  function simulateTrade(plan, future) {
    var exit = future[future.length - 1].close;
    var reason = "Neither order filled. Closed at the end of candle " + future.length + ".";
    for (var i = 0; i < future.length; i++) {
      var bar = future[i];
      var stopAtOpen = (bar.open - plan.stop) * plan.direction <= 0;
      var targetAtOpen = (bar.open - plan.target) * plan.direction >= 0;
      var stop = plan.direction > 0 ? bar.low <= plan.stop : bar.high >= plan.stop;
      var target = plan.direction > 0 ? bar.high >= plan.target : bar.low <= plan.target;
      if (stopAtOpen) {
        exit = bar.open;
        reason = "Candle " + (i + 1) + " opened through your stop.";
      } else if (targetAtOpen) {
        exit = plan.target;
        reason = "Candle " + (i + 1) + " opened at or beyond your target.";
      } else if (stop) {
        exit = plan.stop;
        reason = target ? "Both levels traded within candle " + (i + 1) + ". Stop counted first." :
          "Your stop was hit on candle " + (i + 1) + ".";
      } else if (target) {
        exit = plan.target;
        reason = "Your target was hit on candle " + (i + 1) + ".";
      } else continue;
      break;
    }
    return { exit: exit, points: (exit - plan.entry) * plan.direction, reason: reason };
  }

  function setTradeEnabled(enabled) {
    [tradeSide, tradeTarget, tradeStop, tradeSkip].forEach(function (control) { control.disabled = !enabled; });
  }

  function updateTradePreview() {
    var plan = currentTrade();
    tradePreview.textContent = plan ? "Target " + priceFormat.format(plan.target) +
      " · Stop " + priceFormat.format(plan.stop) : "";
    draw();
  }

  [tradeSide, tradeTarget, tradeStop].forEach(function (control) {
    control.addEventListener("input", updateTradePreview);
  });
  tradeSkip.addEventListener("click", function () { if (realMode && chart) answer(null); });

  function breakoutFeedback() {
    if (chart.answer === "stall") {
      return "None of the next 12 candles closed past the target at " + priceFormat.format(chart.target) +
        " or the failure line at " + priceFormat.format(chart.failure) + ".";
    }
    var targetHit = chart.answer === "follow";
    var threshold = targetHit ? chart.target : chart.failure;
    var side = (targetHit ? chart.direction > 0 : chart.direction < 0) ? "above" : "below";
    var value = chart.future[chart.hit - 1].close;
    return "Candle " + chart.hit + " closed at " + priceFormat.format(value) + ", at or " + side + " the " +
      (targetHit ? "target" : "failure line") + " at " + priceFormat.format(threshold) + ". It reached that level first.";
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

  var saved = document.getElementById("saved-history");
  var playSaved = document.getElementById("play-saved-history");
  var store = window.TscBacktestStore;
  var savedKey = "tsc-games-historical-dataset";
  var selectedId = "";
  var busy = false;
  var catalogRequest = 0;

  function rememberDataset(id) {
    selectedId = id || "";
    try { localStorage.setItem(savedKey, selectedId); } catch (error) { /* storage may be blocked */ }
  }

  function setBusy(value) {
    busy = value;
    fileInput.disabled = value;
    modeButton.disabled = value;
    saved.disabled = value;
    playSaved.disabled = value || !saved.value;
  }

  async function refreshLibrary() {
    var request = ++catalogRequest;
    var rows = await store.libraryDatasets();
    if (request !== catalogRequest) return;
    var previous = saved.value || selectedId;
    saved.replaceChildren(new Option("Choose a dataset", ""));
    rows.forEach(function (row) {
      var availability = store.datasetAvailability(row);
      var label = availability === "cloud" && !store.isSignedIn()
        ? (row.onDevice ? "On this device" : "Sign in to download")
        : store.datasetAvailabilityLabel(row);
      var option = new Option((row.filename || row.symbol || "Dataset") + " · " + label, row.id);
      option.disabled = !row.onDevice && (availability !== "cloud" || !store.isSignedIn());
      saved.add(option);
    });
    var found = Array.from(saved.options).find(function (option) { return option.value === previous && !option.disabled; });
    saved.value = found ? previous : "";
    playSaved.disabled = busy || !saved.value;
  }

  function openHistorical(data) {
    realData = data;
    realMode = true;
    var hasPlaybook = Object.values(data.playbook).some(function (group) { return group.length; });
    var hasBreakout = Object.values(data.groups).some(function (group) { return group.length; });
    playbookMode = !hasBreakout && hasPlaybook;
    modeButton.querySelector('[value="playbook"]').disabled = !hasPlaybook;
    modeButton.querySelector('[value="breakout"]').disabled = !hasBreakout;
    modeButton.hidden = false;
    roundCard.hidden = false;
    start(unlocked);
  }

  async function loadSaved() {
    var id = saved.value;
    if (busy || !id) return;
    var label = (store.findDatasetMeta(id) || {}).filename || saved.options[saved.selectedIndex].textContent;
    setBusy(true);
    importStatus.textContent = "Opening " + label + "…";
    try {
      var dataset = await store.ensureDataset(id);
      if (!dataset || !dataset.bars || !dataset.bars.length) throw new Error("This dataset could not be opened on this device.");
      if (Number(dataset.barMs) > 300000) throw new Error("Choose a dataset with 1-minute or 5-minute candles.");
      openHistorical(history.fromDataset(dataset));
      rememberDataset(id);
      importStatus.textContent = "Playing " + label + ".";
    } catch (error) {
      importStatus.textContent = error.message || "Could not open this dataset.";
    } finally {
      setBusy(false);
    }
  }

  fileInput.addEventListener("change", async function () {
    var file = fileInput.files[0];
    if (!file || busy) return;
    setBusy(true);
    importStatus.textContent = "Reading candles from " + file.name + "…";
    try {
      var data = await history.load(file);
      openHistorical(data);
      importStatus.textContent = "Playing " + file.name + ". Saving the 5-minute candles…";
      var dataset = history.toDataset(file, data.candles);
      var result = await store.publishLocal(dataset, null, { workerScript: "../backtest/data-worker.js?v=2" });
      var id = result.dataset.id;
      rememberDataset(id);
      await refreshLibrary();
      importStatus.textContent = "Saved on this device." + (store.isSignedIn() ? " Checking cloud sync…" : " Sign in to sync across devices.");
      var sync = await result.sync;
      if (sync && sync.remap && sync.remap[id]) {
        id = sync.remap[id];
        rememberDataset(id);
        saved.value = "";
      }
      await refreshLibrary();
      var meta = store.findDatasetMeta(id);
      importStatus.textContent = meta && meta.storagePath && store.isSignedIn()
        ? "Saved and cloud synced."
        : "Saved on this device." + (store.isSignedIn()
          ? " Cloud sync is unavailable or the account storage limit was reached."
          : " Sign in to sync across devices.");
    } catch (error) {
      importStatus.textContent = error.message || "Could not read or save this CSV.";
    } finally {
      fileInput.value = "";
      setBusy(false);
    }
  });
  modeButton.addEventListener("change", function () {
    if (!realData) return;
    playbookMode = modeButton.value === "playbook";
    start(level);
  });

  if (historical) {
    try { selectedId = localStorage.getItem(savedKey) || ""; } catch (error) { /* storage may be blocked */ }
    saved.addEventListener("change", function () { playSaved.disabled = !saved.value; });
    playSaved.addEventListener("click", loadSaved);
    function updateSaved() {
      refreshLibrary().catch(function () {
        importStatus.textContent = "Could not load saved datasets. You can still choose a CSV.";
      });
    }
    store.onChange(updateSaved);
    updateSaved();
  }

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
  if (!historical) start(unlocked);
})();