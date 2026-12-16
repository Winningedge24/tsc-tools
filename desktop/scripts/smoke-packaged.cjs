'use strict';
const {spawn}=require('node:child_process'); const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..','dist');
function find(dir){
 for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
   const full=path.join(dir,ent.name);
   if(ent.isDirectory() && ent.name==='TSC Tools Desktop.app') return path.join(full,'Contents','MacOS','TSC Tools Desktop');
   if(ent.isDirectory() && /^(win|mac)/.test(ent.name)){const result=find(full);if(result)return result;}
   if(ent.isFile() && ent.name==='TSC Tools Desktop.exe')return full;
 }
}
const exe=find(root);
if(!exe||!fs.existsSync(exe))throw Error('Packaged executable not found');
const child=spawn(exe,['--desktop-smoke'],{stdio:'inherit',env:{...process.env,TSC_SMOKE_OUTPUT:path.join(root,'smoke')}});
const timer=setTimeout(()=>{child.kill();process.exitCode=1;},180000);
child.on('error',e=>{clearTimeout(timer);console.error(e);process.exitCode=1;});
child.on('exit',code=>{clearTimeout(timer); if(code!==0||!fs.existsSync(path.join(root,'smoke','result.json')))process.exitCode=1;});
