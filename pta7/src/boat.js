// Boats: hull models and how they handle. A Boat stands in for a Vehicle everywhere the game loops over G.vehicles
// (same fields and methods), but it floats: momentum, slip and a rudder that needs way on, where cars never drift.
import * as THREE from 'three';
import { Vehicle } from './vehicles.js';
import { LITE } from './lite.js';
import { Builder, G as K } from './kit.js';
import { WATER_Y } from './map.js';
import { OUT, END } from './river.js';
import { clamp, lerp, R, hyp, damp } from './util.js';

export const LINE = 0.3; // the waterline, measured up from the bottom of the hull
// acc thrust, grip how fast sideways slip dies, yaw full-rudder turn rate, yu speed at which the rudder bites, rise and lift: bow up and hull up at speed
export const BOATS = {
  kayak: { name: 'Boathouse Kayak', cls: 'Kayak', L: 4.6, W: 0.66, H: 0.78, deck: 0.5, m: 95, hp: 400, vmax: 3.6, vrev: 1.6, acc: 1.5, grip: 2.2, yaw: 0.95, yk: 3, yu: 1.2, rise: 0, lift: 0, seats: 1, seat: { x: 0, y: 0.2, z: -0.3 }, colors: ['#c8402a', '#d9a52c', '#2c6f8f'] },
  skiff: { name: 'Delco Skiff', cls: 'Van', motor: true, L: 5.2, W: 2, H: 1.7, deck: 0.42, m: 620, hp: 700, vmax: 13, vrev: 3.2, acc: 3.4, grip: 1.15, yaw: 0.85, yk: 2.2, yu: 3.5, rise: 0.1, lift: 0.1, seats: 2, seat: { x: 0.44, y: 0.36, z: -0.35 }, colors: ['#e8e4d8', '#4d6b57', '#7d8a94'] },
  speedboat: { name: 'Shore Points 27', cls: 'Muscle', motor: true, L: 8.2, W: 2.5, H: 1.9, deck: 0.46, m: 1700, hp: 1200, vmax: 27, vrev: 4, acc: 6.2, grip: 0.95, yaw: 0.8, yk: 2, yu: 5, rise: 0.13, lift: 0.2, seats: 4, seat: { x: 0.56, y: 0.42, z: -0.55 }, colors: ['#1c2f52', '#8a1f24', '#20242a'] },
};
for (const k in BOATS) Object.assign(BOATS[k], { fuel: 60, hcg: 0.5, boat: true, drive: 'B' });

let skin = null, pane = null; const made = new Map();
const mats = () => { skin ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05, side: THREE.DoubleSide }); pane ||= new THREE.MeshStandardMaterial({ color: 0x1a2530, roughness: 0.06, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }); };

// a strip of hull skin between two curves that run stern to bow (t from t0 to t1), done for both sides
function strip(B, a, b, color, t0 = 0, t1 = 1, n = 16, key = 'b') {
  for (const s of [1, -1]) {
    const P = [], I = []; for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, i / n), p = a(t), q = b(t); P.push(p[0] * s, p[1], p[2], q[0] * s, q[1], q[2]); if (i < n) { const k = i * 2; I.push(...(s > 0 ? [k, k + 1, k + 2, k + 1, k + 3, k + 2] : [k, k + 2, k + 1, k + 1, k + 2, k + 3])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); B.add(key, g, color);
  }
}
const bow = (t, from, p, q) => (t <= from ? 1 : Math.pow(Math.max(0, 1 - Math.pow((t - from) / (1 - from), p)), q));

function build(type, color) {
  const id = type + color; if (made.has(id)) return made.get(id); mats();
  const T = BOATS[type], B = new Builder(), L = T.L, hw = T.W / 2, z = (t) => (t - 0.5) * L, out = {};
  const box = (w, h, d, c, x, y, zz, o = {}) => B.box('b', w, h, d, c, x, y, zz, o.ry || 0, o), cyl = (r, h, c, x, y, zz, rot, s = 10) => B.add('b', K.cyl(r, r, h, s), c, { pos: [x, y, zz], rot }), ball = (c, x, y, zz, sc) => B.add('b', K.sphere(1, 14, 10), c, { pos: [x, y, zz], scale: sc });
  if (type === 'kayak') {
    const w = (t) => hw * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 2.3)), 0.85), up = (t) => 0.16 * Math.pow(Math.abs(t * 2 - 1), 3);
    const keel = (t) => [0, 0.1 + up(t) * 1.7, z(t)], chine = (t) => [w(t) * 0.8, 0.22 + up(t) * 1.4, z(t)], gun = (t) => [w(t), 0.43 + up(t), z(t)], ridge = (t) => [0, 0.55 + up(t) * 0.95, z(t)], mid = (t) => [w(t) * 0.55, 0.52 + up(t), z(t)];
    strip(B, chine, keel, '#e9e5da', 0, 1, 24); strip(B, gun, chine, color, 0, 1, 24); strip(B, mid, gun, color, 0, 1, 24); strip(B, ridge, mid, color, 0, 1, 24);
    B.add('b', K.torus(0.27, 0.022, 8, 26), '#17191c', { pos: [0, 0.575, -0.22], rot: [Math.PI / 2, 0, 0], scale: [0.92, 1.55, 1] }); B.add('b', K.cyl(0.26, 0.26, 0.02, 22), '#0d0f11', { pos: [0, 0.56, -0.22], scale: [0.92, 1, 1.55] });
    box(0.4, 0.2, 0.05, '#1d2023', 0, 0.64, -0.62, { rx: -0.18 }); // seat back
    for (const q of [0.95, 1.25]) for (const s of [-1, 1]) cyl(0.006, 0.4, '#1b1b1b', s * 0.02, 0.6, q, [Math.PI / 2, 0, s * 0.45], 5); // deck lines
    for (const s of [-1, 1]) B.add('b', K.torus(0.05, 0.011, 6, 12), '#1b1b1b', { pos: [0, 0.68, s * 2.16], rot: [0, Math.PI / 2, 0] });
    const P = new Builder(); P.add('b', K.cyl(0.0155, 0.0155, 1.75, 8), '#22262a', { rot: [0, 0, Math.PI / 2] }); for (const s of [-1, 1]) P.add('b', K.sphere(1, 12, 8), '#e6b23c', { pos: [s * 1.02, 0, 0], scale: [0.235, 0.088, 0.014] }); out.paddle = P.merge(P.parts.b);
  } else {
    const big = type === 'speedboat', from = big ? 0.42 : 0.52, s0 = big ? 1.0 : 0.9, ds = big ? 0.3 : 0.32, floor = T.deck, cut = big ? 0.55 : 0.76, white = '#efece4';
    const b = (t) => hw * lerp(0.94, 1, Math.min(1, t / 0.4)) * bow(t, from, big ? 2 : 2.4, big ? 0.9 : 0.72), rise = (t) => Math.pow(Math.max(0, (t - 0.5) / 0.5), 2.3);
    const sheer = (t) => s0 + ds * t * t, rake = (t) => (big ? 0.55 : 0.25) * rise(t);
    const keel = (t) => [0, 0.02 + rise(t) * (sheer(1) - 0.12), z(t) - rake(t)], chine = (t) => [b(t) * lerp(0.9, 0.6, rise(t)), 0.27 + rise(t) * (sheer(1) - 0.55), z(t) - rake(t) * 0.6], gun = (t) => [b(t), sheer(t), z(t)], band = (t) => { const g = gun(t), c = chine(t), k = 0.72; return [lerp(c[0], g[0], k) + 0.006, lerp(c[1], g[1], k), lerp(c[2], g[2], k)]; };
    const cap = (t) => [Math.max(0, b(t) - 0.13), sheer(t) + 0.02, z(t)], low = (t) => [Math.max(0, b(t) - 0.22), floor, z(t)], mid = (t) => [0, floor, z(t)], crown = (t) => [0, sheer(t) + (big ? 0.1 : 0.05), z(t)];
    strip(B, chine, keel, big ? white : '#3a4045'); strip(B, band, chine, big ? white : color); strip(B, gun, band, big ? color : white); strip(B, cap, gun, big ? white : '#c9c6bc');
    strip(B, low, cap, '#dcd8cc', 0.02, cut + 0.01); strip(B, mid, low, big ? '#8a7a62' : '#8d9296', 0.02, cut + 0.01); strip(B, crown, cap, white, cut, 1);
    for (const [e, c] of [[0, big ? white : color], [0.022, '#dcd8cc']]) { const g0 = gun(e), c0 = chine(e), S = new THREE.Shape([[0, keel(e)[1]], [c0[0], c0[1]], [g0[0], g0[1]], [-g0[0], g0[1]], [-c0[0], c0[1]]].map(([x, y]) => new THREE.Vector2(x, y))); B.add('b', new THREE.ShapeGeometry(S), c, { pos: [0, 0, z(e)] }); }
    { const w = b(cut) - 0.16, g = sheer(cut); box(w * 2, g - floor, 0.05, '#cfcabd', 0, (g + floor) / 2, z(cut)); } // bulkhead under the foredeck
    for (const s of [1, -1]) { for (let i = 0; i < 12; i++) { const p = gun(i / 12), q = gun((i + 1) / 12), dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = hyp(dx, dy, dz); B.add('b', K.cyl(0.028, 0.028, l * 1.03, 6), '#23272b', { pos: [s * (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], matrix: new THREE.Matrix4().compose(new THREE.Vector3(s * (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(s * dx / l, dy / l, dz / l)), new THREE.Vector3(1, 1, 1)) }); } } // rub rail
    const S = T.seat, wy = S.y + 0.84, wz = S.z + 0.44, tan = big ? '#d8cdb8' : '#5b6670';
    const chair = (x, zz) => { box(0.5, 0.12, 0.48, tan, x, S.y + 0.4, zz); box(0.5, 0.5, 0.11, tan, x, S.y + 0.66, zz - 0.27, { rx: -0.14 }); cyl(0.05, S.y + 0.36 - floor, '#8c9196', x, (S.y + 0.36 + floor) / 2, zz); };
    chair(S.x, S.z - 0.02); chair(-S.x, S.z - 0.02);
    const dash = (x, w) => { box(w, wy - floor - 0.1, 0.3, big ? white : '#d9d5c9', x, (wy - 0.1 + floor) / 2, wz + 0.34); box(w - 0.08, 0.03, 0.3, '#1f2327', x, wy - 0.09, wz + 0.32, { rx: 0.35 }); };
    if (big) { dash(0.62, 0.95); dash(-0.62, 0.95); box(hw * 1.7, 0.4, 0.5, tan, 0, floor + 0.2, z(0.13)); box(hw * 1.7, 0.42, 0.12, tan, 0, floor + 0.56, z(0.09), { rx: -0.1 }); box(hw * 1.78, 0.1, 0.62, white, 0, sheer(0) - 0.03, z(0.036)); for (const s of [-1, 1]) { box(0.09, 0.02, L * 0.36, color, s * 0.24, sheer(0.8) + 0.065, z(0.76), { rx: -0.034 }); cyl(0.045, 0.24, '#c9cdd1', s * 0.5, 0.42, z(0) - 0.05, [Math.PI / 2, 0, 0]); } box(hw * 1.5, 0.05, 0.5, '#8a7a62', 0, 0.47, z(0) - 0.24); }
    else { dash(S.x, 0.62); box(1.6, 0.07, 0.34, '#a08a68', 0, floor + 0.34, z(0.62)); box(0.62, 0.26, 0.36, '#b8362a', -0.35, floor + 0.13, z(0.12)); box(0.5, 0.3, 0.34, '#e7e3d8', 0.42, floor + 0.15, z(0.13)); }
    // steering wheel, cleats, running lights
    B.add('b', K.torus(0.17, 0.017, 7, 20), '#17191c', { pos: [S.x, wy, wz], rot: [-0.42, 0, 0] }); for (let i = 0; i < 3; i++) B.add('b', K.box(0.02, 0.17, 0.02), '#9da2a7', { pos: [S.x + Math.sin(i * 2.09) * 0.085, wy + Math.cos(i * 2.09) * 0.078, wz + Math.cos(i * 2.09) * 0.035], rot: [-0.42, 0, -i * 2.09] }); cyl(0.025, 0.24, '#5c6166', S.x, wy - 0.05, wz + 0.11, [1.15, 0, 0]);
    for (const s of [-1, 1]) { for (const t of [0.06, 0.7]) { const p = cap(t); box(0.05, 0.05, 0.2, '#b9bec3', s * (p[0] + 0.05), p[1] + 0.03, p[2]); } } { const p = crown(0.93); ball('#1d5a35', -0.09, p[1] + 0.03, p[2], [0.035, 0.03, 0.05]); ball('#8a1d18', 0.09, p[1] + 0.03, p[2], [0.035, 0.03, 0.05]); }
    // windscreen
    const y0 = big ? sheer(cut) + 0.05 : wy - 0.05, zg = big ? z(cut) + 0.12 : wz + 0.42, Q = big ? [[-1.02, -0.5], [-0.8, 0.06], [-0.02, 0.16], [0.02, 0.16], [0.8, 0.06], [1.02, -0.5]] : [[S.x - 0.32, -0.12], [S.x - 0.24, 0], [S.x + 0.24, 0], [S.x + 0.32, -0.12]], P = [], I = [], hgt = big ? 0.42 : 0.3;
    Q.forEach(([x, dz], i) => { P.push(x, y0, zg + dz, x * (big ? 0.95 : 1), y0 + hgt, zg + dz - (big ? 0.28 : 0.12)); if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); const p = new THREE.Vector3(...P.slice(k * 3 - 3, k * 3)), q = new THREE.Vector3(...P.slice(k * 3 + 3, k * 3 + 6)), l = p.distanceTo(q); B.add('b', K.cyl(0.013, 0.013, l, 6), '#a9aeb3', { matrix: new THREE.Matrix4().compose(p.clone().lerp(q, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize()), new THREE.Vector3(1, 1, 1)) }); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); out.glass = g;
    // outboard: turns with the wheel
    const M = new Builder(), mt = (geo, c, x, y, zz, o = {}) => M.add('b', geo, c, { pos: [x, y, zz], ...o }), eng = (x) => { mt(K.sphere(1, 16, 12), '#1a1d21', x, 0.42, -0.1, { scale: [0.19, 0.27, 0.3] }); mt(K.box(0.3, 0.2, 0.44), '#1a1d21', x, 0.27, -0.09); mt(K.box(0.385, 0.03, 0.4), '#a9aeb3', x, 0.33, -0.1); mt(K.box(0.13, 0.85, 0.2), '#2b2f34', x, -0.2, -0.08); mt(K.box(0.26, 0.025, 0.36), '#2b2f34', x, -0.48, -0.14); mt(K.box(0.2, 0.24, 0.16), '#40464c', x, 0.1, 0.1); };
    if (big) { eng(-0.31); eng(0.31); } else eng(0); out.motor = M.merge(M.parts.b); out.motorAt = [0, big ? 0.92 : 0.86, z(0) - (big ? 0.34 : 0.16)];
  }
  out.body = B.merge(B.parts.b); for (const k of ['body', 'motor', 'glass', 'paddle']) out[k]?.computeBoundingSphere(); made.set(id, out); return out;
}

let boatId = 900001;
export class Boat {
  constructor(type, color) {
    this.id = boatId++; this.type = type; this.boat = true; const T = this.T = BOATS[type]; this.color = color || R.pick(T.colors); this.deck = T.deck;
    const g = this.geo = build(type, this.color); this.group = new THREE.Group(); this.group.rotation.order = 'YXZ'; this.chassis = new THREE.Group(); this.group.add(this.chassis);
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = mat === skin && !LITE.on; m.receiveShadow = true; this.chassis.add(m); return m; };
    this.body = add(g.body, skin); if (g.glass) { this.glass = add(g.glass, pane); this.glass.renderOrder = 2; }
    if (g.motor) { this.motor = add(g.motor, skin); this.motor.position.set(...g.motorAt); }
    if (g.paddle) { this.paddle = add(g.paddle, skin); this.stow(); }
    this.x = this.z = this.h = this.vx = this.vz = this.r = this.steer = this.ax = this.ay = 0; this.y = WATER_Y - LINE; this.heave = 0; this.pitch = 0; this.roll = 0; this.pv = 0; this.rv = 0; this.stroke = 0;
    this.m = T.m; this.I = T.m * (T.L * T.L + T.W * T.W) / 12 * 1.3; this.health = this.maxHealth = T.hp; this.fuelMax = T.fuel; this.fuel = T.motor ? T.fuel * R.range(0.55, 1) : T.fuel;
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 }; this.mode = 'parked'; this.driver = null; this.driverPed = null; this.passengers = []; this.locked = false; this.alarm = false; this.stolen = false; this.siren = false; this.keep = true;
    this.slip = 0; this.wheels = []; this.wheelSpin = 0; this.dead = false; this.fireT = 0; this.lastHit = 0; this.lightsOn = 0; this.honkT = 0; this.doorT = this.doorOpen = this.doorWant = 0; this.ph = R() * 6;
    this.radius = hyp(T.L, T.W) / 2; const n = type === 'kayak' ? 7 : type === 'skiff' ? 4 : 5, r = T.W / 2; this.circles = [];
    for (let i = 0; i < n; i++) { const o = -T.L / 2 + r + (T.L - 1.3 * r) * i / (n - 1), k = i === n - 1 ? 0.35 : i === n - 2 && n < 7 ? 0.85 : 1; this.circles.push({ o: k < 0.5 ? T.L / 2 - r * k : Math.min(o, T.L / 2 - r), r: r * k }); } this.corners = []; this.probes = this.circles;
  }
  get speed() { return hyp(this.vx, this.vz); }
  get fwd() { return [Math.sin(this.h), Math.cos(this.h)]; }
  get forwardSpeed() { return this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); }
  stow() { const p = this.paddle; p.position.set(0.02, 0.63, 0.75); p.rotation.set(0, Math.PI / 2 - 0.12, 0); }
  place(x, z, h) { this.x = x; this.z = z; this.h = h; this.vx = this.vz = this.r = 0; this.y = WATER_Y - LINE; this.sync(0); }
  step(dt) {
    const T = this.T, fx = Math.sin(this.h), fz = Math.cos(this.h), rx = -fz, rz = fx, on = !this.dead && (this.mode === 'player' || this.mode === 'sail'), I = this.input;
    let u = this.vx * fx + this.vz * fz, w = this.vx * rx + this.vz * rz, th = on ? I.throttle : 0, br = on ? Math.max(I.brake, I.handbrake && u > 0.4 ? 1 : 0) : 0; const u0 = u;
    if (T.motor && this.fuel <= 0) { th *= 0.25; br *= 0.5; } // running on fumes still gets you to a dock
    let push = 1; if (!T.motor) { const go = Math.max(th, br); this.stroke += dt * (go > 0.05 || Math.abs(I.steer) > 0.1 && on ? 0.42 + 0.2 * go * (this.dash ? 1.5 : 1) : 0) * (br > th ? -1 : 1); const s = Math.sin(this.stroke * Math.PI * 4 + 0.4); push = 0.3 + 1.5 * Math.max(0, s) * (this.dash ? 1.5 : 1); } // each pull of the paddle is a push
    const vm = T.vmax * (this.dash && !T.motor ? 1.35 : 1); let a = T.acc * push * th - T.acc * u * Math.abs(u) / (vm * vm) - u * (T.motor ? 0.1 : 0.12);
    if (br) a -= u > 0.3 ? T.acc * 0.75 * br * push : u > -T.vrev ? T.acc * 0.45 * br * push : 0;
    this.steer += clamp((on ? I.steer : 0) - this.steer, -dt * 3.2, dt * 3.2);
    const au = Math.abs(u), way = clamp(au / T.yu, 0, 1) * (1 - 0.42 * Math.min(1, au / T.vmax)) * (u < -0.2 ? -1 : 1) + (T.motor ? th * 0.4 : 0.55 * (th + br ? push : 1)), want = this.steer * T.yaw * way;
    this.r += (want - this.r) * (1 - Math.exp(-T.yk * dt)); if (!on) this.r *= Math.exp(-0.8 * dt);
    const w1 = w * Math.exp(-T.grip * dt); u += a * dt + Math.abs(w - w1) * 0.45 * Math.sign(u || 1); w = w1; // part of the slide becomes headway as the keel bites
    if (!th && !br && au < 0.05) u = 0;
    this.vx = fx * u + rx * w; this.vz = fz * u + rz * w; this.ax = lerp(this.ax, (u - u0) / dt, Math.min(1, dt * 6)); this.ay = lerp(this.ay, u * this.r, Math.min(1, dt * 6));
    this.h -= this.r * dt; this.x += this.vx * dt; this.z += this.vz * dt;
    if (this.x > OUT) { this.x = OUT; this.vx = Math.min(0, this.vx) - 0.4; } if (Math.abs(this.z) > END) { this.z = Math.sign(this.z) * END; this.vz = this.vz * Math.sign(this.z) > 0 ? -0.4 * Math.sign(this.z) : this.vz; }
    if (th > 0 && T.motor && this.mode === 'player') this.fuel = Math.max(0, this.fuel - th * dt * 0.045);
    this.slip = 0;
  }
  dent() {} setPaint() {} lod(d) { const s = d < 60 && !LITE.on; if (s !== this._s) { this._s = s; this.body.castShadow = s; if (this.motor) this.motor.castShadow = s; } if (this.glass) this.glass.visible = d < 90; }
  char() { this.burnt = true; const m = this.body.material.clone(); m.color.set('#2a2420'); m.roughness = 1; this.body.material = m; if (this.motor) this.motor.material = m; this.own = m; }
  // a floating body on springs: bow up under power, over into the turn, nodding on the chop
  sync(dt, time = 0) {
    const T = this.T, u = this.forwardSpeed, k = clamp(Math.abs(u) / T.vmax, 0, 1), chop = T.motor ? k * 0.03 : 0.01, st = Math.min(dt, 0.05);
    const wave = 0.035 * Math.sin(time * 1.1 + this.ph + this.x * 0.08) + 0.025 * Math.sin(time * 1.9 + this.z * 0.11), hump = Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.62);
    const pt = -T.rise * hump * Math.sign(u || 1) - clamp(this.ax * 0.011, -0.05, 0.06) + 0.012 * Math.sin(time * 1.25 + this.ph) + chop * Math.sin(time * 7.3 + this.ph), rt = clamp(this.ay * (T.motor ? 0.03 : 0.02), -0.3, 0.3) + (T.motor ? 0.02 : 0.03) * Math.sin(time * 0.95 + this.ph * 2) + (this.lean || 0);
    if (st > 0) { this.pv += ((pt - this.pitch) * 34 - this.pv * 8) * st; this.pitch += this.pv * st; this.rv += ((rt - this.roll) * 30 - this.rv * 6.5) * st; this.roll += this.rv * st; }
    this.heave = wave + T.lift * k + Math.abs(Math.sin(this.pitch)) * T.L * 0.3; this.group.position.set(this.x, this.y + this.heave, this.z); this.group.rotation.set(this.pitch, this.h, this.roll);
    if (this.motor) this.motor.rotation.y = this.steer * 0.42;
  }
  // a point given in the boat's own frame, out in the world
  at(o, out = {}) { const s = Math.sin(this.h), c = Math.cos(this.h); out.x = this.x + c * o.x + s * o.z; out.z = this.z - s * o.x + c * o.z; out.y = this.y + this.heave + o.y; return out; }
  // how far a point is from the hull seen from above (0 inside), and which way out
  gap(x, z, out = {}) { const s = Math.sin(this.h), c = Math.cos(this.h), dx = x - this.x, dz = z - this.z, f = dx * s + dz * c, l = dx * c - dz * s, hl = this.T.L / 2, k = clamp((f / hl - 0.35) / 0.65, 0, 1), hw = this.T.W / 2 * (1 - k * k * 0.85), pf = Math.abs(f) - hl, pl = Math.abs(l) - hw; out.f = f; out.l = l; out.d = pf > 0 || pl > 0 ? hyp(Math.max(0, pf), Math.max(0, pl)) : 0; out.in = pf < 0 && pl < 0 ? -pl : 0; out.nx = c * (Math.sign(l) || 1); out.nz = -s * (Math.sign(l) || 1); return out; }
}
for (const k of ['twist', 'worldCircle']) Boat.prototype[k] = Vehicle.prototype[k];
Boat.prototype.damage = function (n, by) { if (this.T.motor) Vehicle.prototype.damage.call(this, n * 0.7, by); }; // a kayak just bumps off
void damp;
