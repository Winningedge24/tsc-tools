'use strict';
// Optional integration check: node scripts/test-rift-browser.cjs.
// Requires Playwright and Chromium, runs solely against fixture cloud responses.
const {chromium}=require('playwright');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {desktopDocument}=require('../desktop/src/platform-bundle.cjs');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 const fixtureItem={id:'cosmic-huss',name:'Cosmic Huss',edition:'The Celestial King',accent:'#b66afa',asset_version:1,exclusive:true,published:true};
 const catalog=['cosmic-huss','67-glitch','black-diamond','sakura','liquidated','starlight-muse','dink-dynasty'].map((id,i)=>({...fixtureItem,id,name:['Cosmic Huss','67','Black Diamond','Sakura','Liquidated','Starlight Muse','Dink Dynasty'][i]}));
 const server={credits:300,owned:[],equipped:null,receipts:new Map(),unknownOnce:true,drawCalls:0,enabled:false};
 const initialUid='11111111-aaaa-4000-8000-111111111111';
 const snapshot=uid=>({credits:uid===initialUid?server.credits:0,bank_returned:0,price:100,enabled:server.enabled,remaining:7-server.owned.length,
  equipped:uid===initialUid?server.equipped:null,inventory:uid===initialUid?server.owned:[],
  catalog:catalog.map(x=>({...x,owned:uid===initialUid&&server.owned.some(y=>y.id===x.id),claimed:server.owned.some(y=>y.id===x.id)}))});
 await page.exposeBinding('fixtureRpc',(_source,uid,name,args)=>{
   if(name==='rift_state')return {data:snapshot(uid)};
   if(name==='rift_draw'){
     server.drawCalls++;const key=args.p_request_id;
     if(server.receipts.has(key))return {data:server.receipts.get(key)};
     const item={...fixtureItem,ownership_id:'test-ownership',acquired_at:'2026-12-18T00:00:00Z'};
     server.owned.push(item);server.credits-=100;
     const data={item,credits:server.credits,bank_returned:100,charged:100};server.receipts.set(key,data);
     if(server.unknownOnce){server.unknownOnce=false;return {error:{message:'network lost after commit'}};}
     return {data};
   }
   if(name==='rift_equip'){server.equipped=server.owned.find(x=>x.id===args.p_cosmetic_id)||null;return {data:snapshot(uid)};}
   return {error:{message:'Unknown RPC'}};
 });
 await page.addInitScript(({uid})=>{
   window.TscCredits={syncFromServer:(amount)=>window.testCredits=amount};
   window.TSC_CLOUD_CLIENT_PROMISE=Promise.resolve(null);
   window.testSetAccount=(id)=>{const client={rpc:(name,args)=>window.fixtureRpc(id,name,args||{})};window.__tscAuth={user:id?{id}:null,client};document.dispatchEvent(new CustomEvent('tsc-auth',{detail:window.__tscAuth}));};
   window.__tscAuth={user:{id:uid},client:{rpc:(name,args)=>window.fixtureRpc(uid,name,args||{})}};
 },{uid:initialUid});
 await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname.endsWith('supabase.co')){
     const marker='/storage/v1/object/public/rift-art/';
     if(!u.pathname.startsWith(marker))return route.abort();
     const img=path.resolve(root,'rift-art',u.pathname.slice(marker.length)); if(!img.startsWith(root+'/rift-art/')||!fs.existsSync(img))return route.abort();
     return route.fulfill({body:fs.readFileSync(img),contentType:'image/webp'});
   }
   if(u.hostname!=='winningedge24.github.io')return route.abort();
   const rel=u.pathname.replace(/^\/tsc-tools\//,'');let file=path.resolve(root,rel);
   if(rel==='games/rift.html'){
     const body=fs.readFileSync(file,'utf8').replace(/<script[^>]+src="[^"]+"[^>]*><\/script>/g,'');
     const css=fs.readFileSync(path.join(root,'desktop/ui/workspace.css'),'utf8');
     return route.fulfill({contentType:'text/html',body:desktopDocument(body,css)});
   }
   if(!file.startsWith(root+'/')||!fs.existsSync(file))return route.fulfill({status:404,body:'not found'});
   return route.fulfill({path:file});
 });
 await page.goto('https://winningedge24.github.io/tsc-tools/games/rift.html');
 await page.waitForFunction(()=>document.querySelector('#rift-catalog .rift-item'));
 assert.equal(await page.locator('#rift-retrieve').isDisabled(),true);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.waitForFunction(()=>document.querySelector('#rift-portal').getAnimations({subtree:true}).some(a=>a.playState==='running'));
 assert.equal(await page.locator('#rift-aperture').isVisible(),true);
 assert.equal(await page.locator('#rift-reward').isVisible(),false);
 assert.equal(await page.locator('#rift-card').count(),0);
 await page.click('#rift-preview');
 await page.locator('#rift-portal.is-drawing').waitFor();
 await page.waitForFunction(()=>document.querySelector('#rift-hand').getAnimations().some(a=>a.animationName==='rift-hand-enter'));
 assert.equal(await page.locator('#rift-reward').isVisible(),false);
 await page.locator('#rift-portal.is-revealing').waitFor();
 await page.waitForFunction(()=>document.querySelector('#rift-reward').getAnimations().some(a=>a.animationName==='rift-reward-emerge'));
 assert.ok((await page.locator('#rift-reward').evaluate(e=>e.style.backgroundImage)).includes('cosmic-huss'));
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#rift-reward')).opacity)>.95);
 await page.screenshot({path:'/tmp/rift-browser-reveal.png'});
 await page.waitForFunction(()=>!document.querySelector('#rift-preview').disabled);
 assert.equal(await page.locator('#rift-reward').isVisible(),false);
 assert.equal(server.drawCalls,0);assert.equal(server.credits,300);assert.equal(server.owned.length,0);
 assert.equal(await page.locator('#rift-result').evaluate(el=>el.open),false);
 await page.click('[data-rift-tab="inventory"]');
 assert.equal(await page.locator('#rift-portal').evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.playState==='running').length),0);
 await page.click('[data-rift-tab="collection"]');
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForFunction(()=>document.querySelector('#rift-portal').getAnimations({subtree:true}).length===0);
 server.enabled=true;
 await page.evaluate(uid=>window.testSetAccount(uid),initialUid);
 await page.waitForFunction(()=>document.querySelector('#rift-retrieve').disabled===false);
 console.log('Closed-drop demo, ambient motion, reduced motion and zero credit spending passed.');
 await page.screenshot({path:'/tmp/rift-browser-preview.png'});
 await page.click('#rift-retrieve');await page.click('#rift-confirm-draw');
 await page.getByRole('button',{name:'Recover retrieval'}).waitFor();
 await page.click('#rift-retrieve');
 await page.locator('#rift-result[open]').waitFor();
 assert.equal(server.drawCalls,2);assert.equal(server.credits,200);assert.equal(server.owned.length,1);
 await page.click('#rift-equip-result');await page.waitForFunction(()=>document.documentElement.classList.contains('tp-rift-equipped'));
 await page.evaluate(()=>window.testSetAccount(null));
 await page.waitForFunction(()=>!document.documentElement.classList.contains('tp-rift-equipped'));
 await page.evaluate(uid=>window.testSetAccount(uid),initialUid);
 await page.waitForFunction(()=>document.documentElement.classList.contains('tp-rift-equipped'));
 await page.click('[data-rift-tab="inventory"]');
 await page.getByRole('button',{name:'Restore default'}).click();
 await page.waitForFunction(()=>!document.documentElement.classList.contains('tp-rift-equipped'));
 const metrics=await page.evaluate(()=>({activeAnimations:document.getAnimations().filter(a=>a.playState==='running').length,
   loadedImages:[...document.images].filter(i=>i.naturalWidth>0).length}));
 assert.equal(metrics.activeAnimations,0);
 console.log('Browser flow passed:',{retryPreservedOwnership:true,signoutCleared:true,signinRestored:true,...metrics});
 await page.setViewportSize({width:850,height:650});await page.click('[data-rift-tab="collection"]');
 const bounds=await page.locator('#rift-portal').boundingBox();
 assert.ok(bounds.width>0&&bounds.x+bounds.width<=851);
 console.log('Compact viewport passed.');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
