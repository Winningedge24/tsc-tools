'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const ref = require(path.join(ROOT, 'desktop', 'src', 'youtube-embed-referer.cjs'));
const dojo = require(path.join(ROOT, 'dojo', 'dojo.js'));

const EMBED = 'https://www.youtube-nocookie.com/embed/513bZAXvK7g?autoplay=1&rel=0&modestbranding=1';
const SITE = 'https://winningedge24.github.io/';

test('sets the site Referer when a YouTube embed request has none', () => {
  const out = ref.rewriteYouTubeReferer(EMBED, { accept: 'text/html' });
  assert.equal(out.Referer, SITE);
  assert.equal(out.accept, 'text/html');
});

test('replaces non-HTTPS or local referers (file://, 127.0.0.1, localhost, empty)', () => {
  for (const bad of ['file:///C:/app/dojo/index.html', 'http://127.0.0.1:8080/', 'http://localhost:3000/dojo/', '']) {
    const out = ref.rewriteYouTubeReferer(EMBED, { referer: bad, 'user-agent': 'x' });
    assert.equal(out.Referer, SITE, bad);
    assert.equal(Object.keys(out).filter(k => k.toLowerCase() === 'referer').length, 1, bad);
    assert.equal(out['user-agent'], 'x');
  }
});

test('preserves an existing valid HTTPS Referer', () => {
  const headers = { Referer: 'https://winningedge24.github.io/tsc-tools/dojo/' };
  assert.equal(ref.rewriteYouTubeReferer(EMBED, headers), headers);
  const other = { referer: 'https://example.com/' };
  assert.equal(ref.rewriteYouTubeReferer('https://www.youtube.com/embed/513bZAXvK7g', other), other);
});

test('covers youtube.com, youtube-nocookie.com and googlevideo.com hosts only', () => {
  assert.equal(ref.rewriteYouTubeReferer('https://www.youtube.com/iframe_api', {}).Referer, SITE);
  assert.equal(ref.rewriteYouTubeReferer('https://rr1---sn-abc.googlevideo.com/videoplayback?x=1', {}).Referer, SITE);
  for (const url of ['https://winningedge24.github.io/tsc-tools/dojo/', 'https://uerrtweedpjnputjvjub.supabase.co/rest/v1/dojo_videos', 'https://youtube.com.evil.example/embed/x', 'https://notyoutube.com/', 'not a url']) {
    const headers = {};
    assert.equal(ref.rewriteYouTubeReferer(url, headers), headers, url);
  }
});

test('installs one filtered onBeforeSendHeaders hook per session', () => {
  let calls = 0;
  let listener;
  let filter;
  const ses = { webRequest: { onBeforeSendHeaders(f, l) { calls++; filter = f; listener = l; } } };
  assert.equal(ref.installYouTubeEmbedReferer(ses), true);
  assert.equal(ref.installYouTubeEmbedReferer(ses), false);
  assert.equal(calls, 1);
  assert.ok(filter.urls.some(u => u.includes('youtube-nocookie.com')));
  assert.ok(filter.urls.every(u => /youtube|googlevideo/.test(u)));
  let result;
  listener({ url: EMBED, requestHeaders: { accept: '*/*' } }, r => { result = r; });
  assert.equal(result.requestHeaders.Referer, SITE);
});

test('platform window session installs the YouTube Referer hook', () => {
  const src = fs.readFileSync(path.join(ROOT, 'desktop', 'src', 'platform.cjs'), 'utf8');
  assert.match(src, /installYouTubeEmbedReferer\(ses\)/);
});

test('dojo YouTube iframe keeps strict-origin-when-cross-origin and standard embed attributes', () => {
  const src = fs.readFileSync(path.join(ROOT, 'dojo', 'dojo.js'), 'utf8');
  assert.match(src, /iframe\.referrerPolicy = "strict-origin-when-cross-origin"/);
  assert.doesNotMatch(src, /referrerPolicy\s*=\s*"no-referrer"/);
  assert.match(src, /iframe\.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"/);
  assert.match(src, /iframe\.allowFullscreen = true/);
});

test('dojo embed URL gets origin only on https pages', () => {
  const base = dojo.parseVideoUrl('https://youtu.be/513bZAXvK7g').embedUrl;
  const https = dojo.withEmbedOrigin(base, { protocol: 'https:', origin: 'https://winningedge24.github.io' });
  assert.equal(new URL(https).searchParams.get('origin'), 'https://winningedge24.github.io');
  assert.equal(new URL(https).searchParams.get('autoplay'), '1');
  assert.equal(dojo.withEmbedOrigin(base, { protocol: 'file:', origin: 'file://' }), base);
  assert.equal(dojo.withEmbedOrigin(base, { protocol: 'https:', origin: 'null' }), base);
  assert.equal(dojo.withEmbedOrigin(base, null), base);
});

test('unlisted video 513bZAXvK7g metadata parses from the watch-page player response', async () => {
  const player = { videoDetails: { videoId: '513bZAXvK7g', title: 'How I Made $2,000 in Under 30 Minutes (Full Tape Breakdown)', shortDescription: "In and out in under 30 minutes for +$2,000. Here's what I saw on the chart, why I waited, and when I pulled the trigger.", lengthSeconds: '583', isUnlisted: true } };
  const html = '<script>var ytInitialPlayerResponse = ' + JSON.stringify(player) + ';<\/script>';
  const meta = require(path.join(ROOT, 'desktop', 'src', 'dojo-meta.cjs'));
  const fetcher = meta.createDojoMetaFetcher({ fetchImpl: async url => ({ ok: true, status: 200, url, headers: { get: () => null }, text: async () => url.includes('/oembed') ? JSON.stringify({ title: player.videoDetails.title, author_name: 'Bandit', thumbnail_url: 'https://i.ytimg.com/vi/513bZAXvK7g/hqdefault.jpg' }) : html }) });
  const res = await fetcher.fetchMeta('https://youtu.be/513bZAXvK7g');
  assert.equal(res.ok, true);
  assert.equal(res.title, player.videoDetails.title);
  assert.equal(res.duration, '9:43');
  assert.equal(res.notes, player.videoDetails.shortDescription);
  assert.equal(res.thumbnailUrl, 'https://i.ytimg.com/vi/513bZAXvK7g/hqdefault.jpg');
});
