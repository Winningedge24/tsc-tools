const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../../journal/accounts.js');
const J = require('../../journal/journal.js');
function storage() {
  const data = new Map();
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key)};
}
test('legacy General key, named account creation and rename, persistent selection',()=>{
  const s=storage();
  assert.equal(A.active(s),'general');
  assert.equal(A.storageKey('general'),J.STORAGE_KEY);
  assert.deepEqual(A.registry(s).map(r=>r.name),['General','Lucid','Topstep','Apex']);
  A.saveName(s,'account-1',' Lucid 50K #2 ');
  A.select(s,'account-1');
  assert.equal(A.active(s),'account-1');
  assert.equal(A.registry(s).at(-1).name,'Lucid 50K #2');
  A.saveName(s,'account-1','Lucid 50K #3');
  assert.equal(A.storageKey('account-1'),'tsc-journal-account-v1:account-1');
  assert.throws(()=>A.saveName(s,'account-2','lucid'),/already exists/);
  assert.throws(()=>A.select(s,'missing'),/not found/);
});
test('identical trade IDs and same-day notes remain distinct; replacement and deletion are scoped',()=>{
  const s=storage(), now='2026-12-18T15:30:00.000Z';
  const example=J.sampleJournal(now,()=>Math.random().toString(36).slice(2));
  for(const [id,plan,balance] of [['general','General plan',50000],['lucid','Lucid plan',25000],['topstep','Topstep plan',150000]]) {
    const normalized=J.normalizeNote({id:'same-note',date:'2026-12-18',createdAt:now,updatedAt:now,plan,review:''});
    assert(normalized.ok,JSON.stringify(normalized.errors));
    const state=J.upsertNote(example,normalized.note);
    s.setItem(A.storageKey(id),J.serializeJournal(state));
    s.setItem(A.balanceKey(id),String(balance));
  }
  const get=id=>J.validateImport(JSON.parse(s.getItem(A.storageKey(id)))).journal;
  assert.equal(get('general').trades.length,get('lucid').trades.length);
  assert.equal(get('topstep').notes.find(n=>n.id==='same-note').plan,'Topstep plan');
  assert.equal(s.getItem(A.balanceKey('lucid')),'25000');
  s.setItem(A.storageKey('lucid'),J.serializeJournal(J.emptyJournal()));
  assert.equal(get('lucid').trades.length,0);
  assert(get('general').trades.length>0);
  assert(get('topstep').trades.length>0);
  assert.equal(get('general').notes.find(n=>n.date==='2026-12-18').plan,'General plan');
});
