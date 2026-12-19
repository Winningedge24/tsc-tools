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
 const s={enabled:true,remaining:7,price:30,credits:30};
 assert.equal(canDraw(s,false),true);
 for(const patch of [{enabled:false},{remaining:0},{credits:29},{price:-1},{price:NaN}])assert.equal(canDraw({...s,...patch},false),false);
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

test('Rift retrieval costs 30 credits: 29 is blocked, 30 is allowed',()=>{
 const s={enabled:true,remaining:7,price:30,credits:29};
 assert.equal(canDraw(s,false),false);
 assert.equal(canDraw({...s,credits:30},false),true);
 assert.equal(canDraw({...s,credits:31},false),true);
 const root2=root;
 const mig=fs.readFileSync(path.join(root2,'supabase/migrations/0016_rift_cost_30.sql'),'utf8');
 assert.match(mig,/update public\.rift_drop set price = 30 where id = 'founders';/);
 const html=fs.readFileSync(path.join(root2,'games/rift.html'),'utf8');
 assert.match(html,/Retrieve cosmetic · 30 credits/);
 assert.doesNotMatch(html,/Retrieve cosmetic · 100 credits/);
 const js=fs.readFileSync(path.join(root2,'assets/rift.js'),'utf8');
 assert.match(js,/\(state\?s\.price:30\)/);
 const sqlTest=fs.readFileSync(path.join(root2,'supabase/tests/rift.sql'),'utf8');
 assert.match(sqlTest,/values\(a,60\),\(b,30\),\(c,29\)/);
});

test('1-of-1 Husbando / Waifu PFP collection: all 20 IDs, WebP assets, manifest, and migration are valid',()=>{
 const {PFP_IDS,isPfp,pfpAsset}=require('../../assets/rift.js');
 const expected=[
   'pfp-sakura-scalper',
   'pfp-neko-bull-girl',
   'pfp-drive-thru-waifu',
   'pfp-matcha-maid-trader',
   'pfp-kitsune-market-spirit',
   'pfp-sleepy-3am-kawaii',
   'pfp-boba-arcade-girl',
   'pfp-diamond-princess',
   'pfp-shiba-hoodie-cutie',
   'pfp-moon-witch-trader',
   'pfp-fries-in-the-bag',
   'pfp-this-is-fine-trader',
   'pfp-3am-chart-zombie',
   'pfp-bought-the-exact-top',
   'pfp-praying-at-support',
   'pfp-100x-leverage-panic',
   'pfp-unbreakable-diamond-hands',
   'pfp-cup-ramen-whale',
   'pfp-money-printer-go-brrr',
   'pfp-exit-liquidity-salute',
 ];
 assert.deepEqual(PFP_IDS,expected);
 const manifest=require('../../rift-art/pfps/manifest.json');
 assert.equal(manifest.drop,'meme-pfps');
 assert.equal(manifest.version,1);
 assert.deepEqual(manifest.ids,expected);
 assert.equal(manifest.files.length,40);
 assert.equal(manifest.title,'Husbando / Waifu Collection');
 assert.equal(expected.length,20);
 assert.equal(expected.filter(id=>id.startsWith('pfp-')).length,20);
 // The retired 10 animal/meme PFPs are gone from art, code, and the migration seed.
 const oldIds=["pfp-3am-chart-stare", "pfp-drive-thru-legend", "pfp-diamond-ape", "pfp-this-is-fine-shiba", "pfp-fed-printer-owl", "pfp-galaxy-brain-cat", "pfp-margin-call-reaper", "pfp-ramen-bull", "pfp-clown-bear", "pfp-leverage-samurai"];
 const artDirs=fs.readdirSync(path.join(root,'rift-art','pfps')).filter(n=>n!=='manifest.json').sort();
 assert.deepEqual(artDirs,[...expected].sort());
 let total=0;
 for(const f of manifest.files){
   const full=path.join(root,'rift-art',f.path);
   assert.ok(fs.existsSync(full),f.path);
   const raw=fs.readFileSync(full);
   assert.equal(raw.length,f.bytes,f.path);
   assert.equal(raw.toString('ascii',8,12),'WEBP',f.path);
   total+=raw.length;
 }
 assert.ok(total<5*1024*1024);
 for(const id of expected){
   const pfp={id,drop_id:'meme-pfps',name:'Test',asset_version:1,accent:'#22d3ee'};
   assert.equal(isPfp(pfp),true);
   assert.equal(dashboardSkin(pfp),false);
   assert.equal(wallpaper(pfp),'');
   assert.match(pfpAsset(pfp,'512'),new RegExp('/rift-art/pfps/'+id+'/v1/avatar-512\.webp$'));
   assert.match(pfpAsset(pfp,'160'),new RegExp('/rift-art/pfps/'+id+'/v1/avatar-160\.webp$'));
   assert.equal(previewAsset(pfp),pfpAsset(pfp,'512'));
 }
 assert.equal(isPfp(item),false);
 assert.equal(pfpAsset(item,'512'),'');
 assert.equal(pfpAsset({id:'pfp-diamond-princess',asset_version:1},'999'),'');
 const sql=fs.readFileSync(path.join(root,'supabase/migrations/0018_rift_meme_pfp_collection.sql'),'utf8');
 assert.match(sql,/values \('meme-pfps', 30, false\)/i);
 assert.match(sql,/create table if not exists public\.rift_equipped_pfp/i);
 assert.match(sql,/create or replace function public\.rift_draw_pfp/i);
 assert.match(sql,/create or replace function public\.rift_equip_pfp/i);
 assert.match(sql,/c\.drop_id <> 'meme-pfps'/i);
 assert.match(sql,/c\.drop_id = 'meme-pfps'/i);
 for(const id of expected) assert.ok(sql.includes("'"+id+"'"),'migration missing '+id);
 const seeded=[...sql.matchAll(/\('([a-z0-9-]+)',\s*'meme-pfps',\s*'([^']+)',\s*'([^']+)'/g)];
 assert.deepEqual(seeded.map(m=>m[1]).sort(),[...expected].sort());
 assert.equal(seeded.filter(m=>m[3].startsWith('Waifu')).length,10);
 assert.equal(seeded.filter(m=>m[3].startsWith('Husbando')).length,10);
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8');
 const html=fs.readFileSync(path.join(root,'games/rift.html'),'utf8');
 for(const id of oldIds){assert.ok(!expected.includes(id));assert.equal(isPfp({id,asset_version:1}),false,id);assert.ok(!js.includes('"'+id+'"'),'rift.js still references '+id);}
 assert.match(html,/Husbando \/ Waifu Collection/);
 assert.match(js,/Husbando \/ Waifu Collection \(1\/1\)/);
 assert.doesNotMatch(html,/Meme Profile Pics/);
});

test('equipping and unequipping a 1-of-1 PFP updates avatars independently of dashboard skin',()=>{
 const {applyPfp,pfpAsset}=require('../../assets/rift.js');
 function makeClassList(initial){
   const set=new Set(initial||[]);
   return {
     add(...cs){cs.forEach(c=>set.add(c));},
     remove(...cs){cs.forEach(c=>set.delete(c));},
     contains(c){return set.has(c);},
   };
 }
 function makeEl(classes,src,hidden){
   const attrs=new Map();
   if(src) attrs.set('src',src);
   return {
     classList:makeClassList(classes),
     dataset:{},
     hidden:!!hidden,
     getAttribute(k){return attrs.has(k)?attrs.get(k):null;},
     setAttribute(k,v){attrs.set(k,String(v));},
     removeAttribute(k){attrs.delete(k);},
   };
 }
 const sidebarImg=makeEl(['site-auth-avatar'],'https://cdn.example/discord.png',false);
 const popoverImg=makeEl(['site-profile-avatar'],'https://cdn.example/discord.png',false);
 const visionImg=makeEl(['vision-avatar-img'],'',true);
 const visionMark=makeEl(['vision-avatar-mark'],'',false);
 const allEls=[sidebarImg,popoverImg,visionImg,visionMark];
 const doc={
   documentElement:{
     classList:makeClassList(['tsc-desktop','tp-rift-equipped','tp-rift-skin']),
     dataset:{riftSkin:'cosmic-huss'},
   },
   querySelectorAll(sel){
     if(sel.includes('.site-auth-avatar')) return [sidebarImg,popoverImg,visionImg];
     if(sel.includes('.vision-avatar-mark')) return [visionMark];
     if(sel.includes('data-rift-pfp-applied')) return allEls.filter(e=>e.dataset.riftPfpApplied==='1');
     if(sel.includes('data-rift-pfp-mark')) return allEls.filter(e=>e.dataset.riftPfpMark==='1');
     return [];
   },
 };
 const pfp={id:'pfp-unbreakable-diamond-hands',drop_id:'meme-pfps',name:'Unbreakable Diamond Hands',asset_version:1,accent:'#38bdf8'};
 applyPfp(doc,pfp);
 // Dashboard skin state is completely untouched
 assert.equal(doc.documentElement.classList.contains('tp-rift-equipped'),true);
 assert.equal(doc.documentElement.classList.contains('tp-rift-skin'),true);
 assert.equal(doc.documentElement.dataset.riftSkin,'cosmic-huss');
 // PFP is applied to all avatar surfaces
 assert.equal(doc.documentElement.classList.contains('tp-rift-pfp-equipped'),true);
 assert.equal(doc.documentElement.dataset.riftPfp,'pfp-unbreakable-diamond-hands');
 assert.equal(sidebarImg.getAttribute('src'),pfpAsset(pfp,'160'));
 assert.equal(popoverImg.getAttribute('src'),pfpAsset(pfp,'160'));
 assert.equal(visionImg.getAttribute('src'),pfpAsset(pfp,'512'));
 assert.equal(visionImg.hidden,false);
 assert.equal(visionMark.hidden,true);
 // Unequipping restores original avatars while keeping dashboard skin intact
 applyPfp(doc,null);
 assert.equal(doc.documentElement.classList.contains('tp-rift-pfp-equipped'),false);
 assert.equal(doc.documentElement.dataset.riftPfp,undefined);
 assert.equal(doc.documentElement.classList.contains('tp-rift-skin'),true);
 assert.equal(doc.documentElement.dataset.riftSkin,'cosmic-huss');
 assert.equal(sidebarImg.getAttribute('src'),'https://cdn.example/discord.png');
 assert.equal(sidebarImg.hidden,false);
 assert.equal(visionImg.getAttribute('src'),null);
 assert.equal(visionImg.hidden,true);
 assert.equal(visionMark.hidden,false);
});

test('Portal v2 full-body summoning assets, manifest, and URL resolver are valid and zero-bloat',()=>{
 const crypto=require('node:crypto');
 const {portalAsset,PORTAL_VERSION,PORTAL_CLIMAX_SEC}=require('../../assets/rift.js');
 assert.equal(PORTAL_VERSION,2);
 assert.equal(PORTAL_CLIMAX_SEC,6.5,'Reveal fires at 6.5s when the grab-and-throw clip reaches pure white');
 assert.match(portalAsset('backdrop'),/^https:\/\/uerrtweedpjnputjvjub\.supabase\.co\/storage\/v1\/object\/public\/rift-art\/portal\/v2\/backdrop\.webp$/);
 assert.match(portalAsset('mp4'),/^https:\/\/uerrtweedpjnputjvjub\.supabase\.co\/storage\/v1\/object\/public\/rift-art\/portal\/v2\/pull\.mp4$/);
 assert.match(portalAsset('webm'),/^https:\/\/uerrtweedpjnputjvjub\.supabase\.co\/storage\/v1\/object\/public\/rift-art\/portal\/v2\/pull\.webm$/);
 assert.equal(portalAsset('hand'),'');
 assert.equal(portalAsset('../secret'),'');
 const manifest=require('../../rift-art/portal/manifest.json');
 assert.equal(manifest.version,2);
 assert.equal(manifest.files.length,4);
 let total=0;
 for(const f of manifest.files){
   const full=path.join(root,'rift-art',f.path);
   assert.ok(fs.existsSync(full),f.path);
   const raw=fs.readFileSync(full);
   assert.equal(raw.length,f.bytes,f.path);
   assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),f.sha256,f.path);
   if(f.path.endsWith('.webp')) assert.equal(raw.toString('ascii',8,12),'WEBP',f.path);
   if(f.path.endsWith('.mp4')) assert.equal(raw.toString('ascii',4,8),'ftyp',f.path);
   if(f.path.endsWith('.webm')) assert.deepEqual([...raw.subarray(0,4)],[0x1a,0x45,0xdf,0xa3],f.path);
   if(f.path.endsWith('.mp3')) assert.ok(raw.toString('ascii',0,3)==='ID3'||(raw[0]===0xff&&(raw[1]&0xe0)===0xe0),f.path);
   total+=raw.length;
 }
 assert.ok(total<5*1024*1024,'Portal v2 assets exceed 5 MiB budget');
 assert.equal(resolveAsset(root,'https://winningedge24.github.io/tsc-tools/rift-art/portal/v2/pull.mp4').denied,true);
});

test('Rift removes static cutout hand.webp and wires full-body video + holographic reveal contracts',()=>{
 const html=fs.readFileSync(path.join(root,'games/rift.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'assets/rift.css'),'utf8');
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8');
 // Static cutout hand is completely removed from HTML, CSS, and JS
 assert.doesNotMatch(html,/rift-hand|hand\.webp/);
 assert.doesNotMatch(css,/\.rift-hand|rift-hand-(ready|enter|pull)/);
 assert.doesNotMatch(js,/rift-hand|portal\/v1\/hand\.webp|portal\/v1\/backdrop\.webp/);
 // Seamless <video> summoning element + holographic reveal card markup
 assert.match(html,/<video[^>]+id="rift-pull-video"[^>]*playsinline[^>]*preload="metadata"/);
 assert.doesNotMatch(html,/<video[^>]+id="rift-pull-video"[^>]*\smuted/,'Summoning video plays with sound by default');
 assert.match(html,/id="rift-holo-card"/);
 assert.match(html,/id="rift-holo-badge"/);
 assert.match(html,/id="rift-holo-img"/);
 assert.match(html,/id="rift-holo-title"/);
 assert.match(html,/id="rift-holo-subtitle"/);
 assert.match(html,/id="rift-holo-equip"/);
 assert.match(html,/id="rift-holo-close"/);
 // Preview animation and Skip animation contracts
 assert.match(html,/id="rift-preview"[^>]*>Preview animation</);
 assert.match(html,/id="rift-skip"[^>]*hidden>Skip animation</);
 assert.match(js,/portalAsset\("backdrop"\)/);
 assert.match(js,/portalAsset\("webm"\)/);
 assert.match(js,/portalAsset\("mp4"\)/);
 assert.match(js,/1\/1 PFP/);
 assert.match(js,/1\/1 SKIN/);
 assert.match(js,/prefers-reduced-motion: reduce/);
 // Holographic reveal CSS covers both PFP circular halo and Skin 16:9 card + shockwave + reduced motion
 assert.match(css,/\.rift-pull-video/);
 assert.match(css,/\.rift-shockwave/);
 assert.match(css,/\.rift-holo-card/);
 assert.match(css,/\.rift-portal\.is-pfp-reveal \.rift-holo-halo/);
 assert.match(css,/@media \(prefers-reduced-motion:reduce\)/);
});

const riftApi=require('../../assets/rift.js');

test('Portal v2 grab-and-throw clip keeps its audio streams and manifest records the 6.5s white-flash climax with audio',()=>{
 const manifest=require('../../rift-art/portal/manifest.json');
 assert.equal(manifest.climaxMs,6500);
 assert.equal(manifest.climaxSeconds,6.5);
 assert.equal(manifest.whiteFlash,true);
 assert.equal(manifest.hasAudio,true);
 assert.equal(riftApi.PORTAL_CLIMAX_MS,6500);
 const mp4=fs.readFileSync(path.join(root,'rift-art/portal/v2/pull.mp4'));
 const webm=fs.readFileSync(path.join(root,'rift-art/portal/v2/pull.webm'));
 assert.ok(mp4.includes(Buffer.from('mp4a')),'pull.mp4 must contain an AAC audio track');
 assert.ok(mp4.includes(Buffer.from('soun')),'pull.mp4 must contain an audio handler');
 assert.ok(webm.includes(Buffer.from('A_OPUS')),'pull.webm must contain an Opus audio track');
 for(const f of manifest.files) if(/pull\.(mp4|webm)$/.test(f.path)) assert.equal(f.hasAudio,true,f.path);
 // Backdrop is frame 0 of the clip: a 1280x720 WebP in the 120-160 KiB budget.
 const backdrop=fs.readFileSync(path.join(root,'rift-art/portal/v2/backdrop.webp'));
 assert.ok(backdrop.length>=110*1024 && backdrop.length<=170*1024);
});

test('Rift sound preference defaults to on and persists Sound On / Muted',()=>{
 const {readSoundPref,writeSoundPref,RIFT_SOUND_KEY}=riftApi;
 const store=new Map();
 const storage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v))};
 assert.equal(RIFT_SOUND_KEY,'tsc-rift-sound');
 assert.equal(readSoundPref(storage),true,'default is Sound On');
 assert.equal(readSoundPref(null),true);
 writeSoundPref(storage,false);
 assert.equal(store.get(RIFT_SOUND_KEY),'off');
 assert.equal(readSoundPref(storage),false);
 writeSoundPref(storage,true);
 assert.equal(readSoundPref(storage),true);
 const broken={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
 assert.equal(readSoundPref(broken),true);
 assert.equal(writeSoundPref(broken,false),false);
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8').replace(/\r\n/g,'\n');
 const html=fs.readFileSync(path.join(root,'games/rift.html'),'utf8');
 assert.match(html,/id="rift-sound-toggle"[^>]*aria-pressed="true"/);
 assert.match(js,/soundBtn\.addEventListener\("click"/);
 assert.match(js,/writeSoundPref\(riftStorage,soundOn\)/);
 assert.match(js,/v\.muted=!soundOn/);
});

test('Rift sound toggle pill stays obsidian dark with cyan/purple accents',()=>{
 const css=fs.readFileSync(path.join(root,'assets/rift.css'),'utf8').replace(/\r\n/g,'\n');
 const start=css.indexOf('.rift-sound-toggle {');
 assert.ok(start>=0,'sound toggle styles missing');
 const rules=css.slice(start);
 assert.match(rules,/background:rgba\(13,15,30,\.85\)/);
 assert.match(rules,/rgba\(34,211,238/);
 assert.doesNotMatch(rules,/background:\s*(#fff\b|#ffffff|white|#f[0-9a-f]{5}|rgba\(255)/i);
});

test('unmuted playback falls back to muted playback when autoplay policy rejects',()=>{
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8').replace(/\r\n/g,'\n');
 assert.match(js,/p\.catch\(retryMuted\)/);
 assert.match(js,/err\.name==="NotAllowedError"&&!v\.muted/);
 assert.match(js,/v\.muted=true;\s*\n\s*var p2=v\.play\(\);/);
 assert.match(js,/p2\.catch\(fallback\)/);
 assert.match(js,/playRiftSummonFallback\(win,soundOn\)/);
});

function fakeAudioWindow(){
 const log={osc:0,started:0};
 const param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}});
 const node=extra=>Object.assign({connect(){}},extra||{});
 class FakeCtx{
  constructor(){this.currentTime=0;this.state='running';this.destination={};}
  resume(){return Promise.resolve();}
  createOscillator(){log.osc++;return node({type:'sine',frequency:param(),start(){log.started++;},stop(){}});}
  createGain(){return node({gain:param()});}
  createBiquadFilter(){return node({type:'',frequency:param()});}
  createDynamicsCompressor(){return node({threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()});}
 }
 return {win:{AudioContext:FakeCtx},log};
}

test('reveal, equip and fallback chimes synthesize safely and honor mute + headless environments',()=>{
 const {playRiftRevealChime,playRiftEquipChime,playRiftSummonFallback}=riftApi;
 // Headless / no AudioContext: never throws.
 assert.equal(playRiftRevealChime({},true),false);
 assert.equal(playRiftEquipChime(undefined,true),false);
 assert.equal(playRiftSummonFallback({AudioContext:function(){throw Error('no audio');}},true),false);
 const a=fakeAudioWindow();
 assert.equal(playRiftRevealChime(a.win,false),false,'muted toggle silences the reveal chime');
 assert.equal(a.log.osc,0);
 assert.equal(playRiftRevealChime(a.win,true),true);
 assert.ok(a.log.started>=8,'crystalline reveal chime layers multiple partials');
 const before=a.log.started;
 assert.equal(playRiftEquipChime(a.win,true),true);
 assert.ok(a.log.started>before);
 assert.equal(playRiftEquipChime(a.win,false),false);
 assert.equal(playRiftSummonFallback(a.win,true),true);
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8').replace(/\r\n/g,'\n');
 // Reveal chime fires exactly when the holographic card appears (preview + real retrieval).
 assert.equal((js.match(/portal\.classList\.add\("is-revealing"\);\s*\n\s*buildCelestialSparkles\(\);\s*\n\s*playRiftRevealChime\(win,soundOn\);/g)||[]).length,2);
 assert.match(js,/if\(id&&shop\)playRiftEquipChime\(win,soundOn\);/);
});

test('Rift grab-and-throw reveal uses the 6.5s climax, ended fallback, and a pure white-flash overlay that dissolves',()=>{
 const html=fs.readFileSync(path.join(root,'games/rift.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'assets/rift.css'),'utf8');
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8');
 assert.match(js,/var PORTAL_CLIMAX_SEC = 6\.5;/);
 assert.match(js,/var PORTAL_CLIMAX_MS = 6500;/);
 assert.match(js,/function onTime\(\)\{if\(v\.currentTime>=PORTAL_CLIMAX_SEC\)fire\(\);\}/);
 assert.match(js,/function onEnded\(\)\{fire\(\);\}/);
 assert.match(js,/v\.addEventListener\("ended",onEnded\)/);
 // Safety fallback must not pre-empt the 6.5s white-flash climax.
 assert.match(js,/videoSafetyTimer=win\.setTimeout\(fire,PORTAL_CLIMAX_MS\+5500\)/);
 // Dedicated full-stage white-flash overlay inside the Rift stage.
 assert.match(html,/<div class="rift-whiteflash" id="rift-whiteflash" aria-hidden="true"><\/div>/);
 const wf=css.slice(css.indexOf('.rift-whiteflash {'));
 assert.ok(css.indexOf('.rift-whiteflash {')>=0,'white-flash styles missing');
 assert.match(wf,/background:#ffffff/);
 assert.match(wf,/pointer-events:none/);
 assert.match(css,/\.rift-portal\.is-revealing \.rift-whiteflash \{\s*visibility:visible;\s*animation:rift-whiteflash-dissolve \.75s linear both;/);
 const kf=css.slice(css.indexOf('@keyframes rift-whiteflash-dissolve'));
 assert.match(kf,/0%\{opacity:1/);
 assert.match(kf,/33\.34%\{opacity:1/);
 assert.match(kf,/100%\{opacity:0/);
 // Holo card pops forward out of the white: scale 0.72 -> 1.04 -> 1.00.
 const pop=css.slice(css.indexOf('@keyframes rift-holo-pop-forward'));
 assert.match(css,/\.rift-portal\.is-revealing \.rift-holo-card \{\s*animation:rift-holo-pop-forward/);
 assert.match(pop,/0%\{transform:scale\(\.72\)/);
 assert.match(pop,/62%\{transform:scale\(1\.04\)/);
 assert.match(pop,/100%\{transform:scale\(1\)/);
 // Reveal chime still fires with the reveal.
 assert.equal((js.match(/portal\.classList\.add\("is-revealing"\);\s*\n\s*buildCelestialSparkles\(\);\s*\n\s*playRiftRevealChime\(win,soundOn\);/g)||[]).length,2);
 // Reduced motion never shows the white flash.
 assert.match(css,/@media \(prefers-reduced-motion:reduce\) \{\s*\.rift-portal\.is-revealing \.rift-whiteflash \{[^}]*opacity:0!important/);
 assert.match(css,/\.rift-portal\.is-revealing \.rift-pull-video \{ opacity:0;/);
 // Strict dark mode: the white flash is the only #ffffff surface; controls stay obsidian.
 const card=css.slice(css.indexOf('.rift-holo-card {'),css.indexOf('.rift-holo-shimmer {'));
 assert.doesNotMatch(card,/background:[^;]*(#fff\b|#ffffff|white)/i);
 const toggle=css.slice(css.indexOf('.rift-sound-toggle {'),css.indexOf('.rift-sound-toggle {')+900);
 assert.doesNotMatch(toggle,/background:\s*(#fff\b|#ffffff|white)/i);
});

test('Celestial Gacha reveal.mp3 is registered, played through the sound toggle, and falls back to the synth only on failure',()=>{
 const crypto=require('node:crypto');
 const manifest=require('../../rift-art/portal/manifest.json');
 const entry=manifest.files.find(f=>f.path==='portal/v2/reveal.mp3');
 assert.ok(entry,'reveal.mp3 listed in portal manifest');
 assert.equal(entry.contentType,'audio/mpeg');
 assert.equal(manifest.revealAudio,'portal/v2/reveal.mp3');
 const raw=fs.readFileSync(path.join(root,'rift-art/portal/v2/reveal.mp3'));
 assert.equal(raw.length,entry.bytes);
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),entry.sha256);
 assert.match(riftApi.portalAsset('reveal'),/\/rift-art\/portal\/v2\/reveal\.mp3$/);
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8').replace(/\r\n/g,'\n');
 assert.match(js,/reveal: "reveal\.mp3"/);
 assert.match(js,/revealSampleEl\(win\);/,'reveal sample is preloaded on mount');
 assert.match(js,/function playRiftRevealChime\(win, enabled\) \{\s*\n\s*if \(enabled === false\) \{ stopRiftRevealSample\(\); return false; \}/,'muted toggle never starts the reveal sample');
 assert.match(js,/if \(playRiftRevealSample\(win\)\) return true;\s*\n\s*return synthRiftRevealChime\(win, enabled\);/);
 assert.match(js,/revealSampleFailed = true;\s*\n\s*synthRiftRevealChime\(win\);/,'synth fallback only after the sample fails');
 assert.match(js,/if\(!soundOn\)stopRiftRevealSample\(\);/,'muting stops a playing reveal');
 const publish=fs.readFileSync(path.join(root,'scripts/publish-rift-portal.mjs'),'utf8');
 assert.match(publish,/reveal\\.mp3/);
 assert.match(publish,/\.mp3': 'audio\/mpeg'/);
 // Runtime: a working Audio element plays the sample and the synth stays silent.
 const api=require('../../assets/rift.js');
 const plays=[];
 function FakeAudio(){ this.listeners={}; }
 FakeAudio.prototype.addEventListener=function(t,f){this.listeners[t]=f;};
 FakeAudio.prototype.load=function(){};
 FakeAudio.prototype.play=function(){plays.push(this.src);return Promise.resolve();};
 FakeAudio.prototype.pause=function(){};
 const a=fakeAudioWindow();
 a.win.Audio=FakeAudio;
 assert.equal(api.playRiftRevealChime(a.win,true),true);
 assert.equal(plays.length,1);
 assert.match(plays[0],/portal\/v2\/reveal\.mp3$/);
 assert.equal(a.log.started,0,'synth does not layer over the studio sample');
 assert.equal(api.playRiftRevealChime(a.win,false),false);
 assert.equal(plays.length,1,'muted toggle does not play the sample');
});

test('Celestial Gacha reveal VFX are choreographed, click-through, reduced-motion safe, and strictly dark',()=>{
 const html=fs.readFileSync(path.join(root,'games/rift.html'),'utf8');
 const css=fs.readFileSync(path.join(root,'assets/rift.css'),'utf8').replace(/\r\n/g,'\n');
 const js=fs.readFileSync(path.join(root,'assets/rift.js'),'utf8');
 assert.match(html,/class="rift-celestial-vfx" id="rift-celestial-vfx" aria-hidden="true"/);
 assert.match(html,/class="rift-celestial-rays"/);
 assert.match(html,/rift-celestial-ring rift-celestial-ring-cyan/);
 assert.match(html,/rift-celestial-ring rift-celestial-ring-violet/);
 assert.match(html,/id="rift-celestial-sparkles"/);
 assert.match(html,/class="rift-celestial-foil" aria-hidden="true"/);
 assert.match(html,/class="rift-celestial-aura" aria-hidden="true"/);
 assert.equal((js.match(/buildCelestialSparkles\(\);/g)||[]).length,2,'sparkles built for preview + retrieval reveals');
 assert.match(js,/rift-celestial-star/);
 assert.match(js,/rift-celestial-mote/);
 const vfx=css.slice(css.indexOf('/* Celestial Gacha reveal VFX'));
 assert.ok(vfx.length>500,'VFX styles missing');
 assert.match(vfx,/\.rift-celestial-vfx \{[^}]*pointer-events:none/);
 assert.match(vfx,/\.rift-portal\.is-revealing \.rift-celestial-ring-cyan \{ animation:rift-celestial-ring \.9s \.05s/);
 assert.match(vfx,/\.rift-portal\.is-revealing \.rift-celestial-rays \{ animation:rift-celestial-rays-in/);
 assert.match(vfx,/rift-celestial-rays-spin/);
 assert.match(vfx,/animation:rift-celestial-foil-sweep \.95s \.2s/);
 assert.match(vfx,/rift-celestial-aura-pulse/);
 assert.match(vfx,/@media \(prefers-reduced-motion:reduce\) \{\s*\.rift-celestial-vfx, \.rift-celestial-foil \{ display:none!important; \}/);
 // Strict dark mode: no white or light surfaces in the VFX layers.
 assert.doesNotMatch(vfx,/background[^;]*(#fff\b|#ffffff|\bwhite\b)/i);
 assert.doesNotMatch(vfx,/rgba\(255,\s*255,\s*255/);
});
