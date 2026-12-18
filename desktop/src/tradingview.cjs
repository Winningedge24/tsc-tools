'use strict';

// Synced "My TradingView" helpers: persistent session partition, chart URL builder,
// login-window navigation allow-list and cookie-based signed-in detection.
const TV_PARTITION = 'persist:tradingview';
const TV_HOME = 'https://www.tradingview.com/chart/';
const TV_SIGNIN = 'https://www.tradingview.com/accounts/signin/';
const TV_SESSION_COOKIES = ['sessionid', 'sessionid_sign'];
// OAuth providers TradingView offers on its sign-in page (Google / Apple / X / ...).
const TV_AUTH_HOSTS = [
  'tradingview.com', 'accounts.google.com', 'accounts.youtube.com', 'appleid.apple.com',
  'x.com', 'twitter.com', 'api.twitter.com', 'www.linkedin.com', 'linkedin.com',
  'www.facebook.com', 'facebook.com', 'login.microsoftonline.com', 'login.live.com'
];
const TV_SYMBOL_RE = /^[A-Z0-9_.-]{1,24}:[A-Z0-9_!.-]{1,32}$/;
const TV_INTERVALS = new Set(['1', '3', '5', '15', '30', '60', '120', '240', 'D', 'W', 'M']);

function httpsURL(raw) {
  try {
    const u = new URL(String(raw));
    return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u : null;
  } catch { return null; }
}

// EXCHANGE:SYMBOL as used by the dashboard watchlist / chart switcher; anything else falls back.
function normalizeTVSymbol(raw, fallback = 'VANTAGE:NAS100FT') {
  if (typeof raw !== 'string') return fallback;
  const s = raw.trim().toUpperCase().replace(/\s+/g, '');
  return TV_SYMBOL_RE.test(s) ? s : fallback;
}

function normalizeTVInterval(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const s = String(raw).trim().toUpperCase();
  return TV_INTERVALS.has(s) ? s : null;
}

// Real (signed-in capable) TradingView chart for the given dashboard symbol.
function tradingViewChartURL(symbol, interval) {
  const u = new URL(TV_HOME);
  u.searchParams.set('symbol', normalizeTVSymbol(symbol));
  const iv = normalizeTVInterval(interval);
  if (iv) u.searchParams.set('interval', iv);
  return u.href;
}

// Login window + its OAuth popups may only navigate to TradingView or known sign-in providers.
function tradingViewLoginURL(raw) {
  const u = httpsURL(raw);
  if (!u) return false;
  const h = u.hostname.toLowerCase();
  return TV_AUTH_HOSTS.some(host => h === host || (host === 'tradingview.com' && h.endsWith('.tradingview.com')));
}

// Embedded <webview> may only show TradingView pages.
function tradingViewPageURL(raw) {
  const u = httpsURL(raw);
  if (!u) return false;
  const h = u.hostname.toLowerCase();
  return h === 'tradingview.com' || h.endsWith('.tradingview.com');
}

// Signed in when TradingView's session cookies exist on a tradingview.com domain.
function tradingViewSignedIn(cookies) {
  if (!Array.isArray(cookies)) return false;
  const found = new Set();
  for (const c of cookies) {
    if (!c || typeof c.name !== 'string' || !c.value) continue;
    const domain = String(c.domain || '').replace(/^\./, '').toLowerCase();
    if (domain !== 'tradingview.com' && !domain.endsWith('.tradingview.com')) continue;
    if (c.expirationDate && c.expirationDate * 1000 < Date.now()) continue;
    if (TV_SESSION_COOKIES.includes(c.name)) found.add(c.name);
  }
  return found.has('sessionid');
}

// Google refuses OAuth inside embedded browsers that advertise Electron; present plain Chrome.
function cleanChromeUserAgent(ua, chromeVersion) {
  let s = String(ua || '').replace(/\s(?:Electron|tsc-tools-desktop|TSCToolsDesktop|TSC Tools Desktop)\/[^\s]+/gi, '');
  const chrome = chromeVersion || (/Chrome\/([\d.]+)/.exec(s) || [])[1];
  if (chrome && !/Chrome\//.test(s)) s += ' Chrome/' + chrome;
  return s.replace(/\s{2,}/g, ' ').trim();
}

module.exports = {
  TV_PARTITION, TV_HOME, TV_SIGNIN, TV_SESSION_COOKIES,
  normalizeTVSymbol, normalizeTVInterval, tradingViewChartURL, tradingViewLoginURL,
  tradingViewPageURL, tradingViewSignedIn, cleanChromeUserAgent
};
