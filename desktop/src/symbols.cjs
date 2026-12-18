'use strict';
// Plain ticker / name -> TradingView symbol resolution for the desktop Edit Watchlist.
// 1. Explicit EXCHANGE:SYMBOL passes through unchanged.
// 2. Built-in map for common futures, indices, metals, crypto and FX (instant, works offline).
// 3. Yahoo Finance's public symbol search (same public endpoints style as the quote feed) for
//    stocks / ETFs, mapping Yahoo exchange codes to TradingView exchanges.
// Runs in the Electron main process so page CSP/CORS never applies.

const SYMBOL_RE = /^[A-Z0-9_.\-]{1,24}:[A-Z0-9_!.\-]{1,32}$/;
const SEARCH_URL = 'https://query1.finance.yahoo.com/v1/finance/search';

const CRYPTO = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'PEPE', 'ADA', 'AVAX', 'LINK', 'SUI', 'SHIB', 'BNB',
  'LTC', 'DOT', 'TRX', 'TON', 'MATIC', 'POL', 'UNI', 'ATOM', 'NEAR', 'APT', 'ARB', 'OP', 'HBAR', 'XLM', 'BCH', 'ETC', 'FIL', 'ICP'];
const CRYPTO_NAMES = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', DOGE: 'Dogecoin', PEPE: 'Pepe', ADA: 'Cardano',
  AVAX: 'Avalanche', LINK: 'Chainlink', SUI: 'Sui', SHIB: 'Shiba Inu', BNB: 'BNB', LTC: 'Litecoin', DOT: 'Polkadot', TRX: 'TRON',
  TON: 'Toncoin', MATIC: 'Polygon', POL: 'Polygon', UNI: 'Uniswap', ATOM: 'Cosmos', NEAR: 'NEAR Protocol', APT: 'Aptos', ARB: 'Arbitrum',
  OP: 'Optimism', HBAR: 'Hedera', XLM: 'Stellar', BCH: 'Bitcoin Cash', ETC: 'Ethereum Classic', FIL: 'Filecoin', ICP: 'Internet Computer' };

// key, TradingView symbol, name, badge, extra aliases
const BUILTIN = [
  ['MNQ', 'CME_MINI:MNQ1!', 'Micro E-mini Nasdaq-100 Futures', 'CME Futures', ['MNQ1!']],
  ['NQ', 'CME_MINI:NQ1!', 'E-mini Nasdaq-100 Futures', 'CME Futures', ['NQ1!']],
  ['MES', 'CME_MINI:MES1!', 'Micro E-mini S&P 500 Futures', 'CME Futures', ['MES1!']],
  ['ES', 'CME_MINI:ES1!', 'E-mini S&P 500 Futures', 'CME Futures', ['ES1!']],
  ['MYM', 'CBOT_MINI:MYM1!', 'Micro E-mini Dow Futures', 'CME Futures', ['MYM1!']],
  ['YM', 'CBOT_MINI:YM1!', 'E-mini Dow Futures', 'CME Futures', ['YM1!']],
  ['M2K', 'CME_MINI:M2K1!', 'Micro E-mini Russell 2000 Futures', 'CME Futures', []],
  ['RTY', 'CME_MINI:RTY1!', 'E-mini Russell 2000 Futures', 'CME Futures', []],
  ['MGC', 'COMEX:MGC1!', 'Micro Gold Futures', 'CME Futures', []],
  ['GC', 'COMEX:GC1!', 'Gold Futures', 'CME Futures', []],
  ['SIL', 'COMEX:SIL1!', 'Micro Silver Futures', 'CME Futures', []],
  ['SI', 'COMEX:SI1!', 'Silver Futures', 'CME Futures', []],
  ['MCL', 'NYMEX:MCL1!', 'Micro WTI Crude Oil Futures', 'CME Futures', []],
  ['CL', 'NYMEX:CL1!', 'Crude Oil Futures', 'CME Futures', []],
  ['NG', 'NYMEX:NG1!', 'Natural Gas Futures', 'CME Futures', []],
  ['HG', 'COMEX:HG1!', 'Copper Futures', 'CME Futures', []],
  ['NAS100', 'VANTAGE:NAS100FT', 'Nasdaq 100', 'Index', ['NAS100FT', 'NDX', 'USTEC', 'US100']],
  ['SPX', 'FOREXCOM:SPXUSD', 'S&P 500', 'Index', ['SP500', 'SPX500', 'US500']],
  ['US30', 'FOREXCOM:DJI', 'Dow Jones 30', 'Index', ['DJI', 'DOW']],
  ['GOLD', 'OANDA:XAUUSD', 'Gold Spot / US Dollar', 'FX/Metals', ['XAUUSD', 'XAU']],
  ['SILVER', 'OANDA:XAGUSD', 'Silver Spot / US Dollar', 'FX/Metals', ['XAGUSD', 'XAG']],
  ['DXY', 'TVC:DXY', 'US Dollar Index', 'Index', ['USDOLLAR']],
  ...CRYPTO.map(c => [c, 'BINANCE:' + c + 'USDT', CRYPTO_NAMES[c] || c, 'Crypto', [c + 'USDT', c + 'USD']]),
  ['EURUSD', 'OANDA:EURUSD', 'Euro / US Dollar', 'FX/Metals', []],
  ['GBPUSD', 'OANDA:GBPUSD', 'British Pound / US Dollar', 'FX/Metals', []],
  ['USDJPY', 'OANDA:USDJPY', 'US Dollar / Japanese Yen', 'FX/Metals', []],
  ['USDCAD', 'OANDA:USDCAD', 'US Dollar / Canadian Dollar', 'FX/Metals', []],
  ['AUDUSD', 'OANDA:AUDUSD', 'Australian Dollar / US Dollar', 'FX/Metals', []],
  ['NZDUSD', 'OANDA:NZDUSD', 'New Zealand Dollar / US Dollar', 'FX/Metals', []],
  ['USDCHF', 'OANDA:USDCHF', 'US Dollar / Swiss Franc', 'FX/Metals', []],
  ['EURJPY', 'OANDA:EURJPY', 'Euro / Japanese Yen', 'FX/Metals', []],
  ['GBPJPY', 'OANDA:GBPJPY', 'British Pound / Japanese Yen', 'FX/Metals', []]
].map(([key, symbol, name, badge, aliases]) => ({ key, symbol, name, badge, aliases }));

const YAHOO_EXCHANGE = {
  NMS: 'NASDAQ', NGM: 'NASDAQ', NCM: 'NASDAQ', NGS: 'NASDAQ', NAS: 'NASDAQ',
  NYQ: 'NYSE',
  PCX: 'AMEX', ASE: 'AMEX', BTS: 'AMEX',
  CME: 'CME', CMX: 'COMEX', NYM: 'NYMEX', CBT: 'CBOT', NYB: 'ICEUS'
};

function cleanInput(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 60);
}
function plainKey(raw) {
  return cleanInput(raw).toUpperCase().replace(/\s+/g, '').replace(/^[$#]/, '').replace(/\//g, '');
}
function shortOf(symbol) { return String(symbol).split(':').pop(); }
function labelFor(symbol, key) {
  const short = shortOf(symbol).replace(/1!$/, '');
  return (key || short).slice(0, 14);
}

function explicitSymbol(raw) {
  const s = cleanInput(raw).toUpperCase().replace(/\s+/g, '');
  if (!s.includes(':')) return null;
  return SYMBOL_RE.test(s) ? s : null;
}

function builtinExact(raw) {
  const k = plainKey(raw);
  if (!k) return null;
  for (const b of BUILTIN) {
    if (b.key === k || b.aliases.includes(k)) return b;
  }
  // BTC-USD / ETH-USDT style
  const m = /^([A-Z0-9]+)-(USD|USDT)$/.exec(k);
  if (m && CRYPTO.includes(m[1])) return BUILTIN.find(b => b.key === m[1]);
  return null;
}

function builtinSearch(raw, limit = 8) {
  const q = cleanInput(raw).toUpperCase();
  if (!q) return [];
  const compact = q.replace(/\s+/g, '');
  const out = [];
  for (const b of BUILTIN) {
    const keys = [b.key, ...b.aliases];
    let score = 0;
    if (keys.includes(compact)) score = 3;
    else if (keys.some(k => k.startsWith(compact))) score = 2;
    else if (b.name.toUpperCase().includes(q) && q.length >= 3) score = 1;
    if (score) out.push({ score, item: { symbol: b.symbol, ticker: b.key, name: b.name, badge: b.badge } });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit).map(x => x.item);
}

// Yahoo quote -> TradingView symbol (US stocks/ETFs, plus a few continuous futures / FX / crypto).
function yahooToTradingView(q) {
  if (!q || typeof q.symbol !== 'string') return null;
  const ysym = q.symbol.toUpperCase();
  const type = String(q.quoteType || '').toUpperCase();
  const name = String(q.shortname || q.longname || q.symbol).trim();
  if (type === 'CRYPTOCURRENCY') {
    const m = /^([A-Z0-9]+)-USD[T]?$/.exec(ysym);
    if (!m) return null;
    return { symbol: 'BINANCE:' + m[1] + 'USDT', ticker: m[1], name, badge: 'Crypto' };
  }
  if (type === 'CURRENCY') {
    const m = /^([A-Z]{6})=X$/.exec(ysym);
    if (!m) return null;
    return { symbol: 'OANDA:' + m[1], ticker: m[1], name, badge: 'FX/Metals' };
  }
  if (type === 'FUTURE') {
    const m = /^([A-Z0-9]+)=F$/.exec(ysym);
    if (!m) return null;
    const hit = builtinExact(m[1]);
    if (hit) return { symbol: hit.symbol, ticker: hit.key, name: hit.name, badge: hit.badge };
    const ex = YAHOO_EXCHANGE[q.exchange];
    if (!ex || !['CME', 'COMEX', 'NYMEX', 'CBOT'].includes(ex)) return null;
    return { symbol: ex + ':' + m[1] + '1!', ticker: m[1], name, badge: 'CME Futures' };
  }
  if (type !== 'EQUITY' && type !== 'ETF') return null;
  const ex = YAHOO_EXCHANGE[q.exchange];
  if (!ex || !['NASDAQ', 'NYSE', 'AMEX'].includes(ex)) return null;
  if (!/^[A-Z0-9.\-]{1,12}$/.test(ysym)) return null;
  const ticker = ysym.replace(/-/g, '.'); // Yahoo BRK-B -> TradingView BRK.B
  if (!/^[A-Z0-9.]{1,12}$/.test(ticker)) return null;
  return { symbol: ex + ':' + ticker, ticker, name, badge: ex };
}

async function yahooSearch(query, options = {}) {
  const fetchFn = options.fetch || globalThis.fetch;
  const timeoutMs = options.timeoutMs || 4000;
  if (typeof fetchFn !== 'function') throw new Error('fetch-unavailable');
  const url = SEARCH_URL + '?q=' + encodeURIComponent(query) + '&quotesCount=10&newsCount=0&listsCount=0&enableFuzzyQuery=false';
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(url, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined });
    if (!res || !res.ok) throw new Error('http-' + (res && res.status));
    const data = await res.json();
    return Array.isArray(data && data.quotes) ? data.quotes : [];
  } finally { if (timer) clearTimeout(timer); }
}

function dedupe(items) {
  const seen = new Set();
  return items.filter(it => it && it.symbol && !seen.has(it.symbol) && seen.add(it.symbol));
}

function createSymbolService(options = {}) {
  const cache = new Map();
  const TTL = 10 * 60 * 1000;
  async function yahoo(query) {
    const key = query.toUpperCase();
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.quotes;
    const quotes = await yahooSearch(query, options);
    cache.set(key, { at: Date.now(), quotes });
    if (cache.size > 100) cache.delete(cache.keys().next().value);
    return quotes;
  }

  async function search(raw) {
    const q = cleanInput(raw);
    if (!q || explicitSymbol(q)) return { ok: true, results: [] };
    const local = builtinSearch(q);
    let remote = [];
    let offline = false;
    try { remote = (await yahoo(/^[A-Z]{1,5}\.[A-Z]$/.test(plainKey(q)) ? plainKey(q).replace(".", "-") : q)).map(yahooToTradingView).filter(Boolean); } catch { offline = true; }
    return { ok: true, offline, results: dedupe([...local, ...remote]).slice(0, 8) };
  }

  async function resolve(raw) {
    const explicit = explicitSymbol(raw);
    if (explicit) return { ok: true, symbol: explicit, label: labelFor(explicit), source: 'explicit' };
    const plain = plainKey(raw);
    if (!plain) return { ok: false, error: 'empty' };
    const b = builtinExact(raw);
    if (b) return { ok: true, symbol: b.symbol, label: b.key, source: 'builtin' };
    // Company / asset names ("apple", "tesla", "berkshire") may resolve to the best match; tickers need an exact match.
    const nameQuery = /\s/.test(cleanInput(raw)) || plain.length >= 5;
    if (!/^[A-Z0-9.\-]{1,20}$/.test(plain)) return { ok: false, error: 'invalid' };
    try {
      const query = /^[A-Z]{1,5}\.[A-Z]$/.test(plain) ? plain.replace('.', '-') : cleanInput(raw); // BRK.B -> Yahoo BRK-B
      const quotes = await yahoo(query);
      const mapped = quotes.map(q => ({ q, tv: yahooToTradingView(q) })).filter(x => x.tv);
      const want = plain.replace(/-/g, '.');
      const exact = mapped.find(x => x.tv.ticker === want);
      // A company name ("apple", "tesla") resolves to Yahoo's top mapped match.
      const ql = cleanInput(raw).toLowerCase();
      const named = nameQuery ? mapped.find(x => String(x.tv.name || '').toLowerCase().includes(ql)) : null;
      const pick = exact || named;
      if (pick) return { ok: true, symbol: pick.tv.symbol, label: pick.tv.ticker.slice(0, 14), source: 'yahoo' };
      // Lookup worked but nothing matched: keep a plain ticker that looks like a US ticker.
      if (/^[A-Z][A-Z0-9.\-]{0,9}$/.test(plain)) return { ok: true, symbol: plain, label: plain.slice(0, 14), source: 'plain', unresolved: true };
      return { ok: false, error: 'not-found' };
    } catch {
      if (/^[A-Z][A-Z0-9.\-]{0,9}$/.test(plain)) return { ok: true, symbol: plain, label: plain.slice(0, 14), source: 'offline', unresolved: true };
      return { ok: false, error: 'offline' };
    }
  }

  return { search, resolve };
}

module.exports = { BUILTIN, YAHOO_EXCHANGE, explicitSymbol, builtinExact, builtinSearch, yahooToTradingView, yahooSearch, createSymbolService };
