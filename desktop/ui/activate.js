'use strict';
const api = window.tscDesktop;
const $ = id => document.getElementById(id);
let busy = false;
function notice(text, error = false) {
  $('notice').textContent = text;
  $('notice').classList.toggle('error', error);
}
function phase(value) {
  const order = ['signup', 'portal', 'connect'];
  const position = order.indexOf(value);
  order.forEach((step, i) => {
    $('step-' + step).classList.toggle('current', i === position);
    $('step-' + step).classList.toggle('complete', i < position);
  });
}
api.onPortalLocation(value => {
  $('host').textContent = value.host;
  phase(value.phase);
  if (!busy && value.message) notice(value.message);
});
$('keys').addEventListener('click', async () => { try { await api.portalKeys(); } catch (e) { notice(e.message, true); } });
$('browser').addEventListener('click', async () => { try { await api.portalBrowser(); notice('Complete setup in your browser, copy the key, and return to this window.'); } catch (e) { notice(e.message, true); } });
$('key').addEventListener('input', () => { $('connect').textContent = $('key').value.trim() ? 'Connect key' : 'Paste & Connect'; });
async function connect() {
  if (busy) return;
  busy = true; $('connect').disabled = true; $('key').disabled = true; $('connect').textContent = 'Connecting…';
  notice('Validating the key with Databento…');
  try {
    const typed = $('key').value.trim();
    $('key').value = ''; // Don't retain the secret in the local renderer.
    if (typed) await api.manualConnect(typed);
    else await api.pasteConnect();
  } catch (e) { notice(e.message, true); }
  finally { busy = false; $('connect').disabled = false; $('key').disabled = false; $('connect').textContent = 'Paste & Connect'; }
}
$('connect').addEventListener('click', connect);
$('key').addEventListener('keydown', e => { if (e.key === 'Enter') connect(); });
