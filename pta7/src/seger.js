// Seger Park at its real size, drawn from OpenStreetMap (ways 705214915, 334890718, 334890719, 346450357, 656798407,
// 711160187-9, 971403555, 1236616755, 1486728139-43, 1552576744, 1552581980). Distances are metres inside the park:
// u runs east along Lombard St from the 11th St corner, v runs south from Lombard St to Rodman St. The map's north is
// Philadelphia's street grid, which leans 9.5 degrees clockwise from true north, so nothing here is turned.
// Not in the map data, so placed by eye: trees, benches, lamps, play equipment, fence heights, the spray ground, colours.
import * as THREE from 'three';
import { Builder, G } from './kit.js';
import { MAT } from './materials.js';
import { FACADE_STYLES as FS } from './textures.js';
import { colliders, blockRect } from './map.js';
import { Scatter } from './scatter.js';
import { drawWithin } from './still.js';

const RC = blockRect(150, 450), X0 = RC.x0, Z0 = RC.z0; // the corner of 11th and Lombard
export const PARK = { x0: X0, z0: Z0, w: 121.9, d: 56.2 };
const TOT = [[9.5, 32.9], [7.1, 32.8], [4.6, 28.4], [1.9, 21.8], [1.1, 15.4], [2.3, 10.1], [4.6, 5.3], [10.2, 2.4], [26.7, 2.9], [26.7, 10.1], [21.7, 11.9], [22.1, 13.2], [20.7, 14.2], [19.3, 15.8], [17.7, 18.4], [16.5, 21.8], [16.2, 24.2], [16.7, 26.4], [17.7, 28.8], [16.5, 30.1], [12.7, 32.5]];
const DOGS = [[65.4, 37.1], [58.7, 33.4], [54.6, 33.3], [50.5, 36], [30.9, 38], [28.7, 53.6], [64, 53.3]];
const REC = [[66, 2.3, 79.8, 9.3], [67.1, 9.3, 79.8, 12.8]];
const SPLASH = [27.6, 22], MAIN = [11.5, 43.5];

export function buildSeger(scene, city, { add, zrect, sign }) {
  const B = new Builder(), flat = new Builder(), X = (u) => X0 + u, Z = (v) => Z0 + v, lights = (city.extraLights ||= []);
  const solid = (u0, v0, u1, v1, h, kind = 'prop') => colliders.add({ x0: X(Math.min(u0, u1)), x1: X(Math.max(u0, u1)), z0: Z(Math.min(v0, v1)), z1: Z(Math.max(v0, v1)), h, kind });
  const box = (w, h, d, c, u, y, v, ry = 0, o) => B.box('vc', w, h, d, c, X(u), y, Z(v), ry, o), pole = (r, h, c, u, v, y = 0) => B.add('vc', G.cyl(r, r, h, 6), c, { pos: [X(u), y + h / 2, Z(v)] });

  // ---------- ground: lawn, paths and courts are thin layers, each a little higher than the one before ----------
  zrect(X0, Z0, RC.x1, Z(56), 1);
  zrect(X0 - 6, Z(58), RC.x1 + 6, Z(64), 5); // Rodman St, between the park and the store
  (city.keepClear ||= []).push({ x0: X0 - 6, x1: RC.x1 + 6, z0: Z(56.4), z1: Z(66) });
  const poly = (pts, c, y) => { const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, -v)))); g.rotateX(-Math.PI / 2); flat.add('vc', g, c, { pos: [X0, y, Z0] }); };
  const quad = (u0, v0, u1, v1, c, y) => poly([[u0, v0], [u0, v1], [u1, v1], [u1, v0]], c, y);
  const disc = (u, v, r, c, y, r0 = 0) => { const g = new THREE.RingGeometry(r0, r, 40); g.rotateX(-Math.PI / 2); flat.add('vc', g, c, { pos: [X(u), y, Z(v)] }); };
  const way = (pts, w, c, y) => { const L = [], Q = []; pts.forEach(([u, v], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nu = -(b[1] - a[1]) / l * w / 2, nv = (b[0] - a[0]) / l * w / 2; L.push([u + nu, v + nv]); Q.unshift([u - nu, v - nv]); }); poly(L.concat(Q), c, y); };
  const ASPH = '#76746f', CONC = '#aaa69b', LINE = '#f2f2ec';
  way([[-0.4, 32.6], [3.2, 33.4], [9.4, 34.7], [13, 34.2], [16.5, 33.1], [20, 30.8], [23.2, 28.8]], 2.6, CONC, 0.02);
  way([[35.5, 21.9], [43.9, 17.6], [52.8, 16.5], [61.3, 16.1], [101.9, 14.6]], 3, ASPH, 0.022);
  way([[62, -0.1], [60.7, 4.9], [61.3, 16.1]], 2.6, ASPH, 0.024);
  quad(81.5, 1.2, 102.2, 16.6, ASPH, 0.026); quad(117, -0.1, 121.4, 1.8, ASPH, 0.026); quad(81, 0.9, 118, 1.8, ASPH, 0.026); // games area by the recreation centre
  disc(...SPLASH, 9.1, CONC, 0.03); disc(...SPLASH, 6.6, '#3f9bd0', 0.036); disc(...SPLASH, 4.4, '#8fd0ea', 0.042); disc(...SPLASH, 2, '#2f6fb5', 0.048);
  poly(TOT, '#4f9a4c', 0.03); disc(12, 22, 3.6, '#3a86c8', 0.036); disc(16, 8.5, 4.2, '#3a86c8', 0.036); // artificial turf
  disc(...MAIN, 8.7, '#4f9a4c', 0.03); disc(10, 41.5, 4, '#3a86c8', 0.036);
  poly(DOGS, '#b39c78', 0.03);
  // tennis: two 10.9 x 23.7 m courts inside a 30.5 x 36 m fence
  quad(71.2, 16.8, 102, 52.8, '#2b5f9e', 0.03);
  const lines = (u0, v0, u1, v1, w = 0.1, c = LINE) => { quad(u0 - w / 2, v0 - w / 2, u1 + w / 2, v1 + w / 2, c, 0.05); };
  for (const c of [79.8, 93.4]) {
    quad(c - 5.49, 23.2, c + 5.49, 46.97, '#4a9fd8', 0.04); const a = 23.2, b = 46.97, n = (a + b) / 2;
    for (const k of [-5.49, -4.12, 4.12, 5.49]) lines(c + k, a, c + k, b); for (const v of [a, b]) lines(c - 5.49, v, c + 5.49, v); for (const v of [n - 6.4, n + 6.4]) lines(c - 4.12, v, c + 4.12, v); lines(c, n - 6.4, c, n + 6.4);
    for (const k of [-6.1, 6.1]) pole(0.05, 1.07, '#20242a', c + k, n); box(12.2, 0.9, 0.02, '#2a3036', c, 0.46, n); box(12.2, 0.07, 0.04, '#f4f4f0', c, 0.94, n); solid(c - 6.1, n - 0.05, c + 6.1, n + 0.05, 1);
  }
  // basketball: a full court with a half court at each end
  quad(102.2, 1.8, 119, 52.7, '#2b5f9e', 0.032);
  const cu = 110.25, arc = (v, s, r) => { for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI, b = (i + 1) / 20 * Math.PI, p = (t, q) => [cu + Math.cos(t) * q, v + s * Math.sin(t) * q], P = [p(a, r), p(b, r), p(b, r - 0.1), p(a, r - 0.1)]; poly(s > 0 ? P.reverse() : P, LINE, 0.05); } };
  const half = (v, s, rim) => { quad(cu - 2.44, Math.min(v, v + s * 5.8), cu + 2.44, Math.max(v, v + s * 5.8), '#1f3f78', 0.044); for (const k of [-2.44, 2.44]) lines(cu + k, Math.min(v, v + s * 5.8), cu + k, Math.max(v, v + s * 5.8)); lines(cu - 2.44, v + s * 5.8, cu + 2.44, v + s * 5.8); arc(v + s * 5.8, s, 1.8); arc(rim, s, 6.3); };
  for (const [v0, v1] of [[5.6, 14], [15.3, 39.7], [40.9, 51.8]]) { quad(103.1, v0, 117.4, v1, '#4a9fd8', 0.038); for (const v of [v0, v1]) lines(103.1, v, 117.4, v); for (const u of [103.1, 117.4]) lines(u, v0, u, v1); }
  half(15.3, 1, 16.6); half(39.7, -1, 38.4); lines(103.1, 27.5, 117.4, 27.5); disc(cu, 27.5, 1.8, LINE, 0.05, 1.7); half(5.6, 1, 6.9); half(51.8, -1, 50.5);
  for (const [v, s] of [[16.6, 1], [38.4, -1]]) { city.hoops.push({ x: X(cu), y: 3.05, z: Z(v), shootFrom: { x: X(cu), z: Z(v + s * 5.5) } }); solid(cu - 0.25, v - s * 1.5 - 0.25, cu + 0.25, v - s * 1.5 + 0.25, 3.1); }
  for (const [v, s] of [[6.9, 1], [50.5, -1]]) { const b = v - s * 1.5; pole(0.1, 3.2, '#3b4046', cu, b); box(0.1, 0.1, 1.15, '#3b4046', cu, 3.25, v - s * 0.95); box(1.83, 1.07, 0.04, '#e9edf0', cu, 3.42, v - s * 0.4); box(0.61, 0.05, 0.05, '#d8451a', cu, 3.08, v - s * 0.37); B.add('vc', G.torus(0.235, 0.015, 6, 20), '#e0501c', { pos: [X(cu), 3.05, Z(v)], rot: [Math.PI / 2, 0, 0] }); solid(cu - 0.2, b - 0.2, cu + 0.2, b + 0.2, 3.1); }
  // four square, hopscotch and tetherball
  for (const k of [0, 2.4, 4.8]) { lines(85.7 + k, 7.2, 85.7 + k, 12); lines(85.7, 7.2 + k, 90.5, 7.2 + k); }
  for (let i = 0; i < 6; i++) { quad(95 + i * 0.5, 9, 95.44 + i * 0.5, 9.8, i % 2 ? '#e8b23a' : '#d8553a', 0.05); }
  pole(0.05, 3, '#c9ccd0', 94.5, 4.6); B.add('vc', G.sphere(0.13), '#e8b23a', { pos: [X(94.75), 1.3, Z(4.6)] }); solid(94.4, 4.5, 94.6, 4.7, 3);

  // ---------- recreation centre: one storey of brick ----------
  REC.forEach(([u0, v0, u1, v1], i) => { const f = add(X(u0), Z(v0), X(u1), Z(v1), 4.2, FS.rowhouse, [0.95, 0.86, 0.8]); f.seed = 41 + i; f.own = true; });
  box(15, 0.35, 7.9, '#3f3a35', 72.9, 4.35, 5.9); box(13.5, 0.35, 4, '#3f3a35', 73.45, 4.34, 11.1);
  sign('SEGER RECREATION CENTER', X(73.4), 3.5, Z(12.92), 0, 6.4, 0.62, { fg: '#f4efe4', bg: '#234a36', w: 1024, h: 100, glow: false, glowPts: false });
  lights.push({ x: X(73.4), y: 3.4, z: Z(14), c: [1, 0.85, 0.6] });

  // ---------- fences ----------
  const pickets = [], run = (u0, v0, u1, v1) => { const along = v0 === v1, L = along ? u1 - u0 : v1 - v0, n = Math.max(1, Math.round(L / 2.4)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; pickets.push([X(u0 + (u1 - u0) * t), Z(v0 + (v1 - v0) * t), along ? 0 : Math.PI / 2, L / n / 2.4]); } solid(u0 - 0.05, v0 - 0.05, u1 + 0.05, v1 + 0.05, 1.8, 'fence'); };
  const { w: W, d: D } = PARK, e = 0.3, GATES = { n: [60, 64], ne: [117.4, 121.4], w: [31, 34.6] };
  run(e, e, GATES.n[0], e); run(GATES.n[1], e, GATES.ne[0], e); run(GATES.ne[1], e, W - e, e); run(e, D - e, W - e, D - e); run(e, e, e, GATES.w[0]); run(e, GATES.w[1], e, D - e); run(W - e, e, W - e, D - e);
  { const k = '#17191b', hi = new Builder(), lo = new Builder(), H = 1.8;
    for (const y of [0.15, H - 0.22]) { hi.add('a', G.box(2.4, 0.045, 0.03), k, { pos: [0, y, 0] }); lo.add('a', G.box(2.4, 0.06, 0.03), k, { pos: [0, y, 0] }); }
    for (const q of [hi, lo]) q.add('a', G.box(0.075, H + 0.08, 0.075), k, { pos: [-1.2, H / 2, 0] });
    for (let i = 1; i < 17; i++) hi.add('a', G.box(0.02, H - 0.05, 0.02), k, { pos: [-1.2 + i * 0.1412, H / 2, 0] }); for (let i = 1; i < 6; i++) lo.add('a', G.box(0.035, H - 0.05, 0.02), k, { pos: [-1.2 + i * 0.4, H / 2, 0] });
    const im = new THREE.InstancedMesh(hi.merge(hi.parts.a), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }), pickets.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    pickets.forEach(([x, z, ry, s], i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, ry), new THREE.Vector3(s, 1, 1)))); im.receiveShadow = true;
    const far = lo.merge(lo.parts.a); new Scatter(scene, im, [{ to: 34, shadow: true }, { to: 80, geo: far, shadow: true }, { to: 260, geo: far }]); }
  for (const [u, v] of [[60, e], [64, e], [117.4, e], [121.4, e], [e, 31], [e, 34.6]]) { box(0.45, 2.1, 0.45, '#8f472e', u, 1.05, v); box(0.6, 0.14, 0.6, '#c8c0b0', u, 2.17, v); solid(u - 0.22, v - 0.22, u + 0.22, v + 0.22, 2.1); }
  // chain link, with dark green windscreen on the lower part around the tennis courts
  const mesh = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = 'rgba(38,52,46,0.95)'; g.lineWidth = 4; g.beginPath(); for (const k of [-64, 0, 64]) { g.moveTo(k, 0); g.lineTo(k + 64, 64); g.moveTo(k + 64, 0); g.lineTo(k, 64); } g.stroke(); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, roughness: 0.6, depthWrite: false }); })();
  const wire = new Builder(), link = (u0, v0, u1, v1, h, screen = 0) => {
    const L = Math.hypot(u1 - u0, v1 - v0), ry = -Math.atan2(v1 - v0, u1 - u0), mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, p = new THREE.PlaneGeometry(L, h), uv = p.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * L * 4, uv.getY(i) * h * 4);
    wire.add('mesh', p, '#ffffff', { pos: [X(mu), h / 2, Z(mv)], rot: [0, ry, 0] }); box(L, 0.06, 0.06, '#26342e', mu, h, mv, ry); if (screen) box(L, screen, 0.02, '#1f4a36', mu, 0.15 + screen / 2, mv, ry);
    const n = Math.max(1, Math.round(L / 3)); for (let i = 0; i <= n; i++) pole(0.035, h, '#26342e', u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * i / n);
    const s = Math.ceil(Math.min(Math.abs(u1 - u0), Math.abs(v1 - v0)) / 0.6) || 1; for (let i = 0; i < s; i++) solid(u0 + (u1 - u0) * i / s - 0.06, v0 + (v1 - v0) * i / s - 0.06, u0 + (u1 - u0) * (i + 1) / s + 0.06, v0 + (v1 - v0) * (i + 1) / s + 0.06, h, 'fence');
  };
  link(71.2, 16.8, 84.5, 16.8, 3, 1.9); link(87, 16.8, 102.1, 16.8, 3, 1.9); link(71.2, 16.8, 71.2, 52.8, 3, 1.9); link(71.2, 52.8, 119, 52.8, 3, 1.9); link(102.1, 16.8, 102.1, 52.8, 3, 0);
  link(102.1, 1.8, 102.1, 12.4, 3); link(119, 4.5, 119, 52.8, 3);
  // the dog run: gate at the north-west corner; a low fence around the small children's playground
  for (let i = 0; i < DOGS.length; i++) { const a = DOGS[i], b = DOGS[(i + 1) % DOGS.length]; if (i === 3) { link(a[0], a[1], 42, 36.9, 1.3); link(39.6, 37.1, b[0], b[1], 1.3); } else link(...a, ...b, 1.3); }
  for (let i = 1; i < TOT.length - 2; i++) if (i < 8 || i > 8) link(...TOT[i], ...TOT[i + 1], 1);

  // ---------- playgrounds ----------
  const RED = '#d8412f', YEL = '#e9b52e', BLU = '#2f74c8', GRN = '#3f8f4f', STL = '#6f767c';
  const tower = (u, v, h, c) => { for (const a of [-0.8, 0.8]) for (const b of [-0.8, 0.8]) pole(0.06, h + 2, STL, u + a, v + b); box(1.7, 0.1, 1.7, '#55595d', u, h, v); for (const s of [-0.8, 0.8]) box(1.6, 0.6, 0.05, c, u, h + 0.4, v + s); B.add('vc', G.cone(1.5, 0.9, 4), c, { pos: [X(u), h + 2.45, Z(v)], rot: [0, Math.PI / 4, 0] }); solid(u - 0.9, v - 0.9, u + 0.9, v + 0.9, h + 2); };
  const slide = (u, v, h, du, c) => { const L = h * 1.75, a = Math.atan2(h - 0.2, L); box(Math.hypot(L, h), 0.06, 0.6, c, u + du * L / 2, h / 2 + 0.1, v, 0, { rz: -du * a }); for (const s of [-0.3, 0.3]) box(Math.hypot(L, h), 0.18, 0.04, c, u + du * L / 2, h / 2 + 0.19, v + s, 0, { rz: -du * a }); solid(u, v - 0.35, u + du * L, v + 0.35, 1); };
  const swings = (u, v, n, seat) => { const L = n * 1.5; for (const k of [-L / 2, L / 2]) for (const s of [-1, 1]) B.add('vc', G.cyl(0.05, 0.05, 2.6, 6), BLU, { pos: [X(u + k), 1.25, Z(v + s * 0.55)], rot: [-s * 0.42, 0, 0] }); box(L, 0.09, 0.09, BLU, u, 2.45, v); for (let i = 0; i < n; i++) { const k = u - L / 2 + 0.75 + i * 1.5; for (const s of [-0.22, 0.22]) box(0.015, 1.9, 0.015, '#9aa0a5', k + s, 1.5, v); box(0.5, seat, 0.24, '#1d1f21', k, 0.52, v); } for (const k of [-L / 2, L / 2]) solid(u + k - 0.1, v - 1.1, u + k + 0.1, v + 1.1, 2.4); };
  // ages 5 to 12: linked towers with a bridge, slides, a rope dome and swings
  tower(9, 10.5, 1.6, RED); tower(14.5, 10.5, 2, BLU); box(3.8, 0.08, 1.2, '#55595d', 11.75, 1.75, 10.5, 0, { rz: 0.07 }); for (const s of [-0.6, 0.6]) box(3.8, 0.05, 0.05, YEL, 11.75, 2.5, 10.5 + s, 0, { rz: 0.07 }); solid(9.9, 9.9, 13.6, 11.1, 2.5); slide(15.4, 10.5, 2, 1, YEL); slide(8.1, 10.5, 1.6, -1, YEL);
  swings(13, 5.2, 4, 0.05);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; B.add('vc', G.cyl(0.035, 0.035, 3.6, 5), RED, { pos: [X(9 + Math.cos(a) * 1.05), 1.5, Z(22 + Math.sin(a) * 1.05)], rot: [-Math.sin(a) * 0.62, 0, Math.cos(a) * 0.62] }); } for (const [y, r] of [[0.9, 1.45], [1.8, 0.85]]) B.add('vc', G.torus(r, 0.025, 5, 20), '#23262a', { pos: [X(9), y, Z(22)], rot: [Math.PI / 2, 0, 0] }); pole(0.08, 3.2, STL, 9, 22); solid(7.3, 20.3, 10.7, 23.7, 2.6);
  // under 6: bucket swings, a low slide, a tunnel and a seesaw
  tower(8, 42, 0.9, GRN); slide(8.9, 42, 0.9, 1, YEL); swings(12, 48.4, 3, 0.3); { B.add('vc', new THREE.CylinderGeometry(0.6, 0.6, 2.4, 14, 1, true), GRN, { pos: [X(15.6), 0.55, Z(43.5)], rot: [Math.PI / 2, 0, 0] }); solid(15, 42.3, 16.2, 44.7, 1.15); }
  box(2.6, 0.08, 0.22, RED, 11.4, 0.6, 38.4, 0.5, { rz: 0.16 }); pole(0.14, 0.55, STL, 11.4, 38.4); solid(10.9, 38, 11.9, 38.8, 0.7);
  for (const [u, v, r] of [[6, 46.5, 1], [7.6, 47.6, 0.7]]) { B.add('vc', new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), BLU, { pos: [X(u), 0, Z(v)], scale: [1, 0.55, 1] }); solid(u - r * 0.7, v - r * 0.7, u + r * 0.7, v + r * 0.7, r * 0.5); }
  // spray posts
  for (let i = 0; i < 3; i++) { const a = i * 2.09 + 0.4, u = SPLASH[0] + Math.cos(a) * 3.4, v = SPLASH[1] + Math.sin(a) * 3.4; pole(0.07, 2.4, [RED, YEL, GRN][i], u, v); B.add('vc', G.torus(0.45, 0.06, 6, 18), [RED, YEL, GRN][i], { pos: [X(u), 2.7, Z(v)], rot: [0, a, 0] }); solid(u - 0.12, v - 0.12, u + 0.12, v + 0.12, 2.4); }

  // ---------- lamps, benches, trees ----------
  for (const [u, v] of [[70.2, 20], [70.2, 49], [102.1, 17.4], [102.1, 52.2], [119.6, 17], [119.6, 40], [86.6, 53.4]]) { pole(0.09, 8.5, '#4a4f54', u, v); box(0.9, 0.22, 0.5, '#3a3e42', u, 8.5, v); B.box('emissive', 0.8, 0.05, 0.42, '#fff3d8', X(u), 8.37, Z(v)); solid(u - 0.12, v - 0.12, u + 0.12, v + 0.12, 8); lights.push({ x: X(u), y: 8, z: Z(v), c: [1, 0.95, 0.85] }); }
  (city.benchSpots ||= []).push(...[[41, 15.7, 0], [48, 14.6, 0], [55, 14.2, 0], [37.5, 25, -Math.PI / 2], [27, 32.2, Math.PI], [18, 37, Math.PI / 2], [67, 15, Math.PI], [83.2, 6, Math.PI / 2], [83.2, 10.5, Math.PI / 2], [48, 51.6, Math.PI], [56, 51.6, Math.PI], [24.5, 42, -Math.PI / 2]].map(([u, v, ry]) => ({ x: X(u), z: Z(v), ry })));
  // London planes: tall ones inside the fence and along Lombard St
  (city.treeSpots ||= []).push(...[[32, 3, 1.9], [39, 5.5, 2], [47, 3.2, 1.8], [54, 6, 2], [44, 10.5, 1.5], [65, 20, 1.7], [58, 22, 1.9], [50, 25.5, 2], [42, 29, 1.8], [64.5, 29, 1.7], [22.3, 36, 1.7], [24, 48, 1.9], [2.2, 53.8, 1.7], [20.5, 53.6, 1.8], [3.2, 37, 1.5], [36, 44, 1.6], [47, 47, 1.8], [58, 42, 1.6], [68.4, 32, 1.7], [68.4, 44, 1.6], [2, 4, 1.7]].map(([u, v, s]) => ({ x: X(u), z: Z(v), s })));
  for (const u of [14, 28, 44, 76, 92, 108]) city.treeSpots.push({ x: X(u), z: Z0 - 4, s: 1.25 });

  // ---------- signs ----------
  for (const [ry, dz] of [[Math.PI, -0.06], [0, 0.06]]) sign('SEGER PARK', X(56.6), 2.25, Z(0.75 + dz), ry, 3.4, 0.8, { fg: '#ffffff', bg: '#234a36', glow: false, glowPts: false }); for (const u of [55, 58.2]) { pole(0.05, 2.7, '#23262a', u, 0.75); }
  const corner = (x, z, ns, ew) => { B.add('vc', G.cyl(0.04, 0.04, 3.2, 6), '#7d8286', { pos: [x, 1.6, z] }); colliders.add({ x0: x - 0.1, x1: x + 0.1, z0: z - 0.1, z1: z + 0.1, h: 3, kind: 'prop' }); const o = { fg: '#ffffff', bg: '#1d6b41', w: 384, h: 96, glow: false, glowPts: false }; for (const s of [0, 1]) { sign(ew, x, 2.85, z + (s ? -0.03 : 0.03), s * Math.PI, 1.1, 0.27, o); sign(ns, x + (s ? -0.03 : 0.03), 3.15, z, (s ? -1 : 1) * Math.PI / 2, 1.1, 0.27, o); } };
  corner(X0 - 3, Z0 - 3, 'S 11TH ST', 'LOMBARD ST'); corner(RC.x1 + 3.4, Z0 - 3, 'S 10TH ST', 'LOMBARD ST'); corner(X0 - 3, Z(56.6), 'S 11TH ST', 'RODMAN ST'); corner(RC.x1 + 3.4, Z(56.6), 'S 10TH ST', 'RODMAN ST');

  // ---------- the store across Rodman St: one long building whose front is on South St. Really 31 m deep, here 9 m (South St is too close) ----------
  for (const [u0, u1, h] of [[0.8, 40.4, 8], [40.4, 80, 9.2], [80, 119.5, 8]]) { const f = add(X(u0), Z(66.8), X(u1), RC.z1, h, FS.painted, [0.98, 0.9, 0.8]); f.seed = 60 + u0; f.own = true; }

  city.crowdSpots.push({ x: X(cu), z: Z(33), n: 6, kind: 'hoops', name: 'Seger Park' }, { x: X(46), z: Z(20), n: 4, kind: 'idle' }, { x: X(22), z: Z(33.5), n: 3, kind: 'idle' });
  scene.add(flat.build(MAT, { shadows: false })); scene.add(drawWithin(B.build({ ...MAT, vc: MAT.vc }), 300));
  const w = wire.build({ mesh }, { shadows: false }); w.traverse((o) => { o.renderOrder = 2; }); scene.add(drawWithin(w, 130));
}
