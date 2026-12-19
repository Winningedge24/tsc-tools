'use strict';

// Login-page detection + native auto-type for Live Trading browser panels.
//
// Security model (same invariants as Saved Logins):
// - Credentials are decrypted only inside the main process (saved-logins.getAutoFillCredentials)
//   and are typed with native webContents.insertText() into a field this module focused.
// - The page probe is a CONSTANT read-only script: it never receives credentials and only
//   reports which empty login fields exist. Focusing uses a constant script too, so no
//   decrypted value is ever interpolated into executeJavaScript().
// - Nothing is ever submitted: no click on Sign In / Next, no Enter key.

const { isAuthPopupUrl, sanitizePlatformKey } = require('./platform-browser.cjs');

const RETRY_DELAYS_MS = [250, 1100];
const FIELD_DELAY_MS = 40;
const FOCUS_SETTLE_MS = 30;
const STATUS_MESSAGE = 'Auto-filled saved login — click Sign In';

// Extra registrable domains that belong to a known platform (beyond the panel's start URL).
const PLATFORM_DOMAINS = {
  topstepx: ['topstepx.com', 'topstep.com'],
  tradingview: ['tradingview.com'],
  tradovate: ['tradovate.com'],
  ninjatrader: ['ninjatrader.com']
};

// Social / third-party identity providers can appear in OAuth popups, but TradePortal never
// auto-types a saved broker login into them.
const THIRD_PARTY_IDP = [
  'google.com', 'youtube.com', 'apple.com', 'microsoftonline.com', 'live.com', 'microsoft.com',
  'x.com', 'twitter.com', 'facebook.com', 'linkedin.com', 'github.com', 'discord.com'
];

// Paths that clearly indicate a login / sign-in / auth step (used for email-only step 1).
const LOGIN_PATH_RE = /(^|[\/_.\-#?=&])(log-?in|sign-?in|auth|authorize|oauth|sso|sessions?)([\/_.\-#?=&]|$)/i;
const AUTH_HOST_PREFIXES = ['auth.', 'login.', 'sso.', 'id.', 'oauth.', 'accounts.', 'signin.', 'identity.'];

function registrableDomain(hostname) {
  const parts = String(hostname || '').toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const last2 = parts.slice(-2).join('.');
  if (/^(co|com|org|net|ac|gov)\.[a-z]{2}$/.test(last2) && parts.length >= 3) return parts.slice(-3).join('.');
  return last2;
}

function hostMatches(hostname, domain) {
  const h = String(hostname || '').toLowerCase();
  const d = String(domain || '').toLowerCase();
  return !!d && (h === d || h.endsWith('.' + d));
}

// Only HTTPS pages on the panel's own platform domain (or the same registrable domain as the
// panel's start URL), or an official auth/SSO host reached inside that panel.
// panel: { platformKey, initialUrl, url }
function isAllowedLoginHost(currentUrl, panel = {}) {
  if (typeof currentUrl !== 'string' || !currentUrl) return false;
  let u;
  try { u = new URL(currentUrl); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  if (!h) return false;
  if (THIRD_PARTY_IDP.some(d => hostMatches(h, d))) return false;

  const key = sanitizePlatformKey(panel.platformKey, panel.initialUrl || '');
  const domains = new Set(PLATFORM_DOMAINS[key] || []);
  // Only the panel's start URL defines its domain; the current tab URL may already be a third-party page.
  for (const ref of [panel.initialUrl]) {
    try {
      const r = new URL(String(ref || ''));
      if (r.protocol === 'https:' || r.protocol === 'http:') {
        const root = registrableDomain(r.hostname);
        if (root && root.includes('.')) domains.add(root);
      }
    } catch {}
  }
  for (const d of domains) if (hostMatches(h, d)) return true;

  // Official auth subdomain / SSO host (auth0, okta, b2clogin, ...), loaded inside this panel.
  return isAuthPopupUrl(currentUrl, '') === true;
}

function looksLikeLoginUrl(currentUrl) {
  try {
    const u = new URL(String(currentUrl || ''));
    const h = u.hostname.toLowerCase();
    if (AUTH_HOST_PREFIXES.some(p => h.startsWith(p))) return true;
    return LOGIN_PATH_RE.test(u.pathname + u.search + u.hash);
  } catch { return false; }
}

// Constant read-only probe. Temporarily marks candidate fields with a data attribute that
// the constant focus script reads. Returns booleans only.
const PROBE_SCRIPT = String.raw`(() => {
  const MARK = 'data-tsc-autofill-target';
  document.querySelectorAll('[' + MARK + ']').forEach(e => e.removeAttribute(MARK));
  const visible = el => {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
    return true;
  };
  const empty = el => String(el.value || '').trim() === '';
  const inputs = Array.from(document.querySelectorAll('input')).filter(visible);
  const pwAll = inputs.filter(el => el.type === 'password');
  const pw = pwAll.find(empty) || null;
  const textLike = el => ['text', 'email', 'tel', ''].includes(String(el.getAttribute('type') || '').toLowerCase());
  const userRe = /e-?mail|user|login|account|logon/i;
  const hint = el => [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), el.getAttribute('autocomplete')]
    .map(v => String(v || '')).join(' ');
  const isStrong = el => el.type === 'email' || /^(username|email)$/i.test(el.getAttribute('autocomplete') || '');
  const candidates = inputs.filter(el => el.type !== 'password' && textLike(el));
  let user = candidates.filter(el => isStrong(el)).find(empty) || null;
  if (!user) user = candidates.filter(el => userRe.test(hint(el))).find(empty) || null;
  const pwRef = pw || pwAll[0] || null;
  let preceding = false;
  if (!user && pwRef) {
    const scope = pwRef.form || document;
    const before = candidates.filter(el => scope.contains(el) && (el.compareDocumentPosition(pwRef) & Node.DOCUMENT_POSITION_FOLLOWING));
    const prev = before[before.length - 1];
    if (prev) { preceding = true; if (empty(prev)) user = prev; }
  }
  const usernamePresent = preceding || candidates.some(el => isStrong(el) || userRe.test(hint(el)));
  let loginForm = false;
  const formEl = (pwRef && pwRef.form) || (user && user.form) || null;
  if (formEl) {
    const meta = [formEl.id, formEl.className, formEl.getAttribute('action'), formEl.getAttribute('name')].map(v => String(v || '')).join(' ');
    if (/log-?in|sign-?in|auth/i.test(meta)) loginForm = true;
    if (!loginForm && Array.from(formEl.querySelectorAll('button, input[type=submit]')).some(b => /log\s?in|sign\s?in|continue|next/i.test(b.textContent || b.value || ''))) loginForm = true;
  }
  if (user) user.setAttribute(MARK, 'username');
  if (pw) pw.setAttribute(MARK, 'password');
  return {
    usernameField: !!user,
    usernamePresent,
    passwordField: !!pw,
    passwordPresent: pwAll.length > 0,
    loginForm
  };
})()`;

function focusScript(kind) {
  const k = kind === 'password' ? 'password' : 'username';
  return `(() => { const el = document.querySelector('[data-tsc-autofill-target="${k}"]'); if (!el || el.disabled || el.readOnly || String(el.value || '').trim() !== '') return false; el.focus(); return document.activeElement === el; })()`;
}

const CLEANUP_SCRIPT = `(() => { document.querySelectorAll('[data-tsc-autofill-target]').forEach(e => e.removeAttribute('data-tsc-autofill-target')); return true; })()`;

// Decide which fields to fill from a probe result.
function planFill(probe, currentUrl, alreadyFilled) {
  if (!probe || typeof probe !== 'object') return [];
  const done = alreadyFilled || new Set();
  const plan = [];
  if (probe.passwordPresent) {
    if (probe.usernameField && !done.has('username')) plan.push('username');
    if (probe.passwordField && !done.has('password')) plan.push('password');
    return plan;
  }
  // Email-only step of a two-step login: require a clear login/auth context.
  if (probe.usernameField && !done.has('username') && (looksLikeLoginUrl(currentUrl) || probe.loginForm)) plan.push('username');
  return plan;
}

function createLoginAutoFill(options = {}) {
  const getCredentials = typeof options.getCredentials === 'function' ? options.getCredentials : () => null;
  const hasAutoFill = typeof options.hasAutoFill === 'function' ? options.hasAutoFill : () => true;
  const notify = typeof options.notify === 'function' ? options.notify : () => {};
  const setTimer = options.setTimeout || setTimeout;
  const clearTimer = options.clearTimeout || clearTimeout;
  const retryDelays = Array.isArray(options.retryDelays) ? options.retryDelays : RETRY_DELAYS_MS;
  const fieldDelayMs = options.fieldDelayMs !== undefined ? options.fieldDelayMs : FIELD_DELAY_MS;
  const focusSettleMs = options.focusSettleMs !== undefined ? options.focusSettleMs : FOCUS_SETTLE_MS;
  const states = new Map(); // key -> state

  const wait = ms => ms > 0 ? new Promise(resolve => setTimer(resolve, ms)) : Promise.resolve();

  function stateFor(key) {
    let s = states.get(key);
    if (!s) {
      s = { timers: [], gen: 0, filledUrl: null, filled: new Set(), busy: false };
      states.set(key, s);
    }
    return s;
  }

  function cancelTimers(s) {
    for (const t of s.timers) { try { clearTimer(t); } catch {} }
    s.timers = [];
  }

  function urlKey(raw) {
    try { const u = new URL(String(raw || '')); return u.origin + u.pathname + u.search; } catch { return String(raw || ''); }
  }

  function currentUrl(wc) {
    try { return typeof wc.getURL === 'function' ? wc.getURL() : ''; } catch { return ''; }
  }

  function alive(wc) {
    try { return !!wc && !(typeof wc.isDestroyed === 'function' && wc.isDestroyed()); } catch { return false; }
  }

  async function attempt(key, wc, panel) {
    const s = states.get(key);
    if (!s || !alive(wc)) return { filled: [] };
    const gen = s.gen;
    const url = currentUrl(wc);
    if (!isAllowedLoginHost(url, panel)) return { filled: [], skipped: 'host' };
    const platformKey = panel.platformKey;
    if (!hasAutoFill(platformKey)) return { filled: [], skipped: 'no-autofill-login' };
    if (s.busy) return { filled: [], skipped: 'busy' };
    const uk = urlKey(url);
    if (s.filledUrl !== uk) { s.filledUrl = uk; s.filled = new Set(); }
    if (s.filled.has('username') && s.filled.has('password')) return { filled: [], skipped: 'already-filled' };
    s.busy = true;
    const filledNow = [];
    const stale = () => gen !== s.gen || !alive(wc) || urlKey(currentUrl(wc)) !== uk;
    try {
      let probe;
      try { probe = await wc.executeJavaScript(PROBE_SCRIPT, false); } catch { return { filled: [] }; }
      if (stale()) return { filled: [] };
      const plan = planFill(probe, url, s.filled);
      if (!plan.length) return { filled: [] };
      const creds = getCredentials(platformKey);
      if (!creds || typeof creds !== 'object') return { filled: [] };
      for (const field of plan) {
        const value = field === 'password' ? creds.password : creds.username;
        if (typeof value !== 'string' || !value) continue;
        if (stale() || !isAllowedLoginHost(currentUrl(wc), panel)) break;
        let focused = false;
        try { focused = (await wc.executeJavaScript(focusScript(field), false)) === true; } catch { focused = false; }
        if (!focused) continue;
        await wait(focusSettleMs);
        if (stale()) break;
        // Re-check focus/emptiness right before typing (constant script, no credentials).
        try { focused = (await wc.executeJavaScript(focusScript(field), false)) === true; } catch { focused = false; }
        if (!focused) continue;
        // Mark before typing so a failure can never cause a retry loop on this URL.
        s.filled.add(field);
        try { await wc.insertText(value); filledNow.push(field); } catch {}
        await wait(fieldDelayMs);
      }
      try { if (alive(wc)) await wc.executeJavaScript(CLEANUP_SCRIPT, false); } catch {}
    } finally {
      s.busy = false;
    }
    if (filledNow.length) {
      const twoStepPending = filledNow.includes('username') && !s.filled.has('password');
      const message = twoStepPending ? 'Auto-filled saved email — click Next / Continue' : STATUS_MESSAGE;
      try { notify({ tabId: panel.tabId || key, platformKey, fields: filledNow.slice(), message }); } catch {}
      // Once something was typed on this page, cancel pending retries.
      cancelTimers(s);
    }
    return { filled: filledNow };
  }

  // Schedule SPA-friendly retries after a load / in-page navigation.
  function schedule(key, wc, panel) {
    const s = stateFor(key);
    cancelTimers(s);
    const snap = { tabId: panel.tabId, platformKey: panel.platformKey, initialUrl: panel.initialUrl, url: panel.url };
    for (const d of retryDelays) {
      const t = setTimer(() => { attempt(key, wc, snap).catch(() => {}); }, d);
      if (t && typeof t.unref === 'function') t.unref();
      s.timers.push(t);
    }
  }

  function onNavigate(key, url) {
    const s = stateFor(key);
    cancelTimers(s);
    s.gen += 1;
    const uk = urlKey(url);
    if (s.filledUrl && s.filledUrl !== uk) { s.filledUrl = null; s.filled = new Set(); }
  }

  // User explicitly reloaded / re-opened the panel: allow one fresh auto-fill.
  function resetFilled(key) {
    const s = states.get(key);
    if (s) { s.filledUrl = null; s.filled = new Set(); }
  }

  function detach(key) {
    const s = states.get(key);
    if (s) { cancelTimers(s); s.gen += 1; }
    states.delete(key);
  }

  function dispose() {
    for (const s of states.values()) { cancelTimers(s); s.gen += 1; }
    states.clear();
  }

  return { schedule, attempt, onNavigate, resetFilled, detach, dispose };
}

module.exports = {
  createLoginAutoFill,
  isAllowedLoginHost,
  looksLikeLoginUrl,
  planFill,
  PROBE_SCRIPT,
  focusScript,
  CLEANUP_SCRIPT,
  RETRY_DELAYS_MS,
  STATUS_MESSAGE
};
