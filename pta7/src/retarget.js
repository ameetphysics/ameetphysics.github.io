// Motion retargeting between humanoid rigs with Mixamo-style bone names (with or without the "mixamorig" prefix).
// Works in world space: for every bone, the rotation it makes away from its rest pose in the source
// is applied to the matching bone's rest pose in the target. This handles rigs whose armatures are
// rotated or scaled differently (cm vs m) as long as both rest poses are T-poses.
import * as THREE from 'three';

export const boneKey = (n) => n.replace(/^mixamorig[:_]?/, '').replace(/^Armature_?/, '');

function bonesOf(root) {
  const map = new Map();
  root.traverse((o) => { if ((o.isBone || (!o.isMesh && o.name)) && o !== root) { const k = boneKey(o.name); if (!map.has(k)) map.set(k, o); } });
  return map;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function worldIn(root, o, outQ, outP) {
  // transform of o relative to root (root's own matrixWorld removed)
  _m.copy(root.matrixWorld).invert().multiply(o.matrixWorld);
  _m.decompose(outP || _p, outQ, _s);
}

// restClip (optional): a clip whose first frame is the source's T-pose, when the bind pose isn't one.
export function makeRetargeter(srcRoot, dstRoot, { srcRestClip = null } = {}) {
  const src = bonesOf(srcRoot), dst = bonesOf(dstRoot);
  const keys = [...dst.keys()].filter((k) => src.has(k));
  // order keys parent-first
  const depth = (b) => { let d = 0; while (b.parent) { d++; b = b.parent; } return d; };
  keys.sort((a, b) => depth(dst.get(a)) - depth(dst.get(b)));

  // rest poses
  const srcMixer = new THREE.AnimationMixer(srcRoot);
  // remember the source's rest transforms the first time we see it (Skeleton.pose() ignores armature scale/rotation)
  if (!srcRoot.userData.__rest) { const r = []; srcRoot.traverse((o) => { if (o.isBone || (!o.isMesh && o.name)) r.push([o, o.position.clone(), o.quaternion.clone()]); }); srcRoot.userData.__rest = r; }
  const resetSrc = () => { for (const [o, p, q] of srcRoot.userData.__rest) { o.position.copy(p); o.quaternion.copy(q); } };
  resetSrc();
  if (srcRestClip) { const a = srcMixer.clipAction(srcRestClip); a.play(); srcMixer.setTime(0); a.stop(); }
  srcRoot.updateMatrixWorld(true);
  const sRestQ = {}, sRestP = {};
  for (const k of keys) { sRestQ[k] = new THREE.Quaternion(); sRestP[k] = new THREE.Vector3(); worldIn(srcRoot, src.get(k), sRestQ[k], sRestP[k]); }
  dstRoot.updateMatrixWorld(true); // dst must be a fresh copy, still in its rest pose
  const dRestQ = {}, dRestP = {}, dParentQ = {}, dParentM = {};
  for (const k of keys) {
    const b = dst.get(k); dRestQ[k] = new THREE.Quaternion(); dRestP[k] = new THREE.Vector3(); worldIn(dstRoot, b, dRestQ[k], dRestP[k]);
    // parent's world (relative to root) at rest, used when the parent is not a matched bone
    const pm = new THREE.Matrix4().copy(dstRoot.matrixWorld).invert().multiply(b.parent.matrixWorld); dParentM[k] = pm;
    const pq = new THREE.Quaternion(); pm.decompose(new THREE.Vector3(), pq, new THREE.Vector3()); dParentQ[k] = pq;
  }
  // align each target bone's rest direction with the source's (fixes A-pose vs T-pose rigs)
  const CHILD = { LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightArm: 'RightForeArm', RightForeArm: 'RightHand', LeftShoulder: 'LeftArm', RightShoulder: 'RightArm', LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', LeftHand: 'LeftHandMiddle1', RightHand: 'RightHandMiddle1' };
  const C = new THREE.Quaternion();
  for (const k of keys) {
    const ck = CHILD[k]; if (!ck || !keys.includes(ck)) continue;
    const ds = sRestP[ck].clone().sub(sRestP[k]).normalize(), dd = dRestP[ck].clone().sub(dRestP[k]).normalize();
    C.setFromUnitVectors(dd, ds); dRestQ[k].premultiply(C);
  }
  const hipK = keys.find((k) => k === 'Hips');
  const hipScale = hipK ? dRestP[hipK].y / Math.max(1e-4, sRestP[hipK].y) : 1;
  const dName = (k) => dst.get(k).name;
  if (window.__rtdbg) console.log('rtdbg', JSON.stringify({ s: sRestP.Hips?.toArray().map(v=>+v.toFixed(3)), d: dRestP.Hips?.toArray().map(v=>+v.toFixed(3)), hipScale, keys: keys.length, pm: dParentM.Hips?.elements.map(v=>+v.toFixed(3)) }));

  return function retarget(clip, { fps = 30, inPlace = false } = {}) {
    const times = []; const n = Math.max(2, Math.round(clip.duration * fps) + 1);
    for (let i = 0; i < n; i++) times.push((clip.duration * i) / (n - 1));
    const qv = Object.fromEntries(keys.map((k) => [k, new Float32Array(n * 4)]));
    const hv = new Float32Array(n * 3);
    srcMixer.stopAllAction(); resetSrc();
    const act = srcMixer.clipAction(clip); act.play();
    const sQ = new THREE.Quaternion(), sP = new THREE.Vector3(), D = new THREE.Quaternion(), W = {}, inv = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      srcMixer.setTime(Math.min(times[i], clip.duration - 1e-4)); /* the exact end wraps to frame 0 */ srcRoot.updateMatrixWorld(true);
      for (const k of keys) {
        worldIn(srcRoot, src.get(k), sQ, sP);
        D.copy(sQ).multiply(inv.copy(sRestQ[k]).invert());
        const w = (W[k] ||= new THREE.Quaternion()).copy(D).multiply(dRestQ[k]);
        const parentKey = boneKey(dst.get(k).parent.name);
        const pq = W[parentKey] && keys.includes(parentKey) ? W[parentKey] : dParentQ[k];
        const local = inv.copy(pq).invert().multiply(w);
        local.toArray(qv[k], i * 4);
        if (k === hipK) {
          const dp = sP.sub(sRestP[k]).multiplyScalar(hipScale);
          if (inPlace) { dp.x = 0; dp.z = 0; }
          const wp = dRestP[k].clone().add(dp);
          // into parent-local space
          const lp = wp.applyMatrix4(dParentM[k].clone().invert());
          lp.toArray(hv, i * 3);
        }
      }
    }
    act.stop(); srcMixer.uncacheClip(clip);
    const tracks = keys.map((k) => new THREE.QuaternionKeyframeTrack(dName(k) + '.quaternion', times, qv[k]));
    if (hipK) tracks.push(new THREE.VectorKeyframeTrack(dName(hipK) + '.position', times, hv));
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  };
}
