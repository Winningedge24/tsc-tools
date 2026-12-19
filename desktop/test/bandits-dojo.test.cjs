'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const dojo = require(path.join(ROOT, 'dojo', 'dojo.js'));
const { resolveAsset } = require(path.join(ROOT, 'desktop', 'src', 'platform-bundle.cjs'));

test('extractYouTubeId parses all standard YouTube URL formats and rejects unsafe ones', () => {
  assert.equal(dojo.extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(dojo.extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=125s&list=PL123'), 'dQw4w9WgXcQ');
  assert.equal(dojo.extractYouTubeId('https://youtu.be/dQw4w9WgXcQ?si=abc123'), 'dQw4w9WgXcQ');
  assert.equal(dojo.extractYouTubeId('https://youtube.com/shorts/AbCdEf1234_'), 'AbCdEf1234_');
  assert.equal(dojo.extractYouTubeId('https://www.youtube-nocookie.com/embed/AbCdEf1234-?rel=0'), 'AbCdEf1234-');
  assert.equal(dojo.extractYouTubeId('https://m.youtube.com/live/ZxCvBn09876'), 'ZxCvBn09876');

  assert.equal(dojo.extractYouTubeId('http://www.youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(dojo.extractYouTubeId('javascript:alert(1)'), null);
  assert.equal(dojo.extractYouTubeId('https://www.youtube.com/watch?v=short'), null);
  assert.equal(dojo.extractYouTubeId('https://evil-youtube.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(dojo.extractYouTubeId(''), null);
});

test('parseVideoUrl accepts YouTube and direct HTTPS mp4/webm and rejects unsafe URLs', () => {
  const yt = dojo.parseVideoUrl('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(yt.ok, true);
  assert.equal(yt.kind, 'youtube');
  assert.equal(yt.youtubeId, 'dQw4w9WgXcQ');
  assert.equal(yt.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&modestbranding=1');

  const mp4 = dojo.parseVideoUrl('https://cdn.example.com/recaps/ny-open.mp4?v=1');
  assert.equal(mp4.ok, true);
  assert.equal(mp4.kind, 'direct');
  assert.equal(mp4.youtubeId, null);

  const webm = dojo.parseVideoUrl('https://cdn.example.com/recaps/tape.webm');
  assert.equal(webm.ok, true);
  assert.equal(webm.kind, 'direct');

  assert.equal(dojo.parseVideoUrl('http://cdn.example.com/recaps/ny-open.mp4').ok, false);
  assert.equal(dojo.parseVideoUrl('javascript:alert(1)').ok, false);
  assert.equal(dojo.parseVideoUrl('https://example.com/not-a-video').ok, false);
});

test('getThumbnailUrls generates YouTube maxres + hq fallback and respects custom HTTPS override', () => {
  const ytThumbs = dojo.getThumbnailUrls({ video_url: 'https://youtu.be/dQw4w9WgXcQ' });
  assert.equal(ytThumbs.primary, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg');
  assert.equal(ytThumbs.fallback, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

  const custom = dojo.getThumbnailUrls({
    youtube_id: 'dQw4w9WgXcQ',
    thumbnail_url: 'https://cdn.example.com/custom.jpg'
  });
  assert.equal(custom.primary, 'https://cdn.example.com/custom.jpg');
  assert.equal(custom.fallback, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

  const insecureCustom = dojo.getThumbnailUrls({
    youtube_id: 'dQw4w9WgXcQ',
    thumbnail_url: 'javascript:alert(1)'
  });
  assert.equal(insecureCustom.primary, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg');

  const direct = dojo.getThumbnailUrls({ video_url: 'https://cdn.example.com/clip.mp4' });
  assert.equal(direct.primary, '');
  assert.equal(direct.fallback, '');
});

test('validateVideoPayload validates fields, normalizes YouTube URLs, and rejects bad input', () => {
  const valid = dojo.validateVideoPayload({
    title: '  MNQ NY Open Trend Breakdown  ',
    video_url: 'https://youtu.be/dQw4w9WgXcQ?t=42',
    category: 'Chart Breakdown',
    duration: '14:20',
    notes: 'Key EMA 9 pullbacks and DMI alignment.'
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.payload.title, 'MNQ NY Open Trend Breakdown');
  assert.equal(valid.payload.video_url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(valid.payload.youtube_id, 'dQw4w9WgXcQ');
  assert.equal(valid.payload.duration, '14:20');
  assert.equal(valid.payload.published, true);

  assert.equal(dojo.validateVideoPayload({ title: '   ', video_url: 'https://youtu.be/dQw4w9WgXcQ' }).ok, false);
  assert.equal(dojo.validateVideoPayload({ title: 'x'.repeat(141), video_url: 'https://youtu.be/dQw4w9WgXcQ' }).ok, false);
  assert.equal(dojo.validateVideoPayload({ title: 'Ok', video_url: 'https://youtu.be/dQw4w9WgXcQ', category: 'Bogus' }).ok, false);
  assert.equal(dojo.validateVideoPayload({ title: 'Ok', video_url: 'https://youtu.be/dQw4w9WgXcQ', thumbnail_url: 'http://insecure.com/a.jpg' }).ok, false);
});

test('filterVideos filters by category and search query case-insensitively', () => {
  const sample = [
    { id: '1', title: 'MNQ NY Open Breakdown', category: 'Chart Breakdown', notes: 'EMA 9 pullback' },
    { id: '2', title: 'Friday Session Tape', category: 'Session Recap', notes: 'Choppy afternoon' },
    { id: '3', title: 'Avoiding FOMO Entries', category: 'Risk & Mindset', notes: 'Patience on DMI' }
  ];
  assert.equal(dojo.filterVideos(sample, 'All', '').length, 3);
  assert.equal(dojo.filterVideos(sample, 'Session Recap', '').length, 1);
  assert.equal(dojo.filterVideos(sample, 'All', 'ema 9').length, 1);
  assert.equal(dojo.filterVideos(sample, 'All', 'dmi')[0].id, '3');
  assert.equal(dojo.filterVideos(sample, 'Chart Breakdown', 'friday').length, 0);
});

test("Bandit's Dojo is wired into Learn nav, hub page, desktop bundle, and electron-builder", () => {
  const siteNav = fs.readFileSync(path.join(ROOT, 'assets', 'site-nav.js'), 'utf8');
  assert.match(siteNav, /data-nav",\s*"dojo"/);
  assert.match(siteNav, /Bandit's Dojo/);
  assert.match(siteNav, /\[dojo,\s*academy/);

  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(indexHtml, /id="hub-dojo"[^>]*href="dojo\/"/);
  assert.match(indexHtml, /<strong>Bandit's Dojo<\/strong>/);

  const base = 'https://winningedge24.github.io/tsc-tools/';
  assert.equal(resolveAsset(ROOT, base + 'dojo/').relative, 'dojo/index.html');
  assert.equal(resolveAsset(ROOT, base + 'dojo/dojo.js').type, 'text/javascript; charset=utf-8');
  assert.equal(resolveAsset(ROOT, base + 'dojo/dojo.css').type, 'text/css; charset=utf-8');

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8'));
  assert.ok(pkg.build.extraResources[0].filter.includes('dojo/**'), 'dojo/** must be in extraResources');
  assert.match(pkg.scripts.check, /\.\.\/dojo\/dojo\.js/);
});

test('dojo/dojo.css enforces obsidian dark mode with no white or light control backgrounds', () => {
  const css = fs.readFileSync(path.join(ROOT, 'dojo', 'dojo.css'), 'utf8');
  const bgLines = css.split(/\r?\n/).filter((l) => /background(-color)?\s*:/i.test(l));
  assert.ok(bgLines.length > 10, 'expected dark-mode background rules in dojo.css');
  for (const line of bgLines) {
    assert.doesNotMatch(line, /background(-color)?\s*:\s*(white|#fff(fff)?\b|#f[0-9a-f]{5}\b|#e[0-9a-f]{5}\b|rgb\(2[3-5]\d)/i,
      'Light/white background found in dojo.css: ' + line);
  }
});

test('Supabase migration 0020_bandits_dojo.sql enforces RLS, owner helper, and index', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '0020_bandits_dojo.sql'), 'utf8');
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /create or replace function public\.is_dojo_owner/i);
  assert.match(sql, /security invoker/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /dojo_videos_published_created_at_idx/i);
  assert.doesNotMatch(sql, /auth\.role\(\)/i);
});
