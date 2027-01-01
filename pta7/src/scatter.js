// Level of detail for things that repeat all over the city: street furniture, trees, wall fittings, railings.
// One master list per kind. Each time the camera has moved a few metres, the instances around it are dealt into distance
// bands: full detail up close, a light stand-in further out, nothing beyond that. Only bands marked `shadow` are drawn
// into the shadow map. Before this, every object was drawn in full detail out to 200 m and more, twice.
import * as THREE from 'three';

const CELL = 60, all = [];
let reach = 1; export const setScatterReach = (k) => { reach = k; }; // weak computers see the small things from less far; set before the city is built
export class Scatter {
  // im: a filled InstancedMesh used only as the source; bands: [{ to, geo?, shadow? }, ...] from near to far (geo defaults to im's)
  constructor(scene, im, bands) {
    this.n = im.count; this.mat = im.instanceMatrix.array; this.col = im.instanceColor?.array || null; this.geometry = im.geometry; this.material = im.material; this.userData = {}; this.dirty = true; this.at = null; this.cells = new Map();
    for (let i = 0; i < this.n; i++) { const k = Math.floor(this.mat[i * 16 + 12] / CELL) + ',' + Math.floor(this.mat[i * 16 + 14] / CELL); let c = this.cells.get(k); if (!c) this.cells.set(k, c = []); c.push(i); }
    this.bands = bands.map((b) => { const o = { to: b.to * reach, geo: b.geo || im.geometry, shadow: !!b.shadow, receive: im.receiveShadow, order: im.renderOrder, mesh: null, cap: 0 }; return o; });
    this.scene = scene; this.instanceMatrix = { set needsUpdate(v) { if (v) this.o.dirty = true; }, o: this }; all.push(this);
    this.ref = Array.from({ length: this.n }, (_, i) => [this, i]);
  }
  getMatrixAt(i, m) { m.fromArray(this.mat, i * 16); }
  setMatrixAt(i, m) { m.toArray(this.mat, i * 16); }
  room(b, n) { // grow a band's buffers in steps so they are rarely reallocated
    if (b.mesh && b.cap >= n) return; if (b.mesh) { this.scene.remove(b.mesh); b.mesh.dispose(); }
    b.cap = Math.max(16, Math.ceil(n * 1.4)); const m = b.mesh = new THREE.InstancedMesh(b.geo, this.material, b.cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.col) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(b.cap * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    m.castShadow = b.shadow; m.receiveShadow = b.receive; m.renderOrder = b.order; m.frustumCulled = false; m.matrixAutoUpdate = false; this.scene.add(m);
  }
  refresh(x, z) {
    this.at = { x, z }; this.dirty = false; const B = this.bands, far = B[B.length - 1].to, lists = B.map(() => []), M = this.mat;
    const x0 = Math.floor((x - far) / CELL), x1 = Math.floor((x + far) / CELL), z0 = Math.floor((z - far) / CELL), z1 = Math.floor((z + far) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const c = this.cells.get(cx + ',' + cz); if (!c) continue;
      for (const i of c) { const dx = M[i * 16 + 12] - x, dz = M[i * 16 + 14] - z, d = dx * dx + dz * dz; if (M[i * 16 + 13] < -40) continue; for (let k = 0; k < B.length; k++) if (d < B[k].to * B[k].to) { lists[k].push(i); break; } } }
    B.forEach((b, k) => { const L = lists[k]; if (!L.length) { if (b.mesh) { b.mesh.count = 0; b.mesh.visible = false; } return; } this.room(b, L.length); const im = b.mesh, A = im.instanceMatrix.array; im.visible = true; im.count = L.length;
      for (let j = 0; j < L.length; j++) { const s = L[j] * 16, t = j * 16; for (let q = 0; q < 16; q++) A[t + q] = M[s + q]; }
      im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, L.length * 16); im.instanceMatrix.needsUpdate = true;
      if (this.col) { const C = im.instanceColor.array; for (let j = 0; j < L.length; j++) { const s = L[j] * 3, t = j * 3; C[t] = this.col[s]; C[t + 1] = this.col[s + 1]; C[t + 2] = this.col[s + 2]; } im.instanceColor.clearUpdateRanges(); im.instanceColor.addUpdateRange(0, L.length * 3); im.instanceColor.needsUpdate = true; } });
  }
}
let turn = 0;
// call every frame with the camera's position; a jump across town refreshes everything at once, walking only a few kinds a frame
export function updateScatter(x, z) {
  let budget = 3;
  for (let n = 0; n < all.length; n++) { const s = all[(turn + n) % all.length], d = s.at ? Math.hypot(s.at.x - x, s.at.z - z) : 1e9; if (!s.dirty && d < 5) continue; if (!s.dirty && d < 30 && budget-- <= 0) continue; s.refresh(x, z); }
  turn = (turn + 1) % Math.max(1, all.length);
}
