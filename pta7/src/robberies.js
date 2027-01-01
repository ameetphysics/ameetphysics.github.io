// Stick-ups: registers, safes and people. Aim at the clerk and the till goes in a bag; some shops have a safe in the back.
// Also the ski mask, which keeps your face off the police description.
import * as THREE from 'three';
import { Builder } from './kit.js';
import { MAT } from './materials.js';
import { POSES, UPPER_POSES, makePistol } from './character.js';
import { WEAPONS } from './player.js';
import { R, clamp, angDiff, hyp, fmtMoney } from './util.js';

const OZ = 3000, DAY = 24, EMPTY = 2 * DAY; // rooms are built around (0, 3000); a robbed shop has no cash for two days
const FORWARD = Math.PI / 2;

// ---------- moves (baked with the rest of the clips while the people load) ----------
const mir = (d) => [-d[0], d[1], d[2]], both = (a, f, h) => ({ LeftArm: a, LeftForeArm: f, LeftHand: h, RightArm: mir(a), RightForeArm: mir(f), RightHand: mir(h) });
const LEGS = { LeftUpLeg: [0.12, -0.2, 0.97], LeftLeg: [0, -1, -0.05], RightUpLeg: [-0.12, -0.9, 0.42], RightLeg: [0, -0.12, -0.99] };
const SEAT = { LeftUpLeg: [0.1, -0.06, 1], LeftLeg: [0.02, -1, 0.1], LeftFoot: [0, -0.3, 1], RightUpLeg: [-0.1, -0.06, 1], RightLeg: [-0.02, -1, 0.1], RightFoot: [0, -0.3, 1] };
// one hand in the drawer, then over to the bag
POSES.bagfill = { dur: 1, upper: 1, frames: [
  { t: 0, d: { RightArm: [-0.2, -0.62, 0.74], RightForeArm: [-0.12, -0.12, 0.98], LeftArm: [0.24, -0.66, 0.7], LeftForeArm: [0.12, 0.02, 0.99], Spine: [0, 0.94, 0.33], Neck: [-0.1, 0.9, 0.42] } },
  { t: 0.3, d: { RightArm: [-0.16, -0.5, 0.84], RightForeArm: [0.02, 0.12, 0.99], LeftArm: [0.24, -0.64, 0.72], LeftForeArm: [0.1, 0.05, 0.99], Spine: [0, 0.95, 0.3], Neck: [0, 0.92, 0.38] } },
  { t: 0.55, d: { RightArm: [0.12, -0.52, 0.84], RightForeArm: [0.5, -0.1, 0.86], LeftArm: [0.28, -0.62, 0.72], LeftForeArm: [0.05, 0.1, 0.99], Spine: [0, 0.94, 0.33], Neck: [0.15, 0.9, 0.42] } },
  { t: 1, d: { RightArm: [-0.2, -0.62, 0.74], RightForeArm: [-0.12, -0.12, 0.98], LeftArm: [0.24, -0.66, 0.7], LeftForeArm: [0.12, 0.02, 0.99], Spine: [0, 0.94, 0.33], Neck: [-0.1, 0.9, 0.42] } }] };
POSES.takebag = { dur: 0.95, upper: 1, frames: [{ t: 0, d: {} }, { t: 0.36, d: { RightArm: [-0.12, -0.5, 0.86], RightForeArm: [0.02, -0.12, 0.99], RightHand: [0, -0.3, 0.95], Spine: [0, 0.93, 0.37], Neck: [0, 0.93, 0.36] } }, { t: 0.5, d: { RightArm: [-0.12, -0.5, 0.86], RightForeArm: [0.02, -0.04, 1], RightHand: [0, -0.4, 0.92], Spine: [0, 0.94, 0.34] } }, { t: 0.72, d: { RightArm: [-0.3, -0.9, 0.2], RightForeArm: [0.1, -0.2, 0.95] } }, { t: 0.95, d: {} }] };
const dialAt = (x, y) => ({ ...LEGS, Spine: [0, 0.95, 0.3], Neck: [0, 0.95, 0.3], RightArm: [-0.1, -0.62, 0.78], RightForeArm: [0.1 + x, -0.05 + y, 0.98], RightHand: [x, 0, 1], LeftArm: [0.3, -0.42, 0.86], LeftForeArm: [0.02, 0.25, 0.97], LeftHand: [0, 0.6, 0.8] });
POSES.safedial = { dur: 1.2, frames: [{ t: 0, hy: -0.42, d: dialAt(-0.06, 0) }, { t: 0.6, hy: -0.42, d: dialAt(0.06, 0.04) }, { t: 1.2, hy: -0.42, d: dialAt(-0.06, 0) }] };
const scoop = (z, y) => ({ ...LEGS, Spine: [0, 0.86, 0.5], Neck: [0, 0.92, 0.4], ...both([0.2, -0.5, 0.84], [-0.1, y, z], [-0.1, y - 0.1, z]) });
POSES.safegrab = { dur: 1.5, frames: [{ t: 0, hy: -0.4, d: scoop(0.98, 0.1) }, { t: 0.4, hy: -0.44, d: scoop(0.99, -0.16) }, { t: 0.8, hy: -0.4, d: scoop(0.8, 0.35) }, { t: 1.1, hy: -0.44, d: scoop(0.99, -0.16) }, { t: 1.5, hy: -0.3, d: scoop(0.7, 0.5) }] };
const seatUp = { ...SEAT, ...both([0.5, 0.75, 0.3], [0.05, 0.98, 0.15], [0.05, 1, 0]), Neck: [0, 0.96, 0.25] };
POSES.sithands = { dur: 1.6, frames: [{ t: 0, hy: -0.46, d: seatUp }, { t: 0.8, hy: -0.46, d: { ...seatUp, Neck: [0.06, 0.95, 0.28] } }, { t: 1.6, hy: -0.46, d: seatUp }] };
// both hands over the head, then pulled down to the chin
POSES.maskon = { dur: 1.2, upper: 1, frames: [{ t: 0, d: {} }, { t: 0.35, d: { ...both([0.62, 0.45, 0.62], [-0.55, 0.78, -0.3], [-0.6, 0.3, -0.6]), Neck: [0, 0.94, 0.34] } }, { t: 0.55, d: { ...both([0.62, 0.42, 0.62], [-0.58, 0.78, -0.22], [-0.6, 0.2, -0.6]), Neck: [0, 0.92, 0.38] } }, { t: 0.85, d: { ...both([0.5, -0.3, 0.8], [-0.5, 0.78, 0.1], [-0.4, 0.8, 0]), Neck: [0, 0.97, 0.22] } }, { t: 1.2, d: {} }] };
for (const n of ['bagfill', 'takebag', 'maskon']) UPPER_POSES.add(n);

// ---------- the shops ----------
// Room coordinates. till: the register; at: where the clerk works it; face: the way they look; bag: the spot on the counter;
// safe: [x, z, turn]; path: the clerk's way round to it. pay and vault are the takings; odds is how often there is a safe.
const SHOPS = {
  store: { who: 'Clerk', till: [-3.1, 0.4], at: [-3.82, 0.4], face: FORWARD, bag: [-3.02, 0.02], y: 1.02, pay: [80, 260], odds: 0.5, vault: [500, 1000], safe: [-4.16, -1.7, FORWARD], path: [[-3.82, -0.75], [-3.3, -1.7]] },
  diner: { who: 'Cook', till: [2.4, -2.35], at: [2.4, -3.1], face: 0, bag: [1.92, -2.28], y: 1.02, pay: [120, 340], odds: 0.4, vault: [600, 1100], safe: [4.66, -3.2, -FORWARD], path: [[3.3, -3.12], [3.82, -3.2]] },
  clothes: { who: 'Clerk', till: [0.7, -3.4], at: [0.7, -4.1], face: 0, bag: [0.2, -3.34], y: 1.02, pay: [250, 600], odds: 1, vault: [1400, 2500], safe: [-2.2, -4.66, 0], path: [[-1.7, -4.1], [-2.2, -3.82]] },
  lobby: { who: 'Front desk', till: [0.7, -2.9], at: [0.7, -3.65], face: 0, bag: [0.2, -2.84], y: 1.08, pay: [80, 200], odds: 0.6, vault: [900, 1800], safe: [1.5, -5.16, 0], path: [[1.5, -4.32]] },
};
const LINES = {
  comply: ['Okay, okay! Take it, it\'s insured.', 'Whatever you want, man. Just be cool.', 'No problem. No problem at all.'],
  stall: ['It\'s my second day, I don\'t know how it opens.', 'Hold up, the drawer sticks.', 'You sure? We take cards mostly.'],
  alarm: ['Alright... alright. Nice and slow.', 'Sure thing. Lemme get you a bag.', 'Easy. I\'m goin\' as fast as I can.'],
  armed: ['You picked the wrong shop, pal.', 'My pop got robbed here in \'94. Never again.', 'Okay. Gimme a sec. It\'s down here.'],
  fast: ['I\'m goin\', I\'m goin\'!', 'Alright, alright!', 'Two hands, man, I only got two hands!'],
  done: ['That\'s all of it. Swear to God.', 'There. That\'s the whole drawer.', 'Take it and go. Please.'],
  empty: ['Again? You already cleaned us out.', 'There\'s nothin\' in it! Somebody hit us already.'],
  again: ['Not you again.', 'Oh, come on. Not you again.', 'You got some nerve comin\' back here.'],
  robbed: ['We got robbed. Register\'s empty till the bank opens.', 'Cash is out, hon. Some jawn in a mask cleaned us out.'],
  known: ['I know your face. I\'m watchin\' you.', 'You. Keep your hands where I can see \'em.'],
  safe: ['I ain\'t supposed to... okay. Okay!', 'The boss is gonna kill me.', 'Fine. Back here.'],
  mask: ['Yo, it\'s sixty degrees out. Lose the mask.', 'You goin\' skiin\' or somethin\'?'],
  shout: ['Hurry up!', 'Move it! Faster!', 'Come on, all of it!', 'I ain\'t got all day!'],
  vault: ['Now the safe. Open it.', 'The safe. Let\'s go.'],
};
const hash = (a, b) => { let h = (a ^ (b * 0x9e3779b1)) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0; return (h ^ (h >>> 15)) >>> 0; };
const between = ([a, b], k) => Math.round((a + (b - a) * k) / 5) * 5;

// ---------- props ----------
let shotgunMat;
function makeShotgun() {
  const g = new THREE.Group(); shotgunMat ||= [new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.4, metalness: 0.7 }), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.6 })];
  const put = (geo, m, y, z, rx = 0) => { const q = new THREE.Mesh(geo, shotgunMat[m]); q.position.set(0, y, z); q.rotation.x = rx; g.add(q); };
  put(new THREE.CylinderGeometry(0.013, 0.013, 0.56, 10), 0, 0.045, 0.34, Math.PI / 2); put(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 10), 0, 0.018, 0.3, Math.PI / 2); put(new THREE.BoxGeometry(0.036, 0.062, 0.2), 0, 0.03, 0.02); put(new THREE.BoxGeometry(0.038, 0.038, 0.16), 1, 0.014, 0.3); put(new THREE.BoxGeometry(0.032, 0.06, 0.26), 1, -0.012, -0.18, 0.2);
  return g;
}
const BILL = ['#7f9a78', '#8fa886', '#71896c'];
// a paper grocery bag, open at the top; the bills rise as it fills
function makeBag() {
  const b = new Builder(), m = new Builder(), g = new THREE.Group(), c = '#a9835a', W = 0.23, D = 0.14, H = 0.25;
  for (const s of [-1, 1]) { b.box('vc', W, H, 0.004, c, 0, H / 2, s * D / 2); b.box('vc', 0.004, H, D, '#9b774f', s * W / 2, H / 2, 0); b.box('vc', 0.003, H * 0.94, 0.006, '#8d6b46', s * (W / 2 + 0.002), H / 2, 0); } b.box('vc', W, 0.004, D, '#8d6b46', 0, 0.002, 0);
  for (let i = 0; i < 9; i++) m.add('vc', new THREE.BoxGeometry(0.066, 0.012, 0.13), BILL[i % 3], { pos: [-0.066 + (i % 3) * 0.066, (i / 3 | 0) * 0.012, 0], rot: [0.25 * ((i * 7) % 3 - 1), 0.5 * ((i * 5) % 3 - 1), 0.3 * ((i * 4) % 3 - 1)], scale: [1, 1, 0.8] });
  g.add(b.build(MAT, { shadows: false })); g.bills = m.build(MAT, { shadows: false }); g.bills.position.y = 0.02; g.add(g.bills); return g;
}
function makeDrawer() { const b = new Builder(); b.add('vc', new THREE.BoxGeometry(0.32, 0.07, 0.28), '#24262a', { pos: [0, 0, 0] }); for (let i = 0; i < 4; i++) b.add('vc', new THREE.BoxGeometry(0.062, 0.012, 0.15), BILL[i % 3], { pos: [-0.108 + i * 0.072, 0.036, 0.03] }); return b.build(MAT, { shadows: false }); }

// ---------- ski mask ----------
// A knitted tube shrink-wrapped to the wearer once: rings round the head as far out as the face goes, smoothed so it reads as cloth,
// no wider than a skull. Hair that would stick out is tucked under it. It follows the same bones as the head and is one draw.
const fits = new Map(), ROWS = 34, COLS = 48;
function fitMask(head, eye, gap) {
  const src = head.geometry, had = fits.get(src); if (had) return had;
  const P = src.attributes.position, ix = src.index, cy = eye.y, cz = eye.z - 0.075, top = cy + 0.127, low = cy - 0.185, at = (y) => (top - y) / (top - low) * (ROWS - 1), n = ROWS * COLS, wrap = (c) => (c % COLS + COLS) % COLS;
  // the widest a head gets in this direction at this height (angle 0 is straight ahead)
  const limit = (y, a) => { const up = Math.max(0, y - cy) / 0.129, k = Math.sqrt(Math.max(0, 1 - up * up)), d = clamp((cy - 0.04 - y) / 0.12, 0, 1), rx = 0.09 - 0.022 * d, rz = Math.cos(a) > 0 ? 0.132 : 0.126 - 0.04 * d; return k / Math.hypot(Math.sin(a) / rx, Math.cos(a) / rz); };
  let r = new Float32Array(n); const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], q = new THREE.Vector3();
  const mark = (p) => { const row = Math.round(at(p.y)); if (row < 0 || row >= ROWS) return; const k = row * COLS + wrap(Math.round(Math.atan2(p.x, p.z - cz) / (Math.PI * 2) * COLS)); r[k] = Math.max(r[k], Math.hypot(p.x, p.z - cz)); };
  for (let i = 0; i < ix.count; i += 3) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, ix.getX(i + k)); for (let a = 0; a <= 3; a++) for (let b = 0; b <= 3 - a; b++) mark(q.set(0, 0, 0).addScaledVector(v[0], a / 3).addScaledVector(v[1], b / 3).addScaledVector(v[2], (3 - a - b) / 3)); }
  const yOf = (row) => top - row / (ROWS - 1) * (top - low), aOf = (c) => c / COLS * Math.PI * 2;
  for (let row = 0; row < ROWS; row++) for (let c = 0; c < COLS; c++) { const k = row * COLS + c, l = limit(yOf(row), aOf(c)); r[k] = r[k] ? Math.min(r[k], l) : row < 8 ? l : 0.06; }
  const pass = (f) => { const o = new Float32Array(n); for (let row = 0; row < ROWS; row++) for (let c = 0; c < COLS; c++) o[row * COLS + c] = f((dr, dc) => r[clamp(row + dr, 0, ROWS - 1) * COLS + wrap(c + dc)]); r = o; };
  pass((g) => Math.max(g(0, 0), g(1, 0), g(-1, 0), g(0, 1), g(0, -1))); for (let i = 0; i < 4; i++) pass((g) => (g(0, 0) * 2 + g(1, 0) + g(-1, 0) + g(0, 1) + g(0, -1)) / 6);
  for (let c = 0; c < COLS; c++) r[c] = 0;
  const reach = (y, a) => { const f = clamp(at(y), 0, ROWS - 1), i = Math.min(ROWS - 2, f | 0), u = ((a / (Math.PI * 2) * COLS) % COLS + COLS) % COLS, c = u | 0, x = u - c, y1 = f - i, R4 = (d, e) => r[(i + d) * COLS + wrap(c + e)]; return (R4(0, 0) * (1 - x) + R4(0, 1) * x) * (1 - y1) + (R4(1, 0) * (1 - x) + R4(1, 1) * x) * y1; };
  // the head underneath, tucked in wherever it would come through
  const tucked = src.clone(), T = tucked.attributes.position; for (let i = 0; i < T.count; i++) { q.fromBufferAttribute(T, i); if (q.y < low) continue; const a = Math.atan2(q.x, q.z - cz), d = Math.hypot(q.x, q.z - cz), m = Math.max(0.002, reach(q.y, a) - 0.004), y = Math.min(q.y, top - 0.006); if (Math.abs(q.x) < gap + 0.026 && Math.abs(q.y - cy) < 0.022 && q.z > cz) continue; if (d > m || y < q.y) { const k = d > m ? m / d : 1; T.setXYZ(i, q.x * k, y, cz + (q.z - cz) * k); } }
  // the shell: each point moves with the nearest bit of head
  const pos = [], uv = [], si = [], sw = [], idx = [], I = src.attributes.skinIndex, W = src.attributes.skinWeight;
  for (let row = 0; row < ROWS; row++) for (let c = 0; c <= COLS; c++) { const a = aOf(c) + Math.PI, d = r[row * COLS + wrap(c + COLS / 2)] + (row ? 0.004 : 0), x = Math.sin(a) * d, y = yOf(row) + (row ? 0 : 0.003), z = cz + Math.cos(a) * d; pos.push(x, y, z); uv.push(c / COLS, 1 - row / (ROWS - 1)); let b = 0, bd = 9; for (let i = 0; i < P.count; i++) { const e = (P.getX(i) - x) ** 2 + (P.getY(i) - y) ** 2 + (P.getZ(i) - z) ** 2; if (e < bd) { bd = e; b = i; } } si.push(I.getX(b), I.getY(b), I.getZ(b), I.getW(b)); sw.push(W.getX(b), W.getY(b), W.getZ(b), W.getW(b)); if (row && c) { const k = row * (COLS + 1) + c, u = k - COLS - 1; idx.push(u - 1, k - 1, k, u - 1, k, u); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); geo.setIndex(idx); geo.computeVertexNormals();
  // ribbed knit with one opening for the eyes and a stitched edge round it
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const g = cv.getContext('2d'), img = g.createImageData(512, 256), D = img.data;
  for (let py = 0; py < 256; py++) for (let px = 0; px < 512; px++) { const a = (px / 512) * Math.PI * 2 + Math.PI, y = top - py / 255 * (top - low), x = Math.sin(a) * reach(y, a), front = Math.cos(a) > 0, e = front ? Math.hypot(Math.max(0, Math.abs(x) - gap - 0.008), Math.max(0, Math.abs(y - cy) - 0.004)) - 0.0125 : 1, k = (px + py * 512) * 4, rib = 0.8 + 0.2 * Math.sin(px * Math.PI / 2.5) + (((px * 7 + py * 13) % 5) - 2) * 0.025, t = e < 0.0045 ? 1.55 : rib; D[k] = 44 * t; D[k + 1] = 46 * t; D[k + 2] = 53 * t; D[k + 3] = e < 0 ? 0 : 255; }
  g.putImageData(img, 0, 0); const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const fit = { geo, tucked, mat: new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.95, side: THREE.DoubleSide }) }; fits.set(src, fit); return fit;
}
function wearMask(char) {
  if (char.ski) return; const head = char.meshes.find((m) => m.material.name === 'head') || char.meshes[1]; if (!head?.isSkinnedMesh) return;
  const at = (n) => { const i = head.skeleton.bones.indexOf(char.bones[n]); return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(head.skeleton.boneInverses[i].clone().invert()).applyMatrix4(head.bindMatrix.clone().invert()); }, l = at('LeftEye'), r = at('RightEye'); if (!l || !r) return;
  const fit = fitMask(head, l.clone().lerp(r, 0.5), Math.abs(l.x - r.x) / 2), m = new THREE.SkinnedMesh(fit.geo, fit.mat); m.bind(head.skeleton, head.bindMatrix); m.frustumCulled = false; head.parent.add(m);
  char.ski = m; char.skiHead = [head, head.geometry]; head.geometry = fit.tucked; char.skiHair = char.meshes.filter((o) => o.material.name === 'hair' && o.visible); for (const o of char.skiHair) o.visible = false;
}
function bareHead(char) { if (!char.ski) return; char.ski.removeFromParent(); char.skiHead[0].geometry = char.skiHead[1]; for (const o of char.skiHair) o.visible = true; char.ski = null; }

// ---------- the feature ----------
export class Robberies {
  constructor(G) {
    this.g = G; this.J = null; this.call = null; this.mugs = []; this.grace = 0; this.still = 0;
    G.events.on('lifeEnd', () => { this.J = null; this.call = null; this.grace = 0; this.st.worn = null; if (!G.missions.active) G.hud.objective(''); });
  }
  // shops: { door: [hour it was robbed, times, 1 if you wore a mask] }; h: hours played since the first look; worn: who has the mask on
  get st() { return (this.g.state.rob ??= { h: 0, l: this.g.env.hour, shops: {}, mask: 0, worn: null }); }
  key(d) { return d.id || `${Math.round(d.x)},${Math.round(d.z)}`; }
  memory(d) { const m = this.st.shops[this.key(d)]; return m ? { n: m[1], masked: !!m[2], fresh: this.st.h - m[0] < EMPTY } : null; }
  remember(J) { if (J.saved) return; J.saved = true; const s = this.st.shops, k = this.key(J.room.door), n = (s[k]?.[1] || 0) + 1; delete s[k]; s[k] = [Math.round(this.st.h), n, J.masked ? 1 : 0]; const all = Object.keys(s); if (all.length > 60) delete s[all[0]]; }
  get masked() { return this.st.worn === this.g.player.active; }
  say(who, line, ped) { this.g.hud.subtitle(`<b>${who}:</b> ${Array.isArray(line) ? R.pick(line) : line}`, 2.6); ped?.char.say(1.7); }

  // ---------- a room is being built ----------
  room(room) {
    const S = SHOPS[room.kind]; if (!S || room.door.build) return; const g = this.g, h = hash(room.door.seed + 11, 3), mem = this.memory(room.door), n = mem?.n || 0, roll = hash(room.door.seed, n + 1) % 100 + Math.min(36, n * 12);
    const clerk = room.peds.find((p) => p.staff), J = this.J = { room, S, clerk, ph: 'calm', t: 0, away: 0, hustle: 0, frac: 0, mem, type: roll < 42 ? 'comply' : roll < 67 ? 'stall' : roll < 87 ? 'alarm' : 'armed', long: h % 2 === 1, seen: 0 };
    J.cash = mem?.fresh ? 0 : between(S.pay, (hash(h, n) % 1000) / 1000); J.till = J.cash; J.bagged = 0;
    if (h % 100 < S.odds * 100) this.addSafe(J, mem?.fresh ? 0 : between(S.vault, (hash(h, n + 9) % 1000) / 1000));
    // nobody serves you with a gun on them, or for a while after you robbed the place barefaced
    for (const s of room.spots) { const f = s.opts; s.opts = () => (J.ph !== 'calm' || this.shunned(J) ? [] : room.kind === 'store' ? [...f(), this.maskChoice(room)] : f()); }
  }
  maskChoice(room) {
    const st = this.st, on = this.masked; if (st.mask) return [on ? 'Take off the mask' : 'Put on the mask', () => this.toggleMask(!on)];
    return ['Ski mask ($20)', () => room.buy(20, () => { st.mask = 1; this.g.toast('Ski mask bought. It keeps your face off the police description.'); this.toggleMask(true); })];
  }
  shunned(J) { return !!(J.mem?.fresh && !J.mem.masked && !this.masked); }
  addSafe(J, cash) {
    const { room } = J, [x, z, ry] = J.S.safe, c = '#4b5550', in0 = '#23282a';
    room.at(x, z, ry, (b) => { b('metal', 0.64, 0.05, 0.58, '#1d2022', 0, 0, 0); b('metal', 0.66, 0.8, 0.05, c, 0, 0.05, -0.27); for (const s of [-1, 1]) b('metal', 0.05, 0.8, 0.54, c, s * 0.305, 0.05, 0.02); b('metal', 0.66, 0.05, 0.59, c, 0, 0.8, 0); b('metal', 0.56, 0.04, 0.54, c, 0, 0.05, 0.02); b('metal', 0.56, 0.02, 0.46, in0, 0, 0.42, -0.02); b('vc', 0.24, 0.03, 0.3, '#d8d0bb', -0.1, 0.44, -0.04, 0.1); });
    const s = Math.abs(Math.sin(ry)) > 0.7; room.solid(x, z, s ? 0.6 : 0.68, s ? 0.68 : 0.6, 0.86);
    const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry; const hinge = new THREE.Group(); hinge.position.set(-0.28, 0.45, 0.27); grp.add(hinge);
    const B = new Builder(); B.box('metal', 0.56, 0.7, 0.06, '#56615b', 0.28, 0, 0); B.box('metal', 0.48, 0.62, 0.012, '#4b5550', 0.28, 0, 0.034); for (const y of [-0.22, 0.22]) B.add('metal', new THREE.CylinderGeometry(0.018, 0.018, 0.12, 10), '#2a2e30', { pos: [-0.005, y, 0.03] }); B.box('metal', 0.03, 0.03, 0.05, '#b9bcc2', 0.44, -0.06, 0.06); B.box('metal', 0.03, 0.15, 0.02, '#c9ccd1', 0.44, -0.1, 0.09); hinge.add(B.build(MAT, { shadows: false }));
    const D = new Builder(); D.add('metal', new THREE.CylinderGeometry(0.052, 0.058, 0.03, 28), '#17191b', { rot: [Math.PI / 2, 0, 0] }); D.add('metal', new THREE.CylinderGeometry(0.024, 0.028, 0.035, 18), '#c9ccd1', { rot: [Math.PI / 2, 0, 0], pos: [0, 0, 0.026] }); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; D.box('metal', 0.003, i % 3 ? 0.007 : 0.012, 0.002, '#e8e6df', Math.sin(a) * 0.044, Math.cos(a) * 0.044, 0.016, 0, { rz: -a }); } const dial = D.build(MAT, { shadows: false }); dial.position.set(0.28, 0.1, 0.055); hinge.add(dial);
    const M = new Builder(); if (cash) for (let i = 0; i < 12; i++) M.add('vc', new THREE.BoxGeometry(0.075, 0.035, 0.16), BILL[i % 3], { pos: [-0.16 + (i % 4) * 0.095, 0.11 + ((i >> 2) % 2) * 0.037, i > 7 ? -0.14 : 0.06] }); const money = M.build(MAT, { shadows: false }); grp.add(money); money.visible = false; room.grp.add(grp);
    const q = { x: x + Math.sin(ry) * 0.88, z: OZ + z + Math.cos(ry) * 0.88, h: ry + Math.PI }; J.safe = { hinge, dial, money, cash, state: 'shut', open: 0, stand: q };
  }

  // ---------- the mask ----------
  toggleMask(on) {
    const P = this.g.player, s = this.st; if (P.gesture?.lock || on === this.masked) return; const who = P.active;
    P.act('maskon', 1.2, { lock: true, hit: on ? 0.62 : 0.4, onHit: () => { s.worn = on ? who : null; if (on) this.known = !!this.g.police.heat.appearance; } });
  }
  dress() {
    const P = this.g.player, worn = this.st.worn; for (const k in P.leads) { const c = P.leads[k].ped.char; if (worn === k) { if (!c.ski) wearMask(c); } else if (c.ski) bareHead(c); }
    const pol = this.g.police; if (pol.state === 'none') this.known = false; if (this.masked && !this.known && pol.heat.appearance) { delete pol.heat.appearance; delete pol.heat.outfit; } // no face, no description
  }

  // ---------- what you can do ----------
  onFoot() {
    const g = this.g, P = g.player, pp = P.pos, J = this.J, out = []; if (P.gesture?.lock || g._fade || P.dead) return out;
    if (!g.inside) {
      if (P.aiming && !g.missions.active) { const p = this.inSights(3.4, (q) => q.state === 'handsup' && !q.robbed && !q.looted); if (p) return [['Rob them', () => g.interact.respond(p, 'Rob'), { first: true }]]; }
      if (this.st.mask && !g.police.stars) {
        const d = g.interiors.near(pp.x, pp.z, 1.5); // the usual door prompt, with the mask as a second choice
        if (d && SHOPS[d.kind] && !g.missions.available().some((m) => hyp(m.x - pp.x, m.z - pp.z) < 3.2)) return [[d.poi ? 'Enter ' + d.name : 'Go inside', () => g.interiors.enter(d), { first: true }], [this.masked ? 'Take off the mask' : 'Put on the mask', () => this.toggleMask(!this.masked), { first: true }]];
        if (this.masked && this.still > 1.2 && !g.peds.nearest(pp.x, pp.z, 2.4, (q) => !q.dead)) out.push(['Take off the mask', () => this.toggleMask(false)]);
      }
      return out;
    }
    if (!J || g.missions.active || g.interiors.room !== J.room || J.ph === 'calm') return out;
    const O = { always: true, first: true }, ex = J.room.exit; if (hyp(pp.x - ex.x, pp.z - ex.z) < 1.1) return out;
    const S = J.S, near = (x, z, r) => hyp(pp.x - x, pp.z - OZ - z) < r;
    const F = J.safe, close = F && hyp(pp.x - F.stand.x, pp.z - F.stand.z) < 1.15, held = J.aimed && J.ph !== 'lost' && J.ph !== 'gun', shut = F?.state === 'shut' && F.cash > 0;
    if (J.bag && J.bagged > 0 && J.ph !== 'fill' && near(S.bag[0], S.bag[1], 1.75)) out.push(['Take the money', () => this.takeBag(), O]);
    if (J.ph === 'lost' && J.till > 0 && near(S.till[0], S.till[1], 1.7)) out.push(['Empty the register', () => this.emptyTill(), O]);
    if (close && F.state === 'open' && F.open > 0.8 && F.cash > 0) out.push(['Take the cash', () => this.takeSafe(), O]);
    if (held && ['fill', 'dial', 'hands'].includes(J.ph) && J.hustle < 0.5) out.push(['Shout "Hurry up!"', () => this.shout(), O]);
    if (held && J.ph === 'bag' && shut) out.push(['Make them open the safe', () => this.forceSafe(), O]);
    else if (close && shut && !['tosafe', 'dial'].includes(J.ph)) out.push(['Crack the safe', () => this.crack(), O]);
    if (out.length) return out;
    if (P.aiming) { const p = this.inSights(3.4, (q) => q.shopper && !q.robbed && q.state === 'script' && q.scriptAnim !== 'walk' && q.scriptAnim !== 'run'); if (p) return [['Rob them', () => g.interact.respond(p, 'Rob'), O]]; }
    return out;
  }
  // the closest person in front of the gun
  inSights(r, ok) { const g = this.g, me = g.player.ped; return g.peds.nearest(me.pos.x, me.pos.z, r, (q) => !q.dead && ok(q) && this.pointed(q, r)); }
  pointed(q, r) { const g = this.g, P = g.player, me = P.ped, dx = q.pos.x - me.pos.x, dz = q.pos.z - me.pos.z, d = hyp(dx, dz); return P.aiming && !!WEAPONS[P.weapon]?.clip && d < r && Math.abs(angDiff(me.h, Math.atan2(dx, dz))) < (d < 2.5 ? 0.6 : 0.36) && !g.colliders.segmentBlocked(me.pos.x, me.pos.z, q.pos.x, q.pos.z, 3); }
  shout() { const J = this.J, P = this.g.player; J.hustle = 3.4; J.shouts = (J.shouts || 0) + 1; this.say(P.lead.name, LINES.shout, P.ped); J.reply = J.clerk && J.shouts % 2 ? 1.1 : 0; J.clerk?.char.setExpression(1); }

  // ---------- taking it ----------
  turnTo(x, z) { const p = this.g.player.ped; p.h = Math.atan2(x - p.pos.x, z - p.pos.z); }
  pay(J, n, what) { const g = this.g; this.remember(J); g.state.cash += n; J.took = (J.took || 0) + n; g.audio.cash(); g.toast(`Took <b>${fmtMoney(n)}</b> from the ${what}.`); g.profile(1); }
  takeBag() { const J = this.J; this.turnTo(J.S.bag[0], OZ + J.S.bag[1]); this.g.player.act('takebag', 0.95, { lock: true, hit: 0.45, onHit: () => { if (this.J !== J || !J.bag || !J.bagged) return; const n = J.bagged; J.bagged = 0; J.bag.removeFromParent(); J.bag.traverse((o) => o.geometry?.dispose()); J.bag = null; this.pay(J, n, 'register'); } }); }
  emptyTill() { const J = this.J; this.turnTo(J.S.till[0], OZ + J.S.till[1]); this.drawer(J); this.g.player.act('bagfill', 3, { lock: true, hit: 2.7, onHit: () => { if (this.J !== J || !J.till) return; const n = J.till; J.till = 0; if (J.drawer) J.drawer.visible = false; this.pay(J, n, 'register'); } }); }
  takeSafe() { const J = this.J, F = J.safe; this.face(F); this.g.player.act('safegrab', 1.5, { lock: true, hit: 1, onHit: () => { if (this.J !== J || !F.cash) return; const n = F.cash; F.cash = 0; F.money.visible = false; this.pay(J, n, 'safe'); } }); }
  face(F) { const p = this.g.player.ped; p.h = F.stand.h; }
  drawer(J) { if (J.drawer) return; const S = J.S, d = J.drawer = makeDrawer(), s = Math.sin(S.face), c = Math.cos(S.face); d.position.set(S.till[0], S.y + 0.045, S.till[1]); d.rotation.y = S.face; d.userData.out = [S.till[0] - s * 0.24, S.till[1] - c * 0.24]; J.room.grp.add(d); this.g.audio.play?.('open', { gain: 0.35, rate: 1.6 }); }

  // ---------- the stick-up ----------
  begin() {
    const g = this.g, J = this.J, c = J.clerk; J.ph = 'hands'; J.t = 0; J.masked = this.masked; g.profile(1); c.scriptAnim = 'handsup'; c.scriptSpeed = 0; c.state = 'script'; c.panic = null; c.char.setExpression(1); g.interact.dialogPed = null; g.hud.dialog(null);
    this.say(J.S.who, J.cash ? LINES[J.type] : LINES.empty, c); if (!J.cash) this.trip(R.range(6, 10), 1);
    // everybody else: seated people freeze, the rest drop or make for the door
    for (const p of J.room.peds) { if (p === c || p.dead || p.removed) continue; p.shopper = true; p.char.setExpression(1); const sit = p.idleAnim === 'sit'; p.state = 'script'; p.scriptSpeed = 0; if (sit) p.scriptAnim = 'sithands'; else if (R() < 0.5) p.scriptAnim = 'cower'; else { p.scriptAnim = 'run'; p.bolt = 0; p.scriptSpeed = 4; } }
  }
  // someone called it in, or the button under the counter did
  trip(sec, sev, silent) { const J = this.J, d = J.room.door; if (J.tripped) { if (this.call) { this.call.t = Math.min(this.call.t, sec); this.call.sev = Math.max(this.call.sev, sev); } return; } J.tripped = true; this.call = { t: sec, sev, x: d.x, z: d.z, silent, masked: J.masked ?? this.masked }; }
  ring(dt) {
    const c = this.call, g = this.g; if (!c || (c.t -= dt) > 0) return; this.call = null; if (g.player.dead || g.missions.active) return;
    // once you are out, they only find you if you are still around; with a mask on there is little to go by
    const w = g.wpos(), d = hyp(w.x - c.x, w.z - c.z); if (d > (c.masked ? 70 : 190)) return; const had = g.police.stars; g.police.report(c.sev, c.x, c.z); this.rang = g.time; if (g.inside && !had) g.toast(c.silent ? 'Silent alarm. Police are on the way.' : 'Somebody called it in. Police are on the way.', 4);
  }
  forceSafe() { const J = this.J, P = this.g.player; this.say(P.lead.name, LINES.vault, P.ped); J.ph = 'tosafe'; J.way = J.S.path.map(([x, z]) => [x, OZ + z]); J.reply = 0; J.t = 0; J.said = false; }
  // the clerk goes where they are told, round the counter by a known way
  stroll(c, to, sp, dt) { const dx = to[0] - c.pos.x, dz = to[1] - c.pos.z, d = hyp(dx, dz); if (d < 0.06) return true; const k = Math.min(d, sp * dt); c.pos.x += dx / d * k; c.pos.z += dz / d * k; c.h += angDiff(c.h, Math.atan2(dx, dz)) * Math.min(1, dt * 10); c.scriptAnim = 'walk'; c.scriptSpeed = sp; return false; }
  turn(c, h, dt) { c.h += angDiff(c.h, h) * Math.min(1, dt * 7); }
  pullGun() {
    const J = this.J, c = J.clerk; J.ph = 'gun'; this.g.hud.objective(''); c.role = 'clerk'; c.weapon = J.long && WEAPONS.shotgun ? 'shotgun' : 'pistol'; c.char.hold(J.long ? WEAPONS.shotgun?.model?.() || makeShotgun() : makePistol()); c.char.setExpression(3); c.state = 'fight'; c.target = this.g.player.ped; c.attackT = 0.55; J.last = 0.55; this.g.audio.play?.('rack', { gain: 0.6 });
    this.say(J.S.who, J.long ? 'Get out of here!' : 'Drop it! Drop it right now!', c); this.trip(R.range(8, 14), 2);
  }
  lose() { const J = this.J; J.ph = 'lost'; this.g.hud.objective(''); if (!J.clerk.dead) this.trip(R.range(9, 15), 2); }

  step(J, dt) {
    const g = this.g, P = g.player, c = J.clerk; if (!c || g._fade) return;
    if (J.ph === 'calm') {
      if (g.missions.active) return; J.seen += dt; // the look on their face when you walk in
      if (!J.hello && J.seen > 0.8) { J.hello = true; const m = J.mem; if (this.masked && !m?.fresh) this.say(J.S.who, LINES.mask, c); else if (m) { const know = !m.masked && !this.masked; if (m.fresh || know) { this.say(J.S.who, m.fresh ? know ? LINES.again : LINES.robbed : LINES.known, c); if (know) { c.char.setExpression(3); c.sayAnim = 'point'; c.sayT = 1.6; } } } }
      if (this.shunned(J) && J.seen > 14 && !J.tripped) { this.say(J.S.who, 'I\'m callin\' the cops.', c); c.idleAnim = 'phone'; this.trip(9, 1); }
      const at = this.pointed(c, 9); J.hold = at ? (J.hold || 0) + dt : 0; if (c.dead) { J.masked = this.masked; this.lose(); } else if (J.hold > 0.25 || (c.state !== 'crowd' && c.state !== 'talk' && P.weapon !== 'fists' && !c.lying && !(c.stagger > 0))) this.begin();
      return;
    }
    if (J.drawer) { const o = J.drawer.userData.out, k = Math.min(1, dt * 9); J.drawer.position.x += (o[0] - J.drawer.position.x) * k; J.drawer.position.z += (o[1] - J.drawer.position.z) * k; }
    this.shoppers(J, dt);
    if (J.safe) this.swing(J.safe, dt);
    if (J.ph === 'lost') return;
    if (c.dead || c.removed) return this.lose();
    if (J.ph === 'gun') { // a shotgun is slower than a pistol and much worse
      if (c.state !== 'fight') return this.lose(); if (J.long && c.attackT > (J.last ?? 9)) { c.attackT += 0.9; if (P.hurtAt === g.time && !P.dead) g.combat.hitPlayer(R.range(10, 18), c, 'pellets'); } J.last = c.attackT; return;
    }
    if (c.state !== 'script') return this.lose(); // hit, or out of their mind with fear
    if (c.stagger > 0 || c.down > 0) return;
    const cracking = g.interact.act?.kind === 'safe'; J.aimed = this.pointed(c, 9); J.away = J.aimed ? 0 : J.away + dt; J.t += dt; J.hustle = Math.max(0, J.hustle - dt); if (P.fireT > 0 && WEAPONS[P.weapon]?.clip) J.hustle = Math.max(J.hustle, 2.5);
    if (J.reply > 0 && (J.reply -= dt) <= 0) this.say(J.S.who, LINES.fast, c);
    // take the gun off them and they do what they were always going to do
    if (J.type === 'armed' && !J.reach && (J.away > 1.6 || J.ph === 'fill' && J.frac > 0.45) && J.ph !== 'tosafe' && J.ph !== 'dial') { J.reach = 0.95; c.scriptAnim = 'tinker'; c.scriptSpeed = 0; c.char.setExpression(3); if (J.ph === 'fill') this.say(J.S.who, 'Lemme get you a bigger bag.', c); }
    if (J.reach > 0) { this.turn(c, J.S.face, dt); if ((J.reach -= dt) <= 0) this.pullGun(); return; }
    if (J.away > (J.type === 'alarm' ? 2.5 : J.type === 'stall' ? 10 : 1e9) && !J.tripped) this.trip(R.range(5, 9), 2, true);
    if (J.away > 6 && !cracking && J.ph === 'bag' && !J.duck) { J.duck = true; c.scriptAnim = 'cower'; }
    const pace = (J.aimed ? 1 : J.type === 'stall' ? 0 : 0.35) * (J.hustle > 0 ? 1.9 : J.type === 'stall' ? 0.35 : 1), hi = Math.atan2(P.pos.x - c.pos.x, P.pos.z - c.pos.z);
    if (J.ph === 'hands') { c.scriptAnim = 'handsup'; this.turn(c, hi, dt); if (J.t > (J.type === 'stall' && J.hustle <= 0 ? 3.4 : 1.4)) { J.t = 0; if (J.cash) J.ph = 'totill'; else J.ph = 'bag'; } }
    else if (J.ph === 'totill') { if (this.stroll(c, [J.S.at[0], OZ + J.S.at[1]], 1.7, dt)) { c.scriptSpeed = 0; J.ph = 'fill'; J.t = 0; this.drawer(J); J.bag = makeBag(); J.bag.position.set(J.S.bag[0], J.S.y, J.S.bag[1]); J.bag.rotation.y = J.S.face; J.room.grp.add(J.bag); g.audio.thud?.(c.pos.x, c.pos.z, 0.3); } }
    else if (J.ph === 'fill') {
      this.turn(c, J.S.face, dt); c.scriptAnim = pace > 0.05 ? 'bagfill' : 'handsup'; J.frac = Math.min(1, J.frac + pace * dt / 6.5); const n = Math.round(J.cash * J.frac / 5) * 5; J.bagged = n; J.till = J.cash - n; J.bag.bills.position.y = 0.02 + 0.2 * J.frac;
      if (J.type === 'alarm' && J.frac > 0.3 && !J.foot) { J.foot = true; this.trip(R.range(9, 14), 2, true); c.char.setExpression(0); }
      if (J.frac >= 1) { J.ph = 'bag'; J.t = 0; J.bagged = J.cash; J.till = 0; J.drawer.visible = false; this.say(J.S.who, LINES.done, c); c.scriptAnim = 'give'; c.char.anim = ''; }
    } else if (J.ph === 'bag') { if (J.t > 0.8 && !J.duck) { c.scriptAnim = 'handsup'; this.turn(c, hi, dt); } }
    else if (J.ph === 'tosafe') { if (!J.said) { J.said = true; this.say(J.S.who, LINES.safe, c); } if (J.away > 1.5) { c.scriptAnim = 'handsup'; c.scriptSpeed = 0; } else if (!J.way.length || this.stroll(c, J.way[0], J.hustle > 0 ? 2.3 : 1.5, dt) && (J.way.shift(), !J.way.length)) { c.scriptSpeed = 0; J.ph = 'dial'; J.frac2 = 0; } }
    else if (J.ph === 'dial') { const F = J.safe; this.turn(c, F.stand.h, dt); c.scriptAnim = pace > 0.05 ? 'safedial' : 'handsup'; J.frac2 += pace * dt / 7; F.dial.rotation.z = Math.sin(J.frac2 * 19) * 2.4; if (J.frac2 >= 1) { this.unlock(F); J.ph = 'aside'; J.way = [[J.S.safe[0] + Math.sin(J.S.safe[2]) * 1.0 + Math.cos(J.S.safe[2]) * this.side(J), OZ + J.S.safe[1] + Math.cos(J.S.safe[2]) * 1.0 - Math.sin(J.S.safe[2]) * this.side(J)]]; } }
    else if (J.ph === 'aside') { if (this.stroll(c, J.way[0], 1.5, dt)) { c.scriptSpeed = 0; J.ph = 'bag'; J.t = 1; J.duck = false; } }
    if (!cracking) this.hint(J);
  }
  side(J) { return J.room.kind === 'store' ? 1.0 : J.room.kind === 'diner' ? 1.0 : J.room.kind === 'clothes' ? 1.15 : -1.15; } // where they step so you can get at the safe
  hint(J) { const f = J.ph === 'fill' ? J.frac : J.ph === 'dial' ? J.frac2 : -1; this.g.hud.objective(f < 0 ? J.ph === 'bag' && J.bagged ? 'Take the <b>money</b> off the counter.' : '' : J.aimed ? `Keep the gun on the <b>${J.S.who.toLowerCase()}</b>.<small>${J.ph === 'dial' ? f < 0.5 ? 'Working the dial' : 'Nearly there' : f < 0.35 ? 'Emptying the register' : f < 0.75 ? 'The bag is half full' : 'Nearly done'}</small>` : `They're slowing down. Aim at the <b>${J.S.who.toLowerCase()}</b>.`); }
  shoppers(J, dt) {
    const ex = J.room.exit; for (const p of J.room.peds) {
      if (p.bolt === undefined || p.dead || p.removed || p.state !== 'script' || p.stagger > 0 || p.down > 0) continue; p.bolt += dt; const dx = ex.x - p.pos.x, dz = ex.z - p.pos.z, b = p.blocked > 0.15 ? 1.4 * (p.id % 2 ? 1 : -1) : 0; p.move(dt, dx - dz * b, dz + dx * b, 4); p.scriptAnim = 'run'; p.scriptSpeed = 4;
      if (hyp(dx, dz) < 0.8) { p.bolt = undefined; this.g.peds.remove(p); this.g.audio.door?.(false, ex.x, ex.z); if (p.hasPhone) this.trip(R.range(12, 22), 1); } else if (p.bolt > 5) { p.bolt = undefined; p.scriptAnim = 'cower'; p.scriptSpeed = 0; }
    }
  }

  // ---------- the safe ----------
  unlock(F) { F.state = 'open'; F.money.visible = true; const g = this.g; g.audio.clang?.(F.stand.x, F.stand.z, 0.4); }
  swing(F, dt) { if (F.state === 'open' && F.open < 1) { F.open = Math.min(1, F.open + dt * 1.1); F.hinge.rotation.y = -1.9 * F.open * F.open * (3 - 2 * F.open); } }
  // Turn the dial with A and D. It ticks louder close to a number, and the mark shows; E sets it. Three numbers, three mistakes.
  crack() {
    const g = this.g, P = g.player, J = this.J, F = J.safe, gun = P.weapon, spot = (from) => { let z; do z = R.range(0.1, 0.9); while (Math.abs(z - from) < 0.25); return z; }, W = [0.045, 0.036, 0.028];
    const A = { kind: 'safe', pos: 0.5, v: 0, n: 0, miss: 0, want: spot(0.5), tick: 0, note: '', update: (dt) => {
      if (this.J !== J || g.interiors.room !== J.room || P.vehicle) return g.interact.endAct();
      const p = P.ped, k = Math.min(1, dt * 8), T = F.stand; p.pos.x += (T.x - p.pos.x) * k; p.pos.z += (T.z - p.pos.z) * k; p.h += angDiff(p.h, T.h) * k; P.control = true;
      if (P.downT > 0) return g.interact.endAct(); p.char.pose(dt, 'safedial', 0, { scrub: 0.25 + 0.25 * Math.sin(A.pos * 40) }); p.char.root.rotation.y = p.h;
      const x = g.input.axes().x, fine = g.input.down('ShiftLeft', 'ShiftRight', 'AltLeft') ? 0.35 : 1; A.v += (x * 0.34 * fine - A.v) * Math.min(1, dt * 9); A.pos = clamp(A.pos + A.v * dt, 0, 1); F.dial.rotation.z = -A.pos * 11;
      const w = W[A.n], off = Math.abs(A.pos - A.want), near = off < 0.13, t = Math.floor(A.pos / 0.022); if (t !== A.tick) { A.tick = t; g.audio.beep(near ? 2100 - off * 5000 : 900, 0.012, near ? 0.09 : 0.04, 'square'); }
      g.hud.meter(true, A.pos, near ? [A.want - w, A.want + w] : [A.pos, A.pos]);
      g.hud.objective(`Crack the safe<small>Number ${A.n + 1} of 3${A.note ? ', ' + A.note : ''}</small>`); g.hud.prompt('<kbd>A</kbd><kbd>D</kbd>Turn <kbd>E</kbd>Set the number <kbd>X</kbd>Leave it');
      if (g.input.hit('KeyX', 'KeyF')) return g.interact.endAct();
      A.wait = (A.wait || 0) - dt; if (!g.input.hit('KeyE') || A.wait > 0) return; g.input.pressed.delete('KeyE'); A.wait = 0.5;
      if (off <= w) { g.audio.thud?.(T.x, T.z, 0.35); g.audio.beep(420, 0.05, 0.12, 'triangle'); A.n++; A.note = ''; if (A.n > 2) { this.unlock(F); g.interact.endAct(); g.toast('It\'s open.'); return; } A.want = spot(A.pos); }
      else { A.miss++; p.char.jolt(-Math.sin(p.h), -Math.cos(p.h), 1.2); g.audio.clang?.(T.x, T.z, 0.22); if (A.miss > 2) { F.state = 'jam'; g.interact.endAct(); g.toast('The lock seized and tripped the alarm. That safe is staying shut.', 4); this.trip(R.range(3, 6), 2, true); return; } A.note = A.miss === 2 ? 'one more mistake and it locks' : 'that wasn\'t it'; }
    }, end: () => { P.control = null; if (gun !== 'fists' && !P.dead) P.setWeapon(gun); } };
    if (g.interact.begin(A)) { P.endGesture(); P.setWeapon('fists'); g.input.pressed.delete('KeyE'); }
  }

  // ---------- out on the street ----------
  // The cops have had time to pull up. They hold fire for a moment, so you get to choose a direction.
  left(J) {
    const g = this.g, P = g.player, pol = g.police, d = J.room.door; this.J = null; if (g.interact.act?.kind === 'safe') g.interact.endAct(); if (J.ph === 'calm' || P.dead) return; if (!g.missions.active) g.hud.objective('');
    if (hyp(P.pos.x - d.x, P.pos.z - d.z) > 8 || g.missions.active) return;
    if (!pol.stars) { if (!J.tripped && !J.clerk?.dead && J.clerk) { this.J = J; this.trip(R.range(9, 18), J.took ? 2 : 1); this.J = null; } return; }
    this.grace = 3.5; const wait = g.time - (this.rang ?? g.time), n = Math.min(pol.stars, 2, wait > 28 ? 2 : wait > 8 ? 1 : 0); let near = pol.units.filter((u) => !u.leaving && !u.ambient && hyp(u.v.x - d.x, u.v.z - d.z) < 60).length;
    for (let i = 0; i < 3 && near < n; i++) { let s = null; for (let k = 0; k < 40 && !s; k++) { const q = g.traffic.curbSpot(d.x, d.z, 0, 110), e = q ? hyp(q.x - d.x, q.z - d.z) : 0; if (e > 24 && e < 62) s = q; } if (!s) break; const u = pol.spawnUnit(P.pos); if (!u) break; u.v.place(s.x, s.z, s.h); u.v.vx = u.v.vz = 0; u.path = []; pol.dismount(u); near++; }
    if (near) { pol.sayT = g.time; g.hud.subtitle('<b>Cop:</b> Police! Drop the bag and get on the ground!', 3); } pol.lastSeen = { x: d.x, z: d.z }; pol.unseenT = 0;
  }

  // ---------- sticking up people on the street ----------
  // called as the "Rob" choice starts: they are looking down the barrel, so other people's panic doesn't make them bolt
  mug(p) { this.g.hud.dialog(null); p.atGun = this.g.time + 2.6; p.bolt = undefined; const r = R(); this.mugs.push({ p, t: 0, act: r < 0.07 ? 'run' : r < (p.look.tough ? 0.2 : 0.11) ? 'fight' : null }); }
  watch(dt) {
    const g = this.g; for (let i = this.mugs.length - 1; i >= 0; i--) {
      const m = this.mugs[i], p = m.p; m.t += dt; if (p.dead || p.removed || m.t > 2.4) { this.mugs.splice(i, 1); if (!p.dead && !p.removed && p.state !== 'fight' && p.hasPhone && !(p.callT > 0) && !g.inside && R() < 0.6) { p.callT = R.range(5, 12); p.crime = { sev: 1, x: p.pos.x, z: p.pos.z }; } continue; }
      if (m.act && m.t > 0.75 && p.state === 'handsup') { p.atGun = 0; p.panic = null; this.g.player.endGesture(); if (m.act === 'run') { this.say(p.look.female ? 'Woman' : 'Man', 'Nope. Nope!', p); p.flee(g.player.pos); } else { this.say(p.look.female ? 'Woman' : 'Man', 'You ain\'t gonna shoot nobody.', p); p.state = 'fight'; p.target = g.player.ped; p.attackT = 0.3; } m.act = null; }
    }
  }

  update(dt) {
    const g = this.g, s = this.st, P = g.player, h = g.env.hour, was = s.l; s.l = h; const dh = ((h - was) % 24 + 24) % 24; s.h += dh; // the calendar isn't saved, so shops keep their own clock
    this.dress(); this.watch(dt); this.ring(dt); this.still = !P.vehicle && !g.inside && P.ped.speed < 0.1 ? this.still + dt : 0;
    if (this.grace > 0) { this.grace -= dt; for (const c of g.police.cops) c.attackT = Math.max(c.attackT || 0, this.grace); g.police.bustT = 0; }
    const J = this.J; if (!J) return; if (g.interiors.room !== J.room) return this.left(J); if (!P.dead) this.step(J, dt);
  }
  controls() { return [['Aim at a clerk', 'Rob the register'], ['A D, E', 'Turn a safe\'s dial, set the number']]; }
}
