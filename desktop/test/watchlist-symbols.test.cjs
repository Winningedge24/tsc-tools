'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSymbolService, yahooToTradingView, builtinExact } = require('../src/symbols.cjs');

const root = path.resolve(__dirname, '..', '..');
// Always normalize Windows CRLF so multi-line regexes behave the same on every OS.
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

function fakeFetch(map) {
  return async url => {
    const q = new URL(url).searchParams.get('q').toUpperCase();
    if (map === 'offline') throw new Error('ENOTFOUND');
    return { ok: true, json: async () => ({ quotes: map[q] || [] }) };
  };
}
const YAHOO = {
  TSLA: [{ symbol: 'TSLA', exchange: 'NMS', quoteType: 'EQUITY', shortname: 'Tesla, Inc.' }],
  JPM: [{ symbol: 'JPM', exchange: 'NYQ', quoteType: 'EQUITY', shortname: 'JP Morgan Chase & Co.' }],
  SPY: [{ symbol: 'SPY', exchange: 'PCX', quoteType: 'ETF', shortname: 'SPDR S&P 500 ETF' }],
  'BRK-B': [{ symbol: 'BRK-B', exchange: 'NYQ', quoteType: 'EQUITY', shortname: 'Berkshire Hathaway Inc.' }],
  APPLE: [{ symbol: 'AAPL', exchange: 'NMS', quoteType: 'EQUITY', shortname: 'Apple Inc.' }],
  NVDA: [{ symbol: 'NVDA', exchange: 'NGM', quoteType: 'EQUITY', shortname: 'NVIDIA Corporation' }]
};

test('built-in resolution: futures, crypto, metals/FX, indices', async () => {
  const svc = createSymbolService({ fetch: fakeFetch('offline') });
  const cases = {
    MNQ: 'CME_MINI:MNQ1!', NQ: 'CME_MINI:NQ1!', ES: 'CME_MINI:ES1!', MES: 'CME_MINI:MES1!', YM: 'CBOT_MINI:YM1!', MYM: 'CBOT_MINI:MYM1!',
    RTY: 'CME_MINI:RTY1!', GC: 'COMEX:GC1!', MGC: 'COMEX:MGC1!', CL: 'NYMEX:CL1!', SI: 'COMEX:SI1!',
    GOLD: 'OANDA:XAUUSD', SILVER: 'OANDA:XAGUSD', US30: 'FOREXCOM:DJI', SPX: 'FOREXCOM:SPXUSD', SP500: 'FOREXCOM:SPXUSD', NAS100: 'VANTAGE:NAS100FT',
    BTC: 'BINANCE:BTCUSDT', ETH: 'BINANCE:ETHUSDT', SOL: 'BINANCE:SOLUSDT', XRP: 'BINANCE:XRPUSDT', DOGE: 'BINANCE:DOGEUSDT',
    EURUSD: 'OANDA:EURUSD', GBPUSD: 'OANDA:GBPUSD', USDJPY: 'OANDA:USDJPY', DXY: 'TVC:DXY'
  };
  for (const [input, symbol] of Object.entries(cases)) {
    const r = await svc.resolve(input.toLowerCase());
    assert.equal(r.ok, true, input);
    assert.equal(r.symbol, symbol, input);
    assert.equal(r.source, 'builtin', input);
  }
  assert.equal((await svc.resolve('mnq')).label, 'MNQ');
  assert.equal((await svc.resolve('gold')).label, 'GOLD');
});

test('explicit EXCHANGE:SYMBOL passes through unchanged; invalid explicit input is rejected', async () => {
  const svc = createSymbolService({ fetch: fakeFetch('offline') });
  for (const s of ['VANTAGE:NAS100FT', 'nasdaq:tsla', 'CME_MINI:MNQ1!']) {
    const r = await svc.resolve(s);
    assert.equal(r.symbol, s.toUpperCase());
    assert.equal(r.source, 'explicit');
  }
  assert.equal((await svc.resolve('BAD EXCH:<x>')).ok, false);
});

test('Yahoo exchange mapping: NMS/NGM -> NASDAQ, NYQ -> NYSE, PCX/ASE/BTS -> AMEX', () => {
  assert.equal(yahooToTradingView({ symbol: 'TSLA', exchange: 'NMS', quoteType: 'EQUITY' }).symbol, 'NASDAQ:TSLA');
  assert.equal(yahooToTradingView({ symbol: 'NVDA', exchange: 'NGM', quoteType: 'EQUITY' }).symbol, 'NASDAQ:NVDA');
  assert.equal(yahooToTradingView({ symbol: 'JPM', exchange: 'NYQ', quoteType: 'EQUITY' }).symbol, 'NYSE:JPM');
  assert.equal(yahooToTradingView({ symbol: 'SPY', exchange: 'PCX', quoteType: 'ETF' }).symbol, 'AMEX:SPY');
  assert.equal(yahooToTradingView({ symbol: 'XYZ', exchange: 'ASE', quoteType: 'EQUITY' }).symbol, 'AMEX:XYZ');
  assert.equal(yahooToTradingView({ symbol: 'SPYI', exchange: 'BTS', quoteType: 'ETF' }).symbol, 'AMEX:SPYI');
  assert.equal(yahooToTradingView({ symbol: 'BRK-B', exchange: 'NYQ', quoteType: 'EQUITY' }).symbol, 'NYSE:BRK.B');
  assert.equal(yahooToTradingView({ symbol: 'BTC-USD', exchange: 'CCC', quoteType: 'CRYPTOCURRENCY' }).symbol, 'BINANCE:BTCUSDT');
  assert.equal(yahooToTradingView({ symbol: 'EURUSD=X', exchange: 'CCY', quoteType: 'CURRENCY' }).symbol, 'OANDA:EURUSD');
  assert.equal(yahooToTradingView({ symbol: 'SAP.DE', exchange: 'GER', quoteType: 'EQUITY' }), null);
  assert.equal(yahooToTradingView({ symbol: 'AAPL270115C', exchange: 'OPR', quoteType: 'OPTION' }), null);
});

test('plain stock / ETF tickers and company names resolve through Yahoo search', async () => {
  const svc = createSymbolService({ fetch: fakeFetch(YAHOO) });
  assert.equal((await svc.resolve('TSLA')).symbol, 'NASDAQ:TSLA');
  assert.equal((await svc.resolve('jpm')).symbol, 'NYSE:JPM');
  assert.equal((await svc.resolve('SPY')).symbol, 'AMEX:SPY');
  assert.equal((await svc.resolve('BRK.B')).symbol, 'NYSE:BRK.B');
  const apple = await svc.resolve('apple');
  assert.equal(apple.symbol, 'NASDAQ:AAPL');
  assert.equal(apple.label, 'AAPL');
});

test('offline lookup falls back to saving the plain ticker instead of failing', async () => {
  const svc = createSymbolService({ fetch: fakeFetch('offline') });
  const r = await svc.resolve('TSLA');
  assert.equal(r.ok, true);
  assert.equal(r.symbol, 'TSLA');
  assert.equal(r.unresolved, true);
  assert.equal(r.source, 'offline');
  // Built-ins still resolve offline.
  assert.equal((await svc.resolve('MNQ')).symbol, 'CME_MINI:MNQ1!');
});

test('search merges built-ins with mapped Yahoo results and survives offline', async () => {
  const online = createSymbolService({ fetch: fakeFetch({ TSLA: YAHOO.TSLA.concat([{ symbol: 'TSLA.TO', exchange: 'TOR', quoteType: 'EQUITY' }]) }) });
  const r = await online.search('tsla');
  assert.deepEqual(r.results.map(x => x.symbol), ['NASDAQ:TSLA']);
  assert.equal(r.results[0].badge, 'NASDAQ');
  const gold = await online.search('gold');
  assert.equal(gold.results[0].symbol, 'OANDA:XAUUSD');
  const offline = await createSymbolService({ fetch: fakeFetch('offline') }).search('mn');
  assert.equal(offline.offline, true);
  assert.equal(offline.results[0].symbol, 'CME_MINI:MNQ1!');
  assert.equal(offline.results[0].badge, 'CME Futures');
  assert.ok(builtinExact('XAUUSD'));
});

test('IPC wiring: platform.cjs + preload expose sender-checked symbol search/resolve', () => {
  const platform = read('desktop/src/platform.cjs');
  assert.match(platform, /require\('\.\/symbols\.cjs'\)/);
  assert.match(platform, /ipcMain\.handle\('tsc:platform-symbol-search'/);
  assert.match(platform, /ipcMain\.handle\('tsc:platform-symbol-resolve'/);
  assert.match(platform, /tsc:platform-symbol-search[\s\S]*?symbolSenderOk\(event\)/);
  assert.match(platform, /symbolSenderOk[\s\S]*?siteURL\(frame\.url\)/);
  const preload = read('desktop/src/platform-preload.cjs');
  assert.match(preload, /symbolSearch: query => ipcRenderer\.invoke\('tsc:platform-symbol-search'/);
  assert.match(preload, /symbolResolve: query => ipcRenderer\.invoke\('tsc:platform-symbol-resolve'/);
  assert.match(read('desktop/package.json'), /node --check src\/symbols\.cjs/);
});

test('Edit Watchlist UI: friendly label, dark live dropdown, async auto-resolve', () => {
  const all = read('assets/tradeportal-desktop.js');
  const wlStart = all.indexOf('editWlBtn.addEventListener("click"');
  const ui = all.slice(wlStart, all.indexOf('upgradePlainWatchlist();', wlStart));
  assert.ok(ui.length > 500);
  assert.match(ui, /"Ticker or symbol"/);
  assert.match(ui, /placeholder = "e\.g\. TSLA, NVDA, MNQ, BTC, or Gold"/);
  assert.doesNotMatch(ui, /TradingView symbol \(EXCHANGE:SYMBOL\) or crypto ticker/);
  assert.match(ui, /"Short label \(optional\)"/);
  assert.match(ui, /tp-sym-drop/);
  assert.match(ui, /setTimeout\(runSearch, 200\)/);
  assert.match(all, /bridge\.symbolSearch\(t\)/);
  assert.match(all, /bridge\.symbolResolve\(t\)/);
  assert.match(ui, /resolveSymbolAsync\(typed\)/);
  assert.match(all, /upgradePlainWatchlist\(\);/);
  const css = read('desktop/ui/workspace.css');
  const block = css.slice(css.indexOf('plain-ticker live search dropdown'));
  assert.match(block, /\.tp-sym-drop \{[^}]*background: #0d0f1e/);
  assert.match(block, /\.tp-sym-opt\.is-active \{ background: #1a1e3d/);
  // No white / very light backgrounds in the dropdown styles.
  assert.doesNotMatch(block, /background:\s*(#fff\b|#ffffff\b|white\b|#f[0-9a-f]{5}\b)/i);
});

function rendererSandbox(bridge) {
  const sandbox = {
    window: { tscTradePortal: bridge },
    document: { documentElement: { classList: { add() {} } }, readyState: 'loading', addEventListener() {} },
    navigator: {}, Intl
  };
  vm.runInNewContext(read('assets/tradeportal-desktop.js'), sandbox);
  return sandbox;
}

test('renderer resolves plain tickers locally and via the bridge, keeping offline plain tickers', async () => {
  const calls = [];
  const bridge = {
    symbolResolve: async q => { calls.push(q); return q.toUpperCase() === 'TSLA' ? { ok: true, symbol: 'NASDAQ:TSLA', label: 'TSLA' } : { ok: true, symbol: q.toUpperCase(), label: q.toUpperCase(), unresolved: true }; },
    symbolSearch: async () => ({ ok: true, results: [{ symbol: 'NASDAQ:TSLA', ticker: 'TSLA', name: 'Tesla, Inc.', badge: 'NASDAQ' }] })
  };
  const sb = rendererSandbox(bridge);
  const tp = sb.window.TPDesktop.watchlistSymbols;
  assert.equal(tp.resolveLocal('mnq').symbol, 'CME_MINI:MNQ1!');
  assert.equal(tp.resolveLocal('mnq').label, 'MNQ');
  assert.equal(tp.resolveLocal('BTC').symbol, 'BINANCE:BTCUSDT');
  assert.equal(tp.resolveLocal('VANTAGE:NAS100FT').symbol, 'VANTAGE:NAS100FT');
  assert.equal(tp.resolveLocal('TSLA'), null);
  assert.equal((await tp.resolve('TSLA')).symbol, 'NASDAQ:TSLA');
  assert.equal((await tp.resolve('gold')).symbol, 'OANDA:XAUUSD');
  assert.deepEqual(calls, ['TSLA']);
  const zz = await tp.resolve('ZZZQ');
  assert.equal(zz.symbol, 'ZZZQ');
  assert.equal(zz.unresolved, true);
  const found = await tp.search('tsla');
  assert.equal(found[0].symbol, 'NASDAQ:TSLA');
  assert.equal(tp.stored('TSLA'), 'TSLA');
  assert.equal(tp.stored('MNQ'), 'CME_MINI:MNQ1!');
  assert.equal(tp.stored('NASDAQ:AAPL'), 'NASDAQ:AAPL');

  const noBridge = rendererSandbox(undefined).window.TPDesktop.watchlistSymbols;
  assert.equal((await noBridge.resolve('ES')).symbol, 'CME_MINI:ES1!');
  const off = await noBridge.resolve('NVDA');
  assert.equal(off.symbol, 'NVDA');
  assert.equal(off.unresolved, true);
});
