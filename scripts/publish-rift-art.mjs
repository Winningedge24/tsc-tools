/* Run only by the developer after applying 0011_the_rift.sql.
   node scripts/publish-rift-art.mjs           (local validation/dry run)
   SUPABASE_SERVICE_ROLE_KEY=... node scripts/publish-rift-art.mjs --publish
   SUPABASE_SERVICE_ROLE_KEY=... node scripts/publish-rift-art.mjs --publish --open
   Art is never bundled with the installer. Never place admin keys in the app. */
import {readFileSync,statSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..','rift-art');
const manifest=JSON.parse(readFileSync(resolve(root,'manifest.json'),'utf8'));
const URL='https://uerrtweedpjnputjvjub.supabase.co';
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
const publish=process.argv.includes('--publish');
const open=process.argv.includes('--open');
const skinsOnly=process.argv.includes('--skins-only');
if(skinsOnly&&open)throw Error('Cannot open the drop in skins-only mode');
const hash=b=>createHash('sha256').update(b).digest('hex');
const entries=[];
if(open&&!publish)throw Error('--open requires --publish');
for(const f of manifest.files){
  if(!/^[a-z0-9-]+\/v[1-9][0-9]*\/(frame|ornament|avatar|preview|backdrop|hand|wallpaper|wallpaper-hq|widget-frame|title|preview-hq)\.webp$/.test(f.path))throw Error('Invalid asset path');
  const bytes=readFileSync(resolve(root,f.path));
  if(bytes.length!==f.bytes||bytes.length>4*1024*1024||bytes.toString('ascii',8,12)!=='WEBP')throw Error('Invalid artwork '+f.path);
  if(f.sha256&&hash(bytes)!==f.sha256)throw Error('Digest mismatch '+f.path);
  entries.push({...f,bytes,digest:hash(bytes)});
}
if(new Set(entries.map(f=>f.path)).size!==entries.length)throw Error('Duplicate asset path');
for(const id of manifest.ids){
  for(const f of ['frame','ornament','avatar','preview'])if(!entries.some(e=>e.path===id+'/v'+manifest.version+'/'+f+'.webp'))throw Error('Missing '+id+'/'+f);
}
console.log('Validated',entries.length,'assets;',entries.reduce((s,f)=>s+f.bytes.length,0),'bytes.');
if(!publish){console.log('Dry run: no cloud changes.');process.exit(0);}
if(!key)throw Error('Developer service role key is required in the environment');
const auth={apikey:key,Authorization:'Bearer '+key};
async function checked(url,options){
  const r=await fetch(URL+url,options);
  if(!r.ok)throw Error('Cloud request failed: '+r.status+' '+(await r.text()).slice(0,200));
  return r;
}
for(const e of entries.filter(e=>!skinsOnly||(!e.path.startsWith("liquidated/")&&/\/(wallpaper-hq|widget-frame|preview-hq)\.webp$/.test(e.path)))){
  const path='/storage/v1/object/rift-art/'+e.path;
  // Immutable versioned paths. Re-running never overwrites approved art.
  const existing=await fetch(URL+'/storage/v1/object/public/rift-art/'+e.path);
  if(existing.ok){
    if(hash(Buffer.from(await existing.arrayBuffer()))!==e.digest)throw Error('Existing artwork differs: '+e.path+'; publish a new asset version.');
  }else{
    await checked(path,{method:'POST',headers:{...auth,'Content-Type':'image/webp','Cache-Control':'31536000','x-upsert':'false'},body:e.bytes});
    const verified=await checked('/storage/v1/object/public/rift-art/'+e.path,{});
    if(hash(Buffer.from(await verified.arrayBuffer()))!==e.digest)throw Error('Cloud verification failed: '+e.path);
  }
  console.log('Verified',e.path);
}
if(skinsOnly){console.log("New founder skin assets verified. Catalog and drop unchanged.");process.exit(0);}
for(const id of manifest.ids){
  const digest=hash(entries.filter(e=>e.path.startsWith(id+'/v'+manifest.version+'/')&&!e.path.endsWith('/preview.webp')&&!/\/(wallpaper(?:-hq)?|widget-frame|title|preview-hq)\.webp$/.test(e.path)).map(e=>e.digest).join(':'));
  const r=await checked('/rest/v1/rift_catalog?id=eq.'+id+'&asset_version=eq.'+manifest.version,{
    method:'PATCH',headers:{...auth,'Content-Type':'application/json',Prefer:'return=representation'},
    body:JSON.stringify({published:true,asset_digest:digest})});
  if((await r.json()).length!==1)throw Error('Catalog row missing for '+id+'; apply migration/catalog import first.');
}
if(open){
  const r=await checked('/rest/v1/rift_drop?id=eq.'+manifest.drop,{method:'PATCH',headers:{...auth,'Content-Type':'application/json',Prefer:'return=representation'},body:JSON.stringify({enabled:true})});
  if((await r.json()).length!==1)throw Error('Drop not found');
  console.log('The Rift is open.');
}else console.log('Artwork published. Drop availability was not changed.');

