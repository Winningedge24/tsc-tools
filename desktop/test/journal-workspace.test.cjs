'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const w=require('../../journal/workspace.js');
const t=(n, props={})=>({id:'id-'+n,tradedAt:'2026-12-18T09:'+String(n).padStart(2,'0'),pnl:100,setup:'Pullback',followedRules:true,symbol:'MNQ',side:'long',...props});
test('expectancy and trade-level drawdown include scratches but no open positions',()=>{
  const r=w.metrics([t(0),t(1,{pnl:-60}),t(2,{pnl:-50}),t(3,{pnl:30}),t(4,{pnl:0}),t(5,{pnl:500,open:true})]);
  assert.equal(r.count,5); assert.equal(r.net,20); assert.equal(r.expectancy,4); assert.equal(r.maxDrawdown,110);
  assert.equal(r.winRate,.4); assert.equal(r.assessed,5); assert.equal(r.adherence,1);
  assert.equal(w.metrics([]).net,null);
});
test('sample trades never contaminate real insights or AI snapshots',()=>{
  const rows=[t(0,{pnl:20,notes:'private',chartUrl:'https://example.net/chart'}),t(1,{pnl:99999,sample:true})];
  assert.equal(w.analyze(rows).metrics.net,20);
  const snap=w.snapshot(rows,[{date:'2026-12-18',plan:'private'}],{task:'trade',selectedId:'id-0'});
  assert.equal(snap.statistics.count,1);
  assert.equal(snap.selectedTrade.pnl,20);
  const data=JSON.stringify(snap); assert.doesNotMatch(data,/private|example\.net|99999|id-0/);
  const consent=w.snapshot(rows,[],{includeNotes:true});
  assert.equal(consent.recentTrades[0].reflection,'private');
});
test('comparative insights require 10 observations in each group',()=>{
  const a=Array.from({length:10},(_,i)=>t(i)), b=Array.from({length:10},(_,i)=>t(10+i,{setup:'Breakout',pnl:-20,followedRules:false}));
  assert.ok(!w.analyze(a.concat(b.slice(0,9))).insights.some(x=>x.title==='Leading recorded setup'));
  const full=w.analyze(a.concat(b));
  assert.ok(full.insights.some(x=>x.title==='Leading recorded setup'));
  assert.ok(full.insights.some(x=>x.title==='Recorded rule adherence'));
});
test('snapshot bounds notes and recent trades and limits question length',()=>{
  const rows=Array.from({length:25},(_,i)=>t(i,{summary:'A'.repeat(1000)}));
  const notes=Array.from({length:8},(_,i)=>({date:'2026-12-0'+(i+1),review:'B'.repeat(1000)}));
  const snap=w.snapshot(rows,notes,{includeNotes:true,question:'C'.repeat(2000)});
  assert.equal(snap.recentTrades.length,12); assert.equal(snap.recentTrades[0].reflection.length,500);
  assert.equal(snap.dailyNotes.length,5); assert.equal(snap.dailyNotes[0].review.length,400);
  assert.equal(snap.question.length,1500);
});
test('Rift frames reuse the existing premium preference and image without blocking controls',()=>{
  const css=fs.readFileSync(path.join(root,'assets/rift.css'),'utf8');
  const section=css.slice(css.indexOf('/* Journal workspace shares'));
  assert.match(section,/tp-rift-premium body\[data-page="journal"\]/);
  assert.match(section,/border-image:var\(--rift-widget-frame,none\)/);
  assert.match(section,/pointer-events:none/);
  assert.match(section,/data-rift-skin="liquidated"/);
  assert.match(section,/data-rift-skin="sakura"/);
  const html=fs.readFileSync(path.join(root,'journal/index.html'),'utf8');
  for(const id of ['jw-kpis','jw-insight-preview','jw-inspector','jw-coach','jw-playbook','trade-form','day-dialog','calendar','import-csv'])assert.ok(html.includes('id="'+id+'"'),id);
  assert.ok(!html.includes('id="note-form"'),'Daily notes section removed');
});

test('public journal ships without enabled AI coach',()=>{
  assert.equal(w.AI_COACH_ENABLED,false);
  const html=fs.readFileSync(path.join(root,'journal/index.html'),'utf8');
  assert.match(html,/data-jw-view="coach"[^>]*>Insights<\/button>/);
  assert.match(html,/id="jw-coach"[^>]* hidden>/);
  assert.match(html,/data-jw-coach-mode="strategy" hidden/);
  const js=fs.readFileSync(path.join(root,'journal/workspace.js'),'utf8');
  assert.match(js,/if \(!AI_COACH_ENABLED \|\| !pending \|\| busy\) return/);
});

test('realized R is calculated from recorded price levels, never guessed from P&L',()=>{
  assert.equal(w.tradeR(t(0,{entry:100,exit:104,stop:98})),2);
  assert.equal(w.tradeR(t(0,{side:'short',entry:100,exit:96,stop:102})),2);
  assert.equal(w.tradeR(t(0,{entry:100,exit:98,stop:98})),-1);
  assert.equal(w.tradeR(t(0,{entry:100,exit:104,stop:102})),null);
  assert.equal(w.tradeR(t(0,{entry:100,exit:104,stop:null})),null);
  assert.equal(w.metrics([t(0,{entry:100,exit:104,stop:98}),t(1)]).avgR,2);
  assert.equal(w.metrics([t(0)]).avgR,null);
});
test('desktop workspace provides the complete overview and preserves original journal panels',()=>{
  const html=fs.readFileSync(path.join(root,'journal/index.html'),'utf8');
  for(const id of ['jw-desktop-overview','jw-overview-kpis','jw-equity-slot','jw-radar-slot','jw-calendar-slot','jw-overview-table','jw-review','jw-insights-slot','jw-setup-summary','jw-daily-slot'])assert.ok(html.includes('id="'+id+'"'),id);
  const css=fs.readFileSync(path.join(root,'journal/workspace.css'),'utf8');
  assert.match(css,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(css,/#jw-desktop-overview \{ display:grid; grid-template-columns:minmax\(0,1fr\) minmax\(244px,25%\)/);
});
