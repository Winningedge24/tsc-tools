/* Trading journals are independent local stores. Keep the original General key
   unchanged so older clients and the existing Discord sync remain compatible. */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.TscJournalAccounts = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var GENERAL = "general", REGISTRY_KEY = "tsc-journal-accounts-v1", ACTIVE_KEY = "tsc-journal-active-v1";
  var DEFAULTS = [{id:GENERAL,name:"General"},{id:"lucid",name:"Lucid"},{id:"topstep",name:"Topstep"},{id:"apex",name:"Apex"}];
  function nameOf(value) { return String(value || "").trim().replace(/\s+/g, " "); }
  function validId(value) { return typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value); }
  function registry(storage) {
    var saved;
    try { saved = JSON.parse(storage.getItem(REGISTRY_KEY) || "null"); } catch (e) {}
    var result = DEFAULTS.map(function (row) { return {id:row.id,name:row.name}; });
    if (Array.isArray(saved)) saved.forEach(function (row) {
      if (!row || !validId(row.id) || row.id === GENERAL) return;
      var name = nameOf(row.name);
      if (!name || name.length > 48) return;
      var prior = result.find(function (r) { return r.id === row.id; });
      if (prior) prior.name = name;
      else result.push({id:row.id,name:name});
    });
    return result;
  }
  function active(storage) {
    try {
      var id = storage.getItem(ACTIVE_KEY);
      if (registry(storage).some(function (row) { return row.id === id; })) return id;
    } catch (e) {}
    return GENERAL;
  }
  function select(storage, id) {
    if (!registry(storage).some(function (row) { return row.id === id; })) throw new Error("Journal not found.");
    storage.setItem(ACTIVE_KEY, id);
    return id;
  }
  function saveName(storage, id, name) {
    var rows = registry(storage); name = nameOf(name);
    if (!name || name.length > 48) throw new Error("Enter a journal name (1–48 characters).");
    if (!validId(id) || id === GENERAL) throw new Error("Choose a different journal.");
    if (rows.some(function (row) { return row.id !== id && row.name.toLowerCase() === name.toLowerCase(); })) throw new Error("A journal with this name already exists.");
    var existing = rows.find(function (row) { return row.id === id; });
    if (existing) existing.name = name;
    else rows.push({id:id,name:name});
    storage.setItem(REGISTRY_KEY, JSON.stringify(rows));
    return id;
  }
  function storageKey(id) { return !validId(id) || id === GENERAL ? "tsc-journal-v1" : "tsc-journal-account-v1:" + id; }
  function balanceKey(id) { return !validId(id) || id === GENERAL ? "tsc-journal-balance-v1" : "tsc-journal-account-balance-v1:" + id; }
  return {GENERAL:GENERAL,REGISTRY_KEY:REGISTRY_KEY,ACTIVE_KEY:ACTIVE_KEY,registry:registry,active:active,select:select,saveName:saveName,storageKey:storageKey,balanceKey:balanceKey};
});
