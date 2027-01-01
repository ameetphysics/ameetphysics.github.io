// The rivers as a place to be: falling in, swimming and climbing out, cars that sink, docks with boats to take, a couple of
// people out on the water, and the River run. Boats themselves are in boat.js, the lie of the river in river.js.
import * as THREE from 'three';
import { POSES } from './character.js';
import { WEAPONS } from './player.js';
import { Boat } from './boat.js';
import { DOCKS, LADDERS, DECK, BED, EAST, WEST, QUAY, OUT, END, RAMP, WALK, WIDE, SPANS, inRiver, openWater } from './river.js';
import { heightAt } from './city.js';
import { collideStatic } from './vehicles.js';
import { WATER_Y } from './map.js';
import { MAT } from './materials.js';
import { Builder, G as K } from './kit.js';
import { drawWithin } from './still.js';
import { clamp, lerp, damp, smooth, R, hyp, angDiff, fmtMoney } from './util.js';

// ---- how it looks on a person ----
const mirror = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k.startsWith('Left') ? 'Right' + k.slice(4) : k.startsWith('Right') ? 'Left' + k.slice(5) : k, [-v[0], v[1], v[2]]]));
const both = (d) => ({ ...d, ...mirror(d) });
{
  const prone = { Hips: [0, 0.1, 1], Spine: [0, 0.12, 1], Spine1: [0, 0.18, 1], Spine2: [0, 0.24, 1], Neck: [0, 0.8, 0.75], Head: [0, 1, 0.25] }, legs = { LeftUpLeg: [0.07, -0.04, -1], LeftLeg: [0.02, 0.02, -1], LeftFoot: [0.05, -0.25, -1] };
  const reach = both({ LeftArm: [0.1, 0.02, 1], LeftForeArm: [-0.02, 0, 1], LeftHand: [0, -0.05, 1] }), out = both({ LeftArm: [0.85, -0.22, 0.45], LeftForeArm: [0.7, -0.35, 0.6], LeftHand: [0.3, -0.5, 0.6] }), tuck = both({ LeftArm: [0.55, -0.8, -0.1], LeftForeArm: [-0.4, -0.05, 0.9], LeftHand: [-0.3, 0.1, 0.95] }), fold = both({ LeftUpLeg: [0.55, -0.7, -0.35], LeftLeg: [0, 0.35, -1], LeftFoot: [0.6, 0.2, -0.7] }), kick = both({ LeftUpLeg: [0.5, -0.12, -0.9], LeftLeg: [0.45, 0, -0.95], LeftFoot: [0.5, -0.1, -0.8] });
  const L0 = both(legs), up = { ...prone, Spine1: [0, 0.34, 1], Spine2: [0, 0.5, 0.9], Neck: [0, 0.95, 0.4], Head: [0, 1, 0.1] };
  POSES.breast = { dur: 1.5, loop: true, frames: [{ t: 0, abs: 0.35, d: { ...prone, ...reach, ...L0 } }, { t: 0.42, abs: 0.35, d: { ...prone, ...out, ...L0 } }, { t: 0.7, abs: 0.33, d: { ...up, ...tuck, ...fold } }, { t: 0.98, abs: 0.35, d: { ...prone, ...reach, ...kick } }, { t: 1.22, abs: 0.35, d: { ...prone, ...reach, ...L0 } }, { t: 1.5, abs: 0.35, d: { ...prone, ...reach, ...L0 } }] };
  const wideArms = both({ LeftArm: [0.75, -0.45, 0.45], LeftForeArm: [0.55, 0.02, 0.8], LeftHand: [0.4, -0.1, 0.9] }), nearArms = both({ LeftArm: [0.4, -0.6, 0.65], LeftForeArm: [-0.25, 0.02, 0.95], LeftHand: [-0.3, -0.1, 0.9] }), peddle = { LeftUpLeg: [0.25, -0.7, 0.65], LeftLeg: [0.1, -0.9, -0.4], RightUpLeg: [-0.2, -0.98, 0.1], RightLeg: [-0.05, -0.85, -0.5] };
  POSES.tread = { dur: 1.7, loop: true, frames: [{ t: 0, d: { ...wideArms, ...peddle } }, { t: 0.42, hy: 0.03, d: { ...nearArms, ...peddle } }, { t: 0.85, d: { ...wideArms, ...mirror(peddle) } }, { t: 1.27, hy: 0.03, d: { ...nearArms, ...mirror(peddle) } }, { t: 1.7, d: { ...wideArms, ...peddle } }] };
  const rung = { LeftArm: [0.2, 0.75, 0.62], LeftForeArm: [-0.02, 0.8, 0.6], RightArm: [-0.32, -0.25, 0.9], RightForeArm: [0.1, 0.75, 0.65], LeftUpLeg: [0.12, -0.95, 0.3], LeftLeg: [0, -1, -0.12], RightUpLeg: [-0.16, -0.25, 0.95], RightLeg: [0, -1, -0.12], Neck: [0, 1, -0.12] };
  POSES.ladder = { dur: 0.9, loop: true, frames: [{ t: 0, d: rung }, { t: 0.45, d: mirror(rung) }, { t: 0.9, d: rung }] };
  POSES.pullout = { dur: 1, once: 1, frames: [
    { t: 0, d: { ...both({ LeftArm: [0.24, 0.62, 0.75], LeftForeArm: [0, 0.4, 0.9], LeftHand: [0, -0.1, 1], LeftUpLeg: [0.12, -0.95, -0.15], LeftLeg: [0.02, -0.9, -0.45] }), Neck: [0, 1, 0.1] } },
    { t: 0.38, hy: 0.02, d: { ...both({ LeftArm: [0.4, -0.75, 0.5], LeftForeArm: [0.02, -0.95, 0.3], LeftHand: [0, -0.4, 0.9], LeftUpLeg: [0.1, -1, -0.05], LeftLeg: [0, -0.95, -0.3] }), Spine: [0, 0.9, 0.42], Spine2: [0, 0.8, 0.6], Neck: [0, 0.95, 0.3] } },
    { t: 0.62, hy: -0.32, d: { Spine: [0, 0.6, 0.8], Spine2: [0, 0.62, 0.78], Neck: [0, 0.85, 0.5], LeftUpLeg: [0.22, -0.2, 0.96], LeftLeg: [0, -1, -0.15], RightUpLeg: [-0.12, -0.9, -0.3], RightLeg: [-0.02, -0.7, -0.75], LeftArm: [0.35, -0.7, 0.6], LeftForeArm: [0.1, -0.95, 0.2], RightArm: [-0.35, -0.85, 0.35], RightForeArm: [-0.05, -0.95, 0.25] } },
    { t: 0.8, hy: -0.14, d: { Spine: [0, 0.9, 0.42], LeftUpLeg: [0.14, -0.72, 0.68], LeftLeg: [0, -1, -0.32], RightUpLeg: [-0.12, -0.92, 0.35], RightLeg: [0, -0.9, -0.45], LeftArm: [0.4, -0.85, 0.2], LeftForeArm: [0.2, -0.7, 0.6], RightArm: [-0.4, -0.85, 0.1], RightForeArm: [-0.2, -0.8, 0.5] } }, { t: 1, d: {} }] };
  POSES.aboard = { dur: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.3, hy: -0.05, d: { LeftUpLeg: [0.18, -0.42, 0.9], LeftLeg: [0.02, -0.98, 0.1], RightUpLeg: [-0.1, -1, 0.1], RightLeg: [0, -1, -0.12], ...both({ LeftArm: [0.82, -0.5, 0.25], LeftForeArm: [0.6, -0.15, 0.75] }), Spine: [0, 0.98, 0.15], Neck: [0, 0.9, 0.4] } }, { t: 0.6, hy: -0.26, d: { ...both({ LeftUpLeg: [0.2, -0.72, 0.68], LeftLeg: [0, -1, -0.35], LeftArm: [0.6, -0.72, 0.3], LeftForeArm: [0.3, -0.6, 0.75] }), Spine: [0, 0.85, 0.5], Neck: [0, 0.9, 0.35] } }, { t: 1, hy: -0.44, d: both({ LeftUpLeg: [0.12, -0.06, 1], LeftLeg: [0.02, -1, 0.15], LeftArm: [0.25, -0.8, 0.5], LeftForeArm: [0, -0.1, 1] }) }] };
  // kayak stroke: left blade in at 0, right blade in at 0.5
  const seat = both({ LeftUpLeg: [0.16, 0.1, 1], LeftLeg: [0.02, -0.22, 1], LeftFoot: [0.05, 0.6, 0.7] }), tall = { Hips: [0, 1, 0.02], Spine: [0, 0.99, 0.1], Neck: [0, 1, 0.08] };
  const plant = { LeftArm: [0.28, -0.42, 0.9], LeftForeArm: [0.22, -0.18, 0.95], RightArm: [-0.62, 0.02, 0.5], RightForeArm: [0.34, 0.28, 0.9] }, drag = { LeftArm: [0.72, -0.72, 0.1], LeftForeArm: [0.5, -0.02, 0.85], RightArm: [-0.2, -0.02, 0.98], RightForeArm: [0.42, 0.05, 0.9] }, F = (t, d, y) => ({ t, abs: 0.14, d: { ...seat, ...tall, ...d }, yaw: { Spine1: y } });
  POSES.paddle = { dur: 1, loop: true, frames: [F(0, plant, -0.34), F(0.3, drag, 0.22), F(0.5, mirror(plant), 0.34), F(0.8, mirror(drag), -0.22), F(1, plant, -0.34)] };
  POSES.adrift = { dur: 4, loop: true, frames: [0, 2, 4].map((t, i) => ({ t, abs: 0.2, d: { Hips: [0, -0.02, 1], Spine: [0, -0.04, 1], Spine1: [0, -0.06, 1], Spine2: [0, -0.1, 1], Neck: [0, -0.3, 1], ...both({ LeftArm: [0.75, i % 2 ? -0.3 : -0.42, 0.6], LeftForeArm: [0.45, -0.5, 0.75], LeftUpLeg: [0.16, -0.18, -1], LeftLeg: [0.05, -0.3, -1] }) } })) };
}

// ---- foam trails: flat ribbons on the surface behind anything that moves, all in one mesh ----
const TRAILS = 5, LEN = 44;
class Wake {
  constructor(scene) {
    const g = new THREE.BufferGeometry(), n = TRAILS * LEN * 2, uv = new Float32Array(n * 2), ix = []; this.pos = new Float32Array(n * 3); this.al = new Float32Array(n * 2);
    for (let t = 0; t < TRAILS; t++) for (let i = 0; i < LEN; i++) { const k = (t * LEN + i) * 2; uv[k * 2] = 0; uv[k * 2 + 2] = 1; if (i < LEN - 1) ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    this.uv = uv; g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('al', new THREE.BufferAttribute(this.al, 2)); g.setIndex(ix);
    this.lit = { value: 1 }; const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uL: this.lit },
      vertexShader: 'attribute vec2 al; varying vec2 vA; varying vec2 vU; varying vec3 vP; varying float vD; void main(){ vA = al; vU = uv; vP = position; vec4 p = modelViewMatrix * vec4(position, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float uL; varying vec2 vA; varying vec2 vU; varying vec3 vP; varying float vD;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){ float e = abs(vU.x - .5) * 2., old = vA.y; float arm = smoothstep(.62, .84, e) * smoothstep(1., .9, e) * (1. - old * .75), mid = (1. - smoothstep(.1, .55, e)) * pow(1. - old, 2.2);
          float f = n(vP.xz * 2.3) * .6 + n(vP.xz * 6.1) * .4, brk = smoothstep(.28 + old * .32, .62 + old * .2, f); gl_FragColor = vec4(vec3(.86, .91, .92) * uL, vA.x * (arm * .55 + mid * .95) * (.18 + .82 * brk) * (1. - smoothstep(120., 220., vD))); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false; scene.add(this.mesh); this.t = Array.from({ length: TRAILS }, () => ({ own: null, pts: [] }));
  }
  // lay the ribbon: called for each boat under way
  lay(own, x, z, dx, dz, w, k) {
    let t = this.t.find((q) => q.own === own); if (!t) { t = this.t.find((q) => !q.own); if (!t || k < 0.02) return; t.own = own; t.pts.length = 0; }
    const P = t.pts, l = P[1]; if (!l || hyp(x - l.x, z - l.z) > 0.55 + w * 0.3) { P.unshift({ x, z, dx, dz, w, k, a: 0 }); if (P.length > LEN) P.pop(); } else if (P[0]) Object.assign(P[0], { x, z, dx, dz, w, k, a: 0 });
    t.live = true;
  }
  update(dt, light) {
    let any = false; this.lit.value = light;
    for (let q = 0; q < TRAILS; q++) { const t = this.t[q], b = q * LEN * 2, P = t.pts; if (!t.own) { if (t.dirty) { t.dirty = false; this.al.fill(0, b * 2, (b + LEN * 2) * 2); any = true; } continue; }
      any = true; t.dirty = true; const max = 6.5; for (const p of P) p.a += dt; while (P.length && P[P.length - 1].a > max) P.pop(); if (!P.length) { t.own = null; continue; }
      for (let i = 0; i < LEN; i++) { const p = P[Math.min(i, P.length - 1)], k = (b + i * 2), old = p.a / max, w = p.w * 0.5 + p.a * (0.35 + p.k * 0.95), a = i >= P.length || (!t.live && i === 0) ? 0 : p.k * (1 - old) * Math.min(1, i / 2 + 0.35);
        for (const s of [0, 1]) { const j = (k + s) * 3, e = s ? w : -w; this.pos[j] = p.x + p.dz * e; this.pos[j + 1] = WATER_Y + 0.035; this.pos[j + 2] = p.z - p.dx * e; this.al[(k + s) * 2] = a; this.al[(k + s) * 2 + 1] = old; } }
      t.live = false; }
    this.mesh.visible = any; if (any) { const A = this.mesh.geometry.attributes; A.position.needsUpdate = A.al.needsUpdate = true; }
  }
}

const RUN = [[838, 14], [832, 150], [842, 330], [872, 500], [955, 575], [1012, 430], [990, 210], [1008, -20], [958, -210], [958, -390], [905, -520], [846, -430], [842, -260], [832, -90]], MEDALS = [[102, 'Gold', 1000], [115, 'Silver', 500], [140, 'Bronze', 250]];
const LANES = { s: { type: 'skiff', v: 0.42, way: [[-730, 760], [-730, 420], [-730, -420], [-730, -790], [-744, -826], [-755, -790], [-755, 420], [-755, 760], [-744, 826]] }, d: { type: 'speedboat', v: 0.4, way: [[874, 700], [874, 300], [874, -150], [874, -330], [874, -700], [930, -800], [985, -640], [985, -300], [975, 100], [990, 640], [920, 800]] } };
const SWIM = 0.43, STAND = 1.32; // how far below the surface your feet's origin is, lying in the water and upright in it

export class Water {
  constructor(g) {
    this.g = g; this.boats = []; this.cars = []; this.swimmers = []; this.broken = []; this.stocked = {}; this.swim = null; this.seq = null; this.time = 0; this.tick = 0; const P = g.player, W = this;
    // your own steps may leave the quay; everyone else's can't
    const up = P.update.bind(P), exit = P.exit.bind(P), drive = P.drive.bind(P), enter = P.enterCar.bind(P), swap = P.switchLead.bind(P), cab = g.cab, tp = g.teleport;
    P.update = (dt) => {
      if (P.dead && !P.vehicle && P.ped.pos.y < WATER_Y + 0.3 && openWater(P.ped.pos.x, P.ped.pos.z)) return W.adrift(dt);
      const pal = P.leads[P.other()].ped, alone = W.afloat && !(P.vehicle?.T.seats > 1), f = P.following, ox = pal.pos.x, oz = pal.pos.z; if (alone) P.following = false; if (W.seq || W.swim) P.control ||= 'water';
      g.colliders.wet = true; try { up(dt); } finally { g.colliders.wet = false; if (alone) P.following = f; }
      if (!pal.riding && inRiver(pal.pos.x) && heightAt(pal.pos.x, pal.pos.z) === BED) { pal.pos.x = ox; pal.pos.z = oz; pal.pos.y = Math.max(DECK, heightAt(ox, oz)); } // Gina waits at the edge
    };
    P.exit = (force) => (P.vehicle?.boat ? W.leave(force) : exit(force)); P.drive = (dt) => (P.vehicle?.boat ? W.helm(dt) : drive(dt)); P.enterCar = (v) => (v.boat ? W.board(v) : enter(v));
    P.switchLead = () => (W.afloat || W.seq ? g.toast('Get back on land first.') : swap()); g.cab = () => (W.afloat || W.seq ? g.toast('No cabs out here. Get to a dock.') : cab()); g.teleport = (x, z) => { if (P.vehicle?.boat) W.leave(true); W.drop(); tp(x, z); };
    g.events.on('lifeEnd', () => { W.drop(); });
  }
  get afloat() { return !!this.swim || !!this.g.player.vehicle?.boat; }
  drop() { const P = this.g.player; if (this.swim || this.seq) P.control = null; this.swim = this.seq = null; P.eyeY = undefined; P.low = 0; }
  // police and anyone else on foot stop here while you are out on the water
  shore(c) { if (!this.afloat) return false; const x = c.pos.x, d = x > QUAY - 60 ? QUAY - x : x > EAST - 1 ? x - EAST : WEST - x; return d < 4.6 && d > -12; }

  // ---------- each frame ----------
  update(dt) {
    const g = this.g, P = g.player; if (g.inside) return; this.time += dt; const p = P.pos, x = p.x;
    if (!this.begun) { this.begun = true; if (inRiver(x) && heightAt(x, p.z) === BED && !P.vehicle) { const s = this.nearestShore(x, p.z); P.ped.setPos(s.x, s.z, s.h); } } // a save made out on the river starts you on the bank
    const near = Math.min(Math.abs(x - EAST), Math.abs(x - WEST), x > QUAY ? 0 : QUAY - x); if (near < 420 && !this.kit) this.build();
    if ((this.tick -= dt) <= 0) { this.tick = 0.5; this.stock(p, near); }
    if (g.refl && !this.hid) { this.hid = true; g.refl.hide.push(this.wakeMesh ||= (this.wake ||= new Wake(g.scene)).mesh); }
    for (const b of this.boats) this.run(b, dt, p); this.shells(dt); this.sinkCars(dt, p); this.others(dt);
    if (!P.dead && !P.vehicle && !this.seq) { const q = P.ped.pos; if (!this.swim && q.y < WATER_Y - 0.35 && openWater(q.x, q.z)) this.plunge(P.vy); if (this.swim) this.stroke(dt); }
    if (this.seq) this.play(dt);
    this.eye(dt); if (this.drip > 0 && !this.swim) { this.drip -= dt; if (R() < dt * 9 * Math.min(1, this.drip / 3) && !P.vehicle) g.fx.spawn(g.fx.parts, p.x + (R() - 0.5) * 0.3, p.y + 0.5 + R() * 0.7, p.z + (R() - 0.5) * 0.3, 0, -0.4, 0, 0.45, 0.05, 0, 0.7, 0.78, 0.82, 0.6, 0.2, 9); }
    this.wake?.update(dt, 1 - g.env.night * 0.72);
    if (this.afloat && g.gps.path.length) { const t = g.guide(); if (t) { if (g.gps.path.length !== 1 || hyp(g.gps.path[0].x - t.x, g.gps.path[0].z - t.z) > 1) g.gps.path = [t]; g.gps.t = 1; } } // no streets out here: point straight at it
  }
  // the camera sits just above the surface while you swim, and ducks under the bridges with you
  eye(dt) {
    const g = this.g, P = g.player, p = P.pos, v = P.vehicle, span = inRiver(p.x) && p.x < 0 ? SPANS.reduce((m, s) => Math.min(m, Math.abs(p.z - s.z) - s.half), 99) : 99, low = this.afloat ? clamp(1 - (span - 3) / 9, 0, 1) : 0; P.low = low;
    let want; if (this.swim) want = WATER_Y + 0.95; else if (v?.boat) want = lerp(v.y + v.T.H * 0.9 + 0.6, -0.98, low); if (this.seq?.eye !== undefined) want = this.seq.eye;
    if (want === undefined) { if (P.eyeY !== undefined) { P.eyeY = undefined; if (!v) g.camRig.eye = this.lastEye - 1.62; } } else { this.lastEye = P.eyeY = damp(P.eyeY ?? g.camRig.look.y ?? want, want, 6, dt); }
  }
  light() { return 1 - this.g.env.night * 0.6; }
  foam(x, z, n, spread, size, a = 0.3) { const f = this.g.fx, l = this.light(); for (let i = 0; i < n; i++) { const q = R() * 6.28, s = spread * (0.4 + R() * 0.6); f.spawn(f.parts, x + Math.cos(q) * s * 0.3, WATER_Y + 0.05, z + Math.sin(q) * s * 0.3, Math.cos(q) * s, 0.05, Math.sin(q) * s, 0.9 + R() * 0.7, size, size * 1.3, 0.86 * l, 0.91 * l, 0.93 * l, a, 1.6, 0); } }
  splash(x, z, k = 1, quiet) { const f = this.g.fx, l = this.light(); for (let i = 0; i < 10 + 22 * k; i++) { const q = R() * 6.28, s = (0.6 + R() * 1.8) * (0.7 + k * 0.5); f.spawn(f.parts, x + Math.cos(q) * 0.25 * k, WATER_Y + 0.08, z + Math.sin(q) * 0.25 * k, Math.cos(q) * s, (1.6 + R() * 3.4) * (0.6 + k * 0.4), Math.sin(q) * s, 0.55 + R() * 0.4, 0.09 + R() * 0.16 * k, 0.12, 0.88 * l, 0.93 * l, 0.95 * l, 0.62, 0.5, 11); } this.foam(x, z, 6 + 6 * k, 1.3 + k, 0.35 + 0.25 * k); if (!quiet) this.wash(k, x, z); }
  wash(k, x, z) { const a = this.g.audio; a?.burst?.({ dur: 0.3 + 0.45 * k, freq: 700 + 500 * k, gain: 0.5 * k, tone: 0.18 * k, toneF: 60, x, z }); a?.burst?.({ dur: 0.35 + 0.5 * k, freq: 2400, type: 'bandpass', q: 0.6, gain: 0.28 * k, when: 0.05, x, z }); }

  // ---------- the docks and ladders ----------
  build() {
    const g = this.g, add = (B, reach) => { const o = B.build({ wood: MAT.wood, vc: MAT.vc, metal: MAT.metal }); o.updateMatrixWorld(true); o.userData.still = true; g.scene.add(drawWithin(o, reach)); }; this.kit = true; this.wake ||= new Wake(g.scene);
    for (const d of DOCKS) {
      const B = new Builder(), n = d.n, X = (u) => d.edge + n * u, u0 = RAMP, len = d.half * 2, tilt = Math.atan2(-DECK, RAMP), rl = hyp(RAMP, DECK);
      for (let z = d.z - d.half + 0.14; z < d.z + d.half - 0.1; z += 0.29) B.box('wood', WALK, 0.06, 0.265, (z * 7 | 0) % 3 ? '#a58c6a' : '#97805f', X(u0 + WALK / 2), DECK - 0.03, z); // deck boards
      B.box('vc', WALK - 0.1, 0.62, len - 0.1, '#4b5157', X(u0 + WALK / 2), DECK - 0.37, d.z); for (const u of [u0 + 0.05, u0 + WALK - 0.05]) B.box('wood', 0.11, 0.16, len, '#6d563c', X(u), DECK - 0.09, d.z); for (const s of [-1, 1]) B.box('wood', WALK, 0.16, 0.11, '#6d563c', X(u0 + WALK / 2), DECK - 0.09, d.z + s * (d.half - 0.05));
      for (const s of [-1, 1]) for (const u of [u0 - 0.2, u0 + WALK * 0.5]) { const pz = d.z + s * (d.half + 0.24); B.add('wood', K.cyl(0.17, 0.19, 7, 10), '#5c4630', { pos: [X(u), -2, pz] }); B.add('vc', K.cone(0.21, 0.2, 10), '#3a3f45', { pos: [X(u), 1.6, pz] }); }
      // gangway: boards, edge beams and a handrail on posts
      const mid = [X(RAMP / 2), DECK / 2, d.z], rot = [0, 0, n * -tilt]; B.add('wood', K.box(rl, 0.07, WIDE * 2 - 0.1), '#9b8462', { pos: [mid[0], mid[1] - 0.035, mid[2]], rot }); for (let i = 0; i < 16; i++) B.add('wood', K.box(0.05, 0.022, WIDE * 2 - 0.24), '#7a6446', { pos: [X(0.4 + i * 0.48), DECK * (0.4 + i * 0.48) / RAMP + 0.01, d.z], rot });
      for (const s of [-1, 1]) { const zz = d.z + s * WIDE; B.add('metal', K.box(rl, 0.18, 0.07), '#80868c', { pos: [mid[0], mid[1] - 0.05, zz], rot }); for (const h of [0.52, 0.98]) B.add('metal', K.cyl(0.022, 0.022, rl, 8), '#8b9197', { pos: [mid[0], mid[1] + h, zz], rot: [0, 0, Math.PI / 2 + n * -tilt] }); for (let i = 0; i <= 5; i++) { const u = 0.15 + i * (RAMP - 0.3) / 5; B.add('metal', K.cyl(0.022, 0.022, 1, 8), '#8b9197', { pos: [X(u), DECK * u / RAMP + 0.48, zz] }); } }
      for (const s of [-0.72, -0.1, 0.72]) for (const e of [-0.13, 0.13]) { B.add('metal', K.cyl(0.02, 0.026, 0.09, 8), '#585e64', { pos: [X(u0 + WALK - 0.2), DECK + 0.045, d.z + s * d.half + e * 0.5] }); B.box('metal', 0.045, 0.04, 0.2, '#585e64', X(u0 + WALK - 0.2), DECK + 0.1, d.z + s * d.half + e * 0.6); } // cleats
      { const zz = d.z - d.half + 0.5, xx = X(u0 + 0.35); B.box('wood', 0.09, 1.25, 0.09, '#6d563c', xx, DECK + 0.62, zz); B.add('vc', K.torus(0.25, 0.065, 8, 20), '#c8462c', { pos: [xx + n * 0.09, DECK + 0.98, zz], rot: [0, Math.PI / 2, 0] }); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; B.box('vc', 0.14, 0.15, 0.09, '#ece8de', xx + n * 0.09, DECK + 0.98 + Math.sin(a) * 0.25, zz + Math.cos(a) * 0.25, 0, { rx: -a }); } } // life ring
      add(B, 260);
    }
    // ladders: one set of rails and rungs, repeated
    const L = new Builder(), c = '#9aa0a5'; for (const s of [-1, 1]) { L.add('m', K.cyl(0.028, 0.028, 3.4, 8), c, { pos: [0.16, -1.15, s * 0.23] }); L.add('m', K.cyl(0.028, 0.028, 0.72, 8), c, { pos: [-0.16, 0.55, s * 0.23], rot: [0, 0, Math.PI / 2 + 0.12] }); L.add('m', K.cyl(0.028, 0.028, 0.54, 8), c, { pos: [-0.5, 0.26, s * 0.23] }); } for (let y = -2.7; y < 0.2; y += 0.3) L.add('m', K.cyl(0.018, 0.018, 0.46, 7), c, { pos: [0.16, y, 0], rot: [Math.PI / 2, 0, 0] });
    const im = new THREE.InstancedMesh(L.merge(L.parts.m), MAT.metal, LADDERS.length), m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0); LADDERS.forEach((l, i) => im.setMatrixAt(i, m.compose(v.set(l.x, l.y, l.z), q.setFromAxisAngle(Y, l.n > 0 ? 0 : Math.PI), one))); im.receiveShadow = true; im.computeBoundingSphere(); im.updateMatrixWorld(true); im.userData.still = true; g.scene.add(im);
    const { rails } = g.city; this.rails = rails;
  }
  // fill docks as you get near, send people out on the river, and clear away what is far behind
  stock(p, near) {
    const g = this.g, V = g.player.vehicle;
    for (const b of [...this.boats]) if (b !== V && !(this.seq?.boat === b) && hyp(b.x - p.x, b.z - p.z) > 345 || b.y < -6.5) this.remove(b);
    for (const d of DOCKS) { const D = hyp(d.x - p.x, d.z - p.z); if (D > 370) this.stocked[d.id] = false; if (D > 235 || this.stocked[d.id]) continue; this.stocked[d.id] = true;
      for (const [type, o] of d.boats) { const b = new Boat(type), x = d.x + d.n * (WALK / 2 + b.T.W / 2 + 0.16), z = d.z + o; if (this.boats.some((q) => q.gap(x, z).d < 3)) continue; b.place(x, z, d.n * (z < 0 ? 1 : -1) > 0 ? 0 : Math.PI); b.moor = { x, z, h: b.h }; b.dock = d; this.add(b); } }
    if (near > 170) return;
    for (const k in LANES) { const L = LANES[k]; if (k === 's' ? p.x > -480 : p.x < 600) continue; if (this.boats.some((b) => b.lane === k)) continue; if ((this.laneT ||= {})[k] > this.time) continue;
      const i = R.int(0, L.way.length - 1), a = L.way[i], j = (i + 1) % L.way.length, c = L.way[j], t = R(), x = lerp(a[0], c[0], t), z = lerp(a[1], c[1], t), D = hyp(x - p.x, z - p.z); if (D < 150 || D > 320 || D < 230 && g.inView(x, -1, z, 6) || SPANS.some((s) => k === 's' && Math.abs(z - s.z) < 30)) continue;
      const b = new Boat(L.type); b.place(x, z, Math.atan2(c[0] - a[0], c[1] - a[1])); b.lane = k; b.way = j; b.mode = 'sail'; b.vx = Math.sin(b.h) * 5; b.vz = Math.cos(b.h) * 5; this.add(b);
      const s = b.skipper = g.peds.spawn(g.peds.makeLook('civ'), x, z, { state: 'script', h: b.h }); s.keep = true; s.scriptAnim = 'steer'; s.scrub = 0.5; s.afloat = b; b.driverPed = s; }
  }
  add(b) { this.boats.push(b); this.g.addVehicle(b); }
  remove(b) { const i = this.boats.indexOf(b); if (i >= 0) this.boats.splice(i, 1); this.g.scene.remove(b.group); const L = this.g.vehicles, j = L.indexOf(b); if (j >= 0) L.splice(j, 1); b.own?.dispose(); if (b.skipper && !b.skipper.removed) this.g.peds.remove(b.skipper); b.skipper = null; }

  // ---------- boats ----------
  run(b, dt, p) {
    const g = this.g, P = g.player, T = b.T, mine = P.vehicle === b, u = b.forwardSpeed, sp = b.speed, far = hyp(b.x - p.x, b.z - p.z);
    if (b.skipper) this.skipper(b, dt, p);
    if (b.moor && b.mode === 'parked') { const k = 1 - Math.exp(-dt * 1.1); b.x += (b.moor.x - b.x) * k; b.z += (b.moor.z - b.z) * k; b.h += angDiff(b.h, b.moor.h) * k; if (sp < 0.4) b.vx = b.vz = b.r = 0; } // tied up
    else if (b.mode === 'parked' && sp <= 0.05 && Math.abs(b.r) < 0.01) b.vx = b.vz = 0;
    if (b.dead) { if (!b.gone) { b.gone = true; b.moor = null; b.skipper && this.overboard(b); } b.sink = (b.sink || 0) + dt; b.lean = Math.min(0.5, b.sink * 0.06); if (b.sink > 5) b.y -= dt * 0.5; if (R() < dt * 5 && b.y > WATER_Y - 1.4) { g.fx.smoke(b.x, b.y + 1, b.z, 1.2, 1); this.foam(b.x, b.z, 1, 1, 0.5); } if (b.y < -6.5 && !mine) this.remove(b); return; }
    if (far > 230) return;
    // foam and spray
    const s = Math.sin(b.h), c = Math.cos(b.h), k = clamp(Math.abs(u) / T.vmax, 0, 1), big = T.motor ? clamp((Math.abs(u) - 1.2) / 5, 0, 1) * (0.5 + 0.5 * k) : clamp((Math.abs(u) - 0.8) / 2.5, 0, 1) * 0.3;
    if (big > 0.02) { const o = (T.L / 2 - 0.1) * Math.sign(u); this.wake?.lay(b, b.x - s * o, b.z - c * o, s, c, T.W * (T.motor ? 0.85 : 0.7), big * (T.motor ? 1 : 0.6)); }
    if (T.motor && far < 130 && Math.abs(u) > 5) {
      const f = g.fx, l = this.light(), hw = T.W / 2, fwd = T.L * lerp(0.28, 0.02, k); b.sprayT = (b.sprayT || 0) + dt * (18 + 70 * k); while (b.sprayT > 1) { b.sprayT--; const q = R() < 0.5 ? 1 : -1, z = fwd - R() * T.L * 0.3, x = q * hw * 0.92, v = 0.8 + k * 3.2 * R(); f.spawn(f.parts, b.x + c * x + s * z, WATER_Y + 0.12, b.z - s * x + c * z, b.vx * 0.55 + c * q * v, 0.7 + R() * (0.9 + k * 2), b.vz * 0.55 - s * q * v, 0.4 + R() * 0.35, 0.1 + R() * 0.12, 0.5, 0.86 * l, 0.91 * l, 0.93 * l, 0.4, 1, 9); }
      if (b.input.throttle > 0.2 && R() < dt * 26) { const z = -T.L / 2 - 0.4; f.spawn(f.parts, b.x + s * z, WATER_Y + 0.1, b.z + c * z, b.vx * 0.3, 1.2 + R() * 1.6 * k, b.vz * 0.3, 0.5, 0.22, 0.9, 0.88 * l, 0.93 * l, 0.95 * l, 0.36, 1.2, 8); }
    }
    if (mine || b.lane) for (const q of this.swimmers) this.shoveOff(b, q.p);
  }
  shoveOff(b, p) { const G = b.gap(p.pos.x, p.pos.z, this._g ||= {}); if (!G.in) return; p.pos.x += G.nx * (G.in + 0.1); p.pos.z += G.nz * (G.in + 0.1); }
  // someone out for a ride: follows the lane, throttles back for whatever is ahead
  skipper(b, dt, p) {
    const g = this.g, s = b.skipper; if (s.removed || s.dead || s.state !== 'script') { if (!s.removed) this.overboard(b); else b.skipper = null; b.mode = 'parked'; return; }
    const L = LANES[b.lane], w = L.way[b.way]; if (hyp(w[0] - b.x, w[1] - b.z) < 22) b.way = (b.way + 1) % L.way.length;
    const S = Math.sin(b.h), C = Math.cos(b.h), P = g.player, look = 14 + b.speed * 2; let th = L.v, steer = clamp(-angDiff(b.h, Math.atan2(w[0] - b.x, w[1] - b.z)) * 1.8, -1, 1);
    const dodge = (x, z, r) => { const dx = x - b.x, dz = z - b.z, a = dx * S + dz * C, l = dx * C - dz * S; if (a > 0 && a < look && Math.abs(l) < r) { th = a < look * 0.55 ? 0 : th * 0.4; steer = clamp(steer + (l > 0 ? 1 : -1) * 0.7, -1, 1); if (a < look * 0.5 && !(b.honkT > g.time)) { b.honkT = g.time + 7; g.audio?.horn(b.x, b.z); g.bark(s, 'driver'); } } };
    if (hyp(p.x - b.x, p.z - b.z) < 60 && this.afloat) dodge(p.x, p.z, 3.4); for (const o of this.boats) if (o !== b && o !== P.vehicle && !o.moor && hyp(o.x - b.x, o.z - b.z) < look + 6) dodge(o.x, o.z, 3.4);
    if (b.scared > g.time) th = 1; b.input.throttle += clamp(th - b.input.throttle, -dt * 1.5, dt * 0.8); b.input.brake = th === 0 && b.forwardSpeed > 1 ? 0.5 : 0; b.input.steer = steer; if (b.health < b.last) b.scared = g.time + 12; b.last = b.health;
    const q = b.at(b.T.seat, this._q ||= {}); s.pos.set(q.x, q.y, q.z); s.h = b.h;
  }
  // out of the seat and into the river: they swim for the bank
  overboard(b, by) { const s = b.skipper; b.skipper = null; b.driverPed = null; b.lane = null; b.mode = b.mode === 'player' ? 'player' : 'parked'; b.input.throttle = 0; s.afloat = null; if (s.removed) return; const a = b.at({ x: -b.T.W / 2 - 0.7, y: 0, z: b.T.seat.z }); s.pos.set(a.x, WATER_Y - STAND, a.z); this.splash(a.x, a.z, 1); if (!s.dead) { s.state = 'script'; s.scriptAnim = 'tread'; s.scrub = undefined; s.lying = false; s.down = 0; s.stagger = 0; if (by) this.g.bark(s, 'jacked'); } const e = this.nearestShore(a.x, a.z); this.swimmers.push({ p: s, t: 0, x: e.wx, z: e.z }); }
  others(dt) {
    const g = this.g; for (const q of [...this.swimmers]) { const p = q.p, drop = () => { this.swimmers.splice(this.swimmers.indexOf(q), 1); if (!p.removed) g.peds.remove(p); }; q.t += dt; if (p.removed) { drop(); continue; }
      if (p.dead) { q.d = (q.d || 0) + dt; p.lying = false; p.spinDur = 0; p.fallT = 9; p.pos.y = WATER_Y - 0.3 - Math.max(0, q.d - 5) * 0.35; p.char.pose(dt, 'adrift'); if (q.d > 9) drop(); continue; }
      p.down = 0; p.lying = false; p.stagger = 0; p.react = null; if (p.state !== 'script') p.state = 'script'; const dx = q.x - p.pos.x, dz = q.z - p.pos.z, d = hyp(dx, dz), go = d > 0.9 && q.t > 1.2; p.scriptAnim = go ? 'breast' : 'tread'; const y = WATER_Y - (go ? SWIM : STAND); p.pos.y = damp(p.pos.y, y, 6, dt);
      if (go) { p.h += angDiff(p.h, Math.atan2(dx, dz)) * Math.min(1, dt * 3); p.pos.x += Math.sin(p.h) * 1.3 * dt; p.pos.z += Math.cos(p.h) * 1.3 * dt; } else if (q.t > 6 && (!g.inView(p.pos.x, -1.5, p.pos.z, 2) || hyp(p.pos.x - g.player.pos.x, p.pos.z - g.player.pos.z) > 70)) drop(); }
  }
  // the college eights have right of way
  shells(dt) {
    const g = this.g, v = g.player.vehicle; for (const s of g.city.shells || []) { s.v0 ??= s.v; s.hold = Math.max(0, (s.hold || 0) - dt); const m = s.m.position; let stop = s.hold > 0;
      for (const b of this.boats) { if (Math.abs(b.x - m.x) > 9 || Math.abs(b.z - m.z) > 26) continue; for (const c of b.circles) { const q = b.worldCircle(c, this._w ||= {}), dz = q.z - clamp(q.z, m.z - 9.4, m.z + 9.4), dx = q.x - m.x, d = hyp(dx, dz), r = c.r + 0.35; if (d < r) { const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0, vn = b.vx * nx + (b.vz - s.v * s.dir) * nz; b.x += nx * (r - d); b.z += nz * (r - d); if (vn < 0) { b.vx -= vn * nx * 1.3; b.vz -= vn * nz * 1.3; } s.hold = 4; stop = true; if (b === v && !(this.yell > g.time)) { this.yell = g.time + 6; if (vn < -3) g.audio?.thud?.(b.x, b.z, 0.8); g.hud.subtitle(`<b>Coxswain:</b> ${R.pick(['Way enough! Watch where you\'re goin\'!', 'Yo! Eight on the water, pal!', 'You hit my boat? You hit my boat!'])}`, 2.6); } } }
        const a = (b.z - m.z) * s.dir; if (Math.abs(b.x - m.x) < 2.2 && a > 0 && a < 20) stop = true; }
      s.v = damp(s.v, stop ? 0 : s.v0, stop ? 3 : 0.8, dt); const w = this.swim && g.player.ped.pos; if (w && Math.abs(w.x - m.x) < 0.75 && Math.abs(w.z - m.z) < 9.8) w.x = m.x + (Math.sign(w.x - m.x) || 1) * 0.76; }
  }
  // F beside a boat: over the gunwale and down into the seat
  board(v) {
    const g = this.g, P = g.player; if (this.seq || v.dead) return false; const p = P.ped.pos, wet = !!this.swim, near = g.peds.nearest(p.x, p.z, 30, (q) => !q.dead && q.state !== 'script');
    if (v.skipper) { this.overboard(v, true); g.crime('carjack', 1, v.x, v.z); v.stolen = true; } else if (v.dock && !v.stolen && !v.mine) { v.stolen = true; if (near) { g.crime('boat', 1, v.x, v.z); g.hud.subtitle(`<b>${near.look.female ? 'Woman' : 'Man'}:</b> ${R.pick(['Yo! That\'s not your boat!', 'Hey! Get offa there!', 'Somebody\'s takin\' the boat!'])}`, 2.6); } }
    v.vx *= 0.3; v.vz *= 0.3; v.mode = 'parked'; v.input.throttle = v.input.steer = 0; this.swim = null; P.setWeapon('fists');
    const seat = () => { const q = v.at(v.T.seat, this._b ||= {}); q.h = v.h; return q; }, a = { x: p.x, y: p.y, z: p.z }, end = () => this.seated(v);
    if (wet) { this.splash(p.x, p.z, 0.35); this.start({ boat: v, dur: 1.5, anim: 'pullout', from: a, to: seat, h: (k) => (k < 0.7 ? smooth((k - 0.3) / 0.4 > 0 ? (k - 0.3) / 0.4 : 0) * 0.7 : 0.7 + (k - 0.7)), v: (k) => { const e = clamp((k - 0.08) / 0.5, 0, 1); return smooth(e); }, up: 0.25, face: true, end }); }
    else { const q = seat(), d = hyp(q.x - a.x, q.z - a.z); this.start({ boat: v, dur: 0.75 + d * 0.16, anim: 'aboard', from: a, to: seat, up: 0.12, face: d > 0.6, end }); }
    return true;
  }
  seated(v) {
    const g = this.g, P = g.player, A = g.audio, last = P.lastCarId; P.control = null; this.drip = this.drip > 0 ? this.drip : 0; v.moor = null;
    if (A) { A.startEngine = (b) => { if (b.T.motor) { A.engCar = b; A.rpm = 0.05; A.play('ignite', { gain: 0.45, rate: 0.82 }); } }; } P.enter(v); if (A) delete A.startEngine;
    P.lastCarId = last; { const i = P.cars.indexOf(v); if (i >= 0) P.cars.splice(i, 1); } P.seat = v.T.seat; P.seatT = 1; v.doorT = 0; P.ped.pos.set(v.T.seat.x, v.T.seat.y, v.T.seat.z); P.ped.char.root.rotation.set(0, 0, 0); (P._vpos ||= new THREE.Vector3()).set(v.x, v.y, v.z); P.sprinting = P.aiming = false; g.camRig.idle = 2;
    if (!this.told) { this.told = true; g.toast(v.T.motor ? '<b>W</b> throttle, <b>S</b> reverse, <b>A</b> and <b>D</b> to steer. She takes a while to stop.' : '<b>W</b> to paddle, <b>S</b> to back up, hold <b>Shift</b> to dig in.'); }
  }
  helm(dt) {
    const g = this.g, P = g.player, v = P.vehicle, inp = g.input, a = inp.axes(), C = P.ped.char, I = v.input, T = v.T, foot = P.foot ||= { t: 0, b: 0 }, ease = (x, y, up) => x + clamp(y - x, -dt * 5, dt * up);
    foot.t = ease(foot.t, a.throttle, T.motor ? 1.9 : 5); foot.b = ease(foot.b, a.brake, 4); I.throttle = P.hold ? 0 : foot.t; I.brake = P.hold ? 0 : foot.b; I.handbrake = P.hold || inp.down('Space') ? 1 : 0; I.steer = a.x; v.lightsOn = g.env.night;
    const dig = !T.motor && inp.down('ShiftLeft', 'ShiftRight') && a.throttle > 0 && P.stamina > 3 && !(this.spent > g.time); v.dash = dig; if (dig) { P.stamina = Math.max(0, P.stamina - dt * 9); g.skill('stamina', dt * 0.3); if (P.stamina <= 3) this.spent = g.time + 4; } else P.stamina = Math.min(100, P.stamina + dt * (T.motor ? 12 : 7));
    P.aiming = T.motor && inp.mouse.r && P.weapon !== 'fists' && P.ammo[P.weapon] > 0; if (P.aiming !== !!P.gunOut) { P.gunOut = P.aiming; C.hold(P.aiming ? P.gun : null); }
    if (P.aiming && inp.mouse.l && P.fireT <= 0) { if (P.rounds() > 0 && !(P.reT > 0)) P.shoot(WEAPONS[P.weapon], true); else P.reload(); }
    const S = T.seat; C.root.position.set(S.x, S.y, S.z); C.root.visible = true; C.root.rotation.set(0, 0, clamp(-v.roll * 0.5, -0.12, 0.12)); P.hornT = Math.max(0, (P.hornT || 0) - dt); const cam = g.camRig.forward(), rel = angDiff(v.h, Math.atan2(cam.x, cam.z));
    if (T.motor) { P.wheelPos = lerp(P.wheelPos ?? 0.5, clamp(0.5 + v.steer * 0.42, 0, 1), Math.min(1, dt * 12)); if (P.aiming) C.pose(dt, 'driveby', 0, { aimYaw: clamp(rel, -2.1, 2.1) }); else C.pose(dt, P.hornT > 0 ? 'horn' : 'steer', 0, P.hornT > 0 ? {} : { scrub: P.wheelPos, pitch: clamp(v.ax * 0.012, -0.1, 0.1), lookYaw: v.forwardSpeed < -0.4 && I.brake > 0.2 ? -1.4 : clamp(-v.steer * 0.7, -0.7, 0.7) }); }
    else {
      const ph = ((v.stroke % 1) + 1) % 1; C.pose(dt, 'paddle', 0, { scrub: ph, lookYaw: clamp(-v.steer * 0.5, -0.5, 0.5) }); this.hands(v, C);
      const half = Math.floor(v.stroke * 2 + 0.02); if (half !== v._half) { v._half = half; const s = ((half % 2) + 2) % 2 ? -1 : 1, q = v.at({ x: s * 0.72, y: 0, z: 0.55 }); this.foam(q.x, q.z, 2, 0.5, 0.16, 0.34); g.audio?.burst?.({ dur: 0.22, freq: 1300, type: 'bandpass', q: 0.7, gain: 0.16 }); }
    }
    (P._vpos ||= new THREE.Vector3()).set(v.x, v.y, v.z); if (v.dead) return this.leave(true); const slow = v.speed < 3.2, land = slow && this.landing(v); if (land && !g.interact.act) g.hud.prompt(`<kbd>F</kbd>${land.ladder ? 'Climb the ladder' : 'Step ashore'}`);
    if (inp.hit('KeyF')) return this.leave(false, land); if (inp.hit('KeyH') && T.motor) { P.hornT = 0.45; g.audio?.horn(v.x, v.z, true); g.peds.alarm(v.x, v.z, 12, 0); }
  }
  // the paddle goes where the hands are
  hands(v, C) { const a = this._a ||= new THREE.Vector3(), b = this._h ||= new THREE.Vector3(), X = this._x ||= new THREE.Vector3(1, 0, 0), M = this._m ||= new THREE.Matrix4(); v.group.updateMatrixWorld(true); M.copy(v.chassis.matrixWorld).invert(); C.b.hL.getWorldPosition(a).applyMatrix4(M); C.b.hR.getWorldPosition(b).applyMatrix4(M); v.paddle.position.copy(a).add(b).multiplyScalar(0.5); a.sub(b).normalize(); v.paddle.quaternion.setFromUnitVectors(X, a); }
  // where F would put you: the dock alongside, or a ladder within reach
  landing(v) {
    const s = Math.sin(v.h), c = Math.cos(v.h), hl = v.T.L / 2; let best = null, bd = v.T.W / 2 + 1.3;
    for (const d of DOCKS) { if (Math.abs(v.x - d.x) > 14 || Math.abs(v.z - d.z) > d.half + 9) continue; const f = d.float; for (const o of [0, 0.35, -0.35, 0.7, -0.7, 0.95]) { const x = v.x + s * hl * o, z = v.z + c * hl * o, qx = clamp(x, f.x0, f.x1), qz = clamp(z, f.z0, f.z1), D = hyp(x - qx, z - qz); if (D < bd - 0.05) { bd = D; best = { x: clamp(x, f.x0 + 0.55, f.x1 - 0.55), z: clamp(z, f.z0 + 0.5, f.z1 - 0.5), y: DECK, dock: d }; } } }
    if (best) return best; for (const l of LADDERS) { if (Math.abs(l.z - v.z) > 8 || Math.abs(l.x - v.x) > 8) continue; if (v.gap(l.x + l.n * 0.5, l.z).d < 1.2) return { ladder: l }; } return null;
  }
  leave(force, land) {
    const g = this.g, P = g.player, v = P.vehicle, c = P.ped.char, q = v.at(v.T.seat, {}), sp = v.speed; v.chassis.remove(c.root); g.scene.add(c.root); c.root.scale.divideScalar(0.92); c.root.rotation.set(0, v.h, 0); P.ped.pos.set(q.x, q.y, q.z); P.ped.h = v.h; P.ped.inVehicle = null;
    v.mode = v.dead ? 'wreck' : 'parked'; v.driver = null; Object.assign(v.input, { throttle: 0, brake: 0, steer: 0, handbrake: 0 }); v.dash = false; v.stow && v.paddle && v.stow(); P.vehicle = null; P.gunOut = false; P.setWeapon(force || !land ? 'fists' : P.weapon); P.aiming = false; if (P.vel) P.vel.x = P.vel.z = 0; P.onGround = true; P.vy = 0; P.foot = null; if (g.audio) g.audio.engCar = null; g.events.emit('exitVehicle', v);
    const pal = P.leads[P.other()].ped; if (pal.riding && !land) { const e = this.nearestShore(v.x, v.z); pal.riding = false; pal.setPos(e.x, e.z, e.h); } // Gina gets herself ashore
    if (land?.dock) { v.moor = { x: v.x, z: v.z, h: v.h }; const d = hyp(land.x - q.x, land.z - q.z); this.start({ boat: v, dur: 0.75 + d * 0.22, anim: d > 2.6 ? 'walk' : 'aboard', back: d <= 2.6, from: q, to: () => land, up: 0.3, face: true, end: () => this.ashore() }); return; }
    if (land?.ladder) { this.climb(land.ladder); return; }
    // over the side, whichever is open water
    const w = v.T.W / 2 + 0.75, side = [1, -1].map((s) => v.at({ x: s * w, y: 0, z: v.T.seat.z })).find((o) => this.open(o.x, o.z)) || v.at({ x: 0, y: 0, z: -v.T.L / 2 - 0.9 });
    if (force) { P.ped.pos.set(side.x, WATER_Y - STAND, side.z); if (!P.dead) this.plunge(0); return; }
    this.start({ dur: 0.55, anim: 'jump', from: q, to: () => ({ x: side.x + v.vx * 0.2, y: WATER_Y - 0.7, z: side.z + v.vz * 0.2, h: v.h + (side.l || 0) }), up: 0.55, end: () => { this.plunge(-3.5 - Math.min(4, sp * 0.2)); if (this.swim) { this.swim.vx = v.vx * 0.4; this.swim.vz = v.vz * 0.4; } } });
  }
  open(x, z) { return openWater(x, z) && !this.g.colliders.query(x, z, 0.6).some((b) => b.kind === 'bank' && x > b.x0 - 0.4 && x < b.x1 + 0.4 && z > b.z0 - 0.4 && z < b.z1 + 0.4); }

  // ---------- short moves between water, boat and land ----------
  start(o) { const P = this.g.player; o.t = 0; o.h0 = P.ped.h; this.seq = o; P.control = 'water'; P.endGesture(); P.ped.char.anim = ''; }
  play(dt) {
    const g = this.g, P = g.player, S = this.seq, ped = P.ped; if (P.dead || P.vehicle || S.boat?.dead) { this.seq = null; P.control = null; if (!P.dead && !P.vehicle && ped.pos.y < 0 && this.open(ped.pos.x, ped.pos.z)) this.plunge(0); return; }
    S.t += dt; const k = Math.min(1, S.t / S.dur), to = S.to(), e = S.h ? S.h(k) : smooth(k), w = S.v ? S.v(k) : smooth(k), dx = to.x - ped.pos.x, dz = to.z - ped.pos.z;
    ped.pos.set(lerp(S.from.x, to.x, e), lerp(S.from.y, to.y, w) + (S.up || 0) * Math.sin(Math.PI * k), lerp(S.from.z, to.z, e)); const face = S.face && k < 0.75 && hyp(dx, dz) > 0.15 ? Math.atan2(dx, dz) : to.h ?? ped.h; ped.h += angDiff(ped.h, face) * Math.min(1, dt * 11); ped.char.root.rotation.y = ped.h; ped.speed = 0;
    const anim = S.anim; ped.char.pose(dt, anim, anim === 'walk' ? 1.6 : 0, anim === 'walk' || anim === 'jump' || anim === 'ladder' ? {} : { scrub: S.scrub ? S.scrub(k) : S.back ? 1 - k * 0.999 : k }); if (k >= 1) { this.seq = null; P.control = null; S.end(); }
  }
  ashore() { const P = this.g.player; P.control = null; this.swim = null; P.onGround = true; P.vy = 0; P.landT = 0; P.outT = 0; if (P.vel) P.vel.x = P.vel.z = 0; P.fireT = Math.max(P.fireT, 0.3); }
  // up a ladder hand over hand, then a knee over the top
  climb(l) {
    const P = this.g.player, p = P.ped.pos, h = Math.atan2(-l.n, 0), foot = { x: l.x + l.n * 0.55, z: l.z, y: Math.max(p.y, WATER_Y - 1.2), h }, top = { x: l.x + l.n * 0.55, z: l.z, y: l.y - 0.95, h }, land = { x: l.x - l.n * 0.85, z: l.z, y: l.y, h }; this.swim = null; this.drip = Math.max(this.drip || 0, 5);
    const copy = () => ({ x: p.x, y: p.y, z: p.z });
    this.start({ dur: 0.35, anim: 'ladder', from: copy(), to: () => foot, end: () => this.start({ dur: (top.y - foot.y) / 1.25 + 0.05, anim: 'ladder', from: copy(), to: () => top, v: (k) => k, eye: -0.4, end: () => this.start({ dur: 0.95, anim: 'pullout', from: copy(), to: () => land, scrub: (k) => 0.18 + k * 0.82, v: (k) => smooth(clamp(k / 0.62, 0, 1)), h: (k) => smooth(clamp((k - 0.3) / 0.6, 0, 1)), end: () => this.ashore() }) }) });
  }
  hoist(e) { const p = this.g.player.ped.pos; this.swim = null; this.drip = 5; this.splash(p.x, p.z, 0.3, true); this.start({ dur: 1.35, anim: 'pullout', from: { x: e.ex, y: Math.max(p.y, WATER_Y - STAND), z: e.ez }, to: () => e, v: (k) => smooth(clamp((k - 0.08) / 0.52, 0, 1)), h: (k) => smooth(clamp((k - 0.4) / 0.5, 0, 1)), eye: -0.35, end: () => this.ashore() }); }

  // ---------- in the water ----------
  plunge(vy = 0) {
    const g = this.g, P = g.player, p = P.ped.pos; if (P.dead) return; const k = clamp(-vy / 7, 0, 1.3), V = P.vel || { x: 0, z: 0 }; P.endGesture(); P.enterT = 0; P.enterLabel = null; P.lunge = P.pendingHit = P.pendingShove = null; P.setWeapon('fists'); P.aiming = P.sprinting = false; P.downT = 0; const q = P.ped; q.lying = false; q.down = 0; q.kvx = q.kvz = q.kvy = 0; q.spinDur = 0; q.landed = 0; q.stagger = 0; P.onGround = true; P.vy = 0; P.control = 'water';
    if (g.hud.choosing) { g.interact.dialogPed = null; g.hud.dialog(null); }
    p.y = clamp(p.y, WATER_Y - 2, WATER_Y - 0.3); this.swim = { vx: V.x * 0.5, vz: V.z * 0.5, y: p.y - (WATER_Y - STAND), vy: Math.max(-4.5, vy * 0.55), m: 0, ph: 0, t: 0 }; this.drip = 6; if (k > 0.05) this.splash(p.x, p.z, 0.5 + k * 0.7); else this.foam(p.x, p.z, 5, 1, 0.3);
    if (!this.taught) { this.taught = true; g.toast('Hold <b>Shift</b> to swim faster. Docks and ladders get you out.'); }
  }
  // nearest place on dry land, and the water below it
  nearestShore(x, z) { let b = null, bd = 1e9; for (const l of LADDERS) { const d = hyp(l.x - x, l.z - z); if (d < bd) { bd = d; b = { x: l.x - l.n * 0.9, z: l.z, wx: l.x + l.n * 0.6, h: Math.atan2(-l.n, 0) }; } } for (const d of DOCKS) { const D = hyp(d.x - x, d.z - z); if (D < bd) { bd = D; b = { x: d.x, z: d.z, wx: d.x + d.n * (WALK / 2 + 0.6), h: Math.atan2(-d.n, 0) }; } } return b; }
  // a dock edge or ladder close enough to grab
  wayOut(x, z) {
    for (const l of LADDERS) if (Math.abs(l.z - z) < 1.7 && (x - l.x) * l.n > -0.2 && (x - l.x) * l.n < 1.9) return { ladder: l };
    for (const d of DOCKS) { const f = d.float; if (x < f.x0 - 1.4 || x > f.x1 + 1.4 || z < f.z0 - 1.4 || z > f.z1 + 1.4) continue; const cx = clamp(x, f.x0, f.x1), cz = clamp(z, f.z0, f.z1), dx = x - cx, dz = z - cz, l = hyp(dx, dz); if (l < 0.02) continue; const nx = Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) : 0, nz = nx ? 0 : Math.sign(dz); return { x: clamp(cx, f.x0 + 0.6, f.x1 - 0.6), z: clamp(cz, f.z0 + 0.6, f.z1 - 0.6), y: DECK, h: Math.atan2(-nx, -nz), ex: cx + nx * 0.4, ez: cz + nz * 0.4 }; } return null;
  }
  climbOut() { const p = this.g.player.ped.pos, e = this.wayOut(p.x, p.z); if (e?.ladder) this.climb(e.ladder); else if (e) this.hoist(e); }
  stroke(dt) {
    const g = this.g, P = g.player, S = this.swim, ped = P.ped, p = ped.pos, inp = g.input; if (P.vehicle || !openWater(p.x, p.z)) { this.swim = null; P.control = null; if (!P.vehicle) p.y = heightAt(p.x, p.z); return; } // moved ashore some other way
    S.t += dt; P.control = 'water'; if (P.gesture) P.endGesture(); P.jack = null; const a = inp.axes(), f = g.camRig.forward(); let mx = f.x * a.y - f.z * a.x, mz = f.z * a.y + f.x * a.x; const l = hyp(mx, mz), move = l > 0.1; if (move) { mx /= l; mz /= l; }
    // easy strokes cost a little, sprinting a lot, and treading water gives some back. Run dry and you start to go under.
    const fast = move && inp.down('ShiftLeft', 'ShiftRight') && P.stamina > 2 && !(this.spent > g.time); P.stamina = clamp(P.stamina - dt * (fast ? 9 - g.state.skills.stamina * 0.04 : move ? 1.5 : -4), 0, 100); if (fast) { g.skill('stamina', dt * 0.5); if (P.stamina <= 2) this.spent = g.time + 3; }
    const weak = P.stamina < 6 && move; if (weak && !g.state.god) { P.health -= dt * 2.2; P.hurtAt = g.time; if (!(this.warned > g.time)) { this.warned = g.time + 12; g.toast('You\'re worn out. Stop and tread water, or get to a ladder.'); } if (P.health <= 0) { P.health = 0; g.wasted(); return; } }
    S.ph += dt * (move ? (fast ? 1.05 : 0.68) : 0); const c = S.ph % 1, surge = fast ? 1 : 0.62 + 0.75 * Math.exp(-(((c - 0.66) / 0.17) ** 2)), sp = !move ? 0 : (fast ? 2.7 : 1.55) * (weak ? 0.6 : 1) * surge, q = Math.min(1, dt * (move ? 2.6 : 1.5)); S.vx += (mx * sp - S.vx) * q; S.vz += (mz * sp - S.vz) * q; if (move) ped.h += angDiff(ped.h, Math.atan2(mx, mz)) * (1 - Math.exp(-dt * 3.4));
    const n = { x: p.x + S.vx * dt, z: p.z + S.vz * dt }; g.colliders.wet = true; for (let i = 0; i < 2; i++) g.colliders.resolveCircle(n, 0.42, WATER_Y - 0.4); g.colliders.wet = false; n.x = Math.min(n.x, OUT); n.z = clamp(n.z, -END, END); if (inRiver(n.x)) { p.x = n.x; p.z = n.z; }
    // the player is pushed by hulls, and hurt by fast ones
    let grab = null, gd = 1.8; for (const b of g.vHash.query(p.x, p.z, 9, this._v ||= [])) { if (!b.boat || b.dead) continue; const G0 = b.gap(p.x, p.z, this._g ||= {}); if (G0.in) { const e = { x: p.x + G0.nx * (G0.in + 0.32), z: p.z + G0.nz * (G0.in + 0.32) }; if (this.open(e.x, e.z)) { p.x = e.x; p.z = e.z; } else { p.x -= G0.nx * (b.T.W - G0.in); p.z -= G0.nz * (b.T.W - G0.in); } if (b.speed > 5 && !(this.hitT > g.time)) { this.hitT = g.time + 1; g.combat.hitPlayer(b.speed * 3, b, 'car'); g.audio?.punch?.(); this.splash(p.x, p.z, 0.8); if (P.dead) return; } } if (G0.d < gd && b.speed < 3.5) { gd = G0.d; grab = b; } }
    S.m = damp(S.m, move && hyp(S.vx, S.vz) > 0.35 ? 1 : 0, 7, dt); const bob = Math.sin(this.time * 1.7) * 0.03 + (S.m > 0.5 && !fast ? 0.06 * Math.exp(-(((c - 0.5) / 0.14) ** 2)) : 0) - (weak ? 0.08 : 0); S.vy += (-S.y * 26 - S.vy * 5.5) * Math.min(dt, 0.05); S.y += S.vy * Math.min(dt, 0.05); p.y = WATER_Y - lerp(STAND, SWIM, S.m) + bob + S.y; const v = hyp(S.vx, S.vz); ped.speed = v; ped.air = false;
    ped.char.pose(dt, S.m < 0.4 ? 'tread' : fast ? 'swim' : 'breast', 0, S.m < 0.4 ? { lookYaw: clamp(angDiff(ped.h, Math.atan2(f.x, f.z)), -1, 1) } : { scrub: c }); ped.char.root.rotation.y = ped.h;
    this.wake?.lay(this, p.x + Math.sin(ped.h) * 0.3 * S.m, p.z + Math.cos(ped.h) * 0.3 * S.m, Math.sin(ped.h), Math.cos(ped.h), 0.5, clamp(v / 3, 0, 1) * 0.34); const beat = Math.floor(S.ph * (fast ? 2 : 1)); if (beat !== S.beat) { S.beat = beat; const s = beat % 2 ? 1 : -1; if (fast) this.splash(p.x + Math.sin(ped.h) * 0.8 + Math.cos(ped.h) * 0.3 * s, p.z + Math.cos(ped.h) * 0.8 - Math.sin(ped.h) * 0.3 * s, 0.12, true); else this.foam(p.x + Math.sin(ped.h) * 0.7, p.z + Math.cos(ped.h) * 0.7, 2, 0.6, 0.2, 0.25); g.audio?.burst?.({ dur: 0.3, freq: 900, type: 'bandpass', q: 0.6, gain: fast ? 0.16 : 0.1 }); }
    if (S.t < 0.5 || g.ui.blocking || g.phone?.open) return; const e = this.wayOut(p.x, p.z), hint = []; if (e) hint.push('<kbd>E</kbd>Climb out'); if (grab) hint.push(`<kbd>F</kbd>${grab.skipper ? 'Take the' : 'Climb into the'} ${grab.T.name}`); if (hint.length) g.hud.prompt(hint.join('  ')); if (grab && inp.hit('KeyF')) this.board(grab); else if (e && inp.hit('KeyE', 'Space')) this.climbOut();
  }
  // out cold in the water: float for a bit, then go under
  adrift(dt) { const p = this.g.player.ped, y = this.deadT = (this.dead === p ? this.deadT : 0) + dt; this.dead = p; p.lying = false; p.pos.y = damp(p.pos.y, Math.max(BED, WATER_Y - 0.3 - Math.max(0, y - 3) * 0.3), 5, dt); p.char.pose(dt, 'adrift'); p.char.root.rotation.y = p.h; }

  // ---------- cars that end up in the river ----------
  sinkCars(dt, p) {
    const g = this.g, P = g.player;
    for (const v of g.vehicles) if (!v.boat && !v.float && Math.abs(v.x) > 680 && inRiver(v.x) && v.y > -3 && heightAt(v.x, v.z) === BED && v.mode !== 'traffic') { v.float = { t: 0, vy: 0, wet: false }; v.sunk = true; v.step = () => {}; v.ground = () => {}; this.cars.push(v); }
    for (const v of [...this.cars]) {
      const F = v.float, mine = P.vehicle === v, st = Math.min(dt, 0.05); v.rest = 0; v.fireT = 0; v.siren = false; const top = WATER_Y - 0.62 - Math.max(0, F.wet ? F.t - 2.6 : 0) * 0.34;
      if (!F.wet) { F.vy -= 14 * st; v.y += F.vy * st; v.gp = damp(v.gp || 0, 0.34, 2.5, dt); if (v.y < WATER_Y - 0.35) { F.wet = true; F.t = 0; this.splash(v.x + Math.sin(v.h) * 1.6, v.z + Math.cos(v.h) * 1.6, 1.5); this.splash(v.x - Math.sin(v.h), v.z - Math.cos(v.h), 1.2, true); if (mine) { g.fx.shake = Math.max(g.fx.shake, 0.5); P.ped.char.jolt(0, 1, 5); } } }
      else { F.t += dt; F.vy += ((top - v.y) * 16 - F.vy * 4.5) * st; v.y += F.vy * st; const n = clamp((F.t - 1.5) / 7, 0, 1); v.gp = damp(v.gp || 0, 0.06 + n * 0.42 + Math.sin(this.time * 1.6) * 0.02, 2, dt); v.gr = damp(v.gr || 0, Math.sin(this.time * 1.1 + v.id) * 0.03, 2, dt); const k = Math.exp(-dt * 0.9); v.vx *= k; v.vz *= k; v.r *= Math.exp(-dt * 1.5); if (R() < dt * (4 + n * 14)) this.foam(v.x + (R() - 0.5) * 2, v.z + (R() - 0.5) * 3, 1, 0.7, 0.35, 0.26); if (F.t > 1.6 && g.audio?.engCar === v) g.audio.engCar = null; }
      v.gy = 0; v.x += v.vx * dt; v.z += v.vz * dt; v.h -= v.r * dt; v.abandoned = true; const hp = v.health, im = v.onImpact; v.onImpact = null; collideStatic(v, dt); v.onImpact = im; v.health = Math.max(hp, 1); v.fireT = 0; v.x = Math.min(v.x, OUT);
      const under = v.y + v.T.H < WATER_Y + 0.12; if (mine && F.wet) g.hud.prompt('<kbd>F</kbd>Swim out');
      if (under && !v.dead) { if (mine) { P.exit(true); g.toast('You got out just in time.'); } v.dead = true; v.health = 0; v.mode = 'wreck'; this.foam(v.x, v.z, 10, 1.6, 0.6); }
      if (v.y < BED - v.T.H * 0.7 || !g.vehicles.includes(v)) { this.cars.splice(this.cars.indexOf(v), 1); if (P.cars) { const i = P.cars.indexOf(v); if (i >= 0) P.cars.splice(i, 1); } if (g.vehicles.includes(v) && !v.owned && !v.missionCar && !g.missions.active) g.removeVehicle(v); else { v.vx = v.vz = v.r = 0; v.group.visible = false; } }
    }
    if (this.broken.length && this.broken.every((b) => hyp(b.x - p.x, b.z - p.z) > 210)) { for (const b of this.broken) { this.rails.mat[b.i * 16 + 13] = 0; b.box.off = false; } this.rails.dirty = true; this.broken.length = 0; }
  }
  // a car going hard enough takes four metres of railing with it
  breach(box, v, h) {
    if (v.boat || v.mode !== 'player' && !v.abandoned) return false; const vn = -(v.vx * h.nx + v.vz * h.nz); if (vn < 8.5) return box.off; const g = this.g, i = box.rail - 1, x = (box.x0 + box.x1) / 2, z = (box.z0 + box.z1) / 2; box.off = true; const S = g.city.rails; this.rails = S; S.mat[i * 16 + 13] = -60; S.dirty = true; this.broken.push({ i, box, x, z });
    v.vx *= 0.88; v.vz *= 0.88; v.damage(35); v.onImpact?.(9); g.fx.sparks(x, 0.7, v.z, 16); g.audio?.clang?.(x, z, 0.9); this.litter(x, z, v); return true;
  }
  litter(x, z, v) { const g = this.g; for (let i = 0; i < 6; i++) g.fx.spawn(g.fx.parts, x, 0.4 + R() * 0.6, z + (R() - 0.5) * 3.4, v.vx * (0.5 + R() * 0.4), 1.5 + R() * 2.5, v.vz * 0.5 + (R() - 0.5) * 3, 1, 0.12, 0, 0.12, 0.13, 0.14, 1, 0.3, 12); }

  // ---------- River run ----------
  startRun(v) {
    const g = this.g, P = g.player, act = { kind: 'race', run: true, i: 0, t: 0, hold: 3.99, v, update: (dt) => this.race(act, dt), end: () => { P.hold = false; g.scene.remove(act.buoys); act.buoys.dispose(); act.geo.dispose(); } };
    if (!g.interact.begin(act)) return; const B = new Builder(); B.add('b', K.cyl(0.42, 0.5, 0.5, 14), '#d2582a', { pos: [0, 0.12, 0] }); B.add('b', K.cyl(0.1, 0.36, 1.1, 12), '#d2582a', { pos: [0, 0.9, 0] }); B.add('b', K.cyl(0.25, 0.3, 0.2, 12), '#ece8de', { pos: [0, 0.72, 0] }); B.add('b', K.sphere(0.12, 10, 8), '#ece8de', { pos: [0, 1.55, 0] }); act.geo = B.merge(B.parts.b);
    const im = act.buoys = new THREE.InstancedMesh(act.geo, MAT.vc, RUN.length * 2), m = new THREE.Matrix4(); im.frustumCulled = false; RUN.forEach(([x, z], i) => { const a = RUN[Math.max(0, i - 1)], b = RUN[Math.min(RUN.length - 1, i + 1)], l = hyp(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; for (const s of [0, 1]) im.setMatrixAt(i * 2 + s, m.makeTranslation(x + nx * (s ? 9 : -9), WATER_Y, z + nz * (s ? 9 : -9))); }); g.scene.add(im);
    P.hold = true; this.aim(act); g.big('River run', 'Gold 1:42, silver 1:55, bronze 2:20', 2.5);
  }
  aim(a) { const [x, z] = RUN[a.i], g = this.g; g.missions.marker = { x, z }; g.hud.objective(`Buoy gate ${a.i + 1} of ${RUN.length}`); }
  race(a, dt) {
    const g = this.g, P = g.player, W = g.state.water ??= {}; if (P.vehicle !== a.v) { g.toast('River run abandoned.'); return g.interact.endAct(); }
    if (a.hold > 0) { const n = Math.floor(a.hold); a.hold -= dt; if (n !== a.last) { a.last = n; if (n > 0) { g.big(String(n), '', 0.7); g.audio.beep(520, 0.12, 0.12, 'sine'); } } if (a.hold <= 1) { a.hold = 0; P.hold = false; g.big('Go', '', 0.8); g.audio.beep(1040, 0.35, 0.14, 'sine'); } return; }
    a.t += dt; g.hud.timer(a.t); if (a.t > 400) { g.toast('The river run timed out.'); return g.interact.endAct(); } const c = RUN[a.i]; if (hyp(c[0] - a.v.x, c[1] - a.v.z) > 12) return; g.audio.beep(990, 0.08, 0.1, 'sine'); if (++a.i < RUN.length) return this.aim(a);
    const M = MEDALS.find((m) => a.t < m[0]), pay = M?.[2] || 0, best = !W.best || a.t < W.best; if (best) W.best = +a.t.toFixed(1); g.state.cash += pay; if (pay) g.audio.cash(); g.big(M ? M[1] : 'Finished', `${a.t.toFixed(1)} s${pay ? `, +${fmtMoney(pay)}` : ''}${best ? ', your best' : ''}`, 4); g.skill('driving', M ? 4 : 2); g.interact.endAct();
  }

  // ---------- menus and prompts ----------
  inCar(v) {
    if (!v.boat || !v.T.motor || v.speed > 3) return; const d = DOCKS.find((q) => hyp(q.x - v.x, q.z - v.z) < 24), g = this.g; if (!d) return; const o = [];
    if (d.id === 'landing') o.push(['River run (time trial)', () => this.startRun(v)]);
    if (v.fuel < v.fuelMax * 0.9) { const cost = Math.ceil((v.fuelMax - v.fuel) * 1.4); o.push([`Fill up (${fmtMoney(cost)})`, () => { if (g.state.cash < cost) return g.toast('Not enough cash.'); g.state.cash -= cost; v.fuel = v.fuelMax; g.audio.cash(); g.toast('Tank full.'); }]); } return o;
  }
  icons() { return this._icons ||= DOCKS.map((d) => ({ x: d.x, z: d.z, c: '#7cc4e8', t: 'B', small: d.id !== 'landing', label: d.id === 'landing' ? "Penn's Landing dock (River run)" : d.name })); }
  brief() { const b = this.g.state.water?.best; return [['River run', `Get in a motorboat at the Penn's Landing dock and press E. Beat 1:42 for gold.${b ? ` Your best is ${b.toFixed(1)} s.` : ''}`], ['Out on the river', 'Kayaks at Boathouse Row, motorboats at the docks marked B.']]; }
  stats() { const b = this.g.state.water?.best; return b ? [['River run, best time', `${b.toFixed(1)} s`]] : []; }
  controls() { return [['W A S D, Shift', 'In the water: swim, swim faster'], ['E', 'Climb out at a dock or ladder'], ['W S, A D', 'In a boat: throttle and reverse, steer'], ['F', 'Get in a boat, step ashore or jump in']]; }
}

