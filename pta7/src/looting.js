// Looting: searching bodies, guns and money on the ground, picking pockets, the pawn shop, and a few things stashed around town.
import * as THREE from 'three';
import { POSES, UPPER_POSES, makePistol } from './character.js';
import { WEAPONS } from './player.js';
import { MAT } from './materials.js';
import { Builder, G as K } from './kit.js';
import { heightAt } from './city.js';
import { colliders } from './map.js';
import { R, fmtMoney, clamp, angDiff, hyp } from './util.js';

// ---- poses: down on one knee going through pockets, a quick stoop, a hand in somebody else's pocket
const down1 = { Hips: [0, 0.9, 0.42], Spine: [0, 0.66, 0.75], Spine1: [0, 0.66, 0.75], Spine2: [0, 0.64, 0.77], Neck: [0, 0.78, 0.62], Head: [0, 0.9, 0.42], LeftUpLeg: [0.24, 0.05, 1], LeftLeg: [0.04, -1, -0.12], LeftFoot: [0.1, -0.3, 0.95], RightUpLeg: [-0.14, -0.88, 0.45], RightLeg: [-0.04, -0.2, -0.98], RightFoot: [0, -0.95, -0.3], RightArm: [-0.4, -0.86, 0.3], RightForeArm: [0.1, -0.55, 0.83] };
const pat = (x, y, z, n = 0) => ({ ...down1, LeftArm: [0.12 + x * 0.3, -0.82, 0.56], LeftForeArm: [x, y, z], LeftHand: [x * 0.6, y * 0.8, 0.6], Neck: [n, 0.78, 0.62] });
POSES.search = { dur: 1.65, frames: [{ t: 0, d: {} }, { t: 0.32, hy: -0.46, d: pat(-0.1, -0.8, 0.6) }, { t: 0.5, hy: -0.47, d: pat(-0.42, -0.68, 0.6, -0.1) }, { t: 0.68, hy: -0.46, d: pat(-0.3, -0.86, 0.42, -0.1) }, { t: 0.86, hy: -0.47, d: pat(0.22, -0.74, 0.64, 0.12) }, { t: 1.02, hy: -0.46, d: pat(0.12, -0.88, 0.46, 0.12) }, { t: 1.22, hy: -0.45, d: pat(-0.3, -0.2, 0.9) }, { t: 1.65, d: {} }] };
const stoop = { Hips: [0, 0.8, 0.6], Spine: [0, 0.5, 0.86], Spine2: [0, 0.42, 0.9], Neck: [0, 0.6, 0.8], LeftUpLeg: [0.18, -0.5, 0.85], LeftLeg: [0.03, -0.88, -0.48], RightUpLeg: [-0.16, -0.72, 0.6], RightLeg: [-0.03, -0.72, -0.68], RightArm: [-0.12, -0.96, 0.25], RightForeArm: [0.02, -0.98, 0.2], LeftArm: [0.3, -0.75, 0.55], LeftForeArm: [-0.2, -0.2, 0.95] };
POSES.pickup = { dur: 0.8, frames: [{ t: 0, d: {} }, { t: 0.3, hy: -0.3, d: stoop }, { t: 0.42, hy: -0.3, d: stoop }, { t: 0.8, d: {} }] };
POSES.lift = { dur: 0.95, upper: 1, frames: [{ t: 0, d: {} }, { t: 0.28, d: { RightArm: [-0.12, -0.78, 0.6], RightForeArm: [0.06, -0.22, 0.97], RightHand: [0, -0.4, 0.9], Spine: [0, 0.96, 0.27], Neck: [0.1, 0.96, 0.24] } }, { t: 0.5, d: { RightArm: [-0.14, -0.74, 0.64], RightForeArm: [0.1, -0.34, 0.93], RightHand: [0, -0.6, 0.8], Spine: [0, 0.95, 0.3], Neck: [0.1, 0.95, 0.28] } }, { t: 0.74, d: { RightArm: [-0.42, -0.88, -0.2], RightForeArm: [0.12, -0.72, 0.62], Neck: [-0.15, 0.98, 0.1] } }, { t: 0.95, d: {} }] };
UPPER_POSES.add('lift');

// ---- what people carry. Prices are what the pawn shop pays
const GOODS = { phone: ['a phone', 'phones', 20, 60], watch: ['a watch', 'watches', 40, 150], chain: ['a gold chain', 'gold chains', 60, 200], ring: ['a ring', 'rings', 50, 160], camera: ['a camera', 'cameras', 60, 130] };
const TOUGH = new Set(['Male_Adult_17', 'Male_Adult_18', 'Male_Adult_09']);
const LIFE = 90, FAR = 120, MAX_DROPS = 14, DAY = 24;
// stashes around town: they come back after `days` in the game
const FINDS = [
  { id: 'bridge', kind: 'gun', w: 'pistol', n: 18, x: 713.8, z: -296, h: 0.6, days: 4 },
  { id: 'pier', kind: 'gun', w: 'pistol', n: 12, x: 717, z: 211.2, h: 2.2, days: 4 },
  { id: 'vestOld', kind: 'vest', x: 622, z: -234, h: 0.4, days: 2 },
  { id: 'vestSouth', kind: 'vest', x: 23, z: 674, h: 1.1, days: 2 },
  { id: 'kitPier', kind: 'kit', x: 717, z: -58.8, h: 0.2, days: 1 },
  { id: 'kitSouth', kind: 'kit', x: 180, z: 674, h: 0.8, days: 1 },
  { id: 'kitNorth', kind: 'kit', x: 118, z: -426, h: 0.8, days: 1 },
];
export const POPS_TIP = "Need a piece? Liberty Arms sells 'em new, Passyunk Pawn's got one used. Or take it off somebody who's carrying. Word is there's one stashed under the Ben Franklin.";

export class Looting {
  constructor(g) {
    this.g = g; this.drops = []; this.finds = new Map(); this.tpl = {}; this.job = null; this.findT = 0; this.tipT = 0;
    this.pawn = g.interiors.claim('pawn', 'Passyunk Pawn', 120, 700, (r) => this.shop(r), { sign: { bg: '#2a2417', fg: '#f0d9a0' } });
    g.events.on('pedDeath', (p) => { if (!p.inVehicle && !p.robbed && !p.looted && (p.role === 'civ' || p.role === 'tourist') && R() < 0.35) this.drop({ kind: 'cash', n: R.int(4, 24), x: p.pos.x, y: p.pos.y + 0.7, z: p.pos.z }); });
    // knocked out by hand: they stay down long enough to go through their pockets
    g.events.on('punched', (p) => { if (!p.dead && p.down > 0 && !p.vital && p.role !== 'cop' && p.state !== 'script') p.down = Math.max(p.down, 6); });
    g.events.on('lifeEnd', (kind) => { this.stop(); if (kind === 'BUSTED') this.st.goods = {}; });
  }
  get st() { return this.g.state.looting ??= { goods: {}, taken: {}, clock: 0, tip: 0 }; }

  // ---------- things on the ground ----------
  // one model per kind, copied for each item: copies share geometry and materials, so nothing is left behind when they go
  model(kind, w) {
    const k = w || kind; let T = this.tpl[k]; if (T) return T; let m;
    if (w) m = WEAPONS[w].model?.() || makePistol();
    else {
      const B = new Builder(), box = (...a) => B.box('vc', ...a);
      if (kind === 'cash') for (const [x, z, a, t] of [[0, 0, 0.3, 0], [0.13, 0.1, 1.5, 0.05], [-0.12, 0.08, -0.7, -0.04]]) { const y = 0.004 + Math.abs(t) * 0.8, o = { rz: t }; box(0.156, 0.002, 0.066, '#a9b59a', x, y, z, a, o); box(0.138, 0.0026, 0.05, '#6f8264', x, y, z, a, o); box(0.036, 0.0032, 0.04, '#b9c4aa', x, y, z, a, o); }
      if (kind === 'vest') { const c = '#23262b', c2 = '#2f343b'; box(0.44, 0.045, 0.4, c, 0, 0.03, 0.05); box(0.32, 0.04, 0.2, c, 0, 0.032, -0.2); for (const s of [-1, 1]) { box(0.075, 0.03, 0.24, c2, s * 0.125, 0.045, -0.36, s * 0.12); box(0.1, 0.035, 0.24, c2, s * 0.25, 0.025, 0.1, s * 0.2); } for (const x of [-0.13, 0, 0.13]) { box(0.105, 0.04, 0.13, c2, x, 0.066, 0.13); box(0.1, 0.012, 0.05, '#3a4048', x, 0.09, 0.085); } box(0.24, 0.008, 0.06, '#474e57', 0, 0.056, -0.16); }
      if (kind === 'kit') { box(0.36, 0.13, 0.25, '#b3271f', 0, 0.075, 0); box(0.365, 0.012, 0.255, '#7d1712', 0, 0.085, 0); box(0.13, 0.004, 0.042, '#f2efe8', 0, 0.142, 0); box(0.042, 0.0045, 0.13, '#f2efe8', 0, 0.142, 0); box(0.12, 0.018, 0.02, '#2a2a2c', 0, 0.1, 0.142); for (const s of [-1, 1]) box(0.03, 0.035, 0.01, '#c9ccd0', s * 0.12, 0.088, 0.129); }
      m = B.build(MAT, { shadows: false });
    }
    const roll = w ? Math.PI / 2 : 0; m.position.set(0, 0, 0); m.rotation.set(0, 0, roll); m.updateMatrixWorld(true); // guns lie on their side
    const b = new THREE.Box3().setFromObject(m), mid = b.getCenter(new THREE.Vector3()); return (this.tpl[k] = { m, roll, lift: 0.004 - b.min.y, mid });
  }
  // o: { kind: 'gun' | 'cash', w, n, x, y, z, vx, vz }. It leaves the hand, turns over once and lies where it lands
  drop(o) {
    const T = this.model(o.kind, o.w), m = T.m.clone(); m.rotation.order = 'YXZ'; const a = R() * 6.28, d = { t: 0, vx: Math.sin(a) * 0.9, vz: Math.cos(a) * 0.9, vy: 1.3, h: R() * 6.28, turn: (R() - 0.5) * 9, fall: o.kind === 'gun', ...o, T, m };
    if (d.y === undefined) d.y = heightAt(d.x, d.z); this.g.scene.add(m); this.drops.push(d); this.place(d); while (this.drops.length > MAX_DROPS) this.unDrop(this.drops[0]); return d;
  }
  unDrop(d) { this.g.scene.remove(d.m); d.gone = true; const i = this.drops.indexOf(d); if (i >= 0) this.drops.splice(i, 1); }
  place(d) { d.m.position.set(d.x, d.y + d.T.lift, d.z); d.m.rotation.set(d.lying ? 0 : (d.spin || 0), d.h, d.T.roll); }
  settle(d, dt) {
    d.vy -= 12 * dt; d.y += d.vy * dt; d.h += d.turn * dt; if (d.fall) d.spin = (d.spin || 0) + 7 * dt; const q = { x: d.x + d.vx * dt, z: d.z + d.vz * dt }; if (colliders.resolveCircle(q, 0.14, d.y + 1)) d.vx = d.vz = 0; d.x = q.x; d.z = q.z;
    const gr = heightAt(d.x, d.z); if (d.y <= gr) { d.y = gr; d.spin = 0; if (d.fall && !d.hit) this.g.audio?.clang?.(d.x, d.z, 0.12); const slow = d.hit; d.hit = true; d.vy = slow ? 0 : 0.7; d.vx *= 0.45; d.vz *= 0.45; d.turn *= 0.4; d.fall = false; if (slow) d.lying = true; }
    this.place(d);
  }
  ground(dt) {
    const g = this.g, P = g.player, me = P.pos, on = !P.vehicle && !P.dead;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i], room = d.z > 2000; if (!!g.inside !== room) { if (room) this.unDrop(d); continue; } // the street waits while you're in a building
      if (!d.lying) this.settle(d, dt); d.t += dt; const far = hyp(d.x - me.x, d.z - me.z); if (d.t > LIFE || far > FAR) { this.unDrop(d); continue; }
      if (!on || !d.lying || far > 0.95 || Math.abs(d.y - me.y) > 1) continue;
      if (d.kind === 'cash') { g.state.cash += d.n; g.audio.cash(); g.toast(`Picked up <b>${fmtMoney(d.n)}</b>.`, 2.5); this.unDrop(d); }
      else if (P.owned.has(d.w) && WEAPONS[d.w].clip && !(this.job?.d === d)) { P.give(d.w, d.n); g.audio.play?.('rack', { gain: 0.3 }); g.toast(`${WEAPONS[d.w].name} ammo <b>+${d.n}</b>`, 2.5); this.unDrop(d); }
    }
  }

  // ---------- armed people ----------
  // a gun in the hand falls when its owner does. If nobody takes it they pick it up again as they get to their feet
  armed(p) {
    const g = this.g, cop = p.role === 'cop';
    if (!p.lootSeen) { p.lootSeen = true; if (!p.weapon && !cop && p.pos.z < 2000) { if (p === g.missions.event?.thief) { if (R() < 0.35) p.weapon = 'pistol'; } else if (p.role === 'civ' && !p.keep && !p.vital && p.state !== 'script' && TOUGH.has(p.look.body) && R() < 0.14) { p.weapon = 'pistol'; p.look.tough = true; } } }
    const down = p.dead || p.down > 0 && p.lying;
    if (p.gunDown && !down) { const d = p.gunDown; p.gunDown = null; if (!d.gone && d !== this.job?.d && hyp(d.x - p.pos.x, d.z - p.pos.z) < 3) { this.unDrop(d); p.weapon = d.w; p.char.hold(this.copy(d.w)); } else if (cop) { p.spare = true; p.char.hold(this.copy('pistol')); } } // officers carry a second one
    if (!p.weapon || !WEAPONS[p.weapon]) return;
    if (!down) { if (p.state === 'fight' && !p.char.held) p.char.hold(this.copy(p.weapon)); return; }
    if (p.gunDown || p.spare || !p.char.held || p.inVehicle) return;
    const h = p.char.b.hR.getWorldPosition(this.v ||= new THREE.Vector3()); p.char.hold(null);
    p.gunDown = this.drop({ kind: 'gun', w: p.weapon, n: cop ? R.int(10, 16) : R.int(5, 12), x: h.x, y: Math.max(h.y, p.pos.y + 0.1), z: h.z, vx: (p.kvx || 0) * 0.35 + (R() - 0.5) * 1.6, vz: (p.kvz || 0) * 0.35 + (R() - 0.5) * 1.6 }); if (!cop) p.weapon = null;
  }
  copy(w) { return this.model('gun', w).m.clone(); }

  // ---------- searching ----------
  chest(p, out = {}) { const s = p.fallAnim === 'fall' ? -0.32 : 0.32; out.x = p.pos.x + Math.sin(p.h) * s; out.z = p.pos.z + Math.cos(p.h) * s; return out; }
  body() {
    const g = this.g, me = g.player.ped.pos; let best = null, bd = 1.5;
    for (const l of [g.peds.list, g.police.cops]) for (const p of l) {
      if (p.looted || !(p.dead || p.down > 0.4 && p.lying) || Math.abs(p.pos.x - me.x) > 2.5 || Math.abs(p.pos.z - me.z) > 2.5 || Math.abs(p.pos.y - me.y) > 1) continue;
      if (p.vital || p.inVehicle || !(p.fallT > 0.9)) continue; const c = this.chest(p, this._c ||= {}), d = Math.min(hyp(c.x - me.x, c.z - me.z), hyp(p.pos.x - me.x, p.pos.z - me.z)); if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  pockets(p) {
    const cop = p.role === 'cop' || p.role === 'guard', hard = p.role === 'thug' || p.role === 'thief' || p.look.tough, tour = p.role === 'tourist', add = [], r = R();
    let cash = cop ? R.int(20, 90) : hard ? R.int(35, 180) : tour ? R.int(20, 110) : R() < 0.12 ? 0 : 5 + Math.round(R() * R() * 75); if (p.robbed) cash = 0;
    if (r < (cop ? 0.05 : 0.26)) add.push('phone'); if (R() < 0.11) add.push('watch'); if (hard && R() < 0.25) add.push('chain'); else if (!cop && R() < 0.07) add.push('ring'); if (tour && R() < 0.25) add.push('camera');
    return { cash, goods: add.map((k) => [k, R.int(GOODS[k][2], GOODS[k][3])]), ammo: cop ? R.int(12, 24) : hard || p.weapon || p.gunDown ? R.int(6, 14) : 0, snack: !cop && R() < 0.14 };
  }
  // hand over what they had. Returns the words for it
  take(p, light = false) {
    const g = this.g, P = g.player, s = this.st, L = this.pockets(p), out = []; p.looted = true;
    if (L.cash) { g.state.cash += L.cash; g.audio.cash(); out.push(`<b>${fmtMoney(L.cash)}</b>`); }
    for (const [k, v] of light ? L.goods.slice(0, 1) : L.goods) { const q = s.goods[k] ||= { n: 0, v: 0 }; q.n++; q.v += v; out.push(GOODS[k][0]); }
    if (light) return out;
    const w = p.weapon && !p.gunDown && !p.spare && WEAPONS[p.weapon] ? p.weapon : null; if (w) { p.char.hold(null); if (p.role === 'cop') p.spare = true; else p.weapon = null; }
    const aw = w || p.gunDown?.w || 'pistol'; if (w) { out.push(`a ${WEAPONS[w].name.toLowerCase()}`); P.give(w, L.ammo); } else if (L.ammo && WEAPONS[aw].clip) P.ammo[aw] = (P.ammo[aw] || 0) + L.ammo; if (L.ammo) out.push(`${L.ammo} rounds`);
    if (L.snack && g.features.pockets?.add('pretzel')) out.push('a soft pretzel, still in the bag'); else if (L.snack && P.health < 100) { P.health = Math.min(100, P.health + 15); out.push('half a soft pretzel (you ate it)'); }
    return out;
  }
  search(p) {
    const g = this.g, P = g.player, me = P.ped.pos, c = this.chest(p), nx = Math.cos(p.h), nz = -Math.sin(p.h), side = (me.x - c.x) * nx + (me.z - c.z) * nz < 0 ? -1 : 1; let to = null; // kneel beside the chest, on the side you came from
    for (const s of [side, -side]) { const q = { x: c.x + nx * s * 0.7, z: c.z + nz * s * 0.7 }; if (!colliders.resolveCircle(q, 0.3, me.y + 1)) { to = q; break; } }
    if (P.vel) P.vel.x = P.vel.z = 0; P.act('walk', 2); this.job = { kind: 'search', p, c, to, t: 0, k: 0, act: P.gesture, ped: P.ped };
  }
  searching(dt) {
    const g = this.g, P = g.player, J = this.job, p = J.p, me = P.ped; if (!p.dead) p.down = Math.max(p.down, 1.35); J.t += dt;
    const face = Math.atan2(J.c.x - me.pos.x, J.c.z - me.pos.z);
    if (!J.k) { // step round to where you can kneel
      const dx = J.to ? J.to.x - me.pos.x : 0, dz = J.to ? J.to.z - me.pos.z : 0, d = hyp(dx, dz), s = Math.min(d, 2.6 * dt); if (d > 0.06 && J.t < 1.1) { const q = { x: me.pos.x + dx / d * s, z: me.pos.z + dz / d * s }; colliders.resolveCircle(q, me.radius, me.pos.y + 1); me.pos.x = q.x; me.pos.z = q.z; me.h += angDiff(me.h, d > 0.3 ? Math.atan2(dx, dz) : face) * Math.min(1, dt * 12); return; }
      J.k = 1; J.t = 0; P.act('search', 9, { scrub: 0 }); J.act = P.gesture;
    }
    me.h += angDiff(me.h, face) * Math.min(1, dt * 12); J.act.scrub = Math.min(1, J.t / 1.65);
    if (J.t > 1.2 && !J.done) {
      J.done = true; const got = this.take(p); g.toast(got.length ? `Found ${got.join(', ')}.` : 'Nothing but lint and a SEPTA transfer.', 4);
      if (p.role !== 'thief' && p.role !== 'thug') g.crime('robbery', 1, p.pos.x, p.pos.z); // it's up to whoever is watching to call it in
    }
    if (J.t >= 1.65) this.stop();
  }
  pick(d, fn) { const P = this.g.player; if (P.vel) P.vel.x = P.vel.z = 0; P.act('pickup', 9, { scrub: 0 }); this.job = { kind: 'pick', d, fn, t: 0, act: P.gesture, ped: P.ped }; }
  picking(dt) { const J = this.job, me = J.ped; J.t += dt; me.h += angDiff(me.h, Math.atan2(J.d.x - me.pos.x, J.d.z - me.pos.z)) * Math.min(1, dt * 12); J.act.scrub = Math.min(1, J.t / 0.8); if (J.t > 0.36 && !J.done) { J.done = true; if (!J.d.gone) J.fn(); } if (J.t >= 0.8) this.stop(); }
  gun(w, n) { const g = this.g, P = g.player, first = P.owned.size === 1; P.give(w, n, first); g.audio.play?.('rack', { gain: 0.4 }); g.toast(`${WEAPONS[w].name}${n ? `, <b>${n}</b> rounds` : ''}.${first && WEAPONS[w].clip ? ' Right mouse to aim, left to shoot.' : ''}`, first ? 6 : 3); }

  // ---------- pockets ----------
  mark() { // somebody calm with their back to you
    const g = this.g, P = g.player, me = P.ped.pos; if (g.police.stars || P.sprinting || !P.onGround) return null;
    return g.peds.nearest(me.x, me.z, 1.25, (p) => (p.state === 'walk' || p.state === 'crowd') && !p.dead && !(p.down > 0) && !(p.stagger > 0) && !p.looted && !p.robbed && !p.bench && !p.staff && !p.vital && !p.baller && p.idleAnim !== 'sit' && (p.role === 'civ' || p.role === 'tourist') && Math.abs(p.pos.y - me.y) < 0.6 && ((me.x - p.pos.x) * Math.sin(p.h) + (me.z - p.pos.z) * Math.cos(p.h)) / (hyp(me.x - p.pos.x, me.z - p.pos.z) + 1e-3) < -0.45);
  }
  odds(p) { const g = this.g, sp = g.player.ped.speed || 0, busy = p.phoneWalk || p.idleAnim === 'phone' || p.idleAnim === 'text' || p.idleAnim === 'photo'; return clamp(0.5 + g.state.skills.stealth / 180 + (busy ? 0.18 : 0) + (sp > 3 ? -0.12 : 0.05) + (g.env.night > 0.5 ? 0.06 : 0) - (p.group ? 0.15 : 0) - (p.role === 'tourist' ? -0.08 : 0), 0.1, 0.95); }
  lift(p) { const P = this.g.player; P.endGesture(); P.control = true; P.setWeapon('fists'); this.job = { kind: 'lift', p, t: 0, ok: R() < this.odds(p), ped: P.ped }; P.ped.char.anim = ''; }
  lifting(dt) {
    const g = this.g, P = g.player, J = this.job, p = J.p, me = P.ped; J.t += dt; if (p.dead || p.removed || p.down > 0) return this.stop();
    if (J.t < 0.55) { const tx = p.pos.x - Math.sin(p.h) * 0.66, tz = p.pos.z - Math.cos(p.h) * 0.66, dx = tx - me.pos.x, dz = tz - me.pos.z, d = hyp(dx, dz) || 1, s = Math.min(d, 3.2 * dt), q = { x: me.pos.x + dx / d * s, z: me.pos.z + dz / d * s }; colliders.resolveCircle(q, me.radius, me.pos.y + 1); me.pos.x = q.x; me.pos.z = q.z; me.pos.y += (heightAt(q.x, q.z) - me.pos.y) * Math.min(1, dt * 12); me.h += angDiff(me.h, Math.atan2(p.pos.x - q.x, p.pos.z - q.z)) * Math.min(1, dt * 14); } // stay on their heels
    me.char.pose(dt, 'lift', 0, { scrub: Math.min(1, J.t / 0.95) }); me.char.root.rotation.y = me.h;
    if (J.t > 0.5 && !J.done) {
      J.done = true;
      if (J.ok) { const got = this.take(p, true); g.skill('stealth', 5); g.toast(got.length ? `Lifted ${got.join(' and ')}.` : 'Empty pockets. Figures.', 3.5); }
      else {
        p.looted = true; p.phoneWalk = false; p.char.setExpression(3); p.char.say(1.8); p.h = Math.atan2(me.pos.x - p.pos.x, me.pos.z - p.pos.z); g.skill('stealth', 1); g.crime('mugging', 1, p.pos.x, p.pos.z);
        const at = P.ped; p.state = 'talk'; p.talkAnim = 'point'; p.t = 2; p.nextTalk = { t: 0.9, anim: 'guard', go: () => p.reactTo(at) }; g.hud.subtitle(`<b>${p.look.female ? 'Woman' : 'Man'}:</b> ${R.pick(['Yo! That\'s my wallet!', 'Get your hand outta my pocket!', 'Hey! Thief! Somebody grab this jawn!'])}`, 2.6);
      }
    }
    if (J.t >= 0.95) this.stop();
  }
  stop() { const J = this.job; if (!J) return; this.job = null; const P = this.g.player; if (J.kind === 'lift') P.control = null; else if (P.gesture === J.act) P.endGesture(); }

  // ---------- stashes ----------
  stashes() {
    const g = this.g, P = g.player.pos, s = this.st; if (g.inside) return;
    for (const f of FINDS) {
      const d = hyp(f.x - P.x, f.z - P.z), m = this.finds.get(f), at = s.taken[f.id], back = at === undefined || s.clock - at > f.days * DAY;
      if (m && (d > 110 || !back)) { g.scene.remove(m); this.finds.delete(f); }
      else if (!m && back && d < 90 && (d > 25 || at === undefined || !g.inView(f.x, 0.3, f.z, 1))) { const T = this.model(f.kind, f.w), q = f.at ||= (() => { const c = { x: f.x, z: f.z }; colliders.resolveCircle(c, 0.35, heightAt(f.x, f.z) + 1); return c; })(), o = T.m.clone(); o.rotation.order = 'YXZ'; o.rotation.set(0, f.h, T.roll); o.position.set(q.x, heightAt(q.x, q.z) + T.lift, q.z); o.updateMatrixWorld(true); o.userData.still = true; g.scene.add(o); this.finds.set(f, o); }
    }
  }
  use(f) {
    const g = this.g, P = g.player, m = this.finds.get(f); if (!m) return; g.scene.remove(m); this.finds.delete(f); this.st.taken[f.id] = this.st.clock;
    if (f.kind === 'gun') this.gun(f.w, f.n); else if (g.features.pockets) g.features.pockets.found(f.kind); else if (f.kind === 'vest') { P.armor = 100; g.toast('Body armor on.', 3); } else { P.health = 100; g.toast('Patched up.', 3); }
  }
  // light catching the metal now and then on whichever loose item is closest
  glint() {
    const g = this.g, P = g.player.pos, k = (g.time % 3.4) / 0.42; let b = null, bd = 24; if (k < 1 && !g.inside) { for (const o of this.finds.values()) { const d = hyp(o.position.x - P.x, o.position.z - P.z); if (d < bd) { bd = d; b = o; } } for (const o of this.drops) if (o.kind === 'gun' && o.lying) { const d = hyp(o.x - P.x, o.z - P.z); if (d < bd) { bd = d; b = o.m; } } }
    if (!b) { if (this.spark) this.spark.visible = false; return; }
    if (!this.spark) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#fff'; for (const a of [0, Math.PI / 2]) { x.save(); x.translate(32, 32); x.rotate(a); x.beginPath(); x.moveTo(-31, 0); x.lineTo(0, -2.4); x.lineTo(31, 0); x.lineTo(0, 2.4); x.fill(); x.restore(); } this.spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); g.scene.add(this.spark); }
    const s = Math.sin(k * Math.PI); this.spark.visible = true; this.spark.position.set(b.position.x, b.position.y + 0.05, b.position.z); this.spark.scale.setScalar(0.06 + 0.16 * s); this.spark.material.opacity = 0.9 * s;
  }

  // ---------- the pawn shop ----------
  worth() { let v = 0; for (const k in this.st.goods) v += this.st.goods[k].v; return v; }
  list() { return Object.entries(this.st.goods).filter(([, q]) => q.n).map(([k, q]) => q.n > 1 ? `${q.n} ${GOODS[k][1]}` : GOODS[k][0]).join(', '); }
  say(...l) { const g = this.g; g.hud.subtitle(`<b>Marv:</b> ${R.pick(l)}`, 3.4); this.clerk?.char.say(2.2); if (this.clerk) this.clerk.sayT = 2.2; }
  shop(r) {
    r.size(8.4, 9, 3.1, { wall: '#8d8168', rail: '#4d3a28', floor: 'wood', floorTint: '#b9a78e', lamp: 'panel', light: [1, 0.93, 0.8], windows: [[2.7, 1.9]], door: -0.8, trim: '#3a2d20', glassDoor: true });
    const w = 4.2, d = 4.5, B = r.B, z = -d + 2.0;
    // the counter is a display case: glass front, watches and rings on felt
    r.counter(-0.3, z, 5.6, 0.7, '#6d5a42', '#3d2c1e'); r.box('glow', 3.6, 0.34, 0.02, '#4a4338', -1.1, 0.56, z + 0.34); r.box('vc', 3.7, 0.03, 0.05, '#2a1f16', -1.1, 0.53, z + 0.35); r.box('vc', 3.7, 0.03, 0.05, '#2a1f16', -1.1, 0.9, z + 0.35);
    for (let i = 0; i < 12; i++) { const x = -2.75 + i * 0.3; if (i % 3 === 2) B.add('gold', new THREE.TorusGeometry(0.035, 0.007, 6, 14), '#e2c070', { pos: [x, 0.66, z + 0.365] }); else { r.cyl('metal', 0.032, 0.032, 0.02, i % 2 ? '#c9ccd2' : '#d9b56a', x, 0.7, z + 0.36, 12); r.box('vc', 0.024, 0.14, 0.008, '#2b1d14', x, 0.64, z + 0.362); } }
    r.register(1.9, z, 0); r.box('vc', 0.34, 0.02, 0.26, '#23482f', 0.5, 1.03, z + 0.05); r.box('metal', 0.19, 0.035, 0.032, '#1c1e21', 0.5, 1.05, z + 0.05, 0.4); // the used pistol on its mat
    // guitars on the back wall
    const guitar = (x, y, c) => { B.add('wood', K.sphere(0.2, 16, 10), c, { pos: [x, y, -d + 0.12], scale: [1, 1, 0.26] }); B.add('wood', K.sphere(0.15, 16, 10), c, { pos: [x, y + 0.24, -d + 0.12], scale: [1, 1, 0.33] }); B.add('vc', K.cyl(0.05, 0.05, 0.02, 16), '#17120e', { pos: [x, y + 0.1, -d + 0.172], rot: [Math.PI / 2, 0, 0] }); r.box('wood', 0.05, 0.62, 0.035, '#2c1d12', x, y + 0.3, -d + 0.15); r.box('wood', 0.09, 0.15, 0.03, '#2c1d12', x, y + 0.9, -d + 0.14); r.box('vc', 0.14, 0.025, 0.03, '#17120e', x, y - 0.09, -d + 0.17); };
    ['#a8642c', '#6e2118', '#c99a52', '#2a2320', '#8a4a22'].forEach((c, i) => guitar(-3.4 + i * 0.62, 1.55, c));
    // televisions and stereos, shelves, an amp and a bike nobody came back for
    r.shelf(w - 0.24, -1.2, -Math.PI / 2, 3.2, { stock: 'none', c: '#4a3a2a', d: 0.46 }); for (let i = 0; i < 9; i++) { const zz = -2.35 + (i % 3) * 1.1, y = 0.13 + Math.floor(i / 3) * 0.356, tv = i % 2 === 0; r.box('vc', 0.34, 0.31, tv ? 0.62 : 0.5, tv ? '#1b1c1f' : '#5d5a55', w - 0.24, y, zz); if (tv) r.box('glow', 0.012, 0.23, 0.5, i ? '#1c2228' : '#4a6e86', w - 0.415, y + 0.04, zz); else { for (const s of [-1, 1]) B.add('vc', K.cyl(0.07, 0.07, 0.02, 14), '#191919', { pos: [w - 0.415, y + 0.17, zz + s * 0.15], rot: [0, 0, Math.PI / 2] }); r.box('metal', 0.02, 0.06, 0.12, '#b9bcc2', w - 0.415, y + 0.24, zz); } }
    r.shelf(-w + 0.22, 0.6, Math.PI / 2, 3, { d: 0.38, c: '#4a3a2a', stock: 'books' }); r.shelf(1.4, 1.6, Math.PI / 2, 2, { h: 1.0, d: 0.6, c: '#4a3a2a', stock: 'none' });
    for (const [y, zz, wx, hh, dz, c, trim] of [[0.13, 1.0, 0.3, 0.24, 0.5, '#8c2a20', 1], [0.13, 1.6, 0.34, 0.2, 0.4, '#3a4048', 1], [0.13, 2.2, 0.3, 0.26, 0.46, '#c7a12f', 1], [0.6, 1.05, 0.3, 0.3, 0.42, '#23262a', 0], [0.6, 1.6, 0.36, 0.14, 0.5, '#6e6a62', 0], [0.6, 2.15, 0.34, 0.22, 0.5, '#2c4a5e', 1]]) { r.box(trim ? 'metal' : 'vc', wx, hh, dz, c, 1.4, y, zz); if (trim) { r.box('metal', wx + 0.01, 0.015, dz + 0.01, '#1b1c1e', 1.4, y + hh * 0.66, zz); r.box('vc', 0.03, 0.03, dz * 0.4, '#17181a', 1.4, y + hh, zz); } } // tool boxes, a safe, a tape deck
    r.box('vc', 0.7, 0.6, 0.34, '#1d1d20', 2.6, 0, -d + 0.4); r.box('vc', 0.62, 0.44, 0.02, '#3b3a37', 2.6, 0.05, -d + 0.58); r.solid(2.6, -d + 0.4, 0.7, 0.34, 0.6);
    { const X = w - 0.35, Z = 2.2, wheel = (o) => B.add('vc', new THREE.TorusGeometry(0.31, 0.02, 6, 24), '#17181a', { pos: [X, 0.33, Z + o], rot: [0, Math.PI / 2, 0] }), tube = (y0, z0, y1, z1) => { const l = Math.hypot(y1 - y0, z1 - z0); B.add('metal', K.cyl(0.016, 0.016, l, 8), '#2c5a7a', { pos: [X, (y0 + y1) / 2, Z + (z0 + z1) / 2], rot: [Math.atan2(z1 - z0, y1 - y0), 0, 0] }); }; wheel(-0.52); wheel(0.52); tube(0.33, -0.52, 0.78, -0.22); tube(0.33, -0.52, 0.32, -0.06); tube(0.32, -0.06, 0.86, -0.25); tube(0.78, -0.22, 0.8, 0.34); tube(0.32, -0.06, 0.76, 0.36); tube(0.33, 0.52, 0.94, 0.32); r.box('vc', 0.14, 0.05, 0.25, '#1b1b1d', X, 0.87, Z - 0.26); r.box('metal', 0.46, 0.025, 0.03, '#b9bcc2', X - 0.05, 0.95, Z + 0.32); r.solid(X, Z, 0.4, 1.6, 1); }
    r.sign('Passyunk Pawn', 2.6, 0.42, 1.4, 2.7, -d + 0.03, 0, { bg: '#2a2417', fg: '#f0d9a0' }); r.sign('', 1.3, 0.6, 1.6, 1.85, -d + 0.03, 0, { lines: ['Cash today', 'No questions, no refunds'], bg: '#e9e2d0', fg: '#2a2417', size: 46 });
    this.clerk = r.person('civ', -0.2, z - 0.85, 0, 'idle', { staff: 1, look: { female: false, body: 'Male_Adult_10', tintShirt: '#6b4a2a', tintPants: null } }); this.met = false;
    r.spot(-0.3, z + 1.1, 2.7, () => this.deals());
  }
  deals() {
    const g = this.g, P = g.player, s = g.state, v = this.worth(), o = [], pay = (n, fn) => () => { if (s.cash < n) { this.say('Come back when you got it.', 'This ain\'t a library. Cash.'); return; } s.cash -= n; g.audio.cash(); P.act('give', 0.8); fn(); };
    if (!this.met) { this.met = true; this.say('Whaddya got?', 'Buying or selling? Don\'t lean on the glass.', 'If it plugs in, it works. Mostly.'); }
    if (v > 0) o.push([`Sell everything (${fmtMoney(v)})`, () => { const l = this.list(); s.cash += v; this.st.goods = {}; P.act('give', 0.8); g.audio.cash(); g.toast(`Sold ${l} for <b>${fmtMoney(v)}</b>.`, 4); this.say('I never saw you, you never saw me.', 'Fell off a truck, right? Good enough.', 'Somebody\'s gonna miss this. Not my problem.'); }]);
    if (!P.owned.has('pistol')) o.push(['Used pistol, 24 rounds ($350)', pay(350, () => { P.give('pistol', 24, true); g.toast('Pistol bought. Right mouse to aim, left to shoot.', 6); this.say('One owner. He don\'t need it no more.'); })]);
    else o.push(['Pistol ammo x24 ($70)', pay(70, () => { P.give('pistol', 24); this.say('Don\'t tell me what it\'s for.'); })]);
    return o;
  }

  // ---------- game hooks ----------
  busy() { const P = this.g.player; return P.dead || P.downT > 0 || P.enterT > 0; }
  onFoot() {
    const g = this.g, P = g.player, me = P.ped.pos, O = { first: true, always: true }; if (this.job) return [['', () => {}, O]]; if (this.busy() || P.gesture && !P.gesture.idle) return null; const out = [];
    let gun = null, gd = 1.5; for (const d of this.drops) if (d.kind === 'gun' && d.lying && !P.owned.has(d.w) && Math.abs(d.y - me.y) < 1) { const q = hyp(d.x - me.x, d.z - me.z); if (q < gd) { gd = q; gun = d; } }
    if (gun) out.push([`Pick up ${WEAPONS[gun.w].name.toLowerCase()}`, () => this.pick(gun, () => { this.unDrop(gun); this.gun(gun.w, gun.n); }), O]);
    for (const [f, m] of this.finds) if (hyp(m.position.x - me.x, m.position.z - me.z) < 1.4 && (f.kind !== 'gun' && g.features.pockets?.room4(f.kind) || !(f.kind === 'vest' && P.armor >= 100) && !(f.kind === 'kit' && P.health >= 100))) out.push([f.kind === 'gun' ? `Pick up ${WEAPONS[f.w].name.toLowerCase()}` : f.kind === 'vest' ? P.armor < 100 ? 'Put on body armor' : 'Take the body armor' : P.health < 100 ? 'Use first aid kit' : 'Take the first aid kit', () => this.pick(m.position, () => this.use(f)), O]);
    const b = this.body(); if (b) out.push(['Search', () => this.search(b), O]); if (out.length || g.missions.active || g.inside) return out;
    const p = this.mark(); if (p) out.push(['Talk', () => { const I = g.interact; I.dialogPed = p; p.moreTalk = null; p.prevState = p.state; p.state = 'talk'; p.talkAnim = 'listen'; p.nextTalk = null; p.t = 8; }], ['Pick pocket', () => this.lift(p)]);
    return out;
  }
  update(dt) {
    const g = this.g, P = g.player, s = this.st, h = g.env.hour; if (this.h0 !== undefined) s.clock += ((h - this.h0) % DAY + DAY) % DAY; this.h0 = h;
    for (const p of g.peds.list) this.armed(p); for (const p of g.police.cops) this.armed(p);
    const J = this.job; if (J) { if (P.dead || P.vehicle || J.ped !== P.ped || J.act && P.gesture !== J.act) this.stop(); else { g.hud.prompt(J.kind === 'search' ? 'Searching' : J.kind === 'lift' ? 'Easy does it' : 'Picking it up'); J.kind === 'search' ? this.searching(dt) : J.kind === 'lift' ? this.lifting(dt) : this.picking(dt); } }
    this.ground(dt); if ((this.findT -= dt) <= 0) { this.findT = 0.5; this.stashes(); } this.glint();
    // after the first job Pops texts you about guns
    if (!s.tip && g.state.done.includes('witwiz')) { if (P.owned.size > 1) s.tip = 1; else if (g.missions.active || g.police.stars || P.dead || g._fade) this.tipT = 0; else if ((this.tipT += dt) > 9) { s.tip = 1; g.audio.ui(); g.hud.subtitle(`<b>Pops (text):</b> ${POPS_TIP}`, 10); } }
  }
  icons() { return this.pawn ? [{ x: this.pawn.x, z: this.pawn.z, c: '#d9b56a', t: 'L', label: 'Passyunk Pawn' }] : []; }
  brief() { return [['Getting a gun', 'Liberty Arms on Washington Ave ($600), Passyunk Pawn ($350), or off somebody who\'s carrying.'], ['Stolen goods', 'Search bodies or pick pockets, then sell it all at Passyunk Pawn.']]; }
  stats() { const v = this.worth(); return [['Stolen goods', v ? `${this.list()} (${fmtMoney(v)})` : 'None']]; }
  controls() { return [['E over a body', 'Search it'], ['2 behind somebody', 'Pick their pocket']]; }
}
