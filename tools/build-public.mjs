#!/usr/bin/env node
/*
  Builds the open (no password) ameetphysics.org site, with ad spaces, from the plain site files.

  The plain files come from the locked site's vault (main branch):
    LOCK_PASSWORD=... node tools/lock.mjs decrypt <plain-folder>        (run on the main branch)
  Then, on this public branch:
    node tools/build-public.mjs <plain-folder>

  Ads are configured in tools/ads.json:
    client  - your AdSense publisher ID, like "ca-pub-1234567890123456". Empty = no ads anywhere.
    slots   - ad unit IDs from AdSense (Ads > By ad unit > Display ads). Empty = that space stays hidden.
              side  : the tall ads beside the game (wide screens only)
              below : the ad under the game
              home  : the ad on the homepage
    standalone - folders that open as their own page (no game frame, no ads), e.g. ["webatent"]
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] && path.resolve(process.argv[2]);
if (!SRC || !fs.existsSync(path.join(SRC, 'index.html'))) { console.error('Usage: node tools/build-public.mjs <plain-site-folder>'); process.exit(1); }
const ADS = JSON.parse(fs.readFileSync(path.join(OUT, 'tools', 'ads.json'), 'utf8'));
const client = (ADS.client || '').trim();
const slot = k => (client && ADS.slots && (ADS.slots[k] || '').trim()) || '';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- start clean: keep only git data and tools ---------- */
for (const e of fs.readdirSync(OUT)) if (!['.git', 'tools'].includes(e)) fs.rmSync(path.join(OUT, e), { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true, filter: f => !/firestore\.rules$/.test(f) });

/* ---------- shared head snippet ---------- */
const adHead = client
  ? `<meta name="google-adsense-account" content="${esc(client)}">\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(client)}" crossorigin="anonymous"></script>\n`
  : '';
const unit = (k, extra = '') => {
  const s = slot(k);
  if (!s) return '';
  return `<ins class="adsbygoogle" style="display:block${extra}" data-ad-client="${esc(client)}" data-ad-slot="${esc(s)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
<script>(adsbygoogle = window.adsbygoogle || []).push({});</script>`;
};

/* ---------- game names from the homepage cards ---------- */
const home = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
const names = {};
for (const m of home.matchAll(/<a class="game" href="([^"]+)\/"[^>]*>[\s\S]*?<span>([^<]+)/g)) names[m[1]] = m[2].trim();

/* ---------- a page around every game ---------- */
// Folders listed in ads.json "standalone" (apps like Webatent that need the whole page, camera and downloads)
// keep their own page: no game frame and no ads around them.
const STANDALONE = new Set(ADS.standalone || []);
const games = fs.readdirSync(OUT).filter(d => !STANDALONE.has(d) && fs.existsSync(path.join(OUT, d, 'index.html')) && fs.statSync(path.join(OUT, d)).isDirectory());
for (const d of games) {
  fs.renameSync(path.join(OUT, d, 'index.html'), path.join(OUT, d, 'game.html'));
  const name = names[d] || d;
  const side = unit('side', ';width:300px;min-height:600px');
  const below = unit('below');
  fs.writeFileSync(path.join(OUT, d, 'index.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} - Ameet Games</title>
<meta name="description" content="Play ${esc(name)} free in your browser on Ameet Games.">
${adHead}<style>
  @font-face { font-family: "Retro Gaming"; src: url("/fonts/retro-gaming.ttf") format("truetype"); font-display: swap; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #14161c; color: #fff; font-family: "Retro Gaming", Arial, sans-serif; }
  .bar { height: 48px; display: flex; align-items: center; gap: 16px; padding: 0 16px; background: #333; }
  .bar a { color: #fff; text-decoration: none; font-size: 15px; }
  .bar a:hover { text-decoration: underline; }
  .bar h1 { font-size: 17px; margin: 0; font-weight: normal; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar button { font: inherit; font-size: 13px; color: #2a1a00; background: #ffd84a; border: 0; padding: 6px 12px; cursor: pointer;
    box-shadow: 0 -2px 0 0 #000, 0 2px 0 0 #000, -2px 0 0 0 #000, 2px 0 0 0 #000; }
  /* Google requires ads to sit at least 150px from a game, so ad columns keep that gap. */
  .stage { display: flex; justify-content: center; gap: 150px; padding: 0 16px; }
  .game { flex: 1; min-width: 0; max-width: 1400px; height: calc(100vh - 48px); }
  .game iframe { display: block; width: 100%; height: 100%; border: 0; background: #000; }
  .side { width: 300px; flex: none; padding-top: 24px; display: none; }
  .below { max-width: 970px; margin: 150px auto 40px; padding: 0 16px; }
  .below:empty, .side:empty { display: none !important; }
  @media (min-width: 1500px) { .side { display: block; } .stage.has-side .game { max-width: none; } }
  @media (max-width: 700px) { .bar h1 { font-size: 14px; } .bar a { font-size: 13px; } .stage { padding: 0; } }
</style>
</head>
<body>
<div class="bar">
  <a href="/">&larr; Ameet Games</a>
  <h1>${esc(name)}</h1>
  <button type="button" id="fs">Full screen</button>
</div>
<div class="stage${side ? ' has-side' : ''}">
  ${side ? `<aside class="side">${side}</aside>` : ''}
  <div class="game"><iframe id="game" src="game.html" title="${esc(name)}" allow="fullscreen; autoplay; gamepad; clipboard-write" allowfullscreen></iframe></div>
  ${side ? `<aside class="side">${unit('side', ';width:300px;min-height:600px')}</aside>` : ''}
</div>
${below ? `<div class="below">${below}</div>` : ''}
<script>
  document.getElementById('fs').addEventListener('click', () => {
    const f = document.getElementById('game');
    (f.requestFullscreen || f.webkitRequestFullscreen || (() => {})).call(f);
  });
  document.getElementById('game').addEventListener('load', e => { try { e.target.contentWindow.focus(); } catch (err) {} });
</script>
</body>
</html>
`);
}

/* ---------- ads + description on the site's own pages ---------- */
const sitePages = ['index.html', 'how-it-works.html', 'leaderboard.html', 'privacy.html', 'terms.html'].filter(p => fs.existsSync(path.join(OUT, p)));
for (const p of sitePages) {
  let s = fs.readFileSync(path.join(OUT, p), 'utf8');
  if (adHead) s = s.replace('</title>\n', '</title>\n' + adHead);
  if (p === 'index.html') {
    s = s.replace('<title>Ameet Games</title>\n', '<title>Ameet Games</title>\n<meta name="description" content="Free browser games by Ameet: Krillion, Mapetite, Meetle, Outlier, Whereword, ChopKnife, Mini2K, MiniSlam and more. Daily puzzles, sports games and an XP leaderboard.">\n');
    const h = unit('home');
    if (h) s = s.replace('</main>', `  <div class="home-ad" style="max-width:970px;margin:60px auto 0">${h}</div>\n</main>`);
  }
  if (p === 'privacy.html' && client) {
    s = s.replace('  <h2>What the site does not do</h2>', `  <h2>Advertising</h2>
  <p>This version of the site (ameetphysics.org) shows ads from Google AdSense. Google and its partners use cookies and similar technology to show ads and to measure them, and may show ads based on your visits to this and other websites. You can turn off personalized ads at <a href="https://adssettings.google.com" target="_blank" rel="noopener">adssettings.google.com</a> and learn more at <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener">How Google uses information from sites that use its services</a>. Visitors in the EEA, UK and Switzerland are asked for consent first.</p>

  <h2>What the site does not do</h2>`)
      .replace('<li>No ads and no ad tracking.</li>', '<li>No ads on the password-protected version of the site.</li>');
  }
  fs.writeFileSync(path.join(OUT, p), s);
}

/* ---------- site name: the open site is called ameetphysics ---------- */
// Site pages and game wrappers only; the games themselves (game.html) and standalone apps are left alone.
const SITE_NAME = 'ameetphysics';
(function rename(dir, top) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f);
    if (fs.statSync(full).isDirectory()) { if (top && !STANDALONE.has(f) && f !== 'tools' && f !== 'images') rename(full, false); continue; }
    if (!f.endsWith('.html') || f === 'game.html') continue;
    const t = fs.readFileSync(full, 'utf8');
    if (t.includes('Ameet Games')) fs.writeFileSync(full, t.split('Ameet Games').join(SITE_NAME));
  }
})(OUT, true);

/* ---------- site-wide files ---------- */
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\n');
if (client) fs.writeFileSync(path.join(OUT, 'ads.txt'), `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
fs.writeFileSync(path.join(OUT, 'sw.js'), `/* This site no longer uses a background worker. Older visits installed one for the password lock;
   this replacement removes it so pages load straight from the server. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));
`);
console.log(`Built ${games.length} game pages. Ads: ${client ? 'on (' + client + ')' : 'off (no publisher ID yet)'}; slots: ${['side', 'below', 'home'].map(k => k + '=' + (slot(k) ? 'set' : '-')).join(', ')}`);
