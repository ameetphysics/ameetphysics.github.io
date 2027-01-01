// Traffic AI: lane-following cars that obey lights, keep distance, brake for people; plus parked cars.
import { Vehicle, TRAFFIC_MIX, TYPES } from './vehicles.js';
import { MOTOS } from './bikebody.js';
import { roadHalf, laneOff, buildRoadGraph } from './map.js';
import { R, clamp, angDiff, hyp } from './util.js';

const CYCLE = 22; // traffic-light cycle (s): N–S green 0–9, yellow 9–11, E–W green 11–20, yellow 20–22
export function lightState(node, time, axis) { // axis 'x' = vehicles travelling along z (N–S street)
  if (!node || !node.light) return 'g';
  const t = (time + node.light.off) % CYCLE;
  const ns = t < 9 ? 'g' : t < 11 ? 'y' : 'r';
  const ew = t < 11 ? 'r' : t < 20 ? 'g' : t < 22 ? 'y' : 'r';
  return axis === 'x' ? ns : ew;
}

export class Traffic {
  constructor(game) {
    this.g = game; this.graph = game.graph || (game.graph = buildRoadGraph());
    this.cars = []; this.parked = []; this.max = game.quality.traffic || 30; this.maxParked = 22; this.t = 0; this.spawnT = 0;
  }
  // ---- lane geometry ----
  legFor(a, b) {
    const dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z);
    const rx = -dz, rz = dx; // right of direction
    const axis = dx !== 0 ? 'z' : 'x'; // street line axis we travel on (x-line => moving along z)
    const lineVal = axis === 'x' ? a.x : a.z;
    const off = laneOff(lineVal);
    const clearA = (axis === 'x' ? roadHalf('z', a.z) : roadHalf('x', a.x)) + 6;
    const clearB = (axis === 'x' ? roadHalf('z', b.z) : roadHalf('x', b.x)) + 6;
    const p0 = { x: a.x + dx * clearA + rx * off, z: a.z + dz * clearA + rz * off };
    const p1 = { x: b.x - dx * clearB + rx * off, z: b.z - dz * clearB + rz * off };
    return { type: 'line', a, b, p0, p1, dx, dz, axis, len: hyp(p1.x - p0.x, p1.z - p0.z) };
  }
  turnLeg(l1, l2) {
    const p0 = l1.p1, p1 = l2.p0;
    let c;
    if (l1.dx === l2.dx && l1.dz === l2.dz) c = { x: (p0.x + p1.x) / 2, z: (p0.z + p1.z) / 2 };
    else { const t = (p1.x - p0.x) * l1.dx + (p1.z - p0.z) * l1.dz; c = { x: p0.x + l1.dx * t, z: p0.z + l1.dz * t }; }
    const len = hyp(c.x - p0.x, c.z - p0.z) + hyp(p1.x - c.x, p1.z - c.z);
    return { type: 'turn', p0, c, p1, len: Math.max(len * 0.92, 1) };
  }
  pointOn(leg, s, out) {
    if (leg.type === 'line') { const t = clamp(s / leg.len, 0, 1); out.x = leg.p0.x + (leg.p1.x - leg.p0.x) * t; out.z = leg.p0.z + (leg.p1.z - leg.p0.z) * t; out.h = Math.atan2(leg.dx, leg.dz); return out; }
    const t = clamp(s / leg.len, 0, 1), u = 1 - t;
    out.x = u * u * leg.p0.x + 2 * u * t * leg.c.x + t * t * leg.p1.x; out.z = u * u * leg.p0.z + 2 * u * t * leg.c.z + t * t * leg.p1.z;
    const tx = 2 * u * (leg.c.x - leg.p0.x) + 2 * t * (leg.p1.x - leg.c.x), tz = 2 * u * (leg.c.z - leg.p0.z) + 2 * t * (leg.p1.z - leg.c.z);
    out.h = Math.atan2(tx, tz); return out;
  }
  nextNode(prev, cur) {
    const opts = cur.edges.filter(n => n !== prev);
    if (!opts.length) return prev; // dead end: U-turn
    // prefer straight
    const dx = Math.sign(cur.x - prev.x), dz = Math.sign(cur.z - prev.z);
    const straight = opts.find(n => Math.sign(n.x - cur.x) === dx && Math.sign(n.z - cur.z) === dz);
    if (straight && R() < 0.62) return straight;
    return R.pick(opts);
  }
  // ---- spawning ----
  randomEdgeNear(px, pz, rMin, rMax) {
    for (let k = 0; k < 20; k++) {
      const n = R.pick(this.graph.list); const d = hyp(n.x - px, n.z - pz);
      if (d < rMin || d > rMax || !n.edges.length) continue;
      return [n, R.pick(n.edges)];
    }
    return null;
  }
  spawnCar(px, pz, rMin = 140, rMax = 280) {
    const e = this.randomEdgeNear(px, pz, rMin, rMax); if (!e) return;
    const [a, b] = e;
    let type = R.pick(TRAFFIC_MIX); if (type === 'bus' && this.cars.some(c => c.type === 'bus')) type = 'sedan'; if (R() < 0.06 && !this.cars.some((c) => c.type === 'police')) type = 'police';
    if (type !== 'police' && type !== 'bus' && R() < 0.12 && this.cars.reduce((n, c) => n + (c.T.bike ? 1 : 0), 0) < 2) type = R.pick(MOTOS);
    const v = new Vehicle(type); v.siren = false;
    v.mode = 'traffic'; v.ai = { leg: this.legFor(a, b), s: 0, speed: 8, prev: a, cur: b, next: null, wait: 0 };
    v.ai.s = R() * v.ai.leg.len * 0.6;
    const p = this.pointOn(v.ai.leg, v.ai.s, {}); v.place(p.x, p.z, p.h);
    // avoid spawning on top of another car
    for (const o of this.g.vehicles) if (hyp(o.x - v.x, o.z - v.z) < 8) return;
    v.driverLook = true; v.locked = true;
    this.g.addVehicle(v); this.cars.push(v);
  }
  // a free place along the curb, facing with traffic
  curbSpot(px, pz, rMin, rMax) {
    const e = this.randomEdgeNear(px, pz, rMin, rMax); if (!e) return null;
    const [a, b] = e, leg = this.legFor(a, b), p = this.pointOn(leg, R.range(4, Math.max(5, leg.len - 4)), {}), lineVal = leg.axis === 'x' ? a.x : a.z, extra = roadHalf(leg.axis, lineVal) - 1.3 - laneOff(lineVal), x = p.x - leg.dz * extra, z = p.z + leg.dx * extra;
    for (const o of this.g.vehicles) if (hyp(o.x - x, o.z - z) < 7) return null;
    return { x, z, h: p.h };
  }
  spawnParked(px, pz) {
    const s = this.curbSpot(px, pz, 70, 220); if (!s) return;
    const type = R() < 0.1 ? R.pick(MOTOS) : R.pick(['sedan', 'sedan', 'compact', 'compact', 'suv', 'pickup', 'muscle', 'sports', 'taxi', 'van']);
    const v = new Vehicle(type); v.place(s.x, s.z, s.h); v.mode = 'parked'; v.fuel = v.fuelMax * R.range(0.3, 0.9);
    this.g.addVehicle(v); this.parked.push(v);
  }
  // a car nobody needs any more: treat it as parked, so it's cleared away once you're far from it
  adopt(v) { if (!this.parked.includes(v) && !this.cars.includes(v)) this.parked.push(v); }
  despawn(v) { this.g.removeVehicle(v); }

  update(dt, time) {
    const g = this.g, P = g.player.pos;
    this.t = time;
    // keep population
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.25;
      this.cars = this.cars.filter(v => { if (!g.vehicles.includes(v)) return false; const far = hyp(v.x - P.x, v.z - P.z) > 330; if (far && v !== g.player.vehicle && !v.keep) { this.despawn(v); return false; } return true; });
      this.parked = this.parked.filter(v => { if (!g.vehicles.includes(v)) return false; const far = hyp(v.x - P.x, v.z - P.z) > 300; if (far && v !== g.player.vehicle && !v.keep && !v.owned) { this.despawn(v); return false; } return true; });
      const want = Math.round(this.max * (g.env.hour > 1 && g.env.hour < 5 ? 0.4 : 1));
      if (this.cars.length < want) this.spawnCar(P.x, P.z, g.firstSpawn ? 30 : 130, 280);
      if (this.parked.length < this.maxParked) this.spawnParked(P.x, P.z);
    }
    // drive
    const tmp = {}, near = [];
    for (const v of this.cars) {
      if (v.mode !== 'traffic') continue;
      const ai = v.ai; const leg = ai.leg;
      let target = leg.type === 'line' ? (Math.abs(leg.axis === 'x' ? ai.cur.x : ai.cur.z) < 1 ? 15 : 12.5) : 7;
      if (v.type === 'bus') target = Math.min(target, 10);
      if (g.env.rain > 0.5) target *= 0.85;
      // red light at end of straight leg
      if (leg.type === 'line') {
        const remain = leg.len - ai.s;
        const st = lightState(ai.cur, time, leg.axis);
        if (st !== 'g' && remain < 40 && remain > (st === 'y' ? 9 : -0.5)) target = Math.min(target, Math.max(0, (remain - 1) * 0.6));
      }
      // obstacles ahead: vehicles, player, peds
      const fx = Math.sin(v.h), fz = Math.cos(v.h);
      g.vHash.query(v.x + fx * 10, v.z + fz * 10, 14, near);
      let block = 99;
      for (const o of near) {
        if (o === v) continue;
        const dx = o.x - v.x, dz = o.z - v.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (ahead > 0 && ahead < 22 && side < 2.6) block = Math.min(block, ahead - (o.T.L + v.T.L) / 2);
      }
      g.pHash.query(v.x + fx * 6, v.z + fz * 6, 8, near);
      for (const o of near) {
        if (o.dead || o.inVehicle) continue; const dx = o.pos.x - v.x, dz = o.pos.z - v.z, ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (ahead > 0 && ahead < 12 && side < 1.8) { block = Math.min(block, ahead - v.T.L / 2 - 0.5); if (o.isPlayer && ahead < 8) ai.honk = 1; }
      }
      if (block < 99) target = Math.min(target, Math.max(0, (block - 2.5) * 0.9));
      if (v.yieldT > 0) { v.yieldT -= dt; target = Math.min(target, 3.5); } // a siren behind or ahead: slow right down
      // accelerate / brake
      // a driver's foot: pressure builds up and eases off, instead of jumping between full throttle and full brakes every frame
      const gap = target - ai.speed, wantA = gap >= 0 ? Math.min(2.8, gap * 1.1) : Math.max(-7.5, gap * 3.2);
      ai.a = (ai.a || 0) + clamp(wantA - (ai.a || 0), -34 * dt, 7 * dt); if (gap < 0 && ai.a > 0) ai.a = 0;
      const acc = ai.a; ai.speed = Math.max(0, ai.speed + acc * dt); if (target <= 0 && ai.speed < 0.15) { ai.speed = 0; ai.a = 0; }
      if (ai.speed < 0.1 && target < 0.1) ai.wait += dt; else ai.wait = 0;
      ai.s += ai.speed * dt;
      // leg transitions
      if (ai.s >= leg.len) {
        ai.s -= leg.len;
        if (leg.type === 'line') {
          const nn = this.nextNode(ai.prev, ai.cur);
          const nl = this.legFor(ai.cur, nn);
          ai.nextLine = nl; ai.leg = this.turnLeg(leg, nl);
          ai.prev = ai.cur; ai.cur = nn;
        } else { ai.leg = ai.nextLine; }
      }
      // stuck forever behind something: despawn if out of sight
      if (ai.wait > 25 && hyp(v.x - P.x, v.z - P.z) > 60) { v.keep = false; v.x = 1e6; }
      this.pointOn(ai.leg, ai.s, tmp);
      const ox = v.x, oz = v.z;
      v.x = tmp.x; v.z = tmp.z; const dh = angDiff(v.h, tmp.h); v.h += dh * Math.min(1, dt * 10);
      if (v.pull || v.yieldT > 0) { v.pull = Math.max(0, Math.min(0.75, (v.pull || 0) + (v.yieldT > 0 ? 0.9 : -0.6) * dt)); v.x -= Math.cos(tmp.h) * v.pull; v.z += Math.sin(tmp.h) * v.pull; } // and hug the curb
      v.vx = (v.x - ox) / Math.max(dt, 1e-4); v.vz = (v.z - oz) / Math.max(dt, 1e-4);
      v.steer = clamp(dh * 3, -0.5, 0.5); v.wheelSpin += ai.speed * dt / 0.36;
      ai.lit = acc < -0.9 || ai.speed < 0.3 && target < 0.5 ? 0.35 : Math.max(0, (ai.lit || 0) - dt); v.braking = ai.lit > 0; v.input.brake = 0; v.ax = acc; v.ay = clamp(-dh * 10 * ai.speed, -5, 5);
      v.lightsOn = g.env.night;
      if (ai.honk) { ai.honk = 0; if (v.honkT <= 0) { v.honkT = 2.5; g.audio?.horn(v.x, v.z); if (R() < 0.4) g.bark(v, 'driver'); } }
      v.honkT -= dt;
    }
  }
  // knocked off the lane by a collision -> becomes a physics object, driver stops
  disrupt(v) {
    if (v.mode !== 'traffic') return;
    v.mode = 'ai'; v.ai = { stalled: 3 + R() * 3, angry: true };
    // velocity already set from kinematics
    const fx = Math.sin(v.h), fz = Math.cos(v.h); const u = v.vx * fx + v.vz * fz; v.vx = fx * u; v.vz = fz * u;
  }
}
void TYPES;
