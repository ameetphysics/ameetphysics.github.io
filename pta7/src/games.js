// Mulvaney's, a corner bar at 6th and Christian: darts, eight-ball and drinks out front, a blackjack table in the back room,
// and at night a dice game against the wall outside. Money that is on the table lives in G.state.games.stake: it leaves your
// pocket when you bet and comes back exactly once (won, returned or lost), and a save made in the middle gives it back on loading.
import * as THREE from 'three';
import { Game, BETS, DIE, NORMAL, reach, turn, palm, handAt, makeCard, makeDie, makeDart, cardName, part } from './gameskit.js';
import { PoolTable, PoolGame } from './pool.js';
import { hasBody } from './character.js';
import { heightAt } from './city.js';
import { clamp, hyp, fmtMoney, damp, smooth, R } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), OZ = 3000, t1 = V(), t2 = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), E0 = new THREE.Euler();
const gauss = () => (R() + R() + R() + R() - 2) * 1.73;
const WALL = -2.6, BOARD = { x: -1, y: 1.73, z: WALL + 0.12 }, LINE = BOARD.z + 2.45, CARD = { x: -0.6, z: -5.35 }, BARX = -4.7;

export class Games {
  constructor(G) {
    this.g = G; this.cur = null; this.wob = 0; this.k = 0; this.crew = []; this.camP = V(); this.camQ = new THREE.Quaternion();
    this.door = G.interiors.claim('mulvaneys', "Mulvaney's", 390, 611, (r) => this.bar(r), { sign: { bg: '#16301f', fg: '#e9dcb8' } });
    // the games borrow the camera after it has settled, so everything the normal camera does still works underneath
    const rig = G.camRig, was = rig.update.bind(rig); rig.update = (dt, ...a) => { was(dt, ...a); this.view(dt); };
  }
  get st() { const s = (this.g.state.games ??= {}); s.stake ??= 0; s.drunk ??= 0; s.won ??= 0; s.lost ??= 0; s.rec ??= {}; return s; }
  // ---- money: always moved between pocket and table in one go
  bet(n) { const s = this.g.state; if (!(s.cash >= n)) { this.g.toast(`You need <b>${fmtMoney(n)}</b> in cash.`); return false; } s.cash -= n; this.st.stake += n; return true; }
  win(times) { const s = this.st, n = s.stake, pay = Math.round(n * times); s.stake = 0; this.g.state.cash += pay; s.won += Math.max(0, pay - n); if (pay) this.g.audio.cash(); return pay; }
  refund() { return this.win(1); }
  lose() { const s = this.st, n = s.stake; s.stake = 0; s.lost += n; return n; }
  tally(k, won) { const r = (this.st.rec[k] ??= [0, 0]); r[won ? 0 : 1]++; }
  update(dt) {
    const g = this.g, s = this.st; if (s.stake && !this.cur) { const n = this.refund(); g.toast(`Your <b>${fmtMoney(n)}</b> from the unfinished game is back in your pocket.`); }
    if (this.cur && g.interact.act !== this.cur) { const c = this.cur; this.cur = null; c.end(); }
    if (s.drunk > 0) s.drunk = Math.max(0, s.drunk - dt / 55); // about a minute to walk off each drink
    this.wob += dt; this.street(dt);
  }
  view(dt) {
    const g = this.g, c = g.camera, act = this.cur, on = act?.cam.on && !g.photo; if (g.photo) return;
    this.k = clamp(this.k + (on ? dt : -dt) * 2.2, 0, 1); if (on) { this.camP.copy(act.cam.p); m4.lookAt(act.cam.p, act.cam.l, t1.set(0, 1, 0)); this.camQ.setFromRotationMatrix(m4); this.fov = act.cam.fov; }
    if (this.k > 0) { const k = smooth(this.k); c.position.lerp(this.camP, k); c.quaternion.slerp(this.camQ, k); c.fov += (this.fov - c.fov) * k; if (on) { c.near = 0.05; g.player.ped.char.root.visible = true; } c.updateProjectionMatrix(); }
    const d = this.st.drunk, w = clamp((d - 1.3) / 5, 0, 1); if (w > 0 && !g.player.dead) { const t = this.wob; c.rotateZ(Math.sin(t * 0.83) * 0.05 * w); c.rotateY(Math.sin(t * 0.61 + 1) * 0.035 * w); c.rotateX(Math.sin(t * 0.97 + 2) * 0.022 * w); }
  }
  icons() { const o = []; if (this.door) o.push({ x: this.door.x, z: this.door.z, c: '#9be37a', t: 'D', label: "Mulvaney's (darts, pool, cards)" }); if (this.spot && this.night) o.push({ x: this.spot.x, z: this.spot.z, c: '#9be37a', t: 'D', small: true, label: 'Street dice' }); return o; }
  brief() { return [["Mulvaney's", 'A corner bar at 6th and Christian. Darts, eight-ball, drinks, and blackjack in the back room. Bets from $10 to $500.'], ['Street dice', "After 8 at night, against the wall down the block from Mulvaney's."]]; }
  stats() { const s = this.st, o = Object.entries(s.rec).map(([k, [w, l]]) => [{ darts: 'Darts', pool: 'Eight-ball', cards: 'Blackjack hands', dice: 'Street dice' }[k], `${w} won, ${l} lost`]); return s.won || s.lost ? [...o, ['Bar games, won and lost', `${fmtMoney(s.won)} / ${fmtMoney(s.lost)}`]] : o; }

  // ---------------- the bar ----------------
  bar(r) {
    r.size(14, 14, 3.1, { wall: '#6f3b2c', rail: '#3b2318', trim: '#2c1a12', floor: 'darkwood', ceil: '#2e2823', windows: [[-3.6, 2.6], [5.4, 1.8]], door: 2, doorC: '#16301f', bright: 0.75, light: [1, 0.78, 0.54] });
    // the bar along the left wall, with bottles behind it
    r.counter(BARX, 2.6, 0.7, 6, '#5a3018', '#3a2014', 1.06); r.box('metal', 0.03, 0.03, 6, '#c6a15a', BARX + 0.4, 0.2, 2.6); r.box('wood', 0.42, 0.95, 5.4, '#3a2014', -6.78, 0, 2.6); r.solid(-6.78, 2.6, 0.44, 5.4, 1); r.box('glow', 0.02, 0.9, 4.6, '#5b4c3a', -6.985, 1.25, 2.6);
    for (const y of [1.2, 1.62, 2.04]) { r.box('wood', 0.26, 0.03, 4.8, '#3a2014', -6.85, y, 2.6); for (let z = 0.35; z < 4.9; z += 0.13) if (r.r() < 0.86) { const c = r.r.pick(['#5a2f12', '#2f4a2c', '#8a5a1c', '#c9c2b0', '#6e1a22', '#1c2f4a', '#a87a2a']), h = 0.17 + r.r() * 0.07; r.cyl('metal', 0.034, 0.036, h, c, -6.85, y + 0.03, z, 8); r.cyl('metal', 0.011, 0.024, 0.08, c, -6.85, y + 0.03 + h, z, 6); } }
    r.box('metal', 0.14, 0.32, 0.6, '#b9bcc2', BARX - 0.12, 1.07, 1.3); for (let i = 0; i < 4; i++) { r.cyl('vc', 0.018, 0.013, 0.2, ['#b3201c', '#e9dcb8', '#1c3f7a', '#16301f'][i], BARX - 0.12, 1.4, 1.07 + i * 0.15, 8); } r.register(BARX - 0.05, 3.2, -Math.PI / 2, 1.07);
    for (const z of [0.4, 1.3, 2.2, 3.1]) r.stool(-3.95, z, '#5b1d1a', 0.74);
    r.sign("Mulvaney's", 1.9, 0.4, -6.96, 2.62, 2.6, Math.PI / 2, { bg: '#16301f', fg: '#e9dcb8' });
    // the wall to the back room, with the dartboard on it
    for (const [x, w] of [[-1.2, 11.6], [6.4, 1.2]]) { r.box('grain', w, 3.1, 0.16, '#6f3b2c', x, 0, WALL); r.solid(x, WALL, w, 0.16, 4); r.box('vc', w, 0.9, 0.2, '#3b2318', x, 0.12, WALL); r.box('vc', w, 0.06, 0.23, '#2c1a12', x, 1.02, WALL); } r.box('grain', 1.2, 0.9, 0.16, '#6f3b2c', 5.2, 2.2, WALL); for (const s of [-1, 1]) r.box('vc', 0.1, 2.25, 0.24, '#2c1a12', 5.2 + s * 0.6, 0, WALL); r.box('vc', 1.3, 0.1, 0.24, '#2c1a12', 5.2, 2.2, WALL);
    r.box('vc', 1.25, 1.25, 0.03, '#1b1512', BOARD.x, BOARD.y - 0.625, WALL + 0.095); this.board(r); r.box('vc', 0.7, 0.012, 0.05, '#d9d4c8', BOARD.x, 0.001, LINE - 0.12); r.lights.push({ x: BOARD.x, y: 2.5, z: OZ + BOARD.z + 1.1, c: [1, 0.9, 0.74], k: 6 }); r.box('metal', 0.5, 0.06, 0.1, '#222', BOARD.x, 2.62, WALL + 0.62); r.box('glow', 0.44, 0.012, 0.07, '#fff0cf', BOARD.x, 2.61, WALL + 0.62);
    r.sign('', 1.5, 0.62, 2.1, 1.85, WALL + 0.1, 0, { lines: ['Darts: 301', 'Loser buys'], bg: '#1f2421', size: 74 }); r.picture(-4.6, 1.8, WALL + 0.1, 0, 0.9, 0.6);
    this.table = new PoolTable(r, 3.2, 1.5);
    r.table(-0.6, 5.2, 0.8, 0.8, '#3a2014'); r.chair(-1.3, 5.2, Math.PI / 2, '#3a2014'); r.chair(0.1, 5.2, -Math.PI / 2, '#3a2014'); r.cyl('vc', 0.036, 0.03, 0.13, '#c98a2a', -0.75, 0.74, 5.1); r.cyl('vc', 0.036, 0.03, 0.1, '#c98a2a', -0.4, 0.74, 5.35);
    r.box('wood', 0.95, 1.35, 0.55, '#4a2616', 6.68, 0, 5.8, Math.PI / 2); r.box('glow', 0.02, 0.5, 0.7, '#c9803a', 6.39, 0.75, 5.8); r.box('metal', 0.03, 0.08, 0.8, '#c6a15a', 6.39, 0.6, 5.8); r.solid(6.68, 5.8, 0.55, 0.95, 1.35); r.picture(6.96, 1.9, 4, -Math.PI / 2, 1, 0.7); r.picture(-2.4, 1.9, 6.96, Math.PI, 0.8, 0.55);
    // back room
    r.rug(CARD.x, CARD.z + 0.35, 4.4, 2.8, '#4a1a1a', '#6b5a3a'); this.cardTable(r); r.sign('', 1.7, 0.62, CARD.x, 2.05, -6.97, 0, { lines: ['Table limits $10 to $500', 'Blackjack pays 3 to 2'], bg: '#16301f', fg: '#e9dcb8', size: 62 }); r.lights.push({ x: CARD.x, y: 2.1, z: OZ + CARD.z + 0.4, c: [1, 0.86, 0.6], k: 9 });
    for (const x of [-5.4, -4.2, -6.4]) for (const y of [0, 0.62]) if (x > -6 || !y) { r.cyl('metal', 0.24, 0.24, 0.58, '#a9adb3', x, y, -6.5, 16); r.solid(x, -6.5, 0.5, 0.5, 1.2); } r.shelf(6.75, -5.2, -Math.PI / 2, 2.6, { c: '#4a3323', d: 0.4 }); r.sofa(-6.4, -4, Math.PI / 2, '#4a2a20', 1.8);
    // the people. Who sits with you is the same every night
    const who = (name, x, z, h, anim, look, o = {}) => { if (look.body) look.body = look.body.split(' ').find(hasBody); const p = r.person('civ', x, z, h, anim, { ...o, look: { tintShirt: null, tintPants: null, hat: null, ...look } }); p.gname = name; p.restAnim = anim; return p; };
    this.barman = who('Mulvaney', -5.75, 3.6, Math.PI / 2, 'idle', { female: false, body: 'Business_Male_06 Male_Adult_07 Male_Adult_04' }, { staff: 1 }); this.fitz = who('Fitz', 0.35, -1.2, 2.4, 'idle', { female: false, body: 'Construction_Male_08 Male_Adult_18' }); this.rhonda = who('Rhonda', 5.3, 3.4, -2.2, 'idle', { female: true, body: 'Female_Adult_15 Female_Adult_12' }); this.dealer = who('Loretta', CARD.x, CARD.z - 0.33, 0, 'idle', { female: true, body: 'Business_Female_01 Female_Adult_08' }, { staff: 1 });
    who('Regular', -3.95, 1.3, -Math.PI / 2, 'sit', { female: false, body: 'Male_Adult_10 Male_Adult_04' }, { y: 0.28 }); who('Regular', -1.24, 5.2, Math.PI / 2, 'sit', { female: true, body: 'Female_Adult_02 Female_Adult_08' }); if (r.r() < 0.7) who('Regular', 0.04, 5.2, -Math.PI / 2, 'sit', { female: false, body: 'Male_Adult_14 Male_Adult_07' }); who('Doorman', 6.35, -3.4, -2.4, 'idle', { female: false, body: 'Security_Male_01' });
    // what you can do. The games themselves walk you to your place
    const ok = (p) => p && !p.dead && !p.removed && p.state === 'crowd', beat = (p) => p.lost >= 3 && this.day === this.g.env.day;
    const start = (p, mk) => () => { if (beat(p)) { this.g.hud.subtitle(`<b>${p.gname}:</b> You cleaned me out. Come back tomorrow.`, 3); p.char.say(2); return; } this.day = this.g.env.day; mk().begin(); };
    r.spot(-3.7, 4.35, 1.5, () => (ok(this.barman) ? [['Have a beer ($6)', () => this.drink('beer', 6)], ['Shot of rye ($9)', () => this.drink('shot', 9)]] : []));
    r.spot(BOARD.x, LINE + 0.1, 1.5, () => (ok(this.fitz) ? [['Play Fitz at darts, 301', start(this.fitz, () => new DartsGame(this, r, this.fitz))]] : []));
    r.spot(3.2, 1.5, 2.3, () => (ok(this.rhonda) ? [['Play Rhonda at eight-ball', start(this.rhonda, () => new PoolGame(this, this.table, this.rhonda))]] : []));
    r.spot(CARD.x, CARD.z + 1.5, 1.5, () => (ok(this.dealer) ? [['Sit down at the blackjack table', () => new Blackjack(this, r, this.dealer).begin()]] : []));
  }
  drink(kind, cost) { const g = this.g; if (this.st.drunk > 7) { g.hud.subtitle('<b>Mulvaney:</b> You\'re done, pal. Have some water. On the house.', 3); this.barman.char.say(2.2); return; } if (g.state.cash < cost) return g.toast(`You need <b>${fmtMoney(cost)}</b> in cash.`); const d = new Drink(this, kind, this.barman); if (d.begin()) { g.state.cash -= cost; g.audio.cash(); } }
  board(r) {
    const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), S = N / 2 / 0.226, arc = (a, b, r0, r1, col) => { g.fillStyle = col; g.beginPath(); g.arc(N / 2, N / 2, r1 * S, a, b); g.arc(N / 2, N / 2, r0 * S, b, a, true); g.fill(); };
    arc(0, 7, 0, 0.226, '#131313'); NUM.forEach((n, i) => { const a = (i - 0.5) / 20 * Math.PI * 2 - Math.PI / 2, b = a + Math.PI / 10, d = i % 2; arc(a, b, 0.016, 0.17, d ? '#e8dcc0' : '#17181a'); arc(a, b, 0.099, 0.107, d ? '#1c7a45' : '#b3201c'); arc(a, b, 0.162, 0.17, d ? '#1c7a45' : '#b3201c'); g.fillStyle = '#efe9da'; g.font = '700 44px "Saira Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, N / 2 + Math.cos(a + Math.PI / 20) * 0.196 * S, N / 2 + Math.sin(a + Math.PI / 20) * 0.196 * S); });
    arc(0, 7, 0, 0.016, '#1c7a45'); arc(0, 7, 0, 0.0065, '#b3201c'); g.strokeStyle = 'rgba(190,190,190,.75)'; g.lineWidth = 1.2; for (const k of [0.0065, 0.016, 0.099, 0.107, 0.162, 0.17]) { g.beginPath(); g.arc(N / 2, N / 2, k * S, 0, 7); g.stroke(); } for (let i = 0; i < 20; i++) { const a = (i - 0.5) / 20 * Math.PI * 2; g.beginPath(); g.moveTo(N / 2 + Math.cos(a) * 0.016 * S, N / 2 + Math.sin(a) * 0.016 * S); g.lineTo(N / 2 + Math.cos(a) * 0.17 * S, N / 2 + Math.sin(a) * 0.17 * S); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.Mesh(new THREE.CircleGeometry(0.226, 48), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })); m.position.set(BOARD.x, BOARD.y, BOARD.z + 0.002); r.own.push(t, m.material); r.grp.add(m); r.B.add('vc', new THREE.CylinderGeometry(0.228, 0.228, 0.03, 40), '#101010', { pos: [BOARD.x, BOARD.y, BOARD.z - 0.014], rot: [Math.PI / 2, 0, 0] });
  }
  cardTable(r) {
    const { x, z } = CARD, half = (rad, h, y, c, m) => r.B.add(m, new THREE.CylinderGeometry(rad, rad, h, 30, 1, false, -Math.PI / 2, Math.PI), c, { pos: [x, y, z], scale: [1, 1, 0.92] }); half(1.08, 0.07, 0.72, '#3a2014', 'wood'); half(1, 0.075, 0.7225, '#1d5a3f', 'vc'); r.box('wood', 2.16, 0.07, 0.06, '#3a2014', x, 0.685, z - 0.02);
    r.cyl('wood', 0.09, 0.16, 0.68, '#2c1a12', x, 0, z + 0.36); r.cyl('wood', 0.32, 0.36, 0.04, '#2c1a12', x, 0, z + 0.36); for (const [cx, w, d, cz] of [[x, 2.1, 0.5, z + 0.25], [x, 1.4, 0.4, z + 0.7]]) r.solid(cx, cz, w, d, 0.76);
    r.box('vc', 0.4, 0.02, 0.13, '#15161a', x, 0.76, z + 0.1); ['#6a3a8a', '#1b1c1f', '#1c6b3a', '#b3201c', '#d9d4c8'].forEach((c, i) => r.B.add('vc', new THREE.CylinderGeometry(0.02, 0.02, 0.1, 12), c, { pos: [x - 0.15 + i * 0.075, 0.785, z + 0.1], rot: [Math.PI / 2, 0, 0] })); r.box('vc', 0.13, 0.09, 0.2, '#1b1c1f', x + 0.46, 0.76, z + 0.12, 0.3);
    r.chair(x, z + 1.28, Math.PI, '#3a2014'); r.chair(x - 0.98, z + 0.95, 2.3, '#3a2014');
  }

  // ---------------- dice on the corner ----------------
  get night() { const h = this.g.env.hour; return h >= 20 || h < 4; }
  // a clear stretch of wall down the block from the bar, as near the corner as possible
  findSpot() {
    const g = this.g, d = this.door; this.spot = null; if (!d) return; let best = null; const tx = -d.nz, tz = d.nx, C2 = g.colliders;
    for (let s = -46; s <= 46; s++) {
      if (Math.abs(s) < 5) continue; const x = d.wx + tx * s, z = d.wz + tz * s, wall = [-1.3, 0, 1.3].every((k) => C2.query(x + tx * k - d.nx * 0.4, z + tz * k - d.nz * 0.4, 0.1).some((b) => b.kind === 'bldg' && x + tx * k - d.nx * 0.3 > b.x0 && x + tx * k - d.nx * 0.3 < b.x1 && z + tz * k - d.nz * 0.3 > b.z0 && z + tz * k - d.nz * 0.3 < b.z1)); if (!wall) continue;
      const free = [[0, 0.6], [0, 1.6], [-1.1, 0.9], [1.1, 0.9], [1.2, 1.9]].every(([a, o]) => { const p = { x: x + tx * a + d.nx * o, z: z + tz * a + d.nz * o }; return !C2.resolveCircle(p, 0.36, 1) && Math.abs(heightAt(p.x, p.z) - heightAt(x + d.nx * 0.6, z + d.nz * 0.6)) < 0.05; }); if (!free || g.interiors.near(x + d.nx * 0.9, z + d.nz * 0.9, 1.7)) continue;
      if (!best || Math.abs(s) > best.s) best = { s: Math.abs(s), x, z, nx: d.nx, nz: d.nz, tx, tz, y: heightAt(x + d.nx * 0.8, z + d.nz * 0.8) };
    } this.spot = best;
  }
  at(a, o) { const s = this.spot; return { x: s.x + s.tx * a + s.nx * o, z: s.z + s.tz * a + s.nz * o }; }
  street(dt) {
    if ((this.tick = (this.tick || 0) - dt) > 0) return; this.tick = 0.4; const g = this.g, P = g.player, pp = g.wpos(), d = this.door; if (!d) return; const far = hyp(pp.x - d.x, pp.z - d.z); if (this.spot === undefined && far < 260) this.findSpot(); const s = this.spot; if (!s) return;
    const dist = hyp(pp.x - s.x, pp.z - s.z), playing = this.cur?.kind === 'dice';
    if (this.crew.length) { // they leave at four, when cops come, or when you are long gone
      const bad = this.crew.some((p) => p.dead || p.removed || !['crowd', 'script', 'talk'].includes(p.state)), cops = g.police.stars > 0 && dist < 60; if (playing && !bad) return;
      if (dist > 150 || bad || cops || !this.night) { for (const p of this.crew) { if (p.removed) continue; p.keep = false; if (p.dead) continue; if (dist > 150) g.peds.remove(p); else if (bad || cops) { if (p.state === 'crowd') p.flee(g.player.pos); } else { p.state = 'walk'; p.loop = null; } } this.crew = []; this.rest = bad || cops ? 120 : 5; }
      return;
    }
    if ((this.rest = (this.rest || 0) - 0.4) > 0 || !this.night || dist > 110 || g.police.stars || P.dead) return; const c = g.camera.position, f = g.camera.getWorldDirection(t1), seen = !g.inside && dist < 60 && (s.x - c.x) * f.x + (s.z - c.z) * f.z > 0; if (seen) return;
    const mk = (name, a, o, anim, look) => { const q = this.at(a, o), h = Math.atan2(this.at(0, 0.6).x - q.x, this.at(0, 0.6).z - q.z), p = g.peds.spawn({ ...g.peds.makeLook('civ'), hat: null, ...look }, q.x, q.z, { state: 'crowd', h }); p.keep = true; p.crowdKind = 'street'; p.home = q; p.roomH = h; p.idleAnim = p.restAnim = anim; p.gname = name; return p; };
    this.crew = [mk('Smoke', -1.1, 0.9, 'shooter', { female: false }), mk('Tasha', 1.1, 0.85, 'idle', { female: true }), mk('Lil Nate', 1.25, 1.95, 'idle', { female: false })];
  }
  onFoot() {
    const s = this.spot, P = this.g.player; if (!s || !this.crew.length || P.vehicle) return null; const q = this.at(0, 1.6); if (hyp(P.pos.x - q.x, P.pos.z - q.z) > 1.5 || this.crew.some((p) => p.dead || p.state !== 'crowd')) return null;
    return [['Shoot dice', () => new Dice(this, this.crew).begin(), { first: true }]];
  }
}

// ---------------- a drink at the bar ----------------
const makeGlass = (kind) => part((B) => { const c = (a, b, h, y, col) => B.add('p', new THREE.CylinderGeometry(a, b, h, 16), col, { pos: [0, y + h / 2, 0] }); if (kind === 'beer') { c(0.036, 0.03, 0.012, 0, '#cfd6d8'); c(0.041, 0.031, 0.108, 0.012, '#c9862a'); c(0.043, 0.041, 0.02, 0.12, '#f4ecd8'); } else { c(0.02, 0.018, 0.012, 0, '#cfd6d8'); c(0.024, 0.02, 0.036, 0.012, '#8a4a16'); } }, 'metal');
class Drink extends Game {
  constructor(F, kind, man) { super(F, 'drink'); this.what = kind; this.who = [man]; this.phase = 'pour'; this.top = 1.075; this.spotX = BARX + 0.72; this.z = 4.35; }
  begin() { if (!super.begin()) return false; this.home = { x: this.spotX + 0.05, z: OZ + this.z, h: -Math.PI / 2 }; this.glass = makeGlass(this.what); this.glass.visible = false; this.g.scene.add(this.glass); return true; }
  clean() { this.g.scene.remove(this.glass); this.glass.geometry.dispose(); }
  put(x, y, z, tilt = 0) { this.glass.visible = true; this.glass.position.set(x, y, z); this.glass.rotation.set(0, 0, tilt); }
  step(dt) {
    const m = this.who[0], p = this.ped, z = OZ + this.z, shot = this.what === 'shot', gx = BARX + 0.12, H = shot ? 0.035 : 0.075; this.look(-5.25, 1.68, z + 1.5, -4.2, 1.4, z - 0.05, 44, dt); this.keys(['X', 'Leave it']);
    const here = this.walk(p, this.spotX, z, -Math.PI / 2, dt), t = this.t;
    if (this.phase === 'pour') { // off the back bar and over the counter
      const there = this.walk(m, -5.42, z, Math.PI / 2, dt); if (!there || !here) { this.t = 0; return; } const k = clamp(t / 0.9, 0, 1), e = smooth(k), x = -5.3 + (gx + 5.3) * e, y = this.top + 0.22 * Math.sin(Math.PI * k) * 0.5 + (1 - e) * 0.05; reach(m.char, 'Right', x - 0.09, y + H + 0.02, z - 0.02, 1, 0.7); this.put(x, y, z);
      if (!this.said) { this.said = true; const n = this.F.st.drunk; this.say(m, n > 4 ? 'Last one, then I\'m callin\' you a cab.' : R.pick(shot ? ['Rye. Don\'t sip it, it\'s not a library.', 'One for the nerves.'] : ['Here you go, hon.', 'Cold one. Go Birds.', 'Coaster\'s right there. Use it.'])); } if (k >= 1) { this.go('drink'); this.g.audio.burst({ dur: 0.05, freq: 2400, type: 'bandpass', q: 5, gain: 0.18 }); }
    } else {
      if (t > 0.4) this.walk(m, -5.75, OZ + 3.6, Math.PI / 2, dt); const T = shot ? [0.35, 0.95, 1.5, 1.95] : [0.4, 1.1, 2.9, 3.5], up = t < T[1] ? smooth(clamp((t - T[0]) / (T[1] - T[0]), 0, 1)) : 1 - smooth(clamp((t - T[2]) / (T[3] - T[2]), 0, 1)), sip = clamp((t - T[1]) / 0.25, 0, 1) * clamp((T[2] - t) / 0.2, 0, 1);
      this.pose(dt, 'idle'); const hd = p.char.bones.Head; p.char.root.updateMatrixWorld(true); q1.setFromAxisAngle(t1.set(0, 0, 1), -0.24 * sip); turn(p.char, hd, q1); p.char.root.updateMatrixWorld(true); hd.getWorldPosition(t2); // head back a little
      const mx = t2.x - 0.115 - (shot ? 0.02 : 0.035), my = t2.y + 0.0 - (shot ? 0.03 : 0.08), x = gx + (mx - gx) * up, y = this.top + (my - this.top) * up, gz = z + (t2.z - z) * up, tilt = -sip * (shot ? 1.5 : 0.55 + 0.5 * clamp((t - T[1]) / 1.6, 0, 1)), grab = clamp(t / T[0], 0, 1);
      this.put(x, y, gz, tilt); reach(p.char, 'Right', x + 0.05, y + H, gz - 0.075, smooth(grab) * (1 - smooth(clamp((t - T[3]) / 0.35, 0, 1))), 0.75); if (!this.gulp && sip > 0.9) { this.gulp = true; const s = this.F.st; s.drunk = Math.min(9, s.drunk + (shot ? 1.5 : 1)); s.drinks = (s.drinks || 0) + 1; this.P.health = Math.min(100, this.P.health + 5); if (shot) p.char.setExpression(1); }
      if (t > T[3] + 0.4) { p.char.setExpression(0); if (this.F.st.drunk > 2.5 && !this.F.st.told) { this.F.st.told = true; this.g.toast('You\'re feeling it. It wears off after a few minutes.'); } this.g.interact.endAct(); }
    }
  }
}

// ---------------- darts, 301 ----------------
const NUM = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const dartScore = (x, y) => { const d = hyp(x, y); if (d < 0.0065) return [50, 'Bull']; if (d < 0.016) return [25, '25']; if (d > 0.17) return [0, 'Miss']; const n = NUM[Math.round((Math.atan2(x, y) / (Math.PI * 2) + 1) * 20) % 20]; return d >= 0.162 ? [n * 2, 'Double ' + n] : d >= 0.099 && d <= 0.107 ? [n * 3, 'Triple ' + n] : [n, String(n)]; };
export const dartAim = (left) => { const at2 = (n, d) => { const a = NUM.indexOf(n) / 20 * Math.PI * 2; return [Math.sin(a) * d, Math.cos(a) * d]; }; if (left <= 20) return at2(left, 0.134); if (left <= 40 && left % 2 === 0) return at2(left / 2, 0.166); if (left === 50) return [0, 0]; if (left <= 60) return at2(Math.min(20, left - 1), 0.134); return at2(20, 0.103); };
class DartsGame extends Game {
  constructor(F, room, who) { super(F, 'darts'); this.room = room; this.who = [who]; this.opp = who; this.bodies = [this.ped, who]; this.x = BOARD.x; this.z = OZ + BOARD.z; this.wait = [[this.x + 1.35, OZ + LINE + 0.55], [this.x - 1.25, OZ + LINE + 0.6]]; }
  begin() { if (!super.begin()) return false; this.home = { x: this.x + 1.35, z: OZ + LINE + 0.55 }; this.darts = []; for (let i = 0; i < 3; i++) { const m = makeDart(); m.visible = false; this.g.scene.add(m); this.darts.push({ m, st: 'off' }); } const g = new THREE.RingGeometry(0.8, 1.12, 40, 3), m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthTest: false }); { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const e = Math.floor(i / 41); a.fill(e === 0 || e === 3 ? 0 : 1, i * 3, i * 3 + 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); } this.ring = new THREE.Mesh(g, m); this.dot = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 12), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true })); for (const o of [this.ring, this.dot]) { o.visible = false; o.renderOrder = 5; this.g.scene.add(o); } this.say(this.opp, R.pick(['Three-oh-one. First to land on zero, right on the nose.', 'You throw like you drive? Good. Put your money up.'])); return true; }
  clean() { for (const d of this.darts) { this.g.scene.remove(d.m); d.m.geometry.dispose(); } for (const o of [this.ring, this.dot]) { this.g.scene.remove(o); o.geometry.dispose(); o.material.dispose(); } this.g.hud.objective(''); }
  score() { const n = this.turn; this.g.hud.objective(`You ${this.left[0]}, Fitz ${this.left[1]}<small>${this.note || (n ? 'Fitz is up' : 'Land on zero exactly to win')}</small>`); }
  step(dt) {
    const L = OZ + LINE, X = this.x;
    if (this.phase === 'bet') { this.walk(this.ped, X, L, Math.PI, dt); this.walk(this.opp, ...this.wait[1], Math.PI * 0.86, dt); this.look(X + 1.15, 1.75, L + 1.5, X - 0.1, 1.45, this.z, 40, dt); if (this.betting()) { this.left = [301, 301]; this.turn = 0; this.skill = this.bi / 5; this.note = ''; this.ax = this.ay = 0; this.newTurn(); } return; }
    const n = this.turn, me = this.bodies[n], o = this.bodies[1 - n]; for (const d of this.darts) this.fly(d, dt);
    if (this.phase === 'over') { this.walk(o, ...this.wait[1 - n], Math.PI, dt); this.anim(me, dt, this.winner === n ? 'fistpump' : 'idle'); this.face(me, Math.PI - 0.6, dt); this.look(X + 1.15, 1.75, L + 1.5, X - 0.1, 1.45, this.z, 40, dt, 2); if (this.t > 3) { this.tidy(); this.g.hud.objective(''); this.go('bet'); } return; }
    if (this.phase === 'pull') { // up to the board for the darts, and out of the way
      const at = this.walk(me, X, this.z + 0.55, Math.PI, dt, 2); if (!at) this.pt = 0; else { this.pt = (this.pt || 0) + dt; const d = this.darts.find((q) => q.st !== 'off'); if (d) { d.m.getWorldPosition(t2); reach(me.char, 'Right', t2.x + 0.02, t2.y - 0.02, t2.z + 0.12, smooth(clamp(this.pt / 0.25, 0, 1))); if (this.pt > 0.32) { d.st = 'off'; d.m.visible = false; this.pt = 0.1; } } else { this.turn = 1 - n; this.newTurn(); return; } } this.walk(o, ...this.wait[1 - n], Math.PI, dt); this.look(X + 0.95, 1.75, L + 0.9, X, 1.55, this.z, 36, dt, 3); this.keys(['X', 'Leave']); return;
    }
    // at the line
    const near = this.walk(me, X, L, Math.PI, dt), away = this.walk(o, ...this.wait[1 - n], Math.PI, dt); this.look(X + (n ? 0.62 : 0.42), n ? 1.72 : 1.67, L + (n ? 1 : 0.75), X - 0.02, BOARD.y - 0.09, this.z, n ? 24 : 19.5, dt, 4); if (this.phase === 'step') { if (near && (away || this.t > 2)) this.go('aim'); this.keys(['X', 'Leave']); return; }
    const d = this.darts[this.i], c = me.char, P0 = me.pos, dk = this.F.st.drunk;
    if (this.phase === 'aim') {
      const w = this.t, br = 0.5 + 0.5 * Math.cos(w * 2.4), amp = n ? 0 : (0.006 + 0.04 * br) * (1 + dk * 0.25); let hx = 0, hy = 0;
      if (!n) { const inp = this.g.input.mouse, v = 0.13; this.ax = clamp(this.ax + this.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) * v * dt + (this.live ? inp.dx * 0.00035 : 0), -0.24, 0.24); this.ay = clamp(this.ay + this.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) * v * dt - (this.live ? inp.dy * 0.00035 : 0), -0.24, 0.24); hx = amp * (Math.sin(w * 1.9) + 0.4 * Math.sin(w * 4.3 + 1)); hy = amp * (Math.sin(w * 2.7 + 0.7) + 0.4 * Math.cos(w * 3.7)); this.spread = (0.005 + 0.016 * br) * (1 + dk * 0.2); const x = this.ax + hx, y = this.ay + hy; for (const q of [this.ring, this.dot]) { q.visible = true; q.position.set(X + x, BOARD.y + y, this.z + 0.02); } this.ring.scale.setScalar(this.spread + 0.004); this.keys(['A D W S', 'Aim'], ['E', 'Throw when your hand steadies'], ['X', 'Leave']); if (w > 0.35 && this.act2()) { const a = R() * 6.283, s = Math.sqrt(R()) * this.spread; this.throwAt(x + Math.cos(a) * s, y + Math.sin(a) * s); } }
      else { this.keys(['X', 'Leave']); if (w > 0.75 + this.skill * 0.2) { const [x, y] = dartAim(this.left[1]), s = 0.036 - this.skill * 0.023; this.throwAt(x + gauss() * s, y + gauss() * s); } }
      const back = Math.sin(clamp((w - 0.2) * 2, 0, 1) * Math.PI) * 0.03; this.hand(c, P0, 0.2 - back + hy * 0.3, 1.6 + hy * 0.5, 0.17 + hx * 0.5); this.held(d, c);
    } else if (this.phase === 'throw') {
      const k = this.t; if (k < 0.11) { this.hand(c, P0, 0.2 - Math.sin(k / 0.11 * Math.PI / 2) * 0.09, 1.6 + k * 0.3, 0.17); this.held(d, c); } else { const e = clamp((k - 0.11) / 0.09, 0, 1); this.hand(c, P0, 0.11 + 0.44 * e, 1.63 - 0.06 * e, 0.17 - 0.08 * e); if (d.st === 'hand') { d.st = 'fly'; d.t = 0; d.from = d.m.position.clone(); this.g.audio.whoosh(); } }
      if (d.st === 'in' && k > 0.95) { this.i++; if (this.done) { this.done = false; this.go('pull'); } else if (this.i > 2) this.go('pull'); else this.go('aim'); if (this.winner != null) this.finish(); }
    }
  }
  hand(c, p, f, y, side) { reach(c, 'Right', p.x + side, y, p.z - f, 1, this.phase === 'throw' && this.t > 0.18 ? 0.2 : 0.6); }
  held(d, c) { handAt(c, 'Right', t2); d.st = 'hand'; d.m.visible = true; d.m.position.set(t2.x - 0.03, t2.y + 0.085, t2.z - 0.115); d.m.rotation.set(0.08, 0, 0); }
  throwAt(x, y) { const d = this.darts[this.i]; d.x = x; d.y = y; this.ring.visible = this.dot.visible = false; this.go('throw'); }
  fly(d, dt) {
    if (d.st !== 'fly') return; d.t += dt; const k = Math.min(1, d.t / 0.3), tx = this.x + d.x, ty = BOARD.y + d.y, off = hyp(d.x, d.y) > 0.226, tz = this.z - (off ? 0.02 : 0.008); d.m.position.set(d.from.x + (tx - d.from.x) * k, d.from.y + (ty - d.from.y) * k + 0.28 * k * (1 - k), d.from.z + (tz - d.from.z) * k); d.m.rotation.x = -0.16 + 0.4 * k; if (k < 1) return;
    d.st = 'in'; d.m.rotation.set(0.12 + R() * 0.16, (R() - 0.5) * 0.16, 0); this.g.audio.thud(this.x, this.z, 0.35); const n = this.turn, [s, name] = dartScore(d.x, d.y), l = this.left[n] - s;
    if (l < 0) { this.left[n] = this.turnStart; this.note = `${name}. Bust, back to ${this.turnStart}`; this.done = true; } else { this.left[n] = l; this.note = s ? `${name}${s !== +name ? `, ${s} points` : ''}` : 'Off the board'; if (l === 0) { this.winner = n; this.done = true; } } this.score();
    if (R() < 0.3 && l > 0 || l < 0) this.say(this.opp, R.pick(l < 0 ? (n ? ['Aw, come on!', 'I meant to do that.'] : ['Bust! Oh, that hurts to watch.', 'Greedy, greedy.']) : s >= 40 ? (n ? ['Read it and weep.', 'There it is.'] : ['Okay. Okay! Calm down.', 'You been practicin\'?']) : s < 6 ? (n ? ['Floor\'s crooked.', 'Somebody bumped me.'] : ['The wall didn\'t do nothin\' to you.', 'My nan\'s got a better arm.']) : ['Mm-hm.', 'Next.', 'It\'ll do.']), 2);
  }
  tidy() { for (const d of this.darts) { d.st = 'off'; d.m.visible = false; } }
  newTurn() { this.i = 0; this.done = false; this.turnStart = this.left[this.turn]; if (this.winner != null) this.winner = null; this.pt = 0; this.go('step'); this.score(); this.note = ''; }
  finish() { const F = this.F, st = F.st.stake, win = this.winner === 0; if (win) { F.win(2); this.opp.lost = (this.opp.lost || 0) + 1; } else F.lose(); F.tally('darts', win); this.g.big(win ? 'You win' : 'You lose', `${win ? '+' : '-'}${fmtMoney(st)}`, 3); this.say(this.opp, R.pick(win ? ['Son of a... fine. Fine! Take it.', 'I had something in my eye.'] : ['Good game. For me.', 'I\'ll put it toward the boat.']), 3); this.go('over'); }
}

// ---------------- blackjack ----------------
export const handValue = (cs) => { let v = 0, a = 0; for (const c of cs) { const n = c % 13 + 1; v += Math.min(10, n); if (n === 1) a++; } return a && v + 10 <= 21 ? [v + 10, true] : [v, false]; };
const DENOM = [[500, '#6a3a8a'], [100, '#1b1c1f'], [25, '#1c6b3a'], [5, '#b3201c']];
class Blackjack extends Game {
  constructor(F, room, who) { super(F, 'cards'); this.who = [who]; this.dl = who; this.q = []; this.me = []; this.de = []; this.piles = []; this.cx = CARD.x; this.cz = OZ + CARD.z; this.seat = { x: this.cx, z: this.cz + 1.25 }; }
  begin() {
    if (!super.begin()) return false; this.home = { x: this.cx + 0.55, z: this.cz + 1.75, h: Math.PI }; this.sat = 0; this.shoe = this.F.shoe?.length > 60 ? this.F.shoe : this.shuffle();
    const g = new THREE.CylinderGeometry(0.0205, 0.0205, 0.0034, 18); this.cm = new THREE.MeshStandardMaterial({ roughness: 0.5 }); this.chips = new THREE.InstancedMesh(g, this.cm, 60); this.chips.setColorAt(0, new THREE.Color('#fff')); this.chips.count = 0; this.chips.frustumCulled = false; this.g.scene.add(this.chips);
    this.say(this.dl, R.pick(['Evening, hon. Ten to five hundred. No credit, no crying.', 'Sit down, sweetheart. Elbows off the felt.'])); return true;
  }
  shuffle() { const s = []; for (let d = 0; d < 4; d++) for (let i = 0; i < 52; i++) s.push(i); for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; } return (this.F.shoe = s); }
  clean() { for (const c of [...this.me, ...this.de]) this.g.scene.remove(c.m); this.g.scene.remove(this.chips); this.chips.geometry.dispose(); this.chips.dispose(); this.cm.dispose(); this.g.hud.objective(''); }
  drop() { for (const c of [...this.me, ...this.de]) this.g.scene.remove(c.m); this.me = []; this.de = []; this.piles = []; }
  vals(h) { return handValue(h.filter((c) => c.up).map((c) => c.c)); }
  tell(extra = '') { const [v, soft] = this.vals(this.me), [d] = this.vals(this.de); this.g.hud.objective(this.me.length ? `You have ${soft && v < 21 ? 'soft ' : ''}${v}${this.de.length ? `, dealer ${this.de.length > 1 && this.de.every((c) => c.up) ? 'has' : 'shows'} ${d}` : ''}${extra ? `<small>${extra}</small>` : ''}` : ''); }
  card(mine, up) { // out of the shoe, along the felt to its place
    const c = { c: this.shoe.pop(), up: false, n: 0 }, H = mine ? this.me : this.de; this.q.push({ d: 0.42, start: () => { c.m = makeCard(c.c); this.g.scene.add(c.m); H.push(c); c.i = H.length - 1; this.g.audio.burst({ dur: 0.07, freq: 3400, type: 'bandpass', q: 1, gain: 0.14 }); },
      run: (k) => { const e = smooth(k), x0 = this.cx + 0.43, z0 = this.cz + 0.2, x1 = this.cx - 0.06 + c.i * (mine ? 0.034 : 0.085), z1 = this.cz + (mine ? 0.6 : 0.27) + (mine ? c.i * 0.012 : 0), y = 0.7625 + c.i * 0.0016; c.m.position.set(x0 + (x1 - x0) * e, y + Math.sin(k * Math.PI) * 0.05 + 0.001, z0 + (z1 - z0) * e); c.m.rotation.set(0, (1 - e) * 0.9, up ? Math.PI * (1 - smooth(clamp((k - 0.35) / 0.5, 0, 1))) : Math.PI); this.hand2 = c.m.position; }, end: () => { c.up = up; this.hand2 = null; this.tell(); } });
  }
  flip() { const c = this.de[1]; this.q.push({ d: 0.5, run: (k) => { c.m.rotation.z = Math.PI * (1 - smooth(k)); c.m.position.y = 0.7645 + Math.sin(k * Math.PI) * 0.055; this.hand2 = c.m.position; }, end: () => { c.up = true; this.hand2 = null; this.tell(); } }); }
  pile(v, x, z) { const p = { x, z, v, list: [] }; for (const [n, c] of DENOM) while (v >= n && p.list.length < 14) { p.list.push(c); v -= n; } this.piles.push(p); return p; }
  slide(p, x, z, d = 0.5) { let x0, z0; this.q.push({ d, start: () => { x0 = p.x; z0 = p.z; this.g.audio.burst({ dur: 0.09, freq: 2600, type: 'bandpass', q: 4, gain: 0.16 }); }, run: (k) => { p.x = x0 + (x - x0) * smooth(k); p.z = z0 + (z - z0) * smooth(k); } }); }
  wait(d, end) { this.q.push({ d, end }); }
  deal() {
    this.b = BETS[this.bi]; const p = this.pile(this.b, this.cx + 0.22, this.cz + 0.85); this.betP = p; this.slide(p, this.cx + 0.19, this.cz + 0.52, 0.35); if (this.shoe.length < 60) this.shuffle(); this.card(true, true); this.card(false, true); this.card(true, true); this.card(false, false);
    this.wait(0.15, () => { const a = handValue(this.me.map((c) => c.c))[0], b = handValue(this.de.map((c) => c.c))[0]; if (a === 21 || b === 21) { this.flip(); this.wait(0.3, () => this.settle(a === 21, b === 21)); } else this.go('you'); });
  }
  step(dt) {
    const p = this.ped, S = this.seat, d = this.dl;
    this.look(this.cx + 0.02, 1.5, this.cz + 1.06, this.cx + 0.02, 0.77, this.cz + 0.42, 50, dt);
    if (this.sat < 1) { if (this.sat === 0) { if (!this.side) { if (this.walk(p, this.cx + 0.6, this.cz + 1.35, Math.PI, dt) || this.t > 5) this.side = true; return; } } this.sat = Math.min(1, this.sat + dt * 1.6); p.pos.x = this.cx + 0.6 + (S.x - this.cx - 0.6) * smooth(this.sat); p.pos.z = this.cz + 1.35 + (S.z - this.cz - 1.35) * smooth(this.sat); }
    p.h = Math.PI; this.pose(dt, 'seated'); d.scriptAnim = 'dealing'; this.face(d, 0, dt); d.pos.x = damp(d.pos.x, this.cx, 4, dt); d.pos.z = damp(d.pos.z, this.cz - 0.27, 4, dt);
    // queued card and chip moves, one at a time
    const j = this.q[0]; if (j) { if (!j.on) { j.on = true; j.t = 0; j.start?.(); } j.t += dt; j.run?.(Math.min(1, j.t / j.d)); if (j.t >= j.d) { this.q.shift(); j.end?.(); } }
    this.sign2 = Math.max(0, (this.sign2 || 0) - dt); const s2 = this.sign2, tap = this.signal === 'tap' ? Math.abs(Math.sin(s2 * 13)) * 0.045 : 0, wv = this.signal === 'wave' ? Math.sin(s2 * 11) * 0.09 : 0, up = clamp(s2 * 6, 0, 1); reach(p.char, 'Left', this.cx - 0.24, 0.8, this.cz + 0.86, 1, 0.25); reach(p.char, 'Right', this.cx + 0.24 - 0.12 * up + wv, 0.8 + (this.signal === 'tap' ? tap : 0.05) * up, this.cz + 0.86 - 0.12 * up, 1, 0.25); palm(p.char, 'Left', Math.PI - 0.45); palm(p.char, 'Right', Math.PI + 0.45);
    const h2 = this.hand2; reach(d.char, 'Right', this.cx - 0.24, 0.82, this.cz + 0.05, 1, 0.2); if (h2) { this.dh ||= V(this.cx + 0.3, 0.82, this.cz + 0.05); this.dh.lerp(t1.set(h2.x, h2.y + 0.035, h2.z - 0.1), 1 - Math.exp(-18 * dt)); } else this.dh?.lerp(t1.set(this.cx + 0.3, 0.82, this.cz + 0.06), 1 - Math.exp(-8 * dt)); if (this.dh) reach(d.char, 'Left', this.dh.x, this.dh.y, this.dh.z, 1, 0.3); palm(d.char, 'Right', 0.45); palm(d.char, 'Left', -0.35); this.drawChips();
    if (this.phase === 'bet') { if (this.sat < 1) return; if (this.betting()) { this.drop(); this.go('deal'); this.deal(); } }
    else if (this.phase === 'you') {
      const two = this.me.length === 2 && this.g.state.cash >= this.b; if (!this.q.length) this.keys(['E', 'Hit'], ['Space', 'Stand'], two && ['F', 'Double down'], ['X', 'Leave']); else this.keys(['X', 'Leave']); if (this.q.length || this.t < 0.25) return;
      if (this.hit('KeyE')) { this.sig('tap'); this.wait(0.3); this.card(true, true); this.wait(0.05, () => this.check()); } else if (this.hit('Space')) { this.sig('wave'); this.wait(0.45, () => this.house()); this.go('house'); } else if (two && this.hit('KeyF') && this.F.bet(this.b)) { this.slide(this.pile(this.b, this.cx + 0.24, this.cz + 0.85), this.cx + 0.24, this.cz + 0.52, 0.35); this.card(true, true); this.wait(0.1, () => (this.vals(this.me)[0] > 21 ? this.settle() : this.house())); this.go('house'); }
    } else this.keys(['X', 'Leave']);
  }
  sig(k) { this.signal = k; this.sign2 = 0.5; }
  check() { const v = this.vals(this.me)[0]; if (v > 21) { this.go('house'); this.settle(); } else if (v === 21) { this.go('house'); this.house(); } }
  house() { if (this.de.some((c) => !c.up)) { this.flip(); this.wait(0.35, () => this.house()); return; } if (this.vals(this.de)[0] < 17) { this.card(false, true); this.wait(0.3, () => this.house()); } else this.settle(); }
  settle(bjMe = false, bjDe = false) {
    this.go('pay'); const F = this.F, a = this.vals(this.me)[0], b = handValue(this.de.map((c) => c.c))[0], st = F.st.stake, win = bjMe ? !bjDe : !bjDe && a <= 21 && (b > 21 || a > b), push = bjMe && bjDe || !bjMe && !bjDe && a <= 21 && a === b;
    let msg; if (push) { F.win(1); msg = 'Push. Your bet comes back'; } else if (win) { const pay = F.win(bjMe ? 2.5 : 2); F.tally('cards', true); msg = `${bjMe ? 'Blackjack' : b > 21 ? 'Dealer busts' : 'You win'}, +${fmtMoney(pay - st)}`; } else { F.lose(); F.tally('cards', false); msg = `${a > 21 ? 'Bust' : bjDe ? 'Dealer has blackjack' : 'Dealer wins'}, -${fmtMoney(st)}`; } this.tell(msg);
    if (win) { const w = this.pile(bjMe ? Math.round(st * 1.5) : st, this.cx, this.cz + 0.12); this.slide(w, this.cx + 0.3, this.cz + 0.52, 0.5); } if (win || push) for (const p of [...this.piles]) this.slide(p, p.x + 0.02, this.cz + 0.84, 0.22); else for (const p of [...this.piles]) this.slide(p, this.cx, this.cz + 0.12, 0.35);
    if (R() < 0.5) this.say(this.dl, R.pick(win ? ['Look at you. Tip your dealer.', 'Winner. Don\'t let it go to your head.'] : push ? ['Push. Nobody\'s happy.'] : ['House says thank you.', 'That\'s how they paid for the roof, hon.', 'Ooh. Rough one.'])); this.wait(1.3, () => this.go('bet'));
  }
  drawChips() { const C = this.chips; let n = 0; const col = (this.col ||= new THREE.Color()); for (const p of this.piles) p.list.forEach((c, i) => { if (n >= 60) return; m4.makeTranslation(p.x + Math.sin(i * 2.3 + p.v) * 0.0012, 0.7625 + i * 0.0035, p.z + Math.cos(i * 1.7) * 0.0012); C.setMatrixAt(n, m4); C.setColorAt(n++, col.set(c)); }); C.count = n; C.instanceMatrix.needsUpdate = true; if (C.instanceColor) C.instanceColor.needsUpdate = true; }
}

// ---------------- street dice ----------------
class Dice extends Game {
  constructor(F, crew) { super(F, 'dice'); this.who = [...crew]; this.s = F.spot; this.point = 0; }
  begin() {
    if (!super.begin()) return false; const a = this.F.at(0, 1.55); this.home = { x: this.ped.pos.x, z: this.ped.pos.z }; this.me = a; this.dice = [0, 1].map(() => { const m = makeDie(); m.visible = false; this.g.scene.add(m); return { m, n: 1, p: V(), a: V(), b: V(), c: V(), ax: V(), q: new THREE.Quaternion() }; });
    this.cash = part((B) => { for (let i = 0; i < 7; i++) B.box('p', 0.156, 0.0012, 0.066, i % 2 ? '#8fa07c' : '#7d9169', (i % 3) * 0.02 - 0.02, 0.002 + i * 0.0014, (i % 2) * 0.018, i * 0.7); }); this.cash.visible = false; this.g.scene.add(this.cash); this.say(this.who[0], R.pick(['Seven or eleven, you eat. Two, three, twelve, we eat.', 'Money on the ground, hands where I see \'em.'])); return true;
  }
  clean() { for (const d of this.dice) this.g.scene.remove(d.m); this.g.scene.remove(this.cash); this.cash.geometry.dispose(); this.g.hud.objective(''); }
  step(dt) {
    const F = this.F, s = this.s, y = s.y, A = (a, o, h, v) => { const q = F.at(a, o); return v.set(q.x, y + h, q.z); }, wh = Math.atan2(-s.nx, -s.nz), p = this.ped, c = A(0.12, 1.22, 1.62, t1), cx = c.x, cy = c.y, cz = c.z; A(0, this.phase === 'show' ? 0.56 : 0.62, 0.02, t2); this.look(cx, cy, cz, t2.x, t2.y, t2.z, this.phase === 'show' ? 27 : 56, dt, 4);
    const here = hyp(p.pos.x - this.me.x, p.pos.z - this.me.z) < 0.08 || this.walk(p, this.me.x, this.me.z, wh, dt); if (!here) { this.t = Math.min(this.t, 0.2); this.keys(['X', 'Leave']); return; } this.face(p, wh, dt); this.pose(dt, 'shooter'); const [sm, ta, na] = this.who; sm.scriptAnim = 'shooter'; ta.scriptAnim = this.cheer > 0 ? this.ca : 'idle'; na.scriptAnim = this.cheer > 0.2 ? this.ca : 'idle'; this.cheer = Math.max(0, (this.cheer || 0) - dt);
    const hx = 0.2, hand = (a, o, h) => { const q = F.at(a, o); reach(p.char, 'Right', q.x, y + h, q.z, 1, this.phase === 'shake' || this.phase === 'ready' ? 0.55 : 0.2); };
    if (this.phase === 'bet') { hand(hx, 1.15, 0.5); if (this.betting()) { this.point = 0; this.cash.visible = true; A(-0.42, 0.75, 0.0, this.cash.position); this.go('ready'); this.g.hud.objective('Come-out roll<small>7 or 11 wins. 2, 3 or 12 loses</small>'); } return; }
    if (this.phase === 'ready' || this.phase === 'shake') {
      const sh = this.phase === 'shake'; if (sh && this.t % 0.16 < dt) this.g.audio.burst({ dur: 0.03, freq: 2900, type: 'bandpass', q: 4, gain: 0.12 }); hand(hx + (sh ? Math.sin(this.t * 24) * 0.04 : 0), 1.12, 0.62 + (sh ? Math.cos(this.t * 24) * 0.05 : 0)); handAt(p.char, 'Right', t2); this.dice.forEach((d, i) => { d.m.visible = true; d.m.position.set(t2.x - s.nx * 0.1 + s.tx * (i * DIE - DIE / 2), t2.y + 0.022, t2.z - s.nz * 0.1 + s.tz * (i * DIE - DIE / 2)); if (sh) d.m.rotation.set(this.t * 9 + i, this.t * 7, i); });
      this.keys(['E', sh ? 'Let go to roll' : 'Hold to shake, let go to roll'], ['X', 'Leave']); const on = this.down('KeyE') || this.live && this.g.input.mouse.l; if (!sh && on && this.t > 0.3) this.go('shake'); else if (sh && !on && this.t > 0.25) this.roll();
    } else if (this.phase === 'roll') {
      const k = this.t; hand(hx - 0.1 * clamp(k * 6, 0, 1), 1.12 - 0.35 * clamp(k * 7, 0, 1), 0.62 - 0.28 * clamp(k * 5, 0, 1) + 0.12 * clamp(k * 2 - 0.5, 0, 1)); let done = true;
      for (const d of this.dice) { const k2 = k / d.T; if (k2 < 1) done = false; const u = clamp(k2, 0, 1); if (u < 0.34) { const v = u / 0.34; d.m.position.lerpVectors(d.a, d.b, v); d.m.position.y += 0.16 * v * (1 - v); } else { const v = (u - 0.34) / 0.66, e = 1 - (1 - v) * (1 - v); d.m.position.lerpVectors(d.b, d.c, e); const hop = v < 0.45 ? Math.sin(v / 0.45 * Math.PI) * 0.07 : v < 0.75 ? Math.sin((v - 0.45) / 0.3 * Math.PI) * 0.022 : 0; d.m.position.y = Math.max(d.c.y, d.b.y + (d.c.y - d.b.y) * Math.min(1, v / 0.3)) + hop; if (!d.hit) { d.hit = true; this.g.audio.board(0.12, s.x, s.z); } } d.m.quaternion.copy(d.q).multiply(q1.setFromAxisAngle(d.ax, (1 - u) * (1 - u) * 26)); if (k2 >= 0.62 && !d.tick) { d.tick = true; this.g.audio.burst({ dur: 0.03, freq: 2400, type: 'bandpass', q: 3, gain: 0.2 }); } }
      if (done) { this.go('show'); this.count(); }
    } else if (this.phase === 'show') { hand(hx, 1.05, 0.45); this.keys(['X', 'Leave']); if (this.t > (this.over ? 2.6 : 1.5)) { if (this.over) { this.over = false; this.cash.visible = false; for (const d of this.dice) d.m.visible = false; this.g.hud.objective(''); this.go('bet'); } else this.go('ready'); } }
  }
  roll() {
    const F = this.F, y = this.s.y; this.dice.forEach((d, i) => { d.n = 1 + Math.floor(R() * 6); d.hit = d.tick = false; d.T = 1.15 + i * 0.12 + R() * 0.15; d.a.copy(d.m.position); let q = F.at((R() - 0.5) * 0.3 + (i - 0.5) * 0.08, 0.03); d.b.set(q.x, y + 0.1 + R() * 0.06, q.z); q = F.at((i - 0.5) * (0.1 + R() * 0.12), 0.48 + R() * 0.2); d.c.set(q.x, y + DIE / 2 + 0.002, q.z); d.ax.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); d.q.setFromAxisAngle(t1.set(0, 1, 0), R() * 6.283).multiply(q1.setFromUnitVectors(t2.set(...NORMAL[d.n]), t1.set(0, 1, 0))); }); this.g.audio.whoosh(); this.go('roll');
  }
  count() {
    const F = this.F, n = this.dice[0].n + this.dice[1].n, st = F.st.stake, [sm, ta] = this.who, first = !this.point; let r = null; if (first) { if (n === 7 || n === 11) r = true; else if (n < 4 || n === 12) r = false; else this.point = n; } else if (n === this.point) r = true; else if (n === 7) r = false; this.g.audio.beep(520, 0.03, 0.03, 'sine');
    if (r === null) { this.g.hud.objective(`You rolled ${n}. The point is ${this.point}<small>Roll ${this.point} again before a 7</small>`); if (first || R() < 0.4) this.say(R() < 0.5 ? sm : ta, first ? R.pick([`${n}'s the point. Do it again.`, `${n}. Easy money. For somebody.`]) : R.pick(['Nope. Again.', 'Blow on \'em. I ain\'t doin\' it.', 'Come on, seven.'])); return; }
    this.over = true; F.tally('dice', r); if (r) F.win(2); else F.lose(); this.cheer = 2.2; this.ca = r ? 'groan' : 'cheer'; this.g.hud.objective(`You rolled ${n}<small>${r ? 'You win' : first ? 'Craps, you lose' : 'Seven out, you lose'}, ${r ? '+' : '-'}${fmtMoney(st)}</small>`); this.say(R() < 0.6 ? ta : sm, R.pick(r ? ['Get outta here with that!', 'Check them dice. Check \'em!', 'Pay the man, Smoke. Ugh.'].map((l) => (this.lead === 'gina' ? l.replace('the man', 'the lady') : l)) : ['Thank you, come again!', 'Oooh, that\'s rent money.', 'That\'s the block\'s money now.']));
  }
}
