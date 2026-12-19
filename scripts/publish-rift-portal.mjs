/* Run only by the developer to publish cloud-hosted Rift Portal v2 assets.
   node scripts/publish-rift-portal.mjs           (local validation/dry run)
   SUPABASE_SERVICE_ROLE_KEY=... node scripts/publish-rift-portal.mjs --publish
   Portal media is never bundled with the Electron installer. Never place admin keys in the app. */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'rift-art');
const manifest = JSON.parse(readFileSync(resolve(root, 'portal', 'manifest.json'), 'utf8'));
const URL = 'https://uerrtweedpjnputjvjub.supabase.co';
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const publish = process.argv.includes('--publish');
const hash = b => createHash('sha256').update(b).digest('hex');

const CONTENT_TYPES = {
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
};

function validMagic(path, bytes) {
  if (path.endsWith('.webp')) return bytes.toString('ascii', 8, 12) === 'WEBP';
  if (path.endsWith('.mp4')) return bytes.toString('ascii', 4, 8) === 'ftyp';
  if (path.endsWith('.webm')) return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  // MP3: an ID3v2 tag or a raw MPEG audio frame sync.
  if (path.endsWith('.mp3')) return bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
  return false;
}

const entries = [];
for (const f of manifest.files) {
  if (!/^portal\/v[1-9][0-9]*\/(backdrop\.webp|pull\.mp4|pull\.webm|reveal\.mp3)$/.test(f.path)) {
    throw Error('Invalid portal asset path: ' + f.path);
  }
  const ext = f.path.slice(f.path.lastIndexOf('.'));
  const contentType = f.contentType || CONTENT_TYPES[ext];
  if (!contentType || contentType !== CONTENT_TYPES[ext]) {
    throw Error('Invalid contentType for ' + f.path);
  }
  const bytes = readFileSync(resolve(root, f.path));
  if (bytes.length !== f.bytes || bytes.length > 4 * 1024 * 1024 || !validMagic(f.path, bytes)) {
    throw Error('Invalid portal asset ' + f.path);
  }
  const digest = hash(bytes);
  if (!f.sha256 || digest !== f.sha256) {
    throw Error('Digest mismatch ' + f.path);
  }
  entries.push({ ...f, contentType, bytes, digest });
}

if (new Set(entries.map(f => f.path)).size !== entries.length) {
  throw Error('Duplicate portal asset path');
}
for (const name of ['backdrop.webp', 'pull.mp4', 'pull.webm']) {
  const expected = 'portal/v' + manifest.version + '/' + name;
  if (!entries.some(e => e.path === expected)) {
    throw Error('Missing required portal asset: ' + expected);
  }
}

const totalBytes = entries.reduce((s, f) => s + f.bytes.length, 0);
console.log('Validated', entries.length, 'portal v' + manifest.version, 'assets;', totalBytes, 'bytes.');
if (!publish) {
  console.log('Dry run: no cloud changes.');
  process.exit(0);
}
if (!key) throw Error('Developer service role key is required in the environment');

const auth = { apikey: key, Authorization: 'Bearer ' + key };
async function checked(url, options) {
  const r = await fetch(URL + url, options);
  if (!r.ok) throw Error('Cloud request failed: ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r;
}

for (const e of entries) {
  const objectPath = '/storage/v1/object/rift-art/' + e.path;
  const existing = await fetch(URL + '/storage/v1/object/public/rift-art/' + e.path);
  if (existing.ok) {
    if (hash(Buffer.from(await existing.arrayBuffer())) !== e.digest) {
      throw Error('Existing portal asset differs: ' + e.path + '; publish a new asset version.');
    }
  } else {
    await checked(objectPath, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': e.contentType, 'Cache-Control': '31536000', 'x-upsert': 'false' },
      body: e.bytes,
    });
    const verified = await checked('/storage/v1/object/public/rift-art/' + e.path, {});
    if (hash(Buffer.from(await verified.arrayBuffer())) !== e.digest) {
      throw Error('Cloud verification failed: ' + e.path);
    }
  }
  console.log('Verified', e.path);
}
console.log('Rift Portal v' + manifest.version + ' assets published.');
