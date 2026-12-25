#!/usr/bin/env node
/*
  Password lock for this site.

  The published site holds only:
    index.html / 404.html   the password page (the only HTML a visitor or crawler can get)
    sw.js                    service worker that decrypts pages in the browser after unlocking
    vault/                   every real file, AES-256-GCM encrypted (names hidden too)
    privacy.html, terms.html public policy pages (Google sign-in requires them to be public)
    robots.txt               turns away crawlers

  The password is never stored anywhere. Pass it in the LOCK_PASSWORD environment variable.

  Encrypt a plain source folder into this repo:
    LOCK_PASSWORD=... node tools/lock.mjs encrypt <source-folder>
  Decrypt this repo's vault back to a plain folder (to edit it):
    LOCK_PASSWORD=... node tools/lock.mjs decrypt <output-folder>
*/
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VAULT = path.join(REPO, 'vault');
const META = path.join(VAULT, 'meta.json');
const ITER = 600000;

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.rules': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
};

function keys(password, salt) {
  const bits = crypto.pbkdf2Sync(Buffer.from(password, 'utf8'), salt, ITER, 64, 'sha256');
  return { aes: bits.subarray(0, 32), mac: bits.subarray(32) };
}
const hmac = (k, ...parts) => { const h = crypto.createHmac('sha256', k); parts.forEach(p => h.update(p)); return h.digest(); };
function seal(k, label, data) {
  // deterministic IV: unchanged files encrypt to identical bytes, so git only sees real changes
  const iv = hmac(k.mac, 'iv\0', label, '\0', crypto.createHash('sha256').update(data).digest()).subarray(0, 12);
  const c = crypto.createCipheriv('aes-256-gcm', k.aes, iv);
  return Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]);
}
function open(k, buf) {
  const iv = buf.subarray(0, 12), tag = buf.subarray(buf.length - 16), ct = buf.subarray(12, buf.length - 16);
  const d = crypto.createDecipheriv('aes-256-gcm', k.aes, iv); d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}
function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}
function password() {
  const pw = process.env.LOCK_PASSWORD;
  if (!pw) { console.error('Set LOCK_PASSWORD.'); process.exit(1); }
  return pw;
}

/* ---------------- public files ---------------- */
function gateHtml(saltB64) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex, noai, noimageai">
<meta name="googlebot" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>Password required</title>
<style>
  :root { color-scheme: light dark; --bg: #f4f1ea; --ink: #222; --panel: #fffdf8; --line: #222; --dim: #6b6559; --accent: #b23a2b; }
  @media (prefers-color-scheme: dark) { :root { --bg: #15140f; --ink: #ece7dc; --panel: #1f1d17; --line: #ece7dc; --dim: #a39b8c; --accent: #e0775f; } }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { background: var(--bg); color: var(--ink); font: 16px/1.5 ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace;
    display: grid; place-items: center; padding: 16px; }
  form { width: min(340px, 100%); background: var(--panel); padding: 26px 24px 24px;
    box-shadow: 0 -3px 0 0 var(--line), 0 3px 0 0 var(--line), -3px 0 0 0 var(--line), 3px 0 0 0 var(--line), 6px 6px 0 3px rgba(0,0,0,.12); }
  h1 { font-size: 17px; margin: 0 0 16px; letter-spacing: .5px; }
  label { display: block; font-size: 13px; color: var(--dim); margin-bottom: 6px; }
  input { width: 100%; font: inherit; padding: 10px 12px; border: 2px solid var(--line); background: var(--bg); color: var(--ink); border-radius: 0; }
  input:focus { outline: 3px dashed var(--accent); outline-offset: 3px; }
  button { margin-top: 16px; width: 100%; font: inherit; padding: 10px; border: 2px solid var(--line); background: var(--ink); color: var(--bg); cursor: pointer; }
  button:disabled { opacity: .6; cursor: wait; }
  .msg { min-height: 1.5em; margin: 12px 0 0; font-size: 13px; color: var(--accent); }
  .foot { margin-top: 14px; font-size: 12px; color: var(--dim); text-align: center; }
  .foot a { color: inherit; }
</style>
</head>
<body>
<form id="f" autocomplete="on">
  <h1>Password required; &quot;gamesbymeat&quot; &lt;-- this is pw</h1>
  <label for="pw">Password</label>
  <input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
  <button id="go" type="submit">Enter</button>
  <p class="msg" id="msg" role="status" aria-live="polite"></p>
  <p class="foot"><a href="/privacy.html">Privacy</a> &middot; <a href="/terms.html">Terms</a></p>
</form>
<script>
(() => {
  const SALT = '${saltB64}', ITER = ${ITER};
  const $ = id => document.getElementById(id);
  const msg = t => { $('msg').textContent = t; };
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  // Clear any unlock saved by an older version of this page.
  try { indexedDB.deleteDatabase('vault-key'); } catch (e) {}
  async function derive(pw) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64(SALT), iterations: ITER, hash: 'SHA-256' }, base, 256);
    return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['decrypt']);
  }
  async function check(key) {
    const r = await fetch('/vault/0.bin', { cache: 'no-cache' });
    const buf = new Uint8Array(await r.arrayBuffer());
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
  }
  async function handOver(key) {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    const reg = await navigator.serviceWorker.ready;
    await new Promise((res, rej) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => res();
      reg.active.postMessage({ unlock: key }, [ch.port2]);
      setTimeout(() => rej(new Error('worker')), 5000);
    });
  }
  if (!('serviceWorker' in navigator) || !window.crypto || !crypto.subtle) {
    msg('This browser can\\'t open this site. Try a recent Chrome, Edge, Firefox or Safari (not a private window).');
    $('go').disabled = true;
    return;
  }
  if (sessionStorage.getItem('vault-opened') === location.pathname) { msg('Page not found.'); }
  sessionStorage.removeItem('vault-opened');
  $('f').addEventListener('submit', async e => {
    e.preventDefault();
    const pw = $('pw').value;
    $('go').disabled = true; msg('Checking...');
    let key;
    try { key = await derive(pw); await check(key); }
    catch (err) { msg('Wrong password.'); $('go').disabled = false; $('pw').select(); return; }
    try {
      msg('Opening...');
      await handOver(key);
      sessionStorage.setItem('vault-opened', location.pathname);
      location.reload();
    } catch (err) { msg('This browser blocked the site from opening (private window?). Try a normal window.'); $('go').disabled = false; }
  });
})();
</script>
</body>
</html>
`;
}

const SW = `/* Decrypts this site's files in the browser after the password has been entered.
   The key is kept only in this worker's memory and is never saved. A fresh visit to the site
   (address bar, bookmark, new session) always asks for the password again. */
const STATIC = new Set(['/sw.js', '/robots.txt']);
let key = null, manP = null, ticket = 0;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  try { indexedDB.deleteDatabase('vault-key'); } catch (err) {}   // remove unlocks saved by older versions
  await self.clients.claim();
})()));
self.addEventListener('message', e => {
  if (e.data && e.data.unlock) {
    key = e.data.unlock; manP = null;
    ticket = Date.now() + 15000;            // lets the page reload once into the site
    if (e.ports[0]) e.ports[0].postMessage('ok');
  }
});

async function openBlob(k, buf) {
  const b = new Uint8Array(buf);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12));
}
function getManifest(k) {
  if (!manP) {
    manP = (async () => {
      const r = await fetch('/vault/0.bin', { cache: 'no-cache' });
      if (!r.ok) throw new Error('manifest');
      return JSON.parse(new TextDecoder().decode(await openBlob(k, await r.arrayBuffer())));
    })().catch(err => { manP = null; throw err; });
  }
  return manP;
}
function sameSiteReferrer(req) {
  try { return !!req.referrer && new URL(req.referrer).origin === location.origin; } catch (err) { return false; }
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  if (u.pathname.startsWith('/vault/') || STATIC.has(u.pathname)) return;
  e.respondWith(serve(e.request, u));
});

async function serve(req, u) {
  if (!key) return fetch(req);
  if (req.mode === 'navigate') {
    // A page load is allowed only right after unlocking, or from a link inside the unlocked site.
    const fresh = Date.now() < ticket;
    if (fresh) ticket = 0;
    else if (!sameSiteReferrer(req) || req.referrer.endsWith('/sw.js')) { key = null; manP = null; return fetch(req); }
  }
  let man;
  try { man = await getManifest(key); } catch (err) { return fetch(req); }
  let p = decodeURIComponent(u.pathname).replace(/^\\/+/, '');
  if (p === '' || p.endsWith('/')) p += 'index.html';
  const f = man.files[p] || man.files[p + '.html'];
  if (!f && man.files[p + '/index.html']) return Response.redirect(u.origin + u.pathname + '/' + u.search, 301);
  if (!f) return fetch(req);
  const r = await fetch('/vault/' + f.id + '.bin');
  if (!r.ok) return fetch(req);
  let body;
  try { body = await openBlob(key, await r.arrayBuffer()); } catch (err) { manP = null; return fetch(req); }
  return new Response(body, { headers: { 'Content-Type': f.type, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}
`;

const ROBOTS = `# This site is private. No crawling, indexing, archiving or AI training.
User-agent: *
Disallow: /
`;

/* Public copy of a policy page: same text, no site navigation, no site assets. */
function publicPolicy(html) {
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>') + 7)
    .replace(/<a href="leaderboard\.html">([^<]*)<\/a>/g, '$1');
  const title = (html.match(/<title>([^<]*)<\/title>/) || [, 'Policy'])[1];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<title>${title}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; background: #fff; color: #222; font: 15px/1.6 ui-monospace, Menlo, Consolas, monospace; }
  main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
  h1 { text-align: center; } h2 { font-size: 18px; margin-top: 28px; }
  .updated { text-align: center; color: #777; font-size: 13px; }
  a { color: #1d4ed8; }
  footer { text-align: center; font-size: 13px; padding: 16px; border-top: 1px solid #ddd; }
</style>
</head>
<body>
${main}
<footer><a href="/">Home</a> &middot; <a href="/privacy.html">Privacy Policy</a> &middot; <a href="/terms.html">Terms of Service</a></footer>
</body>
</html>
`;
}

/* ---------------- commands ---------------- */
function encrypt(src) {
  const pw = password();
  let salt;
  if (fs.existsSync(META)) salt = Buffer.from(JSON.parse(fs.readFileSync(META, 'utf8')).salt, 'base64');
  else salt = crypto.randomBytes(16);
  const k = keys(pw, salt);
  // If a vault already exists, refuse a different password (it would make old unlocks fail silently).
  if (fs.existsSync(path.join(VAULT, '0.bin'))) {
    try { open(k, fs.readFileSync(path.join(VAULT, '0.bin'))); }
    catch (e) { console.error('LOCK_PASSWORD does not match the existing vault. Delete vault/ to change the password.'); process.exit(1); }
  }
  let oldStubs = [];
  try { oldStubs = JSON.parse(fs.readFileSync(META, 'utf8')).stubs || []; } catch (e) {}
  fs.rmSync(VAULT, { recursive: true, force: true });
  fs.mkdirSync(VAULT, { recursive: true });
  const files = {};
  for (const rel of walk(src)) {
    const data = fs.readFileSync(path.join(src, rel));
    const id = hmac(k.mac, 'name\0', rel).toString('hex').slice(0, 24);
    files[rel] = { id, type: TYPES[path.extname(rel).toLowerCase()] || 'application/octet-stream' };
    fs.writeFileSync(path.join(VAULT, id + '.bin'), seal(k, rel, data));
  }
  fs.writeFileSync(path.join(VAULT, '0.bin'), seal(k, '\0manifest', Buffer.from(JSON.stringify({ v: 1, files }))));
  const gate = gateHtml(salt.toString('base64'));
  fs.writeFileSync(path.join(REPO, 'index.html'), gate);
  fs.writeFileSync(path.join(REPO, '404.html'), gate);
  // A copy of the password page at every page address, so links like /outlier/ work on hosts
  // that don't fall back to 404.html (Cloudflare) as well as on GitHub Pages.
  const PUBLIC = new Set(['index.html', 'privacy.html', 'terms.html']);
  const stubs = Object.keys(files).filter(rel => rel.endsWith('.html') && !PUBLIC.has(rel));
  for (const rel of oldStubs) {
    if (stubs.includes(rel)) continue;
    const f = path.join(REPO, rel);
    fs.rmSync(f, { force: true });
    try { fs.rmdirSync(path.dirname(f)); } catch (e) {}   // removes the folder only if now empty
  }
  for (const rel of stubs) {
    fs.mkdirSync(path.dirname(path.join(REPO, rel)), { recursive: true });
    fs.writeFileSync(path.join(REPO, rel), gate);
  }
  fs.writeFileSync(META, JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iterations: ITER, salt: salt.toString('base64'), cipher: 'AES-256-GCM', stubs }, null, 2) + '\n');
  fs.writeFileSync(path.join(REPO, 'sw.js'), SW);
  fs.writeFileSync(path.join(REPO, 'robots.txt'), ROBOTS);
  for (const p of ['privacy.html', 'terms.html']) {
    if (files[p]) fs.writeFileSync(path.join(REPO, p), publicPolicy(fs.readFileSync(path.join(src, p), 'utf8')));
  }
  console.log(`Encrypted ${Object.keys(files).length} files into vault/.`);
}

function decrypt(out) {
  const pw = password();
  const salt = Buffer.from(JSON.parse(fs.readFileSync(META, 'utf8')).salt, 'base64');
  const k = keys(pw, salt);
  let man;
  try { man = JSON.parse(open(k, fs.readFileSync(path.join(VAULT, '0.bin'))).toString('utf8')); }
  catch (e) { console.error('Wrong password.'); process.exit(1); }
  for (const [rel, f] of Object.entries(man.files)) {
    const dest = path.join(out, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, open(k, fs.readFileSync(path.join(VAULT, f.id + '.bin'))));
  }
  console.log(`Decrypted ${Object.keys(man.files).length} files into ${out}.`);
}

const [cmd, dir] = process.argv.slice(2);
if (cmd === 'encrypt' && dir) encrypt(path.resolve(dir));
else if (cmd === 'decrypt' && dir) decrypt(path.resolve(dir));
else { console.error('Usage: LOCK_PASSWORD=... node tools/lock.mjs encrypt|decrypt <folder>'); process.exit(1); }
