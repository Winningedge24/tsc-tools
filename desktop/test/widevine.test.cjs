'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ensureWidevineReady, WIDEVINE_TIMEOUT_MS } = require('../src/widevine.cjs');

const desktop = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(desktop, rel), 'utf8').replace(/\r\n/g, '\n');
const quiet = () => {};

test('Castlabs Electron: package.json uses castlabs/electron-releases and the Castlabs electron-builder mirror', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.devDependencies.electron, /^github:castlabs\/electron-releases#v\d+\.\d+\.\d+\+wvcus$/);
  assert.equal(pkg.build.electronDownload.mirror, 'https://github.com/castlabs/electron-releases/releases/download/');
  assert.match(pkg.scripts.postinstall, /node_modules\/electron\/install\.js/, 'ECS has no postinstall; the app must download the binary itself');
  assert.match(pkg.scripts.check, /src\/widevine\.cjs/);
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.packages[''].devDependencies.electron, pkg.devDependencies.electron);
  const electron = lock.packages['node_modules/electron'];
  assert.match(electron.version, /\+wvcus$/);
  assert.match(electron.resolved, /^git\+https:\/\/github\.com\/castlabs\/electron-releases\.git#/);
  // Widevine CDM is downloaded on first launch, never bundled.
  assert.doesNotMatch(JSON.stringify(pkg.build), /widevine/i);
});

test('Castlabs Electron: main.cjs imports components and awaits the bounded Widevine setup before creating windows', () => {
  const src = read('src/main.cjs');
  assert.match(src, /\{[^}]*\bcomponents\b[^}]*\}\s*=\s*require\('electron'\)/);
  assert.match(src, /require\('\.\/widevine\.cjs'\)/);
  const ready = src.indexOf('app.whenReady().then(async () => {');
  const wait = src.indexOf("await ensureWidevineReady(components, { smoke: process.argv.includes('--desktop-smoke') })");
  const show = src.indexOf('platform = createPlatform(');
  assert.ok(ready > 0 && wait > ready && show > wait, 'Widevine setup must run inside whenReady before platform windows/views');
});

test('Widevine setup resolves ready and logs a diagnostic', async () => {
  const lines = [];
  let called = 0;
  const components = { whenReady: async () => { called++; return [{ id: 'oimompecagnajdejgnnjijobebaeigek', version: '4.10.2891.0' }]; } };
  const result = await ensureWidevineReady(components, { log: m => lines.push(m) });
  assert.equal(called, 1);
  assert.equal(result.status, 'ready');
  assert.match(lines.join('\n'), /Widevine CDM ready/);
});

test('Widevine setup never blocks startup: hangs time out, failures and missing API resolve', async () => {
  assert.equal(WIDEVINE_TIMEOUT_MS, 15000);
  const started = Date.now();
  const hung = await ensureWidevineReady({ whenReady: () => new Promise(() => {}) }, { timeoutMs: 50, log: quiet });
  assert.equal(hung.status, 'timeout');
  assert.ok(Date.now() - started < 5000);

  const failed = await ensureWidevineReady({ whenReady: async () => { throw new Error('offline'); } }, { log: quiet });
  assert.equal(failed.status, 'failed');
  assert.match(failed.detail, /offline/);

  // Rejects only after the timeout already won: must not surface as an unhandled rejection.
  let rejectLate;
  const late = await ensureWidevineReady({ whenReady: () => new Promise((_, rej) => { rejectLate = rej; }) }, { timeoutMs: 20, log: quiet });
  assert.equal(late.status, 'timeout');
  rejectLate(new Error('late failure'));
  await new Promise(r => setTimeout(r, 30));

  assert.equal((await ensureWidevineReady(undefined, { log: quiet })).status, 'unavailable');
  assert.equal((await ensureWidevineReady({}, { log: quiet })).status, 'unavailable');
});

test('Widevine setup is skipped in --desktop-smoke so CI smoke never waits on the network', async () => {
  let called = false;
  const result = await ensureWidevineReady({ whenReady: () => { called = true; return new Promise(() => {}); } }, { smoke: true, log: quiet });
  assert.equal(result.status, 'skipped');
  assert.equal(called, false);
});

test('Widevine/EME: platform browser views keep sandbox, persist partitions and a Chrome-like UA without disabling plugins', () => {
  const src = read('src/platform-browser.cjs');
  assert.match(src, /sandbox: true/);
  assert.match(src, /persist:platform-/);
  assert.doesNotMatch(src, /plugins:\s*false/);
  assert.doesNotMatch(src, /disable-component-update/);
  assert.doesNotMatch(read('src/main.cjs'), /disable-component-update|no-sandbox/);
});

test('CI: desktop-installers.yml VMP-signs unpacked apps with Castlabs EVS and repackages with --prepackaged', () => {
  const wf = fs.readFileSync(path.join(desktop, '..', '.github', 'workflows', 'desktop-installers.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(wf, /actions\/setup-python@v5/);
  assert.match(wf, /pip install (?:--upgrade )?castlabs-evs/);
  assert.match(wf, /castlabs_evs\.vmp sign-pkg/);
  assert.match(wf, /castlabs_evs\.vmp verify-pkg/);
  assert.match(wf, /--win nsis --x64 --prepackaged dist\/win-unpacked --publish never/);
  assert.match(wf, /--mac dmg --"?\$?\{?arch/);
  assert.match(wf, /--prepackaged "\$unpacked" --publish never/);
  assert.match(wf, /dist\/mac-arm64/);
  assert.match(wf, /EVS_ACCOUNT_NAME: \$\{\{ secrets\.EVS_ACCOUNT_NAME \}\}/);
  assert.match(wf, /EVS_PASSWD: \$\{\{ secrets\.EVS_PASSWD \}\}/);
  assert.match(wf, /EVS_NO_ASK: '1'/);
  assert.match(wf, /::warning::[^\n]*EVS_ACCOUNT_NAME/);
  assert.doesNotMatch(wf, /echo[^\n]*\$\{?EVS_PASSWD/);
  // Existing release flow is preserved.
  assert.match(wf, /node scripts\/smoke-packaged\.cjs/);
  assert.match(wf, /name\.replace\(\/\\s\+\/g, "\."\)/);
  assert.match(wf, /latest\.json/);
  assert.match(wf, /sha256sum/);
  assert.match(wf, /desktop\/dist\/\*\.exe/);
  assert.match(wf, /desktop\/dist\/\*\.dmg/);
});
