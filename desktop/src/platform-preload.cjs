'use strict';

const { ipcRenderer } = require('electron');
// No API bridge is exposed to the hosted website. Only this user-clicked
// desktop control can request the isolated native data manager.
function isBacktest() {
  return window.top === window && location.origin === 'https://winningedge24.github.io' &&
    ['/tsc-tools/backtest/', '/tsc-tools/backtest/index.html'].includes(location.pathname);
}

function installDesktopChrome() {
  const root=document.documentElement;
  root.classList.add('tsc-desktop');
  const brand=document.querySelector('.brand');
  const menu=document.getElementById('site-menu');
  if(brand && menu && !menu.querySelector('.tsc-workstation-brand')) {
    const mark=document.createElement('div');mark.className='tsc-workstation-brand';
    const logo=brand.querySelector('svg, img'); if(logo) mark.append(logo.cloneNode(true));
    const label=document.createElement('span');label.textContent='TSC Tools';mark.append(label);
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
  if (!isBacktest()) return;
  const pane = document.getElementById('src-pane-databento');
  if (!pane || document.getElementById('tsc-native-data')) return;
  const wrapper = document.createElement('div');
  wrapper.id = 'tsc-native-data';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn primary';
  button.textContent = 'Open local backtesting';
  button.addEventListener('click', async (event) => {
    if (!event.isTrusted || !isBacktest()) return;
    button.disabled = true;
    try {
      const result = await ipcRenderer.invoke('tsc:platform-open-replay');
      if (!result?.ok) throw new Error('Could not open data manager.');
    } catch {
      button.textContent = 'Try opening Futures data manager from Workspace';
    } finally { button.disabled = false; }
  });
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'Local workspace: create a replay directly from the native Databento session form. Keys and downloads stay on this device.';
  wrapper.append(button, note);
  pane.prepend(wrapper);
}
if (window.top === window && location.origin === 'https://winningedge24.github.io' && location.pathname.startsWith('/tsc-tools/')) {
  try {
  if (localStorage.getItem('tsc-bt-theme') === null) localStorage.setItem('tsc-bt-theme','dark');
  if (localStorage.getItem('tsc-sidebar') === null) localStorage.setItem('tsc-sidebar','open');
} catch {}

}
if (window.top === window && location.origin === 'https://winningedge24.github.io' && location.pathname.startsWith('/tsc-tools/')) {
  document.addEventListener('click', e => {
    const a = e.target?.closest?.('a[href]');
    if (!e.isTrusted || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || !a) return;
    try {
      const u = new URL(a.href);
      if (u.origin !== location.origin || !['/tsc-tools/backtest/','/tsc-tools/backtest/index.html'].includes(u.pathname)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      ipcRenderer.invoke('tsc:platform-open-replay').catch(() => {});
    } catch {}
  }, true);
}
window.addEventListener('DOMContentLoaded', mount, { once: true });
