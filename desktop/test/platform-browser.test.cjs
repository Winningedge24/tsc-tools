'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const pb = require('../src/platform-browser.cjs');

function createMockElectron() {
  const createdViews = [];
  const createdWindows = [];
  const openedExternal = [];
  const sessions = new Map();

  class MockWebContents extends EventEmitter {
    constructor(prefs) {
      super();
      this.prefs = prefs;
      this.destroyed = false;
      this.userAgent = '';
      this.windowOpenHandler = null;
      this.history = [];
      this.historyIndex = -1;
      this.reloaded = 0;
      this.loadCount = 0;
      this.zoomFactor = 1;
      this.navigationHistory = {
        canGoBack: () => this.historyIndex > 0,
        canGoForward: () => this.historyIndex >= 0 && this.historyIndex < this.history.length - 1,
        goBack: () => {
          if (this.historyIndex > 0) {
            this.historyIndex -= 1;
            this.emit('did-navigate', {}, this.history[this.historyIndex]);
          }
        },
        goForward: () => {
          if (this.historyIndex < this.history.length - 1) {
            this.historyIndex += 1;
            this.emit('did-navigate', {}, this.history[this.historyIndex]);
          }
        }
      };
    }
    isDestroyed() { return this.destroyed; }
    setUserAgent(ua) { this.userAgent = ua; }
    setWindowOpenHandler(fn) { this.windowOpenHandler = fn; }
    setZoomFactor(z) { this.zoomFactor = z; }
    loadURL(url) {
      this.loadCount += 1;
      this.history = this.history.slice(0, this.historyIndex + 1);
      this.history.push(url);
      this.historyIndex = this.history.length - 1;
      this.emit('did-start-loading');
      this.emit('did-navigate', {}, url);
      this.emit('did-stop-loading');
      return Promise.resolve();
    }
    reload() {
      this.reloaded += 1;
      this.emit('did-start-loading');
      this.emit('did-stop-loading');
    }
    close() { this.destroyed = true; }
  }

  class MockWebContentsView {
    constructor(opts) {
      this.options = opts;
      this.webContents = new MockWebContents(opts.webPreferences);
      this.bounds = { x: 0, y: 0, width: 0, height: 0 };
      this.visible = true;
      this.bg = null;
      createdViews.push(this);
    }
    setBounds(b) { this.bounds = { ...b }; }
    setVisible(v) { this.visible = !!v; }
    setBackgroundColor(c) { this.bg = c; }
    setBorderRadius(r) { this.radius = r; }
  }

  class MockBrowserWindow extends EventEmitter {
    constructor(opts = {}) {
      super();
      this.options = opts;
      this.destroyed = false;
      this.focused = false;
      this.shown = false;
      this.sentMessages = [];
      this.children = [];
      this.contentView = {
        addChildView: v => { if (!this.children.includes(v)) this.children.push(v); },
        removeChildView: v => { this.children = this.children.filter(x => x !== v); }
      };
      this.webContents = {
        isDestroyed: () => this.destroyed,
        send: (ch, data) => this.sentMessages.push({ ch, data })
      };
      createdWindows.push(this);
    }
    isDestroyed() { return this.destroyed; }
    isMinimized() { return false; }
    restore() {}
    show() { this.shown = true; }
    focus() { this.focused = true; }
    getContentBounds() { return { x: 0, y: 0, width: 1320, height: 860 }; }
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.emit('closed');
    }
  }

  const session = {
    fromPartition(partition) {
      if (!sessions.has(partition)) {
        let ua = 'Mozilla/5.0 Chrome/134.0.0.0 Electron/45.8.0 tsc-tools-desktop/0.1.0 Safari/537.36';
        sessions.set(partition, {
          partition,
          getUserAgent: () => ua,
          setUserAgent: next => { ua = next; }
        });
      }
      return sessions.get(partition);
    }
  };

  const shell = {
    openExternal(url) {
      openedExternal.push(url);
      return Promise.resolve();
    }
  };

  return {
    electron: { WebContentsView: MockWebContentsView, BrowserWindow: MockBrowserWindow, session, shell },
    MockBrowserWindow,
    createdViews,
    createdWindows,
    openedExternal,
    sessions
  };
}

test('URL validation allows http(s) and blocks file:, javascript:, data:, and credentials', () => {
  assert.equal(pb.isAllowedPlatformUrl('https://www.topstepx.com/login'), true);
  assert.equal(pb.isAllowedPlatformUrl('https://trader.tradovate.com'), true);
  assert.equal(pb.isAllowedPlatformUrl('http://localhost:3000'), true);
  assert.equal(pb.isAllowedPlatformUrl('file:///etc/passwd'), false);
  assert.equal(pb.isAllowedPlatformUrl('javascript:alert(1)'), false);
  assert.equal(pb.isAllowedPlatformUrl('data:text/html,<h1>hi</h1>'), false);
  assert.equal(pb.isAllowedPlatformUrl('https://user:pass@example.com'), false);
  assert.equal(pb.isAllowedPlatformUrl(''), false);
});

test('Partition mapping preserves TopstepX & TradingView sessions and isolates other platforms', () => {
  assert.equal(pb.partitionForPlatform('topstepx', 'https://www.topstepx.com/login'), 'persist:tsc-topstepx');
  assert.equal(pb.partitionForPlatform('', 'https://www.topstepx.com/login'), 'persist:tsc-topstepx');
  assert.equal(pb.partitionForPlatform('tradingview', 'https://www.tradingview.com/chart/'), 'persist:tradingview');
  assert.equal(pb.partitionForPlatform('tradovate', 'https://trader.tradovate.com'), 'persist:platform-tradovate');
  assert.equal(pb.partitionForPlatform('ninjatrader', 'https://account.ninjatrader.com'), 'persist:platform-ninjatrader');
  assert.equal(pb.partitionForPlatform('custom-0', 'https://app.apex.com'), 'persist:platform-custom-0');
});

test('platformWebPreferences enforces strict sandbox isolation with no preload', () => {
  const prefs = pb.platformWebPreferences('persist:platform-tradovate');
  assert.equal(prefs.contextIsolation, true);
  assert.equal(prefs.nodeIntegration, false);
  assert.equal(prefs.sandbox, true);
  assert.equal(prefs.webSecurity, true);
  assert.equal(prefs.webviewTag, false);
  assert.equal(prefs.preload, undefined);
});

test('isAuthPopupUrl permits OAuth/SSO providers and same-domain auth popups', () => {
  assert.equal(pb.isAuthPopupUrl('about:blank', 'https://www.tradingview.com/chart/'), true);
  assert.equal(pb.isAuthPopupUrl('https://accounts.google.com/o/oauth2/v2/auth', 'https://www.tradingview.com/'), true);
  assert.equal(pb.isAuthPopupUrl('https://appleid.apple.com/auth/authorize', 'https://www.topstepx.com/'), true);
  assert.equal(pb.isAuthPopupUrl('https://login.microsoftonline.com/common', 'https://account.ninjatrader.com/'), true);
  assert.equal(pb.isAuthPopupUrl('https://auth.tradovate.com/oauth', 'https://trader.tradovate.com/'), true);
  assert.equal(pb.isAuthPopupUrl('https://news.ycombinator.com/', 'https://trader.tradovate.com/'), false);
  assert.equal(pb.isAuthPopupUrl('javascript:alert(1)', 'https://trader.tradovate.com/'), false);
});

test('Tab manager supports multiple simultaneous tabs, state preservation, nav controls, and isolation', () => {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-pb-test-'));
  const stateFile = path.join(tmpDir, 'platform-tabs.json');

  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile,
    electron: mock.electron,
    chromeVersion: '134.0.0.0'
  });

  manager.setBounds({ x: 224.4, y: 138.6, width: 1180.2, height: 740.8 });

  // Reject invalid URL
  const bad = manager.openTab({ platformKey: 'bad', name: 'Bad', url: 'javascript:alert(1)' });
  assert.equal(bad.ok, false);

  // Open 4 platforms simultaneously
  const r1 = manager.openTab({ platformKey: 'topstepx', name: 'TopstepX', url: 'https://www.topstepx.com/login' });
  const r2 = manager.openTab({ platformKey: 'tradovate', name: 'Tradovate', url: 'https://trader.tradovate.com' });
  const r3 = manager.openTab({ platformKey: 'ninjatrader', name: 'NinjaTrader', url: 'https://account.ninjatrader.com' });
  const r4 = manager.openTab({ platformKey: 'tradingview', name: 'TradingView', url: 'https://www.tradingview.com/chart/' });
  assert.ok(r1.ok && r2.ok && r3.ok && r4.ok);
  assert.equal(manager.getState().tabs.length, 4);
  assert.equal(manager.getState().activeTabId, r4.tab.id);

  // Only active view is visible; background views stay alive (not destroyed)
  assert.equal(mock.createdViews.length, 4);
  assert.equal(mock.createdViews[0].visible, false);
  assert.equal(mock.createdViews[0].webContents.isDestroyed(), false);
  assert.equal(mock.createdViews[3].visible, true);
  assert.deepEqual(mock.createdViews[3].bounds, { x: 224, y: 139, width: 1180, height: 741 });

  // Clean Chrome UA & strict webPreferences on every view
  for (const v of mock.createdViews) {
    assert.equal(v.options.webPreferences.sandbox, true);
    assert.equal(v.options.webPreferences.contextIsolation, true);
    assert.equal(v.options.webPreferences.nodeIntegration, false);
    assert.equal(v.options.webPreferences.preload, undefined);
    assert.doesNotMatch(v.webContents.userAgent, /Electron\//i);
  }

  // OAuth popup handler allows Google OAuth in same partition, denies & opens external for random links
  const tvView = mock.createdViews[3];
  const authDecision = tvView.webContents.windowOpenHandler({ url: 'https://accounts.google.com/o/oauth2/auth', disposition: 'new-window' });
  assert.equal(authDecision.action, 'allow');
  assert.equal(authDecision.overrideBrowserWindowOptions.webPreferences.partition, 'persist:tradingview');
  assert.equal(authDecision.overrideBrowserWindowOptions.webPreferences.sandbox, true);

  const extDecision = tvView.webContents.windowOpenHandler({ url: 'https://example.org/docs', disposition: 'new-window' });
  assert.equal(extDecision.action, 'deny');
  assert.deepEqual(mock.openedExternal, ['https://example.org/docs']);

  // Back / Forward / Reload on active tab
  tvView.webContents.loadURL('https://www.tradingview.com/symbols/NASDAQ-NDX/');
  assert.equal(manager.getState().tabs[3].canGoBack, true);
  manager.goBack();
  assert.equal(manager.getState().tabs[3].url, 'https://www.tradingview.com/chart/');
  assert.equal(manager.getState().tabs[3].canGoForward, true);
  manager.goForward();
  assert.equal(manager.getState().tabs[3].url, 'https://www.tradingview.com/symbols/NASDAQ-NDX/');
  manager.reload();
  assert.equal(tvView.webContents.reloaded, 1);

  // hideTabs hides all views without destroying them. A late open snapshot or
  // delayed focus from the hidden native view cannot undo a newer hide.
  const visibleSnapshot = manager.getState();
  const hiddenSnapshot = manager.hideTabs().state;
  assert.ok(hiddenSnapshot.revision > visibleSnapshot.revision);
  assert.equal(hiddenSnapshot.workspaceVisible, false);
  tvView.webContents.emit('focus');
  assert.equal(manager.getState().revision, hiddenSnapshot.revision);
  assert.equal(manager.getState().activeTabId, null);
  assert.ok(mock.createdViews.every(v => v.visible === false && !v.webContents.isDestroyed()));

  // Maximize toggle
  manager.activateTab(r2.tab.id);
  const maxOn = manager.toggleMaximize();
  assert.equal(maxOn.maximized, true);
  const maxOff = manager.toggleMaximize();
  assert.equal(maxOff.maximized, false);

  // Detach & Re-attach preserves the EXACT live WebContentsView instance
  const tradovateView = mock.createdViews[1];
  manager.detachTab(r2.tab.id);
  assert.equal(manager.getState().tabs[1].detached, true);
  assert.equal(mainWin.children.includes(tradovateView), false);
  const detachedWin = mock.createdWindows[mock.createdWindows.length - 1];
  assert.equal(detachedWin.children.includes(tradovateView), true);
  assert.equal(tradovateView.webContents.isDestroyed(), false);

  manager.reattachTab(r2.tab.id);
  assert.equal(manager.getState().tabs[1].detached, false);
  assert.equal(mainWin.children.includes(tradovateView), true);
  assert.equal(tradovateView.visible, true);
  assert.equal(tradovateView.webContents.isDestroyed(), false);

  // External fallback on did-fail-load (ignores -3 ERR_ABORTED)
  tradovateView.webContents.emit('did-fail-load', {}, -3, 'ERR_ABORTED', 'https://trader.tradovate.com', true);
  assert.equal(manager.getState().tabs[1].error, null);
  tradovateView.webContents.emit('did-fail-load', {}, -105, 'ERR_NAME_NOT_RESOLVED', 'https://trader.tradovate.com', true);
  assert.equal(manager.getState().tabs[1].error.code, -105);
  assert.equal(tradovateView.visible, false);

  // openExternal works
  manager.openExternal(r2.tab.id);
  assert.equal(mock.openedExternal[mock.openedExternal.length - 1], 'https://trader.tradovate.com/');

  // Persist & restore across app restart
  manager.saveTabsNow();
  assert.equal(fs.existsSync(stateFile), true);
  manager.dispose();

  const mainWin2 = new mock.MockBrowserWindow();
  const manager2 = pb.createPlatformBrowser({
    getWindow: () => mainWin2,
    stateFile,
    electron: mock.electron
  });
  const restoredState = manager2.getState();
  assert.equal(restoredState.tabs.length, 4);
  assert.deepEqual(restoredState.tabs.map(t => t.platformKey), ['topstepx', 'tradovate', 'ninjatrader', 'tradingview']);
  assert.ok(restoredState.tabs.every(t => t.lazy === true));

  // Activating a restored tab lazily creates its WebContentsView
  const beforeCount = mock.createdViews.length;
  manager2.activateTab(restoredState.tabs[0].id);
  assert.equal(mock.createdViews.length, beforeCount + 1);
  assert.equal(manager2.getState().tabs[0].lazy, false);

  manager2.dispose();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Multi-panel Trading Workspace: simultaneous views, zero-reload layout/resize, zoom, minimize, and saved layouts', () => {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-ws-test-'));
  const stateFile = path.join(tmpDir, 'platform-tabs.json');

  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile,
    electron: mock.electron,
    chromeVersion: '134.0.0.0'
  });

  // Open 4 platforms
  const t1 = manager.openTab({ platformKey: 'topstepx', name: 'TopstepX', url: 'https://www.topstepx.com/login' }).tab;
  const t2 = manager.openTab({ platformKey: 'tradingview', name: 'TradingView', url: 'https://www.tradingview.com/chart/' }).tab;
  const t3 = manager.openTab({ platformKey: 'tradovate', name: 'Tradovate', url: 'https://trader.tradovate.com' }).tab;
  const t4 = manager.openTab({ platformKey: 'ninjatrader', name: 'NinjaTrader', url: 'https://account.ninjatrader.com' }).tab;

  // Set 3-pane simultaneous bounds (Photo 3 layout)
  manager.setLayout('three');
  manager.setPanelBounds({
    [t1.id]: { x: 232, y: 142, width: 650, height: 700 },
    [t2.id]: { x: 890, y: 142, width: 530, height: 340 },
    [t3.id]: { x: 890, y: 492, width: 530, height: 350 }
  });

  assert.equal(mock.createdViews[0].visible, true);
  assert.equal(mock.createdViews[1].visible, true);
  assert.equal(mock.createdViews[2].visible, true);
  assert.equal(mock.createdViews[3].visible, false);
  assert.deepEqual(mock.createdViews[1].bounds, { x: 890, y: 142, width: 530, height: 340 });

  // Record load counts before switching layouts & dragging dividers
  const loadsBefore = mock.createdViews.map(v => v.webContents.loadCount);

  // Switch across all 4 layouts + update split ratios (clamped to [0.2, 0.8])
  manager.setLayout('two');
  manager.setLayout('four');
  manager.setPanelBounds({
    [t1.id]: { x: 232, y: 142, width: 580, height: 340 },
    [t2.id]: { x: 820, y: 142, width: 580, height: 340 },
    [t3.id]: { x: 232, y: 492, width: 580, height: 340 },
    [t4.id]: { x: 820, y: 492, width: 580, height: 340 }
  });
  assert.equal(mock.createdViews.filter(v => v.visible).length, 4);

  const rat = manager.setRatios({ col: 0.95, leftRow: 0.1, rightRow: 0.62 });
  assert.deepEqual(rat.ratios, { col: 0.8, leftRow: 0.2, rightRow: 0.62 });

  manager.setLayout('single');
  manager.setLayout('three');
  assert.deepEqual(mock.createdViews.map(v => v.webContents.loadCount), loadsBefore);

  // Independent per-panel zoom clamping [0.5, 1.5]
  const zLow = manager.setZoom(t2.id, 0.2);
  assert.equal(zLow.zoom, 0.5);
  assert.equal(mock.createdViews[1].webContents.zoomFactor, 0.5);
  const zHigh = manager.setZoom(t2.id, 2.5);
  assert.equal(zHigh.zoom, 1.5);
  assert.equal(mock.createdViews[1].webContents.zoomFactor, 1.5);
  manager.setZoom(t2.id, 0.85);
  assert.equal(mock.createdViews[1].webContents.zoomFactor, 0.85);
  assert.equal(mock.createdViews[0].webContents.zoomFactor, 1);

  // Minimize hides view without destroying webContents; restore brings it back
  manager.toggleMinimize(t3.id);
  assert.equal(manager.getState().tabs.find(t => t.id === t3.id).minimized, true);
  assert.equal(mock.createdViews[2].visible, false);
  assert.equal(mock.createdViews[2].webContents.isDestroyed(), false);
  manager.toggleMinimize(t3.id);
  assert.equal(manager.getState().tabs.find(t => t.id === t3.id).minimized, false);
  assert.equal(mock.createdViews[2].visible, true);

  // Maximize hides other panels without destroying them; toggling off restores multi-pane
  manager.toggleMaximize(t1.id);
  assert.equal(manager.getState().maximizedTabId, t1.id);
  assert.equal(mock.createdViews[0].visible, true);
  assert.equal(mock.createdViews[1].visible, false);
  assert.equal(mock.createdViews[1].webContents.isDestroyed(), false);
  manager.toggleMaximize(t1.id);
  assert.equal(manager.getState().maximizedTabId, null);
  assert.equal(mock.createdViews[1].visible, true);

  // Save named custom workspace layout, verify persistence & restore across restart
  const saved = manager.saveNamedLayout('NY Open 3-Pane');
  assert.equal(saved.ok, true);
  assert.equal(manager.getState().savedLayouts.length, 1);

  // Applying saved layout reuses existing live views (zero extra loadURL)
  const applyRes = manager.applySavedLayout(saved.saved.id);
  assert.equal(applyRes.ok, true);
  assert.deepEqual(mock.createdViews.map(v => v.webContents.loadCount), loadsBefore);

  manager.dispose();

  // Restart with fresh manager from same stateFile
  const mainWin2 = new mock.MockBrowserWindow();
  const manager2 = pb.createPlatformBrowser({ getWindow: () => mainWin2, stateFile, electron: mock.electron });
  const st2 = manager2.getState();
  assert.equal(st2.layout, 'three');
  assert.equal(st2.savedLayouts.length, 1);
  assert.equal(st2.savedLayouts[0].name, 'NY Open 3-Pane');
  assert.equal(st2.tabs.find(t => t.platformKey === 'tradingview').zoom, 0.85);
  manager2.deleteSavedLayout(st2.savedLayouts[0].id);
  assert.equal(manager2.getState().savedLayouts.length, 0);

  manager2.dispose();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Workspace polish: created platform views get the dark #070812 background and rounded corners', () => {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-pb-polish-'));
  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile: path.join(tmpDir, 'platform-tabs.json'),
    electron: mock.electron,
    chromeVersion: '134.0.0.0'
  });
  manager.openTab({ url: 'https://www.topstepx.com/' });
  manager.openTab({ url: 'https://www.tradingview.com/chart/' });
  manager.openTab({ url: 'https://trader.tradovate.com/' });
  assert.ok(mock.createdViews.length >= 3, 'expected platform views to be created');
  for (const view of mock.createdViews) {
    assert.equal(view.bg, '#070812');
    assert.equal(view.radius, 9);
  }
  manager.dispose();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Workspace polish: views still work when setBackgroundColor/setBorderRadius are unsupported', () => {
  const mock = createMockElectron();
  class LegacyView extends mock.electron.WebContentsView {}
  LegacyView.prototype.setBackgroundColor = undefined;
  LegacyView.prototype.setBorderRadius = undefined;
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-pb-polish-legacy-'));
  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile: path.join(tmpDir, 'platform-tabs.json'),
    electron: { ...mock.electron, WebContentsView: LegacyView },
    chromeVersion: '134.0.0.0'
  });
  const res = manager.openTab({ url: 'https://www.topstepx.com/' });
  assert.notEqual(res && res.ok, false);
  assert.ok(mock.createdViews.length >= 1);
  manager.dispose();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Workspace polish: main.cjs enables dark nativeTheme and OverlayScrollbar before app ready', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.cjs'), 'utf8');
  assert.match(src, /require\('electron'\)/);
  assert.match(src, /nativeTheme[,}][^\n]*require\('electron'\)|\{[^}]*\bnativeTheme\b[^}]*\}\s*=\s*require\('electron'\)/);
  const themeIdx = src.search(/nativeTheme\.themeSource\s*=\s*'dark'/);
  const overlayIdx = src.search(/appendSwitch\('enable-features'/);
  const readyIdx = src.indexOf('app.whenReady()');
  assert.ok(themeIdx > 0, 'nativeTheme.themeSource = dark missing');
  assert.ok(overlayIdx > 0, 'enable-features switch missing');
  assert.ok(themeIdx < readyIdx && overlayIdx < readyIdx, 'polish must run before app.whenReady()');
  assert.match(src, /getSwitchValue\('enable-features'\)/, 'existing enable-features must be preserved');
  assert.match(src, /features\.push\('OverlayScrollbar'\)/);

  const pbSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-browser.cjs'), 'utf8');
  assert.doesNotMatch(pbSrc, /insertCSS|executeJavaScript/, 'no injection into third-party sites');
});

test('Order Hotkeys: parseAccelerator normalizes modifiers and keys and rejects invalid shortcuts', () => {
  const p = pb.parseAccelerator;
  assert.equal(typeof p, 'function');
  assert.deepEqual(p('Shift+B'), { accelerator: 'Shift+B', keyCode: 'B', modifiers: ['shift'], char: 'B' });
  assert.deepEqual(p('shift + s'), { accelerator: 'Shift+S', keyCode: 'S', modifiers: ['shift'], char: 'S' });
  assert.deepEqual(p('Ctrl+Shift+F'), { accelerator: 'Ctrl+Shift+F', keyCode: 'F', modifiers: ['control', 'shift'], char: null });
  assert.deepEqual(p('Alt+X'), { accelerator: 'Alt+X', keyCode: 'X', modifiers: ['alt'], char: null });
  assert.deepEqual(p('b'), { accelerator: 'B', keyCode: 'B', modifiers: [], char: 'b' });
  assert.deepEqual(p('7'), { accelerator: '7', keyCode: '7', modifiers: [], char: '7' });
  assert.equal(p('F1').keyCode, 'F1');
  assert.equal(p('f12').accelerator, 'F12');
  assert.equal(p('Escape').keyCode, 'Escape');
  assert.deepEqual(p('Space'), { accelerator: 'Space', keyCode: 'Space', modifiers: [], char: ' ' });
  assert.deepEqual(p('Shift+Space').modifiers, ['shift']);
  for (const bad of ['', '   ', null, undefined, 42, 'Shift+', 'Ctrl+Shift', 'Bogus', 'F25', 'Shift+Shift+B', 'Ctrl+A+B', 'javascript:alert(1)', '<script>']) {
    assert.equal(p(bad), null, 'should reject ' + JSON.stringify(bad));
  }
});

test('Order Hotkeys: sendHotkey focuses the target panel and dispatches native modifier + keyDown/char/keyUp without reloads or script injection', async () => {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-hotkeys-test-'));
  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile: path.join(tmpDir, 'platform-tabs.json'),
    electron: mock.electron,
    chromeVersion: '134.0.0.0',
    focusDelayMs: 0
  });
  const t1 = manager.openTab({ platformKey: 'topstepx', name: 'TopstepX', url: 'https://www.topstepx.com/login' }).tab;
  const t2 = manager.openTab({ platformKey: 'tradingview', name: 'TradingView', url: 'https://www.tradingview.com/chart/' }).tab;
  manager.setLayout('three');
  manager.setPanelBounds({
    [t1.id]: { x: 232, y: 142, width: 650, height: 700 },
    [t2.id]: { x: 890, y: 142, width: 530, height: 340 }
  });

  const wc1 = mock.createdViews[0].webContents;
  const wc2 = mock.createdViews[1].webContents;
  for (const wc of [wc1, wc2]) {
    wc.events = [];
    wc.focused = 0;
    wc.injected = 0;
    wc.focus = () => { wc.focused += 1; };
    wc.sendInputEvent = ev => { wc.events.push(JSON.parse(JSON.stringify(ev))); };
    wc.executeJavaScript = () => { wc.injected += 1; return Promise.resolve(); };
    wc.insertCSS = () => { wc.injected += 1; return Promise.resolve(''); };
  }
  const loadsBefore = [wc1.loadCount, wc2.loadCount, wc1.reloaded, wc2.reloaded];

  const res = await manager.sendHotkey(t1.id, 'Shift+B');
  assert.deepEqual(res, { ok: true, tabId: t1.id, accelerator: 'Shift+B' });
  assert.equal(wc1.focused, 1);
  assert.deepEqual(wc1.events, [
    { type: 'keyDown', keyCode: 'Shift', modifiers: ['shift'] },
    { type: 'keyDown', keyCode: 'B', modifiers: ['shift'] },
    { type: 'char', keyCode: 'B', modifiers: ['shift'] },
    { type: 'keyUp', keyCode: 'B', modifiers: ['shift'] },
    { type: 'keyUp', keyCode: 'Shift', modifiers: [] }
  ]);
  assert.equal(wc2.events.length, 0, 'other panels must not receive the keystroke');

  wc1.events = [];
  assert.equal((await manager.sendHotkey(t1.id, 'ctrl+shift+f')).accelerator, 'Ctrl+Shift+F');
  assert.deepEqual(wc1.events.map(e => e.type), ['keyDown', 'keyDown', 'keyDown', 'keyUp', 'keyUp', 'keyUp'], 'no char event with Ctrl/Alt/Meta');
  assert.deepEqual(wc1.events.map(e => e.keyCode), ['Control', 'Shift', 'F', 'F', 'Shift', 'Control']);
  assert.deepEqual(wc1.events.find(e => e.keyCode === 'F').modifiers, ['control', 'shift']);

  wc1.events = [];
  await manager.sendHotkey(t1.id, 'q');
  assert.deepEqual(wc1.events[1], { type: 'char', keyCode: 'q', modifiers: [] }, 'no modifier events without modifiers');

  wc2.events = [];
  assert.equal((await manager.sendHotkey(t2.id, 'F5')).ok, true);
  assert.deepEqual(wc2.events.map(e => e.type), ['keyDown', 'keyUp']);

  // Rejections
  assert.equal((await manager.sendHotkey(t1.id, '')).ok, false);
  assert.equal((await manager.sendHotkey(t1.id, 'NotAKey')).ok, false);
  assert.equal((await manager.sendHotkey('tab-missing', 'Shift+B')).ok, false);
  assert.equal((await manager.sendHotkey('', 'Shift+B')).ok, false);
  assert.equal((await manager.sendHotkey(undefined, 'Shift+B')).ok, false);

  assert.equal(wc1.injected + wc2.injected, 0, 'never injects JS/CSS into broker pages');
  assert.deepEqual([wc1.loadCount, wc2.loadCount, wc1.reloaded, wc2.reloaded], loadsBefore, 'sending hotkeys never reloads views');

  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-browser.cjs'), 'utf8');
  const fn = src.slice(src.indexOf('function sendHotkey('), src.indexOf('function dispose() {'));
  assert.ok(fn.includes('sendInputEvent'));
  assert.doesNotMatch(fn, /executeJavaScript|insertCSS|\.click\(/);
  manager.dispose();
});

test('Single pane: webContents focus / mouseDown / keyDown marks the clicked panel active without redundant broadcasts', () => {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-pane-focus-test-'));
  let broadcasts = 0;
  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile: path.join(tmpDir, 'platform-tabs.json'),
    electron: mock.electron,
    onStateChange: () => { broadcasts += 1; }
  });
  const t1 = manager.openTab({ platformKey: 'topstepx', name: 'TopstepX', url: 'https://www.topstepx.com/login' }).tab;
  const t2 = manager.openTab({ platformKey: 'tradovate', name: 'Tradovate', url: 'https://trader.tradovate.com/' }).tab;
  const t3 = manager.openTab({ platformKey: 'tradingview', name: 'TradingView', url: 'https://www.tradingview.com/chart/' }).tab;
  manager.setLayout('three');
  manager.setPanelBounds({
    [t1.id]: { x: 0, y: 0, width: 400, height: 600 },
    [t2.id]: { x: 400, y: 0, width: 400, height: 600 },
    [t3.id]: { x: 800, y: 0, width: 400, height: 600 }
  });
  assert.equal(manager.getState().activeTabId, t3.id);
  const wcOf = id => mock.createdViews.find(v => v.webContents === mock.createdViews.find(x => x === v).webContents && v).webContents;
  const views = mock.createdViews;
  const wc1 = views[0].webContents;
  const wc2 = views[1].webContents;
  void wcOf;

  // Click inside the left panel's page
  wc1.emit('before-input-event', {}, { type: 'mouseDown' });
  assert.equal(manager.getState().activeTabId, t1.id, 'clicking inside a panel makes it active');

  // Redundant events on the already-active panel do not re-broadcast
  let before = broadcasts;
  wc1.emit('focus');
  wc1.emit('before-input-event', {}, { type: 'keyDown' });
  wc1.emit('before-input-event', {}, { type: 'mouseUp' });
  assert.equal(broadcasts, before, 'no redundant broadcast when already active');
  assert.equal(manager.getState().activeTabId, t1.id);

  // Focus event from another panel
  wc2.emit('focus');
  assert.equal(manager.getState().activeTabId, t2.id);

  // Mouse move / keyUp do not switch panels
  wc1.emit('before-input-event', {}, { type: 'mouseMove' });
  wc1.emit('before-input-event', {}, { type: 'keyUp' });
  assert.equal(manager.getState().activeTabId, t2.id);

  // Single pane shows the panel the user just clicked
  wc1.emit('before-input-event', {}, { type: 'mouseDown' });
  manager.setLayout('single');
  assert.equal(manager.getState().activeTabId, t1.id);
  manager.dispose();
});

test('Single pane: background openTab and multi-pane restore keep slot 0 (left / top-left) as activeTabId', () => {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-pane-slot0-test-'));
  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile: path.join(tmpDir, 'platform-tabs.json'),
    electron: mock.electron
  });
  const a = manager.openTab({ platformKey: 'topstepx', name: 'TopstepX', url: 'https://www.topstepx.com/login', activate: false }).tab;
  assert.equal(manager.getState().activeTabId, a.id, 'first background tab becomes slot 0');
  const b = manager.openTab({ platformKey: 'tradovate', name: 'Tradovate', url: 'https://trader.tradovate.com/', activate: false }).tab;
  const c = manager.openTab({ platformKey: 'tradingview', name: 'TradingView', url: 'https://www.tradingview.com/chart/', activate: false }).tab;
  assert.equal(manager.getState().activeTabId, a.id, 'background tabs do not jump activeTabId to the last-opened tab');

  for (const mode of ['two', 'three', 'four']) {
    manager.setLayout(mode);
    assert.equal(manager.getState().activeTabId, a.id, mode + '-pane keeps slot 0 active');
  }

  manager.showWorkspace();
  const saved = manager.saveNamedLayout('Desk');
  assert.equal(saved.ok, true);
  manager.activateTab(c.id);
  assert.equal(manager.getState().activeTabId, c.id);
  const id = manager.getState().savedLayouts[0].id;
  assert.equal(manager.applySavedLayout(id).ok, true);
  assert.equal(manager.getState().layout === 'single', false);
  assert.equal(manager.getState().activeTabId, manager.getState().tabs.find(t => !t.minimized).id, 'restored multi-pane layout makes slot 0 active');
  void b;
  manager.dispose();
});

test('Order Hotkeys: async sendHotkey waits for focus to settle, then dispatches modifiers in order', async () => {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-hotkeys-async-test-'));
  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile: path.join(tmpDir, 'platform-tabs.json'),
    electron: mock.electron,
    focusDelayMs: 20
  });
  const t1 = manager.openTab({ platformKey: 'topstepx', name: 'TopstepX', url: 'https://www.topstepx.com/login' }).tab;
  manager.setPanelBounds({ [t1.id]: { x: 0, y: 0, width: 600, height: 600 } });
  const wc1 = mock.createdViews[0].webContents;
  wc1.events = [];
  wc1.focusedAt = null;
  wc1.focus = () => { wc1.focusedAt = Date.now(); };
  wc1.sendInputEvent = ev => { wc1.events.push({ ...JSON.parse(JSON.stringify(ev)), at: Date.now() }); };

  const pending = manager.sendHotkey(t1.id, 'Ctrl+Alt+Shift+S');
  assert.equal(wc1.events.length, 0, 'no key events dispatched before the focus delay');
  const res = await pending;
  assert.equal(res.ok, true);
  assert.ok(wc1.events[0].at - wc1.focusedAt >= 15, 'keys are sent after the focus settle delay');
  assert.deepEqual(wc1.events.map(e => [e.type, e.keyCode]), [
    ['keyDown', 'Control'], ['keyDown', 'Alt'], ['keyDown', 'Shift'],
    ['keyDown', 'S'], ['keyUp', 'S'],
    ['keyUp', 'Shift'], ['keyUp', 'Alt'], ['keyUp', 'Control']
  ]);
  assert.deepEqual(wc1.events[0].modifiers, ['control']);
  assert.deepEqual(wc1.events[3].modifiers, ['control', 'alt', 'shift']);
  assert.deepEqual(wc1.events[7].modifiers, []);
  manager.dispose();
});


test('Order Hotkeys: preload & IPC wiring for tsc:browser-send-hotkey', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-preload.cjs'), 'utf8');
  const platform = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
  assert.match(preload, /sendHotkey: \(tabId, accelerator\) => ipcRenderer\.invoke\('tsc:browser-send-hotkey'/);
  assert.match(platform, /'tsc:browser-send-hotkey': opts => platformBrowser\.sendHotkey/);
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.match(ui, /api\.sendHotkey\(target\.id, combo\)/);
  assert.match(ui, /var hotkeysArmed = false;/);
  assert.match(ui, /host\.insertBefore\(hkBar, dock\)/);
});

function makeReplaceActiveManager() {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-pb-swap-'));
  const stateFile = path.join(tmpDir, 'platform-tabs.json');
  const manager = pb.createPlatformBrowser({
    getWindow: () => mainWin,
    stateFile,
    electron: mock.electron,
    chromeVersion: '134.0.0.0'
  });
  return { mock, manager, stateFile };
}
const P = {
  topstepx: { platformKey: 'topstepx', name: 'TopstepX', url: 'https://www.topstepx.com/login' },
  tradingview: { platformKey: 'tradingview', name: 'TradingView', url: 'https://www.tradingview.com/chart/' },
  tradovate: { platformKey: 'tradovate', name: 'Tradovate', url: 'https://trader.tradovate.com' },
  ninjatrader: { platformKey: 'ninjatrader', name: 'NinjaTrader', url: 'https://account.ninjatrader.com' }
};
const keys = st => st.tabs.map(t => t.platformKey);
const activeKey = st => (st.tabs.find(t => t.id === st.activeTabId) || {}).platformKey;

test('Quick Launch replaceActive: off-screen platform swaps into the active slot (2 columns)', () => {
  const { mock, manager, stateFile } = makeReplaceActiveManager();
  manager.openTab(P.topstepx);
  const tv = manager.openTab(P.tradingview).tab;
  manager.openTab(P.tradovate);
  manager.setLayout('two');
  manager.activateTab(tv.id);
  const loads = mock.createdViews.map(v => v.webContents.loadCount);
  const views = mock.createdViews.length;

  const res = manager.openTab({ ...P.tradovate, replaceActive: true });
  assert.equal(res.reused, true);
  assert.deepEqual(keys(res.state), ['topstepx', 'tradovate', 'tradingview']);
  assert.equal(activeKey(res.state), 'tradovate');
  assert.equal(mock.createdViews.length, views);
  assert.deepEqual(mock.createdViews.map(v => v.webContents.loadCount), loads);
  assert.equal(mock.createdViews.reduce((n, v) => n + v.webContents.reloaded, 0), 0);
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.deepEqual(saved.tabs.map(t => t.platformKey), ['topstepx', 'tradovate', 'tradingview']);
  assert.equal(saved.activeTabId, res.state.activeTabId);
  manager.dispose();
});

test('Quick Launch replaceActive: already-visible platform swaps slots with the active panel', () => {
  const { mock, manager } = makeReplaceActiveManager();
  const ts = manager.openTab(P.topstepx).tab;
  manager.openTab(P.tradingview);
  manager.openTab(P.tradovate);
  manager.setLayout('two');
  manager.activateTab(ts.id); // left slot active
  const loads = mock.createdViews.map(v => v.webContents.loadCount);

  let st = manager.openTab({ ...P.tradingview, replaceActive: true }).state;
  assert.deepEqual(keys(st), ['tradingview', 'topstepx', 'tradovate']);
  assert.equal(activeKey(st), 'tradingview');

  // Clicking the already-active platform keeps it focused and in place.
  st = manager.openTab({ ...P.tradingview, replaceActive: true }).state;
  assert.deepEqual(keys(st), ['tradingview', 'topstepx', 'tradovate']);
  assert.equal(activeKey(st), 'tradingview');

  assert.deepEqual(mock.createdViews.map(v => v.webContents.loadCount), loads);
  manager.dispose();
});

test('Quick Launch replaceActive: minimized platform is unminimized and swapped into the active slot', () => {
  const { manager } = makeReplaceActiveManager();
  manager.openTab(P.topstepx);
  const tv = manager.openTab(P.tradingview).tab;
  const td = manager.openTab(P.tradovate).tab;
  manager.setLayout('two');
  manager.toggleMinimize(td.id);
  manager.activateTab(tv.id);
  const res = manager.openTab({ ...P.tradovate, replaceActive: true });
  const tdAfter = res.state.tabs.find(t => t.id === td.id);
  assert.equal(tdAfter.minimized, false);
  assert.equal(keys(res.state)[1], 'tradovate');
  assert.equal(activeKey(res.state), 'tradovate');
  manager.dispose();
});

test('Quick Launch replaceActive: unopened platform with full slots is inserted at the active slot, displaced stays open', () => {
  const { mock, manager } = makeReplaceActiveManager();
  manager.openTab(P.topstepx);
  const tv = manager.openTab(P.tradingview).tab;
  manager.openTab(P.tradovate);
  manager.setLayout('two');
  manager.activateTab(tv.id);
  const loads = mock.createdViews.map(v => v.webContents.loadCount);

  const res = manager.openTab({ ...P.ninjatrader, replaceActive: true });
  assert.equal(res.reused, false);
  assert.deepEqual(keys(res.state), ['topstepx', 'ninjatrader', 'tradingview', 'tradovate']);
  assert.equal(activeKey(res.state), 'ninjatrader');
  assert.equal(res.state.tabs.length, 4);
  assert.deepEqual(mock.createdViews.slice(0, 3).map(v => v.webContents.loadCount), loads);

  // Single pane: new platform replaces the shown (active) panel.
  manager.setLayout('single');
  const ts = res.state.tabs.find(t => t.platformKey === 'topstepx');
  manager.activateTab(ts.id);
  manager.closeTab(res.state.tabs.find(t => t.platformKey === 'ninjatrader').id);
  const r2 = manager.openTab({ ...P.ninjatrader, replaceActive: true });
  assert.equal(activeKey(r2.state), 'ninjatrader');
  assert.equal(keys(r2.state)[keys(r2.state).indexOf('ninjatrader') + 1], 'topstepx');
  manager.dispose();
});

test('Quick Launch replaceActive: unopened platform fills an empty slot instead of replacing the only panel', () => {
  const { manager } = makeReplaceActiveManager();
  const ts = manager.openTab(P.topstepx).tab;
  manager.setLayout('two');
  manager.activateTab(ts.id);
  const res = manager.openTab({ ...P.tradingview, replaceActive: true });
  assert.deepEqual(keys(res.state), ['topstepx', 'tradingview']);
  assert.equal(activeKey(res.state), 'tradingview');

  // Without replaceActive (other entry points) behavior is unchanged: append at end.
  manager.setLayout('four');
  const r2 = manager.openTab(P.tradovate);
  assert.deepEqual(keys(r2.state), ['topstepx', 'tradingview', 'tradovate']);
  manager.dispose();
});

test('Quick Launch replaceActive: preload & dock wiring', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-preload.cjs'), 'utf8');
  assert.match(preload, /replaceActive: opts\.replaceActive === true/);
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.match(ui, /openChoice\(item, false, true\);/);
  assert.match(ui, /replaceActive: !!replaceActive/);
});

test('Trading Workspace: double-click panel header toggles maximize, divider double-click resets to 50/50', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');

  // Header double-click -> toggleMaximize, skipping double-clicks on header buttons.
  const head = ui.slice(ui.indexOf('var head = el("div", "tp-ws-pane-head");'), ui.indexOf('var left = el("div", "tp-ws-pane-left");'));
  assert.match(head, /head\.title = "Double-click to expand or restore";/);
  assert.match(head, /head\.addEventListener\("dblclick"/);
  assert.match(head, /t\.closest\("button"\)\) return;/);
  assert.match(head, /api\.toggleMaximize\(tab\.id\)/);

  // Divider double-click -> that split ratio back to 0.5, persisted, bounds re-synced.
  const sp = ui.slice(ui.indexOf('function makeSplitter('), ui.indexOf('function renderGrid()'));
  assert.match(sp, /sp\.addEventListener\("dblclick"/);
  assert.match(sp, /liveRatios\[ratioKey\] = 0\.5;/);
  assert.match(sp, /firstEl\.style\.flex = "0\.5 1 0%";/);
  assert.match(sp, /secondEl\.style\.flex = "0\.5 1 0%";/);
  assert.match(sp, /scheduleBoundsSync\(true\);\s*Promise\.resolve\(api\.setRatios\(/);
});

function reloadCounts(mock) {
  return mock.createdViews.map(v => v.webContents.loadCount + ':' + v.webContents.reloaded);
}

test('swapTabs swaps two panels without reloading or recreating views and saves the order', () => {
  const { mock, manager, stateFile } = makeReplaceActiveManager();
  const ts = manager.openTab(P.topstepx).tab;
  manager.openTab(P.tradingview);
  const td = manager.openTab(P.tradovate).tab;
  manager.setLayout('three');
  manager.activateTab(ts.id);
  const views = mock.createdViews.length;
  const loads = reloadCounts(mock);

  const res = manager.swapTabs(ts.id, td.id);
  assert.equal(res.ok, true);
  assert.deepEqual(keys(res.state), ['tradovate', 'tradingview', 'topstepx']);
  assert.equal(res.state.activeTabId, ts.id);
  assert.equal(mock.createdViews.length, views);
  assert.deepEqual(reloadCounts(mock), loads);
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.deepEqual(saved.tabs.map(t => t.platformKey), ['tradovate', 'tradingview', 'topstepx']);

  assert.equal(manager.swapTabs(ts.id, 'missing').ok, false);
  assert.deepEqual(keys(manager.getState()), ['tradovate', 'tradingview', 'topstepx']);
  manager.dispose();
});

test('reorderTabs puts the listed tabs first in the given order and keeps extra tabs without reloads', () => {
  const { mock, manager, stateFile } = makeReplaceActiveManager();
  const ts = manager.openTab(P.topstepx).tab;
  const tv = manager.openTab(P.tradingview).tab;
  const td = manager.openTab(P.tradovate).tab;
  const nt = manager.openTab(P.ninjatrader).tab;
  const extra = manager.openTab({ platformKey: 'apex-example-com', name: 'Apex', url: 'https://apex.example.com' }).tab;
  manager.setLayout('four');
  const loads = reloadCounts(mock);
  const views = mock.createdViews.length;

  const res = manager.reorderTabs([nt.id, td.id, ts.id, tv.id]);
  assert.equal(res.ok, true);
  assert.deepEqual(keys(res.state), ['ninjatrader', 'tradovate', 'topstepx', 'tradingview', 'apex-example-com']);
  assert.equal(res.state.tabs.length, 5);
  assert.equal(res.state.tabs[4].id, extra.id);
  assert.equal(mock.createdViews.length, views);
  assert.deepEqual(reloadCounts(mock), loads);
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.deepEqual(saved.tabs.map(t => t.platformKey), ['ninjatrader', 'tradovate', 'topstepx', 'tradingview', 'apex-example-com']);

  // Unknown / duplicate ids are ignored; nothing is dropped.
  const r2 = manager.reorderTabs(['nope', tv.id, tv.id, extra.id]);
  assert.deepEqual(keys(r2.state), ['tradingview', 'apex-example-com', 'ninjatrader', 'tradovate', 'topstepx']);
  assert.equal(manager.reorderTabs([]).ok, false);
  assert.equal(manager.reorderTabs('bad').ok, false);
  assert.deepEqual(reloadCounts(mock), loads);
  manager.dispose();
});

test('swapTabs & reorderTabs: preload & IPC wiring, renderer Quick Launch drag-reorder & panel header drag-drop', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-preload.cjs'), 'utf8');
  assert.match(preload, /swapTabs: \(tabIdA, tabIdB\) => ipcRenderer\.invoke\('tsc:browser-swap-tabs'/);
  assert.match(preload, /reorderTabs: ids => ipcRenderer\.invoke\('tsc:browser-reorder-tabs'/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
  assert.match(main, /'tsc:browser-swap-tabs':/);
  assert.match(main, /'tsc:browser-reorder-tabs':/);

  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.match(ui, /tp-quick-launch-v1/);
  assert.match(ui, /node\.setAttribute\("draggable", "true"\)/);
  assert.match(ui, /api\.reorderTabs\(ids\)/);
  assert.match(ui, /tp-ws-dock-add/);
  assert.match(ui, /tp-ws-dock-slot/);
  assert.match(ui, /openChoice\(item, false, true\);/);
  assert.match(ui, /head\.setAttribute\("draggable", canDragPane \? "true" : "false"\)/);
  assert.match(ui, /pane\.classList\.add\("is-drop-target"\)/);
  assert.match(ui, /api\.swapTabs\(idA, idB\)/);
  assert.match(ui, /head\.addEventListener\("dblclick"/);

  const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'workspace.css'), 'utf8');
  assert.match(css, /\.tp-ws-pane\.is-drop-target/);
  assert.match(css, /\.tp-ws-dock-pill\.is-drop-before::before/);
});

test('dispose flushes storage for every used platform partition and tolerates session errors', () => {
  const mock = createMockElectron();
  const flushed = [];
  const orig = mock.electron.session.fromPartition;
  mock.electron.session.fromPartition = partition => {
    const ses = orig(partition);
    if (!ses.flushStorageData) {
      ses.flushStorageData = () => { flushed.push(partition); return Promise.resolve(); };
      ses.cookies = { flushStore: () => Promise.resolve() };
    }
    return ses;
  };
  const mainWin = new mock.MockBrowserWindow();
  const manager = pb.createPlatformBrowser({ getWindow: () => mainWin, electron: mock.electron, chromeVersion: '134.0.0.0' });
  manager.openTab(P.topstepx);
  manager.openTab({ platformKey: 'apex-example-com', name: 'Apex', url: 'https://apex.example.com' });
  manager.dispose();
  assert.ok(flushed.includes('persist:tsc-topstepx'));
  assert.ok(flushed.includes('persist:platform-apex-example-com'));
  assert.equal(pb.partitionForPlatform('apex-example-com', 'https://apex.example.com'), 'persist:platform-apex-example-com');

  // Errors inside session APIs never throw out of dispose.
  const mock2 = createMockElectron();
  mock2.electron.session.fromPartition = () => ({ flushStorageData() { throw new Error('boom'); } });
  const m2 = pb.createPlatformBrowser({ getWindow: () => new mock2.MockBrowserWindow(), electron: mock2.electron });
  m2.openTab(P.tradovate);
  assert.doesNotThrow(() => m2.dispose());
  const m3 = pb.createPlatformBrowser({ getWindow: () => null, electron: { ...mock2.electron, session: undefined } });
  assert.doesNotThrow(() => m3.dispose());
});

test('Saved Logins: preload & IPC wiring, getTypingTarget, panel key button + inline drawer', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-preload.cjs'), 'utf8');
  for (const ch of ['tsc:logins-list', 'tsc:logins-save', 'tsc:logins-delete', 'tsc:logins-copy', 'tsc:logins-type']) assert.ok(preload.includes(ch), ch);
  assert.match(preload, /logins: Object\.freeze\(\{/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
  for (const ch of ['tsc:logins-list', 'tsc:logins-save', 'tsc:logins-delete', 'tsc:logins-copy', 'tsc:logins-type']) assert.ok(main.includes("'" + ch + "':"), ch);
  assert.match(main, /saved-logins\.json/);
  assert.match(main, /savedLogins\.dispose\(\)/);
  assert.doesNotMatch(main, /setUsePlainTextEncryption/);
  const store = fs.readFileSync(path.join(__dirname, '..', 'src', 'saved-logins.cjs'), 'utf8');
  assert.doesNotMatch(store, /executeJavaScript|insertCSS|setUsePlainTextEncryption/);
  assert.match(store, /insertText/);

  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-logins-target-'));
  const manager = pb.createPlatformBrowser({ getWindow: () => mainWin, stateFile: path.join(tmpDir, 'platform-tabs.json'), electron: mock.electron, chromeVersion: '134.0.0.0' });
  const t1 = manager.openTab({ platformKey: 'topstepx', name: 'TopstepX', url: 'https://www.topstepx.com/login' }).tab;
  manager.setPanelBounds({ [t1.id]: { x: 232, y: 142, width: 650, height: 700 } });
  const target = manager.getTypingTarget(t1.id);
  assert.equal(target.platformKey, 'topstepx');
  assert.equal(target.window, mainWin);
  assert.ok(target.wc);
  assert.ok(manager.getTypingTarget('nope').error);
  manager.dispose();

  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.match(ui, /tp-ws-pane-key/);
  assert.match(ui, /Encrypted by OS/);
  assert.match(ui, /Save Encrypted/);
  assert.match(ui, /Copy Password \(20s\)/);
  const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'workspace.css'), 'utf8');
  assert.match(css, /\.tp-ws-pane-key/);
});

test('renameTab renames an open panel, persists the name, and rejects empty names / unknown tabs', () => {
  const { manager, stateFile } = makeReplaceActiveManager();
  const t1 = manager.openTab({ platformKey: 'apex-site', name: 'Apex', url: 'https://apex.example.com' }).tab;
  const views = manager.getState().tabs.length;
  const r = manager.renameTab(t1.id, '  Apex   Trader  ');
  assert.equal(r.ok, true);
  assert.equal(r.tab.name, 'Apex Trader');
  assert.equal(manager.getState().tabs.find(t => t.id === t1.id).name, 'Apex Trader');
  assert.equal(manager.getState().tabs.length, views);
  manager.saveTabsNow();
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.ok(JSON.stringify(saved).includes('Apex Trader'), 'renamed tab persisted');
  assert.equal(manager.renameTab(t1.id, '   ').ok, false);
  assert.equal(manager.renameTab('missing', 'X').ok, false);
  assert.equal(manager.renameTab(t1.id, 'x'.repeat(90)).tab.name.length, 60);
  manager.dispose();
});

test('Browser-style + Add flow & multi-account Saved Logins wiring (preload, IPC, renderer, CSS)', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-preload.cjs'), 'utf8');
  assert.match(preload, /renameTab: \(tabId, name\) => ipcRenderer\.invoke\('tsc:browser-rename'/);
  assert.match(preload, /field: field === 'password' \|\| field === 'both' \? field : 'username'/);
  assert.match(preload, /entryId: typeof entryId === 'string'/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
  assert.match(main, /'tsc:browser-rename':/);

  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.doesNotMatch(ui, /renderAddDrawer/);
  assert.match(ui, /addBtn\.addEventListener\("click", function \(\) \{ openAddFlow\(\); \}\)/);
  assert.match(ui, /function normalizeAddUrl/);
  assert.match(ui, /"Save to Quick Launch"/);
  assert.match(ui, /"Name this site"/);
  assert.match(ui, /api\.renameTab\(tabId, nm\)/);
  assert.match(ui, /newTab: true, activate: true/);
  assert.match(ui, /function cancelAddFlow/);
  assert.match(ui, /tp-add-placeholder/);
  assert.match(ui, /"Type Both"/);
  assert.match(ui, /"\+ Add Login"/);
  assert.match(ui, /tp-sl-acct-pill/);
  assert.match(ui, /loginsApi\.type\(ctx\.tabId, ctx\.platformKey, field, saved\.id\)/);
  assert.match(ui, /Click inside the site's email box first, then click Type Both \(or use Type Email \/ Type Password separately for 2-screen logins\)\./);

  const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'workspace.css'), 'utf8');
  assert.match(css, /\.tp-ws-drawer\.tp-add-bar/);
  assert.match(css, /\.tp-sl-acct-pill/);
  assert.match(css, /\.is-both/);
});

