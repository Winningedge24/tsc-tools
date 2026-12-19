'use strict';
// Only observe completed exports initiated in a supported embedded trading page.
// Keep the original download untouched until it is imported; persist bounded references, never passwords,
// broad Downloads-folder access, or a second copy of the trading report.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PENDING = 20;
const DOMAINS = ['topstepx.com','tradovate.com','ninjatrader.com','rithmic.com','lucidtrading.com','apextraderfunding.com'];
function tradingHost(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    return DOMAINS.find(host => u.hostname === host || u.hostname.endsWith('.'+host)) || '';
  } catch { return ''; }
}
function checksum(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }
function safeName(value) { return path.basename(String(value || '').replace(/\\/g,'/')).slice(0,160); }
function validRef(ref) {
  return ref && /^[a-f0-9]{32}$/.test(ref.id) && DOMAINS.includes(ref.source) &&
    typeof ref.path === 'string' && path.isAbsolute(ref.path) && /\.csv$/i.test(ref.name) &&
    /^[a-f0-9]{64}$/.test(ref.hash) && Number.isInteger(ref.size) && ref.size > 0 && ref.size <= MAX_BYTES;
}
async function fileBytes(file) {
  const stat = await fs.promises.lstat(file);
  if (!stat.isFile() || stat.size < 1 || stat.size > MAX_BYTES) throw new Error('Report must be a CSV under 2 MB.');
  const handle = await fs.promises.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const actual = await handle.stat();
    if (!actual.isFile() || actual.size > MAX_BYTES || actual.size < 1) throw new Error('Invalid report.');
    const buffer = Buffer.alloc(actual.size + 1);
    const {bytesRead} = await handle.read(buffer,0,buffer.length,0);
    if (bytesRead !== actual.size) throw new Error('Report changed while reading.');
    return buffer.subarray(0,bytesRead);
  } finally { await handle.close(); }
}
function createJournalDownloads({settingsFile, parse, onChange = ()=>{}, tempDir = path.join(os.tmpdir(),'tradeportal-journal-exports')}) {
  // Private app-managed folder for exports saved automatically (no OS Save As dialog).
  const managedRoot=path.resolve(tempDir);
  function inManagedDir(file) {
    if (typeof file!=='string' || !path.isAbsolute(file)) return false;
    const rel=path.relative(managedRoot,path.resolve(file));
    return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel) && !rel.includes(path.sep);
  }
  let data = {enabled:false, pending:[]};
  let message = '';
  const observed = new WeakSet();
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile,'utf8'));
    data = {enabled:raw.enabled===true,pending:Array.isArray(raw.pending)?raw.pending.filter(validRef).slice(0,MAX_PENDING):[]};
  } catch {}
  function status() {
    return {enabled:data.enabled,message,pending:data.pending.map(({id,name,source,createdAt})=>({id,name,source,createdAt}))};
  }
  function notify() { try { onChange(status()); } catch {} }
  function save(next) {
    const tmp=settingsFile+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify(next),{mode:0o600});
    fs.renameSync(tmp,settingsFile);
    data=next; notify();
    return status();
  }
  function setEnabled(enabled) {
    message='';
    return save({...data,enabled:enabled===true});
  }
  // Delete an app-managed temp export only if it is still the exact regular file we recorded.
  async function removeManaged(file, expected) {
    if (!inManagedDir(file)) return false;
    try {
      const stat=await fs.promises.lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink()) return false;
      if (expected) {
        if (stat.size!==expected.size) return false;
        const bytes=await fileBytes(file);
        if (bytes.length!==expected.size || checksum(bytes)!==expected.hash) return false;
      }
      await fs.promises.unlink(file);
      return true;
    } catch { return false; }
  }
  async function completed(item, source, name, managedTemp=false) {
    if (!data.enabled) return;
    let file='';
    try {
      file = item.getSavePath();
      if (!path.isAbsolute(file)) return;
      const bytes = await fileBytes(file);
      const report = bytes.toString('utf8');
      if (report.includes('\0') || report.includes('\uFFFD')) return;
      const parsed = parse(report);
      // Recognized reports only; unrelated downloads remain ordinary downloads.
      if (!parsed.preset || !parsed.trades.length) return;
      if (!data.enabled) return;
      const hash=checksum(bytes);
      if (data.pending.some(ref=>ref.hash===hash && ref.source===source)) {
        // Identical export already queued: drop our redundant auto-saved temp copy.
        if (managedTemp && inManagedDir(file)) await removeManaged(file,{hash,size:bytes.length});
        return;
      }
      if (data.pending.length >= MAX_PENDING) { message='Download inbox is full. Review pending files or use manual import.'; notify(); return; }
      const ref={id:crypto.randomBytes(16).toString('hex'),source,name,path:file,hash,size:bytes.length,createdAt:new Date().toISOString(),...(managedTemp && inManagedDir(file)?{managedTemp:true}:{})};
      message='';
      save({...data,pending:[...data.pending,ref]});
    } catch {
      message='A trading export could not be added. The downloaded file can still be imported manually.';
      notify();
    }
  }
  function observe(ses) {
    if (!ses || observed.has(ses)) return;
    observed.add(ses);
    ses.on('will-download',(_event,item,wc)=>{
      if (!data.enabled) return;
      let source,name;
      try {
        source=tradingHost(wc.getURL());
        name=safeName(item.getFilename());
        if (!source || !/\.csv$/i.test(name) || item.getTotalBytes()>MAX_BYTES) return;
        let managedTemp=false;
        // No save path chosen yet: save straight into our private temp folder, which skips
        // the OS Save As dialog. An explicit path (user or test) is never overridden.
        if (!item.getSavePath() && typeof item.setSavePath==='function') {
          fs.mkdirSync(managedRoot,{recursive:true,mode:0o700});
          item.setSavePath(path.join(managedRoot,crypto.randomBytes(8).toString('hex')+'-'+safeName(name)));
          managedTemp=true;
        }
        item.once('done',(_done,state)=>{
          if(state==='completed') void completed(item,source,name,managedTemp);
          else if(managedTemp) { try { void removeManaged(item.getSavePath()); } catch {} }
        });
      } catch {}
    });
  }
  async function read(id) {
    const ref=data.pending.find(r=>r.id===id);
    if (!ref) return {ok:false,error:'This export is no longer pending.'};
    try {
      const bytes=await fileBytes(ref.path);
      if(bytes.length!==ref.size || checksum(bytes)!==ref.hash) return {ok:false,error:'The downloaded file changed. Import the new file manually.'};
      return {ok:true,text:bytes.toString('utf8')};
    } catch { return {ok:false,error:'The downloaded file is unavailable. Import it manually or dismiss it.'}; }
  }
  // After a verified successful import: delete the downloaded CSV only if it is still
  // the exact regular file (same size and SHA-256) that was queued. Modified files,
  // symlinks, and unreadable files are left on disk. The pending ref is cleared either way.
  async function complete(id) {
    const ref=data.pending.find(r=>r.id===id);
    if (!ref) return {ok:false,deleted:false,error:'This export is no longer pending.',status:status()};
    let deleted=false;
    try {
      const stat=await fs.promises.lstat(ref.path);
      if (stat.isFile() && !stat.isSymbolicLink() && stat.size===ref.size) {
        const bytes=await fileBytes(ref.path);
        const again=await fs.promises.lstat(ref.path);
        if (again.isFile() && !again.isSymbolicLink() && bytes.length===ref.size && checksum(bytes)===ref.hash) {
          await fs.promises.unlink(ref.path);
          deleted=true;
        }
      }
    } catch {
      // Already removed or unreadable: cleanup is non-fatal and never deletes blindly.
    }
    const next=save({...data,pending:data.pending.filter(r=>r.id!==id)});
    return {ok:true,deleted,status:next};
  }
  // Never deletes a user-chosen download. App-managed temp exports are removed (only if
  // unchanged) so dismissed reports never leak in the temp folder.
  async function dismiss(id) {
    const ref=data.pending.find(r=>r.id===id);
    const next=save({...data,pending:data.pending.filter(r=>r.id!==id)});
    if (ref && ref.managedTemp===true && !data.pending.some(r=>r.path===ref.path)) await removeManaged(ref.path,ref);
    return next;
  }
  return {observe,status,setEnabled,read,dismiss,complete};
}
module.exports={createJournalDownloads,tradingHost,MAX_BYTES,MAX_PENDING};
