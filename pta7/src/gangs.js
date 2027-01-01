// Territory: three crews hold twelve corners. Beat a crew off its corner, hold it through three waves and it is yours:
// your own people stand there, it earns every day, and now and then the old owners want it back.
import * as THREE from 'three';
import { POSES, makePistol, hasBody } from './character.js';
import { Builder } from './kit.js';
import { Vehicle } from './vehicles.js';
import { heightAt } from './city.js';
import { blockRect, route, roadHalf, colliders } from './map.js';
import { R, clamp, angDiff, hyp, fmtMoney } from './util.js';

// back against the wall, arms folded, one foot up on the brick
const LEAN = (s) => ({ LeftUpLeg: [0.1, -0.97, 0.24], LeftLeg: [0.02, -0.98, 0.16], RightUpLeg: [-0.12, -0.8, 0.58], RightLeg: [-0.02, -0.72, -0.69], RightFoot: [0, -0.8, 0.45], Spine: [0, 0.99, -0.04], Neck: [0.05 * s, 0.97, 0.16], LeftArm: [0.34, -0.82, 0.3], LeftForeArm: [-0.84, -0.02 + 0.02 * s, 0.52], LeftHand: [-0.95, 0.05, 0.2], RightArm: [-0.34, -0.78, 0.36], RightForeArm: [0.8, 0.1 + 0.02 * s, 0.6], RightHand: [0.95, 0, 0.2] });
POSES.lean = { dur: 4, frames: [{ t: 0, hy: -0.05, d: LEAN(0) }, { t: 2, hy: -0.055, d: LEAN(1) }, { t: 4, hy: -0.05, d: LEAN(0) }] };

const CREWS = {
  dock: { name: 'Dockhands', home: 'Northern Liberties', c: '#4f8f93', tops: ['#2f6367', '#3b7276'], legs: '#2b2f36', cap: '#234a4d',
    hi: ['We load trucks. That\'s all you need to know.', 'You buyin\' or browsin\'?', 'Warehouse is closed, pal.'], pal: ['There he is. Coffee\'s in the truck.', 'You\'re good down here.'], warn: ['You lost? Columbus Boulevard\'s that way.', 'This corner\'s taken.'], last: ['I said it nice already. Walk.', 'Last time. Keep it movin\'.'], aim: ['Put that away. Now.', 'You sure you wanna point that at us?'], go: ['Wrong dock, buddy!', 'Ay! Get this guy!'], back: ['And stay off the dock.', 'That\'s what I thought.'] },
  line: { name: 'Girard Line', home: 'North Philly', c: '#8a68a8', tops: ['#59407a', '#4a3568'], legs: '#26262b', cap: '#33244a',
    hi: ['We good? Aight then.', 'You ain\'t from up here.', 'Trolley\'s late. Trolley\'s always late.'], pal: ['My guy. What you need?', 'Ayy, you eat yet?'], warn: ['You waitin\' on somebody?', 'Ain\'t no bus stop here, jawn.'], last: ['Bul, I\'m not gonna say it again.', 'Take a walk. For real.'], aim: ['Yo, put that jawn down.', 'You really wanna do that up here?'], go: ['Oh, it\'s like that?!', 'Yo! They\'re on us!'], back: ['Yeah, keep runnin\'.', 'Go home, bul.'] },
  social: { name: 'Tasker Social', home: 'South Philly', c: '#b0703c', tops: ['#8a4f28', '#7a4222'], legs: '#33302e', cap: '#4f2c17',
    hi: ['It\'s a social club. We\'re bein\' social.', 'How ya mom?', 'Card game\'s members only.'], pal: ['Look who it is! Somebody get a chair.', 'You need anything, you ask for me.'], warn: ['Help you with somethin\'?', 'You\'re blockin\' my sun.'], last: ['Take it down Passyunk, pal.', 'I\'m askin\' nice one more time.'], aim: ['Whoa, whoa. On my corner?', 'Put it away before it goes off.'], go: ['You gotta be kiddin\' me! Fellas!', 'Oh, now you did it!'], back: ['Yeah, walk it off.', 'Don\'t come back wit\'out an apology.'] },
};
const MINE = { name: 'Your people', c: '#d9dde2', tops: ['#2f3238', '#454b54'], legs: '#2a3342', hi: ['Quiet so far.', 'We got this. Go get a steak.', 'Nobody\'s come around.', 'Go Birds.'], go: ['We got company!', 'Heads up!'] };

// rect: the blocks it covers. x, z: its corner. b: the block whose sidewalk they stand on. tier: how serious they are about it.
const TURF = [
  { id: 'n1', crew: 'line', name: 'Broad and Callowhill', rect: [-100, -500, 100, -300], x: 0, z: -400, b: [50, -350], tier: 1 },
  { id: 'n2', crew: 'line', name: '10th and Spring Garden', rect: [100, -600, 300, -400], x: 200, z: -500, b: [150, -550], tier: 2 },
  { id: 'n3', crew: 'line', name: 'Broad and Fairmount', rect: [-100, -700, 100, -500], x: 0, z: -600, b: [-50, -650], tier: 2 },
  { id: 'n4', crew: 'line', name: '10th and Girard', rect: [100, -800, 300, -600], x: 200, z: -700, b: [250, -650], tier: 3 },
  { id: 'd1', crew: 'dock', name: '6th and Callowhill', rect: [300, -600, 500, -300], x: 400, z: -400, b: [350, -350], tier: 1 },
  { id: 'd2', crew: 'dock', name: '6th and Girard', rect: [300, -800, 500, -600], x: 400, z: -700, b: [450, -650], tier: 2 },
  { id: 'd3', crew: 'dock', name: '2nd and Spring Garden', rect: [500, -600, 700, -300], x: 600, z: -500, b: [650, -550], tier: 2 },
  { id: 'd4', crew: 'dock', name: '2nd and Girard', rect: [500, -800, 700, -600], x: 600, z: -700, b: [650, -750], tier: 3 },
  { id: 's1', crew: 'social', name: '10th and Washington', rect: [100, 600, 300, 800], x: 200, z: 700, b: [150, 750], tier: 1 },
  { id: 's2', crew: 'social', name: 'Broad and Washington', rect: [-100, 600, 100, 800], x: 0, z: 700, b: [50, 650], tier: 1 },
  { id: 's3', crew: 'social', name: '4th and Washington', rect: [400, 600, 600, 800], x: 500, z: 700, b: [450, 650], tier: 2 },
  { id: 's4', crew: 'social', name: '17th and Washington', rect: [-300, 600, -100, 800], x: -200, z: 700, b: [-150, 650], tier: 3 },
];
const BY = Object.fromEntries(TURF.map((t) => [t.id, t]));
const PAY = [0, 200, 350, 500], HOLD = 60, CALL = 85; // a day's take, how far from the corner still counts as holding it (metres), and seconds until someone calls the police
const WAVES = [null, [[2, 0], [2, 1], [3, 1]], [[3, 1], [3, 2], [4, 2]], [[3, 2], [4, 3], [5, 3]]]; // [people, of them armed]
const NAMES = { m: ['Ray', 'Dom', 'Mal', 'Nate', 'Vic', 'Curt', 'Lou', 'Teddy'], f: ['Tasha', 'Angie', 'Keisha', 'Rosie', 'Dee', 'Fran'] };
// street clothes only: no suits, scrubs or hard hats. The ones with short hair can wear a cap.
const BODIES = { m: ['Male_Adult_04', 'Male_Adult_18', 'Male_Adult_07', 'Male_Adult_17', 'Male_Adult_09', 'Male_Adult_06', 'Male_Adult_10', 'Male_Adult_03', 'Male_Adult_08', 'Male_Adult_14'], f: ['Female_Adult_08', 'Female_Adult_12', 'Female_Adult_03', 'Female_Adult_07', 'Female_Adult_17', 'Female_Adult_01'] }, SHORT = /0[36789]$|14$/;
const near = (a, x, z, r) => hyp(a.x - x, a.z - z) < r, ownWay = ['Sedan', 'Compact', 'Muscle', 'Sports', 'SUV', 'Truck', 'Van', 'Transit'];

const caps = {}; let capMat = null, gun = null;
const pistol = () => (gun ||= makePistol()).clone(); // one gun, many hands
function cap(color) {
  capMat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  if (!caps[color]) { const b = new Builder(); b.add('a', new THREE.SphereGeometry(0.114, 20, 9, 0, Math.PI * 2, 0, Math.PI / 2), color, { pos: [0, 0.142, 0.002], scale: [0.93, 0.8, 1.1] }); b.add('a', new THREE.CylinderGeometry(0.08, 0.08, 0.007, 18, 1, false, -Math.PI / 2, Math.PI), color, { pos: [0, 0.147, 0.093], rot: [0.16, 0, 0], scale: [1, 1, 1.25] }); caps[color] = b.merge(b.parts.a); }
  const m = new THREE.Mesh(caps[color], capMat); m.castShadow = true; return m;
}

export class Gangs {
  constructor(G) {
    this.g = G; this.crews = {}; this.with = []; this.quiet = {}; this.t = 0; this.war = null; this.cars = []; this.foes = [];
    G.events.on('pedHurt', (p, dmg, from, kind) => this.hurt(p, from, kind));
    G.events.on('pedDeath', (p, from) => this.died(p, from));
    G.events.on('lifeEnd', () => { this.call = undefined; this.sendHome(); for (const k in this.crews) this.calm(this.crews[k]); });
    // Nobody up here calls 911 over a fist fight between crews, unless an officer is looking right at it. Guns bring the police as always,
    // but it takes a while before somebody picks up the phone. A patrol that sees it doesn't wait.
    const crime = G.crime, report = G.police.report, seen = (x, z) => G.police.cops.some((c) => !c.dead && G.police.canSee(c.inVehicle ? c.inVehicle.x : c.pos.x, c.inVehicle ? c.inVehicle.z : c.pos.z, x, z, 35));
    G.crime = (type, sev, x, z, direct) => {
      const ours = this.hitAt === G.time; if (type === 'assault' && ours && !seen(x, z)) return;
      if (type === 'gunfire') this.heard(x, z);
      if ((type === 'gunfire' || ours && (type === 'shoot' || type === 'murder')) && this.fighting()) { sev = Math.min(sev, 2); if (this.call === undefined) this.call = CALL; if (this.call > 0 && !seen(G.player.pos.x, G.player.pos.z)) return; }
      crime(type, sev, x, z, direct);
    };
    G.police.report = (sev, x, z, by) => { if (this.call > 0 && by && by.role !== 'cop') return; report.call(G.police, sev, x, z, by); };
  }
  fighting() { if (this.war) return true; for (const k in this.crews) if (this.crews[k].mood === 'hot') return true; return false; }
  get S() { const s = this.g.state.gangs ??= {}; s.own ??= {}; s.rep ??= {}; s.pay ??= {}; s.next ??= 540; return s; }
  owner(T) { return this.S.own[T.id] || T.crew; }
  mine(T) { return this.owner(T) === 'you'; }
  crewOf(T) { return this.mine(T) ? MINE : CREWS[this.owner(T)]; }
  rep(c, d = 0) { const r = this.S.rep; return r[c] = clamp((r[c] || 0) + d, -100, 100); }
  get lite() { return this.g.quality.peds <= 30; }

  // ---------- people ----------
  person(c, T, x, z, h) {
    const g = this.g, C = c === 'you' ? MINE : CREWS[c], sex = R() < 0.28 ? 'f' : 'm', p = g.peds.spawn({ ...g.peds.makeLook('civ'), female: sex === 'f', body: R.pick(BODIES[sex].filter(hasBody)), tintShirt: R.pick(C.tops), tintPants: C.legs, tough: true }, x, z, { role: 'crew', state: 'script', h, health: c === 'you' ? 120 : 48 + (T?.tier || 1) * 8 });
    p.crew = c; p.keep = true; p.scriptAnim = 'idle'; p.nm = R.pick(NAMES[p.look.female ? 'f' : 'm']);
    if (C.cap && !p.look.female && SHORT.test(p.look.body) && R() < 0.75) { const q = new THREE.Group(); q.quaternion.copy(p.char.rig.headQ); q.add(cap(C.cap)); p.char.b.head.add(q); }
    return p;
  }
  // done with them: they become ordinary passers-by and the street takes it from there
  release(p, run) {
    if (p.removed) return; p.crew = null; p.keep = false; if (p.dead) return; if (p.inVehicle) this.stepOut(p); p.role = 'civ'; p.weapon = p.gun = null; p.char.hold(null); p.loop = null; p.walkSpeed = 1.4;
    if (run) { p.flee(this.g.player.pos); p.t = 14; } else if (!(p.down > 0)) p.state = 'walk';
  }
  drop(p) { if (!p.removed) this.g.peds.remove(p); }
  up(p) { return !p.removed && !p.dead && !p.broken; }
  arm(p, on = true) { if (!p.gun || !!p.weapon === on && p.out === on) return; p.out = on; p.weapon = on ? 'pistol' : null; p.char.hold(on ? pistol() : null); if (on) p.attackT = 0.9 + R() * 0.6; }
  say(p, line, anim, t = 1.9) { if (!line || p.dead) return; const C = p.crew === 'you' ? MINE : CREWS[p.crew]; if (hyp(p.pos.x - this.g.player.pos.x, p.pos.z - this.g.player.pos.z) < 30) this.g.hud.subtitle(`<b>${p.crew === 'you' ? p.nm : C.name}:</b> ${line}`, 2.6); p.char.say(t); p.sayT = t; if (anim) { p.beat = { anim, t }; p.char.anim = ''; } }
  // a spot 34 to 62 m from the corner, on a sidewalk, that the player can't see
  hidden(x, z, r0 = 34, r1 = 62) {
    const g = this.g, P = g.player.pos, q = {}; let best = null, bs = -1e9;
    for (let k = 0; k < 26; k++) {
      const alongX = R() < 0.5, lx = Math.round(x / 100) * 100, lz = Math.round(z / 100) * 100, d = R.range(r0, r1) * (R() < 0.5 ? 1 : -1), o = (roadHalf(alongX ? 'z' : 'x', alongX ? lz : lx) + 2.4) * (R() < 0.5 ? 1 : -1);
      q.x = alongX ? x + d : lx + o; q.z = alongX ? lz + o : z + d; if (colliders.resolveCircle(q, 0.45, 1) || Math.abs(heightAt(q.x, q.z)) > 0.4) continue;
      const pd = hyp(q.x - P.x, q.z - P.z), seen = g.inView(q.x, 1, q.z, 1.5) && !colliders.segmentBlocked(q.x, q.z, g.camera.position.x, g.camera.position.z, 3), s = (seen ? -200 : 0) + (pd < 22 ? -150 : 0) + Math.min(pd, 60) * (seen ? 1 : 0) + R() * 20;
      if (s > bs) { bs = s; best = { x: q.x, z: q.z, seen }; }
    }
    return best;
  }
  // where a group stands: one leans on the wall, the others talk by the curb
  posts(T, n) {
    const r = blockRect(...T.b), sx = Math.sign(T.x - T.b[0]), sz = Math.sign(T.z - T.b[1]), ex = sx > 0 ? r.x1 : r.x0, ez = sz > 0 ? r.z1 : r.z0, out = [];
    for (const [cx, cz] of [[ex + sx * 1.9, ez + sz * 1.9], [ex - sx * 4, ez + sz * 1.9], [ex + sx * 1.9, ez - sz * 4], [ex - sx * 8, ez + sz * 1.9]]) {
      const talk = Math.min(3, n > 2 ? n - 1 : n), a = 0.6, c = Array.from({ length: talk }, (_, i) => { const e = a + i / talk * Math.PI * 2, d = 0.5 + talk * 0.07; return { x: cx + Math.sin(e) * d, z: cz + Math.cos(e) * d, h: e + Math.PI, anim: i ? 'listen' : 'talk', talk: true }; });
      if (c.every((q) => !colliders.resolveCircle({ x: q.x, z: q.z }, 0.42, 1))) { out.push(...c); break; }
    }
    const solid = (x, z) => colliders.query(x, z, 0.02).some((b) => b.kind === 'bldg' && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
    for (let k = 1.2; k < 14 && out.length < n; k += 0.9) { // the first stretch of plain wall, on either side of the corner
      for (const [x, z, bx, bz] of [[ex - sx * k, ez + sz * 0.27, 0, -sz], [ex + sx * 0.27, ez - sz * k, -sx, 0]]) {
        if (out.length >= n || out.some((o) => near(o, x, z, 1.4)) || !solid(x + bx * 0.4, z + bz * 0.4) || colliders.resolveCircle({ x, z }, 0.2, 1) || this.g.interiors.near(x, z, 1.7)) continue; out.push({ x, z, h: Math.atan2(-bx, -bz), anim: 'lean' });
      }
    }
    return out;
  }
  muster(T, walkIn) {
    const you = this.mine(T), n = you ? (this.lite ? 2 : 3) : this.lite ? 2 : Math.min(4, 1 + T.tier + R.int(0, 1)), posts = this.posts(T, n), c = this.owner(T), G0 = this.crews[T.id] = { T, crew: c, list: [], mood: 'calm', linger: 0, step: 0, aimT: 0, talkT: 3 };
    posts.forEach((q, i) => { const at = walkIn && this.hidden(T.x, T.z, 30, 48) || q, p = this.person(c, T, at.x, at.z, q.h); p.post = q; p.gun = you || i < T.tier - 1; G0.list.push(p); });
    this.budget(); return G0;
  }
  dismiss(id, gone) { const G0 = this.crews[id]; if (!G0) return; delete this.crews[id]; for (const p of G0.list) if (gone && !p.dead) this.drop(p); else this.release(p); this.budget(); }
  // on weak computers our people come out of the crowd's share, so the total stays the same
  budget() {
    const P = this.g.peds; if (!this.lite) return; let n = this.with.length + (this.war ? this.war.foes.filter((p) => this.up(p)).length : 0); for (const k in this.crews) n += this.crews[k].list.length;
    if (P.max !== this.setMax) this.baseMax = P.max; this.setMax = P.max = Math.max(5, this.baseMax - n);
  }

  // ---------- being provoked ----------
  groupOf(p) { for (const k in this.crews) if (this.crews[k].list.includes(p)) return this.crews[k]; return null; }
  hurt(p, from, kind) {
    if (!p.crew) return; const me = !!from?.isPlayer, ours = from?.crew === 'you'; if (me) this.hitAt = this.g.time;
    if (p.crew === 'you') { if (me && !p.dead && p.health > 0) { p.sore = (p.sore || 0) + 1; if (p.sore > 2) { this.say(p, 'I\'m done. Find somebody else.'); this.quit(p); } else this.say(p, R.pick(['Yo! It\'s me!', 'Watch it!'])); } else if (from?.crew) { const o = this.groupOf(p); if (o) this.rile(o); } return; }
    if (!me && !ours) return; p.byUs = true;
    if (p.health > 0 && p.health < 18 && kind === 'punch') { p.broken = true; p.brokenT = 0; } // had enough: he gets up and goes home
    const o = this.groupOf(p); if (o) { if (o.mood !== 'hot') { this.rep(o.crew, -12); this.rile(o); } }
  }
  died(p, from) { if (!p.crew) return; if (p.crew === 'you') { if (this.with.includes(p)) this.g.toast(`<b>${p.nm}</b> is dead.`); return; } if (from?.isPlayer || from?.crew === 'you') { this.rep(p.crew, -5); for (const c in CREWS) if (c !== p.crew) this.rep(c, 1); } }
  rile(o) { if (o.mood === 'hot') { o.hotT = 0; return; } o.mood = 'hot'; o.hotT = 0; const p = o.list.find((q) => this.up(q)); if (p) this.say(p, R.pick((o.crew === 'you' ? MINE : CREWS[o.crew]).go)); for (const q of o.list) if (this.up(q)) this.arm(q); }
  calm(o, line) { if (o.mood !== 'hot') return; o.mood = 'calm'; o.linger = o.step = o.aimT = 0; let said = false; for (const p of o.list) { if (!this.up(p)) continue; this.arm(p, false); if (!(p.down > 0)) p.state = 'script'; p.scriptAnim = 'idle'; p.scriptSpeed = 0; if (line && !said) { said = true; this.say(p, line); } } }
  // a shot next to them, or toward them, is an answer
  heard(x, z) { const g = this.g, f = g.camRig.forward(); for (const k in this.crews) { const o = this.crews[k], T = o.T; if (o.crew === 'you' || o.mood === 'hot' || g.missions.active) continue; const p = o.list.find((q) => this.up(q)); if (!p) continue; const dx = p.pos.x - x, dz = p.pos.z - z, d = hyp(dx, dz); if (d < 9 || d < 28 && (dx * f.x + dz * f.z) / d > 0.95) { this.rep(o.crew, -8); this.rile(o); } void T; } }

  // ---------- one person in a fight, on either side ----------
  // The game's own 'fight' state does the hitting and shooting. This picks who to go for, gets them there when a building is in the way,
  // and hands out turns so a crowd never fires at once.
  brawl(p, foes, dt) {
    if (p.stagger > 0 || p.down > 0 || p.lying) return; const g = this.g;
    p.lookT = (p.lookT || 0) - dt;
    if (p.lookT <= 0 || !p.mark || p.mark.dead || p.mark.broken || p.mark.removed) {
      p.lookT = 0.35 + R() * 0.2; let bs = 1e9; p.mark = null; for (const f of foes) { if (f.dead || f.broken || f.removed) continue; const d = hyp(f.pos.x - p.pos.x, f.pos.z - p.pos.z) * (f.isPlayer ? 0.85 : 1); if (d < bs) { bs = d; p.mark = f; } }
      if (p.mark) { p.far = hyp(p.mark.pos.x - p.pos.x, p.mark.pos.z - p.pos.z); p.clear = p.far < 45 && !colliders.segmentBlocked(p.pos.x, p.pos.z, p.mark.pos.x, p.mark.pos.z, 3); }
    }
    const m = p.mark; if (!m) { if (p.state !== 'script') p.state = 'script'; p.scriptAnim = 'lookout'; p.scriptSpeed = 0; return false; }
    if (p.clear && p.far < 27 && !(p.slip > 0) && !(p.blocked > 0.45 && p.far > 1.6)) { p.state = 'fight'; p.target = m; if (p.gun) p.weapon = 'pistol'; p.path = null; if (p.attackT > (p.lastA || 0) + 0.2) p.attackT += p.weapon ? 0.5 : (p.crew === 'you' ? 0.4 : 1) + R() * 0.6; p.lastA = p.attackT; return true; }
    if (p.state !== 'script') p.state = 'script'; this.go(p, m.pos.x, m.pos.z, 5, dt, p.clear); return true;
  }
  // run to a place, by the streets if a building is in the way
  go(p, x, z, sp, dt, direct) {
    let tx = x, tz = z;
    if (!direct) {
      p.pathT = (p.pathT || 0) - dt; if (p.pathT <= 0 || !p.path) { p.pathT = 2; p.path = colliders.segmentBlocked(p.pos.x, p.pos.z, x, z, 3) ? route(this.g.graph, p.pos.x, p.pos.z, x, z) : []; const q = p.path; while (q.length && (near(q[0], p.pos.x, p.pos.z, 12) || q.length > 1 && hyp(q[1].x - p.pos.x, q[1].z - p.pos.z) < 103 && !colliders.segmentBlocked(p.pos.x, p.pos.z, q[1].x, q[1].z, 3))) q.shift(); }
      while (p.path.length && near(p.path[0], p.pos.x, p.pos.z, 12)) p.path.shift(); if (p.path.length) { tx = p.path[0].x; tz = p.path[0].z; }
    }
    let dx = tx - p.pos.x, dz = tz - p.pos.z; if (p.slip > 0) { p.slip -= dt; const t = dx; dx = dx * 0.3 - dz * p.side; dz = dz * 0.3 + t * p.side; } else if (p.blocked > 0.45) { p.slip = 0.8; p.side = R() < 0.5 ? 1 : -1; p.blocked = 0; } // round whatever is in the way
    p.move(dt, dx, dz, sp); p.scriptAnim = sp > 5.6 ? 'sprint' : sp > 2.4 ? 'run' : 'walk'; p.scriptSpeed = sp;
  }
  // of everyone after the player, only so many swing or shoot at a time; the rest close in and wait
  turns(list, dt) {
    this.turnT = (this.turnT || 0) - dt; if (this.turnT > 0) { for (const p of list) if (p.wait) p.attackT = Math.max(p.attackT, 0.3); return; }
    this.turnT = 1.3; const tier = this.war?.T.tier || 1; let guns = tier > 2 ? 2 : 1, fists = tier > 1 ? 2 : 1;
    for (const p of list.slice().sort((a, b) => (a.far ?? 99) - (b.far ?? 99) + (R() - 0.5) * 8)) if (p.mark?.isPlayer && p.state === 'fight') p.wait = p.weapon ? guns-- <= 0 : fists-- <= 0; else p.wait = false;
  }

  // ---------- a group on its corner ----------
  group(o, dt) {
    const g = this.g, P = g.player, pp = P.pos, T = o.T, you = o.crew === 'you', C = you ? MINE : CREWS[o.crew], W = this.war?.T === T ? this.war : null; o.list = o.list.filter((p) => !p.removed);
    const d = hyp(pp.x - T.x, pp.z - T.z);
    if (you) { const foes = W ? W.foes : this.foes.filter((f) => near(f.pos, T.x, T.z, 45)); if (W || foes.length) { o.mood = 'hot'; for (const p of o.list) if (this.up(p)) { this.arm(p); this.brawl(p, foes, dt); } return; } if (o.mood === 'hot') this.calm(o); }
    else if (o.mood === 'hot') {
      const left = o.list.filter((p) => this.up(p)); for (const p of o.list) this.scared(p, dt);
      if (!left.length) { const us = o.list.some((p) => p.byUs); this.dismiss(T.id); this.quiet[T.id] = g.time + 150; if (us && !P.dead) this.start(T); return; }
      const foes = [P, ...this.with.filter((p) => this.up(p) && !p.inVehicle)]; let see = false; for (const p of left) { this.brawl(p, foes, dt); see ||= p.clear && p.far < 40; }
      this.turns(left, dt); o.hotT = see ? 0 : o.hotT + dt; if (d > 75 || o.hotT > 9 || P.dead) this.calm(o, d < 60 ? R.pick(C.back) : ''); return;
    }
    if (d > 95) return;
    // nobody's fighting: hang out, and keep an eye on whoever walks up
    o.talkT -= dt; if (o.talkT <= 0) { o.talkT = 3 + R() * 4; const t = o.list.filter((p) => p.post?.talk && this.up(p)); if (t.length > 1) { const s = R.pick(t); for (const p of t) p.idle = p === s ? R.pick(['talk', 'talk', 'laugh', 'talk']) : R() < 0.2 ? 'agree' : 'listen'; } else for (const p of t) p.idle = R.pick(['lookout', 'phone', 'idle', 'drink']); }
    let close = null, cd = 1e9; for (const p of o.list) { if (!this.up(p) || p.down > 0 || p.stagger > 0 || p.lying) continue; if (p.state !== 'script') p.state = 'script'; const e = hyp(p.pos.x - pp.x, p.pos.z - pp.z); if (e < cd) { cd = e; close = p; } }
    if (close && !you && !P.dead) this.eye(o, close, cd, dt);
    for (const p of o.list) {
      if (!this.up(p) || p.down > 0 || p.stagger > 0 || p.lying) continue; const q = p.post, away = hyp(q.x - p.pos.x, q.z - p.pos.z);
      if (p.beat && (p.beat.t -= dt) <= 0) p.beat = null;
      if (away > (p.set ? 0.6 : 0.12)) { p.set = false; if (away < 1.2) { const k = Math.min(1, 1.3 * dt / away); p.pos.x += (q.x - p.pos.x) * k; p.pos.z += (q.z - p.pos.z) * k; p.h += angDiff(p.h, Math.atan2(q.x - p.pos.x, q.z - p.pos.z)) * Math.min(1, dt * 6); p.scriptAnim = 'walk'; p.scriptSpeed = 1.3; } else this.go(p, q.x, q.z, away > 9 ? 3.6 : 1.4, dt); continue; }
      p.set = true; p.scriptSpeed = 0; const turn = p.beat && cd < 9 || p === close && o.step > 0 && cd < 9; p.h += angDiff(p.h, turn ? Math.atan2(pp.x - p.pos.x, pp.z - p.pos.z) : q.h) * Math.min(1, dt * 5);
      p.scriptAnim = p.beat ? p.beat.anim : turn ? 'idle' : q.anim === 'lean' ? 'lean' : p.idle || q.anim;
    }
  }
  // how they take you standing there. Words first, then a shove. Only a crew you have crossed for real comes at you unasked.
  eye(o, p, d, dt) {
    const g = this.g, P = g.player, C = CREWS[o.crew], rep = this.rep(o.crew), foot = !P.vehicle; o.sayT = (o.sayT || 0) - dt;
    const aimed = foot && P.aiming && d < 18 && Math.abs(angDiff(P.ped.h, Math.atan2(p.pos.x - P.pos.x, p.pos.z - P.pos.z))) < 0.3 && !colliders.segmentBlocked(P.pos.x, P.pos.z, p.pos.x, p.pos.z, 3);
    if (aimed) { if (!o.aimT) this.say(p, R.pick(C.aim), 'calm'); o.aimT += dt; if (o.aimT > 3) { this.rep(o.crew, -8); this.rile(o); } return; } o.aimT = Math.max(0, o.aimT - dt * 0.5);
    if (rep <= -50 && foot && d < 15 && !g.police.stars && g.state.done.length) { o.step = 1; o.grudge = (o.grudge || 0) + dt; if (o.grudge < dt * 1.5) this.say(p, R.pick(['You got some nerve comin\' back here.', 'Look who it is. Bad idea.']), 'point'); if (o.grudge > 2.6) { o.grudge = 0; this.rile(o); } return; } o.grudge = 0;
    if (d < 5.5 && foot && rep < 30) {
      o.linger += dt; const want = [7, 15, 23][o.step] ?? 1e9;
      if (o.linger > want && o.sayT <= 0) { o.step++; o.sayT = 3;
        if (o.step < 3) this.say(p, R.pick(o.step === 1 ? C.warn : C.last), o.step === 1 ? 'shrug' : 'point');
        else if (d < 2.2) { this.say(p, 'Go on, get.', 'push', 0.7); this.shoveT = 0.18; this.shover = p; } else o.step = 2, o.linger = 15; }
    } else { o.linger = Math.max(0, o.linger - dt * 1.5); if (o.linger <= 0) o.step = 0; if (d < 6 && rep >= 30 && o.sayT <= 0) { o.sayT = 40; this.say(p, R.pick(C.pal), 'wave'); } }
  }
  // beaten people get up and leave
  scared(p, dt) { if (!p.broken || p.dead || p.removed) return; p.brokenT += dt; if (p.down > 0 || p.stagger > 0 || p.lying || p.gone) return; p.gone = true; p.weapon = null; p.char.hold(null); p.flee(this.g.player.pos); p.t = 25; }

  // ---------- taking and holding ----------
  start(T, defend) {
    const g = this.g; if (this.war || g.interact.act || g.missions.active || g.player.dead) return false;
    const W = { kind: 'turf', T, defend, crew: T.crew, n: -1, waves: defend ? WAVES[T.tier].slice(1) : WAVES[T.tier], rest: defend ? 6 : 9, queue: [], foes: [], cars: [], all: [], out: 0, wide: 0, update: (dt) => this.battle(W, dt), end: () => this.stop(W) };
    if (!g.interact.begin(W)) return false; this.war = W; const C = CREWS[W.crew];
    g.big(defend ? 'Defend the corner' : 'Hold the corner', `${T.name}, ${defend ? 'two' : 'three'} waves`, 2.6); g.peds.alarm(T.x, T.z, 45, 0); g.hud.objective(`More ${C.name} on the way. <b>Hold the corner.</b>`); this.S.raid = defend ? null : this.S.raid; return true;
  }
  battle(W, dt) {
    const g = this.g, P = g.player, T = W.T, pp = g.inside ? { x: 1e5, z: 0 } : P.pos, d = hyp(pp.x - T.x, pp.z - T.z), of = W.waves.length;
    W.foes = W.foes.filter((p) => { this.scared(p, dt); if (this.up(p)) return true; if (!p.removed) W.all.push(p); return false; });
    if (d > HOLD) { W.out += dt; if (!g.missions.marker) { g.missions.marker = { x: T.x, z: T.z }; g.gps.set(g.missions.marker); } g.hud.objective('Get back to <b>the corner</b>.'); g.hud.timer(Math.max(0, 10 - W.out)); if (W.out > 10) return this.finish(false, W.n < 0 ? 'You walked away.' : 'You left the corner.'); }
    else if (W.out) { W.out = 0; g.missions.marker = null; g.gps.set(g.state.waypoint); g.hud.timer(null); }
    for (const c of W.cars) if (!c.done) this.drive(W, c, dt);
    if (W.rest > 0) { W.rest -= dt; if (d <= HOLD) { g.hud.timer(W.rest); g.hud.objective(W.n < 0 ? `More ${CREWS[W.crew].name} on the way. <b>Hold the corner.</b>` : 'Catch your breath. <b>Reload.</b>'); } if (W.rest <= 0) this.wave(W); }
    else {
      const left = W.queue.length + W.foes.length + W.cars.reduce((a, c) => a + (c.done ? 0 : c.crew.length), 0);
      if (d <= HOLD) g.hud.objective(`${W.defend ? 'Defend' : 'Hold'} the corner, <b>wave ${W.n + 1} of ${of}</b><small>${T.name}, ${left} left</small>`);
      W.gap = (W.gap || 0) - dt; if (W.queue.length && W.gap <= 0 && W.foes.length < (this.lite ? 4 : 6)) { W.gap = 0.7 + R(); const at = this.hidden(T.x, T.z); if (at) { const f = W.queue.shift(); this.foe(W, at.x, at.z, f); } }
      W.stall = left === W.left ? (W.stall || 0) + dt : 0; W.left = left; // someone is stuck behind something: bring them round another way
      if (W.stall > 40) { W.stall = 0; for (const p of W.foes) if (!p.clear && (!g.inView(p.pos.x, 1, p.pos.z, 2) || p.far > 25)) { const at = this.hidden(T.x, T.z, 22, 42); if (at && !at.seen) { p.setPos(at.x, at.z, p.h); p.path = null; p.slip = p.blocked = 0; } } }
      if (!left) { if (W.n + 1 >= of) return this.finish(true); W.rest = 11; g.hud.timer(W.rest); this.budget(); }
    }
    const us = [P, ...this.with.filter((p) => this.up(p) && !p.inVehicle)], home = this.crews[T.id]; if (home?.crew === 'you') us.push(...home.list.filter((p) => this.up(p)));
    for (const p of W.foes) { this.brawl(p, us, dt); if (p.far > 40 && !p.clear) { p.lost = (p.lost || 0) + dt; if (p.lost > 20 && !g.inView(p.pos.x, 1, p.pos.z, 2)) { p.lost = 0; const at = this.hidden(T.x, T.z, 25, 45); if (at && !at.seen) p.setPos(at.x, at.z, p.h); } } }
    this.turns(W.foes, dt);
    // a gun that hit the pavement still has rounds in it
    if (!P.vehicle && !P.gesture && P.owned.has('pistol')) for (const p of W.all) if (p.dead && p.gun && !p.removed && near(p.pos, pp.x, pp.z, 1.8)) { g.hud.prompt('<kbd>E</kbd>Take the rounds'); if (g.input.hit('KeyE')) { p.gun = false; P.ped.h = Math.atan2(p.pos.x - pp.x, p.pos.z - pp.z); P.act('cuff', 0.9); P.give('pistol', 12); g.audio?.play?.('rack', { gain: 0.4 }); g.toast('Picked up <b>12 rounds</b>.', 2.5); } break; }
  }
  foe(W, x, z, armed) { const p = this.person(W.crew, W.T, x, z, Math.atan2(W.T.x - x, W.T.z - z)); p.gun = armed; this.arm(p); W.foes.push(p); this.budget(); return p; }
  wave(W) {
    const g = this.g, [n, guns] = W.waves[++W.n]; W.queue = Array.from({ length: n }, (_, i) => i >= n - guns); g.hud.timer(null); g.audio?.play?.('rack', { gain: 0.4 });
    if (W.n > 0 || W.defend) { const k = Math.min(W.queue.length, W.T.tier > 2 ? 3 : 2), c = this.carIn(W, W.queue.slice(-k)); if (c) { W.queue.length -= k; W.cars.push(c); } }
  }
  // the second and third waves send a car up one of the streets, out of sight to begin with
  carIn(W, crew) {
    const g = this.g, T = W.T, n = g.graph.nodes.get(T.x + ',' + T.z); let best = null, bs = -1e9;
    for (const e of n?.edges || []) { const L = g.traffic.legFor(e, n); if (g.vehicles.some((v) => hyp(v.x - L.p0.x, v.z - L.p0.z) < 9)) continue; const seen = g.inView(L.p0.x, 1, L.p0.z, 3) && !colliders.segmentBlocked(L.p0.x, L.p0.z, g.camera.position.x, g.camera.position.z, 3), s = (seen ? -50 : 0) + R() * 10; if (s > bs) { bs = s; best = L; } }
    if (!best || bs < -20) return null; const v = new Vehicle(R.pick(['sedan', 'suv', 'suv', 'sedan']), { dock: '#23393c', line: '#2c2338', social: '#3b2417' }[W.crew]), h = Math.atan2(best.dx, best.dz); v.place(best.p0.x, best.p0.z, h); v.vx = best.dx * 11; v.vz = best.dz * 11; v.mode = 'cop'; v.locked = false; v.keep = true; v.lightsOn = 1; g.addVehicle(v); // 'cop' is the game's mode for a car that takes its own controls
    return { v, L: best, crew, t: 0, still: 0 };
  }
  drive(W, c, dt) {
    const g = this.g, v = c.v, L = c.L; c.t += dt; if (v.dead) { c.done = true; g.traffic.adopt(v); v.keep = false; return; }
    const left = (L.p1.x - v.x) * L.dx + (L.p1.z - v.z) * L.dz - 4, off = (v.x - L.p0.x) * -L.dz + (v.z - L.p0.z) * L.dx, sp = v.forwardSpeed; let want = clamp(left * 0.55, 0, 13);
    for (const o of g.vHash.query(v.x, v.z, 14, this.q ||= [])) { if (o === v) continue; const f = (o.x - v.x) * L.dx + (o.z - v.z) * L.dz, s = Math.abs((o.x - v.x) * -L.dz + (o.z - v.z) * L.dx); if (f > 0 && f < 15 && s < 2.3) want = Math.min(want, Math.max(0, f - 6.5)); }
    for (const o of g.pHash.query(v.x + L.dx * 7, v.z + L.dz * 7, 9, this.q)) { if (o.dead) continue; const f = (o.pos.x - v.x) * L.dx + (o.pos.z - v.z) * L.dz, s = Math.abs((o.pos.x - v.x) * -L.dz + (o.pos.z - v.z) * L.dx); if (f > 0 && f < 14 && s < 1.7) want = Math.min(want, Math.max(0, f - 4.5)); }
    const aim = Math.atan2(L.dx * 9 + L.dz * off, L.dz * 9 - L.dx * off); v.input.steer = clamp(-angDiff(v.h, aim) * 2.2, -1, 1); v.input.throttle = clamp((want - sp) * 0.35, 0, 1); v.input.brake = clamp((sp - want) * 0.3, 0, sp > 0.4 ? 1 : 0); v.input.handbrake = want < 0.3 ? 1 : 0;
    c.still = sp < 1 ? c.still + dt : 0; if (c.still > 0.5 && (left < 8 || c.still > (left < 30 ? 1.6 : 5)) || c.t > 16 || v.mode !== 'cop') this.unload(W, c);
  }
  unload(W, c) {
    const g = this.g, v = c.v; c.done = true; if (v.mode === 'cop') v.mode = 'parked'; v.input.throttle = v.input.steer = 0; v.input.brake = 1; v.doorT = 1.6; v.keep = false; g.traffic.adopt(v); g.audio?.door?.(true, v.x, v.z);
    c.crew.forEach((armed, i) => { const s = i % 2 ? -1 : 1, b = 0.35 - (i >> 1) * 1.1, q = { x: v.x + Math.cos(v.h) * s * (v.T.W / 2 + 0.6) + Math.sin(v.h) * b, z: v.z - Math.sin(v.h) * s * (v.T.W / 2 + 0.6) + Math.cos(v.h) * b }; colliders.resolveCircle(q, 0.4, 1); const p = this.foe(W, q.x, q.z, armed); p.h = v.h + s * 1.2; p.state = 'script'; p.lookT = 0.4; p.scriptAnim = 'climbout'; });
  }
  finish(won, why) {
    const g = this.g, W = this.war; if (!W) return; W.won = won; const T = W.T, S = this.S; W.over = true;
    if (won) {
      const was = S.own[T.id]; S.own[T.id] = 'you'; delete this.quiet[T.id]; if (!W.defend) { this.rep(W.crew, -18); for (const c in CREWS) if (c !== W.crew) this.rep(c, 3); S.pay[T.id] = PAY[T.tier]; }
      g.skill('strength', 2); g.audio.missionPassed(); g.big(W.defend ? 'Corner defended' : 'Corner taken', W.defend ? T.name : `${T.name} pays you ${fmtMoney(PAY[T.tier])} a day`, 4); g.player.act(R() < 0.5 ? 'fistpump' : 'cheer', 1.6);
      g.feed(R.pick(['@corner_report', '@phl_blockwatch']), was === 'you' ? `${CREWS[W.crew].name} tried it on ${T.name}. Didn't take.` : `New faces on ${T.name}. ${CREWS[W.crew].name} nowhere to be seen.`); S.next = Math.max(S.next, 420); this.moveIn = { T, t: 5 }; g.events.emit('cornerTaken', T.id);
    } else { if (W.defend) this.lose(T); this.quiet[T.id] = g.time + 60; if (!g.player.dead) { g.audio.missionFailed(); g.big('Corner lost', why || '', 3.4); } }
    if (g.interact.act === W) g.interact.endAct(); else this.stop(W);
  }
  // the fight is over, however it ended: put everything away
  stop(W) {
    if (this.war !== W) return; if (!W.over) { W.over = true; if (W.defend) this.lose(W.T); this.quiet[W.T.id] = this.g.time + 60; } this.war = null;
    for (const c of W.cars) if (!c.done) { c.done = true; if (c.v.mode === 'cop') c.v.mode = 'parked'; c.v.input.throttle = 0; c.v.input.brake = 1; c.v.keep = false; this.g.traffic.adopt(c.v); }
    for (const p of W.foes) this.release(p, true); for (const p of W.all) if (!p.removed && !p.gone) this.release(p, true); else p.keep = false; W.foes = []; W.all = []; const o = this.crews[W.T.id]; if (o && o.crew !== this.owner(W.T)) this.dismiss(W.T.id); this.budget();
  }
  lose(T) { const S = this.S; delete S.own[T.id]; delete S.pay[T.id]; if (S.raid?.id === T.id) S.raid = null; }

  // ---------- they want it back ----------
  raids(dt) {
    const g = this.g, S = this.S, own = TURF.filter((T) => S.own[T.id]); if (this.war) return;
    if (S.raid) {
      const T = BY[S.raid.id]; if (!T || !S.own[T.id]) { S.raid = null; return; } S.raid.t -= dt;
      if (!g.interact.act && near(g.player.pos, T.x, T.z, 45)) { if (this.start(T, true)) return; }
      if (S.raid.t <= 0) { const c = CREWS[T.crew].name; this.lose(T); this.dismiss(T.id); g.toast(`The <b>${c}</b> took ${T.name} back.`, 6); S.next = 600 + R() * 420; }
      return;
    }
    if (!own.length || g.interact.act || g.police.stars) return; S.next -= dt; if (S.next > 0) return;
    this.raid(R.pick(own));
  }
  raid(T) { const g = this.g, S = this.S; S.next = 600 + R() * 420; S.raid = { id: T.id, t: 300 }; const c = CREWS[T.crew].name; g.feed(`${R.pick(NAMES.m)} on the corner`, `${c} are circling ${T.name}. We can hold about five minutes. You coming?`); g.toast(`<b>Phone:</b> the ${c} want ${T.name} back. Get there within 5 minutes, or let it go. It's on your map.`, 9); g.audio?.ui?.(); }
  // the till fills as the clock runs, up to three days' worth
  money() { const g = this.g, S = this.S, h = g.env.hour; let d = h - (S.hour ?? h); if (d < -0.01) d += 24; S.hour = h; if (!(d > 0)) return; for (const T of TURF) if (S.own[T.id]) S.pay[T.id] = Math.min(PAY[T.tier] * 3, (S.pay[T.id] || 0) + PAY[T.tier] * d / 24); for (const c in CREWS) if (S.rep[c] < 0) S.rep[c] = Math.min(0, S.rep[c] + d * 0.5); }

  // ---------- people who come along ----------
  join(p, o) { o.list.splice(o.list.indexOf(p), 1); this.with.push(p); p.post = null; p.gun = true; p.path = null; this.say(p, R.pick(['Yeah, I\'m bored anyway.', 'Let\'s ride.', 'You drive.']), 'agree'); this.g.toast(`<b>${p.nm}</b> is with you. Send them home from the <b>Crew</b> app on your phone.`, 6); }
  quit(p) { const i = this.with.indexOf(p); if (i >= 0) this.with.splice(i, 1); const o = this.groupOf(p); if (o) o.list.splice(o.list.indexOf(p), 1); this.release(p); this.budget(); }
  sendHome(line) { if (line && this.with.length) this.g.toast(line); for (const p of [...this.with]) this.quit(p); }
  stepOut(p) { const v = p.inVehicle; if (!v) return; const s = p.seatN === 1 ? 1 : -1, q = { x: v.x + Math.cos(v.h) * s * (v.T.W / 2 + 0.6) - Math.sin(v.h) * (p.seatN ? 0.8 : 0), z: v.z - Math.sin(v.h) * s * (v.T.W / 2 + 0.6) - Math.cos(v.h) * (p.seatN ? 0.8 : 0) }; colliders.resolveCircle(q, 0.4, v.y + 1); p.inVehicle = null; p.setPos(q.x, q.z, v.h); p.scriptAnim = 'climbout'; if (v.dead) p.hurt(70, null, 'boom'); }
  follow(dt) {
    const g = this.g, P = g.player, V = P.vehicle; this.with = this.with.filter((p) => { if (this.up(p)) return true; p.keep = false; return false; });
    this.with.forEach((p, i) => {
      if (p.beat && (p.beat.t -= dt) <= 0) p.beat = null;
      if (p.inVehicle && (p.inVehicle !== V || V.dead)) this.stepOut(p);
      if (p.inVehicle) { // passenger seat first, then the back
        const S = P.seat, k = p.seatN, sx = k === 1 ? S.x : -S.x, sz = S.z - (k ? 0.95 : 0), c = Math.cos(V.h), s = Math.sin(V.h); p.state = 'script'; p.scriptAnim = 'sit'; p.scriptSpeed = 0; p.pos.set(V.x + c * sx + s * sz, V.y + S.y - 0.06, V.z - s * sx + c * sz); p.h = V.h; p.char.root.rotation.y = V.h; return;
      }
      if (p.down > 0 || p.stagger > 0 || p.lying) return;
      const pp = P.pos, d = hyp(pp.x - p.pos.x, pp.z - p.pos.z);
      if (!V && this.foes.length && d < 45) { this.arm(p); if (this.brawl(p, this.foes, dt)) return; } else if (!this.foes.length) this.arm(p, false);
      if (p.state !== 'script') p.state = 'script';
      if (V && ownWay.includes(V.T.cls)) { // room in the car?
        const seats = Math.min(V.T.bus ? 3 : V.T.seats ?? 2, 4) - 1 - (P.following ? 1 : 0), used = this.with.filter((q) => q.inVehicle === V).length;
        if (used < seats && d < V.T.L / 2 + 1.6 && V.speed < 4 && P.seat) { const taken = this.with.filter((q) => q.inVehicle === V).map((q) => q.seatN); p.seatN = [0, 1, 2].slice(P.following ? 1 : 0).find((n) => !taken.includes(n)); p.inVehicle = V; g.audio?.board?.(0.5, V.x, V.z); return; }
      }
      // too far behind and out of sight: they caught a ride and turn up round the corner
      if (d > 70 && !(V && V.speed > 1) && !g.inView(p.pos.x, 1, p.pos.z, 2)) { p.lateT = (p.lateT || 0) + dt; if (p.lateT > 5) { p.lateT = 0; const at = this.hidden(pp.x, pp.z, 26, 45); if (at && !at.seen) { p.setPos(at.x, at.z, 0); p.path = null; } } } else p.lateT = 0;
      if (d > 300 && V) { p.scriptAnim = 'idle'; p.scriptSpeed = 0; return; }
      const h = V ? V.h : P.ped.h, tx = V ? pp.x : pp.x - Math.sin(h) * 1.6 + Math.cos(h) * (i ? -1.2 : 1.2), tz = V ? pp.z : pp.z - Math.cos(h) * 1.6 - Math.sin(h) * (i ? -1.2 : 1.2), e = hyp(tx - p.pos.x, tz - p.pos.z);
      p.off = p.off ? e > 0.9 : e > 2.4; if (p.off) this.go(p, tx, tz, e > 7 ? 6.4 : e > 3 ? 4.4 : 1.7, dt); else { p.scriptSpeed = 0; p.scriptAnim = p.beat ? p.beat.anim : 'idle'; p.h += angDiff(p.h, h) * Math.min(1, dt * 3); }
    });
  }
  // whoever is trying to hurt you or yours right now
  scan() { const g = this.g, out = this.foes; out.length = 0; for (const p of g.peds.list) { if (p.dead || p.broken || p.crew === 'you' || p.role === 'cop' || p.role === 'lead') continue; if (p.state === 'fight' && (p.target?.isPlayer || p.target?.crew === 'you') || this.war?.foes.includes(p)) out.push(p); } for (const k in this.crews) { const o = this.crews[k]; if (o.crew !== 'you' && o.mood === 'hot') for (const p of o.list) if (this.up(p) && !out.includes(p)) out.push(p); } }

  // ---------- every frame ----------
  update(dt) {
    const g = this.g, P = g.player, pp = P.pos; this.money();
    if (this.shoveT > 0 && (this.shoveT -= dt) <= 0) { const p = this.shover; if (p && !p.dead && !P.vehicle && !P.dead && near(pp, p.pos.x, p.pos.z, 2.6)) { P.flinch(p, 'shove'); if (P.vel) { const x = pp.x - p.pos.x, z = pp.z - p.pos.z, l = hyp(x, z) || 1; P.vel.x += x / l * 4.5; P.vel.z += z / l * 4.5; } g.audio?.step?.(1.8); } }
    if (g.missions.active) { if (!this.off) { this.off = true; this.sendHome('Your people sit this one out.'); for (const k in this.crews) { const o = this.crews[k]; this.dismiss(k, !o.list.some((p) => g.inView(p.pos.x, 1, p.pos.z, 2))); } } return; } this.off = false;
    if (g.inside) { for (const p of this.with) if (!p.inVehicle && p.state !== 'script') p.state = 'script'; return; }
    this.t -= dt; if (this.t <= 0) { this.t = 0.4; this.scan(); this.census(pp); }
    if (this.fighting()) g.police.postT = Math.max(g.police.postT ?? 6, 6); // no new patrol parks beside a fight that's already going
    if (this.call > 0) { this.call -= dt; if (this.call <= 0) { this.call = 0; g.police.report(2, pp.x, pp.z); g.toast('Somebody called the cops.'); } } else if (this.call === 0 && !this.fighting()) this.call = undefined;
    if (!P.dead) this.raids(dt);
    if (this.moveIn && (this.moveIn.t -= dt) <= 0) { const T = this.moveIn.T; this.moveIn = null; if (!this.crews[T.id] && this.mine(T) && near(pp, T.x, T.z, 120)) this.muster(T, true); }
    for (const k in this.crews) this.group(this.crews[k], dt); this.follow(dt);
  }
  census(pp) {
    const g = this.g, far = this.lite ? 105 : 130; let n = 0; for (const k in this.crews) { if (hyp(pp.x - BY[k].x, pp.z - BY[k].z) > far + 35 && this.war?.T.id !== k) this.dismiss(k, true); else n++; }
    if (g.player.dead || this.war || n >= (this.lite ? 1 : 2)) return;
    for (const T of TURF) { if (this.crews[T.id] || this.quiet[T.id] > g.time || this.moveIn?.T === T) continue; const d = hyp(pp.x - T.x, pp.z - T.z); if (d > far || !g._fade && d < 95 && g.inView(T.x, 1, T.z, 14) && !colliders.segmentBlocked(T.x, T.z, g.camera.position.x, g.camera.position.z, 3)) continue; this.muster(T); break; }
  }

  // ---------- talking to them ----------
  onFoot() {
    const g = this.g, P = g.player, pp = P.pos; if (this.war || g.missions.active || g.inside) return; let o = null, p = null, bd = 2.5;
    for (const k in this.crews) { const c = this.crews[k]; if (c.mood === 'hot') continue; for (const q of c.list) { const d = hyp(q.pos.x - pp.x, q.pos.z - pp.z); if (this.up(q) && !(q.down > 0) && d < bd) { bd = d; o = c; p = q; } } } if (!p) return;
    const S = this.S, T = o.T, turn = () => { P.faceTo = null; P.ped.h = Math.atan2(p.pos.x - pp.x, p.pos.z - pp.z); };
    if (o.crew === 'you') {
      const out = [], due = Math.floor(S.pay[T.id] || 0);
      if (due >= 20) out.push([`Collect ${fmtMoney(due)}`, () => { turn(); S.pay[T.id] = 0; g.state.cash += due; P.act('give', 0.8); this.say(p, R.pick(['It\'s all there.', 'Good week.', 'Count it if you want.']), 'give', 0.9); g.audio.cash(); g.toast(`Collected <b>${fmtMoney(due)}</b> from ${T.name}.`); }]);
      if (this.with.length < 2) out.push([`Bring ${p.nm} along`, () => { turn(); P.act('wave', 1.2); this.join(p, o); }]);
      out.push([`Talk to ${p.nm}`, () => { turn(); P.act('talk', 1.4); this.say(p, R.pick(MINE.hi), 'talk'); }]); return out;
    }
    const C = CREWS[o.crew], rep = this.rep(o.crew);
    return [
      [`Talk to the ${C.name}`, () => { turn(); P.act('wave', 1.3); o.linger = Math.max(0, o.linger - 4); this.say(p, R.pick(rep >= 30 ? C.pal : rep < -20 ? C.last : C.hi), rep < -20 ? 'point' : 'talk'); }],
      ['Hand them $50', () => { if (g.state.cash < 50) return g.toast('Not enough cash.'); turn(); g.state.cash -= 50; P.act('give', 0.8); this.rep(o.crew, 10); o.linger = o.step = 0; g.audio.cash(); this.say(p, R.pick(['Now that\'s neighborly.', 'Aight. You can stand there.', 'See? Manners.']), 'agree'); g.toast(`${C.name}: <b>${this.mood(o.crew)}</b>.`); }],
      ['Tell them the corner\'s yours', () => { turn(); P.act('point', 1.5); P.ped.char.setExpression(3); P.painT = 2; this.rep(o.crew, -10); this.say(p, R.pick(C.go), 'point', 1.2); o.mood = 'calm'; this.rile(o); for (const q of o.list) q.attackT = 1.4; }],
    ];
  }
  mood(c) { const r = this.S.rep[c] || 0; return r <= -50 ? 'they want you gone' : r < -8 ? 'bad blood' : r < 30 ? 'they don\'t know you' : r < 70 ? 'you\'re good with them' : 'like family'; }

  // ---------- maps and menus ----------
  drawMap(c, X, Z, s, big) {
    const S = this.S, col = (T) => S.own[T.id] ? MINE.c : CREWS[T.crew].c; c.save(); c.lineWidth = 3 * s;
    for (const T of TURF) { const [a, b, d, e] = T.rect, x = X(a), z = Z(b), w = (d - a) * s, h = (e - b) * s, hot = S.raid?.id === T.id || this.war?.T === T; c.fillStyle = c.strokeStyle = col(T); c.globalAlpha = hot ? 0.24 + 0.1 * Math.sin(performance.now() / 260) : 0.17; c.fillRect(x, z, w, h); c.globalAlpha = 0.5; c.strokeRect(x + 1.5 * s, z + 1.5 * s, w - 3 * s, h - 3 * s); }
    if (this.war) { const T = this.war.T; c.globalAlpha = 0.8; c.strokeStyle = '#fff'; c.lineWidth = 2.5 * s; c.beginPath(); c.arc(X(T.x), Z(T.z), HOLD * s, 0, 7); c.stroke(); }
    if (big) { c.globalAlpha = 1; c.textAlign = 'left'; c.textBaseline = 'middle'; let x = 24; for (const C of [...Object.values(CREWS), MINE]) { c.fillStyle = C.c; c.fillRect(x, 858, 14, 14); c.fillStyle = 'rgba(255,255,255,.85)'; c.fillText(C.name, x + 21, 866); x += 42 + c.measureText(C.name).width; } }
    c.restore();
  }
  icons() {
    const S = this.S, out = []; if (this.g.missions.active) return;
    for (const T of TURF) { if (S.raid?.id === T.id) out.push({ x: T.x, z: T.z, c: CREWS[T.crew].c, t: '!', big: true, label: `Defend ${T.name}` }); else if (S.own[T.id] && S.pay[T.id] >= PAY[T.tier] * 0.5) out.push({ x: T.x, z: T.z, c: MINE.c, t: '$', label: `Collect at ${T.name}` }); else out.push({ x: T.x, z: T.z, c: S.own[T.id] ? MINE.c : CREWS[T.crew].c, t: '', small: true, label: T.name }); }
    if (this.war) for (const p of this.war.foes) out.push({ x: p.pos.x, z: p.pos.z, c: '#d8453e', t: '', small: true, label: 'Crew' }); return out;
  }
  brief() {
    const S = this.S, own = TURF.filter((T) => S.own[T.id]), due = own.reduce((a, T) => a + (S.pay[T.id] || 0), 0), r = S.raid && BY[S.raid.id];
    return [['Territory', `${own.length} of ${TURF.length} corners are yours.${own.length ? ` ${fmtMoney(due)} is waiting to be collected.` : ' Beat a crew off its corner, then hold it through three waves.'}`], ...(r ? [[`Defend ${r.name}`, `The ${CREWS[r.crew].name} want it back. ${Math.max(1, Math.ceil(S.raid.t / 60))} min left. You can let it go.`]] : []), ...Object.entries(CREWS).map(([k, C]) => [C.name, `${C.home}, ${TURF.filter((T) => T.crew === k && !S.own[T.id]).length} corners. ${this.mood(k)[0].toUpperCase() + this.mood(k).slice(1)}.`])];
  }
  stats() { const S = this.S, own = TURF.filter((T) => S.own[T.id]); return [['Territory', `${own.length} of ${TURF.length} corners, ${fmtMoney(own.reduce((a, T) => a + PAY[T.tier], 0))} a day`], ...Object.entries(CREWS).map(([k, C]) => [C.name, this.mood(k)])]; }
  apps() {
    const list = () => [...this.with.map((p) => [p.nm, `With you, ${p.health > 70 ? 'fine' : 'hurt'}. Enter to send home`, () => { this.say(p, 'Aight. Call me.', 'wave'); this.quit(p); }]), ...TURF.filter((T) => this.S.own[T.id]).map((T) => [T.name, `${fmtMoney(this.S.pay[T.id] || 0)} waiting. Enter for a waypoint`, () => { this.g.state.waypoint = { x: T.x, z: T.z }; this.g.gps.set(this.g.state.waypoint); this.g.toast('Waypoint set.'); }])];
    return [{ n: 'Crew', c: '#5a6472', i: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2.500 19c0-3.500 2.500-5 5.500-5s5.500 1.500 5.500 5M14 14.300c.6-.2 1.300-.3 2-.3 3 0 5.500 1.500 5.500 5"/>', items: () => { const l = list(); return l.length ? l.map(([a, b]) => [a, b]) : [['Nobody yet', 'Take a corner and your people will stand on it. They can come along, too.']]; }, use: (i) => list()[i]?.[2]() }];
  }
}
