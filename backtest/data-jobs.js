/* Main-thread entry for parse, resample, gzip, and backfill prep.
   Uses data-worker.js when Worker exists, and the same functions
   synchronously when it does not (Node selftest, locked-down pages). */
(function (root, factory) {
  "use strict";
  function load(globalName, path) {
    if (root && root[globalName]) return root[globalName];
    if (typeof require === "function") {
      try { return require(path); } catch (err) { return null; }
    }
    return null;
  }
  var api = factory(load);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscDataJobs = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (load) {
  "use strict";

  function libs() {
    return {
      engine: load("TscBacktest", "./engine.js"),
      parse: load("TscBacktestParse", "./parsers.js"),
      store: load("TscBacktestStore", "./store.js")
    };
  }

  function workerReady() {
    return typeof Worker === "function";
  }

  function handleJob(message) {
    var msg = message || {};
    var op = msg.op || (msg.text != null ? "parse" : "");
    var lib = libs();
    if (op === "parse") {
      if (!lib.parse || !lib.parse.parse) throw new Error("parse");
      return lib.parse.parse(msg.text || "", msg.options || {});
    }
    if (op === "resample") {
      if (!lib.engine || !lib.engine.aggregate) throw new Error("resample");
      var bars = msg.bars || [];
      var from = msg.from | 0;
      var to = msg.to == null ? bars.length - 1 : msg.to | 0;
      return lib.engine.aggregate(bars, from, to, msg.tfMs);
    }
    if (op === "gzip") {
      if (!lib.store || !lib.store.gzipStore) throw new Error("gzip");
      return lib.store.gzipStore(msg.bytes);
    }
    if (op === "gunzip") {
      if (!lib.store || !lib.store.gzipUnwrapStore) throw new Error("gunzip");
      var plain = lib.store.gzipUnwrapStore(msg.bytes);
      if (!plain) throw new Error("gzip");
      return plain;
    }
    if (op === "gzipDataset") {
      if (!lib.store || !lib.store.datasetPayloadBytes || !lib.store.gzipStore) throw new Error("gzipDataset");
      return lib.store.gzipStore(lib.store.datasetPayloadBytes(msg.dataset || {}));
    }
    if (op === "backfill") {
      if (!lib.store || !lib.store.datasetsToBackfill) throw new Error("backfill");
      return lib.store.datasetsToBackfill(msg.metas || [], msg.usedBytes || 0);
    }
    throw new Error("job");
  }

  function resampleSync(bars, from, to, tfMs) {
    return handleJob({ op: "resample", bars: bars, from: from, to: to, tfMs: tfMs });
  }

  function workerScript() {
    return "data-worker.js?v=2";
  }

  var jobSeq = 0;

  function callWorker(WorkerFn, message) {
    return new Promise(function (resolve, reject) {
      var worker;
      try { worker = new WorkerFn(workerScript()); }
      catch (err) {
        try { resolve(handleJob(message)); }
        catch (err2) { reject(err2); }
        return;
      }
      var settled = false;
      function finish(err, value) {
        if (settled) return;
        settled = true;
        try { worker.terminate(); } catch (ignore) { /* already gone */ }
        if (err) {
          try { resolve(handleJob(message)); }
          catch (err3) { reject(err3); }
          return;
        }
        resolve(value);
      }
      worker.onmessage = function (event) {
        var data = event.data || {};
        if (!data.ok) finish(new Error(data.error || "worker"));
        else finish(null, data.result);
      };
      worker.onerror = function () { finish(new Error("worker")); };
      try { worker.postMessage(message); }
      catch (err4) { finish(err4); }
    });
  }

  function pickWorker(opts) {
    if (opts && Object.prototype.hasOwnProperty.call(opts, "Worker")) return opts.Worker;
    if (typeof Worker === "function") return Worker;
    return null;
  }

  function resample(bars, from, to, tfMs, opts) {
    var options = opts || {};
    var span = (to | 0) - (from | 0) + 1;
    var WorkerFn = pickWorker(options);
    var useWorker = !!WorkerFn && (options.forceWorker || span >= 40000);
    if (!useWorker) return Promise.resolve(resampleSync(bars, from, to, tfMs));
    var sliceFrom = from | 0;
    var sliceTo = to | 0;
    var slice = bars;
    if (sliceFrom > 0 || sliceTo < bars.length - 1) slice = bars.slice(sliceFrom, sliceTo + 1);
    return callWorker(WorkerFn, {
      id: "resample-" + (++jobSeq),
      op: "resample",
      bars: slice,
      from: 0,
      to: slice.length - 1,
      tfMs: tfMs
    }).then(function (candles) {
      if (sliceFrom && candles) {
        for (var i = 0; i < candles.length; i++) {
          candles[i].from += sliceFrom;
          candles[i].to += sliceFrom;
        }
      }
      return candles;
    });
  }

  function parse(text, options, opts) {
    var WorkerFn = pickWorker(opts || {});
    var message = { id: "parse-" + (++jobSeq), op: "parse", text: text || "", options: options || {} };
    if (!WorkerFn) return Promise.resolve().then(function () { return handleJob(message); });
    return callWorker(WorkerFn, message);
  }

  function compressAsync(bytes, opts) {
    var WorkerFn = pickWorker(opts || {});
    var message = { id: "gzip-" + (++jobSeq), op: "gzip", bytes: bytes };
    if (!WorkerFn) return Promise.resolve().then(function () { return handleJob(message); });
    return callWorker(WorkerFn, message);
  }

  function decompressAsync(bytes, opts) {
    var WorkerFn = pickWorker(opts || {});
    var message = { id: "gunzip-" + (++jobSeq), op: "gunzip", bytes: bytes };
    if (!WorkerFn) return Promise.resolve().then(function () { return handleJob(message); });
    return callWorker(WorkerFn, message);
  }

  function compressDataset(dataset, opts) {
    var WorkerFn = pickWorker(opts || {});
    var message = { id: "gzds-" + (++jobSeq), op: "gzipDataset", dataset: dataset || {} };
    if (!WorkerFn) return Promise.resolve().then(function () { return handleJob(message); });
    return callWorker(WorkerFn, message);
  }

  return {
    handleJob: handleJob,
    resampleSync: resampleSync,
    resample: resample,
    parse: parse,
    compressAsync: compressAsync,
    decompressAsync: decompressAsync,
    compressDataset: compressDataset,
    workerReady: workerReady,
    workerScript: workerScript
  };
});
