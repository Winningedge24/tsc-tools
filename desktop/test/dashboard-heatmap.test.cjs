'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

test('Dashboard page loads the Market Heatmap assets', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="stylesheet" href="assets\/dashboard-heatmap\.css\?v=\d+">/);
  assert.match(html, /<script defer src="assets\/dashboard-heatmap\.js\?v=\d+"><\/script>/);
  assert.match(html, /id="dashboard"/);
});

test('Market Heatmap uses the dark TradingView Stock Heatmap and a dark Open Finviz link', () => {
  const js = read('assets/dashboard-heatmap.js');
  const css = read('assets/dashboard-heatmap.css');
  assert.match(js, /Market Heatmap/);
  assert.match(js, /Live sector performance \\u00b7 TradingView/);
  assert.match(js, /https:\/\/s3\.tradingview\.com\/external-embedding\/embed-widget-stock-heatmap\.js/);
  assert.match(js, /colorTheme: "dark"/);
  assert.match(js, /dataSource: "SPX500"/);
  assert.match(js, /grouping: "sector"/);
  assert.match(js, /blockSize: "market_cap_basic"/);
  assert.match(js, /blockColor: "change"/);
  assert.match(js, /isDataSetEnabled: true/);
  assert.match(js, /hasTopBar: true/);
  assert.match(js, /https:\/\/finviz\.com\/map\?t=sec_all/);
  assert.match(js, /link\.target = "_blank"/);
  assert.match(js, /link\.rel = "noopener noreferrer"/);
  assert.match(js, /Open Finviz \\u2197/);
  // Dark obsidian container + frame, and no white / light backgrounds anywhere in the card styles.
  assert.match(css, /\.tsc-heatmap-frame \{[^}]*background: #0d0f1e;/);
  assert.match(css, /\.tsc-heatmap \{[^}]*linear-gradient\(180deg, #101325, #0d0f1e\)/);
  assert.match(css, /\.tsc-heatmap a\.tsc-heatmap-finviz \{[^}]*background: #13172d;/);
  assert.doesNotMatch(css, /background[^;]*:\s*(#fff\b|#ffffff\b|white\b|#f[0-9a-f]{5}\b|#f[0-9a-f]{2}\b)/i);
  assert.match(css, /height: 560px/);
});

// Minimal DOM stand-in that is enough to run the heatmap script end to end.
function fakeDom(desktop) {
  const all = [];
  function mk(tag) {
    const node = {
      tagName: tag.toUpperCase(), children: [], parentNode: null, attrs: {}, className: '', id: '', textContent: '',
      get firstChild() { return this.children[0] || null; },
      get lastElementChild() { return this.children[this.children.length - 1] || null; },
      get nextSibling() {
        if (!this.parentNode) return null;
        const i = this.parentNode.children.indexOf(this);
        return this.parentNode.children[i + 1] || null;
      },
      appendChild(c) { if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1); c.parentNode = this; this.children.push(c); return c; },
      insertBefore(c, ref) {
        if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1);
        c.parentNode = this;
        const i = ref ? this.children.indexOf(ref) : -1;
        if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
        return c;
      },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      matches(sel) {
        return sel.split(',').map(s => s.trim()).some(s => {
          const m = s.match(/^(?:(\w+))?(?:\.([\w-]+))?(?:#([\w-]+))?$/);
          if (!m) return false;
          if (m[1] && this.tagName !== m[1].toUpperCase()) return false;
          if (m[2] && !this.className.split(/\s+/).includes(m[2])) return false;
          if (m[3] && this.id !== m[3]) return false;
          return true;
        });
      },
      querySelector(sel) {
        const parts = sel.replace(':scope > ', '').trim().split(/\s+/);
        const last = parts[parts.length - 1];
        const stack = [...this.children];
        while (stack.length) {
          const n = stack.shift();
          if (n.matches(last)) return n;
          stack.push(...n.children);
        }
        return null;
      }
    };
    all.push(node);
    return node;
  }
  const classes = new Set(desktop ? ['tsc-desktop', 'tp-desktop'] : []);
  const rootEl = mk('html');
  rootEl.classList = { contains: c => classes.has(c) };
  const body = mk('body');
  body.getAttribute = k => (k === 'data-page' ? 'home' : null);
  const dash = mk('div'); dash.id = 'dashboard';
  const hub = mk('div'); hub.className = 'hub-grid';
  const foot = mk('footer'); foot.className = 'page-foot';
  dash.appendChild(hub); dash.appendChild(foot);
  body.appendChild(dash); rootEl.appendChild(body);
  const document = {
    documentElement: rootEl, body, readyState: 'complete',
    createElement: mk,
    getElementById: id => all.find(n => n.id === id) || null,
    addEventListener() {}
  };
  return { document, dash, foot };
}

function run(desktop) {
  const dom = fakeDom(desktop);
  const ctx = { document: dom.document, window: {} };
  vm.runInNewContext(read('assets/dashboard-heatmap.js'), ctx);
  return dom;
}

test('web dashboard: heatmap card sits at the bottom, just before the footer, with the widget iframe', () => {
  const { dash, foot } = run(false);
  const sec = dash.children.find(c => c.id === 'tsc-market-heatmap');
  assert.ok(sec, 'heatmap section added to #dashboard');
  assert.equal(sec.nextSibling, foot);
  const frame = sec.querySelector('iframe');
  assert.ok(frame);
  assert.match(frame.srcdoc, /embed-widget-stock-heatmap\.js/);
  assert.match(frame.srcdoc, /"colorTheme":"dark"/);
  assert.match(frame.srcdoc, /background:#0d0f1e/);
  const link = sec.querySelector('a');
  assert.equal(link.href, 'https://finviz.com/map?t=sec_all');
});

test('desktop dashboard: heatmap card waits for, then lands at the end of, the Command-Center dashboard', () => {
  const dom = fakeDom(true);
  let cb = null;
  const MO = class { constructor(fn) { cb = fn; } observe() {} disconnect() { cb = null; } };
  const ctx = { document: dom.document, window: { MutationObserver: MO }, MutationObserver: MO };
  vm.runInNewContext(read('assets/dashboard-heatmap.js'), ctx);
  assert.equal(dom.document.getElementById('tsc-market-heatmap'), null);
  assert.equal(typeof cb, 'function', 'waits for the desktop dashboard');
  // tradeportal-desktop.js builds .tp-cc-dash and inserts it first in #dashboard.
  const cc = dom.document.createElement('div'); cc.className = 'tp-cc-dash';
  const grid = dom.document.createElement('div'); grid.className = 'tp-cc-grid';
  cc.appendChild(grid);
  dom.dash.insertBefore(cc, dom.dash.firstChild);
  cb();
  const sec = dom.document.getElementById('tsc-market-heatmap');
  assert.ok(sec);
  assert.equal(sec.parentNode, cc);
  assert.equal(cc.lastElementChild, sec);
  assert.equal(cb, null, 'observer disconnected once placed');
  const frame = sec.querySelector('iframe');
  assert.match(frame.srcdoc, /embed-widget-stock-heatmap\.js/);
  assert.match(frame.srcdoc, /"colorTheme":"dark"/);
});
