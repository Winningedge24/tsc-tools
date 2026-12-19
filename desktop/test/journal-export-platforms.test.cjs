'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../../journal/export-platforms.js');

test('only verified workspace links are offered; native exports never open a website',()=>{
 const links=E.platforms.filter(p=>p.url).map(p=>p.url);
 assert.deepEqual(links,['https://www.topstepx.com/login','https://trader.tradovate.com/','https://web.ninjatrader.com/']);
 assert.match(E.get('topstepx').steps,/Trades.*Export/);
 assert.match(E.get('tradovate').steps,/Performance.*Download Report/);
 assert.match(E.get('rithmic').steps,/Qty Filled.*Avg Fill Price/);
 assert.equal(E.get('other').url,undefined);
 assert.equal(E.get('ninjatrader-desktop').url,undefined);
 assert.equal(E.get('https://malicious.example'),null);
});
test('embedded export reuses the same tab and maximizes without editing the saved layout',async()=>{
 const calls=[];
 const bridge={
  openTab:async config=>{calls.push(config);return {ok:true,tab:{id:'old-tab'},state:{maximizedTabId:null}};},
  toggleMaximize:async id=>{calls.push(id);return {ok:true};}
 };
 const result=await E.open('tradovate',bridge,()=>assert.fail('embedded does not open an external window'));
 assert.equal(result.ok,true);
 assert.equal(result.desktop,true);
 assert.deepEqual(calls,[{platformKey:'tradovate',name:'Tradovate',url:'https://trader.tradovate.com/',newTab:false},'old-tab']);
});
test('already maximized and detached sessions are not toggled again',async()=>{
 for (const tab of [{id:'a',detached:false},{id:'a',detached:true}]) {
  const bridge={openTab:async()=>({ok:true,tab,state:{maximizedTabId:tab.detached?null:'a'}}),toggleMaximize:()=>assert.fail('unnecessary maximization')};
  assert.equal((await E.open('topstepx',bridge)).ok,true);
 }
});
test('web uses the fixed platform URL and keeps manual import available; failures surface',async()=>{
 const opened=[];
 assert.equal((await E.open('ninjatrader-web',null,url=>opened.push(url))).ok,true);
 assert.deepEqual(opened,['https://web.ninjatrader.com/']);
 for(const id of ['rithmic','ninjatrader-desktop','other','unknown'])assert.equal((await E.open(id,null,url=>opened.push(url))).ok,false);
 assert.equal(opened.length,1);
 assert.deepEqual(await E.open('topstepx',{openTab:async()=>({ok:false,error:'Too many tabs'})}),{ok:false,error:'Too many tabs'});
});
