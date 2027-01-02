// Pockets: food to go, first aid kits and spare vests. Buy them at counters and carts, carry a few, use them from I on foot,
// in cover or at the wheel. The menu never stops the game. Both leads share what's in here, the same as cash and guns.
import * as THREE from 'three';
import { POSES, UPPER_POSES } from './character.js';
import { MAT } from './materials.js';
import { Builder, G as K } from './kit.js';
import { makeFood } from './missions.js';
import { fmtMoney, clamp, hyp } from './util.js';

// name, short plural, price, how many fit, health, stamina, how it's used
const ITEMS = {
  pretzel: { n: 'Soft pretzel', p: 3, max: 5, hp: 25, use: 'eat', note: 'A little health' },
  cake: { n: 'Aunt Peg\'s butterscotch squares', p: 2, max: 5, hp: 15, use: 'snack', note: 'A little health' },
  ice: { n: 'Cherry water ice', p: 4, max: 3, hp: 20, st: 40, use: 'snack', note: 'A little health, some wind back' },
  soda: { n: 'Front Street black cherry', p: 2, max: 5, hp: 10, st: 100, use: 'drink', note: 'Gets your wind back' },
  steak: { n: 'Cheesesteak', p: 12, max: 2, hp: 70, use: 'eat', note: 'A lot of health' },
  kit: { n: 'First aid kit', p: 90, max: 2, hp: 100, use: 'patch', note: 'Full health, fast' },
  vest: { n: 'Body armor', p: 400, max: 2, use: 'vest', note: 'Full armor' },
};
const TIME = { eat: 3.6, snack: 3.1, drink: 2.8, patch: 3, vest: 2.6 }, WORKS = { eat: 0.36, snack: 0.38, drink: 0.4, patch: 0.7, vest: 0.62 }, BITES = { eat: [0.3, 0.54, 0.78], snack: [0.32, 0.56, 0.78], drink: [], patch: [], vest: [] };
const CARTS = [[-126, -158], [440, 105], [-200, -222], [53, 81], [-492, -515], [716, -10]], WINDOWS = [[326, 714], [388, 714]]; // the same carts and takeout windows as in missions.js
const SOLD = { cart: ['pretzel', 'ice', 'soda'], window: ['steak', 'soda'], diner: ['steak', 'pretzel', 'ice', 'soda'], store: ['cake', 'pretzel', 'soda', 'kit'], guns: ['vest'] };
const PLACE = { cart: 'Cart, to go', window: 'Pops\' Steaks, to go', diner: 'To go', store: 'To go', guns: 'Spare vests' };

// ---- poses. Each is one whole action, driven by how far along it is
const flip = (o) => Object.fromEntries(Object.entries(o).map(([k, d]) => [k.replace('Left', 'Right'), [-d[0], d[1], d[2]]]));
const R1 = { RightArm: [-0.12, -0.74, 0.6], RightForeArm: [0.45, 0.3, 0.8] }, R2 = { RightArm: [-0.2, -0.3, 0.93], RightForeArm: [0.62, 0.74, -0.18] };
const left = (o) => Object.fromEntries(Object.entries(o).map(([k, d]) => [k.replace('Right', 'Left'), [-d[0], d[1], d[2]]]));
const POCKET = { RightArm: [-0.32, -0.92, -0.18], RightForeArm: [-0.02, -0.9, 0.42], Neck: [-0.08, 0.98, 0.16] };
const bites = (dur, two, nod) => { const lo = two ? { ...R1, ...left(R1) } : R1, up = { ...(two ? { ...R2, ...left(R2) } : R2), Neck: nod }, f = [{ t: 0, d: {} }, { t: dur * 0.09, d: POCKET }, { t: dur * 0.2, d: lo }]; for (const k of [0.3, 0.54, 0.78]) f.push({ t: dur * (k - 0.02), d: up }, { t: dur * (k + 0.03), d: up }, { t: dur * (k + 0.12), d: lo }); f.push({ t: dur, d: {} }); return f; };
const NECKB = [0, 0.96, -0.26], swig = { RightArm: [-0.24, -0.06, 0.95], RightForeArm: [0.56, 0.78, -0.3], RightHand: [0.72, 0.42, -0.55], Neck: NECKB, Head: [0, 0.95, -0.3] };
const both = (a, f, x = {}) => ({ LeftArm: a, LeftForeArm: f, ...flip({ LeftArm: a, LeftForeArm: f }), ...x });
const wrapL = { LeftArm: [0.16, -0.72, 0.62], LeftForeArm: [-0.42, 0.2, 0.88], Neck: [0.08, 0.9, 0.42] }, wrap = (x, y, z) => ({ ...wrapL, RightArm: [-0.16, -0.7, 0.68], RightForeArm: [x, y, z] });
const strap = { RightArm: [-0.3, -0.72, 0.6], RightForeArm: [0.93, -0.1, 0.34], LeftArm: [0.62, -0.72, 0.1], LeftForeArm: [0.1, -0.4, 0.9], Neck: [0.2, 0.93, 0.28] }; // right hand across to the left side
const strap2 = { LeftArm: [0.3, -0.72, 0.6], LeftForeArm: [-0.93, -0.1, 0.34], RightArm: [-0.62, -0.72, 0.1], RightForeArm: [-0.1, -0.4, 0.9], Neck: [-0.2, 0.93, 0.28] };
const SEQ = {
  eat: bites(TIME.eat, true, [0, 0.95, 0.28]), snack: bites(TIME.snack, false, [0, 0.96, 0.24]),
  drink: [[0, {}], [0.25, POCKET], [0.55, R1], [0.95, swig], [1.5, { ...swig, Neck: [0, 0.94, -0.34] }], [1.95, swig], [2.35, R1], [2.8, {}]].map(([t, d]) => ({ t, d })),
  patch: [[0, {}], [0.3, POCKET], [0.7, wrap(0.5, 0.3, 0.8)], [0.95, wrap(0.72, 0.42, 0.55)], [1.2, wrap(0.62, 0.02, 0.78)], [1.45, wrap(0.4, 0.34, 0.85)], [1.7, wrap(0.72, 0.42, 0.55)], [1.95, wrap(0.62, 0.02, 0.78)], [2.2, wrap(0.4, 0.34, 0.85)], [2.5, { ...wrap(0.66, 0.2, 0.7), Neck: [0.05, 0.96, 0.25] }], [3, {}]].map(([t, d]) => ({ t, d })),
  vest: [[0, {}], [0.35, both([0.24, -0.76, 0.6], [-0.08, 0.05, 0.99], { Neck: [0, 0.94, 0.32] })], [0.8, both([0.5, 0.62, 0.6], [-0.22, 0.95, 0.12], { Neck: [0, 0.96, 0.24] })], [1.02, both([0.52, 0.66, 0.5], [-0.3, 0.92, -0.05], { Neck: [0, 0.9, 0.42] })], [1.45, both([0.42, -0.5, 0.74], [-0.5, 0.28, 0.8])], [1.8, strap], [2.15, strap2], [2.6, {}]].map(([t, d]) => ({ t, d })),
};
// at the wheel the legs stay seated, and food only takes one hand
const wheel = { LeftArm: [0.2, -0.5, 0.84], LeftForeArm: [-0.2, 0.2, 0.96], LeftHand: [-0.25, 0.3, 0.92] }, legs = { LeftUpLeg: [0.1, -0.06, 1], LeftLeg: [0.02, -1, 0.1], LeftFoot: [0, -0.3, 1] };
const SEATED = { ...legs, ...flip(legs), ...wheel, ...flip(wheel) };
for (const k in SEQ) {
  const one = k === 'eat' || k === 'snack' || k === 'drink'; POSES['pk_' + k] = { dur: TIME[k], upper: 1, frames: SEQ[k] }; UPPER_POSES.add('pk_' + k);
  POSES['pkcar_' + k] = { dur: TIME[k], frames: SEQ[k].map((f) => ({ t: f.t, hy: -0.44, d: { ...SEATED, ...f.d, ...(one ? wheel : null) } })) };
}
const CALM = /^(idle|walk|run|sprint|sneak|cover|winded|listen|lookout|give|guard)/, PASS = /^(jump|land|horn|draw|climbout|barge)/; // anything else in this list's place (a swing, a shot, a stumble) stops the meal

const vecs = () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), q: new THREE.Quaternion(), p: new THREE.Quaternion() });
const CSS = '#pockets{position:absolute;right:30px;top:50%;transform:translateY(-50%);width:330px;padding:12px 8px 9px;border-radius:4px;background:var(--plate);font-size:19px;line-height:1.25}#pockets h4{margin:0 8px 7px;font-weight:600;font-size:21px}#pockets p{margin:0;padding:3px 8px;color:var(--muted);font-size:17px}#pockets .r{display:grid;grid-template-columns:26px 1fr auto;align-items:center;padding:4px 8px 5px;border-radius:3px}#pockets .r.on{background:rgba(255,255,255,.13)}#pockets .r b{font-weight:600;font-variant-numeric:tabular-nums}#pockets .r i{font-style:normal;color:var(--muted)}#pockets .r.no{color:var(--muted)}#hud:has(#pockets:not([hidden])) #car-keys{visibility:hidden}#pockets hr{border:0;height:1px;margin:7px 8px;background:var(--line)}';

export class Pockets {
  constructor(g) {
    this.g = g; this.job = null; this.heal = null; this.shop = null; this.open = false; this.sel = 0; this.props = {}; this.next = null; this.worn = {};
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); this.el = document.createElement('div'); this.el.id = 'pockets'; this.el.hidden = true; document.getElementById('hud').append(this.el);
    // while the list is up its keys are the list's: taken out of the input before a gun or a shop sees them
    addEventListener('keydown', (e) => {
      if (!this.open || g.paused || e.repeat && e.code !== 'ArrowUp' && e.code !== 'ArrowDown' || g.hud.choosing) return; const c = e.code, n = c.startsWith('Digit') ? +c[5] : 0;
      if (!n && c !== 'ArrowUp' && c !== 'ArrowDown' && c !== 'Enter' && c !== 'Backspace') return; e.preventDefault(); g.input.pressed.delete(c); this.key(c, n);
    });
    g.events.on('lifeEnd', () => {
      this.stop(); this.show(false); this.heal = this.next = null; const s = this.st, L = g.state.looting, had = s.vest || L && Object.values(L.goods || {}).some((q) => q.n); s.vest = 0; if (L) L.goods = {}; this.lost = !!had;
    });
  }
  get st() { return this.g.state.pockets ??= {}; }
  n(k) { return this.st[k] || 0; }
  // puts one away. False when there is no more room for it
  add(k, n = 1) { const s = this.st; if (this.n(k) >= ITEMS[k].max) return false; s[k] = Math.min(ITEMS[k].max, this.n(k) + n); this.draw(); return true; }
  // a vest or kit off the street: used right there if you need it, kept if you don't
  found(k) { const P = this.g.player; if (k === 'vest' ? P.armor < 100 : P.health < 100) { this.next = { k, t: 2.5 }; return; } this.add(k); this.g.toast(`${ITEMS[k].n} packed away. <b>I</b> opens your pockets.`, 4); }
  room4(k) { return this.n(k) < ITEMS[k].max; }

  // ---------- the props ----------
  prop(k) {
    if (this.props[k]) return this.props[k]; if (k === 'pretzel' || k === 'steak') return (this.props[k] = new THREE.Group().add(makeFood(k))); const B = new Builder(), o = new THREE.Group(), x = -0.036, cyl = (key, a, b, h, c, y, n = 16) => B.add(key, K.cyl(a, b, h, n), c, { pos: [x, y, 0] });
    if (k === 'soda') { cyl('metal', 0.032, 0.032, 0.105, '#6b1230', 0); cyl('metal', 0.0325, 0.0325, 0.03, '#f0e7d6', 0.012); cyl('metal', 0.026, 0.032, 0.009, '#c9ccd0', 0.057); cyl('metal', 0.032, 0.026, 0.009, '#c9ccd0', -0.057); B.box('vc', 0.012, 0.002, 0.02, '#1a1a1c', x, 0.063, 0.008); }
    if (k === 'ice') { cyl('vc', 0.04, 0.028, 0.085, '#f4f1ea', 0); cyl('vc', 0.0385, 0.0345, 0.028, '#b3202c', 0.004); B.add('vc', K.sphere(0.037, 14, 8), '#c4142c', { pos: [x, 0.043, 0], scale: [1, 0.7, 1] }); B.add('vc', K.sphere(0.02, 8, 6), '#e0364a', { pos: [x - 0.008, 0.06, 0.008], scale: [1, 0.6, 1] }); B.box('wood', 0.008, 0.07, 0.003, '#d8b98a', x + 0.012, 0.085, -0.014, 0.3, { rz: -0.3 }); }
    if (k === 'cake') { B.box('vc', 0.062, 0.022, 0.1, '#f2ede0', x, -0.006, 0); B.box('vc', 0.052, 0.026, 0.09, '#d9a55c', x, 0.01, 0.004); B.box('vc', 0.053, 0.008, 0.091, '#b8681f', x, 0.026, 0.004); B.box('vc', 0.0625, 0.0225, 0.03, '#27477a', x, -0.006, -0.03); }
    if (k === 'kit') { B.add('vc', K.cyl(0.03, 0.03, 0.05, 18), '#f1eee6', { pos: [x, 0, 0] }); B.add('vc', K.cyl(0.009, 0.009, 0.051, 10), '#b9b3a6', { pos: [x, 0, 0] }); B.box('vc', 0.002, 0.048, 0.09, '#f6f3ec', x - 0.029, 0, 0.045); }
    if (k === 'vest') {
      const c = '#23262b', c2 = '#30353d', e = 0.86; for (const [s, col] of [[1, c], [-0.965, '#1a1c20']]) B.add('vc', new THREE.CylinderGeometry(0.192, 0.196, 0.33, 24, 1, true), col, { scale: [s, 1, Math.abs(s) * e] });
      for (const s of [-1, 1]) B.add('vc', new THREE.TorusGeometry(0.15, 0.016, 6, 12, Math.PI).rotateY(Math.PI / 2), c2, { pos: [s * 0.098, 0.155, 0], scale: [2.2, 0.72, 1] });
      for (const z of [1, -1]) { B.box('vc', 0.25, 0.13, 0.022, c2, 0, 0.115, z * 0.158); B.box('vc', 0.26, 0.022, 0.012, '#3b414a', 0, 0.02, z * 0.172); } for (const x1 of [-0.085, 0, 0.085]) { B.box('vc', 0.074, 0.11, 0.035, c2, x1, -0.08, 0.178); B.box('vc', 0.076, 0.03, 0.038, '#3b414a', x1, -0.035, 0.178); } for (const s of [-1, 1]) B.box('vc', 0.02, 0.09, 0.13, '#3b414a', s * 0.192, -0.06, 0);
    }
    o.add(B.build(MAT, { shadows: true })); return (this.props[k] = o);
  }

  // ---------- using something ----------
  why(k) { // a reason not to, or nothing
    const P = this.g.player, I = ITEMS[k], v = P.vehicle; if (P.dead || P.control || P.downT > 0 || P.enterT > 0 || !v && !P.onGround || v && !v.T.bike && (P.seatT ?? 1) < 1) return 'Not right now.';
    if (this.g.interact.act) return 'Not in the middle of this.'; if (v && (v.T.bike || v.boat && !v.T.motor)) return 'You need both hands for this.'; if (P.aiming || P.reT > 0) return 'Put the gun down first.';
    if (k === 'vest') return P.armor >= 100 ? 'You\'re already wearing one.' : null; const h = P.health + (this.heal?.who === P.lead ? this.heal.left : 0); return h >= 100 && !(I.st && P.stamina < 90) ? (k === 'kit' ? 'You\'re not hurt.' : 'You\'re full. Save it.') : null;
  }
  use(k, free = false) {
    const g = this.g, P = g.player; if (this.job || !free && !this.n(k)) return false; const no = this.why(k); if (no) { g.toast(no, 2.5); return false; }
    P.endGesture(); const C = P.ped.char, car = P.vehicle, I = ITEMS[k], J = { k, I, C, car, free, ped: P.ped, t: 0, k0: 0, bite: 0, off: 0, T: TIME[I.use], anim: (car ? 'pkcar_' : 'pk_') + I.use, prop: this.prop(k) };
    if (car) P.gunOut = false; C.hold(J.prop); J.prop.visible = false; J.prop.children[0].scale.setScalar(1); J.prop.children[0].position.set(0, 0, 0); J.prop.children[0].quaternion.identity(); this.job = J; const base = Object.getPrototypeOf(C).pose;
    // the walking, driving and cover code go on posing as they always do; for as long as this lasts the arms belong to the food
    C.pose = (dt, anim, sp, o = {}) => {
      const calm = car ? anim === 'steer' : CALM.test(anim); if (!calm && !PASS.test(anim) || C.held !== J.prop) { J.cut = true; return base.call(C, dt, anim, sp, o); }
      const r = calm ? base.call(C, dt, J.anim, sp, { ...o, scrub: Math.min(0.999, J.t / J.T) }) : base.call(C, dt, anim, sp, o); if (I.use === 'vest') this.dress(J); else if (calm && I.use !== 'patch' && J.k !== 'pretzel') this.aim(J); return r;
    };
    this.draw(); return true;
  }
  // whatever is near the mouth turns its open end to it: a can its rim, a cheesesteak its bitten end
  aim(J) {
    const C = J.C, v = this.V ||= vecs(), m = J.prop.children[0], long = J.k === 'steak' || J.k === 'cake'; C.root.updateMatrixWorld(true); C.root.getWorldQuaternion(v.q);
    C.bones.Head.getWorldPosition(v.a).add(v.c.set(0, 0.03, 0.1).applyQuaternion(v.q)); J.prop.worldToLocal(v.a); J.gap = v.a.length(); const k = clamp((0.3 - J.gap) / 0.12, 0, 1); v.b.copy(v.a).sub(v.c.set(-0.036, 0, 0)); if (v.b.lengthSq() < 1e-6) return; v.b.normalize();
    v.p.setFromUnitVectors(long ? v.c.set(0, 0, 1) : v.c.set(0, 1, 0), v.b); m.quaternion.identity().slerp(v.p, k); m.position.set(-0.036, 0, 0); m.position.sub(v.c.set(long && J.k === 'steak' ? 0 : -0.036, 0, 0).applyQuaternion(m.quaternion)); if (J.k === 'steak') m.position.multiplyScalar(k);
  }
  // the vest hangs between both hands, goes over the head, and ends up on the chest
  dress(J) {
    const C = J.C, b = C.bones, v = this.V ||= vecs(), m = J.prop.children[0]; C.root.updateMatrixWorld(true);
    b.LeftHand.getWorldPosition(v.a); b.RightHand.getWorldPosition(v.b).add(v.a).multiplyScalar(0.5); C.root.getWorldQuaternion(v.q); const k = clamp((J.t / J.T - 0.4) / 0.16, 0, 1), e = k * k * (3 - 2 * k); v.b.y -= 0.1 * (1 - e);
    const F = this.fit(C); b.Spine2.getWorldQuaternion(v.p); v.c.copy(F.at).applyQuaternion(v.p); v.p.multiply(F.q); v.b.lerp(v.c.add(b.Spine2.getWorldPosition(this._w ||= new THREE.Vector3())), e); v.q.slerp(v.p, e); m.scale.copy(F.size); J.prop.worldToLocal(v.b); m.position.copy(v.b); J.prop.getWorldQuaternion(v.p); m.quaternion.copy(v.p.invert().multiply(v.q));
  }
  // how a vest sits on this body: measured once off the chest in its rest pose, relative to the bone it rides on
  fit(C) {
    if (C.vestFit) return C.vestFit; const b = C.bones.Spine2; let I = null, x0 = 0.15, a = -0.13, z = 0.13;
    for (const m of C.meshes) { const i = m.skeleton ? m.skeleton.bones.indexOf(b) : -1; if (i < 0) continue; const J = m.skeleton.boneInverses[i], o = J.clone().invert().elements, p = m.geometry.attributes.position; if (!I) { I = J; x0 = 0; a = 9; z = -9; } for (let v = 0; v < p.count; v++) { const y = p.getY(v) - o[13], x = Math.abs(p.getX(v)), d = p.getZ(v) - o[14]; if (y < -0.2 || y > 0.02) continue; if (x < 0.13) { a = Math.min(a, d); z = Math.max(z, d); } if (y < -0.08 && x < 0.22) x0 = Math.max(x0, x); } }
    const q = I ? new THREE.Quaternion().setFromRotationMatrix(I) : new THREE.Quaternion(); return (C.vestFit = { q, at: new THREE.Vector3(0, -0.045, (a + z) / 2).applyQuaternion(q), size: new THREE.Vector3((x0 + 0.016) / 0.194, 1, ((z - a) / 2 + 0.014) / 0.168) });
  }
  stop() {
    const J = this.job; if (!J) return; this.job = null; const P = this.g.player; delete J.C.pose; J.C.anim = ''; if (J.C.held === J.prop) { J.C.hold(null); if (!P.vehicle && J.ped === P.ped) P.setWeapon(P.weapon); } if (J.free && !J.done) this.add(J.k); this.draw();
  }
  work(dt) {
    const g = this.g, P = g.player, J = this.job, I = J.I, u = I.use; if (J.cut || J.ped !== P.ped || J.car !== P.vehicle || P.dead || P.control || P.aiming || P.enterT > 0) return this.stop();
    P.stillFor = 0; J.t += dt; const f = J.t / J.T; if (!J.out && f > 0.1) { J.out = J.prop.visible = true; if (u === 'drink') g.audio?.burst?.({ dur: 0.22, freq: 5200, gain: 0.12 }); if (u === 'vest') g.audio?.burst?.({ dur: 0.12, freq: 1600, gain: 0.12 }); }
    const B = BITES[u]; if (J.bite < B.length && f > B[J.bite]) { J.bite++; g.audio?.burst?.({ dur: 0.05, freq: 1500, gain: 0.08 }); const s = 1 - J.bite * 0.2; J.prop.children[0].scale.set(J.k === 'pretzel' ? s : 1, J.k === 'ice' ? 1 - J.bite * 0.08 : 1, J.k === 'ice' ? 1 : s); }
    if (u === 'patch' && Math.floor(J.t / 0.75) !== J.off) { J.off = Math.floor(J.t / 0.75); g.audio?.burst?.({ dur: 0.16, freq: 3000, gain: 0.05 }); }
    if (!J.done && f > WORKS[u]) {
      J.done = true; if (!J.free) this.st[J.k] = Math.max(0, this.n(J.k) - 1); if (u === 'vest') { P.armor = 100; g.audio?.burst?.({ dur: 0.2, freq: 3600, gain: 0.14 }); } else { if (I.st) P.stamina = Math.min(100, P.stamina + I.st); const old = this.heal?.who === P.lead ? this.heal.left : 0; this.heal = { who: P.lead, left: I.hp + old, rate: u === 'patch' ? 45 : Math.max(5, I.hp / 6) }; if (u !== 'patch') g.state.ate++; } this.draw();
    }
    if (f >= 1) this.stop();
  }

  // ---------- the vest you're wearing ----------
  wear() {
    const P = this.g.player; for (const k in P.leads) {
      const L = P.leads[k], b = L.ped.char.bones.Spine2, on = L.armor > 0 && !(this.job?.k === 'vest' && this.job.ped === L.ped); let m = this.worn[k]; if (!on && !m) continue;
      if (!m) { m = this.worn[k] = this.prop('vest').children[0].clone(); m.scale.setScalar(1); m.position.set(0, 0, 0); m.quaternion.identity(); }
      if (on && m.parent !== b) { b.updateWorldMatrix(true, false); const s = 1 / b.getWorldScale(new THREE.Vector3()).y; b.add(m); const F = this.fit(L.ped.char); m.scale.copy(F.size).multiplyScalar(s); m.position.copy(F.at).multiplyScalar(s); m.quaternion.copy(F.q); } m.visible = on;
    }
  }

  // ---------- the list ----------
  rows() { return this.shop ? this.shop.list : Object.keys(ITEMS).filter((k) => this.n(k)); }
  show(on, shop = null) {
    const g = this.g; if (on === this.open && shop === this.shop) return; if (on && g.phone?.open) g.phone.toggle(); this.open = on; this.shop = on ? shop : null; this.sel = 0; this.el.hidden = !on; if (on || !g.phone?.open) g.input.phone = on; this.last = ''; if (on) g.audio?.ui?.(); this.draw();
  }
  key(c, n) {
    const l = this.rows(); if (c === 'Backspace') return this.show(false); if (c === 'ArrowUp' || c === 'ArrowDown') { if (l.length) this.sel = (this.sel + (c === 'ArrowUp' ? l.length - 1 : 1)) % l.length; return this.draw(); }
    if (n) { if (n > l.length) return; this.sel = n - 1; } const k = l[this.sel]; if (!k) return; this.draw(); this.shop ? this.buy(k) : this.use(k);
  }
  buy(k) {
    const g = this.g, s = g.state, I = ITEMS[k]; if (!this.room4(k)) return g.toast(`You can't carry more than ${I.max} of those.`, 2.5); if (s.cash < I.p) return g.toast(`You need <b>${fmtMoney(I.p)}</b> in cash.`, 2.5);
    s.cash -= I.p; g.audio.cash(); if (!this.job && !g.player.vehicle) g.player.act('give', 0.8); this.add(k); if (!this.st.tip) { this.st.tip = 1; g.toast('In your pockets. Press <b>I</b> to use it, anywhere.', 5); }
  }
  // things that only ride along: they're sold or worn elsewhere
  also() {
    const s = this.g.state, L = this.g.features.looting, o = [], v = L?.worth?.() || 0; if (v) o.push(`Stolen: ${L.list()}, about ${fmtMoney(v)} at Passyunk Pawn`); if (s.rob?.mask) o.push(s.rob.worn === this.g.player.active ? 'Ski mask, on your face' : 'Ski mask'); return o;
  }
  draw() {
    if (!this.open) return; const l = this.rows(), S = this.shop; this.sel = Math.min(this.sel, Math.max(0, l.length - 1)); const k = l[this.sel];
    const row = (q, i) => { const I = ITEMS[q], n = this.n(q); return `<div class="r${i === this.sel ? ' on' : ''}${S && (n >= I.max || this.g.state.cash < I.p) ? ' no' : ''}"><i>${i + 1}</i><span>${I.n}</span><b>${S ? `${fmtMoney(I.p)}&ensp;<i>${n}/${I.max}</i>` : n}</b></div>`; }, A = S ? [] : this.also();
    const h = `<h4>${S ? PLACE[S.kind] : 'Pockets'}</h4>${l.map(row).join('')}${k ? `<p>${ITEMS[k].note}. ${S ? 'Enter to buy' : 'Enter to use'}, I to close</p>` : `<p>${A.length ? 'Nothing to eat.' : 'Lint and a SEPTA transfer.'} Carts, diners and corner stores sell food to go.</p>`}${A.length ? '<hr>' + A.map((t) => `<p>${t}</p>`).join('') : ''}`;
    if (h !== this.last) this.el.innerHTML = this.last = h;
  }

  // ---------- game hooks ----------
  toGo(kind) { const p = this.g.player.pos, at = { x: p.x, z: p.z }; return ['Get something to go', () => this.show(true, { kind, list: SOLD[kind], at })]; }
  onFoot() {
    const p = this.g.player.pos, near = (l, d) => l.some((c) => hyp(p.x - c[0], p.z - c[1]) < d); if (this.g.inside || this.shop) return null; return near(CARTS, 3) ? [this.toGo('cart')] : near(WINDOWS, 6) ? [this.toGo('window')] : null;
  }
  room(r) {
    const kind = r.kind; if (!['store', 'diner', 'guns'].includes(kind) || r.door.build) return; const g = this.g, first = r.spots[0]; if (!first) return; const f = first.opts;
    first.opts = () => { const o = f(); if (this.shop) return []; if (kind !== 'guns') return o.length ? [...o, this.toGo(kind)] : o; const i = o.findIndex((q) => q[0].startsWith('Body armor')); if (i >= 0 && g.player.armor >= 100) o[i] = this.vestDeal(); return o; };
  }
  vestDeal() { return this.room4('vest') ? [`Spare body armor (${fmtMoney(ITEMS.vest.p)})`, () => this.buy('vest')] : ['Body armor (carrying two)', () => this.g.toast('You can\'t carry another one.')]; }
  update(dt) {
    const g = this.g, P = g.player; if (this.job) this.work(dt); this.wear(); if (this.open && (P.dead || g.phone?.open || g.photo || g._fade || g.hud.choosing || this.shop && hyp(P.pos.x - this.shop.at.x, P.pos.z - this.shop.at.z) > 3.2)) this.show(false);
    if (g.input.hit('KeyI') && !P.dead && !g.hud.choosing && !g._fade && !(g.ui.blocking)) this.show(!this.open); else if (this.open && (this.tick = (this.tick || 0) - dt) <= 0) { this.tick = 0.4; this.draw(); }
    const H = this.heal; if (H && !P.dead) { const s = Math.min(H.left, H.rate * dt); H.left -= s; H.who.health = Math.min(100, H.who.health + s); if (H.left <= 0.001 || H.who.health >= 100) this.heal = null; }
    const N = this.next; if (N && !P.gesture && !this.job) { if (this.use(N.k, true)) this.next = null; else { this.next = null; this.add(N.k); } } else if (N && (N.t -= dt) <= 0) { this.next = null; this.add(N.k); }
    if (this.lost && !P.dead && !g._fade) { this.lost = false; g.toast('Your spare vests and anything stolen are gone. They left you the food.', 5); }
  }
  controls() { return [['I', 'Pockets: food, first aid and spare vests. Arrows and Enter, or the number. Works in cover and at the wheel']]; }
  brief() { return [['Food to go', 'Carts, diners and corner stores sell food you can carry. Corner stores have first aid kits, Liberty Arms has spare vests. Press I to use them.']]; }
}
