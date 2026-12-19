'use strict';
// Customizable Command-Center Dashboard layout: runs the real desktop dashboard in headless Chrome.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEY = 'tsc-dashboard-layout-v1';

function chromePath() {
  const candidates = [process.env.CHROME_PATH, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
  for (const c of candidates) {
    if (path.isAbsolute(c)) { if (fs.existsSync(c)) return c; continue; }
    const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', [c], { encoding: 'utf8' });
    if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.trim().split(/\r?\n/)[0];
  }
  return null;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launch() {
  const chrome = chromePath();
  if (!chrome) return null;
  const server = await serve();
  const port = 19400 + Math.floor(Math.random() * 500);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-layout-'));
  const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) {
    try { targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json(); } catch { await sleep(250); }
  }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  let id = 0; const pending = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  const base = 'http://127.0.0.1:' + server.address().port; let navs = 0;
  const css = fs.readFileSync(path.join(root, 'desktop', 'ui', 'workspace.css'), 'utf8');
  const api = {
    ev, send,
    // Loads the dashboard like the desktop app does. keep=true preserves the saved layout (reload).
    async load(keep) {
      await send('Page.navigate', { url: base + '/index.html?r=' + (++navs) + '#dashboard' });
      await sleep(800);
      if (!keep) {
        await ev("try { localStorage.removeItem('" + KEY + "'); } catch (e) {} true");
        await send('Page.reload');
      }
      await sleep(1200);
      await ev("(async () => {\n" +
        "document.documentElement.classList.add('tsc-desktop','tsc-win','tp-desktop','tsc-signed-in');\n" +
        "document.documentElement.setAttribute('data-theme','dark');\n" +
        "const st = document.createElement('style'); st.textContent = " + JSON.stringify(css) + "; document.head.appendChild(st);\n" +
        "await new Promise((res, rej) => { const s = document.createElement('script'); s.src = '/assets/tradeportal-desktop.js?v=t' + Date.now(); s.onload = res; s.onerror = rej; document.head.appendChild(s); });\n" +
        "return true; })()");
      for (let i = 0; i < 40; i++) {
        if (await ev("!!(window.TPDashboardLayout && document.querySelector('#tsc-market-heatmap[data-panel-id]') && document.querySelector('.tp-lay-customize'))")) break;
        await sleep(150);
      }
      await ev("(() => { const d = document.getElementById('dashboard'); d.inert = false; d.removeAttribute('aria-hidden'); const l = document.getElementById('landing'); if (l) l.hidden = true; return true; })()");
      await sleep(200);
    },
    async setStored(value) { await ev('localStorage.setItem(' + JSON.stringify(KEY) + ', ' + JSON.stringify(value) + ')'); },
    order() {
      return ev("JSON.stringify({ main: [...document.querySelector('.tp-cc-left').children].flatMap(n => n.classList.contains('tp-cc-bottom') ? [...n.children].map(c => c.getAttribute('data-panel-id')) : (n.getAttribute('data-panel-id') ? [n.getAttribute('data-panel-id')] : []))," +
        " side: [...document.querySelector('.tp-cc-right').children].flatMap(n => n.classList.contains('tp-cc-bottom') ? [...n.children].map(c => c.getAttribute('data-panel-id')) : (n.getAttribute('data-panel-id') ? [n.getAttribute('data-panel-id')] : []))," +
        " pair: !!document.querySelector('.tp-cc-left > .tp-cc-bottom > [data-panel-id=sessions] + [data-panel-id=calculator]')," +
        " hidden: [...document.querySelectorAll('.tp-lay-hidden')].map(n => n.getAttribute('data-panel-id')).sort()," +
        " stored: localStorage.getItem('" + KEY + "'), grid: document.querySelector('.tp-cc-grid').className," +
        " heatmapFrames: document.querySelectorAll('#tsc-market-heatmap iframe').length," +
        " heatmaps: document.querySelectorAll('#tsc-market-heatmap').length })").then(JSON.parse);
    },
    async drag(panelId, targetSel, fx, fy) {
      await ev("(() => { const t = document.querySelector('[data-panel-id=" + panelId + "]'); t.scrollIntoView({ block: 'center' }); return true; })()");
      await sleep(300);
      const g = JSON.parse(await ev("(() => { const r = document.querySelector('[data-panel-id=" + panelId + "] > .tp-lay-tools .tp-lay-grip').getBoundingClientRect(); return JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]); })()"));
      const t = JSON.parse(await ev("(() => { const r = document.querySelector('" + targetSel + "').getBoundingClientRect(); return JSON.stringify([r.left + r.width * " + fx + ", r.top + r.height * " + fy + "]); })()"));
      const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra });
      await mouse('mouseMoved', g[0], g[1]);
      await mouse('mousePressed', g[0], g[1]);
      let mid = null;
      for (let i = 1; i <= 8; i++) {
        await mouse('mouseMoved', g[0] + (t[0] - g[0]) * i / 8, g[1] + (t[1] - g[1]) * i / 8, { button: 'left' });
        if (i === 6) mid = await ev("JSON.stringify({ dragging: document.body.classList.contains('tp-lay-dragging'), indicator: !document.querySelector('.tp-lay-indicator').hidden, chartPE: getComputedStyle(document.querySelector('.tp-tv-chart') || document.body).pointerEvents })").then(JSON.parse);
      }
      await mouse('mouseReleased', t[0], t[1]);
      await sleep(300);
      return mid;
    },
    close() { try { ws.close(); } catch {} proc.kill(); server.close(); }
  };
  return api;
}

test('layout assets exist and the desktop dashboard loads them', () => {
  const js = read('assets/tradeportal-desktop.js');
  assert.match(js, /assets\/dashboard-layout\.js\?v=\d+/);
  assert.match(js, /assets\/dashboard-layout\.css\?v=\d+/);
  assert.match(js, /try \{ dashboardLayout\(\); \} catch \(e\) \{\}/);
  assert.match(read('assets/dashboard-layout.js'), /tsc-dashboard-layout-v1/);
  // Heatmap placement yields to the layout manager once it owns the dashboard.
  assert.match(read('assets/dashboard-heatmap.js'), /data-tp-layout/);
});

test('layout controls stay in dark obsidian colors (no white or light backgrounds)', () => {
  const css = read('assets/dashboard-layout.css');
  assert.doesNotMatch(css, /background[^;]*:\s*(#fff\b|#ffffff\b|white\b|#f[0-9a-f]{5}\b|#f[0-9a-f]{2}\b|#e[0-9a-f]{5}\b)/i);
  // Panel controls are invisible until hover or Customize mode.
  assert.match(css, /\.tp-lay-tools \{[^}]*opacity: 0;[^}]*pointer-events: none;/);
  assert.match(css, /\.tp-lay-panel:hover > \.tp-lay-tools,\s*html\.tsc-desktop\.tp-desktop \.tp-lay-editing \.tp-lay-tools/);
  // Iframes stop swallowing pointer events while a panel is dragged.
  assert.match(css, /body\.tp-lay-dragging iframe \{ pointer-events: none !important; \}/);
});

test('customizable dashboard layout in headless Chrome', async t => {
  const b = await launch();
  if (!b) { t.skip('Chrome not available'); return; }
  try {
    await t.test('default layout is unchanged and controls are hidden until hover/Customize', async () => {
      await b.load();
      const o = await b.order();
      assert.deepEqual(o.main, ['platforms', 'chart', 'heatmap', 'sessions', 'calculator']);
      assert.deepEqual(o.side, ['calendar', 'news']);
      assert.equal(o.pair, true, 'sessions + calculator stay side by side in the default row');
      assert.equal(o.stored, null);
      assert.equal(await b.ev("getComputedStyle(document.querySelector('.tp-lay-tools')).opacity"), '0');
      assert.equal(await b.ev("document.querySelector('.tp-lay-pop').hidden"), true);
      assert.equal(await b.ev("document.querySelectorAll('[data-panel-id] > .tp-lay-tools .tp-lay-close').length"), 7);
    });

    await t.test('closing a panel hides it, persists, and survives reload; adding it back restores it', async () => {
      await b.load();
      await b.ev("document.querySelector('.tp-lay-customize').click()");
      await sleep(250);
      assert.equal(await b.ev("document.querySelector('.tp-lay-pop').hidden"), false);
      assert.equal(await b.ev("getComputedStyle(document.querySelector('[data-panel-id=news] > .tp-lay-tools')).opacity"), '1');
      await b.ev("document.querySelector('[data-panel-id=news] > .tp-lay-tools .tp-lay-close').click()");
      let o = await b.order();
      assert.deepEqual(o.hidden, ['news']);
      assert.deepEqual(JSON.parse(o.stored).hidden, ['news']);
      assert.equal(await b.ev("document.querySelector('.tp-lay-badge').textContent"), '1');
      await b.load(true);
      o = await b.order();
      assert.deepEqual(o.hidden, ['news']);
      assert.equal(await b.ev("getComputedStyle(document.querySelector('[data-panel-id=news]')).display"), 'none');
      await b.ev("document.querySelector('.tp-lay-customize').click()");
      assert.equal(await b.ev("document.querySelector('[data-panel-row=news] .tp-lay-chip').textContent"), '+ Add');
      await b.ev("document.querySelector('[data-panel-row=news] .tp-lay-chip').click()");
      o = await b.order();
      assert.deepEqual(o.hidden, []);
      assert.deepEqual(o.side, ['calendar', 'news']);
      await b.load(true);
      assert.deepEqual((await b.order()).hidden, []);
    });

    await t.test('drag reorders within a column and moves across columns; survives reload without heatmap re-pinning', async () => {
      await b.load();
      await b.ev("document.querySelector('.tp-lay-customize').click()");
      await sleep(250);
      let mid = await b.drag('news', '[data-panel-id=calendar]', 0.5, 0.1);
      assert.equal(mid.dragging, true);
      assert.equal(mid.indicator, true, 'drop indicator shown while dragging');
      assert.equal(mid.chartPE, 'none', 'chart iframe ignores pointer events while dragging');
      let o = await b.order();
      assert.deepEqual(o.side, ['news', 'calendar']);
      await b.drag('heatmap', '.tp-cc-right', 0.5, 0.98);
      o = await b.order();
      assert.deepEqual(o.main, ['platforms', 'chart', 'sessions', 'calculator']);
      assert.deepEqual(o.side, ['news', 'calendar', 'heatmap']);
      assert.equal(o.heatmapFrames, 1);
      assert.equal(o.heatmaps, 1);
      await sleep(1200);
      await b.load(true);
      await sleep(1500);
      o = await b.order();
      assert.deepEqual(o.side, ['news', 'calendar', 'heatmap'], 'saved heatmap position is respected after reload');
      assert.deepEqual(o.main, ['platforms', 'chart', 'sessions', 'calculator']);
      assert.equal(o.heatmaps, 1);
      assert.equal(o.heatmapFrames, 1);
      // Move sessions to the side column: calculator then spans the bottom row alone.
      await b.ev("TPDashboardLayout.moveTo('sessions', 'side', 0)");
      o = await b.order();
      assert.deepEqual(o.main, ['platforms', 'chart', 'calculator']);
      assert.equal(o.side[0], 'sessions');
    });

    await t.test('empty column collapses and all-hidden shows the empty state', async () => {
      await b.load();
      await b.ev("TPDashboardLayout.hide('calendar'); TPDashboardLayout.hide('news')");
      let o = await b.order();
      assert.match(o.grid, /tp-lay-one-main/);
      assert.equal(await b.ev("getComputedStyle(document.querySelector('.tp-cc-right')).display"), 'none');
      assert.ok(await b.ev("document.querySelector('.tp-cc-left').getBoundingClientRect().width > document.querySelector('.tp-cc-grid').getBoundingClientRect().width - 2"));
      // Customize mode reveals the empty column as a drop zone.
      await b.ev("document.querySelector('.tp-lay-customize').click()");
      await sleep(250);
      assert.equal(await b.ev("getComputedStyle(document.querySelector('.tp-cc-right')).display"), 'flex');
      assert.equal(await b.ev("getComputedStyle(document.querySelector('.tp-cc-right > .tp-lay-zone')).display"), 'grid');
      await b.drag('chart', '.tp-cc-right', 0.5, 0.1);
      o = await b.order();
      assert.ok(o.side.includes('chart'), 'panel can be dropped into the empty column');
      for (const id of ['platforms', 'chart', 'heatmap', 'sessions', 'calculator']) await b.ev("TPDashboardLayout.hide('" + id + "')");
      o = await b.order();
      assert.match(o.grid, /tp-lay-all-hidden/);
      assert.equal(await b.ev("document.querySelector('.tp-lay-empty').hidden"), false);
      assert.equal(await b.ev("document.querySelectorAll('.tp-lay-empty button').length"), 2);
    });

    await t.test('reset layout restores exact defaults', async () => {
      await b.load();
      await b.ev("TPDashboardLayout.moveTo('news', 'main', 0); TPDashboardLayout.hide('chart')");
      await b.ev("document.querySelector('.tp-lay-customize').click()");
      await b.ev("document.querySelector('.tp-lay-pop .tp-lay-reset').click()");
      const o = await b.order();
      assert.deepEqual(o.main, ['platforms', 'chart', 'heatmap', 'sessions', 'calculator']);
      assert.deepEqual(o.side, ['calendar', 'news']);
      assert.equal(o.pair, true);
      assert.deepEqual(o.hidden, []);
      assert.equal(o.stored, null);
    });

    await t.test('corrupt or partial saved state recovers cleanly', async () => {
      await b.load();
      await b.setStored('{bad json');
      await b.load(true);
      let o = await b.order();
      assert.deepEqual(o.main, ['platforms', 'chart', 'heatmap', 'sessions', 'calculator']);
      assert.deepEqual(o.side, ['calendar', 'news']);
      await b.setStored(JSON.stringify({ version: 1, columns: { main: ['chart', 'bogus', 'chart'], side: ['news'] }, hidden: ['news', 'zzz'] }));
      await b.load(true);
      await sleep(800);
      o = await b.order();
      assert.deepEqual(o.main, ['chart', 'platforms', 'heatmap', 'sessions', 'calculator'], 'missing panels append to their default column');
      assert.deepEqual(o.side, ['news', 'calendar']);
      assert.deepEqual(o.hidden, ['news']);
      assert.equal(o.heatmaps, 1);
      await b.setStored(JSON.stringify({ version: 1, columns: 'nope' }));
      await b.load(true);
      o = await b.order();
      assert.deepEqual(o.main, ['platforms', 'chart', 'heatmap', 'sessions', 'calculator']);
    });
  } finally { b.close(); }
});
