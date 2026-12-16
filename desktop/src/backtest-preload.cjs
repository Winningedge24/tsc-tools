'use strict';
const { ipcRenderer } = require('electron');

// This preload is installed only on the bundled offline replay window.
// It never receives the API key and exposes no IPC bridge to the web page.
window.addEventListener('load', async () => {
  if (location.protocol !== 'tsc-site:' || location.hostname !== 'local' ||
      !['/backtest/', '/backtest/index.html'].includes(location.pathname)) return;
  const get = id => document.getElementById(id);
  function hide(id) { const el = get(id); if (el) el.style.setProperty('display', 'none', 'important'); }
  ['src-tab-databento', 'src-pane-databento', 'switch-key', 'db-help', 'db-keys-link'].forEach(hide);
  const sync = get('home-sync');
  if (sync) sync.textContent = 'Desktop replay • saved locally on this computer';
  const createNote = document.querySelector('#create-data > p.note:last-child');
  if (createNote) createNote.textContent = 'Desktop mode: datasets and sessions stay on this computer. Use the desktop launcher to connect and download futures history.';
  const home = get('sessions-home');
  if (home) {
    const note = document.createElement('p');
    note.className = 'note';
    note.textContent = 'Local replay • Download futures data in the TSC Tools Desktop launcher. Cloud sync and the web Databento proxy are disabled.';
    home.prepend(note);
  }
  // The existing create action resets its tab to Databento. Select CSV
  // after that action has run, without changing the browser version.
  get('create-open')?.addEventListener('click', () => setTimeout(() => get('src-tab-csv')?.click(), 0));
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
