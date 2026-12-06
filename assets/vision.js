/* My Vision on the hub.
   The words stay in localStorage under tsc-vision-v1.
   They are sent only to Pollinations, to draw the banner, and to the
   visions table when a Discord session from the journal sync is already
   signed in. This file does not call any other host. */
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
  var MAX_CHARS = 300;
  var SCENE_MAX = 140;
  var IMAGE_TIMEOUT_MS = 25000;
  var STYLE_SUFFIX = "cinematic wide banner, aspirational, warm golden light, no text";
  var IMAGE_API = "https://image.pollinations.ai/prompt/";
  var PROMPT = "What does your life look like when trading works?";
  var PRIVACY_NOTE = "This text is sent to a free AI image service to make the banner, and synced to your account when you are signed in.";
  var CAPTION = "AI-generated image";
  var FALLBACK_NOTE = "Couldn't load a picture.";
  var CHIPS = ["Quit my 9-5", "Travel", "Buy a home", "Take care of family", "Financial freedom"];

  function sanitizeVision(value) {
    var text = String(value == null ? "" : value);
    text = text.replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&");
    text = text.replace(/<[^>]*>/g, " ");
    text = text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\ufeff]/g, " ");
    text = text.replace(/https?:\/\/\S+/gi, " ");
    text = text.replace(/\b(?:javascript|data|vbscript):[^\s]*/gi, " ");
    text = text.replace(/[<>]/g, " ");
    text = text.replace(/\s+/g, " ").trim();
    if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS).trim();
    return text;
  }

  function sceneFromVision(value) {
    var clean = sanitizeVision(value);
    if (!clean) return "";
    var cut = clean;
    if (cut.length > SCENE_MAX) {
      cut = cut.slice(0, SCENE_MAX);
      var space = cut.lastIndexOf(" ");
      if (space >= 40) cut = cut.slice(0, space);
    }
    cut = cut.replace(/[,\s;:.!?-]+$/g, "");
    return cut;
  }

  function buildImagePrompt(value) {
    var scene = sceneFromVision(value);
    if (!scene) return "";
    return scene + ", " + STYLE_SUFFIX;
  }

  function normalizeSeed(value) {
    var number = typeof value === "number" ? value : Number(String(value == null ? "" : value).trim());
    if (!Number.isFinite(number)) return 1;
    var seed = Math.floor(Math.abs(number));
    if (seed > 2147483647) seed = seed % 2147483647;
    if (seed < 1) seed = 1;
    return seed;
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

  function randomSeed(random) {
    return normalizeSeed(Math.floor(randomUnit(random) * 2147483646) + 1);
  }

  function nextSeed(current, random) {
    var seed = randomSeed(random);
    var previous = normalizeSeed(current);
    if (seed === previous) seed = previous >= 2147483646 ? 1 : previous + 1;
    return seed;
  }

  function imageRequestUrl(prompt, seed) {
    var clean = String(prompt || "").trim();
    if (!clean) return "";
    return IMAGE_API + encodeURIComponent(clean) + "?width=1600&height=500&nologo=true&seed=" + normalizeSeed(seed);
  }

  function imageAlt(value) {
    var scene = sceneFromVision(value);
    if (!scene) return "Aspirational vision banner";
    return "Aspirational vision banner: " + scene;
  }

  function appendChip(value, chip) {
    var base = sanitizeVision(value);
    var extra = sanitizeVision(chip);
    if (!extra) return base;
    if (base.toLowerCase().indexOf(extra.toLowerCase()) !== -1) return base;
    var joiner = "";
    if (base) joiner = /[.!?]$/.test(base) ? " " : ", ";
    var next = base + joiner + extra;
    if (next.length > MAX_CHARS) return base;
    return next;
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
    var text = sanitizeVision(raw.text);
    if (!text) return null;
    var seed = raw.seed == null || raw.seed === "" ? 1 : normalizeSeed(raw.seed);
    return {
      text: text,
      seed: seed,
      updatedAt: canonicalTimestamp(raw.updatedAt || raw.updated_at)
    };
  }

  function mergeVision(local, remote) {
    var left = normalizeVision(local);
    var right = normalizeVision(remote);
    if (!left && !right) return { vision: null, push: false };
    if (!left) return { vision: right, push: false };
    if (!right) return { vision: left, push: true };
    var leftAt = left.updatedAt || "";
    var rightAt = right.updatedAt || "";
    if (leftAt !== rightAt) {
      if (!leftAt) return { vision: right, push: false };
      if (!rightAt || leftAt > rightAt) return { vision: left, push: true };
      return { vision: right, push: false };
    }
    if (left.text !== right.text || left.seed !== right.seed) return { vision: left, push: true };
    return { vision: left, push: false };
  }

  function visionFromRemote(row) {
    if (!row || typeof row !== "object") return null;
    return normalizeVision({ text: row.text, seed: row.seed, updatedAt: row.updated_at });
  }

  function visionToRemote(userId, vision) {
    var clean = normalizeVision(vision);
    if (!clean || !clean.updatedAt || !userId) return null;
    return {
      user_id: userId,
      text: clean.text,
      seed: clean.seed,
      updated_at: clean.updatedAt
    };
  }

  function bannerDecision(input) {
    var status = input && input.status;
    var elapsed = Number(input && input.elapsedMs);
    if (!Number.isFinite(elapsed) || elapsed < 0) elapsed = 0;
    if (status === "loaded") return "image";
    if (status === "error") return "fallback";
    if (elapsed >= IMAGE_TIMEOUT_MS) return "fallback";
    return "loading";
  }

  function present(input) {
    var source = input || {};
    var text = sanitizeVision(source.text);
    var saved = source.mode === "saved" && !!text;
    var banner = source.banner;
    if (banner !== "loading" && banner !== "image" && banner !== "fallback") banner = saved ? "loading" : "none";
    if (!saved) banner = "none";
    return {
      mode: saved ? "saved" : "edit",
      text: text,
      showEditor: !saved,
      showSave: !saved,
      showEdit: true,
      showBanner: saved,
      banner: banner,
      showShimmer: saved && banner === "loading",
      showCaption: saved && banner === "image",
      caption: saved && banner === "image" ? CAPTION : "",
      fallbackNote: saved && banner === "fallback" ? FALLBACK_NOTE : "",
      overlayText: saved && banner === "fallback" ? text : "",
      copyText: saved && banner !== "fallback" ? text : "",
      showRegenerate: saved,
      alt: saved && banner === "image" ? imageAlt(text) : "",
      prompt: PROMPT,
      privacy: PRIVACY_NOTE
    };
  }

  function editorCopy() {
    return {
      prompt: PROMPT,
      privacy: PRIVACY_NOTE,
      saveLabel: "Save",
      editLabel: "Edit",
      regenerateLabel: "Regenerate",
      caption: CAPTION,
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
      text: clean.text,
      seed: clean.seed,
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

    var state = {
      mode: "edit",
      draft: "",
      saved: readStored(storage),
      banner: "loading"
    };
    if (state.saved) {
      state.mode = "saved";
      state.draft = state.saved.text;
    }

    var loadToken = 0;
    var epoch = 0;
    var userId = null;
    var client = null;
    var dirty = false;

    function clear(node) {
      while (node.firstChild) node.removeChild(node.firstChild);
    }

    function el(tag, className, text) {
      var node = page.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    function pencilButton() {
      var button = el("button", "vision-edit");
      button.type = "button";
      button.setAttribute("aria-label", "Edit");
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
      var word = el("span", "vision-edit-word", "Edit");
      button.appendChild(word);
      button.addEventListener("click", function () {
        dirty = true;
        state.mode = "edit";
        state.draft = state.saved ? state.saved.text : state.draft;
        render();
        var field = host.querySelector("#vision-text");
        if (field) field.focus();
      });
      return button;
    }

    function persist(record) {
      state.saved = record;
      state.draft = record.text;
      try { writeStored(storage, record); } catch (err) { /* keep the on-screen copy */ }
      push(record);
    }

    function render() {
      var model = present({
        mode: state.mode,
        text: state.mode === "saved" && state.saved ? state.saved.text : state.draft,
        banner: state.banner
      });
      clear(host);
      host.className = "vision-card " + (model.mode === "saved" ? "is-saved" : "is-editing");
      host.setAttribute("role", "region");
      host.setAttribute("aria-label", "My Vision");
      if (model.mode === "edit") renderEditor();
      else renderSaved(model);
    }

    function renderEditor() {
      var top = el("div", "vision-top");
      top.appendChild(el("p", "vision-kicker", "My Vision"));
      top.appendChild(pencilButton());
      host.appendChild(top);

      var form = el("form", "vision-form");
      form.noValidate = true;
      var fieldId = "vision-text";
      var label = el("label", "vision-prompt", PROMPT);
      label.htmlFor = fieldId;
      var field = el("textarea", "vision-text");
      field.id = fieldId;
      field.maxLength = MAX_CHARS;
      field.rows = 3;
      field.required = true;
      field.value = state.draft || "";
      field.setAttribute("aria-describedby", "vision-privacy vision-count");
      var count = el("p", "vision-count", field.value.length + " / " + MAX_CHARS);
      count.id = "vision-count";
      var chips = el("div", "vision-chips");
      chips.setAttribute("role", "group");
      chips.setAttribute("aria-label", "Quick ideas");
      CHIPS.forEach(function (chip) {
        var button = el("button", "vision-chip", chip);
        button.type = "button";
        button.addEventListener("click", function () {
          dirty = true;
          state.draft = appendChip(field.value, chip);
          field.value = state.draft;
          count.textContent = field.value.length + " / " + MAX_CHARS;
          save.disabled = !sanitizeVision(field.value);
          field.focus();
        });
        chips.appendChild(button);
      });
      var privacy = el("p", "vision-privacy", PRIVACY_NOTE);
      privacy.id = "vision-privacy";
      var error = el("p", "vision-error");
      error.hidden = true;
      error.setAttribute("role", "alert");
      var actions = el("div", "vision-actions");
      var save = el("button", "vision-save", "Save");
      save.type = "submit";
      save.disabled = !sanitizeVision(field.value);
      actions.appendChild(save);
      form.appendChild(label);
      form.appendChild(field);
      form.appendChild(count);
      form.appendChild(chips);
      form.appendChild(privacy);
      form.appendChild(error);
      form.appendChild(actions);
      field.addEventListener("input", function () {
        dirty = true;
        state.draft = field.value;
        count.textContent = field.value.length + " / " + MAX_CHARS;
        save.disabled = !sanitizeVision(field.value);
        error.hidden = true;
      });
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var text = sanitizeVision(field.value);
        if (!text) {
          error.hidden = false;
          error.textContent = "Write a line or two first.";
          field.focus();
          return;
        }
        var previous = state.saved;
        var seed = previous && previous.text === text ? previous.seed : randomSeed();
        epoch += 1;
        dirty = false;
        state.mode = "saved";
        state.banner = "loading";
        persist({ text: text, seed: seed, updatedAt: new Date().toISOString() });
        render();
      });
      host.appendChild(form);
    }

    function renderSaved(model) {
      var frame = el("div", "vision-frame");
      frame.appendChild(el("p", "vision-kicker", "My Vision"));
      frame.appendChild(pencilButton());
      var media = el("div", "vision-media");
      frame.insertBefore(media, frame.firstChild);
      host.appendChild(frame);

      var body = el("div", "vision-body");
      var caption = el("p", "vision-caption");
      caption.hidden = true;
      var copy = el("p", "vision-copy");
      copy.textContent = model.copyText || "";
      copy.hidden = !model.copyText;
      var regen = el("button", "vision-regen", "Regenerate");
      regen.type = "button";
      regen.disabled = true;
      regen.addEventListener("click", function () {
        if (!state.saved) return;
        epoch += 1;
        state.banner = "loading";
        persist({
          text: state.saved.text,
          seed: nextSeed(state.saved.seed),
          updatedAt: new Date().toISOString()
        });
        render();
      });
      body.appendChild(caption);
      body.appendChild(copy);
      body.appendChild(regen);
      host.appendChild(body);

      var status = el("p", "vision-sr");
      status.setAttribute("role", "status");
      status.textContent = "Making your banner";
      host.appendChild(status);
      beginLoad(media, caption, copy, regen, status);
    }

    function showFallback(media, caption, copy, status, text) {
      clear(media);
      var panel = el("div", "vision-fallback");
      panel.setAttribute("role", "img");
      panel.setAttribute("aria-label", imageAlt(text));
      panel.appendChild(el("p", "vision-fallback-text", text));
      media.appendChild(panel);
      caption.hidden = false;
      caption.textContent = FALLBACK_NOTE;
      copy.textContent = "";
      copy.hidden = true;
      status.textContent = "Showing your vision without a picture";
    }

    function beginLoad(media, caption, copy, regen, status) {
      var token = ++loadToken;
      var record = state.saved;
      if (!record) return;
      var prompt = buildImagePrompt(record.text);
      var url = imageRequestUrl(prompt, record.seed);
      clear(media);
      var shimmer = el("div", "vision-shimmer");
      shimmer.appendChild(el("span", "vision-sr", "Making your banner"));
      media.appendChild(shimmer);
      host.setAttribute("aria-busy", "true");
      if (!url) {
        showFallback(media, caption, copy, status, record.text);
        regen.disabled = false;
        host.setAttribute("aria-busy", "false");
        state.banner = "fallback";
        return;
      }
      var started = Date.now();
      var done = false;
      function finish(statusName, elapsed) {
        if (done || token !== loadToken) return;
        var decision = bannerDecision({ status: statusName, elapsedMs: elapsed });
        if (decision === "loading") return;
        done = true;
        clearTimeout(timer);
        state.banner = decision;
        host.setAttribute("aria-busy", "false");
        regen.disabled = false;
        if (decision === "image") {
          clear(media);
          photo.alt = imageAlt(record.text);
          media.appendChild(photo);
          caption.hidden = false;
          caption.textContent = CAPTION;
          copy.hidden = false;
          copy.textContent = record.text;
          status.textContent = "Banner ready";
          return;
        }
        showFallback(media, caption, copy, status, record.text);
      }
      var photo = new scope.Image();
      photo.className = "vision-photo";
      photo.alt = imageAlt(record.text);
      photo.referrerPolicy = "no-referrer";
      photo.decoding = "async";
      var timer = setTimeout(function () { finish("loading", IMAGE_TIMEOUT_MS); }, IMAGE_TIMEOUT_MS);
      photo.onload = function () { finish("loaded", Date.now() - started); };
      photo.onerror = function () { finish("error", Date.now() - started); };
      photo.src = url;
      if (photo.complete && photo.naturalWidth > 0) finish("loaded", Date.now() - started);
    }

    function push(record) {
      if (!client || !userId) return;
      var row = visionToRemote(userId, record);
      if (!row) return;
      Promise.resolve(client.from(TABLE).upsert(row, { onConflict: "user_id" })).then(function () {}, function () {});
    }

    function applyRemote(merged) {
      if (!merged || !merged.vision || dirty) return;
      if (merged.push) {
        push(merged.vision);
        return;
      }
      var incoming = merged.vision;
      var current = state.saved;
      var changed = !current || current.text !== incoming.text || current.seed !== incoming.seed;
      try { writeStored(storage, incoming); } catch (err) { /* ignore */ }
      state.saved = incoming;
      if (!changed) return;
      state.draft = incoming.text;
      state.mode = "saved";
      state.banner = "loading";
      render();
    }

    function pullAndMerge() {
      if (!client || !userId) return;
      var ticket = epoch;
      var uid = userId;
      Promise.resolve(client.from(TABLE).select("text,seed,updated_at").maybeSingle()).then(function (result) {
        if (ticket !== epoch || uid !== userId || !result || result.error) return;
        var merged = mergeVision(readStored(storage) || state.saved, visionFromRemote(result.data));
        applyRemote(merged);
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
    MAX_CHARS: MAX_CHARS,
    SCENE_MAX: SCENE_MAX,
    IMAGE_TIMEOUT_MS: IMAGE_TIMEOUT_MS,
    STYLE_SUFFIX: STYLE_SUFFIX,
    IMAGE_API: IMAGE_API,
    PROMPT: PROMPT,
    PRIVACY_NOTE: PRIVACY_NOTE,
    CAPTION: CAPTION,
    FALLBACK_NOTE: FALLBACK_NOTE,
    CHIPS: CHIPS,
    sanitizeVision: sanitizeVision,
    sceneFromVision: sceneFromVision,
    buildImagePrompt: buildImagePrompt,
    normalizeSeed: normalizeSeed,
    randomSeed: randomSeed,
    nextSeed: nextSeed,
    imageRequestUrl: imageRequestUrl,
    imageAlt: imageAlt,
    appendChip: appendChip,
    canonicalTimestamp: canonicalTimestamp,
    normalizeVision: normalizeVision,
    mergeVision: mergeVision,
    visionFromRemote: visionFromRemote,
    visionToRemote: visionToRemote,
    bannerDecision: bannerDecision,
    present: present,
    editorCopy: editorCopy,
    readStored: readStored,
    writeStored: writeStored,
    boot: boot
  };
});
