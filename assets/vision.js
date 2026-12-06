/* My Vision on the hub.
   Six curated banners live in assets/vision/. Nothing is sent to an
   image service. localStorage key tsc-vision-v1 stores {banner, goal}.

   Supabase reuses public.visions from 0003, which Sean may not have
   run yet. text is the optional goal and seed is the banner index
   1–6 (BANNERS order). 0003 requires text length between 1 and 300,
   so a banner with no goal is kept in this browser and is not uploaded.
   An older row whose seed is outside 1–6 was a Pollinations seed: the
   text becomes the goal and the seed folds into a banner on the next sync. */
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
  var TABLE = "visions";
  var GOAL_MAX = 120;
  var SWIPE_MIN = 40;
  var IMAGE_SIZES = "(max-width: 720px) 100vw, 1080px";
  var CHIPS = ["Quit my 9-5", "Travel", "Buy a home", "Take care of family", "Financial freedom"];
  var BANNERS = [
    { id: "home-office", label: "Home office", alt: "A home office desk with trading screens and a city skyline at sunrise" },
    { id: "beach-villa", label: "Beach villa", alt: "A laptop by an infinity pool, palm trees, and the ocean" },
    { id: "penthouse-night", label: "Penthouse at night", alt: "A penthouse office with trading screens above a city at night" },
    { id: "mountain-cabin", label: "Mountain cabin", alt: "A cabin desk looking out on snowy mountains at sunrise" },
    { id: "dream-home", label: "Dream home", alt: "A modern house and a car in the driveway at sunset" },
    { id: "first-class", label: "First class", alt: "A first class airplane seat with a laptop above the clouds" }
  ];

  function sanitizeGoal(value) {
    var text = String(value == null ? "" : value);
    text = text.replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&");
    text = text.replace(/<[^>]*>/g, " ");
    text = text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/g, " ");
    text = text.replace(/https?:\/\/\S+/gi, " ");
    text = text.replace(/\b(?:javascript|data|vbscript):[^\s]*/gi, " ");
    text = text.replace(/[<>]/g, " ");
    text = text.replace(/\s+/g, " ").trim();
    if (text.length > GOAL_MAX) text = text.slice(0, GOAL_MAX).trim();
    return text;
  }

  function appendChip(value, chip) {
    var base = sanitizeGoal(value);
    var extra = sanitizeGoal(chip);
    if (!extra) return base;
    if (base.toLowerCase().indexOf(extra.toLowerCase()) !== -1) return base;
    var joiner = "";
    if (base) joiner = /[.!?]$/.test(base) ? " " : ", ";
    var next = base + joiner + extra;
    if (next.length > GOAL_MAX) return base;
    return next;
  }

  function bannerIndex(id) {
    for (var i = 0; i < BANNERS.length; i++) {
      if (BANNERS[i].id === id) return i + 1;
    }
    return 0;
  }

  function bannerFromLegacySeed(seed) {
    var number = Math.floor(Number(seed));
    if (!Number.isFinite(number) || number < 1) number = 1;
    return BANNERS[(number - 1) % BANNERS.length].id;
  }

  function randomUnit(random) {
    if (typeof random === "function") {
      var rolled = Number(random());
      if (!Number.isFinite(rolled) || rolled < 0) return 0;
      if (rolled >= 1) return rolled % 1;
      return rolled;
    }
    var cryptoRef = typeof crypto !== "undefined" ? crypto : null;
    if (cryptoRef && typeof cryptoRef.getRandomValues === "function") {
      var buf = new Uint32Array(1);
      cryptoRef.getRandomValues(buf);
      return buf[0] / 4294967296;
    }
    return Math.random();
  }

  function randomIndex(random) {
    return Math.floor(randomUnit(random) * BANNERS.length);
  }

  function bannerSources(id) {
    var index = bannerIndex(id);
    if (!index) return null;
    var base = "assets/vision/" + BANNERS[index - 1].id;
    return {
      jpg: base + ".jpg",
      srcset: base + "-800.webp 800w, " + base + "-1600.webp 1600w",
      sizes: IMAGE_SIZES,
      alt: BANNERS[index - 1].alt
    };
  }

  function canonicalTimestamp(value) {
    if (value instanceof Date) {
      var fromDate = value.getTime();
      if (!Number.isFinite(fromDate)) return null;
      return value.toISOString();
    }
    var text = typeof value === "string" ? value.trim() : "";
    if (!text) return null;
    var ms = Date.parse(text);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString();
  }

  function normalizeVision(raw) {
    if (!raw || typeof raw !== "object") return null;
    var updatedAt = canonicalTimestamp(raw.updatedAt || raw.updated_at);
    if (bannerIndex(raw.banner)) {
      var goal = sanitizeGoal(raw.goal != null ? raw.goal : "");
      return { banner: raw.banner, goal: goal, updatedAt: updatedAt };
    }
    var legacy = raw.text != null ? raw.text : raw.goal;
    var trimmed = sanitizeGoal(legacy);
    if (!trimmed) return null;
    return { banner: bannerFromLegacySeed(raw.seed), goal: trimmed, updatedAt: updatedAt };
  }

  function mergeVision(local, remote) {
    var left = normalizeVision(local);
    var right = normalizeVision(remote);
    var rewrite = !!(right && remote && remote.legacySeed);
    if (!left && !right) return { vision: null, push: false, clearCloud: false };
    if (!left) return { vision: right, push: rewrite && !!right.goal, clearCloud: false };
    if (!right) return { vision: left, push: !!left.goal, clearCloud: false };
    var leftAt = left.updatedAt || "";
    var rightAt = right.updatedAt || "";
    var winner = left;
    var localWins = true;
    if (leftAt !== rightAt) {
      if (!leftAt || (rightAt && rightAt > leftAt)) {
        winner = right;
        localWins = false;
      }
    } else if (left.banner === right.banner && left.goal === right.goal) {
      localWins = false;
    }
    var vision = { banner: winner.banner, goal: winner.goal, updatedAt: winner.updatedAt };
    if (!vision.goal) return { vision: vision, push: false, clearCloud: localWins };
    return { vision: vision, push: localWins || rewrite, clearCloud: false };
  }

  function visionFromRemote(row) {
    if (!row || typeof row !== "object") return null;
    var goal = sanitizeGoal(row.text);
    if (!goal) return null;
    var seed = Math.floor(Number(row.seed));
    if (!Number.isFinite(seed)) seed = 1;
    var legacySeed = seed < 1 || seed > BANNERS.length;
    var banner = legacySeed ? bannerFromLegacySeed(seed) : BANNERS[seed - 1].id;
    return {
      banner: banner,
      goal: goal,
      updatedAt: canonicalTimestamp(row.updated_at),
      legacySeed: legacySeed
    };
  }

  function visionToRemote(userId, vision) {
    var clean = normalizeVision(vision);
    if (!clean || !clean.goal || !clean.updatedAt || !userId) return null;
    var index = bannerIndex(clean.banner);
    if (!index) return null;
    return {
      user_id: userId,
      text: clean.goal,
      seed: index,
      updated_at: clean.updatedAt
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

  function present(input) {
    var source = input || {};
    var index = bannerIndex(source.banner) || 1;
    var banner = BANNERS[index - 1];
    var goal = sanitizeGoal(source.goal);
    var savedGoal = sanitizeGoal(source.savedGoal);
    var saved = source.savedBanner === banner.id && savedGoal === goal && bannerIndex(source.savedBanner) > 0;
    var files = bannerSources(banner.id);
    return {
      banner: banner.id,
      label: banner.label,
      alt: banner.alt,
      goal: goal,
      goalLabel: "My goal:",
      placeholder: "…",
      setLabel: saved ? "Saved" : "Set as my vision",
      saved: saved,
      jpg: files.jpg,
      srcset: files.srcset,
      sizes: files.sizes,
      showArrows: true,
      showDots: true,
      dotCount: BANNERS.length,
      activeDot: index,
      chips: CHIPS.slice()
    };
  }

  function readStored(storage) {
    if (!storage || typeof storage.getItem !== "function") return null;
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return normalizeVision(JSON.parse(raw));
    } catch (err) {
      return null;
    }
  }

  function writeStored(storage, vision) {
    if (!storage || typeof storage.setItem !== "function") return false;
    var clean = normalizeVision(vision);
    if (!clean) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify({
      banner: clean.banner,
      goal: clean.goal,
      updatedAt: clean.updatedAt
    }));
    return true;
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

    var state = { index: randomIndex(), goal: "", saved: null };
    var stored = readStored(storage);
    if (stored) {
      state.saved = stored;
      state.goal = stored.goal;
      state.index = bannerIndex(stored.banner) - 1;
      try {
        var raw = storage.getItem(STORAGE_KEY);
        var parsed = raw ? JSON.parse(raw) : null;
        if (parsed && !parsed.banner) writeStored(storage, stored);
      } catch (err) { /* keep the in-memory copy */ }
    }

    var epoch = 0;
    var userId = null;
    var client = null;
    var dirty = false;
    var swipe = null;

    function clear(node) {
      while (node.firstChild) node.removeChild(node.firstChild);
    }

    function el(tag, className, text) {
      var node = page.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    function current() { return BANNERS[state.index]; }

    function matchesSaved() {
      if (!state.saved) return false;
      return state.saved.banner === current().id && state.saved.goal === sanitizeGoal(state.goal);
    }

    function arrow(className, label, delta) {
      var button = el("button", "vision-arrow " + className);
      button.type = "button";
      button.setAttribute("aria-label", label);
      button.innerHTML = delta < 0
        ? '<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="M15.4 5.4 9 11.8l6.4 6.4-1.4 1.4L6.2 11.8 14 4z"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="m8.6 5.4 6.4 6.4-6.4 6.4 1.4 1.4 7.8-7.8L10 4z"/></svg>';
      button.addEventListener("click", function () { move(delta); });
      return button;
    }

    function render() {
      var banner = current();
      var files = bannerSources(banner.id);
      clear(host);
      host.className = "vision-card";
      host.setAttribute("role", "region");
      host.setAttribute("aria-label", "My Vision");

      var frame = el("div", "vision-frame");
      frame.tabIndex = 0;
      frame.setAttribute("aria-roledescription", "carousel");
      var picture = page.createElement("picture");
      var source = page.createElement("source");
      source.type = "image/webp";
      source.srcset = files.srcset;
      source.sizes = files.sizes;
      var img = el("img", "vision-photo");
      img.src = files.jpg;
      img.alt = banner.alt;
      img.width = 1600;
      img.height = 900;
      img.decoding = "async";
      img.draggable = false;
      picture.appendChild(source);
      picture.appendChild(img);
      frame.appendChild(picture);
      frame.appendChild(el("p", "vision-kicker", "My Vision"));
      frame.appendChild(arrow("vision-prev", "Previous banner", -1));
      frame.appendChild(arrow("vision-next", "Next banner", 1));

      var goal = el("label", "vision-goal");
      goal.appendChild(el("span", "vision-goal-label", "My goal:"));
      var field = el("input", "vision-goal-input");
      field.id = "vision-goal";
      field.type = "text";
      field.maxLength = GOAL_MAX;
      field.placeholder = "…";
      field.autocomplete = "off";
      field.value = state.goal || "";
      field.setAttribute("aria-label", "My goal");
      goal.appendChild(field);
      frame.appendChild(goal);
      host.appendChild(frame);

      var dots = el("div", "vision-dots");
      dots.setAttribute("role", "tablist");
      dots.setAttribute("aria-label", "Banners");
      BANNERS.forEach(function (item, index) {
        var dot = el("button", "vision-dot");
        dot.type = "button";
        dot.setAttribute("role", "tab");
        dot.setAttribute("aria-label", item.label);
        dot.appendChild(el("span"));
        dot.addEventListener("click", function () {
          state.index = index;
          paintSlide();
        });
        dots.appendChild(dot);
      });
      host.appendChild(dots);

      var chips = el("div", "vision-chips");
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-label", "Optional goal ideas");
      CHIPS.forEach(function (chip) {
        var button = el("button", "vision-chip", chip);
        button.type = "button";
        button.addEventListener("click", function () {
          dirty = true;
          state.goal = appendChip(field.value, chip);
          field.value = state.goal;
          field.focus();
          paintSlide();
        });
        chips.appendChild(button);
      });
      host.appendChild(chips);

      var actions = el("div", "vision-actions");
      var setButton = el("button", "vision-set", "Set as my vision");
      setButton.type = "button";
      setButton.addEventListener("click", save);
      actions.appendChild(setButton);
      host.appendChild(actions);

      var count = el("p", "vision-count");
      count.id = "vision-count";
      host.appendChild(count);

      var status = el("p", "vision-sr vision-status");
      status.setAttribute("role", "status");
      host.appendChild(status);

      field.addEventListener("input", function () {
        dirty = true;
        state.goal = field.value;
        count.textContent = field.value.length + " / " + GOAL_MAX;
        paintSlide();
      });
      frame.addEventListener("keydown", function (event) {
        if (event.target !== frame) return;
        if (event.key === "ArrowRight") { move(1); event.preventDefault(); }
        else if (event.key === "ArrowLeft") { move(-1); event.preventDefault(); }
      });
      frame.addEventListener("pointerdown", function (event) {
        if (event.target.closest && event.target.closest("input, button, a, label")) return;
        swipe = { x: event.clientX, y: event.clientY, id: event.pointerId };
        if (frame.setPointerCapture) {
          try { frame.setPointerCapture(event.pointerId); } catch (err) { /* the swipe still tracks the pointer */ }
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
        if (delta) move(delta);
      });
      frame.addEventListener("pointercancel", function () { swipe = null; });
      paintSlide();
    }

    function paintSlide() {
      var banner = current();
      var files = bannerSources(banner.id);
      var source = host.querySelector("source");
      var img = host.querySelector(".vision-photo");
      if (img && img.getAttribute("data-banner") !== banner.id) {
        if (source) {
          source.srcset = files.srcset;
          source.sizes = files.sizes;
        }
        img.src = files.jpg;
        img.alt = banner.alt;
        img.setAttribute("data-banner", banner.id);
      }
      var dots = host.querySelectorAll(".vision-dot");
      for (var i = 0; i < dots.length; i++) {
        if (i === state.index) dots[i].setAttribute("aria-current", "true");
        else dots[i].removeAttribute("aria-current");
      }
      var setButton = host.querySelector(".vision-set");
      if (setButton) {
        var saved = matchesSaved();
        setButton.textContent = saved ? "Saved" : "Set as my vision";
        setButton.disabled = saved;
      }
      var count = host.querySelector(".vision-count");
      var field = host.querySelector(".vision-goal-input");
      if (count && field) count.textContent = field.value.length + " / " + GOAL_MAX;
      var status = host.querySelector(".vision-status");
      if (status) status.textContent = banner.label + ", " + (state.index + 1) + " of " + BANNERS.length;
    }

    function move(delta) {
      var count = BANNERS.length;
      state.index = (state.index + delta + count) % count;
      paintSlide();
    }

    function save() {
      var goal = sanitizeGoal(state.goal);
      var record = {
        banner: current().id,
        goal: goal,
        updatedAt: new Date().toISOString()
      };
      epoch += 1;
      dirty = false;
      state.goal = goal;
      state.saved = record;
      var field = host.querySelector(".vision-goal-input");
      if (field) field.value = goal;
      try { writeStored(storage, record); } catch (err) { /* the card still shows the pick */ }
      if (goal) push(record);
      else clearCloud();
      paintSlide();
    }

    function push(record) {
      if (!client || !userId) return;
      var row = visionToRemote(userId, record);
      if (!row) return;
      Promise.resolve(client.from(TABLE).upsert(row, { onConflict: "user_id" })).then(function () {}, function () {});
    }

    function clearCloud() {
      if (!client || !userId) return;
      Promise.resolve(client.from(TABLE).delete().eq("user_id", userId)).then(function () {}, function () {});
    }

    function applyRemote(merged) {
      if (!merged || !merged.vision || dirty) return;
      var incoming = {
        banner: merged.vision.banner,
        goal: merged.vision.goal,
        updatedAt: merged.vision.updatedAt
      };
      try { writeStored(storage, incoming); } catch (err) { /* ignore */ }
      var changed = !state.saved || state.saved.banner !== incoming.banner || state.saved.goal !== incoming.goal;
      state.saved = incoming;
      if (!dirty) state.goal = incoming.goal;
      if (changed) {
        state.index = bannerIndex(incoming.banner) - 1;
        if (state.index < 0) state.index = 0;
        render();
      }
      if (merged.clearCloud) clearCloud();
      else if (merged.push) push(incoming);
    }

    function pullAndMerge() {
      if (!client || !userId) return;
      var ticket = epoch;
      var uid = userId;
      Promise.resolve(client.from(TABLE).select("text,seed,updated_at").maybeSingle()).then(function (result) {
        if (ticket !== epoch || uid !== userId || !result || result.error) return;
        applyRemote(mergeVision(readStored(storage) || state.saved, visionFromRemote(result.data)));
      }, function () { /* the vision stays in this browser */ });
    }

    function onSession(session) {
      var next = session && session.user && session.user.id ? session.user.id : null;
      if (next === userId && (next || !client)) return;
      userId = next;
      if (next) pullAndMerge();
    }

    function loadLibrary(syncApi) {
      if (scope.supabase && typeof scope.supabase.createClient === "function") return Promise.resolve(scope.supabase);
      return new Promise(function (resolve, reject) {
        var existing = page.querySelector("script[data-supabase-js]");
        if (existing) {
          existing.addEventListener("load", function () { resolve(scope.supabase); });
          existing.addEventListener("error", function () { reject(new Error("Failed to fetch Supabase library")); });
          return;
        }
        var script = page.createElement("script");
        script.src = syncApi.SUPABASE_UMD_URL;
        script.integrity = syncApi.SUPABASE_UMD_SRI;
        script.crossOrigin = "anonymous";
        script.setAttribute("data-supabase-js", "1");
        script.onload = function () {
          if (scope.supabase && typeof scope.supabase.createClient === "function") resolve(scope.supabase);
          else reject(new Error("Failed to fetch Supabase library"));
        };
        script.onerror = function () { reject(new Error("Failed to fetch Supabase library")); };
        page.head.appendChild(script);
      });
    }

    function startSync() {
      var syncApi = scope.TscJournalSync;
      if (!syncApi || typeof syncApi.resolveConfig !== "function") return;
      var config = syncApi.resolveConfig(scope.TSC_SUPABASE || {});
      if (!config.enabled) return;
      loadLibrary(syncApi).then(function (lib) {
        client = lib.createClient(config.url, config.anonKey, syncApi.clientOptions());
        return client.auth.getSession().then(function (result) {
          onSession(result && result.data && result.data.session);
          client.auth.onAuthStateChange(function (event, session) {
            if (event === "TOKEN_REFRESHED") {
              if (session && session.user) userId = session.user.id;
              return;
            }
            onSession(session);
          });
        });
      }).catch(function () { /* local vision still works */ });
    }

    render();
    startSync();
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    TABLE: TABLE,
    GOAL_MAX: GOAL_MAX,
    CHIPS: CHIPS,
    BANNERS: BANNERS,
    IMAGE_SIZES: IMAGE_SIZES,
    sanitizeGoal: sanitizeGoal,
    appendChip: appendChip,
    bannerIndex: bannerIndex,
    bannerFromLegacySeed: bannerFromLegacySeed,
    randomIndex: randomIndex,
    bannerSources: bannerSources,
    canonicalTimestamp: canonicalTimestamp,
    normalizeVision: normalizeVision,
    mergeVision: mergeVision,
    visionFromRemote: visionFromRemote,
    visionToRemote: visionToRemote,
    swipeMove: swipeMove,
    present: present,
    readStored: readStored,
    writeStored: writeStored,
    boot: boot
  };
});
