// Ambulances and fire trucks that come when they are needed, and the three jobs behind J: paramedic, firefighter, vigilante.
import * as THREE from 'three';
import { POSES, UPPER_POSES } from './character.js';
import { Vehicle, TYPES } from './vehicles.js';
import { WEAPONS } from './player.js';
import { Builder } from './kit.js';
import { heightAt } from './city.js';
import { X_LINES, Z_LINES, colliders, roadHalf, route, streetName, isOnRoad } from './map.js';
import { R, clamp, lerp, angDiff, hyp, fmtMoney } from './util.js';

// ---- poses: chest compressions, a check-over, hands on a rail, a hose held at the hip
const knees = { Hips: [0, 0.93, 0.36], Spine: [0, 0.72, 0.69], Spine1: [0, 0.68, 0.73], Spine2: [0, 0.62, 0.78], Neck: [0, 0.7, 0.71], Head: [0, 0.85, 0.52], LeftUpLeg: [0.2, -0.8, 0.56], LeftLeg: [0.03, -0.16, -0.98], LeftFoot: [0, -0.9, -0.42], RightUpLeg: [-0.2, -0.8, 0.56], RightLeg: [-0.03, -0.16, -0.98], RightFoot: [0, -0.9, -0.42] };
const press = (k) => ({ hy: -0.47 - k * 0.045, d: { ...knees, LeftArm: [-0.2, -0.86, 0.47], LeftForeArm: [-0.24, -0.94, 0.24], LeftHand: [-0.1, -0.8, 0.6], RightArm: [0.2, -0.86, 0.47], RightForeArm: [0.24, -0.94, 0.24], RightHand: [0.1, -0.8, 0.6] } });
const tend = (x, y) => ({ hy: -0.47, d: { ...knees, LeftArm: [0.1, -0.8, 0.6], LeftForeArm: [x, y, 0.6], LeftHand: [x, -0.8, 0.5], RightArm: [-0.12, -0.85, 0.5], RightForeArm: [0.2 + x, -0.75, 0.62], RightHand: [0.1, -0.85, 0.5] } });
const rail = { LeftArm: [0.22, -0.82, 0.52], LeftForeArm: [0, -0.35, 0.94], LeftHand: [0, -0.2, 0.98], RightArm: [-0.22, -0.82, 0.52], RightForeArm: [0, -0.35, 0.94], RightHand: [0, -0.2, 0.98], Spine: [0, 0.97, 0.22] };
const hose = (k) => ({ RightArm: [-0.32, -0.86, 0.1 + k], RightForeArm: [0.12, -0.12, 0.98], RightHand: [0.05, 0, 1], LeftArm: [0.16, -0.6, 0.78], LeftForeArm: [-0.42, 0.02 + k, 0.9], LeftHand: [-0.3, 0, 0.95], Spine: [0, 0.96, 0.26] });
POSES.cpr = { dur: 0.55, frames: [{ t: 0, ...press(0) }, { t: 0.2, ...press(1) }, { t: 0.55, ...press(0) }] };
POSES.tend = { dur: 2.6, frames: [{ t: 0, ...tend(-0.1, -0.7) }, { t: 0.7, ...tend(-0.45, -0.5) }, { t: 1.5, ...tend(0.2, -0.6) }, { t: 2.6, ...tend(-0.1, -0.7) }] };
POSES.railpush = { dur: 1, upper: 1, frames: [0, 1].map((t) => ({ t, d: rail })) };
POSES.hosing = { dur: 0.5, upper: 1, frames: [{ t: 0, d: hose(0) }, { t: 0.25, d: hose(0.05) }, { t: 0.5, d: hose(0) }] };
UPPER_POSES.add('railpush'); UPPER_POSES.add('hosing');
TYPES.police.job = 'Vigilante';

const MEDICS = [{ cast: 'medic', female: true, seed: 12 }, { cast: 'guard', female: false, seed: 40 }], NAVY = { tintShirt: '#22324f', tintPants: '#1c2433' };
const TURNOUT = { cast: 'worker', female: false, tintShirt: '#a98f58', tintPants: '#a98f58' };
const near = (a, b, d) => Math.abs(a.x - b.x) < d && Math.abs(a.z - b.z) < d && hyp(a.x - b.x, a.z - b.z) < d;
const TOWN = { ambulance: { x: 263, z: -105.6, h: -Math.PI / 2 }, firetruck: { x: 250, z: -305.6, h: -Math.PI / 2 } }; // one of each stands at the curb: the hospital, and the engine house block
const JOB = { ambulance: 'medic', firetruck: 'fire', police: 'cop' }, TITLE = { medic: 'Paramedic', fire: 'Firefighter', cop: 'Vigilante' };

// ---------------- a vehicle that follows the middle of the street, past the traffic on either side ----------------
class Run {
  constructor(g, v, pts, o = {}) {
    Object.assign(this, { g, v, top: 17, back: 0, lane: 0, speed: v.speed || 0, s: 0, lat: 0, side: 0, sideT: 0, wait: 0, held: null }, o); this.near = [];
    const P = [pts[0]]; for (const q of pts.slice(1)) if (hyp(q.x - P[P.length - 1].x, q.z - P[P.length - 1].z) > 0.5) P.push(q); const out = [], add = (x, z, cap) => out.push({ x, z, cap });
    add(P[0].x, P[0].z, this.top);
    for (let i = 1; i < P.length - 1; i++) { // round the corners off
      const a = P[i - 1], b = P[i], c = P[i + 1], l1 = hyp(b.x - a.x, b.z - a.z), l2 = hyp(c.x - b.x, c.z - b.z), t = Math.abs(angDiff(Math.atan2(b.x - a.x, b.z - a.z), Math.atan2(c.x - b.x, c.z - b.z)));
      if (t < 0.15) { add(b.x, b.z, this.top); continue; } const k = Math.min(12, l1 * 0.45, l2 * 0.45), p = { x: b.x - (b.x - a.x) / l1 * k, z: b.z - (b.z - a.z) / l1 * k }, q = { x: b.x + (c.x - b.x) / l2 * k, z: b.z + (c.z - b.z) / l2 * k };
      for (let n = 0; n <= 7; n++) { const u = n / 7, w = 1 - u; add(w * w * p.x + 2 * w * u * b.x + u * u * q.x, w * w * p.z + 2 * w * u * b.z + u * u * q.z, Math.min(this.top, t > 2 ? 3 : 7.5)); }
    }
    const e = P[P.length - 1]; if (P.length > 1) add(e.x, e.z, this.top); let L = 0; out.forEach((q, i) => { if (i) L += hyp(q.x - out[i - 1].x, q.z - out[i - 1].z); q.s = L; }); this.len = Math.max(0.1, L - this.back); out[out.length - 1].cap = 0;
    for (let i = out.length - 2; i >= 0; i--) out[i].cap = Math.min(out[i].cap, Math.sqrt(out[i + 1].cap ** 2 + 9 * (out[i + 1].s - out[i].s))); this.pts = out; this.i = 0;
    const f = out[1] || out[0], h = Math.atan2(f.x - out[0].x, f.z - out[0].z); this.lat = clamp((v.x - out[0].x) * -Math.cos(h) + (v.z - out[0].z) * Math.sin(h), -7, 7); if (pts.length > 1 && o.fresh) this.lat = this.lane;
  }
  get left() { return this.len - this.s; }
  at(s, o) { const P = this.pts; while (this.i < P.length - 2 && P[this.i + 1].s < s) this.i++; const a = P[this.i], b = P[this.i + 1] || a, k = b.s > a.s ? clamp((s - a.s) / (b.s - a.s), 0, 1) : 0; o.x = lerp(a.x, b.x, k); o.z = lerp(a.z, b.z, k); o.h = Math.atan2(b.x - a.x, b.z - a.z); o.cap = Math.sqrt(b.cap ** 2 + 9 * Math.max(0, b.s - s)); return o; }
  step(dt) {
    const { g, v } = this, o = this.o ||= {}, fx = Math.sin(v.h), fz = Math.cos(v.h); let want = Math.min(this.top, this.at(this.s, o).cap, Math.sqrt(9 * Math.max(0, this.left)) + 0.3), block = 99, who = null;
    const look = 7 + this.speed * 1.2, W = v.T.W / 2 + 0.35, L = v.T.L / 2;
    for (const q of g.vHash.query(v.x + fx * look * 0.6, v.z + fz * look * 0.6, look, this.near)) { if (q === v) continue; const dx = q.x - v.x, dz = q.z - v.z, a = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx), al = Math.abs(Math.sin(q.h) * fx + Math.cos(q.h) * fz), hl = al * q.T.L / 2 + (1 - al) * q.T.W / 2, hw = al * q.T.W / 2 + (1 - al) * q.T.L / 2; if (a > 0 && a < look + L && s < W + hw && a - L - hl < block) { block = a - L - hl; who = q; this.off = dx * -fz + dz * fx; } }
    for (const q of g.pHash.query(v.x + fx * look * 0.6, v.z + fz * look * 0.6, look, this.near)) { if (q.dead || q.crew === v) continue; const dx = q.pos.x - v.x, dz = q.pos.z - v.z, a = dx * fx + dz * fz, s = Math.abs(dx * fz - dz * fx); if (a > 0 && a < look + L && s < W + 0.5 && a - L < block) { block = a - L; who = q; this.off = dx * -fz + dz * fx; if (!q.isPlayer && q.state === 'walk' && a < 12) q.flee(v); } }
    if (block < 99) want = Math.min(want, Math.max(0, (block - 1.8) * 1.1));
    this.speed = Math.max(0, this.speed + clamp(want - this.speed, -10 * dt, 5 * dt)); this.held = this.speed < 0.6 && block < 6 ? who : null; this.wait = this.held ? this.wait + dt : Math.max(0, this.wait - dt * 2);
    if (this.wait > 1.2 && !(this.sideT > 0)) { this.side = this.off > 0 ? -2.9 : 2.9; this.sideT = 5; if (g.time - (this.honk || 0) > 2) { this.honk = g.time; g.audio?.horn(v.x, v.z); } } // squeeze past
    if (this.sideT > 0) { this.sideT -= dt; if (this.wait > 1) this.speed = Math.max(this.speed, block > 0.7 ? 1.4 : 0); }
    this.s = Math.min(this.len, this.s + this.speed * dt); this.at(this.s, o); const latT = this.sideT > 0 ? this.side : this.back && this.left < 34 ? 3.2 * this.edge() : this.lane; this.lat += clamp(latT - this.lat, -1, 1) * Math.min(1, this.speed * 0.3) * 2.4 * dt;
    const ox = v.x, oz = v.z, oh = v.h; v.x = o.x - Math.cos(o.h) * this.lat; v.z = o.z + Math.sin(o.h) * this.lat; const mx = v.x - ox, mz = v.z - oz, m = hyp(mx, mz); if (m > 0.002) v.h += angDiff(v.h, m > 0.03 ? Math.atan2(mx, mz) : o.h) * Math.min(1, dt * 7);
    v.vx = mx / dt; v.vz = mz / dt; if (m > 3) v.vx = v.vz = 0; v.y += (heightAt(v.x, v.z) - v.y) * Math.min(1, dt * 10); v.steer = clamp(angDiff(oh, v.h) / dt * 0.35, -0.5, 0.5); v.wheelSpin += this.speed * dt / (v.T.bus ? 0.486 : 0.36); v.braking = want < this.speed - 0.4 || this.speed < 0.3; v.ax = 0; v.lightsOn = Math.max(g.env.night, v.siren ? 1 : 0);
    return this.left < 0.4;
  }
  edge() { const o = this.o; return Math.abs(Math.sin(o.h)) > 0.7 ? (Math.abs(o.z) < 4 ? 1.7 : 1) : Math.abs(o.x) < 4 ? 1.7 : 1; } // Broad and Market have a second lane
}

// ---------------- a tube through a list of points: the hose on the ground and the water in the air ----------------
class Tube {
  constructor(scene, mat, n, sides = 6) {
    this.n = n; this.m = sides; this.p = Array.from({ length: n }, () => new THREE.Vector3()); const g = new THREE.BufferGeometry(), I = []; for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * sides * 3), 3));
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + (j + 1) % sides; I.push(a, b, a + sides, b, b + sides, a + sides); } g.setIndex(I); this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
  }
  draw(rad) {
    const { p, n, m } = this, P = this.mesh.geometry.attributes.position, N = this.mesh.geometry.attributes.normal; let k = 0;
    for (let i = 0; i < n; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z, l = Math.hypot(tx, ty, tz) || 1, hl = hyp(tx, tz) || 1, sx = tz / hl, sz = -tx / hl, uy = hl / l, r = rad(i); // side and up vectors along the way
      for (let j = 0; j < m; j++, k++) { const q = j / m * 6.283, c = Math.cos(q), s = Math.sin(q), nx = sx * c - (ty / l) * (tx / hl) * s, ny = uy * s, nz = sz * c - (ty / l) * (tz / hl) * s; N.setXYZ(k, nx, ny, nz); P.setXYZ(k, p[i].x + nx * r, p[i].y + ny * r, p[i].z + nz * r); } }
    P.needsUpdate = N.needsUpdate = true; this.mesh.visible = true;
  }
  drop() { this.mesh.parent?.remove(this.mesh); this.mesh.geometry.dispose(); }
}
const WATER = new THREE.MeshStandardMaterial({ color: 0xdbe9f0, transparent: true, opacity: 0.5, roughness: 0.15, depthWrite: false }), HOSE = new THREE.MeshStandardMaterial({ color: 0xc9b684, roughness: 0.85 }), KIT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
let gurneyG = null, nozzleG = null;
const gurney = () => {
  if (!gurneyG) { const B = new Builder(), b = (...a) => B.box('a', ...a); b(0.58, 0.1, 1.9, '#26303c', 0, 0.62, 0); b(0.52, 0.03, 1.5, '#e9e8e2', 0, 0.68, -0.1); b(0.44, 0.07, 0.3, '#f4f2ea', 0, 0.71, -0.78); b(0.6, 0.035, 0.08, '#d98a1e', 0, 0.69, 0.1); b(0.6, 0.035, 0.08, '#d98a1e', 0, 0.69, 0.62);
    for (const s of [-1, 1]) { b(0.03, 0.03, 1.95, '#c6cacd', s * 0.31, 0.57, 0); b(0.025, 0.025, 1.1, '#c6cacd', s * 0.31, 0.8, -0.1); for (const z of [-0.6, 0.4]) b(0.02, 0.23, 0.02, '#c6cacd', s * 0.31, 0.69, z); for (const z of [-0.72, 0.72]) { b(0.03, 0.46, 0.03, '#aeb3b7', s * 0.26, 0.33, z, 0, { rx: z > 0 ? 0.15 : -0.15 }); B.add('a', new THREE.CylinderGeometry(0.075, 0.075, 0.04, 12), '#1a1b1c', { pos: [s * 0.27, 0.075, z], rot: [0, 0, Math.PI / 2] }); } b(0.02, 0.02, 0.18, '#c6cacd', s * 0.27, 0.86, -1.04); } b(0.56, 0.025, 0.025, '#c6cacd', 0, 0.9, -1.12); gurneyG = B.merge(B.parts.a); }
  const m = new THREE.Mesh(gurneyG, KIT); m.castShadow = true; return m;
};
const nozzle = () => { if (!nozzleG) { const B = new Builder(), c = (a, b, l, col, z) => B.add('a', new THREE.CylinderGeometry(a, b, l, 12), col, { pos: [0, 0, z], rot: [Math.PI / 2, 0, 0] }); c(0.026, 0.036, 0.22, '#b9372a', 0.18); c(0.036, 0.036, 0.1, '#1d1e20', 0.04); c(0.032, 0.032, 0.3, '#c9b684', -0.15); nozzleG = B.merge(B.parts.a); } return new THREE.Mesh(nozzleG, KIT); };

// the launch direction that lands water of speed v0 on a point
function lob(dx, dy, dz, v0) { const d = Math.max(0.5, hyp(dx, dz)), v2 = v0 * v0, q = v2 * v2 - 9.8 * (9.8 * d * d + 2 * dy * v2), th = q > 0 ? Math.atan((v2 - Math.sqrt(q)) / (9.8 * d)) : 0.75, c = Math.cos(th) * v0; return { x: dx / d * c, y: Math.sin(th) * v0, z: dz / d * c }; }

export class Emergency {
  constructor(g) {
    this.g = g; this.cases = []; this.fires = []; this.calls = { ambulance: null, firetruck: null }; this.cool = { ambulance: 0, firetruck: 0 }; this.base = {}; this.kneeling = []; this.old = []; this.job = null; this.tick = 0; this.enterAt = -99;
    g.events.on('pedDeath', (p) => this.case(p)); g.events.on('takedown', (p) => this.case(p)); g.events.on('pedHurt', (p, d, by, kind) => { if (kind === 'car' || kind === 'shot' || kind === 'boom') this.case(p); });
    g.events.on('enterVehicle', (v) => this.entered(v)); g.events.on('lifeEnd', () => this.tick = 0);
    // working dispatch, your own suspect is fair game: nobody calls it in
    const crime = g.crime, report = g.police.report; g.crime = (type, sev, x, z, direct) => { if (this.covers(type, x, z)) return; crime(type, sev, x, z, direct); };
    g.police.report = (sev, x, z, by) => { if (this.job?.kind === 'cop' && !g.police.stars && sev <= 2 && by && by.role !== 'cop') return; report.call(g.police, sev, x, z, by); };
  }
  get st() { const s = this.g.state.emergency ??= {}; for (const k of ['medic', 'fire', 'cop']) s[k] ??= { best: 0, n: 0, paid: 0 }; return s; }
  covers(type, x, z) { const T = this.job?.kind === 'cop' && this.job.T; if (!T) return false; if (type === 'gunfire') return !this.g.police.stars; const a = T.p?.pos || T.v; return ['shoot', 'murder', 'hitrun', 'crash', 'arson', 'mugging', 'ramcop'].includes(type) && hyp(a.x - x, a.z - z) < 7; }
  say(p, name, lines, t = 2.8) { const g = this.g, at = p?.pos || g.player.pos; if (hyp(at.x - g.player.pos.x, at.z - g.player.pos.z) > 40) return; g.hud.subtitle(`<b>${name}:</b> ${R.pick(lines)}`, t); if (p) p.char.say(1.8); }

  // ---------- who needs help ----------
  case(p) { if (!p || p.isPlayer || p.role === 'cop' || p.role === 'lead' || p.role === 'band' || p.crew || p.vital || p.inVehicle || p.pos.z > 2000 || p.afloat || this.cases.some((c) => c.p === p)) return; this.cases.push({ p, t: this.g.time }); if (this.cases.length > 12) this.cases.shift(); }
  hurt(p) { return p.dead || p.down > 0 && p.lying && (p.out || p.wounded); }
  triage() {
    const g = this.g, P = g.player.pos; this.cases = this.cases.filter((c) => !c.p.removed && !c.done && g.time - c.t < 150 && !(!c.p.dead && g.time - c.t > 2 && !this.hurt(c.p)) && Math.abs(c.p.pos.y) < 1.5 && !c.p.afloat);
    // someone hit that hard stays down until help comes, or until they can manage by themselves
    let n = this.cases.filter((c) => c.p.wounded && c.p.down > 0).length; for (const c of this.cases) { const p = c.p; if (n < 2 && !p.dead && !p.wounded && p.health < 45 && p.down > 0 && p.lying && !p.keep && p.state !== 'script' && !g.missions.active && (p.role === 'civ' || p.role === 'tourist')) { p.wounded = true; p.down = 70; p.callT = -1; n++; } }
    if (this.calls.ambulance || this.cool.ambulance > 0 || g.missions.active || g.police.stars > 3 || this.job?.kind === 'medic') return; let best = null, bd = 95; for (const c of this.cases) { const d = hyp(c.p.pos.x - P.x, c.p.pos.z - P.z); if (g.time - c.t > 6 && d < bd && this.hurt(c.p)) { bd = d; best = c; } }
    if (best) { const C = this.dispatch('ambulance', best.p.pos, 7); if (C) this.take(C, best); else best.t += 6; }
  }
  take(C, c) { C.case = c; C.patient = c.p; c.done = true; C.saved = !c.p.dead || (c.p.role === 'civ' || c.p.role === 'tourist') && !c.p.keep && R() < 0.5; if (!c.p.dead) C.saved = R() < 0.8; if (!c.p.dead) c.p.down = Math.max(c.p.down, 60); C.gur2 = C.lift = C.loaded = false; }

  // ---------- what is burning ----------
  burn(o) { if (this.fires.length > 7) { const i = this.fires.findIndex((f) => !f.job); if (i < 0) return null; this.fires.splice(i, 1); } const f = { hp: 1, t: 110, size: 1, n: 0, y: 0, ...o }; if (!f.v) f.y = heightAt(f.x, f.z); this.fires.push(f); return f; }
  watch() {
    const g = this.g, P = g.player.pos;
    for (const v of g.vehicles) { if (!(Math.abs(v.x - P.x) < 130 && Math.abs(v.z - P.z) < 130) || v.boat || v.T.pedal) continue; if (v.dead && !v.ash && !v.sunk) { v.ash = true; this.burn({ v, x: v.x, z: v.z }); } }
    for (const a of g.features.arsenal?.fires || []) if (!a.seen) { a.seen = true; if (heightAt(a.x, a.z) > -0.5 && a.z < 2000) this.burn({ x: a.x, z: a.z, size: 0.7, t: 70 }); } // what a molotov leaves burning
    if (this.calls.firetruck || this.cool.firetruck > 0 || g.missions.active || g.police.stars > 3 || this.job?.kind === 'fire') return; let best = null, bd = 110; for (const f of this.fires) { const d = hyp(f.x - P.x, f.z - P.z); if (!f.job && !f.skip && d < bd && f.t > 25) { bd = d; best = f; } }
    if (!best) for (const v of g.vehicles) if (v.fireT > 0 && !v.dead && !v.boat && hyp(v.x - P.x, v.z - P.z) < 90) best = v;
    if (best) { const C = this.dispatch('firetruck', best, 12); if (C) C.at = { x: best.x, z: best.z }; else best.skip = true; }
  }
  blaze(dt) {
    const g = this.g, P = g.player, me = P.pos;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; if (f.v) { if (!g.vehicles.includes(f.v) || f.v.sunk) { this.fires.splice(i, 1); continue; } f.x = f.v.x; f.z = f.v.z; f.y = f.v.y; } if (!f.job && (f.t -= dt) < 8) f.hp = Math.min(f.hp, f.t / 8);
      if (f.hp <= 0) { this.fires.splice(i, 1); if (Math.abs(f.x - me.x) < 90) for (let k = 0; k < 5; k++) g.fx.steam(f.x + (R() - 0.5) * 2, f.y + 0.6, f.z + (R() - 0.5) * 2); continue; }
      if (f.hp < 0.97 && !f.job) f.hp = f.wetT > g.time ? f.hp : Math.min(0.97, f.hp + dt * 0.02); const d = hyp(f.x - me.x, f.z - me.z); if (d > 170) continue; const k = f.size * (0.35 + 0.65 * f.hp), L = f.v ? f.v.T.L * 0.36 : 0.9 * f.size; f.n += dt * (d < 60 ? 26 : 12) * k;
      while (f.n > 1) { f.n--; const a = (R() - 0.5) * 2 * L, b = (R() - 0.5) * (f.v ? 1 : 1.6 * f.size), h = f.v ? f.v.h : 0; g.fx.fire(f.x + Math.sin(h) * a + Math.cos(h) * b, f.y + (f.v ? 0.75 : 0.1) + R() * 0.3, f.z + Math.cos(h) * a - Math.sin(h) * b, 0.75 + k * 0.5); if (R() < 0.3) g.fx.smoke(f.x + (R() - 0.5), f.y + 1.6 + k, f.z + (R() - 0.5), 0.9 + k * 0.7, 0.85); }
      if (!P.vehicle && !P.dead && d < (f.v ? 0 : 1.1 * f.size) && Math.abs(P.ped.pos.y - f.y) < 1) { f.bite = (f.bite || 0) - dt; if (f.bite <= 0) { f.bite = 0.5; g.combat.hitPlayer(4, null, 'burn'); } }
    }
  }
  // water landing somewhere: fires go down, people go over
  soak(x, y, z, dt, dx, dz, hard) {
    const g = this.g; for (const f of this.fires) if (hyp(f.x - x, f.z - z) < (f.v ? 3.1 : 2.4)) { f.hp -= dt / (hard ? 4.5 : 7) / Math.max(0.6, f.size); f.wetT = g.time + 3; }
    for (const a of g.features.arsenal?.fires || []) if (hyp(a.x - x, a.z - z) < 3) a.t -= dt * 5;
    for (const v of g.vHash.query(x, z, 4, this._v ||= [])) if (v.fireT > 0 && !v.dead && hyp(v.x - x, v.z - z) < 3.4) { v.soak = (v.soak || 0) + dt; if (v.soak > 0.8) { v.soak = 0; v.fireT = 0; v.health = Math.max(v.health, v.maxHealth * 0.12); } }
    if (hard && y < 2.2) for (const p of g.pHash.query(x, z, 1.5, this._p ||= [])) if (!p.isPlayer && !p.dead && !(p.down > 0) && !p.crew && !p.inVehicle && hyp(p.pos.x - x, p.pos.z - z) < 1.5) { p.down = 2.4; p.stagger = 0; p.knock(dx, dz, 5, 1.2); if (p.role !== 'cop') p.react = () => { p.flee(g.player.pos); g.bark(p, 'angry'); }; else g.crime('ramcop', 1, x, z, true); }
  }
  // draws one jet from a point with a launch velocity and soaks what it lands on
  jet(J, from, V, dt, hard) {
    const g = this.g, T = J.water ||= new Tube(g.scene, WATER, 16, 5), hl = hyp(V.x, V.z) || 1, wall = g.colliders.raycast(from.x, from.z, V.x / hl, V.z / hl, 46, 2.4), gr = heightAt(from.x + V.x, from.z + V.z); let end = 2.6; const tw = wall < 45 ? wall / hl : 9; { const a = -4.9, b = V.y, c = from.y - Math.max(-0.5, gr) - 0.05, q = b * b - 4 * a * c; if (q > 0) end = Math.min(end, (-b - Math.sqrt(q)) / (2 * a)); } end = Math.min(end, tw);
    J.reach = Math.min(end, (J.reach || 0) + dt * 1.6); J.t = (J.t || 0) + dt; const e = J.reach; T.p.forEach((p, i) => { const t = e * i / 15, w = Math.sin(J.t * 31 + i * 1.7) * 0.02 * t; p.set(from.x + V.x * t + w * V.z / hl, from.y + V.y * t - 4.9 * t * t, from.z + V.z * t - w * V.x / hl); }); T.draw((i) => (hard ? 0.05 : 0.034) + i * i * (hard ? 0.0012 : 0.0009));
    const q = T.p[15], n = J.n = Math.min(8, (J.n || 0) + dt * (hard ? 95 : 60)); for (let k = n | 0; k > 0; k--) { J.n--; if (R() < 0.55) { const t = e * (0.15 + R() * 0.85), x = from.x + V.x * t, z = from.z + V.z * t; g.fx.spawn(g.fx.parts, x, from.y + V.y * t - 4.9 * t * t, z, V.x * 0.6 + (R() - 0.5) * 1.4, V.y - 9.8 * t + (R() - 0.5), V.z * 0.6 + (R() - 0.5) * 1.4, 0.35, 0.16 + t * 0.2, 0.7, 0.88, 0.94, 0.97, 0.3, 0.6, 7); } else if (e >= end - 0.02) g.fx.spawn(g.fx.parts, q.x, Math.max(q.y, 0.1), q.z, (R() - 0.5) * 4, 1 + R() * 2.4, (R() - 0.5) * 4, 0.55, 0.3, 1.3, 0.9, 0.94, 0.97, 0.42, 0.8, 8); }
    if (e >= end - 0.02) this.soak(q.x, q.y, q.z, dt, V.x, V.z, hard); if (g.time - (J.snd || 0) > 0.28) { J.snd = g.time; g.audio?.burst?.({ dur: 0.42, freq: 2400, type: 'bandpass', q: 0.4, gain: hard ? 0.09 : 0.05, x: from.x, z: from.z }); }
  }
  dry(J) { if (J?.water) { J.water.mesh.visible = false; J.reach = 0; } }

  // ---------- sending somebody ----------
  // the street next to a point, and the way there from another point
  plan(from, T) {
    const g = this.g, N = g.graph.nodes, best = []; for (const ax of ['x', 'z']) for (const l of ax === 'x' ? X_LINES : Z_LINES) {
      const q = ax === 'x' ? { x: l, z: T.z } : { x: T.x, z: l }, d = ax === 'x' ? Math.abs(l - T.x) : Math.abs(l - T.z); if (d > 26 || !isOnRoad(q.x, q.z)) continue; const c = ax === 'x' ? T.z : T.x, a = Math.floor(c / 100) * 100, A = N.get(ax === 'x' ? l + ',' + a : a + ',' + l), B = N.get(ax === 'x' ? l + ',' + (a + 100) : (a + 100) + ',' + l); if (A && B && A.edges.includes(B)) best.push({ q, d, A, B }); }
    best.sort((a, b) => a.d - b.d); const S = best[0]; if (!S) return null; const r = route(g.graph, from.x, from.z, S.q.x, S.q.z); if (!r.length) return null;
    const e = r[r.length - 1], o = r[r.length - 2]; if (o && (o === S.A && e === S.B || o === S.B && e === S.A)) r.pop(); const out = [from]; for (const n of r) if (hyp(n.x - out[out.length - 1].x, n.z - out[out.length - 1].z) > 4) out.push({ x: n.x, z: n.z }); out.push(S.q); return { pts: out, S: S.q };
  }
  hiddenNode(lo, hi) {
    const g = this.g, P = g.player.pos; let best = null, bs = -1e9; for (let k = 0; k < 40; k++) { const n = R.pick(g.graph.list), d = hyp(n.x - P.x, n.z - P.z); if (d < lo || d > hi || !n.edges.length || g.vehicles.some((v) => hyp(v.x - n.x, v.z - n.z) < 11)) continue; const s = (g.inView(n.x, 1, n.z, 5) ? colliders.segmentBlocked(g.camera.position.x, g.camera.position.z, n.x, n.z, 3) ? 60 : 0 : 90) - d * 0.12 + R() * 15; if (s > bs) { bs = s; best = n; } } return bs > 20 ? best : null;
  }
  dispatch(kind, at, back) {
    const g = this.g; if (g.vehicles.filter((v) => v.type === kind).length > 2) return null; const n = this.hiddenNode(120, 270), W = n && this.plan({ x: n.x, z: n.z }, at); if (!W) return null; let len = 0; for (let i = 1; i < W.pts.length; i++) len += hyp(W.pts[i].x - W.pts[i - 1].x, W.pts[i].z - W.pts[i - 1].z); if (len > 620 || len < 60) return null;
    const v = new Vehicle(kind), a = W.pts[0], b = W.pts[1]; v.place(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z)); v.siren = true; v.locked = false; v.alarm = false; v.mode = 'traffic'; v.keep = true; v.look = this.look(kind, 0); g.addVehicle(v);
    return this.calls[kind] = { kind, v, run: new Run(g, v, W.pts, { back, fresh: true, speed: 12 }), stage: 'drive', t: 0, crew: [], S: W.S, jet: {}, back, n: 0 };
  }
  look(kind, i) { return kind === 'ambulance' ? { ...MEDICS[i], ...NAVY, build: 1, height: 1 } : { ...TURNOUT, seed: 30 + i * 9, build: 1.04, height: 1.01 }; }
  door(v, s) { return { x: v.x + Math.cos(v.h) * s * (v.T.W / 2 + 0.6) + Math.sin(v.h) * (v.T.bus ? v.T.L / 2 - 1.2 : 0.4), z: v.z - Math.sin(v.h) * s * (v.T.W / 2 + 0.6) + Math.cos(v.h) * (v.T.bus ? v.T.L / 2 - 1.2 : 0.4) }; }
  rear(v, d) { return { x: v.x - Math.sin(v.h) * (v.T.L / 2 + d), z: v.z - Math.cos(v.h) * (v.T.L / 2 + d) }; }
  crewOut(C, n = 2) {
    const g = this.g, v = C.v; v.mode = 'parked'; v.vx = v.vz = 0; v.input.brake = 1; v.driverPed = null; v.abandoned = true; v.doorT = 0.8; C.crew = [];
    for (let i = 0; i < n; i++) { const q = this.door(v, i ? -1 : 1); colliders.resolveCircle(q, 0.4); const p = g.peds.spawn(this.look(C.kind, i), q.x, q.z, { role: 'civ', state: 'script', h: v.h }); p.keep = true; p.crew = v; p.hasPhone = false; p.scriptAnim = 'idle'; C.crew.push(p); } g.audio?.door?.(true, v.x, v.z);
  }

  // ---------- small moves, written as scripts that wait with yield ----------
  walk(C, p, x, z, sp) { p.scriptSpeed = sp; p.scriptAnim = this.g.police.walk(p, C.dt, x, z, sp); return hyp(x - p.pos.x, z - p.pos.z); }
  stand(p, anim = 'idle', at) { p.scriptSpeed = 0; p.scriptAnim = anim; if (at) p.h += angDiff(p.h, Math.atan2(at.x - p.pos.x, at.z - p.pos.z)) * 0.2; }
  *go(C, p, to, sp, r = 0.35, max = 16) { let t = 0; for (;;) { const q = to(); if (this.walk(C, p, q.x, q.z, hyp(q.x - p.pos.x, q.z - p.pos.z) < 2.2 ? Math.min(sp, 2) : sp) < r || (t += C.dt) > max) break; yield; } this.stand(p); return t <= max; }
  *hold(C, s, fn) { for (let t = 0; t < s; t += C.dt) { fn?.(t); yield; } }
  chest(q) { const s = q.fallAnim === 'fall' || q.dead && q.fallAnim === 'crumple' ? -0.32 : 0.32; return { x: q.pos.x + Math.sin(q.h) * s, z: q.pos.z + Math.cos(q.h) * s }; }
  beside(q, s, d) { const c = this.chest(q), at = { x: c.x + Math.cos(q.h) * s * d, z: c.z - Math.sin(q.h) * s * d }; colliders.resolveCircle(at, 0.3, q.pos.y + 1); return at; }
  sideFor(q, p) { const c = this.chest(q); return (p.pos.x - c.x) * Math.cos(q.h) - (p.pos.z - c.z) * Math.sin(q.h) > 0 ? 1 : -1; }
  roll(C, p) { const m = C.gur, h = p.h; m.position.set(p.pos.x + Math.sin(h) * 1.42, heightAt(p.pos.x + Math.sin(h) * 1.42, p.pos.z + Math.cos(h) * 1.42), p.pos.z + Math.cos(h) * 1.42); m.rotation.y = h; if (C.aboard) this.ride(C); }
  ride(C) { const q = C.patient, m = C.gur; q.pos.set(m.position.x, m.position.y + 0.58, m.position.z); q.h = m.rotation.y; q.char.pose(C.dt, 'dead'); q.char.root.rotation.y = q.h; }
  *fetch(C, p) { // the gurney out of the back
    const v = C.v, r = this.rear(v, 2.3); yield* this.go(C, p, () => r, 3.4, 0.4); if (v.kit) v.kit.want = 1; this.g.audio?.door?.(true, v.x, v.z); yield* this.hold(C, 0.7, () => this.stand(p, 'tinker', v)); C.gur = gurney(); this.g.scene.add(C.gur); const y = heightAt(r.x, r.z);
    yield* this.hold(C, 0.9, (t) => { this.stand(p, 'railpush', v); const d = lerp(-1.6, 1.05, Math.min(1, t / 0.85)), q = this.rear(v, d); C.gur.position.set(q.x, y + (d < 0.4 ? 0.36 * Math.min(1, (0.4 - d) / 0.6) : 0), q.z); C.gur.rotation.y = v.h; });
  }
  *push(C, p, to, r, max = 22) { let t = 0; for (;;) { const q = to(), d = hyp(q.x - p.pos.x, q.z - p.pos.z); if (d < r || (t += C.dt) > max) break; this.walk(C, p, q.x, q.z, 1.9); if (p.scriptAnim === 'walk') p.scriptAnim = 'railpush'; this.roll(C, p); yield; } this.stand(p, 'railpush'); this.roll(C, p); }
  *lift(C) { // onto the gurney: both arms under, up and across
    const q = C.patient, m = C.gur, c = q.pos.clone(), h0 = q.h; q.looted = true; q.taken = true; q.stagger = 0; q.fallT = 9; q.char.tumble(0); C.aboard = false;
    yield* this.hold(C, 1.1, (t) => { const k = Math.min(1, t / 1), e = k * k * (3 - 2 * k); for (const p of C.crew) if (p.state === 'script' && hyp(p.pos.x - q.pos.x, p.pos.z - q.pos.z) < 2.6) { this.stand(p, 'tinker', q.pos); } q.pos.set(lerp(c.x, m.position.x, e), c.y + Math.sin(k * Math.PI) * 0.25 + 0.58 * e, lerp(c.z, m.position.z, e)); q.h = h0 + angDiff(h0, m.rotation.y) * e; q.char.pose(C.dt, 'dead'); q.char.root.rotation.y = q.h; }); C.aboard = true; this.ride(C);
  }
  *stow(C, p) { // back to the ambulance and in
    const v = C.v, r = this.rear(v, 2.45), far = this.rear(v, 5); if (hyp(far.x - p.pos.x, far.z - p.pos.z) > 1.2 && ((p.pos.x - r.x) * Math.sin(v.h) + (p.pos.z - r.z) * Math.cos(v.h)) > -1) yield* this.push(C, p, () => far, 0.7, 16); if (v.kit) v.kit.want = 1; yield* this.push(C, p, () => r, 0.4);
    yield* this.hold(C, 0.5, () => { p.h += angDiff(p.h, v.h) * Math.min(1, C.dt * 9); this.roll(C, p); }); const x0 = C.gur.position.x, z0 = C.gur.position.z, e = this.rear(v, -1.6), y = heightAt(x0, z0);
    yield* this.hold(C, 1.1, (t) => { const k = Math.min(1, t / 1.05); this.stand(p, 'railpush'); C.gur.position.set(lerp(x0, e.x, k), y + 0.36 * Math.min(1, k * 2.5), lerp(z0, e.z, k)); C.gur.rotation.y = v.h; if (C.aboard) this.ride(C); });
    this.g.scene.remove(C.gur); C.gur = null; if (C.aboard) { C.aboard = false; if (C.keepPatient) C.patient.char.root.visible = false; else if (!C.patient.removed) this.g.peds.remove(C.patient); C.carrying = true; } this.stand(p, 'push'); if (v.kit) v.kit.want = 0; this.g.audio?.door?.(false, v.x, v.z); yield* this.hold(C, 0.5);
  }
  *medicA(C) {
    const p = C.crew[0], q = C.patient, s = this.sideFor(q, p); yield* this.go(C, p, () => this.beside(q, s, 0.62), 4.6, 0.3); if (q.removed) return; this.say(p, 'Medic', q.dead ? ['No pulse. Starting compressions.', 'Come on, stay with me. Come on.', 'I got nothin\'. Get the stretcher!'] : ['Hey, hon, can you hear me? Don\'t move.', 'You\'re okay. You\'re okay. Where\'s it hurt?', 'Philly EMS. Just lay still for me.']);
    const work = C.saved ? 7 + R() * 2 : 7; for (let t = 0; t < 26 && (t < work || !C.ready); t += C.dt) { if (!q.dead && !(q.down > 0)) break; if (!q.dead) q.down = Math.max(q.down, 4); this.stand(p, q.dead ? 'cpr' : 'tend', this.chest(q)); yield; }
    if (C.saved) { this.revive(q); this.stand(p, 'idle', q.pos); yield* this.hold(C, 1.5, () => this.stand(p, 'idle', q.pos)); this.say(p, 'Medic', ['There you go. Easy. You got lucky today.', 'Go see your doctor tomorrow. Promise me.', 'Welcome back. Take it slow, hon.']); C.lift = true; yield* this.hold(C, 1, () => this.stand(p, 'talk', q.pos)); return; }
    this.say(p, 'Medic', ['We gotta take this one in. On three.', 'Load and go, load and go.']); C.lift = true; while (!C.loaded) { if (C.aboard && C.gur) { const m = C.gur, x = m.position.x + Math.cos(m.rotation.y) * 0.85, z = m.position.z - Math.sin(m.rotation.y) * 0.85; if (hyp(x - p.pos.x, z - p.pos.z) > 0.5) this.walk(C, p, x, z, 2); else this.stand(p, 'idle', m.position); } yield; }
  }
  *medicB(C) {
    const p = C.crew[1], q = C.patient; if (!C.gur) yield* this.fetch(C, p); yield* this.push(C, p, () => { const c = this.chest(q), dx = c.x - p.pos.x, dz = c.z - p.pos.z, d = hyp(dx, dz) || 1; return { x: c.x - dx / d * 2.5, z: c.z - dz / d * 2.5 }; }, 0.3); C.ready = true;
    while (!C.lift) { this.stand(p, 'idle', q.pos); yield; } if (!C.saved && !q.removed) { yield* this.lift(C); } C.aboard = !C.saved && !q.removed; yield* this.stow(C, p); C.loaded = true;
  }
  *boardAll(C, i) { const p = C.crew[i]; yield* this.go(C, p, () => this.door(C.v, i ? -1 : 1), 2.4, 0.7, 14); C.v.doorT = 0.6; yield* this.hold(C, 0.3); this.g.peds.remove(p); p.gone = true; }
  revive(q) {
    q.wounded = false; if (q.removed) return; if (q.dead) { q.dead = false; q.health = 55; q.combo = 0; q.char.anim = ''; } q.health = Math.max(q.health, 55); q.out = q.char.out = false; q.lying = true; q.fallT = 9; if (!['fall', 'fallF'].includes(q.fallAnim)) q.fallAnim = 'fall'; q.down = 1.2; q.callT = -1; q.group = null; q.phoneWalk = false; q.bench = null; q.target = null;
    q.react = () => { q.state = 'walk'; q.loop = null; q.walkSpeed = 1; q.char.setExpression(0); q.char.limp(true); }; this.saved = (this.saved || 0) + 1;
  }

  // ---------- fire crew ----------
  *hoseman(C) {
    const g = this.g, p = C.crew[0], v = C.v, pan = () => ({ x: v.x + Math.cos(v.h) * C.sd * 1.3 + Math.sin(v.h) * 1.03, z: v.z - Math.sin(v.h) * C.sd * 1.3 + Math.cos(v.h) * 1.03 }); let f = this.target(C); if (!f) return;
    C.sd = (f.x - v.x) * Math.cos(v.h) - (f.z - v.z) * Math.sin(v.h) > 0 ? 1 : -1; yield* this.go(C, p, () => { const a = pan(); return { x: a.x + Math.cos(v.h) * C.sd * 0.6, z: a.z - Math.sin(v.h) * C.sd * 0.6 }; }, 3.6, 0.5); yield* this.hold(C, 0.8, () => this.stand(p, 'tinker', pan())); p.char.hold(nozzle()); C.hose = new Tube(g.scene, HOSE, 18, 5); C.pan = pan; this.say(p, 'Firefighter', ['Charge the line!', 'Everybody back up! Back it up!', 'Water comin\'!']);
    while ((f = this.target(C))) {
      const at = () => { const dx = p.pos.x - f.x, dz = p.pos.z - f.z, d = hyp(dx, dz) || 1; return { x: f.x + dx / d * 6.8, z: f.z + dz / d * 6.8 }; }; let t = 0; while (hyp(p.pos.x - f.x, p.pos.z - f.z) > 9 && (t += C.dt) < 14) { const q = at(); this.walk(C, p, q.x, q.z, 3); yield; }
      for (t = 0; t < 30 && this.fires.includes(f) || f.fireT > 0 && t < 30; t += C.dt) { if (hyp(p.pos.x - f.x, p.pos.z - f.z) > 12) break; this.stand(p, 'hosing', f); const m = p.char.held; if (t > 0.5 && m) { m.updateWorldMatrix(true, false); const o = this._o ||= new THREE.Vector3(); o.set(0, 0, 0.3).applyMatrix4(m.matrixWorld); const w = Math.sin(t * 1.7) * 0.6; this.jet(C.jet, o, lob(f.x + w - o.x, (f.v || f.T ? 0.8 : 0.15) + (f.y || 0) - o.y, f.z - o.z, 13.5), C.dt); } yield; }
      this.dry(C.jet); if (t >= 30) f.skip = true; yield* this.hold(C, 0.4);
    }
    this.say(p, 'Firefighter', ['Fire\'s out. Nice work.', 'Knocked down. Pack it up, fellas.', 'That\'s out. Somebody call their insurance.']); yield* this.hold(C, 1.4, () => this.stand(p, 'idle')); p.char.hold(null); C.hose.drop(); C.hose = null;
  }
  *pumper(C) { const p = C.crew[1], v = C.v; while (C.sd === undefined) yield; const at = () => ({ x: v.x + Math.cos(v.h) * C.sd * 1.95 + Math.sin(v.h) * 0.75, z: v.z - Math.sin(v.h) * C.sd * 1.95 + Math.cos(v.h) * 0.75 }); yield* this.hold(C, 0.5); yield* this.go(C, p, at, 3, 0.4); while (C.hose || !C.done) { this.stand(p, C.jet.reach ? 'tinker' : 'idle', v); yield; } }
  target(C) { let b = null, bd = 34; for (const f of this.fires) { const d = hyp(f.x - C.v.x, f.z - C.v.z); if (d < bd && !f.skip && !f.job) { bd = d; b = f; } } if (!b) for (const v of this.g.vehicles) if (v.fireT > 0 && !v.dead && hyp(v.x - C.v.x, v.z - C.v.z) < 26) return v; return b; }
  layHose(C) { const p = C.crew[0], T = C.hose, a = C.pan(), m = p.char.held; if (!m) return; m.updateWorldMatrix(true, false); const e = (this._e ||= new THREE.Vector3()).set(0, 0, -0.28).applyMatrix4(m.matrixWorld), n = T.n - 1, l = hyp(e.x - a.x, e.z - a.z), nx = (e.z - a.z) / (l || 1), nz = -(e.x - a.x) / (l || 1); for (let i = 0; i <= n; i++) { const k = i / n, x = lerp(a.x, e.x, k), z = lerp(a.z, e.z, k), w = Math.sin(k * Math.PI * 3) * 0.5 * Math.sin(k * Math.PI), gy = heightAt(x, z) + 0.05; T.p[i].set(x + nx * w, k < 0.12 ? lerp(1.0, gy, Math.sin(k / 0.12 * 1.57)) : k > 0.84 ? lerp(gy, e.y, ((k - 0.84) / 0.16) ** 1.7) : gy, z + nz * w); } T.draw(() => 0.042); }

  // ---------- one call from start to finish ----------
  scare(C, why) {
    const g = this.g, v = C.v; for (const p of C.crew) { if (p.gone || p.removed) continue; p.char.hold(null); p.keep = false; p.crew = null; if (!p.dead && p.state === 'script') { p.state = 'walk'; p.flee(g.player.pos); } } if (why) this.say(C.crew.find((p) => !p.dead && !p.gone), C.kind === 'ambulance' ? 'Medic' : 'Firefighter', why);
    this.letGo(C); this.close(C); this.cool[C.kind] = 70; if (P0(g) !== v) { v.mode = v.dead ? 'wreck' : v.mode === 'player' ? 'player' : 'parked'; } v.keep = P0(g) === v; g.traffic.adopt(v);
  }
  // put down whatever the crew was holding
  letGo(C) { const g = this.g, q = C.patient; this.dry(C.jet); C.jet.water?.drop(); C.jet = {}; C.hose?.drop(); C.hose = null; if (C.gur) { if (C.keepGurney) g.scene.remove(C.gur); else this.old.push(C.gur); C.gur = null; } if (q && !q.removed && (q.taken || C.aboard)) { q.taken = false; q.char.root.visible = true; q.pos.y = heightAt(q.pos.x, q.pos.z); if (!q.dead) q.down = Math.max(q.down, 4); } C.aboard = false; if (C.v.kit?.doors) C.v.kit.want = 0; }
  close(C) { if (this.calls[C.kind] === C) this.calls[C.kind] = null; }
  erase(C) { const g = this.g; this.letGo(C); for (const p of C.crew) if (!p.gone && !p.removed) g.peds.remove(p); if (g.vehicles.includes(C.v) && P0(g) !== C.v) g.removeVehicle(C.v); this.close(C); this.cool[C.kind] = Math.max(this.cool[C.kind], 20); }
  leave(C) { // on to the next corner and away
    const g = this.g, v = C.v, fx = Math.sin(v.h), fz = Math.cos(v.h), ns = Math.abs(fz) > Math.abs(fx), l = Math.round((ns ? v.x : v.z) / 100) * 100, c = ns ? v.z : v.x, d = Math.sign(ns ? fz : fx), a = (d > 0 ? Math.ceil((c + 13) / 100) : Math.floor((c - 13) / 100)) * 100, N = g.graph.nodes; let n = N.get(ns ? l + ',' + a : a + ',' + l), prev = N.get(ns ? l + ',' + (a - d * 100) : (a - d * 100) + ',' + l); if (!n) n = g.graph.list.reduce((p, q) => hyp(q.x - v.x, q.z - v.z) < hyp(p.x - v.x, p.z - v.z) ? q : p);
    const pts = [ns ? { x: l, z: v.z } : { x: v.x, z: l }]; for (let i = 0; i < 7 && n; i++) { pts.push({ x: n.x, z: n.z }); const nx = g.traffic.nextNode(prev || n, n); prev = n; n = nx; } v.mode = 'traffic'; v.abandoned = false; v.siren = !!C.carrying; C.run = new Run(g, v, pts, { top: v.siren ? 15 : 11, lane: v.siren ? 0 : 3.4, speed: 0 }); C.stage = 'leave'; C.t = 0;
  }
  resume(C) { const v = C.v, g = this.g, near = Math.min(...X_LINES.map((l) => Math.abs(l - v.x)), ...Z_LINES.map((l) => Math.abs(l - v.z))); if (v.dead || v.health < v.maxHealth * 0.4 || near > 9) return false; if (C.stage === 'leave') { this.leave(C); return true; } const X = X_LINES.reduce((a, b) => Math.abs(b - v.x) < Math.abs(a - v.x) ? b : a), Z = Z_LINES.reduce((a, b) => Math.abs(b - v.z) < Math.abs(a - v.z) ? b : a), W = this.plan(Math.abs(X - v.x) < Math.abs(Z - v.z) ? { x: X, z: v.z } : { x: v.x, z: Z }, C.kind === 'ambulance' ? C.patient.pos : C.at); if (!W) return false; v.mode = 'traffic'; v.vx = v.vz = 0; C.run = new Run(g, v, W.pts, { back: C.back, speed: 0 }); return true; }
  runCall(C, dt) {
    const g = this.g, P = g.player, v = C.v, me = P.pos; C.t += dt; C.dt = dt; const taken = P.vehicle === v || P.enterTarget === v && P.enterT > 0;
    if (!g.vehicles.includes(v)) return this.erase(C); if (taken) { if (C.stage === 'drive' || C.stage === 'leave') { v.siren = true; C.crew = []; } g.crime('carjack', 1, v.x, v.z); return this.scare(C, ['Yo! That\'s a city vehicle!', 'Are you serious?! People need that!']); }
    const far = hyp(v.x - me.x, v.z - me.z); if (far > 300) return this.erase(C);
    if (C.stage === 'drive' || C.stage === 'leave') {
      if (v.dead) { this.close(C); this.cool[C.kind] = 60; v.keep = false; g.traffic.adopt(v); return; }
      if (v.mode !== 'traffic') { C.hit = (C.hit || 0) + dt; if (C.hit < 1.5) return; C.hit = 0; if (!this.resume(C)) { this.crewOut(C); return this.scare(C, ['We\'re hit! Get outta here!', 'Forget this, I\'m out!']); } return; }
      const end = C.run.step(dt); if (C.stage === 'leave') { if (end || far > 130 && !g.inView(v.x, 1, v.z, 5) || C.t > 90) this.erase(C); return; }
      const q = C.patient; if (C.kind === 'ambulance' ? q.removed || !this.hurt(q) : !this.fires.some((f) => near(f, C.at, 25)) && !g.vehicles.some((o) => (o.fireT > 0 || o.dead && !o.ash) && near(o, C.at, 25))) { const c = C.kind === 'ambulance' && this.cases.find((o) => !o.done && near(o.p.pos, C.S, 22) && this.hurt(o.p)); if (c) this.take(C, c); else return this.leave(C); }
      if (C.run.held && (C.run.held.isPlayer || C.run.held === P.vehicle) && C.run.wait > 9) { this.crewOut(C); return this.scare(C, ['You won\'t move? Fine. Keep the truck, pal.', 'I ain\'t dying for this. Run!']); }
      if (end || C.run.wait > 11 && hyp(v.x - C.S.x, v.z - C.S.z) < 45) { this.crewOut(C); C.stage = 'work'; C.t = 0; C.acts = C.kind === 'ambulance' ? [this.medicA(C), this.medicB(C)] : [this.hoseman(C), this.pumper(C)]; } else if (C.run.wait > 25) this.leave(C); return;
    }
    // out of the vehicle: any trouble and they run for it
    for (const p of C.crew) if (!p.gone && (p.dead || p.removed || p.state !== 'script' || p.down > 0)) return this.scare(C, ['We\'re takin\' hits! Go, go!', 'Officer needed! Somebody\'s attackin\' us!']);
    const f0 = g.fx.flash.position; for (const p of C.crew) if (!p.gone) { if (g.fx.flashT > 0 && near(f0, p.pos, 26) || P.aiming && !P.vehicle && WEAPONS[P.weapon].clip && near(me, p.pos, 11) && Math.abs(angDiff(P.ped.h, Math.atan2(p.pos.x - me.x, p.pos.z - me.z))) < 0.35) return this.scare(C, ['Gun! Gun! Leave it, run!', 'Nope. Not today. Go!']); }
    if (v.dead) return this.scare(C); if (C.t > 95) { this.scare(C); return; }
    let on = false; C.acts.forEach((a, i) => { if (!a) return; if (a.next().done) C.acts[i] = null; else on = true; if (i === 0 && !C.acts[0]) C.done = true; }); if (C.hose) this.layHose(C); if (on) return;
    if (C.stage === 'work') { const c = C.kind === 'ambulance' && C.n < 2 && this.cases.find((o) => !o.done && near(o.p.pos, v, 24) && this.hurt(o.p)); if (c) { C.n++; C.t = 0; C.ready = false; this.take(C, c); C.acts = [this.medicA(C), this.medicB(C)]; return; } C.stage = 'board'; C.acts = C.crew.map((p, i) => this.boardAll(C, i)); }
    else this.leave(C);
  }

  // ---------- driving one yourself ----------
  entered(v) {
    const g = this.g; this.enterAt = g.time; if (!v.T.job) return; if (v.type !== 'police' && !v.taken) { v.taken = true; if (Object.values(this.base).includes(v)) g.crime('carjack', 1, v.x, v.z); }
    if (v.T.police && !v.police) g.toast('Cop car: press <b>J</b> for vigilante dispatch.'); else if (v.type === 'ambulance') g.toast('Ambulance: press <b>J</b> to run calls as a paramedic. <b>H</b> turns the siren on and off.', 6); else if (v.type === 'firetruck') g.toast('Fire truck: press <b>J</b> to take fire calls. Hold <b>left mouse</b> for the water cannon.', 6);
  }
  cannon(dt) {
    const g = this.g, P = g.player, v = P.vehicle, J = this.gun ||= {}, on = v?.type === 'firetruck' && !P.dead && !v.dead, m = g.input.mouse; if (!on) { if (J.water?.mesh.visible) this.dry(J); return; } const k = v.kit.gun, cam = g.camera, d = this._d ||= new THREE.Vector3();
    const o = this._m ||= new THREE.Vector3(); k.updateWorldMatrix(true, false); o.set(0, 0, 0.75).applyMatrix4(k.matrixWorld); if (!(m.l && !P.aiming && !g.ui.blocking && g.input.enabled !== false)) { this.dry(J); k.rotation.x += (0 - k.rotation.x) * Math.min(1, dt * 4); k.rotation.y += angDiff(k.rotation.y, 0) * Math.min(1, dt * 3); return; }
    cam.getWorldDirection(d); const c = cam.position, dist = d.y < -0.02 ? Math.min(48, c.y / -d.y) : 48, w = g.colliders.raycast(c.x, c.z, d.x, d.z, dist, 2.4), back = hyp(v.x - c.x, v.z - c.z), r = clamp(w > back + 2 ? w : dist, back + 5, 48), tx = c.x + d.x * r, tz = c.z + d.z * r, V = lob(tx - o.x, clamp(c.y + d.y * r, 0, 14) - o.y, tz - o.z, 21);
    const yaw = Math.atan2(V.x, V.z) - v.h; k.rotation.y += angDiff(k.rotation.y, yaw) * Math.min(1, dt * 9); k.rotation.x += (-Math.atan2(V.y, hyp(V.x, V.z)) - k.rotation.x) * Math.min(1, dt * 9); const a = v.h + k.rotation.y, h = hyp(V.x, V.z); V.x = Math.sin(a) * h + v.vx; V.z = Math.cos(a) * h + v.vz; this.jet(J, o, V, dt, true);
  }
  start(v) {
    const g = this.g, kind = JOB[v.type]; if (v.dead) return; if (g.police.stars) return g.toast('Lose the cops first. Dispatch won\'t talk to a wanted man.'.replace('man', g.player.active === 'gina' ? 'woman' : 'man'));
    const J = { kind, v, lvl: 1, paid: 0, n: 0, away: 0, stage: 'next', wait: 1.2, crew: [], jet: {}, update: (dt) => this.work(J, dt), end: () => this.finish(J) }; if (!g.interact.begin(J)) return; this.job = J; v.siren = true; v.keep = true; g.big(TITLE[kind], { medic: 'Reach the patients and get them to the hospital in time', fire: 'Reach the fires and put them out in time', cop: 'Hunt them down. An arrest pays more than a body' }[kind], 3); g.toast('Press <b>J</b> again to go off duty.'); g.audio.ui();
  }
  mark(o) { const m = this.g.missions; m.marker = o; this.g.gps.set(o); }
  finish(J) {
    const g = this.g; this.job = null; this.letGo(J); for (const p of J.crew) if (!p.removed) { p.crew = null; p.keep = false; p.state = 'walk'; } for (const q of J.list || []) if (q.p && !q.p.removed) { q.p.vital = false; q.p.taken = false; if (q.in) g.peds.remove(q.p); else { q.p.keep = false; q.p.down = 3; } } for (const f of J.fires || []) { f.job = false; f.t = 40; if (f.v) { f.v.keep = false; g.traffic.adopt(f.v); } }
    if (J.T) this.freeT(J.T); const s = this.st[J.kind]; g.toast(`${TITLE[J.kind]} shift over: <b>${J.n}</b> ${{ medic: 'saved', fire: 'put out', cop: 'caught' }[J.kind]}, <b>${fmtMoney(J.paid)}</b>.`); s.best = Math.max(s.best, J.lvl - 1); if (J.v && J.v !== g.player.vehicle) J.v.siren = false;
  }
  pay(J, amt, what) { const g = this.g; g.state.cash += amt; J.paid += amt; this.st[J.kind].paid += amt; g.audio.cash(); g.toast(`${what} <b>+${fmtMoney(amt)}</b>`); }
  up(J) { J.lvl++; this.st[J.kind].best = Math.max(this.st[J.kind].best, J.lvl - 1); J.stage = 'next'; J.wait = 3; J.clock = null; this.g.hud.timer(null); this.mark(null); this.g.hud.objective('Stand by for the next call.'); this.g.skill('driving', 2); }
  fail(J, why) { const g = this.g; g.big('Shift over', why, 3.2); g.audio.missionFailed(); g.interact.endAct(); }
  // shared by the three jobs: the clock, and what happens when you leave the vehicle
  work(J, dt) {
    const g = this.g, P = g.player, v = J.v; J.dt = dt; if (g.missions.active || g.inside) return g.interact.endAct(); if (v.dead || !g.vehicles.includes(v)) return this.fail(J, 'Your ride is scrap.'); if (P.vehicle === v && g.input.hit('KeyJ')) return g.interact.endAct(); if (J.kind !== 'cop' && g.police.stars > 2) return this.fail(J, 'Dispatch cut you off. The cops want you.');
    const chase = J.kind === 'cop' && J.T?.p && !J.T.p.removed && near(J.T.p.pos, P.pos, 70); if (P.vehicle === v || chase) J.away = 0; else { J.away += dt; const cop = J.kind === 'cop', l = (cop ? 50 : 25) - J.away; if (l <= 0 || hyp(v.x - P.pos.x, v.z - P.pos.z) > (cop ? 300 : 160)) { g.toast('You walked off the job.'); return g.interact.endAct(); } g.hud.prompt(`Get back in the ${J.kind === 'cop' ? 'cruiser' : J.kind === 'fire' ? 'truck' : 'ambulance'}: <b>${Math.ceil(l)}</b>`); }
    if (J.clock != null) { J.clock -= dt; g.hud.timer(Math.max(0, J.clock)); if (J.clock <= 0) return this.fail(J, { medic: 'They didn\'t make it.', fire: 'It burned to the ground.', cop: 'Got away clean.' }[J.kind]); }
    if (J.stage === 'next') { if ((J.wait -= dt) <= 0) this[J.kind + 'Next'](J); return; } this[J.kind](J, dt);
  }

  // ---------- paramedic ----------
  spot(lo, hi) { // open pavement by a street, out of sight
    const g = this.g, P = g.player.pos; for (let k = 0; k < 60; k++) { const n = R.pick(g.graph.list), e = n.edges.length && R.pick(n.edges); if (!e) continue; const t = R.range(0.2, 0.8), ns = e.x === n.x, s = R() < 0.5 ? -1 : 1, o = roadHalf(ns ? 'x' : 'z', ns ? n.x : n.z) + 1.4, q = { x: lerp(n.x, e.x, t) + (ns ? s * o : 0), z: lerp(n.z, e.z, t) + (ns ? 0 : s * o) }, d = hyp(q.x - P.x, q.z - P.z); if (d < lo || d > hi || g.inView(q.x, 1, q.z, 3) && d < 120) continue; const c = { x: q.x, z: q.z }; if (Math.abs(heightAt(q.x, q.z)) > 0.6 || colliders.resolveCircle(c, 1, 1)) continue; const S = this.plan({ x: g.player.pos.x, z: g.player.pos.z }, q); if (S) return q; } return null;
  }
  medicNext(J) {
    const g = this.g, n = Math.min(4, 1 + (J.lvl >> 1)), a = this.spot(110, 260 + J.lvl * 25); if (!a) { J.wait = 1; return; } J.list = [{ at: a }]; for (let k = 0; k < 30 && J.list.length < n; k++) { const b = this.spot(60, 330 + J.lvl * 20); if (b && J.list.every((q) => hyp(q.at.x - b.x, q.at.z - b.z) > 40)) J.list.push({ at: b }); }
    let p0 = J.v, L = 0; for (const q of J.list) { const p = q.p = g.peds.spawn(g.peds.makeLook('civ'), q.at.x, q.at.z, { role: 'civ' }); p.keep = p.vital = p.wounded = true; p.down = 9999; p.health = 30; p.hasPhone = false; p.knock(R() - 0.5, R() - 0.5, 0.5); p.react = null; L += Math.abs(p0.x - q.at.x) + Math.abs(p0.z - q.at.z); p0 = q.at; }
    L += Math.abs(p0.x - 250) + Math.abs(p0.z + 100); J.clock = Math.max(60, L / Math.min(15, 9.5 + J.lvl * 0.5) + 30 * J.list.length); J.stage = 'goto'; const s = `${streetName('x', Math.round(a.x / 100) * 100) || 'Broad St'} and ${streetName('z', Math.round(a.z / 100) * 100)}`; g.hud.subtitle(`<b>Dispatch:</b> ${R.pick(['Medic 14, got one down at', 'Medic 14, respond to', 'Need you quick, Medic 14.'])} ${s}.`, 4);
  }
  medic(J, dt) {
    const g = this.g, v = J.v, wait = J.list.filter((q) => !q.in); for (const q of wait) if (q.p.removed || q.p.dead) return this.fail(J, 'You lost a patient.'); else if (!q.p.taken) q.p.down = 9999;
    if (J.stage === 'goto') {
      if (!wait.length) { J.stage = 'er'; return; } const q = wait.reduce((a, b) => hyp(a.at.x - v.x, a.at.z - v.z) < hyp(b.at.x - v.x, b.at.z - v.z) ? a : b); if (J.to !== q) { J.to = q; this.mark({ x: q.at.x, z: q.at.z }); } g.hud.objective(`Paramedic, call ${J.lvl}. Get to the <b>patient</b>${J.list.length > 1 ? `<small>${J.list.length - wait.length} of ${J.list.length} on board</small>` : ''}`);
      if (near(v, q.at, 13)) { if (v.speed > 1.2) g.hud.prompt('Stop next to the patient'); else { J.stage = 'load'; J.patient = q.p; J.keepPatient = true; J.case = q; v.siren = true; const o = this.door(v, -1); colliders.resolveCircle(o, 0.4); const m = J.pal = g.peds.spawn(this.look('ambulance', 0), o.x, o.z, { role: 'civ', state: 'script', h: v.h }); m.keep = true; m.crew = v; m.vital = true; m.hasPhone = false; J.crew = [m]; J.act = this.pal(J, m, q.p); J.lt = 0; g.hud.objective('Hold still while your partner <b>loads the patient</b>.'); } }
    } else if (J.stage === 'load') {
      J.lt += dt; const m = J.pal; if (m.dead || m.state !== 'script' || m.down > 0) return this.fail(J, 'You lost your partner.'); if (v.speed > 3 && g.player.vehicle === v) { v.input.throttle = 0; g.hud.prompt('Wait for your partner'); }
      if (J.act.next().done || J.lt > 60) { J.case.in = true; J.case.p.char.root.visible = false; J.case.p.inVehicle = v; if (!m.removed) g.peds.remove(m); J.crew = []; J.patient = null; J.to = null; J.stage = 'goto'; }
    } else {
      const e = this.er ||= { x: 250, z: -104 }; if (J.to !== e) { J.to = e; this.mark({ ...e }); g.hud.objective('Get to the <b>hospital</b>.'); g.hud.subtitle(`<b>Partner:</b> ${R.pick(['Pressure\'s dropping. Move it!', 'She\'s holdin\', but not for long.', 'Lights and sirens, let\'s go!']).replace('She', J.list[0].p.look.female ? 'She' : 'He')}`, 3); }
      if (near(v, e, 15)) { if (v.speed > 1.2) g.hud.prompt('Stop at the hospital door'); else { const n = J.list.length, amt = Math.round(n * (110 + J.lvl * 40) + Math.max(0, J.clock) * 1.5); for (const q of J.list) g.peds.remove(q.p); J.list = []; J.n += n; this.st.medic.n += n; v.kit && (v.kit.want = 1, J.shut = 2.5); this.pay(J, amt, n > 1 ? `${n} patients delivered` : 'Patient delivered'); g.hud.subtitle(`<b>Nurse:</b> ${R.pick(['We got it from here. Nice driving.', 'Bay two! Go, go!', 'You took Broad, didn\'t you. Good call.'])}`, 3); this.up(J); } }
    }
  }
  *pal(J, m, q) {
    J.crew = [m]; yield* this.fetch(J, m); yield* this.push(J, m, () => { const c = this.chest(q), dx = c.x - m.pos.x, dz = c.z - m.pos.z, d = hyp(dx, dz) || 1; return { x: c.x - dx / d * 2.4, z: c.z - dz / d * 2.4 }; }, 0.3); const s = this.sideFor(q, m); yield* this.go(J, m, () => this.beside(q, s, 0.62), 2, 0.35, 5); this.say(m, 'Partner', ['Hey, hon. We got you.', 'Breathing. Barely. Let\'s get \'em in.', 'Stay with me, big guy.']); yield* this.hold(J, 1.8, () => this.stand(m, 'tend', this.chest(q)));
    yield* this.lift(J); const g0 = J.gur, b = () => ({ x: g0.position.x - Math.sin(g0.rotation.y) * 1.42, z: g0.position.z - Math.cos(g0.rotation.y) * 1.42 }); yield* this.go(J, m, b, 2, 0.35, 4); yield* this.hold(J, 0.3, () => { m.h += angDiff(m.h, g0.rotation.y) * Math.min(1, J.dt * 12); }); yield* this.stow(J, m); yield* this.go(J, m, () => this.door(J.v, -1), 3, 0.7, 10);
  }

  // ---------- firefighter ----------
  fireNext(J) {
    const g = this.g, n = Math.min(3, 1 + (J.lvl >> 1)); let s = null; for (let k = 0; k < 25 && !s; k++) { const c = g.traffic.curbSpot(J.v.x, J.v.z, 120, 260 + J.lvl * 25); if (c && !(g.inView(c.x, 1, c.z, 4) && hyp(c.x - g.player.pos.x, c.z - g.player.pos.z) < 130) && !colliders.resolveCircle({ x: c.x, z: c.z }, 1.2, 1)) s = c; } if (!s) { J.wait = 1; return; } J.fires = [];
    for (let i = 0; i < n; i++) { const x = s.x + Math.sin(s.h) * i * 7.5, z = s.z + Math.cos(s.h) * i * 7.5; if (i && (g.vehicles.some((o) => hyp(o.x - x, o.z - z) < 6) || !isOnRoad(x, z))) continue; const w = new Vehicle(R.pick(['sedan', 'compact', 'suv', 'pickup', 'van'])); w.place(x, z, s.h); w.dead = w.ash = true; w.mode = 'wreck'; w.health = 0; w.keep = true; w.char(); g.addVehicle(w); const f = this.burn({ v: w, x, z, job: true, size: 1.1 + Math.min(0.5, J.lvl * 0.06) }); if (f) J.fires.push(f); }
    if (J.lvl > 2) { const x = s.x + Math.sin(s.h) * -5 - Math.cos(s.h) * 2.6, z = s.z + Math.cos(s.h) * -5 + Math.sin(s.h) * 2.6; const f = !colliders.resolveCircle({ x, z }, 0.5, 1) && this.burn({ x, z, job: true, size: 1.1 }); if (f) J.fires.push(f); } J.total = J.fires.length;
    J.clock = Math.max(45, (Math.abs(s.x - J.v.x) + Math.abs(s.z - J.v.z)) / Math.min(14, 8.5 + J.lvl * 0.5) + 22 + J.total * 9); J.stage = 'burn'; this.mark({ x: s.x, z: s.z }); g.hud.subtitle(`<b>Dispatch:</b> Engine 34, ${R.pick(['vehicle fire on', 'we got cars burning on', 'working fire,'])} ${Math.abs(Math.sin(s.h)) > 0.7 ? streetName('z', Math.round(s.z / 100) * 100) : streetName('x', Math.round(s.x / 100) * 100)}.`, 4);
  }
  fire(J) {
    const g = this.g, on = J.fires.filter((f) => this.fires.includes(f)), d = on.length ? hyp(on[0].x - J.v.x, on[0].z - J.v.z) : 0; g.hud.objective(d > 45 ? `Firefighter, call ${J.lvl}. Get to the <b>fire</b>.` : `Put the <b>fire${on.length > 1 ? 's' : ''}</b> out.<small>${J.total - on.length} of ${J.total}. Hold left mouse for water</small>`);
    if (on.length) { const m = g.missions.marker; if (m && (m.x !== on[0].x || m.z !== on[0].z)) this.mark({ x: on[0].x, z: on[0].z }); return; } J.n += J.total; this.st.fire.n += J.total; for (const f of J.fires) if (f.v) { f.v.keep = false; g.traffic.adopt(f.v); } J.fires = []; this.pay(J, Math.round(90 + J.total * (60 + J.lvl * 35) + J.clock * 1.5), 'Fire out'); g.hud.subtitle(`<b>Dispatch:</b> ${R.pick(['Copy, fire\'s out. Nice work, 34.', 'Good stop, Engine 34.', 'The neighbors say thanks. Sorta.'])}`, 3); this.up(J);
  }

  // ---------- vigilante ----------
  copNext(J) {
    const g = this.g, P = g.player.pos, foot = J.lvl > 1 && R() < 0.4, look = { ...g.peds.makeLook('civ'), female: false, body: R.pick(['Male_Adult_17', 'Male_Adult_18', 'Male_Adult_09']) }, T = { look, armed: J.lvl > 1 && R() < 0.35 + J.lvl * 0.06, rams: 0, need: Math.min(5, 1 + (J.lvl + 1 >> 1)) };
    if (foot) { const s = this.spot(100, 230); if (!s) { J.wait = 1; return; } J.T = T; this.perp(T, s.x, s.z); T.p.state = 'walk'; }
    else { const n = this.hiddenNode(110, 240); if (!n) { J.wait = 1; return; } const v = T.v = new Vehicle(R.pick(J.lvl > 4 ? ['sports', 'muscle', 'suv'] : ['sedan', 'compact', 'pickup', 'muscle', 'van'])); v.look = look; v.mode = 'traffic'; v.keep = true; v.locked = true; const b = R.pick(n.edges); v.place(n.x, n.z, Math.atan2(b.x - n.x, b.z - n.z)); g.addVehicle(v); T.run = new Run(g, v, this.wander(n, b), { fresh: true, speed: 9, top: 11 }); J.T = T; }
    J.clock = 200; J.stage = 'hunt'; J.follow = { x: P.x, z: P.z }; this.mark(J.follow); g.hud.subtitle(`<b>Dispatch:</b> ${foot ? R.pick(['Suspect on foot, robbery on', 'Guy just stuck up a store near']) : R.pick(['Stolen vehicle, last seen near', 'Hit and run driver heading down'])} ${streetName('x', Math.round((T.p?.pos.x ?? T.v.x) / 100) * 100) || 'Broad St'}.${T.armed ? ' Might be armed.' : ''}`, 4);
  }
  wander(a, b) { const out = [{ x: a.x, z: a.z }]; for (let i = 0; i < 30; i++) { out.push({ x: b.x, z: b.z }); const n = this.g.traffic.nextNode(a, b); a = b; b = n; } return out; }
  perp(T, x, z) { const g = this.g, q = { x, z }; colliders.resolveCircle(q, 0.4, 1); const p = T.p = g.peds.spawn(T.look, q.x, q.z, { role: 'thug', health: 90 }); p.keep = true; p.hasPhone = false; p.looted = false; if (T.armed) p.weapon = 'pistol'; return p; }
  bail(T, why) { const g = this.g, v = T.v, d = this.door(v, 1); v.mode = v.dead ? 'wreck' : 'parked'; v.abandoned = true; v.driverPed = null; v.doorT = 1; v.locked = false; v.keep = false; g.traffic.adopt(v); T.car = v; T.v = T.run = null; this.perp(T, d.x, d.z); T.p.flee(g.player.pos); g.audio?.door?.(true, v.x, v.z); if (why) this.say(T.p, 'Suspect', ['You ain\'t takin\' me in!', 'Screw this, I\'m runnin\'!', 'It ain\'t even my car!']); }
  freeT(T) { const g = this.g; if (T.v) { T.v.keep = false; if (T.v.mode === 'traffic') T.v.mode = 'ai'; T.v.driverPed = null; T.v.abandoned = true; g.traffic.adopt(T.v); } if (T.p && !T.p.removed && !T.done) { T.p.keep = false; T.p.role = 'civ'; } }
  cop(J, dt) {
    const g = this.g, P = g.player, T = J.T, me = P.pos, at = T.p ? T.p.pos : T.v; J.follow.x = at.x; J.follow.z = at.z; const d = hyp(at.x - me.x, at.z - me.z); if (d > 420) return this.fail(J, 'You lost them.');
    if (T.v) {
      const v = T.v; g.hud.objective(`Vigilante, call ${J.lvl}. Stop the <b>${v.T.cls.toLowerCase()}</b>.${d < 60 ? '<small>Ram it or shoot it up</small>' : ''}`); if (v.dead) { return this.caught(J, false); } if (!g.vehicles.includes(v)) { J.T = null; J.stage = 'next'; J.wait = 1; J.clock = null; this.mark(null); return; }
      if (d < 55 && !T.hot) { T.hot = true; g.audio?.squeal?.(); } T.run && (T.run.top = T.hot ? Math.min(23, 14.5 + J.lvl * 0.9) : 11, T.run.lane = T.hot ? 0 : 3.4);
      if (v.mode !== 'traffic') { T.hit = (T.hit || 0) + dt; if (T.hit < 0.1 + dt && P.vehicle && d < 9 && g.time - (T.ramAt || -9) > 1.6) { T.ramAt = g.time; T.rams++; } if (v.fireT > 0 || v.health < v.maxHealth * 0.5 || T.rams >= T.need) { if (v.speed < 4 || T.hit > 2) this.bail(T, true); return; } if (T.hit < 0.75) return; T.hit = 0; const X = X_LINES.reduce((a, b) => Math.abs(b - v.x) < Math.abs(a - v.x) ? b : a), Z = Z_LINES.reduce((a, b) => Math.abs(b - v.z) < Math.abs(a - v.z) ? b : a), ns = Math.abs(X - v.x) < Math.abs(Z - v.z); if (Math.min(Math.abs(X - v.x), Math.abs(Z - v.z)) > 9) return this.bail(T, true);
        const fw = ns ? Math.sign(Math.cos(v.h)) || 1 : Math.sign(Math.sin(v.h)) || 1, c = ns ? v.z : v.x, a = (fw > 0 ? Math.ceil((c + 5) / 100) : Math.floor((c - 5) / 100)) * 100, n = g.graph.nodes.get(ns ? X + ',' + a : a + ',' + Z), m = g.graph.nodes.get(ns ? X + ',' + (a - fw * 100) : (a - fw * 100) + ',' + Z), to = n || m; if (!to) return this.bail(T, true); v.mode = 'traffic'; const w = this.wander(n ? m || to : n || to, to); w[0] = ns ? { x: X, z: v.z } : { x: v.x, z: Z }; T.run = new Run(g, v, w, { speed: 2 }); return; }
      if (T.run.step(dt)) { this.bail(T); return; } if (v.speed < 1.5 && d < 6 && !P.vehicle || T.run.wait > 6 && d < 40) this.bail(T, true); return;
    }
    const p = T.p; if (p.dead) return this.caught(J, false); if (p.removed) { J.T = null; J.stage = 'next'; J.wait = 1; J.clock = null; this.mark(null); return; }
    if (T.cuff) { g.hud.objective('Making the arrest.'); if ((T.cuff -= dt) <= 0) this.caught(J, true); else if (P.dead || P.vehicle) T.cuff = 0; return; }
    g.hud.objective(`Vigilante, call ${J.lvl}. Catch the <b>suspect</b>.${!P.vehicle && d < 30 ? '<small>Get close to arrest. Aiming at them may be enough</small>' : ''}`); if (p.down > 0 || p.stagger > 0) { if (d < 1.9 && !P.vehicle && p.down < 90) this.offer(J, T, p); return; }
    if (p.state === 'handsup') { p.t = Math.max(p.t, 1); T.up = (T.up || 0) + dt; p.held = true; if (T.up > 9 && d > 5) { T.up = 0; p.held = false; p.flee(me); } } else if (d < 32) {
      if (P.aiming && !P.vehicle && WEAPONS[P.weapon].clip && d < 15 && Math.abs(angDiff(P.ped.h, Math.atan2(p.pos.x - me.x, p.pos.z - me.z))) < 0.3) { T.aim = (T.aim || 0) + dt; if (T.aim > 1.1 + (T.armed ? 1.2 : 0)) { p.state = 'handsup'; p.panic = null; p.t = 5; T.up = 0; this.say(p, 'Suspect', ['Alright, alright! Don\'t shoot!', 'Okay! You got me, man!']); } } else T.aim = 0;
      if (T.armed && d < 20 && p.state !== 'fight' && T.aim === 0 && p.state !== 'handsup') { p.state = 'fight'; p.target = P.ped; p.attackT = 0.6; } else if (!T.armed && p.state !== 'handsup') { if (p.state !== 'flee') { p.flee(me); this.say(p, 'Suspect', ['I didn\'t do nothin\'!', 'Aw, come on!']); } p.t = 6; p.fleeFrom.x = me.x; p.fleeFrom.z = me.z; }
    } else if (p.state === 'fight') p.flee(me);
    if (d < 1.7 && !P.vehicle && !P.dead) this.offer(J, T, p);
  }
  offer(J, T, p) {
    const g = this.g, P = g.player; g.hud.prompt('<kbd>E</kbd>Arrest'); if (!g.input.hit('KeyE') || P.gesture?.lock) return; g.input.pressed.delete('KeyE'); p.down = 0; p.lying = false; p.stagger = 0; p.weapon = null; p.char.hold(null); p.react = null; p.held = false; p.state = 'script'; p.scriptSpeed = 0; p.scriptAnim = 'kneel'; p.char.anim = ''; const h = P.ped.h; p.h = h; const q = { x: P.ped.pos.x + Math.sin(h) * 0.75, z: P.ped.pos.z + Math.cos(h) * 0.75 }; colliders.resolveCircle(q, 0.35, 1); if (hyp(q.x - p.pos.x, q.z - p.pos.z) < 1.6) { p.pos.x = q.x; p.pos.z = q.z; } P.setWeapon('fists'); P.faceTo = p; P.act('cuff', 2, { lock: true }); T.cuff = 2.05; this.say(null, P.lead.name, ['Hands behind your back.', 'Citizen\'s arrest, pal.']);
  }
  caught(J, alive) {
    const g = this.g, T = J.T, p = T.p; T.done = true; J.T = null; J.n++; this.st.cop.n++; if (p && !p.removed) { if (alive) { p.crew = 1; this.kneeling.push({ p, t: 0 }); } else p.keep = false; } if (T.v) { T.v.keep = false; g.traffic.adopt(T.v); }
    this.pay(J, Math.round((alive ? 220 : 130) + J.lvl * (alive ? 90 : 55) + Math.max(0, J.clock) * 0.6), alive ? 'Suspect arrested' : 'Suspect down'); g.hud.subtitle(`<b>Dispatch:</b> ${alive ? R.pick(['Copy, sending a wagon for him.', 'Nice collar. Whoever you are.']) : R.pick(['Copy, suspect\'s down. Send the coroner.', 'Well. That\'s one way to do it.'])}`, 3); this.up(J);
  }

  // ---------- every frame ----------
  update(dt) {
    const g = this.g, P = g.player, me = P.pos; if (g.inside) { if (this.gun) this.dry(this.gun); return; } const v = P.vehicle; if (dt <= 0) return;
    if ((this.tick -= dt) < 0) { this.tick = 0.4; this.triage(); this.watch(); this.standby(); this.yieldAll(); for (const k in this.cool) this.cool[k] -= 0.4; this.tidy(); }
    this.blaze(dt); for (const k in this.calls) if (this.calls[k]) this.runCall(this.calls[k], dt);
    for (const o of g.vehicles) if (o.kit?.doors) { const K = o.kit; if (K.open !== K.want) { K.open += clamp(K.want - K.open, -dt * 1.8, dt * 2.2); K.doors.forEach((d, i) => { d.rotation.y = (i ? -1 : 1) * 1.9 * K.open; }); } if (this.job?.shut > 0 && this.job.v === o && (this.job.shut -= dt) <= 0) K.want = 0; }
    if (v && !P.dead && v.T.job && g.input.hit('KeyH')) v.siren = !v.siren; this.cannon(dt);
    if (!g.police.stars) { let k = v?.siren && v.T.job && !v.dead ? 0.55 : 0; for (const c in this.calls) { const C = this.calls[c]; if (C && C.v.siren && (C.stage === 'drive' || C.stage === 'leave')) k = Math.max(k, 0.9 * (1 - hyp(C.v.x - me.x, C.v.z - me.z) / 190)); } if (k > 0 || this.loud) g.audio?.sirens(Math.max(0, k)); this.loud = k > 0; }
  }
  // cars pull over for a siren
  yieldAll() {
    const g = this.g, P = g.player.vehicle; for (const s of [P?.siren && P.speed > 4 ? P : null, this.calls.ambulance?.v, this.calls.firetruck?.v]) { if (!s || !s.siren || s.speed < 3) continue; const fx = Math.sin(s.h), fz = Math.cos(s.h); for (const o of g.traffic.cars) { const dx = o.x - s.x, dz = o.z - s.z, a = dx * fx + dz * fz; if (o !== s && a > -6 && a < 45 && Math.abs(dx * fz - dz * fx) < 9 && o.ai?.leg?.type === 'line') o.yieldT = 1.1; } }
  }
  standby() {
    const g = this.g, P = g.player.pos; if (g.missions.active || g.interact.act?.kind === 'race') return;
    for (const k in TOWN) { const T = TOWN[k], b = this.base[k]; if (b && (!g.vehicles.includes(b) || b.dead || hyp(b.x - T.x, b.z - T.z) > 25)) this.base[k] = null; if (this.base[k] || this.job || P0(g)?.type === k) continue; const d = hyp(T.x - P.x, T.z - P.z); if (d > 190 || d < 60 || g.inView(T.x, 1, T.z, 6) && d < 110 ) continue; const by = g.vehicles.filter((o) => o.mode !== 'traffic' && hyp(o.x - T.x, o.z - T.z) < 8); if (by.some((o) => o.keep || o.owned || o === P0(g) || !g.traffic.parked.includes(o))) continue; for (const o of by) g.removeVehicle(o); const v = new Vehicle(k); v.place(T.x, T.z, T.h); v.mode = 'parked'; v.locked = false; v.alarm = false; v.fuel = v.fuelMax * 0.9; g.addVehicle(v); g.traffic.adopt(v); this.base[k] = v; }
  }
  tidy() {
    const g = this.g, P = g.player.pos; for (let i = this.old.length - 1; i >= 0; i--) { const m = this.old[i], d = hyp(m.position.x - P.x, m.position.z - P.z); if (d > 120 || d > 25 && !g.inView(m.position.x, 0.5, m.position.z, 2)) { g.scene.remove(m); this.old.splice(i, 1); } }
    for (let i = this.kneeling.length - 1; i >= 0; i--) { const { p } = this.kneeling[i], d = hyp(p.pos.x - P.x, p.pos.z - P.z); if (p.removed || p.dead) { p.keep = false; this.kneeling.splice(i, 1); } else if (d > 110 || d > 30 && !g.inView(p.pos.x, 1, p.pos.z, 2)) { g.peds.remove(p); this.kneeling.splice(i, 1); } }
    if (this.calls.ambulance || this.calls.firetruck || !this.gun?.water || P0(g)?.type === 'firetruck') return; this.gun.water.drop(); this.gun = null;
  }

  // ---------- game hooks ----------
  inCar(v) {
    if (!JOB[v.type] || v.dead) return null; const g = this.g; if (g.input.hit('KeyJ')) { g.input.pressed.delete('KeyJ'); this.start(v); return null; }
    if (g.time - this.enterAt < 7 && !g.police.stars) g.hud.prompt(`<kbd>J</kbd>${{ medic: 'Run ambulance calls', fire: 'Take fire calls', cop: 'Vigilante dispatch' }[JOB[v.type]]}`); return null;
  }
  icons() { const o = [{ x: TOWN.ambulance.x, z: TOWN.ambulance.z, c: '#e8e6df', t: '+', small: true, label: 'Ambulance stand' }, { x: TOWN.firetruck.x, z: TOWN.firetruck.z, c: '#d9543a', t: 'E', small: true, label: 'Engine 34' }], J = this.job; if (J?.kind === 'medic' && J.stage !== 'er') for (const q of J.list || []) if (!q.in && q !== J.to) o.push({ x: q.at.x, z: q.at.z, c: '#ffffff', t: '+', label: 'Patient' }); return o; }
  brief() { return [['Paramedic', 'Get in an ambulance (one stands outside the hospital) and press J.'], ['Firefighter', 'Get in a fire truck (Engine 34 is on the map) and press J.'], ['Vigilante', 'Get in a cop car and press J.']]; }
  controls() { return [['J', 'In a cab, ambulance, fire truck or cop car: start or end its job'], ['H', 'In those: siren'], ['Hold left mouse', 'In a fire truck: water cannon']]; }
  stats() { const s = this.st; return [['Patients saved', `${s.medic.n}, best run ${s.medic.best} calls`], ['Fires put out', `${s.fire.n}, best run ${s.fire.best} calls`], ['Suspects caught', `${s.cop.n}, best run ${s.cop.best} calls`]]; }
}
const P0 = (g) => g.player.vehicle;
