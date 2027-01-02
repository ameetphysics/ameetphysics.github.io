// Shops: which business sits behind each storefront, its sign, and the awnings, blade signs and fire escapes that hang off the walls.
// The facade shader splits a ground floor into units of three bays that start at a door; shopAt() repeats that rule here,
// so the sign over a door, the window display and the room you walk into all belong to the same business.
import * as THREE from 'three';
import { Scatter } from './scatter.js';
import { Builder, G } from './kit.js';
import { rng } from './util.js';

const S = (n, kind, bg, fg, font) => ({ n, kind, bg, fg, font });
export const SHOPS = [
  // 0-17: goods on shelves
  S('Broad Street Books', 'store', '#20382f', '#efe2bd', 'serif'), S('Kelly\'s Hardware', 'store', '#a3241c', '#fff4dc', 'sans'), S('South Philly Vinyl', 'store', '#17171b', '#f2b632', 'cond'), S('Passyunk Pharmacy', 'store', '#f1efe8', '#1d6b45', 'sans'),
  S('Corner Grocery', 'store', '#1f5a35', '#fdf6e0', 'sans'), S('Two Rivers Bikes', 'store', '#e6e2d6', '#22344f', 'cond'), S('Ninth Street Produce', 'store', '#2f6b3a', '#f7e9b8', 'serif'), S('Liberty Camera', 'store', '#141519', '#e9e6de', 'sans'),
  S('Old City Antiques', 'store', '#3c2a1e', '#d9bd7a', 'serif'), S('Lucky\'s Wine & Spirits', 'store', '#4c1420', '#f0d9a4', 'serif'), S('Quaker Shoe Repair', 'store', '#23314f', '#f1ead6', 'cond'), S('Fabric Row Textiles', 'store', '#7b2f4a', '#f6e8dc', 'serif'),
  S('Beeper World', 'store', '#f2c230', '#1b1b1f', 'cond'), S('Sneaker Row', 'store', '#16181d', '#ff5a3c', 'cond'), S('Mama Rosa\'s Imports', 'store', '#1f5b3b', '#fff', 'serif'), S('Spruce Street Flowers', 'store', '#e8e4da', '#8a2f5b', 'serif'),
  S('The Game Den', 'store', '#2b2350', '#8fe0ff', 'cond'), S('Dollar Depot', 'store', '#1e7a3f', '#ffe95c', 'sans'),
  // 18-33: tables and a counter
  S('Tony\'s Pizza', 'diner', '#b3221c', '#fff6e2', 'serif'), S('Hoagie House', 'diner', '#e9dfc6', '#a3241c', 'cond'), S('Midnight Diner', 'diner', '#1a2740', '#ff8f6b', 'cond'), S('Golden Lantern', 'diner', '#8e1c18', '#f6cf62', 'serif'),
  S('Schuylkill Coffee', 'diner', '#2c211b', '#ead9bd', 'sans'), S('Pho Washington', 'diner', '#123f38', '#f4e5b0', 'sans'), S('Fishtown Tap', 'diner', '#15201c', '#e4b04a', 'cond'), S('Water Ice & Pretzels', 'diner', '#d8ecf2', '#c03a2b', 'sans'),
  S('Taqueria Sur', 'diner', '#d9652a', '#fff3d8', 'cond'), S('Cafe Rittenhouse', 'diner', '#33402f', '#f0e7cf', 'serif'), S('Dumpling Bar', 'diner', '#191b20', '#f25a48', 'sans'), S('Independence Bagel', 'diner', '#f0e2bf', '#5a3a20', 'serif'),
  S('Smoke & Oak BBQ', 'diner', '#2a1812', '#f0a44a', 'cond'), S('Crab & Claw', 'diner', '#17405c', '#fbe9c8', 'serif'), S('Sunrise Donuts', 'diner', '#f7c9d2', '#8a2b4a', 'sans'), S('Bella Vista Gelato', 'diner', '#f4efe2', '#2c7a6a', 'serif'),
  // 34-39: offices and lobbies
  S('Penn Title & Trust', 'lobby', '#1f2a38', '#d8c48e', 'serif'), S('Keystone Realty', 'lobby', '#e7e3d8', '#22344f', 'sans'), S('Market East Dental', 'lobby', '#f2f4f3', '#2a7f9c', 'sans'), S('Franklin Insurance', 'lobby', '#23314f', '#f1ead6', 'serif'), S('Union Tax & Notary', 'lobby', '#1d4b34', '#f3ecd2', 'sans'), S('Delaware Law Group', 'lobby', '#18191d', '#cbb27a', 'serif'),
];
const N = SHOPS.length, COLS = 2, ROWS = N / COLS;
const face = (nx, nz) => (nx > 0 ? 0 : nx < 0 ? 1 : nz > 0 ? 2 : 3);
export const shopAt = (seed, bay, nx, nz) => { const sd = Math.floor(seed + 0.5), u = Math.floor((bay + (sd % 3)) / 3); return SHOPS[(((sd * 7 + u * 5 + face(nx, nz) * 11) % N) + N) % N]; };

let atlas;
export function shopAtlas() {
  if (atlas) return atlas; const c = document.createElement('canvas'); c.width = 2048; c.height = 96 * ROWS; const g = c.getContext('2d');
  const F = { serif: '700 60px Georgia, "Times New Roman", serif', sans: '700 58px "Helvetica Neue", Arial, sans-serif', cond: '700 66px "Saira Condensed", "Arial Narrow", sans-serif' };
  SHOPS.forEach((s, i) => { const x = (i % COLS) * 1024, y = Math.floor(i / COLS) * 96; g.save(); g.beginPath(); g.rect(x, y, 1024, 96); g.clip(); g.fillStyle = s.bg; g.fillRect(x, y, 1024, 96); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, y + 88, 1024, 8); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y, 1024, 4);
    g.font = F[s.font]; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(s.n, x + 514, y + 52, 760); g.fillStyle = s.fg; g.fillText(s.n, x + 512, y + 49, 760); g.restore(); });
  atlas = new THREE.CanvasTexture(c); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; return atlas;
}
export const SHOP_GLSL = /* glsl */`
  uniform sampler2D uShops; varying float vBays;
  float faceId(){ return vWN.x > 0.5 ? 0.0 : vWN.x < -0.5 ? 1.0 : vWN.z > 0.5 ? 2.0 : 3.0; }
  float shopIdx(float bay){ return mod(sd * 7.0 + floor((bay + mod(sd, 3.0)) / 3.0) * 5.0 + faceId() * 11.0, ${N}.0); }
  // sign colour at wall position x (m) and height y01 (0..1 up the band)
  vec3 shopSign(float bay, float bw, float x, float y01, vec2 gx, vec2 gy){
    float ph = mod(sd, 3.0), u = floor((bay + ph) / 3.0), a = max(0.0, u * 3.0 - ph), b = min(vBays, u * 3.0 + 3.0 - ph), id = shopIdx(bay);
    float w = (b - a) * bw, k = clamp((x - (a + b) * 0.5 * bw) / max(6.83, 0.0) * max(1.0, 5.0 / max(w - 0.3, 1.0)) + 0.5, 0.004, 0.996);
    vec2 cell = vec2(mod(id, ${COLS}.0), floor(id / ${COLS}.0)), sc = vec2(${(1 / COLS).toFixed(4)}, ${(1 / ROWS).toFixed(5)});
    return textureGrad(uShops, vec2((cell.x + k) * sc.x, 1.0 - (cell.y + 1.0 - clamp(y01, 0.02, 0.98)) * sc.y), gx * sc / vec2(6.83, 0.64), gy * sc / vec2(6.83, 0.64)).rgb;
  }`;

const BAY = { 1: 3.0, 5: 2.6, 6: 2.0 };
// Everything that hangs off the walls. colliders are added for the parts at body height.
export function dressWalls(scene, facades, MAT, clear) {
  const r = rng(77), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sv = new THREE.Vector3(), pv = new THREE.Vector3(), awn = [], blade = [], esc = [], ac = [];
  for (const f of facades) {
    if (f.y > 0.1 || f.civic) continue; // no shops or fire escapes on the landmarks
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const w = nx ? f.d : f.w, ry = Math.atan2(nx, nz), wx = f.x + nx * f.w / 2, wz = f.z + nz * f.d / 2, P = (a, out) => [nx ? wx + nx * out : f.x + a * nz + 0, nx ? f.z - a * nx : wz + nz * out];
      if (!clear(...P(0, 1.6))) continue; // bricked up against a neighbour
      if (BAY[f.style] && f.h >= 5) {
        const bays = Math.max(1, Math.round(w / BAY[f.style])), bw = w / bays, sd = Math.floor(f.seed + 0.5), ph = sd % 3;
        for (let u = 0; u * 3 - ph < bays; u++) {
          const a = Math.max(0, u * 3 - ph), b = Math.min(bays, u * 3 + 3 - ph); if (b - a < 1) continue; const mid = (a + b) / 2 * bw - w / 2, W = (b - a) * bw - 0.35, s = shopAt(f.seed, a, nx, nz), k = r(); if (W < 1.8) continue;
          if (s.kind !== 'lobby' && k < 0.5) { const [x, z] = P(mid, 0.02); awn.push({ x, z, ry, w: W, c: r.pick([s.bg, s.bg, '#7a1f1c', '#1f4a35', '#26344f', '#c9b48a']) }); }
          else if (k < 0.72 && s.kind !== 'lobby') { const [x, z] = P(a * bw - w / 2 + 0.25, 0.42); blade.push({ x, z, ry, c: s.bg }); }
        }
      }
      if ((f.style === 0 || f.style === 1) && f.h > 13 && f.h < 45 && w > 9 && r() < 0.6) { const fl = Math.max(1, Math.round(f.h / 3.7)), fh = f.h / fl; esc.push({ f, P, ry, a: (r() - 0.5) * (w - 7), fl, fh }); }
      if ((f.style === 0 || f.style === 5) && f.h > 6 && r() < 0.75) { const fl = Math.max(1, Math.round(f.h / 3.7)), fh = f.h / fl, bays = Math.max(1, Math.round(w / 2.6)), bw = w / bays; for (let i = 0; i < 1 + r() * 3; i++) { const b = Math.floor(r() * bays), l = 1 + Math.floor(r() * (fl - 1)); if (fl < 2) break; const [x, z] = P((b + 0.5) * bw - w / 2, 0.16); ac.push({ x, z, ry, y: l * fh + (f.style === 5 ? 0.95 : 0.9) + 0.25 }); } }
    }
  }
  const col = new THREE.Color(), inst = (geo, mat, list, set, bands) => { if (!list.length) return; const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((o, i) => { set(o); im.setMatrixAt(i, m4); if (o.c) im.setColorAt(i, col.set(o.c)); }); im.castShadow = true; im.receiveShadow = true; new Scatter(scene, im, bands); };
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  // awning, 1 m wide unit: sloped cloth in stripes, scalloped valance, side cheeks
  const ag = (n) => { const P = [], N2 = [], C = [], I = [], qd = (a, b, c, d, nn, s) => { const o = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { N2.push(...nn); C.push(s, s, s); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (let i = 0; i < n; i++) { const x0 = i / n - 0.5, x1 = (i + 1) / n - 0.5, s = n < 8 ? 0.86 : i % 4 < 2 ? 1 : 0.72, dr = 0.13 + (n < 8 ? 0 : 0.05 * Math.sin((i % 2 + 0.5) * Math.PI)); qd([x0, 2.92, 0], [x0, 2.5, 1.05], [x1, 2.5, 1.05], [x1, 2.92, 0], [0, 0.92, 0.38], s); qd([x0, 2.5, 1.05], [x0, 2.5 - dr, 1.06], [x1, 2.5 - dr, 1.06], [x1, 2.5, 1.05], [0, 0.1, 1], s * 0.94); }
    for (const x of [-0.5, 0.5]) { const o = P.length / 3; P.push(x, 2.92, 0, x, 2.5, 1.05, x, 2.5, 0); for (let i = 0; i < 3; i++) { N2.push(Math.sign(x), 0, 0); C.push(0.8, 0.8, 0.8); } I.push(o, o + 1, o + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N2, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.setIndex(I); return g; };
  const place = (o, y = 0, sx = 1) => m4.compose(pv.set(o.x, y, o.z), q.setFromAxisAngle(up, o.ry), sv.set(sx, 1, 1));
  inst(ag(24), cloth, awn, (o) => place(o, 0, o.w), [{ to: 45, shadow: true }, { to: 120, geo: ag(4), shadow: true }, { to: 420, geo: ag(4) }]);
  { const b = new Builder(); b.add('a', G.box(0.09, 0.62, 0.78), '#ffffff', { pos: [0, 3.05, 0.08] }); b.add('a', G.box(0.12, 0.7, 0.05), '#3a3a3a', { pos: [0, 3.05, 0.48] }); b.add('a', G.cyl(0.02, 0.02, 0.9, 6), '#3a3a3a', { pos: [0, 3.42, 0.05], rot: [Math.PI / 2, 0, 0] }); inst(b.merge(b.parts.a), cloth, blade, (o) => place(o), [{ to: 90, shadow: true }, { to: 240 }]); }
  { const b = new Builder(); b.add('a', G.box(0.7, 0.45, 0.42), '#b9b6ae', { pos: [0, 0, 0] }); b.add('a', G.box(0.6, 0.35, 0.03), '#6f6d68', { pos: [0, 0, 0.215] }); for (let i = 0; i < 5; i++) b.add('a', G.box(0.58, 0.015, 0.02), '#d6d3ca', { pos: [0, -0.14 + i * 0.07, 0.235] }); b.add('a', G.box(0.08, 0.02, 0.5), '#5a5852', { pos: [0, -0.25, -0.02] }); const lo = new Builder(); lo.add('a', G.box(0.7, 0.45, 0.42), '#aaa79f', { pos: [0, 0, 0] }); const lg = lo.merge(lo.parts.a); inst(b.merge(b.parts.a), MAT.vc, ac, (o) => place(o, o.y), [{ to: 28, shadow: true }, { to: 70, geo: lg, shadow: true }, { to: 190, geo: lg }]); }
  // fire escapes: a landing per floor with railings, joined by steep stairs, and a raised drop ladder
  { const land = new Builder(), st = new Builder(), B = (b, w, h, d, x, y, z, rot) => b.add('a', G.box(w, h, d), '#26262a', { pos: [x, y, z], rot });
    B(land, 5.2, 0.05, 0.06, 0, 0, 0.05); B(land, 5.2, 0.05, 0.06, 0, 0, 1.1); for (let i = 0; i < 14; i++) B(land, 5.2, 0.025, 0.035, 0, 0.01, 0.1 + i * 0.075); for (const y of [0.5, 1]) { B(land, 5.2, 0.035, 0.035, 0, y, 1.1); for (const s of [-1, 1]) B(land, 0.035, 0.035, 1.1, s * 2.6, y, 0.55); } for (let i = 0; i <= 13; i++) B(land, 0.025, 1, 0.025, -2.6 + i * 0.4, 0.5, 1.1); for (const s of [-1, 1]) B(land, 0.04, 1.3, 0.04, s * 2.2, -0.5, 0.55, [0.9, 0, 0]);
    for (const s of [-1, 1]) B(st, 0.05, 4.35, 0.12, 0, 0.5, 0.55 + s * 0.26, [0, 0, -0.62]); for (let i = 0; i < 13; i++) { const t = i / 12 - 0.5; B(st, 0.24, 0.025, 0.5, t * 2.5, 0.5 + t * 1, 0.55); }
    // steps are laid out in a 1-storey unit cube: x runs 2.5 m, y runs one floor (scaled per building)
    const sg = (() => { const b = new Builder(); for (let i = 0; i < 13; i++) { const t = i / 12; B(b, 0.24, 0.02, 0.5, -1.25 + t * 2.5, t, 0.55); } for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const t = (i + 0.5) / 12; B(b, 0.235, 0.05, 0.04, -1.25 + t * 2.5, t, 0.55 + s * 0.27); B(b, 0.235, 0.012, 0.03, -1.25 + t * 2.5, t + 0.24, 0.55 + s * 0.27); } return b.merge(b.parts.a); })();
    // from across the street: solid-looking rails and treads, a sixth of the bars
    const lland = new Builder(); B(lland, 5.2, 0.04, 1.05, 0, 0, 0.57); for (const y of [0.5, 1]) B(lland, 5.2, 0.04, 0.04, 0, y, 1.1); for (const s of [-1, 1]) B(lland, 0.04, 0.04, 1.1, s * 2.6, 1, 0.55); for (let i = 0; i < 5; i++) B(lland, 0.035, 1, 0.03, -2.6 + i * 1.3, 0.5, 1.1);
    const lst = (() => { const P = [], N = [], C = [], c = new THREE.Color('#26262a'); for (const s of [-1, 1]) { const z = 0.55 + s * 0.27; P.push(-1.37, -0.03, z, 1.13, 0.97, z, 1.37, 1.03, z, -1.37, -0.03, z, 1.37, 1.03, z, -1.13, 0.07, z); for (let i = 0; i < 6; i++) { N.push(0, 0, s); C.push(c.r, c.g, c.b); } } P.push(-1.25, 0, 0.3, 1.25, 1, 0.8, 1.25, 1, 0.3, -1.25, 0, 0.3, -1.25, 0, 0.8, 1.25, 1, 0.8); for (let i = 0; i < 6; i++) { N.push(0, 1, 0); C.push(c.r, c.g, c.b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); return g; })();
    const L = [], T = []; for (const e of esc) for (let l = 1; l < e.fl; l++) { const [x, z] = e.P(e.a, 0); L.push({ x, z, ry: e.ry, y: l * e.fh + 0.35 }); if (l < e.fl - 1) T.push({ x, z, ry: e.ry, y: l * e.fh + 0.35, h: e.fh, flip: l % 2 ? 1 : -1 }); }
    inst(land.merge(land.parts.a), MAT.vc, L, (o) => place(o, o.y), [{ to: 32, shadow: true }, { to: 110, geo: lland.merge(lland.parts.a), shadow: true }, { to: 260, geo: lland.merge(lland.parts.a) }]); inst(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide }), T, (o) => m4.compose(pv.set(o.x, o.y, o.z), q.setFromAxisAngle(up, o.ry), sv.set(o.flip, o.h, 1)), [{ to: 32, shadow: true }, { to: 110, geo: lst, shadow: true }, { to: 260, geo: lst }]); }
  return { awnings: awn.length, blades: blade.length, escapes: esc.length, ac: ac.length };
}
