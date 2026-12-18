'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ui = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'tradeportal-desktop.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(__dirname, '..', 'ui', 'workspace.css'), 'utf8').replace(/\r\n/g, '\n');

test('Panel header gear (Panel settings & rename) sits directly beside the Saved Logins key button', () => {
  const key = ui.indexOf('ctrls.appendChild(keyB);');
  const gear = ui.indexOf('ctrls.appendChild(gearB);');
  const zoom = ui.indexOf('ctrls.appendChild(zoomWrap);');
  assert.ok(key > 0 && gear > key && zoom > gear, 'gear appended right after the key button, before zoom');
  assert.match(ui, /gearB\.title = "Panel settings & rename";/);
  assert.match(ui, /"tp-ws-ctrl tp-ws-pane-gear"/);
  assert.match(ui, /openPanelSettings\(\{ tabId: tab\.id, key: tab\.platformKey \|\| loginKeyFor\(tab\) \}\)/);
  // Gear is outside the `if (loginsApi)` block so it shows on every panel.
  const between = ui.slice(key, gear);
  assert.match(between, /\n      \}\n/);
  assert.match(css, /\.tp-ws-ctrl\.tp-ws-pane-gear \{/);
});

test('Panel Settings drawer: dark inline drawer with Display name, Save Name, Reset, Cancel and close', () => {
  assert.match(ui, /activeDrawer = "settings";/);
  assert.match(ui, /function renderPanelSettings/);
  assert.match(ui, /function openPanelSettings/);
  assert.match(ui, /"Display name"/);
  assert.match(ui, /"Save Name"/);
  assert.match(ui, /"tp-ws-drawer-pill tp-ps-reset", "Reset"/);
  assert.match(ui, /"tp-ws-drawer-pill tp-ps-cancel", "Cancel"/);
  assert.match(ui, /tp-ps-badge/);
  // Reset only when the stored label differs from the default name.
  assert.match(ui, /if \(labels\[key\] && labels\[key\] !== def\)/);
  // Opening settings closes any other drawer (Saved Logins / Edit Keys / Add flow).
  assert.match(ui, /if \(activeDrawer\) closeDrawer\(\);\n      panelSettings = \{/);
  assert.match(ui, /panelSettings = null;\n      addBtn\.classList\.remove\("is-open"\);/);
  // Drawer lives in the slot above the pane grid, never a modal.
  assert.doesNotMatch(ui, /openDarkModal\("Panel Settings/);
  for (const sel of ['.tp-ps-badge', '.tp-ps-name', '.tp-ps-reset', '.tp-ps-cancel']) {
    const re = new RegExp(sel.replace('.', '\\.') + '[^{]*\\{[^}]*background: #0[0-9a-f]{5}', 'i');
    if (sel === '.tp-ps-badge' || sel === '.tp-ps-name') assert.match(css, re, sel + ' is dark');
  }
});

test('Custom display names persist in tp-quick-launch-labels-v1 for built-in and custom platforms, keys unchanged', () => {
  assert.match(ui, /var QUICK_LABELS_KEY = "tp-quick-launch-labels-v1";/);
  assert.match(ui, /function loadQuickLabels/);
  assert.match(ui, /function setPlatformDisplayName/);
  assert.match(ui, /function resetPlatformDisplayName/);
  // loadQuickLaunch applies labels but remembers original names; saving keeps original names + keys.
  assert.match(ui, /q\.origName = q\.name;\n        if \(labels\[q\.key\]\) q\.name = labels\[q\.key\];/);
  assert.match(ui, /name: q\.origName \|\| q\.name, url: q\.url, custom: !!q\.custom/);
  // Built-ins resolve defaults from DEFAULT_PLATFORMS, customs from their stored name.
  assert.match(ui, /function defaultNameForKey/);
  assert.match(ui, /if \(clean === def\) delete labels\[key\]; else labels\[key\] = clean;/);
  // Empty-pane platform choices also use the custom labels.
  assert.match(ui, /list\.forEach\(function \(c\) \{ if \(labels\[c\.platformKey\]\) c\.name = labels\[c\.platformKey\]; \}\);/);
});

test('Renames sync Quick Launch labels with open panel headers via api.renameTab, including restored tabs', () => {
  assert.match(ui, /function renameOpenTabsForKey/);
  assert.match(ui, /api\.renameTab\(id, name\)/);
  assert.match(ui, /renameOpenTabsForKey\(key, name, tab \? tab\.id : null\);/);
  assert.match(ui, /function syncOpenTabNames/);
  assert.match(ui, /syncOpenTabNames\(\);\n      renderGrid\(\);/);
  assert.match(ui, /Promise\.resolve\(api\.renameTab\(t\.id, want\)\)/);
});

test('Quick Launch pills rename by double-click, right-click or hover pencil without breaking click/drag', () => {
  assert.match(ui, /b\.addEventListener\("dblclick"/);
  assert.match(ui, /b\.addEventListener\("contextmenu"/);
  assert.match(ui, /"tp-ws-dock-edit", "✎"/);
  assert.match(ui, /openPanelSettings\(\{ tabId: null, key: q\.key, fromQuickLaunch: true \}\)/);
  assert.match(ui, /if \(e && e\.detail > 1\) return;/);
  assert.match(ui, /closest\("\.tp-ws-dock-remove, \.tp-ws-dock-edit"\)/);
  assert.match(css, /\.tp-ws-dock-pill:hover \.tp-ws-dock-edit/);
});
