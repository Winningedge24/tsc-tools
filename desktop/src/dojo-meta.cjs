'use strict';
// Bandit's Dojo — YouTube metadata fetcher (main process).
// Accepts ONLY strict HTTPS YouTube video URLs, then builds the fetch URLs itself
// from the extracted 11-char video ID, so the caller can never steer a request
// to another host (no SSRF). No cookies, no auth, no API key.

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const TIMEOUT_MS = 5000;
const MAX_BYTES = 3 * 1024 * 1024; // watch pages are ~1.5 MB today
const MAX_NOTES = 1200;
const MAX_TITLE = 140;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function extractYouTubeId(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  let u;
  try { u = new URL(trimmed); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  let id = null;
  if (host === 'youtu.be') {
    id = (u.pathname.split('/').filter(Boolean)[0] || '').trim();
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/').filter(Boolean);
    if (u.pathname === '/watch' || parts[0] === 'watch') {
      id = (u.searchParams.get('v') || '').trim();
    } else if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'v') {
      id = (parts[1] || '').trim();
    }
  }
  return id && YT_ID_RE.test(id) ? id : null;
}

function safeCodePoint(n) {
  try { return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; } catch { return ''; }
}

function decodeEntities(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function formatDuration(seconds) {
  const total = Math.floor(Number(seconds));
  if (!Number.isFinite(total) || total <= 0) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? h + ':' + String(m).padStart(2, '0') + ':' + ss : m + ':' + ss;
}

function parseIsoDuration(raw) {
  if (typeof raw !== 'string') return 0;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(raw.trim());
  if (!m) return 0;
  return (Number(m[1] || 0) * 86400) + (Number(m[2] || 0) * 3600) + (Number(m[3] || 0) * 60) + Number(m[4] || 0);
}

function trimNotes(text, max = MAX_NOTES) {
  const s = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (s.length <= max) return s;
  let cut = s.slice(0, max - 1);
  const br = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'));
  if (br > max * 0.6) cut = cut.slice(0, br);
  return cut.replace(/[\s.,;:!-]+$/, '') + '…';
}

function clampTitle(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > MAX_TITLE ? s.slice(0, MAX_TITLE - 1).trimEnd() + '…' : s;
}

// Finds "<marker> = {" and returns the balanced JSON object text (string-aware).
function extractJsonAfter(html, markerRe) {
  const m = markerRe.exec(html);
  if (!m) return null;
  const start = m.index + m[0].length - 1;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  return null;
}

function escapeRe(s) {
  return s.replace(/[.*+?^$()|[\]\\:]/g, '\\$&').split('{').join('\\{').split('}').join('\\}');
}

function metaContent(html, attr, name) {
  const re = new RegExp('<meta[^>]+' + attr + '=["\']' + escapeRe(name) + '["\'][^>]*>', 'i');
  const tag = re.exec(html);
  if (!tag) return '';
  const c = /content=(?:"([^"]*)"|'([^']*)')/i.exec(tag[0]);
  return c ? decodeEntities(c[1] !== undefined ? c[1] : c[2]) : '';
}

// Parses a YouTube watch page. Returns { title, notes, durationSeconds }.
function parseWatchHtml(html) {
  const out = { title: '', notes: '', durationSeconds: 0 };
  if (typeof html !== 'string' || !html) return out;
  const json = extractJsonAfter(html, /(?:var\s+)?ytInitialPlayerResponse\s*=\s*\{/);
  if (json) {
    try {
      const details = (JSON.parse(json) || {}).videoDetails;
      if (details && typeof details === 'object') {
        if (typeof details.title === 'string') out.title = details.title;
        if (typeof details.shortDescription === 'string') out.notes = details.shortDescription;
        if (details.lengthSeconds !== undefined) out.durationSeconds = Number(details.lengthSeconds) || 0;
      }
    } catch { /* fall through to meta tags */ }
  }
  if (!out.title) out.title = metaContent(html, 'property', 'og:title');
  if (!out.notes) out.notes = metaContent(html, 'property', 'og:description') || metaContent(html, 'name', 'description');
  if (!out.durationSeconds) out.durationSeconds = parseIsoDuration(metaContent(html, 'itemprop', 'duration'));
  return out;
}

async function readCapped(res, maxBytes) {
  const declared = Number(res.headers && res.headers.get && res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new Error('response too large');
  if (!res.body || typeof res.body.getReader !== 'function') {
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('response too large');
    return text;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { try { await reader.cancel(); } catch {} throw new Error('response too large'); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fetchText(url, { fetchImpl, timeoutMs, maxBytes, accept }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      credentials: 'omit',
      signal: controller.signal,
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: accept }
    });
    if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status));
    if (res.url) {
      const host = new URL(res.url).hostname.toLowerCase();
      if (!(host === 'youtube.com' || host.endsWith('.youtube.com'))) throw new Error('unexpected redirect');
    }
    return await readCapped(res, maxBytes);
  } finally {
    clearTimeout(timer);
  }
}

function createDojoMetaFetcher(options = {}) {
  const fetchImpl = options.fetchImpl || ((...args) => globalThis.fetch(...args));
  const timeoutMs = options.timeoutMs || TIMEOUT_MS;
  const maxBytes = options.maxBytes || MAX_BYTES;
  const cache = new Map();

  async function fetchMeta(rawUrl) {
    const id = extractYouTubeId(rawUrl);
    if (!id) return { ok: false, error: 'Enter a valid HTTPS YouTube video link.' };
    const cached = cache.get(id);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.value;

    const watchUrl = 'https://www.youtube.com/watch?v=' + id;
    const oembedUrl = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(watchUrl);
    const [oembedRes, watchRes] = await Promise.allSettled([
      fetchText(oembedUrl, { fetchImpl, timeoutMs, maxBytes: 256 * 1024, accept: 'application/json' }),
      fetchText(watchUrl + '&hl=en', { fetchImpl, timeoutMs, maxBytes, accept: 'text/html' })
    ]);

    let oembed = null;
    if (oembedRes.status === 'fulfilled') {
      try { oembed = JSON.parse(oembedRes.value); } catch { oembed = null; }
    }
    const watch = watchRes.status === 'fulfilled' ? parseWatchHtml(watchRes.value) : { title: '', notes: '', durationSeconds: 0 };

    const title = clampTitle(watch.title || (oembed && typeof oembed.title === 'string' ? oembed.title : ''));
    const notes = trimNotes(watch.notes);
    const duration = formatDuration(watch.durationSeconds);
    let thumbnailUrl = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
    if (oembed && typeof oembed.thumbnail_url === 'string' && /^https:\/\/i\.ytimg\.com\//.test(oembed.thumbnail_url)) {
      thumbnailUrl = oembed.thumbnail_url;
    }
    const authorName = oembed && typeof oembed.author_name === 'string' ? oembed.author_name.slice(0, 120) : '';

    if (!title) {
      return { ok: false, youtubeId: id, error: 'Could not load video details from YouTube.' };
    }
    const value = {
      ok: true,
      youtubeId: id,
      title,
      notes,
      duration,
      thumbnailUrl,
      authorName,
      source: watchRes.status === 'fulfilled' && watch.title ? 'watch' : 'oembed'
    };
    cache.set(id, { at: Date.now(), value });
    return value;
  }

  return { fetchMeta };
}

let shared = null;
function fetchDojoMeta(url) {
  if (!shared) shared = createDojoMetaFetcher();
  return shared.fetchMeta(url);
}

module.exports = {
  extractYouTubeId,
  parseWatchHtml,
  formatDuration,
  parseIsoDuration,
  trimNotes,
  decodeEntities,
  createDojoMetaFetcher,
  fetchDojoMeta
};
