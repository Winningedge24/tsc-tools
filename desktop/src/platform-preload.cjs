'use strict';

const { ipcRenderer } = require('electron');
// No API bridge is exposed to the hosted website. Only this user-clicked
// desktop control can request the isolated native data manager.
function isBacktest() {
  return window.top === window && location.origin === 'https://winningedge24.github.io' &&
    ['/tsc-tools/backtest/', '/tsc-tools/backtest/index.html'].includes(location.pathname);
}
function mount() {
  if (window.top === window && location.origin === 'https://winningedge24.github.io' && location.pathname.startsWith('/tsc-tools/')) {
    document.documentElement.classList.add('tsc-desktop');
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
  button.textContent = 'Open desktop futures data';
  button.addEventListener('click', async (event) => {
    if (!event.isTrusted || !isBacktest()) return;
    button.disabled = true;
    try {
      const result = await ipcRenderer.invoke('tsc:platform-open-data');
      if (!result?.ok) throw new Error('Could not open data manager.');
    } catch {
      button.textContent = 'Try opening Futures data manager from Workspace';
    } finally { button.disabled = false; }
  });
  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'Desktop data manager: store your key in the OS credential store, estimate costs, download locally and open an offline replay.';
  wrapper.append(button, note);
  pane.prepend(wrapper);
}
if (window.top === window && location.origin === 'https://winningedge24.github.io' && location.pathname.startsWith('/tsc-tools/')) {
  try { if (localStorage.getItem('tsc-sidebar') === null) localStorage.setItem('tsc-sidebar','open'); } catch {}
}
window.addEventListener('DOMContentLoaded', mount, { once: true });
