// Two-wheelers: types, procedural models, how they sit on the road (lean, wheelie, kickstand) and how a person rides them.
// vehicles.js hands over to this file wherever a car and a bike differ; anything with T.bike set comes through here.
// Space: +z forward, +y up, +x the rider's left, origin on the road halfway between the axles.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint } from './kit.js';
import { Character, randomLook, charactersReady } from './character.js';
import { heightAt } from './city.js';
import { clamp, lerp, damp, angDiff, hyp } from './util.js';
import { colliders } from './map.js';
import { LITE } from './lite.js';

// ---- types. bike: rides on two wheels. pedal: you are the engine. pitch: engine note. wheelie: how high the front comes up
export const BIKES = {
  street:  { name: 'Delco 600', cls: 'Bike', bike: true, L: 2.05, W: 0.7, H: 1.12, m: 270, P: 58e3, vmax: 62, mu: 0.86, B: 9, C: 1.4, E: 0.3, hcg: 0.55, drive: 'R', steer: 0.6, colors: ['#a51c1c', '#1c4f9c', '#e6e3da', '#1b1c20', '#d9641b'], seats: 2, fuel: 17, hp: 480, pitch: 1.65, wheelie: 0.16 },
  cruiser: { name: 'Passyunk Cruiser', cls: 'Bike', bike: true, L: 2.3, W: 0.84, H: 1.12, m: 340, P: 46e3, vmax: 48, mu: 0.8, B: 7, C: 1.45, E: 0.5, hcg: 0.5, drive: 'R', steer: 0.55, colors: ['#16171a', '#5a1620', '#23344f', '#c9c0a8'], seats: 2, fuel: 19, hp: 560, pitch: 0.82, wheelie: 0.03 },
  dirt:    { name: 'Kensington 250', cls: 'Bike', bike: true, L: 2.05, W: 0.8, H: 1.2, m: 190, P: 25e3, vmax: 36, mu: 0.84, B: 8, C: 1.4, E: 0.3, hcg: 0.62, drive: 'R', steer: 0.72, colors: ['#1f6b34', '#c8361c', '#1d56a8', '#d8a51c'], seats: 1, fuel: 9, hp: 420, pitch: 1.95, wheelie: 0.36 },
  bicycle: { name: 'Quaker City bike share', cls: 'Bicycle', bike: true, pedal: true, L: 1.8, W: 0.62, H: 1.12, m: 98, P: 1700, vmax: 14, mu: 0.7, B: 7, C: 1.4, E: 0.3, hcg: 0.6, drive: 'R', steer: 0.75, colors: ['#1f6fc0'], seats: 1, fuel: 100, hp: 400 },
};
export const MOTOS = ['street', 'street', 'cruiser', 'cruiser', 'dirt'];

// ---- frames. R wheel radius (front, rear), tw tyre half width, az/bz axles, rake and L: steering head above the front axle,
// off: how far the axle sits ahead of the steering axis. hip: the rider's hip bone. grip is in the steering frame.
const FRAME = {
  street:  { Rf: 0.3, Rr: 0.315, tf: 0.062, tr: 0.086, az: 0.7, bz: 0.7, rake: 0.42, L: 0.66, off: 0.035, hip: [0, 0.9, -0.2], lean: 0.95, grip: [0.315, 0.03, -0.02], tip: 0.62, peg: [0.2, 0.4, -0.27], hip2: [0, 1.0, -0.55], peg2: [0.2, 0.52, -0.46], stand: -0.17, reach: [0.3, 0, 0.02] },
  cruiser: { Rf: 0.335, Rr: 0.32, tf: 0.06, tr: 0.088, az: 0.86, bz: 0.76, rake: 0.56, L: 0.76, off: 0.03, hip: [0, 0.76, -0.24], lean: 0.06, tip: 0.52, grip: [0.4, 0.145, -0.33], peg: [0.27, 0.32, 0.42], hip2: [0, 0.87, -0.62], peg2: [0.23, 0.37, -0.36], stand: -0.17, reach: [0.36, 0, 0.12] },
  dirt:    { Rf: 0.345, Rr: 0.33, tf: 0.046, tr: 0.06, az: 0.73, bz: 0.72, rake: 0.46, L: 0.74, off: 0.03, hip: [0, 0.96, -0.14], lean: 0.34, tip: 0.62, grip: [0.385, 0.13, -0.05], peg: [0.2, 0.41, -0.12], hip2: [0, 1.0, -0.45], peg2: [0.2, 0.48, -0.3], stand: -0.2, reach: [0.26, 0, 0.06] },
  bicycle: { Rf: 0.325, Rr: 0.325, tf: 0.024, tr: 0.024, az: 0.55, bz: 0.55, rake: 0.36, L: 0.66, off: 0.045, hip: [0, 0.99, -0.29], lean: 0.32, tip: 0.36, grip: [0.29, 0.19, -0.13], peg: null, stand: -0.13, reach: [0.24, 0, 0.0], crank: [0, 0.3, -0.03], arm: 0.165 },
};
for (const k in FRAME) { const F = FRAME[k], c = Math.cos(F.rake), s = Math.sin(F.rake); F.head = [0, F.Rf + F.L * c - F.off * s, F.az - F.L * s - F.off * c]; }

// ---------------------------------------------------------------- shapes
const V = (a) => new THREE.Vector3(...a);
// a smooth body through cross-sections [z, y, half width, half height, taper (narrower on top)]
function loft(secs, { seg = 16, pow = 2.6, sub = 4 } = {}) {
  const S = []; const n = secs.length, at = (i, k) => secs[clamp(i, 0, n - 1)][k] ?? 0;
  for (let i = 0; i < n - 1; i++) for (let q = 0; q < sub; q++) { const t = q / sub, r = []; for (let k = 0; k < 5; k++) { const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k); r.push(k === 0 ? lerp(b, c, t) : Math.max(k === 2 || k === 3 ? 0.002 : -9, 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t))); } S.push(r); }
  S.push([0, 1, 2, 3, 4].map((k) => at(n - 1, k)));
  const pos = [], idx = []; for (const [z, y, w, h, tp] of S) for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), px = Math.sign(c) * Math.abs(c) ** (2 / pow), py = Math.sign(s) * Math.abs(s) ** (2 / pow); pos.push(px * w * (1 - tp * py), y + py * h, z); }
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  for (const e of [0, S.length - 1]) { const o = pos.length / 3; pos.push(0, S[e][1], S[e][0]); for (let j = 0; j < seg; j++) { const a = e * seg + j, b = e * seg + (j + 1) % seg; idx.push(o, ...(e ? [a, b] : [b, a])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const tube = (pts, r, seg = 8, n = pts.length * 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), false, 'centripetal'), n, r, seg, false);
const Y = new THREE.Vector3(0, 1, 0);
function rod(a, b, r, r2 = r, seg = 8) { const A = V(a), B = V(b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize())); return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); }
const disc = (r, w, x, y, z, seg = 20) => new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2).translate(x, y, z);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z);
const block = (w, h, d, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z);
// a panel cut from its side outline [[z, y], ...], standing at x, bowed outward in the middle
function plate(pts, x, th, bow = 0) {
  const s = new THREE.Shape(); pts.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y))); const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelSize: Math.min(0.01, th * 0.45), bevelThickness: Math.min(0.01, th * 0.45), bevelSegments: 2 });
  g.translate(0, 0, -th / 2).rotateY(-Math.PI / 2); if (bow) { const p = g.attributes.position, ys = pts.map((q) => q[1]), a = Math.min(...ys), b = Math.max(...ys); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sign(x) * bow * Math.sin(clamp((p.getY(i) - a) / (b - a), 0, 1) * Math.PI)); g.computeVertexNormals(); }
  return g.translate(x, 0, 0);
}
// mudguard: an arc of angle a0..a1 (0 = straight up, + = forward) round an axle, curved across its width
function guard(R, w, a0, a1, cy, cz, drop = 0.35) {
  const N = 16, M = 6, pos = [], idx = []; for (const o of [0, 1]) for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const a = lerp(a0, a1, i / N), k = j / M * 2 - 1, r = R - Math.abs(k) ** 2.4 * w * drop - o * 0.006; pos.push(k * w, cy + Math.cos(a) * r, cz + Math.sin(a) * r); }
  const q = (N + 1) * (M + 1); for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + 1, c = a + M + 1, d = c + 1; idx.push(a, c, b, b, c, d, a + q, b + q, c + q, b + q, d + q, c + q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// collects painted parts by material: p body colour, v matte (own colours), m bare metal (own colours), h headlight, t tail light
const ORDER = ['p', 'v', 'm', 'h'];
class Parts {
  constructor() { this.k = {}; }
  add(key, geo, color = '#fff') { (this.k[key] ||= []).push(paint(geo, color)); return this; }
  both(key, make, color) { for (const s of [1, -1]) this.add(key, make(s), color); return this; }
  done() { const keys = ORDER.filter((k) => this.k[k]), geo = mergeGeometries(keys.map((k) => mergeGeometries(this.k[k], false)), true); geo.computeBoundingSphere(); return { geo, keys }; }
  one(key) { return mergeGeometries(this.k[key], false); }
}

// ---------------------------------------------------------------- wheels
function wheel(kind, front) {
  const F = FRAME[kind], R = front ? F.Rf : F.Rr, t = front ? F.tf : F.tr, P = new Parts(), dark = '#17181a', moto = kind !== 'bicycle', tyre = moto ? t * 0.95 : t;
  const T = new THREE.TorusGeometry(R - tyre, tyre, 10, 36); T.rotateY(Math.PI / 2); P.add('v', T, dark);
  const rr = R - tyre * (moto ? 1.75 : 1.7), rim = new THREE.TorusGeometry(rr, moto ? 0.014 : 0.009, 6, 36); rim.scale(1, 1, moto ? 2.6 : 1.6).rotateY(Math.PI / 2); P.add('m', rim, kind === 'street' ? '#26272b' : '#c9ccd1');
  if (kind === 'street') { // cast wheel, five forked spokes
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const b = new THREE.BoxGeometry(0.03, rr - 0.04, 0.026); b.translate(0, (rr + 0.04) / 2, 0); b.rotateX(s * 0.09); b.rotateX(i / 5 * Math.PI * 2 + s * 0.1); P.add('m', b, '#2c2d31'); }
    P.add('m', disc(0.045, t * 1.5, 0, 0, 0, 14), '#3a3b40');
  } else { // laced: spokes leave the hub at a tangent and cross
    const n = LITE.on ? 20 : moto ? 32 : 28, hub = moto ? 0.05 : 0.026, hw = moto ? 0.05 : 0.032;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, d = (i % 4 < 2 ? 1 : -1) * 0.55, s = i % 2 ? 1 : -1; P.add('m', rod([s * hw, Math.cos(a + d) * hub, Math.sin(a + d) * hub], [s * 0.004, Math.cos(a) * rr, Math.sin(a) * rr], 0.0024, 0.0024, 3), '#d4d7db'); }
    P.add('m', disc(hub * 0.72, hw * 2.3, 0, 0, 0, 14), '#8d9095'); for (const s of [-1, 1]) P.add('m', disc(hub * 1.1, 0.006, s * hw, 0, 0, 16), '#a9acb1');
    if (!moto) P.add('v', block(0.012, 0.05, 0.02, 0.0, rr * 0.62, 0), '#d8641a'); // spoke reflector
  }
  if (moto) for (const s of front && kind === 'street' ? [-1, 1] : [front ? 1 : -1]) { const r = front ? 0.15 : 0.11, g = new THREE.RingGeometry(r * 0.62, r, 30, 1).rotateY(Math.PI / 2); for (const q of [-1, 1]) { const h = g.clone(); if (q < 0) h.rotateY(Math.PI); P.add('m', h.translate(s * (t + 0.012) + q * 0.002, 0, 0), '#9a9da2'); } P.add('m', disc(r * 0.64, 0.008, s * (t + 0.01), 0, 0, 16), '#4a4b50'); }
  if (moto && !front) P.add('m', new THREE.TorusGeometry(0.1, 0.009, 5, 26).rotateY(Math.PI / 2).translate(t + 0.022, 0, 0), '#6f7277').add('m', disc(0.095, 0.006, t + 0.022, 0, 0, 20), '#3c3d42'); // rear sprocket
  return P.done();
}

// ---------------------------------------------------------------- bodies
const BLK = '#1a1b1d', DARK = '#26272a', ALU = '#a6a9ae', STEEL = '#c6c9ce', SEAT = '#1d1c1c', RUB = '#121315';
// springs, chains and engines that the motorcycles share
function drivetrain(P, F, E) {
  const [px, py, pz] = E.pivot, r = F.Rr, z = -F.bz, x = F.tr + 0.045; // swingarm, axle, chain run and its guard, on the left
  P.both('m', (s) => tube([[s * (px + 0.02), py, pz], [s * x, lerp(py, r, 0.55) + 0.02, lerp(pz, z, 0.55)], [s * x, r, z - 0.03]], 0.024, 8, 10), E.arm || ALU).add('m', rod([-x - 0.02, r, z], [x + 0.02, r, z], 0.014), STEEL).add('m', rod([-px, py, pz], [px, py, pz], 0.03), DARK);
  if (E.chain !== false) { const cx = F.tr + 0.022, sx = [cx, E.sprocket[0], E.sprocket[1]]; for (const s of [1, -1]) P.add('m', rod([cx, r + s * 0.1, z], [sx[0], sx[1] + s * 0.045, sx[2]], 0.0075, 0.0075, 5), '#4d4438'); P.add('v', plate([[z - 0.02, r + 0.135], [sx[2] - 0.08, sx[1] + 0.085], [sx[2] - 0.08, sx[1] + 0.055], [z - 0.02, r + 0.108]], cx + 0.006, 0.02), BLK).add('m', disc(0.05, 0.012, cx, sx[1], sx[2], 16), '#55565b'); }
}
function engineSingle(P, x, y, z, k = 1) { // crankcase, finned barrel and head leaning forward
  P.add('m', loft([[z - 0.17, y, 0.075, 0.08], [z - 0.08, y, 0.105, 0.115], [z + 0.06, y, 0.11, 0.125], [z + 0.15, y - 0.01, 0.07, 0.075]], { pow: 3.2 }), '#7d8086').both('m', (s) => disc(0.085, 0.03, s * 0.12, y, z + 0.03, 22), '#9da0a5').both('m', (s) => disc(0.06, 0.02, s * 0.118, y + 0.01, z - 0.1, 18), '#8a8d92');
  for (let i = 0; i < 7; i++) P.add('m', block(0.16 * k, 0.009, 0.16 * k, x, y + 0.14 + i * 0.026, z + 0.05 + i * 0.006, -0.22), i < 5 ? '#6d7075' : '#85888d'); P.add('m', block(0.11, 0.2, 0.11, x, y + 0.2, z + 0.055, -0.22), '#4d4f54').add('m', block(0.13, 0.05, 0.13, x, y + 0.335, z + 0.09, -0.22), '#8d9095');
}
const pegs = (P, p, len = 0.09, r = 0.013) => P.both('v', (s) => rod([s * (p[0] - len * 0.55), p[1] - 0.012, p[2] + 0.1], [s * (p[0] + len * 0.6), p[1] - 0.01, p[2] + 0.1], r), RUB).both('m', (s) => rod([s * (p[0] - len * 0.5), p[1] - 0.012, p[2] + 0.1], [s * 0.1, p[1] + 0.05, p[2] + 0.04], 0.011), ALU);
const levers = (P, p) => P.add('m', rod([p[0] - 0.03, p[1] - 0.02, p[2] + 0.12], [p[0] - 0.02, p[1] - 0.0, p[2] + 0.24], 0.006), STEEL).add('m', rod([-p[0] + 0.03, p[1] - 0.02, p[2] + 0.12], [-p[0] + 0.02, p[1] - 0.01, p[2] + 0.25], 0.007), STEEL); // shifter left, brake right
const kick = (P, x, y, z, w = 0.13) => P.add('k', rod([x, y, z], [x + w, 0.045, z - 0.1], 0.011), DARK).add('k', block(0.05, 0.012, 0.06, x + w + 0.005, 0.04, z - 0.1), DARK); // side stand: only out when parked

const BODY = {
  street(P, F) {
    const M = '#2b2c30';
    // twin spars from the steering head to the swingarm pivot, with the engine hung under them
    P.both('m', (s) => loft([[-0.2, 0.5, 0.022, 0.07], [-0.1, 0.62, 0.024, 0.062], [0.12, 0.76, 0.024, 0.052], [0.32, 0.86, 0.022, 0.05]], { pow: 4, seg: 10 }).translate(s * 0.125, 0, 0), '#8c8f95').add('m', rod([0, F.head[1] - 0.1, F.head[2] + 0.04], [0, F.head[1] + 0.03, F.head[2] - 0.02], 0.036), '#777a80');
    P.add('m', loft([[-0.2, 0.4, 0.1, 0.1], [-0.05, 0.4, 0.13, 0.14], [0.14, 0.44, 0.14, 0.15], [0.27, 0.5, 0.12, 0.1]], { pow: 3.4 }), '#4a4c51').both('m', (s) => disc(0.085, 0.03, s * 0.15, 0.4, 0.0, 22), '#6d7076').both('m', (s) => disc(0.055, 0.024, s * 0.145, 0.42, 0.14, 18), '#6d7076').add('m', block(0.27, 0.13, 0.17, 0, 0.62, 0.2, -0.3), '#5b5d63');
    P.add('v', block(0.3, 0.26, 0.05, 0, 0.55, 0.4, 0.2), '#101113'); for (let i = 0; i < 9; i++) P.add('m', block(0.29, 0.005, 0.054, 0, 0.44 + i * 0.026, 0.418 - i * 0.005, 0.2), '#34363a'); // radiator
    P.both('p', (s) => loft([[-0.2, 0.3, 0.012, 0.03], [-0.08, 0.31, 0.026, 0.07], [0.08, 0.37, 0.034, 0.135], [0.22, 0.47, 0.038, 0.2], [0.34, 0.6, 0.038, 0.22], [0.46, 0.74, 0.034, 0.17], [0.58, 0.85, 0.022, 0.07]], { pow: 2.3, seg: 22, sub: 5 }).translate(s * 0.178, 0, 0)); // side fairing with two vents
    for (const [z, y, a] of [[0.36, 0.7, 0.05], [0.33, 0.645, 0.062], [0.3, 0.59, 0.062]]) P.both('v', (s) => ball(a, 0, 0, 0, 0.1, 0.17, 1).rotateX(-0.5).translate(s * 0.213, y, z), '#0b0c0e');
    P.both('v', (s) => loft([[0.0, 0.29, 0.01, 0.012], [0.18, 0.4, 0.012, 0.012], [0.4, 0.66, 0.01, 0.01]], { pow: 2.2 }).translate(s * 0.211, 0, 0), '#e9e7df');
    P.add('p', loft([[-0.1, 0.23, 0.06, 0.03], [0.1, 0.235, 0.14, 0.045], [0.3, 0.32, 0.13, 0.05], [0.4, 0.42, 0.1, 0.03]], { pow: 3 }));
    // nose: narrow, two lamps under a brow, a dark screen above
    P.add('p', loft([[0.4, 0.92, 0.16, 0.1, 0.25], [0.56, 0.9, 0.17, 0.1, 0.3], [0.7, 0.86, 0.13, 0.075, 0.3], [0.8, 0.825, 0.06, 0.035, 0.2]], { pow: 2.5 })).both('h', (s) => ball(0.05, s * 0.085, 0.862, 0.725, 1.15, 0.42, 0.9)).both('v', (s) => ball(0.06, s * 0.086, 0.858, 0.712, 1.2, 0.55, 0.85), '#0c0d0f');
    P.add('v', loft([[0.4, 1.06, 0.1, 0.035, 0.4], [0.5, 1.035, 0.115, 0.04, 0.4], [0.62, 0.975, 0.105, 0.03, 0.4], [0.7, 0.925, 0.07, 0.012, 0.3]], { pow: 2.2 }), '#15191f').add('v', block(0.15, 0.075, 0.03, 0, 1.0, 0.42, -0.7), '#0b0c0e');
    // tank, seat, tail
    P.add('p', loft([[-0.11, 0.815, 0.075, 0.045], [-0.03, 0.845, 0.115, 0.075, 0.12], [0.1, 0.875, 0.155, 0.1, 0.25], [0.24, 0.885, 0.145, 0.095, 0.3], [0.33, 0.87, 0.1, 0.06, 0.3]], { pow: 2.4 })).add('m', disc(0.028, 0.012, 0, 0, 0, 18).rotateZ(Math.PI / 2).translate(0, 0.985, 0.2), STEEL);
    P.add('v', loft([[-0.44, 0.87, 0.11, 0.024], [-0.36, 0.83, 0.135, 0.032], [-0.2, 0.808, 0.13, 0.034], [-0.06, 0.82, 0.075, 0.032]], { pow: 3 }), SEAT).add('p', loft([[-0.86, 0.985, 0.035, 0.016], [-0.78, 0.965, 0.07, 0.03], [-0.6, 0.91, 0.115, 0.05], [-0.4, 0.83, 0.13, 0.055], [-0.2, 0.76, 0.1, 0.035]], { pow: 2.6 })).add('v', loft([[-0.72, 0.99, 0.055, 0.014], [-0.6, 0.965, 0.1, 0.022], [-0.46, 0.92, 0.1, 0.024]], { pow: 3 }), SEAT);
    P.add('v', plate([[-0.78, 0.94], [-0.92, 0.76], [-0.94, 0.77], [-0.82, 0.95]], 0, 0.07), BLK).add('m', block(0.13, 0.085, 0.006, 0, 0.8, -0.935, 0.22), '#dfe0dc').both('v', (s) => rod([s * 0.03, 0.88, -0.84], [s * 0.13, 0.88, -0.85], 0.009), BLK).both('h', (s) => ball(0.016, s * 0.135, 0.88, -0.852, 1.3, 1, 1), '#e08a2a');
    P.add('p', guard(F.Rr + 0.035, 0.075, -0.75, 0.55, F.Rr, -F.bz)); drivetrain(P, F, { pivot: [0.11, 0.42, -0.18], sprocket: [0.42, -0.14], arm: '#8c8f95' });
    P.add('m', rod([0, 0.5, -0.24], [0, 0.74, -0.32], 0.02), STEEL); for (let i = 0; i < 6; i++) P.add('m', new THREE.TorusGeometry(0.034, 0.007, 5, 14).rotateX(Math.PI / 2 - 0.32).translate(0, 0.52 + i * 0.034, -0.247 - i * 0.011), '#b5302a');
    // four pipes into one, silencer low on the right
    for (const x of [-0.09, -0.03, 0.03, 0.09]) P.add('m', tube([[x, 0.6, 0.3], [x, 0.5, 0.4], [x * 0.8, 0.32, 0.33], [x * 0.4 - 0.03, 0.27, 0.14]], 0.017, 7, 12), '#7b6a55'); P.add('m', tube([[-0.04, 0.27, 0.16], [-0.1, 0.28, -0.1], [-0.18, 0.34, -0.3]], 0.026, 8, 12), '#8b8e93').add('m', rod([-0.18, 0.34, -0.29], [-0.215, 0.5, -0.66], 0.045, 0.052, 16), '#3a3c41').add('m', rod([-0.215, 0.5, -0.66], [-0.218, 0.512, -0.69], 0.053, 0.046, 16), STEEL).add('v', rod([-0.2183, 0.513, -0.692], [-0.2185, 0.514, -0.694], 0.036, 0.036, 14), '#050505');
    pegs(P, F.peg); levers(P, F.peg); P.both('v', (s) => rod([s * 0.13, F.peg2[1] - 0.01, F.peg2[2] + 0.08], [s * 0.23, F.peg2[1] - 0.01, F.peg2[2] + 0.08], 0.011), RUB); kick(P, 0.12, 0.3, -0.08);
    P.both('v', (s) => tube([[s * 0.13, 0.98, 0.56], [s * 0.2, 1.05, 0.53], [s * 0.27, 1.07, 0.5]], 0.008, 6), BLK).both('v', (s) => ball(0.055, s * 0.29, 1.075, 0.5, 1.15, 0.62, 0.35), BLK).both('m', (s) => disc(0.04, 0.004, 0, 0, 0, 16).rotateY(Math.PI / 2).scale(1.15, 0.62, 1).translate(s * 0.29, 1.075, 0.478), '#cfd6dc'); void M;
    P.add('t', loft([[-0.875, 0.985, 0.045, 0.012], [-0.84, 0.975, 0.055, 0.017]], { pow: 3 }));
  },
  cruiser(P, F) {
    // cradle frame
    const H = F.head, tk = '#17181a'; P.both('m', (s) => tube([[0, H[1] - 0.06, H[2] + 0.02], [s * 0.07, 0.6, 0.42], [s * 0.1, 0.27, 0.34], [s * 0.11, 0.21, 0.05], [s * 0.11, 0.25, -0.24], [s * 0.1, 0.46, -0.32], [s * 0.09, 0.62, -0.3]], 0.016, 8, 40), tk).add('m', tube([[0, H[1] - 0.02, H[2]], [0, 0.82, 0.15], [0, 0.66, -0.12], [0, 0.58, -0.32]], 0.02, 8, 20), tk).add('m', rod([0, H[1] - 0.1, H[2] + 0.06], [0, H[1] + 0.05, H[2] - 0.03], 0.034), tk);
    // V-twin
    const cx = 0, cy = 0.36, cz = 0.06; P.add('m', loft([[-0.2, 0.36, 0.08, 0.1], [-0.12, 0.36, 0.11, 0.125], [0.12, 0.36, 0.115, 0.13], [0.24, 0.36, 0.07, 0.08]], { pow: 3 }), '#74777c').both('m', (s) => disc(0.105, 0.035, s * 0.13, cy, cz + 0.03, 26), '#c2c5ca').both('m', (s) => disc(0.075, 0.03, s * 0.128, cy + 0.01, cz - 0.15, 22), '#b3b6bb');
    for (const [t, dz] of [[0.42, 0.05], [-0.42, -0.02]]) { const c = Math.cos(t), s = Math.sin(t); for (let i = 0; i < 9; i++) { const d = 0.13 + i * 0.024; P.add('m', new THREE.CylinderGeometry(0.076 - (i === 8 ? 0.01 : 0), 0.076, 0.009, 18).rotateX(t).translate(cx, cy + c * d, cz + dz + s * d), '#a9acb1'); } P.add('m', rod([cx, cy + c * 0.08, cz + dz + s * 0.08], [cx, cy + c * 0.34, cz + dz + s * 0.34], 0.056, 0.056, 14), '#3c3e42').add('m', new THREE.SphereGeometry(0.074, 16, 8, 0, 7, 0, 1.4).scale(1, 0.62, 1).rotateX(t).translate(cx, cy + c * 0.345, cz + dz + s * 0.345), '#cfd2d6').add('m', rod([-0.075, cy + 0.08, cz + dz + s * 0.12], [-0.075, cy + c * 0.36, cz + dz + s * 0.36], 0.008), STEEL); }
    P.add('m', disc(0.075, 0.05, -0.13, 0.6, 0.1, 24), '#c9ccd1').add('v', disc(0.05, 0.054, -0.131, 0.6, 0.1, 20), '#202124'); // air cleaner
    // teardrop tank with a console, stepped seat, full fenders
    P.add('p', loft([[-0.17, 0.72, 0.05, 0.04], [-0.05, 0.75, 0.095, 0.075, 0.1], [0.1, 0.785, 0.135, 0.1, 0.2], [0.24, 0.81, 0.13, 0.1, 0.22], [0.34, 0.825, 0.07, 0.06, 0.2]], { pow: 2.2 })).add('m', loft([[-0.08, 0.83, 0.022, 0.012], [0.06, 0.872, 0.036, 0.014], [0.24, 0.905, 0.03, 0.012]], { pow: 2.4 }), STEEL).add('v', disc(0.036, 0.01, 0, 0, 0, 20).rotateZ(Math.PI / 2).rotateX(-0.2).translate(0, 0.898, 0.12), '#0e0f11').both('m', (s) => rod([s * 0.138, 0.775, 0.02], [s * 0.147, 0.8, 0.24], 0.0045, 0.0045, 5), STEEL);
    P.add('v', loft([[-0.46, 0.75, 0.13, 0.05], [-0.38, 0.69, 0.165, 0.04], [-0.24, 0.655, 0.165, 0.038], [-0.12, 0.68, 0.09, 0.035]], { pow: 2.8 }), SEAT).add('v', loft([[-0.78, 0.785, 0.09, 0.025], [-0.66, 0.775, 0.115, 0.034], [-0.5, 0.765, 0.115, 0.034], [-0.42, 0.73, 0.1, 0.03]], { pow: 2.8 }), SEAT);
    P.add('p', guard(F.Rr + 0.055, 0.115, -1.75, 0.62, F.Rr, -F.bz, 0.55)).both('m', (s) => rod([s * 0.125, F.Rr + 0.02, -F.bz], [s * 0.112, 0.7, -0.78], 0.013), STEEL).both('m', (s) => rod([s * 0.15, 0.36, -0.68], [s * 0.13, 0.64, -0.52], 0.016), DARK); for (const s of [1, -1]) for (let i = 0; i < 7; i++) P.add('m', new THREE.TorusGeometry(0.03, 0.007, 5, 14).rotateX(Math.PI / 2 - 0.52).translate(s * (0.149 - i * 0.003), 0.4 + i * 0.033, -0.657 + i * 0.0195), STEEL);
    drivetrain(P, F, { pivot: [0.12, 0.33, -0.28], sprocket: [0.36, -0.16], arm: tk });
    // two long pipes down the right side
    for (const [y, z0, x, r] of [[0.27, 0.3, -0.16, 0.036], [0.36, -0.02, -0.185, 0.036]]) P.add('m', tube([[-0.05, cy + 0.27, cz + (z0 > 0.1 ? 0.24 : -0.12)], [-0.13, cy + 0.2, cz + (z0 > 0.1 ? 0.3 : -0.1)], [x, y + 0.03, z0 > 0.1 ? 0.26 : 0.0], [x, y, z0 > 0.1 ? 0.1 : -0.18]], 0.022, 8, 22), '#d8dadd').add('m', rod([x, y, z0 > 0.1 ? 0.1 : -0.18], [x - 0.005, y + 0.01, -1.0], r, r * 1.12, 16), '#d8dadd').add('v', rod([x - 0.005, y + 0.01, -1.0], [x - 0.005, y + 0.01, -1.002], r * 0.85, r * 0.85, 14), '#060606');
    // forward boards
    P.both('v', (s) => block(0.09, 0.014, 0.24, s * F.peg[0], F.peg[1] - 0.1, F.peg[2] + 0.06, -0.12), RUB).both('m', (s) => rod([s * 0.1, 0.25, F.peg[2] - 0.05], [s * 0.26, F.peg[1] - 0.11, F.peg[2] + 0.04], 0.012), tk); levers(P, [F.peg[0], F.peg[1] - 0.06, F.peg[2] + 0.02]); P.both('v', (s) => rod([s * 0.14, F.peg2[1] - 0.02, F.peg2[2] + 0.08], [s * 0.27, F.peg2[1] - 0.02, F.peg2[2] + 0.08], 0.013), RUB); kick(P, 0.12, 0.25, -0.05);
    P.add('m', block(0.17, 0.1, 0.006, 0, 0.44, -1.155, 0.2), '#dfe0dc').both('m', (s) => rod([0, 0.62, -1.04], [s * 0.17, 0.62, -1.05], 0.009), STEEL).both('h', (s) => ball(0.03, s * 0.18, 0.62, -1.055, 1, 1, 1.2), '#e08a2a').add('t', ball(0.045, 0, 0.64, -1.075, 1.25, 0.9, 0.8));
  },
  dirt(P, F) {
    const H = F.head, fr = '#a9acb1'; P.both('m', (s) => tube([[0, H[1] - 0.02, H[2]], [s * 0.09, 0.84, 0.16], [s * 0.1, 0.66, -0.1], [s * 0.1, 0.42, -0.2]], 0.021, 8, 22), fr).add('m', tube([[0, H[1] - 0.1, H[2] + 0.04], [0, 0.6, 0.36], [0, 0.34, 0.24]], 0.02, 8, 16), fr).both('m', (s) => tube([[s * 0.02, 0.36, 0.25], [s * 0.08, 0.29, 0.1], [s * 0.1, 0.33, -0.18]], 0.016, 8, 16), fr).add('m', rod([0, H[1] - 0.1, H[2] + 0.05], [0, H[1] + 0.04, H[2] - 0.02], 0.03), fr).both('m', (s) => tube([[s * 0.09, 0.72, -0.06], [s * 0.07, 0.86, -0.42], [s * 0.05, 0.92, -0.68]], 0.012, 7, 14), fr);
    engineSingle(P, 0, 0.43, 0.0, 0.92);
    P.add('p', loft([[-0.04, 0.85, 0.05, 0.04], [0.08, 0.86, 0.085, 0.06, 0.2], [0.24, 0.89, 0.1, 0.07, 0.25], [0.34, 0.9, 0.07, 0.045, 0.2]], { pow: 2.5 })).both('p', (s) => loft([[0.04, 0.87, 0.012, 0.04], [0.18, 0.84, 0.024, 0.085], [0.32, 0.79, 0.03, 0.135], [0.42, 0.79, 0.024, 0.1], [0.5, 0.82, 0.01, 0.035]], { pow: 2.4, seg: 20 }).translate(s * 0.135, 0, 0)).both('v', (s) => loft([[0.14, 0.86, 0.004, 0.012], [0.3, 0.83, 0.005, 0.02], [0.42, 0.835, 0.004, 0.01]], { pow: 2.4 }).translate(s * 0.163, 0, 0), '#e9e7df').both('v', (s) => block(0.03, 0.2, 0.15, s * 0.1, 0.72, 0.32, 0.15), '#121315').add('m', disc(0.03, 0.03, 0, 0, 0, 16).rotateZ(Math.PI / 2).translate(0, 0.965, 0.2), BLK);
    // long flat seat over a slim tail, high rear fender, number plates
    P.add('v', loft([[-0.66, 0.945, 0.05, 0.022], [-0.52, 0.93, 0.085, 0.034], [-0.2, 0.89, 0.09, 0.042], [0.06, 0.9, 0.06, 0.036], [0.2, 0.945, 0.045, 0.022]], { pow: 3 }), SEAT).add('p', loft([[-1.02, 0.985, 0.045, 0.008], [-0.9, 0.965, 0.085, 0.016], [-0.7, 0.915, 0.09, 0.03], [-0.5, 0.87, 0.07, 0.03]], { pow: 2.6 })).both('p', (s) => loft([[-0.64, 0.87, 0.01, 0.015], [-0.48, 0.8, 0.018, 0.07], [-0.3, 0.745, 0.022, 0.1], [-0.16, 0.74, 0.018, 0.085], [-0.08, 0.77, 0.008, 0.04]], { pow: 2.5, seg: 18 }).translate(s * 0.108, 0, 0)).both('v', (s) => loft([[-0.46, 0.8, 0.004, 0.035], [-0.34, 0.76, 0.005, 0.06], [-0.2, 0.75, 0.004, 0.05]], { pow: 3 }).translate(s * 0.128, 0, 0), '#e9e7df');
    drivetrain(P, F, { pivot: [0.1, 0.42, -0.18], sprocket: [0.43, -0.13] }); P.add('m', rod([0, 0.46, -0.26], [0, 0.78, -0.18], 0.018), STEEL); for (let i = 0; i < 8; i++) P.add('m', new THREE.TorusGeometry(0.036, 0.007, 5, 14).rotateX(Math.PI / 2 + 0.24).translate(0, 0.5 + i * 0.032, -0.25 + i * 0.008), '#d8a51c');
    P.add('m', tube([[-0.02, 0.74, 0.16], [-0.09, 0.66, 0.27], [-0.13, 0.56, 0.16], [-0.14, 0.62, -0.1], [-0.13, 0.76, -0.32]], 0.02, 8, 26), '#93806a').add('m', rod([-0.13, 0.76, -0.32], [-0.125, 0.87, -0.74], 0.042, 0.048, 14), '#a9acb1').add('m', rod([-0.125, 0.87, -0.74], [-0.124, 0.878, -0.77], 0.046, 0.024, 14), '#4a4c51');
    pegs(P, F.peg, 0.1, 0.015); levers(P, F.peg); kick(P, 0.11, 0.34, -0.1); P.add('v', block(0.13, 0.09, 0.006, 0, 0.87, -1.0, 0.5), '#dfe0dc');
    P.add('t', block(0.07, 0.03, 0.03, 0, 0.955, -1.0));
  },
  bicycle(P, F) {
    const H = F.head, C = F.crank, ra = [0, F.Rr, -F.bz], T = (a, b, r, r2) => P.add('p', rod(a, b, r, r2, 12)), d = Math.sin(F.rake), c = Math.cos(F.rake), lo = [0, H[1] - 0.13 * c, H[2] + 0.13 * d];
    // step-through frame: one fat tube swoops down from the head to the cranks and up to the saddle
    P.add('p', tube([[0, lo[1] + 0.02, lo[2]], [0, 0.62, 0.17], [0, 0.4, 0.07], [0, 0.31, -0.03]], 0.031, 12, 26)).add('p', rod([0, lo[1] - 0.02, lo[2] + 0.01], [0, H[1] + 0.01, H[2]], 0.026, 0.026, 14)); T([0, C[1], C[2]], [0, 0.72, -0.2], 0.024); T([0, 0.5, -0.115], [0, 0.4, 0.07], 0.017);
    P.both('p', (s) => rod([s * 0.03, C[1], C[2] - 0.03], [s * 0.062, ra[1], ra[2]], 0.013, 0.011, 8)).both('p', (s) => rod([s * 0.022, 0.66, -0.19], [s * 0.062, ra[1], ra[2]], 0.011, 0.01, 8)).add('m', disc(0.036, 0.09, 0, C[1], C[2], 18), DARK).add('m', rod([-0.085, ra[1], ra[2]], [0.085, ra[1], ra[2]], 0.009), STEEL);
    P.add('m', rod([0, 0.7, -0.196], [0, 0.89, -0.245], 0.014), STEEL).add('v', loft([[-0.42, 0.915, 0.07, 0.022], [-0.35, 0.92, 0.088, 0.03], [-0.25, 0.915, 0.06, 0.026], [-0.13, 0.905, 0.024, 0.017]], { pow: 2.3 }), SEAT).both('m', (s) => rod([s * 0.03, 0.89, -0.36], [s * 0.022, 0.888, -0.2], 0.005), STEEL);
    // enclosed chain, skirt guard, mudguards, rear rack plate with the number
    P.add('v', loft([[-F.bz - 0.05, F.Rr, 0.01, 0.035], [-F.bz + 0.05, F.Rr, 0.012, 0.05], [-0.2, 0.31, 0.012, 0.06], [-0.05, 0.3, 0.013, 0.098], [0.06, 0.3, 0.012, 0.07], [0.09, 0.3, 0.01, 0.03]], { pow: 2.4, seg: 14 }).translate(-0.062, 0, 0), '#e8e9ea').add('v', guard(F.Rr + 0.032, 0.034, -2.2, 1.15, F.Rr, -F.bz), '#23262b').both('p', (s) => plate([[-0.3, 0.6], [-0.3, 0.42], [-0.42, 0.44], [-0.72, 0.56], [-0.72, 0.62], [-0.5, 0.66]], s * 0.047, 0.004)).both('v', (s) => plate([[-0.36, 0.6], [-0.36, 0.53], [-0.62, 0.575], [-0.62, 0.61]], s * 0.0515, 0.002), '#f2efe6');
    P.add('v', block(0.03, 0.05, 0.03, 0, 0.6, -0.875), BLK); kick(P, 0.03, 0.29, -0.09, 0.1); P.add('t', block(0.045, 0.032, 0.018, 0, 0.605, -0.895));
  },
};
// everything that turns with the bars, in the steering frame (y runs up the steering axis). up: bars and yokes. lo: the part the wheel hangs from
const FORK = {
  street(U, D, F) {
    const x = F.tf + 0.05, L = F.L, o = F.off; U.both('m', (s) => rod([s * x, -0.32, 0], [s * x, 0.03, 0], 0.0235, 0.0235, 12), '#b08a3e').add('m', block(0.25, 0.03, 0.09, 0, 0.0, 0.01), '#2a2b2f').add('m', block(0.25, 0.035, 0.09, 0, -0.17, 0.01), '#2a2b2f');
    U.both('m', (s) => tube([[s * x, 0.035, 0], [s * 0.18, 0.045, 0.0], [s * 0.245, 0.036, -0.012], [s * 0.38, 0.018, -0.03]], 0.0115, 8, 12), BLK).both('v', (s) => rod([s * 0.26, 0.034, -0.014], [s * 0.385, 0.017, -0.031], 0.0175, 0.0175, 10), RUB).both('m', (s) => tube([[s * 0.24, 0.03, 0.02], [s * 0.3, 0.02, 0.05], [s * 0.39, 0.005, 0.035]], 0.0055, 6, 8), STEEL).both('v', (s) => block(0.045, 0.035, 0.03, s * 0.22, 0.055, 0.02), BLK);
    D.both('m', (s) => rod([s * x, -L + 0.0, o * 0.7], [s * x, -0.3, 0], 0.03, 0.027, 12), '#33353a').add('m', rod([-x - 0.02, -L, o], [x + 0.02, -L, o], 0.012), STEEL).both('m', (s) => block(0.03, 0.11, 0.05, s * (x - 0.005), -L + 0.13, -0.045), '#b08a3e').add('p', guard(F.Rf + 0.022, 0.072, -1.15, 0.85, -L, o, 0.5));
  },
  cruiser(U, D, F) {
    const x = F.tf + 0.055, L = F.L, o = F.off; U.both('m', (s) => rod([s * x, -0.36, 0], [s * x, 0.02, 0], 0.024, 0.024, 12), STEEL).both('m', (s) => rod([s * x, -0.3, 0], [s * x, -0.06, 0], 0.034, 0.034, 14), '#17181a').add('m', block(0.27, 0.03, 0.09, 0, 0.0, 0.0), '#c2c5ca').add('m', block(0.27, 0.035, 0.09, 0, -0.16, 0.0), '#17181a');
    // pulled-back bars, round lamp in a chrome shell, clock on top
    U.both('m', (s) => tube([[s * 0.04, 0.03, -0.01], [s * 0.1, 0.12, 0.0], [s * 0.25, 0.19, -0.1], [s * 0.36, 0.165, -0.26], [s * 0.45, 0.125, -0.4]], 0.0125, 8, 24), STEEL).both('v', (s) => rod([s * 0.365, 0.162, -0.265], [s * 0.452, 0.124, -0.403], 0.019, 0.019, 10), RUB).both('m', (s) => tube([[s * 0.36, 0.15, -0.22], [s * 0.41, 0.125, -0.24], [s * 0.475, 0.1, -0.36]], 0.006, 6, 8), STEEL).both('m', (s) => rod([s * 0.35, 0.17, -0.23], [s * 0.38, 0.3, -0.23], 0.005, 0.005, 6), STEEL).both('m', (s) => ball(0.055, s * 0.4, 0.315, -0.23, 1.1, 0.8, 0.3), STEEL);
    const e = F.rake; U.add('m', new THREE.SphereGeometry(0.1, 20, 12, 0, 7, 0, 1.75).rotateX(-Math.PI / 2 + e).translate(0, -0.085, 0.13), '#d8dadd').add('h', new THREE.SphereGeometry(0.094, 20, 6, 0, 7, 0, 0.85).scale(1, 0.55, 1).rotateX(Math.PI / 2 + e).translate(0, -0.105, 0.155)).add('m', new THREE.TorusGeometry(0.094, 0.009, 7, 26).rotateX(e).translate(0, -0.1, 0.165), STEEL).both('h', (s) => ball(0.026, s * 0.19, -0.13, 0.09), '#e08a2a').both('m', (s) => rod([s * 0.1, -0.13, 0.06], [s * 0.18, -0.13, 0.085], 0.007), STEEL);
    D.both('m', (s) => rod([s * x, -L, o * 0.7], [s * x, -0.34, 0], 0.032, 0.03, 12), '#c2c5ca').add('m', rod([-x - 0.02, -L, o], [x + 0.02, -L, o], 0.013), STEEL).add('m', block(0.035, 0.12, 0.05, x - 0.005, -L + 0.13, -0.05), '#55575c').add('p', guard(F.Rf + 0.035, 0.085, -1.7, 0.75, -L, o, 0.6)).both('m', (s) => rod([s * 0.09, -L + 0.05, o], [s * 0.08, -L + F.Rf - 0.0, o - 0.05], 0.006), STEEL);
  },
  dirt(U, D, F) {
    const x = F.tf + 0.055, L = F.L, o = F.off; U.both('m', (s) => rod([s * x, -0.4, 0], [s * x, 0.03, 0], 0.03, 0.03, 12), '#b08a3e').add('m', block(0.25, 0.03, 0.08, 0, 0.0, 0.0), '#3a3c41').add('m', block(0.25, 0.04, 0.08, 0, -0.17, 0.0), '#3a3c41').both('m', (s) => rod([s * 0.045, 0, 0], [s * 0.045, 0.06, 0], 0.013), DARK);
    U.add('m', tube([[-0.42, 0.13, -0.065], [-0.3, 0.135, -0.03], [-0.13, 0.07, 0.0], [0, 0.066, 0.0], [0.13, 0.07, 0.0], [0.3, 0.135, -0.03], [0.42, 0.13, -0.065]], 0.0125, 8, 34), '#3a3c41').add('m', rod([-0.2, 0.1, -0.012], [0.2, 0.1, -0.012], 0.008), '#3a3c41').add('v', loft([[-0.02, 0, 0.09, 0.026], [0.02, 0, 0.09, 0.026]], { pow: 4, sub: 1 }).translate(0, 0.095, -0.012), '#d8a51c').both('v', (s) => rod([s * 0.32, 0.133, -0.036], [s * 0.425, 0.129, -0.067], 0.0185, 0.0185, 10), RUB).both('m', (s) => tube([[s * 0.29, 0.125, 0.0], [s * 0.35, 0.115, 0.035], [s * 0.43, 0.105, 0.01]], 0.0055, 6, 8), STEEL).both('p', (s) => ball(0.06, s * 0.37, 0.115, 0.045, 1.25, 0.8, 0.2));
    // number board with the lamp in it, high front fender
    U.add('v', loft([[-0.012, 0, 0.085, 0.115, -0.12], [0.012, 0, 0.078, 0.105, -0.12]], { pow: 4, sub: 1, seg: 20 }).rotateX(-0.12).translate(0, -0.035, 0.095), '#e9e7df').add('v', ball(0.056, 0, -0.075, 0.1, 1.2, 0.78, 0.4), '#17181a').add('h', ball(0.047, 0, -0.075, 0.108, 1.2, 0.78, 0.45)); U.add('p', loft([[-0.2, 0, 0.045, 0.01], [-0.02, 0.035, 0.085, 0.016], [0.2, 0.025, 0.08, 0.013], [0.4, -0.035, 0.045, 0.008]], { pow: 2.6 }).rotateX(F.rake * 0.62).translate(0, -0.225, 0.08));
    D.both('m', (s) => rod([s * x, -L, o * 0.7], [s * x, -0.38, 0], 0.024, 0.023, 12), '#8d9095').both('p', (s) => rod([s * x, -L + 0.06, o * 0.7 + 0.028], [s * x, -0.42, 0.028], 0.02, 0.02, 8)).add('m', rod([-x - 0.02, -L, o], [x + 0.02, -L, o], 0.012), STEEL).add('m', block(0.03, 0.09, 0.045, x - 0.015, -L + 0.13, -0.045), '#55575c');
  },
  bicycle(U, D, F) {
    const x = 0.05, L = F.L, o = F.off, e = F.rake; D.both('p', (s) => tube([[s * 0.03, -0.17, 0], [s * x, -0.24, 0.002], [s * x, -0.45, 0.012], [s * (x + 0.004), -L, o]], 0.0125, 8, 16)).add('p', block(0.1, 0.03, 0.04, 0, -0.165, 0)).add('m', rod([-0.075, -L, o], [0.075, -L, o], 0.008), STEEL).add('v', guard(F.Rf + 0.032, 0.034, -1.9, 0.75, -L, o), '#23262b');
    U.add('m', rod([0, -0.02, 0], [0, 0.13, -0.005], 0.014), STEEL).add('m', tube([[-0.31, 0.19, -0.17], [-0.24, 0.2, -0.1], [-0.12, 0.17, 0.0], [0, 0.135, 0.01], [0.12, 0.17, 0.0], [0.24, 0.2, -0.1], [0.31, 0.19, -0.17]], 0.0112, 8, 34), '#2a2b2f').both('v', (s) => rod([s * 0.245, 0.2, -0.105], [s * 0.318, 0.188, -0.18], 0.0175, 0.0175, 10), RUB).both('m', (s) => tube([[s * 0.22, 0.185, -0.05], [s * 0.27, 0.165, -0.06], [s * 0.335, 0.155, -0.14]], 0.005, 6, 8), STEEL).add('m', ball(0.026, 0.17, 0.215, -0.035, 1, 0.7, 1), STEEL); // bell on the left
    // front carrier: a dock-share basket, with a lamp in its face
    const B = (g, k = 'v', c = '#23262b') => U.add(k, g.rotateX(e).translate(0, 0.0, 0.0), c), y0 = 0.02, y1 = 0.24, z0 = 0.07, z1 = 0.36; for (const y of [y0, (y0 + y1) / 2, y1]) { const w = lerp(0.13, 0.17, (y - y0) / (y1 - y0)), q = lerp(0.03, 0, (y - y0) / (y1 - y0)); for (const [a, b] of [[[-w, y, z0], [w, y, z0]], [[-w, y, z1 - q], [w, y, z1 - q]], [[-w, y, z0], [-w, y, z1 - q]], [[w, y, z0], [w, y, z1 - q]]]) B(rod(a, b, y === y1 ? 0.008 : 0.004, undefined, 5)); }
    for (let i = 0; i <= 6; i++) { const k = i / 3 - 1; B(rod([k * 0.13, y0, z1 - 0.03], [k * 0.17, y1, z1], 0.0035, undefined, 4)); B(rod([k * 0.13, y0, z0], [k * 0.17, y1, z0], 0.0035, undefined, 4)); for (const s of [-1, 1]) if (i && i < 6) B(rod([s * 0.13, y0, lerp(z0, z1 - 0.03, i / 6)], [s * 0.17, y1, lerp(z0, z1, i / 6)], 0.0035, undefined, 4)); }
    B(block(0.26, 0.012, z1 - z0 - 0.03, 0, y0, (z0 + z1 - 0.03) / 2)); B(rod([0, -0.05, 0.02], [0, y0, 0.16], 0.012)); B(block(0.24, 0.1, 0.008, 0, 0.13, z1 - 0.008), 'p'); B(ball(0.032, 0, 0.045, z1 - 0.01, 1.3, 0.8, 0.8), 'h');
  },
};
function cranks(F) { // both arms and the chainring; the pedals are separate so they stay level
  const P = new Parts(), a = F.arm; for (const s of [1, -1]) P.add('m', rod([s * 0.075, 0, 0], [s * 0.082, -s * a, 0], 0.012, 0.0095, 8), '#8d9095'); P.add('m', rod([-0.08, 0, 0], [0.08, 0, 0], 0.013), DARK).add('m', disc(0.03, 0.01, -0.077, 0, 0, 14), STEEL); return P.one('m');
}
const pedalGeo = () => { const P = new Parts(); P.add('v', block(0.085, 0.018, 0.075, 0, 0, 0), RUB).both('v', (s) => block(0.085, 0.021, 0.008, 0, 0, s * 0.034), '#d8641a'); return P.one('v'); };

// ---------------------------------------------------------------- shared geometry and the far version
const kits = new Map(), farGeo = new Map();
const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), METAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.75 });
function kit(type) {
  let k = kits.get(type); if (k) return k; const F = FRAME[type], b = new Parts(), u = new Parts(), d = new Parts(); BODY[type](b, F); FORK[type](u, d, F);
  k = { F, body: b.done(), tail: b.one('t'), stand: b.one('k'), up: u.done(), lo: d.done(), wf: wheel(type, true), wr: wheel(type, false) }; if (F.crank) { k.crank = cranks(F); k.pedal = pedalGeo(); } kits.set(type, k); return k;
}
// one mesh with the colours baked in, and a simple rider to go with it
function far(type, color) {
  const key = type + color; let g = farGeo.get(key); if (g) return g; const k = kit(type), F = k.F, out = [], c = new THREE.Color(color), m = new THREE.Matrix4(), H = new THREE.Matrix4().makeRotationX(-F.rake).setPosition(...F.head);
  const put = ({ geo, keys }, M, step = 1) => { const q = geo.clone().applyMatrix4(M); q.groups.forEach((r, i) => { const n = keys[i], C = q.attributes.color; if (n === 'p' || n === 'h') for (let j = r.start; j < r.start + r.count; j++) n === 'p' ? C.setXYZ(j, c.r, c.g, c.b) : C.setXYZ(j, 0.95, 0.9, 0.8); }); q.clearGroups(); out.push(q); void step; };
  put(k.body, m); put(k.up, H); put(k.lo, H);
  for (const [R, t, z] of [[F.Rf, F.tf, F.az], [F.Rr, F.tr, -F.bz]]) { out.push(paint(new THREE.TorusGeometry(R - t, t, 5, 16).rotateY(Math.PI / 2).translate(0, R, z), '#17181a')); out.push(paint(disc(type === 'street' ? 0.05 : 0.04, t * 1.4, 0, R, z, 8), '#8d9095')); if (type !== 'bicycle') for (let i = 0; i < 5; i++) out.push(paint(new THREE.BoxGeometry(0.02, R - t, 0.03).translate(0, (R - t) / 2, 0).rotateX(i / 5 * Math.PI * 2).translate(0, R, z), '#55575c')); }
  g = mergeGeometries(out, false); g.computeBoundingSphere(); farGeo.set(key, g); return g;
}
const farRiders = new Map();
function farRider(type) {
  let g = farRiders.get(type); if (g) return g; const F = FRAME[type], p = [], add = (q, c) => p.push(paint(q, c)), [, hy, hz] = F.hip, l = F.lean * 0.8, sh = [0, hy + Math.cos(l) * 0.5, hz + Math.sin(l) * 0.5], gp = gripAt(F, 1, 0);
  add(rod([0, hy - 0.05, hz], [0, sh[1], sh[2]], 0.14, 0.17, 10).scale(1.1, 1, 1), '#2f3542'); add(ball(0.12, 0, sh[1] + 0.24, sh[2] + 0.08, 0.92, 1.1, 1.05), '#16171a');
  for (const s of [1, -1]) { const S = [s * 0.19, sh[1] - 0.02, sh[2]], G = [s * gp.x, gp.y, gp.z], E = [s * (gp.x + 0.03), (S[1] + G[1]) / 2 - 0.1, (S[2] + G[2]) / 2 - 0.05], A = [s * (F.peg?.[0] ?? 0.12), F.peg?.[1] ?? 0.4, F.peg?.[2] ?? 0], K = [s * 0.2, lerp(hy, A[1], 0.4) + 0.06, Math.max(hz, A[2]) + 0.3]; add(rod(S, E, 0.05, 0.045), '#2f3542'); add(rod(E, G, 0.04, 0.035), '#2f3542'); add(rod([s * 0.1, hy, hz], K, 0.08, 0.06), '#23262e'); add(rod(K, A, 0.055, 0.04), '#23262e'); add(block(0.08, 0.07, 0.24, A[0], A[1] - 0.05, A[2] + 0.06), '#17181a'); }
  g = mergeGeometries(p, false); farRiders.set(type, g); return g;
}
const RX = new THREE.Vector3(1, 0, 0), UPV = new THREE.Vector3(0, 1, 0);
function gripAt(F, side, steer) { return new THREE.Vector3(side * F.grip[0], F.grip[1], F.grip[2]).applyAxisAngle(UPV, steer).applyAxisAngle(RX, -F.rake).add(V(F.head)); }

// ---------------------------------------------------------------- building one (from the Vehicle constructor)
export function buildBike(v, M) {
  const T = v.T, k = kit(v.type), F = v.F = k.F, mats = { p: M.paint(v.color), v: VC, m: METAL, h: M.HEAD }, mesh = ({ geo, keys }) => { const m = new THREE.Mesh(geo, keys.map((q) => mats[q])); m.castShadow = m.receiveShadow = true; return m; }, grp = (p, ...kids) => { const g = new THREE.Group(); g.position.set(...p); g.add(...kids); return g; };
  v.geo = { body: k.body.geo }; v.group = new THREE.Group(); v.group.rotation.order = 'YXZ'; v.chassis = new THREE.Group(); v.group.add(v.chassis); v.farMat = M.FAR;
  v.body = mesh(k.body); v.tailMat = new THREE.MeshStandardMaterial({ color: 0x5a0808, emissive: 0xff1a10, emissiveIntensity: 0.4 }); v.tail = new THREE.Mesh(k.tail, v.tailMat);
  const wr = mesh(k.wr), wf = mesh(k.wf), rear = grp([0, F.Rr, -F.bz], wr), front = grp([0, -F.L, F.off], wf); // in the steering frame
  v.barMesh = mesh(k.up); v.loMesh = mesh(k.lo); v.slide = grp([0, 0, 0], v.loMesh, front); v.fork = grp([0, 0, 0], v.barMesh, v.slide); const head = grp(F.head, v.fork); head.rotation.x = -F.rake;
  v.stand = new THREE.Mesh(k.stand, METAL); v.stand.castShadow = true; v.near = [v.body, v.tail, v.stand, rear, head]; v.chassis.add(...v.near);
  if (k.crank) { const pd = [1, -1].map((s) => { const p = new THREE.Mesh(k.pedal, VC); p.position.set(s * 0.13, -s * F.arm, 0); p.castShadow = true; return p; }), c = new THREE.Mesh(k.crank, METAL); c.castShadow = true; v.crank = grp(F.crank, c, ...pd); v.pedals = pd; v.crankA = 0; v.chassis.add(v.crank); v.near.push(v.crank); }
  v.a = F.az; v.b = F.bz; v.wb = F.az + F.bz; // wheels: positions are read for tyre marks, the meshes are turned here
  v.wheels = [{ piv: { position: { x: 0, y: F.Rf, z: F.az } }, w: wf, front: 1 }, { piv: { position: { x: 0, y: F.Rr, z: -F.bz } }, w: wr, front: 0 }]; v.occupant = null; v.lean = F.stand; v.foot = 1; void T;
}
export const repaintBike = (v, m) => { for (const o of [v.body, v.barMesh, v.loMesh]) { const i = o.geometry.groups.length && kits.get(v.type)[o === v.body ? 'body' : o === v.barMesh ? 'up' : 'lo'].keys.indexOf('p'); if (i >= 0) o.material[i] = m; } };
export function burnBike(v) { const dead = new THREE.MeshStandardMaterial({ color: 0x1a1714, roughness: 1 }); v.burnt = true; v.down = v.down || 1; v.group.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) o.material = Array.isArray(o.material) ? o.material.map(() => dead) : dead; }); }
// somebody is in the saddle who isn't the player
export const ridden = (v) => !v.dead && !!(v.held || v.mode === 'traffic' || (v.mode === 'ai' && v.driverPed !== null && !v.abandoned));

// at speed a bike covers more ground in a step than its nose is wide: look along the way first so it can't skip a thin wall
const _s = { x: 0, z: 0 };
export function bikeAdvance(v, nx, nz) {
  const dx = nx - v.x, dz = nz - v.z, d = hyp(dx, dz); if (d < 0.16) return [nx, nz]; const n = Math.ceil(d / 0.14), sg = Math.sign(dx * Math.sin(v.h) + dz * Math.cos(v.h)) || 1, o = sg * (v.T.L / 2 - v.T.W / 2);
  for (let i = 1; i <= n; i++) { const x = v.x + dx * i / n, z = v.z + dz * i / n; _s.x = x + Math.sin(v.h) * o; _s.z = z + Math.cos(v.h) * o; if (colliders.resolveCircle(_s, v.T.W / 2, v.y + 1.5)) return [x, z]; }
  return [nx, nz];
}

// ---------------------------------------------------------------- every frame
export function lodBike(v, d) {
  const near = d < 45, sh = d < 75, one = d > (LITE.on ? 26 : 42) + (v._one ? 0 : 4) && !v.dead && !v.burnt && v.mode !== 'player', on = ridden(v);
  if (one !== !!v._one || (one && v._oneC !== v.color)) {
    v._one = one; v._oneC = v.color; v.rest = 0;
    if (one) { if (!v.far) { v.far = new THREE.Mesh(far(v.type, v.color), v.farMat); v.far.castShadow = v.far.receiveShadow = true; v.chassis.add(v.far); } v.far.geometry = far(v.type, v.color); }
    if (v.far) v.far.visible = one; for (const o of v.near) o.visible = !one; v.tail.visible = true;
  }
  // a real person up close, a simple figure further off
  if (on && !one && !v.npc && charactersReady()) { v.look ||= randomLook(); v.npc = new Character(v.look); v.chassis.add(v.npc.root); if (v.type !== 'dirt') helmet(v.npc); v.rest = 0; } else if (v.npc && (!on || d > 62)) dropRider(v);
  const fr = on && !v.npc; if (fr && !v.fig) { v.fig = new THREE.Mesh(farRider(v.type), v.farMat); v.fig.castShadow = true; v.chassis.add(v.fig); } if (v.fig) v.fig.visible = fr;
  if (sh !== v._sh || v.npc !== v._shn) { v._sh = sh; v._shn = v.npc; v.group.traverse((o) => { if (o.isMesh && (o.userData.cs ??= o.castShadow)) o.castShadow = sh; }); } void near;
}
export function dropRider(v) { if (!v.npc) return; v.chassis.remove(v.npc.root); v.npc.dispose(); v.npc = null; }
let lid; const LIDS = {};
function helmet(ch) {
  lid ||= (() => { const s = new THREE.SphereGeometry(0.142, 22, 16), p = s.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); p.setXYZ(i, p.getX(i) * 0.9, y < -0.06 ? lerp(y, -0.075, 0.55) - 0.03 : y * 1.04, z * (z > 0 ? 1.08 : 1.04) + (y < -0.02 && z > 0.05 ? 0.02 : 0)); } s.computeVertexNormals(); const vz = new THREE.SphereGeometry(0.1445, 18, 6, Math.PI * 0.16, Math.PI * 0.68, 1.12, 0.62).scale(0.91, 1.04, 1.085); return [s.translate(0, 0.095, 0.015), vz.translate(0, 0.095, 0.015)]; })();
  const c = ['#17181b', '#e4e2da', '#8e1b1b', '#22344f'][Math.floor(Math.random() * 4)], M = LIDS[c] ||= new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, metalness: 0.1 }), W = LIDS.w ||= new THREE.MeshStandardMaterial({ color: '#0b0d11', roughness: 0.08, metalness: 0.4 }), g = new THREE.Group(); g.quaternion.copy(ch.rig.headQ); lid.forEach((q, i) => { const m = new THREE.Mesh(q, i ? W : M); m.castShadow = !i; g.add(m); }); ch.bones.Head.add(g);
}

export function syncBike(v, dt) {
  const T = v.T, F = v.F, on = ridden(v), P = v.mode === 'player' ? v.pilot : null, u = v.forwardSpeed, sp = Math.abs(u), kin = v.mode === 'traffic', who = on || !!P;
  const moved = v.x !== v._sx || v.z !== v._sz || v.h !== v._sh2 || v.mode !== v._sm || v.down !== v._sd || v.held !== v._she || v.lightsOn !== v._sl; if (v.speed < 0.05 && !P) { v.ax *= 0.9; v.ay *= 0.9; }
  v.rest = moved || dt === 0 || P || v.npc || v.speed > 0.05 ? 0 : (v.rest || 0) + dt; if (v.rest > 2) return;
  v._sx = v.x; v._sz = v.z; v._sh2 = v.h; v._sm = v.mode; v._sd = v.down; v._she = v.held; v._sl = v.lightsOn;
  // the road under each wheel
  const s = Math.sin(v.h), c = Math.cos(v.h), gh = (f) => { const g = heightAt(v.x + s * f, v.z + c * f); return g > v.y + 0.9 ? v.y : g; }, hf = gh(v.a), hr = gh(-v.b), k = dt > 0 ? 1 - Math.exp(-dt * 16) : 1;
  v.gp = lerp(v.gp || 0, clamp(Math.atan2(hr - hf, v.wb), -0.5, 0.5), k); v.gy = lerp(v.gy || 0, clamp((hf + hr) / 2 - v.y, -0.4, 0.4), k); v.group.position.set(v.x, v.y + v.gy, v.z); v.group.rotation.set(v.gp, v.h, 0);
  v.stand.visible = !who && !v._one;
  // lean: enough to balance the turn. Stopped with somebody on it, the left foot holds it; alone it rests on its stand
  if (v.mode === 'player') v.down = 0;
  const roll = clamp((sp - 0.6) / 2.4, 0, 1), stopped = sp < (T.pedal ? 0.9 : 1.6) && !(T.pedal && v.input.throttle > 0.1); v.foot = damp(v.foot, who && stopped ? 1 : 0, stopped ? 9 : 12, dt);
  const want = v.down ? v.down * 1.34 : who ? clamp(Math.atan(v.ay / 9.81) * 0.8, -F.tip, F.tip) * roll - 0.09 * v.foot : v.dock ? 0 : sp > 1.5 ? 0 : F.stand; v.lean = dt > 0 ? damp(v.lean, want, v.down ? 7 : who ? 7.5 : 5, dt) : want;
  // front wheel comes up on a hard launch, dips under braking. Both turn about the rear tyre
  const lift = P && T.wheelie && v.input.throttle > 0.9 && v.ax > 3.5 && u > 1 && u < 13 && Math.abs(v.ay) < 4 ? T.wheelie * clamp((13 - u) / 8, 0, 1) : 0, dip = T.pedal ? 0 : clamp(-v.ax * 0.0042, 0, 0.04); v.wh = damp(v.wh || 0, lift, lift > (v.wh || 0) ? 4.5 : 3.2, dt); v.dip = damp(v.dip || 0, dip * (1 - Math.min(1, v.wh * 20)), 9, dt);
  const w = v.wh - v.dip, tw = F.tr * 0.95; v.chassis.rotation.set(-w, 0, v.lean); v.chassis.position.set(0, v.b * Math.sin(w) + tw * (1 - Math.cos(v.lean)) + (v.down ? 0.12 * Math.abs(v.lean) / 1.34 : 0), v.b * (Math.cos(w) - 1)); v.slide.position.y = v.dip * v.wb * 1.05;
  // physics counts right turns as positive, traffic left ones; the bars only move a little once it is rolling
  const st = v.dock ? 0 : v.down ? 0.35 : who ? (kin ? v.steer : -v.steer) : sp < 0.3 ? 0.5 : 0; v.bar = damp(v.bar || 0, st, 14, dt); v.fork.rotation.y = v.bar;
  for (const q of v.wheels) q.w.rotation.x = v.wheelSpin * 0.36 / (q.front ? F.Rf : F.Rr);
  if (v.crank) { if (P && v.input.throttle > 0.05 && u > -0.3) v.crankA += Math.max(u, 0.8) / (F.Rr * lerp(1.7, 2.9, clamp(u / 10, 0, 1))) * dt; v.crank.rotation.x = v.crankA; for (const p of v.pedals) p.rotation.x = -v.crankA; }
  const braking = kin ? v.braking : v.input.brake > 0.1 && u > 0.5 && who; v.tailMat.emissiveIntensity = v.dead ? 0 : braking ? 3 : 0.4 + v.lightsOn * 0.6;
  if (P) seat(v, P.char, dt, P); else if (v.npc) seat(v, v.npc, dt, IDLE);
  if (v.pillion) { seat(v, v.pillion, dt, PILLION); v.pillion = null; }
}
const IDLE = { t: 1 }, PILLION = { t: 1, back: true };

// ---------------------------------------------------------------- people on bikes: hands and feet are put on the bike and the arms and legs follow
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3(), N = new THREE.Vector3(), O = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qC = new THREE.Quaternion(), qB = new THREE.Quaternion(), mB = new THREE.Matrix4();
const TG = new THREE.Vector3(), PL = new THREE.Vector3(), HP = new THREE.Vector3(), FX = new THREE.Vector3(), FY = new THREE.Vector3(), FZ = new THREE.Vector3();
function turn(ch, bone, q) { // turn a bone in world space; the character puts it back before the next pose
  const b = ch._base.get(bone); if (!b) ch._base.set(bone, bone.quaternion.clone()); bone.parent.getWorldQuaternion(q1); bone.getWorldQuaternion(q2).premultiply(q); bone.quaternion.copy(q1.invert().multiply(q2)); bone.updateMatrixWorld(true);
}
function limb(ch, up, lo, end, target, pole) {
  up.getWorldPosition(A); lo.getWorldPosition(B); end.getWorldPosition(C); const l1 = A.distanceTo(B), l2 = B.distanceTo(C); N.subVectors(target, A); const d = clamp(N.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.998); N.normalize();
  const cs = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1); O.copy(pole).addScaledVector(N, -pole.dot(N)).normalize(); D.copy(N).multiplyScalar(cs).addScaledVector(O, Math.sqrt(1 - cs * cs)); // upper bone direction
  E.subVectors(B, A).normalize(); turn(ch, up, q0.setFromUnitVectors(E, D)); lo.getWorldPosition(B); end.getWorldPosition(C); D.copy(A).addScaledVector(N, d).sub(B).normalize(); E.subVectors(C, B).normalize(); turn(ch, lo, q0.setFromUnitVectors(E, D));
}
// aim the whole hand: y along the fingers, z toward the little finger
function hand(ch, side, fy, fz) {
  const h = ch.bones[side + 'Hand'], m = ch.bones[side + 'HandMiddle1'].position, i = ch.bones[side + 'HandIndex1'].position; FY.copy(m).normalize(); FZ.subVectors(m, i); FZ.addScaledVector(FY, -FZ.dot(FY)).normalize(); FX.crossVectors(FY, FZ); q2.setFromRotationMatrix(mB.makeBasis(FX, FY, FZ)).invert();
  FY.copy(fy).normalize(); FZ.copy(fz).addScaledVector(FY, -fz.dot(FY)).normalize(); FX.crossVectors(FY, FZ); qB.setFromRotationMatrix(mB.makeBasis(FX, FY, FZ)).multiply(q2); if (!ch._base.has(h)) ch._base.set(h, h.quaternion.clone()); h.parent.getWorldQuaternion(q1); h.quaternion.copy(q1.invert().multiply(qB)); h.updateMatrixWorld(true);
}
const CURL = new THREE.Quaternion(), curlA = new THREE.Vector3();
function fist(ch, side) { // close the fingers round the grip
  const s = side === 'Left' ? 1 : -1; for (const [n, a] of [['Middle1', 1.05], ['Middle2', 1.25], ['Index1', 1.0], ['Index2', 1.2]]) { const b = ch.bones[side + 'Hand' + n]; if (!b) continue; if (!ch._base.has(b)) ch._base.set(b, b.quaternion.clone()); b.quaternion.multiply(CURL.setFromAxisAngle(curlA.set(0, 0, s), a * ch._curl)); }
}
export function seat(v, ch, dt, o) {
  const F = v.F, W = v.chassis, r = ch.root, B0 = ch.bones, q = o.t * o.t * (3 - 2 * o.t), aim = o.aim != null, back = o.back, hip = back ? F.hip2 : F.hip, l = back ? 0.12 : F.lean * (aim ? 0.45 : 1);
  ch.pose(dt, q < 0.35 ? 'idle' : aim ? 'driveby' : 'steer', 0, { scrub: 0.5, aimYaw: o.aim, lookYaw: aim ? 0 : o.look ?? clamp((v.bar || 0) * 0.8 - (v.lean || 0) * 0.35, -0.6, 0.6) });
  v.group.updateWorldMatrix(true, false); W.updateMatrixWorld(true); W.getWorldQuaternion(qC);
  const free = r.parent !== W; if (free) { r.quaternion.copy(qC); r.position.setFromMatrixPosition(W.matrixWorld); } else { r.rotation.set(0, -Math.PI / 2 * (1 - q), 0); r.position.set(0, 0, 0); }
  // hips to the saddle (from beside the bike while getting on), hanging off a little into fast corners
  const side = v.T.W / 2 + 0.36, hang = clamp(-(v.lean || 0) * 0.09, -0.06, 0.06) * (v.foot < 0.5 ? 1 : 0), bob = v.crank && v.input.throttle > 0.1 ? Math.sin(v.crankA * 2) * 0.006 : 0; HP.set(lerp(side, hip[0] + hang, q), lerp(0.9, hip[1] + bob, q) + Math.sin(q * Math.PI) * 0.1, lerp(hip[2] + 0.12, hip[2], q));
  r.updateMatrixWorld(true); B0.Hips.getWorldPosition(A); W.localToWorld(HP); TG.subVectors(HP, A); if (!free) TG.applyQuaternion(q0.copy(qC).invert()); r.position.add(TG); r.updateMatrixWorld(true);
  const ax = PL.set(1, 0, 0).applyQuaternion(qC).clone(); if (q > 0.02 && l) for (const [n, f] of [['Hips', 0.35], ['Spine', 0.35], ['Spine2', 0.3], ['Neck', -0.38], ['Head', -0.3]]) turn(ch, B0[n], q0.setFromAxisAngle(ax, l * f * q));
  const world = (x, y, z) => W.localToWorld(TG.set(x, y, z)), dir = (x, y, z) => PL.set(x, y, z).applyQuaternion(qC);
  // legs: on the pegs or going round with the pedals; the left one steps down when it stops; the right one swings over the back to get on
  for (const s of [1, -1]) {
    const L = s > 0 ? 'Left' : 'Right', pg = back ? F.peg2 : F.peg; let x, y, z, toe = -0.28;
    if (pg) { x = s * pg[0]; y = pg[1] + 0.045; z = pg[2]; if (!back && v.type === 'cruiser') toe = 0.1; } else { const a = v.crankA || 0, up = -s * F.arm; x = s * 0.13; y = F.crank[1] + Math.cos(a) * up + 0.115; z = F.crank[2] + Math.sin(a) * up - 0.1; toe = -0.3 + Math.sin(a) * s * 0.18; }
    if (s < 0 && q < 1) { const t = clamp((q - 0.08) / 0.92, 0, 1), i = 1 - t, sx = side - 0.12, cy = hip[1] + 0.62; x = i * i * sx + t * t * x; y = i * i * 0.1 + 2 * i * t * cy + t * t * y; z = i * i * (hip[2] - 0.05) + 2 * i * t * (hip[2] - 0.72) + t * t * z; }
    world(x, y, z); let f = s > 0 && !back ? Math.max(v.foot, 1 - clamp((q - 0.8) * 5, 0, 1)) : 0;
    if (f > 0.01) { D.set(lerp(side - 0.05, F.reach[0], q), 0.115, hip[2] + 0.12 + F.reach[2]); v.group.localToWorld(D); O.copy(TG); TG.lerp(D, f); TG.y += Math.sin(f * Math.PI) * 0.07; toe = lerp(toe, -0.12, f); }
    HP.copy(TG); limb(ch, B0[L + 'UpLeg'], B0[L + 'Leg'], B0[L + 'Foot'], HP, dir(s * (f > 0.5 ? 0.25 : back ? 0.4 : 0.22), 0.35, 1).clone());
    B0[L + 'Foot'].getWorldPosition(A); B0[L + 'ToeBase'].getWorldPosition(B); E.subVectors(B, A).normalize(); dir(s * 0.12, toe - 0.45, 1).normalize(); turn(ch, B0[L + 'Foot'], q0.setFromUnitVectors(E, PL));
  }
  // arms: hands closed on the grips, or on the hips of whoever is in front
  ch._curl = 1; for (const s of [1, -1]) {
    const L = s > 0 ? 'Left' : 'Right'; if (s < 0 && aim) continue; if (o.wave && s > 0) continue; const w = clamp((q - 0.05) * 3, 0, 1); if (w <= 0) continue;
    if (back) { world(s * 0.17, F.hip[1] + 0.12, F.hip[2] + 0.0); FX.set(0, 0, 0); } else { O.set(s * F.grip[0], F.grip[1], F.grip[2]); v.fork.localToWorld(O); TG.copy(O); }
    // the wrist sits behind and above what the palm is closed on
    const fy = dir(back ? -s * 0.35 : 0, back ? -0.15 : -0.42, 1).normalize().clone(), fz = dir(s, back ? -0.6 : 0, back ? 0 : -0.12).clone(); if (!back) { fz.applyAxisAngle(UPV, v.bar || 0); fy.applyAxisAngle(UPV, v.bar || 0); }
    HP.copy(TG).addScaledVector(fy, back ? -0.02 : -0.088); if (!back) HP.addScaledVector(dir(0, 1, 0), 0.018); if (w < 1) { B0[L + 'Hand'].getWorldPosition(A); HP.lerpVectors(A, HP, w); }
    limb(ch, B0[L + 'Arm'], B0[L + 'ForeArm'], B0[L + 'Hand'], HP, dir(s * (back ? 0.8 : 0.75), v.type === 'dirt' ? -0.25 : -0.6, back ? -0.4 : -0.35).clone()); if (w > 0.6) { hand(ch, L, fy, fz); if (!back) fist(ch, L); }
  }
}
void angDiff;
