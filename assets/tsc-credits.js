/* TSC app-wide credits (desktop app).
   Account-scoped in-game currency shared by every page in the desktop app.
   When signed in to Supabase, rush_player.credits (via signal_rush_csv_v2 /
   signal_rush_csv) is the single source of truth; localStorage only caches
   each user's balance under tsc-credits-v1:<user.id> and keeps guest practice
   credits strictly isolated under tsc-credits-v1:guest. */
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
  var authClient = null;
  var lastRefreshAt = 0;
  var refreshInFlight = null;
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
      // Carry over Signal Rush legacy credits saved under the SAME scope (never cross-scope).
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
    PENALTY: 2,
    keyFor: keyFor,
    currentUser: function () { return currentUser || null; },
    setUser: function (user) {
      var next = user || null;
      if (next === currentUser) return;
      currentUser = next;
      // Keep guest practice credits strictly isolated from signed-in account credits.
      emit(next, load(next), { reason: "user" });
    },
    get: function (user) { return load(user).balance; },
    state: function (user) { var l = load(user); return { balance: l.balance, bankReturned: l.bankReturned, synced: !!l.synced }; },
    isScored: function (stamp, user) { return Object.prototype.hasOwnProperty.call(load(user).scored, String(stamp)); },
    /* Settle one Signal Rush chart exactly once per stamp (local guest practice).
       reward: credits earned (0..2: +1 correct read, +1 more when the trade wins).
       wrong: the read was incorrect -> no reward, lose up to 2 credits (balance floors at 0),
       and the deducted amount goes back to the coin bank. Every round stays within [-2, +2]. */
    settle: function (opts) {
      opts = opts || {};
      var user = userOf(opts.user);
      var ledger = load(user);
      var stamp = String(opts.stamp);
      if (Object.prototype.hasOwnProperty.call(ledger.scored, stamp)) {
        var prior = ledger.scored[stamp] || {};
        return { repeat: true, reward: 0, penalty: 0, returned: 0, balance: ledger.balance, prior: prior };
      }
      var reward = opts.wrong ? 0 : Math.min(2, int(opts.reward));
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
    setBalance: function (balance, user) {
      return api.syncFromServer(balance, null, user);
    },
    /* Pull the signed-in user's authoritative balance from Supabase on any page. */
    refreshFromSupabase: function (client, userId) {
      client = client || authClient;
      var uid = userId || currentUser;
      if (!client || typeof client.rpc !== "function" || !uid) return Promise.resolve(null);
      if (refreshInFlight && refreshInFlight.uid === uid) return refreshInFlight.promise;
      lastRefreshAt = Date.now();
      var promise = Promise.resolve()
        .then(function () { return client.rpc("signal_rush_csv_v2"); })
        .then(function (res) {
          if (res && !res.error && res.data) return res;
          return client.rpc("signal_rush_csv");
        })
        .then(function (res) {
          if (!res || res.error || !res.data || res.data.credits == null) return null;
          if (currentUser && currentUser !== uid) return null;
          return api.syncFromServer(res.data.credits, res.data.bank_returned, uid);
        })
        .catch(function () { return null; })
        .then(function (bal) {
          if (refreshInFlight && refreshInFlight.promise === promise) refreshInFlight = null;
          return bal;
        });
      refreshInFlight = { uid: uid, promise: promise };
      return promise;
    },
    earn: function (amount, user, reason) {
      user = userOf(user);
      var ledger = load(user);
      ledger.balance += int(amount);
      save(user, ledger, { reason: reason || "earn" });
      return ledger.balance;
    },
    /* Apply an idempotent signed delta (+1, +2, -5) for games such as Confluence. */
    applyDelta: function (opts) {
      opts = opts || {};
      var user = userOf(opts.user);
      var ledger = load(user);
      var id = opts.id != null ? String(opts.id) : "";
      if (id && Object.prototype.hasOwnProperty.call(ledger.scored, id)) {
        return { repeat: true, applied: 0, balance: ledger.balance, bankReturned: ledger.bankReturned };
      }
      var delta = Math.trunc(Number(opts.delta) || 0);
      var applied = 0;
      if (delta > 0) {
        ledger.balance += delta;
        applied = delta;
      } else if (delta < 0) {
        var penalty = Math.min(Math.abs(delta), ledger.balance);
        ledger.balance -= penalty;
        ledger.bankReturned += penalty;
        applied = penalty ? -penalty : 0;
      }
      if (id) {
        ledger.scored[id] = { delta: applied, reason: String(opts.reason || "delta") };
        var keys = Object.keys(ledger.scored);
        if (keys.length > 5000) keys.slice(0, keys.length - 4000).forEach(function (k) { delete ledger.scored[k]; });
      }
      save(user, ledger, { reason: String(opts.reason || "delta"), delta: applied });
      return { repeat: false, applied: applied, balance: ledger.balance, bankReturned: ledger.bankReturned };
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
  root.tscCredits = api;

  function onAuthDetail(detail) {
    var user = detail && detail.user ? detail.user : null;
    var client = detail && detail.client ? detail.client : null;
    authClient = user && client ? client : null;
    api.setUser(user && user.id ? user.id : null);
    if (user && user.id && client) api.refreshFromSupabase(client, user.id);
  }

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
    root.addEventListener("focus", function () {
      if (currentUser && authClient && Date.now() - lastRefreshAt > 5000) api.refreshFromSupabase(authClient, currentUser);
    });
    if (root.document) {
      root.document.addEventListener("tsc-auth", function (e) { onAuthDetail(e && e.detail); });
      root.document.addEventListener("visibilitychange", function () {
        if (!root.document.hidden && currentUser && authClient && Date.now() - lastRefreshAt > 5000) {
          api.refreshFromSupabase(authClient, currentUser);
        }
      });
    }
  }
  if (root.__tscAuth) onAuthDetail(root.__tscAuth);
  if (channel) channel.onmessage = function (e) { external(e.data && e.data.key); };

  /* Desktop chrome badge. Only the desktop app marks pages with html.tsc-desktop.
     Sits on the TOP LEFT of the TradePortal top bar, never clipping next to the search bar. */
  function mountBadge() {
    var doc = root.document;
    if (!doc || !doc.documentElement.classList.contains("tsc-desktop")) return;
    var bar = doc.querySelector(".topbar-inner");
    if (!bar || doc.getElementById("tsc-credit-badge")) return;
    var style = doc.createElement("style");
    style.id = "tsc-credit-badge-style";
    style.textContent =
      ".tsc-credit-badge{display:inline-flex;align-items:center;gap:6px;flex-shrink:0;white-space:nowrap;z-index:3;padding:5px 12px;border-radius:999px;border:1px solid rgba(34,211,238,.38);background:#151936;color:#f4f1ff;font:700 12.5px var(--font,system-ui);line-height:1.2;box-shadow:0 0 0 1px rgba(139,92,246,.2),0 4px 14px rgba(5,6,18,.45);-webkit-app-region:no-drag;pointer-events:auto;font-variant-numeric:tabular-nums}" +
      ".tsc-credit-badge .tsc-credit-coin{color:#f5c451;font-size:13px;text-shadow:0 0 8px rgba(245,196,81,.55)}.tsc-credit-badge .tsc-credit-value{color:#a5f3fc}.tsc-credit-badge small{font-weight:600;color:#c9cdee}" +
      ".tsc-credit-badge.tsc-credit-bump{animation:tscCreditBump .45s ease-out}" +
      "@keyframes tscCreditBump{0%{transform:scale(1)}40%{transform:scale(1.08);border-color:#f5c451}100%{transform:scale(1)}}" +
      "html.tsc-desktop.tp-desktop #tsc-desktop-edition{display:none!important}" +
      "@media (prefers-reduced-motion:reduce){.tsc-credit-badge.tsc-credit-bump{animation:none}}";
    doc.head.appendChild(style);
    var badge = doc.createElement("span");
    badge.id = "tsc-credit-badge";
    badge.className = "tsc-credit-badge";
    badge.title = "TSC credits · account-synced in-game currency";
    badge.setAttribute("aria-live", "polite");
    badge.innerHTML = '<span class="tsc-credit-coin" aria-hidden="true">✦</span><span class="tsc-credit-value">0</span><small>Credits</small>';

    function attach() {
      var title = doc.getElementById("app-title");
      var brand = bar.querySelector(".brand");
      if (title && title.parentNode === bar) {
        if (badge.previousElementSibling !== title) title.insertAdjacentElement("afterend", badge);
      } else if (brand && brand.parentNode === bar) {
        if (badge.previousElementSibling !== brand) brand.insertAdjacentElement("afterend", badge);
      } else if (badge.parentNode !== bar) {
        var tools = bar.querySelector(".tp-topbar-tools");
        if (tools) bar.insertBefore(badge, tools);
        else bar.appendChild(badge);
      }
    }
    attach();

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
      attach();
    }
    api.onChange(paint);
    root.addEventListener(EVENT, paint);
    if (typeof MutationObserver === "function") {
      var mo = new MutationObserver(attach);
      mo.observe(bar, { childList: true });
    }
    paint();
  }
  if (root.document) {
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", mountBadge);
    else mountBadge();
  }
})(typeof window !== "undefined" ? window : globalThis);
