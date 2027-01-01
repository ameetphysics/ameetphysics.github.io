// Street events: small scenes that turn up near you while you roam. Join in, ignore them or make them worse.
// One at a time, every few minutes, set up out of sight and cleared away once you leave them behind.
// Each event is a generator: it yields a number of seconds to wait, or a test to wait for.
// People you help or cross are kept in G.state.events and come looking for you later.
import * as THREE from 'three';
import { POSES, UPPER_POSES, makePistol, makeInstrument } from './character.js';
import { go } from './jobs.js';
import { Builder, G as Geo } from './kit.js';
import { MAT } from './materials.js';
import { Vehicle } from './vehicles.js';
import { colliders, roadHalf, laneOff, streetName } from './map.js';
import { heightAt } from './city.js';
import { R, clamp, angDiff, hyp, fmtMoney } from './util.js';

// ---------------- poses ----------------
const ease = (a, b) => ({ Hips: [a, 0.98, 0.04], Spine: [a * 1.6, 0.95, 0.12 + b], Spine2: [a * 1.2, 0.93, 0.2 + b], Neck: [-a, 0.88, 0.42], LeftUpLeg: [0.2, -1, 0.06], RightUpLeg: [-0.16, -1, 0.1], LeftArm: [0.42, -0.86, 0.1 + a], LeftForeArm: [0.3, -0.86, 0.35], RightArm: [-0.4, -0.88, 0.12 - a], RightForeArm: [-0.2, -0.82, 0.5] });
POSES.sway = { dur: 3.4, loop: true, frames: [{ t: 0, d: ease(-0.13, 0) }, { t: 0.9, d: ease(0.05, 0.14) }, { t: 1.7, d: ease(0.15, 0.02) }, { t: 2.6, d: ease(-0.03, 0.18) }, { t: 3.4, d: ease(-0.13, 0) }] };
const sick = (k) => ({ Hips: [0, 0.8, 0.6], Spine: [0, 0.35 - k, 0.93], Spine2: [0, 0.16 - k, 0.98], Neck: [0, -0.1 - k, 0.99], LeftUpLeg: [0.18, -0.82, 0.54], LeftLeg: [0.02, -0.92, -0.38], RightUpLeg: [-0.16, -0.82, 0.54], RightLeg: [-0.02, -0.92, -0.38], LeftArm: [0.22, -0.88, 0.4], LeftForeArm: [-0.1, -0.95, 0.1], RightArm: [-0.22, -0.88, 0.4], RightForeArm: [0.1, -0.95, 0.1] });
POSES.heave = { dur: 1.3, loop: true, frames: [{ t: 0, hy: -0.12, d: sick(0) }, { t: 0.4, hy: -0.16, d: sick(0.16) }, { t: 0.7, hy: -0.13, d: sick(0.02) }, { t: 1.3, hy: -0.12, d: sick(0) }] };
const thumb = (y) => ({ RightArm: [-0.86, -0.32, 0.4], RightForeArm: [-0.8, 0.5 + y, 0.34], RightHand: [-0.4, 0.9, 0.1], LeftArm: [0.3, -0.94, 0.1], LeftForeArm: [0.1, -0.95, 0.28] });
POSES.thumb = { dur: 1.8, loop: true, frames: [{ t: 0, d: thumb(0) }, { t: 0.9, d: thumb(0.12) }, { t: 1.8, d: thumb(0) }] }; UPPER_POSES.add('thumb');
// both hands on the trunk, one leg driving after the other
const shove = (l, r) => ({ Hips: [0, 0.72, 0.7], Spine: [0, 0.6, 0.8], Spine2: [0, 0.6, 0.8], Neck: [0, 0.75, 0.66], LeftArm: [0.14, 0.02, 1], LeftForeArm: [0, 0.12, 0.99], LeftHand: [0, 0.8, 0.6], RightArm: [-0.14, 0.02, 1], RightForeArm: [0, 0.12, 0.99], RightHand: [0, 0.8, 0.6], LeftUpLeg: [0.06, -0.8, l], LeftLeg: [0, -0.7, l > 0 ? -0.5 : -0.75], RightUpLeg: [-0.06, -0.8, r], RightLeg: [0, -0.7, r > 0 ? -0.5 : -0.75] });
POSES.pushcar = { dur: 1.3, loop: true, frames: [{ t: 0, hy: -0.2, d: shove(0.6, -0.35) }, { t: 0.65, hy: -0.2, d: shove(-0.35, 0.6) }, { t: 1.3, hy: -0.2, d: shove(0.6, -0.35) }] };

// ---------------- things ----------------
const MAKE = {
  purse: (B) => { B.box('v', 0.27, 0.17, 0.1, '#7a2c22', 0, -0.2, 0); B.box('v', 0.274, 0.07, 0.104, '#5f1f18', 0, -0.14, 0); B.box('v', 0.035, 0.03, 0.012, '#c9a24a', 0, -0.175, 0.055); B.add('v', Geo.torus(0.1, 0.009, 6, 16, Math.PI), '#5f1f18', { pos: [0, -0.115, 0] }); },
  goods: (B) => { B.box('v', 0.28, 0.34, 0.17, '#a98455', 0, -0.2, 0); B.box('v', 0.05, 0.2, 0.05, '#d8b06a', 0.06, 0.02, 0.02, 0.2, { rz: 0.15 }); B.box('v', 0.1, 0.1, 0.09, '#efeae0', -0.07, 0, 0); },
  wallet: (B) => { B.box('v', 0.115, 0.022, 0.09, '#4a2d1c', 0, 0.011, 0); B.box('v', 0.11, 0.004, 0.02, '#8fa283', 0, 0.014, 0.046); },
  hat: (B) => { B.add('v', Geo.cyl(0.19, 0.19, 0.012, 24), '#26231f', { pos: [0, 0.006, 0] }); B.add('v', new THREE.CylinderGeometry(0.115, 0.1, 0.11, 24, 1, true), '#2f2b26', { pos: [0, 0.062, 0] }); B.add('v', Geo.cyl(0.1, 0.1, 0.01, 20), '#171513', { pos: [0, 0.014, 0] }); for (const [x, z, a] of [[0.02, 0.03, 0.4], [-0.04, -0.01, 1.3], [0.03, -0.04, 2.2]]) B.box('v', 0.12, 0.004, 0.055, '#8fa283', x, 0.06 + a * 0.01, z, a, { rz: 0.12 }); },
  cash: (B) => { B.add('v', Geo.sphere(0.24, 14, 10), '#cfc6ae', { pos: [0, 0.17, 0], scale: [1, 0.75, 0.75] }); B.add('v', Geo.cyl(0.05, 0.09, 0.1, 12), '#bdb294', { pos: [0, 0.37, 0] }); B.add('v', Geo.torus(0.06, 0.012, 6, 14), '#6b4a2a', { pos: [0, 0.35, 0], rot: [Math.PI / 2, 0, 0] }); B.box('v', 0.16, 0.12, 0.02, '#2f5a3c', 0, 0.18, 0.175); },
};
const geos = {}, geoOf = (k) => geos[k] ||= (() => { const B = new Builder(); MAKE[k](B); return B.merge(B.parts.v); })();
function thing(k, hand) { const o = new THREE.Group(), m = new THREE.Mesh(geoOf(k), MAT.vc); m.castShadow = true; if (hand) m.rotation.x = Math.PI / 2; o.add(m); return o; } // in the hand, bags hang down
// what turns a delivery van into an armored truck: plates, bumper, vision slits, the name, and doors that can stand open
let livery = null;
function armor() {
  if (!livery) {
    const B = new Builder(), w = 1.03, g1 = '#39443f', g2 = '#2a322e', y0 = 0.62;
    for (const s of [-1, 1]) { B.box('v', 0.03, 0.12, 3.3, g2, s * w, y0, -0.85); B.box('v', 0.03, 0.07, 3.3, '#c9b26a', s * w, 1.02, -0.85); for (const z of [-2.3, -0.1]) B.box('v', 0.05, 1.5, 0.09, g2, s * w, 1.5, z); B.box('v', 0.035, 0.1, 0.34, '#101312', s * w, 1.98, -0.5); for (let i = 0; i < 7; i++) B.box('v', 0.05, 0.035, 0.035, '#77807b', s * (w + 0.01), 0.72, -2.2 + i * 0.44); }
    B.box('v', 2.12, 0.26, 0.16, g2, 0, 0.42, 2.86); B.box('v', 2.12, 0.2, 0.2, g2, 0, 0.42, -2.88); for (const x of [-0.4, 0.4]) B.add('v', Geo.cyl(0.07, 0.07, 0.09, 12), '#d98a1f', { pos: [x, 2.58, 0.4] });
    const D = new Builder(); D.box('v', 0.04, 1.55, 0.03, g2, 0, 1.45, -2.835); for (const s of [-1, 1]) { D.box('v', 0.86, 1.5, 0.03, g1, s * 0.46, 1.45, -2.82); D.box('v', 0.03, 0.34, 0.05, '#a9b0ac', s * 0.1, 1.35, -2.86); D.box('v', 0.3, 0.09, 0.034, '#101312', s * 0.46, 1.92, -2.83); }
    const O = new Builder(); O.box('v', 1.72, 1.5, 0.03, '#0b0c0b', 0, 1.45, -2.83); O.box('v', 1.6, 0.03, 0.2, '#4b524e', 0, 0.74, -2.9); for (const s of [-1, 1]) { O.box('v', 0.05, 1.5, 0.86, g1, s * 0.99, 1.45, -3.24, s * -0.18); O.box('v', 0.03, 0.34, 0.05, '#a9b0ac', s * 1.06, 1.35, -3.55); }
    const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d'); x.fillStyle = '#e8e2cf'; x.font = '700 62px "Saira Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Keystone Armored', 256, 50);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    livery = { body: B.merge(B.parts.v), shut: D.merge(D.parts.v), open: O.merge(O.parts.v), name: new THREE.PlaneGeometry(1.95, 0.366), mat: new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.7 }) };
  }
  const L = livery, o = new THREE.Group(), body = new THREE.Mesh(L.body, MAT.vc), shut = new THREE.Mesh(L.shut, MAT.vc), open = new THREE.Mesh(L.open, MAT.vc); body.castShadow = true; open.visible = false; o.add(body, shut, open);
  for (const s of [-1, 1]) { const n = new THREE.Mesh(L.name, L.mat); n.position.set(s * 1.05, 1.42, -1.2); n.rotation.y = s * Math.PI / 2; o.add(n); }
  return { o, shut, open };
}

// ---------------- people who come back ----------------
// what they say, and what the good ones bring
const BACK = {
  purse: { good: ['You got my purse back that time. Here, I been carryin\' this around for you.', 90], bad: 'That\'s the one! That\'s who kept my purse!' },
  car: { good: ['Yo! You saved my car. My brother owns a shop, this is from the both of us.', 180], bad: 'You drivin\' around in my car now? For real?' },
  push: { good: ['Hey, you pushed my car! Still runs like garbage. Lunch is on me.', 60] },
  hitch: { good: ['You gave me a ride for free. I got paid today, so. Here.', 110], bad: 'You left me in the middle of the road, you psycho!' },
  fight: { good: ['You broke up that fight. I was about to lose a tooth. Appreciate you.', 70], bad: 'You\'re the one eggin\' us on! I lost a cap over that!' },
  shop: { good: ['My favorite customer. Take somethin\' for the road.', 50], bad: 'You let that kid walk out with half my store!' },
  kid: { good: ['You let me slide that day. I got a job now. We\'re square.', 80], bad: 'You ratted me out for a hoagie, man!' },
  drunk: { good: ['I don\'t remember much, but I remember you drivin\' me home. Thank you.', 120], bad: 'My wallet was light the next mornin\'. I know it was you.' },
  runner: { good: ['You never saw me, right? Keep it that way. Here\'s a little somethin\'.', 160], bad: 'You pointed. I seen you point. I did two nights for that.' },
  wallet: { good: ['You\'re the wallet person! I told my whole block about you. Here, take it.', 75], bad: 'I seen you pick up my wallet! Where\'s it at?' },
  parked: { good: ['You got that double-parked clown to move. Coffee\'s on me for life. Or, here.', 40], bad: 'Hey! You moved my car! I was gone two minutes!' },
  busker: { good: ['My biggest tipper! I had a good week. Share the wealth.', 60], bad: 'You took my hat. My hat! With the money in it!' },
};
const HOMES = [[42, 40, 'City Hall'], [-512, -505, 'the Art Museum'], [450, 110, 'Independence Hall'], [300, 508, 'South Street'], [150, -45, 'Reading Terminal'], [326, 706, 'Pops\' Steaks'], [716, -50, 'Penn\'s Landing'], [250, -709, 'Temple'], [-250, 293, 'Rittenhouse']];
const man = (o) => ({ female: false, ...o }), pick = R.pick, charm = (g) => g.state.skills.charisma / 100, near = (a, b, r) => Math.abs(a.x - b.x) < r && Math.abs(a.z - b.z) < r && hyp(a.x - b.x, a.z - b.z) < r;
const downed = (p) => p.dead || p.removed || p.down > 0 || p.state === 'handsup' || p.health < 45;
const face = (p, q, dt, k = 6) => { p.h += angDiff(p.h, Math.atan2(q.x - p.pos.x, q.z - p.pos.z)) * Math.min(1, dt * k); };

// ---------------- one event while it runs ----------------
class Scene {
  constructor(S, def, sp) { Object.assign(this, { S, g: S.g, def, id: def.id, sp, peds: [], cars: [], props: [], t: 0, far: 150, life: 120, who: S.g.player.active, focus: { pos: sp.at(0, sp.half + 2.5) }, opts: null }); }
  get P() { return this.g.player; }
  get me() { return this.P.vehicle || this.P.ped.pos; } // the car itself: P.pos is a frame behind as you get in
  get where() { return this.focus.pos || this.focus; }
  // ds: metres along the street from the spot, out: metres from the middle of the street
  person(ds, out, h, o = {}) {
    const g = this.g, q = this.sp.at(ds, out); colliders.resolveCircle(q, 0.4, 1);
    const p = g.peds.spawn({ ...g.peds.makeLook('civ'), ...o.look }, q.x, q.z, { role: o.role || 'civ', state: 'script', h, health: o.health }); p.keep = true; p.base = o.base || 'idle'; p.scriptAnim = p.base; p.nm = o.nm || (p.look.female ? 'Woman' : 'Man'); p.looted = !!o.poor; this.peds.push(p); return p;
  }
  car(type, ds, out, o = {}) { const q = this.sp.at(ds, out), v = new Vehicle(type, o.color); v.place(q.x, q.z, this.sp.h); v.mode = o.mode || 'parked'; v.keep = true; v.locked = v.alarm = false; v.driverPed = null; v.fuel = v.fuelMax * 0.6; this.g.addVehicle(v); this.cars.push(v); return v; }
  prop(kind, x, z, h = R() * 6.28) { const m = thing(kind); m.position.set(x, heightAt(x, z) + (kind === 'purse' ? 0.29 : kind === 'goods' ? 0.37 : 0.005), z); m.rotation.y = h; m.pos = m.position; this.g.scene.add(m); this.props.push(m); return m; }
  // let go of in a fall: it comes to rest a couple of metres off, on open ground
  lay(kind, p) { const q = {}; for (let i = 0; i < 12; i++) { const a = i * 2.4 + p.x; q.x = p.x + Math.sin(a) * 2.3; q.z = p.z + Math.cos(a) * 2.3; if (!colliders.resolveCircle(q, 0.35, 1)) break; } return this.prop(kind, q.x, q.z); }
  take(m) { this.g.scene.remove(m); const i = this.props.indexOf(m); if (i >= 0) this.props.splice(i, 1); }
  say(p, line, anim, t = 2.4) { if (!p || p.dead || p.removed || p.down > 0) return; if (hyp(p.pos.x - this.me.x, p.pos.z - this.me.z) < 60) this.g.hud.subtitle(`<b>${p.nm}:</b> ${line}`, Math.max(2.4, 1 + line.length * 0.055)); p.char.say(t * 0.8); if (anim) p.beat = { anim, t }; }
  note(text, t = 4) { this.g.toast(text, t); }
  // on foot, close to somebody or something, and not in the middle of a move
  by(p, r = 2.3) { const q = p.pos || p; return !this.P.vehicle && !this.P.dead && !p.removed && Math.abs(q.y - this.me.y) < 1.4 && near(q, this.me, r); }
  stopped(p, r = 11) { const v = this.P.vehicle; return v && this.S.seats(v) && v.speed < 2 && near(v, p.pos, r); }
  hit(p) { return this.struck?.includes(p); }
  *ask(when, list, or) { let k = -1; this.opts = () => when() ? list.map((t, i) => t && [t, () => { k = i; }]).filter(Boolean) : null; yield () => k >= 0 || or?.(); this.opts = null; return k; }
  // a job for the hands that takes a while: moving off or being hit breaks it off
  *work(anim, sec, text) { const P = this.P, g = this.g; if (P.vel) P.vel.x = P.vel.z = 0; P.setWeapon('fists'); P.act(anim, sec + 0.4, { lock: true }); const G0 = P.gesture; let t = 0; yield () => { t += this.dt; if (text) g.hud.prompt(text); if (t > 0.5 && P.gesture === G0) { const a = g.input.axes(); if (a.x || a.y) P.endGesture(); } return t >= sec || P.gesture !== G0; }; if (P.gesture === G0) P.endGesture(); return t >= sec; }
  hand(anim = 'give', t = 0.9, p) { const P = this.P; if (P.vehicle) return; if (P.weapon !== 'fists') P.setWeapon('fists'); P.act(anim, t); if (p) { const h = Math.atan2(p.pos.x - this.me.x, p.pos.z - this.me.z); P.ped.h = h; } }
  pay(n) { const g = this.g; g.state.cash = Math.max(0, g.state.cash + n); g.audio.cash(); }
  // they will know your face next time. good: they owe you, bad: you owe them
  remember(key, p, good) { const s = this.S.st; if (p.dead) return; s.met = s.met.filter((m) => m.key !== key || m.good !== good); s.met.push({ key, good, look: { ...p.look }, nm: p.nm, at: s.n }); if (s.met.length > 8) s.met.shift(); s[good ? 'helped' : 'crossed']++; if (good) this.g.state.rep.city = (this.g.state.rep.city || 0) + 3; }
  // knocked over from close up
  tackle(p) { const P = this.P, x = p.pos.x - this.me.x, z = p.pos.z - this.me.z; this.hand('barge', 0.7, p); this.g.audio.whoosh(); p.stagger = 0; p.down = 4.5; p.knock(x, z, 3.6, 1); p.react = () => p.reactTo(P.ped); this.g.audio.punch(); }
  // off down the sidewalk, corner to corner, choosing whichever way leads away from the player (or towards, for the first stretch)
  run(p, sp, toward) {
    const L = this.sp, bx = L.r.x || -L.d.x, bz = L.r.z || -L.d.z, c = (n) => ({ x: n.x + bx * (roadHalf('x', n.x) + 2.5), z: n.z + bz * (roadHalf('z', n.z) + 2.5) }), d = (n) => hyp(n.x - this.me.x, n.z - this.me.z); let was = null;
    const next = (at, tow) => { const o = at.edges.filter((n) => n !== was && heightAt(c(n).x, c(n).z) > -0.3); was = at; return (o.length ? o : at.edges).reduce((a, b) => (d(b) > d(a)) !== !!tow ? b : a); };
    const to = (n) => { p.goal = { ...c(n), sp: p.pace, then: () => to(next(n)) }; }; p.pace = sp; const a = L.a, b = L.b; to((d(a) < d(b)) === !!toward ? (was = b, a) : (was = a, b));
  }
  // into the driver's seat and gone
  *leave(p, v) { p.goal = { ...this.P.doorPos(v, 1), sp: 2.2 }; let t = 0; yield () => (t += this.dt) > 7 || !p.goal || p.state !== 'script' || p.dead || v.mode === 'player'; if (p.state !== 'script' || p.dead || v.mode === 'player' || p.down > 0) return false; this.board(p, v); this.S.pullOut(v); return true; }
  board(p, v) { v.look = p.look; v.driverPed = undefined; v.abandoned = false; v.mode = 'ai'; v.ai = { stalled: 1e9 }; v.locked = true; v.doorOpen = Math.max(v.doorOpen, 0.7); v.doorT = 0.5; this.g.audio.board?.(0.6, v.x, v.z); this.gone(p); }
  gone(p) { const i = this.peds.indexOf(p); if (i >= 0) this.peds.splice(i, 1); if (!p.removed) this.g.peds.remove(p); }
  // ---- riding with you
  seat(p) { const V = p.ride, S = this.P.seat; if (!S || this.P.vehicle !== V) return; const x = -S.x, z = S.z - (this.P.following ? 0.95 : 0), c = Math.cos(V.h), s = Math.sin(V.h); p.pos.set(V.x + c * x + s * z, V.y + S.y - 0.06, V.z - s * x + c * z); p.h = V.h; p.char.root.rotation.y = V.h; p.scriptAnim = p.beat ? p.beat.anim : 'sit'; p.scriptSpeed = 0; }
  out(p) { const v = p.ride; if (!v) return; p.ride = null; p.inVehicle = null; p.char.root.scale.divideScalar(0.92); const q = this.P.doorPos(v, -1); colliders.resolveCircle(q, 0.4, v.y + 1); p.setPos(q.x, q.z, v.h); p.beat = null; this.g.audio.board?.(0.6, v.x, v.z); }
  // they get in and you drive; returns true on arrival. tick(dt, rough) runs on the way: return anything to stop there
  *ride(p, dest, text, tick) {
    const g = this.g, P = this.P, v = P.vehicle; let t = 0, lost = false, done = null, stuck = 0; p.base = 'idle'; p.face = null;
    yield () => { const d = P.doorPos(v, -1); p.goal = { x: d.x, z: d.z, sp: 3 }; t += this.dt; const l = hyp(d.x - p.pos.x, d.z - p.pos.z); return l < 0.7 || t > 6 && l < 6 || t > 9 || P.vehicle !== v || v.speed > 5 || downed(p); };
    p.goal = null; if (P.vehicle !== v || v.speed > 5 || downed(p) || t > 9) return false;
    const act = { kind: 'event', update: () => { const o = this.opts?.(); if (o?.length) g.interact.offer(o); }, end: () => { this.act = null; lost = true; } }; if (!g.interact.begin(act)) return false; this.act = act;
    p.inVehicle = p.ride = v; p.char.root.scale.multiplyScalar(0.92); g.audio.board?.(0.6, v.x, v.z); this.focus = p; this.far = 1e9; g.missions.marker = dest; g.gps.set(dest); g.hud.objective(text);
    let ox = v.vx, oz = v.vz;
    yield () => {
      if (lost || downed(p) || v.dead) { lost = true; return true; } if (P.vehicle !== v) { this.out(p); lost = true; return true; }
      const a = hyp(v.vx - ox, v.vz - oz) / Math.max(1e-3, this.dt); ox = v.vx; oz = v.vz; stuck += this.dt; done = tick?.(this.dt, clamp((a - 7) / 12, 0, 1.5)) || null; if (done) return true;
      return near(v, dest, 14) && v.speed < 2;
    };
    const ok = !lost; this.rideEnd(); return done || ok;
  }
  rideEnd() { const a = this.act; if (!a) return; this.act = null; if (this.g.interact.act === a) this.g.interact.endAct(); }
  // everyone does what they were last told: walk to a goal, a passing gesture, or their usual pose
  mind(p, dt) {
    if (p.removed || p.dead || p.state !== 'script') return; if (p.beat && (p.beat.t -= dt) <= 0) p.beat = null; if (p.ride) return this.seat(p); if (p.down > 0 || p.stagger > 0 || p.lying) return;
    const q = p.goal; if (q) { if (go(p, q.x, q.z, p.pace && q.then ? p.pace : q.sp, dt) < (q.r || 0.7)) { p.goal = null; q.then?.(); if (!p.goal && p.scriptSpeed > 0) p.char.anim = ''; } else if (p.carry) p.scriptAnim = 'run'; return; }
    p.scriptSpeed = 0; p.scriptAnim = p.beat ? p.beat.anim : p.base; if (p.face) face(p, p.face.pos || p.face, dt);
  }
  // back into the crowd
  free(p) {
    if (p.ride) this.out(p); p.goal = p.beat = p.face = null; p.keep = false; p.scriptSpeed = 0; if (p.removed || p.dead) return; p.char.root.visible = true; if (p.state !== 'script') return;
    if (p.weapon) { p.weapon = null; p.char.hold(null); } else if (p.char.held) p.char.hold(null); p.char.setExpression(0); if (p.down > 0) return; p.loop = null; p.walkSpeed = R.range(1.2, 1.6); p.state = 'walk';
  }
  close() {
    this.rideEnd(); this.opts = null; if (this.pushing) this.unhand();
    for (const p of [...this.peds]) this.free(p);
    for (const v of this.cars) if (this.g.vehicles.includes(v)) { v.onDamage = null; if (v === this.P.vehicle || v.owned) continue; v.keep = false; if (v.mode !== 'traffic' && !this.S.outs.some((o) => o.v === v)) this.g.traffic.adopt(v); }
    this.S.litter.push(...this.props.map((m) => ({ m, t: 0 }))); this.props = [];
  }
  unhand() { this.pushing = false; this.P.control = null; }
  // one frame. Returns true when it is over
  step(dt) {
    this.dt = dt; this.t += dt; const P = this.P, d = this.d = hyp(this.where.x - this.me.x, this.where.z - this.me.z);
    if (P.dead || P.active !== this.who || d > this.far) return true;
    if (!this.met) { if (this.t > this.life) return true; if (d < (P.vehicle ? 46 : this.def.near || 28)) { this.met = true; this.S.st.n++; } }
    for (const p of this.peds) this.mind(p, dt); this.tick?.(dt); if (!this.met) return false;
    this.gen ||= this.def.run(this); for (let k = 0; k < 4; k++) { if (this.wait && !this.wait()) return false; const r = this.gen.next(); if (r.done) return true; const w = r.value; let t = w; this.wait = typeof w === 'number' ? () => (t -= this.dt) <= 0 : w; }
    return false;
  }
}

// ---------------- the events ----------------
const EVENTS = [
  { id: 'purse', w: 1, near: 34, make(e) {
    const h = e.sp.h; e.lady = e.person(0, e.sp.half + 2.5, h, { look: { female: true } }); e.thief = e.person(-1.4, e.sp.half + 2.9, h, { look: man({ body: 'Male_Adult_18', tintShirt: null }), role: 'thief', health: 60, nm: 'Thief' }); if (R() < 0.3) e.thief.weapon = 'pistol'; e.focus = e.lady;
  }, *run(e) {
    const { g, lady: w, thief: k } = e, n = R.int(70, 190); k.goal = { x: w.pos.x, z: w.pos.z, sp: 4, r: 1 }; yield () => !k.goal || e.hit(k);
    k.char.hold(thing('purse', true)); k.char.jolt(1, 0, 3); w.char.jolt(-1, 0, 4); w.base = 'yell'; w.face = k; e.say(w, 'My purse! Somebody grab him!', 'yell', 3); e.focus = k; e.run(k, 5.9); let t = 0, away = 0;
    yield* e.ask(() => e.by(k, 2.1) && !downed(k), ['Tackle him'], () => { t += e.dt; k.pace = t < 16 ? 5.9 : t < 30 ? 5 : 4.2; away = e.d > 85 ? away + e.dt : 0; return downed(k) || k.state !== 'script' || away > 4 || t > 80; }); if (!downed(k) && k.state === 'script' && e.by(k, 3)) e.tackle(k);
    yield 0.3; if (!downed(k) && k.state !== 'fight') { w.base = 'nervous'; e.focus = w; e.say(w, 'He\'s gone. My whole life was in there.', 'plead'); yield 3; return; }
    k.char.hold(null); const m = e.lay('purse', k.pos); e.focus = m; w.goal = { x: m.pos.x, z: m.pos.z, sp: 2.2, r: 5 }; t = 0;
    const c = yield* e.ask(() => e.by(m, 1.8), ['Pick up the purse', `Take the ${fmtMoney(n)}, leave the purse`], () => (t += e.dt) > 50 || e.d > 70 || !w.goal && t > 14); e.hand('pickup', 0.8);
    if (c < 0) { e.take(m); e.say(w, 'Oh thank God, it\'s still here.', 'agree'); yield 3; return; } yield 0.35;
    if (c === 1) { e.pay(n); e.note(`Took <b>${fmtMoney(n)}</b> out of the purse.`); g.crime('robbery', 1, e.me.x, e.me.z); yield 1; if (hyp(w.pos.x - e.me.x, w.pos.z - e.me.z) < 40) e.say(w, 'I can see you! That\'s my rent!', 'yell'); e.remember('purse', w, false); yield 3; return; }
    e.take(m); e.focus = w; w.goal = null; w.base = 'nervous'; w.face = g.player.ped; e.note('Got the purse. She\'s just back there.'); t = 0;
    const b = yield* e.ask(() => e.by(w, 2.5), ['Give it back', `Keep it (${fmtMoney(n)})`], () => (t += e.dt) > 90 || e.d > 110 || downed(w));
    if (b === 0) { e.hand('give', 1, w); w.beat = { anim: 'give', t: 0.9 }; yield 0.9; e.pay(60); e.say(w, 'You\'re an angel. Here, take this. Take it!', 'talk', 3); w.char.setExpression(2); e.remember('purse', w, true); g.feed('@southphillymom', 'Somebody ran down a purse snatcher today and gave it BACK. Brotherly love is real.'); }
    else { e.pay(n); e.note(`Kept the purse: <b>${fmtMoney(n)}</b>.`); e.say(w, 'Are you kidding me? You\'re worse than him!', 'point', 3); e.remember('purse', w, false); }
    yield 3;
  } },

  { id: 'carjack', w: 0.9, curb: 1, make(e) {
    const H = e.sp.half; e.v = e.car(pick(['sedan', 'suv', 'compact', 'muscle']), 0, H - 1.3); const d = e.P.doorPos(e.v, 1), fx = Math.sin(e.v.h), fz = Math.cos(e.v.h); e.own = e.person(0, H, 0, { base: 'handsup' }); e.own.setPos(d.x, d.z, 0); e.jack = e.person(0, H, 0, { look: man({ body: 'Male_Adult_17' }), role: 'thief', health: 80, base: 'aim', nm: 'Carjacker' }); e.jack.setPos(d.x + fx * 2.2, d.z + fz * 2.2, 0); e.jack.weapon = 'pistol'; e.jack.char.hold(makePistol()); e.own.face = e.jack; e.jack.face = e.own; e.focus = e.v; e.v.doorOpen = 0.8; e.v.doorT = 40;
  }, *run(e) {
    const { g, v, own, jack: j } = e, P = e.P; own.char.setExpression(1); e.say(j, 'Keys! Now! I ain\'t askin\' twice!'); let t = 0, c = -1;
    yield () => (t += e.dt) > 11 || !P.vehicle && near(j.pos, e.me, 7) || downed(j) || j.state !== 'script' || P.vehicle === v;
    if (P.vehicle !== v && !downed(j) && j.state === 'script' && t <= 11) {
      j.face = P.ped; e.say(j, 'Back up! This ain\'t your business!'); t = 0; c = yield* e.ask(() => e.by(j, 8), ['Rush him', 'Talk him down'], () => (t += e.dt) > 5 || !e.by(j, 14) || downed(j) || j.state !== 'script');
      if (c === 0) { const ok = hyp(j.pos.x - e.me.x, j.pos.z - e.me.z) < 4.5 || R() < 0.55; if (ok) { P.ped.h = Math.atan2(j.pos.x - e.me.x, j.pos.z - e.me.z); e.tackle(j); } else { j.state = 'fight'; j.target = P.ped; j.attackT = 0.3; } }
      else if (c === 1) { e.hand('calm', 1.8, j); yield 1.6; if (R() < 0.35 + charm(g)) { e.say(j, 'Man... forget this. Forget all this!', 'shrug'); j.weapon = null; yield 1; j.char.hold(null); e.run(j, 5.6); own.char.setExpression(0); e.won = true; } else if (j.state === 'script') { e.say(j, 'Wrong answer!'); j.state = 'fight'; j.target = P.ped; j.attackT = 0.5; } }
      else if (e.by(j, 9) && j.state === 'script' && !downed(j)) { j.state = 'fight'; j.target = P.ped; j.attackT = 0.4; }
    }
    if (P.vehicle === v) { own.base = 'yell'; e.say(own, 'What, YOU\'RE takin\' it now?', 'yell'); e.remember('car', own, false); yield 4; return; }
    if (j.state !== 'script' || downed(j)) { own.goal = { ...e.sp.at(9, e.sp.half + 2.5), sp: 5 }; own.base = 'nervous'; t = 0; yield () => { t += e.dt; if (j.down > 0 && j.weapon && !j.char.held) j.weapon = null; return j.dead || j.health < 45 || j.state === 'flee' || j.state === 'walk' || t > 60 || j.down > 0 && c === 0 || P.vehicle === v; }; e.won = t <= 60 && P.vehicle !== v; }
    if (e.won) { own.base = 'idle'; own.face = P.ped; own.goal = null; e.focus = own; e.say(own, 'You saved my tail! Come here, take this!', 'wave', 2); t = 0; own.goal = null; yield* e.ask(() => e.by(own, 2.5), ['Take the money'], () => (t += e.dt) > 25 || e.d > 60 || P.vehicle === v || downed(own)); if (P.vehicle === v) { e.remember('car', own, false); return; } if (e.by(own, 3)) { e.hand('give', 0.9, own); own.beat = { anim: 'give', t: 0.9 }; yield 0.7; e.pay(150); e.say(own, 'I just finished payin\' this thing off. God bless.', 'talk'); } e.remember('car', own, true); own.face = null; yield 2; yield* e.leave(own, v); return; }
    // he takes it: drive after him, or don't
    own.goal = { ...e.sp.at(-4, e.sp.half + 2.5), sp: 5 }; own.base = 'yell'; j.face = null; j.char.hold(null); const armed = j.weapon; j.weapon = null; j.goal = { ...P.doorPos(v, 1), sp: 4 }; t = 0; yield () => (t += e.dt) > 5 || !j.goal || downed(j) || j.state !== 'script'; if (downed(j) || j.state !== 'script') { e.remember('car', own, true); e.say(own, 'Yeah! Stay down!', 'cheer'); yield 2; yield* e.leave(own, v); return; }
    const look = j.look; e.board(j, v); v.stolen = true; e.S.pullOut(v); e.say(own, 'My car! He\'s takin\' my car!', 'yell', 4); e.far = 240; t = 0; yield () => (t += e.dt) > 100 || v.dead || v.mode === 'player' || v.mode !== 'traffic' && !e.S.outs.some((o) => o.v === v);
    if (t > 100) { v.keep = false; return; } if (v.dead) return;
    if (v.mode !== 'player') { v.abandoned = true; v.driverPed = null; v.mode = 'parked'; v.locked = false; const d = P.doorPos(v, 1); colliders.resolveCircle(d, 0.4, 1); const r = g.peds.spawn(look, d.x, d.z, { role: 'thief', health: 80, h: v.h }); r.nm = 'Carjacker'; r.keep = true; e.peds.push(r); if (armed && R() < 0.5) { r.weapon = 'pistol'; r.char.hold(makePistol()); r.state = 'fight'; r.target = P.ped; } else r.flee(e.me); e.note('He bailed. Bring the car back to its owner, or don\'t.', 6); }
    t = 0; yield () => (t += e.dt) > 60 || P.vehicle === v; if (P.vehicle !== v) return; own.goal = null; own.base = 'nervous'; own.face = v; e.focus = own; e.far = 420; t = 0;
    yield () => (t += e.dt) > 150 || downed(own) || v.dead || near(v, own.pos, 13) && v.speed < 2 || P.vehicle !== v && t > 20 && !near(v, e.me, 40);
    if (near(v, own.pos, 13) && !downed(own) && !v.dead) { e.say(own, 'You brought it back?! Who does that?', 'cheer', 3); e.pay(260); e.note('Returned the car: <b>$260</b>.'); e.remember('car', own, true); t = 0; yield () => (t += e.dt) > 20 || P.vehicle !== v; if (P.vehicle !== v) { v.stolen = false; yield* e.leave(own, v); } } else e.remember('car', own, false);
  } },

  { id: 'truck', w: 0.6, road: 1, car: 1, make(e) {
    const q = e.sp, v = e.v = e.car('van', 0, q.lane, { color: '#46524c', mode: 'traffic' }), A = armor(); v.ai = { leg: q.leg, s: q.s, speed: 8, prev: q.a, cur: q.b, next: null, wait: 0 }; v.driverPed = undefined; v.driverLook = true; v.look = man({ cast: 'guard' }); v.health = v.maxHealth = 2600; v.locked = true; e.g.traffic.cars.push(v); v.chassis.add(A.o); e.arm = A; e.focus = v; e.far = 260; e.life = 200; e.door = 300; e.cash = 3;
    // rounds from behind go into the doors
    v.onDamage = (n, by) => { const P = e.P; if (by !== P.ped && by !== P.vehicle && !by?.isPlayer) return; e.hot = true; const dx = e.me.x - v.x, dz = e.me.z - v.z; if ((dx * Math.sin(v.h) + dz * Math.cos(v.h)) / (hyp(dx, dz) || 1) < -0.55) e.door -= n; };
  }, *run(e) {
    const { g, v, arm } = e, P = e.P; g.hud.subtitle('A <b>Keystone Armored</b> truck, on its rounds. Two guards, a lot of somebody else\'s money.', 4.5); let t = 0;
    yield () => { t += e.dt; if (v.mode !== 'traffic' && v.mode !== 'player' && !e.hot) { if (P.vehicle && near(v, P.vehicle, 9)) e.hot = true; else if (!e.S.outs.some((o) => o.v === v)) e.S.pullOut(v, 5); } return e.hot || P.vehicle === v || v.dead || t > 180; };
    if (!e.hot && P.vehicle !== v && !v.dead) { v.keep = false; return; }
    const sides = v.dead ? [] : v.abandoned || P.vehicle === v ? [-1] : [1, -1], guards = []; if (P.vehicle !== v && !v.dead) { if (v.mode === 'traffic') g.traffic.disrupt(v); let k = 0; yield () => v.speed < 1.5 || (k += e.dt) > 3; v.mode = 'parked'; }
    v.abandoned = true; v.driverPed = null; v.locked = false; g.crime('truck', 3, e.me.x, e.me.z, true);
    for (const s of sides) { const d = P.doorPos(v, s); colliders.resolveCircle(d, 0.4, 1); const p = g.peds.spawn({ ...g.peds.makeLook('civ'), ...man({ cast: 'guard' }) }, d.x, d.z, { role: 'guard', health: 150, h: v.h }); Object.assign(p, { nm: 'Guard', keep: true, weapon: 'pistol', state: 'fight', target: P.ped, attackT: 0.9 + R() * 0.6 }); p.char.hold(makePistol()); e.peds.push(p); guards.push(p); }
    g.audio.carAlarm(); e.say(guards[0], 'Contact! We\'re gettin\' hit!'); e.note('Get the back doors open: shoot them, blow them or pry them.', 6); e.life = 1e9; e.far = 220;
    const rear = { pos: { x: 0, y: 0, z: 0 } }; e.tick = () => { rear.pos.x = v.x - Math.sin(v.h) * 3.75; rear.pos.z = v.z - Math.cos(v.h) * 3.75; rear.pos.y = heightAt(rear.pos.x, rear.pos.z); }; t = 0;
    while (e.door > 0 && !v.dead) { const k = yield* e.ask(() => e.by(rear, 1.7) && P.gesture?.anim !== 'tinker', ['Pry the doors'], () => e.door <= 0 || v.dead || (t += e.dt) > 240); if (t > 240) return; if (k === 0) { P.ped.h = v.h; if (yield* e.work('tinker', 7, 'Prying the doors')) e.door = 0; } }
    arm.shut.visible = false; arm.open.visible = true; g.audio.clang?.(v.x, v.z, 1); g.fx.sparks(rear.pos.x, 1.4, rear.pos.z, 14); let total = 0; const bags = []; yield () => v.speed < 0.6; e.tick(0);
    for (let i = 0; i < (v.dead ? 2 : 3); i++) { const x = rear.pos.x + Math.cos(v.h) * (i - 1) * 0.62 - Math.sin(v.h) * 0.2, z = rear.pos.z - Math.sin(v.h) * (i - 1) * 0.62 - Math.cos(v.h) * 0.2; bags.push(e.prop('cash', x, z, v.h + Math.PI + i)); } if (v.dead) e.note('Some of the money went up with the truck.');
    const close = () => bags.reduce((a, b) => hyp(b.pos.x - e.me.x, b.pos.z - e.me.z) < hyp(a.pos.x - e.me.x, a.pos.z - e.me.z) ? b : a); e.focus = bags[0]; t = 0;
    while (bags.length) { const k = yield* e.ask(() => e.by(close(), 1.9), ['Grab a bag'], () => (t += e.dt) > 120 || P.vehicle && e.d > 60); if (k < 0) break; const m = close(); P.ped.h = Math.atan2(m.pos.x - e.me.x, m.pos.z - e.me.z); e.hand('pickup', 0.8); yield 0.4; e.take(m); bags.splice(bags.indexOf(m), 1); if (bags.length) e.focus = bags[0]; const n = R.int(850, 1500); total += n; e.pay(n); e.note(`Cash bag: <b>${fmtMoney(n)}</b>.`, 2.5); yield 0.45; }
    if (total) { e.S.st.trucks = (e.S.st.trucks || 0) + 1; g.profile(4); g.feed('@phillyscanner', `Armored truck hit on ${e.sp.street}. ${fmtMoney(total)} gone. Two guards havin' a real bad day.`); } yield 2;
  } },

  { id: 'breakdown', w: 1, curb: 1, ahead: 1, make(e) {
    e.v = e.car(pick(['sedan', 'compact', 'sedan', 'muscle']), 0, e.sp.half - 1.3); e.v.health = e.v.maxHealth * 0.32; const q = e.v.T.L / 2 + 0.6; e.own = e.person(q, e.sp.half - 1.3, e.sp.h + Math.PI, { base: 'tinker', nm: 'Driver' }); e.own.setPos(e.v.x + Math.sin(e.v.h) * q, e.v.z + Math.cos(e.v.h) * q, e.sp.h + Math.PI); e.focus = e.own;
  }, *run(e) {
    const { g, v, own: p } = e, P = e.P, fx = Math.sin(v.h), fz = Math.cos(v.h); yield () => e.d < 18; p.face = P.ped; p.base = 'nervous'; e.say(p, 'Yo, you know anything about cars? \'Cause she just died on me.', 'talk', 3); let t = 0, paid = 0, how = -1;
    const mine = () => g.vehicles.find((o) => o !== v && o.id === P.lastCarId && !o.dead && !o.T.bike && near(o, v, 12)), bad = () => P.vehicle === v || downed(p) || p.state !== 'script' || (t += e.dt) > 90 || v.dead;
    while (how < 0) {
      let k = -1, stop = false; e.opts = () => { if (!e.by(p, 3)) return null; const o = [['Give them a push', () => { k = 0; }]]; if (mine()) o.push(['Jump it off your car', () => { k = 1; }]); if (!paid) o.push(['Ask for $40 first', () => { k = 2; }]); return o; }; yield () => k >= 0 || (stop = bad()); e.opts = null; if (stop) break;
      if (k === 2) { e.hand('talk', 1.6, p); yield 1.2; if (R() < 0.55 + charm(g)) { paid = 40; p.beat = { anim: 'give', t: 1 }; e.pay(40); e.say(p, 'Forty? Fine. City of Brotherly Love, my foot.'); } else { paid = 1; e.say(p, 'Forty bucks to push a car? Get outta here. ...You still wanna help?', 'argue', 3); } p.char.setExpression(3); yield 1.5; } else how = k;
    }
    if (P.vehicle === v) { e.say(p, 'Hey! It don\'t even run! Hey!', 'yell'); yield 3; return; } if (how < 0) { yield 1; return; }
    if (how === 1) { e.hand('point', 1.2, p); e.say(p, 'I got cables! Hang on.', 'agree'); p.goal = { x: v.x + fx * (v.T.L / 2 + 0.6), z: v.z + fz * (v.T.L / 2 + 0.6), sp: 2.2 }; yield 1.4; p.base = 'tinker'; p.face = v; if (!(yield* e.work('tinker', 4.5, 'Hooking up the cables'))) { e.say(p, 'Okay. Guess not.', 'shrug'); yield 2; return; } g.fx.sparks(v.x + fx * 2, 1, v.z + fz * 2, 5); }
    else {
      const at = P.doorPos(v, 1); p.face = null; p.goal = { ...at, sp: 2.4 }; e.say(p, 'I\'ll steer. Get behind her!'); t = 0; yield () => !p.goal || (t += e.dt) > 8; if (p.state !== 'script') return; e.focus = v; e.board(p, v); v.locked = false;
      const tail = { pos: { x: 0, y: 0, z: 0 } }, set = () => { tail.pos.x = v.x - fx * (v.T.L / 2 + 0.72); tail.pos.z = v.z - fz * (v.T.L / 2 + 0.72); tail.pos.y = heightAt(tail.pos.x, tail.pos.z); }; set(); t = 0; const c = yield* e.ask(() => e.by(tail, 1.6), ['Push'], () => (t += e.dt) > 40 || P.vehicle === v); if (c !== 0) return;
      // you against a ton and a half: hold forward and it creeps, then rolls
      const me = P.ped; let sp = 0, far = 0; P.setWeapon('fists'); P.endGesture(); P.control = true; e.pushing = true; me.char.anim = ''; let quit = false, hurt = P.health;
      yield () => { const on = g.input.axes().y > 0.2, room = !g.vehicles.some((o) => o !== v && near(o, { x: v.x + fx * 5, z: v.z + fz * 5 }, 3.4)) && !g.peds.list.some((o) => !o.dead && near(o.pos, { x: v.x + fx * 3.6, z: v.z + fz * 3.6 }, 1.4)); sp += ((on && room ? 1.9 : 0) - sp) * Math.min(1, e.dt * (on ? 0.7 : 1.6)); far += sp * e.dt; v.x += fx * sp * e.dt; v.z += fz * sp * e.dt; v.wheelSpin += sp * e.dt / 0.36; set(); me.pos.set(tail.pos.x, tail.pos.y, tail.pos.z); me.h = v.h; me.speed = sp; me.char.pose(e.dt * (0.25 + sp * 0.5), 'pushcar', 0); me.char.root.rotation.y = v.h; g.hud.prompt(on ? 'Keep pushing' : '<kbd>W</kbd>Push  <kbd>S</kbd>Give up'); if (g.input.axes().y < -0.2 || P.health < hurt - 1 || P.vehicle) quit = true; return far > 11 || quit; };
      e.unhand(); if (quit) { g.hud.subtitle('<b>Driver:</b> That\'s it? Okay. I\'ll call my cousin.', 3); yield 2; return; }
    }
    g.audio.play?.('ignite', { gain: 0.6, x: v.x, z: v.z }); g.fx.smoke(v.x - fx * 2.4, 0.5, v.z - fz * 2.4, 1.2, 0.7); v.health = v.maxHealth * 0.8; const look = p.look, who = { dead: false, look, nm: 'Driver' }; if (paid < 40) { e.pay(25); g.hud.subtitle('<b>Driver:</b> She lives! Here, it\'s all I got on me. You\'re good people.', 4); e.remember('push', who, true); } else g.hud.subtitle('<b>Driver:</b> There she goes. Pleasure doin\' business, I guess.', 3.5); g.skill('strength', how ? 0 : 2);
    if (how === 1) { p.base = 'idle'; yield 1.2; yield* e.leave(p, v); } else { yield 1; e.S.pullOut(v); }
  } },

  { id: 'hitch', w: 1, car: 2, make(e) { e.p = e.person(0, e.sp.half + 0.9, e.sp.h - Math.PI / 2, { base: 'thumb', nm: 'Hitchhiker' }); e.focus = e.p; e.bad = R() < 0.28; e.p.face = { pos: e.sp.at(-14, e.sp.lane) }; },
    *run(e) {
      const { g, p } = e, P = e.P, D = e.S.dest(250, 700); let t = 0; e.say(p, `Goin\' anywhere near ${D.n}?`); const c = yield* e.ask(() => e.stopped(p), ['Let them in', 'Not today'], () => (t += e.dt) > 90 || downed(p) || p.state !== 'script');
      if (c === 1) { e.say(p, 'Real nice. Go Birds.', 'shrug'); yield 3; return; } if (c !== 0) return;
      let n = 0, held = false, wait = 0; const chat = e.bad ? ['You drive nice. What\'s a car like this go for?', 'Take it slow. No rush.'] : pick([['My van got towed. By the city. While I was IN it.', 'PPA don\'t play, man. They\'d boot a hearse.'], ['I walked here from Manayunk. Hills, man. Hills.', 'You ever just start walkin\' and forget to stop?'], ['I\'m tryin\' to make my sister\'s wedding. I\'m the DJ.', 'She don\'t know I\'m the DJ yet.']]), money = Math.min(g.state.cash, R.int(120, 260));
      t = 0; const r = yield* e.ride(p, D, `Drop the hitchhiker at <b>${D.n}</b>.`, (dt) => {
        t += dt; if (n < 2 && t > 5 + n * 9) e.say(p, chat[n++]);
        if (e.bad && t > 22 && !held) { held = true; p.char.hold(makePistol()); p.beat = { anim: 'aim', t: 99 }; e.say(p, 'Change of plans. Wallet. And keep your hands on the wheel.'); let k = -1; e.opts = () => k < 0 ? [[`Hand over ${fmtMoney(money)}`, () => { k = 1; }], ['Slam on the brakes', () => { k = 2; }]] : null; e.pickd = () => k; }
        if (held) { wait += dt; const k = e.pickd(); if (k > 0) return k === 1 ? 'paid' : 'brake'; if (wait > 9) return 'shot'; } return null;
      }); e.opts = null; const v = P.vehicle;
      if (r === 'paid') { P.act?.('give', 0.6); e.pay(-money); e.note(`Lost <b>${fmtMoney(money)}</b>.`); if (v) { v.vx *= 0.2; v.vz *= 0.2; } e.out(p); p.char.hold(null); e.say(p, 'Pleasure. Drive safe now.'); p.robbed = false; yield 0.4; e.run(p, 5.4); e.focus = p; e.far = 90; t = 0; yield () => downed(p) || (t += e.dt) > 40; if (downed(p)) { yield 1; t = 0; const k = yield* e.ask(() => e.by(p, 2.2), ['Take your money back'], () => (t += e.dt) > 15 || !downed(p)); if (k === 0) { e.hand('pickup', 0.8); yield 0.4; e.pay(money); e.note(`Got your <b>${fmtMoney(money)}</b> back.`); } } return; }
      if (r === 'brake' || r === 'shot') { const f = v ? { x: v.vx, z: v.vz } : { x: 0, z: 1 }, sp = hyp(f.x, f.z); if (r === 'shot' || sp < 6 && R() < 0.6) { g.audio.gunshot('npc', 1, e.me.x, e.me.z); g.combat.hitPlayer(22, p, 'boom'); } if (P.dead) return; if (v) { v.vx *= 0.12; v.vz *= 0.12; } g.audio.play?.('skid', { gain: 0.6 }); g.fx.shake = 0.3; e.out(p); p.weapon = 'pistol'; p.state = 'fight'; p.target = P.ped; p.attackT = 3; p.down = 4; const h = P.doorPos(v || { ...e.me, T: { W: 1, L: 4 }, h: 0 }, -1); p.knock(h.x - e.me.x, h.z - e.me.z, 3 + sp * 0.3, 1.2); p.react = () => { if (p.weapon) { p.state = 'fight'; p.target = P.ped; } else p.flee(e.me); }; g.audio.punch(); g.hud.subtitle('<b>Hitchhiker:</b> Aaagh! My neck!', 2.6); e.remember('hitch', p, false); e.far = 120; e.focus = p; yield 14; return; }
      if (!r) { yield 1; return; } e.out(p); p.face = P.vehicle ? { pos: e.me } : null; p.beat = null; const fee = R.int(25, 45); e.say(p, `This is me. Look, I got ${fmtMoney(fee)}. It ain't much.`, 'give', 3); t = 0;
      const k = yield* e.ask(() => e.stopped(p, 9) || e.by(p, 3), [`Take the ${fmtMoney(fee)}`, 'Keep it, we\'re good'], () => (t += e.dt) > 9 || e.d > 14); if (k === 1) { e.say(p, 'For real? I\'ma remember that.', 'agree'); e.remember('hitch', p, true); g.skill('charisma', 2); } else { e.pay(fee); e.say(p, 'Fair\'s fair. Thanks for the lift.', 'wave'); } yield 3;
    } },

  { id: 'fight', w: 0.9, wide: 1, near: 32, make(e) {
    const H = e.sp.half + 2.5, h = e.sp.h, m = (ds, c, b, nm) => e.person(ds, H, h + (ds < 0 ? 0 : Math.PI), { look: man({ body: b, tintShirt: c }), base: 'guard', nm, health: 110 }); e.a = m(-0.55, '#c8201e', 'Male_Adult_18', 'Red shirt'); e.b = m(0.55, '#2e5a8a', 'Male_Adult_09', 'Blue shirt'); e.a.face = e.b; e.b.face = e.a; e.crowd = []; e.focus = e.a;
    for (const [d, o] of [[-2.3, 0.7], [-1.5, -1.5], [0.2, -1.8], [1.7, -1.2], [2.4, 0.6]]) { const p = e.person(d, H + o, 0, { base: pick(['cheer', 'yell', 'photo', 'clap']) }); p.h = Math.atan2(e.a.pos.x - p.pos.x, e.a.pos.z - p.pos.z); p.face = e.a; e.crowd.push(p); }
    let beat = 0, n = 0; e.tick = (dt) => { if (e.over || downed(e.a) || downed(e.b) || (beat -= dt) > 0) return; beat = 0.75 + R() * 0.6; const [x, y] = R() < 0.5 ? [e.a, e.b] : [e.b, e.a], k = pick(['punch', 'punchL', 'hook']); if (x.state !== 'script' || y.state !== 'script') return; x.char.anim = ''; x.beat = { anim: k, t: 0.42 }; y.char.anim = ''; y.beat = { anim: n++ % 3 ? pick(['hitface', 'hitgut']) : 'reel', t: 0.55 }; y.char.setExpression(3); x.char.setExpression(3); if (e.d < 30) { e.g.audio.play?.('punch', { gain: 0.5, x: x.pos.x, z: x.pos.z }); } };
  }, *run(e) {
    const { g, a, b } = e, P = e.P; e.say(pick(e.crowd), pick(['Ohhh! Hit him with the left!', 'He called his mom\'s gravy "sauce"!', 'Somebody get this on video!'])); let t = 0, bet = null; const mess = () => e.struck?.length || a.state !== 'script' || b.state !== 'script', mid = () => near(a.pos, e.me, 5) && !P.vehicle;
    const c = yield* e.ask(mid, ['Break it up', '$50 on the red shirt', '$50 on the blue shirt'], () => mess() || (t += e.dt) > 40);
    if (c === 0) {
      e.hand('calm', 1.8, a); e.over = true; a.beat = b.beat = null; g.hud.subtitle(`<b>${P.lead.name}:</b> Aight, aight. Break it up. Go home.`, 2.5); yield 1.5;
      if (mess()) { /* somebody swung */ } else if (R() < 0.5 + charm(g)) { for (const p of [a, b]) { p.base = 'idle'; p.char.setExpression(0); p.face = P.ped; p.beat = { anim: 'agree', t: 2.5 }; } for (const p of e.crowd) p.base = 'idle'; e.say(b, 'He\'s right. We look stupid. Same time next week?', 'agree', 3); e.remember('fight', a, true); g.skill('charisma', 3); g.state.rep.city = (g.state.rep.city || 0) + 2; yield 3.5; return; }
      else { e.say(a, 'Who asked you? Get him!'); for (const p of [a, b]) { p.state = 'fight'; p.target = P.ped; p.attackT = 0.5 + R(); } for (const p of e.crowd) p.base = 'cheer'; yield 25; return; }
    } else if (c > 0) { if (g.state.cash < 50) e.note('You don\'t have $50 on you.'); else { bet = c; e.hand('give', 0.9); e.pay(-50); e.say(e.crowd[2], `Fifty on ${c === 1 ? 'red' : 'blue'}! You\'re on!`, 'agree'); t = 0; yield () => mess() || (t += e.dt) > 8; } }
    if (!mess()) { const win = R() < 0.5 ? 1 : 2, w = win === 1 ? a : b, l = win === 1 ? b : a; e.over = true; w.char.anim = ''; w.beat = { anim: 'uppercut', t: 0.5 }; yield 0.2; l.down = 5; l.knock(l.pos.x - w.pos.x, l.pos.z - w.pos.z, 2.6, 1.4); g.audio.punch(); w.base = 'cheer'; w.face = null; for (const p of e.crowd) { p.base = pick(['cheer', 'clap', 'laugh']); p.char.anim = ''; } l.react = () => { l.state = 'walk'; }; yield 1; if (bet) { if (bet === win) { e.pay(100); e.say(e.crowd[2], 'A hundred bucks! Don\'t spend it all on scratch-offs.', 'give'); } else e.say(e.crowd[2], 'Tough break. House always wins, and I\'m the house.', 'laugh'); if (bet === win) e.remember('fight', l, false); } yield 4; }
    else { for (const p of e.crowd) if (p.state === 'script') { p.base = 'nervous'; p.char.setExpression(1); } for (const p of [a, b]) if (p.state === 'script' && !p.dead && P.weapon === 'fists') { p.state = 'fight'; p.target = P.ped; } yield 1.5; for (const p of e.crowd) if (p.state === 'script') p.flee(e.me); yield 20; }
  } },

  { id: 'lifter', w: 1, near: 60, make(e) { const H = e.sp.half + 2.5; e.kid = e.person(0, H, e.sp.h, { look: man({ body: 'Male_Adult_14' }), nm: 'Shoplifter', health: 60 }); e.boss = e.person(-3.5, H, e.sp.h, { look: man({ cast: 'staff' }), nm: 'Shop owner' }); e.kid.char.hold(thing('goods', true)); e.kid.carry = true; e.focus = e.kid; },
    *run(e) {
      const { g, kid: k, boss: o } = e, P = e.P; e.run(k, 5.2, true); o.goal = { x: k.pos.x, z: k.pos.z, sp: 4.9 }; e.say(o, 'Stop him! He\'s got half my shelf in that bag!', 'yell'); let t = 0; const chase = () => { if (o.state === 'script' && t < 26) o.goal = { x: k.pos.x, z: k.pos.z, sp: t < 12 ? 4.9 : 3.4, r: 2 }; };
      const c = yield* e.ask(() => e.by(k, 2.3), ['Grab him', 'Let him run'], () => { t += e.dt; k.pace = t < 20 ? 5.2 : 4.3; chase(); return t > 45 || t > 8 && e.d > 90 || downed(k) || k.state !== 'script'; });
      if (c === 1) { P.act('shrug', 1.4); yield 3; e.say(o, 'You just stood there!', 'point'); yield 3; return; }
      const fell = downed(k) || k.state !== 'script'; if (c < 0 && !fell) { o.goal = null; o.base = 'winded'; e.focus = o; e.say(o, 'I\'m sixty-two... I can\'t be doin\' this...'); yield 4; return; }
      if (!fell) {
        k.goal = null; k.carry = false; k.base = 'nervous'; k.face = P.ped; k.char.setExpression(1); e.hand('grab', 1.2, k); g.audio.slap(); e.say(k, 'Yo, chill! It\'s diapers and a hoagie, man. I got a kid.', 'plead', 3); t = 0;
        const d = yield* e.ask(() => e.by(k, 3), ['Hold him for the owner', 'Let him go', 'Take the bag yourself'], () => (t += e.dt) > 14 || downed(k) || k.state !== 'script' || e.d > 8);
        if (d === 1 || d < 0) { P.act('point', 1.1); if (d === 1) { e.say(k, 'I won\'t forget this!', 'agree', 1); e.remember('kid', k, true); } yield 0.7; e.run(k, 5.6); e.focus = o; t = 0; yield () => { chase(); return (t += e.dt) > 6 || !o.goal || near(o.pos, e.me, 5); }; o.goal = null; o.face = P.ped; e.say(o, 'You let him go? You\'re barred! Barred for life!', 'argue', 3); if (d === 1) e.remember('shop', o, false); yield 3.5; return; }
        if (d === 2) { e.hand('grab', 0.7, k); yield 0.4; k.char.hold(null); P.health = Math.min(100, P.health + 40); e.pay(35); e.note('One hoagie, eaten. The rest is worth <b>$35</b>.'); g.crime('robbery', 1, e.me.x, e.me.z); e.say(k, 'That\'s cold. That\'s so cold.', 'shrug'); e.remember('kid', k, false); yield 1.4; e.run(k, 5); yield 3; return; }
        P.act('grab', 3); t = 0; o.goal = null; yield () => { if (!o.goal && !near(o.pos, k.pos, 2.3)) o.goal = { x: k.pos.x + 1, z: k.pos.z, sp: 4.4, r: 1.6 }; if (!P.gesture && e.by(k, 2.5) && P.ped.speed < 0.5) P.act('grab', 3); return near(o.pos, k.pos, 2.4) || (t += e.dt) > 12 || k.state !== 'script' || e.d > 12; }; P.endGesture(); o.goal = null; if (e.d > 12 || k.state !== 'script') { if (k.state === 'script') e.run(k, 5.6); yield 2; return; }
      } else { k.char.hold(null); t = 0; const m = e.lay('goods', k.pos); e.focus = m; yield () => { chase(); return near(o.pos, m.pos, 3) || (t += e.dt) > 15; }; o.goal = null; e.take(m); if (t > 15) return; }
      o.face = P.ped; e.focus = o; k.char.hold(null); e.say(o, 'Every week with this guy! Here, for your trouble. And a hoagie.', 'give', 3); e.pay(45); P.health = Math.min(100, P.health + 30); e.remember('shop', o, true); if (!fell) e.remember('kid', k, false); yield 1.8; if (k.state === 'script' && !downed(k)) { e.say(k, 'Yeah, yeah. Diapers, man.', 'shrug'); } yield 2.5;
    } },

  { id: 'drunk', w: 1, car: 2, foot: 1, night: 1, make(e) { e.p = e.person(0, e.sp.half + 1.2, e.sp.h - Math.PI / 2, { base: 'sway', nm: 'Drunk', poor: true }); e.focus = e.p; },
    *run(e) {
      const { g, p } = e, P = e.P, D = e.S.dest(200, 480), n = R.int(40, 130); let t = 0, k = -1; e.say(p, pick(['Yo... yo! You got a car? I love your car.', 'I had two beers. Two... pitchers. You drivin\'?', 'Which way\'s home? Don\'t say Jersey.'])); p.face = { pos: e.me }; e.opts = () => e.stopped(p) ? [['Drive them home', () => { k = 0; }], ['Not in this car', () => { k = 1; }]] : e.by(p, 2.3) ? [['Pay for a cab ($15)', () => { k = 2; }], ['Go through their pockets', () => { k = 3; }]] : null;
      yield () => { p.face.pos = e.me; return k >= 0 || (t += e.dt) > 100 || downed(p) || p.state !== 'script'; }; e.opts = null; if (k < 0) return;
      if (k === 1) { e.say(p, 'S\'fair. I wouldn\'t either.', 'shrug'); yield 3; return; }
      if (k === 2) { if (g.state.cash < 15) { e.note('You don\'t have $15 on you.'); yield 1; return; } e.hand('phone', 2, p); yield 2; e.pay(-15); e.say(p, 'You\'re my best friend. Who are you?', 'agree', 2.5); e.remember('drunk', p, true); p.base = 'heave'; yield 4; p.base = 'sway'; yield 2; return; }
      if (k === 3) { e.hand('lift', 0.95, p); yield 0.6; e.pay(n); e.note(`Took <b>${fmtMoney(n)}</b>.`); g.crime('robbery', 1, e.me.x, e.me.z); e.say(p, 'Hey... that tickles.', 'laugh'); e.remember('drunk', p, false); yield 3; return; }
      let sick = 0, said = 0; t = 0; const r = yield* e.ride(p, D, `Get them home to <b>${D.n}</b>. Drive gently.`, (dt, rough) => { t += dt; sick += dt * 0.75 + rough * dt * 26; if (said === 0 && t > 5) { said = 1; e.say(p, 'You know what I love? Everybody. Except Dallas.'); } if (said < 2 && sick > 45) { said = 2; p.char.setExpression(1); e.say(p, 'Ohhh. Easy on the turns, chief.'); } if (said < 3 && sick > 75) { said = 3; e.say(p, 'It\'s comin\' up. It\'s comin\' up!'); } return sick > 100 ? 'sick' : null; });
      if (!r) { yield 1; return; } const v = P.vehicle; if (r === 'sick') { p.beat = { anim: 'heave', t: 2 }; g.hud.subtitle('<b>Drunk:</b> Hhhurgh.', 2.5); e.pay(-Math.min(40, g.state.cash)); e.note('All over the seats. Cleaning: <b>$40</b>.', 5); if (v) { v.vx *= 0.3; v.vz *= 0.3; } yield 1; e.out(p); p.base = 'heave'; yield 5; e.say(p, 'I feel great now. I\'ll walk.'); yield 2; return; }
      e.out(p); const tip = Math.round(75 - sick * 0.4); p.face = { pos: e.me }; e.pay(tip); e.say(p, `Home sweet home. ${sick < 35 ? 'Smoothest ride of my life.' : 'I left my stomach on Broad Street.'} Here.`, 'give', 3); e.remember('drunk', p, true); p.base = 'sway'; yield 4;
    } },

  { id: 'suspect', w: 0.9, near: 60, make(e) { const H = e.sp.half + 2.5; e.s = e.person(0, H, e.sp.h, { look: man({ body: 'Male_Adult_07', tintShirt: '#d77a2a' }), role: 'thief', health: 70, nm: 'Suspect' }); e.c = e.person(-13, H, e.sp.h, { look: man({ cast: 'cop' }), role: 'cop', health: 110, nm: 'Officer' }); e.focus = e.s; },
    *run(e) {
      const { g, s, c } = e, P = e.P; e.run(s, 5.8, true); let t = 0, near1 = false; const chase = () => { if (c.state === 'script' && !(c.down > 0)) c.goal = { x: s.pos.x, z: s.pos.z, sp: 5.1, r: 1.7 }; }, copHit = () => e.hit(c) || downed(c) || g.police.stars > 0;
      e.say(c, 'Stop! Police! Every time, with the runnin\'...', 'yell'); const got = () => downed(s) || s.state !== 'script';
      const k = yield* e.ask(() => e.by(s, 2.2), ['Tackle him', 'Step aside'], () => { t += e.dt; chase(); if (!near1 && e.d < 9) { near1 = true; e.say(s, 'You ain\'t seen nothin\'!'); } s.pace = t < 25 ? 5.8 : 4.8; return got() || copHit() || t > 60 || (near1 || t > 14) && e.d > 24; }); if (k === 0) e.tackle(s); yield 0.2;
      const cuff = function* () { e.focus = s; if (!s.dead) { s.down = 9; if (!s.lying) s.knock(Math.sin(s.h), Math.cos(s.h), 1.5); s.react = null; } t = 0; yield () => { c.goal ||= { x: s.pos.x, z: s.pos.z, sp: 5, r: 1.2 }; if (!s.dead) s.down = Math.max(s.down, 3); return near(c.pos, s.pos, 1.6) || (t += e.dt) > 14 || copHit(); }; c.goal = null; if (copHit() || t > 14) return false; c.face = s; c.base = 'cuff'; for (let i = 0; i < 3; i++) { if (!s.dead) s.down = 4; yield 0.8; } c.base = 'idle'; return true; };
      const angry = function* () { if (!g.police.stars) g.crime('assaultcop', 1, e.me.x, e.me.z, true); if (!downed(c)) { c.state = 'fight'; c.target = P.ped; c.weapon = 'pistol'; c.char.hold(makePistol()); } if (!got()) { e.say(s, 'My man! I owe you one!'); e.remember('runner', s, true); } yield 20; };
      if (copHit()) { yield* angry(); return; }
      if (got()) { if (yield* cuff()) { c.face = P.ped; if (k === 0 || e.hit(s)) { e.say(c, 'Nice hit. You ever think about the academy? ...Didn\'t think so.', 'talk', 3); g.profile(-6); e.pay(80); e.note('Tip line reward <b>$80</b>. The police think a little better of you.'); e.remember('runner', s, false); } else e.say(c, 'And stay down.', 'point'); yield 3; } else if (copHit()) yield* angry(); return; }
      if (t > 60 || !near(c.pos, e.me, 70)) { yield 1; return; }
      // he's round the corner. The officer comes to you
      e.focus = c; t = 0; yield () => { c.goal = { x: e.me.x, z: e.me.z, sp: 4.8, r: 2.6 }; return near(c.pos, e.me, 2.8) || (t += e.dt) > 14 || !!P.vehicle || copHit(); }; c.goal = null; if (copHit()) { yield* angry(); return; } if (t > 14 || P.vehicle) return; c.face = P.ped; c.base = 'winded'; e.say(c, 'Orange shirt... which way\'d he go?', 'talk', 2.5); t = 0;
      const a = yield* e.ask(() => e.by(c, 4.5), ['Point the way', 'Never saw him'], () => (t += e.dt) > 9 || e.d > 9 || copHit()); if (copHit()) { yield* angry(); return; } c.base = 'idle';
      if (a === 0) { e.hand('point', 1.2); e.say(c, 'Got it. Stay safe.'); g.profile(-4); e.remember('runner', s, false); chase(); t = 0; yield () => { chase(); return (t += e.dt) > 8; }; if (R() < 0.7) { e.pay(50); e.note('They got him. Tip line reward <b>$50</b>.'); } }
      else if (a === 1) { e.hand('shrug', 1.5); yield 1.3; if (R() < 0.75 + charm(g) * 0.3) { e.say(c, 'Nobody ever sees nothin\' in this city.', 'shrug'); e.remember('runner', s, true); yield 1.5; } else { e.say(c, 'He ran right past you. You think I\'m stupid?', 'point'); yield 1.4; g.police.witness(1, e.me.x, e.me.z); e.remember('runner', s, true); yield 1; } }
      else { e.say(c, 'Yeah, thanks for nothin\'.', 'shrug'); yield 2; }
    } },

  { id: 'wallet', w: 1, near: 13, foot: 2, make(e) { const H = e.sp.half + 2.2, q = e.sp.at(0, H); e.m = e.prop('wallet', q.x, q.z); e.focus = e.m; e.o = e.person(e.sp.dir * 16, H, e.sp.h, { nm: 'Owner' }); e.o.goal = { ...e.sp.at(e.sp.dir * 32, H), sp: 0.7 }; e.life = 170; },
    *run(e) {
      const { g, m, o } = e, n = R.int(60, 240), nm = o.look.female ? pick(['Denise', 'Colleen', 'Tasha', 'Mei']) : pick(['Vinny', 'Marcus', 'Hector', 'Sean']); g.hud.subtitle('There\'s a wallet on the sidewalk.', 3.5); let t = 0; o.nm = nm;
      const c = yield* e.ask(() => e.by(m, 1.7), ['Pick up the wallet', 'Just take the cash'], () => (t += e.dt) > 60); if (c < 0) return; e.hand('pickup', 0.8); yield 0.4; e.take(m); o.base = 'nervous'; o.goal = null; e.focus = o; const saw = near(o.pos, e.me, 12);
      if (c === 1) { e.pay(n); e.note(`<b>${fmtMoney(n)}</b>, and ${nm}'s SEPTA card in the trash.`); if (saw || R() < 0.5) { yield 1.2; e.say(o, 'Hey! That\'s mine! I see you!', 'point'); e.remember('wallet', o, false); g.crime('theft', 1, e.me.x, e.me.z); } yield 3; return; }
      e.note(`${nm}'s license, <b>${fmtMoney(n)}</b> and a SEPTA card. ${nm} is right up the block, patting every pocket.`, 6); t = 0;
      const k = yield* e.ask(() => e.by(o, 2.6), ['Give it back', `Say nothing (${fmtMoney(n)})`], () => (t += e.dt) > 90 || e.d > 90 || downed(o)); if (k !== 0) { e.pay(n); e.note(`Kept <b>${fmtMoney(n)}</b>.`); if (k === 1) { e.hand('shrug', 1.3); e.say(o, 'You didn\'t see a wallet around here, did you?', 'plead', 3); } yield 3; return; }
      o.face = e.P.ped; e.hand('give', 0.9, o); o.beat = { anim: 'give', t: 0.9 }; yield 0.8; const f = Math.round(n * 0.25 / 5) * 5; e.pay(f); e.say(o, `It's all still in here?! In Philly?! Take ${fmtMoney(f)}. I insist.`, 'laugh', 3.5); o.char.setExpression(2); e.remember('wallet', o, true); g.skill('charisma', 1); yield 4;
    } },

  { id: 'parked', w: 0.9, curb: 1, lane: 1, make(e) {
    const H = e.sp.half, L = e.sp.lane; e.in = e.car(pick(['sedan', 'compact', 'suv']), 0, H - 1.3); e.v = e.car(pick(['muscle', 'suv', 'pickup']), 1.2, Math.min(L, H - 3.7)); e.v.lightsOn = 1; e.a = e.person(-0.5, H + 1.6, e.sp.h, { nm: 'Boxed-in driver', base: 'argue' }); e.b = e.person(0.55, H + 1.6, e.sp.h + Math.PI, { nm: 'Double-parker', base: 'shrug', look: man({ body: 'Male_Adult_08' }) }); e.a.face = e.b; e.b.face = e.a; e.focus = e.a; let t = 2; e.tick = (dt) => { if ((t -= dt) > 0 || e.quiet) return; t = 3; const q = e.a.base; e.a.base = e.b.base; e.b.base = q; };
  }, *run(e) {
    const { g, a, b, v } = e, P = e.P, x0 = v.x, z0 = v.z; e.say(a, 'Two minutes? You been "two minutes" for a half hour!'); let t = 0; yield 2.5; e.say(b, 'I\'m gettin\' a coffee! It\'s Philly! Where else am I gonna park?'); const moved = () => hyp(v.x - x0, v.z - z0) > 9, bad = () => a.state !== 'script' || b.state !== 'script';
    const c = yield* e.ask(() => e.by(a, 3.4) || e.by(b, 3.4), ['Talk it out', 'Egg them on'], () => (t += e.dt) > 70 || moved() || bad());
    if (moved()) { e.quiet = true; a.base = 'idle'; b.base = 'yell'; e.say(b, 'Yo! My car! That\'s my car!', 'yell'); e.remember('parked', b, false); yield 1.5; e.say(a, 'Ha! Problem solved! I love this city!', 'laugh', 2); e.remember('parked', a, true); yield 1.5; if (P.vehicle === v) v.stolen = true; yield* e.leave(a, e.in); return; }
    if (c === 0) { e.hand('calm', 1.8, b); e.quiet = true; a.base = b.base = 'listen'; g.hud.subtitle(`<b>${P.lead.name}:</b> Just pull it up ten feet. Then get your coffee.`, 2.8); yield 2.2; if (bad()) return; if (R() < 0.6 + charm(g)) { e.say(b, 'Fine. FINE. Ten feet. You people are animals.', 'agree', 2); yield 1.6; e.say(a, 'Thank you! One normal person in this city.', 'agree', 2); e.remember('parked', a, true); g.skill('charisma', 3); e.pay(20); yield* e.leave(b, v); yield 0.5; yield* e.leave(a, e.in); return; } e.say(b, 'Who are you, the PPA? Mind your business!', 'argue', 2); yield 1; b.face = P.ped; b.goal = { x: e.me.x, z: e.me.z, sp: 1.6, r: 1.1 }; let k = 0; yield () => !b.goal || (k += e.dt) > 2; if (near(b.pos, e.me, 1.8) && !P.vehicle) { b.char.anim = ''; b.beat = { anim: 'push', t: 0.6 }; yield 0.2; P.ped.char.jolt(e.me.x - b.pos.x, e.me.z - b.pos.z, 5); g.audio.thud?.(e.me.x, e.me.z, 0.5); } b.goal = null; yield 5; return; }
    if (c === 1) { e.hand('yell', 1.6); e.quiet = true; g.hud.subtitle(`<b>${P.lead.name}:</b> You gonna let him talk to you like that?`, 2.5); yield 1.5; if (bad()) return; e.say(a, 'You know what? No. No I ain\'t.'); a.state = b.state = 'fight'; a.target = b; b.target = a; a.attackT = 0.3; b.attackT = 0.7; t = 0; yield () => (t += e.dt) > 14 || downed(a) || downed(b); yield 1; const l = downed(a) ? a : b, w = l === a ? b : a; if (w.state === 'fight') { w.state = 'script'; w.base = 'winded'; } if (!l.dead) l.react = () => l.flee(w.pos); g.hud.subtitle('<b>Neighbor:</b> I\'m callin\' the cops on all three of youse!', 3); if (R() < 0.35) g.police.report(1, e.me.x, e.me.z); e.remember('fight', l, false); yield 4; }
  } },

  { id: 'busker', w: 0.9, wide: 1, make(e) {
    const H = e.sp.half + 3.4, q = e.sp.at(0, H - 1.25); e.p = e.person(0, H, e.sp.h - Math.PI / 2, { look: man({ body: 'Male_Adult_10' }), base: 'play', nm: 'Trombone player' }); e.p.char.hold(makeInstrument('trombone')); e.hat = e.prop('hat', q.x, q.z); e.focus = e.p; e.crowd = [[-1.6, 1.5], [0.2, 2.5], [1.5, 1.7]].map(([d, o]) => { const p = e.person(d, H - o, 0, { base: pick(['listen', 'clap', 'dance', 'photo']) }); p.face = e.p; return p; }); e.tick = () => { if (!e.quiet && e.p.state === 'script') e.g.audio.setBand(e.d * 1.6); };
  }, *run(e) {
    const { g, p, hat, crowd } = e, P = e.P; let t = 0; g.hud.subtitle('A trombone player is working the corner.', 3); let tips = 0;
    while (true) {
      const c = yield* e.ask(() => e.by(hat, 2) && g.time > (e.busy || 0), ['Tip $5', 'Tip $20', 'Take the hat'], () => (t += e.dt) > 100 || p.state !== 'script' || downed(p)); if (c < 0) break;
      if (c < 2) { const n = c ? 20 : 5; if (g.state.cash < n) { e.note('You don\'t have that on you.'); e.busy = g.time + 2; continue; } e.hand('pickup', 0.8); yield 0.4; e.pay(-n); tips += n; e.say(p, c ? 'Twenty! This one goes out to you, my friend!' : 'Bless you. God bless Philly.'); p.beat = { anim: 'agree', t: 1.4 }; if (c) for (const o of crowd) o.base = 'dance'; if (tips >= 20 && !e.known) { e.known = true; e.remember('busker', p, true); g.skill('charisma', 1); } e.busy = g.time + 6; continue; }
      e.hand('pickup', 0.8); yield 0.4; e.take(hat); e.quiet = true; e.pay(R.int(28, 60) + tips); e.note('Took the hat and what was in it.'); g.crime('robbery', 1, e.me.x, e.me.z); e.say(p, 'Hey! That\'s my hat! Come here!'); e.remember('busker', p, false); for (const o of crowd) { o.base = 'yell'; o.face = P.ped; } yield 0.5; if (p.state === 'script') { p.state = 'fight'; p.target = P.ped; p.attackT = 0.6; } yield 15; break;
    }
  } },

  // somebody from before
  { id: 'again', w: 3, foot: 2, near: 40, ok: (S) => S.st.met.some((m) => S.st.n - m.at >= 3), make(e) {
    const s = e.S.st, m = e.m = s.met.find((q) => s.n - q.at >= 3); e.p = e.person(0, e.sp.half + 2.5, e.sp.h, { look: m.look, nm: m.nm }); e.focus = e.p; if (!m.good) { e.f = e.person(1.2, e.sp.half + 2.8, e.sp.h, { look: man({ body: 'Male_Adult_17' }), nm: 'Friend' }); } e.life = 90;
    const walk = (p, o) => { if (p.state === 'script' && !p.stay && !e.P.vehicle) p.goal = near(p.pos, e.me, 2.4 + o) ? null : { x: e.me.x, z: e.me.z, sp: 1.9 }; p.face = e.P.ped; }; e.tick = () => { if (e.hold) return; walk(e.p, 0); if (e.f) walk(e.f, 1); };
  }, *run(e) {
    const { g, p, m, f } = e, P = e.P, B = BACK[m.key], s = e.S.st, forget = () => { s.met = s.met.filter((q) => q !== m && !(q.key === m.key && q.at === m.at)); }; yield 0.2; if (!B || !(m.good ? B.good : B.bad)) { forget(); return; }
    e.say(p, m.good ? 'Yo! Hold up! It\'s you!' : 'Hey! You! Don\'t you walk away!', m.good ? 'wave' : 'point', 2); let t = 0; yield () => near(p.pos, e.me, 3) && !P.vehicle || (t += e.dt) > 45 || p.state !== 'script'; if (t > 45 || p.state !== 'script') { if (p.state !== 'script') forget(); return; } e.hold = true; p.goal = null; if (f) f.goal = null; forget();
    if (m.good) { const [line, n] = B.good; e.say(p, line, 'talk', 3); p.char.setExpression(2); t = 0; const c = yield* e.ask(() => e.by(p, 3.4), [`Take it (${fmtMoney(n)})`, 'You don\'t owe me nothing'], () => (t += e.dt) > 12 || e.d > 9); if (c === 0) { e.hand('give', 0.9, p); p.beat = { anim: 'give', t: 0.9 }; e.pay(n); yield 1; e.say(p, 'We\'re even. Go Birds.', 'wave', 2); } else if (c === 1) { e.hand('wave', 1.5, p); e.say(p, 'See? That\'s class. That\'s South Philly class.', 'agree', 2.5); g.skill('charisma', 4); } yield 2.5; return; }
    const n = Math.min(300, R.int(9, 18) * 10); p.char.setExpression(3); if (f) { f.base = 'angry'; f.char.setExpression(3); } p.base = 'angry'; e.say(p, B.bad, 'point', 3); t = 0; const c = yield* e.ask(() => e.by(p, 4), [`Make it right (${fmtMoney(n)})`, 'Walk away'], () => (t += e.dt) > 9 || e.d > 8 || p.state !== 'script');
    if (c === 0 && g.state.cash >= n) { e.hand('give', 0.9, p); p.beat = { anim: 'give', t: 0.9 }; yield 0.8; e.pay(-n); p.char.setExpression(0); e.say(p, 'Alright. That\'s all I wanted. We\'re square.', 'agree'); yield 3; return; }
    e.say(p, c === 0 ? 'You ain\'t even got it on you! Get \'em!' : 'Oh, now you wanna walk? Get \'em!'); for (const q of [p, f]) if (q && !downed(q)) { q.state = 'fight'; q.target = P.ped; q.attackT = 0.5 + R() * 0.6; } yield 22;
  } },
];

// ---------------- choosing, placing and clearing away ----------------
export class Events {
  constructor(G) {
    this.g = G; this.ev = null; this.wait = 80; this.tryT = 0; this.outs = []; this.litter = [];
    G.events.on('pedHurt', (p, dmg, from) => { const e = this.ev; if (e && (from?.isPlayer || from === G.player.ped) && e.peds.includes(p)) (e.struck ||= []).push(p); });
    G.events.on('lifeEnd', () => this.stop());
  }
  get st() { return this.g.state.events ??= { n: 0, last: [], met: [], helped: 0, crossed: 0 }; }
  seats(v) { return (v.T.seats ?? 4) >= 2 && !v.T.bike && !v.T.bus && !v.boat && !v.dead; }
  // nothing else going on: no job, race, ride, police or water
  calm() { const g = this.g, P = g.player, F = g.features; return !g.missions.active && !g.interact.act && !g.police.stars && !P.dead && !g.inside && !g._fade && P.pos.z < 2000 && !P.vehicle?.boat && !F.trains?.ride && !F.water?.swim && !F.gangs?.fighting?.(); }
  // a stretch of street lo to hi metres away that you can't see, with the room this event needs
  spot(def, lo, hi) {
    const g = this.g, T = g.traffic, P = g.player.pos, V = g.player.vehicle, cam = g.camera.position, L = T.graph.list.filter((n) => hyp(n.x - P.x, n.z - P.z) < hi + 60); if (!L.length) return null;
    for (let k = 0; k < 14; k++) {
      const a = pick(L), b = pick(a.edges); if (!b) continue; const leg = T.legFor(a, b), s = R.range(10, leg.len - (def.ahead ? 24 : 10)), line = leg.axis === 'x' ? a.x : a.z, half = roadHalf(leg.axis, line), lane = laneOff(line), d = { x: leg.dx, z: leg.dz }, r = { x: -leg.dz, z: leg.dx }, c = T.pointOn(leg, s, {});
      const at = (ds, out) => ({ x: c.x + d.x * ds + r.x * (out - lane), z: c.z + d.z * ds + r.z * (out - lane) }), m = at(0, def.road ? lane : half + 2), dist = hyp(m.x - P.x, m.z - P.z); if (dist < lo || dist > hi) continue;
      if (V && V.speed > 6 && ((m.x - P.x) * V.vx + (m.z - P.z) * V.vz) / (dist * V.speed) < 0.35) continue; // on the way you're going
      if (dist < 105 && g.inView(m.x, 1, m.z, 4) && !colliders.segmentBlocked(cam.x, cam.z, m.x, m.z, 3)) continue;
      const clear = (q, w = 0.5) => { const y = heightAt(q.x, q.z); return y > -0.4 && y < 0.35 && !colliders.resolveCircle({ x: q.x, z: q.z }, w, y + 1); };
      if (def.road ? !clear(c, 1) || g.vehicles.some((v) => near(v, c, 12)) : ![[0, 2.5], [-1.4, 2.5], [1.4, 2.5], ...(def.wide ? [[-2.4, 2.5], [2.4, 2.5], [0, 1], [1.6, 1.2], [-1.5, 1.2]] : [])].every(([x, y]) => clear(at(x, half + y)))) continue;
      let out = null; if (def.curb) { // room at the curb: ordinary parked cars nobody can see make way
        const c0 = at(0, half - 1.3), c1 = at(12, half - 1.3), l0 = at(1.2, lane); out = g.vehicles.filter((v) => near(v, c0, 7) && v.mode !== 'traffic' || def.ahead && v.mode !== 'traffic' && near(v, c1, 9) || def.lane && near(v, l0, 7)); if (!clear(c0, 0.9) || out.some((v) => v.mode !== 'parked' || v.keep || v.owned || v.T.boat || !T.parked.includes(v) || g.inView(v.x, 1, v.z, 3) && hyp(v.x - P.x, v.z - P.z) < 120)) continue;
      }
      if (g.missions.available().some((q) => near(q, m, 14))) continue;
      out?.forEach((v) => { v.x = 1e6; }); T.parked = T.parked.filter((v) => { if (v.x < 1e5) return true; T.despawn(v); return false; });
      return { a, b, leg, s, half, lane, d, r, at, h: Math.atan2(d.x, d.z), dir: R() < 0.5 ? 1 : -1, street: streetName(leg.axis, line) || 'Broad St' };
    }
    return null;
  }
  dest(lo, hi) { const P = this.g.player.pos, d = (q) => hyp(q[0] - P.x, q[1] - P.z), o = HOMES.filter((q) => d(q) > lo && d(q) < hi), q = o.length ? pick(o) : HOMES.reduce((a, b) => Math.abs(d(a) - hi) < Math.abs(d(b) - hi) ? a : b);
    // the closest bit of road, so there is always somewhere to pull over
    let best = null, bd = 1e9; for (const a of this.g.traffic.graph.list) if (hyp(a.x - q[0], a.z - q[1]) < 160) for (const b of a.edges) { const L = this.g.traffic.legFor(a, b), p = this.g.traffic.pointOn(L, clamp((q[0] - L.p0.x) * L.dx + (q[1] - L.p0.z) * L.dz, 0, L.len), {}), e = hyp(p.x - q[0], p.z - q[1]); if (e < bd) { bd = e; best = p; } }
    return { x: (best || q).x ?? q[0], z: (best || q).z ?? q[1], n: q[2] }; }
  // car: 1 on wheels as well as on foot (default), 2 only when driving; foot: 2 only when walking
  fits(def) { const V = this.g.player.vehicle, h = this.g.env.hour; if (def.ok && !def.ok(this) || this.st.last.includes(def.id)) return false; if (V ? def.foot === 2 || !this.seats(V) && def.car === 2 : def.car === 2 && !def.foot) return false; return !def.night || h > 17 || h < 5 || R() < 0.3; }
  begin(id) {
    const V = this.g.player.vehicle, fast = V && V.speed > 6, L = id ? EVENTS.filter((d) => d.id === id) : EVENTS.filter((d) => this.fits(d)); if (!L.length) return false; let k = R() * L.reduce((a, d) => a + d.w, 0); const def = L.find((d) => (k -= d.w) <= 0) || L[0];
    const sp = def.road ? this.spot(def, 80, 190) : this.spot(def, fast ? 85 : 38, fast ? 190 : 95); if (!sp) return false;
    const e = new Scene(this, def, sp); try { def.make(e); } catch (x) { e.close(); throw x; } this.ev = e; const s = this.st; s.last.push(def.id); while (s.last.length > 4) s.last.shift(); return true;
  }
  stop() { const e = this.ev; if (!e) return; this.ev = null; this.wait = (e.met ? 170 : 60) + R() * 130; try { e.gen?.return(); } finally { e.close(); } }
  // ease a car from the curb into the lane and hand it to the traffic
  pullOut(v, delay = 0.6) { this.outs.push({ v, t: -delay }); }
  pulling(dt) {
    const g = this.g, T = g.traffic;
    for (const o of [...this.outs]) {
      const v = o.v, drop = () => this.outs.splice(this.outs.indexOf(o), 1); if (!g.vehicles.includes(v) || v.dead || v.mode === 'player' || v.mode === 'traffic') { drop(); continue; } if ((o.t += dt) < 0) continue;
      if (!o.to) { // which street and which way
        const dx = Math.round(Math.sin(v.h)), dz = Math.round(Math.cos(v.h)), line = Math.round((dx ? v.z : v.x) / 100) * 100, p = dx ? v.x : v.z, d = dx || dz, a = d > 0 ? Math.floor(p / 100) * 100 : Math.ceil(p / 100) * 100, A = T.graph.nodes.get(dx ? a + ',' + line : line + ',' + a), B = T.graph.nodes.get(dx ? a + d * 100 + ',' + line : line + ',' + (a + d * 100)); if (Math.abs(dx) + Math.abs(dz) !== 1 || !A || !B || !A.edges.includes(B)) { v.keep = false; T.adopt(v); drop(); continue; }
        const leg = T.legFor(A, B), s = (v.x - leg.p0.x) * leg.dx + (v.z - leg.p0.z) * leg.dz; o.A = A; o.B = B; o.leg = leg; o.s0 = Math.max(0, s); o.s1 = Math.min(leg.len - 1, Math.max(1, s + 13)); o.k = 0; o.sp = 0; o.from = { x: v.x, z: v.z, h: v.h }; o.to = T.pointOn(leg, o.s1, {}); v.vx = v.vz = 0;
      }
      const e = o.to, L = Math.max(2, hyp(e.x - o.from.x, e.z - o.from.z)), fx = o.leg.dx, fz = o.leg.dz, P = g.player, busy = g.vehicles.some((c) => { if (c === v) return false; const a = (c.x - v.x) * fx + (c.z - v.z) * fz, b = Math.abs((c.x - e.x) * fz - (c.z - e.z) * fx); if (a > 2 && a < 9.5 && b > 1.9 && b < 5) o.tight = true; return b < 1.9 && a > -13 && a < 8 && !(c.speed < 0.3 && a < -3); }), foot = !P.vehicle && near(P.pos, { x: v.x + fx * 3.6, z: v.z + fz * 3.6 }, 2.2);
      if (o.k === 0 && busy) { if ((o.w = (o.w || 0) + dt) > 25) { v.keep = false; T.adopt(v); drop(); } continue; } o.sp += ((foot ? 0 : 6.5) - o.sp) * Math.min(1, dt * 1.1); o.k = Math.min(1, o.k + o.sp * dt / L); const k = o.k, j = Math.min(1, k * (o.tight ? 2.3 : 1.3)), q = j * j * (3 - 2 * j), al = (e.x - o.from.x) * fx + (e.z - o.from.z) * fz, sx = e.x - o.from.x - al * fx, sz = e.z - o.from.z - al * fz, ox = v.x, oz = v.z; v.x = o.from.x + fx * al * k + sx * q; v.z = o.from.z + fz * al * k + sz * q; const l = hyp(v.x - ox, v.z - oz); if (l > 1e-4) v.h += angDiff(v.h, Math.atan2(v.x - ox, v.z - oz)) * Math.min(1, dt * 7); v.wheelSpin += l / 0.36; v.y = heightAt(v.x, v.z);
      if (k >= 1) { v.mode = 'traffic'; v.ai = { leg: o.leg, s: o.s1, speed: o.sp, prev: o.A, cur: o.B, next: null, wait: 0 }; v.driverLook = true; const i = T.parked.indexOf(v); if (i >= 0) T.parked.splice(i, 1); if (!T.cars.includes(v)) T.cars.push(v); if (!this.ev?.cars.includes(v)) v.keep = false; drop(); }
    }
  }
  update(dt) {
    const g = this.g, P = g.player; if (g.inside) { if (this.ev) this.stop(); return; }
    this.pulling(dt);
    for (const o of [...this.litter]) { o.t += dt; const p = o.m.position, d = hyp(p.x - P.pos.x, p.z - P.pos.z); if (d > 90 || o.t > 8 && (d > 40 || !g.inView(p.x, p.y, p.z, 1)) || o.t > 90) { g.scene.remove(o.m); this.litter.splice(this.litter.indexOf(o), 1); } }
    const e = this.ev;
    if (e) { const act = g.interact.act; let over = g.missions.active || act && act !== e.act; if (!over) try { over = e.step(dt); } catch (x) { over = true; console.error('event ' + e.id, x); } if (over && this.ev === e) this.stop(); return; }
    if (!this.calm()) return; this.wait -= dt; if (this.wait > 0 || (this.tryT -= dt) > 0) return; this.tryT = 0.6; this.begin();
  }
  onFoot() { const e = this.ev; if (!e?.opts || e.act || this.g.player.gesture?.lock) return null; return e.opts()?.map((o) => [...o, { first: true }]); }
  inCar() { const e = this.ev; return e?.opts && !e.act ? e.opts() : null; }
  icons() { const e = this.ev; if (!e || e.act || !e.def) return []; const p = e.where; return [{ x: p.x, z: p.z, c: '#e9e4d8', t: '', small: true, label: 'Something going on' }]; }
  brief() { return [['Street events', 'Purse snatchers, breakdowns, an armored truck. A plain white dot on the map is something happening nearby. Help, walk past, or make it worse. People remember.']]; }
  stats() { const s = this.st; return [['Strangers helped / crossed', `${s.helped} / ${s.crossed}`]]; }
}
