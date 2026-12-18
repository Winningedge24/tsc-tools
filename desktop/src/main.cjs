'use strict';

const { app, components, BrowserWindow, WebContentsView, ipcMain, clipboard, dialog, shell, session, protocol, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { DataError, HistoricalClient, LocalCache, DataService, rangeParams } = require('./databento.cjs');
const { makeVault } = require('./vault.cjs');
const { desktopDocument } = require('./platform-bundle.cjs');
const { createPlatform, backtestURL, siteURL } = require('./platform.cjs');
const { ensureWidevineReady } = require('./widevine.cjs');

const UI = path.join(__dirname, '..', 'ui');
const SMOKE = process.argv.includes('--desktop-smoke') && !!process.env.TSC_SMOKE_OUTPUT;
if (SMOKE) {
  app.setPath('userData', require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(), 'tsc-smoke-')));
  // Hosted CI macOS runners can lack a usable EGL/GPU context. Use software
  // compositing for screenshots in smoke mode only; normal app GPU stays on.
  app.disableHardwareAcceleration();
}
// Native visual polish for embedded trading platforms (no injection into third-party sites):
// auto-hiding overlay scrollbars replace the bright classic Windows/Chromium scrollbar,
// and the dark theme makes prefers-color-scheme sites and native controls render dark.
{
  const existing = app.commandLine.hasSwitch('enable-features') ? app.commandLine.getSwitchValue('enable-features') : '';
  const features = existing.split(',').map(f => f.trim()).filter(Boolean);
  if (!features.includes('OverlayScrollbar')) features.push('OverlayScrollbar');
  app.commandLine.appendSwitch('enable-features', features.join(','));
}
nativeTheme.themeSource = 'dark';

const SITE_ROOT = () => app.isPackaged ? path.join(process.resourcesPath, 'site') : path.resolve(__dirname, '..', '..');
const SIGNUP = 'https://databento.com/signup';
const KEYS = 'https://databento.com/portal/keys';
const REPLAY = 'tsc-site://local/backtest/index.html';
const PORTAL_PARTITION = 'persist:tsc-databento-portal';
const REPLAY_PARTITION = 'persist:tsc-offline-replay';
const BAR_HEIGHT = 218;
let launcher, activation, portalView, service, platform;
let init;
const replays = new Set();
const imports = new Map();

protocol.registerSchemesAsPrivileged([{ scheme: 'tsc-site', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

const localPrefs = preload => ({ preload: path.join(__dirname, preload), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, webviewTag: false });

function publicError(err) {
  return err instanceof DataError ? err.message : 'The operation could not be completed. Please try again.';
}

function localPage(win, filename) {
  const url = pathToFileURL(path.join(UI, filename)).href;
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-redirect', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return { url, load: () => win.loadURL(url) };
}

function mainFrameEvent(event) {
  return Boolean(event.senderFrame && event.sender.mainFrame && event.senderFrame.frameTreeNodeId === event.sender.mainFrame.frameTreeNodeId);
}
function trusted(event, win, filename) {
  if (!win || win.isDestroyed() || event.sender !== win.webContents || !mainFrameEvent(event) ||
      event.senderFrame.url !== pathToFileURL(path.join(UI, filename)).href) {
    throw new DataError('This action is not available from this window.');
  }
}
function launcherAction(fn) {
  return async (event, ...args) => { trusted(event, launcher, 'index.html'); await init; return fn(...args); };
}
function activationAction(fn) {
  return async (event, ...args) => { trusted(event, activation, 'activate.html'); await init; return fn(...args); };
}
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    try { return { ok: true, value: await fn(event, ...args) }; }
    catch (err) { return { ok: false, error: publicError(err) }; }
  });
}
function publish() {
  if (launcher && !launcher.isDestroyed()) launcher.webContents.send('tsc:connection', service.status);
}

function makeLauncher() {
  if (launcher && !launcher.isDestroyed()) { launcher.focus(); return; }
  launcher = new BrowserWindow({ title: 'TSC Tools — Futures Data Manager', width: 1040, height: 760, minWidth: 720, minHeight: 620, backgroundColor: '#090a10', autoHideMenuBar: true, webPreferences: localPrefs('preload.cjs') });
  localPage(launcher, 'index.html').load().catch(() => {});
  launcher.on('closed', () => { launcher = null; });
}

function remoteHost(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    return url.hostname;
  } catch { return ''; }
}

function allowedRemote(raw) {
  const host = remoteHost(raw);
  return host === 'databento.com' || host.endsWith('.databento.com') ||
    ['checkout.stripe.com', 'billing.stripe.com', 'accounts.google.com', 'login.microsoftonline.com'].includes(host);
}
function databentoOrigin(raw) {
  const host = remoteHost(raw);
  return host === 'databento.com' || host.endsWith('.databento.com');
}
function navigationURL(details) { return typeof details === 'string' ? details : details?.url; }

function showActivation(parent = launcher) {
  if (activation && !activation.isDestroyed()) { activation.focus(); return activation; }
  const win = new BrowserWindow({ parent, modal: true, title: 'Activate Futures Data — TSC Tools', width: 1050, height: 780, minWidth: 770, minHeight: 560, backgroundColor: '#090a10', autoHideMenuBar: true, webPreferences: localPrefs('preload.cjs') });
  activation = win;
  const portalSession = session.fromPartition(PORTAL_PARTITION);
  // Permit a user-initiated sanitized clipboard write (the official Copy icon).
  // Never grant clipboard read permission to the website.
  portalSession.setPermissionRequestHandler((wc, permission, callback, details) => callback(permission === 'clipboard-sanitized-write' && databentoOrigin(details.requestingUrl || wc.getURL())));
  portalSession.setPermissionCheckHandler((wc, permission, origin) => permission === 'clipboard-sanitized-write' && databentoOrigin(origin));
  const rejectDownload = event => event.preventDefault();
  portalSession.on('will-download', rejectDownload);
  const view = new WebContentsView({ webPreferences: { session: portalSession, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, webviewTag: false, safeDialogs: true } });
  portalView = view;
  win.contentView.addChildView(view);
  function resize() {
    if (win.isDestroyed()) return;
    const [width, height] = win.getContentSize();
    view.setBounds({ x: 0, y: BAR_HEIGHT, width, height: Math.max(0, height - BAR_HEIGHT) });
  }
  function updatePortal(raw, message) {
    if (win.isDestroyed()) return;
    const host = remoteHost(raw);
    let phase = 'signup';
    // URL only for progress; never inspect the document, fields, cookies, or secrets.
    try {
      const url = new URL(raw);
      if (databentoOrigin(raw) && url.pathname.startsWith('/portal/keys')) phase = 'connect';
      else if (databentoOrigin(raw) && url.pathname.startsWith('/portal')) phase = 'portal';
    } catch {}
    win.webContents.send('tsc:portal-location', { host: host || 'databento.com', phase, message: message || '' });
  }
  const wc = view.webContents;
  const guard = (event, details) => {
    const url = navigationURL(details) || event.url;
    if (!allowedRemote(url)) {
      event.preventDefault();
      updatePortal(wc.getURL(), 'This redirect needs your regular browser. Use Open in browser below.');
    }
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  wc.setWindowOpenHandler(() => {
    updatePortal(wc.getURL(), 'If sign-in needs a popup, continue in your regular browser.');
    return { action: 'deny' };
  });
  wc.on('did-navigate', (_event, url) => updatePortal(url));
  wc.on('did-navigate-in-page', (_event, url, isMainFrame) => { if (isMainFrame) updatePortal(url); });
  wc.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) updatePortal(wc.getURL(), 'Unable to load this page. Open the official website in your browser instead.');
  });
  win.on('resize', resize);
  win.on('closed', () => {
    portalSession.removeListener('will-download', rejectDownload);
    if (!wc.isDestroyed()) wc.close();
    if (activation === win) { activation = null; portalView = null; }
  });
  resize();
  localPage(win, 'activate.html').load().then(() => wc.loadURL(SIGNUP)).catch(() => updatePortal(SIGNUP, 'Open the official website in your browser if this page does not load.'));
  return win;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain', '.csv': 'text/csv' };
function localReplayURL(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'tsc-site:' && u.hostname === 'local' && ['/backtest/', '/backtest/index.html'].includes(u.pathname);
  } catch { return false; }
}
function configureReplay() {
  const ses = session.fromPartition(REPLAY_PARTITION);
  const root = SITE_ROOT();
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  // Offline replay: no login, cloud syncing, external scripts, or legacy proxy calls.
  ses.webRequest.onBeforeRequest((request, callback) => callback({ cancel: !/^(tsc-site|data|blob):/.test(request.url) }));
  ses.protocol.handle('tsc-site', async request => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'local' || request.method !== 'GET') return new Response(null, { status: 403 });
      const relative = decodeURIComponent(url.pathname).replace(/^\//, '') + (url.pathname.endsWith('/') ? 'index.html' : '');
      if (relative.includes('\\') || relative.split('/').some(s => s === '..' || s === '.' || s.startsWith('.')) ||
          !/^(backtest|assets|journal)\//.test(relative)) return new Response(null, { status: 403 });
      const target = path.resolve(root, relative);
      if (!target.startsWith(root + path.sep)) return new Response(null, { status: 403 });
      const headers = { 'Content-Type': MIME[path.extname(target).toLowerCase()] || 'application/octet-stream',
        'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'" };
      let bytes = await fs.readFile(target);
      // Same pre-paint desktop markup as the main workspace (classes + obsidian background + desktop CSS).
      if (/\.html$/i.test(target)) bytes = Buffer.from(desktopDocument(bytes.toString('utf8'), await fs.readFile(path.join(UI, 'workspace.css'), 'utf8')));
      return new Response(bytes, { headers });
    } catch { return new Response(null, { status: 404 }); }
  });
}
const { attachDesktopViewport } = require('./viewport.cjs');

function openReplay(dataset) {
  if (!dataset) {
    const existing = [...replays].find(w => !w.isDestroyed());
    if (existing) { existing.focus(); return existing; }
  }
  const win = new BrowserWindow({ title: 'TradePortal — Local replay', width: 1440, height: 900, minWidth: 850, minHeight: 620, autoHideMenuBar: true, backgroundColor: '#090a10',
    titleBarStyle: 'hidden',
    ...(process.platform === 'win32' ? { titleBarOverlay: { color: '#0b0d1a', symbolColor: '#e2e8f0', height: 56 } } : {}),
    webPreferences: { ...localPrefs('backtest-preload.cjs'), partition: REPLAY_PARTITION } });
  win.setMenuBarVisibility(false);
  attachDesktopViewport(win, localReplayURL);
  const id = win.webContents.id;
  replays.add(win);
  if (dataset) imports.set(id, dataset);
  win.webContents.on('will-navigate', (event, details) => { if (!localReplayURL(navigationURL(details) || event.url)) event.preventDefault(); });
  win.webContents.on('will-redirect', (event, details) => { if (!localReplayURL(navigationURL(details) || event.url)) event.preventDefault(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('closed', () => { imports.delete(id); replays.delete(win); });
  win.webContents.on('dom-ready', () => { fs.readFile(path.join(UI,'workspace.css'),'utf8').then(css => win.webContents.insertCSS(css)).catch(() => {}); });
  win.loadURL(REPLAY).catch(() => { if (!win.isDestroyed()) win.close(); });
  return win;
}

function replaySender(event) {
  const win = [...replays].find(w => !w.isDestroyed() && w.webContents === event.sender);
  if (!win || !mainFrameEvent(event) || !localReplayURL(event.senderFrame.url)) throw new DataError('Available only in the bundled local replay.');
  return win;
}
async function connectReplay(win) {
  await init;
  if (service.status.state === 'connected') return service.status;
  if (win.isDestroyed()) return {state:'disconnected'};
  const modal = showActivation(win);
  await new Promise(resolve => modal.isDestroyed() ? resolve() : modal.once('closed', resolve));
  return service.status;
}
async function confirmDownload(win, usd, name) {
  if (win.isDestroyed()) return false;
  if (SMOKE) return true; // Only the isolated synthetic client is active in smoke mode.
  const result = await dialog.showMessageBox(win, {type:'question',title:'Confirm Databento download',message:name,
    detail:'Estimated charge: $' + usd.toFixed(4) + ' USD. Actual usage is billed to your Databento account. Credits may apply. Interrupted requests can incur a charge.',
    buttons:['Cancel','Download'],defaultId:0,cancelId:0,noLink:true});
  return result.response === 1 && !win.isDestroyed();
}
function registerHandlers() {
  handle('tsc:platform-open-replay', async event => {
    const win = platform?.window();
    if (!win || win.isDestroyed() || event.sender !== win.webContents || !mainFrameEvent(event) || !siteURL(event.senderFrame.url)) throw new DataError('Not available from this page.');
    await init; openReplay();
  });
  handle('tsc:replay-status', async event => { replaySender(event); await init; return service.status; });
  handle('tsc:replay-activate', async event => connectReplay(replaySender(event)));
  handle('tsc:replay-disconnect', async event => { replaySender(event); await init; const result = await service.disconnect(); publish(); return result; });
  handle('tsc:replay-request', async (event, range) => {
    const win = replaySender(event); await init;
    rangeParams(range);
    if ((await connectReplay(win)).state !== 'connected' || win.isDestroyed()) return {cancelled:true};
    const quote = await service.estimate(range);
    const result = await service.fetchQuoted(quote.id, (usd,name) => confirmDownload(win,usd,name));
    if (!result || win.isDestroyed()) return {cancelled:true};
    if (result.cacheSaved === false) await dialog.showMessageBox(win,{type:'warning',message:'Data downloaded, but could not be cached.',detail:'The current replay can continue. Check disk space before repeating this download.'});
    return {name:result.name,csv:result.bytes.toString('utf8')};
  });
  handle('tsc:replay-navigate', async (event, relative) => {
    replaySender(event);
    if (typeof relative !== 'string' || !relative.startsWith('/') || relative.startsWith('//')) throw new DataError('Invalid workspace path.');
    const url = new URL('https://winningedge24.github.io/tsc-tools' + relative);
    if (!siteURL(url.href)) throw new DataError('Invalid workspace path.');
    platform.navigate(url.href);
  });
  handle('tsc:platform-open-data', async event => {
    const win = platform?.window();
    if (!win || win.isDestroyed() || event.sender !== win.webContents || !mainFrameEvent(event) || !backtestURL(event.senderFrame.url)) throw new DataError('This action is only available in desktop backtesting.');
    await init;
    makeLauncher();
  });
  handle('tsc:status', launcherAction(() => service.status));
  handle('tsc:activate', launcherAction(() => { showActivation(); }));
  handle('tsc:disconnect', launcherAction(async () => { const result = await service.disconnect(); publish(); return result; }));
  handle('tsc:estimate', launcherAction(input => service.estimate(input)));
  handle('tsc:download', launcherAction(async id => {
    const dataset = await service.fetchQuoted(id, async (usd, name) => {
      const result = await dialog.showMessageBox(launcher, { type: 'question', title: 'Confirm Databento download', message: name,
        detail: 'Estimated Databento charge: $' + usd.toFixed(4) + '. Your personal Databento account is responsible for the actual amount. Credits may apply. A failed or interrupted request may still incur a charge.',
        buttons: ['Cancel', 'Download'], defaultId: 0, cancelId: 0, noLink: true });
      return result.response === 1;
    });
    if (!dataset) return { cancelled: true };
    openReplay(dataset);
    return { opened: true, name: dataset.name, cacheSaved: dataset.cacheSaved };
  }));
  handle('tsc:open-replay', launcherAction(() => openReplay()));
  handle('tsc:portal-keys', activationAction(() => {
    if (portalView && !portalView.webContents.isDestroyed()) portalView.webContents.loadURL(KEYS).catch(() => {});
  }));
  handle('tsc:portal-browser', activationAction(() => {
    const current = portalView?.webContents.getURL() || '';
    let onPortal = false;
    try { onPortal = databentoOrigin(current) && new URL(current).pathname.startsWith('/portal'); } catch {}
    return shell.openExternal(onPortal ? KEYS : SIGNUP);
  }));
  handle('tsc:connect', activationAction(async (mode, manual) => {
    const win = activation;
    if (!win || !win.isFocused()) throw new DataError('Focus the activation window and try again.');
    if (mode !== 'paste' && mode !== 'manual') throw new DataError('Choose Paste & Connect or enter your key.');
    // Read the clipboard exactly once, only on the explicit user action.
    const raw = mode === 'paste' ? clipboard.readText() : manual;
    const result = await service.connect(raw, () => activation === win && !win.isDestroyed());
    publish();
    if (!win.isDestroyed()) win.close();
    return result;
  }));
  handle('tsc:take-import', async event => {
    const win = [...replays].find(w => !w.isDestroyed() && w.webContents === event.sender);
    if (!win || !mainFrameEvent(event) || !localReplayURL(event.senderFrame.url)) throw new DataError('Import is only available in local replay.');
    const value = imports.get(event.sender.id) || null;
    imports.delete(event.sender.id);
    return value;
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => platform?.show());
  app.whenReady().then(async () => {
    // Install/verify the Widevine CDM (Castlabs ECS) before any window or platform view is created.
    // Bounded by a timeout and never throws, so offline/slow first launches still start normally.
    await ensureWidevineReady(components, { smoke: process.argv.includes('--desktop-smoke') });
    app.setName('TSC Tools Desktop');
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    // Trusted UI is bundled with the app and cannot make network requests.
    session.defaultSession.webRequest.onBeforeRequest((request, callback) => callback({ cancel: !/^(file|data|blob):/.test(request.url) }));
    service = new DataService({ client: SMOKE ? require('./smoke.cjs').client() : new HistoricalClient(), cache: new LocalCache(path.join(app.getPath('userData'), 'market-cache')), vault: SMOKE ? require('./smoke.cjs').vault() : makeVault() });
    init = service.initialize().then(publish);
    configureReplay();
    registerHandlers();
    platform = createPlatform({ openData: makeLauncher, openReplay, root: SITE_ROOT() });
    const workspace = platform.show();
    if (SMOKE) require('./smoke.cjs').run({app,workspace,openReplay,service,init}).catch(error => { console.error(error); app.exit(1); });
  }).catch(() => { if (SMOKE) { app.exit(1); return; } dialog.showErrorBox('TSC Tools Desktop', 'Unable to initialize the desktop application.'); app.quit(); });
  app.on('activate', () => platform?.show());
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
