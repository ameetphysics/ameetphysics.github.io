// Car upgrades at Fishtown Body & Paint and Pops' garage: paint, wheels, trim and real performance parts.
// The car moves into a lit bay (a room like the shops use) and a menu fits parts to it with a live preview.
// carData(v) gives a plain object describing a car, applyCar(v, data) builds it again on any car of that type.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint as tint } from './kit.js';
import { POI, blockRect } from './map.js';
import { wheelGeometry, wheelGeometryFar } from './carbody.js';
import { TYPES, Vehicle, paintMat, GLASS, HEAD, TRIM } from './vehicles.js';
import { LITE } from './lite.js';
import { R, clamp, damp, hyp, fmtMoney } from './util.js';

// ---------------- the catalogue: every option is [name, price, value, what it is]. Value 0 (or '') is how the car left the factory
const COLORS = [['Gloss black', '#101113'], ['Slate gray', '#4b5158'], ['Silver', '#a9afb5'], ['Row home white', '#efeae0'], ['Brick red', '#8f2a20'], ['Racing red', '#c8201e'], ['Pretzel brown', '#6b3f22'], ['Copper', '#b5622e'], ['Safety orange', '#e2701c'], ['Mustard', '#e0ae2a'], ['Pine green', '#1f4a34'], ['Olive', '#5a5f35'], ['River teal', '#1d6a70'], ['Sky blue', '#5b96c9'], ['Navy', '#1b2a4d'], ['Plum', '#4e2a55']];
const FINISH = [['Gloss', 0, 0, 'Deep clear coat, the way it came.'], ['Metallic', 900, 'metal', 'Metal flake under the clear.'], ['Matte', 1200, 'matte', 'Flat and quiet. Shows every fingerprint.']];
const TWO = [['One color', 0, 0], ['Roof', 800, 'roof'], ['Lower body', 900, 'lower'], ['Twin stripes', 700, 'stripes']];
const RIMS = [['Factory alloys', 0, 0], ['Broad Street dish', 1400, 'dish', 'Five fat spokes behind a deep polished lip.'], ['Ten-spoke', 1800, 'ten', 'Thin, light, easy to clean.'], ['Mesh', 2400, 'mesh', 'Crossed spokes, two-piece look.'], ['Steelies', 500, 'steel', 'Plain steel with round holes.'], ['Wires', 3200, 'wire', 'Laced wires and a knock-off hub.']];
const RIMC = [['Silver', 0, 0, , '#c3c7cc'], ['Gunmetal', 300, 'gun', , '#50545a'], ['Black', 300, 'black', , '#1b1c1f'], ['Bronze', 450, 'bronze', , '#8d6a3a']];
const TINTS = [['Factory glass', 0, 0], ['Light smoke', 250, 1], ['Dark smoke', 400, 2], ['Limo', 650, 3, 'Nobody sees in. You barely see out.']], TINT = [0.5, 0.68, 0.84, 0.97];
const RIDE = [['Factory height', 0, 0], ['Lowered', 700, 'low', 'An inch lower on shorter springs.'], ['Slammed', 1100, 'slam', 'Two inches lower. Mind the potholes on Oregon Ave.'], ['Lifted', 1300, 'lift', 'Four inches up.']], RIDES = { low: -0.028, slam: -0.052, lift: 0.1 };
const SPOILERS = { lip: ['Trunk lip', 450, 'lip', 'Painted to match.'], wing: ['Track wing', 1300, 'wing', 'Black, on two posts.'], roof: ['Roof spoiler', 600, 'roof', 'Painted to match.'] };
const TALL = ['suv', 'pickup', 'van'], FITS = { sedan: ['lip', 'wing'], taxi: ['lip', 'wing'], compact: ['roof'], suv: ['roof'], sports: ['wing'] };
const LIPS = [['Factory bumper', 0, 0], ['Front lip', 550, 1, 'A black splitter under the bumper.']];
const LAMPS = [['Factory lamps', 0, 0, , '#fff2d0'], ['Cool white', 350, 'white', , '#e6efff'], ['Ice blue', 350, 'blue', , '#8fb8ff'], ['Amber', 350, 'amber', , '#ffb347']];
// notes: [hertz, start, length]
const HORNS = [['Factory horn', 0, 0], ['Truck horn', 300, 'truck', 'Off a Port Richmond tractor-trailer.', [[185, 0, 0.7], [233, 0, 0.7], [277, 0, 0.7]]], ['Two-tone', 300, 'two', 'High, then low.', [[587, 0, 0.22], [440, 0.24, 0.34]]], ['Old roadster', 400, 'aooga', 'Sounds like 1928.', [[210, 0, 0.12], [330, 0.1, 0.35], [175, 0.45, 0.35]]], ['Corner fanfare', 600, 'fan', 'Five notes. The whole block will know.', [[392, 0, 0.12], [523, 0.14, 0.12], [659, 0.28, 0.12], [784, 0.42, 0.2], [659, 0.66, 0.34]]]];
const ENGINE = [['Factory engine', 0, 0], ['Stage 1', 2500, 1, 'Intake, exhaust and a tune.'], ['Stage 2', 6000, 2, 'Cams, headers, bigger injectors.'], ['Stage 3', 12000, 3, 'Built motor. Forged everything.']], POWER = [1, 1.15, 1.3, 1.48];
const TURBO = [['No turbo', 0, 0], ['Turbo kit', 7500, 1, 'Twenty percent more, all the way up.']];
const BRAKES = [['Factory brakes', 0, 0], ['Street pads', 900, 1], ['Sport brakes', 2200, 2], ['Race brakes', 4500, 3]], STOP = [1, 1.12, 1.25, 1.4];
const TIRES = [['Factory tires', 0, 0], ['Sport tires', 800, 1, 'Softer rubber: shorter stops, tighter turns.'], ['Track tires', 2000, 2, 'The most grip you can put on the road.']], GRIP = [1, 1.09, 1.18];
const ARMOR = [['No plating', 0, 0], ['Door plates', 3000, 1], ['Full plating', 7000, 2], ['Heavy plating', 14000, 3]], HULL = [1, 1.3, 1.65, 2.1], HEFT = [1, 1.02, 1.05, 1.08];
const QUICK = 500, PLATE = 150, FRESH = ['#c8201e', '#1f2b4a', '#efeae0', '#2f4a2c', '#e9c434', '#5b3a8c', '#141414'];
const find = (list, v) => list.find((o) => o[2] === v);
const KEYS = { finish: FINISH, two: TWO, rim: RIMS, rimColor: RIMC, tint: TINTS, ride: RIDE, spoiler: Object.values(SPOILERS), lip: LIPS, lamp: LAMPS, horn: HORNS, engine: ENGINE, turbo: TURBO, brakes: BRAKES, tires: TIRES, armor: ARMOR };
const isColor = (c) => /^#[0-9a-f]{6}$/i.test(c || ''), plateText = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 7).trim();

// ---------------- parts ----------------
const rims = new Map(), lamps = new Map(), glasses = [GLASS], kits = new Map();
const flat = (g, c) => tint(g.index ? g.toNonIndexed() : g, c);
function rimGeometry(style, tone) {
  const key = style + tone; if (rims.has(key)) return rims.get(key); const C = RIMC.find((o) => o[2] === tone)[4], parts = [], add = (q, c) => parts.push(flat(q, c)), dark = tone === 'black' ? '#2a2c30' : '#55585c', lipC = style === 'dish' || style === 'wire' ? '#d9dce0' : C;
  const prof = [[0.225, -0.1], [0.24, -0.118], [0.31, -0.13], [0.345, -0.118], [0.36, -0.085], [0.36, 0.085], [0.345, 0.118], [0.31, 0.13], [0.24, 0.118], [0.225, 0.1]].map(([r, y]) => new THREE.Vector2(r, y));
  const t = new THREE.LatheGeometry(prof, 26); t.rotateZ(Math.PI / 2); add(t, '#141414');
  const b = new THREE.CylinderGeometry(0.232, 0.232, 0.2, 22, 1, true); b.rotateZ(Math.PI / 2); const I = b.index.array; for (let k = 0; k < I.length; k += 3) { const q = I[k]; I[k] = I[k + 1]; I[k + 1] = q; } b.computeVertexNormals(); add(b, dark);
  for (const s of [-1, 1]) {
    const put = (g, x, a = 0, c = C) => { g.translate(s * x, 0, 0); if (a) g.rotateX(a); add(g, c); }, round = (r0, r1, w, n = 22) => { const g = new THREE.CylinderGeometry(s > 0 ? r0 : r1, s > 0 ? r1 : r0, w, n); g.rotateZ(Math.PI / 2); return g; };
    const lip = new THREE.TorusGeometry(0.232, style === 'dish' ? 0.02 : 0.013, 6, 26); lip.rotateY(Math.PI / 2); put(lip, 0.106, 0, lipC); put(round(0.2, 0.2, 0.01), 0.03, 0, '#2b2b2d');
    const spoke = (w, d, x, a, tilt = 0, off = 0) => { const g = new THREE.BoxGeometry(d, 0.2, w); if (tilt) g.rotateX(tilt); g.translate(0, 0.127, off); put(g, x, a || 1e-9); };
    if (!style) for (let k = 0; k < 5; k++) spoke(0.058, 0.022, 0.092, k / 5 * Math.PI * 2);
    if (style === 'dish') { for (let k = 0; k < 5; k++) spoke(0.088, 0.03, 0.062, k / 5 * Math.PI * 2); const w = new THREE.CylinderGeometry(0.232, 0.205, 0.045, 26, 1, true); w.rotateZ(-s * Math.PI / 2); const J = w.index.array; for (let k = 0; k < J.length; k += 3) { const q = J[k]; J[k] = J[k + 1]; J[k + 1] = q; } w.computeVertexNormals(); put(w, 0.085, 0, lipC); }
    if (style === 'ten') for (let k = 0; k < 10; k++) spoke(0.024, 0.026, 0.095, k / 10 * Math.PI * 2);
    if (style === 'mesh') { for (let k = 0; k < 20; k++) spoke(0.014, 0.02, 0.09, k / 20 * Math.PI * 2, k % 2 ? 0.42 : -0.42); const r = new THREE.TorusGeometry(0.212, 0.01, 5, 26); r.rotateY(Math.PI / 2); put(r, 0.098); }
    if (style === 'steel') { put(round(0.228, 0.2, 0.03), 0.075); for (let k = 0; k < 8; k++) { const h = new THREE.CircleGeometry(0.026, 10); h.rotateY(s * Math.PI / 2); h.translate(0, 0.158, 0); put(h, 0.0915, k / 8 * Math.PI * 2 + 1e-9, '#17181a'); } }
    if (style === 'wire') for (let k = 0; k < 28; k++) spoke(0.006, 0.006, 0.075 + (k % 2) * 0.02, k / 28 * Math.PI * 2, k % 2 ? 0.3 : -0.3);
    const cap = style === 'wire' ? 0.042 : 0.055; put(round(cap * 1.05, cap * 0.8, 0.035, 12), style === 'dish' ? 0.08 : 0.1, 0, style === 'steel' ? '#b9bdc2' : lipC);
    if (style === 'wire') for (let k = 0; k < 2; k++) { const g = new THREE.BoxGeometry(0.02, 0.13, 0.022); put(g, 0.12, k * Math.PI / 2 + 0.4, '#d9dce0'); }
  }
  const g = mergeGeometries(parts, false); rims.set(key, g); return g;
}
// sweep a closed section along a list of stations: rows[i][j] = [x, y, z]
function loft(rows) {
  const p = [], m = rows[0].length, tri = (...v) => v.forEach((q) => p.push(...q));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m; j++) { const a = rows[i][j], b = rows[i][(j + 1) % m], c = rows[i + 1][j], d = rows[i + 1][(j + 1) % m]; tri(a, b, c, b, d, c); }
  for (const [r, f] of [[rows[0], 0], [rows[rows.length - 1], 1]]) for (let j = 1; j < m - 1; j++) f ? tri(r[0], r[j], r[j + 1]) : tri(r[0], r[j + 1], r[j]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); g.computeVertexNormals(); return g;
}
const cube = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); return g; };
// bolt-on bodywork, shaped from the same curves as the body itself (see spec in carbody.js)
function kit(v, what) {
  const key = v.type + what; if (kits.has(key)) return kits.get(key); const S = v.geo.spec, { h, hw } = S, rows = []; let g;
  if (what === 'front') { // follows the plan curve of the nose
    const end = (f) => h * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(f), S.q)), 1 / 11), n = 18, y = S.y0;
    for (let i = 0; i <= n; i++) { const f = -0.95 + 1.9 * i / n, z = end(f), o = 0.12 - 0.05 * Math.abs(f), x = f * (hw + 0.03); rows.push([[x, y + 0.035, z - 0.1], [x, y - 0.022, z - 0.1], [x, y - 0.018, z + o], [x, y + 0.012, z + o]]); }
    g = loft(rows);
  } else if (what === 'lip') { const y = S.deck, n = 12, w = hw * 0.84; for (let i = 0; i <= n; i++) { const f = -1 + 2 * i / n, z = -h + 0.12 + 0.13 * f * f, k = 1 - 0.55 * f * f * f * f; rows.push([[f * w, y - 0.03, z + 0.2], [f * w, y - 0.06, z - 0.02], [f * w, y + 0.075 * k, z - 0.035], [f * w, y + 0.068 * k, z - 0.005], [f * w, y + 0.022, z + 0.13]]); } g = loft(rows); }
  else if (what === 'roof') { const y = S.H, z = S.rb, n = 10, w = hw * 0.66; for (let i = 0; i <= n; i++) { const f = -1 + 2 * i / n, d = 0.05 * f * f, q = 0.035 * f * f; rows.push([[f * w, y + 0.026 - q, z + 0.16], [f * w, y - 0.05 - q, z + 0.05], [f * w, y - 0.02 - q, z - 0.25 + d], [f * w, y + 0.008 - q, z - 0.27 + d]]); } g = loft(rows); }
  else { // wing on two posts; the GT already has a low one, so this stands over it
    const y = S.deck + (v.type === 'sports' ? 0.4 : 0.27), z = -h + 0.24, w = hw * 0.88, sec = (x) => [[x, y, z + 0.13], [x, y - 0.012, z + 0.02], [x, y + 0.03, z - 0.14], [x, y + 0.042, z - 0.14], [x, y + 0.026, z + 0.03]];
    g = mergeGeometries([loft([sec(-w), sec(w)]), ...[-1, 1].flatMap((s) => [cube(0.016, 0.17, 0.32, s * w, y - 0.02, z - 0.005), cube(0.022, y - S.deck + 0.03, 0.1, s * 0.46, (y + S.deck) / 2 - 0.01, z)])], false);
  }
  kits.set(key, g); return g;
}
function plateMesh(v, text) {
  const { h, y0, nose } = v.geo.spec, tall = nose > 0.95, c = document.createElement('canvas'); c.width = 256; c.height = 66; const g = c.getContext('2d');
  g.fillStyle = '#f3f2ea'; g.fillRect(0, 0, 256, 66); g.fillStyle = '#23407c'; g.fillRect(0, 0, 256, 14); g.fillStyle = '#e3b32c'; g.fillRect(0, 60, 256, 6); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff'; g.font = '600 12px "Saira Condensed", sans-serif'; g.fillText('PENNSYLVANIA', 128, 7.5); g.fillStyle = '#1b2f5e'; g.font = '700 46px "Saira Condensed", sans-serif'; g.fillText(text, 128, 39, 236);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const back = new THREE.PlaneGeometry(0.5, 0.13); back.rotateY(Math.PI); back.translate(0, y0 + 0.3 + (tall ? 0.14 : 0), -h - 0.0235); const front = new THREE.PlaneGeometry(0.42, 0.11); front.translate(0, y0 + 0.16, h + 0.0735);
  return new THREE.Mesh(mergeGeometries([back, front], false), new THREE.MeshStandardMaterial({ map, roughness: 0.5 }));
}

// ---------------- paint: one material per modified car, with the second color cut in by height (or width, for stripes) ----------------
const cut = (S, two) => (two === 'roof' ? [1, S.belt + 0.035, S.tail - 0.02] : two === 'lower' ? [2, S.y0 + (S.belt - S.y0) * 0.45, 0] : two === 'stripes' ? [3, S.y0 + 0.3, 0] : [0, 0, 0]);
function ownPaint(v, kind) {
  const m = v.mods, S = v.geo.spec, own = v.paints ||= {}; let p = own[kind];
  if (!p) {
    p = own[kind] = LITE.on ? new THREE.MeshStandardMaterial() : new THREE.MeshPhysicalMaterial({ clearcoatRoughness: 0.06 }); const u = p.userData.u = { uTwo: { value: new THREE.Color() }, uCut: { value: new THREE.Vector3() } };
    p.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar; uniform vec3 uTwo, uCut;').replace('#include <color_fragment>', `#include <color_fragment>
        { float e = fwidth(vCar.y) + 0.0005, x = abs(vCar.x), w = fwidth(vCar.x) + 0.0005, k = 0.0;
          if (uCut.x > 2.5) k = smoothstep(0.09 - w, 0.09 + w, x) * (1.0 - smoothstep(0.31 - w, 0.31 + w, x)) * step(uCut.y, vCar.y);
          else if (uCut.x > 1.5) k = 1.0 - smoothstep(uCut.y - e, uCut.y + e, vCar.y);
          else if (uCut.x > 0.5) k = smoothstep(uCut.y - e, uCut.y + e, vCar.y) * step(uCut.z, vCar.z);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTwo, k); }`);
    };
    p.customProgramCacheKey = () => 'carshop';
  }
  const two = kind === 'door' && m.two !== 'lower' ? 0 : m.two, c = cut(S, two); p.color.set(v.color); p.userData.u.uTwo.value.set(m.color2 || COLORS[0][1]); p.userData.u.uCut.value.set(...c);
  p.roughness = m.finish === 'matte' ? 0.82 : m.finish === 'metal' ? 0.3 : LITE.on ? 0.3 : 0.42; p.metalness = m.finish === 'matte' ? 0.05 : m.finish === 'metal' ? 0.85 : LITE.on ? 0.35 : 0.45; const cc = m.finish === 'matte' ? 0 : 1; if (!LITE.on && p.clearcoat !== cc) { p.clearcoat = cc; p.needsUpdate = true; }
  return p;
}
function coat(v) {
  const own = v.mods && (v.mods.finish || v.mods.two), m = own ? ownPaint(v, 'body') : paintMat(v.color); v.body.material[0] = m; if (v.door) v.door.material[0] = own ? ownPaint(v, 'door') : m;
  for (const o of v.kit || []) if (o.userData.painted) o.material = own ? ownPaint(v, 'door') : m;
}

// ---------------- a car as plain data, and back ----------------
export function carData(v) { return { type: v.type, color: v.color, health: clamp(v.health / v.maxHealth, 0, 1), fuel: v.fuel, ...v.mods }; }
// keep only parts we sell, so a damaged or older save can't break a car
function clean(v, d) {
  const m = {}; for (const k in KEYS) if (d[k] && find(KEYS[k], d[k])) m[k] = d[k];
  if (m.two && isColor(d.color2)) m.color2 = d.color2; const p = plateText(d.plate); if (p) m.plate = p;
  const pick = v.T.bike || !v.geo?.spec ? ['engine', 'brakes', 'tires'] : v.T.bus ? ['finish', 'two', 'color2', 'horn', 'engine', 'brakes', 'tires'] : null; if (pick) for (const k in m) if (!pick.includes(k)) delete m[k];
  if (m.ride === 'lift' && !TALL.includes(v.type)) delete m.ride;
  if (m.spoiler && !FITS[v.type]?.includes(m.spoiler)) delete m.spoiler; return m;
}
export function applyCar(v, d) {
  if (!d || d.type && d.type !== v.type) return v; const m = clean(v, d), any = Object.keys(m).length > 0, B = TYPES[v.type], shaped = !v.T.bike && v.geo?.spec;
  if (isColor(d.color)) v.color = d.color; v.mods = any ? m : null;
  // performance: this car gets its own spec sheet, the shared one stays as it is
  const hp = v.health / v.maxHealth, W = (POWER[m.engine || 0]) * (m.turbo ? 1.2 : 1), top = 1 + (W - 1) * 0.17;
  const T = v.T = any ? { ...B, P: B.P * W, vmax: B.vmax * top, mu: B.mu * GRIP[m.tires || 0], brake: STOP[m.brakes || 0], hp: B.hp * HULL[m.armor || 0], m: B.m * HEFT[m.armor || 0] } : B;
  v.m = T.m; v.I = T.m * (T.L * T.L + T.W * T.W) / 12 * 1.15; v.cDrag = T.P / Math.pow(T.vmax, 3); v.maxHealth = T.hp; v.health = T.hp * hp;
  if (!shaped) v.setPaint(v.color);
  else {
    for (const o of v.kit || []) { v.body.remove(o); if (o.userData.plate) { o.geometry.dispose(); o.material.map.dispose(); o.material.dispose(); } } v.kit = [];
    const put = (g, mat, painted) => { const o = g.isMesh ? g : new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = !g.isMesh; o.userData.painted = painted; v.body.add(o); v.kit.push(o); return o; };
    if (m.lip) put(kit(v, 'front'), TRIM); if (m.spoiler) put(kit(v, m.spoiler), TRIM, m.spoiler !== 'wing'); if (m.plate) put(plateMesh(v, m.plate)).userData.plate = true;
    v.ride = RIDES[m.ride] || 0; v.chassis.position.y = v.ride;
    v.rimGeo = m.rim || m.rimColor ? rimGeometry(m.rim || 0, m.rimColor || 0) : null; if (!v.T.bus) for (const w of v.wheels) w.w.geometry = v._wl === false ? wheelGeometryFar() : v.rimGeo || wheelGeometry();
    const n = m.tint || 0, gl = glasses[n] ||= Object.assign(GLASS.clone(), { opacity: TINT[n] }); v.glass.material = gl; if (v.door) v.door.children[0].material = gl;
    const hi = v.geo.parts.indexOf('head'); if (hi >= 0) { let L = HEAD; if (m.lamp) { L = lamps.get(m.lamp); if (!L) { const c = find(LAMPS, m.lamp)[4]; lamps.set(m.lamp, L = HEAD.clone()); L.color.set(c); L.emissive.set(c); L.emissiveIntensity = 0.75; } } v.body.material[hi] = L; }
    if (any) { // stay modified through a respray and a fire
      v.setPaint = (c) => { v.color = c; coat(v); };
      v.char = () => { Vehicle.prototype.char.call(v); for (const o of v.kit) { o.material = o.material.clone(); o.material.color.set(0x1a1714); o.material.metalness = 0.1; o.material.roughness = 1; } };
      v.modFar = (pos, col, add) => {
        const S = v.geo.spec, [k, y, z] = cut(S, m.two), n0 = v.geo.body.groups[0].count, c = new THREE.Color(m.color2 || COLORS[0][1]);
        if (k) for (let i = 0; i < n0; i += 3) { const at = (a) => (pos[i * 3 + a] + pos[i * 3 + 3 + a] + pos[i * 3 + 6 + a]) / 3, x = Math.abs(at(0)), Y = at(1); if (k === 1 ? Y > y && at(2) > z : k === 2 ? Y < y : Y > y && x > 0.05 && x < 0.35) for (let q = 0; q < 3; q++) c.toArray(col, (i + q) * 3); }
        for (const o of v.kit) if (!o.userData.plate) add(o.geometry, o.userData.painted ? new THREE.Color(v.color) : TRIM.color);
      };
    } else { delete v.setPaint; delete v.char; v.modFar = null; }
    v.modKey = any ? '|' + [m.two, m.color2, m.spoiler, m.lip, m.ride].join() : ''; v._oneC = null; coat(v);
  }
  if (d.health > 0) v.health = v.maxHealth * Math.min(1, d.health); if (d.fuel >= 0) v.fuel = Math.min(v.fuelMax, d.fuel); v.rest = 0; return v;
}
function repair(v) { v.health = v.maxHealth; v.dead = false; v.fireT = 0; if (!v.T.bike && v.geo) { v.body.geometry.dispose(); v.body.geometry = v.geo.body.clone(); } }

// 0 to 60, top speed and 60 to 0, run through the car's real physics on a dry street
export function measure(v, d = carData(v), assists = {}) {
  const t = Object.create(v); t.T = v.T; const n = clean(v, d), B = TYPES[v.type], W = POWER[n.engine || 0] * (n.turbo ? 1.2 : 1);
  t.T = { ...B, P: B.P * W, vmax: B.vmax * (1 + (W - 1) * 0.17), mu: B.mu * GRIP[n.tires || 0], brake: STOP[n.brakes || 0], m: B.m * HEFT[n.armor || 0] }; t.m = t.T.m; t.cDrag = t.T.P / Math.pow(t.T.vmax, 3); t.damage = () => {};
  Object.assign(t, { dead: false, health: 1, fuel: 99, h: 0, vx: 0, vz: 0, r: 0, steer: 0, ax: 0, ay: 0, y: 0, slip: 0, wheelSpin: 0, input: { throttle: 1, brake: 0, steer: 0, handbrake: 0 } }); const go = () => { t.x = 0; t.z = 700; t.fuel = 99; t.step(1 / 60, assists); };
  let s = 0, z60 = 0, last = 0; while (s < 90) { go(); s += 1 / 60; if (!z60 && t.vz >= 26.82) z60 = s; if ((s * 60 | 0) % 60 === 0) { if (t.vz - last < 0.02) break; last = t.vz; } } const top = t.vz;
  t.vx = t.r = 0; t.vz = 26.82; t.ax = 0; t.input.throttle = 0; t.input.brake = 1; let m = 0; for (let i = 0; i < 1200 && t.vz > 0.8; i++) { go(); m += t.vz / 60; }
  return { zero60: z60, top: top * 2.237, stop: m * 3.281 };
}

// ---------------- the shops ----------------
const lot = (cx, cz, a, b) => { const r = blockRect(cx, cz); return { x: cx, z: (r.z0 + a + (b === null ? r.z1 : r.z0 + b)) / 2 }; };
const SHOPS = [
  { id: 'paint', name: POI.paint.name, who: 'Big Ray', street: 1, ...lot(550, -450, 40, null), r: 22, says: ['Now that\'s a car.', 'Fishtown\'s finest. Don\'t tell nobody I said that.', 'Easy work. Next.', 'My cousin paid double for that in Jersey.'] },
  { id: 'chopShop', name: "Pops' garage", who: 'Little Sal', street: -1, ...lot(650, 750, 0, 30), r: 18, says: ['Clean. Real clean.', 'Pops says hi. Pops also says pay up front.', 'You won\'t find that on Passyunk.', 'That\'ll wake up the neighbors.'] },
];
const WALL = '#d3d6d6';
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt !== undefined) e.textContent = txt; return e; };

export class CarShop {
  constructor(G) {
    this.g = G; this.act = null; const ev = G.events, A = G.audio, horn = A.horn;
    A.horn = (x, z, mine) => { const h = mine && G.player.vehicle?.mods?.horn; if (h) this.toot(h); else horn.call(A, x, z, mine); };
    ev.on('exitVehicle', (v) => this.keep(v)); ev.on('enterVehicle', (v) => { if (v.mods) this.keep(v); });
    // Esc goes back a page here instead of pausing the game
    addEventListener('keydown', (e) => { const a = this.act; if (!a?.open || G.paused || G.photo || e.code !== 'Escape') return; e.stopImmediatePropagation(); e.preventDefault(); if (G.phone.open) G.phone.toggle(); else this.back(); }, true);
  }
  // ---- what is saved: Dez's own car, and the last few others you had work done on
  get state() { return this.g.state.carshop ??= { dez: null, cars: [] }; }
  keep(v) {
    const g = this.g, s = this.state; if (!v || v.dead || this.act?.open) return; if (v === g.homeCar) { s.dez = carData(v); return; }
    if (!v.mods || v.missionCar) return; const id = v.modId ||= Date.now().toString(36) + (Math.random() * 1296 | 0).toString(36), d = { ...carData(v), id, x: +v.x.toFixed(1), z: +v.z.toFixed(1), h: +v.h.toFixed(2) };
    s.cars = [d, ...s.cars.filter((c) => c.id !== id)].slice(0, 4);
  }
  forget(v) { const s = this.state; s.cars = s.cars.filter((c) => c.id !== v.modId); } // sold, or parked in a garage that keeps it
  fit(v, mods) { applyCar(v, { type: v.type, ...mods }); }
  atHome(id) { return Object.values(this.g.state.property?.cars || {}).some((L) => L.some((r) => r.modId === id)); } // a parking spot you own brings that one back itself
  loaded() {
    const g = this.g, s = this.state; if (s.dez) applyCar(g.homeCar, s.dez); s.cars = (Array.isArray(s.cars) ? s.cars : []).filter((c) => TYPES[c?.type]);
    const d = s.cars[0]; if (!d || this.atHome(d.id) || !Number.isFinite(d.x + d.z + d.h) || d.z > 2000) return; // the last car you built waits where you left it
    const v = new Vehicle(d.type, d.color); v.place(d.x, d.z, d.h); applyCar(v, d); Object.assign(v, { modId: d.id, owned: true, locked: false, keep: true, alarm: false }); g.addVehicle(v); g.player.lastCarId = v.id;
  }
  toot(id) { const A = this.g.audio, c = A.ctx, H = find(HORNS, id); if (!c || !H?.[4]) return; const t = c.currentTime, f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = id === 'truck' ? 1100 : 2300; f.connect(A.sfx); for (const [hz, at, len] of H[4]) for (const k of [1, 1.006]) { const o = c.createOscillator(), a = c.createGain(); o.type = 'sawtooth'; o.frequency.value = hz * k; if (id === 'aooga') { o.frequency.setValueAtTime(hz * 0.8, t + at); o.frequency.linearRampToValueAtTime(hz, t + at + len * 0.6); } a.gain.setValueAtTime(0, t + at); a.gain.linearRampToValueAtTime(0.06, t + at + 0.015); a.gain.setValueAtTime(0.06, t + at + len * 0.8); a.gain.exponentialRampToValueAtTime(0.001, t + at + len); o.connect(a).connect(f); o.start(t + at); o.stop(t + at + len + 0.02); } }

  // ---- plug-in hooks
  icons() { const d = POI.chopShop.door; return [{ x: d.x, z: d.z, c: '#3dff7a', t: 'P', label: "Pops' garage (car upgrades)" }]; }
  brief() { return [['Car upgrades', 'Drive into Fishtown Body & Paint or the lot at Pops\' garage and press E. Paint, wheels, engine, brakes, armor.']]; }
  inCar(v) {
    const g = this.g; if (this.act || g._fade || v.speed >= 1 || v.dead || v.T.motor || v.boat) return null; const s = SHOPS.find((q) => Math.abs(v.x - q.x) < q.r * 1.6 && hyp(v.x - q.x, v.z - q.z) < q.r); if (!s) return null;
    if (g.missions.active) return s.id === 'paint' ? [[`Repair and respray (${fmtMoney(QUICK)})`, () => this.quick(v)]] : null; // on a job: the quick service only
    if (this.hot()) return [['Lose the cops first', () => g.toast(`<b>${s.who}:</b> Not with half the Roundhouse behind you.`)]];
    return [['Work on this car', () => this.enter(s, v)]];
  }
  hot() { const p = this.g.police; return p.stars >= 3 || p.stars > 0 && p.state === 'pursuit'; }
  pay(cost) {
    const s = this.g.state; if (s.cash + s.bank < cost) { this.g.toast(`Not enough money. You're <b>${fmtMoney(cost - s.cash - s.bank)}</b> short.`); return false; }
    const c = Math.min(Math.max(0, s.cash), cost); s.cash -= c; s.bank -= cost - c; if (cost) this.g.audio.cash(); return true;
  }
  // the old one-price service: straight panels, a random color, and the police stop looking for this car
  quick(v) {
    const g = this.g; if (!this.pay(QUICK)) return false; repair(v); v.setPaint(R.pick(FRESH.filter((c) => c !== v.color))); delete g.police.heat.vehicle; v.stolen = false; v.owned = true; g.toast('Fresh paint. <b>Vehicle heat</b> cleared and the car is yours now.');
    if (g.police.stars && g.police.stars < 3 && g.police.state !== 'pursuit') g.police.loseThem(); return true;
  }

  // ---- in and out of the bay
  enter(shop, v) {
    const g = this.g, P = g.player, a = { kind: 'carshop', shop, v, update: (dt) => this.run(dt), end: () => this.end() }; if (g._fade || !g.interact.begin(a)) return; this.act = a; P.hold = true; v.vx = v.vz = v.r = 0;
    g.fade(() => { if (this.act === a && P.vehicle === v && !v.dead) this.open(a); else if (this.act === a) g.interact.endAct(); });
  }
  open(a) {
    const g = this.g, P = g.player, { v, shop } = a, face = Math.cos(v.h) * shop.street < 0 ? v.h + Math.PI : v.h; // it comes out nose to the street
    a.back = { x: v.x, z: v.z, h: face }; a.weapon = P.weapon; if (g.phone.open) g.phone.toggle(); P.exit(true); P.setWeapon('fists'); P.control = true; const W = 18, D = Math.max(16, v.T.L + 11);
    g.interiors.build({ x: v.x, z: v.z, id: 'carbay', kind: 'carbay', name: shop.name, seed: shop.id === 'paint' ? 5 : 9, build: (r) => this.bay(r, a, W, D) }); const O = a.O = g.interiors.room.grp.position;
    v.place(O.x, O.z, 0); v.y = 0; v.gp = v.gr = v.gy = 0; v.steer = 0; v.susp = null; v.sync(0); P.ped.setPos(O.x - v.T.W / 2 - 2.1, O.z + 0.9, Math.PI / 2); if (P.following) { const o = P.leads[P.other()].ped; o.riding = false; o.setPos(O.x - v.T.W / 2 - 2.6, O.z - 0.6, Math.PI / 2); }
    // three fixed lights: enough for the weakest setting, and none switch as the camera moves round
    g.city.roomLights = [[4.2, D / 2 - 3.2], [4.6, -D / 2 + 3.6], [-4, 0.5]].map(([x, z]) => ({ x: O.x + x, y: 4.1, z: O.z + z, c: [1, 0.965, 0.9], k: 46 })); g.city._poolT = 0;
    a.t = 0; a.yaw = 0.75; a.dist = 7; a.turn = 0; a.look = new THREE.Vector3(O.x, 0.8, O.z); a.fit = carData(v); a.open = true; a.W = W; a.D = D; a.path = [{ node: this.root(a), sel: 0 }];
    g.camRig.update = (dt) => this.camera(a, dt); g.camRig.recoil = 0; g.input.wantLock = false; g.input.unlock(); g.hud.prompt?.(''); a.box = el('div'); a.box.id = 'carshop'; const hud = document.getElementById('hud'); hud.append(a.box); hud.classList.add('shop'); this.draw();
  }
  bay(r, a, W, D) {
    r.size(W, D, 4.6, { wall: WALL, floor: 'concrete', floorTint: '#e9eceb', tile: 5, lamp: 'panel', windows: [], bright: 1, door: 5.6, doorC: '#3b3f45', trim: '#3a3f45', rail: '#33414b', ceil: '#dfe1e0' }); const w = W / 2, d = D / 2;
    r.box('metal', 5, 3.5, 0.08, '#9aa0a4', 0, 0, d - 0.05); for (let y = 0.35; y < 3.5; y += 0.35) r.box('metal', 5, 0.03, 0.03, '#6f757a', 0, y, d - 0.1); for (const s of [-1, 1]) r.box('metal', 0.16, 3.7, 0.16, '#3a3f45', s * 2.58, 0, d - 0.08); r.box('metal', 5.3, 0.34, 0.3, '#3a3f45', 0, 3.5, d - 0.15); // roll-up door
    { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 14, 32, 32, 32); q.addColorStop(0, 'rgba(0,0,0,.62)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); // the lamps here cast no shadows, so the car gets its own
      const t = new THREE.CanvasTexture(c), m = new THREE.Mesh(new THREE.PlaneGeometry(a.v.T.W + 0.9, a.v.T.L + 0.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); m.position.y = 0.012; r.own.push(m.geometry, m.material, t); r.grp.add(m); }
    const half = a.v.T.L / 2 + 1, side = a.v.T.W / 2 + 0.75; for (const s of [-1, 1]) { r.box('vc', 0.09, 0.006, half * 2, '#d9b23a', s * side, 0.001, 0); r.box('vc', side * 2, 0.006, 0.09, '#d9b23a', 0, 0.001, s * half); }
    for (const [x, z, n] of [[-w + 0.35, -3.4, 2], [-w + 0.35, 3.6, 1]]) for (let k = 0; k < n; k++) r.at(x, z + k * 1.5, Math.PI / 2, (b) => { b('metal', 1.4, 1.05, 0.55, '#a3271d', 0, 0.08, 0); for (let i = 0; i < 5; i++) { b('metal', 1.3, 0.02, 0.57, '#4a100c', 0, 0.24 + i * 0.18, 0); b('metal', 0.5, 0.02, 0.6, '#c9cdd2', 0, 0.32 + i * 0.18, 0); } b('metal', 1.42, 0.04, 0.58, '#24272b', 0, 1.13, 0); });
    r.shelf(-w + 0.24, 0.6, Math.PI / 2, 3.2, { c: '#4a4f55' }); for (const z of [-1, 1]) for (let i = 0; i < 4; i++) r.B.add('vc', new THREE.TorusGeometry(0.25, 0.1, 8, 18), '#1b1c1e', { pos: [z * (w - 1.1), 0.12 + i * 0.2, -d + 0.7], rot: [Math.PI / 2, 0, 0] });
    r.counter(1.6, -d + 0.45, 4, 0.7, '#5d6166', '#2f3439', 0.95); r.box('metal', 4, 1.1, 0.04, '#59626a', 1.6, 1.2, -d + 0.05); for (let i = 0; i < 11; i++) r.box('metal', 0.05, 0.28 + (i % 4) * 0.09, 0.03, i % 3 ? '#c9cdd2' : '#a3271d', -0.1 + i * 0.34, 1.75 - (i % 4) * 0.08, -d + 0.09);
    r.sign(a.shop.name, 4.4, 0.62, -w + 0.04, 3.2, 0.4, Math.PI / 2, { bg: '#22262b' }); a.man = r.person('civ', -a.v.T.W / 2 - 0.75, -0.55, Math.PI / 2, 'idle', { staff: 1, look: { cast: 'worker', tintShirt: null, tintPants: null } });
  }
  leave() { const g = this.g; if (this.act?.open && !g._fade) { this.show(null); g.audio.ui(); g.fade(() => { if (this.act) g.interact.endAct(); }); } }
  // every way out ends here: driving off, dying, being moved by something else
  end() {
    const g = this.g, P = g.player, a = this.act; this.act = null; if (!a?.open) return; const { v } = a, b = a.back; a.open = false;
    applyCar(v, { ...a.fit, health: 0, fuel: -1 }); a.box.remove(); document.getElementById('hud').classList.remove('shop'); delete g.camRig.update; g.interiors.clear();
    v.place(b.x, b.z, b.h); v.susp = null; v.mode = 'parked'; const at = P.doorPos(v); P.ped.setPos(at.x, at.z, v.h); P.control = null;
    if (!P.dead) { if (!v.dead) { P.enter(v); P.seatT = 1; v.doorT = 0; v.doorOpen = 0; } P.setWeapon(P.owned.has(a.weapon) ? a.weapon : 'fists'); g.input.lock(); }
    g.input.wantLock = true; const o = P.leads[P.other()].ped; if (o.pos.z > 2000) o.setPos(at.x + 0.9, at.z + 0.5, v.h); g.camRig.yaw = v.h + Math.PI; g.camRig.pitch = 0.14; g.camRig.dist = 4; g.camRig.eye = undefined; this.keep(v);
  }

  // ---- camera: swings slowly round the open side of the car and closes in on the part being changed. Drag to look yourself
  camera(a, dt) {
    const g = this.g, c = g.camera, v = a.v, S = v.geo?.spec, L = v.T.L, H = v.T.H, m = g.input.mouse, look = a.path.at(-1).node.view; dt = Math.min(dt, 0.1); a.t += dt; if (m.l) { a.turn -= m.dx * 0.006; a.held = 4; } else if ((a.held -= dt) < 0 || a.held === undefined) a.turn *= Math.exp(-dt * 0.8);
    let yaw = 1.25 + 1.7 * Math.sin(a.t * 0.13 - 0.3), dist = L * 0.76 + 3.9, x = 0, y = H * 0.42, z = 0, up = 0.2;
    if (S && look === 'wheel') { yaw = 1.32 + 0.22 * Math.sin(a.t * 0.3); dist = 2.7; x = v.T.W / 2; y = 0.42; z = S.wz[0]; up = 0.12; } else if (look === 'back') { yaw = 2.62 + 0.25 * Math.sin(a.t * 0.25); dist = L * 0.4 + 2.3; z = -L * 0.3; y = H * 0.5; up = 0.24; } else if (look === 'plate') { yaw = Math.PI - 0.3; dist = 2.6; z = -L / 2; y = 0.6; up = 0.16; } else if (look === 'front') { yaw = 0.42 + 0.2 * Math.sin(a.t * 0.25); dist = L * 0.4 + 2; z = L * 0.3; y = H * 0.36; up = 0.1; }
    a.yaw = damp(a.yaw, yaw, 3, dt); a.dist = damp(a.dist, dist, 3.5, dt); a.up = damp(a.up ?? up, up, 3, dt); a.look.set(damp(a.look.x, a.O.x + x, 4, dt), damp(a.look.y, y, 4, dt), damp(a.look.z, a.O.z + z, 4, dt));
    const w = a.yaw + a.turn, fov = 44, half = Math.tan(fov * Math.PI / 360) * a.dist * c.aspect, off = half * Math.min(0.42, 364 / Math.max(400, innerWidth)), rx = Math.cos(w) * off, rz = -Math.sin(w) * off, cp = Math.cos(a.up); // the car sits in the space beside the menu
    const px = clamp(a.look.x + Math.sin(w) * cp * a.dist - rx, a.O.x - a.W / 2 + 0.4, a.O.x + a.W / 2 - 0.4), pz = clamp(a.look.z + Math.cos(w) * cp * a.dist - rz, a.O.z - a.D / 2 + 0.9, a.O.z + a.D / 2 - 0.5), py = Math.max(0.3, a.look.y + Math.sin(a.up) * a.dist);
    c.position.set(px, py, pz); c.lookAt(a.look.x - rx, a.look.y, a.look.z - rz); if (c.fov !== fov || c.near !== 0.1) { c.fov = fov; c.near = 0.1; c.updateProjectionMatrix(); } const rig = g.camRig; rig.pos.copy(c.position); rig.look.copy(a.look); rig.fov = fov; rig.yaw = w; g.scene.environmentIntensity = 0.42;
  }

  // ---- menu pages. A row: { n name, r right-hand text, d note, sw swatch, go(), try: parts to show while it is selected }
  part(a, key, list, o = {}) {
    const rows = () => list.map((q) => {
      const [n, cost, val, d, c] = q, on = (a.fit[key] || 0) === val; const chosen = () => {
        if (on) return this.g.toast('Already fitted.'); if (!this.pay(cost)) return; a.fit = { ...a.fit, [key]: val }; a.v.owned = true; this.fitted(a, key);
      };
      return { n, r: on ? 'Fitted' : cost ? fmtMoney(cost) : 'Free', d: o.perf ? [d, this.numbers(a, { [key]: val })].filter(Boolean).join(' ') : d, sw: o.sw ? c : null, try: o.perf ? null : { [key]: val }, go: chosen, on, horn: key === 'horn' ? val : null };
    });
    return { title: o.title, view: o.view, rows };
  }
  paints(a, key, title, cost) { return this.part(a, key, COLORS.map(([n, c]) => [n, cost, c, , c]), { title, sw: true }); }
  root(a) {
    const g = this.g, v = a.v, T = v.T, bike = T.bike, cop = v.police || T.police, bus = T.bus, full = !bike && !cop && !bus && v.geo?.spec, S = v.geo?.spec, sub = (n, node, d) => ({ n, r: '', d, go: () => this.push(node) }), is = (key, list, node, n) => ({ ...sub(n, node), r: find(list, a.fit[key] || 0)?.[0] });
    const motor = !T.pedal, perf = { title: 'Performance', rows: () => [['Engine', 'engine', ENGINE], full && ['Turbo', 'turbo', TURBO], ['Brakes', 'brakes', BRAKES], ['Tires', 'tires', TIRES], (full || cop) && ['Armor plating', 'armor', ARMOR]].filter(Boolean).map(([n, k, l]) => ({ ...is(k, l, this.part(a, k, l, { title: n, perf: true, view: k === 'brakes' || k === 'tires' ? 'wheel' : k === 'engine' || k === 'turbo' ? 'front' : null }), n), d: this.numbers(a, {}) })) };
    const colors = { title: 'Paint', rows: () => [sub('Color', this.paints(a, 'color', 'Color', bike ? 350 : 600)), !bike && is('finish', FINISH, this.part(a, 'finish', FINISH, { title: 'Finish' }), 'Finish'), !bike && is('two', TWO, this.part(a, 'two', TWO, { title: 'Two-tone' }), 'Two-tone'), a.fit.two && sub('Second color', this.paints(a, 'color2', 'Second color', 400))].filter(Boolean) };
    const wheels = { title: 'Wheels', view: 'wheel', rows: () => [is('rim', RIMS, this.part(a, 'rim', RIMS, { title: 'Wheel design', view: 'wheel' }), 'Design'), is('rimColor', RIMC, this.part(a, 'rimColor', RIMC, { title: 'Wheel color', view: 'wheel', sw: true }), 'Color')] };
    const tall = TALL.includes(v.type), fits = FITS[v.type], sp = fits && [['No spoiler', 0, 0], ...fits.map((k) => SPOILERS[k])]; if (v.type === 'sports' && sp) sp[0] = ['Factory spoiler', 0, 0];
    return { title: a.shop.name, root: true, rows: () => {
      const hurt = 1 - v.health / v.maxHealth, bent = Math.max(hurt, 0), cost = Math.max(50, Math.round(bent * 40) * 10);
      return [
        { n: 'Repair and respray', r: fmtMoney(QUICK), d: 'Straight panels and a new color, our pick. The police stop looking for this car.', go: () => { applyCar(v, { ...a.fit, health: 0, fuel: -1 }); if (this.quick(v)) { a.fit = { ...a.fit, color: v.color }; this.fitted(a, 'color', true); } } },
        { n: 'Repair only', r: bent < 0.01 ? 'No damage' : fmtMoney(cost), d: 'Keeps the paint. Does nothing about the police.', go: () => { if (bent < 0.01) return g.toast('Nothing to fix.'); if (this.pay(cost)) { repair(v); this.fitted(a, 'fix'); } } },
        !cop && motor && sub('Paint', colors), full && sub('Wheels', wheels),
        full && is('tint', TINTS, this.part(a, 'tint', TINTS, { title: 'Window tint' }), 'Window tint'), full && is('ride', RIDE, this.part(a, 'ride', tall ? RIDE : RIDE.slice(0, 3), { title: 'Ride height' }), 'Ride height'),
        full && sp && is('spoiler', sp, this.part(a, 'spoiler', sp, { title: 'Spoiler', view: 'back' }), 'Spoiler'), full && S.nose < 0.95 && is('lip', LIPS, this.part(a, 'lip', LIPS, { title: 'Front lip', view: 'front' }), 'Front lip'),
        full && { n: 'License plate', r: a.fit.plate || 'Standard', go: () => this.push({ title: 'License plate', view: 'plate', type: true, rows: () => [{ n: 'Fit this plate', r: fmtMoney(PLATE), go: () => this.plate(a) }, { n: 'Standard plate', r: a.fit.plate ? 'Free' : 'Fitted', go: () => { a.box.querySelector('input').value = ''; if (a.fit.plate) { a.fit = { ...a.fit, plate: '' }; this.fitted(a, 'plate'); } } }] }) },
        full && is('lamp', LAMPS, this.part(a, 'lamp', LAMPS, { title: 'Headlights', view: 'front', sw: true }), 'Headlights'), (full || bus) && is('horn', HORNS, this.part(a, 'horn', HORNS, { title: 'Horn' }), 'Horn'),
        motor && sub('Performance', perf), { n: 'Drive out', r: '', go: () => this.leave() },
      ].filter(Boolean);
    } };
  }
  numbers(a, more) { // real figures for this car with that part on it
    const d = { ...a.fit, ...more }, k = [d.engine, d.turbo, d.brakes, d.tires, d.armor].join(), M = a.nums ||= {}, q = M[k] ||= measure(a.v, d, { arcade: this.g.settings.assist === 'arcade' }), n = clean(a.v, d).armor || 0;
    return `0 to 60 in ${q.zero60 ? q.zero60.toFixed(1) + ' s' : 'never'}, top speed ${Math.round(q.top)} mph, stops from 60 in ${Math.round(q.stop)} ft.${n ? ` Takes ${Math.round(HULL[n] * 100 - 100)}% more damage.` : ''}`;
  }
  plate(a) {
    const i = a.box.querySelector('input'), t = plateText(i.value); if (!t) { i.focus(); return this.g.toast('Type up to seven letters and numbers.'); }
    if (t === a.fit.plate) return this.g.toast('Already fitted.'); if (!this.pay(PLATE)) return; a.fit = { ...a.fit, plate: t }; a.v.owned = true; this.fitted(a, 'plate');
  }
  push(node) { const a = this.act; let sel = node.rows().findIndex((r) => r.on); a.path.push({ node, sel: Math.max(0, sel) }); this.g.audio.ui(); this.draw(); }
  back() { const a = this.act; if (!a?.open) return; if (a.path.length < 2) return this.leave(); a.path.pop(); this.g.audio.ui(); this.show(null); this.draw(); }
  // put parts on the car to look at. Null: only what is paid for
  show(more) { const a = this.act, k = JSON.stringify(more || 0); if (k === a.shown) return; a.shown = k; applyCar(a.v, { ...a.fit, ...more, health: 0, fuel: -1 }); a.v.rest = 0; }
  fitted(a, key, quiet) {
    const g = this.g, m = a.man; a.shown = null; this.show(null); if (m) { m.idleAnim = 'tinker'; a.work = 1.8; }
    if (['color', 'color2', 'finish', 'two'].includes(key)) g.audio.burst({ dur: 0.9, freq: 5200, type: 'highpass', gain: 0.16 }); else g.audio.play('metal', { gain: 0.35, rate: 1.2 }); if (!quiet && R() < 0.35) g.hud.subtitle(`<b>${a.shop.who}:</b> ${R.pick(a.shop.says)}`, 2.6); a.nod = 1.6; this.draw();
  }
  draw() {
    const a = this.act, p = a.path.at(-1), rows = a.rows = p.node.rows(), b = a.box, old = b.querySelector('input')?.value; p.sel = clamp(p.sel, 0, rows.length - 1); b.textContent = '';
    const h = el('header', '', p.node.title); h.append(el('span', '', p.node.root ? a.v.T.name : a.path.length > 2 ? a.path.at(-2).node.title : a.shop.name)); b.append(h);
    if (p.node.type) { const i = el('input'); i.maxLength = 7; i.spellcheck = false; i.value = old ?? a.fit.plate ?? ''; const stop = (e) => { if (e.code === 'Escape') return; e.stopPropagation(); if (e.type === 'keydown' && (e.code === 'Enter' || e.code === 'NumpadEnter')) this.plate(a); if (e.type === 'keydown' && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) { i.blur(); this.move(e.code === 'ArrowDown' ? 1 : -1); } }; i.addEventListener('keydown', stop); i.addEventListener('keyup', (e) => { stop(e); this.g.input.keys.delete(e.code); }); i.oninput = () => { const t = plateText(i.value); this.show({ plate: t }); }; b.append(i); setTimeout(() => i.isConnected && i.focus(), 0); }
    const list = el('div', 'rows'); rows.forEach((r, i) => { const e = el('div', 'row' + (i === p.sel ? ' sel' : '')); if (r.sw) { const s = el('i'); s.style.background = r.sw; e.append(s); } e.append(el('span', '', r.n), el('em', '', r.r || '')); e.onmousemove = () => { if (p.sel !== i) this.pick(i, true); }; e.onclick = () => { this.pick(i, true); this.go(); }; list.append(e); }); b.append(list, a.foot = el('footer'));
    b.append(el('small', '', p.node.root ? 'Enter to choose, Esc or F to drive out' : 'Enter to choose, Esc to go back, F to drive out')); this.pick(p.sel);
  }
  pick(i, mouse) {
    const a = this.act, p = a.path.at(-1), r = a.rows[i], E = a.box.querySelectorAll('.row'); if (p.sel !== i) this.g.audio.ui(); const moved = p.sel !== i; E[p.sel]?.classList.remove('sel'); p.sel = i; E[i].classList.add('sel'); if (!mouse) E[i].scrollIntoView({ block: 'nearest' });
    a.foot.textContent = r.d || ''; if (!p.node.type) this.show(r.try && !r.on ? r.try : null); if (moved && r.horn) this.toot(r.horn);
  }
  move(d) { const a = this.act, n = a.rows.length; this.pick((a.path.at(-1).sel + d + n) % n); }
  go() { const a = this.act; if (!a?.open || this.g._fade) return; a.rows[a.path.at(-1).sel].go(); }
  run(dt) {
    const a = this.act, g = this.g, P = g.player, inp = g.input; if (!a) return; if (!a.open) { if (!g._fade || !P.vehicle) g.interact.endAct(); return; }
    if (inp.locked) inp.unlock(); if (this.hot()) return this.leave();
    if (a.work > 0 && (a.work -= dt) <= 0 && a.man) a.man.idleAnim = 'idle'; a.nod = Math.max(0, (a.nod || 0) - dt); P.ped.char.pose(dt, a.nod > 0 ? 'agree' : 'lookout', 0); P.control = true;
    if (g.phone.open || g._fade) return; const y = inp.gp()?.ly || 0, tilt = Math.abs(y) > 0.5 ? Math.sign(y) : 0, step = tilt !== a.tilt ? tilt : 0; a.tilt = tilt;
    if (inp.hit('ArrowDown', 'KeyS') || step > 0) this.move(1); else if (inp.hit('ArrowUp', 'KeyW') || step < 0) this.move(-1); else if (inp.hit('Enter', 'NumpadEnter', 'KeyE', 'ArrowRight')) this.go(); else if (inp.hit('Backspace', 'ArrowLeft')) this.back(); else if (inp.hit('KeyF')) this.leave();
  }
}
