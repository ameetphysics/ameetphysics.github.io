// Riding motorcycles and bicycles: getting on and off, pedalling, being thrown, riders in traffic, and the bike share docks.
// The models, the leaning and the rider's hands and feet are in bikebody.js; the driving itself is the Vehicle code cars use.
import * as THREE from 'three';
import { Vehicle } from './vehicles.js';
import { ridden, dropRider } from './bikebody.js';
import { heightAt } from './city.js';
import { colliders } from './map.js';
import { paint } from './kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, angDiff, hyp, R } from './util.js';

// ---------------------------------------------------------------- the player on a bike (called from player.js)
export function mountBike(P, v) {
  P.leaveT = 0; P.rideFor = 0; v.foot = 1; v.down = 0; v.pilot = { char: P.ped.char, t: 0 };
  if (v.dock) { // out of the dock: pay, and it rolls back into the street by itself
    const s = P.g.state; v.dock = null; P.backT = 0.95; v.owned = false; P.g.audio?.beep?.(1320, 0.07, 0.05, 'sine'); P.g.audio?.beep?.(1760, 0.09, 0.05, 'sine', 0.1);
    if (s.cash >= 4) { s.cash -= 4; P.g.toast('<b>$4</b> for the ride. Leave it anywhere.'); } else P.g.toast('Card declined. The dock lets go anyway.');
  } else P.backT = 0;
}
// returns true when the rider has come off
export function rideBike(P, v, dt) {
  const g = P.g, inp = g.input, T = v.T, I = v.input, C = P.ped.char, o = v.pilot ||= { char: C, t: 0 }; o.char = C;
  P.seatT = P.leaveT > 0 ? P.seatT : Math.min(1, (P.seatT ?? 1) + dt * 1.65); o.t = P.seatT; P.rideFor = (P.rideFor || 0) + dt;
  // come off if the speed changes faster than anyone can hold on to
  const dx = v.vx - (P.pvx ?? v.vx), dz = v.vz - (P.pvz ?? v.vz), dv = hyp(dx, dz), ox = P.pvx ?? v.vx, oz = P.pvz ?? v.vz; P.pvx = v.vx; P.pvz = v.vz;
  if (dv > (T.pedal ? 6 : 10)) { const was = hyp(ox, oz) > v.speed; return thrown(P, v, was ? ox : v.vx, was ? oz : v.vz, dv); }
  if (dv > 1.2 && P.seatT >= 1) C.jolt(-dx, -dz, Math.min(7, 1.5 + dv * 0.7));
  if (P.seatT < 0.92 || P.leaveT > 0) { I.throttle = 0; I.steer = 0; I.brake = v.forwardSpeed > 0.4 ? 1 : 0; I.handbrake = 1; }
  else if (P.backT > 0) { P.backT -= dt; I.throttle = 0; I.brake = 1; I.handbrake = 0; }
  P.sprinting = false;
  if (T.pedal) {
    const push = I.throttle > 0.1, hard = push && inp.down('ShiftLeft', 'ShiftRight') && P.stamina > 1 && !P.winded; v.fuel = v.fuelMax;
    if (hard) { P.stamina -= dt * (13 - g.state.skills.stamina * 0.07); g.skill('stamina', dt * 0.4); if (P.stamina <= 1) P.winded = true; } else { P.stamina = Math.min(100, P.stamina + dt * (push ? 5 : 12)); if (P.stamina > 25) P.winded = false; }
    I.throttle *= hard ? 1 : P.winded ? 0.3 : 0.5; if (inp.hit('KeyH')) { g.features?.bikes?.bell(); g.peds.alarm(v.x, v.z, 7, 0); }
  } else P.stamina = Math.min(100, P.stamina + dt * 12);
  const cam = g.camRig.forward(), rel = angDiff(v.h, Math.atan2(cam.x, cam.z)); P.hornT = Math.max(0, (P.hornT || 0) - dt);
  if (P.aiming !== !!P.gunOut) { P.gunOut = P.aiming; C.hold(P.aiming ? P.gun : null); }
  o.aim = P.aiming && P.seatT >= 1 ? clamp(rel, -2.1, 2.1) : null; o.look = I.brake > 0.2 && v.forwardSpeed < -0.3 ? -1.4 : undefined;
  return false;
}
function thrown(P, v, vx, vz, dv) {
  const g = P.g, x = v.x, z = v.z, sp = hyp(vx, vz) || 1; P.exit(true); v.down = R() < 0.5 ? 1 : -1; v.vx = vx * 0.25; v.vz = vz * 0.25;
  const q = { x: x - vx / sp * 0.3, z: z - vz / sp * 0.3 }; colliders.resolveCircle(q, 0.4, v.y + 1); P.ped.setPos(q.x, q.z, v.h); P.ped.pos.y += 0.6;
  P.tumble(vx * 0.8, vz * 0.8); g.audio?.punch?.(); g.audio?.crash?.(dv / 14); g.fx.dust(q.x, 0.3, q.z); g.fx.shake = Math.max(g.fx.shake, 0.6); g.combat.hitPlayer(clamp((dv - 6) * 2.4, 4, 65), null, 'bail'); return true;
}
// F: swing the leg back over and step down. At speed you simply come off
export function stepOff(P, v, dt) {
  const g = P.g;
  if (P.leaveT > 0) { P.leaveT -= dt; P.seatT = clamp(P.leaveT / 0.55, 0, 1); if (v.pilot) v.pilot.t = P.seatT; if (P.leaveT > 0) return true; const h = v.h - Math.PI / 2; P.exit(true); P.ped.h = h; P.ped.char.root.rotation.y = h; P.seatT = 1; return true; }
  if (!g.input.hit('KeyF')) return false;
  if (P.seatT < 1) return true; if (v.speed > 5) { P.exit(); v.down = 1; } else P.leaveT = 0.55;
  return true;
}
// the other lead on the back seat; syncBike puts them there once the bike has moved
export function pillionOn(P, v, other) { other.riding = true; other.h = v.h; if (P.seatT >= 1 && !(P.leaveT > 0)) v.pillion = other.char; }

// ---------------------------------------------------------------- docks
// x, z: the curb behind the middle of the row. h: the way the parked bikes face (into the curb)
const DOCKS = [
  { name: 'Dilworth Park', x: -93, z: -45, h: Math.PI / 2 }, { name: 'Rittenhouse Square', x: -262, z: 207, h: 0 }, { name: "Penn's Landing", x: 707, z: 160, h: Math.PI / 2 },
  { name: 'Boathouse Row', x: -626, z: -665, h: Math.PI / 2 }, { name: 'Temple', x: 238, z: -793, h: 0 },
];
const SLOT = 0.82, SLOTS = 6;
let dockGeo = null, dockMat, signMat;
function docks() {
  if (dockGeo) return dockGeo; const p = [], add = (g, c) => p.push(paint(g, c)), box = (w, h, d, x, y, z, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), W = SLOT * SLOTS;
  add(box(W + 1.1, 0.035, 0.5, 0.45, 0.018, 0.02), '#3c4046');
  for (let i = 0; i < SLOTS; i++) { const x = (i - (SLOTS - 1) / 2) * SLOT; // a wedge with a slot for the front wheel
    for (const s of [-1, 1]) { const q = new THREE.Shape([[-0.24, 0], [0.16, 0], [0.13, 0.62], [0.0, 0.66], [-0.08, 0.5]].map((a) => new THREE.Vector2(...a))), g = new THREE.ExtrudeGeometry(q, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }); g.rotateY(-Math.PI / 2).translate(x + s * 0.075 + 0.025, 0.03, 0.02); add(g, '#c9ccd0'); }
    add(box(0.13, 0.1, 0.05, x, 0.6, 0.1), '#1f6fc0'); add(box(0.05, 0.02, 0.012, x, 0.705, 0.03), '#4fd07a'); add(box(0.12, 0.04, 0.12, x, 0.69, 0.075), '#22262c'); }
  const k = W / 2 + 0.52; add(box(0.52, 1.95, 0.16, k, 1.0, 0.08), '#22262c'); add(box(0.56, 0.05, 0.2, k, 1.99, 0.08), '#1f6fc0'); add(box(0.26, 0.2, 0.05, k, 1.02, -0.01, 0.35), '#8fb7d8'); add(box(0.2, 0.07, 0.03, k, 0.84, -0.005), '#0e1013'); add(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 10).translate(k, 2.36, 0.08), '#8d9095'); add(box(0.62, 0.03, 0.42, k, 2.74, 0.08, 0.5), '#182a4a');
  dockGeo = mergeGeometries(p, false); dockGeo.computeBoundingSphere(); dockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 });
  const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#1f6fc0'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 52px "Saira Condensed", sans-serif'; g.fillText('Quaker City', 128, 66); g.font = '600 38px "Saira Condensed", sans-serif'; g.fillText('bike share', 128, 118); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; signMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 });
  dockGeo.userData.sign = [1, -1].map((s) => new THREE.PlaneGeometry(0.46, 0.29).rotateY(s < 0 ? Math.PI : 0).translate(k, 1.55, 0.08 + s * 0.084)); dockGeo.userData.sign = mergeGeometries(dockGeo.userData.sign, false); return dockGeo;
}

export class Bikes {
  constructor(G) {
    this.g = G; this.t = 0;
    this.docks = DOCKS.map((d) => { const f = [Math.sin(d.h), Math.cos(d.h)], l = [f[1], -f[0]], hw = SLOT * SLOTS / 2 + 0.05, at = (x, z) => ({ x: d.x + l[0] * x + f[0] * z, z: d.z + l[1] * x + f[1] * z }); // at: +x to the left of the bikes, +z into the curb
      for (const [x0, x1, z0, z1, h] of [[-hw, hw, -0.06, 0.12, 0.75], [hw + 0.2, hw + 0.75, -0.02, 0.18, 2]]) { const a = at(x0, z0 - 0.12), b = at(x1, z1 - 0.12); colliders.add({ x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z), h, kind: 'dock' }); }
      return { ...d, at, on: false, bikes: [], mesh: null }; });
    // knocked out while riding: you leave the bike at its speed
    G.events.on('lifeEnd', (kind) => { const P = G.player, v = P.vehicle; if (kind !== 'WASTED' || !v?.T.bike || v.speed < 3) return; const { x, z, vx, vz } = v; P.exit(true); v.down = 1; P.ped.setPos(x, z, v.h); P.ped.down = 2.6; P.ped.knock(vx, vz, Math.min(10, hyp(vx, vz) * 0.7), 2.2); });
  }
  icons() { return this.docks.map((d) => ({ x: d.x, z: d.z, c: '#6db3f2', t: 'B', label: 'Bike share', small: true })); }
  brief() { return [['Bike share', `Docks at ${DOCKS.map((d) => d.name).join(', ')}. Press F at a bike.`]]; }
  controls() { return [['Shift', 'Pedal harder on a bicycle'], ['F', 'Get on or off a motorcycle or bicycle']]; }
  bell() { const a = this.g.audio; for (const w of [0, 0.16]) for (const [f, k] of [[2350, 0.09], [3570, 0.045], [5210, 0.02]]) a?.beep?.(f, 0.5, k, 'sine', w); }

  update(dt) {
    const G = this.g, P = G.player; this.wheelTick(P.vehicle?.T.pedal ? P.vehicle : null);
    if (G.inside) return;
    for (const v of G.vehicles) {
      if (!v.T.bike || v === P.vehicle) continue; const shot = v.riderShot; v.riderShot = null;
      if (ridden(v)) { const dv = hyp(v.vx - (v._rx ?? v.vx), v.vz - (v._rz ?? v.vz)), rx = v._rx, rz = v._rz; if (shot) this.throwRider(v, v.vx, v.vz, shot, 0); else if (dv > 7 && dv < 60 && dt > 0) this.throwRider(v, rx, rz, v.blame ? P.ped : null, dv); }
      v._rx = v.vx; v._rz = v.vz;
    }
    this.t -= dt; if (this.t > 0) return; this.t = 0.5; const p = P.pos;
    for (const d of this.docks) { const r = hyp(d.x - p.x, d.z - p.z); if (!d.on && r < 125) this.open(d); else if (d.on && r > 210) this.close(d); }
  }
  // the rider goes over the bars (or is shot off) and is a person on the street from then on
  throwRider(v, vx, vz, from, dv) {
    const G = this.g, look = v.look || G.peds.makeLook('civ'); if (v.mode === 'traffic') G.traffic.disrupt(v); v.held = false; v.abandoned = true; v.driverPed = null; v.mode = 'parked'; v.down = R() < 0.5 ? 1 : -1; dropRider(v); v.look = null;
    const q = { x: v.x, z: v.z }; colliders.resolveCircle(q, 0.4, v.y + 1); const p = G.peds.spawn(look, q.x, q.z, { role: 'civ', h: v.h }); p.pos.y += 0.6;
    if (dv) { p.hitV = { x: vx || Math.sin(v.h), z: vz || Math.cos(v.h) }; p.hurt(Math.min(90, dv * 4.5), from, 'car'); if (from) G.crime('hitrun', p.dead ? 2 : 1, q.x, q.z); }
    else { p.hurt(34, from, 'shot'); if (!p.dead) { p.stagger = 0; p.down = 3.2; p.knock(vx || 0.1, vz, Math.min(9, hyp(vx, vz) * 0.6), 1.4); } G.crime('shoot', p.dead ? 3 : 2, q.x, q.z); }
    return p;
  }
  open(d) {
    const G = this.g; d.on = true;
    if (!d.mesh) { const g = docks(), m = new THREE.Mesh(g, dockMat), s = new THREE.Mesh(g.userData.sign, signMat), at = d.at(0, -1); m.add(s); m.castShadow = m.receiveShadow = true; m.position.set(d.x, heightAt(at.x, at.z), d.z); m.rotation.y = d.h; m.updateMatrixWorld(true); m.userData.still = true; d.mesh = m; G.scene.add(m); }
    d.mesh.visible = true;
    for (const i of [0, 2, 4]) {
      const c = d.at((i - (SLOTS - 1) / 2) * SLOT, -1.02), near = G.vehicles.find((o) => !o.T.bus && hyp(o.x - c.x, o.z - c.z) < o.T.L / 2 + 0.7);
      if (near) { if (near.mode !== 'parked' || near.keep || near.owned || near === G.player.vehicle || G.inView?.(near.x, 1, near.z, 3)) continue; G.removeVehicle(near); }
      const v = new Vehicle('bicycle'); v.place(c.x, c.z, d.h); v.dock = d; v.lean = 0; G.addVehicle(v); d.bikes.push(v); G.traffic.adopt(v);
    }
  }
  close(d) { const G = this.g; d.on = false; d.mesh.visible = false; for (const v of d.bikes) if (v.dock && v !== G.player.vehicle && G.vehicles.includes(v)) G.removeVehicle(v); d.bikes.length = 0; }

  // the click of the rear hub when you stop pedalling: one recorded turn, played at the speed of the wheel
  wheelTick(v) {
    const a = this.g.audio, ctx = a?.ctx; if (!ctx || (!v && !this.tick)) return;
    if (!this.tick) { const n = 14, len = Math.floor(ctx.sampleRate * 0.5), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const o = Math.floor(i / n * len), k = 0.75 + Math.random() * 0.25; for (let j = 0; j < 260 && o + j < len; j++) d[o + j] += Math.exp(-j / 38) * Math.sin(j * 0.55) * k; } const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(a.sfx); s.start(); this.tick = { s, g }; }
    const sp = v ? Math.abs(v.forwardSpeed) : 0, on = v && v.input.throttle < 0.05 && sp > 0.7, t = ctx.currentTime; this.tick.g.gain.setTargetAtTime(on ? 0.05 * lerp(0.6, 1, clamp(sp / 6, 0, 1)) : 0, t, 0.03); if (v) this.tick.s.playbackRate.setTargetAtTime(clamp(sp / 5.5, 0.2, 1.8), t, 0.05);
  }
}
