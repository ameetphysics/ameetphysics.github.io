// Shooting (camera raycasts), melee, NPC shooting, damage to the player.
import * as THREE from 'three';
import { colliders, WATER_Y } from './map.js';
import { openWater } from './river.js';
import { R, clamp, hyp } from './util.js';

const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(0, 0.1), tmp = new THREE.Vector3();
function raySphere(o, d, cx, cy, cz, r) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz; const b = ox * d.x + oy * d.y + oz * d.z; const c = ox * ox + oy * oy + oz * oz - r * r; const h = b * b - c;
  if (h < 0) return -1; const t = -b - Math.sqrt(h); return t > 0 ? t : -1;
}

export class Combat {
  constructor(game) { this.g = game; }
  // nearest static obstacle along a ray (buildings), marching in 2D with height
  staticHit(o, d, maxD, from = 0.5) {
    for (let t = Math.max(0.05, from); t < maxD; t += t < 6 ? 0.12 : 0.3) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < 0 && (y < WATER_Y || !openWater(x, z))) return t;
      const boxes = colliders.query(x, z, 0.1, this._tmp || (this._tmp = []));
      for (const b of boxes) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y < (b.h ?? 99) && y > (b.y0 ?? -9) && b.kind !== 'water') { this._h = b; let a = Math.max(0, t - 0.3), c = t; for (let i = 0; i < 6; i++) { const m = (a + c) / 2, X = o.x + d.x * m, Y = o.y + d.y * m, Z = o.z + d.z * m; if (X > b.x0 && X < b.x1 && Z > b.z0 && Z < b.z1 && Y < (b.h ?? 99)) c = m; else a = m; } return a; }
    }
    return maxD;
  }
  playerShoot(player, W, fromCar = false) {
    const g = this.g, cam = g.camera;
    if (W.pellets) { const one = { ...W, pellets: 0 }; for (let i = 0; i < W.pellets; i++) { this.playerShoot(player, one, fromCar); one.quiet = true; } return; } // a shell is a handful of small shots: one bang
    g.fx.noCase = !!W.quiet || !!W.long && W.rate > 0.5; // pumps and bolts throw the case out later
    ray.setFromCamera(v2.set((R() - 0.5) * W.spread * 2, 0.1 + (R() - 0.5) * W.spread * 2), cam);
    const o = ray.ray.origin, d = ray.ray.direction;
    // start the trace a bit ahead of the camera (past the player)
    const muzzle = fromCar ? tmp.set(player.vehicle.x, player.vehicle.y + 1.4, player.vehicle.z) : player.ped.char.b.hR.getWorldPosition(tmp);
    if (!fromCar) g.features?.stealth.muzzle(muzzle); // blind fire: the gun is past the edge, not where your chest is
    let best = W.range, hitObj = null, part = null;
    // nothing between the shoulder camera and you counts: bullets leave the gun, so skip what is behind it
    const skip = Math.max(0, (muzzle.x - o.x) * d.x + (muzzle.y - o.y) * d.y + (muzzle.z - o.z) * d.z - 0.3); this._h = null;
    const sd = this.staticHit(o, d, W.range, skip); best = sd; let sKind = this._h;
    for (const p of [...g.peds.list, ...g.police.cops]) {
      if (p.dead || p.inVehicle) continue;
      const px = p.pos.x, py = p.pos.y, pz = p.pos.z;
      if ((px - o.x) ** 2 + (pz - o.z) ** 2 > W.range * W.range) continue;
      for (const [hy, r, name] of [[1.83, 0.2, 'head'], [1.35, 0.34, 'body'], [0.75, 0.3, 'legs']]) {
        const t = raySphere(o, d, px, py + (p.lying ? 0.25 : hy), pz, r);
        if (t > skip && t < best) { best = t; hitObj = p; part = name; }
      }
    }
    for (const v of g.vehicles) {
      if (v === player.vehicle || g.features?.stealth.over(v)) continue;
      if ((v.x - o.x) ** 2 + (v.z - o.z) ** 2 > W.range * W.range) continue;
      for (const c of v.circles) { const wx = v.x + Math.sin(v.h) * c.o, wz = v.z + Math.cos(v.h) * c.o; const t = raySphere(o, d, wx, v.y + 0.9, wz, c.r * 0.95); if (t > 0 && t < best) { best = t; hitObj = v; part = 'car'; } }
    }
    for (const h of g.police.helis) { const t = raySphere(o, d, h.x, h.y, h.z, 3); if (t > 0 && t < best) { best = t; hitObj = h; part = 'heli'; } }
    let hx = o.x + d.x * best, hy = o.y + d.y * best, hz = o.z + d.z * best;
    // the gun itself may be blocked (firing round a corner): the round stops at the wall in front of the barrel
    { const bx = hx - muzzle.x, by = hy - muzzle.y, bz = hz - muzzle.z, bl = hyp(bx, by, bz) || 1; if (bl > 1) { this._h = null; const bt = this.staticHit(muzzle, { x: bx / bl, y: by / bl, z: bz / bl }, bl - 0.6, 0.1); if (this._h) { hitObj = null; sKind = this._h; hx = muzzle.x + bx / bl * bt; hy = muzzle.y + by / bl * bt; hz = muzzle.z + bz / bl * bt; } } }
    g.fx.muzzle(muzzle.x + d.x * 0.3, muzzle.y + d.y * 0.3, muzzle.z + d.z * 0.3); g.fx.tracer(muzzle.x, muzzle.y, muzzle.z, hx, hy, hz);
    if (!W.quiet) g.audio?.gunshot(this.g.player.weapon); g.fx.shake = Math.max(g.fx.shake, 0.08);
    const shooter = player.ped;
    if (hitObj && part === 'car') { hitObj.damage(W.dmg * 0.9, shooter); g.fx.sparks(hx, hy, hz, 5); if (hitObj.mode === 'traffic') g.traffic.disrupt(hitObj); if (hitObj.police) g.crime('shootcop', 3, hx, hz); }
    else if (hitObj && part === 'heli') { hitObj.hp -= W.dmg; g.fx.sparks(hx, hy, hz, 6); }
    else if (hitObj) {
      const dmg = W.dmg * (part === 'head' ? 2.5 : part === 'legs' ? 0.7 : 1) * (W.fall ? clamp(1.4 - best / W.fall * 0.5, 0.2, 1) : 1);
      g.fx.blood(hx, hy, hz); hitObj.hurt(dmg, shooter, 'shot'); g.skill('shooting', W.quiet ? 0 : 0.6); g.ui.hitmarker();
      if (hitObj.role === 'cop') g.crime('shootcop', hitObj.dead ? 4 : 3, hx, hz, true);
      else g.crime('shoot', hitObj.dead ? 3 : 2, hx, hz);
    } else if (!sKind && hy < -1.9) g.fx.splash(hx, hy, hz);
    else if (sKind || hy < 0.3) { if (sKind?.prop) { g.fx.sparks(hx, hy, hz, 5); g.audio?.clang?.(hx, hz, 0.25); if (sKind.prop.kind === 'news' || sKind.prop.kind === 'bin' || sKind.prop.kind === 'sign') { sKind.prop.shot = (sKind.prop.shot || 0) + 1; if (sKind.prop.shot > 3) g.city.props.crash(sKind.prop, d.x * 5, d.z * 5, true); } if (sKind.prop.kind === 'hydrant') g.city.props.crash(sKind.prop, d.x * 5, d.z * 5, true); } else { g.fx.dust(hx, hy, hz); g.fx.hole?.(hx, hy, hz, sKind, d); } }
    g.fx.casing?.(muzzle.x, muzzle.y, muzzle.z, Math.cos(g.camRig.yaw), -Math.sin(g.camRig.yaw));
    // gunfire is loud: everyone nearby panics; it's reported even if nothing is hit
    if (W.quiet) return;
    g.peds.alarm(o.x, o.z, 55, 1, {});
    if (!hitObj) g.crime('gunfire', 1, shooter.pos.x, shooter.pos.z);
  }
  // pick the best melee target: nearest live ped within reach, weighted toward where the player (or camera) faces
  meleeTarget(me, reach = 2.5) {
    const g = this.g; const f = g.camRig.forward(); const hx = Math.sin(me.h), hz = Math.cos(me.h);
    let best = null, bs = -1e9;
    for (const p of [...g.peds.list, ...g.police.cops]) {
      if (p.dead || p.inVehicle || p === me || p.isPlayer) continue;
      const dx = p.pos.x - me.pos.x, dz = p.pos.z - me.pos.z, d = hyp(dx, dz); if (d > reach || Math.abs(p.pos.y - me.pos.y) > 1.2) continue;
      const nx = dx / (d + 1e-3), nz = dz / (d + 1e-3);
      const face = Math.max(nx * hx + nz * hz, nx * f.x + nz * f.z); if (face < -0.1 && d > 1.1) continue;
      const sc = face * 1.5 - d;
      if (sc > bs) { bs = sc; best = p; }
    }
    return best;
  }
  punch(player) {
    const g = this.g, me = player.ped;
    g.audio?.whoosh();
    const target = this.meleeTarget(me);
    if (target) {
      // soft lock: turn to face them and step in so the swing connects
      const dx = target.pos.x - me.pos.x, dz = target.pos.z - me.pos.z, d = hyp(dx, dz);
      me.h = Math.atan2(dx, dz); me.char.root.rotation.y = me.h;
      player.lunge = { target, t: 0.2 };
    }
    player.pendingHit = { target, t: 0.16 };
  }
  // called from the player update when the swing lands
  landPunch(player, target) {
    const g = this.g, me = player.ped;
    if (!target || target.dead) return;
    const d = hyp(target.pos.x - me.pos.x, target.pos.z - me.pos.z); if (d > 2.1) return; // they got away
    const dmg = 16 + g.state.skills.strength * 0.18;
    if (target.spar) return target.spar(dmg * (me.strike === 'uppercut' ? 1.3 : 1)); // in the ring it's a lesson, not a crime (gym.js)
    target.hurt(dmg * (me.strike === 'uppercut' ? 1.3 : 1), me, 'punch'); g.audio?.punch(); g.skill('strength', 0.7); g.fx.shake = Math.max(g.fx.shake, 0.05);
    if (target.role === 'cop') g.crime('assaultcop', 2, me.pos.x, me.pos.z, true); else g.crime('assault', target.dead ? 2 : 1, me.pos.x, me.pos.z);
    g.events.emit('punched', target);
  }
  // two hands in the chest. Rude, not a felony, unless it's a cop
  shove(player) {
    const g = this.g, me = player.ped, t = this.meleeTarget(me, 1.9); player.shoveT = 0.55; me.char.anim = ''; g.audio?.whoosh();
    if (t) { const dx = t.pos.x - me.pos.x, dz = t.pos.z - me.pos.z; me.h = Math.atan2(dx, dz); player.lunge = { target: t, t: 0.16 }; } player.pendingShove = { target: t, t: 0.17 };
  }
  landShove(player, t) {
    const g = this.g, me = player.ped; if (!t || t.dead || hyp(t.pos.x - me.pos.x, t.pos.z - me.pos.z) > 1.7) return;
    t.shove(me, player.sprinting ? 2 : 1); g.audio?.step?.(1.8); if (t.role === 'cop') g.crime('assaultcop', 1, me.pos.x, me.pos.z, true); else if (t.role !== 'lead') g.bark(t, 'bump');
  }
  // NPC (cop/thug) shoots at a target (usually the player)
  npcShoot(p, target) {
    if (this.g.audio) this.g.audio.npcGun = p.weapon;
    const g = this.g; const tp = target.isPlayer ? (g.player.vehicle ? { x: g.player.vehicle.x, y: 1, z: g.player.vehicle.z } : g.player.ped.pos) : target.pos;
    if (colliders.segmentBlocked(p.pos.x, p.pos.z, tp.x, tp.z, 3)) return;
    const d = hyp(tp.x - p.pos.x, tp.z - p.pos.z);
    const hb = p.char.b.hR.getWorldPosition(tmp);
    const acc = clamp(0.55 - d * 0.012, 0.08, 0.5) * (target.isPlayer && g.player.sprinting ? 0.6 : 1) * (g.settings.chase === 'easy' ? 0.6 : g.settings.chase === 'hard' ? 1.3 : 1);
    const sh = target.isPlayer && !g.player.vehicle ? g.features?.stealth.shield(p) : null; // what you are crouched behind takes the round
    const hit = R() < acc * (sh ? sh.k : 1);
    const ex = tp.x + (hit ? 0 : (R() - 0.5) * 3), ey = (tp.y ?? 0) + 1.2 + (hit ? 0 : (R() - 0.5)), ez = tp.z + (hit ? 0 : (R() - 0.5) * 3);
    if (sh?.k === 0) { g.features.stealth.stop(sh); g.fx.muzzle(hb.x, hb.y, hb.z); g.fx.tracer(hb.x, hb.y, hb.z, sh.x, sh.y, sh.z); g.audio?.gunshot('npc', d, p.pos.x, p.pos.z); return; }
    g.fx.muzzle(hb.x, hb.y, hb.z); g.fx.tracer(hb.x, hb.y, hb.z, ex, ey, ez); g.audio?.gunshot('npc', hyp(p.pos.x - g.player.pos.x, p.pos.z - g.player.pos.z), p.pos.x, p.pos.z);
    if (hit) {
      if (target.isPlayer) { if (g.player.vehicle && !(g.player.vehicle.T.bike && R() < 0.75)) g.player.vehicle.damage(12, p); else this.hitPlayer(5 + R() * 4, p, 'shot'); }
      else target.hurt(18, p, 'shot');
    }
  }
  hitPlayer(dmg, from, kind) {
    const g = this.g, P = g.player; if (P.dead) return;
    if (g.state.god) return;
    // attackers in a group take turns: punches and bullets each land with a short gap, so three goons can't empty the bar at once
    const gap = kind === 'punch' ? 0.75 : kind === 'shot' ? 0.45 : 0, last = (this.lastHit ||= {});
    if (gap && g.time - (last[kind] ?? -9) < gap) return;
    last[kind] = g.time; P.hurtAt = g.time;
    let d = g.features?.arsenal?.npcHit(dmg, from, kind) ?? dmg;
    if (P.armor > 0) { const a = Math.min(P.armor, d * 0.7); P.armor -= a; d -= a; }
    d *= g.features?.gym?.toughness() ?? 1; // strength: the same bar holds a little more
    P.health -= d; g.ui.damageFlash(); P.flinch(from, kind);
    if (P.health <= 0) { P.health = 0; g.wasted(); }
  }
}
