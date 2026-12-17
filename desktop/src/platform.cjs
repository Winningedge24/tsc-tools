'use strict';

const { app, BrowserWindow, Menu, session, shell, screen, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { installBundle } = require('./platform-bundle.cjs');

const ROOT = 'https://winningedge24.github.io/tsc-tools/';
const PARTITION = 'persist:tsc-platform';
const DASHBOARD = ROOT + '#dashboard';
const AUTH_HOSTS = new Set(['uerrtweedpjnputjvjub.supabase.co', 'discord.com', 'www.discord.com']);
function httpsURL(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u : null;
  } catch { return null; }
}
function siteURL(raw) {
  const u = httpsURL(raw);
  return !!u && u.origin === new URL(ROOT).origin && u.pathname.startsWith('/tsc-tools/');
}
function backtestURL(raw) {
  const u = httpsURL(raw);
  return siteURL(raw) && ['/tsc-tools/backtest/', '/tsc-tools/backtest/index.html'].includes(u.pathname);
}
function allowedNavigation(raw) {
  const u = httpsURL(raw);
  return siteURL(raw) || (!!u && AUTH_HOSTS.has(u.hostname));
}

const { attachDesktopViewport } = require('./viewport.cjs');

function createPlatform({ openData, openReplay, root }) {
  const desktopCSS = fs.readFileSync(path.join(__dirname, '..', 'ui', 'workspace.css'), 'utf8');
  let win;
  const statePath = path.join(app.getPath('userData'), 'platform-window.json');
  function readState() {
    try {
      const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      const b = state.bounds;
      if (b && [b.x, b.y, b.width, b.height].every(Number.isInteger) && b.width >= 950 && b.height >= 650 &&
        screen.getAllDisplays().some(({workArea: a}) => b.x < a.x + a.width - 100 && b.x + b.width > a.x + 100 && b.y < a.y + a.height - 100 && b.y + b.height > a.y + 100)) return state;
    } catch {}
    return {};
  }
  function saveState() {
    try { fs.writeFileSync(statePath, JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized() }), { mode: 0o600 }); } catch {}
  }
  function navigate(url) {
    show();
    if (win && !win.isDestroyed()) win.loadURL(url).catch(() => {});
  }
  function show() {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show(); win.focus(); return win;
    }
    const state = readState();
    const ses = session.fromPartition(PARTITION);
    installBundle(ses, root);
    ses.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
    ses.setPermissionCheckHandler(() => false);
    win = new BrowserWindow({
      title: 'TSC Tools', width: 1440, height: 920, minWidth: 950, minHeight: 650,
      ...state.bounds, backgroundColor: '#101418', show: false,
      autoHideMenuBar: false,
      webPreferences: { partition: PARTITION, preload: path.join(__dirname, 'platform-preload.cjs'),
        sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, webviewTag: false }
    });
    const current = win;
    attachDesktopViewport(current, siteURL);
    current.once('ready-to-show', () => {
      if (current.isDestroyed()) return;
      if (state.maximized) current.maximize();
      current.show();
    });
    current.on('close', saveState);
    current.on('closed', () => { if (win === current) win = null; });
    const wc = current.webContents;
    let authWindow;
    let authRecoveryOpen = false;
    function recoverSignIn() {
      if (authRecoveryOpen || current.isDestroyed()) return;
      authRecoveryOpen = true;
      dialog.showMessageBox(current, {
        type: 'warning', title: 'TSC Tools', message: 'Discord sign-in could not finish.',
        detail: 'Return to the workspace and try Discord sign-in again.', buttons: ['Return to workspace']
      }).then(() => {
        if (!current.isDestroyed()) current.loadURL(DASHBOARD).catch(() => {});
      }).catch(() => {}).finally(() => { authRecoveryOpen = false; });
    }
    function authURL(raw) {
      const url = httpsURL(raw);
      return !!url && AUTH_HOSTS.has(url.hostname);
    }
    // Keep OAuth redirects and Discord resources on Chromium's native HTTPS stack.
    function startSignIn(url) {
      if (authWindow) return authWindow.focus();
      const login = new BrowserWindow({
        parent: current, modal: true, width: 940, height: 780,
        title: 'Sign in with Discord', autoHideMenuBar: true,
        webPreferences: {
          partition: 'tsc-discord', sandbox: true, contextIsolation: true,
          nodeIntegration: false, webSecurity: true
        }
      });
      authWindow = login;
      login.on('closed', () => { authWindow = undefined; });
      const page = login.webContents;
      page.session.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
      page.setWindowOpenHandler(() => ({ action: 'deny' }));
      let finished = false;
      function finish(callback) {
        if (finished || login.isDestroyed()) return;
        finished = true;
        setImmediate(() => {
          if (!login.isDestroyed()) login.destroy();
          if (current.isDestroyed()) return;
          if (callback) current.loadURL(callback).catch(recoverSignIn);
          else recoverSignIn();
        });
      }
      function guard(event, details, _inPlace, mainFrame) {
        if (mainFrame === false || event.isMainFrame === false) return;
        const target = typeof details === 'string' ? details : details?.url || event.url;
        if (authURL(target)) return;
        event.preventDefault();
        finish(siteURL(target) ? target : null);
      }
      page.on('will-navigate', guard);
      page.on('will-redirect', guard);
      page.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
        if (mainFrame && code !== -3) finish(null);
      });
      login.loadURL(url).catch(error => {
        if (error.code !== 'ERR_ABORTED') finish(null);
      });
    }
    wc.on('dom-ready', () => { if (siteURL(wc.getURL())) wc.insertCSS(desktopCSS).catch(() => {}); });
    wc.on('page-title-updated', (event, title) => {
      event.preventDefault();
      if (!current.isDestroyed()) current.setTitle(siteURL(wc.getURL()) ? 'TSC Tools — ' + String(title).slice(0, 80) : 'TSC Tools — Sign in');
    });
    function routeNavigation(event, details, external) {
      const url = typeof details === 'string' ? details : details?.url || event.url;
      if (siteURL(url)) return;
      event.preventDefault();
      if (authURL(url)) startSignIn(url);
      else if (external && httpsURL(url)) shell.openExternal(url).catch(() => {});
    }
    wc.on('will-navigate', (event, details) => routeNavigation(event, details, true));
    wc.on('will-redirect', (event, details) => routeNavigation(event, details, false));
    wc.setWindowOpenHandler(({url}) => {
      if (authURL(url)) startSignIn(url);
      else if (siteURL(url)) current.loadURL(url).catch(() => {});
      else if (httpsURL(url)) shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
    wc.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
      if (!mainFrame || code === -3 || current.isDestroyed()) return;
      current.show();
      dialog.showMessageBox(current, { type: 'warning', title: 'TSC Tools', message: 'Could not load your workspace.',
        detail: 'Check your internet connection. Local replay and cached data are still available.',
        buttons: ['Retry', 'Open local replay', 'Close'], defaultId: 0, cancelId: 2 })
        .then(({response}) => {
          if (current.isDestroyed()) return;
          if (response === 0) current.loadURL(DASHBOARD).catch(() => {});
          if (response === 1) openReplay();
          if (response === 2) current.close();
        }).catch(() => {});
    });
    current.loadURL(DASHBOARD).catch(() => {});
    return current;
  }
  const menu = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Dashboard', accelerator: 'CmdOrCtrl+1', click: () => navigate(DASHBOARD) },
      { label: 'Backtesting (local)', accelerator: 'CmdOrCtrl+2', click: () => openReplay() },
      { label: 'Cloud backtesting', click: () => navigate(ROOT + 'backtest/') },
      { label: 'Trading journal', accelerator: 'CmdOrCtrl+3', click: () => navigate(ROOT + 'journal/') },
      { label: 'Trading Academy', click: () => navigate(ROOT + 'trading-class/') },
      { label: 'Trading games', click: () => navigate(ROOT + 'games/') },
      { type: 'separator' }, { label: 'Futures data manager', accelerator: 'CmdOrCtrl+Shift+D', click: () => openData() },
      { label: 'Offline replay', accelerator: 'CmdOrCtrl+Shift+B', click: () => openReplay() },
      { type: 'separator' }, { role: process.platform === 'darwin' ? 'close' : 'quit' }
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
  return { show, navigate, window: () => win };
}
module.exports = { createPlatform, siteURL, backtestURL, allowedNavigation };
