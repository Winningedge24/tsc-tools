'use strict';

// Tradovate post-login "Start Simulated Trading" auto-click.
//
// After login-page auto-fill types a saved login on an HTTPS tradovate.com page, Tradovate's
// trader SPA shows a mode picker ("Simulated Trading" / "Live Trading") without a guaranteed
// full navigation. This helper polls a CONSTANT page script for a short window and clicks the
// visible, enabled "Start Simulated Trading" action once.
//
// Safety:
// - Only HTTPS tradovate.com / *.tradovate.com pages, and only after auto-fill actually typed
//   credentials in this tab (the auto-fill engine checks the per-account auto-fill toggle).
// - Never clicks Live Trading / Start Live Trading / funded / evaluation controls. Generic
//   "Launch" / "Start" buttons are only used when clearly scoped inside a Simulated Trading
//   card that does not mention live trading.
// - At most one click per tab: once clicked (or once the trading workspace is detected), the
//   tab is done for good, so a later logout / mode switch never triggers another click.
// - Stops the watch on a visible login error, 2FA/OTP prompt or captcha, and when the window ends.
// - The page script is constant: no credentials or user input are interpolated.

const POLL_INTERVAL_MS = 700;
const WATCH_WINDOW_MS = 90000;

function isTradovateHttpsUrl(raw) {
  if (typeof raw !== 'string' || !raw) return false;
  let u;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  return h === 'tradovate.com' || h.endsWith('.tradovate.com');
}

// Constant script. Returns { status, clicked } where status is one of:
// 'clicked' | 'none' | 'error' | 'challenge' | 'workspace'.
const SIM_CLICK_SCRIPT = String.raw`(() => {
  const norm = v => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const visible = el => {
    if (!el || !el.getBoundingClientRect) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) !== 0;
  };
  const enabled = el => !el.disabled && el.getAttribute('aria-disabled') !== 'true';
  const label = el => norm((el.tagName === 'INPUT' ? el.value : el.textContent) || el.getAttribute('aria-label') || el.getAttribute('title') || '');
  const bodyText = String((document.body && document.body.innerText) || '');

  // Visible login error: never continue a failed login.
  const errors = Array.from(document.querySelectorAll('[role=alert], [aria-live=assertive], [class*="error" i], [class*="invalid" i], [id*="error" i], .Mui-error, [aria-invalid="true"]')).filter(visible);
  if (errors.some(el => el.tagName === 'INPUT' ? el.getAttribute('aria-invalid') === 'true' : String(el.textContent || '').trim().length > 0)) return { status: 'error', clicked: false };
  if (/incorrect (e-?mail|username|password|credentials)|invalid (e-?mail|username|password|credentials|login)|wrong password|login failed|too many (attempts|failed)|account (is )?locked/i.test(bodyText)) return { status: 'error', clicked: false };

  // 2FA / OTP / captcha / verification step: never click.
  const inputs = Array.from(document.querySelectorAll('input')).filter(visible);
  const challengeField = inputs.some(el => {
    if (el.getAttribute('autocomplete') === 'one-time-code') return true;
    const hint = [el.name, el.id, el.placeholder, el.getAttribute('aria-label')].map(v => String(v || '')).join(' ');
    return /\b(otp|2fa|mfa|totp)\b|one[- ]?time|verification|authenticator|security code|passcode|two[- ]factor|captcha/i.test(hint);
  });
  const challengeFrame = Array.from(document.querySelectorAll('iframe')).some(f => visible(f) && /recaptcha|hcaptcha|captcha|challenge|turnstile|arkoselabs/i.test(String(f.src || '') + ' ' + String(f.title || '')));
  const challengeBox = Array.from(document.querySelectorAll('.g-recaptcha, .h-captcha, .cf-turnstile, [class*="captcha" i]')).some(visible);
  const challengeText = /two[- ]factor|verification code|one[- ]time (code|password)|authenticator app|enter (the )?(code|otp)/i.test(bodyText);
  if (challengeField || challengeFrame || challengeBox || challengeText) return { status: 'challenge', clicked: false };

  const LIVE = /\blive\b|funded|evaluation|\beval\b|real money/;
  const ACTIONABLE = 'button, a, [role=button], input[type=button], input[type=submit], [tabindex]';
  const SIM_LABEL = /^start simulated( trading)?$/;
  const GENERIC_LABEL = /^(launch|start|start trading|enter|select|continue|go)$/;
  const candidates = Array.from(document.querySelectorAll(ACTIONABLE)).filter(el => visible(el) && enabled(el));

  // 1) Direct "Start Simulated Trading" control.
  for (const el of candidates) {
    const names = [label(el), norm(el.getAttribute('aria-label')), norm(el.getAttribute('title'))];
    if (names.some(n => SIM_LABEL.test(n)) && !names.some(n => LIVE.test(n))) {
      el.click();
      return { status: 'clicked', clicked: true };
    }
  }

  // 2) Generic action ("Launch" / "Start") scoped strictly inside a Simulated Trading card.
  for (const el of candidates) {
    if (!GENERIC_LABEL.test(label(el))) continue;
    let node = el.parentElement;
    let scoped = false;
    for (let depth = 0; node && node !== document.body && depth < 6; depth++, node = node.parentElement) {
      const t = norm(node.innerText || node.textContent);
      if (LIVE.test(t)) break;               // reached a container that also holds Live Trading
      if (/\bsimulated trading\b/.test(t)) { scoped = true; break; }
      if (node.matches && node.matches(ACTIONABLE) && node !== el) break; // another control owns this scope
    }
    if (scoped) {
      el.click();
      return { status: 'clicked', clicked: true };
    }
  }

  // Already inside the trading workspace (picker gone): nothing to click.
  const passwordField = inputs.some(el => el.type === 'password');
  if (!passwordField && !/simulated trading|live trading/i.test(bodyText)) {
    const workspace = document.querySelector('[class*="workspace" i], [class*="trading-app" i], [data-testid*="workspace" i], .lm_goldenlayout, [class*="order-ticket" i], [class*="dom-ladder" i]');
    if (workspace && visible(workspace)) return { status: 'workspace', clicked: false };
  }
  return { status: 'none', clicked: false };
})()`;

function createTradovateSimLauncher(options = {}) {
  const hasAutoFill = typeof options.hasAutoFill === 'function' ? options.hasAutoFill : () => true;
  const setTimer = options.setTimeout || setTimeout;
  const clearTimer = options.clearTimeout || clearTimeout;
  const now = typeof options.now === 'function' ? options.now : Date.now;
  const intervalMs = options.intervalMs !== undefined ? options.intervalMs : POLL_INTERVAL_MS;
  const windowMs = options.windowMs !== undefined ? options.windowMs : WATCH_WINDOW_MS;
  const states = new Map(); // key -> { phase, until, timer, panel, wc, polling }

  function stateFor(key) {
    let s = states.get(key);
    if (!s) { s = { phase: 'idle', until: 0, timer: null, panel: null, wc: null, polling: false }; states.set(key, s); }
    return s;
  }
  function stopTimer(s) { if (s.timer) { try { clearTimer(s.timer); } catch {} s.timer = null; } }
  function alive(wc) { try { return !!wc && !(typeof wc.isDestroyed === 'function' && wc.isDestroyed()); } catch { return false; } }
  function currentUrl(wc) { try { return typeof wc.getURL === 'function' ? wc.getURL() : ''; } catch { return ''; } }

  function finish(s, phase) { stopTimer(s); s.phase = phase; }

  function scheduleNext(key, s) {
    stopTimer(s);
    if (s.phase !== 'watching') return;
    const t = setTimer(() => { s.timer = null; poll(key).catch(() => {}); }, intervalMs);
    if (t && typeof t.unref === 'function') t.unref();
    s.timer = t;
  }

  async function poll(key) {
    const s = states.get(key);
    if (!s || s.phase !== 'watching' || s.polling) return;
    const wc = s.wc;
    if (!alive(wc)) { finish(s, 'idle'); return; }
    if (now() > s.until) { finish(s, 'expired'); return; }
    const url = currentUrl(wc);
    // Left Tradovate (e.g. redirected elsewhere): pause this tick, keep the window.
    if (!isTradovateHttpsUrl(url)) { scheduleNext(key, s); return; }
    if (!hasAutoFill(s.panel && s.panel.platformKey)) { finish(s, 'idle'); return; }
    s.polling = true;
    let res = null;
    try { res = await wc.executeJavaScript(SIM_CLICK_SCRIPT, true); } catch { res = null; }
    finally { s.polling = false; }
    if (states.get(key) !== s || s.phase !== 'watching') return;
    const status = res && typeof res === 'object' ? res.status : 'none';
    if (status === 'clicked' && res.clicked === true) { finish(s, 'done'); return; }
    if (status === 'workspace') { finish(s, 'done'); return; }
    if (status === 'error' || status === 'challenge') { finish(s, 'idle'); return; }
    if (now() > s.until) { finish(s, 'expired'); return; }
    scheduleNext(key, s);
  }

  // Called by the auto-fill engine right after it typed saved credentials on a page.
  function onAutoFilled(key, wc, panel) {
    const s = stateFor(key);
    if (s.phase === 'done' || s.phase === 'expired') return false;
    if (!alive(wc)) return false;
    if (!hasAutoFill(panel && panel.platformKey)) return false;
    s.wc = wc;
    s.panel = { tabId: panel.tabId, platformKey: panel.platformKey, initialUrl: panel.initialUrl };
    s.until = now() + windowMs;
    stopTimer(s);
    if (!isTradovateHttpsUrl(currentUrl(wc))) {
      // Auto-fill ran on a non-Tradovate login host (e.g. a prop-firm login) in this tab:
      // arm, and start watching only if the tab then lands on HTTPS Tradovate within the window.
      s.phase = 'armed';
      const t0 = setTimer(() => { s.timer = null; if (s.phase === 'armed') s.phase = 'expired'; }, windowMs);
      if (t0 && typeof t0.unref === 'function') t0.unref();
      s.timer = t0;
      return true;
    }
    s.phase = 'watching';
    // First probe shortly after submit so the SPA can render the picker.
    const t = setTimer(() => { s.timer = null; poll(key).catch(() => {}); }, Math.min(intervalMs, 500));
    if (t && typeof t.unref === 'function') t.unref();
    s.timer = t;
    return true;
  }

  // Called on load / navigation: probe promptly if a watch is active in this tab.
  function onPageEvent(key, wc) {
    const s = states.get(key);
    if (!s) return;
    if (wc) s.wc = wc;
    if (s.phase === 'armed') {
      if (now() > s.until) { finish(s, 'expired'); return; }
      if (!alive(s.wc) || !isTradovateHttpsUrl(currentUrl(s.wc))) return;
      if (!hasAutoFill(s.panel && s.panel.platformKey)) { finish(s, 'idle'); return; }
      s.phase = 'watching';
    }
    if (s.phase !== 'watching') return;
    if (now() > s.until) { finish(s, 'expired'); return; }
    stopTimer(s);
    poll(key).catch(() => {});
  }

  function detach(key) {
    const s = states.get(key);
    if (s) stopTimer(s);
    states.delete(key);
  }
  function dispose() { for (const s of states.values()) stopTimer(s); states.clear(); }
  function phaseOf(key) { const s = states.get(key); return s ? s.phase : 'idle'; }

  return { onAutoFilled, onPageEvent, detach, dispose, phaseOf };
}

module.exports = { createTradovateSimLauncher, isTradovateHttpsUrl, SIM_CLICK_SCRIPT, POLL_INTERVAL_MS, WATCH_WINDOW_MS };
