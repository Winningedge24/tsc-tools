/* Dashboard Market Heatmap: TradingView's free public Stock Heatmap (dark) + Open Finviz link.
   Loaded by index.html, so it runs on the web dashboard and inside TradePortal Desktop.
   On desktop the Command-Center dashboard (.tp-cc-dash) replaces the old hub sections, so the
   card is moved to the end of .tp-cc-dash there. The widget iframe is created only after the
   card sits in its final parent, because moving an iframe reloads it. */
(function () {
  "use strict";
  var SECTION_ID = "tsc-market-heatmap";
  var FINVIZ_MAP = "https://finviz.com/map?t=sec_all";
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
    hasTopBar: true,
    isDataSetEnabled: true,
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
    var copy = document.createElement("div");
    copy.className = "tsc-heatmap-copy";
    var title = document.createElement("h2");
    title.id = "tsc-heatmap-title";
    title.className = "tsc-heatmap-title";
    title.textContent = "Market Heatmap";
    var sub = document.createElement("p");
    sub.className = "tsc-heatmap-sub";
    sub.textContent = "Live sector performance \u00b7 TradingView";
    copy.appendChild(title);
    copy.appendChild(sub);

    var link = document.createElement("a");
    link.className = "tsc-heatmap-finviz";
    link.href = FINVIZ_MAP;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Open Finviz \u2197";

    head.appendChild(copy);
    head.appendChild(link);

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
    frame.srcdoc = widgetDoc();
    frameWrap.appendChild(frame);
  }

  // Returns the element the card should live in, or null while the desktop dashboard is still building.
  function target() {
    var dash = document.getElementById("dashboard");
    if (!dash || !document.body || document.body.getAttribute("data-page") !== "home") return null;
    if (isDesktop()) return dash.querySelector(".tp-cc-dash");
    return dash;
  }

  function place() {
    var host = target();
    if (!host) return false;
    var sec = document.getElementById(SECTION_ID) || buildSection();
    if (host === document.getElementById("dashboard")) {
      var foot = host.querySelector(":scope > .page-foot");
      if (sec.parentNode !== host || (foot && sec.nextSibling !== foot)) {
        if (foot) host.insertBefore(sec, foot);
        else host.appendChild(sec);
      }
    } else if (sec.parentNode !== host || host.lastElementChild !== sec) {
      host.appendChild(sec);
    }
    mountWidget(sec);
    return true;
  }

  function boot() {
    if (place()) return;
    if (!window.MutationObserver) return;
    var tries = 0;
    var obs = new MutationObserver(function () {
      if (place() || ++tries > 400) obs.disconnect();
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
