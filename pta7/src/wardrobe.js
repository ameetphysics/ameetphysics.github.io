// Puts a new head of hair, a beard and other clothes on one of the leads. Everybody in the cast shares one face layout and one
// skeleton, so a haircut is another person's hair fitted around your own face, and an outfit is another person's clothes
// refitted to your own bones, with their skin turned into yours. The result is a body like any other in character.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { bodyOf } from './character.js';
import { clamp } from './util.js';

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const oval = (u, v, cu, cv, ru, rv, soft = 0.25) => 1 - smooth(1 - soft, 1 + soft, Math.hypot((u - cu) / ru, (v - cv) / rv));
const parts = (body) => { const out = {}; body.scene.traverse((o) => { if (o.isMesh) out[o.material.name] = o; }); return out; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// ---------- pictures ----------
let pad = null;
function pixels(tex, size) {
  pad ||= document.createElement('canvas'); pad.width = pad.height = size; const g = pad.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, size, size); g.drawImage(tex.image, 0, 0, size, size); return g.getImageData(0, 0, size, size).data;
}
function picture(data, size, like) {
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size); t.colorSpace = like.colorSpace; t.wrapS = like.wrapS; t.wrapT = like.wrapT; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const lumAt = (d, i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
// average colour of a few patches of a picture (u, v, half size), leaving out anything much darker than the rest
function tone(d, S, spots) {
  const c = [0, 0, 0]; let n = 0; for (const [u, v, r] of spots) for (let y = Math.floor((v - r) * S); y < (v + r) * S; y += 2) for (let x = Math.floor((u - r) * S); x < (u + r) * S; x += 2) { const i = (y * S + x) * 4; c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; n++; } return c.map((q) => q / n);
}
const CHEEKS = [[0.4, 0.355, 0.02], [0.6, 0.355, 0.02]], NECK = [[0.42, 0.53, 0.02], [0.58, 0.53, 0.02]];
// the corner of a face picture that holds the mouth and the eyes
const inside = (u, v) => u < 0.145 && v > 0.6 || u < 0.22 && v > 0.81 || u < 0.345 && v > 0.85;
const EYE17 = [0.19, 0.715], EYE = [0.263, 0.932];
const insideOf = (id) => id === 'Male_Adult_17' ? (u, v) => u < 0.14 && v > 0.6 || u < 0.2 && v > 0.82 || Math.hypot(u - EYE17[0], v - EYE17[1]) < 0.062 : inside; // his eyes are drawn somewhere else
// 0..1: how much of a pixel is hair (dark against that person's skin, or simply not skin-coloured)
const hairness = (d, i, skin) => 1 - smooth(skin * 0.36, skin * 0.68, lumAt(d, i));

// Two people in the cast wear a hat that is part of their head: where it lies on the picture.
export const HATS = { cap: 'Male_Adult_17', beanie: 'Delivery_Male_01' };
const isHat = { cap: (u, v) => v > 0.69 && !insideOf(HATS.cap)(u, v) || v < 0.26 && Math.abs(u - 0.5) > 0.18, beanie: (u, v) => { const a = Math.abs(u - 0.5); return v < (a < 0.23 ? 0.17 + 0.16 * Math.pow(a / 0.23, 1.6) : 0.33 + (a - 0.23) * 0.2); } };

// ---------- meshes ----------
// Move a mesh from one skeleton to another: every point keeps its place relative to the bones that carry it.
function refit(mesh, to) {
  const g = mesh.geometry.clone(), S = mesh.skeleton, T = to.skeleton, p = g.attributes.position, nm = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = p.count;
  const map = S.bones.map((b) => Math.max(0, T.bones.findIndex((q) => q.name === b.name))), M = S.bones.map((b, i) => to.bindMatrix.clone().invert().multiply(T.boneInverses[map[i]].clone().invert()).multiply(S.boneInverses[i]).multiply(mesh.bindMatrix));
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), I = new Uint16Array(n * 4), v = new THREE.Vector3(), q = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i); q.fromBufferAttribute(nm, i); a.set(0, 0, 0); b.set(0, 0, 0); let ws = 0;
    for (let k = 0; k < 4; k++) { const j = si.getComponent(i, k), w = sw.getComponent(i, k); I[i * 4 + k] = map[j]; if (!w) continue; ws += w; a.addScaledVector(V.copy(v).applyMatrix4(M[j]), w); b.addScaledVector(V.copy(q).transformDirection(M[j]), w); }
    a.divideScalar(ws || 1).toArray(P, i * 3); b.normalize().toArray(N, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); return g;
}
const V = new THREE.Vector3();
// add another mesh's points and triangles to a mesh on the same skeleton
function join(g, h) {
  const n = g.attributes.position.count, used = new Map(), ix = []; for (let i = 0; i < h.index.count; i++) { const a = h.index.getX(i); if (!used.has(a)) used.set(a, n + used.size); ix.push(used.get(a)); }
  for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]]) { const a = g.attributes[k], b = h.attributes[k], T = k === 'skinIndex' ? Uint16Array : Float32Array, o = new T((n + used.size) * w); for (let i = 0; i < n; i++) for (let e = 0; e < w; e++) o[i * w + e] = a.getComponent(i, e); for (const [i, j] of used) for (let e = 0; e < w; e++) o[j * w + e] = b.getComponent(i, e); g.setAttribute(k, new THREE.BufferAttribute(o, w)); }
  g.setIndex([...g.index.array, ...ix]);
}
// how far each point of a borrowed head has to move to become your own face, spread smoothly over its hair
function faceFrom(own, head, others, neck) {
  const A = own.attributes, H = head.attributes, cells = new Map(), key = (u, v) => Math.floor(u * 100) * 1000 + Math.floor(v * 100), tol = 0.0035, exact = new Map(), from = [], move = [];
  for (let i = 0; i < A.uv.count; i++) { const k = key(A.uv.getX(i), A.uv.getY(i)); (cells.get(k) || cells.set(k, []).get(k)).push(i); }
  for (let i = 0; i < H.uv.count; i++) {
    const u = H.uv.getX(i), v = H.uv.getY(i); let best = -1, bd = 0.05; // the two eyes share one spot in the picture: take the nearest
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const j of cells.get(key(u + a * 0.01, v + b * 0.01)) || []) if (Math.abs(A.uv.getX(j) - u) < tol && Math.abs(A.uv.getY(j) - v) < tol) { const d = Math.hypot(A.position.getX(j) - H.position.getX(i), A.position.getY(j) - H.position.getY(i), A.position.getZ(j) - H.position.getZ(i)); if (d < bd) { bd = d; best = j; } }
    if (best < 0) continue; const face = Math.max(oval(u, v, 0.5, 0.36, 0.25, 0.25, 0.12), inside(u, v) ? 1 : 0, neck ? (v < 0.62 ? smooth(0.4, 0.46, v) * (1 - smooth(CUT + 0.01, CUT + 0.09, v)) : 0) : v < 0.6 ? smooth(0.42, 0.5, v) : 0); if (face < 0.02) continue;
    const d = [0, 1, 2].map((k) => A.position.getComponent(best, k) - H.position.getComponent(i, k)); exact.set(i, [face, d, best]); if (face > 0.9 && i % 2 === 0) { from.push(H.position.getX(i), H.position.getY(i), H.position.getZ(i)); move.push(...d); }
  }
  const spread = (x, y, z, out) => { let w = 0; out[0] = out[1] = out[2] = 0; for (let k = 0; k < from.length; k += 3) { const a = from[k] - x, b = from[k + 1] - y, c = from[k + 2] - z, q = a * a + b * b + c * c + 1e-6, e = 1 / (q * q); w += e; out[0] += move[k] * e; out[1] += move[k + 1] * e; out[2] += move[k + 2] * e; } out[0] /= w; out[1] /= w; out[2] /= w; }, o = [0, 0, 0], n = new THREE.Vector3();
  for (const g of others) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { spread(p.getX(i), p.getY(i), p.getZ(i), o); p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]); } }
  const p = H.position; for (let i = 0; i < p.count; i++) { spread(p.getX(i), p.getY(i), p.getZ(i), o); const e = exact.get(i), f = e ? e[0] : 0; p.setXYZ(i, ...[0, 1, 2].map((k) => p.getComponent(i, k) + (e ? e[1][k] * f + o[k] * (1 - f) : o[k]))); if (f > 0.5) { n.fromBufferAttribute(A.normal, e[2]).normalize(); H.normal.setXYZ(i, n.x, n.y, n.z); } }
}

// what to multiply one person's skin by to get another's, measured patch by patch wherever both show skin
function match(a, d, S, la, ld) {
  const n = 24, step = S / n, cells = [];
  for (let y = 0; y < 15; y++) for (let x = 0; x < n; x++) { if (y < 10 && Math.hypot((x + 0.5) / n - 0.5, ((y + 0.5) / n - 0.34) * 1.1) > 0.18) continue; const p = [0, 0, 0], q = [0, 0, 0]; let c = 0, all = 0; for (let e = 1; e < step; e += 4) for (let f = 1; f < step; f += 4) { const i = (Math.floor(y * step + e) * S + Math.floor(x * step + f)) * 4; all++; if (lumAt(a, i) < la * 0.45 || lumAt(d, i) < ld * 0.45) continue; c++; for (let b = 0; b < 3; b++) { p[b] += a[i + b]; q[b] += d[i + b]; } } if (c > all * 0.6) cells.push([(x + 0.5) / n, (y + 0.5) / n, p.map((v, b) => v / q[b])]); }
  const G = new Float32Array(n * n * 3); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let w = 0; const o = [0, 0, 0]; for (const [u, v, r] of cells) { const e = (u - (x + 0.5) / n) ** 2 + (v - (y + 0.5) / n) ** 2 + 0.0006, f = 1 / (e * e); w += f; for (let b = 0; b < 3; b++) o[b] += r[b] * f; } for (let b = 0; b < 3; b++) G[(y * n + x) * 3 + b] = w ? o[b] / w : 1; }
  return (u, v, o) => { const X = clamp(u * n - 0.5, 0, n - 1.001), Y = clamp(v * n - 0.5, 0, n - 1.001), i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j; for (let b = 0; b < 3; b++) { const at = (x, y) => G[(y * n + x) * 3 + b]; o[b] = (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g; } };
}
// blur a mask in place: r pixels each way, along rows and then columns
function soften(m, S, r) { const t = new Float32Array(S); for (const [a, b] of [[1, S], [S, 1]]) for (let l = 0; l < S; l++) { let q = 0; for (let e = -r; e < S; e++) { if (e + r < S) q += m[l * b + (e + r) * a]; if (e - r - 1 >= 0) q -= m[l * b + (e - r - 1) * a]; if (e >= 0) t[e] = q / (2 * r + 1); } for (let e = 0; e < S; e++) m[l * b + e * a] = t[e]; } }
// keep only some of a mesh's triangles
function only(g, test) { const uv = g.attributes.uv, ix = g.index, out = []; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2); if (test((uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3, (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3, a)) out.push(a, b, c); } g.setIndex(out); return g; }
// The bottom of the neck belongs with the clothes: a V-neck shows more of you than a crew neck. The piece comes from whoever
// the clothes were made for, meets your own neck at the top and is painted in your skin.
const CUT = 0.5;
function neckOf(own, fit) {
  const A = parts(own), F = parts(bodyOf(fit)), T = F.head.material.map, S = T.image.width, f = pixels(T, S), lf = lumAt(tone(f, S, CHEEKS), 0), mine = fit === own.id;
  const g = mine ? A.head.geometry.clone() : refit(F.head, A.head); if (!mine) faceFrom(A.head.geometry, g, [], true);
  only(g, (u, v) => { if (v < CUT || inside(u, v)) return false; const i = (Math.min(S - 1, Math.floor(v * S)) * S + Math.min(S - 1, Math.floor(u * S))) * 4; return v < 0.62 || lumAt(f, i) > lf * 0.45; });
  const m = A.head.material.clone(); m.name = 'neck'; m.normalMap = null; const out = { mesh: [g, m], geo: [g], tex: [] };
  if (!mine) {
    const a = pixels(A.head.material.map, S), la = lumAt(tone(a, S, CHEEKS), 0), k = match(a, f, S, la, lf), q = [1, 1, 1];
    for (let y = Math.floor(S * 0.44); y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, u = x / S, v = y / S, w = smooth(CUT + 0.01, CUT + 0.07, v); k(u, Math.min(v, 0.58), q); for (let e = 0; e < 3; e++) f[i + e] = a[i + e] * (1 - w) + Math.min(255, f[i + e] * q[e]) * w; }
    m.map = picture(new Uint8ClampedArray(f), S, T); out.tex.push(m.map);
  }
  return out;
}

// ---------- the head ----------
// spec: { hair: whose haircut (null: your own), color: hair colour, beard: whose beard, close: 0..1 how far the sides are taken down }
function headOf(own, spec) {
  const A = parts(own), D = spec.hair && spec.hair !== own.id ? parts(bodyOf(spec.hair)) : null, src = D || A, out = { geo: [], tex: [] };
  const head = D ? refit(D.head, A.head) : A.head.geometry.clone(), hair = src.hair ? (D ? refit(D.hair, A.head) : A.hair.geometry) : null;
  if (D) faceFrom(A.head.geometry, head, hair ? [hair] : []);
  const mouth = insideOf(spec.hair), moved = D && spec.hair === 'Male_Adult_17', n = head.attributes.position.count; if (D) { only(head, (u, v) => !mouth(u, v)); const z = boneAt(A.head, 'LeftEye').z - 0.1, p = A.head.geometry.attributes.position; join(head, only(A.head.geometry.clone(), (u, v, i) => inside(u, v) && p.getZ(i) > z)); if (moved) { const q = head.attributes.uv; for (let i = n; i < q.count; i++) if (q.getY(i) > 0.85 && q.getX(i) > 0.2) q.setXY(i, q.getX(i) + EYE17[0] - EYE[0], q.getY(i) + EYE17[1] - EYE[1]); } }
  const mapA = A.head.material.map, S = mapA.image.width, a = pixels(mapA, S), d = D ? pixels(D.head.material.map, S) : a, o = new Uint8ClampedArray(a.length), B = spec.beard && parts(bodyOf(spec.beard)), b = B && pixels(B.head.material.map, S);
  const la = lumAt(tone(a, S, CHEEKS), 0), ld = lumAt(tone(d, S, CHEEKS), 0), lb = b && lumAt(tone(b, S, CHEEKS), 0), k = D && match(a, d, S, la, ld), kk = [1, 1, 1], dye = spec.color && rgb(spec.color), HD = new Float32Array(S * S);
  // how bright the hair is on average, so that a dye keeps its strands and shading
  let hl = 0, hn = 0; for (let y = 0; y < S * 0.42; y += 3) for (let x = 0; x < S; x += 3) { const i = (y * S + x) * 4, u = x / S; if (Math.abs(u - 0.5) < 0.25) continue; if (d[i] + d[i + 1] + d[i + 2] < 6) continue; if (hairness(d, i, ld) > 0.9) { hl += lumAt(d, i); hn++; } } hl = hl / Math.max(1, hn) || 30;
  const cloth = spec.hatC && rgb(spec.hatC), onHat = spec.hat && isHat[spec.hat], tint = (r, g, c, l, m, dye0 = dye) => { const dye = dye0; if (!dye) return [r, g, c]; const q = Math.pow(clamp(l / m, 0.3, 1.5), 0.6); return [dye[0] * q, dye[1] * q, dye[2] * q]; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const j = y * S + x, i = j * 4, u = (x + 0.5) / S, v = (y + 0.5) / S; if (mouth(u, v)) continue;
    HD[j] = v > 0.72 ? (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 90 ? 1 : 0) : v > 0.24 && Math.abs(u - 0.5) < 0.22 && spec.hat ? 0 : hairness(d, i, ld) * (1 - oval(u, v, 0.5, 0.35, 0.15, 0.165, 0.12)) * (1 - oval(u, v, 0.5, 0.5, 0.24, 0.09, 0.2));
  }
  if (dye) soften(HD, S, 3);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const j = y * S + x, i = j * 4, u = (x + 0.5) / S, v = (y + 0.5) / S; o[i + 3] = 255;
    if (mouth(u, v)) { const q = moved && v < 0.8 && Math.hypot(u - EYE17[0], v - EYE17[1]) < 0.062 ? (Math.round(y + (EYE[1] - EYE17[1]) * S) * S + Math.round(x + (EYE[0] - EYE17[0]) * S)) * 4 : i; o[i] = a[q]; o[i + 1] = a[q + 1]; o[i + 2] = a[q + 2]; continue; } // mouth and eyes
    const core = oval(u, v, 0.5, 0.35, 0.15, 0.165, 0.12), hd = HD[j], top = D && hair && own.sex === 'm' ? 0.45 + 0.55 * smooth(0.02, 0.24, v) : 1, ha = D ? Math.max(hairness(a, i, la) * (1 - core), v < 0.46 ? 1 - oval(u, v, 0.5, 0.35, 0.19, 0.185, 0.12) : 0) : 0;
    let r = a[i], g = a[i + 1], c = a[i + 2];
    if (D && ha > 0) { k(u, v, kk); const f = ha * (v > 0.44 ? 1 - smooth(0.44, 0.56, v) * smooth(0.12, 0.2, u) * smooth(0.12, 0.2, 1 - u) : 1); r += (d[i] * kk[0] - r) * f; g += (d[i + 1] * kk[1] - g) * f; c += (d[i + 2] * kk[2] - c) * f; }
    if (hd > 0) { const t = tint(d[i], d[i + 1], d[i + 2], lumAt(d, i), hl, onHat && onHat(u, v) ? cloth : dye); r += (t[0] - r) * hd; g += (t[1] - g) * hd; c += (t[2] - c) * hd; }
    r *= top; g *= top; c *= top; // hair hides the scalp from the light
    if (D) HD[j] = Math.max(hd, ha); // from here on: where the picture is not your own
    if (b) { // another man's beard, in your hair colour
      const low = oval(u, v, 0.5, 0.455, 0.235, 0.155, 0.18) * smooth(0.355, 0.385, v) * (1 - oval(u, v, 0.5, 0.404, 0.052, 0.024, 0.3)) * (1 - oval(u, v, 0.5, 0.352, 0.045, 0.02, 0.4)), w = low * (1 - smooth(lb * 0.34, lb * 0.72, lumAt(b, i)));
      if (w > 0) { const t = dye ? tint(0, 0, 0, lumAt(b, i), lb * 0.3) : [b[i] * 0.62, b[i + 1] * 0.6, b[i + 2] * 0.6]; r += (t[0] - r) * w; g += (t[1] - g) * w; c += (t[2] - c) * w; }
    }
    o[i] = r; o[i + 1] = g; o[i + 2] = c;
  }
  const m = A.head.material.clone(); m.map = picture(o, S, mapA); out.tex.push(m.map); out.geo.push(head);
  if (D && A.head.material.normalMap && D.head.material.normalMap) { const nA = A.head.material.normalMap, N = nA.image.width, x = pixels(nA, N), z = pixels(D.head.material.normalMap, N); for (let j = 0; j < N * N; j++) { const q = HD[Math.floor(Math.floor(j / N) * S / N) * S + Math.floor((j % N) * S / N)]; for (let e = 0; e < 3; e++) x[j * 4 + e] += (z[j * 4 + e] - x[j * 4 + e]) * q; } m.normalMap = picture(x, N, nA); out.tex.push(m.normalMap); }
  out.head = [head, m];
  if (hair) {
    const hm = THREE.MeshStandardMaterial.prototype.copy.call(new THREE.MeshPhysicalMaterial(), src.hair.material); hm.specularIntensity = 0.25; { const T = src.hair.material.map, W = T.image.width, e = pixels(T, W), keep = lashes(hair, W); let l = 0, n = 0; const mid = [0, 0, 0]; for (let i = 0; i < e.length; i += 16) if (e[i + 3] > 128 && !keep[i >> 2] && lumAt(e, i) > 6) { l += lumAt(e, i); for (let c = 0; c < 3; c++) mid[c] += e[i + c]; n++; } n ||= 1; l /= n; for (let c = 0; c < 3; c++) mid[c] /= n; for (let i = 0; i < e.length; i += 4) { if (keep[i >> 2]) continue; const q = lumAt(e, i), t = e[i + 3] < 8 || q < l * 0.5 ? (dye ? tint(0, 0, 0, l * 0.6, l) : mid.map((c) => c * 0.4)) : tint(e[i], e[i + 1], e[i + 2], q, l); /* no bare black where the picture ran out */ e[i] = t[0]; e[i + 1] = t[1]; e[i + 2] = t[2]; } hm.map = picture(new Uint8ClampedArray(e), W, T); out.tex.push(hm.map); }
    out.hair = [hair, hm]; if (D) out.geo.push(hair);
  }
  return out;
}
// eyelashes and earrings are drawn on the same picture as the hair: find the small separate pieces and leave their patch alone
function lashes(g, W) {
  const p = g.attributes.position, uv = g.attributes.uv, ix = g.index, par = Uint16Array.from({ length: p.count }, (_, i) => i), f = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, seen = {}, box = {}, out = new Uint8Array(W * W);
  for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(4) + p.getY(i).toFixed(4) + p.getZ(i).toFixed(4); if (seen[k] === undefined) seen[k] = i; else par[f(i)] = f(seen[k]); }
  for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); par[f(a)] = f(ix.getX(i + 1)); par[f(a)] = f(ix.getX(i + 2)); }
  for (let i = 0; i < p.count; i++) { const b = box[f(i)] ||= { u0: 1, u1: 0, v0: 1, v1: 0, z: 0, n: 0 }; b.n++; b.u0 = Math.min(b.u0, uv.getX(i)); b.u1 = Math.max(b.u1, uv.getX(i)); b.v0 = Math.min(b.v0, uv.getY(i)); b.v1 = Math.max(b.v1, uv.getY(i)); }
  for (const b of Object.values(box)) if ((b.u1 - b.u0) < 0.14 && (b.v1 - b.v0) < 0.14) for (let y = Math.floor(b.v0 * W) - 2; y < b.v1 * W + 2; y++) for (let x = Math.floor(b.u0 * W) - 2; x < b.u1 * W + 2; x++) if (x >= 0 && y >= 0 && x < W && y < W) out[y * W + x] = 1;
  return out;
}

// ---------- the clothes ----------
function bodyWith(own, fit, skin) {
  const A = parts(own), B = parts(bodyOf(fit)), g = refit(B.body, A.body), T = B.body.material.map, S = T.image.width, d = pixels(T, S), hands = handMask(B.body, S, skin);
  const x = tone(pixels(A.head.material.map, 512), 512, NECK), y = [0, 0, 0]; let n = 0; for (let j = 0; j < hands.length; j += 5) if (hands[j] === 2) { for (let e = 0; e < 3; e++) y[e] += d[j * 4 + e]; n++; } for (let e = 0; e < 3; e++) y[e] /= n || 1; const ly = lumAt(y, 0), k = x.map((q, i) => q / y[i] * 1.08);
  for (let j = 0; j < hands.length; j++) {
    if (!hands[j]) continue; const i = j * 4, r = d[i], gg = d[i + 1], b = d[i + 2]; let w = 1;
    if (hands[j] === 1) { const cr = r / (gg + 1), cb = gg / (b + 1), yr = y[0] / y[1], yb = y[1] / y[2]; w = (1 - smooth(0.14, 0.3, Math.abs(cr / yr - 1))) * (1 - smooth(0.16, 0.36, Math.abs(cb / yb - 1))) * smooth(ly * 0.3, ly * 0.5, lumAt(d, i)); } // bare arms and legs, but not the cloth next to them
    w *= smooth(0.12, 0.24, (Math.max(r, gg, b) - Math.min(r, gg, b)) / (Math.max(r, gg, b) + 1)); // a white cuff is not skin
    for (let e = 0; e < 3; e++) d[i + e] += (d[i + e] * k[e] - d[i + e]) * w;
  }
  const m = B.body.material.clone(); m.map = picture(new Uint8ClampedArray(d), S, T); return { geo: g, mat: m, tex: [m.map] };
}
// which part of a clothes picture lies on the hands (2) or on arms, legs and chest that may be bare (1)
function handMask(mesh, S, skin = 'arms') {
  const g = mesh.geometry, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, ix = g.index, names = mesh.skeleton.bones.map((b) => /Hand/.test(b.name) ? 2 : (/Leg|Foot|Toe/.test(b.name) ? /legs/ : /Arm|Shoulder|Spine2/.test(b.name) ? /arms/ : /!/).test(skin) ? 1 : 0), out = new Uint8Array(S * S), kind = (i) => { let b = 0, w = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > w) { w = sw.getComponent(i, k); b = si.getComponent(i, k); } return names[b]; };
  for (let t = 0; t < ix.count; t += 3) {
    const q = [0, 1, 2].map((e) => ix.getX(t + e)), h = q.every((i) => kind(i) === 2) ? 2 : q.some((i) => kind(i)) ? 1 : 0, X = q.map((i) => uv.getX(i) * S), Y = q.map((i) => uv.getY(i) * S), x0 = Math.max(0, Math.floor(Math.min(...X)) - 3), x1 = Math.min(S - 1, Math.max(...X) + 3), y0 = Math.max(0, Math.floor(Math.min(...Y)) - 3), y1 = Math.min(S - 1, Math.max(...Y) + 3), ar = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (!h || Math.abs(ar) < 1e-6) continue;
    const E = [[0, 1, 2], [1, 2, 0], [2, 0, 1]].map(([a, b]) => { const l = Math.hypot(X[b] - X[a], Y[b] - Y[a]) || 1, s = Math.sign(ar); return [-(Y[b] - Y[a]) / l * s, (X[b] - X[a]) / l * s, a]; }), grow = 3;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (E.every(([nx, ny, a]) => (x + 0.5 - X[a]) * nx + (y + 0.5 - Y[a]) * ny > -grow)) { const j = y * S + x; if (out[j] < h) out[j] = h; }
  }
  return out;
}

// a hat on its own, for somebody whose hair shows under it
function hatOn(own, kind, color) {
  const A = parts(own), D = parts(bodyOf(HATS[kind])), g = refit(D.head, A.head), T = D.head.material.map, S = T.image.width, m = D.head.material.clone(), p = g.attributes.position; m.name = 'hat'; only(g, isHat[kind]);
  const at = own.id === 'Female_Party_02' ? boneAt(A.head, 'Head') : null; if (at) for (let i = 0; i < p.count; i++) p.setXYZ(i, at.x + (p.getX(i) - at.x) * 1.03, at.y + (p.getY(i) - at.y) * 1.02 + 0.004, at.z + (p.getZ(i) - at.z) * 1.04);
  const out = { mesh: [g, m], junk: [g, m] }; if (color) { const d = pixels(T, S), c = rgb(color); let l = 0, n = 0; const on = (x, y) => isHat[kind]((x + 0.5) / S, (y + 0.5) / S); for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) if (on(x, y) && lumAt(d, (y * S + x) * 4) > 12) { l += lumAt(d, (y * S + x) * 4); n++; } l /= n || 1; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, q = Math.pow(clamp(lumAt(d, i) / l, 0.3, 1.5), 0.6); for (let e = 0; e < 3; e++) d[i + e] = c[e] * q; } m.map = picture(new Uint8ClampedArray(d), S, T); out.junk.push(m.map); }
  return out;
}
const boneAt = (mesh, name) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[mesh.skeleton.bones.findIndex((b) => b.name === name)].clone().invert()).applyMatrix4(mesh.bindMatrix.clone().invert());

// ---------- glasses ----------
// Bent around this face: lenses over the eyes, arms back to the ears.
const RIMS = {
  shades: { w: 0.0275, h: 0.0205, p: 3.4, tilt: 0.12, r: 0.0026, frame: '#111113', lens: '#0a0b0d', drop: 0.002 },
  aviators: { w: 0.0285, h: 0.0245, p: 2.5, tilt: 0.3, r: 0.0011, frame: '#b9975a', lens: '#20251f', drop: 0.006 },
  specs: { w: 0.0245, h: 0.0215, p: 2.15, tilt: 0, r: 0.0014, frame: '#2a2320', lens: null, drop: 0.002 },
};
export const GLASSES = Object.keys(RIMS);
const LONG = ['Female_Adult_08', 'Female_Adult_05']; // cuts that hang over the ears
function glasses(own, kind, covered) {
  const A = parts(own), F = RIMS[kind], l = boneAt(A.head, 'LeftEye'), r = boneAt(A.head, 'RightEye'), cx = (l.x + r.x) / 2, y0 = (l.y + r.y) / 2 - F.drop, half = Math.abs(l.x - r.x) / 2, P = A.head.geometry.attributes.position, z = Math.max(l.z, r.z);
  const U = A.head.geometry.attributes.uv; const side = [0, 0, 0]; let nose = -9; for (let i = 0; i < P.count; i++) { if (Math.abs(U.getX(i) - 0.5) > 0.27 || U.getY(i) > 0.45) continue; // skin only, not the curls beside it
    const y = P.getY(i), x = Math.abs(P.getX(i) - cx); const d = z - P.getZ(i); if (Math.abs(y - y0) < 0.02 && d > 0 && d < 0.09) { const k = d < 0.03 ? 0 : d < 0.06 ? 1 : 2; side[k] = Math.max(side[k], x); } if (Math.abs(y - y0 + 0.004) < 0.006 && x < 0.006) nose = Math.max(nose, P.getZ(i)); }
  [2.2, 2.4, 2.53].forEach((k, i) => { side[i] = Math.min(side[i], half * k); }); // her curls are partly in the head mesh
  const front = nose + 0.0035, ex = Math.max(half + 0.001, F.w + 0.007), bend = (x) => front - (x - 0) ** 2 * 3.1, G = [], col = new THREE.Color(), paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); col.set(c); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); G.push(g); };
  const ring = (s, k = 1, n = 40) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), e = 2 / F.p, x = Math.sign(c) * Math.abs(c) ** e * F.w * k, y = Math.sign(q) * Math.abs(q) ** e * F.h * k, X = ex + x * (1 + F.tilt * (y / F.h) * 0.5) - F.tilt * 0.006 * (1 - y / F.h) * 0.5; return new THREE.Vector3(s * X, y, bend(X)); });
  const tube = (pts, rad, c, closed = false, n = 40) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), n, rad, 6, closed), c);
  for (const s of [-1, 1]) {
    tube(ring(s), F.r, F.frame, true, 56);
    if (F.lens) { const R0 = ring(s, 0.99), v = [], c = R0.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / R0.length); c.z += 0.0014; for (let i = 0; i < R0.length; i++) { const a = R0[i], b = R0[(i + 1) % R0.length]; v.push(...(s > 0 ? [c, a, b] : [c, b, a]).flatMap((q) => [q.x, q.y, q.z])); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); paint(g, F.lens); }
    const hx = ex + F.w * 0.98, hy = F.h * 0.45, [w0, w1, w2] = side.map((w) => Math.max(w + 0.0015, hx - 0.004)), back = z - front - 0.088; // the arms follow the temple, and stop where long hair covers them
    const arm = [new THREE.Vector3(s * hx, hy, bend(hx)), new THREE.Vector3(s * Math.max(w0, hx), hy, z - 0.018), new THREE.Vector3(s * w1, hy, z - 0.045)]; if (!covered) arm.push(new THREE.Vector3(s * w2, hy - 0.002, front + back * 0.92), new THREE.Vector3(s * (w2 - 0.004), hy - 0.018, front + back * 1.06));
    tube(arm, Math.max(0.0016, F.r * 0.85), F.frame, false, 30);
  }
  const ix = ex - F.w * 0.97; tube([new THREE.Vector3(-ix, F.h * 0.25, bend(ix)), new THREE.Vector3(0, F.h * 0.42, front + 0.001), new THREE.Vector3(ix, F.h * 0.25, bend(ix))], F.r, F.frame, false, 12); if (kind === 'aviators') tube([new THREE.Vector3(-ix - 0.004, F.h * 0.86, bend(ix)), new THREE.Vector3(0, F.h * 0.84, front), new THREE.Vector3(ix + 0.004, F.h * 0.86, bend(ix))], F.r, F.frame, false, 12);
  const g = mergeGeometries(G); G.forEach((q) => q.dispose()); g.translate(cx, y0, 0); const n = g.attributes.position.count, head = A.head.skeleton.bones.findIndex((b) => b.name === 'Head'), I = new Uint16Array(n * 4), W = new Float32Array(n * 4); for (let i = 0; i < n; i++) { I[i * 4] = head; W[i * 4] = 1; } g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'aviators' ? 0.25 : 0.3, metalness: kind === 'aviators' ? 0.4 : 0.05, side: THREE.DoubleSide }); m.name = 'glasses'; return { mesh: [g, m], junk: [g, m] };
}

// ---------- put together ----------
export const needs = (spec) => [spec.fit, spec.hair, spec.beard, HATS[spec.hat]].filter(Boolean);
let serial = 0;
export function tailor(ownId, spec) {
  const own = bodyOf(ownId), A = parts(own), scene = SkeletonUtils.clone(own.scene), M = {}, junk = []; let hat = null; if (spec.hat) { if (own.sex === 'm') spec = { ...spec, hair: HATS[spec.hat] }; else { hat = spec.hat; spec = { ...spec, hat: null, hair: 'Female_Adult_07' }; } } // his head goes under the hat, her hair is tied back below it
  scene.traverse((o) => { if (o.isMesh) M[o.material.name] = o; });
  if (spec.hair && spec.hair !== ownId || spec.color || spec.beard) {
    const h = headOf(own, spec); M.head.geometry = h.head[0]; M.head.material = h.head[1]; junk.push(...h.geo, ...h.tex, h.head[1]);
    if (h.hair) { if (!M.hair) { M.hair = new THREE.SkinnedMesh(h.hair[0], h.hair[1]); M.hair.name = 'hair'; M.head.parent.add(M.hair); M.hair.bind(M.head.skeleton, A.head.bindMatrix); M.hair.castShadow = M.hair.receiveShadow = true; M.hair.frustumCulled = false; } M.hair.geometry = h.hair[0]; M.hair.material = h.hair[1]; junk.push(h.hair[1]); } else if (M.hair) M.hair.removeFromParent();
  }
  const fit = spec.fit || ownId; if (fit !== ownId || spec.hair && spec.hair !== ownId) {
    const n = neckOf(own, fit), head = M.head.geometry = M.head.geometry === A.head.geometry ? A.head.geometry.clone() : M.head.geometry, N = new THREE.SkinnedMesh(...n.mesh); junk.push(head, ...n.geo, ...n.tex, n.mesh[1]);
    const pic = pixels(parts(bodyOf(spec.hair || ownId)).head.material.map, 256), lum = lumAt(tone(pic, 256, CHEEKS), 0), loose = (u, v) => { const i = (Math.min(255, Math.floor(v * 256)) * 256 + Math.min(255, Math.floor(u * 256))) * 4; return lumAt(pic, i) < lum * 0.45 || pic[i] - pic[i + 2] > 95; }; // curls and earrings that hang apart from the head
    only(head, (u, v) => v < CUT + 0.015 || v > 0.6 && inside(u, v) || v > 0.64 && loose(u, v));
    N.name = 'neck'; M.head.parent.add(N); N.bind(M.head.skeleton, A.head.bindMatrix); N.castShadow = N.receiveShadow = true; N.frustumCulled = false;
  }
  if (fit !== ownId) { const b = bodyWith(own, spec.fit, spec.skin); M.body.geometry = b.geo; M.body.material = b.mat; junk.push(b.geo, b.mat, ...b.tex); }
  const add = (q) => { const o = new THREE.SkinnedMesh(...q.mesh); o.name = q.mesh[1].name; M.head.parent.add(o); o.bind(M.head.skeleton, A.head.bindMatrix); o.castShadow = true; o.frustumCulled = false; junk.push(...q.junk); };
  if (hat) add(hatOn(own, hat, spec.hatC)); if (spec.glasses) add(glasses(own, spec.glasses, LONG.includes(spec.hair)));
  return { ...own, id: ownId + '~' + ++serial, scene, junk };
}
