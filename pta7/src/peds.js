// Pedestrians: sidewalk walkers, landmark crowds, the South Street brass band, witnesses and fighters.
import * as THREE from 'three';
import { Character, randomLook, makeInstrument, makePistol } from './character.js';
import { allBlocks, SIDEWALK } from './map.js';
import { heightAt } from './city.js';
import { colliders } from './map.js';
import { lerp, R, clamp, angDiff, hyp } from './util.js';

let pedId = 1;
// keep a person out of cars (and off other people): shared by the player, cops and pedestrians
const _c1 = [], _c2 = [];
export function keepOut(g, me, dt) {
  const p = me.pos; let moved = false;
  for (const v of g.vHash.query(p.x, p.z, 7, _c1)) {
    if (v === me.inVehicle) continue; const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > 49 || p.y > v.y + (v.deck ? v.deck - 0.12 : v.T.H * 0.62)) continue; const fx = Math.sin(v.h), fz = Math.cos(v.h), lf = dx * fx + dz * fz, ls = dx * -fz + dz * fx, pf = v.T.L / 2 + 0.3 - Math.abs(lf), ps = v.T.W / 2 + 0.28 - Math.abs(ls);
    if (pf > 0 && ps > 0) { moved = true; me.bump = 0.6; if (pf < ps) { p.x += fx * Math.sign(lf) * pf; p.z += fz * Math.sign(lf) * pf; } else { p.x += -fz * Math.sign(ls || 1) * ps; p.z += fx * Math.sign(ls || 1) * ps; } }
  }
  for (const o of g.pHash.query(p.x, p.z, 1.2, _c2)) {
    if (o === me || o.dead || o.down > 0 || o.inVehicle || o.control || Math.abs(o.pos.y - p.y) > 1.2) continue; const dx = p.x - o.pos.x, dz = p.z - o.pos.z, d = hyp(dx, dz), r = 0.52; if (d >= r || d < 1e-3) continue;
    const fixed = o.state === 'script' || o.state === 'crowd' || o.duty, k = (r - d) * (me.isPlayer ? (fixed ? 1 : 0.45) : o.isPlayer ? 0.8 : 0.5) * Math.min(1, dt * 18); p.x += dx / d * k; p.z += dz / d * k; moved = true;
    if (me.isPlayer && !fixed) { const q = { x: o.pos.x - dx / d * (r - d), z: o.pos.z - dz / d * (r - d) }; colliders.resolveCircle(q, o.radius, o.pos.y + 1); o.pos.x = q.x; o.pos.z = q.z; if (me.speed > 5 && !(o.stagger > 0) && o.role !== 'cop') { o.kbx = -dx / d; o.kbz = -dz / d; o.reel('bump'); o.bumped = true; me.barge = 0.4; o.char.jolt(o.kbx, o.kbz, 4); me.char.jolt(dx / d, dz / d, 1.6); if (g.time - (g._bumpT || -9) > 4) { g._bumpT = g.time; g.bark(o, 'bump'); } } }
  }
  if (moved) { const q = { x: p.x, z: p.z }; if (colliders.resolveCircle(q, me.radius, p.y + 1)) { p.x = q.x; p.z = q.z; } }
  return moved;
}
// height of the car body under a point, for standing on hoods and roofs
export function carTop(g, x, z) { let y = -99; for (const v of g.vHash.query(x, z, 7, _c1)) { const dx = x - v.x, dz = z - v.z, fx = Math.sin(v.h), fz = Math.cos(v.h), lf = dx * fx + dz * fz, ls = Math.abs(dx * -fz + dz * fx); if (v.T.bike || Math.abs(lf) > v.T.L / 2 || ls > v.T.W / 2) continue; if (v.deck) { y = Math.max(y, v.y + v.deck); continue; } const box = v.T.bus || v.type === 'van' || v.type === 'suv'; y = Math.max(y, v.y + v.T.H * (box || Math.abs(lf + v.T.L * 0.04) < v.T.L * 0.2 ? 1 : 0.68)); } return y; }

export class Ped {
  constructor(game, look, opts = {}) {
    this.id = pedId++; this.g = game;
    this.char = new Character(look); this.look = look;
    this.pos = this.char.root.position; this.h = 0; this.vel = new THREE.Vector3();
    this.health = opts.health ?? 100; this.maxHealth = this.health; this.dead = false; this.down = 0;
    this.state = opts.state || 'walk'; this.anim = 'idle'; this.speed = 0; this.t = 0; this.role = opts.role || 'civ';
    this.radius = 0.35; this.isPlayer = false; this.inVehicle = null; this.fear = 0; this.callT = -1; this.hasPhone = R() < 0.75;
    this.barkT = 0; this.weapon = opts.weapon || null; this.target = null; this.attackT = 0; this.mem = 0;
  }
  // a mission taking control of a ped ('script') cancels any reaction still pending from a hit
  get state() { return this._state; }
  set state(v) { if (v === 'script') { this.react = null; this.stagger = 0; } this._state = v; }
  setPos(x, z, h = 0) { this.pos.set(x, heightAt(x, z), z); this.h = h; this.char.root.rotation.y = h; }
  get alive() { return !this.dead; }
  hurt(dmg, from, kind = 'hit') {
    if (this.dead) return;
    if (this.vital && !from?.isPlayer) dmg = Math.min(dmg, Math.max(0, this.health - 1)); // traffic can't lose you the mission
    this.health -= dmg; this.char.setExpression(1); this.fear = 1; this.g.events?.emit('pedHurt', this, dmg, from, kind);
    const hv = this.hitV; this.hitV = null; const kx = hv ? hv.x : from?.pos ? this.pos.x - from.pos.x : -Math.sin(this.h), kz = hv ? hv.z : from?.pos ? this.pos.z - from.pos.z : -Math.cos(this.h), sp = hv ? Math.min(13, hyp(kx, kz) * 0.75) : kind === 'boom' ? 6 : kind === 'punch' ? 2.4 : 1.4, up = kind === 'boom' ? 4.5 : hv ? Math.min(4.5, sp * 0.36) : 0;
    if (this.health <= 0) { this.dead = true; this.state = 'dead'; this.knock(kx, kz, kind === 'shot' ? 0.6 : sp, up, kind === 'shot' && !this.lying && R() < 0.5 ? 'crumple' : null); this.stagger = 0; this.g.onPedDeath?.(this, from, kind); return; }
    if (kind === 'car') { this.down = 3.6; this.stagger = 0; this.knock(kx, kz, sp, up); return; }
    this.char.jolt(kx, kz, kind === 'punch' ? 5 : 3.6);
    if (kind === 'punch') {
      // melee: flinch and get knocked back first; a third quick hit (or a weak ped) goes down
      const now = this.g.time || 0; this.combo = now - (this.lastHitT ?? -9) < 3 ? (this.combo || 0) + 1 : 1; this.lastHitT = now;
      const fx = from?.pos ? this.pos.x - from.pos.x : 0, fz = from?.pos ? this.pos.z - from.pos.z : 1, fl = hyp(fx, fz) || 1;
      this.kbx = fx / fl; this.kbz = fz / fl;
      if (this.combo >= 3 || this.health < 35) { this.down = 3.2; this.knock(kx, kz, sp, up); this.stagger = 0; this.combo = 0; this.react = () => this.reactTo(from); return; }
      this.reel('punch', from?.strike === 'punchL' ? 0 : 1); this.react = () => this.reactTo(from); return;
    }
    // a bullet jolts them back before they react
    if (kind === 'shot' && !(this.stagger > 0) && this.role !== 'cop' || kind === 'shot' && R() < 0.5) { const l = hyp(kx, kz) || 1; this.kbx = kx / l; this.kbz = kz / l; this.reel('shot'); this.react = () => this.reactTo(from); return; }
    this.reactTo(from);
  }
  reactTo(from) {
    if (this.dead) return;
    if (this.role === 'civ' || this.role === 'tourist') { if (from && R() < (this.look.tough ? 0.65 : 0.35) && from.isPlayer) { this.state = 'fight'; this.target = from; } else this.flee(from?.pos || from); }
    else if (from && this.role !== 'cop') { this.state = 'fight'; this.target = from; }
  }
  // sent off their feet: thrown in the direction of the hit, landing on their back or chest
  knock(dx, dz, speed, up = 0, how = null) {
    const l = hyp(dx, dz) || 1; dx /= l; dz /= l; this.kvx = dx * speed; this.kvz = dz * speed; this.kvy = up; this.anim = 'fall';
    if (this.lying) return; // already on the ground: slide, don't fall again
    this.lying = true; this.fallT = 0; const f = dx * Math.sin(this.h) + dz * Math.cos(this.h) > 0.35; this.fallAnim = f ? 'fallF' : 'fall'; this.fallH = Math.atan2(f ? dx : -dx, f ? dz : -dz);
    if (how) { this.fallAnim = how; this.fallH = how === 'dive' ? Math.atan2(dx, dz) : this.h; } this.char.anim = ''; this.spinT = 0;
    this.spinDur = !how && up >= 2.4 ? up / 7.5 : 0; this.spin = (f ? 1 : -1) * (Math.PI / 2 + (speed > 9.5 ? Math.PI * 2 : 0)); // long flights go right over
  }
  // one frame of falling, lying or getting up. Each clip plays once and holds its last pose.
  fallen(dt) {
    this.fallT = (this.fallT ?? 9) + dt; if (this.dead && this.fallT > 4) return;
    if (this.fallT < 0.5) this.h += angDiff(this.h, this.fallH ?? this.h) * Math.min(1, dt * 14);
    const gr = heightAt(this.pos.x, this.pos.z), sp = hyp(this.kvx || 0, this.kvz || 0); let y = this.pos.y;
    this.kvy = (this.kvy || 0) - 15 * dt; y += this.kvy * dt; const land = y <= gr; if (land) { y = gr; this.kvy = this.kvy < -3 ? -this.kvy * 0.25 : 0; }
    if (sp > 0.02) { const k = Math.max(0, 1 - (land ? 7 : 0.6) * dt / Math.max(1, sp * 0.35)); this.kvx *= k; this.kvz *= k; const p = { x: this.pos.x + this.kvx * dt, z: this.pos.z + this.kvz * dt }; if (colliders.resolveCircle(p, this.radius, this.pos.y + 1)) { this.kvx *= 0.5; this.kvz *= 0.5; } this.pos.x = p.x; this.pos.z = p.z; }
    this.pos.y = y;
    const back = this.fallAnim === 'fall', rise = !this.dead && this.down < 1.2;
    if (this.spinDur > 0) { // still in the air: arms and legs everywhere, turning over
      this.spinT += dt; const k = Math.min(1, this.spinT / this.spinDur); this.char.pose(dt, 'flail'); this.char.tumble(this.spin * k * (0.6 + 0.4 * k), k * k); this.char.root.rotation.y = this.h;
      if (land && this.spinT > 0.15) { this.spinDur = 0; this.char.tumble(0); this.landed = 0.55; if (sp > 3) this.g.fx?.dust(this.pos.x, 0.2, this.pos.z); } return;
    }
    if (this.landed > 0) this.landed = Math.min(1, this.landed + dt);
    const lie = !this.dead && this.fallT > 1.3 && !rise && !this.out; // out: knocked cold, lies still
    this.char.pose(dt, rise ? (back ? 'getup' : 'getupF') : lie ? (back ? 'writhe' : 'writheF') : this.fallAnim, 0, this.landed > 0 && !rise && !lie ? { scrub: this.landed } : undefined); this.char.root.rotation.y = this.h;
    if (!this.dead && this.down <= 0) { this.lying = false; this.landed = 0; this.char.limp(this.health < 60); }
  }
  // pick how the body takes it: where it landed, and whether they saw it coming
  reel(kind, n = 0) {
    const front = this.kbx * Math.sin(this.h) + this.kbz * Math.cos(this.h) < 0.3; this.hitN = (this.hitN || 0) + 1;
    this.stagger = this.staggerMax = kind === 'punch' ? 0.8 : kind === 'shove' ? 0.9 : kind === 'bump' ? 0.6 : this.role === 'cop' ? 0.35 : 0.5; this.shoved = kind === 'shove' ? 1.35 : 1;
    this.reelAnim = !front ? 'reelF' : kind === 'punch' ? (n ? 'hitface' : 'hitgut') : kind === 'shot' ? (this.hitN % 2 ? 'hitarm' : 'hitgut') : 'reel'; this.reelNew = true;
  }
  // a car is coming: leap clear if it's fast, skip aside if it isn't, then say what you think of the driving
  dodge(v) {
    const fx = v.vx / v.speed, fz = v.vz / v.speed, dx = this.pos.x - v.x, dz = this.pos.z - v.z, s = Math.sign(dx * -fz + dz * fx) || 1, x = -fz * s, z = fx * s; this.dodgeT = (this.g.time || 0) + 4; this.char.setExpression(1); this.char.say(0.8); if (this.bench) { this.bench = null; this.home = null; }
    this.react = () => { if (R() < 0.5) this.flee(v); else { this.prevState = this.state === 'talk' ? 'walk' : this.state; this.state = 'talk'; this.talkAnim = R.pick(['point', 'argue']); this.t = 2; this.char.setExpression(3); if (R() < 0.6) this.g.bark(this, 'driver'); } };
    if (v.speed > 11 && R() < 0.75) { this.down = 2.1; this.knock(x, z, 5.2, 2.3, 'dive'); this.stagger = 0; } else { this.kbx = x; this.kbz = z; this.stagger = this.staggerMax = 0.6; this.shoved = 2.2; this.reelAnim = 'startle'; this.reelNew = true; this.h += angDiff(this.h, Math.atan2(-fx, -fz)) * 0.6; }
  }
  // both hands in the chest: they stumble away, or trip if they were already off balance
  shove(from, sp = 1) {
    if (this.dead || this.lying) return; const x = this.pos.x - from.pos.x, z = this.pos.z - from.pos.z, l = hyp(x, z) || 1; this.kbx = x / l; this.kbz = z / l; this.char.jolt(x, z, 6);
    if (this.stagger > 0 && this.shoved > 1 || sp > 1.5) { this.stagger = 0; this.down = 2.8; this.knock(x, z, 2.6); } else this.reel('shove');
    this.react = () => this.reactTo(from);
  }
  // returns true while the ped is reeling from a hit (knocked back, flinching); runs the delayed reaction after
  updateStagger(dt) {
    if (!(this.stagger > 0)) return false;
    this.stagger -= dt;
    const k = Math.max(0, this.stagger / this.staggerMax), sp = 2.9 * k * k * (this.shoved || 1);
    const nx = this.pos.x + this.kbx * sp * dt, nz = this.pos.z + this.kbz * sp * dt;
    const pt = { x: nx, z: nz }; colliders.resolveCircle(pt, this.radius, this.pos.y + 1); this.pos.x = pt.x; this.pos.z = pt.z;
    if (this.reelNew) { this.reelNew = false; this.char.anim = ''; } // a second hit starts the reaction over
    this.char.pose(dt, this.reelAnim || 'reel', 0); this.char.root.rotation.y = this.h;
    if (this.stagger <= 0 && this.react) { const r = this.react; this.react = null; r(); }
    else if (this.stagger <= 0 && this.bumped && (this.state === 'walk' || this.state === 'crowd') && !this.bench) { this.prevState = this.state; this.state = 'talk'; this.talkAnim = R.pick(['argue', 'point', 'shrug']); this.t = 1.7; this.char.setExpression(3); this.char.say(1.4); } // turn round and tell you about it
    if (this.stagger <= 0) this.bumped = false;
    return true;
  }
  flee(from) {
    if (this.dead || this.role === 'cop' || this.role === 'band') return;
    this.state = 'flee'; this.t = 8 + R() * 6; this.fleeFrom = from ? { x: from.x, z: from.z } : { x: this.pos.x, z: this.pos.z };
    this.char.setExpression(1);
  }
  move(dt, dirX, dirZ, speed) {
    const len = hyp(dirX, dirZ), now = this.g.time;
    // nobody starts or stops on the spot: ease into the requested pace
    if (!this.isPlayer) { const v0 = now - (this.mvAt ?? -1) > 0.25 ? 0 : this.mv || 0; this.mvAt = now; speed = this.mv = v0 + Math.max(-14 * dt, Math.min(7 * dt, speed - v0)); }
    if (len > 1e-3 && speed > 0) {
      const th = Math.atan2(dirX, dirZ); this.h += angDiff(this.h, th) * Math.min(1, dt * 8);
      const nx = this.pos.x + (dirX / len) * speed * dt, nz = this.pos.z + (dirZ / len) * speed * dt;
      const ny = heightAt(nx, nz);
      if (ny - this.pos.y < 0.8) { this.pos.x = nx; this.pos.z = nz; if (!this.air) this.pos.y += (ny - this.pos.y) * Math.min(1, dt * 12); }
      const p = { x: this.pos.x, z: this.pos.z }; if (colliders.resolveCircle(p, this.radius, this.pos.y + 1)) { this.pos.x = p.x; this.pos.z = p.z; this.blocked = (this.blocked || 0) + dt; } else this.blocked = 0;
      if (!this.isPlayer && !this.ghost && keepOut(this.g, this, dt)) this.blocked += dt * 0.7;
    }
    this.speed = speed;
  }
}

export class Peds {
  constructor(game) {
    this.g = game; this.list = []; this.max = game.quality.peds || 46; this.spawnT = 0; this.blocks = allBlocks().filter(b => !['parkway', 'artmuseum', 'museumback', 'gas'].includes(b.type));
    this.crowdsActive = new Map(); this.band = null; this.tmp = [];
  }
  makeLook(kind) {
    const L = randomLook();
    if (kind === 'tourist') L.tintShirt = R.pick(['#e9c434', '#efeae0', '#2e8bff', '#ff8a1f', null]);
    if (kind === 'student') L.tintShirt = R.pick(['#9d2235', '#9d2235', '#efeae0', '#2b2b2b', null]);
    if (kind === 'reenactor') Object.assign(L, { female: false, cast: 'suit', hat: 'tricorne', tintShirt: '#1f2b5a', tintPants: '#d9d0bc' });
    if (kind === 'cook') Object.assign(L, { female: false, cast: 'staff', hat: 'paper', tintShirt: null, tintPants: null });
    if (kind === 'band') Object.assign(L, { tintShirt: R.pick(['#c8201e', '#5b3a8c', '#2e5a8a']), tintPants: R.pick(['#2b2b2b', '#5b3a8c']) });
    if (kind === 'nightlife' && L.female) L.tintShirt = R.pick(['#e9c434', '#ff4fa3', '#c8201e', '#5b3a8c', '#2b2b2b', null]);
    return L;
  }
  spawn(look, x, z, opts = {}) {
    const p = new Ped(this.g, look, opts); p.setPos(x, z, opts.h ?? R() * 6.28);
    this.g.scene.add(p.char.root); this.list.push(p); return p;
  }
  remove(p) { this.g.scene.remove(p.char.root); p.char.dispose(); const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); p.removed = true; }
  // a walking loop around a block's sidewalk
  sidewalkLoop(b) {
    const o = SIDEWALK * 0.5 + 0.2; const rc = b.rect;
    return [{ x: rc.x0 - o, z: rc.z0 - o }, { x: rc.x1 + o, z: rc.z0 - o }, { x: rc.x1 + o, z: rc.z1 + o }, { x: rc.x0 - o, z: rc.z1 + o }];
  }
  spawnWalker(P, rMin = 50, rMax = 140, hidden = false) {
    const near = this.blocks.filter(b => Math.abs(b.cx - P.x) < rMax + 60 && Math.abs(b.cz - P.z) < rMax + 60); if (!near.length) return;
    for (let k = 0; k < 24; k++) {
      const b = R.pick(near);
      const loop = this.sidewalkLoop(b); const i = R.int(0, 3); const a = loop[i], c = loop[(i + 1) % 4]; const t = R();
      const at = { x: a.x + (c.x - a.x) * t, z: a.z + (c.z - a.z) * t }, d = hyp(at.x - P.x, at.z - P.z);
      if (d < rMin || d > rMax || (hidden && d < 85 && this.g.inView(at.x, 1, at.z, 2)) || colliders.resolveCircle(at, 0.4, heightAt(at.x, at.z) + 1)) continue;
      const kind = R() < 0.1 ? 'student' : R() < 0.15 ? 'tourist' : 'civ';
      const p = this.spawn(this.makeLook(kind), at.x, at.z, { role: kind === 'tourist' ? 'tourist' : 'civ' });
      p.loop = loop; p.li = (i + 1) % 4; p.dir = R() < 0.5 ? 1 : -1; if (p.dir < 0) p.li = i; p.walkSpeed = R.range(1.1, 1.6);
      if (R() < 0.15) p.phoneWalk = true;
      return p;
    }
  }
  spawnCrowd(spot) {
    const out = []; const night = this.g.env.night > 0.5;
    if (spot.kind === 'nightlife' && !night && R() < 0.6) return out;
    const n = spot.n < 4 ? spot.n : Math.ceil(spot.n * (this.g.quality.crowd || 1)); // smaller crowds on weak computers
    for (let i = 0; i < n; i++) {
      const kind = spot.kind === 'reenactor' ? 'reenactor' : spot.kind === 'cook' ? 'cook' : spot.kind === 'student' ? 'student' : spot.kind === 'tourist' ? 'tourist' : spot.kind === 'nightlife' ? 'nightlife' : 'civ';
      const a = R() * 6.28, rr = spot.n === 1 ? 0 : 1.5 + R() * Math.min(9, spot.n * 0.7);
      const at = { x: spot.x + Math.cos(a) * rr, z: spot.z + Math.sin(a) * rr };
      if (spot.n > 1) { let hit = true; for (let q = 0; q < 4 && hit; q++) hit = colliders.resolveCircle(at, 0.45, heightAt(at.x, at.z) + 1); if (hit) continue; } // never inside a wall
      const x = at.x, z = at.z;
      const p = this.spawn(this.makeLook(kind), x, z, { role: kind === 'tourist' ? 'tourist' : 'civ', state: 'crowd' });
      p.crowdKind = spot.kind; p.home = { x, z };
      p.h = Math.atan2(spot.x - x, spot.z - z) + (R() - 0.5); p.char.root.rotation.y = p.h;
      p.idleAnim = { photo: R() < 0.3 ? 'photo' : R() < 0.5 ? 'cheer' : 'idle', tourist: R() < 0.35 ? 'photo' : 'idle', reenactor: 'yell', cook: 'play', eat: R() < 0.5 ? 'phone' : 'idle', cheer: R() < 0.6 ? 'cheer' : 'idle', nightlife: night ? (R() < 0.7 ? 'dance' : 'idle') : 'idle', hoops: R() < 0.5 ? 'cheer' : 'idle', student: R() < 0.3 ? 'phone' : 'idle', couple: 'sit', idle: R() < 0.2 ? 'phone' : 'idle' }[spot.kind] || 'idle';
      if (p.idleAnim === 'photo' && spot.kind === 'tourist') p.idleAnim = R() < 0.5 ? 'phone' : 'idle';
      if (spot.kind === 'reenactor') p.barkLines = 'reenactor';
      out.push(p);
    }
    return out;
  }
  // small street scenes: friends talking, people waiting for the bus, sitting on benches, checking a phone, having a coffee
  spawnScene(P, fill) {
    const g = this.g, F = g.city.props?.list; if (!F) return; const first = fill || g.firstSpawn, ok = (x, z) => { const d = hyp(x - P.x, z - P.z); return d > (first ? 8 : 42) && d < 130 && (first || d > 80 || !g.inView(x, 1, z, 2)); }, taken = (x, z, r) => this.list.some((p) => !p.dead && hyp(p.pos.x - x, p.pos.z - z) < r);
    const mk = (x, z, h, anim, o = {}) => { const p = this.spawn(this.makeLook(o.kind || 'civ'), x, z, { state: 'crowd', h }); p.vig = true; p.crowdKind = 'street'; p.home = { x, z }; p.roomH = h; p.idleAnim = anim; Object.assign(p, o); return p; }, free = (x, z) => heightAt(x, z) > -0.05 && heightAt(x, z) < 0.3 && !colliders.resolveCircle({ x, z }, 0.42), k = R();
    if (k < 0.34) { // on a bench
      const c = F.filter((p) => p.kind === 'bench' && !p.box.off && ok(p.x, p.z)); if (!c.length) return; const b = R.pick(c); if (taken(b.x, b.z, 1.6)) return; const n = R() < 0.35 ? 2 : 1, s = n === 2 ? [-0.42, 0.42] : [R() < 0.5 ? -0.4 : 0.35];
      for (const o of s) { const p = mk(b.x + Math.cos(b.ry) * o + Math.sin(b.ry) * 0.02, b.z - Math.sin(b.ry) * o + Math.cos(b.ry) * 0.02, b.ry, 'sit'); p.bench = b; }
    } else if (k < 0.5 && g.city.shelters?.length) {
      const c = g.city.shelters.filter((p) => ok(p.x, p.z)); if (!c.length) return; const b = R.pick(c); if (taken(b.x, b.z, 2.5)) return; for (const o of [-1.1, 0.1, 1.0].filter(() => R() < 0.7)) { const x = b.x + Math.cos(b.ry) * o + Math.sin(b.ry) * 0.35, z = b.z - Math.sin(b.ry) * o + Math.cos(b.ry) * 0.35; mk(x, z, b.ry + Math.PI + (R() - 0.5) * 0.7, R.pick(['text', 'phone', 'lookout', 'idle', 'drink'])); }
    } else {
      const near = this.blocks.filter((b) => Math.abs(b.cx - P.x) < 170 && Math.abs(b.cz - P.z) < 170); if (!near.length) return; const b = R.pick(near), rc = b.rect, side = R.int(0, 3), t = 0.1 + R() * 0.8, off = R() < 0.5 ? 0.75 : 3.55, x = side < 2 ? lerp(rc.x0, rc.x1, t) : side === 2 ? rc.x0 - off : rc.x1 + off, z = side < 2 ? (side ? rc.z1 + off : rc.z0 - off) : lerp(rc.z0, rc.z1, t); if (!ok(x, z) || taken(x, z, 4) || !free(x, z)) return; const out = side === 0 ? Math.PI : side === 1 ? 0 : side === 2 ? -Math.PI / 2 : Math.PI / 2;
      if (R() < 0.62) { const a = R() * 6.28, n = R() < 0.3 ? 3 : 2, r = 0.48 + n * 0.06, mood = R.pick(['talk', 'talk', 'talk', 'argue', 'laugh']); const q = Array.from({ length: n }, (_, i) => { const e = a + i / n * Math.PI * 2; return [x + Math.sin(e) * r, z + Math.cos(e) * r, e + Math.PI]; }); if (!q.every(([u, v]) => free(u, v))) return; const g0 = q.map(([u, v, h], i) => mk(u, v, h, i ? 'listen' : mood)); g0.forEach((p) => { p.group = g0; p.mood = mood; }); }
      else mk(x, z, out + (off < 1 ? 0 : (R() < 0.5 ? Math.PI : 0)) + (R() - 0.5) * 0.5, R.pick(['text', 'phone', 'drink', 'lookout', 'nervous', 'idle']));
    }
  }
  spawnBand() {
    const br = this.g.city.bandRoute; if (!br) return;
    const kinds = ['tuba', 'trombone', 'trombone', 'drum', 'tuba', 'trombone'];
    const members = [];
    for (let i = 0; i < 12; i++) {
      const p = this.spawn(this.makeLook(i < kinds.length ? 'band' : 'nightlife'), br.x0 + 5 + (i % 3) * 1.4, br.z - 2 + Math.floor(i / 3) * 1.4, { role: 'band', state: 'band' });
      if (i < kinds.length) p.char.hold(makeInstrument(kinds[i]));
      p.bandIdx = i; members.push(p);
    }
    this.band = { members, x: br.x0 + 5, dir: 1 };
    this.g.toast('<b>Mummers practice</b> on South Street tonight');
  }
  update(dt) {
    const g = this.g, P = g.player.pos;
    this.spawnT -= dt; const inside = !!g.inside; // the street waits while you're in a building
    if (this.spawnT <= 0 && !inside) {
      this.spawnT = 0.3;
      // cull distant
      for (const p of [...this.list]) {
        const d = hyp(p.pos.x - P.x, p.pos.z - P.z);
        if ((d > 190 && !p.keep && !(p.callT > 0) && (p.state !== 'crowd' || p.vig) && p.role !== 'band') || (p.dead && d > 90) || (p.state === 'crowd' && d > 260)) this.remove(p);
      }
      for (const [spot, peds] of this.crowdsActive) if (peds.every(p => p.removed)) this.crowdsActive.delete(spot);
      const walkers = this.list.filter(p => p.state === 'walk' || p.state === 'flee').length;
      // fill quickly after a jump across town, then top up one at a time. Nobody appears in plain view close by.
      const jump = !this.lastP || hyp(this.lastP.x - P.x, this.lastP.z - P.z) > 60; if (jump) this.fillT = 8; this.lastP = { x: P.x, z: P.z }; const fill = (this.fillT = (this.fillT || 0) - 1) > 0;
      const want = this.max * 0.62 * (g.env.hour > 1 && g.env.hour < 5 ? 0.35 : 1); for (let i = 0; i < (fill ? 4 : 1) && walkers + i < want; i++) this.spawnWalker(P, g.firstSpawn || fill ? 10 : 45, 130, !(g.firstSpawn || fill));
      for (const spot of g.city.crowdSpots) {
        if (this.crowdsActive.has(spot)) continue;
        const d = hyp(spot.x - P.x, spot.z - P.z);
        if (d < 200 && d > 30) this.crowdsActive.set(spot, this.spawnCrowd(spot));
      }
      for (let i = 0; i < (fill ? 5 : 1); i++) if (this.list.filter((p) => p.vig).length < this.max * 0.45) this.spawnScene(P, fill);
      // brass band at night
      const night = g.env.hour > 19.5 || g.env.hour < 1.5;
      if (night && !this.band && Math.abs(P.z - 500) < 220 && P.x > 0) this.spawnBand();
      if (this.band && (!night || Math.abs(P.z - 500) > 330)) { for (const m of this.band.members) this.remove(m); this.band = null; }
    }
    if (this.band && !inside) {
      const b = this.band; b.x += b.dir * 0.9 * dt; const br = g.city.bandRoute;
      if (b.x > br.x1 - 10) b.dir = -1; if (b.x < br.x0 + 5) b.dir = 1;
      g.audio?.setBand?.(hyp(b.x - P.x, br.z - P.z));
    }
    const near = this.tmp;
    for (const p of this.list) {
      if (inside && p.pos.z < 2000) { p.char.root.visible = false; continue; }
      const d2 = (p.pos.x - P.x) ** 2 + (p.pos.z - P.z) ** 2;
      const visible = d2 < 130 * 130 && (d2 < 100 || !g.inView || g.inView(p.pos.x, p.pos.y + 1, p.pos.z, 5)); // the wide radius keeps shadows of people just off screen
      p.char.root.visible = visible; if (visible) { const sh = d2 < (p._sh ? 48 * 48 : 44 * 44); if (sh !== p._sh) { p._sh = sh; for (const m of p.char.meshes) m.castShadow = sh; } } // shadows of distant people are a couple of pixels
      if (p.dead) { p.fallen(dt); continue; }
      if (p.taken) continue; // in someone's arms: stealth.js moves them
      if (p.updateStagger(dt)) continue;
      if (p.down > 0) { p.down -= dt; p.fallen(dt); if (p.down <= 0) { if (p.react) { const r = p.react; p.react = null; r(); } else p.flee(P); } continue; }
      p.lying = false; p.barkT -= dt; if (p.sayT > 0) p.sayT -= dt;
      let anim = 'idle', spd = 0;
      switch (p.state) {
        case 'walk': {
          if (!p.loop) { const nb = this.blocks.reduce((a, b) => hyp(b.cx - p.pos.x, b.cz - p.pos.z) < hyp(a.cx - p.pos.x, a.cz - p.pos.z) ? b : a); p.loop = this.sidewalkLoop(nb); let bd = 1e9; p.loop.forEach((q, k) => { const e = hyp(q.x - p.pos.x, q.z - p.pos.z); if (e < bd) { bd = e; p.li = k; } }); p.dir = 1; p.walkSpeed ||= 1.3; } // anyone released into the street picks up the nearest sidewalk
          const tgt = p.loop[p.li]; const dx = tgt.x - p.pos.x, dz = tgt.z - p.pos.z; const d = hyp(dx, dz);
          if (d < 0.8) { p.li = (p.li + p.dir + 4) % 4; if (R() < 0.08) p.dir *= -1; }
          // personal space
          g.pHash.query(p.pos.x, p.pos.z, 1.2, near); let ax = 0, az = 0;
          for (const o of near) if (o !== p) { const ox = p.pos.x - o.pos.x, oz = p.pos.z - o.pos.z, od = hyp(ox, oz) + 0.01; if (od < 1.1) { ax += ox / od * 0.6; az += oz / od * 0.6; } }
          p.move(dt, dx / (d + 0.01) + ax, dz / (d + 0.01) + az, p.walkSpeed); anim = p.phoneWalk ? 'phone' : 'walk'; spd = p.walkSpeed;
          if (p.blocked > 1.2) { p.blocked = 0; p.dir *= -1; p.li = (p.li + p.dir + 4) % 4; } // something in the way: turn around
                    break;
        }
        case 'crowd': {
          if (p.group && p.group[0] === p && (p.swapT = (p.swapT ?? 4) - dt) < 0) { p.swapT = 3 + R() * 5; const live = p.group.filter((o) => o.state === 'crowd'); if (live.length < 2) live.forEach((o) => { o.group = null; o.idleAnim = 'lookout'; }); else { const s = R.pick(live), slap = live.length === 2 && p.mood !== 'argue' && d2 < 3600 && R() < 0.22; if (slap) { p.swapT = 1.35; live.forEach((o) => { o.idleAnim = 'highfive'; o.char.anim = ''; o.char.setExpression(2); }); } else live.forEach((o) => { o.idleAnim = o === s ? (R() < 0.25 ? 'laugh' : p.mood) : R() < 0.2 ? 'agree' : 'listen'; }); } }
          if (p.bench) { if (p.bench.box.off) { p.bench = null; p.flee(P); break; } p.pos.set(p.home.x, 0, p.home.z); p.h = p.roomH; anim = 'sit'; break; }
          anim = p.sayT > 0 && p.idleAnim !== 'sit' ? p.sayAnim || 'talk' : p.idleAnim; if (p.crowdKind === 'reenactor' && p.barkT < 0 && d2 < 30 * 30) { p.barkT = 6; g.bark(p, 'reenactor'); }
          if (anim === 'highfive' && p.home) { const s = Math.sin(Math.min(1, p.char.animT / 1.1) * Math.PI) * 0.22; p.pos.x = p.home.x + Math.sin(p.h) * s; p.pos.z = p.home.z + Math.cos(p.h) * s; if (!p.slapped && p.char.animT > 0.46) { p.slapped = true; if (d2 < 400 && p.group?.[0] === p) g.audio?.slap?.(); } } else p.slapped = false;
          if (p.home && hyp(p.home.x - p.pos.x, p.home.z - p.pos.z) > 1.5) { spd = p.crowdKind === 'hoops' ? 2 : 1.2; p.move(dt, p.home.x - p.pos.x, p.home.z - p.pos.z, spd); anim = 'walk'; }
          else if (p.roomH !== undefined) p.h += angDiff(p.h, p.staff && d2 < 16 ? Math.atan2(P.x - p.pos.x, P.z - p.pos.z) : p.roomH) * Math.min(1, dt * 4);
          break;
        }
        case 'band': {
          const b = this.band; if (!b) break; const i = p.bandIdx;
          const tx = b.x - b.dir * Math.floor(i / 3) * 1.6, tz = g.city.bandRoute.z - 2 + (i % 3) * 2;
          const dx = tx - p.pos.x, dz = tz - p.pos.z; const d = hyp(dx, dz);
          p.move(dt, dx, dz, d > 0.4 ? Math.min(2.5, d) : 0);
          if (d < 0.5) { p.h += angDiff(p.h, b.dir > 0 ? Math.PI / 2 : -Math.PI / 2) * dt * 3; }
          anim = i < 6 ? 'play' : 'dance'; spd = d > 0.4 ? 1 : 0; break;
        }
        case 'flee': {
          p.t -= dt; const f = p.fleeFrom; let dx = p.pos.x - f.x, dz = p.pos.z - f.z; const d = hyp(dx, dz) + 0.01;
          if (p.blocked > 0.4) { dx += -dz * 2; dz += dx * 2; }
          p.move(dt, dx / d, dz / d, 5.2); anim = 'run'; spd = 5.2;
          if (p.callT > 0) { p.callT -= dt; anim = 'phone'; if (p.callT <= 0) g.police.report(p.crime?.sev || 1, p.crime?.x ?? p.pos.x, p.crime?.z ?? p.pos.z, p); }
          if (p.t <= 0 && d > 40) { p.state = 'walk'; p.char.setExpression(0); if (!p.loop) { p.loop = this.sidewalkLoop(R.pick(this.blocks)); p.li = 0; p.dir = 1; p.walkSpeed = 1.3; p.keep = false; } }
          break;
        }
        case 'fight': {
          const t = p.target; if (!t || t.dead || t.isPlayer && g.player.dead) { p.state = 'walk'; p.loop ||= this.sidewalkLoop(R.pick(this.blocks)); p.li ||= 0; p.dir ||= 1; p.walkSpeed ||= 1.3; break; }
          const tp = t.pos; const dx = tp.x - p.pos.x, dz = tp.z - p.pos.z, d = hyp(dx, dz);
          p.attackT -= dt; p.char.setExpression(3);
          if (p.weapon && !p.char.held?.userData.melee && d < 30) {
            p.h += angDiff(p.h, Math.atan2(dx, dz)) * Math.min(1, dt * 10); anim = 'aim'; if (d > 12) { p.move(dt, dx, dz, 3.5); spd = 3.5; }
            if (p.attackT <= 0) { p.attackT = 0.7 + R() * 0.8; g.combat.npcShoot(p, t); anim = 'shoot'; }
          } else if (d > 1.3) { p.move(dt, dx, dz, 4.6); anim = 'run'; spd = 4.6; }
          else { p.h += angDiff(p.h, Math.atan2(dx, dz)) * Math.min(1, dt * 10); if (p.attackT <= 0) { p.attackT = 0.9; p.strike = p.strike === 'punchL' ? R.pick(['punch', 'hook']) : 'punchL'; p.char.anim = ''; if (t.isPlayer && !t.inVehicle) g.combat.hitPlayer(6 + R() * 4, p, 'punch'); else t.hurt?.(12, p, 'punch'); g.audio?.punch(); } anim = p.attackT > 0.45 ? 'punch' : 'guard'; }
          if (d > 60) { p.state = 'walk'; p.loop ||= this.sidewalkLoop(R.pick(this.blocks)); p.li ||= 0; p.dir ||= 1; p.walkSpeed ||= 1.3; }
          break;
        }
        case 'handsup': anim = p.panic || 'handsup'; if (p.gaveUp > 0 && (p.gaveUp -= dt) <= 0) { p.panic = 'give'; p.char.anim = ''; } if (p.held) { p.held = false; p.h += angDiff(p.h, Math.atan2(P.x - p.pos.x, P.z - p.pos.z)) * Math.min(1, dt * 8); } p.t -= dt; if (p.t <= 0) { p.panic = null; p.flee(P); } break;
        case 'talk': if (p.nextTalk && (p.nextTalk.t -= dt) <= 0) { const n = p.nextTalk; p.nextTalk = null; p.talkAnim = n.anim; if (n.mood !== undefined) p.char.setExpression(n.mood); p.char.anim = ''; n.go?.(); } anim = p.talkAnim || 'idle'; p.h += angDiff(p.h, Math.atan2(P.x - p.pos.x, P.z - p.pos.z)) * Math.min(1, dt * 5); p.t -= dt; if (p.t <= 0) { p.state = p.prevState || 'walk'; p.char.setExpression(0); } break;
        case 'cop': break; // driven by police system
        case 'script': anim = p.sayT > 0 && !(p.scriptSpeed > 0) && (p.scriptAnim || 'idle') === 'idle' ? p.sayAnim || 'talk' : p.scriptAnim || 'idle'; spd = p.scriptSpeed || 0; break;
        default: break;
      }
      if (visible && !p.wasVis) p.char.pose(0.3, anim, spd); p.wasVis = visible;
      // far away, every second or third frame of an animation is plenty (each person on their own turn)
      p.poseT = (p.poseT || 0) + dt; const every = d2 < 32 * 32 ? 1 : d2 < 70 * 70 ? 2 : 3;
      if (visible) p.char.root.rotation.y = p.h;
      if (visible && (anim !== p.char.anim || (g.frameN + p.id) % every === 0)) { const step = Math.min(p.poseT, dt * every); p.poseT = 0; p.char.pose(step, anim, spd, { strike: p.strike, scrub: p.state === 'script' ? p.scrub : undefined }); }
    }
  }
  // world reacts to a loud crime at (x,z): nearby people flee, some call it in
  alarm(x, z, radius, sev, opts = {}) {
    const g = this.g;
    for (const p of this.list) {
      if (p.dead || p.role === 'cop' || p.state === 'script' && !p.baller) continue;
      if (p.atGun > g.time) continue; // being robbed: they stay put while the gun is on them
      const d = hyp(p.pos.x - x, p.pos.z - z);
      if (d > radius) continue;
      if (opts.sight && g.colliders.segmentBlocked(p.pos.x, p.pos.z, x, z, 4)) continue;
      if (p.state === 'fight') continue;
      if (opts.sight && g.features?.stealth.missed(p, x, z, d)) continue;
      if (opts.handsup && d < 8 && R() < 0.5) { p.state = 'handsup'; p.panic = null; p.t = 4; continue; }
      if (sev > 0 && !p.bench && p.state !== 'handsup' && R() < 0.2) { p.state = 'handsup'; p.panic = 'cower'; p.t = 4 + R() * 4; p.char.setExpression(1); continue; } // too scared to run
      p.flee({ x, z });
      if (p.hasPhone && p.callT <= 0 && R() < 0.55 && sev > 0) { p.callT = R.range(3, 12); p.crime = { sev, x, z }; }
      if (p.barkT <= 0 && R() < 0.3) { p.barkT = 4; g.bark(p, 'scared'); }
    }
  }
  nearest(x, z, maxD, filter = () => true) {
    let best = null, bd = maxD;
    for (const p of this.list) { if (!filter(p)) continue; const d = hyp(p.pos.x - x, p.pos.z - z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
}
export { makePistol };
void clamp;
