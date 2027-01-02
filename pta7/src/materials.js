// Shared materials, including the world-space facade and ground shaders.
import * as THREE from 'three';
import { makeFacadeAtlas, makeGlow } from './textures.js';
import { X_LINES, Z_LINES, BOUNDS, JOG } from './map.js';
import { shopAtlas, SHOP_GLSL } from './shops.js';
import { LITE, matte, liteGround, liteFacade } from './lite.js';
import { noiseGlsl, grime, planks, waterlineCaustics } from './shading.js';

export const U = { uNight: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 } }; // shared uniforms

// Photo / procedural PBR atlases live in assets/tex. They are fetched as blobs (the page CSP only allows blob/data images).
const TEX = 'assets/tex/';
const pending = [];
export function loadTex(file, { srgb = true, aniso = 8, repeat = false } = {}) {
  const t = new THREE.Texture();
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  pending.push(fetch(TEX + file).then((r) => { if (!r.ok) throw new Error('missing ' + file); return r.blob(); })
    .then((b) => new Promise((res, rej) => { const img = new Image(); img.onload = () => { t.image = img; t.needsUpdate = true; res(); }; img.onerror = rej; img.src = URL.createObjectURL(b); }))
    .catch((e) => console.warn('texture', file, e)));
  return t;
}
export const texturesReady = () => Promise.all(pending);

let atlas, glowTex, leafTex, T = {};
export function initTextures() {
  atlas = makeFacadeAtlas(); glowTex = makeGlow();
  T.wallC = loadTex(LITE.on ? 'wall_col_half.webp' : 'wall_col.webp'); T.wallN = LITE.on ? null : loadTex('wall_nrm.webp', { srgb: false });
  T.groundC = loadTex(LITE.on ? 'ground_col_half.webp' : 'ground_col.webp', { aniso: 16 }); T.groundN = LITE.on ? null : loadTex('ground_nrm.webp', { srgb: false, aniso: 16 });
  T.waterN = loadTex('waternormals.jpg', { srgb: false, repeat: true });
  leafTex = leafSpray();
  return { atlas, glowTex, leafTex };
}
export const getGlow = () => glowTex;
export const getLeaf = () => leafTex;
// A ragged spray of leaves on a few twigs, drawn once at start. Under half of it is covered, so crowns stay airy from afar.
function leafSpray() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgba(62,84,38,0)'; g.fillRect(0, 0, S, S); g.lineCap = 'round';
  const leaf = (x, y, a, l) => { const h = 78 + r() * 26, sat = 30 + r() * 18, li = 21 + r() * 17; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `hsl(${h},${sat}%,${li}%)`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.35, -l * 0.36, l, 0); g.quadraticCurveTo(l * 0.35, l * 0.36, 0, 0); g.fill(); g.strokeStyle = `hsl(${h},${sat}%,${li + 9}%)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(2, 0); g.lineTo(l * 0.9, 0); g.stroke(); g.restore(); };
  for (let t = 0; t < 11; t++) { let a = t / 11 * 6.283 + (r() - 0.5) * 0.5, x = S / 2 + Math.cos(a) * 14, y = S / 2 + Math.sin(a) * 14; const n = 7 + Math.floor(r() * 6), pts = [[x, y, a]]; for (let i = 0; i < n; i++) { a += (r() - 0.5) * 0.55; x += Math.cos(a) * 22; y += Math.sin(a) * 22; if (x < 34 || y < 34 || x > S - 34 || y > S - 34) break; pts.push([x, y, a]); }
    g.strokeStyle = 'rgb(66,54,38)'; g.lineWidth = 3; g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.stroke(); for (const [px, py, pa] of pts) for (let k = 0; k < 3; k++) leaf(px, py, pa + (k - 1) * (0.75 + r() * 0.5) + (r() - 0.5) * 0.4, 26 + r() * 17); }
  const d = g.getImageData(0, 0, S, S), p = d.data; for (let i = 0; i < p.length; i += 4) if (p[i + 3] < 8) { p[i] = 62; p[i + 1] = 84; p[i + 2] = 38; p[i + 3] = 0; } g.putImageData(d, 0, 0);
  const x = new THREE.DataTexture(p, S, S); x.colorSpace = THREE.SRGBColorSpace; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; x.anisotropy = 4; x.needsUpdate = true; return x;
}
export const getTex = () => T;

// ---------------- Facade material (instanced boxes, axis aligned) ----------------
// Real brick / limestone / stucco textures in world meters with normal maps, procedural windows (frames, sills,
// lintels, shutters, blinds) and interior-mapped rooms behind the glass that light up at night.
export function facadeMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uAtlas: { value: atlas.map }, uEmi: { value: atlas.emi }, uWallC: { value: T.wallC }, uWallN: { value: T.wallN }, uNight: U.uNight, uRain: U.uRain, uShops: { value: shopAtlas() } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying float vBays; attribute float aStyle; attribute vec3 aTint; attribute float aSeed;
        varying vec2 vFUv; varying vec2 vWM; varying vec3 vCell; varying float vStyle; varying float vSeed; varying float vRoof; varying vec3 vTint;
        varying vec3 vWT; varying vec3 vWN; varying vec3 vWP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        float floors = max(1.0, floor(sc.y / 3.7 + 0.5));
        float along; float w;
        if (abs(normal.x) > 0.5) { along = (normal.x > 0.0 ? 0.5 - position.z : position.z + 0.5); w = sc.z; vWT = vec3(0.0, 0.0, normal.x > 0.0 ? -1.0 : 1.0); }
        else { along = (normal.z > 0.0 ? position.x + 0.5 : 0.5 - position.x); w = sc.x; vWT = vec3(normal.z > 0.0 ? 1.0 : -1.0, 0.0, 0.0); }
        int sti = int(aStyle + 0.5);
        float bwT = sti == 2 ? 1.6 : sti == 1 ? 3.0 : sti == 3 ? 4.4 : sti == 6 ? 2.0 : sti == 7 ? 4.6 : 2.6;
        float bays = max(1.0, floor(w / bwT + 0.5));
        vBays = bays; vFUv = vec2(along * bays, (position.y + 0.5) * floors);
        vWM = vec2(along * w, (position.y + 0.5) * sc.y);
        vCell = vec3(w / bays, sc.y / floors, sc.y);
        vRoof = step(0.5, normal.y) + step(0.5, -normal.y);
        vStyle = aStyle; vSeed = aSeed; vTint = aTint; vWN = normal;
        vWP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uAtlas; uniform sampler2D uEmi; uniform sampler2D uWallC; uniform sampler2D uWallN; uniform float uNight; uniform float uRain;
        varying vec2 vFUv; varying vec2 vWM; varying vec3 vCell; varying float vStyle; varying float vSeed; varying float vRoof; varying vec3 vTint;
        varying vec3 vWT; varying vec3 vWN; varying vec3 vWP;
        float sd;
        // sin-free hash; the seed is rounded so interpolation noise in the varying can't flicker per pixel
        float hh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float rnd(vec2 c){ return hh(c + sd * vec2(0.731, 0.317)); }
        float boxm(vec2 p, vec2 c, vec2 h, float aa){ vec2 d = abs(p - c) - h; return 1.0 - smoothstep(-aa, aa, max(d.x, d.y)); }
        vec2 wallUv(float id, vec2 m, float scale){ vec2 f = fract(m / scale); vec2 t = vec2(mod(id, 2.0), floor(id / 2.0));
          return vec2((t.x + clamp(f.x, 0.003, 0.997)) * 0.5, (1.0 - t.y + clamp(f.y, 0.003, 0.997)) * 0.5); }
        vec3 pastel(float k){ float i = floor(k * 6.0); return i < 1.0 ? vec3(1.0, 0.93, 0.78) : i < 2.0 ? vec3(0.78, 0.86, 0.95) : i < 3.0 ? vec3(0.86, 0.93, 0.82) : i < 4.0 ? vec3(0.98, 0.84, 0.8) : i < 5.0 ? vec3(0.97, 0.95, 0.9) : vec3(0.95, 0.88, 0.7); }
        // interior mapping: ray-box against a room behind the glass (p in meters inside the opening, d in tangent space)
        vec3 room(vec2 p, vec2 size, float depth, vec3 d, vec2 cell, float shop){
          d.z = min(d.z, -0.04);
          float tx = ((d.x > 0.0 ? size.x : 0.0) - p.x) / d.x;
          float ty = ((d.y > 0.0 ? size.y : 0.0) - p.y) / d.y;
          float tz = -depth / d.z;
          float t = min(min(tx, ty), tz);
          vec3 h = vec3(p, 0.0) + d * t;
          float r1 = rnd(cell + 11.3), r2 = rnd(cell + 23.7);
          vec3 wc = mix(vec3(0.78, 0.7, 0.58), vec3(0.62, 0.68, 0.72), r1) * (0.75 + 0.3 * r2);
          if (shop > 0.5) wc = mix(vec3(0.9, 0.85, 0.75), vec3(0.6, 0.4, 0.3), r2);
          vec3 c;
          if (t == tz) {
            c = wc;
            float art = boxm(h.xy, vec2(size.x * (0.35 + 0.3 * r2), size.y * 0.58), vec2(0.32, 0.24), 0.02) * step(0.45, r1);
            c = mix(c, vec3(0.5 + 0.5 * r2, 0.35, 0.6 - 0.4 * r1), art);
            if (shop > 0.5) c = mix(c, vec3(0.25, 0.18, 0.12), step(h.y, 1.6) * step(0.3, fract(h.x * 0.9)) * 0.8); // shelves
          } else if (t == tx) c = wc * 0.78;
          else if (d.y < 0.0) c = mix(vec3(0.3, 0.19, 0.11), vec3(0.42, 0.4, 0.38), r2);
          else c = vec3(0.9, 0.9, 0.88);
          return c * (1.0 - 0.6 * clamp(-h.z / depth, 0.0, 1.0));
        }
        vec3 gAlb; float gRough; float gMetal; vec3 gTN; vec3 gEmi; vec3 gT; vec3 gB;
        ${noiseGlsl(s)}
        ${SHOP_GLSL}
        void facade(){
          sd = floor(vSeed + 0.5);
          int st = int(vStyle + 0.5);
          vec2 m = vWM; vec2 dmx = dFdx(m), dmy = dFdy(m);
          vec2 rdx = dFdx(vWP.xz), rdy = dFdy(vWP.xz);
          float px = max(length(vec2(dmx.x, dmy.x)), length(vec2(dmx.y, dmy.y)));
          float aa = px * 0.8 + 0.003;
          float detail = 1.0 - smoothstep(0.1, 0.4, px);
          gT = vWT; gB = vec3(0.0, 1.0, 0.0); gTN = vec3(0.0, 0.0, 1.0); gEmi = vec3(0.0); gMetal = 0.0; gRough = 0.88;
          if (vRoof > 0.5) {
            vec2 ru = wallUv(3.0, vWP.xz, 9.0);
            gAlb = textureGrad(uWallC, ru, rdx / 18.0, rdy / 18.0).rgb * (0.75 + 0.5 * rnd(vec2(3.0)));
            gT = vec3(1.0, 0.0, 0.0); gB = vec3(0.0, 0.0, -1.0); gRough = 0.95 - uRain * 0.5; return;
          }
          if (st == 7) { // mosaic walls keep the hand-made atlas
            vec2 cell = floor(vFUv); vec2 f = clamp(fract(vFUv), 0.006, 0.994); float row = cell.y < 0.5 ? 1.0 : 0.0;
            vec2 auv = vec2((7.0 + f.x) / 8.0, (1.0 - row) * 0.5 + f.y * 0.5);
            vec2 gx = dFdx(vFUv) * vec2(1.0/8.0, 0.5), gy = dFdy(vFUv) * vec2(1.0/8.0, 0.5);
            gAlb = textureGrad(uAtlas, auv, gx, gy).rgb * vTint; gAlb = mix(vec3(dot(gAlb, vec3(0.3, 0.55, 0.15))), gAlb, 0.7) * 0.72; float wm = textureGrad(uEmi, auv, gx, gy).r;
            gRough = mix(0.6, 0.2, wm); gEmi = vec3(1.0, 0.75, 0.45) * wm * uNight * step(rnd(cell), 0.5); return;
          }
          // ---- wall surface ----
          float wid = (st == 1 || st == 6) ? 1.0 : (st == 5 ? 2.0 : 0.0);
          float wsc = wid == 0.0 ? 2.25 : 3.0;
          vec2 wuv = wallUv(wid, m + vec2(sd * 1.37, 0.0), wsc);
          vec2 gx = dmx / wsc * 0.5, gy = dmy / wsc * 0.5;
          vec3 wall = textureGrad(uWallC, wuv, gx, gy).rgb * vTint;
          vec3 wn = textureGrad(uWallN, wuv, gx, gy).rgb * 2.0 - 1.0; wn.xy *= 1.4;
          if (st == 3) wall *= vec3(0.62, 0.52, 0.48);
          else if (st == 4) wall *= vec3(0.95, 0.86, 0.82);
          else if (st == 5) wall *= pastel(rnd(vec2(5.0, 1.0)));
          else if (st == 6) wall *= vec3(0.96, 0.9, 0.8);
          else if (st == 2) { wall = vec3(0.16, 0.18, 0.2) * vTint; wn = vec3(0.0, 0.0, 1.0); }
          float bw = vCell.x, fh = vCell.y, H = vCell.z;
          float bay = floor(m.x / bw), fl = floor(m.y / fh);
          vec2 l = vec2(m.x - (bay + 0.5) * bw, m.y - fl * fh);
          vec2 cid = vec2(bay, fl);
          vec3 alb = wall; vec3 tn = wn; float rough = 0.9; float metal = 0.0; vec3 emi = vec3(0.0);
          // window layout by style
          vec2 wsz = vec2(1.0, 1.75); float sill = 0.9; vec3 frameC = vec3(0.92, 0.9, 0.85); float ft = 0.07; vec2 panes = vec2(2.0, 2.0);
          float lintel = 0.0; vec3 lintelC = vec3(0.86, 0.82, 0.74); float shutter = 0.0; float depth = 4.0; float shop = 0.0; float door = 0.0; float garage = 0.0;
          if (st == 0) { lintel = 0.22; }
          else if (st == 4) { wsz = vec2(0.95, 1.85); sill = 0.85; ft = 0.06; panes = vec2(3.0, 4.0); lintel = 0.2; shutter = 0.42; }
          else if (st == 5) { wsz = vec2(1.05, 1.6); sill = 0.95; frameC = vec3(0.96); ft = 0.08; panes = vec2(1.0, 2.0); }
          else if (st == 1) { wsz = vec2(1.3, 2.1); sill = 0.8; frameC = vec3(0.15, 0.13, 0.11); ft = 0.06; panes = vec2(2.0, 3.0); }
          else if (st == 6) { wsz = vec2(bw - 0.6, fh - 1.0); sill = 0.65; frameC = vec3(0.2, 0.2, 0.22); ft = 0.05; panes = vec2(2.0, 1.0); }
          else if (st == 3) { wsz = vec2(min(3.2, bw - 1.0), 2.3); sill = 0.8; frameC = vec3(0.12, 0.13, 0.13); ft = 0.05; panes = vec2(4.0, 4.0); lintel = 0.28; lintelC = wall * 0.8; }
          if (fl < 0.5 && !(sd >= 200.0)) { // landmarks (places.js) have no shops
            if (st == 1 || st == 5 || st == 6) {
              shop = 1.0; depth = 7.0;
              if (mod(bay + sd, 3.0) < 0.5 && bw > 2.0) { door = 1.0; wsz = vec2(1.15, 2.35); sill = 0.08; }
              else { wsz = vec2(bw - 0.45, 2.45); sill = 0.5; }
              frameC = mix(vec3(0.06, 0.16, 0.1), vec3(0.28, 0.05, 0.05), step(0.5, rnd(vec2(9.0, 1.0)))) * (0.6 + 0.8 * rnd(vec2(9.0, 2.0)));
              panes = vec2(1.0, 1.0); ft = 0.09; lintel = 0.0; shutter = 0.0;
            } else if (st == 0 || st == 4 || st == 5) {
              if (mod(bay + sd, 2.0) < 0.5) { door = 1.0; wsz = vec2(1.0, 2.25); sill = 0.4; panes = vec2(1.0, 1.0); }
            } else if (st == 3) { garage = 1.0; wsz = vec2(min(3.6, bw - 0.6), 3.0); sill = 0.0; lintel = 0.3; }
          }
          vec2 wc = vec2(0.0, sill + wsz.y * 0.5), wh = wsz * 0.5;
          float opening = boxm(l, wc, wh, aa);
          float inner = boxm(l, wc, wh - ft, aa);
          // panes (mullions)
          vec2 pl = (l - (wc - wh + ft)) / max(wsz - 2.0 * ft, vec2(0.01)) * panes;
          vec2 pf = abs(fract(pl) - 0.5) * 2.0;
          vec2 mw = 0.035 * panes / max(wsz - 2.0 * ft, vec2(0.01)) * 2.0;
          float mull = max(1.0 - step(pf.x, 1.0 - mw.x), 1.0 - step(pf.y, 1.0 - mw.y)) * step(1.5, panes.x * panes.y);
          float glass = inner * (1.0 - mull);
          // sill, lintel, shutters, plinth, cornice and string courses
          float sillM = boxm(l, vec2(0.0, sill - 0.06), vec2(wh.x + 0.1, 0.06), aa) * step(0.3, sill);
          float linM = lintel > 0.0 ? boxm(l, vec2(0.0, sill + wsz.y + lintel * 0.5), vec2(wh.x + 0.12, lintel * 0.5), aa) : 0.0;
          float shM = shutter > 0.0 ? boxm(vec2(abs(l.x), l.y), vec2(wh.x + 0.04 + shutter * 0.5, wc.y), vec2(shutter * 0.5, wh.y), aa) : 0.0;
          float plinth = 1.0 - smoothstep(0.45 - aa, 0.45 + aa, m.y);
          float cornice = st == 2 ? 0.0 : smoothstep(H - 0.55 - aa, H - 0.55 + aa, m.y);
          float course = (st == 1 || st == 6) && fl > 0.5 ? boxm(vec2(0.0, l.y), vec2(0.0, 0.1), vec2(1.0, 0.1), aa) * step(3.6, m.y) : 0.0;
          if (st == 2) {
            // curtain wall: glass everywhere except mullions and spandrel bands
            float mx = 1.0 - smoothstep(0.05 - aa, 0.05 + aa, abs(abs(l.x) - bw * 0.5));
            float spand = 1.0 - smoothstep(0.85 - aa, 0.85 + aa, l.y);
            float tr = 1.0 - smoothstep(0.04 - aa, 0.04 + aa, abs(l.y - 0.85));
            float gl = (1.0 - max(mx, max(spand, tr)));
            vec3 tint = vec3(0.32, 0.45, 0.6) * vTint;
            alb = mix(mix(vec3(0.55, 0.58, 0.6), tint * 0.6, spand * (1.0 - mx)), tint, gl);
            metal = mix(0.6, 0.92, gl); rough = mix(0.35, 0.05, gl); tn = vec3(0.0, 0.0, 1.0);
            // office interiors faintly visible, lit at night
            float lit = step(rnd(cid), 0.3 + 0.35 * uNight);
            vec3 Vw = normalize(vWP - cameraPosition);
            vec3 d = vec3(dot(Vw, vWT), Vw.y, dot(Vw, vWN));
            vec3 rm = room(vec2(l.x + bw * 0.5, l.y), vec2(bw, fh), 5.0, d, cid, 0.0);
            emi = rm * gl * mix(0.02, mix(0.02, 0.6, lit), uNight) * vec3(1.0, 0.93, 0.8) * detail;
            emi += vec3(0.85, 0.9, 1.0) * gl * lit * uNight * 0.12 * (1.0 - detail);
            if (fl < 0.5) { alb = mix(alb, vec3(0.3, 0.32, 0.34), 1.0 - gl); }
          } else {
            vec3 Vw = normalize(vWP - cameraPosition);
            vec3 d = vec3(dot(Vw, vWT), Vw.y, dot(Vw, vWN));
            vec2 pin = l - (wc - wh + ft);
            vec3 rm = room(pin, wsz - 2.0 * ft, depth, d, cid, shop);
            // blinds / curtains from the top on some windows
            float bl = step(0.45, rnd(cid + 3.1)) * (0.15 + 0.55 * rnd(cid + 5.3)) * (1.0 - shop) * (1.0 - door);
            float blind = step(1.0 - bl, pin.y / (wsz.y - 2.0 * ft));
            vec3 blindC = mix(vec3(0.85, 0.8, 0.68), vec3(0.6, 0.18, 0.12), step(0.8, rnd(cid + 8.0)));
            blindC *= 0.85 + 0.15 * step(0.5, fract(pin.y * 14.0));
            float topShade = mix(0.45, 1.0, smoothstep(0.0, 0.22, (sill + wsz.y - ft) - l.y)) * mix(0.7, 1.0, smoothstep(0.0, 0.12, pin.x));
            float lit = step(rnd(cid), mix(0.3, 0.85, shop));
            float roomLight = mix(mix(0.05, 0.09, shop), mix(0.015, mix(0.5, 0.72, shop), lit), uNight); // tuned for ACES (keeps interiors from clipping to flat cream)
            vec3 warm = mix(vec3(1.0, 0.78, 0.52), vec3(1.0, 0.9, 0.72), rnd(cid + 1.7));
            vec3 inside = mix(rm * warm * roomLight * topShade, blindC * (mix(0.12, 0.25, uNight * lit) + uNight * lit * 0.5) * warm, blind);
            if (shop > 0.5) { // window displays: stock on three shelves, so lit shops never read as blank panels
              vec2 gq = vec2(pin.x / 0.3, l.y / 0.62); vec2 gi = floor(gq), gf = fract(gq); float gr1 = rnd(gi + cid * 3.1 + 20.0), gr2 = rnd(gi + cid * 1.7 + 40.0);
              float item = step(shopIdx(bay), 17.5) * smoothstep(0.42, 0.42 - aa * 4.0, abs(gf.x - 0.5) * (1.0 + 0.8 * gr1)) * step(0.06, gf.y) * step(gf.y, 0.3 + 0.55 * gr2) * step(0.22, gr1) * step(gi.y, 3.0);
              float shelf = step(shopIdx(bay), 17.5) * step(gf.y, 0.06) * step(gi.y, 4.0);
              float lamp = step(17.5, shopIdx(bay)) * step(shopIdx(bay), 33.5) * (1.0 - blind); float lx = abs(fract(pin.x / 1.1) - 0.5) * 1.1; inside = mix(inside, vec3(1.0, 0.72, 0.36) * (0.22 + 0.9 * uNight), lamp * smoothstep(0.13, 0.1, length(vec2(lx, (l.y - 2.25) * 1.3)))); inside *= 1.0 - 0.7 * lamp * max(step(lx, 0.012) * step(2.3, l.y), step(l.y, 1.25) * step(0.18, fract(pin.x / 1.1)) * step(fract(pin.x / 1.1), 0.82));
              vec3 ic = mix(vec3(0.75, 0.2, 0.15), mix(vec3(0.15, 0.35, 0.6), vec3(0.85, 0.7, 0.35), step(0.5, gr2)), step(0.4, gr1)) * (0.6 + 0.6 * gr2);
              inside = mix(inside, ic * roomLight * 1.1, item * (1.0 - blind)); inside *= 1.0 - 0.6 * shelf * (1.0 - blind);
            }
            vec3 glassAlb = mix(vec3(0.07, 0.08, 0.09), blindC * 0.5, blind);
            // doors and garage doors replace the glass
            if (door > 0.5 && shop < 0.5) {
              vec3 dc = rnd(vec2(4.0, 2.0)) < 0.25 ? vec3(0.45, 0.06, 0.05) : rnd(vec2(4.0, 3.0)) < 0.35 ? vec3(0.05, 0.2, 0.12) : vec3(0.06, 0.05, 0.05);
              float transom = step(wsz.y - ft - 0.45, pin.y);
              float panel = boxm(vec2(abs(pin.x - (wsz.x - 2.0 * ft) * 0.5), pin.y), vec2(0.2, 0.55), vec2(0.13, 0.35), aa) + boxm(vec2(abs(pin.x - (wsz.x - 2.0 * ft) * 0.5), pin.y), vec2(0.2, 1.3), vec2(0.13, 0.3), aa);
              glassAlb = mix(dc * (1.0 - 0.25 * panel), glassAlb, transom); inside *= transom;
            }
            if (garage > 0.5) { glassAlb = mix(vec3(0.16, 0.17, 0.17), vec3(0.24, 0.15, 0.1), smoothstep(0.3, 0.8, rnd(floor(l * 3.0)))) * (0.75 + 0.25 * step(0.5, fract(l.y * 5.0))); inside = vec3(0.0); }
            float isGlass = glass * (1.0 - step(0.5, garage)) * (door > 0.5 && shop < 0.5 ? step(wsz.y - ft - 0.45, pin.y) : 1.0);
            // daytime panes mirror the sky and the street; the room shows through where the reflection is dark
            glassAlb = mix(glassAlb, vec3(0.34, 0.39, 0.44) * (0.85 + 0.3 * rnd(cid + 9.0)), isGlass * (1.0 - blind) * (1.0 - 0.75 * uNight) * (shop > 0.5 ? 0.45 : 1.0));
            // compose
            alb = mix(alb, frameC, opening * (1.0 - glass));
            alb = mix(alb, glassAlb, glass);
            emi = inside * glass * (1.0 - step(0.5, garage));
            rough = mix(rough, 0.55, opening * (1.0 - glass)); rough = mix(rough, mix(0.06, 0.7, blind), isGlass); rough = mix(rough, 0.5, garage * glass);
            metal = mix(0.0, mix(0.75, 0.0, blind), isGlass);
            tn = mix(tn, vec3(0.0, 0.0, 1.0), opening);
            vec3 stoneC = vec3(0.86, 0.82, 0.74);
            alb = mix(alb, stoneC, sillM); tn = mix(tn, normalize(vec3(0.0, 0.6, 0.8)), sillM * step(sill - 0.06, l.y));
            alb = mix(alb, lintelC, linM); tn = mix(tn, normalize(vec3(0.0, -0.3, 0.95)), linM * (1.0 - step(sill + wsz.y + lintel * 0.5, l.y)));
            vec3 shC = vec3(0.08, 0.2, 0.13) * (0.8 + 0.2 * step(0.5, fract(l.y * 12.0)));
            alb = mix(alb, shC, shM); tn = mix(tn, vec3(0.0, 0.0, 1.0), shM);
            // storefront sign band with lettering
            if (m.y < 3.7 && sd < 200.0 && (st == 1 || st == 5 || st == 6)) { // measured from the street: on low buildings the sign runs up past the first floor line
              float band = boxm(vec2(l.x, m.y), vec2(0.0, 3.25), vec2(bw * 0.5 + 0.02, 0.32), aa) * (1.0 - opening);
              vec3 sg = shopSign(bay, bw, m.x, (m.y - 2.93) / 0.64, dmx, dmy);
              alb = mix(alb, sg * 0.85, band); emi += sg * sg * band * uNight * 0.55; rough = mix(rough, 0.55, band);
              tn = mix(tn, vec3(0.0, 0.0, 1.0), band);
            }
          }
          // stone string courses, granite plinth and a molded cornice band
          alb = mix(alb, vec3(0.82, 0.77, 0.68), course); tn = mix(tn, normalize(vec3(0.0, 0.45, 0.9)), course);
          alb = mix(alb, vec3(0.2, 0.19, 0.18), plinth * (1.0 - opening)); rough = mix(rough, 0.6, plinth);
          vec3 corC = st == 0 || st == 4 ? vec3(0.88, 0.85, 0.78) : st == 3 ? wall * 0.7 : vec3(0.78, 0.72, 0.62);
          alb = mix(alb, corC, cornice); tn = mix(tn, normalize(vec3(0.0, mix(-0.7, 0.5, step(H - 0.25, m.y)), 0.7)), cornice);
          // far away: fade fine detail to its average so windows don't shimmer
          if (st != 2) {
            float cov = clamp(wsz.x * wsz.y / (bw * fh), 0.0, 0.9);
            vec3 avg = mix(wall, vec3(0.06, 0.065, 0.07), cov * 0.85);
            alb = mix(avg, alb, detail); tn = mix(vec3(0.0, 0.0, 1.0), tn, detail);
            float litAvg = uNight * cov * (0.35 + 0.3 * step(0.5, shop)) * 0.55;
            emi = mix(vec3(1.0, 0.78, 0.5) * litAvg * step(rnd(cid), 0.6), emi, detail);
          }
          // 01 procedural noise: broad FBM tint, rain-runoff streaks, street-level dirt; 03 roughness breakup
          {
            float nb = fbm3(m * vec2(0.16, 0.22) + sd * 3.7);
            float streak = fbm3(vec2(m.x * 2.4 + sd, m.y * 0.11));
            float base = 1.0 - metal;
            alb *= mix(0.86, 1.08, nb);
            alb *= 1.0 - 0.16 * smoothstep(0.52, 0.82, streak) * base * detail * smoothstep(0.6, 3.0, m.y);
            alb *= mix(0.8, 1.0, smoothstep(0.0, 1.6, m.y + nb * 0.6)) * base + metal;
            rough = clamp(rough + (fbm3(m * 1.3 + 5.0) - 0.5) * 0.24 * base * detail, 0.04, 1.0);
          }
          alb *= 1.0 - uRain * 0.2; rough = max(0.05, rough - uRain * 0.25);
          gAlb = alb; gRough = rough; gMetal = metal; gTN = normalize(tn); gEmi = emi;
        }`)
      .replace('#include <map_fragment>', `facade(); diffuseColor.rgb *= gAlb;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = gRough;`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = gMetal;`)
      .replace('#include <normal_fragment_maps>', `{ vec3 Tv = normalize((viewMatrix * vec4(gT, 0.0)).xyz); vec3 Bv = normalize((viewMatrix * vec4(gB, 0.0)).xyz);
          normal = normalize(Tv * gTN.x + Bv * gTN.y + normal * gTN.z); }`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += gEmi;`);
    if (LITE.on) s.fragmentShader = liteFacade(s.fragmentShader);
  };
  return m;
}

// ---------------- Ground (roads with procedural markings) ----------------
export function groundMaterial(zoneTex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uG: { value: T.groundC }, uGN: { value: T.groundN }, uZone: { value: zoneTex }, uRain: U.uRain, uNight: U.uNight,
      uB: { value: new THREE.Vector4(BOUNDS.x0, BOUNDS.z0, BOUNDS.x1 - BOUNDS.x0, BOUNDS.z1 - BOUNDS.z0) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed,1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform sampler2D uG; uniform sampler2D uGN; uniform sampler2D uZone; uniform vec4 uB; uniform float uRain; uniform float uNight;
      float gh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y); }
      vec2 gh2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
      // distance to the nearest edge of an irregular cell pattern: reads as jagged, connected cracking
      float crk(vec2 p){ vec2 n = floor(p), f = fract(p), mg, mr; float md = 8.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + gh2(n + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
        md = 8.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = mg + vec2(float(i), float(j)), r = g + gh2(n + g) - f; if (dot(mr - r, mr - r) > 1e-4) md = min(md, dot(0.5 * (mr + r), normalize(r - mr))); }
        return md; }
      vec2 gdx, gdy; vec3 gTN = vec3(0.0, 0.0, 1.0);
      // samples the 4x2 PBR ground atlas (albedo + normal) in world meters; also sets the tangent-space normal gTN
      vec3 tile(float id, vec2 w, float scale, float ns){
        vec2 u = w / scale; vec2 f = fract(u);
        vec2 t = vec2(mod(id, 4.0), floor(id / 4.0));
        vec2 uv = (t + clamp(f, 0.0015, 0.9985)) / vec2(4.0, 2.0); uv.y = 1.0 - uv.y;
        vec2 gx = gdx / scale / vec2(4.0, -2.0), gy = gdy / scale / vec2(4.0, -2.0);
        vec3 n = textureGrad(uGN, uv, gx, gy).rgb * 2.0 - 1.0; n.xy *= ns; gTN = normalize(n);
        return textureGrad(uG, uv, gx, gy).rgb;
      }
      float gWet = 0.0; float gRoad = 0.0;`)
      .replace('#include <map_fragment>', `
      vec2 w = vW.xz; gdx = dFdx(w); gdy = dFdy(w);
      // nearest grid lines
      float lx = clamp(floor(w.x / 100.0 + 0.5) * 100.0, -600.0, 700.0);
      float lz = clamp(floor(w.y / 100.0 + 0.5) * 100.0, -800.0, 800.0);
      if (w.y > ${(JOG.z0 + 7).toFixed(1)} && w.y < ${(JOG.z1 - 7).toFixed(1)} && w.x > 100.0 && w.x < 300.0) lx = w.x < 173.0 ? 100.0 : w.x < 273.0 ? ${JOG.x.toFixed(1)} : 300.0; // see JOG in map.js
      float hx = abs(lx) < 1.0 ? 11.0 : 7.0, hz = abs(lz) < 1.0 ? 11.0 : 7.0;
      float dx = abs(w.x - lx), dz = abs(w.y - lz);
      bool bridgeZ = (abs(lz + 400.0) < 1.0 || abs(lz) < 1.0 || abs(lz - 400.0) < 1.0);
      bool inZ = w.x > -607.0 && w.x < 707.0 || (bridgeZ && w.x < -600.0);
      bool inX = w.y > -807.0 && w.y < 807.0;
      bool onX = dx < hx && inX, onZ = dz < hz && inZ;
      bool swX = dx < hx + 5.0 && inX, swZ = dz < hz + 5.0 && inZ;
      vec2 zuv = (w - uB.xy) / uB.zw; zuv.y = 1.0 - zuv.y;
      vec4 zt = texture2D(uZone, zuv); float zone = floor(zt.r * 255.0 + 0.5);
      // on a lot made of several blocks the streets in between are gone (LOTS in map.js): 1 = none north-south here, 2 = none east-west, 3 = neither
      float off = floor(zt.g * 255.0 + 0.5); if (off == 1.0 || off == 3.0) { dx = 50.0; onX = false; swX = false; } if (off >= 2.0) { dz = 50.0; onZ = false; swZ = false; }
      vec3 col; float rough = 0.9;
      if (zone >= 5.0) { // overriding zones
        if (zone == 5.0) { col = tile(0.0, w, 7.0, 0.7); gRoad = 1.0; }
        else if (zone == 6.0) col = tile(3.0, w, 4.0, 1.2);
        else if (zone == 7.0) col = tile(6.0, w, 3.0, 1.0);
        else if (zone == 8.0) col = tile(2.0, w, 1.6, 1.0);
        else if (zone == 10.0) col = tile(4.0, w, 5.0, 0.6) * vec3(0.78, 0.82, 0.7);
        else col = tile(7.0, w, 5.0, 1.0);
      } else if (onX || onZ) {
        gRoad = 1.0;
        bool cobble = w.x > 500.0 && w.x < 700.0 && w.y < 100.0 && w.y > -300.0;
        col = cobble ? tile(3.0, w, 4.0, 1.3) : tile(0.0, w, 7.0, 0.7);
        if (!cobble && length(gdx) + length(gdy) < 0.35) { // repair patches with tar seams, and worn areas with fine cracking
          vec2 pc = floor(w / vec2(13.0, 17.0)), pr = gh2(pc + 3.7); float fw = length(gdx) + length(gdy) + 0.012;
          if (pr.x < 0.36) { vec2 ps = vec2(1.0 + 1.5 * gh(pc + 1.3), 1.1 + 2.2 * gh(pc + 8.1)), q = abs(w - (pc + 0.3 + 0.4 * gh2(pc + 5.5)) * vec2(13.0, 17.0)) - ps; float e = max(q.x, q.y); col *= mix(1.0, 0.8 + 0.12 * pr.y, 1.0 - smoothstep(-fw, fw, e)); col *= 1.0 - 0.38 * (1.0 - smoothstep(0.03, 0.03 + fw, abs(e))); }
          float ck = smoothstep(0.66, 0.8, gn(w * 0.11 + 57.0) * 0.75 + gn(w * 0.6 + 13.0) * 0.25);
          if (ck > 0.01) { vec2 jw = w + (vec2(gn(w * 5.0), gn(w * 5.0 + 40.0)) - 0.5) * 0.16; float c = crk(jw * 1.7) / 1.7; col *= 1.0 - ck * 0.5 * (1.0 - smoothstep(0.004, 0.006 + fw, c)) * clamp(0.03 / fw, 0.25, 1.0); }
        }
        float mk = 0.0; vec3 mc = vec3(0.92, 0.9, 0.82);
        if (onX && !onZ) {
          float a = dx;
          if (a > 0.12 && a < 0.32) { mk = 1.0; mc = vec3(0.95, 0.72, 0.12); }
          if (hx > 8.0 && abs(a - 5.6) < 0.12 && fract(w.y / 9.0) < 0.5) mk = 1.0;
          if (abs(a - (hx - 2.4)) < 0.09) mk = 0.6;
          float sl = dz - hz; if (sl > 0.0 && sl < 4.0 && fract(w.x / 1.4) < 0.55 && a < hx - 0.6) mk = 1.0; // crosswalk
          if (sl > 4.6 && sl < 5.2 && a < hx - 0.6) mk = 1.0; // stop line
        } else if (onZ && !onX) {
          float a = dz;
          if (a > 0.12 && a < 0.32) { mk = 1.0; mc = vec3(0.95, 0.72, 0.12); }
          if (hz > 8.0 && abs(a - 5.6) < 0.12 && fract(w.x / 9.0) < 0.5) mk = 1.0;
          if (abs(a - (hz - 2.4)) < 0.09) mk = 0.6;
          float sl = dx - hx; if (sl > 0.0 && sl < 4.0 && fract(w.y / 1.4) < 0.55 && a < hz - 0.6 && inX) mk = 1.0;
          if (sl > 4.6 && sl < 5.2 && a < hz - 0.6 && inX) mk = 1.0;
        }
        float wear = 0.55 + 0.45 * gn(w * 0.7);
        // tire tracks and the oily strip down the middle of each lane
        float la = onX && !onZ ? dx : (onZ && !onX ? dz : -9.0);
        float lc = (onX && !onZ ? hx : hz) > 8.0 ? 5.5 : 3.5;
        float trk = exp(-pow((la - lc + 0.85) / 0.32, 2.0)) + exp(-pow((la - lc - 0.85) / 0.32, 2.0));
        col *= 1.0 - (cobble ? 0.0 : 0.09 * trk * (0.6 + 0.4 * gn(w * 0.2)) + 0.07 * exp(-pow((la - lc) / 0.45, 2.0)));
        col = mix(col, mc, mk * wear * (cobble ? 0.0 : 0.9));
        gTN = normalize(mix(gTN, vec3(0.0, 0.0, 1.0), mk * 0.8));
        rough = 0.82;
      } else if (swX || swZ) {
        col = tile(1.0, w, 3.0, 0.9);
        float curb = min(swX ? abs(dx - hx) : 9.0, swZ ? abs(dz - hz) : 9.0);
        if (curb < 0.32) { col = vec3(0.5, 0.49, 0.47) * (0.85 + 0.3 * gn(w * 3.0)); gTN = vec3(0.0, 0.0, 1.0); }
        else if (curb < 0.42) col *= 0.7;
      } else {
        if (zone == 1.0) col = tile(4.0, w, 5.0, 0.6) * vec3(0.78, 0.82, 0.7);
        else if (zone == 2.0) col = tile(2.0, w, 1.6, 1.0);
        else if (zone == 3.0) col = tile(6.0, w, 3.0, 1.0);
        else if (zone == 4.0) col = tile(5.0, w, 5.0, 0.8);
        else col = tile(1.0, w, 3.0, 0.9) * 0.92;
      }
      // macro variation to kill repetition + 01 FBM grime (oil stains, worn patches)
      col *= 0.9 + 0.2 * gn(w * 0.03) ;
      float gGr = gn(w * 0.21) * 0.5 + gn(w * 0.53 + 9.0) * 0.3 + gn(w * 1.7 + 3.0) * 0.2;
      col *= mix(0.86, 1.07, gGr);
      float gRv = gn(w * 0.9 + 21.0) - 0.5;
      // wet streets: darker, glossy, puddles
      float puddle = smoothstep(0.55, 0.7, gn(w * 0.12)) * gRoad;
      // standing puddles in worn dips even on dry days: glossy patches on otherwise matte paving
      float dips = gn(w * 0.17 + 31.0) * 0.8 + gn(w * 0.9 + 5.0) * 0.2;
      float paved = max(gRoad, (swX || swZ) ? 1.0 : 0.0) * (zone == 1.0 || zone == 4.0 ? 0.0 : 1.0);
      float dryPud = smoothstep(0.77, 0.8, dips) * paved;
      gWet = max(uRain * (0.5 + 0.5 * puddle), dryPud * 0.94);
      col *= 1.0 - gWet * 0.38;
      diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(clamp((gRoad > 0.5 ? 0.88 : 0.82) + gRv * 0.14, 0.5, 1.0), 0.06, gWet);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (gWet > 0.0) { vec3 is = reflectedLight.indirectSpecular; is = mix(is, vec3(dot(is, vec3(0.3, 0.6, 0.1))), 0.35 * gWet); reflectedLight.indirectSpecular = is / (1.0 + 0.35 * max(is.r, max(is.g, is.b)) * gWet); reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(mix(8.0, 1.6, gWet))); }')
      .replace('#include <normal_fragment_maps>', `{ vec3 tn = normalize(mix(gTN, vec3(0.0, 0.0, 1.0), gWet * 0.85));
        vec3 Tv = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz), Bv = normalize((viewMatrix * vec4(0.0, 0.0, -1.0, 0.0)).xyz);
        normal = normalize(Tv * tn.x + Bv * tn.y + normal * tn.z); }`);
    if (LITE.on) { s.uniforms.uNz = LITE.uNz; s.fragmentShader = liteGround(s.fragmentShader); }
  };
  return m;
}

// Glow points (lamp halos, string lights, neon bokeh). Visible mostly at night.
export function glowPointsMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uRain: U.uRain, uTex: { value: glowTex }, uNight: U.uNight, uTime: U.uTime, uScale: { value: 600 } },
    vertexShader: `attribute vec3 color; attribute float size; attribute float aDay; varying vec3 vC; varying float vA; uniform float uNight; uniform float uTime; uniform float uScale; uniform float uRain;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
        float flick = 0.93 + 0.07 * sin(uTime * 3.0 + position.x * 1.7 + position.z);
        vA = max(uNight, aDay) * flick; vC = color;
        float px = size * (2.1 + uRain * 1.2) * uScale / max(-mv.z, 0.1); gl_PointSize = min(px, 420.0);
        vA *= 1.0 - 0.75 * smoothstep(160.0, 420.0, px); gl_Position.z -= 0.0015 * gl_Position.w / max(-mv.z * 0.05, 1.0); }`,
    fragmentShader: `uniform sampler2D uTex; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(vC * pow(t.a, 1.25) * vA, 1.0); }`,
  });
}

// Common flat materials (vertex colored, PS2-ish painted look)
export const MAT = {};
export function initMaterials() {
  MAT.vc = matte({ vertexColors: true, roughness: 0.82, metalness: 0.0 });
  MAT.vcFlat = matte({ vertexColors: true, roughness: 0.85, flatShading: true });
  MAT.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.6 });
  MAT.glass = new THREE.MeshStandardMaterial({ color: 0x1b2533, roughness: 0.08, metalness: 0.3 });
  MAT.emissive = matte({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1, roughness: 0.6 });
  // night-only emissive (lamps): emissive scales with uNight
  MAT.lamp = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffc070, emissiveIntensity: 0.0, roughness: 0.4 });
  MAT.leaf = matte({ vertexColors: true, roughness: 0.9, flatShading: true });
  MAT.water = null;
  // world-space triplanar texturing for landmark geometry: vertex color sets the hue, the texture adds real grain/blocks
  const tri = (tex, mean, scale, opts) => {
    const m = matte({ vertexColors: true, ...opts });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTri = { value: tex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW; varying vec3 vTN;')
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
          { vec4 tw = vec4(transformed, 1.0); vec3 tn = objectNormal;
          #ifdef USE_INSTANCING
            tw = instanceMatrix * tw; tn = mat3(instanceMatrix) * tn;
          #endif
            vTW = (modelMatrix * tw).xyz; vTN = mat3(modelMatrix) * tn; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTri; varying vec3 vTW; varying vec3 vTN;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          { vec3 bw = pow(abs(normalize(vTN)), vec3(4.0)); bw /= (bw.x + bw.y + bw.z + 1e-4);
            vec3 tc = texture2D(uTri, vTW.zy / ${scale.toFixed(2)}).rgb * bw.x + texture2D(uTri, vTW.xz / ${scale.toFixed(2)}).rgb * bw.y + texture2D(uTri, vTW.xy / ${scale.toFixed(2)}).rgb * bw.z;
            diffuseColor.rgb *= clamp(tc / vec3(${mean.map((v) => v.toFixed(3)).join(',')}), 0.0, 2.0); }`);
    };
    m.customProgramCacheKey = () => 'tri-' + scale + '-' + mean.join(','); // distinct programs per texture scale/mean
    return m;
  };
  MAT.stone = tri(loadTex('limestone_col.jpg', { repeat: true }), [0.575, 0.5, 0.376], 3.0, { roughness: 0.85 });
  MAT.slate = tri(loadTex('roof_col.jpg', { repeat: true }), [0.043, 0.037, 0.033], 4.0, { roughness: 0.6, metalness: 0.1 });
  MAT.grain = tri(loadTex('stucco_col.jpg', { repeat: true }), [0.587, 0.587, 0.587], 2.5, { roughness: 0.82 });
  MAT.gold = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 1.0 });
  grime(MAT.vc); grime(MAT.vcFlat); grime(MAT.metal, { amount: 0.1, rough: 0.3, dirt: 0.05 });
  grime(MAT.stone, { amount: 0.12, rough: 0.2, dirt: 0.14, scale: 0.35 }); grime(MAT.grain, { amount: 0.12, rough: 0.2, dirt: 0.14, scale: 0.35 }); grime(MAT.slate, { amount: 0.1, rough: 0.25, dirt: 0, scale: 0.4 });
  grime(MAT.gold, { amount: 0.08, rough: 0.25, dirt: 0 });
  waterlineCaustics(MAT.grain);
  MAT.wood = waterlineCaustics(planks(matte({ vertexColors: true, roughness: 0.88 })));
  return MAT;
}
