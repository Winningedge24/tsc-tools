/* TSC app-wide credits (desktop app).
   One local ledger per signed-in account (or guest) shared by every page in the
   desktop app, so Signal Rush, future games and the ecosystem store read, earn
   and spend from the same source. Balances are mirrored to the account on the
   server by the game that owns them (Signal Rush uses rush_player.credits). */
(function (root) {
  "use strict";
  if (root.TscCredits) return;

  var PREFIX = "tsc-credits-v1:";
  var LEGACY_RUSH = "tsc-rush-csv-";
  var CAP = 121626;
  var EVENT = "tsc-credits";
  var memory = {};
  var listeners = [];
  var currentUser; // undefined until auth is known
  var channel = null;
  try { channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("tsc-credits") : null; } catch (e) {}

  function keyFor(user) { return PREFIX + (user || "guest"); }
  function userOf(user) { return user === undefined ? currentUser : user; }
  function int(n) { n = Math.floor(Number(n)); return isFinite(n) && n > 0 ? n : 0; }

  function readRaw(key) {
    try { var raw = root.localStorage.getItem(key); if (raw != null) return JSON.parse(raw); } catch (e) {}
    return memory[key] || null;
  }
  function writeRaw(key, value) {
    memory[key] = value;
    try { root.localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function blank() { return { balance: 0, bankReturned: 0, scored: {}, seeded: false, synced: false, updatedAt: 0 }; }

  function load(user) {
    user = userOf(user);
    var ledger = readRaw(keyFor(user));
    if (!ledger || typeof ledger !== "object") ledger = blank();
    ledger.balance = int(ledger.balance);
    ledger.bankReturned = int(ledger.bankReturned);
    if (!ledger.scored || typeof ledger.scored !== "object") ledger.scored = {};
    if (!ledger.seeded) {
      // Carry over Signal Rush practice credits saved before the shared wallet existed.
      var legacy = readRaw(LEGACY_RUSH + (user || "guest"));
      if (legacy && typeof legacy === "object" && int(legacy.credits) > ledger.balance) ledger.balance = int(legacy.credits);
      ledger.seeded = true;
      writeRaw(keyFor(user), ledger);
    }
    return ledger;
  }

  function emit(user, ledger, detail) {
    var info = Object.assign({ user: user || null, balance: ledger.balance, bankReturned: ledger.bankReturned }, detail || {});
    listeners.slice().forEach(function (fn) { try { fn(info); } catch (e) {} });
    try { root.dispatchEvent(new CustomEvent(EVENT, { detail: info })); } catch (e) {}
    try { if (channel) channel.postMessage({ key: keyFor(user) }); } catch (e) {}
  }

  function save(user, ledger, detail) {
    user = userOf(user);
    ledger.updatedAt = Date.now();
    writeRaw(keyFor(user), ledger);
    emit(user, ledger, detail);
    return ledger;
  }

  var api = {
    CAP: CAP,
    PENALTY: 5,
    keyFor: keyFor,
    currentUser: function () { return currentUser || null; },
    setUser: function (user) {
      var next = user || null;
      if (next === currentUser) return;
      var previous = currentUser;
      currentUser = next;
      if (next && !previous) {
        // First sign-in on this device: move guest practice credits onto the account once.
        var guest = load(null), account = load(next);
        if (!account.synced && guest.balance > 0 && !guest.moved) {
          account.balance += guest.balance;
          account.bankReturned += guest.bankReturned;
          Object.keys(guest.scored).forEach(function (k) { if (!account.scored[k]) account.scored[k] = guest.scored[k]; });
          guest.moved = true; guest.balance = 0;
          writeRaw(keyFor(null), guest);
          save(next, account, { reason: "guest-merge" });
          return;
        }
      }
      emit(next, load(next), { reason: "user" });
    },
    get: function (user) { return load(user).balance; },
    state: function (user) { var l = load(user); return { balance: l.balance, bankReturned: l.bankReturned, synced: !!l.synced }; },
    isScored: function (stamp, user) { return Object.prototype.hasOwnProperty.call(load(user).scored, String(stamp)); },
    /* Settle one Signal Rush chart exactly once per stamp.
       reward: credits earned (0..2). wrong: the read was incorrect -> lose up to 5 credits,
       and the deducted amount goes back to the coin bank. */
    settle: function (opts) {
      opts = opts || {};
      var user = userOf(opts.user);
      var ledger = load(user);
      var stamp = String(opts.stamp);
      if (Object.prototype.hasOwnProperty.call(ledger.scored, stamp)) {
        var prior = ledger.scored[stamp] || {};
        return { repeat: true, reward: 0, penalty: 0, returned: 0, balance: ledger.balance, prior: prior };
      }
      var reward = Math.min(2, int(opts.reward));
      ledger.balance += reward;
      var penalty = 0;
      if (opts.wrong) {
        penalty = Math.min(api.PENALTY, ledger.balance);
        ledger.balance -= penalty;
        ledger.bankReturned += penalty;
      }
      ledger.scored[stamp] = { reward: reward, penalty: penalty };
      var keys = Object.keys(ledger.scored);
      if (keys.length > 5000) keys.slice(0, keys.length - 4000).forEach(function (k) { delete ledger.scored[k]; });
      save(user, ledger, { reason: "settle", reward: reward, penalty: penalty });
      return { repeat: false, reward: reward, penalty: penalty, returned: penalty, balance: ledger.balance };
    },
    /* Server is the source of truth for signed-in accounts. */
    syncFromServer: function (balance, bankReturned, user) {
      user = userOf(user);
      var ledger = load(user);
      var next = int(balance);
      var changed = next !== ledger.balance || !ledger.synced;
      ledger.balance = next;
      if (bankReturned != null) ledger.bankReturned = int(bankReturned);
      ledger.synced = true;
      if (changed) save(user, ledger, { reason: "server" });
      else writeRaw(keyFor(user), ledger);
      return ledger.balance;
    },
    earn: function (amount, user, reason) {
      user = userOf(user);
      var ledger = load(user);
      ledger.balance += int(amount);
      save(user, ledger, { reason: reason || "earn" });
      return ledger.balance;
    },
    /* Spend for the future ecosystem store. Returns false when the balance is too low. */
    spend: function (amount, user, reason) {
      user = userOf(user);
      var ledger = load(user);
      amount = int(amount);
      if (!amount || ledger.balance < amount) return false;
      ledger.balance -= amount;
      save(user, ledger, { reason: reason || "spend" });
      return true;
    },
    onChange: function (fn) {
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
    }
  };
  root.TscCredits = api;

  function external(key) {
    var user = userOf();
    if (key && key !== keyFor(user)) return;
    var ledger = load(user);
    var info = { user: user || null, balance: ledger.balance, bankReturned: ledger.bankReturned, reason: "external" };
    listeners.slice().forEach(function (fn) { try { fn(info); } catch (e) {} });
    try { root.dispatchEvent(new CustomEvent(EVENT, { detail: info })); } catch (e) {}
  }
  if (root.addEventListener) {
    root.addEventListener("storage", function (e) { if (!e.key || e.key.indexOf(PREFIX) === 0) external(e.key); });
    root.document && root.document.addEventListener("tsc-auth", function (e) { api.setUser(e.detail && e.detail.user && e.detail.user.id); });
  }
  if (channel) channel.onmessage = function (e) { external(e.data && e.data.key); };

  /* Desktop chrome badge. Only the desktop app marks pages with html.tsc-desktop.
     Sits on the TOP LEFT of the TradePortal top bar, directly after the page title,
     and follows the title as it moves (sidebar open/collapsed, window resize, macOS
     traffic-light inset) so it never overlaps the title, hamburger or window controls. */
  function mountBadge() {
    var doc = root.document;
    if (!doc || !doc.documentElement.classList.contains("tsc-desktop")) return;
    var bar = doc.querySelector(".topbar-inner");
    if (!bar || doc.getElementById("tsc-credit-badge")) return;
    var style = doc.createElement("style");
    style.id = "tsc-credit-badge-style";
    style.textContent =
      ".tsc-credit-badge{display:inline-flex;align-items:center;gap:6px;position:absolute;top:50%;transform:translateY(-50%);left:56px;z-index:3;padding:5px 12px;border-radius:999px;border:1px solid rgba(245,196,81,.45);background:#15132a;color:#f4f1ff;font:700 12.5px var(--font,system-ui);white-space:nowrap;line-height:1.2;box-shadow:0 0 0 1px rgba(139,92,246,.18),0 4px 14px rgba(5,6,18,.45);-webkit-app-region:no-drag;pointer-events:auto;font-variant-numeric:tabular-nums}" +
      ".tsc-credit-badge .tsc-credit-coin{color:#f5c451;font-size:13px;text-shadow:0 0 8px rgba(245,196,81,.55)}.tsc-credit-badge .tsc-credit-value{color:#fff}.tsc-credit-badge small{font-weight:600;color:#c9cdee}" +
      ".tsc-credit-badge.tsc-credit-bump{animation:tscCreditBump .45s ease-out}" +
      "@keyframes tscCreditBump{0%{transform:translateY(-50%) scale(1)}40%{transform:translateY(-50%) scale(1.08);border-color:#f5c451}100%{transform:translateY(-50%) scale(1)}}" +
      "html.tsc-desktop.tp-desktop #tsc-desktop-edition{display:none!important}" +
      "@media (prefers-reduced-motion:reduce){.tsc-credit-badge.tsc-credit-bump{animation:none}}";
    doc.head.appendChild(style);
    var badge = doc.createElement("span");
    badge.id = "tsc-credit-badge";
    badge.className = "tsc-credit-badge";
    badge.title = "TSC credits \u00b7 in-game currency shared across the desktop app";
    badge.setAttribute("aria-live", "polite");
    badge.innerHTML = '<span class="tsc-credit-coin" aria-hidden="true">\u2726</span><span class="tsc-credit-value">0</span><small>Credits</small>';
    bar.appendChild(badge);

    function visible(node) {
      if (!node) return null;
      var r = node.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(node).visibility === "hidden") return null;
      return r;
    }
    function place() {
      var barRect = bar.getBoundingClientRect();
      var left = null;
      var title = visible(doc.getElementById("app-title"));
      if (title) left = title.right - barRect.left + 16;
      else {
        var edge = 12;
        [".nav-toggle", ".topbar .brand", ".tsc-workstation-brand"].forEach(function (sel) {
          var r = visible(doc.querySelector(sel));
          if (r && r.left < barRect.left + barRect.width / 2) edge = Math.max(edge, r.right - barRect.left + 14);
        });
        left = edge;
      }
      // Never run into the right-hand tools (search, update, TopstepX).
      var tools = doc.querySelector(".tp-topbar-tools");
      var tr = visible(tools);
      var maxLeft = (tr ? tr.left - barRect.left : barRect.width) - badge.offsetWidth - 12;
      if (left > maxLeft) left = Math.max(8, maxLeft);
      badge.style.left = Math.round(left) + "px";
    }
    var last = null;
    function paint() {
      var value = api.get();
      badge.querySelector(".tsc-credit-value").textContent = value.toLocaleString();
      badge.setAttribute("aria-label", value.toLocaleString() + " TSC credits");
      if (last !== null && last !== value) {
        badge.classList.remove("tsc-credit-bump");
        void badge.offsetWidth;
        badge.classList.add("tsc-credit-bump");
      }
      last = value;
      place();
    }
    api.onChange(paint);
    root.addEventListener(EVENT, paint);
    root.addEventListener("resize", place);
    if (typeof MutationObserver === "function") {
      var mo = new MutationObserver(place);
      mo.observe(doc.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
      mo.observe(doc.body, { attributes: true, attributeFilter: ["class"] });
      var title = doc.getElementById("app-title");
      if (title) mo.observe(title, { childList: true, characterData: true, subtree: true, attributes: true });
      mo.observe(bar, { childList: true });
    }
    if (typeof ResizeObserver === "function") {
      var ro = new ResizeObserver(place);
      ro.observe(bar);
      var t = doc.getElementById("app-title");
      if (t) ro.observe(t);
    }
    var tries = 0, timer = setInterval(function () { place(); if (++tries > 24) clearInterval(timer); }, 250);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(place, function () {});
    paint();
  }
  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", mountBadge);
    else mountBadge();
  }
})(typeof window !== "undefined" ? window : globalThis);
