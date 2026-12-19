/* TradePortal journal workspace. Pure calculations stay separate from UI and AI. */
(function (root, factory) {
  "use strict";
  var common = typeof module === "object" && module.exports;
  var api = factory(common ? require("./journal.js") : root.TscJournal, common ? require("./capture.js").isJournaled : root.TscJournal && root.TscJournal.isJournaled);
  if (typeof module === "object" && module.exports) module.exports = api;
  else if (root.document && root.TscJournal) root.TradePortalJournal = api.mount(root);
})(typeof globalThis !== "undefined" ? globalThis : this, function (journal, isJournaled) {
  "use strict";
  var MIN_GROUP = 10;
  // Release gate: deterministic insights ship first; enable only after owner setup.
  var AI_COACH_ENABLED = false;
  var VIEWS = ["overview", "trades", "daily", "analytics", "playbook", "coach", "settings"];
  var TASKS = ["performance", "weekly", "trade", "psychology", "journal", "strategy", "practice", "backtest", "question"];
  function closed(trades) {
    return (trades || []).filter(function (t) { return t && t.open !== true && t.status !== "open" && Number.isFinite(t.pnl); });
  }
  function rounded(n) { return Math.round(n * 100) / 100; }
  function money(n) { return n == null ? "—" : (n < 0 ? "−" : n > 0 ? "+" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function percent(n) { return n == null ? "—" : (n * 100).toFixed(1) + "%"; }
  function factor(n) { return n === "infinite" ? "∞" : n == null ? "—" : n.toFixed(2); }
  function tone(n) { return n > 0 ? "pnl-pos" : n < 0 ? "pnl-neg" : ""; }
  function localDay(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function tradeR(trade) {
    if (!trade || !["long","short"].includes(trade.side) || ![trade.entry,trade.exit,trade.stop].every(Number.isFinite)) return null;
    var direction = trade.side === "long" ? 1 : -1;
    var risk = direction * (trade.entry - trade.stop);
    return risk > 0 ? (direction * (trade.exit - trade.entry)) / risk : null;
  }
  function metrics(trades) {
    var rows = closed(trades), s = journal.computeStats(rows), points = journal.equitySeries(rows);
    var high = 0, drawdown = 0;
    points.forEach(function (p) { high = Math.max(high, p.equity); drawdown = Math.max(drawdown, high - p.equity); });
    var assessed = rows.filter(function (t) { return t.followedRules === true || t.followedRules === false; });
    var followed = assessed.filter(function (t) { return t.followedRules === true; });
    var rs = rows.map(tradeR).filter(Number.isFinite);
    return { avgR:rs.length ? rounded(rs.reduce(function(a,b){return a+b;},0)/rs.length) : null, rCount:rs.length, count: s.total, net: s.total ? s.netPnl : null, winRate: s.winRate, profitFactor: s.profitFactor,
      expectancy: s.total ? rounded(s.netPnl / s.total) : null, maxDrawdown: s.total ? rounded(drawdown) : null,
      avgWin: s.avgWin, avgLoss: s.avgLoss, wins: s.wins, losses: s.losses, scratches: s.scratches,
      reviewed: rows.filter(isJournaled || function(t){ return t.journaled === true; }).length, assessed: assessed.length,
      adherence: assessed.length ? followed.length / assessed.length : null };
  }
  function groups(trades, key) {
    var map = new Map();
    closed(trades).forEach(function (t) {
      var label = String(key(t) || "").trim();
      if (!label) return;
      var id = label.toLowerCase();
      if (!map.has(id)) map.set(id, { label: label, rows: [] });
      map.get(id).rows.push(t);
    });
    return Array.from(map.values()).map(function (g) { return Object.assign({ label: g.label }, metrics(g.rows)); })
      .sort(function (a, b) { return b.count - a.count || a.label.localeCompare(b.label); });
  }
  function analyze(trades) {
    var rows = closed(trades), real = rows.filter(function (t) { return !t.sample; }), sampleCount = rows.length - real.length;
    // Never blend demo rows with real performance findings.
    var basis = real.length ? real : rows;
    var m = metrics(basis), setups = groups(basis, function (t) { return t.setup; }),
      sessions = groups(basis, function (t) { return t.session; }),
      emotions = groups(basis, function (t) { return t.emotionBefore; });
    var insights = [];
    if (!m.count) insights.push({ title: "Start with your first trade", detail: "Log a closed position or import a broker CSV." });
    else {
      insights.push({ title: "Average result per trade", detail: money(m.expectancy) + " across " + m.count + " closed trades." });
      if (m.count < MIN_GROUP) insights.push({ title: "Collect more evidence", detail: "At least " + MIN_GROUP + " trades per comparison group are required before highlighting a pattern." });
      if (m.count >= MIN_GROUP && m.winRate >= 0.5 && m.net < 0)
        insights.push({ title: "Win rate is not the same as profitability", detail: percent(m.winRate) + " wins but " + money(m.net) + " total. Average win " + money(m.avgWin) + "; average loss " + money(m.avgLoss) + "." });
      var eligible = setups.filter(function (g) { return g.count >= MIN_GROUP; }).sort(function (a, b) { return b.expectancy - a.expectancy; });
      if (eligible.length >= 2 && eligible[0].expectancy > eligible[1].expectancy)
        insights.push({ title: "Leading recorded setup", detail: eligible[0].label + " averaged " + money(eligible[0].expectancy) + " over " + eligible[0].count + " trades, versus " + money(eligible[1].expectancy) + " for " + eligible[1].label + " (" + eligible[1].count + "). Historical observation only." });
      var yes = metrics(basis.filter(function (t) { return t.followedRules === true; }));
      var no = metrics(basis.filter(function (t) { return t.followedRules === false; }));
      if (yes.count >= MIN_GROUP && no.count >= MIN_GROUP)
        insights.push({ title: "Recorded rule adherence", detail: money(yes.expectancy) + " per trade when rules were followed (" + yes.count + ") vs. " + money(no.expectancy) + " when not followed (" + no.count + "). Not proof of cause." });
      if (m.reviewed < m.count) insights.push({ title: "Review queue", detail: (m.count - m.reviewed) + " of " + m.count + " trades still need a journal reflection." });
    }
    return { metrics: m, setups: setups, sessions: sessions, emotions: emotions, insights: insights, sampleCount: sampleCount, sampleOnly: !real.length && sampleCount > 0 };
  }
  function snapshot(trades, notes, options) {
    var opts = options || {}, task = TASKS.indexOf(opts.task) >= 0 ? opts.task : "performance";
    var rows = closed(trades).filter(function (t) { return !t.sample; }).slice().sort(function (a,b) { return String(b.tradedAt).localeCompare(String(a.tradedAt)); });
    var from = opts.from || "", to = opts.to || "";
    if (task === "weekly") {
      var end = new Date(), start = new Date(end);
      start.setDate(start.getDate() - 6);
      var weekFrom = localDay(start), weekTo = localDay(end);
      from = from && from > weekFrom ? from : weekFrom;
      to = to && to < weekTo ? to : weekTo;
      rows = rows.filter(function (t) { var d = String(t.tradedAt).slice(0,10); return d >= from && d <= to; });
    }
    var review = analyze(rows);
    function cut(value, max) { return String(value || "").slice(0, max); }
    function entry(t) {
      var data = { date: cut(t.tradedAt, 10), symbol: cut(t.symbol, 16), side: t.side, pnl: t.pnl,
        entry: t.entry, exit: t.exit, stop: t.stop, target: t.target, size: t.size,
        setup: cut(t.setup, 80), grade: cut(t.grade, 10), rules: t.followedRules,
        backtest: cut(t.backtest, 40), emotion: cut(t.emotionBefore, 40), exitReason: cut(t.exitReason, 50) };
      if (opts.includeNotes) { data.reflection = cut(t.summary || t.notes, 500); }
      return data;
    }
    var selected = rows.find(function (t) { return t.id === opts.selectedId; });
    return { task: task, question: cut(opts.question, 1500), range: { from: from || null, to: to || null },
      statistics: review.metrics, setups: review.setups.slice(0, 12), sessions: review.sessions.slice(0, 6),
      observations: review.insights.slice(0, 5), selectedTrade: selected ? entry(selected) : null,
      recentTrades: rows.slice(0, 12).map(entry),
      dailyNotes: opts.includeNotes ? (notes || []).filter(function (n) { return !n.sample && (!from || n.date >= from) && (!to || n.date <= to); })
        .slice().sort(function (a,b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 5)
        .map(function (n) { return { date: n.date, plan: cut(n.plan, 400), review: cut(n.review, 400) }; }) : [] };
  }

  function mount(win) {
    var doc = win.document, $ = function (id) { return doc.getElementById(id); };
    if (!$("jw-kpis")) return null;
    var body = doc.body, view = "overview", advanced = false, rows = [], notes = [], filters = {}, selected = "", pending = null, busy = false;
    function el(tag, text, cls) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
    function clear(n) { n.replaceChildren(); }
    var desktop = doc.documentElement.classList.contains("tsc-desktop"), wide = win.matchMedia("(min-width: 960px)");
    var desktopActive = false, chartMode = "equity", tablePage = 0, pageSize = 5, reviewTab = "details", overviewRows = [];
    var slots = {"jw-kpis":"jw-overview-kpis","cum-card":"jw-equity-slot","drawdown-card":"jw-equity-slot","tsc-card":"jw-radar-slot","calendar":"jw-calendar-slot","jw-insight-preview":"jw-insights-slot","daily-card":"jw-daily-slot","jw-inspector":"jw-review-slot"};
    var anchors = {};
    Object.keys(slots).forEach(function(id){var node=$(id), anchor=doc.createComment("original "+id);node.parentNode.insertBefore(anchor,node);anchors[id]=anchor;});
    var chartRefreshFrame=0;
    function refreshCharts(){if(chartRefreshFrame)win.cancelAnimationFrame(chartRefreshFrame);chartRefreshFrame=win.requestAnimationFrame(function(){chartRefreshFrame=0;if(win.TscJournalDash&&win.TscJournalDash.refreshCharts)win.TscJournalDash.refreshCharts();});}
    function layout() {
      desktopActive = desktop && wide.matches && view==="overview";
      body.classList.toggle("jw-desktop-grid",desktopActive);
      $("jw-desktop-overview").hidden=!desktopActive;
      doc.querySelector(".jw-header-tools").hidden=!desktopActive;
      var filterPanel=doc.querySelector(".dash-filters");
      filterPanel.hidden=desktopActive&&!body.classList.contains("jw-filters-open");
      if(desktopActive&&!filterPanel.hidden)filterPanel.open=true;
      doc.querySelector(".jw-mode-switch").hidden=!desktop;
      Object.keys(slots).forEach(function(id){
        var node=$(id), target=$(slots[id]), anchor=anchors[id];
        if(desktopActive && node.parentNode!==target) target.append(node);
        else if(!desktopActive && node.parentNode!==anchor.parentNode) anchor.parentNode.insertBefore(node,anchor.nextSibling);
        else if(!desktopActive && anchor.nextSibling!==node) anchor.parentNode.insertBefore(node,anchor.nextSibling);
      });
      $("jw-inspector").classList.toggle("jw-frame",!desktopActive);
      $("cum-card").hidden=desktopActive&&chartMode!=="equity";
      $("drawdown-card").hidden=desktopActive&&chartMode!=="drawdown";
      refreshCharts();
      if(desktopActive) {
        $("cum-card").querySelector("h2").textContent="Equity curve";
        $("tsc-card").querySelector("h2").textContent="Performance";
        if(!overviewRows.some(function(t){return t.id===selected;})) selected=overviewRows.length?overviewRows[0].id:"";
        renderOverviewTable(); inspect(selected);
      } else {
        $("cum-card").querySelector("h2").textContent="Daily net cumulative P&L";
        $("tsc-card").querySelector("h2").textContent="TSC Score";
        if(selected) inspect(selected);
      }
    }
    function show(next, id) {
      if (VIEWS.indexOf(next) < 0) return;
      view = next; body.dataset.jwView = next;
      doc.querySelectorAll("[data-jw-view]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.jwView === next)); });
      if (body.classList.contains("phone-panels")) {
        var map = { overview:"curve", trades:"trades", daily:"more", analytics:"curve", playbook:"insights", coach:"insights", settings:"more" };
        var btn = $("phone-tab-" + map[next]); if (btn) btn.click();
      }
      layout();
      if(next==="overview" && desktopActive && doc.scrollingElement) doc.scrollingElement.scrollTop=0;
      if (id) { inspect(id); var inspector=$("jw-inspector"); if(inspector&&!inspector.hidden) inspector.scrollIntoView({block:"nearest"}); }
    }
    function verifyMode() { body.dataset.jwMode = advanced ? "advanced" : "beginner"; $("jw-mode").textContent = advanced ? "Expert view" : "Beginner view"; $("jw-mode").setAttribute("aria-pressed", String(advanced)); doc.querySelectorAll("[data-jw-mode-target]").forEach(function(b){b.setAttribute("aria-pressed",String(b.dataset.jwModeTarget===body.dataset.jwMode));}); }
    function setMode(value) { advanced=value;verifyMode();try {win.localStorage.setItem("tp-journal-view-mode",body.dataset.jwMode);}catch(_){} }
    wide.addEventListener("change",layout);
    win.addEventListener("resize",function(){if(desktopActive)refreshCharts();});
    try { var savedMode=win.localStorage.getItem("tp-journal-view-mode");advanced=savedMode? savedMode==="advanced":desktop; } catch (_) {}
    verifyMode();
    $("jw-mode").addEventListener("click", function () { setMode(!advanced); });
    doc.querySelectorAll("[data-jw-mode-target]").forEach(function(b){b.addEventListener("click",function(){setMode(b.dataset.jwModeTarget==="advanced");});});
    function setPeriod(days) {
      var to = new Date(), from = new Date(to);
      $("filter-to").value = days === "all" ? "" : localDay(to);
      if (days !== "all") from.setDate(from.getDate() - Number(days) + 1);
      $("filter-from").value = days === "all" ? "" : localDay(from);
      $("filter-from").dispatchEvent(new Event("change", { bubbles: true }));
    }
    function button(text, action, cls) { var b = el("button", text, cls || "btn"); b.type = "button"; b.addEventListener("click", action); return b; }
    function dateLabel(value) {
      var d=new Date(value); return Number.isNaN(d.getTime())?String(value||"—").slice(0,10):d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
    }
    function price(value) { return Number.isFinite(value)?value.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:4}):"—"; }
    function rLabel(t) { var r=tradeR(t);return r==null?"—":r.toFixed(2)+"R"; }
    function cell(tr,value,cls) { var td=el("td",value,cls);tr.append(td);return td; }
    function renderOverviewTable() {
      var tbody=$("jw-overview-trade-body"), query=$("jw-overview-search").value.trim(), list=journal.filterTrades(overviewRows,{query:query});
      clear(tbody);var pages=Math.max(1,Math.ceil(list.length/pageSize));tablePage=Math.min(Math.max(0,tablePage),pages-1);
      var visible=list.slice(tablePage*pageSize,tablePage*pageSize+pageSize);
      visible.forEach(function(t){
        var tr=el("tr");tr.dataset.jwTradeId=t.id;tr.classList.toggle("jw-selected",t.id===selected);
        var td=cell(tr,null);var open=button(dateLabel(t.tradedAt),function(){inspect(t.id);},"jw-date-button");open.setAttribute("aria-label","Review "+t.symbol+" trade on "+dateLabel(t.tradedAt));td.append(open);
        cell(tr,t.symbol);var side=cell(tr,null);side.append(el("span",t.side==="long"?"Long":t.side==="short"?"Short":t.side||"—","jw-side "+(t.side==="long"?"jw-long":"jw-short")));
        cell(tr,t.setup||"—","jw-txt-truncate");cell(tr,price(t.entry));cell(tr,price(t.exit));cell(tr,t.size==null?"—":String(t.size));cell(tr,money(t.pnl),tone(t.pnl));cell(tr,rLabel(t));var tag=cell(tr,null,"jw-txt-truncate");tag.append(el("span",(t.tags||[]).join(", ")||"—","jw-tag"));tr.addEventListener("click",function(e){if(!e.target.closest("button"))inspect(t.id);});tbody.append(tr);
      });
      if(!list.length){var empty=el("tr"), td=cell(empty,query?"No trades match this search.":"No closed trades in this view.","jw-table-empty");td.colSpan=10;tbody.append(empty);}
      $("jw-overview-count").textContent=list.length?(tablePage*pageSize+1)+"–"+(tablePage*pageSize+visible.length)+" of "+list.length+" trades":"0 trades";
      $("jw-table-page").textContent=(tablePage+1)+" / "+pages;
      $("jw-table-prev").disabled=tablePage===0;$("jw-table-next").disabled=tablePage+1>=pages;
      $("jw-overview-sample").hidden=rows.length>0||!!(filters.from||filters.to||filters.symbol||filters.setup||filters.side);
      $("jw-overview-remove-sample").hidden=!rows.some(function(t){return t.sample;});
    }
    function paintSetupBars(result) {
      var host=$("jw-setup-bars");clear(host);
      if(!result.setups.length){host.append(el("p","Tag trades with a setup to compare performance.","note jw-panel-empty"));return;}
      var header=el("div",null,"jw-setup-line jw-setup-head");["Setup","Win rate","PF"].forEach(function(v){header.append(el("span",v));});host.append(header);
      result.setups.slice(0,4).forEach(function(g){var line=el("div",null,"jw-setup-line");var name=el("span",g.label,"jw-txt-truncate");name.title=g.label+" · "+g.count+" trades";var bar=el("div",null,"jw-setup-rate");var track=el("span",null,"jw-setup-track"),fill=el("span",null,"jw-setup-fill");fill.style.width=(Math.max(0,Math.min(1,g.winRate||0))*100)+"%";track.append(fill);bar.append(track,el("span",percent(g.winRate)));line.append(name,bar,el("span",factor(g.profitFactor)));host.append(line);});
    }
    function reviewNavigation() {
      var at=overviewRows.findIndex(function(t){return t.id===selected;});
      $("jw-review-index").textContent=at<0?"—":(at+1)+" of "+overviewRows.length;
      $("jw-review-prev").disabled=at<=0; $("jw-review-next").disabled=at<0||at+1>=overviewRows.length;
      $("jw-review-empty").hidden=at>=0;
      doc.querySelectorAll("#jw-overview-trade-body tr[data-jw-trade-id]").forEach(function(tr){tr.classList.toggle("jw-selected",tr.dataset.jwTradeId===selected);});
    }
    function pricePreview(t) {
      var chart=el("div",null,"jw-price-preview");
      var heading=el("div",null,"jw-price-heading");heading.append(el("strong",t.symbol+" · "+(t.side==="long"?"Long":"Short")),el("span",t.sample?"Sample trade":"Recorded prices","note"));chart.append(heading);
      var levels=[["Target",t.target,"jw-target"],["Exit",t.exit,"jw-exit"],["Entry",t.entry,"jw-entry"],["Stop",t.stop,"jw-stop"]].filter(function(v){return Number.isFinite(v[1]);}).sort(function(a,b){return b[1]-a[1];});
      if(!levels.length){chart.append(el("p","No execution prices recorded.","note jw-panel-empty"));}
      else {
        var plot=el("div",null,"jw-price-levels");
        // A labelled price ladder, not a synthetic candle chart. Equal spacing prevents overlapping labels.
        levels.forEach(function(l){var line=el("div",null,"jw-price-line "+l[2]);line.append(el("span",l[0]),el("i"),el("strong",price(l[1])));plot.append(line);});chart.append(plot);
      }
      if(t.chartUrl && /^https?:\/\//i.test(t.chartUrl)){
        var link=el("a","Open saved chart screenshot","jw-text-button");link.href=t.chartUrl;link.target="_blank";link.rel="noopener noreferrer";
        var preview=button("Show chart",function(){var img=el("img",null,"jw-saved-chart");img.alt="Saved chart for "+t.symbol;img.referrerPolicy="no-referrer";img.addEventListener("error",function(){img.replaceWith(el("p","This link cannot be displayed as an image. Open it directly below.","note"));});img.src=t.chartUrl;plotArea.replaceChildren(img);preview.remove();},"btn");
        var plotArea=el("div",null,"jw-saved-chart-area");chart.append(plotArea,preview,link);
      }
      return chart;
    }
    function renderDesktopReview(t,host) {
      host.append(pricePreview(t));
      var tabs=el("div",null,"jw-review-tabs");
      [["details","Details"],["notes","Notes"]].forEach(function(pair){var b=button(pair[1],function(){reviewTab=pair[0];inspect(t.id);},"jw-text-button");b.setAttribute("aria-pressed",String(reviewTab===pair[0]));tabs.append(b);});host.append(tabs);
      if(reviewTab==="notes") {
        host.append(el("h3","Trade reflection"),el("p",t.summary||t.notes||"No reflection recorded.","jw-reflection"));
      } else {
        var dl=el("dl",null,"jw-detail-grid");
        [["Instrument",t.symbol],["P&L",money(t.pnl)],["Side",t.side],["Quantity",t.size],["Setup",t.setup],["Realized R",rLabel(t)],["Entry",price(t.entry)],["Exit",price(t.exit)],["Stop",price(t.stop)],["Target",price(t.target)],["Date",dateLabel(t.tradedAt)],["Grade",t.grade]].forEach(function(pair){var row=el("div");row.append(el("dt",pair[0]),el("dd",pair[1]==null||pair[1]===""?"—":String(pair[1]),pair[0]==="P&L"?tone(t.pnl):""));dl.append(row);});host.append(dl);
        var checks=el("section",null,"jw-review-checks");checks.append(el("h3","Execution review"));
        var records=[["Followed trading plan",t.followedRules===true?"yes":t.followedRules===false?"no":"unknown"],["Setup recorded",t.setup?"yes":"unknown"],["Initial stop recorded",Number.isFinite(t.stop)?"yes":"unknown"],["Exit reason recorded",t.exitReason?"yes":"unknown"],["Reflection completed",isJournaled&&isJournaled(t)?"yes":"unknown"]];
        records.forEach(function(r){var item=el("div",null,"jw-check-line");item.append(el("span",r[1]==="yes"?"✓":r[1]==="no"?"×":"–","jw-check-icon "+r[1]),el("span",r[0]),el("small",r[1]==="yes"?"Recorded":r[1]==="no"?"No":"Not recorded"));checks.append(item);});host.append(checks);
        host.append(el("h3","Tags"));var tags=el("div",null,"jw-review-tags");(t.tags||[]).forEach(function(tag){tags.append(el("span",tag,"jw-tag"));});if(!tags.children.length)tags.append(el("span","No tags","note"));host.append(tags);
      }
      var actions=el("div",null,"jw-review-actions");actions.append(button("Edit trade",function(){var b=Array.from(doc.querySelectorAll("#trade-body [data-action=edit],#trade-cards [data-action=edit]")).find(function(b){return b.dataset.id===t.id;});if(b)b.click();}),button("Journal trade",function(){doc.dispatchEvent(new CustomEvent("tsc-journal-reflect",{detail:{id:t.id}}));},"btn primary"));host.append(actions);
    }
    function inspect(id) {
      var t = rows.find(function (r) { return r.id === id; }), host = $("jw-inspector");
      selected = t ? id : ""; clear(host); host.hidden = !t;
      reviewNavigation();
      if (!t) return;
      if(desktopActive){renderDesktopReview(t,host);return;}
      var top = el("div", null, "section-head"); top.append(el("h3", t.symbol + " · " + t.side), button("Close", function () { inspect(""); })); host.append(top);
      host.append(el("p", t.tradedAt + (t.sample ? " · Sample trade" : ""), "note"), el("p", money(t.pnl), "jw-inspector-pnl " + tone(t.pnl)));
      var dl = el("dl", null, "jw-detail-grid");
      [["Quantity",t.size],["Entry",t.entry],["Exit",t.exit],["Stop",t.stop],["Target",t.target],["Setup",t.setup],["Grade",t.grade],["Rules",t.followedRules === true ? "Followed" : t.followedRules === false ? "Broken" : "Not assessed"]].forEach(function (pair) {
        var wrap = el("div"); wrap.append(el("dt", pair[0]),el("dd", pair[1] == null || pair[1] === "" ? "—" : pair[1])); dl.append(wrap);
      }); host.append(dl);
      if (t.summary || t.notes) host.append(el("h4","Reflection"),el("p",t.summary || t.notes,"jw-reflection"));
      if (t.chartUrl && /^https?:\/\//i.test(t.chartUrl)) { var link = el("a","Open saved chart screenshot","btn"); link.href=t.chartUrl; link.target="_blank"; link.rel="noopener noreferrer"; host.append(link); }
      var actions=el("div",null,"journal-actions");
      actions.append(button("Edit trade",function(){ var b=Array.from(doc.querySelectorAll("[data-action=edit]")).find(function(b){return b.dataset.id===id;}); if(b)b.click(); }),
        button("Journal trade",function(){ doc.dispatchEvent(new CustomEvent("tsc-journal-reflect",{detail:{id:id}})); }));
      if (AI_COACH_ENABLED) actions.append(button("AI review",function(){ show("coach"); $("jw-ai-task").value="trade"; $("jw-ai-trade").value=id; }));
      host.append(actions);
    }
    function paint(trades, allNotes, currentFilters) {
      rows = closed(trades); notes = allNotes || []; filters = currentFilters || {};
      var now=new Date(), today=localDay(now);
      doc.querySelectorAll("[data-jw-period]").forEach(function(b){
        var days=b.dataset.jwPeriod, from=new Date(now); from.setDate(from.getDate()-Number(days)+1);
        var on=days==="all" ? !filters.from&&!filters.to : filters.to===today&&filters.from===localDay(from);
        b.setAttribute("aria-pressed",String(on));
      });
      var result = analyze(rows), m = result.metrics, host = $("jw-kpis"); clear(host);
      var cards = [["Net P&L",money(m.net),"Closed trades",tone(m.net)],["Win rate",percent(m.winRate),m.wins+" wins · "+m.losses+" losses",""],
        ["Profit factor",factor(m.profitFactor),"Gross win / loss",""],["Expectancy",money(m.expectancy),"Per closed trade",tone(m.expectancy)],
        ["Max drawdown",m.maxDrawdown == null ? "—" : money(-m.maxDrawdown),"Peak-to-trough loss","pnl-neg"],["Avg. R",m.avgR==null?"—":m.avgR.toFixed(2)+"R",m.rCount+" with initial stop",tone(m.avgR)]];
      var glyphs=["↗","◎","▥","↔","↘","◇"];
      cards.forEach(function (c,i) { var a=el("article",null,"jw-kpi jw-frame"), title=el("h3");var glyph=el("span",glyphs[i],"jw-kpi-icon");glyph.setAttribute("aria-hidden","true");title.append(glyph,el("span",c[0]));a.append(title,el("strong",c[1],c[3]),el("p",c[2],"note"));host.append(a); });
      overviewRows=(result.sampleOnly?rows:rows.filter(function(t){return !t.sample;})).slice().sort(function(a,b){return String(b.tradedAt).localeCompare(String(a.tradedAt));});
      var rangeButton=Array.from(doc.querySelectorAll("[data-jw-period]")).find(function(b){return b.getAttribute("aria-pressed")==="true";});
      $("jw-desktop-range").value=rangeButton?rangeButton.dataset.jwPeriod:"custom";
      renderOverviewTable();paintSetupBars(result);
      var basis = result.sampleOnly ? "Sample data · " : result.sampleCount ? "Real-only KPIs and insights; legacy charts include sample trades · " : "";
      $("jw-filter-scope").textContent = basis + m.count + " closed trade" + (m.count === 1 ? "" : "s") + " in view";
      [$("jw-insight-items"),$("jw-insight-full")].forEach(function(insights){
        clear(insights);
        result.insights.forEach(function (item) { var a=el("div",null,"jw-insight"); a.append(el("h3",item.title),el("p",item.detail)); insights.append(a); });
      });
      var setups = $("jw-setup-table"); clear(setups);
      if (!result.setups.length) setups.append(el("p","No tagged setups in this view.","empty-state"));
      else {
        var wrap = el("div",null,"table-wrap"); var table = el("table",null,"jw-setup-table"); var head=el("thead"), line=el("tr");
        ["Setup","Trades","Win rate","Net P&L","Avg / trade","Profit factor","Rule adherence"].forEach(function(label){line.append(el("th",label));}); head.append(line); table.append(head);
        var tbody=el("tbody"); result.setups.forEach(function(g){var tr=el("tr"); [g.label,g.count,percent(g.winRate),money(g.net),money(g.expectancy),factor(g.profitFactor),percent(g.adherence)].forEach(function(v,i){tr.append(el("td",v,i===3||i===4?tone(i===3?g.net:g.expectancy):""));}); tbody.append(tr);});table.append(tbody);wrap.append(table);setups.append(wrap);
      }
      var aiTrade = $("jw-ai-trade"), prev = aiTrade.value; clear(aiTrade);
      var opt = el("option","Filtered performance"); opt.value=""; aiTrade.append(opt);
      rows.filter(function(t){return !t.sample;}).slice().sort(function(a,b){return String(b.tradedAt).localeCompare(String(a.tradedAt));}).slice(0,100).forEach(function(t){var o=el("option",t.symbol+" · "+t.tradedAt+" · "+money(t.pnl));o.value=t.id;aiTrade.append(o);});aiTrade.value=prev; if(aiTrade.selectedIndex<0)aiTrade.value="";
      if(desktopActive && !overviewRows.some(function(t){return t.id===selected;}))selected=overviewRows.length?overviewRows[0].id:"";
      if(desktopActive || selected) inspect(selected);
      if (pending) cancelPreview();
    }
    function cancelPreview() { pending = null; $("jw-ai-preview").hidden = true; $("jw-ai-payload").textContent = ""; }
    function status(t) { $("jw-ai-status").textContent = t; }
    $("jw-ai-form").addEventListener("submit", function (event) {
      event.preventDefault();
      if (!AI_COACH_ENABLED || busy) return;
      pending = snapshot(rows, notes, { task:$("jw-ai-task").value, question:$("jw-ai-question").value, selectedId:$("jw-ai-trade").value,
        includeNotes:$("jw-ai-notes").checked, from:filters.from, to:filters.to });
      if (!pending.statistics.count && !pending.question && !pending.dailyNotes.length) { cancelPreview(); status("Add real trades or write a question first."); return; }
      $("jw-ai-payload").textContent = JSON.stringify(pending,null,2); $("jw-ai-preview").hidden=false;
      status("Review this snapshot. Nothing has been sent yet.");
    });
    $("jw-ai-cancel").addEventListener("click",cancelPreview);
    $("jw-ai-form").addEventListener("input",function(){ if(pending){cancelPreview();status("Inputs changed. Preview a new request.");} });
    $("jw-ai-send").addEventListener("click",async function () {
      if (!AI_COACH_ENABLED || !pending || busy) return;
      var request = pending; cancelPreview(); busy = true; $("jw-ai-submit").disabled = true; $("jw-ai-result").hidden = true; $("jw-ai-copy-text").textContent = "";
      status("Connecting to the coach…");
      try {
        var cloud=win.TSC_CLOUD_CLIENT_PROMISE;
        if (cloud && cloud.start) cloud=cloud.start();
        var ready=await cloud, client=ready && ready.client;
        if (!client || !client.auth || !client.functions) throw new Error("Sign in with Discord to use AI coaching.");
        var auth=await client.auth.getSession();
        if (!auth.data || !auth.data.session) throw new Error("Sign in with Discord to use AI coaching.");
        var response=await client.functions.invoke("journal-coach",{body:request});
        if (response.error) {
          var message="AI coaching is unavailable. The journal and calculated insights still work.";
          try { var detail=await response.error.context.json(); if(detail && typeof detail.error==="string")message=detail.error; } catch (_) {}
          throw new Error(message);
        }
        var still=await client.auth.getSession();
        if (!still.data || !still.data.session || still.data.session.user.id!==auth.data.session.user.id) throw new Error("Your account changed. Request a new review.");
        if (!response.data || typeof response.data.answer!=="string" || !response.data.answer.trim()) throw new Error("The AI service returned no review.");
        $("jw-ai-copy-text").textContent=response.data.answer; $("jw-ai-result").hidden=false; status("Review ready. Verify AI interpretations against your actual records.");
      } catch (err) { status(err.message || "AI coaching is unavailable."); }
      finally { busy=false; $("jw-ai-submit").disabled=false; }
    });
    $("jw-ai-copy").addEventListener("click",async function(){try{await win.navigator.clipboard.writeText($("jw-ai-copy-text").textContent);status("Copied.");}catch(_){status("Select and copy the response manually.");}});
    doc.addEventListener("tsc-journal-account-changed",function(){selected="";tablePage=0;pending=null;inspect("");});
    $("jw-overview-search").addEventListener("input",function(){tablePage=0;renderOverviewTable();});
    $("jw-table-prev").addEventListener("click",function(){tablePage--;renderOverviewTable();});
    $("jw-table-next").addEventListener("click",function(){tablePage++;renderOverviewTable();});
    $("jw-review-prev").addEventListener("click",function(){var i=overviewRows.findIndex(function(t){return t.id===selected;});if(i>0)inspect(overviewRows[i-1].id);});
    $("jw-review-next").addEventListener("click",function(){var i=overviewRows.findIndex(function(t){return t.id===selected;});if(i>=0&&i+1<overviewRows.length)inspect(overviewRows[i+1].id);});
    $("jw-review-add").addEventListener("click",function(){var add=$("hero-log")||$("add-trade");if(add)add.click();});
    $("jw-overview-sample").addEventListener("click",function(){$("load-sample").click();});
    $("jw-overview-remove-sample").addEventListener("click",function(){$("remove-sample").click();});
    function toggleFilters(show){body.classList.toggle("jw-filters-open",show);var panel=doc.querySelector(".dash-filters");panel.hidden=desktopActive&&!show;if(show)panel.open=true;$("jw-desktop-filter").setAttribute("aria-expanded",String(show));}
    $("jw-desktop-filter").addEventListener("click",function(){toggleFilters(!body.classList.contains("jw-filters-open"));});
    $("jw-desktop-range").addEventListener("change",function(){if(this.value==="custom"){toggleFilters(true);}else{setPeriod(this.value);}});
    doc.querySelectorAll("[data-jw-chart]").forEach(function(b){b.addEventListener("click",function(){chartMode=b.dataset.jwChart;doc.querySelectorAll("[data-jw-chart]").forEach(function(n){n.setAttribute("aria-pressed",String(n.dataset.jwChart===chartMode));});$("cum-card").hidden=chartMode!=="equity";$("drawdown-card").hidden=chartMode!=="drawdown";refreshCharts();});});
    $("jw-import").addEventListener("click",function(){$("import-csv").click();});
    doc.addEventListener("click",function(event){
      var nav=event.target.closest("[data-jw-view],[data-jw-go],[data-jw-period],[data-jw-coach-mode]");
      if(nav){if(nav.dataset.jwView||nav.dataset.jwGo)show(nav.dataset.jwView||nav.dataset.jwGo);else if(nav.dataset.jwPeriod)setPeriod(nav.dataset.jwPeriod);else if(AI_COACH_ENABLED){show("coach");$("jw-ai-task").value=nav.dataset.jwCoachMode;}return;}
      var row=event.target.closest("#trade-body tr[data-trade-id], #trade-cards [data-trade-id]");
      if(row&&!event.target.closest("button,a,input"))inspect(row.dataset.tradeId);
    });
    doc.querySelectorAll(".jw-nav,.jw-topfilters,#jw-kpis,#jw-insight-preview,#jw-playbook").forEach(function(n){n.hidden=false;});
    $("jw-coach").hidden = !AI_COACH_ENABLED;
    doc.querySelectorAll("[data-jw-coach-mode]").forEach(function(n){n.hidden=!AI_COACH_ENABLED;});
    body.classList.add("jw-ready"); show(({ "#trades":"trades","#notes":"daily","#stats":"analytics","#equity":"analytics","#insights":"coach","#backup":"settings" })[win.location.hash] || "overview");
    return { paint:paint, show:show };
  }
  return { metrics:metrics, analyze:analyze, snapshot:snapshot, mount:mount, MIN_GROUP:MIN_GROUP, tradeR:tradeR, AI_COACH_ENABLED:AI_COACH_ENABLED };
});
