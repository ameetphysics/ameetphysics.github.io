// Vehicles: chunky models + an arcade–sim driving model (PRD section 9.3).
import { KIND } from './props.js';
import * as THREE from 'three';
import { RESCUE } from './rescuebody.js';
import { rimLight } from './shading.js';
import { LITE } from './lite.js';
import { clamp, lerp, R, hyp } from './util.js';
import { colliders, surfaceAt } from './map.js';
import { heightAt } from './city.js';
import { BIKES, buildBike, syncBike, lodBike, burnBike, repaintBike, bikeAdvance } from './bikebody.js';
import { carGeometry, wheelGeometry, wheelGeometryFar, steeringWheelGeometry, motoristGeometry } from './carbody.js';

// ---- per-class tuning. B,C,E = simplified Pacejka; mu grip; P power (W); m mass (kg)
export const TYPES = {
  sedan:   { name: 'Brotherly 90s Sedan', cls: 'Sedan',   L: 4.9, W: 1.85, H: 1.42, m: 1450, P: 120e3, vmax: 52, mu: 1.0, B: 7, C: 1.45, E: 0.6, hcg: 0.55, drive: 'R', steer: 0.62, colors: ['#1d2a24', '#5a1e1e', '#7a7f86', '#c9c2b0', '#2b3a55', '#3a4a2a', '#e9e0cc'], seats: 4, fuel: 60, hp: 1000 },
  taxi:    { name: 'City Cab',    cls: 'Sedan',   L: 4.9, W: 1.85, H: 1.45, m: 1500, P: 110e3, vmax: 48, mu: 0.98, B: 7, C: 1.45, E: 0.6, hcg: 0.56, drive: 'R', steer: 0.6, colors: ['#f2c21b'], seats: 4, fuel: 60, hp: 1000, taxi: true },
  compact: { name: 'Fishtown Hatch', cls: 'Compact', L: 4.0, W: 1.72, H: 1.45, m: 1100, P: 85e3, vmax: 46, mu: 1.04, B: 9, C: 1.4, E: 0.3, hcg: 0.52, drive: 'F', steer: 0.68, colors: ['#c8201e', '#2e8bff', '#e9c434', '#efeae0', '#3a6a5a', '#ff8a1f'], seats: 4, fuel: 45, hp: 750 },
  muscle:  { name: '74 Passyunk V8', cls: 'Muscle', L: 5.1, W: 1.95, H: 1.3, m: 1650, P: 260e3, vmax: 66, mu: 0.95, B: 6, C: 1.5, E: 0.9, hcg: 0.5, drive: 'R', steer: 0.58, colors: ['#1a1a1a', '#8a2f2f', '#2f4a2c', '#d77a2a', '#1f2b4a'], seats: 2, fuel: 70, hp: 1100, tc: false },
  sports:  { name: 'Schuylkill GT', cls: 'Sports', L: 4.5, W: 1.92, H: 1.22, m: 1350, P: 300e3, vmax: 74, mu: 1.18, B: 11, C: 1.35, E: -0.4, hcg: 0.45, drive: 'A', steer: 0.6, colors: ['#c8201e', '#e9c434', '#efeae0', '#2e8bff', '#141414'], seats: 2, fuel: 60, hp: 800 },
  suv:     { name: 'Main Line SUV', cls: 'SUV', L: 5.0, W: 2.0, H: 1.85, m: 2300, P: 210e3, vmax: 52, mu: 0.95, B: 6, C: 1.5, E: 0.7, hcg: 0.85, drive: 'A', steer: 0.55, colors: ['#141414', '#efeae0', '#3a3a3a', '#2b3a55'], seats: 4, fuel: 80, hp: 1400 },
  pickup:  { name: 'Port Richmond Pickup', cls: 'Truck', L: 5.4, W: 2.0, H: 1.85, m: 2200, P: 190e3, vmax: 50, mu: 0.92, B: 6, C: 1.5, E: 0.8, hcg: 0.85, drive: 'R', steer: 0.55, colors: ['#6e1f2b', '#3a5d8f', '#c9c2b0', '#2f4a2c'], seats: 2, fuel: 90, hp: 1400 },
  van:     { name: 'Delivery Van', cls: 'Van', L: 5.6, W: 2.05, H: 2.5, m: 2600, P: 140e3, vmax: 40, mu: 0.9, B: 6, C: 1.5, E: 0.8, hcg: 1.05, drive: 'R', steer: 0.52, colors: ['#efeae0', '#c9c2b0', '#3a5d8f'], seats: 2, fuel: 80, hp: 1500 },
  bus:     { name: 'SEPTA-style Bus', cls: 'Transit', L: 12, W: 2.55, H: 3.1, m: 12000, P: 210e3, vmax: 26, mu: 0.85, B: 5, C: 1.6, E: 0.9, hcg: 1.3, drive: 'R', steer: 0.55, colors: ['#efeae0'], seats: 2, fuel: 200, hp: 3000, bus: true },
  police:  { name: 'Police Cruiser', cls: 'Sedan', L: 5.0, W: 1.9, H: 1.5, m: 1700, P: 220e3, vmax: 62, mu: 1.08, B: 7.5, C: 1.45, E: 0.5, hcg: 0.55, drive: 'R', steer: 0.62, colors: ['#f4f4f4'], seats: 4, fuel: 80, hp: 1400, police: true },
};
Object.assign(TYPES, BIKES);
Object.assign(TYPES, RESCUE); // ambulance and fire truck
export const TRAFFIC_MIX = ['sedan', 'sedan', 'sedan', 'taxi', 'taxi', 'compact', 'compact', 'suv', 'pickup', 'van', 'muscle', 'sports', 'bus'];

// ---------------- models ----------------
const matCache = new Map();
// clear-coated automotive paint: metallic flake base under a glossy lacquer layer that mirrors the HDR sky
const paintMat = (c) => { if (!matCache.has(c)) matCache.set(c, LITE.on ? new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.35 }) : rimLight(new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, metalness: 0.45, clearcoat: 1.0, clearcoatRoughness: 0.06 }), 0.3)); return matCache.get(c); };
const TRIM = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.7 });
const CHROME = new THREE.MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.2, metalness: 1.0 });
const GLASS = new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 1.6 });
const HEAD = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff2d0, emissiveIntensity: 0.4, roughness: 0.2 });

// Beyond a block or so a car is one mesh with its colours baked in (plus its brake lights) in place of about fourteen.
const FAR = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.3 }), farCars = new Map();
function farCar(v) {
  const key = v.type + v.color + (v.modKey || ''); if (farCars.has(key)) return farCars.get(key);
  const pos = [], nor = [], col = [], c = new THREE.Color(), p = new THREE.Vector3(), M = new THREE.Matrix4(), N = new THREE.Matrix3();
  const put = (g, a, b, tint, vc) => { const P = g.attributes.position, Q = g.attributes.normal, C = vc && g.attributes.color, I = g.index; for (let i = a; i < b; i++) { const k = I ? I.getX(i) : i; p.fromBufferAttribute(P, k).applyMatrix4(M); pos.push(p.x, p.y, p.z); p.fromBufferAttribute(Q, k).applyMatrix3(N).normalize(); nor.push(p.x, p.y, p.z); if (C) col.push(C.getX(k), C.getY(k), C.getZ(k)); else col.push(tint.r, tint.g, tint.b); } };
  const all = (g, tint, vc) => put(g, 0, g.index ? g.index.count : g.attributes.position.count, tint, vc), at = (x, y, z, s = 1) => { M.makeScale(s, s, s).setPosition(x, y, z); N.getNormalMatrix(M); };
  const G = v.geo, tone = { paint: c.clone().set(v.color), trim: TRIM.color, chrome: new THREE.Color(0x9a9da1), accent: ACCENT.color, head: HEAD.color }, dark = new THREE.Color(0x10161d);
  at(0, 0, 0); G.parts.forEach((k, i) => { if (k === 'cabin') return; const q = G.body.groups[i]; put(G.body, q.start, q.start + q.count, tone[k]); }); all(G.glass, dark);
  if (G.door) { at(...G.hinge); const q = G.door.groups[0]; put(G.door, q.start, q.start + q.count, tone.paint); all(G.doorGlass, dark); }
  for (const w of v.wheels) { at(w.piv.position.x, w.piv.position.y - (v.ride || 0), w.piv.position.z, v.T.bus ? 1.35 : 1); all(wheelGeometryFar(), null, true); }
  v.modFar?.(pos, col, (g, tint) => { at(0, 0, 0); all(g, tint); });
  const g = new THREE.BufferGeometry(); for (const [n, a] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)); g.computeBoundingSphere(); farCars.set(key, g); return g;
}

const CABIN = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
const WHEEL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 });
const ACCENT = new THREE.MeshStandardMaterial({ color: 0x1d3f7a, roughness: 0.3, metalness: 0.2 });
const motorists = []; const motorist = () => { if (!motorists.length) for (const [a, b, c] of [['#3a5d8f', '#8d5524', '#120c08'], ['#8a2f2f', '#e0ac69', '#4a2a16'], ['#efeae0', '#5c3a21', '#120c08'], ['#4a4a4a', '#f1c27d', '#6b6b6b'], ['#7c8a5a', '#c68642', '#2a1a10']]) motorists.push(motoristGeometry(a, b, c)); return R.pick(motorists); };
let copGeo = null;

let carId = 1;
export class Vehicle {
  constructor(type, color, opts = {}) {
    this.id = carId++;
    this.type = type; const T = this.T = TYPES[type];
    this.color = color || R.pick(T.colors);
    if (T.bike) { buildBike(this, { paint: paintMat, HEAD, FAR }); this.begin(); this.alarm = false; if (T.pedal) { this.locked = false; this.fuel = this.fuelMax; } return; }
    const geo = carGeometry(type, T); this.geo = geo;
    this.group = new THREE.Group(); this.group.rotation.order = 'YXZ';
    this.chassis = new THREE.Group(); this.group.add(this.chassis);
    const mats = { paint: paintMat(this.color), trim: TRIM, chrome: CHROME, accent: ACCENT, head: HEAD, cabin: CABIN };
    this.body = new THREE.Mesh(geo.body.clone(), geo.parts.map((k) => mats[k])); this.body.castShadow = true; this.body.receiveShadow = true;
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0x5a0808, emissive: 0xff1a10, emissiveIntensity: 0.4 });
    this.tail = new THREE.Mesh(geo.tail, this.tailMat);
    this.glass = new THREE.Mesh(geo.glass, GLASS); this.glass.renderOrder = 2;
    this.chassis.add(this.body, this.tail, this.glass);
    // hinged driver door
    this.doorOpen = 0; this.doorWant = 0; this.doorT = 0; // doorT: seconds left before it swings shut
    if (geo.door) { this.door = new THREE.Mesh(geo.door, [mats.paint, TRIM]); this.door.castShadow = this.door.receiveShadow = true; this.door.position.set(...geo.hinge); const dg = new THREE.Mesh(geo.doorGlass, GLASS); dg.renderOrder = 2; this.door.add(dg); this.chassis.add(this.door); }
    this.wheelPiv = new THREE.Group(); this.wheelPiv.position.set(...geo.steer); this.wheelPiv.rotation.x = 0.42; this.swheel = new THREE.Mesh(steeringWheelGeometry(), TRIM); this.wheelPiv.add(this.swheel); this.chassis.add(this.wheelPiv);
    this.occupant = new THREE.Mesh(T.police ? (copGeo ||= motoristGeometry('#1f2b4a', '#a8693d', '#141a2b')) : motorist(), CABIN); this.occupant.scale.setScalar(0.9); this.occupant.position.set(T.W / 2 - 0.55, Math.min(geo.floor + 0.1, T.H - 1.06), T.bus ? T.L / 2 - 1.5 : 0.1); this.occupant.visible = false; this.chassis.add(this.occupant);
    if (T.police) {
      this.bar = [new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1010, emissiveIntensity: 0 }), new THREE.MeshStandardMaterial({ color: 0x000040, emissive: 0x1040ff, emissiveIntensity: 0 })];
      for (const s of [0, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.13, 0.24), this.bar[s]); m.position.set(s ? -0.32 : 0.32, T.H + 0.115, (geo.spec.rf + geo.spec.rb) / 2); this.chassis.add(m); }
    }
    T.fit?.(this); // lettering, lamps and the like
    // wheels
    const a = T.L / 2 - (T.bus ? 2.2 : 0.85), b = T.L / 2 - (T.bus ? 2.8 : 0.9);
    this.a = a; this.b = b; this.wb = a + b;
    this.wheels = [];
    for (const [x, z, front] of [[T.W / 2 - 0.12, a, 1], [-T.W / 2 + 0.12, a, 1], [T.W / 2 - 0.12, -b, 0], [-T.W / 2 + 0.12, -b, 0]]) {
      const piv = new THREE.Group(); piv.position.set(x, T.bus ? 0.486 : 0.36, z);
      const w = new THREE.Mesh(wheelGeometry(), WHEEL); w.castShadow = true;
      if (T.bus) w.scale.setScalar(1.35);
      piv.add(w); this.group.add(piv); this.wheels.push({ piv, w, front });
    }
    this.begin();
  }
  begin() {
    const T = this.T;
    // physics state
    this.x = 0; this.z = 0; this.y = 0; this.h = 0; this.vx = 0; this.vz = 0; this.r = 0; this.steer = 0; this.ax = 0; this.ay = 0;
    this.m = T.m; this.I = T.m * (T.L * T.L + T.W * T.W) / 12 * 1.15;
    this.cDrag = T.P / Math.pow(T.vmax, 3);
    this.health = T.hp; this.maxHealth = T.hp; this.fuel = T.fuel * R.range(0.4, 1); this.fuelMax = T.fuel;
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    this.mode = 'parked'; // parked | traffic | player | ai | wreck
    this.driver = null; this.passengers = []; this.locked = R() < 0.5; this.alarm = R() < 0.3; this.stolen = false; this.siren = false;
    this.slip = 0; this.wheelSpin = 0; this.dead = false; this.fireT = 0; this.lastHit = 0; this.lightsOn = 0; this.honkT = 0;
    this.circles = this.makeCircles();
    // small probes at the four body corners so noses and tails don't sink into walls between the main circles
    const cr = 0.22; this.corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => ({ o: a * (T.L / 2 - cr), s: b * (T.W / 2 - cr), r: cr })); this.probes = this.circles.concat(this.corners);
    this.radius = hyp(T.L, T.W) / 2;
  }
  // one place to repaint or char every painted panel
  setPaint(color) { this.color = color; if (this.T.bike) return repaintBike(this, paintMat(color)); const m = paintMat(color); this.body.material[0] = m; if (this.door) this.door.material[0] = m; }
  char() { if (this.T.bike) return burnBike(this); this.burnt = true; const burn = (m) => { const n = m.clone(); n.color = new THREE.Color(0x1a1714); n.metalness = 0.1; n.roughness = 1; if (n.emissive) n.emissiveIntensity = 0; return n; }; this.body.material = this.body.material.map(burn); if (this.door) this.door.material = this.door.material.map(burn); }
  makeCircles() { const T = this.T, n = T.bus ? 5 : 3, r = T.W / 2; const out = []; for (let i = 0; i < n; i++) out.push({ o: -T.L / 2 + r + (T.L - 2 * r) * (i / (n - 1)), r }); return out; }
  get speed() { return hyp(this.vx, this.vz); }
  get fwd() { return [Math.sin(this.h), Math.cos(this.h)]; }
  get forwardSpeed() { return this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); }
  place(x, z, h) { this.x = x; this.z = z; this.h = h; this.vx = this.vz = this.r = 0; this.y = heightAt(x, z); this.sync(0); }

  // ---------- physics (fixed step) ----------
  step(dt, assists = {}) {
    const T = this.T, g = 9.81, m = this.m;
    const fx = Math.sin(this.h), fz = Math.cos(this.h), rx = -Math.cos(this.h), rz = Math.sin(this.h);
    let u = this.vx * fx + this.vz * fz, v = this.vx * rx + this.vz * rz;
    const inp = this.input; const dead = this.dead || this.health <= 0;
    const surf = surfaceAt(this.x, this.z); this.surf = surf.kind; const wet = assists.wet || 0;
    const mu = T.mu * surf.mu * (1 - wet * 0.25) * (assists.arcade ? 1.15 : 1);
    // planted handling: the tires always hold. Full lock gives the tightest turn the car can make at this speed,
    // so it turns hard at any pace without sliding, and a knock from another car settles straight away.
    const L = this.wb, tall = T.hcg > 0.8 ? 0.82 : 1, aMax = mu * g * 1.6 * tall, au = Math.abs(u);
    const dmax = Math.min(T.steer, Math.atan(aMax * L / Math.max(au * au, 1)));
    const target = inp.steer * dmax, rate = dmax * (Math.abs(target) < Math.abs(this.steer) || target * this.steer < 0 ? 7 : 4.2 - Math.min(1.5, au * 0.045)); // hands move slower at speed, so lane changes are smooth rather than a flick
    this.steer = clamp(this.steer + clamp(target - this.steer, -dt * rate, dt * rate), -dmax, dmax);
    if (this.hands > 1 && this.mode === 'player') this.steer = clamp(this.steer + clamp(target - this.steer, -dt * rate, dt * rate) * (this.hands - 1), -dmax, dmax); // driving skill (gym.js)
    const d = this.steer, hb = inp.handbrake ? 1 : 0;
    // loads with longitudinal weight transfer ΔFz = m a_x h / L
    const dF = m * this.ax * T.hcg / L;
    const Fzf = Math.max(0, m * g * this.b / L - dF), Fzr = Math.max(0, m * g * this.a / L + dF);
    // longitudinal
    let Fx = 0;
    const throttle = dead || this.fuel <= 0 ? 0 : inp.throttle;
    if (throttle > 0) {
      const Pf = T.P * throttle;
      let drive = Math.min(Pf / Math.max(au, 3), mu * (T.drive === 'F' ? Fzf : T.drive === 'R' ? Fzr : Fzf + Fzr));
      if (u < -0.5) drive += mu * m * g * 0.8; // braking from reverse
      Fx += drive;
    }
    if (inp.brake > 0) {
      if (u > 0.8) Fx -= mu * m * g * 1.05 * inp.brake;
      else if (!dead && u > (T.bus ? -5 : T.bike ? -1.5 : -11)) Fx -= Math.min(T.P * 0.45 / Math.max(au, 3), m * g * 0.5) * inp.brake; // reverse gear
    }
    if (throttle === 0 && !inp.brake && !hb) Fx -= Math.sign(u) * m * (T.pedal ? 0.05 : 0.75) * Math.min(1, au / 4); // engine braking when you lift off
    if (hb) Fx -= Math.sign(u) * Math.min(au * m * 4, mu * m * g * 0.75);
    if (T.brake && inp.brake > 0 && u > 0.8) Fx -= mu * m * g * 1.05 * (T.brake - 1) * inp.brake; // upgraded brakes (carshop.js)
    Fx -= this.cDrag * u * au + 12 * u + Math.sign(u) * m * 0.12 * (au > 0.2 ? 1 : 0);
    const ax = Fx / m + v * this.r;
    u += ax * dt; v -= u * this.r * dt;
    const yaw = clamp(u * Math.tan(d) / L, -aMax / Math.max(au, 1), aMax / Math.max(au, 1)), knocked = Math.abs(v) > 3.5 || Math.abs(this.r - yaw) > 2.5, k = knocked ? 5 : 24;
    this.r += (yaw - this.r) * (1 - Math.exp(-k * dt)); v *= Math.exp(-k * dt);
    // low-speed stabilisation (prevents jitter and spinning on the spot)
    if (Math.abs(u) < 2.5) { const k = 1 - Math.abs(u) / 2.5; v *= 1 - k * Math.min(1, dt * 12); const kin = u * Math.tan(d) / L; this.r = lerp(this.r, kin, k * Math.min(1, dt * 15)); }
    if (Math.abs(u) < 0.08 && throttle === 0 && inp.brake === 0) u = 0;
    this.ax = lerp(this.ax, ax, Math.min(1, dt * 8)); this.ay = lerp(this.ay, u * this.r, Math.min(1, dt * 8));
    this.slip = knocked && au > 3 ? 0.4 : hb * Math.min(1, au / 12) * 0.3;
    this.vx = fx * u + rx * v; this.vz = fz * u + rz * v;
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; if (T.bike) [nx, nz] = bikeAdvance(this, nx, nz);
    // terrain step check (museum plinth etc.)
    let hy = heightAt(nx, nz); if (hy < -3) hy = this.y; // over open water: water.js takes it from here
    if (hy - this.y > 0.9) { // wall: bounce back
      this.vx *= -0.3; this.vz *= -0.3; this.damage(Math.abs(u) * 30); this.r *= 0.5;
    } else { this.x = nx; this.z = nz; this.y = lerp(this.y, hy, Math.min(1, dt * 10)); }
    this.h -= this.r * dt;
    this.wheelSpin += u * dt / 0.36;
    if (throttle > 0) this.fuel -= throttle * dt * 0.012 * (T.P / 150e3);
  }
  // change in speed (dvx, dvz) applied at an offset from the middle of the car
  twist(ox, oz, dvx, dvz) { const t = (oz * dvx - ox * dvz) * this.m / this.I; this.r = clamp(this.r - t, -4, 4); }
  damage(amount, source) {
    if (amount <= 0 || this.dead) return;
    if (this.T.bike && source?.isPlayer && this.npc) this.riderShot = source; // the rider is what you hit
    if (this.T.pedal) return; // nothing on it burns
    this.health -= amount; this.lastHit = performance.now(); if (source?.isPlayer || source?.mode === 'player') this.blame = true; // you had a hand in it, so what happens next is on you
    if (this.health <= 0 && !this.fireT) this.fireT = 4 + Math.random() * 2; // burns then explodes
    this.onDamage?.(amount, source);
  }
  // deform the body near a local impact point (soft-body-lite)
  dent(lx, lz, strength) {
    if (this.T.bike) return;
    const pos = this.body.geometry.attributes.position; const s = Math.min(0.35, strength);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); const d = hyp(x - lx, z - lz);
      if (d < 1.2) { const k = (1 - d / 1.2) * s; pos.setXYZ(i, x - Math.sign(lx || 1e-6) * k * (Math.abs(lx) > Math.abs(lz) / 2 ? 1 : 0.2), y - k * 0.3 * Math.random(), z - Math.sign(lz || 1e-6) * k * (Math.abs(lz) > this.T.L / 2 - 0.6 ? 1 : 0.2)); }
    }
    pos.needsUpdate = true; this.body.geometry.computeVertexNormals();
  }
  // far cars drop the parts nobody can make out: cabin, driver, steering wheel, then their shadow
  lod(d) {
    if (this.T.bike) return lodBike(this, d);
    const near = d < 45, sh = d < 75, wl = d < 28;
    if (near !== this._near) { this._near = near; this.rest = 0; }
    if (wl !== this._wl) { this._wl = wl; for (const w of this.wheels) w.w.geometry = wl ? this.rimGeo || wheelGeometry() : wheelGeometryFar(); }
    if (this.cabin) this.cabin.visible = near; if (this.swheel) this.swheel.visible = near; if (!near) this.occupant.visible = false;
    // burnt and badly dented ones keep their own shape
    const one = d > (LITE.on ? 32 : 50) + (this._one ? 0 : 5) && !this.dead && !this.burnt && !(this.doorOpen > 0.02);
    if (one !== !!this._one || (one && this._oneC !== this.color)) {
      this._one = one; this._oneC = this.color; this.rest = 0;
      if (one) { if (!this.far) { this.far = new THREE.Mesh(farCar(this), FAR); this.far.castShadow = this.far.receiveShadow = true; this.chassis.add(this.far); } this.far.geometry = farCar(this); }
      if (this.far) this.far.visible = one; this.body.visible = this.glass.visible = !one; if (this.door) this.door.visible = !one; for (const w of this.wheels) w.piv.visible = !one; this.wheelPiv.visible = !one;
    }
    if (sh !== this._sh) { this._sh = sh; this.group.traverse(o => { if (o.isMesh && (o.userData.cs ??= o.castShadow)) o.castShadow = sh; }); }
  }
  // follow the ground under each wheel: noses rise over curbs and up slopes
  ground(dt) {
    const s = Math.sin(this.h), c = Math.cos(this.h), w = this.T.W / 2 - 0.12, top = this.y + 0.9, H = this.wh ||= [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) { const f = i < 2 ? this.a : -this.b, r = i % 2 ? -w : w, g = heightAt(this.x + s * f + c * r, this.z + c * f - s * r); H[i] = g > top ? this.y : g; }
    const k = dt > 0 ? 1 - Math.exp(-dt * 16) : 1, p = Math.atan2((H[2] + H[3] - H[0] - H[1]) / 2, this.wb), q = Math.atan2((H[0] + H[2] - H[1] - H[3]) / 2, w * 2), y = (H[0] + H[1] + H[2] + H[3]) / 4 - this.y;
    this.gp = lerp(this.gp || 0, clamp(p, -0.45, 0.45), k); this.gr = lerp(this.gr || 0, clamp(q, -0.3, 0.3), k); this.gy = lerp(this.gy || 0, clamp(y, -0.4, 0.4), k);
  }
  sync(dt, time = 0) {
    if (this.T.bike) return syncBike(this, dt);
    // a parked car that has come to rest looks the same until something touches it
    const moved = this.x !== this._sx || this.z !== this._sz || this.h !== this._sh2 || this.steer !== this._ss || this.wheelSpin !== this._sw || this.doorWant !== this.doorOpen || this.doorT > 0 || this.mode !== this._sm || this.held !== this._she || this.dead !== this._sd || this.lightsOn !== this._sl;
    if (this.speed < 0.05 && this.mode !== 'player') { this.ax *= 0.9; this.ay *= 0.9; }
    this.rest = moved || dt === 0 || this.mode === 'player' || this.siren || this.speed > 0.05 || Math.abs(this.ax) + Math.abs(this.ay) > 0.01 ? 0 : (this.rest || 0) + dt;
    if (this.rest > 1.5) return;
    this._sx = this.x; this._sz = this.z; this._sh2 = this.h; this._ss = this.steer; this._sw = this.wheelSpin; this._sm = this.mode; this._she = this.held; this._sd = this.dead; this._sl = this.lightsOn;
    if (this.speed > 0.05 || dt === 0 || this.gp === undefined) this.ground(dt);
    this.group.position.set(this.x, this.y + this.gy, this.z); this.group.rotation.set(this.gp, this.h, this.gr);
    // suspension: the body is a weight on springs, so it dives, squats, rolls and settles with a little overshoot
    const S = this.susp ||= { p: 0, pv: 0, r: 0, rv: 0, y: 0, yv: 0, d: 0 }, hk = this.T.hcg / 0.55, soft = this.T.cls === 'Sports' ? 0.75 : this.T.cls === 'Muscle' ? 1.25 : 1, st = Math.min(dt, 0.05);
    if (st > 0) {
      const pt = clamp(-this.ax * 0.0072 * hk * soft, -0.085, 0.085), rt = clamp(-this.ay * 0.0036 * hk * soft, -0.075, 0.075), sp = this.speed; S.d += sp * st;
      const rough = this.surf === 'cobble' ? 1 : this.surf === 'grass' ? 1.4 : 0.22, bump = Math.min(1, sp / 12) * rough * 0.006, yt = (Math.sin(S.d * 1.7) + Math.sin(S.d * 2.9 + this.id)) * bump;
      for (let n = 0; n < 2; n++) { const h = st / 2; S.pv += ((pt - S.p) * 95 - S.pv * 9) * h; S.p += S.pv * h; S.rv += ((rt - S.r) * 85 - S.rv * 8.5) * h; S.r += S.rv * h; S.yv += ((yt - S.y) * 160 - S.yv * 12) * h; S.y += S.yv * h; }
    }
    this.chassis.rotation.set(S.p, 0, S.r); this.chassis.position.y = S.y + (this.ride || 0);
    if (!this._one) for (const w of this.wheels) { w.w.rotation.x = this.wheelSpin / (this.T.bus ? 1.35 : 1); w.piv.rotation.y = w.front ? -this.steer : 0; }
    // steering wheel, driver door and the motorist behind the glass
    if (this.swheel.visible) this.swheel.rotation.z = this.steer * 3.2;
    if (this.doorT > 0) { this.doorT -= dt; this.doorWant = this.doorT > 0 ? 1 : 0; }
    if (this.door) { this.doorOpen += clamp(this.doorWant - this.doorOpen, -dt * 3.2, dt * 4); this.door.rotation.y = -1.15 * smooth01(this.doorOpen); }
    this.occupant.visible = !this.dead && (this.held || this.mode === 'traffic' || this.mode === 'cop' || (this.mode === 'ai' && this.driverPed !== null && !this.abandoned));
    const braking = this.mode === 'traffic' ? this.braking : this.input.brake > 0.1 && this.forwardSpeed > 0.5;
    this.tailMat.emissiveIntensity = braking ? 3 : 0.4 + this.lightsOn * 0.6;
    if (this.bar) { const on = this.siren; const ph = Math.floor(time * 6) % 2; this.bar[0].emissiveIntensity = on && ph ? 6 : 0; this.bar[1].emissiveIntensity = on && !ph ? 6 : 0; }
  }
  worldCircle(c, out) { const s = c.s || 0; out.x = this.x + Math.sin(this.h) * c.o + Math.cos(this.h) * s; out.z = this.z + Math.cos(this.h) * c.o - Math.sin(this.h) * s; return out; }
}

export { paintMat, GLASS, HEAD, TRIM };
const smooth01 = (t) => t * t * (3 - 2 * t);
const _p = { x: 0, z: 0 }, _hits = [];
// resolve vehicle vs static world, returns impact speed
export function collideStatic(v, dt) {
  let impact = 0; colliders.wet = v.mode === 'player' || v.boat || !!v.abandoned; // only your own driving puts a car in the river
  for (const c of v.probes) {
    v.worldCircle(c, _p); const ox = _p.x, oz = _p.z; _hits.length = 0;
    if (colliders.resolveCircle(_p, c.r, v.y + 1.5, _hits)) {
      let gave = 0;
      for (const h of _hits) {
        // light poles, bins and the like give way to a fast car; everything else stops it
        if (h.box.prop && window.game?.city.props.crash(h.box.prop, v.vx, v.vz)) { const K = KIND[h.box.prop.kind], keep = 1 - K.slow * Math.min(1, 1500 / v.m) ; v.vx *= keep; v.vz *= keep; v.r += (Math.random() - 0.5) * K.slow; v.damage(K.hurt); v.dent(c.s || 0, v.forwardSpeed > 0 ? v.T.L / 2 : -v.T.L / 2, K.slow * 0.5); v.onImpact?.(3 + K.slow * 20); gave++; continue; }
        if (h.box.rail && window.game?.features.water?.breach(h.box, v, h)) { gave++; continue; }
        const vn = v.vx * h.nx + v.vz * h.nz;
        if (vn < 0) {
          impact = Math.max(impact, -vn);
          v.vx -= vn * h.nx * 1.25; v.vz -= vn * h.nz * 1.25; // restitution 0.25
          const tvx = v.vx - (v.vx * h.nx + v.vz * h.nz) * h.nx, tvz = v.vz - (v.vx * h.nx + v.vz * h.nz) * h.nz;
          v.vx -= tvx * Math.min(1, 0.25 * -vn * dt * 4); v.vz -= tvz * Math.min(1, 0.25 * -vn * dt * 4);
          // torque from off-center hit
          v.twist(ox - v.x, oz - v.z, h.nx * -vn * 0.35, h.nz * -vn * 0.35);
        }
      }
      if (gave < _hits.length) { v.x += _p.x - ox; v.z += _p.z - oz; }
    }
  }
  colliders.wet = false;
  if (impact > 4) { v.damage((impact - 4) * (impact - 4) * 2.2, 'wall'); v.onImpact?.(impact); const lx = 0, lz = v.forwardSpeed > 0 ? v.T.L / 2 : -v.T.L / 2; if (impact > 8) v.dent(lx + (Math.random() - 0.5) * v.T.W, lz, impact * 0.012); }
  return impact;
}
const _a = { x: 0, z: 0 }, _b = { x: 0, z: 0 };
export function collideVehicles(v1, v2) {
  if (Math.abs(v1.y - v2.y) > 1.6) return 0; // a boat below the quay and a car up on it
  if (Math.abs(v1.x - v2.x) > v1.radius + v2.radius || Math.abs(v1.z - v2.z) > v1.radius + v2.radius) return 0;
  let impact = 0;
  for (const c1 of v1.circles) for (const c2 of v2.circles) {
    v1.worldCircle(c1, _a); v2.worldCircle(c2, _b);
    const dx = _a.x - _b.x, dz = _a.z - _b.z, rr = c1.r + c2.r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-6) {
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = rr - d;
      const im1 = 1 / v1.m, im2 = 1 / v2.m, s = im1 + im2;
      v1.x += nx * pen * im1 / s; v1.z += nz * pen * im1 / s; v2.x -= nx * pen * im2 / s; v2.z -= nz * pen * im2 / s;
      const rvx = v1.vx - v2.vx, rvz = v1.vz - v2.vz, vn = rvx * nx + rvz * nz;
      if (vn < 0) {
        const j = -(1.3) * vn / s;
        v1.vx += j * im1 * nx; v1.vz += j * im1 * nz; v2.vx -= j * im2 * nx; v2.vz -= j * im2 * nz;
        // the point of contact decides the spin: a clip on the rear corner turns the car, a square hit doesn't
        const px = (_a.x + _b.x) / 2, pz = (_a.z + _b.z) / 2, q = 0.55; v1.twist(px - v1.x, pz - v1.z, j * im1 * nx * q, j * im1 * nz * q); v2.twist(px - v2.x, pz - v2.z, -j * im2 * nx * q, -j * im2 * nz * q);
        impact = Math.max(impact, -vn);
      }
    }
  }
  if (impact > 3) {
    const dmg = (impact - 3) * (impact - 3) * 2;
    v1.damage(dmg * v2.m / (v1.m + v2.m) * 1.6, v2); v2.damage(dmg * v1.m / (v1.m + v2.m) * 1.6, v1);
    if (impact > 7) { v1.dent(0, v1.T.L / 2 * Math.sign(((v2.x - v1.x) * Math.sin(v1.h) + (v2.z - v1.z) * Math.cos(v1.h)) || 1), impact * 0.01); }
  }
  return impact;
}
