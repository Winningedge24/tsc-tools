/* Account-aware CSV planning. No network or credentials; all writes are
   validated per journal, with retry-safe duplicate checks before committing. */
(function(root,factory){
  "use strict";
  var api=factory();
  if(typeof module==="object" && module.exports)module.exports=api;
  if(root)root.TscJournalSmartImport=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  var LINK_KEY="tsc-journal-import-links-v1";
  function groups(parsed) {
    return (parsed.groups || [{accountId:"",trades:parsed.trades||[]}]).filter(function(group){return group.trades.length>0;});
  }
  function scope(parsed,group) {
    var provider=String(parsed.preset||"").split("-")[0];
    if(!provider || !group.accountId || !/^[a-z]+$/.test(provider))return "";
    return JSON.stringify([provider,group.accountId]);
  }
  function links(storage) {
    try {
      var value=JSON.parse(storage.getItem(LINK_KEY)||"[]");
      return Array.isArray(value)?value.filter(function(x){return x && typeof x.key==="string" && typeof x.journalId==="string";}).slice(0,500):[];
    } catch(e){return [];}
  }
  function destinations(storage,parsed,registry,active) {
    var saved=links(storage), rows=groups(parsed);
    return rows.map(function(group){
      var key=scope(parsed,group);
      var match=key && saved.find(function(x){return x.key===key;});
      if(match && registry.some(function(r){return r.id===match.journalId;}))return match.journalId;
      // A file with no account information needs confirmation every time.
      return rows.length===1 && !group.accountId ? active || "" : "";
    });
  }
  function remember(storage,parsed,ids) {
    var rows=links(storage);
    groups(parsed).forEach(function(group,i){
      var key=scope(parsed,group);
      if(!key || !ids[i])return;
      rows=rows.filter(function(row){return row.key!==key;});
      rows.push({key:key,journalId:ids[i]});
    });
    storage.setItem(LINK_KEY,JSON.stringify(rows.slice(-500)));
  }
  function canAuto(storage,parsed,registry){
    var rows=groups(parsed);
    if(!parsed.preset || parsed.kind!=="round" || !rows.length || (parsed.warnings||[]).length || (parsed.skipped||[]).length || (parsed.open||[]).length)return false;
    if(!rows.every(function(g){return !!scope(parsed,g);}))return false;
    var ids=destinations(storage,parsed,registry,"");
    return ids.every(Boolean) && new Set(ids).size===ids.length;
  }
  // Keep the existing v1 fingerprint for reports without a stable broker ID.
  // Where available, use a durable broker ID plus execution fingerprint; identical
  // fills with different report IDs are not incorrectly collapsed.
  function identity(trade) {
    var id=String(trade.brokerId||"");
    var source=String(trade.importSource||"");
    var hash=String(trade.importHash||"");
    if(!/^[a-zA-Z0-9._:-]{1,80}$/.test(id) || !/^[a-z0-9-]+$/.test(source))return hash;
    var next="v2|"+source+"|"+id+(source==="topstep-trades"?"":"|"+hash.slice(3));
    return next.length<=180 ? next : hash;
  }
  function split(existing,incoming) {
    var known=new Set(),legacy=new Set(),add=[],skip=[];
    existing.forEach(function(t){if(t.importHash){known.add(t.importHash);if(t.importHash.indexOf("v1|")===0)legacy.add(t.importHash);}});
    incoming.forEach(function(t){
      var hash=identity(t);
      // Historical imports used a v1 key. Never duplicate those on upgrade.
      if(known.has(hash) || legacy.has(t.importHash)){skip.push(t);return;}
      if(hash)known.add(hash);
      add.push(Object.assign({},t,{importHash:hash}));
    });
    return {add:add,skip:skip};
  }
  function plan(storage,parsed,ids,registry,accounts,api,now) {
    var rows=groups(parsed), batches=[],added=0,skipped=0;
    if(!rows.length)return {ok:false,error:"No closed trades were found."};
    if(ids.length!==rows.length || ids.some(function(id){return !registry.some(function(r){return r.id===id;});}))return {ok:false,error:"Choose a journal for every account in the report."};
    if(new Set(ids).size!==ids.length)return {ok:false,error:"Choose a separate journal for each account so their trades stay independent."};
    try {
      rows.forEach(function(group,i){
        var id=ids[i],raw=storage.getItem(accounts.storageKey(id)),base=raw===null?api.emptyJournal():JSON.parse(raw);
        var checked=api.validateImport(base);
        if(!checked.ok)throw Error("A destination journal could not be read. It was left untouched.");
        var parts=split(checked.journal.trades,group.trades);
        var made=api.materializeBrokerTrades(parts.add,{now:now||new Date().toISOString(),createId:api.createId});
        if(!made.ok)throw Error(made.errors[0]||"A trade could not be validated.");
        var next=checked.journal;
        next.trades=next.trades.concat(made.trades);
        if(!api.validateImport(next).ok)throw Error("A destination journal is full or invalid. Export a backup before continuing.");
        batches.push({id:id,journal:next,added:made.trades.length,skipped:parts.skip.length});
        added+=made.trades.length;skipped+=parts.skip.length;
      });
      return {ok:true,batches:batches,added:added,skipped:skipped};
    }catch(e){return {ok:false,error:e.message||"Could not read destination journals."};}
  }
  function commit(storage,plan,accounts,api) {
    var saved=[];
    if(!plan.ok)return {ok:false,saved:saved,error:plan.error};
    try {
      plan.batches.forEach(function(batch){
        if(batch.added){storage.setItem(accounts.storageKey(batch.id),api.serializeJournal(batch.journal));saved.push(batch);}
      });
      return {ok:true,saved:saved};
    }catch(e){return {ok:false,saved:saved,error:"Some journals could not be saved. Retry this export; previously saved trades will be skipped."};}
  }
  return {LINK_KEY:LINK_KEY,groups:groups,scope:scope,links:links,destinations:destinations,remember:remember,canAuto:canAuto,identity:identity,split:split,plan:plan,commit:commit};
});
