// Buildings you can walk into. Every street-level door the facade shader draws is a real entrance: walk up, press E, and
// a furnished room is built for it out past the edge of the map (z = 3000), with its own lights, colliders and people.
// The room is thrown away when you leave. The same door always leads to the same room.
import * as THREE from 'three';
import { Builder, G as Geo } from './kit.js';
import { MAT } from './materials.js';
import { FACADE_STYLES as FS } from './textures.js';
import { colliders, POI, blockRect, X_LINES, Z_LINES, roadHalf } from './map.js';
import { shopAt } from './shops.js';
import { heightAt } from './city.js';
import { rng, SpatialHash, fmtMoney, clamp } from './util.js';
import { makeFood } from './missions.js';
import { drawWithin } from './still.js';

const OX = 0, OZ = 3000; // where rooms are built
const NAMES = { home: 'Rowhouse', loft: 'Loft', store: 'Corner store', diner: 'Diner', lobby: 'Lobby', clothes: 'Walnut St Threads', guns: 'Liberty Arms', bank: 'Keystone Savings Bank', hospital: 'Jefferson-ish Hospital', police: 'The Roundhouse', garage: 'Garage', market: 'Reading Terminal Market' };

// ---------- doors ----------
// Mirrors the ground-floor rule in the facade shader (materials.js) so prompts line up with the doors you see.
const BAY = { 0: 2.6, 1: 3.0, 2: 1.6, 3: 4.4, 4: 2.6, 5: 2.6, 6: 2.0, 7: 4.6 };
export function facadeDoors(facades) {
  const out = [];
  facades.forEach((f, i) => {
    if (f.y > 0.1 || f.h < 5 || ![FS.rowhouse, FS.stone, FS.colonial, FS.painted, FS.deco].includes(f.style)) return;
    const sd = Math.floor(f.seed + 0.5);
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const w = nx ? f.d : f.w, bays = Math.max(1, Math.round(w / BAY[f.style])), bw = w / bays;
      for (let b = 0; b < bays; b++) {
        const door = f.style === FS.rowhouse || f.style === FS.colonial ? (b + sd) % 2 === 0 : (b + sd) % 3 === 0 && bw > 2; if (!door) continue;
        const a = (b + 0.5) * bw / w - 0.5; // along the wall, -0.5..0.5
        const x = nx ? f.x + nx * f.w / 2 : f.x + a * nz * f.w, z = nx ? f.z - a * nx * f.d : f.z + nz * f.d / 2, ox = x + nx * 0.95, oz = z + nz * 0.95;
        if (heightAt(ox, oz) > 0.2) continue;
        if (colliders.query(ox + nx * 0.8, oz + nz * 0.8, 1).some((c) => c.kind === 'bldg' && ox + nx * 0.8 > c.x0 - 0.3 && ox + nx * 0.8 < c.x1 + 0.3 && oz + nz * 0.8 > c.z0 - 0.3 && oz + nz * 0.8 < c.z1 + 0.3)) continue; // bricked up against a neighbour
        const south = z > 440 && z < 560 && Math.abs(nz) > 0, k = (sd * 7 + b * 13 + i) % 10;
        const shop = f.style === FS.stone || f.style === FS.deco || f.style === FS.painted ? shopAt(f.seed, b, nx, nz) : null, kind = shop ? shop.kind : south ? (k < 4 ? 'store' : k < 7 ? 'diner' : 'home') : 'home';
        out.push({ x: ox, z: oz, nx, nz, wx: x, wz: z, kind, name: shop?.n, seed: (i * 31 + b * 7 + (nx * 3 + nz) * 5 + 900) >>> 0 });
      }
    }
  });
  return out;
}

// ---------- surfaces ----------
const texCache = {};
function floorTex(kind) {
  if (texCache[kind]) return texCache[kind];
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rng(41);
  const noise = (n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${a * r()})` : `rgba(255,255,255,${a * r()})`; g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2); } };
  if (kind === 'wood' || kind === 'darkwood') {
    const h = kind === 'wood' ? 28 : 20, l = kind === 'wood' ? 38 : 20;
    for (let y = 0; y < 8; y++) { let x = -r() * 200; while (x < 512) { const w = 140 + r() * 160; g.fillStyle = `hsl(${h + r() * 6},${38 + r() * 10}%,${l + r() * 9}%)`; g.fillRect(x, y * 64, w, 64); for (let k = 0; k < 16; k++) { g.strokeStyle = `rgba(30,12,4,${0.05 + r() * 0.13})`; g.beginPath(); const yy = y * 64 + r() * 64; g.moveTo(x, yy); g.bezierCurveTo(x + w * 0.3, yy + r() * 8 - 4, x + w * 0.6, yy + r() * 8 - 4, x + w, yy); g.stroke(); } g.fillStyle = 'rgba(10,5,2,.6)'; g.fillRect(x, y * 64, 2, 64); x += w; } g.fillStyle = 'rgba(10,5,2,.6)'; g.fillRect(0, y * 64, 512, 2); }
    noise(5000, 0.05);
  } else if (kind === 'check' || kind === 'tile' || kind === 'marble') {
    const n = kind === 'check' ? 4 : 2, s = 512 / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = kind === 'check' ? ((i + j) % 2 ? '#d9d4c8' : '#3a3a3d') : kind === 'marble' ? ((i + j) % 2 ? '#cfc6b6' : '#ded8cb') : `hsl(40,8%,${70 + r() * 5}%)`; g.fillRect(i * s, j * s, s, s);
      if (kind === 'marble') for (let k = 0; k < 7; k++) { g.strokeStyle = `rgba(110,95,80,${0.08 + r() * 0.18})`; g.lineWidth = 0.6 + r() * 2; g.beginPath(); let x = i * s + r() * s, y = j * s; g.moveTo(x, y); while (y < (j + 1) * s) { x = clamp(x + (r() - 0.5) * 50, i * s, (i + 1) * s); y += 20 + r() * 20; g.lineTo(x, Math.min(y, (j + 1) * s)); } g.stroke(); }
      g.strokeStyle = 'rgba(40,35,30,.55)'; g.lineWidth = 3; g.strokeRect(i * s, j * s, s, s);
    }
    noise(7000, 0.05);
  } else if (kind === 'concrete') { g.fillStyle = '#8b8882'; g.fillRect(0, 0, 512, 512); noise(26000, 0.12); for (let k = 0; k < 9; k++) { const x = r() * 512, y = r() * 512, q = g.createRadialGradient(x, y, 4, x, y, 60 + r() * 60); q.addColorStop(0, 'rgba(30,26,22,.35)'); q.addColorStop(1, 'rgba(30,26,22,0)'); g.fillStyle = q; g.fillRect(0, 0, 512, 512); } }
  else { g.fillStyle = '#6d6a72'; g.fillRect(0, 0, 512, 512); noise(60000, 0.16); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return (texCache[kind] = t);
}
const glowMat = () => (glowMat.m ||= new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
function textPlane(text, w, h, { fg = '#f4efe4', bg = '#22262c', lines, size } = {}) {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const L = lines || [text], fs = size || Math.min(c.height / L.length * 0.72, 900 / Math.max(...L.map((s) => s.length))); g.font = `600 ${fs}px "Saira Condensed", sans-serif`; L.forEach((s, i) => g.fillText(s, 256, (i + 0.5) * c.height / L.length));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.7 }));
}

// ---------- one room ----------
class Room {
  constructor(g, door, kind) {
    this.g = g; this.door = door; this.kind = kind; this.r = rng(door.seed + 7); this.name = door.name || NAMES[kind];
    this.B = new Builder(); this.grp = new THREE.Group(); this.grp.position.set(OX, 0, OZ); this.boxes = []; this.peds = []; this.spots = []; this.lights = []; this.own = [];
    if (door.build) door.build(this); else this[kind === 'loft' ? 'home' : kind](kind); g.features?.call('room', this);
    this.shell(); this.grp.add(this.B.build({ ...MAT, glow: glowMat() }, { shadows: false })); g.scene.add(this.grp);
    this.exit = { x: OX + this.dx, z: OZ + this.D / 2 - 0.35 };
  }
  // --- building blocks (x, z are room coordinates; the front door is on the +z wall)
  size(W, D, H, o) { this.W = W; this.D = D; this.H = H; this.o = o; this.dx = o.door ?? 0; }
  solid(x, z, w, d, h, y0) { const b = { x0: OX + x - w / 2, x1: OX + x + w / 2, z0: OZ + z - d / 2, z1: OZ + z + d / 2, h, kind: 'room' }; if (y0) b.y0 = y0; colliders.add(b); this.boxes.push(b); }
  box(mat, w, h, d, c, x, y, z, ry = 0) { this.B.box(mat, w, h, d, c, x, y + h / 2, z, ry); return this; } // y is the bottom
  cyl(mat, rt, rb, h, c, x, y, z, s = 14) { this.B.add(mat, Geo.cyl(rt, rb, h, s), c, { pos: [x, y + h / 2, z] }); return this; }
  ball(mat, r, c, x, y, z) { this.B.add(mat, Geo.sphere(r, 12, 9), c, { pos: [x, y, z] }); return this; }
  // place a group of parts turned to face `ry` around (x, z)
  at(x, z, ry, fn) { const c = Math.cos(ry), s = Math.sin(ry); fn((mat, w, h, d, col, lx, ly, lz, r2 = 0) => this.box(mat, w, h, d, col, x + lx * c + lz * s, ly, z - lx * s + lz * c, ry + r2), (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]); }
  shell() {
    const { W, D, H, o } = this, B = this, t = 0.2, wall = o.wall, trim = o.trim || '#e9e3d6';
    const fg = new THREE.PlaneGeometry(W, D); fg.rotateX(-Math.PI / 2); const uv = fg.attributes.uv, S = o.tile || 2.2; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * W / S, uv.getY(i) * D / S);
    const m = new THREE.MeshStandardMaterial({ map: floorTex(o.floor), color: o.floorTint || '#ffffff', roughness: o.floor === 'marble' ? 0.22 : o.floor === 'carpet' ? 0.95 : 0.5, envMapIntensity: 0.6 }); this.own.push(fg, m); const f = new THREE.Mesh(fg, m); f.receiveShadow = true; this.grp.add(f);
    B.box('vc', W + 0.4, t, D + 0.4, o.ceil || '#ece7dc', 0, H, 0);
    for (const s of [-1, 1]) { B.box('grain', t, H, D, wall, s * (W / 2 + t / 2), 0, 0); this.solid(s * (W / 2 + 0.5), 0, 1, D + 2, H + 1); B.box('vc', 0.04, 0.16, D, trim, s * (W / 2 - 0.02), 0, 0); if (o.rail) { B.box('vc', 0.05, 0.9, D, o.rail, s * (W / 2 - 0.025), 0.12, 0); B.box('vc', 0.07, 0.06, D, trim, s * (W / 2 - 0.035), 1.02, 0); } B.box('vc', 0.08, 0.1, D, trim, s * (W / 2 - 0.04), H - 0.1, 0); }
    B.box('grain', W, H, t, wall, 0, 0, -D / 2 - t / 2); this.solid(0, -D / 2 - 0.5, W + 2, 1, H + 1); B.box('vc', W, 0.16, 0.04, trim, 0, 0, -D / 2 + 0.02); B.box('vc', W, 0.1, 0.08, trim, 0, H - 0.1, -D / 2 + 0.04);
    if (o.rail) { B.box('vc', W, 0.9, 0.05, o.rail, 0, 0.12, -D / 2 + 0.025); B.box('vc', W, 0.06, 0.07, trim, 0, 1.02, -D / 2 + 0.035); }
    // front wall: the door you came through, with daylight or street light in the glass
    const z = D / 2, dw = o.wide ? 2.2 : 1.15, dh = 2.2, dx = this.dx, n = this.g.env.night, day = new THREE.Color('#dfe9f2').lerp(new THREE.Color('#2a3350'), n).getStyle(), a = dx - dw / 2 + W / 2, b = W / 2 - dx - dw / 2;
    B.box('grain', a, H, t, wall, -W / 2 + a / 2, 0, z + t / 2); B.box('grain', b, H, t, wall, W / 2 - b / 2, 0, z + t / 2); B.box('grain', dw, H - dh, t, wall, dx, dh, z + t / 2); this.solid(0, z + 0.5, W + 2, 1, H + 1);
    B.box('wood', dw, dh, 0.06, o.doorC || '#5b2f22', dx, 0, z + 0.06); const glass = o.glassDoor; for (const s of dw > 2 ? [-0.55, 0.55] : [0]) { B.box('glow', glass ? 0.8 : 0.5, glass ? 1.75 : 0.42, 0.02, day, dx + s, glass ? 0.25 : 1.5, z + 0.02); B.ball('gold', 0.045, '#e2c070', dx + s + (dw > 2 ? -Math.sign(s) * 0.45 : 0.45), 1.02, z - 0.03); }
    for (const s of [-1, 1]) B.box('vc', 0.12, dh + 0.12, 0.08, trim, dx + s * (dw / 2 + 0.06), 0, z - 0.01); B.box('vc', dw + 0.24, 0.12, 0.08, trim, dx, dh, z - 0.01); B.box('vc', dw, 0.02, 0.8, '#3a332c', dx, 0.002, z - 0.55);
    B.box('glow', 0.62, 0.2, 0.05, '#2fae5a', dx, dh + 0.18, z - 0.03);
    for (const [x, w] of o.windows || []) { B.box('glow', w, 1.35, 0.02, day, x, 0.95, z - 0.005); for (const q of [-w / 2, 0, w / 2]) B.box('vc', 0.06, 1.41, 0.06, trim, x + q, 0.92, z - 0.02); for (const y of [0.9, 1.6, 2.28]) B.box('vc', w + 0.1, 0.06, 0.07, trim, x, y, z - 0.02); if (o.curtain) for (const q of [-1, 1]) for (let k = 0; k < 4; k++) B.cyl('vc', 0.05, 0.065, 1.6, o.curtain, x + q * (w / 2 - 0.02 + k * 0.08), 0.8, z - 0.08, 7); }
    // lights
    this.solid(0, 0, W + 2, D + 2, H + 2, H - 0.04);
    const nx = Math.max(1, Math.round(W / 5)), nz = Math.max(1, Math.round(D / 5)), k = 15 * Math.sqrt(W * D / (nx * nz) / 25) * (o.bright || 1), all = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = -W / 2 + (i + 0.5) * W / nx, zz = -D / 2 + (j + 0.5) * D / nz; all.push({ x: OX + x, y: H - 0.05, z: OZ + zz, c: o.light || [1, 0.84, 0.64], k });
      if (o.lamp === 'panel') B.box('glow', 1.2, 0.04, 0.5, '#fff6e6', x, H - 0.045, zz); else if (o.lamp === 'shade') { B.cyl('metal', 0.015, 0.015, H - 2.45, '#222', x, 2.45, zz, 6); B.cyl('metal', 0.06, 0.22, 0.18, '#23262b', x, 2.3, zz); B.ball('glow', 0.08, '#fff0cf', x, 2.3, zz); } else { B.cyl('vc', 0.2, 0.17, 0.08, '#f3ead8', x, H - 0.1, zz); B.cyl('glow', 0.17, 0.13, 0.04, '#fff3da', x, H - 0.14, zz); }
    }
    this.lights.push(...all.map((L) => ({ ...L, y: L.y - (o.lamp === 'shade' ? 1.1 : 0.4) })));
  }
  person(kind, x, z, h, anim = 'idle', o = {}) {
    const P = this.g.peds, L = { ...P.makeLook(kind), ...o.look }, p = P.spawn(L, OX + x, OZ + z, { state: 'crowd', h }); p.pos.y = o.y || 0; p.keep = true; p.crowdKind = 'room'; p.home = { x: OX + x, z: OZ + z }; p.idleAnim = anim; p.roomH = h; if (o.staff) p.staff = o.staff; if (o.role) p.role = o.role; this.peds.push(p); return p;
  }
  spot(x, z, r, opts) { this.spots.push({ x: OX + x, z: OZ + z, r, opts: typeof opts === 'function' ? opts : () => opts }); }
  sign(text, w, h, x, y, z, ry = 0, o) { const m = textPlane(text, w, h, o); m.position.set(x, y, z); m.rotation.y = ry; this.own.push(m.geometry, m.material, m.material.map); this.grp.add(m); }
  // --- furniture
  table(x, z, w = 1.2, d = 0.8, c = '#6b4428', h = 0.74) { this.box('wood', w, 0.05, d, c, x, h - 0.05, z); for (const i of [-1, 1]) for (const j of [-1, 1]) this.box('vc', 0.06, h - 0.05, 0.06, c, x + i * (w / 2 - 0.07), 0, z + j * (d / 2 - 0.07)); this.solid(x, z, w, d, h); }
  chair(x, z, ry, c = '#5a3a24') { this.at(x, z, ry, (b) => { b('wood', 0.44, 0.05, 0.44, c, 0, 0.42, 0); b('wood', 0.44, 0.42, 0.04, c, 0, 0.5, -0.2); for (const i of [-1, 1]) for (const j of [-1, 1]) b('vc', 0.045, 0.42, 0.045, c, i * 0.19, 0, j * 0.19); }); this.solid(x, z, 0.4, 0.4, 0.5); }
  stool(x, z, c = '#a32a22', h = 0.62) { this.cyl('metal', 0.19, 0.19, 0.08, c, x, h - 0.08, z); this.cyl('metal', 0.03, 0.03, h - 0.08, '#b9bcc2', x, 0, z, 8); this.cyl('metal', 0.18, 0.2, 0.03, '#b9bcc2', x, 0, z); this.solid(x, z, 0.32, 0.32, 0.6); }
  sofa(x, z, ry, c = '#4a5a55', w = 2) { this.at(x, z, ry, (b) => { b('vc', w, 0.28, 0.85, c, 0, 0.1, 0); b('vc', w, 0.5, 0.22, c, 0, 0.36, -0.34); for (const s of [-1, 1]) { b('vc', 0.2, 0.5, 0.85, c, s * (w / 2 - 0.1), 0.12, 0); b('vc', (w - 0.46) / 2, 0.14, 0.6, new THREE.Color(c).multiplyScalar(1.16).getStyle(), s * (w - 0.44) / 4, 0.36, 0.1); b('vc', (w - 0.5) / 2, 0.34, 0.12, new THREE.Color(c).multiplyScalar(1.1).getStyle(), s * (w - 0.44) / 4, 0.5, -0.2); } b('vc', 0.36, 0.34, 0.1, '#c9a25a', -w / 2 + 0.42, 0.52, -0.08, 0.3); }); const s = Math.abs(Math.sin(ry)) > 0.7; this.solid(x, z, s ? 0.85 : w, s ? w : 0.85, 0.8); }
  rug(x, z, w, d, c, c2) { this.box('vc', w, 0.012, d, c, x, 0, z); this.box('vc', w - 0.3, 0.014, d - 0.3, c2, x, 0, z); this.box('vc', w - 0.5, 0.016, d - 0.5, c, x, 0, z); }
  picture(x, y, z, ry, w = 0.8, h = 0.6) { const r = this.r, H = r() * 360; this.at(x, z, ry, (b) => { b('wood', w + 0.1, h + 0.1, 0.04, '#33241a', 0, y - h / 2 - 0.05, 0); b('vc', w, h, 0.045, `hsl(${H},30%,72%)`, 0, y - h / 2, 0.002); b('vc', w * 0.98, h * 0.4, 0.05, `hsl(${H + 40},35%,42%)`, 0, y - h / 2, 0.003); b('vc', w * 0.25, h * 0.35, 0.055, `hsl(${H + 180},45%,55%)`, w * (r() - 0.5) * 0.5, y - h * 0.2, 0.004); }); }
  plant(x, z, s = 1) { this.cyl('vc', 0.18 * s, 0.13 * s, 0.32 * s, '#a4552e', x, 0, z); for (let i = 0; i < 11; i++) { const a = i * 2.4, l = (0.35 + this.r() * 0.35) * s; this.B.add('vc', new THREE.SphereGeometry(1, 7, 5), i % 2 ? '#3f6b35' : '#577f3f', { pos: [x + Math.cos(a) * 0.2 * s, 0.4 * s + l * 0.8, z + Math.sin(a) * 0.2 * s], rot: [Math.sin(a) * 0.5, -a, -Math.cos(a) * 0.5], scale: [0.09 * s, l * 0.6, 0.03 * s] }); } this.solid(x, z, 0.35 * s, 0.35 * s, 0.8); }
  floorLamp(x, z) { this.cyl('metal', 0.14, 0.16, 0.03, '#2a2724', x, 0, z); this.cyl('metal', 0.015, 0.015, 1.45, '#2a2724', x, 0, z, 6); this.cyl('glow', 0.12, 0.2, 0.26, '#ffdca6', x, 1.4, z); this.lights.push({ x: OX + x, y: 1.5, z: OZ + z, c: [1, 0.72, 0.42], k: 7 }); }
  tv(x, z, ry) { this.at(x, z, ry, (b, p) => { b('wood', 1.6, 0.45, 0.42, '#4a3323', 0, 0, 0); b('vc', 1.35, 0.78, 0.06, '#101114', 0, 0.5, 0); b('glow', 1.27, 0.7, 0.01, '#33608c', 0, 0.54, 0.034); b('glow', 1.27, 0.22, 0.012, '#3f7a3a', 0, 0.54, 0.035); b('glow', 0.1, 0.16, 0.014, '#e8e2d0', 0.2, 0.62, 0.036); const q = p(0, 0.5); this.lights.push({ x: OX + q[0], y: 0.9, z: OZ + q[1], c: [0.5, 0.7, 1], k: 3 }); }); const s = Math.abs(Math.sin(ry)) > 0.7; this.solid(x, z, s ? 0.45 : 1.6, s ? 1.6 : 0.45, 1); }
  bed(x, z, c = '#7a3b36') { this.box('wood', 1.7, 0.3, 2.1, '#4a3020', x, 0, z); this.box('vc', 1.62, 0.22, 2.0, '#eae5da', x, 0.3, z); this.box('vc', 1.7, 0.1, 1.35, c, x, 0.46, z + 0.36); this.box('vc', 1.72, 0.07, 0.3, '#eee9df', x, 0.5, z - 0.35); this.box('wood', 1.8, 1.05, 0.09, '#4a3020', x, 0, z - 1.05); for (const s of [-1, 1]) this.box('vc', 0.62, 0.15, 0.4, '#f6f3ec', x + s * 0.38, 0.51, z - 0.72); this.solid(x, z, 1.7, 2.1, 0.6); }
  counter(x, z, w, d, top = '#cfc7b8', body = '#5a4636', h = 1.02) { this.box('wood', w - 0.08, h - 0.05, d - 0.08, body, x, 0, z); this.box('vc', w, 0.06, d + 0.06, top, x, h - 0.05, z); this.box('vc', w - 0.02, 0.1, d - 0.02, '#1d1b19', x, 0, z); this.solid(x, z, w, d, h); }
  register(x, z, ry, y = 1.03) { this.at(x, z, ry, (b) => { b('vc', 0.36, 0.1, 0.34, '#24262a', 0, y, 0); b('vc', 0.34, 0.24, 0.05, '#24262a', 0, y + 0.12, -0.08); b('glow', 0.28, 0.17, 0.052, '#8ec9e8', 0, y + 0.155, -0.079); }); }
  // shelving with stock on it
  shelf(x, z, ry, w = 2.2, { h = 1.9, d = 0.42, stock = 'goods', c = '#d8d3c8', two = false } = {}) {
    const r = this.r, n = Math.round(h / 0.42); this.at(x, z, ry, (b) => {
      b('vc', w, h, 0.03, c, 0, 0, two ? 0 : -d / 2 + 0.015); for (const s of [-1, 1]) b('vc', 0.04, h, d, c, s * w / 2, 0, 0);
      for (let i = 0; i < n; i++) { const y = 0.1 + i * (h - 0.12) / n; b('vc', w, 0.03, d, c, 0, y, 0); if (stock === 'none') continue;
        for (const side of two ? [-1, 1] : [1]) { let a = -w / 2 + 0.08; while (a < w / 2 - 0.12) { const bw = stock === 'books' ? 0.03 + r() * 0.03 : 0.09 + r() * 0.13, bh = stock === 'books' ? 0.2 + r() * 0.09 : 0.12 + r() * 0.17, col = `hsl(${r() * 360 | 0},${stock === 'books' ? 30 : 55 + r() * 20 | 0}%,${28 + r() * 32 | 0}%)`, k = stock === 'books' ? 1 : 1 + (r() * 3 | 0); for (let q = 0; q < k && a < w / 2 - 0.1; q++) { b('vc', bw * 0.92, bh, stock === 'books' ? 0.16 : 0.13, col, a + bw / 2, y + 0.03, two ? side * d * 0.27 : 0.02); if (stock === 'goods') b('vc', bw * 0.7, bh * 0.35, 0.135, '#efe9da', a + bw / 2, y + 0.03 + bh * 0.3, two ? side * d * 0.27 : 0.022); a += bw; } a += r() < 0.15 ? 0.14 : 0.01; } } }
    }); const s = Math.abs(Math.sin(ry)) > 0.7; this.solid(x, z, s ? d : w, s ? w : d, h);
  }
  fridge(x, z, ry, w = 1.6) { const r = this.r; this.at(x, z, ry, (b, p) => { b('metal', w, 2.1, 0.6, '#3a3f45', 0, 0, -0.05); b('glow', w - 0.12, 1.75, 0.02, '#9fb9c4', 0, 0.2, 0.255); for (let i = 0; i < 5; i++) for (let a = -w / 2 + 0.14; a < w / 2 - 0.1; a += 0.1) b('vc', 0.07, 0.24, 0.05, `hsl(${[8, 40, 130, 210, 0][(r() * 5) | 0]},70%,${35 + r() * 25 | 0}%)`, a, 0.24 + i * 0.35, 0.29); for (const s of [-w / 2, 0, w / 2]) b('metal', 0.05, 1.9, 0.09, '#aab0b6', s, 0.12, 0.3); const q = p(0, 0.9); this.lights.push({ x: OX + q[0], y: 1.6, z: OZ + q[1], c: [0.75, 0.9, 1], k: 4 }); }); const s = Math.abs(Math.sin(ry)) > 0.7; this.solid(x, z, s ? 0.7 : w, s ? w : 0.7, 2.1); }
  desk(x, z, ry, screen = true) { this.at(x, z, ry, (b) => { b('wood', 1.6, 0.05, 0.75, '#6b4a30', 0, 0.7, 0); b('vc', 0.42, 0.7, 0.68, '#3b3f45', 0.55, 0, 0); b('vc', 0.05, 0.7, 0.68, '#3b3f45', -0.76, 0, 0); if (screen) { b('vc', 0.56, 0.34, 0.03, '#17191c', -0.1, 0.84, 0.1); b('glow', 0.52, 0.3, 0.01, '#6fa6c4', -0.1, 0.86, 0.082); b('vc', 0.05, 0.12, 0.05, '#17191c', -0.1, 0.75, 0.1); b('vc', 0.42, 0.02, 0.14, '#26282c', -0.1, 0.75, -0.18); } b('vc', 0.22, 0.03, 0.3, '#f0ece2', 0.5, 0.75, -0.1, 0.2); }); const s = Math.abs(Math.sin(ry)) > 0.7; this.solid(x, z, s ? 0.75 : 1.6, s ? 1.6 : 0.75, 0.76); }
  rack(x, z, ry, w = 1.6) { const r = this.r; this.at(x, z, ry, (b) => { b('metal', w, 0.03, 0.03, '#c8ccd2', 0, 1.55, 0); for (const s of [-1, 1]) { b('metal', 0.03, 1.55, 0.03, '#c8ccd2', s * w / 2, 0, 0); b('metal', 0.04, 0.03, 0.5, '#c8ccd2', s * w / 2, 0, 0); } const hue = r() * 360; for (let a = -w / 2 + 0.1; a < w / 2 - 0.05; a += 0.085) b('vc', 0.045, 0.72 + r() * 0.2, 0.42, `hsl(${hue + r() * 60 | 0},${20 + r() * 35 | 0}%,${22 + r() * 45 | 0}%)`, a, 0.62, 0, (r() - 0.5) * 0.2); }); const s = Math.abs(Math.sin(ry)) > 0.7; this.solid(x, z, s ? 0.5 : w, s ? w : 0.5, 1.5); }

  // --- room kinds
  home(kind) {
    const r = this.r, loft = kind === 'loft' || this.door.id === 'safeGina', mine = this.door.id === 'safeDez' || this.door.id === 'safeGina', wall = loft ? '#9a5640' : r.pick(['#d9cdb4', '#b9c3b4', '#c8b0a0', '#a9b7bf', '#d6c48e']);
    this.size(loft ? 9 : 7, loft ? 9 : 9.5, loft ? 3.6 : 2.9, { wall, floor: loft ? 'darkwood' : 'wood', rail: loft ? null : r.pick(['#efe9dc', '#7a5a40', null]), windows: loft ? [[2.7, 2.2], [-2.7, 2.2]] : [[1.6, 1.6]], curtain: r.pick(['#8c3b34', '#3f5a52', '#c8b48a']), door: loft ? 0 : -1.6, doorC: '#4a2a1c' });
    const { W, D } = this, w = W / 2, d = D / 2, c = r.pick(['#4a5a55', '#6b3f34', '#3f4a63', '#77694f']);
    this.sofa(w - 0.6, 0.9, -Math.PI / 2, c); this.tv(-w + 0.35, 0.9, Math.PI / 2); this.rug(0.5, 0.9, 2.4, 2.6, c, '#d8c7a0'); this.table(0.75, 0.9, 0.6, 1.1, '#6b4428', 0.42); this.floorLamp(w - 0.4, 2.35);
    this.bed(w - 1.15, -d + 1.15, r.pick(['#7a3b36', '#35506b', '#5a6b45'])); this.box('wood', 0.45, 0.5, 0.4, '#5a3a24', w - 2.4, 0, -d + 0.35); this.cyl('glow', 0.08, 0.13, 0.18, '#ffd9a0', w - 2.4, 0.66, -d + 0.35); this.cyl('vc', 0.03, 0.06, 0.17, '#7a5a3a', w - 2.4, 0.5, -d + 0.35);
    // kitchen along the back left
    this.counter(-w + 1.25, -d + 0.36, 2.4, 0.62, '#bdb6a8', '#dcd6c8', 0.92); this.box('metal', 0.55, 0.03, 0.5, '#2a2c30', -w + 1.75, 0.92, -d + 0.36); this.box('metal', 0.5, 0.02, 0.4, '#a8adb3', -w + 0.75, 0.925, -d + 0.36); this.box('vc', 2.4, 0.7, 0.35, '#dcd6c8', -w + 1.25, 1.5, -d + 0.18); this.box('metal', 0.72, 1.8, 0.68, '#cfd3d6', -w + 0.36, 0, -d + 1.15); this.box('vc', 0.03, 0.7, 0.03, '#777', -w + 0.74, 0.9, -d + 0.9); this.solid(-w + 0.36, -d + 1.15, 0.72, 0.68, 1.8);
    this.table(-w + 1.5, -1.2, 1, 0.75); this.chair(-w + 1.5, -1.85, 0); this.chair(-w + 1.5, -0.55, Math.PI); this.cyl('vc', 0.13, 0.07, 0.07, '#e3dccb', -w + 1.5, 0.74, -1.2); for (let i = 0; i < 4; i++) this.ball('vc', 0.042, i % 2 ? '#c8402a' : '#d99a2a', -w + 1.46 + (i % 2) * 0.08, 0.83, -1.24 + (i >> 1) * 0.08);
    this.shelf(-w + 0.2, 3.0, Math.PI / 2, 1.2, { stock: 'books', c: '#5a3a24', d: 0.28 }); this.plant(w - 0.35, d - 0.45, 1); this.picture(w - 0.04, 1.75, 0.9, -Math.PI / 2, 1.1, 0.7); this.picture(-w + 0.04, 1.75, -1.2, Math.PI / 2); this.picture(0.1, 1.7, -d + 0.04, 0, 0.6, 0.75);
    if (!mine) { const n = r() < 0.75 ? 1 + (r() < 0.4) : 0; if (n) this.person('civ', -0.6, -1.5, 0.8, r.pick(['phone', 'idle', 'idle']), { host: 1 }); if (n > 1) this.person('civ', 0.3, -2.4, -0.7, 'idle'); }
    this.spot(-w + 0.95, -d + 1.45, 1.1, [['Grab a snack', () => this.snack()]]);
    if (mine) this.spot(w - 1.15, -d + 1.2, 2.1, [['Sleep 8 hours and save', () => { const g = this.g; g.fade(() => { g.env.setHour(g.env.hour + 8); g.player.health = 100; g.save(); g.big('Saved', g.env.timeString, 2); }); }]]);
    else this.spot(w - 1.15, -d + 1.2, 2.0, [['Take a nap (2 hours)', () => { const g = this.g; g.fade(() => { g.env.setHour(g.env.hour + 2); g.player.health = Math.min(100, g.player.health + 40); g.toast('You feel better.'); }); }]]);
  }
  snack() { const P = this.g.player; if (this.ateAt && this.g.time - this.ateAt < 8) return this.g.toast('You just ate.'); this.ateAt = this.g.time; P.act('eat', 3.3, { prop: makeFood('pretzel') }); P.health = Math.min(100, P.health + 25); }
  buy(cost, fn) { const s = this.g.state; if (s.cash < cost) return this.g.toast(`You need <b>${fmtMoney(cost)}</b> in cash.`); s.cash -= cost; this.g.audio.cash(); fn(); }
  food(cost, hp, kind) { this.buy(cost, () => { const P = this.g.player; P.health = Math.min(100, P.health + hp); this.g.state.ate++; P.act('eat', kind === 'steak' ? 4.4 : 3.3, { prop: makeFood(kind) }); }); }
  store() {
    this.size(9, 9, 3.1, { wall: '#cfd6cc', floor: 'check', tile: 2.4, lamp: 'panel', light: [1, 0.95, 0.85], windows: [[2.9, 2.4]], door: -1.2, glassDoor: true, wide: false });
    const w = 4.5, d = 4.5; this.counter(-w + 1.4, 1.0, 0.75, 2.6, '#d6d0c2', '#a33a2c'); this.register(-w + 1.4, 0.4, Math.PI / 2); this.shelf(-w + 0.18, 1.0, Math.PI / 2, 2.6, { d: 0.3 }); for (let i = 0; i < 6; i++) this.box('vc', 0.14, 0.08, 0.2, ['#e9c434', '#c8402a', '#3f8a4a'][i % 3], -w + 1.57, 1.03, 1.2 + i * 0.18);
    for (const x of [-0.6, 1.7]) this.shelf(x, -0.7, Math.PI / 2, 3.4, { h: 1.5, d: 0.6, two: true }); for (let i = 0; i < 5; i++) this.fridge(-w + 1.3 + i * 1.62, -d + 0.4, 0); this.shelf(w - 0.22, 0.2, -Math.PI / 2, 4); this.sign('Milk, bread, hoagies', 3, 0.42, 0, 2.62, -d + 0.03, 0, { bg: '#a33a2c' }); this.box('metal', 0.7, 1.2, 0.6, '#dfe5e8', w - 0.6, 0, d - 0.6); this.box('glow', 0.6, 0.45, 0.02, '#8fd0ff', w - 0.6, 0.6, d - 0.91); this.solid(w - 0.6, d - 0.6, 0.7, 0.6, 1.2);
    this.person('civ', -w + 0.7, 1.0, Math.PI / 2, 'idle', { staff: 1, look: { cast: 'staff', tintShirt: '#a33a2c' } }); if (this.r() < 0.7) this.person('civ', 0.5, -0.9, Math.PI / 2, this.r() < 0.5 ? 'phone' : 'idle');
    this.spot(-w + 2.4, 1.0, 1.6, [['Buy a snack ($4)', () => this.food(4, 30, 'pretzel')], ['Hoagie ($9)', () => this.food(9, 60, 'steak')]]);
  }
  diner() {
    this.size(10, 8.5, 3.1, { wall: '#d8c9a8', rail: '#8c2f26', floor: 'check', tile: 2, lamp: 'shade', windows: [[-3, 2.4], [3, 2.4]], glassDoor: true });
    const w = 5, d = 4.25; this.counter(-0.6, -d + 1.9, 7.2, 0.6, '#d9d3c6', '#8c2f26'); for (let i = 0; i < 7; i++) this.stool(-3.6 + i, -d + 2.6); this.counter(-0.6, -d + 0.35, 7.2, 0.6, '#aeb3b8', '#777c82', 0.92); this.box('metal', 1.4, 0.05, 0.5, '#26282b', -1.6, 0.92, -d + 0.35); this.box('metal', 1.8, 0.5, 0.6, '#b4b9bf', -1.6, 2.1, -d + 0.35); for (let i = 0; i < 4; i++) this.box('vc', 0.18, 0.05, 0.07, '#5a3420', -2 + i * 0.27, 0.97, -d + 0.35); this.box('metal', 0.35, 0.42, 0.35, '#2a2c30', 1.4, 0.92, -d + 0.35); this.cyl('vc', 0.07, 0.07, 0.14, '#3a1f12', 1.4, 0.95, -d + 0.52); this.register(2.4, -d + 1.9, 0);
    this.sign('', 3.6, 0.85, 1.7, 2.2, -d + 0.03, 0, { lines: ['Cheesesteak 12    Pork roll 8', 'Scrapple & eggs 9    Coffee 2'], bg: '#1f2421', size: 52 });
    for (const [x, z] of [[-w + 1.15, 1.9], [w - 1.15, 1.9], [w - 1.15, -0.4]]) { this.table(x, z, 0.75, 1.1, '#e4ded0'); for (const s of [-1, 1]) { this.box('vc', 0.5, 0.42, 1.15, '#a32a22', x + s * 0.78, 0, z); this.box('vc', 0.12, 1.05, 1.15, '#8c231c', x + s * 1.02, 0, z); this.solid(x + s * 0.85, z, 0.55, 1.15, 0.6); } this.box('vc', 0.07, 0.17, 0.07, '#b8281e', x, 0.74, z - 0.4); this.box('vc', 0.07, 0.15, 0.07, '#e3b32a', x + 0.1, 0.74, z - 0.4); }
    this.person('cook', -1, -d + 1.05, 0, 'idle', { staff: 1 }); this.person('civ', w - 1.93, 1.9, Math.PI / 2, 'sit', { seat: 1 }); this.person('civ', w - 0.37, 1.9, -Math.PI / 2, 'sit', { seat: 1 }); if (this.r() < 0.6) this.person('civ', -1.6, -d + 2.6, Math.PI, 'sit', { y: 0.16 }); this.plant(-w + 0.4, d - 0.4);
    this.spot(-0.6, -d + 2.9, 3.4, [['Cheesesteak ($12)', () => this.food(12, 100, 'steak')], ['Pretzel ($3)', () => this.food(3, 25, 'pretzel')]]);
  }
  lobby() {
    this.size(12, 11, 4.4, { wall: '#c9bda6', rail: '#7a6048', floor: 'marble', tile: 2.4, glassDoor: true, wide: true, windows: [[-3.9, 2.8], [3.9, 2.8]], trim: '#d8b878', lamp: 'panel' });
    const w = 6, d = 5.5; for (const x of [-4.2, 4.2]) for (const z of [-2.2, 2.2]) { this.cyl('stone', 0.32, 0.32, 4, '#e2d8c4', x, 0.2, z, 18); this.box('stone', 0.85, 0.22, 0.85, '#d6cab2', x, 0, z); this.box('stone', 0.85, 0.2, 0.85, '#d6cab2', x, 4.2, z); this.solid(x, z, 0.7, 0.7, 4.4); }
    this.counter(0, -d + 2.6, 3.4, 0.8, '#efe8da', '#4a3323', 1.08); this.register(0.7, -d + 2.6, 0, 1.09); this.rug(0, 1.2, 3, 4.5, '#6e2a2a', '#c9a55a'); for (const s of [-1, 1]) { this.box('metal', 1.3, 2.3, 0.06, '#c6a867', s * 3.2, 0, -d + 0.03); this.box('vc', 0.02, 2.2, 0.08, '#4a3d26', s * 3.2, 0.02, -d + 0.03); this.box('glow', 0.3, 0.14, 0.04, '#ff9c3a', s * 3.2, 2.42, -d + 0.03); this.sofa(s * (w - 0.6), 0, -s * Math.PI / 2, '#5a4a3f'); this.plant(s * (w - 0.6), d - 0.7, 1.4); }
    this.sign(this.r.pick(['The Drake', 'Penn Mutual Building', 'Lewis Tower', 'The Bellevue Annex']), 3.4, 0.5, 0, 3.1, -d + 0.03, 0, { bg: '#3a2d1f', fg: '#e8cf95' }); this.picture(-w + 0.04, 2.2, 0, Math.PI / 2, 1.5, 1); this.picture(w - 0.04, 2.2, 0, -Math.PI / 2, 1.5, 1);
    this.person('civ', 0, -d + 1.85, 0, 'idle', { staff: 1, look: { cast: 'suit', tintShirt: null, tintPants: null } }); this.person('civ', 2.4, 0.8, -1.4, 'phone', { look: { cast: 'suit' } }); this.person('civ', -w + 0.72, 0.3, Math.PI / 2, 'sit');
    this.spot(-3.2, -d + 0.9, 1.4, [['Look over the city from the roof deck', () => this.roof()]]);
  }
  roof() { const g = this.g; g.fade(() => { g.toast(`From up here you can see <b>${['City Hall', 'both rivers', 'the Parkway'][this.door.seed % 3]}</b>. Press <b>P</b> outside for photo mode.`, 6); g.env.setHour(g.env.hour + 0.25); }); }
  clothes() {
    this.size(11, 10, 3.6, { wall: '#e6ddcf', floor: 'wood', glassDoor: true, wide: true, windows: [[-3.4, 2.6], [3.4, 2.6]], lamp: 'panel', trim: '#33302c' });
    const w = 5.5, d = 5; for (const [x, z] of [[-3.4, 1.6], [-3.4, -0.6], [3.4, 1.6], [3.4, -0.6]]) this.rack(x, z, 0, 2.2); this.table(0, 0.4, 1.8, 1, '#a88a62', 0.8); for (let i = 0; i < 8; i++) this.box('vc', 0.34, 0.05 + (i % 2) * 0.05, 0.4, `hsl(${i * 47},28%,${35 + i * 5}%)`, -0.65 + (i % 4) * 0.43, 0.8, 0.15 + (i >> 2) * 0.48); this.counter(0, -d + 1.6, 2.8, 0.7, '#33302c', '#a88a62'); this.register(0.7, -d + 1.6, 0);
    for (const s of [-1, 1]) { this.box('vc', 1.3, 2.3, 0.08, '#5b2a35', s * 3.6, 0, -d + 0.06); this.box('metal', 1.5, 0.05, 0.1, '#c6a867', s * 3.6, 2.32, -d + 0.08); this.shelf(s * (w - 0.2), -2.6, -s * Math.PI / 2, 2, { stock: 'goods', c: '#a88a62', d: 0.36 }); } this.box('metal', 0.9, 1.9, 0.04, '#dfe6ea', w - 0.04, 0.2, 2.6, Math.PI / 2); this.sign('Walnut St Threads', 3.4, 0.55, 0, 2.7, -d + 0.03, 0, { bg: '#33302c' });
    this.person('civ', 0, -d + 0.95, 0, 'idle', { staff: 1, look: { cast: 'staff', tintShirt: '#1f2b4a' } }); this.person('civ', 3.4, 0.6, 0.4, 'idle');
    const names = ['Everyday', 'Work suit', 'Night out', 'Weekend']; this.spot(0, -d + 2.4, 1.9, () => { const P = this.g.player, n = (P.lead.outfit + 1) % 4; return [[`Try on "${names[n]}" ($150)`, () => this.buy(150, () => this.g.changeOutfit(n, true))]]; });
  }
  guns() {
    this.size(9, 8, 3.2, { wall: '#5e5a4e', rail: '#4a3323', floor: 'concrete', lamp: 'panel', light: [1, 0.95, 0.85], windows: [], door: 0 });
    const w = 4.5, d = 4; this.counter(0, -d + 1.8, 6.6, 0.7, '#8fa3ad', '#4a3323'); this.box('wood', 6.6, 1.5, 0.06, '#5a4630', 0, 1.1, -d + 0.05); for (let i = 0; i < 7; i++) { const x = -2.8 + i * 0.93, y = 1.4 + (i % 2) * 0.5; this.box('metal', 0.62, 0.06, 0.05, '#1c1e21', x, y, -d + 0.12); this.box('metal', 0.09, 0.17, 0.05, '#1c1e21', x - 0.12, y - 0.15, -d + 0.12); this.box('wood', 0.2, 0.09, 0.05, '#5a3a24', x - 0.33, y - 0.05, -d + 0.12); }
    for (let i = 0; i < 5; i++) { this.box('metal', 0.24, 0.05, 0.12, '#1c1e21', -2.4 + i * 1.2, 1.03, -d + 1.8); this.box('vc', 0.16, 0.1, 0.1, '#7a6a2a', -2.0 + i * 1.2, 1.03, -d + 1.85); } this.shelf(-w + 0.2, 0.8, Math.PI / 2, 3, { d: 0.32, c: '#3b3f45' }); this.shelf(w - 0.2, 0.8, -Math.PI / 2, 3, { d: 0.32, c: '#3b3f45' }); this.sign('Liberty Arms', 2.8, 0.45, 0, 2.86, -d + 0.03, 0, { bg: '#20232a', fg: '#ffb56b' });
    this.person('civ', 0.4, -d + 1.0, 0, 'idle', { staff: 1, look: { female: false, jacket: '#4a5a3a' } }); this.spot(0, -d + 2.6, 2.6, () => { const o = []; this.g.interact.gunShop(o); return o; });
  }
  bank() {
    this.size(16, 14, 5.4, { wall: '#d3c6ac', rail: '#5b4632', floor: 'marble', tile: 2.6, wide: true, glassDoor: true, windows: [[-5.2, 3], [5.2, 3]], trim: '#c9a55a', lamp: 'panel', bright: 1.3 });
    const w = 8, d = 7; for (const x of [-5.6, 5.6]) for (const z of [-1, 3.2]) { this.cyl('stone', 0.4, 0.42, 5, '#e7dcc4', x, 0.2, z, 20); this.box('stone', 1.1, 0.24, 1.1, '#d6c7a6', x, 0, z); this.box('stone', 1.1, 0.24, 1.1, '#d6c7a6', x, 5.16, z); this.solid(x, z, 0.9, 0.9, 5.4); }
    // teller line on the left, open passage to the vault on the right
    this.counter(-2.6, -2.4, 9, 0.7, '#e9e0cd', '#4a3323', 1.1); for (let i = 0; i < 5; i++) { const x = -6.4 + i * 1.9; this.box('metal', 0.05, 0.95, 0.05, '#c9a55a', x - 0.7, 1.12, -2.4); if (i < 4) this.register(x + 0.3, -2.4, 0, 1.12); } this.box('metal', 9, 0.05, 0.06, '#c9a55a', -2.6, 2.06, -2.4); this.B.add('glassy', new THREE.BoxGeometry(9, 0.9, 0.02), '#dfeef2', { pos: [-2.6, 1.6, -2.4] });
    this.box('stone', 11, 5.2, 0.3, '#c4b594', -2.5, 0, -4.2); this.solid(-2.5, -4.2, 11, 0.3, 5.4); this.box('stone', 2, 2.6, 0.3, '#c4b594', 7, 2.6, -4.2); this.box('stone', 1.2, 5.2, 0.3, '#c4b594', 7.4, 0, -4.2); this.solid(7.4, -4.2, 1.2, 0.3, 5.4); this.box('stone', 4, 2.6, 0.3, '#c4b594', 5, 2.6, -4.2);
    // vault door and boxes
    this.box('metal', 3, 3, 0.25, '#7d858d', 4.6, 0, -d + 0.12); this.B.add('metal', new THREE.CylinderGeometry(1.18, 1.18, 0.22, 36), '#a7aeb5', { pos: [4.6, 1.5, -d + 0.34], rot: [Math.PI / 2, 0, 0] }); this.B.add('metal', new THREE.TorusGeometry(0.4, 0.05, 10, 24), '#c9a55a', { pos: [4.6, 1.5, -d + 0.55] }); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; this.B.add('metal', new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10), '#565d64', { pos: [4.6 + Math.cos(a) * 1.02, 1.5 + Math.sin(a) * 1.02, -d + 0.48], rot: [Math.PI / 2, 0, 0] }); } for (let i = 0; i < 3; i++) this.B.box('metal', 0.8, 0.05, 0.05, '#c9a55a', 4.6, 1.5, -d + 0.55, 0, { rz: i * Math.PI / 3 }); this.solid(4.6, -d + 0.25, 3, 0.5, 3);
    for (let i = 0; i < 10; i++) for (let j = 0; j < 7; j++) { this.box('metal', 0.5, 0.3, 0.04, (i + j) % 3 ? '#98a0a8' : '#8a929a', -4.6 + i * 0.54, 0.3 + j * 0.34, -d + 0.03); this.ball('gold', 0.02, '#e2c070', -4.45 + i * 0.54, 0.45 + j * 0.34, -d + 0.06); }
    this.sign('Keystone Savings', 5, 0.7, -2.6, 4.2, -4.03, 0, { bg: '#2c2318', fg: '#e8cf95' }); this.rug(0, 2.4, 3.2, 5.5, '#24384a', '#c9a55a'); for (const s of [-1, 1]) { this.desk(s * 5.6, 0.9, s > 0 ? -Math.PI / 2 : Math.PI / 2); this.plant(s * 7.4, 6.2, 1.5); this.sofa(s * 3.6, 6.3, Math.PI, '#4a3a30'); }
    for (const x of [-5.3, -1.5]) this.person('civ', x, -3.2, 0, 'idle', { staff: 1, look: { cast: 'suit', tintShirt: null, tintPants: null } }); this.person('civ', -1.4, -1.2, Math.PI, 'phone'); this.person('civ', 6.6, 0.9, -Math.PI / 2, 'idle', { look: { cast: 'suit' } });
    this.vault = { x: OX + 4.6, z: OZ - d + 1.35 }; this.guardAt = [[3.2, -1], [6.4, 4.2]].map(([x, z]) => [OX + x, OZ + z]);
    this.spot(-2.6, -1.6, 4.2, () => { const s = this.g.state, g = this.g, o = []; if (g.police.stars) return o; if (s.cash > 0) o.push([`Deposit ${fmtMoney(s.cash)}`, () => { g.player.act('give', 0.8); s.bank += s.cash; s.cash = 0; g.audio.cash(); }]); if (s.bank > 0) o.push([`Withdraw ${fmtMoney(Math.min(500, s.bank))}`, () => { const n = Math.min(500, s.bank); s.bank -= n; s.cash += n; g.audio.cash(); }]); return o; });
  }
  hospital() {
    this.size(13, 10, 3.2, { wall: '#dfe8e6', rail: '#8fb5b3', floor: 'tile', tile: 1.6, wide: true, glassDoor: true, lamp: 'panel', light: [0.92, 0.97, 1], windows: [[-4.2, 3], [4.2, 3]] });
    const w = 6.5, d = 5; this.counter(0, -1.4, 3.6, 0.8, '#f0f3f2', '#7fa9a7', 1.05); this.register(-0.8, -1.4, 0, 1.06); for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) { this.chair(s * (w - 0.5), 0.6 + i * 0.75, -s * Math.PI / 2, '#3f6f8c'); } } this.sign('Emergency', 2.6, 0.45, 0, 2.7, -d + 0.03, 0, { bg: '#b8281e' });
    for (const x of [-4.8, -2.5, 2.5, 4.8]) { this.box('metal', 0.9, 0.5, 2, '#b9c0c4', x, 0.1, -d + 1.2); this.box('vc', 0.84, 0.16, 1.94, '#f2f4f3', x, 0.6, -d + 1.2); this.box('vc', 0.86, 0.05, 1.2, '#8fc0c4', x, 0.75, -d + 1.5); this.box('vc', 0.5, 0.12, 0.34, '#fff', x, 0.76, -d + 0.45); this.solid(x, -d + 1.2, 0.9, 2, 0.8); this.box('vc', 0.04, 2, 2.2, '#cfe0df', x + (x > 0 ? -1.15 : 1.15), 0.4, -d + 1.15); this.box('vc', 0.36, 0.3, 0.08, '#20262a', x + 0.3, 1.5, -d + 0.08); this.box('glow', 0.3, 0.2, 0.085, '#3ad28a', x + 0.3, 1.55, -d + 0.085); }
    this.person('civ', 0, -2.2, 0, 'idle', { staff: 1, look: { cast: 'medic', tintShirt: null, tintPants: null } }); this.person('civ', w - 0.55, 1.35, -Math.PI / 2, 'sit'); this.person('civ', -w + 0.55, 2.1, Math.PI / 2, 'sit'); this.person('civ', -3.6, -d + 1.6, -1.3, 'idle', { look: { cast: 'medic', tintShirt: null, tintPants: null } });
    this.spot(0, -0.6, 2, () => this.g.player.health >= 100 ? [] : [['Get patched up ($50)', () => this.buy(50, () => this.g.fade(() => { this.g.player.health = 100; this.g.toast('Good as new.'); }))]]);
  }
  police() {
    this.size(12, 10, 3.3, { wall: '#b9bfc4', rail: '#2f4358', floor: 'tile', tile: 1.8, wide: true, lamp: 'panel', light: [0.95, 0.97, 1], windows: [[-4, 2.4], [4, 2.4]] });
    const d = 5, cop = { cast: 'cop', female: false, tintShirt: null, tintPants: null }; this.counter(0, -1, 5, 0.8, '#d6d9db', '#2f4358', 1.12); this.register(1, -1, 0, 1.13); for (const x of [-4.2, -1.6, 1.6, 4.2]) this.desk(x, -d + 1.6, 0); this.sign('Philadelphia Police', 4, 0.55, 0, 2.75, -d + 0.03, 0, { bg: '#1c2c44' }); for (let i = 0; i < 6; i++) this.box('vc', 0.32, 0.42, 0.02, '#efe9da', -5.5 + (i % 3) * 0.42, 1.3 + (i > 2 ? 0.5 : 0), -d + 0.04);
    for (let i = 0; i < 10; i++) this.cyl('metal', 0.02, 0.02, 2.4, '#4a5058', 5.95 - 1.8 + i * 0.2, 0, 0.9, 6); this.solid(5.05, 0.9, 1.9, 0.1, 2.4); this.box('metal', 1.9, 0.08, 0.08, '#4a5058', 5.05, 2.36, 0.9); this.sofa(-5.4, 2.2, Math.PI / 2, '#3a3f45');
    this.person('civ', 0, -1.85, 0, 'idle', { staff: 1, look: cop }); this.person('civ', -3.4, -d + 2.5, 2.6, 'phone', { look: cop }); this.person('civ', 3, 1.6, -2.2, 'idle');
    this.spot(0, -0.2, 1.7, () => { const h = this.g.police.heat || {}, n = Object.keys(h).length; return n ? [['Pay your fines and clear your heat ($400)', () => this.buy(400, () => { this.g.police.heat = {}; this.g.toast('Your record is clean.'); })]] : []; });
  }
  garage() {
    this.size(13, 11, 4.4, { wall: '#8b8a84', floor: 'concrete', tile: 4, lamp: 'panel', windows: [], bright: 1.2, doorC: '#3b3f45' });
    const w = 6.5, d = 5.5, col = this.r.pick(['#1f2b4a', '#6e1f2b', '#2f4a2c']); // a car up on the lift
    for (const x of [-2.4, 0.4]) { this.box('metal', 0.3, 3, 0.4, '#c8402a', x, 0, -1.2); this.solid(x, -1.2, 0.3, 0.4, 3); } for (const z of [-2.2, -0.2]) this.box('metal', 2.8, 0.1, 0.16, '#777c82', -1, 1.62, z);
    const X = -1, Y = 1.75, Z = -1.2; this.box('metal', 1.75, 0.55, 4.3, col, X, Y + 0.18, Z); this.box('metal', 1.55, 0.5, 2.1, col, X, Y + 0.72, Z - 0.2); this.box('glass', 1.58, 0.36, 1.9, '#1b2533', X, Y + 0.76, Z - 0.2); for (const sx of [-1, 1]) for (const sz of [-1.35, 1.35]) this.B.add('vc', Geo.cyl(0.33, 0.33, 0.2, 18), '#18191b', { pos: [X + sx * 0.82, Y + 0.12, Z + sz], rot: [0, 0, Math.PI / 2] }); this.solid(X, Z, 1.8, 4.3, 3, 1.75);
    this.shelf(w - 0.25, -1, -Math.PI / 2, 4, { c: '#4a4f55' }); this.box('metal', 1.4, 1, 0.55, '#b8281e', 3.4, 0, -d + 0.4); for (let i = 0; i < 4; i++) this.box('metal', 1.3, 0.02, 0.57, '#5a1410', 3.4, 0.2 + i * 0.22, -d + 0.4); this.solid(3.4, -d + 0.4, 1.4, 0.55, 1); for (let i = 0; i < 4; i++) this.B.add('vc', new THREE.TorusGeometry(0.26, 0.1, 8, 18), '#1b1c1e', { pos: [-w + 0.7, 0.12 + i * 0.2, -d + 0.8], rot: [Math.PI / 2, 0, 0] }); this.solid(-w + 0.7, -d + 0.8, 0.7, 0.7, 0.9); this.table(3.4, 2.4, 1.8, 0.8, '#6b5a44', 0.9);
    this.person('civ', 1.6, -1.6, -1.2, 'idle', { staff: 1, look: { cast: 'worker', tintShirt: null, tintPants: null } }); this.sign(this.door.id === 'paint' ? 'Body & Paint' : "Pops' Garage", 3, 0.5, -1, 3.8, -d + 0.03, 0, { bg: '#20232a', fg: '#ffb56b' });
  }
  market() {
    this.size(20, 15, 5, { wall: '#c9b48c', rail: '#6b4428', floor: 'concrete', tile: 4, lamp: 'shade', wide: true, glassDoor: true, windows: [[-6, 3], [6, 3]], bright: 1.3 });
    const r = this.r, S = [["Bassett's Ice Cream", '#2f5a8c'], ['Beiler Donuts', '#a35a2c'], ['Termini Pastry', '#8c2f4a'], ['Iovine Produce', '#3f6b35'], ["DiNic's Roast Pork", '#8c2f26'], ['Pearl Oyster Bar', '#2c6b6e']];
    S.forEach(([n, c], i) => { const x = -6.6 + (i % 3) * 6.6, z = i < 3 ? -5.3 : -0.2; this.counter(x, z, 4.4, 0.8, '#d8d2c4', c); this.box('vc', 4.6, 0.5, 1.6, c, x, 2.7, z - 0.4); this.sign(n, 4.2, 0.42, x, 2.95, z + 0.42, 0, { bg: c }); for (const s of [-1, 1]) this.box('wood', 0.1, 2.7, 0.1, '#4a3323', x + s * 2.2, 0, z + 0.3); for (let k = 0; k < 26; k++) this.ball('vc', 0.07 + r() * 0.03, `hsl(${[0, 28, 45, 95, 12][(i + k) % 5]},${55 + r() * 20 | 0}%,${38 + r() * 20 | 0}%)`, x - 1.9 + (k % 13) * 0.3, 1.08, z - 0.12 + (k > 12 ? 0.22 : 0)); this.person(i % 2 ? 'cook' : 'civ', x + r.range(-1, 1), z - 0.95, 0, 'idle', { staff: 1 }); this.spot(x, z + 0.9, 1.9, i === 4 ? [['Roast pork sandwich ($14)', () => this.food(14, 100, 'steak')]] : [[['Ice cream ($5)', 'Apple fritter ($4)', 'Cannoli ($5)', 'Fresh peach ($2)', '', 'Oyster crackers ($3)'][i], () => this.food([5, 4, 5, 2, 0, 3][i], 30, 'pretzel')]]); });
    for (const [x, z] of [[-5, 3.8], [0, 3.7], [5, 3.8]]) { this.table(x, z, 1, 1); for (const a of [0, 1, 2, 3]) this.chair(x + Math.sin(a * Math.PI / 2) * 0.8, z + Math.cos(a * Math.PI / 2) * 0.8, a * Math.PI / 2 + Math.PI); }
    for (const [x, z, h, a] of [[-6, 2.2, Math.PI, 'idle'], [-2.6, 1.8, 2.6, 'phone'], [1.2, 2, 3.4, 'idle'], [6.2, 1.8, Math.PI, 'idle'], [4.6, -3.2, 3, 'idle'], [-3.6, -3.4, 2.8, 'phone']]) this.person(r() < 0.4 ? 'tourist' : 'civ', x, z, h, a);
  }
  dispose() {
    const g = this.g; g.scene.remove(this.grp); this.grp.traverse((o) => o.geometry?.dispose()); for (const o of this.own) o.dispose?.(); for (const b of this.boxes) colliders.remove(b);
    for (const p of [...g.peds.list]) if (p.pos.z > 2000 && p !== g.player.ped) g.peds.remove(p);
  }
}

// doors that open on a sidewalk, not a back yard
const onStreet = (d) => X_LINES.some((x) => Math.abs(d.x - x) < roadHalf('x', x) + 6) || Z_LINES.some((z) => Math.abs(d.z - z) < roadHalf('z', z) + 6);

// ---------- entering, leaving and what you can do inside ----------
export class Interiors {
  constructor(game) {
    this.g = game; this.room = null; MAT.glassy ||= new THREE.MeshStandardMaterial({ color: '#dfeef2', transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false });
    const doors = this.doors = facadeDoors(game.city.facades), poi = [];
    // named places: use the real facade door closest to the sign, or fit one to the wall
    const place = (id, kind, x, z, dz, name, own) => {
      let wz = z; for (let k = 0; k < 60; k++) { wz += dz * 0.25; if (colliders.query(x, wz, 0.1).some((b) => b.kind === 'bldg' && x > b.x0 && x < b.x1 && wz > b.z0 && wz < b.z1)) break; } wz -= dz * 0.125;
      const near = own ? null : doors.filter((d) => !d.id && Math.abs(d.nz + dz) < 0.1 && Math.abs(d.z - (wz - dz * 0.95)) < 1.5 && Math.abs(d.x - x) < 9).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
      const d = near || { x, z: wz - dz * 0.95, nx: 0, nz: -dz, wx: x, wz, seed: id.length * 97 + 5 }; if (!near) { doors.push(d); this.fit(d); } Object.assign(d, { id, kind, name: name || NAMES[kind], poi: true }); poi.push(d); return d;
    };
    const D = (k) => POI[k].door || POI[k].spawn;
    place('safeDez', 'home', D('safeDez').x, D('safeDez').z, 1, "Dez's rowhouse"); place('safeGina', 'loft', D('safeGina').x, D('safeGina').z, -1, "Gina's loft"); place('clothes', 'clothes', D('clothes').x, D('clothes').z, -1); place('guns', 'guns', D('guns').x, D('guns').z, 1);
    place('cornerStore', 'store', D('cornerStore').x, D('cornerStore').z, 1); place('hospital', 'hospital', D('hospital').x, D('hospital').z, -1, null, true); place('precinct', 'police', D('precinct').x, D('precinct').z, -1, null, true); { const rc = blockRect(-150, 150); place('bank', 'bank', -150, rc.z0 + 2, 1, null, true); }
    place('paint', 'garage', POI.paint.x + 8, blockRect(550, -450).z0 + 44, -1, 'Fishtown Body & Paint', true); place('chopShop', 'garage', POI.chopShop.x + 9, blockRect(650, 750).z0 + 24, 1, "Pops' garage", true); { const rc = blockRect(150, -50); place('reading', 'market', 150, rc.z1 + 3, -1, null, true); }
    this.poi = poi; this.byId = Object.fromEntries(poi.map((d) => [d.id, d])); this.hash = new SpatialHash(20); for (const d of doors) this.hash.insert(d, d.x, d.z); this.tmp = [];
    if (this.fitted) { game.scene.add(this.fitted.build({ ...MAT, glow: glowMat() }, { shadows: false })); this.fitted = null; }
  }
  // Turn the closest ordinary door near a spot into a place of its own, with a sign over it. build(room) furnishes it: call
  // room.size(...) first, then the furniture, person() and spot() helpers above. Returns the door ({ x, z, id, name }) or null.
  claim(id, name, x, z, build, { r = 90, sign = {} } = {}) {
    const d = this.doors.filter((q) => !q.id && onStreet(q) && Math.hypot(q.x - x, q.z - z) < r).map((q) => [q, Math.hypot(q.x - x, q.z - z) + (q.name ? 60 : 0)]).sort((a, b) => a[1] - b[1])[0]?.[0]; if (!d) return null; // rather a plain door than one under another shop's sign
    Object.assign(d, { id, kind: id, name, poi: true, build }); this.poi.push(d); this.byId[id] = d;
    if (!sign) return d; // sign: null for somebody's home
    const m = textPlane(name, 2.6, 0.5, sign); m.geometry.rotateY(Math.atan2(d.nx, d.nz)); m.geometry.translate(d.wx + d.nx * 0.14, 2.85, d.wz + d.nz * 0.14); m.updateMatrixWorld(true); m.userData.still = true; this.g.scene.add(drawWithin(m, 90)); return d;
  }
  // a door for buildings whose facade doesn't draw one
  fit(d) {
    const B = (this.fitted ||= new Builder()), s = -Math.sign(d.nz), z = d.wz, x = d.wx; B.box('metal', 2.5, 2.75, 0.12, '#2a2c30', x, 1.37, z - s * 0.04); B.box('metal', 2.9, 0.16, 0.9, '#2a2c30', x, 2.9, z - s * 0.42);
    for (const q of [-0.6, 0.6]) { B.box('glow', 1.02, 2.2, 0.03, '#8a6a42', x + q, 1.24, z - s * 0.11); B.box('gold', 0.04, 0.6, 0.06, '#d9b56a', x + q - Math.sign(q) * 0.42, 1.15, z - s * 0.15); }
  }
  near(x, z, r) { let best = null, bd = r; for (const d of this.hash.query(x, z, r, this.tmp)) { const q = Math.hypot(d.x - x, d.z - z) - (d.poi ? 0.4 : 0); if (q < bd) { bd = q; best = d; } } return best; }
  exitPoint() { return this.room.exit; }
  // outside: offer the door in front of you. Returns true when the prompt is taken.
  offer() {
    const g = this.g, P = g.player; if (P.vehicle || P.gesture?.lock || g._fade) return false; const d = this.near(P.pos.x, P.pos.z, 1.5); if (!d) return false;
    if (!g.missions.active && g.missions.available().some((m) => Math.hypot(m.x - P.pos.x, m.z - P.pos.z) < 3.2)) return false;
    if (g.police.stars) { g.hud.prompt('Lose the cops before you go inside'); return true; }
    if (d.id === 'safeGina' && !P.ginaUnlocked && !g.missions.active) { g.hud.prompt('Nobody home'); return true; }
    g.hud.prompt(`<kbd>E</kbd>${d.poi ? 'Enter ' + d.name : 'Go inside'}`); if (g.input.hit('KeyE')) { g.input.pressed.delete('KeyE'); this.enter(d); } return true;
  }
  enter(d) { const g = this.g; if (this.room || g._fade) return; g.audio.board?.(0.5, d.x, d.z); g.fade(() => this.build(d)); }
  build(d) {
    const g = this.g, P = g.player; if (this.room) this.clear(); const r = this.room = new Room(g, d, d.kind); g.inside = { door: { x: d.x, z: d.z }, name: r.name, kind: d.kind, id: d.id };
    P.ped.setPos(r.exit.x, r.exit.z - 1.5, Math.PI); if (P.vel) P.vel.x = P.vel.z = 0; g.camRig.yaw = 0.25; g.camRig.pitch = 0.2; g.camRig.eye = undefined; g.camRig.dist = 2.4;
    g.city.roomLights = r.lights; g.city._poolT = 0; this.far = g.camera.far; g.camera.far = 80; g.camera.updateProjectionMatrix(); g.interact.dialogPed = null; g.hud.dialog(null); g.hud.district?.(r.name);
    if (P.following && P.other) { const o = P.leads[P.other()].ped; if (Math.hypot(o.pos.x - d.x, o.pos.z - d.z) < 25) o.setPos(r.exit.x + 0.9, r.exit.z - 1.1, Math.PI); }
  }
  leave() { const g = this.g; if (!this.room || g._fade) return; g.fade(() => { const d = this.room.door; this.clear(); const P = g.player; P.ped.setPos(d.x + d.nx * 0.4, d.z + d.nz * 0.4, Math.atan2(d.nx, d.nz)); g.camRig.yaw = Math.atan2(-d.nx, -d.nz); g.camRig.eye = undefined; if (P.vel) P.vel.x = P.vel.z = 0; const o = P.leads[P.other()].ped; if (o.pos.z > 2000) o.setPos(d.x + d.nx * 1.2 + 0.8, d.z + d.nz * 1.2, 0); }); }
  // tear the room down (also used when you die or get moved while inside)
  clear() { const g = this.g; if (!this.room) return; this.room.dispose(); this.room = null; g.inside = null; g.city.roomLights = null; g.city._poolT = 0; g.camera.far = this.far; g.camera.updateProjectionMatrix(); g.env._envTimer = 0; g.interact.dialogPed = null; }
  update() {
    const g = this.g, P = g.player, r = this.room, pos = P.pos; if (P.gesture?.anim === 'eat') return true;
    if (Math.hypot(pos.x - r.exit.x, pos.z - r.exit.z) < 1.05) { g.hud.prompt('<kbd>E</kbd>Go outside'); if (g.input.hit('KeyE')) { g.input.pressed.delete('KeyE'); this.leave(); } return true; }
    let best = null, bd = 9; for (const s of r.spots) { const d = Math.hypot(pos.x - s.x, pos.z - s.z); if (d < s.r && d < bd) { const o = s.opts(); if (o.length) { best = o; bd = d; } } }
    if (!best || g.missions.active && !g.missions.active.m.allowShops && g.police.stars) return false;
    g.interact.numbers = best.length > 1; g.hud.prompt(best.map((o, k) => `<kbd>${k ? k + 1 : 'E'}</kbd>${o[0]}`).join('  ')); if (g.input.hit('KeyE')) { g.input.pressed.delete('KeyE'); best[0][1](); } else for (let k = 1; k < best.length; k++) if (g.input.hit('Digit' + (k + 1))) best[k][1]();
    return true;
  }
}
