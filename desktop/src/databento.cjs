'use strict';

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const BASE = 'https://hist.databento.com/v0/';
const DATASET = 'GLBX.MDP3';
const ROOTS = ['MNQ', 'NQ', 'MES', 'ES', 'MYM', 'YM', 'M2K', 'RTY', 'MGC', 'GC', 'MCL', 'CL', 'ZB', 'ZN', '6E'];
const DAY = 86400000;
const MAX_DAYS = 366;
const MAX_BYTES = 90 * 1024 * 1024;
const QUOTE_LIFE = 5 * 60 * 1000;

class DataError extends Error {
  constructor(message, code = 'REQUEST') { super(message); this.code = code; }
}

function keyFromText(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  // Databento documents a 32-character key, including the db- prefix.
  if (!/^db-[A-Za-z0-9]{29}$/.test(key)) throw new DataError('Copy the full Databento API key, then try again.', 'FORMAT');
  return key;
}

function parseDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new DataError('Choose valid start and end dates.');
  const ms = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== value) throw new DataError('Choose valid start and end dates.');
  return ms;
}

function rangeParams(input, now = Date.now()) {
  if (!input || !ROOTS.includes(input.root)) throw new DataError('Choose a supported futures symbol.');
  const start = parseDay(input.start);
  const end = parseDay(input.end) + DAY; // UI end is inclusive, API end is exclusive.
  if (end <= start || end - start > MAX_DAYS * DAY) throw new DataError('Choose a range of 1–366 calendar days.');
  if (end > now - DAY) throw new DataError('Choose a range ending at least 24 hours in the past (UTC).');
  return { dataset: DATASET, schema: 'ohlcv-1m', symbols: input.root + '.v.0', stype_in: 'continuous', start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

function accountId(key) { return createHash('sha256').update('tsc-desktop/cache/v1\0').update(key).digest('hex'); }
function cacheId(params) { return createHash('sha256').update(JSON.stringify(params)).digest('hex'); }
function csvName(params) {
  return params.symbols.split('.')[0] + ' ' + params.start.slice(0, 10) + ' to ' + new Date(Date.parse(params.end) - DAY).toISOString().slice(0, 10) + '.csv';
}

async function checkedResponse(fetcher, key, method, endpoint, params, timeout) {
  const url = new URL(endpoint, BASE);
  const headers = { Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'), 'User-Agent': 'TSC-Tools-Desktop/0.1' };
  const options = { method, headers, redirect: 'error', signal: AbortSignal.timeout(timeout), cache: 'no-store' };
  if (params && method === 'POST') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    options.body = new URLSearchParams(params);
  } else if (params) url.search = new URLSearchParams(params).toString();
  let response;
  try { response = await fetcher(url, options); }
  catch { throw new DataError('Could not reach Databento. Check your connection and try again.', 'NETWORK'); }
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 401 || response.status === 403) throw new DataError('Databento did not authorize this request. Verify your key and account permissions.', 'AUTH');
    if (response.status === 429) throw new DataError('Databento is rate limiting requests. Try again later.', 'RATE');
    if (response.status === 402) throw new DataError('Databento billing requires attention. Check your account.', 'BILLING');
    throw new DataError('Databento rejected the request (HTTP ' + response.status + '). Check the symbol, dates and account.', 'HTTP');
  }
  return response;
}

async function readLimited(response, maxBytes) {
  const declared = Number(response.headers.get('content-length'));
  if (declared > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw new DataError('The response is too large. Choose a shorter date range.', 'SIZE');
  }
  if (!response.body) throw new DataError('Databento returned an empty response.');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new DataError('The response is too large. Choose a shorter date range.', 'SIZE');
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof DataError) throw error;
    throw new DataError('The download was interrupted. Check your Databento usage before retrying.', 'NETWORK');
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks, size);
}

function assertCsv(bytes) {
  const first = bytes.subarray(0, Math.min(2048, bytes.length)).toString('utf8').replace(/^\uFEFF/, '');
  const lines = first.split(/\r?\n/);
  const headers = lines[0].split(',').map(s => s.replace(/^"|"$/g, '').trim());
  if (!['ts_event', 'open', 'high', 'low', 'close', 'volume'].every(h => headers.includes(h)) || !lines[1]?.trim()) {
    throw new DataError('Databento returned no usable OHLCV candles for this range.', 'EMPTY');
  }
}

class HistoricalClient {
  constructor(fetcher = globalThis.fetch) { this.fetcher = fetcher; }
  async validate(key) {
    const res = await checkedResponse(this.fetcher, keyFromText(key), 'GET', 'metadata.list_datasets', null, 15000);
    let datasets;
    try { datasets = JSON.parse((await readLimited(res, 1024 * 1024)).toString('utf8')); }
    catch (e) { if (e instanceof DataError) throw e; throw new DataError('Databento returned an unexpected validation response.'); }
    if (!Array.isArray(datasets)) throw new DataError('Databento returned an unexpected validation response.');
    return datasets;
  }
  async estimate(key, params) {
    const res = await checkedResponse(this.fetcher, key, 'GET', 'metadata.get_cost', params, 30000);
    let value;
    try { value = JSON.parse((await readLimited(res, 4096)).toString('utf8')); } catch { throw new DataError('Databento did not return a valid USD estimate.'); }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new DataError('Databento did not return a valid USD estimate.');
    return value;
  }
  async download(key, params) {
    const res = await checkedResponse(this.fetcher, key, 'POST', 'timeseries.get_range', {
      ...params, encoding: 'csv', compression: 'none', pretty_px: 'true', pretty_ts: 'true', map_symbols: 'true'
    }, 180000);
    const bytes = await readLimited(res, MAX_BYTES);
    assertCsv(bytes);
    return bytes;
  }
}

class LocalCache {
  constructor(dir) { this.dir = dir; }
  paths(key, params) {
    const folder = path.join(this.dir, accountId(key));
    const base = path.join(folder, cacheId(params));
    return { folder, csv: base + '.csv', meta: base + '.json' };
  }
  async get(key, params) {
    const file = this.paths(key, params);
    try {
      const meta = JSON.parse(await fs.readFile(file.meta, 'utf8'));
      const stat = await fs.stat(file.csv);
      if (stat.size !== meta.size || stat.size > MAX_BYTES || JSON.stringify(meta.params) !== JSON.stringify(params)) return null;
      const bytes = await fs.readFile(file.csv);
      if (createHash('sha256').update(bytes).digest('hex') !== meta.sha256) return null;
      assertCsv(bytes);
      return bytes;
    } catch { return null; }
  }
  async put(key, params, bytes) {
    const file = this.paths(key, params);
    await fs.mkdir(file.folder, { recursive: true, mode: 0o700 });
    const tmp = file.csv + '.' + randomUUID() + '.tmp';
    const metaTmp = tmp + '.json';
    try {
      await fs.writeFile(tmp, bytes, { mode: 0o600, flag: 'wx' });
      await fs.writeFile(metaTmp, JSON.stringify({ params, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }), { mode: 0o600, flag: 'wx' });
      await fs.rename(tmp, file.csv);
      await fs.rename(metaTmp, file.meta);
    } finally {
      await Promise.allSettled([fs.rm(tmp, { force: true }), fs.rm(metaTmp, { force: true })]);
    }
  }
}

class DataService {
  constructor({ client, cache, vault, clock = Date.now }) {
    Object.assign(this, { client, cache, vault, clock });
    this.key = null;
    this.status = { state: 'checking' };
    this.quote = null;
    this.busy = false;
  }
  async initialize() {
    try {
      const saved = await this.vault.read();
      if (!saved) return this.status = { state: 'disconnected' };
      this.key = keyFromText(saved);
      await this.client.validate(this.key);
      return this.status = { state: 'connected' };
    } catch (error) {
      this.key = null;
      return this.status = { state: 'unverified', message: error instanceof DataError ? error.message : 'Could not access the OS credential store.' };
    }
  }
  async connect(raw, stillOpen = () => true) {
    if (this.busy) throw new DataError('Another market data operation is in progress.');
    this.busy = true;
    try {
      const key = keyFromText(raw);
      await this.client.validate(key);
      if (!stillOpen()) throw new DataError('Activation was cancelled.');
      await this.vault.write(key);
      this.key = key;
      this.quote = null;
      return this.status = { state: 'connected' };
    } finally { this.busy = false; }
  }
  async disconnect() {
    if (this.busy) throw new DataError('Wait for the current request to finish.');
    await this.vault.remove();
    this.key = null;
    this.quote = null;
    return this.status = { state: 'disconnected' };
  }
  requireKey() {
    if (!this.key || this.status.state !== 'connected') throw new DataError('Activate Futures Data first.');
    return this.key;
  }
  async estimate(input) {
    if (this.busy) throw new DataError('Another market data operation is in progress.');
    const key = this.requireKey();
    this.busy = true;
    this.quote = null;
    try {
      const params = rangeParams(input, this.clock());
      const cached = !!(await this.cache.get(key, params));
      const usd = cached ? 0 : await this.client.estimate(key, params);
      const quote = { id: randomUUID(), params, usd, cached, expires: this.clock() + QUOTE_LIFE };
      this.quote = quote;
      return { id: quote.id, usd, cached, expires: quote.expires, filename: csvName(params) };
    } finally { this.busy = false; }
  }
  async fetchQuoted(id, confirm) {
    if (this.busy) throw new DataError('Another market data operation is in progress.');
    const key = this.requireKey();
    const q = this.quote;
    if (!q || q.id !== id || q.expires < this.clock()) throw new DataError('Estimate expired. Request a new estimate before downloading.');
    this.busy = true;
    this.quote = null; // Single-use confirmation.
    try {
      let bytes = await this.cache.get(key, q.params);
      let cacheSaved = true;
      if (!bytes) {
        if (q.cached) throw new DataError('The saved file is no longer available. Request a new estimate.');
        const current = await this.client.estimate(key, q.params);
        if (current > q.usd) throw new DataError('The estimate increased. Request a new estimate before downloading.');
        if (!await confirm(current, csvName(q.params))) return null;
        if (q.expires < this.clock()) throw new DataError('The estimate expired while waiting for confirmation. Get a new estimate.');
        // A quote is an estimate, not a provider-side spending limit.
        bytes = await this.client.download(key, q.params);
        try { await this.cache.put(key, q.params, bytes); } catch { cacheSaved = false; }
      }
      return { name: csvName(q.params), bytes, cacheSaved };
    } finally { this.busy = false; }
  }
}

module.exports = { DataError, HistoricalClient, LocalCache, DataService, keyFromText, rangeParams, csvName, assertCsv, ROOTS };
