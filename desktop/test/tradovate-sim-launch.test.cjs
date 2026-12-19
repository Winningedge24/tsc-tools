'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
// Uses headless Chrome through playwright-core when available (real DOM for the constant page
// script). Skips cleanly when no browser runtime is installed (e.g. CI).
let chromium = null;
for (const id of ['playwright-core', 'playwright']) { try { ({ chromium } = require(id)); break; } catch {} }
const fs = require('node:fs');
const CHROME = (process.env.CHROME_PATH ? [process.env.CHROME_PATH] : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']).find(p => p && fs.existsSync(p));

const af = require('../src/login-autofill.cjs');
const tv = require('../src/tradovate-sim-launch.cjs');

let browser;
test.before(async () => { if (chromium && CHROME) browser = await chromium.launch({ executablePath: CHROME, headless: true }); });
test.after(async () => { if (browser) await browser.close(); });

function fakeTimers() {
  let now = 0; let seq = 0;
  const q = new Map();
  return {
    now: () => now,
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
    }
  };
}
// Playwright replies arrive on real I/O, so yield real time between fake-timer steps.
const bt = (name, fn) => test(name, async t => { if (!browser) { t.skip('headless Chrome / playwright-core not available'); return; } await fn(t); });

async function flush() { for (let i = 0; i < 12; i++) await new Promise(r => setTimeout(r, 5)); }

const LOGIN_HTML = `<form>
  <input type="email" name="email" id="email">
  <input type="password" name="password" id="password">
  <button type="submit" id="signin">Sign In</button>
</form>
<script>
  window.__clicks = [];
  document.addEventListener('click', e => { const b = e.target.closest('button, a, [role=button]'); if (b) window.__clicks.push((b.textContent || b.value || '').replace(/\s+/g, ' ').trim()); }, true);
  document.getElementById('signin').addEventListener('click', e => e.preventDefault());
<\/script>`;

const PICKER_HTML = `<div class="mode-picker">
  <div class="card"><h2>Simulated Trading</h2><p>Practice with virtual funds</p><button id="sim">Start Simulated Trading</button></div>
  <div class="card"><h2>Live Trading</h2><p>Trade real money</p><button id="live">Start Live Trading</button></div>
</div>
<script>
  window.__clicks = [];
  document.addEventListener('click', e => { const b = e.target.closest('button, a, [role=button]'); if (b) window.__clicks.push((b.textContent || '').replace(/\s+/g, ' ').trim()); }, true);
<\/script>`;

// Browser-backed fake webContents: runs the real constant scripts in headless Chrome.
async function browserTab(url, html) {
  const page = await browser.newPage();
  await page.setContent(html);
  const tab = {
    page, url, scripts: [], typed: [], destroyed: false,
    async setHtml(h) { await page.setContent(h); },
    clicks: () => page.evaluate(() => window.__clicks || []),
    values: () => page.evaluate(() => Array.from(document.querySelectorAll('input')).map(i => i.value))
  };
  tab.wc = {
    isDestroyed: () => tab.destroyed,
    getURL: () => tab.url,
    executeJavaScript: async code => { tab.scripts.push(code); return page.evaluate(code); },
    insertText: async text => { tab.typed.push(text); await page.keyboard.insertText(text); },
    sendInputEvent: () => {}
  };
  return tab;
}

function engine(timers, enabled = { on: true }) {
  return af.createLoginAutoFill({
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    fieldDelayMs: 0, focusSettleMs: 0, submitDelayMs: 0,
    tradovateSimOptions: { now: timers.now },
    hasAutoFill: () => enabled.on,
    getCredentials: () => (enabled.on ? { username: 'sean@example.com', password: 'pw-secret' } : null)
  });
}

const TD = { tabId: 'td-1', platformKey: 'tradovate', initialUrl: 'https://trader.tradovate.com/' };

async function loginAndSubmit(tab, e, timers, key = 'td-1', panel = TD) {
  e.schedule(key, tab.wc, panel);
  await timers.advance(1300);
}

bt('isTradovateHttpsUrl accepts only HTTPS tradovate.com hosts', () => {
  for (const u of ['https://trader.tradovate.com/', 'https://tradovate.com/', 'https://demo.tradovate.com/welcome']) assert.equal(tv.isTradovateHttpsUrl(u), true, u);
  for (const u of ['http://trader.tradovate.com/', 'https://trader.tradovate.com.evil.test/', 'https://nottradovate.com/', 'https://www.topstepx.com/', 'https://user:pw@trader.tradovate.com/', 'about:blank', '']) assert.equal(tv.isTradovateHttpsUrl(u), false, u);
});

bt('after auto-fill signs in, clicks Start Simulated Trading on trader.tradovate.com (never Live)', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    assert.deepEqual(await tab.values(), ['sean@example.com', 'pw-secret'], 'auto-filled');
    assert.deepEqual(await tab.clicks(), ['Sign In'], 'login submitted');
    // SPA renders the mode picker without a full navigation.
    await tab.setHtml(PICKER_HTML);
    await timers.advance(3000);
    assert.deepEqual(await tab.clicks(), ['Start Simulated Trading']);
    for (const code of tab.scripts) assert.ok(!code.includes('pw-secret') && !code.includes('sean@example.com'), 'no credentials in page scripts');
  } finally { await tab.page.close(); e.dispose(); }
});

bt('SPA delayed appearance: keeps polling until the picker renders', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    await tab.setHtml('<div>Loading…</div><script>window.__clicks=[];<\/script>');
    await timers.advance(20000);
    assert.deepEqual(await tab.clicks(), []);
    await tab.setHtml(PICKER_HTML);
    await timers.advance(2000);
    assert.deepEqual(await tab.clicks(), ['Start Simulated Trading']);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('post-login navigation to the picker triggers a prompt probe', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    tab.url = 'https://trader.tradovate.com/welcome';
    await tab.setHtml(PICKER_HTML);
    e.onNavigate('td-1', tab.url);
    e.schedule('td-1', tab.wc, TD);
    await flush();
    assert.deepEqual(await tab.clicks(), ['Start Simulated Trading']);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('prop-firm login on a non-Tradovate host that lands on trader.tradovate.com after auto-fill', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const panel = { tabId: 'pf-1', platformKey: 'apex-prop', initialUrl: 'https://login.apextrader.example/' };
  const tab = await browserTab('https://login.apextrader.example/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers, 'pf-1', panel);
    assert.equal(tab.typed.length, 2);
    tab.url = 'https://trader.tradovate.com/';
    await tab.setHtml(PICKER_HTML);
    e.onNavigate('pf-1', tab.url);
    e.schedule('pf-1', tab.wc, panel);
    await timers.advance(1500);
    assert.deepEqual(await tab.clicks(), ['Start Simulated Trading']);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('never clicks Live Trading / Start Live Trading or a live-only Launch', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    await tab.setHtml(`<div class="card"><h2>Live Trading</h2><button>Start Live Trading</button><button>Launch</button></div>
      <div class="card"><h2>Funded Live</h2><button>Start</button></div>
      <button aria-label="Start Simulated Trading Live">Go</button>
      <script>window.__clicks=[];document.addEventListener('click',ev=>{const b=ev.target.closest('button');if(b)window.__clicks.push(b.textContent.trim());},true);<\/script>`);
    await timers.advance(10000);
    assert.deepEqual(await tab.clicks(), []);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('"Launch" is clicked only when scoped inside the Simulated Trading card', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    await tab.setHtml(`<div class="picker">
      <div class="card sim"><h3>Simulated Trading</h3><div><button>Launch</button></div></div>
      <div class="card live"><h3>Live Trading</h3><div><button>Launch</button></div></div>
    </div><script>window.__clicks=[];document.addEventListener('click',ev=>{const b=ev.target.closest('button');if(b)window.__clicks.push(b.closest('.card').className);},true);<\/script>`);
    await timers.advance(3000);
    assert.deepEqual(await tab.clicks(), ['card sim']);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('unscoped generic Launch (no Simulated Trading card) is not clicked', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    await tab.setHtml(`<div><h3>Welcome</h3><button>Launch</button></div><script>window.__clicks=[];document.addEventListener('click',ev=>{const b=ev.target.closest('button');if(b)window.__clicks.push('x');},true);<\/script>`);
    await timers.advance(3000);
    assert.deepEqual(await tab.clicks(), []);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('host isolation: never runs on http Tradovate or non-Tradovate hosts', async () => {
  for (const url of ['http://trader.tradovate.com/', 'https://www.topstepx.com/login', 'https://trader.tradovate.com.evil.test/']) {
    const timers = fakeTimers();
    const e = engine(timers);
    const panel = { tabId: 'h', platformKey: 'tradovate', initialUrl: url };
    const tab = await browserTab(url, LOGIN_HTML);
    try {
      await loginAndSubmit(tab, e, timers, 'h', panel);
      await tab.setHtml(PICKER_HTML);
      e.schedule('h', tab.wc, panel);
      await timers.advance(5000);
      assert.deepEqual(await tab.clicks(), [], url);
    } finally { await tab.page.close(); e.dispose(); }
  }
});

bt('host isolation: tab that leaves Tradovate for another https host is not clicked there', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    tab.url = 'https://example.com/';
    await tab.setHtml(PICKER_HTML);
    await timers.advance(3000);
    assert.deepEqual(await tab.clicks(), []);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('respects disabled auto-fill toggle (no fill, no click)', async () => {
  const timers = fakeTimers();
  const enabled = { on: false };
  const e = engine(timers, enabled);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    await tab.setHtml(PICKER_HTML);
    e.schedule('td-1', tab.wc, TD);
    await timers.advance(5000);
    assert.deepEqual(tab.typed, []);
    assert.deepEqual(await tab.clicks(), []);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('toggle turned off after sign-in stops the watch', async () => {
  const timers = fakeTimers();
  const enabled = { on: true };
  const e = engine(timers, enabled);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    enabled.on = false;
    await tab.setHtml(PICKER_HTML);
    await timers.advance(5000);
    assert.deepEqual(await tab.clicks(), []);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('manual login without auto-fill never triggers the click', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', PICKER_HTML);
  try {
    e.schedule('td-1', tab.wc, TD);
    await timers.advance(5000);
    assert.deepEqual(await tab.clicks(), []);
  } finally { await tab.page.close(); e.dispose(); }
});

bt('anti-loop: clicks at most once; later logout + picker again is not re-clicked', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    await tab.setHtml(PICKER_HTML);
    await timers.advance(3000);
    assert.deepEqual(await tab.clicks(), ['Start Simulated Trading']);
    // User logs out, login page returns, auto-fill signs in again, picker shows again.
    tab.url = 'https://trader.tradovate.com/login';
    e.onNavigate('td-1', tab.url);
    await tab.setHtml(LOGIN_HTML);
    e.schedule('td-1', tab.wc, TD);
    await timers.advance(1300);
    await tab.setHtml(PICKER_HTML);
    e.schedule('td-1', tab.wc, TD);
    await timers.advance(10000);
    assert.deepEqual(await tab.clicks(), [], 'picker after later logout is left to the user');
  } finally { await tab.page.close(); e.dispose(); }
});

bt('watch window expires: picker appearing after the window is not clicked', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    await timers.advance(tv.WATCH_WINDOW_MS + 5000);
    await tab.setHtml(PICKER_HTML);
    e.schedule('td-1', tab.wc, TD);
    await timers.advance(5000);
    assert.deepEqual(await tab.clicks(), []);
  } finally { await tab.page.close(); e.dispose(); }
});

for (const [name, html] of [
  ['login error', PICKER_HTML.replace('<div class="mode-picker">', '<div role="alert">Invalid username or password</div><div class="mode-picker">')],
  ['2FA / OTP prompt', PICKER_HTML.replace('<div class="mode-picker">', '<input autocomplete="one-time-code" name="otp"><div class="mode-picker">')],
  ['captcha', PICKER_HTML.replace('<div class="mode-picker">', '<iframe src="https://www.google.com/recaptcha/api2/anchor" title="recaptcha"></iframe><div class="mode-picker">')]
]) {
  bt('stops on ' + name, async () => {
    const timers = fakeTimers();
    const e = engine(timers);
    const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
    try {
      await loginAndSubmit(tab, e, timers);
      await tab.setHtml(html);
      await timers.advance(3000);
      assert.deepEqual(await tab.clicks(), [], name);
      // Even if the blocker goes away, the stopped watch does not resume by itself.
      await tab.setHtml(PICKER_HTML);
      await timers.advance(5000);
      assert.deepEqual(await tab.clicks(), [], name + ' stays stopped');
    } finally { await tab.page.close(); e.dispose(); }
  });
}

bt('disabled or hidden Start Simulated Trading button is not clicked', async () => {
  const timers = fakeTimers();
  const e = engine(timers);
  const tab = await browserTab('https://trader.tradovate.com/', LOGIN_HTML);
  try {
    await loginAndSubmit(tab, e, timers);
    await tab.setHtml(PICKER_HTML.replace('id="sim"', 'id="sim" disabled'));
    await timers.advance(3000);
    assert.deepEqual(await tab.clicks(), []);
    await tab.page.evaluate(() => { const b = document.getElementById('sim'); b.disabled = false; });
    await timers.advance(2000);
    assert.deepEqual(await tab.clicks(), ['Start Simulated Trading']);
  } finally { await tab.page.close(); e.dispose(); }
});
