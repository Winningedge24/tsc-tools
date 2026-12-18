'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { normalizeSymbol, isCryptoSymbol, cleanSymbols, parseFrames, createQuoteService } = require('../src/quotes.cjs');

test('plain crypto tickers normalize to real TradingView pairs; full symbols pass through', () => {
  assert.equal(normalizeSymbol('BTC'), 'BINANCE:BTCUSDT');
  assert.equal(normalizeSymbol('eth'), 'BINANCE:ETHUSDT');
  assert.equal(normalizeSymbol('$SOL'), 'BINANCE:SOLUSDT');
  assert.equal(normalizeSymbol('PEPE'), 'BINANCE:PEPEUSDT');
  assert.equal(normalizeSymbol('SOLUSDT'), 'BINANCE:SOLUSDT');
  assert.equal(normalizeSymbol('BTCUSD'), 'CRYPTO:BTCUSD');
  assert.equal(normalizeSymbol('BINANCE:BTCUSDT'), 'BINANCE:BTCUSDT');
  assert.equal(normalizeSymbol('coinbase:solusd'), 'COINBASE:SOLUSD');
  assert.equal(normalizeSymbol('CRYPTO:BTCUSD'), 'CRYPTO:BTCUSD');
  assert.equal(normalizeSymbol('VANTAGE:NAS100FT'), 'VANTAGE:NAS100FT');
  assert.equal(normalizeSymbol('CME_MINI:NQ1!'), 'CME_MINI:NQ1!');
  assert.equal(normalizeSymbol('AAPL'), null);
  assert.equal(normalizeSymbol('<script>'), null);
  assert.equal(normalizeSymbol(42), null);
  assert.equal(isCryptoSymbol('BINANCE:PEPEUSDT'), true);
  assert.equal(isCryptoSymbol('VANTAGE:NAS100FT'), false);
  assert.deepEqual(cleanSymbols(['BTC', 'BINANCE:BTCUSDT', 'NASDAQ:NVDA', 'junk junk']), ['BINANCE:BTCUSDT', 'NASDAQ:NVDA']);
});

test('TradingView socket frames are split, including heartbeats', () => {
  const a = JSON.stringify({ m: 'qsd', p: ['qs', { n: 'NASDAQ:NVDA', s: 'ok', v: { lp: 1 } }] });
  const text = '~m~' + a.length + '~m~' + a + '~m~4~m~~h~1';
  const frames = parseFrames(text);
  assert.equal(frames.length, 2);
  assert.equal(frames[0].p[1].n, 'NASDAQ:NVDA');
  assert.equal(frames[1].heartbeat, '~h~1');
});

test('quote service caches fresh quotes and serves last good values when offline', async () => {
  let calls = 0;
  let fail = false;
  const svc = createQuoteService({ ttlMs: 20, fetch: async syms => {
    calls++;
    if (fail) return { ok: false, error: 'network-error', quotes: {} };
    const quotes = {};
    for (const s of syms) quotes[s] = { symbol: s, ok: true, last: 100 };
    return { ok: true, quotes };
  } });
  let r = await svc(['BTC', 'VANTAGE:NAS100FT']);
  assert.equal(r.ok, true);
  assert.equal(r.quotes['BINANCE:BTCUSDT'].last, 100);
  await svc(['BTC']);
  assert.equal(calls, 1);
  await new Promise(res => setTimeout(res, 30));
  fail = true;
  r = await svc(['BTC']);
  assert.equal(r.ok, false);
  assert.equal(r.quotes['BINANCE:BTCUSDT'].last, 100);
  assert.equal(r.quotes['BINANCE:BTCUSDT'].stale, true);
});

test('quote IPC is registered and sender-checked; preload exposes quotes', () => {
  const platform = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
  assert.match(platform, /ipcMain\.handle\('tsc:platform-quotes'/);
  assert.match(platform, /tsc:platform-quotes[\s\S]*siteURL\(frame\.url\)/);
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-preload.cjs'), 'utf8');
  assert.match(preload, /quotes: symbols => ipcRenderer\.invoke\('tsc:platform-quotes'/);
});

function loadRendererHelpers() {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  const start = src.indexOf('  /* ---------- Symbols, crypto normalization');
  const end = src.indexOf('  function cryptoPresetRow');
  assert.ok(start > 0 && end > start);
  const ctx = {};
  vm.runInNewContext(src.slice(start, end) + '\nthis.api = { normalizeSymbol, fmtPrice, fmtSigned, fmtPct, fmtVolume, normalizeColumns, isCryptoSymbol };', ctx);
  return ctx.api;
}

test('renderer mirrors crypto normalization and formats sub-cent prices cleanly', () => {
  const api = loadRendererHelpers();
  for (const s of ['BTC', 'eth', 'SOL', 'XRP', 'DOGE', 'PEPE', 'ADA', 'AVAX', 'LINK', 'SUI', 'SHIB', 'BNB', 'BTCUSD', 'SOLUSDT', 'BINANCE:BTCUSDT', 'COINBASE:SOLUSD', 'CRYPTO:BTCUSD', 'VANTAGE:NAS100FT', 'CME_MINI:NQ1!', 'AAPL']) {
    assert.equal(api.normalizeSymbol(s), normalizeSymbol(s), s);
  }
  assert.equal(api.fmtPrice(27401.03), '27,401.03');
  assert.equal(api.fmtPrice(55.48), '55.48');
  assert.equal(api.fmtPrice(0.00000376), '0.00000376');
  assert.equal(api.fmtPrice(0.000012), '0.000012');
  assert.equal(api.fmtPrice(0.00000317), '0.00000317');
  assert.notEqual(api.fmtPrice(0.000012), '0.00');
  assert.equal(api.fmtSigned(-148.75), '−148.75');
  assert.equal(api.fmtSigned(0.00000001), '+0.00000001');
  assert.equal(api.fmtPct(-0.49), '−0.49%');
  assert.equal(api.fmtVolume(126649), '126.6K');
  assert.equal(api.fmtVolume(null), '—');
});

test('watchlist column prefs default to Name / Value / Change and keep one metric', () => {
  const api = loadRendererHelpers();
  assert.deepEqual({ ...api.normalizeColumns(null) }, { last: true, change: true, changePct: false, volume: false, display: 'symbol' });
  const none = api.normalizeColumns({ last: false, change: false, changePct: false, volume: false, display: 'name' });
  assert.equal(none.last, true);
  assert.equal(none.display, 'name');
  const vol = api.normalizeColumns({ last: false, change: false, volume: true });
  assert.equal(vol.volume, true);
  assert.equal(vol.last, false);
});

test('dashboard watchlist is a native table (no market-quotes iframe) and stays desktop-only', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.doesNotMatch(src, /watchFrame\.srcdoc = tvMarketQuotesDoc/);
  assert.match(src, /tp-wl-colsmenu/);
  assert.match(src, /tp-cc-tick-edit/);
  assert.match(src, /tp-cc-syminput/);
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /tradeportal-desktop\.js/);
});
