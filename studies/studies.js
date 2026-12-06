/* Strategy Studies. Renders studies/studies.json.
   Win rates are shown only as published. A null win_rate_pct is
   "Not reported" plus the study's own win_rate_display. This file
   does not calculate a win rate from other stats. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscStudies = api;
  if (typeof document !== "undefined" && document.getElementById("study-details")) {
    var start = function () { api.mount(document); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var STAT_LABELS = {
    avg_pnl_per_trade: "Average result per trade",
    reward_to_risk: "Reward to risk",
    total_return: "Total return",
    annualized_return_sharpe: "Annualized return and Sharpe",
    alpha: "Alpha",
    max_drawdown: "Max drawdown",
    risk_rules: "Risk rules",
    gain_to_loss: "Gain to loss",
    sharpe_vol: "Sharpe and volatility",
    best_worst_trade: "Best and worst trade",
    turnover: "Turnover",
    avg_trade: "Average trade",
    profit_factor: "Profit factor",
    time_in_market: "Time in the market",
    growth_vs_buy_hold: "Growth versus buy and hold",
    by_period_net_per_trade: "Net per trade by period",
    corroboration: "Corroboration",
    predictive_r2: "Predictive R-squared",
    timing_strategy: "Timing strategy",
    after_spreads: "After spreads",
    also_found: "Also found",
    sharpe: "Sharpe",
    per_instrument: "Per instrument",
    earlier_sample: "Earlier sample",
    vs_passive_long: "Versus always long",
    crisis_behavior: "Crisis behavior",
    buy_return: "Return after buy signals",
    sell_return: "Return after sell signals",
    extra_return_example: "Extra return example",
    robustness: "Robustness",
    avg_win_vs_loss: "Average win versus loss",
    cagr_sharpe: "Yearly return and Sharpe",
    best_trade: "Best trade",
    halves: "First half versus second half",
    fill_rate: "Fill rate",
    net_per_trade: "Net per trade",
    net_total_1_contract: "Net total, one contract",
    trade_outcomes_stop_version: "Trade outcomes, stop version",
    older_spy_result_for_context: "Older SPY result, for context",
    spy_daily: "SPY daily",
    qqq_daily: "QQQ daily",
    spy_hourly: "SPY hourly",
    qqq_hourly: "QQQ hourly",
    verdict: "Verdict",
    break_even_cost: "Break-even cost",
    avg_rise: "Average rise",
    price_target: "Price target",
    down_breakouts: "Downward breakouts",
    volume: "Volume",
    breakout_direction: "Breakout direction",
    by_decade_avg_rise: "Average rise by decade"
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function winRateReported(study) {
    return !!study && typeof study.win_rate_pct === "number" && isFinite(study.win_rate_pct);
  }

  function winRateHtml(study) {
    var display = study && study.win_rate_display != null ? String(study.win_rate_display) : "";
    if (!winRateReported(study)) {
      return '<p class="win-missing">Not reported</p>' +
        (display ? '<p class="win-note">' + escapeHtml(display) + "</p>" : "");
    }
    return '<p class="win-rate">' + escapeHtml(display) + "</p>";
  }

  function qualityLabel(value) {
    if (value === "peer-reviewed") return "Peer-reviewed";
    if (value === "book") return "Book";
    if (value === "quant-research") return "Quant research";
    return String(value || "");
  }

  function badgeHtml(value) {
    var safe = escapeHtml(value || "");
    return '<span class="badge badge-' + safe + '" data-quality="' + safe + '">' +
      escapeHtml(qualityLabel(value)) + "</span>";
  }

  function chipsHtml(study) {
    var cats = study && Array.isArray(study.category) ? study.category : [];
    return '<ul class="chips">' + cats.map(function (cat) {
      return "<li>" + escapeHtml(cat) + "</li>";
    }).join("") + "</ul>";
  }

  function statLabel(key) {
    if (STAT_LABELS[key]) return STAT_LABELS[key];
    return String(key || "").replace(/_/g, " ");
  }

  function countLabel(shown, total) {
    var noun = total === 1 ? "study" : "studies";
    return "Showing " + shown + " of " + total + " " + noun;
  }

  function studyIdFromHash(hash, studies) {
    var id = "";
    try {
      id = decodeURIComponent(String(hash || "").replace(/^#/, ""));
    } catch (err) {
      id = String(hash || "").replace(/^#/, "");
    }
    if (!id || !Array.isArray(studies)) return "";
    for (var i = 0; i < studies.length; i++) {
      if (studies[i] && studies[i].id === id) return id;
    }
    return "";
  }

  var VERDICT_CLASS = {
    "Profitable": "verdict-profitable",
    "Profitable before costs only": "verdict-amber",
    "Mixed": "verdict-amber",
    "Lost money": "verdict-lost",
    "Not reported": "verdict-unknown"
  };
  var VERDICT_RANK = {
    "Profitable": 0,
    "Profitable before costs only": 1,
    "Mixed": 2,
    "Lost money": 3,
    "Not reported": 4
  };

  function profitabilityOf(study) {
    var block = study && study.profitability;
    if (!block || typeof block !== "object") return null;
    return block;
  }

  function profitabilitySummary(studies) {
    var list = Array.isArray(studies) ? studies : [];
    var profitable = 0;
    list.forEach(function (study) {
      var block = profitabilityOf(study);
      if (block && block.verdict === "Profitable") profitable += 1;
    });
    return profitable + " of " + list.length + " profitable after costs";
  }

  function verdictBadge(study) {
    var block = profitabilityOf(study) || {};
    var verdict = block.verdict || "Not reported";
    var cls = VERDICT_CLASS[verdict] || "verdict-unknown";
    var html = '<div class="verdict-block"><span class="verdict ' + cls + '">' + escapeHtml(verdict) + "</span>";
    if (block.reason) html += '<p class="verdict-reason">' + escapeHtml(block.reason) + "</p>";
    html += "</div>";
    return html;
  }

  function verdictBanner(study) {
    var block = profitabilityOf(study) || {};
    var verdict = block.verdict || "Not reported";
    var cls = VERDICT_CLASS[verdict] || "verdict-unknown";
    return '<div class="verdict-banner ' + cls + '">' +
      '<span class="verdict ' + cls + '">' + escapeHtml(verdict) + "</span>" +
      '<p class="verdict-reason">' + escapeHtml(block.reason || "") + "</p>" +
      '<p class="verdict-cite"><span class="k">Cited figure</span> ' + escapeHtml(block.cite || "") + "</p>" +
      "</div>";
  }

  function filterStudies(studies, filters) {
    var list = Array.isArray(studies) ? studies : [];
    var opts = filters || {};
    return list.filter(function (study) {
      var cats = study && Array.isArray(study.category) ? study.category : [];
      if (opts.horizon && cats.indexOf(opts.horizon) === -1) return false;
      if (opts.style && cats.indexOf(opts.style) === -1) return false;
      if (opts.quality && study.source_quality !== opts.quality) return false;
      if (opts.verdict) {
        var block = profitabilityOf(study);
        if (!block || block.verdict !== opts.verdict) return false;
      }
      return true;
    });
  }

  function sortStudies(studies, mode) {
    var copy = (Array.isArray(studies) ? studies : []).map(function (study, index) {
      return { study: study, index: index };
    });
    var qualityRank = { "peer-reviewed": 0, book: 1, "quant-research": 2 };
    copy.sort(function (a, b) {
      if (mode === "name") {
        var name = String(a.study.setup_name || "").localeCompare(String(b.study.setup_name || ""), "en", {
          sensitivity: "base",
          numeric: true
        });
        return name || a.index - b.index;
      }
      if (mode === "win-desc" || mode === "win-asc") {
        var aMissing = !winRateReported(a.study);
        var bMissing = !winRateReported(b.study);
        if (aMissing && bMissing) return a.index - b.index;
        if (aMissing) return 1;
        if (bMissing) return -1;
        var diff = a.study.win_rate_pct - b.study.win_rate_pct;
        if (mode === "win-desc") diff = -diff;
        if (diff === 0) return a.index - b.index;
        return diff;
      }
      if (mode === "quality") {
        var qa = Object.prototype.hasOwnProperty.call(qualityRank, a.study.source_quality)
          ? qualityRank[a.study.source_quality] : 99;
        var qb = Object.prototype.hasOwnProperty.call(qualityRank, b.study.source_quality)
          ? qualityRank[b.study.source_quality] : 99;
        return qa - qb || a.index - b.index;
      }
      if (mode === "verdict") {
        var va = profitabilityOf(a.study);
        var vb = profitabilityOf(b.study);
        var ra = va && Object.prototype.hasOwnProperty.call(VERDICT_RANK, va.verdict) ? VERDICT_RANK[va.verdict] : 99;
        var rb = vb && Object.prototype.hasOwnProperty.call(VERDICT_RANK, vb.verdict) ? VERDICT_RANK[vb.verdict] : 99;
        return ra - rb || a.index - b.index;
      }
      return a.index - b.index;
    });
    return copy.map(function (item) { return item.study; });
  }

  function nextSort(current, which) {
    if (which === "name") return current === "name" ? "published" : "name";
    if (which === "quality") return current === "quality" ? "published" : "quality";
    if (which === "verdict") return current === "verdict" ? "published" : "verdict";
    if (which === "win") {
      if (current === "win-desc") return "win-asc";
      if (current === "win-asc") return "published";
      return "win-desc";
    }
    return "published";
  }

  function renderRow(study) {
    var id = escapeHtml(study.id);
    return "<tr>" +
      '<th scope="row" data-label="Setup">' + verdictBadge(study) + '<a href="#' + id + '">' + escapeHtml(study.setup_name) + "</a></th>" +
      '<td data-label="Category">' + chipsHtml(study) + "</td>" +
      '<td data-label="Market and timeframe">' + escapeHtml(study.market_timeframe) + "</td>" +
      '<td data-label="Win rate">' + winRateHtml(study) + "</td>" +
      '<td data-label="Sample">' + escapeHtml(study.sample_size) + "</td>" +
      '<td data-label="Source">' + badgeHtml(study.source_quality) + "</td>" +
      "</tr>";
  }

  function renderCard(study) {
    var id = escapeHtml(study.id);
    return '<article class="study-card">' +
      verdictBadge(study) +
      '<h3><a href="#' + id + '">' + escapeHtml(study.setup_name) + "</a></h3>" +
      chipsHtml(study) +
      '<p><span class="k">Market and timeframe</span> ' + escapeHtml(study.market_timeframe) + "</p>" +
      '<div><span class="k">Win rate</span>' + winRateHtml(study) + "</div>" +
      '<p><span class="k">Sample</span> ' + escapeHtml(study.sample_size) + "</p>" +
      badgeHtml(study.source_quality) +
      "</article>";
  }

  function statRow(label, valueHtml) {
    return "<div><dt>" + escapeHtml(label) + "</dt><dd>" + valueHtml + "</dd></div>";
  }

  function renderSource(study) {
    var source = study.source || {};
    var html = '<section class="citation"><h4>Source</h4><dl class="stat-list">';
    html += statRow("Authors", escapeHtml(source.authors));
    html += statRow("Year", escapeHtml(source.year));
    html += statRow("Title", escapeHtml(source.title));
    if (source.note) html += statRow("Note", escapeHtml(source.note));
    if (source.url) {
      html += statRow("Source URL", '<a href="' + escapeHtml(source.url) + '">' + escapeHtml(source.url) + "</a>");
    }
    if (source.canonical_url) {
      html += statRow(
        "Canonical URL",
        '<a href="' + escapeHtml(source.canonical_url) + '">' + escapeHtml(source.canonical_url) + "</a>"
      );
    }
    html += "</dl>";
    var extra = Array.isArray(study.additional_sources) ? study.additional_sources : [];
    if (extra.length) {
      html += "<h4>Also cited</h4><ul class=\"also-cited\">";
      extra.forEach(function (item) {
        var link = item.url
          ? '<a href="' + escapeHtml(item.url) + '">' + escapeHtml(item.title || item.url) + "</a>"
          : escapeHtml(item.title || "");
        html += "<li><p>" + escapeHtml(item.authors) + " (" + escapeHtml(item.year) + ")</p><p>" + link + "</p></li>";
      });
      html += "</ul>";
    }
    html += "</section>";
    return html;
  }

  function expectancyApi() {
    var host = typeof globalThis !== "undefined" ? globalThis : null;
    return host && host.TscExpectancy ? host.TscExpectancy : null;
  }

  function renderTiles(study) {
    var math = expectancyApi();
    var tiles = math ? math.publishedTiles(study) : [
      { id: "win_rate", label: "Win rate", special: "win-rate" },
      { id: "sample", label: "Sample", value: study.sample_size || "" },
      { id: "period", label: "Test period", value: study.test_period || "" },
      { id: "market", label: "Market and timeframe", value: study.market_timeframe || "", wide: true },
      { id: "costs", label: "Costs and slippage", value: study.costs_slippage || "", wide: true }
    ];
    var html = '<section class="stat-panel" aria-label="Published statistics">' + verdictBanner(study) + '<h4>Statistics as published</h4><ul class="stat-tiles">';
    tiles.forEach(function (tile) {
      var wide = tile.wide ? " stat-wide" : "";
      var body = tile.special === "win-rate" ? winRateHtml(study) : escapeHtml(tile.value);
      var label = tile.special === "win-rate" || tile.id === "sample" || tile.id === "period" || tile.id === "market" || tile.id === "costs"
        ? tile.label
        : statLabel(tile.label);
      html += '<li class="' + wide.trim() + '"><span class="k">' + escapeHtml(label) + '</span><div class="stat-value">' + body + "</div></li>";
    });
    var derived = math ? math.derivedTiles(study) : [];
    derived.forEach(function (tile) {
      html += '<li class="stat-derived stat-wide">';
      html += '<span class="k">' + escapeHtml(tile.label) + "</span>";
      html += '<span class="derived-flag">' + escapeHtml(tile.badge) + "</span>";
      html += '<div class="stat-value">' + escapeHtml(tile.value) + "</div>";
      html += '<p class="formula">' + escapeHtml(tile.formula) + "</p>";
      if (tile.note) html += '<p class="note">' + escapeHtml(tile.note) + "</p>";
      html += "</li>";
    });
    html += "</ul></section>";
    return html;
  }

  function renderLesson(study) {
    var math = expectancyApi();
    var lesson = math ? math.lessonFor(study) : null;
    if (!lesson) return "";
    return '<aside class="money-box"><h4>How this setup makes money</h4><p>' + escapeHtml(lesson.money) + "</p>" +
      "<h5>What to watch</h5><p>" + escapeHtml(lesson.watch) + "</p></aside>";
  }

  function renderDetail(study, open) {
    var guide = study.beginner_guide || {};
    var rules = Array.isArray(guide.rules) ? guide.rules : [];
    var caveats = Array.isArray(study.caveats) ? study.caveats : [];
    var id = escapeHtml(study.id);
    var html = '<article class="study-detail" id="' + id + '" tabindex="-1">';
    html += "<details" + (open ? " open" : "") + ">";
    html += "<summary>";
    html += '<div class="sum-main"><span class="sum-name">' + escapeHtml(study.setup_name) + "</span>" + chipsHtml(study) + "</div>";
    html += '<span class="sum-side">' + badgeHtml(study.source_quality);
    if (!winRateReported(study)) html += '<span class="win-missing">Not reported</span>';
    html += "</span></summary>";
    html += '<div class="study-body">';
    html += '<h3 class="sr-only">' + escapeHtml(study.setup_name) + "</h3>";
    html += '<p class="takeaway">' + escapeHtml(study.takeaway) + "</p>";
    html += renderTiles(study);
    html += renderLesson(study);
    html += '<section class="guide"><h4>Beginner guide</h4>';
    html += "<h5>What it is</h5><p>" + escapeHtml(guide.what_it_is) + "</p>";
    html += "<h5>Rules the study used</h5><ol>";
    rules.forEach(function (rule) { html += "<li>" + escapeHtml(rule) + "</li>"; });
    html += "</ol>";
    html += "<h5>When it tends to work</h5><p>" + escapeHtml(guide.works_when) + "</p>";
    html += "<h5>When it tends to fail</h5><p>" + escapeHtml(guide.fails_when) + "</p>";
    html += "<h5>How this might apply to MNQ and ES</h5><p>" + escapeHtml(guide.mnq_es_application) + "</p>";
    html += "</section>";
    html += '<aside class="caveat-box"><h4>Caveats</h4>';
    html += '<p><span class="cite-label">Costs and slippage</span> ' + escapeHtml(study.costs_slippage) + "</p>";
    if (caveats.length) {
      html += "<ul>";
      caveats.forEach(function (item) { html += "<li>" + escapeHtml(item) + "</li>"; });
      html += "</ul>";
    }
    html += "</aside>";
    html += renderSource(study);
    if (guide.disclaimer) html += '<p class="study-disclaimer">' + escapeHtml(guide.disclaimer) + "</p>";
    html += "</div></details></article>";
    return html;
  }

  function emptyOverview() {
    return "No studies match these filters.";
  }

  function updateSortHeaders(doc, mode) {
    var map = { name: "none", win: "none", quality: "none", verdict: "none" };
    if (mode === "name") map.name = "ascending";
    if (mode === "win-asc") map.win = "ascending";
    if (mode === "win-desc") map.win = "descending";
    if (mode === "quality") map.quality = "ascending";
    if (mode === "verdict") map.verdict = "ascending";
    Object.keys(map).forEach(function (key) {
      var th = doc.querySelector('[data-sort-col="' + key + '"]');
      if (th) th.setAttribute("aria-sort", map[key]);
    });
    var select = doc.getElementById("sort-studies");
    if (select && select.value !== mode) select.value = mode;
  }

  function currentHash() {
    if (typeof location === "undefined" || !location) return "";
    return location.hash || "";
  }

  function revealHash(doc, studies) {
    var id = studyIdFromHash(currentHash(), studies);
    if (!id) return;
    var article = doc.getElementById(id);
    if (!article) return;
    article.hidden = false;
    var details = article.querySelector("details");
    if (details) details.open = true;
    var reduce = false;
    try {
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (err) {
      reduce = false;
    }
    if (article.focus) article.focus({ preventScroll: true });
    if (article.scrollIntoView) {
      article.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  }

  function paint(doc, studies) {
    var state = { horizon: "", style: "", quality: "", verdict: "", sort: "published" };
    var detailsRoot = doc.getElementById("study-details");
    var rows = doc.getElementById("study-rows");
    var cards = doc.getElementById("study-cards");
    var status = doc.getElementById("study-status");
    var openId = studyIdFromHash(currentHash(), studies);
    detailsRoot.innerHTML = studies.map(function (study) {
      return renderDetail(study, study.id === openId);
    }).join("");

    function apply() {
      var filtered = sortStudies(filterStudies(studies, state), state.sort);
      if (!filtered.length) {
        rows.innerHTML = '<tr><td colspan="6">' + emptyOverview() + "</td></tr>";
        cards.innerHTML = '<p class="empty">' + emptyOverview() + "</p>";
      } else {
        rows.innerHTML = filtered.map(renderRow).join("");
        cards.innerHTML = filtered.map(renderCard).join("");
      }
      if (status) status.textContent = countLabel(filtered.length, studies.length) + ". " + profitabilitySummary(studies);
      var visible = {};
      filtered.forEach(function (study) { visible[study.id] = true; });
      var hashed = studyIdFromHash(currentHash(), studies);
      studies.forEach(function (study) {
        var article = doc.getElementById(study.id);
        if (article) article.hidden = !visible[study.id] && study.id !== hashed;
      });
      updateSortHeaders(doc, state.sort);
    }

    function readFilters() {
      var horizon = doc.getElementById("filter-horizon");
      var style = doc.getElementById("filter-style");
      var quality = doc.getElementById("filter-quality");
      var verdict = doc.getElementById("filter-verdict");
      var sort = doc.getElementById("sort-studies");
      state.horizon = horizon ? horizon.value : "";
      state.style = style ? style.value : "";
      state.quality = quality ? quality.value : "";
      state.verdict = verdict ? verdict.value : "";
      state.sort = sort && sort.value ? sort.value : "published";
      apply();
    }

    var form = doc.getElementById("study-filters");
    if (form) {
      form.addEventListener("submit", function (event) { event.preventDefault(); });
      form.addEventListener("change", readFilters);
    }
    var clear = doc.getElementById("clear-filters");
    if (clear) {
      clear.addEventListener("click", function () {
        ["filter-horizon", "filter-style", "filter-quality", "filter-verdict"].forEach(function (id) {
          var el = doc.getElementById(id);
          if (el) el.value = "";
        });
        state.horizon = "";
        state.style = "";
        state.quality = "";
        state.verdict = "";
        apply();
      });
    }
    var table = doc.getElementById("study-table");
    if (table) {
      table.addEventListener("click", function (event) {
        var btn = event.target.closest ? event.target.closest("button[data-sort]") : null;
        if (!btn) return;
        state.sort = nextSort(state.sort, btn.getAttribute("data-sort"));
        var select = doc.getElementById("sort-studies");
        if (select) select.value = state.sort;
        apply();
      });
    }
    detailsRoot.addEventListener("toggle", function (event) {
      var node = event.target;
      if (!node || String(node.tagName).toUpperCase() !== "DETAILS" || !node.open) return;
      var article = node.closest ? node.closest("article") : null;
      if (!article || !article.id || typeof history === "undefined" || !history.replaceState) return;
      var next = "#" + article.id;
      if (currentHash() !== next) history.replaceState(null, "", next);
    }, true);
    window.addEventListener("hashchange", function () {
      apply();
      revealHash(doc, studies);
    });
    apply();
    if (openId) revealHash(doc, studies);
    var math = expectancyApi();
    if (math && math.bindPresets) math.bindPresets(doc, studies);
  }

  function mount(doc) {
    var status = doc.getElementById("study-status");
    if (!doc.getElementById("study-details")) return;
    fetch("studies.json", { credentials: "same-origin" })
      .then(function (res) {
        if (!res.ok) throw new Error("Could not load studies");
        return res.json();
      })
      .then(function (studies) {
        if (!Array.isArray(studies)) throw new Error("Study list was not a list");
        paint(doc, studies);
      })
      .catch(function () {
        if (status) status.textContent = "The study list could not be loaded.";
      });
  }

  return {
    escapeHtml: escapeHtml,
    winRateReported: winRateReported,
    winRateHtml: winRateHtml,
    qualityLabel: qualityLabel,
    statLabel: statLabel,
    countLabel: countLabel,
    studyIdFromHash: studyIdFromHash,
    filterStudies: filterStudies,
    sortStudies: sortStudies,
    nextSort: nextSort,
    renderRow: renderRow,
    renderCard: renderCard,
    renderDetail: renderDetail,
    profitabilitySummary: profitabilitySummary,
    VERDICT_CLASS: VERDICT_CLASS,
    emptyOverview: emptyOverview,
    mount: mount
  };
});
