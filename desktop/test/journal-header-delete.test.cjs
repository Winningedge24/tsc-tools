'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../../journal/accounts.js');

const root = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const HTML = read('journal', 'index.html');
const UI = read('journal', 'journal-ui.js');
const WS = read('journal', 'workspace.js');
const CSS = read('journal', 'workspace.css');

function storage() {
  const data = new Map();
  return {
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: k => data.delete(k),
    dump: () => Object.fromEntries(data)
  };
}
const ids = s => A.registry(s).map(r => r.id);

test('deleting a custom journal removes it, its trades/notes/balance, stale links, and persists across reload', () => {
  const s = storage();
  A.saveName(s, 'account-abc', 'Eval #3');
  A.select(s, 'account-abc');
  s.setItem(A.storageKey('account-abc'), '{"trades":[1],"notes":[1]}');
  s.setItem(A.balanceKey('account-abc'), '50000');
  s.setItem('tsc-journal-import-links-v1', JSON.stringify([{ key: '["topstepx","1"]', journalId: 'account-abc' }, { key: '["topstepx","2"]', journalId: 'topstep' }]));
  s.setItem('tsc-journal-export-target-v1', JSON.stringify({ platformKey: 'topstepx', journalId: 'account-abc', startedAt: Date.now() }));
  assert.equal(A.remove(s, 'account-abc'), 'general');
  assert.deepEqual(ids(s), ['general', 'lucid', 'topstep', 'apex']);
  assert.equal(s.getItem(A.storageKey('account-abc')), null);
  assert.equal(s.getItem(A.balanceKey('account-abc')), null);
  assert.deepEqual(JSON.parse(s.getItem('tsc-journal-import-links-v1')).map(l => l.journalId), ['topstep']);
  assert.equal(s.getItem('tsc-journal-export-target-v1'), null);
  assert.equal(A.active(s), 'general');
  // "Reload": a fresh read of the same persisted storage.
  const reloaded = storage();
  for (const [k, v] of Object.entries(s.dump())) reloaded.setItem(k, v);
  assert.deepEqual(ids(reloaded), ['general', 'lucid', 'topstep', 'apex']);
  assert.equal(A.active(reloaded), 'general');
});

test('deleting a non-active journal keeps the current journal selected', () => {
  const s = storage();
  A.select(s, 'lucid');
  assert.equal(A.remove(s, 'apex'), 'lucid');
  assert.equal(A.active(s), 'lucid');
});

test('deleting a default non-General journal (Apex) stays deleted across reload', () => {
  const s = storage();
  s.setItem(A.storageKey('apex'), '{"trades":[1]}');
  A.select(s, 'apex');
  assert.equal(A.remove(s, 'apex'), 'general');
  assert.deepEqual(ids(s), ['general', 'lucid', 'topstep']);
  assert.equal(s.getItem(A.storageKey('apex')), null);
  assert.deepEqual(A.deleted(s), ['apex']);
  // Rename/save rewrites the registry with the remaining rows; Apex must still not come back.
  A.saveName(s, 'account-new', 'Funded');
  const reloaded = storage();
  for (const [k, v] of Object.entries(s.dump())) reloaded.setItem(k, v);
  assert.deepEqual(ids(reloaded), ['general', 'lucid', 'topstep', 'account-new']);
  assert.equal(A.canRemove(reloaded, 'apex'), false);
});

test('General and unknown journals cannot be deleted; the user never ends up with zero journals', () => {
  const s = storage();
  assert.throws(() => A.remove(s, 'general'), /General/);
  assert.throws(() => A.remove(s, 'missing'), /not found/);
  assert.equal(A.canRemove(s, 'general'), false);
  for (const id of ['lucid', 'topstep', 'apex']) A.remove(s, id);
  assert.deepEqual(ids(s), ['general']);
  assert.equal(A.canRemove(s, 'general'), false);
  assert.throws(() => A.remove(s, 'general'));
  assert.equal(A.active(s), 'general');
});

test('Add trade header button is removed and no script dereferences it unguarded', () => {
  assert.doesNotMatch(HTML, /id="hero-log"/);
  const hero = HTML.slice(HTML.indexOf('<div class="hero-actions">'));
  assert.doesNotMatch(hero.slice(0, hero.indexOf('</div>')), /Add trade/);
  assert.match(WS, /var add=\$\("hero-log"\)\|\|\$\("add-trade"\);if\(add\)add\.click\(\);/);
  // capture-ui binds via bindOpen, which checks for the element.
  assert.match(read('journal', 'capture-ui.js'), /if \(node\) node\.addEventListener/);
});

test('Import trades is the primary colored header button', () => {
  assert.match(HTML, /<button class="btn primary" type="button" id="jw-import">Import trades<\/button>/);
  assert.match(CSS, /\.hero-actions #jw-import\.primary[^{]*\{[^}]*color:#fff; background:var\(--tp-grad/);
});

test('journal dropdown offers a delete action per non-General journal behind a confirmation', () => {
  assert.match(HTML, /id="journal-account"/); // native select kept for scripts/smoke
  assert.match(HTML, /id="journal-account-menu"[^>]*role="listbox"/);
  assert.match(UI, /del\.className = "jw-account-delete"/);
  assert.match(UI, /accounts\.canRemove\(window\.localStorage, option\.value\)/);
  assert.match(UI, /askConfirm\(\s*"Delete “" \+ row\.name \+ "” journal\?"/);
  assert.match(UI, /accounts\.remove\(window\.localStorage, id\)/);
  const smoke = read('desktop', 'src', 'smoke.cjs');
  assert.match(smoke, /q\('journal-account'\)\.value=id/);
});

test('dropdown, delete controls and confirm dialog use dark backgrounds only', () => {
  const block = CSS.slice(CSS.indexOf('/* Journal header: Import trades is the primary'));
  assert.ok(block.length > 100);
  assert.match(block, /\.jw-account-menu \{[^}]*background:#0d0f1e/);
  assert.match(block, /\.jw-account-trigger \{[^}]*background-color:#0d0f1e/);
  for (const m of block.matchAll(/background(?:-color)?:\s*([^;]+);/g)) {
    assert.doesNotMatch(m[1], /#fff\b|#ffffff|white|#f[0-9a-f]{5}\b/i, 'light background: ' + m[1]);
  }
  // Existing confirm dialog: dark surface in dark theme (desktop default).
  assert.match(read('assets', 'site.css'), /--surface: #1a2128;/);
});

test('Daily notes UI section is removed while stored notes stay supported', () => {
  for (const id of ['notes-panel', 'note-form', 'note-date', 'note-plan', 'note-review', 'note-list', 'note-delete', 'daily-recap', 'plan-guide'])
    assert.doesNotMatch(HTML, new RegExp('id="' + id + '"'), id);
  assert.doesNotMatch(HTML, /A pre-market plan and a post-session review for one date/);
  // Data model still carries notes (storage, backups, sync).
  assert.match(read('journal', 'journal.js'), /notes/);
  // Every Daily notes DOM access in journal-ui.js is guarded or routed through the inert fallback.
  assert.match(UI, /function onNoteElement\(target\)/);
  assert.match(UI, /if \(!el\.noteList\) return;/);
  assert.doesNotMatch(UI, /doc\.getElementById\("note-(date|plan|review|form)"\)\.addEventListener/);
  assert.doesNotMatch(UI, /el\.note(List|Delete)\.addEventListener/);
});
