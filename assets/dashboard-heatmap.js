/* Dashboard Market Heatmap: TradingView's free public Stock Heatmap (dark), view-only:
   zoom, pan and hover tooltips work, but clicks never open links or popups.
   Loaded by index.html, so it runs on the web dashboard and inside TradePortal Desktop.
   Desktop: the Command-Center dashboard replaces the old hub sections, so the card goes in the
   left column directly under the price chart card (.tp-cc-chartcard), above Market Sessions / Risk.
   Web: there is no price chart, so the card goes directly under the page intro at the top.
   The widget iframe is created only after the card sits in its final parent, because moving an
   iframe reloads it. */
(function () {
  "use strict";
  var SECTION_ID = "tsc-market-heatmap";
  var HEATMAP_SCRIPT = "https://s3.tradingview.com/external-embedding/embed-widget-stock-heatmap.js";
  var CONFIG = {
    dataSource: "SPX500",
    blockSize: "market_cap_basic",
    blockColor: "change",
    grouping: "sector",
    locale: "en",
    symbolUrl: "",
    colorTheme: "dark",
    exchanges: [],
    hasTopBar: false,
    isDataSetEnabled: false,
    isZoomEnabled: true,
    hasSymbolTooltip: true,
    isMonoSize: false,
    width: "100%",
    height: "100%"
  };

  function isDesktop() {
    var root = document.documentElement;
    return !!(root && root.classList.contains("tsc-desktop") && root.classList.contains("tp-desktop"));
  }

  function widgetDoc() {
    var json = JSON.stringify(CONFIG).replace(/</g, "\\u003c");
    return '<!doctype html><html style="background:#0d0f1e;color-scheme:dark"><head><meta charset="utf-8">' +
      '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#0d0f1e!important;color-scheme:dark}' +
      '.tradingview-widget-container,.tradingview-widget-container__widget{width:100%;height:100%}' +
      '.tradingview-widget-copyright{display:none!important}</style></head><body>' +
      '<div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div>' +
      '<script type="text/javascript" src="' + HEATMAP_SCRIPT + '" async>' + json + '<\/script></div></body></html>';
  }

  function buildSection() {
    var sec = document.createElement("section");
    sec.id = SECTION_ID;
    sec.className = "tsc-heatmap";
    sec.setAttribute("aria-labelledby", "tsc-heatmap-title");

    var head = document.createElement("div");
    head.className = "tsc-heatmap-head";
    var title = document.createElement("h2");
    title.id = "tsc-heatmap-title";
    title.className = "tsc-heatmap-title";
    title.textContent = "Market Heatmap";
    head.appendChild(title);

    var frameWrap = document.createElement("div");
    frameWrap.className = "tsc-heatmap-frame";
    sec.appendChild(head);
    sec.appendChild(frameWrap);
    return sec;
  }

  function mountWidget(sec) {
    var frameWrap = sec.querySelector(".tsc-heatmap-frame");
    if (!frameWrap || frameWrap.querySelector("iframe")) return;
    var frame = document.createElement("iframe");
    frame.className = "tsc-heatmap-widget";
    frame.title = "TradingView stock heatmap";
    frame.setAttribute("loading", "lazy");
    frame.setAttribute("frameborder", "0");
    frame.setAttribute("scrolling", "no");
    // Sandbox omits popup and top-navigation permissions: link clicks and
    // window.open inside the widget (and TradingView's nested iframe) are blocked by the browser.
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    frame.srcdoc = widgetDoc();
    frameWrap.appendChild(frame);
  }

  function dashboardEl() {
    var dash = document.getElementById("dashboard");
    if (!dash || !document.body || document.body.getAttribute("data-page") !== "home") return null;
    return dash;
  }

  // Puts sec directly after anchor. Does nothing when it is already there, so the iframe never reloads.
  function placeAfter(sec, anchor) {
    if (anchor.nextSibling === sec && sec.parentNode === anchor.parentNode) return;
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);
  }

  function place() {
    var dash = dashboardEl();
    if (!dash) return false;
    var anchor = null;
    var cc0 = null;
    if (isDesktop()) {
      cc0 = dash.querySelector(".tp-cc-dash");
      var cc = dash.querySelector(".tp-cc-dash");
      anchor = cc && cc.querySelector(".tp-cc-chartcard");
      if (!anchor || !anchor.parentNode) return false; // desktop dashboard still building
    } else {
      anchor = dash.querySelector(":scope > .page-intro");
    }
    var sec = document.getElementById(SECTION_ID) || buildSection();
    // Once the dashboard layout manager owns placement (customizable panels), never re-pin the
    // card: the user may have moved or hidden it. Just make sure the widget exists.
    if (isDesktop() && cc0 && cc0.getAttribute && cc0.getAttribute("data-tp-layout") === "1" && sec.parentNode && cc0.contains(sec)) {
      mountWidget(sec);
      return true;
    }
    if (anchor) {
      placeAfter(sec, anchor);
    } else if (sec.parentNode !== dash) {
      var foot = dash.querySelector(":scope > .page-foot");
      if (foot) dash.insertBefore(sec, foot);
      else dash.appendChild(sec);
    }
    mountWidget(sec);
    return true;
  }

  function boot() {
    var placed = place();
    if (placed && !isDesktop()) return;
    if (!window.MutationObserver) return;
    // Desktop can rebuild parts of the dashboard, so keep the card pinned under the chart.
    var obs = new MutationObserver(function () { place(); });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
