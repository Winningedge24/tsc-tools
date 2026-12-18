'use strict';

// Castlabs Electron for Content Security (ECS) installs/updates Google's Widevine CDM
// through its components API. Netflix, Hulu, Disney+, Prime Video and Spotify Web need
// that CDM for DRM playback. Startup must never hang or crash because of it: an offline
// or slow first launch just continues without DRM until the CDM is available.
const WIDEVINE_TIMEOUT_MS = 15000;
const TIMED_OUT = Object.freeze({ timedOut: true });

/**
 * Waits (bounded) for the Widevine CDM to be installed and ready.
 * Always resolves with a short status object; never rejects.
 * @returns {Promise<{status: 'ready'|'skipped'|'unavailable'|'timeout'|'failed', detail?: string}>}
 */
async function ensureWidevineReady(components, options = {}) {
  const log = options.log || console.log;
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : WIDEVINE_TIMEOUT_MS;
  const done = (status, detail, message) => {
    try { log('[widevine] ' + message); } catch {}
    return detail === undefined ? { status } : { status, detail };
  };
  if (options.smoke) return done('skipped', undefined, 'skipped Widevine CDM check during --desktop-smoke');
  if (!components || typeof components.whenReady !== 'function') {
    return done('unavailable', undefined, 'components API unavailable (stock Electron?); DRM playback disabled');
  }
  let timer;
  try {
    // Attach a rejection handler so a late failure after the timeout can't become an unhandled rejection.
    const ready = Promise.resolve().then(() => components.whenReady());
    ready.catch(() => {});
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs); });
    const result = await Promise.race([ready, timeout]);
    if (result === TIMED_OUT) {
      return done('timeout', undefined, 'Widevine CDM not ready after ' + timeoutMs + 'ms (offline or slow download?); continuing startup');
    }
    let detail = '';
    try {
      if (Array.isArray(result)) detail = result.map(r => r && [r.id, r.version].filter(Boolean).join('@')).filter(Boolean).join(', ');
      if (!detail && typeof components.status === 'function') detail = JSON.stringify(components.status());
    } catch {}
    return done('ready', detail || undefined, 'Widevine CDM ready' + (detail ? ' (' + detail + ')' : ''));
  } catch (error) {
    const detail = String((error && error.message) || error);
    return done('failed', detail, 'Widevine CDM setup failed: ' + detail + '; continuing startup');
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { ensureWidevineReady, WIDEVINE_TIMEOUT_MS };
