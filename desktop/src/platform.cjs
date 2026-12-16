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

function fitDesktopViewport(win) {
  // Keep desktop layout active on compact laptop displays and CI virtual screens.
  // Fit only on initial launch; the standard View menu can adjust zoom afterwards.
  const [width]=win.getContentSize();
  win.webContents.setZoomFactor(Math.max(0.72,Math.min(1,width/1360)));
}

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
    fitDesktopViewport(current);
    current.once('ready-to-show', () => {
      if (current.isDestroyed()) return;
      if (state.maximized) current.maximize();
      current.show();
    });
    current.on('close', saveState);
    current.on('closed', () => { if (win === current) win = null; });
    const wc = current.webContents;
    wc.on('dom-ready', () => { if (siteURL(wc.getURL())) wc.insertCSS(desktopCSS).catch(() => {}); });
    wc.on('page-title-updated', (event, title) => {
      event.preventDefault();
      if (!current.isDestroyed()) current.setTitle(siteURL(wc.getURL()) ? 'TSC Tools — ' + String(title).slice(0, 80) : 'TSC Tools — Sign in');
    });
    wc.on('will-navigate', (event, details) => {
      const url = typeof details === 'string' ? details : details?.url || event.url;
      if (allowedNavigation(url)) return;
      event.preventDefault();
      if (httpsURL(url)) shell.openExternal(url).catch(() => {});
    });
    wc.on('will-redirect', (event, details) => {
      const url = typeof details === 'string' ? details : details?.url || event.url;
      if (!allowedNavigation(url)) event.preventDefault();
    });
    wc.setWindowOpenHandler(({url}) => {
      if (allowedNavigation(url)) current.loadURL(url).catch(() => {});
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
    { label: 'Workspace', submenu: [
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
