'use strict';

const { app, BrowserWindow, Menu, session, shell, screen, dialog, ipcMain, safeStorage, clipboard } = require('electron');
const { spawn } = require('node:child_process');
const { createUpdater } = require('./updater.cjs');
const path = require('node:path');
const fs = require('node:fs');
const { installBundle } = require('./platform-bundle.cjs');
const { createQuoteService } = require('./quotes.cjs');
const { createSymbolService } = require('./symbols.cjs');
const tv = require('./tradingview.cjs');
const { createPlatformBrowser } = require('./platform-browser.cjs');
const { createSavedLogins } = require('./saved-logins.cjs');
const { createLoginAutoFill } = require('./login-autofill.cjs');
const { createJournalDownloads } = require('./journal-downloads.cjs');
const { fetchDojoMeta } = require('./dojo-meta.cjs');
const { installYouTubeEmbedReferer } = require('./youtube-embed-referer.cjs');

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
    // Bandit's Dojo: YouTube embeds need an HTTPS Referer (fixes Error 153).
    installYouTubeEmbedReferer(ses);
    ses.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
    ses.setPermissionCheckHandler(() => false);
    win = new BrowserWindow({
      title: 'TradePortal', width: 1440, height: 920, minWidth: 950, minHeight: 650,
      ...state.bounds, backgroundColor: '#090a10', show: false,
      // Frameless dark title bar: the TradePortal top bar becomes the window bar, with
      // dark native minimize/maximize/close buttons drawn by Windows on the right.
      titleBarStyle: 'hidden',
      ...(process.platform === 'win32' ? { titleBarOverlay: { color: '#0b0d1a', symbolColor: '#e2e8f0', height: 56 } } : {}),
      autoHideMenuBar: true,
      webPreferences: { partition: PARTITION, preload: path.join(__dirname, 'platform-preload.cjs'),
        sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, webviewTag: true }
    });
    const current = win;
    attachDesktopViewport(current, siteURL);
    current.once('ready-to-show', () => {
      if (current.isDestroyed()) return;
      if (state.maximized) current.maximize();
      current.show();
    });
    current.on('close', () => { saveState(); platformBrowser.dispose(); savedLogins.dispose(); });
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
        title: 'Sign in with Discord', autoHideMenuBar: true, backgroundColor: '#090a10',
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
    // Embedded "My TradingView": only a TradingView <webview> in the persist:tradingview
    // session may attach; the guest gets no preload/Node and OAuth popups stay in that session.
    wc.on('will-attach-webview', (event, prefs, params) => {
      delete prefs.preload;
      prefs.nodeIntegration = false;
      prefs.nodeIntegrationInSubFrames = false;
      prefs.contextIsolation = true;
      prefs.sandbox = true;
      prefs.webviewTag = false;
      const src = params.src || 'about:blank';
      if (params.partition !== tv.TV_PARTITION || !(src === 'about:blank' || tv.tradingViewPageURL(src))) event.preventDefault();
    });
    wc.on('did-attach-webview', (_event, guest) => {
      guest.setUserAgent(tvUserAgent());
      guest.setWindowOpenHandler(({ url }) => {
        if (url === 'about:blank' || tv.tradingViewLoginURL(url)) return { action: 'allow', overrideBrowserWindowOptions: tvPopupOptions() };
        if (httpsURL(url)) shell.openExternal(url).catch(() => {});
        return { action: 'deny' };
      });
      const guardGuest = (e, details) => {
        const url = typeof details === 'string' ? details : details?.url || e.url;
        if (url === 'about:blank' || tv.tradingViewLoginURL(url)) return;
        e.preventDefault();
        if (httpsURL(url)) shell.openExternal(url).catch(() => {});
      };
      guest.on('will-navigate', guardGuest);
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

  // In-app updater: GitHub Releases discovery + streaming download with live progress.
  // No OS confirmation dialogs; the renderer shows the Update button and download bar.
  const updaterSupported = process.platform === 'win32' && app.isPackaged && !process.argv.includes('--desktop-smoke');
  const updaterClients = new Set();
  const updater = createUpdater({
    currentVersion: app.getVersion(),
    enabled: updaterSupported,
    cacheFile: path.join(app.getPath('userData'), 'desktop-releases-v1.json'),
    fsPromises: fs.promises,
    pathModule: path,
    cryptoModule: require('node:crypto'),
    tempDir: () => app.getPath('temp'),
    // Silent one-click NSIS install (per-user, no UAC/wizard); --force-run relaunches TradePortal afterwards.
    launchInstaller: (file) => new Promise((resolve, reject) => {
      const child = spawn(file, ['/S', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true });
      child.once('error', reject);
      child.once('spawn', () => { child.unref(); resolve(); });
    }),
    quitApp: () => setTimeout(() => app.quit(), 400),
    broadcast: (snapshot) => {
      for (const wc of updaterClients) {
        if (wc.isDestroyed()) { updaterClients.delete(wc); continue; }
        wc.send('tsc:updater-status', snapshot);
      }
    }
  });
  function fromWorkspace(event) {
    const frame = event.senderFrame;
    if (!frame || frame.frameTreeNodeId !== event.sender.mainFrame.frameTreeNodeId) return false;
    if (siteURL(frame.url)) return true;
    try { const u = new URL(frame.url); return u.protocol === 'tsc-site:' && u.hostname === 'local' && ['/backtest/', '/backtest/index.html'].includes(u.pathname); } catch { return false; }
  }
  for (const channel of ['tsc:updater-state', 'tsc:updater-check', 'tsc:updater-install']) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event, options) => {
      if (!fromWorkspace(event)) throw new Error('Not available from this page.');
      if (!updaterClients.has(event.sender)) {
        updaterClients.add(event.sender);
        event.sender.once('destroyed', () => updaterClients.delete(event.sender));
      }
      if (channel === 'tsc:updater-check') return updater.check({ force: !options || options.force !== false });
      if (channel === 'tsc:updater-install') return updater.install();
      return updater.getState();
    });
  }
  if (updaterSupported) {
    const refresh = () => updater.check({ force: false }).catch(() => {});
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
  // Synced TradingView: a persistent persist:tradingview session shared by the TradingView
  // Login window and the dashboard "My TradingView" <webview>, so Sean's saved indicators,
  // drawings, layouts, watchlists and paid live data stay signed in between launches.
  let tradingViewWindow;
  let tvSessionReady = false;
  function tvUserAgent() {
    return tv.cleanChromeUserAgent(session.fromPartition(tv.TV_PARTITION).getUserAgent(), process.versions.chrome);
  }
  function tvPopupOptions() {
    return { autoHideMenuBar: true, backgroundColor: '#070812', webPreferences: { partition: tv.TV_PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false } };
  }
  function tvSession() {
    const ses = session.fromPartition(tv.TV_PARTITION);
    if (!tvSessionReady) {
      tvSessionReady = true;
      ses.setUserAgent(tv.cleanChromeUserAgent(ses.getUserAgent(), process.versions.chrome));
      ses.cookies.on('changed', () => { broadcastTradingViewStatus(); });
    }
    return ses;
  }
  async function tradingViewStatus() {
    let cookies = [];
    try { cookies = await tvSession().cookies.get({}); } catch {}
    return { signedIn: tv.tradingViewSignedIn(cookies), windowOpen: !!(tradingViewWindow && !tradingViewWindow.isDestroyed()) };
  }
  function broadcastTradingViewStatus() {
    tradingViewStatus().then(status => {
      if (win && !win.isDestroyed()) win.webContents.send('tsc:tradingview-status', status);
    }).catch(() => {});
  }
  function prepareTVPage(page) {
    page.setUserAgent(tvUserAgent());
    page.setWindowOpenHandler(({ url }) => {
      if (url === 'about:blank' || tv.tradingViewLoginURL(url)) return { action: 'allow', overrideBrowserWindowOptions: tvPopupOptions() };
      if (httpsURL(url)) shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    });
    page.on('did-create-window', child => prepareTVPage(child.webContents));
    const guard = (event, details) => {
      const url = typeof details === 'string' ? details : details?.url || event.url;
      if (url === 'about:blank' || tv.tradingViewLoginURL(url)) return;
      event.preventDefault();
      if (httpsURL(url)) shell.openExternal(url).catch(() => {});
    };
    page.on('will-navigate', guard);
    page.on('will-redirect', guard);
  }
  async function openTradingView(options) {
    tvSession();
    const opts = options && typeof options === 'object' ? options : {};
    const status = await tradingViewStatus();
    const target = opts.chart || status.signedIn ? tv.tradingViewChartURL(opts.symbol, opts.interval) : tv.TV_SIGNIN;
    if (tradingViewWindow && !tradingViewWindow.isDestroyed()) {
      if (tradingViewWindow.isMinimized()) tradingViewWindow.restore();
      tradingViewWindow.show(); tradingViewWindow.focus();
      if (opts.chart && opts.symbol) tradingViewWindow.loadURL(target).catch(() => {});
      return { ok: true, reused: true, signedIn: status.signedIn };
    }
    const login = new BrowserWindow({
      parent: win && !win.isDestroyed() ? win : undefined, width: 1360, height: 880,
      title: 'TradingView — TradePortal', autoHideMenuBar: true, backgroundColor: '#070812',
      webPreferences: { partition: tv.TV_PARTITION, sandbox: true, contextIsolation: true,
        nodeIntegration: false, webSecurity: true, webviewTag: false }
    });
    tradingViewWindow = login;
    login.on('closed', () => {
      if (tradingViewWindow === login) tradingViewWindow = undefined;
      broadcastTradingViewStatus();
    });
    prepareTVPage(login.webContents);
    login.loadURL(target).catch(() => {});
    return { ok: true, reused: false, signedIn: status.signedIn };
  }
  async function signOutTradingView() {
    const ses = tvSession();
    await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] });
    if (tradingViewWindow && !tradingViewWindow.isDestroyed()) tradingViewWindow.close();
    broadcastTradingViewStatus();
    return { signedIn: false };
  }
  function fromTradePortal(event) {
    const frame = event.senderFrame;
    return !!win && !win.isDestroyed() && event.sender === win.webContents && !!frame && frame.frameTreeNodeId === event.sender.mainFrame.frameTreeNodeId && siteURL(frame.url);
  }
  for (const channel of ['tsc:open-tradingview-login', 'tsc:tradingview-auth-status', 'tsc:tradingview-sign-out']) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event, options) => {
      if (!fromTradePortal(event)) throw new Error('Not available from this page.');
      if (channel === 'tsc:open-tradingview-login') return openTradingView(options);
      if (channel === 'tsc:tradingview-sign-out') return signOutTradingView();
      tvSession();
      return tradingViewStatus();
    });
  }

  // Live watchlist / ticker quotes (TradingView public quote stream), fetched here so the
  // page never needs cross-origin access. Returns the last good values if offline.
  const getQuotes = createQuoteService();
  ipcMain.removeHandler('tsc:platform-quotes');
  ipcMain.handle('tsc:platform-quotes', (event, symbols) => {
    const frame = event.senderFrame;
    if (!win || win.isDestroyed() || event.sender !== win.webContents || !frame || frame.frameTreeNodeId !== event.sender.mainFrame.frameTreeNodeId || !siteURL(frame.url)) throw new Error('Not available from this page.');
    if (!Array.isArray(symbols)) return { ok: false, error: 'bad-request', quotes: {} };
    return getQuotes(symbols.slice(0, 40).filter(s => typeof s === 'string'));
  });
  // Plain ticker / company name -> TradingView symbol (Edit Watchlist search + auto-resolve).
  const symbolService = createSymbolService();
  const symbolSenderOk = event => {
    const frame = event.senderFrame;
    return !!win && !win.isDestroyed() && event.sender === win.webContents && !!frame && frame.frameTreeNodeId === event.sender.mainFrame.frameTreeNodeId && !!siteURL(frame.url);
  };
  ipcMain.removeHandler('tsc:platform-symbol-search');
  ipcMain.handle('tsc:platform-symbol-search', (event, query) => {
    if (!symbolSenderOk(event)) throw new Error('Not available from this page.');
    if (typeof query !== 'string') return { ok: false, error: 'bad-request', results: [] };
    return symbolService.search(query.slice(0, 60));
  });
  ipcMain.removeHandler('tsc:platform-symbol-resolve');
  ipcMain.handle('tsc:platform-symbol-resolve', (event, query) => {
    if (!symbolSenderOk(event)) throw new Error('Not available from this page.');
    if (typeof query !== 'string') return { ok: false, error: 'bad-request' };
    return symbolService.resolve(query.slice(0, 60));
  });
  ipcMain.removeHandler('tsc:platform-open-topstepx');
  ipcMain.handle('tsc:platform-open-topstepx', event => {
    const frame = event.senderFrame;
    if (!win || win.isDestroyed() || event.sender !== win.webContents || !frame || frame.frameTreeNodeId !== event.sender.mainFrame.frameTreeNodeId || !siteURL(frame.url)) throw new Error('Not available from this page.');
    return openTopstepX();
  });
  // Integrated WebContentsView tabbed browser for third-party trading platforms
  // (TopstepX, Tradovate, NinjaTrader, TradingView, and custom platforms).
  const journalDownloads = createJournalDownloads({
    settingsFile: path.join(app.getPath('userData'), 'journal-downloads.json'),
    parse: text => require(path.join(root, 'journal', 'csv-import.js')).parseBrokerCsv(text),
    onChange: status => {
      if (win && !win.isDestroyed()) win.webContents.send('tsc:journal-downloads-changed', status);
    }
  });
  // The dedicated TopstepX login and all embedded browser sessions use the same
  // guarded download observer. No hooks in the external page itself.
  journalDownloads.observe(session.fromPartition('persist:tsc-topstepx'));
  const journalChannels = {
    'tsc:journal-downloads-status': () => journalDownloads.status(),
    'tsc:journal-downloads-enable': enabled => journalDownloads.setEnabled(enabled === true),
    'tsc:journal-downloads-read': id => journalDownloads.read(id),
    'tsc:journal-downloads-dismiss': id => journalDownloads.dismiss(id),
    // Only after a verified successful import: safely delete that downloaded CSV from disk.
    'tsc:journal-downloads-complete': id => journalDownloads.complete(id),
    // Journal export flow: turn on download auto-catch and arm the TopstepX Export finder.
    'tsc:journal-export-start': intent => {
      const i = intent && typeof intent === 'object' ? intent : {};
      if (i.platformKey !== 'topstepx') return { ok: false, error: 'Only TopstepX export is automated.' };
      const tabId = typeof i.tabId === 'string' ? i.tabId.slice(0, 64) : '';
      if (!journalDownloads.status().enabled) journalDownloads.setEnabled(true);
      return platformBrowser.exportHelper.arm(tabId, { journalName: typeof i.journalName === 'string' ? i.journalName.slice(0, 60) : '' });
    },
    'tsc:journal-export-retry': tabId => platformBrowser.exportHelper.retry(typeof tabId === 'string' ? tabId.slice(0, 64) : ''),
    'tsc:journal-export-cancel': tabId => platformBrowser.exportHelper.cancel(typeof tabId === 'string' ? tabId.slice(0, 64) : ''),
    'tsc:journal-export-status': () => ({ sessions: platformBrowser.exportHelper.status() })
  };
  for (const [channel,fn] of Object.entries(journalChannels)) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel,(event,arg)=>{
      if (!fromTradePortal(event) || !['/tsc-tools/journal/','/tsc-tools/journal/index.html'].includes(new URL(event.senderFrame.url).pathname)) throw new Error('Only the journal may access trade exports.');
      if (channel.endsWith('-read') || channel.endsWith('-dismiss') || channel.endsWith('-complete')) {
        if (typeof arg !== 'string' || !/^[a-f0-9]{32}$/.test(arg)) throw new Error('Invalid export reference.');
      }
      return fn(arg);
    });
  }
  // OS-encrypted Saved Logins (safeStorage). Decrypted values never leave the main process:
  // they are only copied to the clipboard or typed natively into the focused site field.
  const savedLogins = createSavedLogins({
    safeStorage,
    clipboard,
    file: path.join(app.getPath('userData'), 'saved-logins.json'),
    getTypingTarget: tabId => platformBrowser.getTypingTarget(tabId)
  });
  // Login-page auto-fill: detects an empty login form on an allowed HTTPS host and types the
  // platform's opted-in saved login with native insertText. Never submits; never sends
  // credentials to the renderer or into page JavaScript.
  const loginAutoFill = createLoginAutoFill({
    hasAutoFill: platformKey => savedLogins.hasAutoFill(platformKey),
    getCredentials: platformKey => savedLogins.getAutoFillCredentials(platformKey),
    notify: info => {
      if (!win || win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) return;
      try {
        win.webContents.send('tsc:login-autofill-status', {
          tabId: String(info.tabId || ''),
          platformKey: String(info.platformKey || ''),
          fields: Array.isArray(info.fields) ? info.fields.filter(f => f === 'username' || f === 'password') : [],
          message: String(info.message || '')
        });
      } catch {}
    }
  });
  const notifyJournal = (channel, payload) => {
    if (!win || win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) return;
    try { win.webContents.send(channel, payload); } catch {}
  };
  const platformBrowser = createPlatformBrowser({
    getWindow: () => win,
    autoFill: loginAutoFill,
    onExportHelperStatus: info => notifyJournal('tsc:journal-export-helper-status', {
      tabId: String(info.tabId || ''),
      state: String(info.state || ''),
      journalName: String(info.journalName || '').slice(0, 60)
    }),
    stateFile: path.join(app.getPath('userData'), 'platform-tabs.json'),
    onSessionInit: (partition, ses) => { if (partition === tv.TV_PARTITION) tvSession(); journalDownloads.observe(ses); }
  });
  const browserHandlers = {
    'tsc:browser-state': () => platformBrowser.getState(),
    'tsc:browser-open': opts => platformBrowser.openTab(opts && typeof opts === 'object' ? opts : {}),
    'tsc:browser-activate': tabId => platformBrowser.activateTab(typeof tabId === 'string' ? tabId : ''),
    'tsc:browser-close': tabId => platformBrowser.closeTab(typeof tabId === 'string' ? tabId : ''),
    'tsc:browser-hide': () => platformBrowser.hideTabs(),
    'tsc:browser-back': tabId => platformBrowser.goBack(typeof tabId === 'string' ? tabId : undefined),
    'tsc:browser-forward': tabId => platformBrowser.goForward(typeof tabId === 'string' ? tabId : undefined),
    'tsc:browser-reload': tabId => platformBrowser.reload(typeof tabId === 'string' ? tabId : undefined),
    'tsc:browser-bounds': rect => platformBrowser.setBounds(rect),
    'tsc:browser-maximize': tabId => platformBrowser.toggleMaximize(typeof tabId === 'string' ? tabId : undefined),
    'tsc:browser-detach': tabId => platformBrowser.detachTab(typeof tabId === 'string' ? tabId : undefined),
    'tsc:browser-reattach': tabId => platformBrowser.reattachTab(typeof tabId === 'string' ? tabId : undefined),
    'tsc:browser-external': tabId => platformBrowser.openExternal(typeof tabId === 'string' ? tabId : undefined),
    'tsc:browser-show': () => platformBrowser.showWorkspace(),
    'tsc:browser-layout': mode => platformBrowser.setLayout(typeof mode === 'string' ? mode : ''),
    'tsc:browser-ratios': next => platformBrowser.setRatios(next && typeof next === 'object' ? next : {}),
    'tsc:browser-panel-bounds': map => platformBrowser.setPanelBounds(map && typeof map === 'object' ? map : {}),
    'tsc:browser-zoom': opts => platformBrowser.setZoom(opts && typeof opts.tabId === 'string' ? opts.tabId : undefined, opts && opts.zoom),
    'tsc:browser-minimize': tabId => platformBrowser.toggleMinimize(typeof tabId === 'string' ? tabId : undefined),
    'tsc:browser-save-layout': name => platformBrowser.saveNamedLayout(typeof name === 'string' ? name : ''),
    'tsc:browser-apply-layout': id => platformBrowser.applySavedLayout(typeof id === 'string' ? id : ''),
    'tsc:browser-delete-layout': id => platformBrowser.deleteSavedLayout(typeof id === 'string' ? id : ''),
    'tsc:browser-swap-tabs': opts => platformBrowser.swapTabs(opts && typeof opts.tabIdA === 'string' ? opts.tabIdA : '', opts && typeof opts.tabIdB === 'string' ? opts.tabIdB : ''),
    'tsc:browser-rename': opts => platformBrowser.renameTab(opts && typeof opts.tabId === 'string' ? opts.tabId.slice(0, 64) : '', opts && typeof opts.name === 'string' ? opts.name.slice(0, 60) : ''),
    'tsc:browser-reorder-tabs': ids => platformBrowser.reorderTabs(Array.isArray(ids) ? ids.filter(id => typeof id === 'string').slice(0, 64).map(id => id.slice(0, 64)) : []),
    'tsc:browser-send-hotkey': opts => platformBrowser.sendHotkey(opts && typeof opts.tabId === 'string' ? opts.tabId : '', opts && typeof opts.accelerator === 'string' ? opts.accelerator.slice(0, 48) : '')
  };
  const loginHandlers = {
    'tsc:logins-list': () => ({ ok: true, available: savedLogins.isAvailable(), entries: savedLogins.list() }),
    'tsc:logins-save': input => savedLogins.save(input && typeof input === 'object' ? {
      ...(typeof input.id === 'string' && input.id ? { id: input.id.slice(0, 64) } : {}),
      platformKey: typeof input.platformKey === 'string' ? input.platformKey.slice(0, 60) : '',
      label: typeof input.label === 'string' ? input.label.slice(0, 80) : '',
      ...(typeof input.accountLabel === 'string' ? { accountLabel: input.accountLabel.slice(0, 40) } : {}),
      username: typeof input.username === 'string' ? input.username.slice(0, 400) : '',
      password: typeof input.password === 'string' ? input.password.slice(0, 600) : '',
      ...(typeof input.autoFill === 'boolean' ? { autoFill: input.autoFill } : {})
    } : {}),
    'tsc:logins-autofill': opts => savedLogins.setAutoFill(
      opts && typeof opts.platformKey === 'string' ? opts.platformKey.slice(0, 60) : '',
      opts && typeof opts.entryId === 'string' ? opts.entryId.slice(0, 64) : '',
      !!opts && opts.enabled === true
    ),
    'tsc:logins-delete': arg => arg && typeof arg === 'object'
      ? savedLogins.remove(typeof arg.platformKey === 'string' ? arg.platformKey.slice(0, 60) : '', typeof arg.entryId === 'string' ? arg.entryId.slice(0, 64) : '')
      : savedLogins.remove(typeof arg === 'string' ? arg.slice(0, 60) : ''),
    'tsc:logins-copy': opts => savedLogins.copyField(opts && typeof opts.platformKey === 'string' ? opts.platformKey.slice(0, 60) : '', opts && typeof opts.field === 'string' ? opts.field : '', opts && typeof opts.entryId === 'string' ? opts.entryId.slice(0, 64) : ''),
    'tsc:logins-type': opts => savedLogins.typeField(opts && typeof opts.tabId === 'string' ? opts.tabId.slice(0, 64) : '', opts && typeof opts.platformKey === 'string' ? opts.platformKey.slice(0, 60) : '', opts && typeof opts.field === 'string' ? opts.field : '', opts && typeof opts.entryId === 'string' ? opts.entryId.slice(0, 64) : '')
  };
  for (const [channel, fn] of Object.entries(loginHandlers)) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event, arg) => {
      if (!fromTradePortal(event)) throw new Error('Not available from this page.');
      return fn(arg);
    });
  }
  for (const [channel, fn] of Object.entries(browserHandlers)) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event, arg) => {
      if (!fromTradePortal(event)) throw new Error('Not available from this page.');
      return fn(arg);
    });
  }
  ipcMain.removeHandler('tsc:dojo-fetch-meta');
  ipcMain.handle('tsc:dojo-fetch-meta', (event, url) => {
    if (!fromTradePortal(event)) throw new Error('Not available from this page.');
    return fetchDojoMeta(typeof url === 'string' ? url.slice(0, 2048) : '');
  });
  return { show, navigate, window: () => win, openTopstepX, platformBrowser };
}
module.exports = { createPlatform, siteURL, backtestURL, allowedNavigation, topstepxURL, TOPSTEPX_LOGIN };

