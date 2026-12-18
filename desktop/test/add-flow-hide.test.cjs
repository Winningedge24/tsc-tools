'use strict';

// + Add flow must hide EVERY existing panel WebContentsView (Step 1 sends an empty bounds map),
// show only the preview in Step 2, and restore the previous multi-pane layout on Cancel/Save
// without reloading existing tabs.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const pb = require('../src/platform-browser.cjs');

function createMockElectron() {
  const createdViews = [];
  class MockWebContents extends EventEmitter {
    constructor() { super(); this.destroyed = false; this.loadCount = 0; this.zoomFactor = 1; this.history = []; }
    isDestroyed() { return this.destroyed; }
    setUserAgent() {}
    setWindowOpenHandler() {}
    setZoomFactor(z) { this.zoomFactor = z; }
    loadURL(url) { this.loadCount += 1; this.history.push(url); this.emit('did-navigate', {}, url); return Promise.resolve(); }
    reload() { this.loadCount += 1; }
    close() { this.destroyed = true; }
  }
  class MockWebContentsView {
    constructor(opts) {
      this.options = opts;
      this.webContents = new MockWebContents();
      this.bounds = { x: 0, y: 0, width: 0, height: 0 };
      this.visible = true;
      createdViews.push(this);
    }
    setBounds(b) { this.bounds = { ...b }; }
    setVisible(v) { this.visible = !!v; }
    setBackgroundColor() {}
    setBorderRadius() {}
  }
  class MockBrowserWindow extends EventEmitter {
    constructor() {
      super();
      this.destroyed = false;
      this.children = [];
      this.contentView = {
        addChildView: v => { if (!this.children.includes(v)) this.children.push(v); },
        removeChildView: v => { this.children = this.children.filter(x => x !== v); }
      };
      this.webContents = { isDestroyed: () => this.destroyed, send: () => {} };
    }
    isDestroyed() { return this.destroyed; }
    isMinimized() { return false; }
    restore() {}
    show() {}
    focus() {}
    getContentBounds() { return { x: 0, y: 0, width: 1440, height: 920 }; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }
  const session = { fromPartition: () => ({ getUserAgent: () => 'Mozilla/5.0 Chrome/134.0.0.0', setUserAgent: () => {} }) };
  return {
    electron: { WebContentsView: MockWebContentsView, BrowserWindow: MockBrowserWindow, session, shell: { openExternal: () => Promise.resolve() } },
    MockBrowserWindow,
    createdViews
  };
}

function setup() {
  const mock = createMockElectron();
  const mainWin = new mock.MockBrowserWindow();
  const stateFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tsc-addhide-')), 'platform-tabs.json');
  const manager = pb.createPlatformBrowser({ getWindow: () => mainWin, stateFile, electron: mock.electron, chromeVersion: '134.0.0.0' });
  const tabs = [
    ['tradovate', 'Tradovate', 'https://trader.tradovate.com'],
    ['tradingview', 'TradingView', 'https://www.tradingview.com/chart/'],
    ['topstepx', 'TopstepX', 'https://www.topstepx.com/'],
    ['ninjatrader', 'NinjaTrader', 'https://account.ninjatrader.com']
  ].map(([platformKey, name, url]) => manager.openTab({ platformKey, name, url }).tab);
  return { mock, manager, tabs };
}

const LAYOUTS = {
  single: { count: 1, rects: [{ x: 233, y: 151, width: 1198, height: 654 }] },
  two: { count: 2, rects: [{ x: 233, y: 151, width: 665, height: 654 }, { x: 908, y: 151, width: 523, height: 654 }] },
  three: { count: 3, rects: [{ x: 233, y: 151, width: 666, height: 654 }, { x: 909, y: 151, width: 522, height: 320 }, { x: 909, y: 485, width: 522, height: 320 }] },
  four: { count: 4, rects: [{ x: 233, y: 151, width: 666, height: 320 }, { x: 909, y: 151, width: 522, height: 320 }, { x: 233, y: 485, width: 666, height: 320 }, { x: 909, y: 485, width: 522, height: 320 }] }
};

function layoutMap(tabs, layout) {
  const map = {};
  LAYOUTS[layout].rects.forEach((r, i) => { map[tabs[i].id] = r; });
  return map;
}

for (const layout of ['single', 'two', 'three', 'four']) {
  test('+ Add from ' + layout + ' layout: Step 1 hides all views, Step 2 shows only the preview, exit restores the layout', () => {
    const { mock, manager, tabs } = setup();
    const viewOf = tab => mock.createdViews.find(v => v.webContents.history.includes(tab.url) || v.webContents.history.some(u => u.startsWith(tab.url)));
    const vis = () => mock.createdViews.filter(v => !v.webContents.isDestroyed()).map(v => v.visible);

    manager.setLayout(layout);
    manager.setPanelBounds(layoutMap(tabs, layout));
    assert.equal(mock.createdViews.filter(v => v.visible && !v.webContents.isDestroyed()).length, LAYOUTS[layout].count, 'layout shows its panes before Add');
    const loadsBefore = mock.createdViews.map(v => v.webContents.loadCount);
    const viewsBefore = mock.createdViews.length;

    // Step 1: renderer has no panel stages (empty placeholder), so it sends an empty map.
    manager.setPanelBounds({});
    assert.deepEqual(vis(), mock.createdViews.map(() => false), 'Step 1: zero visible views');

    // Any main-process state change while still in Step 1 must not resurrect the active panel.
    manager.activateTab(tabs[0].id);
    assert.equal(mock.createdViews.filter(v => v.visible && !v.webContents.isDestroyed()).length, 0, 'Step 1 stays empty after activateTab');

    // Step 2: preview tab opens as a new tab and is the only stage on screen.
    const preview = manager.openTab({ platformKey: 'custom-example', name: 'Example', url: 'https://example.com/', newTab: true, activate: true }).tab;
    assert.equal(mock.createdViews.length, viewsBefore + 1);
    manager.setPanelBounds({}); // still nothing until the preview stage is measured
    assert.equal(mock.createdViews.filter(v => v.visible && !v.webContents.isDestroyed()).length, 0);
    const full = { x: 233, y: 151, width: 1198, height: 654 };
    manager.setPanelBounds({ [preview.id]: full });
    const pv = mock.createdViews[mock.createdViews.length - 1];
    assert.equal(pv.visible, true, 'preview visible');
    assert.deepEqual(pv.bounds, full, 'preview is full width');
    assert.equal(mock.createdViews.filter(v => v.visible && !v.webContents.isDestroyed()).length, 1, 'Step 2: only the preview is visible');

    // Cancel: preview tab closed, previously active tab re-activated, previous layout bounds re-sent.
    manager.closeTab(preview.id);
    manager.activateTab(tabs[0].id);
    manager.setPanelBounds(layoutMap(tabs, layout));
    assert.equal(manager.getState().layout, layout, 'previous layout kept');
    for (let i = 0; i < tabs.length; i++) {
      const v = viewOf(tabs[i]);
      assert.equal(v.visible, i < LAYOUTS[layout].count, 'tab ' + i + ' visibility restored for ' + layout);
      if (i < LAYOUTS[layout].count) assert.deepEqual(v.bounds, LAYOUTS[layout].rects[i]);
    }
    assert.deepEqual(mock.createdViews.slice(0, viewsBefore).map(v => v.webContents.loadCount), loadsBefore, 'existing tabs never reloaded');

    // Save path: preview kept and swapped into the previously active slot; layout restored.
    const preview2 = manager.openTab({ platformKey: 'custom-example2', name: 'Example 2', url: 'https://example.org/', newTab: true, activate: true }).tab;
    manager.setPanelBounds({ [preview2.id]: full });
    assert.equal(mock.createdViews.filter(v => v.visible && !v.webContents.isDestroyed()).length, 1);
    if (typeof manager.swapTabs === 'function' && layout !== 'single') manager.swapTabs(preview2.id, tabs[0].id);
    manager.activateTab(preview2.id);
    const st = manager.getState();
    const shown = layout === 'single' ? st.tabs.filter(t => t.id === preview2.id) : st.tabs.filter(t => !t.minimized).slice(0, LAYOUTS[layout].count);
    const saveMap = {};
    shown.forEach((t, i) => { saveMap[t.id] = LAYOUTS[layout].rects[i]; });
    manager.setPanelBounds(saveMap);
    assert.equal(manager.getState().layout, layout);
    assert.equal(mock.createdViews.filter(v => v.visible && !v.webContents.isDestroyed()).length, LAYOUTS[layout].count, 'Save restores the pane count');
    assert.ok(shown.some(t => t.id === preview2.id), 'saved preview is on screen');
    assert.deepEqual(mock.createdViews.slice(0, viewsBefore).map(v => v.webContents.loadCount), loadsBefore, 'existing tabs never reloaded');
    manager.dispose();
  });
}

test('Legacy single-rect setBounds still falls back to showing the active tab', () => {
  const { mock, manager, tabs } = setup();
  manager.setPanelBounds(layoutMap(tabs, 'two'));
  manager.setPanelBounds({});
  assert.equal(mock.createdViews.filter(v => v.visible && !v.webContents.isDestroyed()).length, 0);
  manager.setBounds({ x: 224, y: 136, width: 1000, height: 700 });
  assert.equal(mock.createdViews.filter(v => v.visible && !v.webContents.isDestroyed()).length, 1);
  manager.dispose();
});

test('Renderer + Add flow keeps existing layout state and relies on an explicit (possibly empty) bounds map', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.match(ui, /if \(addFlow\) \{\s*var pv = addFlowTab\(\);\s*return pv \? \[pv\] : \[\];/);
  assert.match(ui, /Promise\.resolve\(api\.setPanelBounds\(map\)\)/);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-browser.cjs'), 'utf8');
  assert.match(src, /const hasExplicitMap = panelBoundsExplicit;/);
});
