/* Settings: profile fields share tsc-profile-v1 and TscHubHello.saveProfile
   with the dashboard. Theme uses tsc-bt-theme. Notification choices stay in
   this browser under tsc-notify-prefs-v1. */
(function () {
  "use strict";
  if (!document.body || document.body.getAttribute("data-page") !== "settings") return;

  var PREF_KEY = "tsc-notify-prefs-v1";
  var SECTIONS = ["profile", "appearance", "notifications", "how", "legal"];
  var prefs = { journal: false, market: false, academy: false };
  var currentUser = null;
  var authClient = null;
  var pendingBorder = "default";

  function $(id) { return document.getElementById(id); }

  function readPrefs() {
    try {
      var data = JSON.parse(localStorage.getItem(PREF_KEY) || "null");
      if (!data || typeof data !== "object") return;
      prefs.journal = data.journal === true;
      prefs.market = data.market === true;
      prefs.academy = data.academy === true;
    } catch (err) { /* keep the defaults */ }
  }

  function writePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); }
    catch (err) { /* the switches still show the choice until reload */ }
  }

  function storedProfile() {
    var hello = window.TscHubHello;
    if (hello && typeof hello.readStored === "function") {
      var stored = hello.readStored() || {};
      return {
        name: stored.name || "",
        bio: stored.bio || "",
        avatarBorder: cleanBorder(stored.avatarBorder)
      };
    }
    return { name: "", bio: "", avatarBorder: "default" };
  }

  function cleanBorder(value) {
    var vision = window.TscVision;
    if (vision && typeof vision.cleanBorder === "function") return vision.cleanBorder(value);
    return value === "default" ? "default" : "default";
  }

  function plainBio(value) {
    var hello = window.TscHubHello;
    if (hello && typeof hello.cleanBio === "function") return hello.cleanBio(value);
    return String(value == null ? "" : value).trim().slice(0, 150);
  }

  function readItem(key) {
    try { return localStorage.getItem(key); }
    catch (err) { return null; }
  }

  function styles() {
    var vision = window.TscVision;
    if (!vision || typeof vision.borderStyles !== "function") return [];
    return vision.borderStyles({
      academy: readItem("tsc-trading-academy-v1"),
      replay: readItem("tsc-replay-active-v1"),
      journal: readItem("tsc-journal-v1")
    });
  }

  function resolvedBorder() {
    var stored = cleanBorder(storedProfile().avatarBorder);
    var list = styles();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === stored && list[i].unlocked) return stored;
    }
    return "default";
  }

  function chosenBorder() {
    var border = cleanBorder(pendingBorder);
    var list = styles();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === border && list[i].unlocked) return border;
    }
    return "default";
  }

  function signedIn(user) {
    return !!(user && (user.id || user.user_metadata || user.email));
  }

  function displayLabel(user) {
    var vision = window.TscVision;
    var profile = storedProfile();
    if (vision && typeof vision.displayName === "function") {
      return vision.displayName(profile.name, user, signedIn(user)) || "Trader";
    }
    return profile.name || "Trader";
  }

  function handleOf(user) {
    var vision = window.TscVision;
    if (vision && typeof vision.discordName === "function") return vision.discordName(user) || "";
    return "";
  }

  function avatarOf(user) {
    var vision = window.TscVision;
    if (vision && typeof vision.avatarUrl === "function") return vision.avatarUrl(user);
    return "";
  }

  function initialsOf(name) {
    var vision = window.TscVision;
    if (vision && typeof vision.initials === "function") return vision.initials(name);
    return "T";
  }

  function applyPreview(id) {
    var ring = $("set-avatar");
    if (ring) ring.setAttribute("data-avatar-border", cleanBorder(id));
  }

  function paintFace() {
    var face = $("set-avatar-face");
    if (!face) return;
    while (face.firstChild) face.removeChild(face.firstChild);
    var picture = signedIn(currentUser) ? avatarOf(currentUser) : "";
    var name = displayLabel(currentUser);
    if (picture) {
      var img = document.createElement("img");
      img.alt = "";
      img.src = picture;
      face.appendChild(img);
      return;
    }
    var mark = document.createElement("span");
    mark.className = "avatar-ring-initials";
    mark.textContent = initialsOf(name);
    face.appendChild(mark);
  }

  function paintIdentity() {
    var on = signedIn(currentUser);
    var guest = $("set-guest");
    var member = $("set-member");
    if (guest) guest.hidden = on;
    if (member) member.hidden = !on;
    var name = $("set-display");
    var handle = $("set-handle");
    if (name) name.textContent = on ? displayLabel(currentUser) : "Not signed in";
    if (handle) {
      var discord = on ? handleOf(currentUser) : "";
      handle.textContent = discord ? discord : "";
      handle.hidden = !discord;
    }
    paintFace();
    applyPreview(pendingBorder);
  }

  function paintCount() {
    var bio = $("set-bio");
    var count = $("set-bio-count");
    if (!bio || !count) return;
    var len = bio.value.length;
    count.textContent = len + " / 150";
    count.classList.toggle("is-low", len >= 130);
  }

  function fillForm() {
    var profile = storedProfile();
    var name = $("set-name");
    var bio = $("set-bio");
    var hint = $("set-name-hint");
    if (name && document.activeElement !== name) name.value = profile.name || "";
    if (bio && document.activeElement !== bio) bio.value = plainBio(profile.bio);
    pendingBorder = resolvedBorder();
    if (hint) {
      var account = signedIn(currentUser) ? handleOf(currentUser) : "";
      hint.textContent = account ? "Leave blank to use your Discord name." : "Leave blank to stay Trader.";
    }
    if (name) name.placeholder = signedIn(currentUser) ? (handleOf(currentUser) || "Trader") : "Trader";
    paintCount();
    paintBorders();
    paintIdentity();
  }

  function swatchFace(node) {
    var picture = signedIn(currentUser) ? avatarOf(currentUser) : "";
    if (picture) {
      var img = document.createElement("img");
      img.alt = "";
      img.src = picture;
      node.appendChild(img);
      return;
    }
    var mark = document.createElement("span");
    mark.className = "avatar-ring-initials";
    mark.textContent = initialsOf(displayLabel(currentUser));
    node.appendChild(mark);
  }

  function paintBorders() {
    var grid = $("set-borders");
    if (!grid) return;
    var selected = chosenBorder();
    grid.textContent = "";
    styles().forEach(function (style) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "avatar-border-card " + (style.unlocked ? "is-unlocked" : "is-locked");
      card.setAttribute("role", "radio");
      card.setAttribute("data-border", style.id);
      card.setAttribute("aria-checked", style.unlocked && style.id === selected ? "true" : "false");
      if (!style.unlocked) {
        card.disabled = true;
        card.setAttribute("aria-disabled", "true");
      }
      var label = style.name + (style.unlocked ? ", unlocked" : ", locked");
      if (style.requirement) label += ". " + style.requirement;
      card.setAttribute("aria-label", label + ". " + style.progress);
      var swatch = document.createElement("span");
      swatch.className = "avatar-border-swatch";
      var mini = document.createElement("span");
      mini.className = "profile-border-mini";
      mini.setAttribute("data-avatar-border", style.id);
      var ring = document.createElement("span");
      ring.className = "avatar-ring";
      ring.setAttribute("data-avatar-border", style.id);
      var face = document.createElement("span");
      face.className = "avatar-ring-face";
      swatchFace(face);
      ring.appendChild(face);
      swatch.appendChild(mini);
      swatch.appendChild(ring);
      var copy = document.createElement("span");
      copy.className = "avatar-border-copy";
      var title = document.createElement("span");
      title.className = "avatar-border-name";
      title.textContent = style.name;
      copy.appendChild(title);
      if (!style.unlocked && style.requirement) {
        var req = document.createElement("span");
        req.className = "avatar-border-req";
        req.textContent = style.requirement;
        copy.appendChild(req);
      }
      var progress = document.createElement("span");
      progress.className = "avatar-border-progress";
      progress.textContent = style.progress;
      copy.appendChild(progress);
      card.appendChild(swatch);
      card.appendChild(copy);
      grid.appendChild(card);
    });
  }

  function showSection(id) {
    var name = SECTIONS.indexOf(id) === -1 ? "profile" : id;
    SECTIONS.forEach(function (key) {
      var panel = document.getElementById("set-" + key);
      if (panel) panel.hidden = key !== name;
    });
    var links = document.querySelectorAll("[data-set]");
    Array.prototype.forEach.call(links, function (link) {
      if (link.getAttribute("data-set") === name) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }

  function sectionFromHash() {
    var hash = (location.hash || "").replace(/^#/, "");
    return SECTIONS.indexOf(hash) === -1 ? "profile" : hash;
  }

  function paintNotify() {
    ["journal", "market", "academy"].forEach(function (key) {
      var input = document.querySelector('[data-pref="' + key + '"]');
      if (input) input.checked = prefs[key] === true;
    });
    var badge = $("set-notify-badge");
    var enable = $("set-notify-enable");
    if (!badge) return;
    if (typeof Notification === "undefined") {
      badge.textContent = "This browser does not offer notifications";
      if (enable) enable.hidden = true;
      return;
    }
    if (Notification.permission === "granted") {
      badge.textContent = "Browser notifications are on";
      if (enable) enable.hidden = true;
    } else if (Notification.permission === "denied") {
      badge.textContent = "Browser notifications are blocked";
      if (enable) enable.hidden = true;
    } else {
      badge.textContent = "Browser notifications are off";
      if (enable) enable.hidden = false;
    }
  }

  function saveProfile(event) {
    if (event) event.preventDefault();
    var hello = window.TscHubHello;
    var name = $("set-name");
    var bio = $("set-bio");
    var status = $("set-status");
    var border = chosenBorder();
    if (hello && typeof hello.saveProfile === "function") {
      hello.saveProfile(name ? name.value : "", bio ? bio.value : "", { avatarBorder: border });
    }
    pendingBorder = border;
    if (status) status.textContent = "Saved in this browser" + (signedIn(currentUser) ? " and synced to your account." : ".");
    paintIdentity();
    paintBorders();
  }

  readPrefs();
  pendingBorder = resolvedBorder();
  showSection(sectionFromHash());
  fillForm();
  paintNotify();

  document.querySelectorAll("[data-set]").forEach(function (link) {
    link.addEventListener("click", function () {
      showSection(link.getAttribute("data-set"));
    });
  });
  window.addEventListener("hashchange", function () { showSection(sectionFromHash()); });

  var form = $("set-profile-form");
  if (form) form.addEventListener("submit", saveProfile);
  var bio = $("set-bio");
  if (bio) bio.addEventListener("input", function () {
    if (bio.value.length > 150) bio.value = bio.value.slice(0, 150);
    paintCount();
  });
  var grid = $("set-borders");
  if (grid) grid.addEventListener("click", function (event) {
    var card = event.target && event.target.closest ? event.target.closest(".avatar-border-card") : null;
    if (!card || card.disabled) return;
    pendingBorder = cleanBorder(card.getAttribute("data-border"));
    applyPreview(pendingBorder);
    var cards = grid.querySelectorAll(".avatar-border-card");
    for (var i = 0; i < cards.length; i++) {
      cards[i].setAttribute("aria-checked", cards[i].getAttribute("data-border") === pendingBorder ? "true" : "false");
    }
  });

  var login = $("set-login");
  if (login) login.addEventListener("click", function () {
    var header = document.querySelector(".nav-account .site-auth-login");
    if (header && !header.hidden) {
      header.click();
      return;
    }
    document.addEventListener("tsc-auth", function onAuth() {
      document.removeEventListener("tsc-auth", onAuth);
      var again = document.querySelector(".nav-account .site-auth-login");
      if (again && !again.hidden) again.click();
    });
  });
  var signOut = $("set-signout");
  if (signOut) signOut.addEventListener("click", function () {
    var native = document.getElementById("sign-out");
    if (native) { native.click(); return; }
    if (authClient && authClient.auth && authClient.auth.signOut) {
      Promise.resolve(authClient.auth.signOut()).catch(function () { /* the card updates when the session drops */ });
    }
  });

  document.querySelectorAll("[data-pref]").forEach(function (input) {
    input.addEventListener("change", function () {
      var key = input.getAttribute("data-pref");
      if (!Object.prototype.hasOwnProperty.call(prefs, key)) return;
      prefs[key] = input.checked === true;
      writePrefs();
    });
  });

  var enable = $("set-notify-enable");
  if (enable) enable.addEventListener("click", function () {
    if (typeof Notification === "undefined" || Notification.permission !== "default") return;
    Notification.requestPermission().then(function () { paintNotify(); }, function () { paintNotify(); });
  });

  var help = $("set-open-help");
  if (help) help.addEventListener("click", function () {
    if (typeof window.tscOpenHelp === "function") window.tscOpenHelp("key");
    else {
      var nav = document.getElementById("nav-help");
      if (nav) nav.click();
    }
  });

  var clearBtn = $("set-clear-local");
  if (clearBtn) clearBtn.addEventListener("click", function () {
    var ok = window.confirm("Clear TSC data stored in this browser? This removes the journal cache, profile, theme, and notification choices on this device. Your Discord sign-in stays until you sign out. Cloud copies are not deleted.");
    if (!ok) return;
    var keys = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i) || "";
        if (key.indexOf("tsc-") === 0) keys.push(key);
      }
      keys.forEach(function (key) { localStorage.removeItem(key); });
    } catch (err) { /* private mode has nothing to clear */ }
    prefs = { journal: false, market: false, academy: false };
    pendingBorder = "default";
    document.documentElement.setAttribute("data-theme", "light");
    document.documentElement.style.colorScheme = "light";
    document.documentElement.style.backgroundColor = "#f4f6f8";
    fillForm();
    paintNotify();
    var status = $("set-status");
    if (status) status.textContent = "Local TSC data cleared.";
  });

  document.addEventListener("tsc-auth", function (event) {
    var detail = event && event.detail ? event.detail : {};
    currentUser = detail.user || null;
    authClient = detail.client || authClient;
    if (document.activeElement !== $("set-name") && document.activeElement !== $("set-bio")) fillForm();
    else paintIdentity();
  });
  document.addEventListener("tsc-profile", function () {
    if (document.activeElement === $("set-name") || document.activeElement === $("set-bio")) {
      paintIdentity();
      return;
    }
    fillForm();
  });
})();
