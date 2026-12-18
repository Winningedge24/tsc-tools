'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tv = require('../src/tradingview.cjs');

test('chart URL maps dashboard symbols to the real TradingView chart', () => {
  assert.equal(tv.tradingViewChartURL('VANTAGE:NAS100FT'), 'https://www.tradingview.com/chart/?symbol=VANTAGE%3ANAS100FT');
  assert.equal(tv.tradingViewChartURL('binance:btcusdt', '15'), 'https://www.tradingview.com/chart/?symbol=BINANCE%3ABTCUSDT&interval=15');
  assert.equal(tv.tradingViewChartURL('CME_MINI:NQ1!', 'D'), 'https://www.tradingview.com/chart/?symbol=CME_MINI%3ANQ1%21&interval=D');
  assert.equal(tv.tradingViewChartURL('javascript:alert(1)'), 'https://www.tradingview.com/chart/?symbol=VANTAGE%3ANAS100FT');
  assert.equal(tv.tradingViewChartURL(null, '999'), 'https://www.tradingview.com/chart/?symbol=VANTAGE%3ANAS100FT');
});

test('login navigation allows TradingView + OAuth providers only', () => {
  for (const ok of ['https://www.tradingview.com/accounts/signin/', 'https://s.tradingview.com/x', 'https://accounts.google.com/o/oauth2/v2/auth', 'https://appleid.apple.com/auth/authorize']) assert.equal(tv.tradingViewLoginURL(ok), true, ok);
  for (const bad of ['http://www.tradingview.com/', 'https://eviltradingview.com/', 'https://tradingview.com.evil.io/', 'https://example.com/', 'file:///etc/passwd', 'javascript:alert(1)']) assert.equal(tv.tradingViewLoginURL(bad), false, bad);
  assert.equal(tv.tradingViewPageURL('https://accounts.google.com/'), false);
  assert.equal(tv.tradingViewPageURL('https://www.tradingview.com/chart/'), true);
});

test('signed-in detection uses TradingView session cookies', () => {
  assert.equal(tv.tradingViewSignedIn([]), false);
  assert.equal(tv.tradingViewSignedIn([{ name: 'sessionid', value: 'abc', domain: '.tradingview.com' }]), true);
  assert.equal(tv.tradingViewSignedIn([{ name: 'sessionid', value: 'abc', domain: '.example.com' }]), false);
  assert.equal(tv.tradingViewSignedIn([{ name: 'sessionid', value: '', domain: '.tradingview.com' }]), false);
  assert.equal(tv.tradingViewSignedIn([{ name: 'sessionid', value: 'abc', domain: '.tradingview.com', expirationDate: 1 }]), false);
  assert.equal(tv.tradingViewSignedIn([{ name: 'sessionid_sign', value: 'sig', domain: '.tradingview.com' }]), false);
  assert.equal(tv.tradingViewSignedIn([{ name: 'sessionid', value: 'abc', domain: '.tradingview.com' }, { name: 'sessionid_sign', value: 'sig', domain: '.tradingview.com' }]), true);
  assert.equal(tv.tradingViewSignedIn([{ name: 'tv_ecuid', value: 'x', domain: '.tradingview.com' }]), false);
});

test('user agent drops Electron/app tokens for Google sign-in', () => {
  const ua = tv.cleanChromeUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) tsc-tools-desktop/0.1.0 Chrome/140.0.0.0 Electron/45.8.0 Safari/537.36');
  assert.doesNotMatch(ua, /Electron|tsc-tools-desktop/);
  assert.match(ua, /Chrome\/140\.0\.0\.0 Safari\/537\.36$/);
});

test('desktop wiring: persistent partition, webview guard, preload API', () => {
  const platform = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
  assert.match(platform, /webviewTag: true/);
  assert.match(platform, /will-attach-webview/);
  for (const ch of ['tsc:open-tradingview-login', 'tsc:tradingview-auth-status', 'tsc:tradingview-sign-out']) assert.ok(platform.includes(ch), ch);
  assert.equal(tv.TV_PARTITION, 'persist:tradingview');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-preload.cjs'), 'utf8');
  for (const fn of ['openTradingViewLogin', 'getTradingViewStatus', 'signOutTradingView']) assert.ok(preload.includes(fn), fn);
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  // Dashboard chart is public-only: no embedded "My TradingView" <webview> / chart-mode toggle.
  assert.doesNotMatch(ui, /createElement("webview")/);
  assert.doesNotMatch(ui, /tp-cc-tvmode|My TradingView|tp-chart-mode-v1/);
  const browser = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-browser.cjs'), 'utf8');
  assert.ok(browser.includes("if (key === 'tradingview') return tv.TV_PARTITION;"));
  assert.match(ui, /TradingView Login/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8'), /tradeportal-desktop\.js/);
});
