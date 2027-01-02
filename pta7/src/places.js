// Landmarks at the size they are mapped in OpenStreetMap (footprints measured along the street grid, 1 unit = 1 m). The map is
// squeezed, so they stand closer together than in the city, and bigger ones take over the streets between blocks (LOTS in map.js).
// Heights: City Hall 167 m, One Liberty 288, Two Liberty 258.5, Comcast Center 297, Comcast Technology Center 342, Cira 133,
// 30th Street 35.4, Independence Hall 51.4, Temple's Bell Tower 30. The others are estimates from the number of floors.
import * as THREE from 'three';
import { Builder, G, extrudeShape } from './kit.js';
import { MAT } from './materials.js';
import { FACADE_STYLES as FS } from './textures.js';
import { colliders, blockRect, LOTS, BOUNDS } from './map.js';
import { rng } from './util.js';

const STONE = '#e8e4dc', STONE2 = '#d9d3c8', SLATE = '#55606a', GOLD = '#c9a24a', BRONZE = '#6b5a3a', WHITE = '#f1ebdf', GLASS = '#8fb0d0', LIME = '#d6c7a6';
const frustum = (w0, d0, w1, d1, h) => { // a roof that leans in on all sides
  const v = [[-w0 / 2, 0, -d0 / 2], [w0 / 2, 0, -d0 / 2], [w0 / 2, 0, d0 / 2], [-w0 / 2, 0, d0 / 2], [-w1 / 2, h, -d1 / 2], [w1 / 2, h, -d1 / 2], [w1 / 2, h, d1 / 2], [-w1 / 2, h, d1 / 2]], pos = [];
  for (const [a, b, c, d] of [[0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [4, 7, 6, 5]]) pos.push(...v[a], ...v[c], ...v[b], ...v[a], ...v[d], ...v[c]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
};

export function buildPlaces(scene, city, { add, zrect: paint, sign, neon, lights }) {
  // ground paint, pixel by pixel (2 m): the canvas would blend two kinds of ground into a third along every slanted edge
  const px = (v) => Math.round(v / 2) * 2, zrect = (x0, z0, x1, z1, v) => paint(px(x0), px(z0), px(x1), px(z1), v);
  const inside = (x0, z0, x1, z1, v, test) => { for (let z = px(z0); z < z1; z += 2) { let a = null; for (let x = px(x0); x <= x1 + 2; x += 2) { const t = x < x1 && test(x + 1, z + 1); if (t && a === null) a = x; else if (!t && a !== null) { paint(a, z, x, z + 2, v); a = null; } } } };
  const zcircle = (x, z, rad, v) => inside(x - rad, z - rad, x + rad, z + rad, v, (a, b) => Math.hypot(a - x, b - z) < rad);
  const zpath = (ax, az, bx, bz, w, v) => { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), m = w / 2; inside(Math.min(ax, bx) - m, Math.min(az, bz) - m, Math.max(ax, bx) + m, Math.max(az, bz) + m, v, (x, z) => { const t = ((x - ax) * dx + (z - az) * dz) / l; return t > 0 && t < l && Math.abs((x - ax) * dz - (z - az) * dx) / l < m; }); };
  const B = new Builder(), r = rng(1701), trees = (city.treeSpots ||= []), benches = (city.benchSpots ||= []), keep = (city.keepClear ||= []);
  // a wall of windows. From 200 up, the seed means a public building: no shops on its ground floor. Its own random numbers, so the rest of the city keeps the ones it was dealt
  const put = (x0, z0, x1, z1, h, style, tint, y, collide) => { const f = add(x0, z0, x1, z1, h, style, tint, y, collide); f.own = true; f.civic = ![FS.warehouse, FS.deco, FS.mosaic].includes(style); f.seed = r() * 100 + (f.civic ? 200 : 0); return f; };
  // a building from its outline: [x0, z0, x1, z1, height?] around (cx, cz)
  const mass = (cx, cz, h, style, tint, parts) => { for (const [x0, z0, x1, z1, hh = h] of parts) put(cx + x0, cz + z0, cx + x1, cz + z1, hh, style, tint); };
  const solid = (x0, z0, x1, z1, h, kind = 'prop') => colliders.add({ x0, x1, z0, z1, h, kind });
  const col = (x, z, rad, h, c, y = 0) => { B.add('stone', G.cyl(rad * 0.88, rad, h, 10), c, { pos: [x, y + h / 2, z] }); if (!y) solid(x - rad, z - rad, x + rad, z + rad, h); };
  const fill = (type, v) => { const l = LOTS.find((q) => q.type === type), rc = blockRect(l.cx, l.cz); zrect(rc.x0, rc.z0, rc.x1, rc.z1, v); return rc; };
  const tree = (x, z, s = 1.1) => trees.push({ x, z, s: s * (0.9 + r() * 0.2) });
  const bench = (x, z, ry = 0) => benches.push({ x, z, ry });

  // ================= CITY HALL: 135 x 142 m around a courtyard, tower on the north side =================
  {
    const tint = [1.1, 1.12, 1.17], S = FS.stone, rc = fill('cityhall', 7), H = 25, P = 4, AR = 9; // wall height, half the width of the arches and how high they are
    zrect(-35, -41, 34, 33, 3); zcircle(0, -4, 14, 7); void rc;
    // four wings. Each has an arch through the middle, as in the real one: you can walk in from Broad and from Market
    for (const s of [-1, 1]) {
      put(s < 0 ? -61 : 13.5, -60, s < 0 ? -13.5 : 61, -41, H, S, tint); put(s < 0 ? -61 : P, 33, s < 0 ? -P : 61, 63, H, S, tint);
      put(s < 0 ? -61 : 34, -41, s < 0 ? -35 : 61, 2 - P, H, S, tint); put(s < 0 ? -61 : 34, 2 + P, s < 0 ? -35 : 61, 33, H, S, tint);
      put(s < 0 ? -61 : 34, 2 - P, s < 0 ? -35 : 61, 2 + P, H - AR, S, tint, AR, false);
      put(s < 0 ? -13.5 : P, -66, s < 0 ? -P : 13.5, -39, 33, S, tint); // the tower's legs
      for (const [z0, z1] of [[-65, -49], [53, 68]]) { const x0 = s < 0 ? -65 : 51, x1 = s < 0 ? -51 : 65, cx = s * 58, cz = (z0 + z1) / 2, d = z1 - z0; put(x0, z0, x1, z1, 29, S, tint); B.box('stone', 15, 0.9, d + 1, STONE, cx, 29, cz); B.add('slate', frustum(14.4, d + 0.4, 7.5, d * 0.55, 8.5), SLATE, { pos: [cx, 29.4, cz] }); B.box('gold', 7.8, 0.35, d * 0.55 + 0.3, GOLD, cx, 38, cz); dormers(cx, 32.6, cz + 5.9, Math.PI, 2, 7); dormers(cx, 32.6, cz - 5.9, 0, 2, 7); dormers(cx - 5.7, 32.6, cz, Math.PI / 2, 2, 8); dormers(cx + 5.7, 32.6, cz, -Math.PI / 2, 2, 8); }
    }
    put(-P, 33, P, 63, H - AR, S, tint, AR, false); put(-P, -66, P, -39, 33 - AR, S, tint, AR, false);
    // the middle pavilions. out: the way they face, at: where the wall behind them is, half: half their width, deep: how far they stand out
    for (const { dx, dz, at, c, half, deep } of [{ dx: 0, dz: 1, at: 63, c: 0, half: 14, deep: 8 }, { dx: 0, dz: -1, at: 66, c: 0, half: 11.5, deep: 5 }, { dx: -1, dz: 0, at: 61, c: 2, half: 11, deep: 7 }, { dx: 1, dz: 0, at: 61, c: 2, half: 13, deep: 7 }]) {
      const box = (a0, a1, d0, d1, h, y, k) => { const q = [dx * (at + d0), dx * (at + d1)].sort((p, n) => p - n), w = [dz * (at + d0), dz * (at + d1)].sort((p, n) => p - n); return dx ? put(q[0], c + a0, q[1], c + a1, h, S, tint, y, k) : put(c + a0, w[0], c + a1, w[1], h, S, tint, y, k); };
      box(-half, -P, 0, deep - 1.2, 33); box(P, half, 0, deep - 1.2, 33); box(-P, P, 0, deep - 1.2, 33 - AR, AR, false);
      const ry = Math.atan2(dx, dz), w = half * 2, X = (a, d) => (dx ? dx * (at + d) : c + a), Z = (a, d) => (dx ? c + a : dz * (at + d)), trim = (W, h, D, y, d, cc = STONE) => B.box('stone', W, h, D, cc, X(0, d), y, Z(0, d), ry);
      for (const s of [-1, 1]) for (const a of [P + 0.9, (P + half) / 2, half - 0.7]) { col(X(s * a, deep - 0.5), Z(s * a, deep - 0.5), 0.5, 11, STONE); col(X(s * a, deep - 0.5), Z(s * a, deep - 0.5), 0.42, 9.5, STONE, 12); }
      trim(w, 1, 1.4, 11.5, deep - 0.6); trim(w, 1.1, 1.4, 22, deep - 0.6); trim(w + 1, 1, deep + 1, 33, deep / 2 - 0.4);
      B.add('stone', extrudeShape([[-half, 0], [half, 0], [0, 4]], 1.2), STONE, { pos: [X(0, deep - 0.6), 22.5, Z(0, deep - 0.6)], rot: [0, ry, 0] });
      B.add('stone', extrudeShape([[P, AR + 0.3], [-P, AR + 0.3], [-P, AR - P], ...Array.from({ length: 13 }, (_, i) => { const a = Math.PI - i / 12 * Math.PI; return [Math.cos(a) * (P - 0.05), AR - P + Math.sin(a) * (P - 0.2)]; })], 1.1), STONE2, { pos: [X(0, deep - 1.4), 0, Z(0, deep - 1.4)], rot: [0, ry, 0] }); // the arch
      B.add('stone', new THREE.TorusGeometry(P, 0.4, 6, 18, Math.PI), STONE, { pos: [X(0, deep - 0.9), AR - P, Z(0, deep - 0.9)], rot: [0, ry, 0] });
      if (dz !== -1) { B.add('slate', frustum(dx ? 9 : w, dx ? w : 10, dx ? 3 : w * 0.7, dx ? w * 0.7 : 3, 9), SLATE, { pos: [X(0, 1), 33.4, Z(0, 1)] }); dormers(X(0, 4.2), 36.5, Z(0, 4.2), ry + Math.PI, 3, w * 0.6); }
      lights.push({ x: X(0, deep + 3), y: 5, z: Z(0, deep + 3), c: [1, 0.85, 0.6] });
    }
    // roofs of the wings and the string courses around them
    for (const [x, z, w, d] of [[0, -50.5, 104, 17], [0, 48, 104, 28], [-48, -4, 24, 74], [47.5, -4, 25, 74]]) { B.box('stone', w + 1.6, 0.9, d + 1.6, STONE, x, H, z); B.add('slate', frustum(w, d, w - 9, d - 9, 5), SLATE, { pos: [x, H + 0.4, z] }); }
    for (const [x, z, ry, n, span] of [[-38, -58, 0, 5, 42], [38, -58, 0, 5, 42], [-33, 61, Math.PI, 4, 32], [33, 61, Math.PI, 4, 32], [-59, -28, Math.PI / 2, 4, 32], [-59, 32, Math.PI / 2, 4, 30], [59, -28, -Math.PI / 2, 4, 32], [59, 32, -Math.PI / 2, 4, 30]]) dormers(x, H + 2.2, z, ry, n, span);
    function dormers(x, y, z, ry, n, span) { const cs = Math.cos(ry), sn = Math.sin(ry); for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * span, px = x + cs * t, pz = z - sn * t; B.box('stone', 1.6, 2.4, 1.6, STONE, px, y, pz, ry); B.box('glass', 0.85, 1.4, 0.1, '#1a2230', px - sn * 0.82, y - 0.1, pz - cs * 0.82, ry); B.add('stone', G.cone(1.15, 0.9, 4), STONE2, { pos: [px, y + 1.65, pz], rot: [0, ry + Math.PI / 4, 0] }); } }
    // the tower, 167 m to the top of William Penn's hat
    const tz = -52.5; put(-12.5, tz - 12.5, 12.5, tz + 12.5, 76, S, tint, 27, false);
    const T = new Builder(), W = STONE, W2 = STONE2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.box('stone', 2.6, 58, 2.6, W, sx * 10, 55, sz * 10);
    for (const y of [40, 62]) T.box('stone', 21.4, 0.8, 21.4, W2, 0, y, 0);
    T.box('stone', 23, 1.6, 23, W, 0, 84.6, 0); T.box('stone', 17, 14, 17, W, 0, 92.4, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) T.add('stone', G.cyl(0.6, 0.7, 13, 10), W, { pos: [sx * 8.6, 92.4, sz * 8.6] });
    for (const [dx, dz, ry] of [[0, -1, 0], [0, 1, Math.PI], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]]) {
      const f = 8.55, at = (d, lx = 0) => [dx * (f + d) + Math.abs(dz) * lx, dz * (f + d) + Math.abs(dx) * lx];
      T.add('emissive', G.cyl(4.2, 4.2, 0.3, 32), '#f6f0de', { pos: [dx * f, 92, dz * f], rot: [Math.PI / 2, 0, -ry] });
      T.add('gold', G.torus(4.3, 0.32, 8, 32), GOLD, { pos: [dx * (f + 0.18), 92, dz * (f + 0.18)], rot: [0, ry, 0] });
      for (let k = 0; k < 12; k++) { const a = k / 6 * Math.PI, [x, z] = at(0.25, Math.cos(a) * 3.6); T.box('vc', 0.18, 0.55, 0.1, '#1a1a1a', x, 92 + Math.sin(a) * 3.6, z, ry); }
      { const [x, z] = at(0.32); T.box('vc', 0.32, 3.1, 0.12, '#111', x, 93.3, z, ry); const [u, v] = at(0.36, 1); T.box('vc', dz ? 2.3 : 0.12, 0.3, dx ? 2.3 : 0.12, '#111', u, 92, v); }
      T.add('stone', extrudeShape([[-7, 0], [7, 0], [0, 2.6]], 0.8), W, { pos: [dx * f * 1.02, 99.4, dz * f * 1.02], rot: [0, ry, 0] }); lights.push({ x: dx * 17, y: 112, z: tz + dz * 17, c: [1, 0.95, 0.8] });
    }
    T.box('stone', 18.6, 1.2, 18.6, W2, 0, 99.8, 0); T.add('stone', G.cyl(6.6, 7.4, 12, 8), W, { pos: [0, 106.4, 0], rot: [0, Math.PI / 8, 0] });
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 4 * Math.PI, b = a + Math.PI / 8; T.add('stone', G.cyl(0.45, 0.5, 10.5, 8), W, { pos: [Math.cos(a) * 7.9, 106, Math.sin(a) * 7.9] }); T.box('glass', 1.9, 6.5, 0.2, '#1d2836', Math.cos(b) * 6.95, 106.5, Math.sin(b) * 6.95, -b + Math.PI / 2); }
    T.add('stone', G.cyl(8.6, 8.6, 1, 8), W2, { pos: [0, 112, 0], rot: [0, Math.PI / 8, 0] }); T.add('stone', G.cyl(4.8, 6.2, 7, 8), W, { pos: [0, 116, 0], rot: [0, Math.PI / 8, 0] });
    T.add('stone', new THREE.SphereGeometry(4.9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#efeae0', { pos: [0, 119.4, 0], scale: [1, 1.45, 1] });
    for (let i = 0; i < 8; i++) T.add('gold', new THREE.TorusGeometry(4.95, 0.12, 4, 16, Math.PI / 2), GOLD, { pos: [0, 119.4, 0], rot: [0, i / 4 * Math.PI, 0], scale: [1, 1.45, 1] });
    T.add('stone', G.cyl(1.3, 1.8, 3.2, 8), W, { pos: [0, 127.6, 0] });
    for (const [a, b, h, y] of [[0.75, 1.15, 5.2, 131.8], [0.5, 0.7, 1.4, 134.9], [1.05, 1.05, 0.18, 136.6], [0.5, 0.55, 0.6, 136.9]]) T.add('vc', G.cyl(a, b, h, 12), BRONZE, { pos: [0, y, 0] }); // William Penn
    T.add('vc', G.sphere(0.62, 10, 8), BRONZE, { pos: [0, 136.1, 0] }); T.box('vc', 0.4, 0.4, 2.4, BRONZE, 0.85, 134.4, -0.9, 0, { rx: -0.5 });
    const g = T.build({ ...MAT, vc: MAT.grain }); g.scale.set(1.25, 167 / 137.2, 1.25); g.position.set(0, 0, tz); scene.add(g);
    lights.push({ x: 0, y: 144, z: tz + 14, c: [1, 0.85, 0.6] }); for (let i = 0; i < 8; i++) neon(Math.cos(i) * 13, 105, tz + Math.sin(i) * 13, [1, 0.85, 0.55], 14);
    for (const [x, z, n, kind, name] of [[-18, 79, 8, 'photo', 'City Hall'], [-79, 30, 5, 'idle'], [79, -28, 4, 'idle'], [12, 10, 3, 'idle']]) city.crowdSpots.push({ x, z, n, kind, name });
    for (const s of [-1, 1]) { bench(s * 24, 76, 0); bench(s * 34, 76, 0); bench(-76, 2 + s * 22, -Math.PI / 2); bench(76, 2 + s * 22, Math.PI / 2); for (const a of [26, 44, 62]) { tree(s * a, 83, 0.9); tree(s * 83, a - 4, 0.9); } }
  }

  // ================= RITTENHOUSE SQUARE: 173 x 173 m =================
  { const c = fill('rittenhouse', 1), m = -300, n = 300, w = 5; zcircle(m, n, 26, 3); zcircle(m, n, 62, 3); zcircle(m, n, 57, 1); zcircle(m, n, 22, 3); zpath(c.x0, c.z0, c.x1, c.z1, w, 3); zpath(c.x1, c.z0, c.x0, c.z1, w, 3);
    for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 8 * Math.PI; bench(m + Math.sin(a) * 59.5, n + Math.cos(a) * 59.5, Math.round((a + Math.PI) / (Math.PI / 2)) * Math.PI / 2); } city.crowdSpots.push({ x: m + 30, z: n + 30, n: 6, kind: 'idle' }, { x: m - 40, z: n + 40, n: 5, kind: 'idle' }); }

  // ================= READING TERMINAL MARKET, with the old train shed on its back: 79 x 170 m (83 x 178 in reality) =================
  {
    fill('reading', 3); const cx = 150, z1 = -16.5, k = 0.955, x = (v) => cx + v * k, z = (v) => z1 + (v - 89) * k, t = [1.1, 0.95, 0.9]; put(x(-41.3), z(-66), x(41.3), z1, 18, FS.warehouse, t); put(x(-18), z(-89), x(19), z(-66), 18, FS.warehouse, t);
    const len = z(70) - z(-62); B.add('slate', new THREE.CylinderGeometry(36, 36, len, 28, 1, false, -Math.PI / 2, Math.PI), '#5d6f68', { pos: [cx, 18, z(4)], rot: [-Math.PI / 2, 0, 0], scale: [1, 1, 0.34] });
    sign('READING TERMINAL MARKET', cx, 14, z1 + 0.3, 0, 40, 4, { fg: '#ffd25a', w: 1024, h: 100 }); sign('READING TERMINAL MARKET', cx, 13, z(-89) - 0.3, Math.PI, 26, 2.6, { fg: '#ffd25a', w: 1024, h: 100 });
    for (let q = cx - 34; q < cx + 36; q += 8) B.box('vc', 6, 0.6, 3, '#7b2a20', q + 2, 4.2, z1 + 1.4); city.crowdSpots.push({ x: 150, z: z1 + 4, n: 8, kind: 'idle' });
    for (const s of [-1, 1]) for (const q of [-182, -174]) tree(cx + s * 30, q, 0.9);
  }

  // ================= 30TH STREET STATION: 209 x 195 m, 35.4 m tall, with its two porticos =================
  {
    const cx = -905, cz = -135, t = [1.15, 1.08, 0.95]; zrect(-1000, -236, -796, -30, 7); mass(cx, cz, 22, FS.stone, t, [[-16, -97, 82, 97], [-105, -91, -16, -47, 18]]); put(cx + 4, cz - 78, cx + 62, cz + 78, 13.4, FS.stone, t, 22, false);
    for (const s of [-1, 1]) { const a = s < 0 ? -37 : 82, b = s < 0 ? -16 : 105, px = s < 0 ? a + 2 : b - 2, mid = (a + b) / 2; B.box('stone', b - a, 4, 46, LIME, cx + mid, 23, cz + 22); B.box('stone', b - a + 1.4, 1, 47, STONE2, cx + mid, 25.5, cz + 22); for (let i = 0; i < 6; i++) col(cx + px, cz + 2 + i * 8, 1.6, 21, LIME); for (const e of [0, 44]) put(cx + a + (s < 0 ? 4 : 0), cz + e - 1, cx + b - (s < 0 ? 0 : 4), cz + e + 1, 21, FS.stone, t); }
    for (let i = 0; i < 10; i++) { const x = cx - 8 + i * 9; B.box('stone', 2.2, 20, 1, LIME, x, 10, cz + 97.4); solid(x - 1.1, cz + 96.9, x + 1.1, cz + 97.9, 20); } B.box('stone', 100, 2.4, 3, LIME, cx + 33, 22, cz + 96.6);
    sign('30TH STREET STATION', cx + 33, 18.4, cz + 98.2, 0, 34, 2.4, { fg: '#ffe9b0', bg: '#2b2620', w: 1024, glow: false, h: 72 }); sign('30TH STREET STATION', cx + 105.8, 23, cz + 22, Math.PI / 2, 32, 2.3, { fg: '#ffe9b0', bg: '#2b2620', w: 1024, glow: false, h: 74 });
    for (let i = 0; i < 9; i++) for (const s of [0, 1]) if (i !== 4 && (s || i > 2)) tree(s ? -806 : -992, -214 + i * 20, 1); 
    { const x = -945, z = -283; mass(x, z, 120, FS.glass, [1, 1, 1], [[-39, -19.5, 38, 19.5]]); put(x - 30, z - 14, x + 26, z + 12, 13, FS.glass, [1, 1, 1], 120, false); } // Cira Centre
  }

  // ================= INDEPENDENCE HALL: 80 x 23 m (83 in reality), steeple 51.4 m. And the Liberty Bell Center across Chestnut =================
  {
    const cx = 450, cz = 164, t = [1.05, 1, 1], s = 0.96, q = (v) => cx + v * s; zrect(412, 112, 488, 188, 2); zrect(444, 112, 456, 152, 3);
    put(q(-16), cz - 11, q(16), cz + 3, 12, FS.colonial, t); B.add('vc', extrudeShape([[-7.6, 0], [7.6, 0], [3, 4], [-3, 4]], 32), '#4a3a32', { pos: [cx, 12, cz - 4], rot: [0, Math.PI / 2, 0] }); B.box('vc', 32, 0.6, 1, WHITE, cx, 16.2, cz - 7); B.box('vc', 32, 0.6, 1, WHITE, cx, 16.2, cz - 1);
    for (const e of [-1, 1]) { const a = Math.min(q(e * 27), q(e * 42)), b = Math.max(q(e * 27), q(e * 42)); put(a, cz - 12, b, cz - 2, 8, FS.colonial, t); B.add('vc', extrudeShape([[-5.5, 0], [5.5, 0], [0, 4]], b - a + 0.8), '#4a3a32', { pos: [(a + b) / 2, 8, cz - 7], rot: [0, Math.PI / 2, 0] }); for (let i = 0; i < 4; i++) { const x = q(e * (17.4 + i * 2.9)); B.box('vc', 0.7, 4, 0.7, WHITE, x, 2, cz - 9.5); B.box('vc', 0.7, 4, 0.7, WHITE, x, 2, cz - 6.5); solid(x - 0.35, cz - 9.9, x + 0.35, cz - 6.1, 4); } B.box('vc', 10.8, 1.2, 4.2, '#8f472e', q(e * 21.5), 4.6, cz - 8); B.add('vc', extrudeShape([[-2.6, 0], [2.6, 0], [0, 1.6]], 10.8), '#4a3a32', { pos: [q(e * 21.5), 5.2, cz - 8], rot: [0, Math.PI / 2, 0] }); }
    const tz = cz + 7.3; put(cx - 5.3, cz + 3, cx + 5.3, cz + 11.5, 21, FS.colonial, t); B.box('vc', 11.4, 0.8, 9.6, WHITE, cx, 21.2, tz); B.box('vc', 8.6, 7, 8, WHITE, cx, 25, tz);
    for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const k = dx ? 4.35 : 4.05; B.add('emissive', G.cyl(1.7, 1.7, 0.2, 18), '#fff8e0', { pos: [cx + dx * k, 25.2, tz + dz * k], rot: [dz ? Math.PI / 2 : 0, 0, dx ? Math.PI / 2 : 0] }); }
    B.box('vc', 9.4, 0.6, 8.8, WHITE, cx, 28.7, tz); B.add('vc', G.cyl(2.9, 3.5, 6, 8), WHITE, { pos: [cx, 32, tz] }); for (let i = 0; i < 8; i++) { const a = i / 4 * Math.PI; B.box('vc', 0.6, 4, 0.4, '#2b2f36', cx + Math.cos(a) * 3.15, 32, tz + Math.sin(a) * 3.15, -a + Math.PI / 2); }
    B.add('vc', G.cyl(3.5, 3.5, 0.4, 8), WHITE, { pos: [cx, 35.1, tz] }); B.add('vc', G.cyl(1.7, 2.6, 4.6, 8), WHITE, { pos: [cx, 37.5, tz] }); B.add('vc', G.cone(1.7, 9.6, 8), '#e9e2d2', { pos: [cx, 44.6, tz] }); B.add('gold', G.sphere(0.45), GOLD, { pos: [cx, 49.6, tz] }); B.add('gold', G.cyl(0.06, 0.06, 1.6, 6), GOLD, { pos: [cx, 50.6, tz] });
    const bx = 424, b0 = 13, b1 = 89; zrect(412, 16, 436, 88, 3); put(bx - 7, b0 + 20, bx + 11, b1 - 14, 7, FS.glass, [1.1, 1.1, 1.1]); put(bx - 11, b0, bx + 5, b0 + 20, 8, FS.stone, [1.2, 1.2, 1.2]); put(bx - 7, b1 - 14, bx + 8, b1, 9, FS.glass, [1.1, 1.1, 1.1]); B.box('vc', 23, 0.5, b1 - b0 + 1, '#e9e6de', bx + 0.3, 7.6, (b0 + b1) / 2); sign('LIBERTY BELL CENTER', bx + 11.3, 5.6, 52, Math.PI / 2, 20, 1.6, { fg: '#f4efe4', bg: '#39424a', w: 1024, glow: false, h: 90, glowPts: false });
  }

  // ================= THE SKYLINE =================
  {
    const one = [1, 1, 1], top = (x, z, w, d, steps) => { let y = 0; for (const [k, h] of steps) { if (y) put(x - w * k / 2, z - d * k / 2, x + w * k / 2, z + d * k / 2, h, FS.glass, one, y, false); y += h; } return y; };
    { const x = -250, z = 52; zrect(-288, 16, -212, 88, 3); put(x - 24, z - 24.7, x + 24, z + 24.7, 14, FS.deco, one); put(x - 21, z - 21, x + 21, z + 21, 206, FS.glass, one, 14, false); const y = top(x, z, 42, 42, [[1, 220], [0.8, 10], [0.6, 10], [0.4, 8]]); B.add('metal', G.cone(8, 16, 4), GLASS, { pos: [x, y + 8, z], rot: [0, Math.PI / 4, 0] }); B.add('metal', G.cyl(0.25, 0.7, 30, 8), '#c9d6e2', { pos: [x, 273, z] }); for (const s of [-1, 1]) for (const a of [0, 1]) B.add('metal', extrudeShape([[-15, 0], [15, 0], [0, 16]], 1), GLASS, { pos: [x + (a ? s * 20 : 0), 219, z + (a ? 0 : s * 20)], rot: [0, a * Math.PI / 2, 0] }); } // One Liberty Place
    { const x = -150, z = 52; zrect(-188, 16, -112, 88, 3); put(x - 19, z - 22, x + 19, z + 22, 12, FS.deco, one); put(x - 17, z - 19, x + 17, z + 19, 200, FS.glass, one, 12, false); const y = top(x, z, 34, 38, [[1, 212], [0.78, 9], [0.58, 8]]); B.add('metal', G.cone(14, 29.5, 4), GLASS, { pos: [x, y + 14.75, z], rot: [0, Math.PI / 4, 0] }); } // Two Liberty Place
    { const x = -250, z = -51.5; zrect(-288, -88, -212, -16, 3); put(x - 10, z - 31.5, x + 29, z + 31.5, 268, FS.glass, one); put(x + 29, z - 23, x + 39.5, z + 13, 268, FS.glass, one); put(x - 39.5, z - 30, x - 10, z + 14, 14, FS.glass, one); put(x - 6, z - 22, x + 30, z + 22, 29, FS.glass, one, 268, false); sign('COMCAST', x + 9, 260, z + 31.9, 0, 26, 4, { fg: '#ffffff', w: 1024, h: 150, glowPts: false }); } // Comcast Center
    { const x = -392, z = -52; fill('comcast', 3); put(x - 58, z - 24.5, x - 18, z + 24.5, 58, FS.glass, one); put(x - 18, z - 24.5, x + 58, z + 24.5, 270, FS.glass, one); put(x - 8, z - 18, x + 46, z + 18, 34, FS.glass, one, 270, false); put(x + 12, z - 9, x + 26, z + 9, 38, FS.glass, one, 304, false); sign('COMCAST TECHNOLOGY CENTER', x, 9, z + 24.9, 0, 30, 2.4, { fg: '#ffffff', w: 1024, h: 90, glowPts: false }); put(-488, -88, -458, -16, 40, FS.stone, one); for (let i = 0; i < 4; i++) tree(-325, -80 + i * 18, 0.9); } // Comcast Technology Center
  }

  // ================= THE FRANKLIN INSTITUTE: 127 x 122 m, facing Logan Circle =================
  {
    const x = -478, z = -224, t = [1.12, 1.08, 1]; fill('franklin', 1); zrect(-414, -244, -412, -204, 3); mass(x, z, 20, FS.stone, t, [[-22, -56, 48, 39], [-46, -41, -22, 39], [-64, -56, -22, -41, 14], [-20, -61, 5, -56, 17], [-55, -18, -46, 6, 14], [2, 39, 47, 58, 15], [9, 58, 30, 61, 12]]);
    for (let i = 0; i < 6; i++) col(x + 61.5, z - 9 + i * 4, 1, 14, LIME); B.box('stone', 16, 2, 23.4, LIME, x + 56, 15, z + 1); B.box('stone', 17, 1, 24, STONE2, x + 56.3, -0.4, z + 1); B.add('stone', extrudeShape([[-12, 0], [12, 0], [0, 5]], 15), LIME, { pos: [x + 56, 16, z + 1], rot: [0, Math.PI / 2, 0] });
    B.add('stone', G.cyl(12, 12, 4, 24), STONE2, { pos: [x + 10, 22, z + 14] }); B.add('slate', new THREE.SphereGeometry(11.5, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#6b8f86', { pos: [x + 10, 24, z + 14], scale: [1, 0.55, 1] }); sign('THE FRANKLIN INSTITUTE', x + 64.2, 15, z + 1, Math.PI / 2, 20, 1.7, { fg: '#fff3d6', bg: '#2b2620', w: 1024, glow: false, h: 88, glowPts: false }); city.crowdSpots.push({ x: x + 66 + 1, z: z + 16, n: 5, kind: 'tourist', name: 'The Franklin Institute' });
    for (let i = 0; i < 26; i++) { const a = -586 + r() * 172, b = -286 + r() * 172; if ((a < x - 68 || b > z + 65) && a < -415) tree(a, b, 1.2); }
  }

  // ================= TEMPLE UNIVERSITY. The campus is 871 x 839 m in reality; these are its best known buildings, each at its real size =================
  {
    const sg = (s, x, y, z, ry, w, h = 1.5) => sign(s, x, y, z, ry, w, h, { fg: '#ffffff', bg: '#9d2235', w: 1024, glow: false, h: Math.round(1024 * h / w), glowPts: false }), brick = [1, 0.92, 0.88], pale = [1.1, 1.08, 1.02]; fill('temple', 1);
    // brick walks: Polett Walk across, Liacouras Walk down, and the paths of the quad
    for (const q of [[112, -651, 388, -645], [171.5, -788, 177.5, -612], [176, -709, 322, -701], [290, -788, 320, -705], [205, -701, 247, -678]]) zrect(...q, 2); zcircle(226, -690, 11, 3); zpath(240, -788, 289, -709, 4.5, 2);
    { const x = 142, z = -722; mass(x, z, 20, FS.stone, pale, [[-30, -64, 21, -8], [-25, -8, 29.5, 30], [-25, 30, 10, 68]]); put(x - 24, z - 8, x + 24, z + 26, 5, FS.glass, [1, 1, 1], 20, false); for (const [ax, az, ry, w] of [[24.4, -36, Math.PI / 2, 20], [29.7, 12, Math.PI / 2, 26], [-8, 68.2, 0, 24]]) { const k = w / 2, arch = () => extrudeShape([[-k, 0], [k, 0], ...Array.from({ length: 9 }, (_, i) => { const a = (i + 1) / 10 * Math.PI; return [Math.cos(a) * k, Math.sin(a) * 9]; })], 0.5); if (ax === 24.4) ax_(ax - 3.2); else ax_(ax); function ax_(q) { const t = ry ? 0.4 : k, u = ry ? k : 0.4; solid(x + q - t, z + az - u, x + q + t, z + az + u, 7); B.add('wood', arch(), '#a8763f', { pos: [x + q, 0.02, z + az], rot: [0, ry, 0] }); B.add('glass', arch().scale(0.82, 0.82, 1.3), '#22303a', { pos: [x + q, 0.02, z + az], rot: [0, ry, 0] }); } } sg('CHARLES LIBRARY', x + 21.4, 14, z - 36, Math.PI / 2, 20, 2); } // granite, with arches of cedar over the doors
    { const x = 232, z = -644.5; mass(x, z, 19, FS.stone, [1, 0.97, 0.92], [[-57.5, -21, 33, 32], [33, -32, 52, 14], [52, -10, 57.5, 9]]); sg('PALEY HALL', x - 12, 15, z - 21.3, Math.PI, 14); }
    { const x = 208, z = -749; mass(x, z, 17, FS.rowhouse, brick, [[-23, -39, 23, 8], [-5, 8, 7, 12], [-9, 12, 7, 38.5]]); sg('BEURY HALL', x, 13, z + 8.3, 0, 14); }
    { const x = 355, z = -755; mass(x, z, 45, FS.stone, pale, [[-33, -33, 6, 32], [6, -27, 25, 32], [25, -7, 33, 34]]); sg('GLADFELTER HALL', x - 33.4, 8, z, -Math.PI / 2, 18); }
    { const x = 340.5, z = -689.5; mass(x, z, 45, FS.stone, pale, [[-47.5, -27.5, 1, 27], [1, -26, 30, 12], [30, -20, 47.5, 20]]); sg('ANDERSON HALL', x - 24, 8, z + 27.4, 0, 18); }
    { const x = 226, z = -690; for (const s of [-1, 1]) B.box('vc', 0.9, 28, 4, '#b9a68e', x + s * 1.6, 14, z); for (const s of [-1, 1]) B.box('vc', 2.4, 28, 0.6, '#c9b8a0', x, 14, z + s * 1.6); B.box('vc', 4.4, 1.2, 4.6, '#d8cbb4', x, 29.4, z); for (const y of [20, 24]) B.box('vc', 4.2, 0.5, 4.2, '#d8cbb4', x, y, z); B.box('emissive', 2.6, 3, 3.5, '#ffd9a0', x, 26, z); solid(x - 2.1, z - 2.1, x + 2.1, z + 2.1, 30); sg('TEMPLE', x, 12, z + 2.1, 0, 2.6, 0.8); lights.push({ x, y: 24, z: z - 6, c: [1, 0.8, 0.6] }); }
    city.crowdSpots.push({ x: 236, z: -699, n: 14, kind: 'student', name: 'Temple' }, { x: 236, z: -672, n: 6, kind: 'student' }, { x: 305, z: -740, n: 7, kind: 'student' });
    for (const [x, z] of [[245, -776], [256, -752], [268, -735], [280, -775], [262, -712], [281, -690], [272, -776], [198, -694], [186, -697], [120, -638], [130, -622], [148, -640], [160, -625], [306, -640], [325, -622], [345, -640], [365, -622], [380, -640], [250, -735]]) tree(x, z, 1.2); for (const [x, z, a] of [[215, -697.5, 0], [238, -681, 0], [256, -699, Math.PI], [270, -699, Math.PI], [292, -760, -Math.PI / 2], [292, -735, -Math.PI / 2], [320, -643.5, Math.PI], [350, -643.5, Math.PI]]) bench(x, z, a);
    // along Broad Street
    mass(38.5, -751.5, 20, FS.stone, pale, [[-22, -36, 22, 36.5]]); sg('MITTEN HALL', 16.2, 9, -751, -Math.PI / 2, 14); mass(74.5, -733, 14, FS.stone, pale, [[-13.5, -20.3, 13.5, 20.3]]); sg('SULLIVAN HALL', 74.5, 8, -712.3, 0, 12);
    { const x = 39, z = -640; zrect(16, -674, 75, -612, 1); mass(x, z, 15, FS.stone, [0.95, 0.9, 0.86], [[-23, -16.6, 23, 16.6]]); B.add('slate', extrudeShape([[-17.4, 0], [17.4, 0], [0, 12]], 46.6), SLATE, { pos: [x, 15, z], rot: [0, Math.PI / 2, 0] }); B.add('glass', G.cyl(4.6, 4.6, 0.3, 28), '#7a4a8a', { pos: [x - 23.2, 15, z], rot: [0, 0, Math.PI / 2] }); B.add('stone', G.torus(4.7, 0.4, 8, 28), LIME, { pos: [x - 23.3, 15, z], rot: [0, Math.PI / 2, 0] }); sg('TEMPLE PERFORMING ARTS CENTER', x - 23.5, 7, z, -Math.PI / 2, 22); }
    { const rc = fill('liacouras', 3), x = -76, z = -660; mass(x, z, 17, FS.stone, pale, [[-58, -43, 58, 42], [-46, -47.5, 41, -43], [-48, 42, 41, 47.5]]); B.add('slate', frustum(112, 82, 70, 46, 7), '#7c8288', { pos: [x, 17, z] }); put(x + 58, z - 25, x + 58.6, z + 25, 11.5, FS.glass, [1, 1, 1]); sg('LIACOURAS CENTER', x + 58.6, 14, z, Math.PI / 2, 26, 2.6); zrect(rc.x0, rc.z0, rc.x1, -712, 1); for (let i = 0; i < 18; i++) tree(-182 + r() * 160, -770 + r() * 50, 1.2); city.crowdSpots.push({ x: -13.6, z: -672, n: 5, kind: 'student' }); }
  }

  // ================= RICHIE'S CAFE, 1802 N Warnock St: 16 x 30 m =================
  { const x = 420, z = -745; put(x - 8, z - 15, x + 8, z + 15, 9, FS.rowhouse, [1, 0.95, 0.9]); B.box('vc', 16.5, 0.6, 30.5, '#2a2624', x, 9, z); for (let i = 0; i < 5; i++) { B.box('vc', 0.16, 2.9, 3.1, '#3a2a22', x - 8.02, 1.9, z - 9.4 + i * 3.2); if (i !== 3) { B.box('glass', 0.2, 2.3, 2.7, '#4a5a62', x - 8.06, 2, z - 9.4 + i * 3.2);  } else B.box('vc', 0.2, 2.5, 1.3, '#9d2235', x - 8.08, 1.3, z - 9.4 + i * 3.2); } B.box('vc', 1.6, 0.25, 22, '#9d2235', x - 8.8, 3.6, z, 0, { rz: 0.25 }); sign("RICHIE'S CAFE", x - 8.3, 5.1, z, -Math.PI / 2, 12, 1.8, { fg: '#ffd25a' }); lights.push({ x: x - 11, y: 3, z, c: [1, 0.8, 0.5] }); city.crowdSpots.push({ x: 408.8, z: z + 8, n: 4, kind: 'student' }); }

  // ================= PHILADELPHIA'S MAGIC GARDENS, 1020 South St: 20 x 22 m, across South Street from Seger Park =================
  {
    const x0 = 165, z0 = 512, C = ['#e7b83b', '#2e8bff', '#e0543a', '#3fae6a', '#f3ead8', '#ff4fa3']; put(x0, z0, x0 + 20.4, z0 + 14, 9, FS.mosaic, [1, 1, 1]); put(x0 + 11, z0 + 14, x0 + 20.4, z0 + 18, 5, FS.mosaic, [1, 1, 1]); put(x0 + 15, z0 + 18, x0 + 20.4, z0 + 22, 4, FS.mosaic, [1, 1, 1]);
    // plates, mirrors and waves of tile on the street wall, and the arched gate
    const disc = (x, y, rad, c, k) => B.add('vcFlat', G.cyl(rad, rad, 0.08, 20), c, { pos: [x, y, z0 - 0.03 * k], rot: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 18; i++) { const x = x0 + 1.2 + (i % 9) * 2.25, y = (i < 9 ? 2.1 : 6.6) + r() * 1.3, s = 0.55 + r() * 0.45; if (Math.abs(x - x0 - 10.2) < 2.6 && i < 9) continue; disc(x, y, s, r.pick(C), 1); disc(x, y, s * 0.68, r.pick(C), 2); disc(x, y, s * 0.36, '#cfe3ea', 3); }
    for (const [y, c] of [[4.5, C[0]], [4.85, C[1]], [5.2, C[4]]]) for (let i = 0; i < 40; i++) B.box('vcFlat', 0.56, 0.26, 0.1, c, x0 + 0.27 + i * 0.51, y + Math.sin(i * 0.55) * 0.3, z0 - 0.04, 0, { rz: Math.cos(i * 0.55) * 0.3 });
    for (let i = 0; i < 3; i++) B.add('vcFlat', new THREE.TorusGeometry(1.5 + i * 0.28, 0.15, 5, 16, Math.PI), C[i * 2], { pos: [x0 + 10.2, 2, z0 - 0.06] }); B.box('vcFlat', 2.7, 2.1, 0.1, '#20242c', x0 + 10.2, 1.05, z0 - 0.03); for (let i = 0; i < 9; i++) { const x = x0 + 0.8 + (i % 3) * 4, z = z0 + 16 + (i / 3 | 0) * 2.6; B.box('vcFlat', 1, 1.6 + r(), 0.4, r.pick(C), x, 1, z, r() * 3); solid(x - 0.5, z - 0.4, x + 0.5, z + 0.4, 1.8); }
    sign("PHILLY'S MAGIC GARDENS", x0 + 10.2, 10.6, z0 - 0.3, Math.PI, 18, 2.4, { fg: '#ffe14d', w: 1024, h: 120 }); city.crowdSpots.push({ x: 175, z: 509.5, n: 5, kind: 'tourist', name: 'Magic Gardens' });
  }
  void keep; void BOUNDS;
  scene.add(B.build({ ...MAT, vc: MAT.grain }));
}
