/* Sticky site menu: dropdowns on desktop, slide-out drawer on small screens.
   Current page comes from body[data-page]. Trading Academy keeps its own menu
   code in app.js so course chapters and hash routes stay in that file. */
(function () {
  "use strict";

  var toggle = document.getElementById("nav-toggle");
  var menu = document.getElementById("site-menu");
  var backdrop = document.getElementById("nav-backdrop");
  var label = document.getElementById("nav-toggle-label");
  if (!toggle || !menu || window.__tscNavBound) return;
  window.__tscNavBound = true;

  var page = document.body.getAttribute("data-page");
  if (page) {
    document.querySelectorAll("[data-nav]").forEach(function (el) {
      if (el.getAttribute("data-nav") === page) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
    if (page === "journal") {
      document.querySelectorAll(".journal-nav").forEach(function (el) {
        el.setAttribute("aria-current", "page");
      });
    }
    var toolsBtn = document.getElementById("more-btn");
    if (toolsBtn) {
      toolsBtn.classList.toggle("is-section", page === "calculator" || page === "tape" || page === "pit");
    }
  }

  var pairIds = [
    ["courses-btn", "courses-panel"],
    ["chapters-btn", "chapters-panel"],
    ["more-btn", "more-panel"]
  ];
  var mq = window.matchMedia("(max-width: 880px)");

  function mobile() { return mq.matches; }

  function setExpanded(btn, open) {
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    var panel = document.getElementById(btn.getAttribute("aria-controls"));
    if (panel) panel.hidden = !open;
  }

  function closeDropdowns(exceptId) {
    pairIds.forEach(function (pair) {
      if (pair[0] === exceptId) return;
      var btn = document.getElementById(pair[0]);
      if (btn) setExpanded(btn, false);
    });
  }

  function menuOpen() { return document.body.classList.contains("nav-open"); }

  function applyMobileHidden() {
    if (mobile() && !menuOpen()) {
      menu.setAttribute("inert", "");
      menu.setAttribute("aria-hidden", "true");
    } else {
      menu.removeAttribute("inert");
      menu.removeAttribute("aria-hidden");
    }
  }

  function openMobile() {
    document.body.classList.add("nav-open");
    toggle.setAttribute("aria-expanded", "true");
    if (label) label.textContent = "Close menu";
    if (backdrop) backdrop.hidden = false;
    applyMobileHidden();
    var first = menu.querySelector("button, a");
    if (first) first.focus();
  }

  function closeMobile(focusToggle) {
    document.body.classList.remove("nav-open");
    toggle.setAttribute("aria-expanded", "false");
    if (label) label.textContent = "Open menu";
    if (backdrop) backdrop.hidden = true;
    closeDropdowns();
    applyMobileHidden();
    if (focusToggle) toggle.focus();
  }

  toggle.addEventListener("click", function () {
    if (menuOpen()) closeMobile(false);
    else openMobile();
  });
  if (backdrop) backdrop.addEventListener("click", function () { closeMobile(true); });

  pairIds.forEach(function (pair) {
    var btn = document.getElementById(pair[0]);
    var panel = document.getElementById(pair[1]);
    if (!btn || !panel) return;
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      closeDropdowns(pair[0]);
      setExpanded(btn, !open);
    });
    btn.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowDown" && event.key !== "Enter" && event.key !== " ") return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        closeDropdowns(pair[0]);
        setExpanded(btn, true);
        var first = panel.querySelector("a, button");
        if (first) first.focus();
      }
    });
    panel.addEventListener("keydown", function (event) {
      var items = Array.prototype.filter.call(panel.querySelectorAll("a, button"), function (el) {
        return !el.closest("[hidden]");
      });
      var index = Array.prototype.indexOf.call(items, document.activeElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (items.length) items[(index + 1) % items.length].focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (index <= 0) btn.focus();
        else items[index - 1].focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        if (items[0]) items[0].focus();
      } else if (event.key === "End") {
        event.preventDefault();
        if (items.length) items[items.length - 1].focus();
      }
    });
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    var openBtn = null;
    pairIds.forEach(function (pair) {
      var btn = document.getElementById(pair[0]);
      if (btn && btn.getAttribute("aria-expanded") === "true") openBtn = btn;
    });
    if (openBtn) {
      event.preventDefault();
      setExpanded(openBtn, false);
      openBtn.focus();
      return;
    }
    if (mobile() && menuOpen()) {
      event.preventDefault();
      closeMobile(true);
    }
  });

  document.addEventListener("click", function (event) {
    if (event.target.closest(".topbar") || event.target.closest("#nav-backdrop")) return;
    closeDropdowns();
  });

  document.addEventListener("focusin", function (event) {
    if (event.target.closest(".menu-item")) return;
    closeDropdowns();
  });

  menu.addEventListener("click", function (event) {
    if (event.target.closest("a") && mobile()) closeMobile(false);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Tab" || !mobile() || !menuOpen()) return;
    var brand = document.querySelector(".brand");
    var nodes = [brand, toggle].concat(Array.prototype.slice.call(menu.querySelectorAll("a, button")));
    var visible = nodes.filter(function (el) {
      return el && !el.closest("[hidden]") && !el.hasAttribute("disabled");
    });
    if (!visible.length) return;
    var first = visible[0];
    var last = visible[visible.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  window.addEventListener("hashchange", function () {
    closeDropdowns();
    if (menuOpen()) closeMobile(false);
  });

  function onModeChange() {
    if (!mobile()) {
      document.body.classList.remove("nav-open");
      toggle.setAttribute("aria-expanded", "false");
      if (label) label.textContent = "Open menu";
      if (backdrop) backdrop.hidden = true;
    }
    applyMobileHidden();
  }
  if (mq.addEventListener) mq.addEventListener("change", onModeChange);
  else if (mq.addListener) mq.addListener(onModeChange);
  applyMobileHidden();

  var countNode = document.getElementById("journal-nav-count");
  if (countNode) {
    var reviewCount = 0;
    try {
      var savedJournal = JSON.parse(window.localStorage.getItem("tsc-journal-v1") || "null");
      var savedTrades = savedJournal && savedJournal.trades;
      if (Array.isArray(savedTrades)) {
        savedTrades.forEach(function (trade) { if (trade && trade.needsReview) reviewCount += 1; });
      }
    } catch (err) { reviewCount = 0; }
    if (reviewCount) {
      countNode.hidden = false;
      countNode.textContent = String(reviewCount);
    }
  }
})();
