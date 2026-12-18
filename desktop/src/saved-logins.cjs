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
const MAX_ENTRIES = 64;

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

  function readStore() {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      const entries = data && typeof data === 'object' && data.entries && typeof data.entries === 'object' ? data.entries : {};
      const out = Object.create(null);
      for (const [k, v] of Object.entries(entries)) {
        const key = sanitizeLoginKey(k);
        if (key && v && typeof v === 'object') out[key] = v;
      }
      return out;
    } catch { return Object.create(null); }
  }

  function writeStore(entries) {
    const dir = path.dirname(file);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.' + process.pid + '.' + Date.now() + '.tmp';
    const payload = JSON.stringify({ version: 1, entries }, null, 2);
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

  function list() {
    const entries = readStore();
    const canDecrypt = isAvailable();
    return Object.keys(entries).map(platformKey => {
      const e = entries[platformKey];
      let hint = '';
      if (canDecrypt && typeof e.username === 'string' && e.username) {
        try { hint = maskUsername(decrypt(e.username)); } catch { hint = ''; }
      }
      return {
        platformKey,
        label: typeof e.label === 'string' ? e.label.slice(0, 80) : platformKey,
        usernameHint: hint,
        hasUsername: typeof e.username === 'string' && !!e.username,
        hasPassword: typeof e.password === 'string' && !!e.password,
        updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : null
      };
    });
  }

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
    try {
      const entries = readStore();
      if (!entries[platformKey] && Object.keys(entries).length >= MAX_ENTRIES) return { ok: false, error: 'Too many saved logins.' };
      entries[platformKey] = {
        label,
        username: username ? encrypt(username) : '',
        password: password ? encrypt(password) : '',
        updatedAt: new Date().toISOString()
      };
      writeStore(entries);
    } catch {
      return { ok: false, error: 'Could not save the encrypted login.' };
    }
    return { ok: true, entry: list().find(e => e.platformKey === platformKey) || null };
  }

  function remove(platformKey) {
    const key = sanitizeLoginKey(platformKey);
    if (!key) return { ok: false, error: 'Choose a platform.' };
    const entries = readStore();
    if (!Object.prototype.hasOwnProperty.call(entries, key)) return { ok: true, removed: false };
    delete entries[key];
    try { writeStore(entries); } catch { return { ok: false, error: 'Could not delete the saved login.' }; }
    return { ok: true, removed: true };
  }

  function readField(platformKey, field) {
    if (field !== 'username' && field !== 'password') return { error: 'Choose email or password.' };
    if (!isAvailable()) return { error: UNAVAILABLE };
    const key = sanitizeLoginKey(platformKey);
    const entry = key ? readStore()[key] : null;
    if (!entry) return { error: 'No saved login for this platform.' };
    const blob = entry[field];
    if (typeof blob !== 'string' || !blob) return { error: field === 'password' ? 'No password saved for this platform.' : 'No email saved for this platform.' };
    try { return { value: decrypt(blob), platformKey: key }; }
    catch { return { error: 'Could not decrypt the saved login.' }; }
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

  function copyField(platformKey, field) {
    const got = readField(platformKey, field);
    if (got.error) return { ok: false, error: got.error };
    try { clipboard.writeText(got.value); } catch { return { ok: false, error: 'Could not copy to the clipboard.' }; }
    if (field === 'password') scheduleClear(got.value);
    else cancelPendingClear();
    return { ok: true, field, platformKey: got.platformKey, clearsInMs: field === 'password' ? clipboardClearMs : 0 };
  }

  async function typeField(tabId, platformKey, field) {
    if (typeof tabId !== 'string' || !tabId) return { ok: false, error: 'Choose a target panel.' };
    const got = readField(platformKey, field);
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
    try {
      const host = target.window;
      if (host && !host.isDestroyed()) {
        if (typeof host.isMinimized === 'function' && host.isMinimized() && typeof host.restore === 'function') host.restore();
        if (typeof host.focus === 'function') host.focus();
      }
      if (typeof target.wc.focus === 'function') target.wc.focus();
      if (focusDelayMs > 0) await new Promise(resolve => setTimer(resolve, focusDelayMs));
      target = lookup();
      if (target.error) return { ok: false, error: target.error };
      // Native text insertion into the field the user focused inside the site (no JS/DOM injection).
      await target.wc.insertText(got.value);
    } catch {
      return { ok: false, error: 'Could not type into the target panel.' };
    }
    return { ok: true, tabId, field, platformKey: got.platformKey };
  }

  function dispose() { cancelPendingClear(); }

  return { isAvailable, list, save, remove, copyField, typeField, dispose };
}

module.exports = { createSavedLogins, sanitizeLoginKey, maskUsername, UNAVAILABLE, PASSWORD_CLIPBOARD_MS };
