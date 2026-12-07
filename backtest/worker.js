/* Parses an uploaded CSV off the main thread. The file never leaves the browser. */
"use strict";
importScripts("time.js", "parsers.js");

self.onmessage = function (event) {
  var data = event.data || {};
  try {
    var result = self.TscBacktestParse.parse(data.text || "", data.options || {});
    self.postMessage({ ok: true, id: data.id, result: result });
  } catch (err) {
    self.postMessage({ ok: false, id: data.id, error: String(err && err.message ? err.message : err) });
  }
};
