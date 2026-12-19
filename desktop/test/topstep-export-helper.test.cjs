'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const h = require('../src/topstep-export-helper.cjs');

// ---- minimal DOM good enough for the constant probe script ----
function node(tag, opts = {}, children = []) {
  const n = {
    tagName: tag.toUpperCase(), attrs: Object.assign({}, opts.attrs || {}), children: [], parentElement: null,
    className: opts.className || '', value: opts.value || '', disabled: !!opts.disabled, clicks: 0,
    ownText: opts.text || '', hidden: !!opts.hidden, name: opts.name || ''
  };
  if (opts.role) n.attrs.role = opts.role;
  for (const c of children) { c.parentElement = n; n.children.push(c); }
  Object.defineProperty(n, 'textContent', { get() { return n.ownText + n.children.map(c => c.textContent).join(' '); } });
  Object.defineProperty(n, 'innerText', { get() { return n.textContent; } });
  n.getAttribute = k => (k in n.attrs ? n.attrs[k] : (k === 'class' ? n.className : null));
  n.contains = other => other === n || n.children.some(c => c.contains(other));
  n.getBoundingClientRect = () => (n.hidden ? { width: 0, height: 0 } : { width: 80, height: 24 });
  n.click = () => { n.clicks++; if (opts.onClick) opts.onClick(n); };
  return n;
}
function descendants(n, out = []) { for (const c of n.children) { out.push(c); descendants(c, out); } return out; }
function matchesSimple(el, sel) {
  sel = sel.trim();
  if (sel === 'dialog[open]') return el.tagName === 'DIALOG' && 'open' in el.attrs;
  if (sel === '.modal.show') return el.className.split(/\s+/).includes('modal') && el.className.split(/\s+/).includes('show');
  if (sel === '.Mui-error') return el.className.includes('Mui-error');
  let m = /^\[class\*="([^"]+)" i\]$/.exec(sel);
  if (m) return el.className.toLowerCase().includes(m[1].toLowerCase());
  m = /^([a-z]+)?\[([\w-]+)(?:=([^\]]+))?\]$/.exec(sel);
  if (m) {
    if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
    const v = el.getAttribute(m[2]);
    if (v === null) return false;
    return m[3] === undefined || v === m[3].replace(/^["']|["']$/g, '');
  }
  m = /^\.([\w-]+)$/.exec(sel);
  if (m) return el.className.split(/\s+/).includes(m[1]);
  if (/^[a-z]+$/.test(sel)) return el.tagName === sel.toUpperCase();
  throw new Error('unsupported selector ' + sel);
}
function makeDocument(body) {
  return {
    body,
    querySelectorAll(sel) {
      const parts = sel.split(',');
      return descendants(body).filter(el => parts.some(p => matchesSimple(el, p)));
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
}
const style = () => ({ visibility: 'visible', display: 'block', opacity: '1' });
function runProbe(body, opts) {
  const doc = makeDocument(body);
  return new Function('document', 'getComputedStyle', 'return ' + h.probeScript(opts))(doc, style);
}

function workspace({ tradesActive = false, withTrades = true, withExport = false, extras = [] } = {}) {
  const state = { exportClicks: 0, tradesClicks: 0, modalExportClicks: 0, modalOpen: false };
  const orders = node('button', { text: 'Orders', role: 'tab' });
  const tradeDay = node('button', { text: 'Trade Day', role: 'tab' });
  const trades = node('button', { text: 'Trades', role: 'tab', attrs: tradesActive ? { 'aria-selected': 'true' } : { 'aria-selected': 'false' }, onClick: () => { state.tradesClicks++; } });
  const tablist = node('div', { role: 'tablist' }, withTrades ? [orders, tradeDay, trades] : [orders, tradeDay]);
  const flatten = node('button', { text: 'Flatten All' });
  const buy = node('button', { text: 'Buy' });
  const sell = node('button', { text: 'Sell' });
  const panelKids = [flatten, buy, sell];
  if (withExport) {
    panelKids.push(node('button', { text: 'Export', onClick: () => {
      state.exportClicks++;
      state.modalOpen = true;
      body.children.push(modal);
      modal.parentElement = body;
    } }));
  }
  const modalExport = node('button', { text: 'Export', onClick: () => { state.modalExportClicks++; } });
  const modal = node('div', { role: 'dialog', attrs: { 'aria-modal': 'true' } }, [node('div', { text: 'Export trades: Date range' }), node('input', { attrs: { type: 'date' } }), modalExport, node('button', { text: 'Cancel' })]);
  const body = node('body', {}, [tablist, node('section', {}, panelKids), ...extras]);
  return { body, state, trades, modal };
}

// ---- fake timers / tabs ----
function fakeTimers() {
  let now = 0, seq = 0; const q = new Map();
  return {
    setTimeout: (fn, ms) => { const id = ++seq; q.set(id, { at: now + (ms || 0), fn }); return id; },
    now: () => now,
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of q) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        q.delete(next[0]); now = next[1].at; next[1].fn();
        for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r));
      }
      now = end;
      for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r));
    }
  };
}
function fakeTab(url, body, platformKey = 'topstepx') {
  const tab = { id: 'tab-ts', platformKey, url, scripts: [], body };
  tab.view = { webContents: {
    isDestroyed: () => false,
    getURL: () => tab.url,
    executeJavaScript: async code => {
      tab.scripts.push(code);
      return new Function('document', 'getComputedStyle', 'return ' + code)(makeDocument(tab.body), style);
    }
  } };
  return tab;
}
function helper(tab, timers, events) {
  return h.createTopstepExportHelper({ getTab: id => (tab && id === tab.id ? tab : null), setTimeout: timers.setTimeout, now: timers.now, notify: e => events.push(e) });
}

test('domain guard: only HTTPS topstepx.com / *.topstepx.com', () => {
  for (const u of ['https://www.topstepx.com/', 'https://topstepx.com/trade', 'https://app.topstepx.com/x']) assert.equal(h.topstepWorkspaceHost(u), true, u);
  for (const u of ['https://login.topstep.com/', 'http://www.topstepx.com/', 'https://topstepx.com.evil.test/', 'https://trader.tradovate.com/', 'https://www.topstepx.com:8443/', 'not a url', '']) assert.equal(h.topstepWorkspaceHost(u), false, u);
  assert.equal(h.isLoginLikeUrl('https://login.topstep.com/'), true);
  assert.equal(h.isLoginLikeUrl('https://www.topstepx.com/login'), true);
  assert.equal(h.isLoginLikeUrl('https://www.topstepx.com/'), false);
});

test('probe: clicks Trades tab, then Export, and never clicks inside the export dialog or trading buttons', () => {
  const ws = workspace({ withExport: false });
  // Clicking Trades mounts the Trades grid with its Export button.
  ws.trades.click = () => { ws.state.tradesClicks++; ws.trades.attrs['aria-selected'] = 'true'; };
  assert.deepEqual(runProbe(ws.body), { result: 'clicked-tab' });
  assert.equal(ws.state.tradesClicks, 1);
  assert.deepEqual(runProbe(ws.body), { result: 'tab-active' }, 'active Trades tab is not clicked again');
  const ws2 = workspace({ tradesActive: true, withExport: true });
  assert.deepEqual(runProbe(ws2.body), { result: 'clicked-export' });
  assert.equal(ws2.state.exportClicks, 1);
  assert.equal(ws2.state.modalOpen, true);
  // Dialog open: probe reports it and never clicks the dialog's Export / Download confirm.
  assert.deepEqual(runProbe(ws2.body), { result: 'dialog-open' });
  assert.equal(ws2.state.modalExportClicks, 0);
  assert.equal(ws2.state.exportClicks, 1);
  for (const b of descendants(ws2.body).filter(n => ['Flatten All', 'Buy', 'Sell', 'Orders', 'Trade Day'].includes(n.ownText))) assert.equal(b.clicks, 0, b.ownText);
});

test('probe: missing Trades component -> none; login form on workspace host -> login', () => {
  const ws = workspace({ withTrades: false });
  assert.deepEqual(runProbe(ws.body), { result: 'none' });
  const login = workspace({ withTrades: true });
  login.body.children.push(node('input', { attrs: { type: 'password' } }));
  assert.deepEqual(runProbe(login.body), { result: 'login' });
  assert.equal(login.trades.clicks, 0);
});

test('helper: waits on login.topstep.com without probing, then opens Export after login and disarms', async () => {
  const timers = fakeTimers();
  const events = [];
  const ws = workspace({ withExport: false });
  ws.trades.click = () => {
    ws.state.tradesClicks++;
    ws.trades.attrs['aria-selected'] = 'true';
    ws.body.children.push(node('button', { text: 'Export', onClick: () => {
      ws.state.exportClicks++;
      ws.body.children.push(ws.modal); ws.modal.parentElement = ws.body;
    } }));
  };
  const tab = fakeTab('https://login.topstep.com/', node('body', {}, [node('input', { attrs: { type: 'password' } })]));
  const e = helper(tab, timers, events);
  assert.equal(e.arm('tab-ts', { journalName: 'Topstep 50K' }).ok, true);
  await timers.advance(5000);
  assert.equal(tab.scripts.length, 0, 'never probes login.topstep.com');
  assert.equal(events.at(-1).state, 'waiting-login');
  assert.equal(e.isArmed('tab-ts'), true, 'stays armed across login redirect');
  // Long login (over the 60s search budget) does not time out while on login.
  await timers.advance(90000);
  assert.equal(e.isArmed('tab-ts'), true);
  tab.url = 'https://www.topstepx.com/';
  tab.body = ws.body;
  await timers.advance(3000);
  assert.equal(ws.state.tradesClicks, 1);
  assert.equal(ws.state.exportClicks, 1);
  assert.equal(ws.state.modalExportClicks, 0, 'never confirms the modal');
  assert.equal(events.at(-1).state, 'opened-export');
  assert.equal(events.at(-1).journalName, 'Topstep 50K');
  assert.equal(e.isArmed('tab-ts'), false, 'disarmed after opening Export');
  const count = tab.scripts.length;
  await timers.advance(5000);
  assert.equal(tab.scripts.length, count, 'no further probes after disarm');
  assert.deepEqual(events.map(x => x.state), ['waiting-login', 'searching', 'opened-export']);
});

test('helper: never runs on other platforms or non-topstepx domains; not-found fallback; cancel / close / timeout disarm', async () => {
  let timers = fakeTimers(); let events = [];
  const other = fakeTab('https://trader.tradovate.com/', workspace({ withExport: true }).body);
  let e = helper(other, timers, events);
  e.arm('tab-ts', {});
  await timers.advance(3000);
  assert.equal(other.scripts.length, 0);
  assert.equal(events.at(-1).state, 'waiting-login');
  e.cancel('tab-ts');
  assert.equal(events.at(-1).state, 'cancelled');
  assert.equal(e.isArmed('tab-ts'), false);

  timers = fakeTimers(); events = [];
  const missing = fakeTab('https://www.topstepx.com/', workspace({ withTrades: false }).body);
  e = helper(missing, timers, events);
  e.arm('tab-ts', { journalName: 'Main' });
  await timers.advance(30000);
  assert.equal(e.isArmed('tab-ts'), true);
  await timers.advance(31000);
  assert.equal(e.isArmed('tab-ts'), false);
  assert.equal(events.at(-1).state, 'not-found');
  // Try again re-arms.
  assert.equal(e.retry('tab-ts').ok, true);
  assert.equal(e.isArmed('tab-ts'), true);
  e.onTabClosed('tab-ts');
  assert.equal(e.isArmed('tab-ts'), false);

  const tv = fakeTab('https://www.topstepx.com/', workspace().body, 'tradovate');
  assert.equal(helper(tv, fakeTimers(), []).arm('tab-ts', {}).ok, false, 'only TopstepX panels');
});

test('wiring: helper armed only from the journal export IPC, which enables download auto-catch', () => {
  const platform = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform.cjs'), 'utf8');
  assert.match(platform, /'tsc:journal-export-start'/);
  assert.match(platform, /journalDownloads\.setEnabled\(true\)/);
  assert.match(platform, /Only the journal may access trade exports/);
  const browser = fs.readFileSync(path.join(__dirname, '..', 'src', 'platform-browser.cjs'), 'utf8');
  assert.match(browser, /exportHelper\.onTabClosed\(tab\.id\)/);
});

test('strict dark mode: TopstepX export banner buttons and auto-import toast never use light backgrounds', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'workspace.css'), 'utf8');
  const rules = css.split('}').filter(r => /tp-ws-export-(guide|retry|dismiss)|tp-ws-import-toast/.test(r));
  assert.ok(rules.length >= 8, 'banner + toast styles present');
  for (const r of rules) {
    const bg = /background(?:-color)?:\s*([^;]+);/g;
    let m;
    while ((m = bg.exec(r))) assert.doesNotMatch(m[1], /#fff\b|#ffffff|#f[0-9a-f]{5}\b|white|rgba\(255,\s*255,\s*255/i, r.trim().slice(0, 80));
  }
  const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8');
  assert.match(ui, /"Try again"/);
  assert.match(ui, /"View Journal"/);
  assert.match(ui, /Sign in to TopstepX — we'll open the Trades Export dialog right after/);
  assert.match(ui, /Export dialog opened — pick your dates and click Export\. Your CSV will auto-import into /);
  assert.match(ui, /Couldn't find the Trades Export button/);
});
