'use strict';
const path = require('node:path');
const fs = require('node:fs/promises');
const ORIGIN = 'https://winningedge24.github.io';
const PREFIX = '/tsc-tools/';
const DIRS = new Set(["assets","backtest","calculator","dashboard","dojo","earnings","games","help","journal","meme-coins","meme-screener","news","settings","studies","trading-class"]);
const MIME = {
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.json':'application/json','.svg':'image/svg+xml','.png':'image/png',
  '.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif',
  '.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf',
  '.ico':'image/x-icon','.csv':'text/csv; charset=utf-8','.txt':'text/plain; charset=utf-8',
  '.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.wasm':'application/wasm',
  '.avif':'image/avif','.pdf':'application/pdf'
};
function resolveAsset(root, raw) {
  const u = new URL(raw);
  if (u.origin !== ORIGIN || !u.pathname.startsWith(PREFIX)) return null;
  let relative;
  try { relative = decodeURIComponent(u.pathname.slice(PREFIX.length)); } catch { return { denied:true }; }
  if (relative.includes('\\') || relative.includes(':') || relative.includes('\0') ||
      relative.split('/').some(s => s === '..' || s === '.' || s.startsWith('.'))) return { denied:true };
  if (!relative || relative.endsWith('/')) relative += 'index.html';
  const parts = relative.split('/');
  if ((parts.length === 1 && relative !== 'index.html') || (parts.length > 1 && !DIRS.has(parts[0]))) return { denied:true };
  const file = path.resolve(root, relative);
  if (!file.startsWith(path.resolve(root) + path.sep)) return { denied:true };
  const type = MIME[path.extname(file).toLowerCase()];
  if (!type) return { denied:true };
  return { file, type, relative, live: /^(earnings|news|meme-coins|meme-screener)\/data\//.test(relative) && /\.json$/i.test(relative) };
}
// Deliver desktop sizing before the first layout, including on sidebar navigation.
function desktopDocument(html, css) {
  // Mark the document as TradePortal desktop and paint the obsidian background
  // before any stylesheet or inline theme script runs, so sidebar navigation
  // never flashes the legacy colours.
  return html.replace(/<html\b[^>]*>/i, tag => {
    if (/\sclass\s*=/i.test(tag)) {
      tag = tag.replace(/(\sclass\s*=\s*["'])/i, '$1tsc-desktop tp-desktop ');
    } else {
      tag = tag.slice(0, -1) + ' class="tsc-desktop tp-desktop">';
    }
    return tag + '<style id="tsc-desktop-first">html{background:#070812!important;color-scheme:dark}</style>';
  }).replace(/<\/head>/i, () => '<script src="/tsc-tools/assets/tsc-credits.js?v=1"></script><link rel="stylesheet" href="/tsc-tools/assets/rift.css?v=1"><script defer src="/tsc-tools/assets/rift.js?v=1"></script><style id="tsc-workspace">' + css + '</style></head>');
}

const configured = new WeakSet();
function installBundle(ses, root, desktopCSS) {
  if (configured.has(ses)) return;
  ses.protocol.handle('https', async req => {
    const route = resolveAsset(root, req.url);
    // Let Chromium follow navigation redirects so the address, origin, and
    // callback fragment change together during Discord sign-in.
    const network = () => ses.fetch(req, {
      bypassCustomProtocolHandlers: true,
      redirect: req.mode === 'navigate' || req.destination === 'document' || req.headers.get('sec-fetch-mode') === 'navigate' ? 'manual' : req.redirect
    });
    if (!route) return network();
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null,{status:405});
    if (route.denied) return new Response(null,{status:403});
    if (route.live) {
      try { const res = await network(); if (res.ok) return res; } catch {}
    }
    try {
      let bytes = await fs.readFile(route.file);
      if (route.type === MIME['.html'] && desktopCSS) {
        bytes = desktopDocument(bytes.toString('utf8'), desktopCSS);
      }
      return new Response(req.method === 'HEAD' ? null : bytes, {headers:{'Content-Type':route.type,
        'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','X-TSC-Desktop-Bundle':'1'}});
    } catch { return new Response(null,{status:404}); }
  });
  configured.add(ses);
}
module.exports = { resolveAsset, installBundle, desktopDocument, MIME };
