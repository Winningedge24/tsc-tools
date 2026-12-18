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
test('every approved art layer is present and the complete cloud asset budget is below 5 MiB',()=>{
 const manifest=require('../../rift-art/manifest.json');
 assert.equal(manifest.ids.length,7);
 const total=manifest.files.reduce((n,f)=>n+fs.statSync(path.join(root,'rift-art',f.path)).size,0);
 assert.ok(total<5*1024*1024);
 assert.equal(manifest.files.length,53);
 for(const id of manifest.ids)for(const layer of ['frame','ornament','avatar','preview'])assert.ok(fs.existsSync(path.join(root,'rift-art',id,'v1',layer+'.webp')));
});

test('all seven founder skins resolve their own cloud artwork; unknown designs use their normal frames',()=>{
 const ids=require('../../rift-art/manifest.json').ids;
 for(const id of ids){
   const skin={...item,id};
   assert.equal(dashboardSkin(skin),true);
   for(const k of ['wallpaper-hq','widget-frame','preview-hq']){
     assert.ok(skinArt(skin,k).endsWith('/'+id+'/v1/'+k+'.webp'));
     assert.ok(fs.existsSync(path.join(root,'rift-art',id,'v1',k+'.webp')));
   }
   assert.equal(previewAsset(skin),skinArt(skin,'preview-hq'));
 }
 assert.equal(dashboardSkin({...item,id:'unknown'}),false);
 assert.equal(wallpaper({...item,asset_version:2}),'');
 assert.equal(previewAsset({...item,id:'unknown'}),asset({...item,id:'unknown'},'preview'));
});
test('appearance defaults on and updates are gated by current equipped ownership',()=>{
 assert.deepEqual(appearance(null),{premium:true,animated:true});
 assert.deepEqual(appearance({premium:false,animated:false}),{premium:false,animated:false});
 const sql=fs.readFileSync(path.join(root,'supabase/migrations/0014_rift_founders_skins.sql'),'utf8');
 assert.match(sql,/e.owner=uid and e.cosmetic_id in/);
 assert.match(sql,/values\(uid,equipped_id,p_premium,p_animated\)/);
 assert.match(sql,/name='Waifu'.*id='starlight-muse'/);
 assert.match(sql,/revoke all on function public.rift_set_appearance/);
});
