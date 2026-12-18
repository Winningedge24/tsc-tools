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
async function setup(opts = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'tsc-upd-test-'));
  const calls = { api: 0, headers: [], launched: [], quit: 0 };
  const events = [];
  let releases = opts.releases || [release(36)];
  const fetchImpl = async (url, init) => {
    if (url.startsWith('https://api.github.com/')) {
      calls.api++; calls.headers.push(init.headers);
      return { ok: true, status: 200, headers: new Headers({ etag: 'W/"abc"' }), json: async () => releases };
    }
    return (opts.download || streamResponse)(opts.body || payload);
  };
  const u = createUpdater({
    currentVersion: '0.1.35', enabled: true, cacheFile: path.join(dir, 'cache.json'), fetchImpl,
    fsPromises: fsp, pathModule: path, cryptoModule: crypto, tempDir: () => dir,
    launchInstaller: async f => { calls.launched.push(f); },
    quitApp: () => { calls.quit++; }, broadcast: s => events.push(s), stallTimeoutMs: 5000
  });
  return { u, calls, events, dir };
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
  assert.equal(calls.headers[1]['If-None-Match'], undefined);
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
