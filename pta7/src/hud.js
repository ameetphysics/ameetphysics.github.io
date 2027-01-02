// HUD: minimap with GPS, health/armor/stamina arcs, wanted stars + heat icons, money, prompts, toasts, big messages.
import { JOG, LOTS, X_LINES, Z_LINES, roadHalf, BOUNDS, SCHUYLKILL, DELAWARE, BRIDGES_Z, POI, ATMS, districtAt, colliders } from './map.js';
import { fmtMoney, clamp } from './util.js';
import { WEAPONS } from './player.js';

const els = {}, $ = (id) => els[id]?.isConnected ? els[id] : (els[id] = document.getElementById(id));
// Only touch the page when a value changed. Writing the same text again still makes the browser lay out and repaint it.
const last = {}, text = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } }, style = (id, k, v) => { const n = id + k; if (last[n] !== v) { last[n] = v; $(id).style[k] = v; } };
export const MAP_SCALE = 0.5; // pixels per meter on the base map

export class HUD {
  constructor(game) {
    this.g = game; this.el = $('hud');
    this.mm = $('minimap'); this.mctx = this.mm.getContext('2d');
    this.base = this.drawBase();
    this.toastsEl = $('toasts'); this.bigT = 0; this.subT = 0; this.lastStars = -1;
    const k = Math.min(2, devicePixelRatio); this.mm.width = 264 * k; this.mm.height = 172 * k;
  }
  // paper-map style base map, drawn once
  drawBase() {
    const W = Math.ceil((BOUNDS.x1 - BOUNDS.x0) * MAP_SCALE), H = Math.ceil((BOUNDS.z1 - BOUNDS.z0) * MAP_SCALE);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const X = (x) => (x - BOUNDS.x0) * MAP_SCALE, Z = (z) => (z - BOUNDS.z0) * MAP_SCALE;
    g.fillStyle = '#2a2e35'; g.fillRect(0, 0, W, H);
    // parks / plazas from the city's zone canvas
    const zc = this.g.city.zoneCanvas, zd = zc.getContext('2d').getImageData(0, 0, zc.width, zc.height).data;
    const img = g.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const zx = Math.floor(x / MAP_SCALE / 2), zy = Math.floor(y / MAP_SCALE / 2); const v = zd[(zy * zc.width + zx) * 4];
      const i = (y * W + x) * 4;
      if (v === 1 || v === 10) { img.data[i] = 52; img.data[i + 1] = 78; img.data[i + 2] = 56; }
      else if (v === 2 || v === 8) { img.data[i] = 78; img.data[i + 1] = 60; img.data[i + 2] = 54; }
      else if (v === 3 || v === 7) { img.data[i] = 70; img.data[i + 1] = 70; img.data[i + 2] = 72; }
    }
    g.putImageData(img, 0, 0);
    // buildings
    g.fillStyle = '#3c424c';
    for (const b of colliders.all) if (b.kind === 'bldg' && b.x1 - b.x0 < 200) g.fillRect(X(b.x0), Z(b.z0), (b.x1 - b.x0) * MAP_SCALE, (b.z1 - b.z0) * MAP_SCALE);
    // water
    g.fillStyle = '#1d3a52'; g.fillRect(X(SCHUYLKILL.x0), 0, (SCHUYLKILL.x1 - SCHUYLKILL.x0) * MAP_SCALE, H); g.fillRect(X(DELAWARE.x0), 0, W, H);
    // roads
    g.fillStyle = '#7d838d';
    for (const x of X_LINES) { if (x === -600) { g.fillRect(X(x - 7), Z(-807), 14 * MAP_SCALE, Z(-693) - Z(-807)); g.fillRect(X(x - 7), Z(-507), 14 * MAP_SCALE, Z(807) - Z(-507)); continue; } const h = roadHalf('x', x), bar = (q, a, b) => g.fillRect(X(q - h), Z(a), 2 * h * MAP_SCALE, Z(b) - Z(a)); if (x === JOG.from) { bar(x, -807, JOG.z0); bar(JOG.x, JOG.z0, JOG.z1); bar(x, JOG.z1, 807); } else bar(x, -807, 807); }
    for (const z of Z_LINES) { const h = roadHalf('z', z); const x0 = z === -600 ? -493 : -607; g.fillRect(X(x0), Z(z - h), X(707) - X(x0), 2 * h * MAP_SCALE); if (BRIDGES_Z.includes(z)) g.fillRect(X(-1000), Z(z - h), X(-600) - X(-1000), 2 * h * MAP_SCALE); }
    g.fillRect(X(-640), Z(-800), 14 * MAP_SCALE, Z(800) - Z(-800));
    g.strokeStyle = '#7d838d'; g.lineWidth = 14 * MAP_SCALE; g.beginPath(); g.moveTo(X(-200), Z(-200)); g.lineTo(X(-510), Z(-510)); g.stroke();
    g.fillStyle = '#4a4c50'; g.beginPath(); g.arc(X(-300), Z(-300), 17 * MAP_SCALE, 0, 7); g.fill();
    g.fillStyle = '#c9a55a'; for (const x of [0]) g.fillRect(X(x - 11), Z(-807), 22 * MAP_SCALE, Z(807) - Z(-807)); g.fillRect(X(-607), Z(-11), X(707) - X(-607), 22 * MAP_SCALE);
    // landmarks on lots of several blocks: the streets in between are not there
    for (const l of LOTS) { g.fillStyle = ['cityhall', 'reading', 'comcast'].includes(l.type) ? '#46474a' : '#344e38'; g.fillRect(X(l.ix0), Z(l.iz0), (l.ix1 - l.ix0) * MAP_SCALE, (l.iz1 - l.iz0) * MAP_SCALE); }
    for (const b of colliders.all) if (b.kind === 'bldg' && LOTS.some((l) => b.x0 > l.ix0 && b.x1 < l.ix1 && b.z0 > l.iz0 && b.z1 < l.iz1)) { g.fillStyle = Math.abs(b.x0) < 100 && Math.abs(b.z0) < 100 ? '#9a9488' : '#5c626d'; g.fillRect(X(b.x0), Z(b.z0), (b.x1 - b.x0) * MAP_SCALE, (b.z1 - b.z0) * MAP_SCALE); }
    // labels
    g.fillStyle = 'rgba(243,240,233,.55)'; g.font = `600 ${Math.round(15 * MAP_SCALE * 2)}px "Saira Condensed", sans-serif`; g.textAlign = 'center';
    const lbl = [['CENTER CITY', 0, -230], ['OLD CITY', 610, -150], ['SOCIETY HILL', 450, 330], ['SOUTH PHILLY', 300, 690], ['FAIRMOUNT', -420, -700], ['NORTH PHILLY', 200, -620], ['RITTENHOUSE', -300, 330], ['UNIVERSITY CITY', -900, 300], ['NORTHERN LIBERTIES', 520, -620]];
    for (const [t, x, z] of lbl) g.fillText(t, X(x), Z(z));
    g.font = `500 ${Math.round(14 * MAP_SCALE * 2)}px "Saira Condensed", sans-serif`; g.fillStyle = 'rgba(140,190,230,.7)';
    g.save(); g.translate(X(-740), Z(200)); g.rotate(-Math.PI / 2); g.fillText('SCHUYLKILL RIVER', 0, 0); g.restore();
    g.save(); g.translate(X(860), Z(200)); g.rotate(-Math.PI / 2); g.fillText('DELAWARE RIVER', 0, 0); g.restore();
    return c;
  }
  icons() { // map blips
    const g = this.g, s = g.state, out = [];
    out.push({ x: POI.safeDez.door.x, z: POI.safeDez.door.z, c: '#ffd25a', t: 'H', label: "Dez's rowhouse (save)" });
    if (g.player.ginaUnlocked) out.push({ x: POI.safeGina.door.x, z: POI.safeGina.door.z, c: '#ffd25a', t: 'H', label: "Gina's loft (save)" });
    for (const a of ATMS) out.push({ x: a.x, z: a.z, c: '#58a0db', t: '$', small: true, label: 'ATM' });
    out.push({ x: POI.paint.door.x, z: POI.paint.door.z, c: '#3dff7a', t: 'P', label: 'Body & Paint' });
    out.push({ x: POI.clothes.door.x, z: POI.clothes.door.z, c: '#ff4fa3', t: 'C', label: 'Clothes' });
    out.push({ x: POI.guns.door.x, z: POI.guns.door.z, c: '#ff8a1f', t: 'G', label: 'Liberty Arms' });
    for (const k of ['gas1', 'gas2', 'gas3']) out.push({ x: POI[k].pump.x, z: POI[k].pump.z, c: '#c8201e', t: 'F', small: true, label: 'Gas' });
    out.push({ x: POI.cheesesteak.x, z: POI.cheesesteak.z + 10, c: '#ff3b3b', t: 'S', label: "Pops' Steaks (food)" });
    for (const m of g.missions.available()) out.push({ x: m.x, z: m.z, c: m.color || '#ffe14d', t: m.letter, big: true, label: m.title });
    for (const a of g.missions.activities()) out.push({ x: a.x, z: a.z, c: '#9be37a', t: a.letter, label: a.title });
    if (g.features) out.push(...g.features.collect('icons'));
    if (g.missions.marker) out.push({ ...g.missions.marker, c: '#ffe14d', t: '▼', big: true, label: 'Objective' });
    if (s.waypoint) out.push({ x: s.waypoint.x, z: s.waypoint.z, c: '#ff4fa3', t: '◆', label: 'Waypoint' });
    return out;
  }
  // rotates with the camera
  drawMap(pp) {
    const g = this.g, P = g.player, s = g.state;
    // ---- minimap (rotates with camera)
    const ctx = this.mctx, W = this.mm.width, H = this.mm.height, k = W / 264; const gd = g.guide(), now = performance.now();
    const zoom = (P.vehicle ? 0.7 - clamp(P.vehicle.speed / 120, 0, 0.3) : 1.05) * k; // px per base-px
    ctx.save(); ctx.fillStyle = '#1d3a52'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2 + 26 * k); ctx.rotate(g.camRig.yaw); ctx.scale(zoom, zoom);
    const bx = (pp.x - BOUNDS.x0) * MAP_SCALE, bz = (pp.z - BOUNDS.z0) * MAP_SCALE;
    ctx.drawImage(this.base, -bx, -bz);
    g.features?.call('drawMap', ctx, (x) => (x - BOUNDS.x0) * MAP_SCALE - bx, (z) => (z - BOUNDS.z0) * MAP_SCALE - bz, MAP_SCALE, false);
    // search zone
    if (g.police.state === 'lost' && g.police.lastSeen) { ctx.fillStyle = 'rgba(46,139,255,.22)'; ctx.strokeStyle = 'rgba(200,32,30,.6)'; ctx.lineWidth = 2 / zoom; ctx.beginPath(); ctx.arc((g.police.lastSeen.x - BOUNDS.x0) * MAP_SCALE - bx, (g.police.lastSeen.z - BOUNDS.z0) * MAP_SCALE - bz, g.police.searchR * MAP_SCALE, 0, 7); ctx.fill(); ctx.stroke(); }
    // GPS route
    const rt = g.gps.path;
    if (rt && rt.length > 1) { ctx.strokeStyle = gd?.c || '#ffd23a'; ctx.lineWidth = 5 / zoom * k; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(0, 0); for (const n of rt) ctx.lineTo((n.x - BOUNDS.x0) * MAP_SCALE - bx, (n.z - BOUNDS.z0) * MAP_SCALE - bz); ctx.stroke(); }
    // police blips only while in pursuit
    if (g.police.state === 'pursuit') { ctx.fillStyle = (performance.now() / 250 | 0) % 2 ? '#2e8bff' : '#ff3b3b'; for (const u of g.police.units) { if (u.ambient) continue; ctx.beginPath(); ctx.arc((u.v.x - BOUNDS.x0) * MAP_SCALE - bx, (u.v.z - BOUNDS.z0) * MAP_SCALE - bz, 4 / zoom * k, 0, 7); ctx.fill(); } }
    ctx.restore();
    // icons drawn upright
    const rot = g.camRig.yaw, cs = Math.cos(rot), sn = Math.sin(rot);
    ctx.font = `700 ${11 * k}px "Saira Condensed", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const ic of this.icons()) {
      let dx = (ic.x - pp.x) * MAP_SCALE * zoom, dz = (ic.z - pp.z) * MAP_SCALE * zoom;
      let x = dx * cs - dz * sn, y = dx * sn + dz * cs; x += W / 2; y += H / 2 + 26 * k;
      const edge = ic.big || ic.t === '◆' || ic.t === '▼';
      const m = 12 * k; if (x < m || x > W - m || y < m || y > H - m) { if (!edge) continue; x = clamp(x, m, W - m); y = clamp(y, m, H - m); }
      const goal = gd && Math.hypot(ic.x - gd.x, ic.z - gd.z) < 3; // the place you're headed blinks and sends out a ring
      if (goal) { const ph = now / 900 % 1; ctx.strokeStyle = gd.c; ctx.globalAlpha = 1 - ph; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.arc(x, y, (10 + ph * 20) * k, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      const r = (ic.small ? 6 : goal ? 10 + 2 * Math.sin(now / 150) : 9) * k;
      ctx.fillStyle = 'rgba(10,10,12,.9)'; ctx.beginPath(); ctx.arc(x, y, r + 1.5 * k, 0, 7); ctx.fill();
      ctx.fillStyle = goal && (now / 450 | 0) % 2 ? '#fff' : ic.c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#1a120c'; ctx.fillText(ic.t, x, y + 0.5 * k);
    }
    // player arrow
    const ph = P.vehicle ? P.vehicle.h : P.ped.h;
    ctx.save(); ctx.translate(W / 2, H / 2 + 26 * k); ctx.rotate(Math.PI - ph + g.camRig.yaw);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1a120c'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(0, -11 * k); ctx.lineTo(7 * k, 8 * k); ctx.lineTo(0, 4 * k); ctx.lineTo(-7 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  update(dt) {
    const g = this.g, P = g.player, s = g.state;
    this.mapT = (this.mapT || 0) - dt; const pp = g.wpos(); if (this.mapT <= 0) { this.mapT = 1 / 31; this.drawMap(pp); if (P.vehicle && g.audio) this.carKeys(P.vehicle), P.vehicle.T.pedal && !g.audio.headphones ? this.radio('') : this.radio(g.audio.stationName(), g.audio.songName()); } // 30 times a second is smooth for a map
    // ---- vitals
    const bar = (id, f) => { style(id, 'transform', `scaleX(${clamp(f / 100, 0, 1).toFixed(3)})`); }; bar('bar-hp', P.health); bar('bar-armor', P.armor); bar('bar-stam', P.stamina); $('bar-hp').classList.toggle('low', P.health < 30);
    text('mm-district', g.inside ? g.inside.name : districtAt(pp.x, pp.z));
    // ---- top right
    text('clock', g.env.timeString + (g.env.rain > 0.5 ? ', rain' : ''));
    const st = g.police.stars, starEl = $('stars');
    if (st !== this.lastStars || this._ps !== g.police.state) { this.lastStars = st; this._ps = g.police.state; let h = ''; for (let i = 0; i < 6; i++) h += `<span class="s ${i < st ? 'on' : ''}">★</span>`; starEl.innerHTML = st ? h : ''; starEl.className = { responding: 'respond', lost: 'flash', pursuit: '', heat: '' }[g.police.state] || ''; if (g.police.state === 'responding') starEl.classList.add('hollow'); }
    const heat = g.police.state === 'heat' || st ? Object.keys(g.police.heat).filter(k => g.police.heat[k]) : [];
    const hk = heat.join(','); if (hk !== this._heat) { this._heat = hk; $('heat').innerHTML = heat.map(h => `<span>${h[0].toUpperCase() + h.slice(1)}</span>`).join(''); }
    text('cash', fmtMoney(s.cash)); text('bank', 'Bank ' + fmtMoney(s.bank) + (s.dirty ? `, dirty ${fmtMoney(s.dirty)}` : ''));
    const D = WEAPONS[P.weapon], W2 = D.clip ? `${D.name} ${P.rounds()} / ${Math.max(0, (P.ammo[P.weapon] || 0) - P.rounds())}` : D.name; text('weapon', P.reT > 0 && D.clip ? 'Reloading' : D.thrown ? `${D.name} ${P.ammo[P.weapon] || 0}` : W2);
    text('char-tag', P.lead.name + (P.ginaUnlocked ? '' : ''));
    // speedo
    const sp = $('speedo');
    if (P.vehicle) { sp.classList.add('on'); text('speed-num', Math.round(Math.abs(P.vehicle.forwardSpeed) * 2.237)); style('fuel-fill', 'width', (P.vehicle.T.pedal ? P.stamina : P.vehicle.fuel / P.vehicle.fuelMax * 100).toFixed(0) + '%'); style('car-hp', 'display', P.vehicle.T.pedal ? 'none' : ''); style('car-hp-fill', 'width', clamp(P.vehicle.health / P.vehicle.maxHealth * 100, 0, 100).toFixed(0) + '%'); }
    else sp.classList.remove('on');
    $('crosshair').classList.toggle('on', P.aiming && !!D.clip && !D.scope && !(P.reT > 0)); if (P.aiming) $('crosshair').style.setProperty('--s', (18 + (P.bloom + Math.min(0.02, (P.ped.speed || 0) * 0.004)) * 900).toFixed(0) + 'px');
    // timers
    const bm = $('big-msg'); this.bigT -= dt; if (this.bigT <= 0 && bm.classList.contains('on')) { bm.classList.remove('on'); bm.classList.add('off'); }
    this.subT -= dt; if (this.subT <= 0 && $('subtitle').firstChild) $('subtitle').innerHTML = '';
    this.promptT = (this.promptT || 0) - dt; if (this.promptT <= 0) $('prompt').classList.remove('on');
  }
  prompt(html) { const p = $('prompt'); if (last.prompt !== html) { last.prompt = html; p.innerHTML = html; } if (!p.classList.contains('on')) p.classList.add('on'); this.promptT = 0.1; }
  toast(html, t = 5) { const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = html; this.toastsEl.prepend(d); while (this.toastsEl.children.length > 4) this.toastsEl.lastChild.remove(); setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 460); }, t * 1000); }
  big(title, sub = '', t = 3) { const el = $('big-msg'); el.innerHTML = title + (sub ? `<small>${sub}</small>` : ''); el.classList.remove('on', 'off'); void el.offsetWidth; el.classList.add('on'); this.bigT = t; }
  subtitle(html, t = 3.5) { $('subtitle').innerHTML = html; this.subT = t; }
  objective(html) { const o = $('objective'); if (last.objective === (html || '')) return; last.objective = html || ''; o.innerHTML = html || ''; o.classList.remove('new'); void o.offsetWidth; if (html) o.classList.add('new'); }
  timer(sec) { text('mission-timer', sec == null ? '' : `${Math.floor(sec / 60)}:${String(Math.max(0, Math.floor(sec % 60))).padStart(2, '0')}`); }
  radio(name, song = '') { text('radio-name', name); text('radio-song', song); }
  // small reminder of the car keys above the speedometer; shows controller buttons while one is in use
  carKeys(v) {
    const g = this.g, pad = g.input.pad != null, job = v.T.taxi ? 'Taxi fares' : v.T.job || (v.police ? 'Vigilante' : ''); const id = g.settings.hints === false ? '' : `${pad}${job}${g.audio.station > 0}${v.T.cls === 'Bicycle' ? 2 : v.T.bike ? 1 : 0}`; if (last.carKeys === id) return; last.carKeys = id;
    const rows = !id ? [] : pad ? [['Gas, brake', 'RT LT'], ['Steer', 'L stick'], ['Hard brake', 'A'], ['Horn', 'RB'], ['Radio', 'D-pad right'], ['Get out', 'Y']] : [['Gas, brake', 'W S'], ['Steer', 'A D'], ['Hard brake', 'Space'], ['Horn', 'H'], ['Next station', 'R'], [g.audio.station > 0 ? 'Radio off' : 'Radio on', 'X'], ...(job ? [[job, 'J']] : []), ['Get out', 'F']];
    if (v.T.bike && rows.length) { rows[rows.length - 1][0] = 'Get off'; if (v.T.pedal) { const d = rows.length - 1; rows.splice(0, d, ...(pad ? [['Pedal, brake', 'RT LT'], ['Steer', 'L stick']] : [['Pedal, brake', 'W S'], ['Sprint', 'Shift'], ['Steer', 'A D'], ['Bell', 'H']])); } }
    $('car-keys').innerHTML = rows.map(([a, k]) => `<span>${a}</span><kbd>${k}</kbd>`).join('');
  }
  carName(v) { this.toast(`<b>${v.T.name}</b>`, 3); }
  flashSwitch(name) { this.big(name, '', 1.4); }
  starsBump() { const s = $('stars'); s.style.transform = 'scale(1.25)'; setTimeout(() => s.style.transform = '', 200); }
  dialog(options) { this.choosing = !!options; $('dialog').innerHTML = options ? options.map((o, i) => `<div><kbd>${i + 1}</kbd>${o}</div>`).join('') : ''; }
  meter(on, pos = 0, zone = [0.4, 0.6]) { const m = $('meter'); m.classList.toggle('on', on); if (on) { $('meter-fill').style.left = (pos * 100) + '%'; const z = $('meter-zone'); z.style.left = zone[0] * 100 + '%'; z.style.width = (zone[1] - zone[0]) * 100 + '%'; } }
}
