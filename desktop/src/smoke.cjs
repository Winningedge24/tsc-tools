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
  await fs.writeFile(path.join(out,'result.json'),JSON.stringify({status:'passed',workspace:'bundled',replay:'mock Databento fixture',liveAuth:false,liveBilling:false},null,2));
  app.exit(0);
}
module.exports={run,client,vault};
