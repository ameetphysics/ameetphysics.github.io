// Street surface: roads sit one curb below the sidewalks. curbDepth() is the single source of truth for how far down,
// used by the road mesh, the curb faces and (through heightAt) by everything that stands or drives on the ground.
import { hyp } from './util.js';
import * as THREE from 'three';
import { splitCells } from './kit.js';
import { X_LINES, Z_LINES, JOG, xLineAt, LOTS, lotAt, closed, allBlocks, SIDEWALK, roadHalf, SCHUYLKILL, DELAWARE, BOUNDS } from './map.js';

export const CURB = 0.14;
const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// 0 where the street is level with the sidewalk (Penn Square, the Parkway, the bridges), 1 on ordinary streets
function sunk(x, z) {
  let k = sm(48, 58, Math.max(Math.abs(x), Math.abs(z)));                                       // City Hall and its ring road
  if (x < 20 && z < 20 && x > -640 && z > -640) k *= sm(24, 40, Math.abs(x - z));               // the Parkway cuts diagonally through the grid
  k *= sm(66, 80, hyp(x + 300, z + 300));                                                // Logan Circle
  k *= sm(-588, -574, x) * (1 - sm(684, 696, x));                                               // Kelly Drive, the bridges, the waterfront
  if (x < -480 && z < -480) k *= sm(70, 90, hyp(x + 560, z + 575));                      // Art Museum hill
  return k;
}
export function onStreet(x, z) {
  if (lotAt(x, z)) return false;
  const lx = xLineAt(x, z), lz = Math.max(-800, Math.min(800, Math.round(z / 100) * 100));
  return (Math.abs(x - lx) < roadHalf('x', lx) && Math.abs(z) < 807) || (Math.abs(z - lz) < roadHalf('z', lz) && x > -607 && x < 707);
}
export const curbDepth = (x, z) => (onStreet(x, z) ? CURB * sunk(x, z) : 0);

export function buildStreets(scene, gmat, curbMat) {
  const plane = (x0, x1, z0, z1, y = 0, order = 1) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, gmat); m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; m.renderOrder = order; m.updateMatrix(); m.matrixAutoUpdate = false; scene.add(m); };
  // sidewalks, lots and everything outside the grid
  plane(BOUNDS.x0 - 40, SCHUYLKILL.x0, BOUNDS.z0 - 40, BOUNDS.z1 + 40); plane(SCHUYLKILL.x1, -607, BOUNDS.z0 - 40, BOUNDS.z1 + 40); plane(707, DELAWARE.x0, BOUNDS.z0 - 40, BOUNDS.z1 + 40);
  plane(-607, 707, BOUNDS.z0 - 40, -807); plane(-607, 707, 807, BOUNDS.z1 + 40); plane(-606, 706, -806, 806, -CURB - 0.05, 1.5); // safety floor under the streets: drawn last, so it's only shaded where something shows it
  const P = [], N = [], I = [], CP = [], CN = [], CC = [], CI = [];
  const quad = (a, b, c, d, pos, nor, idx, n) => { const o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) nor.push(...n); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const flat = (x0, z0, x1, z1) => quad([x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], P, N, I, [0, 1, 0]);
  for (const { rect: b } of allBlocks()) { const s = SIDEWALK; flat(b.x0 - s, b.z0 - s, b.x1 + s, b.z1 + s); }
  const D = (x, z) => -CURB * sunk(x, z), S = 4;
  const curb = (ax, az, bx, bz, nx, nz) => { // face looks toward the road (n)
    const da = D(ax, az), db = D(bx, bz); if (da > -0.004 && db > -0.004) return; const o = CP.length / 3;
    CP.push(ax, 0.001, az, bx, 0.001, bz, bx, db - 0.02, bz, ax, da - 0.02, az); for (let i = 0; i < 4; i++) { CN.push(nx, 0.25, nz); const c = i < 2 ? 0.52 : 0.3; CC.push(c, c * 0.98, c * 0.94); } CI.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2);
  };
  // north-south streets run through every crossing they reach; where a lot is in the way (LOTS in map.js) they stop at its curb
  const runs = [], HZ = (z) => roadHalf('z', z);
  for (const x of X_LINES) { let a = -807; for (let j = 0; j < Z_LINES.length - 1; j++) { const z = Z_LINES[j], e = z + 100; if (!closed(x, z, x, e) && !(x === JOG.from && z === JOG.z0)) continue; if (a < z + HZ(z)) runs.push([x, a, z + HZ(z)]); a = e - HZ(e); } runs.push([x, a, 807]); }
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i][2] - runs[i][1] < 23) runs.splice(i, 1); // a crossing with no street on either side belongs to the other street
  runs.push([JOG.x, JOG.z0 + 7, JOG.z1 - 7]);
  for (const [x, r0, r1] of runs) { const h = roadHalf('x', x); for (let z = r0; z < r1 - 0.01; z += S) { const e = Math.min(r1, z + S), a = x - h, b = x + h; quad([a, D(a, z), z], [a, D(a, e), e], [b, D(b, e), e], [b, D(b, z), z], P, N, I, [0, 1, 0]); } }
  const between = (from, to, holes, f) => { let a = from; for (const [h0, h1] of holes) { if (h0 > a) for (let s = a; s < h0 - 0.01; s += S) f(s, Math.min(h0, s + S)); a = Math.max(a, h1); } if (a < to) for (let s = a; s < to - 0.01; s += S) f(s, Math.min(to, s + S)); };
  for (const z of Z_LINES) { const h = HZ(z), a = z - h, b = z + h, holes = runs.filter(([, p, q]) => p < z && q > z).map(([x]) => [x - roadHalf('x', x), x + roadHalf('x', x)]); for (const l of LOTS) if (z > l.z0 && z < l.z1) holes.push([l.ix0, l.ix1]); holes.sort((p, q) => p[0] - q[0]); between(-607, 707, holes, (s, e) => quad([s, D(s, a), a], [s, D(s, b), b], [e, D(e, b), b], [e, D(e, a), a], P, N, I, [0, 1, 0])); }
  // curbs: wherever a street has no other street beside it
  const marks = (lines, ax, more) => [...new Set([...lines.flatMap((v) => [v - roadHalf(ax, v), v + roadHalf(ax, v)]), ...more])].sort((p, q) => p - q), XM = marks(X_LINES, 'x', [JOG.x - 7, JOG.x + 7]), ZM = marks(Z_LINES, 'z', []);
  const pieces = (M, f) => { for (let i = 0; i < M.length - 1; i++) for (let s = M[i]; s < M[i + 1] - 0.01; s += S) f(s, Math.min(M[i + 1], s + S)); };
  for (const z of Z_LINES) for (const n of [-1, 1]) { const q = z + n * HZ(z); pieces(XM, (s, e) => { const m = (s + e) / 2; if (onStreet(m, q - n * 0.1) && !onStreet(m, q + n * 0.1)) curb(s, q, e, q, 0, -n); }); }
  for (const x of [...X_LINES, JOG.x]) for (const n of [-1, 1]) { const q = x + n * roadHalf('x', x); pieces(ZM, (s, e) => { const m = (s + e) / 2; if (onStreet(q - n * 0.1, m) && !onStreet(q + n * 0.1, m)) curb(q, s, q, e, -n, 0); }); }
  const mk = (pos, nor, idx, mat, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = 'streets'; scene.add(splitCells(m)); return m; };
  mk(P, N, I, gmat); mk(CP, CN, CI, curbMat, CC);
}
