// Law enforcement (PRD section 11): report-based 6-star wanted system with states, heat icons, units, helicopter.
import * as THREE from 'three';
import { Vehicle } from './vehicles.js';
import { route, nearestNode, colliders } from './map.js';
import { Ped } from './peds.js';
import { WEAPONS } from './player.js';
import { R, clamp, angDiff, dist2, hyp } from './util.js';
import { heightAt } from './city.js';
import { G as K, Builder } from './kit.js';

const COP_LOOK = (cast = 'cop') => ({ female: false, badge: true, cast, build: R.range(0.98, 1.05), height: R.range(0.98, 1.04) });
const HEAT_W = { vehicle: 0.35, outfit: 0.25, appearance: 0.3, partner: 0.15, weapon: 0.2 };

// searchlight shaft: bright at the lamp, gone well before it reaches the street
function beamGeo() { const g = new THREE.CylinderGeometry(0.25, 8, 50, 32, 10, true).translate(0, -25, 0), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.fill(Math.pow(Math.max(0, 1 + p.getY(i) / 34), 1.8), i * 3, i * 3 + 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; }

export class Police {
  constructor(game) {
    this.g = game; this.stars = 0; this.state = 'none'; // none | responding | pursuit | lost | heat
    this.units = []; this.cops = []; this.helis = []; this.lastSeen = null; this.unseenT = 0; this.heat = {}; this.heatT = 0;
    this.spawnT = 0; this.searchR = 0; this.bustT = 0; this.respondT = 0; this.tmp = [];
  }
  // a crime got reported: sev = minimum star level
  report(sev, x, z, by) {
    if (this.g.inside) ({ x, z } = this.g.inside.door);
    const g = this.g; if (g.state.god || sev <= 0) return;
    const prev = this.stars;
    this.stars = clamp(Math.max(this.stars, sev), 0, 6);
    if (this.state === 'none' || this.state === 'heat') { this.state = 'responding'; this.respondT = 0; }
    this.lastSeen = { x, z }; this.unseenT = 0;
    if (this.stars > prev) { g.audio?.wantedUp(); g.hud.starsBump(); }
    if (by && by.role !== 'cop') g.bark(by, 'calling');
  }
  // direct observation by police (no delay)
  witness(sev, x, z) { this.report(sev, x, z); this.state = 'pursuit'; }
  addStar(n = 1) { const p = this.g.player.pos; this.report(Math.min(6, this.stars + n), p.x, p.z); }
  clear() {
    this.stars = 0; this.state = 'none'; this.g.audio?.sirens(0);
    for (const u of this.units) if (!u.ambient) u.leaving = true;
  }
  onVehicleSwap(v) { if (this.heat.vehicle) { delete this.heat.vehicle; this.g.toast('Switched cars: <b>vehicle</b> heat cleared.'); } }
  canSee(cx, cz, px, pz, range = 75) {
    if (this.g.features) range = this.g.features.stealth.sight(cx, cz, px, pz, range); // crouched, behind something or in the dark you are harder to spot
    const d2 = dist2(cx, cz, px, pz); if (d2 > range * range) return false;
    return !colliders.segmentBlocked(cx, cz, px, pz, 3);
  }
  makeCop(cast, v) {
    const g = this.g, swat = cast === 'swat', c = new Ped(g, COP_LOOK(cast), { role: 'cop', state: 'cop', health: swat ? 170 : 110 });
    c.weapon = swat ? 'rifle' : 'pistol'; c.swat = swat; c.char.hold(WEAPONS[c.weapon].model()); c.ammo = swat ? 24 : 12; c.inVehicle = v; c.char.root.visible = !v; g.scene.add(c.char.root); this.cops.push(c); return c;
  }
  addUnit(v, crew, o = {}) { const u = { v, crew, path: [], pathT: 0, stuckT: 0, reverseT: 0, onFoot: false, leaving: false, ...o }; this.units.push(u); return u; }
  spawnUnit(P) {
    const g = this.g, graph = g.graph;
    // come in along a street from 110-230 m away, preferably from behind the camera or out of sight, already heading for you
    let best = null, bs = -1e9;
    for (let k = 0; k < 24; k++) {
      const n = R.pick(graph.list), d = hyp(n.x - P.x, n.z - P.z); if (d < 110 || d > 230 || g.vehicles.some((v) => hyp(v.x - n.x, v.z - n.z) < 12)) continue;
      const s = (this.canSee(n.x, n.z, P.x, P.z, 300) ? 0 : 60) + (g.inView(n.x, 1, n.z, 4) ? 0 : 80) - d * 0.2 + R() * 20; if (s > bs) { bs = s; best = n; }
    }
    if (!best) return null;
    const swat = this.stars >= 4 && this.units.filter((u) => u.swat && !u.leaving).length < this.stars - 3, v = new Vehicle(swat ? 'van' : 'police', swat ? '#14181d' : undefined);
    v.police = true; v.siren = true; v.mode = 'cop'; v.locked = false;
    const path = route(graph, best.x, best.z, P.x, P.z), nx = path[1] || path[0] || P, h = Math.atan2(nx.x - best.x, nx.z - best.z);
    v.place(best.x - Math.cos(h) * 3, best.z + Math.sin(h) * 3, h); v.vx = Math.sin(h) * 14; v.vz = Math.cos(h) * 14;
    const crew = []; for (let i = 0; i < (swat ? 4 : 2); i++) crew.push(this.makeCop(swat ? 'swat' : 'cop', v));
    g.addVehicle(v); return this.addUnit(v, crew, { swat });
  }
  // two cars parked nose to tail across the street ahead of a runaway driver, crews behind them
  spawnBlock(P, pv) {
    const g = this.g, sp = hyp(pv.vx, pv.vz); if (sp < 12 || pv.boat) return false; let best = null, bs = 0.86;
    for (const n of g.graph.list) { const dx = n.x - P.x, dz = n.z - P.z, d = hyp(dx, dz); if (d < 120 || d > 230) continue; const c = (dx * pv.vx + dz * pv.vz) / d / sp; if (c > bs) { bs = c; best = n; } }
    if (!best) return false; const along = Math.abs(best.x - P.x) > Math.abs(best.z - P.z), h = along ? 0 : Math.PI / 2, back = 13 * (along ? Math.sign(P.x - best.x) : Math.sign(P.z - best.z));
    for (const s of [-1, 1]) { const x = best.x + (along ? back : s * 3.1), z = best.z + (along ? s * 3.1 : back); if (g.vehicles.some((v) => hyp(v.x - x, v.z - z) < 5)) continue;
      const v = new Vehicle('police'); v.police = true; v.siren = true; v.mode = 'parked'; v.locked = false; v.place(x, z, h + (s > 0 ? Math.PI : 0)); g.addVehicle(v); const c = this.makeCop('cop', null), far = along ? [Math.sign(back) * -2.2, 0] : [0, Math.sign(back) * -2.2]; c.setPos(x + far[0], z + far[1], Math.atan2(P.x - x, P.z - z)); this.addUnit(v, [c], { onFoot: true, block: true }); }
    this.say('Dispatch', ['Roadblock is set, bring \'em to us.', 'Units in position up ahead.']); return true;
  }
  // everyday police: a patrol car at the curb, officers chatting, on the radio, or writing somebody a ticket
  spawnPost(P) {
    const g = this.g, s = g.traffic.curbSpot(P.x, P.z, 75, 210); if (!s) return; const rx = -Math.cos(s.h), rz = Math.sin(s.h), fx = Math.sin(s.h), fz = Math.cos(s.h), free = (x, z) => heightAt(x, z) > -0.05 && !colliders.resolveCircle({ x, z }, 0.45);
    const at = (f, r) => ({ x: s.x + fx * f + rx * r, z: s.z + fz * f + rz * r }), ticket = R() < 0.5, spots = ticket ? [at(5.4, 2.6), at(1.2, 2.7), at(6.6, 2.7)] : [at(1.6, 2.6), at(0.2, 2.8)]; if (!spots.every((q) => free(q.x, q.z))) return;
    const v = new Vehicle('police'); v.police = true; v.siren = false; v.mode = 'parked'; v.locked = false; v.place(s.x, s.z, s.h); const crew = [this.makeCop('cop', null), this.makeCop('cop', null)], u = this.addUnit(v, crew, { onFoot: true, ambient: true }); g.addVehicle(v);
    const face = (a, b) => Math.atan2(b.x - a.x, b.z - a.z); crew.forEach((c) => c.char.hold(null));
    if (ticket) { const w = new Vehicle(R.pick(['sedan', 'compact', 'suv', 'muscle'])), q = at(8.2, 0); w.place(q.x, q.z, s.h); if (g.vehicles.some((o) => o !== v && hyp(o.x - q.x, o.z - q.z) < 6)) { crew[0].setPos(spots[0].x, spots[0].z, s.h); } else { w.mode = 'parked'; g.addVehicle(w); u.stopped = w; v.siren = true; const civ = g.peds.spawn(g.peds.makeLook('civ'), spots[2].x, spots[2].z, { h: face(spots[2], spots[0]) }); civ.state = 'script'; civ.scriptAnim = R.pick(['argue', 'plead', 'shrug', 'listen']); u.civ = civ; }
      crew[0].setPos(spots[0].x, spots[0].z, face(spots[0], spots[2])); crew[0].duty = 'write'; crew[1].setPos(spots[1].x, spots[1].z, face(spots[1], spots[2])); crew[1].duty = R.pick(['lookout', 'phone', 'idle']); }
    else { crew.forEach((c, i) => c.setPos(spots[i].x, spots[i].z, face(spots[i], spots[1 - i]))); crew[0].duty = R.pick(['talk', 'laugh', 'argue']); crew[1].duty = R.pick(['listen', 'drink', 'text']); }
    return u;
  }
  // an ambient unit, or a patrol car in traffic, answers the call
  rouse(u) { u.ambient = false; u.v.siren = true; for (const c of u.crew) { c.duty = null; if (!c.dead) c.char.hold(WEAPONS[c.weapon].model()); } if (u.civ && !u.civ.dead) { u.civ.state = 'walk'; u.civ.flee(u.v); u.civ = null; } }
  spawnHeli(P) {
    const g = this.g, grp = new THREE.Group(), b = new Builder(), navy = '#16233f', dk = '#0c0f14', body = (geo, c, x, y, z, rot, scale) => b.add('a', geo, c, { pos: [x, y, z], rot, scale });
    body(K.sphere(1.35, 22, 14), navy, 0, 0, 0.4, null, [0.92, 0.95, 1.65]); body(K.sphere(1.18, 20, 12), dk, 0, 0.16, 1.32, null, [0.9, 0.82, 1.18]); body(new THREE.CylinderGeometry(0.2, 0.62, 5.2, 14), navy, 0, 0.42, -3.9, [Math.PI / 2 + Math.PI, 0, 0]);
    body(K.box(0.09, 1.75, 0.85), navy, 0, 1.05, -6.3, [-0.35, 0, 0]); body(K.box(1.9, 0.07, 0.5), navy, 0, 0.5, -5.5); body(K.box(0.85, 0.5, 1.7), navy, 0, 1.3, -0.1); body(K.cyl(0.09, 0.12, 0.7, 10), '#50555b', 0, 1.75, 0);
    for (const s of [-1, 1]) { body(K.cyl(0.05, 0.05, 3.8, 8), '#3a3e43', s * 1.05, -1.62, 0.4, [Math.PI / 2, 0, 0]); body(K.cyl(0.05, 0.05, 0.5, 8), '#3a3e43', s * 1.05, -1.5, 2.45, [0.9, 0, 0]); for (const z of [-0.6, 1.3]) body(K.cyl(0.04, 0.04, 1.1, 8), '#3a3e43', s * 0.85, -1.15, z, [0, 0, s * 0.42]); body(K.box(0.02, 0.34, 1.9), '#e8c23a', s * 1.235, -0.25, -0.1); }
    const hull = new THREE.Mesh(b.merge(b.parts.a), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.35 })); hull.castShadow = true;
    const rotor = new THREE.Group(), blade = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.6 }); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.04, 0.27), blade), p = new THREE.Group(); m.position.x = 2.8; m.rotation.x = 0.08; p.rotation.y = i * Math.PI / 2; p.add(m); rotor.add(p); } rotor.position.y = 2.1;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5.7, 40), new THREE.MeshBasicMaterial({ color: 0x20242a, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide })); disc.rotation.x = -Math.PI / 2; disc.position.y = 2.12;
    const rotor2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.7, 0.14), blade); rotor2.position.set(0.16, 1.1, -6.45);
    const beam = new THREE.SpotLight(0xf0f4ff, 0, 140, 0.16, 0.5, 1.2); beam.position.set(0, -1.2, 1.6); const tgt = new THREE.Object3D(); grp.add(tgt); beam.target = tgt;
    const cone = new THREE.Mesh(beamGeo(), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    const lampR = new THREE.Mesh(new THREE.SphereGeometry(0.12), new THREE.MeshBasicMaterial({ color: 0xff2020 })); lampR.position.set(0, -1.35, -0.6);
    grp.add(hull, rotor, disc, rotor2, beam, lampR); g.scene.add(grp, cone);
    const h = { grp, rotor, rotor2, beam, tgt, cone, lampR, x: P.x + 120, y: 55, z: P.z + 120, vx: 0, vz: 0, hp: 300, a: Math.atan2(120, 120) }; this.helis.push(h); return h;
  }
  dropHeli(h) { this.g.scene.remove(h.grp, h.cone); h.grp.traverse((o) => o.geometry?.dispose()); h.cone.geometry.dispose(); const i = this.helis.indexOf(h); if (i >= 0) this.helis.splice(i, 1); }
  say(who, lines, gap = 6) { if (this.g.time - (this.sayT ?? -99) < gap) return; this.sayT = this.g.time; this.g.hud.subtitle(`<b>${who}:</b> ${R.pick(lines)}`, 2.6); }
  update(dt, time) {
    if (this.g.inside) { for (const h of this.helis) h.cone.visible = false; this.g.audio?.sirens(this.stars ? 0.35 : 0); return; } // they wait for you outside
    const g = this.g, P = g.player; const pp = P.vehicle ? { x: P.vehicle.x, z: P.vehicle.z } : P.ped.pos;
    this.ambient(dt, pp);
    // ---- unit counts by stars
    const want = this.stars === 0 ? 0 : [0, 1, 2, 3, 4, 5, 6][this.stars];
    this.spawnT -= dt;
    const active = this.units.filter(u => !u.leaving && !u.ambient && !u.block && !u.v.dead && u.crew.some(c => !c.dead));
    if (this.stars > 0 && active.length < want && this.spawnT <= 0) { this.spawnT = this.state === 'responding' ? 3 : 5; this.spawnUnit(pp); }
    if (this.stars >= 3 && this.helis.length === 0) this.spawnHeli(pp);
    // ---- visibility / state machine
    let seen = false;
    for (const u of this.units) {
      if (u.leaving || u.ambient) continue;
      const src = u.onFoot ? u.crew.filter(c => !c.dead).map(c => c.pos) : [{ x: u.v.x, z: u.v.z }];
      for (const s of src) if (this.canSee(s.x, s.z, pp.x, pp.z)) { seen = true; break; }
    }
    for (const h of this.helis) if (dist2(h.x, h.z, pp.x, pp.z) < 90 * 90) seen = true;
    if (this.stars > 0) {
      if (seen) { this.lastSeen = { x: pp.x, z: pp.z }; this.unseenT = 0; this.state = 'pursuit'; this.recordHeat(); }
      else {
        this.unseenT += dt;
        if (this.state === 'responding') { this.respondT += dt; if (this.respondT > 45) this.loseThem(); }
        else if (this.unseenT > 4) this.state = 'lost';
        this.searchR = 70 + this.stars * 35;
        if (this.state === 'lost') {
          const out = hyp(pp.x - this.lastSeen.x, pp.z - this.lastSeen.z) > this.searchR;
          if (out && this.unseenT > 6 + this.stars * 2) this.loseThem();
          else if (this.unseenT > 25 + this.stars * 6) this.loseThem();
        }
      }
      g.audio?.sirens(Math.max(0, 1 - this.nearestUnit(pp) / 200));
    } else if (this.state === 'heat') {
      this.heatT -= dt;
      if (this.heatT <= 0) { this.heat = {}; this.state = 'none'; g.toast('Heat has died down.'); }
      // recognition glance by any cop within 30 m: p = 1 - Π(1 - w_i)
      const icons = Object.keys(this.heat).filter(k => this.heat[k]);
      if (icons.length) for (const c of this.cops) {
        if (c.dead) continue; const cp = c.inVehicle ? { x: c.inVehicle.x, z: c.inVehicle.z } : c.pos;
        if (this.canSee(cp.x, cp.z, pp.x, pp.z, 30)) {
          const p = 1 - icons.reduce((acc, k) => acc * (1 - (HEAT_W[k] || 0.2)), 1);
          if (R() < p * dt * 0.6) { this.report(Math.max(1, this.prevStars - 1), pp.x, pp.z); this.state = 'pursuit'; g.toast('A cop recognized you!'); break; }
        }
      }
      g.audio?.sirens(0);
    }
    // weapon out near cops
    if (this.stars === 0 && P.armed && !P.vehicle && P.aiming) for (const c of this.cops) if (!c.dead && !c.inVehicle && dist2(c.pos.x, c.pos.z, pp.x, pp.z) < 400) { this.witness(1, pp.x, pp.z); break; }

    // ---- drive units
    for (const u of this.units) this.updateUnit(u, dt, pp, time);
    // remove leaving units when far / out of sight
    this.units = this.units.filter(u => {
      if (u.crew.some((c) => c.dead && !c.inVehicle && dist2(c.pos.x, c.pos.z, pp.x, pp.z) < 70 * 70)) return true; // bodies stay where they fell while you are near
      const far = dist2(u.v.x, u.v.z, pp.x, pp.z) > 260 * 260;
      if ((u.block && far) || (u.ambient && far) || (u.leaving && (far || !this.canSee(u.v.x, u.v.z, pp.x, pp.z, 120))) || (far && this.stars === 0) || (u.v.dead && far)) {
        for (const c of u.crew) { g.scene.remove(c.char.root); c.char.dispose(); const i = this.cops.indexOf(c); if (i >= 0) this.cops.splice(i, 1); }
        if (g.player.vehicle !== u.v && g.vehicles.includes(u.v)) g.removeVehicle(u.v); if (u.stopped && g.player.vehicle !== u.stopped && g.vehicles.includes(u.stopped)) g.removeVehicle(u.stopped); if (u.civ) u.civ.state = 'walk';
        return false;
      }
      return true;
    });
    const pv = P.vehicle; this.blockT = (this.blockT ?? 12) - dt;
    if (this.stars >= 3 && this.state === 'pursuit' && pv && this.blockT <= 0 && this.units.filter(u => u.block).length < 4) this.blockT = this.spawnBlock(pp, pv) ? 32 : 2;
    // helicopters
    for (const h of [...this.helis]) {
      if (this.stars < 3 || h.hp <= 0) {
        h.y += dt * (h.hp <= 0 ? -12 : 10); h.x += dt * 20; if (h.hp <= 0) { h.spin = (h.spin || 0) + dt * 5; if (R() < 0.6) g.fx.smoke(h.x, h.y, h.z, 1.4, 1); }
        if (h.hp <= 0 && h.y < 2 && !h.boom) { h.boom = true; g.fx.explosion(h.x, 0.5, h.z); g.crime('heli', 5, h.x, h.z, true); }
        if (h.y > 150 || h.y < -5) { this.dropHeli(h); continue; }
      } else {
        // orbit what it can see (or the last place you were seen), flying with some weight
        const c = this.state === 'lost' && this.lastSeen ? this.lastSeen : pp, rad = P.vehicle ? 26 : 34; h.a += dt * 0.28; const wx = (c.x + Math.cos(h.a) * rad - h.x) * 0.7, wz = (c.z + Math.sin(h.a) * rad - h.z) * 0.7, wl = Math.max(1, hyp(wx, wz) / 42), k = 1 - Math.exp(-1.1 * dt);
        h.vx += (wx / wl - h.vx) * k; h.vz += (wz / wl - h.vz) * k; h.x += h.vx * dt; h.z += h.vz * dt; h.y += (46 + Math.sin(time * 0.7) * 1.5 - h.y) * dt;
      }
      const lk = this.state === 'lost' && this.lastSeen ? { x: this.lastSeen.x + Math.cos(time * 0.6) * 14, z: this.lastSeen.z + Math.sin(time * 0.9) * 14 } : pp, yaw = Math.atan2(lk.x - h.x, lk.z - h.z), sn = Math.sin(yaw), cs = Math.cos(yaw);
      h.grp.position.set(h.x, h.y, h.z); h.grp.rotation.set(clamp((h.vx * sn + h.vz * cs) * 0.012, -0.3, 0.3), yaw + (h.spin || 0), clamp(-(h.vx * cs - h.vz * sn) * 0.014, -0.35, 0.35), 'YXZ'); h.rotor.rotation.y += dt * 34; h.rotor2.rotation.x += dt * 50; h.lampR.visible = (time * 1.6 % 1) < 0.18;
      const nt = g.env.night, gx = lk.x - h.x, gz = lk.z - h.z, len = hyp(gx, gz, h.y); h.beam.intensity = nt * 900; h.grp.updateMatrixWorld(); h.tgt.position.copy(h.grp.worldToLocal(new THREE.Vector3(lk.x, 0, lk.z)));
      h.cone.visible = nt > 0.05 && h.hp > 0; h.cone.material.opacity = nt * 0.09; h.cone.position.set(h.x, h.y - 1.2, h.z); h.cone.scale.set(len / 50, len / 50, len / 50); h.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(gx / len, -h.y / len, gz / len));
      g.audio?.heli(hyp(h.x - pp.x, h.z - pp.z));
    }
    // busted check
    this.checkBust(dt, pp);
  }
  recordHeat() {
    const P = this.g.player;
    if (P.vehicle) this.heat.vehicle = P.vehicle.id; this.heat.outfit = P.lead.outfit + 1; this.heat.appearance = true;
    if (P.weapon !== 'fists') this.heat.weapon = true; else delete this.heat.weapon;
    if (P.following) this.heat.partner = true;
  }
  loseThem() {
    this.prevStars = this.stars; this.stars = 0; this.state = 'heat'; this.heatT = 75; this.g.audio?.sirens(0);
    for (const u of this.units) if (!u.ambient) u.leaving = true;
    this.g.toast('You lost the cops. <b>Heat</b> remains: change cars or clothes to shake it.'); this.g.events.emit('lostCops');
    this.g.skill('stealth', 3);
  }
  nearestUnit(pp) { let d = 1e9; for (const u of this.units) if (!u.leaving && !u.ambient) d = Math.min(d, hyp(u.v.x - pp.x, u.v.z - pp.z)); return d; }
  // officers who are just out and about: keep one post nearby, and let everyone who sees trouble join in
  ambient(dt, pp) {
    const g = this.g; this.postT = (this.postT ?? 6) - dt;
    if (this.postT <= 0) { this.postT = 9; if (this.stars === 0 && !g.missions.active && this.units.filter((u) => u.ambient).length < 2) this.spawnPost(pp); }
    if (this.stars > 0) {
      for (const u of this.units) if (u.ambient && this.canSee(u.v.x, u.v.z, this.lastSeen?.x ?? pp.x, this.lastSeen?.z ?? pp.z, 90)) { this.rouse(u); if (this.state === 'responding') this.state = 'pursuit'; }
      for (const v of g.traffic.cars) if (v.T.police && v.mode === 'traffic' && dist2(v.x, v.z, pp.x, pp.z) < 95 * 95) { v.police = true; v.siren = true; v.mode = 'cop'; g.traffic.cars.splice(g.traffic.cars.indexOf(v), 1); this.addUnit(v, [this.makeCop('cop', v), this.makeCop('cop', v)]); this.say('Cop', ['Got eyes on them, moving in!', 'That\'s our suspect. Light \'em up.']); break; }
    }
  }
  updateUnit(u, dt, pp, time) {
    const g = this.g, v = u.v, pv = g.player.vehicle;
    if (u.ambient) { if (v.dead || u.crew.some((c) => c.health < c.maxHealth) || pv === v) { this.rouse(u); this.witness(1, pp.x, pp.z); } else { v.siren = !!u.stopped; for (const c of u.crew) { if (g.features?.stealth.holds(c, dt)) continue; const near = dist2(c.pos.x, c.pos.z, pp.x, pp.z) < 9 && !pv; c.char.pose(dt, near ? 'idle' : c.duty || 'idle', 0, { lookYaw: near ? clamp(angDiff(c.h, Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z)), -1.1, 1.1) : 0 }); c.char.root.rotation.y = c.h; } return; } }
    if (v.dead && !u.onFoot) this.dismount(u);
    if (u.onFoot) { this.updateCopsOnFoot(u, dt, pp); return; }
    v.siren = !u.leaving; v.lightsOn = 1;
    const known = this.state === 'lost' && this.lastSeen ? this.lastSeen : pp, d = hyp(known.x - v.x, known.z - v.z), idx = this.units.filter((o) => !o.onFoot && !o.leaving).indexOf(u), onFoot = !pv || pv.boat;
    // get out when you are on foot (or stopped) and close
    if (!u.leaving && this.state !== 'lost' && d < 24 && (onFoot || pv.speed < 2) && v.speed < 3.5) { this.dismount(u); return; }
    let tx = known.x, tz = known.z, wantV = 40, direct = false;
    if (u.leaving) { const n = nearestNode(g.graph, v.x + Math.sin(v.h) * 60, v.z + Math.cos(v.h) * 60); tx = n.x; tz = n.z; wantV = 13; v.siren = false; }
    else if (this.state === 'lost') { // sweep the streets around where you were last seen
      if (!u.sweep || hyp(u.sweep.x - v.x, u.sweep.z - v.z) < 14 || (u.sweepT -= dt) < 0) { const near = g.graph.list.filter((n) => dist2(n.x, n.z, known.x, known.z) < (this.searchR + 60) ** 2); u.sweep = R.pick(near) || known; u.sweepT = 14; u.path = []; }
      tx = u.sweep.x; tz = u.sweep.z; wantV = 15;
    } else if (d < 45 && !colliders.segmentBlocked(v.x, v.z, pp.x, pp.z, 3)) direct = true;
    if (!direct) {
      u.pathT -= dt; if (u.pathT <= 0 || !u.path.length) { u.pathT = 1.5; u.path = route(g.graph, v.x, v.z, tx, tz); if (u.path.length > 1 && hyp(u.path[1].x - v.x, u.path[1].z - v.z) < hyp(u.path[1].x - u.path[0].x, u.path[1].z - u.path[0].z) + 6) u.path.shift(); }
      while (u.path.length && hyp(u.path[0].x - v.x, u.path[0].z - v.z) < 12) u.path.shift();
      if (u.path.length) { tx = u.path[0].x; tz = u.path[0].z; }
      const cd = hyp(tx - v.x, tz - v.z), next = u.path[1]; if (next && cd < 45) { const a = Math.abs(angDiff(Math.atan2(tx - v.x, tz - v.z), Math.atan2(next.x - tx, next.z - tz))); if (a > 0.5) wantV = Math.min(wantV, 5 + cd * 0.55); } // brake for the corner
    } else if (onFoot) wantV = Math.max(0, (d - 13 - idx * 2.5) * 0.85); // pull up short of people
    else {
      // chase formation. One star: follow and pull you over. Two and up: box you in from the sides, front and back.
      const ps = pv.speed, hx = Math.sin(pv.h), hz = Math.cos(pv.h), al = (v.x - pv.x) * hx + (v.z - pv.z) * hz;
      if (this.stars < 2) { tx = pv.x - hx * 7; tz = pv.z - hz * 7; wantV = al < -9 ? ps + (-9 - al) * 0.5 : ps * 0.8; if (d < 30) this.say('Cop', ['Pull it over! Now!', 'Driver, stop the vehicle!', 'Pull over to the curb!'], 9); }
      else { const [f, r] = [[-1, 0], [2.5, 2.7], [2.5, -2.7], [8, 0]][Math.max(0, idx) % 4], lead = clamp(d / 25, 0, 1.2); tx = pv.x + pv.vx * lead + hx * f - hz * r; tz = pv.z + pv.vz * lead + hz * f + hx * r; wantV = ps + clamp((f - al) * 0.9, -8, 16) + (f < 0 ? 3 : 1); if (f > 5 && al > 4) { tx = pv.x + pv.vx * 1.3 + hx * 9; tz = pv.z + pv.vz * 1.3 + hz * 9; wantV = Math.max(2, ps * 0.72); } }
    }
    const err = angDiff(v.h, Math.atan2(tx - v.x, tz - v.z)), sp = v.forwardSpeed, skill = g.settings.chase === 'easy' ? 0.85 : g.settings.chase === 'hard' ? 1.1 : 1;
    if (Math.abs(err) > 0.6) wantV = Math.min(wantV, 11); wantV *= skill;
    // go round whatever is in the way, slow down for people
    let steer = clamp(-err * 2.2, -1, 1); const fx = Math.sin(v.h), fz = Math.cos(v.h), look = 7 + sp * 0.7;
    for (const o of g.vHash.query(v.x + fx * look * 0.5, v.z + fz * look * 0.5, look, this.tmp)) { if (o === v || o === pv) continue; const dx = o.x - v.x, dz = o.z - v.z, a = dx * fx + dz * fz, side = dx * -fz + dz * fx; if (a > 1 && a < look && Math.abs(side) < 2.5) { steer = clamp(steer + (side > 0 ? 1 : -1) * (1 - a / look) * -1.1 * (Math.abs(side) < 0.3 ? idx % 2 ? 1 : -1 : 1), -1, 1); if (a < 7 && o.speed < 2) wantV = Math.min(wantV, 7); } }
    for (const o of g.pHash.query(v.x + fx * look * 0.5, v.z + fz * look * 0.5, look, this.tmp2 ||= [])) { if (o.dead || o.isPlayer) continue; const dx = o.pos.x - v.x, dz = o.pos.z - v.z, a = dx * fx + dz * fz, side = dx * -fz + dz * fx; if (a > 0 && a < look && Math.abs(side) < 1.7) { wantV = Math.min(wantV, Math.max(0, (a - 4) * 1.1)); steer = clamp(steer + (side > 0 ? -0.5 : 0.5), -1, 1); } }
    let throttle = clamp((wantV - sp) * 0.35, 0, 1), brake = clamp((sp - wantV - 1) * 0.16, 0, 1);
    // wedged: back out, then try the other lock; if that keeps failing and nobody is watching, rejoin on the nearest street
    if (Math.abs(sp) < 1 && wantV > 4) { u.stuckT += dt; u.jam = (u.jam || 0) + dt; } else { u.stuckT = Math.max(0, u.stuckT - dt); u.jam = Math.max(0, (u.jam || 0) - dt * (sp > 5 ? 2 : 0.2)); }
    if (u.reverseT > 0) { u.reverseT -= dt; throttle = 0; brake = 1; steer = -steer * (u.side || 1); u.stuckT = 0; if (u.reverseT <= 0) { u.side = -(u.side || 1); u.pathT = 0; } }
    else if (u.stuckT > 1.1) { if (u.wasRev) { u.wasRev = false; u.fwdT = 1.1; } else { u.wasRev = true; u.reverseT = 1.5; } u.stuckT = 0; }
    if (u.fwdT > 0) { u.fwdT -= dt; throttle = 1; brake = 0; steer = u.side || 1; }
    if (u.jam > 5 && !g.inView(v.x, 1, v.z, 4) && d > 40) { const n = nearestNode(g.graph, v.x, v.z), m = u.path.find((q) => dist2(q.x, q.z, n.x, n.z) > 100) || known, h = Math.atan2(m.x - n.x, m.z - n.z); if (!g.vehicles.some((o) => o !== v && hyp(o.x - n.x, o.z - n.z) < 8)) { v.place(n.x - Math.cos(h) * 3, n.z + Math.sin(h) * 3, h); v.vx = v.vz = 0; u.path = []; u.jam = 0; } }
    v.input.throttle = throttle; v.input.brake = brake; v.input.steer = steer; v.input.handbrake = 0;
  }
  dismount(u) {
    const g = this.g, v = u.v; u.onFoot = true; v.siren = !v.dead; v.input.throttle = 0; v.input.brake = 1; v.mode = v.dead ? 'wreck' : 'parked'; v.locked = false;
    u.crew.forEach((c, i) => { if (c.dead) return; c.inVehicle = null; c.char.root.visible = true; const s = i % 2 ? 1 : -1, o = 0.4 - (i >> 1) * 1.5, p = { x: v.x - Math.cos(v.h) * s * (v.T.W / 2 + 0.6) + Math.sin(v.h) * o, z: v.z + Math.sin(v.h) * s * (v.T.W / 2 + 0.6) + Math.cos(v.h) * o }; colliders.resolveCircle(p, 0.4); c.setPos(p.x, p.z, v.h); c.tac = null; c.attackT = 0.7 + R() * 0.6; });
    if (this.stars >= 4) this.say('SWAT', ['Go, go, go! Spread out!', 'Move up! Watch the crossfire!']); else if (R() < 0.6) g.bark(u.crew[0], this.stars > 1 ? 'cop' : 'arrest');
  }
  // walk somewhere and slide round whatever is in the way
  walk(c, dt, x, z, sp) {
    if (this.g.features.water?.shore(c)) { c.h += angDiff(c.h, Math.atan2(x - c.pos.x, z - c.pos.z)) * Math.min(1, dt * 8); return this.stars > 1 ? 'aim' : 'yell'; } // nobody jumps in after you
    let dx = x - c.pos.x, dz = z - c.pos.z; if (c.detT > 0) { c.detT -= dt; const a = c.det * 1.25, s = Math.sin(a), k = Math.cos(a), nx = dx * k - dz * s; dz = dx * s + dz * k; dx = nx; } else if (c.blocked > 0.35) { c.det = R() < 0.5 ? -1 : 1; c.detT = 0.7 + R() * 0.6; c.blocked = 0; }
    c.move(dt, dx, dz, sp); return sp > 3.4 ? 'run' : 'walk';
  }
  // the far side of a parked car from the player: a place to shoot from
  cover(c, pp) {
    let best = null, bs = 15;
    for (const v of this.g.vehicles) { if (v.speed > 1 || v === this.g.player.vehicle || dist2(v.x, v.z, c.pos.x, c.pos.z) > 225) continue; const dx = v.x - pp.x, dz = v.z - pp.z, d = hyp(dx, dz); if (d < 6 || d > 32) continue; const nx = dx / d, nz = dz / d, sx = -nz, sz = nx, f = Math.abs(nx * Math.sin(v.h) + nz * Math.cos(v.h)), e = f * v.T.L / 2 + Math.sqrt(1 - Math.min(1, f * f)) * v.T.W / 2 + 0.6;
      for (const o of [-0.7, 0.7]) { const x = v.x + nx * e + sx * o, z = v.z + nz * e + sz * o; if (colliders.resolveCircle({ x, z }, 0.4) || colliders.segmentBlocked(x, z, pp.x, pp.z, 3)) continue; const s = hyp(x - c.pos.x, z - c.pos.z) + (this.cops.some((k) => k !== c && k.tac?.x !== undefined && hyp(k.tac.x - x, k.tac.z - z) < 1) ? 20 : 0); if (s < bs) { bs = s; best = { kind: 'cover', x, z }; } } }
    return best;
  }
  updateCopsOnFoot(u, dt, pp) {
    const g = this.g, P = g.player, foot = this.cops.filter((c) => !c.dead && !c.inVehicle && !c.duty && !(c.down > 0)), pv = P.vehicle;
    const arresting = this.stars === 1 && !P.armed || P.dead, calm = P.dead;
    for (const c of u.crew) {
      if (g.features?.stealth.holds(c, dt)) continue;
      if (c.inVehicle && !c.dead) continue; if (c.dead) { c.fallen(dt); continue; } if (c.updateStagger(dt)) continue; if (c.down > 0) { c.down -= dt; c.fallen(dt); continue; }
      c.lying = false; c.attackT -= dt; const dx = pp.x - c.pos.x, dz = pp.z - c.pos.z, d = hyp(dx, dz), face = Math.atan2(dx, dz), i = foot.indexOf(c), los = d < 45 && !colliders.segmentBlocked(c.pos.x, c.pos.z, pp.x, pp.z, 3) && !(this.state === 'lost' && !this.canSee(c.pos.x, c.pos.z, pp.x, pp.z, 45));
      let anim = 'idle', spd = 0, aimed = false;
      const carD = hyp(u.v.x - c.pos.x, u.v.z - c.pos.z), drive = !u.v.dead && u.v !== pv && carD < 40 && !u.block;
      if (u.leaving || this.stars === 0) { if (!drive) { u.gone = true; const n = u.exit ||= nearestNode(g.graph, c.pos.x, c.pos.z); if (hyp(n.x + 9 - c.pos.x, n.z + 9 - c.pos.z) > 2) { spd = 1.5; anim = this.walk(c, dt, n.x + 9, n.z + 9, spd); } } else { spd = 1.7; anim = this.board(u, c, dt, spd); } }
      else if (drive && !calm && (pv && pv.speed > 4 && d > 26 || d > 75)) { spd = 5.6; anim = this.board(u, c, dt, spd); } // back in the car, he's getting away
      else if (this.state === 'lost' && this.lastSeen && !los) { // search on foot, spreading out from the last place you were seen
        if (c.look?.x === undefined || c.lookT < 0) { const n = (c.lookN = (c.lookN ?? -1) + 1), a = i * 2.4 + n * 1.3, r = n ? 6 + n * 5 : 1.5, q = { x: this.lastSeen.x + Math.cos(a) * r, z: this.lastSeen.z + Math.sin(a) * r }; colliders.resolveCircle(q, 0.6); c.look = q; c.lookT = 2.6; c.lookW = 9; }
        if (hyp(c.look.x - c.pos.x, c.look.z - c.pos.z) > 1.2 && (c.lookW -= dt) > 0) { spd = c.lookN ? 2.6 : 4.8; anim = this.walk(c, dt, c.look.x, c.look.z, spd); } else { anim = 'lookout'; c.lookT -= dt; if (i === 0) this.say('Cop', ['Where\'d he go?', 'Check the alley.', 'Suspect was just here. Spread out.', 'Dispatch, we lost visual.'], 8); }
      } else if (arresting) {
        c.look = null; c.lookN = undefined; const lead = foot.slice().sort((a, b) => dist2(a.pos.x, a.pos.z, pp.x, pp.z) - dist2(b.pos.x, b.pos.z, pp.x, pp.z))[0] === c;
        if (P.deathAnim === 'kneel' && lead) { const x = pp.x - Math.sin(P.ped.h) * 0.62, z = pp.z - Math.cos(P.ped.h) * 0.62; if (hyp(x - c.pos.x, z - c.pos.z) > 0.3 && !c.cuffing) { spd = 3; anim = this.walk(c, dt, x, z, spd); } else { c.cuffing = true; c.h += angDiff(c.h, face) * Math.min(1, dt * 12); anim = 'cuff'; } }
        else if (calm) { if (d > 2.6 + i * 0.8) { spd = 1.6; anim = this.walk(c, dt, pp.x, pp.z, spd); } else { c.h += angDiff(c.h, face) * Math.min(1, dt * 6); anim = i ? 'lookout' : 'write'; } }
        else if (lead) { // hands on: one officer closes in to make the arrest
          const still = pv ? pv.speed < 1.5 : P.ped.speed < 0.8, run = P.sprinting ? 6.5 : 5, reach = pv ? 2.4 : 1.05; if (d > reach) { spd = d > 6 || !still ? run : 2.2; anim = this.walk(c, dt, pp.x, pp.z, spd); if (!still && !pv) aimed = false; else if (d < 9) { anim = 'aim'; aimed = true; } } else { c.h = face; anim = 'grab'; }
          if ((c.barkT = (c.barkT ?? 0) - dt) < 0) { c.barkT = 6; g.bark(c, still ? 'cop' : 'arrest'); }
        } else { const a = Math.atan2(c.pos.x - pp.x, c.pos.z - pp.z), r = 4.2 + (i % 3) * 0.7, x = pp.x + Math.sin(a) * r, z = pp.z + Math.cos(a) * r; if (d > r + 1) { spd = d > 9 ? 5.2 : 3; anim = this.walk(c, dt, x, z, spd); if (d < 12) { anim = 'aim'; aimed = true; } } else { anim = 'aim'; aimed = true; } }
      } else {
        c.look = null; c.lookN = undefined; const T = c.tac; if (T) T.t -= dt; const hurt = c.health < (c.hp0 ?? c.health); c.hp0 = c.health;
        if (!T || T.t < 0 || !los && T.kind !== 'rush' || T.kind === 'cover' && d < 5) { const cv = d < 32 && los && R() < (c.swat ? 0.45 : 0.75) && this.cover(c, pp); c.tac = cv ? { ...cv, t: 7 + R() * 5, ph: 0 } : los && d < 26 ? { kind: 'flank', t: 4 + R() * 3, a: Math.atan2(c.pos.x - pp.x, c.pos.z - pp.z) + (i % 2 ? 0.75 : -0.75) * (0.6 + R() * 0.6), r: 9 + R() * 6 } : { kind: 'rush', t: 2 }; if (c.tac.kind === 'flank' && R() < 0.3) this.say(c.swat ? 'SWAT' : 'Cop', ['Going left, cover me!', 'Flank him!', 'Keep him pinned!'], 9); }
        const k = c.tac;
        if (c.ammo <= 0) { if (!c.reT) { c.reT = 2.1; if (R() < 0.5) this.say(c.swat ? 'SWAT' : 'Cop', ['Reloading!', 'Changing mags!'], 9); } c.reT -= dt; c.h += angDiff(c.h, face) * Math.min(1, dt * 8); anim = 'crouch'; if (c.reT <= 0) { c.reT = 0; c.ammo = c.swat ? 24 : 12; } }
        else if (k.kind === 'rush') { spd = c.swat ? 4.6 : 5.2; anim = this.walk(c, dt, pp.x, pp.z, spd); if (los && d < 18) k.t = -1; }
        else {
          const x = k.kind === 'cover' ? k.x : pp.x + Math.sin(k.a) * k.r, z = k.kind === 'cover' ? k.z : pp.z + Math.cos(k.a) * k.r, m = hyp(x - c.pos.x, z - c.pos.z);
          if (m > (k.kind === 'cover' ? 0.5 : 1.2)) { spd = k.kind === 'cover' && m > 4 ? 5.2 : 2.7; anim = this.walk(c, dt, x, z, spd); if (spd < 4) { anim = 'aim'; aimed = true; } }
          else if (k.kind === 'cover') { k.ph -= dt; if (hurt) { k.up = false; k.ph = 1.4; } if (k.ph <= 0) { k.up = !k.up; k.ph = k.up ? 1.5 + R() : 0.9 + R() * 1.1; c.attackT = 0.35; } c.h += angDiff(c.h, face) * Math.min(1, dt * 9); anim = k.up ? 'aim' : 'crouch'; aimed = k.up; }
          else { anim = 'aim'; aimed = true; }
        }
        if (aimed && c.attackT <= 0 && los && d < 34) { // hold fire while a colleague or bystander is in the way
          const block = [...foot, ...g.pHash.query(c.pos.x + dx / 2, c.pos.z + dz / 2, d / 2 + 1, this.tmp)].some((o) => { if (o === c || o.isPlayer || o.dead) return false; const ox = o.pos.x - c.pos.x, oz = o.pos.z - c.pos.z, a = (ox * dx + oz * dz) / d; return a > 0.5 && a < d - 0.5 && Math.abs(ox * dz - oz * dx) / d < 0.55; });
          if (block) { c.attackT = 0.25; if (k.kind === 'flank') k.a += i % 2 ? 0.2 : -0.2; } else if (g.time - (this.shotT ?? -1) > 0.16) { this.shotT = g.time; c.ammo--; c.burst = (c.burst || 0) + 1; c.attackT = c.swat ? (c.burst % 4 ? 0.17 : 0.9 + R() * 0.5) : 0.55 + R() * 0.7; g.combat.npcShoot(c, P); anim = 'shoot'; c.kick = 0.16; }
        }
        if ((c.kick = (c.kick || 0) - dt) > 0 && aimed) anim = 'shoot';
      }
      if (aimed) c.h += angDiff(c.h, face) * Math.min(1, dt * 14);
      for (const o of foot) if (o !== c && !o.duty) { const ex = c.pos.x - o.pos.x, ez = c.pos.z - o.pos.z, e = hyp(ex, ez); if (e < 1.15 && e > 0.01) { const q = { x: c.pos.x + ex / e * (1.15 - e) * Math.min(1, dt * 5), z: c.pos.z + ez / e * (1.15 - e) * Math.min(1, dt * 5) }; colliders.resolveCircle(q, c.radius); c.pos.x = q.x; c.pos.z = q.z; } }
      if (!spd) c.pos.y += (heightAt(c.pos.x, c.pos.z) - c.pos.y) * Math.min(1, dt * 12);
      if (!c.inVehicle) { c.char.pose(dt, anim, spd); c.char.root.rotation.y = c.h; }
    }
  }
  board(u, c, dt, sp) {
    const v = u.v, s = u.crew.indexOf(c) % 2 ? 1 : -1, x = v.x - Math.cos(v.h) * s * (v.T.W / 2 + 0.6), z = v.z + Math.sin(v.h) * s * (v.T.W / 2 + 0.6), near = hyp(x - c.pos.x, z - c.pos.z) < 1 || hyp(v.x - c.pos.x, v.z - c.pos.z) < 2.1; let anim = 'idle';
    if (near) { c.char.root.visible = false; c.inVehicle = v; c.tac = null; } else anim = this.walk(c, dt, x, z, sp);
    if (u.crew.every((k) => k.dead || k.inVehicle)) { u.onFoot = false; v.mode = 'cop'; u.path = []; } return anim;
  }
  checkBust(dt, pp) {
    const g = this.g, P = g.player; if (this.stars === 0 || P.dead) { this.bustT = 0; return; }
    const pv = P.vehicle, close = this.cops.some((c) => !c.dead && !c.inVehicle && !c.duty && !(c.down > 0) && hyp(c.pos.x - pp.x, c.pos.z - pp.z) < (pv ? 3.2 : 1.7)), slow = pv ? pv.speed < 1.5 : P.ped.speed < 2.2;
    const can = this.stars <= 2 || pv || !P.armed, aimedAt = can && slow && !P.armed && this.cops.some((c) => !c.dead && !c.inVehicle && !c.duty && hyp(c.pos.x - pp.x, c.pos.z - pp.z) < 9);
    if (close && slow && can) this.bustT += dt; else this.bustT = Math.max(0, this.bustT - dt * 2);
    // stand still at gunpoint and your hands go up; move and you make a run for it
    if (aimedAt && !pv && P.ped.speed < 0.3 && !P.gesture && !(P.punching > 0) && this.stars <= 2) { this.stillT = (this.stillT || 0) + dt; if (this.stillT > 0.8) P.act('handsup', 0.5); } else if (!P.gesture) this.stillT = 0;
    if (P.gesture?.anim === 'handsup' && aimedAt && this.stars <= 2) P.gesture.t = Math.max(P.gesture.t, 0.3);
    if (can && close && slow) g.hud.prompt(pv ? '<b>Drive off</b> before they pull you out' : '<b>You\'re being arrested.</b> Run to get away');
    if (this.bustT > (pv ? 2.8 : 2.1)) { this.bustT = 0; g.busted(); }
  }
  surrender() {
    const g = this.g; if (this.stars === 0 || this.stars > 2) return false;
    const fine = this.stars * 250; g.state.cash = Math.max(0, g.state.cash - fine);
    if (!g.player.vehicle) g.player.act('handsup', 1.6, { lock: true }); g.toast(`You surrendered and paid a <b>$${fine}</b> fine. You keep your weapons.`); this.clear(); this.heat = {}; this.state = 'none'; return true;
  }
  wipe() { // full reset (after wasted/busted)
    for (const u of this.units) { for (const c of u.crew) { this.g.scene.remove(c.char.root); c.char.dispose(); } if (u.civ) u.civ.state = 'walk'; if (this.g.vehicles.includes(u.v)) this.g.removeVehicle(u.v); if (u.stopped && this.g.vehicles.includes(u.stopped)) this.g.removeVehicle(u.stopped); }
    for (const h of [...this.helis]) this.dropHeli(h);
    this.units = []; this.cops = []; this.helis = []; this.stars = 0; this.state = 'none'; this.heat = {}; this.g.audio?.sirens(0);
  }
}
