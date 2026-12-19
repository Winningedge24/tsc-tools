'use strict';

// TopstepX Trades -> Export auto-finder for the Journal "Open TopstepX" export flow.
//
// Safety model:
// - Only armed by an explicit Journal export action (arm), for one panel, with a finite
//   search budget. Disarmed as soon as Export is clicked, on cancel/close, or on timeout.
// - The DOM probe is a CONSTANT script that runs ONLY on HTTPS topstepx.com / *.topstepx.com.
//   It never runs on login.topstep.com or any other site; while the panel is on a login /
//   auth page the helper stays armed and waits for the workspace.
// - It clicks at most two things: the "Trades" tab and the Trades panel's "Export" button.
//   It never clicks anything inside a dialog/modal (so never the final Export/Download
//   confirmation), never presses Enter, and never touches order / trading controls.
// - Status events carry only a state name, tab id and the journal name; no page data.

const ARM_TIMEOUT_MS = 60 * 1000;      // search budget on the TopstepX workspace
const MAX_ARMED_MS = 15 * 60 * 1000;   // hard cap including time spent on the login page
const POLL_MS = 500;
const AFTER_TAB_CLICK_MS = 350;
const MAX_TAB_CLICKS = 3;

function topstepWorkspaceHost(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
    const h = u.hostname.toLowerCase();
    return h === 'topstepx.com' || h.endsWith('.topstepx.com');
  } catch { return false; }
}

// HTTPS login / auth page (e.g. login.topstep.com, or www.topstepx.com/login).
function isLoginLikeUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (/^(login|auth|sso|signin|accounts|id)\./.test(h)) return true;
    return /(^|[\/_.\-#?=&])(log-?in|sign-?in|auth|authorize|oauth|sso)([\/_.\-#?=&]|$)/i.test(u.pathname + u.search + u.hash);
  } catch { return false; }
}

// Constant probe. The only variable part is one fixed boolean chosen by the main process.
function probeScript(opts = {}) {
  const allowTab = opts.allowTab !== false;
  return String.raw`(() => {
  const ALLOW_TAB = ${allowTab ? 'true' : 'false'};
  const visible = el => {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) !== 0;
  };
  const text = el => String(el.innerText !== undefined ? el.innerText : (el.textContent || '')).replace(/\s+/g, ' ').trim();
  const label = el => [text(el), el.getAttribute('aria-label'), el.getAttribute('title'), el.tagName === 'INPUT' ? el.value : '']
    .map(v => String(v || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const disabled = el => !!el.disabled || el.getAttribute('aria-disabled') === 'true';
  // Login form still on screen: do nothing yet.
  if (Array.from(document.querySelectorAll('input[type=password]')).some(visible)) return { result: 'login' };
  const DIALOG = '[role=dialog], [aria-modal="true"], dialog[open], .MuiDialog-root, .MuiModal-root, .modal.show';
  const dialogs = Array.from(document.querySelectorAll(DIALOG)).filter(visible);
  const inDialog = el => dialogs.some(d => d.contains(el));
  // An export dialog already open (date range + Export / Download): leave it to the user.
  const exportDialogOpen = dialogs.some(d => {
    const t = text(d);
    if (!/export|download/i.test(t)) return false;
    return /date|range|from|start|end/i.test(t) || !!d.querySelector('input[type=date], input[type=datetime-local], [class*="date" i], [class*="calendar" i], [class*="picker" i]');
  });
  if (exportDialogOpen) return { result: 'dialog-open' };
  const clickable = Array.from(document.querySelectorAll('button, [role=tab], [role=button], a, input[type=button], input[type=submit], .MuiTab-root, .MuiButton-root'))
    .filter(el => visible(el) && !disabled(el));
  {
    const EXPORT = /^(export|export csv|export trades|export to csv)$/i;
    const BAD = /flatten|cancel|close|sell|buy|order|position|liquidat|reverse|delete|remove/i;
    const hit = clickable.find(el => !inDialog(el) && !BAD.test(label(el).join(' ')) && label(el).some(l => EXPORT.test(l)));
    if (hit) { hit.click(); return { result: 'clicked-export' }; }
  }
  if (ALLOW_TAB) {
    const tabs = clickable.filter(el => !inDialog(el) && text(el).toLowerCase() === 'trades');
    const tab = tabs.find(el => el.getAttribute('role') === 'tab' || /tab/i.test(String(el.className || '')) || (el.parentElement && el.parentElement.getAttribute && el.parentElement.getAttribute('role') === 'tablist')) || tabs[0];
    if (tab) {
      const cls = String(tab.className || '');
      const active = tab.getAttribute('aria-selected') === 'true' || /(^|[\s_-])(active|selected)([\s_-]|$)|Mui-selected/i.test(cls);
      if (active) return { result: 'tab-active' };
      tab.click();
      return { result: 'clicked-tab' };
    }
  }
  return { result: 'none' };
})()`;
}

function createTopstepExportHelper(options = {}) {
  const getTab = typeof options.getTab === 'function' ? options.getTab : () => null;
  const notify = typeof options.notify === 'function' ? options.notify : () => {};
  const setTimer = options.setTimeout || setTimeout;
  const now = options.now || Date.now;
  const armTimeoutMs = options.armTimeoutMs || ARM_TIMEOUT_MS;
  const maxArmedMs = options.maxArmedMs || MAX_ARMED_MS;
  const pollMs = options.pollMs || POLL_MS;
  const afterTabMs = options.afterTabMs !== undefined ? options.afterTabMs : AFTER_TAB_CLICK_MS;
  const sessions = new Map(); // tabId -> session
  const last = new Map();     // tabId -> last status (for UI refresh / retry)

  const wait = ms => new Promise(resolve => { const t = setTimer(resolve, ms); if (t && typeof t.unref === 'function') t.unref(); });

  function emit(tabId, state, journalName) {
    const info = { tabId: String(tabId || ''), state, journalName: String(journalName || '').slice(0, 60) };
    last.set(tabId, info);
    try { notify(info); } catch {}
  }

  function wcOf(tab) {
    try {
      const wc = tab && tab.view && tab.view.webContents;
      return wc && !(typeof wc.isDestroyed === 'function' && wc.isDestroyed()) ? wc : null;
    } catch { return null; }
  }

  function currentUrl(wc, tab) {
    try { return (wc && typeof wc.getURL === 'function' && wc.getURL()) || (tab && tab.url) || ''; } catch { return (tab && tab.url) || ''; }
  }

  function stop(tabId, state) {
    const s = sessions.get(tabId);
    if (!s) return false;
    s.stopped = true;
    sessions.delete(tabId);
    if (state) emit(tabId, state, s.journalName);
    return true;
  }

  function setState(tabId, s, state) {
    if (s.state === state) return;
    s.state = state;
    emit(tabId, state, s.journalName);
  }

  async function run(tabId, s) {
    if (s.running) return;
    s.running = true;
    try {
      while (!s.stopped && sessions.get(tabId) === s) {
        const tab = getTab(tabId);
        if (!tab) { stop(tabId, 'cancelled'); return; }
        const t = now();
        if (t - s.startedAt > maxArmedMs) { stop(tabId, 'not-found'); return; }
        const wc = wcOf(tab);
        const url = currentUrl(wc, tab);
        // Login / auth redirect (e.g. login.topstep.com) or still loading: stay armed, never probe.
        if (!wc || !topstepWorkspaceHost(url) || isLoginLikeUrl(url)) {
          s.searchStartedAt = null;
          setState(tabId, s, 'waiting-login');
          await wait(pollMs);
          continue;
        }
        if (s.searchStartedAt === null) s.searchStartedAt = t;
        if (t - s.searchStartedAt > armTimeoutMs) { stop(tabId, 'not-found'); return; }
        setState(tabId, s, 'searching');
        let probe = null;
        try {
          probe = await wc.executeJavaScript(probeScript({ allowTab: s.tabClicks < MAX_TAB_CLICKS }), true);
        } catch { probe = null; }
        if (s.stopped || sessions.get(tabId) !== s) return;
        // Ignore a result if the panel navigated away from the workspace meanwhile.
        const after = currentUrl(wc, tab);
        if (!topstepWorkspaceHost(after) || isLoginLikeUrl(after)) { await wait(pollMs); continue; }
        const result = probe && typeof probe === 'object' ? probe.result : 'none';
        if (result === 'clicked-export' || result === 'dialog-open') { stop(tabId, 'opened-export'); return; }
        if (result === 'login') {
          s.searchStartedAt = null;
          setState(tabId, s, 'waiting-login');
        }
        if (result === 'clicked-tab') {
          s.tabClicks += 1;
          await wait(afterTabMs);
          continue;
        }
        await wait(pollMs);
      }
    } finally {
      s.running = false;
    }
  }

  // Explicit user action only (Journal -> Open TopstepX).
  function arm(tabId, intent = {}) {
    if (typeof tabId !== 'string' || !tabId) return { ok: false, error: 'No TopstepX panel.' };
    const tab = getTab(tabId);
    if (!tab || tab.platformKey !== 'topstepx') return { ok: false, error: 'Not a TopstepX panel.' };
    stop(tabId, null);
    const s = {
      journalName: String((intent && intent.journalName) || '').slice(0, 60),
      startedAt: now(),
      searchStartedAt: null,
      tabClicks: 0,
      state: '',
      stopped: false,
      running: false
    };
    sessions.set(tabId, s);
    void run(tabId, s);
    return { ok: true };
  }

  function retry(tabId) {
    const prev = last.get(tabId);
    return arm(tabId, { journalName: prev ? prev.journalName : '' });
  }

  function cancel(tabId) {
    if (typeof tabId === 'string' && tabId) {
      if (!stop(tabId, 'cancelled') && last.has(tabId)) emit(tabId, 'cancelled', last.get(tabId).journalName);
      return { ok: true };
    }
    for (const id of Array.from(sessions.keys())) stop(id, 'cancelled');
    return { ok: true };
  }

  function onTabClosed(tabId) {
    stop(tabId, 'cancelled');
    last.delete(tabId);
  }

  function isArmed(tabId) { return sessions.has(tabId); }
  function status() { return Array.from(last.values()); }
  function dispose() { for (const id of Array.from(sessions.keys())) stop(id, null); }

  return { arm, retry, cancel, onTabClosed, isArmed, status, dispose };
}

module.exports = {
  createTopstepExportHelper,
  topstepWorkspaceHost,
  isLoginLikeUrl,
  probeScript,
  ARM_TIMEOUT_MS,
  MAX_ARMED_MS
};
