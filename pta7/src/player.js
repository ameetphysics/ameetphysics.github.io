// The two playable leads (Dez and Gina): on-foot movement, entering/stealing/driving cars, weapons, switching.
import * as THREE from 'three';
import { Ped, keepOut, carTop } from './peds.js';
import { makePistol } from './character.js';
import { heightAt } from './city.js';
import { R, clamp, angDiff, lerp, hyp } from './util.js';
import { mountBike, rideBike, stepOff, pillionOn } from './bikes.js';

// clip: a gun with ammo. key: its number key. model(): what the hand holds (a pistol when left out)
export const WEAPONS = {
  fists: { name: 'Fists', key: 1, dmg: 14, rate: 0.42, range: 1.8 },
  pistol: { name: 'Pistol', key: 2, dmg: 34, rate: 0.24, range: 90, spread: 0.006, bloom: 0.011, kick: 0.02, clip: 12, reload: 1.5 },
  smg: { name: 'SMG', key: 3, dmg: 22, rate: 0.085, range: 70, spread: 0.01, bloom: 0.0075, kick: 0.0095, clip: 30, reload: 1.9 },
};

export class Player {
  constructor(game) {
    this.g = game;
    const dez = { female: false, body: 'Male_Adult_12', seed: 5, style: { walk: 'walk_neutral_02', idle: 'idle_neutral_05' }, build: 1.02, height: 1 };
    const gina = { female: true, body: 'Female_Party_02', seed: 5, style: { walk: 'walk_neutral_02', idle: 'idle_neutral_05' }, build: 1, height: 1 };
    this.leads = {
      dez: { name: 'Dez', look: dez, ped: null, health: 100, armor: 0, outfit: 0 },
      gina: { name: 'Gina', look: gina, ped: null, health: 100, armor: 0, outfit: 0 },
    };
    for (const k in this.leads) { const L = this.leads[k]; L.ped = new Ped(game, L.look, { role: 'lead' }); L.ped.isPlayer = true; L.ped.lead = k; game.scene.add(L.ped.char.root); }
    this.active = 'dez'; this.ginaUnlocked = false;
    this.vehicle = null; this.weapon = 'fists'; this.owned = new Set(['fists']); this.ammo = {};
    this.stamina = 100; this.sprinting = false; this.aiming = false; this.fireT = 0; this.vy = 0; this.onGround = true;
    this.models = {}; this.gun = makePistol(); this.enterT = 0; this.enterTarget = null; this.dead = false; this.busted = false; this.lastCarId = null;
    this.drivingClean = 0; this.mag = {}; for (const w in WEAPONS) if (WEAPONS[w].clip) this.mag[w] = WEAPONS[w].clip; this.reT = 0; this.bloom = 0;
  }
  // rounds in the magazine (never more than you own)
  rounds(w = this.weapon) { return Math.min(this.mag[w] ?? 0, this.ammo[w] ?? 0); }
  reload() { const W = WEAPONS[this.weapon]; if (!W.clip || this.reT > 0 || this.rounds() >= Math.min(W.clip, this.ammo[this.weapon] || 0)) return false; this.reT = W.reload; this.g.audio?.reload?.(W.reload); return true; }
  // one shot out of the barrel: recoil climbs, spread opens up
  shoot(W, car) { const g = this.g, w = this.weapon; this.fireT = W.rate * (car ? 1.3 : 1); this.ammo[w]--; this.mag[w]--; const mv = this.ped.speed || 0; g.combat.playerShoot(this, { ...W, spread: W.spread + this.bloom + (car ? 0.012 : Math.min(0.02, mv * 0.004)) + (this.aiming ? 0 : 0.012) }, car); this.bloom = Math.min(0.045, this.bloom + W.bloom); g.camRig.kick(W.kick * (car ? 0.6 : 1)); if (this.rounds() <= 0 && this.ammo[w] > 0) this.reload(); }
  // something that shoots or blows up is in hand (not fists, a bat or a knife)
  get armed() { return !WEAPONS[this.weapon].melee; }
  get lead() { return this.leads[this.active]; }
  get ped() { return this.lead.ped; }
  get pos() { return this.vehicle ? this._vpos || (this._vpos = new THREE.Vector3()) : this.ped.pos; }
  get health() { return this.lead.health; } set health(v) { this.lead.health = v; }
  get armor() { return this.lead.armor; } set armor(v) { this.lead.armor = v; }
  get inVehicle() { return this.vehicle; }
  get isPlayer() { return true; }
  get dead_() { return this.dead; }
  hurt(dmg, from, kind) { this.g.combat.hitPlayer(dmg, from, kind); }
  other() { return this.active === 'dez' ? 'gina' : 'dez'; }

  setWeapon(w) {
    if (!this.owned.has(w)) return; if (w !== this.weapon) { this.reT = 0; if (w !== 'fists' && !this.vehicle) this.drawT = 0.42; } this.weapon = w; // changing guns abandons the reload
    this.ped.char.hold(w === 'fists' ? null : this.gun = this.models[w] ||= WEAPONS[w].model?.() || makePistol());
  }
  // the one way to hand over a weapon or rounds: shops, bodies, jobs. Rounds alone wait for the gun.
  give(w, rounds = 0, draw = false) { if (!WEAPONS[w]) return false; const fresh = !this.owned.has(w); this.owned.add(w); if (WEAPONS[w].clip || WEAPONS[w].thrown) { this.ammo[w] = (this.ammo[w] || 0) + rounds; if (fresh && WEAPONS[w].clip) this.mag[w] = WEAPONS[w].clip; } if (draw) this.setWeapon(w); return fresh; }
  cycleWeapon(dir) { const list = Object.keys(WEAPONS).filter(w => this.owned.has(w)); let i = list.indexOf(this.weapon); i = (i + dir + list.length) % list.length; this.setWeapon(list[i]); if (list[i] !== 'fists' && list.length > 1) this.g.audio?.play?.('rack', { gain: 0.3 }); }

  // ---------- vehicles ----------
  tryEnter() {
    const best = this.findCar(); if (!best) return false;
    return this.enterCar(best);
  }
  findCar() {
    const g = this.g, p = this.ped.pos;
    // any car whose body is within reach (distance to its footprint, so buses work from any side), preferring the one you face
    let best = null, bs = 1e9; const hx = Math.sin(this.ped.h), hz = Math.cos(this.ped.h);
    for (const v of g.vehicles) {
      if (v.dead || v.sunk) continue;
      const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > (v.radius + 3) ** 2) continue;
      const fx = Math.sin(v.h), fz = Math.cos(v.h), lf = dx * fx + dz * fz, ls = dx * -fz + dz * fx;
      const d = hyp(Math.max(0, Math.abs(lf) - v.T.L / 2), Math.max(0, Math.abs(ls) - v.T.W / 2));
      if (d > 2.4) continue;
      const cl = hyp(dx, dz) || 1, face = -(dx * hx + dz * hz) / cl;
      const sc = d - face * 0.6; if (sc < bs) { bs = sc; best = v; }
    }
    return best;
  }
  enterCar(v) {
    const g = this.g;
    const owned = v.owned || v.missionCar === 'free' || v.id === this.lastCarId;
    if (v.mode === 'traffic' || (v.mode === 'ai' && v.driverPed !== null && !v.abandoned)) {
      // carjack: pull the driver out
      g.traffic.disrupt(v); v.mode = 'parked'; v.vx = v.vz = 0;
      this.dropJack(); g.crime('carjack', 1, v.x, v.z); v.held = true; // the driver stays in their seat until you reach the door
      this.startEnter(v, 1.45); this.jack = { v, t: 0 };      return true;
    }
    if (v.police) { g.crime('copcar', 2, v.x, v.z); this.startEnter(v, 0.8); return true; }
    if (v.T.bike && !owned && v.locked && v.mode === 'parked' && !v.stolen) { g.peds.alarm(v.x, v.z, 14, 1, { sight: true }); this.startEnter(v, g.state.oldSchool ? 0.3 : 1.9, 'Hotwiring…'); return true; }
    if (!owned && v.locked && v.mode === 'parked' && !v.stolen) {
      // smash window + hotwire (Pops' Old School skill makes it instant)
      const t = this.g.state.oldSchool ? 0.3 : 2.4;
      g.fx.sparks(v.x, 1.2, v.z, 4); g.audio?.glass();
      g.peds.alarm(v.x, v.z, 25, 1, { sight: true });
      if (v.alarm) { g.audio?.carAlarm(v); g.crime('alarm', 1, v.x, v.z, true); g.toast('Car alarm! Someone will call it in.'); }
      this.startEnter(v, t, 'Hotwiring…');
      return true;
    }
    this.startEnter(v, 0.5);
    return true;
  }
  // haul the driver out: they come through the door, hit the road behind you and take it from there
  eject(v, pulled = true) {
    const g = this.g, at = this.doorPos(v), lx = Math.cos(v.h), lz = -Math.sin(v.h), fx = Math.sin(v.h), fz = Math.cos(v.h); v.held = false; v.abandoned = true; v.doorOpen = Math.max(v.doorOpen, 0.8); v.doorT = 1;
    const d = g.peds.spawn(v.look || g.peds.makeLook('civ'), at.x + lx * 0.25 - fx * 0.75, at.z + lz * 0.25 - fz * 0.75, { role: 'civ', h: Math.atan2(lx, lz) }), P = this.ped;
    if (pulled) { d.health -= 5; d.fear = 1; d.char.setExpression(1); d.down = 2.5; d.knock(lx - fx * 0.5, lz - fz * 0.5, 3.4, 1.2); d.react = () => { d.reactTo(P); g.bark(d, d.state === 'fight' ? 'angry' : 'jacked'); }; g.audio?.punch?.(); } else { d.flee(P.pos); g.bark(d, 'jacked'); }
    return d;
  }
  dropJack() { const J = this.jack; this.jack = null; if (J && !J.done && J.v.held) this.eject(J.v, false); } // you walked away: they don't wait around
  // driver door: the car's left side (local +x), just ahead of the middle
  doorPos(v, side = 1, out = {}) { const a = (v.T.W / 2 + (v.T.bike ? 0.36 : 0.55)) * side, b = v.T.bus ? v.T.L / 2 - 1.2 : v.T.bike ? -0.12 : 0.35; out.x = v.x + Math.cos(v.h) * a + Math.sin(v.h) * b; out.z = v.z - Math.sin(v.h) * a + Math.cos(v.h) * b; return out; }
  startEnter(v, t, label) { this.enterTarget = v; this.enterT = t; this.enterMax = t; this.enterLabel = label; }
  enter(v) {
    const g = this.g;
    if (v.id !== this.lastCarId && !v.owned && !v.T.pedal) { v.stolen = true; g.police.onVehicleSwap(v); }
    this.endGesture(); if (this.vel) this.vel.x = this.vel.z = 0;
    this.vehicle = v; this.gunOut = false; this.pvx = this.pvz = undefined; this.foot = null; v.mode = 'player'; v.driver = this; v.locked = false; if (!v.T.pedal) this.lastCarId = v.id; v.keep = true; this.remember(v);
    const c = this.ped.char; c.hold(null); v.chassis.add(c.root); this.seat = { x: v.T.W / 2 - 0.55, y: v.T.bus ? 0.6 : clamp(v.T.H - 1.38, -0.2, 0.16), z: v.T.bus ? v.T.L / 2 - 1.6 : 0.12 };
    this.seatT = 0; c.root.position.set(v.T.W / 2 + 0.5, 0, this.seat.z + 0.1); c.root.rotation.set(0, -Math.PI / 2, 0); v.doorT = 0.35; // slide in from the open door, then it shuts
    if (v.T.bike) mountBike(this, v); else
    c.root.scale.multiplyScalar(0.92);
    this.ped.inVehicle = v;
    g.audio?.startEngine(v); g.hud.carName(v);
    if (v.T.taxi) g.toast('Taxi! Press <b>J</b> to start taking fares.');
    if (v.police) g.toast('Cop car: press <b>J</b> for vigilante dispatch.');
    g.events.emit('enterVehicle', v);
  }
  // the last few cars you drove stay where you left them; older ones go back to the city
  remember(v) {
    const L = this.cars ||= []; const i = L.indexOf(v); if (i >= 0) L.splice(i, 1); L.push(v);
    while (L.length > 4) { const o = L.shift(); if (o.owned || o.missionCar === 'free') continue; o.keep = false; this.g.traffic.adopt(o); }
  }
  exit(force = false) {
    const g = this.g, v = this.vehicle; if (!v) return;
    const bail = !force && v.speed > 5 ? { x: v.vx, z: v.vz, s: v.speed } : null;
    const c = this.ped.char; v.chassis.remove(c.root); g.scene.add(c.root); if (!v.T.bike) c.root.scale.divideScalar(0.92); c.root.rotation.set(0, v.h, 0); v.doorOpen = Math.max(v.doorOpen, 0.7); v.doorT = 0.6;
    // step out of the driver door; use the passenger side if a wall is in the way
    let out = this.doorPos(v, 1); const pt = { x: out.x, z: out.z };
    if (g.colliders.resolveCircle(pt, 0.4, v.y + 1)) { const o2 = this.doorPos(v, -1); const p2 = { x: o2.x, z: o2.z }; if (!g.colliders.resolveCircle(p2, 0.4, v.y + 1)) out = o2; else out = pt; }
    this.ped.setPos(out.x, out.z, v.h); this.ped.inVehicle = null;
    v.mode = v.dead ? 'wreck' : 'parked'; v.driver = null; v.input.throttle = 0; v.input.brake = v.speed > 4 ? 0 : 1; v.input.steer = 0; v.input.handbrake = 0; v.abandoned = true; v.driverPed = null;
    this.vehicle = null; this.setWeapon(this.weapon);
    g.audio?.stopEngine(); g.events.emit('exitVehicle', v);
    if (bail) { // jumping out of a moving car: you leave with its speed, hit the road and roll
      const s = 0.8, ox = Math.cos(v.h) * 2.2, oz = -Math.sin(v.h) * 2.2; this.tumble(bail.x * s + ox, bail.z * s + oz); g.audio?.punch?.(); g.fx.dust(out.x, 0.3, out.z);
      g.combat.hitPlayer(clamp((bail.s - 4) * 1.8, 3, 45), null, 'bail'); if (!this.dead) g.toast('You bailed out!');
    }
  }
  // put the other lead beside you: next to the car door, or a few steps behind
  bring(o) {
    const g = this.g, p = this.ped.pos, h = this.ped.h; o.riding = false; const q = {}; let ok = false; for (let k = 0; k < 10 && !ok; k++) { const a = h + Math.PI + (k % 2 ? 1 : -1) * k * 0.35, r = 1.6; q.x = p.x + Math.sin(a) * r; q.z = p.z + Math.cos(a) * r; ok = !g.colliders.resolveCircle(q, 0.4, p.y + 1) && Math.abs(heightAt(q.x, q.z) - p.y) < 0.7; }
    o.setPos(ok ? q.x : p.x, ok ? q.z : p.z, h);
  }
  switchLead() {
    const g = this.g;
    if (!this.ginaUnlocked) { g.toast('Gina joins the crew in <b>Liberty for Sale</b>.'); return; }
    if (g.police.stars >= 3) { g.toast("Can't switch with 3+ stars."); return; }
    if (this.vehicle) this.exit(true);
    this.active = this.other();
    g.hud.flashSwitch(this.lead.name); g.camRig.yaw = this.ped.h + Math.PI;
    this.setWeapon(this.owned.has(this.weapon) ? this.weapon : 'fists');
    g.state.relationship = Math.min(100, g.state.relationship + 0.5);
  }

  // you feel it too: the body jolts with the blow, you give ground, and a blast takes you off your feet
  flinch(from, kind) {
    const f = from?.pos || from, p = this.ped, at = this.vehicle || p.pos; if (!f || f.x === undefined || kind === 'car') return; const x = at.x - f.x, z = at.z - f.z, l = hyp(x, z) || 1;
    p.char.setExpression(1); this.painT = 1.2; p.char.jolt(x, z, kind === 'punch' ? 4.5 : kind === 'boom' ? 8 : 3.2); if (this.vehicle || this.downT > 0 || this.dead || this.control) return;
    if (kind === 'boom') { if (l < 6 && this.health > 0) this.tumble(x / l * 13, z / l * 13); return; }
    p.kbx = x / l; p.kbz = z / l; p.reel(kind, (this.hitN = (this.hitN || 0) + 1) % 2); p.stagger = 0; this.reelT = kind === 'punch' ? 0.42 : 0.28; p.char.anim = ''; this.endGesture();
    if (this.vel) { this.vel.x += x / l * (kind === 'punch' ? 2.6 : 0.9); this.vel.z += z / l * (kind === 'punch' ? 2.6 : 0.9); }
  }
  // hit by a car: thrown, lie there, get back up
  tumble(vx, vz) { const p = this.ped; this.endGesture(); this.downT = p.down = 2.6; p.knock(vx, vz, Math.min(11, hyp(vx, vz) * 0.7), Math.min(4.5, hyp(vx, vz) * 0.3)); this.reT = 0; }
  // play a one-off action (eat, hail, celebrate). It ends when you move off or the time runs out.
  // a two-person move: turn to them, close the gap so the hands meet, then follow through
  meet(p, gap = 0.74, t = 0.36) { this.meeting = { p, gap, t }; }
  meetStep(dt) {
    const M = this.meeting; if (!M) return; M.t -= dt; if (M.t <= 0 || !this.gesture) { this.meeting = null; return; }
    const me = this.ped, dx = M.p.pos.x - me.pos.x, dz = M.p.pos.z - me.pos.z, l = hyp(dx, dz) || 1, nx = dx / l, nz = dz / l, tx = M.p.pos.x - nx * M.gap, tz = M.p.pos.z - nz * M.gap, k = Math.min(1, dt / Math.max(M.t, dt) * 1.6), q = { x: me.pos.x + (tx - me.pos.x) * k, z: me.pos.z + (tz - me.pos.z) * k };
    this.g.colliders.resolveCircle(q, me.radius, me.pos.y + 1); me.pos.x = q.x; me.pos.z = q.z; me.h += angDiff(me.h, Math.atan2(nx, nz)) * Math.min(1, dt * 14);
  }
  act(anim, t, o = {}) { this.endGesture(); if (this.ped.char.anim === anim) this.ped.char.anim = ''; this.gesture = { anim, t, ...o }; if (o.prop) this.ped.char.hold(o.prop); }
  endGesture() { const G0 = this.gesture; if (!G0) return; this.gesture = null; if (G0.prop) this.setWeapon(this.weapon); G0.done?.(); }

  // shot in mid-air or thrown by a car: the body still has to come down and stop
  deadFall(dt) {
    const p = this.ped; if (p.lying) return p.fallen(dt); // thrown bodies already tumble and slide
    const gr = heightAt(p.pos.x, p.pos.z); if (p.pos.y > gr) { this.vy -= 15 * dt; p.pos.y = Math.max(gr, p.pos.y + this.vy * dt); }
    p.char.pose(dt, this.deathAnim || 'fall');
  }
  // forget whatever was going on when the last life ended
  reset() {
    const p = this.ped; this.enterT = 0; this.enterTarget = null; this.enterLabel = null; this.downT = 0; this.vy = 0; this.onGround = true; this.landT = 0; this.lunge = null; this.pendingHit = null; this.punching = 0; this.reT = 0; this.bloom = 0; this.aiming = false; this.control = null; this.hold = false; this.stamina = 100;
    if (this.vel) this.vel.x = this.vel.z = 0; p.down = 0; p.lying = false; p.stagger = 0; p.kvx = p.kvz = p.kvy = 0; p.dead = false;
  }

  // ---------- per frame ----------
  update(dt) {
    const g = this.g, inp = g.input, cam = g.camRig;
    if (this.jack && !(this.enterT > 0)) this.dropJack();
    if (this.dead) return this.deadFall(dt);
    // the inactive lead idles where they were left (or follows if close)
    const other = this.leads[this.other()].ped;
    if (this.ginaUnlocked || this.active === 'gina') {
      const me = this.vehicle ? { x: this.vehicle.x, z: this.vehicle.z } : this.ped.pos;
      const d = hyp(other.pos.x - me.x, other.pos.z - me.z), V0 = this.vehicle, ride = V0 && this.following && V0.T.seats > 1 && !V0.dead && !g.inside; if (this.following && !V0 && !g.inside && (d > 45 || other.riding)) { this.bring(other); }
      if (ride && V0.T.bike) pillionOn(this, V0, other);
      else if (ride) { // in the passenger seat, or the back of a bus
        other.riding = true; const S = this.seat, sx = -S.x, sz = S.z - (V0.T.bus ? 1.2 : 0), c = Math.cos(V0.h), s = Math.sin(V0.h); other.pos.set(V0.x + c * sx + s * sz, V0.y + S.y - 0.06, V0.z - s * sx + c * sz); other.h = V0.h; other.char.pose(dt, 'sit', 0, { lookYaw: Math.sin(g.time * 0.35) * 0.7 }); }
      else if (this.following && !this.vehicle && d > 3 && d < 60) { other.move(dt, me.x - other.pos.x, me.z - other.pos.z, d > 8 ? 5 : 1.6); other.char.pose(dt, d > 8 ? 'run' : 'walk', 2); }
      else { const s = other.social; if (s && (s.t -= dt) <= 0) other.social = null; if (other.sayT > 0) other.sayT -= dt; if (s) other.h += angDiff(other.h, Math.atan2(me.x - other.pos.x, me.z - other.pos.z)) * Math.min(1, dt * 7); other.char.pose(dt, s ? s.anim : other.sayT > 0 ? 'talk' : 'idle'); }
      if (!(ride && V0.T.bike)) other.char.root.rotation.set(0, other.h, 0); other.char.root.visible = !(this.vehicle && this.following && V0.T.seats > 1) || !!ride;
    } else other.char.root.visible = false;

    this.ped.char.limp(this.health < 30); this.fireT -= dt; this.bloom = Math.max(0, this.bloom - dt * (0.05 + this.bloom * 2.5));
    if (this.reT > 0) { this.reT -= dt; if (this.reT <= 0) { const w = this.weapon, C = WEAPONS[w], n = Math.min(C.clip || 0, this.ammo[w] || 0); this.mag[w] = C.single ? Math.min(n, this.rounds() + 1) : n; if (C.single && this.mag[w] < n) this.reload(); } } // a tube fills one shell at a time
    if (inp.hit('KeyR') && this.weapon !== 'fists' && !this.vehicle) this.reload();
    if (this.control) { this.vehicle ? this.control = null : 0; if (this.vel) this.vel.x = this.vel.z = 0; return; } // an activity is moving this character
    if (this.pendingHit && !this.vehicle) { this.pendingHit.t -= dt; if (this.pendingHit.t <= 0) { const t = this.pendingHit.target; this.pendingHit = null; g.combat.landPunch(this, t); } }
    if (this.pendingShove && (this.pendingShove.t -= dt) <= 0) { const t = this.pendingShove.target; this.pendingShove = null; if (!this.vehicle) g.combat.landShove(this, t); }
    if (this.painT > 0 && (this.painT -= dt) <= 0) this.ped.char.setExpression(0);
    if (this.lunge && !this.vehicle) {
      // homing step-in: keep closing on the target (even a running one) until the swing lands
      const L = this.lunge, T = L.target, me = this.ped; L.t -= dt;
      if (!T || T.dead || L.t <= 0) this.lunge = null;
      else {
        const dx = T.pos.x - me.pos.x, dz = T.pos.z - me.pos.z, d = hyp(dx, dz), want = d - 0.9;
        if (want > 0.01) { const step = Math.min(want, 9 * dt); const pt = { x: me.pos.x + dx / d * step, z: me.pos.z + dz / d * step }; g.colliders.resolveCircle(pt, me.radius, me.pos.y + 1); me.pos.x = pt.x; me.pos.z = pt.z; }
        me.h = Math.atan2(dx, dz); me.char.root.rotation.y = me.h;
      }
    }
    if (this.enterT > 0) {
      const J = this.jack; if (!(J && J.t > 0 && !J.done)) this.enterT -= dt; if (J && !J.done) this.enterT = Math.max(this.enterT, 0.55);
      const v = this.enterTarget; if (!v || v.dead) { this.enterT = 0; return; }
      if (inp.hit('KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space')) { this.enterT = 0; this.lateT = 0; this.enterLabel = null; return; } // changed your mind
      // walk up to the driver door while the entry plays out
      const dr = this.doorPos(v), ped = this.ped; let dx = dr.x - ped.pos.x, dz = dr.z - ped.pos.z; const dd = hyp(dx, dz);
      // go round the car rather than through it: if the body is between you and the door, head for the nearest corner first
      const fx = Math.sin(v.h), fz = Math.cos(v.h), loc = (x, z) => [(x - v.x) * fx + (z - v.z) * fz, (x - v.x) * fz - (z - v.z) * fx], [af, as] = loc(ped.pos.x, ped.pos.z), [bf, bs] = loc(dr.x, dr.z), hl = v.T.L / 2 + 0.36, hw = v.T.W / 2 + 0.36;
      let cut = false; for (let i = 1; i < 12 && !cut; i++) { const t = i / 12, f = af + (bf - af) * t, q = as + (bs - as) * t; cut = Math.abs(f) < hl - 0.08 && Math.abs(q) < hw - 0.08; }
      if (cut) { const e = (hyp(af - hl, as) + hyp(bf - hl, bs) < hyp(af + hl, as) + hyp(bf + hl, bs) ? 1 : -1) * (hl + 0.12), c = Math.abs(as) < hw && Math.abs(af) >= hl - 0.05 || Math.abs(af) >= hl ? [e, Math.sign(bs) * (hw + 0.1)] : [e, (Math.sign(as) || 1) * (hw + 0.1)], tf = c[0], ts = c[1]; dx = v.x + fx * tf + fz * ts - ped.pos.x; dz = v.z + fz * tf - fx * ts - ped.pos.z; }
      const go = hyp(dx, dz), walk = dd > 1.6 || cut ? 4.3 : 2.6, stepLen = Math.min(go, walk * dt); if (dd > 0.45) { this.enterT = Math.max(this.enterT, Math.min(0.45, this.enterMax)); this.lateT = (this.lateT || 0) + dt; } else this.lateT = 0;
      if (dd > 0.05) { const pt = { x: ped.pos.x + dx / (go || 1) * stepLen, z: ped.pos.z + dz / (go || 1) * stepLen }; g.colliders.resolveCircle(pt, 0.2, ped.pos.y + 1); ped.pos.x = pt.x; ped.pos.z = pt.z; ped.pos.y += (heightAt(pt.x, pt.z) - ped.pos.y) * Math.min(1, dt * 12); }
      if (this.lateT > 3.1 && dd < 2.2 && J && !J.done) { if (v.held) this.eject(v); J.done = true; this.jack = null; } // something is in the way: reach across
      if (this.lateT > 3.2) { this.lateT = 0; if (dd > 2.2) { this.enterT = 0; g.toast(v.T.bike ? 'Can\'t get to it.' : 'Can\'t reach the door.'); return; } this.enterT = Math.min(this.enterT, 0.01); } // door against a wall: slide across from here
      const th = dd > 0.4 ? Math.atan2(dx, dz) : Math.atan2(v.x - ped.pos.x, v.z - ped.pos.z) - 0; ped.h += angDiff(ped.h, th) * Math.min(1, dt * 14); ped.char.root.rotation.y = ped.h;
      const smash = !v.T.bike && this.enterLabel && this.enterMax - this.enterT < 0.9;
      if (J && !J.done && dd < 0.5) { if (!J.t) { ped.char.anim = ''; v.doorT = 1.2; v.doorOpen = Math.max(v.doorOpen, 0.6); } J.t += dt; if (J.t > 0.42 && v.held) this.eject(v); if (J.t > 0.8) { J.done = true; this.jack = null; } }
      const move = dd > 0.3 && !(J?.t > 0); ped.char.pose(dt, move ? walk > 3 ? 'run' : 'walk' : J?.t > 0 ? 'yank' : smash ? 'smash' : this.enterLabel && this.enterT > 0.45 ? 'tinker' : v.T.bike ? 'idle' : 'opendoor', move ? walk : 0);
      if (this.enterLabel) g.hud.prompt(`${this.enterLabel} <b>${Math.min(100, Math.round((1 - this.enterT / this.enterMax) * 100))}%</b>`);
      if (this.enterT < 0.4) v.doorT = 0.4;
      if (this.enterT <= 0) { this._near = null; this.enter(v); }
      return;
    }
    if (this.vehicle) return this.drive(dt);
    if (this.downT > 0) { this.downT -= dt; this.ped.down = this.downT; this.ped.fallen(dt); if (this.downT <= 0) { this.ped.lying = false; this.ped.down = 0; if (this.vel) this.vel.x = this.vel.z = 0; } return; }

    // ---- on foot ----
    const a = inp.axes(); const f = cam.forward(); const rx = -f.z, rz = f.x; // right of camera forward
    const mx = f.x * a.y + rx * a.x, mz = f.z * a.y + rz * a.x; // right vector = (-f.z, f.x) is screen-right
    const moving = hyp(mx, mz) > 0.1;
    this.aiming = (inp.mouse.r || (inp.gp()?.b[6] > 0.5)) && this.weapon !== 'fists';
    const ST = g.features?.stealth; ST?.before(dt, f, mx, mz, moving);
    const wantSprint = inp.down('ShiftLeft', 'ShiftRight') && moving && !this.aiming && !ST?.cover;
    if (wantSprint && this.stamina > 1) { this.stamina -= dt * (16 - g.state.skills.stamina * 0.08); this.sprinting = true; g.skill('stamina', dt * 0.4); }
    else { this.sprinting = false; this.stamina = Math.min(100, this.stamina + dt * 12); }
    const speed = !moving || ST?.cover ? 0 : ST?.crouch ? ST.pace() : this.sprinting ? 7 : this.aiming ? 2.2 : (inp.down('AltLeft') ? 1.6 : 4.3);
    const ped = this.ped, V = this.vel ||= { x: 0, z: 0 };
    // momentum: speed up, brake and carve into turns instead of snapping to full speed
    if (this.gesture && (moving || this.gesture.lock === undefined && inp.mouse.l)) this.endGesture();
    const l = hyp(mx, mz) || 1, tvx = mx / l * speed, tvz = mz / l * speed, dvx = tvx - V.x, dvz = tvz - V.z, dv = hyp(dvx, dvz);
    const slick = 1 - g.env.rain * 0.3, grip = (!this.onGround ? 4 : !moving ? 20 : V.x * tvx + V.z * tvz < 0 ? 24 : 17) * slick, st = Math.min(dv, grip * dt);
    if (dv > 1e-4) { V.x += dvx / dv * st; V.z += dvz / dv * st; }
    if (this.sprinting) g.features?.cheats?.run(V, dt);
    const cur = hyp(V.x, V.z);
    if (this.landT > 0) this.landT -= dt;
    ped.air = !this.onGround || this.onCar;
    if (cur > 0.05) {
      const h0 = ped.h, x0 = ped.pos.x, z0 = ped.pos.z; ped.move(dt, V.x, V.z, cur); ped.h = h0;
      const real = hyp(ped.pos.x - x0, ped.pos.z - z0) / Math.max(dt, 1e-4); if (real < cur * 0.6) { V.x *= 1 - Math.min(1, dt * 12); V.z *= 1 - Math.min(1, dt * 12); } // walls stop you
      if (moving && !this.aiming) ped.h += angDiff(ped.h, Math.atan2(mx, mz)) * (1 - Math.exp(-dt * (this.sprinting ? 7 : 10)));
    }
    if (this.aiming) ped.h += angDiff(ped.h, Math.atan2(f.x, f.z)) * (1 - Math.exp(-dt * 16));
    // jumping / gravity
    let ground = heightAt(ped.pos.x, ped.pos.z); const top = carTop(g, ped.pos.x, ped.pos.z); if (top > ground && ped.pos.y > top - 0.3) ground = top; this.onCar = top === ground; // hoods and roofs hold you
    if (this.onGround && ped.pos.y > ground + 0.35) { this.onGround = false; this.vy = 0; } // walked off an edge
    else if (this.onGround && Math.abs(ped.pos.y - ground) > 0.001 && top === ground) ped.pos.y = ground;
    if (inp.hit('Space') && this.onGround && !this.gesture) { this.vy = 5.7; this.onGround = false; this.landT = 0; }
    if (!this.onGround) { this.vy -= 15 * dt; ped.pos.y += this.vy * dt; if (ped.pos.y <= ground) { ped.pos.y = ground; this.onGround = true; if (this.vy < -11.5) { const k = -this.vy - 11; g.combat.hitPlayer(k * 9, null, 'fall'); g.audio?.punch?.(); g.fx.dust(ped.pos.x, ped.pos.y + 0.2, ped.pos.z); if (!this.dead) this.tumble(V.x || Math.sin(ped.h), V.z || Math.cos(ped.h)); } if (this.vy < -3) { this.landT = cur > 3 ? 0.12 : 0.28; g.audio?.step?.(1.6); if (cur < 3) { V.x *= 0.4; V.z *= 0.4; } } this.vy = 0; } }
    // cars: a moving one knocks you down, a still one is solid
    for (const v of g.vHash.query(ped.pos.x, ped.pos.z, 7, this._vq ||= [])) {
      const dx = ped.pos.x - v.x, dz = ped.pos.z - v.z, fx = Math.sin(v.h), fz = Math.cos(v.h), lf = dx * fx + dz * fz, ls = dx * -fz + dz * fx;
      if (v.speed > 5 && ped.pos.y < v.y + v.T.H * 0.6 && Math.abs(lf) < v.T.L / 2 + 0.3 && Math.abs(ls) < v.T.W / 2 + 0.3 && (dx * v.vx + dz * v.vz) > 0) { if (!(this.hitCarT > g.time)) { this.hitCarT = g.time + 1.2; g.combat.hitPlayer(v.speed * 2.5, v, 'car'); g.audio?.punch?.(); g.fx.shake = Math.max(g.fx.shake, 0.5); if (!this.dead) this.tumble(v.vx, v.vz); } }
    }
    keepOut(g, ped, dt);
    // weapons
    if (inp.mouse.wheel) this.cycleWeapon(Math.sign(inp.mouse.wheel));
    if (g.hud.choosing || g.interact.numbers) { /* the number keys are picking an answer */ } else for (const w in WEAPONS) if (WEAPONS[w].key && inp.hit('Digit' + WEAPONS[w].key) && this.owned.has(w)) { const same = Object.keys(WEAPONS).filter((o) => WEAPONS[o].key === WEAPONS[w].key && this.owned.has(o)); this.setWeapon(same[(same.indexOf(this.weapon) + 1) % same.length]); break; } // two on one key take turns
    const W = WEAPONS[this.weapon];
    const firing = inp.mouse.l && !g.ui.blocking;
    let anim = cur < 0.15 ? 'idle' : cur > 5.2 ? 'sprint' : cur < 2.4 ? 'walk' : 'run', scrub;
    const mine = g.features?.arsenal?.fight(this, W, dt, firing, cur, anim);
    if (mine) anim = mine;
    else if (this.weapon === 'fists') {
      if (inp.mouse.lP && this.fireT <= 0 && !g.ui.blocking) { this.fireT = W.rate; const n = g.time - (this.punchAt ?? -9) < 1.1 ? (this.punchN || 0) + 1 : 0; this.punchN = n; this.punchAt = g.time; ped.strike = ['punchL', 'punch', 'uppercut', 'punchL', 'hook'][n % 5]; ped.char.anim = ''; this.punching = 0.38; g.combat.punch(this); }
      if (this.punching > 0) { this.punching -= dt; anim = 'punch'; } else if (g.time - (this.punchAt ?? -9) < 2.5 && cur < 5) anim = 'guard'; // hands stay up for a moment
      if (inp.hit('KeyG') && this.fireT <= 0 && !g.ui.blocking) { this.fireT = 0.6; g.combat.shove(this); }
    } else if (this.aiming || firing) {
      anim = firing && this.fireT > W.rate - 0.08 ? 'shoot' : 'aim';
      if (firing && this.fireT <= 0 && !(this.reT > 0)) {
        if (this.ammo[this.weapon] > 0 && this.rounds() <= 0) this.reload();
        else if (this.ammo[this.weapon] > 0) { this.shoot(W); ped.h += angDiff(ped.h, Math.atan2(f.x, f.z)) * 0.9; }
        else if (inp.mouse.lP) { g.toast('Out of ammo. Liberty Arms on Washington Ave sells more.'); this.setWeapon('fists'); }
      }
    }
    if (ped.barge > 0) { ped.barge -= dt; if (anim !== 'aim' && anim !== 'shoot') anim = 'barge'; }
    // catch your breath after a hard sprint; shift about if you've been standing for a while
    if (anim === 'idle' && this.stamina < 30 && this.weapon === 'fists') this.puffed = true; else if (anim !== 'idle' || this.stamina > 55) this.puffed = false; if (this.puffed) anim = 'winded';
    this.stillFor = anim === 'idle' && !this.gesture && !this.faceTo && !inp.mouse.l ? (this.stillFor || 0) + dt : 0; if (this.stillFor > 11) { this.stillFor = 0; this.act(['idle_touch_face_01', 'lookout', 'idle_waiting_01', 'idle_neutral_01'][this.fid = ((this.fid ?? -1) + 1) % 4], 5, { idle: true }); }
    if (this.gesture?.idle && inp.hit('Space', 'KeyE', 'KeyF', 'KeyG')) this.endGesture();
    if (this.drawT > 0) { this.drawT -= dt; if (!this.aiming && !firing) anim = 'draw'; }
    // a gun in the face: hands go up
    if (this.aiming && !W.thrown && (g.frameN || 0) % 8 === 0) { const t = g.combat.meleeTarget(ped, W.melee ? 2.6 : 7); if (t && t.role !== 'cop' && (t.state === 'walk' || t.state === 'crowd' || t.state === 'talk' || t.state === 'handsup') && !t.baller && !g.colliders.segmentBlocked(ped.pos.x, ped.pos.z, t.pos.x, t.pos.z, 3) && Math.abs(angDiff(ped.h, Math.atan2(t.pos.x - ped.pos.x, t.pos.z - ped.pos.z))) < 0.35) { if (t.state !== 'handsup') { if (R() < 0.6) g.bark(t, 'scared'); t.panic = null; t.char.setExpression(1); t.bench = null; } t.state = 'handsup'; t.t = Math.max(t.t || 0, 1.6); t.held = true; } }
    if (this.outT > 0) { this.outT -= dt; if (cur < 2.6) anim = 'climbout'; }
    if (this.shoveT > 0) { this.shoveT -= dt; anim = 'push'; }
    if (this.reelT > 0) { this.reelT -= dt; if (!(this.punching > 0)) anim = ped.reelAnim; }
    if (!this.onGround) anim = this.vy < -7 ? 'flail' : 'jump'; else if (this.landT > 0 && cur < 3) anim = 'land';
    if (this.reT > 0 && this.onGround && W.clip) anim = 'reload';
    this.meetStep(dt); if (this.faceTo && !this.gesture) { ped.h += angDiff(ped.h, Math.atan2(this.faceTo.pos.x - ped.pos.x, this.faceTo.pos.z - ped.pos.z)) * Math.min(1, dt * 9); if (anim === 'idle') anim = 'listen'; } this.faceTo = null;
    const G0 = this.gesture; if (G0) { if (G0.hit !== undefined && (G0.hit -= dt) <= 0) { G0.hit = undefined; G0.onHit?.(); } G0.t -= dt; anim = G0.anim; scrub = G0.scrub; if (G0.t <= 0) this.endGesture(); }
    if (ST) anim = ST.pose(dt, anim, f);
    // footsteps on each planted foot
    const half = Math.floor(ped.char.stride * 2); if (half !== this._half) { this._half = half; if (this.onGround && cur > 0.8) g.audio?.step?.(ST?.crouch ? 0.15 : cur > 5 ? 1.3 : cur > 2.4 ? 1 : 0.5); }
    // glance where the camera looks when standing or strolling
    const lookYaw = ST?.cover ? ST.look : anim === 'idle' || anim === 'walk' ? clamp(angDiff(ped.h, Math.atan2(f.x, f.z)), -1.1, 1.1) * (Math.abs(angDiff(ped.h, Math.atan2(f.x, f.z))) > 2.2 ? 0 : 1) : 0;
    ped.char.pose(dt, anim, cur, { scrub, lookYaw, strike: ped.strike, pitch: this.aiming ? -cam.pitch * 0.9 + 0.1 : 0 });
    ped.char.root.rotation.y = ped.h;
    ped.speed = cur;
    if (inp.hit('KeyF')) this.tryEnter();
    else if ((this.g.frameN || 0) % 6 === 0) this._near = this.findCar();
    if (this._near && !this._near.dead && !g.ui.blocking) {
      const v = this._near, own = v.owned || v.missionCar === 'free' || v.id === this.lastCarId;
      const verb = v.T.bike ? (v.mode === 'traffic' || (v.mode === 'ai' && v.driverPed !== null && !v.abandoned) ? 'take' : own || !v.locked ? v.dock ? 'unlock' : 'get on' : 'hotwire') : v.mode === 'traffic' || (v.mode === 'ai' && v.driverPed !== null && !v.abandoned) ? 'carjack' : own || !v.locked ? 'get in' : 'break into';
      g.hud.prompt(`Press <kbd>F</kbd> to ${verb}: <b>${v.T.name}</b>`);
    }
  }
  drive(dt) {
    const g = this.g, inp = g.input, v = this.vehicle, a = inp.axes();
    const arcade = g.settings.assist === 'arcade';
    // keys are on or off; feet aren't. Pressure comes on quickly and comes off quicker
    const foot = this.foot ||= { t: 0, b: 0 }, ease = (x, y, up) => x + clamp(y - x, -dt * 9, dt * up); foot.t = ease(foot.t, a.throttle, 5); foot.b = ease(foot.b, a.brake, 7);
    v.input.throttle = foot.t; v.input.brake = foot.b; v.input.steer = a.x * (arcade ? 0.85 : 1); v.input.handbrake = inp.down('Space') ? 1 : 0;
    if (this.hold) { v.input.throttle = 0; v.input.brake = 0; v.input.handbrake = 1; }
    v.lightsOn = g.env.night;
    this.aiming = inp.mouse.r && !!WEAPONS[this.weapon].car && this.ammo[this.weapon] > 0;
    if (this.aiming && inp.mouse.l && this.fireT <= 0) { const W = WEAPONS[this.weapon]; if (this.rounds() > 0 && !(this.reT > 0)) this.shoot(W, true); else this.reload(); }
    if (v.T.bike) { if (rideBike(this, v, dt)) return; } else {
    // climb in, then hands on the wheel, leaning with the turn
    const root = this.ped.char.root, S = this.seat; this.seatT = Math.min(1, (this.seatT ?? 1) + dt * 2.8); const q = this.seatT * this.seatT * (3 - 2 * this.seatT);
    root.position.set(lerp(v.T.W / 2 + 0.5, S.x, q), lerp(0, S.y, q), lerp(S.z + 0.1, S.z, q)); root.rotation.set(0, -Math.PI / 2 * (1 - q), clamp(v.ay * 0.005, -0.08, 0.08) * q);
    const C = this.ped.char, cam = g.camRig.forward(), rel = angDiff(v.h, Math.atan2(cam.x, cam.z)); this.hornT = Math.max(0, (this.hornT || 0) - dt);
    if (this.aiming !== !!this.gunOut) { this.gunOut = this.aiming; C.hold(this.aiming ? this.gun : null); }
    // sudden changes of speed throw you about; reversing means looking back
    const dvx = v.vx - (this.pvx ?? v.vx), dvz = v.vz - (this.pvz ?? v.vz), dv = hyp(dvx, dvz); this.pvx = v.vx; this.pvz = v.vz; if (dv > 1.2 && this.seatT >= 1) C.jolt(-dvx, -dvz, Math.min(9, 2 + dv * 0.9)); const acc = dt > 1e-4 ? (dvx * Math.sin(v.h) + dvz * Math.cos(v.h)) / dt : 0; this.gLean = lerp(this.gLean || 0, clamp(acc, -10, 10), Math.min(1, dt * 6));
    this.wheelPos = lerp(this.wheelPos ?? 0.5, clamp(0.5 + v.steer * 0.95, 0, 1), Math.min(1, dt * 16));
    if (this.aiming) C.pose(dt, 'driveby', 0, { aimYaw: clamp(rel, -2.1, 2.1), pitch: 0 }); else if (this.hornT > 0) C.pose(dt, 'horn', 0); else C.pose(dt, 'steer', 0, { scrub: this.wheelPos, pitch: this.gLean * 0.014, lookYaw: v.input.brake > 0.2 && v.forwardSpeed < -0.5 ? -1.5 : clamp(-v.steer * 0.9, -0.5, 0.5) });
    }
    this._vpos ||= new THREE.Vector3(); this._vpos.set(v.x, v.y, v.z);
    if (v.T.bike && stepOff(this, v, dt)) return;
    if (inp.hit('KeyF')) { this.exit(); if (!this.vehicle && !(this.downT > 0) && !v.T.bike) { this.outT = 0.6; this.ped.char.anim = ''; } return; }
    if (inp.hit('KeyH') && !v.T.pedal) { this.hornT = 0.45; g.audio?.horn(v.x, v.z, true); g.peds.alarm(v.x, v.z, 12, 0); }
    // skills: clean fast driving
    if (v.speed > 18 && !v.T.pedal) { this.drivingClean += dt; if (this.drivingClean > 4) { g.skill('driving', dt * 0.25); } } else this.drivingClean = Math.max(0, this.drivingClean - dt);
    if (v.dead && v.fireT <= 0.8) this.exit(true);
  }
}
void R;
