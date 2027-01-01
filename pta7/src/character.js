// Realistic rigged characters: textured skinned glTF people driven by motion-capture clips
// (walk, run, idle, talk, dance) plus hand-keyed pose clips (punch, aim, hands up, sit, drive, fall),
// all retargeted onto each body with world-space retargeting and blended with an AnimationMixer.
import * as THREE from 'three';
import { rimLight, skinSSS } from './shading.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { boneKey } from './retarget.js';
import { R, hyp } from './util.js';
import { fetchBinary } from './packed.js';

export const SKIN = ['#3b2416', '#4f2f1c', '#5c3a21', '#7a4a2a', '#8d5524', '#a8693d', '#c68642', '#e0ac69', '#f1c27d'];
export const CLOTH = ['#2f4a2c', '#e9c434', '#6e1f2b', '#1f2b4a', '#efeae0', '#3a5d8f', '#8a2f2f', '#2b2b2b', '#c8201e', '#5b3a8c', '#d77a2a', '#7c8a5a', '#c9c2b0', '#2e8bff', '#ff4fa3', '#4a4a4a', '#6b4a2a'];
export const PANTS = ['#2b3a55', '#3a3a3a', '#4a5f7a', '#c9b58a', '#262626', '#5a4a3a', '#7a7f86', '#31456b'];
export const HAIR = ['#120c08', '#2a1a10', '#4a2a16', '#8a5a2a', '#c9a24a', '#6b6b6b'];

export function randomLook(rand = R, over = {}) {
  const female = over.female ?? rand() < 0.48;
  return { female, tintShirt: rand() < 0.4 ? rand.pick(CLOTH) : null, tintPants: rand() < 0.18 ? rand.pick(PANTS) : null, hat: null, build: rand.range(0.95, 1.06), height: rand.range(0.95, 1.04), ...over };
}

// ---------------------------------------------------------------- cast
// Everyone in the city: people from Microsoft's Rocketbox avatar library (MIT licence), converted by tools/cast.
// [file, sex, role]; roles other than "civ" only appear when a look asks for them.
const CAST = [
  ['Male_Adult_12', 'm', 'dez'], ['Female_Party_02', 'f', 'gina'], ['Police_Male_01', 'm', 'cop'], ['Police_Male_03', 'm', 'cop'],
  ['Male_Adult_04', 'm', 'civ'], ['Female_Adult_08', 'f', 'civ'], ['Male_Adult_18', 'm', 'civ'], ['Female_Adult_12', 'f', 'civ'], ['Male_Adult_07', 'm', 'civ'], ['Female_Adult_02', 'f', 'civ'],
  ['Police_Male_02', 'm', 'swat'], ['Police_Male_06', 'm', 'detective'], ['Security_Male_01', 'm', 'guard'],
  ['Male_Adult_17', 'm', 'civ'], ['Business_Female_01', 'f', 'civ'], ['Male_Adult_09', 'm', 'civ'], ['Female_Adult_03', 'f', 'civ'], ['Business_Male_02', 'm', 'suit'], ['Male_Adult_06', 'm', 'civ'], ['Female_Adult_05', 'f', 'civ'],
  ['Construction_Male_08', 'm', 'worker'], ['Medical_Female_01', 'f', 'medic'], ['Business_Male_06', 'm', 'staff'], ['Male_Adult_10', 'm', 'civ'], ['Female_Adult_15', 'f', 'civ'], ['Male_Adult_03', 'm', 'civ'], ['Female_Adult_07', 'f', 'civ'],
  ['Delivery_Male_01', 'm', 'civ'], ['Female_Adult_17', 'f', 'civ'], ['Male_Adult_08', 'm', 'civ'], ['Female_Adult_01', 'f', 'civ'], ['Male_Adult_14', 'm', 'civ'],
].map(([id, sex, role]) => ({ id, sex, role }));
const BODY = {};  // cast id -> { id, sex, role, scene, rig }
const RIG = {};   // m | f -> { clips:{name:clip}, lower:{}, upper:{}, phase:{clip:0..1}, v:{clip:m/s}, rest }
let ready = false;
export const charactersReady = () => ready;
export const bodiesLoaded = () => Object.keys(BODY).length;
export const hasBody = (id) => !!BODY[id];
const STREET = new Set(['civ', 'suit', 'worker', 'medic', 'staff']); // who may walk by at random
function bodyFor(look) {
  if (look.made && !look.cast) return look.made; // a player's own hair and clothes, put together in wardrobe.js
  if (look.body && BODY[look.body]) return BODY[look.body];
  const all = Object.values(BODY), sex = look.female ? 'f' : 'm', role = look.cast || (look.badge ? 'cop' : null);
  let c = role ? all.filter((b) => b.role === role) : []; if (!c.length && role === 'swat') c = all.filter((b) => b.role === 'cop');
  if (!c.length) { const st = all.filter((b) => b.sex === sex && STREET.has(b.role)); c = st.filter((b) => b.role === 'civ' || R() < 0.45); if (!c.length) c = st.length ? st : all.filter((b) => b.sex === sex); }
  const b = c[Math.floor(R() * c.length)]; look.body = b.id; look.female = b.sex === 'f'; return b;
}

// fetch one person ahead of the queue (a haircut or an outfit borrows parts from them); null if they can't be had
let fetchBody = null; const wanted = {};
export const bodyOf = (id) => BODY[id];
export const needBody = (id) => BODY[id] ? Promise.resolve(BODY[id]) : wanted[id] ||= fetchBody ? fetchBody(id).then(() => BODY[id], () => { delete wanted[id]; return null; }) : Promise.resolve(null);
export function forgetBody(id) { for (const [k, v] of variantCache) if (k.startsWith(id + '|')) { for (const n in v) v[n].dispose(); variantCache.delete(k); } }

// pose keyframes are bone directions in character space (+z forward, +y up, +x = character's left)
const CHILD = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: 'HeadTop_End', LeftShoulder: 'LeftArm', RightShoulder: 'RightArm', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', LeftHand: 'LeftHandMiddle1', RightArm: 'RightForeArm', RightForeArm: 'RightHand', RightHand: 'RightHandMiddle1', LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', LeftFoot: 'LeftToeBase', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', RightFoot: 'RightToeBase' };
const ORDER = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
const mir = (d) => d && [-d[0], d[1], d[2]];
function sym(o) { // fill Right* from Left* (mirrored) where missing
  const r = { ...o };
  for (const k of Object.keys(o)) if (k.startsWith('Left')) { const rk = 'Right' + k.slice(4); if (!(rk in r)) r[rk] = mir(o[k]); }
  return r;
}
const GUARD = { LeftArm: [0.38, -0.72, 0.58], LeftForeArm: [0.02, 0.8, 0.6], RightArm: [-0.38, -0.72, 0.58], RightForeArm: [-0.02, 0.8, 0.6] };
const AIM = { RightArm: [-0.04, 0.06, 1], RightForeArm: [-0.02, 0.06, 1], RightHand: [0, 0.05, 1], LeftArm: [-0.32, -0.12, 0.94], LeftForeArm: [-0.62, 0.06, 0.78], LeftHand: [-0.5, 0, 0.86] };
const SIT = { LeftUpLeg: [0.1, -0.06, 1], LeftLeg: [0.02, -1, 0.1], LeftFoot: [0, -0.3, 1] };
const DEAD = { Hips: [0, 0.02, -1], Spine: [0, 0.02, -1], Spine1: [0, 0.02, -1], Spine2: [0, 0.03, -1], Neck: [0.05, 0.1, -1], Head: [0.25, 0.15, -1], LeftArm: [0.95, -0.05, -0.3], LeftForeArm: [0.8, 0, 0.55], LeftUpLeg: [0.18, 0, 1], LeftLeg: [0.12, -0.02, 1], LeftFoot: [0.1, 1, 0.2], RightArm: [-0.9, -0.05, 0.2], RightForeArm: [-0.6, 0, 0.8], RightUpLeg: [-0.1, 0, 1], RightLeg: [-0.05, -0.02, 1], RightFoot: [-0.1, 1, 0.2] };
const PRONE = { Hips: [0, 0.02, 1], Spine: [0, 0.02, 1], Spine1: [0, 0.02, 1], Spine2: [0, 0.04, 1], Neck: [0.05, 0.12, 1], Head: [0.45, 0.2, 0.87], LeftArm: [0.85, -0.05, 0.4], LeftForeArm: [-0.05, -0.05, 1], RightArm: [-0.8, -0.05, -0.5], RightForeArm: [-0.55, -0.05, -0.8], LeftUpLeg: [0.18, 0, -1], LeftLeg: [0.1, 0.02, -1], LeftFoot: [0.1, -0.2, -0.98], RightUpLeg: [-0.14, 0, -1], RightLeg: [-0.2, 0.02, -1], RightFoot: [-0.1, -0.2, -0.98] };
const KNEE = { Hips: [0, 0.86, 0.5], Spine: [0, 0.78, 0.62], Spine1: [0, 0.85, 0.52], Spine2: [0, 0.9, 0.43], Neck: [0, 0.95, 0.3], Head: [0, 1, 0.12], LeftUpLeg: [0.2, 0.12, 1], LeftLeg: [0.04, -1, -0.12], LeftFoot: [0.1, -0.3, 0.95], RightUpLeg: [-0.14, -0.86, 0.48], RightLeg: [-0.04, -0.2, -0.98], RightFoot: [0, -0.95, -0.3], LeftArm: [0.32, -0.62, 0.72], LeftForeArm: [-0.2, -0.45, 0.87], RightArm: [-0.45, -0.85, 0.25], RightForeArm: [-0.12, -0.9, 0.4] };
// bent-knee stance, k = 0 (standing) .. 1 (deep)
const CROUCH = (k) => ({ LeftUpLeg: [0.14, -1, 0.62 * k], LeftLeg: [0.02, -1, -0.62 * k], RightUpLeg: [-0.14, -1, 0.62 * k], RightLeg: [-0.02, -1, -0.62 * k], Spine: [0, 1, 0.22 * k], Neck: [0, 1, 0.05] });
const LANDP = (k) => ({ ...CROUCH(k), LeftArm: [0.55, -0.75, 0.2], RightArm: [-0.55, -0.75, 0.2], LeftForeArm: [0.25, -0.2, 0.9], RightForeArm: [-0.25, -0.2, 0.9] });
const CHEST = { RightArm: [-0.3, -0.72, 0.62], RightForeArm: [0.28, 0.35, 0.9], RightHand: [0.1, 0.5, 0.85], LeftArm: [0.3, -0.72, 0.62], LeftForeArm: [-0.28, 0.35, 0.9], LeftHand: [-0.1, 0.5, 0.85] };
export const hooks = {}; // remap(char, anim) and carry(char, dt, anim, opts): how held weapons change a pose (arsenal.js)
export const POSES = {
  // name: { dur, loop, frames:[{t, d:{bone:dir}, hy (hip height delta), yaw:{bone:angle}}] }
  aim: { dur: 1, loop: true, frames: [{ t: 0, d: AIM }, { t: 1, d: AIM }] },
  shoot: { dur: 0.22, loop: false, frames: [{ t: 0, d: AIM }, { t: 0.05, d: { ...AIM, RightForeArm: [-0.02, 0.32, 0.95], RightHand: [0, 0.4, 0.92] } }, { t: 0.22, d: AIM }] },
  punch: { dur: 0.42, loop: false, frames: [{ t: 0, d: GUARD }, { t: 0.13, d: { ...GUARD, RightArm: [-0.08, 0.12, 1], RightForeArm: [-0.05, 0.1, 1], RightHand: [0, 0.1, 1] }, yaw: { Spine1: -0.45 } }, { t: 0.42, d: GUARD }] },
  punchL: { dur: 0.42, loop: false, frames: [{ t: 0, d: GUARD }, { t: 0.13, d: { ...GUARD, LeftArm: [0.08, 0.12, 1], LeftForeArm: [0.05, 0.1, 1], LeftHand: [0, 0.1, 1] }, yaw: { Spine1: 0.45 } }, { t: 0.42, d: GUARD }] },
  guard: { dur: 1, loop: true, frames: [{ t: 0, d: GUARD }, { t: 1, d: GUARD }] },
  handsup: { dur: 1.6, loop: true, frames: [{ t: 0, d: sym({ LeftArm: [0.45, 0.89, 0.05], LeftForeArm: [0.1, 0.99, 0.08], LeftHand: [0.05, 1, 0] }) }, { t: 0.8, d: sym({ LeftArm: [0.48, 0.87, 0.05], LeftForeArm: [0.14, 0.98, 0.08], LeftHand: [0.05, 1, 0] }) }, { t: 1.6, d: sym({ LeftArm: [0.45, 0.89, 0.05], LeftForeArm: [0.1, 0.99, 0.08], LeftHand: [0.05, 1, 0] }) }] },
  yell: { dur: 1.2, loop: true, frames: [{ t: 0, d: { RightArm: [-0.3, 0.72, 0.62], RightForeArm: [-0.05, 0.96, 0.25], LeftArm: [0.5, -0.62, 0.45], LeftForeArm: [0.1, 0.55, 0.8], Neck: [0, 0.96, -0.2] } }, { t: 0.6, d: { RightArm: [-0.3, 0.8, 0.5], RightForeArm: [-0.08, 0.99, 0.05], LeftArm: [0.5, -0.62, 0.45], LeftForeArm: [0.1, 0.55, 0.8], Neck: [0, 0.94, -0.3] } }, { t: 1.2, d: { RightArm: [-0.3, 0.72, 0.62], RightForeArm: [-0.05, 0.96, 0.25], LeftArm: [0.5, -0.62, 0.45], LeftForeArm: [0.1, 0.55, 0.8], Neck: [0, 0.96, -0.2] } }] },
  cheer: { dur: 0.9, loop: true, frames: [{ t: 0, d: sym({ LeftArm: [0.55, 0.83, 0.1], LeftForeArm: [0.35, 0.93, 0.1] }) }, { t: 0.45, d: sym({ LeftArm: [0.45, 0.88, 0.15], LeftForeArm: [0.15, 0.98, 0.1] }), hy: 0.06 }, { t: 0.9, d: sym({ LeftArm: [0.55, 0.83, 0.1], LeftForeArm: [0.35, 0.93, 0.1] }) }] },
  phone: { dur: 1, loop: true, frames: [{ t: 0, d: { RightArm: [-0.25, -0.85, 0.45], RightForeArm: [0.32, 0.88, 0.35], RightHand: [0.3, 0.9, -0.1], Neck: [-0.12, 0.99, 0.05] } }, { t: 1, d: { RightArm: [-0.25, -0.85, 0.45], RightForeArm: [0.32, 0.88, 0.35], RightHand: [0.3, 0.9, -0.1], Neck: [-0.12, 0.99, 0.05] } }] },
  photo: { dur: 1, loop: true, frames: [{ t: 0, hy: -0.42, d: { ...sym({ LeftArm: [0.28, -0.5, 0.82], LeftForeArm: [-0.35, 0.72, 0.6] }), LeftUpLeg: [0.12, -0.2, 0.97], LeftLeg: [0, -1, -0.05], RightUpLeg: [-0.12, -0.9, 0.42], RightLeg: [0, -0.12, -0.99], Spine: [0, 0.97, 0.22] } }, { t: 1, hy: -0.42, d: { ...sym({ LeftArm: [0.28, -0.5, 0.82], LeftForeArm: [-0.35, 0.72, 0.6] }), LeftUpLeg: [0.12, -0.2, 0.97], LeftLeg: [0, -1, -0.05], RightUpLeg: [-0.12, -0.9, 0.42], RightLeg: [0, -0.12, -0.99], Spine: [0, 0.97, 0.22] } }] },
  sit: { dur: 1, loop: true, frames: [{ t: 0, hy: -0.46, d: sym({ ...SIT, LeftArm: [0.18, -0.86, 0.48], LeftForeArm: [0.02, -0.3, 0.95] }) }, { t: 1, hy: -0.46, d: sym({ ...SIT, LeftArm: [0.18, -0.86, 0.48], LeftForeArm: [0.02, -0.3, 0.95] }) }] },
  drive: { dur: 1, loop: true, frames: [{ t: 0, hy: -0.44, d: sym({ ...SIT, LeftArm: [0.2, -0.5, 0.84], LeftForeArm: [-0.2, 0.2, 0.96], LeftHand: [-0.25, 0.3, 0.92] }) }, { t: 1, hy: -0.44, d: sym({ ...SIT, LeftArm: [0.2, -0.5, 0.84], LeftForeArm: [-0.2, 0.2, 0.96], LeftHand: [-0.25, 0.3, 0.92] }) }] },
// knocked backward: head snaps back, arms fly up, hips hit first, legs kick up and settle
  fall: { dur: 1, loop: false, frames: [
    { t: 0, d: {} },
    { t: 0.12, hy: -0.03, d: { Hips: [0, 0.96, -0.28], Spine: [0, 0.93, -0.36], Spine2: [0, 0.88, -0.48], Neck: [0, 0.8, -0.6], LeftArm: [0.75, -0.1, 0.65], RightArm: [-0.75, -0.1, 0.65], LeftForeArm: [0.5, 0.5, 0.7], RightForeArm: [-0.5, 0.5, 0.7], LeftUpLeg: [0.1, -0.9, 0.42], LeftLeg: [0.05, -0.95, 0.3] } },
    { t: 0.32, hy: -0.42, d: { Hips: [0, 0.62, -0.78], Spine: [0, 0.68, -0.73], Spine2: [0, 0.75, -0.66], Neck: [0, 0.9, -0.3], LeftArm: [0.85, 0.35, 0.4], RightArm: [-0.85, 0.35, 0.4], LeftForeArm: [0.6, 0.7, 0.4], RightForeArm: [-0.6, 0.7, 0.4], LeftUpLeg: [0.14, -0.25, 0.96], LeftLeg: [0.05, -0.75, 0.66], RightUpLeg: [-0.14, -0.55, 0.83], RightLeg: [-0.05, -0.95, 0.3] } },
    { t: 0.5, abs: 0.15, d: { ...DEAD, Spine: [0, 0.2, -0.98], Spine2: [0, 0.32, -0.95], Neck: [0, 0.6, -0.8], Head: [0, 0.75, -0.65], LeftArm: [0.9, 0.25, -0.35], RightArm: [-0.9, 0.3, -0.3], LeftForeArm: [0.7, 0.6, 0.3], RightForeArm: [-0.7, 0.6, 0.3], LeftUpLeg: [0.18, 0.5, 0.85], LeftLeg: [0.1, -0.2, 0.98], RightUpLeg: [-0.14, 0.32, 0.95], RightLeg: [-0.05, -0.1, 1] } },
    { t: 0.68, abs: 0.17, d: { ...DEAD, Neck: [0.02, 0.22, -0.97], LeftUpLeg: [0.18, 0.16, 0.98], LeftLeg: [0.12, -0.12, 1] } },
    { t: 1, abs: 0.14, d: DEAD }] },
  // shoved from behind: stumble, hands out, flat on the chest
  fallF: { dur: 1, loop: false, frames: [
    { t: 0, d: {} },
    { t: 0.16, hy: -0.08, d: { Hips: [0, 0.92, 0.4], Spine: [0, 0.85, 0.52], Neck: [0, 0.98, 0.1], LeftArm: [0.45, 0.05, 0.9], RightArm: [-0.45, -0.1, 0.9], LeftUpLeg: [0.1, -0.7, 0.7], LeftLeg: [0.05, -0.95, -0.3], RightUpLeg: [-0.1, -0.9, -0.42] } },
    { t: 0.42, abs: 0.42, d: { Hips: [0, 0.4, 0.92], Spine: [0, 0.3, 0.95], Spine2: [0, 0.3, 0.95], Neck: [0, 0.6, 0.8], LeftArm: [0.4, -0.75, 0.55], RightArm: [-0.4, -0.75, 0.55], LeftForeArm: [0.05, -0.75, 0.66], RightForeArm: [-0.05, -0.75, 0.66], LeftUpLeg: [0.1, -0.75, -0.65], RightUpLeg: [-0.1, -0.6, -0.8], LeftLeg: [0.05, -0.2, -0.98], RightLeg: [-0.05, -0.1, -1] } },
    { t: 0.62, abs: 0.15, d: { ...PRONE, Spine2: [0, 0.16, 0.98], Neck: [0, 0.4, 0.9], RightLeg: [-0.05, 0.4, -0.92], LeftLeg: [0.05, 0.25, -0.97] } },
    { t: 1, abs: 0.13, d: PRONE }] },
  getup: { dur: 1.25, loop: false, frames: [
    { t: 0, abs: 0.14, d: DEAD },
    { t: 0.38, abs: 0.17, d: { Hips: [0, 0.5, -0.86], Spine: [0, 0.72, -0.7], Spine1: [0, 0.86, -0.5], Spine2: [0, 0.93, -0.36], Neck: [0, 0.97, 0.15], Head: [0, 1, 0.1], LeftArm: [0.42, -0.78, -0.46], LeftForeArm: [0.25, -0.93, -0.25], RightArm: [-0.42, -0.78, -0.46], RightForeArm: [-0.25, -0.93, -0.25], LeftUpLeg: [0.14, 0.72, 0.68], LeftLeg: [0.05, -0.86, 0.5], LeftFoot: [0.1, -0.25, 0.95], RightUpLeg: [-0.14, 0.45, 0.88], RightLeg: [-0.05, -0.6, 0.8], RightFoot: [-0.1, -0.1, 1] } },
    { t: 0.78, hy: -0.46, d: KNEE }, { t: 1.25, d: {} }] },
  getupF: { dur: 1.2, loop: false, frames: [
    { t: 0, abs: 0.13, d: PRONE },
    { t: 0.34, abs: 0.4, d: { Hips: [0, 0.3, 0.95], Spine: [0, 0.42, 0.9], Spine2: [0, 0.5, 0.86], Neck: [0, 0.7, 0.7], LeftArm: [0.25, -0.96, 0.1], RightArm: [-0.25, -0.96, 0.1], LeftForeArm: [0.03, -1, 0.1], RightForeArm: [-0.03, -1, 0.1], LeftUpLeg: [0.1, -0.92, 0.35], RightUpLeg: [-0.1, -0.9, -0.4], LeftLeg: [0.05, -0.2, -0.98], RightLeg: [-0.05, -0.2, -0.98] } },
    { t: 0.74, hy: -0.46, d: KNEE }, { t: 1.2, d: {} }] },
  dead: { dur: 1, loop: true, frames: [{ t: 0, abs: 0.14, d: DEAD }, { t: 1, abs: 0.14, d: DEAD }] },
  play: { dur: 0.8, loop: true, frames: [{ t: 0, d: { LeftArm: [0.25, -0.38, 0.9], LeftForeArm: [-0.32, 0.3, 0.9], RightArm: [-0.25, -0.38, 0.9], RightForeArm: [0.32, 0.25, 0.9] } }, { t: 0.4, hy: 0.03, d: { LeftArm: [0.25, -0.3, 0.92], LeftForeArm: [-0.32, 0.38, 0.87], RightArm: [-0.25, -0.38, 0.9], RightForeArm: [0.32, 0.3, 0.9] } }, { t: 0.8, d: { LeftArm: [0.25, -0.38, 0.9], LeftForeArm: [-0.32, 0.3, 0.9], RightArm: [-0.25, -0.38, 0.9], RightForeArm: [0.32, 0.25, 0.9] } }] },
  jump: { dur: 0.3, loop: false, frames: [{ t: 0, d: { LeftArm: [0.45, -0.6, 0.55], LeftForeArm: [0.1, 0.3, 0.95], RightArm: [-0.45, -0.7, -0.3], RightForeArm: [-0.1, -0.3, 0.9], LeftUpLeg: [0.08, -0.72, 0.68], LeftLeg: [0, -0.78, -0.62], RightUpLeg: [-0.08, -0.98, -0.1], RightLeg: [0, -0.8, -0.6] } }, { t: 0.3, d: { LeftArm: [0.62, -0.25, 0.5], LeftForeArm: [0.3, 0.4, 0.8], RightArm: [-0.62, -0.35, 0.1], RightForeArm: [-0.3, 0.1, 0.9], LeftUpLeg: [0.08, -0.62, 0.78], LeftLeg: [0, -0.92, -0.38], RightUpLeg: [-0.08, -0.9, 0.35], RightLeg: [0, -0.75, -0.66] } }] },
  land: { dur: 0.3, loop: false, frames: [{ t: 0, hy: -0.05, d: LANDP(0.4) }, { t: 0.09, hy: -0.2, d: LANDP(1) }, { t: 0.3, hy: 0, d: {} }] },
  dribble: { dur: 0.62, loop: true, frames: [{ t: 0, hy: -0.1, d: { ...CROUCH(0.35), RightArm: [-0.34, -0.8, 0.5], RightForeArm: [-0.1, 0.05, 1], RightHand: [0, -0.1, 1], LeftArm: [0.42, -0.82, 0.38], LeftForeArm: [-0.05, 0.1, 0.98] } }, { t: 0.31, hy: -0.13, d: { ...CROUCH(0.42), RightArm: [-0.32, -0.92, 0.24], RightForeArm: [-0.1, -0.55, 0.84], RightHand: [0, -0.75, 0.66], LeftArm: [0.42, -0.82, 0.38], LeftForeArm: [-0.05, 0.05, 0.98] } }, { t: 0.62, hy: -0.1, d: { ...CROUCH(0.35), RightArm: [-0.34, -0.8, 0.5], RightForeArm: [-0.1, 0.05, 1], RightHand: [0, -0.1, 1], LeftArm: [0.42, -0.82, 0.38], LeftForeArm: [-0.05, 0.1, 0.98] } }] },
  dribwalk: { dur: 0.62, loop: true, frames: [{ t: 0, hy: -0.1, d: { ...CROUCH(0.35), RightArm: [-0.34, -0.8, 0.5], RightForeArm: [-0.1, 0.05, 1], RightHand: [0, -0.1, 1], LeftArm: [0.42, -0.82, 0.38], LeftForeArm: [-0.05, 0.1, 0.98] } }, { t: 0.31, hy: -0.13, d: { ...CROUCH(0.42), RightArm: [-0.32, -0.92, 0.24], RightForeArm: [-0.1, -0.55, 0.84], RightHand: [0, -0.75, 0.66], LeftArm: [0.42, -0.82, 0.38], LeftForeArm: [-0.05, 0.05, 0.98] } }, { t: 0.62, hy: -0.1, d: { ...CROUCH(0.35), RightArm: [-0.34, -0.8, 0.5], RightForeArm: [-0.1, 0.05, 1], RightHand: [0, -0.1, 1], LeftArm: [0.42, -0.82, 0.38], LeftForeArm: [-0.05, 0.1, 0.98] } }] },
  holdball: { dur: 1, loop: true, frames: [{ t: 0, hy: -0.08, d: { ...CROUCH(0.3), ...CHEST } }, { t: 1, hy: -0.08, d: { ...CROUCH(0.3), ...CHEST } }] },
  // ---- arrests, stick-ups and standing about
  kneel: { dur: 1.5, once: 1, frames: (() => { const up = sym({ LeftArm: [0.45, 0.89, 0.05], LeftForeArm: [0.1, 0.99, 0.08], LeftHand: [0.05, 1, 0] }), head = sym({ LeftArm: [0.9, 0.35, -0.1], LeftForeArm: [-0.75, 0.55, -0.4], LeftHand: [-0.8, 0.1, -0.5] }), legs = sym({ LeftUpLeg: [0.14, -0.98, 0.12], LeftLeg: [0.03, -0.12, -0.99], LeftFoot: [0, -0.5, -0.86] }); return [{ t: 0, d: up }, { t: 0.45, hy: -0.3, d: { ...up, LeftUpLeg: [0.15, -0.4, 0.92], LeftLeg: [0.03, -0.95, -0.3], RightUpLeg: [-0.12, -0.98, -0.1], RightLeg: [-0.03, -0.6, -0.8], RightFoot: [0, -0.8, -0.5] } }, { t: 0.85, hy: -0.47, d: { ...up, ...legs } }, { t: 1.5, hy: -0.47, d: { ...head, ...legs, Neck: [0, 0.93, 0.35] } }]; })() },
  cuff: { dur: 1.1, frames: [0, 0.35, 0.7, 1.1].map((t, i) => ({ t, hy: -0.14, d: { ...CROUCH(0.6), Spine: [0, 0.82, 0.57], Neck: [0, 0.88, 0.47], ...sym({ LeftArm: [0.16, -0.62, 0.77], LeftForeArm: [i % 3 ? -0.3 : -0.12, i % 3 ? 0.1 : -0.12, 0.95] }) } })) },
  grab: { dur: 1, upper: 1, frames: [0, 1].map((t) => ({ t, d: { ...sym({ LeftArm: [0.16, -0.35, 0.92], LeftForeArm: [-0.12, 0.05, 0.99], LeftHand: [-0.2, 0, 0.98] }), Spine: [0, 0.96, 0.28] } })) },
  winded: { dur: 1.5, frames: [0, 0.75, 1.5].map((t, i) => ({ t, hy: i === 1 ? -0.17 : -0.2, d: { ...CROUCH(0.55), Hips: [0, 0.93, 0.36], Spine: [0, i === 1 ? 0.75 : 0.66, 0.7], Spine2: [0, i === 1 ? 0.72 : 0.6, 0.74], Neck: [0, i === 1 ? 0.85 : 0.65, 0.65], ...sym({ LeftArm: [0.3, -0.9, 0.3], LeftForeArm: [-0.12, -0.98, 0.12] }) } })) },
  draw: { dur: 0.42, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.13, d: { RightArm: [-0.4, -0.75, -0.5], RightForeArm: [0.1, -0.7, 0.5] } }, { t: 0.28, d: { RightArm: [-0.2, -0.62, 0.72], RightForeArm: [0.05, 0.35, 0.93], LeftArm: [0.25, -0.75, 0.6], LeftForeArm: [-0.4, 0.2, 0.88] } }, { t: 0.42, d: {} }] },
  // ---- in and out of cars
  steer: (() => { const S = sym(SIT), mid = { ...S, ...sym({ LeftArm: [0.2, -0.5, 0.84], LeftForeArm: [-0.2, 0.2, 0.96], LeftHand: [-0.25, 0.3, 0.92] }) }, over = { LeftArm: [0.02, -0.28, 0.96], LeftForeArm: [-0.5, 0.45, 0.74], LeftHand: [-0.7, 0.2, 0.68] }, under = { LeftArm: [0.24, -0.78, 0.58], LeftForeArm: [-0.12, 0.12, 0.98], LeftHand: [-0.2, 0.3, 0.92] }, R = (o) => Object.fromEntries(Object.entries(o).map(([k, d]) => [k.replace('Left', 'Right'), [-d[0], d[1], d[2]]]));
    return { dur: 1, frames: [{ t: 0, hy: -0.44, d: { ...mid, ...R(over), ...under } }, { t: 0.5, hy: -0.44, d: mid }, { t: 1, hy: -0.44, d: { ...mid, ...over, ...R(under) } }] }; })(),
  horn: { dur: 1, frames: [0, 1].map((t) => ({ t, hy: -0.44, d: { ...sym(SIT), LeftArm: [0.2, -0.5, 0.84], LeftForeArm: [-0.2, 0.2, 0.96], RightArm: [-0.05, -0.36, 0.93], RightForeArm: [0.3, 0.02, 0.95], RightHand: [0.2, 0.6, 0.77], Spine: [0, 0.98, 0.16] } })) },
  driveby: { dur: 1, frames: [0, 1].map((t) => ({ t, hy: -0.44, d: { ...sym(SIT), LeftArm: [0.2, -0.5, 0.84], LeftForeArm: [-0.2, 0.2, 0.96], RightArm: [-0.04, 0.05, 1], RightForeArm: [-0.02, 0.06, 1], RightHand: [0, 0.05, 1] } })) },
  opendoor: { dur: 0.5, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.16, d: { RightArm: [-0.05, -0.62, 0.78], RightForeArm: [0.1, 0.1, 0.99], Spine: [0, 0.97, 0.22] } }, { t: 0.4, d: { RightArm: [-0.45, -0.75, 0.2], RightForeArm: [-0.35, 0.1, 0.93], Spine: [0, 1, -0.05] }, yaw: { Spine1: 0.3 } }, { t: 0.5, d: { RightArm: [-0.45, -0.75, 0.2], RightForeArm: [-0.35, 0.1, 0.93] }, yaw: { Spine1: 0.3 } }] },
  yank: { dur: 0.85, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.2, d: { ...sym({ LeftArm: [0.1, -0.35, 0.94], LeftForeArm: [0, 0, 1], LeftHand: [0, 0, 1] }), Spine: [0, 0.82, 0.57], Neck: [0, 0.97, 0.2] } }, { t: 0.34, d: { ...sym({ LeftArm: [0.1, -0.35, 0.94], LeftForeArm: [0, 0, 1] }), Spine: [0, 0.82, 0.57], Neck: [0, 0.97, 0.2] } }, { t: 0.52, d: { LeftArm: [0.65, -0.6, -0.3], LeftForeArm: [0.55, 0, 0.8], RightArm: [-0.2, -0.5, 0.8], RightForeArm: [0.8, 0.1, 0.55], Spine: [0, 0.97, -0.22] }, yaw: { Spine1: 0.8 } }, { t: 0.85, d: {} }] },
  smash: { dur: 0.7, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.18, d: { RightArm: [-0.8, 0.1, -0.35], RightForeArm: [0.5, 0.3, 0.8], Neck: [0.3, 0.95, 0] }, yaw: { Spine1: 0.45 } }, { t: 0.3, d: { RightArm: [-0.25, -0.05, 0.97], RightForeArm: [0.95, 0.15, -0.25], Neck: [0.35, 0.93, -0.1], Spine: [0, 0.97, 0.22] }, yaw: { Spine1: -0.45 } }, { t: 0.7, d: {} }] },
  tinker: { dur: 0.9, upper: 1, frames: [{ t: 0, d: { ...sym({ LeftArm: [0.12, -0.7, 0.7], LeftForeArm: [-0.1, -0.1, 1] }), Spine: [0, 0.8, 0.6], Neck: [0, 0.9, 0.42] } }, { t: 0.3, d: { LeftArm: [0.12, -0.66, 0.74], LeftForeArm: [-0.2, 0, 0.98], RightArm: [-0.14, -0.74, 0.66], RightForeArm: [0.05, -0.2, 0.98], Spine: [0, 0.8, 0.6], Neck: [0.08, 0.9, 0.42] } }, { t: 0.6, d: { LeftArm: [0.14, -0.74, 0.66], LeftForeArm: [-0.05, -0.18, 0.98], RightArm: [-0.12, -0.66, 0.74], RightForeArm: [0.2, 0.02, 0.98], Spine: [0, 0.8, 0.6], Neck: [-0.05, 0.9, 0.42] } }, { t: 0.9, d: { ...sym({ LeftArm: [0.12, -0.7, 0.7], LeftForeArm: [-0.1, -0.1, 1] }), Spine: [0, 0.8, 0.6], Neck: [0, 0.9, 0.42] } }] },
  climbout: { dur: 0.6, once: 1, frames: [{ t: 0, hy: -0.4, d: { ...CROUCH(1.25), Spine: [0, 0.82, 0.57], RightArm: [-0.5, -0.75, -0.3], RightForeArm: [-0.2, -0.6, 0.5], LeftArm: [0.6, -0.4, 0.4], LeftForeArm: [0.2, 0.3, 0.9] } }, { t: 0.22, hy: -0.26, d: { ...CROUCH(0.85), LeftUpLeg: [0.14, -0.75, 0.66], LeftLeg: [0, -0.98, 0.1], Spine: [0, 0.86, 0.5], RightArm: [-0.55, -0.75, -0.2], RightForeArm: [-0.2, -0.5, 0.6] } }, { t: 0.6, d: {} }] },
  // ---- thrown, falling, dodging
  flail: { dur: 0.6, frames: [{ t: 0, d: { LeftArm: [0.8, 0.45, 0.35], LeftForeArm: [0.5, 0.8, 0.2], RightArm: [-0.85, 0.05, -0.45], RightForeArm: [-0.6, 0.6, 0.5], LeftUpLeg: [0.2, -0.55, 0.8], LeftLeg: [0.05, -0.9, -0.4], RightUpLeg: [-0.25, -0.95, -0.25], RightLeg: [-0.1, -0.7, -0.7], Neck: [0.1, 0.92, 0.35] } }, { t: 0.3, d: { LeftArm: [0.85, 0, -0.5], LeftForeArm: [0.6, 0.55, 0.55], RightArm: [-0.8, 0.5, 0.3], RightForeArm: [-0.5, 0.85, 0.1], LeftUpLeg: [0.25, -0.95, -0.2], LeftLeg: [0.1, -0.7, -0.7], RightUpLeg: [-0.2, -0.5, 0.85], RightLeg: [-0.05, -0.9, -0.4], Neck: [-0.1, 0.92, 0.3] } }, { t: 0.6, d: { LeftArm: [0.8, 0.45, 0.35], LeftForeArm: [0.5, 0.8, 0.2], RightArm: [-0.85, 0.05, -0.45], RightForeArm: [-0.6, 0.6, 0.5], LeftUpLeg: [0.2, -0.55, 0.8], LeftLeg: [0.05, -0.9, -0.4], RightUpLeg: [-0.25, -0.95, -0.25], RightLeg: [-0.1, -0.7, -0.7], Neck: [0.1, 0.92, 0.35] } }] },
  dive: { dur: 0.85, once: 1, frames: [{ t: 0, d: {} }, { t: 0.1, hy: -0.2, d: { ...CROUCH(0.8), Spine: [0, 0.8, 0.6], ...sym({ LeftArm: [0.35, -0.7, -0.6], LeftForeArm: [0.1, -0.6, 0.2] }) } }, { t: 0.3, abs: 0.7, d: { Hips: [0, 0.35, 0.94], Spine: [0, 0.35, 0.94], Spine1: [0, 0.38, 0.92], Spine2: [0, 0.4, 0.92], Neck: [0, 0.7, 0.7], ...sym({ LeftArm: [0.3, 0.3, 0.95], LeftForeArm: [0.1, 0.1, 1], LeftUpLeg: [0.12, -0.35, -0.93], LeftLeg: [0.05, -0.25, -0.97] }) } }, { t: 0.55, abs: 0.24, d: { ...PRONE, Spine2: [0, 0.2, 0.98], Neck: [0, 0.45, 0.88], ...sym({ LeftArm: [0.45, -0.25, 0.85], LeftForeArm: [-0.1, -0.3, 0.95] }), LeftLeg: [0.05, 0.5, -0.86], RightLeg: [-0.05, 0.3, -0.95] } }, { t: 0.85, abs: 0.13, d: PRONE }] },
  startle: { dur: 0.7, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.1, d: { ...sym({ LeftArm: [0.55, -0.1, 0.8], LeftForeArm: [0.1, 0.85, 0.5], LeftHand: [0.1, 0.95, 0.2] }), Spine: [0, 0.98, -0.18], Neck: [0, 0.98, -0.15] } }, { t: 0.4, d: { ...sym({ LeftArm: [0.5, -0.35, 0.75], LeftForeArm: [0.1, 0.7, 0.7], LeftHand: [0.1, 0.95, 0.3] }), Spine: [0, 0.98, 0.15] } }, { t: 0.7, d: {} }] },
  crumple: { dur: 1.35, once: 1, frames: [{ t: 0, d: {} }, { t: 0.14, hy: -0.08, d: { ...CROUCH(0.4), Spine: [0, 0.9, 0.42], ...sym({ LeftArm: [0.42, -0.8, 0.4], LeftForeArm: [-0.75, -0.05, 0.6] }), Neck: [0, 0.8, 0.6] } }, { t: 0.48, hy: -0.5, d: { Hips: [0, 0.96, 0.25], Spine: [0, 0.85, 0.52], Spine2: [0, 0.8, 0.6], Neck: [0, 0.6, 0.8], ...sym({ LeftArm: [0.35, -0.9, 0.2], LeftForeArm: [-0.5, -0.5, 0.65], LeftUpLeg: [0.14, -0.93, 0.33], LeftLeg: [0.03, -0.1, -0.99], LeftFoot: [0, -0.4, -0.9] }) } }, { t: 0.68, hy: -0.52, d: { Hips: [0, 0.9, 0.42], Spine: [0, 0.7, 0.7], Spine2: [0, 0.62, 0.78], Neck: [0, 0.35, 0.94], ...sym({ LeftArm: [0.4, -0.95, 0.1], LeftForeArm: [0.1, -0.95, 0.25], LeftUpLeg: [0.14, -0.9, 0.4], LeftLeg: [0.03, -0.1, -0.99], LeftFoot: [0, -0.4, -0.9] }) } }, { t: 1.02, abs: 0.2, d: { ...PRONE, Hips: [0.1, 0.12, 0.98], Spine2: [0.1, 0.1, 0.98] } }, { t: 1.35, abs: 0.13, d: PRONE }] },
  writhe: { dur: 1.8, frames: [{ t: 0, abs: 0.15, d: { ...DEAD, Neck: [0.15, 0.4, -0.9], LeftUpLeg: [0.25, 0.75, 0.6], LeftLeg: [0.1, -0.75, 0.65], LeftFoot: [0.1, 0.1, 1], RightArm: [-0.4, 0.25, 0.85], RightForeArm: [0.6, 0.3, 0.75], LeftArm: [0.35, 0.3, 0.88], LeftForeArm: [-0.4, 0.35, 0.85] } }, { t: 0.9, abs: 0.15, d: { ...DEAD, Hips: [0.12, 0.04, -0.99], Neck: [-0.2, 0.55, -0.8], LeftUpLeg: [0.1, 0.92, 0.38], LeftLeg: [0.05, -0.6, 0.8], LeftFoot: [0.1, 0.2, 1], RightUpLeg: [-0.15, 0.2, 0.97], RightLeg: [-0.05, -0.15, 0.98], RightArm: [-0.35, 0.4, 0.85], RightForeArm: [0.65, 0.4, 0.65], LeftArm: [0.3, 0.45, 0.85], LeftForeArm: [-0.45, 0.45, 0.78] } }, { t: 1.8, abs: 0.15, d: { ...DEAD, Neck: [0.15, 0.4, -0.9], LeftUpLeg: [0.25, 0.75, 0.6], LeftLeg: [0.1, -0.75, 0.65], LeftFoot: [0.1, 0.1, 1], RightArm: [-0.4, 0.25, 0.85], RightForeArm: [0.6, 0.3, 0.75], LeftArm: [0.35, 0.3, 0.88], LeftForeArm: [-0.4, 0.35, 0.85] } }] },
  writheF: { dur: 1.7, frames: [{ t: 0, abs: 0.14, d: { ...PRONE, ...sym({ LeftArm: [0.55, -0.1, 0.4], LeftForeArm: [-0.2, -0.1, 0.95] }), Neck: [0, 0.35, 0.94] } }, { t: 0.85, abs: 0.17, d: { ...PRONE, Spine: [0, 0.14, 0.99], Spine1: [0, 0.24, 0.97], Spine2: [0, 0.34, 0.94], Neck: [0.1, 0.2, 0.97], ...sym({ LeftArm: [0.55, -0.55, 0.45], LeftForeArm: [-0.15, -0.4, 0.9] }), LeftUpLeg: [0.45, -0.05, -0.85], LeftLeg: [0.05, 0, -1] } }, { t: 1.7, abs: 0.14, d: { ...PRONE, ...sym({ LeftArm: [0.55, -0.1, 0.4], LeftForeArm: [-0.2, -0.1, 0.95] }), Neck: [0, 0.35, 0.94] } }] },
  // ---- being friendly: wind up, meet in the middle, follow through
  highfive: { dur: 1.3, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.3, d: { RightArm: [-0.45, 0.62, -0.1], RightForeArm: [-0.12, 0.95, -0.3], RightHand: [0, 0.9, -0.35], Spine: [0, 1, -0.05] }, yaw: { Spine1: 0.28 } }, { t: 0.46, d: { RightArm: [0.34, 0.42, 0.84], RightForeArm: [0.36, 0.78, 0.5], RightHand: [0.05, 0.97, 0.2], Spine: [0, 0.99, 0.1] }, yaw: { Spine1: -0.22 } }, { t: 0.54, d: { RightArm: [0.34, 0.42, 0.84], RightForeArm: [0.36, 0.78, 0.5], RightHand: [0.05, 0.97, 0.2], Spine: [0, 0.99, 0.1] }, yaw: { Spine1: -0.22 } }, { t: 0.8, d: { RightArm: [-0.2, -0.45, 0.8], RightForeArm: [0.1, 0.2, 0.97], RightHand: [0, 0.2, 0.9] }, yaw: { Spine1: -0.3 } }, { t: 1.3, d: {} }] },
  leftHanging: { dur: 1.7, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.3, d: { RightArm: [-0.3, 0.6, 0.6], RightForeArm: [-0.02, 0.95, 0.3], RightHand: [0, 1, 0.1] } }, { t: 1.0, d: { RightArm: [-0.3, 0.55, 0.62], RightForeArm: [-0.02, 0.95, 0.32], RightHand: [0, 1, 0.1], Neck: [0.1, 0.97, 0.1] } }, { t: 1.35, d: { RightArm: [-0.55, 0.1, 0.1], RightForeArm: [0.6, 0.75, -0.3], RightHand: [0.6, 0.6, -0.3], Neck: [0.05, 0.94, 0.3] } }, { t: 1.7, d: {} }] },
  calm: { dur: 1.2, upper: 1, frames: [{ t: 0, d: sym({ LeftArm: [0.28, -0.55, 0.75], LeftForeArm: [0.02, 0.35, 0.92], LeftHand: [0.05, 0.95, 0.25] }) }, { t: 0.6, d: { ...sym({ LeftArm: [0.28, -0.66, 0.68], LeftForeArm: [0.05, 0.1, 0.98], LeftHand: [0.05, 0.85, 0.45] }), Neck: [0, 0.98, 0.14] } }, { t: 1.2, d: sym({ LeftArm: [0.28, -0.55, 0.75], LeftForeArm: [0.02, 0.35, 0.92], LeftHand: [0.05, 0.95, 0.25] }) }] },
  point: { dur: 1.5, upper: 1, frames: [{ t: 0, d: { RightArm: [-0.12, -0.12, 0.98], RightForeArm: [0.02, 0.12, 0.99], RightHand: [0, 0, 1], LeftArm: [0.5, -0.85, -0.1], LeftForeArm: [0.15, -0.6, 0.6], Spine: [0, 0.96, 0.26] } }, { t: 0.35, d: { RightArm: [-0.14, -0.28, 0.92], RightForeArm: [0.02, 0.5, 0.86], RightHand: [0, 0.2, 0.98], LeftArm: [0.55, -0.8, -0.1], LeftForeArm: [0.2, -0.5, 0.7], Spine: [0, 0.98, 0.16] } }, { t: 0.7, d: { RightArm: [-0.12, -0.08, 0.98], RightForeArm: [0.02, 0.1, 0.99], RightHand: [0, 0, 1], LeftArm: [0.6, -0.55, 0.2], LeftForeArm: [0.45, 0.2, 0.85], Spine: [0, 0.95, 0.3] } }, { t: 1.5, d: { RightArm: [-0.12, -0.12, 0.98], RightForeArm: [0.02, 0.12, 0.99], RightHand: [0, 0, 1], LeftArm: [0.5, -0.85, -0.1], LeftForeArm: [0.15, -0.6, 0.6], Spine: [0, 0.96, 0.26] } }] },
  // ---- getting hit. The arms and back react, the legs keep stepping, and jolt() adds the snap of the blow
  hook: { dur: 0.46, upper: 1, once: 1, frames: [{ t: 0, d: GUARD }, { t: 0.08, d: { ...GUARD, RightArm: [-0.8, -0.15, -0.1], RightForeArm: [-0.35, 0.3, 0.88] }, yaw: { Spine1: 0.3 } }, { t: 0.17, d: { ...GUARD, RightArm: [-0.35, 0.05, 0.95], RightForeArm: [0.85, 0.12, 0.5], RightHand: [0.95, 0.1, 0.3] }, yaw: { Spine1: -0.6 } }, { t: 0.46, d: GUARD }] },
  uppercut: { dur: 0.55, upper: 1, once: 1, frames: [{ t: 0, d: GUARD }, { t: 0.09, d: { ...GUARD, Spine: [0, 0.92, 0.38], RightArm: [-0.3, -0.92, -0.2], RightForeArm: [0, -0.1, 1] }, yaw: { Spine1: 0.35 } }, { t: 0.19, d: { ...GUARD, Spine: [0, 1, -0.08], RightArm: [-0.12, 0.3, 0.95], RightForeArm: [0.08, 0.97, 0.22], RightHand: [0.05, 0.98, 0.1] }, yaw: { Spine1: -0.5 } }, { t: 0.55, d: GUARD }] },
  push: { dur: 0.6, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.12, d: { ...CHEST, Spine: [0, 1, -0.06] } }, { t: 0.22, d: { ...sym({ LeftArm: [0.16, 0, 1], LeftForeArm: [0.04, 0.08, 1], LeftHand: [0.1, 0.75, 0.6] }), Spine: [0, 0.93, 0.36] } }, { t: 0.34, d: { ...sym({ LeftArm: [0.18, -0.05, 1], LeftForeArm: [0.04, 0.05, 1], LeftHand: [0.1, 0.7, 0.65] }), Spine: [0, 0.95, 0.3] } }, { t: 0.6, d: {} }] },
  barge: { dur: 0.5, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.1, d: { LeftArm: [0.3, -0.25, 0.9], LeftForeArm: [-0.3, 0.2, 0.95], LeftHand: [0, 0.75, 0.6], RightArm: [-0.4, -0.8, -0.3], RightForeArm: [-0.1, -0.1, 1], Spine: [0, 0.95, 0.3] }, yaw: { Spine1: -0.25 } }, { t: 0.22, d: { LeftArm: [0.65, 0, 0.75], LeftForeArm: [0.45, 0.05, 0.9], LeftHand: [0.3, 0.7, 0.6], RightArm: [-0.4, -0.8, -0.3], RightForeArm: [-0.1, -0.1, 1], Spine: [0, 0.95, 0.3] }, yaw: { Spine1: 0.15 } }, { t: 0.5, d: {} }] },
  reel: { dur: 0.8, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.1, d: { Spine: [0, 0.95, -0.3], Spine2: [0, 0.93, -0.36], Neck: [0, 0.85, -0.5], ...sym({ LeftArm: [0.6, -0.2, 0.75], LeftForeArm: [0.35, 0.35, 0.87] }) } }, { t: 0.34, d: { Spine: [0, 0.99, 0.1], LeftArm: [0.75, -0.35, -0.3], LeftForeArm: [0.5, 0.15, 0.85], RightArm: [-0.75, -0.1, 0.45], RightForeArm: [-0.5, 0.5, 0.7] } }, { t: 0.8, d: {} }] },
  reelF: { dur: 0.8, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.1, d: { Spine: [0, 0.97, 0.22], Neck: [0, 0.9, -0.4], ...sym({ LeftArm: [0.7, -0.4, -0.6], LeftForeArm: [0.5, -0.1, -0.5] }) } }, { t: 0.34, d: { Spine: [0, 0.85, 0.52], Neck: [0, 0.99, 0.12], LeftArm: [0.5, -0.45, 0.75], LeftForeArm: [0.2, -0.05, 1], RightArm: [-0.65, -0.15, 0.7], RightForeArm: [-0.4, 0.2, 0.9] } }, { t: 0.8, d: {} }] },
  hitface: { dur: 0.8, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.09, d: { Neck: [0.45, 0.85, -0.15], Head: [0.4, 0.9, -0.1], Spine: [0.12, 0.98, -0.12], LeftArm: [0.65, -0.55, -0.2], LeftForeArm: [0.4, -0.1, 0.85] }, yaw: { Spine1: 0.4 } }, { t: 0.32, d: { Neck: [0.18, 0.95, 0.25], Spine: [0, 0.97, 0.22], RightArm: [-0.32, -0.45, 0.84], RightForeArm: [0.45, 0.88, -0.12], RightHand: [0.3, 0.9, -0.3], LeftArm: [0.45, -0.7, 0.5], LeftForeArm: [0, 0.3, 0.95] }, yaw: { Spine1: 0.15 } }, { t: 0.8, d: {} }] },
  hitgut: { dur: 0.85, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.12, d: { Spine: [0, 0.8, 0.6], Spine2: [0, 0.72, 0.7], Neck: [0, 0.92, 0.38], ...sym({ LeftArm: [0.4, -0.75, 0.5], LeftForeArm: [-0.55, -0.25, 0.8] }) } }, { t: 0.42, d: { Spine: [0, 0.84, 0.54], Spine2: [0, 0.76, 0.65], Neck: [0, 0.85, 0.52], ...sym({ LeftArm: [0.42, -0.85, 0.3], LeftForeArm: [-0.82, -0.05, 0.55] }) } }, { t: 0.85, d: {} }] },
  hitarm: { dur: 0.7, upper: 1, once: 1, frames: [{ t: 0, d: {} }, { t: 0.08, d: { LeftArm: [0.55, -0.6, -0.55], LeftForeArm: [0.4, -0.5, 0.6], Neck: [-0.2, 0.96, 0] }, yaw: { Spine1: -0.5 } }, { t: 0.3, d: { LeftArm: [0.3, -0.9, 0.3], LeftForeArm: [-0.3, -0.3, 0.9], RightArm: [-0.05, -0.55, 0.83], RightForeArm: [0.95, 0.25, 0.1], Spine: [0, 0.96, 0.25] }, yaw: { Spine1: -0.2 } }, { t: 0.7, d: {} }] },
  // jump shot, scrubbed by the shot meter: gather, dip, rise to the set point
  windup: { dur: 1, loop: false, frames: [{ t: 0, hy: -0.08, d: { ...CROUCH(0.3), ...CHEST } }, { t: 0.4, hy: -0.27, d: { ...CROUCH(1), RightArm: [-0.24, -0.5, 0.8], RightForeArm: [0.12, 0.72, 0.62], LeftArm: [0.26, -0.5, 0.8], LeftForeArm: [-0.12, 0.72, 0.62], Neck: [0, 0.97, 0.05] } }, { t: 1, hy: 0.02, d: { RightArm: [-0.16, 0.42, 0.9], RightForeArm: [0.08, 0.93, -0.28], RightHand: [0, 0.6, -0.75], LeftArm: [0.36, 0.38, 0.85], LeftForeArm: [-0.2, 0.96, 0.1], LeftHand: [-0.3, 0.95, 0], Neck: [0, 0.94, -0.12], Spine2: [0, 0.99, -0.06] } }] },
  release: { dur: 0.9, loop: false, frames: [{ t: 0, hy: 0.02, d: { RightArm: [-0.16, 0.42, 0.9], RightForeArm: [0.08, 0.93, -0.28], RightHand: [0, 0.6, -0.75], LeftArm: [0.36, 0.38, 0.85], LeftForeArm: [-0.2, 0.96, 0.1], Neck: [0, 0.94, -0.12] } }, { t: 0.14, hy: 0.04, d: { RightArm: [-0.1, 0.8, 0.6], RightForeArm: [0.02, 0.93, 0.36], RightHand: [0, -0.3, 0.95], LeftArm: [0.4, 0.5, 0.76], LeftForeArm: [0.02, 0.98, 0.2], Neck: [0, 0.94, -0.1], LeftFoot: [0, -0.8, 0.5], RightFoot: [0, -0.8, 0.5] } }, { t: 0.6, hy: 0.0, d: { RightArm: [-0.1, 0.78, 0.62], RightForeArm: [0.02, 0.9, 0.42], RightHand: [0, -0.75, 0.6], LeftArm: [0.45, -0.1, 0.85], LeftForeArm: [0, 0.8, 0.55], Neck: [0, 0.95, -0.08] } }, { t: 0.9, hy: -0.04, d: { ...CROUCH(0.2), RightArm: [-0.3, -0.5, 0.75], RightForeArm: [0, 0.5, 0.85], LeftArm: [0.35, -0.75, 0.5], LeftForeArm: [0, 0.2, 0.95] } }] },
  pass: { dur: 0.5, loop: false, frames: [{ t: 0, hy: -0.06, d: { ...CROUCH(0.25), ...CHEST } }, { t: 0.16, d: sym({ LeftArm: [0.16, -0.08, 1], LeftForeArm: [0.02, 0.02, 1], LeftHand: [0.2, -0.2, 0.9] }) }, { t: 0.5, d: sym({ LeftArm: [0.25, -0.6, 0.6], LeftForeArm: [0, 0.3, 0.9] }) }] },
  groan: { dur: 1.6, loop: true, frames: [{ t: 0, hy: -0.02, d: { ...sym({ LeftArm: [0.62, 0.35, 0.3], LeftForeArm: [-0.62, 0.72, -0.05], LeftHand: [-0.9, 0.1, -0.2] }), Neck: [0, 0.96, 0.2] } }, { t: 0.8, hy: -0.05, d: { ...sym({ LeftArm: [0.6, 0.3, 0.38], LeftForeArm: [-0.62, 0.74, -0.02], LeftHand: [-0.9, 0.1, -0.2] }), Neck: [0.08, 0.95, 0.28], Spine: [0, 0.98, 0.16] } }, { t: 1.6, hy: -0.02, d: { ...sym({ LeftArm: [0.62, 0.35, 0.3], LeftForeArm: [-0.62, 0.72, -0.05], LeftHand: [-0.9, 0.1, -0.2] }), Neck: [0, 0.96, 0.2] } }] },
  clap: { dur: 0.42, loop: true, frames: [{ t: 0, d: sym({ LeftArm: [0.34, -0.62, 0.68], LeftForeArm: [-0.05, 0.42, 0.9], LeftHand: [0, 0.5, 0.86] }) }, { t: 0.21, d: sym({ LeftArm: [0.22, -0.62, 0.72], LeftForeArm: [-0.42, 0.45, 0.8], LeftHand: [-0.3, 0.6, 0.76] }) }, { t: 0.42, d: sym({ LeftArm: [0.34, -0.62, 0.68], LeftForeArm: [-0.05, 0.42, 0.9], LeftHand: [0, 0.5, 0.86] }) }] },
  fistpump: { dur: 0.9, loop: false, frames: [{ t: 0, d: { RightArm: [-0.3, -0.4, 0.8], RightForeArm: [0, 0.95, 0.3] } }, { t: 0.18, hy: -0.05, d: { ...CROUCH(0.2), RightArm: [-0.3, -0.85, 0.1], RightForeArm: [0, 0.6, 0.8], Neck: [0, 0.97, 0.15] } }, { t: 0.4, d: { RightArm: [-0.3, -0.3, 0.85], RightForeArm: [0, 0.97, 0.2] } }, { t: 0.6, hy: -0.04, d: { RightArm: [-0.3, -0.85, 0.1], RightForeArm: [0, 0.6, 0.8] } }, { t: 0.9, d: {} }] },
  eat: { dur: 1.1, loop: true, frames: [{ t: 0, d: { RightArm: [-0.12, -0.72, 0.62], RightForeArm: [0.62, 0.42, 0.66], LeftArm: [0.12, -0.72, 0.62], LeftForeArm: [-0.62, 0.42, 0.66] } }, { t: 0.42, d: { RightArm: [-0.2, -0.3, 0.93], RightForeArm: [0.66, 0.72, -0.2], LeftArm: [0.2, -0.32, 0.93], LeftForeArm: [-0.66, 0.7, -0.18], Neck: [0, 0.95, 0.3] } }, { t: 0.66, d: { RightArm: [-0.2, -0.3, 0.93], RightForeArm: [0.66, 0.7, -0.14], LeftArm: [0.2, -0.32, 0.93], LeftForeArm: [-0.66, 0.68, -0.12], Neck: [0, 0.97, 0.18] } }, { t: 1.1, d: { RightArm: [-0.12, -0.72, 0.62], RightForeArm: [0.62, 0.42, 0.66], LeftArm: [0.12, -0.72, 0.62], LeftForeArm: [-0.62, 0.42, 0.66] } }] },
  hail: { dur: 1, loop: true, frames: [{ t: 0, d: { RightArm: [-0.4, 0.86, 0.25], RightForeArm: [-0.35, 0.93, 0.1], RightHand: [-0.4, 0.9, 0] } }, { t: 0.5, d: { RightArm: [-0.32, 0.9, 0.25], RightForeArm: [0.12, 0.98, 0.1], RightHand: [0.25, 0.95, 0] } }, { t: 1, d: { RightArm: [-0.4, 0.86, 0.25], RightForeArm: [-0.35, 0.93, 0.1], RightHand: [-0.4, 0.9, 0] } }] },
  reload: { dur: 1.5, loop: false, frames: (() => { const R1 = { RightArm: [-0.22, -0.82, 0.5], RightForeArm: [0.3, 0.42, 0.85], RightHand: [0.15, 0.75, 0.6] }, belt = { LeftArm: [0.38, -0.92, -0.05], LeftForeArm: [-0.15, -0.72, 0.6], LeftHand: [-0.4, -0.8, 0.3] }, gun = { LeftArm: [0.22, -0.78, 0.55], LeftForeArm: [-0.62, 0.3, 0.72], LeftHand: [-0.55, 0.65, 0.5] }, rack = { LeftArm: [0.3, -0.62, 0.7], LeftForeArm: [-0.66, 0.42, 0.6], LeftHand: [-0.8, 0.3, 0.4] }; return [{ t: 0, d: { ...R1, ...gun } }, { t: 0.3, d: { ...R1, ...belt } }, { t: 0.62, d: { ...R1, ...belt } }, { t: 0.92, d: { ...R1, ...gun } }, { t: 1.08, d: { ...R1, ...gun } }, { t: 1.24, d: { ...R1, ...rack } }, { t: 1.5, d: AIM }]; })() },
  give: { dur: 0.8, loop: false, frames: [{ t: 0, d: {} }, { t: 0.3, d: { RightArm: [-0.12, -0.35, 0.92], RightForeArm: [0.05, 0.1, 1], RightHand: [0, 0.1, 1] } }, { t: 0.5, d: { RightArm: [-0.12, -0.35, 0.92], RightForeArm: [0.05, 0.1, 1], RightHand: [0, 0.1, 1] } }, { t: 0.8, d: {} }] },
  swim: { dur: 1.2, loop: true, frames: [{ t: 0, abs: 0.35, d: { Hips: [0, 0.05, 1], Spine: [0, 0.05, 1], Spine1: [0, 0.1, 1], Spine2: [0, 0.15, 1], Neck: [0, 0.6, 0.8], LeftArm: [0.3, 0, 1], LeftForeArm: [0.2, 0, 1], RightArm: [-0.4, -0.6, -0.6], RightForeArm: [-0.2, -0.2, -1], LeftUpLeg: [0.1, -0.15, -1], RightUpLeg: [-0.1, 0.05, -1], LeftLeg: [0.05, 0, -1], RightLeg: [-0.05, 0, -1] } }, { t: 0.6, abs: 0.35, d: { Hips: [0, 0.05, 1], Spine: [0, 0.05, 1], Spine1: [0, 0.1, 1], Spine2: [0, 0.15, 1], Neck: [0, 0.6, 0.8], RightArm: [-0.3, 0, 1], RightForeArm: [-0.2, 0, 1], LeftArm: [0.4, -0.6, -0.6], LeftForeArm: [0.2, -0.2, -1], LeftUpLeg: [0.1, 0.05, -1], RightUpLeg: [-0.1, -0.15, -1], LeftLeg: [0.05, 0, -1], RightLeg: [-0.05, 0, -1] } }, { t: 1.2, abs: 0.35, d: { Hips: [0, 0.05, 1], Spine: [0, 0.05, 1], Spine1: [0, 0.1, 1], Spine2: [0, 0.15, 1], Neck: [0, 0.6, 0.8], LeftArm: [0.3, 0, 1], LeftForeArm: [0.2, 0, 1], RightArm: [-0.4, -0.6, -0.6], RightForeArm: [-0.2, -0.2, -1], LeftUpLeg: [0.1, -0.15, -1], RightUpLeg: [-0.1, 0.05, -1], LeftLeg: [0.05, 0, -1], RightLeg: [-0.05, 0, -1] } }] },
};
// ---- crouching, cover and takedowns. feet: where each ankle goes [x, lift, z, heel up], left then right; the legs are worked out from there, so feet stay planted.
export const SNEAK = { reach: 0.36, duty: 0.58, low: -0.35 }; // half a step, share of the cycle on the ground, how far the hips drop
SNEAK.cycle = SNEAK.reach * 2 / SNEAK.duty; // metres per two steps
Object.assign(POSES, (() => {
  const BENT = { Hips: [0, 0.96, 0.27], Spine: [0, 0.91, 0.42], Spine1: [0, 0.88, 0.48], Spine2: [0, 0.89, 0.45], Neck: [0, 0.94, 0.34], Head: [0, 1, 0.06] };
  const HANDS = { LeftArm: [0.34, -0.92, 0.14], LeftForeArm: [-0.1, -0.5, 0.86], LeftHand: [-0.15, -0.6, 0.78], RightArm: [-0.34, -0.92, 0.06], RightForeArm: [0.1, -0.55, 0.83], RightHand: [0.15, -0.65, 0.75] };
  const step = (p) => { const { reach: a, duty: d } = SNEAK; p = (p % 1 + 1) % 1; if (p < d) { const k = p / d, up = Math.max(0, (k - 0.7) / 0.3); return [a - 2 * a * k, up * up * 0.055, up * up * 0.5]; } const q = (p - d) / (1 - d), e = q * q * (3 - 2 * q); return [-a + 2 * a * e, 0.055 * (1 - e) + Math.sin(q * Math.PI) * 0.1, 0.5 * (1 - q) - 0.12 * Math.sin(q * Math.PI)]; };
  const N = 16, walk = Array.from({ length: N + 1 }, (_, i) => { const p = i / N, [lz, ly, lt] = step(p), [rz, ry, rt] = step(p + 0.5), s = Math.cos(p * Math.PI * 2); return { t: p, hy: SNEAK.low + Math.cos(p * Math.PI * 4) * -0.012, feet: [[0.085, ly, lz, lt], [-0.085, ry, rz, rt]], d: { ...BENT, ...HANDS, LeftArm: [0.34, -0.9, 0.12 - s * 0.26], RightArm: [-0.34, -0.9, 0.12 + s * 0.26] }, yaw: { Spine1: s * 0.1 } }; });
  const still = (dur, f) => ({ dur, frames: [f(0), f(1), f(0)].map((k, i) => ({ t: i * dur / 2, ...k })) });
  // gun held up in both hands
  const READY = { RightArm: [-0.3, -0.86, 0.4], RightForeArm: [0.36, 0.72, 0.6], RightHand: [0.12, 0.94, 0.3], LeftArm: [0.28, -0.84, 0.46], LeftForeArm: [-0.46, 0.62, 0.62], LeftHand: [-0.3, 0.85, 0.35] };
  const TALL = { Hips: [0, 0.99, -0.06], Spine: [0, 1, -0.08], Spine1: [0, 1, -0.04], Spine2: [0, 1, 0.02], Neck: [0, 1, 0.1] }, tall = (b) => ({ hy: -0.07 - b * 0.006, feet: [[0.13, 0, 0.17, 0], [-0.13, 0, 0.1, 0]] });
  const LOW = { Hips: [0, 0.97, 0.2], Spine: [0, 0.9, 0.42], Spine1: [0, 0.85, 0.52], Spine2: [0, 0.86, 0.5], Neck: [0, 0.93, 0.34] }, low = (b) => ({ hy: -0.55 - b * 0.006, feet: [[0.15, 0, 0.3, 0], [-0.13, 0.075, 0.02, 0.65]] });
  const KNEES = { LeftArm: [0.3, -0.62, 0.72], LeftForeArm: [-0.25, -0.35, 0.9], LeftHand: [-0.3, -0.6, 0.75], RightArm: [-0.42, -0.9, 0.12], RightForeArm: [-0.05, -0.85, 0.5], RightHand: [0, -0.9, 0.4] }, WALL = { LeftArm: [0.34, -0.93, -0.12], LeftForeArm: [0.2, -0.97, -0.06], LeftHand: [0.1, -0.95, -0.25], RightArm: [-0.34, -0.93, -0.12], RightForeArm: [-0.2, -0.97, -0.06], RightHand: [-0.1, -0.95, -0.25] };
  const blind = (d) => ({ dur: 1, upper: 1, frames: [0, 1].map((t) => ({ t, d })) });
  // the arm round the neck, and the person inside it
  const HOLD = { RightArm: [-0.02, 0.02, 1], RightForeArm: [0.93, 0.06, -0.05], RightHand: [0.8, 0.1, -0.5], LeftArm: [0.2, 0.02, 0.97], LeftForeArm: [-0.62, 0.62, 0.2], LeftHand: [-0.7, 0.5, 0.3], Neck: [0.18, 0.95, 0.12] };
  const CLAW = { LeftArm: [0.42, -0.62, 0.52], LeftForeArm: [-0.45, 0.86, -0.02], LeftHand: [-0.6, 0.6, -0.4], RightArm: [-0.42, -0.62, 0.52], RightForeArm: [0.45, 0.86, -0.02], RightHand: [0.6, 0.6, -0.4] }, LIMP = { LeftArm: [0.3, -0.94, 0.1], LeftForeArm: [0.1, -0.98, 0.12], RightArm: [-0.3, -0.94, 0.1], RightForeArm: [-0.1, -0.98, 0.12] };
  const st = (lz, rz, x = 0.13) => [[x, 0, lz, 0], [-x, rz < -0.1 ? 0.03 : 0, rz, rz < -0.1 ? 0.3 : 0]];
  return {
    sneak: { dur: 1, frames: walk },
    sneakIdle: still(3.4, (b) => ({ hy: SNEAK.low - b * 0.01, feet: [[0.14, 0, 0.19, 0], [-0.14, 0.05, -0.2, 0.45]], d: { ...BENT, ...HANDS, Spine1: [0, 0.92, 0.39 - b * 0.03] } })),
    coverTall: still(3.6, (b) => ({ ...tall(b), d: { ...TALL, ...WALL } })), coverTallGun: still(3.6, (b) => ({ ...tall(b), d: { ...TALL, ...READY } })),
    coverLow: still(3.6, (b) => ({ ...low(b), d: { ...LOW, ...KNEES } })), coverLowGun: still(3.6, (b) => ({ ...low(b), d: { ...LOW, ...READY } })),
    blindTop: blind({ RightArm: [-0.12, 0.86, 0.5], RightForeArm: [0.05, 0.36, 0.93], RightHand: [0, 0.05, 1], LeftArm: [0.3, -0.7, 0.6], LeftForeArm: [-0.2, 0.2, 0.95], Neck: [0, 0.86, 0.5] }),
    blindR: blind({ RightArm: [-0.88, 0.1, 0.42], RightForeArm: [-0.12, 0.08, 0.99], RightHand: [0, 0.05, 1], LeftArm: [0.3, -0.85, 0.4], LeftForeArm: [-0.2, 0.5, 0.8], Neck: [0.2, 0.96, 0.12] }),
    blindL: blind({ RightArm: [0.62, 0.02, 0.78], RightForeArm: [0.5, 0.06, 0.86], RightHand: [0.05, 0.05, 1], LeftArm: [0.45, -0.85, 0.1], LeftForeArm: [0.1, -0.2, 0.9], Neck: [-0.2, 0.96, 0.12] }),
    choke: { dur: 2.3, once: 1, frames: [{ t: 0, hy: -0.2, feet: st(0.16, -0.16), d: { Spine: [0, 0.95, 0.3] } }, { t: 0.16, hy: -0.08, feet: st(0.18, -0.14), d: { Spine: [0, 0.98, 0.18], RightArm: [-0.5, 0.05, 0.86], RightForeArm: [0.2, 0.2, 0.96], LeftArm: [0.45, -0.1, 0.88], LeftForeArm: [-0.05, 0.3, 0.95] } },
      { t: 0.34, hy: -0.07, feet: st(0.14, -0.2), d: { ...HOLD, Spine: [0, 1, -0.04] } }, { t: 0.7, hy: -0.12, feet: st(0.16, -0.24), d: { ...HOLD, Spine: [0, 0.98, -0.16], Spine2: [0, 0.97, -0.2] }, yaw: { Spine1: 0.12 } }, { t: 1.05, hy: -0.1, feet: st(0.16, -0.24), d: { ...HOLD, Spine: [0, 0.98, -0.12], Spine2: [0, 0.97, -0.16] }, yaw: { Spine1: -0.1 } }, { t: 1.4, hy: -0.2, feet: st(0.16, -0.24), d: { ...HOLD, Spine: [0, 1, 0.02] } },
      { t: 1.75, hy: -0.36, feet: st(0.2, -0.2), d: { Hips: [0, 0.92, 0.38], Spine: [0, 0.8, 0.6], RightArm: [-0.16, -0.62, 0.78], RightForeArm: [0.3, -0.35, 0.9], LeftArm: [0.18, -0.62, 0.78], LeftForeArm: [-0.2, -0.35, 0.92] } }, { t: 2.3, hy: SNEAK.low, feet: [[0.14, 0, 0.19, 0], [-0.14, 0.05, -0.2, 0.45]], d: { ...BENT, ...HANDS } }] },
    choked: { dur: 1.55, once: 1, frames: [{ t: 0, d: {} }, { t: 0.3, hy: -0.02, feet: st(0.06, 0), d: { ...CLAW, Spine: [0, 0.99, -0.14], Neck: [0, 0.93, -0.35] } }, { t: 0.6, hy: -0.06, feet: st(0.2, 0.02), d: { ...CLAW, Spine: [0.05, 0.98, -0.2], Neck: [0.12, 0.92, -0.36], LeftForeArm: [-0.52, 0.8, 0.06] } }, { t: 0.95, hy: -0.08, feet: st(0.05, 0.2), d: { ...CLAW, Spine: [-0.05, 0.98, -0.18], Neck: [-0.1, 0.93, -0.34], RightForeArm: [0.52, 0.8, 0.06] } },
      { t: 1.25, hy: -0.14, feet: st(0.14, 0.16), d: { ...CLAW, LeftArm: [0.35, -0.85, 0.35], LeftForeArm: [-0.3, 0.2, 0.9], Spine: [0, 0.99, -0.08], Neck: [0.1, 0.98, 0.05] } }, { t: 1.55, hy: -0.24, feet: st(0.14, 0.16), d: { ...LIMP, Spine: [0, 0.97, 0.18], Neck: [0.1, 0.75, 0.62] } }] },
    // out cold: the knees go first, then the rest
    slump: { dur: 1.25, once: 1, frames: [{ t: 0, hy: -0.2, d: { ...CROUCH(0.7), ...LIMP, Spine: [0, 0.97, 0.18], Neck: [0.1, 0.75, 0.62] } }, { t: 0.34, hy: -0.5, d: { ...LIMP, Hips: [0, 0.96, 0.25], Spine: [0, 0.85, 0.52], Spine2: [0, 0.78, 0.62], Neck: [0.05, 0.4, 0.9], ...sym({ LeftUpLeg: [0.14, -0.93, 0.33], LeftLeg: [0.03, -0.1, -0.99], LeftFoot: [0, -0.4, -0.9] }) } }, { t: 0.62, hy: -0.56, d: { ...LIMP, Hips: [0.05, 0.8, 0.6], Spine: [0.05, 0.55, 0.83], Spine2: [0.05, 0.45, 0.9], Neck: [0.05, 0.1, 0.99], ...sym({ LeftUpLeg: [0.14, -0.86, 0.5], LeftLeg: [0.03, -0.1, -0.99], LeftFoot: [0, -0.4, -0.9] }) } }, { t: 0.95, abs: 0.2, d: { ...PRONE, Hips: [0.1, 0.12, 0.98], Spine2: [0.1, 0.1, 0.98] } }, { t: 1.25, abs: 0.13, d: PRONE }] },
    whip: { dur: 1.15, once: 1, frames: [{ t: 0, hy: -0.2, feet: st(0.16, -0.16), d: { Spine: [0, 0.95, 0.3] } }, { t: 0.24, hy: -0.06, feet: st(0.2, -0.18), d: { RightArm: [-0.62, 0.72, -0.2], RightForeArm: [0.1, 0.72, -0.68], RightHand: [0, 0.6, -0.8], LeftArm: [0.4, -0.2, 0.88], LeftForeArm: [-0.15, 0.25, 0.95], Spine: [0, 0.99, -0.08] }, yaw: { Spine1: -0.35 } }, { t: 0.4, hy: -0.12, feet: st(0.24, -0.2), d: { RightArm: [-0.14, 0.2, 0.97], RightForeArm: [0.2, 0.05, 0.98], RightHand: [0.1, -0.3, 0.95], LeftArm: [0.3, -0.3, 0.9], LeftForeArm: [-0.2, 0.1, 0.97], Spine: [0, 0.95, 0.3] }, yaw: { Spine1: 0.3 } }, { t: 0.6, hy: -0.2, feet: st(0.24, -0.2), d: { RightArm: [0.12, -0.55, 0.82], RightForeArm: [0.35, -0.5, 0.8], LeftArm: [0.35, -0.6, 0.7], LeftForeArm: [-0.2, 0, 0.97], Spine: [0, 0.9, 0.42] }, yaw: { Spine1: 0.35 } }, { t: 1.15, hy: SNEAK.low, feet: [[0.14, 0, 0.19, 0], [-0.14, 0.05, -0.2, 0.45]], d: { ...BENT, ...HANDS } }] },
  };
})());
export const UPPER_POSES = new Set(['aim', 'shoot', 'punch', 'punchL', 'guard', 'reload', 'yell', 'phone', 'play', 'clap', 'groan', 'eat', 'hail', 'give', 'fistpump', 'pass', 'dribwalk']);
for (const n in POSES) if (POSES[n].upper) UPPER_POSES.add(n);
const LOWER = new Set(['Hips', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'LeftToe_End', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase', 'RightToe_End']);

// Bend one leg so its ankle lands on a given spot under hips that will drop by hy (two-bone reach, knee forward and a little out).
function plantFoot(bones, { q: [x, lift, z, heel = 0], side, y }, hy) {
  const W = (b) => b.getWorldPosition(new THREE.Vector3()), up = bones.get(side + 'UpLeg'), shin = bones.get(side + 'Leg'), foot = bones.get(side + 'Foot'), toe = bones.get(side + 'ToeBase'), A = W(up), K = W(shin), F = W(foot), l1 = K.distanceTo(A), l2 = F.distanceTo(K), s = (l1 + l2) / 0.86, V = THREE.Vector3;
  const turn = (bone, from, to) => { const wq = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())); bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq)); bone.updateMatrixWorld(true); };
  const T = new V(x * s, y + lift * s - hy * s, z * s), to = T.clone().sub(A), d = Math.min(to.length(), (l1 + l2) * 0.995); to.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), pole = new V(Math.sign(x) * 0.22, 0, 1); pole.addScaledVector(to, -pole.dot(to)).normalize();
  const knee = A.clone().addScaledVector(to, a).addScaledVector(pole, h), end = A.clone().addScaledVector(to, d);
  turn(up, K.sub(A), knee.clone().sub(A)); turn(shin, W(foot).sub(W(shin)), end.sub(knee));
  const p = 0.5 + heel; turn(foot, W(toe).sub(W(foot)), new V(Math.sign(x) * 0.16, -Math.sin(p), Math.cos(p)));
}
// Bake a pose clip on the animation-source skeleton, starting each frame from the idle pose.
function bakePose(srcRoot, idleClip, name, P) {
  const bones = new Map(); srcRoot.traverse((o) => { if ((o.isBone || (!o.isMesh && o.name)) && o !== srcRoot && !bones.has(boneKey(o.name))) bones.set(boneKey(o.name), o); });
  const all = [...bones.keys()];
  const mixer = new THREE.AnimationMixer(srcRoot); const idle = mixer.clipAction(idleClip); idle.play();
  const times = P.frames.map((f) => f.t); const q = Object.fromEntries(all.map((k) => [k, []])); const hp = [];
  const rootInv = new THREE.Matrix4(); const tmpQ = new THREE.Quaternion(), pq = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const hips = bones.get('Hips');
  mixer.setTime(0.4); srcRoot.updateMatrixWorld(true); const ankle = bones.get('LeftFoot')?.getWorldPosition(new THREE.Vector3()).y; // standing height of the ankle
  for (const f of P.frames) {
    mixer.setTime(0.4); srcRoot.updateMatrixWorld(true); rootInv.copy(srcRoot.matrixWorld).invert();
    const hipRest = hips.position.clone(), legs = f.feet?.map((q, i) => ({ q, side: i ? 'Right' : 'Left', y: ankle }));
    for (const k of ORDER) {
      const dir = f.d[k]; const yaw = f.yaw && f.yaw[k];
      if (!dir && !yaw) continue;
      const bone = bones.get(k), child = bones.get(CHILD[k]); if (!bone) continue;
      bone.parent.updateWorldMatrix(true, false); bone.updateMatrixWorld(true);
      const wq = bone.getWorldQuaternion(new THREE.Quaternion());
      let rot = new THREE.Quaternion();
      if (dir && child) {
        child.getWorldPosition(a); bone.getWorldPosition(b); a.sub(b).normalize();
        rot.setFromUnitVectors(a, new THREE.Vector3(...dir).normalize());
      }
      if (yaw) rot.premultiply(tmpQ.setFromAxisAngle(up, yaw));
      wq.premultiply(rot);
      bone.parent.getWorldQuaternion(pq);
      bone.quaternion.copy(pq.invert().multiply(wq));
      bone.updateMatrixWorld(true);
    }
    if (legs) for (const L of legs) plantFoot(bones, L, f.hy || 0);
    // hips height: relative delta (hy) or absolute world height (abs)
    const hipW = new THREE.Vector3(); hips.getWorldPosition(hipW);
    let targetY = hipW.y + (f.hy || 0) * (legs ? legScale(bones) : 1); if (f.abs != null) targetY = f.abs;
    const parentInv = new THREE.Matrix4().copy(hips.parent.matrixWorld).invert();
    const local = new THREE.Vector3(hipW.x, targetY, hipW.z).applyMatrix4(parentInv);
    hp.push(local.x, local.y, local.z);
    for (const k of all) q[k].push(...bones.get(k).quaternion.toArray());
    hips.position.copy(hipRest);
  }
  idle.stop(); mixer.uncacheRoot(srcRoot);
  for (const [o, p, rq] of srcRoot.userData.__rest || []) { o.position.copy(p); o.quaternion.copy(rq); }
  const tracks = all.map((k) => new THREE.QuaternionKeyframeTrack(bones.get(k).name + '.quaternion', times, q[k]));
  tracks.push(new THREE.VectorKeyframeTrack(hips.name + '.position', times, hp));
  return new THREE.AnimationClip(name, P.dur, tracks);
}

const legScale = (bones) => { const W = (k) => bones.get(k).getWorldPosition(new THREE.Vector3()); return (W('LeftUpLeg').distanceTo(W('LeftLeg')) + W('LeftLeg').distanceTo(W('LeftFoot'))) / 0.86; };
const splitClip = (clip, keepLower) => {
  const c = clip.clone();
  c.tracks = c.tracks.filter((t) => { const k = boneKey(t.name.split('.')[0]); return keepLower ? LOWER.has(k) : !LOWER.has(k); });
  return c;
};

// Longer strides for sprinting: every limb swings further about its average pose, and the chest leans in.
const STRETCH = { LeftUpLeg: 1.42, RightUpLeg: 1.42, LeftLeg: 1.16, RightLeg: 1.16, LeftArm: 1.35, RightArm: 1.35, LeftForeArm: 1.1, RightForeArm: 1.1 };
function exaggerate(clip, name) {
  const c = clip.clone(); c.name = name; const q = new THREE.Quaternion(), m = new THREE.Quaternion(), d = new THREE.Quaternion(), I = new THREE.Quaternion();
  c.tracks = c.tracks.map((t) => {
    const k = STRETCH[boneKey(t.name.split('.')[0])]; if (!k || !t.name.endsWith('.quaternion')) return t;
    const v = t.values.slice(), n = v.length / 4; let x = 0, y = 0, z = 0, w = 0;
    for (let i = 0; i < n; i++) { const s = v[i * 4] * v[0] + v[i * 4 + 1] * v[1] + v[i * 4 + 2] * v[2] + v[i * 4 + 3] * v[3] < 0 ? -1 : 1; x += s * v[i * 4]; y += s * v[i * 4 + 1]; z += s * v[i * 4 + 2]; w += s * v[i * 4 + 3]; }
    m.set(x, y, z, w).normalize();
    for (let i = 0; i < n; i++) { q.fromArray(v, i * 4); d.copy(m).invert().multiply(q); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const ang = 2 * Math.acos(Math.min(1, d.w)), sn = Math.sqrt(Math.max(1e-9, 1 - d.w * d.w)); if (ang > 1e-4) d.setFromAxisAngle(new THREE.Vector3(d.x / sn, d.y / sn, d.z / sn), ang * k); else d.copy(I); q.copy(m).multiply(d).toArray(v, i * 4); }
    return new THREE.QuaternionKeyframeTrack(t.name, t.times.slice(), v);
  });
  return c;
}

const LOCO_CLIPS = /^(walk|run)/;
// where in its cycle each stride clip plants the left foot furthest forward, so different gaits can share one stride
function strikePhase(root, clip) {
  const mx = new THREE.AnimationMixer(root), v = new THREE.Vector3(), h = new THREE.Vector3(); mx.clipAction(clip).play(); let best = -1e9, at = 0;
  const foot = root.getObjectByName('LeftFoot'), hip = root.getObjectByName('Hips');
  for (let i = 0; i < 40; i++) { mx.setTime(i / 40 * clip.duration); root.updateMatrixWorld(true); foot.getWorldPosition(v); hip.getWorldPosition(h); if (v.z - h.z > best) { best = v.z - h.z; at = i / 40; } }
  mx.stopAllAction(); mx.uncacheRoot(root); return at;
}
function buildRig(sex, scene, anims, info) {
  const src = SkeletonUtils.clone(scene); src.updateMatrixWorld(true);
  const rest = []; src.traverse((o) => { if (o.isBone) rest.push([o, o.position.clone(), o.quaternion.clone()]); }); src.userData.__rest = rest;
  const reset = () => { for (const [o, p, q] of rest) { o.position.copy(p); o.quaternion.copy(q); } src.updateMatrixWorld(true); };
  const clips = Object.fromEntries(anims.map((c) => [c.name, c])), phase = {}, v = {};
  for (const [n, P] of Object.entries(POSES)) { reset(); clips[n] = bakePose(src, clips.idle_breathe_01, n, P); }
  for (const n in clips) if (LOCO_CLIPS.test(n)) { reset(); phase[n] = strikePhase(src, clips[n]); v[n] = info[n]?.v || 1; }
  reset(); const legs = legScale(new Map(['LeftUpLeg', 'LeftLeg', 'LeftFoot'].map((k) => [k, src.getObjectByName(k)])));
  // grip frame of the right hand: +y along the fingers, +z toward the little finger, so held things sit in the palm
  const at = (k) => src.getObjectByName(k).getWorldPosition(new THREE.Vector3()), hand = src.getObjectByName('RightHand');
  const y = at('RightHandMiddle1').sub(at('RightHand')).normalize(), z = at('RightHandMiddle1').sub(at('RightHandIndex1')); z.addScaledVector(y, -z.dot(y)).normalize(); const x = new THREE.Vector3().crossVectors(y, z);
  const grip = hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)));
  const headQ = src.getObjectByName('Head').getWorldQuaternion(new THREE.Quaternion()).invert();
  return { sex, clips, lower: {}, upper: {}, phase, v, grip, sneak: SNEAK.cycle * legs, headQ, up: new THREE.Vector3(0, 1, 0).applyQuaternion(headQ), right: new THREE.Vector3(1, 0, 0).applyQuaternion(headQ), fwd: new THREE.Vector3(0, 0, 1).applyQuaternion(headQ) };
}
const partOf = (rig, name, which) => rig[which][name] ||= rig.clips[name] && splitClip(rig.clips[name], which === 'lower');

// count: how many different people to keep in memory (fewer on low graphics settings)
export async function loadCharacters(base = 'assets/models/', onProgress = () => {}, { count = CAST.length, onBody = () => {} } = {}) {
  const L = new GLTFLoader(); let done = 0; const CORE = 8;
  const load = (f) => fetchBinary(base + f).then((buf) => L.parseAsync(buf, '')).then((g) => { onProgress(Math.min(1, ++done / (CORE + 2))); return g; });
  const add = (c, g) => { g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; for (const t of [o.material.map, o.material.normalMap]) if (t) t.anisotropy = 4; } }); BODY[c.id] = { ...c, scene: g.scene, rig: RIG[c.sex] }; onBody(g.scene); };
  fetchBody = async (id) => { const g = await load(id + '.glb'); if (!BODY[id]) add(CAST.find((c) => c.id === id), g); };
  const core = CAST.slice(0, CORE), [mc, fc, ...bodies] = await Promise.all([load('people_m.glb'), load('people_f.glb'), ...core.map((c) => load(c.id + '.glb'))]);
  RIG.m = buildRig('m', bodies[0].scene, mc.animations, mc.asset.extras); RIG.f = buildRig('f', bodies[1].scene, fc.animations, fc.asset.extras);
  core.forEach((c, i) => add(c, bodies[i])); ready = true;
  // everyone else arrives while you play, one at a time
  const roles = new Set(core.map((c) => c.role)); let n = CORE;
  (async () => { for (const c of CAST.slice(CORE)) { if (n >= count && roles.has(c.role)) continue; roles.add(c.role); n++; try { add(c, await load(c.id + '.glb')); } catch { /* one missing person is fine */ } await new Promise((r) => setTimeout(r, 120)); } })();
}

// ---------------------------------------------------------------- recolouring
// Shirts and trousers can be recoloured by luminance, so folds and stitching survive. Skin is left alone.
const variantCache = new Map();
function recolorMat(src, sex, shirt, pants) {
  const m = src.clone(), U = { uTint: { value: new THREE.Color(shirt || '#fff') }, uTint2: { value: new THREE.Color(pants || '#fff') }, uAmt: { value: new THREE.Vector2(shirt ? 0.86 : 0, pants ? 0.86 : 0) } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uTint; uniform vec3 uTint2; uniform vec2 uAmt;
      vec3 rgb2hsv_(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); float e=1.0e-10; return vec3(abs(q.z+(q.w-q.y)/(6.0*d+e)),d/(q.x+e),q.x); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 hsv = rgb2hsv_(diffuseColor.rgb); float l = sqrt(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));
          float skin = smoothstep(0.008, 0.02, hsv.x) * (1.0 - smoothstep(0.1, 0.12, hsv.x)) * smoothstep(0.32, 0.45, hsv.y) * smoothstep(0.03, 0.08, hsv.z);
          float side = step(vMapUv.x, 0.325) + step(0.675, vMapUv.x);
          float legs = ${sex === 'f' ? 'side * step(0.54, vMapUv.y)' : 'side * step(vMapUv.y, 0.435)'};
          float shoe = ${sex === 'f' ? 'side * step(vMapUv.y, 0.3)' : 'step(0.86, vMapUv.y)'};
          float a = mix(uAmt.x, uAmt.y, legs) * (1.0 - skin) * (1.0 - shoe);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(uTint, uTint2, legs) * (0.18 + l * 1.45), a);
        }`);
  };
  m.customProgramCacheKey = () => 'recolor-' + sex; return m;
}
function materialsFor(body, look) {
  const key = [body.id, look.tintShirt || '', look.tintPants || ''].join('|'); let v = variantCache.get(key); if (v) return v; v = {};
  body.scene.traverse((o) => { if (!o.isMesh) return; const b = o.material, n = b.name; if (v[n]) return;
    if (n === 'neck') { v[n] = rimLight(skinSSS(b.clone(), 0.32), 0.35, 0.3); return; }
    if (n === 'body') v[n] = rimLight(skinSSS(look.tintShirt || look.tintPants ? recolorMat(b, body.sex, look.tintShirt, look.tintPants) : b.clone(), 0.1), 0.35, 0.3);
    else if (n === 'head') v[n] = rimLight(skinSSS(b.clone(), 0.32), 0.35, 0.3);
    else v[n] = rimLight(b.clone(), n === 'hair' ? 0 : 0.3, 0.28); });
  variantCache.set(key, v); return v;
}
// hats that belong to a costume, modelled in head space (+y up, +z forward, origin at the base of the skull)
const hatMats = {};
function makeHat(kind, sex) {
  const g = new THREE.Group(), M = (c, r = 0.85) => hatMats[c] ||= new THREE.MeshStandardMaterial({ color: c, roughness: r }), put = (geo, c, x, y, z) => { const m = new THREE.Mesh(geo, M(c)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  if (kind === 'tricorne') {
    const crown = put(new THREE.SphereGeometry(0.108, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#17161a', 0, 0.115, 0.01); crown.scale.set(0.95, 0.95, 1.1);
    const brim = new THREE.RingGeometry(0.09, 0.2, 48, 4); const p = brim.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), r = hyp(x, y), a = Math.atan2(x, y), k = (r - 0.09) / 0.11, c = Math.cos(1.5 * a); p.setXYZ(i, x * (1 - k * 0.3 * (1 - c * c)), 0.115 + k * k * 0.13 * (1 - c * c), y * (1 - k * 0.3 * (1 - c * c))); } brim.computeVertexNormals();
    M('#17161a').side = THREE.DoubleSide; put(brim, '#17161a', 0, 0, 0.01); const t = put(new THREE.TorusGeometry(0.1, 0.005, 6, 32), '#c9a24a', 0, 0.122, 0.01); t.rotation.x = Math.PI / 2; t.scale.set(0.95, 1.1, 1);
  } else if (kind === 'paper') { const c = put(new THREE.CylinderGeometry(0.104, 0.1, 0.075, 24, 1, true), '#f6f4ec', 0, 0.165, 0.005); c.scale.z = 1.18; M('#f6f4ec').side = THREE.DoubleSide; }
  else return null;
  if (sex === 'f') g.position.y = -0.005; return g;
}

// ---------------------------------------------------------------- Character
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), RIGHT = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const LOCO = new Set(['idle', 'walk', 'run', 'sprint', 'sneakIdle', 'sneak']);
const ONE_SHOT = new Set(['fallF', 'getup', 'getupF', 'punch', 'punchL', 'shoot', 'fall', 'jump', 'land', 'release', 'pass', 'give', 'fistpump', 'reload']); for (const n in POSES) if (POSES[n].once) ONE_SHOT.add(n);
// what each action plays; lists give different people different takes of the same thing
const PLAY = {
  walk: ['walk_neutral_01', 'walk_neutral_02', 'walk_neutral_02', 'walk_neutral_03', 'walk_neutral_03', 'walk_cool_01', 'walk_stroll_01', 'walk_fast_01'], run: ['run_neutral_01'], sprint: ['run_fast_01'],
  idle: ['idle_neutral_01', 'idle_neutral_02', 'idle_neutral_05', 'idle_waiting_01', 'idle_look_around_01', 'idle_breathe_01'],
  talk: ['gestic_talk_neutral_01', 'gestic_talk_neutral_02', 'gestic_talk_excited_01'], agree: ['gestic_talk_neutral_01', 'gestic_talk_neutral_02'], argue: ['gestic_talk_angry_01'], listen: ['gestic_listen_neutral_01', 'gestic_listen_accept_01'], plead: ['gestic_talk_nervous_01'],
  phone: ['cell_phone_talk_01'], text: ['cell_phone_textmessage'], clap: ['claphands_01'], cheer: ['cheer_01', 'cheer_04'], dance: ['dancing_cool', 'dancing_neutral', 'dancing_silly'], drink: ['drink_drinking'],
  sit: ['sit_chair_idle_neutral_01', 'sit_chair_idle_neutral_02', 'sit_chair_idle_look_around'], photo: ['take_picture'], wave: ['wave_01'], knock: ['knock_door'], write: ['documents_note'], shrug: ['gestic_shrug_01'], laugh: ['gestic_laugh_loud'],
  nervous: ['idle_nervous_01'], angry: ['idle_angry_01'], crouch: ['crouch_idle'], cower: ['crouch_gestic'], lookout: ['idle_look_around_01'],
};
const MIXED = new Set(['phone', 'text', 'clap', 'drink', 'talk', 'argue', 'listen', 'wave', 'agree']); // whole body when standing, arms only when walking
const TALKING = new Set(['point', 'talk', 'argue', 'phone', 'yell', 'plead', 'agree']);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

const JA = new THREE.Vector3();

export class Character {
  constructor(look) {
    this.look = look; const body = bodyFor(look), rig = body.rig; this.body = body; this.rig = rig;
    this.root = new THREE.Group(); const model = SkeletonUtils.clone(body.scene); this.model = model; this.root.add(model);
    const v = materialsFor(body, look); this.meshes = []; let sk = null;
    model.traverse((o) => { if (!o.isMesh) return; this.meshes.push(o); o.material = v[o.material.name] || o.material; if (o.isSkinnedMesh) { if (sk) o.skeleton = sk; else sk = o.skeleton; } }); // one skeleton for all of a person's parts
    this.mesh = this.meshes[0];
    const k = look.height || 1; this.root.scale.set(k * (look.build || 1), k, k * (look.build || 1));
    const bones = {}; model.traverse((o) => { if (o.isBone) bones[o.name] = o; }); this.bones = bones;
    this.b = { hips: bones.Hips, spine: bones.Spine, chest: bones.Spine2, neck: bones.Neck, head: bones.Head, hR: bones.RightHand, hL: bones.LeftHand, uaR: bones.RightArm, uaL: bones.LeftArm, faR: bones.RightForeArm, faL: bones.LeftForeArm };
    this.grip = new THREE.Group(); this.grip.quaternion.copy(rig.grip); bones.RightHand.add(this.grip);
    const hat = look.hat && makeHat(look.hat, body.sex); if (hat) { const h = new THREE.Group(); h.quaternion.copy(rig.headQ); h.add(hat); bones.Head.add(h); }
    this.mixer = new THREE.AnimationMixer(model); this.actions = {}; this.cur = null; this.curUpper = null;
    // everyone has their own way of standing, walking and talking
    const seed = look.seed ??= Math.floor(R() * 997); this.sty = {}; let i = 0; for (const n in PLAY) { const c = PLAY[n].filter((x) => rig.clips[x]); if (c.length) this.sty[n] = c[(seed + i++ * 7) % c.length]; } Object.assign(this.sty, look.style || {});
    this.gait = { walk: rig.v[this.sty.walk], run: rig.v[this.sty.run], sprint: rig.v[this.sty.sprint] };
    this.anim = 'idle'; this.animT = 0; this.speed = 0; this.expr = 0; this.held = null; this.phase = Math.random() * 10;
    this.face = {}; for (const n of ['Jaw', 'LeftLid', 'RightLid', 'LeftBrow', 'RightBrow', 'LeftMouth', 'RightMouth', 'LeftEye', 'RightEye']) if (bones[n]) this.face[n] = { b: bones[n], p: bones[n].position.clone(), q: bones[n].quaternion.clone() }; this.blinkT = R() * 4; this.jaw = 0; this.mood = [0, 0, 0]; this.talkT = 0;
    this.vis = 0; this.side = 0; this.stride = Math.random(); this.leanF = 0; this.leanS = 0; this.lookY = 0; this._base = new Map();
    this._locomotion(0, 'full', true); const idle = this.actions['full:idle']; if (idle) idle.time = Math.random() * idle.getClip().duration; this.mixer.update(0);
  }
  clipName(name) { return this.sty[name] || name; }
  _action(name, layer = 'full') {
    const key = layer + ':' + name; let a = this.actions[key]; if (a) return a; const n = this.clipName(name);
    const clip = layer === 'full' ? this.rig.clips[n] : partOf(this.rig, n, layer); if (!clip) return null;
    a = this.mixer.clipAction(clip);
    if (ONE_SHOT.has(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    this.actions[key] = a; return a;
  }
  _play(name, fade = 0.22, layer = 'full') {
    const a = this._action(name, layer); if (!a) return null;
    const slot = layer === 'upper' ? 'curUpper' : 'cur';
    if (this[slot] === a) return a;
    const old = this[slot]; a.stopFading(); a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (fade > 0) { a.fadeIn(fade); if (old) old.fadeOut(fade); } else if (old) old.stop();
    this[slot] = a; return a;
  }
  // a blow, a bump or a sudden stop: the body whips in that direction and springs back, on top of whatever it is doing
  jolt(x, z, s) { const l = hyp(x, z) || 1, J = this.jt ||= { x: 0, z: 0, vx: 0, vz: 0 }; J.vx = Math.max(-9, Math.min(9, J.vx + x / l * s)); J.vz = Math.max(-9, Math.min(9, J.vz + z / l * s)); }
  _jolt(dt) {
    const J = this.jt; if (!J) return; for (let n = Math.min(4, Math.ceil(dt * 90)), h = Math.min(dt, 0.05) / n; n > 0; n--) { J.vx += (-170 * J.x - 13 * J.vx) * h; J.vz += (-170 * J.z - 13 * J.vz) * h; J.x += J.vx * h; J.z += J.vz * h; }
    const a = hyp(J.x, J.z), v = hyp(J.vx, J.vz); if (a < 0.004 && v < 0.05) { this.jt = null; return; }
    this.root.updateMatrixWorld(true); JA.set(J.z, 0, -J.x).normalize(); const B = this.bones; if (a > 1e-4) { this._rotWorld(B.Spine, JA, a * 0.55); B.Spine.updateMatrixWorld(true); this._rotWorld(B.Spine2, JA, a * 0.35); B.Spine2.updateMatrixWorld(true); }
    if (v > 1e-3) { JA.set(J.vz, 0, -J.vx).normalize(); this._rotWorld(B.Neck, JA, -Math.min(0.5, v * 0.055)); B.Neck.updateMatrixWorld(true); } // the head is left behind, then follows
  }
  // turning over in the air about the hips; the hips sink to lying height by the time they land
  tumble(ang, k) { const m = this.model; if (!ang) { if (this.spun) { m.position.set(0, 0, 0); this.spun = false; } return; } this.spun = true; m.rotation.x = ang; const y = 0.95 + (0.17 - 0.95) * k; m.position.y = y - Math.cos(ang) * 0.95; m.position.z = -Math.sin(ang) * 0.95; }
  // hurt people limp until they feel better
  limp(on) {
    if (!!this.limping === on) return; this.limping = on; const s = this.sty, r = this.rig; this.own ||= { walk: s.walk, run: s.run };
    for (const [k, n] of [['walk', 'walk_bruised'], ['run', 'run_injured']]) { if (!r.v[n]) continue; s[k] = on ? n : this.own[k]; this.gait[k] = r.v[s[k]]; for (const l of ['full:', 'lower:', 'upper:']) { this.actions[l + k]?.stop(); delete this.actions[l + k]; } }
  }
  setExpression(cell) { this.expr = cell; } // 0 calm, 1 frightened or hurt, 2 smirk, 3 angry
  say(sec = 2) { this.talkT = sec; }
  // blinking, talking and moods, moved directly on the face bones
  _face(dt) {
    const f = this.face, r = this.rig, d = (n, up, fw = 0, sx = 0) => { const o = f[n]; if (o) o.b.position.copy(o.p).addScaledVector(r.up, up).addScaledVector(r.fwd, fw).addScaledVector(r.right, sx); };
    this.blinkT -= dt; if (this.blinkT < -0.16) this.blinkT = 1.6 + R() * 4; this.talkT -= dt; this._ft = (this._ft || R() * 9) + dt;
    const dead = this.anim === 'dead' || this.out, shut = dead ? 0.75 : this.blinkT < 0 ? Math.sin(Math.min(1, -this.blinkT / 0.16) * Math.PI) : 0, e = this.expr, T = [e === 1 ? 1 : 0, e === 3 ? 1 : 0, e === 2 ? 1 : 0]; for (let i = 0; i < 3; i++) this.mood[i] = damp(this.mood[i], T[i], 8, dt);
    const [fear, anger, smile] = this.mood, t = this._ft, talk = this.talkT > 0 || TALKING.has(this.anim) ? Math.max(0, Math.sin(t * 13) * 0.6 + Math.sin(t * 21.7 + 1) * 0.5) * (Math.sin(t * 1.7) > -0.72 ? 1 : 0.1) : 0;
    this.jaw = damp(this.jaw, dead ? 0.3 : Math.max(talk, fear * 0.75, anger * 0.3), 24, dt);
    if (f.Jaw) f.Jaw.b.quaternion.copy(tmpQ.setFromAxisAngle(r.right, this.jaw * 0.2)).multiply(f.Jaw.q);
    const lid = -0.0125 * shut + 0.0025 * fear - 0.0025 * anger; d('LeftLid', lid, shut * 0.001); d('RightLid', lid, shut * 0.001);
    d('LeftBrow', 0.005 * fear - 0.005 * anger, 0, -0.002 * anger); d('RightBrow', 0.005 * fear - 0.005 * anger, 0, 0.002 * anger);
    d('LeftMouth', 0.006 * smile - 0.004 * fear, 0, 0.004 * smile - 0.003 * talk); d('RightMouth', 0.006 * smile - 0.004 * fear, 0, -0.004 * smile + 0.003 * talk);
  }
  hold(mesh) {
    if (this.held) this.grip.remove(this.held); this.held = mesh;
    if (mesh) { this.grip.add(mesh); mesh.scale.setScalar(1); mesh.position.set(0, 0.085, 0.02); mesh.rotation.set(-Math.PI / 2, 0, 0); }
  }
  // Blend idle, walk, run and sprint by real ground speed on one shared stride phase, so feet neither skate nor pop between gaits.
  _locomotion(dt, layer, want) {
    const key = layer === 'lower' ? 'wLower' : 'wFull'; const w = this[key] = damp(this[key] ?? (want ? 1 : 0), want ? 1 : 0, want ? 14 : 18, dt);
    if (w < 0.004 && !want) { if (this[key + 'On']) { for (const n of LOCO) { const a = this.actions[layer + ':' + n]; if (a) { a.setEffectiveWeight(0); a.stop(); } } this[key + 'On'] = false; } return; }
    this[key + 'On'] = true;
    const g = this.gait, v = Math.abs(this.vis), W = { idle: 0, walk: 0, run: 0, sprint: 0 };
    const run0 = g.walk * 1.35, run1 = g.run * 0.86, sp0 = g.run * 1.2, sp1 = g.sprint * 1.18;
    if (v < 0.9) { W.walk = v / 0.9; W.idle = 1 - W.walk; }
    else if (v < run0) W.walk = 1;
    else if (v < run1) { W.run = (v - run0) / (run1 - run0); W.walk = 1 - W.run; }
    else if (v < sp0) W.run = 1;
    else { W.sprint = Math.min(1, (v - sp0) / (sp1 - sp0)); W.run = 1 - W.sprint; }
    { const k = this.low || 0, m = Math.min(1, v / 0.55); W.sneak = k * m; W.sneakIdle = k * (1 - m); if (k > 0) for (const n of ['idle', 'walk', 'run', 'sprint']) W[n] *= 1 - k; } // crouched: the same blend with the knees bent
    for (const n of LOCO) {
      let a = this.actions[layer + ':' + n]; if (!a && W[n] <= 0) continue; a ||= this._action(n, layer); if (!a) continue;
      if (W[n] * w <= 0.001) { if (a.isRunning()) a.stop(); continue; }
      if (!a.isRunning()) { a.reset(); a.play(); }
      a.setEffectiveWeight(W[n] * w);
      if (n === 'idle' || n === 'sneakIdle') a.timeScale = 1; else { a.timeScale = 0; a.time = (((this.stride + (this.rig.phase[this.clipName(n)] || 0)) % 1) + 1) % 1 * a.getClip().duration; }
    }
  }
  // measured motion of the root over the ground: drives the gait, the lean and the hip twist
  _motion(dt, speed) {
    const r = this.root, px = r.position.x, pz = r.position.z, h = r.rotation.y; let v = speed, side = 0;
    if (this._px !== undefined && dt > 1e-4 && r.parent?.isScene) {
      const dx = (px - this._px) / dt, dz = (pz - this._pz) / dt, m = hyp(dx, dz);
      if (m < 11) { const f = dx * Math.sin(h) + dz * Math.cos(h), l = dx * Math.cos(h) - dz * Math.sin(h); v = m; if (m > 0.25) { const back = f < -0.35 * m; v = back ? -m : m; side = Math.atan2(back ? -l : l, Math.abs(f)); } }
      let dh = h - this._ph; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.turn = damp(this.turn || 0, Math.max(-6, Math.min(6, dh / dt)), 9, dt);
    }
    this._px = px; this._pz = pz; this._ph = h;
    const acc = dt > 1e-4 ? (Math.abs(v) - Math.abs(this.vis)) * 13 : 0;
    this.vis = damp(this.vis, v, 13, dt); if (Math.abs(this.vis) < 0.02) this.vis = 0;
    this.side = damp(this.side, Math.abs(this.vis) > 0.5 ? side : 0, 9, dt);
    const g = this.gait, a = Math.abs(this.vis), b = this.rig.clips;
    const cyc = (n) => g[n] * b[this.sty[n]].duration; // metres per full cycle
    const len = a < g.walk * 1.35 ? cyc('walk') : a < g.run * 0.86 ? cyc('walk') + (cyc('run') - cyc('walk')) * (a - g.walk * 1.35) / (g.run * 0.86 - g.walk * 1.35) : a < g.run * 1.2 ? cyc('run') : cyc('run') + (cyc('sprint') - cyc('run')) * Math.min(1, (a - g.run * 1.2) / (g.sprint * 1.18 - g.run * 1.2));
    this.stride += this.vis * dt / ((len + (this.rig.sneak - len) * (this.low || 0)) * this.root.scale.y);
    // lean into speed changes and corners
    this.leanF = damp(this.leanF, Math.max(-0.1, Math.min(0.16, acc * 0.006 + (a > 5 ? 0.05 : 0))), 7, dt);
    this.leanS = damp(this.leanS, Math.max(-0.2, Math.min(0.2, -(this.turn || 0) * a * 0.011)), 7, dt);
    this.model.rotation.x = this.leanF; this.model.rotation.z = this.leanS + (this.leanX || 0);
  }
  // anim: idle | walk | run | sprint | jump | land | punch | aim | shoot | dance | cheer | clap | groan | dead | fall | sit | drive | ...
  // opts: left, pitch, lookPitch, lookYaw, flinch, scrub (0..1: hold a one-shot clip at that point)
  pose(dt, anim, speed = 0, opts = {}) {
    if (anim === 'punch') anim = opts.strike || (opts.left ? 'punchL' : 'punch');
    if (this.held && hooks.remap) anim = hooks.remap(this, anim);
    const restart = anim !== this.anim;
    if (restart) { this.anim = anim; this.animT = 0; }
    this.animT += dt; if (this.spun && anim !== 'flail') this.tumble(0);
    // undo last frame's procedural bone turns first: the mixer skips bones whose clip value has not changed, so they would add up
    for (const [b, q] of this._base) b.quaternion.copy(q); this._base.clear();
    if (this.lowT || this.low) { this.low = damp(this.low || 0, this.lowT || 0, 10, dt); if (!this.lowT && this.low < 0.004) this.low = 0; } // lowT: 1 to crouch, 0 to stand
    this._motion(dt, speed);
    const name = anim, loco = LOCO.has(name), upper = MIXED.has(name) ? Math.abs(this.vis) > 0.35 : UPPER_POSES.has(name);
    this._locomotion(dt, 'full', loco); this._locomotion(dt, 'lower', upper);
    if (loco) { this._fade('cur', 0.18); this._fade('curUpper', 0.18); }
    else {
      const layer = upper ? 'upper' : 'full', slot = upper ? 'curUpper' : 'cur'; this._fade(upper ? 'cur' : 'curUpper', 0.15);
      const clip = this.rig.clips[this.clipName(name)];
      const a = this._play(clip ? name : 'idle', name === 'fall' || name === 'fallF' || name === 'jump' || name === 'release' ? 0.08 : 0.16, layer);
      if (a && restart && ONE_SHOT.has(name)) { a.reset(); a.setEffectiveWeight(1); a.play(); }
      if (a && opts.scrub != null) { a.timeScale = 0; a.paused = false; a.time = Math.min(0.999, Math.max(0, opts.scrub)) * a.getClip().duration; } else if (a && a.timeScale === 0) a.timeScale = 1;
      void slot;
    }
    this.mixer.update(dt); this._face(dt);
    const phone = (name === 'phone' || name === 'text' || name === 'photo') && !this.held; if (phone || this.phone) { if (phone && !this.phone) this.grip.add(this.phone = makePhone()); this.phone.visible = phone; }
    const pitch = opts.pitch || 0, look = opts.lookPitch || 0, flinch = opts.flinch || 0, twist = upper || loco ? Math.max(-1, Math.min(1, this.side)) : 0;
    if (opts.aimYaw !== undefined) { const B = this.bones; this.root.updateMatrixWorld(true); for (const [b, k] of [[B.Spine1 || B.Spine, 0.2], [B.Spine2, 0.25], [B.RightArm, 0.55]]) { this._rotWorld(b, UP, opts.aimYaw * k); b.updateMatrixWorld(true); } B.Head.updateMatrixWorld(true); this._rotWorld(B.Head, UP, opts.aimYaw * 0.4); }
    if (upper && this.low > 0.02) { this.root.updateMatrixWorld(true); RIGHT.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(tmpQ2)); this._rotWorld(this.bones.Spine, RIGHT, -0.26 * this.low); this.bones.Spine.updateMatrixWorld(true); } // arms work level although the hips lean in
    this._jolt(dt);
    this.lookY = damp(this.lookY, opts.lookYaw || 0, 6, dt);
    if (pitch || look || flinch || Math.abs(twist) > 0.03 || Math.abs(this.lookY) > 0.02) {
      this.root.updateMatrixWorld(true);
      RIGHT.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(tmpQ2));
      if (Math.abs(twist) > 0.03) { this._rotWorld(this.bones.Hips, UP, twist); this.bones.Hips.updateMatrixWorld(true); this._rotWorld(this.bones.Spine, UP, -twist); this.bones.Spine.updateMatrixWorld(true); }
      if (pitch) this._rotWorld(this.bones.Spine2, RIGHT, -pitch * 0.8);
      if (Math.abs(this.lookY) > 0.02) { this._rotWorld(this.bones.Spine2, UP, this.lookY * 0.2); this.bones.Spine2.updateMatrixWorld(true); this._rotWorld(this.bones.Neck, UP, this.lookY * 0.35); this.bones.Neck.updateMatrixWorld(true); this._rotWorld(this.bones.Head, UP, this.lookY * 0.45); }
      if (look) this._rotWorld(this.bones.Head, RIGHT, -look);
      if (flinch) { this._rotWorld(this.bones.Spine, RIGHT, -0.32 * flinch); this._rotWorld(this.bones.Head, RIGHT, -0.45 * flinch); }
    }
    if (this.held && hooks.carry) hooks.carry(this, dt, name, opts);
  }
  _fade(slot, t) { const a = this[slot]; if (a) { a.fadeOut(t); this[slot] = null; } }
  _rotWorld(bone, axis, ang) {
    if (!bone) return;
    if (!this._base.has(bone)) this._base.set(bone, bone.quaternion.clone());
    bone.parent.getWorldQuaternion(tmpQ2);
    const wq = bone.getWorldQuaternion(tmpQ);
    wq.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, ang));
    bone.quaternion.copy(tmpQ2.invert().multiply(wq));
  }
  get position() { return this.root.position; }
  headWorld(out = tmpV) { return this.bones.Head.getWorldPosition(out); }
  // the skeleton owns a texture on the GPU: without this, everyone who ever walked past stays in video memory
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model); for (const m of this.meshes) m.skeleton?.dispose(); }
}

let phoneGeo, phoneMat;
function makePhone() {
  if (!phoneGeo) { phoneGeo = new THREE.BoxGeometry(0.072, 0.15, 0.009); phoneGeo.clearGroups(); phoneGeo.addGroup(0, 24, 0); phoneGeo.addGroup(24, 6, 1); phoneGeo.addGroup(30, 6, 2); } // edges, screen, back
  phoneMat ||= [new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.3, metalness: 0.4 })].concat([new THREE.MeshStandardMaterial({ color: 0x0c0d12, emissive: 0x9fc4ff, emissiveIntensity: 0.55, roughness: 0.15 }), new THREE.MeshStandardMaterial({ color: 0x1b1c21, roughness: 0.35, metalness: 0.4 })]);
  const m = new THREE.Mesh(phoneGeo, phoneMat); m.position.set(-0.03, 0.085, 0); m.rotation.y = Math.PI / 2; return m;
}

// gun prop held in the right hand (barrel along +z)
export function makePistol() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x1e1e20, roughness: 0.35, metalness: 0.75 });
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.04, 0.19), m); slide.position.set(0, 0.035, 0.05);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.045), m); grip.position.set(0, -0.02, -0.02); grip.rotation.x = -0.25;
  g.add(slide, grip); return g;
}
export function makeInstrument(kind) {
  const g = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: 0xd9a63a, roughness: 0.22, metalness: 0.95 });
  if (kind === 'tuba') { const t = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 10, 24), brass); const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.12, 0.35, 20, 1, true), brass); bell.position.set(0, 0.42, -0.1); g.add(t, bell); g.position.set(0.1, 0.1, 0.15); }
  else if (kind === 'trombone') { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 8), brass); t.rotation.x = Math.PI / 2; const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.03, 0.25, 16, 1, true), brass); bell.rotation.x = Math.PI / 2; bell.position.z = 0.6; t.position.z = 0.1; g.add(t, bell); }
  else { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.3, 20), new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.5 })); d.rotation.z = Math.PI / 2; g.add(d); g.position.set(0.2, -0.2, 0.25); }
  return g;
}
