'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

function api() {
  const sandbox = { window: {}, document: { documentElement: { classList: { add() {} } }, readyState: 'loading', addEventListener() {} }, navigator: {}, Intl };
  vm.runInNewContext(read('assets/tradeportal-desktop.js'), sandbox);
  return sandbox.window.TPDesktop;
}

test('FOMC day shows the FOMC warning with the decision time in PT', () => {
  const a = api().todayMacroAlert(new Date('2027-01-27T17:00:00Z')); // 9:00 AM PT
  assert.equal(a.kind, 'fomc');
  assert.equal(a.text, 'Important: FOMC meeting. Trade with caution today \u00b7 FOMC meeting time: 11:00 AM PT');
});

test('FOMC alert stays for the whole PT day, including after the decision', () => {
  const tp = api();
  assert.equal(tp.todayMacroAlert(new Date('2027-01-27T23:30:00Z')).kind, 'fomc'); // 3:30 PM PT
  assert.equal(tp.todayMacroAlert(new Date('2027-03-17T18:00:00Z')).time, '11:00 AM PT'); // PDT
});

test('other high-impact events use the generic wording and 5:30 AM PT release time', () => {
  const tp = api();
  assert.equal(tp.todayMacroAlert(new Date('2027-01-13T15:00:00Z')).text, 'Important: CPI Inflation Report. Trade with caution today \u00b7 Time: 5:30 AM PT');
  assert.equal(tp.todayMacroAlert(new Date('2027-01-08T15:00:00Z')).kind, 'nfp');
  assert.equal(tp.todayMacroAlert(new Date('2027-01-14T15:00:00Z')).kind, 'ppi');
  assert.equal(tp.todayMacroAlert(new Date('2026-12-23T18:00:00Z')).kind, 'pce');
  assert.equal(tp.todayMacroAlert(new Date('2026-12-30T18:00:00Z')).text, 'Important: FOMC minutes. Trade with caution today \u00b7 Time: 11:00 AM PT');
});

test('FOMC takes priority when it shares a day with another high-impact event', () => {
  const sched = [
    { utc: '2027-06-09T12:30:00Z', name: 'CPI Inflation Report', impact: 'High' },
    { utc: '2027-06-09T18:00:00Z', name: 'FOMC Rate Decision', impact: 'High' }
  ];
  const a = api().todayMacroAlert(new Date('2027-06-09T14:00:00Z'), sched);
  assert.equal(a.kind, 'fomc');
});

test('pill is hidden when no major event is scheduled today (PT), and medium events never trigger it', () => {
  const tp = api();
  assert.equal(tp.todayMacroAlert(new Date('2026-12-18T20:00:00Z')), null); // Fri Dec 18, 2026
  assert.equal(tp.todayMacroAlert(new Date('2026-12-24T18:00:00Z')), null); // jobless claims (Med)
  // 2027-01-27 06:00 UTC is still Jan 26 in PT -> no alert yet
  assert.equal(tp.todayMacroAlert(new Date('2027-01-27T06:00:00Z')), null);
  // 2027-01-28 07:00 UTC is still Jan 27 in PT -> FOMC alert still shown
  assert.equal(tp.todayMacroAlert(new Date('2027-01-28T07:00:00Z')).kind, 'fomc');
});

test('bundled macro schedule matches official agency dates', () => {
  const s = api().macroSchedule;
  const has = (utc, name) => s.some(e => e.utc === utc && e.name === name);
  assert.ok(has('2027-02-11T13:30:00Z', 'CPI Inflation Report'), 'BLS CPI Feb 11, 2027');
  assert.ok(has('2027-01-28T13:30:00Z', 'Core PCE Price Index'), 'BEA PCE Jan 28, 2027');
  assert.ok(has('2027-06-09T18:00:00Z', 'FOMC Rate Decision'), 'Fed June 8-9, 2027');
  assert.ok(has('2027-11-17T19:00:00Z', 'FOMC Rate Decision'), 'Fed Nov 16-17, 2027');
  assert.ok(!s.some(e => e.utc.startsWith('2027-02-10') && /CPI/.test(e.name)));
});

test('dashboard Economic Calendar still lists upcoming events from the shared schedule', () => {
  const list = api().upcomingMacroEvents(new Date('2026-12-18T20:00:00Z'));
  assert.ok(list.length >= 4);
  assert.equal(list[0].name, 'Core PCE Price Index');
});

test('sidebar labels and top-bar alert pill are wired in the desktop-only skin', () => {
  const src = read('assets/tradeportal-desktop.js');
  assert.match(src, /b\.appendChild\(el\("span", "", "Live Trading"\)\)/);
  assert.match(src, /n\.nodeValue = "Earnings Calendar"/);
  assert.match(src, /tools\.appendChild\(mktPill\);[\s\S]*tools\.appendChild\(alertPill\);/);
  assert.match(src, /alertPill\.hidden = true/);
  assert.match(src, /querySelector\("\.tp-cc-cal"\)/);
  // shared web nav keeps its original label (desktop override only)
  assert.match(read('assets/site-nav.js'), /earnings\.textContent = "Earnings"/);
  const css = read('desktop/ui/workspace.css');
  const block = css.slice(css.indexOf('.tp-macro-alert {'), css.indexOf('.tp-macro-alert {') + 500);
  assert.match(block, /#1c140a/);
  assert.match(block, /rgba\(251, 191, 36, \.45\)/);
  assert.doesNotMatch(block, /background:\s*(#fff|#ffffff|white)/i);
});
