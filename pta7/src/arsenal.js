// The arsenal: bats, knives, long guns and things you throw. Their models, how people hold and use them, the weapon wheel,
// the scope, what is in flight or burning, and the counter at Liberty Arms.
import * as THREE from 'three';
import { WEAPONS } from './player.js';
import { hooks } from './character.js';
import { Builder, extrudeShape } from './kit.js';
import { heightAt } from './city.js';
import { KIND } from './props.js';
import { colliders } from './map.js';
import { R, clamp, angDiff, lerp, hyp, fmtMoney } from './util.js';

// ---------------------------------------------------------------- the table
// melee: swung, no ammo. thrown: ammo is how many you carry. car: can be fired one-handed from a car. price, box: rounds and what they cost at the counter
Object.assign(WEAPONS.fists, { melee: true });
Object.assign(WEAPONS.pistol, { car: true, price: 600, box: [36, 120] });
Object.assign(WEAPONS.smg, { car: true, price: 2500, box: [90, 300] });
Object.assign(WEAPONS, {
  shotgun: { name: 'Pump shotgun', key: 4, dmg: 17, pellets: 8, fall: 16, rate: 0.95, range: 48, spread: 0.034, bloom: 0.004, kick: 0.05, clip: 6, reload: 0.56, single: true, long: true, npc: 1.7, price: 1200, box: [16, 90] },
  rifle: { name: 'Assault rifle', key: 5, dmg: 32, rate: 0.105, range: 130, spread: 0.006, bloom: 0.0075, kick: 0.012, clip: 30, reload: 2.2, long: true, npc: 1.15, price: 4200, box: [60, 360] },
  hunting: { name: 'Hunting rifle', key: 6, dmg: 125, rate: 1.45, range: 320, spread: 0.0008, bloom: 0.002, kick: 0.045, clip: 5, reload: 2.6, long: true, scope: true, npc: 2, price: 2800, box: [15, 150] },
  bat: { name: 'Baseball bat', key: 7, melee: true, dmg: 42, rate: 0.72, reach: 1.75, hit: 0.24, npc: 1.7, price: 60 },
  knife: { name: 'Knife', key: 7, melee: true, dmg: 34, rate: 0.46, reach: 1.45, hit: 0.15, npc: 1.6, price: 90 },
  grenade: { name: 'Grenades', key: 8, thrown: true, rate: 0.9, price: 350, box: [2, 350] },
  molotov: { name: 'Molotovs', key: 8, thrown: true, rate: 0.9, price: 140, box: [2, 140] },
});
const ORDER = ['fists', 'pistol', 'smg', 'shotgun', 'rifle', 'hunting', 'grenade', 'molotov', 'knife', 'bat'];

// ---------------------------------------------------------------- models: origin at the grip, barrel along +z, one shared geometry each
const STEEL = '#26282b', DARK = '#17181a', WOOD = '#6b4226', cache = {}; let mat;
class Maker extends Builder {
  b(w, h, d, c, x, y, z, rx = 0) { return this.box('a', w, h, d, c, x, y, z, 0, { rx }); }
  tube(r0, r1, z0, z1, c, y, x = 0, n = 12) { return this.add('a', new THREE.CylinderGeometry(r1, r0, z1 - z0, n), c, { pos: [x, y, (z0 + z1) / 2], rot: [Math.PI / 2, 0, 0] }); }
  side(pts, thick, c, bevel = 0.004) { const g = extrudeShape(pts, thick - bevel * 2, bevel); g.rotateY(-Math.PI / 2); return this.add('a', g, c); } // an outline seen from the side: [z, y]
  spin(pts, c, n = 14, along = true) { const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), n); return this.add('a', g, c, along ? { rot: [Math.PI / 2, 0, 0] } : {}); }
}
const GRIP = [[-0.012, 0.02], [0.03, 0.02], [0.012, -0.075], [-0.038, -0.07]];
const MAKE = {
  pistol(m) { m.side([[-0.045, 0.02], [-0.05, 0.05], [0.135, 0.05], [0.14, 0.022]], 0.028, STEEL, 0.003); m.side([[-0.035, 0.024], [0.12, 0.024], [0.118, 0.008], [0.03, 0.006], [0.004, -0.072], [-0.045, -0.066], [-0.022, 0.004]], 0.026, DARK, 0.003); m.tube(0.006, 0.006, 0.135, 0.145, DARK, 0.037); m.b(0.006, 0.006, 0.012, DARK, 0, 0.056, 0.125); m.b(0.012, 0.007, 0.01, DARK, 0, 0.056, -0.038); m.b(0.006, 0.004, 0.05, DARK, 0, -0.018, 0.048); m.b(0.006, 0.026, 0.004, DARK, 0, -0.006, 0.072); },
  smg(m) { m.b(0.04, 0.052, 0.25, STEEL, 0, 0.048, 0.055); m.side(GRIP, 0.032, DARK); m.b(0.024, 0.13, 0.034, STEEL, 0, -0.12, -0.02, -0.22); m.tube(0.011, 0.011, 0.18, 0.25, DARK, 0.048); m.b(0.012, 0.016, 0.02, DARK, 0, 0.082, 0.16); m.b(0.014, 0.014, 0.02, DARK, 0, 0.081, -0.05); m.b(0.006, 0.004, 0.055, DARK, 0, -0.014, 0.05); m.b(0.006, 0.034, 0.004, DARK, 0, 0.004, 0.077); for (const x of [-0.023, 0.023]) m.b(0.004, 0.01, 0.19, DARK, x, 0.034, 0.02); m.b(0.05, 0.045, 0.008, DARK, 0, 0.034, -0.078); },
  shotgun(m) {
    m.side([[-0.01, 0.045], [-0.1, 0.028], [-0.31, 0.018], [-0.31, -0.105], [-0.12, -0.035], [-0.045, -0.035], [0, 0.006]], 0.036, WOOD, 0.007); m.b(0.038, 0.13, 0.014, DARK, 0, -0.043, -0.313);
    m.side([[-0.02, 0.012], [-0.012, 0.062], [0.17, 0.062], [0.17, 0.006]], 0.036, STEEL); m.b(0.038, 0.014, 0.06, DARK, 0, 0.045, 0.075); m.tube(0.0115, 0.0115, 0.17, 0.64, STEEL, 0.052); m.tube(0.012, 0.012, 0.17, 0.52, DARK, 0.026); m.b(0.03, 0.044, 0.012, STEEL, 0, 0.04, 0.5); m.b(0.005, 0.008, 0.008, '#c9b26a', 0, 0.067, 0.63); m.b(0.007, 0.004, 0.06, DARK, 0, -0.02, 0.045); m.b(0.007, 0.028, 0.004, DARK, 0, -0.006, 0.075);
  },
  pump(m) { m.tube(0.021, 0.021, -0.075, 0.075, WOOD, 0); for (let i = -3; i < 4; i++) m.tube(0.0228, 0.0228, i * 0.02 - 0.004, i * 0.02 + 0.004, '#4d2e1a', 0); },
  rifle(m) {
    m.side(GRIP, 0.03, DARK); m.side([[-0.075, 0.018], [-0.08, 0.075], [0.16, 0.075], [0.16, 0.012], [0.03, 0.006], [0.03, 0.018]], 0.036, STEEL); m.tube(0.013, 0.013, -0.2, -0.075, DARK, 0.05); m.side([[-0.14, 0.064], [-0.29, 0.066], [-0.3, -0.055], [-0.27, -0.058], [-0.2, 0.018], [-0.14, 0.03]], 0.032, DARK);
    m.side([[0.058, 0.012], [0.112, 0.012], [0.135, -0.075], [0.17, -0.145], [0.118, -0.165], [0.08, -0.085]], 0.024, '#33363a', 0.003); m.b(0.044, 0.046, 0.2, '#2f3236', 0, 0.05, 0.262); for (let i = 0; i < 5; i++) m.b(0.046, 0.012, 0.018, DARK, 0, 0.05, 0.185 + i * 0.036); m.tube(0.0085, 0.0085, 0.36, 0.53, STEEL, 0.052); m.tube(0.0125, 0.0125, 0.51, 0.56, DARK, 0.052); m.side([[0.375, 0.05], [0.395, 0.105], [0.405, 0.105], [0.415, 0.05]], 0.012, DARK, 0.002);
    m.b(0.016, 0.01, 0.2, DARK, 0, 0.08, 0.04); m.b(0.03, 0.036, 0.05, DARK, 0, 0.102, 0.045); m.b(0.006, 0.004, 0.05, DARK, 0, -0.016, 0.05);
  },
  hunting(m) {
    m.side([[-0.02, 0.046], [-0.12, 0.03], [-0.32, 0.028], [-0.325, -0.1], [-0.13, -0.038], [-0.05, -0.04], [0.0, 0.004], [0.4, 0.016], [0.42, 0.034], [0.4, 0.044]], 0.036, '#7a4a28', 0.008); m.b(0.036, 0.13, 0.014, DARK, 0, -0.036, -0.328); m.tube(0.0145, 0.014, -0.035, 0.18, STEEL, 0.052); m.tube(0.0125, 0.0085, 0.18, 0.72, STEEL, 0.052);
    m.tube(0.014, 0.014, -0.02, 0.19, DARK, 0.1); m.tube(0.019, 0.021, 0.19, 0.25, DARK, 0.1); m.tube(0.02, 0.018, -0.075, -0.02, DARK, 0.1); m.tube(0.017, 0.017, 0.2505, 0.252, '#5b7388', 0.1); for (const z of [0.02, 0.14]) m.b(0.02, 0.034, 0.016, STEEL, 0, 0.076, z); m.b(0.018, 0.018, 0.018, DARK, 0, 0.12, 0.085);
    m.b(0.045, 0.007, 0.007, '#8b8f94', -0.032, 0.042, -0.005); m.add('a', new THREE.SphereGeometry(0.0095, 10, 8), '#8b8f94', { pos: [-0.056, 0.038, -0.005] }); m.b(0.007, 0.004, 0.05, DARK, 0, -0.024, 0.04); m.b(0.007, 0.026, 0.004, DARK, 0, -0.012, 0.066);
  },
  bat(m) { m.spin([[0, -0.115], [0.022, -0.113], [0.024, -0.1], [0.014, -0.09], [0.0125, 0.08], [0.016, 0.24], [0.026, 0.42], [0.032, 0.54], [0.0325, 0.66], [0.027, 0.69], [0, 0.697]], '#c39a62'); m.tube(0.0142, 0.0142, -0.088, 0.13, '#2a2725', 0); m.tube(0.0335, 0.0338, 0.5, 0.508, '#7c5a34', 0); },
  knife(m) { m.side([[-0.055, 0.012], [0.05, 0.013], [0.052, -0.012], [0.02, -0.009], [-0.02, -0.013], [-0.058, -0.012]], 0.019, '#1e1f21', 0.004); m.b(0.022, 0.038, 0.008, '#55595e', 0, 0, 0.056); m.side([[0.058, 0.0135], [0.16, 0.0135], [0.215, -0.004], [0.185, -0.012], [0.058, -0.013]], 0.0042, '#b9bec4', 0.0012); },
  grenade(m) { m.spin([[0, -0.045], [0.02, -0.042], [0.03, -0.02], [0.031, 0.008], [0.025, 0.03], [0.013, 0.038], [0.012, 0.052], [0, 0.053]], '#46502f', 14, false); m.b(0.034, 0.006, 0.066, '#46502f', 0, 0.004, 0); m.b(0.066, 0.006, 0.034, '#46502f', 0, -0.012, 0); m.b(0.012, 0.007, 0.03, '#8b8f94', 0, 0.054, 0.01); m.b(0.012, 0.062, 0.004, '#8b8f94', 0, 0.026, 0.034, -0.12); m.add('a', new THREE.TorusGeometry(0.011, 0.0018, 6, 14), '#c9b26a', { pos: [-0.018, 0.048, 0], rot: [0, Math.PI / 2, 0] }); },
  molotov(m) { m.spin([[0, -0.09], [0.034, -0.089], [0.036, -0.08], [0.036, 0.03], [0.03, 0.055], [0.0145, 0.085], [0.0135, 0.13], [0.0155, 0.132], [0.0155, 0.142], [0, 0.143]], '#5a3a1c', 16, false); m.spin([[0.0365, -0.045], [0.0368, -0.044], [0.0368, 0.015], [0.0365, 0.016]], '#d8d0b8', 16, false); m.b(0.018, 0.05, 0.012, '#d9d2c2', 0.003, 0.158, 0, 0.18); m.b(0.012, 0.045, 0.014, '#c4bca9', -0.012, 0.13, 0.012, 0.35); },
};
function geo(k) { if (cache[k]) return cache[k]; const m = new Maker(); MAKE[k](m); const g = m.merge(m.parts.a.map((x) => { const q = x.index ? x.toNonIndexed() : x; return q; })); g.computeBoundingBox(); return cache[k] = g; }
export function makeWeapon(k) {
  mat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.3 });
  const g = new THREE.Group(), add = (n) => { const o = new THREE.Mesh(geo(n), mat); o.castShadow = true; g.add(o); return o; }; add(k); g.userData.w = k; g.userData.melee = !!WEAPONS[k].melee;
  if (k === 'shotgun') { const p = add('pump'); p.position.set(0, 0.026, PUMP); p.name = 'pump'; } return g;
}
const PUMP = 0.31;
for (const k in MAKE) if (WEAPONS[k]) WEAPONS[k].model = () => makeWeapon(k);

// ---------------------------------------------------------------- how people hold them
// The gun leads and the arms follow. Each stance says where the grip is, measured from between the shoulders (x left, y up, z ahead),
// where the barrel points, which way is up, how far the chest turns, and how much the left hand holds on.
const S = (p, d, u, turn = 0, left = 1) => [...p, ...d, ...u, turn, left];
const LONG = { low: S([-0.13, -0.29, 0.17], [0.72, -0.3, 0.62], [0.1, 0.9, 0.42], -0.1), port: S([-0.13, -0.32, 0.2], [0.62, 0.58, 0.45], [-0.45, 0.8, -0.3], -0.08), aim: S([-0.09, 0.055, 0.24], [0, 0, 1], [0, 1, 0], -0.5), load: S([-0.12, -0.2, 0.21], [0.42, 0.3, 0.85], [-0.55, 0.8, 0], -0.25) };
const BAT = { low: S([-0.21, -0.27, 0.2], [-0.12, 0.84, -0.52], [0, 0.5, 0.86], 0, 0), port: S([-0.27, -0.34, 0.2], [-0.18, 0.86, 0.36], [0, -0.4, 0.9], 0, 0), aim: S([-0.13, -0.13, 0.22], [-0.3, 0.88, -0.32], [0, 0.35, 0.93], -0.35) };
const KNIFE = { aim: S([-0.15, -0.26, 0.3], [0.2, 0.18, 1], [0, 1, 0], -0.2, 0) };
const TOSS = { aim: S([-0.17, -0.3, 0.26], [0.1, 0.3, 1], [0, 1, 0], 0, 0) };
const SETS = { shotgun: LONG, rifle: LONG, hunting: LONG, bat: BAT, knife: KNIFE, grenade: TOSS, molotov: TOSS };
// moves: [time, stance] pairs
const back = BAT.aim, MOVES = {
  swing: [[0, back], [0.1, S([-0.2, -0.1, 0.1], [-0.6, 0.62, -0.5], [0, 0.4, 0.9], -0.75)], [0.18, S([-0.12, -0.2, 0.34], [-0.85, 0.05, 0.5], [0, 1, 0], -0.2)], [0.24, S([-0.02, -0.2, 0.42], [-0.05, 0.02, 1], [0, 1, 0], 0.15)], [0.34, S([0.12, -0.12, 0.32], [0.92, 0.28, 0.15], [0, 1, 0], 0.55)], [0.46, S([0.1, -0.08, 0.28], [0.6, 0.7, -0.35], [0, 0.6, 0.6], 0.4)], [0.7, back]],
  chop: [[0, back], [0.12, S([-0.1, 0.16, 0.12], [-0.12, 0.62, -0.78], [0, 0.7, 0.6], -0.2)], [0.19, S([-0.08, 0.08, 0.36], [0, 0.8, 0.6], [0, 0.6, -0.8], 0)], [0.25, S([-0.04, -0.2, 0.42], [0.04, -0.08, 1], [0, 1, 0], 0.12)], [0.38, S([0.02, -0.34, 0.34], [0.2, -0.65, 0.75], [0, 0.7, 0.6], 0.2)], [0.7, back]],
  stab: [[0, KNIFE.aim], [0.07, S([-0.24, -0.26, 0.1], [0.1, 0.1, 1], [0, 1, 0], -0.45, 0)], [0.15, S([-0.03, -0.12, 0.52], [0.03, 0.05, 1], [0, 1, 0], 0.4, 0)], [0.22, S([-0.04, -0.13, 0.5], [0.03, 0.05, 1], [0, 1, 0], 0.38, 0)], [0.44, KNIFE.aim]],
  slash: [[0, KNIFE.aim], [0.08, S([-0.34, -0.02, 0.18], [-0.55, 0.45, 0.7], [0, 0.8, -0.4], -0.5, 0)], [0.16, S([-0.06, -0.12, 0.47], [0.25, 0, 1], [0.8, 0.5, 0], 0.15, 0)], [0.25, S([0.12, -0.24, 0.34], [0.9, -0.15, 0.4], [0.3, 0.9, 0], 0.4, 0)], [0.44, KNIFE.aim]],
  windup: [[0, TOSS.aim], [0.22, S([-0.3, 0.16, -0.12], [-0.15, 0.95, -0.35], [0, 0.35, 0.9], -0.6, 0)], [1e3, S([-0.3, 0.16, -0.12], [-0.15, 0.95, -0.35], [0, 0.35, 0.9], -0.6, 0)]],
  lob: [[0, S([-0.3, 0.16, -0.12], [-0.15, 0.95, -0.35], [0, 0.35, 0.9], -0.6, 0)], [0.09, S([-0.22, 0.28, 0.16], [-0.05, 0.9, 0.35], [0, -0.3, 0.9], -0.1, 0)], [0.17, S([-0.1, 0.16, 0.46], [0.02, 0.1, 1], [0, 1, 0], 0.3, 0)], [0.32, S([0.06, -0.22, 0.36], [0.4, -0.7, 0.6], [0, 0.6, 0.7], 0.45, 0)], [0.62, TOSS.aim]],
};
const END = { swing: 0.62, chop: 0.62, stab: 0.4, slash: 0.4, lob: 0.55 };
const REST = new Set(['idle', 'walk', 'winded', 'listen', 'talk', 'argue', 'lookout', 'draw', 'crouch', 'sneak', 'sneakIdle', 'point', 'yell', 'coverLowGun', 'coverLow', 'climbout']), FAST = new Set(['run', 'sprint', 'barge', 'jump', 'land', 'coverTallGun', 'coverTall']), FACE = new Set(['aim', 'shoot', 'guard']), BLOWS = new Set(['punch', 'punchL', 'uppercut', 'hook']);
const stance = (set, n) => FACE.has(n) ? set.aim : n === 'reload' ? set.load || set.aim : FAST.has(n) ? set.port : REST.has(n) || n.startsWith('idle_') ? set.low : null;

const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion(), A = v(), B = v(), C = v(), E = v(), N = v(), PO = v(), T1 = v(), T2 = v(), GP = v(), GD = v(), GU = v(), GX = v(), HP = v(), MID = v(), Q1 = q(), Q2 = q(), Q3 = q(), QY = q(), QG = q(), M1 = new THREE.Matrix4(), YUP = new THREE.Vector3(0, 1, 0), OFF = new THREE.Vector3(0, 0.085, 0.02), LAY = q().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), cur = new Float64Array(11);
const at = (b, o) => o.setFromMatrixPosition(b.matrixWorld);
function setQ(ch, bone, wq) { if (!ch._base.has(bone)) ch._base.set(bone, bone.quaternion.clone()); bone.parent.getWorldQuaternion(Q1); bone.quaternion.copy(Q1.invert().multiply(wq)); bone.updateMatrixWorld(true); }
function swingTo(ch, bone, from, to) { Q2.setFromUnitVectors(from.normalize(), to.normalize()); bone.getWorldQuaternion(Q3); setQ(ch, bone, Q3.premultiply(Q2)); }
// two-bone reach: put the wrist at T with the elbow toward the pole
function reach(ch, up, fo, ha, T, pole) {
  at(up, A); at(fo, B); at(ha, C); const l1 = A.distanceTo(B), l2 = B.distanceTo(C); N.copy(T).sub(A); const d = clamp(N.length(), 0.08, (l1 + l2) * 0.998); N.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); pole.addScaledVector(N, -pole.dot(N)).normalize(); E.copy(A).addScaledVector(N, x).addScaledVector(pole, h);
  swingTo(ch, up, T1.copy(B).sub(A), T2.copy(E).sub(A)); at(fo, B); at(ha, C); swingTo(ch, fo, T1.copy(C).sub(B), T2.copy(A).addScaledVector(N, d).sub(B));
}
function sample(K, t, out) { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1), e = k * k * (3 - 2 * k); for (let j = 0; j < 11; j++) out[j] = a[1][j] + (b[1][j] - a[1][j]) * e; return out; }

// close the fingers round whatever is held. Worked out once per skeleton as a turn of each finger joint in its own space, so it costs next to nothing
const CURLS = new WeakMap(), CURL = { Index: [0.55, 0.6, 0.4], Middle: [0.95, 0.95, 0.6], Ring: [1, 1, 0.6], Pinky: [1.05, 1, 0.6], Little: [1.05, 1, 0.6] };
function curl(ch, side, k) {
  const rig = ch.rig; let C0 = CURLS.get(rig); if (!C0) CURLS.set(rig, C0 = {}); let L = C0[side];
  if (!L) { const bones = ch.bones, i = bones[side + 'HandIndex1'], m = bones[side + 'HandMiddle1'], h = bones[side + 'Hand']; L = C0[side] = []; if (!i || !m) return;
    at(h, A); at(m, B); at(i, C); const y = B.clone().sub(A).normalize(), z = B.clone().sub(C); z.addScaledVector(y, -z.dot(y)).normalize();
    for (const f in CURL) for (let n = 0; n < 3; n++) { const b = bones[side + 'Hand' + f + (n + 1)]; if (b) L.push([b.name, new THREE.Quaternion().setFromAxisAngle(z.clone().applyQuaternion(b.getWorldQuaternion(Q1).invert()), (side === 'Left' ? 1 : -1) * CURL[f][n] * (side === 'Left' && f === 'Index' ? 1.5 : 1))]); } }
  for (const [n, d] of L) { const b = ch.bones[n]; if (!b) continue; if (!ch._base.has(b)) ch._base.set(b, b.quaternion.clone()); if (k > 0.98) b.quaternion.multiply(d); else b.quaternion.multiply(Q1.identity().slerp(d, k)); }
}
// start a swing, stab or throw on anyone holding the right thing
export function move(ch, k) { const H = ch.hw ||= { w: 0, s: null }; H.move = k; H.t = 0; }
// which body animation goes under the stance (called before the pose is chosen)
hooks.remap = (ch, name) => {
  const w = ch.held.userData.w; if (!w || !WEAPONS[w]) return name;
  if (WEAPONS[w].melee) { if (BLOWS.has(name)) { if (ch.anim === '') { const H = ch.hw; move(ch, w === 'bat' ? H?.last === 'swing' ? 'chop' : 'swing' : H?.last === 'stab' ? 'slash' : 'stab'); ch.hw.last = ch.hw.move; ch.anim = 'guard'; } return 'guard'; } if (name === 'aim' || name === 'shoot') return 'guard'; }
  if (WEAPONS[w].thrown && (name === 'aim' || name === 'shoot')) return 'guard';
  return name;
};
// called at the end of Character.pose: moves the arms onto whatever is held
hooks.carry = (ch, dt, name, opts) => {
  const w = ch.held.userData.w, set = SETS[w]; if (!w) return; curl(ch, 'Right', 1); if (!set) { if (ch.hw) { ch.hw.s = null; ch.hw.w = 0; } return; }
  const H = ch.hw ||= { w: 0, s: null }; if (H.of !== w) { H.of = w; H.s = null; H.w = 0; if (H.move && !END[H.move] !== !WEAPONS[w].thrown) H.move = null; H.work = 9; }
  if (H.move) { H.t += dt; if (END[H.move] && H.t > END[H.move]) H.move = null; } const W = WEAPONS[w];
  const goal = H.move ? sample(MOVES[H.move], H.t, cur) : stance(set, name); H.w = lerp(H.w, goal ? 1 : 0, 1 - Math.exp(-dt * (H.move ? 30 : 13))); if (H.w < 0.01) { H.s = null; return; }
  if (goal) { if (!H.s) H.s = Float64Array.from(goal); const k = 1 - Math.exp(-dt * (H.move ? 45 : FACE.has(name) ? 18 : 11)); for (let i = 0; i < 11; i++) H.s[i] += (goal[i] - H.s[i]) * k; }
  if (!H.s) return; const s = H.s, k = H.w, b = ch.b, bones = ch.bones;
  // recoil, then the pump or the bolt
  if (name === 'shoot' && W.long) { if (H.was !== 'shoot') { H.kick = 1; H.work = 0; } else if (w === 'rifle') H.kick = Math.max(H.kick, 0.6); } H.was = name; H.kick = (H.kick || 0) * Math.exp(-dt * 11); H.work = (H.work ?? 9) + dt;
  const rack = W.rate > 0.5 && W.long ? clamp(1 - Math.abs(H.work - 0.46) / 0.17, 0, 1) : 0, pump = ch.held.getObjectByName('pump'); if (pump) pump.position.z = PUMP - 0.085 * rack;
  // turn the chest side-on, and the head back to the front
  ch.root.updateMatrixWorld(true); ch.root.getWorldQuaternion(QY); if (Math.abs(s[9]) > 0.02) { ch._rotWorld(bones.Spine1 || bones.Spine, YUP, s[9] * k); (bones.Spine1 || bones.Spine).updateMatrixWorld(true); ch._rotWorld(bones.Neck, YUP, -s[9] * k * 0.9); bones.Neck.updateMatrixWorld(true); }
  const aiming = FACE.has(name) && W.long, pitch = aiming ? (opts.pitch || 0) : 0, sc = ch.root.scale.y; at(b.uaR, A); at(b.uaL, B); MID.copy(A).add(B).multiplyScalar(0.5);
  GP.set(s[0], s[1], s[2]); GD.set(s[3], s[4], s[5]).normalize(); GU.set(s[6], s[7], s[8]);
  if (H.kick > 0.01) { GP.z -= 0.045 * H.kick; GP.y += 0.012 * H.kick; GD.y += 0.09 * H.kick; } if (rack && w === 'hunting') { GU.x += 0.35 * rack; GP.y -= 0.03 * rack; }
  if (pitch) { const cs = Math.cos(pitch), sn = Math.sin(pitch), y = GD.y, z = GD.z, py = GP.y, pz = GP.z; GD.y = y * cs + z * sn; GD.z = z * cs - y * sn; GP.y = py + pz * sn * 0.9; GP.z = pz * cs; }
  if (name === 'run' || name === 'sprint') { GP.y += Math.sin(ch.stride * Math.PI * 4) * 0.018; GP.x += Math.sin(ch.stride * Math.PI * 2) * 0.02; }
  if (name === 'reload' && W.long) GD.y += Math.sin(ch.animT * 9) * 0.03;
  GP.multiplyScalar(sc).applyQuaternion(QY).add(MID); GD.normalize().applyQuaternion(QY); GU.applyQuaternion(QY); GX.crossVectors(GU, GD).normalize(); GU.crossVectors(GD, GX); M1.makeBasis(GX, GU, GD); QG.setFromRotationMatrix(M1);
  // right hand: turned so the gun lies as asked, wrist behind the grip
  Q3.copy(ch.grip.quaternion).multiply(LAY).invert(); const HQ = Q2.copy(QG).multiply(Q3); b.hR.getWorldQuaternion(Q3); Q3.slerp(HQ, k); const hq = H.q ||= new THREE.Quaternion(); hq.copy(Q3);
  T1.copy(OFF).applyQuaternion(ch.grip.quaternion).applyQuaternion(HQ).multiplyScalar(sc); HP.copy(GP).sub(T1); at(b.hR, C); HP.lerpVectors(C, HP, k); PO.set(-0.55, -1, -0.25).applyQuaternion(QY); reach(ch, b.uaR, b.faR, b.hR, HP, PO); setQ(ch, b.hR, hq);
  // left hand: on the fore-end, the lower half of a bat handle, or busy with a magazine
  const l = s[10] * k; if (l < 0.02) { if (w === 'knife' && FACE.has(name)) curl(ch, 'Left', 0.9); return; } curl(ch, 'Left', w === 'bat' ? l : l * 0.75); let fz = w === 'bat' ? -0.085 : w === 'shotgun' ? (pump ? pump.position.z : PUMP) - 0.02 : w === 'rifle' ? 0.24 : 0.25, fy = w === 'bat' ? 0 : w === 'rifle' ? 0.02 : 0.01;
  const mid = bones.LeftHandMiddle1; T1.copy(GX).multiplyScalar(-0.75).addScaledVector(GD, w === 'bat' ? 0.1 : 0.55).addScaledVector(GU, 0.3).normalize(); // fingers wrap under and round to the far side
  HP.copy(GP).addScaledVector(GD, fz * sc).addScaledVector(GU, (fy - 0.035) * sc).addScaledVector(T1, -0.075 * sc);
  if (name === 'reload' && W.long) { const u = W.single ? (ch.animT % W.reload) / W.reload : clamp(ch.animT / W.reload, 0, 1) * 1.25, belt = W.single ? Math.max(0, Math.cos(u * Math.PI * 2)) : clamp(Math.min((u - 0.12) / 0.16, (0.62 - u) / 0.16), 0, 1), mag = W.single ? 1 : clamp(Math.min(u / 0.1, (0.95 - u) / 0.14), 0, 1);
    T2.copy(GP).addScaledVector(GD, 0.07 * sc).addScaledVector(GU, -0.1 * sc).addScaledVector(T1, -0.07 * sc); HP.lerp(T2, mag); T2.set(0.16, -0.5, 0.12).multiplyScalar(sc).applyQuaternion(QY).add(MID); HP.lerp(T2, belt); }
  at(b.hL, C); HP.lerpVectors(C, HP, l); T2.copy(T1); GX.copy(T2); PO.set(0.5, -1, -0.05).applyQuaternion(QY); reach(ch, b.uaL, b.faL, b.hL, HP, PO);
  if (mid) { at(b.hL, A); at(mid, B); B.sub(A).normalize(); T2.copy(B).lerp(GX, l); swingTo(ch, b.hL, B, T2); }
};

// ---------------------------------------------------------------- the feature
const CSS = '#wheel{position:absolute;z-index:6;left:50%;top:50%;width:460px;height:460px;transform:translate(-50%,-50%);opacity:0;transition:opacity .12s;pointer-events:none}#wheel.on{opacity:1}#scope{position:absolute;inset:0;opacity:0;pointer-events:none;background:radial-gradient(circle at 50% 45%,transparent 0 39.8vh,#000 40.2vh)}#scope.on{opacity:1}#scope i{position:absolute;background:#0b0b0b}#scope i:nth-child(1){left:50%;top:5vh;width:1px;height:80vh}#scope i:nth-child(2){top:45%;left:calc(50% - 40vh);width:80vh;height:1px}#scope i:nth-child(3){left:calc(50% - 40vh);top:calc(45% - 2px);width:26vh;height:5px}#scope i:nth-child(4){left:calc(50% + 14vh);top:calc(45% - 2px);width:26vh;height:5px}#scope i:nth-child(5){left:calc(50% - 2px);top:calc(45% + 14vh);width:5px;height:26vh}';
const GR = 9.8, FUSE = 2.6, ray = new THREE.Vector3();
export class Arsenal {
  constructor(G) {
    this.g = G; this.air = []; this.fires = []; this.burning = []; this.wheel = null; this.zoom = 0; this.last = 'fists'; this.now = 'fists'; this.seen = new WeakSet();
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); const hud = document.getElementById('hud');
    this.cv = document.createElement('canvas'); this.cv.id = 'wheel'; this.sc = document.createElement('div'); this.sc.id = 'scope'; this.sc.innerHTML = '<i></i><i></i><i></i><i></i><i></i>'; hud.prepend(this.sc); hud.append(this.cv);
    addEventListener('mousemove', (e) => { if (this.wheel && !G.input.locked) { this.wheel.x = e.clientX - innerWidth / 2; this.wheel.y = e.clientY - innerHeight / 2; } });
    G.events.on('lifeEnd', () => { this.closeWheel(false); this.drop(); this.swap = null; });
  }
  controls() { return [['Hold Q', 'Weapon wheel: move the mouse to choose, let go to take it out. Tap Q for the last weapon'], ['1 to 8', 'Weapons: 4 shotgun, 5 assault rifle, 6 hunting rifle, 7 knife or bat, 8 grenades or molotovs'], ['Hold left mouse', 'Grenades and molotovs: aim the throw, let go to throw, R to put it away']]; }

  update(dt) {
    const g = this.g, P = g.player; if (P.weapon !== this.now) { this.last = this.now; this.now = P.weapon; }
    this.updateWheel(dt); this.updateScope(dt); this.vehicleGun(); this.arm();
    if (this.wind && (P.dead || P.vehicle || P.control || P.gesture || P.downT > 0 || !WEAPONS[P.weapon].thrown)) this.drop();
    if (this.air.length) this.fly(dt); if (this.fires.length || this.burning.length) this.burn(dt);
    if (this.page && ++this.away > 12) this.page = null;
  }
  // long guns, bats and bottles stay down while you drive: a pistol or SMG comes to hand if you have one, and the other thing back when you get out
  vehicleGun() {
    const P = this.g.player, W = WEAPONS[P.weapon];
    if (P.vehicle) { if (P.weapon !== 'fists' && !W.car) { const was = P.weapon, w = ['smg', 'pistol'].find((k) => P.owned.has(k) && P.ammo[k] > 0) || 'fists'; this.carry(w); this.swap = { was, w }; } }
    else if (this.swap) { const s = this.swap; this.swap = null; if (P.weapon === s.w && P.owned.has(s.was) && !P.dead && !P.control && heightAt(P.pos.x, P.pos.z) > -1) P.setWeapon(s.was); }
  }
  carry(w) { const P = this.g.player; P.setWeapon(w); if (P.vehicle) { P.ped.char.hold(null); P.gunOut = false; } }
  // rough company brings its own: some with a bat or a knife, and one guard in three has the pump gun
  arm() {
    if ((this.g.frameN || 0) % 10) return;
    for (const p of this.g.peds.list) { if (p.role !== 'thug' && p.role !== 'guard' || p.dead || this.seen.has(p)) continue; this.seen.add(p); const n = p.id % 3;
      if (!p.weapon && p.role === 'thug' && !p.crew && !p.gun && !p.char.held && n < 2) { p.weapon = n ? 'knife' : 'bat'; p.char.hold(makeWeapon(p.weapon)); } else if (p.weapon === 'pistol' && !p.crew && !p.gun && !n) { p.weapon = 'shotgun'; p.char.hold(makeWeapon('shotgun')); } }
  }
  // what a blow or a bullet from someone else is worth, by what they carry
  npcHit(dmg, from, kind) { const W = (kind === 'shot' || kind === 'punch') && from?.weapon && WEAPONS[from.weapon]; if (!W?.npc || !!W.melee !== (kind === 'punch')) return dmg; if (W.pellets && from.pos) { const p = this.g.player.pos; return dmg * clamp(2.2 - hyp(p.x - from.pos.x, p.z - from.pos.z) * 0.1, 0.4, 2); } return dmg * W.npc; }

  // ---------- using them on foot. Returns the body animation, or nothing to leave it to the usual gun and fist code
  fight(P, W, dt, firing, cur, anim) {
    const g = this.g, inp = g.input, ch = P.ped.char;
    if (W.single && P.reT > 0 && P.rounds() > 0 && inp.mouse.lP) P.reT = 0; // a shell in the tube is enough to shoot
    if (W.long && W.rate > 0.5 && P.fireT > W.rate - dt * 1.5 && !(this.rackT > 0)) this.rackT = 0.34;
    if (this.rackT > 0 && (this.rackT -= dt) <= 0 && W.long) { g.audio?.play?.('rack', { gain: 0.6, rate: W.pellets ? 0.85 : 1.1 }); const c = ch.b.hR.getWorldPosition(ray); g.fx.noCase = false; g.fx.casing(c.x, c.y, c.z, Math.cos(g.camRig.yaw), -Math.sin(g.camRig.yaw)); }
    if (P.weapon === 'fists' || W.clip) return null;
    if (W.melee) {
      const H = this.blow; if (H && (H.t -= dt) <= 0) { this.blow = null; this.land(P, WEAPONS[H.w], H); }
      if (inp.mouse.lP && P.fireT <= 0 && !g.ui.blocking) this.strike(P, W);
      if (P.fireT > W.rate - 0.6 && P.fireT > 0) return 'guard'; return P.aiming || g.time - (this.blowAt ?? -9) < 2.2 && cur < 2.6 ? 'guard' : anim;
    }
    // thrown: hold to see where it will land, let go to throw
    if (this.toss && (this.toss.t -= dt) <= 0) { const T = this.toss; this.toss = null; this.release(P, T.w); }
    if (inp.mouse.lP && !g.ui.blocking && P.fireT <= 0 && !this.toss && P.ammo[P.weapon] > 0) { this.wind = { t: 0 }; move(ch, 'windup'); }
    if (this.wind) {
      this.wind.t += dt; P.aiming = true; /* over the shoulder, so you can see the arc */ const f = g.camRig.forward(); P.ped.h += angDiff(P.ped.h, Math.atan2(f.x, f.z)) * (1 - Math.exp(-dt * 14));
      if (inp.hit('KeyR') || g.ui.blocking) this.drop(); else if (!inp.mouse.l && this.wind.t > 0.16) { this.wind = null; this.toss = { t: 0.15, w: P.weapon }; move(ch, 'lob'); P.fireT = W.rate; g.audio?.whoosh(); }
    }
    this.arc(P, !!this.wind || P.aiming && P.fireT <= 0); return this.wind || this.toss || P.aiming || P.fireT > W.rate - 0.55 ? 'guard' : anim;
  }
  strike(P, W) {
    const g = this.g, me = P.ped, w = P.weapon, n = g.time - (this.blowAt ?? -9) < 1.4 ? (this.blowN || 0) + 1 : 0; this.blowN = n; this.blowAt = g.time; P.fireT = W.rate; g.audio?.whoosh(); move(me.char, w === 'bat' ? n % 2 ? 'chop' : 'swing' : n % 2 ? 'slash' : 'stab');
    const t = g.combat.meleeTarget(me, W.reach + 0.9), f = g.camRig.forward(); if (t) { me.h = Math.atan2(t.pos.x - me.pos.x, t.pos.z - me.pos.z); P.lunge = { target: t, t: W.hit }; } else me.h = Math.atan2(f.x, f.z);
    me.char.root.rotation.y = me.h; this.blow = { t: W.hit, w, target: t };
  }
  land(P, W, H) {
    const g = this.g, me = P.ped, t = H.target, bat = H.w === 'bat', p = me.pos, sx = Math.sin(me.h), sz = Math.cos(me.h); if (P.vehicle || P.dead || P.downT > 0) return;
    if (t && !t.dead && hyp(t.pos.x - p.x, t.pos.z - p.z) < W.reach + 0.35) {
      if (bat) t.combo = Math.max(t.combo || 0, 1); me.strike = 'punch'; t.lastHitT = g.time; const y = t.pos.y + (t.lying ? 0.3 : 1.25); g.fx.blood(t.pos.x - sx * 0.2, y, t.pos.z - sz * 0.2); if (!bat) g.fx.blood(t.pos.x - sx * 0.2, y, t.pos.z - sz * 0.2);
      t.hurt(W.dmg + g.state.skills.strength * (bat ? 0.25 : 0.1), me, 'punch'); if (bat) { g.audio?.thud(t.pos.x, t.pos.z, 0.8); g.audio?.punch(); } else g.audio?.play?.('body', { gain: 0.6, rate: 1.2 }); g.skill('strength', 0.6); g.fx.shake = Math.max(g.fx.shake, bat ? 0.12 : 0.05);
      if (t.role === 'cop') g.crime('assaultcop', 3, p.x, p.z, true); else g.crime('assault', t.dead ? 3 : 1, p.x, p.z); g.events.emit('punched', t); return;
    }
    // nobody there: a car, street furniture or a wall takes it
    const hx = p.x + sx * W.reach * 0.8, hz = p.z + sz * W.reach * 0.8, y = p.y + 1; let car = null, cd = W.reach;
    for (const o of g.vehicles) { const dx = p.x - o.x, dz = p.z - o.z; if (dx * dx + dz * dz > 81 || Math.abs(o.y - p.y) > 2) continue; const fx = Math.sin(o.h), fz = Math.cos(o.h), lf = dx * fx + dz * fz, ls = dx * -fz + dz * fx, d = hyp(Math.max(0, Math.abs(lf) - o.T.L / 2), Math.max(0, Math.abs(ls) - o.T.W / 2)); if (d < cd && (o.x - p.x) * sx + (o.z - p.z) * sz > 0) { cd = d; car = o; } }
    const recoil = () => { me.char.jolt(-sx, -sz, bat ? 3 : 1.5); g.fx.shake = Math.max(g.fx.shake, 0.06); };
    if (car) { car.damage(bat ? 26 : 5, me); const x = p.x + sx * (cd + 0.2), z = p.z + sz * (cd + 0.2); g.fx.sparks(x, y, z, bat ? 6 : 3); if (bat) { g.audio?.clang(x, z, 0.8); const dx = x - car.x, dz = z - car.z; car.dent?.(dx * Math.cos(car.h) - dz * Math.sin(car.h), dx * Math.sin(car.h) + dz * Math.cos(car.h), 0.05); if (R() < 0.3) g.audio?.glass(); } else g.audio?.clang(x, z, 0.25); recoil(); if (car.mode === 'traffic') g.traffic.disrupt(car); if (!car.owned) g.crime(car.police ? 'copcar' : 'vandalism', car.police ? 2 : 1, p.x, p.z); return; }
    for (const b of colliders.query(hx, hz, 0.25, this._q ||= [])) { if ((b.h ?? 99) < p.y + 0.4 || (b.y0 ?? -9) > p.y + 1.5 || b.kind === 'water' || hx < b.x0 - 0.2 || hx > b.x1 + 0.2 || hz < b.z0 - 0.2 || hz > b.z1 + 0.2) continue; recoil();
      if (b.prop) { g.audio?.clang(hx, hz, bat ? 0.6 : 0.2); g.fx.sparks(hx, y, hz, 3); if (bat && KIND[b.prop.kind]?.v && KIND[b.prop.kind].v < 7) g.city.props.crash(b.prop, sx * 4, sz * 4, true); } else { g.audio?.thud(hx, hz, bat ? 0.7 : 0.3); g.fx.dust(hx - sx * 0.3, y, hz - sz * 0.3); } return; }
  }

  // ---------- throwing
  drop() { this.wind = this.toss = null; const H = this.g.player.ped.char.hw; if (H?.move === 'windup') H.move = null; if (this.dots) this.dots.visible = this.ring.visible = false; }
  aimThrow(P, o) { const c = this.g.camRig, f = c.forward(), S0 = 13, k = clamp(1 - Math.max(0, c.pitch - 0.25) * 0.75, 0.35, 1), p = P.ped.pos; o.x = p.x + f.x * 0.4; o.y = p.y + 1.65; o.z = p.z + f.z * 0.4; o.vx = f.x * S0 * k; o.vz = f.z * S0 * k; o.vy = clamp(0.56 - c.pitch * 1.05, -0.5, 0.95) * S0; return o; }
  arc(P, on) {
    if (!on) { if (this.dots) this.dots.visible = this.ring.visible = false; return; } const g = this.g;
    if (!this.dots) { const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90), 3)); this.dots = new THREE.Points(gm, new THREE.PointsMaterial({ color: 0xffffff, size: 0.075, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })); this.dots.frustumCulled = false; const rg = new THREE.RingGeometry(0.34, 0.4, 32); rg.rotateX(-Math.PI / 2); this.ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false })); this.ring.frustumCulled = false; g.scene.add(this.dots, this.ring); }
    const o = this.aimThrow(P, this._a ||= {}), a = this.dots.geometry.attributes.position; let n = 0; o.hit = 0; for (let i = 0; i < 120 && !o.hit && n < 30; i++) { this.step(o, 1 / 50); if (i % 3 === 2) a.setXYZ(n++, o.x, o.y, o.z); }
    a.needsUpdate = true; this.dots.geometry.setDrawRange(0, n); this.dots.visible = true; this.ring.visible = o.hit > 0; this.ring.position.set(o.x, Math.max(o.y, heightAt(o.x, o.z)) + 0.04, o.z);
  }
  release(P, w) {
    const g = this.g; if (P.weapon !== w || !(P.ammo[w] > 0)) return; const o = this.aimThrow(P, { w, t: FUSE, hit: 0, own: P.ped, m: makeWeapon(w), spin: 5 + R() * 5 }); // starts where the arc was drawn from, and never the far side of a wall
    const d = g.combat.staticHit({ x: P.ped.pos.x, y: o.y, z: P.ped.pos.z }, { x: Math.sin(P.ped.h), y: 0, z: Math.cos(P.ped.h) }, 0.6, 0.05); if (d < 0.55) { o.x = P.ped.pos.x; o.z = P.ped.pos.z; }
    o.m.position.set(o.x, o.y, o.z); g.scene.add(o.m); this.air.push(o); if (w === 'grenade') g.audio?.play?.('metal', { gain: 0.2, rate: 1.7 }); P.ammo[w]--; P.ped.char.hold(null);
    if (P.ammo[w] <= 0) { P.owned.delete(w); delete P.ammo[w]; P.setWeapon(P.owned.has(this.last) && !WEAPONS[this.last].thrown ? this.last : 'fists'); } else this.next = w;
  }
  // one step of flight: gravity, ground, walls, car bodies. o.hit counts contacts
  step(o, dt) {
    const px = o.x, py = o.y, pz = o.z; o.vy -= GR * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; const gr = heightAt(o.x, o.z) + 0.045;
    for (const b of colliders.query(o.x, o.z, 0.05, this._q ||= [])) if (o.x > b.x0 && o.x < b.x1 && o.z > b.z0 && o.z < b.z1 && o.y < (b.h ?? 99) && o.y > (b.y0 ?? -9) && b.kind !== 'water') { o.hit++; o.what = b; if (py >= (b.h ?? 99)) { o.y = b.h + 0.01; o.vy *= -0.35; o.vx *= 0.6; o.vz *= 0.6; } else { if (px <= b.x0 || px >= b.x1) o.vx *= -0.42; else o.vz *= -0.42; o.x = px; o.z = pz; } break; }
    for (const c of this.g.vehicles) { const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > 49) continue; const s = Math.sin(c.h), k = Math.cos(c.h); if (Math.abs(dx * s + dz * k) < c.T.L / 2 && Math.abs(dx * k - dz * s) < c.T.W / 2 && o.y < c.y + c.T.H * 0.8 && o.y > c.y) { o.hit++; o.what = c; o.x = px; o.z = pz; if (py > c.y + c.T.H * 0.75) { o.y = py; o.vy = Math.abs(o.vy) * 0.3; o.vx *= 0.7; o.vz *= 0.7; } else { o.vx *= -0.35; o.vz *= -0.35; } break; } }
    if (o.y < gr) { o.hit++; o.y = gr; const was = o.vy; o.vy = was < -1.2 ? was * -0.38 : 0; const f = was < -1.2 ? 0.62 : Math.exp(-dt * 3.2); o.vx *= f; o.vz *= f; o.soft = was > -1.2; } return o;
  }
  fly(dt) {
    const g = this.g; if (this.next && g.player.fireT < 0.35) { if (g.player.weapon === this.next && !g.player.vehicle && !g.player.gesture) g.player.setWeapon(this.next); this.next = null; }
    for (let i = this.air.length - 1; i >= 0; i--) {
      const o = this.air[i], n = Math.max(1, Math.ceil(dt / 0.012)), h0 = o.hit; for (let k = 0; k < n && !(o.w === 'molotov' && o.hit); k++) this.step(o, dt / n);
      o.t -= dt; o.m.position.set(o.x, o.y, o.z); const sp = hyp(o.vx, o.vz); o.m.rotation.x += o.spin * dt * Math.min(1, sp / 4 + (o.vy ? 0.5 : 0)); o.m.rotation.y += o.spin * 0.4 * dt * Math.min(1, sp / 4);
      if (o.w === 'molotov') { g.fx.fire(o.x, o.y + 0.12, o.z, 0.22); let hit = o.hit > 0; if (!hit) for (const p of g.peds.list) if (!p.dead && hyp(p.pos.x - o.x, p.pos.z - o.z) < 0.5 && Math.abs(p.pos.y + 1 - o.y) < 1) { hit = true; break; } if (hit || o.t < -3) { this.lose(i); this.smash(o); } continue; }
      if (o.hit > h0 && !o.soft) g.audio?.play?.('metal', { gain: 0.3, rate: 1.5, x: o.x, z: o.z, range: 50 }); if (o.t <= 0) { this.lose(i); this.blast(o.x, o.y, o.z, o.own); }
    }
  }
  lose(i) { const [o] = this.air.splice(i, 1); this.g.scene.remove(o.m); }
  // same force as a car going up, a little tighter, and walls stop it
  blast(x, y, z, by) {
    const g = this.g, P = g.player, open = (o) => !colliders.segmentBlocked(x, z, o.x, o.z, y + 1.6), near = (p) => hyp(p.x - x, p.y - y, p.z - z); g.fx.explosion(x, y - 0.4, z); g.audio?.explosion(x, z);
    const pp = P.vehicle || P.ped.pos, d0 = near(pp); if (P.vehicle) { if (d0 < 7) P.vehicle.damage((7 - d0) * 55, by); } else if (d0 < 7 && open(pp)) g.combat.hitPlayer((7 - d0) * 17, { x, z }, 'boom');
    let cop = false; for (const p of [...g.peds.list, ...g.police.cops]) { if (p.dead || p.inVehicle) continue; const d = near(p.pos); if (d < 6.5 && open(p.pos)) { p.hurt(190 - d * 24, by, 'boom'); cop ||= p.role === 'cop'; } }
    for (const o of [...g.vehicles]) { if (o === P.vehicle) continue; const d = Math.max(0, near(o) - 1.2); if (d < 6) { o.damage((6 - d) * 75, by); cop ||= !!o.police; if (o.mode === 'traffic') g.traffic.disrupt(o); } }
    for (const h of g.police.helis) if (near(h) < 7) h.hp -= 80;
    for (const b of colliders.query(x, z, 5)) if (b.prop && KIND[b.prop.kind]?.v) { const dx = b.prop.x - x, dz = b.prop.z - z, d = hyp(dx, dz) || 1; if (d < 5) g.city.props.crash(b.prop, dx / d * 11, dz / d * 11, true); }
    g.peds.alarm(x, z, 80, 1); g.crime(cop ? 'shootcop' : 'arson', cop ? 4 : 2, x, z, cop);
  }
  smash(o) {
    const g = this.g; g.audio?.play?.('glass', { gain: 0.8, x: o.x, z: o.z }) || g.audio?.glass(); g.audio?.burst?.({ dur: 0.7, freq: 500, gain: 0.7, x: o.x, z: o.z }); const y = heightAt(o.x, o.z) + 0.05, on = o.what?.damage ? o.what : null, top = on ? Math.max(y, o.y) : o.y < y + 0.6 ? y : o.what?.x0 !== undefined && o.y >= (o.what.h ?? 99) ? o.y : y; if (on) on.damage(60, o.own);
    if (this.fires.length > 4) this.fires.shift(); this.fires.push({ x: o.x, y: top, z: o.z, t: 7.5, r: 2.3, n: 0, tick: 0, by: o.own }); for (let i = 0; i < 16; i++) g.fx.fire(o.x + (R() - 0.5) * 3, top + 0.2, o.z + (R() - 0.5) * 3, 1); g.peds.alarm(o.x, o.z, 45, 1); g.crime('arson', 2, o.x, o.z);
  }
  burn(dt) {
    const g = this.g, P = g.player;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; if ((f.t -= dt) <= 0) { this.fires.splice(i, 1); continue; } const r = f.r * Math.min(1, f.t / 2); f.n += dt * 34; f.tick -= dt;
      while (f.n > 1) { f.n--; const a = R() * 6.28, d = Math.sqrt(R()) * r, x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d; g.fx.fire(x, Math.max(f.y, heightAt(x, z)) + 0.1, z, 0.45 + R() * 0.45); if (R() < 0.1) g.fx.smoke(x, f.y + 1.2, z, 0.8, 0.8); }
      if (f.tick > 0) continue; f.tick = 0.45; if (g.audio?.play && R() < 0.5) g.audio.burst({ dur: 0.4, freq: 700, gain: 0.12, x: f.x, z: f.z });
      const inIt = (p) => hyp(p.x - f.x, p.z - f.z) < r + 0.3 && p.y < f.y + 1.6 && p.y > f.y - 1.6;
      for (const p of [...g.peds.list, ...g.police.cops]) if (!p.dead && !p.inVehicle && inIt(p.pos)) { p.hurt(15, f.by, 'burn'); if (!p.dead && p.role !== 'cop' && p.state !== 'script') p.flee(f); const b = this.burning.find((q0) => q0.p === p); if (b) b.t = 2; else if (this.burning.length < 12) this.burning.push({ p, t: 2, tick: 0.5, by: f.by }); }
      if (!P.vehicle && !P.dead && inIt(P.ped.pos)) g.combat.hitPlayer(8, null, 'burn'); for (const c of g.vehicles) if (!c.dead && hyp(c.x - f.x, c.z - f.z) < r + c.T.W) c.damage(14, f.by);
    }
    for (let i = this.burning.length - 1; i >= 0; i--) { const b = this.burning[i]; b.t -= dt; if (b.t <= 0 || b.p.removed || !b.p.char.root.parent) { this.burning.splice(i, 1); continue; } const q0 = b.p.pos; if (R() < dt * 22) g.fx.fire(q0.x, q0.y + (b.p.lying ? 0.2 : 0.4 + R() * 0.9), q0.z, 0.4); if ((b.tick -= dt) <= 0 && !b.p.dead) { b.tick = 0.6; b.p.hurt(8, b.by, 'burn'); } }
  }

  // ---------- the scope
  updateScope(dt) {
    const g = this.g, P = g.player, on = P.aiming && WEAPONS[P.weapon].scope && !P.vehicle && !P.dead && !(P.reT > 0) && !this.wheel && !P.gesture && !P.control && !(P.downT > 0); this.zoom = clamp(this.zoom + (on ? dt * 6 : -dt * 9), 0, 1); const show = this.zoom > 0.55;
    if (show) { g.input.mouse.dx *= 0.3; g.input.mouse.dy *= 0.3; } if (show !== !!this.shown) { this.shown = show; this.sc.classList.toggle('on', show); }
  }
  // after the camera has been placed: look through the glass from the eye, at the point the crosshair was on
  view(rig, P) {
    if (!this.shown) return; const cam = rig.cam, f0 = 50, f1 = 13, d = T1.copy(rig.look).sub(rig.pos).normalize(), up = Math.atan(0.1 * Math.tan(f0 * Math.PI / 360)) - Math.atan(0.1 * Math.tan(f1 * Math.PI / 360)), p = Math.asin(clamp(d.y, -1, 1)) + up, l = hyp(d.x, d.z) || 1;
    d.set(d.x / l * Math.cos(p), Math.sin(p), d.z / l * Math.cos(p)); const e = rig.look; cam.position.set(e.x + d.x * 0.15, e.y + 0.04, e.z + d.z * 0.15); cam.lookAt(e.x + d.x * 50, e.y + 0.04 + d.y * 50, e.z + d.z * 50); if (cam.fov !== f1) { cam.fov = f1; cam.updateProjectionMatrix(); } if (P.ped?.char) P.ped.char.root.visible = false;
  }

  // ---------- the wheel
  updateWheel(dt) {
    const g = this.g, P = g.player, inp = g.input, held = inp.down('KeyQ'), ok = !P.dead && !P.control && !(P.enterT > 0) && !g.phone?.open && !g.photo && !g._fade;
    if (!this.wheel) { if (!held) this.stale = false; if (inp.hit('KeyQ') && ok && !g.ui.blocking && !g.interact.act && !this.stale) { this.wheel = { t: 0, x: 0, y: 0, pick: P.weapon }; this.was = g.slowT > 0 ? g.timeScale : 1; g.ui.blocking = true; this.drop(); } return; }
    const W = this.wheel, real = dt / (g.timeScale || 1); W.t += real; inp.wheelOpen = W.t > 0.16;
    if (!ok) { this.stale = true; return this.closeWheel(false); } if (!held) { if (W.t < 0.2 && inp.padQ) return this.closeWheel(false); if (W.t < 0.2) W.pick = P.owned.has(this.last) && this.usable(this.last) ? this.last : W.pick; return this.closeWheel(true); }
    for (const w of ORDER) if (inp.hit('Digit' + WEAPONS[w].key) && this.usable(w)) { if (W.pick === w) continue; W.pick = w; W.x = W.y = 0; break; }
    if (inp.locked || inp.gp()) { W.x += inp.mouse.dx; W.y += inp.mouse.dy; } inp.mouse.dx = inp.mouse.dy = 0; const r = hyp(W.x, W.y); if (r > 110 && inp.locked) { W.x *= 110 / r; W.y *= 110 / r; }
    if (r > 34) { const i = Math.round((Math.atan2(W.x, -W.y) / (Math.PI * 2) + 1) * ORDER.length) % ORDER.length; if (this.usable(ORDER[i])) W.pick = ORDER[i]; W.over = i; }
    if (W.t > 0.16) { g.timeScale = 0.2; g.slowT = Math.max(g.slowT, 0.12); if (!W.on) { W.on = true; this.cv.classList.add('on'); this.key = ''; } this.draw(); }
  }
  usable(w) { const P = this.g.player; return P.owned.has(w) && (!P.vehicle || w === 'fists' || !!WEAPONS[w].car); }
  closeWheel(take) {
    const W = this.wheel; if (!W) return; const g = this.g, P = g.player; this.wheel = null; g.input.wheelOpen = false; g.ui.blocking = false; g.input.mouse.lP = false; this.cv.classList.remove('on'); if (W.on && !P.dead) { if (g.slowT <= 0.13) g.slowT = 0.001; else g.timeScale = this.was; }
    if (take && W.pick !== P.weapon && P.owned.has(W.pick)) { P.endGesture(); this.swap = null; this.carry(W.pick); if (W.pick !== 'fists') g.audio?.play?.('rack', { gain: 0.3 }); }
  }
  // side view of the model as a flat shape
  shape(w) {
    const S0 = this.shapes ||= {}; if (S0[w]) return S0[w]; const path = new Path2D(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    if (w === 'fists') { for (const [x, y, a, b] of [[-26, -18, 13, 24], [-12, -21, 13, 27], [2, -20, 13, 26], [16, -16, 12, 22], [-26, 8, 54, 16], [-20, 20, 44, 14]]) path.roundRect(x, y, a, b, 5); return S0[w] = { path, k: 1, cx: 1, cy: 6 }; }
    const parts = [[geo(w), 0, 0]]; if (w === 'shotgun') parts.push([geo('pump'), PUMP, 0.026]);
    for (const [g, z, y] of parts) { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) { const a = [0, 1, 2].map((j) => [p.getZ(i + j) + z, -p.getY(i + j) - y]), area = (a[1][0] - a[0][0]) * (a[2][1] - a[0][1]) - (a[2][0] - a[0][0]) * (a[1][1] - a[0][1]); if (Math.abs(area) < 1e-9) continue; if (area < 0) a.reverse(); a.forEach(([x, q0], j) => { x *= 1000; q0 *= 1000; path[j ? 'lineTo' : 'moveTo'](x, q0); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, q0); y1 = Math.max(y1, q0); }); path.closePath(); } }
    return S0[w] = { path, k: Math.min(84 / (x1 - x0), 44 / (y1 - y0), 0.26), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, tilt: w === 'bat' || w === 'knife' ? -0.5 : 0 };
  }
  count(w) { const P = this.g.player, W = WEAPONS[w]; return W.clip ? `${P.rounds(w)} / ${Math.max(0, (P.ammo[w] || 0) - P.rounds(w))}` : W.thrown ? `${P.ammo[w] || 0}` : ''; }
  draw() {
    const W = this.wheel, key = W.pick + ORDER.map((w) => (this.usable(w) ? 1 : 0) + this.count(w)).join(); if (key === this.key) return; this.key = key;
    const n = 460, dpr = Math.min(2, devicePixelRatio || 1), c = this.cv; if (c.width !== n * dpr) c.width = c.height = n * dpr; const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, n / 2 * dpr, n / 2 * dpr); x.clearRect(-n / 2, -n / 2, n, n); const st = Math.PI * 2 / ORDER.length, font = (s, b = 500) => { x.font = `${b} ${s}px "Saira Condensed", sans-serif`; }; x.textAlign = 'center'; x.textBaseline = 'middle';
    ORDER.forEach((w, i) => {
      const a = i * st - Math.PI / 2, on = w === W.pick, own = this.usable(w); x.beginPath(); x.arc(0, 0, 224, a - st / 2 + 0.008, a + st / 2 - 0.008); x.arc(0, 0, 104, a + st / 2 - 0.016, a - st / 2 + 0.016, true); x.closePath(); x.fillStyle = on ? 'rgba(244,243,240,.96)' : 'rgba(16,17,19,.78)'; x.fill();
      const s = this.shape(w), px = Math.cos(a) * 166, py = Math.sin(a) * 166, ink = on ? '#141517' : own ? '#fff' : 'rgba(255,255,255,.2)'; x.save(); x.translate(px, py - 7); x.rotate(s.tilt || 0); x.scale(s.k, s.k); x.translate(-s.cx, -s.cy); x.fillStyle = ink; x.fill(s.path); x.restore();
      if (own) { font(14); x.fillStyle = on ? '#141517' : 'rgba(255,255,255,.85)'; const t = this.count(w); if (t) x.fillText(t, px, py + 27); font(13); x.fillStyle = on ? 'rgba(20,21,23,.6)' : 'rgba(255,255,255,.5)'; x.fillText(WEAPONS[w].key, Math.cos(a) * 213, Math.sin(a) * 213); }
    });
    x.beginPath(); x.arc(0, 0, 98, 0, 7); x.fillStyle = 'rgba(16,17,19,.78)'; x.fill(); x.fillStyle = '#fff'; font(25, 600); x.fillText(WEAPONS[W.pick].name, 0, this.count(W.pick) ? -11 : 0); const t = this.count(W.pick); if (t) { font(18); x.fillStyle = 'rgba(255,255,255,.75)'; x.fillText(t, 0, 17); }
  }

  // ---------- Liberty Arms: a short first page, then what is on that wall
  shop(opts) {
    const g = this.g, s = g.state, P = g.player; this.away = 0; const PAGES = { hand: ['Handguns', ['pistol', 'smg']], long: ['Long guns', ['shotgun', 'rifle', 'hunting']], close: ['Bats and knives', ['bat', 'knife']], thrown: ['Throwables', ['grenade', 'molotov']] };
    const buy = (cost, fn) => () => { if (s.cash < cost) return g.toast('Not enough cash.'); s.cash -= cost; g.audio?.cash?.(); P.act('give', 0.7); fn(); };
    const go = (p) => () => { this.page = p; };
    if (!this.page) { for (const k in PAGES) opts.push([PAGES[k][0], go(k)]); opts.push([P.armor >= 100 ? 'Body armor (wearing it)' : 'Body armor ($400)', P.armor >= 100 ? () => g.toast('You\'re already wearing one.') : buy(400, () => { P.armor = 100; })]); return; }
    for (const w of PAGES[this.page][1]) { const W = WEAPONS[w], own = P.owned.has(w), [n, c] = W.box || [];
      if (!own) opts.push([`${W.name}${W.thrown ? ` x${n}` : ''} (${fmtMoney(W.price)})`, buy(W.price, () => { P.give(w, n || 0); P.endGesture(); P.setWeapon(w); g.toast(W.thrown ? 'Hold the left button to aim, let go to throw.' : W.scope ? 'Right mouse looks through the scope.' : W.melee ? 'Left mouse to swing. Keep it out of sight.' : `${W.name} and ${n} rounds. Right mouse to aim, left to shoot.`); })]);
      else if (W.box) opts.push([`${W.thrown ? W.name : `${W.name} ammo`} x${n} (${fmtMoney(c)}), have ${P.ammo[w] || 0}`, buy(c, () => P.give(w, n))]); else opts.push([`${W.name} (you own one)`, () => g.toast('One\'s enough, boss.')]); }
    opts.push(['Back', go(null)]);
  }
}
