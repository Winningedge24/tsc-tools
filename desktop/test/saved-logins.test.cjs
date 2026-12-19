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
  assert.equal(data.version, 2);
  assert.ok(Array.isArray(data.entries.topstepx));
  assert.equal(data.entries.topstepx.length, 1);
  assert.equal(data.entries.topstepx[0].label, 'TopstepX');
  for (const field of ['username', 'password']) {
    assert.match(data.entries.topstepx[0][field], /^[A-Za-z0-9+/=]+$/);
    assert.ok(Buffer.from(data.entries.topstepx[0][field], 'base64').length > 0);
  }
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.readdirSync(path.dirname(file)).filter(f => f.endsWith('.tmp')).length, 0, 'atomic temp file cleaned up');

  const list = store.list();
  assert.equal(list.length, 1);
  assert.deepEqual(Object.keys(list[0]).sort(), ['accountLabel', 'autoFill', 'hasPassword', 'hasUsername', 'id', 'label', 'platformKey', 'updatedAt', 'usernameHint']);
  assert.equal(typeof list[0].id, 'string');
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

  const cu = store.copyField('tradovate', 'username');
  assert.equal(typeof cu.id, 'string');
  delete cu.id;
  assert.deepEqual(cu, { ok: true, field: 'username', platformKey: 'tradovate', clearsInMs: 0 });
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
  assert.equal(typeof res.id, 'string');
  delete res.id;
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

test('multiple saved logins per platform: add, list without passwords, update one by id, delete one without affecting others', async () => {
  const file = tmpFile();
  const clipboard = fakeClipboard();
  const calls = [];
  const wc = {
    isDestroyed: () => false,
    focus: () => calls.push('wc.focus'),
    insertText: async v => { calls.push('insertText:' + v); },
    sendInputEvent: e => calls.push(e.type + ':' + e.keyCode),
    executeJavaScript: () => { calls.push('INJECT'); },
    insertCSS: () => { calls.push('INJECT'); }
  };
  const host = { isDestroyed: () => false, isMinimized: () => false, focus: () => calls.push('win.focus') };
  const store = createSavedLogins({
    file, safeStorage: fakeSafeStorage(), clipboard, focusDelayMs: 1,
    getTypingTarget: tabId => tabId === 'tab-1' ? { wc, window: host, platformKey: 'topstepx' } : { error: 'Target panel is not open.' }
  });
  const a = store.save({ platformKey: 'topstepx', label: 'TopstepX', accountLabel: 'Funded #1', username: 'one@example.com', password: 'pw-one' });
  const b = store.save({ platformKey: 'topstepx', label: 'TopstepX', accountLabel: 'Eval', username: 'two@example.com', password: 'pw-two' });
  const c = store.save({ platformKey: 'topstepx', label: 'TopstepX', username: 'three@example.com', password: 'pw-three' });
  assert.equal(a.ok && b.ok && c.ok, true);
  const ids = [a.entry.id, b.entry.id, c.entry.id];
  assert.equal(new Set(ids).size, 3, 'each account gets its own id');
  assert.equal(b.entry.accountLabel, 'Eval');

  let list = store.list();
  assert.equal(list.length, 3);
  assert.deepEqual(list.map(e => e.platformKey), ['topstepx', 'topstepx', 'topstepx']);
  assert.deepEqual(list.map(e => e.accountLabel), ['Funded #1', 'Eval', '']);
  assert.deepEqual(list.map(e => e.usernameHint), ['on•••@e•••.com', 'tw•••@e•••.com', 'th•••@e•••.com']);
  const dump = JSON.stringify(list);
  for (const secret of ['pw-one', 'pw-two', 'pw-three', 'one@example.com']) assert.ok(!dump.includes(secret), 'list must not leak ' + secret);
  const raw = fs.readFileSync(file, 'utf8');
  for (const secret of ['pw-one', 'pw-two', 'pw-three', 'one@example', 'two@example', 'three@example']) assert.ok(!raw.includes(secret), 'disk must not contain ' + secret);
  assert.equal(JSON.parse(raw).entries.topstepx.length, 3);

  // Update only the 2nd account by id.
  const up = store.save({ id: ids[1], platformKey: 'topstepx', label: 'TopstepX', accountLabel: 'Eval 50k', username: 'two-new@example.com', password: 'pw-two-new' });
  assert.equal(up.ok, true);
  assert.equal(up.entry.id, ids[1]);
  list = store.list();
  assert.equal(list.length, 3, 'update does not add');
  assert.equal(list[1].accountLabel, 'Eval 50k');
  assert.equal(list[1].usernameHint, 'tw•••@e•••.com');
  assert.equal(store.copyField('topstepx', 'password', ids[1]).ok, true);
  assert.equal(clipboard.readText(), 'pw-two-new');
  assert.equal(store.copyField('topstepx', 'password', ids[0]).ok, true);
  assert.equal(clipboard.readText(), 'pw-one', 'other accounts unchanged');
  assert.equal(store.copyField('topstepx', 'username').ok, true);
  assert.equal(clipboard.readText(), 'one@example.com', 'omitted entryId defaults to the first account');
  assert.equal(store.save({ id: 'nope', platformKey: 'topstepx', username: 'x', password: 'y' }).ok, false);

  // Type a specific account.
  calls.length = 0;
  assert.equal((await store.typeField('tab-1', 'topstepx', 'password', ids[2])).ok, true);
  assert.deepEqual(calls, ['win.focus', 'wc.focus', 'insertText:pw-three']);

  // Delete the middle account only.
  assert.deepEqual(store.remove('topstepx', ids[1]), { ok: true, removed: true });
  list = store.list();
  assert.deepEqual(list.map(e => e.id), [ids[0], ids[2]]);
  assert.equal(store.copyField('topstepx', 'password', ids[1]).ok, false);
  assert.equal(store.copyField('topstepx', 'password', ids[2]).ok, true);
  assert.equal(clipboard.readText(), 'pw-three');
  assert.deepEqual(store.remove('topstepx', 'missing'), { ok: true, removed: false });
  assert.equal(store.remove('topstepx', ids[0]).removed, true);
  assert.equal(store.remove('topstepx', ids[2]).removed, true);
  assert.deepEqual(store.list(), []);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).entries.topstepx, undefined);
  store.dispose();
});

test('legacy single-object saved-logins.json entries migrate to a 1-item array and keep working', async () => {
  const file = tmpFile();
  const ss = fakeSafeStorage();
  const enc = v => Buffer.from(ss.encryptString(v)).toString('base64');
  fs.writeFileSync(file, JSON.stringify({ version: 1, entries: {
    topstepx: { label: 'TopstepX', username: enc('legacy@example.com'), password: enc('legacy-pw'), updatedAt: '2026-12-17T00:00:00.000Z' },
    tradovate: { label: 'Tradovate', username: enc('tv@example.com'), password: '', updatedAt: '2026-12-17T00:00:00.000Z' }
  } }));
  const clipboard = fakeClipboard();
  const calls = [];
  const wc = { isDestroyed: () => false, focus() {}, insertText: async v => { calls.push('insertText:' + v); }, sendInputEvent: e => calls.push(e.type + ':' + e.keyCode) };
  const store = createSavedLogins({ file, safeStorage: ss, clipboard, focusDelayMs: 0, getTypingTarget: () => ({ wc, window: null, platformKey: 'topstepx' }) });
  let list = store.list();
  assert.equal(list.length, 2);
  const legacy = list.find(e => e.platformKey === 'topstepx');
  assert.equal(legacy.id, 'legacy');
  assert.equal(legacy.usernameHint, 'le•••@e•••.com');
  assert.equal(legacy.hasPassword, true);
  assert.equal(store.copyField('topstepx', 'password').ok, true);
  assert.equal(clipboard.readText(), 'legacy-pw');
  assert.equal((await store.typeField('tab-1', 'topstepx', 'both')).ok, true);
  assert.deepEqual(calls, ['insertText:legacy@example.com', 'keyDown:Tab', 'keyUp:Tab', 'insertText:legacy-pw']);

  // Adding a 2nd account keeps the legacy one and rewrites the file as arrays.
  const added = store.save({ platformKey: 'topstepx', accountLabel: 'Eval', username: 'second@example.com', password: 'second-pw' });
  assert.equal(added.ok, true);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(Array.isArray(data.entries.topstepx) && data.entries.topstepx.length === 2);
  assert.ok(Array.isArray(data.entries.tradovate) && data.entries.tradovate.length === 1);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('legacy-pw'));
  list = store.list().filter(e => e.platformKey === 'topstepx');
  assert.deepEqual(list.map(e => e.id), ['legacy', added.entry.id]);
  // Update the migrated legacy entry by its id.
  assert.equal(store.save({ id: 'legacy', platformKey: 'topstepx', username: 'legacy2@example.com', password: 'legacy-pw2' }).ok, true);
  assert.equal(store.copyField('topstepx', 'password', 'legacy').ok, true);
  assert.equal(clipboard.readText(), 'legacy-pw2');
  assert.equal(store.remove('topstepx', 'legacy').removed, true);
  assert.deepEqual(store.list().filter(e => e.platformKey === 'topstepx').map(e => e.id), [added.entry.id]);
  store.dispose();
});

test("typeField 'both' types email, presses native Tab, then types password with zero JS injection", async () => {
  const file = tmpFile();
  const calls = [];
  const wc = {
    isDestroyed: () => false,
    focus: () => calls.push('wc.focus'),
    insertText: async v => { calls.push('insertText:' + v); },
    sendInputEvent: e => calls.push(e.type + ':' + e.keyCode),
    executeJavaScript: () => { calls.push('INJECT'); },
    insertCSS: () => { calls.push('INJECT'); }
  };
  const host = { isDestroyed: () => false, isMinimized: () => false, focus: () => calls.push('win.focus') };
  const store = createSavedLogins({
    file, safeStorage: fakeSafeStorage(), clipboard: fakeClipboard(), focusDelayMs: 2,
    getTypingTarget: tabId => tabId === 'tab-1' ? { wc, window: host, platformKey: 'apex' } : { error: 'Target panel is not open.' }
  });
  const first = store.save({ platformKey: 'apex', username: 'a@example.com', password: 'pw-a' });
  const second = store.save({ platformKey: 'apex', username: 'b@example.com', password: 'pw-b' });
  const res = await store.typeField('tab-1', 'apex', 'both');
  assert.equal(res.ok, true);
  assert.equal(res.id, first.entry.id);
  assert.deepEqual(calls, ['win.focus', 'wc.focus', 'insertText:a@example.com', 'keyDown:Tab', 'keyUp:Tab', 'insertText:pw-a']);
  calls.length = 0;
  assert.equal((await store.typeField('tab-1', 'apex', 'both', second.entry.id)).ok, true);
  assert.deepEqual(calls, ['win.focus', 'wc.focus', 'insertText:b@example.com', 'keyDown:Tab', 'keyUp:Tab', 'insertText:pw-b']);
  // Missing password -> refuse before typing anything.
  const noPw = store.save({ platformKey: 'apex', username: 'c@example.com', password: '' });
  calls.length = 0;
  assert.equal((await store.typeField('tab-1', 'apex', 'both', noPw.entry.id)).ok, false);
  assert.deepEqual(calls, []);
  assert.equal((await store.typeField('tab-1', 'tradovate', 'both')).ok, false);
  assert.ok(!calls.includes('INJECT'));
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'saved-logins.cjs'), 'utf8');
  assert.doesNotMatch(src, /executeJavaScript|insertCSS/);
  store.dispose();
});
