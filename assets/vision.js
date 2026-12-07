/* Thin rotating banner on the hub.
   Ten curated photos live in assets/vision/. Nothing is typed and
   nothing is sent to an image service. Sign-in lives in the site header.
   tsc-vision-v1 is ignored. public.visions is unused; no new migration. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscVision = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { api.boot(document); });
    else api.boot(document);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var STORAGE_KEY = "tsc-vision-v1";
  var ROTATE_MS = 6000;
  var SWIPE_MIN = 40;
  var TAGLINE = "Trade for the life you want";
  var IMAGE_SIZES = "(max-width: 768px) 100vw, 1080px";
  var BANNERS = [
    { id: "home-office", label: "Home office", focus: "center 40%", alt: "A home office desk with trading screens and a city skyline at sunrise" },
    { id: "beach-villa", label: "Beach villa", focus: "center 42%", alt: "A laptop by an infinity pool, palm trees, and the ocean" },
    { id: "penthouse-night", label: "Penthouse at night", focus: "center 40%", alt: "A penthouse office with trading screens above a city at night" },
    { id: "mountain-cabin", label: "Mountain cabin", focus: "center 38%", alt: "A cabin desk looking out on snowy mountains at sunrise" },
    { id: "dream-home", label: "Dream home", focus: "center 45%", alt: "A modern house and a car in the driveway at sunset" },
    { id: "first-class", label: "First class", focus: "center 40%", alt: "A first class airplane seat with a laptop above the clouds" },
    { id: "yacht", label: "Yacht", focus: "center 38%", alt: "The deck of a yacht along a rocky coast" },
    { id: "family-dinner", label: "Family dinner", focus: "center 36%", alt: "Family dinner outside at sunset" },
    { id: "coastal-drive", label: "Coastal drive", focus: "center 48%", alt: "A car on a coast road at sunset" },
    { id: "city-balcony", label: "City balcony", focus: "center 42%", alt: "A balcony looking over a city skyline at dusk" }
  ];

  function bannerIndex(id) {
    for (var i = 0; i < BANNERS.length; i++) {
      if (BANNERS[i].id === id) return i;
    }
    return -1;
  }

  function randomIndex(random) {
    var roll = typeof random === "function" ? Number(random()) : Math.random();
    if (!Number.isFinite(roll) || roll < 0) roll = 0;
    if (roll >= 1) roll = roll % 1;
    return Math.floor(roll * BANNERS.length);
  }

  function bannerSources(id) {
    if (bannerIndex(id) < 0) return null;
    var base = "assets/vision/" + id;
    return {
      jpg: base + ".jpg",
      srcset: base + "-800.webp 800w, " + base + "-1600.webp 1600w",
      sizes: IMAGE_SIZES
    };
  }

  function swipeMove(dx, dy) {
    var across = Number(dx);
    var down = Number(dy);
    if (!Number.isFinite(across) || !Number.isFinite(down)) return 0;
    if (Math.abs(across) < SWIPE_MIN) return 0;
    if (Math.abs(down) > Math.abs(across)) return 0;
    return across < 0 ? 1 : -1;
  }

  function ignoreLegacy(storage) {
    if (!storage || typeof storage.getItem !== "function") return null;
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (raw) JSON.parse(raw);
    } catch (err) { /* old or broken data is left untouched */ }
    return null;
  }

  function present(input) {
    var source = input || {};
    var index = Number(source.index);
    if (!Number.isFinite(index) || index < 0 || index >= BANNERS.length) index = 0;
    var banner = BANNERS[index];
    var files = bannerSources(banner.id);
    return {
      banner: banner.id,
      alt: banner.alt,
      focus: banner.focus,
      tagline: TAGLINE,
      rotateMs: ROTATE_MS,
      dotCount: BANNERS.length,
      activeDot: index + 1,
      jpg: files.jpg,
      srcset: files.srcset
    };
  }

  function boot(doc) {
    var page = doc || (typeof document !== "undefined" ? document : null);
    if (!page || typeof page.getElementById !== "function") return;
    var host = page.getElementById("my-vision");
    if (!host || host.getAttribute("data-vision-ready") === "1") return;
    host.setAttribute("data-vision-ready", "1");

    var scope = typeof globalThis !== "undefined" ? globalThis : window;
    var storage = null;
    try { storage = scope.localStorage; } catch (err) { storage = null; }
    ignoreLegacy(storage);

    var state = { index: randomIndex() };
    var front = 0;
    var loadToken = 0;
    var holds = { hover: false, focus: false, hidden: false };
    var timer = null;
    var swipe = null;
    var reduced = false;
    try {
      reduced = !!(scope.matchMedia && scope.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (err) { reduced = false; }

    function el(tag, className, text) {
      var node = page.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    function layer() {
      var picture = page.createElement("picture");
      picture.className = "vision-layer";
      var source = page.createElement("source");
      source.type = "image/webp";
      var img = el("img", "vision-photo");
      img.alt = "";
      img.width = 1600;
      img.height = 900;
      img.decoding = "async";
      img.draggable = false;
      picture.appendChild(source);
      picture.appendChild(img);
      return picture;
    }

    var frame = el("div", "vision-frame");
    frame.tabIndex = 0;
    frame.setAttribute("aria-roledescription", "carousel");
    var layers = [layer(), layer()];
    frame.appendChild(layers[0]);
    frame.appendChild(layers[1]);

    var tagline = el("p", "vision-tagline", TAGLINE);
    frame.appendChild(tagline);

    var dots = el("div", "vision-dots");
    dots.setAttribute("role", "tablist");
    dots.setAttribute("aria-label", "Banners");
    BANNERS.forEach(function (item, index) {
      var dot = el("button", "vision-dot");
      dot.type = "button";
      dot.setAttribute("role", "tab");
      dot.setAttribute("aria-label", item.label);
      dot.appendChild(el("span"));
      dot.addEventListener("click", function () { show(index); arm(); });
      dots.appendChild(dot);
    });
    frame.appendChild(dots);

    var status = el("p", "vision-sr");
    status.setAttribute("role", "status");
    frame.appendChild(status);

    host.className = "vision-banner";
    host.setAttribute("role", "region");
    host.setAttribute("aria-label", "My Vision");
    host.appendChild(frame);

    function paintDots() {
      var nodes = dots.querySelectorAll(".vision-dot");
      for (var i = 0; i < nodes.length; i++) {
        if (i === state.index) nodes[i].setAttribute("aria-current", "true");
        else nodes[i].removeAttribute("aria-current");
      }
      var banner = BANNERS[state.index];
      status.textContent = banner.label + ", " + (state.index + 1) + " of " + BANNERS.length;
    }

    function show(index) {
      var count = BANNERS.length;
      var next = (index + count) % count;
      var banner = BANNERS[next];
      var files = bannerSources(banner.id);
      var incoming = 1 - front;
      var picture = layers[incoming];
      var img = picture.querySelector("img");
      var source = picture.querySelector("source");
      var token = ++loadToken;
      var revealed = false;
      function reveal() {
        if (token !== loadToken || revealed) return;
        revealed = true;
        if (reduced) picture.classList.add("is-cut");
        picture.classList.add("is-on");
        layers[front].classList.remove("is-on");
        front = incoming;
        state.index = next;
        paintDots();
      }
      if (img.getAttribute("data-banner") === banner.id) {
        reveal();
        return;
      }
      img.onload = function () { reveal(); };
      img.onerror = function () { reveal(); };
      source.srcset = files.srcset;
      source.sizes = IMAGE_SIZES;
      img.style.objectPosition = banner.focus;
      img.alt = banner.alt;
      img.src = files.jpg;
      img.setAttribute("data-banner", banner.id);
      if (img.complete && img.naturalWidth > 0) reveal();
    }

    function step(delta) {
      show(state.index + delta);
      arm();
    }

    function blocked() {
      return reduced || holds.hover || holds.focus || holds.hidden;
    }

    function arm() {
      if (timer) clearTimeout(timer);
      timer = null;
      if (blocked()) return;
      timer = setTimeout(function () { show(state.index + 1); arm(); }, ROTATE_MS);
    }

    function hold(key, on) {
      holds[key] = on;
      if (blocked()) {
        if (timer) clearTimeout(timer);
        timer = null;
        return;
      }
      arm();
    }

    frame.addEventListener("mouseenter", function () { hold("hover", true); });
    frame.addEventListener("mouseleave", function () { hold("hover", false); });
    frame.addEventListener("focusin", function () { hold("focus", true); });
    frame.addEventListener("focusout", function (event) {
      if (!frame.contains(event.relatedTarget)) hold("focus", false);
    });
    frame.addEventListener("keydown", function (event) {
      if (event.target !== frame) return;
      if (event.key === "ArrowRight") { step(1); event.preventDefault(); }
      else if (event.key === "ArrowLeft") { step(-1); event.preventDefault(); }
    });
    frame.addEventListener("pointerdown", function (event) {
      if (event.target.closest && event.target.closest("button, a")) return;
      swipe = { x: event.clientX, y: event.clientY, id: event.pointerId };
      if (frame.setPointerCapture) {
        try { frame.setPointerCapture(event.pointerId); } catch (err) { /* swipe still uses pointerup */ }
      }
    });
    frame.addEventListener("pointermove", function (event) {
      if (!swipe || event.pointerId !== swipe.id) return;
      var across = event.clientX - swipe.x;
      var down = event.clientY - swipe.y;
      if (Math.abs(across) > 10 && Math.abs(across) > Math.abs(down)) event.preventDefault();
    }, { passive: false });
    frame.addEventListener("pointerup", function (event) {
      if (!swipe || event.pointerId !== swipe.id) return;
      var delta = swipeMove(event.clientX - swipe.x, event.clientY - swipe.y);
      swipe = null;
      if (delta) step(delta);
    });
    frame.addEventListener("pointercancel", function () { swipe = null; });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", function () {
        hold("hidden", document.hidden);
      });
    }

    showFirst();
    function showFirst() {
      var banner = BANNERS[state.index];
      var files = bannerSources(banner.id);
      var img = layers[0].querySelector("img");
      var source = layers[0].querySelector("source");
      source.srcset = files.srcset;
      source.sizes = IMAGE_SIZES;
      img.style.objectPosition = banner.focus;
      img.alt = banner.alt;
      img.src = files.jpg;
      img.setAttribute("data-banner", banner.id);
      layers[0].classList.add("is-on");
      paintDots();
      arm();
    }
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    ROTATE_MS: ROTATE_MS,
    TAGLINE: TAGLINE,
    BANNERS: BANNERS,
    bannerSources: bannerSources,
    swipeMove: swipeMove,
    ignoreLegacy: ignoreLegacy,
    randomIndex: randomIndex,
    present: present,
    boot: boot
  };
});
