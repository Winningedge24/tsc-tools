'use strict';

// OS-encrypted Saved Logins for Trading Workspace panels.
// Credentials are encrypted with Electron safeStorage (Windows DPAPI / macOS Keychain /
// Linux libsecret) in the main process. Only base64 ciphertext is written to disk, the
// decrypted values never cross IPC to the renderer, and broker pages only ever receive
// native insertText keystrokes into whichever field the user focused.
const fs = require('node:fs');
const path = require('node:path');

const UNAVAILABLE = 'OS credential encryption is unavailable on this device.';
const PASSWORD_CLIPBOARD_MS = 20000;
const MAX_ENTRIES = 256;
const MAX_PER_PLATFORM = 20;
const BOTH_TAB_DELAY_MS = 30;
const BOTH_PASSWORD_DELAY_MS = 40;

function sanitizeLoginKey(raw) {
  const cleaned = String(raw || '')
    .trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!cleaned || cleaned === '__proto__' || cleaned === 'constructor' || cleaned === 'prototype') return '';
  if (cleaned === 'topstep' || cleaned === 'topstepx') return 'topstepx';
  if (cleaned === 'tv' || cleaned === 'tradingview') return 'tradingview';
  if (cleaned === 'ninjatrader' || cleaned === 'ninja') return 'ninjatrader';
  return cleaned;
}

function maskUsername(username) {
  const s = String(username || '');
  if (!s) return '';
  const at = s.indexOf('@');
  if (at > 0) {
    const local = s.slice(0, at);
    const domain = s.slice(at + 1);
    const dot = domain.lastIndexOf('.');
    const tld = dot > 0 ? domain.slice(dot) : '';
    return local.slice(0, Math.min(2, local.length)) + '•••@' + (domain ? domain[0] : '') + '•••' + tld;
  }
  return s.slice(0, Math.min(2, s.length)) + '•••';
}

function createSavedLogins(options = {}) {
  const file = options.file;
  const safeStorage = options.safeStorage;
  const clipboard = options.clipboard;
  const getTypingTarget = typeof options.getTypingTarget === 'function' ? options.getTypingTarget : () => ({ error: 'Target panel is not open.' });
  const focusDelayMs = Number.isFinite(Number(options.focusDelayMs)) && options.focusDelayMs !== undefined
    ? Math.max(0, Math.min(500, Number(options.focusDelayMs))) : 35;
  const clipboardClearMs = Number.isFinite(Number(options.clipboardClearMs)) && options.clipboardClearMs !== undefined
    ? Math.max(0, Number(options.clipboardClearMs)) : PASSWORD_CLIPBOARD_MS;
  const setTimer = options.setTimeout || setTimeout;
  const clearTimer = options.clearTimeout || clearTimeout;
  let pendingClear = null; // { timer, value }

  function isAvailable() {
    try { return !!safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable() === true; }
    catch { return false; }
  }

  // Store layout (v2): entries[platformKey] = [{ id, label, accountLabel, username, password, updatedAt }]
  // where username/password are base64 safeStorage ciphertext. Legacy v1 files stored one
  // object per platformKey ({ label, username, password, updatedAt }); those are read as a
  // 1-item array (id "legacy") and rewritten as arrays on the next save/delete.
  let idCounter = 0;
  function newId() {
    idCounter = (idCounter + 1) % 1000000;
    return 'lg-' + Date.now().toString(36) + '-' + idCounter.toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function sanitizeEntryId(raw) {
    return typeof raw === 'string' ? raw.trim().slice(0, 64) : '';
  }
  function cleanAccountLabel(raw) {
    return typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 40) : '';
  }
  function normalizeEntry(v, fallbackId) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const username = typeof v.username === 'string' ? v.username : '';
    const password = typeof v.password === 'string' ? v.password : '';
    if (!username && !password) return null;
    return {
      id: typeof v.id === 'string' && v.id.trim() ? v.id.trim().slice(0, 64) : fallbackId,
      label: typeof v.label === 'string' ? v.label.slice(0, 80) : '',
      accountLabel: cleanAccountLabel(v.accountLabel),
      username,
      password,
      updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : null,
      // Login-page auto-fill opt-in. Legacy v1/v2 entries without the flag stay off.
      autoFill: v.autoFill === true
    };
  }

  function readStore() {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const entries = data && typeof data === 'object' && data.entries && typeof data.entries === 'object' ? data.entries : {};
      const out = Object.create(null);
      for (const [k, v] of Object.entries(entries)) {
        const key = sanitizeLoginKey(k);
        if (!key || !v || typeof v !== 'object') continue;
        const list = [];
        const seen = new Set();
        const raw = Array.isArray(v) ? v : [v];
        raw.forEach((item, i) => {
          const e = normalizeEntry(item, Array.isArray(v) ? ('entry-' + (i + 1)) : 'legacy');
          if (!e) return;
          while (seen.has(e.id)) e.id = e.id.slice(0, 56) + '-' + (i + 1);
          seen.add(e.id);
          list.push(e);
        });
        if (!list.length) continue;
        out[key] = (out[key] || []).concat(list);
      }
      // Invariant: at most one auto-fill account per platform (keep the first if a file was edited).
      for (const list of Object.values(out)) {
        let seenAuto = false;
        for (const e of list) {
          if (!e.autoFill) continue;
          if (seenAuto) e.autoFill = false;
          seenAuto = true;
        }
      }
      return out;
    } catch { return Object.create(null); }
  }

  function writeStore(entries) {
    const dir = path.dirname(file);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
    const payload = JSON.stringify({ version: 2, entries }, null, 2);
    try {
      fs.writeFileSync(tmp, payload, { mode: 0o600 });
      try { fs.chmodSync(tmp, 0o600); } catch {}
      fs.renameSync(tmp, file);
      try { fs.chmodSync(file, 0o600); } catch {}
    } catch (err) {
      try { fs.unlinkSync(tmp); } catch {}
      throw err;
    }
  }

  function encrypt(value) {
    return Buffer.from(safeStorage.encryptString(String(value))).toString('base64');
  }
  function decrypt(b64) {
    return safeStorage.decryptString(Buffer.from(String(b64), 'base64'));
  }

  function totalEntries(store) {
    return Object.values(store).reduce((n, list) => n + list.length, 0);
  }

  function describe(platformKey, e, canDecrypt) {
    let hint = '';
    if (canDecrypt && e.username) {
      try { hint = maskUsername(decrypt(e.username)); } catch { hint = ''; }
    }
    return {
      id: e.id,
      platformKey,
      label: e.label || platformKey,
      accountLabel: e.accountLabel || '',
      usernameHint: hint,
      hasUsername: !!e.username,
      hasPassword: !!e.password,
      updatedAt: e.updatedAt,
      autoFill: e.autoFill === true
    };
  }

  function list() {
    const store = readStore();
    const canDecrypt = isAvailable();
    const out = [];
    for (const platformKey of Object.keys(store)) {
      for (const e of store[platformKey]) out.push(describe(platformKey, e, canDecrypt));
    }
    return out;
  }

  // At most one auto-fill account per platform so multi-account panels never guess.
  function clearOtherAutoFill(listFor, keepId) {
    for (const e of listFor) if (e.id !== keepId) e.autoFill = false;
  }

  // save({ id?, platformKey, label, accountLabel?, username, password, autoFill? })
  // - id omitted: adds a new account for that platform.
  // - id given: updates that account in place.
  function save(input) {
    if (!isAvailable()) return { ok: false, error: UNAVAILABLE };
    const src = input && typeof input === 'object' ? input : {};
    const platformKey = sanitizeLoginKey(src.platformKey);
    if (!platformKey) return { ok: false, error: 'Choose a platform.' };
    const username = typeof src.username === 'string' ? src.username.trim() : '';
    const password = typeof src.password === 'string' ? src.password : '';
    if (!username && !password) return { ok: false, error: 'Enter an email/username or password to save.' };
    if (username.length > 320 || password.length > 512) return { ok: false, error: 'That login is too long to save.' };
    const label = typeof src.label === 'string' && src.label.trim() ? src.label.trim().slice(0, 80) : platformKey;
    const accountLabel = cleanAccountLabel(src.accountLabel);
    const wantId = sanitizeEntryId(src.id);
    const autoFillGiven = typeof src.autoFill === 'boolean';
    let savedId = '';
    try {
      const store = readStore();
      const listFor = store[platformKey] || [];
      if (wantId) {
        const idx = listFor.findIndex(e => e.id === wantId);
        if (idx === -1) return { ok: false, error: 'That saved login no longer exists.' };
        listFor[idx] = {
          id: wantId,
          label,
          accountLabel: src.accountLabel === undefined ? listFor[idx].accountLabel : accountLabel,
          username: username ? encrypt(username) : '',
          password: password ? encrypt(password) : '',
          updatedAt: new Date().toISOString(),
          autoFill: autoFillGiven ? src.autoFill : listFor[idx].autoFill === true
        };
        if (listFor[idx].autoFill) clearOtherAutoFill(listFor, wantId);
        savedId = wantId;
      } else {
        if (totalEntries(store) >= MAX_ENTRIES) return { ok: false, error: 'Too many saved logins.' };
        if (listFor.length >= MAX_PER_PLATFORM) return { ok: false, error: 'Too many saved logins for this platform.' };
        savedId = newId();
        listFor.push({
          id: savedId,
          label,
          accountLabel,
          username: username ? encrypt(username) : '',
          password: password ? encrypt(password) : '',
          updatedAt: new Date().toISOString(),
          autoFill: autoFillGiven ? src.autoFill : false
        });
        if (listFor[listFor.length - 1].autoFill) clearOtherAutoFill(listFor, savedId);
      }
      store[platformKey] = listFor;
      writeStore(store);
    } catch {
      return { ok: false, error: 'Could not save the encrypted login.' };
    }
    return { ok: true, entry: list().find(e => e.platformKey === platformKey && e.id === savedId) || null };
  }

  // remove(platformKey, entryId): deletes that account; entryId omitted deletes the platform's first account.
  function remove(platformKey, entryId) {
    const key = sanitizeLoginKey(platformKey);
    if (!key) return { ok: false, error: 'Choose a platform.' };
    const store = readStore();
    const listFor = Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    if (!listFor || !listFor.length) return { ok: true, removed: false };
    const wantId = sanitizeEntryId(entryId);
    const idx = wantId ? listFor.findIndex(e => e.id === wantId) : 0;
    if (idx === -1) return { ok: true, removed: false };
    listFor.splice(idx, 1);
    if (!listFor.length) delete store[key];
    try { writeStore(store); } catch { return { ok: false, error: 'Could not delete the saved login.' }; }
    return { ok: true, removed: true };
  }

  // setAutoFill(platformKey, entryId, enabled): toggles login-page auto-fill for one saved
  // account. Enabling it turns it off for every other account on the same platform.
  // Returns the masked list only (never decrypted values).
  function setAutoFill(platformKey, entryId, enabled) {
    const key = sanitizeLoginKey(platformKey);
    if (!key) return { ok: false, error: 'Choose a platform.' };
    const wantId = sanitizeEntryId(entryId);
    if (!wantId) return { ok: false, error: 'Choose a saved login.' };
    const store = readStore();
    const listFor = Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
    const entry = listFor && listFor.find(e => e.id === wantId);
    if (!entry) return { ok: false, error: 'That saved login no longer exists.' };
    const on = enabled === true;
    if (on && (!entry.username || !entry.password)) {
      return { ok: false, error: 'Auto-fill needs both an email/username and a password saved.' };
    }
    entry.autoFill = on;
    if (on) clearOtherAutoFill(listFor, wantId);
    try { writeStore(store); } catch { return { ok: false, error: 'Could not update auto-fill.' }; }
    return { ok: true, platformKey: key, id: wantId, autoFill: on, entries: list() };
  }

  // Internal main-process only: decrypted credentials of the platform's auto-fill account.
  // NEVER expose this over IPC. Returns null when no account opted in or decryption fails.
  function getAutoFillCredentials(platformKey) {
    const key = sanitizeLoginKey(platformKey);
    if (!key || !isAvailable()) return null;
    const listFor = readStore()[key];
    const entry = listFor && listFor.find(e => e.autoFill === true);
    if (!entry || !entry.username || !entry.password) return null;
    try {
      return { id: entry.id, platformKey: key, username: decrypt(entry.username), password: decrypt(entry.password) };
    } catch { return null; }
  }

  // Cheap check (no decryption) used to skip probing panels without an auto-fill account.
  function hasAutoFill(platformKey) {
    const key = sanitizeLoginKey(platformKey);
    const listFor = key ? readStore()[key] : null;
    return !!(listFor && listFor.some(e => e.autoFill === true && e.username && e.password));
  }

  function pickEntry(platformKey, entryId) {
    const key = sanitizeLoginKey(platformKey);
    const listFor = key ? readStore()[key] : null;
    if (!listFor || !listFor.length) return { error: 'No saved login for this platform.' };
    const wantId = sanitizeEntryId(entryId);
    const entry = wantId ? listFor.find(e => e.id === wantId) : listFor[0];
    if (!entry) return { error: 'That saved login no longer exists.' };
    return { entry, platformKey: key };
  }

  function decryptField(entry, field) {
    const blob = entry[field];
    if (typeof blob !== 'string' || !blob) return { error: field === 'password' ? 'No password saved for this login.' : 'No email saved for this login.' };
    try { return { value: decrypt(blob) }; }
    catch { return { error: 'Could not decrypt the saved login.' }; }
  }

  function readField(platformKey, field, entryId) {
    if (field !== 'username' && field !== 'password' && field !== 'both') return { error: 'Choose email or password.' };
    if (!isAvailable()) return { error: UNAVAILABLE };
    const picked = pickEntry(platformKey, entryId);
    if (picked.error) return picked;
    if (field === 'both') {
      const u = decryptField(picked.entry, 'username');
      if (u.error) return u;
      const p = decryptField(picked.entry, 'password');
      if (p.error) return p;
      return { username: u.value, password: p.value, platformKey: picked.platformKey, id: picked.entry.id };
    }
    const got = decryptField(picked.entry, field);
    if (got.error) return got;
    return { value: got.value, platformKey: picked.platformKey, id: picked.entry.id };
  }

  function cancelPendingClear() {
    if (pendingClear) {
      try { clearTimer(pendingClear.timer); } catch {}
      pendingClear = null;
    }
  }

  function scheduleClear(value) {
    cancelPendingClear();
    const entry = { value, timer: null };
    entry.timer = setTimer(() => {
      if (pendingClear !== entry) return;
      pendingClear = null;
      try { if (clipboard.readText() === entry.value) clipboard.writeText(''); } catch {}
    }, clipboardClearMs);
    if (entry.timer && typeof entry.timer.unref === 'function') entry.timer.unref();
    pendingClear = entry;
  }

  function copyField(platformKey, field, entryId) {
    const got = readField(platformKey, field, entryId);
    if (got.error) return { ok: false, error: got.error };
    try { clipboard.writeText(got.value); } catch { return { ok: false, error: 'Could not copy to the clipboard.' }; }
    if (field === 'password') scheduleClear(got.value);
    else cancelPendingClear();
    return { ok: true, field, platformKey: got.platformKey, id: got.id, clearsInMs: field === 'password' ? clipboardClearMs : 0 };
  }

  const wait = ms => ms > 0 ? new Promise(resolve => setTimer(resolve, ms)) : Promise.resolve();

  function sendTabKey(wc) {
    if (typeof wc.sendInputEvent !== 'function') throw new Error('no native input');
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
  }

  async function typeField(tabId, platformKey, field, entryId) {
    if (typeof tabId !== 'string' || !tabId) return { ok: false, error: 'Choose a target panel.' };
    const got = readField(platformKey, field, entryId);
    if (got.error) return { ok: false, error: got.error };
    const lookup = () => {
      const t = getTypingTarget(tabId) || { error: 'Target panel is not open.' };
      if (t.error) return t;
      if (t.platformKey && sanitizeLoginKey(t.platformKey) !== got.platformKey) return { error: 'That saved login belongs to a different platform.' };
      if (!t.wc || t.wc.isDestroyed() || typeof t.wc.insertText !== 'function') return { error: 'Typing into the target panel is unavailable.' };
      return t;
    };
    let target = lookup();
    if (target.error) return { ok: false, error: target.error };
    if (field === 'both' && typeof target.wc.sendInputEvent !== 'function') return { ok: false, error: 'Typing into the target panel is unavailable.' };
    try {
      const host = target.window;
      if (host && !host.isDestroyed()) {
        if (typeof host.isMinimized === 'function' && host.isMinimized() && typeof host.restore === 'function') host.restore();
        if (typeof host.focus === 'function') host.focus();
      }
      if (typeof target.wc.focus === 'function') target.wc.focus();
      await wait(focusDelayMs);
      target = lookup();
      if (target.error) return { ok: false, error: target.error };
      // Native text insertion into the field the user focused inside the site (no JS/DOM injection).
      if (field === 'both') {
        // Email -> native Tab (moves focus to the password box on normal login forms) -> Password.
        await target.wc.insertText(got.username);
        await wait(BOTH_TAB_DELAY_MS);
        target = lookup();
        if (target.error) return { ok: false, error: target.error };
        sendTabKey(target.wc);
        await wait(BOTH_PASSWORD_DELAY_MS);
        target = lookup();
        if (target.error) return { ok: false, error: target.error };
        await target.wc.insertText(got.password);
      } else {
        await target.wc.insertText(got.value);
      }
    } catch {
      return { ok: false, error: 'Could not type into the target panel.' };
    }
    return { ok: true, tabId, field, platformKey: got.platformKey, id: got.id };
  }

  function dispose() { cancelPendingClear(); }

  return { isAvailable, list, save, remove, setAutoFill, getAutoFillCredentials, hasAutoFill, copyField, typeField, dispose };
}

module.exports = { createSavedLogins, sanitizeLoginKey, maskUsername, UNAVAILABLE, PASSWORD_CLIPBOARD_MS };
