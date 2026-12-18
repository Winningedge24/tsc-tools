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

function loadTradePortal() {
  if (window.top !== window || document.getElementById('tp-desktop-script')) return;
  const brand = document.querySelector('a.brand');
  let base;
  try { base = new URL((brand && brand.getAttribute('href')) || './', location.href); } catch { return; }
  if (base.pathname.endsWith('index.html')) base.pathname = base.pathname.slice(0, -'index.html'.length);
  const s = document.createElement('script');
  s.id = 'tp-desktop-script';
  s.src = new URL('assets/tradeportal-desktop.js?v=2', base).href;
  (document.head || document.documentElement).appendChild(s);
}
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
if (window.top === window) contextBridge.exposeInMainWorld('tscDesktop', Object.freeze({ updater: updaterBridge }));
const local = window.top === window && location.protocol === 'tsc-site:' && location.hostname === 'local' && ['/backtest/', '/backtest/index.html'].includes(location.pathname);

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

if(local) { try {
  if (localStorage.getItem('tsc-bt-theme') === null) localStorage.setItem('tsc-bt-theme','dark');
  if (localStorage.getItem('tsc-sidebar') === null) localStorage.setItem('tsc-sidebar','open');
} catch {}
 }
async function invoke(channel, ...args) { const r = await ipcRenderer.invoke(channel, ...args); if (!r?.ok) throw new Error(r?.error || 'Desktop operation failed.'); return r.value; }
if (local) contextBridge.exposeInMainWorld('tscNativeReplay', Object.freeze({
  status: () => invoke('tsc:replay-status'),
  activate: () => invoke('tsc:replay-activate'),
  disconnect: () => invoke('tsc:replay-disconnect'),
  request: range => invoke('tsc:replay-request', range)
}));

// This preload is installed only on the bundled offline replay window.
// The bundled local page receives status and its requested CSV, never the API key.
window.addEventListener('DOMContentLoaded', () => { if (document.documentElement.classList.contains('tsc-desktop') || local) loadTradePortal(); }, { once: true });
window.addEventListener('load', async () => {
  if (location.protocol !== 'tsc-site:' || location.hostname !== 'local' ||
      !['/backtest/', '/backtest/index.html'].includes(location.pathname)) return;
  const get = id => document.getElementById(id);
  function hide(id) { const el = get(id); if (el) el.style.setProperty('display', 'none', 'important'); }
  ['switch-key', 'db-help', 'db-keys-link', 'db-credit-note'].forEach(hide);
  document.documentElement.classList.add('tsc-desktop','tsc-local-replay');
  installDesktopChrome();
  if (!get('tsc-local-profile')) {
    const profile = document.createElement('a');
    profile.id = 'tsc-local-profile';
    profile.className = 'tsc-local-profile';
    profile.href = new URL('/#dashboard', location.href).href;
    profile.title = 'Open profile in the desktop workspace';
    profile.setAttribute('aria-label', profile.title);
    profile.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></svg>';
    document.body.append(profile);
  }
  document.addEventListener('click', e => {
    const a = e.target?.closest?.('a[href]');
    if (!e.isTrusted || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || !a) return;
    try { const u = new URL(a.href); if (u.protocol !== 'tsc-site:' || u.hostname !== 'local' || u.pathname.startsWith('/backtest/')) return;
      e.preventDefault(); e.stopImmediatePropagation(); invoke('tsc:replay-navigate', u.pathname + u.search + u.hash).catch(() => {});
    } catch {}
  }, true);
  const sync = get('home-sync');
  if (sync) sync.textContent = 'Desktop replay • saved locally on this computer';
  const createNote = document.querySelector('#create-data > p.note:last-child');
  if (createNote) createNote.textContent = 'Desktop mode: create sessions from native Databento, CSV or saved data. Datasets and sessions stay on this computer.';
  const home = get('sessions-home');
  if (home) {
    const note = document.createElement('p');
    note.className = 'note';
    note.textContent = 'Local replay • Native data downloads and sessions stay on this device. Cloud backtesting is available separately from the File menu.';
    home.prepend(note);
  }
  try {
    const result = await ipcRenderer.invoke('tsc:take-import');
    if (!result.ok || !result.value) return;
    const { name, bytes } = result.value;
    const input = get('create-file');
    if (!input || !get('create-open') || !get('src-tab-csv')) throw new Error('Missing import controls');
    get('create-open').click();
    get('src-tab-csv').click();
    const nameInput = get('create-name');
    if (nameInput && !nameInput.value) nameInput.value = name.replace(/\.csv$/, '');
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], name, { type: 'text/csv' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  } catch {
    const notice = get('home-notice');
    if (notice) { notice.hidden = false; notice.textContent = 'Could not open the downloaded data. Return to the desktop launcher and open the same date range again.'; }
  }
}, { once: true });
