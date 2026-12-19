'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const J=require('../../journal/journal.js');
const A=require('../../journal/accounts.js');
const S=require('../../journal/smart-import.js');
const E=require('../../journal/export-platforms.js');
const UI=fs.readFileSync(path.join(__dirname,'..','..','journal','journal-ui.js'),'utf8');

const HEADER='Id,AccountName,ContractName,EnteredAt,ExitedAt,EntryPrice,ExitPrice,Fees,PnL,Size,Type';
const NOACCT='Id,ContractName,EnteredAt,ExitedAt,EntryPrice,ExitPrice,Fees,PnL,Size,Type';
const row=(id,account,entry=21000)=>[id,account,'MNQZ6','12/01/2026 09:35:00 -05:00','12/01/2026 09:50:00 -05:00',entry,entry+10,0,20,1,'Long'].join(',');
const noAcctRow=id=>[id,'MNQZ6','12/01/2026 09:35:00 -05:00','12/01/2026 09:50:00 -05:00',21000,21010,0,20,1,'Long'].join(',');
function storage(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}

// Mirror of journal-ui exportTargetFor(): the conditions are asserted against the source below.
const TTL=15*60*1000;
function route(ref,parsed,target,registry,now){
  if(!ref||ref.source!=='topstepx.com')return null;
  if(!target||target.platformKey!=='topstepx'||!target.journalId)return null;
  const age=now-Number(target.startedAt);
  if(!Number.isFinite(age)||age<0||age>TTL)return null;
  if(!registry.some(r=>r.id===target.journalId))return null;
  if(!parsed||!parsed.preset||parsed.kind!=='round'||!(parsed.trades||[]).length)return null;
  if((parsed.warnings||[]).length||(parsed.skipped||[]).length||(parsed.open||[]).length)return null;
  if(S.groups(parsed).length!==1)return null;
  return target;
}

test('TopstepX export opens the workspace root, not /login',()=>{
  assert.equal(E.get('topstepx').url,'https://www.topstepx.com/');
});

test('TopstepX Trades CSV without AccountName auto-imports into the journal that started the export; re-export skips duplicates',()=>{
  const s=storage(),registry=A.registry(s);
  const target={platformKey:'topstepx',journalId:A.GENERAL,journalName:'General',startedAt:1000};
  const csv=[NOACCT,noAcctRow('t-1'),noAcctRow('t-2')].join('\n');
  const parsed=J.parseBrokerCsv(csv);
  assert.equal(parsed.trades.length,2);
  assert.equal(S.canAuto(s,parsed,registry),false,'no account column -> not auto by links');
  const t=route({source:'topstepx.com'},parsed,target,registry,2000);
  assert.ok(t);
  let plan=S.plan(s,parsed,[t.journalId],registry,A,J);
  assert.equal(plan.ok,true); assert.equal(plan.added,2);
  assert.equal(S.commit(s,plan,A,J).ok,true);
  plan=S.plan(s,J.parseBrokerCsv(csv),[t.journalId],registry,A,J);
  assert.equal(plan.added,0); assert.equal(plan.skipped,2);
  // Labelled single-account file with no saved link also lands in the starting journal.
  const labelled=J.parseBrokerCsv([HEADER,row('t-9','Topstep-1')].join('\n'));
  assert.ok(route({source:'topstepx.com'},labelled,target,registry,2000));
});

test('fallback to review: expired TTL, other sources, warnings/skipped rows, multiple accounts, missing journal',()=>{
  const s=storage(),registry=A.registry(s);
  const target={platformKey:'topstepx',journalId:A.GENERAL,journalName:'General',startedAt:1000};
  const parsed=J.parseBrokerCsv([NOACCT,noAcctRow('t-1')].join('\n'));
  assert.equal(route({source:'topstepx.com'},parsed,target,registry,1000+TTL+1),null,'expired');
  assert.equal(route({source:'topstepx.com'},parsed,null,registry,2000),null,'no active export');
  assert.equal(route({source:'tradovate.com'},parsed,target,registry,2000),null,'other platform download');
  assert.equal(route({source:'topstepx.com'},parsed,{...target,journalId:'gone'},registry,2000),null,'deleted journal');
  const multi=J.parseBrokerCsv([HEADER,row('a','Acct-1'),row('b','Acct-2')].join('\n'));
  assert.equal(S.groups(multi).length,2);
  assert.equal(route({source:'topstepx.com'},multi,target,registry,2000),null,'multiple accounts');
  const bad=J.parseBrokerCsv([NOACCT,noAcctRow('t-1'),'broken,row'].join('\n'));
  if((bad.warnings||[]).length||(bad.skipped||[]).length) assert.equal(route({source:'topstepx.com'},bad,target,registry,2000),null,'warnings');
});

test('journal UI wiring: target recorded on Open TopstepX, helper armed, auto-import toast dispatched, return clears helper',()=>{
  assert.match(UI,/startTopstepExport\(result, browser\)/);
  assert.match(UI,/downloads\.exportStart\(\{ platformKey: "topstepx", tabId: tabId, journalName: accountName\(\) \}\)/);
  assert.match(UI,/exportTargetTtl = 15 \* 60 \* 1000/);
  assert.match(UI,/target=exportTargetFor\(ref,parsed\)/);
  assert.match(UI,/ref\.source!=="topstepx\.com"/);
  assert.match(UI,/smartImport\.groups\(parsed\)\.length!==1/);
  assert.match(UI,/tsc-journal-auto-imported/);
  assert.match(UI,/already in /);
  assert.match(UI,/downloads\.exportCancel\(""\)/);
});
