'use strict';
// Live TradePortal quotes for the desktop Watchlist and top ticker strip.
// Source: TradingView's public quote stream (the same feed the TradingView widgets use).
// It covers broker CFDs such as VANTAGE:NAS100FT that the scanner endpoints omit, plus
// crypto pairs. Runs in the Electron main process, so the page CSP/CORS never applies.

const QUOTE_URL = 'wss://data.tradingview.com/socket.io/websocket?from=chart%2F';
const SYMBOL_RE = /^[A-Z0-9_.\-]{1,24}:[A-Z0-9_!.\-]{1,32}$/;
const CRYPTO_BASES = new Set(['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'PEPE', 'ADA', 'AVAX', 'LINK', 'SUI', 'SHIB', 'BNB',
  'LTC', 'DOT', 'TRX', 'TON', 'MATIC', 'POL', 'UNI', 'ATOM', 'NEAR', 'APT', 'ARB', 'OP', 'HBAR', 'XLM', 'BCH', 'ETC', 'FIL', 'ICP']);
const CRYPTO_EXCHANGES = new Set(['BINANCE', 'COINBASE', 'CRYPTO', 'KUCOIN', 'BYBIT', 'BITSTAMP', 'KRAKEN', 'OKX', 'BITFINEX',
  'GEMINI', 'MEXC', 'GATEIO', 'BITGET', 'CRYPTOCAP', 'BINANCEUS', 'HUOBI', 'HTX', 'UPBIT', 'BITMEX', 'DERIBIT']);

// Plain crypto tickers -> a real TradingView pair. "BTC" alone would resolve to a market-cap series.
function normalizeSymbol(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!s || s.length > 60) return null;
  if (s.includes(':')) return SYMBOL_RE.test(s) ? s : null;
  s = s.replace(/^[$#]/, '').replace(/[\/-]/g, '');
  if (!/^[A-Z0-9]{2,20}$/.test(s)) return null;
  if (CRYPTO_BASES.has(s)) return 'BINANCE:' + s + 'USDT';
  const usdt = /^([A-Z0-9]+?)(USDT|USDC)$/.exec(s);
  if (usdt && CRYPTO_BASES.has(usdt[1])) return 'BINANCE:' + s;
  const usd = /^([A-Z0-9]+?)USD$/.exec(s);
  if (usd && CRYPTO_BASES.has(usd[1])) return 'CRYPTO:' + s;
  return null;
}

function isCryptoSymbol(sym) {
  if (typeof sym !== 'string' || !sym.includes(':')) return false;
  return CRYPTO_EXCHANGES.has(sym.split(':')[0]);
}

function cleanSymbols(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list.slice(0, 40)) {
    const s = normalizeSymbol(raw);
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

function frame(obj) {
  const s = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return '~m~' + s.length + '~m~' + s;
}
function message(m, p) { return frame({ m, p }); }

// Split a TradingView socket payload into messages; heartbeat frames are returned as { heartbeat }.
function parseFrames(text) {
  const out = [];
  const re = /~m~(\d+)~m~/g;
  let match;
  while ((match = re.exec(text))) {
    const len = Number(match[1]);
    const start = match.index + match[0].length;
    const body = text.slice(start, start + len);
    re.lastIndex = start + len;
    if (body.startsWith('~h~')) { out.push({ heartbeat: body }); continue; }
    try { out.push(JSON.parse(body)); } catch { /* ignore malformed frames */ }
  }
  return out;
}

function finite(n) { return typeof n === 'number' && Number.isFinite(n) ? n : null; }

function toQuote(symbol, status, v) {
  v = v || {};
  const volume = finite(v.volume);
  return {
    symbol,
    ok: status !== 'error' && finite(v.lp) !== null,
    last: finite(v.lp),
    change: finite(v.ch),
    changePct: finite(v.chp),
    volume: volume !== null && volume < 1e50 ? volume : null,
    description: typeof v.description === 'string' ? v.description : null,
    shortName: typeof v.short_name === 'string' ? v.short_name : null,
    crypto: isCryptoSymbol(symbol)
  };
}

// One short-lived quote session: subscribe, collect snapshots, resolve.
function fetchQuotes(symbols, options = {}) {
  const list = cleanSymbols(symbols);
  const timeoutMs = options.timeoutMs || 8000;
  const WS = options.WebSocket || globalThis.WebSocket;
  if (!list.length) return Promise.resolve({ ok: true, quotes: {}, at: Date.now() });
  if (typeof WS !== 'function') return Promise.resolve({ ok: false, error: 'websocket-unavailable', quotes: {} });
  return new Promise(resolve => {
    const quotes = {};
    const done = new Set();
    let ws;
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws && ws.close(); } catch {}
      const complete = list.every(s => quotes[s]);
      resolve({ ok: !error || complete, error: complete ? undefined : error, quotes, at: Date.now() });
    };
    const timer = setTimeout(() => finish('timeout'), timeoutMs);
    try {
      ws = new WS(QUOTE_URL, { headers: { Origin: 'https://www.tradingview.com', 'User-Agent': 'Mozilla/5.0' } });
    } catch (e) { finish('connect-failed'); return; }
    const session = 'qs_tp_' + Math.random().toString(36).slice(2, 12);
    ws.addEventListener('open', () => {
      try {
        ws.send(message('set_auth_token', ['unauthorized_user_token']));
        ws.send(message('quote_create_session', [session]));
        ws.send(message('quote_set_fields', [session, 'lp', 'ch', 'chp', 'volume', 'description', 'short_name']));
        ws.send(message('quote_add_symbols', [session, ...list]));
      } catch { finish('send-failed'); }
    });
    ws.addEventListener('message', event => {
      const text = typeof event.data === 'string' ? event.data : String(event.data);
      for (const item of parseFrames(text)) {
        if (item.heartbeat) { try { ws.send(frame(item.heartbeat)); } catch {} continue; }
        if (item.m === 'qsd' && Array.isArray(item.p) && item.p[1]) {
          const d = item.p[1];
          if (!list.includes(d.n)) continue;
          const prev = quotes[d.n];
          const merged = Object.assign({}, prev && prev._raw, d.v || {});
          const q = toQuote(d.n, d.s, merged);
          q._raw = merged;
          quotes[d.n] = q;
        } else if (item.m === 'quote_completed' && Array.isArray(item.p)) {
          done.add(item.p[1]);
          if (done.size >= list.length) finish();
        }
      }
    });
    ws.addEventListener('error', () => finish('network-error'));
    ws.addEventListener('close', () => finish('closed'));
  }).then(result => {
    for (const q of Object.values(result.quotes)) delete q._raw;
    return result;
  });
}

// Small cache so the watchlist and ticker strip polling together share one upstream session.
function createQuoteService({ ttlMs = 8000, fetch = fetchQuotes } = {}) {
  let cache = new Map();
  let inflight = null;
  return async function getQuotes(symbols) {
    const list = cleanSymbols(symbols);
    const now = Date.now();
    const missing = list.filter(s => !(cache.has(s) && now - cache.get(s).at < ttlMs));
    let error;
    if (missing.length) {
      if (inflight) await inflight.catch(() => {});
      const still = list.filter(s => !(cache.has(s) && Date.now() - cache.get(s).at < ttlMs));
      if (still.length) {
        inflight = fetch(still);
        try {
          const res = await inflight;
          const at = Date.now();
          for (const [s, q] of Object.entries(res.quotes || {})) if (q && q.ok) cache.set(s, { at, q });
          if (!res.ok) error = res.error || 'unavailable';
        } catch (e) { error = 'unavailable'; }
        inflight = null;
      }
    }
    const quotes = {};
    let stale = false;
    for (const s of list) {
      const hit = cache.get(s);
      if (hit) { quotes[s] = Object.assign({}, hit.q, { stale: Date.now() - hit.at >= ttlMs }); if (quotes[s].stale) stale = true; }
    }
    if (cache.size > 200) cache = new Map([...cache].slice(-100));
    return { ok: !error, error, stale, quotes, at: Date.now() };
  };
}

module.exports = { normalizeSymbol, isCryptoSymbol, cleanSymbols, parseFrames, fetchQuotes, createQuoteService, CRYPTO_BASES };
