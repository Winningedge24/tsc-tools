/* Bandit's Dojo — Creator-led analysis video library under Learn.
   Backed by Supabase public.dojo_videos with strict owner-only write RLS. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }
  root.TscBanditsDojo = api;
  if (root.document) {
    if (root.document.readyState === "loading") {
      root.document.addEventListener("DOMContentLoaded", function () { api.mount(root); });
    } else {
      api.mount(root);
    }
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var CATEGORIES = [
    "Chart Breakdown",
    "Session Recap",
    "Trade Review",
    "Price Action",
    "Risk & Mindset"
  ];

  var YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  var DIRECT_VIDEO_RE = /\.(mp4|webm)(\?|#|$)/i;

  function safeHttpsUrl(raw) {
    if (typeof raw !== "string") return null;
    var trimmed = raw.trim();
    if (!trimmed || trimmed.length > 2048) return null;
    try {
      var u = new URL(trimmed);
      if (u.protocol !== "https:") return null;
      return u;
    } catch (err) {
      return null;
    }
  }

  function extractYouTubeId(raw) {
    var u = safeHttpsUrl(raw);
    if (!u) return null;
    var host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
    var id = null;
    if (host === "youtu.be") {
      id = (u.pathname.split("/").filter(Boolean)[0] || "").trim();
    } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      var parts = u.pathname.split("/").filter(Boolean);
      if (u.pathname === "/watch" || parts[0] === "watch") {
        id = (u.searchParams.get("v") || "").trim();
      } else if (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live" || parts[0] === "v") {
        id = (parts[1] || "").trim();
      }
    }
    return id && YT_ID_RE.test(id) ? id : null;
  }

  function parseVideoUrl(raw) {
    var u = safeHttpsUrl(raw);
    if (!u) return { ok: false, error: "Enter a valid HTTPS YouTube or direct .mp4/.webm URL." };
    var ytId = extractYouTubeId(u.href);
    if (ytId) {
      return {
        ok: true,
        kind: "youtube",
        youtubeId: ytId,
        normalizedUrl: "https://www.youtube.com/watch?v=" + ytId,
        embedUrl: "https://www.youtube-nocookie.com/embed/" + ytId + "?autoplay=1&rel=0&modestbranding=1"
      };
    }
    if (DIRECT_VIDEO_RE.test(u.pathname)) {
      return {
        ok: true,
        kind: "direct",
        youtubeId: null,
        normalizedUrl: u.href,
        embedUrl: u.href
      };
    }
    return {
      ok: false,
      error: "URL must be a YouTube video link (watch, youtu.be, shorts, embed) or a direct HTTPS .mp4/.webm file."
    };
  }

  function getThumbnailUrls(video) {
    if (!video || typeof video !== "object") return { primary: "", fallback: "" };
    var custom = safeHttpsUrl(video.thumbnail_url || video.thumbnailUrl || "");
    var ytId = video.youtube_id || video.youtubeId || extractYouTubeId(video.video_url || video.videoUrl || "");
    var hq = ytId ? "https://i.ytimg.com/vi/" + ytId + "/hqdefault.jpg" : "";
    var maxres = ytId ? "https://i.ytimg.com/vi/" + ytId + "/maxresdefault.jpg" : "";
    if (custom) {
      return { primary: custom.href, fallback: hq };
    }
    if (ytId) {
      return { primary: maxres, fallback: hq };
    }
    return { primary: "", fallback: "" };
  }

  function validateVideoPayload(input) {
    if (!input || typeof input !== "object") {
      return { ok: false, error: "Invalid video payload." };
    }
    var title = String(input.title || "").trim();
    if (!title) return { ok: false, error: "Title is required." };
    if (title.length > 140) return { ok: false, error: "Title must be 140 characters or fewer." };

    var parsed = parseVideoUrl(input.video_url || input.videoUrl || "");
    if (!parsed.ok) return { ok: false, error: parsed.error };

    var category = String(input.category || CATEGORIES[0]).trim();
    if (CATEGORIES.indexOf(category) === -1) {
      return { ok: false, error: "Choose a valid category." };
    }

    var durationRaw = String(input.duration || "").trim();
    if (durationRaw.length > 24) {
      return { ok: false, error: "Duration must be 24 characters or fewer." };
    }

    var thumbRaw = String(input.thumbnail_url || input.thumbnailUrl || "").trim();
    var thumbUrl = null;
    if (thumbRaw) {
      var parsedThumb = safeHttpsUrl(thumbRaw);
      if (!parsedThumb) return { ok: false, error: "Custom thumbnail must be a valid HTTPS URL." };
      thumbUrl = parsedThumb.href;
    }

    var notes = String(input.notes || "").trim();
    if (notes.length > 4000) {
      return { ok: false, error: "Analysis notes must be 4,000 characters or fewer." };
    }

    return {
      ok: true,
      payload: {
        title: title,
        video_url: parsed.normalizedUrl,
        youtube_id: parsed.youtubeId,
        thumbnail_url: thumbUrl,
        category: category,
        duration: durationRaw || null,
        notes: notes,
        published: input.published === false ? false : true
      }
    };
  }

  function filterVideos(videos, category, query) {
    var list = Array.isArray(videos) ? videos : [];
    var cat = category && category !== "All" ? category : null;
    var q = String(query || "").trim().toLowerCase();
    return list.filter(function (v) {
      if (!v) return false;
      if (cat && v.category !== cat) return false;
      if (!q) return true;
      var hay = ((v.title || "") + " " + (v.notes || "") + " " + (v.category || "")).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function formatDate(iso) {
    if (!iso) return "";
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return "";
      return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    } catch (err) {
      return "";
    }
  }


  // Adds origin=<https origin> to a YouTube embed URL when the page itself is on
  // https:. Never passes a file://, custom-scheme, or opaque ("null") origin.
  function withEmbedOrigin(embedUrl, loc) {
    try {
      if (!loc || loc.protocol !== "https:") return embedUrl;
      var origin = String(loc.origin || "");
      if (!/^https:\/\/[^/]+$/.test(origin)) return embedUrl;
      var u = new URL(embedUrl);
      if (!/(^|\.)youtube(-nocookie)?\.com$/.test(u.hostname) || u.pathname.indexOf("/embed/") !== 0) return embedUrl;
      if (!u.searchParams.has("origin")) u.searchParams.set("origin", origin);
      return u.href;
    } catch (err) {
      return embedUrl;
    }
  }

  // ---- YouTube metadata auto-fill (zero-typing Post Video) ----
  var AUTO_FIELDS = ["title", "duration", "notes"];

  // Merge fetched YouTube metadata into the current form values.
  // Only fills fields the user has not edited by hand, unless the URL now points
  // at a different video ID (then every auto field is refreshed).
  function mergeAutoMeta(current, meta, manual, switchedVideo) {
    current = current || {};
    meta = meta || {};
    manual = manual || {};
    var out = {};
    AUTO_FIELDS.forEach(function (key) {
      var cur = current[key] == null ? "" : String(current[key]);
      var next = meta[key] == null ? "" : String(meta[key]);
      if (switchedVideo) {
        out[key] = next;
      } else if (!manual[key]) {
        out[key] = next || cur;
      } else {
        out[key] = cur;
      }
    });
    return out;
  }

  function trimAutoNotes(text, max) {
    max = max || 1200;
    var s = String(text || "").replace(/\r\n?/g, "\n").trim();
    if (s.length <= max) return s;
    var cut = s.slice(0, max - 1);
    var br = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("\n"));
    if (br > max * 0.6) cut = cut.slice(0, br);
    return cut.replace(/[\s.,;:!-]+$/, "") + "\u2026";
  }

  // Web fallback (no desktop bridge): YouTube oEmbed gives title + thumbnail
  // (duration/description are only available through the desktop fetcher).
  function fetchOEmbedMeta(win, url) {
    var id = extractYouTubeId(url);
    if (!id) return Promise.resolve({ ok: false, error: "Enter a valid HTTPS YouTube video link." });
    if (typeof win.fetch !== "function") return Promise.resolve({ ok: false, youtubeId: id, error: "Fetch unavailable." });
    var endpoint = "https://www.youtube.com/oembed?format=json&url=" +
      encodeURIComponent("https://www.youtube.com/watch?v=" + id);
    return win.fetch(endpoint, { credentials: "omit" }).then(function (res) {
      if (!res || !res.ok) throw new Error("oEmbed failed");
      return res.json();
    }).then(function (data) {
      var title = data && typeof data.title === "string" ? data.title.trim() : "";
      if (title.length > 140) title = title.slice(0, 139).trim() + "\u2026";
      return {
        ok: !!title,
        youtubeId: id,
        title: title,
        notes: "",
        duration: "",
        thumbnailUrl: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg",
        source: "oembed"
      };
    }).catch(function () {
      return { ok: false, youtubeId: id, error: "Could not load video details from YouTube." };
    });
  }

  function fetchVideoMeta(win, url) {
    var bridge = win && win.tscTradePortal && win.tscTradePortal.dojo;
    if (bridge && typeof bridge.fetchMeta === "function") {
      return Promise.resolve().then(function () { return bridge.fetchMeta(url); }).then(function (res) {
        if (res && res.ok) {
          return {
            ok: true,
            youtubeId: res.youtubeId || extractYouTubeId(url),
            title: String(res.title || ""),
            notes: trimAutoNotes(res.notes || ""),
            duration: String(res.duration || ""),
            thumbnailUrl: String(res.thumbnailUrl || ""),
            source: res.source || "desktop"
          };
        }
        // Desktop could not load details: still try oEmbed for the title.
        return fetchOEmbedMeta(win, url).then(function (web) { return web && web.ok ? web : (res || web); });
      }).catch(function () {
        return fetchOEmbedMeta(win, url);
      });
    }
    return fetchOEmbedMeta(win, url);
  }

  // Tracks the editor's auto-fill lifecycle so submit can wait for an in-flight fetch.
  // deps: { fetchMeta(url) -> Promise<meta>, setTimer, clearTimer, debounceMs,
  //         getFields() -> {title,duration,notes}, applyFields(values, meta),
  //         setStatus(kind, text), isActive() -> bool }
  function createAutoFill(deps) {
    var setTimer = deps.setTimer || function (fn, ms) { return setTimeout(fn, ms); };
    var clearTimer = deps.clearTimer || function (id) { clearTimeout(id); };
    var debounceMs = deps.debounceMs == null ? 250 : deps.debounceMs;
    var st = {
      timer: null,
      seq: 0,
      pendingId: null,   // video ID scheduled but not yet fetched
      inFlight: null,    // Promise of the current fetch
      inFlightId: null,
      appliedId: null,   // video ID whose metadata was last applied
      manual: { title: false, duration: false, notes: false }
    };

    function setStatus(kind, text) {
      if (typeof deps.setStatus === "function") deps.setStatus(kind, text);
    }

    function reset(existingVideoId) {
      if (st.timer) clearTimer(st.timer);
      st.timer = null;
      st.seq++;
      st.pendingId = null;
      st.inFlight = null;
      st.inFlightId = null;
      st.appliedId = existingVideoId || null;
      st.manual = { title: false, duration: false, notes: false };
      setStatus("idle", "");
    }

    function markManual(field) {
      if (st.manual.hasOwnProperty(field)) st.manual[field] = true;
    }

    function runFetch(url, id) {
      var mySeq = ++st.seq;
      st.pendingId = null;
      st.inFlightId = id;
      setStatus("loading", "Fetching video details\u2026");
      var p = Promise.resolve().then(function () { return deps.fetchMeta(url); }).catch(function () {
        return { ok: false, error: "Could not load video details from YouTube." };
      }).then(function (meta) {
        if (mySeq !== st.seq) return meta; // superseded by a newer URL
        if (deps.isActive && !deps.isActive()) return meta;
        st.inFlight = null;
        st.inFlightId = null;
        if (!meta || !meta.ok || !meta.title) {
          setStatus("error", "Couldn't load details \u2014 add a title to post");
          return meta;
        }
        var switched = !!st.appliedId && st.appliedId !== id;
        var merged = mergeAutoMeta(deps.getFields(), meta, st.manual, switched);
        if (switched) st.manual = { title: false, duration: false, notes: false };
        st.appliedId = id;
        deps.applyFields(merged, meta);
        var partial = !meta.duration && !meta.notes && meta.source === "oembed";
        setStatus("loaded", partial ? "\u2713 Loaded title from YouTube" : "\u2713 Loaded from YouTube");
        return meta;
      });
      st.inFlight = p;
      return p;
    }

    // Call on URL input/paste. immediate=true skips the debounce (paste).
    function onUrlChange(rawUrl, immediate) {
      var id = extractYouTubeId(rawUrl || "");
      if (st.timer) { clearTimer(st.timer); st.timer = null; }
      if (!id) {
        st.seq++;
        st.pendingId = null;
        st.inFlight = null;
        st.inFlightId = null;
        setStatus("idle", "");
        return;
      }
      if (id === st.appliedId && !st.inFlight) {
        st.pendingId = null;
        return;
      }
      if (st.inFlight && st.inFlightId === id) {
        st.pendingId = null;
        return;
      }
      var url = String(rawUrl).trim();
      if (immediate) {
        runFetch(url, id);
        return;
      }
      st.pendingId = id;
      st.timer = setTimer(function () {
        st.timer = null;
        runFetch(url, id);
      }, debounceMs);
    }

    // Resolves once metadata for the current URL has been applied (or failed).
    function settle(rawUrl) {
      var id = extractYouTubeId(rawUrl || "");
      if (!id) return Promise.resolve(null);
      if (st.pendingId === id) {
        if (st.timer) { clearTimer(st.timer); st.timer = null; }
        return runFetch(String(rawUrl).trim(), id);
      }
      if (st.inFlight && st.inFlightId === id) return st.inFlight;
      if (st.appliedId !== id) {
        return runFetch(String(rawUrl).trim(), id);
      }
      return Promise.resolve(null);
    }

    return {
      reset: reset,
      markManual: markManual,
      onUrlChange: onUrlChange,
      settle: settle,
      state: st
    };
  }

  function mount(win) {
    var doc = win.document;
    var gridEl = doc.getElementById("dojo-grid");
    if (!gridEl || win.__tscDojoMounted) return;
    win.__tscDojoMounted = true;

    var pillsEl = doc.getElementById("dojo-pills");
    var searchEl = doc.getElementById("dojo-search");
    var countEl = doc.getElementById("dojo-count");
    var errorEl = doc.getElementById("dojo-error");
    var emptyEl = doc.getElementById("dojo-empty");
    var emptyTitleEl = doc.getElementById("dojo-empty-title");
    var emptyDescEl = doc.getElementById("dojo-empty-desc");
    var emptyCtaEl = doc.getElementById("dojo-empty-cta");
    var clearFiltersEl = doc.getElementById("dojo-clear-filters");
    var postBtn = doc.getElementById("dojo-post-btn");

    var playerModal = doc.getElementById("dojo-player-modal");
    var playerStage = doc.getElementById("dojo-player-stage");
    var playerTitle = doc.getElementById("dojo-player-title");
    var playerCat = doc.getElementById("dojo-player-cat");
    var playerDate = doc.getElementById("dojo-player-date");
    var playerDuration = doc.getElementById("dojo-player-duration");
    var playerNotes = doc.getElementById("dojo-player-notes");
    var playerExternal = doc.getElementById("dojo-player-external");
    var playerClose = doc.getElementById("dojo-player-close");

    var editorModal = doc.getElementById("dojo-editor-modal");
    var editorHeading = doc.getElementById("dojo-editor-heading");
    var editorForm = doc.getElementById("dojo-editor-form");
    var editorClose = doc.getElementById("dojo-editor-close");
    var editorCancel = doc.getElementById("dojo-editor-cancel");
    var editorSubmit = doc.getElementById("dojo-editor-submit");
    var formErrorEl = doc.getElementById("dojo-form-error");
    var fUrl = doc.getElementById("dojo-f-url");
    var fTitle = doc.getElementById("dojo-f-title");
    var fCategory = doc.getElementById("dojo-f-category");
    var fDuration = doc.getElementById("dojo-f-duration");
    var fThumb = doc.getElementById("dojo-f-thumb");
    var fNotes = doc.getElementById("dojo-f-notes");
    var previewImg = doc.getElementById("dojo-preview-img");
    var previewPlaceholder = doc.getElementById("dojo-preview-placeholder");
    var previewBadge = doc.getElementById("dojo-preview-badge");
    var metaStatusEl = doc.getElementById("dojo-meta-status");

    var deleteModal = doc.getElementById("dojo-delete-modal");
    var deleteCopy = doc.getElementById("dojo-delete-copy");
    var deleteError = doc.getElementById("dojo-delete-error");
    var deleteCancel = doc.getElementById("dojo-delete-cancel");
    var deleteConfirm = doc.getElementById("dojo-delete-confirm");
    var toastEl = doc.getElementById("dojo-toast");

    var state = {
      videos: [],
      loading: true,
      category: "All",
      query: "",
      isOwner: false,
      client: null,
      editingId: null,
      deletingVideo: null,
      toastTimer: null
    };

    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.hidden = false;
      if (state.toastTimer) win.clearTimeout(state.toastTimer);
      state.toastTimer = win.setTimeout(function () {
        toastEl.hidden = true;
      }, 3200);
    }

    function setError(msg) {
      if (!errorEl) return;
      if (!msg) {
        errorEl.hidden = true;
        errorEl.textContent = "";
      } else {
        errorEl.textContent = msg;
        errorEl.hidden = false;
      }
    }

    function renderSkeletons() {
      gridEl.innerHTML = "";
      emptyEl.hidden = true;
      for (var i = 0; i < 6; i++) {
        var skel = doc.createElement("div");
        skel.className = "dojo-skeleton";
        skel.innerHTML = '<div class="dojo-skel-thumb"></div><div class="dojo-skel-lines"><div class="dojo-skel-line"></div><div class="dojo-skel-line short"></div></div>';
        gridEl.appendChild(skel);
      }
    }

    function renderPills() {
      pillsEl.innerHTML = "";
      var counts = { All: state.videos.length };
      CATEGORIES.forEach(function (c) { counts[c] = 0; });
      state.videos.forEach(function (v) {
        if (v && counts[v.category] !== undefined) counts[v.category]++;
      });

      ["All"].concat(CATEGORIES).forEach(function (cat) {
        var btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "dojo-pill";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", state.category === cat ? "true" : "false");
        btn.textContent = cat;
        if (counts[cat] > 0 || cat === "All") {
          var badge = doc.createElement("span");
          badge.className = "dojo-pill-count";
          badge.textContent = String(counts[cat] || 0);
          btn.appendChild(badge);
        }
        btn.addEventListener("click", function () {
          state.category = cat;
          renderPills();
          renderGrid();
        });
        pillsEl.appendChild(btn);
      });
    }

    function wireThumbnailImg(img, urls, fallbackNode) {
      if (!urls.primary) {
        img.hidden = true;
        if (fallbackNode) fallbackNode.hidden = false;
        return;
      }
      var triedFallback = false;
      img.hidden = false;
      if (fallbackNode) fallbackNode.hidden = true;
      img.onload = function () {
        // YouTube returns a 120x90 grey placeholder when maxresdefault does not exist.
        if (!triedFallback && urls.fallback && urls.primary !== urls.fallback && img.naturalWidth === 120 && img.naturalHeight === 90) {
          triedFallback = true;
          img.src = urls.fallback;
        }
      };
      img.onerror = function () {
        if (!triedFallback && urls.fallback && img.src !== urls.fallback) {
          triedFallback = true;
          img.src = urls.fallback;
        } else {
          img.hidden = true;
          if (fallbackNode) fallbackNode.hidden = false;
        }
      };
      img.src = urls.primary;
    }

    function buildCard(video) {
      var card = doc.createElement("article");
      card.className = "dojo-card";

      var trigger = doc.createElement("button");
      trigger.type = "button";
      trigger.className = "dojo-card-trigger";
      trigger.setAttribute("aria-label", "Play " + video.title);
      trigger.addEventListener("click", function () { openPlayer(video); });

      var thumb = doc.createElement("div");
      thumb.className = "dojo-thumb";

      var fallback = doc.createElement("div");
      fallback.className = "dojo-thumb-fallback";
      fallback.textContent = video.category || "Analysis";

      var img = doc.createElement("img");
      img.alt = video.title || "Analysis video thumbnail";
      img.loading = "lazy";
      img.decoding = "async";
      wireThumbnailImg(img, getThumbnailUrls(video), fallback);

      var scrim = doc.createElement("div");
      scrim.className = "dojo-thumb-scrim";

      var catPill = doc.createElement("span");
      catPill.className = "dojo-cat-pill";
      catPill.textContent = video.category || CATEGORIES[0];

      var playOrb = doc.createElement("span");
      playOrb.className = "dojo-play-orb";
      playOrb.setAttribute("aria-hidden", "true");
      playOrb.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 6.5v11l9.5-5.5L8 6.5Z"/></svg>';

      thumb.appendChild(fallback);
      thumb.appendChild(img);
      thumb.appendChild(scrim);
      thumb.appendChild(catPill);
      thumb.appendChild(playOrb);

      if (video.duration) {
        var dur = doc.createElement("span");
        dur.className = "dojo-duration-chip";
        dur.textContent = video.duration;
        thumb.appendChild(dur);
      }

      var body = doc.createElement("div");
      body.className = "dojo-card-body";

      var titleEl = doc.createElement("h2");
      titleEl.className = "dojo-card-title";
      titleEl.textContent = video.title || "Untitled analysis";
      body.appendChild(titleEl);

      if (video.notes) {
        var notesEl = doc.createElement("p");
        notesEl.className = "dojo-card-notes";
        notesEl.textContent = video.notes;
        body.appendChild(notesEl);
      }

      trigger.appendChild(thumb);
      trigger.appendChild(body);
      card.appendChild(trigger);

      var foot = doc.createElement("div");
      foot.className = "dojo-card-foot";

      var dateEl = doc.createElement("time");
      dateEl.className = "dojo-card-date";
      dateEl.textContent = formatDate(video.created_at) || "New";
      foot.appendChild(dateEl);

      if (state.isOwner) {
        var actions = doc.createElement("div");
        actions.className = "dojo-owner-actions";

        var editBtn = doc.createElement("button");
        editBtn.type = "button";
        editBtn.className = "dojo-mini-btn";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          openEditor(video);
        });

        var delBtn = doc.createElement("button");
        delBtn.type = "button";
        delBtn.className = "dojo-mini-btn dojo-mini-btn-danger";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          openDeleteConfirm(video);
        });

        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
        foot.appendChild(actions);
      }

      card.appendChild(foot);
      return card;
    }

    function renderGrid() {
      if (state.loading) {
        renderSkeletons();
        return;
      }

      var filtered = filterVideos(state.videos, state.category, state.query);
      var total = state.videos.length;
      countEl.textContent = total === 1 ? "1 video" : total + " videos";
      if (postBtn) postBtn.hidden = !state.isOwner;

      gridEl.innerHTML = "";
      if (filtered.length === 0) {
        emptyEl.hidden = false;
        var hasFilter = state.category !== "All" || !!state.query.trim();
        if (hasFilter && total > 0) {
          emptyTitleEl.textContent = "No videos match this filter";
          emptyDescEl.textContent = "Try switching categories or clearing your search query.";
          emptyCtaEl.hidden = true;
          clearFiltersEl.hidden = false;
        } else if (state.isOwner) {
          emptyTitleEl.textContent = "No analysis videos posted yet";
          emptyDescEl.textContent = "Paste an unlisted YouTube link to publish your first chart breakdown or session recap to Bandit's Dojo.";
          emptyCtaEl.hidden = false;
          clearFiltersEl.hidden = true;
        } else {
          emptyTitleEl.textContent = "First breakdowns dropping soon";
          emptyDescEl.textContent = "Check back as Bandit adds chart breakdowns, session recaps, and trade reviews.";
          emptyCtaEl.hidden = true;
          clearFiltersEl.hidden = true;
        }
        return;
      }

      emptyEl.hidden = true;
      var frag = doc.createDocumentFragment();
      filtered.forEach(function (video) {
        frag.appendChild(buildCard(video));
      });
      gridEl.appendChild(frag);
    }

    function openPlayer(video) {
      var parsed = parseVideoUrl(video.video_url || "");
      playerStage.innerHTML = "";
      if (parsed.ok && parsed.kind === "youtube") {
        var iframe = doc.createElement("iframe");
        iframe.src = withEmbedOrigin(parsed.embedUrl, win.location);
        iframe.title = video.title || "Bandit's Dojo video";
        iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
        iframe.allowFullscreen = true;
        iframe.referrerPolicy = "strict-origin-when-cross-origin";
        playerStage.appendChild(iframe);
        playerExternal.querySelector("span").textContent = "Open on YouTube";
      } else if (parsed.ok && parsed.kind === "direct") {
        var vid = doc.createElement("video");
        vid.src = parsed.embedUrl;
        vid.controls = true;
        vid.autoplay = true;
        vid.playsInline = true;
        playerStage.appendChild(vid);
        playerExternal.querySelector("span").textContent = "Open video";
      }
      playerTitle.textContent = video.title || "Untitled analysis";
      playerCat.textContent = video.category || CATEGORIES[0];
      playerDate.textContent = formatDate(video.created_at);
      if (video.duration) {
        playerDuration.textContent = video.duration;
        playerDuration.hidden = false;
      } else {
        playerDuration.hidden = true;
      }
      playerNotes.textContent = video.notes || "No additional notes for this breakdown.";
      playerExternal.href = parsed.ok ? parsed.normalizedUrl : "#";
      playerModal.hidden = false;
      playerClose.focus();
    }

    function closePlayer() {
      playerModal.hidden = true;
      playerStage.innerHTML = "";
    }

    function updateEditorPreview() {
      var rawUrl = fUrl.value.trim();
      var rawThumb = fThumb.value.trim();
      var parsed = rawUrl ? parseVideoUrl(rawUrl) : null;
      var urls = getThumbnailUrls({
        video_url: rawUrl,
        youtube_id: parsed && parsed.ok ? parsed.youtubeId : null,
        thumbnail_url: rawThumb
      });

      if (parsed && parsed.ok) {
        previewBadge.textContent = parsed.kind === "youtube"
          ? "YouTube · " + parsed.youtubeId
          : "Direct Video";
        previewBadge.hidden = false;
      } else {
        previewBadge.hidden = true;
      }

      if (urls.primary) {
        wireThumbnailImg(previewImg, urls, previewPlaceholder);
      } else {
        previewImg.hidden = true;
        previewImg.removeAttribute("src");
        previewPlaceholder.hidden = false;
      }
    }

    function openEditor(video) {
      if (!state.isOwner) return;
      state.editingId = video ? video.id : null;
      editorHeading.textContent = video ? "Edit Analysis Video" : "Post Analysis Video";
      editorSubmit.textContent = video ? "Save Changes" : "Post Video";
      fUrl.value = video ? (video.video_url || "") : "";
      fTitle.value = video ? (video.title || "") : "";
      fCategory.value = video && CATEGORIES.indexOf(video.category) !== -1 ? video.category : CATEGORIES[0];
      fDuration.value = video ? (video.duration || "") : "";
      fThumb.value = video ? (video.thumbnail_url || "") : "";
      fNotes.value = video ? (video.notes || "") : "";
      formErrorEl.hidden = true;
      formErrorEl.textContent = "";
      updateEditorPreview();
      autoFill.reset(video ? (video.youtube_id || extractYouTubeId(video.video_url || "") || null) : null);
      editorModal.hidden = false;
      fUrl.focus();
    }

    function closeEditor() {
      editorModal.hidden = true;
      state.editingId = null;
    }

    function openDeleteConfirm(video) {
      if (!state.isOwner || !video) return;
      state.deletingVideo = video;
      deleteCopy.textContent = "Remove \"" + video.title + "\" from Bandit's Dojo? This cannot be undone.";
      deleteError.hidden = true;
      deleteError.textContent = "";
      deleteModal.hidden = false;
      deleteCancel.focus();
    }

    function closeDeleteConfirm() {
      deleteModal.hidden = true;
      state.deletingVideo = null;
    }

    async function fetchVideos(client) {
      if (!client) return;
      setError("");
      var res = await client
        .from("dojo_videos")
        .select("id, title, video_url, youtube_id, thumbnail_url, category, duration, notes, published, created_at, updated_at")
        .order("created_at", { ascending: false });
      if (res.error) {
        setError("Could not load Bandit's Dojo videos: " + (res.error.message || "network error"));
        state.loading = false;
        renderPills();
        renderGrid();
        return;
      }
      state.videos = Array.isArray(res.data) ? res.data : [];
      state.loading = false;
      renderPills();
      renderGrid();
    }

    async function checkOwner(client, user) {
      if (!client || !user || !user.id) {
        state.isOwner = false;
        if (postBtn) postBtn.hidden = true;
        renderGrid();
        return;
      }
      try {
        var res = await client.rpc("is_dojo_owner");
        state.isOwner = !res.error && res.data === true;
      } catch (err) {
        state.isOwner = false;
      }
      if (postBtn) postBtn.hidden = !state.isOwner;
      renderGrid();
    }

    function attachClient(client, user) {
      if (!client) return;
      var changed = state.client !== client;
      state.client = client;
      if (changed || state.loading) {
        fetchVideos(client);
      }
      checkOwner(client, user);
    }

    // Event bindings
    if (searchEl) {
      searchEl.addEventListener("input", function () {
        state.query = searchEl.value || "";
        renderGrid();
      });
    }
    if (postBtn) postBtn.addEventListener("click", function () { openEditor(null); });
    if (emptyCtaEl) emptyCtaEl.addEventListener("click", function () { openEditor(null); });
    if (clearFiltersEl) {
      clearFiltersEl.addEventListener("click", function () {
        state.category = "All";
        state.query = "";
        if (searchEl) searchEl.value = "";
        renderPills();
        renderGrid();
      });
    }

    playerClose.addEventListener("click", closePlayer);
    editorClose.addEventListener("click", closeEditor);
    editorCancel.addEventListener("click", closeEditor);
    deleteCancel.addEventListener("click", closeDeleteConfirm);

    doc.querySelectorAll("[data-close-modal]").forEach(function (el) {
      el.addEventListener("click", function () {
        var which = el.getAttribute("data-close-modal");
        if (which === "player") closePlayer();
        else if (which === "editor") closeEditor();
        else if (which === "delete") closeDeleteConfirm();
      });
    });

    doc.addEventListener("keydown", function (ev) {
      if (ev.key !== "Escape") return;
      if (!deleteModal.hidden) closeDeleteConfirm();
      else if (!editorModal.hidden) closeEditor();
      else if (!playerModal.hidden) closePlayer();
    });

    var autoFill = createAutoFill({
      fetchMeta: function (url) { return fetchVideoMeta(win, url); },
      setTimer: function (fn, ms) { return win.setTimeout(fn, ms); },
      clearTimer: function (id) { win.clearTimeout(id); },
      debounceMs: 250,
      isActive: function () { return !editorModal.hidden; },
      getFields: function () {
        return { title: fTitle.value, duration: fDuration.value, notes: fNotes.value };
      },
      applyFields: function (values) {
        fTitle.value = values.title;
        fDuration.value = values.duration;
        fNotes.value = values.notes;
      },
      setStatus: function (kind, text) {
        if (!metaStatusEl) return;
        metaStatusEl.className = "dojo-meta-status" + (kind && kind !== "idle" ? " is-" + kind : "");
        metaStatusEl.textContent = text || "";
        metaStatusEl.hidden = !text;
      }
    });

    fUrl.addEventListener("input", function (ev) {
      updateEditorPreview();
      autoFill.onUrlChange(fUrl.value, !!(ev && ev.inputType === "insertFromPaste"));
    });
    fUrl.addEventListener("paste", function () {
      win.setTimeout(function () {
        updateEditorPreview();
        autoFill.onUrlChange(fUrl.value, true);
      }, 0);
    });
    fUrl.addEventListener("change", function () {
      autoFill.onUrlChange(fUrl.value, true);
    });
    fTitle.addEventListener("input", function () { autoFill.markManual("title"); });
    fDuration.addEventListener("input", function () { autoFill.markManual("duration"); });
    fNotes.addEventListener("input", function () { autoFill.markManual("notes"); });
    fThumb.addEventListener("input", updateEditorPreview);

    editorForm.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      if (!state.isOwner || !state.client || editorSubmit.disabled) return;
      var needsMeta = !!extractYouTubeId(fUrl.value) && !fTitle.value.trim();
      if (needsMeta || extractYouTubeId(fUrl.value)) {
        editorSubmit.disabled = true;
        try {
          await autoFill.settle(fUrl.value);
        } catch (err) {
          // fall through to validation
        }
        editorSubmit.disabled = false;
      }
      var check = validateVideoPayload({
        title: fTitle.value,
        video_url: fUrl.value,
        category: fCategory.value,
        duration: fDuration.value,
        thumbnail_url: fThumb.value,
        notes: fNotes.value
      });
      if (!check.ok) {
        formErrorEl.textContent = check.error;
        formErrorEl.hidden = false;
        return;
      }
      formErrorEl.hidden = true;
      editorSubmit.disabled = true;
      editorSubmit.textContent = state.editingId ? "Saving…" : "Posting…";

      try {
        var res;
        if (state.editingId) {
          res = await state.client
            .from("dojo_videos")
            .update(check.payload)
            .eq("id", state.editingId);
        } else {
          res = await state.client
            .from("dojo_videos")
            .insert([check.payload]);
        }
        if (res.error) {
          formErrorEl.textContent = res.error.message || "Could not save video.";
          formErrorEl.hidden = false;
          return;
        }
        var wasEdit = !!state.editingId;
        closeEditor();
        await fetchVideos(state.client);
        showToast(wasEdit ? "Video updated" : "Video posted to Bandit's Dojo");
      } finally {
        editorSubmit.disabled = false;
        editorSubmit.textContent = state.editingId ? "Save Changes" : "Post Video";
      }
    });

    deleteConfirm.addEventListener("click", async function () {
      if (!state.isOwner || !state.client || !state.deletingVideo) return;
      deleteConfirm.disabled = true;
      deleteConfirm.textContent = "Deleting…";
      deleteError.hidden = true;
      try {
        var res = await state.client
          .from("dojo_videos")
          .delete()
          .eq("id", state.deletingVideo.id);
        if (res.error) {
          deleteError.textContent = res.error.message || "Could not delete video.";
          deleteError.hidden = false;
          return;
        }
        closeDeleteConfirm();
        await fetchVideos(state.client);
        showToast("Video deleted");
      } finally {
        deleteConfirm.disabled = false;
        deleteConfirm.textContent = "Delete";
      }
    });

    // Optional local preview hook (used only by screenshot/test harness; never writes to Supabase)
    if (win.__DOJO_PREVIEW_DATA__ && Array.isArray(win.__DOJO_PREVIEW_DATA__.videos)) {
      state.videos = win.__DOJO_PREVIEW_DATA__.videos;
      state.isOwner = !!win.__DOJO_PREVIEW_DATA__.isOwner;
      state.loading = false;
      renderPills();
      renderGrid();
      return;
    }

    renderPills();
    renderSkeletons();

    // Wire into site-nav's shared Supabase client & auth events
    doc.addEventListener("tsc-auth", function (ev) {
      var detail = ev && ev.detail;
      if (detail && detail.client) {
        attachClient(detail.client, detail.user || null);
      }
    });

    if (win.__tscAuth && win.__tscAuth.client) {
      attachClient(win.__tscAuth.client, win.__tscAuth.user || null);
    } else if (win.TSC_CLOUD_CLIENT_PROMISE) {
      var pending = win.TSC_CLOUD_CLIENT_PROMISE;
      if (typeof pending.start === "function") pending = pending.start();
      Promise.resolve(pending).then(function (ready) {
        if (!ready || !ready.client) {
          state.loading = false;
          setError("Cloud connection is unavailable right now.");
          renderGrid();
          return;
        }
        return Promise.resolve(ready.sessionPromise).then(function (sess) {
          var user = sess && sess.data && sess.data.session ? sess.data.session.user : null;
          attachClient(ready.client, user);
        });
      }).catch(function () {
        state.loading = false;
        setError("Could not connect to Bandit's Dojo.");
        renderGrid();
      });
    }
  }

  return {
    CATEGORIES: CATEGORIES,
    extractYouTubeId: extractYouTubeId,
    parseVideoUrl: parseVideoUrl,
    getThumbnailUrls: getThumbnailUrls,
    validateVideoPayload: validateVideoPayload,
    filterVideos: filterVideos,
    formatDate: formatDate,
    mergeAutoMeta: mergeAutoMeta,
    withEmbedOrigin: withEmbedOrigin,
    trimAutoNotes: trimAutoNotes,
    fetchOEmbedMeta: fetchOEmbedMeta,
    fetchVideoMeta: fetchVideoMeta,
    createAutoFill: createAutoFill,
    mount: mount
  };
});
