'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const A = require('../../journal/accounts.js');
const E = require('../../journal/export-platforms.js');

const root = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const UI = read('journal', 'journal-ui.js');
const DESKTOP = read('assets', 'tradeportal-desktop.js');
const CSS = read('desktop', 'ui', 'workspace.css');
const HTML = read('journal', 'index.html');

function between(src, start, end) {
  const a = src.indexOf(start);
  assert.ok(a >= 0, 'missing ' + start);
  const b = src.indexOf(end, a);
  assert.ok(b > a, 'missing ' + end);
  return src.slice(a, b);
}

// ---- Minimal DOM good enough to run the real journal-ui export / direct-import slice ----
class Ev {
  constructor(type, init = {}) { this.type = type; this.detail = init.detail; this.bubbles = !!init.bubbles; this.defaultPrevented = false; this.stopped = false; }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.stopped = true; }
}
class Node {
  constructor(id, doc) { this.id = id; this.doc = doc; this.attrs = {}; this.listeners = []; this.hidden = false; this.open = false; this.textContent = ''; this.value = ''; this.disabled = false; this.parent = null; }
  addEventListener(type, fn, capture) { this.listeners.push({ type, fn, capture: capture === true || !!(capture && capture.capture) }); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  append() {}
  closest(sel) { let n = this; while (n) { if (sel === '#' + n.id) return n; n = n.parent; } return null; }
  click() { this.doc.dispatch(this, new Ev('click', { bubbles: true })); }
}
class Doc extends Node {
  constructor() {
    super('#document'); this.nodes = new Map(); this.documentElement = { dataset: {} };
    for (const id of ['smart-import-dialog', 'log-dialog', 'jw-import', 'import-csv', 'jw-export-platform', 'jw-export-open', 'jw-export-status', 'jw-export-hint', 'jw-export-guide', 'jw-export-steps', 'jw-export-note']) this.nodes.set(id, new Node(id, this));
  }
  getElementById(id) { return this.nodes.get(id) || null; }
  createElement() { return new Node('', this); }
  querySelector() { return null; }
  // Capture: document capture listeners first. Bubble: target listeners, then document.
  dispatch(target, ev) {
    Object.defineProperty(ev, 'target', { value: target, configurable: true });
    for (const l of this.listeners) if (l.capture && l.type === ev.type) l.fn(ev);
    if (target !== this && !ev.stopped) for (const l of target.listeners) if (l.type === ev.type) { l.fn(ev); if (ev.stopped) break; }
    for (const l of this.listeners) if (!l.capture && l.type === ev.type) l.fn(ev);
    return !ev.defaultPrevented;
  }
  dispatchEvent(ev) { return this.dispatch(this, ev); }
}

function storage() { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }

const slice = between(UI, '  var exportCatalog = window.TscJournalExports;', '  doc.getElementById("smart-import-close")');

function setup({ account = 'topstep', desktop = true, failOpen = false, custom = [] } = {}) {
  const doc = new Doc();
  const ls = storage();
  if (custom.length) ls.setItem('tsc-journal-accounts-v1', JSON.stringify(custom));
  ls.setItem('tsc-journal-active-v1', account);
  const calls = { openTab: [], maximize: [], exportStart: [], events: [] };
  const browser = {
    openTab: async (opts) => { calls.openTab.push(opts); if (failOpen) return { ok: false, error: 'Panel limit reached.' }; return { ok: true, tab: { id: 'tab-1', detached: false }, state: { maximizedTabId: null } }; },
    toggleMaximize: async (id) => { calls.maximize.push(id); }
  };
  const downloads = { exportStart: async (intent) => { calls.exportStart.push(intent); }, status: async () => null, exportCancel: async () => ({}) };
  const win = { localStorage: ls, TscJournalExports: E, tscTradePortal: desktop ? { browser, journalDownloads: downloads } : undefined,
    open: () => { calls.external = (calls.external || 0) + 1; } };
  for (const t of ['tsc-journal-export-guide', 'tsc-journal-export-ready']) doc.addEventListener(t, ev => calls.events.push([t, ev.detail]));
  const activeAccount = A.active(ls);
  const accountName = () => { const r = A.registry(ls).find(r => r.id === activeAccount); return r ? r.name : 'General'; };
  const ctx = { doc, window: win, accounts: A, activeAccount, accountName, downloads, Promise, CustomEvent: Ev, JSON, Date, String, setTimeout };
  vm.createContext(ctx);
  vm.runInContext([
    'function pickBrokerFile() {}',
    'function openImportDialog() { var dialog = doc.getElementById("smart-import-dialog"); if (!dialog.open) dialog.showModal(); }',
    'function receiveDownloadStatus() {}',
    'function registry() { return accounts.registry(window.localStorage); }',
    slice
  ].join('\n'), ctx);
  // Mirror journal/workspace.js: the header button forwards to #import-csv.
  doc.getElementById('jw-import').addEventListener('click', () => doc.getElementById('import-csv').click());
  doc.getElementById('import-csv').addEventListener('click', () => ctx.openImportDialog());
  const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
  return { doc, ls, calls, ctx, settle, dialog: doc.getElementById('smart-import-dialog') };
}

test('Topstep journal detection: id topstep / topstepx, or Topstep(X) as a whole word in id or name', () => {
  assert.equal(E.isTopstepJournal('topstep', 'Topstep'), true);
  assert.equal(E.isTopstepJournal('topstep', 'Renamed'), true);
  assert.equal(E.isTopstepJournal('topstepx', ''), true);
  assert.equal(E.isTopstepJournal('account-abc', 'Topstep 50K #2'), true);
  assert.equal(E.isTopstepJournal('account-abc', 'my topstepx eval'), true);
  for (const [id, name] of [['general', 'General'], ['lucid', 'Lucid'], ['apex', 'Apex'], ['account-x', 'Lucid 25K'], ['account-y', 'Topstepper'], ['account-z', '']])
    assert.equal(E.isTopstepJournal(id, name), false, id + '/' + name);
  const s = storage();
  assert.deepEqual(A.registry(s).map(r => r.id), ['general', 'lucid', 'topstep', 'apex']);
});

test('desktop Topstep journal: Import trades skips the dialog and launches TopstepX export directly', async () => {
  const h = setup({ account: 'topstep' });
  h.doc.getElementById('jw-import').click();
  assert.equal(h.dialog.open, false, 'dialog must not open');
  await h.settle();
  assert.equal(h.dialog.open, false);
  assert.equal(h.calls.openTab.length, 1);
  assert.equal(h.calls.openTab[0].platformKey, 'topstepx');
  assert.equal(h.calls.openTab[0].url, 'https://www.topstepx.com/');
  assert.deepEqual(h.calls.maximize, ['tab-1']);
  assert.deepEqual(h.calls.events, [['tsc-journal-export-guide', { id: 'topstepx' }], ['tsc-journal-export-ready', { id: 'topstepx' }]]);
  assert.equal(h.calls.exportStart.length, 1, 'Trades -> Export finder armed');
  assert.equal(h.calls.exportStart[0].tabId, 'tab-1');
  assert.equal(h.calls.exportStart[0].journalName, 'Topstep');
  const target = JSON.parse(h.ls.getItem('tsc-journal-export-target-v1'));
  assert.equal(target.platformKey, 'topstepx');
  assert.equal(target.journalId, 'topstep');
  assert.equal(h.ls.getItem('tsc-journal-export-platform-v1'), 'topstepx', 'remembers topstepx');
  assert.equal(h.doc.getElementById('jw-export-platform').value, 'topstepx');
});

test('custom journal named Topstep also launches directly', async () => {
  const h = setup({ account: 'account-t2', custom: [{ id: 'account-t2', name: 'Topstep 50K #2' }] });
  h.doc.getElementById('jw-import').click();
  await h.settle();
  assert.equal(h.dialog.open, false);
  assert.equal(h.calls.openTab.length, 1);
  assert.equal(JSON.parse(h.ls.getItem('tsc-journal-export-target-v1')).journalId, 'account-t2');
});

test('double-clicks while launching do not open a second TopstepX panel or the dialog', async () => {
  const h = setup({ account: 'topstep' });
  const b = h.doc.getElementById('jw-import');
  b.click(); b.click(); b.click();
  assert.equal(b.attrs['aria-busy'], 'true');
  await h.settle();
  assert.equal(h.calls.openTab.length, 1);
  assert.equal(h.calls.exportStart.length, 1);
  assert.equal(h.dialog.open, false);
  assert.equal(b.attrs['aria-busy'], undefined);
  b.click();
  await h.settle();
  assert.equal(h.calls.openTab.length, 2, 'a later click starts a fresh export');
});

test('non-Topstep journals (General, Lucid, Apex, custom) still open the import dialog', async () => {
  for (const account of ['general', 'lucid', 'apex', 'account-l2']) {
    const h = setup({ account, custom: [{ id: 'account-l2', name: 'Lucid 25K' }] });
    h.doc.getElementById('jw-import').click();
    await h.settle();
    assert.equal(h.dialog.open, true, account);
    assert.equal(h.calls.openTab.length, 0, account);
    assert.equal(h.ls.getItem('tsc-journal-export-target-v1'), null, account);
  }
});

test('web version (no embedded browser) keeps the import dialog on the Topstep journal', async () => {
  const h = setup({ account: 'topstep', desktop: false });
  h.doc.getElementById('jw-import').click();
  await h.settle();
  assert.equal(h.dialog.open, true);
  assert.equal(h.calls.events.length, 0);
});

test('manual "Import broker CSV" still opens the import dialog on the Topstep journal', async () => {
  const h = setup({ account: 'topstep' });
  h.doc.getElementById('import-csv').click();
  await h.settle();
  assert.equal(h.dialog.open, true);
  assert.equal(h.calls.openTab.length, 0);
});

test('if TopstepX cannot be opened, fall back to the import dialog with the error', async () => {
  const h = setup({ account: 'topstep', failOpen: true });
  h.doc.getElementById('jw-import').click();
  await h.settle();
  assert.equal(h.dialog.open, true);
  assert.deepEqual(h.calls.events, [['tsc-journal-export-guide', { id: 'topstepx' }], ['tsc-journal-export-guide', null]]);
  assert.equal(h.calls.exportStart.length, 0);
  assert.equal(h.ls.getItem('tsc-journal-export-target-v1'), null, 'no export target recorded on failure');
  const status = h.doc.getElementById('jw-export-status');
  assert.match(status.textContent, /Couldn't open TopstepX\. Panel limit reached\./);
  assert.equal(status.hidden, false);
});

test('modal "Open TopstepX" keeps its embedded behaviour through the shared launcher', async () => {
  const h = setup({ account: 'lucid' });
  h.doc.getElementById('jw-import').click();
  assert.equal(h.dialog.open, true);
  const sel = h.doc.getElementById('jw-export-platform');
  sel.value = 'topstepx';
  h.doc.getElementById('jw-export-open').click();
  await h.settle();
  assert.equal(h.dialog.open, false);
  assert.equal(h.calls.openTab.length, 1);
  assert.equal(h.calls.exportStart.length, 1);
  assert.equal(JSON.parse(h.ls.getItem('tsc-journal-export-target-v1')).journalId, 'lucid');
  assert.deepEqual(h.calls.events.map(e => e[0]), ['tsc-journal-export-guide', 'tsc-journal-export-ready']);
});

test('"Import CSV instead" in the TopstepX export guide returns to the Journal and opens the import dialog', () => {
  assert.match(DESKTOP, /var exportManual = el\("button", "tp-ws-act-btn tp-ws-export-manual", "Import CSV instead"\);/);
  assert.match(DESKTOP, /exportGuide\.appendChild\(exportReturn\);\n[\s\S]*exportGuide\.appendChild\(exportManual\);/, 'manual button comes after Back to Journal');
  assert.match(DESKTOP, /exportManual\.hidden = !\(platform && platform\.id === "topstepx"\);/);
  assert.match(DESKTOP, /exportManual\.addEventListener\("click", function \(\) \{ returnToJournal\(exportManual\); \}\);/);
  const ret = between(DESKTOP, '    function returnToJournal(trigger) {', '\n    }\n');
  assert.match(ret, /Promise\.resolve\(leave\(\)\)\.then\(function \(\) \{\n\s*document\.dispatchEvent\(new CustomEvent\("tsc-journal-export-return"\)\);/);
  // The Journal side of that return event cancels the helper and opens the import dialog.
  const onReturn = between(UI, '  doc.addEventListener("tsc-journal-export-return", function () {', '\n  });');
  assert.match(onReturn, /downloads\.exportCancel\(""\)/);
  assert.match(onReturn, /openImportDialog\(\);/);
  assert.match(HTML, /id="smart-import-dialog"/);
  assert.match(HTML, /id="smart-import-pick"/);
  assert.match(HTML, /id="smart-import-pending"/);
});

test('manual CSV button stays in strict dark mode', () => {
  const rules = CSS.split('\n').filter(l => l.includes('.tp-ws-export-manual'));
  assert.ok(rules.length >= 2);
  for (const r of rules) {
    assert.doesNotMatch(r, /background:\s*(#fff\b|#ffffff|white|#f[0-9a-f]{5}|rgba\(255)/i, r);
    assert.match(r, /background:\s*#(0d0f1e|141a33)|\[hidden\]/);
  }
});
