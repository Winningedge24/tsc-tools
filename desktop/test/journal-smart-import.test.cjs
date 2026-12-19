'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const J=require('../../journal/journal.js');
const C=require('../../journal/csv-import.js');
const A=require('../../journal/accounts.js');
const S=require('../../journal/smart-import.js');
const {createJournalDownloads,tradingHost,MAX_BYTES}=require('../src/journal-downloads.cjs');
const HEADER='Id,AccountName,ContractName,EnteredAt,ExitedAt,EntryPrice,ExitPrice,Fees,PnL,Size,Type';
const row=(id,account,entry=21000,exit=21010)=>[id,account,'MNQZ6','12/01/2026 09:35:00 -05:00','12/01/2026 09:50:00 -05:00',entry,exit,0,20,1,'Long'].join(',');
const REPORT=[HEADER,row('trade-1','Topstep-123'),row('trade-2','Topstep-123'),row('trade-3','Lucid-456')].join('\n');
function storage(){
 const m=new Map(); return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
}
test('split raw account and expiry before pairing order fills',()=>{
 const csv='Id,AccountName,ContractName,Status,Size,Side,FilledAt,ExecutePrice,PositionDisposition\n'+
 '1,A,MNQZ6,Filled,1,Bid,12/01/2026 09:32:00 -05:00,21000,Open\n'+
 '2,B,MNQZ6,Filled,1,Ask,12/01/2026 09:33:00 -05:00,21010,Open\n'+
 '3,A,MNQH7,Filled,1,Ask,12/01/2026 09:34:00 -05:00,21020,Open\n';
 const parsed=J.parseBrokerCsv(csv);
 assert.equal(parsed.trades.length,0);
 assert.equal(parsed.groups.length,2);
 assert.equal(parsed.open.length,3);
});
test('confirmed links route two account groups; stable trade IDs preserve distinct fills and skip repeated exports',()=>{
 const s=storage(),parsed=J.parseBrokerCsv(REPORT),registry=A.registry(s);
 assert.equal(parsed.groups.length,2);
 assert.deepEqual(S.destinations(s,parsed,registry,'general'),['','']);
 assert.equal(S.canAuto(s,parsed,registry),false);
 assert.equal(S.plan(s,parsed,['topstep','topstep'],registry,A,J).ok,false);
 const ids=['topstep','lucid']; S.remember(s,parsed,ids);
 assert.equal(S.canAuto(s,parsed,registry),true);
 const plan=S.plan(s,parsed,ids,registry,A,J);
 assert.equal(plan.ok,true,plan.error);assert.equal(plan.added,3);
 assert.equal(S.commit(s,plan,A,J).ok,true);
 const get=id=>JSON.parse(s.getItem(A.storageKey(id)));
 assert.equal(get('topstep').trades.length,2);
 assert.equal(get('lucid').trades.length,1);
 assert.equal(s.getItem(A.storageKey('general')),null);
 const repeat=S.plan(s,parsed,ids,registry,A,J);
 assert.equal(repeat.added,0);
 assert.equal(repeat.skipped,3);
 const revised=J.parseBrokerCsv([HEADER,row('trade-1','Topstep-123',21001,21011)].join('\n'));
 assert.equal(S.plan(s,revised,['topstep'],registry,A,J).added,0);
});
test('unknown account and malformed destination never auto-save; legacy duplicate still protected',()=>{
 const s=storage(),registry=A.registry(s);
 const noAccount=J.parseBrokerCsv([HEADER.replace('AccountName,',''),row('trade-1','').replace('trade-1,,','trade-1,')].join('\n'));
 assert.equal(noAccount.groups[0].accountId,'');
 assert.equal(S.canAuto(s,noAccount,registry),false);
 assert.deepEqual(S.destinations(s,noAccount,registry,'lucid'),['lucid']);
 const parsed=J.parseBrokerCsv([HEADER,row('trade-1','Topstep-123')].join('\n'));
 const old=J.materializeBrokerTrades(parsed.trades,{now:new Date().toISOString()}).trades;
 let journal=J.emptyJournal();journal.trades=old;
 s.setItem(A.storageKey('topstep'),J.serializeJournal(journal));
 assert.equal(S.plan(s,parsed,['topstep'],registry,A,J).skipped,1);
 s.setItem(A.storageKey('topstep'),'{oops');
 assert.equal(S.plan(s,parsed,['topstep'],registry,A,J).ok,false);
 assert.equal(s.getItem(A.storageKey('topstep')),'{oops');
 const open=J.parseBrokerCsv([HEADER,row('open','Topstep-123').replace('12/01/2026 09:50:00 -05:00','')].join('\n'));
 assert.equal(open.trades.length,0);
});
function fakeDownload(ses,file,origin,name=path.basename(file),state='completed',size=fs.statSync(file).size){
 const item=new EventEmitter();
 item.getFilename=()=>name;item.getSavePath=()=>file;item.getTotalBytes=()=>size;
 ses.emit('will-download',{},item,{getURL:()=>origin});
 item.emit('done',{},state);
}
async function until(fn,ms=2000){const end=Date.now()+ms;while(Date.now()<end){if(fn())return;await new Promise(r=>setTimeout(r,15));}throw Error('Timed out');}
test('download observer is opt-in, source restricted, ignores other files, retains original and persists pending references',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tsc-import-'));
 try {
  const settingsFile=path.join(dir,'settings.json'),file=path.join(dir,'trades.csv'),other=path.join(dir,'other.csv');
  fs.writeFileSync(file,REPORT);fs.writeFileSync(other,'Date,Name\n2026-12-01,Test');
  const ses=new EventEmitter(); const config={settingsFile,parse:C.parseBrokerCsv};
  const inbox=createJournalDownloads(config);inbox.observe(ses);inbox.observe(ses);
  assert.equal(ses.listenerCount('will-download'),1);
  fakeDownload(ses,file,'https://www.topstepx.com/trades');
  assert.equal(inbox.status().pending.length,0);
  inbox.setEnabled(true);
  fakeDownload(ses,file,'https://topstepx.com.evil.example');
  fakeDownload(ses,other,'https://www.topstepx.com/trades');
  fakeDownload(ses,file,'https://www.topstepx.com/trades','trades.csv','cancelled');
  fakeDownload(ses,file,'https://www.topstepx.com/trades','trades.csv','completed',MAX_BYTES+1);
  await new Promise(r=>setTimeout(r,50));
  assert.equal(inbox.status().pending.length,0);
  fakeDownload(ses,file,'https://www.topstepx.com/trades');
  await until(()=>inbox.status().pending.length===1);
  const ref=inbox.status().pending[0];
  assert(!('path' in ref));
  fakeDownload(ses,file,'https://www.topstepx.com/trades');
  await new Promise(r=>setTimeout(r,50));assert.equal(inbox.status().pending.length,1);
  const restored=createJournalDownloads(config);
  assert.equal(restored.status().enabled,true);
  assert.equal((await restored.read(ref.id)).text,REPORT);
  fs.appendFileSync(file,'\nchanged');
  assert.equal((await restored.read(ref.id)).ok,false);
  restored.dismiss(ref.id);
  assert.equal(restored.status().pending.length,0);
  assert.equal(fs.existsSync(file),true);
  assert.equal(tradingHost('https://evil.topstepx.com.example.com'),'');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
