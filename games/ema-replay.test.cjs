'use strict';
// Run with node --test games/ema-replay.test.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'game.js'),'utf8');
const start=source.indexOf('  function emaReplay(read){'),end=source.indexOf('  function showReplay()',start);
const bars=Array.from({length:48},(_,i)=>({open:99-i*.1,high:101-i*.1,low:96-i*.1,close:98-i*.1}));
const levels=bars.map((b,i)=>100-i*.1);
const mark=(bar,confirm,above=true)=>({bar,confirm,above,price:above?110:80});
function evaluate(marks,answer="down",state,riskPoints=null){
  const history={structure:()=>({answer:'down',state:'Active',marks:[mark(20,22),mark(24,26,false)]})};
  const replay=new Function('history','priceFormat',source.slice(start,end)+'\nreturn emaReplay;')(history,{format:String});
  return replay({candles:bars.slice(0,36),future:bars.slice(36),ema:levels,marks,answer,state,riskPoints});
}
test('does not enter before last dot or its confirmation',()=>{const p=evaluate([mark(28,30),mark(33,35),mark(31,33,false)]);assert.equal(p.bar,37);assert.equal(p.inside,false);});
test('permits entry before future replay begins',()=>{const p=evaluate([mark(28,30),mark(23,25,false)]);assert.equal(p.bar,32);assert.equal(p.inside,true);});
test('uses chronological maximum, not last array element',()=>{assert.equal(evaluate([mark(21,23),mark(30,32,false),mark(25,27,false)]).bar,34);});
test('waits for every marked pivot to be knowable',()=>{assert.equal(evaluate([mark(28,32),mark(30,32,false)]).bar,34);});
test('uses two right candles when no explicit confirmation is recorded',()=>{assert.equal(evaluate([mark(30,undefined)]).bar,34);});
test('no marked pivot or no remaining bars means no entry',()=>{assert.equal(evaluate([]).bar,undefined);assert.equal(evaluate([mark(46,47)]).bar,undefined);});

for(const state of [undefined,"Broken structure"]){
  for(const lastBar of [28,33]){
    test(`noise (${state||"mixed"}) blocks an otherwise valid ${lastBar===28?"visible":"future"} entry`,()=>{
      const marks=[mark(lastBar,lastBar+2),mark(23,25,false)];
      assert.ok(evaluate(marks).bar);
      const p=evaluate(marks,"mixed",state);
      assert.equal(p.bar,undefined);
      assert.equal(p.side,0);
      assert.equal(p.entry,undefined);
      assert.equal(p.stop,undefined);
      assert.equal(p.target,undefined);
      assert.match(p.blocked,/no trade/i);
      assert.ok(p.high>p.low);
      const resultStart=source.indexOf("  function tradeResult("),resultEnd=source.indexOf("  const zone=",resultStart);
      const tradeResult=new Function(source.slice(resultStart,resultEnd)+"\nreturn tradeResult;")();
      assert.equal(tradeResult(bars,p).status,"none");
    });
  }
}

test("breakout noise remains blocked even when future breaks the range",()=>{
  const start=source.indexOf("  function tradeBlock("),end=source.indexOf("  function replayLesson(",start);
  const replayEntry=new Function(source.slice(start,end)+"\nreturn replayEntry;")();
  const p=replayEntry({answer:"mixed",candles:bars.slice(0,36),future:[{open:101,close:120,high:121,low:100}],focusIndex:0},true);
  assert.equal(p.entry,undefined);
  assert.equal(p.bar,undefined);
  assert.ok(p.blocked);
});

const marks=[mark(28,30),mark(23,25,false)];
function closeTo(actual,expected){assert.ok(Math.abs(actual-expected)<1e-8,`expected ${actual} ≈ ${expected}`);}
test("fixed short TP and SL are equal distances and entry is unchanged",()=>{
  const a=evaluate(marks),b=evaluate(marks,"down","Active",37.5);
  assert.equal(b.bar,a.bar);
  assert.equal(b.entry,a.entry);
  closeTo(b.stop-b.entry,37.5);
  closeTo(b.entry-b.target,37.5);
  assert.equal(b.risk,37.5);
});
test("automatic stop and 1:1 target remain unchanged",()=>{
  const p=evaluate(marks);
  assert.equal(p.stop,110);
  closeTo(p.stop-p.entry,p.entry-p.target);
});
test("fixed long TP and SL are equal distances",()=>{
  const history={structure:()=>({answer:'up',state:'Active',marks:[mark(20,22),mark(24,26,false)]})};
  const replay=new Function('history','priceFormat',source.slice(start,end)+'\nreturn emaReplay;')(history,{format:String});
  const invert=b=>({open:200-b.open,close:200-b.close,high:200-b.low,low:200-b.high});
  const p=replay({candles:bars.slice(0,36).map(invert),future:bars.slice(36).map(invert),ema:levels.map(x=>200-x),marks,answer:"up",riskPoints:25});
  assert.equal(p.side,1);
  closeTo(p.entry-p.stop,25);
  closeTo(p.target-p.entry,25);
});
test("fixed settings never create entries on noise rounds",()=>{
  for(const risk of [0.25,25,37.5,100]){
    for(const lastBar of [28,33]){
      const p=evaluate([mark(lastBar,lastBar+2),mark(23,25,false)],"mixed",undefined,risk);
      assert.equal(p.bar,undefined);
      assert.equal(p.stop,undefined);
      assert.equal(p.target,undefined);
      assert.match(p.blocked,/no trade/i);
    }
  }
});
test("replay applies fixed exits to later candles, not the automatic levels",()=>{
  const a=evaluate(marks),b=evaluate(marks,"down",undefined,2);
  const resultStart=source.indexOf("  function tradeResult("),resultEnd=source.indexOf("  const zone=",resultStart);
  const result=new Function(source.slice(resultStart,resultEnd)+"\nreturn tradeResult;")();
  const sample=bars.map(c=>({...c}));
  sample[b.bar-1]={open:b.entry-1,high:b.entry,low:b.entry-1,close:b.entry-1};
  sample[b.bar]={open:b.entry-1,high:b.entry+1,low:b.target,close:b.target};
  assert.equal(result(sample.slice(0,b.bar+1),b).status,"win");
  assert.equal(result(sample.slice(0,b.bar+1),a).status,"open");
});
test("settings validate and keep independent statistics keys",()=>{
  const s=source.indexOf("  function parsePullbackDistance("),e=source.indexOf("  const pullbackRisk=",s);
  const {parsePullbackDistance:parse,pullbackStatsKey:key}=new Function(source.slice(s,e)+"\nreturn {parsePullbackDistance,pullbackStatsKey};")();
  assert.equal(parse(""),null);
  assert.equal(parse("37.50"),37.5);
  assert.equal(parse("0.25"),0.25);
  for(const invalid of ["0","-1","NaN","Infinity","0.001","1000001","25.005"])assert.equal(parse(invalid),undefined);
  assert.equal(key(null),"tsc-replay-v3-pullback");
  assert.notEqual(key(37.5),key(null));
  assert.notEqual(key(37.5),key(50));
});
