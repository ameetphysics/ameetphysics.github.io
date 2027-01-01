// Icehouse Boxing, an old North Philly gym, and what training does for Dez and Gina. Four numbers each (strength, stamina,
// driving, shooting) that creep up with use and a little faster with training: two sessions of each workout count per day.
// Bench, heavy bag, treadmill, three rounds up the Art Museum steps, and a one minute round against the coach.
import * as THREE from 'three';
import { Builder } from './kit.js';
import { MAT } from './materials.js';
import { POSES, UPPER_POSES } from './character.js';
import { R, clamp, angDiff, damp, hyp } from './util.js';

const OWN = ['driving', 'shooting', 'stamina', 'strength'], PER_DAY = 2, OZ = 3000, NAME = 'Icehouse Boxing';
const WORK = { bench: 'Bench press', bag: 'Heavy bag', mill: 'Treadmill', spar: 'Sparring', steps: 'Museum steps' };
const FOOT = { x: -525, z: -540 }, TOP = { x: -549, z: -564 }; // bottom and top of the Art Museum steps
// where things stand in the room (the front door is on the +z wall)
const BENCH = { x: -4.55, z: 1.9 }, BAG = { x: -4.7, z: -3.9 }, MILL = { x: 4.9, z: 3.7 }, RING = { x: 2.7, z: -2.5, r: 2.75 }, H = 4.2;

// ---------- poses (same format as character.js) ----------
const G = { LeftArm: [0.38, -0.72, 0.58], LeftForeArm: [0.02, 0.8, 0.6], RightArm: [-0.38, -0.72, 0.58], RightForeArm: [-0.02, 0.8, 0.6] };
const BACK = { Hips: [0, 0.03, -1], Spine: [0, 0.03, -1], Spine1: [0, 0.03, -1], Spine2: [0, 0.02, -1], Neck: [0, 0.1, -1], Head: [0, 0.2, -1], LeftUpLeg: [0.4, -0.1, 0.92], LeftLeg: [0.06, -1, -0.1], LeftFoot: [0.15, -0.3, 1], RightUpLeg: [-0.4, -0.1, 0.92], RightLeg: [-0.06, -1, -0.1], RightFoot: [-0.15, -0.3, 1] };
const press = (t, k) => ({ t, abs: 0.6, d: { ...BACK, LeftArm: [0.84 - 0.62 * k, -0.4 + 1.36 * k, 0.24 - 0.2 * k], LeftForeArm: [-0.06 + 0.06 * k, 1, 0], LeftHand: [0, 0.45, -0.9], RightArm: [-0.84 + 0.62 * k, -0.4 + 1.36 * k, 0.24 - 0.2 * k], RightForeArm: [0.06 - 0.06 * k, 1, 0], RightHand: [0, 0.45, -0.9] } });
const SHELL = { Spine: [0, 0.95, 0.3], Neck: [0, 0.9, 0.42], LeftArm: [0.24, -0.5, 0.84], LeftForeArm: [-0.12, 0.98, 0.08], RightArm: [-0.24, -0.5, 0.84], RightForeArm: [0.12, 0.98, 0.08] };
const hold = (d, yaw) => ({ dur: 1, upper: 1, frames: [0, 1].map((t) => ({ t, d, yaw })) });
Object.assign(POSES, {
  gymPress: { dur: 1, frames: [0, 0.25, 0.5, 0.75, 1].map((k) => press(k, k)) },
  gymShell: hold(SHELL), // both gloves up in front of the face
  gymCockR: hold({ ...G, RightArm: [-0.5, -0.6, -0.55], RightForeArm: [-0.08, 0.4, 0.9] }, { Spine1: 0.42 }), // the shoulder goes back before the punch comes
  gymCockL: hold({ ...G, LeftArm: [0.5, -0.6, -0.55], LeftForeArm: [0.08, 0.4, 0.9] }, { Spine1: -0.42 }),
  gymShadow: { dur: 2.6, upper: 1, frames: [{ t: 0, d: G }, { t: 0.4, d: G }, { t: 0.53, d: { ...G, LeftArm: [0.08, 0.12, 1], LeftForeArm: [0.05, 0.1, 1] }, yaw: { Spine1: 0.4 } }, { t: 0.78, d: G }, { t: 0.92, d: { ...G, RightArm: [-0.08, 0.12, 1], RightForeArm: [-0.05, 0.1, 1] }, yaw: { Spine1: -0.45 } }, { t: 1.2, d: G }, { t: 1.7, d: SHELL }, { t: 2, d: SHELL }, { t: 2.6, d: G }] },
});
for (const n in POSES) if (POSES[n].upper) UPPER_POSES.add(n);

const HARD = ['Good. That\'s honest work.', 'Eat somethin\' with a vegetable in it tonight.', 'That\'s it. That\'s the whole secret. Do it again tomorrow.', 'I seen worse. I trained worse.'];
const SOFT = ['You was countin\' the ceiling tiles.', 'My aunt works harder than that at bingo.', 'It counts. Barely.', 'We\'ll call that a warm-up.'];
const TALK = ['Nobody\'s born with a jab, hon. You buy it one day at a time.', 'This place kept ice till \'52. Now it\'s the hottest room on Girard.', 'Watch my shoulder, not my gloves. The shoulder can\'t lie.', 'Hands up. When you\'re tired? Hands up.', 'Two hard sessions a day. After that you\'re just wearin\' out my equipment.'];

export class Gym {
  constructor(g) {
    this.g = g; this.rm = null;
    this.door = g.interiors.claim('gym', NAME, 50, -689, (r) => this.build(r), { sign: { bg: '#1d2a33', fg: '#e8e2d2' } });
    // use counts, but slowly, and without a message every time
    const was = g.skill; g.skill = (k, e) => { if (OWN.includes(k)) this.gain(k, e * 0.25); else was(k, e); };
    this.geo = null;
  }

  // ---------- the numbers ----------
  // G.state.skills is always the person you are playing; the other one's are kept here
  get S() {
    const s = this.g.state; if (s.gym) return s.gym; const now = Object.fromEntries(OWN.map((k) => [k, s.skills[k] || 0]));
    return (s.gym = { who: this.g.player.active, kept: { dez: { ...now }, gina: { ...now } }, done: {}, h: this.g.env.hour, t: 0, wins: 0, laps: 0 });
  }
  gain(k, e) { const s = this.g.state.skills; s[k] = Math.min(100, (s[k] || 0) + e / (1 + (s[k] || 0) / 45)); }
  get maxHealth() { return 100 + this.g.state.skills.strength * 0.25; } // the bar shows a share of this
  toughness() { return 100 / this.maxHealth; }
  left(id) { return PER_DAY - (this.S.done[this.g.player.active + id] || 0); }
  // a finished session: q is how well it went, 0 to 1
  log(id, q, gains) { const n = this.left(id); if (n <= 0) return; const D = this.S.done, k = this.g.player.active + id; D[k] = (D[k] || 0) + 1; for (const s in gains) this.gain(s, gains[s] * (0.35 + 0.65 * clamp(q, 0, 1))); }

  update(dt) {
    const g = this.g, P = g.player, S = this.S, sk = g.state.skills;
    if (S.who !== P.active) { S.kept[S.who] = Object.fromEntries(OWN.map((k) => [k, sk[k]])); Object.assign(sk, S.kept[P.active]); S.who = P.active; if (this.act) g.interact.endAct(); }
    // a new day when the clock goes past midnight, or after a day's worth of play if the clock is stopped in settings
    S.t += dt; if (g.env.hour < S.h - 0.01 || S.t > 1440) { S.done = {}; S.t = 0; } S.h = g.env.hour;
    if (P.bloom > 0) P.bloom = Math.max(0, P.bloom - dt * (0.02 + P.bloom) * sk.shooting * 0.012); // a practised hand settles sooner
    if (P.vehicle) P.vehicle.hands = 1 + sk.driving * 0.003; // and quicker hands on the wheel
    const M = this.rm; if (M && g.interiors.room !== M.room) { this.rm = null; if (this.act && this.act.kind !== 'laps') g.interact.endAct(); }
    if (this.rm) this.swing(dt);
  }

  stats() {
    const g = this.g, s = g.state.skills, P = g.player, o = this.S.kept[P.other()], day = Object.keys(WORK).filter((id) => this.left(id) < PER_DAY).map((id) => `${WORK[id].toLowerCase()} ${PER_DAY - this.left(id)} of ${PER_DAY}`).join(', ');
    const out = [['Whose numbers', P.lead.name], ['Full health', Math.round(this.maxHealth)], ['Flat-out sprint', `${(100 / (16 - s.stamina * 0.08)).toFixed(1)} s`], ['Punch', `${Math.round((s.strength * 0.18) / 16 * 100)}% harder`], ['Trained today', day ? day[0].toUpperCase() + day.slice(1) : 'Nothing yet'], ['Rounds won against Moe', this.S.wins]];
    if (P.ginaUnlocked) out.push([P.leads[P.other()].name, OWN.map((k) => `${k} ${Math.floor(o[k])}`).join(', ')]); return out;
  }
  brief() { return [[NAME, 'Girard Ave by Broad. Bench, heavy bag, treadmill, and a round with the coach. Two sessions of each count per day.'], ['Train on the steps', 'Art Museum. Three times up, twice down.']]; }
  icons() { return this.door ? (this._ic ||= [{ x: this.door.x, z: this.door.z, c: '#d9b56a', t: 'W', label: NAME + ' (gym)' }]) : []; }
  controls() { return [['Right mouse', 'Sparring: gloves up']]; }
  onFoot() { const g = this.g, p = g.player.pos; return !g.inside && hyp(p.x - FOOT.x, p.z - FOOT.z) < 3.5 ? [['Train on the steps (3 times up)', () => this.laps()]] : null; }

  // ---------- the room ----------
  build(r) {
    r.size(14, 13, H, { wall: '#8c8675', rail: '#34483f', trim: '#3a332d', floor: 'concrete', tile: 3, ceil: '#4b4640', lamp: 'shade', light: [1, 0.88, 0.7], windows: [[3.9, 2.6], [-4.2, 2.6]], doorC: '#28383f', bright: 1.15 });
    const M = this.rm = { room: r, ang: [0, 0], vel: [0, 0], roll: 0, spd: 0 }, soft = (x, z, w, d, h) => { r.solid(x, z, w, d, h); r.boxes[r.boxes.length - 1].kind = 'pole'; }; // low things the camera may look over
    r.box('vc', 6.4, 0.012, 3.4, '#2c2f31', -3.6, 0, 2.6); // rubber mat
    // ring: canvas, posts, three ropes and corner pads
    const q = RING.r, X = RING.x, Z = RING.z; r.box('vc', q * 2 + 0.5, 0.03, q * 2 + 0.5, '#24303a', X, 0, Z); r.box('vc', q * 2 - 0.1, 0.036, q * 2 - 0.1, '#b9b3a3', X, 0, Z); r.box('vc', 1.5, 0.04, 1.5, '#8f3a30', X, 0, Z, Math.PI / 4); r.box('vc', 1.3, 0.044, 1.3, '#b9b3a3', X, 0, Z, Math.PI / 4);
    for (const i of [-1, 1]) for (const j of [-1, 1]) { r.cyl('metal', 0.05, 0.05, 1.45, '#3d4247', X + i * q, 0, Z + j * q, 10); r.box('vc', 0.16, 0.85, 0.16, i === j ? '#8f2f28' : '#d8d2c4', X + i * (q - 0.1), 0.45, Z + j * (q - 0.1), Math.PI / 4); }
    [0.5, 0.87, 1.24].forEach((y, k) => { const c = ['#d8d2c4', '#d8d2c4', '#8f2f28'][k]; for (const s of [-1, 1]) { r.box('vc', q * 2, 0.035, 0.035, c, X, y, Z + s * q); r.box('vc', 0.035, 0.035, q * 2, c, X + s * q, y, Z); } });
    for (const s of [-1, 1]) { soft(X, Z + s * q, q * 2 + 0.1, 0.12, 1.3); soft(X + s * q, Z, 0.12, q * 2 + 0.1, 1.3); }
    r.stool(X + q + 0.75, Z + 1.4, '#8f2f28', 0.5); r.cyl('metal', 0.14, 0.11, 0.26, '#9aa0a6', X + q + 0.7, 0, Z + 0.8);
    // bench and rack: head to the wall
    const b = BENCH; r.box('vc', 1.3, 0.09, 0.3, '#7a241e', b.x - 0.42, 0.4, b.z); r.box('metal', 1.2, 0.05, 0.08, '#2c2f33', b.x - 0.42, 0.35, b.z); for (const s of [-0.95, 0.12]) r.box('metal', 0.06, 0.36, 0.42, '#2c2f33', b.x + s, 0, b.z);
    for (const s of [-1, 1]) { r.box('metal', 0.07, 1.04, 0.07, '#2c2f33', b.x - 0.86, 0, b.z + s * 0.52); r.box('metal', 0.5, 0.05, 0.07, '#2c2f33', b.x - 0.8, 0, b.z + s * 0.52); r.box('metal', 0.14, 0.05, 0.07, '#8b9096', b.x - 0.82, 1.0, b.z + s * 0.52); } soft(b.x - 0.45, b.z, 1.3, 0.5, 0.6);
    for (const [y, n] of [[0.38, 5], [0.78, 6]]) { r.box('metal', 0.34, 0.04, 2, '#2c2f33', -6.72, y, 3.95); for (let i = 0; i < n; i++) { const z = 3.12 + i * 1.65 / (n - 1), k = 0.055 + (n - i) * 0.006; r.box('metal', 0.26, 0.035, 0.035, '#a9adb1', -6.72, y + 0.04 + k - 0.017, z); for (const s of [-1, 1]) r.box('vc', 0.09, k * 2, k * 2, '#1e2022', -6.72 + s * 0.12, y + 0.04, z); } } for (const s of [-1, 1]) r.box('metal', 0.3, 0.8, 0.05, '#2c2f33', -6.72, 0, 3.95 + s * 0.98); r.solid(-6.72, 3.95, 0.4, 2.05, 1);
    // ceiling beam for the bags, and a speed bag platform
    r.box('metal', 0.16, 0.2, 5.6, '#33302c', BAG.x, H - 0.3, -3.2); r.box('wood', 0.7, 0.06, 0.7, '#6b4a30', -1.7, 2.02, -6.1); r.box('metal', 0.06, 0.06, 0.4, '#2c2f33', -1.7, 1.96, -6.3); r.ball('vc', 0.13, '#5c2019', -1.7, 1.84, -6.1); r.cyl('vc', 0.03, 0.09, 0.12, '#5c2019', -1.7, 1.9, -6.1);
    this.hang(r.B, BAG.x, H - 0.3, -1.3, '#23262a', 0); soft(BAG.x, -1.3, 0.36, 0.36, 2);
    // treadmill, looking out of the front window
    const m = MILL; r.box('vc', 0.86, 0.12, 1.75, '#1f2225', m.x, 0.02, m.z); r.box('vc', 0.52, 0.012, 1.6, '#101214', m.x, 0.14, m.z); for (const s of [-1, 1]) { r.box('metal', 0.1, 0.03, 1.7, '#6e747a', m.x + s * 0.34, 0.14, m.z); r.box('metal', 0.05, 1.05, 0.06, '#6e747a', m.x + s * 0.4, 0.14, m.z + 0.78); r.box('vc', 0.05, 0.05, 0.6, '#1f2225', m.x + s * 0.4, 0.95, m.z + 0.5); } r.box('vc', 0.88, 0.26, 0.09, '#1f2225', m.x, 1.12, m.z + 0.8); r.box('glow', 0.36, 0.12, 0.01, '#c2502e', m.x, 1.19, m.z + 0.75); r.box('vc', 0.56, 0.16, 0.14, '#1f2225', m.x, 0.02, m.z + 0.86); soft(m.x, m.z, 0.9, 1.8, 1.2);
    // the rest: lockers, a side bench, the coach's desk, fight cards
    for (let i = 0; i < 5; i++) { const x = -6.4 + i * 0.46; r.box('metal', 0.44, 1.9, 0.45, i % 3 ? '#4f6a6e' : '#476064', x, 0, -6.25); r.box('vc', 0.14, 0.05, 0.02, '#23262a', x, 1.55, -6.02); r.box('metal', 0.03, 0.12, 0.03, '#c0c4c8', x + 0.14, 1, -6.01); } r.solid(-5.48, -6.25, 2.3, 0.5, 1.9);
    r.desk(-2.75, 5.7, Math.PI, false); r.chair(-2.75, 6.15, Math.PI); r.box('wood', 0.36, 0.42, 1.7, '#6b4a30', 6.6, 0, 0.9); r.solid(6.6, 0.9, 0.4, 1.7, 0.45); r.box('vc', 0.3, 0.05, 0.5, '#d8d2c4', 6.6, 0.42, 0.5);
    r.sign(NAME, 3.6, 0.62, X, 3.35, -6.47, 0, { bg: '#1d2a33', fg: '#e8e2d2' }); r.sign('', 0.8, 1.15, 6.97, 1.9, -1, -Math.PI / 2, { lines: ['Blue Horizon rules', 'TILLERY', 'vs', 'KOWALCZYK', '10 rounds, 1979'], bg: '#d9c89c', fg: '#6e231c', size: 62 }); r.sign('', 0.8, 1.15, 6.97, 1.9, 0.9, -Math.PI / 2, { lines: ['Friday night', 'DELUCA', 'vs', 'BOONE', 'Kensington, 1984'], bg: '#26323b', fg: '#e8dcc0', size: 62 }); r.sign('', 1.5, 0.75, -6.97, 2.1, 1.9, Math.PI / 2, { lines: ['Wipe it down.', 'Put it back.', 'Hands up.'], bg: '#e4dece', fg: '#26282a', size: 70 });
    // moving parts are their own meshes: the bag you hit, the bar, the belt
    const part = (fn, x, y, z) => { const B = new Builder(); fn(B); const o = B.build(MAT, { shadows: false }); o.position.set(x, y, z); r.grp.add(o); return o; };
    M.bag = part((B) => this.hang(B, 0, 0, 0, '#5c2a1f', 1), BAG.x, H - 0.3, BAG.z);
    M.bar = part((B) => { const geo = (w, rad, z, c, mat) => { const e = new THREE.CylinderGeometry(rad, rad, w, 16); e.rotateX(Math.PI / 2); B.add(mat, e, c, { pos: [0, 0, z] }); }; geo(1.9, 0.014, 0, '#c4c8cc', 'metal'); for (const s of [-1, 1]) { geo(0.05, 0.2, s * 0.74, '#1c1e20', 'vc'); geo(0.04, 0.15, s * 0.79, '#2a2d30', 'vc'); geo(0.055, 0.035, s * 0.835, '#8b9096', 'metal'); } }, 0, 0, 0); this.rack();
    M.belt = part((B) => { for (let i = 0; i < 6; i++) B.box('vc', 0.5, 0.004, 0.03, '#34383c', 0, 0, -0.625 + i * 0.25); }, m.x, 0.153, m.z);
    // the coach, one on the other bag and one loosening up
    M.coach = r.person('civ', -0.9, 2.2, 0.3, 'idle', { staff: 1, look: { female: false, body: 'Male_Adult_17', tintShirt: '#3a4a52', height: 1, build: 1.04 } });
    r.person('civ', BAG.x, -2.12, 0, 'gymShadow', { look: { female: false, body: 'Male_Adult_08', tintShirt: '#c9c2b0' } }); r.person('civ', -1.6, -4.3, 2.4, 'gymShadow', { look: { female: true, body: 'Female_Adult_12', tintShirt: '#6e1f2b' } });
    const opt = (id, fn) => () => this.act ? [] : [[this.left(id) > 0 ? WORK[id] : WORK[id] + ' (done for today)', () => this.left(id) > 0 ? fn() : this.moe('That\'s your lot for today. Muscle grows when you sleep.')]];
    r.spot(b.x + 0.6, b.z, 1.4, opt('bench', () => this.bench())); r.spot(BAG.x + 0.5, BAG.z - 0.3, 1.5, opt('bag', () => this.bagWork())); r.spot(m.x - 0.2, m.z - 1, 1.5, opt('mill', () => this.mill()));
    r.spot(-0.9, 2.2, 1.9, () => { const c = M.coach; if (this.act || c.dead || c.state !== 'crowd') return []; return [[this.left('spar') > 0 ? 'Spar a round with Moe' : 'Sparring (done for today)', () => this.left('spar') > 0 ? this.spar() : this.moe('Twice in one day is plenty. Go home, ice your face.')], ['Talk', () => { this.g.player.act('listen', 2); this.moe(TALK[this.said = ((this.said ?? -1) + 1) % TALK.length]); }]]; });
  }
  // a heavy bag on its chains, hanging down from (x, y, z)
  hang(B, x, y, z, c, detail) { for (const s of [-1, 1]) B.add('metal', new THREE.CylinderGeometry(0.008, 0.008, 1.65, 5), '#8b9096', { pos: [x + s * 0.055, y - 0.8, z], rot: [0, 0, s * 0.075] }); B.add('vc', new THREE.CylinderGeometry(0.17, 0.18, 1.15, 18), c, { pos: [x, y - 2.2, z] }); for (const h of [1.72, 2.2, 2.7]) B.add('vc', new THREE.CylinderGeometry(0.183, 0.186, 0.05, 18), detail ? '#c9bfa8' : '#5a5f64', { pos: [x, y - h, z] }); }
  rack() { const M = this.rm; if (!M) return; M.bar.position.set(BENCH.x - 0.82, 1.075, BENCH.z); M.bar.rotation.set(0, 0, 0); }
  swing(dt) { // the bag is a damped pendulum
    const M = this.rm; for (const i of [0, 1]) { M.vel[i] += (-M.ang[i] * 12 - M.vel[i] * 0.9) * dt; M.ang[i] = clamp(M.ang[i] + M.vel[i] * dt, -0.16, 0.16); } M.bag.rotation.set(-M.ang[1], 0, M.ang[0]);
    if (M.spd > 0) { M.roll = (M.roll + M.spd * dt) % 0.25; M.belt.position.z = MILL.z + 0.125 - M.roll; }
  }
  moe(line, t = 3.4) { const g = this.g, c = this.rm?.coach; if (c && !c.dead) { c.char.say(1.8); c.sayT = 1.8; } g.hud.subtitle(`<b>Moe:</b> ${line}`, t); }

  // ---------- running a workout ----------
  get act() { return this.g.interact.act?.gym || null; }
  start(a) {
    const g = this.g, P = g.player; if (!g.interact.begin({ kind: 'gym', gym: a, update: (dt) => this.tick(a, dt), end: () => this.finish(a) })) return false;
    P.setWeapon('fists'); P.endGesture(); if (P.vel) P.vel.x = P.vel.z = 0; a.t = 0; a.me = P.ped; a.say = null; return true;
  }
  tick(a, dt) { const g = this.g; a.t += dt; if (g.input.hit('KeyX')) { a.quit = true; return g.interact.endAct(); } a.step(dt); }
  finish(a) { const P = this.g.player; if (P.weapon === 'fists') P.punching = 0; a.me.char.anim = ''; a.done?.(); if (P.vel) P.vel.x = P.vel.z = 0; if (a.say && !P.dead) this.moe(a.say); }
  key() { const i = this.g.input; if (i.hit('KeyE', 'Space') || i.mouse.lP) { i.pressed.delete('KeyE'); i.pressed.delete('Space'); return true; } return false; }
  look(yaw, pitch, dt) { const c = this.g.camRig; if (c.idle > 0.8) { c.yaw += angDiff(c.yaw, yaw) * Math.min(1, dt * 2.5); c.pitch += (pitch - c.pitch) * Math.min(1, dt * 2.5); } }
  // walk the body to a mark; true once there and turned
  walkTo(me, x, z, h, dt, sp = 1.9) {
    const dx = x - me.pos.x, dz = z - me.pos.z, d = hyp(dx, dz), go = d > 0.04; if (go) { const s = Math.min(d, sp * dt); me.pos.x += dx / d * s; me.pos.z += dz / d * s; }
    const want = d > 0.35 ? Math.atan2(dx, dz) : h; me.h += angDiff(me.h, want) * Math.min(1, dt * 10); me.char.root.rotation.y = me.h; me.char.pose(dt, go ? 'walk' : 'idle', go ? sp : 0); return !go && Math.abs(angDiff(me.h, h)) < 0.12;
  }

  bench() {
    const g = this.g, P = g.player, N = 8, a = { kind: 'bench', at: 'walk', n: 0, good: 0, k: 1, m: 0 }; if (!this.start(a)) return; P.control = 'gym';
    const me = a.me, X = BENCH.x, Z = OZ + BENCH.z, face = Math.PI / 2, v = new THREE.Vector3(), w = new THREE.Vector3(), bones = me.char.b, zone = () => [0.66 + a.n * 0.004, 0.9 - a.n * 0.01];
    const place = (k = 1) => { bones.hL.getWorldPosition(v); bones.hR.getWorldPosition(w); const M = this.rm; if (!M) return; const p = M.bar.position, x0 = BENCH.x - 0.82; p.set(x0 + ((v.x + w.x) / 2 - 0.07 - x0) * k, 1.075 + ((v.y + w.y) / 2 + 0.065 - 1.075) * k, BENCH.z); M.bar.rotation.x = clamp((v.y - w.y) * 0.6, -0.12, 0.12); };
    a.step = (dt) => {
      this.look(face + 0.75, 0.42, dt); if (a.at !== 'walk' && a.at !== 'up') g.camRig.eye = damp(g.camRig.eye || 0, -1.1, 9, dt); a.w = (a.w || 0) + dt; const go = (s) => { a.at = s; a.w = 0; };
      if (a.at === 'walk') { if (this.walkTo(me, X + 0.42, Z, face, dt) || a.w > 3) go('sit'); return; }
      if (a.at === 'sit' || a.at === 'up') { me.pos.x += (X + (a.at === 'sit' ? 0.02 : 0.3) - me.pos.x) * Math.min(1, dt * 6); me.pos.z = Z; me.h = face; me.char.root.rotation.y = face; me.char.pose(dt, 'sit'); if (a.w > 0.7) { if (a.at === 'up') return g.interact.endAct(); go('back'); } return; }
      if (a.at === 'back') { me.char.pose(dt, 'gymPress', 0, { scrub: 1 }); if (a.w > 0.4) place(Math.min(1, (a.w - 0.4) / 0.35)); if (a.w > 0.75) { g.audio?.clang?.(X, Z, 0.2); go('down'); } return; } // arms go up, then the bar comes off the hooks
      if (a.at === 'hook') { me.char.pose(dt, 'gymPress', 0, { scrub: 1 }); place(Math.max(0, 1 - a.w / 0.35)); if (a.w > 0.4) { this.rack(); g.audio?.clang?.(X, Z, 0.45); go('up'); } return; }
      // the bar comes down on its own; you time the push for the bottom
      const z = zone();
      if (a.at === 'down') {
        const T = 1.15 - a.n * 0.045; a.m = Math.min(1, a.m + dt / T); a.k = 1 - clamp(a.m / 0.82, 0, 1); g.hud.meter(true, a.m, z);
        const hit = this.key(); if (hit || a.m >= 1) { a.clean = hit && a.m > z[0] && a.m < z[1]; a.from = a.k; if (a.clean) a.good++; else me.char.setExpression(1); g.audio?.burst?.({ dur: 0.22, freq: 700, type: 'bandpass', q: 0.7, gain: a.clean ? 0.1 : 0.16 }); go('push'); }
      } else if (a.at === 'push') { // a mistimed rep is a slow, shaky one
        const T = a.clean ? 0.5 : 1.15, u = Math.min(1, a.w / T), e = a.clean ? u * u * (3 - 2 * u) : u * (0.72 + 0.28 * u) + Math.sin(a.w * 34) * 0.018 * (1 - u); a.k = a.from + (1 - a.from) * clamp(e, 0, 1); g.hud.meter(true, a.m, z);
        if (u >= 1) { a.n++; a.m = 0; me.char.setExpression(0); if (a.n >= N) { g.hud.meter(false); const q = a.good / N; this.log('bench', q, { strength: 1.8 }); a.say = R.pick(q > 0.6 ? HARD : SOFT); return go('hook'); } go('down'); }
      }
      me.char.pose(dt, 'gymPress', 0, { scrub: a.k }); place(); g.hud.objective(`Rep ${Math.min(N, a.n + 1)} of ${N}`); g.hud.prompt('<kbd>E</kbd>Push at the bottom <kbd>X</kbd>Stop');
    };
    a.done = () => { g.hud.meter(false); me.char.setExpression(0); this.rack(); if (g.player.ped === me && !g.player.dead) me.setPos(X + 0.72, Z, face); };
  }

  bagWork() {
    const g = this.g, P = g.player, LEN = 20, a = { kind: 'bag', at: 'walk', left: LEN, n: 0, good: 0, since: 9, pend: 0, p: 0 }; if (!this.start(a)) return; P.control = 'gym'; this.gloves(a.me, '#7a241e', a);
    const me = a.me, X = BAG.x + 0.86, Z = OZ + BAG.z, face = -Math.PI / 2, zone = [0.52, 0.8], CYC = 0.95;
    a.step = (dt) => {
      const M = this.rm; if (!M) return; this.look(face + Math.PI + 0.8, 0.12, dt); if (a.at === 'walk') { a.w = (a.w || 0) + dt; if (this.walkTo(me, X, Z, face, dt) || a.w > 3) a.at = 'work'; return; }
      a.left -= dt; a.since += dt; const m = a.n ? Math.min(1, a.since / CYC) : zone[0] + 0.1; g.hud.meter(true, m, zone); g.hud.timer(Math.max(0, a.left));
      if (this.key() && !(a.p > 0.12)) { // catch it on the way back and it cracks; early or late just pushes it
        a.clean = m >= zone[0] && m <= zone[1]; a.since = 0; a.pend = 0.13; a.p = 0.4; me.strike = ['punchL', 'punch', 'punchL', 'hook', 'uppercut'][a.n % 5]; me.char.anim = ''; a.n++; if (a.clean) a.good++; g.audio?.whoosh?.();
      }
      if (a.pend > 0 && (a.pend -= dt) <= 0) { M.vel[0] = -(a.clean ? 0.42 : 0.2); M.vel[1] = (me.strike === 'punchL' ? 1 : -1) * 0.09; if (a.clean) g.audio?.punch?.(); g.audio?.thud?.(X, Z, a.clean ? 0.7 : 0.35); }
      if (a.p > 0) a.p -= dt; me.h = face; me.char.root.rotation.y = face; me.char.pose(dt, a.p > 0 ? 'punch' : 'guard', 0, { strike: me.strike });
      g.hud.objective(`Heavy bag<small>${a.good} clean</small>`); g.hud.prompt('<kbd>E</kbd>Hit it as it swings back <kbd>X</kbd>Stop');
      if (a.left <= 0) { const q = clamp(a.good / 15, 0, 1); this.log('bag', q, { strength: 1, stamina: 0.7 }); a.say = R.pick(q > 0.6 ? HARD : SOFT); g.interact.endAct(); }
    };
    a.done = () => { g.hud.meter(false); a.bare?.(); if (!P.dead) P.act('winded', 1.6); };
  }

  mill() {
    const g = this.g, P = g.player, LEN = 25, a = { kind: 'mill', at: 'walk', left: LEN, v: 0.15, inn: 0, slow: 0, z: 0 }; if (!this.start(a)) return; P.control = 'gym';
    const me = a.me, X = MILL.x, Z = OZ + MILL.z;
    a.step = (dt) => {
      const M = this.rm; if (!M) return; a.w = (a.w || 0) + dt;
      if (a.at === 'walk') { if (this.walkTo(me, X, Z - 1.25, 0, dt) || a.w > 3) { a.at = 'on'; a.w = 0; } return; }
      if (a.at === 'on') { const u = Math.min(1, a.w / 0.5); me.pos.z = Z - 1.25 + 1.25 * u; me.pos.y = 0.15 * Math.min(1, u * 2); me.h = 0; me.char.root.rotation.y = 0; me.char.pose(dt, 'walk', 2); if (u >= 1) { a.at = 'run'; a.stage = new THREE.Group(); g.scene.add(a.stage); a.stage.add(me.char.root); } return; } // off the ground plane: the legs follow the belt, not the floor
      this.look(Math.PI + 0.85, 0.14, dt); a.left -= dt; const T = LEN - a.left, want = clamp(0.3 + T * 0.016 + Math.sin(T * 0.75) * 0.13, 0.2, 0.86), zone = [want - 0.11, want + 0.11], inp = g.input;
      a.v = clamp(a.v + (inp.down('KeyW', 'ArrowUp', 'ShiftLeft') ? 0.5 : -0.36) * dt, 0, 1); const on = a.v > zone[0] && a.v < zone[1]; if (on) a.inn += dt; a.slow = T > 3 && a.v < zone[0] - 0.08 ? a.slow + dt : 0;
      const pace = 1.6 + a.v * 5.6; M.spd = 1.6 + want * 5.6; a.z = damp(a.z, clamp((a.v - want) * 1.1, -0.42, 0.24) - Math.min(0.3, a.slow * 0.15), 3, dt); me.pos.set(X, 0.153, Z + a.z); me.h = 0; me.char.root.rotation.y = 0; me.char.pose(dt, pace > 5.2 ? 'sprint' : pace < 2.4 ? 'walk' : 'run', pace);
      const half = Math.floor(me.char.stride * 2); if (half !== a.half) { a.half = half; g.audio?.step?.(pace > 5 ? 1.3 : 0.9); }
      g.hud.meter(true, a.v, zone); g.hud.timer(Math.max(0, a.left)); g.hud.objective('Keep up with the belt'); g.hud.prompt('<kbd>W</kbd>Hold to run faster, let go to ease off <kbd>X</kbd>Stop');
      if (a.slow > 2.2) { a.off = true; a.say = 'Belt\'s undefeated. Get up, get back on.'; return g.interact.endAct(); }
      if (a.left <= 0) { const q = a.inn / LEN / 0.8; this.log('mill', q, { stamina: 1.9 }); a.say = R.pick(q > 0.6 ? HARD : SOFT); g.interact.endAct(); }
    };
    a.done = () => { g.hud.meter(false); if (this.rm) this.rm.spd = 0; if (a.stage) { g.scene.add(me.char.root); g.scene.remove(a.stage); } if (P.dead) return; me.pos.y = 0; me.pos.z = Z - 1.3; me.pos.x = X; P.control = null; if (a.off) { P.tumble(0, -3.2); g.audio?.thud?.(X, Z, 1); } else P.act('winded', 1.8); };
  }

  // ---------- one round with the coach ----------
  spar() {
    const g = this.g, P = g.player; if (P.health < 45) return this.moe('Look at you. Eat somethin\' and heal up, then we\'ll talk.'); const c = this.rm?.coach; if (!c || c.dead) return;
    const lvl = Math.min(4, this.S.wins), a = { kind: 'spar', left: 60, mine: 0, his: 0, wind: 200 + lvl * 35, c, hp: P.health, lvl, at: 'in', cd: 1.4, side: 1, sideT: 0, hits: 0 }; if (!this.start(a)) return; P.control = 'gym';
    const me = a.me, X = RING.x, Z = OZ + RING.z;
    g.fade(() => { if (g.interact.act?.gym !== a || !this.rm) return; me.setPos(X - 1.7, Z + 1.7, 2.36); c.setPos(X + 1.7, Z - 1.7, -0.78); c.state = 'script'; c.scriptAnim = 'guard'; this.gloves(me, '#7a241e', a); this.gloves(c, '#2b4a63', a); g.camRig.yaw = 2.36 + Math.PI - 0.35; g.camRig.pitch = 0.16; g.camRig.eye = undefined; a.at = 'ready'; a.w = 0; });
    c.spar = (dmg) => {
      if (a.at !== 'fight' || c.down > 0) return; if (a.cover > 0) { g.audio?.thud?.(c.pos.x, c.pos.z, 0.4); c.char.jolt(c.pos.x - me.pos.x, c.pos.z - me.pos.z, 1.5); return; } // caught on the gloves
      a.mine++; a.wind -= dmg; a.hits++; a.hitAt = g.time; g.audio?.punch?.(); const l = hyp(c.pos.x - me.pos.x, c.pos.z - me.pos.z) || 1; c.kbx = (c.pos.x - me.pos.x) / l; c.kbz = (c.pos.z - me.pos.z) / l; c.char.jolt(c.kbx, c.kbz, 4);
      if (a.wind <= 0) { c.stagger = 0; c.down = 3; c.knock(c.kbx, c.kbz, 1.8); c.react = () => {}; return this.bell(a, true); }
      c.reel('punch', me.strike === 'punchL' ? 0 : 1); c.stagger = c.staggerMax = 0.42; c.react = null; a.cock = 0; a.swing = 0; if (a.hits >= 2) { a.hits = 0; a.cover = 0.7 + R() * 0.5 + lvl * 0.1; a.cd = Math.min(a.cd, 0.75); }
    };
    a.shove = c.shove; c.shove = () => { if (a.cover > 0) { a.cover = 0; a.cd = Math.max(a.cd, 0.6); } const l = hyp(c.pos.x - me.pos.x, c.pos.z - me.pos.z) || 1; c.kbx = (c.pos.x - me.pos.x) / l; c.kbz = (c.pos.z - me.pos.z) / l; c.reel('shove'); c.stagger = 0.45; c.react = null; }; // a push opens the guard
    a.step = (dt) => this.sparStep(a, dt, lvl);
    a.done = () => {
      a.bare?.(); delete c.spar; delete c.shove; c.react = c.down > 0 ? () => {} : null; if (!P.dead) P.health = Math.max(P.health, a.hp); // headgear: what the round took, the stool gives back
      const home = () => { if (c.removed || c.dead) return; c.state = 'crowd'; c.scriptAnim = null; c.char.setExpression(0); if (c.home) c.setPos(c.home.x, c.home.z, 0.3); }; const out = () => { home(); if (!P.dead && this.rm && P.ped === me) { me.setPos(0.9, OZ + 2.7, -1.9); g.camRig.yaw = -1.9 + Math.PI; g.camRig.eye = undefined; } };
      if (P.dead || !this.rm || a.at === 'in') home(); else if (g._fade) out(); else g.fade(out);
    };
  }
  sparStep(a, dt, lvl) {
    const g = this.g, P = g.player, c = a.c, me = a.me, inp = g.input; a.w = (a.w || 0) + dt; if (c.dead || c.removed) return g.interact.endAct();
    if (a.at === 'in') return;
    const dx = me.pos.x - c.pos.x, dz = me.pos.z - c.pos.z, d = hyp(dx, dz) || 1, to = Math.atan2(dx, dz);
    if (a.at === 'ready') { me.h = to + Math.PI; me.char.root.rotation.y = me.h; me.char.pose(dt, 'guard'); if (!a.told) { a.told = true; this.moe('Shoulder goes back, punch is comin\'. Gloves up or get out the way.'); } if (a.w > 1.8) { a.at = 'fight'; P.control = null; this.ding(1); } return; }
    if (a.at === 'over') { P.punchAt = g.time - 9; if (a.w > a.end) g.interact.endAct(); return; }
    // your side: gloves stay up, right mouse covers
    if (P.weapon !== 'fists') P.setWeapon('fists'); P.punchAt = Math.max(P.punchAt ?? -9, g.time - 1.2); const cover = (inp.mouse.r || inp.gp?.()?.b[6] > 0.5) && !(P.reelT > 0) && !(P.pendingHit) && P.fireT < 0.2; if (cover) { P.fireT = 0.12; P.punching = 0.1; me.strike = 'gymShell'; me.h += angDiff(me.h, to + Math.PI) * Math.min(1, dt * 10); }
    a.left -= dt; g.hud.timer(Math.max(0, a.left)); g.hud.objective(`One round with Moe<small>You landed ${a.mine}, he landed ${a.his}</small>`); g.hud.prompt('<kbd>Left mouse</kbd>Punch <kbd>Right mouse</kbd>Gloves up <kbd>X</kbd>Stop');
    if (a.left <= 0) return this.bell(a, false);
    if (c.stagger > 0 || c.down > 0) return; // peds.js is playing the hit
    // his side: hold the range, circle, show the shoulder, then throw
    c.h += angDiff(c.h, to) * Math.min(1, dt * 9); if (a.cover > 0) a.cover -= dt; if (g.time - (a.hitAt ?? -9) > 1.6) a.hits = 0;
    if (a.swing > 0) { const was = a.swing; a.swing -= dt; c.scriptSpeed = 0; if (was > 0.27 && a.swing <= 0.27) this.moeLands(a, d, cover); if (a.swing <= 0) { if (a.more > 0) { a.more--; this.cock(a, 0.2); } else a.cd = Math.max(0.45, 1.15 - lvl * 0.12) + R() * 0.9; } return; }
    if (a.cock > 0) { a.cock -= dt; if (d > 1.15) this.step(c, dx, dz, 2.4, dt, to); if (a.cock <= 0) { a.swing = 0.4; c.strike = a.hand ? (R() < 0.3 ? 'hook' : 'punch') : 'punchL'; c.scriptAnim = 'punch'; c.char.anim = ''; g.audio?.whoosh?.(); } return; }
    a.cd -= dt; if ((a.sideT -= dt) <= 0) { a.sideT = 0.8 + R() * 1.4; a.side = R() < 0.5 ? -1 : 1; }
    c.scriptAnim = a.cover > 0 ? 'gymShell' : 'guard'; const want = a.cover > 0 ? 1.7 : 1.35, f = clamp((d - want) * 2.2, -1, 1), sx = -dz / d * a.side * 0.55, sz = dx / d * a.side * 0.55; this.step(c, dx / d * f + sx, dz / d * f + sz, d > 2.2 ? 2.6 : 1.5, dt, to);
    if (a.cd <= 0 && d < 1.75 && !(a.cover > 0)) { a.more = R() < 0.25 + lvl * 0.12 ? 1 : 0; this.cock(a, 0.46 - lvl * 0.045); }
  }
  step(c, x, z, sp, dt, face) { const h = c.h; c.move(dt, x, z, sp * Math.min(1, hyp(x, z))); c.h = h + angDiff(h, face) * Math.min(1, dt * 6); }
  cock(a, t) { a.cock = t; a.hand = !a.hand; a.c.scriptAnim = a.hand ? 'gymCockR' : 'gymCockL'; }
  moeLands(a, d, cover) {
    const g = this.g, P = g.player, c = a.c; if (d > 1.62) return; if (cover) { g.audio?.thud?.(c.pos.x, c.pos.z, 0.45); a.me.char.jolt(a.me.pos.x - c.pos.x, a.me.pos.z - c.pos.z, 1.6); return; }
    a.his++; g.audio?.punch?.(); g.fx.shake = Math.max(g.fx.shake, 0.05); if (!g.state.god) { P.hurtAt = g.time; P.health = Math.max(5, P.health - 5); g.ui.damageFlash(); } P.flinch(c, 'punch'); if (P.health < 24) { a.stopped = true; this.bell(a, false); }
  }
  ding(n) { for (let i = 0; i < n; i++) { this.g.audio?.beep?.(1180, 0.7, 0.09, 'triangle', i * 0.28); this.g.audio?.beep?.(2790, 0.4, 0.03, 'sine', i * 0.28); } }
  bell(a, ko) {
    const g = this.g, P = g.player, c = a.c, win = ko || !a.stopped && a.mine > a.his; a.at = 'over'; a.w = 0; a.end = ko ? 3.6 : 2.4; a.cover = 0; this.ding(3); g.hud.timer(null); g.hud.objective(''); if (!(c.down > 0)) { c.scriptAnim = 'idle'; c.scriptSpeed = 0; }
    this.log('spar', win ? 1 : 0.35 + Math.min(0.4, a.mine * 0.03), { strength: 1.2, stamina: 1.2 }); if (win) this.S.wins++;
    g.big(ko ? 'Coach is down' : win ? 'Your round' : a.stopped ? 'Moe calls it' : a.mine === a.his ? 'Even round' : 'Moe\'s round', `${a.mine} landed, ${a.his} taken`, 2.6); P.act(win ? 'fistpump' : 'winded', 2);
    a.say = ko ? 'Heh. Been a while since I seen that ceiling.' : win ? R.pick(['You\'re gettin\' there. Next time I ain\'t bein\' polite.', 'Alright, alright. Tell nobody.']) : R.pick(['You drop your left when you\'re thinkin\'. Quit thinkin\'.', 'Sixty-one years old. Sixty-one.', 'Gloves up. They\'re not earmuffs, but you could try.']);
  }
  // red or blue gloves on both hands while it lasts; one shared shape
  gloves(ped, color, a) {
    if (!this.geo) { const B = new Builder(); B.add('vc', new THREE.SphereGeometry(0.075, 12, 9), '#ffffff', { pos: [0, 0.1, 0], scale: [0.95, 1.25, 0.95] }); B.add('vc', new THREE.SphereGeometry(0.034, 8, 6), '#ffffff', { pos: [0.055, 0.07, 0.03], scale: [1, 1.5, 1] }); B.add('vc', new THREE.CylinderGeometry(0.05, 0.047, 0.09, 12), '#d8d2c4', { pos: [0, 0.0, 0] }); this.geo = B.build(MAT, { shadows: false }).children[0].geometry; this.mats = {}; }
    const mat = this.mats[color] ||= new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.45 }), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), was = a.bare, put = [];
    for (const s of ['Left', 'Right']) { const hand = ped.char.b[s === 'Left' ? 'hL' : 'hR'], tip = ped.char.bones[s + 'HandMiddle1']; if (!hand) continue; const m = new THREE.Mesh(this.geo, mat), k = 1 / hand.getWorldScale(v).x; if (tip) m.quaternion.setFromUnitVectors(up, v.copy(tip.position).normalize()); m.scale.setScalar(k); hand.add(m); put.push(m); }
    a.bare = () => { was?.(); for (const m of put) m.removeFromParent(); };
  }

  // ---------- outdoors ----------
  laps() {
    const g = this.g, P = g.player; if (this.left('steps') <= 0) return g.hud.subtitle('Your legs are done with these steps for today.', 3); const a = { kind: 'laps', leg: 0 }; if (!this.start(a)) return;
    const mark = () => { const up = a.leg % 2 === 0; g.missions.marker = { ...(up ? TOP : FOOT) }; g.hud.objective(up ? `Up the steps, <b>${a.leg / 2 + 1}</b> of 3` : 'Back down to the <b>bottom</b>'); g.audio?.beep?.(up ? 740 : 620, 0.09, 0.08, 'sine'); }; mark();
    a.step = () => {
      const p = P.pos; g.hud.timer(a.t); g.hud.prompt('<kbd>X</kbd>Stop'); if (P.vehicle || g.police.stars > 0 || g.inside || a.t > 150 || hyp(p.x - FOOT.x, p.z - FOOT.z) > 75) return g.interact.endAct();
      if (!(a.leg % 2 ? hyp(p.x - FOOT.x, p.z - FOOT.z) < 5 && p.y < 0.8 : p.y > 9.6)) return; if (++a.leg < 5) return mark();
      const q = clamp((75 - a.t) / 30, 0, 1), S = this.S; S.laps++; this.log('steps', q, { stamina: 1.8, strength: 0.4 }); S.best = Math.min(S.best || 999, a.t); g.hud.subtitle(q > 0.6 ? 'Three times up. The whole Parkway saw it.' : 'Three times up. Your knees would like a word.', 3.5); g.interact.endAct(); P.act('cheer', 3); g.audio?.crowd?.('cheer', p.x, p.z, 4);
    };
  }
}
