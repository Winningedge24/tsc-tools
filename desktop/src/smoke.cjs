'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
function vault(){ let key=null; return {read:()=>key,write:v=>{key=v;},remove:()=>{key=null;}}; }
function client(){
  return {validate:async()=>['GLBX.MDP3'],estimate:async()=>0.04,download:async()=>{
    const rows=['ts_event,symbol,open,high,low,close,volume'];
    for(let i=0;i<240;i++){const p=21000+i*0.25; rows.push([new Date(Date.UTC(2025,0,6,14,0)+i*60000).toISOString(),'MNQ.v.0',p,p+1,p-1,p+0.25,100+i].join(','));}
    return Buffer.from(rows.join('\n')+'\n');
  }};
}
async function wait(win, js, ms=30000) {
  const until=Date.now()+ms;
  while(Date.now()<until) {
    if(win.isDestroyed()) throw new Error('Window closed during smoke test.');
    try { if(await win.webContents.executeJavaScript(js)) return; } catch {}
    await new Promise(r=>setTimeout(r,250));
  }
  throw new Error('Timed out: '+js);
}
async function run({app,workspace,openReplay,service,init}){
  const out=process.env.TSC_SMOKE_OUTPUT;
  await fs.mkdir(out,{recursive:true});
  const capture=async (win,name)=>{ await new Promise(r=>setTimeout(r,650)); const image=await win.webContents.capturePage(); assert(!image.isEmpty()); await fs.writeFile(path.join(out,name+'.png'),image.toPNG()); };
  await init;
  await wait(workspace,"document.readyState === 'complete' && !!document.getElementById('dashboard') && document.documentElement.classList.contains('tsc-desktop')");
  const bundled=await workspace.webContents.executeJavaScript("fetch(location.pathname).then(r=>r.headers.get('X-TSC-Desktop-Bundle'))");
  assert.equal(bundled,'1','Workspace must use bundled HTML');
  await capture(workspace,'01-workspace-signed-out');
  // Test the actual bundled journal (isolated account and synthetic local sample data).
  await workspace.loadURL('https://winningedge24.github.io/tsc-tools/journal/');
  await wait(workspace,"document.readyState === 'complete' && document.body.classList.contains('jw-ready') && document.querySelectorAll('.jw-kpi').length === 6");
  await workspace.webContents.executeJavaScript("if(document.getElementById('coach-dialog').open)document.getElementById('coach-skip').click(); document.querySelector('[data-jw-view=trades]').click(); document.getElementById('load-sample').click();");
  await wait(workspace,"document.getElementById('jw-filter-scope').textContent.includes('Sample data') && !!document.querySelector('#trade-body [data-action=inspect]')");
  await workspace.webContents.executeJavaScript("document.querySelector('#trade-body [data-action=inspect]').click()");
  await wait(workspace,"!document.getElementById('jw-inspector').hidden && document.getElementById('jw-inspector').textContent.includes('Sample trade')");
  await workspace.webContents.executeJavaScript("document.querySelector('[data-jw-view=coach]').click()");
  const noAi=await workspace.webContents.executeJavaScript("document.getElementById('jw-coach').hidden && getComputedStyle(document.getElementById('insights')).display !== 'none' && [...document.querySelectorAll('[data-jw-coach-mode]')].every(e=>e.hidden)");
  assert.equal(noAi,true,'Public journal must show calculated insights but hide AI');
  // Resize for the actual desktop workstation. Preserve the app's own zoom
  // and verify the selected chart/table/inspector share the same overview.
  workspace.setContentSize(1672,941);
  await workspace.webContents.executeJavaScript("document.querySelector('[data-jw-view=overview]').click()");
  await wait(workspace,"document.body.classList.contains('jw-desktop-grid') && !document.getElementById('jw-desktop-overview').hidden && document.querySelectorAll('#jw-overview-trade-body tr[data-jw-trade-id]').length === 5");
  const overview=await workspace.webContents.executeJavaScript(`(()=>{
    const ids=['jw-kpis','cum-card','tsc-card','calendar','jw-overview-trades','jw-review','jw-insight-preview','jw-setup-summary','daily-card'];
    const rects=Object.fromEntries(ids.map(id=>[id,document.getElementById(id).getBoundingClientRect().toJSON()]));
    return {rects,viewport:{width:innerWidth,height:innerHeight},columns:getComputedStyle(document.getElementById('jw-desktop-overview')).gridTemplateColumns,kpis:document.querySelectorAll('#jw-overview-kpis .jw-kpi').length};
  })()`);
  assert.equal(overview.kpis,6,'The compact overview contains six actual KPI cards');
  assert(Object.values(overview.rects).every(r=>r.width>20&&r.height>20),'Every overview panel must be visible');
  assert(overview.rects['jw-overview-trades'].top>overview.rects['cum-card'].top,'Trade table must be beneath analysis charts');
  if(overview.viewport.width>1130)assert(overview.rects['jw-review'].left>=overview.rects['jw-overview-trades'].right-1,'Review panel must be on the right of the table');
  const interactions=await workspace.webContents.executeJavaScript(`(()=>{
    const q=id=>document.getElementById(id);
    const filters=document.querySelector('.dash-filters');const collapsed=filters.hidden;q('jw-desktop-filter').click();const open=!filters.hidden;q('jw-desktop-filter').click();
    const info=q('tsc-card').querySelector('.dash-info');info.click();const chartInfo=!info.nextElementSibling.hidden;info.click();
    q('jw-overview-trade-body').querySelectorAll('tr')[1].click();
    const row=q('jw-overview-trade-body').querySelectorAll('tr')[1];const selected=row.classList.contains('jw-selected');
    document.querySelector('[data-jw-chart=drawdown]').click();const drawdown=!q('drawdown-card').hidden&&q('cum-card').hidden;
    document.querySelector('[data-jw-chart=equity]').click();
    q('jw-overview-search').value='NOT-A-SYMBOL';q('jw-overview-search').dispatchEvent(new Event('input',{bubbles:true}));
    const search=q('jw-overview-trade-body').textContent.includes('No trades match');
    q('jw-overview-search').value='';q('jw-overview-search').dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('[data-jw-mode-target=beginner]').click();const beginner=document.body.dataset.jwMode==='beginner';document.querySelector('[data-jw-mode-target=advanced]').click();
    document.scrollingElement.scrollTop=0;
    return {selected,drawdown,search,beginner,collapsed,open,chartInfo};
  })()`);
  assert.deepEqual(interactions,{selected:true,drawdown:true,search:true,beginner:true,collapsed:true,open:true,chartInfo:true});
  await capture(workspace,'04-journal-overview-sample');
  // Also capture the lower half so a short CI display never hides those panels.
  await workspace.webContents.executeJavaScript("document.getElementById('jw-insights-slot').scrollIntoView({block:'end',behavior:'instant'})");
  await capture(workspace,'05-journal-overview-lower');
  await workspace.webContents.executeJavaScript("document.scrollingElement.scrollTop=0");
  // Apply a synthetic frame source through the real Rift CSS state. No owned
  // cosmetic or cloud mutation is needed to verify the widget overlay.
  const frame=await workspace.webContents.executeJavaScript(`(()=>{
    const root=document.documentElement, card=document.querySelector('.jw-kpi');
    root.classList.add('tp-rift-skin','tp-rift-premium','tp-rift-liquidated');
    root.dataset.riftSkin='liquidated';
    root.style.setProperty('--rift-widget-frame','linear-gradient(#ffad4a,#d44726)');
    const premium=getComputedStyle(card,'::after');
    const result={image:premium.borderImageSource,pointer:premium.pointerEvents,frameWidth:premium.borderTopWidth,slice:premium.borderImageSlice};
    root.classList.remove('tp-rift-premium');
    result.thin=getComputedStyle(card,'::after').borderImageSource;
    root.classList.remove('tp-rift-skin','tp-rift-liquidated');
    delete root.dataset.riftSkin;
    root.style.removeProperty('--rift-widget-frame');
    return result;
  })()`);
  assert.match(frame.image,/linear-gradient/,'Premium widget frame missing');
  assert.equal(frame.pointer,'none','Premium frame must not intercept clicks');
  assert.equal(frame.slice,'105','Liquidated frame must use its premium artwork slice');
  // Chromium snaps border thickness to physical pixels; fractional zoom/DPI
  // can report a slightly smaller computed CSS width than the declared 17px.
  assert(parseFloat(frame.frameWidth)>=15 && parseFloat(frame.frameWidth)<=18,'Liquidated frame must retain its premium thickness: '+frame.frameWidth);
  assert.equal(frame.thin,'none','Thin border setting must remove premium artwork');
  // A different account must be a separate workspace, not a filter on General.
  const accountIsolation=await workspace.webContents.executeJavaScript(`(()=>{
    const q=id=>document.getElementById(id), A=window.TscJournalAccounts, J=window.TscJournal, storage=localStorage;
    const select=id=>{q('journal-account').value=id;q('journal-account').dispatchEvent(new Event('change',{bubbles:true}));};
    const read=id=>J.readCached(A.storageKey(id));
    const count=()=>q('jw-overview-trade-body').querySelectorAll('tr[data-jw-trade-id]').length;
    const balance=value=>{q('start-balance').value=String(value);q('start-balance').dispatchEvent(new Event('change',{bubbles:true}));};
    const note=plan=>{const now=new Date().toISOString();const result=J.normalizeNote({id:J.createId(),date:'2025-01-01',plan,review:'',createdAt:now,updatedAt:now});const detail={note:result.note,ok:false};document.dispatchEvent(new CustomEvent('tsc-journal-save-note',{detail}));return detail.ok;};
    balance(50000);const generalNote=note('General plan');
    select('lucid');const lucidWasEmpty=count()===0 && read('lucid').trades.length===0 && q('start-balance').value==='0';
    balance(25000);const lucidNote=note('Lucid plan');
    document.querySelector('[data-jw-view=trades]').click();q('load-sample').click();document.querySelector('[data-jw-view=overview]').click();
    const lucidSample=count()===5;
    select('topstep');const topstepEmpty=count()===0 && read('topstep').notes.length===0;
    // Creating a custom journal must not create, delete, or relabel existing trades.
    select('__new__');q('journal-account-name').value='Topstep 50K #2';q('journal-account-form').requestSubmit();
    const newId=q('journal-account').value;const customEmpty=newId.startsWith('account-')&&count()===0;
    // Simulated General cloud reconciliation must never overwrite the selected custom journal.
    document.dispatchEvent(new CustomEvent('tsc-journal-apply',{detail:{journal:read('general')}}));
    const remoteIsolated=count()===0;
    select('lucid');const lucidRestored=count()===5 && q('start-balance').value==='25000';
    select('general');const generalRestored=count()===5 && q('start-balance').value==='50000';
    const separateNotes=read('general').notes.some(n=>n.plan==='General plan')&&read('lucid').notes.some(n=>n.plan==='Lucid plan')&&!read('lucid').notes.some(n=>n.plan==='General plan');
    select('lucid');document.scrollingElement.scrollTop=0;
    return {generalNote,lucidNote,lucidWasEmpty,lucidSample,topstepEmpty,customEmpty,remoteIsolated,lucidRestored,generalRestored,separateNotes,persisted:A.active(storage)==='lucid'};
  })()`);
  assert(Object.values(accountIsolation).every(Boolean),JSON.stringify(accountIsolation));
  await capture(workspace,'06-journal-lucid-account');
  await workspace.webContents.reloadIgnoringCache();
  await wait(workspace,"document.readyState === 'complete' && document.getElementById('journal-account').value === 'lucid' && document.querySelectorAll('#jw-overview-trade-body tr[data-jw-trade-id]').length === 5");
  // Test the real desktop download IPC + renderer integration using completed
  // synthetic exports, not live trading credentials or a broker API.
  const {session}=require('electron');
  const {EventEmitter}=require('node:events');
  const ses=session.fromPartition('persist:tsc-topstepx');
  const csvHeader='Id,AccountName,ContractName,EnteredAt,ExitedAt,EntryPrice,ExitPrice,Fees,PnL,Size,Type';
  const csvRow=(id,account)=>[id,account,'MNQZ6','12/01/2026 09:35:00 -05:00','12/01/2026 09:50:00 -05:00',21000,21010,0,20,1,'Long'].join(',');
  async function exportReport(name,text){
    const file=path.join(app.getPath('userData'),name);
    await fs.writeFile(file,text);
    const item=new EventEmitter();
    item.getFilename=()=>name;item.getSavePath=()=>file;item.getTotalBytes=()=>Buffer.byteLength(text);
    ses.emit('will-download',{},item,{getURL:()=> 'https://www.topstepx.com/trades'});
    item.emit('done',{},'completed');
  }
  const firstReport=[csvHeader,csvRow('smoke-1','TSC-123'),csvRow('smoke-2','TSC-456')].join('\n');
  await workspace.webContents.executeJavaScript("document.getElementById('jw-import').click();");
  await wait(workspace,"document.getElementById('smart-import-dialog').open && !document.getElementById('smart-import-native').hidden");
  // Exercise the real renderer picker and Electron IPC route without accessing
  // a live trading account. Block the broker request in this isolated smoke session.
  ses.webRequest.onBeforeRequest({urls:['https://*.topstepx.com/*']},(_details,callback)=>callback({cancel:true}));
  const pickPlatform=async id=>workspace.webContents.executeJavaScript(`(()=>{const s=document.getElementById('jw-export-platform');s.value=${JSON.stringify(id)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  const accountBeforeExport=await workspace.webContents.executeJavaScript("document.getElementById('account-bar').textContent");
  await pickPlatform('rithmic');
  await wait(workspace,"document.getElementById('jw-export-open').hidden && document.getElementById('jw-export-steps').textContent.includes('Qty Filled')");
  await pickPlatform('topstepx');
  await wait(workspace,"!document.getElementById('jw-export-open').hidden && document.getElementById('jw-export-steps').textContent.includes('Trades')");
  await capture(workspace,'09-journal-platform-picker');
  await workspace.webContents.executeJavaScript("document.getElementById('jw-export-open').click()");
  await wait(workspace,"window.tscTradePortal.browser.getState().then(x=>x.workspaceVisible && x.tabs.some(t=>t.platformKey==='topstepx' && x.maximizedTabId===t.id) && !document.getElementById('tp-browser-host').hidden && !document.getElementById('tp-ws-export-guide').hidden && !document.querySelector('#tp-ws-export-guide button').disabled && !document.getElementById('smart-import-dialog').open)");
  await workspace.webContents.executeJavaScript("document.querySelector('#tp-ws-export-guide button').click()");
  try {
    await wait(workspace,"document.getElementById('smart-import-dialog').open && document.getElementById('tp-browser-host').hidden && window.tscTradePortal.browser.getState().then(x=>!x.workspaceVisible)");
  } catch (err) {
    console.error("Journal export return diagnostic",await workspace.webContents.executeJavaScript("window.tscTradePortal.browser.getState().then(state=>({state,dialogOpen:document.getElementById('smart-import-dialog').open,hostHidden:document.getElementById('tp-browser-host').hidden,guideHidden:document.getElementById('tp-ws-export-guide').hidden,returnDisabled:document.querySelector('#tp-ws-export-guide button').disabled}))"));
    await capture(workspace,'09b-journal-export-return-failure');
    throw err;
  }
  assert.equal(await workspace.webContents.executeJavaScript("document.getElementById('account-bar').textContent"),accountBeforeExport,'Export navigation must preserve the journal selection');
  assert.equal(await workspace.webContents.executeJavaScript("document.getElementById('jw-export-platform').value"),'topstepx','Return should preserve the export provider');
  await workspace.webContents.executeJavaScript("window.tscTradePortal.browser.getState().then(x=>Promise.all(x.tabs.filter(t=>t.platformKey==='topstepx').map(t=>window.tscTradePortal.browser.closeTab(t.id))))");
  ses.webRequest.onBeforeRequest(null);
  const optedOut=await workspace.webContents.executeJavaScript("window.tscTradePortal.journalDownloads.status().then(x=>!x.enabled)");
  // Opening TopstepX from the Journal export flow turns download auto-catch on automatically.
  assert.equal(optedOut,false,'Journal Open TopstepX must enable download auto-catch');
  if (optedOut) await workspace.webContents.executeJavaScript("document.getElementById('smart-import-enabled').click()");
  await wait(workspace,"window.tscTradePortal.journalDownloads.status().then(x=>x.enabled)");
  await pickPlatform('');
  await exportReport('smart-first.csv',firstReport);
  await wait(workspace,"document.querySelectorAll('#smart-import-pending .jw-import-inbox-row').length===1");
  await capture(workspace,'07-journal-download-inbox');
  await workspace.webContents.executeJavaScript("document.querySelector('#smart-import-pending button').click()");
  await wait(workspace,"document.getElementById('csv-dialog').open && document.querySelectorAll('#csv-account-routes select').length===2");
  const requiresMapping=await workspace.webContents.executeJavaScript("document.getElementById('csv-save').disabled && [...document.querySelectorAll('#csv-account-routes select')].every(x=>!x.value)");
  assert(requiresMapping,'Unmapped accounts must never be assigned silently');
  await workspace.webContents.executeJavaScript(`(()=>{
    [['csv-route-0','topstep'],['csv-route-1','apex']].forEach(([id,value])=>{let s=document.getElementById(id);s.value=value;s.dispatchEvent(new Event('change',{bubbles:true}));});
  })()`);
  await wait(workspace,"!document.getElementById('csv-save').disabled && document.getElementById('csv-preview-summary').textContent.includes('2 new trades')");
  const importLayout=await workspace.webContents.executeJavaScript(`(()=>{
    const dialog=document.getElementById('csv-dialog').getBoundingClientRect();
    const select=getComputedStyle(document.getElementById('csv-route-0'));
    const checkbox=getComputedStyle(document.getElementById('csv-remember'));
    return {centered:Math.abs(dialog.left+dialog.width/2-innerWidth/2)<20 && Math.abs(dialog.top+dialog.height/2-innerHeight/2)<20,arrow:select.backgroundRepeat,checkbox:checkbox.appearance};
  })()`);
  assert(importLayout.centered,'Account routing dialog must be centered');
  assert.equal(importLayout.arrow,'no-repeat','Select arrow must not tile');
  assert.equal(importLayout.checkbox,'auto','Checkbox must show its checked state');
  await capture(workspace,'08-journal-account-routing');
  await workspace.webContents.executeJavaScript("document.getElementById('csv-save').click()");
  await wait(workspace,"window.tscTradePortal.journalDownloads.status().then(x=>x.pending.length===0 && JSON.parse(localStorage.getItem('tsc-journal-account-v1:topstep')).trades.length===1)");
  await wait(workspace,"JSON.parse(localStorage.getItem('tsc-journal-account-v1:apex')).trades.length===1");
  const userData=app.getPath('userData');
  // A pending download confirmed manually is imported, then its unchanged CSV is safely removed from disk.
  assert.equal(require('node:fs').existsSync(path.join(userData,'smart-first.csv')),false,'Manually imported download CSV must be cleaned up');
  await exportReport('smart-repeat.csv',firstReport);
  await wait(workspace,"document.getElementById('save-confirm').textContent.includes('2 duplicates skipped')");
  await wait(workspace,"window.tscTradePortal.journalDownloads.status().then(x=>x.pending.length===0)");
  assert.equal(require('node:fs').existsSync(path.join(userData,'smart-repeat.csv')),false,'Auto-imported duplicate download CSV must be cleaned up');
  await exportReport('smart-new.csv',[csvHeader,csvRow('smoke-3','TSC-123')].join('\n'));
  await wait(workspace,"JSON.parse(localStorage.getItem('tsc-journal-account-v1:topstep')).trades.length===2");
  await wait(workspace,"window.tscTradePortal.journalDownloads.status().then(x=>x.pending.length===0)");
  assert.equal(require('node:fs').existsSync(path.join(userData,'smart-new.csv')),false,'Auto-imported download CSV must be cleaned up');
  // Without an active export started from a journal, an unlabelled TopstepX report stays queued.
  await workspace.webContents.executeJavaScript("localStorage.removeItem('tsc-journal-export-target-v1')");
  const unlabelled=[csvHeader.replace('AccountName,',''),csvRow('smoke-4','').replace('smoke-4,,','smoke-4,')].join('\n');
  await exportReport('smart-unlabelled.csv',unlabelled);
  await wait(workspace,"window.tscTradePortal.journalDownloads.status().then(x=>x.pending.length===1)");
  // Unimported (still queued) downloads stay untouched on disk.
  assert.equal(require('node:fs').existsSync(path.join(userData,'smart-unlabelled.csv')),true,'Unimported download CSV must stay on disk');
  const smartImport=await workspace.webContents.executeJavaScript(`(async()=>{
    const x=await window.tscTradePortal.journalDownloads.status();
    const read=id=>JSON.parse(localStorage.getItem('tsc-journal-account-v1:'+id)).trades.length;
    return {optedOut:true,mappingRequired:true,topstep:read('topstep'),apex:read('apex'),lucid:read('lucid'),unlabelledPending:x.pending.length,enabled:x.enabled};
  })()`);
  assert.deepEqual(smartImport,{optedOut:true,mappingRequired:true,topstep:2,apex:1,lucid:5,unlabelledPending:1,enabled:true});
  await fs.writeFile(path.join(out,'journal-check.json'),JSON.stringify({status:'passed',localInsights:true,aiDisabled:true,frame,overview,interactions,accountIsolation,smartImport,importLayout},null,2));
  const replay=openReplay();
  await wait(replay,"document.readyState === 'complete' && !!window.tscNativeReplay && !!document.getElementById('create-open')");
  await replay.webContents.executeJavaScript("document.getElementById('create-open').click()");
  await wait(replay,"!document.getElementById('create-view').hidden && document.getElementById('create-view').getBoundingClientRect().height > 100 && document.getElementById('db-verify').textContent === 'Activate Futures Data'");
  await capture(replay,'02-native-create-session');
  await service.connect('db-'+'a'.repeat(29));
  await replay.webContents.executeJavaScript("(()=>{ const set=(id,v)=>{const e=document.getElementById(id); e.value=v; e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}; set('create-name','Desktop smoke fixture');set('create-firm','none');set('create-balance','50000');set('db-symbol','MNQ');set('db-start','2025-01-06');set('db-end','2025-01-06');document.getElementById('create-form').requestSubmit();})()");
  try { await wait(replay,"!document.getElementById('replay-view').hidden",60000); }
  catch (e) { await capture(replay,'03-replay-error'); console.error(await replay.webContents.executeJavaScript("({form:document.getElementById('create-error')?.textContent, data:document.getElementById('db-error')?.textContent, status:document.getElementById('db-key-status')?.textContent})")); throw e; }
  try {
    await wait(replay,"document.body.classList.contains('bt-mode-replay') && innerWidth >= 1024 && document.getElementById('chart').getBoundingClientRect().height > 100");
  } catch(error) {
    const metrics=await replay.webContents.executeJavaScript("({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,classes:document.body.className,chart:document.getElementById('chart').getBoundingClientRect().toJSON(),grid:getComputedStyle(document.getElementById('bt-workspace-grid')).display})");
    console.error('Replay layout diagnostic',JSON.stringify({metrics,contentSize:replay.getContentSize(),zoom:replay.webContents.getZoomFactor()}));
    await capture(replay,'03-replay-layout-failure');
    throw error;
  }
  await replay.webContents.executeJavaScript("(()=>{for(let i=0;i<65;i++){const step=document.getElementById('step');if(step && !step.disabled)step.click();}})()");
  await fs.writeFile(path.join(out,'viewport.json'),JSON.stringify({contentSize:replay.getContentSize(),zoom:replay.webContents.getZoomFactor(),renderer:await replay.webContents.executeJavaScript("({width:innerWidth,height:innerHeight,chart:document.getElementById('chart').getBoundingClientRect().toJSON(),theme:document.documentElement.dataset.theme})")},null,2));
  await capture(replay,'03-replay-test-fixture');
  await fs.writeFile(path.join(out,'result.json'),JSON.stringify({status:'passed',workspace:'bundled',journal:'sample data, insights, inspector, Rift CSS and AI release gate',replay:'mock Databento fixture',liveAuth:false,liveBilling:false},null,2));
  app.exit(0);
}
module.exports={run,client,vault};
