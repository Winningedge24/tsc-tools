'use strict';

const { app, BrowserWindow, Menu, session, shell, screen, dialog, ipcMain } = require('electron');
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
const TOPSTEPX_LOGIN = 'https://www.topstepx.com/login';
function topstepxURL(raw) {
  const u = httpsURL(raw);
  return !!u && (u.hostname === 'topstepx.com' || u.hostname.endsWith('.topstepx.com'));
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
    installBundle(ses, root, desktopCSS);
    ses.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
    ses.setPermissionCheckHandler(() => false);
    win = new BrowserWindow({
      title: 'TradePortal', width: 1440, height: 920, minWidth: 950, minHeight: 650,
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
    wc.on('page-title-updated', (event, title) => {
      event.preventDefault();
      if (!current.isDestroyed()) current.setTitle(siteURL(wc.getURL()) ? 'TradePortal — ' + String(title).slice(0, 80) : 'TradePortal — Sign in');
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
      { label: 'Backtesting', accelerator: 'CmdOrCtrl+2', click: () => navigate(ROOT + 'backtest/') },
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
  function renderMenu() {
    Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
  }
  renderMenu();

  let announcedBuild = 0;
  const repo = 'Winningedge24/tsc-tools';
  const cacheFile = path.join(app.getPath('userData'), 'desktop-releases-v1.json');
  let lastCheck = 0;
  let checking = false;
  let releaseCache;
  async function checkForUpdate() {
    if (checking || Date.now() - lastCheck < 120000) return;
    checking = true;
    lastCheck = Date.now();
    try {
      if (!releaseCache) {
        const raw = await fs.promises.readFile(cacheFile, 'utf8').catch(() => '');
        try { releaseCache = JSON.parse(raw); } catch { releaseCache = null; }
        if (!Array.isArray(releaseCache?.releases)) releaseCache = { releases: [] };
        const age = Date.now() - releaseCache.checkedAt;
        if (age >= 0 && age < 120000) {
          lastCheck = releaseCache.checkedAt;
          await offerUpdate(releaseCache.releases);
          return;
        }
      }
      const headers = {};
      if (releaseCache.etag) headers['If-None-Match'] = releaseCache.etag;
      const response = await fetch('https://api.github.com/repos/' + repo + '/releases?per_page=5', {
        headers, signal: AbortSignal.timeout(8000)
      });
      if (response.status === 304) {
        await offerUpdate(releaseCache.releases);
        return;
      }
      if (!response.ok) return;
      const releases = await response.json();
      if (!Array.isArray(releases)) return;
      releaseCache = { releases, etag: response.headers.get('etag'), checkedAt: Date.now() };
      fs.promises.writeFile(cacheFile, JSON.stringify(releaseCache)).catch(() => {});
      await offerUpdate(releases);
    } finally {
      checking = false;
    }
  }
  async function offerUpdate(releases) {
    const installed = /^0\.1\.(\d+)$/.exec(app.getVersion());
    if (!installed) return;
    let newest = Number(installed[1]);
    let installer;
    for (const release of releases) {
      const match = /^desktop-v0\.1\.(\d+)$/.exec(release.tag_name);
      if (!match || release.draft || release.prerelease || Number(match[1]) <= newest) continue;
      const prefix = 'https://github.com/' + repo + '/releases/download/' + release.tag_name + '/';
      const asset = release.assets.find(item => item.state === 'uploaded' &&
        item.browser_download_url.startsWith(prefix) && /\.exe$/i.test(item.name) &&
        /^sha256:[a-f0-9]{64}$/.test(item.digest));
      if (!asset) continue;
      newest = Number(match[1]);
      installer = asset;
    }
    if (!installer || newest <= announcedBuild) return;
    let busy = false;
    async function install(item) {
      if (busy) return;
      busy = true;
      item.enabled = false;
      try {
        const download = await fetch(installer.browser_download_url, { signal: AbortSignal.timeout(300000) });
        if (!download.ok) throw new Error('Download failed');
        const bytes = Buffer.from(await download.arrayBuffer());
        const hash = require('node:crypto').createHash('sha256').update(bytes).digest('hex');
        if (bytes.length !== installer.size || 'sha256:' + hash !== installer.digest) {
          throw new Error('Installer verification failed');
        }
        const result = await dialog.showMessageBox({
          type: 'question', message: 'Install TSC Tools 0.1.' + newest + '?',
          detail: 'Save your work first. TSC Tools will close to run the Windows installer.',
          buttons: ['Install and close', 'Later'], cancelId: 1, defaultId: 1
        });
        if (result.response !== 0) return;
        const folder = await fs.promises.mkdtemp(path.join(app.getPath('temp'), 'tsc-update-'));
        const file = path.join(folder, 'TSC-Setup.exe');
        await fs.promises.writeFile(file, bytes, { flag: 'wx' });
        const error = await shell.openPath(file);
        if (error) throw new Error(error);
        app.quit();
      } catch {
        dialog.showErrorBox('TSC Tools', 'Could not download, verify or open the installer. Please try Update again.');
      } finally {
        busy = false;
        item.enabled = true;
      }
    }
    announcedBuild = newest;
    const id = 'desktop-update';
    const button = { id, label: 'Update to 0.1.' + newest, click: install };
    const index = menu.findIndex(item => item.id === id);
    if (index < 0) menu.push(button);
    else menu[index] = button;
    renderMenu();
    const choice = await dialog.showMessageBox({
      type: 'info', title: 'TSC Tools', message: 'Update available',
      detail: 'TSC Tools 0.1.' + newest + ' is available. You’re running ' + app.getVersion() + '.',
      buttons: ['Download update', 'Later'], defaultId: 0, cancelId: 1
    });
    if (choice.response === 0 && announcedBuild === newest) {
      await install(Menu.getApplicationMenu().getMenuItemById(id));
    }
  }
  if (process.platform === 'win32' && app.isPackaged && !process.argv.includes('--desktop-smoke')) {
    const refresh = () => checkForUpdate().catch(() => {});
    refresh();
    app.on('browser-window-focus', refresh);
    setInterval(refresh, 5 * 60 * 1000).unref();
  }

  // 1-click TopstepX login: a dedicated window in its own persistent session so the
  // TopstepX sign-in and CSV downloads stay available between visits.
  let topstepxWindow;
  function openTopstepX() {
    if (topstepxWindow && !topstepxWindow.isDestroyed()) {
      if (topstepxWindow.isMinimized()) topstepxWindow.restore();
      topstepxWindow.show(); topstepxWindow.focus();
      return { ok: true, reused: true };
    }
    const login = new BrowserWindow({
      parent: win && !win.isDestroyed() ? win : undefined, width: 1280, height: 860,
      title: 'TopstepX — TradePortal', autoHideMenuBar: true, backgroundColor: '#070812',
      webPreferences: { partition: 'persist:tsc-topstepx', sandbox: true, contextIsolation: true,
        nodeIntegration: false, webSecurity: true, webviewTag: false }
    });
    topstepxWindow = login;
    login.on('closed', () => { if (topstepxWindow === login) topstepxWindow = undefined; });
    const page = login.webContents;
    page.setWindowOpenHandler(({ url }) => {
      if (httpsURL(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:tsc-topstepx', sandbox: true, contextIsolation: true, nodeIntegration: false } } };
      if (httpsURL(url)) shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
    const guardTopstep = (event, details) => {
      const url = typeof details === 'string' ? details : details?.url || event.url;
      if (!httpsURL(url)) event.preventDefault();
    };
    page.on('will-navigate', guardTopstep);
    login.loadURL(TOPSTEPX_LOGIN).catch(() => {});
    return { ok: true, reused: false };
  }
  ipcMain.removeHandler('tsc:platform-open-topstepx');
  ipcMain.handle('tsc:platform-open-topstepx', event => {
    const frame = event.senderFrame;
    if (!win || win.isDestroyed() || event.sender !== win.webContents || !frame || frame.frameTreeNodeId !== event.sender.mainFrame.frameTreeNodeId || !siteURL(frame.url)) throw new Error('Not available from this page.');
    return openTopstepX();
  });
  return { show, navigate, window: () => win, openTopstepX };
}
module.exports = { createPlatform, siteURL, backtestURL, allowedNavigation, topstepxURL, TOPSTEPX_LOGIN };
