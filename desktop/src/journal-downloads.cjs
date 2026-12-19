'use strict';
// Only observe completed exports initiated in a supported embedded trading page.
// Keep the original download untouched; persist bounded references, never passwords,
// broad Downloads-folder access, or a second copy of the trading report.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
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
function createJournalDownloads({settingsFile, parse, onChange = ()=>{}}) {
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
  async function completed(item, source, name) {
    if (!data.enabled) return;
    try {
      const file = item.getSavePath();
      if (!path.isAbsolute(file)) return;
      const bytes = await fileBytes(file);
      const report = bytes.toString('utf8');
      if (report.includes('\0') || report.includes('\uFFFD')) return;
      const parsed = parse(report);
      // Recognized reports only; unrelated downloads remain ordinary downloads.
      if (!parsed.preset || !parsed.trades.length) return;
      if (!data.enabled) return;
      const hash=checksum(bytes);
      if (data.pending.some(ref=>ref.hash===hash && ref.source===source)) return;
      if (data.pending.length >= MAX_PENDING) { message='Download inbox is full. Review pending files or use manual import.'; notify(); return; }
      const ref={id:crypto.randomBytes(16).toString('hex'),source,name,path:file,hash,size:bytes.length,createdAt:new Date().toISOString()};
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
        item.once('done',(_done,state)=>{ if(state==='completed') void completed(item,source,name); });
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
  function dismiss(id) {
    return save({...data,pending:data.pending.filter(r=>r.id!==id)});
  }
  return {observe,status,setEnabled,read,dismiss};
}
module.exports={createJournalDownloads,tradingHost,MAX_BYTES,MAX_PENDING};
