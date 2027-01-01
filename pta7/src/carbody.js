// Lofted car bodies: smooth curved shells with real wheel arches, a separate greenhouse with glass, an interior,
// trim that hugs the body curve and a hinged driver door. All geometry is indexed with shared normals.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { paint as tint } from './kit.js';

export const G0 = 0.26, WHEEL_R = 0.36;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- shape table. hood/deck = belt-line heights, cowl = base of the windshield, rf/rb = roof front/back, tail = base of
// the rear window (all z measured from the car's centre, +z = front). door = [back, front]
function spec(type, T) {
  const h = T.L / 2;
  const s = {
    sedan: { belt: 0.92, nose: 0.74, deck: 0.94, cowl: h - 1.35, rf: h - 2.15, rb: -h + 1.45, tail: -h + 0.75, door: [-0.25, 0.92], q: 4.2 },
    compact: { belt: 0.92, nose: 0.76, deck: 0.92, cowl: h - 0.95, rf: h - 1.65, rb: -h + 0.75, tail: -h + 0.3, door: [-0.25, 0.92], q: 3.4 },
    muscle: { belt: 0.86, nose: 0.76, deck: 0.92, cowl: h - 1.75, rf: h - 2.45, rb: -h + 1.75, tail: -h + 0.75, door: [-0.45, 0.8], q: 5, flare: 0.05 },
    sports: { belt: 0.8, nose: 0.52, deck: 0.88, cowl: h - 1.15, rf: h - 2.05, rb: -h + 1.75, tail: -h + 0.45, door: [-0.35, 0.85], q: 3, flare: 0.07 },
    suv: { belt: 1.12, nose: 0.98, deck: 1.1, cowl: h - 1.25, rf: h - 1.85, rb: -h + 0.4, tail: -h + 0.16, door: [-0.2, 0.95], q: 5, sill: 0.1 },
    pickup: { belt: 1.12, nose: 1.0, deck: 1.1, cowl: h - 1.4, rf: h - 2.05, rb: -0.35, tail: -0.5, door: [-0.2, 0.98], q: 5.5, sill: 0.12, bed: true },
    van: { belt: 1.25, nose: 1.02, deck: 1.25, cowl: h - 0.75, rf: h - 1.5, rb: -h + 0.16, tail: -h + 0.08, door: [0.35, 1.45], q: 6, panel: true },
    ambucab: { belt: 1.24, nose: 1.13, deck: 1.12, cowl: h - 1.72, rf: h - 2.4, rb: -0.3, tail: -0.42, door: [-0.2, 0.98], q: 5.5, sill: 0.12, bed: true },
    bus: { belt: 1.35, nose: 1.33, deck: 1.35, cowl: h - 0.07, rf: h - 0.22, rb: -h + 0.18, tail: -h + 0.07, door: null, q: 9, bus: true },
  }[type === 'taxi' || type === 'police' ? 'sedan' : type];
  const R = T.bus ? WHEEL_R * 1.35 : WHEEL_R;
  return { flare: 0.03, sill: 0, ...s, h, hw: T.W / 2, H: T.H, arch: R + 0.075, wy: T.bus ? 0.486 : WHEEL_R, wz: [h - (T.bus ? 2.2 : 0.85), -h + (T.bus ? 2.8 : 0.9)], y0: G0 + (s.sill || 0) };
}

// plan curve: half width at z, and its inverse (distance of the nose/tail surface at a given fraction of half width)
const P = 11;
const widthAt = (S, z) => S.hw * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(z) / S.h), P)), 1 / S.q);
const endAt = (S, fx) => S.h * Math.pow(Math.max(0, 1 - Math.pow(Math.min(0.999, Math.abs(fx)), S.q)), 1 / P);
const topAt = (S, z) => { // hood, belt and deck line, rolling off toward the bumper
  let y = z > S.cowl ? lerp(S.belt, S.nose, Math.pow((z - S.cowl) / (S.h - S.cowl), 1.6)) : z < S.tail ? S.deck : lerp(S.deck, S.belt, sm(S.tail, S.cowl, z));
  const e = Math.abs(z) / S.h; if (!S.bus) y -= 0.09 * Math.pow(e, 26); return y;
};
const bottomAt = (S, z) => { let y = S.y0 + (S.bus ? 0 : 0.07 * Math.pow(Math.abs(z) / S.h, 18)); for (const w of S.wz) { const d = Math.abs(z - w); if (d < S.arch) y = Math.max(y, S.wy + Math.sqrt(S.arch * S.arch - d * d)); } return y; };
function bulge(S, y, z) { // side section: tuck-under at the sill, widest at the waist crease, slight tumblehome above
  const t = clamp((y - S.y0) / (S.belt - S.y0), 0, 1.1); let b = S.bus ? 1 : 0.945 + 0.055 * Math.sin(Math.PI * clamp(t * 0.95, 0, 1)) + (t > 0.55 ? -0.02 * (t - 0.55) : 0);
  let f = 0; for (const w of S.wz) { const d = Math.hypot(z - w, (y - S.wy)); f = Math.max(f, 1 - sm(S.arch, S.arch + 0.26, d)); }
  return b + (S.bus ? 0 : f * S.flare);
}
const sideX = (S, y, z) => widthAt(S, z) * bulge(S, y, z);

function geo(pos, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals(); return g; }
// quad grid; pick(i,j) returns the bucket for each cell. Normals are computed on the whole grid first so buckets share them.
function grid(rows, pick) {
  const n = rows.length, m = rows[0].length, pos = rows.flat(2), cells = {}; const all = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, q = [a, a + 1, a + m, a + 1, a + m + 1, a + m]; all.push(...q); const k = pick(i, j); if (k) (cells[k] ||= []).push(...q); }
  const full = geo(pos, all), out = {};
  for (const k in cells) { // compact
    const map = new Map(), p = [], nn = [], I = [], P0 = full.attributes.position, N0 = full.attributes.normal;
    for (const v of cells[k]) { let t = map.get(v); if (t === undefined) { t = p.length / 3; map.set(v, t); p.push(P0.getX(v), P0.getY(v), P0.getZ(v)); nn.push(N0.getX(v), N0.getY(v), N0.getZ(v)); } I.push(t); }
    const g = geo(p, I); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); out[k] = g;
  }
  return out;
}
const box = (w, h, d, x, y, z, r = 0) => { const g = r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const cyl = (r, len, x, y, z, axis = 'x', seg = 16) => { const g = new THREE.CylinderGeometry(r, r, len, seg); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
const norm = (g) => { let o = g; if (!o.index) { const n = o.attributes.position.count; o.setIndex([...Array(n).keys()]); } for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv'].includes(k)) o.deleteAttribute(k); return o; };
export const mergeAll = (a) => mergeGeometries(a.map(norm), false);

const cache = new Map();
export function carGeometry(type, T) {
  if (cache.has(type)) return cache.get(type);
  if (T.build) { const o = T.build(T); cache.set(type, o); return o; } // bodies made elsewhere (rescuebody.js)
  const S = spec(type, T), B = { paint: [], trim: [], chrome: [], glass: [], head: [], tail: [], cabin: [], door: [], doorGlass: [], doorTrim: [], accent: [] };
  const { h, hw, H } = S;
  // ---------- stations along the length ----------
  const st = new Set();
  for (const f of [0.03, 0.2, 0.4, 0.6, 0.75, 0.86, 0.94, 0.985]) { st.add(endAt(S, f)); st.add(-endAt(S, f)); }
  for (const w of S.wz) for (let k = 0; k <= 12; k++) { const a = Math.PI * k / 12; st.add(w - Math.cos(a) * S.arch * 0.9999); }
  for (const w of S.wz) { st.add(w - S.arch - 0.12); st.add(w + S.arch + 0.12); st.add(w - S.arch - 0.001); st.add(w + S.arch + 0.001); }
  for (const z of [S.cowl, S.rf, S.rb, S.tail, ...(S.door || [])]) st.add(z);
  if (S.bed) st.add(-h + 0.12);
  for (let z = -h * 0.85; z < h * 0.85; z += 0.34) st.add(z);
  let Z = [...st].filter((z) => Math.abs(z) < h).sort((a, b) => a - b); Z = Z.filter((z, i) => !i || z - Z[i - 1] > 0.0005);
  // ---------- lower shell ----------
  const NS = 8, half = (z) => {
    const out = [], y0 = bottomAt(S, z), top = topAt(S, z), r = S.bus ? 0.01 : Math.min(0.09, (top - S.y0) * 0.25), ys = top - r;
    for (let k = 0; k <= NS; k++) { const y = lerp(Math.min(y0, ys - 0.01), ys, k / NS); out.push([sideX(S, y, z), y]); }
    const xs = out[NS][0], rx = Math.min(xs * 0.9, r * 1.25);
    for (let k = 1; k <= 3; k++) { const a = k / 3 * Math.PI / 2; out.push([xs - rx + Math.cos(a) * rx, ys + Math.sin(a) * r]); }
    const crown = S.bus ? 0 : 0.035;
    for (const f of [0.82, 0.55, 0.28, 0]) out.push([(xs - rx) * f, top + crown * (1 - f * f)]);
    return out;
  };
  const M = NS + 1 + 3 + 4;
  const inCabin = (z) => (z < S.cowl && z > S.tail) || (S.bed && z < S.tail - 0.001 && z > -h + 0.12);
  for (const side of [1, -1]) {
    const rows = Z.map((z) => { const s = half(z); if (side < 0) s.reverse(); return s.map(([x, y]) => [side * x, y, z]); });
    const cells = grid(rows, (i, jj) => {
      const j = side > 0 ? jj : M - 2 - jj, z = (Z[i] + Z[i + 1]) / 2;
      if (j >= NS + 3 && inCabin(z)) return null; // open to the cabin / truck bed
      if (side > 0 && S.door && j < NS + 3 && z > S.door[0] && z < S.door[1]) return 'door';
      return 'paint';
    });
    for (const k in cells) B[k].push(cells[k]);
  }
  // end caps (the narrow flat strip in the middle of nose and tail)
  for (const s of [1, -1]) { const z = s > 0 ? Z[Z.length - 1] : Z[0], w = widthAt(S, z), g = box(w * 2 + 0.02, topAt(S, z) - bottomAt(S, z) - 0.02, 0.02, 0, (topAt(S, z) + bottomAt(S, z)) / 2, z); B.paint.push(g); }
  // ---------- greenhouse ----------
  const gz = [S.tail, S.rb, S.rf, S.cowl]; const roofY = (z) => z > S.rf ? lerp(H, topAt(S, S.cowl) + 0.02, (z - S.rf) / (S.cowl - S.rf)) : z < S.rb ? lerp(H, topAt(S, S.tail) + 0.02, (S.rb - z) / (S.rb - S.tail)) : H - 0.03 * Math.pow((z - (S.rf + S.rb) / 2) / ((S.rf - S.rb) / 2), 2);
  const pil = []; // pillar ranges (z0,z1) between side windows
  const bz = S.door ? S.door[0] : 0;
  if (S.bus) for (let z = h - 1.55; z > -h + 0.8; z -= 1.5) pil.push([z - 0.06, z + 0.06]);
  else { pil.push([bz - 0.13, bz]); if (type === 'suv') pil.push([-h + 1.35, -h + 1.5]); }
  const cz = new Set([...gz, S.rf + (S.cowl - S.rf) * 0.06, S.rf + (S.cowl - S.rf) * 0.95, S.rb - (S.rb - S.tail) * 0.08, S.rb - (S.rb - S.tail) * 0.92, S.rb + 0.14, S.rf - 0.05]);
  for (const p of pil) { cz.add(p[0]); cz.add(p[1]); } if (S.door) cz.add(S.door[1]);
  for (let k = 1; k < 6; k++) { cz.add(lerp(S.rf, S.cowl, k / 6)); cz.add(lerp(S.tail, S.rb, k / 6)); cz.add(lerp(S.rb, S.rf, k / 6)); }
  let C = [...cz].filter((z) => z >= S.tail && z <= S.cowl).sort((a, b) => a - b); C = C.filter((z, i) => !i || z - C[i - 1] > 0.004);
  const ghalf = (z) => {
    const yb = topAt(S, z) - 0.02, yt = Math.max(yb + 0.012, roofY(z)), full = Math.max(0.01, H - yb), k = (yt - yb) / full;
    const xb = sideX(S, topAt(S, z) - 0.05, z) - (S.bus ? 0.0 : 0.055), lean = (S.bus ? 0.02 : S.panel ? 0.12 : 0.2) * k, xt = xb - lean, r = Math.min(0.11, (yt - yb) * 0.4);
    const out = []; for (const f of [0, 0.07, 0.35, 0.65, 0.97]) out.push([lerp(xb, xt + r * 0.15, f), lerp(yb, yt - r, f)]);
    for (let q = 1; q <= 3; q++) { const a = q / 3 * Math.PI / 2; out.push([xt - r + Math.cos(a) * r, yt - r + Math.sin(a) * r]); }
    for (const f of [0.7, 0.35, 0]) out.push([(xt - r) * f, yt + 0.03 * k * (1 - f * f)]);
    return out;
  };
  const GM = 11, wsF = S.rf + (S.cowl - S.rf) * 0.06, wsB = S.rf + (S.cowl - S.rf) * 0.95, rwF = S.rb - (S.rb - S.tail) * 0.08, rwB = S.rb - (S.rb - S.tail) * 0.92;
  const inP = (z) => pil.some((p) => z > p[0] && z < p[1]);
  for (const side of [1, -1]) {
    const rows = C.map((z) => { const s = ghalf(z); if (side < 0) s.reverse(); return s.map(([x, y]) => [side * x, y, z]); });
    const cells = grid(rows, (i, jj) => {
      const j = side > 0 ? jj : GM - 2 - jj, z = (C[i] + C[i + 1]) / 2;
      if (j >= 7) return (z > wsF && z < wsB) || (z < rwF && z > rwB && !S.panel) ? 'glass' : 'paint';
      if (j >= 1 && j <= 3) {
        const front = S.panel ? z > S.door[0] : true;
        const inside = z < S.rf + (S.cowl - S.rf) * 0.8 && z > (S.panel ? S.door[0] : S.rb - (S.rb - S.tail) * (S.bed ? -0.4 : 0.45));
        if (front && inside && !inP(z)) return side > 0 && S.door && z > S.door[0] && z < S.door[1] ? 'doorGlass' : 'glass';
      }
      return 'paint';
    });
    for (const k in cells) B[k].push(cells[k]);
  }
  if (S.bed || S.panel || S.bus) { const zz = S.tail, w = ghalf(zz + 0.001)[0][0]; if (!S.bed) B.paint.push(box(w * 2 - 0.1, 0.1, 0.03, 0, topAt(S, zz), zz)); }

  // ---------- parts that follow the curve ----------
  // front/rear patch: x from fa..fb (fractions of half width), y0..y1, pushed out by off
  const patch = (key, s, fa, fb, y0, y1, off, n = 8, depth = 0.05) => {
    const rows = []; for (let i = 0; i <= n; i++) { const f = lerp(fa, fb, i / n), z = s * (endAt(S, f) + off * (1 - 0.25 * Math.abs(f))), x = f * (hw + off * Math.pow(Math.abs(f), 4)), zi = z - s * (depth + off);
      rows.push([[x, y0, zi], [x, y0, z], [x, y0 + 0.012, z + s * 0.012], [x, y1 - 0.012, z + s * 0.012], [x, y1, z], [x, y1, zi]]); }
    if (s * (fb - fa) > 0) rows.reverse(); B[key].push(grid(rows, () => 'a').a);
    for (const e of [0, n]) { const f = lerp(fa, fb, e / n); if (Math.abs(f) < 0.97) { const z = s * (endAt(S, f) + off * 0.8); B[key].push(box(0.01, y1 - y0, depth + off, f * hw, (y0 + y1) / 2, z - s * (depth + off) / 2)); } }
  };
  // strip along the body side between za..zb
  const strip = (key, side, za, zb, y0, y1, off, n = 10) => {
    const rows = []; for (let i = 0; i <= n; i++) { const z = lerp(za, zb, i / n); const r = [[side * (sideX(S, y0, z) - 0.01), y0, z]]; for (let k = 0; k <= 6; k++) { const y = lerp(y0, y1, k / 6); r.push([side * (sideX(S, y, z) + off), y, z]); } r.push([side * (sideX(S, y1, z) - 0.01), y1, z]); rows.push(r); }
    if (side < 0) rows.reverse(); B[key].push(grid(rows, () => 'a').a);
  };
  const y0 = S.y0, noseTop = S.nose, tl = S.deck;
  if (!S.bus) {
    const old = type === 'muscle', tall = S.nose > 0.95, up = y0 + 0.13;
    patch(old ? 'chrome' : 'trim', 1, -0.965, 0.965, y0 + 0.03, up + (tall ? 0.16 : 0.1), 0.045, 20, 0.14); patch(old ? 'chrome' : 'trim', -1, -0.965, 0.965, y0 + 0.03, up + (tall ? 0.16 : 0.1), 0.045, 20, 0.14);
    const ly = noseTop - (type === 'sports' ? 0.15 : tall ? 0.27 : 0.19), lh = type === 'sports' ? 0.07 : tall ? 0.19 : 0.125;
    for (const s of [1, -1]) {
      patch('trim', 1, s * (old ? 0.6 : 0.555), s * 0.955, ly - 0.02, ly + lh + 0.02, 0.006, 8);
      if (old || type === 'pickup') { const x = s * hw * 0.76, z = endAt(S, 0.76); B.head.push(cyl(lh * 0.55, 0.05, x, ly + lh / 2, z + 0.005, 'z', 18)); if (old) B.head.push(cyl(lh * 0.45, 0.05, s * hw * 0.62, ly + lh / 2, endAt(S, 0.62) + 0.012, 'z', 18)); }
      else patch('head', 1, s * 0.6, s * 0.93, ly, ly + lh, 0.016, 8);
      const ty = tl - (tall ? 0.42 : 0.25), th = tall ? 0.3 : 0.13;
      patch('trim', -1, s * (tall ? 0.76 : 0.5), s * 0.965, ty - 0.02, ty + th + 0.02, 0.006, 8); patch('tail', -1, s * (tall ? 0.79 : 0.53), s * 0.95, ty, ty + th, 0.016, 8);
      // mirrors
      const mz = S.cowl - 0.42, my = topAt(S, mz) + 0.1, mx = s * (sideX(S, S.belt - 0.06, mz) + 0.07); B[s > 0 ? 'doorTrim' : 'trim'].push(box(0.17, 0.12, 0.1, mx, my, mz, 0.035)); B[s > 0 ? 'doorTrim' : 'trim'].push(box(0.12, 0.03, 0.04, mx - s * 0.07, my - 0.06, mz));
      // sill, door seams and handles
      strip('trim', s, S.wz[1] + S.arch + 0.05, S.wz[0] - S.arch - 0.05, y0 - 0.005, y0 + 0.055, 0.012);
      const seam = (z) => strip('trim', s, z - 0.006, z + 0.006, y0 + 0.07, S.belt - 0.1, 0.0025, 1);
      seam(S.door[0]); seam(S.door[1]);
      strip(s > 0 ? 'doorTrim' : 'chrome', s, S.door[0] + 0.07, S.door[0] + 0.24, S.belt - 0.2, S.belt - 0.165, 0.022, 3);
      if (['sedan', 'taxi', 'police', 'suv'].includes(type)) { seam(Math.max(S.wz[1] + S.arch + 0.04, S.door[0] - 0.95)); strip('chrome', s, S.door[0] - 0.88, S.door[0] - 0.71, S.belt - 0.2, S.belt - 0.165, 0.022, 3); }
    }
    // grille with slats, badge, plates, exhausts
    const gw = old ? 0.55 : type === 'sports' ? 0.5 : 0.52, gy = type === 'sports' ? y0 + 0.09 : ly - 0.01, gh = type === 'sports' ? 0.12 : lh + 0.02;
    patch('trim', 1, -gw, gw, gy, gy + gh, type === 'sports' ? 0.055 : 0.01, 10);
    for (let k = 0; k < 3; k++) patch('chrome', 1, -gw * 0.97, gw * 0.97, gy + gh * (k + 0.7) / 3.6, gy + gh * (k + 0.7) / 3.6 + 0.009, type === 'sports' ? 0.06 : 0.018, 10);
    B.chrome.push(box(0.5, 0.13, 0.02, 0, y0 + 0.3 + (tall ? 0.14 : 0), -h - 0.012), box(0.42, 0.11, 0.02, 0, y0 + 0.16, h + 0.062));
    for (const x of (type === 'sports' || old) ? [-0.5, 0.5] : [0.5]) B.chrome.push(cyl(0.035, 0.18, x, y0 + 0.02, -h + 0.08, 'z', 10));
    for (const x of [-0.32, 0.3]) { const w = box(0.5, 0.012, 0.02, 0, 0, 0); w.rotateZ(0.05); w.translate(x, topAt(S, S.cowl) + 0.045, S.cowl - 0.02); B.trim.push(w); }
    if (old) { B.trim.push(box(0.55, 0.07, 0.8, 0, S.belt + 0.03, S.cowl + 0.75, 0.03)); B.paint.push(box(hw * 1.75, 0.035, 0.24, 0, S.deck + 0.16, -h + 0.2, 0.015)); for (const s of [-1, 1]) B.paint.push(box(0.04, 0.16, 0.2, s * hw * 0.8, S.deck + 0.08, -h + 0.22)); }
    if (type === 'sports') { B.trim.push(box(hw * 1.8, 0.03, 0.26, 0, S.deck + 0.2, -h + 0.22, 0.012)); for (const s of [-1, 1]) B.trim.push(box(0.03, 0.2, 0.14, s * 0.55, S.deck + 0.1, -h + 0.24)); }
    if (type === 'suv') for (const s of [-1, 1]) B.trim.push(box(0.04, 0.04, S.rf - S.rb - 0.3, s * (hw - 0.34), H + 0.055, (S.rf + S.rb) / 2, 0.018));
    const mid = (S.rf + S.rb) / 2;
    if (T.taxi) { B.head.push(box(0.62, 0.17, 0.2, 0, H + 0.11, mid, 0.04)); B.trim.push(box(0.7, 0.04, 0.26, 0, H + 0.02, mid)); for (const s of [-1, 1]) for (let r = 0; r < 2; r++) for (let z = -1.5 + r * 0.09; z < 1.5; z += 0.18) { if (z > S.wz[0] - S.arch - 0.12 || z < S.wz[1] + S.arch + 0.03) continue; strip(s > 0 && z > S.door[0] && z + 0.09 < S.door[1] ? 'doorTrim' : 'trim', s, z, z + 0.09, 0.62 + r * 0.05, 0.67 + r * 0.05, 0.004, 1); } }
    if (T.police) { B.trim.push(box(1.25, 0.05, 0.34, 0, H + 0.03, mid)); for (const s of [-1, 1]) { const zb = Math.max(S.wz[1] + S.arch + 0.05, -1.35); strip(s > 0 ? 'accent' : 'accent', s, zb, S.door[0] - 0.01, 0.56, 0.68, 0.005, 6); strip(s > 0 ? 'doorTrim' : 'trim', s, S.door[0] + 0.02, S.door[1] - 0.02, y0 + 0.08, S.belt - 0.12, 0.004, 6); } for (const x of [-0.35, 0.35]) B.trim.push(box(0.06, 0.42, 0.06, x, y0 + 0.3, h + 0.09, 0.02)); B.trim.push(box(0.76, 0.06, 0.05, 0, y0 + 0.42, h + 0.1, 0.02)); }
  } else {
    patch('trim', 1, -0.99, 0.99, y0, y0 + 0.3, 0.06, 20, 0.14); patch('trim', -1, -0.99, 0.99, y0, y0 + 0.3, 0.06, 20, 0.14);
    for (const s of [-1, 1]) {
      patch('head', 1, s * 0.66, s * 0.9, y0 + 0.4, y0 + 0.58, 0.02, 4); patch('tail', -1, s * 0.78, s * 0.93, y0 + 0.45, y0 + 0.9, 0.02, 4);
      strip('accent', s, S.wz[1] + S.arch, S.wz[0] - S.arch - 0.02, 0.92, 1.1, 0.006, 16); strip('accent', s, S.wz[0] + S.arch + 0.02, h - 0.25, 0.92, 1.1, 0.006, 3); strip('accent', s, -h + 0.25, S.wz[1] - S.arch, 0.92, 1.1, 0.006, 5);
      B.trim.push(box(0.1, 0.45, 0.2, s * (hw + 0.2), 2.2, h - 0.1, 0.04)); B.trim.push(box(0.25, 0.04, 0.04, s * (hw + 0.08), 2.44, h - 0.12));
    }
    // folding doors on the curb side (-x), roof units, destination sign
    for (const dz of [h - 1.35, 0.6]) { B.trim.push(box(0.03, 2.1, 1.1, -hw - 0.012, 1.5, dz)); for (const q of [-0.27, 0.27]) B.glass.push(box(0.03, 1.75, 0.44, -hw - 0.03, 1.55, dz + q)); }
    B.paint.push(box(1.7, 0.22, 2.6, 0, H + 0.1, -2.5, 0.08)); B.paint.push(box(1.5, 0.16, 1.6, 0, H + 0.08, 2.2, 0.07));
    B.head.push(box(1.5, 0.2, 0.03, 0, H - 0.33, h - 0.15));
  }
  // wheel wells: dark half tubes so you never see through the body
  for (const z of S.wz) for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(S.arch + 0.005, S.arch + 0.005, 0.42, 16, 1, true, -Math.PI / 2, Math.PI); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI / 2); g.translate(s * (hw * 0.945 - 0.21), S.wy, z); const i = g.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } g.computeVertexNormals(); B.trim.push(g); B.trim.push(box(0.02, S.wy + S.arch - y0, S.arch * 2, s * (hw * 0.945 - 0.42), (S.wy + S.arch + y0) / 2, z)); }
  B.trim.push(box(hw * 1.7, 0.04, T.L - 0.5, 0, y0 + 0.02, 0));
  // ---------- interior ----------
  const cab = (g, c) => B.cabin.push(tint(norm(g).toNonIndexed(), c)); const zf = S.cowl + 0.02, zr = S.tail, fl = S.bus ? 0.62 : y0 + 0.08, len = zf - zr, iy = S.belt - 0.06;
  const iw = hw * 0.88;
  cab(box(iw * 2, 0.03, len, 0, fl, (zf + zr) / 2), '#1c1b1c');
  if (!S.bus) {
    cab(box(0.04, iy - fl, len, -iw, (iy + fl) / 2, (zf + zr) / 2), '#2a2725'); // passenger side wall
    const back = S.door[0] - zr; cab(box(0.04, iy - fl, back, iw, (iy + fl) / 2, zr + back / 2), '#2a2725'); const fr = zf - S.door[1]; if (fr > 0.02) cab(box(0.04, iy - fl, fr, iw, (iy + fl) / 2, S.door[1] + fr / 2), '#2a2725');
    const inner = box(0.05, iy - fl - 0.02, S.door[1] - S.door[0], iw, (iy + fl) / 2, (S.door[1] + S.door[0]) / 2); B.doorTrim.push(inner);
    cab(box(iw * 2, 0.24, 0.42, 0, iy - 0.08, S.cowl - 0.3, 0.05), '#1b1a1b'); cab(box(iw * 2, iy - fl, 0.05, 0, (iy + fl) / 2, S.cowl - 0.05), '#161516'); // dash, firewall
    const low = Math.min(0, H - fl - 1.12); // seats fit under a low roof
    const seat = (x, z, w) => { cab(box(w, 0.16, 0.5, x, fl + 0.2, z, 0.05), '#4a3a2e'); const b = box(w, 0.6 + low, 0.14, 0, 0.3 + low / 2, 0, 0.05); b.rotateX(-0.2); b.translate(x, fl + 0.24, z - 0.26); cab(b, '#4a3a2e'); const hd = box(w * 0.5, 0.16, 0.09, x, fl + 0.94 + low, z - 0.42 - low * 0.2, 0.03); cab(hd, '#3c2f26'); };
    seat(hw - 0.55, 0.15, 0.5); seat(-hw + 0.55, 0.15, 0.5);
    if (!S.bed && !S.panel && zr < -1.1 && type !== 'sports') seat(0, Math.max(zr + 0.75, -1.0), iw * 1.6);
    cab(box(iw * 2, iy - fl, 0.05, 0, (iy + fl) / 2, zr + 0.03), '#2a2725'); if (zr < -1.2) cab(box(iw * 2, 0.03, 0.5, 0, iy, zr + 0.25), '#1b1a1b');
    if (S.bed) { const b0 = -h + 0.1, b1 = zr - 0.02, bl = b1 - b0, by = y0 + 0.42; cab(box(iw * 2, 0.04, bl, 0, by, (b0 + b1) / 2), '#33302e'); for (const s of [-1, 1]) cab(box(0.05, 1.1 - by, bl, s * iw, (1.1 + by) / 2, (b0 + b1) / 2), '#33302e'); for (const z of [b0, b1]) cab(box(iw * 2, 1.1 - by, 0.05, 0, (1.1 + by) / 2, z), '#33302e'); for (const s of [-1, 1]) cab(box(0.35, 0.3, 0.9, s * (iw - 0.17), by + 0.15, S.wz[1], 0.04), '#2a2725'); }
    if (S.panel) cab(box(iw * 2, H - fl - 0.15, 0.04, 0, (H + fl) / 2 - 0.05, S.door[0] - 0.2), '#3a3734');
  } else {
    for (const s of [-1, 1]) { cab(box(0.03, iy - fl, len, s * iw, (iy + fl) / 2, (zf + zr) / 2), '#3a3d44'); for (let z = -h + 1.2; z < h - 2.6; z += 0.85) { if (s < 0 && Math.abs(z - 0.6) < 0.9) continue; cab(box(0.85, 0.1, 0.42, s * (iw - 0.5), fl + 0.42, z, 0.03), '#27508f'); cab(box(0.85, 0.6, 0.07, s * (iw - 0.5), fl + 0.75, z - 0.2, 0.03), '#27508f'); } }
    cab(box(0.5, 0.5, 0.5, hw - 0.55, fl + 0.25, h - 1.6, 0.04), '#222'); cab(box(iw * 2, 0.7, 0.2, 0, fl + 0.4, h - 0.35, 0.05), '#1b1a1b');
    for (const x of [-0.5, 0.5]) cab(cyl(0.018, T.L - 3, x, 2.45, -0.4, 'z', 6), '#e9c434');
  }
  // ---------- merge ----------
  const order = ['paint', 'trim', 'chrome', 'accent', 'head', 'cabin'];
  B.cabin = [mergeGeometries(B.cabin.map((g) => { const o = g.index ? g : (g.setIndex([...Array(g.attributes.position.count).keys()]), g); return o; }), false)];
  const uncol = (g) => { const n = g.attributes.position.count; if (!g.attributes.color) g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); return g; };
  const parts = order.filter((k) => B[k].length), geos = parts.map((k) => uncol(k === 'cabin' ? B.cabin[0] : mergeAll(B[k])));
  const body = mergeGeometries(geos, true);
  let door = null, doorGlass = null, hinge = null;
  if (S.door) { hinge = [hw * 0.97, 0, S.door[1]]; const t = (g) => g.translate(-hinge[0], -hinge[1], -hinge[2]); door = t(mergeGeometries([mergeAll(B.door), mergeAll(B.doorTrim)], true)); doorGlass = t(mergeAll(B.doorGlass)); }
  const out = { body, parts, glass: mergeAll(B.glass), tail: mergeAll(B.tail), door, doorGlass, hinge, wheelZ: S.wz, steer: S.bus ? [hw - 0.55, 1.35, h - 0.75] : [hw - 0.55, iy + 0.06, S.cowl - 0.62], floor: fl, spec: S };
  cache.set(type, out); return out;
}

// alloy wheel: rounded tyre, rim barrel, five twin spokes and a hub cap, in one vertex-coloured mesh
// the same wheel from across the street: tyre, rim and hub, 100-odd triangles instead of 1,500
export const wheelGeometryFar = (() => {
  let g; return () => {
    if (g) return g; const parts = [], add = (q, c) => parts.push(tint(q.index ? q.toNonIndexed() : q, c));
    const t = new THREE.CylinderGeometry(0.36, 0.36, 0.24, 14, 1, true); t.rotateZ(Math.PI / 2); add(t, '#141414');
    for (const s of [-1, 1]) { const a = new THREE.RingGeometry(0.235, 0.36, 14, 1), b = new THREE.CircleGeometry(0.235, 10), c = new THREE.CircleGeometry(0.12, 5); for (const [q, col, o] of [[a, '#161616', 0.12], [b, '#6f7276', 0.1], [c, '#b9bdc2', 0.11]]) { q.rotateY(s * Math.PI / 2); q.translate(s * o, 0, 0); add(q, col); } }
    g = mergeGeometries(parts, false); return g;
  };
})();
export const wheelGeometry = (() => {
  let g; return () => {
    if (g) return g; const parts = [], add = (q, c) => parts.push(tint(q.index ? q.toNonIndexed() : q, c));
    const prof = [[0.225, -0.1], [0.24, -0.118], [0.31, -0.13], [0.345, -0.118], [0.36, -0.085], [0.36, 0.085], [0.345, 0.118], [0.31, 0.13], [0.24, 0.118], [0.225, 0.1]].map(([r, y]) => new THREE.Vector2(r, y));
    const t = new THREE.LatheGeometry(prof, 26); t.rotateZ(Math.PI / 2); const i = t.index.array; void i; add(t, '#141414');
    const barrel = new THREE.CylinderGeometry(0.232, 0.232, 0.2, 22, 1, true); barrel.rotateZ(Math.PI / 2); const bi = barrel.index.array; for (let k = 0; k < bi.length; k += 3) { const q = bi[k]; bi[k] = bi[k + 1]; bi[k + 1] = q; } barrel.computeVertexNormals(); add(barrel, '#55585c');
    for (const s of [-1, 1]) {
      const lip = new THREE.TorusGeometry(0.232, 0.013, 6, 26); lip.rotateY(Math.PI / 2); lip.translate(s * 0.108, 0, 0); add(lip, '#d6d9dd');
      const disc = new THREE.CylinderGeometry(0.2, 0.2, 0.01, 18); disc.rotateZ(Math.PI / 2); disc.translate(s * 0.03, 0, 0); add(disc, '#2b2b2d'); // brake disc
      for (let k = 0; k < 5; k++) { const sp = new THREE.BoxGeometry(0.022, 0.2, 0.058); sp.translate(s * 0.092, 0.125, 0); sp.rotateX(k / 5 * Math.PI * 2); add(sp, '#c3c7cc'); }
      const hub = new THREE.CylinderGeometry(0.05, 0.055, 0.03, 12); hub.rotateZ(Math.PI / 2); hub.translate(s * 0.1, 0, 0); add(hub, '#d6d9dd');
    }
    g = mergeGeometries(parts, false); return g;
  };
})();

export const steeringWheelGeometry = (() => {
  let g; return () => { if (g) return g; const a = new THREE.TorusGeometry(0.18, 0.017, 8, 24), b = new THREE.BoxGeometry(0.34, 0.03, 0.02), c = new THREE.BoxGeometry(0.03, 0.17, 0.02); c.translate(0, -0.085, 0); const d = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12); d.rotateX(Math.PI / 2); g = mergeAll([a, b, c, d].map(norm)); return g; };
})();

// simple seated motorist for traffic and police cars, seen through the glass (the player and leads use the full rig)
export function motoristGeometry(shirt, skin, hair) {
  const p = [], add = (g, c) => p.push(tint(norm(g), c));
  const torso = new THREE.CapsuleGeometry(0.17, 0.34, 4, 10); torso.scale(1.15, 1, 0.75); torso.rotateX(-0.15); torso.translate(0, 0.5, -0.04); add(torso, shirt);
  const neck = new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8); neck.translate(0, 0.83, -0.08); add(neck, skin);
  const head = new THREE.SphereGeometry(0.105, 14, 12); head.scale(0.9, 1.2, 1.02); head.translate(0, 0.95, -0.06); add(head, skin);
  const hr = new THREE.SphereGeometry(0.112, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5); hr.scale(0.95, 1.12, 1.05); hr.rotateX(-0.35); hr.translate(0, 0.965, -0.07); add(hr, hair);
  for (const s of [-1, 1]) {
    const ua = new THREE.CapsuleGeometry(0.05, 0.22, 3, 8); ua.rotateX(-0.85); ua.translate(s * 0.22, 0.56, 0.08); add(ua, shirt);
    const fa = new THREE.CapsuleGeometry(0.04, 0.22, 3, 8); fa.rotateX(-1.75); fa.rotateY(-s * 0.25); fa.translate(s * 0.18, 0.52, 0.29); add(fa, skin);
    const leg = new THREE.CapsuleGeometry(0.075, 0.34, 3, 8); leg.rotateX(-1.45); leg.translate(s * 0.11, 0.2, 0.2); add(leg, '#2b3038');
  }
  return mergeGeometries(p, false);
}
