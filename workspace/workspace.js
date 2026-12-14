(function () {
  "use strict";

  var frame = document.getElementById("workspace-content");
  var workspace = document.querySelector(".workspace-main");
  var base = new URL("../", location.href);
  var routes = new Map([
    ["", "home"], ["journal/", "journal"], ["backtest/", "backtest"],
    ["studies/", "studies"], ["news/", "news"], ["earnings/", "earnings"],
    ["trading-class/", "academy"], ["calculator/", "calculator"],
    ["meme-screener/", "tape"], ["meme-coins/", "pit"],
    ["settings/", "settings"], ["help/", "help"]
  ]);
  var activeUrl;
  var attachedDocument;

  function resolveRoute(target) {
    var url;
    try { url = new URL(target, base); }
    catch (error) { return null; }
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
    var route = url.pathname.slice(base.pathname.length).replace(/index\.html$/, "");
    if (!routes.has(route)) return null;
    return { url: url, route: route, name: routes.get(route) };
  }

  function paintNavigation(current) {
    document.querySelectorAll("#site-menu a[href]").forEach(function (link) {
      var item = resolveRoute(link.href);
      var sameRoute = item && item.route === current.route;
      var selected = sameRoute && (current.name !== "academy" || item.url.hash === current.url.hash);
      if (selected) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function recordRoute(current, replace) {
    var shellUrl = new URL(location.href);
    shellUrl.searchParams.set("view", current.url.href.slice(base.href.length));
    if (shellUrl.href === location.href) return;
    if (replace) history.replaceState(null, "", shellUrl);
    else history.pushState(null, "", shellUrl);
  }

  function showRoute(current) {
    activeUrl = current.url;
    paintNavigation(current);
    workspace.setAttribute("aria-busy", "true");
    if (frame.hasAttribute("src")) frame.contentWindow.location.replace(current.url.href);
    else frame.src = current.url.href;
  }

  function onLink(event) {
    if (event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    var link = event.target.closest && event.target.closest("a[href]");
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    var current = resolveRoute(link.href);
    if (!current) return;
    if (event.currentTarget !== document && activeUrl &&
        current.url.pathname === activeUrl.pathname && current.url.search === activeUrl.search) return;
    event.preventDefault();
    if (activeUrl && current.url.href === activeUrl.href) return;
    recordRoute(current, false);
    showRoute(current);
  }

  frame.addEventListener("load", function () {
    workspace.removeAttribute("aria-busy");
    var current;
    try { current = resolveRoute(frame.contentWindow.location.href); }
    catch (error) { return; }
    if (!current) return;
    activeUrl = current.url;
    paintNavigation(current);
    recordRoute(current, true);
    var child = frame.contentDocument;
    if (attachedDocument === child) return;
    attachedDocument = child;
    child.addEventListener("click", onLink);
    frame.contentWindow.addEventListener("hashchange", function () {
      var next = resolveRoute(frame.contentWindow.location.href);
      if (!next) return;
      activeUrl = next.url;
      paintNavigation(next);
      recordRoute(next, true);
    });
  });

  function restoreRoute() {
    var target = new URL(location.href).searchParams.get("view");
    var current = resolveRoute(target || "./") || resolveRoute("./");
    showRoute(current);
  }

  document.addEventListener("click", onLink);
  window.addEventListener("popstate", restoreRoute);
  restoreRoute();
})();