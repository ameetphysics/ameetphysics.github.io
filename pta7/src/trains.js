// The subway: the Broad Street Line (orange, under Broad St) and the Market-Frankford Line (blue, under Market St).
// Every stop has a stair on the sidewalk. Going down borrows the machinery of a building (interiors.js): one room far
// outside the map, with an island platform and a track on either side. All stations are that same platform with its signs,
// colours and people changed. While you ride, your train stands still and the station and tunnel slide past it, so you can
// walk about in the car, and you step out through the same doors you came in by.
import * as THREE from 'three';
import { Builder, G as Geo } from './kit.js';
import { U } from './materials.js';
import { colliders, roadHalf } from './map.js';
import { heightAt, floors } from './city.js';
import { drawWithin } from './still.js';
import { R, clamp, angDiff, hyp } from './util.js';

const LINES = [
  { name: 'Broad Street Line', k: 'B', c: '#e06a1b', axis: 'x', ways: ['Northbound', 'Southbound'], stops: [['Cecil B. Moore', -800, 'Broad & Cecil B Moore'], ['Girard', -700, 'Broad & Girard'], ['Fairmount', -600, 'Broad & Fairmount'], ['Spring Garden', -500, 'Broad & Spring Garden'], ['Race-Vine', -300, 'Broad & Vine'], ['City Hall', 0, 'City Hall, south side', [12, 82, 1, 0]], ['Walnut-Locust', 200, 'Broad & Walnut', 'se'], ['Lombard-South', 500, 'Broad & South'], ['Ellsworth-Federal', 700, 'Broad & Washington'], ['Tasker-Morris', 800, 'South Broad']] },
  { name: 'Market-Frankford Line', k: 'L', c: '#1a6fb8', axis: 'z', ways: ['Westbound', 'Eastbound'], stops: [['30th St', -890, '30th St Station'], ['15th St', -100, 'Dilworth Park', [-82, 12, 0, 1]], ['13th St', 100, 'City Hall, east side', [82, -14, 0, -1]], ['11th St', 100, '11th & Market'], ['8th St', 300, '8th & Market'], ['5th St', 450, 'Independence Hall'], ['2nd St', 600, '2nd & Market']] },
];
const XFER = [[0, 5], [1, 1]]; // City Hall and 15th St are one station with a passage between them
const FARE = 2.5;

// the underground in metres from the middle of the platform. The platform is at height 0.
const Z0 = 3000, PW = 4.5, TZ = 6.15, WALL = 8.1, H = 3.5, PIT = -1.15, XA = -33, XB = 33, GX = -22, TUN = 173;
const TX = 4, CAR = 16, PITCH = 16.5, HALF = 24.75, DOORS = [-5.2, 0, 5.2], DW = 1.4, CEIL = 2.5;
const LANES = [-2.6, -1.3, 0, 1.3, 2.6], BENCH = [-12, 4, 20], COLS = [-16, -8, 0, 8, 16, 24];
const LEAP = 220, VMAX = 20, ACC = 5, RIDE = LEAP / VMAX + VMAX / ACC; // between two stops: metres, top speed, and the seconds it takes (15)
const run = (t) => { const a = VMAX / ACC, d = ACC * a * a / 2; if (t < a) return ACC * t * t / 2; if (t > RIDE - a) return LEAP - ACC * (RIDE - t) ** 2 / 2; return d + (t - a) * VMAX; };
// x and z of a point in a train car (front toward +x, doors on +z) to the room. Track 0 is north and runs east, track 1 south and west
const side = (k) => (k ? 1 : -1), dirOf = (k) => (k ? -1 : 1);
const seatsOf = (() => { const out = []; for (const c of [-1, 0, 1]) for (const [x, n] of [[-7, 1], [-2.6, 3], [2.6, 3], [7, 1]]) for (const z of [-1, 1]) for (let i = 0; i < n; i++) out.push({ x: c * PITCH + x + (i - (n - 1) / 2) * 1.05, z: z * 1.1, h: z > 0 ? Math.PI : 0 }); return out; })();

// ---------- surfaces, made once and shared ----------
let M = null;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
function tileTex(base, grout, n, vary, wide) { // glazed wall tiles or floor pavers, n across
  const c = canvas(256, 256), g = c.getContext('2d'), s = 256 / n, h = wide ? s / 2 : s; g.fillStyle = grout; g.fillRect(0, 0, 256, 256);
  for (let j = 0; j * h < 256; j++) for (let i = -1; i < n; i++) { const k = 1 - Math.random() * vary, x = i * s + (wide && j % 2 ? s / 2 : 0); g.fillStyle = `rgb(${base.map((v) => Math.round(v * k)).join()})`; for (const o of [0, 256]) g.fillRect(x + o + 1, j * h + 1, s - 2, h - 2); }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(40,34,26,${Math.random() * 0.06})`; g.fillRect(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 40, 2 + Math.random() * 60); } return tex(c, true);
}
function mats() {
  if (M) return M; const std = (o) => new THREE.MeshStandardMaterial(o), dots = canvas(64, 64), g = dots.getContext('2d'); g.fillStyle = '#d3a21f'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = '#a97e12'; g.beginPath(); g.arc(9 + i * 16, 9 + j * 16, 5, 0, 7); g.fill(); g.fillStyle = '#e9bc3e'; g.beginPath(); g.arc(8 + i * 16, 8 + j * 16, 4, 0, 7); g.fill(); }
  const tiles = tileTex([224, 222, 212], '#8f8b80', 8, 0.07, true), glaze = std({ map: tiles, emissiveMap: tiles, emissive: '#fff6e8', emissiveIntensity: 0.1, roughness: 0.32, vertexColors: true }); // a little of its own light stands in for the long rows of tubes
  const lit = (c, k) => { const t = tex(c); return std({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: k, roughness: 0.6 }); };
  M = { st: canvas(1024, 1024), car: canvas(1024, 256), head: canvas(1024, 1280) };
  return Object.assign(M, {
    vc: std({ vertexColors: true, roughness: 0.75 }), ceil: std({ vertexColors: true, roughness: 0.95, emissive: '#5c5850', emissiveIntensity: 0.22 }), steel: std({ vertexColors: true, roughness: 0.38, metalness: 0.35 }), glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    tile: glaze, floor: std({ map: tileTex([128, 122, 114], '#5d5952', 4, 0.14), roughness: 0.55, vertexColors: true }), tact: std({ map: tex(dots, true), roughness: 0.7, vertexColors: true }),
    line: std({ color: LINES[0].c, roughness: 0.42 }), line2: std({ color: LINES[1].c, roughness: 0.42 }), glass: std({ color: '#cfe0e4', transparent: true, opacity: 0.17, roughness: 0.05, depthWrite: false }), sign: lit(M.st, 0.75), carSign: lit(M.car, 0.85), headSign: lit(M.head, 0.9),
  });
}
const REG = { name: [0, 0, 1024, 128], a: [0, 128, 1024, 96], b: [0, 224, 1024, 96], col: [0, 320, 512, 64], exit: [512, 320, 512, 64], map: [0, 384, 1024, 256], xfer: [0, 640, 1024, 96], ad0: [0, 740, 256, 284], ad1: [256, 740, 256, 284], ad2: [512, 740, 256, 284], fare: [768, 740, 256, 284] };
const CREG = { led: [0, 0, 1024, 96], strip: [0, 96, 1024, 96], ad: [0, 192, 1024, 64] };
function face([x, y, w, h], W, HH, cw, ch) { const g = new THREE.PlaneGeometry(W, HH), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (x + 2 + u.getX(i) * (w - 4)) / cw, 1 - (y + h - 2 - u.getY(i) * (h - 4)) / ch); return g; }
function tiled(W, HH, s) { const g = new THREE.PlaneGeometry(W, HH), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * W / s, u.getY(i) * HH / s); return g; }
const font = (g, px, w = 600) => { g.font = `${w} ${px}px "Saira Condensed", sans-serif`; };
function fit(g, s, px, x, y, max, w = 600) { font(g, px, w); const m = g.measureText(s).width; if (m > max) font(g, px * max / m, w); g.fillText(s, x, y); }
const badge = (g, x, y, r, L) => { g.fillStyle = L.c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; font(g, r * 1.45, 700); g.fillText(L.k, x, y + r * 0.08); };

// ---------- the stair, seen from the street: worked out per pixel, so the pavement needs no hole cut in it ----------
const pitMat = () => (pitMat.m ||= new THREE.ShaderMaterial({
  uniforms: { uNight: U.uNight }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, toneMapped: false,
  vertexShader: 'attribute vec2 aL, aD; varying vec2 vL; varying vec3 vR; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vec3 r = w.xyz - cameraPosition; vL = aL; vR = vec3(dot(r.xz, aD), r.y, dot(r.xz, vec2(-aD.y, aD.x))); gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform float uNight; varying vec2 vL; varying vec3 vR;
    void main(){ vec3 d = normalize(vR); d.y = min(d.y, -1e-3); vec3 o = vec3(vL.x, 0., vL.y); const float RUN = .3, RISE = .19, HW = .76; float best = 1e5; int what = 0;
      float t = (sign(d.z) * HW - o.z) / (abs(d.z) < 1e-4 ? 1e-4 : d.z); if (t > 0.) { best = t; what = 1; }
      t = ((d.x > 0. ? 6.2 : .1) - o.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x); if (t > 0. && t < best) { best = t; what = 2; }
      t = -14. * RISE / d.y; if (t < best) { best = t; what = 3; }
      for (int i = 0; i < 14; i++) { float a = .1 + float(i) * RUN, y = -float(i + 1) * RISE; t = y / d.y; float u = o.x + d.x * t; if (t < best && u > a && u < a + RUN) { best = t; what = 4; }
        if (d.x < 0.) { t = (a - o.x) / d.x; float q = o.y + d.y * t; if (t > 0. && t < best && q > y && q < y + RISE) { best = t; what = 5; } } }
      vec3 p = o + d * best; float deep = -p.y; vec3 c = vec3(.36, .34, .31);
      if (what == 1 || what == 2) { vec2 q = what == 1 ? p.xy : p.zy; q /= vec2(.2, .1); q.x += .5 * mod(floor(q.y), 2.); vec2 f = fract(q); c = vec3(.56, .545, .5) * (.72 + .28 * step(.05, f.x) * step(.1, f.y)); if (what == 1) { float rail = p.y + (p.x - .1) * RISE / RUN - .78; c = mix(c, vec3(.16, .17, .18), smoothstep(.035, .02, abs(rail))); } }
      if (what == 4) { float u = fract((p.x - .1) / RUN); c = mix(c, vec3(.78, .56, .08), step(.82, u)); c *= .85 + .15 * step(.03, u); } if (what == 5) c *= .6;
      float day = (1. - uNight * .93) * exp(-deep * 1.1); vec3 L = vec3(.95, .97, 1.) * day * .95 + vec3(1., .93, .8) * (.1 + .85 * smoothstep(.3, 2.6, deep));
      gl_FragColor = vec4(c * L, 1.); }`,
}));

export class Trains {
  constructor(G) {
    this.g = G; this.on = false; this.line = 0; this.at = 0; this.stops = []; this.lanes = []; this.tr = []; this.folk = []; this.todo = []; this.seat = null; this.ride = null; this.walkT = null;
    LINES.forEach((L, l) => L.stops.forEach(([name, v, corner, at], i) => { const e = this.site(L, v, at); if (e) this.stops.push({ ...e, l, i, name, corner }); else console.warn('no room for a subway stair at', name); }));
    this.entrances(); G.events.on('lifeEnd', () => { this.stand(); this.walkT = null; if (G.player.control === this) G.player.control = null; });
  }
  get st() { return (this.g.state.trains ??= { rides: 0, fares: 0, jumped: 0 }); }
  stop(l, i) { return this.stops.find((s) => s.l === l && s.i === i); }

  // ---------- on the street ----------
  // a free stretch of sidewalk by the curb: 4.6 m for the stair and a clear step in front of it
  site(L, v, at) {
    if (Array.isArray(at)) { const [cx, cz, dx, dz] = at; return { cx, cz, dx, dz, x: cx - dx * 3, z: cz - dz * 3, nx: -dx, nz: -dz }; } // the ones around City Hall come up in its square
    const G = this.g, x = L.axis === 'x', far = (cx, cz) => !G.city.crowdSpots.some((s) => hyp(s.x - cx, s.z - cz) < (s.n < 4 ? 3.5 : 2.5)) && !G.missions.list.some((m) => hyp(m.x - cx, m.z - cz) < 6) && !G.interact.pretzels.some((p) => hyp(p.x - cx, p.z - cz) < 4);
    const clear = (a, o, l, w) => { const cx = x ? o : a, cz = x ? a : o, hx = x ? w : l, hz = x ? l : w; for (const p of [-1, 1]) for (const q of [-1, 1]) if (Math.abs(heightAt(cx + p * hx, cz + q * hz)) > 0.01) return false; return !colliders.query(cx, cz, 6).some((b) => b.x1 > cx - hx && b.x0 < cx + hx && b.z1 > cz - hz && b.z0 < cz + hz); };
    for (let d = v === 0 ? 34 : v % 100 ? 6 : 10; d < 49; d += 0.5) for (const s of [1, -1]) for (const w of [1, -1]) {
      if (at === 'se' && (s < 0 || w < 0)) continue; const a = v + s * d, o = w * (roadHalf(L.axis, 0) + 1.04); if (Math.abs(a) > (x ? 797 : 960) || !clear(a, o, 2.35, 0.95)) continue;
      for (const f of [-s, s]) if (clear(a - f * 3.3, o, 1, 0.7)) { const cx = x ? o : a, cz = x ? a : o; if (!far(cx, cz)) continue; const dx = x ? 0 : f, dz = x ? f : 0; return { cx, cz, dx, dz, x: cx - dx * 3, z: cz - dz * 3, nx: -dx, nz: -dz }; } // the steps go down toward (dx, dz); you stand at (x, z)
    }
    return null;
  }
  entrances() {
    const G = this.g, M = mats(), g = M.head.getContext('2d'); g.fillStyle = '#14171b'; g.fillRect(0, 0, 1024, 1280); g.textBaseline = 'middle';
    this.stops.forEach((s, n) => {
      const L = LINES[s.l], X = (n % 2) * 512, Y = (n >> 1) * 128; g.fillStyle = L.c; g.fillRect(X, Y, 512, 128); g.fillStyle = '#fff'; g.beginPath(); g.arc(X + 58, Y + 64, 40, 0, 7); g.fill(); g.fillStyle = L.c; g.textAlign = 'center'; font(g, 62, 700); g.fillText(L.k, X + 58, Y + 69); g.fillStyle = '#fff'; g.textAlign = 'left'; fit(g, s.name, 66, X + 114, Y + 50, 384, 700); fit(g, L.name, 32, X + 115, Y + 101, 384, 500);
      const ry = Math.atan2(-s.dz, s.dx), m0 = new THREE.Matrix4().compose(new THREE.Vector3(s.cx - s.dx * 2.2, 0, s.cz - s.dz * 2.2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)), B = new Builder(), at = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
      const put = (k, geo, c, u, y, v, r = 0) => B.add(k, geo, c, { matrix: at.compose(new THREE.Vector3(u, y, v), q.setFromEuler(e.set(0, r, 0)), one).premultiply(m0) }), box = (k, w, h, d, c, u, y, v) => put(k, Geo.box(w, h, d), c, u, y + h / 2, v), iron = '#2b2f33';
      for (const v of [-1, 1]) { box('vc', 4.5, 0.2, 0.14, '#8f8a80', 2.25, 0, v * 0.83); box('steel', 4.4, 0.05, 0.07, iron, 2.25, 1.02, v * 0.83); box('steel', 4.4, 0.03, 0.04, iron, 2.25, 0.28, v * 0.83); for (let u = 0.24; u < 4.4; u += 0.135) box('steel', 0.02, 0.76, 0.02, iron, u, 0.28, v * 0.83); for (const u of [0.06, 4.44]) box('steel', 0.1, 2.62, 0.1, iron, u, 0, v * 0.83); box('line', 4.7, 0.09, 0.03, '#fff', 2.25, 2.63, v * 0.955); }
      box('vc', 0.14, 0.2, 1.8, '#8f8a80', 4.44, 0, 0); box('steel', 0.07, 0.05, 1.6, iron, 4.44, 1.02, 0); for (let v = -0.68; v < 0.75; v += 0.135) box('steel', 0.02, 0.82, 0.02, iron, 4.44, 0.2, v);
      box('steel', 4.7, 0.4, 1.88, '#34393e', 2.25, 2.62, 0); box('steel', 4.9, 0.07, 2.08, '#22262a', 2.25, 3.02, 0); box('glow', 4.1, 0.02, 0.12, '#fff1d8', 2.25, 2.605, 0); box('vc', 0.5, 0.012, 1.5, '#c99b24', -0.35, 0.002, 0); // roof, light under it, yellow warning strip
      const cell = [X, Y, 512, 128]; put('headSign', face(cell, 1.62, 0.4, 1024, 1280), '#fff', -0.112, 2.82, 0, -Math.PI / 2); put('headSign', face(cell, 1.62, 0.4, 1024, 1280), '#fff', 4.612, 2.82, 0, Math.PI / 2); for (const v of [-1, 1]) put('headSign', face(cell, 1.62, 0.36, 1024, 1280), '#fff', 2.25, 2.86, v * 0.947, v > 0 ? 0 : Math.PI);
      s.mats = { ...M, line: s.l ? M.line2 : M.line }; const grp = B.build(s.mats); grp.traverse((o) => { if (o.isMesh && o.material !== M.steel && o.material !== M.vc) o.castShadow = false; });
      const p = new THREE.PlaneGeometry(4.3, 1.52); p.rotateX(-Math.PI / 2); p.translate(2.22, 0.016, 0); const P = p.attributes.position, l = new Float32Array(8), D = new Float32Array(8); for (let i = 0; i < 4; i++) { l[i * 2] = P.getX(i); l[i * 2 + 1] = P.getZ(i); D[i * 2] = s.dx; D[i * 2 + 1] = s.dz; } p.setAttribute('aL', new THREE.BufferAttribute(l, 2)); p.setAttribute('aD', new THREE.BufferAttribute(D, 2)); p.applyMatrix4(m0); grp.add(new THREE.Mesh(p, pitMat()));
      grp.updateMatrixWorld(true); grp.userData.still = true; G.scene.add(drawWithin(grp, 150));
      const hx = Math.abs(s.dx) * 2.28 + Math.abs(s.dz) * 0.92, hz = Math.abs(s.dz) * 2.28 + Math.abs(s.dx) * 0.92; colliders.add({ x0: s.cx - hx, x1: s.cx + hx, z0: s.cz - hz, z1: s.cz + hz, h: 1.3, kind: 'subway' }); G.city.lightSources.push({ x: s.cx - s.dx * 2, y: 2.9, z: s.cz - s.dz * 2, c: [1, 0.9, 0.74] });
    });
    M.headSign.map.needsUpdate = true;
  }
  icons() { return (this.marks ||= this.stops.map((s) => ({ x: s.cx, z: s.cz, c: LINES[s.l].c, t: LINES[s.l].k, small: true, label: s.name + ' station' }))); }
  brief() { return LINES.map((L) => ['The ' + L.name, 'Ride from ' + L.stops.map((s) => s[0]).join(', ') + '. $2.50, free transfer at City Hall.']); }
  stats() { return [['Subway rides', this.st.rides]]; }
  near() { const P = this.g.player, p = P.pos; if (P.vehicle || P.dead || this.g.inside || this.walkT) return null; for (const s of this.stops) if (Math.abs(s.x - p.x) < 1.7 && Math.abs(s.z - p.z) < 1.7) return s; return null; }

  // walk down the first steps while the picture fades, then stand at the foot of the stair
  goDown(s) {
    const G = this.g, P = G.player; if (G._fade || G.interiors.room) return; P.endGesture(); P.control = this; const u = { x: P.ped.pos.x, z: P.ped.pos.z };
    this.walkT = { t: 0, T: 0.95, anim: 'walk', sp: 1.7, x0: u.x, z0: u.z, x1: s.cx - s.dx * 1.35, z1: s.cz - s.dz * 1.35, sink: s }; G.audio.play?.('step', { gain: 0.3 });
  }
  arrive(s) {
    const G = this.g, P = G.player; this.line = s.l; this.at = s.i; this.paid = false;
    G.interiors.build({ x: s.x, z: s.z, nx: s.nx, nz: s.nz, kind: 'subway', id: 'subway', name: s.name + ' station', seed: 77 + s.i, build: (room) => this.build(room) }); // sets the lights, camera and exit like any building
    const r = this.rm; r.exit = { x: XA + 0.6, z: Z0 }; G.camera.far = 260; G.camera.updateProjectionMatrix(); G.inside.trains = true; P.control = null;
    P.ped.setPos(XA + 1.6, Z0, Math.PI / 2); G.camRig.yaw = -Math.PI / 2 - 0.12; G.camRig.pitch = 0.12; const o = P.leads[P.other()].ped; if (o.pos.z > 2000) o.setPos(XA + 0.9, Z0 + 1, Math.PI / 2);
    this.setStop(s.i); this.people(); this.tr[0].wait = 1; this.tr[1].wait = 15;
  }

  // ---------- underground ----------
  build(room) {
    const G = this.g; mats(); this.rm = room; this.on = true; this.off = 0; this.ride = null; this.seat = null; this.folk = []; this.todo = []; this.lanes = []; this.stBoxes = []; this.clackAt = 0;
    room.size(66, 17, H, { wall: '#ddd', floor: 'tile' }); room.shell = () => {};
    this.S = new THREE.Group(); room.grp.add(this.S); this.shellOf(room); this.fareHall(room); this.trains(room);
    floors.under = (x, z) => this.floor(x, z - Z0); const dispose = room.dispose; room.dispose = () => { this.quit(); dispose.call(room); };
  }
  // how high the ground is down here
  floor(x, z) {
    const a = Math.abs(z); if (this.off) return 0; if (x < XA) return clamp((XA - x) * 0.6, 0, 3); if (a < PW || x < GX) return 0;
    const T = this.tr[z > 0 ? 1 : 0]; return T && T.x === 0 && T.shown && Math.abs(x - TX) < HALF + 0.3 && a < TZ + 1.5 ? 0 : PIT;
  }
  wall(x0, x1, z0, z1, h = H, y0) { const b = { x0, x1, z0: Z0 + z0, z1: Z0 + z1, h, kind: 'room' }; if (y0 !== undefined) b.y0 = y0; colliders.add(b); this.rm.boxes.push(b); this.stBoxes.push(b); return b; }
  shellOf(room) {
    const B = new Builder(), box = (k, w, h, d, c, x, y, z, ry) => B.box(k, w, h, d, c, x, y + h / 2, z, ry), W = '#fff', put = (k, geo, x, y, z, ry = 0, c = W) => B.add(k, geo, c, { pos: [x, y, z], rot: [0, ry, 0] }), flat = (k, w, d, s, x, y, z, up = 1, c = W) => B.add(k, tiled(w, d, s), c, { pos: [x, y, z], rot: [-up * Math.PI / 2, 0, 0] }), sg = (r, w, h, x, y, z, ry) => put('sign', face(REG[r], w, h, 1024, 1024), x, y, z, ry), hall = GX - XA, len = XB - GX, mid = (GX + XB) / 2;
    flat('floor', 66, PW * 2, 2.4, 0, 0, 0); flat('ceil', 66, WALL * 2, 4, 0, H, 0, -1, '#a5a198'); for (const s of [-1, 1]) { flat('tact', len, 0.62, 0.32, mid, 0.006, s * (PW - 0.31)); box('vc', len, 0.02, 0.07, '#e8e4d8', mid, 0.003, s * (PW - 0.68)); }
    for (let x = -32; x <= 32; x += 8) box('ceil', 0.5, 0.28, WALL * 2, '#8f8b82', x, H - 0.28, 0);
    for (const s of [-1, 1]) {
      const ry = s > 0 ? Math.PI : 0; put('tile', tiled(66, H - PIT, 1.6), 0, (H + PIT) / 2, s * WALL, ry); box('line', 66, 0.34, 0.03, W, 0, 1.95, s * (WALL - 0.015)); box('vc', 66, 0.5, 0.06, '#3b3a38', 0, PIT, s * (WALL - 0.03));
      for (const x of [-16, 4, 24]) sg('name', 4.4, 0.55, x, 1.45, s * (WALL - 0.03), ry); ['ad0', 'ad1', 'ad2'].forEach((a, i) => { const x = [-9, 11, 17][i] + s * 2; box('steel', 1.5, 1.66, 0.05, '#4a4f55', x, 0.0, s * (WALL - 0.02)); sg(a, 1.38, 1.53, x, 0.83, s * (WALL - 0.052), ry); });
      box('vc', len, -PIT, 0.12, '#6b675f', mid, PIT, s * (PW - 0.07)); // platform edge
      put('tile', tiled(hall, H, 1.6), XA + hall / 2, H / 2, s * PW, ry); put('tile', tiled(hall, H - PIT, 1.6), XA + hall / 2, (H + PIT) / 2, s * (PW + 0.1), s > 0 ? 0 : Math.PI); put('tile', tiled(0.1, H - PIT, 1.6), GX, (H + PIT) / 2, s * (PW + 0.05), Math.PI / 2); box('line', hall, 0.34, 0.03, W, XA + hall / 2, 1.95, s * (PW - 0.015));
      box('glow', len - 2, 0.05, 0.16, '#f4f7ff', mid, H - 0.36, s * 2.7); box('steel', len - 2, 0.07, 0.3, '#5b5f63', mid, H - 0.31, s * 2.7);
      // hanging signs over each edge
      for (const x of [-14, 18]) { box('steel', 3.3, 0.36, 0.09, '#16191d', x, 2.62, s * 2.1); for (const q of [-1.4, 1.4]) box('steel', 0.04, 0.55, 0.04, '#16191d', x + q, 2.95, s * 2.1); for (const f of [-1, 1]) sg(s > 0 ? 'b' : 'a', 3.2, 0.3, x, 2.8, s * 2.1 + f * 0.05, f > 0 ? 0 : Math.PI); }
      // tracks and tunnel. Ribs and lamps repeat every 5 and 10 m, so one tunnel can follow another without a seam
      const T = s * TZ; box('vc', TUN * 2, 0.1, 3.7, '#26231f', 0, PIT - 0.1, T); for (const r of [-0.72, 0.72]) { box('steel', TUN * 2, 0.16, 0.08, '#8b8d90', 0, PIT + 0.06, T + r); } box('vc', TUN * 2, 0.1, 0.16, '#6d5a26', 0, PIT + 0.18, T + s * 1.45); for (let x = -TUN + 1; x < TUN; x += 1.25) box('vc', 0.24, 0.08, 2.3, '#3a2f25', x, PIT, T);
      for (const e of [-1, 1]) {
        const n = TUN - XB, c = e * (XB + n / 2); put('vc', tiled(n, H - PIT, 4), c, (H + PIT) / 2, s * WALL, ry, '#33312e'); put('vc', tiled(n, H - PIT, 4), c, (H + PIT) / 2, s * PW, s > 0 ? 0 : Math.PI, '#33312e'); flat('vc', n, WALL - PW, 4, c, H - 0.2, s * (WALL + PW) / 2, -1, '#24221f'); put('vc', tiled(WALL - PW, 5, 4), e * TUN, 1, s * (WALL + PW) / 2, -e * Math.PI / 2, '#000');
        for (let x = 35; x < TUN; x += 5) { box('vc', 0.4, H - PIT, 0.12, '#4a4742', e * x, PIT, s * (WALL - 0.06)); box('vc', 0.4, H - PIT, 0.12, '#4a4742', e * x, PIT, s * (PW + 0.06)); } for (let x = 40; x < TUN; x += 10) for (const z of [WALL - 0.1, PW + 0.1]) box('glow', 0.7, 0.12, 0.07, '#ffe2ae', e * (x - 2.5), 2.1, s * z);
        for (const y of [0.6, 0.8, 1.05]) box('vc', n, 0.06, 0.06, '#55504a', c, y, s * (WALL - 0.13)); box('steel', 0.14, H - PIT, WALL - PW, '#d9b02c', e * XB, H - 0.34, s * (WALL + PW) / 2); this.wall(e > 0 ? XB + 0.6 : XA - 1.4, e > 0 ? XB + 1.4 : XA - 0.6, s > 0 ? PW : -WALL, s > 0 ? WALL : -PW, H + 1);
      }
      this.wall(XA - 6, XB + 2, s > 0 ? WALL : -WALL - 1, s > 0 ? WALL + 1 : -WALL, H + 1); this.wall(XA - 1, GX, s > 0 ? PW : -PW - 0.12, s > 0 ? PW + 0.12 : -PW, H + 1);
    }
    for (const x of COLS) { box('tile', 0.5, H, 0.5, '#e8e6dc', x, 0, 0); box('line', 0.53, 0.3, 0.53, W, x, 2.36, 0); box('vc', 0.58, 0.16, 0.58, '#3b3a38', x, 0, 0); for (const f of [0, 1]) sg('col', 0.5, 0.0625 * 1.6, x, 2.2, (f ? -1 : 1) * 0.262, f * Math.PI); this.wall(x - 0.28, x + 0.28, -0.28, 0.28); }
    for (const x of BENCH) { for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) box('vc', 2.6, 0.035, 0.09, '#7d5533', x, 0.42, s * (0.12 + i * 0.105)); for (let i = 0; i < 3; i++) box('vc', 2.6, 0.09, 0.03, '#7d5533', x, 0.55 + i * 0.12, s * 0.06); } for (const q of [-1.2, 0, 1.2]) { box('steel', 0.06, 0.9, 0.06, '#2b2f33', x + q, 0, 0); box('steel', 0.05, 0.05, 0.92, '#2b2f33', x + q, 0.37, 0); } this.wall(x - 1.32, x + 1.32, -0.36, 0.36, 0.95); }
    for (const x of [28, 13]) { B.add('steel', Geo.cyl(0.24, 0.21, 0.85, 14), '#3d5146', { pos: [x, 0.42, 0] }); B.add('steel', Geo.cyl(0.27, 0.27, 0.07, 14), '#26332c', { pos: [x, 0.87, 0] }); this.wall(x - 0.25, x + 0.25, -0.25, 0.25, 0.9); }
    // line map on a stand by the gates
    for (const q of [-1.2, 1.2]) box('steel', 0.08, 2, 0.08, '#2b2f33', -18.6 + q, 0, 0); box('steel', 2.7, 0.78, 0.07, '#16191d', -18.6, 1.2, 0); for (const f of [0, 1]) sg('map', 2.6, 0.65, -18.6, 1.59, (f ? -1 : 1) * 0.04, f * Math.PI); this.wall(-19.95, -17.25, -0.1, 0.1, 2);
    // far end: tile, or the passage to the other line
    put('tile', tiled(PW * 2, H, 1.6), XB, H / 2, 0, -Math.PI / 2); box('line', 0.03, 0.34, PW * 2, W, XB - 0.015, 2.72, 0); this.wall(XB, XB + 1, -PW, PW, H + 1);
    this.wall(XA - 6, XB, -WALL, WALL, H + 2, H - 0.05);
    const grp = B.build(mats(), { shadows: false, receive: false }); this.S.add(grp);
    const X = new Builder(), xb = (k, w, h, d, c, x, y, z) => X.box(k, w, h, d, c, x, y + h / 2, z); xb('glow', 0.02, 2.2, 2.6, '#8d877a', XB - 0.03, 0, 0); for (let i = 0; i < 5; i++) xb('glow', 0.02, 0.025, 2.6, '#57524a', XB - 0.045, 0.16 + i * 0.16, 0); xb('glow', 0.02, 0.1, 1.6, '#fff4dc', XB - 0.05, 2.0, 0); for (const s of [-1, 1]) { xb('steel', 0.12, 2.3, 0.14, '#4a4f55', XB - 0.06, 0, s * 1.36); xb('steel', 0.05, 0.05, 0.05, '#c9ced2', XB - 0.1, 0.95, s * 1.2); } xb('steel', 0.12, 0.12, 2.86, '#4a4f55', XB - 0.06, 2.24, 0); X.add('sign', face(REG.xfer, 3.2, 0.3, 1024, 1024), '#fff', { pos: [XB - 0.05, 2.54, 0], rot: [0, -Math.PI / 2, 0] });
    this.S.add(this.xfer = X.build(mats(), { shadows: false, receive: false }));
    for (let x = -30; x <= 30; x += 7.5) for (const s of [-1, 1]) room.lights.push({ bx: x, x, y: 2.9, z: Z0 + s * 2.4, c: [0.93, 0.97, 1], k: 13 });
  }
  fareHall(room) {
    const B = new Builder(), box = (k, w, h, d, c, x, y, z, ry) => B.box(k, w, h, d, c, x, y + h / 2, z, ry), W = '#fff', sg = (r, w, h, x, y, z, ry) => B.add('sign', face(REG[r], w, h, 1024, 1024), W, { pos: [x, y, z], rot: [0, ry, 0] }), wallT = (w, h, x, y, z, ry) => B.add('tile', tiled(w, h, 1.6), W, { pos: [x, y, z], rot: [0, ry, 0] });
    // the stair up to the street
    for (const s of [-1, 1]) { wallT(PW - 1.9, H, XA, H / 2, s * (PW + 1.9) / 2, Math.PI / 2); wallT(6, 6.4, XA - 3, 3.2, s * 1.9, s > 0 ? Math.PI : 0); B.add('steel', Geo.cyl(0.025, 0.025, 6.2, 8), '#aab0b5', { pos: [XA - 2.6, 2.4, s * 1.82], rot: [0, 0, Math.PI / 2 - Math.atan(0.6)] }); this.wall(XA - 6, XA, s > 0 ? 1.9 : -PW, s > 0 ? PW : -1.9, H + 3); }
    wallT(3.8, H - 2.75, XA, (H + 2.75) / 2, 0, Math.PI / 2); for (let i = 0; i < 18; i++) { box('vc', 0.3, 0.18 * (i + 1), 3.8, '#8b867c', XA - 0.15 - i * 0.3, 0, 0); box('vc', 0.05, 0.012, 3.8, '#c99b24', XA - 0.03 - i * 0.3, 0.18 * (i + 1), 0); }
    B.add('vc', new THREE.PlaneGeometry(7.2, 3.8), '#77746d', { matrix: new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2, -Math.atan(0.58), 0, 'YXZ')).setPosition(XA - 3, 4.5, 0) }); const n = this.g.env.night, day = new THREE.Color('#dfe9f2').lerp(new THREE.Color('#1c2438'), n).getStyle(); box('glow', 0.05, 4, 3.8, day, XA - 5.6, 3.1, 0); this.wall(XA - 5.9, XA - 5.2, -2, 2, 9);
    box('steel', 0.1, 0.34, 3.2, '#16191d', XA + 0.12, 2.42, 0); sg('exit', 2.6, 0.325, XA + 0.18, 2.59, 0, Math.PI / 2); box('glow', 6, 0.05, 0.2, '#f4f7ff', -27.5, H - 0.36, 0);
    // attendant's booth and the fare machine
    const bx = -26.2; box('steel', 2.9, 0.98, 1.5, '#39434d', bx, 0, 3.7); box('steel', 3.0, 0.06, 1.7, '#8d949a', bx, 0.98, 3.64); for (const q of [-1.42, 0, 1.42]) box('steel', 0.07, 1.5, 0.07, '#5a6168', bx + q, 1.02, 2.98); box('steel', 3, 0.3, 1.55, '#39434d', bx, 2.5, 3.7); box('line', 3.02, 0.1, 0.03, W, bx, 2.48, 2.92); B.add('glass', new THREE.BoxGeometry(2.8, 1.46, 0.02), W, { pos: [bx, 1.76, 2.98] }); box('glow', 2.4, 0.03, 0.2, '#fff1d8', bx, 2.47, 3.6); B.add('sign', face([512, 0, 10, 10], 0.01, 0.01, 1024, 1024), W, { pos: [bx, 0.2, 4.4] }); this.wall(bx - 1.5, bx + 1.5, 2.9, 4.5, H);
    for (const x of [-28, -25.6]) { box('steel', 0.9, 1.9, 0.5, '#2f5f8f', x, 0, -4.22); sg('fare', 0.74, 0.82, x, 1.32, -3.965, 0); box('vc', 0.5, 0.1, 0.05, '#121416', x, 0.55, -3.96); box('glow', 0.2, 0.03, 0.02, '#58d68a', x + 0.2, 0.78, -3.96); this.wall(x - 0.47, x + 0.47, -4.5, -3.94, 1.9); }
    // gates: five lanes between cabinets, glass at the sides
    for (const z of [-3.25, -1.95, -0.65, 0.65, 1.95, 3.25]) { box('steel', 1.5, 0.98, 0.3, '#a9afb4', GX, 0, z); box('steel', 1.54, 0.05, 0.34, '#3a3f45', GX, 0.98, z); box('line', 1.3, 0.12, 0.31, W, GX, 0.7, z); box('glow', 0.16, 0.012, 0.16, '#7fc4ff', GX - 0.55, 1.03, z); this.wall(GX - 0.77, GX + 0.77, z - 0.17, z + 0.17, 1.05); }
    for (const s of [-1, 1]) { B.add('glass', new THREE.BoxGeometry(0.04, 1.5, 1.05), W, { pos: [GX, 0.85, s * 3.95] }); box('steel', 0.06, 0.06, 1.1, '#6b7177', GX, 1.6, s * 3.95); this.wall(GX - 0.06, GX + 0.06, s > 0 ? 3.4 : -PW, s > 0 ? PW : -3.4, 1.7); }
    this.S.add(B.build(mats(), { shadows: false, receive: false })); const pg = new THREE.BoxGeometry(0.05, 0.72, 0.92); this.pad ||= new THREE.MeshStandardMaterial({ color: '#d7603a', transparent: true, opacity: 0.55, roughness: 0.2 });
    for (const z of LANES) { const m = new THREE.Mesh(pg, this.pad); m.position.set(GX, 0.66, z); this.S.add(m); const b = this.wall(GX - 0.1, GX + 0.1, z - 0.5, z + 0.5, 1.02); this.lanes.push({ z, m, b, t: 0, k: 0 }); }
  }
  // both trains share one set of meshes, three cars long. Front is +x and the working doors are on +z
  trains(room) {
    const B = new Builder(), box = (k, w, h, d, c, x, y, z) => B.box(k, w, h, d, c, x, y + h / 2, z), W = '#fff', sk = '#b9bdc0', inn = '#d9d6cc', dk = '#23262a', plane = (r, w, h, x, y, z, ry) => B.add('carSign', face(CREG[r], w, h, 1024, 256), W, { pos: [x, y, z], rot: [0, ry, 0] });
    const solid = [], sol = (x, z, w, d, h = CEIL, y0) => solid.push([x, z, w, d, h, y0]), segs = [[-8, -5.9], [-4.5, -0.7], [0.7, 4.5], [5.9, 8]], leaf = [new Builder(), new Builder()];
    for (const c of [-1, 0, 1]) {
      const o = c * PITCH; box('vc', CAR, 0.06, 2.9, '#45474a', o, -0.06, 0); box('vc', CAR, 0.4, 2.7, dk, o, -0.5, 0); for (const b of [-5.2, 5.2]) { box('vc', 2.6, 0.35, 1.9, '#17191b', o + b, -0.95, 0); for (const w of [-0.85, 0.85]) for (const s of [-0.72, 0.72]) B.add('steel', Geo.cyl(0.4, 0.4, 0.12, 14), '#5a5d60', { pos: [o + b + w, -0.68, s], rot: [Math.PI / 2, 0, 0] }); }
      box('ceil', CAR, 0.04, 2.86, '#dedbd2', o, CEIL, 0); box('steel', CAR, 0.16, 3, sk, o, CEIL + 0.04, 0); box('steel', CAR - 0.1, 0.12, 2.5, '#9a9ea1', o, CEIL + 0.2, 0); for (const s of [-0.62, 0.62]) { box('glow', CAR - 1, 0.025, 0.16, '#f7f8ff', o, CEIL - 0.03, s); box('steel', CAR - 1.6, 0.035, 0.035, '#c9ced2', o, 1.98, s * 1.05); }
      for (const s of [-1, 1]) {
        for (const [a, b] of segs) {
          const w = b - a, x = o + (a + b) / 2; box('steel', w, 0.95, 0.05, sk, x, -0.1, s * 1.475); box('vc', w, 0.82, 0.04, inn, x, 0, s * 1.43); box('line', w, 0.16, 0.012, W, x, 0.62, s * 1.503); box('steel', w, 0.62, 0.05, sk, x, 1.9, s * 1.475); box('vc', w, 0.62, 0.04, inn, x, 1.88, s * 1.43); for (const e of [a, b]) box('steel', 0.24, 1.1, 0.1, sk, o + e + (e === a ? 0.12 : -0.12), 0.82, s * 1.45); if (w > 3) box('steel', 0.09, 1.1, 0.08, sk, x, 0.82, s * 1.45); B.add('glass', new THREE.BoxGeometry(w - 0.4, 1.08, 0.015), W, { pos: [x, 1.36, s * 1.46] });
          sol(x, s * 1.47, w, 0.12); const n = w > 3 ? 3.3 : 1.5; box('vc', n, 0.09, 0.44, '#2f4f78', x, 0.38, s * 1.18); box('vc', n, 0.4, 0.06, '#2f4f78', x, 0.46, s * 1.38); box('steel', n, 0.38, 0.05, '#8d9296', x, 0, s * 1.36); for (let i = 1; i < Math.round(n / 1.05); i++) box('vc', 0.03, 0.42, 0.42, '#24405f', x - n / 2 + i * n / Math.round(n / 1.05), 0.46, s * 1.2); sol(x, s * 1.2, n, 0.48, 0.5);
          for (const e of [-1, 1]) if (Math.abs(x + e * n / 2 - o) < 7) { box('steel', 0.035, CEIL, 0.035, '#d2d6da', x + e * (n / 2 + 0.06), 0, s * 0.98); box('glass', 0.02, 0.8, 0.4, W, x + e * (n / 2 + 0.06), 0.4, s * 1.2); }
          if (w > 3) plane('ad', 3.2, 0.2, x, 2.24, s * 1.405, s > 0 ? Math.PI : 0);
        }
        for (const d of DOORS) { box('steel', DW, 0.4, 0.09, sk, o + d, 2.1, s * 1.455); plane(d ? 'strip' : 'led', 1.36, d ? 0.13 : 0.13, o + d, 2.3, s * 1.405, s > 0 ? Math.PI : 0);
          for (const q of [-1, 1]) { const L = s > 0 ? leaf[q > 0 ? 1 : 0] : B, x = o + d + q * DW / 4, put = (w, h, dx, y) => L.box('steel', w, h, 0.05, '#c6cacc', x + dx, y + h / 2, s * 1.47); put(0.7, 0.85, 0, -0.08); put(0.7, 0.3, 0, 1.8); for (const e of [-1, 1]) put(0.12, 1.05, e * 0.29, 0.76); L.add('glass', new THREE.BoxGeometry(0.46, 1.05, 0.012), W, { pos: [x, 1.28, s * 1.47] }); L.box('line', 0.7, 0.16, 0.012, W, x, 0.7, s * 1.503); } if (s < 0) sol(o + d, -1.47, DW, 0.12); }
      }
      for (const x of [-2.6, 2.6]) { box('steel', 0.04, CEIL, 0.04, '#d2d6da', o + x, 0, 0); sol(o + x, 0, 0.07, 0.07); }
      for (const e of [-1, 1]) { const x = o + e * 7.97; for (const s of [-1, 1]) { box('steel', 0.08, CEIL, 1.02, sk, x, 0, s * 0.96); box('vc', 0.02, CEIL, 1.0, inn, x - e * 0.05, 0, s * 0.94); } box('steel', 0.08, 0.95, 0.94, sk, x, 0, 0); box('steel', 0.08, 0.5, 0.94, sk, x, 2, 0); B.add('glass', new THREE.BoxGeometry(0.015, 1.05, 0.9), W, { pos: [x, 1.47, 0] }); sol(o + e * 8, 0, 0.16, 3); }
      if (c < 1) box('vc', PITCH - CAR, 2.2, 1.3, '#141517', o + PITCH / 2, 0.02, 0);
    }
    // the ends: dark mask, two headlights and the line's letter in front, red lamps behind
    for (const e of [-1, 1]) { const x = e * (HALF - 0.22); box('steel', 0.06, 1.1, 0.95, '#0e1113', x + e * 0.02, 0.92, -0.98); box('steel', 0.06, 1.1, 0.95, '#0e1113', x + e * 0.02, 0.92, 0.98); box('line', 0.07, 0.24, 2.9, W, x, 0.5, 0); box('steel', 0.3, 0.3, 2.4, dk, x + e * 0.12, -0.45, 0); for (const s of [-1, 1]) B.add('glow', Geo.cyl(0.13, 0.13, 0.08, 16), e > 0 ? '#fffbe9' : '#d8200f', { pos: [x + e * 0.03, 0.22, s * 1.05], rot: [0, 0, Math.PI / 2] }); box('glow', 0.05, 0.2, 1.3, e > 0 ? '#ffb24a' : '#3a2410', x + e * 0.01, 2.13, 0); }
    sol(0, 0, HALF * 2, 3.1, 3, CEIL - 0.02); const body = B.build(mats(), { shadows: false, receive: false }), L = leaf.map((b) => b.build(mats(), { shadows: false, receive: false }));
    this.tr = [0, 1].map((k) => {
      const g = new THREE.Group(), q = body.clone(), lv = L.map((l) => l.clone()); g.add(q, ...lv); g.rotation.y = k ? Math.PI : 0; g.position.set(TX, 0, side(k) * TZ); g.visible = false; room.grp.add(g); const f = dirOf(k);
      const add = (x, z, w, d, h, y0) => { const b = { x0: TX + f * x - w / 2, x1: TX + f * x + w / 2, z0: Z0 + side(k) * TZ + f * z - d / 2, z1: Z0 + side(k) * TZ + f * z + d / 2, h, kind: 'room', off: true }; if (y0) b.y0 = y0; colliders.add(b); room.boxes.push(b); return b; };
      const boxes = solid.map((s) => add(...s)), doors = []; for (const c of [-1, 0, 1]) for (const d of DOORS) doors.push(add(c * PITCH + d, 1.47, DW, 0.12, CEIL));
      const lights = [-1, 0, 1].flatMap((c) => [-4, 4].map((x) => ({ x: TX + c * PITCH + x, y: 2.15, z: Z0 + side(k) * TZ, c: [0.97, 0.98, 1], k: 6, off: true }))), beam = { x: 0, y: 0.6, z: Z0 + side(k) * TZ, c: [1, 0.95, 0.8], k: 22, off: true }; room.lights.push(...lights, beam);
      return { k, g, lv, boxes, doors, lights, beam, x: 0, v: 0, shown: false, mode: 'away', wait: 9, t: 0, open: 0, used: new Set() };
    });
  }
  // new signs, colours and place on the map for the stop the platform now stands for
  setStop(i) {
    const G = this.g, L = LINES[this.line], O = LINES[1 - this.line], n = L.stops.length, s = this.stop(this.line, i); this.at = i; this.cross = XFER[this.line][1] === i; this.xfer.visible = this.cross;
    this.S.traverse((o) => { if (o.isMesh && (o.material === M.line || o.material === M.line2)) o.material = this.line ? M.line2 : M.line; }); for (const T of this.tr) T.g.traverse((o) => { if (o.isMesh && (o.material === M.line || o.material === M.line2)) o.material = this.line ? M.line2 : M.line; });
    const g = M.st.getContext('2d'), bg = '#14171b', plate = (r) => { const [x, y, w, h] = REG[r]; g.fillStyle = bg; g.fillRect(x, y, w, h); g.fillStyle = '#fff'; g.textBaseline = 'middle'; return [x, y, w, h]; }; g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024);
    { const [x, y, w, h] = plate('name'); g.textAlign = 'center'; fit(g, s.name, 104, x + w / 2, y + h / 2 + 6, w - 60, 700); }
    for (const [r, k] of [['a', 0], ['b', 1]]) { const [x, y, , h] = plate(r), last = k ? i === 0 : i === n - 1, to = k ? 0 : n - 1; badge(g, x + 60, y + h / 2, 36, L); g.textAlign = 'left'; g.fillStyle = '#fff'; fit(g, last ? 'Last stop. No passengers' : `${L.ways[k ? 0 : 1]} to ${L.stops[to][0]}`, 64, x + 118, y + h / 2 + 4, 880); }
    { const [x, y, w, h] = plate('col'); g.textAlign = 'center'; fit(g, s.name, 50, x + w / 2, y + h / 2 + 3, w - 20); } { const [x, y, w, h] = plate('exit'); g.textAlign = 'center'; fit(g, 'Exit to ' + s.corner, 44, x + w / 2, y + h / 2 + 3, w - 24); }
    { const [x, y, w, h] = plate('xfer'); badge(g, x + 60, y + h / 2, 36, O); g.textAlign = 'left'; g.fillStyle = '#fff'; fit(g, `${O.name}, free transfer`, 64, x + 118, y + h / 2 + 4, 880); }
    { const [x, y, w] = REG.map; g.fillStyle = '#f3f0e6'; g.fillRect(...REG.map); g.textAlign = 'left'; g.fillStyle = '#17191c'; font(g, 38, 700); g.fillText(L.name, x + 34, y + 34); this.diagram(g, L, x + 60, y + 175, w - 150, i, '#17191c', 27); }
    const ad = (r, b, f, lines, a) => { const [x, y, w, h] = REG[r]; g.fillStyle = b; g.fillRect(x, y, w, h); g.fillStyle = a; g.beginPath(); g.arc(x + w / 2, y + h * 0.36, 62, 0, 7); g.fill(); g.fillStyle = f; g.textAlign = 'center'; lines.forEach((t, k) => fit(g, t, k ? 24 : 44, x + w / 2, y + h * 0.7 + k * 38, w - 24, k ? 500 : 700)); };
    ad('ad0', '#7a1f1a', '#f7ead0', ["Pops' Steaks", "Wit' or witout, since '66"], '#e8b23a'); ad('ad1', '#17395c', '#f2efe6', ['Liberty Dental', 'We fix South Philly smiles'], '#e9e4d6'); ad('ad2', '#e7dfca', '#22303a', ['Wooder ice', 'Mango is back at Seger Park'], '#e08a2a');
    { const [x, y, w, h] = REG.fare; g.fillStyle = '#0f2f4d'; g.fillRect(x, y, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; fit(g, 'Fare card', 50, x + w / 2, y + 62, w - 20, 700); fit(g, 'One ride $2.50', 36, x + w / 2, y + 124, w - 30); fit(g, 'Tap at the gate', 30, x + w / 2, y + 240, w - 30, 500); g.fillStyle = L.c; g.fillRect(x + 40, y + 158, w - 80, 46); }
    M.sign.map.needsUpdate = true; this.board(s.name);
    const r = this.rm, d = G.inside.door; d.x = r.door.x = s.x; d.z = r.door.z = s.z; r.door.nx = s.nx; r.door.nz = s.nz; G.inside.name = r.name = s.name + ' station'; // where the map, a save and the way out put you
  }
  diagram(g, L, x, y, w, here, ink, px) {
    const n = L.stops.length, dx = w / (n - 1); g.fillStyle = L.c; g.fillRect(x, y - 6, w, 12); L.stops.forEach(([s], k) => { const X = x + k * dx; g.fillStyle = k === here ? '#f2b632' : '#fff'; g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.arc(X, y, k === here ? 14 : 10, 0, 7); g.fill(); g.stroke(); g.save(); g.translate(X + 2, y - 22); g.rotate(-0.5); g.textAlign = 'left'; g.fillStyle = ink; font(g, px, k === here ? 700 : 500); g.fillText(s, 0, 0); g.restore(); });
  }
  // the screens in the cars
  board(text) {
    if (this.led === this.line + text) return; this.led = this.line + text; const g = M.car.getContext('2d'), L = LINES[this.line], n = L.stops.length; g.textBaseline = 'middle'; g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, 1024, 96); g.fillStyle = '#ffb23e'; g.textAlign = 'center'; fit(g, text, 76, 512, 52, 990);
    g.fillStyle = '#f3f0e6'; g.fillRect(0, 96, 1024, 96); g.fillStyle = L.c; g.fillRect(40, 118, 944, 10); L.stops.forEach(([s], k) => { const x = 60 + k * 904 / (n - 1); g.fillStyle = '#17191c'; g.beginPath(); g.arc(x, 123, 11, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, 123, 7, 0, 7); g.fill(); g.fillStyle = '#17191c'; fit(g, s, 25, x, 162, Math.min(118, 904 / (n - 1) - 8)); });
    g.fillStyle = '#e7dfca'; g.fillRect(0, 192, 1024, 64); g.fillStyle = '#7a1f1a'; g.fillRect(0, 192, 340, 64); g.fillStyle = '#17395c'; g.fillRect(684, 192, 340, 64); g.fillStyle = '#f7ead0'; fit(g, "Pops' Steaks, 9th St", 34, 170, 226, 310); fit(g, 'Hurt at work? Call Vinny', 34, 854, 226, 310); g.fillStyle = '#22303a'; fit(g, 'If you see something, say something', 30, 512, 226, 320); M.carSign.map.needsUpdate = true;
  }

  // ---------- people ----------
  many(n) { return Math.max(1, Math.round(n * (this.g.quality.crowd || 1))); }
  // crowds are added one by one, a few frames apart, so nobody notices the work
  people() {
    const add = (fn) => this.todo.push(fn), mk = (x, z, h, anim, o) => { const p = this.rm.person(R() < 0.2 ? 'student' : 'civ', x + this.off, z, h, anim, o); p.ride = -1; this.folk.push(p); return p; };
    const spots = []; for (const x of BENCH) for (const [dx, s] of [[-0.8, 1], [0.7, -1], [0.9, 1]]) spots.push([x + dx, s * 0.3, s > 0 ? 0 : Math.PI, 'sit']); for (const x of [-15, -10, -5.5, -1.5, 2, 6.5, 11, 15, 19.5, 25]) { const s = R() < 0.5 ? -1 : 1; spots.push([x + R(), s * (2 + R() * 1.2), s > 0 ? 0 : Math.PI, R.pick(['text', 'phone', 'idle', 'lookout', 'idle', 'drink'])]); }
    for (let n = this.many(7); n > 0; n--) { const s = spots.splice(Math.floor(R() * spots.length), 1)[0]; add(() => mk(...s)); }
    add(() => { const p = mk(-26.2, 3.75, Math.PI, 'idle', { staff: 1, look: { cast: 'staff', tintShirt: '#22344f' } }); p.agent = true; }); if (R() < 0.45) add(() => { const p = mk(-19.8, 3.3, -2.3, 'lookout', { look: { cast: 'cop', female: false, tintShirt: null, tintPants: null } }); p.guard = true; });
  }
  seatFor(T) { const free = seatsOf.map((s, i) => i).filter((i) => !T.used.has(i) && !(this.seat?.i === i && this.seat.T === T)); if (!free.length) return null; const i = R.pick(free); T.used.add(i); return i; }
  spotIn(T, x, z) { const f = dirOf(T.k); return { x: TX + T.x * f + f * x, z: side(T.k) * TZ + f * z }; } // a spot in the car, in the room
  rider(T) {
    const i = this.seatFor(T); if (i === null) return; const s = seatsOf[i], w = this.spotIn(T, s.x, s.z), p = this.rm.person('civ', w.x, w.z, 0, 'sit'); this.settle(p, T, i); this.folk.push(p);
  }
  settle(p, T, i, walked) { const s = seatsOf[i], w = this.spotIn(T, s.x, s.z), f = dirOf(T.k); p.state = 'script'; p.scriptAnim = 'sit'; p.scriptSpeed = 0; p.trip = null; p.ride = T.k; p.slot = i; p.glide = walked ? { x: p.pos.x - w.x, z: p.pos.z - Z0 - w.z, t: 0 } : null; p.pos.set(w.x, 0, Z0 + w.z); p.h = s.h + (f < 0 ? Math.PI : 0); p.home = null; }
  shift(p, dx) { p.pos.x += dx; if (p.home) p.home.x += dx; if (p.char._px !== undefined) p.char._px += dx; } // carried along: the legs must not think they walked
  go(p, path, sp, done) { p.trip = { path, i: 0, sp, done, t: 0 }; p.state = 'script'; p.scriptAnim = sp > 3 ? 'run' : 'walk'; p.scriptSpeed = sp; p.bench = null; }
  drop(p) { const i = this.folk.indexOf(p); if (i >= 0) this.folk.splice(i, 1); if (p.ride >= 0) this.tr[p.ride]?.used.delete(p.slot); if (!p.removed) this.g.peds.remove(p); }
  toStreet(p, sp = 1.35) { const l = R.pick(LANES), z = clamp(p.pos.z - Z0, -3.2, 3.2), s = Math.sign(z) || 1; this.go(p, [[p.pos.x - this.off < -20 ? p.pos.x - this.off : Math.max(-19.4, p.pos.x - this.off - 1), s * 3.05], [-19.9, s * 3.05], [-20.4, l], [-23.6, l], [-31.5, l * 0.5], [XA - 4.6, l * 0.5]], sp, () => this.drop(p)); }
  door(T, x) { const f = dirOf(T.k); let b = null, bd = 1e9; for (const c of [-1, 0, 1]) for (const d of DOORS) { const X = TX + f * (c * PITCH + d), q = Math.abs(X - x); if (q < bd) { bd = q; b = X; } } return b; }
  // doors just opened: some get off and head for the stairs, then those waiting on this side get on
  exchange(T) {
    const z = side(T.k), last = this.dead(T.k); let n = 0; for (const p of this.folk) if (p.ride === T.k && !p.dead && p.state === 'script' && !p.trip && (last || R() < 0.3)) { const x = this.door(T, p.pos.x), late = n++ * 0.35; T.used.delete(p.slot); p.ride = -1; this.go(p, [[p.pos.x, z * TZ], [x, z * TZ], [x, z * 3.4]], 1.4, () => this.toStreet(p)); p.trip.t = -late; }
    if (last) return; let k = this.many(3); for (const p of this.folk) if (k && p.ride === -1 && !p.dead && p.state === 'crowd' && !p.agent && !p.guard && Math.sign(p.pos.z - Z0) === z && R() < 0.75) { const i = this.seatFor(T); if (i === null) break; k--; const s = seatsOf[i], w = this.spotIn(T, s.x, s.z), x = this.door(T, p.pos.x); p.boarding = T.k; p.slot = i; this.go(p, [[clamp(x + (R() < 0.5 ? 1.1 : -1.1), GX + 2, XB - 1), z * 3.3], [x, z * 3.6], [x, z * TZ], [w.x, z * TZ]], 1.5, () => { p.boarding = undefined; this.settle(p, T, i, true); }); p.trip.t = -1.6 - R(); }
  }
  walkers(dt) {
    for (const p of [...this.folk]) {
      if (p.removed) { this.drop(p); continue; } const moving = this.off || p.ride >= 0 && (this.tr[p.ride].x || this.ride?.k === p.ride);
      if (!p.dead && p.state !== 'script' && p.trip) { p.trip = null; if (p.boarding !== undefined) { this.tr[p.boarding].used.delete(p.slot); p.boarding = undefined; } }
      if (p.ride < 0 && !this.off) { const z = p.pos.z - Z0, lim = p.boarding !== undefined || p.trip && this.tr.some((T) => T.open > 0.5 && side(T.k) * z > 0) ? 99 : PW - 0.35; if (Math.abs(z) > lim && Math.abs(z) < TZ + 1.4 && !p.trip) p.pos.z = Z0 + Math.sign(z) * lim; } // nobody but you falls on the tracks
      if (p.dead || p.down > 0) continue;
      if (p.state === 'flee' && !(p.callT > 0)) { if (p.ride >= 0 || moving || p.agent) { p.state = 'script'; p.scriptAnim = 'cower'; p.scriptSpeed = 0; p.calm = 12; } else this.toStreet(p, 4.6); continue; }
      if (p.state === 'walk') { p.state = 'crowd'; p.idleAnim = 'idle'; p.crowdKind = 'room'; p.roomH = p.h; p.home = { x: p.pos.x, z: p.pos.z }; continue; } // out of a fight or a talk: there is no sidewalk to go back to
      if (p.calm > 0 && (p.calm -= dt) <= 0 && p.state === 'script') { if (p.ride >= 0 && p.slot !== undefined) this.settle(p, this.tr[p.ride], p.slot); else p.state = 'walk'; }
      if (p.glide) { const q = p.glide, k0 = Math.max(0, 1 - q.t / 0.45), k1 = Math.max(0, 1 - (q.t += dt) / 0.45); if (q.t <= dt) { p.pos.x += q.x; p.pos.z += q.z; } p.pos.x += q.x * (k1 - k0); p.pos.z += q.z * (k1 - k0); if (!k1) p.glide = null; } // ease into the seat
      const T = p.trip; if (!T) continue; T.t += dt; if (T.t < 0) { p.scriptAnim = 'idle'; continue; } const a = T.path[T.i], dx = a[0] + this.off - p.pos.x, dz = Z0 + a[1] - p.pos.z, d = hyp(dx, dz); p.scriptAnim = T.sp > 3 ? 'run' : 'walk'; p.ghost = T.t > 9;
      if (d < 0.22 || T.t > 14) { if (T.t > 14 && T.i > 0) { p.pos.x += dx; p.pos.z += dz; } T.t = 0; if (++T.i >= T.path.length) { p.trip = null; p.scriptSpeed = 0; p.ghost = false; T.done?.(); } } else p.move(dt, dx, dz, T.sp);
      for (const l of this.lanes) if (Math.abs(p.pos.z - Z0 - l.z) < 0.55 && Math.abs(p.pos.x - this.off - GX) < 1.5) l.t = 0.35;
    }
  }
  // new faces come down from the street now and then
  arrivals(dt) {
    this.moreT = (this.moreT ?? 9) - dt; if (this.moreT > 0 || this.off || this.ride) return; this.moreT = 6 + R() * 8; if (this.folk.filter((p) => p.ride < 0).length >= this.many(9)) return;
    const l = R.pick(LANES), s = R() < 0.5 ? -1 : 1, x = -14 + R() * 38, z = s * (2 + R()), p = this.rm.person('civ', XA - 4.4, l * 0.5, Math.PI / 2, 'idle'); p.ride = -1; this.folk.push(p); p.pos.y = floors.under(p.pos.x, p.pos.z);
    this.go(p, [[-31, l * 0.5], [-23.6, l], [-20.4, l], [-19.9, s * 3.05], [x, s * 3.05], [x, z]], 1.35, () => { p.state = 'crowd'; p.idleAnim = R.pick(['text', 'phone', 'idle', 'lookout']); p.roomH = s > 0 ? 0 : Math.PI; p.home = { x: p.pos.x, z: p.pos.z }; });
  }

  // ---------- trains ----------
  dead(k) { return k ? this.at === 0 : this.at === LINES[this.line].stops.length - 1; } // nothing further this way
  say(text, t = 4) { this.g.hud.subtitle(`<b>Conductor:</b> ${text}`, t); }
  chime() { const a = this.g.audio; a.beep(880, 0.35, 0.09, 'sine'); a.beep(659, 0.5, 0.09, 'sine', 0.28); }
  aboard(T) { const p = this.g.player.ped.pos; return T.shown && T.x === 0 && Math.abs(p.z - Z0 - side(T.k) * TZ) < 1.42 && Math.abs(p.x - TX) < HALF; }
  show(T, on) { T.shown = on; T.g.visible = on; if (!on) { for (const p of [...this.folk]) if (p.ride === T.k) this.drop(p); T.used.clear(); this.solid(T, false); T.beam.off = true; for (const l of T.lights) l.off = true; } }
  solid(T, on) { for (const b of T.boxes) b.off = !on; for (const b of T.doors) b.off = !on; }
  leaves(T, dt, want) { if (T.open === want) return; T.open = clamp(T.open + Math.sign(want - T.open) * dt / 0.75, 0, 1); const e = T.open * T.open * (3 - 2 * T.open); T.lv[0].position.x = -e * 0.67; T.lv[1].position.x = e * 0.67; for (const b of T.doors) b.off = T.open > 0.45; }
  step(T, dt) {
    const G = this.g, A = G.audio, f = dirOf(T.k), P = G.player, cx = TX, cz = Z0 + side(T.k) * TZ, held = G.police.stars > 0;
    if (T.mode === 'away') { if (this.ride || held) return; if ((T.wait -= dt) > 0) return; T.mode = 'in'; T.t = 0; T.x = -130; T.v = 15; this.show(T, true); for (let i = this.many(this.dead(T.k ? 0 : 1) ? 1 : 7); i > 0; i--) this.todo.push(() => { if (T.shown) this.rider(T); }); return; }
    if (T.mode === 'in') {
      const left = -T.x; T.v = Math.min(15, Math.sqrt(2 * 2.4 * left) + 0.05); const d = Math.min(left, T.v * dt); this.roll(T, f * d); T.x += d; if (left < 26 && T.v > 2 && (T.sq = (T.sq || 0) - dt) < 0) { T.sq = 0.16; A.burst({ dur: 0.3, freq: 2700 + R() * 500, type: 'bandpass', q: 9, gain: 0.05, x: cx - f * left, z: cz }); }
      if (T.x > -0.004) { T.x = 0; T.v = 0; T.mode = 'dwell'; T.t = 0; T.done = false; this.solid(T, true); A.burst({ dur: 0.5, freq: 3400, type: 'highpass', gain: 0.08, x: cx, z: cz }); }
    } else if (T.mode === 'dwell') {
      T.t += dt; const me = this.aboard(T), z = Math.abs(P.ped.pos.z - Z0), inDoor = Math.abs(P.ped.pos.x - TX) < HALF && Math.sign(P.ped.pos.z - Z0) === side(T.k) && z > PW - 0.25 && z < TZ - 1.1, last = this.dead(T.k);
      if (T.t > 0.5 && !T.done) { T.done = true; T.closing = false; this.chime(); A.burst({ dur: 0.7, freq: 900, type: 'bandpass', q: 1, gain: 0.1, x: cx, z: cz }); this.exchange(T); if (me) { const s = LINES[this.line].stops[this.at][0]; this.say(last ? `${s}. Last stop, everybody off. Watch the gap.` : this.cross ? `${s}. Transfer here for the ${LINES[1 - this.line].name}.` : `${s}. Doors open on the right.`); } }
      if (T.closing && !me && inDoor) T.closing = false; if (T.done && !T.closing) this.leaves(T, dt, 1); const end = (this.skip !== undefined && me ? 3 : 11);
      if (T.t > end && !T.closing) { if (held) { if (!T.told) { T.told = true; if (me || z > 1) this.say('Service is stopped. Police activity in the station.'); } } else if (last && me) { if ((T.nag = (T.nag || 0) - dt) < 0) { T.nag = 9; this.say(R.pick(['Last stop, pal. Everybody off.', 'End of the line. Youse gotta get off here.'])); } } else if (!inDoor) { T.closing = true; T.told = false; this.chime(); this.say('Doors are closing.', 1.6); } }
      if (T.closing) { this.leaves(T, dt, 0); if (T.open === 0 && this.folk.some((p) => p.trip && Math.abs(Math.abs(p.pos.z - Z0) - TZ + 1.5) < 0.4 && Math.sign(p.pos.z - Z0) === side(T.k))) { T.closing = false; T.t = 9.5; } else if (T.open === 0) { T.closing = false; T.mode = 'out'; T.t = 0; this.depart(T, me); } }
    } else if (T.mode === 'out') { T.v = Math.min(18, T.v + 1.7 * dt); const d = T.v * dt; this.roll(T, f * d); T.x += d; if (T.x > 135) { this.show(T, false); T.mode = 'away'; T.x = 0; T.v = 0; T.wait = 4 + R() * 13; } }
    // caught on the tracks
    if (T.v > 0.6 && T.shown && !P.dead && !(this.hitT > G.time)) { const p = P.ped.pos, z = Math.abs(p.z - cz), wx = cx + f * T.x; if (z < 1.8 && Math.abs(p.x - wx) < HALF + 0.2 && Math.abs(p.z - Z0) > PW - 0.05 && p.y < 2.4) { this.hitT = G.time + 2; if (P.control === this) P.control = null; this.walkT = null; p.z = Z0 + side(T.k) * (PW - 0.5); p.y = 0.05; A.punch(); G.fx.shake = Math.max(G.fx.shake, 0.8); G.combat.hitPlayer(30 + T.v * 5, null, 'car'); if (!P.dead) { P.tumble(f * T.v * 0.5, -side(T.k) * 6); this.say('Man on the tracks! You outta your mind?', 3); } } }
  }
  // move a train and the people in it along the platform
  roll(T, dx) { for (const p of this.folk) if (p.ride === T.k) this.shift(p, dx); T.g.position.x = TX + dirOf(T.k) * T.x; const f = dirOf(T.k); T.beam.off = !T.v; T.beam.x = TX + f * (T.x + HALF + 1.5); for (const l of T.lights) l.off = Math.abs(T.x) > 1; }
  depart(T, me) {
    for (const p of this.folk) if (p.boarding === T.k) { const z = Math.abs(p.pos.z - Z0); T.used.delete(p.slot); p.boarding = undefined; p.trip = null; if (z > PW + 0.4) { T.used.add(p.slot); this.settle(p, T, p.slot); } else p.state = 'walk'; }
    if (!me) return; const G = this.g, P = G.player, L = LINES[this.line], to = this.at + (T.k ? -1 : 1), o = P.leads[P.other()].ped; if (o.pos.z > 2000 && Math.abs(o.pos.z - Z0 - side(T.k) * TZ) > 1.35) { const q = this.spotIn(T, clamp((P.ped.pos.x - TX) * dirOf(T.k) + 0.9, -HALF + 1, HALF - 1), 0); o.setPos(q.x, Z0 + q.z, P.ped.h); }
    this.ride = { k: T.k, to, t: 0, half: false, said: 0 }; T.mode = 'ride'; this.st.rides++; for (const b of this.stBoxes) b.off = true; const O = this.tr[1 - T.k]; if (O.mode !== 'away') { this.show(O, false); O.mode = 'away'; O.x = 0; O.v = 0; O.open = 0; for (const l of O.lv) l.position.x = 0; } O.wait = 6 + R() * 12;
    this.rm.exit = { x: 0, z: Z0 - 900 }; G.inside.name = L.name; G.inside.sealed = true;
  }
  slide(to) { const dx = to - this.off; if (!dx) return; this.off = to; this.S.position.x = to; for (const p of this.folk) if (p.ride < 0) this.shift(p, dx); for (const l of this.rm.lights) if (l.bx !== undefined) l.x = l.bx + to; }
  riding(dt) {
    const r = this.ride, G = this.g, T = this.tr[r.k], f = dirOf(r.k), L = LINES[this.line]; r.t += dt; const s = run(Math.min(r.t, RIDE)), v = (s - (r.s ?? s)) / Math.max(dt, 1e-4); r.s = s; r.v = v; const name = L.stops[r.to][0];
    if (r.said < 1 && r.t > 1.6) { r.said = 1; this.board('Next stop, ' + name); this.say(`Next stop, ${name}. Doors open on the right.`, 4.5); }
    if (r.said < 2 && r.t > RIDE - 3.4) { r.said = 2; this.board(name); this.say(`${name}. ${name}.`, 2.6); }
    if (s < LEAP / 2) this.slide(-f * s); else { if (!r.half) { r.half = true; this.swap(r.to); this.off = f * (LEAP - s) + 1e-3; this.S.position.x = this.off; for (const l of this.rm.lights) if (l.bx !== undefined) l.x = l.bx + this.off; this.people(); } this.slide(f * (LEAP - s)); }
    for (const l of T.lights) l.off = false; if (r.t > RIDE - 2.6 && v > 2 && (T.sq = (T.sq || 0) - dt) < 0) { T.sq = 0.17; G.audio.burst({ dur: 0.3, freq: 2600 + R() * 500, type: 'bandpass', q: 9, gain: 0.03 }); }
    if (r.t >= RIDE) { this.slide(0); this.off = 0; this.S.position.x = 0; for (const b of this.stBoxes) b.off = false; for (const l of this.lanes) { l.t = 0; l.k = 0; } this.ride = null; T.mode = 'dwell'; T.t = 0; T.x = 0; T.v = 0; T.done = false; T.told = false; T.nag = 0; this.skip = undefined; this.rm.exit = { x: XA + 0.6, z: Z0 }; G.inside.name = this.rm.name; G.inside.sealed = false; if (this.seat) this.menu(); }
  }
  swap(i) { this.todo.length = 0; for (const p of [...this.folk]) if (p.ride < 0) this.drop(p); this.setStop(i); this.g.inside.name = LINES[this.line].name; this.led = null; this.board(LINES[this.line].stops[i][0]); }
  // seated: nod off and wake up as the train pulls into the stop you picked
  skipTo(i) {
    const G = this.g, r = this.ride; if (!r) { this.skip = i; const T = this.seat?.T; if (T) T.t = Math.max(T.t, 3.01); G.hud.dialog(null); this.menuOn = false; return; }
    G.fade(() => { if (!this.ride) return; this.skip = undefined; r.to = i; r.half = true; r.t = RIDE - 5.2; r.s = undefined; r.said = 1; this.swap(i); const s = run(r.t), f = dirOf(r.k); this.off = f * (LEAP - s); this.S.position.x = this.off; for (const l of this.rm.lights) if (l.bx !== undefined) l.x = l.bx + this.off; this.people(); this.menu(); });
  }

  // ---------- what you can do ----------
  onFoot() {
    const G = this.g, P = G.player, A = { always: true, first: true };
    if (!this.on) { if (G.inside || G._fade) return null; const s = this.near(); if (!s || G.police.stars || G.interact.act) return null; return [[`Go down to ${s.name} station`, () => this.goDown(s), A]]; }
    if (this.walkT || G._fade || P.dead) return null; const p = P.ped.pos, x = p.x, z = p.z - Z0, a = Math.abs(z);
    if (this.seat) return [['Stand up', () => this.stand(), A]];
    if (!this.off && !this.ride) {
      if (p.y < -0.5 && a > PW - 0.1) return x > GX && x < XB && a < PW + 1.3 ? [['Climb back up', () => this.climb(), A]] : null;
      if (x < XA + 1.9 && a < 1.9) return [[`Go up to ${LINES[this.line].stops[this.at][2]}`, () => G.interiors.leave(), A]];
      if (!this.paid && x < GX - 0.4 && x > GX - 2.4 && a < 3.3) return [['Tap in ($2.50)', () => this.tap(), A], ['Jump the gate', () => this.jump(), A]];
      if (this.cross && x > XB - 1.9 && a < 1.5) return [[`Walk to the ${LINES[1 - this.line].name}`, () => this.transfer(), A]];
    }
    const s = this.seatNear(); if (s) return [['Sit down', () => this.sit(s), A]]; return null;
  }
  seatNear() {
    const p = this.g.player.ped.pos; let best = null, bd = 0.95; if (this.g.police.stars) return null;
    for (const T of this.tr) if (this.aboard(T)) { const f = dirOf(T.k); for (let i = 0; i < seatsOf.length; i++) { if (T.used.has(i)) continue; const s = seatsOf[i], X = TX + f * s.x, zz = Z0 + side(T.k) * TZ + f * s.z, d = hyp(X - p.x, zz - p.z); if (d < bd) { bd = d; best = { T, i, x: X, z: zz, h: s.h + (f < 0 ? Math.PI : 0) }; } } }
    if (!best && !this.off) for (const x of BENCH) for (const dx of [-0.8, 0, 0.8]) { const s = Math.sign(p.z - Z0) || 1, X = x + dx, zz = Z0 + s * 0.3, d = hyp(X - p.x, zz - p.z); if (d < bd && !this.folk.some((q) => hyp(q.pos.x - X, q.pos.z - zz) < 0.6)) { bd = d; best = { x: X, z: zz, h: s > 0 ? 0 : Math.PI }; } }
    return best;
  }
  sit(s) { const P = this.g.player; P.endGesture(); P.setWeapon('fists'); P.control = this; this.seat = { ...s, t: 0, x0: P.ped.pos.x, z0: P.ped.pos.z }; if (s.T) s.T.used.add(s.i); this.menu(); }
  stand() { const s = this.seat; if (!s) return; const P = this.g.player; this.seat = null; if (s.T) s.T.used.delete(s.i); if (P.control === this) P.control = null; P.ped.pos.x = s.x + Math.sin(s.h) * 0.62; P.ped.pos.z = s.z + Math.cos(s.h) * 0.62; this.skip = undefined; if (this.menuOn) { this.menuOn = false; this.g.hud.dialog(null); } }
  // the stops still ahead, to skip to
  menu() { const s = this.seat, T = s?.T; if (!T) return; const L = LINES[this.line], d = T.k ? -1 : 1, from = this.ride ? this.ride.to : this.at + d; this.ahead = []; for (let i = from; i >= 0 && i < L.stops.length; i += d) this.ahead.push(i); if (this.menuOn = this.ahead.length > 0) this.g.hud.dialog(this.ahead.map((i) => 'Skip to ' + L.stops[i][0])); else this.g.hud.dialog(null); }
  tap() {
    const G = this.g, s = G.state; if (s.cash < FARE) return G.toast('A ride is <b>$2.50</b>, and you don\'t have it.'); s.cash = Math.round((s.cash - FARE) * 100) / 100; this.paid = true; this.st.fares++; G.player.act('give', 0.8); G.player.ped.h = Math.PI / 2; G.audio.beep(1250, 0.12, 0.1, 'sine'); G.audio.beep(1670, 0.16, 0.1, 'sine', 0.1);
  }
  lane() { const z = this.g.player.ped.pos.z - Z0; return this.lanes.reduce((a, b) => Math.abs(a.z - z) < Math.abs(b.z - z) ? a : b); }
  jump() {
    const G = this.g, P = G.player, p = P.ped.pos, z = Z0 + this.lane().z; P.endGesture(); P.control = this; this.walkT = { t: 0, T: 0.85, anim: 'jump', x0: p.x, z0: p.z, x1: GX + 1.35, z1: z, hop: 1.05, done: () => {
      this.paid = true; this.st.jumped++; G.audio.step(1.8); const cop = this.folk.find((q) => q.guard && !q.dead), agent = this.folk.find((q) => q.agent && !q.dead), saw = cop ? R() < 0.9 : agent && R() < 0.55; if (!saw) return; const q = cop || agent; q.char.say(1.8); q.sayT = 2;
      G.hud.subtitle(cop ? '<b>Officer:</b> Yo! You gotta pay like everybody else. Hold it right there!' : `<b>Attendant:</b> ${R.pick(['Hey! That\'s two-fifty! I\'m calling it in!', 'Real nice. I got you on camera, hon.'])}`, 3); if (cop || R() < 0.45) { G.police.report(1, p.x, p.z); this.say('Service is stopped. Police activity in the station.', 3.5); } } };
  }
  climb() { const P = this.g.player, p = P.ped.pos, s = Math.sign(p.z - Z0); if (this.tr[s > 0 ? 1 : 0].shown && this.tr[s > 0 ? 1 : 0].x === 0) return; P.control = this; P.ped.h = s > 0 ? Math.PI : 0; this.walkT = { t: 0, T: 0.8, anim: 'climbout', x0: p.x, z0: p.z, x1: p.x, z1: Z0 + s * (PW - 0.75), y0: p.y, y1: 0, keep: true }; }
  transfer() {
    const G = this.g, P = G.player; G.fade(() => { if (!this.on) return; this.line = 1 - this.line; this.todo.length = 0; for (const p of [...this.folk]) this.drop(p); for (const T of this.tr) { this.show(T, false); T.mode = 'away'; T.x = 0; T.v = 0; T.open = 0; T.closing = false; for (const l of T.lv) l.position.x = 0; } this.led = null; this.setStop(XFER[this.line][1]); this.people(); this.tr[0].wait = 4; this.tr[1].wait = 16; P.ped.setPos(XB - 2.6, Z0, -Math.PI / 2); G.camRig.yaw = Math.PI / 2; G.camRig.eye = undefined; const o = P.leads[P.other()].ped; if (o.pos.z > 2000) o.setPos(XB - 1.6, Z0 + 0.9, -Math.PI / 2); G.hud.big?.(LINES[this.line].name, LINES[this.line].stops[this.at][0], 2); });
  }

  update(dt) {
    const G = this.g, P = G.player;
    if (this.wasOn && !this.on) { this.wasOn = false; if (this.stars && G.police.stars && !P.dead) G.police.witness(G.police.stars, P.pos.x, P.pos.z); } // the subway is no way to shake the cops: they know which stairs you came up
    if (this.walkT && this.lead(dt)) return;
    if (!this.on) { const s = G.police.stars && this.near(); if (s) G.hud.prompt('Lose the cops before you take the train'); return; }
    this.wasOn = true; this.stars = G.police.stars; const p = P.ped.pos; if (this.todo.length && (G.frameN || 0) % 3 === 0) this.todo.shift()();
    if (this.seat) this.seated(dt); if (this.ride) this.riding(dt); if (!this.on) return; for (const T of this.tr) if (T.mode !== 'ride') this.step(T, dt); this.walkers(dt); this.arrivals(dt);
    // gates let paying riders through, and everybody out
    const x = p.x - this.off, lz = p.z - Z0; if (!this.off) { if (x > GX + 1) this.in = true; else if (this.in && x < GX - 1.1) { this.in = false; this.paid = false; } if (this.paid || this.in) for (const l of this.lanes) if (Math.abs(lz - l.z) < 0.62 && Math.abs(x - GX) < 1.9) l.t = 0.3;
      const o = P.leads[P.other()].ped.pos; if (P.following && this.in && o.z > 2000 && Math.abs(o.x - GX) < 1.6) { let l = this.lanes[0]; for (const q of this.lanes) if (Math.abs(q.z - o.z + Z0) < Math.abs(l.z - o.z + Z0)) l = q; l.t = 0.3; o.z += (Z0 + l.z - o.z) * Math.min(1, dt * 5); } } // your partner taps in behind you
    for (const l of this.lanes) { const w = (l.t -= dt) > 0 ? 1 : 0; if (l.k !== w) { if (l.k === 0 || l.k === 1) G.audio.burst({ dur: 0.14, freq: 1400, type: 'bandpass', q: 2, gain: 0.12, x: GX, z: Z0 + l.z }); l.k = clamp(l.k + (w ? 1 : -1) * dt / 0.22, 0, 1); l.m.position.y = 0.66 - l.k * 0.7; if (!this.off) l.b.off = l.k > 0.4; } }
    if (!this.off && !P.dead && p.y < -0.6 && Math.abs(lz) > PW && (this.trackT = (this.trackT || 0) + dt) > 2.2) { this.trackT = -7; G.hud.subtitle('<b>Attendant:</b> Get off the tracks! Third rail\'s live, genius!', 3); } else if (p.y > -0.3) this.trackT = 0;
    this.sound(dt); if (this.ride || this.tr.some((T) => T.v)) G.city._poolT = 0; // lamps move with whatever is moving
  }
  // a short scripted move of the player: down the stairs, over the gate, up from the tracks
  lead(dt) {
    const G = this.g, P = G.player, w = this.walkT, ped = P.ped; if (P.dead || P.vehicle) { this.walkT = null; if (P.control === this) P.control = null; return false; }
    w.t += dt; const k = Math.min(1, w.t / w.T), dx = w.x1 - w.x0, dz = w.z1 - w.z0; ped.pos.x = w.x0 + dx * k; ped.pos.z = w.z0 + dz * k; ped.pos.y = w.sink ? -Math.max(0, k - 0.55) * 1.5 : w.y0 !== undefined ? w.y0 + (w.y1 - w.y0) * Math.min(1, k * 1.7) : (w.hop || 0) * Math.sin(k * Math.PI);
    if (!w.keep && hyp(dx, dz) > 0.05) ped.h += angDiff(ped.h, Math.atan2(dx, dz)) * Math.min(1, dt * 14); ped.char.root.rotation.y = ped.h; ped.char.pose(dt, w.anim, w.sp || 0);
    if (w.sink && w.t > 0.5 && !w.faded) { w.faded = true; const s = w.sink; if (G._fade) G._fade = null; G.fade(() => { this.walkT = null; if (P.dead) return void (P.control = null); if (G.police.stars) { P.control = null; P.ped.setPos(s.x, s.z, 0); return; } this.arrive(s); }); }
    if (k >= 1 && !w.sink) { this.walkT = null; P.control = null; P.vy = 0; P.onGround = true; if (P.vel) P.vel.x = P.vel.z = 0; ped.pos.y = w.y1 ?? 0; w.done?.(); } return !this.on;
  }
  seated(dt) {
    const G = this.g, P = G.player, s = this.seat, ped = P.ped; if (P.dead || P.control !== this) return this.stand(); s.t += dt; const k = Math.min(1, s.t / 0.45); ped.pos.set(s.x0 + (s.x - s.x0) * k, 0, s.z0 + (s.z - s.z0) * k); ped.h += angDiff(ped.h, s.h) * Math.min(1, dt * 9); ped.char.root.rotation.y = ped.h; ped.char.pose(dt, 'sit', 0, { lookYaw: Math.sin(G.time * 0.4) * 0.5 });
    if (this.menuOn && !G._fade) for (let i = 0; i < this.ahead.length; i++) if (G.input.hit('Digit' + (i + 1))) { this.skipTo(this.ahead[i]); break; }
    if (this.skip !== undefined && this.ride && this.ride.t > 1.2 && !G._fade) this.skipTo(this.skip);
  }
  // rumble that follows the nearest train, and the beat of the rail joints
  sound(dt) {
    const A = this.g.audio, px = this.g.player.ped.pos.x; if (!A.ctx) return; const r = this.ride; let v = 0, near = 0, tx = px; if (r) { v = r.v || 0; near = 1; } else for (const T of this.tr) if (T.v) { const d = Math.max(0, Math.abs(TX + dirOf(T.k) * T.x - px) - HALF), n = clamp(1 - d / 110, 0, 1); if (n * T.v > near * v) { near = n; v = T.v; tx = TX + dirOf(T.k) * T.x; } }
    if (!this.hum) { const c = A.ctx, s = A.loopNoise(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = 120; g.gain.value = 0; s.connect(f).connect(g).connect(A.sfx); this.hum = { s, f, g }; } const t = A.ctx.currentTime; this.hum.g.gain.setTargetAtTime(near * near * clamp(v / 16, 0, 1) * (r ? 0.5 : 0.75), t, 0.12); this.hum.f.frequency.setTargetAtTime(90 + v * 16, t, 0.15);
    this.clackAt += v * dt; if (this.clackAt > 12) { this.clackAt = 0; if (near > 0.2) for (const w of [0, 0.11]) A.burst({ dur: 0.07, freq: 420, gain: 0.16 * near, tone: 0.12 * near, toneF: 95, when: w, ...(r ? {} : { x: tx, z: Z0 }) }); }
  }
  // the room is being taken down: you left, died or were moved
  quit() {
    if (!this.on) return; this.on = false; this.stand(); const P = this.g.player; if (P.control === this) P.control = null; this.walkT = null; this.ride = null; this.off = 0; this.skip = undefined; this.in = false; this.folk = []; this.todo.length = 0; this.lanes = []; this.stBoxes = []; this.tr = []; floors.under = null;
    if (this.hum) { this.hum.s.stop(); this.hum.g.disconnect(); this.hum = null; } this.S = this.xfer = this.rm = null; this.led = null;
  }
}
