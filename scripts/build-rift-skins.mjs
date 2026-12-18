/* Compile approved art-only backgrounds and nine-slice widget border cutouts.
   Usage: node scripts/build-rift-skins.mjs <approved-source-dir> <spec.json>
   Source PNGs stay in the creative workspace; output WebP files are cloud assets.
   The border center is explicitly transparent; no screenshot UI is rendered. */
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,statSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
const source=resolve(process.argv[2]),spec=JSON.parse(readFileSync(process.argv[3],'utf8'));
const root=resolve('rift-art'),manifestPath=join(root,'manifest.json'),manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
const temp=mkdtempSync(join(tmpdir(),'rift-skins-'));
const run=(...a)=>execFileSync('magick',a,{stdio:'pipe'});
const digest=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const save=(dir,kind)=>{
 const path=dir+'/'+kind+'.webp';manifest.files=manifest.files.filter(x=>x.path!==path);
 return {path,out:join(root,path)};
};
const add=x=>manifest.files.push({path:x.path,bytes:statSync(x.out).size,sha256:digest(x.out)});
try{
 for(const {id,wallpaper,mock,crop} of spec){
  if(!manifest.ids.includes(id)||id==='liquidated'||!/^[\w.-]+\.png$/.test(wallpaper)||!/^[\w.-]+\.png$/.test(mock))throw Error('Invalid approved art spec: '+id);
  const geo=crop.match(/^(\d+)x(\d+)\+\d+\+\d+$/);if(!geo)throw Error('Invalid crop');
  const w=Number(geo[1]),h=Number(geo[2]),dir=id+'/v1';
  mkdirSync(join(root,dir),{recursive:true});
  let dest=save(dir,'wallpaper-hq');
  run(join(source,wallpaper),'-strip','-quality','86',dest.out);add(dest);
  dest=save(dir,'widget-frame');
  // Crop a quote card's approved artwork and mask its whole content area.
  const frame=join(temp,'frame.png'),mask=join(temp,'mask.png');
  run(join(source,mock),'-crop',crop,'+repage',frame);
  run('-size',w+'x'+h,'xc:white','-fill','black','-draw',
   'polygon 16,7 '+(w-17)+',7 '+(w-8)+',16 '+(w-8)+','+(h-17)+' '+(w-17)+','+(h-8)+' 16,'+(h-8)+' 7,'+(h-17)+' 7,16',mask);
  run(frame,mask,'-alpha','off','-compose','CopyOpacity','-composite','-resize','200%','-define','webp:lossless=true',dest.out);add(dest);
  dest=save(dir,'preview-hq');
  // Waifu uses the clean art, not an outdated mockup with the old display name.
  run(join(source,id==='starlight-muse'?wallpaper:mock),'-resize','1024x576>','-strip','-quality','84',dest.out);add(dest);
 }
 writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
 console.log('Compiled',spec.length,'premium skins;',manifest.files.reduce((n,f)=>n+f.bytes,0),'bytes in cloud manifest.');
}finally{rmSync(temp,{force:true,recursive:true})}
