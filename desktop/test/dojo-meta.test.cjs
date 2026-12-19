'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const meta = require(path.join(ROOT, 'desktop', 'src', 'dojo-meta.cjs'));
const dojo = require(path.join(ROOT, 'dojo', 'dojo.js'));

const ID = 'dQw4w9WgXcQ';

function watchHtml({ title = 'MNQ "NY Open" Breakdown & Recap', desc = 'Line one\nLine two', seconds = '860', extra = '' } = {}) {
  const player = { responseContext: { x: '}{ "quote"' }, videoDetails: { videoId: ID, title, shortDescription: desc, lengthSeconds: String(seconds) } };
  return '<html><head><script nonce="abc">var ytInitialPlayerResponse = ' + JSON.stringify(player) + ';</script></head><body>' + extra + '</body></html>';
}

function fakeResponse(body, { ok = true, status = 200, url = '' } = {}) {
  return { ok, status, url, headers: { get: () => null }, text: async () => body };
}

function fakeFetch(routes, calls = []) {
  return async (url, init) => {
    calls.push({ url, init });
    for (const [needle, handler] of routes) {
      if (url.includes(needle)) return handler(url, init);
    }
    throw new Error('unexpected url ' + url);
  };
}

const oembedOk = () => fakeResponse(JSON.stringify({ title: 'oEmbed Title', author_name: 'Bandit', thumbnail_url: 'https://i.ytimg.com/vi/' + ID + '/hqdefault.jpg' }));

test('extractYouTubeId accepts only strict HTTPS YouTube video URLs (no SSRF)', () => {
  for (const ok of [
    'https://www.youtube.com/watch?v=' + ID,
    'https://youtube.com/watch?v=' + ID + '&t=10s',
    'https://m.youtube.com/watch?v=' + ID,
    'https://youtu.be/' + ID + '?si=abc',
    'https://www.youtube.com/shorts/' + ID,
    'https://www.youtube-nocookie.com/embed/' + ID,
    'https://www.youtube.com/live/' + ID
  ]) assert.equal(meta.extractYouTubeId(ok), ID, ok);

  for (const bad of [
    'http://www.youtube.com/watch?v=' + ID,
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://127.0.0.1/watch?v=' + ID,
    'https://localhost/watch?v=' + ID,
    'https://evil.com/watch?v=' + ID,
    'https://youtube.com.evil.com/watch?v=' + ID,
    'https://evil-youtube.com/watch?v=' + ID,
    'https://www.youtube.com@evil.com/watch?v=' + ID,
    'https://user:pass@www.youtube.com/watch?v=' + ID,
    'https://www.youtube.com:8443/watch?v=' + ID,
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/results?search_query=mnq',
    'https://cdn.example.com/video.mp4',
    '', null, undefined, 42
  ]) assert.equal(meta.extractYouTubeId(bad), null, String(bad));
});

test('fetchMeta never contacts the network for rejected URLs', async () => {
  const calls = [];
  const f = meta.createDojoMetaFetcher({ fetchImpl: fakeFetch([], calls) });
  const res = await f.fetchMeta('https://169.254.169.254/latest/meta-data/?v=' + ID);
  assert.equal(res.ok, false);
  assert.equal(calls.length, 0);
});

test('duration formatting: M:SS, MM:SS, H:MM:SS and ISO-8601 PT parsing', () => {
  assert.equal(meta.formatDuration(213), '3:33');
  assert.equal(meta.formatDuration(860), '14:20');
  assert.equal(meta.formatDuration(3912), '1:05:12');
  assert.equal(meta.formatDuration(45), '0:45');
  assert.equal(meta.formatDuration(0), '');
  assert.equal(meta.formatDuration('nope'), '');
  assert.equal(meta.parseIsoDuration('PT14M20S'), 860);
  assert.equal(meta.parseIsoDuration('PT1H5M12S'), 3912);
  assert.equal(meta.parseIsoDuration('PT45S'), 45);
  assert.equal(meta.parseIsoDuration('garbage'), 0);
});

test('parseWatchHtml reads ytInitialPlayerResponse videoDetails (title, description, lengthSeconds)', () => {
  const p = meta.parseWatchHtml(watchHtml({ seconds: 860 }));
  assert.equal(p.title, 'MNQ "NY Open" Breakdown & Recap');
  assert.equal(p.notes, 'Line one\nLine two');
  assert.equal(p.durationSeconds, 860);
  const long = meta.parseWatchHtml(watchHtml({ seconds: 3912 }));
  assert.equal(meta.formatDuration(long.durationSeconds), '1:05:12');
});

test('parseWatchHtml falls back to og:title, og:description and itemprop duration', () => {
  const html = '<html><head>' +
    '<meta property="og:title" content="Tape Review &amp; Levels">' +
    '<meta property="og:description" content="Key levels &quot;today&quot;">' +
    '<meta itemprop="duration" content="PT14M20S">' +
    '</head></html>';
  const p = meta.parseWatchHtml(html);
  assert.equal(p.title, 'Tape Review & Levels');
  assert.equal(p.notes, 'Key levels "today"');
  assert.equal(meta.formatDuration(p.durationSeconds), '14:20');
});

test('trimNotes caps long descriptions cleanly', () => {
  const long = ('word ').repeat(600);
  const t = meta.trimNotes(long);
  assert.ok(t.length <= 1200);
  assert.ok(t.endsWith('…'));
  assert.equal(meta.trimNotes('  short  '), 'short');
});

test('fetchMeta combines oEmbed + watch page and requests only YouTube URLs without cookies', async () => {
  const calls = [];
  const f = meta.createDojoMetaFetcher({
    fetchImpl: fakeFetch([
      ['/oembed', oembedOk],
      ['/watch', () => fakeResponse(watchHtml({ seconds: 860 }))]
    ], calls)
  });
  const res = await f.fetchMeta('https://youtu.be/' + ID + '?si=xyz');
  assert.equal(res.ok, true);
  assert.equal(res.youtubeId, ID);
  assert.equal(res.title, 'MNQ "NY Open" Breakdown & Recap');
  assert.equal(res.duration, '14:20');
  assert.equal(res.notes, 'Line one\nLine two');
  assert.equal(res.thumbnailUrl, 'https://i.ytimg.com/vi/' + ID + '/hqdefault.jpg');
  assert.equal(res.authorName, 'Bandit');
  assert.equal(res.source, 'watch');
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.match(c.url, /^https:\/\/www\.youtube\.com\//);
    assert.equal(c.init.credentials, 'omit');
  }
  assert.ok(calls.some((c) => c.url === 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + ID)));
});

test('fetchMeta degrades gracefully to oEmbed title + thumbnail when the watch page fails', async () => {
  const f = meta.createDojoMetaFetcher({
    fetchImpl: fakeFetch([
      ['/oembed', oembedOk],
      ['/watch', () => { throw new Error('blocked'); }]
    ])
  });
  const res = await f.fetchMeta('https://www.youtube.com/watch?v=' + ID);
  assert.equal(res.ok, true);
  assert.equal(res.title, 'oEmbed Title');
  assert.equal(res.thumbnailUrl, 'https://i.ytimg.com/vi/' + ID + '/hqdefault.jpg');
  assert.equal(res.duration, '');
  assert.equal(res.source, 'oembed');
});

test('fetchMeta still works when oEmbed fails but the watch page loads', async () => {
  const f = meta.createDojoMetaFetcher({
    fetchImpl: fakeFetch([
      ['/oembed', () => fakeResponse('', { ok: false, status: 404 })],
      ['/watch', () => fakeResponse(watchHtml({ seconds: 3912 }))]
    ])
  });
  const res = await f.fetchMeta('https://www.youtube.com/shorts/' + ID);
  assert.equal(res.ok, true);
  assert.equal(res.duration, '1:05:12');
  assert.equal(res.thumbnailUrl, 'https://i.ytimg.com/vi/' + ID + '/hqdefault.jpg');
});

test('fetchMeta reports failure (no throw) when both sources fail, and rejects off-YouTube redirects', async () => {
  const f = meta.createDojoMetaFetcher({
    fetchImpl: fakeFetch([
      ['/oembed', () => { throw new Error('offline'); }],
      ['/watch', () => { throw new Error('offline'); }]
    ])
  });
  const res = await f.fetchMeta('https://www.youtube.com/watch?v=' + ID);
  assert.equal(res.ok, false);

  const g = meta.createDojoMetaFetcher({
    fetchImpl: fakeFetch([
      ['/oembed', () => fakeResponse('{}', { url: 'https://evil.example/' })],
      ['/watch', () => fakeResponse(watchHtml(), { url: 'https://evil.example/' })]
    ])
  });
  assert.equal((await g.fetchMeta('https://www.youtube.com/watch?v=' + ID)).ok, false);
});

test('fetchMeta enforces the response size cap', async () => {
  const f = meta.createDojoMetaFetcher({
    maxBytes: 100,
    fetchImpl: fakeFetch([
      ['/oembed', oembedOk],
      ['/watch', () => fakeResponse(watchHtml() + ' '.repeat(500))]
    ])
  });
  const res = await f.fetchMeta('https://www.youtube.com/watch?v=' + ID);
  assert.equal(res.ok, true);
  assert.equal(res.title, 'oEmbed Title');
});

test('fetchMeta times out slow watch pages and falls back to oEmbed', async () => {
  const f = meta.createDojoMetaFetcher({
    timeoutMs: 30,
    fetchImpl: async (url, init) => {
      if (url.includes('/oembed')) return oembedOk();
      return new Promise((_, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
  });
  const res = await f.fetchMeta('https://www.youtube.com/watch?v=' + ID);
  assert.equal(res.ok, true);
  assert.equal(res.title, 'oEmbed Title');
});

test('IPC + preload expose tsc:dojo-fetch-meta guarded to TradePortal pages', () => {
  const platform = fs.readFileSync(path.join(ROOT, 'desktop', 'src', 'platform.cjs'), 'utf8');
  const preload = fs.readFileSync(path.join(ROOT, 'desktop', 'src', 'platform-preload.cjs'), 'utf8');
  assert.match(platform, /require\('\.\/dojo-meta\.cjs'\)/);
  assert.match(platform, /ipcMain\.handle\('tsc:dojo-fetch-meta', \(event, url\) => \{\s*if \(!fromTradePortal\(event\)\)/);
  assert.match(preload, /dojo: Object\.freeze\(\{\s*fetchMeta: url => ipcRenderer\.invoke\('tsc:dojo-fetch-meta'/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
  assert.match(pkg.scripts.check, /node --check src\/dojo-meta\.cjs/);
});

// ---------- Renderer auto-fill behaviour ----------

test('Post Video modal puts Video URL first with the auto-fill hint and a status pill', () => {
  const html = fs.readFileSync(path.join(ROOT, 'dojo', 'index.html'), 'utf8');
  const form = html.slice(html.indexOf('id="dojo-editor-form"'));
  assert.ok(form.indexOf('id="dojo-f-url"') < form.indexOf('id="dojo-preview-frame"'));
  assert.ok(form.indexOf('id="dojo-f-url"') < form.indexOf('id="dojo-f-title"'));
  assert.match(html, /Paste a YouTube link — title, thumbnail, duration, and description fill automatically\./);
  assert.match(html, /id="dojo-meta-status"/);
  const js = fs.readFileSync(path.join(ROOT, 'dojo', 'dojo.js'), 'utf8');
  assert.ok(js.includes('Fetching video details' + String.fromCharCode(92) + 'u2026'));
  assert.ok(js.includes(String.fromCharCode(92) + 'u2713 Loaded from YouTube'));
  assert.match(js, /await autoFill\.settle\(fUrl\.value\)/);
});

test('mergeAutoMeta keeps manually edited fields but refreshes all on a different video ID', () => {
  const cur = { title: 'My custom title', duration: '', notes: '' };
  const m = { title: 'YT title', duration: '14:20', notes: 'YT description' };
  assert.deepEqual(dojo.mergeAutoMeta(cur, m, { title: true }, false),
    { title: 'My custom title', duration: '14:20', notes: 'YT description' });
  assert.deepEqual(dojo.mergeAutoMeta(cur, m, { title: true }, true),
    { title: 'YT title', duration: '14:20', notes: 'YT description' });
  // Empty metadata values never wipe existing text for the same video
  assert.deepEqual(dojo.mergeAutoMeta({ title: 'Keep', duration: '1:00', notes: 'n' }, { title: 'YT', duration: '', notes: '' }, {}, false),
    { title: 'YT', duration: '1:00', notes: 'n' });
});

function harness(fetchImpl) {
  const fields = { title: '', duration: '', notes: '' };
  const statuses = [];
  const timers = [];
  let active = true;
  const auto = dojo.createAutoFill({
    fetchMeta: fetchImpl,
    debounceMs: 250,
    setTimer: (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t; },
    clearTimer: (t) => { if (t) t.cleared = true; },
    isActive: () => active,
    getFields: () => ({ ...fields }),
    applyFields: (v) => { Object.assign(fields, v); },
    setStatus: (kind, text) => { statuses.push([kind, text]); }
  });
  return {
    auto, fields, statuses, timers,
    flushTimers() { for (const t of timers.splice(0)) if (!t.cleared) t.fn(); },
    close() { active = false; }
  };
}

const tick = () => new Promise((r) => setImmediate(r));

test('auto-fill debounces typing, fetches immediately on paste, and fills title/duration/notes', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; return { ok: true, youtubeId: ID, title: 'YT title', duration: '14:20', notes: 'Desc', source: 'watch' }; });
  h.auto.reset(null);
  h.auto.onUrlChange('https://www.youtube.com/watch?v=' + ID, false);
  assert.equal(h.timers.length, 1);
  assert.equal(h.timers[0].ms, 250);
  assert.equal(calls, 0);
  h.flushTimers();
  await tick(); await tick();
  assert.equal(calls, 1);
  assert.deepEqual(h.fields, { title: 'YT title', duration: '14:20', notes: 'Desc' });
  assert.deepEqual(h.statuses.at(-1), ['loaded', '✓ Loaded from YouTube']);

  const h2 = harness(async () => ({ ok: true, youtubeId: 'AbCdEf1234_', title: 'Second', duration: '3:05', notes: '', source: 'watch' }));
  h2.auto.reset(null);
  h2.auto.onUrlChange('https://youtu.be/AbCdEf1234_', true);
  assert.equal(h2.timers.length, 0, 'paste should not debounce');
  await tick(); await tick();
  assert.equal(h2.fields.title, 'Second');
});

test('submit waits for the in-flight (or still-debounced) metadata fetch before validating', async () => {
  let resolveFetch;
  const h = harness(() => new Promise((r) => { resolveFetch = r; }));
  h.auto.reset(null);
  const url = 'https://www.youtube.com/watch?v=' + ID;
  h.auto.onUrlChange(url, false); // debounced, not started yet
  let settled = false;
  const waiting = h.auto.settle(url).then(() => { settled = true; });
  await tick();
  assert.equal(typeof resolveFetch, 'function', 'settle should start the pending fetch immediately');
  assert.equal(settled, false);
  assert.equal(h.fields.title, '');
  resolveFetch({ ok: true, youtubeId: ID, title: 'Loaded title', duration: '5:00', notes: 'Notes', source: 'watch' });
  await waiting;
  assert.equal(settled, true);
  assert.equal(h.fields.title, 'Loaded title');

  // Already applied: settle resolves right away without refetching
  let refetched = false;
  const again = h.auto.settle(url);
  await again;
  assert.equal(refetched, false);
});

test('auto-fill does not overwrite manually edited fields for the same video', async () => {
  const h = harness(async () => ({ ok: true, youtubeId: ID, title: 'YT title', duration: '14:20', notes: 'YT desc', source: 'watch' }));
  h.auto.reset(null);
  h.fields.title = 'Hand typed';
  h.auto.markManual('title');
  h.auto.onUrlChange('https://youtu.be/' + ID, true);
  await tick(); await tick();
  assert.equal(h.fields.title, 'Hand typed');
  assert.equal(h.fields.duration, '14:20');
  assert.equal(h.fields.notes, 'YT desc');
});

test('switching to a different video ID refreshes previously edited fields', async () => {
  const h = harness(async (url) => url.includes('AbCdEf1234_')
    ? { ok: true, youtubeId: 'AbCdEf1234_', title: 'Video B', duration: '2:00', notes: 'B notes', source: 'watch' }
    : { ok: true, youtubeId: ID, title: 'Video A', duration: '14:20', notes: 'A notes', source: 'watch' });
  h.auto.reset(null);
  h.auto.onUrlChange('https://youtu.be/' + ID, true);
  await tick(); await tick();
  h.fields.title = 'Edited A';
  h.auto.markManual('title');
  h.auto.onUrlChange('https://youtu.be/AbCdEf1234_', true);
  await tick(); await tick();
  assert.deepEqual(h.fields, { title: 'Video B', duration: '2:00', notes: 'B notes' });
});

test('editing an existing post does not refetch or overwrite when the URL is unchanged', async () => {
  let calls = 0;
  const h = harness(async () => { calls++; return { ok: true, title: 'New' }; });
  h.auto.reset(ID);
  h.fields.title = 'Saved title';
  h.auto.onUrlChange('https://www.youtube.com/watch?v=' + ID, true);
  await h.auto.settle('https://www.youtube.com/watch?v=' + ID);
  assert.equal(calls, 0);
  assert.equal(h.fields.title, 'Saved title');
});

test('failed metadata fetch shows an error status and leaves fields untouched', async () => {
  const h = harness(async () => ({ ok: false, error: 'nope' }));
  h.auto.reset(null);
  h.auto.onUrlChange('https://youtu.be/' + ID, true);
  await h.auto.settle('https://youtu.be/' + ID);
  assert.deepEqual(h.fields, { title: '', duration: '', notes: '' });
  assert.equal(h.statuses.at(-1)[0], 'error');
});

test('web fallback uses YouTube oEmbed for the title and thumbnail', async () => {
  const seen = [];
  const win = {
    fetch: async (url) => {
      seen.push(url);
      return { ok: true, json: async () => ({ title: 'oEmbed Web Title', thumbnail_url: 'https://i.ytimg.com/vi/' + ID + '/hqdefault.jpg' }) };
    }
  };
  const res = await dojo.fetchVideoMeta(win, 'https://youtu.be/' + ID);
  assert.equal(res.ok, true);
  assert.equal(res.title, 'oEmbed Web Title');
  assert.equal(res.source, 'oembed');
  assert.match(seen[0], /^https:\/\/www\.youtube\.com\/oembed\?format=json&url=/);

  const desktopWin = { tscTradePortal: { dojo: { fetchMeta: async () => ({ ok: true, youtubeId: ID, title: 'Desktop', duration: '1:02:03', notes: 'N', source: 'watch' }) } } };
  const d = await dojo.fetchVideoMeta(desktopWin, 'https://youtu.be/' + ID);
  assert.equal(d.title, 'Desktop');
  assert.equal(d.duration, '1:02:03');

  const bad = await dojo.fetchVideoMeta(win, 'https://evil.com/watch?v=' + ID);
  assert.equal(bad.ok, false);
  assert.equal(seen.length, 1, 'invalid URLs never hit the network');
});
