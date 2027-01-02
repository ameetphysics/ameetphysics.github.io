// Philadelphia landmarks, built from chunky primitives in the reel's style.
import * as THREE from 'three';
import { Builder, G, extrudeShape } from './kit.js';
import { MAT, U, getGlow, getTex } from './materials.js';
import { Scatter } from './scatter.js';
import { buildSeger } from './seger.js';
import { buildPlaces } from './places.js';
import { REFL, causticsMaterial, paperLantern } from './shading.js';
let poolMat = null; const POOL = () => (poolMat ||= causticsMaterial('#2f6377'));
import { makeSignTexture } from './textures.js';
import { FACADE_STYLES as FS } from './textures.js';
import { colliders, POI, SCHUYLKILL, DELAWARE, BOUNDS, WATER_Y, blockRect, Z_LINES } from './map.js';

const STONE = '#c9b08c', STONE_D = '#a88f6c', CREAM = '#e9dcc0', BRICK = '#8f472e', SLATE = '#3d4a4a', BRONZE = '#6b5a3a';

export function buildLandmarks(scene, city, { add, props, zrect, zpoly, zcircle, r }) {
  const B = new Builder();
  const lights = (city.extraLights ||= []);
  const glow = city.glow;
  const neon = (x, y, z, c, s = 4, day = 0.0) => { glow.push({ x, y, z, c, s, day }); };

  // ---------------- Signs ----------------
  const signMat = new Map();
  function sign(text, x, y, z, ry, w, h, opt = {}) {
    const k = text + JSON.stringify(opt);
    let m = signMat.get(k);
    if (!m) { m = new THREE.MeshBasicMaterial({ map: makeSignTexture(text, opt), transparent: !opt.bg, toneMapped: false, side: THREE.FrontSide, fog: true }); signMat.set(k, m); }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); mesh.position.set(x, y, z); mesh.rotation.y = ry; scene.add(mesh);
    const c = new THREE.Color(opt.fg || '#ff3b3b');
    if (opt.glowPts !== false) for (let i = -1; i <= 1; i++) neon(x + Math.cos(ry) * i * w * 0.3, y, z - Math.sin(ry) * i * w * 0.3, [c.r, c.g, c.b], h * 1.3, 0.08);
    return mesh;
  }
  city.sign = sign;

  const was = add.was; // buildings that stand in places.js now: these only use up their random numbers
  { // the first City Hall
    was(-29, -29, 29, 29, 22, FS.stone); for (let i = 0; i < 9; i++) was(-10, -10, 10, 10, 31, FS.stone);
  }
  // ================= LOVE PARK =================
  {
    const rc = blockRect(-150, -150);
    zrect(rc.x0, rc.z0, rc.x1, rc.z1, 3);
    zcircle(-166, -166, 30, 7); zrect(-186, -126, -160, -114, 1); zrect(-126, -186, -114, -160, 1);
    (city.treeSpots ||= []).push(...[-182, -173, -164].flatMap((a) => [{ x: a, z: -120, s: 1 }, { x: -120, z: a, s: 1 }]));
    // fountain basin + jet (behind the sculpture, toward the Parkway)
    const fx = -164, fz = -164;
    B.add('vc', G.cyl(11, 11.5, 0.9, 28), '#cdbba5', { pos: [fx, 0.45, fz] });
    B.add('vc', G.cyl(10.2, 10.2, 0.95, 28), '#3d6f86', { pos: [fx, 0.5, fz] });
    { const pool = new THREE.Mesh(new THREE.CircleGeometry(10.15, 40), POOL()); pool.rotation.x = -Math.PI / 2; pool.position.set(fx, 0.985, fz); pool.receiveShadow = true; scene.add(pool); }
    for (const [a, b] of [[11.3, 4.5], [10, 7], [8.2, 8.2], [7, 10], [4.5, 11.3]]) colliders.add({ x0: fx - a, x1: fx + a, z0: fz - b, z1: fz + b, h: 0.9, kind: 'fountain' });
    const jet = new THREE.Mesh(G.cyl(0.25, 1.6, 14, 12, 1), new THREE.MeshStandardMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.55, roughness: 0.1, emissive: 0x334455 }));
    jet.position.set(fx, 7.5, fz); jet.userData.live = true; scene.add(jet);
    city.updaters.push((dt, t) => { jet.scale.set(1 + Math.sin(t * 9) * 0.06, 1 + Math.sin(t * 2.3) * 0.05, 1 + Math.cos(t * 8) * 0.06); });
    // the LOVE letters: stacked L O / V E with tilted O, pop-art red
    const red = '#c8201e', inner = '#1b4f8a', side = '#7a1c14';
    const S = 1.55, base = 3.2, lx = -136, lz = -136, face = Math.PI / 4; // faces toward City Hall (south-east)
    const grp = new THREE.Group(); grp.position.set(lx, 0, lz); grp.rotation.y = face; scene.add(grp);
    const LB = new Builder();
    const D = 0.9; // depth of letters
    const letter = (pts, ox, oy, tilt = 0, holes = null) => {
      const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * S, y * S)));
      if (holes) holes.forEach(h => shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x * S, y * S)))));
      const g = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false, curveSegments: 10 });
      g.translate(-1 * S, -1 * S, -D / 2);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(ox * S, oy * S + base + 1.0 * S, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)), new THREE.Vector3(1, 1, 1));
      LB.add('vc', g, red, { matrix: m });
    };
    letter([[0, 0], [2, 0], [2, 0.65], [0.7, 0.65], [0.7, 2], [0, 2]], -1.05, 1.05);                            // L
    const ring = (rx, ry, n = 20) => Array.from({ length: n }, (_, i) => [1 + Math.cos(i / n * 6.283) * rx, 1 + Math.sin(i / n * 6.283) * ry]);
    letter(ring(1, 1), 1.05, 1.05, -0.35, [ring(0.42, 0.55).reverse()]);                                       // O (tilted)
    letter([[0, 2], [0.72, 2], [1, 0.75], [1.28, 2], [2, 2], [1.35, 0], [0.65, 0]], -1.05, -1.05);           // V
    letter([[0, 0], [2, 0], [2, 0.55], [0.7, 0.55], [0.7, 0.75], [1.7, 0.75], [1.7, 1.25], [0.7, 1.25], [0.7, 1.45], [2, 1.45], [2, 2], [0, 2]], 1.05, -1.05); // E
    // pedestal frame
    for (const s of [-1, 1]) LB.box('vc', 0.5, 1.5, 0.5, '#6b6e72', s * 1.9, 0.75, 0);
    LB.box('vc', 6.6, 0.3, 0.9, '#6b6e72', 0, 1.42, 0);
    const lm = LB.build({ vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }) });
    grp.add(lm);
    colliders.add({ x0: lx - 2.6, x1: lx + 2.6, z0: lz - 2.6, z1: lz + 2.6, h: 9, kind: 'art' });
    void inner; void side;
    city.crowdSpots.push({ x: -144, z: -144, n: 10, kind: 'photo', name: 'LOVE Park' }, { x: -170, z: -140, n: 6, kind: 'idle' });
    city.pigeons = [{ x: -145, z: -148 }, { x: 445, z: 120 }, { x: -510, z: -510 }];
  }

  // food carts with red/white umbrellas
  const cart = (x, z, ry = 0) => {
    B.box('vc', 2.4, 1.1, 1.2, '#d9d4c8', x, 0.95, z, ry); B.box('vc', 2.45, 0.2, 1.25, '#9a9a9a', x, 1.55, z, ry);
    for (const [wx, wz] of [[-0.8, 0.6], [0.8, 0.6], [-0.8, -0.6], [0.8, -0.6]]) B.add('vc', G.cyl(0.25, 0.25, 0.12, 10), '#222', { pos: [x + Math.cos(ry) * wx + Math.sin(ry) * wz, 0.25, z - Math.sin(ry) * wx + Math.cos(ry) * wz], rot: [Math.PI / 2, 0, ry + Math.PI / 2] });
    B.add('vc', G.cyl(0.04, 0.04, 2.4, 6), '#ddd', { pos: [x, 2.7, z] });
    for (let i = 0; i < 8; i++) B.add('vc', new THREE.ConeGeometry(1.7, 0.8, 8, 1, true, i * Math.PI / 4, Math.PI / 4), i % 2 ? '#c8201e' : '#f4efe4', { pos: [x, 3.6, z] });
    colliders.add({ x0: x - 1.3, x1: x + 1.3, z0: z - 1.3, z1: z + 1.3, h: 2, kind: 'cart' });
    city.crowdSpots.push({ x: x + 2, z: z + 2, n: 2, kind: 'idle' });
  };
  cart(-126, -158, 0.3); cart(440, 105, 0); cart(-200, -222, 0.8); cart(53, 81, 0); cart(-492, -515, 0.7); cart(716, -10, 1.57);

  // ================= INDEPENDENCE MALL (the hall and the Liberty Bell Center are in places.js) =================
  {
    for (const cz of [-50, 50]) { const rc = blockRect(450, cz); zrect(rc.x0, rc.z0, rc.x1, rc.z1, 1); zrect(rc.x0 + 18, rc.z0, rc.x1 - 18, rc.z1, 2); }
    for (let i = 0; i < 4; i++) was(426, 152, 474, 168, 12, FS.colonial);
    city.crowdSpots.push({ x: 450, z: 135, n: 16, kind: 'tourist', name: 'Independence Hall' }, { x: 446, z: 120, n: 1, kind: 'reenactor' }, { x: 462, z: 40, n: 8, kind: 'idle' });
    // horse carriage parking spot
    city.carriageSpot = { x: 403, z: 120 };
  }

  // ================= ART MUSEUM (rotated 45°, faces SE down the Parkway) =================
  {
    const cx = POI.artMuseum.x, cz = POI.artMuseum.z;
    const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = Math.PI / 4; scene.add(g); // local +z faces down the Parkway (south-east), like heightAt in city.js
    const M = new Builder(), OCH = '#d9b97c', OCH_D = '#b8975c', TEAL = '#4b7f7a';
    // plinth/terrace (height 10) and steps
    M.box('vc', 76, 10, 55, '#bfa47c', 0, 5, -12.5);
    for (let i = 0; i < 20; i++) { const u = 15 + i * 1.5; M.box('vc', 30, 10 * (1 - (u - 15) / 30) + 0.01, 1.5, i % 2 ? '#cbb28c' : '#bca27c', 0, (10 * (1 - (u - 15) / 30)) / 2, u + 0.75); }
    // U-shaped museum: center block + 2 wings, temple fronts with columns + blue-tile pediments
    const wing = (x, z, w, d, h) => M.box('vc', w, h, d, OCH, x, 10 + h / 2, z, 0, { jitter: 0.04 });
    wing(0, -27, 68, 22, 20); wing(-24, -10, 20, 30, 20); wing(24, -10, 20, 30, 20);
    const portico = (x, z, w, ry) => {
      const cnt = Math.round(w / 3.2);
      for (let i = 0; i < cnt; i++) { const px = -w / 2 + 1.6 + i * (w - 3.2) / (cnt - 1); M.add('vc', G.cyl(0.75, 0.85, 15, 10), '#e8d2a2', { pos: [x + Math.cos(ry) * px, 17.5, z - Math.sin(ry) * px] }); const wx = cx + (x + px + z) / Math.SQRT2, wz = cz + (z - x - px) / Math.SQRT2; colliders.add({ x0: wx - 0.8, x1: wx + 0.8, z0: wz - 0.8, z1: wz + 0.8, h: 25, kind: 'prop' }); }
      M.box('vc', w + 2, 2.2, 5, OCH_D, x, 26, z, ry);
      M.add('vc', extrudeShape([[-w / 2 - 1, 0], [w / 2 + 1, 0], [0, 6]], 4.6), TEAL, { pos: [x, 27, z], rot: [0, ry, 0] });
      M.add('vc', extrudeShape([[-w / 2 + 1.5, 0.6], [w / 2 - 1.5, 0.6], [0, 5]], 4.8), '#c9a24a', { pos: [x, 27, z], rot: [0, ry, 0] });
    };
    portico(0, -13.5, 22, 0); portico(-24, 7, 14, 0); portico(24, 7, 14, 0);
    // roof tiles
    M.box('vc', 68, 1.4, 22, '#6b8f86', 0, 30.7, -27); M.box('vc', 20, 1.4, 30, '#6b8f86', -24, 30.7, -10); M.box('vc', 20, 1.4, 30, '#6b8f86', 24, 30.7, -10);
    const mesh = M.build({ ...MAT, vc: MAT.stone }); g.add(mesh);
    for (const [lx, lz] of [[-15, 40], [15, 40], [0, -13]]) { const p = new THREE.Vector3(lx, 12, lz).applyMatrix4(g.matrixWorld.compose(g.position, g.quaternion, g.scale)); lights.push({ x: p.x, y: 12, z: p.z, c: [1, 0.8, 0.5] }); }
    city.crowdSpots.push({ x: POI.steps.x - 10, z: POI.steps.z - 10, n: 8, kind: 'idle', name: 'Art Museum steps' }, { x: -548, z: -560, n: 10, kind: 'cheer' });
    // statue-ish bronze figure at the foot of the steps (generic)
    B.add('vc', G.box(1.4, 3.2, 0.8), BRONZE, { pos: [-522, 4.6, -548] }); B.box('vc', 2.2, 3, 2.2, '#8a8076', -522, 1.5, -548); B.add('vc', G.sphere(0.55, 8, 6), BRONZE, { pos: [-522, 6.8, -548] });
    B.box('vc', 0.4, 2, 0.4, BRONZE, -521, 7.2, -548, 0, { rz: 0.3 }); B.box('vc', 0.4, 2, 0.4, BRONZE, -523, 7.2, -548, 0, { rz: -0.3 });
    colliders.add({ x0: -523.2, x1: -520.8, z0: -549.2, z1: -546.8, h: 8, kind: 'art' });
  }

  // ================= LOGAN CIRCLE FOUNTAIN =================
  {
    const x = -300, z = -300;
    B.add('vc', G.cyl(9.5, 10, 0.8, 28), '#c9b8a0', { pos: [x, 0.4, z] });
    B.add('vc', G.cyl(9, 9, 0.85, 28), '#3d6f86', { pos: [x, 0.45, z] });
    { const pool = new THREE.Mesh(new THREE.CircleGeometry(8.95, 40), POOL()); pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.885, z); pool.receiveShadow = true; scene.add(pool); }
    B.add('vc', G.cyl(1.2, 1.6, 3, 10), '#b8a48a', { pos: [x, 1.5, z] });
    for (let i = 0; i < 3; i++) { const a = i * 2.09; B.add('vc', G.box(1, 2.2, 1), '#4e6b5a', { pos: [x + Math.cos(a) * 5, 1.4, z + Math.sin(a) * 5] }); }
    colliders.add({ x0: x - 9, x1: x + 9, z0: z - 9, z1: z + 9, h: 0.9, kind: 'fountain' });
    const jm = new THREE.MeshStandardMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.5, roughness: 0.1, emissive: 0x223344 });
    const jets = [];
    for (let i = 0; i < 6; i++) { const a = i * 1.047; const j = new THREE.Mesh(G.cyl(0.1, 0.5, 5, 8), jm); j.position.set(x + Math.cos(a) * 6, 2.6, z + Math.sin(a) * 6); j.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4); scene.add(j); jets.push(j); }
    const c = new THREE.Mesh(G.cyl(0.3, 0.9, 9, 8), jm); c.position.set(x, 5.5, z); scene.add(c); jets.push(c); for (const j of jets) j.userData.live = true;
    city.updaters.push((dt, t) => jets.forEach((j, i) => j.scale.y = 0.9 + Math.sin(t * 3 + i) * 0.1));
    for (let i = 0; i < 6; i++) lights.push({ x: x + Math.cos(i) * 8, y: 1, z: z + Math.sin(i) * 8, c: [0.6, 0.8, 1] });
  }

  // ================= BOATHOUSE ROW =================
  {
    const xs = -687, xe = -664; // footprint west→east (front faces the river)
    const looks = [
      { wall: BRICK, roof: '#3c3a3a', trim: CREAM }, { wall: '#d8cdb5', roof: '#5a2c22', trim: '#5a3a28' }, { wall: '#9a5a38', roof: '#2f3d3a', trim: CREAM },
      { wall: '#e9e1cf', roof: '#7a2e22', trim: '#4a3020', tudor: true }, { wall: '#8a6a4a', roof: '#30302e', trim: '#e0d6c0' }, { wall: '#b84a32', roof: '#3a3030', trim: CREAM },
      { wall: '#cfc0a0', roof: '#2e4a3a', trim: '#6a2a20' }, { wall: '#7a3a28', roof: '#2b2b2b', trim: CREAM, tudor: true }, { wall: '#d9c9a9', roof: '#5a3324', trim: '#3a2a20' },
    ];
    let z = -860; const out = [];
    for (let i = 0; i < looks.length; i++) {
      const L = looks[i], w = 16 + (i % 3) * 4, h = 8 + (i % 2) * 3, zc = z + w / 2;
      B.box('vc', xe - xs, h, w, L.wall, (xs + xe) / 2, h / 2, zc, 0, { jitter: 0.05 });
      // gabled roof: triangular prism facing the river
      B.add('vc', extrudeShape([[-w / 2 - 0.6, 0], [w / 2 + 0.6, 0], [0, w * 0.42]], xe - xs + 1), L.roof, { pos: [(xs + xe) / 2, h, zc], rot: [0, Math.PI / 2, 0] });
      // second little gable / turret
      if (i % 2 === 0) { B.box('vc', 4, 4, 4, L.wall, xe - 5, h + 2, zc - w / 3); B.add('vc', G.cone(3.4, 5, 4), L.roof, { pos: [xe - 5, h + 6.5, zc - w / 3], rot: [0, Math.PI / 4, 0] }); }
      // river-facing boat doors
      B.box('vc', 0.3, h * 0.55, w * 0.6, '#2b211a', xs - 0.1, h * 0.28, zc);
      if (L.tudor) for (let k = -2; k <= 2; k++) B.box('vc', 0.25, h * 0.4, 0.4, '#3a2416', xs - 0.15, h * 0.75, zc + k * w * 0.18);
      // gold outline lights (front gable, eaves, corners) as glow points
      const add2 = (y, zz, xx = xs - 0.4) => { glow.push({ x: xx, y, z: zz, c: [1.0, 0.78, 0.35], s: 1.25, day: 0.0 }); out.push({ x: xx, y, z: zz }); };
      const peak = h + w * 0.42;
      for (let t = 0; t <= 1.0001; t += 0.06) { add2(h + (peak - h) * t, zc - w / 2 + (w / 2) * t); add2(h + (peak - h) * t, zc + w / 2 - (w / 2) * t); }
      for (let y = 0; y <= h; y += 0.9) { add2(y, zc - w / 2); add2(y, zc + w / 2); }
      for (let x = xs; x <= xe; x += 1.4) add2(h, zc - w / 2 - 0.3, x), add2(h, zc + w / 2 + 0.3, x);
      colliders.add({ x0: xs, x1: xe, z0: z, z1: z + w, h: h + 2, kind: 'bldg' });
      lights.push({ x: xs - 3, y: 3, z: zc, c: [1, 0.78, 0.35], boost: 18 });
      z += w + 3;
    }
    // docks
    B.box('wood', 8, 0.4, z + 860, '#9a7752', xs - 4, -0.6, (-860 + z) / 2);
    for (let q = -856; q < z; q += 9) B.add('wood', G.cyl(0.16, 0.18, 2.6, 8), '#7a5b3e', { pos: [xs - 7.9, -1.2, q] });
    city.boathouseLights = out;
    // fake water reflections of the outline lights (additive vertical streaks)
    const refl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffc85a, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, map: (() => { const c = document.createElement('canvas'); c.width = 16; c.height = 128; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 16, 128); return new THREE.CanvasTexture(c); })() }));
    const reflGroup = new THREE.Group(); scene.add(reflGroup);
    for (let zz = -858; zz < z - 4; zz += 2.2) { const m = refl.clone(); m.scale.set(1.0, 9, 1); m.position.set(xs - 9, WATER_Y + 0.05, zz); m.rotation.set(-Math.PI / 2, 0, Math.PI / 2); m.material = refl.material; reflGroup.add(m); }
    city.updaters.push((dt, t, night) => { refl.material.opacity = night * 0.5 * (0.85 + 0.15 * Math.sin(t * 2)); reflGroup.visible = night > 0.05; });
    city.crowdSpots.push({ x: -650, z: -760, n: 6, kind: 'idle', name: 'Boathouse Row' }, { x: -676, z: -600, n: 2, kind: 'couple' });
  }

  // ================= ROWING SHELLS on the Schuylkill =================
  {
    const shells = [];
    const shellGeo = (() => {
      const b = new Builder();
      b.add('a', G.box(0.6, 0.35, 17), '#f2efe6', { pos: [0, 0, 0] });
      b.add('a', G.cone(0.3, 1.5, 6), '#f2efe6', { pos: [0, 0, 9.2], rot: [Math.PI / 2, 0, 0] });
      b.add('a', G.cone(0.3, 1.5, 6), '#f2efe6', { pos: [0, 0, -9.2], rot: [-Math.PI / 2, 0, 0] });
      for (let i = 0; i < 8; i++) {
        const z = -6.3 + i * 1.7;
        b.add('a', G.box(0.42, 0.9, 0.36), '#7a1c28', { pos: [0, 0.6, z] });
        b.add('a', G.box(0.32, 0.32, 0.32), '#5a3a28', { pos: [0, 1.25, z] });
        const s = i % 2 ? 1 : -1;
        b.add('a', G.box(4.2, 0.07, 0.07), '#ddd', { pos: [s * 2.1, 0.4, z] });
        b.add('a', G.box(0.7, 0.05, 0.22), '#c8201e', { pos: [s * 4.2, 0.35, z] });
      }
      return b.merge(b.parts.a);
    })();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(shellGeo, MAT.vc); m.castShadow = true; m.userData.live = true;
      m.position.set(SCHUYLKILL.x0 + 20 + i * 25, WATER_Y + 0.25, -700 + i * 300); scene.add(m);
      shells.push({ m, v: 5 + i, dir: i % 2 ? 1 : -1 });
    }
    city.updaters.push((dt, t) => { for (const s of shells) { s.m.position.z += s.v * s.dir * dt; s.m.rotation.y = s.dir > 0 ? 0 : Math.PI; s.m.position.y = WATER_Y + 0.25 + Math.sin(t * 6) * 0.04; if (s.m.position.z > 860) s.dir = -1; if (s.m.position.z < -860) s.dir = 1; } });
    city.shells = shells;
  }

  was(112, -88, 188, -16, 18, FS.warehouse); // the first Reading Terminal Market

  // ================= RITTENHOUSE SQUARE =================
  { // Rittenhouse: a bronze lion on a stepped granite base, ringed by benches and flower beds
    const cx = -300, cz = 300, bz = (geo, x, y, z, rot, sc) => B.add('vc', geo, BRONZE, { pos: [cx + x, y, cz + z], rot, scale: sc }), S = (r) => G.sphere(r, 16, 12), C = (a, b, h) => G.cyl(a, b, h, 10);
    B.add('vc', G.cyl(3.1, 3.3, 0.22, 40), '#a9a294', { pos: [cx, 0.11, cz] }); B.add('vc', G.cyl(2.5, 2.6, 0.24, 40), '#b7b0a2', { pos: [cx, 0.34, cz] }); B.add('vc', G.box(1.5, 1.1, 2.9), '#8f8a80', { pos: [cx, 1.0, cz] }); B.add('vc', G.box(1.7, 0.14, 3.1), '#a9a294', { pos: [cx, 1.6, cz] }); B.add('vc', G.box(1.7, 0.16, 3.1), '#a9a294', { pos: [cx, 0.53, cz] });
    bz(S(0.42), 0, 2.72, -0.35, null, [0.88, 1, 1.9]); bz(S(0.5), 0, 2.86, 0.52, null, [0.92, 1.08, 1]); bz(S(0.44), 0, 2.72, -0.95, null, [0.92, 1.02, 0.95]); bz(S(0.52), 0, 3.22, 0.82, null, [0.95, 1.08, 0.72]); bz(S(0.3), 0, 3.36, 1.13, null, [0.92, 1, 1]); bz(S(0.17), 0, 3.25, 1.38, null, [1.05, 0.85, 1.05]); for (const s of [-1, 1]) { bz(S(0.1), s * 0.24, 3.66, 0.98); bz(C(0.13, 0.1, 1.05), s * 0.26, 2.15, 0.72, [s > 0 ? -0.18 : 0.06, 0, 0]); bz(S(0.15), s * 0.26, 1.74, s > 0 ? 0.92 : 0.78, null, [0.9, 0.6, 1.3]); bz(S(0.26), s * 0.27, 2.45, -0.98, null, [0.7, 1.25, 1]); bz(C(0.12, 0.09, 0.8), s * 0.28, 2.05, -1.1, [0.12, 0, 0]); bz(S(0.14), s * 0.28, 1.74, -1.02, null, [0.9, 0.6, 1.3]); } bz(C(0.04, 0.05, 1.0), 0, 2.45, -1.5, [0.45, 0, 0]); bz(S(0.1), 0, 1.98, -1.72, null, [1, 1.5, 1]);
    colliders.add({ x0: cx - 2.4, x1: cx + 2.4, z0: cz - 2.4, z1: cz + 2.4, h: 3.4, kind: 'prop' }); (city.benchSpots ||= []).push(...Array.from({ length: 12 }, (_, i) => { const a = (i + 0.5) / 12 * Math.PI * 2; return { x: cx + Math.sin(a) * 14.6, z: cz + Math.cos(a) * 14.6, ry: Math.round((a + Math.PI) / (Math.PI / 2)) * Math.PI / 2 }; }));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; (city.planterSpots ||= []).push(...[-1.4, 0, 1.4].map((o) => ({ x: cx + Math.sin(a) * 8 + Math.cos(a) * o, z: cz + Math.cos(a) * 8 - Math.sin(a) * o, ry: 0 }))); } city.crowdSpots.push({ x: -300, z: 290, n: 12, kind: 'idle', name: 'Rittenhouse Square' }); }

  // ================= PENN'S LANDING boardwalk =================
  B.box('wood', 13, 0.07, 1560, '#a37f59', 771, 0.02, 0);

  // ================= CHINATOWN: paper lanterns over Race St and the gate at 10th & Arch =================
  {
    const z = -200, spots = [], wire = [];
    for (let x = 112; x < 292; x += 11) {
      if (Math.abs(x - 200) < 9) continue;
      const n = 6, y = (t) => 6.9 - Math.sin(t * Math.PI) * 0.9;
      for (let k = 0; k < 16; k++) for (const t of [k / 16, (k + 1) / 16]) wire.push(new THREE.Vector3(x, y(t), z - 11.8 + t * 23.6));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; spots.push([x, y(t) - 0.62, z - 11.8 + t * 23.6, 0.85 + ((k * 7 + x) % 3) * 0.12]); }
      lights.push({ x, y: 5.6, z, c: [1, 0.36, 0.2], boost: 34 });
    }
    // gate: red columns, stacked green-tiled roofs with upturned eaves, gold panel, lanterns between the columns
    const gz = -114, red = '#a3201a', gold = '#d9a63a', tile = '#2f6b4a';
    for (const x of [189.6, 210.4]) { B.add('vc', G.cyl(0.42, 0.46, 7.6, 14), red, { pos: [x, 3.8, gz] }); B.box('stone', 1.3, 0.9, 1.3, '#cfc4ad', x, 0.45, gz); colliders.add({ x0: x - 0.6, x1: x + 0.6, z0: gz - 0.6, z1: gz + 0.6, h: 8, kind: 'pole' }); }
    B.box('vc', 21.6, 0.7, 0.7, red, 200, 7.4, gz); B.box('vc', 13, 1.5, 0.35, '#1f4a7a', 200, 8.5, gz); B.box('vc', 22.4, 0.18, 0.85, gold, 200, 7.85, gz);
    const roof = (cx, y, w) => { for (const s of [-1, 1]) { B.box('slate', w, 0.16, 1.7, tile, cx, y, gz + s * 0.72, 0, { rx: s * 0.45 }); for (const e of [-1, 1]) B.box('vc', 1.1, 0.14, 0.4, gold, cx + e * (w / 2 + 0.3), y - 0.1, gz + s * 1.15, 0, { rz: e * 0.55 }); } B.box('vc', w, 0.3, 0.3, gold, cx, y + 0.42, gz); };
    roof(200, 9.9, 14); roof(191.5, 8.7, 6.4); roof(208.5, 8.7, 6.4);
    sign('CHINATOWN', 200, 8.5, gz + 0.22, 0, 9, 1.2, { fg: '#ffd25a', bg: '#16365a', glowPts: false }); sign('CHINATOWN', 200, 8.5, gz - 0.22, Math.PI, 9, 1.2, { fg: '#ffd25a', bg: '#16365a', glowPts: false });
    for (const x of [193, 196.5, 203.5, 207]) spots.push([x, 6.1, gz, 1.15]); lights.push({ x: 200, y: 6, z: gz, c: [1, 0.4, 0.22], boost: 40 });
    const body = new THREE.SphereGeometry(0.42, 20, 14); body.scale(1, 0.92, 1);
    const inst = new THREE.InstancedMesh(body, paperLantern(), spots.length), caps = new THREE.InstancedMesh((() => { const b = new Builder(); b.add('a', G.cyl(0.16, 0.16, 0.08, 12), gold, { pos: [0, 0.39, 0] }); b.add('a', G.cyl(0.16, 0.16, 0.08, 12), gold, { pos: [0, -0.39, 0] }); b.add('a', G.cyl(0.012, 0.012, 0.3, 4), '#1a1410', { pos: [0, 0.55, 0] }); b.add('a', G.cyl(0.035, 0.06, 0.4, 8), '#c8201e', { pos: [0, -0.62, 0] }); return b.merge(b.parts.a); })(), MAT.vc, spots.length), m = new THREE.Matrix4();
    spots.forEach(([x, y, zz, s], i) => { m.makeScale(s, s, s).setPosition(x, y, zz); inst.setMatrixAt(i, m); caps.setMatrixAt(i, m); glow.push({ x, y, z: zz, c: [1, 0.28, 0.14], s: 0.75, day: 0 }); });
    const small = new THREE.SphereGeometry(0.42, 9, 6); small.scale(1, 0.92, 1); new Scatter(scene, inst, [{ to: 45, shadow: true }, { to: 420, geo: small }]); new Scatter(scene, caps, [{ to: 130 }]);
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire), new THREE.LineBasicMaterial({ color: 0x1a1410 })));
    city.crowdSpots.push({ x: 160, z: -191, n: 7, kind: 'idle', name: 'Chinatown' });
  }

  // ================= SOUTH STREET: string lights, neon, mosaics =================
  {
    const z = 500, hz = 7 + 5; // street + sidewalk
    const wire = [];
    for (let x = 105; x < 690; x += 14) {
      // catenary across the street
      for (let t = 0; t <= 1.0001; t += 0.0625) {
        const zz = z - hz + t * hz * 2, y = 9.5 - Math.sin(t * Math.PI) * 1.8;
        glow.push({ x, y, z: zz, c: [1, 0.8, 0.42], s: 0.5, day: 0.12 });
        wire.push(new THREE.Vector3(x, y + 0.08, zz));
      }
      // runs along the street too
      for (let t = 0.0; t < 1; t += 0.125) { const xx = x + t * 14; glow.push({ x: xx, y: 9.2 - Math.sin(t * Math.PI) * 0.8, z: z - hz + 0.5, c: [1, 0.8, 0.42], s: 0.45, day: 0.12 }); glow.push({ x: xx, y: 9.2 - Math.sin(t * Math.PI) * 0.8, z: z + hz - 0.5, c: [1, 0.8, 0.42], s: 0.45, day: 0.12 }); }
      lights.push({ x, y: 8, z, c: [1, 0.75, 0.4] });
    }
    const wg = new THREE.BufferGeometry().setFromPoints(wire);
    scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1a1410 })));
    // neon shop signs on both sides
    const names = [['JAZZ', '#2e8bff'], ['TATTOO', '#ff4fa3'], ['PIZZA', '#ff8a1f'], ['BAR', '#ff3b3b'], ['VINYL', '#3dff7a'], ['WATER ICE', '#ff4fa3'], ['LIVE MUSIC', '#2e8bff'], ['CHEESESTEAKS', '#ff3b3b'], ['BOOKS', '#ffd25a'], ['TACOS', '#3dff7a'], ['PRETZELS', '#ff8a1f'], ['ARCADE', '#7a5bff']];
    let k = 0;
    for (let x = 115; x < 690; x += 23) {
      for (const s of [-1, 1]) {
        if ((x / 23 + s) % 3 === 0) continue;
        const [txt, col] = names[k++ % names.length];
        if (s < 0 && x > 236 && x < 258) continue; // 10th St comes out here
        const zz = z + s * (hz - 0.3);
        sign(txt, x, 4.4 + (k % 3) * 0.4, zz, s < 0 ? 0 : Math.PI, 4.6, 1.15, { fg: col });
        lights.push({ x, y: 4, z: z + s * (hz - 2), c: new THREE.Color(col).toArray() });
      }
    }
    city.crowdSpots.push({ x: 300, z: 500, n: 14, kind: 'nightlife', name: 'South Street' }, { x: 520, z: 505, n: 10, kind: 'nightlife' });
    city.bandRoute = { x0: 120, x1: 680, z: 500 };
  }

  { // the first Magic Gardens
    const rc = blockRect(350, 550); was(rc.x0, rc.z0, rc.x0 + 30, rc.z0 + 16, 10, FS.mosaic); was(rc.x0 + 46, rc.z0, rc.x1, rc.z0 + 16, 9, FS.mosaic);
    for (let i = 0; i < 22 * 5; i++) r(); rowhouses2(was, rc, r);
  }

  // ================= CHEESESTEAK CORNER (Passyunk & 9th vibes) =================
  {
    const rc = blockRect(350, 750);
    zrect(rc.x0, rc.z0, rc.x1, rc.z0 + 34, 7);
    // Pops' Steaks: a low counter building with neon chevrons
    add(rc.x0 + 2, rc.z0 + 18, rc.x0 + 26, rc.z0 + 30, 5, FS.painted, [1.2, 1.15, 1.05]);
    B.box('vc', 26, 0.5, 10, '#e9e0cc', rc.x0 + 14, 5.0, rc.z0 + 14);
    for (const x of [rc.x0 + 2, rc.x0 + 26]) B.box('vc', 0.4, 5, 0.4, '#ccc', x, 2.5, rc.z0 + 9.5);
    B.box('vc', 22, 1.1, 2, '#b8b8b8', rc.x0 + 14, 0.55, rc.z0 + 16.5); // counter
    B.box('vc', 8, 0.25, 1.6, '#2a2a2a', rc.x0 + 10, 1.25, rc.z0 + 17); // flat-top
    sign("POPS' STEAKS", rc.x0 + 14, 6.6, rc.z0 + 8.9, 0, 14, 2.2, { fg: '#ff3b3b' });
    // chevron neon arrows
    const chev = (x, y, z, col) => { for (let i = 0; i < 3; i++) for (let t = -1; t <= 1; t += 0.25) glow.push({ x: x + i * 1.2 + Math.abs(t) * -0.8, y: y + t * 0.9, z, c: col, s: 1.1, day: 0.2 }); };
    chev(rc.x0 + 4, 8.2, rc.z0 + 9, [1, 0.24, 0.24]); chev(rc.x0 + 8, 8.2, rc.z0 + 9, [1, 0.55, 0.12]); chev(rc.x0 + 20, 8.2, rc.z0 + 9, [0.2, 0.55, 1]);
    for (let i = 0; i < 4; i++) { const x = rc.x0 + 5 + i * 6; B.box('vc', 1.6, 0.1, 1.6, '#c8201e', x, 1.0, rc.z0 + 4); B.box('vc', 0.15, 1, 0.15, '#777', x, 0.5, rc.z0 + 4); }
    lights.push({ x: rc.x0 + 14, y: 4, z: rc.z0 + 12, c: [1, 0.6, 0.35], boost: 50 });
    // rival stand across the corner, covered in neon
    add(rc.x1 - 26, rc.z0 + 18, rc.x1 - 2, rc.z0 + 30, 6, FS.painted, [1.1, 1.1, 1.1]);
    B.box('vc', 26, 0.5, 10, '#e9e0cc', rc.x1 - 14, 6.0, rc.z0 + 14);
    for (const x of [rc.x1 - 26, rc.x1 - 2]) B.box('vc', 0.4, 6, 0.4, '#ccc', x, 3, rc.z0 + 9.5);
    sign('GINO-ISH STEAKS', rc.x1 - 14, 7.6, rc.z0 + 8.9, 0, 16, 2.4, { fg: '#ff8a1f' });
    for (let x = rc.x1 - 26; x <= rc.x1 - 2; x += 0.9) { glow.push({ x, y: 6.4, z: rc.z0 + 9, c: [1, 0.3, 0.5], s: 0.9, day: 0.2 }); glow.push({ x, y: 9, z: rc.z0 + 9, c: [0.3, 0.6, 1], s: 0.9, day: 0.2 }); }
    lights.push({ x: rc.x1 - 14, y: 4, z: rc.z0 + 12, c: [1, 0.4, 0.6], boost: 50 });
    rowhouses2(add, { ...rc, z0: rc.z0 + 40 }, r);
    city.crowdSpots.push({ x: rc.x0 + 14, z: rc.z0 + 12, n: 8, kind: 'eat', name: "Pops' Steaks" }, { x: rc.x1 - 14, z: rc.z0 + 12, n: 6, kind: 'eat' }, { x: rc.x0 + 14, z: rc.z0 + 18, n: 1, kind: 'cook' });
    city.steamAt = [{ x: rc.x0 + 10, y: 1.5, z: rc.z0 + 17 }];
  }

  buildSeger(scene, city, { add, zrect, sign });

  was(212, -788, 242, -712, 22, FS.stone); was(258, -788, 288, -712, 30, FS.glass); // the first Temple
  buildPlaces(scene, city, { add, zrect, zpoly, zcircle, sign, neon, lights });

  // ================= BEN FRANKLIN BRIDGE =================
  {
    const z = -300, y = 42, BL = '#3f6fae';
    B.box('vc', 700, 2.6, 22, '#4d4a46', DELAWARE.x0 + 330, y, z);
    for (const x of [DELAWARE.x0 + 120, DELAWARE.x0 + 520]) { for (const s of [-1, 1]) B.box('vc', 4, 110, 4, BL, x, 55, z + s * 10); B.box('vc', 4, 4, 24, BL, x, 108, z); B.box('vc', 4, 3, 24, BL, x, 70, z); }
    // cables
    const pts = [];
    for (const s of [-1, 1]) for (let i = 0; i <= 60; i++) { const t = i / 60, x = DELAWARE.x0 + t * 680; const sag = Math.abs(Math.cos((x - (DELAWARE.x0 + 320)) / 400 * Math.PI)) * 0; const yy = 108 - Math.sin(Math.min(1, Math.abs(x - (DELAWARE.x0 + 320)) / 200) * Math.PI / 2) * -0 - 60 * (1 - Math.pow(((x - (DELAWARE.x0 + 320)) / 200), 2)); pts.push(new THREE.Vector3(x, Math.max(y + 2, yy + sag), z + s * 10)); }
    const cg = new THREE.BufferGeometry().setFromPoints(pts); scene.add(new THREE.Line(cg, new THREE.LineBasicMaterial({ color: 0x2b4a7a })));
    for (let x = DELAWARE.x0; x < DELAWARE.x0 + 680; x += 12) glow.push({ x, y: y + 6, z: z + 11, c: [0.4, 0.6, 1], s: 2, day: 0 });
    // approach ramp (visual) from Penn's Landing
    B.add('vc', G.box(140, 2, 22), '#4d4a46', { pos: [DELAWARE.x0 - 40, 20, z], rot: [0, 0, 0.3] });
    for (const x of [DELAWARE.x0 - 80, DELAWARE.x0 - 40]) B.box('vc', 6, 40, 16, '#6e645a', x + 10, 10 + (x - DELAWARE.x0 + 80) * 0.2, z);
  }

  // ================= PENN'S LANDING tall ship =================
  {
    const x = DELAWARE.x0 + 25, z = 80;
    B.add('vc', extrudeShape([[-38, 2], [38, 2], [32, -6], [-34, -6]], 9), '#20262c', { pos: [x, WATER_Y + 3, z], rot: [0, Math.PI / 2, 0] });
    B.box('vc', 8.5, 1.5, 70, '#8a6a4a', x, WATER_Y + 5.5, z);
    for (const dz of [-22, -4, 14, 28]) { B.add('vc', G.cyl(0.4, 0.5, 34, 6), '#5a4030', { pos: [x, WATER_Y + 22, z + dz] }); for (const yy of [14, 22, 30]) B.box('vc', 0.3, 0.3, 14, '#5a4030', x, WATER_Y + yy, z + dz, Math.PI / 2); }
    for (let i = 0; i < 30; i++) glow.push({ x, y: WATER_Y + 8 + i * 0.9, z: z - 22 + (i % 2) * 50, c: [1, 0.85, 0.5], s: 0.8 });
  }

  was(-960, -88, -840, -26, 22, FS.stone); // the first 30th Street Station

  // ================= BANK (Keystone Savings) — heist target =================
  {
    const rc = blockRect(-150, 150);
    add(rc.x0, rc.z0 + 6, rc.x1, rc.z1, 24, FS.stone, [1.15, 1.1, 1.0]);
    for (let i = 0; i < 8; i++) B.add('vc', G.cyl(0.9, 1, 14, 10), '#e7dcc4', { pos: [rc.x0 + 10 + i * 8, 7, rc.z0 + 4] });
    B.box('vc', rc.x1 - rc.x0, 3, 6, '#d6c7a6', (rc.x0 + rc.x1) / 2, 15.5, rc.z0 + 4);
    B.add('vc', extrudeShape([[-30, 0], [30, 0], [0, 6]], 5), '#d6c7a6', { pos: [(rc.x0 + rc.x1) / 2, 17, rc.z0 + 4] });
    sign('KEYSTONE SAVINGS', -150, 12.5, rc.z0 + 1.2, Math.PI, 20, 2.2, { fg: '#ffe9b0', w: 1024, h: 110, glowPts: false });
    sign('KEYSTONE SAVINGS', -150, 12.5, rc.z0 + 0.95, 0, 20, 2.2, { fg: '#ffe9b0', w: 1024, h: 110, glowPts: false });
  }

  // ================= service buildings with signs =================
  const signAt = (key, text, col, side = 's') => { const p = POI[key]; const rc = blockRect(p.x, p.z); const z = side === 's' ? rc.z1 + 0.4 : rc.z0 - 0.4; sign(text, p.x, 5.2, z, side === 's' ? 0 : Math.PI, Math.min(16, text.length * 1.1), 1.6, { fg: col }); lights.push({ x: p.x, y: 4, z: side === 's' ? z + 3 : z - 3, c: new THREE.Color(col).toArray() }); };
  { const rc = blockRect(250, -150); add(rc.x0, rc.z0, rc.x1, rc.z1, 48, FS.glass); signAt('hospital', 'HOSPITAL', '#ff3b3b'); }
  { const rc = blockRect(350, -250); add(rc.x0 + 10, rc.z0 + 10, rc.x1 - 10, rc.z1 - 10, 16, FS.stone, [0.95, 0.95, 1]); signAt('precinct', 'POLICE', '#2e8bff'); zrect(rc.x0, rc.z0, rc.x1, rc.z1, 5); }
  { const rc = blockRect(550, -450); add(rc.x0, rc.z0, rc.x1, rc.z0 + 40, 10, FS.warehouse); zrect(rc.x0, rc.z0 + 40, rc.x1, rc.z1, 5); signAt('paint', 'BODY & PAINT', '#3dff7a'); }
  { const rc = blockRect(650, 750); add(rc.x0, rc.z0 + 30, rc.x1, rc.z1, 10, FS.warehouse); zrect(rc.x0, rc.z0, rc.x1, rc.z0 + 30, 5); sign("POPS' GARAGE", 650, 6, rc.z0 + 29.6, Math.PI, 12, 1.6, { fg: '#ff8a1f' }); }
  signAt('guns', 'LIBERTY ARMS', '#ff8a1f', 'n');
  signAt('clothes', 'WALNUT ST THREADS', '#ff4fa3');
  signAt('cornerStore', 'CORNER STORE', '#3dff7a', 'n');
  signAt('safeDez', "DEZ'S PLACE", '#ffd25a', 'n');
  signAt('safeGina', "GINA'S LOFT", '#ffd25a');

  // ================= water (both rivers) =================
  // PBR river: two scrolling layers of a real water normal map, deep green-blue body color, Fresnel reflections of the
  // HDR sky from the standard lighting, and a little sun glitter.
  const wm = new THREE.MeshStandardMaterial({ color: 0x163039, roughness: 0.04, metalness: 0.0 });
  wm.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.uTime; s.uniforms.uNight = U.uNight; s.uniforms.uWN = { value: getTex().waterN }; Object.assign(s.uniforms, REFL);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform float uTime; uniform float uNight; uniform sampler2D uWN; uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflMix;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      float dist = length(vW - cameraPosition);
      diffuseColor.rgb = mix(vec3(0.03, 0.075, 0.085), vec3(0.06, 0.1, 0.1), smoothstep(30.0, 400.0, dist));`)
      .replace('#include <normal_fragment_maps>', `
      vec2 q = vW.xz;
      vec3 n1 = texture2D(uWN, q / 23.0 + vec2(uTime * 0.012, uTime * 0.02)).rgb * 2.0 - 1.0;
      vec3 n2 = texture2D(uWN, q / 9.0 + vec2(-uTime * 0.025, uTime * 0.011)).rgb * 2.0 - 1.0;
      vec3 n3 = texture2D(uWN, q / 61.0 - vec2(uTime * 0.006, 0.0)).rgb * 2.0 - 1.0;
      vec3 tn = normalize(vec3(n1.xy + n2.xy * 0.7 + n3.xy * 0.8, 1.6 + 0.004 * length(vW - cameraPosition)));
      vec3 wnrm = normalize(vec3(tn.x, tn.z, -tn.y));
      normal = normalize((viewMatrix * vec4(wnrm, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `
      if (uReflMix > 0.001) { // planar reflection of the city, rippled by the water normal, weighted by Fresnel
        vec4 rc = uReflMat * vec4(vW, 1.0); vec2 ruv = rc.xy / rc.w + wnrm.xz * 0.04;
        vec3 refl = texture2D(uRefl, clamp(ruv, 0.001, 0.999)).rgb;
        float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
        outgoingLight = mix(outgoingLight, refl * 0.92, clamp(F * 1.3 + 0.12, 0.0, 0.95) * uReflMix);
      }
      #include <opaque_fragment>`);
  };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 3000), wm); water.rotation.x = -Math.PI / 2; water.position.set(0, WATER_Y, 0); water.receiveShadow = true;
  scene.add(water); city.water = water;

  scene.add(B.build({ ...MAT, vc: MAT.grain }));
}

// fill remaining edges of a special block with rowhouses (south half)
function rowhouses2(add, rc, r) {
  let a = rc.x0;
  while (a < rc.x1 - 5) { const w = Math.min(r.range(5, 7), rc.x1 - a); add(a, rc.z1 - 13, a + w, rc.z1, r.range(9, 12), r() < 0.5 ? FS.rowhouse : FS.painted, [1, 1, 1]); a += w; }
}
void BOUNDS; void Z_LINES;
