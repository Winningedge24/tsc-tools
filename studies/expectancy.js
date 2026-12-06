/* Expectancy math for Strategy Studies.
   Breakeven and expectancy are arithmetic. They are not a study's win rate.
   A null published win rate is never replaced with a calculated one. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscExpectancy = api;
  if (typeof document !== "undefined" && document.getElementById("rr-rows")) {
    var start = function () { api.mountGuide(document); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var DERIVED_BADGE = "Derived from published figures";
  var MNQ_EXAMPLE_COST = 2;
  var JOURNAL_KEY = "tsc-journal-v1";

  /* Numbers below are copied from studies.json phrases cited in `source`.
     Tests check each source phrase is still in that study. */
  var PUBLISHED_PAIRS = [
    {
      id: "turtle-donchian-breakout",
      preset: "turtle-s1",
      name: "Turtle System 1",
      avgWin: 5.4,
      avgLoss: 2.2,
      unit: "%",
      cost: 0,
      source: "System 1: winners averaged +5.4% vs losers -2.2%"
    },
    {
      id: "turtle-donchian-breakout",
      preset: "turtle-s2",
      name: "Turtle System 2",
      avgWin: 7.0,
      avgLoss: 2.2,
      unit: "%",
      cost: 0,
      source: "System 2: +7.0% vs -2.2%"
    },
    {
      id: "vwap-trend-qqq",
      preset: "vwap-ratio",
      name: "VWAP ratio",
      avgWin: 5.67,
      avgLoss: 1,
      unit: "average loss",
      cost: 0,
      ratioUnit: true,
      source: "average winning trade about 5.67x the average losing trade"
    }
  ];

  function winRateReported(study) {
    return !!study && typeof study.win_rate_pct === "number" && isFinite(study.win_rate_pct);
  }

  function round4(value) {
    return Math.round(value * 10000) / 10000;
  }

  function finiteNumber(value) {
    var n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function expectancyPerTrade(input) {
    var win = finiteNumber(input && input.winRatePct);
    var avgWin = finiteNumber(input && input.avgWin);
    var avgLoss = finiteNumber(input && input.avgLoss);
    var cost = finiteNumber(input && input.cost);
    if (win == null || avgWin == null || avgLoss == null) return null;
    if (cost == null) cost = 0;
    if (win < 0 || win > 100 || avgWin < 0 || avgLoss < 0 || cost < 0) return null;
    var p = win / 100;
    return round4(p * avgWin - (1 - p) * avgLoss - cost);
  }

  function breakevenWinRate(input) {
    var avgWin = finiteNumber(input && input.avgWin);
    var avgLoss = finiteNumber(input && input.avgLoss);
    var cost = finiteNumber(input && input.cost);
    if (avgWin == null || avgLoss == null) return null;
    if (cost == null) cost = 0;
    if (avgWin < 0 || avgLoss < 0 || cost < 0) return null;
    var denom = avgWin + avgLoss;
    if (!(denom > 0)) return null;
    return round4(((avgLoss + cost) / denom) * 100);
  }

  function profitFactor(input) {
    var win = finiteNumber(input && input.winRatePct);
    var avgWin = finiteNumber(input && input.avgWin);
    var avgLoss = finiteNumber(input && input.avgLoss);
    var cost = finiteNumber(input && input.cost);
    if (win == null || avgWin == null || avgLoss == null) return null;
    if (cost == null) cost = 0;
    if (win < 0 || win > 100 || avgWin < 0 || avgLoss < 0 || cost < 0) return null;
    var p = win / 100;
    var wins = p * (avgWin - cost);
    var losses = (1 - p) * (avgLoss + cost);
    if (losses === 0) return wins > 0 ? null : 0;
    if (wins <= 0) return 0;
    return round4(wins / losses);
  }

  function monthlyPnl(expectancy, tradesPerMonth) {
    var exp = finiteNumber(expectancy);
    var n = finiteNumber(tradesPerMonth);
    if (exp == null || n == null || n < 0) return null;
    return round4(exp * n);
  }

  function formatPercent(value) {
    if (value == null || !isFinite(value)) return "";
    var rounded = Math.round(value * 10) / 10;
    if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return String(Math.round(rounded)) + "%";
    return rounded.toFixed(1) + "%";
  }

  function formatProfitFactor(value) {
    if (value == null || !isFinite(value)) return "Not available";
    return (Math.round(value * 100) / 100).toFixed(2);
  }

  function rewardRiskTable() {
    return [
      { reward: 0.5, label: "0.5:1" },
      { reward: 1, label: "1:1" },
      { reward: 1.5, label: "1.5:1" },
      { reward: 2, label: "2:1" },
      { reward: 3, label: "3:1" }
    ].map(function (row) {
      var rate = breakevenWinRate({ avgWin: row.reward, avgLoss: 1, cost: 0 });
      return {
        label: row.label,
        reward: row.reward,
        breakeven: rate,
        display: formatPercent(rate),
        formula: "1 / (1 + " + row.label.split(":")[0] + ") = avg loss / (avg win + avg loss)"
      };
    });
  }

  function pairFor(study, presetId) {
    var found = null;
    PUBLISHED_PAIRS.forEach(function (pair) {
      if (presetId && pair.preset === presetId) found = pair;
      else if (!presetId && study && pair.id === study.id && !found) found = pair;
    });
    return found;
  }

  function pairsForStudy(study) {
    if (!study) return [];
    return PUBLISHED_PAIRS.filter(function (pair) {
      return pair.id === study.id && pair.source &&
        JSON.stringify(study).indexOf(pair.source) !== -1;
    });
  }

  function derivedTiles(study) {
    var pairs = pairsForStudy(study);
    var tiles = [];
    var reported = winRateReported(study);
    pairs.forEach(function (pair) {
      var breakeven = breakevenWinRate({ avgWin: pair.avgWin, avgLoss: pair.avgLoss, cost: 0 });
      var formula = pair.ratioUnit
        ? "1 / (1 + " + pair.avgWin + ") = avg loss / (avg win + avg loss), with the published " + pair.avgWin + "× ratio and the average loss counted as 1 unit"
        : pair.avgLoss + " / (" + pair.avgWin + " + " + pair.avgLoss + ")";
      tiles.push({
        kind: "breakeven",
        label: "Breakeven win rate, " + pair.name,
        value: formatPercent(breakeven),
        derived: true,
        badge: DERIVED_BADGE,
        formula: formula,
        note: "This is the win rate where expectancy is zero before costs. It is not the study's win rate. Source phrase: " + pair.source + "."
      });
      if (!reported) return;
      var exp = expectancyPerTrade({
        winRatePct: study.win_rate_pct,
        avgWin: pair.avgWin,
        avgLoss: pair.avgLoss,
        cost: 0
      });
      var lossPct = round4(100 - study.win_rate_pct);
      var unit = pair.ratioUnit ? " average-loss units" : " percentage points";
      tiles.push({
        kind: "expectancy",
        label: "Expectancy per trade, " + pair.name,
        value: (exp > 0 ? "+" : "") + exp + unit,
        derived: true,
        badge: DERIVED_BADGE,
        formula: study.win_rate_pct + "% × " + pair.avgWin + " − " + lossPct + "% × " + pair.avgLoss,
        note: pair.ratioUnit
          ? "Uses the published hit ratio and the published " + pair.avgWin + "× payoff. 1 in the formula is one average loss, not a published dollar loss."
          : "Uses win_rate_pct " + study.win_rate_pct + ", which this study publishes as approximate, and the published averages. Headline cost in the study was zero."
      });
      var pf = profitFactor({
        winRatePct: study.win_rate_pct,
        avgWin: pair.avgWin,
        avgLoss: pair.avgLoss,
        cost: 0
      });
      tiles.push({
        kind: "profit-factor",
        label: "Profit factor, " + pair.name,
        value: formatProfitFactor(pf),
        derived: true,
        badge: DERIVED_BADGE,
        formula: "(" + study.win_rate_pct + "% × " + pair.avgWin + ") / (" + lossPct + "% × " + pair.avgLoss + ")",
        note: "Not a published profit factor. Gross winning side divided by gross losing side, before extra costs."
      });
    });
    return tiles;
  }

  function publishedTiles(study) {
    var tiles = [
      { id: "win_rate", label: "Win rate", special: "win-rate" },
      { id: "sample", label: "Sample", value: study.sample_size || "" },
      { id: "period", label: "Test period", value: study.test_period || "" },
      { id: "market", label: "Market and timeframe", value: study.market_timeframe || "", wide: true },
      { id: "costs", label: "Costs and slippage", value: study.costs_slippage || "", wide: true }
    ];
    var stats = study && study.other_stats && typeof study.other_stats === "object" ? study.other_stats : {};
    Object.keys(stats).forEach(function (key) {
      var value = stats[key];
      tiles.push({
        id: key,
        label: key,
        value: value == null ? "" : String(value),
        wide: String(value == null ? "" : value).length > 80
      });
    });
    return tiles;
  }

  var LESSONS = {
    "orb-5min-qqq": {
      money: "The published win rate is 24%, and the average result is +0.13 R. A win rate that low only comes out ahead when the winners are much larger than the losers. The published target was 10R or the close, whichever came first. That size difference is the lever, not the win rate.",
      watch: "The backtest assumed zero slippage and a commission of $0.0005 per share. The caveats describe a replication that lost money at 2 cents of slippage per side. The study risked 1% of the account per trade, and a 24% win rate still means long losing streaks. On MNQ, a tick of slippage is a big bite out of a 0.13 R edge. One 7-year window is not a reason to size up."
    },
    "vwap-trend-qqq": {
      money: "The published hit ratio is 17.0% on QQQ and 17.2% on TQQQ. The average winning trade was about 5.67 times the average losing trade. Most trades lose. The fewer winners are much larger, and that ratio is what made the zero-slippage result look strong. The study flipped about 15 times a day.",
      watch: "The headline assumed zero slippage and no spread. The caveats say charging half the spread cut Sharpe from 2.08 to 0.82, and one penny per fill took the QQQ result from +458% to +1%. About 15 trades a day means MNQ fees and slippage are paid on every flip. The worst day in the study was -5.1%. Don't size this like a high-win-rate strategy."
    },
    "rsi2-pullback-spy": {
      money: "The published win rate is 75.9% on 257 trades, and 81.0% on 126 trades when RSI(2) is below 5. Profit factor is 2.91 on the RSI below 10 rule. The average trade is only +0.616% after costs, and growth was x9.76 versus x29.06 for buy-and-hold, with a max drawdown of -14.8% versus -55.2%. The lever is a high win rate and small wins. The tested rule has no stop, so one large loss can erase many of those wins.",
      watch: "The test charged 0.04% per round trip. The caveats say the 2016-2026 stretch was not a clean holdout, and the same rule passed only 3 of 6 tests on QQQ and the DAX. MNQ behaves more like QQQ than like SPY in that note. A multi-day hold can gap. A 75.9% win rate is not a reason to size up."
    },
    "intraday-momentum-last-half-hour": {
      money: "A trade win rate was not reported. The paper's success rate, the share of days with a zero or positive return, was 54.37% versus 50.42% for always-long. That is not a win rate. The timing strategy averaged 6.67% a year with a Sharpe of 1.08, against buy-and-hold at 6.04% a year, standard deviation 20.57%, and Sharpe 0.29. The lever is a small edge during the last 30 minutes, not a high percentage of winning trades.",
      watch: "The sample ends in 2013. In-sample R-squared was 1.6%. The test is SPY, not MNQ. For 2005-2013 the paper shows 6.52% a year after spreads versus 7.96% before, so costs were included and the edge got smaller. A small edge is easy to over-size, and quiet days are where the caveats say it fails."
    },
    "time-series-momentum-futures": {
      money: "A trade win rate was not reported. All 58 instruments showed positive trend returns, and 52 were statistically significant at 5%. The diversified portfolio's Sharpe was above 1 per year, described as roughly 2.5 times the equity market's Sharpe. The lever is following the 12-month trend across many markets at once, not winning most of the trades in a single contract.",
      watch: "No transaction costs are deducted in the headline results. The main sample ends in 2009. This is a monthly portfolio, not an MNQ day trade. The caveats note that two of the three authors were at a firm that runs trend-following funds. Don't size one market as if you held all 58."
    },
    "moving-average-rule-dow": {
      money: "A trade win rate was not reported. Buy-signal days were positive 53-54% of the time, and sell-signal days about 49%. The average one-day return after buy signals was 0.042% versus 0.017% unconditional, and after sell signals -0.025%. Those figures are shares of positive days and one-day returns, not a trade win rate. Transaction costs were ignored.",
      watch: "The authors warn that costs should be carefully considered before anyone trades the rules. The data is the Dow from 1897 to 1986. Sideways markets whipsaw a moving-average cross. The study's own note says a 5-minute or 15-minute version on MNQ was not tested. Don't treat 53-54% of up days as a win rate, and don't size up a rule that ignored costs."
    },
    "turtle-donchian-breakout": {
      money: "The published win rate is about 40%, on 517 trades for System 1 and 321 trades for System 2. System 1 winners averaged +5.4% and losers -2.2%. System 2 winners averaged +7.0% and losers -2.2%. The lever is that the winners are larger than the losers, so the book can make money while losing more trades than it wins. QQQ with dividends still made 19.2% a year in this 10-year sample, ahead of both systems.",
      watch: "The default cost was zero. At 0.1% per side, System 1 fell to 0.6% a year and System 2 to 3.3% a year. The test used unleveraged ETFs and entered on the next open, not the original intraday futures rules. System 1's later half was -1.1% a year. The original risk rule was about 1% per unit. A 40% win rate brings strings of losses. Don't size up to force a low win rate to 'pay'."
    },
    "gap-fill-fade-es": {
      money: "With a one-gap stop the win rate was 50.0% on 1,391 trades. With no stop it was 61.7%. Small gaps only were 51.3% on 907 trades. All three lost money after costs. Profit factors were 0.97, 0.96, and 0.94. Net per ES contract was -$14, -$21, and -$22. Gaps of 0.10-0.25% filled the same day 73.8% of the time, and that fill rate still did not pay. The lever that failed was costs.",
      watch: "The test charged $30.76 per contract round trip. MNQ costs fewer dollars per contract than ES, but the published lesson is that the edge was smaller than the costs. Gaps of 1% or more filled the same day only 19.1% of the time. Don't fade every gap because a fill rate sounds high, and don't size up a result whose profit factor is below 1."
    },
    "bollinger-lower-band-reversion": {
      money: "SPY daily won 74.3% of 136 trades and QQQ daily won 71.0% of 124 trades. Across 18 runs the win rate ranged from 56% to 80%. Every run still trailed buy-and-hold. SPY daily made +160.42% versus +652.13% for holding, with a 28.73% max drawdown. The lever is many small wins back toward the average. The textbook rule has no stop, so one crash can erase a long streak of wins.",
      watch: "There are no costs in the headline test. QQQ hourly break-even cost was 2.1 bps, and that run dies at realistic costs. The caveats put some daily drawdowns at 28-72%, including 2008 and March 2020, when a close under the band was the start of the drop. On a fast MNQ chart the average win is small next to fees. A win rate above 70% is not a reason to size up."
    },
    "bull-flag-bulkowski": {
      money: "A trade win rate was not reported. The published break-even failure rate is 44% for upward breakouts, meaning they failed to rise at least 5%. The average rise was 9%, and 46% of upward flags reached the measure-rule target. Do not turn the 44% failure rate into a win rate. The lever is a modest average swing, and that average rise fell from 14% in the 1990s to 6% in the 2010s.",
      watch: "The caveats say the numbers are based on perfect trades, so flags chosen in real time may be worse. These are daily charts and flags under 3 weeks, not 1-minute or 5-minute MNQ flags. No commissions were modeled. The 5% hurdle is the author's cost-of-trading stand-in. Journal your own flags before you trust any win rate, and don't size up a pattern whose published edge has been shrinking."
    }
  };

  function lessonFor(study) {
    var id = study && study.id;
    var lesson = LESSONS[id];
    if (!lesson) return null;
    return { money: lesson.money, watch: lesson.watch };
  }

  function journalInputs(raw) {
    var data = raw;
    if (typeof raw === "string") {
      if (!raw) return { ok: false, reason: "missing" };
      try { data = JSON.parse(raw); } catch (err) { return { ok: false, reason: "unreadable" }; }
    }
    if (!data || !Array.isArray(data.trades)) return { ok: false, reason: "missing" };
    var wins = [];
    var losses = [];
    var counted = 0;
    data.trades.forEach(function (trade) {
      var pnl = Number(trade && trade.pnl);
      if (!Number.isFinite(pnl)) return;
      counted += 1;
      if (pnl > 0) wins.push(pnl);
      else if (pnl < 0) losses.push(Math.abs(pnl));
    });
    if (!counted) return { ok: false, reason: "empty" };
    if (!wins.length || !losses.length) return { ok: false, reason: "one-sided", counted: counted };
    var avgWin = wins.reduce(function (sum, value) { return sum + value; }, 0) / wins.length;
    var avgLoss = losses.reduce(function (sum, value) { return sum + value; }, 0) / losses.length;
    return {
      ok: true,
      winRatePct: round4((wins.length / counted) * 100),
      avgWin: round4(avgWin),
      avgLoss: round4(avgLoss),
      cost: 0,
      unit: "$",
      counted: counted,
      wins: wins.length,
      losses: losses.length
    };
  }

  function presets() {
    return PUBLISHED_PAIRS.map(function (pair) {
      return {
        preset: pair.preset,
        id: pair.id,
        name: pair.name,
        winRatePct: null,
        avgWin: pair.avgWin,
        avgLoss: pair.avgLoss,
        cost: pair.cost,
        unit: pair.unit,
        ratioUnit: !!pair.ratioUnit,
        source: pair.source
      };
    });
  }

  function presetInputs(presetId, study) {
    var pair = pairFor(null, presetId);
    if (!pair) return null;
    var win = study && winRateReported(study) ? study.win_rate_pct : null;
    return {
      preset: pair.preset,
      name: pair.name,
      winRatePct: win,
      avgWin: pair.avgWin,
      avgLoss: pair.avgLoss,
      cost: pair.cost,
      unit: pair.unit,
      ratioUnit: !!pair.ratioUnit,
      source: pair.source
    };
  }

  function formatExpectancy(value, unit) {
    if (value == null || !isFinite(value)) return "—";
    var sign = value > 0 ? "+" : value < 0 ? "−" : "";
    var abs = Math.abs(value);
    var body = (Math.round(abs * 100) / 100).toFixed(2);
    if (unit === "average loss") return sign + body + " × average loss";
    if (unit === "%") return sign + body + " percentage points";
    return (value < 0 ? "−$" : "$") + body;
  }

  function formatMonthly(value, unit) {
    return formatExpectancy(value, unit);
  }

  function calculatorResult(input) {
    var exp = expectancyPerTrade(input);
    var be = breakevenWinRate(input);
    var pf = profitFactor(input);
    var month = monthlyPnl(exp, input && input.tradesPerMonth);
    return {
      expectancy: exp,
      breakeven: be,
      profitFactor: pf,
      monthly: month,
      expectancyText: formatExpectancy(exp, input && input.unit),
      breakevenText: be == null ? "—" : formatPercent(be),
      profitFactorText: formatProfitFactor(pf),
      monthlyText: month == null ? "—" : formatMonthly(month, input && input.unit)
    };
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function renderRewardTable(doc) {
    var body = doc.getElementById("rr-rows");
    if (!body) return;
    body.innerHTML = rewardRiskTable().map(function (row) {
      return "<tr><th scope=\"row\">" + escapeHtml(row.label) + "</th><td>Higher than " + escapeHtml(row.display) + "</td></tr>";
    }).join("");
  }

  function readCalcInput(doc) {
    function num(id) {
      var el = doc.getElementById(id);
      if (!el || String(el.value).trim() === "") return null;
      return finiteNumber(el.value);
    }
    var unitEl = doc.getElementById("calc-unit");
    return {
      winRatePct: num("calc-win"),
      avgWin: num("calc-avg-win"),
      avgLoss: num("calc-avg-loss"),
      cost: num("calc-cost"),
      tradesPerMonth: num("calc-trades"),
      unit: unitEl ? unitEl.value : "$"
    };
  }

  function writeCalc(doc, values) {
    function set(id, value) {
      var el = doc.getElementById(id);
      if (el && value != null) el.value = String(value);
    }
    set("calc-win", values.winRatePct);
    set("calc-avg-win", values.avgWin);
    set("calc-avg-loss", values.avgLoss);
    set("calc-cost", values.cost);
    var unit = doc.getElementById("calc-unit");
    if (unit) unit.value = values.unit || "$";
    paintCalc(doc);
  }

  function paintCalc(doc) {
    var input = readCalcInput(doc);
    var out = calculatorResult(input);
    var exp = doc.getElementById("calc-expectancy");
    var be = doc.getElementById("calc-breakeven");
    var pf = doc.getElementById("calc-pf");
    var month = doc.getElementById("calc-month");
    var missing = input.winRatePct == null || input.avgWin == null || input.avgLoss == null;
    if (exp) exp.textContent = missing ? "Enter a win rate, average win, and average loss." : out.expectancyText;
    if (be) be.textContent = out.breakevenText;
    if (pf) pf.textContent = missing ? "—" : out.profitFactorText;
    if (month) month.textContent = input.tradesPerMonth == null || missing ? "Add trades per month to see a monthly figure." : out.monthlyText;
  }

  function mountGuide(doc) {
    renderRewardTable(doc);
    var form = doc.getElementById("expectancy-form");
    if (!form || form.getAttribute("data-bound") === "true") return;
    form.setAttribute("data-bound", "true");
    var cost = doc.getElementById("calc-cost");
    if (cost && cost.value === "") cost.value = String(MNQ_EXAMPLE_COST);
    form.addEventListener("input", function () { paintCalc(doc); });
    form.addEventListener("submit", function (event) { event.preventDefault(); paintCalc(doc); });
    var journalBtn = doc.getElementById("preset-journal");
    if (journalBtn) {
      journalBtn.addEventListener("click", function () {
        var note = doc.getElementById("preset-note");
        var raw = null;
        try { raw = window.localStorage.getItem(JOURNAL_KEY); } catch (err) { raw = null; }
        var parsed = journalInputs(raw);
        if (!parsed.ok) {
          if (note) {
            note.textContent = parsed.reason === "one-sided"
              ? "The journal on this device needs at least one win and one loss before it can fill average win and average loss."
              : "No journal trades with a P&L were found on this device (saved under tsc-journal-v1).";
          }
          return;
        }
        writeCalc(doc, parsed);
        if (note) note.textContent = "Filled from " + parsed.counted + " journal trades on this device. Win rate counts scratches in the total, same as the journal. Cost is 0 because those P&L figures are already dollars. Not a guarantee.";
      });
    }
    paintCalc(doc);
  }

  function bindPresets(doc, studies) {
    var byId = {};
    (studies || []).forEach(function (study) { byId[study.id] = study; });
    var buttons = doc.querySelectorAll("[data-preset]");
    Array.prototype.forEach.call(buttons, function (button) {
      if (button.getAttribute("data-preset-bound") === "true") return;
      button.setAttribute("data-preset-bound", "true");
      button.addEventListener("click", function () {
        var id = button.getAttribute("data-preset");
        var pair = pairFor(null, id);
        var study = pair ? byId[pair.id] : null;
        var values = presetInputs(id, study);
        var note = doc.getElementById("preset-note");
        if (!values || values.winRatePct == null) {
          if (note) note.textContent = "That preset needs a published win rate and published average win and loss. This page will not invent them.";
          return;
        }
        writeCalc(doc, values);
        if (note) {
          var unitNote = values.ratioUnit
            ? " Average loss is 1 unit because the paper published a " + values.avgWin + "× ratio, not two dollar amounts."
            : " Values are in the study's published percent unit, not dollars. Cost is 0 because the headline test used zero cost.";
          note.textContent = values.name + " uses published figures (" + values.source + ")." + unitNote + " Not a guarantee.";
        }
      });
    });
  }

  return {
    DERIVED_BADGE: DERIVED_BADGE,
    MNQ_EXAMPLE_COST: MNQ_EXAMPLE_COST,
    JOURNAL_KEY: JOURNAL_KEY,
    expectancyPerTrade: expectancyPerTrade,
    breakevenWinRate: breakevenWinRate,
    profitFactor: profitFactor,
    monthlyPnl: monthlyPnl,
    formatPercent: formatPercent,
    formatProfitFactor: formatProfitFactor,
    rewardRiskTable: rewardRiskTable,
    derivedTiles: derivedTiles,
    publishedTiles: publishedTiles,
    lessonFor: lessonFor,
    journalInputs: journalInputs,
    presets: presets,
    presetInputs: presetInputs,
    calculatorResult: calculatorResult,
    formatExpectancy: formatExpectancy,
    renderRewardTable: renderRewardTable,
    mountGuide: mountGuide,
    bindPresets: bindPresets,
    winRateReported: winRateReported
  };
});
