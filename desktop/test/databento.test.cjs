'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DataError, HistoricalClient, LocalCache, DataService, keyFromText, rangeParams, csvName } = require('../src/databento.cjs');
const parser = require('../../backtest/parsers.js');
const KEY = 'db-' + 'A'.repeat(29);
const OTHER = 'db-' + 'B'.repeat(29);
const NOW = Date.parse('2026-12-16T12:00:00Z');
const input = { root: 'MNQ', start: '2026-12-01', end: '2026-12-02' };
const csv = Buffer.from('ts_event,rtype,publisher_id,instrument_id,open,high,low,close,volume,symbol\n2026-12-01T14:30:00.000000000Z,33,1,1,20000.00,20002.00,19999.00,20001.00,25,MNQZ6\n2026-12-01T14:31:00.000000000Z,33,1,1,20001.00,20003.00,20000.00,20002.00,50,MNQZ6\n');

test('accepts only a complete explicitly provided key', () => {
  assert.equal(keyFromText(' ' + KEY + '\n'), KEY);
  for (const value of [null, '', 'db-abc', KEY + 'A', 'text ' + KEY, KEY + '\n' + OTHER]) assert.throws(() => keyFromText(value), DataError);
});
test('query uses volume-ranked continuous CME futures and exclusive UTC end', () => {
  const p = rangeParams(input, NOW);
  assert.equal(p.symbols, 'MNQ.v.0');
  assert.equal(p.start, '2026-12-01T00:00:00.000Z');
  assert.equal(p.end, '2026-12-03T00:00:00.000Z');
  assert.equal(csvName(p), 'MNQ 2026-12-01 to 2026-12-02.csv');
  for (const bad of [{...input, root:'../NQ'}, {...input, start:'2026-02-30'}, {...input, end:'2026-12-16'}, {...input, start:'2024-01-01'}, {...input, start:'2026-12-03'}]) assert.throws(() => rangeParams(bad, NOW), DataError);
});
test('client authenticates directly to the fixed host, estimates, and requests parser-compatible CSV', async () => {
  const calls = [];
  const client = new HistoricalClient(async (url, opts) => {
    calls.push([url, opts]);
    if (url.pathname.endsWith('list_datasets')) return new Response(JSON.stringify(['GLBX.MDP3']));
    if (url.pathname.endsWith('get_cost')) return new Response('0.0123');
    return new Response(csv, { headers: {'Content-Type':'text/csv'} });
  });
  assert.deepEqual(await client.validate(KEY), ['GLBX.MDP3']);
  const query = rangeParams(input, NOW);
  assert.equal(await client.estimate(KEY, query), 0.0123);
  assert.deepEqual(await client.download(KEY, query), csv);
  for (const [url, opts] of calls) {
    assert.equal(url.origin, 'https://hist.databento.com');
    assert.equal(opts.headers.Authorization, 'Basic ' + Buffer.from(KEY + ':').toString('base64'));
    assert.equal(opts.redirect, 'error');
    assert.ok(!url.href.includes(KEY));
  }
  assert.equal(calls[2][1].method, 'POST');
  assert.equal(calls[2][1].body.get('pretty_px'), 'true');
  assert.equal(calls[2][1].body.get('map_symbols'), 'true');
  const parsed = parser.parse(csv.toString(), {});
  assert.equal(parsed.bars.length, 2);
  assert.equal(parsed.bars[0].o, 20000);
});
test('does not expose provider response body, malformed JSON, or empty data', async () => {
  const rejected = new HistoricalClient(async () => new Response(KEY, {status:401}));
  await assert.rejects(rejected.validate(KEY), e => e.code === 'AUTH' && !e.message.includes(KEY));
  const invalid = new HistoricalClient(async () => new Response('"0.02"'));
  await assert.rejects(invalid.estimate(KEY, rangeParams(input,NOW)), DataError);
  const empty = new HistoricalClient(async () => new Response('ts_event,open,high,low,close,volume\n'));
  await assert.rejects(empty.download(KEY, rangeParams(input,NOW)), e => e.code === 'EMPTY');
});
test('cache isolates keys and detects corrupted downloads', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tsc-cache-test-'));
  t.after(() => fs.rm(dir,{recursive:true,force:true}));
  const c = new LocalCache(dir), p = rangeParams(input,NOW);
  await c.put(KEY,p,csv);
  assert.deepEqual(await c.get(KEY,p),csv);
  assert.equal(await c.get(OTHER,p),null);
  const files = c.paths(KEY,p);
  assert.ok(!files.csv.includes(KEY));
  await fs.writeFile(files.csv, Buffer.alloc(csv.length));
  assert.equal(await c.get(KEY,p),null);
});
function mockService({saved=null, fail=false, cacheHit=null} = {}) {
  let key=saved, downloads=0, estimates=0, writes=0, now=NOW;
  const vault={read:async()=>key,write:async k=>{key=k;writes++},remove:async()=>{key=null}};
  const client={validate:async()=>{if(fail)throw new DataError('Rejected','AUTH')},estimate:async()=>{estimates++;return 0.02},download:async()=>{downloads++;return csv}};
  const cache={get:async()=>cacheHit,put:async()=>{cacheHit=csv}};
  const service = new DataService({vault,client,cache,clock:()=>now});
  return {service, stats:()=>({key,downloads,estimates,writes}), advance:ms=>now+=ms};
}
test('startup, explicit connection, cancellation, and disconnect', async () => {
  const m=mockService(), s=m.service;
  assert.equal((await s.initialize()).state,'disconnected');
  await assert.rejects(s.connect(KEY,()=>false),DataError);
  assert.equal(m.stats().writes,0);
  assert.equal((await s.connect(KEY)).state,'connected');
  assert.equal(m.stats().downloads,0);
  assert.equal(m.stats().key,KEY);
  assert.equal((await s.disconnect()).state,'disconnected');
  assert.equal(m.stats().key,null);
  const valid=mockService({saved:KEY});
  assert.equal((await valid.service.initialize()).state,'connected');
  const bad=mockService({saved:KEY,fail:true});
  assert.equal((await bad.service.initialize()).state,'unverified');
  assert.equal(bad.service.key,null);
});
test('a billable request needs a single-use current quote and explicit approval; cache avoids downloads', async () => {
  const m=mockService({saved:KEY}), s=m.service;
  await s.initialize();
  await assert.rejects(s.fetchQuoted('invented',()=>true),DataError);
  const a=await s.estimate(input);
  assert.equal(await s.fetchQuoted(a.id,()=>false),null);
  assert.equal(m.stats().downloads,0);
  await assert.rejects(s.fetchQuoted(a.id,()=>true),DataError);
  const b=await s.estimate(input);
  const result=await s.fetchQuoted(b.id,(cost)=>cost===0.02);
  assert.deepEqual(result.bytes,csv);
  assert.equal(m.stats().downloads,1);
  const c=await s.estimate(input);
  assert.equal(c.cached,true);
  assert.equal(c.usd,0);
  await s.fetchQuoted(c.id,()=>{throw new Error('No consent needed for local cache')});
  assert.equal(m.stats().downloads,1);
  const d=await s.estimate(input);
  m.advance(600000);
  await assert.rejects(s.fetchQuoted(d.id,()=>true),DataError);
});
test('a higher updated estimate never triggers a download', async () => {
  const m=mockService({saved:KEY}), s=m.service;
  await s.initialize();
  const q=await s.estimate(input);
  s.client.estimate=async()=>10;
  await assert.rejects(s.fetchQuoted(q.id,()=>true), /estimate increased/);
  assert.equal(m.stats().downloads,0);
});
