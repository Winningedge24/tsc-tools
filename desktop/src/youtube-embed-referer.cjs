'use strict';
// Bandit's Dojo — YouTube embed Referer fix for TradePortal Desktop.
//
// The desktop workspace serves the bundled site through ses.protocol.handle('https').
// That handler also intercepts cross-origin subframes, and the re-issued request
// (ses.fetch) reaches YouTube with NO Referer (Sec-Fetch-Site: none). YouTube's
// /embed/ endpoint requires an HTTP(S) Referer identifying the embedding site and
// otherwise shows "Video player configuration error — Error 153".
//
// This hook restores a valid Referer on YouTube requests that arrive without one
// (or with a non-HTTPS one such as file:// or http://localhost). Requests that
// already carry a valid HTTPS Referer, and every non-YouTube request, are untouched.

const DOJO_EMBED_REFERER = 'https://winningedge24.github.io/';

const YOUTUBE_FILTER = {
  urls: [
    'https://youtube.com/*', 'https://*.youtube.com/*',
    'https://youtube-nocookie.com/*', 'https://*.youtube-nocookie.com/*',
    'https://*.googlevideo.com/*'
  ]
};

function isYouTubeHost(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase();
  return h === 'youtube.com' || h.endsWith('.youtube.com') ||
    h === 'youtube-nocookie.com' || h.endsWith('.youtube-nocookie.com') ||
    h === 'googlevideo.com' || h.endsWith('.googlevideo.com');
}

function isHttpsReferer(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try { return new URL(value.trim()).protocol === 'https:'; } catch { return false; }
}

// Returns the headers to send. Same object when nothing needs changing.
function rewriteYouTubeReferer(url, requestHeaders) {
  const headers = requestHeaders || {};
  if (!isYouTubeHost(url)) return headers;
  const keys = Object.keys(headers).filter(k => k.toLowerCase() === 'referer');
  if (keys.some(k => isHttpsReferer(headers[k]))) return headers;
  const out = { ...headers };
  for (const k of keys) delete out[k];
  out['Referer'] = DOJO_EMBED_REFERER;
  return out;
}

const installed = new WeakSet();
function installYouTubeEmbedReferer(ses) {
  if (!ses || !ses.webRequest || installed.has(ses)) return false;
  installed.add(ses);
  ses.webRequest.onBeforeSendHeaders(YOUTUBE_FILTER, (details, callback) => {
    try {
      callback({ requestHeaders: rewriteYouTubeReferer(details.url, details.requestHeaders) });
    } catch {
      callback({ requestHeaders: details.requestHeaders });
    }
  });
  return true;
}

module.exports = { DOJO_EMBED_REFERER, YOUTUBE_FILTER, isYouTubeHost, isHttpsReferer, rewriteYouTubeReferer, installYouTubeEmbedReferer };
