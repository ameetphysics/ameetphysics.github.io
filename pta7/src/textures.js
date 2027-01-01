// Procedural, hand-painted-looking textures drawn on canvas at boot (no image downloads).
import * as THREE from 'three';
import { createNoise2D } from 'simplex-noise';
import { rng } from './util.js';

const r = rng(42);
const noise = createNoise2D(r);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function speckle(g, w, h, amt, alpha = 0.08, scale = 0.05) {
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const n = noise(x * scale, y * scale) * 0.6 + noise(x * scale * 4, y * scale * 4) * 0.3 + (r() - 0.5) * 0.5;
    const k = 1 + n * amt;
    d[i] = Math.min(255, d[i] * k); d[i + 1] = Math.min(255, d[i + 1] * k); d[i + 2] = Math.min(255, d[i + 2] * k);
  }
  g.putImageData(id, 0, 0);
}
const hex = (h, a = 1) => { const c = new THREE.Color(h); return `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${a})`; };
const shade = (h, k) => { const c = new THREE.Color(h); c.multiplyScalar(k); return '#' + c.getHexString(); };

// ---------------- Facade atlas ----------------
// 8 styles (columns) x 2 rows (row 0 = upper floor bay, row 1 = ground floor) ; each cell 256x256
export const FACADE_STYLES = { rowhouse: 0, stone: 1, glass: 2, warehouse: 3, colonial: 4, painted: 5, deco: 6, mosaic: 7 };
const CELL = 256;
export function makeFacadeAtlas() {
  const W = CELL * 8, H = CELL * 2;
  const [c, g] = canvas(W, H);
  const [m, gm] = canvas(W, H); // window mask for night emissive (white = window)
  gm.fillStyle = '#000'; gm.fillRect(0, 0, W, H);

  const bricks = (x0, y0, w, h, base, mortar = '#5d4436') => {
    g.fillStyle = mortar; g.fillRect(x0, y0, w, h);
    const bh = 9, bw = 22;
    for (let y = 0; y < h; y += bh) for (let x = -((y / bh) % 2) * bw / 2; x < w; x += bw) {
      g.fillStyle = shade(base, 0.9 + r() * 0.16);
      g.fillRect(x0 + x + 1, y0 + y + 1, bw - 2, bh - 2);
    }
  };
  const windowAt = (col, row, x, y, w, h, { frame = '#efe6d2', glass = '#2b3646', panes = 2, shutters = null, arch = false, lintel = null, sill = '#d9cdb5' } = {}) => {
    const X = col * CELL + x, Y = row * CELL + y;
    if (shutters) { g.fillStyle = shutters; g.fillRect(X - w * 0.32, Y, w * 0.28, h); g.fillRect(X + w * 1.04, Y, w * 0.28, h); }
    if (lintel) { g.fillStyle = lintel; g.fillRect(X - 6, Y - 12, w + 12, 12); }
    g.fillStyle = frame; g.fillRect(X - 5, Y - 5, w + 10, h + 10);
    const grd = g.createLinearGradient(X, Y, X + w * 0.6, Y + h);
    grd.addColorStop(0, shade(glass, 1.9)); grd.addColorStop(0.45, glass); grd.addColorStop(1, shade(glass, 0.7));
    g.fillStyle = grd; g.fillRect(X, Y, w, h);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(X, Y + h * 0.7); g.lineTo(X + w * 0.5, Y); g.lineTo(X + w * 0.7, Y); g.lineTo(X, Y + h); g.fill();
    g.fillStyle = frame; for (let p = 1; p < panes; p++) g.fillRect(X, Y + (h * p) / panes - 2, w, 4); g.fillRect(X + w / 2 - 2, Y, 4, h);
    g.fillStyle = sill; g.fillRect(X - 8, Y + h + 4, w + 16, 8);
    gm.fillStyle = '#fff'; gm.fillRect(X, Y, w, h);
  };
  const storefront = (col, wallColor, awning, sign) => {
    const X = col * CELL, Y = CELL;
    g.fillStyle = wallColor; g.fillRect(X, Y, CELL, CELL);
    // big glass
    const grd = g.createLinearGradient(0, Y + 90, 0, Y + 230); grd.addColorStop(0, '#5a5040'); grd.addColorStop(1, '#2a2520');
    g.fillStyle = '#e8dcc2'; g.fillRect(X + 18, Y + 82, CELL - 36, 160);
    g.fillStyle = grd; g.fillRect(X + 26, Y + 92, CELL - 100, 145);
    g.fillStyle = '#3a2a20'; g.fillRect(X + CELL - 66, Y + 92, 40, 160); // door
    g.fillStyle = 'rgba(255,220,150,.25)'; g.fillRect(X + CELL - 62, Y + 100, 32, 60);
    gm.fillStyle = '#fff'; gm.fillRect(X + 26, Y + 92, CELL - 100, 145);
    if (awning) { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? awning : '#f3ead8'; g.fillRect(X + 12 + i * 29, Y + 52, 29, 30); } g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(X + 12, Y + 80, 232, 4); }
    if (sign) { g.fillStyle = sign; g.fillRect(X + 22, Y + 18, CELL - 44, 30); g.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 6; i++) g.fillRect(X + 40 + i * 30, Y + 28, 18, 10); gm.fillStyle = '#888'; gm.fillRect(X + 22, Y + 18, CELL - 44, 30); }
  };

  // 0 rowhouse: terracotta brick, white lintels
  bricks(0, 0, CELL, CELL, '#8a432c'); windowAt(0, 0, 70, 55, 116, 150, { lintel: '#e9dcc0' });
  bricks(0, CELL, CELL, CELL, '#86412b');
  g.fillStyle = '#efe6d2'; g.fillRect(150, CELL + 60, 80, 196); g.fillStyle = '#2d1d16'; g.fillRect(158, CELL + 68, 64, 188);
  windowAt(0, 1, 30, 90, 90, 110, { lintel: '#e9dcc0' });
  g.fillStyle = '#cfc4ad'; g.fillRect(140, CELL + 236, 100, 20); // marble steps
  // 1 stone: cream limestone office
  g.fillStyle = '#b69a7c'; g.fillRect(CELL, 0, CELL, CELL);
  for (let y = 0; y < CELL; y += 32) { g.fillStyle = 'rgba(80,55,35,.25)'; g.fillRect(CELL, y, CELL, 2); }
  windowAt(1, 0, 55, 40, 60, 170, { frame: '#d6c3a4', glass: '#2c3a52', panes: 3 });
  windowAt(1, 0, 145, 40, 60, 170, { frame: '#d6c3a4', glass: '#2c3a52', panes: 3 });
  storefront(1, '#a88d70', null, '#7b2a20');
  // 2 glass tower
  g.fillStyle = '#3f5f86'; g.fillRect(2 * CELL, 0, CELL, CELL);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const X = 2 * CELL + 6 + i * 63, Y = 10 + j * 124;
    const grd = g.createLinearGradient(X, Y, X + 50, Y + 110); grd.addColorStop(0, '#9fc3e6'); grd.addColorStop(0.5, '#4b78a8'); grd.addColorStop(1, '#2b4a70');
    g.fillStyle = grd; g.fillRect(X, Y, 55, 110); gm.fillStyle = '#fff'; gm.fillRect(X, Y, 55, 110);
  }
  g.fillStyle = '#c8d4de'; for (let i = 0; i <= 4; i++) g.fillRect(2 * CELL + i * 63, 0, 6, CELL);
  g.fillStyle = '#9aa6b0'; g.fillRect(2 * CELL, 120, CELL, 12); g.fillRect(2 * CELL, 248, CELL, 8);
  g.fillStyle = '#334a64'; g.fillRect(2 * CELL, CELL, CELL, CELL);
  g.fillStyle = '#cfd6dc'; g.fillRect(2 * CELL, CELL, CELL, 36);
  const grd2 = g.createLinearGradient(0, CELL + 40, 0, CELL + 256); grd2.addColorStop(0, '#6b8aa8'); grd2.addColorStop(1, '#25384c');
  g.fillStyle = grd2; g.fillRect(2 * CELL + 10, CELL + 40, CELL - 20, 216); gm.fillStyle = '#fff'; gm.fillRect(2 * CELL + 10, CELL + 40, CELL - 20, 216);
  // 3 warehouse brick, big industrial windows
  bricks(3 * CELL, 0, CELL, CELL, '#6e3523', '#4a3328');
  windowAt(3, 0, 30, 50, 196, 140, { frame: '#3c3c38', glass: '#4b5560', panes: 4 });
  bricks(3 * CELL, CELL, CELL, CELL, '#6a3322', '#4a3328');
  g.fillStyle = '#5a5e5c'; g.fillRect(3 * CELL + 30, CELL + 60, 196, 196); for (let y = 0; y < 196; y += 14) { g.fillStyle = '#4a4e4c'; g.fillRect(3 * CELL + 30, CELL + 60 + y, 196, 3); }
  // mural splash
  g.fillStyle = 'rgba(255,79,163,.55)'; g.beginPath(); g.arc(3 * CELL + 60, CELL + 40, 28, 0, 7); g.fill();
  // 4 colonial: Flemish bond brick, white trim, green shutters
  bricks(4 * CELL, 0, CELL, CELL, '#93492f');
  windowAt(4, 0, 82, 50, 92, 150, { shutters: '#2e4a32', lintel: '#f1e9d8', panes: 3 });
  bricks(4 * CELL, CELL, CELL, CELL, '#8f472e');
  g.fillStyle = '#f1e9d8'; g.fillRect(4 * CELL + 80, CELL + 40, 96, 216); g.fillStyle = '#21402c'; g.fillRect(4 * CELL + 92, CELL + 70, 72, 186);
  g.fillStyle = '#f1e9d8'; g.beginPath(); g.arc(4 * CELL + 128, CELL + 70, 40, Math.PI, 0); g.fill(); g.fillStyle = '#2b3646'; g.beginPath(); g.arc(4 * CELL + 128, CELL + 70, 30, Math.PI, 0); g.fill();
  // 5 painted rowhouse (formstone / siding, pastel)
  g.fillStyle = '#b8a48a'; g.fillRect(5 * CELL, 0, CELL, CELL);
  // painted clapboard siding: soft horizontal boards with a shadow line under each
  for (let y = 0; y < CELL; y += 12) { g.fillStyle = shade('#b8a48a', 0.97 + r() * 0.06); g.fillRect(5 * CELL, y, CELL, 11); g.fillStyle = 'rgba(60,40,25,.22)'; g.fillRect(5 * CELL, y + 10, CELL, 2); }
  windowAt(5, 0, 70, 55, 116, 140, { frame: '#f4f0e6' });
  g.fillStyle = '#7c6a55'; g.fillRect(5 * CELL, CELL, CELL, CELL);
  storefront(5, '#7c6a55', '#2a7a3a', null);
  // 6 art-deco tower (Center City spires)
  g.fillStyle = '#c9b391'; g.fillRect(6 * CELL, 0, CELL, CELL);
  for (let i = 0; i < 5; i++) { g.fillStyle = '#2f3d52'; g.fillRect(6 * CELL + 16 + i * 48, 20, 30, 216); gm.fillStyle = '#fff'; gm.fillRect(6 * CELL + 16 + i * 48, 20, 30, 216); g.fillStyle = '#b29a77'; g.fillRect(6 * CELL + 16 + i * 48, 120, 30, 10); }
  storefront(6, '#a38c6a', '#7b2a20', '#1f2b44');
  // 7 mosaic (Magic Gardens / South St)
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = ['#e7b83b', '#2e8bff', '#e0543a', '#3fae6a', '#f3ead8', '#ff4fa3', '#7a5bd0', '#d0d6dc'][(r() * 8) | 0];
    const x = 7 * CELL + r() * CELL, y = r() * CELL * 2; g.save(); g.translate(x, y); g.rotate(r() * 3); g.fillRect(-4, -3, 7 + r() * 6, 5 + r() * 5); g.restore();
  }
  g.fillStyle = 'rgba(30,20,15,.35)'; g.fillRect(7 * CELL + 70, CELL + 60, 110, 190); gm.fillStyle = '#fff'; gm.fillRect(7 * CELL + 80, CELL + 70, 90, 120);

  speckle(g, W, H, 0.05, 0.08, 0.04);
  const map = tex(c, { repeat: false }); map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const emi = tex(m, { repeat: false, srgb: false });
  return { map, emi };
}

// ---------------- Ground tiles (world-space sampled) ----------------
export function makeGroundAtlas() {
  // 4x2 atlas of 512px tiles: asphalt, concrete, brick plaza, cobble, grass, dirt, stone plaza, water-bank
  const T = 512, [c, g] = canvas(T * 4, T * 2);
  const at = (i) => [(i % 4) * T, Math.floor(i / 4) * T];
  // asphalt warm grey-brown
  let [x, y] = at(0); g.fillStyle = '#4b443e'; g.fillRect(x, y, T, T);
  for (let i = 0; i < 4000; i++) { g.fillStyle = hex(r() < 0.5 ? '#5a524a' : '#3c3631', 0.6); g.fillRect(x + r() * T, y + r() * T, 2, 2); }
  g.strokeStyle = 'rgba(30,26,22,.5)'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); let px = x + r() * T, py = y + r() * T; g.moveTo(px, py); for (let k = 0; k < 6; k++) { px += (r() - 0.5) * 60; py += (r() - 0.5) * 60; g.lineTo(px, py); } g.stroke(); }
  // concrete sidewalk slabs
  [x, y] = at(1); g.fillStyle = '#a8968a'; g.fillRect(x, y, T, T);
  g.fillStyle = 'rgba(70,55,45,.35)'; for (let k = 0; k <= T; k += 128) { g.fillRect(x + k - 1, y, 3, T); g.fillRect(x, y + k - 1, T, 3); }
  for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(60,50,40,.12)'; g.beginPath(); g.arc(x + r() * T, y + r() * T, 4 + r() * 20, 0, 7); g.fill(); }
  // brick plaza (herringbone-ish)
  [x, y] = at(2); g.fillStyle = '#5a3426'; g.fillRect(x, y, T, T);
  for (let yy = 0; yy < T; yy += 16) for (let xx = (yy / 16 % 2) * 16; xx < T; xx += 32) { g.fillStyle = shade('#8a4a32', 0.8 + r() * 0.35); g.fillRect(x + xx + 1, y + yy + 1, 30, 14); }
  // cobblestone
  [x, y] = at(3); g.fillStyle = '#3e352e'; g.fillRect(x, y, T, T);
  for (let yy = 0; yy < T; yy += 22) for (let xx = (yy / 22 % 2) * 14; xx < T; xx += 28) { g.fillStyle = shade('#8a7a6a', 0.7 + r() * 0.4); g.beginPath(); g.ellipse(x + xx + 13, y + yy + 11, 12, 9, 0, 0, 7); g.fill(); }
  // grass
  [x, y] = at(4); g.fillStyle = '#4f7a2e'; g.fillRect(x, y, T, T);
  for (let i = 0; i < 9000; i++) { g.fillStyle = hex(['#5f8f35', '#426a26', '#6a9a3c', '#3c5e22'][(r() * 4) | 0], 0.7); g.fillRect(x + r() * T, y + r() * T, 2, 4); }
  // dirt path
  [x, y] = at(5); g.fillStyle = '#8a6c4c'; g.fillRect(x, y, T, T); for (let i = 0; i < 3000; i++) { g.fillStyle = hex(r() < 0.5 ? '#9a7c5a' : '#6f553b', 0.6); g.fillRect(x + r() * T, y + r() * T, 3, 3); }
  // cream stone plaza (LOVE Park / City Hall)
  [x, y] = at(6); g.fillStyle = '#a58b76'; g.fillRect(x, y, T, T);
  for (let yy = 0; yy < T; yy += 64) for (let xx = 0; xx < T; xx += 64) { g.fillStyle = shade('#b09784', 0.88 + r() * 0.2); g.fillRect(x + xx + 2, y + yy + 2, 60, 60); }
  // riverbank stone
  [x, y] = at(7); g.fillStyle = '#6e645a'; g.fillRect(x, y, T, T); for (let yy = 0; yy < T; yy += 40) for (let xx = (yy / 40 % 2) * 30; xx < T; xx += 60) { g.fillStyle = shade('#7d7266', 0.8 + r() * 0.3); g.fillRect(x + xx + 2, y + yy + 2, 56, 36); }
  speckle(g, T * 4, T * 2, 0.15, 0.1, 0.02);
  const t = tex(c, { repeat: false }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 16;
  return t;
}

// Face texture for chunky characters: painted eyes, brows, mouth
export function makeFaceTexture() {
  const [c, g] = canvas(256, 64);
  // 4 expressions in a row: neutral, yell, smile, angry ; transparent background
  const draw = (i, mouth) => {
    const X = i * 64;
    g.fillStyle = '#fff'; g.fillRect(X + 14, 22, 12, 8); g.fillRect(X + 38, 22, 12, 8);
    g.fillStyle = '#2a1a12'; g.fillRect(X + 18, 23, 6, 7); g.fillRect(X + 42, 23, 6, 7);
    g.fillStyle = '#1d120c'; g.fillRect(X + 12, mouth === 'angry' ? 18 : 16, 16, 4); g.fillRect(X + 36, mouth === 'angry' ? 18 : 16, 16, 4);
    g.fillStyle = '#4a2018';
    if (mouth === 'yell') { g.beginPath(); g.ellipse(X + 32, 48, 9, 10, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(X + 25, 39, 14, 3); }
    else if (mouth === 'smile') { g.beginPath(); g.ellipse(X + 32, 45, 11, 6, 0, 0, Math.PI); g.fill(); g.fillStyle = '#fff'; g.fillRect(X + 23, 45, 18, 3); }
    else g.fillRect(X + 24, 47, 16, 3);
  };
  draw(0, 'n'); draw(1, 'yell'); draw(2, 'smile'); draw(3, 'angry');
  const t = tex(c, { repeat: false }); t.magFilter = THREE.NearestFilter; return t;
}

// Radial glow sprite (lamps, neon bokeh, headlight flares)
export function makeGlow() {
  const [c, g] = canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.06, 'rgba(255,255,255,.85)'); grd.addColorStop(0.2, 'rgba(255,255,255,.28)'); grd.addColorStop(0.5, 'rgba(255,255,255,.06)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}

// Neon sign text texture
export function makeSignTexture(text, { fg = '#ff3b3b', bg = null, w = 512, h = 128, font = '"Saira Condensed"', glow = true } = {}) {
  const [c, g] = canvas(w, h);
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.font = `600 ${Math.floor(h * 0.56)}px ${font}, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (glow) { g.shadowColor = fg; g.shadowBlur = h * 0.18; }
  g.fillStyle = fg; g.fillText(text, w / 2, h / 2 + 2, w * 0.92);
  g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.65)'; g.fillText(text, w / 2, h / 2 + 2, w * 0.92);
  return tex(c, { repeat: false });
}

// Leaf cluster texture for chunky trees
export function makeLeafTexture() {
  const [c, g] = canvas(256, 256);
  for (let i = 0; i < 260; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 110;
    g.fillStyle = hex(['#3f6b25', '#5a8a30', '#2f5420', '#77a23e'][(r() * 4) | 0], 1);
    g.beginPath(); g.ellipse(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 10 + r() * 10, 6 + r() * 6, r() * 3, 0, 7); g.fill();
  }
  return tex(c, { repeat: false });
}
