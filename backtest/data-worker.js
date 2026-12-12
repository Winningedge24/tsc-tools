/* Off-main-thread parse, resample, gzip, and backfill prep.
   The page falls back to data-jobs.js on the main thread when Worker
   is missing. importScripts resolves next to this file. */
"use strict";
importScripts("time.js?v=2", "parsers.js?v=2", "engine.js?v=16", "store.js?v=17", "data-jobs.js?v=2");

function asBytes(bytes) {
  if (bytes instanceof Uint8Array) return bytes;
  if (bytes && bytes.buffer) return new Uint8Array(bytes.buffer, bytes.byteOffset || 0, bytes.byteLength || bytes.length || 0);
  return new Uint8Array(bytes || []);
}

function compress(bytes) {
  var src = asBytes(bytes);
  if (typeof CompressionStream === "function" && typeof Blob === "function" && typeof Response === "function") {
    var stream = new Blob([src]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Response(stream).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }
  return self.TscDataJobs.handleJob({ op: "gzip", bytes: src });
}

function decompress(bytes) {
  var src = asBytes(bytes);
  if (typeof DecompressionStream === "function" && typeof Blob === "function" && typeof Response === "function") {
    var stream = new Blob([src]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }
  return self.TscDataJobs.handleJob({ op: "gunzip", bytes: src });
}

self.onmessage = function (event) {
  var data = event.data || {};
  var jobs = self.TscDataJobs;
  var pending;
  try {
    if (data.op === "gzip") pending = compress(data.bytes);
    else if (data.op === "gunzip") pending = decompress(data.bytes);
    else if (data.op === "gzipDataset") pending = compress(self.TscBacktestStore.datasetPayloadBytes(data.dataset || {}));
    else if (data.op === "prepareDatasetSync") {
      var syncStore = self.TscBacktestStore;
      var packed = data.packed;
      var meta = data.meta || {};
      var payload = syncStore.datasetPayloadBytesFromPacked(meta, packed);
      var material = data.fileBytes ? data.fileBytes : syncStore.tuplesJsonBytes(packed);
      var hash = syncStore.sha256Bytes(syncStore.hashMaterial(material, data.symbol || meta.symbol || "", data.mapping || null));
      pending = compress(payload).then(function (gz) {
        return { gz: gz, hash: hash, compressedBytes: gz ? gz.length : 0 };
      });
    }
    else pending = jobs.handleJob(data);
  } catch (err) {
    self.postMessage({ ok: false, id: data.id, error: String(err && err.message ? err.message : err) });
    return;
  }
  Promise.resolve(pending).then(function (result) {
    self.postMessage({ ok: true, id: data.id, result: result });
  }).catch(function (err) {
    self.postMessage({ ok: false, id: data.id, error: String(err && err.message ? err.message : err) });
  });
};
