// What the bar games share: hands that reach for a point, printed cards, dice and balls, and the frame every game runs in
// (the bet, whose turn it is, walking away, being called off).
import * as THREE from 'three';
import { POSES, UPPER_POSES } from './character.js';
import { Builder } from './kit.js';
import { MAT } from './materials.js';
import { clamp, angDiff, hyp, damp, fmtMoney, R } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const BETS = [10, 25, 50, 100, 200, 500];

// ---------------- poses: how the body leans. The arms are placed by reach() below ----------------
const both = (o) => { const r = { ...o }; for (const k in o) if (k.startsWith('Left')) r['Right' + k.slice(4)] ??= [-o[k][0], o[k][1], o[k][2]]; return r; };
const hold = (hy, d, dur = 2) => ({ dur, loop: true, frames: [0, dur / 2, dur].map((t, i) => ({ t, hy: hy + (i === 1 ? 0.006 : 0), d })) });
POSES.cueshot = hold(-0.13, { Hips: [0, 0.86, 0.5], Spine: [0, 0.62, 0.78], Spine1: [0, 0.52, 0.85], Spine2: [0, 0.48, 0.88], Neck: [0, 0.8, 0.6], Head: [0, 0.98, 0.2], LeftUpLeg: [0.12, -0.9, 0.42], LeftLeg: [0.02, -0.98, -0.2], RightUpLeg: [-0.16, -0.96, -0.22], RightLeg: [-0.04, -0.97, -0.24], LeftArm: [0.2, -0.4, 0.9], LeftForeArm: [0, -0.3, 0.95], RightArm: [-0.4, -0.4, -0.5], RightForeArm: [0, -0.9, 0.4] });
POSES.seated = hold(-0.46, both({ LeftUpLeg: [0.12, -0.08, 1], LeftLeg: [0.02, -1, 0.05], LeftFoot: [0, -0.3, 1], LeftArm: [0.25, -0.75, 0.6], LeftForeArm: [-0.1, -0.1, 0.98], Spine: [0, 0.98, 0.18], Neck: [0, 0.95, 0.3] }));
POSES.dealing = hold(-0.03, { Hips: [0, 0.965, 0.26], Spine: [0, 0.9, 0.43], Spine1: [0, 0.88, 0.47], Spine2: [0, 0.88, 0.47], Neck: [0, 0.94, 0.34], LeftUpLeg: [0.1, -1, 0.03], RightUpLeg: [-0.1, -1, 0.03], LeftLeg: [0, -1, -0.04], RightLeg: [0, -1, -0.04], LeftArm: [0.2, -0.8, 0.55], LeftForeArm: [0, -0.6, 0.8], RightArm: [-0.2, -0.8, 0.55], RightForeArm: [0, -0.6, 0.8] });
POSES.shooter = hold(-0.44, { Hips: [0, 0.94, 0.34], Spine: [0, 0.86, 0.5], Spine2: [0, 0.84, 0.54], Neck: [0, 0.86, 0.5], LeftUpLeg: [0.24, -0.16, 0.95], LeftLeg: [0, -0.98, -0.18], LeftFoot: [0, -0.3, 1], RightUpLeg: [-0.26, -0.78, 0.56], RightLeg: [-0.02, -0.2, -0.98], RightFoot: [0, -0.8, -0.5], LeftArm: [0.25, -0.75, 0.6], LeftForeArm: [-0.4, -0.35, 0.85], RightArm: [-0.25, -0.7, 0.65], RightForeArm: [0.05, 0, 1] });
POSES.drinkup = { dur: 1, upper: 1, frames: [0, 1].map((t) => ({ t, d: { RightArm: [-0.3, -0.4, 0.86], RightForeArm: [0.3, 0.6, 0.7], Neck: [0, 1, -0.02] } })) }; UPPER_POSES.add('drinkup');

// ---------------- an arm that ends where you want it ----------------
const a = V(), b = V(), h = V(), t = V(), u = V(), w = V(), ax = V(), q = new THREE.Quaternion(), pq = new THREE.Quaternion();
const turn = (c, bone, by) => { if (!c._base.has(bone)) c._base.set(bone, bone.quaternion.clone()); bone.parent.getWorldQuaternion(pq); bone.quaternion.premultiply(pq.clone().invert().multiply(by).multiply(pq)); bone.updateMatrixWorld(true); };
// puts the wrist of `side` at (x, y, z), or as near as the arm goes; the elbow hangs down and a little out
export { turn };
const FINGERS = [['Middle1', 1.05], ['Middle2', 1.25], ['Index1', 0.95], ['Index2', 1.15]], ZA = V(0, 0, 1);
const curl = (c, side, k) => { for (const [n, a2] of FINGERS) { const f = c.bones[side + 'Hand' + n]; if (!f || c._base.has(f)) continue; c._base.set(f, f.quaternion.clone()); f.quaternion.multiply(q.setFromAxisAngle(ZA, (side === 'Left' ? 1 : -1) * a2 * k)); } };
// (curled: how far the fingers close, 0 to 1)
export function reach(c, side, x, y, z, k = 1, curled = 0) {
  const B = c.bones, U = B[side + 'Arm'], F = B[side + 'ForeArm'], H = B[side + 'Hand']; if (!U || !F || !H || k <= 0) return; if (curled) curl(c, side, curled);
  c.root.updateMatrixWorld(true); U.getWorldPosition(a); F.getWorldPosition(b); H.getWorldPosition(h); t.set(x, y, z); if (k < 1) t.lerpVectors(h, t, k);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(h), d = clamp(a.distanceTo(t), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.995);
  u.subVectors(a, b).normalize(); w.subVectors(h, b).normalize(); ax.crossVectors(u, w); if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0).applyQuaternion(c.root.quaternion); ax.normalize();
  turn(c, F, q.setFromAxisAngle(ax, Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1)) - Math.acos(clamp(u.dot(w), -1, 1)))); H.getWorldPosition(h);
  u.subVectors(h, a).normalize(); w.subVectors(t, a).normalize(); turn(c, U, q.setFromUnitVectors(u, w));
  // swing the elbow round the line from shoulder to hand until it points down and out
  F.getWorldPosition(b); u.subVectors(b, a); u.addScaledVector(w, -u.dot(w)); const s = side === 'Left' ? 0.35 : -0.35, r = c.root.rotation.y; ax.set(Math.cos(r) * s, -1, -Math.sin(r) * s); ax.addScaledVector(w, -ax.dot(w));
  if (u.lengthSq() > 1e-5 && ax.lengthSq() > 1e-5) turn(c, U, q.setFromUnitVectors(u.normalize(), ax.normalize()));
}
// lay a hand flat, palm down, the fingers pointing along heading `hd` and dipping by `dip`
const fy = V(), fz = V(), fx = V(), qh = new THREE.Quaternion(), mb = new THREE.Matrix4();
export function palm(c, side, hd, dip = 0.15) {
  const H = c.bones[side + 'Hand'], m = c.bones[side + 'HandMiddle1']?.position, i = c.bones[side + 'HandIndex1']?.position; if (!m || !i) return; if (!c._base.has(H)) c._base.set(H, H.quaternion.clone());
  fy.copy(m).normalize(); fz.subVectors(m, i); fz.addScaledVector(fy, -fz.dot(fy)).normalize(); fx.crossVectors(fy, fz); qh.setFromRotationMatrix(mb.makeBasis(fx, fy, fz)).invert();
  const s = side === 'Left' ? 1 : -1; fy.set(Math.sin(hd), -dip, Math.cos(hd)).normalize(); fz.set(Math.cos(hd) * s, 0, -Math.sin(hd) * s); fx.crossVectors(fy, fz).normalize(); fz.crossVectors(fx, fy); q.setFromRotationMatrix(mb.makeBasis(fx, fy, fz)).multiply(qh); H.parent.getWorldQuaternion(pq); H.quaternion.copy(pq.invert().multiply(q)); H.updateMatrixWorld(true);
}
export const handAt = (c, side, out) => c.bones[side + 'Hand'].getWorldPosition(out);

// ---------------- printed things: one picture each for the cards, the balls and the dice, made the first time they are needed ----------------
const canvas = (W, H, draw, o = {}) => { const c = document.createElement('canvas'); c.width = W; c.height = H; draw(c.getContext('2d')); const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; return new THREE.MeshStandardMaterial({ map: x, roughness: 0.55, ...o }); };
const FONT = '"Saira Condensed", sans-serif', kept = {};
const once = (k, f) => (kept[k] ||= f());
const SUIT = ['♠', '♥', '♦', '♣'], RANK = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const cardName = (c) => RANK[c % 13 + 1];
const CW = 72, CH = 102; // 13 across, 4 suits and a row for the back
const cardMat = () => once('cards', () => canvas(1024, 512, (g) => {
  g.fillStyle = '#f7f4ec'; g.fillRect(0, 0, 1024, 512); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 52; i++) {
    const x = (i % 13) * CW, y = Math.floor(i / 13) * CH, s = Math.floor(i / 13), n = i % 13 + 1; g.fillStyle = s === 1 || s === 2 ? '#b3201c' : '#16181c';
    const corner = () => { g.font = `700 25px ${FONT}`; g.fillText(RANK[n], x + 13, y + 17); g.font = '17px serif'; g.fillText(SUIT[s], x + 13, y + 36); };
    corner(); g.save(); g.translate(2 * x + CW, 2 * y + CH); g.rotate(Math.PI); corner(); g.restore();
    if (n > 10) { g.strokeStyle = g.fillStyle; g.lineWidth = 1.5; g.strokeRect(x + 24, y + 12, CW - 48, CH - 24); g.font = `700 38px ${FONT}`; g.fillText(RANK[n], x + CW / 2, y + CH / 2 - 8); g.font = '22px serif'; g.fillText(SUIT[s], x + CW / 2, y + CH / 2 + 22); }
    else { g.font = n === 1 ? '46px serif' : `${n > 6 ? 17 : 21}px serif`; const cols = n < 4 ? 1 : 2, m = n === 1 ? 1 : n; for (let k = 0; k < m; k++) { const mid = cols === 2 && n % 2 && k === m - 1, rows = cols === 1 ? n : Math.floor(n / 2), r = cols === 1 ? k : mid ? (rows - 1) / 2 : k >> 1; g.fillText(SUIT[s], x + CW / 2 + (cols === 1 || mid ? 0 : k % 2 ? 11 : -11), y + CH / 2 + (rows > 1 ? (r / (rows - 1) - 0.5) * 66 : 0) + (mid && rows % 2 ? 9 : 0)); } }
  }
  const y = 4 * CH; g.fillStyle = '#7b1f22'; g.fillRect(5, y + 5, CW - 10, CH - 10); g.strokeStyle = '#d8b9a0'; g.lineWidth = 1; for (let k = 0; k < 8; k++) for (let j = 0; j < 12; j++) { const cx = 11 + k * 7.2, cy = y + 11 + j * 7.3; g.beginPath(); g.moveTo(cx, cy - 3); g.lineTo(cx + 3, cy); g.lineTo(cx, cy + 3); g.lineTo(cx - 3, cy); g.closePath(); g.stroke(); }
}, { roughness: 0.45 }));
const cardGeo = {};
// a card lying flat, face up; turn it half over about its long side to hide it
export function makeCard(c) {
  const geo = (cardGeo[c] ||= (() => { const W = 0.076, H = 0.107, y = 0.0006, uv = (i, j) => [[i * CW, j * CH], [(i + 1) * CW, j * CH], [(i + 1) * CW, (j + 1) * CH], [i * CW, (j + 1) * CH]].map(([x, z]) => [x / 1024, 1 - z / 512]), f = uv(c % 13, Math.floor(c / 13)), k = uv(0, 4);
    const P = [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]], g = new THREE.BufferGeometry(), p = [], n = [], q2 = [];
    for (const i of [0, 3, 2, 0, 2, 1]) { p.push(P[i][0], y, P[i][1]); n.push(0, 1, 0); q2.push(...f[i]); } for (const i of [0, 1, 2, 0, 2, 3]) { p.push(P[i][0], -y, P[i][1]); n.push(0, -1, 0); q2.push(...k[i]); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q2, 2)); return g; })());
  return new THREE.Mesh(geo, cardMat());
}
const BALLC = ['#f4efe2', '#e8b820', '#1f3f9a', '#c0241c', '#4a2a7a', '#d9641c', '#1c6b3a', '#6e1a22', '#15161a'];
const ballMat = () => once('balls', () => canvas(1024, 512, (g) => {
  g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 16; i++) { const x = (i % 4) * 256, y = (i >> 2) * 128, col = BALLC[i > 8 ? i - 8 : i]; g.fillStyle = i > 8 ? BALLC[0] : col; g.fillRect(x, y, 256, 128); if (i > 8) { g.fillStyle = col; g.fillRect(x, y + 36, 256, 56); }
    if (i) for (const k of [64, 192]) { g.fillStyle = '#f4efe2'; g.beginPath(); g.ellipse(x + k, y + 64, 19, 19, 0, 0, 7); g.fill(); g.fillStyle = '#15161a'; g.font = `700 26px ${FONT}`; g.fillText(i, x + k, y + 66); } else { g.fillStyle = '#c0241c'; for (const k of [64, 192]) { g.beginPath(); g.arc(x + k, y + 64, 5, 0, 7); g.fill(); } } }
}, { roughness: 0.12, envMapIntensity: 0.9 }));
export function makeBall(i, r) { const g = new THREE.SphereGeometry(r, 20, 14), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + clamp(uv.getX(k), 0.004, 0.996)) / 4, 1 - ((i >> 2) + 1 - clamp(uv.getY(k), 0.01, 0.99)) / 4); return new THREE.Mesh(g, ballMat()); }
export const DIE = 0.032, NORMAL = { 1: [1, 0, 0], 6: [-1, 0, 0], 2: [0, 1, 0], 5: [0, -1, 0], 3: [0, 0, 1], 4: [0, 0, -1] };
const PIPS = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [2, 0], [2, 2], [1, 1]], 6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]] };
export function makeDie() {
  const mat = once('dice', () => canvas(384, 64, (g) => { [1, 6, 2, 5, 3, 4].forEach((n, i) => { g.fillStyle = '#b3201c'; g.fillRect(i * 64, 0, 64, 64); g.fillStyle = '#f6f1e6'; for (const [x, y] of PIPS[n]) { g.beginPath(); g.arc(i * 64 + 15 + x * 17, 15 + y * 17, 6.5, 0, 7); g.fill(); } }); }, { roughness: 0.3 })); mat.emissiveMap = mat.map; mat.emissive.set(0x5a5a5a); // readable under a street light
  const geo = once('dieGeo', () => { const g = new THREE.BoxGeometry(DIE, DIE, DIE), uv = g.attributes.uv; for (let i = 0; i < 24; i++) uv.setX(i, (Math.floor(i / 4) + uv.getX(i)) / 6); return g; }); return new THREE.Mesh(geo, mat);
}
// a few painted parts merged into one mesh
export const part = (fn, mat = 'vc') => { const B = new Builder(); fn(B); return new THREE.Mesh(B.merge(B.parts.p), MAT[mat]); };
export const makeCue = () => part((B) => { const seg = (r0, r1, z0, z1, c) => B.add('p', new THREE.CylinderGeometry(r1, r0, z1 - z0, 10), c, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, (z0 + z1) / 2] }); seg(0.006, 0.006, 0, 0.012, '#3a6ea5'); seg(0.006, 0.0062, 0.012, 0.035, '#efe9da'); seg(0.0062, 0.0105, 0.035, 0.85, '#c99b5f'); seg(0.0105, 0.0112, 0.85, 0.88, '#e8e0cc'); seg(0.0112, 0.014, 0.88, 1.42, '#2a1712'); seg(0.0145, 0.0145, 1.42, 1.45, '#111'); }, 'metal');
export const makeDart = (c = '#b3201c') => part((B) => { const seg = (r0, r1, z0, z1, k) => B.add('p', new THREE.CylinderGeometry(r1, r0, z1 - z0, 7), k, { rot: [Math.PI / 2, 0, 0], pos: [0, 0, (z0 + z1) / 2] }); seg(0.0006, 0.0014, 0, 0.03, '#c9ccd0'); seg(0.003, 0.0036, 0.03, 0.08, '#b5a27a'); seg(0.0022, 0.002, 0.08, 0.125, '#1c1d20'); for (const r of [0, Math.PI / 2]) B.box('p', 0.0008, 0.038, 0.04, c, 0, 0, 0.145, 0, { rz: r + 0.78 }); });

// ---------------- the frame a game runs in ----------------
export class Game {
  constructor(F, kind) { this.F = F; this.g = F.g; this.kind = kind; this.P = this.g.player; this.ped = this.P.ped; this.lead = this.P.active; this.phase = 'bet'; this.t = 0; this.bi = F.lastBet ?? 0; this.cam = { p: V(), l: V(), fov: 45, on: false }; this.who = []; this.home = null; this.hp = this.P.health; this.fast = 0; }
  begin() { if (!this.g.interact.begin(this)) return false; const P = this.P; P.endGesture(); P.setWeapon('fists'); P.control = true; this.ped.speed = 0; document.getElementById('hud').classList.add('at-table'); this.F.cur = this; for (const p of this.who) { p.state = 'script'; p.scriptAnim = 'idle'; p.scriptSpeed = 0; } return true; }
  go(phase) { this.phase = phase; this.t = 0; }
  // keys count only when nothing else is using them
  get live() { const g = this.g; return !(g.phone?.open || g.ui.blocking || g._fade); }
  hit(...k) { return this.live && this.g.input.hit(...k); }
  down(...k) { return this.live && this.g.input.down(...k); }
  act2() { return this.hit('KeyE') || this.live && this.g.input.mouse.lP; }
  axis(neg, pos) { return (this.down(...pos) ? 1 : 0) - (this.down(...neg) ? 1 : 0); }
  keys(...rows) { const st = this.F.st.stake; if (this.quitT > 0 && st) rows = [['X', `Walk away and lose ${fmtMoney(st)}`]]; this.g.hud.prompt(rows.filter(Boolean).map(([k, v]) => `<kbd>${k}</kbd>${v}`).join('  ')); }
  say(p, line, sec = 2.6) { if (!p || p.dead) return; this.g.hud.subtitle(`<b>${p.gname}:</b> ${line}`, sec); p.char.say(sec * 0.8); }
  update(dt, time) {
    this.t += dt; this.time = time; const off = this.broken(); if (off) return this.callOff(off);
    const st = this.F.st.stake; this.quitT = Math.max(0, (this.quitT || 0) - dt);
    if (this.hit('KeyX')) { if (st && !(this.quitT > 0)) this.quitT = 4; else { if (st) { this.F.lose(); this.g.toast(`You walked away from <b>${fmtMoney(st)}</b>.`); this.say(this.who[0], R.pick(['Money stays on the table, pal.', 'Quitters pay. House rule.'])); } return this.g.interact.endAct(); } }
    this.step(dt); if (this.g.interact.act === this && !this.posed) this.pose(dt, 'idle'); this.posed = false;
  }
  // something else stopped the game: nobody wins and the money goes back
  broken() {
    const g = this.g, P = this.P; if (g.police.stars > 0) return 'cops'; if (P.active !== this.lead) return 'left'; if (P.vehicle) return 'left'; if (P.health < this.hp - 4) return 'fight'; this.hp = P.health;
    return this.who.some((p) => p.dead || p.removed || p.state !== 'script') ? 'gone' : null;
  }
  callOff(why) { const st = this.F.refund(); this.g.toast((why === 'cops' ? 'Cops. The game broke up.' : 'The game broke up.') + (st ? ` You got your <b>${fmtMoney(st)}</b> back.` : '')); this.g.interact.endAct(); }
  end() { // from endAct: a win, a loss, walking away or dying
    const F = this.F, P = this.P; document.getElementById('hud').classList.remove('at-table'); F.lose(); F.cur = null; this.clean?.(); for (const p of this.who) if (!p.removed) { p.scrub = undefined; p.scriptSpeed = 0; if (p.state === 'script') { p.state = 'crowd'; p.idleAnim = p.restAnim || 'idle'; } }
    if (this.home && !P.dead) { const at = { x: this.home.x, z: this.home.z }; this.g.colliders.resolveCircle(at, 0.35, 1); this.ped.setPos(at.x, at.z, this.home.h ?? this.ped.h); }
    if (!P.dead) { this.ped.char.anim = ''; this.g.camRig.yaw = this.ped.h + Math.PI; this.g.camRig.eye = undefined; }
  }
  // choosing the bet: left and right, then E. Returns true on the frame it is laid down
  betting(verb = 'Bet') {
    const s = this.g.state, most = BETS.filter((n) => n <= s.cash).length - 1; if (most < 0) { this.g.toast('You need at least <b>$10</b> in cash.'); this.g.interact.endAct(); return false; }
    if (this.hit('KeyA', 'ArrowLeft')) this.bi--; if (this.hit('KeyD', 'ArrowRight')) this.bi++; this.bi = clamp(this.bi, 0, most); this.F.lastBet = this.bi;
    this.keys(['A D', `${verb} ${fmtMoney(BETS[this.bi])}`], ['E', 'Play'], ['X', 'Leave']);
    if (this.t > 0.25 && this.hit('KeyE') && this.F.bet(BETS[this.bi])) { this.g.audio.cash(); return true; } return false;
  }
  look(px, py, pz, lx, ly, lz, fov, dt = 0, k = 5) { const c = this.cam; if (!c.on || !dt) { c.p.set(px, py, pz); c.l.set(lx, ly, lz); c.fov = fov; c.on = true; return; } const e = 1 - Math.exp(-k * dt); c.p.lerp(t.set(px, py, pz), e); c.l.lerp(t.set(lx, ly, lz), e); c.fov = damp(c.fov, fov, k, dt); }
  // the player's body. NPCs in a game are posed by the ped code from scriptAnim
  pose(dt, anim, speed = 0) { const p = this.ped; p.char.pose(dt, anim, speed); p.char.root.rotation.y = p.h; p.speed = speed; this.posed = true; }
  anim(p, dt, name, speed = 0) { if (p === this.ped) this.pose(dt, name, speed); else { p.scriptAnim = name; p.scriptSpeed = speed; } }
  face(p, h2, dt, k = 8) { p.h += angDiff(p.h, h2) * (1 - Math.exp(-k * dt)); }
  // walk somewhere and turn to face; true once there. Gives up and settles after a few seconds rather than hang a game on a chair leg
  walk(p, x, z, h2, dt, speed = 1.5) {
    const dx = x - p.pos.x, dz = z - p.pos.z, d = hyp(dx, dz); p.wt = d > 0.06 ? (p.wt || 0) + dt : 0;
    if (d > 0.06) { const v = Math.min(speed, d * 5 + 0.15); if (d < 0.35 || p.wt > 4) { const s = Math.min(1, v * dt / d); p.pos.x += dx * s; p.pos.z += dz * s; if (d > 0.35) p.h += angDiff(p.h, Math.atan2(dx, dz)) * Math.min(1, dt * 8); } else p.move(dt, dx, dz, v); if (d < 0.35) this.face(p, h2, dt); this.anim(p, dt, 'walk', v); return false; }
    this.face(p, h2, dt); this.anim(p, dt, 'idle'); return Math.abs(angDiff(p.h, h2)) < 0.12;
  }
}
