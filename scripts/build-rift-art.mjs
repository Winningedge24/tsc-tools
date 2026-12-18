/* Compile approved artwork into responsive layered WebP sprites. Never packages
   a whole dashboard screenshot as an overlay. Supply the original art locally.
   Usage: node scripts/build-rift-art.mjs <source-dir> */
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,statSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const input=resolve(process.argv[2]||'rift-art-source');
const output=resolve('rift-art');
const temp=mkdtempSync(join(tmpdir(),'rift-art-'));
const w=1672,h=941;
const founders=[
 // id, source base name, ornament crop, avatar crop (square)
 ['cosmic-huss','01-Cosmic-Huss.png','360x120+914+0','166x166+58+653'],
 ['67-glitch','02-67-Glitch.png','340x146+914+0','156x156+64+710'],
 ['black-diamond','03-Black-Diamond.png','280x110+968+0','164x164+63+654'],
 ['liquidated','04-Liquidated.png','305x111+973+0','164x164+69+640'],
 ['sakura','05-Sakura.png','250x62+686+0','160x160+114+653'],
 ['starlight-muse','06-Starlight-Muse.png','224x166+1414+0','164x164+94+636'],
 ['dink-dynasty','07-Dink-Dynasty.png','350x126+916+0','160x160+61+625'],
];
const designs=process.argv[3]?JSON.parse(readFileSync(resolve(process.argv[3]),'utf8')):founders;
if(!Array.isArray(designs)||!designs.length||designs.length>10000)throw Error('Invalid approved artwork specification');
const unique=new Set();
for(const [id,source,hero,avatar] of designs){
 if(!/^[a-z0-9-]{1,80}$/.test(id)||unique.has(id)||!/^[-a-zA-Z0-9_. ]+\.png$/.test(source)||
   !/^\d+x\d+\+\d+\+\d+$/.test(hero)||!/^\d+x\d+\+\d+\+\d+$/.test(avatar))throw Error('Invalid/duplicate artwork specification: '+id);
 unique.add(id);
}
const run=(...args)=>execFileSync('magick',args,{stdio:'pipe'});
const files=[];
const save=(path)=>{files.push(path);return join(output,path)};
try {
  for(const [id,source,hero,avatar] of designs){
    const dir=id+'/v1';
    mkdirSync(join(output,dir),{recursive:true});
    const normalized=join(temp,'source.png');
    run(join(input,source),'-resize',w+'x'+h+'!',normalized);
    // Stable nine-slice source: transparent interior, 26px top/22px sides and
    // 91px bottom from approved art; no captured interface is drawn in app center.
    const frameMask=join(temp,'frame-mask.png');
    run('-size',w+'x'+h,'xc:white','-fill','black','-draw','rectangle 22,26 1649,849',frameMask);
    run(normalized,frameMask,'-alpha','off','-compose','CopyOpacity','-composite','-resize','836x471!','-quality','84',save(dir+'/frame.webp'));
    // Keep only the sculpted ornament, soften crop margins to avoid hard seams.
    const heroCrop=join(temp,'hero.png'),heroMask=join(temp,'hero-mask.png');
    run(normalized,'-crop',hero,'+repage',heroCrop);
    const [hw,hh]=hero.match(/^(\d+)x(\d+)/).slice(1).map(Number);
    run('-size',hw+'x'+hh,'xc:black','-fill','white','-draw',`roundrectangle 4,0 ${hw-5},${hh-5} 18,18`,'-blur','0x3',heroMask);
    run(heroCrop,heroMask,'-alpha','off','-compose','CopyOpacity','-composite','-quality','85',save(dir+'/ornament.webp'));
    // Avatar ring has transparent center so the actual signed-in photo remains.
    const avatarCrop=join(temp,'avatar.png'),avatarMask=join(temp,'avatar-mask.png');
    run(normalized,'-crop',avatar,'+repage','-resize','160x160!',avatarCrop);
    run('-size','160x160','xc:black','-fill','white','-draw','circle 80,80 80,7','-fill','black','-draw','circle 80,80 80,27',avatarMask);
    run(avatarCrop,avatarMask,'-alpha','off','-compose','CopyOpacity','-composite','-quality','85',save(dir+'/avatar.webp'));
    // Small preview for the collection; not rendered as the live dashboard.
    run(normalized,'-resize','640x360!','-quality','78',save(dir+'/preview.webp'));
  }
  mkdirSync(join(output,'portal/v1'),{recursive:true});
  run(join(input,'portal.png'),'-resize','1280x720!','-quality','80',save('portal/v1/backdrop.webp'));
  run(join(input,'hand.png'),'-resize','480x480','-quality','82',save('portal/v1/hand.webp'));
  const manifest={version:1,drop:'founders',ids:designs.map(d=>d[0]),files:files.map(path=>({path,bytes:statSync(join(output,path)).size,sha256:createHash("sha256").update(readFileSync(join(output,path))).digest("hex")}))};
  writeFileSync(join(output,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log('Generated',files.length,'art assets,',manifest.files.reduce((n,f)=>n+f.bytes,0),'bytes total.');
}finally{rmSync(temp,{recursive:true,force:true})}
