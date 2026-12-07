/* News alerts from public.news_items.
   The browser uses the publishable key in assets/supabase-config.js.
   Text from the feed is written with textContent only. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscNews = api;
  if (typeof document !== "undefined" && document.getElementById && document.getElementById("news-list")) {
    var start = function () { api.mount(document); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PAGE_SIZE = 30;
  var REFRESH_MS = 5 * 60 * 1000;
  var SELECT = "id,channel,title,url,source,published_at,summary,image_url,posted_at";
  var LABELS = {
    all: "All",
    market: "Market",
    crypto: "Crypto",
    world: "World",
    leadership: "Leadership",
    earnings: "Earnings",
    events: "Upcoming events",
    outlook: "Weekly outlook"
  };

  function resolveConfig(config) {
    var source = config || {};
    var url = String(source.SUPABASE_URL || source.url || "").trim().replace(/\/+$/, "");
    var anonKey = String(source.SUPABASE_ANON_KEY || source.anonKey || "").trim();
    if (!url || !anonKey) return { enabled: false, reason: "empty", url: "", anonKey: "" };
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
      return { enabled: false, reason: "url", url: "", anonKey: "" };
    }
    return { enabled: true, reason: "", url: url, anonKey: anonKey };
  }

  function canonicalTimestamp(value) {
    var text = value instanceof Date ? value.toISOString() : typeof value === "string" ? value.trim() : "";
    if (!text) return "";
    if (!(value instanceof Date) && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(text)) {
      return "";
    }
    var ms = Date.parse(text);
    if (!Number.isFinite(ms)) return "";
    return new Date(ms).toISOString();
  }

  function channelLabel(channel) {
    return LABELS[channel] || "News";
  }

  function safeUrl(value) {
    var text = String(value || "").trim();
    if (!text || text.length > 2000) return "";
    try {
      var parsed = new URL(text);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      if (parsed.username || parsed.password) return "";
      return parsed.href;
    } catch (err) {
      return "";
    }
  }

  function relativeTime(iso, nowMs) {
    var ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "";
    var seconds = Math.round((ms - nowMs) / 1000);
    var abs = Math.abs(seconds);
    var rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
    if (abs < 60) return rtf.format(seconds, "second");
    var minutes = Math.round(seconds / 60);
    if (Math.abs(minutes) < 60) return rtf.format(minutes, "minute");
    var hours = Math.round(seconds / 3600);
    if (Math.abs(hours) < 24) return rtf.format(hours, "hour");
    var days = Math.round(seconds / 86400);
    if (Math.abs(days) < 7) return rtf.format(days, "day");
    return formatAbsolute(iso);
  }

  function formatAbsolute(iso) {
    var ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "";
    return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }

  function quoteFilter(value) {
    return '"' + String(value).replace(/"/g, '""') + '"';
  }

  function buildQuery(baseUrl, opts) {
    var options = opts || {};
    var params = new URLSearchParams();
    params.set("select", SELECT);
    params.set("order", "posted_at.desc,id.desc");
    params.set("limit", String(options.limit || PAGE_SIZE));
    if (options.channel && options.channel !== "all") {
      if (!LABELS[options.channel]) throw new Error("Unknown news channel");
      params.set("channel", "eq." + options.channel);
    }
    var cursor = options.before || options.after;
    if (cursor) {
      var posted = canonicalTimestamp(cursor.posted_at);
      var id = Number(cursor.id);
      if (!posted || !Number.isSafeInteger(id)) throw new Error("Bad news cursor");
      var op = options.before ? "lt" : "gt";
      params.set("or", "(posted_at." + op + "." + quoteFilter(posted) +
        ",and(posted_at.eq." + quoteFilter(posted) + ",id." + op + "." + id + "))");
    }
    return String(baseUrl || "").replace(/\/+$/, "") + "/rest/v1/news_items?" + params.toString();
  }

  function normalize(row) {
    if (!row || typeof row !== "object") return null;
    var id = typeof row.id === "string" && /^\d+$/.test(row.id) ? Number(row.id) : Number(row.id);
    if (!Number.isSafeInteger(id) || id < 1) return null;
    var channel = typeof row.channel === "string" ? row.channel : "";
    if (!LABELS[channel] || channel === "all") return null;
    var title = typeof row.title === "string" ? row.title.trim() : "";
    if (!title) return null;
    var posted = canonicalTimestamp(row.posted_at);
    if (!posted) return null;
    return {
      id: id,
      channel: channel,
      title: title,
      url: typeof row.url === "string" ? row.url : "",
      source: typeof row.source === "string" ? row.source : "",
      published_at: canonicalTimestamp(row.published_at),
      summary: typeof row.summary === "string" ? row.summary : "",
      image_url: safeUrl(row.image_url),
      posted_at: posted
    };
  }

  function displayTime(item) {
    return item.published_at || item.posted_at;
  }

  function compareDesc(a, b) {
    if (a.posted_at !== b.posted_at) return a.posted_at < b.posted_at ? 1 : -1;
    if (a.id === b.id) return 0;
    return a.id < b.id ? 1 : -1;
  }

  function pillText(count) {
    if (count >= PAGE_SIZE) return "New items";
    if (count === 1) return "1 new item";
    return count + " new items";
  }

  function emptyMessage(channel) {
    if (!channel || channel === "all") return "No alerts yet.";
    return "No " + channelLabel(channel) + " alerts yet.";
  }

  function setHidden(el, hidden) {
    if (!el) return;
    el.hidden = !!hidden;
    if (hidden) el.setAttribute("hidden", "");
    else el.removeAttribute("hidden");
  }

  function dropImage(article, frame) {
    if (frame.parentNode) frame.parentNode.removeChild(frame);
    article.className = "news-card";
  }

  function renderItem(doc, item, nowMs) {
    var article = doc.createElement("article");
    var imageSrc = safeUrl(item.image_url);
    article.className = imageSrc ? "news-card has-image" : "news-card";
    article.setAttribute("data-id", String(item.id));

    var body = doc.createElement("div");
    body.className = "news-card-body";

    var top = doc.createElement("div");
    top.className = "news-card-top";
    var badge = doc.createElement("span");
    badge.className = "news-badge";
    badge.textContent = channelLabel(item.channel);
    top.appendChild(badge);

    var when = displayTime(item);
    var time = doc.createElement("time");
    if (when) {
      time.setAttribute("datetime", when);
      time.setAttribute("title", formatAbsolute(when));
      time.textContent = relativeTime(when, nowMs);
    }
    top.appendChild(time);
    body.appendChild(top);

    var heading = doc.createElement("h2");
    heading.className = "news-title";
    var href = safeUrl(item.url);
    if (href) {
      var link = doc.createElement("a");
      link.setAttribute("href", href);
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
      link.textContent = item.title;
      heading.appendChild(link);
    } else {
      heading.textContent = item.title;
    }
    body.appendChild(heading);

    if (String(item.source || "").trim()) {
      var source = doc.createElement("p");
      source.className = "news-source";
      source.textContent = item.source;
      body.appendChild(source);
    }

    if (String(item.summary || "").trim()) {
      var details = doc.createElement("details");
      details.className = "news-brief";
      var summary = doc.createElement("summary");
      summary.textContent = "AI briefing";
      var brief = doc.createElement("p");
      brief.textContent = item.summary;
      details.appendChild(summary);
      details.appendChild(brief);
      body.appendChild(details);
    }

    article.appendChild(body);

    if (imageSrc) {
      var frame = doc.createElement("figure");
      frame.className = "news-thumb";
      var img = doc.createElement("img");
      img.setAttribute("alt", item.title);
      img.setAttribute("loading", "lazy");
      img.setAttribute("decoding", "async");
      img.setAttribute("referrerpolicy", "no-referrer");
      img.addEventListener("error", function () { dropImage(article, frame); });
      img.setAttribute("src", imageSrc);
      frame.appendChild(img);
      article.appendChild(frame);
    }

    return article;
  }

  function mount(doc, options) {
    var opts = options || {};
    var list = doc.getElementById("news-list");
    if (!list) return null;
    var tabs = doc.getElementById("news-tabs");
    var status = doc.getElementById("news-status");
    var updated = doc.getElementById("news-updated");
    var more = doc.getElementById("news-more");
    var pill = doc.getElementById("news-new");
    var retry = doc.getElementById("news-retry");
    var config = resolveConfig(opts.config || (typeof globalThis !== "undefined" ? globalThis.TSC_SUPABASE : null));
    var fetchImpl = opts.fetch || (typeof globalThis !== "undefined" ? globalThis.fetch : null);
    var now = opts.now || function () { return Date.now(); };
    var visibility = opts.visibility || function () { return doc.visibilityState || "visible"; };
    var schedule = opts.schedule || function (fn, ms) { return setInterval(fn, ms); };
    var cancel = opts.cancel || function (id) { clearInterval(id); };
    var loc = opts.location || (typeof globalThis !== "undefined" ? globalThis.location : null);
    var hist = opts.history || (typeof globalThis !== "undefined" ? globalThis.history : null);

    var active = "";
    var items = [];
    var pending = [];
    var seen = {};
    var oldest = null;
    var hasMore = false;
    var generation = 0;
    var timer = 0;
    var lastPoll = now();
    var flight = Promise.resolve();

    function enqueue(work) {
      var run = flight.then(work, work);
      flight = run.then(function () {}, function () {});
      return run;
    }

    function setStatus(text, isError) {
      if (!status) return;
      status.className = isError ? "status error" : "status";
      status.textContent = text;
      setHidden(status, !text);
    }

    function paintTabs() {
      if (!tabs) return;
      Array.prototype.forEach.call(tabs.querySelectorAll("[data-channel]"), function (btn) {
        var on = btn.getAttribute("data-channel") === active;
        btn.setAttribute("aria-selected", on ? "true" : "false");
      });
    }

    function writeHash(channel) {
      if (!hist || typeof hist.replaceState !== "function" || !loc) return;
      try {
        if (!channel || channel === "all") hist.replaceState(null, "", (loc.pathname || "") + (loc.search || ""));
        else hist.replaceState(null, "", "#" + channel);
      } catch (err) { /* ignore */ }
    }

    function paintTimes() {
      var at = now();
      Array.prototype.forEach.call(list.querySelectorAll("time[datetime]"), function (node) {
        node.textContent = relativeTime(node.getAttribute("datetime"), at);
      });
    }

    function latestRow() {
      var best = null;
      function consider(row) {
        if (!row) return;
        if (!best || compareDesc(row, best) < 0) best = row;
      }
      consider(items[0]);
      consider(pending[0]);
      return best;
    }

    function paintUpdated() {
      if (!updated) return;
      var row = latestRow();
      updated.textContent = row ? "Last updated " + formatAbsolute(row.posted_at) : "";
    }

    function clearList() {
      while (list.firstChild) list.removeChild(list.firstChild);
    }

    function fetchPage(query) {
      var url = buildQuery(config.url, query);
      return Promise.resolve(fetchImpl(url, {
        method: "GET",
        cache: "no-store",
        headers: {
          apikey: config.anonKey,
          Authorization: "Bearer " + config.anonKey,
          Accept: "application/json"
        }
      })).then(function (response) {
        if (!response || !response.ok) throw new Error("news request failed");
        return response.json();
      }).then(function (payload) {
        if (!Array.isArray(payload)) throw new Error("news payload");
        var out = [];
        payload.forEach(function (row) {
          var item = normalize(row);
          if (item) out.push(item);
        });
        return { rows: out, full: payload.length === PAGE_SIZE };
      });
    }

    function appendRows(page) {
      var rows = page.rows.slice().sort(compareDesc);
      hasMore = page.full;
      if (rows.length) oldest = { posted_at: rows[rows.length - 1].posted_at, id: rows[rows.length - 1].id };
      rows.forEach(function (row) {
        if (seen[row.id]) return;
        seen[row.id] = true;
        items.push(row);
        list.appendChild(renderItem(doc, row, now()));
      });
      if (more) {
        more.disabled = false;
        more.textContent = "Load more";
        setHidden(more, !hasMore);
      }
    }

    function showEmpty() {
      setStatus(items.length ? "" : emptyMessage(active), false);
      setHidden(retry, true);
    }

    function showError() {
      setStatus("News could not be loaded.", true);
      setHidden(retry, false);
      if (more) {
        more.disabled = false;
        more.textContent = "Load more";
      }
    }

    function select(channel, force) {
      if (!LABELS[channel]) channel = "all";
      if (!force && channel === active) return flight;
      active = channel;
      generation += 1;
      var token = generation;
      items = [];
      pending = [];
      seen = {};
      oldest = null;
      hasMore = false;
      clearList();
      setHidden(pill, true);
      setHidden(more, true);
      setHidden(retry, true);
      paintTabs();
      writeHash(channel);
      if (!config.enabled || typeof fetchImpl !== "function") {
        setStatus("News is not connected yet.", true);
        return flight;
      }
      setStatus("Loading news…", false);
      list.setAttribute("aria-busy", "true");
      return enqueue(function () {
        if (token !== generation) return null;
        return fetchPage({ channel: active, limit: PAGE_SIZE }).then(function (page) {
          if (token !== generation) return;
          appendRows(page);
          paintUpdated();
          showEmpty();
        }).catch(function () {
          if (token !== generation) return;
          showError();
        }).then(function () {
          if (token === generation) list.setAttribute("aria-busy", "false");
        });
      });
    }

    function loadMore() {
      if (!hasMore || !oldest) return flight;
      var token = generation;
      var cursor = { posted_at: oldest.posted_at, id: oldest.id };
      if (more) {
        more.disabled = true;
        more.textContent = "Loading…";
      }
      return enqueue(function () {
        if (token !== generation) return null;
        return fetchPage({ channel: active, limit: PAGE_SIZE, before: cursor }).then(function (page) {
          if (token !== generation) return;
          appendRows(page);
          if (items.length) setStatus("", false);
        }).catch(function () {
          if (token !== generation) return;
          showError();
        });
      });
    }

    function knownPending(id) {
      for (var i = 0; i < pending.length; i++) if (pending[i].id === id) return true;
      return false;
    }

    function mergePending(rows) {
      var map = {};
      pending.forEach(function (row) { map[row.id] = row; });
      rows.forEach(function (row) {
        if (!seen[row.id] && !knownPending(row.id)) map[row.id] = row;
      });
      pending = Object.keys(map).map(function (key) { return map[key]; });
      pending.sort(compareDesc);
    }

    function poll() {
      if (visibility() === "hidden") return flight;
      if (!config.enabled || typeof fetchImpl !== "function") return flight;
      var token = generation;
      var head = pending[0] || items[0] || null;
      lastPoll = now();
      return enqueue(function () {
        if (token !== generation || visibility() === "hidden") return null;
        var query = { channel: active || "all", limit: PAGE_SIZE };
        if (head) query.after = { posted_at: head.posted_at, id: head.id };
        return fetchPage(query).then(function (page) {
          if (token !== generation) return;
          paintTimes();
          var rows = page.rows;
          if (!rows.length) return;
          if (!items.length && !pending.length) {
            appendRows(page);
            paintUpdated();
            showEmpty();
            return;
          }
          var fresh = rows.filter(function (row) { return !seen[row.id] && !knownPending(row.id); });
          if (!fresh.length) return;
          mergePending(fresh);
          if (pill) pill.textContent = pillText(pending.length);
          setHidden(pill, pending.length === 0);
          paintUpdated();
        }).catch(function () { /* keep the cards already on screen */ });
      });
    }

    function reveal() {
      if (pending.length >= PAGE_SIZE) {
        pending = [];
        setHidden(pill, true);
        return select(active, true);
      }
      var rows = pending.slice().sort(compareDesc);
      pending = [];
      setHidden(pill, true);
      if (!rows.length) return flight;
      var at = now();
      var added = [];
      for (var i = rows.length - 1; i >= 0; i--) {
        if (seen[rows[i].id]) continue;
        seen[rows[i].id] = true;
        added.push(rows[i]);
        list.insertBefore(renderItem(doc, rows[i], at), list.firstChild);
      }
      added.reverse();
      items = added.concat(items);
      paintUpdated();
      showEmpty();
      if (typeof list.scrollIntoView === "function") {
        try { list.scrollIntoView({ block: "start" }); } catch (err) { /* ignore */ }
      }
      return flight;
    }

    function arm() {
      if (timer) cancel(timer);
      timer = 0;
      if (visibility() === "hidden") return;
      timer = schedule(function () { poll(); }, REFRESH_MS);
    }

    function onVisibility() {
      if (visibility() === "hidden") {
        if (timer) cancel(timer);
        timer = 0;
        return;
      }
      if (now() - lastPoll >= REFRESH_MS) poll();
      arm();
    }

    if (tabs) {
      tabs.addEventListener("click", function (event) {
        var target = event.target;
        var btn = target && target.closest ? target.closest("[data-channel]") : null;
        if (!btn || (tabs.contains && !tabs.contains(btn))) return;
        select(btn.getAttribute("data-channel"));
      });
    }
    if (more) more.addEventListener("click", function () { loadMore(); });
    if (pill) pill.addEventListener("click", function () { reveal(); });
    if (retry) retry.addEventListener("click", function () { select(active || "all", true); });
    if (doc.addEventListener) doc.addEventListener("visibilitychange", onVisibility);

    var hash = loc && loc.hash ? String(loc.hash).replace(/^#/, "") : "";
    select(LABELS[hash] ? hash : "all");
    arm();

    return {
      whenIdle: function () { return flight; },
      poll: poll,
      PAGE_SIZE: PAGE_SIZE,
      REFRESH_MS: REFRESH_MS
    };
  }

  return {
    PAGE_SIZE: PAGE_SIZE,
    REFRESH_MS: REFRESH_MS,
    LABELS: LABELS,
    resolveConfig: resolveConfig,
    safeUrl: safeUrl,
    relativeTime: relativeTime,
    formatAbsolute: formatAbsolute,
    channelLabel: channelLabel,
    buildQuery: buildQuery,
    normalize: normalize,
    renderItem: renderItem,
    mount: mount
  };
});
