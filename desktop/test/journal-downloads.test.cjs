'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const C=require('../../journal/csv-import.js');
const {createJournalDownloads,MAX_BYTES}=require('../src/journal-downloads.cjs');
const HEADER='Id,AccountName,ContractName,EnteredAt,ExitedAt,EntryPrice,ExitPrice,Fees,PnL,Size,Type';
const row=id=>[id,'Topstep-123','MNQZ6','12/01/2026 09:35:00 -05:00','12/01/2026 09:50:00 -05:00',21000,21010,0,20,1,'Long'].join(',');
const REPORT=[HEADER,row('trade-1'),row('trade-2')].join('\n');
function fakeDownload(ses,file){
 const item=new EventEmitter();
 item.getFilename=()=>path.basename(file);item.getSavePath=()=>file;item.getTotalBytes=()=>fs.statSync(file).size;
 ses.emit('will-download',{},item,{getURL:()=>'https://www.topstepx.com/trades'});
 item.emit('done',{},'completed');
}
async function until(fn,ms=2000){const end=Date.now()+ms;while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,15));}throw Error('Timed out');}
async function setup(name='trades_export.csv'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tsc-cleanup-'));
 const settingsFile=path.join(dir,'settings.json'),file=path.join(dir,name);
 fs.writeFileSync(file,REPORT);
 const ses=new EventEmitter();const config={settingsFile,parse:C.parseBrokerCsv};
 const inbox=createJournalDownloads(config);inbox.observe(ses);inbox.setEnabled(true);
 fakeDownload(ses,file);
 await until(()=>inbox.status().pending.length===1);
 return {dir,file,settingsFile,config,inbox,ref:inbox.status().pending[0]};
}
test('complete(id) verifies size + SHA-256, deletes the exact downloaded CSV, and clears the pending entry',async()=>{
 const t=await setup();
 try{
  const other=path.join(t.dir,'unrelated.csv');fs.writeFileSync(other,REPORT);
  assert.equal((await t.inbox.complete('f'.repeat(32))).ok,false);
  assert.equal(t.inbox.status().pending.length,1);
  const result=await t.inbox.complete(t.ref.id);
  assert.equal(result.ok,true);assert.equal(result.deleted,true);
  assert.equal(result.status.pending.length,0);
  assert.equal(fs.existsSync(t.file),false);
  assert.equal(fs.existsSync(other),true,'Only the queued download is removed');
  assert.equal(JSON.parse(fs.readFileSync(t.settingsFile,'utf8')).pending.length,0,'Pending ref removal is persisted');
  assert.equal(createJournalDownloads(t.config).status().pending.length,0);
  assert.equal((await t.inbox.complete(t.ref.id)).ok,false);
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('complete(id) treats an already removed file as non-fatal cleanup',async()=>{
 const t=await setup();
 try{
  fs.unlinkSync(t.file);
  const result=await t.inbox.complete(t.ref.id);
  assert.equal(result.ok,true);assert.equal(result.deleted,false);
  assert.equal(t.inbox.status().pending.length,0);
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('complete(id) refuses to delete a modified file but clears the stale pending ref',async()=>{
 const t=await setup();
 try{
  fs.appendFileSync(t.file,'\nchanged');
  const result=await t.inbox.complete(t.ref.id);
  assert.equal(result.ok,true);assert.equal(result.deleted,false);
  assert.equal(fs.readFileSync(t.file,'utf8'),REPORT+'\nchanged');
  assert.equal(t.inbox.status().pending.length,0);
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('complete(id) refuses to delete a same-size rewrite with a different hash',async()=>{
 const t=await setup();
 try{
  const rewritten=REPORT.replace('trade-2','trade-9');
  assert.equal(Buffer.byteLength(rewritten),Buffer.byteLength(REPORT));
  fs.writeFileSync(t.file,rewritten);
  const result=await t.inbox.complete(t.ref.id);
  assert.equal(result.deleted,false);
  assert.equal(fs.readFileSync(t.file,'utf8'),rewritten);
  assert.equal(t.inbox.status().pending.length,0);
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('complete(id) never follows or deletes a symlink that replaced the download',async t0=>{
 const t=await setup();
 try{
  const target=path.join(t.dir,'user-file.csv');fs.writeFileSync(target,REPORT);
  fs.unlinkSync(t.file);
  try{fs.symlinkSync(target,t.file);}
  catch(err){if(err.code==='EPERM'){t0.skip('Symlinks unavailable');return;}throw err;}
  const result=await t.inbox.complete(t.ref.id);
  assert.equal(result.ok,true);assert.equal(result.deleted,false);
  assert.equal(fs.lstatSync(t.file).isSymbolicLink(),true);
  assert.equal(fs.readFileSync(target,'utf8'),REPORT);
  assert.equal(t.inbox.status().pending.length,0);
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('dismiss(id) removes the pending entry but leaves the downloaded CSV untouched on disk',async()=>{
 const t=await setup();
 try{
  t.inbox.dismiss(t.ref.id);
  assert.equal(t.inbox.status().pending.length,0);
  assert.equal(fs.readFileSync(t.file,'utf8'),REPORT);
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('journal UI completes (deletes) pending downloads only after a successful commit; dismiss stays non-destructive',()=>{
 const ui=fs.readFileSync(path.join(__dirname,'../../journal/journal-ui.js'),'utf8');
 const platform=fs.readFileSync(path.join(__dirname,'../src/platform.cjs'),'utf8');
 const preload=fs.readFileSync(path.join(__dirname,'../src/platform-preload.cjs'),'utf8');
 assert.match(platform,/tsc:journal-downloads-complete/);
 assert.match(platform,/'-complete'/);
 assert.match(preload,/complete: id => ipcRenderer\.invoke\('tsc:journal-downloads-complete'/);
 const manual=ui.slice(ui.indexOf('function saveCsvTrades()'),ui.indexOf('function paintDownloadInbox()'));
 assert.ok(manual.indexOf('if(!result.ok)')<manual.indexOf('downloads.complete'),'Manual path completes only after commit succeeds');
 assert.match(manual,/downloads\.complete/);
 const auto=ui.slice(ui.indexOf('async function processDownloadInbox()'),ui.indexOf('smart-import-enabled").addEventListener'));
 assert.ok(auto.indexOf('if(!result.ok)')<auto.indexOf('downloads.complete'),'Auto path completes only after commit succeeds');
 const inbox=ui.slice(ui.indexOf('function paintDownloadInbox()'),ui.indexOf('function receiveDownloadStatus'));
 assert.match(inbox,/downloads\.dismiss\(ref\.id\)/);
 assert.doesNotMatch(inbox,/complete/);
});
function autoItem(ses,name,origin,opts={}){
 const item=new EventEmitter();let saved=opts.initialPath||'';const calls=[];
 item.getFilename=()=>name;item.getSavePath=()=>saved;item.getTotalBytes=()=>opts.size ?? Buffer.byteLength(REPORT);
 item.setSavePath=p=>{calls.push(p);saved=p;if(opts.write!==false)fs.writeFileSync(p,opts.content ?? REPORT);};
 ses.emit('will-download',{},item,{getURL:()=>origin});
 if(opts.finish!==false)item.emit('done',{},opts.state||'completed');
 return {item,calls,path:()=>saved};
}
function autoSetup(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tsc-autosave-'));
 const settingsFile=path.join(dir,'settings.json'),tempDir=path.join(dir,'tradeportal-journal-exports');
 const ses=new EventEmitter();const config={settingsFile,parse:C.parseBrokerCsv,tempDir};
 const inbox=createJournalDownloads(config);inbox.observe(ses);
 return {dir,settingsFile,tempDir,ses,config,inbox};
}
test('will-download auto-saves trading-host CSVs into the private temp dir (no Save As dialog) when no path is set',async()=>{
 const t=autoSetup();
 try{
  t.inbox.setEnabled(true);
  const d=autoItem(t.ses,'trades_export.csv','https://www.topstepx.com/trades');
  assert.equal(d.calls.length,1,'setSavePath must be called to suppress the Save As dialog');
  assert.equal(path.dirname(d.calls[0]),t.tempDir);
  assert.match(path.basename(d.calls[0]),/^[a-f0-9]{16}-trades_export\.csv$/);
  if(process.platform!=='win32')assert.equal(fs.statSync(t.tempDir).mode & 0o777,0o700);
  await until(()=>t.inbox.status().pending.length===1);
  const ref=t.inbox.status().pending[0];
  assert.equal(JSON.parse(fs.readFileSync(t.settingsFile,'utf8')).pending[0].managedTemp,true);
  assert.equal((await t.inbox.read(ref.id)).text,REPORT);
  const done=await t.inbox.complete(ref.id);
  assert.equal(done.ok,true);assert.equal(done.deleted,true);
  assert.equal(fs.existsSync(d.path()),false,'Auto-saved temp CSV is removed after a verified import');
  assert.equal(t.inbox.status().pending.length,0);
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('will-download does not auto-save when disabled, for non-trading hosts, non-CSV files, oversized files, or explicit paths',async()=>{
 const t=autoSetup();
 try{
  assert.equal(autoItem(t.ses,'trades_export.csv','https://www.topstepx.com/trades').calls.length,0);
  t.inbox.setEnabled(true);
  assert.equal(autoItem(t.ses,'trades_export.csv','https://example.com/trades').calls.length,0);
  assert.equal(autoItem(t.ses,'trades_export.csv','https://topstepx.com.evil.example/').calls.length,0);
  assert.equal(autoItem(t.ses,'statement.pdf','https://www.topstepx.com/trades').calls.length,0);
  assert.equal(autoItem(t.ses,'trades_export.csv','https://www.topstepx.com/trades',{size:MAX_BYTES+1}).calls.length,0);
  const explicit=path.join(t.dir,'chosen.csv');fs.writeFileSync(explicit,REPORT);
  const chosen=autoItem(t.ses,'chosen.csv','https://www.topstepx.com/trades',{initialPath:explicit});
  assert.equal(chosen.calls.length,0,'An explicit save path is never overridden');
  await until(()=>t.inbox.status().pending.length===1);
  assert.equal(JSON.parse(fs.readFileSync(t.settingsFile,'utf8')).pending[0].managedTemp,undefined);
  t.inbox.dismiss(t.inbox.status().pending[0].id);
  await new Promise(r=>setTimeout(r,30));
  assert.equal(fs.readFileSync(explicit,'utf8'),REPORT,'Dismiss never deletes a user-chosen file');
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('dismiss(id) removes an unchanged app-managed temp CSV but keeps a modified one',async()=>{
 const t=autoSetup();
 try{
  t.inbox.setEnabled(true);
  const a=autoItem(t.ses,'a.csv','https://www.topstepx.com/trades');
  await until(()=>t.inbox.status().pending.length===1);
  await t.inbox.dismiss(t.inbox.status().pending[0].id);
  assert.equal(t.inbox.status().pending.length,0);
  assert.equal(fs.existsSync(a.path()),false,'Dismissed managed temp file is cleaned up');
  const b=autoItem(t.ses,'b.csv','https://www.topstepx.com/trades',{content:REPORT.replace('trade-2','trade-3')});
  await until(()=>t.inbox.status().pending.length===1);
  fs.appendFileSync(b.path(),'\nchanged');
  await t.inbox.dismiss(t.inbox.status().pending[0].id);
  assert.equal(fs.existsSync(b.path()),true,'Modified managed temp file is left alone');
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
test('cancelled auto-saved downloads and duplicate managed copies are cleaned up; unrecognized CSVs are kept',async()=>{
 const t=autoSetup();
 try{
  t.inbox.setEnabled(true);
  const first=autoItem(t.ses,'trades_export.csv','https://www.topstepx.com/trades');
  await until(()=>t.inbox.status().pending.length===1);
  const dup=autoItem(t.ses,'trades_export (1).csv','https://www.topstepx.com/trades');
  await until(()=>!fs.existsSync(dup.path()));
  assert.equal(t.inbox.status().pending.length,1);
  assert.equal(fs.existsSync(first.path()),true);
  const cancelled=autoItem(t.ses,'c.csv','https://www.topstepx.com/trades',{state:'cancelled'});
  await until(()=>!fs.existsSync(cancelled.path()));
  const other=autoItem(t.ses,'notes.csv','https://www.topstepx.com/trades',{content:'Date,Name\n2026-12-01,Test'});
  await new Promise(r=>setTimeout(r,60));
  assert.equal(fs.existsSync(other.path()),true,'Unrecognized CSV is not deleted');
  assert.equal(t.inbox.status().pending.length,1);
 }finally{fs.rmSync(t.dir,{recursive:true,force:true});}
});
