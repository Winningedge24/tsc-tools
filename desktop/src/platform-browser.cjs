'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const tv = require('./tradingview.cjs');
const { createTopstepExportHelper } = require('./topstep-export-helper.cjs');

const TOPSTEPX_PARTITION = 'persist:tsc-topstepx';
const MAX_TABS = 16;
const MAX_SAVED_LAYOUTS = 12;
const LAYOUT_MODES = ['single', 'two', 'three', 'four'];
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.5;

const KNOWN_PLATFORM_HOSTS = [
  { key: 'topstepx', hosts: ['topstepx.com'] },
  { key: 'tradingview', hosts: ['tradingview.com'] },
  { key: 'tradovate', hosts: ['tradovate.com'] },
  { key: 'ninjatrader', hosts: ['ninjatrader.com'] }
];

const AUTH_EXACT_HOSTS = new Set([
  'accounts.google.com', 'accounts.youtube.com', 'appleid.apple.com',
  'login.microsoftonline.com', 'login.live.com', 'x.com', 'twitter.com',
  'api.twitter.com', 'facebook.com', 'www.facebook.com', 'linkedin.com',
  'www.linkedin.com', 'github.com', 'discord.com', 'www.discord.com',
  'challenges.cloudflare.com', 'hcaptcha.com', 'recaptcha.net'
]);

const AUTH_SUFFIX_HOSTS = [
  '.auth0.com', '.okta.com', '.oktapreview.com', '.b2clogin.com',
  '.duosecurity.com', '.clerk.accounts.dev', '.amazoncognito.com',
  '.onelogin.com', '.pingidentity.com'
];

const AUTH_SUBDOMAIN_PREFIXES = ['auth.', 'login.', 'sso.', 'id.', 'oauth.', 'accounts.', 'signin.', 'identity.'];

function isAllowedPlatformUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (u.username || u.password) return false;
    return !!u.hostname;
  } catch {
    return false;
  }
}

function normalizePlatformUrl(raw) {
  if (!isAllowedPlatformUrl(raw)) return null;
  return new URL(raw.trim()).href;
}

function hostMatches(hostname, domain) {
  const h = String(hostname || '').toLowerCase();
  const d = String(domain || '').toLowerCase();
  return h === d || h.endsWith('.' + d);
}

function registrableDomain(hostname) {
  const parts = String(hostname || '').toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  return parts.slice(-2).join('.');
}

function sanitizePlatformKey(rawKey, url) {
  const cleaned = String(rawKey || '')
    .trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (cleaned) {
    if (cleaned === 'topstep' || cleaned === 'topstepx') return 'topstepx';
    if (cleaned === 'tv' || cleaned === 'tradingview') return 'tradingview';
    if (cleaned === 'tradovate') return 'tradovate';
    if (cleaned === 'ninjatrader' || cleaned === 'ninja') return 'ninjatrader';
    return cleaned;
  }
  try {
    const host = new URL(String(url || '')).hostname.toLowerCase();
    for (const item of KNOWN_PLATFORM_HOSTS) {
      if (item.hosts.some(h => hostMatches(host, h))) return item.key;
    }
    const slug = host.replace(/^www\./, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return slug || 'custom';
  } catch {
    return 'custom';
  }
}

function partitionForPlatform(platformKey, url) {
  const key = sanitizePlatformKey(platformKey, url);
  if (key === 'topstepx') return TOPSTEPX_PARTITION;
  if (key === 'tradingview') return tv.TV_PARTITION;
  return 'persist:platform-' + key;
}

function platformWebPreferences(partition) {
  return {
    partition: String(partition || 'persist:platform-custom'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    webviewTag: false,
    preload: undefined
  };
}

function isAuthPopupUrl(rawUrl, openerUrl) {
  if (rawUrl === 'about:blank') return true;
  if (!isAllowedPlatformUrl(rawUrl)) return false;
  let u;
  try { u = new URL(rawUrl); } catch { return false; }
  const h = u.hostname.toLowerCase();
  if (AUTH_EXACT_HOSTS.has(h)) return true;
  if (AUTH_SUFFIX_HOSTS.some(s => h.endsWith(s))) return true;
  if (AUTH_SUBDOMAIN_PREFIXES.some(p => h.startsWith(p))) return true;
  if (openerUrl && isAllowedPlatformUrl(openerUrl)) {
    try {
      const openerHost = new URL(openerUrl).hostname.toLowerCase();
      if (registrableDomain(h) === registrableDomain(openerHost)) return true;
    } catch {}
  }
  return false;
}

function normalizeBounds(rect) {
  if (!rect || typeof rect !== 'object') return null;
  const x = Math.max(0, Math.round(Number(rect.x) || 0));
  const y = Math.max(0, Math.round(Number(rect.y) || 0));
  const width = Math.max(0, Math.round(Number(rect.width) || 0));
  const height = Math.max(0, Math.round(Number(rect.height) || 0));
  return { x, y, width, height };
}

function clampZoom(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, n)) * 100) / 100;
}

function normalizeLayoutMode(raw, fallback = 'three') {
  const s = String(raw || '').trim().toLowerCase();
  return LAYOUT_MODES.includes(s) ? s : fallback;
}

function slotCountForLayout(mode) {
  if (mode === 'single') return 1;
  if (mode === 'two') return 2;
  if (mode === 'four') return 4;
  return 3;
}

function normalizeRatios(raw, prev) {
  const base = prev || { col: 0.56, leftRow: 0.5, rightRow: 0.5 };
  if (!raw || typeof raw !== 'object') return { ...base };
  const clamp = (v, def) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.round(Math.min(0.8, Math.max(0.2, n)) * 1000) / 1000;
  };
  return {
    col: clamp(raw.col, base.col),
    leftRow: clamp(raw.leftRow, base.leftRow),
    rightRow: clamp(raw.rightRow, base.rightRow)
  };
}

function defaultNameForUrl(rawUrl) {
  try { return new URL(rawUrl).hostname.replace(/^www\./i, ''); } catch { return 'Platform'; }
}

// --- Order Hotkeys: safe keyboard-shortcut parsing for native keystroke dispatch ---
const HOTKEY_MODIFIERS = {
  shift: 'shift',
  ctrl: 'control', control: 'control',
  alt: 'alt', option: 'alt',
  meta: 'meta', cmd: 'meta', command: 'meta', super: 'meta', win: 'meta'
};
const HOTKEY_NAMED_KEYS = {
  escape: { keyCode: 'Escape' }, esc: { keyCode: 'Escape' },
  space: { keyCode: 'Space', char: ' ' }, spacebar: { keyCode: 'Space', char: ' ' },
  enter: { keyCode: 'Enter', char: '\r' }, return: { keyCode: 'Enter', char: '\r' },
  tab: { keyCode: 'Tab', char: '\t' },
  backspace: { keyCode: 'Backspace' }, delete: { keyCode: 'Delete' }, del: { keyCode: 'Delete' },
  insert: { keyCode: 'Insert' }, home: { keyCode: 'Home' }, end: { keyCode: 'End' },
  pageup: { keyCode: 'PageUp' }, pagedown: { keyCode: 'PageDown' },
  up: { keyCode: 'Up' }, down: { keyCode: 'Down' }, left: { keyCode: 'Left' }, right: { keyCode: 'Right' },
  arrowup: { keyCode: 'Up' }, arrowdown: { keyCode: 'Down' }, arrowleft: { keyCode: 'Left' }, arrowright: { keyCode: 'Right' },
  plus: { keyCode: 'Plus', char: '+' }, minus: { keyCode: '-', char: '-' },
  comma: { keyCode: ',', char: ',' }, period: { keyCode: '.', char: '.' }, slash: { keyCode: '/', char: '/' },
  semicolon: { keyCode: ';', char: ';' }, quote: { keyCode: "'", char: "'" },
  bracketleft: { keyCode: '[', char: '[' }, bracketright: { keyCode: ']', char: ']' },
  backslash: { keyCode: '\\', char: '\\' }, backquote: { keyCode: '`', char: '`' }
};
const HOTKEY_PUNCT = new Set(['-', '=', ',', '.', '/', ';', "'", '[', ']', '\\', '`']);
const HOTKEY_MOD_ORDER = ['control', 'alt', 'shift', 'meta'];
const HOTKEY_MOD_LABEL = { control: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Meta' };
const DEFAULT_HOTKEY_FOCUS_DELAY_MS = 35;
const HOTKEY_MOD_KEYCODE = { control: 'Control', alt: 'Alt', shift: 'Shift', meta: 'Meta' };

function parseAccelerator(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text || text.length > 48) return null;
  // Split on '+' but keep a literal '+' key ("Ctrl++", "Shift+Plus").
  const parts = [];
  let buf = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '+' && buf.trim() !== '') { parts.push(buf.trim()); buf = ''; }
    else buf += ch;
  }
  if (buf.trim() !== '') parts.push(buf.trim());
  else if (text.endsWith('+') && text.length > 1 && text[text.length - 2] === '+') parts.push('+');
  if (!parts.length) return null;
  const keyToken = parts.pop();
  const modifiers = [];
  for (const part of parts) {
    let mod = HOTKEY_MODIFIERS[part.toLowerCase()];
    if (!mod && /^(commandorcontrol|cmdorctrl)$/i.test(part)) mod = process.platform === 'darwin' ? 'meta' : 'control';
    if (!mod || modifiers.includes(mod)) return null;
    modifiers.push(mod);
  }
  modifiers.sort((a, b) => HOTKEY_MOD_ORDER.indexOf(a) - HOTKEY_MOD_ORDER.indexOf(b));

  const lower = keyToken.toLowerCase();
  let key = null;
  let label = null;
  if (/^[a-z]$/.test(lower)) {
    key = { keyCode: lower.toUpperCase(), char: lower };
    label = lower.toUpperCase();
  } else if (/^[0-9]$/.test(lower)) {
    key = { keyCode: lower, char: lower };
    label = lower;
  } else if (/^f([1-9]|1[0-9]|2[0-4])$/.test(lower)) {
    key = { keyCode: lower.toUpperCase() };
    label = lower.toUpperCase();
  } else if (HOTKEY_NAMED_KEYS[lower]) {
    key = HOTKEY_NAMED_KEYS[lower];
    label = key.keyCode === 'Plus' ? '+' : key.keyCode;
  } else if (keyToken === '+') {
    key = { keyCode: 'Plus', char: '+' };
    label = '+';
  } else if (keyToken.length === 1 && HOTKEY_PUNCT.has(keyToken)) {
    key = { keyCode: keyToken, char: keyToken };
    label = keyToken;
  }
  if (!key) return null;

  const hasCommandModifier = modifiers.some(m => m === 'control' || m === 'alt' || m === 'meta');
  let charText = null;
  if (!hasCommandModifier && typeof key.char === 'string') {
    charText = /^[a-z]$/.test(key.char) && modifiers.includes('shift') ? key.char.toUpperCase() : key.char;
  }
  const accelerator = modifiers.map(m => HOTKEY_MOD_LABEL[m]).concat([label]).join('+');
  return { accelerator, keyCode: key.keyCode, modifiers, char: charText };
}

function createPlatformBrowser(options = {}) {
  const electronApi = options.electron || require('electron');
  const { WebContentsView, BrowserWindow, session, shell } = electronApi;
  const fsMod = options.fs || fs;
  const pathMod = options.path || path;
  const getWindow = typeof options.getWindow === 'function' ? options.getWindow : () => null;
  const stateFile = options.stateFile || null;
  const chromeVersion = options.chromeVersion || (process.versions && process.versions.chrome) || undefined;
  const onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : null;
  const onSessionInit = typeof options.onSessionInit === 'function' ? options.onSessionInit : null;
  // Optional login-page auto-fill controller (login-autofill.cjs). Main-process only.
  const autoFill = options.autoFill && typeof options.autoFill === 'object' ? options.autoFill : null;
  // TopstepX Trades -> Export auto-finder, armed only by the Journal's Open TopstepX export action.
  const exportHelper = createTopstepExportHelper({
    getTab: tabId => { if (!restored) restoreTabs(); return tabs.find(t => t.id === tabId) || null; },
    notify: info => { if (typeof options.onExportHelperStatus === 'function') options.onExportHelperStatus(info); }
  });
  // Delay between focusing the target panel and dispatching hotkey events (0 in unit tests).
  const focusDelayMs = Number.isFinite(Number(options.focusDelayMs)) && options.focusDelayMs !== undefined
    ? Math.max(0, Math.min(500, Number(options.focusDelayMs)))
    : DEFAULT_HOTKEY_FOCUS_DELAY_MS;

  const tabs = [];
  const savedLayouts = [];
  const configuredPartitions = new Set();
  let activeTabId = null;
  let maximizedTabId = null;
  let workspaceVisible = false;
  let stateRevision = 0;
  let layout = 'three';
  let ratios = { col: 0.56, leftRow: 0.5, rightRow: 0.5 };
  let legacyBounds = { x: 224, y: 136, width: 1000, height: 700 };
  let panelBounds = {};
  // True once the renderer has sent a per-panel bounds map via setPanelBounds. An empty
  // explicit map means "no panel should be shown" (e.g. + Add step 1), NOT the legacy fallback.
  let panelBoundsExplicit = false;
  let saveTimer = null;
  let restored = false;

  function ensureSession(partition) {
    if (!session || typeof session.fromPartition !== 'function') return null;
    const ses = session.fromPartition(partition);
    if (!configuredPartitions.has(partition)) {
      configuredPartitions.add(partition);
      try {
        if (typeof ses.getUserAgent === 'function' && typeof ses.setUserAgent === 'function') {
          ses.setUserAgent(tv.cleanChromeUserAgent(ses.getUserAgent(), chromeVersion));
        }
      } catch {}
      if (onSessionInit) {
        try { onSessionInit(partition, ses); } catch {}
      }
    }
    return ses;
  }

  function cleanUserAgent(partition) {
    const ses = ensureSession(partition);
    if (!ses || typeof ses.getUserAgent !== 'function') return '';
    return tv.cleanChromeUserAgent(ses.getUserAgent(), chromeVersion);
  }

  function serializeTab(tab) {
    return {
      id: tab.id,
      platformKey: tab.platformKey,
      name: tab.name,
      title: tab.title || tab.name,
      url: tab.url,
      favicon: tab.favicon || '',
      partition: tab.partition,
      loading: !!tab.loading,
      canGoBack: !!tab.canGoBack,
      canGoForward: !!tab.canGoForward,
      detached: !!tab.detached,
      minimized: !!tab.minimized,
      zoom: clampZoom(tab.zoom),
      lazy: !!tab.lazy,
      error: tab.error ? { ...tab.error } : null
    };
  }

  function getState() {
    if (!restored) restoreTabs();
    return {
      tabs: tabs.map(serializeTab),
      revision: stateRevision,
      activeTabId,
      maximized: !!maximizedTabId,
      maximizedTabId,
      workspaceVisible: !!workspaceVisible,
      layout,
      ratios: { ...ratios },
      savedLayouts: savedLayouts.map(l => ({
        id: l.id,
        name: l.name,
        layout: l.layout,
        ratios: { ...l.ratios },
        panels: l.panels.map(p => ({ ...p }))
      }))
    };
  }

  function broadcast() {
    stateRevision += 1;
    const snap = getState();
    if (onStateChange) {
      try { onStateChange(snap); } catch {}
    }
    const win = getWindow();
    if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
      try { win.webContents.send('tsc:browser-state', snap); } catch {}
    }
  }

  function saveTabsNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (!stateFile) return;
    try {
      const dir = pathMod.dirname(stateFile);
      if (dir && !fsMod.existsSync(dir)) fsMod.mkdirSync(dir, { recursive: true });
      const payload = {
        version: 2,
        layout,
        ratios,
        activeTabId,
        tabs: tabs.slice(0, MAX_TABS).map(t => ({
          id: t.id,
          platformKey: t.platformKey,
          name: t.name,
          url: t.url,
          zoom: clampZoom(t.zoom),
          minimized: !!t.minimized
        })),
        savedLayouts: savedLayouts.slice(0, MAX_SAVED_LAYOUTS)
      };
      fsMod.writeFileSync(stateFile, JSON.stringify(payload, null, 2), { mode: 0o600 });
    } catch {}
  }

  function scheduleSave() {
    if (!stateFile) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveTabsNow, 250);
    if (saveTimer && typeof saveTimer.unref === 'function') saveTimer.unref();
  }

  function restoreTabs() {
    if (restored) return tabs.length;
    restored = true;
    if (!stateFile) return 0;
    try {
      if (!fsMod.existsSync(stateFile)) return 0;
      const raw = JSON.parse(fsMod.readFileSync(stateFile, 'utf8'));
      if (raw && raw.layout) layout = normalizeLayoutMode(raw.layout, 'three');
      if (raw && raw.ratios) ratios = normalizeRatios(raw.ratios, ratios);
      const saved = Array.isArray(raw && raw.tabs) ? raw.tabs : [];
      const seen = new Set();
      for (const item of saved.slice(0, MAX_TABS)) {
        if (!item || typeof item !== 'object') continue;
        const url = normalizePlatformUrl(item.url);
        if (!url) continue;
        const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : ('tab-' + crypto.randomBytes(6).toString('hex'));
        if (seen.has(id)) continue;
        seen.add(id);
        const platformKey = sanitizePlatformKey(item.platformKey, url);
        const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 60) : defaultNameForUrl(url);
        tabs.push({
          id,
          platformKey,
          name,
          title: name,
          url,
          initialUrl: url,
          favicon: '',
          partition: partitionForPlatform(platformKey, url),
          loading: false,
          canGoBack: false,
          canGoForward: false,
          detached: false,
          minimized: !!item.minimized,
          zoom: clampZoom(item.zoom),
          lazy: true,
          error: null,
          view: null,
          attached: false,
          detachedWindow: null
        });
      }
      const layouts = Array.isArray(raw && raw.savedLayouts) ? raw.savedLayouts : [];
      for (const l of layouts.slice(0, MAX_SAVED_LAYOUTS)) {
        if (!l || typeof l !== 'object' || typeof l.name !== 'string' || !l.name.trim()) continue;
        const panels = Array.isArray(l.panels) ? l.panels.filter(p => p && isAllowedPlatformUrl(p.url)).slice(0, MAX_TABS).map(p => ({
          platformKey: sanitizePlatformKey(p.platformKey, p.url),
          name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 60) : defaultNameForUrl(p.url),
          url: normalizePlatformUrl(p.url),
          zoom: clampZoom(p.zoom),
          minimized: !!p.minimized
        })) : [];
        savedLayouts.push({
          id: typeof l.id === 'string' && l.id.trim() ? l.id.trim().slice(0, 64) : ('layout-' + crypto.randomBytes(5).toString('hex')),
          name: l.name.trim().slice(0, 48),
          layout: normalizeLayoutMode(l.layout, 'three'),
          ratios: normalizeRatios(l.ratios),
          panels
        });
      }
      return tabs.length;
    } catch {
      return 0;
    }
  }

  function findTab(tabId) {
    const id = tabId || activeTabId;
    if (!id) return null;
    return tabs.find(t => t.id === id) || null;
  }

  function applyZoomToView(tab) {
    if (!tab || !tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) return;
    if (typeof tab.view.webContents.setZoomFactor === 'function') {
      try { tab.view.webContents.setZoomFactor(clampZoom(tab.zoom)); } catch {}
    }
  }

  function syncNavFlags(tab) {
    if (!tab || !tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) return;
    const wc = tab.view.webContents;
    if (wc.navigationHistory && typeof wc.navigationHistory.canGoBack === 'function') {
      tab.canGoBack = !!wc.navigationHistory.canGoBack();
      tab.canGoForward = !!wc.navigationHistory.canGoForward();
    } else {
      tab.canGoBack = typeof wc.canGoBack === 'function' ? !!wc.canGoBack() : false;
      tab.canGoForward = typeof wc.canGoForward === 'function' ? !!wc.canGoForward() : false;
    }
  }

  // Auth popups opened by a panel (e.g. an SSO window) share that panel's platform + start URL.
  function wireAutoFillPopup(child, tab) {
    if (!autoFill || !child || !child.webContents) return;
    const wc = child.webContents;
    const key = tab.id + ':popup:' + wc.id;
    const panel = () => ({ tabId: tab.id, platformKey: tab.platformKey, initialUrl: tab.initialUrl, url: tab.url });
    const run = () => { if (tabs.includes(tab)) autoFill.schedule(key, wc, panel()); };
    wc.on('did-finish-load', run);
    wc.on('did-navigate', (_e, url) => autoFill.onNavigate(key, url));
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => { if (isMainFrame !== false) { autoFill.onNavigate(key, url); run(); } });
    wc.on('destroyed', () => autoFill.detach(key));
    if (typeof child.on === 'function') child.on('closed', () => autoFill.detach(key));
    wc.on('did-create-window', grand => wireAutoFillPopup(grand, tab));
  }

  function wirePopupWindow(wc, partition, getOpenerUrl) {
    const ua = cleanUserAgent(partition);
    if (ua && typeof wc.setUserAgent === 'function') {
      try { wc.setUserAgent(ua); } catch {}
    }
    if (typeof wc.setWindowOpenHandler === 'function') {
      wc.setWindowOpenHandler(details => {
        const targetUrl = details && typeof details.url === 'string' ? details.url : '';
        const disposition = details && details.disposition;
        const openerUrl = typeof getOpenerUrl === 'function' ? getOpenerUrl() : '';

        if (targetUrl === 'about:blank' || isAuthPopupUrl(targetUrl, openerUrl)) {
          return {
            action: 'allow',
            overrideBrowserWindowOptions: {
              width: 980, height: 760, autoHideMenuBar: true, backgroundColor: '#070812',
              webPreferences: platformWebPreferences(partition)
            }
          };
        }

        if (isAllowedPlatformUrl(targetUrl)) {
          if (disposition === 'foreground-tab' || disposition === 'background-tab') {
            openTab({
              url: targetUrl,
              name: defaultNameForUrl(targetUrl),
              newTab: true,
              activate: disposition !== 'background-tab'
            });
          } else if (shell && typeof shell.openExternal === 'function') {
            shell.openExternal(targetUrl).catch(() => {});
          }
        }
        return { action: 'deny' };
      });
    }

    if (typeof wc.on === 'function') {
      wc.on('did-create-window', child => {
        if (child && child.webContents) wirePopupWindow(child.webContents, partition, getOpenerUrl);
      });
      const guardNavigation = (event, details) => {
        const target = typeof details === 'string' ? details : (details && details.url) || event.url;
        if (target === 'about:blank' || isAllowedPlatformUrl(target)) return;
        event.preventDefault();
      };
      wc.on('will-navigate', guardNavigation);
      wc.on('will-redirect', guardNavigation);
    }
  }

  function ensureView(tab) {
    if (tab.view && tab.view.webContents && !tab.view.webContents.isDestroyed()) {
      return tab.view;
    }
    ensureSession(tab.partition);
    const prefs = platformWebPreferences(tab.partition);
    const view = new WebContentsView({ webPreferences: prefs });
    if (typeof view.setBackgroundColor === 'function') {
      try { view.setBackgroundColor('#070812'); } catch {}
    }
    // Round the view's corners to sit inside the 10px panel card radius (1px border =>
    // 9px inner radius) so the site never paints square corners over the card frame.
    if (typeof view.setBorderRadius === 'function') {
      try { view.setBorderRadius(9); } catch {}
    }
    tab.view = view;
    tab.lazy = false;
    tab.attached = false;

    const wc = view.webContents;
    wirePopupWindow(wc, tab.partition, () => tab.url);
    wc.on('did-create-window', child => wireAutoFillPopup(child, tab));

    // Clicking/typing inside a panel's page marks it as the active panel, so the
    // highlight follows the panel in use and Single pane shows that panel.
    wc.on('focus', () => markTabActiveFromContents(tab));
    wc.on('before-input-event', (_event, input) => {
      if (!input || (input.type !== 'mouseDown' && input.type !== 'keyDown')) return;
      markTabActiveFromContents(tab);
    });

    wc.on('did-start-loading', () => {
      tab.loading = true;
      tab.error = null;
      broadcast();
    });
    wc.on('did-finish-load', () => {
      applyZoomToView(tab);
      if (autoFill) autoFill.schedule(tab.id, wc, { tabId: tab.id, platformKey: tab.platformKey, initialUrl: tab.initialUrl, url: tab.url });
    });
    wc.on('did-stop-loading', () => {
      tab.loading = false;
      applyZoomToView(tab);
      syncNavFlags(tab);
      broadcast();
    });
    wc.on('did-navigate', (_event, url) => {
      if (autoFill) autoFill.onNavigate(tab.id, url);
      if (isAllowedPlatformUrl(url)) {
        tab.url = url;
        scheduleSave();
      }
      tab.error = null;
      applyZoomToView(tab);
      syncNavFlags(tab);
      broadcast();
    });
    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (autoFill && isMainFrame !== false) {
        autoFill.onNavigate(tab.id, url);
        autoFill.schedule(tab.id, wc, { tabId: tab.id, platformKey: tab.platformKey, initialUrl: tab.initialUrl, url: tab.url });
      }
      if (isMainFrame !== false && isAllowedPlatformUrl(url)) {
        tab.url = url;
        scheduleSave();
      }
      syncNavFlags(tab);
      broadcast();
    });
    wc.on('page-title-updated', (_event, title) => {
      if (typeof title === 'string' && title.trim()) {
        tab.title = title.trim().slice(0, 80);
        broadcast();
      }
    });
    wc.on('page-favicon-updated', (_event, favicons) => {
      if (Array.isArray(favicons) && favicons.length && isAllowedPlatformUrl(favicons[0])) {
        tab.favicon = favicons[0];
        broadcast();
      }
    });
    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (isMainFrame === false || errorCode === -3) return;
      tab.loading = false;
      tab.error = {
        code: Number(errorCode) || -1,
        description: String(errorDescription || 'Page could not be loaded inside TradePortal.'),
        url: validatedURL || tab.url
      };
      syncNavFlags(tab);
      syncViewVisibility();
      broadcast();
    });

    applyZoomToView(tab);
    wc.loadURL(tab.url).catch(err => {
      if (err && err.code === 'ERR_ABORTED') return;
      tab.loading = false;
      tab.error = {
        code: -1,
        description: (err && err.message) || 'Page could not be loaded inside TradePortal.',
        url: tab.url
      };
      syncViewVisibility();
      broadcast();
    });

    return view;
  }

  function firstVisibleTab() {
    return tabs.find(t => !t.minimized && !t.detached) || null;
  }

  function markTabActiveFromContents(tab) {
    if (!tabs.includes(tab) || (!workspaceVisible && !tab.detached)) return;
    if (activeTabId === tab.id) return; // already active: no redundant broadcast
    activeTabId = tab.id;
    broadcast();
  }

  function attachToMainWindow(tab) {
    const win = getWindow();
    if (!win || win.isDestroyed() || !win.contentView) return false;
    const view = ensureView(tab);
    if (!tab.attached) {
      win.contentView.addChildView(view);
      tab.attached = true;
    }
    return true;
  }

  function visibleTabIds() {
    if (!workspaceVisible) return new Set();
    if (maximizedTabId) {
      const m = tabs.find(t => t.id === maximizedTabId && !t.minimized && !t.detached && !t.error);
      return m ? new Set([m.id]) : new Set();
    }
    const hasExplicitMap = panelBoundsExplicit;
    if (hasExplicitMap) {
      const out = new Set();
      for (const t of tabs) {
        if (t.minimized || t.detached || t.error) continue;
        const b = panelBounds[t.id];
        if (b && b.width > 0 && b.height > 0) out.add(t.id);
      }
      return out;
    }
    // Fallback when only legacy single-rect setBounds was called (e.g. unit tests)
    if (activeTabId) {
      const a = tabs.find(t => t.id === activeTabId && !t.minimized && !t.detached && !t.error);
      return a ? new Set([a.id]) : new Set();
    }
    return new Set();
  }

  function syncViewVisibility() {
    const win = getWindow();
    const hasMain = !!(win && !win.isDestroyed() && win.contentView);
    const visibleIds = visibleTabIds();

    for (const tab of tabs) {
      if (tab.detached) continue;
      const shouldShow = hasMain && visibleIds.has(tab.id);
      if (shouldShow) {
        const rect = panelBounds[tab.id] || legacyBounds;
        if (!rect || rect.width <= 0 || rect.height <= 0) {
          if (tab.view && tab.attached && typeof tab.view.setVisible === 'function') tab.view.setVisible(false);
          continue;
        }
        if (!tab.attached || !tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) {
          attachToMainWindow(tab);
        }
        if (tab.view && typeof tab.view.setBounds === 'function') tab.view.setBounds(rect);
        if (tab.view && typeof tab.view.setVisible === 'function') tab.view.setVisible(true);
        applyZoomToView(tab);
      } else if (tab.view && tab.view.webContents && !tab.view.webContents.isDestroyed() && tab.attached) {
        if (typeof tab.view.setVisible === 'function') tab.view.setVisible(false);
      }
    }
  }

  // Tabs that occupy grid slots, in slot order (matches renderer visiblePanels():
  // non-minimized tabs, detached ones included since they keep their slot as a placeholder).
  function slotTabs() {
    return tabs.filter(t => !t.minimized);
  }

  function effectiveSlotCount() {
    return maximizedTabId ? 1 : slotCountForLayout(layout);
  }

  function currentActiveSlotTab() {
    const slots = slotTabs();
    if (!slots.length) return null;
    if (maximizedTabId) {
      const m = slots.find(t => t.id === maximizedTabId);
      if (m) return m;
    }
    const count = effectiveSlotCount();
    // Single pane shows activeTabId wherever it sits; multi-pane slots are the first `count`.
    const shown = count === 1 ? slots : slots.slice(0, count);
    return shown.find(t => t.id === activeTabId) || shown[0];
  }

  // Existing (already open) platform clicked in Quick Launch: swap it with the active panel.
  function swapExistingIntoActiveSlot(existing) {
    if (existing.detached) return; // popped out: keep detached focus behavior
    const active = currentActiveSlotTab();
    if (!active || active === existing) return;
    const i = tabs.indexOf(existing);
    const j = tabs.indexOf(active);
    if (i < 0 || j < 0) return;
    tabs[i] = active;
    tabs[j] = existing;
    if (maximizedTabId) maximizedTabId = existing.id;
  }

  // Returns the tabs index to insert a brand-new panel at, or -1 to append.
  function activeSlotIndexForReplace() {
    const slots = slotTabs();
    if (slots.length < effectiveSlotCount()) return -1; // empty slot available: fill it
    const active = currentActiveSlotTab();
    return active ? tabs.indexOf(active) : -1;
  }

  function openTab(input = {}) {
    if (!restored) restoreTabs();
    const url = normalizePlatformUrl(input.url);
    if (!url) return { ok: false, error: 'Invalid or unsupported URL. Only http(s) URLs are allowed.' };

    const platformKey = sanitizePlatformKey(input.platformKey || input.id, url);
    const name = typeof input.name === 'string' && input.name.trim()
      ? input.name.trim().slice(0, 60)
      : defaultNameForUrl(url);
    const activate = input.activate !== false;

    const replaceActive = input.replaceActive === true;

    if (!input.newTab) {
      const existing = tabs.find(t => (input.tabId && t.id === input.tabId) || t.platformKey === platformKey);
      if (existing) {
        existing.minimized = false;
        if (replaceActive && activate) swapExistingIntoActiveSlot(existing);
        if (activate) activateTab(existing.id);
        else { scheduleSave(); broadcast(); }
        if (replaceActive) saveTabsNow();
        return { ok: true, reused: true, tab: serializeTab(existing), state: getState() };
      }
    }

    if (tabs.length >= MAX_TABS) {
      return { ok: false, error: 'Maximum of ' + MAX_TABS + ' open platform panels reached.' };
    }

    const tab = {
      id: 'tab-' + crypto.randomBytes(6).toString('hex'),
      platformKey,
      name,
      title: name,
      url,
      initialUrl: url,
      favicon: '',
      partition: partitionForPlatform(platformKey, url),
      loading: true,
      canGoBack: false,
      canGoForward: false,
      detached: false,
      minimized: false,
      zoom: clampZoom(input.zoom),
      lazy: false,
      error: null,
      view: null,
      attached: false,
      detachedWindow: null
    };
    // Quick Launch "replace active slot": when every visible slot is full, put the new
    // panel where the active panel sits (the displaced panel stays open, just moves right).
    // When an empty slot exists, append normally so the empty slot gets filled.
    const insertAt = replaceActive && activate ? activeSlotIndexForReplace() : -1;
    if (insertAt >= 0) tabs.splice(insertAt, 0, tab);
    else tabs.push(tab);
    scheduleSave();

    if (activate) {
      workspaceVisible = true;
      activeTabId = tab.id;
      maximizedTabId = null;
      attachToMainWindow(tab);
      syncViewVisibility();
    } else {
      tab.lazy = true;
      tab.loading = false;
      // Background/secondary panels never steal focus; keep (or default to) slot 0.
      const current = activeTabId && tabs.find(t => t.id === activeTabId && !t.minimized && !t.detached);
      if (!current) {
        const first = firstVisibleTab();
        activeTabId = first ? first.id : null;
      }
    }

    broadcast();
    return { ok: true, reused: false, tab: serializeTab(tab), state: getState() };
  }

  function activateTab(tabId) {
    if (!restored) restoreTabs();
    const tab = tabs.find(t => t.id === tabId);
    if (!tab) return { ok: false, error: 'Tab not found.' };

    tab.minimized = false;
    workspaceVisible = true;

    if (tab.detached && tab.detachedWindow && !tab.detachedWindow.isDestroyed()) {
      if (typeof tab.detachedWindow.isMinimized === 'function' && tab.detachedWindow.isMinimized()) {
        tab.detachedWindow.restore();
      }
      tab.detachedWindow.show();
      tab.detachedWindow.focus();
      activeTabId = tab.id;
      syncViewVisibility();
      broadcast();
      return { ok: true, focusedDetached: true, state: getState() };
    }

    activeTabId = tab.id;
    if (maximizedTabId && maximizedTabId !== tab.id) maximizedTabId = null;
    attachToMainWindow(tab);
    syncViewVisibility();
    scheduleSave();
    broadcast();
    return { ok: true, state: getState() };
  }

  function showWorkspace() {
    if (!restored) restoreTabs();
    workspaceVisible = true;
    const nonMin = tabs.filter(t => !t.minimized && !t.detached);
    if (!activeTabId && nonMin.length) activeTabId = nonMin[0].id;
    for (const t of nonMin.slice(0, slotCountForLayout(layout))) {
      attachToMainWindow(t);
    }
    syncViewVisibility();
    broadcast();
    return { ok: true, state: getState() };
  }

  function hideTabs() {
    if (!restored) restoreTabs();
    workspaceVisible = false;
    activeTabId = null;
    maximizedTabId = null;
    syncViewVisibility();
    scheduleSave();
    broadcast();
    return { ok: true, state: getState() };
  }

  function setLayout(mode) {
    if (!restored) restoreTabs();
    if (!LAYOUT_MODES.includes(String(mode || '').toLowerCase())) {
      return { ok: false, error: 'Unsupported layout mode.' };
    }
    layout = String(mode).toLowerCase();
    maximizedTabId = null;
    workspaceVisible = true;
    const nonMin = tabs.filter(t => !t.minimized && !t.detached);
    if (!activeTabId && nonMin.length) activeTabId = nonMin[0].id;
    syncViewVisibility();
    scheduleSave();
    broadcast();
    return { ok: true, layout, state: getState() };
  }

  function setRatios(next) {
    ratios = normalizeRatios(next, ratios);
    scheduleSave();
    broadcast();
    return { ok: true, ratios: { ...ratios }, state: getState() };
  }

  function setPanelBounds(map) {
    if (!map || typeof map !== 'object') return { ok: false, error: 'Invalid bounds map.' };
    const clean = {};
    for (const [id, rect] of Object.entries(map)) {
      const n = normalizeBounds(rect);
      if (n && n.width > 0 && n.height > 0) clean[id] = n;
    }
    panelBounds = clean;
    panelBoundsExplicit = true;
    syncViewVisibility();
    return { ok: true, count: Object.keys(clean).length };
  }

  function setBounds(rect) {
    const next = normalizeBounds(rect);
    if (!next) return { ok: false, error: 'Invalid bounds.' };
    legacyBounds = next;
    panelBounds = {};
    panelBoundsExplicit = false;
    syncViewVisibility();
    return { ok: true, bounds: next };
  }

  function setZoom(tabId, factor) {
    const tab = findTab(tabId);
    if (!tab) return { ok: false, error: 'Tab not found.' };
    tab.zoom = clampZoom(factor);
    applyZoomToView(tab);
    scheduleSave();
    broadcast();
    return { ok: true, zoom: tab.zoom, state: getState() };
  }

  function toggleMinimize(tabId) {
    const tab = findTab(tabId);
    if (!tab) return { ok: false, error: 'Tab not found.' };
    tab.minimized = !tab.minimized;
    if (tab.minimized) {
      if (maximizedTabId === tab.id) maximizedTabId = null;
      if (activeTabId === tab.id) {
        const next = tabs.find(t => !t.minimized && t.id !== tab.id);
        activeTabId = next ? next.id : null;
      }
    } else {
      workspaceVisible = true;
      activeTabId = tab.id;
      if (!tab.detached) attachToMainWindow(tab);
    }
    syncViewVisibility();
    scheduleSave();
    broadcast();
    return { ok: true, minimized: tab.minimized, state: getState() };
  }

  function destroyTabView(tab) {
    const win = getWindow();
    if (tab.view) {
      try {
        if (tab.detached && tab.detachedWindow && !tab.detachedWindow.isDestroyed() && tab.detachedWindow.contentView) {
          tab.detachedWindow.contentView.removeChildView(tab.view);
        } else if (tab.attached && win && !win.isDestroyed() && win.contentView) {
          win.contentView.removeChildView(tab.view);
        }
      } catch {}
      try {
        if (tab.view.webContents && !tab.view.webContents.isDestroyed()) {
          tab.view.webContents.close({ waitForBeforeUnload: false });
        }
      } catch {}
      tab.view = null;
      tab.attached = false;
    }
    if (tab.detachedWindow && !tab.detachedWindow.isDestroyed()) {
      const dw = tab.detachedWindow;
      tab.detachedWindow = null;
      tab.detached = false;
      try { dw.destroy(); } catch {}
    }
  }

  function closeTab(tabId) {
    if (!restored) restoreTabs();
    const idx = tabs.findIndex(t => t.id === (tabId || activeTabId));
    if (idx === -1) return { ok: false, error: 'Tab not found.' };
    const [tab] = tabs.splice(idx, 1);
    if (autoFill) autoFill.detach(tab.id);
    exportHelper.onTabClosed(tab.id);
    delete panelBounds[tab.id];
    destroyTabView(tab);

    if (maximizedTabId === tab.id) maximizedTabId = null;
    if (activeTabId === tab.id) {
      const next = tabs[idx] || tabs[idx - 1] || null;
      activeTabId = next ? next.id : null;
    }

    syncViewVisibility();
    scheduleSave();
    broadcast();
    return { ok: true, state: getState() };
  }

  // Lightweight rename used by the browser-style "+ Add" flow once the user names a new site.
  function renameTab(tabId, name) {
    if (!restored) restoreTabs();
    const tab = tabs.find(t => t.id === tabId);
    if (!tab) return { ok: false, error: 'Tab not found.' };
    const clean = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    if (!clean) return { ok: false, error: 'Enter a name.' };
    tab.name = clean;
    if (tab.detachedWindow && !tab.detachedWindow.isDestroyed() && typeof tab.detachedWindow.setTitle === 'function') {
      try { tab.detachedWindow.setTitle(clean); } catch {}
    }
    scheduleSave();
    broadcast();
    return { ok: true, tab: serializeTab(tab), state: getState() };
  }

  function goBack(tabId) {
    const tab = findTab(tabId);
    if (!tab || !tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) {
      return { ok: false, error: 'Tab not ready.' };
    }
    const wc = tab.view.webContents;
    if (wc.navigationHistory && typeof wc.navigationHistory.canGoBack === 'function') {
      if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    } else if (typeof wc.canGoBack === 'function' && wc.canGoBack()) {
      wc.goBack();
    }
    syncNavFlags(tab);
    broadcast();
    return { ok: true, state: getState() };
  }

  function goForward(tabId) {
    const tab = findTab(tabId);
    if (!tab || !tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) {
      return { ok: false, error: 'Tab not ready.' };
    }
    const wc = tab.view.webContents;
    if (wc.navigationHistory && typeof wc.navigationHistory.canGoForward === 'function') {
      if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    } else if (typeof wc.canGoForward === 'function' && wc.canGoForward()) {
      wc.goForward();
    }
    syncNavFlags(tab);
    broadcast();
    return { ok: true, state: getState() };
  }

  function reload(tabId) {
    const tab = findTab(tabId);
    if (!tab) return { ok: false, error: 'Tab not found.' };
    tab.error = null;
    if (!tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) {
      attachToMainWindow(tab);
    } else {
      // Explicit user reload: allow one fresh auto-fill of the login page.
      if (autoFill) autoFill.resetFilled(tab.id);
      tab.view.webContents.reload();
    }
    syncViewVisibility();
    broadcast();
    return { ok: true, state: getState() };
  }

  function toggleMaximize(tabId) {
    const tab = findTab(tabId);
    if (!tab) return { ok: false, error: 'No active tab.' };
    tab.minimized = false;
    workspaceVisible = true;
    activeTabId = tab.id;
    maximizedTabId = maximizedTabId === tab.id ? null : tab.id;
    syncViewVisibility();
    broadcast();
    return { ok: true, maximized: !!maximizedTabId, maximizedTabId, state: getState() };
  }

  function detachTab(tabId) {
    const tab = findTab(tabId);
    if (!tab) return { ok: false, error: 'Tab not found.' };
    if (tab.detached && tab.detachedWindow && !tab.detachedWindow.isDestroyed()) {
      tab.detachedWindow.show();
      tab.detachedWindow.focus();
      return { ok: true, reused: true, state: getState() };
    }

    const view = ensureView(tab);
    const mainWin = getWindow();
    if (tab.attached && mainWin && !mainWin.isDestroyed() && mainWin.contentView) {
      try { mainWin.contentView.removeChildView(view); } catch {}
      tab.attached = false;
    }

    const detachedWin = new BrowserWindow({
      title: (tab.title || tab.name) + ' — TradePortal',
      width: 1320, height: 860, minWidth: 720, minHeight: 500,
      autoHideMenuBar: true, backgroundColor: '#070812',
      webPreferences: platformWebPreferences(tab.partition)
    });

    tab.detached = true;
    tab.minimized = false;
    tab.detachedWindow = detachedWin;
    if (maximizedTabId === tab.id) maximizedTabId = null;

    const layoutDetached = () => {
      if (detachedWin.isDestroyed() || !tab.view) return;
      const b = detachedWin.getContentBounds();
      if (typeof tab.view.setBounds === 'function') {
        tab.view.setBounds({ x: 0, y: 0, width: Math.max(0, b.width), height: Math.max(0, b.height) });
      }
      if (typeof tab.view.setVisible === 'function') tab.view.setVisible(true);
    };

    detachedWin.contentView.addChildView(view);
    layoutDetached();
    detachedWin.on('resize', layoutDetached);

    detachedWin.on('closed', () => {
      if (tab.detachedWindow !== detachedWin) return;
      tab.detachedWindow = null;
      tab.detached = false;
      const idx = tabs.findIndex(t => t.id === tab.id);
      if (idx !== -1) {
        tabs.splice(idx, 1);
        delete panelBounds[tab.id];
        destroyTabView(tab);
        if (activeTabId === tab.id) {
          const next = tabs[idx] || tabs[idx - 1] || null;
          activeTabId = next ? next.id : null;
        }
        syncViewVisibility();
        scheduleSave();
        broadcast();
      }
    });

    syncViewVisibility();
    broadcast();
    return { ok: true, state: getState() };
  }

  function reattachTab(tabId) {
    const tab = findTab(tabId);
    if (!tab) return { ok: false, error: 'Tab not found.' };
    if (!tab.detached || !tab.detachedWindow) return activateTab(tab.id);

    const dw = tab.detachedWindow;
    tab.detachedWindow = null;
    tab.detached = false;
    try {
      if (!dw.isDestroyed() && dw.contentView && tab.view) dw.contentView.removeChildView(tab.view);
    } catch {}
    try { if (!dw.isDestroyed()) dw.destroy(); } catch {}

    workspaceVisible = true;
    activeTabId = tab.id;
    attachToMainWindow(tab);
    syncViewVisibility();
    broadcast();
    return { ok: true, state: getState() };
  }

  function openExternal(tabId) {
    const tab = findTab(tabId);
    if (!tab || !isAllowedPlatformUrl(tab.url)) {
      return { ok: false, error: 'No valid tab URL to open.' };
    }
    if (shell && typeof shell.openExternal === 'function') {
      shell.openExternal(tab.url).catch(() => {});
    }
    return { ok: true, url: tab.url };
  }

  function saveNamedLayout(rawName) {
    if (!restored) restoreTabs();
    const name = String(rawName || '').trim().slice(0, 48);
    if (!name) return { ok: false, error: 'Layout name is required.' };
    const existingIdx = savedLayouts.findIndex(l => l.name.toLowerCase() === name.toLowerCase());
    const entry = {
      id: existingIdx !== -1 ? savedLayouts[existingIdx].id : ('layout-' + crypto.randomBytes(5).toString('hex')),
      name,
      layout,
      ratios: { ...ratios },
      panels: tabs.slice(0, MAX_TABS).map(t => ({
        platformKey: t.platformKey,
        name: t.name,
        url: t.url,
        zoom: clampZoom(t.zoom),
        minimized: !!t.minimized
      }))
    };
    if (existingIdx !== -1) savedLayouts[existingIdx] = entry;
    else {
      if (savedLayouts.length >= MAX_SAVED_LAYOUTS) savedLayouts.shift();
      savedLayouts.push(entry);
    }
    saveTabsNow();
    broadcast();
    return { ok: true, saved: entry, state: getState() };
  }

  function applySavedLayout(layoutId) {
    if (!restored) restoreTabs();
    const entry = savedLayouts.find(l => l.id === layoutId);
    if (!entry) return { ok: false, error: 'Saved layout not found.' };

    layout = normalizeLayoutMode(entry.layout, 'three');
    ratios = normalizeRatios(entry.ratios);
    maximizedTabId = null;
    workspaceVisible = true;

    // Reuse already-open tabs matching platformKey so live authenticated sessions stay intact!
    const kept = [];
    const usedIds = new Set();
    for (const p of entry.panels) {
      const match = tabs.find(t => !usedIds.has(t.id) && t.platformKey === p.platformKey);
      if (match) {
        usedIds.add(match.id);
        match.zoom = clampZoom(p.zoom);
        match.minimized = !!p.minimized;
        applyZoomToView(match);
        kept.push(match);
      } else if (isAllowedPlatformUrl(p.url)) {
        kept.push({
          id: 'tab-' + crypto.randomBytes(6).toString('hex'),
          platformKey: sanitizePlatformKey(p.platformKey, p.url),
          name: p.name,
          title: p.name,
          url: p.url,
          initialUrl: p.url,
          favicon: '',
          partition: partitionForPlatform(p.platformKey, p.url),
          loading: !p.minimized,
          canGoBack: false,
          canGoForward: false,
          detached: false,
          minimized: !!p.minimized,
          zoom: clampZoom(p.zoom),
          lazy: !!p.minimized,
          error: null,
          view: null,
          attached: false,
          detachedWindow: null
        });
      }
    }

    // Close tabs not part of the restored layout
    for (const old of tabs) {
      if (!usedIds.has(old.id)) {
        delete panelBounds[old.id];
        destroyTabView(old);
      }
    }
    tabs.length = 0;
    for (const t of kept) tabs.push(t);
    const firstVisible = tabs.find(t => !t.minimized && !t.detached);
    activeTabId = firstVisible ? firstVisible.id : null;
    syncViewVisibility();
    saveTabsNow();
    broadcast();
    return { ok: true, state: getState() };
  }

  function deleteSavedLayout(layoutId) {
    if (!restored) restoreTabs();
    const idx = savedLayouts.findIndex(l => l.id === layoutId);
    if (idx === -1) return { ok: false, error: 'Saved layout not found.' };
    savedLayouts.splice(idx, 1);
    saveTabsNow();
    broadcast();
    return { ok: true, state: getState() };
  }

  // Focus the target panel and dispatch native keyboard input events (no JS/CSS injection).
  // Sends the full modifier sequence (modifier keyDown -> key keyDown/char/keyUp ->
  // modifier keyUp) after a short focus settle delay, because some broker hotkey
  // handlers track modifier keydown/keyup and focus can transfer a tick later.
  async function sendHotkey(tabId, accelerator) {
    if (typeof tabId !== 'string' || !tabId) return { ok: false, error: 'Choose a target panel.' };
    const parsed = parseAccelerator(accelerator);
    if (!parsed) return { ok: false, error: 'Invalid keyboard shortcut.' };
    const lookup = () => {
      const tab = tabs.find(t => t.id === tabId);
      if (!tab) return { error: 'Target panel is not open.' };
      if (tab.error) return { error: 'Target panel failed to load.' };
      if (!tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) {
        return { error: 'Target panel is not loaded.' };
      }
      const detachedOk = tab.detached && tab.detachedWindow && !tab.detachedWindow.isDestroyed();
      if (!tab.attached && !detachedOk) return { error: 'Target panel is not attached.' };
      const wc = tab.view.webContents;
      if (typeof wc.sendInputEvent !== 'function') return { error: 'Keyboard input is unavailable.' };
      if (tab.loading || (typeof wc.isLoading === 'function' && wc.isLoading())) {
        return { error: 'Target panel is still loading.' };
      }
      return { tab, wc, detachedOk };
    };
    let found = lookup();
    if (found.error) return { ok: false, error: found.error };
    try {
      const { tab, wc, detachedOk } = found;
      if (detachedOk && typeof tab.detachedWindow.focus === 'function') tab.detachedWindow.focus();
      else {
        const win = getWindow();
        if (win && !win.isDestroyed() && typeof win.focus === 'function') win.focus();
      }
      if (typeof wc.focus === 'function') wc.focus();
      if (!tab.detached && activeTabId !== tab.id) {
        activeTabId = tab.id;
        broadcast();
      }
      if (focusDelayMs > 0) await new Promise(resolve => setTimeout(resolve, focusDelayMs));
      found = lookup();
      if (found.error) return { ok: false, error: found.error };
      const target = found.wc;
      const modifiers = parsed.modifiers.slice();
      const modCodes = modifiers.map(m => HOTKEY_MOD_KEYCODE[m]).filter(Boolean);
      for (let i = 0; i < modCodes.length; i++) {
        target.sendInputEvent({ type: 'keyDown', keyCode: modCodes[i], modifiers: modifiers.slice(0, i + 1) });
      }
      target.sendInputEvent({ type: 'keyDown', keyCode: parsed.keyCode, modifiers });
      if (parsed.char !== null) target.sendInputEvent({ type: 'char', keyCode: parsed.char, modifiers });
      target.sendInputEvent({ type: 'keyUp', keyCode: parsed.keyCode, modifiers });
      for (let i = modCodes.length - 1; i >= 0; i--) {
        target.sendInputEvent({ type: 'keyUp', keyCode: modCodes[i], modifiers: modifiers.slice(0, i) });
      }
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Could not send the keyboard shortcut.' };
    }
    return { ok: true, tabId, accelerator: parsed.accelerator };
  }

  // Resolve a panel's WebContents + host window for native Saved Login typing.
  function getTypingTarget(tabId) {
    if (typeof tabId !== 'string' || !tabId) return { error: 'Choose a target panel.' };
    const tab = tabs.find(t => t.id === tabId);
    if (!tab) return { error: 'Target panel is not open.' };
    if (tab.error) return { error: 'Target panel failed to load.' };
    if (!tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) return { error: 'Target panel is not loaded.' };
    const detachedOk = tab.detached && tab.detachedWindow && !tab.detachedWindow.isDestroyed();
    if (!tab.attached && !detachedOk) return { error: 'Target panel is not visible.' };
    return { wc: tab.view.webContents, window: detachedOk ? tab.detachedWindow : getWindow(), platformKey: tab.platformKey, tabId: tab.id };
  }

  // Write every used platform session's cookies + DOM storage to disk so broker
  // logins survive restarts. Safe no-op when the session API is unavailable.
  function flushSessions() {
    if (!session || typeof session.fromPartition !== 'function') return [];
    const flushed = [];
    for (const partition of Array.from(configuredPartitions)) {
      try {
        const ses = session.fromPartition(partition);
        if (!ses) continue;
        if (typeof ses.flushStorageData === 'function') {
          const r = ses.flushStorageData();
          if (r && typeof r.catch === 'function') r.catch(() => {});
        }
        if (ses.cookies && typeof ses.cookies.flushStore === 'function') {
          const r = ses.cookies.flushStore();
          if (r && typeof r.catch === 'function') r.catch(() => {});
        }
        flushed.push(partition);
      } catch {}
    }
    return flushed;
  }

  // Swap two panels' positions in the layout without touching their WebContentsViews.
  function swapTabs(tabIdA, tabIdB) {
    if (!restored) restoreTabs();
    const a = typeof tabIdA === 'string' ? tabs.find(t => t.id === tabIdA) : null;
    const b = typeof tabIdB === 'string' ? tabs.find(t => t.id === tabIdB) : null;
    if (!a || !b) return { ok: false, error: 'Tab not found.', state: getState() };
    if (a !== b) {
      const i = tabs.indexOf(a);
      const j = tabs.indexOf(b);
      tabs[i] = b;
      tabs[j] = a;
      saveTabsNow();
      syncViewVisibility();
      broadcast();
    }
    return { ok: true, state: getState() };
  }

  // Reorder panels: listed ids first (in the given order), then every other tab in its
  // previous relative order. No WebContentsView is destroyed, recreated, or reloaded.
  function reorderTabs(orderedIds) {
    if (!restored) restoreTabs();
    const ids = Array.isArray(orderedIds) ? orderedIds.filter(id => typeof id === 'string') : [];
    const picked = [];
    for (const id of ids) {
      const t = tabs.find(x => x.id === id);
      if (t && !picked.includes(t)) picked.push(t);
    }
    if (!picked.length) return { ok: false, error: 'No matching tabs.', state: getState() };
    const rest = tabs.filter(t => !picked.includes(t));
    const next = picked.concat(rest);
    const changed = next.some((t, i) => t !== tabs[i]);
    if (changed) {
      tabs.length = 0;
      for (const t of next) tabs.push(t);
      saveTabsNow();
      syncViewVisibility();
      broadcast();
    }
    return { ok: true, changed, state: getState() };
  }

  function dispose() {
    saveTabsNow();
    flushSessions();
    if (autoFill) autoFill.dispose();
    exportHelper.dispose();
    while (tabs.length) {
      const tab = tabs.pop();
      destroyTabView(tab);
    }
    panelBounds = {};
    activeTabId = null;
    maximizedTabId = null;
    workspaceVisible = false;
  }

  return {
    exportHelper,
    getState,
    restoreTabs,
    openTab,
    activateTab,
    showWorkspace,
    hideTabs,
    closeTab,
    renameTab,
    goBack,
    goForward,
    reload,
    sendHotkey,
    getTypingTarget,
    setBounds,
    setPanelBounds,
    setLayout,
    setRatios,
    setZoom,
    toggleMinimize,
    toggleMaximize,
    detachTab,
    reattachTab,
    openExternal,
    saveNamedLayout,
    applySavedLayout,
    deleteSavedLayout,
    saveTabsNow,
    swapTabs,
    reorderTabs,
    flushSessions,
    dispose
  };
}

module.exports = {
  TOPSTEPX_PARTITION,
  MAX_TABS,
  LAYOUT_MODES,
  MIN_ZOOM,
  MAX_ZOOM,
  isAllowedPlatformUrl,
  normalizePlatformUrl,
  sanitizePlatformKey,
  partitionForPlatform,
  platformWebPreferences,
  isAuthPopupUrl,
  normalizeBounds,
  clampZoom,
  normalizeLayoutMode,
  slotCountForLayout,
  normalizeRatios,
  parseAccelerator,
  createPlatformBrowser
};

