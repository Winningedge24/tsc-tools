'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const tv = require('./tradingview.cjs');

const TOPSTEPX_PARTITION = 'persist:tsc-topstepx';
const MAX_TABS = 16;

const KNOWN_PLATFORM_HOSTS = [
  { key: 'topstepx', hosts: ['topstepx.com'] },
  { key: 'tradingview', hosts: ['tradingview.com'] },
  { key: 'tradovate', hosts: ['tradovate.com'] },
  { key: 'ninjatrader', hosts: ['ninjatrader.com'] }
];

const AUTH_EXACT_HOSTS = new Set([
  'accounts.google.com',
  'accounts.youtube.com',
  'appleid.apple.com',
  'login.microsoftonline.com',
  'login.live.com',
  'x.com',
  'twitter.com',
  'api.twitter.com',
  'facebook.com',
  'www.facebook.com',
  'linkedin.com',
  'www.linkedin.com',
  'github.com',
  'discord.com',
  'www.discord.com',
  'challenges.cloudflare.com',
  'hcaptcha.com',
  'recaptcha.net'
]);

const AUTH_SUFFIX_HOSTS = [
  '.auth0.com',
  '.okta.com',
  '.oktapreview.com',
  '.b2clogin.com',
  '.duosecurity.com',
  '.clerk.accounts.dev',
  '.amazoncognito.com',
  '.onelogin.com',
  '.pingidentity.com'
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
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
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

function defaultNameForUrl(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return 'Platform';
  }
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

  const tabs = [];
  const configuredPartitions = new Set();
  let activeTabId = null;
  let maximized = false;
  let bounds = { x: 224, y: 136, width: 1000, height: 700 };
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
      lazy: !!tab.lazy,
      error: tab.error ? { ...tab.error } : null
    };
  }

  function getState() {
    if (!restored) restoreTabs();
    return {
      tabs: tabs.map(serializeTab),
      activeTabId,
      maximized: !!maximized && !!activeTabId
    };
  }

  function broadcast() {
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
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!stateFile) return;
    try {
      const dir = pathMod.dirname(stateFile);
      if (dir && !fsMod.existsSync(dir)) fsMod.mkdirSync(dir, { recursive: true });
      const payload = {
        version: 1,
        activeTabId,
        tabs: tabs.slice(0, MAX_TABS).map(t => ({
          id: t.id,
          platformKey: t.platformKey,
          name: t.name,
          url: t.url
        }))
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
          lazy: true,
          error: null,
          view: null,
          attached: false,
          detachedWindow: null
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
              width: 980,
              height: 760,
              autoHideMenuBar: true,
              backgroundColor: '#070812',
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
        if (child && child.webContents) {
          wirePopupWindow(child.webContents, partition, getOpenerUrl);
        }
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
    tab.view = view;
    tab.lazy = false;
    tab.attached = false;

    const wc = view.webContents;
    wirePopupWindow(wc, tab.partition, () => tab.url);

    wc.on('did-start-loading', () => {
      tab.loading = true;
      tab.error = null;
      broadcast();
    });
    wc.on('did-stop-loading', () => {
      tab.loading = false;
      syncNavFlags(tab);
      broadcast();
    });
    wc.on('did-navigate', (_event, url) => {
      if (isAllowedPlatformUrl(url)) {
        tab.url = url;
        scheduleSave();
      }
      tab.error = null;
      syncNavFlags(tab);
      broadcast();
    });
    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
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

  function syncViewVisibility() {
    const win = getWindow();
    const hasMain = !!(win && !win.isDestroyed() && win.contentView);
    for (const tab of tabs) {
      if (!tab.view || !tab.view.webContents || tab.view.webContents.isDestroyed()) continue;
      if (tab.detached) continue;
      const shouldShow = hasMain && tab.id === activeTabId && !tab.error && bounds.width > 0 && bounds.height > 0;
      if (shouldShow) {
        if (!tab.attached) attachToMainWindow(tab);
        if (typeof tab.view.setBounds === 'function') tab.view.setBounds(bounds);
        if (typeof tab.view.setVisible === 'function') tab.view.setVisible(true);
      } else if (tab.attached) {
        if (typeof tab.view.setVisible === 'function') tab.view.setVisible(false);
      }
    }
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

    if (!input.newTab) {
      const existing = tabs.find(t => (input.tabId && t.id === input.tabId) || t.platformKey === platformKey);
      if (existing) {
        if (activate) activateTab(existing.id);
        return { ok: true, reused: true, tab: serializeTab(existing), state: getState() };
      }
    }

    if (tabs.length >= MAX_TABS) {
      return { ok: false, error: 'Maximum of ' + MAX_TABS + ' open platform tabs reached.' };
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
      lazy: false,
      error: null,
      view: null,
      attached: false,
      detachedWindow: null
    };
    tabs.push(tab);
    scheduleSave();

    if (activate) {
      activeTabId = tab.id;
      attachToMainWindow(tab);
      syncViewVisibility();
    } else {
      tab.lazy = true;
      tab.loading = false;
    }

    broadcast();
    return { ok: true, reused: false, tab: serializeTab(tab), state: getState() };
  }

  function activateTab(tabId) {
    if (!restored) restoreTabs();
    const tab = tabs.find(t => t.id === tabId);
    if (!tab) return { ok: false, error: 'Tab not found.' };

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
    attachToMainWindow(tab);
    syncViewVisibility();
    scheduleSave();
    broadcast();
    return { ok: true, state: getState() };
  }

  function hideTabs() {
    if (!restored) restoreTabs();
    activeTabId = null;
    maximized = false;
    syncViewVisibility();
    scheduleSave();
    broadcast();
    return { ok: true, state: getState() };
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
    destroyTabView(tab);

    if (activeTabId === tab.id) {
      const next = tabs[idx] || tabs[idx - 1] || null;
      activeTabId = next ? next.id : null;
      if (!activeTabId) maximized = false;
      else if (!next.detached) attachToMainWindow(next);
    }

    syncViewVisibility();
    scheduleSave();
    broadcast();
    return { ok: true, state: getState() };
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
      tab.view.webContents.reload();
    }
    syncViewVisibility();
    broadcast();
    return { ok: true, state: getState() };
  }

  function setBounds(rect) {
    const next = normalizeBounds(rect);
    if (!next) return { ok: false, error: 'Invalid bounds.' };
    bounds = next;
    syncViewVisibility();
    return { ok: true, bounds };
  }

  function toggleMaximize(tabId) {
    const tab = findTab(tabId);
    if (!tab) return { ok: false, error: 'No active tab.' };
    if (activeTabId !== tab.id) activeTabId = tab.id;
    maximized = !maximized;
    syncViewVisibility();
    broadcast();
    return { ok: true, maximized, state: getState() };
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
      width: 1320,
      height: 860,
      minWidth: 720,
      minHeight: 500,
      autoHideMenuBar: true,
      backgroundColor: '#070812',
      webPreferences: platformWebPreferences(tab.partition)
    });

    tab.detached = true;
    tab.detachedWindow = detachedWin;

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
        destroyTabView(tab);
        if (activeTabId === tab.id) {
          const next = tabs[idx] || tabs[idx - 1] || null;
          activeTabId = next ? next.id : null;
          if (!activeTabId) maximized = false;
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
    if (!tab.detached || !tab.detachedWindow) {
      return activateTab(tab.id);
    }
    const dw = tab.detachedWindow;
    tab.detachedWindow = null;
    tab.detached = false;
    try {
      if (!dw.isDestroyed() && dw.contentView && tab.view) {
        dw.contentView.removeChildView(tab.view);
      }
    } catch {}
    try {
      if (!dw.isDestroyed()) dw.destroy();
    } catch {}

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

  function dispose() {
    saveTabsNow();
    while (tabs.length) {
      const tab = tabs.pop();
      destroyTabView(tab);
    }
    activeTabId = null;
    maximized = false;
  }

  return {
    getState,
    restoreTabs,
    openTab,
    activateTab,
    hideTabs,
    closeTab,
    goBack,
    goForward,
    reload,
    setBounds,
    toggleMaximize,
    detachTab,
    reattachTab,
    openExternal,
    saveTabsNow,
    dispose
  };
}

module.exports = {
  TOPSTEPX_PARTITION,
  MAX_TABS,
  isAllowedPlatformUrl,
  normalizePlatformUrl,
  sanitizePlatformKey,
  partitionForPlatform,
  platformWebPreferences,
  isAuthPopupUrl,
  normalizeBounds,
  createPlatformBrowser
};
