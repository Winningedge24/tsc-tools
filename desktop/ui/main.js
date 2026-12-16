'use strict';
const api = window.tscDesktop;
const $ = id => document.getElementById(id);
let connected = false, busy = false, quote = null, revision = 0;
let currentState = 'checking';
const controls = ['symbol', 'start', 'end'];
const date = ms => new Date(ms).toISOString().slice(0, 10);
const day = 86400000;
const today = new Date(); today.setUTCHours(0, 0, 0, 0);
$('end').value = date(+today - day * 2);
$('start').value = date(+today - day * 31);
$('start').max = $('end').max = date(+today - day * 2);

function renderControls() {
  $('activate').hidden = connected;
  $('activate').disabled = busy || currentState === 'checking';
  $('disconnect').hidden = currentState === 'disconnected' || currentState === 'checking';
  $('disconnect').disabled = busy;
  $('estimate').disabled = busy || !connected;
  $('download').disabled = busy || !connected || !quote;
  controls.forEach(id => $(id).disabled = busy);
}
function statusMessage(message, good = false) {
  $('message').textContent = message || '';
  $('message').classList.toggle('good', good);
}
function resetQuote() {
  revision++;
  quote = null;
  $('cost').textContent = '—';
  $('estimate-label').textContent = 'Estimated cost';
  $('estimate-detail').textContent = connected ? 'Get an estimate to continue.' : 'Activate futures data to check the cost.';
  renderControls();
}
function setState(state) {
  const was = connected;
  currentState = state.state;
  connected = currentState === 'connected';
  $('status-dot').className = 'dot ' + (connected ? 'green' : currentState === 'disconnected' ? 'off' : '');
  $('status').textContent = connected ? 'Futures Data Connected ✓' : currentState === 'checking' ? 'Checking connection…' : currentState === 'unverified' ? 'Connection needs attention' : 'Not connected';
  $('connection-detail').textContent = connected ? 'Your personal key is verified and saved on this computer.' : state.message || 'Connect your own Databento account to get historical CME data.';
  $('activate').textContent = currentState === 'unverified' ? 'Reconnect Futures Data' : 'Activate Futures Data';
  if (!connected || !was) resetQuote();
  else renderControls();
  if (connected && !was) getEstimate(); // Free metadata quote, not a billable data download.
}
async function getEstimate() {
  if (busy || !connected || !$('range').reportValidity()) return;
  resetQuote();
  const generation = revision;
  busy = true; renderControls(); statusMessage('');
  $('estimate-detail').textContent = 'Checking availability and cost with Databento…';
  try {
    const q = await api.estimate({ root: $('symbol').value, start: $('start').value, end: $('end').value });
    if (revision !== generation) return;
    quote = q;
    $('cost').textContent = q.usd === 0 ? '$0.00' : q.usd < 0.01 ? '< $0.01' : '$' + q.usd.toFixed(2);
    $('estimate-label').textContent = q.cached ? 'Saved on this device' : 'Estimated cost (USD)';
    $('estimate-detail').textContent = q.cached ? 'Already downloaded — no new data charge.' : 'Estimate from Databento. Your actual usage may differ; eligible credits may apply.';
  } catch (error) {
    $('estimate-detail').textContent = 'Estimate unavailable.';
    statusMessage(error.message);
  } finally { busy = false; renderControls(); }
}
$('range').addEventListener('submit', event => { event.preventDefault(); getEstimate(); });
controls.forEach(id => $(id).addEventListener('change', resetQuote));
$('activate').addEventListener('click', async () => { try { await api.activate(); } catch (e) { statusMessage(e.message); } });
$('disconnect').addEventListener('click', async () => {
  if (busy) return;
  busy = true; renderControls();
  try { setState(await api.disconnect()); statusMessage('Disconnected. Existing local replays were kept.', true); }
  catch (e) { statusMessage(e.message); }
  finally { busy = false; renderControls(); }
});
$('download').addEventListener('click', async () => {
  if (!quote || busy) return;
  const id = quote.id;
  if (Date.now() > quote.expires) { resetQuote(); statusMessage('The estimate expired. Get a new estimate.'); return; }
  busy = true; renderControls();
  $('estimate-detail').textContent = 'Waiting for confirmation or downloading…';
  try {
    const result = await api.download(id);
    resetQuote();
    if (result.cancelled) statusMessage('Download cancelled.');
    else statusMessage(result.cacheSaved === false ? 'Data opened, but could not be cached. Check disk space before requesting it again.' : 'Downloaded and opened in the local backtester.', result.cacheSaved !== false);
  } catch (e) { resetQuote(); statusMessage(e.message); }
  finally { busy = false; renderControls(); }
});
$('replay').addEventListener('click', async () => { try { await api.openReplay(); } catch (e) { statusMessage(e.message); } });
api.onConnection(setState);
api.status().then(setState).catch(e => setState({ state: 'unverified', message: e.message }));
