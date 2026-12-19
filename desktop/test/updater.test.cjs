'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createUpdater, pickNewest } = require('../src/updater.cjs');
const root = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const payload = Buffer.alloc(3 * 1024 * 1024 + 123, 7);
const digest = 'sha256:' + crypto.createHash('sha256').update(payload).digest('hex');
function release(n, extra = {}) {
  const tag = 'desktop-v0.1.' + n;
  return { tag_name: tag, draft: false, prerelease: false, assets: [{ state: 'uploaded', name: 'TSC.Tools.Desktop.Setup.0.1.' + n + '.exe',
    browser_download_url: 'https://github.com/Winningedge24/tsc-tools/releases/download/' + tag + '/TSC.Tools.Desktop.Setup.0.1.' + n + '.exe',
    digest, size: payload.length, ...extra }] };
}
function streamResponse(buf, chunk = 256 * 1024) {
  let i = 0;
  return { ok: true, status: 200, headers: new Headers({ 'content-length': String(buf.length) }),
    body: { getReader: () => ({ read: async () => { if (i >= buf.length) return { done: true }; const v = new Uint8Array(buf.subarray(i, i + chunk)); i += chunk; await new Promise(r => setTimeout(r, 15)); return { done: false, value: v }; } }) } };
}
const MANIFEST_URL = 'https://github.com/Winningedge24/tsc-tools/releases/latest/download/latest.json';
function manifest(n, extra = {}) {
  const tag = 'desktop-v0.1.' + n;
  const name = 'TSC.Tools.Desktop.Setup.0.1.' + n + '.exe';
  return { version: '0.1.' + n, tag_name: tag, name, size: payload.length, sha256: digest.slice(7),
    url: 'https://github.com/Winningedge24/tsc-tools/releases/download/' + tag + '/' + name, ...extra };
}
// opts.manifest: object served as latest.json, or a function (headers) => response. Default: 404 (pre-manifest releases).
async function setup(opts = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'tsc-upd-test-'));
  const calls = { api: 0, headers: [], manifest: 0, manifestHeaders: [], downloads: [], launched: [], quit: 0 };
  const events = [];
  let releases = opts.releases || [release(36)];
  let clock = 1_000_000;
  const fetchImpl = async (url, init) => {
    if (url === MANIFEST_URL) {
      calls.manifest++; calls.manifestHeaders.push(init.headers);
      if (typeof opts.manifest === 'function') return opts.manifest(init.headers);
      if (!opts.manifest) return { ok: false, status: 404, headers: new Headers() };
      const etag = opts.manifestEtag || '"m1"';
      if (init.headers['If-None-Match'] === etag) return { ok: false, status: 304, headers: new Headers({ etag }) };
      return { ok: true, status: 200, headers: new Headers({ etag }), json: async () => opts.manifest };
    }
    if (url.startsWith('https://api.github.com/')) {
      calls.api++; calls.headers.push(init.headers);
      if (opts.api304 && init.headers['If-None-Match'] === 'W/"abc"') return { ok: false, status: 304, headers: new Headers({ etag: 'W/"abc"' }) };
      return { ok: true, status: 200, headers: new Headers({ etag: 'W/"abc"' }), json: async () => releases };
    }
    calls.downloads.push(url);
    return (opts.download || streamResponse)(opts.body || payload);
  };
  const u = createUpdater({
    currentVersion: '0.1.35', enabled: true, cacheFile: path.join(dir, 'cache.json'), fetchImpl,
    fsPromises: fsp, pathModule: path, cryptoModule: crypto, tempDir: () => dir,
    launchInstaller: async f => { calls.launched.push(f); },
    quitApp: () => { calls.quit++; }, broadcast: s => events.push(s), stallTimeoutMs: 5000,

  });
  return { u, calls, events, dir, tick: ms => { clock += ms; } };
}

test('pickNewest keeps the desktop-v0.1.X + sha256 .exe rules', () => {
  assert.equal(pickNewest([release(36), release(38), release(37)], '0.1.35').version, '0.1.38');
  assert.equal(pickNewest([release(35)], '0.1.35'), null);
  assert.equal(pickNewest([release(40, { digest: null })], '0.1.35'), null);
  assert.equal(pickNewest([{ ...release(40), prerelease: true }], '0.1.35'), null);
  assert.equal(pickNewest([release(40, { browser_download_url: 'https://evil.example/x.exe' })], '0.1.35'), null);
});

test('background check honours the 2-minute cache; a manual check forces a fresh request', async () => {
  const { u, calls } = await setup();
  await u.check({ force: false });
  assert.equal(calls.api, 1);
  assert.equal(u.getState().status, 'available');
  assert.equal(u.getState().latestVersion, '0.1.36');
  await u.check({ force: false });
  assert.equal(calls.api, 1, 'throttled');
  await u.check({ force: true });
  assert.equal(calls.api, 2, 'manual check bypasses cache');
  assert.equal(calls.manifest, 2, 'every network check tries latest.json first');
});

test('install streams with progress, verifies sha256, launches silently and quits, with no dialogs', async () => {
  const { u, calls, events } = await setup();
  await u.check({ force: true });
  const s = await u.install();
  assert.equal(s.status, 'installing');
  assert.equal(calls.launched.length, 1);
  assert.equal(calls.quit, 1);
  assert.deepEqual(await fsp.readFile(calls.launched[0]), payload);
  const dl = events.filter(e => e.status === 'downloading');
  assert.ok(dl.length >= 3, 'live progress events');
  assert.ok(dl.some(e => e.percent > 0 && e.percent < 100 && e.downloadedBytes < e.totalBytes));
  assert.ok(dl.every(e => e.totalBytes === payload.length));
  const order = [...new Set(events.map(e => e.status))].filter(x => ['downloading', 'verifying', 'installing'].includes(x));
  assert.deepEqual(order, ['downloading', 'verifying', 'installing']);
});

test('tampered download fails verification and reports an in-app error; retry works', async () => {
  let bad = true;
  const { u, calls } = await setup({ download: () => streamResponse(bad ? Buffer.alloc(payload.length, 8) : payload) });
  await u.check({ force: true });
  const s = await u.install();
  assert.equal(s.status, 'error');
  assert.match(s.error, /integrity/);
  assert.equal(calls.launched.length, 0);
  assert.equal(calls.quit, 0);
  bad = false;
  assert.equal((await u.install()).status, 'installing');
  assert.equal(calls.launched.length, 1);
});

test('truncated download is rejected by the size check', async () => {
  const { u, calls } = await setup({ download: () => streamResponse(payload.subarray(0, 1000)) });
  await u.check({ force: true });
  assert.equal((await u.install()).status, 'error');
  assert.equal(calls.quit, 0);
});

test('install does nothing unless an update is available', async () => {
  const { u, calls } = await setup({ releases: [release(35)] });
  await u.check({ force: true });
  assert.equal(u.getState().status, 'up-to-date');
  await u.install();
  assert.equal(calls.launched.length, 0);
});

test('updater dialogs are removed and the installer is launched silently with relaunch', () => {
  const platform = read('desktop/src/platform.cjs');
  assert.doesNotMatch(platform, /Update available|Install TSC Tools|showErrorBox/);
  assert.match(platform, /spawn\(file, \['\/S', '--force-run'\]/);
  for (const ch of ['tsc:updater-state', 'tsc:updater-check', 'tsc:updater-install']) assert.ok(platform.includes(ch), ch);
  assert.match(platform, /setInterval\(refresh, 5 \* 60 \* 1000\)/);
  for (const p of ['desktop/src/platform-preload.cjs', 'desktop/src/backtest-preload.cjs']) {
    const src = read(p);
    assert.match(src, /exposeInMainWorld\('tscDesktop', Object\.freeze\(\{ updater: updaterBridge \}\)\)/);
    assert.match(src, /tsc:updater-status/);
  }
  const pkg = JSON.parse(read('desktop/package.json'));
  assert.deepEqual(pkg.build.nsis, { oneClick: true, perMachine: false, runAfterFinish: true });
  const ui = read('assets/tradeportal-desktop.js');
  assert.match(ui, /tp-update-btn/);
  assert.match(ui, /Updating TradePortal to /);
  assert.match(read('desktop/ui/workspace.css'), /\.tp-update-dock/);
  assert.doesNotMatch(read('assets/app-chrome.js'), /updater/i, 'web chrome untouched');
});

test('desktop documents carry TradePortal classes and obsidian background before first paint', () => {
  const { desktopDocument } = require('../src/platform-bundle.cjs');
  const out = desktopDocument('<!doctype html><html lang="en"><head><script>theme()</script></head><body></body></html>', '.x{}');
  assert.match(out, /<html lang="en" class="tsc-desktop tp-desktop"><style id="tsc-desktop-first">/);
  assert.ok(out.indexOf('tsc-desktop-first') < out.indexOf('theme()'));
  assert.match(out, /<style id="tsc-workspace">\.x\{\}<\/style><\/head>/);
  for (const p of ['desktop/src/platform-preload.cjs', 'desktop/src/backtest-preload.cjs']) assert.match(read(p), /earlyDesktopClasses/);
  assert.match(read('desktop/src/main.cjs'), /desktopDocument\(bytes/);
});

test('latest.json CDN manifest: validates fields and rejects bad tags, URLs, names, digests and sizes', () => {
  const { manifestToReleases } = require('../src/updater.cjs');
  assert.equal(manifestToReleases(manifest(40))[0].assets[0].digest, digest);
  assert.equal(pickNewest(manifestToReleases(manifest(40)), '0.1.35').version, '0.1.40');
  for (const bad of [
    null, [], 'x',
    manifest(40, { tag_name: 'v0.1.40' }),
    manifest(40, { tag_name: 'desktop-v0.2.40' }),
    manifest(40, { url: 'https://evil.example/TSC.Tools.Desktop.Setup.0.1.40.exe' }),
    manifest(40, { url: 'https://github.com/Winningedge24/tsc-tools/releases/download/desktop-v0.1.39/TSC.Tools.Desktop.Setup.0.1.40.exe' }),
    manifest(40, { url: 'http://github.com/Winningedge24/tsc-tools/releases/download/desktop-v0.1.40/TSC.Tools.Desktop.Setup.0.1.40.exe' }),
    manifest(40, { name: 'setup.zip', url: 'https://github.com/Winningedge24/tsc-tools/releases/download/desktop-v0.1.40/setup.zip' }),
    manifest(40, { url: 'https://github.com/Winningedge24/tsc-tools/releases/download/desktop-v0.1.40/other.exe' }),
    manifest(40, { url: 'https://github.com/Winningedge24/tsc-tools/releases/download/desktop-v0.1.40/../x/TSC.Tools.Desktop.Setup.0.1.40.exe' }),
    manifest(40, { sha256: 'abc' }),
    manifest(40, { sha256: 'sha256:' + digest.slice(7) }),
    manifest(40, { sha256: undefined }),
    manifest(40, { size: 0 }),
    manifest(40, { size: -5 }),
    manifest(40, { version: '0.1.41' })
  ]) assert.equal(manifestToReleases(bad), null, JSON.stringify(bad));
});

test('latest.json picks a newer version and installs it without ever calling api.github.com', async () => {
  const { u, calls } = await setup({ manifest: manifest(40) });
  await u.check({ force: false });
  assert.equal(calls.manifest, 1);
  assert.equal(calls.api, 0);
  assert.equal(u.getState().status, 'available');
  assert.equal(u.getState().latestVersion, '0.1.40');
  assert.equal((await u.install()).status, 'installing');
  assert.equal(calls.downloads[0], manifest(40).url);
  assert.equal(calls.launched.length, 1);
  assert.equal(calls.api, 0);
});

test('latest.json for the installed version reports up-to-date; invalid manifest surfaces an error on manual check', async () => {
  const a = await setup({ manifest: manifest(35) });
  await a.u.check({ force: true });
  assert.equal(a.u.getState().status, 'up-to-date');
  assert.equal(a.calls.api, 0);
  const b = await setup({ manifest: manifest(40, { url: 'https://evil.example/x.exe' }) });
  await b.u.check({ force: true });
  assert.equal(b.u.getState().status, 'error');
  assert.equal(b.calls.api, 0, 'a bad manifest never falls back to the API');
});

test('latest.json sends If-None-Match when cached and reuses the manifest on 304', async () => {
  const { u, calls, tick } = await setup({ manifest: manifest(40) });
  await u.check({ force: true });
  assert.equal(calls.manifestHeaders[0]['If-None-Match'], undefined);
  tick(1000);
  await u.check({ force: true });
  assert.equal(calls.manifestHeaders[1]['If-None-Match'], '"m1"');
  assert.equal(u.getState().status, 'available');
  assert.equal(u.getState().latestVersion, '0.1.40');
  assert.equal(calls.api, 0);
});

test('falls back to api.github.com only when latest.json is 404, sending If-None-Match even on manual force checks', async () => {
  const { u, calls, dir, tick } = await setup({ releases: [release(37)], api304: true });
  await u.check({ force: true });
  assert.equal(calls.manifest, 1);
  assert.equal(calls.api, 1);
  assert.equal(u.getState().latestVersion, '0.1.37');
  tick(1000);
  await u.check({ force: true });
  assert.equal(calls.api, 2);
  assert.equal(calls.headers[1]['If-None-Match'], 'W/"abc"', 'manual check is conditional');
  assert.equal(u.getState().status, 'available');
  assert.equal(u.getState().latestVersion, '0.1.37', '304 keeps the cached release list');
  // ETag survives an app restart through the disk cache.
  // Cache writes happen asynchronously. Windows CI occasionally needs more
  // than 20ms to materialize the file; wait for the same persisted assertion.
  const deadline = Date.now() + 2000;
  let saved;
  while (Date.now() < deadline) {
    try { saved = JSON.parse(await fsp.readFile(path.join(dir, 'cache.json'), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
    if (saved && saved.etag === 'W/"abc"') break;
    await new Promise(r => setTimeout(r, 20));
  }
  assert.equal(saved?.etag, 'W/"abc"');
});

test('an old-format disk cache (API releases + etag) is reused for conditional fallback requests', async () => {
  const { u, calls, dir } = await setup({ api304: true });
  await fsp.writeFile(path.join(dir, 'cache.json'), JSON.stringify({ releases: [release(38)], etag: 'W/"abc"', checkedAt: 0 }));
  await u.check({ force: true });
  assert.equal(calls.headers[0]['If-None-Match'], 'W/"abc"');
  assert.equal(u.getState().latestVersion, '0.1.38');
});

test('stale updater temp installers are removed on check and before a new download, other temp files stay', async () => {
  const { u, calls, dir } = await setup({ manifest: manifest(40) });
  await fsp.mkdir(path.join(dir, 'tsc-update-old1'));
  await fsp.writeFile(path.join(dir, 'tsc-update-old1', 'TSC-Setup-0.1.30.exe'), 'old');
  await fsp.mkdir(path.join(dir, 'tsc-update-old2'));
  await fsp.writeFile(path.join(dir, 'tsc-update-old2', 'TSC-Setup-0.1.31.exe.part'), 'partial');
  await fsp.writeFile(path.join(dir, 'unrelated.txt'), 'keep');
  await u.check({ force: true });
  let left = (await fsp.readdir(dir)).filter(n => n.startsWith('tsc-update-'));
  assert.deepEqual(left, [], 'check cleans leftovers');
  await fsp.mkdir(path.join(dir, 'tsc-update-old3'));
  await fsp.writeFile(path.join(dir, 'tsc-update-old3', 'TSC-Setup-0.1.32.exe'), 'old');
  assert.equal((await u.install()).status, 'installing');
  left = (await fsp.readdir(dir)).filter(n => n.startsWith('tsc-update-'));
  assert.equal(left.length, 1, 'only the freshly downloaded installer remains');
  assert.notEqual(left[0], 'tsc-update-old3');
  assert.deepEqual(await fsp.readFile(calls.launched[0]), payload);
  assert.equal(await fsp.readFile(path.join(dir, 'unrelated.txt'), 'utf8'), 'keep');
});

test('release workflow attaches a latest.json manifest and marks the desktop release as latest', () => {
  const wf = read('.github/workflows/desktop-installers.yml');
  assert.match(wf, /latest\.json/);
  assert.match(wf, /gh release create "\$tag" "\$exe" latest\.json .* --latest\r?\n/);
  assert.doesNotMatch(wf, /--latest=false/);
  assert.match(wf, /sha256sum/);
});
