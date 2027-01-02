// Street jobs: people on the street who need a hand, and the regulars, six characters with a chain of three jobs each.
// Every job runs through the mission engine as a side job (side: true), so markers, timers, failing and retrying are the same.
import * as THREE from 'three';
import { streetName, roadHalf, laneOff, isOnRoad, X_LINES, Z_LINES } from './map.js';
import { heightAt } from './city.js';
import { Builder, G as Geo } from './kit.js';
import { R, clamp, angDiff, hyp, fmtMoney } from './util.js';

const near = (a, b, r) => hyp(a.x - b.x, a.z - b.z) < r, noop = () => {}, cap = (s) => s[0].toUpperCase() + s.slice(1);

// ---------------- places ----------------
const PLACES = [
  ['LOVE Park', -166, -136], ['Reading Terminal', 138, -13.6], ['the Friendship Gate in Chinatown', 190.5, -190.5], ['Rittenhouse Square', -300, 290], ['Logan Circle', -290.5, -309.5], ['the Art Museum steps', -512, -505],
  ['the Temple Bell Tower', 226, -684], ["Richie's Cafe", 408, -745], ['Independence Hall', 438, 134], ['Independence Mall', 450, 34], ["Penn's Landing", 716, -50], ['the Magic Gardens', 175, 509.6], ['Seger Park', 128, 410], ["Pops' Steaks", 334, 712], ['the Italian Market', 309.5, 640],
].map(([n, x, z]) => ({ n, x, z }));
// what to photograph, how high to look, and a good place to stand
const LANDMARKS = [
  { n: 'City Hall', x: 0, y: 70, z: 0, from: { n: 'South Broad', x: 13.5, z: 150 } }, { n: 'the LOVE sculpture', x: -136, y: 5, z: -136, from: { n: 'LOVE Park', x: -126, z: -126 } }, { n: 'Independence Hall', x: 450, y: 14, z: 160, from: { n: 'the plaza out front', x: 452, z: 116 } },
  { n: 'the Art Museum', x: -560, y: 14, z: -575, from: { n: 'the foot of the steps', x: -508, z: -508 } }, { n: 'the Temple Bell Tower', x: 226, y: 16, z: -690, from: { n: 'the lawn next to it', x: 262, z: -690 } }, { n: 'the Magic Gardens', x: 175, y: 4, z: 520, from: { n: 'South Street', x: 175, z: 490.4 } },
];
const short = (s) => s.replace(/ (St|Ave|Blvd)$/, ''), edge = (axis, v) => roadHalf(axis, v) + 2.5; // the middle of the sidewalk
// is there a wall between two points? (looks every metre)
const blocked = (g, ax, az, bx, bz, h) => { const dx = bx - ax, dz = bz - az, l = hyp(dx, dz) || 1; return g.colliders.raycast(ax, az, dx / l, dz / l, l, h) < l; };
const cornerOf = (n, sx, sz) => ({ n: `${short(streetName('x', n.x))} and ${short(streetName('z', n.z))}`, x: n.x + sx * edge('x', n.x), z: n.z + sz * edge('z', n.z) });
const inTown = (n, sx = 0, sz = 0) => !(sx > 0 && n.x >= 700 || sx < 0 && n.x <= -600 || sz > 0 && n.z >= 800 || sz < 0 && n.z <= -800) && !(n.x < -450 && n.z < -450); // corners with a sidewalk on that side
const trip = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
const secs = (a, b, k = 4.4) => Math.round(trip(a, b) / k + 30);
// the closest open ground to a point, so nobody stands inside a wall, a tree or the river
function open(g, x, z, r = 0.5) {
  const q = {}; for (let k = 0; k < 40; k++) { const a = k * 2.4, d = k ? 0.6 + k * 0.22 : 0; q.x = x + Math.cos(a) * d; q.z = z + Math.sin(a) * d; const h = heightAt(q.x, q.z); if (h > -0.3 && !g.colliders.resolveCircle(q, r, h + 1)) return q; }
  return { x, z };
}
// a named place or a street corner between lo and hi metres away
function placeNear(g, from, lo, hi) {
  const ok = (p) => { const d = trip(p, from); return d > lo && d < hi; }, named = PLACES.filter(ok); if (named.length && R() < 0.6) return R.pick(named);
  const sx = R() < 0.5 ? 1 : -1, sz = R() < 0.5 ? 1 : -1, c = g.graph.list.filter((n) => inTown(n, sx, sz)).map((n) => cornerOf(n, sx, sz)).filter(ok);
  return c.length ? R.pick(c) : named.length ? R.pick(named) : PLACES.reduce((a, b) => Math.abs(trip(a, from) - lo) < Math.abs(trip(b, from) - lo) ? a : b);
}
const onWalk = (x, z) => !isOnRoad(x, z) && (X_LINES.some((l) => Math.abs(x - l) < roadHalf('x', l) + 5) || Z_LINES.some((l) => Math.abs(z - l) < roadHalf('z', l) + 5)); // a sidewalk, not somebody's back yard
// somewhere the player can't see, with a clear walk to `to`: people enter the scene from there
function hidden(g, to, lo, hi) {
  const cam = g.camera.position; let best = null, bs = -1;
  for (let k = 0; k < 90; k++) {
    const a = R() * 6.283, d = R.range(lo, hi), q = { x: to.x + Math.cos(a) * d, z: to.z + Math.sin(a) * d }, h = heightAt(q.x, q.z); if (h < -0.3 || Math.abs(h - heightAt(to.x, to.z)) > 0.6 || g.colliders.resolveCircle(q, 0.5, h + 1)) continue;
    const seen = g.inView(q.x, h + 1, q.z, 1.5) && !blocked(g, cam.x, cam.z, q.x, q.z, 3), s = (seen ? 0 : 4) + (blocked(g, q.x, q.z, to.x, to.z, 1) ? 0 : 2) + (onWalk(q.x, q.z) ? 5 : 0) + d / 200; if (s > bs) { bs = s; best = q; }
  }
  return best || open(g, to.x + lo, to.z);
}
// the nearest bit of curb, for dropping off a car
function curbBy(p) {
  const nx = X_LINES.reduce((a, b) => Math.abs(b - p.x) < Math.abs(a - p.x) ? b : a), nz = Z_LINES.reduce((a, b) => Math.abs(b - p.z) < Math.abs(a - p.z) ? b : a);
  return Math.abs(nx - p.x) < Math.abs(nz - p.z) ? { x: nx + Math.sign(p.x - nx || 1) * laneOff(nx), z: p.z } : { x: p.x, z: nz + Math.sign(p.z - nz || 1) * laneOff(nz) };
}

// ---------------- things to carry ----------------
const VC = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), geos = {};
const MAKE = {
  box: (B) => { B.box('v', 0.3, 0.2, 0.24, '#b08a5c', 0, -0.13, 0); B.box('v', 0.306, 0.206, 0.05, '#d9c6a0', 0, -0.13, 0); },
  bag: (B) => { B.add('v', Geo.sphere(0.2, 14, 10), '#2f3d4f', { pos: [0, -0.26, 0], scale: [0.95, 0.8, 0.55] }); B.box('v', 0.3, 0.02, 0.23, '#1d2733', 0, -0.2, 0); B.add('v', Geo.torus(0.1, 0.012, 6, 14, Math.PI), '#1d2733', { pos: [0, -0.1, 0] }); },
  phone: (B) => { B.box('v', 0.078, 0.158, 0.011, '#17181b', 0, 0, 0); B.box('v', 0.07, 0.146, 0.003, '#9fc4e8', 0, 0, 0.006); },
  banjo: (B) => { B.add('v', Geo.cyl(0.19, 0.19, 0.13, 20), '#23201d', { pos: [0, -0.62, 0], rot: [Math.PI / 2, 0, 0] }); B.box('v', 0.15, 0.62, 0.11, '#23201d', 0, -0.25, 0); B.add('v', Geo.torus(0.05, 0.011, 6, 12), '#8a6a3a', { pos: [0, -0.22, 0.07] }); },
  tools: (B) => { B.box('v', 0.44, 0.17, 0.2, '#b8281e', 0, -0.2, 0); B.box('v', 0.45, 0.02, 0.21, '#7d1a14', 0, -0.12, 0); B.box('v', 0.2, 0.025, 0.03, '#2a2c30', 0, -0.03, 0); for (const s of [-1, 1]) B.box('v', 0.02, 0.09, 0.03, '#2a2c30', s * 0.1, -0.07, 0); },
  snuff: (B) => { B.add('v', Geo.cyl(0.05, 0.05, 0.03, 20), '#b9a26a', {}); B.add('v', Geo.cyl(0.035, 0.035, 0.034, 20), '#d8c48c', {}); },
  paper: (B) => { B.box('v', 0.15, 0.21, 0.004, '#f3efe2', 0, 0.02, 0); B.box('v', 0.11, 0.04, 0.005, '#8c2f26', 0, 0.08, 0); B.box('v', 0.11, 0.07, 0.005, '#cfc6ae', 0, 0, 0); },
  megaphone: (B) => { B.add('v', Geo.cyl(0.03, 0.1, 0.26, 16), '#efeae0', { pos: [0, -0.02, 0.1], rot: [-Math.PI / 2, 0, 0] }); B.add('v', Geo.cyl(0.1, 0.104, 0.025, 16), '#c8201e', { pos: [0, -0.02, 0.23], rot: [-Math.PI / 2, 0, 0] }); },
  // the back piece of a Mummer's hat: a fan of plumes on a gold band
  plumes: (B) => { for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.3; B.add('v', Geo.sphere(0.5, 10, 8), i % 2 ? '#f1ead9' : '#5b3a8c', { pos: [Math.sin(a) * 0.23, 0.13 + Math.cos(a) * 0.25, -0.05], rot: [0, 0, -a], scale: [0.09, 0.36 - Math.abs(i - 4) * 0.02, 0.05] }); } B.add('v', Geo.cyl(0.107, 0.105, 0.05, 24), '#d6a83a', { pos: [0, 0.14, 0.005], scale: [1, 1, 1.16] }); },
  cap: (B) => { B.add('v', new THREE.SphereGeometry(0.106, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), '#1f2b4a', { pos: [0, 0.112, 0.004], scale: [0.98, 0.9, 1.14] }); B.add('v', Geo.cyl(0.085, 0.085, 0.012, 20), '#16203a', { pos: [0, 0.118, 0.115], scale: [0.95, 1, 1.1] }); },
};
function thing(kind) {
  if (!geos[kind]) { const B = new Builder(); MAKE[kind](B); geos[kind] = B.merge(B.parts.v); }
  const o = new THREE.Group(), m = new THREE.Mesh(geos[kind], VC); m.castShadow = true; if (['box', 'bag', 'banjo', 'tools'].includes(kind)) m.rotation.x = Math.PI / 2; o.add(m); return o; // bags hang down from the hand
}
function wear(ped, kind) { const h = new THREE.Group(); h.quaternion.copy(ped.char.rig.headQ); h.add(new THREE.Mesh(geos[kind] ||= (() => { const B = new Builder(); MAKE[kind](B); return B.merge(B.parts.v); })(), VC)); ped.char.bones.Head.add(h); }

// ---------------- people ----------------
const NAMES = { f: ['Denise', 'Keisha', 'Maria', 'Tasha', 'Colleen', 'Mei', 'Nicole', 'Bernadette', 'Priya', 'Angie'], m: ['Marcus', 'Vinny', 'Terrence', 'Hector', 'Sean', 'Dwayne', 'Kevin', 'Anthony', 'Tariq', 'Mike'] };
const nameFor = (look) => R.pick(look.female ? NAMES.f : NAMES.m);
// Someone in a job is under its control: they don't run off or swing on their own
function hire(p) { p.keep = true; p.vital = true; p.reactTo = noop; p.flee = noop; p.state = 'script'; p.scriptAnim = 'idle'; p.scriptSpeed = 0; p.nextTalk = null; p.group = null; p.bench = null; return p; }
function letGo(p) { delete p.reactTo; delete p.flee; p.vital = false; p.keep = false; p.inVehicle = null; p.scriptSpeed = 0; if (p.dead || p.removed) return; p.char.setExpression(0); p.char.root.visible = true; if (p.state === 'script') { p.state = 'walk'; p.loop = null; p.walkSpeed = 1.4; } }
// walk someone to a point, stepping round whatever is in the way. Returns the distance left.
export function go(p, x, z, speed, dt) {
  let dx = x - p.pos.x, dz = z - p.pos.z; const d = hyp(dx, dz); if (p.dead || p.down > 0 || p.stagger > 0) return d;
  if (d < 0.35) { stand(p); return d; }
  if (p.sideT > 0) { p.sideT -= dt; const s = p.sideS, ox = dx; dx = dx * 0.25 - dz * s; dz = dz * 0.25 + ox * s; } else if (p.slow > 0.4 || p.blocked > 0.3) { // go round it on the side that's open
    const G = p.g, q = {}, ux = dx / d, uz = dz / d, free = (s) => { let n = 0; for (const f of [0.3, 1.1]) for (const w of [0.7, 1.4]) { q.x = p.pos.x + ux * f - uz * s * w; q.z = p.pos.z + uz * f + ux * s * w; if (!G.colliders.resolveCircle(q, 0.36, p.pos.y + 1)) n++; } return n; }, a = free(1), b = free(-1);
    p.blocked = p.slow = 0; p.sideT = 0.55 + R() * 0.4; p.sideS = a === b ? -(p.sideS || 1) : a > b ? 1 : -1;
  }
  const x0 = p.pos.x, z0 = p.pos.z; p.move(dt, dx, dz, Math.min(speed, 1 + d * 2)); p.slow = hyp(p.pos.x - x0, p.pos.z - z0) < p.speed * dt * 0.4 ? (p.slow || 0) + dt : 0; p.scriptAnim = speed > 5 ? 'sprint' : speed > 2.4 ? 'run' : 'walk'; p.scriptSpeed = speed; return d;
}
function stand(p, anim = 'idle') { if (p.scriptSpeed > 0) p.char.anim = ''; p.scriptSpeed = 0; p.scriptAnim = anim; }
const turn = (p, q, dt, k = 6) => { p.h += angDiff(p.h, Math.atan2(q.x - p.pos.x, q.z - p.pos.z)) * Math.min(1, dt * k); };
const charm = (g) => g.state.skills.charisma / 100;

// one job, in the shape the mission engine expects
class Job {
  constructor(jobs, kind, o) {
    Object.assign(this, { jobs, g: jobs.g, kind, side: true, who: 'Somebody', pay: 100, id: 'job:' + kind }, o);
    KIND[kind].make?.(this); this.title ||= KIND[kind].title; this.sub ||= `For ${this.who}`; this.pay = Math.round(this.pay / 5) * 5;
  }
  get allowShops() { return !this.g.hud.choosing; }
  *run(c) {
    const g = this.g, P = g.player; Object.assign(this, { c, cast: [], props: [], pals: new Set(), prompt: null, bag: null, hurt: null, speaker: null, held: null });
    if (this.tried) { // a retry puts you back beside whoever gave you the job
      if (!this.giver || this.giver.dead || this.giver.removed || !near(this.giver.pos, this, 12)) { if (this.giver && !this.giver.dead && !this.giver.removed && !this.reg) this.giver.setPos(this.x, this.z, 0); else this.giver = this.reg ? this.jobs.summon(this.reg) : g.peds.spawn(this.look, this.x, this.z); }
      if (P.vehicle) { const q = curbBy(this); P.vehicle.place(q.x, q.z, P.vehicle.h); } else { const q = open(g, this.x + 1.3, this.z + 1.3); P.ped.setPos(q.x, q.z, 0); }
    }
    this.tried = true; hire(this.giver); this.pals.add(this.giver); c.tick(() => this.tick(c.dt));
    yield* KIND[this.kind].run(c, this);
  }
  tick(dt) {
    const g = this.g, P = g.player, s = this.speaker; this.prompt = null;
    for (const p of this.pals) if (p.dead) return this.c.fail(`${p.name || this.who} is dead.`);
    if (this.hurt) return this.c.fail(`You hurt ${this.hurt.name || this.who}.`);
    if (s && !s.dead) { if (near(s.pos, P.pos, 9) && !(s.scriptSpeed > 0) && !s.ride) turn(s, P.pos, dt); if (near(s.pos, P.pos, 4) && !P.vehicle) P.faceTo = s; }
    // the thing you're carrying, whenever your hands are free
    const ch = P.ped.char; if (this.held && this.held !== ch) { this.held.hold(null); this.held = null; }
    if (this.bag && !P.vehicle && P.weapon === 'fists' && !P.gesture) { if (ch.held !== this.bag) ch.hold(this.bag); this.held = ch; }
  }
  // ---- building blocks for the scripts below
  actor(look, at, o = {}) { const p = this.c.ped(look, at.x, at.z, { role: o.role || 'guest', health: o.health || 100, h: o.h }); p.name = o.name; this.cast.push(p); hire(p); if (o.pal) this.pals.add(p); else p.vital = true; return p; }
  carry(kind) { const P = this.g.player; if (!kind) { if (this.held) { this.held.hold(null); this.held = null; if (!P.vehicle) P.setWeapon(P.weapon); } this.bag = null; return; } this.bag = thing(kind); }
  *say(who, name, text, anim, sec = clamp(1.3 + text.length * 0.048, 2, 5.5)) {
    const g = this.g, P = g.player; g.hud.subtitle(`<b>${name}:</b> ${text}`, sec + 0.2);
    if (who) { this.speaker = who; who.char.say(sec); who.sayT = sec; if (!who.ride && !(who.down > 0)) stand(who, anim || 'talk'); } else { P.ped.char.say(sec); if (!P.vehicle && !(P.ped.speed > 0.5)) P.act(anim || 'talk', sec); }
    let t = sec; yield this.c.until(() => (t -= this.c.dt) <= 0 || t < sec - 0.5 && g.input.hit('KeyE') && !this.prompt); g.input.pressed.delete('KeyE'); // E moves the conversation along
    if (who && !who.ride && who.scriptAnim === (anim || 'talk')) stand(who);
  }
  me(text, anim) { return this.say(null, 'You', text, anim); }
  they(text, anim) { return this.say(this.giver, this.who, text, anim); }
  // wait for E with this prompt while test() holds
  *press(label, test) { let hit = false; yield this.c.until(() => { if (!hit && test()) this.prompt = [label, () => { hit = true; }]; return hit; }); }
  // something passes from hand to hand
  *hand(from, to) { const P = this.g.player; if (from) stand(from, 'give'); P.act('give', 0.8); this.g.audio.slap(); yield this.c.wait(0.8); if (from) stand(from); if (to !== undefined) this.carry(to); }
  *back(what) {
    const c = this.c, P = this.g.player; c.obj(`${what} <b>${this.who}</b>.`); c.mark(this.giver.pos.x, this.giver.pos.z); this.speaker = this.giver;
    yield* this.press(`Talk to ${this.who}`, () => near(P.pos, this.giver.pos, 2.8) && !P.vehicle);
  }
  *paid(line, k = 1, o = {}) { yield* this.they(line, 'agree'); yield* this.hand(this.giver); const cash = Math.round(this.pay * k / 5) * 5; this.g.audio.cash(); this.c.reward(cash, o); }
  // they call it in instead of making you walk back
  *call(mine, line) { yield* this.me(mine, 'phone'); this.g.hud.subtitle(`<b>${this.who}:</b> ${line}`, 3.4); this.g.player.act('phone', 3.2); yield this.c.wait(3.2); }
  drop(kind, at) { const o = thing(kind); o.position.set(at.x, heightAt(at.x, at.z) + (kind === 'phone' ? 0.02 : 0.36), at.z); if (kind === 'phone') { o.rotation.x = -Math.PI / 2; } if (kind === 'snuff') o.position.y = heightAt(at.x, at.z) + 0.02; this.g.scene.add(o); this.props.push(o); return o; }
  lift(o) { this.g.scene.remove(o); }
  // on or off the job: everyone goes back to their own life
  over(ok, cash, o) {
    this.carry(null); for (const p of this.props) this.g.scene.remove(p); for (const p of this.cast) { if (p.ride) this.out(p); letGo(p); p.char.hold(null); }
    const gv = this.giver; if (gv && !gv.removed) { letGo(gv); if (this.reg) { if (!gv.dead) this.jobs.settle(this.reg); } else if (!ok && !gv.dead) { gv.state = 'crowd'; gv.home = { x: gv.pos.x, z: gv.pos.z }; gv.roomH = gv.h; gv.idleAnim = 'nervous'; } } // still there for a second try
    this.prompt = null; this.jobs.finished(this, ok, cash, o);
  }
  // ---- someone who comes along: on foot behind you, or in the passenger seat
  out(p) { const g = this.g, V = p.ride, d = g.player.doorPos(V, -1), q = open(g, d.x, d.z, 0.35); p.ride = null; p.inVehicle = null; p.char.root.scale.divideScalar(0.92); p.setPos(q.x, q.z, V.h); stand(p); g.audio.board(0.6, V.x, V.z); this.crumbs = []; }
  follow(p, dt) {
    const g = this.g, P = g.player, V = P.vehicle; if (g.inside || p.dead) return stand(p);
    if (p.ride) {
      const r = p.ride; if (r !== V || r.dead) { this.out(p); return; } const S = P.seat, back = P.following || r.T.bus, x = -S.x, z = S.z - (back ? 0.95 : 0), c = Math.cos(r.h), s = Math.sin(r.h);
      p.pos.set(r.x + c * x + s * z, r.y + S.y - 0.06, r.z - s * x + c * z); p.h = r.h; p.char.root.rotation.y = r.h; p.scriptAnim = 'sit'; p.scriptSpeed = 0; this.away = 0; return;
    }
    const d = hyp(P.pos.x - p.pos.x, P.pos.z - p.pos.z); this.away = d > 55 ? (this.away || 0) + dt : 0; const L = this.crumbs ||= [];
    if (V) {
      if (V.speed < 1.5 && d < 25) {
        if ((V.T.seats ?? 4) < (P.following ? 3 : 2)) { stand(p); if (!this.told) { this.told = true; g.toast(`No room for ${p.name} in this one.`); } return; }
        const at = P.doorPos(V, -1), l = go(p, at.x, at.z, 3.2, dt); this.boardT = (this.boardT || 0) + dt;
        if (l < 0.6 || this.boardT > 6 && l < 5) { p.ride = V; p.inVehicle = V; p.char.root.scale.multiplyScalar(0.92); this.boardT = 0; g.audio.board(0.6, V.x, V.z); }
      } else stand(p, d < 25 ? 'hail' : 'idle'); return;
    }
    this.boardT = 0; const last = L[L.length - 1] || p.pos; if (hyp(P.pos.x - last.x, P.pos.z - last.z) > 1.5) { L.push({ x: P.pos.x, z: P.pos.z }); if (L.length > 60) L.shift(); }
    if (d < 2.2) { L.length = 0; if (p.scriptSpeed > 0) stand(p); turn(p, P.pos, dt, 3); return; }
    if (d < 14 && L.length > 1 && !blocked(g, p.pos.x, p.pos.z, P.pos.x, P.pos.z, 1)) L.splice(0, L.length - 1);
    const t = L[0] || P.pos; if (go(p, t.x, t.z, d > 7 ? 6 : P.ped.speed > 2.5 ? 4.3 : 1.8, dt) < 0.9 && L.length > 1) L.shift();
    if (d > 20 && p.blocked > 0.3 && !g.inView(p.pos.x, 1, p.pos.z, 2) && L.length > 8) { const q = L.splice(0, L.length - 7).pop(); p.setPos(q.x, q.z, p.h); } // stuck round a corner you can't see
  }
  // someone running away along the sidewalks, corner to corner
  runner(p, from) {
    const g = this.g, n = g.graph.list.filter((q) => inTown(q)).sort((a, b) => hyp(a.x - p.pos.x, a.z - p.pos.z) - hyp(b.x - p.pos.x, b.z - p.pos.z)).slice(0, 4), side = (v, a) => Math.sign(v - a) || 1; let node = n.sort((a, b) => hyp(b.x - from.x, b.z - from.z) - hyp(a.x - from.x, a.z - from.z))[0], prev = null, wind = 9;
    const sx = node.x >= 700 ? -1 : node.x <= -600 ? 1 : side(p.pos.x, node.x), sz = node.z >= 800 ? -1 : node.z <= -800 ? 1 : side(p.pos.z, node.z); let to = cornerOf(node, sx, sz), first = Math.abs(p.pos.x - to.x) < Math.abs(p.pos.z - to.z) ? { x: to.x, z: p.pos.z } : { x: p.pos.x, z: to.z }; // onto the sidewalk first
    return (dt) => {
      if (p.dead || p.down > 0 || p.stagger > 0) return; const P = g.player.pos, d = hyp(P.x - p.pos.x, P.z - p.pos.z); wind -= dt; if (wind < -2.6) wind = 8 + R() * 4; // out of breath now and then: that's your chance
      if (first) { if (go(p, first.x, first.z, 4.6, dt) < 1) first = null; return; }
      if (go(p, to.x, to.z, wind < 0 ? 3.9 : d < 22 ? 6 : 4.6, dt) < 1.5) { const e = node.edges.filter((q) => q !== prev && inTown(q, sx, sz)); const w = (q) => hyp(q.x - P.x, q.z - P.z) + R() * 60; prev = node; node = (e.length ? e : node.edges).map((q) => [q, w(q)]).sort((a, b) => b[1] - a[1])[0][0]; to = cornerOf(node, sx, sz); }
    };
  }
  // knock someone down or wear them out. gone: how far is too far
  *chase(p, what, gone = 120) {
    const c = this.c, run = this.runner(p, this.g.player.pos); let caught = false; c.obj(what); c.markFollow(p); p.char.setExpression(1);
    yield c.until(() => {
      if (p.dead) { c.fail('He was supposed to live through that.'); return false; } if (!near(this.g.wpos(), p.pos, gone)) { c.fail('He got away.'); return false; }
      caught = p.down > 0 || p.health < p.maxHealth * 0.55; if (!caught) run(c.dt); return caught;
    });
    if (!this.live()) return; this.spare([p]); if (p.down > 0) p.down = Math.min(p.down, 1.4); c.mark(null); stand(p, 'handsup'); yield c.until(() => !(p.down > 0) && !(p.stagger > 0)); stand(p, 'handsup'); this.speaker = p;
  }
  // they've given up: a punch or two already on its way shouldn't kill them, but keep at it and it does
  spare(list) { this.c.obj('That\'s enough. <b>Ease up</b>.'); for (const p of list) { p.health = Math.max(p.health, 65); this.c.failIf(() => p.dead && this.cast.includes(p), 'That was enough. You didn\'t stop.'); } }
  live() { return this.g.missions.active?.ctx === this.c; }
  // a fist fight that ends when they've had enough
  *brawl(list, msg) {
    const c = this.c, P = this.g.player; c.obj(msg); for (const p of list) { p.vital = false; p.state = 'fight'; p.target = P.ped; p.attackT = 0.5; p.role = 'thug'; delete p.reactTo; } c.markFollow(list[0]);
    yield c.until(() => {
      for (const p of list) { if (p.dead) { c.fail('You were only supposed to scare them.'); return false; } if (p.state !== 'script' && (p.health < p.maxHealth * 0.45 || p.down > 0 && p.health < p.maxHealth * 0.6)) { p.reactTo = noop; p.state = 'script'; stand(p, 'handsup'); } else if (p.state === 'fight') p.target = P.ped; else if (p.state === 'walk') { p.state = 'fight'; p.target = P.ped; } }
      if (!near(this.g.wpos(), this.brawlAt || list[0].pos, 70)) { c.fail('You ran out on them.'); return false; }
      return list.every((p) => p.state === 'script');
    });
    if (!this.live()) return; this.spare(list); for (const p of list) { if (p.down > 0) p.down = Math.min(p.down, 1.2); } yield c.until(() => list.every((p) => !(p.down > 0) && !(p.stagger > 0))); for (const p of list) stand(p, 'handsup'); c.mark(null);
  }
  // send someone packing
  bolt(p) { letGo(p); this.cast = this.cast.filter((q) => q !== p); p.keep = false; p.role = 'civ'; p.state = 'walk'; p.flee(this.g.player.pos); }
}

// ---------------- the kinds of job ----------------
const KIND = {
  deliver: {
    title: 'Hand delivery',
    make(j) { j.item ||= R.pick([['the box of cannoli', 'box'], ['the package', 'box'], ['the gym bag', 'bag'], ['the box of soft pretzels', 'box'], ['the birthday present', 'box']]); j.to ||= placeNear(j.g, j, 170, 480); j.target ||= (() => { const look = j.g.peds.makeLook('civ'); return { look, name: nameFor(look), thanks: R.pick(['Right on time. You\'re a lifesaver.', 'Oh, thank God. I thought it was lost.', 'Look at that, still in one piece.']) }; })(); j.pay = j.fixed || 60 + trip(j, j.to) * 0.22; },
    pitch: (j) => R.pick([[`I'm stuck here and ${j.item[0]} has to be at ${j.to.n}. Like, now.`, `${j.target.name} is waiting on it. Don't shake it, don't open it, don't ask.`], [`My ride never showed. Can you run ${j.item[0]} over to ${j.to.n}?`, `Give it to ${j.target.name}. If it's late, forget the money.`]]),
    *run(c, j) {
      const P = j.g.player, to = open(j.g, j.to.x, j.to.z), r = j.actor(j.target.look, to, { name: j.target.name, pal: true }); stand(r, 'lookout');
      yield* j.hand(j.giver, j.item[1]); c.timer(j.time || secs(P.pos, to), 'You were too late.'); c.obj(`Take ${j.item[0]} to <b>${r.name}</b> at <b>${j.to.n}</b>.${j.onFoot ? '<small>On foot. No cars.</small>' : ''}`); c.mark(to.x, to.z); j.speaker = r;
      if (j.onFoot) c.failIf(() => !!P.vehicle, 'On foot, that was the deal.');
      yield* j.press(`Hand over ${j.item[0]}`, () => near(P.pos, r.pos, 2.6) && !P.vehicle); const left = j.g.missions.timerT; c.timer(null); c.mark(null); yield* j.hand(r, null);
      yield* j.say(r, r.name, j.target.thanks, 'agree'); j.g.audio.cash(); c.reward(j.pay + (left > 30 ? 20 : 0));
    },
  },
  find: {
    title: 'Lost and found',
    make(j) { j.item ||= R.pick([['phone', 'phone', 'It\'s on, so it rings.'], ['work bag', 'bag', 'There\'s a tracker tag in it, so it beeps.'], ['toolbox', 'tools', 'I put a tracker on it. It beeps when you\'re close.']]); j.to ||= placeNear(j.g, j, 90, 330); j.pay = j.fixed || 70 + trip(j, j.to) * 0.2; j.keep ??= !j.reg; },
    pitch: (j) => R.pick([[`I left my ${j.item[0]} somewhere around ${j.to.n} and I can't leave this spot.`, `${j.item[2]} Bring it back and I'll make it worth your while.`], [`You see a ${j.item[0]} by ${j.to.n}? I had it, I sat down, I didn't have it.`, `${j.item[2]} My whole life is on that thing.`]]),
    *run(c, j) {
      const g = j.g, P = g.player, a = R() * 6.283, at = open(g, j.to.x + Math.cos(a) * 9, j.to.z + Math.sin(a) * 9, 0.6), o = j.drop(j.item[1], at), it = `the ${j.item[0]}`; j.lost = at; let beep = 0, lvl = -1;
      c.timer(secs(P.pos, j.to, 3.6) + 70, `Somebody else walked off with ${it}.`); c.mark(j.to.x, j.to.z);
      c.tick(() => { // you find it by ear
        if (!j.lost) return; const d = hyp(P.pos.x - at.x, P.pos.z - at.z), l = d > 30 ? 0 : d > 14 ? 1 : d > 5 ? 2 : 3; beep -= c.dt; if (l && beep <= 0) { beep = 0.5 + d * 0.07; const k = clamp(1 - d / 32, 0.1, 1); g.audio.beep(1480, 0.07, 0.13 * k, 'sine'); g.audio.beep(1480, 0.07, 0.13 * k, 'sine', 0.12); }
        if (l !== lvl) { lvl = l; if (l) c.mark(null); else c.mark(j.to.x, j.to.z); c.obj(l ? `Look for ${it}.<small>${['', 'You can hear it, faintly', 'It\'s getting louder', 'It\'s right here'][l]}</small>` : `Look for ${it} around <b>${j.to.n}</b>.`); }
      });
      yield* j.press(`Pick up ${it}`, () => near(P.pos, at, 1.7) && !P.vehicle); P.act('tinker', 0.8); yield c.wait(0.6); j.lost = null; j.lift(o); if (j.item[1] !== 'phone' && j.item[1] !== 'snuff') j.carry(j.item[1]); c.timer(null);
      if (j.keep) {
        const n = Math.round(j.pay * 0.7 / 5) * 5; c.mark(null); c.obj(`You found ${it}.`); if (yield* c.choose([`Take it back to ${j.who}`, `Keep it and sell it (${fmtMoney(n)})`])) { j.kept = true; g.profile(2); c.reward(n, { big: 'Finders keepers' }); return; }
      }
      yield* j.back(`Bring ${it} back to`); yield* j.hand(j.giver, null); yield* j.paid(j.thanks || R.pick(['You actually came back. Faith in this city, restored.', 'Oh my God. Here, take this. Don\'t argue.', 'That\'s it! That\'s the one. You\'re good people.']));
    },
  },
  thief: {
    title: 'Stop, thief',
    make(j) { j.item ||= R.pick([['bag', 'bag'], ['work bag', 'bag'], ['toolbox', 'tools']]); j.pay = j.fixed || R.range(110, 160); },
    pitch: (j) => R.pick([[`That guy just took my ${j.item[0]}! Right out of my hand!`, 'He\'s still around the corner. I can\'t run, I got a bad knee.'], [`Some punk grabbed my ${j.item[0]} and he's just walking around with it like it's his.`, 'Rent money\'s in there. Please.']]),
    *run(c, j) {
      const g = j.g, P = g.player, t = j.actor({ female: false, body: 'Male_Adult_18', tintShirt: null, ...j.foe }, hidden(g, j.giver.pos, 18, 34), { name: 'Thief', role: 'thief', health: 75 }); t.char.hold(thing(j.item[1])); stand(j.giver, 'point'); c.markFollow(t); c.obj('Go after the <b>thief</b>.');
      let wait = 0; yield c.until(() => (wait += c.dt) > 2.5 || near(P.pos, t.pos, 12)); g.hud.subtitle('<b>Thief:</b> Nope, nope, nope!', 1.8); stand(j.giver, 'nervous');
      yield* j.chase(t, `Catch the <b>thief</b> and get the ${j.item[0]} back.`); if (!j.live()) return;
      yield* j.say(t, 'Thief', R.pick(['Alright! Alright. Take it, it\'s heavy anyway.', 'Chill, chill! I was gonna give it back!', 'Man, who runs like that? Take it.']), 'handsup'); c.obj(`Take the ${j.item[0]} <b>back</b>.`); c.markFollow(t);
      yield* j.press(`Take the ${j.item[0]}`, () => near(P.pos, t.pos, 2.6) && !P.vehicle); t.char.hold(null); yield* j.hand(t, j.item[1]); j.bolt(t);
      yield* j.back(`Bring the ${j.item[0]} back to`); yield* j.hand(j.giver, null); yield* j.paid(j.thanks || R.pick(['You ran him down? In those shoes? Here.', 'Bless you, hon. Everything\'s still in there.', 'I owe you. Well, I owed you. Here.']));
    },
  },
  bother: {
    title: 'A little space',
    make(j) { j.foe ||= R.pick([{ n: 'the guy following', line: 'Come on, five minutes. Why you walkin\' away?', back: 'I\'m just talkin\'. It\'s a free sidewalk.' }, { n: 'the loudmouth', line: 'I know you got my money. Everybody knows it!', back: 'This ain\'t your business, chief.' }]); j.pay = j.fixed || R.range(90, 140); },
    pitch: (j) => j.lines || R.pick([['There\'s this guy, he\'s been on me since the El. He\'s coming back, I know it.', 'Just stand here and be big. I\'ll pay you.'], ['See him? No, don\'t look. He won\'t leave me alone.', 'Get him to back off. I don\'t care how, just don\'t kill nobody.']]),
    *run(c, j) {
      const g = j.g, P = g.player, gv = j.giver, f = j.actor({ female: false, body: 'Male_Adult_17', tough: true, build: 1.06, ...j.foe.look }, hidden(g, gv.pos, 16, 30), { name: 'Him', role: 'thug', health: 90 }); j.brawlAt = { x: gv.pos.x, z: gv.pos.z }; j.speaker = null; stand(gv, 'nervous'); gv.char.setExpression(1);
      c.obj(`Stay close to <b>${j.who}</b>. He's coming.`); c.failIf(() => !near(g.wpos(), gv.pos, 45), `You left ${j.who} alone with him.`); c.markFollow(f); let t = 0;
      yield c.until(() => { t += c.dt; turn(gv, f.pos, c.dt, 3); return go(f, gv.pos.x, gv.pos.z, 2.2, c.dt) < 1.9 || t > 25; }); if (t > 25) { const q = open(g, gv.pos.x + 1.6, gv.pos.z); f.setPos(q.x, q.z, 0); }
      stand(f, 'argue'); f.char.setExpression(3); f.char.say(3); g.hud.subtitle(`<b>Him:</b> ${j.foe.line}`, 3); c.obj('Step in <b>between them</b>.'); c.timer(25, `You let him get to ${j.who}.`);
      c.tick(() => { if (!j.speaker && f.scriptAnim === 'argue') turn(f, gv.pos, c.dt); }); yield c.until(() => near(P.pos, f.pos, 2.6) && !P.vehicle); c.timer(null); c.mark(null); j.speaker = f; yield* j.say(f, 'Him', j.foe.back, 'argue');
      c.obj('Get him to <b>leave</b>.'); const pick = yield* c.choose(['Scare him off', 'Talk him down', 'Swing first']), armed = P.weapon !== 'fists', odds = pick === 0 ? 0.35 + g.state.skills.strength / 200 + (armed ? 0.4 : 0) : pick === 1 ? 0.4 + charm(g) * 0.6 : 0;
      if (pick === 0) { yield* j.me('Take a walk. Last time I say it nice.', 'point'); if (armed) g.crime('threat', 1, f.pos.x, f.pos.z); } else if (pick === 1) yield* j.me('Hey, big man. Bad day? Go have it somewhere else, yeah? No harm done.', 'calm');
      if (R() < odds) { yield* j.say(f, 'Him', pick ? 'Yeah. Yeah, alright. Sorry. It\'s been a week.' : 'Okay! Okay. Jeez. I\'m walkin\'.', pick ? 'agree' : 'handsup'); g.skill(pick ? 'charisma' : 'strength', 4); }
      else { if (pick < 2) yield* j.say(f, 'Him', 'Oh, you\'re the hero? Come on then!', 'argue'); yield* j.brawl([f], 'Put him <b>down</b>, but keep him breathing.'); if (!j.live()) return; yield* j.say(f, 'Him', 'Enough! Enough. I\'m gone.', 'handsup'); }
      j.bolt(f); gv.char.setExpression(2); yield* j.back('Check on'); yield* j.paid(j.thanks || R.pick(['Look at him go. You do birthdays?', 'First quiet I\'ve had all day. Here, you earned it.', 'Thank you. Really. Get yourself a steak.']));
    },
  },
  escort: {
    title: 'Safe passage',
    make(j) { j.to ||= placeNear(j.g, j, 160, 420); j.pay = j.fixed || 80 + trip(j, j.to) * 0.25; j.chat ||= R.pick([['You from around here? You walk like you\'re from around here.', 'My mom says never take rides from strangers. My mom also drives like a lunatic.'], ['They keep saying this neighborhood\'s changing. The rats didn\'t hear about it.', 'You ever actually been up the Art Museum steps? Me neither.'], ['I moved here for the rent. That was a good joke, right?', 'If we pass a water ice stand, we\'re stopping. Kidding. Mostly.']]); },
    pitch: (j) => R.pick([[`I gotta get to ${j.to.n} and I don't want to walk it alone.`, 'Walk me, drive me, I don\'t care. Just don\'t ditch me.'], [`My phone's dead and I'm late. Can you get me to ${j.to.n}?`, 'You look like you know the streets. I got cash.']]),
    *run(c, j) {
      const g = j.g, P = g.player; let p = j.giver; if (j.guest) { p = j.actor(j.guest.look, hidden(g, j.giver.pos, 14, 26), { name: j.guest.name, pal: true }); c.obj(`Meet <b>${p.name}</b>.`); c.markFollow(p); let t = 0; yield c.until(() => { t += c.dt; return go(p, P.pos.x, P.pos.z, 1.9, c.dt) < 3 && !P.vehicle || t > 20; }); yield* j.say(p, p.name, j.guest.hi); } else p.name = j.who;
      const to = open(g, j.to.x, j.to.z), name = p.name; j.speaker = null; j.crumbs = []; j.away = 0; let warn = false, said = 0, moved = 0, ox = P.pos.x, oz = P.pos.z, V = null, hp = 0, lost = 0; // lost: how much of the car you broke with them in it
      c.obj(`Get <b>${name}</b> to <b>${j.to.n}</b>.<small>Walk, or bring a car round</small>`); c.mark(to.x, to.z);
      c.tick(() => { if (p.ride) { if (V === p.ride) lost += Math.max(0, hp - V.health) / V.maxHealth; V = p.ride; hp = V.health; } if (!j.done) j.follow(p, c.dt); if (j.away > 3 && !warn) { warn = true; g.toast(`<b>${name}</b> can't keep up. Wait for them.`); } if (!j.away) warn = false; const m = hyp(P.pos.x - ox, P.pos.z - oz); if (m < 40) moved += m; ox = P.pos.x; oz = P.pos.z; if (said < j.chat.length && moved > 70 + said * 130 && near(P.pos, p.pos, 6)) { g.hud.subtitle(`<b>${name}:</b> ${j.chat[said++]}`, 4.2); p.char.say(3.4); } });
      c.failIf(() => j.away > 12, `You left ${name} behind.`);
      yield c.until(() => near(P.pos, to, 11) && near(p.pos, P.pos, 14) && (!P.vehicle || P.vehicle.speed < 1)); j.done = true; if (p.ride) j.out(p); c.mark(null); c.obj(''); yield c.wait(0.4);
      if (!P.vehicle) j.speaker = p; const good = lost < 0.2; yield* j.say(p, name, j.guest?.bye || (good ? R.pick(['This is me. You\'re alright, you know that?', 'Door to door. Better than the bus.']) : 'I\'m alive. I\'m going to go lie down on something that doesn\'t move.'), good ? 'agree' : 'nervous'); if (!P.vehicle && near(P.pos, p.pos, 4)) yield* j.hand(p); g.audio.cash(); c.reward(Math.round(j.pay * (good ? 1 : 0.6))); j.done = false;
    },
  },
  debt: {
    title: 'Money owed',
    make(j) { j.to ||= placeNear(j.g, j, 120, 400); j.owed ||= R.int(6, 16) * 50; j.debtor ||= { name: R.pick(['Fat Pete', 'Lenny', 'Cousin Ray', 'Slim', 'Eddie Spaghetti']), line: 'Who sent you? Look, it\'s a cash flow thing.' }; j.pay = j.fixed || j.owed * 0.35; },
    pitch: (j) => R.pick([[`${j.debtor.name} owes me ${fmtMoney(j.owed)} and he stopped picking up.`, `He hangs around ${j.to.n}. Get it back and you keep a third.`], [`I lent ${j.debtor.name} ${fmtMoney(j.owed)}. For his mother, he says. I know his mother.`, `He's at ${j.to.n}. Sweet-talk him, scare him, I don't care.`]]),
    *run(c, j) {
      const g = j.g, P = g.player, to = open(g, j.to.x, j.to.z), nm = j.debtor.name, d = j.actor({ female: false, body: 'Male_Adult_09', ...j.debtor.look }, to, { name: nm, role: 'thug', health: 85 }); stand(d, 'text'); let got = 0;
      c.failIf(() => d.dead && !got, 'Dead men don\'t pay.'); c.obj(`Find <b>${nm}</b> at <b>${j.to.n}</b>.`); c.mark(to.x, to.z); yield* j.press(`Talk to ${nm}`, () => near(P.pos, d.pos, 2.8) && !P.vehicle); c.mark(null); yield* j.say(d, nm, j.debtor.line, 'shrug');
      c.obj(`Collect <b>${fmtMoney(j.owed)}</b> from ${nm}.`); let how = yield* c.choose(['Threaten him', 'Talk it out', `Cover it yourself (${fmtMoney(j.owed)})`]);
      if (how === 2 && g.state.cash < j.owed) { yield* j.me('I\'d cover you myself, but look at me.', 'shrug'); how = 1; }
      if (how === 2) { g.state.cash -= j.owed; got = j.owed; g.skill('charisma', 6); g.profile(-2); yield* j.me('Forget it. I got this one. Get yourself straight.', 'calm'); yield* j.say(d, nm, 'You serious? Nobody ever... thank you. For real.', 'agree'); }
      else if (how === 1) {
        yield* j.me('Nobody wants a scene. Pay what you owe and it never happened.', 'calm'); g.skill('charisma', 4);
        if (R() < 0.42 + charm(g) * 0.6) { yield* j.say(d, nm, 'You know what? You asked nice. Most don\'t.', 'agree'); got = j.owed; }
        else { yield* j.say(d, nm, 'I got half. Half is what I got.', 'shrug'); if ((yield* c.choose(['Take the half', 'All of it. Now'])) === 0) got = Math.round(j.owed / 2); else how = 0; }
      }
      if (!got) {
        const armed = P.weapon !== 'fists'; yield* j.me(armed ? 'You see what I\'m holding? Then count fast.' : 'You can pay me, or you can pay a dentist.', 'point'); g.crime('threat', armed ? 1 : 0, d.pos.x, d.pos.z); const r = R() - (armed ? 0.3 : 0) - g.state.skills.strength / 300;
        if (r < 0.35) yield* j.say(d, nm, 'Okay, okay! It\'s all here. I was just about to call him.', 'handsup');
        else if (r < 0.7) { yield* j.say(d, nm, 'You wanna play dentist? Let\'s go!', 'argue'); yield* j.brawl([d], `Beat the money out of <b>${nm}</b>.`); if (!j.live()) return; yield* j.say(d, nm, 'Alright! Take it! My tooth...', 'handsup'); }
        else { g.hud.subtitle(`<b>${nm}:</b> Tell him he can whistle for it!`, 2); yield* j.chase(d, `Run <b>${nm}</b> down.`); if (!j.live()) return; yield* j.say(d, nm, 'I quit smoking for this? Here. Take it.', 'handsup'); }
        got = j.owed;
      }
      if (how !== 2) yield* j.hand(d); else yield c.wait(0.3); g.audio.cash(); j.bolt(d); g.toast(`You're holding <b>${fmtMoney(got)}</b> of ${j.who}'s money.`); yield* j.back('Bring the money to');
      yield* j.hand(j.giver); yield* j.paid(got < j.owed ? 'Half. Well, half is more than I had this morning.' : j.thanks || R.pick(['All of it? Look at you. Here\'s your cut.', 'I knew you had an honest face. Sort of.']), got / j.owed);
    },
  },
  tail: {
    title: 'Eyes on him',
    make(j) {
      const g = j.g; j.mark ||= { n: R.pick(['my husband', 'my business partner', 'my landlord']), end: ['Tell me again about the second set of books.', 'So he is up to something.'] };
      const sx = R() < 0.5 ? 1 : -1, sz = R() < 0.5 ? 1 : -1, L = g.graph.list.filter((n) => { const d = trip(n, j); return inTown(n, sx, sz) && d > 90 && d < 330 && Math.abs(n.x) + Math.abs(n.z) > 150; }), a = R.pick(L.length ? L : g.graph.list.filter((n) => inTown(n, sx, sz))); let n = a, prev = null; j.path = [cornerOf(a, sx, sz)];
      for (let k = 0; k < 2; k++) { const e = n.edges.filter((q) => q !== prev && inTown(q, sx, sz)); if (!e.length) break; const q = R.pick(e); prev = n; n = q; j.path.push(cornerOf(n, sx, sz)); } j.to = j.path[0]; j.pay = j.fixed || R.range(130, 180);
    },
    pitch: (j) => R.pick([[`I need to know where ${j.mark.n} goes in the afternoon. He's by ${j.to.n}, red shirt.`, 'Hang back. If he sees you, I\'m the one who hears about it.'], [`You any good at not being noticed? It's ${j.mark.n}. He's lying to me about something.`, `Red shirt, ${j.to.n}. Follow him, tell me who he meets.`]]),
    *run(c, j) {
      const g = j.g, P = g.player, end = j.path[j.path.length - 1], start = open(g, j.to.x, j.to.z), t = j.actor({ female: false, body: 'Male_Adult_07', tintShirt: '#b3221c', ...j.mark.look }, start, { name: 'Him', role: 'guest' }); stand(t, 'text'); const at = open(g, end.x + 1.4, end.z + 1.2), pal = j.actor({ female: false, body: 'Male_Adult_04' }, at, { name: 'Stranger', role: 'guest' }); stand(pal, 'lookout');
      const hit = () => t.dead || t.down > 0 || t.health < t.maxHealth || pal.dead || pal.health < pal.maxHealth; c.failIf(hit, 'You were supposed to watch, not touch.');
      c.obj(`Find the man in the <b>red shirt</b> at <b>${j.to.n}</b>.`); c.mark(t.pos.x, t.pos.z); yield c.until(() => near(P.pos, t.pos, 34));
      c.obj('Follow him. <b>Stay back</b> and out of sight when he turns round.'); c.markFollow(t); let i = 1, look = 7, lost = 0, hot = false; j.sus = 0;
      yield c.until(() => {
        const dt = c.dt, d = hyp(P.pos.x - t.pos.x, P.pos.z - t.pos.z), clear = !blocked(g, t.pos.x, t.pos.z, P.pos.x, P.pos.z, 3), ahead = ((P.pos.x - t.pos.x) * Math.sin(t.h) + (P.pos.z - t.pos.z) * Math.cos(t.h)) / (d || 1); look -= dt;
        if (look < 0 && look > -2.4) { stand(t, 'lookout'); const q = j.path[Math.max(0, i - 1)]; turn(t, q, dt, 5); } else { if (look < 0) look = 8 + R() * 6; const q = j.path[i]; if (go(t, q.x, q.z, 1.7, dt) < 1) i++; }
        const seen = clear && ahead > 0.2 && d < 34, moving = P.vehicle ? P.vehicle.speed > 1 : P.ped.speed > 0.6; let up = -0.07; if (d < 7) up = 0.4; else if (seen) up = look < 0 ? (moving ? 0.42 : 0.16) : d < 16 ? 0.2 : 0.03; else if (P.vehicle && d < 16) up = 0.12; j.sus = clamp(j.sus + up * dt, 0, 1); g.hud.meter(true, j.sus, [0, 0.7]);
        if (j.sus > 0.65 !== hot) { hot = j.sus > 0.65; c.obj(hot ? 'He\'s getting nervous. <b>Back off</b>.' : 'Follow him. <b>Stay back</b> and out of sight when he turns round.'); }
        lost = d > 62 ? lost + dt : 0; if (j.sus >= 1) { g.hud.meter(false); t.char.setExpression(3); c.fail('He made you.'); return false; } if (lost > 7) { g.hud.meter(false); c.fail('You lost him.'); return false; } return i >= j.path.length;
      });
      if (!j.live()) return; g.hud.meter(false); stand(t, 'talk'); stand(pal, 'listen'); c.tick(() => { turn(t, pal.pos, c.dt); turn(pal, t.pos, c.dt); }); c.obj('Watch who he <b>meets</b>.'); t.char.say(3); g.hud.subtitle(`<b>Him:</b> ${j.mark.end[0]}`, 3.4); yield c.wait(3.4); stand(t, 'give'); yield c.wait(1); stand(t);
      c.mark(null); c.obj(`Get out of earshot and <b>call ${j.who}</b>.`); yield* j.press(`Call ${j.who}`, () => !near(P.pos, t.pos, 9) && !P.vehicle); yield* j.call('Saw the whole thing. He met a guy, money changed hands.', j.mark.end[1]); g.audio.cash(); g.skill('stealth', 4); c.reward(j.pay);
    },
  },
  photo: {
    title: 'Picture day',
    make(j) { j.shot ||= R.pick(LANDMARKS.filter((l) => { const d = trip(l.from, j); return d > 80 && d < 700; }).concat(R.pick(LANDMARKS))); j.to = j.shot.from; j.pay = j.fixed || 60 + trip(j, j.to) * 0.15; },
    pitch: (j) => R.pick([[`I sold a magazine a picture of ${j.shot.n} and I can't be in two places.`, 'Go get it before the light goes. Your phone\'s fine, nobody can tell anymore.'], [`My sister in Pittsburgh doesn't believe ${j.shot.n} is worth seeing. Pittsburgh.`, 'Get me one good shot. Whole thing in the frame, no thumb.']]),
    *run(c, j) {
      const g = j.g, P = g.player, s = j.shot, at = open(g, s.from.x, s.from.z), aim = (x, z, yaw) => { const dx = s.x - x, dz = s.z - z, l = hyp(dx, dz) || 1; return (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / l; }, ready = () => near(P.pos, at, 14) && !P.vehicle; let cam = g.photoCam, facing = null, snap = false;
      c.timer(j.time || secs(P.pos, at) + 40, 'You lost the light.'); c.obj(`Go to <b>${s.from.n}</b> for the picture of ${s.n}.`); c.mark(at.x, at.z);
      yield c.until(() => {
        const r = ready(), f = r && aim(P.pos.x, P.pos.z, g.camRig.yaw) > 0.86; if (r ? f !== facing : facing !== null) { facing = r ? f : null; if (r) c.mark(null); else c.mark(at.x, at.z); c.obj(!r ? `Go to <b>${s.from.n}</b> for the picture of ${s.n}.` : f ? `Take the <b>picture</b>.<small>Or press P and frame it yourself</small>` : `Turn toward <b>${s.n}</b>.`); }
        if (f && !P.gesture?.lock) j.prompt = [`Take a picture of ${s.n}`, () => P.act('photo', 1.9, { lock: true, hit: 1.2, onHit: () => { snap = true; } })];
        if (g.photoCam !== cam) { cam = g.photoCam; if (near(P.pos, at, 60) && aim(cam.x, cam.z, cam.yaw) > 0.9) snap = true; else g.toast(`That one missed ${s.n}.`); } return snap;
      });
      g.audio.beep(2400, 0.02, 0.12, 'square'); g.audio.beep(1500, 0.03, 0.12, 'square', 0.06); c.timer(null); c.mark(null); c.obj(`Send it to <b>${j.who}</b>.`); g.toast(`Got it: <b>${s.n}</b>.`); yield c.wait(0.8); g.feed('@' + j.who.toLowerCase().replace(/\W/g, '') + '_215', `${cap(s.n)}, today. Photo by a friend.`);
      yield* j.call('It\'s in your messages. Tell me that\'s not art.', j.thanks || R.pick(['Oh, that\'s good. That\'s really good. Money\'s on its way.', 'No thumb! I\'m proud of you. Sending it now.'])); g.audio.cash(); c.reward(j.pay);
    },
  },
  car: {
    title: 'Bring it home',
    make(j) { j.type ||= R.pick(['sedan', 'compact', 'suv', 'pickup']); j.why ||= R.pick(['I got a double shift and it\'s on a street-cleaning block.', 'I left it after the Birds game. I was in no shape.']); j.pay = j.fixed || 170; },
    pitch: (j) => [`My ${j.word || { sedan: 'old sedan', compact: 'hatchback', suv: 'SUV', pickup: 'pickup' }[j.type]} is parked a few blocks over. ${j.why}`, R.pick(['Go get it for me. Not a scratch, I\'m still paying it off.', 'Bring it here in one piece and there\'s money in it.'])],
    *run(c, j) {
      const g = j.g, P = g.player; yield* j.hand(j.giver); let s = null; for (let k = 0; k < 30 && !s; k++) s = g.traffic.curbSpot(j.x, j.z, 120, 330); if (!s) { const q = curbBy(placeNear(g, j, 150, 400)); s = { ...q, h: 0 }; }
      const v = c.car(j.type, s.x, s.z, s.h, { free: true, color: j.paint }), end = curbBy(j), full = v.maxHealth; let mode = 0;
      c.failIf(() => v.dead || v.sunk, 'The car is a total loss.'); c.failIf(() => v.health < full * 0.6, `${j.who} said not a scratch.`);
      yield c.until(() => { const m = P.vehicle === v ? 2 : 1; if (m !== mode) { mode = m; if (m === 2) { c.mark(end.x, end.z); c.obj(`Bring the ${v.T.name} back to <b>${j.who}</b>.<small>Not a scratch</small>`); } else { c.mark(v.x, v.z); c.obj(`Pick up <b>${j.who}'s ${v.T.name}</b>.`); } } return m === 2 && near(v, end, 9) && v.speed < 1; });
      const q = v.health / full; P.exit(true); v.missionCar = null; v.locked = true; v.owned = false; if (P.lastCarId === v.id) P.lastCarId = null; yield* j.back('Give the keys to'); yield* j.hand(j.giver);
      yield* j.paid(q > 0.97 ? j.thanks || R.pick(['Not a mark on it. Who taught you to drive, a saint?', 'Look at her. Better than I left her.']) : 'I see that ding. We both see that ding. Here, minus the ding.', q > 0.97 ? 1.15 : 0.55 + q * 0.4);
    },
  },
  flyers: {
    title: 'Paper route',
    make(j) { j.what ||= R.pick(['my open mic', 'my cousin\'s barbershop', 'the block party', 'my band']); j.n ||= 5; j.pay = j.fixed || R.range(80, 110); },
    pitch: (j) => R.pick([[`I got ${j.n} flyers left for ${j.what} and no feet left.`, 'Hand them to people. Real people, not trash cans. I check.'], [`Nobody takes a flyer off me. You got a better face. It's for ${j.what}.`, `${j.n} of them, into actual hands. Quick, before the crowd thins out.`]]),
    *run(c, j) {
      const g = j.g, P = g.player, ch = charm(g); let n = 0; const given = new Set(); j.slugged = false; c.failIf(() => j.slugged, 'You don\'t hit the audience.'); yield* j.hand(j.giver); c.timer(j.time || 170, 'The crowd thinned out.');
      const show = () => c.obj(`Hand out flyers: <b>${n} of ${j.n}</b>.<small>Walk up to people on the street</small>`); show(); c.mark(null);
      const lines = [['Sure, hon.', 'Free? I\'ll take it.', 'Oh, I know that place.', 'Alright, alright, gimme.'], ['I\'m good.', 'Do I look like I read?', 'Nah, man.', 'You people are everywhere.']];
      yield c.until(() => {
        if (!P.vehicle && !P.gesture && !g.inside) {
          const p = g.peds.nearest(P.pos.x, P.pos.z, 2.3, (q) => !q.dead && !given.has(q) && !q.bench && (q.state === 'walk' || q.state === 'crowd') && (q.role === 'civ' || q.role === 'tourist') && !(q.down > 0));
          if (p) { P.faceTo = p; j.prompt = ['Offer a flyer', () => {
            given.add(p); const yes = R() < 0.68 + ch * 0.3 || given.size - n > 3; p.prevState = p.state; p.state = 'talk'; p.talkAnim = 'listen'; p.t = 2.6; P.act('give', 0.9, { prop: thing('paper') });
            p.nextTalk = { t: 0.55, anim: yes ? 'give' : 'shrug', mood: yes ? 2 : 0, go: () => { if (!j.live()) return; g.hud.subtitle(`<b>${p.look.female ? 'Woman' : 'Man'}:</b> ${R.pick(lines[yes ? 0 : 1])}`, 2); p.char.say(1); if (yes) { n++; g.audio.ui(); g.skill('charisma', 0.6); show(); } } };
          }]; }
        }
        return n >= j.n;
      });
      c.timer(null); yield* j.back('Tell'); yield* j.paid(j.thanks || R.pick(['All of them? To people? I could kiss you. I won\'t.', 'See, it\'s the face. I told you.']));
    },
  },
};
const KINDS = Object.keys(KIND);
const LABEL = { deliver: 'Deliveries', find: 'Things found', thief: 'Thieves caught', bother: 'Creeps sent home', escort: 'People walked home', debt: 'Debts collected', tail: 'People followed', photo: 'Pictures taken', car: 'Cars brought back', flyers: 'Flyers handed out' };

// ---------------- the regulars ----------------
// Each one stands in the same place, has three jobs in a row and remembers you.
const REG = [
  {
    id: 'rosa', name: 'Rosa', letter: 'R', x: 159, z: -13.6, h: 0, what: 'the pastry lady', where: 'Reading Terminal', look: { female: true, body: 'Female_Adult_08', seed: 11, hat: 'paper', tintShirt: '#efeae0', tintPants: '#3a3a3a', height: 0.97 }, idle: 'idle',
    hint: 'A pastry lady outside Reading Terminal is short a driver.', hi: ['Rosa. Third stall, best cannoli in the building, don\'t let stall nine tell you different.'], again: ['There he is. You eat today? You look like you didn\'t eat.', 'My brother says you\'re polite. He doesn\'t say that about me.', 'Hey, hon. One more thing and I swear I\'m done asking.'],
    jobs: [
      ['deliver', { title: 'Cream don\'t wait', item: ['the cannoli', 'box'], to: { n: 'Logan Circle', x: -290.5, z: -309.5 }, target: { name: 'Vince', look: { female: false, body: 'Male_Adult_17', tintShirt: '#1f2b4a' }, thanks: 'She sent cannoli? What did she break?' }, fixed: 140 }, ['My brother Vince is at Logan Circle, it\'s his birthday, and he thinks I forgot.', 'I did forget. Get these to him before the cream turns.']],
      ['car', { title: 'The van', type: 'van', word: 'van', paint: '#efeae0', fixed: 200, thanks: 'Still smells like flour. Beautiful. I could cry.' }, ['My nephew parked my van God knows where and took the trolley home. The trolley!', 'Bring it back. That van is older than him and it works harder.']],
      ['debt', { title: 'Four months of rolls', owed: 900, to: { n: "Penn's Landing", x: 716, z: -50 }, debtor: { name: 'Big Lou', line: 'Rosa sent you? I love Rosa. Rolls were a little dry, though.', look: { build: 1.12, tintShirt: '#8a2f2f' } }, fixed: 300, thanks: 'Every dollar. I\'m putting your picture up by the register.' }, ['Big Lou, the steak cart by Penn\'s Landing. Four months of my rolls, never paid.', 'He says they were dry. Dry! Go get my nine hundred.']],
    ],
    cash: 500, prize: 'Rosa feeds you for free from now on', bye: 'You don\'t pay here anymore. You\'re hungry, you come see Rosa. That\'s it. That\'s the deal.', friend: ['Sit. Eat. You\'re too thin to be doing what you do.', 'There\'s my guy. I saved you the end piece.'],
  },
  {
    id: 'malik', name: 'Malik', letter: 'M', x: 243, z: -722, h: 0, what: 'the student', where: 'Temple', look: { female: false, body: 'Male_Adult_08', seed: 23, tintShirt: '#9d2235' }, idle: 'text',
    hint: 'A student by the Temple Bell Tower looks like he lost something.', hi: ['Malik. Fifth-year senior. Don\'t say it, my mom already says it.'], again: ['Yo, you\'re back. Good. I have a new problem.', 'My man. The paper\'s due at midnight. Every paper is due at midnight.', 'Okay, this one\'s weird. You\'re gonna like it.'],
    jobs: [
      ['find', { title: 'Four hundred pages', item: ['thesis bag', 'bag', 'There\'s a tag in it, it beeps.'], to: { n: 'Broad and Girard', x: 13.5, z: -690.5 }, fixed: 130, thanks: 'It\'s all here. Even the bad chapter. Especially the bad chapter.' }, ['My thesis is in a bag. The bag is by Broad and Girard. I am here. You see the issue.', 'There\'s no backup. Don\'t make that face, I know.']],
      ['photo', { title: 'Curse of Billy Penn', shot: LANDMARKS[0], fixed: 150, thanks: 'You can see the hat and everything. That\'s an A. That\'s at least a B.' }, ['Paper\'s on the curse. Nothing taller than Billy Penn\'s hat, or no team wins, ever.', 'I need a photo of City Hall from South Broad. Get the hat in it.']],
      ['tail', { title: 'Peer review', mark: { n: 'the guy selling my old papers', end: ['Same price as last time. The one on Ben Franklin got me a B plus.', 'He\'s selling the Franklin one? That was my best one!'], look: { body: 'Male_Adult_10' } }, fixed: 220 }, ['Somebody\'s selling my old papers. I think I know the guy. Red shirt, always looking over his shoulder.', 'Follow him, see who\'s buying. Don\'t get close, he\'s jumpy.']],
    ],
    cash: 250, prize: 'New outfit: cherry Temple hoodie', suit: 'temple', bye: 'I passed. I\'m walking in May. Here, take my hoodie, cherry and white. You\'re basically an alum now.', friend: ['Graduate school, man. They got me again.', 'Looking good in the cherry. Told you.'],
  },
  {
    id: 'frankie', name: 'Frankie', letter: 'F', x: 318, z: 509.6, h: Math.PI, what: 'the Mummer', where: 'South Street', look: { female: false, body: 'Male_Adult_14', seed: 31, tintShirt: '#e0b43a', tintPants: '#5b3a8c' }, hat: 'plumes', idle: 'dance',
    hint: 'A Mummer in full feathers is having a bad day on South Street.', hi: ['Frankie Feathers. South Philly String Band, first banjo. January first is Christmas, far as I\'m concerned.'], again: ['Oh, here comes the cavalry! Gimme a strut. No? Fine.', 'The guys are still talking about you. Mostly nice things.', 'Listen. This is a big one. This is the Captain.'],
    jobs: [
      ['thief', { title: 'Oh, dem golden strings', item: ['banjo', 'banjo'], fixed: 170, thanks: 'Not a string popped. Hear that? That\'s an angel, that sound.' }, ['I put my banjo down for one second to fix a plume. One second!', 'He\'s right around the corner with it. My grandfather strutted with that banjo!']],
      ['flyers', { title: 'Fill the hall', what: 'the string band benefit', n: 6, time: 190, fixed: 150, thanks: 'Six! We never got six before. We\'re gonna need more chairs.' }, ['Benefit night for the band. New sequins cost more than my car.', 'Six flyers, six people. You\'d think in this getup I could do it myself. They run.']],
      ['escort', { title: 'The Captain', to: { n: '2nd and Washington', x: 590.5, z: 690.5 }, guest: { name: 'Uncle Dom', hi: 'I\'m eighty-one, I got two new knees and I\'m walking to practice. You coming or what?', bye: 'Second Street. Smell that? That\'s beer and glue. That\'s home.', look: { female: false, body: 'Male_Adult_03', tintShirt: '#5b3a8c', height: 0.97 } }, chat: ['Fifty-eight parades. Rain, snow, one time a horse got loose.', 'Frankie\'s a good boy. Can\'t play for nothing. Don\'t tell him.'], fixed: 260 }, ['Uncle Dom, he\'s our captain. Fifty-eight parades. He won\'t take a cab, he says cabs are for Center City.', 'Get him down to the clubhouse on 2nd Street. If he falls, we don\'t march.']],
    ],
    cash: 300, prize: 'New outfit: Mummer gold', suit: 'mummer', bye: 'The Captain voted. We all voted. You\'re an honorary, and an honorary gets the gold. Wear it loud.', friend: ['There\'s my honorary! Strut for me. One time. Come on.', 'New Year\'s Day, seven in the morning, Broad Street. You\'re carrying the banner.'],
  },
  {
    id: 'ben', name: 'Barnaby', letter: 'B', x: 462, z: 133, h: Math.PI, what: 'the tour guide', where: 'Independence Hall', look: { female: false, cast: 'suit', seed: 43, hat: 'tricorne', tintShirt: '#4a2430', tintPants: '#d9d0bc' }, idle: 'yell',
    hint: 'A tour guide in a tricorne is losing his patience at Independence Hall.', hi: ['Barnaby. Colonial tours, twice daily. No, I am not Ben Franklin. There are nine Bens on this block.'], again: ['Good morrow. Sorry. It sticks.', 'My favorite patriot. I have another grievance.', 'Shut the door. There\'s no door. Come closer, then.'],
    jobs: [
      ['bother', { title: 'Heckler', foe: { line: 'Do the wooden teeth! Do the teeth, wig boy!', back: 'What, you his bodyguard? It\'s a guy in tights!', look: { body: 'Male_Adult_06', tintShirt: '#2f4a2c' } }, fixed: 140, thanks: 'Huzzah. I mean it, too. Usually I\'m contractually obligated.' }, ['A heckler. Every tour, same man, same sandwich. He ruins the Declaration.', 'He\'ll be along any second. Persuade him. The Founders would have used tar.']],
      ['find', { title: 'A pinch of history', item: ['snuffbox', 'snuff', 'I put a tracker in it. 1776 meets 2016.'], to: { n: 'Independence Mall', x: 450, z: 34 }, fixed: 150, thanks: 'My great-great-great-grandfather\'s. Or eBay\'s. Either way, I\'m moved.' }, ['I have mislaid a silver snuffbox on the Mall. It is a family piece and a tax write-off.', 'It beeps. I put one of those tags in it. Don\'t tell the tourists.']],
      ['tail', { title: 'The false Franklin', mark: { n: 'a rival', end: ['Send me every group that asks for Barnaby. Ten bucks a head.', 'Ten a head? I\'m worth twenty! The scoundrel.'], look: { body: 'Male_Adult_04' } }, fixed: 230 }, ['One of the Bens is stealing my tour groups. Off duty now, red shirt.', 'Shadow him. Learn who\'s selling me out. Subtlety, my friend. Be a redcoat in a hedge.']],
    ],
    cash: 300, prize: 'A pistol and 48 rounds', gun: true, bye: 'The guild has expelled him. Take this from my prop trunk. It turns out it was never a prop, and I\'d like it out of my house.', friend: ['Tour\'s at noon. You may stand in the front and look menacing.', 'All quiet on the Mall. I miss the drama, frankly.'],
  },
  {
    id: 'dee', name: 'Coach Dee', letter: 'D', x: -646, z: -742, h: 0, what: 'the rowing coach', where: 'Boathouse Row', look: { female: true, body: 'Female_Adult_12', seed: 57, tintShirt: '#1f2b4a', tintPants: '#262626' }, hat: 'cap', prop: 'megaphone', idle: 'lookout',
    hint: 'A coach on Boathouse Row yells at everybody. She pays, too.', hi: ['Coach Dee. I got eight rowers, one boat and no patience. You run?'], again: ['You\'re late. I didn\'t give you a time, but you\'re late.', 'Your form\'s bad but you show up. I can work with that.', 'Alright. This one matters. No jokes.'],
    jobs: [
      ['deliver', { title: 'Race pace', item: ['the stopwatch case', 'box'], to: { n: 'the Art Museum steps', x: -512, z: -505 }, onFoot: true, time: 105, target: { name: 'Priya', look: { female: true, body: 'Female_Adult_02', tintShirt: '#1f2b4a' }, thanks: 'On foot? From the boathouse? Coach is gonna want you in seat six.' }, fixed: 160 }, ['My cox is at the Art Museum steps with no stopwatch. We time the stairs in two minutes.', 'On foot. I see you get in a car and you\'re walking home broke.']],
      ['photo', { title: 'Poster shot', shot: LANDMARKS[3], fixed: 160, thanks: 'That\'ll do. Straight horizon. You\'d be amazed how rare that is.' }, ['Regatta poster. I need the Art Museum, big, from the foot of the steps.', 'Last kid brought me a picture of a squirrel. Don\'t be that kid.']],
      ['escort', { title: 'Seat four', to: { n: 'Logan Circle', x: -290.5, z: -309.5 }, guest: { name: 'Sam', hi: 'Hey. It\'s just the ankle. Coach is being Coach.', bye: 'My mom\'s right there. Tell Coach I\'ll be back for the final. Tell her I said it tough.', look: { female: true, body: 'Female_Adult_05', tintShirt: '#1f2b4a' } }, chat: ['Four in the morning. Every day. On purpose. For fun.', 'She yells because she cares. She cares so loud.'], fixed: 260 }, ['Sam, my seat four, rolled her ankle on the dock. Her mom\'s meeting her at Logan Circle.', 'Walk slow or get a car, and drive like there\'s eggs on the seat. She races Saturday.']],
    ],
    cash: 300, prize: 'Coach\'s training: stamina and strength up', fit: true, bye: 'We won. By a seat. Sam\'s seat. Get over here, I\'m going to fix how you breathe.', friend: ['Shoulders down. Breathe low. Better.', 'You keep up the running? Don\'t lie, I can see your calves.'],
  },
  {
    id: 'stosh', name: 'Stosh', letter: 'S', x: -62, z: 790.4, h: Math.PI, what: 'the mechanic', where: 'Passyunk Ave', look: { female: false, cast: 'worker', seed: 71, tintShirt: null, tintPants: null }, idle: 'drink',
    hint: 'An old mechanic down on Passyunk needs somebody who can drive.', hi: ['Stosh. Port Richmond born, Passyunk by marriage. I fix cars. I don\'t fix people.'], again: ['You again. Good. The kid they sent me can\'t find reverse.', 'Hey. She runs like a sewing machine now, that car. Got another thing.', 'I don\'t like asking. So I\'m asking once.'],
    jobs: [
      ['car', { title: 'The customer\'s baby', type: 'muscle', word: '\'74 Passyunk', paint: '#8a2f2f', why: 'Guy leaves it on the street like it\'s a shopping cart.', fixed: 240, thanks: 'Hm. Not a mark. You got hands, kid.' }, ['Customer\'s \'74 Passyunk, sitting on some street with the doors open, practically.', 'Bring her in. She\'s got a V8 and no manners, so go easy on the corners.']],
      ['debt', { title: 'Labor and parts', owed: 700, to: { n: 'Pops\' Steaks', x: 334, z: 712 }, debtor: { name: 'Skinny Joey', line: 'For the transmission? It still makes the noise!', look: { build: 0.95, tintShirt: '#3a5d8f' } }, fixed: 240, thanks: 'It makes the noise because he drives it like a noise. Good work.' }, ['Skinny Joey got a transmission off me in March. It\'s not March.', 'Seven hundred. He\'ll be by Pops\', eating my seven hundred.']],
      ['thief', { title: 'Forty years of wrenches', item: ['toolbox', 'tools'], fixed: 260, thanks: 'All there. Even the ten millimeter. You know what that\'s worth?' }, ['Somebody took my toolbox. My father\'s wrenches. I turned around to answer the phone.', 'He\'s close. He\'s gotta be, that box is sixty pounds. Go.']],
    ],
    cash: 350, prize: 'Stosh fixes any car you bring him, free', bye: 'Forty years, nobody ever brought it back. You got a car, I fix it. No bill. Don\'t make a thing of it.', friend: ['Bring it round. I\'ll look at it.', 'You hear that knock? That\'s not mine. That\'s from the other guy.'],
  },
];
const SUITS = { temple: { name: 'Temple hoodie', tintShirt: '#9d2235', tintPants: '#e6e2d8' }, mummer: { name: 'Mummer gold', tintShirt: '#e2b02c', tintPants: '#5b3a8c' } };

const CALLS = ['Hey! You got a minute?', 'Yo, excuse me. You busy?', 'Ay, hon, can you help me out?', 'Hey, you! You look like you can handle yourself.', 'Sorry, one second? Please?'];

export class Jobs {
  constructor(g) {
    this.g = g; this.scanT = 0; this.callT = 4; this.age = 0; this.near = []; this.marks = []; this.recent = []; this.men = {}; this.gone = {};
    g.events.on('pedHurt', (p, dmg, from) => { const j = this.job; if (!j || !from?.isPlayer) return; if (j.pals.has(p)) j.hurt = p; else if (j.kind === 'flyers' && p.role !== 'cop') j.slugged = true; });
  }
  get s() { return this.g.state.streetJobs ??= { done: {}, earned: 0, reg: {}, suits: [], wear: {} }; }
  get job() { const m = this.g.missions.active?.m; return m instanceof Job ? m : null; }
  met(r) { return this.s.reg[r.id] ??= { step: 0, met: false }; }

  // ---------- the street ----------
  update(dt) {
    const g = this.g, P = g.player; this.age += dt; const A = this.after;
    if (A && (A.t -= dt) <= 0) { this.after = null; const p = this.men[A.r.id]; g.hud.subtitle(`<b>${A.r.name}:</b> ${A.r.bye}`, 7); if (A.by && p && p.state === 'crowd') { p.sayT = 6; p.char.say(6); } else if (!P.vehicle && !P.dead) P.act('phone', 6); } this.callT -= dt; this.scanT -= dt; if (this.caller && (this.caller.dead || this.caller.removed || this.caller.state !== 'crowd')) this.caller = null;
    if (this.caller) this.caller.roomH = Math.atan2(P.pos.x - this.caller.pos.x, P.pos.z - this.caller.pos.z);
    if (this.scanT > 0) return; this.scanT = 0.4; const at = g.wpos(), jump = !this.lastAt || hyp(this.lastAt.x - at.x, this.lastAt.z - at.z) > 60; this.lastAt = { x: at.x, z: at.z }; if (jump) this.age = Math.min(this.age, 1);
    this.dress(); if (!g.inside) this.regulars(at); this.marks.length = 0; if (g.inside || g.missions.active || g.interact.act || g.police.stars || P.dead) { this.quiet(); return; }
    // about one person in five has something they need doing. They stop and look around for help; the closest one calls out.
    let best = null, bd = 18, spare = null; this.dry = (this.dry || 0) + 0.4;
    for (const p of g.peds.list) {
      if (p.asked === undefined) p.asked = p.keep || p.staff || (p.role !== 'civ' && p.role !== 'tourist') || ['reenactor', 'cook', 'hoops', 'regular'].includes(p.crowdKind) || p.baller || p.pos.z > 2000 ? null : R() < 0.2;
      if (p.asked === false && this.dry > 15 && !spare && p.state === 'walk') { const d = hyp(p.pos.x - at.x, p.pos.z - at.z); if (d > 14 && d < 45 && !blocked(g, p.pos.x, p.pos.z, at.x, at.z, 3)) spare = p; }
      if (!p.asked || p.dead || p.down > 0 || p.stagger > 0 || p.bench) continue; const d = hyp(p.pos.x - at.x, p.pos.z - at.z);
      if (p.waiting) { if (p.state !== 'crowd') { if (p.state !== 'talk') p.waiting = false; } else if (d > 55) this.resume(p); } else if (d < 34 && (p.state === 'walk' || p.state === 'crowd') && !P.vehicle && this.waits() < 3 && !isOnRoad(p.pos.x, p.pos.z)) this.stop(p);
      if (d < 60 && this.marks.length < 4 && (p.state === 'walk' || p.state === 'crowd')) this.marks.push(p);
      if (p.waiting && p.state === 'crowd' && d < bd && !p.called && !blocked(g, p.pos.x, p.pos.z, at.x, at.z, 3)) { bd = d; best = p; }
    }
    if (this.marks.length > 1 || this.caller) this.dry = 0; else if (spare && !P.vehicle) { spare.asked = true; this.dry = 0; } // a quiet stretch: somebody in sight turns out to need something
    if (this.caller) { if (this.callT < 0 || hyp(this.caller.pos.x - at.x, this.caller.pos.z - at.z) > 22) this.quiet(); } else if (best && this.callT < 0 && !P.vehicle && !g.interact.dialogPed) { this.caller = best; best.called = true; best.idleAnim = 'hail'; best.char.say(1.6); this.callT = 7; g.hud.subtitle(`<b>${best.look.female ? 'Woman' : 'Man'}:</b> ${R.pick(CALLS)}`, 2.8); }
  }
  waits() { let n = 0; for (const p of this.g.peds.list) if (p.waiting) n++; return n; }
  quiet() { const p = this.caller; if (p) { this.caller = null; this.callT = 9; if (p.state === 'crowd') p.idleAnim = 'lookout'; } }
  stop(p) { p.waiting = true; p.was = { state: p.state, idle: p.idleAnim }; if (p.group) { for (const o of p.group) if (o !== p) o.group = p.group.length > 2 ? p.group.filter((q) => q !== p) : null; p.group = null; } p.state = 'crowd'; p.home = { x: p.pos.x, z: p.pos.z }; p.roomH = p.h; p.idleAnim = R() < 0.5 ? 'lookout' : 'nervous'; }
  resume(p) { p.waiting = false; p.called = false; if (p.was?.state === 'walk') { p.state = 'walk'; p.home = null; p.roomH = undefined; } else p.idleAnim = p.was?.idle || 'idle'; }
  // ---------- the talk menu ----------
  talk(p) { return p.asked && !this.g.missions.active && !this.g.police.stars && !this.g.inside ? [['Need a hand?', () => this.open(p)]] : null; }
  open(p) {
    if (!p.job) {
      const at = { x: p.pos.x, z: p.pos.z }, pool = KINDS.filter((k) => !this.recent.includes(k)), k = this.force || R.pick(pool); this.recent.push(k); if (this.recent.length > 5) this.recent.shift();
      p.job = new Job(this, k, { ...at, look: p.look, giver: p, who: nameFor(p.look) });
    }
    const j = p.job; j.x = p.pos.x; j.z = p.pos.z; const L = j.pitched ||= KIND[j.kind].pitch(j); this.chat(p, j, [R.pick([`I'm ${j.who}.`, `${j.who}, hi.`, `Name's ${j.who}.`]) + ' ' + L[0], L[1]]);
  }
  // Someone explains what they need. Runs as an activity, so nothing else asks for your keys meanwhile.
  chat(p, j, lines, after) {
    const g = this.g, P = g.player, was = { state: p.state === 'talk' ? p.prevState : p.state }; if (this.caller === p) this.caller = null; const talk = new Say(g, p, j?.who || after.name);
    const self = this, gen = (function* () {
      for (const l of lines) yield* talk.line(l, l === lines[0] ? 'talk' : 'plead'); if (!j) { yield* after.run(talk); return 'done'; }
      let k = yield* talk.pick(['I got you', 'What\'s it pay?', 'Not today']);
      if (k === 1) { const up = !j.haggled && R() < 0.35 + charm(g) * 0.7; j.haggled = true; if (up) j.pay = Math.round(j.pay * 1.25 / 5) * 5; g.skill('charisma', 1); yield* talk.line(up ? `I was gonna say less, but you got a nice way about you. ${fmtMoney(j.pay)}.` : `${fmtMoney(j.pay)}. That's all I got, I'm not a bank.`, up ? 'agree' : 'shrug'); k = (yield* talk.pick(['Deal', 'Not today'])) ? 2 : 0; }
      if (k === 2) { P.act('headShake', 1.4); yield* talk.line(R.pick(['Yeah. Figures.', 'Alright. Somebody\'ll do it.', 'Your loss, pal.']), 'shrug'); return 'no'; }
      P.act('agree', 1.2); yield* talk.line(R.pick(['Knew I had a good feeling about you.', 'Great. Go, go.', 'You\'re a doll. Okay, listen.']), 'agree', 1.4); return 'yes';
    })();
    hire(p); let step = gen.next(), end = null;
    const act = { kind: 'chat', ped: p, end() { g.hud.dialog(null); if (end !== 'yes') self.leave(p, was, end); }, update(dt) {
      if (p.dead || p.down > 0 || p.stagger > 0 || P.vehicle || g.police.stars || hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > 5) return g.interact.endAct();
      P.faceTo = p; turn(p, P.pos, dt); talk.dt = dt; if (!step.value()) return; step = gen.next(talk.got); if (!step.done) return; end = step.value; g.interact.endAct(); if (end === 'yes') { p.asked = null; p.waiting = false; j.tried = false; g.missions.start(j); }
    } };
    if (!g.interact.begin(act)) { this.leave(p, was); return; }
  }
  leave(p, was, how) {
    if (p.reg) { delete p.reactTo; delete p.flee; p.vital = false; if (p.state === 'script') this.settle(p.reg); return; }
    delete p.reactTo; delete p.flee; p.vital = false; p.keep = false; if (p.dead || p.state !== 'script') return; if (how === 'no') { p.asked = null; p.waiting = false; p.job = null; }
    if (p.waiting) { p.state = 'crowd'; p.idleAnim = 'lookout'; } else { p.state = 'walk'; p.loop = null; p.home = null; p.roomH = undefined; }
  }
  finished(j, ok, cash) {
    const g = this.g, s = this.s; if (ok && !j.kept) { s.done[j.kind] = (s.done[j.kind] || 0) + 1; g.profile(-0.5); } if (ok) s.earned += cash; if (!j.reg) { if (ok && j.giver) j.giver.asked = null; else if (j.giver) { j.giver.asked = true; j.giver.job = j; j.giver.waiting = true; j.giver.called = true; } return; }
    const r = j.reg, m = this.met(r); if (!ok) { m.flop = true; return; } if (m.step !== j.step) return; m.step++; m.flop = false; if (m.step < 3) return;
    // the third job done: what they promised
    if (r.gun) g.player.give('pistol', 48); if (r.fit) { const k = g.state.skills; k.stamina = Math.min(100, k.stamina + 8); k.strength = Math.min(100, k.strength + 8); }
    if (r.suit) { s.suits.push(r.suit); this.worn = null; s.wear[g.player.active] = { id: r.suit, n: g.player.lead.outfit }; } // dress() puts it on
    const p = this.men[r.id], P = g.player, by = p && near(p.pos, P.pos, 8); this.after = { t: 1.2, r, by }; g.toast(`<b>${r.name}</b>: ${r.prize}.`, 8); g.feed('@' + r.name.toLowerCase().replace(/\W/g, '') + '_215', R.pick(['Good people still exist. I met one.', 'Shoutout to a friend who shows up.']));
  }

  // ---------- the regulars ----------
  regulars(at) {
    const g = this.g;
    for (const r of REG) {
      const p = this.men[r.id], d = hyp(r.x - at.x, r.z - at.z);
      if (!p) { if (this.gone[r.id] > g.time) continue; if (d < 135 && (d > 45 || this.age < 3 || !g.inView(r.x, 1, r.z, 2))) this.summon(r); continue; }
      if (p.removed && !p.dead) { delete this.men[r.id]; continue; } // tidied away with the crowd while you were across town
      if (p.dead) { this.gone[r.id] = g.time + 240; this.met(r).hurt = true; if (!p.removed) p.keep = false; delete this.men[r.id]; continue; }
      if (p.state === 'script') continue; if (d > 190) { g.peds.remove(p); delete this.men[r.id]; continue; }
      if (p.state === 'walk') { const away = hyp(p.pos.x - r.at.x, p.pos.z - r.at.z); if (away > 35) { if (!g.inView(p.pos.x, 1, p.pos.z, 2) && !g.inView(r.at.x, 1, r.at.z, 2)) { p.setPos(r.at.x, r.at.z, r.h); this.settle(r); } } else this.settle(r); }
    }
  }
  summon(r) {
    const g = this.g; let p = this.men[r.id]; if (p && !p.dead && !p.removed) { p.setPos(r.at.x, r.at.z, r.h); return p; } r.at ||= open(g, r.x, r.z, 0.6); p = g.peds.spawn({ ...r.look }, r.at.x, r.at.z, { h: r.h, role: 'civ' });
    p.name = r.name; p.reg = r; p.asked = null; if (r.hat) wear(p, r.hat); this.men[r.id] = p; this.settle(r); return p;
  }
  settle(r) { const p = this.men[r.id]; if (!p || p.dead) return; p.keep = true; p.state = 'crowd'; p.home = { x: r.at.x, z: r.at.z }; p.roomH = r.h; p.idleAnim = r.idle; p.staff = 1; p.crowdKind = 'regular'; p.char.setExpression(0); if (r.prop && !p.char.held) p.char.hold(thing(r.prop)); }
  greet(r) {
    const g = this.g, p = this.men[r.id], m = this.met(r), first = !m.met, lines = []; m.met = true;
    if (first) lines.push(r.hi[0]); else if (m.hurt) { lines.push(`You see this? Hospital. Twelve hours. ${m.step > 2 ? 'Good thing I like you.' : 'We\'re gonna pretend it was somebody else.'}`); m.hurt = false; } else if (m.step > 2) lines.push(R.pick(r.friend)); else lines.push(m.flop ? 'So that went bad. It happens. Go again?' : r.again[m.step]);
    if (m.step > 2) return this.chat(p, null, lines, { name: r.name, run: (t) => this.perk(r, t) });
    const [kind, o, pitch] = r.jobs[m.step], j = new Job(this, kind, { ...structuredClone(o), reg: r, step: m.step, who: r.name, giver: p, x: r.at.x, z: r.at.z, look: r.look }); if (m.step === 2) j.pay += r.cash; if (m.step === 2) j.last = r; this.chat(p, j, [...lines, ...pitch]);
  }
  *perk(r, t) {
    const g = this.g, P = g.player; if (r.id !== 'rosa') return; if (yield* t.pick(['Something to eat, please', 'Just saying hi'])) return;
    t.ped.scriptAnim = 'give'; P.act('eat', 3.6, { prop: thing('box') }); P.health = 100; P.stamina = 100; g.state.ate++; yield* t.line('Eat it over your hand, you\'re getting powder on the sidewalk.', 'laugh');
  }
  // ---------- outfits you can only get from a regular ----------
  rebuild() { const g = this.g, P = g.player, L = P.lead, o = L.ped, h = o.h, x = o.pos.x, z = o.pos.z; g.scene.remove(o.char.root); o.char.dispose(); const n = new o.constructor(g, L.look, { role: 'lead' }); n.isPlayer = true; n.lead = P.active; n.setPos(x, z, h); g.scene.add(n.char.root); L.ped = n; P.setWeapon(P.weapon); }
  putOn(id) { const g = this.g, P = g.player, L = P.lead, S = SUITS[id]; if (P.vehicle || P.dead) return g.toast('Get out of the car to change.'); if (g.photo || P.enterT > 0) return; this.s.wear[P.active] = { id, n: L.outfit }; Object.assign(L.look, { tintShirt: S.tintShirt, tintPants: S.tintPants }); this.rebuild(); }
  // after loading a save the look is back to a plain outfit: put it on again. Buying other clothes takes it off.
  dress() { const P = this.g.player, L = P.lead, w = this.s.wear[P.active]; if (!w || P.vehicle || P.dead || this.g._fade || P.enterT > 0) return; if (w.n !== L.outfit) { delete this.s.wear[P.active]; return; } const S = SUITS[w.id]; if (L.look.tintShirt !== S.tintShirt) { if (this.worn === P.active) delete this.s.wear[P.active]; else this.putOn(w.id); } this.worn = P.active; }

  // ---------- hooks ----------
  onFoot() {
    const g = this.g, P = g.player, j = this.job; if (j) return j.prompt && !g.hud.choosing ? [[...j.prompt, { always: true, first: true }]] : null; if (g.missions.active || g.inside || g.police.stars || P.gesture?.lock) return null;
    for (const id in this.men) { const p = this.men[id]; if (!p.dead && p.state === 'crowd' && hyp(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 2.5 && !(p.down > 0)) { const r = p.reg; return [[`Talk to ${this.met(r).met ? r.name : r.what}`, () => this.greet(r), { first: true }]]; } }
    return null;
  }
  inCar(v) {
    const g = this.g, r = REG[5], p = this.men.stosh; if (!p || this.met(r).step < 3 || v.health >= v.maxHealth * 0.99 || v.speed > 1 || !near(v, p.pos, 16)) return null;
    return [['Have Stosh fix it (free)', () => g.fade(() => { v.health = v.maxHealth; v.fireT = 0; v.dead = false; v.body.geometry.dispose(); v.body.geometry = v.geo.body.clone(); g.toast('<b>Stosh:</b> Good as new. Better. Go away.'); })]];
  }
  icons() {
    const at = this.g.wpos(), out = this.blips ||= []; out.length = 0; for (const p of this.marks) if (!p.dead && !p.removed) out.push(p.blip ||= { get x() { return p.pos.x; }, get z() { return p.pos.z; }, c: '#d8d2c4', t: '?', small: true, label: 'Someone who needs a hand' });
    for (const r of REG) { const m = this.s.reg[r.id]; if (m?.met || hyp(r.x - at.x, r.z - at.z) < 120) { const b = r.blip ||= { x: r.x, z: r.z, t: r.letter, label: '' }; b.label = m?.met ? r.name : cap(r.what); b.c = (m?.step || 0) > 2 ? '#a9a498' : '#e0a878'; out.push(b); } }
    return out;
  }
  total() { let n = 0; for (const k in this.s.done) n += this.s.done[k]; return n; }
  line(r) { const m = this.s.reg[r.id]; return m.step > 2 ? `${cap(r.where)}. All square. ${r.prize}.` : `${cap(r.where)}. Job ${m.step + 1} of 3: ${r.jobs[m.step][1].title}.`; }
  apps() {
    const known = () => REG.filter((r) => this.s.reg[r.id]?.met), next = () => REG.find((r) => !this.s.reg[r.id]?.met);
    return [{ n: 'Jobs', c: '#8a5a3a', i: '<path d="M3 8h18v12H3zM9 8V5h6v3M3 13h18"/>', items: () => { const u = next(); return [...known().map((r) => [r.name, this.line(r)]), ...(u ? [['Word on the street', u.hint]] : []), ...this.s.suits.map((k) => [`Wear the ${SUITS[k].name}`, 'From your closet']), ['Odd jobs done', `${this.total()}, ${fmtMoney(this.s.earned)} earned`]]; }, use: (i) => { const L = [...known(), ...(next() ? [next()] : [])], r = L[i], g = this.g, k = this.s.suits[i - L.length]; if (k) return this.putOn(k); if (!r) return; g.state.waypoint = { x: r.x, z: r.z }; if (!g.missions.marker) g.gps.set(g.state.waypoint); g.toast(`Waypoint set: <b>${r.where}</b>.`); } }];
  }
  brief() { const met = REG.filter((r) => this.s.reg[r.id]?.met); return [['Street jobs', `${this.total()} done. About one person in five on the sidewalk needs something. Talk to anyone who waves you down.`], ...met.map((r) => [r.name, this.line(r)])]; }
  stats() { const d = this.s.done, n = this.total(); return [['Street jobs', `${n}, ${fmtMoney(this.s.earned)} earned`], ...Object.keys(d).map((k) => [LABEL[k], d[k]])]; }
}
// the little talking engine behind chat(): each step is a function that says when it's finished
class Say {
  constructor(g, ped, name) { this.g = g; this.ped = ped; this.name = name; this.dt = 0; }
  *line(text, anim = 'talk', sec = clamp(1.3 + text.length * 0.046, 1.8, 5.5)) {
    const { g, ped: p } = this; g.hud.subtitle(`<b>${this.name}:</b> ${text}`, sec + 0.3); p.char.say(sec); p.scriptAnim = anim; p.char.anim = ''; let t = sec;
    yield () => (t -= this.dt) <= 0 || t < sec - 0.4 && g.input.hit('KeyE'); p.scriptAnim = 'idle';
  }
  *pick(opts) { const g = this.g; g.hud.dialog(opts); this.got = -1; yield () => { for (let i = 0; i < opts.length; i++) if (g.input.hit('Digit' + (i + 1))) this.got = i; return this.got >= 0; }; g.hud.dialog(null); return this.got; }
}
