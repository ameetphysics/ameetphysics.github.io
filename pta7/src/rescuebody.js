// The ambulance (a truck cab with a box behind it) and the ladder pumper: bodies, lettering, lamps, rear doors and the water cannon.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { carGeometry, mergeAll } from './carbody.js';
import { paint as tint } from './kit.js';

const box = (w, h, d, x, y, z, r = 0) => { const g = r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const cyl = (r, len, x, y, z, axis = 'x', seg = 14) => { const g = new THREE.CylinderGeometry(r, r, len, seg); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
// a flat side panel drawn as [z, y] points, with a round cut-out for the wheel
function side(x, th, z0, z1, y0, y1, wz, wy, r) {
  const s = new THREE.Shape(), a = Math.asin(Math.min(1, (y0 - wy) / r)), dz = Math.cos(a) * r; s.moveTo(z0, y0);
  if (wz !== null) { s.lineTo(wz - dz, y0); s.absarc(wz, wy, r, Math.PI - a, a, true); } s.lineTo(z1, y0); s.lineTo(z1, y1); s.lineTo(z0, y1); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 14 }); g.rotateY(-Math.PI / 2); g.translate(x > 0 ? x : x + th, 0, 0); return g;
}
const well = (B, x, z, wy, r, w = 0.5) => { const g = new THREE.CylinderGeometry(r, r, w, 14, 1, true, -Math.PI / 2, Math.PI); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI / 2); g.translate(x - Math.sign(x) * w / 2, wy, z); const i = g.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } g.computeVertexNormals(); B.trim.push(g, box(0.02, r + wy - 0.4, r * 2, x - Math.sign(x) * w, (r + wy + 0.4) / 2, z)); };
const vc = (B, c, ...g) => { for (const q of g) B.cabin.push(tint(q, c)); };
const fresh = () => ({ paint: [], trim: [], chrome: [], accent: [], head: [], cabin: [], glass: [], tail: [] });
const index = (g) => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
// one group of a finished body as its own geometry, shared vertices kept
function piece(g, { start, count }) {
  const map = new Map(), I = [], out = {}, src = g.index.array; for (const k of ['position', 'normal', 'uv', 'color']) out[k] = [];
  for (let i = start; i < start + count; i++) { const v = src[i]; let n = map.get(v); if (n === undefined) { map.set(v, n = map.size); for (const k in out) { const a = g.attributes[k]; for (let c = 0; c < a.itemSize; c++) out[k].push(a.array[v * a.itemSize + c]); } } I.push(n); }
  const q = new THREE.BufferGeometry(); for (const k in out) q.setAttribute(k, new THREE.Float32BufferAttribute(out[k], k === 'uv' ? 2 : 3)); q.setIndex(I); return q;
}
function finish(B, more) {
  const parts = ['paint', 'trim', 'chrome', 'accent', 'head', 'cabin'].filter((k) => B[k].length), geos = parts.map((k) => { if (k === 'cabin') return mergeGeometries(B.cabin.map(index), false); const g = mergeAll(B[k]); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); return g; });
  return { body: mergeGeometries(geos, true), parts, glass: mergeAll(B.glass), tail: mergeAll(B.tail), door: null, doorGlass: null, hinge: null, ...more };
}

// ---------------- ambulance ----------------
const BOX = { z0: -3.27, z1: -0.46, w: 1.12, y0: 0.52, y1: 2.74 };
function ambulance(T) {
  const base = carGeometry('ambucab', { ...T, H: 2.13, build: null }), B = fresh(), { z0, z1, w, y0, y1 } = BOX, len = z1 - z0, mz = (z0 + z1) / 2;
  base.parts.forEach((k, i) => { const g = piece(base.body, base.body.groups[i]); if (k !== 'cabin') g.deleteAttribute('color'); B[k].push(g); });
  for (const s of [1, -1]) {
    B.paint.push(side(s * w, 0.05, z0, z1, y0, y1, -2.4, 0.36, 0.47)); well(B, s * (w - 0.01), -2.4, 0.36, 0.475, 0.4);
    B.chrome.push(box(0.03, 0.09, 0.62, s * (w + 0.006), y0 + 0.05, -1.35), box(0.03, 0.09, 0.32, s * (w + 0.006), y0 + 0.05, -3.09)); // kick plates
    for (const [a, b, lo] of [[-1.42, -0.6, 0.72], [-3.12, -2.95, 1.05]]) { // compartment doors: seams and latches
      for (const z of [a, b]) B.trim.push(box(0.012, 2.3 - lo, 0.012, s * w, (2.3 + lo) / 2, z)); for (const y of [lo, 2.3]) B.trim.push(box(0.012, 0.012, b - a, s * w, y, (a + b) / 2)); if (b - a > 0.5) B.chrome.push(box(0.03, 0.05, 0.13, s * (w + 0.012), 1.3, a + 0.14)); }
    B.chrome.push(box(0.035, 0.03, len, s * (w + 0.004), y1 - 0.2, mz)); // drip rail
  }
  B.paint.push(box(w * 2, 0.06, len + 0.02, 0, y1 - 0.01, mz, 0.02), box(w * 2 - 0.02, y1 - 1.0, 0.05, 0, (y1 + 1.0) / 2, z1 - 0.02)); // roof, bulkhead
  B.paint.push(box(w * 2, 0.36, 0.06, 0, y1 - 0.19, z0 + 0.02), box(0.16, y1 - 0.86, 0.06, w - 0.08, (y1 + 0.86) / 2, z0 + 0.02), box(0.16, y1 - 0.86, 0.06, -w + 0.08, (y1 + 0.86) / 2, z0 + 0.02), box(w * 2, 0.36, 0.05, 0, 0.7, z0 + 0.02));
  B.trim.push(box(1.9, 0.05, 0.34, 0, 0.5, z0 - 0.13)); B.chrome.push(box(1.94, 0.03, 0.02, 0, 0.51, z0 - 0.3)); // step
  for (const s of [1, -1]) { B.tail.push(box(0.11, 0.24, 0.03, s * (w - 0.08), 1.12, z0 - 0.02)); B.head.push(box(0.11, 0.1, 0.03, s * (w - 0.08), 0.92, z0 - 0.02)); }
  // inside the box: floor, wall lining, cabinets and a bench
  vc(B, '#6d7176', box(w * 2 - 0.1, 0.05, len - 0.1, 0, 0.95, mz)); vc(B, '#dfe2e2', box(0.03, 1.7, len - 0.1, w - 0.07, 1.83, mz), box(0.03, 1.7, len - 0.1, -w + 0.07, 1.83, mz), box(w * 2 - 0.12, 0.03, len - 0.1, 0, y1 - 0.06, mz), box(w * 2 - 0.12, 1.7, 0.03, 0, 1.83, z1 - 0.07));
  vc(B, '#b9c0c4', box(0.36, 1.5, len - 0.5, w - 0.28, 1.75, mz + 0.1)); vc(B, '#2d4a6b', box(0.46, 0.42, len - 0.6, -w + 0.34, 1.18, mz + 0.1, 0.03)); vc(B, '#f6f3e6', box(0.7, 0.02, len - 0.8, 0, y1 - 0.085, mz));
  B.trim.push(box(1.36, 0.05, 0.3, 0, 2.16, 0.32)); B.glass.push(base.glass); B.tail.push(base.tail); // light bar base on the cab roof
  return { ...finish(B, {}), door: base.door, doorGlass: base.doorGlass, hinge: base.hinge, wheelZ: base.wheelZ, steer: base.steer, floor: base.floor, spec: base.spec };
}

// ---------------- fire truck ----------------
function firetruck(T) {
  const B = fresh(), h = T.L / 2, w = 1.24, F = h - 2.2, Q = -(h - 2.8), wy = 0.486, r = 0.58, c0 = 1.42, c1 = h - 0.1, y0 = 0.5, belt = 1.5, roof = 2.62;
  // cab: open shell with real glass
  for (const s of [1, -1]) {
    B.paint.push(side(s * w, 0.06, c0, c1, y0, belt, F, wy, r)); well(B, s * (w - 0.01), F, wy, r);
    for (const [a, b] of [[c0, c0 + 0.12], [2.44, 2.6], [c1 - 0.14, c1]]) B.paint.push(box(0.07, roof - belt, b - a, s * (w - 0.035), (roof + belt) / 2, (a + b) / 2));
    B.glass.push(box(0.02, roof - belt, 2.44 - c0 - 0.12, s * (w - 0.04), (roof + belt) / 2, (2.44 + c0 + 0.12) / 2), box(0.02, roof - belt, c1 - 0.14 - 2.6, s * (w - 0.04), (roof + belt) / 2, (c1 - 0.14 + 2.6) / 2));
    for (const z of [2.6, 3.86, c0 + 0.1]) B.trim.push(box(0.01, belt - 0.62, 0.012, s * w, (belt + 0.62) / 2, z)); // door seams
    B.chrome.push(box(0.03, 0.05, 0.2, s * (w + 0.015), 1.34, 2.78), box(0.03, 0.05, 0.2, s * (w + 0.015), 1.34, 1.7), cyl(0.017, 0.8, s * (w + 0.05), 1.95, 2.52, 'y', 8), box(0.14, 0.05, 0.7, s * (w - 0.03), 0.44, 3.2), box(0.06, 0.03, 0.03, s * (w + 0.02), 1.56, 2.52), box(0.06, 0.03, 0.03, s * (w + 0.02), 2.34, 2.52));
    B.trim.push(box(0.1, 0.42, 0.2, s * (w + 0.26), 2.0, c1 - 0.12, 0.04), box(0.3, 0.035, 0.035, s * (w + 0.12), 2.24, c1 - 0.14), box(0.3, 0.035, 0.035, s * (w + 0.12), 1.78, c1 - 0.14));
  }
  B.paint.push(box(w * 2, belt - 0.62, 0.16, 0, (belt + 0.62) / 2, c1 - 0.04, 0.05), box(w * 2, 0.14, c1 - c0 + 0.06, 0, roof + 0.05, (c0 + c1) / 2, 0.06), box(w * 2 - 0.04, roof - y0, 0.06, 0, (roof + y0) / 2, c0 + 0.03)); B.glass.push(box(w * 2 - 0.26, roof - belt, 0.02, 0, (roof + belt) / 2, c1 - 0.04)); B.trim.push(box(0.05, roof - belt, 0.05, 0, (roof + belt) / 2, c1 - 0.05));
  vc(B, '#e7e4dc', box(w * 2 - 0.1, 0.03, c1 - c0 - 0.1, 0, roof + 0.13, (c0 + c1) / 2)); // white roof
  B.chrome.push(box(1.25, 0.5, 0.03, 0, 1.06, c1 + 0.045, 0.012)); for (let i = 0; i < 6; i++) B.trim.push(box(1.13, 0.035, 0.02, 0, 0.88 + i * 0.075, c1 + 0.062)); // grille
  for (const s of [1, -1]) { B.chrome.push(box(0.42, 0.42, 0.03, s * 0.92, 1.04, c1 + 0.04, 0.012)); for (const y of [0.94, 1.14]) B.head.push(cyl(0.075, 0.03, s * 0.84, y, c1 + 0.06, 'z')); B.head.push(cyl(0.055, 0.03, s * 1.03, 0.94, c1 + 0.06, 'z')); const wp = box(0.6, 0.012, 0.02, 0, 0, 0); wp.rotateZ(0.08); wp.translate(s * 0.5, belt + 0.06, c1 + 0.0); B.trim.push(wp); }
  B.chrome.push(box(w * 2 + 0.04, 0.27, 0.36, 0, 0.55, c1 + 0.13, 0.04)); B.trim.push(box(1.7, 0.02, 0.3, 0, 0.695, c1 + 0.12), box(0.5, 0.12, 0.02, 0, 0.55, c1 + 0.32));
  // cab inside
  vc(B, '#1c1b1c', box(w * 2 - 0.14, 0.05, c1 - c0 - 0.1, 0, 0.92, (c0 + c1) / 2), box(w * 2 - 0.14, 0.36, 0.36, 0, 1.34, c1 - 0.3, 0.04)); for (const x of [w - 0.55, -w + 0.55]) vc(B, '#3b3230', box(0.52, 0.18, 0.5, x, 1.1, h - 1.55, 0.05), box(0.52, 0.8, 0.13, x, 1.5, h - 1.86, 0.05)); vc(B, '#2a2725', box(0.7, 0.5, 1.2, 0, 1.16, 2.35, 0.06), box(1.9, 0.18, 0.44, 0, 1.1, 1.78, 0.05));
  // pump panel: brushed steel, gauges, valves
  const p0 = 0.72, p1 = 1.36; for (const s of [1, -1]) {
    vc(B, '#a3a8ac', box(0.05, 1.72, p1 - p0, s * (w - 0.03), 1.38, (p0 + p1) / 2)); for (const [y, z, q] of [[1.95, 0.9, 0.085], [1.95, 1.16, 0.085], [1.68, 0.86, 0.05], [1.68, 1.03, 0.05], [1.68, 1.2, 0.05]]) { vc(B, '#d9d9d2', cyl(q, 0.03, s * w, y, z, 'x', 14)); B.trim.push(cyl(q * 0.3, 0.036, s * w, y, z, 'x', 8)); }
    for (const [y, z] of [[1.32, 0.88], [1.32, 1.18]]) { B.chrome.push(cyl(0.075, 0.12, s * (w + 0.02), y, z)); vc(B, '#8a1d18', cyl(0.06, 0.13, s * (w + 0.03), y, z)); } B.chrome.push(cyl(0.12, 0.16, s * (w + 0.03), 0.92, 1.03)); for (let i = 0; i < 4; i++) B.trim.push(box(0.05, 0.03, 0.03, s * (w + 0.02), 1.52, 0.84 + i * 0.12)); }
  // body: compartments with roll-up doors
  const b0 = -h + 0.06, top = 2.36; for (const s of [1, -1]) {
    B.paint.push(side(s * w, 0.06, b0, p0, y0, top, Q, wy, r)); well(B, s * (w - 0.01), Q, wy, r);
    for (const [a, b, lo] of [[b0 + 0.12, Q - 0.72, 0.7], [Q - 0.6, Q + 0.6, 1.24], [Q + 0.72, p0 - 0.06, 0.7]]) { const hi = 2.12, g = [box(0.03, hi - lo, b - a, s * (w + 0.002), (hi + lo) / 2, (a + b) / 2)]; vc(B, '#a9adb0', ...g); for (let y = lo + 0.13; y < hi - 0.05; y += 0.13) vc(B, '#83878b', box(0.034, 0.012, b - a, s * (w + 0.003), y, (a + b) / 2)); B.chrome.push(box(0.05, 0.04, (b - a) * 0.6, s * (w + 0.012), lo + 0.07, (a + b) / 2)); for (const z of [a, b]) B.trim.push(box(0.035, hi - lo, 0.03, s * (w + 0.004), (hi + lo) / 2, z)); }
    B.chrome.push(box(0.06, 0.05, 1.3, s * (w + 0.005), 1.13, Q), box(0.04, 0.05, p0 - b0, s * (w + 0.005), top - 0.03, (b0 + p0) / 2));
    B.tail.push(box(0.16, 0.3, 0.03, s * (w - 0.14), 1.15, b0 - 0.02)); B.head.push(box(0.16, 0.1, 0.03, s * (w - 0.14), 0.92, b0 - 0.02));
  }
  B.paint.push(box(w * 2 - 0.02, top - y0, 0.06, 0, (top + y0) / 2, b0 + 0.03)); B.trim.push(box(w * 2 - 0.12, 0.05, p1 - b0, 0, top - 0.22, (b0 + p1) / 2)); vc(B, '#8d9195', box(w * 2, 0.06, 0.55, 0, 0.5, b0 - 0.24), box(w * 2 - 0.1, 0.05, p1 - p0, 0, top - 0.12, (p0 + p1) / 2)); B.trim.push(box(w * 2 - 0.1, 0.4, h * 2 - 0.9, 0, 0.62, -0.1));
  for (let i = 0; i < 4; i++) vc(B, i % 2 ? '#c9b684' : '#d9cba2', box(0.2, 0.2, 4.1, -1.02 + i * 0.24, top - 0.08 + (i % 2) * 0.025, -1.85, 0.05)); // hose, folded flat
  // two-section ladder on its rack
  for (const [x0, x1, y, a, b] of [[0.1, 0.86, top + 0.3, b0 + 0.05, 1.1], [0.2, 0.76, top + 0.42, b0 + 0.3, 1.2]]) { for (const x of [x0, x1]) vc(B, '#c4c8cb', box(0.045, 0.1, b - a, x, y, (a + b) / 2), box(0.03, 0.03, b - a, x, y + 0.16, (a + b) / 2)); for (let z = a + 0.2; z < b; z += 0.34) { vc(B, '#b4b9bd', cyl(0.018, x1 - x0, (x0 + x1) / 2, y, z, 'x', 6)); for (const x of [x0, x1]) vc(B, '#b4b9bd', box(0.018, 0.16, 0.018, x, y + 0.08, z)); } }
  for (const z of [b0 + 0.5, 0.4]) B.trim.push(box(0.9, 0.3, 0.08, 0.48, top + 0.1, z));
  B.chrome.push(cyl(0.09, 0.5, -0.55, top + 0.1, 1.05, 'y')); B.trim.push(cyl(0.15, 0.06, -0.55, top - 0.08, 1.05, 'y')); B.trim.push(box(1.9, 0.05, 0.36, 0, roof + 0.16, 3.1));
  return finish(B, { wheelZ: [F, Q], steer: [w - 0.55, 1.6, h - 0.85], floor: 0.86, spec: { rf: 3, rb: 2, h, hw: w } });
}

// ---------------- lettering ----------------
const art = {}, quads = (list) => { // [px region, centre, right direction, width, height]
  const p = [], n = [], u = [], I = []; for (const [[x, y, W, H], [cx, cy, cz], [rx, rz], w, h] of list) { const k = p.length / 3; for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { p.push(cx + rx * a * w, cy + b * h, cz + rz * a * w); n.push(-rz, 0, rx); u.push((x + (a + 0.5) * W) / 1024, 1 - (y + (0.5 - b) * H) / 640); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(I); return g;
};
function sheet(draw) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 640; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
  const text = (s, px, py, size, col, max, sp = 0) => { x.font = `700 ${size}px "Saira Condensed", sans-serif`; x.letterSpacing = sp + 'px'; x.fillStyle = col; x.fillText(s, px, py, max); }; draw(x, text);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
const ART = {
  ambulance: () => { const { z0, z1, w } = BOX, mz = (z0 + z1) / 2, L = z1 - z0, sx = w + 0.012; return {
    mat: sheet((x, text) => { x.fillStyle = '#1c3560'; x.fillRect(0, 262, 1024, 74); x.fillStyle = '#a5201c'; x.fillRect(0, 346, 1024, 16); text('PHILADELPHIA', 512, 116, 128, '#1c3560', 900, 10); text('EMERGENCY MEDICAL SERVICE', 512, 206, 50, '#a5201c', 900, 6); text('MEDIC 14', 512, 302, 56, '#ffffff', 500, 6);
      text('AMBULANCE', 256, 490, 88, '#a5201c', 480, 4); text('MEDIC 14', 256, 580, 60, '#1c3560', 400, 3); x.save(); x.translate(1024, 0); x.scale(-1, 1); text('AMBULANCE', 256, 490, 88, '#a5201c', 480, 4); x.restore(); text('CITY OF PHILADELPHIA', 768, 588, 46, '#1c3560', 480, 2); }),
    geo: quads([[[0, 0, 1024, 400], [sx, 1.82, mz], [0, -1], L, L * 400 / 1024], [[0, 0, 1024, 400], [-sx, 1.82, mz], [0, 1], L, L * 400 / 1024], [[512, 440, 512, 100], [0, 2.56, z1 + 0.012], [1, 0], 1.7, 0.3], [[0, 440, 512, 100], [0, 2.56, z0 - 0.022], [-1, 0], 1.7, 0.33]]) }; },
  firetruck: () => { const s = 1.24 + 0.024, z = 3.23; return {
    mat: sheet((x, text) => { x.fillStyle = '#e8e6df'; x.fillRect(0, 150, 1024, 60); x.fillStyle = '#c9a24a'; x.fillRect(0, 214, 1024, 6); text('PHILADELPHIA FIRE', 512, 70, 104, '#e9d08a', 1000, 8); text('LADDER PUMPER 34', 512, 182, 48, '#7c1212', 700, 8);
      text('ENGINE', 128, 300, 56, '#e9d08a', 230, 4); text('34', 128, 382, 108, '#e9d08a', 200, 2); for (let i = -1; i < 14; i++) { x.fillStyle = i % 2 ? '#8e1a16' : '#d9b02c'; x.beginPath(); for (const [a, b] of [[0, 0], [38, 0], [76, 200], [38, 200]]) x.lineTo(512 + (i < 7 ? i * 38 + a - 38 : 1000), 440 + 200 - b); x.fill(); } text('KEEP BACK 300 FEET', 256, 600, 48, '#e8e6df', 500, 3); }),
    geo: quads([[[0, 0, 1024, 120], [s, 2.24, -1.7], [0, -1], 2.4, 0.2], [[0, 0, 1024, 120], [-s, 2.24, -1.7], [0, 1], 2.4, 0.2], [[0, 256, 256, 200], [s, 1.1, z], [0, -1], 0.92, 0.7], [[0, 256, 256, 200], [-s, 1.1, z], [0, 1], 0.92, 0.7], [[512, 440, 240, 200], [0, 1.4, -4.145], [-1, 0], 1.7, 1.3], [[0, 572, 512, 56], [0, 2.2, -4.145], [-1, 0], 1.9, 0.22]]) }; },
};

// ---------------- what goes on top of a plain Vehicle ----------------
const lampG = {}, GLASS = new THREE.MeshStandardMaterial({ color: 0x10161d, roughness: 0.08 }), STEEL = new THREE.MeshStandardMaterial({ color: 0xb9bdc1, roughness: 0.3, metalness: 0.8 });
const LAMPS = {
  ambulance: () => { const { z0, z1, w } = BOX, a = [], b = []; for (const s of [1, -1]) { a.push(box(0.4, 0.12, 0.2, s * 0.44, 2.25, 0.32, 0.03), box(0.26, 0.15, 0.04, s * 0.92, 2.57, z1 + 0.02), box(0.24, 0.15, 0.04, s * 0.94, 2.57, z0 - 0.02), box(0.04, 0.15, 0.26, s * (w + 0.015), 2.63, z1 - 0.25)); b.push(box(0.2, 0.12, 0.2, s * 0.12, 2.25, 0.32, 0.03), box(0.04, 0.15, 0.26, s * (w + 0.015), 2.63, z0 + 0.25), box(0.16, 0.08, 0.03, s * 0.45, 1.1, 3.36)); } return [mergeAll(a), mergeAll(b)]; },
  firetruck: () => { const a = [], b = [], w = 1.24, r = 2.86; for (const s of [1, -1]) { a.push(box(0.6, 0.14, 0.26, s * 0.62, r, 3.1, 0.03), box(0.2, 0.16, 0.04, s * 1.04, 2.24, -4.17), box(0.04, 0.12, 0.2, s * (w + 0.02), 1.36, 1.52), box(0.18, 0.08, 0.04, s * 0.92, 1.33, 4.16)); b.push(box(0.3, 0.14, 0.26, s * 0.16, r, 3.1, 0.03), box(0.04, 0.12, 0.24, s * (w + 0.02), 2.24, -3.95), box(0.04, 0.1, 0.18, s * (w + 0.02), 0.62, 3.75)); } return [mergeAll(a), mergeAll(b)]; },
};
let doorG = null;
function fit(v) {
  const k = v.type, A = art[k] ||= ART[k](), L = lampG[k] ||= LAMPS[k](), kit = v.kit = { own: [] };
  v.bar = [new THREE.MeshStandardMaterial({ color: 0x5a0a08, emissive: 0xff1810, emissiveIntensity: 0, roughness: 0.25 }), new THREE.MeshStandardMaterial({ color: 0xc9ccd0, emissive: 0xfff0dc, emissiveIntensity: 0, roughness: 0.25 })];
  L.forEach((g, i) => v.chassis.add(new THREE.Mesh(g, v.bar[i]))); kit.art = new THREE.Mesh(A.geo, A.mat); kit.art.renderOrder = 1; kit.art.receiveShadow = true; v.chassis.add(kit.art);
  if (k === 'ambulance') { // rear doors
    if (!doorG) { const lamp = (g) => mergeAll(g); doorG = mergeGeometries([lamp([box(0.93, 1.42, 0.05, 0.465, 1.62, 0, 0.012)]), lamp([box(0.52, 0.42, 0.012, 0.5, 1.95, -0.026), box(0.04, 0.26, 0.03, 0.86, 1.42, -0.035), box(0.012, 1.4, 0.052, 0.93, 1.62, -0.001)])], true); }
    kit.doors = [1, -1].map((s) => { const m = new THREE.Mesh(doorG, [v.body.material[0], GLASS]), p = new THREE.Group(); p.position.set(-s * 0.94, 0, BOX.z0 + 0.01); if (s < 0) { m.scale.x = -1; } p.add(m); m.castShadow = true; v.chassis.add(p); return p; }); kit.open = 0; kit.want = 0;
  } else { const p = kit.gun = new THREE.Group(); p.rotation.order = 'YXZ'; p.position.set(-0.55, 2.75, 1.05); p.add(new THREE.Mesh(gunG ||= mergeAll([cyl(0.055, 0.75, 0, 0, 0.3, 'z'), cyl(0.085, 0.16, 0, 0, 0.66, 'z'), box(0.24, 0.12, 0.2, 0, 0, -0.02, 0.02), cyl(0.12, 0.03, 0, 0.0, -0.22, 'z')]), STEEL)); v.chassis.add(p); }
  const burn = v.char; v.char = function () { burn.call(this); kit.art.visible = false; if (kit.doors) for (const d of kit.doors) d.children[0].material = [this.body.material[0], GLASS]; };
}
let gunG = null;

export const RESCUE = {
  ambulance: { name: 'City Ambulance', cls: 'Van', L: 6.6, W: 2.15, H: 2.75, m: 4200, P: 210e3, vmax: 44, mu: 0.95, B: 6, C: 1.5, E: 0.8, hcg: 1.0, drive: 'R', steer: 0.56, colors: ['#eceae4'], seats: 2, fuel: 110, hp: 2000, build: ambulance, fit, job: 'Paramedic' },
  firetruck: { name: 'Ladder Pumper', cls: 'Transit', L: 8.4, W: 2.48, H: 2.8, m: 14000, P: 330e3, vmax: 36, mu: 0.9, B: 5, C: 1.6, E: 0.9, hcg: 1.2, drive: 'R', steer: 0.6, colors: ['#8a1513'], seats: 2, fuel: 200, hp: 3600, bus: true, build: firetruck, fit, job: 'Firefighter' },
};
