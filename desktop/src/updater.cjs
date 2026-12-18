'use strict';
// In-app updater for the TradePortal Windows desktop app.
// Primary discovery reads the tiny latest.json manifest attached to the newest desktop
// GitHub Release (served by GitHub's release-download CDN, which has no API rate limit).
// Releases published before latest.json existed fall back to the GitHub Releases API,
// always with an If-None-Match ETag (304 responses do not count against the rate limit).
// Downloads stream with live progress, integrity checks and a silent one-click install.
// No OS dialogs: every state is reported to the renderer.

const REPO = 'Winningedge24/tsc-tools';
const CACHE_MS = 120000;
const BUSY = new Set(['downloading', 'verifying', 'installing']);
const MANIFEST_URL = 'https://github.com/' + REPO + '/releases/latest/download/latest.json';
const API_URL = 'https://api.github.com/repos/' + REPO + '/releases?per_page=10';
const TEMP_PREFIX = 'tsc-update-';
const SHA256_HEX = /^[a-f0-9]{64}$/;

function buildOf(version) {
  const m = /^0\.1\.(\d+)$/.exec(String(version || ''));
  return m ? Number(m[1]) : null;
}

// Returns the newest installable release newer than `installed`, or null.
function pickNewest(releases, installed) {
  const current = buildOf(installed);
  if (current == null || !Array.isArray(releases)) return null;
  let newest = current;
  let installer = null;
  for (const release of releases) {
    const match = /^desktop-v0\.1\.(\d+)$/.exec(release && release.tag_name);
    if (!match || release.draft || release.prerelease || Number(match[1]) <= newest) continue;
    const prefix = 'https://github.com/' + REPO + '/releases/download/' + release.tag_name + '/';
    const asset = Array.isArray(release.assets) && release.assets.find(item => item && item.state === 'uploaded' &&
      typeof item.browser_download_url === 'string' && item.browser_download_url.startsWith(prefix) &&
      /\.exe$/i.test(item.name) && /^sha256:[a-f0-9]{64}$/.test(item.digest) && Number(item.size) > 0);
    if (!asset) continue;
    newest = Number(match[1]);
    installer = asset;
  }
  return installer ? { build: newest, version: '0.1.' + newest, installer } : null;
}

// Validates a latest.json manifest and returns it as a one-release list in the same shape
// pickNewest() already checks (desktop-v0.1.X tag, release-download URL, .exe, sha256, size).
function manifestToReleases(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return null;
  const match = /^desktop-v0\.1\.(\d+)$/.exec(String(manifest.tag_name || ''));
  if (!match) return null;
  const prefix = 'https://github.com/' + REPO + '/releases/download/' + manifest.tag_name + '/';
  const url = manifest.url, name = manifest.name;
  if (typeof url !== 'string' || !url.startsWith(prefix)) return null;
  if (typeof name !== 'string' || !/\.exe$/i.test(name) || /[\\/]/.test(name)) return null;
  const file = url.slice(prefix.length);
  let decoded = file;
  try { decoded = decodeURIComponent(file); } catch {}
  if (!file || file.includes('/') || (file !== name && decoded !== name)) return null;
  const sha256 = typeof manifest.sha256 === 'string' ? manifest.sha256.toLowerCase() : '';
  if (!SHA256_HEX.test(sha256)) return null;
  const size = Number(manifest.size);
  if (!Number.isFinite(size) || size <= 0) return null;
  if (manifest.version != null && String(manifest.version) !== '0.1.' + match[1]) return null;
  return [{ tag_name: manifest.tag_name, draft: false, prerelease: false, assets: [{
    state: 'uploaded', name, browser_download_url: url, digest: 'sha256:' + sha256, size
  }] }];
}

function createUpdater(deps) {
  const {
    currentVersion, enabled = true, cacheFile, fetchImpl = fetch, fsPromises, pathModule, cryptoModule,
    tempDir, launchInstaller, quitApp, broadcast = () => {}, now = Date.now,
    downloadTimeoutMs = 15 * 60 * 1000, stallTimeoutMs = 60000
  } = deps;

  const state = {
    currentVersion, status: 'idle', latestVersion: null, percent: 0,
    downloadedBytes: 0, totalBytes: 0, bytesPerSecond: 0, error: null, supported: !!enabled
  };
  let target = null;          // { build, version, installer }
  let releaseCache = null;    // { source, releases, manifestReleases, manifestEtag, apiReleases, etag, checkedAt }
  let lastCheck = 0;
  let checking = null;
  let installing = null;
  let lastEmit = 0;

  const snapshot = () => ({ ...state });
  function emit(force) {
    const t = now();
    if (!force && t - lastEmit < 100) return;
    lastEmit = t;
    try { broadcast(snapshot()); } catch {}
  }
  function set(patch, force = true) {
    Object.assign(state, patch);
    emit(force);
  }

  function applyReleases(releases) {
    if (BUSY.has(state.status)) return;
    const found = pickNewest(releases, currentVersion);
    target = found;
    if (found) set({ status: 'available', latestVersion: found.version, error: null });
    else set({ status: 'up-to-date', latestVersion: null, error: null, percent: 0, downloadedBytes: 0, totalBytes: 0, bytesPerSecond: 0 });
  }

  async function loadDiskCache() {
    if (releaseCache) return;
    if (!cacheFile) { releaseCache = { releases: [] }; return; }
    const raw = await fsPromises.readFile(cacheFile, 'utf8').catch(() => '');
    let cached = null;
    try { cached = JSON.parse(raw); } catch { cached = null; }
    if (!cached || typeof cached !== 'object' || Array.isArray(cached)) cached = {};
    if (!Array.isArray(cached.releases)) cached.releases = [];
    // Caches written by older app versions only hold the API release list.
    if (!cached.apiReleases && !cached.manifestReleases && cached.releases.length) {
      cached.apiReleases = cached.releases;
    }
    releaseCache = cached;
  }

  const saveCache = () => { if (cacheFile && releaseCache) fsPromises.writeFile(cacheFile, JSON.stringify(releaseCache)).catch(() => {}); };

  // Removes leftover updater download folders (tsc-update-*/TSC-Setup-*.exe, *.part) so old
  // installers never accumulate in the user's temp folder. Locked files are skipped quietly.
  async function cleanupTempInstallers() {
    const root = tempDir();
    const entries = await fsPromises.readdir(root, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (!entry.name.startsWith(TEMP_PREFIX)) continue;
      await fsPromises.rm(pathModule.join(root, entry.name), { recursive: true, force: true }).catch(() => {});
    }
  }

  // Returns 'ok' (releases applied), 'missing' (latest.json 404 -> fall back to the API) or throws.
  async function checkManifest() {
    const headers = {};
    if (releaseCache.manifestEtag && releaseCache.manifestReleases) headers['If-None-Match'] = releaseCache.manifestEtag;
    const response = await fetchImpl(MANIFEST_URL, { headers, cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(10000) });
    if (response.status === 304 && releaseCache.manifestReleases) {
      releaseCache = { ...releaseCache, source: 'manifest', releases: releaseCache.manifestReleases, checkedAt: now() };
      applyReleases(releaseCache.releases);
      return 'ok';
    }
    if (response.status === 404) return 'missing';
    if (!response.ok) throw new Error('Could not check for updates (HTTP ' + response.status + ').');
    let manifest;
    try { manifest = await response.json(); } catch { manifest = null; }
    const releases = manifestToReleases(manifest);
    if (!releases) throw new Error('Could not read the update information from GitHub.');
    releaseCache = { ...releaseCache, source: 'manifest', releases, manifestReleases: releases,
      manifestEtag: response.headers.get('etag') || null, checkedAt: now() };
    saveCache();
    applyReleases(releases);
    return 'ok';
  }

  async function checkApi() {
    const headers = { Accept: 'application/vnd.github+json' };
    // Always conditional when we have an ETag, even for manual checks: GitHub answers 304 when
    // nothing changed, and 304 responses do not count against the 60/hour unauthenticated limit.
    if (releaseCache.etag && releaseCache.apiReleases) headers['If-None-Match'] = releaseCache.etag;
    const response = await fetchImpl(API_URL, { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (response.status === 304 && releaseCache.apiReleases) {
      releaseCache = { ...releaseCache, source: 'api', releases: releaseCache.apiReleases, checkedAt: now() };
      applyReleases(releaseCache.releases);
      return;
    }
    if (!response.ok) throw new Error(response.status === 403 || response.status === 429
      ? 'GitHub is limiting update checks right now. Try again in a few minutes.'
      : 'Could not check for updates (HTTP ' + response.status + ').');
    const releases = await response.json();
    if (!Array.isArray(releases)) throw new Error('Could not read the update list from GitHub.');
    releaseCache = { ...releaseCache, source: 'api', releases, apiReleases: releases,
      etag: response.headers.get('etag') || null, checkedAt: now() };
    saveCache();
    applyReleases(releases);
  }

  async function runCheck(force) {
    const before = state.status;
    set({ status: 'checking', error: null });
    try {
      await cleanupTempInstallers();
      await loadDiskCache();
      if (!force && releaseCache) {
        const age = now() - releaseCache.checkedAt;
        if (age >= 0 && age < CACHE_MS) { lastCheck = releaseCache.checkedAt; applyReleases(releaseCache.releases); return snapshot(); }
      }
      if (await checkManifest() === 'missing') await checkApi();
    } catch (error) {
      const message = error && error.name === 'TimeoutError' ? 'The update check timed out. Check your internet connection.'
        : (error && error.message && /^(GitHub|Could not)/.test(error.message) ? error.message : 'Could not check for updates. Check your internet connection.');
      // Background failures keep the previous state quietly; manual checks surface the error in the app.
      if (force) set({ status: 'error', error: message });
      else set({ status: before === 'checking' ? 'idle' : before });
    }
    return snapshot();
  }

  function check(options) {
    const force = !!(options && options.force);
    if (!enabled) return Promise.resolve(snapshot());
    if (BUSY.has(state.status)) return Promise.resolve(snapshot());
    if (checking) return checking;
    if (!force && now() - lastCheck < CACHE_MS) return Promise.resolve(snapshot());
    lastCheck = now();
    checking = runCheck(force).finally(() => { checking = null; });
    return checking;
  }

  async function streamToFile(response, file, total) {
    const hash = cryptoModule.createHash('sha256');
    const handle = await fsPromises.open(file, 'wx');
    let received = 0;
    const started = now();
    let windowStart = started, windowBytes = 0, speed = 0;
    try {
      const write = async chunk => {
        hash.update(chunk);
        let offset = 0;
        while (offset < chunk.length) {
          const { bytesWritten } = await handle.write(chunk, offset, chunk.length - offset);
          offset += bytesWritten;
        }
        received += chunk.length;
        windowBytes += chunk.length;
        const t = now();
        if (t - windowStart >= 500) { speed = windowBytes * 1000 / (t - windowStart); windowStart = t; windowBytes = 0; }
        else if (!speed && t > started) speed = received * 1000 / (t - started);
        const percent = total > 0 ? Math.min(100, Math.floor(received / total * 1000) / 10) : 0;
        set({ downloadedBytes: received, percent, bytesPerSecond: Math.round(speed) }, received >= total && total > 0);
      };
      if (response.body && typeof response.body.getReader === 'function') {
        const reader = response.body.getReader();
        for (;;) {
          let stall;
          const chunk = await Promise.race([
            reader.read(),
            new Promise((_, reject) => { stall = setTimeout(() => reject(new Error('The download stalled. Check your internet connection and retry.')), stallTimeoutMs); })
          ]).finally(() => clearTimeout(stall));
          if (chunk.done) break;
          if (chunk.value && chunk.value.length) await write(Buffer.from(chunk.value.buffer, chunk.value.byteOffset, chunk.value.byteLength));
        }
      } else {
        await write(Buffer.from(await response.arrayBuffer()));
      }
    } finally {
      await handle.close().catch(() => {});
    }
    return { received, digest: 'sha256:' + hash.digest('hex') };
  }

  async function runInstall() {
    const installer = target.installer;
    const version = target.version;
    let folder = null;
    try {
      set({ status: 'downloading', latestVersion: version, percent: 0, downloadedBytes: 0,
        totalBytes: Number(installer.size) || 0, bytesPerSecond: 0, error: null });
      const response = await fetchImpl(installer.browser_download_url, { signal: AbortSignal.timeout(downloadTimeoutMs) });
      if (!response.ok) throw new Error('The download failed (HTTP ' + response.status + '). Please retry.');
      const headerSize = Number(response.headers.get('content-length')) || 0;
      const total = Number(installer.size) || headerSize;
      if (total !== state.totalBytes) set({ totalBytes: total });
      await cleanupTempInstallers();
      folder = await fsPromises.mkdtemp(pathModule.join(tempDir(), TEMP_PREFIX));
      const file = pathModule.join(folder, 'TSC-Setup-' + version + '.exe');
      const { received, digest } = await streamToFile(response, file, total);
      set({ status: 'verifying', downloadedBytes: received, percent: 100, bytesPerSecond: 0 });
      if (received !== Number(installer.size) || digest !== installer.digest) {
        throw new Error('The downloaded update failed its integrity check. Please retry.');
      }
      set({ status: 'installing' });
      await launchInstaller(file);
      quitApp();
    } catch (error) {
      if (folder) fsPromises.rm(folder, { recursive: true, force: true }).catch(() => {});
      const message = error && (error.name === 'TimeoutError' || error.name === 'AbortError')
        ? 'The download timed out. Check your internet connection and retry.'
        : (error && error.message && /^(The |Could )/.test(error.message) ? error.message : 'Could not download the update. Check your internet connection and retry.');
      set({ status: 'error', error: message, bytesPerSecond: 0 });
    }
    return snapshot();
  }

  function install() {
    if (!enabled) return Promise.resolve(snapshot());
    if (installing) return installing;
    if (!target || !['available', 'error'].includes(state.status)) return Promise.resolve(snapshot());
    installing = runInstall().finally(() => { installing = null; });
    return installing;
  }

  return { getState: snapshot, check, install, pickNewest, cleanupTempInstallers };
}

module.exports = { createUpdater, pickNewest, buildOf, manifestToReleases, REPO, MANIFEST_URL };
