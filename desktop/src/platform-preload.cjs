'use strict';

const { ipcRenderer, contextBridge } = require('electron');
// Apply desktop classes before the first paint (preloads run before page scripts),
// so sidebar navigation never flashes legacy colours before the TradePortal skin loads.
(function earlyDesktopClasses() {
  const root = document.documentElement;
  if (!root) { document.addEventListener('readystatechange', earlyDesktopClasses, { once: true }); return; }
  root.classList.add('tsc-desktop');
  if (location.protocol === 'tsc-site:' || (location.origin === 'https://winningedge24.github.io' && location.pathname.startsWith('/tsc-tools/'))) {
    root.classList.add('tp-desktop');
    if (process.platform === 'win32') root.classList.add('tsc-win');
    else if (process.platform === 'darwin') root.classList.add('tsc-mac');
  }
})();
contextBridge.exposeInMainWorld('tscTradePortal', Object.freeze({
  openTopstepX: () => ipcRenderer.invoke('tsc:platform-open-topstepx'),
  dojo: Object.freeze({
    fetchMeta: url => ipcRenderer.invoke('tsc:dojo-fetch-meta', typeof url === 'string' ? url.slice(0, 2048) : '')
  }),
  journalDownloads: Object.freeze({
    status: () => ipcRenderer.invoke('tsc:journal-downloads-status'),
    setEnabled: enabled => ipcRenderer.invoke('tsc:journal-downloads-enable', enabled === true),
    read: id => ipcRenderer.invoke('tsc:journal-downloads-read', typeof id === 'string' ? id.slice(0,32) : ''),
    dismiss: id => ipcRenderer.invoke('tsc:journal-downloads-dismiss', typeof id === 'string' ? id.slice(0,32) : ''),
    complete: id => ipcRenderer.invoke('tsc:journal-downloads-complete', typeof id === 'string' ? id.slice(0,32) : ''),
    exportStart: intent => ipcRenderer.invoke('tsc:journal-export-start', intent && typeof intent === 'object' ? {
      platformKey: typeof intent.platformKey === 'string' ? intent.platformKey.slice(0, 40) : '',
      tabId: typeof intent.tabId === 'string' ? intent.tabId.slice(0, 64) : '',
      journalName: typeof intent.journalName === 'string' ? intent.journalName.slice(0, 60) : ''
    } : {}),
    exportRetry: tabId => ipcRenderer.invoke('tsc:journal-export-retry', typeof tabId === 'string' ? tabId.slice(0, 64) : ''),
    exportCancel: tabId => ipcRenderer.invoke('tsc:journal-export-cancel', typeof tabId === 'string' ? tabId.slice(0, 64) : ''),
    exportStatus: () => ipcRenderer.invoke('tsc:journal-export-status'),
    onExportHelperStatus: callback => {
      if (typeof callback !== 'function') return () => {};
      const allowed = ['waiting-login', 'searching', 'opened-export', 'not-found', 'cancelled'];
      const handler = (_event, info) => {
        try {
          const i = info && typeof info === 'object' ? info : {};
          if (!allowed.includes(i.state)) return;
          callback({ tabId: typeof i.tabId === 'string' ? i.tabId : '', state: i.state, journalName: typeof i.journalName === 'string' ? i.journalName.slice(0, 60) : '' });
        } catch {}
      };
      ipcRenderer.on('tsc:journal-export-helper-status', handler);
      return () => ipcRenderer.removeListener('tsc:journal-export-helper-status', handler);
    },
    onChange: callback => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, status) => { try { callback(status); } catch {} };
      ipcRenderer.on('tsc:journal-downloads-changed', handler);
      return () => ipcRenderer.removeListener('tsc:journal-downloads-changed', handler);
    }
  }),
  symbolSearch: query => ipcRenderer.invoke('tsc:platform-symbol-search', typeof query === 'string' ? query.slice(0, 60) : ''),
  symbolResolve: query => ipcRenderer.invoke('tsc:platform-symbol-resolve', typeof query === 'string' ? query.slice(0, 60) : ''),
  quotes: symbols => ipcRenderer.invoke('tsc:platform-quotes', Array.isArray(symbols) ? symbols.slice(0, 40).map(String) : []),
  openTradingViewLogin: options => ipcRenderer.invoke('tsc:open-tradingview-login', options && typeof options === 'object' ? { chart: !!options.chart, symbol: typeof options.symbol === 'string' ? options.symbol.slice(0, 60) : undefined, interval: typeof options.interval === 'string' ? options.interval.slice(0, 4) : undefined } : {}),
  getTradingViewStatus: () => ipcRenderer.invoke('tsc:tradingview-auth-status'),
  signOutTradingView: () => ipcRenderer.invoke('tsc:tradingview-sign-out'),
  onTradingViewStatus: callback => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, status) => { try { callback(status); } catch {} };
    ipcRenderer.on('tsc:tradingview-status', handler);
    return () => ipcRenderer.removeListener('tsc:tradingview-status', handler);
  },
  logins: Object.freeze({
    list: () => ipcRenderer.invoke('tsc:logins-list'),
    save: input => ipcRenderer.invoke('tsc:logins-save', input && typeof input === 'object' ? {
      ...(typeof input.id === 'string' && input.id ? { id: input.id.slice(0, 64) } : {}),
      platformKey: typeof input.platformKey === 'string' ? input.platformKey.slice(0, 60) : '',
      label: typeof input.label === 'string' ? input.label.slice(0, 80) : '',
      ...(typeof input.accountLabel === 'string' ? { accountLabel: input.accountLabel.slice(0, 40) } : {}),
      username: typeof input.username === 'string' ? input.username.slice(0, 400) : '',
      password: typeof input.password === 'string' ? input.password.slice(0, 600) : '',
      ...(typeof input.autoFill === 'boolean' ? { autoFill: input.autoFill } : {})
    } : {}),
    setAutoFill: (platformKey, entryId, enabled) => ipcRenderer.invoke('tsc:logins-autofill', {
      platformKey: typeof platformKey === 'string' ? platformKey.slice(0, 60) : '',
      entryId: typeof entryId === 'string' ? entryId.slice(0, 64) : '',
      enabled: enabled === true
    }),
    onAutoFillStatus: callback => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, info) => {
        try {
          const i = info && typeof info === 'object' ? info : {};
          callback({
            tabId: typeof i.tabId === 'string' ? i.tabId : '',
            platformKey: typeof i.platformKey === 'string' ? i.platformKey : '',
            fields: Array.isArray(i.fields) ? i.fields.filter(f => f === 'username' || f === 'password') : [],
            message: typeof i.message === 'string' ? i.message.slice(0, 120) : ''
          });
        } catch {}
      };
      ipcRenderer.on('tsc:login-autofill-status', handler);
      return () => ipcRenderer.removeListener('tsc:login-autofill-status', handler);
    },
    delete: (platformKey, entryId) => ipcRenderer.invoke('tsc:logins-delete', {
      platformKey: typeof platformKey === 'string' ? platformKey.slice(0, 60) : '',
      entryId: typeof entryId === 'string' ? entryId.slice(0, 64) : ''
    }),
    copy: (platformKey, field, entryId) => ipcRenderer.invoke('tsc:logins-copy', {
      platformKey: typeof platformKey === 'string' ? platformKey.slice(0, 60) : '',
      field: field === 'password' ? 'password' : 'username',
      entryId: typeof entryId === 'string' ? entryId.slice(0, 64) : ''
    }),
    type: (tabId, platformKey, field, entryId) => ipcRenderer.invoke('tsc:logins-type', {
      tabId: typeof tabId === 'string' ? tabId.slice(0, 64) : '',
      platformKey: typeof platformKey === 'string' ? platformKey.slice(0, 60) : '',
      field: field === 'password' || field === 'both' ? field : 'username',
      entryId: typeof entryId === 'string' ? entryId.slice(0, 64) : ''
    })
  }),
  browser: Object.freeze({
    getState: () => ipcRenderer.invoke('tsc:browser-state'),
    openTab: opts => ipcRenderer.invoke('tsc:browser-open', opts && typeof opts === 'object' ? {
      id: typeof opts.id === 'string' ? opts.id.slice(0, 60) : undefined,
      platformKey: typeof opts.platformKey === 'string' ? opts.platformKey.slice(0, 60) : undefined,
      name: typeof opts.name === 'string' ? opts.name.slice(0, 80) : undefined,
      url: typeof opts.url === 'string' ? opts.url.slice(0, 2048) : '',
      newTab: !!opts.newTab,
      activate: opts.activate !== false,
      replaceActive: opts.replaceActive === true
    } : {}),
    activateTab: tabId => ipcRenderer.invoke('tsc:browser-activate', typeof tabId === 'string' ? tabId : ''),
    closeTab: tabId => ipcRenderer.invoke('tsc:browser-close', typeof tabId === 'string' ? tabId : ''),
    renameTab: (tabId, name) => ipcRenderer.invoke('tsc:browser-rename', { tabId: typeof tabId === 'string' ? tabId.slice(0, 64) : '', name: typeof name === 'string' ? name.slice(0, 60) : '' }),
    hideTabs: () => ipcRenderer.invoke('tsc:browser-hide'),
    goBack: tabId => ipcRenderer.invoke('tsc:browser-back', typeof tabId === 'string' ? tabId : undefined),
    goForward: tabId => ipcRenderer.invoke('tsc:browser-forward', typeof tabId === 'string' ? tabId : undefined),
    reload: tabId => ipcRenderer.invoke('tsc:browser-reload', typeof tabId === 'string' ? tabId : undefined),
    setBounds: rect => ipcRenderer.invoke('tsc:browser-bounds', rect && typeof rect === 'object' ? {
      x: Number(rect.x) || 0, y: Number(rect.y) || 0,
      width: Number(rect.width) || 0, height: Number(rect.height) || 0
    } : null),
    toggleMaximize: tabId => ipcRenderer.invoke('tsc:browser-maximize', typeof tabId === 'string' ? tabId : undefined),
    detachTab: tabId => ipcRenderer.invoke('tsc:browser-detach', typeof tabId === 'string' ? tabId : undefined),
    reattachTab: tabId => ipcRenderer.invoke('tsc:browser-reattach', typeof tabId === 'string' ? tabId : undefined),
    openExternal: tabId => ipcRenderer.invoke('tsc:browser-external', typeof tabId === 'string' ? tabId : undefined),
    showWorkspace: () => ipcRenderer.invoke('tsc:browser-show'),
    setLayout: mode => ipcRenderer.invoke('tsc:browser-layout', typeof mode === 'string' ? mode : ''),
    setRatios: ratios => ipcRenderer.invoke('tsc:browser-ratios', ratios && typeof ratios === 'object' ? {
      col: Number(ratios.col), leftRow: Number(ratios.leftRow), rightRow: Number(ratios.rightRow)
    } : {}),
    setPanelBounds: map => {
      const clean = {};
      if (map && typeof map === 'object') {
        for (const [k, r] of Object.entries(map)) {
          if (typeof k === 'string' && r && typeof r === 'object') {
            clean[k.slice(0, 64)] = { x: Number(r.x) || 0, y: Number(r.y) || 0, width: Number(r.width) || 0, height: Number(r.height) || 0 };
          }
        }
      }
      return ipcRenderer.invoke('tsc:browser-panel-bounds', clean);
    },
    setZoom: (tabId, zoom) => ipcRenderer.invoke('tsc:browser-zoom', { tabId: typeof tabId === 'string' ? tabId : undefined, zoom: Number(zoom) }),
    toggleMinimize: tabId => ipcRenderer.invoke('tsc:browser-minimize', typeof tabId === 'string' ? tabId : undefined),
    saveNamedLayout: name => ipcRenderer.invoke('tsc:browser-save-layout', typeof name === 'string' ? name.slice(0, 48) : ''),
    applySavedLayout: id => ipcRenderer.invoke('tsc:browser-apply-layout', typeof id === 'string' ? id.slice(0, 64) : ''),
    deleteSavedLayout: id => ipcRenderer.invoke('tsc:browser-delete-layout', typeof id === 'string' ? id.slice(0, 64) : ''),
    swapTabs: (tabIdA, tabIdB) => ipcRenderer.invoke('tsc:browser-swap-tabs', { tabIdA: typeof tabIdA === 'string' ? tabIdA.slice(0, 64) : '', tabIdB: typeof tabIdB === 'string' ? tabIdB.slice(0, 64) : '' }),
    reorderTabs: ids => ipcRenderer.invoke('tsc:browser-reorder-tabs', Array.isArray(ids) ? ids.filter(id => typeof id === 'string').slice(0, 64).map(id => id.slice(0, 64)) : []),
    sendHotkey: (tabId, accelerator) => ipcRenderer.invoke('tsc:browser-send-hotkey', { tabId: typeof tabId === 'string' ? tabId.slice(0, 64) : '', accelerator: typeof accelerator === 'string' ? accelerator.slice(0, 48) : '' }),
    onState: callback => {
      if (typeof callback !== 'function') return () => {};
      const handler = (_event, state) => { try { callback(state); } catch {} };
      ipcRenderer.on('tsc:browser-state', handler);
      return () => ipcRenderer.removeListener('tsc:browser-state', handler);
    }
  }),
}));
const updaterBridge = Object.freeze({
  getState: () => ipcRenderer.invoke('tsc:updater-state'),
  check: options => ipcRenderer.invoke('tsc:updater-check', { force: !options || options.force !== false }),
  install: () => ipcRenderer.invoke('tsc:updater-install'),
  onStatus: callback => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, state) => { try { callback(state); } catch {} };
    ipcRenderer.on('tsc:updater-status', handler);
    return () => ipcRenderer.removeListener('tsc:updater-status', handler);
  }
});
contextBridge.exposeInMainWorld('tscDesktop', Object.freeze({ updater: updaterBridge }));
function loadTradePortal() {
  if (window.top !== window || document.getElementById('tp-desktop-script')) return;
  const brand = document.querySelector('a.brand');
  let base;
  try { base = new URL((brand && brand.getAttribute('href')) || './', location.href); } catch { return; }
  if (base.pathname.endsWith('index.html')) base.pathname = base.pathname.slice(0, -'index.html'.length);
  const s = document.createElement('script');
  s.id = 'tp-desktop-script';
  s.src = new URL('assets/tradeportal-desktop.js?v=3', base).href;
  (document.head || document.documentElement).appendChild(s);
}

function installDesktopChrome() {
  const root=document.documentElement;
  root.classList.add('tsc-desktop');
  if(process.platform==='win32') root.classList.add('tsc-win');
  else if(process.platform==='darwin') root.classList.add('tsc-mac');
  const brand=document.querySelector('.brand');
  const menu=document.getElementById('site-menu');
  if(brand && menu && !menu.querySelector('.tsc-workstation-brand')) {
    const mark=document.createElement('div');mark.className='tsc-workstation-brand';
    const logo=brand.querySelector('svg, img'); if(logo) mark.append(logo.cloneNode(true));
    const label=document.createElement('span');label.textContent='TradePortal';mark.append(label);
    menu.prepend(mark);
  }
  const bar=document.querySelector('.topbar-inner');
  if(bar && !bar.querySelector('.tsc-desktop-context')) {
    const context=document.createElement('span');context.className='tsc-desktop-context';
    context.textContent=location.protocol==='tsc-site:'?'Local workstation':'Desktop workspace';
    bar.append(context);
  }
}

function mount() {
  if (window.top === window && location.origin === 'https://winningedge24.github.io' && location.pathname.startsWith('/tsc-tools/')) {
    installDesktopChrome();
    const hero=document.querySelector('#landing .landing-hero');
    if(hero && !hero.querySelector('.tsc-desktop-offline')){
      const title=hero.querySelector('h1');if(title)title.textContent='Welcome to TSC Tools';
      const lede=hero.querySelector('.lede');if(lede)lede.textContent='Sign in to your trading workspace, or open local backtesting to work offline.';
      const offline=document.createElement('button');offline.className='tsc-desktop-offline';offline.type='button';offline.textContent='Open local backtesting';
      offline.addEventListener('click',e=>{if(e.isTrusted)ipcRenderer.invoke('tsc:platform-open-replay').catch(()=>{});});
      hero.append(offline);
    }
    const nav = document.querySelector('.topbar-inner');
    if (nav && !document.getElementById('tsc-desktop-edition')) {
      const badge = document.createElement('span'); badge.id = 'tsc-desktop-edition'; badge.textContent = 'DESKTOP'; nav.append(badge);
    }
  }
}

if (window.top === window && location.origin === 'https://winningedge24.github.io' && location.pathname.startsWith('/tsc-tools/')) {
  try {
  if (localStorage.getItem('tsc-bt-theme') === null) localStorage.setItem('tsc-bt-theme','dark');
  if (localStorage.getItem('tsc-sidebar') === null) localStorage.setItem('tsc-sidebar','open');
} catch {}

}
window.addEventListener('DOMContentLoaded', () => { mount(); if (location.origin === 'https://winningedge24.github.io' && location.pathname.startsWith('/tsc-tools/')) loadTradePortal(); }, { once: true });

