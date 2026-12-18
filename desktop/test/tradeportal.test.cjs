'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const platformSrc = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
const helperSrc = platformSrc.slice(platformSrc.indexOf('function httpsURL'), platformSrc.indexOf('function allowedNavigation'));
const { topstepxURL, TOPSTEPX_LOGIN } = new Function(helperSrc + '; return { topstepxURL, TOPSTEPX_LOGIN };')();
const root = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

test('TopstepX login URL is the official https login and only TopstepX hosts match', () => {
  assert.equal(TOPSTEPX_LOGIN, 'https://www.topstepx.com/login');
  assert.equal(topstepxURL('https://www.topstepx.com/login'), true);
  assert.equal(topstepxURL('https://topstepx.com/'), true);
  assert.equal(topstepxURL('http://www.topstepx.com/login'), false);
  assert.equal(topstepxURL('https://topstepx.com.evil.example/'), false);
  assert.equal(topstepxURL('https://example.org/'), false);
});

test('desktop IPC action is registered, sender-checked, and opens a dedicated TopstepX window', () => {
  const platform = read('desktop/src/platform.cjs');
  assert.match(platform, /ipcMain\.handle\('tsc:platform-open-topstepx'/);
  assert.match(platform, /event\.sender !== win\.webContents/);
  assert.match(platform, /partition: 'persist:tsc-topstepx'/);
  assert.match(platform, /login\.loadURL\(TOPSTEPX_LOGIN\)/);
  const preload = read('desktop/src/platform-preload.cjs');
  assert.match(preload, /exposeInMainWorld\('tscTradePortal'/);
  assert.match(preload, /ipcRenderer\.invoke\('tsc:platform-open-topstepx'\)/);
});

test('TradePortal skin is desktop-only: loaded by desktop preloads, never linked from site HTML', () => {
  for (const f of ['desktop/src/platform-preload.cjs', 'desktop/src/backtest-preload.cjs']) {
    assert.match(read(f), /assets\/tradeportal-desktop\.js/);
    assert.match(read(f), /textContent='TradePortal'/);
  }
  const html = [];
  const walk = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'desktop') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) html.push(p);
  } };
  walk(root);
  assert.ok(html.length > 5);
  for (const f of html) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /tradeportal-desktop/, f);
  const css = read('desktop/ui/workspace.css');
  assert.match(css, /html\.tsc-desktop\.tp-desktop\[data-theme="dark"\]/);
  assert.match(css, /linear-gradient\(90deg,#4f46e5,#9333ea\)/);
});

test('TradePortal script exposes stats and a safe window.open fallback', () => {
  const src = read('assets/tradeportal-desktop.js');
  assert.match(src, /window\.open\(TOPSTEPX_LOGIN, "_blank", "noopener"\)/);
  const sandbox = { window: {}, document: { documentElement: { classList: { add() {} } }, readyState: 'loading', addEventListener() {} }, navigator: {} };
  vm.runInNewContext(src, sandbox);
  const api = sandbox.window.TPDesktop;
  assert.equal(api.TOPSTEPX_LOGIN, 'https://www.topstepx.com/login');
  const s = api.stats([{ pnl: 100, at: '1' }, { pnl: -50, at: '2' }, { pnl: 50, at: '3' }, { pnl: -25, at: '4' }]);
  assert.equal(s.n, 4);
  assert.equal(s.net, 75);
  assert.equal(s.winRate, 50);
  assert.equal(s.pf, 2);
  assert.equal(s.rr, 2);
  const empty = api.stats([]);
  assert.equal(empty.n, 0);
  assert.equal(empty.winRate, null);
});
