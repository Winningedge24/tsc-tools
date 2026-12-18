'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createSavedLogins, maskUsername, sanitizeLoginKey, UNAVAILABLE } = require('../src/saved-logins.cjs');

// Fake OS encryption: reversible transform that never leaves the plaintext readable on disk.
function fakeSafeStorage(available = true) {
  return {
    isEncryptionAvailable: () => available,
    encryptString: s => Buffer.from(Buffer.from('OSKEY:' + s, 'utf8').map(b => b ^ 0x5a)),
    decryptString: buf => {
      const s = Buffer.from(Buffer.from(buf).map(b => b ^ 0x5a)).toString('utf8');
      if (!s.startsWith('OSKEY:')) throw new Error('bad blob');
      return s.slice(6);
    }
  };
}
function fakeClipboard() {
  let text = '';
  return { writeText: v => { text = String(v); }, readText: () => text };
}
function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-saved-logins-')), 'saved-logins.json');
}

test('save writes only OS-encrypted base64 (no plaintext email/password on disk), list returns metadata only', () => {
  const file = tmpFile();
  const store = createSavedLogins({ file, safeStorage: fakeSafeStorage(), clipboard: fakeClipboard() });
  const res = store.save({ platformKey: 'TopstepX', label: 'TopstepX', username: 'sean.trader@example.com', password: 'S3cret-Pass!42' });
  assert.equal(res.ok, true);
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!raw.includes('sean.trader'), 'username must not be on disk in plaintext');
  assert.ok(!raw.includes('example.com'), 'email domain must not be on disk in plaintext');
  assert.ok(!raw.includes('S3cret-Pass!42'), 'password must not be on disk in plaintext');
  assert.ok(!raw.includes('usernameHint'));
  const data = JSON.parse(raw);
  assert.equal(data.entries.topstepx.label, 'TopstepX');
  for (const field of ['username', 'password']) {
    assert.match(data.entries.topstepx[field], /^[A-Za-z0-9+/=]+$/);
    assert.ok(Buffer.from(data.entries.topstepx[field], 'base64').length > 0);
  }
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.readdirSync(path.dirname(file)).filter(f => f.endsWith('.tmp')).length, 0, 'atomic temp file cleaned up');

  const list = store.list();
  assert.equal(list.length, 1);
  assert.deepEqual(Object.keys(list[0]).sort(), ['hasPassword', 'hasUsername', 'label', 'platformKey', 'updatedAt', 'usernameHint']);
  assert.equal(list[0].platformKey, 'topstepx');
  assert.equal(list[0].hasPassword, true);
  assert.equal(list[0].usernameHint, 'se•••@e•••.com');
  assert.ok(!JSON.stringify(list).includes('S3cret'));
  assert.ok(!JSON.stringify(res).includes('S3cret'));
  assert.equal(res.entry.usernameHint, 'se•••@e•••.com');

  assert.equal(store.remove('topstepx').removed, true);
  assert.deepEqual(store.list(), []);
});

test('masking and key sanitizing', () => {
  assert.equal(maskUsername('bob'), 'bo•••');
  assert.equal(maskUsername('a@x.io'), 'a•••@x•••.io');
  assert.equal(sanitizeLoginKey('tv'), 'tradingview');
  assert.equal(sanitizeLoginKey('__proto__'), 'proto');
});

test('refuses to save when OS encryption is unavailable and never writes plaintext', () => {
  const file = tmpFile();
  const store = createSavedLogins({ file, safeStorage: fakeSafeStorage(false), clipboard: fakeClipboard() });
  assert.equal(store.isAvailable(), false);
  const res = store.save({ platformKey: 'topstepx', username: 'me@example.com', password: 'hunter2' });
  assert.deepEqual(res, { ok: false, error: UNAVAILABLE });
  assert.equal(fs.existsSync(file), false);
  const throwing = createSavedLogins({ file, safeStorage: { isEncryptionAvailable: () => { throw new Error('no keyring'); } }, clipboard: fakeClipboard() });
  assert.equal(throwing.save({ platformKey: 'x', password: 'p' }).ok, false);
  assert.equal(fs.existsSync(file), false);
});

test('copyField copies email/password and auto-clears the password after the timeout only if unchanged', async () => {
  const file = tmpFile();
  const clipboard = fakeClipboard();
  const store = createSavedLogins({ file, safeStorage: fakeSafeStorage(), clipboard, clipboardClearMs: 30 });
  store.save({ platformKey: 'tradovate', username: 'sean@example.com', password: 'pw-123' });

  assert.deepEqual(store.copyField('tradovate', 'username'), { ok: true, field: 'username', platformKey: 'tradovate', clearsInMs: 0 });
  assert.equal(clipboard.readText(), 'sean@example.com');

  const r = store.copyField('tradovate', 'password');
  assert.equal(r.ok, true);
  assert.equal(r.clearsInMs, 30);
  assert.equal(clipboard.readText(), 'pw-123');
  await new Promise(res => setTimeout(res, 70));
  assert.equal(clipboard.readText(), '', 'password cleared after timeout');

  store.copyField('tradovate', 'password');
  clipboard.writeText('something the user copied');
  await new Promise(res => setTimeout(res, 70));
  assert.equal(clipboard.readText(), 'something the user copied', 'does not overwrite newer clipboard content');

  store.copyField('tradovate', 'password');
  store.dispose();
  await new Promise(res => setTimeout(res, 70));
  assert.equal(clipboard.readText(), 'pw-123', 'pending clear timer cancelled on dispose');

  assert.equal(store.copyField('tradovate', 'token').ok, false);
  assert.equal(store.copyField('ninjatrader', 'password').ok, false);
});

test('typeField focuses the target panel and types via native insertText without JS/CSS injection', async () => {
  const file = tmpFile();
  const calls = [];
  const wc = {
    isDestroyed: () => false,
    focus: () => calls.push('wc.focus'),
    insertText: async v => { calls.push('insertText:' + v); },
    executeJavaScript: () => { calls.push('INJECT'); },
    insertCSS: () => { calls.push('INJECT'); }
  };
  const host = { isDestroyed: () => false, isMinimized: () => false, focus: () => calls.push('win.focus') };
  const store = createSavedLogins({
    file, safeStorage: fakeSafeStorage(), clipboard: fakeClipboard(), focusDelayMs: 5,
    getTypingTarget: tabId => tabId === 'tab-1' ? { wc, window: host, platformKey: 'topstepx' } : { error: 'Target panel is not open.' }
  });
  store.save({ platformKey: 'topstepx', username: 'sean@example.com', password: 'pw-xyz' });

  const res = await store.typeField('tab-1', 'topstepx', 'password');
  assert.deepEqual(res, { ok: true, tabId: 'tab-1', field: 'password', platformKey: 'topstepx' });
  assert.deepEqual(calls, ['win.focus', 'wc.focus', 'insertText:pw-xyz']);
  assert.equal((await store.typeField('tab-1', 'topstepx', 'username')).ok, true);
  assert.equal(calls[calls.length - 1], 'insertText:sean@example.com');
  assert.equal((await store.typeField('missing', 'topstepx', 'password')).ok, false);
  assert.equal((await store.typeField('tab-1', 'tradovate', 'password')).ok, false, 'no saved login for other platform');
  store.save({ platformKey: 'tradovate', username: 'x', password: 'y' });
  const mismatch = await store.typeField('tab-1', 'tradovate', 'password');
  assert.equal(mismatch.ok, false, 'refuses to type another platform login into this panel');
  assert.ok(!calls.includes('INJECT'));
});
