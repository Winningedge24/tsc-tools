/* Browser half of optional Discord sync. Does nothing when the
   public config is empty, so the journal stays local-only. */
(function () {
  "use strict";

  if (typeof window === "undefined" || !window.TscJournal || !window.TscJournalSync) return;
  var sync = window.TscJournalSync;
  var api = window.TscJournal;
  var doc = document;
  var config = sync.resolveConfig(window.TSC_SUPABASE || {});
  var client = null;
  var sessionUser = null;
  var userId = null;
  var lastRows = [];
  var lastSettings = sync.emptySettings();
  var pushTimer = null;
  var pullTimer = null;
  var queue = Promise.resolve();
  var localNotice = doc.getElementById("local-notice");
  var localNoticeDefault = localNotice ? localNotice.textContent : "";

  function generalActive() { return doc.documentElement.dataset.journalAccount !== undefined ? doc.documentElement.dataset.journalAccount === "general" : true; }
  function updateScope() {
    if (localNotice) {
      localNotice.textContent = !generalActive()
        ? "This journal is saved only on this device. Export a separate JSON backup to keep a copy. General journal sync is unaffected."
        : sessionUser ? "General is saved in this browser and synced to your signed-in Discord account. Export a JSON backup to keep a copy." : localNoticeDefault;
    }
    var status = statusNode();
    if (status) status.hidden = !generalActive();
    var notice = noticeNode();
    if (notice) notice.hidden = !generalActive() || !notice.textContent;
  }
  doc.addEventListener("tsc-journal-account-changed", updateScope);
  function noticeNode() { return doc.getElementById("sync-notice"); }
  function statusNode() { return doc.getElementById("sync-status"); }

  function setNotice(text) {
    var node = noticeNode();
    if (!node) return;
    if (!text) {
      node.hidden = true;
      node.textContent = "";
      return;
    }
    node.hidden = !generalActive();
    node.textContent = text;
  }

  function setStatus(text, kind) {
    var node = statusNode();
    if (!node) return;
    node.textContent = text || "";
    node.className = kind === "ok" ? "sync-ok" : kind === "wait" ? "sync-wait" : kind === "bad" ? "sync-bad" : "";
  }

  function showAuthProblem(error) {
    var friendly = sync.friendlyAuthError(error);
    if (friendly) {
      setStatus("", "");
      setNotice(friendly);
      return;
    }
    showFailure(error, typeof navigator === "undefined" ? true : navigator.onLine !== false);
  }

  function showFailure(error, online) {
    var classified = sync.classifySyncFailure(error, online);
    var kind = classified.status === sync.STATUS.error ? "bad" : "wait";
    setStatus(classified.status, kind);
    setNotice(classified.notice);
  }

  updateScope();
  if (!config.enabled) {
    if ((window.TSC_SUPABASE || {}).SUPABASE_ANON_KEY && sync.resolveConfig(window.TSC_SUPABASE).reason === "service-role") {
      setNotice("This page is configured with a service-role key. Remove it and paste the anon key. The journal stays in this browser.");
    }
    return;
  }

  var bar = doc.getElementById("account-bar");
  var signInButton = doc.getElementById("sign-in-discord");
  var signedIn = doc.getElementById("account-signed");
  var menuButton = doc.getElementById("account-menu-btn");
  var menu = doc.getElementById("account-menu");
  var privacy = doc.getElementById("privacy-note");
  if (bar) bar.hidden = false;
  if (signInButton) signInButton.hidden = false;
  if (privacy) privacy.hidden = false;
  var returnNotice = sync.friendlyAuthError({
    message: decodeURIComponent(String(window.location.search || "") + " " + String(window.location.hash || ""))
  });
  if (returnNotice) setNotice(returnNotice);

  function closeMenu() {
    if (menu) menu.hidden = true;
    if (menuButton) menuButton.setAttribute("aria-expanded", "false");
  }

  function restoreNotice() {
    updateScope();
  }

  function showSignedOut() {
    sessionUser = null;
    userId = null;
    if (signInButton) signInButton.hidden = false;
    if (signedIn) signedIn.hidden = true;
    closeMenu();
    setStatus("", "");
    restoreNotice();
  }

  function showSignedIn(user) {
    sessionUser = user;
    userId = user && user.id ? user.id : null;
    if (signInButton) signInButton.hidden = true;
    if (signedIn) signedIn.hidden = false;
    var profile = sync.discordProfile(user);
    var name = doc.getElementById("account-name");
    if (name) name.textContent = profile.name;
    var avatar = doc.getElementById("account-avatar");
    if (avatar) {
      if (profile.avatar) {
        avatar.hidden = false;
        avatar.src = profile.avatar;
        avatar.alt = "";
      } else {
        avatar.removeAttribute("src");
        avatar.hidden = true;
      }
    }
    updateScope();
  }

  function parseJson(key) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (err) {
      return null;
    }
  }

  function readJournal() {
    var data = api.readCached(api.STORAGE_KEY);
    if (!data) return null;
    var result = api.validateImport(data);
    return result.ok ? result.journal : null;
  }

  function readSettings() {
    var settings = sync.settingsFromStorage(parseJson(api.CSV_MAP_KEY), parseJson(sync.SETTINGS_KEY));
    if (settings.startingBalance == null) {
      try {
        var raw = window.localStorage.getItem("tsc-journal-balance-v1");
        if (raw != null && raw !== "") settings.startingBalance = Number(raw);
      } catch (err) { /* ignore */ }
    }
    return sync.normalizeSettings(settings);
  }

  function writeSettings(settings) {
    var clean = sync.normalizeSettings(settings);
    window.localStorage.setItem(sync.SETTINGS_KEY, JSON.stringify(clean));
    window.localStorage.setItem(api.CSV_MAP_KEY, JSON.stringify(clean.mappingPresets || {}));
    if (clean.startingBalance != null) {
      try { window.localStorage.setItem("tsc-journal-balance-v1", String(clean.startingBalance)); }
      catch (err) { /* ignore */ }
      var input = doc.getElementById("start-balance");
      if (input && generalActive()) input.value = String(clean.startingBalance);
    }
  }

  function readHold() {
    var hold = parseJson(sync.HOLD_KEY);
    if (!hold || hold.userId !== userId || !hold.blocks) return null;
    return hold;
  }

  function writeHold(blocks) {
    var keys = blocks ? Object.keys(blocks) : [];
    if (!userId || !keys.length) {
      window.localStorage.removeItem(sync.HOLD_KEY);
      return;
    }
    window.localStorage.setItem(sync.HOLD_KEY, JSON.stringify({ userId: userId, blocks: blocks }));
  }

  function locked() {
    return generalActive() ? doc.documentElement.getAttribute("data-journal-locked") === "1" : !readJournal();
  }

  function applyJournal(journal) {
    doc.dispatchEvent(new CustomEvent("tsc-journal-apply", { detail: { journal: journal } }));
  }

  function rememberPushed(changes, settings) {
    (changes || []).forEach(function (change) {
      var next = {
        kind: change.kind,
        id: change.id,
        payload: change.payload,
        updatedAt: change.updatedAt,
        deleted: change.deleted === true
      };
      var found = false;
      lastRows.forEach(function (row, index) {
        if (!found && row.kind === change.kind && row.id === change.id) {
          lastRows[index] = next;
          found = true;
        }
      });
      if (!found) lastRows.push(next);
    });
    if (settings) lastSettings = sync.normalizeSettings(settings);
  }

  function clearHeld(changes, settings) {
    var hold = readHold();
    if (!hold) return;
    (changes || []).forEach(function (change) { delete hold.blocks[change.kind + ":" + change.id]; });
    if (settings) delete hold.blocks["settings:" + sync.SETTINGS_ID];
    writeHold(hold.blocks);
  }

  function enqueue(task) {
    queue = queue.then(task, task);
    return queue;
  }

  function loadLibrary() {
    if (window.TSC_SUPABASE_MOCK && window.TSC_SUPABASE_MOCK.auth) return Promise.resolve(null);
    if (window.supabase && typeof window.supabase.createClient === "function") return Promise.resolve(window.supabase);
    return new Promise(function (resolve, reject) {
      var existing = doc.querySelector("script[data-supabase-js]");
      if (existing) {
        existing.addEventListener("load", function () { resolve(window.supabase); });
        existing.addEventListener("error", function () { reject(new Error("Failed to fetch Supabase library")); });
        return;
      }
      var script = doc.createElement("script");
      script.src = sync.SUPABASE_UMD_URL;
      script.integrity = sync.SUPABASE_UMD_SRI;
      script.crossOrigin = "anonymous";
      script.setAttribute("data-supabase-js", "1");
      script.onload = function () {
        if (window.supabase && typeof window.supabase.createClient === "function") resolve(window.supabase);
        else reject(new Error("Failed to fetch Supabase library"));
      };
      script.onerror = function () { reject(new Error("Failed to fetch Supabase library")); };
      doc.head.appendChild(script);
    });
  }

  function ensureClient() {
    if (window.TSC_SUPABASE_MOCK && window.TSC_SUPABASE_MOCK.auth) {
      client = window.TSC_SUPABASE_MOCK;
      return Promise.resolve(client);
    }
    if (client) return Promise.resolve(client);
    return loadLibrary().then(function (lib) {
      client = lib.createClient(config.url, config.anonKey, sync.clientOptions());
      return client;
    });
  }

  function reconcile(session) {
    if (!session || !session.user) {
      showSignedOut();
      return Promise.resolve();
    }
    showSignedIn(session.user);
    if (locked()) {
      setStatus(sync.STATUS.error, "bad");
      setNotice("This browser's saved journal could not be read, so it was not synced.");
      return Promise.resolve();
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      showFailure({ message: "offline" }, false);
      return Promise.resolve();
    }
    setStatus("Syncing…", "wait");
    setNotice("");
    return sync.pullAll(client).then(function (pulled) {
      if (!sessionUser || sessionUser.id !== session.user.id) return null;
      var local = readJournal();
      if (!local) {
        setStatus(sync.STATUS.error, "bad");
        setNotice("This browser's saved journal could not be read, so it was not synced.");
        return null;
      }
      var merged = sync.mergeJournal(local, pulled.rows, readSettings(), pulled.settings, new Date().toISOString());
      if (!merged.ok) {
        setStatus(sync.STATUS.error, "bad");
        setNotice("Cloud data could not be merged, so this browser was left as it is.");
        return null;
      }
      lastRows = pulled.rows || [];
      lastSettings = sync.normalizeSettings(pulled.settings);
      applyJournal(merged.journal);
      writeSettings(merged.settings);
      var hold = readHold();
      var blocks = hold ? hold.blocks : null;
      var changes = sync.withoutHeld(merged.changes, blocks);
      var settingsChange = merged.settingsChange && sync.holdAllowsSettings(blocks, merged.settingsChange) ? merged.settingsChange : null;
      var skippedNote = merged.skipped.length
        ? " Some cloud rows could not be read and were left on the server."
        : "";
      if (!changes.length && !settingsChange) {
        setStatus(sync.STATUS.synced, "ok");
        setNotice(skippedNote ? skippedNote.trim() : "");
        return null;
      }
      return sync.pushChanges(client, userId, changes, settingsChange).then(function () {
        rememberPushed(changes, settingsChange);
        clearHeld(changes, settingsChange);
        setStatus(sync.STATUS.synced, "ok");
        setNotice(skippedNote ? "Synced. " + skippedNote.trim() : "");
      });
    }).catch(function (error) {
      showFailure(error, typeof navigator === "undefined" ? true : navigator.onLine !== false);
    });
  }

  function pushNow() {
    if (!client || !userId || locked()) return Promise.resolve();
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      showFailure({ message: "offline" }, false);
      return Promise.resolve();
    }
    var local = readJournal();
    if (!local) return Promise.resolve();
    var settings = readSettings();
    var compared = sync.mergeSettings(settings, lastSettings, new Date().toISOString());
    var blocks = (readHold() || {}).blocks;
    var changes = sync.withoutHeld(sync.changesSince(local, lastRows), blocks);
    var settingsChange = compared.changed && sync.holdAllowsSettings(blocks, compared.settings) ? compared.settings : null;
    if (settingsChange) writeSettings(settingsChange);
    if (!changes.length && !settingsChange) {
      setStatus(sync.STATUS.synced, "ok");
      return Promise.resolve();
    }
    setStatus("Syncing…", "wait");
    return sync.pushChanges(client, userId, changes, settingsChange).then(function () {
      rememberPushed(changes, settingsChange);
      clearHeld(changes, settingsChange);
      setStatus(sync.STATUS.synced, "ok");
      setNotice("");
    }).catch(function (error) {
      showFailure(error, typeof navigator === "undefined" ? true : navigator.onLine !== false);
    });
  }

  function schedulePush() {
    if (!userId) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      pushTimer = null;
      enqueue(pushNow);
    }, sync.DEBOUNCE_MS);
  }

  function schedulePull() {
    if (!userId || !sessionUser) return;
    if (pullTimer) clearTimeout(pullTimer);
    pullTimer = setTimeout(function () {
      pullTimer = null;
      enqueue(function () { return reconcile({ user: sessionUser }); });
    }, 400);
  }

  function openDialog(id) {
    var dialog = doc.getElementById(id);
    if (dialog && dialog.showModal) dialog.showModal();
  }

  function closeDialog(id, value) {
    var dialog = doc.getElementById(id);
    if (dialog && dialog.close) dialog.close(value || "cancel");
  }

  if (signInButton) {
    signInButton.addEventListener("click", function () {
      setNotice("");
      ensureClient().then(function (ready) {
        var redirectTo = sync.journalRedirectUrl(window.location);
        return ready.auth.signInWithOAuth(sync.discordSignInOptions(redirectTo));
      }).then(function (result) {
        if (result && result.error) showAuthProblem(result.error);
      }).catch(function (error) {
        showAuthProblem(error);
      });
    });
  }

  if (menuButton && menu) {
    menuButton.addEventListener("click", function () {
      var open = menu.hidden;
      menu.hidden = !open;
      menuButton.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  doc.addEventListener("click", function (event) {
    if (!menu || menu.hidden) return;
    if (event.target.closest && event.target.closest("#account-signed")) return;
    closeMenu();
  });
  doc.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeMenu();
  });

  var deleteButton = doc.getElementById("delete-cloud");
  if (deleteButton) {
    deleteButton.addEventListener("click", function () {
      closeMenu();
      openDialog("cloud-delete-dialog");
    });
  }
  var deleteCancel = doc.getElementById("cloud-delete-cancel");
  if (deleteCancel) deleteCancel.addEventListener("click", function () { closeDialog("cloud-delete-dialog", "cancel"); });
  var deleteConfirm = doc.getElementById("cloud-delete-confirm");
  if (deleteConfirm) {
    deleteConfirm.addEventListener("click", function () {
      closeDialog("cloud-delete-dialog", "ok");
      if (!client || !userId) return;
      enqueue(function () {
        return sync.deleteCloud(client, userId).then(function () {
          var local = readJournal() || api.emptyJournal();
          writeHold(sync.holdFromJournal(local, readSettings()));
          lastRows = [];
          lastSettings = sync.emptySettings();
          setStatus(sync.STATUS.synced, "ok");
          setNotice("Cloud data for this Discord account was deleted. This browser still has the journal. Another signed-in device can upload its copy again. Unchanged entries here are not uploaded until you edit them.");
        }).catch(function (error) {
          showFailure(error, typeof navigator === "undefined" ? true : navigator.onLine !== false);
        });
      });
    });
  }

  var avatar = doc.getElementById("account-avatar");
  if (avatar) avatar.addEventListener("error", function () { avatar.hidden = true; });

  var signOutButton = doc.getElementById("sign-out");
  if (signOutButton) {
    signOutButton.addEventListener("click", function () {
      closeMenu();
      openDialog("signout-dialog");
    });
  }
  function finishSignOut(clearLocal) {
    closeDialog("signout-dialog", clearLocal ? "clear" : "keep");
    var ready = client ? Promise.resolve(client) : Promise.resolve(null);
    enqueue(function () {
      return ready.then(function (readyClient) {
        var request = readyClient && readyClient.auth && readyClient.auth.signOut ? readyClient.auth.signOut() : null;
        return Promise.resolve(request).then(function (result) {
          if (result && result.error) throw result.error;
          if (clearLocal) {
            try {
              window.localStorage.removeItem(api.STORAGE_KEY);
              window.localStorage.removeItem("tsc-journal-balance-v1");
              window.localStorage.removeItem(api.CSV_MAP_KEY);
              window.localStorage.removeItem(sync.SETTINGS_KEY);
              window.localStorage.removeItem(sync.HOLD_KEY);
            } catch (err) { /* ignore */ }
            applyJournal(api.emptyJournal());
          }
          lastRows = [];
          lastSettings = sync.emptySettings();
          showSignedOut();
          setNotice(clearLocal
            ? "Signed out. General was cleared on this device. Other local journals and the cloud copy are unchanged."
            : "Signed out. All local journals were kept.");
        });
      }).catch(function (error) {
        showFailure(error, true);
      });
    });
  }
  var keepButton = doc.getElementById("signout-keep");
  var clearButton = doc.getElementById("signout-clear");
  var signOutCancel = doc.getElementById("signout-cancel");
  if (keepButton) keepButton.addEventListener("click", function () { finishSignOut(false); });
  if (clearButton) clearButton.addEventListener("click", function () { finishSignOut(true); });
  if (signOutCancel) signOutCancel.addEventListener("click", function () { closeDialog("signout-dialog", "cancel"); });

  doc.addEventListener("tsc-journal-saved", schedulePush);
  doc.addEventListener("tsc-journal-settings-saved", function () {
    if (!userId) return;
    var touched = sync.touchSettings(readSettings(), readSettings().mappingPresets, new Date().toISOString());
    try { writeSettings(touched); } catch (err) { /* ignore */ }
    schedulePush();
  });
  doc.addEventListener("visibilitychange", function () {
    if (doc.visibilityState === "visible") schedulePull();
  });
  window.addEventListener("focus", schedulePull);
  window.addEventListener("online", schedulePull);
  window.addEventListener("offline", function () { showFailure({ message: "offline" }, false); });

  var sawSession = false;
  function cloudReady() {
    var pending = window.TSC_CLOUD_CLIENT_PROMISE;
    if (pending && pending.start) pending = pending.start();
    if (pending && pending.then) {
      return pending.then(function (ready) {
        if (ready && ready.client) {
          client = ready.client;
          return ready;
        }
        return ensureClient().then(function (own) { return { client: own, sessionPromise: null }; });
      });
    }
    return ensureClient().then(function (own) { return { client: own, sessionPromise: null }; });
  }
  function beginSync() {
    cloudReady().then(function (ready) {
      var authClient = ready.client;
      authClient.auth.onAuthStateChange(function (event, session) {
        sawSession = true;
        if (event === "TOKEN_REFRESHED") return;
        if (!session || event === "SIGNED_OUT") {
          showSignedOut();
          return;
        }
        enqueue(function () { return reconcile(session); });
      });
      return Promise.resolve(ready.sessionPromise || authClient.auth.getSession()).then(function (result) {
        if (sawSession) return;
        var session = result && result.data ? result.data.session : null;
        if (!session) {
          showSignedOut();
          return;
        }
        enqueue(function () { return reconcile(session); });
      });
    }).catch(function (error) {
      showSignedOut();
      showFailure(error, typeof navigator === "undefined" ? true : navigator.onLine !== false);
    });
  }
  var afterPaint = window.requestAnimationFrame || function (fn) { setTimeout(fn, 16); };
  afterPaint(function () { setTimeout(beginSync, 0); });
})();
