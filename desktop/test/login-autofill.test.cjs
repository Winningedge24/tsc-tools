'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createSavedLogins } = require('../src/saved-logins.cjs');
const af = require('../src/login-autofill.cjs');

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
function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-login-autofill-')), 'saved-logins.json');
}
function store() {
  return createSavedLogins({ file: tmpFile(), safeStorage: fakeSafeStorage(), clipboard: { writeText() {}, readText() { return ''; } } });
}

// ---------- saved-logins autoFill flag ----------

test('autoFill defaults off for new and legacy entries, persists when enabled', () => {
  const file = tmpFile();
  fs.writeFileSync(file, JSON.stringify({ version: 1, entries: { topstepx: { label: 'TopstepX', username: Buffer.from(Buffer.from('OSKEY:legacy@example.com').map(b => b ^ 0x5a)).toString('base64'), password: Buffer.from(Buffer.from('OSKEY:pw').map(b => b ^ 0x5a)).toString('base64') } } }));
  const s = createSavedLogins({ file, safeStorage: fakeSafeStorage(), clipboard: { writeText() {}, readText() { return ''; } } });
  assert.equal(s.list()[0].autoFill, false, 'legacy entry defaults to autoFill false');
  const added = s.save({ platformKey: 'tradingview', label: 'TradingView', username: 'tv@example.com', password: 'tv-pass' });
  assert.equal(added.entry.autoFill, false);
  const on = s.save({ platformKey: 'tradovate', label: 'Tradovate', username: 'td@example.com', password: 'td-pass', autoFill: true });
  assert.equal(on.entry.autoFill, true);
  const reopened = createSavedLogins({ file, safeStorage: fakeSafeStorage(), clipboard: {} });
  assert.equal(reopened.list().find(e => e.platformKey === 'tradovate').autoFill, true, 'persisted');
  assert.ok(!JSON.stringify(reopened.list()).includes('td-pass'));
});

test('at most one autoFill entry per platform (save and toggle), other platforms untouched', () => {
  const s = store();
  const a = s.save({ platformKey: 'topstepx', accountLabel: 'A', username: 'a@example.com', password: 'pa', autoFill: true }).entry;
  const b = s.save({ platformKey: 'topstepx', accountLabel: 'B', username: 'b@example.com', password: 'pb', autoFill: true }).entry;
  const tv = s.save({ platformKey: 'tradingview', accountLabel: 'TV', username: 'c@example.com', password: 'pc', autoFill: true }).entry;
  let list = s.list().filter(e => e.platformKey === 'topstepx');
  assert.deepEqual(list.map(e => e.autoFill), [false, true]);
  const r = s.setAutoFill('topstepx', a.id, true);
  assert.equal(r.ok, true);
  assert.ok(Array.isArray(r.entries));
  list = s.list().filter(e => e.platformKey === 'topstepx');
  assert.deepEqual(list.map(e => [e.id, e.autoFill]), [[a.id, true], [b.id, false]]);
  assert.equal(s.list().find(e => e.id === tv.id).autoFill, true, 'other platform unchanged');
  // Updating B without autoFill keeps its flag; updating A keeps its flag too.
  s.save({ id: b.id, platformKey: 'topstepx', accountLabel: 'B2', username: 'b@example.com', password: 'pb' });
  assert.equal(s.list().find(e => e.id === a.id).autoFill, true);
  // Updating B with autoFill true makes it exclusive.
  s.save({ id: b.id, platformKey: 'topstepx', accountLabel: 'B2', username: 'b@example.com', password: 'pb', autoFill: true });
  assert.deepEqual(s.list().filter(e => e.platformKey === 'topstepx').map(e => e.autoFill), [false, true]);
  assert.equal(s.setAutoFill('topstepx', b.id, false).autoFill, false);
  assert.equal(s.hasAutoFill('topstepx'), false);
  assert.equal(s.setAutoFill('topstepx', 'missing', true).ok, false);
});

test('getAutoFillCredentials is main-process only and returns the opted-in account', () => {
  const s = store();
  s.save({ platformKey: 'topstepx', username: 'a@example.com', password: 'pa' });
  assert.equal(s.getAutoFillCredentials('topstepx'), null);
  const b = s.save({ platformKey: 'topstepx', username: 'b@example.com', password: 'pb', autoFill: true }).entry;
  const got = s.getAutoFillCredentials('TopstepX');
  assert.equal(got.username, 'b@example.com');
  assert.equal(got.password, 'pb');
  assert.equal(got.id, b.id);
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-preload.cjs'), 'utf8');
  const platform = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
  assert.doesNotMatch(preload, /getAutoFillCredentials/);
  assert.doesNotMatch(platform, /'tsc:[^']*':[^\n]*getAutoFillCredentials/);
  assert.match(platform, /'tsc:logins-autofill': opts => savedLogins\.setAutoFill/);
  assert.match(preload, /tsc:logins-autofill/);
});

// ---------- host safety ----------

test('isAllowedLoginHost allows platform + official auth hosts over HTTPS only', () => {
  const ts = { platformKey: 'topstepx', initialUrl: 'https://www.topstepx.com/login' };
  assert.equal(af.isAllowedLoginHost('https://www.topstepx.com/login', ts), true);
  assert.equal(af.isAllowedLoginHost('https://topstep.com/signin', ts), true);
  assert.equal(af.isAllowedLoginHost('https://auth.topstepx.com/', ts), true);
  assert.equal(af.isAllowedLoginHost('https://topstepx.us.auth0.com/u/login', ts), true);
  assert.equal(af.isAllowedLoginHost('https://example.okta.com/login', ts), true);
  assert.equal(af.isAllowedLoginHost('https://tenant.b2clogin.com/x', ts), true);
  assert.equal(af.isAllowedLoginHost('http://www.topstepx.com/login', ts), false);
  assert.equal(af.isAllowedLoginHost('file:///etc/passwd', ts), false);
  assert.equal(af.isAllowedLoginHost('about:blank', ts), false);
  assert.equal(af.isAllowedLoginHost('https://evil.example/login', ts), false);
  assert.equal(af.isAllowedLoginHost('https://topstepx.com.evil.example/login', ts), false);
  assert.equal(af.isAllowedLoginHost('https://accounts.google.com/signin', ts), false, 'third-party IdP rejected');
  assert.equal(af.isAllowedLoginHost('https://www.tradingview.com/accounts/signin/', ts), false, 'other platform rejected');
  const custom = { platformKey: 'custom-broker-io', initialUrl: 'https://trader.custom-broker.io/' };
  assert.equal(af.isAllowedLoginHost('https://login.custom-broker.io/', custom), true);
  assert.equal(af.isAllowedLoginHost('https://custom-broker.io.attacker.net/', custom), false);
  // Current tab URL must not widen the allowed domains.
  assert.equal(af.isAllowedLoginHost('https://attacker.net/login', { ...custom, url: 'https://attacker.net/login' }), false);
});

// ---------- engine ----------

function fakeTimers() {
  let now = 0; let seq = 0;
  const q = new Map();
  return {
    setTimeout: (fn, ms) => { const id = ++seq; q.set(id, { fn, at: now + (ms || 0) }); return id; },
    clearTimeout: id => { q.delete(id); },
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of q) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        q.delete(next[0]);
        now = next[1].at;
        next[1].fn();
        await flush();
      }
      now = end;
      await flush();
    },
    pending: () => q.size
  };
}
async function flush() { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); }

// Fake panel webContents backed by a tiny form model. Executes the real constant probe /
// focus scripts against a minimal DOM so field detection is exercised end to end.
function fakePage(url, fields) {
  const page = {
    url,
    fields, // [{ kind:'username'|'password'|'other', type, name, autocomplete, value, visible }]
    typed: [],
    scripts: [],
    keys: [],
    focused: null,
    destroyed: false,
    submits: 0,
    buttons: [], // [{ text, type, visible, disabled }]
    alerts: [],  // [{ text, visible }]
    clicks: [],
    bodyText: ''
  };
  const cache = new Map();
  const els = () => page.fields.map((f, i) => { if (!cache.has(f)) cache.set(f, makeEl(f, i)); return cache.get(f); });
  function makeEl(f) {
    const attrs = { type: f.type, name: f.name || '', id: f.id || '', autocomplete: f.autocomplete || '', placeholder: f.placeholder || '' };
    const el = {
      f,
      get type() { return String(attrs.type || '').toLowerCase(); },
      get name() { return attrs.name; },
      get id() { return attrs.id; },
      get placeholder() { return attrs.placeholder; },
      disabled: !!f.disabled,
      readOnly: !!f.readOnly,
      form: null,
      tagName: 'INPUT',
      closest: () => null,
      get value() { return f.value || ''; },
      getAttribute: k => (k in attrs ? attrs[k] : (k === 'data-tsc-autofill-target' ? (f.mark || null) : null)),
      setAttribute: (k, v) => { if (k === 'data-tsc-autofill-target') f.mark = v; },
      removeAttribute: k => { if (k === 'data-tsc-autofill-target') delete f.mark; },
      getBoundingClientRect: () => (f.visible === false ? { width: 0, height: 0 } : { width: 200, height: 32 }),
      compareDocumentPosition: other => (els().indexOf(el) < els().indexOf(other.el) ? 4 : 2),
      contains: () => true,
      focus() { page.focused = f; }
    };
    el.el = el;
    return el;
  }
  const buttonCache = new Map();
  const buttons = () => page.buttons.map(b => {
    if (!buttonCache.has(b)) buttonCache.set(b, {
      b, tagName: 'BUTTON', id: '', className: '', disabled: !!b.disabled,
      textContent: b.text, value: b.text,
      getAttribute: k => (k === 'type' ? (b.type || 'button') : null),
      getBoundingClientRect: () => (b.visible === false ? { width: 0, height: 0 } : { width: 160, height: 36 }),
      click() { page.clicks.push(b.text); }
    });
    return buttonCache.get(b);
  });
  const alerts = () => page.alerts.map(a => ({
    tagName: 'DIV', textContent: a.text,
    getAttribute: () => null,
    getBoundingClientRect: () => (a.visible === false ? { width: 0, height: 0 } : { width: 200, height: 20 })
  }));
  const document = {
    contains: () => true,
    body: { get innerText() { return page.bodyText; } },
    querySelectorAll: sel => {
      const all = els();
      if (sel.startsWith('button, input[type=submit]')) return buttons();
      if (sel.startsWith('[role=alert]')) return alerts();
      if (sel === 'iframe' || sel.startsWith('.g-recaptcha')) return [];
      if (sel === 'input') return all;
      if (sel === '[data-tsc-autofill-target]') return all.filter(e => e.f.mark);
      return [];
    },
    querySelector: sel => {
      const m = /data-tsc-autofill-target="(\w+)"/.exec(sel);
      if (m) return els().find(e => e.f.mark === m[1]) || null;
      if (sel === 'input[type=password]') return els().find(e => e.type === 'password') || null;
      if (sel.startsWith('input[type=email]')) return els().find(e => e.f.kind === 'username') || null;
      return null;
    },
    get activeElement() { const f = page.focused; return f ? els().find(e => e.f === f) : null; }
  };
  const getComputedStyle = () => ({ visibility: 'visible', display: 'block', opacity: '1' });
  page.wc = {
    isDestroyed: () => page.destroyed,
    getURL: () => page.url,
    executeJavaScript: async code => {
      page.scripts.push(code);
      return new Function('document', 'getComputedStyle', 'Node', 'location', 'return ' + code)(document, getComputedStyle, { DOCUMENT_POSITION_FOLLOWING: 4 }, { href: page.url });
    },
    insertText: async text => {
      const f = page.focused;
      if (!f) return;
      f.value = (f.value || '') + text;
      page.typed.push({ field: f.kind, text });
    },
    sendInputEvent: ev => { page.keys.push(ev); }
  };
  return page;
}

function engine(creds, timers, notes = []) {
  return af.createLoginAutoFill({
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    fieldDelayMs: 0,
    focusSettleMs: 0,
    submitDelayMs: 0,
    hasAutoFill: () => !!creds,
    getCredentials: () => creds,
    notify: n => notes.push(n)
  });
}

const CREDS = { username: 'sean@example.com', password: 'S3cret-Pass!42' };
const PANEL = { tabId: 'tab-1', platformKey: 'topstepx', initialUrl: 'https://www.topstepx.com/login' };
const singleScreen = () => [
  { kind: 'username', type: 'email', name: 'email', value: '' },
  { kind: 'password', type: 'password', name: 'password', value: '' }
];

test('single-screen login: types username then password with insertText, clicks Sign In once, never Enter', async () => {
  const timers = fakeTimers();
  const notes = [];
  const e = engine(CREDS, timers, notes);
  const page = fakePage('https://www.topstepx.com/login', singleScreen());
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(page.typed, [{ field: 'username', text: CREDS.username }, { field: 'password', text: CREDS.password }]);
  assert.equal(page.keys.length, 0, 'no key events (no Enter / Tab)');
  assert.equal(notes.length, 1);
  assert.equal(notes[0].message, 'Auto-filled saved login — click Sign In'); // fake page has no submit button
  assert.ok(!JSON.stringify(notes).includes(CREDS.password) && !JSON.stringify(notes).includes(CREDS.username), 'status carries no credentials');
  for (const code of page.scripts) {
    assert.ok(!code.includes(CREDS.password) && !code.includes(CREDS.username), 'credentials never interpolated into executeJavaScript');
    if (code !== af.submitScript('username') && code !== af.submitScript('password')) assert.doesNotMatch(code, /\.submit\(|requestSubmit|\.click\(/, 'probe/focus scripts never submit');
    assert.doesNotMatch(code, /\.submit\(|requestSubmit/, 'no form.submit / requestSubmit');
  }
  assert.ok(page.fields.every(f => !f.mark), 'temporary markers cleaned up');
});

test('two-step login: email step fills username only, password step fills password', async () => {
  const timers = fakeTimers();
  const notes = [];
  const e = engine(CREDS, timers, notes);
  const step1 = fakePage('https://www.topstepx.com/login', [{ kind: 'username', type: 'text', autocomplete: 'username', value: '' }]);
  e.schedule('tab-1', step1.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(step1.typed, [{ field: 'username', text: CREDS.username }]);
  assert.match(notes[0].message, /Next \/ Continue/); // no Continue button in fake page
  // User clicks Next -> password step (same or different URL).
  e.onNavigate('tab-1', 'https://www.topstepx.com/login/password');
  step1.url = 'https://www.topstepx.com/login/password';
  step1.fields = [{ kind: 'password', type: 'password', name: 'password', value: '' }];
  e.schedule('tab-1', step1.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(step1.typed, [{ field: 'username', text: CREDS.username }, { field: 'password', text: CREDS.password }]);
  assert.equal(notes[1].message, 'Auto-filled saved login — click Sign In');
});

test('email-only field outside a login context is not filled', async () => {
  const timers = fakeTimers();
  const e = engine(CREDS, timers);
  const page = fakePage('https://www.topstepx.com/settings/profile', [{ kind: 'username', type: 'email', name: 'email', value: '' }]);
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(page.typed, []);
});

test('non-empty fields are never overwritten; disallowed hosts and missing opt-in skip', async () => {
  const timers = fakeTimers();
  const e = engine(CREDS, timers);
  const page = fakePage('https://www.topstepx.com/login', [
    { kind: 'username', type: 'email', name: 'email', value: 'typed-by-user' },
    { kind: 'password', type: 'password', name: 'password', value: '' }
  ]);
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(page.typed, [{ field: 'password', text: CREDS.password }]);
  assert.equal(page.fields[0].value, 'typed-by-user');

  const http = fakePage('http://www.topstepx.com/login', singleScreen());
  e.schedule('tab-2', http.wc, PANEL);
  const evil = fakePage('https://evil.example/login', singleScreen());
  e.schedule('tab-3', evil.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(http.typed, []);
  assert.deepEqual(evil.typed, []);

  const none = engine(null, timers);
  const p2 = fakePage('https://www.topstepx.com/login', singleScreen());
  none.schedule('tab-4', p2.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(p2.typed, []);
  assert.equal(p2.scripts.length, 0, 'no DOM probe when no auto-fill login is saved');
});

test('anti-loop: once per URL, wrong-password reload does not refill; explicit reload allows one refill', async () => {
  const timers = fakeTimers();
  const e = engine(CREDS, timers);
  const page = fakePage('https://www.topstepx.com/login', singleScreen());
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.equal(page.typed.length, 2);
  // Wrong password -> site reloads the same login URL with empty fields.
  page.fields.forEach(f => { f.value = ''; });
  e.onNavigate('tab-1', 'https://www.topstepx.com/login');
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(5000);
  assert.equal(page.typed.length, 2, 'no re-fill loop on the same URL');
  // User explicitly reloads the panel.
  e.resetFilled('tab-1');
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.equal(page.typed.length, 4);
  // Navigating to a different URL clears the guard.
  e.onNavigate('tab-1', 'https://www.topstepx.com/trade');
  e.onNavigate('tab-1', 'https://www.topstepx.com/login');
  page.fields.forEach(f => { f.value = ''; });
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.equal(page.typed.length, 6);
});

test('pending retries are cancelled when the tab navigates away, closes, or is disposed', async () => {
  const timers = fakeTimers();
  const e = engine(CREDS, timers);
  const page = fakePage('https://www.topstepx.com/login', singleScreen());
  e.schedule('tab-1', page.wc, PANEL);
  e.onNavigate('tab-1', 'https://www.topstepx.com/trade');
  page.url = 'https://www.topstepx.com/trade';
  await timers.advance(1200);
  assert.deepEqual(page.typed, []);
  const p2 = fakePage('https://www.topstepx.com/login', singleScreen());
  e.schedule('tab-2', p2.wc, PANEL);
  e.detach('tab-2');
  await timers.advance(1200);
  assert.deepEqual(p2.typed, []);
  const p3 = fakePage('https://www.topstepx.com/login', singleScreen());
  e.schedule('tab-3', p3.wc, PANEL);
  e.dispose();
  await timers.advance(1200);
  assert.deepEqual(p3.typed, []);
});

test('wiring: platform-browser hooks loads, in-page navigation, reload and close', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-browser.cjs'), 'utf8');
  assert.match(src, /autoFill\.schedule\(tab\.id, wc/);
  assert.match(src, /did-navigate-in-page[\s\S]{0,300}autoFill\.schedule/);
  assert.match(src, /autoFill\.resetFilled\(tab\.id\)/);
  assert.match(src, /autoFill\.detach\(tab\.id\)/);
  assert.doesNotMatch(src, /sendInputEvent\(\{[^}]*Enter/);
});

test('strict dark mode: auto-fill toggle, checkbox and toast never use light backgrounds', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'workspace.css'), 'utf8');
  const rules = css.split('}').filter(r => /tp-sl-autofill/.test(r));
  assert.ok(rules.length >= 8, 'auto-fill styles present');
  for (const r of rules) {
    const bg = /background(?:-color)?:\s*([^;]+);/g;
    let m;
    while ((m = bg.exec(r))) {
      assert.doesNotMatch(m[1], /#fff\b|#ffffff|#f[0-9a-f]{5}\b|white|rgba\(255,\s*255,\s*255/i, r.trim().slice(0, 80));
    }
  }
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.match(ui, /"Auto-fill on login page"/);
  assert.match(ui, /autoFillToggle\(ctx, saved\)/);
  assert.match(ui, /autoFill: !!autoIn\.checked/);
});

// ---------- auto-submit after fill ----------

test('auto-submit: single-screen types both and clicks Sign In once, excluding Google/SSO/Forgot buttons', async () => {
  const timers = fakeTimers();
  const notes = [];
  const e = engine(CREDS, timers, notes);
  const page = fakePage('https://www.topstepx.com/login', singleScreen());
  page.buttons = [
    { text: 'Continue with Google' },
    { text: 'Sign in with Apple' },
    { text: 'Forgot password?' },
    { text: 'Sign Up' },
    { text: 'Log In', type: 'submit' }
  ];
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(page.typed.map(t => t.field), ['username', 'password']);
  assert.deepEqual(page.clicks, ['Log In']);
  assert.equal(page.keys.length, 0);
  assert.equal(notes[0].message, 'Auto-filled & signing in…');
  for (const code of page.scripts) assert.ok(!code.includes(CREDS.password) && !code.includes(CREDS.username), 'no credentials in scripts');
  // Later retries never click again.
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(5000);
  assert.deepEqual(page.clicks, ['Log In']);
});

test('auto-submit: two-step email -> Continue once, password step -> Sign In once', async () => {
  const timers = fakeTimers();
  const notes = [];
  const e = engine(CREDS, timers, notes);
  const page = fakePage('https://login.topstep.com/login', [{ kind: 'username', type: 'text', autocomplete: 'username', value: '' }]);
  page.buttons = [{ text: 'Continue with Google' }, { text: 'Continue to TopstepX', type: 'submit' }];
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(page.typed, [{ field: 'username', text: CREDS.username }]);
  assert.deepEqual(page.clicks, ['Continue to TopstepX']);
  assert.match(notes[0].message, /continuing/);
  e.onNavigate('tab-1', 'https://login.topstep.com/login/password');
  page.url = 'https://login.topstep.com/login/password';
  page.fields = [{ kind: 'password', type: 'password', name: 'password', value: '' }];
  page.buttons = [{ text: 'Back' }, { text: 'Sign In', type: 'submit' }];
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(page.typed.map(t => t.field), ['username', 'password']);
  assert.deepEqual(page.clicks, ['Continue to TopstepX', 'Sign In']);
  assert.equal(notes[1].message, 'Auto-filled & signing in…');
});

test('auto-submit anti-loop: same-URL wrong-password reload neither refills nor re-clicks; error / 2FA / captcha stop submit', async () => {
  const timers = fakeTimers();
  const e = engine(CREDS, timers);
  const page = fakePage('https://www.topstepx.com/login', singleScreen());
  page.buttons = [{ text: 'Sign In', type: 'submit' }];
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(page.clicks, ['Sign In']);
  page.fields.forEach(f => { f.value = ''; });
  e.onNavigate('tab-1', 'https://www.topstepx.com/login');
  e.schedule('tab-1', page.wc, PANEL);
  await timers.advance(5000);
  assert.equal(page.typed.length, 2);
  assert.deepEqual(page.clicks, ['Sign In'], 'no second submit on the same URL');

  const err = fakePage('https://www.topstepx.com/login', singleScreen());
  err.buttons = [{ text: 'Sign In', type: 'submit' }];
  err.alerts = [{ text: 'Invalid email or password' }];
  e.schedule('tab-err', err.wc, PANEL);
  await timers.advance(1200);
  assert.equal(err.typed.length, 2, 'still fills');
  assert.deepEqual(err.clicks, [], 'visible error blocks submit');

  const otp = fakePage('https://www.topstepx.com/login', singleScreen().concat([{ kind: 'other', type: 'text', name: 'otp', autocomplete: 'one-time-code', value: '' }]));
  otp.buttons = [{ text: 'Sign In', type: 'submit' }];
  e.schedule('tab-otp', otp.wc, PANEL);
  await timers.advance(1200);
  assert.deepEqual(otp.clicks, [], '2FA field blocks submit');
});
