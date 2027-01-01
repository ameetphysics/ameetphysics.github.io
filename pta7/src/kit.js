// Geometry kit: build chunky low-poly props with vertex colors and merge them into few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _c = new THREE.Color();
export function paint(geo, color, jitter = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count, arr = new Float32Array(n * 3);
  _c.set(color);
  for (let i = 0; i < n; i++) {
    const k = jitter ? 1 + (Math.random() - 0.5) * jitter : 1;
    arr[i * 3] = _c.r * k; arr[i * 3 + 1] = _c.g * k; arr[i * 3 + 2] = _c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  // strip attributes not shared by all (uv2 etc.)
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

// Cut one city-wide mesh into square cells (same vertices, separate index lists) so the parts out of view are skipped.
// Every cell is a separate draw, and on most computers a draw costs more than a few thousand triangles: light meshes stay
// whole or are cut coarsely.
export function splitCells(mesh, cell = 200) {
  const g = mesh.geometry, p = g.attributes.position, ix = g.index?.array, n = ix ? ix.length : p.count, cells = new Map(), group = new THREE.Group(), box = new THREE.Box3(), v = new THREE.Vector3();
  g.computeBoundingBox(); g.boundingBox.getSize(v); if (Math.max(v.x, v.z) < cell * 1.5) return mesh; { const per = n / 3 / (v.x * v.z) * cell * cell; if (n / 3 < 9000) return mesh; if (per < 2500) cell = Math.min(600, cell * Math.sqrt(2500 / per)); }
  for (let i = 0; i < n; i += 3) { const a = ix ? ix[i] : i, b = ix ? ix[i + 1] : i + 1, c = ix ? ix[i + 2] : i + 2, k = Math.floor((p.getX(a) + p.getX(b) + p.getX(c)) / 3 / cell) + ',' + Math.floor((p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 / cell); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(a, b, c); }
  for (const l of cells.values()) { const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(l); box.makeEmpty(); for (const i of l) box.expandByPoint(v.fromBufferAttribute(p, i)); q.boundingBox = box.clone(); q.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(q, mesh.material); m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.renderOrder = mesh.renderOrder; m.matrixAutoUpdate = false; group.add(m); }
  return group;
}

export class Builder {
  constructor() { this.parts = {}; }
  add(key, geo, color, { pos, rot, scale, jitter = 0, matrix } = {}) {
    const g = paint(geo, color, jitter);
    const m = matrix || new THREE.Matrix4().compose(
      pos ? new THREE.Vector3(...pos) : new THREE.Vector3(),
      rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)) : new THREE.Quaternion(),
      scale ? new THREE.Vector3(...scale) : new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    (this.parts[key] ||= []).push(g);
    return this;
  }
  box(key, w, h, d, color, x, y, z, ry = 0, opts = {}) {
    return this.add(key, new THREE.BoxGeometry(w, h, d), color, { pos: [x, y, z], rot: [opts.rx || 0, ry, opts.rz || 0], jitter: opts.jitter });
  }
  merge(geos) { return mergeGeometries(geos, false); }
  build(materials, { shadows = true, receive = true } = {}) {
    const group = new THREE.Group();
    for (const k in this.parts) {
      if (!this.parts[k].length) continue;
      const geo = mergeGeometries(this.parts[k], false);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, materials[k]);
      mesh.castShadow = shadows && k !== 'emissive' && k !== 'glass'; mesh.receiveShadow = receive;
      group.add(splitCells(mesh));
    }
    return group;
  }
}

// Helpers for common primitives
export const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  cyl: (rt, rb, h, s = 10) => new THREE.CylinderGeometry(rt, rb, h, s),
  cone: (r, h, s = 4) => new THREE.ConeGeometry(r, h, s),
  sphere: (r, w = 10, h = 8) => new THREE.SphereGeometry(r, w, h),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  torus: (r, t, rs = 8, ts = 24, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, rs, ts, arc),
};

export function extrudeShape(points, depth, bevel = 0) {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  return g;
}
