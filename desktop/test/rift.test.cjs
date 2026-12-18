'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {asset,validItem,canDraw,mergePage,dashboardSkin,wallpaper,skinArt,appearance,previewAsset}=require('../../assets/rift.js');
const {desktopDocument,resolveAsset}=require('../src/platform-bundle.cjs');
const root=path.resolve(__dirname,'../..');
const item={id:'cosmic-huss',name:'Cosmic Huss',asset_version:1,accent:'#b66afa'};
test('only versioned cloud artwork URLs are accepted',()=>{
 assert.match(asset(item,'frame'),/^https:\/\/uerrtweedpjnputjvjub\.supabase\.co\/storage\/v1\/object\/public\/rift-art\/cosmic-huss\/v1\/frame\.webp$/);
 for(const id of ['../secret','foo/bar','x");alert(1)','https://evil.test'])assert.equal(asset({...item,id},'frame'),'');
 assert.equal(asset({...item,asset_version:0},'frame'),'');
 assert.equal(asset(item,'../x'),'');assert.equal(validItem({...item,accent:'url(evil)'}),false);
});
test('retrieval requires a server-open drop, supply, price and balance',()=>{
 const s={enabled:true,remaining:7,price:100,credits:100};
 assert.equal(canDraw(s,false),true);
 for(const patch of [{enabled:false},{remaining:0},{credits:99},{price:-1},{price:NaN}])assert.equal(canDraw({...s,...patch},false),false);
 assert.equal(canDraw(s,true),false);assert.equal(canDraw(null,false),false);
});
test('keyset pages merge without duplicates or malformed entries',()=>{
 const second={...item,id:'sakura',name:'Sakura'};
 assert.deepEqual(mergePage([item],[{...item,owned:true},second,{id:'../../x'}]).map(i=>i.id),['cosmic-huss','sakura']);
 assert.equal(mergePage([item],[{...item,owned:true}])[0].owned,true);
});
test('desktop bundle injects Rift UI without packaging cloud artwork or exposing backend scripts',()=>{
 const html=desktopDocument('<html><head></head><body></body></html>','');
 assert.match(html,/tsc-desktop tp-desktop/);assert.match(html,/assets\/rift\.js/);assert.match(html,/assets\/rift\.css/);
 const base='https://winningedge24.github.io/tsc-tools/';
 assert.equal(resolveAsset(root,base+'games/rift.html').relative,'games/rift.html');
 assert.equal(resolveAsset(root,base+'rift-art/cosmic-huss/v1/frame.webp').denied,true);
 const p=require('../package.json');
 assert.ok(!p.build.extraResources[0].filter.some(v=>v.startsWith('rift-art')));
});
test('Rift renderer uses only authenticated cloud RPCs and named idempotency keys',()=>{
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8');
 assert.match(js,/rpc\(s,"rift_draw",\{p_request_id:request\}\)/);
 assert.match(js,/rpc\(s,"rift_equip"/);assert.match(js,/if\(!same\(s\)\)return/);
 assert.match(js,/if\(win\.__tscAuth\)authChanged/);
 assert.doesNotMatch(js,/TscCredits\.spend|localStorage\.setItem|requestAnimationFrame/);
});
test('exclusive claim SQL is transactional, server-priced, idempotent, ownership protected',()=>{
 const sql=fs.readFileSync(path.join(root,'supabase/migrations/0011_the_rift.sql'),'utf8');
 assert.match(sql,/unique index.*rift_single_edition.*where exclusive/i);
 assert.match(sql,/unique\(owner,request_id\)/i);assert.match(sql,/rift_drop where id='founders' for update/i);
 assert.match(sql,/balance := balance-drop_row.price/);assert.match(sql,/auth.uid\(\)/);
 assert.match(sql,/foreign key \(owner,cosmetic_id\)/i);
 assert.match(sql,/values \('founders',100\)/);
 assert.match(sql,/order by random\(\) limit 1/);
 assert.match(sql,/revoke all on public.rift_drop,public.rift_catalog,public.rift_ownership,public.rift_equipped from public,anon,authenticated/i);
});
test('every approved art layer is present and the initial cloud asset budget is below 2 MiB',()=>{
 const manifest=require('../../rift-art/manifest.json');
 assert.equal(manifest.ids.length,7);
 const total=manifest.files.reduce((n,f)=>n+fs.statSync(path.join(root,'rift-art',f.path)).size,0);
 assert.ok(total<2*1024*1024);
 assert.equal(manifest.files.length,35);
 for(const id of manifest.ids)for(const layer of ['frame','ornament','avatar','preview'])assert.ok(fs.existsSync(path.join(root,'rift-art',id,'v1',layer+'.webp')));
});

test('Liquidated alone receives the cloud dashboard wallpaper and new preview',()=>{
 const skin={...item,id:'liquidated'};
 assert.equal(dashboardSkin(skin),true);assert.equal(dashboardSkin(item),false);
 assert.match(wallpaper(skin),/liquidated\/v1\/wallpaper-hq\.webp$/);
 assert.equal(wallpaper({...skin,asset_version:2}),'');assert.equal(wallpaper(item),'');
 assert.equal(previewAsset(skin),skinArt(skin,"preview-hq"));assert.equal(previewAsset(item),asset(item,'preview'));
 assert.ok(fs.existsSync(path.join(root,'rift-art/liquidated/v1/wallpaper-hq.webp')));
});


test('Liquidated preferences default on; other skins are unchanged',()=>{
 const skin={...item,id:'liquidated'};
 assert.deepEqual(appearance(null),{premium:true,animated:true});
 assert.deepEqual(appearance({premium:false,animated:false}),{premium:false,animated:false});
 for(const k of ['widget-frame','title','wallpaper-hq','preview-hq']){assert.match(skinArt(skin,k),new RegExp(k+'\\.webp$'));assert.equal(skinArt(item,k),'');}
 const sql=fs.readFileSync(path.join(root,'supabase/migrations/0012_rift_appearance.sql'),'utf8');
 assert.match(sql,/foreign key\(owner,cosmetic_id\) references public.rift_ownership/);
 assert.match(sql,/e.owner=uid and e.cosmetic_id='liquidated'/);
 assert.match(sql,/revoke all on public.rift_appearance from public,anon,authenticated/);
});
