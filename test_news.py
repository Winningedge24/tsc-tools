#!/usr/bin/env python3
"""News page: public read model, escaped rendering, mocked fetch."""

from __future__ import annotations

import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PAGES = [
    "index.html",
    "calculator/index.html",
    "meme-screener/index.html",
    "meme-coins/index.html",
    "trading-class/index.html",
    "journal/index.html",
    "studies/index.html",
    "news/index.html",
]

NODE = r"""
const assert = require("assert");
const news = require("./news/news.js");

function Element(doc, tag) {
  this.ownerDocument = doc;
  this.tagName = String(tag || "div").toUpperCase();
  this.children = [];
  this.parentNode = null;
  this.attrs = {};
  this.className = "";
  this._id = "";
  this._text = null;
  this.hidden = false;
  this.disabled = false;
  this._listeners = {};
}
Object.defineProperty(Element.prototype, "id", {
  get: function () { return this._id; },
  set: function (value) {
    this._id = String(value);
    this.ownerDocument.ids[this._id] = this;
  }
});
Object.defineProperty(Element.prototype, "textContent", {
  get: function () {
    if (!this.children.length) return this._text == null ? "" : this._text;
    return this.children.map(function (child) { return child.textContent; }).join("");
  },
  set: function (value) {
    this._text = String(value);
    this.children = [];
  }
});
Object.defineProperty(Element.prototype, "innerHTML", {
  get: function () { throw new Error("innerHTML is not allowed"); },
  set: function () { throw new Error("innerHTML is not allowed"); }
});
Object.defineProperty(Element.prototype, "firstChild", {
  get: function () { return this.children[0] || null; }
});
Element.prototype.setAttribute = function (name, value) { this.attrs[name] = String(value); };
Element.prototype.getAttribute = function (name) {
  return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
};
Element.prototype.hasAttribute = function (name) {
  return Object.prototype.hasOwnProperty.call(this.attrs, name);
};
Element.prototype.removeAttribute = function (name) { delete this.attrs[name]; };
Element.prototype.appendChild = function (child) {
  if (child.parentNode) child.parentNode.removeChild(child);
  child.parentNode = this;
  this.children.push(child);
  this._text = null;
  return child;
};
Element.prototype.removeChild = function (child) {
  const index = this.children.indexOf(child);
  if (index >= 0) this.children.splice(index, 1);
  child.parentNode = null;
  return child;
};
Element.prototype.insertBefore = function (child, ref) {
  if (child.parentNode) child.parentNode.removeChild(child);
  child.parentNode = this;
  if (!ref) this.children.push(child);
  else {
    const index = this.children.indexOf(ref);
    if (index < 0) this.children.push(child);
    else this.children.splice(index, 0, child);
  }
  this._text = null;
  return child;
};
Element.prototype.addEventListener = function (type, fn) {
  (this._listeners[type] || (this._listeners[type] = [])).push(fn);
};
Element.prototype.dispatchEvent = function (event) {
  if (!event.target) event.target = this;
  let node = this;
  while (node && node._listeners) {
    (node._listeners[event.type] || []).forEach(function (fn) { fn(event); });
    node = node.parentNode;
  }
};
Element.prototype.matches = function (sel) {
  const part = String(sel).trim();
  if (part.charAt(0) === ".") return this.className.split(/\s+/).indexOf(part.slice(1)) !== -1;
  const attr = part.match(/^([a-z0-9-]*)\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/i);
  if (attr) {
    if (attr[1] && this.tagName.toLowerCase() !== attr[1].toLowerCase()) return false;
    if (attr[3] == null) return this.hasAttribute(attr[2]);
    return this.getAttribute(attr[2]) === attr[3];
  }
  return this.tagName.toLowerCase() === part.toLowerCase();
};
Element.prototype.querySelectorAll = function (sel) {
  const parts = String(sel).trim().split(/\s+/);
  const found = [];
  const visit = (node) => {
    node.children.forEach((child) => {
      if (child.matches(parts[0])) {
        if (parts.length === 1) found.push(child);
        else collect(child, parts.slice(1));
      }
      visit(child);
    });
  };
  const collect = (node, rest) => {
    node.children.forEach((child) => {
      if (child.matches(rest[0])) {
        if (rest.length === 1) found.push(child);
        else collect(child, rest.slice(1));
      } else collect(child, rest);
    });
  };
  visit(this);
  return found;
};
Element.prototype.querySelector = function (sel) {
  return this.querySelectorAll(sel)[0] || null;
};
Element.prototype.contains = function (node) {
  let parent = node;
  while (parent) {
    if (parent === this) return true;
    parent = parent.parentNode;
  }
  return false;
};
Element.prototype.closest = function (sel) {
  let node = this;
  while (node && node.matches) {
    if (node.matches(sel)) return node;
    node = node.parentNode;
  }
  return null;
};
Element.prototype.insertAdjacentHTML = function () { throw new Error("insertAdjacentHTML is not allowed"); };

function Document() {
  this.visibilityState = "visible";
  this.ids = {};
  this._listeners = {};
  this.body = null;
  this.body = this.createElement("body");
}
Document.prototype.createElement = function (tag) { return new Element(this, tag); };
Document.prototype.getElementById = function (id) { return this.ids[id] || null; };
Document.prototype.addEventListener = function (type, fn) {
  (this._listeners[type] || (this._listeners[type] = [])).push(fn);
};
Document.prototype.dispatchEvent = function (event) {
  (this._listeners[event.type] || []).forEach(function (fn) { fn(event); });
};

function field(doc, id, tag) {
  const el = doc.createElement(tag || "div");
  el.id = id;
  doc.body.appendChild(el);
  return el;
}

function skeleton(doc) {
  const tabs = field(doc, "news-tabs", "div");
  ["all", "market", "crypto", "world", "leadership", "earnings", "events", "outlook"].forEach((channel) => {
    const btn = doc.createElement("button");
    btn.setAttribute("data-channel", channel);
    btn.setAttribute("aria-selected", channel === "all" ? "true" : "false");
    tabs.appendChild(btn);
  });
  field(doc, "news-status", "p");
  field(doc, "news-updated", "p");
  field(doc, "news-cadence", "p").textContent = "Updated hourly on weekdays";
  field(doc, "news-list", "div");
  field(doc, "news-more", "button").hidden = true;
  field(doc, "news-new", "button").hidden = true;
  field(doc, "news-retry", "button").hidden = true;
}

function tags(el, acc) {
  acc = acc || [];
  acc.push(el.tagName);
  el.children.forEach((child) => tags(child, acc));
  return acc;
}

const CONFIG = {
  SUPABASE_URL: "https://uerrtweedpjnputjvjub.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_test_key"
};

function harness(options) {
  const doc = new Document();
  skeleton(doc);
  const calls = [];
  const queue = (options.queue || []).slice();
  const timers = [];
  const cancelled = [];
  let clock = options.now || Date.parse("2026-12-07T16:00:00.000Z");
  let visible = options.visible == null ? "visible" : options.visible;
  const handle = news.mount(doc, {
    config: options.config === undefined ? CONFIG : options.config,
    location: options.location || { hash: "", pathname: "/news/", search: "" },
    fetch: function (url, init) {
      calls.push({ url: String(url), init: init });
      const next = queue.shift();
      if (!next) return Promise.reject(new Error("unexpected fetch"));
      if (next.error) return Promise.reject(next.error);
      return Promise.resolve({
        ok: next.ok !== false,
        status: next.status || 200,
        json: function () { return Promise.resolve(next.body); }
      });
    },
    now: function () { return clock; },
    visibility: function () { return visible; },
    schedule: function (fn, ms) {
      const id = timers.length + 1;
      timers.push({ id: id, fn: fn, ms: ms });
      return id;
    },
    cancel: function (id) { cancelled.push(id); }
  });
  return {
    doc: doc,
    calls: calls,
    timers: timers,
    cancelled: cancelled,
    handle: handle,
    setClock: function (value) { clock = value; },
    setVisible: function (value) { visible = value; },
    push: function (body, extra) { queue.push(Object.assign({ body: body }, extra || {})); }
  };
}

function byId(list, id) {
  for (const child of list.children) {
    if (child.getAttribute("data-id") === String(id)) return child;
  }
  throw new Error("missing card " + id);
}

async function main() {
  assert.strictEqual(news.PAGE_SIZE, 30);
  assert.strictEqual(news.REFRESH_MS, 300000);
  assert.strictEqual(news.safeUrl("javascript:alert(1)"), "");
  assert.strictEqual(news.safeUrl("data:text/html,<script>alert(1)</script>"), "");
  assert.strictEqual(news.safeUrl("https://user:pass@example.com/a"), "");
  assert.strictEqual(news.safeUrl("https://example.com/story?q=1"), "https://example.com/story?q=1");

  const cursor = news.buildQuery("https://uerrtweedpjnputjvjub.supabase.co/", {
    channel: "events",
    limit: 30,
    before: { posted_at: "2026-12-07T15:00:00.000Z", id: 15 }
  });
  const decoded = decodeURIComponent(cursor);
  assert.ok(decoded.startsWith("https://uerrtweedpjnputjvjub.supabase.co/rest/v1/news_items?"));
  assert.ok(decoded.includes("channel=eq.events"));
  assert.ok(decoded.includes('posted_at.lt."2026-12-07T15:00:00.000Z"'));
  assert.ok(decoded.includes("id.lt.15"));
  assert.ok(decoded.includes("limit=30"));
  assert.ok(decoded.includes("image_url"));

  const nasty = "<img src=x onerror=alert(1)>&'\"></script><script>alert(1)</script>";
  const nowMs = Date.parse("2026-12-07T16:00:00.000Z");
  const published = "2026-12-07T15:00:00.000Z";
  const posted = "2026-12-07T14:30:00.000Z";
  const escapeRun = harness({
    now: nowMs,
    queue: [{
      body: [{
        id: 7,
        channel: "events",
        title: nasty,
        url: "javascript:alert(1)",
        source: nasty,
        published_at: published,
        summary: nasty,
        image_url: "javascript:alert(1)",
        posted_at: posted
      }, {
        id: 8,
        channel: "outlook",
        title: "Weekly outlook",
        url: "https://example.com/outlook?q=<script>",
        source: "Desk",
        published_at: published,
        summary: "A plain briefing.",
        image_url: "https://cdn.example.com/outlook.jpg?q=1",
        posted_at: "2026-12-07T15:30:00.000Z"
      }]
    }]
  });
  await escapeRun.handle.whenIdle();
  assert.strictEqual(escapeRun.calls.length, 1);
  assert.strictEqual(escapeRun.calls[0].init.headers.apikey, CONFIG.SUPABASE_ANON_KEY);
  assert.strictEqual(escapeRun.calls[0].init.headers.Authorization, "Bearer " + CONFIG.SUPABASE_ANON_KEY);
  assert.ok(escapeRun.calls[0].url.startsWith(CONFIG.SUPABASE_URL + "/rest/v1/news_items?"));
  assert.strictEqual(escapeRun.doc.getElementById("news-cadence").textContent, "Updated hourly on weekdays");
  assert.strictEqual(
    escapeRun.doc.getElementById("news-updated").textContent,
    "Last updated " + news.formatAbsolute("2026-12-07T15:30:00.000Z")
  );

  const list = escapeRun.doc.getElementById("news-list");
  assert.strictEqual(list.children.length, 2);
  const card = byId(list, 7);
  assert.strictEqual(card.querySelector(".news-title").textContent, nasty);
  assert.strictEqual(card.querySelector("a"), null);
  assert.strictEqual(card.querySelector(".news-source").textContent, nasty);
  assert.strictEqual(card.querySelector(".news-brief p").textContent, nasty);
  assert.strictEqual(card.querySelector(".news-brief summary").textContent, "AI briefing");
  assert.strictEqual(card.querySelector(".news-badge").textContent, "Upcoming events");
  assert.strictEqual(card.querySelector("time").getAttribute("datetime"), published);
  assert.strictEqual(
    card.querySelector("time").textContent,
    new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(-1, "hour")
  );
  assert.ok(!tags(card).includes("SCRIPT"));
  assert.strictEqual(card.querySelector(".news-title").children.length, 0);
  assert.strictEqual(card.querySelector(".news-brief p").children.length, 0);
  assert.strictEqual(card.querySelector("img"), null);
  assert.ok(card.className.indexOf("has-image") === -1);

  const linked = byId(list, 8);
  const anchor = linked.querySelector("a");
  assert.ok(anchor);
  assert.strictEqual(anchor.getAttribute("rel"), "noopener noreferrer");
  assert.strictEqual(anchor.getAttribute("target"), "_blank");
  assert.ok(anchor.getAttribute("href").startsWith("https://example.com/outlook"));
  assert.ok(!anchor.getAttribute("href").includes("<"));
  assert.strictEqual(linked.querySelector(".news-badge").textContent, "Weekly outlook");
  const photo = linked.querySelector("img");
  assert.ok(photo);
  assert.strictEqual(photo.getAttribute("src"), "https://cdn.example.com/outlook.jpg?q=1");
  assert.strictEqual(photo.getAttribute("alt"), "Weekly outlook");
  assert.strictEqual(photo.getAttribute("loading"), "lazy");
  assert.strictEqual(photo.getAttribute("referrerpolicy"), "no-referrer");
  assert.strictEqual(photo.parentNode.className, "news-thumb");
  assert.ok(linked.className.indexOf("has-image") !== -1);
  assert.ok(tags(linked).includes("IMG"));
  assert.ok(!tags(linked).includes("SCRIPT"));

  const rows = [];
  for (let id = 30; id >= 1; id -= 1) {
    const stamp = new Date(Date.UTC(2026, 11, 7, 12, 0, 0) - (30 - id) * 60000).toISOString();
    rows.push({
      id: id,
      channel: "market",
      title: "Headline " + id,
      url: "https://example.com/m/" + id,
      source: "Wire",
      published_at: stamp,
      summary: "Brief " + id,
      posted_at: stamp
    });
  }
  const older = "2026-12-07T11:00:00.000Z";
  const pageRun = harness({
    queue: [
      { body: rows },
      { body: [{
        id: 100,
        channel: "market",
        title: "Older headline",
        url: "https://example.com/m/100",
        source: "Wire",
        published_at: older,
        summary: "Older briefing",
        posted_at: older
      }] }
    ]
  });
  await pageRun.handle.whenIdle();
  const pageList = pageRun.doc.getElementById("news-list");
  assert.strictEqual(pageList.children.length, 30);
  assert.strictEqual(pageRun.doc.getElementById("news-more").hidden, false);
  pageRun.doc.getElementById("news-more").dispatchEvent({ type: "click" });
  await pageRun.handle.whenIdle();
  assert.strictEqual(pageRun.calls.length, 2);
  const moreUrl = decodeURIComponent(pageRun.calls[1].url);
  assert.ok(moreUrl.includes("id.lt.1"));
  assert.ok(moreUrl.includes("channel=eq.market") === false);
  assert.strictEqual(pageList.children.length, 31);
  assert.strictEqual(pageList.children[30].getAttribute("data-id"), "100");
  assert.strictEqual(pageRun.doc.getElementById("news-more").hidden, true);

  const freshStamp = "2026-12-07T16:05:00.000Z";
  const baseStamp = "2026-12-07T15:00:00.000Z";
  const live = harness({
    now: nowMs,
    queue: [
      { body: [
        { id: 2, channel: "crypto", title: "Kept", url: "https://example.com/2", source: "Desk", published_at: baseStamp, summary: "Stay", posted_at: baseStamp },
        { id: 1, channel: "world", title: "Also kept", url: "https://example.com/1", source: "Desk", published_at: "2026-12-07T14:00:00.000Z", summary: "Stay", posted_at: "2026-12-07T14:00:00.000Z" }
      ] },
      { body: [{ id: 3, channel: "market", title: nasty, url: "https://example.com/3", source: "Desk", published_at: freshStamp, summary: nasty, posted_at: freshStamp }] }
    ]
  });
  await live.handle.whenIdle();
  assert.strictEqual(live.timers.length, 1);
  assert.strictEqual(live.timers[0].ms, 300000);
  live.setVisible("hidden");
  live.doc.dispatchEvent({ type: "visibilitychange" });
  assert.ok(live.cancelled.includes(live.timers[0].id));
  live.timers[0].fn();
  await live.handle.whenIdle();
  assert.strictEqual(live.calls.length, 1);
  live.setVisible("visible");
  live.doc.dispatchEvent({ type: "visibilitychange" });
  await live.handle.whenIdle();
  assert.strictEqual(live.calls.length, 1);
  live.setClock(nowMs + 300000);
  live.doc.dispatchEvent({ type: "visibilitychange" });
  await live.handle.whenIdle();
  assert.strictEqual(live.calls.length, 2);
  assert.ok(decodeURIComponent(live.calls[1].url).includes("id.gt.2"));
  const liveList = live.doc.getElementById("news-list");
  assert.strictEqual(liveList.children.length, 2);
  const pill = live.doc.getElementById("news-new");
  assert.strictEqual(pill.hidden, false);
  assert.strictEqual(pill.textContent, "1 new item");
  pill.dispatchEvent({ type: "click" });
  assert.strictEqual(liveList.children.length, 3);
  assert.strictEqual(liveList.children[0].getAttribute("data-id"), "3");
  assert.strictEqual(liveList.children[0].querySelector(".news-title").textContent, nasty);
  assert.ok(!tags(liveList.children[0]).includes("SCRIPT"));
  assert.strictEqual(pill.hidden, true);

  const empty = harness({ queue: [{ body: [] }] });
  await empty.handle.whenIdle();
  assert.strictEqual(empty.doc.getElementById("news-status").textContent, "No alerts yet.");
  empty.doc.getElementById("news-tabs").querySelector('[data-channel="crypto"]').dispatchEvent({ type: "click" });
  empty.push([]);
  await empty.handle.whenIdle();
  assert.ok(decodeURIComponent(empty.calls[1].url).includes("channel=eq.crypto"));
  assert.strictEqual(empty.doc.getElementById("news-status").textContent, "No Crypto alerts yet.");
  assert.strictEqual(empty.doc.getElementById("news-tabs").querySelector('[data-channel="crypto"]').getAttribute("aria-selected"), "true");

  const broken = harness({ queue: [{ error: new Error("secret-failure") }, { body: rows.slice(0, 1) }] });
  await broken.handle.whenIdle();
  assert.strictEqual(broken.doc.getElementById("news-status").textContent, "News could not be loaded.");
  assert.ok(!broken.doc.getElementById("news-status").textContent.includes("secret-failure"));
  assert.strictEqual(broken.doc.getElementById("news-retry").hidden, false);
  broken.doc.getElementById("news-retry").dispatchEvent({ type: "click" });
  await broken.handle.whenIdle();
  assert.strictEqual(broken.doc.getElementById("news-list").children.length, 1);
  assert.strictEqual(broken.doc.getElementById("news-retry").hidden, true);

  const hashed = harness({
    location: { hash: "#leadership", pathname: "/news/", search: "" },
    queue: [{ body: [] }]
  });
  await hashed.handle.whenIdle();
  assert.ok(decodeURIComponent(hashed.calls[0].url).includes("channel=eq.leadership"));

  const imageDoc = new Document();
  const withHttp = news.renderItem(imageDoc, {
    id: 11,
    channel: "market",
    title: nasty,
    url: "http://example.com/story",
    source: "CNBC",
    published_at: published,
    summary: "",
    image_url: "http://cdn.example.com/cnbc.jpg",
    posted_at: posted
  }, nowMs);
  const httpImg = withHttp.querySelector("img");
  assert.strictEqual(httpImg.getAttribute("src"), "http://cdn.example.com/cnbc.jpg");
  assert.strictEqual(httpImg.getAttribute("alt"), nasty);
  assert.ok(!tags(withHttp).includes("SCRIPT"));
  httpImg.dispatchEvent({ type: "error" });
  assert.strictEqual(withHttp.querySelector("img"), null);
  assert.strictEqual(withHttp.querySelector(".news-thumb"), null);
  assert.strictEqual(withHttp.className, "news-card");
  assert.strictEqual(withHttp.querySelector(".news-title").textContent, nasty);

  ["", null, "not a url", "data:image/png,abc", "javascript:alert(1)", "https://user:pass@cdn.example.com/a.jpg"].forEach((imageUrl) => {
    const bare = news.renderItem(imageDoc, {
      id: 12,
      channel: "world",
      title: "No photo",
      url: "",
      source: "BBC",
      published_at: published,
      summary: "",
      image_url: imageUrl,
      posted_at: posted
    }, nowMs);
    assert.strictEqual(bare.querySelector("img"), null, String(imageUrl));
    assert.strictEqual(bare.className, "news-card");
  });

  const keptImage = news.normalize({
    id: 13,
    channel: "crypto",
    title: "Cointelegraph",
    url: "https://example.com/coin",
    source: "Cointelegraph",
    published_at: published,
    summary: "Brief",
    image_url: "https://cdn.example.com/coin.jpg",
    posted_at: posted
  });
  assert.strictEqual(keptImage.image_url, "https://cdn.example.com/coin.jpg");
  const droppedImage = news.normalize({
    id: 14,
    channel: "crypto",
    title: "Cointelegraph",
    url: "https://example.com/coin-2",
    source: "Cointelegraph",
    published_at: published,
    summary: "Brief",
    image_url: null,
    posted_at: posted
  });
  assert.strictEqual(droppedImage.image_url, "");

  const offline = harness({ config: { SUPABASE_URL: "", SUPABASE_ANON_KEY: "" }, queue: [] });
  await offline.handle.whenIdle();
  assert.strictEqual(offline.calls.length, 0);
  assert.strictEqual(offline.doc.getElementById("news-status").textContent, "News is not connected yet.");

  console.log("ok");
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
"""


class NewsPageTests(unittest.TestCase):
    def test_migration_is_public_read_and_service_role_write(self) -> None:
        sql = (ROOT / "supabase" / "migrations" / "0004_news.sql").read_text(encoding="utf-8")
        lowered = sql.lower()
        self.assertIn("create table public.news_items", lowered)
        self.assertIn("id bigint generated always as identity primary key", lowered)
        for channel in ("market", "crypto", "world", "leadership", "earnings", "events", "outlook"):
            self.assertIn(f"'{channel}'", sql)
        self.assertIn("url text", lowered)
        self.assertIn("unique (url)", lowered)
        self.assertIn("published_at timestamptz", lowered)
        self.assertIn("summary text", lowered)
        self.assertIn("image_url text", lowered)
        self.assertIn("posted_at timestamptz not null default now()", lowered)
        self.assertIn("on public.news_items (channel, posted_at desc)", lowered)
        self.assertIn("on public.news_items (posted_at desc)", lowered)
        self.assertIn("enable row level security", lowered)
        self.assertIn("for select", lowered)
        self.assertIn("to anon, authenticated", lowered)
        self.assertIn("using (true)", lowered)
        self.assertNotIn("for insert", lowered)
        self.assertNotIn("for update", lowered)
        self.assertNotIn("for delete", lowered)
        self.assertIn("revoke all on table public.news_items from public", lowered)
        self.assertIn("revoke all on table public.news_items from anon", lowered)
        self.assertIn("revoke all on table public.news_items from authenticated", lowered)
        self.assertIn("grant select on table public.news_items to anon", lowered)
        self.assertIn("grant select on table public.news_items to authenticated", lowered)
        self.assertNotIn("grant insert", lowered)
        self.assertNotIn("grant update", lowered)
        self.assertNotIn("grant delete", lowered)
        self.assertIn("grant select, insert, update, delete on table public.news_items to service_role", lowered)
        self.assertIn("grant usage, select on sequence public.news_items_id_seq to service_role", lowered)

    def test_news_is_in_the_desktop_nav_hub_and_phone_sheet(self) -> None:
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="hub-news"', home)
        self.assertIn('href="news/"', home)
        self.assertIn(">News<", home)
        chrome = (ROOT / "assets" / "app-chrome.js").read_text(encoding="utf-8")
        self.assertIn('addSheetLink("News", root + "news/")', chrome)
        self.assertIn('page === "news"', chrome)
        self.assertIn('news: "News"', chrome)
        self.assertNotIn('addLink("news"', chrome)
        self.assertEqual(chrome.count('addLink("'), 5)
        for rel in PAGES:
            html = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('data-nav="news"', html, rel)
            self.assertIn(">News<", html, rel)

    def test_page_uses_shared_chrome_and_does_not_ship_sample_rows(self) -> None:
        html = (ROOT / "news" / "index.html").read_text(encoding="utf-8")
        js = (ROOT / "news" / "news.js").read_text(encoding="utf-8")
        self.assertIn('data-page="news"', html)
        self.assertIn("../assets/site.css?v=", html)
        self.assertIn("../assets/site-nav.js?v=", html)
        self.assertIn("../assets/app-chrome.js?v=", html)
        self.assertIn("../assets/supabase-config.js?v=", html)
        self.assertIn('src="news.js?v=', html)
        js_version = re.search(r"news\.js\?v=(\d+)", html)
        css_version = re.search(r"news\.css\?v=(\d+)", html)
        self.assertIsNotNone(js_version)
        self.assertIsNotNone(css_version)
        self.assertGreaterEqual(int(js_version.group(1)), 2)
        self.assertGreaterEqual(int(css_version.group(1)), 2)
        self.assertIn("image_url", js)
        self.assertIn('referrerpolicy", "no-referrer"', js)
        self.assertIn('loading", "lazy"', js)
        self.assertIn("Updated hourly on weekdays", html)
        self.assertIn(">Load more<", html)
        self.assertIn("AI briefing", js)
        self.assertIn('rel", "noopener noreferrer"', js)
        for label in ("All", "Market", "Crypto", "World", "Leadership", "Earnings", "Upcoming events", "Weekly outlook"):
            self.assertIn(f">{label}<", html)
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("insertAdjacentHTML", js)
        self.assertNotIn("Sample data", html)
        self.assertNotIn("Sample data", js)
        self.assertNotIn("service_role", js)
        self.assertIn("Educational only, not financial advice", html)

    def test_render_escapes_remote_text_from_a_mocked_fetch(self) -> None:
        completed = subprocess.run(
            ["node", "-"],
            cwd=ROOT,
            input=NODE,
            capture_output=True,
            text=True,
            check=False,
        )
        if completed.returncode != 0:
            self.fail(completed.stderr or completed.stdout)


if __name__ == "__main__":
    unittest.main()
