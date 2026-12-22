/* Decrypts this site's files in the browser after the password has been entered.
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
  let p = decodeURIComponent(u.pathname).replace(/^\/+/, '');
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
