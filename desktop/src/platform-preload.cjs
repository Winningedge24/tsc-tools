'use strict';

const { ipcRenderer, contextBridge } = require('electron');
contextBridge.exposeInMainWorld('tscTradePortal', Object.freeze({
  openTopstepX: () => ipcRenderer.invoke('tsc:platform-open-topstepx')
}));
function loadTradePortal() {
  if (window.top !== window || document.getElementById('tp-desktop-script')) return;
  const brand = document.querySelector('a.brand');
  let base;
  try { base = new URL((brand && brand.getAttribute('href')) || './', location.href); } catch { return; }
  if (base.pathname.endsWith('index.html')) base.pathname = base.pathname.slice(0, -'index.html'.length);
  const s = document.createElement('script');
  s.id = 'tp-desktop-script';
  s.src = new URL('assets/tradeportal-desktop.js?v=1', base).href;
  (document.head || document.documentElement).appendChild(s);
}

function installDesktopChrome() {
  const root=document.documentElement;
  root.classList.add('tsc-desktop');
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
