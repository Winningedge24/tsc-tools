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

test('Market Heatmap uses the dark TradingView Stock Heatmap with no Finviz link', () => {
  const js = read('assets/dashboard-heatmap.js');
  const css = read('assets/dashboard-heatmap.css');
  assert.match(js, /Market Heatmap/);
  assert.doesNotMatch(js, /tsc-heatmap-sub/, 'subtitle line removed for a compact single-row header');
  assert.match(js, /https:\/\/s3\.tradingview\.com\/external-embedding\/embed-widget-stock-heatmap\.js/);
  assert.match(js, /colorTheme: "dark"/);
  assert.match(js, /dataSource: "SPX500"/);
  assert.match(js, /grouping: "sector"/);
  assert.match(js, /blockSize: "market_cap_basic"/);
  assert.match(js, /blockColor: "change"/);
  assert.match(js, /isDataSetEnabled: false/);
  assert.match(js, /hasTopBar: false/);
  // The Open Finviz link is removed completely (JS + CSS).
  assert.doesNotMatch(js, /finviz/i);
  assert.doesNotMatch(css, /finviz/i);
  assert.match(js, /isZoomEnabled: true/);
  // View-only iframe: scripts run (render, hover, zoom, pan) but no popups or top navigation.
  assert.match(js, /frame\.setAttribute\("sandbox", "allow-scripts allow-same-origin"\)/);
  assert.doesNotMatch(js, /allow-popups|allow-top-navigation/);
  // Dark obsidian container + frame, and no white / light backgrounds anywhere in the card styles.
  assert.match(css, /\.tsc-heatmap-frame \{[^}]*background: #0d0f1e;/);
  assert.match(css, /\.tsc-heatmap \{[^}]*background: #0d0f1e;/);
  // No inner box: the frame has no border or padding, so the heatmap is edge to edge.
  assert.match(css, /\.tsc-heatmap-frame \{[^}]*border: 0;/);
  assert.match(css, /\.tsc-heatmap \{[^}]*padding: 0;/);
  assert.doesNotMatch(css, /background[^;]*:\s*(#fff\b|#ffffff\b|white\b|#f[0-9a-f]{5}\b|#f[0-9a-f]{2}\b)/i);
  assert.match(css, /height: 470px/);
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
  const intro = mk('div'); intro.className = 'page-intro';
  const hub = mk('div'); hub.className = 'hub-grid';
  const foot = mk('footer'); foot.className = 'page-foot';
  dash.appendChild(intro); dash.appendChild(hub); dash.appendChild(foot);
  body.appendChild(dash); rootEl.appendChild(body);
  const document = {
    documentElement: rootEl, body, readyState: 'complete',
    createElement: mk,
    getElementById: id => all.find(n => n.id === id) || null,
    addEventListener() {}
  };
  return { document, dash, foot, intro };
}

function run(desktop) {
  const dom = fakeDom(desktop);
  const ctx = { document: dom.document, window: {} };
  vm.runInNewContext(read('assets/dashboard-heatmap.js'), ctx);
  return dom;
}

test('web dashboard: heatmap card sits directly under the page intro, with the widget iframe', () => {
  const { dash, intro } = run(false);
  const sec = dash.children.find(c => c.id === 'tsc-market-heatmap');
  assert.ok(sec, 'heatmap section added to #dashboard');
  assert.equal(intro.nextSibling, sec);
  const frame = sec.querySelector('iframe');
  assert.ok(frame);
  assert.match(frame.srcdoc, /embed-widget-stock-heatmap\.js/);
  assert.match(frame.srcdoc, /"colorTheme":"dark"/);
  assert.match(frame.srcdoc, /"hasTopBar":false/);
  assert.match(frame.srcdoc, /background:#0d0f1e/);
  assert.equal(sec.querySelector('a'), null, 'no Finviz link rendered');
  assert.equal(sec.querySelector('.tsc-heatmap-head').children.length, 1, 'header is the Market Heatmap title only');
  assert.equal(frame.attrs.sandbox, 'allow-scripts allow-same-origin');
});

test('desktop dashboard: heatmap card waits for, then sits directly under, the price chart card', () => {
  const dom = fakeDom(true);
  let cb = null;
  const MO = class { constructor(fn) { cb = fn; } observe() {} disconnect() { cb = null; } };
  const ctx = { document: dom.document, window: { MutationObserver: MO }, MutationObserver: MO };
  vm.runInNewContext(read('assets/dashboard-heatmap.js'), ctx);
  assert.equal(dom.document.getElementById('tsc-market-heatmap'), null);
  assert.equal(typeof cb, 'function', 'waits for the desktop dashboard');
  // tradeportal-desktop.js: .tp-cc-dash > .tp-cc-grid > .tp-cc-left > [platforms, chartcard, bottom]
  const mk = (cls) => { const n = dom.document.createElement(cls.split(' ').pop()); n.className = cls; return n; };
  const cc = mk('tp-cc-dash');
  const grid = mk('tp-cc-grid');
  const left = mk('tp-cc-left');
  const platforms = mk('tp-cc-card tp-cc-platforms');
  const chart = mk('tp-cc-card tp-cc-chartcard');
  const bottom = mk('tp-cc-bottom');
  left.appendChild(platforms); left.appendChild(chart); left.appendChild(bottom);
  grid.appendChild(left); cc.appendChild(grid);
  dom.dash.insertBefore(cc, dom.dash.firstChild);
  cb();
  const sec = dom.document.getElementById('tsc-market-heatmap');
  assert.ok(sec);
  assert.equal(sec.parentNode, left);
  assert.equal(chart.nextSibling, sec);
  assert.equal(sec.nextSibling, bottom);
  const frame = sec.querySelector('iframe');
  assert.match(frame.srcdoc, /embed-widget-stock-heatmap\.js/);
  assert.match(frame.srcdoc, /"colorTheme":"dark"/);
  // Later dashboard mutations keep it pinned under the chart without duplicating it.
  left.insertBefore(bottom, sec);
  cb();
  assert.equal(chart.nextSibling, sec);
  assert.equal(left.children.filter(c => c.id === 'tsc-market-heatmap').length, 1);
  assert.equal(sec.querySelector('iframe'), frame, 'iframe is not recreated');
});
