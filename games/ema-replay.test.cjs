'use strict';
// Run with node --test games/ema-replay.test.cjs
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'game.js'),'utf8');
const start=source.indexOf('  function emaReplay(read){'),end=source.indexOf('  function showReplay()',start);
const bars=Array.from({length:48},(_,i)=>({open:99-i*.1,high:101-i*.1,low:96-i*.1,close:98-i*.1}));
const levels=bars.map((b,i)=>100-i*.1);
const mark=(bar,confirm,above=true)=>({bar,confirm,above,price:above?110:80});
function evaluate(marks){
  const history={structure:()=>({answer:'down',state:'Active',marks:[mark(20,22),mark(24,26,false)]})};
  const replay=new Function('history','priceFormat',source.slice(start,end)+'\nreturn emaReplay;')(history,{format:String});
  return replay({candles:bars.slice(0,36),future:bars.slice(36),ema:levels,marks});
}
test('does not enter before last dot or its confirmation',()=>{const p=evaluate([mark(28,30),mark(33,35),mark(31,33,false)]);assert.equal(p.bar,37);assert.equal(p.inside,false);});
test('permits entry before future replay begins',()=>{const p=evaluate([mark(28,30),mark(23,25,false)]);assert.equal(p.bar,32);assert.equal(p.inside,true);});
test('uses chronological maximum, not last array element',()=>{assert.equal(evaluate([mark(21,23),mark(30,32,false),mark(25,27,false)]).bar,34);});
test('waits for every marked pivot to be knowable',()=>{assert.equal(evaluate([mark(28,32),mark(30,32,false)]).bar,34);});
test('uses two right candles when no explicit confirmation is recorded',()=>{assert.equal(evaluate([mark(30,undefined)]).bar,34);});
test('no marked pivot or no remaining bars means no entry',()=>{assert.equal(evaluate([]).bar,undefined);assert.equal(evaluate([mark(46,47)]).bar,undefined);});
