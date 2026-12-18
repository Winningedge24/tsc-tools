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
    loadURL(url) {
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

  // hideTabs hides all views without destroying them
  manager.hideTabs();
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
